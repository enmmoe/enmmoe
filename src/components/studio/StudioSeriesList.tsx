import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  AppIcon,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  SearchBar,
  SkeletonBox,
  SmartImage,
} from '../ui';
import { useLanguage } from '../../utils/i18n';
import type { StudioSeries, StudioSeriesStatus } from './studioTypes';
import { getLocalizedDayLabel, getLocalizedPlacementLabel } from './studioLabels';

type StatusFilter = 'all' | StudioSeriesStatus;

export interface StudioSeriesListProps {
  series: StudioSeries[];
  isLoading: boolean;
  error: string | null;
  catalogReady: boolean;
  onRetry: () => void;
  onCreateSeries: () => void;
  onOpenSeries: (seriesId: string) => void;
  onOpenCleanupQueue: () => void;
}

export const StudioSeriesList: React.FC<StudioSeriesListProps> = ({
  series,
  isLoading,
  error,
  catalogReady,
  onRetry,
  onCreateSeries,
  onOpenSeries,
  onOpenCleanupQueue,
}) => {
  const { language, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const counts = useMemo(() => {
    const out = { all: series.length, published: 0, draft: 0, archived: 0 };
    for (const s of series) {
      if (s.status === 'published') out.published += 1;
      else if (s.status === 'archived') out.archived += 1;
      else out.draft += 1;
    }
    return out;
  }, [series]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return series.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.authorName.toLowerCase().includes(q) ||
        s.genre.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q)
      );
    });
  }, [series, searchQuery, statusFilter]);

  const statusBadge = (status: StudioSeriesStatus) => {
    if (status === 'published') {
      return <Badge variant="success">{t('studio_status_published', 'Published')}</Badge>;
    }
    if (status === 'archived') {
      return <Badge variant="danger">{t('studio_status_archived', 'Archived')}</Badge>;
    }
    return <Badge variant="neutral">{t('studio_status_draft', 'Draft')}</Badge>;
  };

  const filters: Array<{ id: StatusFilter; label: string; count: number }> = [
    { id: 'all', label: t('studio_filter_all', 'All'), count: counts.all },
    { id: 'published', label: t('studio_status_published', 'Published'), count: counts.published },
    { id: 'draft', label: t('studio_status_draft', 'Draft'), count: counts.draft },
    { id: 'archived', label: t('studio_status_archived', 'Archived'), count: counts.archived },
  ];

  return (
    <div className="space-y-4 pb-8">
      {/* Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Button
            id="studio-new-series-btn"
            variant="primary"
            size="sm"
            disabled={!catalogReady}
            leftIcon={<AppIcon icon={Plus} size="sm" />}
            onClick={onCreateSeries}
          >
            {t('studio_new_series', 'New Series')}
          </Button>
          <Button
            id="studio-cleanup-queue-btn"
            variant="secondary"
            size="sm"
            disabled={!catalogReady}
            leftIcon={<AppIcon icon={Trash2} size="sm" />}
            onClick={onOpenCleanupQueue}
          >
            {t('studio_cleanup_queue', 'Cleanup Queue')}
          </Button>
        </div>

        <button
          type="button"
          onClick={onRetry}
          disabled={isLoading || !catalogReady}
          aria-label={t('studio_refresh', 'Refresh')}
          className="min-h-[36px] px-3.5 rounded-full bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[#0A84FF] text-[14px] font-medium inline-flex items-center gap-1.5 cursor-pointer active:opacity-75 transition-opacity duration-150 disabled:opacity-45"
        >
          <AppIcon icon={RefreshCw} size="sm" className={isLoading ? 'animate-spin' : ''} />
          <span>{t('studio_refresh', 'Refresh')}</span>
        </button>
      </div>

      {/* Search & Status Filter */}
      <SearchBar
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder={t('studio_search_series', 'Search series, author, or slug')}
        showCancelOnFocus
        cancelLabel={t('cancel', 'Cancel')}
      />

      <div
        role="tablist"
        aria-label={t('studio_filter_status', 'Filter by status')}
        className="grid grid-cols-4 gap-1 p-1 rounded-full bg-[#F2F2F7] dark:bg-[#1C1C1E]"
      >
        {filters.map((f) => {
          const active = statusFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusFilter(f.id)}
              className={`min-h-[34px] px-2.5 rounded-full text-[13px] font-semibold transition-all cursor-pointer truncate ${
                active
                  ? 'bg-white dark:bg-[#2C2C2E] text-black dark:text-white shadow-sm'
                  : 'text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white'
              }`}
            >
              <span>{f.label}</span>
              <span className="ms-1 text-[11px] opacity-75 tabular-nums">{f.count}</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="space-y-2.5" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={`studio-series-skel-${i}`}
              className="p-3 rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] flex items-center gap-3"
            >
              <SkeletonBox className="w-14 h-[74px] rounded-xl shrink-0" />
              <div className="flex-1 space-y-2">
                <SkeletonBox className="h-4 w-3/5 rounded" />
                <SkeletonBox className="h-3.5 w-2/5 rounded" />
                <SkeletonBox className="h-3 w-1/3 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <ErrorState
          title={t('studio_series_load_error', 'Unable to load series')}
          description={error}
          onRetry={onRetry}
          retryLabel={t('retry', 'Retry')}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<AppIcon icon={BookOpen} size="hero" />}
          title={
            series.length === 0
              ? t('studio_no_series_yet', 'No series yet')
              : t('studio_no_matching_series', 'No matching series')
          }
          description={
            series.length === 0
              ? t(
                  'studio_no_series_desc',
                  'Create your first series to upload artwork, organize chapters, and publish.'
                )
              : t('studio_no_matching_desc', 'Try a different search term or status filter.')
          }
          actionLabel={
            series.length === 0 && catalogReady
              ? t('studio_new_series', 'New Series')
              : undefined
          }
          onAction={series.length === 0 && catalogReady ? onCreateSeries : undefined}
        />
      ) : (
        <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenSeries(item.id)}
              className="w-full p-3 flex items-center gap-3 text-start hover:bg-black/[0.025] dark:hover:bg-white/[0.04] transition-colors cursor-pointer ios-press"
            >
              <div className="w-14 h-[74px] rounded-xl overflow-hidden bg-white dark:bg-[#2C2C2E] shrink-0 flex items-center justify-center">
                {item.coverUrl ? (
                  <SmartImage
                    src={item.coverUrl}
                    alt={item.title}
                    imageVariant="cover"
                    aspectClassName="w-full h-full"
                    className="object-cover"
                  />
                ) : (
                  <AppIcon icon={BookOpen} size="md" className="text-[#636366] dark:text-[#98989D]" />
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-2 min-w-0">
                  <p className="text-[16px] font-semibold text-black dark:text-white truncate">
                    {item.title}
                  </p>
                  {statusBadge(item.status)}
                </div>

                <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate">
                  {item.authorName} · {item.genre}
                </p>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-[#636366] dark:text-[#98989D] tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <AppIcon icon={Layers} size="xs" />
                    {t('studio_published_eps_count', '{count} published ep', {
                      count: item.publishedEpisodeCount,
                    })}
                  </span>
                  <span>
                    {getLocalizedPlacementLabel(item.placement, t)}
                    {item.rankOrder ? ` #${item.rankOrder}` : ''}
                  </span>
                  {item.dayOfWeek && (
                    <span>{getLocalizedDayLabel(item.dayOfWeek, language, t, 'short')}</span>
                  )}
                </div>
              </div>

              <AppIcon icon={ChevronRight} size="md" rtlFlip className="text-[#C7C7CC] dark:text-[#636366]" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
