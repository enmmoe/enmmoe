import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import {
  AppIcon,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  SkeletonBox,
  useToast,
} from '../ui';
import { formatLocalizedDate, useLanguage } from '../../utils/i18n';
import {
  AdminCatalogApiError,
  listStudioCleanupJobs,
  retryStudioCleanupJob,
} from '../../utils/adminCatalogApi';
import type { StudioCleanupJob, StudioCleanupJobStatus } from './studioTypes';

type FilterOption = 'all' | StudioCleanupJobStatus;

export interface StudioDeletionOutboxProps {
  onAuthLost: () => void;
}

export const StudioDeletionOutbox: React.FC<StudioDeletionOutboxProps> = ({
  onAuthLost,
}) => {
  const { language, t } = useLanguage();
  const { showToast } = useToast();
  const [filter, setFilter] = useState<FilterOption>('all');
  const [jobs, setJobs] = useState<StudioCleanupJob[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const list = await listStudioCleanupJobs(filter === 'all' ? undefined : filter, 100);
      setJobs(list);
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : t('studio_cleanup_load_error', 'Unable to load cleanup queue.')
      );
    } finally {
      setIsLoading(false);
    }
  }, [filter, onAuthLost, t]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleRetryJob = async (jobId: string) => {
    setRetryingId(jobId);
    try {
      const updated = await retryStudioCleanupJob(jobId);
      setJobs((prev) => prev.map((j) => (j.id === jobId ? updated : j)));
      showToast(t('studio_cleanup_requeued', 'Cleanup job re-queued'), {
        type: 'success',
      });
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      showToast(
        err instanceof Error
          ? err.message
          : t('studio_cleanup_retry_failed', 'Unable to retry cleanup job'),
        { type: 'error' }
      );
    } finally {
      setRetryingId(null);
    }
  };

  const renderStatusBadge = (status: StudioCleanupJobStatus) => {
    switch (status) {
      case 'completed':
        return <Badge variant="success">{t('studio_job_completed', 'Completed')}</Badge>;
      case 'processing':
      case 'pending':
        return <Badge variant="blue">{status === 'processing' ? t('studio_job_processing', 'Processing') : t('studio_job_pending', 'Pending')}</Badge>;
      case 'dead_letter':
      case 'failed':
        return <Badge variant="danger">{status === 'dead_letter' ? t('studio_job_dead_letter', 'Dead Letter') : t('studio_job_failed', 'Failed')}</Badge>;
      default:
        return <Badge variant="neutral">{t('studio_job_cancelled', 'Cancelled')}</Badge>;
    }
  };

  const filterOptions: Array<{ id: FilterOption; label: string }> = [
    { id: 'all', label: t('studio_filter_all', 'All') },
    { id: 'pending', label: t('studio_job_pending', 'Pending') },
    { id: 'processing', label: t('studio_job_processing', 'Processing') },
    { id: 'failed', label: t('studio_job_failed', 'Failed') },
    { id: 'dead_letter', label: t('studio_job_dead_letter', 'Dead Letter') },
    { id: 'completed', label: t('studio_job_completed', 'Completed') },
  ];

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-[20px] font-bold text-black dark:text-white">
            {t('studio_cleanup_queue', 'Cleanup Queue')}
          </h2>
          <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
            {t(
              'studio_cleanup_desc',
              'Replaced or removed media files are retired safely in the background.'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={loadJobs}
          disabled={isLoading}
          className="min-h-[36px] px-3.5 rounded-full bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[#0A84FF] text-[14px] font-medium inline-flex items-center gap-1.5 cursor-pointer active:opacity-75 transition-opacity duration-150 disabled:opacity-45 shrink-0"
        >
          <AppIcon icon={RefreshCw} size="sm" className={isLoading ? 'animate-spin' : ''} />
          <span>{t('studio_refresh', 'Refresh')}</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {filterOptions.map((opt) => {
          const active = filter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`min-h-[32px] px-3.5 rounded-full text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'bg-[#0A84FF] text-white'
                  : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="space-y-2.5" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBox key={`cleanup-skel-${i}`} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <ErrorState
          title={t('studio_cleanup_load_error', 'Unable to load cleanup queue')}
          description={error}
          onRetry={loadJobs}
          retryLabel={t('retry', 'Retry')}
        />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={<AppIcon icon={Trash2} size="hero" />}
          title={t('studio_cleanup_empty', 'Queue is clear')}
          description={t(
            'studio_cleanup_empty_desc',
            'No media cleanup jobs match the selected status.'
          )}
        />
      ) : (
        <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
          {jobs.map((job) => (
            <div key={job.id} className="p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[15px] font-semibold text-black dark:text-white">
                      {job.reason.replace(/_/g, ' ')}
                    </span>
                    {renderStatusBadge(job.status)}
                  </div>
                  <p className="text-[12px] text-[#636366] dark:text-[#98989D] mt-0.5 tabular-nums truncate">
                    {t('studio_job_attempts', 'Attempts {attempts}/{max}', {
                      attempts: job.attempts,
                      max: job.maxAttempts,
                    })}
                    {job.seriesId ? ` · ${job.seriesId}` : ''}
                    {job.chapterId ? ` / ${job.chapterId}` : ''}
                  </p>
                </div>

                {job.status === 'dead_letter' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={retryingId === job.id}
                    leftIcon={<AppIcon icon={RotateCcw} size="xs" />}
                    onClick={() => handleRetryJob(job.id)}
                  >
                    {t('retry', 'Retry')}
                  </Button>
                )}
              </div>

              {job.lastError && (
                <p className="text-[12px] text-[#FF3B30] dark:text-[#FF453A] bg-white/70 dark:bg-black/30 rounded-lg px-2.5 py-1.5 break-words">
                  {job.lastError}
                </p>
              )}

              {job.createdAt && (
                <p className="text-[11px] text-[#636366] dark:text-[#98989D]">
                  {formatLocalizedDate(job.createdAt, language)}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
