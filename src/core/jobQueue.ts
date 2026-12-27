/**
 * Idempotent, state-machine-enforced local job queue with hard timeout abort.
 */

import { StudioError, StudioErrorCode, normalizeUnknownError } from './errors';
import {
  DEFAULT_RESOURCE_LIMITS,
  assertValidJobTransition,
  type JobStatus,
} from './schemas';

export interface StudioJob<T = unknown> {
  id: string;
  idempotencyKey: string;
  label: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  result?: T;
  errorCode?: StudioErrorCode;
  errorMessage?: string;
}

export class IdempotentJobQueue {
  private readonly jobs = new Map<string, StudioJob>();
  private readonly byKey = new Map<string, string>();

  public list(): StudioJob[] {
    return Array.from(this.jobs.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  public create(idempotencyKey: string, label: string): StudioJob {
    const existingId = this.byKey.get(idempotencyKey);
    if (existingId) {
      const existing = this.jobs.get(existingId);
      if (existing) {
        return existing;
      }
    }
    const now = new Date().toISOString();
    const job: StudioJob = {
      id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      idempotencyKey,
      label,
      status: 'idle',
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.set(job.id, job);
    this.byKey.set(idempotencyKey, job.id);
    return job;
  }

  public transition(jobId: string, next: JobStatus): StudioJob {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new StudioError(StudioErrorCode.SCHEMA_INVALID, `Unknown job id "${jobId}".`);
    }
    assertValidJobTransition(job.status, next);
    job.status = next;
    job.updatedAt = new Date().toISOString();
    return job;
  }

  public async runWithTimeout<T>(
    jobId: string,
    task: () => Promise<T>,
    timeoutMs = DEFAULT_RESOURCE_LIMITS.maxWorkerTimeoutMs
  ): Promise<{ ok: true; value: T } | { ok: false; error: StudioError }> {
    const job = this.jobs.get(jobId);
    if (!job) {
      return {
        ok: false,
        error: new StudioError(StudioErrorCode.SCHEMA_INVALID, `Unknown job id "${jobId}".`),
      };
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const value = await Promise.race([
        task(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(
              new StudioError(
                StudioErrorCode.WORKER_TIMEOUT,
                `Worker task exceeded ${timeoutMs}ms timeout and was aborted.`
              )
            );
          }, timeoutMs);
        }),
      ]);
      if (timer) clearTimeout(timer);
      job.result = value;
      job.updatedAt = new Date().toISOString();
      return { ok: true, value };
    } catch (err) {
      if (timer) clearTimeout(timer);
      const studioErr = normalizeUnknownError(err);
      job.errorCode = studioErr.code;
      job.errorMessage = studioErr.message;
      if (job.status !== 'failed' && job.status !== 'quarantined') {
        try {
          assertValidJobTransition(job.status, 'failed');
          job.status = 'failed';
        } catch {
          // Preserve terminal state
        }
      }
      job.updatedAt = new Date().toISOString();
      return { ok: false, error: studioErr };
    }
  }
}
