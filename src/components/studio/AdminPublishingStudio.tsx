import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { BackButton } from '../BackButton';
import { AppIcon, EmptyState, ErrorState, SkeletonBox } from '../ui';
import { WebtoonReaderModal } from '../WebtoonReaderModal';
import { useBackLayer } from '../../navigation/NavigationContext';
import { useLanguage } from '../../utils/i18n';
import type { CatalogPanel } from '../../utils/webtoonCatalogApi';
import type { WebtoonEpisode, WebtoonItem } from '../../data/webtoonData';
import {
  AdminCatalogApiError,
  fetchStudioStatus,
  getStudioSeries,
  listStudioChapters,
  listStudioPanels,
  listStudioSeries,
} from '../../utils/adminCatalogApi';
import { StudioSeriesList } from './StudioSeriesList';
import { StudioSeriesEditor } from './StudioSeriesEditor';
import { StudioChapterEditor } from './StudioChapterEditor';
import { StudioDeletionOutbox } from './StudioDeletionOutbox';
import { formatStudioLoadError } from './uploadQueueLogic';
import type {
  StudioChapter,
  StudioPanel,
  StudioSeries,
  StudioStatus,
} from './studioTypes';

type StudioView =
  | { kind: 'list' }
  | { kind: 'series'; seriesId: string | null }
  | { kind: 'chapter'; seriesId: string; chapterId: string | null }
  | { kind: 'cleanup' };

interface PreviewPayload {
  webtoon: WebtoonItem;
  chapters: WebtoonEpisode[];
  panelsByChapterId: Record<string, CatalogPanel[]>;
  initialTab: 'details' | 'reader';
  initialEpisodeId?: string;
}

export interface AdminPublishingStudioProps {
  onBack: () => void;
  initialSeriesId?: string;
  initialChapterId?: string;
  theme?: 'light' | 'dark';
}

function toPreviewWebtoonItem(series: StudioSeries, chapters: StudioChapter[]): WebtoonItem {
  const mappedEps = chapters.map((ch) => toPreviewEpisode(ch, series.coverUrl));
  return {
    id: series.id,
    title: series.title,
    author: series.authorName,
    genre: series.genre,
    subGenres: series.subGenres,
    summary: series.summary,
    coverImage: series.coverUrl,
    bannerImage: series.bannerUrl || undefined,
    rating: 0,
    viewsCount: '',
    subscribersCount: '',
    subLabel: '',
    totalEpisodes: chapters.length,
    isLiveCatalog: false,
    hasAggregateStats: false,
    dayOfWeek: series.dayOfWeek || undefined,
    episodes: mappedEps,
  };
}

function toPreviewEpisode(ch: StudioChapter, fallbackCover: string): WebtoonEpisode {
  return {
    id: ch.id,
    number: ch.episodeNumber,
    title: ch.title,
    thumbnail: ch.thumbnailUrl || fallbackCover,
    date: '',
    likes: 0,
    isFree: ch.isFree,
    panels: [],
    panelCount: ch.panelCount,
    publishedAt: ch.publishedAt ?? undefined,
  };
}

function toPreviewCatalogPanels(panels: StudioPanel[]): CatalogPanel[] {
  return panels.map((p) => ({
    id: p.id,
    chapterId: p.chapterId,
    seriesId: p.seriesId,
    panelOrder: p.panelOrder,
    cdnUrl: p.cdnUrl,
    mimeType: p.mimeType,
    width: p.width,
    height: p.height,
  }));
}

export const AdminPublishingStudio: React.FC<AdminPublishingStudioProps> = ({
  onBack,
  initialSeriesId,
  initialChapterId,
  theme,
}) => {
  const { t } = useLanguage();

  const [status, setStatus] = useState<StudioStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [view, setView] = useState<StudioView>(() => {
    if (initialSeriesId && initialChapterId) {
      return { kind: 'chapter', seriesId: initialSeriesId, chapterId: initialChapterId };
    }
    if (initialSeriesId) {
      return { kind: 'series', seriesId: initialSeriesId };
    }
    return { kind: 'list' };
  });

  const [seriesList, setSeriesList] = useState<StudioSeries[]>([]);
  const [seriesListLoading, setSeriesListLoading] = useState(false);
  const [seriesListError, setSeriesListError] = useState<string | null>(null);

  const [activeSeries, setActiveSeries] = useState<StudioSeries | null>(null);
  const [chapters, setChapters] = useState<StudioChapter[]>([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [seriesLoadError, setSeriesLoadError] = useState<string | null>(null);

  const [activeChapter, setActiveChapter] = useState<StudioChapter | null>(null);
  const [panels, setPanels] = useState<StudioPanel[]>([]);
  const [panelsLoading, setPanelsLoading] = useState(false);
  const [panelsLoadError, setPanelsLoadError] = useState<string | null>(null);

  const [previewPayload, setPreviewPayload] = useState<PreviewPayload | null>(null);

  const seriesRequestIdRef = useRef(0);
  const panelsRequestIdRef = useRef(0);
  const hydratedDeepLinkKeyRef = useRef<string | null>(null);
  const activeChapterIdRef = useRef<string | null>(null);
  activeChapterIdRef.current = activeChapter?.id ?? null;
  const statusAuthorizedRef = useRef(false);
  statusAuthorizedRef.current = Boolean(status?.authorized);

  const clearInMemoryDraftState = useCallback(() => {
    seriesRequestIdRef.current += 1;
    panelsRequestIdRef.current += 1;
    hydratedDeepLinkKeyRef.current = null;
    statusAuthorizedRef.current = false;
    setStatus(null);
    setSeriesList([]);
    setSeriesListError(null);
    setActiveSeries(null);
    setChapters([]);
    setSeriesLoadError(null);
    setActiveChapter(null);
    setPanels([]);
    setPanelsLoadError(null);
    setPreviewPayload(null);
    setView({ kind: 'list' });
  }, []);

  const handleAuthLost = useCallback(() => {
    clearInMemoryDraftState();
    setAccessDenied(true);
  }, [clearInMemoryDraftState]);

  const loadStatus = useCallback(async () => {
    // Only show full-screen loading skeleton before initial authorization so
    // non-fatal re-checks never unmount active editors or abort uploads.
    const isInitialLoad = !statusAuthorizedRef.current;
    if (isInitialLoad) {
      setStatusLoading(true);
    }
    setAccessDenied(false);
    setStatusError(null);
    try {
      const result = await fetchStudioStatus({ suppressSessionExpired: true });
      if (!result.authorized) {
        clearInMemoryDraftState();
        setAccessDenied(true);
        return;
      }
      setStatus(result);
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        clearInMemoryDraftState();
        setAccessDenied(true);
        return;
      }
      if (isInitialLoad) {
        setStatusError(
          err instanceof Error
            ? err.message
            : t('studio_status_unavailable', 'Publishing Studio is currently unavailable.')
        );
      }
    } finally {
      if (isInitialLoad) {
        setStatusLoading(false);
      }
    }
  }, [clearInMemoryDraftState, t]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const loadSeriesList = useCallback(async () => {
    setSeriesListLoading(true);
    setSeriesListError(null);
    try {
      const list = await listStudioSeries();
      setSeriesList(list);
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        handleAuthLost();
        return;
      }
      setSeriesListError(
        err instanceof Error
          ? err.message
          : t('studio_series_load_error', 'Unable to load series.')
      );
    } finally {
      setSeriesListLoading(false);
    }
  }, [handleAuthLost, t]);

  useEffect(() => {
    if (status?.authorized && status.catalogReady) {
      loadSeriesList();
    }
  }, [status?.authorized, status?.catalogReady, loadSeriesList]);

  const loadSeriesAndChapters = useCallback(
    async (seriesId: string) => {
      const requestId = ++seriesRequestIdRef.current;
      setChaptersLoading(true);
      setSeriesLoadError(null);
      try {
        const [s, chs] = await Promise.all([
          getStudioSeries(seriesId),
          listStudioChapters(seriesId),
        ]);
        if (requestId !== seriesRequestIdRef.current) return null;
        setActiveSeries(s);
        setChapters(chs);
        return { series: s, chapters: chs };
      } catch (err) {
        if (requestId !== seriesRequestIdRef.current) return null;
        if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
          handleAuthLost();
          return null;
        }
        const statusCode = err instanceof AdminCatalogApiError ? err.status : null;
        setActiveSeries(null);
        setChapters([]);
        setSeriesLoadError(
          formatStudioLoadError(
            statusCode,
            err instanceof Error ? err.message : undefined,
            'series',
            t
          )
        );
        return null;
      } finally {
        if (requestId === seriesRequestIdRef.current) {
          setChaptersLoading(false);
        }
      }
    },
    [handleAuthLost, t]
  );

  const loadChapterAndPanels = useCallback(
    async (seriesId: string, chapterId: string) => {
      const requestId = ++panelsRequestIdRef.current;
      setPanelsLoading(true);
      setPanelsLoadError(null);
      try {
        const list = await listStudioPanels(seriesId, chapterId);
        if (requestId !== panelsRequestIdRef.current) return null;
        setPanels(list);
        return list;
      } catch (err) {
        if (requestId !== panelsRequestIdRef.current) return null;
        if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
          handleAuthLost();
          return null;
        }
        const statusCode = err instanceof AdminCatalogApiError ? err.status : null;
        setPanelsLoadError(
          formatStudioLoadError(
            statusCode,
            err instanceof Error ? err.message : undefined,
            'panels',
            t
          )
        );
        return null;
      } finally {
        if (requestId === panelsRequestIdRef.current) {
          setPanelsLoading(false);
        }
      }
    },
    [handleAuthLost, t]
  );

  // Hydrate initial deep-linked series / chapter once authorized & catalog ready
  useEffect(() => {
    if (!status?.authorized || !status.catalogReady) return;
    const deepLinkKey = initialSeriesId
      ? `${initialSeriesId}::${initialChapterId || ''}`
      : null;
    if (!deepLinkKey || hydratedDeepLinkKeyRef.current === deepLinkKey) return;
    hydratedDeepLinkKeyRef.current = deepLinkKey;

    if (initialSeriesId && initialChapterId) {
      loadSeriesAndChapters(initialSeriesId).then((res) => {
        if (!res) return;
        const found = res.chapters.find((c) => c.id === initialChapterId) || null;
        if (!found) {
          setActiveChapter(null);
          setSeriesLoadError(formatStudioLoadError(404, undefined, 'chapter', t));
          return;
        }
        setActiveChapter(found);
        loadChapterAndPanels(initialSeriesId, found.id);
      });
    } else if (initialSeriesId) {
      loadSeriesAndChapters(initialSeriesId);
    }
  }, [
    status?.authorized,
    status?.catalogReady,
    initialSeriesId,
    initialChapterId,
    loadSeriesAndChapters,
    loadChapterAndPanels,
    t,
  ]);

  const handleInternalBack = useCallback(() => {
    if (previewPayload) {
      setPreviewPayload(null);
      return;
    }
    if (view.kind === 'chapter') {
      panelsRequestIdRef.current += 1;
      setActiveChapter(null);
      setPanels([]);
      setPanelsLoadError(null);
      setSeriesLoadError(null);
      setView({ kind: 'series', seriesId: view.seriesId });
      return;
    }
    if (view.kind === 'series' || view.kind === 'cleanup') {
      seriesRequestIdRef.current += 1;
      panelsRequestIdRef.current += 1;
      setActiveSeries(null);
      setChapters([]);
      setSeriesLoadError(null);
      setPanelsLoadError(null);
      setView({ kind: 'list' });
      return;
    }
    onBack();
  }, [previewPayload, view, onBack]);

  useBackLayer(
    view.kind !== 'list' || Boolean(previewPayload),
    handleInternalBack,
    'studio-internal-nav'
  );

  const handleOpenSeries = async (seriesId: string) => {
    const existing = seriesList.find((s) => s.id === seriesId) || null;
    setActiveSeries(existing);
    setChapters([]);
    setSeriesLoadError(null);
    setView({ kind: 'series', seriesId });
    await loadSeriesAndChapters(seriesId);
  };

  const handleCreateSeries = () => {
    seriesRequestIdRef.current += 1;
    setActiveSeries(null);
    setChapters([]);
    setSeriesLoadError(null);
    setView({ kind: 'series', seriesId: null });
  };

  const handleOpenChapter = async (seriesId: string, chapterId: string) => {
    const found = chapters.find((c) => c.id === chapterId) || null;
    setActiveChapter(found);
    setPanels([]);
    setPanelsLoadError(null);
    setView({ kind: 'chapter', seriesId, chapterId });
    await loadChapterAndPanels(seriesId, chapterId);
  };

  const handleCreateChapter = (seriesId: string) => {
    panelsRequestIdRef.current += 1;
    setActiveChapter(null);
    setPanels([]);
    setPanelsLoadError(null);
    setView({ kind: 'chapter', seriesId, chapterId: null });
  };

  const handlePreviewSeries = (draftSeries: StudioSeries) => {
    const panelsByChapterId: Record<string, CatalogPanel[]> = {};
    if (activeChapter && panels.length > 0) {
      panelsByChapterId[activeChapter.id] = toPreviewCatalogPanels(panels);
    }
    setPreviewPayload({
      webtoon: toPreviewWebtoonItem(draftSeries, chapters),
      chapters: chapters.map((ch) => toPreviewEpisode(ch, draftSeries.coverUrl)),
      panelsByChapterId,
      initialTab: 'details',
    });
  };

  const handlePreviewChapter = (draftChapter: StudioChapter, draftPanels: StudioPanel[]) => {
    if (!activeSeries) return;
    const mergedChapters = chapters.some((c) => c.id === draftChapter.id)
      ? chapters.map((c) => (c.id === draftChapter.id ? draftChapter : c))
      : [...chapters, draftChapter];
    setPreviewPayload({
      webtoon: toPreviewWebtoonItem(activeSeries, mergedChapters),
      chapters: mergedChapters.map((ch) => toPreviewEpisode(ch, activeSeries.coverUrl)),
      panelsByChapterId: {
        [draftChapter.id]: toPreviewCatalogPanels(draftPanels),
      },
      initialTab: 'reader',
      initialEpisodeId: draftChapter.id,
    });
  };

  const suggestedEpisodeNumber =
    chapters.reduce((max, c) => Math.max(max, c.episodeNumber), 0) + 1;

  const headerTitle =
    view.kind === 'cleanup'
      ? t('studio_cleanup_queue', 'Cleanup Queue')
      : view.kind === 'chapter'
      ? activeChapter
        ? `Ep. ${activeChapter.episodeNumber}`
        : t('studio_new_chapter', 'New Chapter')
      : view.kind === 'series'
      ? activeSeries
        ? activeSeries.title
        : t('studio_new_series', 'New Series')
      : t('studio_title', 'Publishing Studio');

  return (
    <div className="min-h-full w-full bg-white dark:bg-black text-black dark:text-white flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/92 dark:bg-black/92 backdrop-blur-md border-b border-black/[0.06] dark:border-white/[0.08] pt-safe">
        <div className="max-w-3xl mx-auto h-12 px-4 flex items-center justify-between gap-2">
          <div className="min-w-[76px] shrink-0 flex items-center justify-start">
            <BackButton
              id="studio-back-button"
              onClick={handleInternalBack}
            />
          </div>
          <h1 className="text-[17px] font-semibold truncate flex-1 text-center">
            {headerTitle}
          </h1>
          <div className="min-w-[76px] shrink-0" />
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 pt-4 pb-8 pb-safe">
        {statusLoading ? (
          <div className="space-y-3" aria-busy="true">
            <SkeletonBox className="h-12 w-full rounded-2xl" />
            <SkeletonBox className="h-24 w-full rounded-2xl" />
            <SkeletonBox className="h-24 w-full rounded-2xl" />
            <SkeletonBox className="h-24 w-full rounded-2xl" />
          </div>
        ) : accessDenied ? (
          <EmptyState
            icon={<AppIcon icon={ShieldAlert} size="hero" />}
            title={t('studio_access_denied_title', 'Owner access required')}
            description={t(
              'studio_access_denied_desc',
              'Publishing Studio is restricted to the authorized owner account.'
            )}
            actionLabel={t('back', 'Back')}
            onAction={onBack}
          />
        ) : statusError || !status ? (
          <ErrorState
            title={t('studio_status_unavailable_title', 'Studio unavailable')}
            description={
              statusError ||
              t('studio_status_unavailable', 'Publishing Studio is currently unavailable.')
            }
            onRetry={loadStatus}
            retryLabel={t('retry', 'Retry')}
          />
        ) : (
          <div className="space-y-4">
            {/* Migration Pending Notice */}
            {!status.catalogReady && (
              <div className="p-3.5 rounded-2xl bg-[#FF9500]/12 border border-[#FF9500]/25 flex items-start gap-3">
                <AppIcon icon={AlertTriangle} size="md" className="text-[#FF9500] mt-0.5" />
                <div className="space-y-0.5 text-[13px]">
                  <p className="font-semibold text-black dark:text-white">
                    {t('studio_catalog_pending_title', 'Catalog setup pending')}
                  </p>
                  <p className="text-[#636366] dark:text-[#98989D]">
                    {t(
                      'studio_catalog_pending_desc',
                      'The database catalog migrations (004 and 005) have not been applied yet. Once applied, you can create, upload, and publish series here.'
                    )}
                  </p>
                </div>
              </div>
            )}

            {/* Storage Capability Notice */}
            {status.catalogReady && !status.storage.configured && (
              <div className="p-3.5 rounded-2xl bg-[#0A84FF]/10 border border-[#0A84FF]/20 flex items-start gap-3">
                <AppIcon icon={AlertTriangle} size="md" className="text-[#0A84FF] mt-0.5" />
                <div className="space-y-0.5 text-[13px]">
                  <p className="font-semibold text-black dark:text-white">
                    {t('studio_storage_unconfigured_title', 'Media storage not configured')}
                  </p>
                  <p className="text-[#636366] dark:text-[#98989D]">
                    {t(
                      'studio_storage_unconfigured_desc',
                      'You can manage series and chapter text now. Media uploads will be enabled once server storage is configured.'
                    )}
                  </p>
                </div>
              </div>
            )}

            {view.kind === 'list' && (
              <StudioSeriesList
                series={seriesList}
                isLoading={seriesListLoading}
                error={seriesListError}
                catalogReady={status.catalogReady}
                onRetry={loadSeriesList}
                onCreateSeries={handleCreateSeries}
                onOpenSeries={handleOpenSeries}
                onOpenCleanupQueue={() => setView({ kind: 'cleanup' })}
              />
            )}

            {view.kind === 'cleanup' && status.catalogReady && (
              <StudioDeletionOutbox onAuthLost={handleAuthLost} />
            )}

            {view.kind === 'series' && status.catalogReady && (
              seriesLoadError ? (
                <ErrorState
                  title={t('studio_series_load_error', 'Unable to load series')}
                  description={seriesLoadError}
                  onRetry={
                    view.seriesId
                      ? () => loadSeriesAndChapters(view.seriesId!)
                      : undefined
                  }
                  retryLabel={t('retry', 'Retry')}
                />
              ) : view.seriesId !== null && !activeSeries && chaptersLoading ? (
                <div className="space-y-3" aria-busy="true">
                  <SkeletonBox className="h-12 w-full rounded-2xl" />
                  <SkeletonBox className="h-44 w-full rounded-2xl" />
                </div>
              ) : (
                <StudioSeriesEditor
                  series={activeSeries}
                  chapters={chapters}
                  isChaptersLoading={chaptersLoading}
                  storageCapabilities={status.storage}
                  onSaved={(saved) => {
                    setSeriesLoadError(null);
                    setActiveSeries(saved);
                    setSeriesList((prev) => {
                      const exists = prev.some((s) => s.id === saved.id);
                      return exists
                        ? prev.map((s) => (s.id === saved.id ? saved : s))
                        : [saved, ...prev];
                    });
                    if (view.seriesId === null) {
                      setView({ kind: 'series', seriesId: saved.id });
                    }
                  }}
                  onDeleted={(seriesId) => {
                    setSeriesList((prev) => prev.filter((s) => s.id !== seriesId));
                    setActiveSeries(null);
                    setChapters([]);
                    setSeriesLoadError(null);
                    setView({ kind: 'list' });
                  }}
                  onCreateChapter={() => {
                    if (activeSeries) handleCreateChapter(activeSeries.id);
                  }}
                  onOpenChapter={(chapterId) => {
                    if (activeSeries) handleOpenChapter(activeSeries.id, chapterId);
                  }}
                  onPreviewSeries={handlePreviewSeries}
                  onAuthLost={handleAuthLost}
                />
              )
            )}

            {view.kind === 'chapter' && status.catalogReady && (
              seriesLoadError ? (
                <ErrorState
                  title={t('studio_chapter_load_error', 'Unable to load chapter')}
                  description={seriesLoadError}
                  onRetry={() => {
                    loadSeriesAndChapters(view.seriesId).then((res) => {
                      if (!res || !view.chapterId) return;
                      const found = res.chapters.find((c) => c.id === view.chapterId) || null;
                      if (!found) {
                        setSeriesLoadError(formatStudioLoadError(404, undefined, 'chapter', t));
                        return;
                      }
                      setActiveChapter(found);
                      loadChapterAndPanels(view.seriesId, found.id);
                    });
                  }}
                  retryLabel={t('retry', 'Retry')}
                />
              ) : !activeSeries ? (
                <div className="space-y-3" aria-busy="true">
                  <SkeletonBox className="h-12 w-full rounded-2xl" />
                  <SkeletonBox className="h-44 w-full rounded-2xl" />
                </div>
              ) : (
                <StudioChapterEditor
                  key={`${activeSeries.id}:${view.chapterId || 'new-chapter'}`}
                  series={activeSeries}
                  chapter={activeChapter}
                  suggestedEpisodeNumber={suggestedEpisodeNumber}
                  panels={panels}
                  isPanelsLoading={panelsLoading}
                  panelsError={panelsLoadError}
                  onRetryPanels={
                    activeChapter
                      ? () => loadChapterAndPanels(activeSeries.id, activeChapter.id)
                      : undefined
                  }
                  storageCapabilities={status.storage}
                  onChapterSaved={(saved) => {
                    setActiveChapter(saved);
                    setChapters((prev) => {
                      const exists = prev.some((c) => c.id === saved.id);
                      const next = exists
                        ? prev.map((c) => (c.id === saved.id ? saved : c))
                        : [...prev, saved];
                      return next.sort((a, b) => a.episodeNumber - b.episodeNumber);
                    });
                    if (view.chapterId === null) {
                      setView({ kind: 'chapter', seriesId: activeSeries.id, chapterId: saved.id });
                    }
                  }}
                  onChapterDeleted={(chapterId) => {
                    setChapters((prev) => prev.filter((c) => c.id !== chapterId));
                    setActiveChapter(null);
                    setPanels([]);
                    setPanelsLoadError(null);
                    setView({ kind: 'series', seriesId: activeSeries.id });
                  }}
                  onPanelsChange={(nextPanels) => {
                    setPanels(nextPanels);
                    const targetChapterId = activeChapterIdRef.current;
                    if (!targetChapterId) return;
                    setActiveChapter((prev) => {
                      if (!prev || prev.id !== targetChapterId) return prev;
                      const demoted = prev.status === 'published' && nextPanels.length === 0;
                      return {
                        ...prev,
                        panelCount: nextPanels.length,
                        status: demoted ? 'draft' : prev.status,
                      };
                    });
                    setChapters((prevChapters) =>
                      prevChapters.map((c) => {
                        if (c.id !== targetChapterId) return c;
                        const demoted = c.status === 'published' && nextPanels.length === 0;
                        return {
                          ...c,
                          panelCount: nextPanels.length,
                          status: demoted ? 'draft' : c.status,
                        };
                      })
                    );
                  }}
                  onPreviewChapter={handlePreviewChapter}
                  onAuthLost={handleAuthLost}
                />
              )
            )}
          </div>
        )}
      </main>

      {/* Strictly Read-Only Draft Preview Modal */}
      {previewPayload && (
        <WebtoonReaderModal
          isOpen
          webtoon={previewPayload.webtoon}
          initialTab={previewPayload.initialTab}
          initialEpisodeId={previewPayload.initialEpisodeId}
          previewData={{
            chapters: previewPayload.chapters,
            panelsByChapterId: previewPayload.panelsByChapterId,
            label: t('studio_preview_badge', 'Draft Preview · Read-only'),
          }}
          theme={theme}
          onClose={() => setPreviewPayload(null)}
          onBack={() => setPreviewPayload(null)}
        />
      )}
    </div>
  );
};
