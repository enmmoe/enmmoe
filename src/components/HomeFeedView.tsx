import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  BookOpen,
  ChevronRight,
  Gamepad2,
  Heart,
  Star,
} from 'lucide-react';
import { Story, User } from '../types';
import { EnmmoeLogo } from './EnmmoeLogo';
import { StoryAuthorGroup } from '../utils/storyMedia';
import { WebtoonItem } from '../data/webtoonData';
import {
  type CatalogSeries,
  fetchCatalogChapters,
  partitionHomeCatalog,
  toLegacyWebtoonItem,
} from '../utils/webtoonCatalogApi';
import { useWebtoonCatalog } from '../utils/useWebtoonCatalog';
import {
  getLoadedDevPreviewChapters,
  getLoadedDevPreviewContinueSeriesId,
  getLoadedDevPreviewModalData,
  isDevPosterPreviewActive,
  isDevPreviewSeriesId,
  loadDevPosterPreviewFixtures,
} from '../dev/devPosterPreview';
import {
  WebtoonReaderModal,
  getAllReadingProgress,
  getBookReadingProgress,
  getSeriesUserRating,
  saveBookReadingProgress,
} from './WebtoonReaderModal';
import { formatLocalizedNumber, useLanguage } from '../utils/i18n';
import {
  isWebtoonLiked,
  isWebtoonSubscribed,
  loadLikedWebtoons,
  loadSubscribedWebtoons,
  saveLikedWebtoons,
  saveSubscribedWebtoons,
  toggleWebtoonLike,
  toggleWebtoonSubscription,
} from '../utils/webtoonInteractions';
import {
  AppIcon,
  EmptyState,
  ErrorState,
  HomeFeedSkeleton,
  ProgressBar,
  SmartImage,
  useNearestScrollScrolled,
  useToast,
} from './ui';

export interface HomeFeedViewProps {
  currentUser: User;
  stories?: Story[];
  onToggleTheme?: () => void;
  onOpenWebtoon?: (webtoon: WebtoonItem) => void;
  onOpenBook?: (bookId: string, initialEpisodeNumber?: number) => void;
  onOpenChapter?: (chapterId: string, bookId?: string, episodeNumber?: number) => void;
  onOpenUserProfile?: (user: { id: string; name: string; username: string; avatar: string; isVerified?: boolean }) => void;
  onOpenCreate?: () => void;
  onOpenCreateStory?: () => void;
  onOpenAuthorStory?: (authorId: string, group?: StoryAuthorGroup) => void;
  onOpenPulse?: () => void;
  onOpenNotifications?: () => void;
  onOpenGame?: () => void;
  unreadNotificationsCount?: number;
  subscribedWebtoons?: Record<string, boolean>;
  onToggleSubscribe?: (webtoonId: string) => void;
  likedWebtoons?: Record<string, boolean>;
  onToggleLike?: (webtoonId: string) => void;
  isActive?: boolean;
}

interface HomePosterCardProps {
  item: CatalogSeries;
  userId?: string;
  onClick: () => void;
  rank?: number;
  progressPercent?: number;
  currentEpisode?: number;
  kickerText?: string;
  showEpisodesCount?: boolean;
  priorityLoad?: boolean;
}

const HomePosterCard: React.FC<HomePosterCardProps> = ({
  item,
  userId,
  onClick,
  rank,
  progressPercent,
  currentEpisode,
  kickerText,
  showEpisodesCount = false,
  priorityLoad = false,
}) => {
  const { language, t } = useLanguage();
  const userRating = getSeriesUserRating(item.id, userId);
  const episodeCount = item.publishedEpisodeCount;
  const isComingSoon = episodeCount === 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full text-start flex flex-col bg-transparent border-0 p-0 cursor-pointer ios-press focus-visible:outline-none"
    >
      <div className="relative w-full aspect-[3/4] rounded-[14px] overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E] mb-2.5">
        <SmartImage
          src={item.coverUrl || item.bannerUrl}
          fallbackSrc={item.bannerUrl}
          fallbackVariant="poster"
          alt={item.title}
          imageVariant={item.coverUrl ? 'cover' : 'banner'}
          loading={priorityLoad ? 'eager' : 'lazy'}
          aspectClassName="w-full h-full"
          className="object-cover object-[center_14%] transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          fallbackText={item.title}
        />

        {typeof rank === 'number' && (
          <>
            <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />
            <span className="absolute bottom-2.5 start-3 text-[28px] font-bold leading-none tracking-tight text-white tabular-nums drop-shadow-sm">
              {rank}
            </span>
          </>
        )}

        {!isComingSoon && typeof progressPercent === 'number' && progressPercent > 0 && (
          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/30 pointer-events-none">
            <div
              className="h-full bg-[#0A84FF] transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(4, progressPercent))}%` }}
            />
          </div>
        )}
      </div>

      {kickerText && (
        <span className="text-[12px] font-semibold text-[#0A84FF] leading-tight mb-0.5 truncate w-full">
          {kickerText}
        </span>
      )}

      <h3 className="text-[15px] font-semibold text-black dark:text-white line-clamp-1 w-full leading-snug group-hover:text-[#0A84FF] transition-colors">
        {item.title}
      </h3>

      {typeof currentEpisode === 'number' && !isComingSoon ? (
        <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate w-full mt-0.5 leading-tight tabular-nums">
          {t('ep_progress_summary', 'Ep. {current} of {total}', {
            current: formatLocalizedNumber(currentEpisode, language),
            total: formatLocalizedNumber(episodeCount, language),
          })}
          {typeof progressPercent === 'number' ? ` · ${progressPercent}%` : ''}
        </p>
      ) : (
        <p className="text-[13px] text-[#636366] dark:text-[#98989D] flex items-center gap-1.5 truncate w-full mt-0.5 leading-tight tabular-nums">
          {userRating !== null && (
            <span className="inline-flex items-center gap-1 text-black dark:text-white font-medium shrink-0">
              <AppIcon
                icon={Star}
                size="xs"
                active
                filledWhenActive
                className="text-[#FFD60A]"
              />
              <span>{formatLocalizedNumber(userRating, language)}</span>
            </span>
          )}
          <span className="truncate">{item.genre}</span>
          {showEpisodesCount && (
            <span className="shrink-0">
              ·{' '}
              {isComingSoon
                ? t('coming_soon', 'Coming Soon')
                : t('episodes_short_count', '{count} eps', {
                    count: formatLocalizedNumber(episodeCount, language),
                  })}
            </span>
          )}
        </p>
      )}
    </button>
  );
};

interface FeaturedPosterSlideProps {
  item: CatalogSeries;
  index: number;
  isSubscribed: boolean;
  readNowLabel: string;
  comingSoonLabel: string;
  subscribedLabel: string;
  subscribeLabel: string;
  episodeSummary: string;
  onOpenSeries: (item: CatalogSeries) => void;
  onReadNow: (item: CatalogSeries, e: React.MouseEvent) => void;
  onToggleSubscribe: (item: CatalogSeries, e: React.MouseEvent) => void;
}

const FeaturedPosterSlide: React.FC<FeaturedPosterSlideProps> = ({
  item,
  index,
  isSubscribed,
  readNowLabel,
  comingSoonLabel,
  subscribedLabel,
  subscribeLabel,
  episodeSummary,
  onOpenSeries,
  onReadNow,
  onToggleSubscribe,
}) => {
  const stopCarouselPointer = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const hasDistinctBanner = Boolean(item.bannerUrl && item.bannerUrl !== item.coverUrl);
  const isComingSoon = item.publishedEpisodeCount === 0;

  return (
    <div className="relative w-full shrink-0 snap-center overflow-hidden aspect-[3/4] sm:aspect-[16/9] max-h-[480px] bg-black group">
      {hasDistinctBanner ? (
        <>
          <SmartImage
            src={item.coverUrl || item.bannerUrl}
            fallbackSrc={item.bannerUrl}
            fallbackVariant="hero-poster"
            alt={item.title}
            imageVariant={item.coverUrl ? 'cover' : 'banner'}
            loading="eager"
            aspectClassName="w-full h-full sm:hidden"
            className="object-cover object-[center_14%] transition-transform duration-700 ease-out group-hover:scale-[1.02]"
          />
          <SmartImage
            src={item.bannerUrl || item.coverUrl}
            fallbackSrc={item.coverUrl}
            fallbackVariant="hero-poster"
            alt={item.title}
            imageVariant={item.bannerUrl ? 'banner' : 'cover'}
            loading="eager"
            aspectClassName="hidden sm:block w-full h-full"
            className="object-cover object-[center_20%] transition-transform duration-700 ease-out group-hover:scale-[1.02]"
          />
        </>
      ) : (
        <SmartImage
          src={item.coverUrl || item.bannerUrl}
          fallbackSrc={item.bannerUrl}
          fallbackVariant="hero-poster"
          alt={item.title}
          imageVariant={item.coverUrl ? 'cover' : 'banner'}
          loading="eager"
          aspectClassName="w-full h-full"
          className="object-cover object-[center_14%] transition-transform duration-700 ease-out group-hover:scale-[1.02]"
        />
      )}

      {/* Subtle lower scrim for clean text legibility */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/42 via-45% to-transparent pointer-events-none" />

      {/* Sibling full-bleed hit target for opening Series Details without nesting interactive buttons */}
      <button
        type="button"
        aria-label={item.title}
        onClick={() => onOpenSeries(item)}
        className="absolute inset-0 z-10 bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-none"
      />

      {/* Spotlight Metadata & Action Controls */}
      <div className="absolute bottom-0 inset-x-0 z-20 p-5 sm:p-7 text-white pointer-events-none">
        <p className="text-[13px] font-medium text-white/80">
          {item.genre}
          {item.authorName ? ` · ${item.authorName}` : ''}
        </p>

        <h2 className="text-[27px] sm:text-[32px] font-bold tracking-tight leading-[1.12] text-white mt-1 line-clamp-2 text-balance">
          {item.title}
        </h2>

        {item.summary && (
          <p className="text-[14px] sm:text-[15px] text-white/85 line-clamp-2 mt-2 max-w-xl leading-[1.42]">
            {item.summary}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 text-[13px] text-white/85 tabular-nums">
          <span>{episodeSummary}</span>
        </div>

        <div
          className="relative z-30 pointer-events-auto grid grid-cols-2 gap-2.5 mt-4 max-w-sm"
          onClick={stopCarouselPointer}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse') stopCarouselPointer(e);
          }}
        >
          <button
            id={`hero-read-now-btn-${index}`}
            type="button"
            onClick={(e) => (isComingSoon ? onOpenSeries(item) : onReadNow(item, e))}
            className="h-[44px] px-5 rounded-full bg-[#0A84FF] hover:bg-[#0070E0] text-white text-[15px] font-semibold inline-flex items-center justify-center active:scale-[0.98] transition-[transform,background-color] cursor-pointer whitespace-nowrap touch-manipulation"
          >
            {isComingSoon ? comingSoonLabel : readNowLabel}
          </button>

          <button
            id={`hero-subscribe-btn-${index}`}
            type="button"
            aria-pressed={isSubscribed}
            onClick={(e) => onToggleSubscribe(item, e)}
            className={`h-[44px] px-5 rounded-full text-[15px] font-semibold inline-flex items-center justify-center active:scale-[0.98] transition-[transform,background-color] cursor-pointer whitespace-nowrap touch-manipulation ${
              isSubscribed
                ? 'bg-white text-black'
                : 'bg-white/20 hover:bg-white/28 text-white backdrop-blur-md'
            }`}
          >
            {isSubscribed ? subscribedLabel : subscribeLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const HomeFeedView: React.FC<HomeFeedViewProps> = React.memo(({
  currentUser,
  onOpenWebtoon,
  onOpenBook,
  onOpenChapter,
  onOpenNotifications,
  onOpenGame,
  unreadNotificationsCount = 0,
  subscribedWebtoons: externalSubscribed,
  onToggleSubscribe: externalToggleSubscribe,
  likedWebtoons: externalLiked,
  onToggleLike: externalToggleLike,
  isActive = true,
}) => {
  const { language, t } = useLanguage();
  const { showToast } = useToast();
  const {
    data: catalogSeries,
    isLoading: isCatalogLoading,
    error: catalogError,
    retry: retryCatalog,
  } = useWebtoonCatalog({ limit: 100 }, true);

  const rootRef = useRef<HTMLDivElement>(null);
  const isScrolled = useNearestScrollScrolled(rootRef, 10);
  const [readerOpenState, setReaderOpenState] = useState<{
    webtoon: WebtoonItem;
    initialTab: 'episodes' | 'reader';
    episodeId?: string;
    episodeNumber?: number;
  } | null>(null);
  const [activeBannerIdx, setActiveBannerIdx] = useState(0);
  const activeBannerIdxRef = useRef(0);
  const wasActiveRef = useRef(isActive);
  const carouselRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    isDown: boolean;
    startX: number;
    scrollLeft: number;
    dragged: boolean;
  }>({ isDown: false, startX: 0, scrollLeft: 0, dragged: false });
  const localPrefsOwnerRef = useRef<string>(currentUser.id || '');
  const [localSubscribed, setLocalSubscribed] = useState<Record<string, boolean>>(() =>
    loadSubscribedWebtoons(currentUser.id)
  );
  const [localLiked, setLocalLiked] = useState<Record<string, boolean>>(() =>
    loadLikedWebtoons(currentUser.id)
  );
  const [activeScheduleTab, setActiveScheduleTab] = useState<string>('POPULAR');
  const [progressTick, setProgressTick] = useState(0);

  const subscribedIds = externalSubscribed || localSubscribed;
  const likedIds = externalLiked || localLiked;

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogSeries>();
    catalogSeries.forEach((s) => map.set(s.id, s));
    return map;
  }, [catalogSeries]);

  const {
    featured: featuredSlides,
    trending: trendingSeries,
    newReleases: newReleaseSeries,
    recommended: recommendedSeries,
  } = useMemo(() => partitionHomeCatalog(catalogSeries), [catalogSeries]);

  useEffect(() => {
    if (activeBannerIdx >= featuredSlides.length && featuredSlides.length > 0) {
      setActiveBannerIdx(0);
    }
  }, [activeBannerIdx, featuredSlides.length]);

  useEffect(() => {
    const targetId = currentUser.id || '';
    if (localPrefsOwnerRef.current !== targetId) {
      localPrefsOwnerRef.current = targetId;
      setLocalSubscribed(loadSubscribedWebtoons(targetId));
      setLocalLiked(loadLikedWebtoons(targetId));
    }
  }, [currentUser.id]);

  useEffect(() => {
    const targetId = currentUser.id || '';
    if (!externalSubscribed && targetId && localPrefsOwnerRef.current === targetId) {
      saveSubscribedWebtoons(localSubscribed, targetId);
    }
  }, [externalSubscribed, localSubscribed, currentUser.id]);

  useEffect(() => {
    const targetId = currentUser.id || '';
    if (!externalLiked && targetId && localPrefsOwnerRef.current === targetId) {
      saveLikedWebtoons(localLiked, targetId);
    }
  }, [externalLiked, localLiked, currentUser.id]);

  useEffect(() => {
    activeBannerIdxRef.current = activeBannerIdx;
  }, [activeBannerIdx]);

  useEffect(() => {
    setProgressTick((prev) => prev + 1);
  }, [currentUser.id]);

  useEffect(() => {
    const wasActive = wasActiveRef.current;
    wasActiveRef.current = isActive;
    if (!wasActive && isActive) {
      setProgressTick((prev) => prev + 1);
      const restoreScroll = () => {
        if (carouselRef.current && carouselRef.current.clientWidth > 0) {
          carouselRef.current.scrollLeft =
            activeBannerIdxRef.current * carouselRef.current.clientWidth;
        }
      };
      restoreScroll();
      requestAnimationFrame(restoreScroll);
    }
  }, [isActive]);

  // Only show Continue Reading entries matching real live catalog series (or read-only dev preview fixture when preview mode is active)
  const liveContinueReading = useMemo(() => {
    if (catalogById.size === 0) return [];
    const savedAll = getAllReadingProgress(currentUser.id);
    const map = new Map<string, { item: CatalogSeries; episodeNumber: number; updatedAt: number }>();

    Object.entries(savedAll).forEach(([seriesId, prog]) => {
      const liveSeries = catalogById.get(seriesId);
      if (!liveSeries || liveSeries.publishedEpisodeCount === 0) return;
      if (isDevPreviewSeriesId(liveSeries.id)) return;
      map.set(liveSeries.id, {
        item: liveSeries,
        episodeNumber: Math.max(1, prog.episodeNumber || 1),
        updatedAt: prog.updatedAt || 0,
      });
    });

    if (map.size === 0 && import.meta.env?.DEV && !import.meta.env?.PROD && isDevPosterPreviewActive()) {
      const continueId = getLoadedDevPreviewContinueSeriesId();
      const previewFeatured = continueId ? catalogById.get(continueId) : undefined;
      if (previewFeatured && previewFeatured.publishedEpisodeCount > 0) {
        map.set(previewFeatured.id, {
          item: previewFeatured,
          episodeNumber: 1,
          updatedAt: previewFeatured.publishedAt || 1,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [catalogById, currentUser.id, progressTick]);

  const queueAveragePercent = useMemo(() => {
    if (liveContinueReading.length === 0) return 0;
    const sum = liveContinueReading.reduce((acc, entry) => {
      const pct = Math.min(
        100,
        Math.round((entry.episodeNumber / Math.max(1, entry.item.publishedEpisodeCount)) * 100)
      );
      return acc + pct;
    }, 0);
    return Math.round(sum / liveContinueReading.length);
  }, [liveContinueReading]);

  const handleSelectSeries = (item: CatalogSeries, initialEpisodeNumber?: number) => {
    if (onOpenBook) {
      onOpenBook(item.id, initialEpisodeNumber);
      return;
    }
    const adapted = toLegacyWebtoonItem(item);
    if (onOpenWebtoon) {
      onOpenWebtoon(adapted);
      return;
    }
    setReaderOpenState({
      webtoon: adapted,
      initialTab: 'episodes',
      episodeNumber: initialEpisodeNumber,
    });
  };

  const handleReadNow = async (item: CatalogSeries, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (item.publishedEpisodeCount === 0) {
      handleSelectSeries(item);
      return;
    }

    if (isDevPosterPreviewActive() && isDevPreviewSeriesId(item.id)) {
      const loadedChapters =
        getLoadedDevPreviewChapters(item.id) ??
        (await loadDevPosterPreviewFixtures())?.getDevPreviewChapters(item.id) ??
        [];
      if (loadedChapters.length === 0) {
        handleSelectSeries(item);
        return;
      }
      const firstChapter = loadedChapters[0];
      if (onOpenChapter) {
        onOpenChapter(firstChapter.id, item.id, firstChapter.episodeNumber);
        return;
      }
      setReaderOpenState({
        webtoon: toLegacyWebtoonItem(item, loadedChapters),
        initialTab: 'reader',
        episodeId: firstChapter.id,
        episodeNumber: firstChapter.episodeNumber,
      });
      return;
    }

    try {
      const chapters = await fetchCatalogChapters(item.id);
      if (chapters.length === 0) {
        handleSelectSeries(item);
        return;
      }

      const saved = getBookReadingProgress(item.id, currentUser.id);
      const targetChapter =
        (saved
          ? chapters.find(
              (c) => c.id === saved.episodeId || c.episodeNumber === saved.episodeNumber
            )
          : undefined) || chapters[0];

      if (!saved && currentUser.id) {
        saveBookReadingProgress(
          item.id,
          {
            episodeId: targetChapter.id,
            episodeNumber: targetChapter.episodeNumber,
            scrollTop: 0,
            percent: 0,
            updatedAt: Date.now(),
          },
          currentUser.id
        );
      }

      if (onOpenChapter) {
        onOpenChapter(targetChapter.id, item.id, targetChapter.episodeNumber);
        return;
      }

      setReaderOpenState({
        webtoon: toLegacyWebtoonItem(item, chapters),
        initialTab: 'reader',
        episodeId: targetChapter.id,
        episodeNumber: targetChapter.episodeNumber,
      });
    } catch {
      handleSelectSeries(item);
    }
  };

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || el.clientWidth <= 0) return;
    const idx = Math.round(Math.abs(el.scrollLeft) / el.clientWidth);
    const clamped = Math.max(0, Math.min(featuredSlides.length - 1, idx));
    if (clamped !== activeBannerIdx) {
      setActiveBannerIdx(clamped);
    }
  };

  const scrollToBanner = (idx: number) => {
    const el = carouselRef.current;
    setActiveBannerIdx(idx);
    if (el) {
      el.scrollTo({
        left: idx * el.clientWidth,
        behavior: 'smooth',
      });
    }
  };

  const handleToggleSubscribe = (id: string, title?: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (isDevPosterPreviewActive() && isDevPreviewSeriesId(id)) {
      showToast(t('studio_preview_readonly', 'Draft preview is read-only'), {
        type: 'info',
        durationMs: 1800,
      });
      return;
    }
    const nextState = !isWebtoonSubscribed(subscribedIds, id, false);
    if (externalToggleSubscribe) {
      externalToggleSubscribe(id);
    } else {
      setLocalSubscribed((prev) => toggleWebtoonSubscription(prev, id).nextMap);
    }
    showToast(
      nextState
        ? `${title ? `${title} · ` : ''}${t('subscribed', 'Subscribed')}`
        : `${title ? `${title} · ` : ''}${t('unsubscribed', 'Unsubscribed')}`,
      { type: 'success', durationMs: 2000 }
    );
  };

  const handleToggleLike = (id: string, title?: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (isDevPosterPreviewActive() && isDevPreviewSeriesId(id)) {
      showToast(t('studio_preview_readonly', 'Draft preview is read-only'), {
        type: 'info',
        durationMs: 1800,
      });
      return;
    }
    const nextState = !isWebtoonLiked(likedIds, id);
    if (externalToggleLike) {
      externalToggleLike(id);
    } else {
      setLocalLiked((prev) => toggleWebtoonLike(prev, id).nextMap);
    }
    showToast(
      nextState
        ? `${title ? `${title} · ` : ''}${t('liked', 'Liked')}`
        : `${title ? `${title} · ` : ''}${t('removed_from_likes', 'Removed from Likes')}`,
      { type: 'success', durationMs: 1800 }
    );
  };

  const scheduleTabs = ['POPULAR', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

  const filteredGridItems = useMemo(() => {
    return catalogSeries.filter((item) => {
      if (activeScheduleTab === 'POPULAR') return true;
      return item.dayOfWeek === activeScheduleTab;
    });
  }, [catalogSeries, activeScheduleTab]);

  const formatEpisodeSummary = (series: CatalogSeries) => {
    if (series.publishedEpisodeCount === 0) {
      return t('coming_soon', 'Coming Soon');
    }
    return series.publishedEpisodeCount === 1
      ? t('episode_count_one', '1 episode')
      : t('episode_count_many', '{count} episodes', {
          count: formatLocalizedNumber(series.publishedEpisodeCount, language),
        });
  };

  const renderBody = () => {
    if (isCatalogLoading && catalogSeries.length === 0) {
      return <HomeFeedSkeleton />;
    }

    if (catalogError && catalogSeries.length === 0) {
      return (
        <ErrorState
          title={t('catalog_unavailable_title', 'Catalog unavailable')}
          description={
            catalogError.status === 503
              ? t(
                  'catalog_service_pending',
                  'The webtoon catalog is temporarily unavailable. Please try again shortly.'
                )
              : t(
                  'catalog_load_error',
                  'Unable to load webtoons right now. Check your connection and try again.'
                )
          }
          onRetry={retryCatalog}
          retryLabel={t('retry', 'Retry')}
        />
      );
    }

    if (catalogSeries.length === 0) {
      return (
        <EmptyState
          icon={<AppIcon icon={BookOpen} size="hero" />}
          title={t('catalog_empty_title', 'No webtoons published yet')}
          description={t(
            'catalog_empty_desc',
            'New original stories will appear here as soon as they are published'
          )}
          actionLabel={t('refresh', 'Refresh')}
          onAction={retryCatalog}
        />
      );
    }

    return (
      <div className="max-w-5xl mx-auto space-y-6 pt-2">
        {catalogError && (
          <div className="px-4">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#F2F2F7] dark:bg-[#1C1C1E] px-3.5 py-2.5 text-[13px]">
              <span className="text-[#636366] dark:text-[#98989D] truncate">
                {t('catalog_refresh_failed', 'Showing cached catalog. Refresh failed.')}
              </span>
              <button
                type="button"
                onClick={retryCatalog}
                className="font-semibold text-[#0A84FF] shrink-0 cursor-pointer"
              >
                {t('retry', 'Retry')}
              </button>
            </div>
          </div>
        )}

        {/* Cinematic Edge-Aware Featured Series Carousel */}
        {featuredSlides.length > 0 && (
          <section aria-label={t('featured_series', 'Featured Series')} className="px-4">
            <div
              ref={carouselRef}
              onScroll={handleCarouselScroll}
              onPointerDown={(e) => {
                const target = e.target as HTMLElement | null;
                if (
                  e.pointerType !== 'mouse' ||
                  e.button !== 0 ||
                  !carouselRef.current ||
                  target?.closest('button, a, input')
                ) {
                  dragStateRef.current.isDown = false;
                  dragStateRef.current.dragged = false;
                  return;
                }
                dragStateRef.current = {
                  isDown: true,
                  startX: e.clientX,
                  scrollLeft: carouselRef.current.scrollLeft,
                  dragged: false,
                };
              }}
              onPointerMove={(e) => {
                const st = dragStateRef.current;
                if (!st.isDown || e.pointerType !== 'mouse' || !carouselRef.current) return;
                const dx = e.clientX - st.startX;
                if (Math.abs(dx) > 6) st.dragged = true;
                carouselRef.current.scrollLeft = st.scrollLeft - dx;
              }}
              onPointerUp={() => {
                const st = dragStateRef.current;
                if (!st.isDown || !carouselRef.current) return;
                st.isDown = false;
                const el = carouselRef.current;
                if (st.dragged && el.clientWidth > 0) {
                  const targetIdx = Math.max(
                    0,
                    Math.min(featuredSlides.length - 1, Math.round(Math.abs(el.scrollLeft) / el.clientWidth))
                  );
                  scrollToBanner(targetIdx);
                  setTimeout(() => {
                    dragStateRef.current.dragged = false;
                  }, 0);
                } else {
                  st.dragged = false;
                }
              }}
              onPointerCancel={() => {
                dragStateRef.current.isDown = false;
                dragStateRef.current.dragged = false;
              }}
              onPointerLeave={() => {
                dragStateRef.current.isDown = false;
                dragStateRef.current.dragged = false;
              }}
              style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
              className="w-full flex overflow-x-auto snap-x snap-mandatory no-scrollbar rounded-[20px]"
            >
              {featuredSlides.map((item, idx) => {
                const isSlideSubscribed = isWebtoonSubscribed(subscribedIds, item.id, false);
                return (
                  <FeaturedPosterSlide
                    key={item.id}
                    item={item}
                    index={idx}
                    isSubscribed={isSlideSubscribed}
                    readNowLabel={t('read_now', 'Read Now')}
                    comingSoonLabel={t('coming_soon', 'Coming Soon')}
                    subscribedLabel={t('subscribed', 'Subscribed')}
                    subscribeLabel={t('subscribe', 'Subscribe')}
                    episodeSummary={formatEpisodeSummary(item)}
                    onOpenSeries={(series) => {
                      if (dragStateRef.current.dragged) {
                        dragStateRef.current.dragged = false;
                        return;
                      }
                      handleSelectSeries(series);
                    }}
                    onReadNow={(series, e) => {
                      void handleReadNow(series, e);
                    }}
                    onToggleSubscribe={(series, e) =>
                      handleToggleSubscribe(series.id, series.title, e)
                    }
                  />
                );
              })}
            </div>

            {featuredSlides.length > 1 && (
              <div
                aria-label={t('featured_slides', 'Featured slides')}
                className="flex items-center justify-center gap-1.5 mt-3"
              >
                {featuredSlides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => scrollToBanner(idx)}
                    aria-label={t('featured_slide_n', 'Featured slide {number}', {
                      number: idx + 1,
                    })}
                    aria-current={idx === activeBannerIdx ? 'true' : undefined}
                    className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                      idx === activeBannerIdx
                        ? 'w-5 bg-[#0A84FF]'
                        : 'w-1.5 bg-black/20 dark:bg-white/25 hover:bg-black/35 dark:hover:bg-white/40'
                    }`}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Continue Reading */}
        {liveContinueReading.length > 0 && (
          <section aria-label={t('continue_reading', 'Continue Reading')}>
            <div className="px-4 flex items-baseline justify-between mb-3">
              <h2 className="text-[21px] font-semibold tracking-tight text-black dark:text-white">
                {t('continue_reading', 'Continue Reading')}
              </h2>
              <span className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] tabular-nums">
                {formatLocalizedNumber(liveContinueReading.length, language)}{' '}
                {t('in_progress', 'In Progress')}
              </span>
            </div>

            <div
              style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
              className="px-4 flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1"
            >
              {liveContinueReading.map(({ item, episodeNumber }) => {
                const pct = Math.min(
                  100,
                  Math.round((episodeNumber / Math.max(1, item.publishedEpisodeCount)) * 100)
                );
                return (
                  <div key={item.id} className="w-[146px] sm:w-[164px] shrink-0">
                    <HomePosterCard
                      item={item}
                      userId={currentUser.id}
                      currentEpisode={episodeNumber}
                      progressPercent={pct}
                      priorityLoad
                      onClick={() => handleSelectSeries(item, episodeNumber)}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Trending Now */}
        {trendingSeries.length > 0 && (
          <section aria-label={t('trending_now', 'Trending Now')}>
            <div className="px-4 flex items-baseline justify-between mb-3">
              <h2 className="text-[21px] font-semibold tracking-tight text-black dark:text-white">
                {t('feed_trending', 'Trending Now')}
              </h2>
              <span className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]">
                {t('top_n', 'Top {count}', {
                  count: formatLocalizedNumber(trendingSeries.length, language),
                })}
              </span>
            </div>

            <div
              style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
              className="px-4 flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1"
            >
              {trendingSeries.map((item, idx) => (
                <div key={item.id} className="w-[146px] sm:w-[164px] shrink-0">
                  <HomePosterCard
                    item={item}
                    userId={currentUser.id}
                    rank={item.rankOrder ?? idx + 1}
                    onClick={() => handleSelectSeries(item)}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* New Releases */}
        {newReleaseSeries.length > 0 && (
          <section aria-label={t('new_releases', 'New Releases')}>
            <div className="px-4 flex items-baseline justify-between mb-3">
              <h2 className="text-[21px] font-semibold tracking-tight text-black dark:text-white">
                {t('new_releases', 'New Releases')}
              </h2>
              <span className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]">
                {t('fresh_episodes', 'Fresh Episodes')}
              </span>
            </div>

            <div
              style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
              className="px-4 flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1"
            >
              {newReleaseSeries.map((item) => (
                <div key={item.id} className="w-[146px] sm:w-[164px] shrink-0">
                  <HomePosterCard
                    item={item}
                    userId={currentUser.id}
                    kickerText={
                      item.publishedEpisodeCount === 0
                        ? t('coming_soon', 'Coming Soon')
                        : t('new_label', 'New')
                    }
                    showEpisodesCount
                    onClick={() => handleSelectSeries(item)}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recommended for You */}
        {recommendedSeries.length > 0 && (
          <section aria-label={t('recommended_for_you', 'Recommended for You')}>
            <div className="px-4 flex items-baseline justify-between mb-3">
              <h2 className="text-[21px] font-semibold tracking-tight text-black dark:text-white">
                {t('suggested_for_you', 'Recommended for You')}
              </h2>
              <span className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]">
                {t('based_on_your_taste', 'For You')}
              </span>
            </div>

            <div
              style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
              className="px-4 flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1"
            >
              {recommendedSeries.map((item) => (
                <div key={item.id} className="w-[146px] sm:w-[164px] shrink-0">
                  <HomePosterCard
                    item={item}
                    userId={currentUser.id}
                    showEpisodesCount
                    onClick={() => handleSelectSeries(item)}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Weekly Release Schedule & Catalog Posters */}
        <section aria-label={t('release_schedule', 'Release Schedule')} className="pt-1">
          <div className="px-4 flex items-baseline justify-between mb-3">
            <h2 className="text-[21px] font-semibold tracking-tight text-black dark:text-white">
              {t('weekly_release_schedule', 'Weekly Schedule')}
            </h2>
            <button
              type="button"
              onClick={() => setActiveScheduleTab('POPULAR')}
              className="inline-flex items-center gap-0.5 text-[15px] font-medium text-[#0A84FF] cursor-pointer"
            >
              <span>{t('all_notifs', 'All')}</span>
              <AppIcon icon={ChevronRight} size="sm" rtlFlip />
            </button>
          </div>

          <div
            style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
            className="px-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-3.5"
          >
            {scheduleTabs.map((tab) => {
              const isTabActive = activeScheduleTab === tab;
              const tabLabel =
                tab === 'POPULAR' ? t('popular', 'Popular') : t(tab.toLowerCase(), tab);
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveScheduleTab(tab)}
                  className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ios-press ${
                    isTabActive
                      ? 'bg-[#0A84FF] text-white'
                      : 'text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white'
                  }`}
                >
                  {tabLabel}
                </button>
              );
            })}
          </div>

          <div className="px-4">
            {filteredGridItems.length === 0 ? (
              <EmptyState
                icon={<AppIcon icon={BookOpen} size="hero" />}
                title={t('no_series_found', 'No series found')}
                description={t(
                  'no_series_scheduled_day',
                  'No published webtoons are scheduled for this day'
                )}
                actionLabel={t('show_popular', 'Show Popular')}
                onAction={() => setActiveScheduleTab('POPULAR')}
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-3.5 gap-y-5">
                {filteredGridItems.map((item) => {
                  const saved = getBookReadingProgress(item.id, currentUser.id);
                  const pct =
                    saved && item.publishedEpisodeCount > 0
                      ? Math.min(
                          100,
                          Math.round((saved.episodeNumber / item.publishedEpisodeCount) * 100)
                        )
                      : undefined;
                  return (
                    <HomePosterCard
                      key={item.id}
                      item={item}
                      userId={currentUser.id}
                      progressPercent={pct}
                      showEpisodesCount
                      onClick={() => handleSelectSeries(item)}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {/* Clean Hairline Reading Queue Footer */}
          {liveContinueReading.length > 0 && (
            <div className="px-4 mt-7">
              <div className="pt-4 flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]">
                    {t('reading_queue', 'Reading Queue')}
                  </p>
                  <p className="text-[15px] font-semibold text-black dark:text-white truncate mt-0.5">
                    {t('active_series_in_progress', '{count} active series in progress', {
                      count: formatLocalizedNumber(liveContinueReading.length, language),
                    })}
                  </p>
                  <ProgressBar value={queueAveragePercent} className="mt-2 max-w-[200px]" />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleSelectSeries(
                      liveContinueReading[0].item,
                      liveContinueReading[0].episodeNumber
                    )
                  }
                  className="min-h-[44px] px-5 rounded-full bg-[#0A84FF] hover:bg-[#0070E0] text-white text-[14px] font-semibold shrink-0 cursor-pointer active:scale-[0.98] transition-[transform,background-color] whitespace-nowrap"
                >
                  {t('continue', 'Resume')}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  };

  return (
    <div
      ref={rootRef}
      id="enmmoe-home-view"
      className="w-full bg-white dark:bg-black text-black dark:text-white pb-10 select-none"
    >
      {/* Translucent iOS Header with dynamic 0.5px scroll hairline */}
      <header
        id="home-top-bar"
        className={`sticky top-0 z-30 pt-safe transition-colors duration-200 ${
          isScrolled
            ? 'bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl border-b-[0.5px] border-black/[0.12] dark:border-white/[0.14]'
            : 'bg-white/80 dark:bg-black/80 backdrop-blur-xl border-b-[0.5px] border-transparent'
        }`}
      >
        <div className="max-w-5xl mx-auto h-[48px] px-4 flex items-center justify-between gap-3">
          <h1
            aria-label="enmmoe"
            className="shrink-0 flex items-center select-none pointer-events-none"
          >
            <EnmmoeLogo
              height={24}
              className="h-[22px] sm:h-[24px] w-auto"
              ariaLabel="enmmoe"
            />
          </h1>

          <div className="flex items-center justify-end gap-0.5 shrink-0 -me-2.5">
            {onOpenGame && (
              <button
                id="home-game-btn"
                type="button"
                onClick={onOpenGame}
                aria-label={t('nav_game', 'Play Game')}
                title={t('nav_game', 'Play Game')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none"
              >
                <AppIcon icon={Gamepad2} size="xl" />
              </button>
            )}
            <button
              id="home-activity-btn"
              type="button"
              onClick={onOpenNotifications}
              aria-label={t('notifications_title', 'Activity & Notifications')}
              className="relative min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none"
            >
              <AppIcon icon={Heart} size="xl" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-1.5 end-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#FF3B30] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {renderBody()}

      {/* Fallback Modal if onOpenBook/onOpenChapter wasn't passed */}
      {readerOpenState && (
        <WebtoonReaderModal
          webtoon={readerOpenState.webtoon}
          initialTab={readerOpenState.initialTab}
          initialEpisodeId={readerOpenState.episodeId}
          initialEpisodeNumber={readerOpenState.episodeNumber}
          onClose={() => setReaderOpenState(null)}
          currentUser={currentUser}
          isSubscribed={isWebtoonSubscribed(
            subscribedIds,
            readerOpenState.webtoon.id,
            false
          )}
          isLiked={isWebtoonLiked(likedIds, readerOpenState.webtoon.id)}
          onToggleSubscribe={(id) =>
            handleToggleSubscribe(id, readerOpenState.webtoon.title)
          }
          onToggleLike={(id) =>
            handleToggleLike(id, readerOpenState.webtoon.title)
          }
          theme={currentUser.theme === 'light' ? 'light' : 'dark'}
          previewData={
            isDevPosterPreviewActive() && isDevPreviewSeriesId(readerOpenState.webtoon.id)
              ? (getLoadedDevPreviewModalData(readerOpenState.webtoon.id) ?? undefined)
              : undefined
          }
        />
      )}
    </div>
  );
});
