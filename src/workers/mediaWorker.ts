/**
 * Sandboxed Media & Header Inspection Web Worker for mad studio (Stage 2).
 * Runs strictly off the main UI thread with strict message allowlists and zero DOM/network access.
 */

import {
  inspectZipCentralDirectory,
  parseAiPdfHeader,
  parseJpegHeader,
  parsePngHeader,
  parsePsdHeader,
} from '../core/mediaParsers';
import { applyRasterEdits, type RasterEditParams } from '../core/rasterEngine';
import { traceRasterToSvg, type TraceOptions } from '../core/vectorTrace';
import { photoToFlatSketch, type PhotoToFlatOptions } from '../core/flatSketchTrace';
import { normalizeUnknownError, StudioErrorCode } from '../core/errors';

export type MediaWorkerRequest =
  | {
      requestId: string;
      action: 'EDIT_RASTER';
      width: number;
      height: number;
      buffer: ArrayBuffer;
      params: RasterEditParams;
    }
  | {
      requestId: string;
      action: 'TRACE_SVG';
      width: number;
      height: number;
      buffer: ArrayBuffer;
      options: TraceOptions;
    }
  | {
      requestId: string;
      action: 'INSPECT_HEADER';
      fileName: string;
      buffer: ArrayBuffer;
    }
  | {
      requestId: string;
      action: 'PHOTO_TO_FLAT';
      width: number;
      height: number;
      buffer: ArrayBuffer;
      options: Partial<PhotoToFlatOptions>;
    }
  | {
      requestId: string;
      action: 'SELF_TEST_HANG';
      durationMs: number;
    };

export type MediaWorkerResponse =
  | {
      requestId: string;
      ok: true;
      action: 'EDIT_RASTER';
      width: number;
      height: number;
      buffer: ArrayBuffer;
      durationMs: number;
    }
  | {
      requestId: string;
      ok: true;
      action: 'TRACE_SVG';
      svg: string;
      segmentCount: number;
      truncated: boolean;
      durationMs: number;
    }
  | {
      requestId: string;
      ok: true;
      action: 'PHOTO_TO_FLAT';
      svg: string;
      width: number;
      height: number;
      buffer: ArrayBuffer;
      edgePixelCount: number;
      segmentCount: number;
      truncated: boolean;
      durationMs: number;
    }
  | {
      requestId: string;
      ok: true;
      action: 'INSPECT_HEADER';
      kind: 'png' | 'jpeg' | 'psd' | 'ai_pdf' | 'zip' | 'unknown';
      report: unknown;
      durationMs: number;
    }
  | {
      requestId: string;
      ok: false;
      errorCode: StudioErrorCode;
      message: string;
    };

self.onmessage = (event: MessageEvent<unknown>) => {
  const started = performance.now();
  const raw = event.data as Partial<MediaWorkerRequest> | null;

  if (!raw || typeof raw !== 'object' || typeof raw.requestId !== 'string' || typeof raw.action !== 'string') {
    const errRes: MediaWorkerResponse = {
      requestId: 'invalid',
      ok: false,
      errorCode: StudioErrorCode.IPC_ENVELOPE_REJECTED,
      message: 'Malformed worker message envelope rejected.',
    };
    self.postMessage(errRes);
    return;
  }

  try {
    switch (raw.action) {
      case 'EDIT_RASTER': {
        const req = raw as Extract<MediaWorkerRequest, { action: 'EDIT_RASTER' }>;
        const input = {
          width: req.width,
          height: req.height,
          data: new Uint8ClampedArray(req.buffer),
        };
        const out = applyRasterEdits(input, req.params);
        const outCopy = new Uint8Array(out.data.byteLength);
        outCopy.set(out.data);
        const outBuffer: ArrayBuffer = outCopy.buffer;
        const res: MediaWorkerResponse = {
          requestId: req.requestId,
          ok: true,
          action: 'EDIT_RASTER',
          width: out.width,
          height: out.height,
          buffer: outBuffer,
          durationMs: Math.round((performance.now() - started) * 10) / 10,
        };
        (self as unknown as Worker).postMessage(res, [outBuffer]);
        return;
      }

      case 'TRACE_SVG': {
        const req = raw as Extract<MediaWorkerRequest, { action: 'TRACE_SVG' }>;
        const traced = traceRasterToSvg(
          {
            width: req.width,
            height: req.height,
            data: new Uint8ClampedArray(req.buffer),
          },
          req.options
        );
        const res: MediaWorkerResponse = {
          requestId: req.requestId,
          ok: true,
          action: 'TRACE_SVG',
          svg: traced.svg,
          segmentCount: traced.segmentCount,
          truncated: traced.truncated,
          durationMs: Math.round((performance.now() - started) * 10) / 10,
        };
        self.postMessage(res);
        return;
      }

      case 'PHOTO_TO_FLAT': {
        const req = raw as Extract<MediaWorkerRequest, { action: 'PHOTO_TO_FLAT' }>;
        const result = photoToFlatSketch(
          {
            width: req.width,
            height: req.height,
            data: new Uint8ClampedArray(req.buffer),
          },
          req.options
        );
        const outCopy = new Uint8Array(result.previewRgba.data.byteLength);
        outCopy.set(result.previewRgba.data);
        const outBuffer: ArrayBuffer = outCopy.buffer;
        const res: MediaWorkerResponse = {
          requestId: req.requestId,
          ok: true,
          action: 'PHOTO_TO_FLAT',
          svg: result.svg,
          width: result.previewRgba.width,
          height: result.previewRgba.height,
          buffer: outBuffer,
          edgePixelCount: result.edgePixelCount,
          segmentCount: result.segmentCount,
          truncated: result.truncated,
          durationMs: Math.round((performance.now() - started) * 10) / 10,
        };
        (self as unknown as Worker).postMessage(res, [outBuffer]);
        return;
      }

      case 'INSPECT_HEADER': {
        const req = raw as Extract<MediaWorkerRequest, { action: 'INSPECT_HEADER' }>;
        const bytes = new Uint8Array(req.buffer);
        const lower = req.fileName.toLowerCase();
        let kind: 'png' | 'jpeg' | 'psd' | 'ai_pdf' | 'zip' | 'unknown' = 'unknown';
        let report: unknown;

        if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50) {
          kind = 'png';
          report = parsePngHeader(bytes);
        } else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8) {
          kind = 'jpeg';
          report = parseJpegHeader(bytes);
        } else if (bytes.length >= 4 && bytes[0] === 0x38 && bytes[1] === 0x42 && bytes[2] === 0x50 && bytes[3] === 0x53) {
          kind = 'psd';
          report = parsePsdHeader(bytes);
        } else if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
          kind = 'ai_pdf';
          report = parseAiPdfHeader(bytes);
        } else if (
          (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) ||
          lower.endsWith('.zip') ||
          lower.endsWith('.docx') ||
          lower.endsWith('.xlsx') ||
          lower.endsWith('.pptx')
        ) {
          kind = 'zip';
          report = inspectZipCentralDirectory(bytes);
        } else {
          report = {
            ok: false,
            errorCode: StudioErrorCode.UNSUPPORTED_FORMAT,
            reason: 'Header does not match PNG, JPEG, PSD (8BPS), AI/PDF, or ZIP/OOXML.',
          };
        }

        const res: MediaWorkerResponse = {
          requestId: req.requestId,
          ok: true,
          action: 'INSPECT_HEADER',
          kind,
          report,
          durationMs: Math.round((performance.now() - started) * 10) / 10,
        };
        self.postMessage(res);
        return;
      }

      case 'SELF_TEST_HANG': {
        // Intentional bounded busy-wait used solely to prove parent worker.terminate() timeout kill.
        const req = raw as Extract<MediaWorkerRequest, { action: 'SELF_TEST_HANG' }>;
        const end = performance.now() + Math.min(5000, Math.max(50, req.durationMs));
        while (performance.now() < end) {
          // spin inside isolated worker only
        }
        self.postMessage({
          requestId: req.requestId,
          ok: false,
          errorCode: StudioErrorCode.WORKER_TIMEOUT,
          message: 'Self-test spin completed without parent abort.',
        } satisfies MediaWorkerResponse);
        return;
      }

      default: {
        self.postMessage({
          requestId: (raw as { requestId: string }).requestId,
          ok: false,
          errorCode: StudioErrorCode.IPC_ENVELOPE_REJECTED,
          message: `Disallowed worker action "${String(raw.action)}".`,
        } satisfies MediaWorkerResponse);
      }
    }
  } catch (err) {
    const studioErr = normalizeUnknownError(err);
    self.postMessage({
      requestId: raw.requestId,
      ok: false,
      errorCode: studioErr.code,
      message: studioErr.message,
    } satisfies MediaWorkerResponse);
  }
};
