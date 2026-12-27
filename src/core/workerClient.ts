/**
 * Hard-abortable Web Worker client.
 * Terminates the isolated worker immediately when timeout expires (ERR_WORKER_TIMEOUT),
 * ensuring pathological inputs cannot freeze or crash the mad studio shell.
 */

import { StudioError, StudioErrorCode } from './errors';
import { DEFAULT_RESOURCE_LIMITS } from './schemas';
import type { MediaWorkerRequest, MediaWorkerResponse } from '../workers/mediaWorker';

export function runMediaWorkerTask(
  request: MediaWorkerRequest,
  timeoutMs = DEFAULT_RESOURCE_LIMITS.maxWorkerTimeoutMs
): Promise<MediaWorkerResponse> {
  return new Promise((resolve) => {
    let worker: Worker | null = null;
    let settled = false;

    const finish = (response: MediaWorkerResponse) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (worker) {
        worker.terminate();
        worker = null;
      }
      resolve(response);
    };

    const timer = setTimeout(() => {
      finish({
        requestId: request.requestId,
        ok: false,
        errorCode: StudioErrorCode.WORKER_TIMEOUT,
        message: `Sandboxed worker exceeded ${timeoutMs}ms timeout and was forcefully terminated.`,
      });
    }, timeoutMs);

    try {
      worker = new Worker(new URL('../workers/mediaWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch (err) {
      const e = err instanceof StudioError ? err : new StudioError(StudioErrorCode.UNKNOWN_FAULT, String(err));
      finish({
        requestId: request.requestId,
        ok: false,
        errorCode: e.code,
        message: e.message,
      });
      return;
    }

    worker.onmessage = (event: MessageEvent<MediaWorkerResponse>) => {
      const data = event.data;
      if (!data || data.requestId !== request.requestId) {
        finish({
          requestId: request.requestId,
          ok: false,
          errorCode: StudioErrorCode.IPC_ENVELOPE_REJECTED,
          message: 'Worker returned mismatched requestId; terminated fail-closed.',
        });
        return;
      }
      finish(data);
    };

    worker.onerror = (event) => {
      finish({
        requestId: request.requestId,
        ok: false,
        errorCode: StudioErrorCode.UNKNOWN_FAULT,
        message: event.message || 'Worker runtime fault terminated cleanly.',
      });
    };

    if ('buffer' in request && request.buffer instanceof ArrayBuffer) {
      const copy = request.buffer.slice(0);
      worker.postMessage({ ...request, buffer: copy }, [copy]);
    } else {
      worker.postMessage(request);
    }
  });
}
