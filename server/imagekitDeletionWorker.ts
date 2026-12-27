import { isDatabaseConfigured } from './db.js';
import {
  IMAGEKIT_DELETE_TIMEOUT_MS,
  deleteImageKitFileById,
  type ImageKitDeleteResult,
} from './imagekit.js';
import { logEvent } from './infra.js';
import {
  type ClaimedImageKitDeletionJob,
  claimImageKitDeletionJobsDb,
  completeImageKitDeletionJobDb,
  failImageKitDeletionJobDb,
} from './pgRepositories.js';

export const DEFAULT_OUTBOX_BATCH_SIZE = 3;
export const DEFAULT_OUTBOX_LEASE_SECONDS = 120;
export const MAX_OUTBOX_BATCH_SIZE = 10;
export const OUTBOX_LEASE_SAFETY_BUFFER_SECONDS = 45;
/**
 * Server gracefulShutdown() enforces a 10,000 ms force-exit timer (server.ts).
 * Wait at most 7,000 ms after aborting active HTTP requests so WebSocket, HTTP,
 * and PostgreSQL pool teardown still complete cleanly inside that budget.
 */
export const DEFAULT_WORKER_SHUTDOWN_TIMEOUT_MS = 7_000;

export function computeSafeLeaseSeconds(batchSize: number, requestedLeaseSeconds?: number): number {
  const safeBatchSize = Math.max(1, Math.min(MAX_OUTBOX_BATCH_SIZE, Math.floor(batchSize)));
  const maxBatchHttpSeconds = Math.ceil((safeBatchSize * IMAGEKIT_DELETE_TIMEOUT_MS) / 1000);
  const minSafeLeaseSeconds = maxBatchHttpSeconds + OUTBOX_LEASE_SAFETY_BUFFER_SECONDS;
  const targetLease = Math.floor(requestedLeaseSeconds ?? DEFAULT_OUTBOX_LEASE_SECONDS);
  return Math.max(minSafeLeaseSeconds, Math.min(300, targetLease));
}

export interface DeletionWorkerDeps {
  isDatabaseConfigured: () => boolean;
  claimJobs: (limit: number, leaseSeconds: number) => Promise<ClaimedImageKitDeletionJob[]>;
  deleteRemoteFile: (
    fileId: string,
    options?: { signal?: AbortSignal }
  ) => Promise<ImageKitDeleteResult>;
  completeJob: (id: string, leaseToken: string) => Promise<boolean>;
  failJob: (
    id: string,
    leaseToken: string,
    errorMessage: string,
    retryable: boolean,
    backoffSeconds: number
  ) => Promise<unknown>;
}

const DEFAULT_DEPS: DeletionWorkerDeps = {
  isDatabaseConfigured,
  claimJobs: claimImageKitDeletionJobsDb,
  deleteRemoteFile: deleteImageKitFileById,
  completeJob: completeImageKitDeletionJobDb,
  failJob: failImageKitDeletionJobDb,
};

export function computeRetryBackoffSeconds(attempt: number): number {
  const safeAttempt = Math.max(1, Math.floor(attempt || 1));
  return Math.min(3600, Math.round(15 * Math.pow(2, safeAttempt - 1)));
}

export interface DeletionBatchSummary {
  claimed: number;
  completed: number;
  retried: number;
  deadLettered: number;
  bookkeepingErrors: number;
  skippedMigrationPending: boolean;
  abortedForShutdown: boolean;
}

export async function runImageKitDeletionBatch(
  options: { batchSize?: number; leaseSeconds?: number; signal?: AbortSignal } = {},
  deps: DeletionWorkerDeps = DEFAULT_DEPS
): Promise<DeletionBatchSummary> {
  if (!deps.isDatabaseConfigured()) {
    return {
      claimed: 0,
      completed: 0,
      retried: 0,
      deadLettered: 0,
      bookkeepingErrors: 0,
      skippedMigrationPending: false,
      abortedForShutdown: false,
    };
  }

  const batchSize = Math.max(
    1,
    Math.min(MAX_OUTBOX_BATCH_SIZE, Math.floor(options.batchSize ?? DEFAULT_OUTBOX_BATCH_SIZE))
  );
  const leaseSeconds = computeSafeLeaseSeconds(batchSize, options.leaseSeconds);

  let jobs: ClaimedImageKitDeletionJob[];
  try {
    jobs = await deps.claimJobs(batchSize, leaseSeconds);
  } catch (err: any) {
    if (err?.code === '42P01') {
      return {
        claimed: 0,
        completed: 0,
        retried: 0,
        deadLettered: 0,
        bookkeepingErrors: 0,
        skippedMigrationPending: true,
        abortedForShutdown: false,
      };
    }
    throw err;
  }

  let completed = 0;
  let retried = 0;
  let deadLettered = 0;
  let bookkeepingErrors = 0;
  let abortedForShutdown = false;

  for (const job of jobs) {
    if (options.signal?.aborted) {
      abortedForShutdown = true;
      break;
    }

    let deleteResult: ImageKitDeleteResult;
    try {
      deleteResult = await deps.deleteRemoteFile(job.fileId, { signal: options.signal });
    } catch (err) {
      deleteResult = {
        deleted: false,
        status: null,
        retryable: true,
        error: err instanceof Error ? err.message : 'Unexpected ImageKit delete error.',
      };
    }

    if (!deleteResult.deleted && options.signal?.aborted) {
      // Do not burn a retry status update on an in-flight delete interrupted solely by shutdown.
      // Any remaining unclaimed work stays eligible once its lease naturally expires.
      abortedForShutdown = true;
      logEvent('info', 'imagekit_outbox_aborted_for_shutdown', {
        jobId: job.id,
        fileId: job.fileId,
        attempt: job.attempts,
      });
      break;
    }

    if (deleteResult.deleted) {
      try {
        const marked = await deps.completeJob(job.id, job.leaseToken);
        if (marked) {
          completed += 1;
          logEvent('info', 'imagekit_outbox_deleted', {
            jobId: job.id,
            fileId: job.fileId,
            notFound: deleteResult.notFound,
            attempt: job.attempts,
          });
        } else {
          logEvent('warn', 'imagekit_outbox_stale_lease_complete_skipped', {
            jobId: job.id,
            fileId: job.fileId,
            attempt: job.attempts,
          });
        }
      } catch (err) {
        bookkeepingErrors += 1;
        logEvent('error', 'imagekit_outbox_bookkeeping_error', {
          stage: 'complete',
          jobId: job.id,
          fileId: job.fileId,
          attempt: job.attempts,
          message: err instanceof Error ? err.message : String(err),
        });
      }
      continue;
    }

    const failure = deleteResult as Extract<ImageKitDeleteResult, { deleted: false }>;
    const backoffSeconds = computeRetryBackoffSeconds(job.attempts);
    const willDeadLetter = !failure.retryable || job.attempts >= job.maxAttempts;
    try {
      await deps.failJob(job.id, job.leaseToken, failure.error, failure.retryable, backoffSeconds);
      if (willDeadLetter) {
        deadLettered += 1;
        logEvent('error', 'imagekit_outbox_dead_letter', {
          jobId: job.id,
          fileId: job.fileId,
          attempt: job.attempts,
          status: failure.status,
        });
      } else {
        retried += 1;
        logEvent('warn', 'imagekit_outbox_retry_scheduled', {
          jobId: job.id,
          fileId: job.fileId,
          attempt: job.attempts,
          backoffSeconds,
          status: failure.status,
        });
      }
    } catch (err) {
      bookkeepingErrors += 1;
      logEvent('error', 'imagekit_outbox_bookkeeping_error', {
        stage: 'fail',
        jobId: job.id,
        fileId: job.fileId,
        attempt: job.attempts,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    claimed: jobs.length,
    completed,
    retried,
    deadLettered,
    bookkeepingErrors,
    skippedMigrationPending: false,
    abortedForShutdown,
  };
}

let pollTimer: NodeJS.Timeout | null = null;
let activeRun: Promise<void> | null = null;
let activeAbortController: AbortController | null = null;
let rerunRequested = false;
let shuttingDown = false;
let migrationPendingWarned = false;

function schedulePass(): void {
  if (shuttingDown) return;
  if (activeRun) {
    rerunRequested = true;
    return;
  }

  const controller = new AbortController();
  activeAbortController = controller;

  activeRun = (async () => {
    try {
      do {
        rerunRequested = false;
        const summary = await runImageKitDeletionBatch({ signal: controller.signal });
        if (summary.skippedMigrationPending) {
          if (!migrationPendingWarned) {
            migrationPendingWarned = true;
            logEvent('warn', 'imagekit_outbox_migration_pending', {
              migration: '005_imagekit_deletion_outbox',
            });
          }
          break;
        }
        migrationPendingWarned = false;
        if (summary.abortedForShutdown) {
          break;
        }
      } while (rerunRequested && !shuttingDown);
    } catch (err) {
      logEvent('error', 'imagekit_outbox_worker_error', {
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
      activeRun = null;
    }
  })();
}

/**
 * Fires a non-blocking immediate worker pass after an admin mutation commits outbox rows.
 */
export function kickImageKitDeletionWorker(): void {
  if (shuttingDown || !isDatabaseConfigured()) return;
  setImmediate(schedulePass);
}

export function startImageKitDeletionWorker(options: { intervalMs?: number } = {}): void {
  if (pollTimer || shuttingDown || !isDatabaseConfigured()) return;
  const intervalMs = Math.max(5_000, Math.min(300_000, Math.floor(options.intervalMs ?? 30_000)));
  pollTimer = setInterval(schedulePass, intervalMs);
  pollTimer.unref();
  kickImageKitDeletionWorker();
}

export async function stopImageKitDeletionWorker(
  timeoutMs: number = DEFAULT_WORKER_SHUTDOWN_TIMEOUT_MS
): Promise<void> {
  shuttingDown = true;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (activeAbortController && !activeAbortController.signal.aborted) {
    activeAbortController.abort();
  }
  if (!activeRun) return;
  const safeTimeoutMs = Math.max(100, Math.min(DEFAULT_WORKER_SHUTDOWN_TIMEOUT_MS, Math.floor(timeoutMs)));
  await Promise.race([
    activeRun,
    new Promise<void>((resolve) => {
      const t = setTimeout(resolve, safeTimeoutMs);
      t.unref();
    }),
  ]);
}
