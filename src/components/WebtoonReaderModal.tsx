import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Heart,
  List,
  MessageCircle,
  Send,
  Share2,
  SlidersHorizontal,
  Star,
  Users,
} from 'lucide-react';
import {
  WebtoonItem,
  WebtoonEpisode,
  getCanonicalWebtoonId,
  resolveWebtoonById,
} from '../data/webtoonData';
import { CatalogPanel, fetchCatalogChapterPanels, toLegacyWebtoonEpisode } from '../utils/webtoonCatalogApi';
import { useChapterPanels, useSeriesChapters } from '../utils/useWebtoonCatalog';
import { User } from '../types';
import { buildSeriesAuthorProfileSeed } from '../utils/profileResolver';
import { safeStorage } from '../utils/storage';
import { IS_PRODUCTION_BUILD, hasAuthenticatedSession, socialApi } from '../utils/socialSync';
import {
  CHAPTER_COMMENTS_KEY,
  CHAPTER_COMMENTS_MIGRATION_KEY,
  READER_PREFS_KEY,
  READER_PREFS_MIGRATION_KEY,
  READING_PROGRESS_MIGRATION_KEY,
  READING_PROGRESS_STORAGE_KEY,
  SERIES_RATINGS_KEY,
  SERIES_RATINGS_MIGRATION_KEY,
  ensureLegacyKeyMigratedToUser,
  getActiveWebtoonInteractionsUserId,
  getScopedReadingProgressKey,
  getSeriesDisplayLikesCount,
  getWebtoonPrefsStorageKey,
  isWebtoonLiked,
  isWebtoonSubscribed,
  loadLikedEpisodes,
  loadLikedWebtoons,
  loadSubscribedWebtoons,
  saveLikedEpisodes,
  saveLikedWebtoons,
  toggleEpisodeLike,
  toggleWebtoonLike,
} from '../utils/webtoonInteractions';
import {
  AppIcon,
  BottomSheet,
  Button,
  EmptyState,
  ErrorState,
  ProgressBar,
  SmartImage,
  Toggle,
  hasAnyOverlay,
  useToast,
} from './ui';
import { EmojiText } from './AppleEmoji';
import { BackButton } from './BackButton';
import { useBackLayer, useOptionalNavigation } from '../navigation/NavigationContext';
import { formatLocalizedDate, formatLocalizedNumber, useLanguage } from '../utils/i18n';
import { addReadingSeconds, recordChapterCompletion } from '../utils/streaks';

export interface SavedReadingProgress {
  episodeId: string;
  episodeNumber: number;
  scrollTop: number;
  percent: number;
  updatedAt: number;
}

export interface ReaderPreferences {
  bgMode: 'theme' | 'white' | 'paper' | 'dark';
  panelGap: 'seamless' | 'comfort';
  autoHideControls: boolean;
  brightnessDim: number;
  fitMode: 'fit_width' | 'original';
  preloadNextChapter: boolean;
}

export interface ChapterComment {
  id: string;
  authorName: string;
  text: string;
  createdAt: number;
  likes: number;
  isLiked?: boolean;
}

const PROGRESS_STORAGE_KEY = READING_PROGRESS_STORAGE_KEY;
const PROGRESS_MIGRATION_KEY = READING_PROGRESS_MIGRATION_KEY;

function normalizeProgressUserId(userId?: string | null): string {
  return typeof userId === 'string' && userId.trim() ? userId.trim() : '';
}

function ensureLegacyReadingProgressMigrated(userId: string): void {
  ensureLegacyKeyMigratedToUser<Record<string, SavedReadingProgress>>(
    PROGRESS_STORAGE_KEY,
    PROGRESS_MIGRATION_KEY,
    userId,
    (val): val is Record<string, SavedReadingProgress> =>
      Boolean(val && typeof val === 'object' && Object.keys(val).length > 0)
  );
}

const DEFAULT_READER_PREFS: ReaderPreferences = {
  bgMode: 'dark',
  panelGap: 'seamless',
  autoHideControls: true,
  brightnessDim: 0,
  fitMode: 'fit_width',
  preloadNextChapter: true,
};

export interface SavedSeriesRating {
  score: number;
  updatedAt: number;
}

export function getBookReadingProgress(
  bookId: string,
  userId: string = getActiveWebtoonInteractionsUserId()
): SavedReadingProgress | null {
  const canonicalId = getCanonicalWebtoonId(bookId);
  const all = getAllReadingProgress(userId);
  return all[canonicalId] || all[bookId] || null;
}

export function getAllReadingProgress(
  userId: string = getActiveWebtoonInteractionsUserId()
): Record<string, SavedReadingProgress> {
  const clean = normalizeProgressUserId(userId);
  if (!clean) return {};
  ensureLegacyReadingProgressMigrated(clean);
  return safeStorage.getJSON<Record<string, SavedReadingProgress>>(
    getScopedReadingProgressKey(clean),
    {}
  );
}

export function getAllSeriesRatings(
  userId: string = getActiveWebtoonInteractionsUserId()
): Record<string, SavedSeriesRating> {
  const clean = normalizeProgressUserId(userId);
  if (!clean) return {};
  ensureLegacyKeyMigratedToUser<Record<string, SavedSeriesRating>>(
    SERIES_RATINGS_KEY,
    SERIES_RATINGS_MIGRATION_KEY,
    clean,
    (val): val is Record<string, SavedSeriesRating> =>
      Boolean(val && typeof val === 'object' && !Array.isArray(val) && Object.keys(val).length > 0)
  );
  const key = getWebtoonPrefsStorageKey(SERIES_RATINGS_KEY, clean);
  return key ? safeStorage.getJSON<Record<string, SavedSeriesRating>>(key, {}) : {};
}

export function getSeriesUserRating(
  bookId: string,
  userId: string = getActiveWebtoonInteractionsUserId()
): number | null {
  const canonicalId = getCanonicalWebtoonId(bookId);
  const all = getAllSeriesRatings(userId);
  return all[canonicalId]?.score ?? all[bookId]?.score ?? null;
}

export function saveSeriesUserRating(
  bookId: string,
  score: number,
  userId: string = getActiveWebtoonInteractionsUserId()
): SavedSeriesRating {
  const clean = normalizeProgressUserId(userId);
  const canonicalId = getCanonicalWebtoonId(bookId);
  const clamped = Math.max(1, Math.min(10, Math.round(score)));
  const entry: SavedSeriesRating = { score: clamped, updatedAt: Date.now() };
  if (!clean) return entry;
  const key = getWebtoonPrefsStorageKey(SERIES_RATINGS_KEY, clean);
  if (!key) return entry;
  const all = getAllSeriesRatings(clean);
  all[canonicalId] = entry;
  safeStorage.setJSON(key, all);
  return entry;
}

export function computeDisplaySeriesRating(baseRating: number, userScore: number | null): number {
  if (userScore === null) return baseRating;
  const BASE_VOTES = 25;
  return Number(((baseRating * BASE_VOTES + userScore) / (BASE_VOTES + 1)).toFixed(2));
}

export function getReaderPreferences(
  userId: string = getActiveWebtoonInteractionsUserId()
): ReaderPreferences {
  const clean = normalizeProgressUserId(userId);
  if (!clean) return { ...DEFAULT_READER_PREFS };
  ensureLegacyKeyMigratedToUser<Partial<ReaderPreferences>>(
    READER_PREFS_KEY,
    READER_PREFS_MIGRATION_KEY,
    clean,
    (val): val is Partial<ReaderPreferences> =>
      Boolean(val && typeof val === 'object' && !Array.isArray(val) && Object.keys(val).length > 0)
  );
  const key = getWebtoonPrefsStorageKey(READER_PREFS_KEY, clean);
  return {
    ...DEFAULT_READER_PREFS,
    ...(key ? safeStorage.getJSON<Partial<ReaderPreferences>>(key, {}) : {}),
  };
}

export function saveReaderPreferences(
  prefs: ReaderPreferences,
  userId: string = getActiveWebtoonInteractionsUserId()
): void {
  const key = getWebtoonPrefsStorageKey(READER_PREFS_KEY, userId);
  if (!key) return;
  safeStorage.setJSON(key, prefs);
}

function getScopedChapterComments(
  userId: string = getActiveWebtoonInteractionsUserId()
): Record<string, ChapterComment[]> {
  const clean = normalizeProgressUserId(userId);
  if (!clean) return {};
  ensureLegacyKeyMigratedToUser<Record<string, ChapterComment[]>>(
    CHAPTER_COMMENTS_KEY,
    CHAPTER_COMMENTS_MIGRATION_KEY,
    clean,
    (val): val is Record<string, ChapterComment[]> =>
      Boolean(val && typeof val === 'object' && !Array.isArray(val) && Object.keys(val).length > 0)
  );
  const key = getWebtoonPrefsStorageKey(CHAPTER_COMMENTS_KEY, clean);
  return key ? safeStorage.getJSON<Record<string, ChapterComment[]>>(key, {}) : {};
}

function saveScopedChapterComments(
  map: Record<string, ChapterComment[]>,
  userId: string = getActiveWebtoonInteractionsUserId()
): void {
  const key = getWebtoonPrefsStorageKey(CHAPTER_COMMENTS_KEY, userId);
  if (!key) return;
  safeStorage.setJSON(key, map);
}

export function saveBookReadingProgress(
  bookId: string,
  progress: SavedReadingProgress,
  userId: string = getActiveWebtoonInteractionsUserId()
): void {
  const scopedKey = getScopedReadingProgressKey(userId);
  if (!scopedKey) return;
  const canonicalId = getCanonicalWebtoonId(bookId);
  const all = getAllReadingProgress(userId);
  all[canonicalId] = progress;
  safeStorage.setJSON(scopedKey, all);
}

export function resolveSeriesStartEpisode(
  webtoon: WebtoonItem,
  preferredEpisodeNumber?: number,
  userId: string = getActiveWebtoonInteractionsUserId()
): {
  canonical: WebtoonItem;
  episode: WebtoonEpisode | undefined;
  index: number;
  saved: SavedReadingProgress | null;
} {
  const canonical = webtoon.isLiveCatalog
    ? webtoon
    : resolveWebtoonById(webtoon.id) || webtoon;
  const saved = getBookReadingProgress(canonical.id, userId);

  if (saved) {
    const savedIdx = canonical.episodes.findIndex(
      (e) => e.id === saved.episodeId || e.number === saved.episodeNumber
    );
    if (savedIdx >= 0) {
      return {
        canonical,
        episode: canonical.episodes[savedIdx],
        index: savedIdx,
        saved,
      };
    }
  }

  if (preferredEpisodeNumber !== undefined) {
    const prefIdx = canonical.episodes.findIndex((e) => e.number === preferredEpisodeNumber);
    if (prefIdx >= 0) {
      return {
        canonical,
        episode: canonical.episodes[prefIdx],
        index: prefIdx,
        saved,
      };
    }
  }

  return {
    canonical,
    episode: canonical.episodes[0],
    index: 0,
    saved,
  };
}

export function prepareSeriesReadNow(
  webtoon: WebtoonItem,
  preferredEpisodeNumber?: number,
  userId: string = getActiveWebtoonInteractionsUserId()
): {
  canonical: WebtoonItem;
  episode: WebtoonEpisode | undefined;
  index: number;
} {
  const resolved = resolveSeriesStartEpisode(webtoon, preferredEpisodeNumber, userId);
  if (resolved.episode && !resolved.saved) {
    saveBookReadingProgress(
      resolved.canonical.id,
      {
        episodeId: resolved.episode.id,
        episodeNumber: resolved.episode.number,
        scrollTop: 0,
        percent: 0,
        updatedAt: Date.now(),
      },
      userId
    );
  }
  return {
    canonical: resolved.canonical,
    episode: resolved.episode,
    index: resolved.index,
  };
}

export interface WebtoonReaderModalProps {
  webtoon: WebtoonItem | null;
  isOpen?: boolean;
  initialEpisodeNumber?: number;
  initialEpisodeId?: string;
  initialTab?: 'episodes' | 'reader' | 'details';
  onClose: () => void;
  onBack?: () => void;
  onSelectChapter?: (chapterId: string, episodeNumber?: number) => void;
  onBackToBook?: () => void;
  onToggleSubscribe?: (webtoonId: string) => void;
  onToggleLike?: (webtoonId: string) => void;
  onToggleEpisodeLike?: (episodeId: string) => void;
  onSelectTag?: (tag: string) => void;
  onEpisodeCompleted?: (webtoonId: string, episodeId: string) => void;
  onReadingTimeTick?: (deltaSeconds: number) => void;
  isSubscribed?: boolean;
  isLiked?: boolean;
  likedEpisodes?: Record<string, boolean>;
  creators?: User[];
  currentUser?: User;
  onOpenUserProfile?: (user: {
    id: string;
    name: string;
    username: string;
    avatar: string;
    isVerified?: boolean;
  }) => void;
  theme?: 'light' | 'dark';
  previewData?: {
    chapters: WebtoonEpisode[];
    panelsByChapterId: Record<string, CatalogPanel[]>;
    label?: string;
  };
}

export const WebtoonReaderModal: React.FC<WebtoonReaderModalProps> = ({
  webtoon: rawWebtoon,
  isOpen = true,
  initialEpisodeNumber,
  initialEpisodeId,
  initialTab = 'episodes',
  onClose,
  onBack,
  onSelectChapter,
  onBackToBook,
  onToggleSubscribe,
  onToggleLike,
  onToggleEpisodeLike,
  onSelectTag,
  onEpisodeCompleted,
  onReadingTimeTick,
  isSubscribed,
  isLiked,
  likedEpisodes: externalLikedEpisodes,
  creators = [],
  currentUser,
  onOpenUserProfile,
  previewData,
}) => {
  const { language, t } = useLanguage();
  const { showToast } = useToast();
  const nav = useOptionalNavigation();
  const detailsScrollRef = useRef<HTMLDivElement>(null);

  const isPreviewMode = Boolean(previewData);
  const isLiveCatalog = Boolean(rawWebtoon?.isLiveCatalog);
  const baseWebtoon = rawWebtoon
    ? isLiveCatalog || isPreviewMode
      ? rawWebtoon
      : resolveWebtoonById(rawWebtoon.id) || rawWebtoon
    : null;
  const bookId = baseWebtoon?.id || '';

  const {
    data: liveChapters,
    isLoading: isChaptersLoading,
    error: chaptersError,
    retry: retryChapters,
  } = useSeriesChapters(bookId, Boolean(isOpen && isLiveCatalog && !isPreviewMode && bookId));

  const episodes: WebtoonEpisode[] = React.useMemo(() => {
    if (!baseWebtoon) return [];
    if (isPreviewMode && previewData) return previewData.chapters;
    if (!isLiveCatalog) return baseWebtoon.episodes || [];
    if (liveChapters.length > 0) {
      return liveChapters.map((ch) => toLegacyWebtoonEpisode(ch, baseWebtoon.coverImage));
    }
    if (!isChaptersLoading && !chaptersError) return [];
    return baseWebtoon.episodes || [];
  }, [baseWebtoon, isPreviewMode, previewData, isLiveCatalog, liveChapters, isChaptersLoading, chaptersError]);

  const webtoon: WebtoonItem | null = React.useMemo(() => {
    if (!baseWebtoon) return null;
    if (!isLiveCatalog && !isPreviewMode) return baseWebtoon;
    return {
      ...baseWebtoon,
      episodes,
      totalEpisodes: isPreviewMode ? episodes.length : Math.max(baseWebtoon.totalEpisodes, episodes.length),
    };
  }, [baseWebtoon, isLiveCatalog, isPreviewMode, episodes]);

  const initialOwnerIdRef = useRef<string>(
    normalizeProgressUserId(currentUser?.id) || normalizeProgressUserId(getActiveWebtoonInteractionsUserId())
  );
  const sessionUserId = isPreviewMode
    ? ''
    : normalizeProgressUserId(currentUser?.id) || normalizeProgressUserId(getActiveWebtoonInteractionsUserId());
  const savedProgress = !isPreviewMode && bookId ? getBookReadingProgress(bookId, sessionUserId) : null;

  const [activeTab, setActiveTab] = useState<'episodes' | 'reader' | 'details'>(initialTab);
  useBackLayer(
    Boolean(isOpen && activeTab === 'reader' && initialTab !== 'reader' && !onSelectChapter),
    () => setActiveTab('episodes'),
    `webtoon-inline-reader-${bookId}`
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || hasAnyOverlay()) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      e.preventDefault();
      if (activeTab === 'reader' && initialTab !== 'reader' && !onSelectChapter) {
        setActiveTab('episodes');
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, activeTab, initialTab, onSelectChapter, onClose]);

  useLayoutEffect(() => {
    if (!isOpen || isPreviewMode || activeTab === 'reader' || !bookId || !detailsScrollRef.current) return;
    const savedScroll = nav?.getViewState<number>(`book-scroll:${bookId}`) ?? 0;
    detailsScrollRef.current.scrollTop = savedScroll;
  }, [isOpen, isPreviewMode, activeTab, bookId, nav]);
  const [currentEpisodeIndex, setCurrentEpisodeIndex] = useState<number>(() => {
    if (initialEpisodeId) {
      const idx = episodes.findIndex((e) => e.id === initialEpisodeId);
      if (idx >= 0) return idx;
    }
    if (initialEpisodeNumber !== undefined) {
      const idx = episodes.findIndex((e) => e.number === initialEpisodeNumber);
      if (idx >= 0) return idx;
    }
    if (savedProgress) {
      const idx = episodes.findIndex(
        (e) => e.id === savedProgress.episodeId || e.number === savedProgress.episodeNumber
      );
      if (idx >= 0) return idx;
    }
    return 0;
  });

  // Immersive reader HUD & Sheets
  const [showReaderControls, setShowReaderControls] = useState<boolean>(false);
  const [readPercent, setReadPercent] = useState<number>(0);
  const [showEpisodesSheet, setShowEpisodesSheet] = useState<boolean>(false);
  const [showPreferencesSheet, setShowPreferencesSheet] = useState<boolean>(false);
  const [showCommentsSheet, setShowCommentsSheet] = useState<boolean>(false);
  const [showRatingSheet, setShowRatingSheet] = useState<boolean>(false);
  const [userRating, setUserRating] = useState<number | null>(() =>
    bookId ? getSeriesUserRating(bookId, sessionUserId) : null
  );
  const [draftRating, setDraftRating] = useState<number>(() =>
    bookId ? getSeriesUserRating(bookId, sessionUserId) ?? 10 : 10
  );
  const [readerPrefs, setReaderPrefs] = useState<ReaderPreferences>(() =>
    getReaderPreferences(sessionUserId)
  );
  const [localLikedEpisodes, setLocalLikedEpisodes] = useState<Record<string, boolean>>(() =>
    loadLikedEpisodes(sessionUserId)
  );
  const [localLikedSeries, setLocalLikedSeries] = useState<Record<string, boolean>>(() =>
    loadLikedWebtoons(sessionUserId)
  );
  const [subscribed, setSubscribed] = useState<boolean>(() =>
    isSubscribed !== undefined
      ? isSubscribed
      : bookId
      ? isWebtoonSubscribed(
          loadSubscribedWebtoons(sessionUserId),
          bookId,
          isLiveCatalog ? false : Boolean(webtoon?.isSubscribed)
        )
      : false
  );
  const [commentInput, setCommentInput] = useState('');
  const [chapterCommentsMap, setChapterCommentsMap] = useState<Record<string, ChapterComment[]>>(() =>
    getScopedChapterComments(sessionUserId)
  );

  const likedEpisodes = isPreviewMode ? {} : externalLikedEpisodes ?? localLikedEpisodes;
  const seriesLiked = isPreviewMode
    ? false
    : isLiked !== undefined
    ? isLiked
    : bookId
    ? isWebtoonLiked(localLikedSeries, bookId)
    : false;

  const readerScrollRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastScrollTopRef = useRef<number>(0);
  const saveThrottleRef = useRef<number>(0);
  const latestProgressRef = useRef<{
    userId: string;
    bookId: string;
    progress: SavedReadingProgress;
  } | null>(null);
  const completedEpisodesSessionRef = useRef<Set<string>>(new Set());
  const readingSessionStartRef = useRef<number | null>(null);
  const readerPrefsOwnerRef = useRef<string>(sessionUserId);
  const chapterCommentsOwnerRef = useRef<string>(sessionUserId);

  useEffect(() => {
    setSubscribed(
      isSubscribed !== undefined
        ? isSubscribed
        : bookId
        ? isWebtoonSubscribed(
            loadSubscribedWebtoons(sessionUserId),
            bookId,
            isLiveCatalog ? false : Boolean(webtoon?.isSubscribed)
          )
        : false
    );
  }, [isSubscribed, bookId, webtoon?.isSubscribed, isLiveCatalog, sessionUserId]);

  useEffect(() => {
    if (isLiked === undefined) {
      setLocalLikedSeries(loadLikedWebtoons(sessionUserId));
    }
  }, [isLiked, bookId, sessionUserId]);

  useEffect(() => {
    if (externalLikedEpisodes === undefined) {
      setLocalLikedEpisodes(loadLikedEpisodes(sessionUserId));
    }
  }, [externalLikedEpisodes, sessionUserId]);

  useEffect(() => {
    const existing = bookId ? getSeriesUserRating(bookId, sessionUserId) : null;
    setUserRating(existing);
    setDraftRating(existing ?? 10);
  }, [bookId, sessionUserId]);

  useEffect(() => {
    if (readerPrefsOwnerRef.current !== sessionUserId) {
      readerPrefsOwnerRef.current = sessionUserId;
      setReaderPrefs(getReaderPreferences(sessionUserId));
    }
    if (chapterCommentsOwnerRef.current !== sessionUserId) {
      chapterCommentsOwnerRef.current = sessionUserId;
      setChapterCommentsMap(getScopedChapterComments(sessionUserId));
    }
    initialOwnerIdRef.current = sessionUserId;
  }, [sessionUserId]);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialEpisodeId) {
      const idx = episodes.findIndex((e) => e.id === initialEpisodeId);
      if (idx >= 0) setCurrentEpisodeIndex(idx);
    } else if (initialEpisodeNumber !== undefined) {
      const idx = episodes.findIndex((e) => e.number === initialEpisodeNumber);
      if (idx >= 0) setCurrentEpisodeIndex(idx);
    }
  }, [initialEpisodeId, initialEpisodeNumber, episodes]);

  useEffect(() => {
    if (isPreviewMode || !sessionUserId || readerPrefsOwnerRef.current !== sessionUserId) return;
    saveReaderPreferences(readerPrefs, sessionUserId);
  }, [isPreviewMode, readerPrefs, sessionUserId]);

  useEffect(() => {
    if (isPreviewMode || !sessionUserId || chapterCommentsOwnerRef.current !== sessionUserId) return;
    saveScopedChapterComments(chapterCommentsMap, sessionUserId);
  }, [isPreviewMode, chapterCommentsMap, sessionUserId]);

  const currentEpisode: WebtoonEpisode | undefined =
    episodes[currentEpisodeIndex] || episodes[0];

  const activeChapterIdForPanels =
    activeTab === 'reader' && (isLiveCatalog || isPreviewMode)
      ? currentEpisode?.id || initialEpisodeId || ''
      : '';

  const {
    data: fetchedLivePanels,
    isLoading: isFetchedPanelsLoading,
    error: fetchedPanelsError,
    retry: retryPanels,
  } = useChapterPanels(
    bookId,
    activeChapterIdForPanels,
    Boolean(isOpen && isLiveCatalog && !isPreviewMode && activeTab === 'reader' && activeChapterIdForPanels)
  );

  const livePanels = isPreviewMode && previewData
    ? previewData.panelsByChapterId[activeChapterIdForPanels] || []
    : fetchedLivePanels;
  const isPanelsLoading = isPreviewMode ? false : isFetchedPanelsLoading;
  const panelsError = isPreviewMode ? null : fetchedPanelsError;
  const usesStructuredPanels = isLiveCatalog || isPreviewMode;
  const effectiveChaptersLoading = isPreviewMode ? false : isChaptersLoading;
  const effectiveChaptersError = isPreviewMode ? null : chaptersError;
  const previewBadgeLabel =
    previewData?.label || t('studio_preview_badge', 'Draft Preview · Read-only');

  const nextEpisode = episodes[currentEpisodeIndex + 1];

  useEffect(() => {
    const isSaveDataEnabled =
      typeof navigator !== 'undefined' &&
      Boolean((navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData);
    if (
      !isOpen ||
      isPreviewMode ||
      activeTab !== 'reader' ||
      !readerPrefs.preloadNextChapter ||
      isSaveDataEnabled ||
      !bookId ||
      !nextEpisode
    ) {
      return;
    }
    let cancelled = false;
    const warmImages = (urls: string[]) => {
      urls.slice(0, 3).forEach((url) => {
        if (!url || typeof Image === 'undefined') return;
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.src = url;
      });
    };
    if (usesStructuredPanels) {
      fetchCatalogChapterPanels(bookId, nextEpisode.id)
        .then((panels) => {
          if (!cancelled) warmImages(panels.map((p) => p.cdnUrl));
        })
        .catch(() => {});
    } else if (Array.isArray(nextEpisode.panels) && nextEpisode.panels.length > 0) {
      warmImages(nextEpisode.panels);
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, isPreviewMode, activeTab, readerPrefs.preloadNextChapter, bookId, nextEpisode?.id, usesStructuredPanels]);

  const currentCommentsKey = currentEpisode ? `${bookId}:${currentEpisode.id}` : bookId;
  const currentComments: ChapterComment[] = isPreviewMode
    ? []
    : chapterCommentsMap[currentCommentsKey] ||
      (IS_PRODUCTION_BUILD || isLiveCatalog
        ? []
      : [
          {
            id: `seed-${bookId}-1`,
            authorName: 'Sora Lin',
            text: 'The pacing and artwork composition in this chapter are extraordinary.',
            createdAt: Date.now() - 3600000 * 4,
            likes: 28,
          },
          {
            id: `seed-${bookId}-2`,
            authorName: 'Maya Chen',
            text: 'Been waiting all week for this update — cannot wait for the next episode.',
            createdAt: Date.now() - 3600000 * 1.5,
            likes: 14,
          },
        ]);

  // Auto-hide controls naturally after 3.5 seconds when enabled and idle
  const scheduleAutoHide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (!readerPrefs.autoHideControls) return;
    hideTimerRef.current = setTimeout(() => {
      setShowReaderControls(false);
    }, 3500);
  }, [readerPrefs.autoHideControls]);

  useEffect(() => {
    if (activeTab === 'reader' && showReaderControls && !showEpisodesSheet && !showPreferencesSheet && !showCommentsSheet) {
      scheduleAutoHide();
    }
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [activeTab, showReaderControls, showEpisodesSheet, showPreferencesSheet, showCommentsSheet, scheduleAutoHide]);

  const triggerEpisodeCompleted = useCallback(
    (epId: string) => {
      if (isPreviewMode || !bookId || !epId) return;
      const key = `${bookId}:${epId}`;
      if (completedEpisodesSessionRef.current.has(key)) return;
      completedEpisodesSessionRef.current.add(key);
      if (onEpisodeCompleted) {
        onEpisodeCompleted(bookId, epId);
      } else {
        recordChapterCompletion(bookId, epId);
      }
    },
    [isPreviewMode, bookId, onEpisodeCompleted]
  );

  // Track active reading duration (flushes every 15s and on close/unmount)
  useEffect(() => {
    if (isPreviewMode || !isOpen || activeTab !== 'reader' || !currentEpisode) {
      readingSessionStartRef.current = null;
      return;
    }
    readingSessionStartRef.current = Date.now();
    const interval = setInterval(() => {
      if (!readingSessionStartRef.current) return;
      const now = Date.now();
      const deltaSec = Math.floor((now - readingSessionStartRef.current) / 1000);
      if (deltaSec >= 5) {
        readingSessionStartRef.current = now;
        if (onReadingTimeTick) onReadingTimeTick(deltaSec);
        else addReadingSeconds(deltaSec);
      }
    }, 15000);

    return () => {
      clearInterval(interval);
      if (readingSessionStartRef.current) {
        const deltaSec = Math.floor((Date.now() - readingSessionStartRef.current) / 1000);
        readingSessionStartRef.current = null;
        if (deltaSec >= 2) {
          if (onReadingTimeTick) onReadingTimeTick(deltaSec);
          else addReadingSeconds(deltaSec);
        }
      }
    };
  }, [isPreviewMode, isOpen, activeTab, currentEpisode?.id, onReadingTimeTick]);

  const flushLatestProgress = useCallback(
    (expectedUserId: string = sessionUserId, expectedBookId: string = bookId) => {
      if (isPreviewMode) {
        latestProgressRef.current = null;
        return;
      }
      const pending = latestProgressRef.current;
      if (
        pending &&
        pending.userId &&
        pending.userId === expectedUserId &&
        pending.bookId === expectedBookId
      ) {
        saveBookReadingProgress(pending.bookId, pending.progress, pending.userId);
        if (hasAuthenticatedSession() && pending.progress.episodeId) {
          socialApi
            .saveReadingProgress(pending.bookId, {
              episodeId: pending.progress.episodeId,
              episodeNumber: Math.max(1, Number(pending.progress.episodeNumber || 1)),
              scrollTop: Math.max(0, Math.floor(Number(pending.progress.scrollTop || 0))),
              percent: Math.max(0, Math.min(100, Number(pending.progress.percent || 0))),
            })
            .catch(() => {});
        }
        latestProgressRef.current = null;
      }
    },
    [isPreviewMode, bookId, sessionUserId]
  );

  // Flush pending progress strictly to the account ID captured when that progress was recorded.
  useEffect(() => {
    const capturedUserId = sessionUserId;
    const capturedBookId = bookId;
    completedEpisodesSessionRef.current.clear();

    return () => {
      if (!isPreviewMode) {
        flushLatestProgress(capturedUserId, capturedBookId);
      }
    };
  }, [isPreviewMode, bookId, sessionUserId, flushLatestProgress]);

  // Restore saved scroll position when opening an episode in reader mode (after live panels load so heights are reserved)
  useEffect(() => {
    if (!isOpen || !bookId || activeTab !== 'reader' || !currentEpisode) return;
    if (usesStructuredPanels && isPanelsLoading) return;
    setShowReaderControls(true);
    const el = readerScrollRef.current;
    if (!el) return;

    if (isPreviewMode) {
      el.scrollTop = 0;
      setReadPercent(0);
      return;
    }

    const targetUserId = sessionUserId;
    const latestSaved = getBookReadingProgress(bookId, targetUserId);
    if (!latestSaved && targetUserId) {
      const initialEntry: SavedReadingProgress = {
        episodeId: currentEpisode.id,
        episodeNumber: currentEpisode.number,
        scrollTop: 0,
        percent: 0,
        updatedAt: Date.now(),
      };
      saveBookReadingProgress(bookId, initialEntry, targetUserId);
      latestProgressRef.current = {
        userId: targetUserId,
        bookId,
        progress: initialEntry,
      };
    }

    if (latestSaved && latestSaved.episodeId === currentEpisode.id && latestSaved.scrollTop > 20) {
      const applyScroll = () => {
        if (readerScrollRef.current) {
          readerScrollRef.current.scrollTop = latestSaved.scrollTop;
          setReadPercent(latestSaved.percent || 0);
        }
      };
      requestAnimationFrame(applyScroll);
      const t = setTimeout(applyScroll, 180);
      return () => clearTimeout(t);
    } else {
      el.scrollTop = 0;
      setReadPercent(0);
    }
  }, [isPreviewMode, isOpen, activeTab, currentEpisode?.id, currentEpisode?.number, bookId, sessionUserId, usesStructuredPanels, isPanelsLoading, livePanels.length]);

  if (!isOpen || !webtoon) return null;

  const readerCanvasClass =
    readerPrefs.bgMode === 'white'
      ? 'bg-white text-black'
      : readerPrefs.bgMode === 'paper'
      ? 'bg-[#F2F2F7] text-black'
      : readerPrefs.bgMode === 'dark'
      ? 'bg-black text-white'
      : 'bg-white dark:bg-black text-black dark:text-white';

  const handleReaderScroll = () => {
    const el = readerScrollRef.current;
    if (!el || !currentEpisode) return;

    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const pct = Math.min(100, Math.max(0, Math.round((el.scrollTop / maxScroll) * 100)));
    setReadPercent(pct);

    const delta = Math.abs(el.scrollTop - lastScrollTopRef.current);
    if (readerPrefs.autoHideControls && delta > 36 && showReaderControls) {
      setShowReaderControls(false);
    }
    lastScrollTopRef.current = el.scrollTop;

    if (isPreviewMode) return;

    const now = Date.now();
    const entry: SavedReadingProgress = {
      episodeId: currentEpisode.id,
      episodeNumber: currentEpisode.number,
      scrollTop: el.scrollTop,
      percent: pct,
      updatedAt: now,
    };
    if (sessionUserId) {
      latestProgressRef.current = {
        userId: sessionUserId,
        bookId: webtoon.id,
        progress: entry,
      };
    }

    if (sessionUserId && now - saveThrottleRef.current > 250) {
      saveThrottleRef.current = now;
      saveBookReadingProgress(webtoon.id, entry, sessionUserId);
    }

    if (pct >= 90) {
      triggerEpisodeCompleted(currentEpisode.id);
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
    const down = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    if (!down) return;
    const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (dist > 8) return;

    const target = e.target as HTMLElement;
    if (target.closest('button, a, input')) return;

    setShowReaderControls((prev) => {
      const next = !prev;
      if (next) scheduleAutoHide();
      return next;
    });
  };

  const handleScrubProgress = (newPercent: number) => {
    const el = readerScrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    el.scrollTo({ top: (newPercent / 100) * maxScroll, behavior: 'auto' });
    setReadPercent(newPercent);
    if (newPercent >= 90 && currentEpisode) {
      triggerEpisodeCompleted(currentEpisode.id);
    }
    scheduleAutoHide();
  };

  const goToEpisode = (idx: number) => {
    const targetEp = webtoon.episodes[idx];
    if (!targetEp) return;
    if (!isPreviewMode) {
      if (currentEpisode && idx > currentEpisodeIndex && (readPercent >= 60 || currentEpisode.panels.length <= 2)) {
        triggerEpisodeCompleted(currentEpisode.id);
      }
      const nextEntry: SavedReadingProgress = {
        episodeId: targetEp.id,
        episodeNumber: targetEp.number,
        scrollTop: 0,
        percent: 0,
        updatedAt: Date.now(),
      };
      if (sessionUserId) {
        saveBookReadingProgress(webtoon.id, nextEntry, sessionUserId);
        latestProgressRef.current = {
          userId: sessionUserId,
          bookId: webtoon.id,
          progress: nextEntry,
        };
      }
    }
    if (onSelectChapter) {
      onSelectChapter(targetEp.id, targetEp.number);
    } else {
      setCurrentEpisodeIndex(idx);
      setActiveTab('reader');
    }
    setShowEpisodesSheet(false);
  };

  const notifyPreviewReadOnly = () => {
    showToast(t('studio_preview_readonly', 'Draft preview is read-only'), {
      type: 'info',
      durationMs: 1800,
    });
  };

  const handleToggleLikeEpisode = (epId: string) => {
    if (isPreviewMode) {
      notifyPreviewReadOnly();
      return;
    }
    if (onToggleEpisodeLike) {
      onToggleEpisodeLike(epId);
      return;
    }
    setLocalLikedEpisodes((prev) => {
      const { nextMap } = toggleEpisodeLike(prev, epId);
      saveLikedEpisodes(nextMap, sessionUserId);
      return nextMap;
    });
  };

  const handleToggleLikeSeries = () => {
    if (!webtoon) return;
    if (isPreviewMode) {
      notifyPreviewReadOnly();
      return;
    }
    const canonicalId = getCanonicalWebtoonId(webtoon.id);
    const nextLiked = !seriesLiked;
    if (onToggleLike) {
      onToggleLike(canonicalId);
    } else {
      setLocalLikedSeries((prev) => {
        const { nextMap } = toggleWebtoonLike(prev, canonicalId);
        saveLikedWebtoons(nextMap, sessionUserId);
        return nextMap;
      });
    }
    showToast(
      nextLiked
        ? t('liked_item', 'Liked {title}', { title: webtoon.title })
        : t('removed_from_likes', 'Removed {title} from Likes', { title: webtoon.title }),
      { type: 'success', durationMs: 1800 }
    );
  };

  const handleToggleSub = () => {
    if (!webtoon) return;
    if (isPreviewMode) {
      notifyPreviewReadOnly();
      return;
    }
    const next = !subscribed;
    setSubscribed(next);
    onToggleSubscribe?.(webtoon.id);
    showToast(
      next
        ? t('subscribed_to', 'Subscribed to {title}', { title: webtoon.title })
        : t('unsubscribed', 'Unsubscribed'),
      { type: 'success', durationMs: 2000 }
    );
  };

  const handleShare = async () => {
    if (isPreviewMode) {
      notifyPreviewReadOnly();
      return;
    }
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(window.location.href);
      }
      showToast(t('series_link_copied', 'Series link copied'), { type: 'success', durationMs: 2000 });
    } catch {
      showToast(t('unable_to_copy_link', 'Unable to copy link'), { type: 'error' });
    }
  };

  const handlePostChapterComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreviewMode) {
      notifyPreviewReadOnly();
      return;
    }
    if (!commentInput.trim()) return;
    const newComment: ChapterComment = {
      id: `ep-cmt-${Date.now()}`,
      authorName: currentUser?.name?.trim() || 'You',
      text: commentInput.trim(),
      createdAt: Date.now(),
      likes: 0,
      isLiked: false,
    };
    setChapterCommentsMap((prev) => ({
      ...prev,
      [currentCommentsKey]: [newComment, ...(prev[currentCommentsKey] || currentComments)],
    }));
    const text = commentInput.trim();
    setCommentInput('');
    if (!isPreviewMode && hasAuthenticatedSession() && bookId && currentEpisode?.id) {
      socialApi.postEpisodeComment(bookId, currentEpisode.id, text).catch(() => {});
    }
  };

  const handleToggleCommentLike = (commentId: string) => {
    if (isPreviewMode) {
      notifyPreviewReadOnly();
      return;
    }
    setChapterCommentsMap((prev) => {
      const list = prev[currentCommentsKey] || currentComments;
      return {
        ...prev,
        [currentCommentsKey]: list.map((c) =>
          c.id === commentId
            ? {
                ...c,
                isLiked: !c.isLiked,
                likes: Math.max(0, c.likes + (c.isLiked ? -1 : 1)),
              }
            : c
        ),
      };
    });
    if (!isPreviewMode && hasAuthenticatedSession()) {
      socialApi.likeEpisodeComment(commentId).catch(() => {});
    }
  };

  const renderPreferencesSheet = () => (
    <BottomSheet
      isOpen={showPreferencesSheet}
      onClose={() => setShowPreferencesSheet(false)}
      title={t('reader_preferences', 'Reader Preferences')}
    >
      <div className="p-4 space-y-5">
        <div className="space-y-2">
          <p className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] uppercase tracking-wider px-1">
            {t('page_background', 'Page Background')}
          </p>
          <div className="grid grid-cols-4 gap-2">
            {(
              [
                { id: 'theme', label: t('reader_bg_auto', 'Auto') },
                { id: 'white', label: t('reader_bg_white', 'White') },
                { id: 'paper', label: t('reader_bg_paper', 'Soft Tint') },
                { id: 'dark', label: t('reader_bg_dark', 'Dark') },
              ] as const
            ).map((opt) => {
              const active = readerPrefs.bgMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setReaderPrefs((p) => ({ ...p, bgMode: opt.id }))}
                  className={`min-h-[44px] py-2.5 px-3 rounded-full text-[13px] font-semibold border cursor-pointer ios-press ${
                    active
                      ? 'bg-[#0A84FF] text-white border-[#0A84FF]'
                      : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-black dark:text-white border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] uppercase tracking-wider px-1">
            {t('panel_spacing', 'Panel Spacing')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'seamless', label: t('panel_gap_seamless', 'Seamless') },
                { id: 'comfort', label: t('panel_gap_comfort', 'Comfortable Gap') },
              ] as const
            ).map((opt) => {
              const active = readerPrefs.panelGap === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setReaderPrefs((p) => ({ ...p, panelGap: opt.id }))}
                  className={`min-h-[44px] py-2.5 px-3.5 rounded-full text-[14px] font-semibold border cursor-pointer ios-press ${
                    active
                      ? 'bg-[#0A84FF] text-white border-[#0A84FF]'
                      : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-black dark:text-white border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] uppercase tracking-wider px-1">
            {t('reader_display_width', 'Display Width')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'fit_width', label: t('reader_fit_width', 'Fit Width') },
                { id: 'original', label: t('reader_original_size', 'Original') },
              ] as const
            ).map((opt) => {
              const active = readerPrefs.fitMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setReaderPrefs((p) => ({ ...p, fitMode: opt.id }))}
                  className={`min-h-[44px] py-2.5 px-3.5 rounded-full text-[14px] font-semibold border cursor-pointer ios-press ${
                    active
                      ? 'bg-[#0A84FF] text-white border-[#0A84FF]'
                      : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-black dark:text-white border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl px-4 py-3.5 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[15px] font-semibold">{t('reader_brightness_dimmer', 'Screen Dimmer')}</p>
            <span className="text-[13px] text-[#636366] dark:text-[#98989D] tabular-nums">
              {Math.max(0, Math.min(50, readerPrefs.brightnessDim || 0))}%
            </span>
          </div>
          <input
            id="reader-brightness-slider"
            type="range"
            min={0}
            max={50}
            step={5}
            value={Math.max(0, Math.min(50, readerPrefs.brightnessDim || 0))}
            aria-label={t('reader_brightness_dimmer', 'Screen Dimmer')}
            onChange={(e) =>
              setReaderPrefs((p) => ({ ...p, brightnessDim: Number(e.target.value) }))
            }
            className="w-full accent-[#0A84FF] h-2 cursor-pointer"
          />
        </div>

        <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-semibold">{t('auto_hide_controls', 'Auto-Hide Controls')}</p>
            <p className="text-[13px] text-[#636366] dark:text-[#98989D]">{t('hide_reader_bars', 'Hide reader bars while scrolling')}</p>
          </div>
          <Toggle
            checked={readerPrefs.autoHideControls}
            onChange={(val) => setReaderPrefs((p) => ({ ...p, autoHideControls: val }))}
            ariaLabel={t('auto_hide_controls', 'Auto-hide reader controls')}
          />
        </div>

        <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-semibold">{t('reader_preload_next', 'Preload Next Episode')}</p>
            <p className="text-[13px] text-[#636366] dark:text-[#98989D]">{t('reader_preload_next_desc', 'Warm upcoming panels before reaching the end')}</p>
          </div>
          <Toggle
            checked={readerPrefs.preloadNextChapter}
            onChange={(val) => setReaderPrefs((p) => ({ ...p, preloadNextChapter: val }))}
            ariaLabel={t('reader_preload_next', 'Preload Next Episode')}
          />
        </div>
      </div>
    </BottomSheet>
  );

  const renderCommentsSheet = () => (
    <BottomSheet
      isOpen={showCommentsSheet}
      onClose={() => setShowCommentsSheet(false)}
      title={`${t('comments', 'Comments')} (${currentComments.length})`}
    >
      <div className="flex flex-col min-h-[300px]">
        <div className="p-4 space-y-3 flex-1">
          {currentComments.length === 0 ? (
            <div className="py-10 text-center text-[14px] text-[#636366] dark:text-[#98989D]">
              {t('no_comments_yet', 'No comments yet. Be the first to share a thought.')}
            </div>
          ) : (
            currentComments.map((comment) => (
              <div
                key={comment.id}
                className="p-3.5 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  {onOpenUserProfile ? (
                    <button
                      type="button"
                      onClick={() => {
                        const matched = creators.find(
                          (c) =>
                            c.name.toLowerCase() === comment.authorName.toLowerCase() ||
                            c.username.toLowerCase() === comment.authorName.toLowerCase()
                        );
                        setShowCommentsSheet(false);
                        onOpenUserProfile(
                          matched ||
                            buildSeriesAuthorProfileSeed(
                              comment.authorName,
                              creators,
                              currentUser
                            )
                        );
                      }}
                      className="text-[14px] font-semibold text-start hover:underline cursor-pointer bg-transparent border-0 p-0"
                    >
                      {comment.authorName}
                    </button>
                  ) : (
                    <span className="text-[14px] font-semibold">{comment.authorName}</span>
                  )}
                  <span className="text-[11px] text-[#636366] dark:text-[#98989D]">
                    {formatLocalizedDate(comment.createdAt, language)}
                  </span>
                </div>
                <p className="text-[14px] leading-snug"><EmojiText text={comment.text} /></p>
                <button
                  type="button"
                  onClick={() => handleToggleCommentLike(comment.id)}
                  className={`min-h-[44px] inline-flex items-center gap-1.5 text-[12px] cursor-pointer ios-press ${
                    comment.isLiked
                      ? 'text-[#0A84FF] font-semibold'
                      : 'text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  <AppIcon
                    icon={Heart}
                    size="xs"
                    active={Boolean(comment.isLiked)}
                    filledWhenActive
                    className={comment.isLiked ? 'text-[#FF3B30]' : ''}
                  />
                  <span className="tabular-nums">{formatLocalizedNumber(comment.likes, language)}</span>
                </button>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={handlePostChapterComment}
          className="sticky bottom-0 px-4 py-3 bg-white dark:bg-[#1C1C1E] flex items-center gap-2"
        >
          <input
            type="text"
            value={commentInput}
            onChange={(e) => setCommentInput(e.target.value)}
            placeholder={t('write_comment', 'Share a thought on this episode...')}
            className="flex-1 h-11 rounded-full bg-[#F2F2F7] dark:bg-[#2C2C2E] px-4 text-[15px] text-black dark:text-white placeholder:text-[#636366] dark:placeholder:text-[#98989D] outline-none"
          />
          <button
            type="submit"
            disabled={!commentInput.trim()}
            aria-label={t('post_episode_comment', 'Post episode comment')}
            className="w-11 h-11 rounded-full bg-[#0A84FF] text-white flex items-center justify-center disabled:opacity-35 cursor-pointer ios-press"
          >
            <AppIcon icon={Send} size="sm" weight="medium" />
          </button>
        </form>
      </div>
    </BottomSheet>
  );

  const handleSubmitRating = () => {
    if (!bookId) return;
    if (isPreviewMode) {
      notifyPreviewReadOnly();
      return;
    }
    if (userRating === draftRating) return;
    saveSeriesUserRating(bookId, draftRating, sessionUserId);
    if (!isPreviewMode && hasAuthenticatedSession()) {
      const serverScore = Math.max(1, Math.min(5, Math.round(draftRating / 2)));
      socialApi.rateWebtoon(bookId, serverScore).catch(() => {});
    }
    setUserRating(draftRating);
    setShowRatingSheet(false);
    showToast(
      userRating !== null
        ? t('rating_updated_toast', 'Rating updated to {score}/10', { score: draftRating })
        : t('rated_toast', 'Rated {score}/10', { score: draftRating }),
      { type: 'success', durationMs: 2000 }
    );
  };

  const renderRatingSheet = () => (
    <BottomSheet
      isOpen={showRatingSheet}
      onClose={() => setShowRatingSheet(false)}
      title={t('rate_series', 'Rate Series')}
    >
      <div className="p-5 space-y-5 text-center">
        <div className="space-y-1">
          <h3 className="text-[18px] font-semibold text-black dark:text-white">
            {webtoon.title}
          </h3>
          <p className="text-[14px] text-[#636366] dark:text-[#98989D]">
            {userRating !== null
              ? `${t('rating', 'Your rating')}: ${userRating} / 10`
              : t('tap_star_rate', 'Tap a star to rate this series')}
          </p>
        </div>

        <div className="flex items-center justify-center gap-0.5 sm:gap-1 py-2 overflow-x-auto no-scrollbar">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((score) => {
            const active = score <= draftRating;
            return (
              <button
                key={score}
                type="button"
                onClick={() => setDraftRating(score)}
                aria-label={t('rate_score_aria', 'Rate {score} out of 10', { score })}
                className="min-w-[34px] min-h-[44px] flex items-center justify-center p-1 cursor-pointer ios-press focus-visible:outline-none"
              >
                <AppIcon
                  icon={Star}
                  size="xl"
                  weight="regular"
                  active={active}
                  filledWhenActive
                  className={`transition-colors ${
                    active ? 'text-[#FFD60A]' : 'text-[#636366] dark:text-[#98989D]'
                  }`}
                />
              </button>
            );
          })}
        </div>

        <p className="text-[22px] font-bold tabular-nums text-black dark:text-white">
          {draftRating} / 10
        </p>

        <Button
          id="submit-series-rating-btn"
          variant="primary"
          size="lg"
          fullWidth
          disabled={userRating === draftRating}
          onClick={handleSubmitRating}
        >
          {userRating !== null
            ? userRating === draftRating
              ? `${t('rating', 'Rated')} ${userRating}/10`
              : t('update_rating', 'Update Rating')
            : t('submit_rating', 'Submit Rating')}
        </Button>
      </div>
    </BottomSheet>
  );

  // ================= 1. IMMERSIVE FULL-SCREEN READER =================
  if (activeTab === 'reader' && usesStructuredPanels && !currentEpisode) {
    return (
      <div className={`fixed inset-0 h-app-screen w-full z-50 flex flex-col overflow-hidden select-none ${readerCanvasClass}`}>
        <header className="shrink-0 bg-white/92 dark:bg-[#1C1C1E]/92 backdrop-blur-md text-black dark:text-white pt-safe">
          <div className="max-w-3xl mx-auto h-12 px-3 sm:px-4 flex items-center justify-between gap-2">
            <div className="min-w-[44px] shrink-0 flex items-center justify-start">
              <BackButton
                id="chapter-back-button"
                onClick={() => {
                  flushLatestProgress();
                  if (onBackToBook) onBackToBook();
                  else if (onBack) onBack();
                  else if (onClose) onClose();
                  else setActiveTab('episodes');
                }}
              />
            </div>
            <p className="text-[15px] font-semibold truncate flex-1 text-center">{webtoon.title}</p>
            <div className="min-w-[76px] shrink-0" />
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          {effectiveChaptersLoading ? (
            <div className="w-full max-w-md space-y-4">
              <div className="h-[360px] w-full rounded-2xl ios-skeleton" />
              <div className="h-4 w-2/3 mx-auto rounded-md ios-skeleton" />
            </div>
          ) : effectiveChaptersError ? (
            <ErrorState
              title={
                effectiveChaptersError.status === 404
                  ? t('chapter_unavailable_title', 'Chapter unavailable')
                  : t('catalog_unavailable_title', 'Catalog unavailable')
              }
              description={
                effectiveChaptersError.status === 404
                  ? t('chapter_not_found_desc', 'This chapter is not available right now')
                  : t('catalog_load_error', 'Unable to load webtoons right now. Check your connection and try again.')
              }
              onRetry={effectiveChaptersError.status === 404 ? undefined : retryChapters}
              retryLabel={t('retry', 'Retry')}
            />
          ) : (
            <EmptyState
              icon={<AppIcon icon={BookOpen} size="hero" />}
              title={t('episodes_coming_soon', 'Episodes coming soon')}
              description={
                isPreviewMode
                  ? t('studio_preview_no_chapters', 'No chapters available to preview yet')
                  : t('episodes_coming_soon_desc', 'Check back soon for the first published episode')
              }
              actionLabel={t('back_to_series', 'Back to Series')}
              onAction={() => {
                if (onBackToBook) onBackToBook();
                else setActiveTab('episodes');
              }}
            />
          )}
        </div>
      </div>
    );
  }

  if (activeTab === 'reader' && currentEpisode) {
    const renderedPanelCount = usesStructuredPanels ? livePanels.length : currentEpisode.panels.length;
    const hideAggregateStats = isPreviewMode || (isLiveCatalog && !webtoon.hasAggregateStats);
    return (
      <div className={`fixed inset-0 h-app-screen w-full z-50 flex flex-col overflow-hidden select-none ${readerCanvasClass}`}>
        {/* Top Auto-Hiding Navigation HUD */}
        <AnimatePresence>
          {showReaderControls && (
            <motion.header
              initial={{ y: -24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -24, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="fixed top-0 inset-x-0 z-30 bg-white/92 dark:bg-[#1C1C1E]/92 backdrop-blur-md text-black dark:text-white pt-safe"
            >
              <div className="max-w-3xl mx-auto h-12 px-3 sm:px-4 flex items-center justify-between gap-2">
                <div className="min-w-[44px] shrink-0 flex items-center justify-start">
                  <BackButton
                    id="chapter-back-button"
                    onClick={() => {
                      flushLatestProgress();
                      if (onBack) onBack();
                      else if (onClose) onClose();
                      else if (onBackToBook) onBackToBook();
                      else setActiveTab('episodes');
                    }}
                  />
                </div>

                <div className="flex-1 min-w-0 text-center">
                  <p className="text-[15px] font-semibold truncate">{webtoon.title}</p>
                  <p className="text-[12px] text-[#636366] dark:text-[#98989D] tabular-nums">
                    Ep. {currentEpisode.number} · {readPercent}%
                  </p>
                </div>

                <div className="min-w-[76px] shrink-0 flex items-center justify-end -me-1">
                  <button
                    type="button"
                    onClick={() => setShowPreferencesSheet(true)}
                    aria-label={t('reader_preferences', 'Reader Preferences')}
                    className="min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center text-[#0A84FF] cursor-pointer active:opacity-75 transition-opacity duration-150"
                  >
                    <AppIcon icon={SlidersHorizontal} size="xl" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEpisodesSheet(true)}
                    aria-label={t('episode_list', 'Episode list')}
                    className="min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center text-[#0A84FF] cursor-pointer active:opacity-75 transition-opacity duration-150"
                  >
                    <AppIcon icon={List} size="xl" />
                  </button>
                </div>
              </div>
            </motion.header>
          )}
        </AnimatePresence>

        {/* Brightness Dimmer Scrim (Overlays canvas/panels only; HUD stays above at z-30) */}
        {(readerPrefs.brightnessDim || 0) > 0 && (
          <div
            aria-hidden="true"
            className="fixed inset-0 z-20 bg-black pointer-events-none transition-opacity duration-150"
            style={{ opacity: Math.max(0, Math.min(0.5, (readerPrefs.brightnessDim || 0) / 100)) }}
          />
        )}

        {/* Full-Screen Vertical Comic Scroll Canvas */}
        <div
          ref={readerScrollRef}
          onScroll={handleReaderScroll}
          onPointerDown={handleCanvasPointerDown}
          onPointerUp={handleCanvasPointerUp}
          className={`flex-1 overflow-y-auto w-full overscroll-contain ${
            readerPrefs.fitMode === 'original' ? 'overflow-x-auto' : 'overflow-x-hidden'
          }`}
        >
          <div
            className={`w-full pb-24 ${
              readerPrefs.fitMode === 'original' ? 'max-w-none mx-auto flex flex-col items-center' : 'max-w-2xl mx-auto'
            }`}
          >
            {/* Clean Chapter Opener */}
            <div className="px-5 pt-16 pb-6 text-center max-w-2xl mx-auto w-full">
              {isPreviewMode && (
                <div className="mb-3 flex justify-center">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-md text-[12px] font-semibold bg-[#0A84FF]/15 text-[#0A84FF]">
                    {previewBadgeLabel}
                  </span>
                </div>
              )}
              <p className="text-[13px] font-semibold text-[#0A84FF] uppercase tracking-wider">
                {webtoon.title}
              </p>
              <h1 className="text-[24px] font-bold tracking-tight mt-1">{currentEpisode.title}</h1>
              <p className="text-[13px] text-[#636366] dark:text-[#98989D] mt-1">
                {t('reader_opener_hint', 'Episode {num} · Tap anywhere for controls', {
                  num: currentEpisode.number,
                })}
              </p>
            </div>

            {/* Uncropped Vertical Comic Panels */}
            {usesStructuredPanels && isPanelsLoading ? (
              <div className="flex flex-col w-full gap-2 py-2 px-0" aria-busy="true">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={`panel-skel-${idx}`} className="w-full min-h-[420px] ios-skeleton" />
                ))}
              </div>
            ) : usesStructuredPanels && panelsError ? (
              <div className="px-4 py-12">
                <ErrorState
                  title={
                    panelsError.status === 404
                      ? t('chapter_unavailable_title', 'Chapter unavailable')
                      : t('panels_load_error_title', 'Unable to load chapter')
                  }
                  description={
                    panelsError.status === 404
                      ? t('chapter_not_found_desc', 'This chapter is not available right now')
                      : t('panels_load_error_desc', 'Check your connection and try loading these panels again')
                  }
                  onRetry={panelsError.status === 404 ? undefined : retryPanels}
                  retryLabel={t('retry', 'Retry')}
                />
              </div>
            ) : usesStructuredPanels && livePanels.length === 0 ? (
              <div className="px-4 py-12">
                <EmptyState
                  icon={<AppIcon icon={BookOpen} size="hero" />}
                  title={t('no_panels_available', 'No panels available')}
                  description={
                    isPreviewMode
                      ? t('studio_preview_no_panels', 'Upload panels to preview how this chapter reads')
                      : t('no_panels_available_desc', 'This chapter has no published panels yet')
                  }
                />
              </div>
            ) : (
              <div className={`flex flex-col w-full ${readerPrefs.panelGap === 'comfort' ? 'gap-2 py-2' : 'gap-0'}`}>
                {(usesStructuredPanels
                  ? livePanels.map((panel, pIdx) => ({
                      key: panel.id,
                      url: panel.cdnUrl,
                      alt: `${currentEpisode.title} — Panel ${pIdx + 1}`,
                      pIdx,
                      aspectRatio:
                        panel.width && panel.height && panel.width > 0 && panel.height > 0
                          ? `${panel.width} / ${panel.height}`
                          : undefined,
                      width: panel.width ?? undefined,
                      height: panel.height ?? undefined,
                    }))
                  : currentEpisode.panels.map((panelUrl, pIdx) => ({
                      key: `${currentEpisode.id}-p-${pIdx}`,
                      url: panelUrl,
                      alt: `${currentEpisode.title} — Panel ${pIdx + 1}`,
                      pIdx,
                      aspectRatio: undefined,
                      width: undefined,
                      height: undefined,
                    }))
                ).map((panel) => (
                  <div key={panel.key} className="w-full leading-none">
                    <SmartImage
                      src={panel.url}
                      alt={panel.alt}
                      imageVariant="panel"
                      loading={panel.pIdx < 3 ? 'eager' : 'lazy'}
                      preserveNaturalAspect
                      showRetryOnError
                      width={panel.width}
                      height={panel.height}
                      containerStyle={panel.aspectRatio ? { aspectRatio: panel.aspectRatio } : undefined}
                      fallbackText={t('panel_load_failed', 'Panel {number} failed to load', {
                        number: panel.pIdx + 1,
                      })}
                    />
                  </div>
                ))}
              </div>
            )}

            {/* End of Chapter Actions */}
            <div className="px-5 py-8 text-center space-y-5">
              <div>
                <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]">
                  {t('end_of_episode', 'End of Episode {number}', {
                    number: formatLocalizedNumber(currentEpisode.number, language),
                  })}
                </p>
                <h2 className="text-[20px] font-semibold mt-0.5">{currentEpisode.title}</h2>
              </div>

              {!isPreviewMode && (
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    id="episode-like-btn"
                    type="button"
                    aria-pressed={Boolean(likedEpisodes[currentEpisode.id])}
                    onClick={() => handleToggleLikeEpisode(currentEpisode.id)}
                    className={`min-h-[44px] px-5 rounded-full text-[15px] font-semibold inline-flex items-center gap-2 ios-press cursor-pointer ${
                      likedEpisodes[currentEpisode.id]
                        ? 'bg-[#0A84FF] text-white'
                        : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-black dark:text-white'
                    }`}
                  >
                    <AppIcon
                      icon={Heart}
                      size="xl"
                      active={Boolean(likedEpisodes[currentEpisode.id])}
                      filledWhenActive
                    />
                    <span className="tabular-nums">
                      {hideAggregateStats
                        ? likedEpisodes[currentEpisode.id]
                          ? t('liked', 'Liked')
                          : t('like', 'Like')
                        : formatLocalizedNumber(
                            currentEpisode.likes + (likedEpisodes[currentEpisode.id] ? 1 : 0),
                            language
                          )}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowCommentsSheet(true)}
                    className="min-h-[44px] px-5 rounded-full text-[15px] font-semibold bg-[#F2F2F7] dark:bg-[#1C1C1E] text-black dark:text-white inline-flex items-center gap-2 ios-press cursor-pointer"
                  >
                    <AppIcon icon={MessageCircle} size="xl" />
                    <span>{t('comments', 'Comments')} ({currentComments.length})</span>
                  </button>

                  <Button
                    id="reader-subscribe-btn"
                    variant={subscribed ? 'secondary' : 'primary'}
                    size="md"
                    onClick={handleToggleSub}
                  >
                    {subscribed ? t('subscribed', 'Subscribed') : t('subscribe', 'Subscribe')}
                  </Button>
                </div>
              )}

              <div className="flex items-center justify-between pt-4">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={currentEpisodeIndex <= 0}
                  onClick={() => goToEpisode(currentEpisodeIndex - 1)}
                  leftIcon={<AppIcon icon={ChevronLeft} size="sm" rtlFlip />}
                >
                  {t('prev_ep', 'Prev Ep')}
                </Button>

                <button
                  type="button"
                  onClick={() => setShowEpisodesSheet(true)}
                  className="min-h-[44px] px-2 inline-flex items-center text-[14px] font-medium text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer"
                >
                  {t('all_episodes_count', 'All Episodes · {count}', { count: webtoon.episodes.length })}
                </button>

                <Button
                  variant="primary"
                  size="sm"
                  disabled={currentEpisodeIndex >= webtoon.episodes.length - 1}
                  onClick={() => goToEpisode(currentEpisodeIndex + 1)}
                  rightIcon={<AppIcon icon={ChevronRight} size="sm" rtlFlip />}
                >
                  {t('next_ep', 'Next Ep')}
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Auto-Hiding Progress & Chapter Navigation HUD */}
        <AnimatePresence>
          {showReaderControls && (
            <motion.footer
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="fixed bottom-0 inset-x-0 z-30 bg-white/92 dark:bg-[#1C1C1E]/92 backdrop-blur-md text-black dark:text-white pb-safe"
            >
              <div className="max-w-3xl mx-auto px-4 py-3 space-y-2.5">
                <div className="flex items-center gap-3">
                  <span className="text-[12px] font-medium text-[#636366] dark:text-[#98989D] tabular-nums w-9">
                    {readPercent}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={readPercent}
                    aria-label={t('reading_progress', 'Reading progress')}
                    onChange={(e) => handleScrubProgress(Number(e.target.value))}
                    className="flex-1 accent-[#0A84FF] h-1.5 cursor-pointer"
                  />
                  <span className="text-[12px] font-medium text-[#636366] dark:text-[#98989D] tabular-nums">
                    {renderedPanelCount || currentEpisode.panelCount || 0}p
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={currentEpisodeIndex <= 0}
                    onClick={() => goToEpisode(currentEpisodeIndex - 1)}
                    className="min-h-[44px] px-3.5 rounded-full inline-flex items-center gap-1 text-[15px] font-medium text-[#0A84FF] disabled:opacity-35 cursor-pointer ios-press"
                  >
                    <AppIcon icon={ChevronLeft} size="sm" rtlFlip />
                    <span>{t('prev_short', 'Prev')}</span>
                  </button>

                  {isPreviewMode ? (
                    <span className="min-h-[44px] px-4 py-1.5 rounded-full bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[14px] font-semibold inline-flex items-center gap-1.5 tabular-nums">
                      Ep. {currentEpisode.number} / {webtoon.episodes.length}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowCommentsSheet(true)}
                      className="min-h-[44px] px-4 py-1.5 rounded-full bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[14px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ios-press"
                    >
                      <AppIcon icon={MessageCircle} size="xs" />
                      <span>Ep. {currentEpisode.number} / {webtoon.episodes.length}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={currentEpisodeIndex >= webtoon.episodes.length - 1}
                    onClick={() => goToEpisode(currentEpisodeIndex + 1)}
                    className="min-h-[44px] px-3.5 rounded-full inline-flex items-center gap-1 text-[15px] font-semibold text-[#0A84FF] disabled:opacity-35 cursor-pointer ios-press"
                  >
                    <span>{t('next_short', 'Next')}</span>
                    <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                </div>
              </div>
            </motion.footer>
          )}
        </AnimatePresence>

        {/* Slide-up Episodes Picker Sheet */}
        <BottomSheet
          isOpen={showEpisodesSheet}
          onClose={() => setShowEpisodesSheet(false)}
          title={`Episodes (${webtoon.episodes.length})`}
        >
          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] px-4">
            {webtoon.episodes.map((ep, idx) => {
              const isCurrent = idx === currentEpisodeIndex;
              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => goToEpisode(idx)}
                  className="w-full py-3 flex items-center gap-3 text-start cursor-pointer ios-press"
                >
                  <div className="w-16 h-11 rounded-lg overflow-hidden shrink-0 bg-[#F2F2F7] dark:bg-[#1C1C1E]">
                    <SmartImage
                      src={ep.thumbnail || webtoon.coverImage}
                      fallbackSrc={webtoon.coverImage}
                      fallbackVariant="poster"
                      alt={ep.title}
                      imageVariant="thumbnail"
                      aspectClassName="w-full h-full"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-[15px] font-semibold truncate ${
                        isCurrent ? 'text-[#0A84FF]' : ''
                      }`}
                    >
                      Ep. {ep.number} · {ep.title}
                    </p>
                    <p className="text-[13px] text-[#636366] dark:text-[#98989D] mt-0.5">
                      {ep.publishedAt
                        ? formatLocalizedDate(ep.publishedAt, language)
                        : ep.date}
                    </p>
                  </div>
                  {isCurrent && <AppIcon icon={Check} size="sm" weight="emphasis" className="text-[#0A84FF]" />}
                </button>
              );
            })}
          </div>
        </BottomSheet>

        {renderPreferencesSheet()}
        {renderCommentsSheet()}
        {renderRatingSheet()}
      </div>
    );
  }

  // ================= 2. SERIES DETAILS & EPISODE DIRECTORY =================
  const effectiveRating = computeDisplaySeriesRating(webtoon.rating, userRating);
  const { episode: resumeEp, index: resumeEpIndex } = resolveSeriesStartEpisode(
    webtoon,
    initialEpisodeNumber,
    sessionUserId
  );

  const handleStartReading = () => {
    if (isPreviewMode) {
      if (episodes.length === 0) return;
      setCurrentEpisodeIndex(0);
      setActiveTab('reader');
      return;
    }
    const { episode, index } = prepareSeriesReadNow(
      webtoon,
      initialEpisodeNumber,
      sessionUserId
    );
    if (!episode) return;
    if (onSelectChapter) {
      onSelectChapter(episode.id, episode.number);
    } else {
      setCurrentEpisodeIndex(index);
      setActiveTab('reader');
    }
  };

  return (
    <div className="fixed inset-0 h-app-screen w-full z-50 bg-white dark:bg-black text-black dark:text-white flex flex-col overflow-hidden select-none">
      {/* Navigation Bar */}
      <header className="shrink-0 bg-white/92 dark:bg-black/92 backdrop-blur-md pt-safe">
        <div className="max-w-3xl mx-auto h-12 px-3 sm:px-4 flex items-center justify-between gap-2">
          <div className="min-w-[44px] shrink-0 flex items-center justify-start">
            <BackButton
              id="book-back-button"
              onClick={onBack || onClose}
            />
          </div>

          <h2 className="text-[17px] font-semibold truncate flex-1 text-center">
            {webtoon.title}
          </h2>

          <div className="min-w-[44px] shrink-0 flex items-center justify-end -me-1">
            {isPreviewMode ? (
              <span className="inline-flex items-center px-2 py-1 rounded-md text-[11px] font-semibold bg-[#0A84FF]/15 text-[#0A84FF] whitespace-nowrap">
                {t('studio_preview_short', 'Preview')}
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setShowPreferencesSheet(true)}
                  aria-label={t('reader_preferences', 'Reader Preferences')}
                  className="min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center text-[#0A84FF] cursor-pointer active:opacity-75 transition-opacity duration-150"
                >
                  <AppIcon icon={SlidersHorizontal} size="xl" />
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label={t('share_series', 'Share series')}
                  className="min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center text-[#0A84FF] cursor-pointer active:opacity-75 transition-opacity duration-150"
                >
                  <AppIcon icon={Share2} size="xl" />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Scrollable Details & Episodes */}
      <div
        ref={detailsScrollRef}
        onScroll={(e) => {
          if (!isPreviewMode && bookId) {
            nav?.saveViewState(`book-scroll:${bookId}`, e.currentTarget.scrollTop);
          }
        }}
        className="flex-1 overflow-y-auto"
      >
        <div className="max-w-3xl mx-auto pb-12">
          {isPreviewMode && (
            <div className="px-4 pt-3">
              <div className="px-3.5 py-2.5 rounded-xl bg-[#0A84FF]/10 text-[#0A84FF] text-[13px] font-semibold text-center">
                {previewBadgeLabel}
              </div>
            </div>
          )}
          {/* Editorial Artwork Banner */}
          <div className="px-4 pt-4">
            <div className="relative rounded-[20px] overflow-hidden aspect-[16/10] bg-[#F2F2F7] dark:bg-[#1C1C1E]">
              <SmartImage
                src={webtoon.bannerImage || webtoon.coverImage}
                fallbackSrc={webtoon.coverImage}
                fallbackVariant="hero-poster"
                alt={webtoon.title}
                imageVariant={webtoon.bannerImage ? 'banner' : 'cover'}
                aspectClassName="w-full h-full"
                className="object-cover object-[center_18%]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/25 to-transparent" />

              <div className="absolute bottom-4 start-4 end-4 text-white">
                <p className="text-[13px] font-medium text-white/85">
                  {webtoon.genre} ·{' '}
                  {isLiveCatalog && !isChaptersLoading && webtoon.episodes.length === 0
                    ? t('coming_soon', 'Coming Soon')
                    : webtoon.dayOfWeek
                    ? t('updates_day', 'Updates {day}', { day: webtoon.dayOfWeek })
                    : t('episodes_count', '{count} Episodes', { count: webtoon.totalEpisodes })}
                </p>
                <h1 className="text-[28px] font-bold tracking-tight leading-tight mt-0.5">
                  {webtoon.title}
                </h1>
                {onOpenUserProfile ? (
                  <button
                    id="series-author-profile-btn"
                    type="button"
                    onClick={() =>
                      onOpenUserProfile(
                        buildSeriesAuthorProfileSeed(
                          webtoon.author,
                          creators,
                          currentUser
                        )
                      )
                    }
                    className="text-[15px] text-white/85 hover:text-white hover:underline mt-0.5 cursor-pointer bg-transparent border-0 p-0 text-start inline-flex items-center gap-1"
                  >
                    {webtoon.author}
                  </button>
                ) : (
                  <p className="text-[15px] text-white/80 mt-0.5">{webtoon.author}</p>
                )}
              </div>
            </div>
          </div>

          {/* Unboxed Tabular Stats & Primary Actions */}
          <div className="px-4 pt-5 pb-4 space-y-4">
            {isPreviewMode ? null : isLiveCatalog && !webtoon.hasAggregateStats ? (
              <div className="grid grid-cols-2 divide-x rtl:divide-x-reverse divide-black/[0.08] dark:divide-white/[0.08] text-center">
                <button
                  id="series-rating-stat-btn"
                  type="button"
                  onClick={() => {
                    setDraftRating(userRating ?? 10);
                    setShowRatingSheet(true);
                  }}
                  aria-label={
                    userRating !== null
                      ? t('rated_update_aria', 'Rated {score} out of 10. Tap to update rating', {
                          score: userRating,
                        })
                      : t('rate_this_series', 'Rate this series')
                  }
                  className="flex flex-col items-center justify-center cursor-pointer ios-press focus-visible:outline-none"
                >
                  <p className="text-[16px] sm:text-[18px] font-semibold inline-flex items-center gap-1 tabular-nums text-black dark:text-white">
                    <AppIcon
                      icon={Star}
                      size="xs"
                      active={userRating !== null}
                      filledWhenActive
                      className={
                        userRating !== null ? 'text-[#FF9500]' : 'text-[#636366] dark:text-[#98989D]'
                      }
                    />
                    <span>
                      {userRating !== null
                        ? `${formatLocalizedNumber(userRating, language)}/10`
                        : t('rate', 'Rate')}
                    </span>
                  </p>
                  <p className="text-[12px] sm:text-[13px] text-[#636366] dark:text-[#98989D]">
                    {t('your_rating', 'Your Rating')}
                  </p>
                </button>

                <button
                  id="series-like-btn"
                  type="button"
                  onClick={handleToggleLikeSeries}
                  aria-pressed={seriesLiked}
                  aria-label={
                    seriesLiked
                      ? t('unlike_item', 'Unlike {title}', { title: webtoon.title })
                      : t('like_item', 'Like {title}', { title: webtoon.title })
                  }
                  className="flex flex-col items-center justify-center cursor-pointer ios-press focus-visible:outline-none"
                >
                  <p className="text-[16px] sm:text-[18px] font-semibold inline-flex items-center gap-1 text-black dark:text-white">
                    <AppIcon
                      icon={Heart}
                      size="xs"
                      active={seriesLiked}
                      filledWhenActive
                      className={
                        seriesLiked ? 'text-[#FF3B30]' : 'text-[#636366] dark:text-[#98989D]'
                      }
                    />
                    <span>
                      {seriesLiked ? t('liked', 'Liked') : t('like', 'Like')}
                    </span>
                  </p>
                  <p className="text-[12px] sm:text-[13px] text-[#636366] dark:text-[#98989D]">
                    {t('favorite_label', 'Favorite')}
                  </p>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-4 divide-x rtl:divide-x-reverse divide-black/[0.08] dark:divide-white/[0.08] text-center">
                <button
                  id="series-rating-stat-btn"
                  type="button"
                  onClick={() => {
                    setDraftRating(userRating ?? 10);
                    setShowRatingSheet(true);
                  }}
                  aria-label={
                    userRating !== null
                      ? `Rated ${userRating} out of 10. Tap to update rating`
                      : 'Rate this series'
                  }
                  className="flex flex-col items-center justify-center cursor-pointer ios-press focus-visible:outline-none"
                >
                  <p className="text-[16px] sm:text-[18px] font-semibold inline-flex items-center gap-1 tabular-nums text-black dark:text-white">
                    <AppIcon
                      icon={Star}
                      size="xs"
                      active={userRating !== null}
                      filledWhenActive
                      className={userRating !== null ? 'text-[#FF9500]' : 'text-[#636366] dark:text-[#98989D]'}
                    />
                    <span>{effectiveRating.toFixed(2)}</span>
                  </p>
                  <p className="text-[12px] sm:text-[13px] text-[#636366] dark:text-[#98989D]">{t('rating', 'Rating')}</p>
                </button>

                <div>
                  <p className="text-[16px] sm:text-[18px] font-semibold inline-flex items-center gap-1 tabular-nums text-black dark:text-white">
                    <AppIcon icon={Eye} size="xs" className="text-[#636366] dark:text-[#98989D]" />
                    <span>{webtoon.viewsCount}</span>
                  </p>
                  <p className="text-[12px] sm:text-[13px] text-[#636366] dark:text-[#98989D]">{t('views_label', 'Views')}</p>
                </div>

                <div id="series-subscribers-stat">
                  <p className="text-[16px] sm:text-[18px] font-semibold inline-flex items-center gap-1 tabular-nums text-black dark:text-white">
                    <AppIcon icon={Users} size="xs" className="text-[#636366] dark:text-[#98989D]" />
                    <span>{webtoon.subscribersCount}</span>
                  </p>
                  <p className="text-[12px] sm:text-[13px] text-[#636366] dark:text-[#98989D]">{t('subscribers', 'Subscribers')}</p>
                </div>

                <button
                  id="series-like-btn"
                  type="button"
                  onClick={handleToggleLikeSeries}
                  aria-pressed={seriesLiked}
                  aria-label={
                    seriesLiked
                      ? t('unlike_item', 'Unlike {title}', { title: webtoon.title })
                      : t('like_item', 'Like {title}', { title: webtoon.title })
                  }
                  className="flex flex-col items-center justify-center cursor-pointer ios-press focus-visible:outline-none"
                >
                  <p className="text-[16px] sm:text-[18px] font-semibold inline-flex items-center gap-1 tabular-nums text-black dark:text-white">
                    <AppIcon
                      icon={Heart}
                      size="xs"
                      active={seriesLiked}
                      filledWhenActive
                      className={seriesLiked ? 'text-[#FF3B30]' : 'text-[#636366] dark:text-[#98989D]'}
                    />
                    <span>
                      {formatLocalizedNumber(
                        getSeriesDisplayLikesCount(webtoon, seriesLiked),
                        language
                      )}
                    </span>
                  </p>
                  <p className="text-[12px] sm:text-[13px] text-[#636366] dark:text-[#98989D]">
                    {t('profile_stat_likes', 'Likes')}
                  </p>
                </button>
              </div>
            )}

            {savedProgress && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[13px] text-[#636366] dark:text-[#98989D]">
                  <span>
                    {t('last_read_episode', 'Last read: Episode {num}', {
                      num: savedProgress.episodeNumber,
                    })}
                  </span>
                  <span className="tabular-nums">{savedProgress.percent}%</span>
                </div>
                <ProgressBar value={savedProgress.percent} />
              </div>
            )}

            <div className="flex items-center gap-3">
              <Button
                id="series-start-reading-btn"
                variant="primary"
                size="md"
                disabled={(isLiveCatalog || isPreviewMode) && (effectiveChaptersLoading || episodes.length === 0)}
                onClick={handleStartReading}
                className="flex-1"
              >
                {isLiveCatalog && effectiveChaptersLoading && episodes.length === 0
                  ? t('loading', 'Loading...')
                  : (isLiveCatalog || isPreviewMode) && episodes.length === 0
                  ? t('coming_soon', 'Coming Soon')
                  : !isPreviewMode && savedProgress
                  ? `${t('continue_ep', 'Continue Ep.')} ${resumeEp?.number ?? savedProgress.episodeNumber}`
                  : isPreviewMode
                  ? t('studio_preview_reader', 'Preview Reader')
                  : t('read_now', 'Read Now')}
              </Button>

              {!isPreviewMode && (
                <Button
                  id="series-subscribe-btn"
                  variant={subscribed ? 'secondary' : 'outline'}
                  size="md"
                  onClick={handleToggleSub}
                >
                  {subscribed ? t('subscribed', 'Subscribed') : t('subscribe', 'Subscribe')}
                </Button>
              )}
            </div>
          </div>

          {/* Synopsis */}
          <div className="px-4 py-4 space-y-2">
            <h3 className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] uppercase tracking-wider">
              {t('synopsis', 'Synopsis')}
            </h3>
            <p className="text-[15px] leading-relaxed text-black/85 dark:text-white/85">
              {webtoon.summary}
            </p>
            {webtoon.subGenres.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1">
                {webtoon.subGenres.map((sg) => (
                  <button
                    key={sg}
                    type="button"
                    onClick={() => onSelectTag?.(sg)}
                    className={`text-[13px] font-medium text-black dark:text-white leading-snug ${
                      onSelectTag
                        ? 'cursor-pointer hover:opacity-70 transition-opacity'
                        : 'cursor-default'
                    }`}
                  >
                    #{sg.replace(/\s+/g, '')}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Episode Directory */}
          <div className="px-4 pt-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[22px] font-semibold tracking-tight text-black dark:text-white">
                {t('episodes', 'Episodes')} ({webtoon.episodes.length})
              </h2>
              {!isPreviewMode && (
                <button
                  type="button"
                  onClick={() => setShowCommentsSheet(true)}
                  className="text-[13px] font-semibold text-[#0A84FF] inline-flex items-center gap-1 cursor-pointer"
                >
                  <AppIcon icon={MessageCircle} size="xs" />
                  <span>{t('comments', 'Comments')} ({currentComments.length})</span>
                </button>
              )}
            </div>

            {isLiveCatalog && effectiveChaptersLoading && webtoon.episodes.length === 0 ? (
              <div className="space-y-3 py-1" aria-busy="true">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={`ep-skel-${idx}`} className="flex items-center gap-3.5 py-2">
                    <div className="w-20 h-14 rounded-xl ios-skeleton shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-3/5 rounded ios-skeleton" />
                      <div className="h-3 w-2/5 rounded ios-skeleton" />
                    </div>
                  </div>
                ))}
              </div>
            ) : isLiveCatalog && chaptersError && webtoon.episodes.length === 0 ? (
              <div className="py-6">
                <ErrorState
                  title={
                    chaptersError.status === 404
                      ? t('series_unavailable_title', 'Series unavailable')
                      : t('chapters_load_error_title', 'Unable to load episodes')
                  }
                  description={
                    chaptersError.status === 404
                      ? t('series_not_found_desc', 'This series is not available right now')
                      : t('chapters_load_error_desc', 'Check your connection and try loading episodes again')
                  }
                  onRetry={chaptersError.status === 404 ? undefined : retryChapters}
                  retryLabel={t('retry', 'Retry')}
                />
              </div>
            ) : webtoon.episodes.length === 0 ? (
              <div className="py-6">
                <EmptyState
                  icon={<AppIcon icon={BookOpen} size="hero" />}
                  title={t('episodes_coming_soon', 'Episodes coming soon')}
                  description={t(
                    'episodes_coming_soon_desc',
                    'Subscribe to keep this series in your list while new chapters are prepared'
                  )}
                />
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                {webtoon.episodes.map((ep, idx) => {
                  const isLastRead = savedProgress?.episodeId === ep.id;
                  const formattedEpDate = ep.publishedAt
                    ? formatLocalizedDate(ep.publishedAt, language)
                    : ep.date;
                  return (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={() => {
                        if (!isPreviewMode && sessionUserId && (!savedProgress || savedProgress.episodeId !== ep.id)) {
                          const epEntry: SavedReadingProgress = {
                            episodeId: ep.id,
                            episodeNumber: ep.number,
                            scrollTop: 0,
                            percent: 0,
                            updatedAt: Date.now(),
                          };
                          saveBookReadingProgress(webtoon.id, epEntry, sessionUserId);
                          latestProgressRef.current = {
                            userId: sessionUserId,
                            bookId: webtoon.id,
                            progress: epEntry,
                          };
                        }
                        if (onSelectChapter) {
                          onSelectChapter(ep.id, ep.number);
                        } else {
                          setCurrentEpisodeIndex(idx);
                          setActiveTab('reader');
                        }
                      }}
                      className="w-full py-3 flex items-center gap-3.5 text-start hover:bg-[#F2F2F7]/60 dark:hover:bg-[#1C1C1E]/60 px-2 -mx-2 rounded-xl transition-colors ios-press cursor-pointer"
                    >
                      <div className="w-20 h-14 rounded-xl overflow-hidden shrink-0 bg-[#F2F2F7] dark:bg-[#1C1C1E] relative">
                        <SmartImage
                          src={ep.thumbnail || webtoon.coverImage}
                          fallbackSrc={webtoon.coverImage}
                          fallbackVariant="poster"
                          alt={ep.title}
                          imageVariant="thumbnail"
                          aspectClassName="w-full h-full"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p
                            className={`text-[16px] font-semibold truncate ${
                              isLastRead ? 'text-[#0A84FF]' : ''
                            }`}
                          >
                            {ep.title}
                          </p>
                        </div>
                        <p className="text-[13px] text-[#636366] dark:text-[#98989D] mt-0.5 tabular-nums">
                          {isLiveCatalog
                            ? `${t('ep_short', 'Ep.')} ${ep.number}${
                                formattedEpDate ? ` · ${formattedEpDate}` : ''
                              }${ep.panelCount ? ` · ${ep.panelCount}p` : ''}`
                            : `Ep. ${ep.number} · ${ep.date} · ${formatLocalizedNumber(ep.likes, language)} ${t('likes', 'likes')}`}
                        </p>
                      </div>

                      <AppIcon icon={ChevronRight} size="md" rtlFlip className="text-[#C7C7CC] dark:text-[#636366]" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {renderPreferencesSheet()}
      {renderCommentsSheet()}
      {renderRatingSheet()}
    </div>
  );
};
