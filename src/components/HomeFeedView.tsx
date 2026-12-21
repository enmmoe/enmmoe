import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  BookOpen,
  ChevronRight,
  Heart,
  Star,
} from 'lucide-react';
import { Story, User } from '../types';
import { EnmmoeLogo } from './EnmmoeLogo';
import { StoryAuthorGroup } from '../utils/storyMedia';
import {
  CONTINUE_READING_ITEMS,
  FEATURED_WEBTOONS,
  NEW_RELEASES_WEBTOONS,
  RECOMMENDED_WEBTOONS,
  TRENDING_WEBTOONS,
  WEBTOON_GRID_ITEMS,
  WebtoonItem,
  getCanonicalWebtoonId,
  resolveWebtoonById,
} from '../data/webtoonData';
import {
  WebtoonReaderModal,
  computeDisplaySeriesRating,
  getAllReadingProgress,
  getBookReadingProgress,
  getSeriesUserRating,
  prepareSeriesReadNow,
} from './WebtoonReaderModal';
import { useLanguage } from '../utils/i18n';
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
  EmptyState,
  ProgressBar,
  SmartImage,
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
  unreadNotificationsCount?: number;
  subscribedWebtoons?: Record<string, boolean>;
  onToggleSubscribe?: (webtoonId: string) => void;
  likedWebtoons?: Record<string, boolean>;
  onToggleLike?: (webtoonId: string) => void;
  isActive?: boolean;
}

interface HomePosterCardProps {
  item: WebtoonItem;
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
  onClick,
  rank,
  progressPercent,
  currentEpisode,
  kickerText,
  showEpisodesCount = false,
  priorityLoad = false,
}) => {
  const canonicalId = getCanonicalWebtoonId(item.id);
  const liveRating = computeDisplaySeriesRating(
    item.rating,
    getSeriesUserRating(canonicalId)
  );

  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full text-left flex flex-col bg-transparent border-0 p-0 cursor-pointer ios-press focus-visible:outline-none"
    >
      <div className="relative w-full aspect-[3/4] rounded-[14px] overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E] mb-2.5">
        <SmartImage
          src={item.coverImage}
          alt={item.title}
          loading={priorityLoad ? 'eager' : 'lazy'}
          aspectClassName="w-full h-full"
          className="object-cover object-[center_14%] transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          fallbackText={item.title}
        />

        {typeof rank === 'number' && (
          <>
            <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />
            <span className="absolute bottom-2.5 left-3 text-[28px] font-bold leading-none tracking-tight text-white tabular-nums drop-shadow-sm">
              {rank}
            </span>
          </>
        )}

        {typeof progressPercent === 'number' && progressPercent > 0 && (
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

      {typeof currentEpisode === 'number' ? (
        <p className="text-[13px] text-[#8E8E93] truncate w-full mt-0.5 leading-tight tabular-nums">
          Ep. {currentEpisode} of {item.totalEpisodes} · {progressPercent ?? 0}%
        </p>
      ) : (
        <p className="text-[13px] text-[#8E8E93] flex items-center gap-1.5 truncate w-full mt-0.5 leading-tight tabular-nums">
          <span className="inline-flex items-center gap-1 text-black dark:text-white font-medium shrink-0">
            <Star
              className="w-3.5 h-3.5 text-[#FFD60A] fill-[#FFD60A]"
              aria-hidden="true"
            />
            <span>{liveRating.toFixed(1)}</span>
          </span>
          <span className="truncate">{item.genre}</span>
          {showEpisodesCount && (
            <span className="shrink-0">· {item.totalEpisodes} eps</span>
          )}
        </p>
      )}
    </button>
  );
};

interface FeaturedPosterSlideProps {
  item: WebtoonItem;
  index: number;
  isSubscribed: boolean;
  readsLabel: string;
  readNowLabel: string;
  subscribedLabel: string;
  subscribeLabel: string;
  onOpenSeries: (item: WebtoonItem) => void;
  onReadNow: (item: WebtoonItem, e: React.MouseEvent) => void;
  onToggleSubscribe: (item: WebtoonItem, e: React.MouseEvent) => void;
}

const FeaturedPosterSlide: React.FC<FeaturedPosterSlideProps> = ({
  item,
  index,
  isSubscribed,
  readsLabel,
  readNowLabel,
  subscribedLabel,
  subscribeLabel,
  onOpenSeries,
  onReadNow,
  onToggleSubscribe,
}) => {
  const canonicalId = getCanonicalWebtoonId(item.id);
  const slideRating = computeDisplaySeriesRating(
    item.rating,
    getSeriesUserRating(canonicalId)
  );
  const stopCarouselPointer = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const hasDistinctBanner = Boolean(item.bannerImage && item.bannerImage !== item.coverImage);

  return (
    <div className="relative w-full shrink-0 snap-center overflow-hidden aspect-[3/4] sm:aspect-[16/9] max-h-[480px] bg-black group">
      {hasDistinctBanner ? (
        <>
          <SmartImage
            src={item.coverImage}
            alt={item.title}
            loading="eager"
            aspectClassName="w-full h-full sm:hidden"
            className="object-cover object-[center_14%] transition-transform duration-700 ease-out group-hover:scale-[1.02]"
            fallbackText={item.title}
          />
          <SmartImage
            src={item.bannerImage!}
            alt={item.title}
            loading="eager"
            aspectClassName="hidden sm:block w-full h-full"
            className="object-cover object-[center_20%] transition-transform duration-700 ease-out group-hover:scale-[1.02]"
            fallbackText={item.title}
          />
        </>
      ) : (
        <SmartImage
          src={item.coverImage}
          alt={item.title}
          loading="eager"
          aspectClassName="w-full h-full"
          className="object-cover object-[center_14%] transition-transform duration-700 ease-out group-hover:scale-[1.02]"
          fallbackText={item.title}
        />
      )}

      {/* Subtle lower scrim for clean text legibility */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/42 via-45% to-transparent pointer-events-none" />

      {/* Sibling full-bleed hit target for opening Series Details without nesting interactive buttons */}
      <button
        type="button"
        aria-label={`Open ${item.title}`}
        onClick={() => onOpenSeries(item)}
        className="absolute inset-0 z-10 bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-none"
      />

      {/* Spotlight Metadata & Action Controls */}
      <div className="absolute bottom-0 inset-x-0 z-20 p-5 sm:p-7 text-white pointer-events-none">
        <p className="text-[13px] font-medium text-white/80">
          {item.genre}
        </p>

        <h2 className="text-[27px] sm:text-[32px] font-bold tracking-tight leading-[1.12] text-white mt-1 line-clamp-2 text-balance">
          {item.title}
        </h2>

        <p className="text-[14px] sm:text-[15px] text-white/85 line-clamp-2 mt-2 max-w-xl leading-[1.42]">
          {item.summary}
        </p>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 text-[13px] text-white/85 tabular-nums">
          <span className="inline-flex items-center gap-1.5 font-semibold text-white">
            <Star
              className="w-3.5 h-3.5 text-[#FFD60A] fill-[#FFD60A]"
              aria-hidden="true"
            />
            <span>{slideRating.toFixed(2)}</span>
          </span>
          <span>
            {item.viewsCount} {readsLabel}
          </span>
          <span>{item.subLabel}</span>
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
            onClick={(e) => onReadNow(item, e)}
            className="h-[44px] px-4 rounded-[13px] bg-[#0A84FF] hover:bg-[#0070E0] text-white text-[15px] font-semibold inline-flex items-center justify-center ios-press cursor-pointer whitespace-nowrap touch-manipulation"
          >
            {readNowLabel}
          </button>

          <button
            id={`hero-subscribe-btn-${index}`}
            type="button"
            aria-pressed={isSubscribed}
            onClick={(e) => onToggleSubscribe(item, e)}
            className={`h-[44px] px-4 rounded-[13px] text-[15px] font-semibold inline-flex items-center justify-center ios-press cursor-pointer whitespace-nowrap touch-manipulation transition-colors ${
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

export const HomeFeedView: React.FC<HomeFeedViewProps> = ({
  currentUser,
  stories = [],
  onOpenWebtoon,
  onOpenBook,
  onOpenChapter,
  onOpenCreate,
  onOpenCreateStory,
  onOpenAuthorStory,
  onOpenPulse,
  onOpenNotifications,
  subscribedWebtoons: externalSubscribed,
  onToggleSubscribe: externalToggleSubscribe,
  likedWebtoons: externalLiked,
  onToggleLike: externalToggleLike,
  isActive = true,
}) => {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const [readerOpenState, setReaderOpenState] = useState<{
    webtoon: WebtoonItem;
    initialTab: 'episodes' | 'reader';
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
  const [localSubscribed, setLocalSubscribed] = useState<Record<string, boolean>>(
    loadSubscribedWebtoons
  );
  const [localLiked, setLocalLiked] = useState<Record<string, boolean>>(
    loadLikedWebtoons
  );
  const [activeScheduleTab, setActiveScheduleTab] = useState<string>('POPULAR');
  const [progressTick, setProgressTick] = useState(0);

  const subscribedIds = externalSubscribed || localSubscribed;
  const likedIds = externalLiked || localLiked;
  const featuredSlides = useMemo(() => FEATURED_WEBTOONS.slice(0, 3), []);

  useEffect(() => {
    if (!externalSubscribed) {
      saveSubscribedWebtoons(localSubscribed);
    }
  }, [externalSubscribed, localSubscribed]);

  useEffect(() => {
    if (!externalLiked) {
      saveLikedWebtoons(localLiked);
    }
  }, [externalLiked, localLiked]);

  useEffect(() => {
    activeBannerIdxRef.current = activeBannerIdx;
  }, [activeBannerIdx]);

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

  const liveContinueReading = useMemo(() => {
    const savedAll = getAllReadingProgress();
    const map = new Map<string, { item: WebtoonItem; episodeNumber: number; updatedAt: number }>();

    Object.entries(savedAll).forEach(([bookId, prog]) => {
      const resolved = resolveWebtoonById(bookId);
      if (!resolved) return;
      const canonicalId = getCanonicalWebtoonId(resolved.id);
      map.set(canonicalId, {
        item: resolved,
        episodeNumber: prog.episodeNumber || 1,
        updatedAt: prog.updatedAt || 0,
      });
    });

    CONTINUE_READING_ITEMS.forEach((baseItem, idx) => {
      const cid = getCanonicalWebtoonId(baseItem.id);
      if (!map.has(cid)) {
        map.set(cid, {
          item: baseItem,
          episodeNumber: baseItem.lastReadEpisode || 1,
          updatedAt: CONTINUE_READING_ITEMS.length - idx,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [progressTick]);

  const queueAveragePercent = useMemo(() => {
    if (liveContinueReading.length === 0) return 0;
    const sum = liveContinueReading.reduce((acc, entry) => {
      const pct = Math.min(
        100,
        Math.round((entry.episodeNumber / Math.max(1, entry.item.totalEpisodes)) * 100)
      );
      return acc + pct;
    }, 0);
    return Math.round(sum / liveContinueReading.length);
  }, [liveContinueReading]);

  const handleSelectWebtoon = (item: WebtoonItem, initialEpisodeNumber?: number) => {
    const canonicalItem = resolveWebtoonById(item.id) || item;
    if (onOpenBook) {
      onOpenBook(canonicalItem.id, initialEpisodeNumber);
      return;
    }
    if (onOpenWebtoon) {
      onOpenWebtoon(canonicalItem);
      return;
    }
    setReaderOpenState({
      webtoon: canonicalItem,
      initialTab: 'episodes',
      episodeNumber: initialEpisodeNumber,
    });
  };

  const handleReadNow = (item: WebtoonItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const { canonical: canonicalItem, episode: targetEp } = prepareSeriesReadNow(item);

    if (onOpenChapter && targetEp) {
      onOpenChapter(targetEp.id, canonicalItem.id, targetEp.number);
      return;
    }

    if (targetEp) {
      setReaderOpenState({
        webtoon: canonicalItem,
        initialTab: 'reader',
        episodeNumber: targetEp.number,
      });
      return;
    }

    handleSelectWebtoon(canonicalItem);
  };

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || el.clientWidth <= 0) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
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
    const canonicalId = getCanonicalWebtoonId(id);
    const nextState = !isWebtoonSubscribed(subscribedIds, canonicalId);
    if (externalToggleSubscribe) {
      externalToggleSubscribe(canonicalId);
    } else {
      setLocalSubscribed((prev) => toggleWebtoonSubscription(prev, canonicalId).nextMap);
    }
    showToast(
      nextState
        ? `${title ? `${title} · ` : ''}${t('subscribed', 'Subscribed')}`
        : `${title ? `${title} · ` : ''}Unsubscribed`,
      { type: 'success', durationMs: 2000 }
    );
  };

  const handleToggleLike = (id: string, title?: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const canonicalId = getCanonicalWebtoonId(id);
    const nextState = !isWebtoonLiked(likedIds, canonicalId);
    if (externalToggleLike) {
      externalToggleLike(canonicalId);
    } else {
      setLocalLiked((prev) => toggleWebtoonLike(prev, canonicalId).nextMap);
    }
    showToast(
      nextState
        ? `${title ? `${title} · ` : ''}${t('like', 'Liked')}`
        : `${title ? `${title} · ` : ''}Removed from Likes`,
      { type: 'success', durationMs: 1800 }
    );
  };

  const scheduleTabs = ['POPULAR', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

  const filteredGridItems = useMemo(() => {
    return WEBTOON_GRID_ITEMS.filter((item) => {
      if (activeScheduleTab === 'POPULAR') return true;
      return item.dayOfWeek === activeScheduleTab;
    });
  }, [activeScheduleTab]);

  return (
    <div
      id="enmmoe-home-view"
      className="w-full bg-white dark:bg-black text-black dark:text-white pb-10 select-none"
    >
      {/* Minimal Borderless Header (Left enmmoe Logo — Right Activity Heart) */}
      <header
        id="home-top-bar"
        className="sticky top-0 z-30 bg-white dark:bg-black pt-safe"
      >
        <div className="h-[48px] px-4 flex items-center justify-between gap-3">
          {/* Far Left: Official Logo */}
          <h1
            aria-label="enmmoe"
            className="shrink-0 flex items-center select-none pointer-events-none"
          >
            <EnmmoeLogo
              height={29}
              className="h-[27px] sm:h-[30px] w-auto"
              ariaLabel="enmmoe"
            />
          </h1>

          {/* Far Right: Clean Outline Heart */}
          <div className="flex items-center justify-end gap-1 shrink-0 -mr-2.5">
            <button
              id="home-activity-btn"
              type="button"
              onClick={onOpenNotifications}
              aria-label={t('notifications_title', 'Activity & Notifications')}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none"
            >
              <Heart className="w-[22px] h-[22px] stroke-[1.8]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <div className="space-y-6 pt-2">

          {/* Cinematic Edge-Aware Featured Series Carousel */}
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
                    Math.min(featuredSlides.length - 1, Math.round(el.scrollLeft / el.clientWidth))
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
                const canonicalId = getCanonicalWebtoonId(item.id);
                const isSlideSubscribed = isWebtoonSubscribed(
                  subscribedIds,
                  canonicalId,
                  Boolean(item.isSubscribed)
                );
                return (
                  <FeaturedPosterSlide
                    key={item.id}
                    item={item}
                    index={idx}
                    isSubscribed={isSlideSubscribed}
                    readsLabel={t('reads', 'reads')}
                    readNowLabel={t('read_now', 'Read Now')}
                    subscribedLabel={t('subscribed', 'Subscribed')}
                    subscribeLabel={t('subscribe', 'Subscribe')}
                    onOpenSeries={(series) => {
                      if (dragStateRef.current.dragged) {
                        dragStateRef.current.dragged = false;
                        return;
                      }
                      handleSelectWebtoon(series);
                    }}
                    onReadNow={(series, e) => handleReadNow(series, e)}
                    onToggleSubscribe={(series, e) =>
                      handleToggleSubscribe(series.id, series.title, e)
                    }
                  />
                );
              })}
            </div>

            {/* Minimal 3-Slide Indicators */}
            <div
              aria-label={t('featured_slides', 'Featured slides')}
              className="flex items-center justify-center gap-1.5 mt-3"
            >
              {featuredSlides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => scrollToBanner(idx)}
                  aria-label={`Featured slide ${idx + 1}`}
                  aria-current={idx === activeBannerIdx ? 'true' : undefined}
                  className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                    idx === activeBannerIdx
                      ? 'w-5 bg-[#0A84FF]'
                      : 'w-1.5 bg-black/20 dark:bg-white/25 hover:bg-black/35 dark:hover:bg-white/40'
                  }`}
                />
              ))}
            </div>
          </section>

          {/* Continue Reading */}
          <section aria-label={t('continue_reading', 'Continue Reading')}>
            <div className="px-4 flex items-baseline justify-between mb-3">
              <h2 className="text-[21px] font-semibold tracking-tight text-black dark:text-white">
                {t('continue_reading', 'Continue Reading')}
              </h2>
              <span className="text-[13px] font-medium text-[#8E8E93] tabular-nums">
                {liveContinueReading.length} {t('in_progress', 'In Progress')}
              </span>
            </div>

            <div
              style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
              className="px-4 flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1"
            >
              {liveContinueReading.map(({ item, episodeNumber }) => {
                const pct = Math.min(
                  100,
                  Math.round((episodeNumber / Math.max(1, item.totalEpisodes)) * 100)
                );
                return (
                  <div key={item.id} className="w-[146px] sm:w-[164px] shrink-0">
                    <HomePosterCard
                      item={item}
                      currentEpisode={episodeNumber}
                      progressPercent={pct}
                      priorityLoad
                      onClick={() => handleSelectWebtoon(item, episodeNumber)}
                    />
                  </div>
                );
              })}
            </div>
          </section>

          {/* Trending Now */}
          <section aria-label={t('trending_now', 'Trending Now')}>
            <div className="px-4 flex items-baseline justify-between mb-3">
              <h2 className="text-[21px] font-semibold tracking-tight text-black dark:text-white">
                {t('feed_trending', 'Trending Now')}
              </h2>
              <span className="text-[13px] font-medium text-[#8E8E93]">{t('top_n', 'Top {count}', { count: 6 })}</span>
            </div>

            <div
              style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
              className="px-4 flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1"
            >
              {TRENDING_WEBTOONS.map((item, idx) => (
                <div key={item.id} className="w-[146px] sm:w-[164px] shrink-0">
                  <HomePosterCard
                    item={item}
                    rank={idx + 1}
                    onClick={() => handleSelectWebtoon(item)}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* New Releases */}
          <section aria-label={t('new_releases', 'New Releases')}>
            <div className="px-4 flex items-baseline justify-between mb-3">
              <h2 className="text-[21px] font-semibold tracking-tight text-black dark:text-white">
                {t('new_releases', 'New Releases')}
              </h2>
              <span className="text-[13px] font-medium text-[#8E8E93]">
                {t('fresh_episodes', 'Fresh Episodes')}
              </span>
            </div>

            <div
              style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
              className="px-4 flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1"
            >
              {NEW_RELEASES_WEBTOONS.map((item) => (
                <div key={item.id} className="w-[146px] sm:w-[164px] shrink-0">
                  <HomePosterCard
                    item={item}
                    kickerText={item.topBadgeText || 'New'}
                    showEpisodesCount
                    onClick={() => handleSelectWebtoon(item)}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Recommended for You */}
          <section aria-label={t('recommended_for_you', 'Recommended for You')}>
            <div className="px-4 flex items-baseline justify-between mb-3">
              <h2 className="text-[21px] font-semibold tracking-tight text-black dark:text-white">
                {t('suggested_for_you', 'Recommended for You')}
              </h2>
              <span className="text-[13px] font-medium text-[#8E8E93]">
                {t('based_on_your_taste', 'For You')}
              </span>
            </div>

            <div
              style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
              className="px-4 flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1"
            >
              {RECOMMENDED_WEBTOONS.map((item) => (
                <div key={item.id} className="w-[146px] sm:w-[164px] shrink-0">
                  <HomePosterCard
                    item={item}
                    showEpisodesCount
                    onClick={() => handleSelectWebtoon(item)}
                  />
                </div>
              ))}
            </div>
          </section>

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
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div
              style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
              className="px-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-3.5"
            >
              {scheduleTabs.map((tab) => {
                const isActive = activeScheduleTab === tab;
                const tabLabel =
                  tab === 'POPULAR' ? t('popular', 'Popular') : t(tab.toLowerCase(), tab);
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveScheduleTab(tab)}
                    className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ios-press ${
                      isActive
                        ? 'bg-[#0A84FF] text-white'
                        : 'text-[#8E8E93] hover:text-black dark:hover:text-white'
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
                  icon={<BookOpen className="w-6 h-6" />}
                  title={t('no_series_found', 'No series found')}
                  description={t(
                    'no_webtoons_found',
                    'No webtoons found matching your filter.'
                  ).replace('{searchQuery}', '')}
                  actionLabel="Show Popular"
                  onAction={() => {
                    setActiveScheduleTab('POPULAR');
                  }}
                />
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-3.5 gap-y-5">
                  {filteredGridItems.map((item) => {
                    const canonicalId = getCanonicalWebtoonId(item.id);
                    const saved = getBookReadingProgress(canonicalId);
                    const pct = saved
                      ? Math.min(100, Math.round((saved.episodeNumber / item.totalEpisodes) * 100))
                      : undefined;
                    return (
                      <HomePosterCard
                        key={item.id}
                        item={item}
                        progressPercent={pct}
                        showEpisodesCount
                        onClick={() => handleSelectWebtoon(item)}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Clean Hairline Reading Queue Footer (No Heavy Container Box) */}
            {liveContinueReading.length > 0 && (
              <div className="px-4 mt-7">
                <div className="pt-4 flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-[#8E8E93]">{t('reading_queue', 'Reading Queue')}</p>
                    <p className="text-[15px] font-semibold text-black dark:text-white truncate mt-0.5">
                      {liveContinueReading.length} active series in progress
                    </p>
                    <ProgressBar value={queueAveragePercent} className="mt-2 max-w-[200px]" />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleSelectWebtoon(
                        liveContinueReading[0].item,
                        liveContinueReading[0].episodeNumber
                      )
                    }
                    className="h-9 px-4 rounded-xl bg-[#0A84FF] hover:bg-[#0070E0] text-white text-[14px] font-semibold shrink-0 cursor-pointer ios-press whitespace-nowrap"
                  >
                    {t('continue', 'Resume')}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

      {/* Fallback Modal if onOpenBook/onOpenChapter wasn't passed */}
      {readerOpenState && (
        <WebtoonReaderModal
          webtoon={readerOpenState.webtoon}
          initialTab={readerOpenState.initialTab}
          initialEpisodeNumber={readerOpenState.episodeNumber}
          onClose={() => setReaderOpenState(null)}
          isSubscribed={isWebtoonSubscribed(
            subscribedIds,
            readerOpenState.webtoon.id,
            Boolean(readerOpenState.webtoon.isSubscribed)
          )}
          isLiked={isWebtoonLiked(likedIds, readerOpenState.webtoon.id)}
          onToggleSubscribe={(id) =>
            handleToggleSubscribe(id, readerOpenState.webtoon.title)
          }
          onToggleLike={(id) =>
            handleToggleLike(id, readerOpenState.webtoon.title)
          }
          theme={currentUser.theme === 'light' ? 'light' : 'dark'}
        />
      )}
    </div>
  );
};
