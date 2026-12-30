import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense } from 'react';
import {
  User,
  SocialPost,
  Story,
  StoryHighlight,
  StoryAudience,
  StoryReplyPermission,
  ShortVideo,
  ChatPetAccessoryId,
  CompanionPetAccessoryId,
  CompanionPetSpecies,
  SocialConversation,
  SocialMessage,
  NotificationItem,
  ReactionType,
  ReadingStreakState,
  NavDestination,
} from './types';
import {
  CURRENT_USER,
  INITIAL_CREATORS,
  INITIAL_STORIES,
  INITIAL_HIGHLIGHTS,
  INITIAL_SOCIAL_POSTS,
  INITIAL_REELS,
  INITIAL_SOCIAL_CONVERSATIONS,
  INITIAL_NOTIFICATIONS,
} from './data/socialMockData';
import { useLanguage } from './utils/i18n';
import { triggerHaptic } from './utils/telegram';

// Views (keep PulseView eager as initial Home tab)
import { BottomNav } from './components/BottomNav';
import { PulseView } from './components/PulseView';
import { AccountSwitcherSheet } from './components/AccountSwitcherSheet';
import {
  type SavedAccountEntry,
  loadSavedAccounts,
  markSavedAccountExpired,
  removeSavedAccount,
  upsertSavedAccount,
} from './utils/accountSwitcher';
import {
  IOS_TRANSITION_ROUTE,
  getRoutePushExit,
  getRoutePushInitial,
} from './utils/motion';

// Overlays kept eager for instant first paint
import { EnmmoeIntro } from './components/EnmmoeIntro';
import { EnmmoeLogo } from './components/EnmmoeLogo';
import { ChunkErrorBoundary, lazyWithRetry } from './components/ChunkErrorBoundary';
import type { ForwardMessagePayload } from './components/ForwardModal';
import { BookOpen } from 'lucide-react';
import { BackButton } from './components/BackButton';
import {
  ConversationRowSkeleton,
  EdgeSwipeBack,
  EmptyState,
  ErrorState,
  HomeFeedSkeleton,
  OfflineBanner,
  ProfileSkeleton,
  SearchSkeleton,
  SkeletonBox,
  ToastProvider,
  useToast,
} from './components/ui';
import {
  ApiError,
  IS_PRODUCTION_BUILD,
  SESSION_EXPIRED_EVENT,
  TelegramOnboardingProfile,
  authApi,
  clearAuthSession,
  clearSocialCaches,
  ensureAuthSession,
  getWebSocketUrl,
  hasAuthenticatedSession,
  isRetryableNetworkError,
  socialApi,
} from './utils/socialSync';
import { getTelegramInitData, initTelegramWebApp, installDynamicViewportVars } from './utils/telegram';
import { hydrateImageKitEndpoint, setActiveImageQualityTier } from './utils/imagekit';
import { resolvePublicUser } from './utils/profileResolver';
import {
  StoryAuthorGroup,
  groupStoriesByAuthor,
  pruneExpiredStoryCaches,
} from './utils/storyMedia';

import { ENMMOE_AVATARS } from './data/enmmoeAvatars';
import { getCanonicalWebtoonId } from './data/webtoonData';
import { toLegacyWebtoonItem } from './utils/webtoonCatalogApi';
import { useCachedCatalogSnapshot, useCatalogSeries } from './utils/useWebtoonCatalog';
import {
  getLoadedDevPreviewModalData,
  isDevPosterPreviewActive,
  isDevPreviewSeriesId,
} from './dev/devPosterPreview';
import { NavigationProvider, useNavigation, useBackLayer } from './navigation/NavigationContext';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { safeStorage } from './utils/storage';
import {
  addReadingSeconds,
  applyTextSizeToDocument,
  archiveLegacyReadingStreakSnapshot,
  getLocalDateKey,
  getReadingStreakStorageKey,
  isWithinQuietHours,
  loadMediaPrefs,
  loadNotificationPrefs,
  loadQuietPrefs,
  loadReadingStreakState,
  recordChapterCompletion,
  saveMediaPrefs,
  saveNotificationPrefs,
  saveQuietPrefs,
  saveReadingStreakState,
  setActiveReadingStreakUserId,
} from './utils/streaks';
import { playSubtleChime } from './utils/audio';
import {
  getAccountScopedCleanupKeys,
  getDefaultSubscribedWebtoons,
  isWebtoonLiked,
  isWebtoonSubscribed,
  loadPinnedAchievementIds,
  loadSavedPostIds,
  loadUserWebtoonPreferences,
  saveLikedEpisodes,
  saveLikedWebtoons,
  savePinnedAchievementIds,
  saveSavedPostIds,
  saveSubscribedWebtoons,
  setActiveWebtoonInteractionsUserId,
  toggleEpisodeLike,
  toggleWebtoonLike,
  toggleWebtoonSubscription,
} from './utils/webtoonInteractions';

const loadHomeFeedView = () =>
  import('./components/HomeFeedView').then((m) => ({ default: m.HomeFeedView }));
const loadMessagesHubView = () =>
  import('./components/MessagesHubView').then((m) => ({ default: m.MessagesHubView }));
const loadDiscoverView = () =>
  import('./components/DiscoverView').then((m) => ({ default: m.DiscoverView }));
const loadProfileView = () =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }));
const loadSettingsView = () =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }));
const loadAdminPublishingStudio = () =>
  import('./components/studio/AdminPublishingStudio').then((m) => ({
    default: m.AdminPublishingStudio,
  }));
const loadStoryViewerModal = () =>
  import('./components/StoryViewerModal').then((m) => ({ default: m.StoryViewerModal }));
const loadStoryCreatorModal = () =>
  import('./components/StoryCreatorModal').then((m) => ({ default: m.StoryCreatorModal }));
const loadCreateModal = () =>
  import('./components/CreateModal').then((m) => ({ default: m.CreateModal }));
const loadCommentDrawer = () =>
  import('./components/CommentDrawer').then((m) => ({ default: m.CommentDrawer }));
const loadNotificationsModal = () =>
  import('./components/NotificationsModal').then((m) => ({ default: m.NotificationsModal }));
const loadEditProfileModal = () =>
  import('./components/EditProfileModal').then((m) => ({ default: m.EditProfileModal }));
const loadReportModal = () =>
  import('./components/ReportModal').then((m) => ({ default: m.ReportModal }));
const loadAuthModal = () =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }));
const loadForwardModal = () =>
  import('./components/ForwardModal').then((m) => ({ default: m.ForwardModal }));
const loadWebtoonReaderModal = () =>
  import('./components/WebtoonReaderModal').then((m) => ({ default: m.WebtoonReaderModal }));
const loadGamePlaceholderModal = () =>
  import('./components/GamePlaceholderModal').then((m) => ({
    default: m.GamePlaceholderModal,
  }));

const prefetchedRouteKeys = new Set<string>();
function prefetchRouteModule(key: string, loader: () => Promise<unknown>): void {
  if (prefetchedRouteKeys.has(key)) return;
  prefetchedRouteKeys.add(key);
  loader().catch(() => {
    prefetchedRouteKeys.delete(key);
  });
}

function shouldAllowIdlePrefetch(): boolean {
  if (typeof navigator === 'undefined') return true;
  if (!navigator.onLine) return false;
  const conn = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (!conn) return true;
  if (conn.saveData) return false;
  if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g') {
    return false;
  }
  return true;
}

const MessagesRouteSkeleton: React.FC = () => (
  <div className="flex-1 min-h-0 w-full flex flex-col bg-white dark:bg-black pt-safe overflow-hidden" aria-busy="true">
    <div className="h-[48px] px-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
      <SkeletonBox className="h-6 w-28 rounded-lg" />
      <SkeletonBox className="h-8 w-8 rounded-full" />
    </div>
    <div className="px-4 py-2.5 shrink-0">
      <SkeletonBox className="h-9 w-full rounded-xl" />
    </div>
    <div className="flex-1 overflow-hidden">
      {Array.from({ length: 7 }).map((_, i) => (
        <ConversationRowSkeleton key={i} />
      ))}
    </div>
  </div>
);

const SettingsRouteSkeleton: React.FC = () => (
  <div className="min-h-full w-full bg-[#FFFFFF] dark:bg-[#000000] pt-safe" aria-busy="true">
    <div className="h-[48px] px-4 flex items-center justify-between bg-[#FFFFFF] dark:bg-[#000000]">
      <SkeletonBox className="h-5 w-14 rounded-md" />
      <SkeletonBox className="h-5 w-24 rounded-md" />
      <div className="w-14" />
    </div>
    <div className="max-w-2xl mx-auto px-4 py-5 space-y-5">
      <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#000000] p-3.5 space-y-3.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3">
            <SkeletonBox className="w-7 h-7 rounded-[7px] shrink-0" />
            <SkeletonBox className="h-4 flex-1 max-w-[180px] rounded-md" />
          </div>
        ))}
      </div>
      <div className="rounded-2xl bg-white dark:bg-[#1C1C1E] p-3.5 space-y-3.5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3">
            <SkeletonBox className="w-7 h-7 rounded-[7px] shrink-0" />
            <SkeletonBox className="h-4 flex-1 max-w-[160px] rounded-md" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

const ReaderRouteSkeleton: React.FC<{ isDark?: boolean }> = ({ isDark = false }) => (
  <div
    className={`fixed inset-0 z-50 flex flex-col pt-safe ${isDark ? 'bg-black' : 'bg-white'}`}
    aria-busy="true"
  >
    <div className="h-[48px] px-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
      <SkeletonBox className="h-5 w-14 rounded-md" />
      <SkeletonBox className="h-5 w-32 rounded-md" />
      <SkeletonBox className="h-7 w-7 rounded-full" />
    </div>
    <div className="flex-1 px-4 py-5 space-y-4 overflow-hidden max-w-2xl w-full mx-auto">
      <SkeletonBox className="aspect-[16/10] w-full rounded-2xl" />
      <SkeletonBox className="h-6 w-2/3 rounded-lg" />
      <SkeletonBox className="h-4 w-full rounded-md" />
      <SkeletonBox className="h-4 w-5/6 rounded-md" />
    </div>
  </div>
);

const HomeFeedView = lazyWithRetry(loadHomeFeedView);
const MessagesHubView = lazyWithRetry(loadMessagesHubView);
const DiscoverView = lazyWithRetry(loadDiscoverView);
const ProfileView = lazyWithRetry(loadProfileView);
const SettingsView = lazyWithRetry(loadSettingsView);
const AdminPublishingStudio = lazyWithRetry(loadAdminPublishingStudio);
const StoryViewerModal = lazyWithRetry(loadStoryViewerModal);
const StoryCreatorModal = lazyWithRetry(loadStoryCreatorModal);
const CreateModal = lazyWithRetry(loadCreateModal);
const CommentDrawer = lazyWithRetry(loadCommentDrawer);
const NotificationsModal = lazyWithRetry(loadNotificationsModal);
const EditProfileModal = lazyWithRetry(loadEditProfileModal);
const ReportModal = lazyWithRetry(loadReportModal);
const AuthModal = lazyWithRetry(loadAuthModal);
const ForwardModal = lazyWithRetry(loadForwardModal);
const WebtoonReaderModal = lazyWithRetry(loadWebtoonReaderModal);
const GamePlaceholderModal = lazyWithRetry(loadGamePlaceholderModal);

const USER_STORAGE_KEY = 'enmmoe_social_user_v1';
const LEGACY_USER_STORAGE_KEY = 'flirthubx_social_user_v3';
const LIGHT_MIGRATION_KEY = 'enmmoe_ios_light_default_v1';
const AVATAR_MIGRATION_KEY = 'enmmoe_avatar_v1';
const POSTS_STORAGE_KEY = 'enmmoe_social_posts_v1';
const LEGACY_POSTS_STORAGE_KEY = 'flirthubx_social_posts_v3';
const STORIES_STORAGE_KEY = 'enmmoe_social_stories_v1';
const LEGACY_STORIES_STORAGE_KEY = 'flirthubx_social_stories_v3';
const REELS_STORAGE_KEY = 'enmmoe_social_reels_v1';
const LEGACY_REELS_STORAGE_KEY = 'flirthubx_social_reels_v3';
const CONVS_STORAGE_KEY = 'enmmoe_social_convs_v1';
const LEGACY_CONVS_STORAGE_KEY = 'flirthubx_social_convs_v3';
const NOTIFS_STORAGE_KEY = 'enmmoe_social_notifs_v1';
const LEGACY_NOTIFS_STORAGE_KEY = 'flirthubx_social_notifs_v3';

function loadWithLegacy<T>(primaryKey: string, legacyKey: string, fallback: T): T {
  const existing = safeStorage.getJSON<T | null>(primaryKey, null);
  if (existing !== null) return existing;
  return safeStorage.getJSON<T>(legacyKey, fallback);
}

const GUEST_USER_SHELL: User = {
  id: '',
  name: '',
  username: '',
  gender: 'Non-binary',
  avatar: '',
  bio: '',
  isVerified: false,
  followersCount: 0,
  followingCount: 0,
  postsCount: 0,
  likesCount: 0,
  followingIds: [],
  followersIds: [],
  blockedUserIds: [],
  mutedUserIds: [],
  savedPostIds: [],
  isPrivate: false,
  allowCommentsFrom: 'everyone',
  allowMessagesFrom: 'everyone',
  allowMentionsFrom: 'everyone',
  showActivityStatus: true,
  readReceiptsEnabled: true,
  typingIndicatorsEnabled: true,
  closeFriendIds: [],
  hiddenStoryUserIds: [],
  mutedStoryAuthorIds: [],
  storyDefaultAudience: 'everyone',
  storyReplyPermission: 'everyone',
  saveStoriesToArchive: true,
  walletBalance: 0,
  hearts: 0,
  moneyPoints: 0,
  level: 1,
  xp: 0,
  maxXp: 100,
  kissPoints: 0,
  emotionPoints: 0,
  admire: 0,
  league: 'Bronze',
  rank: 0,
  referralCode: '',
  referralCount: 0,
  lastClaimTimestamp: 0,
  isChannelJoined: false,
  inventory: [],
  relationships: [],
  guests: [],
  preferredLanguage: 'en',
  theme: 'system',
};

function loadPreviewInitialUser(): User {
  const queryUserId =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('userId')?.trim() || ''
      : '';
  if (queryUserId) {
    setActiveReadingStreakUserId(queryUserId);
    if (queryUserId === CURRENT_USER.id) {
      return { ...CURRENT_USER, avatar: CURRENT_USER.avatar || ENMMOE_AVATARS[0].src, theme: 'light' };
    }
    const matchedCreator = INITIAL_CREATORS.find((c) => c.id === queryUserId);
    if (matchedCreator) {
      return { ...matchedCreator, theme: 'light' };
    }
    return {
      ...CURRENT_USER,
      id: queryUserId,
      name: queryUserId,
      username: queryUserId.replace(/^user-/, ''),
      theme: 'light',
    };
  }

  let loaded = loadWithLegacy<User>(USER_STORAGE_KEY, LEGACY_USER_STORAGE_KEY, CURRENT_USER);
  setActiveReadingStreakUserId(loaded.id);
  if (!loaded.theme) {
    loaded = { ...loaded, theme: 'system' };
  }
  if (!safeStorage.getItem(AVATAR_MIGRATION_KEY)) {
    safeStorage.setItem(AVATAR_MIGRATION_KEY, '1');
    const isLegacyUnsplash =
      !loaded.avatar || loaded.avatar.includes('images.unsplash.com/photo-1534528741775');
    if (isLegacyUnsplash) {
      loaded = { ...loaded, avatar: ENMMOE_AVATARS[0].src };
    }
  }
  const storedStreak =
    loaded.id === 'user-me'
      ? archiveLegacyReadingStreakSnapshot() || loadReadingStreakState('user-me')
      : loadReadingStreakState(loaded.id);
  const quietPrefs = loadQuietPrefs();
  const notifPrefs = loadNotificationPrefs();
  const mediaPrefs = loadMediaPrefs();
  return {
    ...loaded,
    readingStreak: loaded.readingStreak || storedStreak,
    storiesReadCount: Math.max(loaded.storiesReadCount ?? 0, storedStreak.totalEpisodesCompleted || 0),
    totalReadingSeconds: Math.max(loaded.totalReadingSeconds ?? 0, storedStreak.totalReadingSeconds || 0),
    quietHoursEnabled: loaded.quietHoursEnabled ?? quietPrefs.quietHoursEnabled,
    quietHoursStart: loaded.quietHoursStart ?? quietPrefs.quietHoursStart,
    quietHoursEnd: loaded.quietHoursEnd ?? quietPrefs.quietHoursEnd,
    readingStreakNotifs: loaded.readingStreakNotifs ?? quietPrefs.readingStreakNotifs,
    chatStreakNotifs: loaded.chatStreakNotifs ?? quietPrefs.chatStreakNotifs,
    soundEffectsEnabled: loaded.soundEffectsEnabled ?? quietPrefs.soundEffectsEnabled,
    hapticsEnabled: loaded.hapticsEnabled ?? quietPrefs.hapticsEnabled,
    reduceMotion: loaded.reduceMotion ?? quietPrefs.reduceMotion,
    reduceTransparency: loaded.reduceTransparency ?? quietPrefs.reduceTransparency,
    showStreakBadges: loaded.showStreakBadges ?? quietPrefs.showStreakBadges,
    textSize: loaded.textSize ?? quietPrefs.textSize ?? 'default',
    notificationPrefs: loaded.notificationPrefs ?? notifPrefs,
    mediaPrefs: loaded.mediaPrefs ?? mediaPrefs,
  };
}

interface LiveRouteSharedProps {
  subscribedWebtoons: Record<string, boolean>;
  likedWebtoons: Record<string, boolean>;
  likedEpisodes: Record<string, boolean>;
  creators: User[];
  currentUser: User;
  theme: 'light' | 'dark';
  onClose: () => void;
  onBack: () => void;
  onOpenBook: (bookId: string, ep?: number) => void;
  onSelectChapter: (chapterId: string, bookId: string, epNum?: number) => void;
  onOpenDiscover: () => void;
  onToggleSubscribe: (webtoonId: string) => void;
  onToggleLike: (webtoonId: string) => void;
  onToggleEpisodeLike: (episodeId: string) => void;
  onSelectTag: (tag: string) => void;
  onEpisodeCompleted: (webtoonId: string, episodeId: string) => void;
  onReadingTimeTick: (deltaSeconds: number) => void;
  onOpenUserProfile: (user: {
    id: string;
    name: string;
    username: string;
    avatar: string;
    isVerified?: boolean;
  }) => void;
}

const LiveBookRouteView: React.FC<
  LiveRouteSharedProps & {
    bookId: string;
    initialEpisodeNumber?: number;
  }
> = ({
  bookId,
  initialEpisodeNumber,
  subscribedWebtoons,
  likedWebtoons,
  likedEpisodes,
  creators,
  currentUser,
  theme,
  onClose,
  onBack,
  onSelectChapter,
  onOpenDiscover,
  onToggleSubscribe,
  onToggleLike,
  onToggleEpisodeLike,
  onSelectTag,
  onEpisodeCompleted,
  onReadingTimeTick,
  onOpenUserProfile,
}) => {
  const { t } = useLanguage();
  const { data: series, isLoading, error, retry } = useCatalogSeries(bookId, Boolean(bookId), true);
  const book = useMemo(() => (series ? toLegacyWebtoonItem(series) : null), [series]);
  const devPreviewModalData = useMemo(
    () =>
      book && isDevPosterPreviewActive() && isDevPreviewSeriesId(book.id)
        ? (getLoadedDevPreviewModalData(book.id) ?? undefined)
        : undefined,
    [book]
  );

  if (isLoading && !book) {
    return <ReaderRouteSkeleton isDark={theme === 'dark'} />;
  }

  if ((error && !book) || !book) {
    const isNotFound = !error || error.status === 404;
    return (
      <div className="fixed inset-0 z-50 bg-white dark:bg-black text-black dark:text-white flex flex-col pt-safe">
        <header className="h-12 px-4 flex items-center border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <BackButton onClick={onBack} />
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          {isNotFound ? (
            <EmptyState
              icon={<BookOpen className="w-7 h-7" />}
              title={t('series_not_found_title', 'Series not found')}
              description={t(
                'series_not_found_desc',
                'This series is not available right now'
              )}
              actionLabel={t('explore_catalog', 'Explore catalog')}
              onAction={onOpenDiscover}
            />
          ) : (
            <ErrorState
              title={t('series_load_error_title', 'Unable to load series')}
              description={t(
                'series_load_error_desc',
                'Check your connection and try again'
              )}
              onRetry={retry}
              retryLabel={t('retry', 'Retry')}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <ChunkErrorBoundary
      fallbackTitle={book.title}
      resetKey={book.id}
      onRetry={() => {
        prefetchedRouteKeys.delete('reader');
        WebtoonReaderModal.reset();
      }}
      onDismiss={onClose}
      className="fixed inset-0 z-50 bg-white dark:bg-black"
    >
      <Suspense fallback={<ReaderRouteSkeleton isDark={theme === 'dark'} />}>
        <WebtoonReaderModal
          key={`book-${book.id}`}
          webtoon={book}
          isOpen={true}
          initialTab="episodes"
          onClose={onClose}
          onBack={onBack}
          initialEpisodeNumber={initialEpisodeNumber}
          onSelectChapter={(chId, epNum) => onSelectChapter(chId, book.id, epNum)}
          isSubscribed={isWebtoonSubscribed(subscribedWebtoons, book.id, false)}
          isLiked={isWebtoonLiked(likedWebtoons, book.id)}
          likedEpisodes={likedEpisodes}
          onToggleSubscribe={onToggleSubscribe}
          onToggleLike={onToggleLike}
          onToggleEpisodeLike={onToggleEpisodeLike}
          onSelectTag={onSelectTag}
          onEpisodeCompleted={onEpisodeCompleted}
          onReadingTimeTick={onReadingTimeTick}
          creators={creators}
          currentUser={currentUser}
          onOpenUserProfile={onOpenUserProfile}
          theme={theme}
          previewData={devPreviewModalData}
        />
      </Suspense>
    </ChunkErrorBoundary>
  );
};

const LiveChapterRouteView: React.FC<
  LiveRouteSharedProps & {
    chapterId: string;
    bookId?: string;
    episodeNumber?: number;
  }
> = ({
  chapterId,
  bookId,
  episodeNumber,
  subscribedWebtoons,
  likedWebtoons,
  likedEpisodes,
  creators,
  currentUser,
  theme,
  onClose,
  onBack,
  onOpenBook,
  onSelectChapter,
  onOpenDiscover,
  onToggleSubscribe,
  onToggleLike,
  onToggleEpisodeLike,
  onSelectTag,
  onEpisodeCompleted,
  onReadingTimeTick,
  onOpenUserProfile,
}) => {
  const { t } = useLanguage();
  const hasBookId = Boolean(bookId && bookId.trim());
  const { data: series, isLoading, error, retry } = useCatalogSeries(bookId || '', hasBookId, true);
  const book = useMemo(() => (series ? toLegacyWebtoonItem(series) : null), [series]);
  const devPreviewModalData = useMemo(
    () =>
      book && isDevPosterPreviewActive() && isDevPreviewSeriesId(book.id)
        ? (getLoadedDevPreviewModalData(book.id) ?? undefined)
        : undefined,
    [book]
  );

  if (!hasBookId) {
    return (
      <div className="fixed inset-0 z-50 bg-white dark:bg-black text-black dark:text-white flex flex-col pt-safe">
        <header className="h-12 px-4 flex items-center border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <BackButton onClick={onBack} />
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          <EmptyState
            icon={<BookOpen className="w-7 h-7" />}
            title={t('chapter_link_incomplete', 'Unable to open chapter link')}
            description={t(
              'chapter_link_incomplete_desc',
              'Open this chapter from its series page so we can load the right panels'
            )}
            actionLabel={t('explore_catalog', 'Explore catalog')}
            onAction={onOpenDiscover}
          />
        </div>
      </div>
    );
  }

  if (isLoading && !book) {
    return <ReaderRouteSkeleton isDark={theme === 'dark'} />;
  }

  if ((error && !book) || !book) {
    const isNotFound = !error || error.status === 404;
    return (
      <div className="fixed inset-0 z-50 bg-white dark:bg-black text-black dark:text-white flex flex-col pt-safe">
        <header className="h-12 px-4 flex items-center border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <BackButton onClick={onBack} />
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          {isNotFound ? (
            <EmptyState
              icon={<BookOpen className="w-7 h-7" />}
              title={t('chapter_unavailable_title', 'Chapter unavailable')}
              description={t(
                'chapter_not_found_desc',
                'This chapter is not available right now'
              )}
              actionLabel={t('explore_catalog', 'Explore catalog')}
              onAction={onOpenDiscover}
            />
          ) : (
            <ErrorState
              title={t('panels_load_error_title', 'Unable to load chapter')}
              description={t(
                'panels_load_error_desc',
                'Check your connection and try loading these panels again'
              )}
              onRetry={retry}
              retryLabel={t('retry', 'Retry')}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <ChunkErrorBoundary
      fallbackTitle={book.title}
      resetKey={`${book.id}-${chapterId}`}
      onRetry={() => {
        prefetchedRouteKeys.delete('reader');
        WebtoonReaderModal.reset();
      }}
      onDismiss={onClose}
      className="fixed inset-0 z-50 bg-white dark:bg-black"
    >
      <Suspense fallback={<ReaderRouteSkeleton isDark={theme === 'dark'} />}>
        <WebtoonReaderModal
          key={`chapter-${book.id}-${chapterId}`}
          webtoon={book}
          isOpen={true}
          initialTab="reader"
          initialEpisodeId={chapterId}
          initialEpisodeNumber={episodeNumber}
          onClose={onClose}
          onBack={onBack}
          onBackToBook={() => onOpenBook(book.id)}
          onSelectChapter={(chId, epNum) => onSelectChapter(chId, book.id, epNum)}
          isSubscribed={isWebtoonSubscribed(subscribedWebtoons, book.id, false)}
          isLiked={isWebtoonLiked(likedWebtoons, book.id)}
          likedEpisodes={likedEpisodes}
          onToggleSubscribe={onToggleSubscribe}
          onToggleLike={onToggleLike}
          onToggleEpisodeLike={onToggleEpisodeLike}
          onSelectTag={onSelectTag}
          onEpisodeCompleted={onEpisodeCompleted}
          onReadingTimeTick={onReadingTimeTick}
          creators={creators}
          currentUser={currentUser}
          onOpenUserProfile={onOpenUserProfile}
          theme={theme}
          previewData={devPreviewModalData}
        />
      </Suspense>
    </ChunkErrorBoundary>
  );
};

function AppContent() {
  const { t, language, setLanguage, isRtl } = useLanguage();
  const { showToast } = useToast();
  const cachedCatalogSeries = useCachedCatalogSnapshot();
  const liveWebtoonItems = useMemo(
    () => cachedCatalogSeries.map((s) => toLegacyWebtoonItem(s)),
    [cachedCatalogSeries]
  );
  const {
    currentRoute,
    canGoBack,
    activeTab: navActiveTab,
    openHome,
    openDiscover,
    openPulse,
    openMessages,
    openProfile,
    openBook,
    openChapter,
    openSettings,
    openStudio,
    goBack,
    saveViewState,
    getViewState,
  } = useNavigation();

  // Online / Offline Connectivity State
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const authStatusRef = useRef<'checking' | 'authenticated' | 'unauthenticated' | 'error'>('checking');
  const hydrateFromServerRef = useRef<
    (targetUserId: string, expectedEpoch?: number) => Promise<void>
  >(async () => {});

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      showToast(t('back_online', 'Back online'), { type: 'success', durationMs: 2000 });
      if (authStatusRef.current === 'error') {
        setAuthErrorMessage(null);
        setAuthStatus('checking');
        setAuthRetryNonce((prev) => prev + 1);
      } else if (
        authStatusRef.current === 'authenticated' &&
        hasAuthenticatedSession() &&
        userRef.current.id
      ) {
        void hydrateFromServerRef.current(userRef.current.id, authEpochRef.current);
      }
    };
    const handleOffline = () => {
      setIsOffline(true);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [showToast, t]);

  // Webtoon Subscriptions (persisted independently per account, keyed by canonical series ID)
  const [subscribedWebtoons, setSubscribedWebtoons] = useState<Record<string, boolean>>(() =>
    getDefaultSubscribedWebtoons()
  );

  // Webtoon & Episode Likes (persisted independently per account, never coupled to subscriptions)
  const [likedWebtoons, setLikedWebtoons] = useState<Record<string, boolean>>({});
  const [likedEpisodes, setLikedEpisodes] = useState<Record<string, boolean>>({});
  const loadedWebtoonPrefsUserIdRef = useRef<string>('');

  const applyAccountWebtoonPreferences = useCallback((targetUserId: string) => {
    const cleanId = typeof targetUserId === 'string' ? targetUserId.trim() : '';
    setActiveWebtoonInteractionsUserId(cleanId || null);
    loadedWebtoonPrefsUserIdRef.current = cleanId;
    const prefs = loadUserWebtoonPreferences(cleanId);
    setSubscribedWebtoons(prefs.subscribedWebtoons);
    setLikedWebtoons(prefs.likedWebtoons);
    setLikedEpisodes(prefs.likedEpisodes);
  }, []);

  const resetAccountWebtoonPreferences = useCallback(() => {
    setActiveWebtoonInteractionsUserId(null);
    loadedWebtoonPrefsUserIdRef.current = '';
    setSubscribedWebtoons(getDefaultSubscribedWebtoons());
    setLikedWebtoons({});
    setLikedEpisodes({});
  }, []);

  const [discoverSearchTagTrigger, setDiscoverSearchTagTrigger] = useState<{
    query: string;
    nonce: number;
  } | null>(null);

  const handleToggleSubscribeWebtoon = useCallback((webtoonId: string) => {
    setSubscribedWebtoons((prev) => {
      const res = toggleWebtoonSubscription(prev, webtoonId);
      if (hasAuthenticatedSession()) {
        socialApi.toggleWebtoonSubscribe(webtoonId, Boolean(res.nextMap[webtoonId])).catch(() => {});
      }
      return res.nextMap;
    });
  }, []);

  const handleToggleLikeWebtoon = useCallback((webtoonId: string) => {
    setLikedWebtoons((prev) => {
      const res = toggleWebtoonLike(prev, webtoonId);
      if (hasAuthenticatedSession()) {
        socialApi.toggleWebtoonLike(webtoonId, Boolean(res.nextMap[webtoonId])).catch(() => {});
      }
      return res.nextMap;
    });
  }, []);

  const handleToggleEpisodeLike = useCallback((episodeId: string) => {
    setLikedEpisodes((prev) => toggleEpisodeLike(prev, episodeId).nextMap);
  }, []);

  const handleSelectSeriesTag = useCallback(
    (tag: string) => {
      setDiscoverSearchTagTrigger({ query: tag, nonce: Date.now() });
      openDiscover();
    },
    [openDiscover]
  );

  const [authStatus, setAuthStatus] = useState<
    'checking' | 'authenticated' | 'unauthenticated' | 'error'
  >('checking');
  authStatusRef.current = authStatus;
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);
  const [authRetryNonce, setAuthRetryNonce] = useState(0);
  const tRef = useRef(t);
  tRef.current = t;
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);
  const [telegramOnboarding, setTelegramOnboarding] =
    useState<TelegramOnboardingProfile | null>(null);
  const skipAutoTelegramRef = useRef(false);

  // User starts neutral until GET /api/auth/me (or explicit dev preview) validates a session.
  const [user, setUser] = useState<User>(() => ({ ...GUEST_USER_SHELL }));

  // Social Data States (never pre-seeded with demo data in production)
  const [posts, setPosts] = useState<SocialPost[]>(() =>
    IS_PRODUCTION_BUILD
      ? []
      : loadWithLegacy<SocialPost[]>(POSTS_STORAGE_KEY, LEGACY_POSTS_STORAGE_KEY, INITIAL_SOCIAL_POSTS)
  );
  const [stories, setStories] = useState<Story[]>(() =>
    IS_PRODUCTION_BUILD
      ? []
      : loadWithLegacy<Story[]>(STORIES_STORAGE_KEY, LEGACY_STORIES_STORAGE_KEY, INITIAL_STORIES)
  );
  const [reels, setReels] = useState<ShortVideo[]>(() =>
    IS_PRODUCTION_BUILD
      ? []
      : loadWithLegacy<ShortVideo[]>(REELS_STORAGE_KEY, LEGACY_REELS_STORAGE_KEY, INITIAL_REELS)
  );
  const [conversations, setConversations] = useState<SocialConversation[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    if (IS_PRODUCTION_BUILD) return [];
    const loaded = loadWithLegacy<NotificationItem[]>(
      NOTIFS_STORAGE_KEY,
      LEGACY_NOTIFS_STORAGE_KEY,
      INITIAL_NOTIFICATIONS
    );
    const list = Array.isArray(loaded) ? loaded : INITIAL_NOTIFICATIONS;
    const deduped = Array.from(new Map(list.map((n) => [n.id, n])).values());
    return deduped.map((n) =>
      n.text === 'started following you.' ||
      n.text === 'started following you' ||
      n.text === 'subscribed to you.'
        ? { ...n, text: 'subscribed to you' }
        : n
    );
  });

  const [isNotifsMuted, setIsNotifsMuted] = useState<boolean>(
    () => safeStorage.getItem('enmmoe_mute_notifs') === 'true'
  );

  useEffect(() => {
    const syncMuteFlag = () => {
      setIsNotifsMuted(safeStorage.getItem('enmmoe_mute_notifs') === 'true');
    };
    const syncReadingStreak = (ev: Event) => {
      const detail = (ev as CustomEvent<ReadingStreakState>).detail;
      if (!detail) return;
      setUser((prev) => {
        if (
          prev.readingStreak?.updatedAt === detail.updatedAt &&
          prev.storiesReadCount === detail.totalEpisodesCompleted &&
          prev.totalReadingSeconds === detail.totalReadingSeconds
        ) {
          return prev;
        }
        return {
          ...prev,
          readingStreak: detail,
          storiesReadCount: detail.totalEpisodesCompleted,
          totalReadingSeconds: detail.totalReadingSeconds,
        };
      });
    };
    window.addEventListener('enmmoe:notif-prefs-changed', syncMuteFlag);
    window.addEventListener('storage', syncMuteFlag);
    window.addEventListener('enmmoe:reading-streak-updated', syncReadingStreak);
    return () => {
      window.removeEventListener('enmmoe:notif-prefs-changed', syncMuteFlag);
      window.removeEventListener('storage', syncMuteFlag);
      window.removeEventListener('enmmoe:reading-streak-updated', syncReadingStreak);
    };
  }, []);

  // Keep user's preferredLanguage silently synced with LanguageProvider and persist for signed-in users
  const restoredPrefLangRef = useRef(false);
  useEffect(() => {
    if (!restoredPrefLangRef.current) {
      restoredPrefLangRef.current = true;
      const storedLang = safeStorage.getItem('enmmoe_language');
      if (!storedLang && user.preferredLanguage && user.preferredLanguage !== language) {
        setLanguage(user.preferredLanguage as any);
        return;
      }
    }
    setUser((prev) =>
      prev.preferredLanguage === language ? prev : { ...prev, preferredLanguage: language }
    );
  }, [language]);

  useEffect(() => {
    const handleLanguageChanged = (evt: Event) => {
      const nextLang = (evt as CustomEvent<{ language?: string }>).detail?.language;
      if (!nextLang) return;
      setUser((prev) =>
        prev.preferredLanguage === nextLang ? prev : { ...prev, preferredLanguage: nextLang }
      );
      if (hasAuthenticatedSession() && userRef.current?.id && hydratedUserIdRef.current === userRef.current.id) {
        socialApi
          .updatePrivacy(userRef.current.id, { preferredLanguage: nextLang })
          .catch(() => {
            // Non-fatal: localStorage retains preference until next sync
          });
      }
    };
    window.addEventListener('enmmoe:language-changed', handleLanguageChanged);
    return () => window.removeEventListener('enmmoe:language-changed', handleLanguageChanged);
  }, []);

  const [creators, setCreators] = useState<User[]>(() => (IS_PRODUCTION_BUILD ? [] : INITIAL_CREATORS));
  const [activeConversationId, setActiveConversationId] = useState<string>('');

  // Keep activeConversationId synchronized with route changes (fixes browser/in-app back from chat)
  useEffect(() => {
    if (currentRoute.type === 'messages') {
      setActiveConversationId(currentRoute.conversationId || '');
    }
  }, [currentRoute]);

  // Preserve scroll positions across tab switches (prevent display:none scroll reset)
  const homeScrollRef = React.useRef<HTMLDivElement>(null);
  const discoverScrollRef = React.useRef<HTMLDivElement>(null);
  const pulseScrollRef = React.useRef<HTMLDivElement>(null);
  const profileScrollRef = React.useRef<HTMLDivElement>(null);
  const tabScrollTopRef = React.useRef<{ home: number; discover: number; pulse: number; profile: number }>({
    home: 0,
    discover: 0,
    pulse: 0,
    profile: 0,
  });

  // Modals, Stories, Highlights & Real-Time State
  const [archiveStories, setArchiveStories] = useState<Story[]>([]);
  const [highlights, setHighlights] = useState<StoryHighlight[]>(() =>
    IS_PRODUCTION_BUILD ? [] : INITIAL_HIGHLIGHTS
  );
  const [activeStoryAuthorId, setActiveStoryAuthorId] = useState<string | null>(null);
  const [activeStoryInitialSlide, setActiveStoryInitialSlide] = useState<number>(0);
  const [activeHighlightPlayback, setActiveHighlightPlayback] = useState<{
    highlight: StoryHighlight;
    stories: Story[];
  } | null>(null);
  const [showStoryCreatorModal, setShowStoryCreatorModal] = useState(false);
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [reportingTargetId, setReportingTargetId] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup'>('login');
  const [authModalIdentifier, setAuthModalIdentifier] = useState('');
  const [showAccountSwitcher, setShowAccountSwitcher] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountEntry[]>(() => loadSavedAccounts());
  const [messageToForward, setMessageToForward] = useState<SocialMessage | null>(null);
  const [storyToShare, setStoryToShare] = useState<Story | null>(null);
  const [gameOpen, setGameOpen] = useState(false);
  const [mountedLazy, setMountedLazy] = useState({
    messages: false,
    discover: false,
    pulse: false,
    profile: false,
    storyCreator: false,
    create: false,
    notifications: false,
    editProfile: false,
    report: false,
  });

  // Android / browser hardware back integration for global overlays & modals
  useBackLayer(
    activeStoryAuthorId !== null || activeHighlightPlayback !== null,
    () => {
      setActiveStoryAuthorId(null);
      setActiveHighlightPlayback(null);
    },
    'global-story-viewer'
  );
  useBackLayer(showStoryCreatorModal, () => setShowStoryCreatorModal(false), 'global-story-creator');
  useBackLayer(showCreateModal, () => setShowCreateModal(false), 'global-create-modal');
  useBackLayer(Boolean(activeCommentPostId), () => setActiveCommentPostId(null), 'global-comments');
  useBackLayer(showNotificationsModal, () => setShowNotificationsModal(false), 'global-notifications');
  useBackLayer(showEditProfileModal, () => setShowEditProfileModal(false), 'global-edit-profile');
  useBackLayer(Boolean(reportingTargetId), () => setReportingTargetId(null), 'global-report');
  useBackLayer(
    showAccountSwitcher,
    () => setShowAccountSwitcher(false),
    'global-account-switcher'
  );
  useBackLayer(
    showAuthModal && authStatus === 'authenticated',
    () => setShowAuthModal(false),
    'global-auth'
  );
  useBackLayer(gameOpen, () => setGameOpen(false), 'global-game-modal');
  useBackLayer(
    Boolean(messageToForward || storyToShare),
    () => {
      setMessageToForward(null);
      setStoryToShare(null);
    },
    'global-forward'
  );

  const wsRef = useRef<WebSocket | null>(null);
  const activeConvIdRef = useRef<string>('');
  const inFlightReadConvRef = useRef<Set<string>>(new Set());
  const userRef = useRef<User>(user);
  const hydratedUserIdRef = useRef<string | null>(null);
  const authGenerationRef = useRef<number>(0);
  const authEpochRef = useRef<number>(0);
  const [authEpoch, setAuthEpoch] = useState<number>(0);
  const [hydratedAuthKey, setHydratedAuthKey] = useState<string>('');
  const conversationsRef = useRef<SocialConversation[]>(conversations);
  const conversationsOwnerRef = useRef<string>(user.id);
  const typingClearTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const closeActiveWebSocket = useCallback(() => {
    Object.values(typingClearTimersRef.current).forEach(clearTimeout);
    typingClearTimersRef.current = {};
    const currentWs = wsRef.current;
    wsRef.current = null;
    if (currentWs) {
      try {
        currentWs.onopen = null;
        currentWs.onmessage = null;
        currentWs.onclose = null;
        currentWs.onerror = null;
        currentWs.close(1000, 'Auth state changed');
      } catch {}
    }
  }, []);

  const clearAccountRuntimeState = useCallback((options?: { wipeCreators?: boolean; wipeFeed?: boolean }) => {
    clearSocialCaches();
    conversationsOwnerRef.current = '';
    setMountedLazy({
      messages: false,
      discover: false,
      pulse: false,
      profile: false,
      storyCreator: false,
      create: false,
      notifications: false,
      editProfile: false,
      report: false,
    });
    setConversations([]);
    setStories([]);
    setArchiveStories([]);
    setHighlights([]);
    setNotifications([]);
    setActiveConversationId('');
    setActiveStoryAuthorId(null);
    setActiveHighlightPlayback(null);
    setActiveCommentPostId(null);
    setReportingTargetId(null);
    setMessageToForward(null);
    setStoryToShare(null);
    if (options?.wipeFeed ?? IS_PRODUCTION_BUILD) {
      setPosts([]);
      setReels([]);
    }
    if (options?.wipeCreators ?? IS_PRODUCTION_BUILD) {
      setCreators([]);
    } else {
      setCreators((prev) => prev.map((c) => ({ ...c, isOnline: false })));
    }
  }, []);

  const prefetchNavTab = useCallback((tab: NavDestination) => {
    if (tab === 'messages') {
      prefetchRouteModule('messages', loadMessagesHubView);
    } else if (tab === 'profile') {
      prefetchRouteModule('profile', loadProfileView);
      prefetchRouteModule('settings', loadSettingsView);
    } else if (tab === 'pulse') {
      prefetchRouteModule('pulse', loadHomeFeedView);
    } else if (tab === 'discover') {
      prefetchRouteModule('game', loadGamePlaceholderModal);
      prefetchRouteModule('discover', loadDiscoverView);
    }
  }, []);

  useEffect(() => {
    const expectedHydratedKey = user.id ? `${user.id}:${authEpoch}` : '';
    if (
      authStatus !== 'authenticated' ||
      !expectedHydratedKey ||
      hydratedAuthKey !== expectedHydratedKey ||
      !shouldAllowIdlePrefetch()
    ) {
      return;
    }

    let cancelled = false;
    let idleId: number | null = null;
    let fallbackTimer: number | null = null;

    const runCoreIdlePrefetch = () => {
      if (cancelled || !shouldAllowIdlePrefetch()) return;
      prefetchRouteModule('messages', loadMessagesHubView);
      prefetchRouteModule('profile', loadProfileView);
      prefetchRouteModule('pulse', loadHomeFeedView);
    };

    const ric = (window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    }).requestIdleCallback;

    if (typeof ric === 'function') {
      idleId = ric(runCoreIdlePrefetch, { timeout: 1500 });
    } else {
      fallbackTimer = window.setTimeout(runCoreIdlePrefetch, 600);
    }

    return () => {
      cancelled = true;
      const cic = (window as Window & {
        cancelIdleCallback?: (id: number) => void;
      }).cancelIdleCallback;
      if (idleId !== null && typeof cic === 'function') {
        cic(idleId);
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
    };
  }, [authStatus, authEpoch, hydratedAuthKey, user.id]);

  useEffect(() => {
    authEpochRef.current = authEpoch;
  }, [authEpoch]);

  useEffect(() => {
    activeConvIdRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    userRef.current = user;
    if (user.id) {
      setActiveReadingStreakUserId(user.id);
    }
  }, [user]);

  const hydrateFromServer = useCallback(async (targetUserId: string, expectedEpoch?: number) => {
    const reqGen = authGenerationRef.current;
    const reqEpoch = expectedEpoch ?? authEpochRef.current;
    try {
      const data = await socialApi.bootstrap(targetUserId);
      if (!data.success) return;
      if (reqGen !== authGenerationRef.current || userRef.current.id !== targetUserId) return;

      hydratedUserIdRef.current = targetUserId;
      const serverUser = data.user;
      const onlineSet = new Set(data.onlineUserIds || []);
      const currentAvatar =
        serverUser?.avatar && serverUser.avatar.trim()
          ? serverUser.avatar
          : userRef.current.avatar;

      setCreators((prev) =>
        prev.map((c) => ({
          ...c,
          isOnline: onlineSet.has(c.id),
        }))
      );

      if (Array.isArray(data.conversations)) {
        conversationsOwnerRef.current = targetUserId;
        setConversations(
          data.conversations.map((conv) => ({
            ...conv,
            messages: (conv.messages || []).map((m) =>
              m.senderId === targetUserId && !m.senderAvatar && currentAvatar
                ? { ...m, senderAvatar: currentAvatar }
                : m
            ),
          }))
        );
      }

      if (Array.isArray(data.stories)) {
        setStories(
          data.stories.map((st) =>
            st.authorId === targetUserId && !st.authorAvatar && currentAvatar
              ? { ...st, authorAvatar: currentAvatar }
              : st
          )
        );
      }

      if (Array.isArray(data.archiveStories)) {
        setArchiveStories(
          data.archiveStories.map((st) =>
            st.authorId === targetUserId && !st.authorAvatar && currentAvatar
              ? { ...st, authorAvatar: currentAvatar }
              : st
          )
        );
      }

      if (Array.isArray(data.highlights)) {
        setHighlights(data.highlights);
      }

      // Stage 5 non-blocking hydration (gracefully skips if migration 006 is not yet applied on PG)
      socialApi
        .getNotifications()
        .then((notifRes) => {
          if (reqGen !== authGenerationRef.current || userRef.current.id !== targetUserId) return;
          if (notifRes?.success && Array.isArray(notifRes.notifications)) {
            setNotifications(
              notifRes.notifications.map((n: any) => ({
                id: String(n.id),
                userId: targetUserId,
                type: (n.type || 'system') as NotificationItem['type'],
                actorId: n.actorId || 'system',
                actorName: n.actorName || 'enmmoe',
                actorUsername: n.actorUsername || 'enmmoe',
                actorAvatar: n.actorAvatar || '',
                text: n.body || n.title || '',
                targetId: n.targetId,
                createdAt: n.createdAt || Date.now(),
                isRead: Boolean(n.isRead),
              }))
            );
          }
        })
        .catch(() => {});
      socialApi
        .getWebtoonState()
        .then((wtRes) => {
          if (reqGen !== authGenerationRef.current || userRef.current.id !== targetUserId) return;
          if (wtRes?.success) {
            if (Array.isArray(wtRes.subscribedIds) && wtRes.subscribedIds.length > 0) {
              setSubscribedWebtoons((prev) => {
                const next = { ...prev };
                for (const id of wtRes.subscribedIds) next[id] = true;
                return next;
              });
            }
            if (Array.isArray(wtRes.likedSeriesIds) && wtRes.likedSeriesIds.length > 0) {
              setLikedWebtoons((prev) => {
                const next = { ...prev };
                for (const id of wtRes.likedSeriesIds) next[id] = true;
                return next;
              });
            }
          }
        })
        .catch(() => {});
      socialApi.getAchievements().catch(() => {});

      if (data.readingStreak || data.privacy || serverUser) {
        const localStreak = loadReadingStreakState(targetUserId);
        const srvStreak = data.readingStreak;
        const mergedStreak = srvStreak
          ? {
              currentStreak:
                (srvStreak.lastCompletedDate || '') >= (localStreak.lastCompletedDate || '')
                  ? Math.max(srvStreak.currentStreak || 0, localStreak.currentStreak || 0)
                  : localStreak.currentStreak || 0,
              longestStreak: Math.max(srvStreak.longestStreak || 0, localStreak.longestStreak || 0),
              lastCompletedDate:
                (srvStreak.lastCompletedDate || '') >= (localStreak.lastCompletedDate || '')
                  ? srvStreak.lastCompletedDate
                  : localStreak.lastCompletedDate,
              dailyCompletedKeys: {
                ...(srvStreak.dailyCompletedKeys || {}),
                ...(localStreak.dailyCompletedKeys || {}),
              },
              totalEpisodesCompleted: Math.max(
                srvStreak.totalEpisodesCompleted || 0,
                localStreak.totalEpisodesCompleted || 0
              ),
              totalReadingSeconds: Math.max(
                srvStreak.totalReadingSeconds || 0,
                localStreak.totalReadingSeconds || 0
              ),
              updatedAt: Math.max(srvStreak.updatedAt || 0, localStreak.updatedAt || 0),
            }
          : localStreak;

        saveReadingStreakState(mergedStreak, targetUserId);
        const srvPriv = data.privacy;
        setUser((prev) => {
          if (prev.id !== targetUserId) return prev;
          const nextFollowing = Array.isArray(srvPriv?.followingIds)
            ? srvPriv.followingIds
            : prev.followingIds || [];
          return {
            ...prev,
            ...(serverUser
              ? {
                  name: serverUser.name || prev.name,
                  username: serverUser.username || prev.username,
                  email: serverUser.email !== undefined ? serverUser.email : prev.email,
                  isEmailVerified:
                    typeof serverUser.isEmailVerified === 'boolean'
                      ? serverUser.isEmailVerified
                      : prev.isEmailVerified,
                  avatar:
                    serverUser.avatar !== undefined && serverUser.avatar !== ''
                      ? serverUser.avatar
                      : targetUserId === 'user-me'
                      ? prev.avatar
                      : '',
                  bio: typeof serverUser.bio === 'string' ? serverUser.bio : prev.bio,
                  isVerified:
                    typeof serverUser.isVerified === 'boolean'
                      ? serverUser.isVerified
                      : prev.isVerified,
                  isPremium:
                    typeof serverUser.isPremium === 'boolean'
                      ? serverUser.isPremium
                      : prev.isPremium,
                }
              : {}),
            readingStreak: mergedStreak,
            storiesReadCount: mergedStreak.totalEpisodesCompleted,
            totalReadingSeconds: mergedStreak.totalReadingSeconds,
            ...(srvPriv
              ? {
                  showActivityStatus:
                    typeof srvPriv.showActivityStatus === 'boolean'
                      ? srvPriv.showActivityStatus
                      : prev.showActivityStatus,
                  readReceiptsEnabled:
                    typeof srvPriv.readReceiptsEnabled === 'boolean'
                      ? srvPriv.readReceiptsEnabled
                      : prev.readReceiptsEnabled,
                  typingIndicatorsEnabled:
                    typeof srvPriv.typingIndicatorsEnabled === 'boolean'
                      ? srvPriv.typingIndicatorsEnabled
                      : prev.typingIndicatorsEnabled,
                  allowMessagesFrom: srvPriv.allowMessagesFrom ?? prev.allowMessagesFrom,
                  storyDefaultAudience: srvPriv.storyDefaultAudience ?? prev.storyDefaultAudience,
                  storyReplyPermission: srvPriv.storyReplyPermission ?? prev.storyReplyPermission,
                  saveStoriesToArchive:
                    typeof srvPriv.saveStoriesToArchive === 'boolean'
                      ? srvPriv.saveStoriesToArchive
                      : prev.saveStoriesToArchive,
                  followingIds: nextFollowing,
                  followingCount: Array.isArray(srvPriv.followingIds)
                    ? nextFollowing.length
                    : prev.followingCount,
                  blockedUserIds: Array.isArray(srvPriv.blockedUserIds)
                    ? srvPriv.blockedUserIds
                    : prev.blockedUserIds,
                  mutedUserIds: Array.isArray(srvPriv.mutedUserIds)
                    ? srvPriv.mutedUserIds
                    : prev.mutedUserIds,
                  closeFriendIds: Array.isArray(srvPriv.closeFriendIds)
                    ? srvPriv.closeFriendIds
                    : prev.closeFriendIds,
                  hiddenStoryUserIds: Array.isArray(srvPriv.hiddenStoryUserIds)
                    ? srvPriv.hiddenStoryUserIds
                    : prev.hiddenStoryUserIds,
                  mutedStoryAuthorIds: Array.isArray(srvPriv.mutedStoryAuthorIds)
                    ? srvPriv.mutedStoryAuthorIds
                    : prev.mutedStoryAuthorIds,
                  quietHoursEnabled: srvPriv.quietHoursEnabled ?? prev.quietHoursEnabled,
                  quietHoursStart: srvPriv.quietHoursStart ?? prev.quietHoursStart,
                  quietHoursEnd: srvPriv.quietHoursEnd ?? prev.quietHoursEnd,
                  readingStreakNotifs: srvPriv.readingStreakNotifs ?? prev.readingStreakNotifs,
                  chatStreakNotifs: srvPriv.chatStreakNotifs ?? prev.chatStreakNotifs,
                  soundEffectsEnabled: srvPriv.soundEffectsEnabled ?? prev.soundEffectsEnabled,
                  hapticsEnabled: srvPriv.hapticsEnabled ?? prev.hapticsEnabled,
                  reduceMotion: srvPriv.reduceMotion ?? prev.reduceMotion,
                  reduceTransparency: srvPriv.reduceTransparency ?? prev.reduceTransparency,
                  showStreakBadges: srvPriv.showStreakBadges ?? prev.showStreakBadges,
                  profileViewsEnabled:
                    typeof srvPriv.profileViewsEnabled === 'boolean'
                      ? srvPriv.profileViewsEnabled
                      : prev.profileViewsEnabled,
                  preferredLanguage: srvPriv.preferredLanguage ?? prev.preferredLanguage,
                  textSize: (srvPriv as any).textSize ?? prev.textSize,
                  notificationPrefs: (srvPriv as any).notificationPrefs ?? prev.notificationPrefs,
                  mediaPrefs: (srvPriv as any).mediaPrefs ?? prev.mediaPrefs,
                }
              : {}),
          };
        });
        const srvLang = data.privacy?.preferredLanguage;
        if (srvLang && !safeStorage.getItem('enmmoe_language')) {
          setLanguage(srvLang as any);
        }
      }
      if (reqGen === authGenerationRef.current && userRef.current.id === targetUserId) {
        setHydratedAuthKey(`${targetUserId}:${reqEpoch}`);
      }
    } catch {
      // Offline or cold start: keep cached storage state seamlessly
    }
  }, []);
  hydrateFromServerRef.current = hydrateFromServer;

  // Initialize Telegram Mini App WebView, dynamic viewport vars, and non-blocking ImageKit public CDN endpoint once on startup
  useEffect(() => {
    try {
      initTelegramWebApp();
    } catch {}
    const cleanupViewport = installDynamicViewportVars();
    void hydrateImageKitEndpoint();
    return () => {
      cleanupViewport();
    };
  }, []);

  // Startup session validation via HttpOnly cookie (GET /api/auth/me) + production auth gate
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await authApi.me();
        if (cancelled) return;
        if (res?.success && res.user?.id) {
          const authUser = res.user;
          setActiveReadingStreakUserId(authUser.id);
          applyAccountWebtoonPreferences(authUser.id);
          const scopedStreak = loadReadingStreakState(authUser.id);
          const quietPrefs = loadQuietPrefs();
          const convKey =
            authUser.id === 'user-me' ? CONVS_STORAGE_KEY : `${CONVS_STORAGE_KEY}:${authUser.id}`;
          const cachedConvs =
            IS_PRODUCTION_BUILD || authUser.id !== 'user-me'
              ? []
              : safeStorage.getJSON<SocialConversation[]>(convKey, []);
          conversationsOwnerRef.current = authUser.id;
          setConversations(Array.isArray(cachedConvs) ? cachedConvs : []);
          hydratedUserIdRef.current = null;
          setUser({
            ...GUEST_USER_SHELL,
            id: authUser.id,
            name: authUser.name || authUser.username,
            username: authUser.username,
            email: authUser.email,
            isEmailVerified: Boolean(authUser.isEmailVerified),
            avatar: authUser.avatar || (authUser.id === 'user-me' ? ENMMOE_AVATARS[0].src : ''),
            bio: authUser.bio || '',
            isVerified: Boolean(authUser.isVerified),
            isPremium: Boolean(authUser.isPremium),
            readingStreak: scopedStreak,
            storiesReadCount: scopedStreak.totalEpisodesCompleted,
            totalReadingSeconds: scopedStreak.totalReadingSeconds,
            savedPostIds: loadSavedPostIds(authUser.id),
            showcasedAchievementIds: loadPinnedAchievementIds(authUser.id),
            quietHoursEnabled: quietPrefs.quietHoursEnabled,
            quietHoursStart: quietPrefs.quietHoursStart,
            quietHoursEnd: quietPrefs.quietHoursEnd,
            readingStreakNotifs: quietPrefs.readingStreakNotifs,
            chatStreakNotifs: quietPrefs.chatStreakNotifs,
            soundEffectsEnabled: quietPrefs.soundEffectsEnabled,
            hapticsEnabled: quietPrefs.hapticsEnabled,
            reduceMotion: quietPrefs.reduceMotion,
            reduceTransparency: quietPrefs.reduceTransparency,
            showStreakBadges: quietPrefs.showStreakBadges,
            textSize: quietPrefs.textSize ?? 'default',
            notificationPrefs: loadNotificationPrefs(),
            mediaPrefs: loadMediaPrefs(),
          });
          setAuthErrorMessage(null);
          setSessionExpiredNotice(null);
          setShowAuthModal(false);
          setAuthStatus('authenticated');
          setAuthEpoch((prev) => prev + 1);
          return;
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.reason === 'aborted') {
          return;
        }
        if (isRetryableNetworkError(err)) {
          setAuthErrorMessage(
            err instanceof ApiError && err.reason === 'timeout'
              ? tRef.current(
                  'auth_server_waking',
                  'The server is taking longer than expected to respond. It may still be waking up.'
                )
              : tRef.current(
                  'auth_connection_error',
                  'Could not verify your session due to a connection issue. Please try again.'
                )
          );
          setAuthStatus('error');
          return;
        }
        // Confirmed 401 or non-retryable auth error: fall through to Telegram/preview/unauthenticated gate
      }

      if (cancelled) return;

      const telegramInitData = !skipAutoTelegramRef.current ? getTelegramInitData() : '';
      if (telegramInitData) {
        try {
          const tgRes = await authApi.telegram({ initData: telegramInitData });
          if (cancelled) return;
          if (tgRes.success === true) {
            if (!tgRes.user?.id) return;
            const authUser = tgRes.user;
            setActiveReadingStreakUserId(authUser.id);
            applyAccountWebtoonPreferences(authUser.id);
            const scopedStreak = loadReadingStreakState(authUser.id);
            const quietPrefs = loadQuietPrefs();
            const convKey =
              authUser.id === 'user-me' ? CONVS_STORAGE_KEY : `${CONVS_STORAGE_KEY}:${authUser.id}`;
            const cachedConvs =
              IS_PRODUCTION_BUILD || authUser.id !== 'user-me'
                ? []
                : safeStorage.getJSON<SocialConversation[]>(convKey, []);
            conversationsOwnerRef.current = authUser.id;
            setConversations(Array.isArray(cachedConvs) ? cachedConvs : []);
            hydratedUserIdRef.current = null;
            setUser({
              ...GUEST_USER_SHELL,
              id: authUser.id,
              name: authUser.name || authUser.username,
              username: authUser.username,
              email: authUser.email,
              isEmailVerified: Boolean(authUser.isEmailVerified),
              avatar: authUser.avatar || '',
              bio: authUser.bio || '',
              isVerified: Boolean(authUser.isVerified),
              isPremium: Boolean(authUser.isPremium),
              readingStreak: scopedStreak,
              storiesReadCount: scopedStreak.totalEpisodesCompleted,
              totalReadingSeconds: scopedStreak.totalReadingSeconds,
              savedPostIds: loadSavedPostIds(authUser.id),
              showcasedAchievementIds: loadPinnedAchievementIds(authUser.id),
              quietHoursEnabled: quietPrefs.quietHoursEnabled,
              quietHoursStart: quietPrefs.quietHoursStart,
              quietHoursEnd: quietPrefs.quietHoursEnd,
              readingStreakNotifs: quietPrefs.readingStreakNotifs,
              chatStreakNotifs: quietPrefs.chatStreakNotifs,
              soundEffectsEnabled: quietPrefs.soundEffectsEnabled,
              hapticsEnabled: quietPrefs.hapticsEnabled,
              reduceMotion: quietPrefs.reduceMotion,
              reduceTransparency: quietPrefs.reduceTransparency,
              showStreakBadges: quietPrefs.showStreakBadges,
              textSize: quietPrefs.textSize ?? 'default',
              notificationPrefs: loadNotificationPrefs(),
              mediaPrefs: loadMediaPrefs(),
            });
            setTelegramOnboarding(null);
            setSessionExpiredNotice(null);
            setShowAuthModal(false);
            setAuthStatus('authenticated');
            setAuthEpoch((prev) => prev + 1);
            return;
          } else if (tgRes.requiresRegistration) {
            setTelegramOnboarding(tgRes.telegramProfile);
          }
        } catch {
          // Invalid or expired Telegram initData: fall through cleanly to auth gate
        }
      }

      if (cancelled) return;

      if (!IS_PRODUCTION_BUILD && !telegramInitData) {
        const previewUser = loadPreviewInitialUser();
        const previewUid = await ensureAuthSession(previewUser.id);
        if (cancelled) return;
        if (previewUid) {
          hydratedUserIdRef.current = null;
          applyAccountWebtoonPreferences(previewUser.id);
          conversationsOwnerRef.current = previewUser.id;
          const convKey =
            previewUser.id === 'user-me' ? CONVS_STORAGE_KEY : `${CONVS_STORAGE_KEY}:${previewUser.id}`;
          const loadedConvs =
            previewUser.id === 'user-me'
              ? loadWithLegacy<SocialConversation[]>(
                  convKey,
                  LEGACY_CONVS_STORAGE_KEY,
                  INITIAL_SOCIAL_CONVERSATIONS
                )
              : safeStorage.getJSON<SocialConversation[]>(convKey, []);
          setConversations(
            Array.isArray(loadedConvs)
              ? loadedConvs.map((c) => ({
                  ...c,
                  messages: Array.isArray(c.messages) ? c.messages : [],
                  participants: Array.isArray(c.participants) ? c.participants : [],
                }))
              : []
          );
          setUser(previewUser);
          setSessionExpiredNotice(null);
          setShowAuthModal(false);
          setAuthStatus('authenticated');
          setAuthEpoch((prev) => prev + 1);
          return;
        }
      }

      clearAuthSession();
      resetAccountWebtoonPreferences();
      hydratedUserIdRef.current = null;
      [
        USER_STORAGE_KEY,
        LEGACY_USER_STORAGE_KEY,
        POSTS_STORAGE_KEY,
        LEGACY_POSTS_STORAGE_KEY,
        STORIES_STORAGE_KEY,
        LEGACY_STORIES_STORAGE_KEY,
        REELS_STORAGE_KEY,
        LEGACY_REELS_STORAGE_KEY,
        CONVS_STORAGE_KEY,
        LEGACY_CONVS_STORAGE_KEY,
        NOTIFS_STORAGE_KEY,
        LEGACY_NOTIFS_STORAGE_KEY,
      ].forEach((k) => safeStorage.removeItem(k));
      conversationsOwnerRef.current = '';
      setConversations([]);
      setStories([]);
      setArchiveStories([]);
      setHighlights([]);
      setPosts([]);
      setReels([]);
      setNotifications([]);
      setCreators([]);
      setUser({ ...GUEST_USER_SHELL });
      setAuthStatus('unauthenticated');
      setShowAuthModal(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [authRetryNonce]);

  // Handle unexpected 401 session expiration/revocation across API requests
  useEffect(() => {
    const handleSessionExpired = () => {
      skipAutoTelegramRef.current = true;
      authGenerationRef.current += 1;
      setTelegramOnboarding(null);
      clearAuthSession();
      resetAccountWebtoonPreferences();
      hydratedUserIdRef.current = null;
      setHydratedAuthKey('');
      closeActiveWebSocket();
      clearAccountRuntimeState({ wipeCreators: true, wipeFeed: true });
      setUser({ ...GUEST_USER_SHELL });
      setSessionExpiredNotice('Your session expired or was signed out. Please sign in again.');
      setAuthStatus('unauthenticated');
      setShowAuthModal(true);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
  }, [closeActiveWebSocket, clearAccountRuntimeState]);

  // Bootstrap social & real-time state on authenticated user change (strictly read-first)
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user.id || !hasAuthenticatedSession()) return;
    pruneExpiredStoryCaches(stories.map((s) => s.id));
    hydratedUserIdRef.current = null;
    setHydratedAuthKey('');
    setActiveReadingStreakUserId(user.id);
    const activeEpoch = authEpoch;
    let cancelled = false;

    (async () => {
      if (cancelled) return;
      await hydrateFromServer(user.id, activeEpoch);
    })();

    return () => {
      cancelled = true;
    };
  }, [authStatus, user.id, authEpoch, hydrateFromServer]);

  // Persistent WebSocket Connection (opens strictly after successful auth AND profile hydration)
  useEffect(() => {
    const expectedHydratedKey = `${user.id}:${authEpoch}`;
    if (
      typeof window === 'undefined' ||
      authStatus !== 'authenticated' ||
      !user.id ||
      !hasAuthenticatedSession() ||
      hydratedAuthKey !== expectedHydratedKey
    ) {
      return;
    }
    const wsGen = authGenerationRef.current;
    const wsUserId = user.id;
    let unmounted = false;
    let authInvalidated = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const sendIdentify = async (ws: WebSocket) => {
      if (unmounted || wsGen !== authGenerationRef.current || wsRef.current !== ws) return;
      if (ws.readyState !== WebSocket.OPEN) return;
      const u = userRef.current;
      if (!u.id || u.id !== wsUserId || !hasAuthenticatedSession()) return;
      const payload: Record<string, unknown> = {
        type: 'social:auth',
      };
      if (hydratedUserIdRef.current === u.id) {
        payload.showActivityStatus = u.showActivityStatus !== false;
        payload.readReceiptsEnabled = u.readReceiptsEnabled !== false;
        payload.typingIndicatorsEnabled = u.typingIndicatorsEnabled !== false;
      }
      ws.send(JSON.stringify(payload));
    };

    const connect = async () => {
      if (unmounted || authInvalidated || wsGen !== authGenerationRef.current) return;
      if (!hasAuthenticatedSession() || userRef.current.id !== wsUserId) return;
      closeActiveWebSocket();
      const ws = new WebSocket(getWebSocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        void sendIdentify(ws);
      };

      ws.onmessage = (event) => {
        if (
          unmounted ||
          wsGen !== authGenerationRef.current ||
          wsRef.current !== ws ||
          userRef.current.id !== wsUserId
        ) {
          return;
        }
        try {
          const data = JSON.parse(String(event.data || '{}'));
          const me = userRef.current;

          if (
            data.type === 'auth:revoked' ||
            (data.type === 'auth:error' &&
              (data.code === 'session_revoked' || data.code === 'session_invalid'))
          ) {
            authInvalidated = true;
            if (wsGen === authGenerationRef.current) {
              window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
            }
            return;
          }

          if (data.type === 'dm:presence' && Array.isArray(data.onlineUserIds)) {
            const onlineSet = new Set<string>(data.onlineUserIds);
            const blocked = new Set<string>(me.blockedUserIds || []);
            setCreators((prev) =>
              prev.map((c) => ({
                ...c,
                isOnline: !blocked.has(c.id) && onlineSet.has(c.id),
              }))
            );
            setConversations((prev) =>
              prev.map((c) => ({
                ...c,
                participants: (c.participants || []).map((p) => ({
                  ...p,
                  isOnline: !blocked.has(p.id) && onlineSet.has(p.id),
                })),
              }))
            );
            return;
          }

          if (data.type === 'dm:typing' && data.conversationId) {
            if (data.userId === me.id) return;
            if ((me.blockedUserIds || []).includes(data.userId)) return;
            const convId = String(data.conversationId);
            if (typingClearTimersRef.current[convId]) {
              clearTimeout(typingClearTimersRef.current[convId]);
            }
            setConversations((prev) =>
              prev.map((c) =>
                c.id === convId
                  ? {
                      ...c,
                      isTyping: Boolean(data.isTyping),
                      typingUserId: data.isTyping ? data.userId : undefined,
                      typingUserName: data.isTyping ? data.userName : undefined,
                    }
                  : c
              )
            );
            if (data.isTyping) {
              typingClearTimersRef.current[convId] = setTimeout(() => {
                setConversations((prev) =>
                  prev.map((c) =>
                    c.id === convId && c.typingUserId === data.userId
                      ? { ...c, isTyping: false, typingUserId: undefined, typingUserName: undefined }
                      : c
                  )
                );
              }, 5000);
            }
            return;
          }

          if (data.type === 'dm:message' && data.conversationId && data.message) {
            const incomingMsg = data.message as SocialMessage;
            const convId = String(data.conversationId);
            const isViewingNow = activeConvIdRef.current === convId;
            const prevTargetConv = conversationsRef.current.find((c) => c.id === convId);
            const isUnacceptedRequest = Boolean(
              prevTargetConv?.isRequest && prevTargetConv?.requestStatus !== 'accepted'
            );
            const foundConv = Boolean(prevTargetConv);

            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== convId) return c;
                const existing = c.messages || [];
                if (existing.some((m) => m.id === incomingMsg.id)) return c;
                const keepUnreadForRequest = Boolean(c.isRequest && c.requestStatus !== 'accepted');
                return {
                  ...c,
                  isTyping: false,
                  typingUserId: undefined,
                  typingUserName: undefined,
                  unreadCount:
                    incomingMsg.senderId !== me.id && (!isViewingNow || keepUnreadForRequest)
                      ? (c.unreadCount || 0) + 1
                      : c.unreadCount || 0,
                  lastMessage: incomingMsg,
                  messages: [...existing, incomingMsg],
                  chatStreak: data.chatStreak || c.chatStreak,
                  petState: data.petState || c.petState,
                };
              })
            );

            if (!foundConv) {
              hydrateFromServer(me.id);
            }
            return;
          }

          if (data.type === 'dm:read' && data.conversationId) {
            if (data.receiptVisible === false || me.readReceiptsEnabled === false) return;
            const convId = String(data.conversationId);
            const seenAt = Number(data.seenAt) || Date.now();
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== convId) return c;
                return {
                  ...c,
                  messages: (c.messages || []).map((m) =>
                    m.senderId === me.id && m.senderId !== data.readerId
                      ? { ...m, status: 'read' as const, seenAt }
                      : m
                  ),
                  lastMessage:
                    c.lastMessage &&
                    c.lastMessage.senderId === me.id &&
                    c.lastMessage.senderId !== data.readerId
                      ? { ...c.lastMessage, status: 'read' as const, seenAt }
                      : c.lastMessage,
                };
              })
            );
            return;
          }

          if (data.type === 'dm:reaction' && data.conversationId && data.messageId) {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === data.conversationId
                  ? {
                      ...c,
                      messages: (c.messages || []).map((m) =>
                        m.id === data.messageId ? { ...m, reactions: data.reactions || {} } : m
                      ),
                    }
                  : c
              )
            );
            return;
          }

          if (data.type === 'dm:conversation' && data.conversationId) {
            hydrateFromServer(me.id);
            return;
          }

          if (data.type === 'dm:delete' && data.conversationId && data.messageId) {
            const isGlobalDelete =
              data.mode === 'delete_for_everyone' || data.mode === 'unsend';
            const shouldRemoveForMe =
              isGlobalDelete ||
              !data.deletedByUserId ||
              data.deletedByUserId === me.id;
            if (!shouldRemoveForMe) return;
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== data.conversationId) return c;
                const filtered = (c.messages || []).filter((m) => m.id !== data.messageId);
                return {
                  ...c,
                  messages: filtered,
                  lastMessage: filtered[filtered.length - 1],
                };
              })
            );
            return;
          }

          if (data.type === 'dm:pin' && data.conversationId && data.messageId) {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === data.conversationId
                  ? {
                      ...c,
                      messages: (c.messages || []).map((m) =>
                        m.id === data.messageId
                          ? {
                              ...m,
                              isPinned: Boolean(data.isPinned),
                              pinnedBy: data.isPinned ? data.pinnedBy : undefined,
                              pinnedAt: data.isPinned ? data.pinnedAt : undefined,
                            }
                          : m
                      ),
                    }
                  : c
              )
            );
            return;
          }

          if (data.type === 'dm:streak' && data.conversationId && (data.chatStreak || data.petState)) {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === data.conversationId
                  ? {
                      ...c,
                      chatStreak: data.chatStreak || c.chatStreak,
                      petState: data.petState || c.petState,
                    }
                  : c
              )
            );
            return;
          }

          if (data.type === 'dm:pet' && data.conversationId && data.petState) {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === data.conversationId
                  ? {
                      ...c,
                      petState: data.petState,
                      chatStreak: data.chatStreak || c.chatStreak,
                    }
                  : c
              )
            );
            return;
          }

          if (data.type === 'dm:companion' && data.conversationId && data.companionPet) {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === data.conversationId ? { ...c, companionPet: data.companionPet } : c
              )
            );
            return;
          }

          if (data.type === 'notif:new' && data.notification) {
            const n = data.notification;
            const mapped: NotificationItem = {
              id: String(n.id),
              userId: userRef.current.id,
              type: (n.type || 'system') as NotificationItem['type'],
              actorId: n.actorId || 'system',
              actorName: n.actorName || n.title || 'enmmoe',
              actorUsername: n.actorUsername || 'enmmoe',
              actorAvatar: n.actorAvatar || '',
              text: n.body || n.title || '',
              targetId: n.targetId,
              createdAt: n.createdAt || Date.now(),
              isRead: false,
            };
            setNotifications((prev) =>
              prev.some((existing) => existing.id === mapped.id) ? prev : [mapped, ...prev].slice(0, 100)
            );
            return;
          }

          if (
            data.type === 'story:created' ||
            data.type === 'story:updated' ||
            data.type === 'story:deleted'
          ) {
            hydrateFromServer(me.id);
          }
        } catch {
          // ignore malformed WS packet
        }
      };

      ws.onclose = (event) => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (unmounted || wsGen !== authGenerationRef.current) return;
        if (event.code === 4401) {
          authInvalidated = true;
          window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
          return;
        }
        if (!authInvalidated && hasAuthenticatedSession() && userRef.current.id === wsUserId) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      closeActiveWebSocket();
    };
  }, [authStatus, user.id, authEpoch, hydratedAuthKey, closeActiveWebSocket, hydrateFromServer]);

  // Re-identify WS when privacy flags toggle (only after authoritative hydration)
  useEffect(() => {
    const ws = wsRef.current;
    if (
      ws &&
      ws.readyState === WebSocket.OPEN &&
      authStatus === 'authenticated' &&
      hasAuthenticatedSession() &&
      hydratedUserIdRef.current === user.id
    ) {
      ws.send(
        JSON.stringify({
          type: 'social:auth',
          showActivityStatus: user.showActivityStatus !== false,
          readReceiptsEnabled: user.readReceiptsEnabled !== false,
          typingIndicatorsEnabled: user.typingIndicatorsEnabled !== false,
        })
      );
    }
  }, [authStatus, user.id, user.showActivityStatus, user.readReceiptsEnabled, user.typingIndicatorsEnabled]);

  // Resolve effective theme supporting 'system' preference dynamically
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    mq.addListener(handler);
    return () => mq.removeListener(handler);
  }, []);

  const effectiveTheme: 'light' | 'dark' =
    user.theme === 'light'
      ? 'light'
      : user.theme === 'dark'
      ? 'dark'
      : systemPrefersDark
      ? 'dark'
      : 'light';

  // Synchronize light / dark mode cleanly via Tailwind `.dark` class & dynamic meta theme-color
  useEffect(() => {
    const isLight = effectiveTheme === 'light';
    if (isLight) {
      document.body.classList.remove('dark');
      document.documentElement.classList.remove('dark');
    } else {
      document.body.classList.add('dark');
      document.documentElement.classList.add('dark');
    }
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isLight ? '#FFFFFF' : '#000000');
    }
  }, [effectiveTheme]);

  // Keep reduce-motion, reduce-transparency, and Dynamic Type textSize synchronized with user preferences
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('reduce-motion', Boolean(user.reduceMotion));
      document.documentElement.classList.toggle(
        'reduce-transparency',
        Boolean(user.reduceTransparency)
      );
      applyTextSizeToDocument(user.textSize || 'default');
    }
    if (user.mediaPrefs?.imageQuality) {
      setActiveImageQualityTier(user.mediaPrefs.imageQuality);
    }
    if (authStatus === 'authenticated' && hydratedUserIdRef.current === user.id) {
      saveQuietPrefs({
        quietHoursEnabled: Boolean(user.quietHoursEnabled),
        quietHoursStart: user.quietHoursStart || '22:00',
        quietHoursEnd: user.quietHoursEnd || '07:00',
        readingStreakNotifs: user.readingStreakNotifs !== false,
        chatStreakNotifs: user.chatStreakNotifs !== false,
        soundEffectsEnabled: Boolean(user.soundEffectsEnabled),
        hapticsEnabled: user.hapticsEnabled !== false,
        reduceMotion: Boolean(user.reduceMotion),
        reduceTransparency: Boolean(user.reduceTransparency),
        showStreakBadges: user.showStreakBadges !== false,
        textSize: user.textSize || 'default',
      });
      if (user.notificationPrefs) {
        saveNotificationPrefs(user.notificationPrefs);
      }
      if (user.mediaPrefs) {
        saveMediaPrefs(user.mediaPrefs);
      }
    }
  }, [
    authStatus,
    user.id,
    user.quietHoursEnabled,
    user.quietHoursStart,
    user.quietHoursEnd,
    user.readingStreakNotifs,
    user.chatStreakNotifs,
    user.soundEffectsEnabled,
    user.hapticsEnabled,
    user.reduceMotion,
    user.reduceTransparency,
    user.showStreakBadges,
    user.textSize,
    user.notificationPrefs,
    user.mediaPrefs,
  ]);

  // Persist State Changes only for authenticated non-guest runtime (scoped per active user)
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user.id || IS_PRODUCTION_BUILD) return;
    const hasQueryUserOverride =
      typeof window !== 'undefined' &&
      Boolean(new URLSearchParams(window.location.search).get('userId')?.trim());
    if (!hasQueryUserOverride) {
      safeStorage.setJSON(USER_STORAGE_KEY, user);
    }
  }, [authStatus, user]);
  useEffect(() => {
    if (authStatus !== 'authenticated' || IS_PRODUCTION_BUILD) return;
    safeStorage.setJSON(POSTS_STORAGE_KEY, posts);
  }, [authStatus, posts]);
  useEffect(() => {
    if (authStatus !== 'authenticated' || IS_PRODUCTION_BUILD) return;
    safeStorage.setJSON(STORIES_STORAGE_KEY, stories);
  }, [authStatus, stories]);
  useEffect(() => {
    if (authStatus !== 'authenticated' || IS_PRODUCTION_BUILD) return;
    safeStorage.setJSON(REELS_STORAGE_KEY, reels);
  }, [authStatus, reels]);
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user.id || IS_PRODUCTION_BUILD) return;
    if (conversationsOwnerRef.current !== user.id) return;
    const convKey = user.id === 'user-me' ? CONVS_STORAGE_KEY : `${CONVS_STORAGE_KEY}:${user.id}`;
    safeStorage.setJSON(convKey, conversations);
  }, [authStatus, conversations, user.id]);
  useEffect(() => {
    if (authStatus !== 'authenticated' || IS_PRODUCTION_BUILD) return;
    safeStorage.setJSON(NOTIFS_STORAGE_KEY, notifications);
  }, [authStatus, notifications]);
  useEffect(() => {
    if (authStatus === 'authenticated' && user.id) {
      setActiveWebtoonInteractionsUserId(user.id);
      if (loadedWebtoonPrefsUserIdRef.current !== user.id) {
        applyAccountWebtoonPreferences(user.id);
      }
    } else {
      setActiveWebtoonInteractionsUserId(null);
      loadedWebtoonPrefsUserIdRef.current = '';
    }
  }, [authStatus, user.id, applyAccountWebtoonPreferences]);
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user.id) return;
    if (loadedWebtoonPrefsUserIdRef.current !== user.id) return;
    saveSubscribedWebtoons(subscribedWebtoons, user.id);
  }, [authStatus, user.id, subscribedWebtoons]);
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user.id) return;
    if (loadedWebtoonPrefsUserIdRef.current !== user.id) return;
    saveLikedWebtoons(likedWebtoons, user.id);
  }, [authStatus, user.id, likedWebtoons]);
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user.id) return;
    if (loadedWebtoonPrefsUserIdRef.current !== user.id) return;
    saveLikedEpisodes(likedEpisodes, user.id);
  }, [authStatus, user.id, likedEpisodes]);

  const handleUpdateUserAndSync = useCallback((updated: Partial<User>) => {
    const syncKeys = [
      'name',
      'username',
      'avatar',
      'bio',
      'showActivityStatus',
      'readReceiptsEnabled',
      'typingIndicatorsEnabled',
      'allowMessagesFrom',
      'storyDefaultAudience',
      'storyReplyPermission',
      'saveStoriesToArchive',
      'followingIds',
      'blockedUserIds',
      'mutedUserIds',
      'closeFriendIds',
      'hiddenStoryUserIds',
      'mutedStoryAuthorIds',
      'quietHoursEnabled',
      'quietHoursStart',
      'quietHoursEnd',
      'readingStreakNotifs',
      'chatStreakNotifs',
      'soundEffectsEnabled',
      'hapticsEnabled',
      'reduceMotion',
      'reduceTransparency',
      'showStreakBadges',
      'profileViewsEnabled',
      'preferredLanguage',
      'textSize',
      'notificationPrefs',
      'mediaPrefs',
    ] as const;

    const syncPayload: Partial<User> = {};
    for (const key of syncKeys) {
      if (key in updated && updated[key] !== undefined) {
        (syncPayload as any)[key] = updated[key];
      }
    }

    setUser((prev) => {
      const next = { ...prev, ...updated };
      if (next.id && 'savedPostIds' in updated && Array.isArray(updated.savedPostIds)) {
        saveSavedPostIds(updated.savedPostIds, next.id);
      }
      if (
        next.id &&
        'showcasedAchievementIds' in updated &&
        Array.isArray(updated.showcasedAchievementIds)
      ) {
        savePinnedAchievementIds(updated.showcasedAchievementIds, next.id);
      }
      if (
        Object.keys(syncPayload).length > 0 &&
        hydratedUserIdRef.current === next.id &&
        hasAuthenticatedSession()
      ) {
        socialApi.updatePrivacy(next.id, syncPayload).catch(() => {});
      }
      return next;
    });
  }, []);

  // Optimistic Subscribe / Unsubscribe Creator with Offline Rollback
  const handleToggleFollow = (targetUserId: string) => {
    const previousFollowing = user.followingIds || [];
    const wasFollowing = previousFollowing.includes(targetUserId);
    const optimisticFollowing = wasFollowing
      ? previousFollowing.filter((id) => id !== targetUserId)
      : [...previousFollowing, targetUserId];
    const existingCreator = creators.find((c) => c.id === targetUserId);
    const resolvedTarget =
      existingCreator ||
      resolvePublicUser({
        userId: targetUserId,
        currentUser: user,
        creators,
        posts,
        stories,
        conversations,
        webtoons: liveWebtoonItems,
      });

    // 1. Immediate optimistic UI update
    setUser((prev) => ({
      ...prev,
      followingIds: optimisticFollowing,
      followingCount: optimisticFollowing.length,
    }));

    setCreators((prev) => {
      const exists = prev.some((c) => c.id === targetUserId);
      if (!exists) {
        if (wasFollowing) return prev;
        return [
          ...prev,
          {
            ...resolvedTarget,
            followersIds: Array.from(new Set([...(resolvedTarget.followersIds || []), user.id])),
            followersCount: Math.max(1, (resolvedTarget.followersCount || 0) + 1),
          },
        ];
      }
      return prev.map((c) => {
        if (c.id !== targetUserId) return c;
        const currentIds = c.followersIds || [];
        const nextIds = wasFollowing
          ? currentIds.filter((id) => id !== user.id)
          : Array.from(new Set([...currentIds, user.id]));
        return {
          ...c,
          followersIds: nextIds,
          followersCount: Math.max(0, c.followersCount + (wasFollowing ? -1 : 1)),
        };
      });
    });

    setPosts((prev) =>
      prev.map((p) =>
        p.authorId === targetUserId ? { ...p, isAuthorFollowed: !wasFollowing } : p
      )
    );
    setReels((prev) =>
      prev.map((r) =>
        r.authorId === targetUserId ? { ...r, isAuthorFollowed: !wasFollowing } : r
      )
    );

    if (typeof navigator === 'undefined' || navigator.onLine) {
      if (hydratedUserIdRef.current === user.id && hasAuthenticatedSession()) {
        socialApi.updatePrivacy(user.id, { followingIds: optimisticFollowing }).catch(() => {});
      }
      showToast(
        wasFollowing
          ? `Unsubscribed from ${resolvedTarget.name || 'creator'}`
          : `Subscribed to ${resolvedTarget.name || 'creator'}`,
        { type: 'success', durationMs: 1800 }
      );
    }

    // 2. Rollback gracefully if offline
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setTimeout(() => {
        setUser((prev) => ({
          ...prev,
          followingIds: previousFollowing,
          followingCount: previousFollowing.length,
        }));
        setCreators((prev) =>
          prev.map((c) => {
            if (c.id !== targetUserId) return c;
            const currentIds = c.followersIds || [];
            const revertedIds = wasFollowing
              ? Array.from(new Set([...currentIds, user.id]))
              : currentIds.filter((id) => id !== user.id);
            return {
              ...c,
              followersIds: revertedIds,
              followersCount: Math.max(0, c.followersCount + (wasFollowing ? 1 : -1)),
            };
          })
        );
        setPosts((prev) =>
          prev.map((p) =>
            p.authorId === targetUserId ? { ...p, isAuthorFollowed: wasFollowing } : p
          )
        );
        setReels((prev) =>
          prev.map((r) =>
            r.authorId === targetUserId ? { ...r, isAuthorFollowed: wasFollowing } : r
          )
        );
        showToast('Could not update subscription while offline', { type: 'error' });
      }, 300);
    }
  };

  // Post Reactions
  const handleReactPost = useCallback((postId: string, reaction: ReactionType) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const isUnreact = p.userReaction === reaction;
        const newUserReaction = isUnreact ? null : reaction;
        const diff = isUnreact ? -1 : p.userReaction ? 0 : 1;
        return {
          ...p,
          userReaction: newUserReaction,
          likesCount: Math.max(0, p.likesCount + diff),
        };
      })
    );
    if (hasAuthenticatedSession()) {
      socialApi.reactPost(postId, reaction).catch(() => {});
    }
  }, []);

  // Save / Bookmark Post
  const handleToggleSavePost = useCallback((postId: string) => {
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, isSaved: !p.isSaved } : p))
    );
    setUser((prev) => {
      const saved = prev.savedPostIds || [];
      const nextSaved = saved.includes(postId)
        ? saved.filter((id) => id !== postId)
        : [...saved, postId];
      if (prev.id) {
        saveSavedPostIds(nextSaved, prev.id);
      }
      return { ...prev, savedPostIds: nextSaved };
    });
    if (hasAuthenticatedSession()) {
      socialApi.toggleBookmarkPost(postId).catch(() => {});
    }
  }, []);

  // Repost
  const handleToggleRepost = useCallback((postId: string) => {
    const uid = userRef.current.id;
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const isReposted = !p.isReposted;
        const existingReposters = p.repostedByIds || [];
        const nextReposters = isReposted
          ? Array.from(new Set([...existingReposters, uid]))
          : existingReposters.filter((id) => id !== uid);
        return {
          ...p,
          isReposted,
          repostedByIds: nextReposters,
          repostsCount: isReposted
            ? (p.repostsCount ?? 0) + 1
            : Math.max(0, (p.repostsCount ?? 0) - 1),
          sharesCount: isReposted ? p.sharesCount + 1 : Math.max(0, p.sharesCount - 1),
        };
      })
    );
    if (hasAuthenticatedSession()) {
      socialApi.toggleRepostPost(postId).catch(() => {});
    }
  }, []);

  // Poll Voting
  const handleVotePoll = useCallback((postId: string, optionId: string) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId || !p.poll) return p;
        const currentPoll = p.poll;
        const prevVoteId = currentPoll.userVotedOptionId;
        if (prevVoteId === optionId) return p;

        const nextOptions = currentPoll.options.map((opt) => {
          if (opt.id === optionId) return { ...opt, votes: opt.votes + 1 };
          if (opt.id === prevVoteId) return { ...opt, votes: Math.max(0, opt.votes - 1) };
          return opt;
        });

        return {
          ...p,
          poll: {
            ...currentPoll,
            options: nextOptions,
            totalVotes: prevVoteId ? currentPoll.totalVotes : currentPoll.totalVotes + 1,
            userVotedOptionId: optionId,
          },
        };
      })
    );
  }, []);

  // Comments (supports top-level + nested threaded replies)
  const handleAddComment = useCallback((postId: string, text: string, replyToCommentId?: string) => {
    const actor = userRef.current;
    const newComment = {
      id: `comm-${Date.now()}`,
      postId,
      authorId: actor.id,
      authorName: actor.name,
      authorUsername: actor.username,
      authorAvatar: actor.avatar,
      authorVerified: actor.isVerified,
      text,
      createdAt: Date.now(),
      likesCount: 0,
      isLiked: false,
    };

    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const existingComments = p.comments || [];

        if (replyToCommentId) {
          let inserted = false;
          const updatedComments = existingComments.map((c) => {
            if (c.id === replyToCommentId) {
              inserted = true;
              return {
                ...c,
                replies: [
                  ...(c.replies || []),
                  {
                    ...newComment,
                    replyToCommentId: c.id,
                    replyToUsername: c.authorUsername,
                  },
                ],
              };
            }
            const nestedMatch = (c.replies || []).find((r) => r.id === replyToCommentId);
            if (nestedMatch) {
              inserted = true;
              return {
                ...c,
                replies: [
                  ...(c.replies || []),
                  {
                    ...newComment,
                    replyToCommentId: c.id,
                    replyToUsername: nestedMatch.authorUsername,
                  },
                ],
              };
            }
            return c;
          });

          return {
            ...p,
            commentsCount: p.commentsCount + 1,
            comments: inserted ? updatedComments : [newComment, ...existingComments],
          };
        }

        return {
          ...p,
          commentsCount: p.commentsCount + 1,
          comments: [newComment, ...existingComments],
        };
      })
    );
  }, []);

  const handleLikeComment = useCallback((commentId: string) => {
    setPosts((prev) =>
      prev.map((p) => ({
        ...p,
        comments: (p.comments || []).map((c) => {
          if (c.id === commentId) {
            return {
              ...c,
              isLiked: !c.isLiked,
              likesCount: c.isLiked ? Math.max(0, c.likesCount - 1) : c.likesCount + 1,
            };
          }
          if (c.replies && c.replies.length > 0) {
            return {
              ...c,
              replies: c.replies.map((r) =>
                r.id === commentId
                  ? {
                      ...r,
                      isLiked: !r.isLiked,
                      likesCount: r.isLiked ? Math.max(0, r.likesCount - 1) : r.likesCount + 1,
                    }
                  : r
              ),
            };
          }
          return c;
        }),
      }))
    );
  }, []);

  // Publish New Content
  const handlePublishPost = useCallback((newPostData: Partial<SocialPost>) => {
    const actor = userRef.current;
    const newPost: SocialPost = {
      id: `post-${Date.now()}`,
      authorId: actor.id,
      authorName: actor.name,
      authorUsername: actor.username,
      authorAvatar: actor.avatar,
      authorVerified: actor.isVerified,
      authorBadge: 'creator',
      isAuthorFollowed: true,
      createdAt: Date.now(),
      content: newPostData.content || '',
      mediaType: newPostData.mediaType || 'text',
      mediaUrls: newPostData.mediaUrls || [],
      location: newPostData.location,
      tags: newPostData.tags || ['enmmoe'],
      likesCount: 1,
      commentsCount: 0,
      repostsCount: 0,
      sharesCount: 0,
      viewsCount: 1,
      userReaction: 'love',
      isSaved: false,
      isReposted: false,
      poll: newPostData.poll,
      linkPreview: newPostData.linkPreview,
      comments: [],
    };
    setPosts((prev) => [newPost, ...prev]);
    setUser((prev) => ({ ...prev, postsCount: prev.postsCount + 1 }));
    if (hasAuthenticatedSession()) {
      socialApi
        .createPost({
          content: newPost.content,
          mediaUrls: newPost.mediaUrls,
          poll: newPost.poll
            ? {
                question: newPost.poll.question,
                options: newPost.poll.options.map((o) => o.text),
              }
            : undefined,
        })
        .catch(() => {});
    }
    openHome();
  }, [openHome]);

  const storyGroups = useMemo(() => groupStoriesByAuthor(stories, user), [stories, user]);

  const handleOpenStoryAtIndex = useCallback(
    (flatIdx: number) => {
      const targetStory = stories[flatIdx];
      if (!targetStory) return;
      const grp = storyGroups.find((g) => g.authorId === targetStory.authorId);
      const slideIdx = grp ? Math.max(0, grp.stories.findIndex((s) => s.id === targetStory.id)) : 0;
      setActiveHighlightPlayback(null);
      setActiveStoryAuthorId(targetStory.authorId);
      setActiveStoryInitialSlide(slideIdx);
    },
    [stories, storyGroups]
  );

  const handleOpenAuthorStory = useCallback((authorId: string, _group?: StoryAuthorGroup) => {
    setActiveHighlightPlayback(null);
    setActiveStoryAuthorId(authorId);
    setActiveStoryInitialSlide(0);
  }, []);

  const handlePublishStory = async (newStoryData: Partial<Story> & { saveToArchive?: boolean }) => {
    try {
      const res = await socialApi.createStory({
        ...newStoryData,
        authorId: user.id,
        authorName: user.name,
        authorUsername: user.username,
        authorAvatar: user.avatar,
        authorVerified: user.isVerified,
        saveToArchive: newStoryData.saveToArchive ?? (user.saveStoriesToArchive !== false),
      });
      if (res.story) {
        const created = {
          ...res.story,
          authorAvatar: res.story.authorAvatar || user.avatar,
        };
        setStories((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
        if (created.isArchived !== false) {
          setArchiveStories((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
        }
      }
    } catch {
      const now = Date.now();
      const fallbackStory: Story = {
        id: `story-${now}`,
        authorId: user.id,
        authorName: user.name,
        authorUsername: user.username,
        authorAvatar: user.avatar,
        authorVerified: user.isVerified,
        mediaUrl: newStoryData.mediaUrl || '',
        thumbnailUrl: newStoryData.thumbnailUrl,
        mediaType: newStoryData.mediaType || 'photo',
        backgroundGradient: newStoryData.backgroundGradient,
        cropTransform: newStoryData.cropTransform,
        drawingDataUrl: newStoryData.drawingDataUrl,
        textOverlays: newStoryData.textOverlays,
        stickers: newStoryData.stickers,
        caption: newStoryData.caption,
        location: newStoryData.location,
        poll: newStoryData.poll,
        createdAt: now,
        expiresAt: now + 24 * 3600 * 1000,
        canEditUntil: now + 15 * 60 * 1000,
        audience: newStoryData.audience || user.storyDefaultAudience || 'everyone',
        hiddenFromIds: newStoryData.hiddenFromIds || [],
        replyPermission: newStoryData.replyPermission || user.storyReplyPermission || 'everyone',
        viewers: [],
        viewsCount: 0,
        likesCount: 0,
        likedByIds: [],
        reactions: [],
        isArchived: newStoryData.saveToArchive ?? (user.saveStoriesToArchive !== false),
        isSeen: false,
      };
      setStories((prev) => [fallbackStory, ...prev]);
      if (fallbackStory.isArchived !== false) {
        setArchiveStories((prev) => [fallbackStory, ...prev]);
      }
    }
  };

  const handleViewStory = (storyId: string) => {
    setStories((prev) =>
      prev.map((s) => (s.id === storyId ? { ...s, isSeen: true } : s))
    );
    socialApi
      .viewStory(storyId, {
        userId: user.id,
        name: user.name,
        username: user.username,
        avatar: user.avatar,
      })
      .then((res) => {
        if (res.story) {
          setStories((prev) => prev.map((s) => (s.id === storyId ? { ...s, ...res.story, isSeen: true } : s)));
        }
      })
      .catch(() => {});
  };

  const handleLikeStory = (storyId: string) => {
    const toggle = (list: Story[]) =>
      list.map((s) => {
        if (s.id !== storyId) return s;
        const likedBy = s.likedByIds || [];
        const hasLiked = likedBy.includes(user.id);
        const nextLikedBy = hasLiked ? likedBy.filter((id) => id !== user.id) : [...likedBy, user.id];
        return {
          ...s,
          likedByIds: nextLikedBy,
          likesCount: Math.max(0, (s.likesCount ?? likedBy.length) + (hasLiked ? -1 : 1)),
        };
      });
    setStories(toggle);
    setArchiveStories(toggle);
    socialApi
      .likeStory(storyId, {
        userId: user.id,
        name: user.name,
        username: user.username,
        avatar: user.avatar,
      })
      .catch(() => {});
  };

  const handleReactStory = (storyId: string, emoji: string) => {
    const apply = (list: Story[]) =>
      list.map((s) => {
        if (s.id !== storyId) return s;
        const filtered = (s.reactions || []).filter((r) => r.userId !== user.id);
        return {
          ...s,
          reactions: [...filtered, { userId: user.id, emoji }],
          isSeen: true,
        };
      });
    setStories(apply);
    setArchiveStories(apply);
    socialApi
      .reactStory(storyId, {
        userId: user.id,
        emoji,
        name: user.name,
        username: user.username,
        avatar: user.avatar,
      })
      .catch(() => {});
  };

  const handleVoteStoryPoll = (storyId: string, option: 'A' | 'B') => {
    const applyVote = (list: Story[]) =>
      list.map((s) => {
        if (s.id !== storyId || !s.poll) return s;
        const prevVote = s.poll.userVote ?? s.poll.voterVotes?.[user.id];
        let votesA = s.poll.votesA ?? 0;
        let votesB = s.poll.votesB ?? 0;
        if (prevVote === 'A') votesA = Math.max(0, votesA - 1);
        if (prevVote === 'B') votesB = Math.max(0, votesB - 1);
        if (option === 'A') votesA += 1;
        else votesB += 1;
        return {
          ...s,
          poll: {
            ...s.poll,
            votesA,
            votesB,
            userVote: option,
            voterVotes: { ...(s.poll.voterVotes || {}), [user.id]: option },
          },
        };
      });
    setStories(applyVote);
    setArchiveStories(applyVote);
    socialApi.voteStoryPoll(storyId, user.id, option).catch(() => {});
  };

  const handleAnswerStoryQuestion = (storyId: string, stickerId: string, answer: string) => {
    const entry = {
      id: `q-${Date.now()}`,
      userId: user.id,
      name: user.name,
      username: user.username,
      avatar: user.avatar,
      answer,
      createdAt: Date.now(),
    };
    const apply = (list: Story[]) =>
      list.map((s) =>
        s.id === storyId
          ? {
              ...s,
              stickers: (s.stickers || []).map((st) =>
                st.id === stickerId
                  ? { ...st, responses: [entry, ...(st.responses || [])] }
                  : st
              ),
            }
          : s
      );
    setStories(apply);
    setArchiveStories(apply);
    socialApi
      .answerStoryQuestion(storyId, {
        stickerId,
        userId: user.id,
        name: user.name,
        username: user.username,
        avatar: user.avatar,
        answer,
      })
      .catch(() => {});
  };

  const handleInteractStorySticker = (
    storyId: string,
    payload: { stickerId: string; sliderValue?: number; toggleReminder?: boolean }
  ) => {
    const apply = (list: Story[]) =>
      list.map((s) =>
        s.id === storyId
          ? {
              ...s,
              stickers: (s.stickers || []).map((st) => {
                if (st.id !== payload.stickerId) return st;
                const next = { ...st };
                if (typeof payload.sliderValue === 'number') {
                  next.sliderValues = { ...(st.sliderValues || {}), [user.id]: payload.sliderValue };
                }
                if (payload.toggleReminder) {
                  const cur = st.reminderUserIds || [];
                  next.reminderUserIds = cur.includes(user.id)
                    ? cur.filter((id) => id !== user.id)
                    : [...cur, user.id];
                }
                return next;
              }),
            }
          : s
      );
    setStories(apply);
    setArchiveStories(apply);
    socialApi
      .interactStorySticker(storyId, { userId: user.id, ...payload })
      .catch(() => {});
  };

  const handleUpdateStoryMetadata = async (
    storyId: string,
    updates: {
      caption?: string;
      location?: string;
      audience?: StoryAudience;
      hiddenFromIds?: string[];
      replyPermission?: StoryReplyPermission;
    }
  ) => {
    const apply = (list: Story[]) =>
      list.map((s) => (s.id === storyId ? { ...s, ...updates } : s));
    setStories(apply);
    setArchiveStories(apply);
    try {
      await socialApi.updateStory(storyId, { userId: user.id, ...updates });
    } catch {}
  };

  const handleDeleteStory = async (storyId: string) => {
    setStories((prev) => prev.filter((s) => s.id !== storyId));
    setArchiveStories((prev) => prev.filter((s) => s.id !== storyId));
    try {
      await socialApi.deleteStory(storyId, user.id);
    } catch {}
  };

  const handleMuteStoryAuthor = (authorId: string) => {
    const current = user.mutedStoryAuthorIds || [];
    const next = current.includes(authorId)
      ? current.filter((id) => id !== authorId)
      : [...current, authorId];
    handleUpdateUserAndSync({ mutedStoryAuthorIds: next });
  };

  const handleReportStory = async (storyId: string, reason: string) => {
    setStories((prev) => prev.filter((s) => s.id !== storyId));
    try {
      await socialApi.submitReport({
        reporterId: user.id,
        targetType: 'story',
        targetId: storyId,
        reason,
      });
    } catch {}
  };

  const handleSaveHighlight = async (payload: {
    id?: string;
    title: string;
    coverImage: string;
    storyIds: string[];
  }) => {
    if (payload.id) {
      setHighlights((prev) =>
        prev.map((h) =>
          h.id === payload.id
            ? { ...h, title: payload.title, coverImage: payload.coverImage, storyIds: payload.storyIds }
            : h
        )
      );
      try {
        await socialApi.updateHighlight(payload.id, {
          ownerId: user.id,
          title: payload.title,
          coverImage: payload.coverImage,
          storyIds: payload.storyIds,
        });
      } catch {}
      showToast('Highlight updated', { type: 'success' });
      return;
    }

    try {
      const res = await socialApi.createHighlight({
        ownerId: user.id,
        title: payload.title,
        coverImage: payload.coverImage,
        storyIds: payload.storyIds,
      });
      if (res.highlight) {
        setHighlights((prev) => [res.highlight, ...prev]);
      }
    } catch {
      const localHl: StoryHighlight = {
        id: `hl-${Date.now()}`,
        ownerId: user.id,
        title: payload.title,
        coverImage: payload.coverImage,
        storyIds: payload.storyIds,
        createdAt: Date.now(),
      };
      setHighlights((prev) => [localHl, ...prev]);
    }
    showToast('Highlight created', { type: 'success' });
  };

  const handleDeleteHighlight = async (highlightId: string) => {
    setHighlights((prev) => prev.filter((h) => h.id !== highlightId));
    try {
      await socialApi.deleteHighlight(highlightId, user.id);
    } catch {}
    showToast('Highlight deleted', { type: 'info' });
  };

  // Real Server-Backed Direct Messaging (Zero Fake Timeouts)
  const handleSendMessage = async (
    convId: string,
    text: string,
    replyTo?: any,
    storyReply?: SocialMessage['storyReply'],
    media?: {
      mediaType?: SocialMessage['mediaType'];
      mediaUrl?: string;
      voiceDuration?: number;
    }
  ) => {
    const currentBubbleStyle =
      safeStorage.getItem('enmmoe_bubble_style') ||
      safeStorage.getItem('tiktok_bubble_style') ||
      'default';

    const tempId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticMessage: SocialMessage = {
      id: tempId,
      conversationId: convId,
      senderId: user.id,
      senderName: user.name,
      senderUsername: user.username,
      senderAvatar: user.avatar,
      text,
      mediaType: media?.mediaType,
      mediaUrl: media?.mediaUrl,
      voiceDuration: media?.voiceDuration,
      timestamp: Date.now(),
      status: 'sending',
      replyTo,
      storyReply,
      bubbleStyle: currentBubbleStyle,
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? { ...c, lastMessage: optimisticMessage, messages: [...(c.messages || []), optimisticMessage] }
          : c
      )
    );

    try {
      if (!hasAuthenticatedSession()) {
        await ensureAuthSession(user.id);
      }
      const res = await socialApi.sendMessage({
        conversationId: convId,
        senderId: user.id,
        senderName: user.name,
        senderUsername: user.username,
        senderAvatar: user.avatar,
        text,
        mediaType: media?.mediaType,
        mediaUrl: media?.mediaUrl,
        voiceDuration: media?.voiceDuration,
        replyTo,
        storyReply,
        bubbleStyle: currentBubbleStyle,
        clientDateKey: getLocalDateKey(),
      });
      if (!res.message) {
        throw new Error('Could not send message');
      }
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          const list = c.messages || [];
          const alreadyHasServer = list.some((m) => m.id === res.message.id);
          const nextList = alreadyHasServer
            ? list.filter((m) => m.id !== tempId)
            : list.map((m) => (m.id === tempId ? res.message : m));
          return {
            ...c,
            messages: nextList,
            lastMessage: nextList[nextList.length - 1],
            chatStreak: res.chatStreak || c.chatStreak,
            petState: res.petState || c.petState,
          };
        })
      );
      if (
        res.streakExtendedToday &&
        res.chatStreak &&
        res.chatStreak.currentStreak > 0 &&
        userRef.current.chatStreakNotifs !== false &&
        !isWithinQuietHours(loadQuietPrefs())
      ) {
        if (userRef.current.soundEffectsEnabled) playSubtleChime('streak');
        showToast(
          t('streak_continued_banner', '{days}-day streak continued!', {
            days: res.chatStreak.currentStreak,
          }),
          {
            type: 'success',
            durationMs: 2400,
          }
        );
      } else if (
        res.leveledUp &&
        res.petState &&
        userRef.current.chatStreakNotifs !== false &&
        !isWithinQuietHours(loadQuietPrefs())
      ) {
        if (userRef.current.soundEffectsEnabled) playSubtleChime('streak');
        showToast(
          t('pet_level_up_banner', '{name} reached Level {level}!', {
            name: res.petState.name,
            level: res.petState.level,
          }),
          {
            type: 'success',
            durationMs: 2400,
          }
        );
      }
    } catch (err: any) {
      const errorMsg = err?.message || 'Could not send message';
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          const nextList = (c.messages || []).map((m) =>
            m.id === tempId
              ? { ...m, status: 'failed' as const, sendError: errorMsg }
              : m
          );
          return {
            ...c,
            messages: nextList,
            lastMessage: nextList[nextList.length - 1],
          };
        })
      );
      showToast(errorMsg, { type: 'error' });
    }
  };

  const handleRetryMessage = async (convId: string, messageId: string) => {
    const conv = conversationsRef.current.find((c) => c.id === convId);
    const failedMsg = (conv?.messages || []).find((m) => m.id === messageId);
    if (!failedMsg || failedMsg.status !== 'failed') return;

    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== convId) return c;
        const nextList = (c.messages || []).map((m) =>
          m.id === messageId ? { ...m, status: 'sending' as const, sendError: undefined } : m
        );
        return {
          ...c,
          messages: nextList,
          lastMessage: nextList[nextList.length - 1],
        };
      })
    );

    try {
      if (!hasAuthenticatedSession()) {
        await ensureAuthSession(user.id);
      }
      const res = await socialApi.sendMessage({
        conversationId: convId,
        senderId: user.id,
        senderName: user.name,
        senderUsername: user.username,
        senderAvatar: user.avatar,
        text: failedMsg.text,
        mediaType: failedMsg.mediaType,
        mediaUrl: failedMsg.mediaUrl,
        voiceDuration: failedMsg.voiceDuration,
        replyTo: failedMsg.replyTo,
        storyReply: failedMsg.storyReply,
        isForwarded: failedMsg.isForwarded,
        forwardedFrom: failedMsg.forwardedFrom,
        bubbleStyle: failedMsg.bubbleStyle || 'default',
        clientDateKey: getLocalDateKey(),
      });
      if (!res.message) {
        throw new Error('Could not send message');
      }
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          const list = c.messages || [];
          const alreadyHasServer = list.some((m) => m.id === res.message.id);
          const nextList = alreadyHasServer
            ? list.filter((m) => m.id !== messageId)
            : list.map((m) => (m.id === messageId ? res.message : m));
          return {
            ...c,
            messages: nextList,
            lastMessage: nextList[nextList.length - 1],
            chatStreak: res.chatStreak || c.chatStreak,
            petState: res.petState || c.petState,
          };
        })
      );
      if (
        res.streakExtendedToday &&
        res.chatStreak &&
        res.chatStreak.currentStreak > 0 &&
        userRef.current.chatStreakNotifs !== false &&
        !isWithinQuietHours(loadQuietPrefs())
      ) {
        if (userRef.current.soundEffectsEnabled) playSubtleChime('streak');
        showToast(
          t('streak_continued_banner', '{days}-day streak continued!', {
            days: res.chatStreak.currentStreak,
          }),
          { type: 'success', durationMs: 2400 }
        );
      } else if (
        res.leveledUp &&
        res.petState &&
        userRef.current.chatStreakNotifs !== false &&
        !isWithinQuietHours(loadQuietPrefs())
      ) {
        if (userRef.current.soundEffectsEnabled) playSubtleChime('streak');
        showToast(
          t('pet_level_up_banner', '{name} reached Level {level}!', {
            name: res.petState.name,
            level: res.petState.level,
          }),
          { type: 'success', durationMs: 2400 }
        );
      }
    } catch (err: any) {
      const errorMsg = err?.message || 'Could not send message';
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          const nextList = (c.messages || []).map((m) =>
            m.id === messageId
              ? { ...m, status: 'failed' as const, sendError: errorMsg }
              : m
          );
          return {
            ...c,
            messages: nextList,
            lastMessage: nextList[nextList.length - 1],
          };
        })
      );
      showToast(errorMsg, { type: 'error' });
    }
  };

  const handleInteractWithChatPet = async (payload: {
    conversationId: string;
    action: 'pet' | 'feed' | 'equip' | 'rename' | 'species' | 'restore';
    accessoryId?: ChatPetAccessoryId;
    name?: string;
    species?: 'maltese_pup' | 'ember_fox';
  }) => {
    try {
      const res = await socialApi.interactWithChatPet({
        conversationId: payload.conversationId,
        userId: user.id,
        action: payload.action,
        accessoryId: payload.accessoryId,
        name: payload.name,
        species: payload.species,
        clientDateKey: getLocalDateKey(),
      });
      if (res.petState || res.chatStreak) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === payload.conversationId
              ? {
                  ...c,
                  petState: res.petState || c.petState,
                  chatStreak: res.chatStreak || c.chatStreak,
                }
              : c
          )
        );
      }
      if (payload.action === 'rename') {
        showToast(t('pet_renamed', 'Pet renamed'), { type: 'success', durationMs: 1600 });
      } else if (payload.action === 'restore') {
        showToast(t('streak_restored_toast', 'Streak thawed and restored!'), {
          type: 'success',
          durationMs: 2200,
        });
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not update shared pet', { type: 'error' });
    }
  };

  const handleInteractWithCompanionPet = async (payload: {
    conversationId: string;
    action: 'pat' | 'feed' | 'play' | 'nap' | 'equip' | 'rename' | 'species';
    accessoryId?: CompanionPetAccessoryId;
    name?: string;
    species?: CompanionPetSpecies;
  }) => {
    try {
      const res = await socialApi.interactWithCompanionPet({
        conversationId: payload.conversationId,
        userId: user.id,
        action: payload.action,
        accessoryId: payload.accessoryId,
        name: payload.name,
        species: payload.species,
        clientDateKey: getLocalDateKey(),
      });
      if (res.companionPet) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === payload.conversationId ? { ...c, companionPet: res.companionPet } : c
          )
        );
      }
      if (payload.action === 'rename') {
        showToast(t('companion_renamed', 'Companion renamed'), {
          type: 'success',
          durationMs: 1600,
        });
      }
    } catch (err: any) {
      showToast(
        err?.message || t('comp_action_error', 'Could not update companion pet'),
        { type: 'error' }
      );
    }
  };

  const handleForwardMessage = async (
    targetIdOrConvId: string,
    payload: ForwardMessagePayload
  ): Promise<boolean> => {
    const currentBubbleStyle =
      safeStorage.getItem('enmmoe_bubble_style') ||
      safeStorage.getItem('tiktok_bubble_style') ||
      'default';

    let targetConv = conversations.find((c) => c.id === targetIdOrConvId);

    // If user selected a creator without an existing conversation thread yet, resolve or create one first
    if (!targetConv) {
      const resolvedTarget = resolvePublicUser({
        userId: targetIdOrConvId,
        currentUser: user,
        creators,
        posts,
        stories,
        conversations,
        webtoons: liveWebtoonItems,
      });

      targetConv = conversations.find(
        (c) =>
          c.type === 'direct' &&
          (c.participants || []).some(
            (p) =>
              p.id === resolvedTarget.id ||
              (resolvedTarget.username && p.username === resolvedTarget.username)
          )
      );

      if (!targetConv) {
        try {
          const convRes = await socialApi.createOrGetConversation({
            userId: user.id,
            targetUserId: resolvedTarget.id,
            targetUserData: {
              id: resolvedTarget.id,
              name: resolvedTarget.name,
              username: resolvedTarget.username,
              avatar: resolvedTarget.avatar,
              isVerified: resolvedTarget.isVerified,
            },
          });
          if (convRes.conversation) {
            targetConv = convRes.conversation;
            setConversations((prev) =>
              prev.some((c) => c.id === targetConv!.id) ? prev : [targetConv!, ...prev]
            );
          }
        } catch (err: any) {
          showToast(err?.message || 'Could not forward message', { type: 'error' });
          return false;
        }
      }
    }

    if (!targetConv) {
      showToast('Could not forward message', { type: 'error' });
      return false;
    }

    const convId = targetConv.id;

    try {
      const res = await socialApi.sendMessage({
        conversationId: convId,
        senderId: user.id,
        senderName: user.name,
        senderUsername: user.username,
        senderAvatar: user.avatar,
        text: payload.text,
        mediaType: payload.mediaType,
        mediaUrl: payload.mediaUrl,
        voiceDuration: payload.voiceDuration,
        storyReply: payload.storyReply,
        isForwarded: payload.isForwarded,
        forwardedFrom: payload.forwardedFrom,
        bubbleStyle: currentBubbleStyle,
        clientDateKey: getLocalDateKey(),
      });

      if (!res.message) {
        showToast('Could not forward message', { type: 'error' });
        return false;
      }

      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          const existing = c.messages || [];
          const nextList = existing.some((m) => m.id === res.message.id)
            ? existing
            : [...existing, res.message];
          return {
            ...c,
            messages: nextList,
            lastMessage: nextList[nextList.length - 1],
            chatStreak: res.chatStreak || c.chatStreak,
            petState: res.petState || c.petState,
          };
        })
      );

      if (
        res.streakExtendedToday &&
        res.chatStreak &&
        res.chatStreak.currentStreak > 0 &&
        userRef.current.chatStreakNotifs !== false &&
        !isWithinQuietHours(loadQuietPrefs())
      ) {
        if (userRef.current.soundEffectsEnabled) playSubtleChime('streak');
        showToast(
          t('streak_continued_banner', '{days}-day streak continued!', {
            days: res.chatStreak.currentStreak,
          }),
          { type: 'success', durationMs: 2400 }
        );
      } else if (
        res.leveledUp &&
        res.petState &&
        userRef.current.chatStreakNotifs !== false &&
        !isWithinQuietHours(loadQuietPrefs())
      ) {
        if (userRef.current.soundEffectsEnabled) playSubtleChime('streak');
        showToast(
          t('pet_level_up_banner', '{name} reached Level {level}!', {
            name: res.petState.name,
            level: res.petState.level,
          }),
          { type: 'success', durationMs: 2400 }
        );
      }

      return true;
    } catch (err: any) {
      showToast(err?.message || 'Could not forward message', { type: 'error' });
      return false;
    }
  };

  const handleUserTyping = (convId: string, isTyping: boolean) => {
    if (user.typingIndicatorsEnabled === false) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'dm:typing',
          conversationId: convId,
          userId: user.id,
          userName: user.name,
          isTyping,
        })
      );
    }
  };

  // Mark active conversation read & process real receipt response (NEVER for unaccepted requests)
  const activeConvReadTarget = activeConversationId
    ? conversations.find((c) => c.id === activeConversationId)
    : undefined;
  const activeConvIsUnacceptedRequest = Boolean(
    activeConvReadTarget?.isRequest && activeConvReadTarget?.requestStatus !== 'accepted'
  );
  const activeConvHasUnread = Boolean(
    activeConvReadTarget &&
      !activeConvIsUnacceptedRequest &&
      (activeConvReadTarget.unreadCount > 0 ||
        (activeConvReadTarget.messages || []).some((m) => {
          if (m.senderId === user.id) return false;
          if (m.status === 'sent' || m.status === 'sending') return true;
          return user.readReceiptsEnabled !== false && m.status !== 'read';
        }))
  );

  useEffect(() => {
    if (!activeConversationId || !activeConvReadTarget || activeConvIsUnacceptedRequest) {
      return;
    }
    if (!activeConvHasUnread) return;
    if (inFlightReadConvRef.current.has(activeConversationId)) return;

    const convId = activeConversationId;
    const readerId = user.id;
    inFlightReadConvRef.current.add(convId);

    socialApi
      .markConversationRead(convId, readerId)
      .then((res) => {
        if (!res?.success || res.blockedByRequest) return;
        const allowReceipt =
          res.receiptVisible !== false && userRef.current.readReceiptsEnabled !== false;
        const targetStatus: SocialMessage['status'] = allowReceipt ? 'read' : 'delivered';
        const nextSeenAt =
          allowReceipt && typeof res.seenAt === 'number' ? res.seenAt : undefined;

        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== convId) return c;
            if (c.isRequest && c.requestStatus !== 'accepted') return c;
            let messagesChanged = false;
            const nextMessages = (c.messages || []).map((m) => {
              if (m.senderId === readerId) return m;
              if (m.status === 'read' && (!allowReceipt || m.seenAt === nextSeenAt)) {
                return m;
              }
              if (m.status === targetStatus && m.seenAt === nextSeenAt) {
                return m;
              }
              messagesChanged = true;
              return {
                ...m,
                status: targetStatus,
                seenAt: nextSeenAt,
              };
            });
            const lastMsg = c.lastMessage;
            const nextLastMessage =
              lastMsg &&
              lastMsg.senderId !== readerId &&
              !(lastMsg.status === 'read' && (!allowReceipt || lastMsg.seenAt === nextSeenAt)) &&
              !(lastMsg.status === targetStatus && lastMsg.seenAt === nextSeenAt)
                ? {
                    ...lastMsg,
                    status: targetStatus,
                    seenAt: nextSeenAt,
                  }
                : lastMsg;
            if (
              c.unreadCount === 0 &&
              !messagesChanged &&
              nextLastMessage === lastMsg
            ) {
              return c;
            }
            return {
              ...c,
              unreadCount: 0,
              messages: messagesChanged ? nextMessages : c.messages,
              lastMessage: nextLastMessage,
            };
          })
        );
      })
      .catch(() => {})
      .finally(() => {
        inFlightReadConvRef.current.delete(convId);
      });
  }, [
    activeConversationId,
    activeConvReadTarget?.id,
    activeConvIsUnacceptedRequest,
    activeConvHasUnread,
    user.id,
    user.readReceiptsEnabled,
  ]);

  const handleReactMessage = (convId: string, messageId: string, emoji: string) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? {
              ...c,
              messages: (c.messages || []).map((m) => {
                if (m.id !== messageId) return m;
                const currentReactions = { ...(m.reactions || {}) };
                if (currentReactions[user.id] === emoji) {
                  delete currentReactions[user.id];
                } else {
                  currentReactions[user.id] = emoji;
                }
                return { ...m, reactions: currentReactions };
              }),
            }
          : c
      )
    );
    socialApi.reactMessage(convId, messageId, user.id, emoji).catch(() => {});
  };

  const handlePinMessage = async (convId: string, messageId: string, pinned: boolean) => {
    const now = Date.now();
    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? {
              ...c,
              messages: (c.messages || []).map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      isPinned: pinned,
                      pinnedBy: pinned ? user.id : undefined,
                      pinnedAt: pinned ? now : undefined,
                    }
                  : m
              ),
            }
          : c
      )
    );
    try {
      await socialApi.pinMessage(convId, messageId, user.id, pinned);
    } catch {}
  };

  const handleEpisodeCompleted = useCallback(
    (webtoonId: string, episodeId: string) => {
      const todayKey = getLocalDateKey();
      const { state } = recordChapterCompletion(
        webtoonId,
        episodeId,
        todayKey
      );
      setUser((prev) => ({
        ...prev,
        readingStreak: state,
        storiesReadCount: state.totalEpisodesCompleted,
        totalReadingSeconds: state.totalReadingSeconds,
      }));
      socialApi
        .recordReadingStreak({
          userId: userRef.current.id,
          webtoonId,
          episodeId,
          dateKey: todayKey,
        })
        .catch(() => {});
    },
    []
  );

  const handleReadingTimeTick = useCallback((deltaSeconds: number) => {
    if (deltaSeconds <= 0) return;
    const nextState = addReadingSeconds(deltaSeconds);
    setUser((prev) => ({
      ...prev,
      readingStreak: nextState,
      totalReadingSeconds: nextState.totalReadingSeconds,
    }));
    socialApi
      .recordReadingStreak({
        userId: userRef.current.id,
        deltaSeconds,
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (authStatus !== 'authenticated' || !user.id || user.id === 'user-me') return;
    setSavedAccounts(
      upsertSavedAccount({
        userId: user.id,
        username: user.username,
        name: user.name,
        avatar: user.avatar,
        isVerified: user.isVerified,
        sessionExpired: false,
      })
    );
  }, [authStatus, user.id, user.username, user.name, user.avatar, user.isVerified]);

  const handleOpenAccountSwitcher = useCallback(() => {
    setSavedAccounts(loadSavedAccounts());
    setShowAccountSwitcher(true);
  }, []);

  const handleSwitchSavedAccount = useCallback((account: SavedAccountEntry) => {
    setShowAccountSwitcher(false);
    setAuthModalMode('login');
    setAuthModalIdentifier(account.username || '');
    setSessionExpiredNotice(
      account.sessionExpired
        ? t('session_expired_reauth', 'Sign in again to continue as @{username}', {
            username: account.username || account.name,
          })
        : null
    );
    setShowAuthModal(true);
  }, [t]);

  const handleRemoveSavedAccountFromDevice = useCallback((userId: string) => {
    const next = removeSavedAccount(userId);
    setSavedAccounts(next);
    [
      `${CONVS_STORAGE_KEY}:${userId}`,
      getReadingStreakStorageKey(userId),
      ...getAccountScopedCleanupKeys(userId),
    ].forEach((k) => safeStorage.removeItem(k));
    showToast(t('account_removed_device', 'Removed from this device'), { type: 'info' });
  }, [showToast, t]);

  const handleLogout = useCallback(async () => {
    skipAutoTelegramRef.current = true;
    authGenerationRef.current += 1;
    setTelegramOnboarding(null);
    const outgoingId = userRef.current?.id;
    if (outgoingId && outgoingId !== 'user-me') {
      setSavedAccounts(markSavedAccountExpired(outgoingId, true));
    }
    hydratedUserIdRef.current = null;
    setHydratedAuthKey('');
    closeActiveWebSocket();
    try {
      await authApi.logout();
    } catch {
      clearAuthSession();
    }
    [
      USER_STORAGE_KEY,
      LEGACY_USER_STORAGE_KEY,
      POSTS_STORAGE_KEY,
      LEGACY_POSTS_STORAGE_KEY,
      STORIES_STORAGE_KEY,
      LEGACY_STORIES_STORAGE_KEY,
      REELS_STORAGE_KEY,
      LEGACY_REELS_STORAGE_KEY,
      CONVS_STORAGE_KEY,
      LEGACY_CONVS_STORAGE_KEY,
      NOTIFS_STORAGE_KEY,
      LEGACY_NOTIFS_STORAGE_KEY,
      ...(outgoingId && outgoingId !== 'user-me' ? [`${CONVS_STORAGE_KEY}:${outgoingId}`] : []),
    ].forEach((k) => safeStorage.removeItem(k));
    clearAccountRuntimeState({ wipeCreators: true, wipeFeed: true });
    resetAccountWebtoonPreferences();
    setUser({ ...GUEST_USER_SHELL });
    setSessionExpiredNotice(null);
    setAuthModalMode('login');
    setAuthModalIdentifier('');
    setAuthStatus('unauthenticated');
    openHome();
    setShowAccountSwitcher(false);
    setShowAuthModal(true);
    showToast(t('signed_out', 'Signed out'), { type: 'info' });
  }, [openHome, showToast, t, closeActiveWebSocket, clearAccountRuntimeState, resetAccountWebtoonPreferences]);

  // NOTE: Local-only sign-out + device storage cleanup; no server account deletion endpoint exists.
  // Future owner-account deletion safeguard requirement: before deleting any row from `users`,
  // block deletion (409 Conflict) while the user is the configured owner admin or owns `media_assets`
  // referenced by webtoon_series/webtoon_chapters/webtoon_chapter_panels — otherwise `media_assets`
  // ON DELETE CASCADE (migration 001) would orphan catalog rows with NULL asset references and no
  // ImageKit deletion outbox entries queued.
  const handleDeleteAccountLocal = useCallback(async () => {
    skipAutoTelegramRef.current = true;
    authGenerationRef.current += 1;
    setTelegramOnboarding(null);
    const outgoingId = userRef.current?.id;
    hydratedUserIdRef.current = null;
    setHydratedAuthKey('');
    closeActiveWebSocket();
    try {
      await authApi.logout();
    } catch {
      clearAuthSession();
    }
    [
      USER_STORAGE_KEY,
      LEGACY_USER_STORAGE_KEY,
      POSTS_STORAGE_KEY,
      STORIES_STORAGE_KEY,
      REELS_STORAGE_KEY,
      CONVS_STORAGE_KEY,
      NOTIFS_STORAGE_KEY,
      ...(outgoingId
        ? [
            getReadingStreakStorageKey(outgoingId),
            ...(outgoingId !== 'user-me' ? [`${CONVS_STORAGE_KEY}:${outgoingId}`] : []),
            ...getAccountScopedCleanupKeys(outgoingId),
          ]
        : []),
    ].forEach((k) => safeStorage.removeItem(k));
    clearAccountRuntimeState({ wipeCreators: true, wipeFeed: true });
    resetAccountWebtoonPreferences();
    setUser({ ...GUEST_USER_SHELL });
    setSessionExpiredNotice(null);
    setAuthStatus('unauthenticated');
    openHome();
    setShowAuthModal(true);
    showToast(
      t(
        'local_data_cleared_toast',
        'Signed out and cleared local data on this device. Your server account was not deleted.'
      ),
      { type: 'info' }
    );
  }, [openHome, showToast, t, closeActiveWebSocket, clearAccountRuntimeState, resetAccountWebtoonPreferences]);

  const handlePermanentAccountDeleted = useCallback(() => {
    skipAutoTelegramRef.current = true;
    authGenerationRef.current += 1;
    setTelegramOnboarding(null);
    const outgoingId = userRef.current?.id;
    hydratedUserIdRef.current = null;
    setHydratedAuthKey('');
    closeActiveWebSocket();
    clearAuthSession();
    [
      USER_STORAGE_KEY,
      LEGACY_USER_STORAGE_KEY,
      POSTS_STORAGE_KEY,
      STORIES_STORAGE_KEY,
      REELS_STORAGE_KEY,
      CONVS_STORAGE_KEY,
      NOTIFS_STORAGE_KEY,
      ...(outgoingId
        ? [
            getReadingStreakStorageKey(outgoingId),
            ...(outgoingId !== 'user-me' ? [`${CONVS_STORAGE_KEY}:${outgoingId}`] : []),
            ...getAccountScopedCleanupKeys(outgoingId),
          ]
        : []),
    ].forEach((k) => safeStorage.removeItem(k));
    clearAccountRuntimeState({ wipeCreators: true, wipeFeed: true });
    resetAccountWebtoonPreferences();
    setUser({ ...GUEST_USER_SHELL });
    setSessionExpiredNotice(null);
    setAuthStatus('unauthenticated');
    openHome();
    setShowAuthModal(true);
    showToast(
      t('account_deleted_toast', 'Your account has been permanently deleted'),
      { type: 'info' }
    );
  }, [openHome, showToast, t, closeActiveWebSocket, clearAccountRuntimeState, resetAccountWebtoonPreferences]);

  const handleDeleteMessage = async (
    convId: string,
    messageId: string,
    mode: 'delete_for_everyone' | 'delete_for_me' | 'unsend' = 'delete_for_me'
  ): Promise<{ ok: boolean; deletedForEveryone: boolean; error?: string }> => {
    const isGlobalDelete = mode === 'delete_for_everyone' || mode === 'unsend';
    const removeFromLocalState = () => {
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          const remaining = (c.messages || []).filter((m) => m.id !== messageId);
          return { ...c, messages: remaining, lastMessage: remaining[remaining.length - 1] };
        })
      );
    };

    try {
      const res = await socialApi.deleteMessage(convId, messageId, user.id, mode);
      const deletedForEveryone = isGlobalDelete && res.deletedForEveryone === true;
      if (isGlobalDelete && !deletedForEveryone) {
        return {
          ok: false,
          deletedForEveryone: false,
          error: 'Could not delete this message for the other participant',
        };
      }
      removeFromLocalState();
      return { ok: true, deletedForEveryone };
    } catch (err: any) {
      if (!isGlobalDelete) {
        removeFromLocalState();
        return { ok: true, deletedForEveryone: false };
      }
      return {
        ok: false,
        deletedForEveryone: false,
        error: err?.message || 'Unable to delete this message for everyone',
      };
    }
  };

  const handleRequestAction = async (
    convId: string,
    action: 'accept' | 'decline' | 'block' | 'spam' | 'restore'
  ) => {
    const targetConv = conversations.find((c) => c.id === convId);
    const partnerId = targetConv?.participants?.[0]?.id;

    if (action === 'accept') {
      const isViewingNow = activeConvIdRef.current === convId;
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          const msgs = (c.messages || []).map((m) =>
            isViewingNow && m.senderId !== user.id ? { ...m, status: 'read' as const } : m
          );
          return {
            ...c,
            isRequest: false,
            requestStatus: 'accepted',
            unreadCount: isViewingNow ? 0 : c.unreadCount,
            messages: msgs,
            lastMessage: msgs[msgs.length - 1] || c.lastMessage,
          };
        })
      );
      showToast('Message request accepted', { type: 'success' });
      try {
        const res = await socialApi.handleRequestAction(convId, user.id, 'accept');
        if (res?.conversation) {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    isRequest: false,
                    requestStatus: 'accepted',
                    chatStreak: res.conversation.chatStreak || c.chatStreak,
                    petState: res.conversation.petState || c.petState,
                  }
                : c
            )
          );
        }
        if (isViewingNow) {
          await socialApi.markConversationRead(convId, user.id);
        }
      } catch {}
      return;
    } else if (action === 'decline') {
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversationId === convId) setActiveConversationId('');
      showToast('Request deleted', { type: 'info' });
    } else if (action === 'spam') {
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, isRequest: true, requestStatus: 'spam' } : c))
      );
      if (activeConversationId === convId) setActiveConversationId('');
      showToast('Moved to Spam', { type: 'info' });
    } else if (action === 'restore') {
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, isRequest: true, requestStatus: 'pending' } : c))
      );
      showToast('Moved to Message requests', { type: 'info' });
    } else if (action === 'block') {
      if (partnerId) {
        handleToggleBlockUser(partnerId, true);
      }
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversationId === convId) setActiveConversationId('');
    }

    socialApi.handleRequestAction(convId, user.id, action).catch(() => {});
  };

  const handleDeleteRequests = async (
    scope: 'requests' | 'spam',
    conversationIds?: string[]
  ): Promise<boolean> => {
    try {
      const res = await socialApi.deleteMessageRequests({
        userId: user.id,
        scope,
        conversationIds,
      });
      const deletedSet = new Set(res.deletedIds || conversationIds || []);
      setConversations((prev) =>
        prev.filter((c) => {
          if (deletedSet.size > 0) return !deletedSet.has(c.id);
          if (scope === 'spam') return c.requestStatus !== 'spam';
          return !(c.isRequest && c.requestStatus !== 'accepted' && c.requestStatus !== 'spam');
        })
      );
      if (activeConversationId && deletedSet.has(activeConversationId)) {
        setActiveConversationId('');
      }
      return true;
    } catch {
      return false;
    }
  };

  const handleToggleBlockUser = (targetUserId: string, block: boolean) => {
    const currentBlocked = user.blockedUserIds || [];
    const nextBlocked = block
      ? Array.from(new Set([...currentBlocked, targetUserId]))
      : currentBlocked.filter((id) => id !== targetUserId);
    handleUpdateUserAndSync({ blockedUserIds: nextBlocked });
    socialApi.toggleBlockUser(user.id, targetUserId, block).catch(() => {});
    if (block) {
      setStories((prev) => prev.filter((s) => s.authorId !== targetUserId));
    } else {
      hydrateFromServer(user.id);
    }
  };

  const handleReportTarget = (
    targetType: 'conversation' | 'message' | 'account',
    targetId: string,
    reason: string
  ) => {
    socialApi
      .submitReport({
        reporterId: user.id,
        targetType,
        targetId,
        reason,
      })
      .catch(() => {});
  };

  const handleSendStoryReply = async (story: Story, replyText: string) => {
    const storyReplyPayload: SocialMessage['storyReply'] = {
      storyId: story.id,
      authorId: story.authorId,
      authorName: story.authorName,
      thumbnailUrl: story.thumbnailUrl || story.mediaUrl,
      storyCaption: story.caption,
    };

    try {
      const res = await socialApi.replyToStory(story.id, {
        senderId: user.id,
        senderName: user.name,
        senderUsername: user.username,
        senderAvatar: user.avatar,
        replyText,
        clientDateKey: getLocalDateKey(),
      });
      if (res.conversationId && res.message) {
        const exists = conversations.some((c) => c.id === res.conversationId);
        if (exists) {
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== res.conversationId) return c;
              const list = c.messages || [];
              if (list.some((m) => m.id === res.message.id)) return c;
              return {
                ...c,
                lastMessage: res.message,
                messages: [...list, res.message],
                chatStreak: res.chatStreak || c.chatStreak,
                petState: res.petState || c.petState,
              };
            })
          );
        } else {
          hydrateFromServer(user.id);
        }
        if (
          res.streakExtendedToday &&
          res.chatStreak &&
          res.chatStreak.currentStreak > 0 &&
          userRef.current.chatStreakNotifs !== false &&
          !isWithinQuietHours(loadQuietPrefs())
        ) {
          if (userRef.current.soundEffectsEnabled) playSubtleChime('streak');
          showToast(
            t('streak_continued_banner', '{days}-day streak continued!', {
              days: res.chatStreak.currentStreak,
            }),
            { type: 'success', durationMs: 2400 }
          );
        } else if (
          res.leveledUp &&
          res.petState &&
          userRef.current.chatStreakNotifs !== false &&
          !isWithinQuietHours(loadQuietPrefs())
        ) {
          if (userRef.current.soundEffectsEnabled) playSubtleChime('streak');
          showToast(
            t('pet_level_up_banner', '{name} reached Level {level}!', {
              name: res.petState.name,
              level: res.petState.level,
            }),
            { type: 'success', durationMs: 2400 }
          );
        }
        return;
      }
    } catch (err: any) {
      const targetConv = conversations.find((c) =>
        (c.participants || []).some((p) => p.id === story.authorId)
      );
      if (targetConv) {
        handleSendMessage(targetConv.id, replyText, undefined, storyReplyPayload);
        return;
      }
      showToast(err?.message || 'Could not send story reply', { type: 'error' });
      return;
    }

    const targetConv = conversations.find((c) =>
      (c.participants || []).some((p) => p.id === story.authorId)
    );
    if (targetConv) {
      handleSendMessage(targetConv.id, replyText, undefined, storyReplyPayload);
      return;
    }
    const creator = creators.find((c) => c.id === story.authorId);
    try {
      if (!hasAuthenticatedSession()) {
        await ensureAuthSession(user.id);
      }
      const convRes = await socialApi.createOrGetConversation({
        userId: user.id,
        targetUserId: story.authorId,
        targetUserData: {
          id: story.authorId,
          name: story.authorName || creator?.name || 'Creator',
          username: story.authorUsername || creator?.username || 'creator',
          avatar: story.authorAvatar || creator?.avatar || '',
          isVerified: story.authorVerified ?? creator?.isVerified,
        },
      });
      if (convRes.conversation) {
        setConversations((prev) =>
          prev.some((c) => c.id === convRes.conversation.id) ? prev : [convRes.conversation, ...prev]
        );
        handleSendMessage(convRes.conversation.id, replyText, undefined, storyReplyPayload);
        return;
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not send story reply', { type: 'error' });
    }
  };

  const handleCreateGroupConversation = async (title: string, memberIds: string[]) => {
    try {
      const res = await socialApi.createOrGetConversation({
        userId: user.id,
        title,
        participantIds: memberIds,
      });
      if (res.conversation) {
        setConversations((prev) => [res.conversation, ...prev]);
        setActiveConversationId(res.conversation.id);
        openMessages(res.conversation.id);
        showToast(`Created "${title}"`, { type: 'success' });
        return;
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not create conversation', { type: 'error' });
      return;
    }
    showToast('Could not create conversation', { type: 'error' });
  };

  const handleStartConversationWithUser = async (
    targetUserId: string,
    targetUserData?: (Partial<User> & { id: string; name: string; username: string; avatar: string; isVerified?: boolean }) | null
  ) => {
    if (!targetUserId || targetUserId === 'me' || targetUserId === user.id) {
      return;
    }

    const resolvedTarget = resolvePublicUser({
      userId: targetUserId,
      partialUser: targetUserData,
      currentUser: user,
      creators,
      posts,
      stories,
      conversations,
      webtoons: liveWebtoonItems,
    });

    if ((user.blockedUserIds || []).includes(resolvedTarget.id)) {
      showToast(`Unblock ${resolvedTarget.name} before sending a message`, { type: 'info' });
      return;
    }

    if (resolvedTarget.allowMessagesFrom === 'nobody') {
      showToast(`${resolvedTarget.name} does not accept direct messages`, { type: 'info' });
      return;
    }

    let conv = conversations.find((c) =>
      c.type === 'direct' &&
      (c.participants || []).some(
        (p) =>
          p.id === resolvedTarget.id ||
          (resolvedTarget.username && p.username === resolvedTarget.username)
      )
    );

    if (!conv) {
      const userData = {
        id: resolvedTarget.id,
        name: resolvedTarget.name,
        username: resolvedTarget.username,
        avatar: resolvedTarget.avatar,
        isVerified: resolvedTarget.isVerified,
      };
      try {
        const res = await socialApi.createOrGetConversation({
          userId: user.id,
          targetUserId: resolvedTarget.id,
          targetUserData: userData,
        });
        if (res.conversation) {
          conv = res.conversation;
          setConversations((prev) =>
            prev.some((c) => c.id === conv!.id) ? prev : [conv!, ...prev]
          );
        }
      } catch (err: any) {
        showToast(err?.message || 'Could not start conversation', { type: 'error' });
        return;
      }

      if (!conv) {
        showToast('Could not start conversation', { type: 'error' });
        return;
      }
    }

    setActiveConversationId(conv.id);
    openMessages(conv.id);
  };

  const handleMarkAllNotifsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    if (hasAuthenticatedSession()) {
      socialApi.markNotificationsRead().catch(() => {});
    }
  };

  const handleNotificationClick = (notif: NotificationItem) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
    );
    if (hasAuthenticatedSession()) {
      socialApi.markNotificationsRead([notif.id]).catch(() => {});
    }
    setShowNotificationsModal(false);

    if (notif.type === 'message') {
      const matchedConv = conversations.find(
        (c) =>
          (notif.targetId && c.id === notif.targetId) ||
          (c.type === 'direct' &&
            notif.actorId &&
            (c.participants || []).some((p) => p.id === notif.actorId))
      );
      if (matchedConv) {
        setActiveConversationId(matchedConv.id);
        openMessages(matchedConv.id);
      } else if (notif.actorId) {
        const actor = creators.find((c) => c.id === notif.actorId);
        handleStartConversationWithUser(
          notif.actorId,
          actor || {
            id: notif.actorId,
            name: notif.actorName,
            username: notif.actorUsername || notif.actorName.toLowerCase().replace(/\s+/g, '_'),
            avatar: notif.actorAvatar,
            isVerified: notif.actorVerified,
          }
        );
      } else {
        openMessages();
      }
    } else if (notif.targetType === 'post') {
      openHome();
    } else if (notif.actorId && notif.actorId !== 'system' && notif.type !== 'system') {
      const actor = creators.find((c) => c.id === notif.actorId);
      openProfile(
        notif.actorId === user.id ? 'me' : notif.actorId,
        actor || {
          id: notif.actorId,
          name: notif.actorName,
          username:
            notif.actorUsername || notif.actorName.toLowerCase().replace(/\s+/g, '_'),
          avatar: notif.actorAvatar,
          isVerified: notif.actorVerified,
        }
      );
    }
  };

  const unreadNotifsCount = useMemo(
    () => (isNotifsMuted ? 0 : notifications.filter((n) => !n.isRead).length),
    [isNotifsMuted, notifications]
  );
  const unreadMessagesCount = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unreadCount, 0),
    [conversations]
  );
  const activeCommentPost = useMemo(
    () => (activeCommentPostId ? posts.find((p) => p.id === activeCommentPostId) : undefined),
    [posts, activeCommentPostId]
  );

  const isMyProfileRoute =
    currentRoute.type === 'profile' &&
    (currentRoute.userId === 'me' || currentRoute.userId === user.id);

  const isDeepScreen =
    currentRoute.type === 'book' ||
    currentRoute.type === 'chapter' ||
    currentRoute.type === 'settings' ||
    currentRoute.type === 'studio' ||
    (currentRoute.type === 'profile' && !isMyProfileRoute) ||
    (currentRoute.type === 'messages' && !!(currentRoute.conversationId || activeConversationId));

  const showHomeTab = currentRoute.type === 'home';
  const showMessagesTab = currentRoute.type === 'messages';
  const showDiscoverTab = currentRoute.type === 'discover';
  const showPulseTab = currentRoute.type === 'pulse';
  const showMyProfileTab = isMyProfileRoute;

  const isHomeVisible = showHomeTab && !isDeepScreen;
  const isDiscoverVisible = showDiscoverTab && !isDeepScreen;
  const isPulseVisible = showPulseTab && !isDeepScreen;
  const isProfileVisible = showMyProfileTab && !isDeepScreen;

  const isGroupedScreen =
    authStatus === 'unauthenticated' ||
    showAuthModal ||
    showNotificationsModal ||
    showEditProfileModal;

  useEffect(() => {
    const isLight = effectiveTheme === 'light';
    const canvasColor = isLight ? (isGroupedScreen ? '#F2F2F7' : '#FFFFFF') : '#000000';
    if (isGroupedScreen) {
      document.documentElement.setAttribute('data-grouped-canvas', 'true');
    } else {
      document.documentElement.removeAttribute('data-grouped-canvas');
    }
    document.documentElement.style.backgroundColor = canvasColor;
    document.body.style.backgroundColor = canvasColor;
    const rootEl = document.getElementById('root');
    if (rootEl) {
      rootEl.style.backgroundColor = canvasColor;
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', canvasColor);
    }
  }, [effectiveTheme, isGroupedScreen]);

  useEffect(() => {
    setMountedLazy((prev) => {
      const next = {
        messages: prev.messages || showMessagesTab,
        discover: prev.discover || showDiscoverTab,
        pulse: prev.pulse || showPulseTab,
        profile: prev.profile || showMyProfileTab,
        storyCreator: prev.storyCreator || showStoryCreatorModal,
        create: prev.create || showCreateModal,
        notifications: prev.notifications || showNotificationsModal,
        editProfile: prev.editProfile || showEditProfileModal,
        report: prev.report || Boolean(reportingTargetId),
      };
      if (
        next.messages === prev.messages &&
        next.discover === prev.discover &&
        next.pulse === prev.pulse &&
        next.profile === prev.profile &&
        next.storyCreator === prev.storyCreator &&
        next.create === prev.create &&
        next.notifications === prev.notifications &&
        next.editProfile === prev.editProfile &&
        next.report === prev.report
      ) {
        return prev;
      }
      return next;
    });
  }, [
    showMessagesTab,
    showDiscoverTab,
    showPulseTab,
    showMyProfileTab,
    showStoryCreatorModal,
    showCreateModal,
    showNotificationsModal,
    showEditProfileModal,
    reportingTargetId,
  ]);

  const myArchiveStories = useMemo(
    () => (archiveStories.length > 0 ? archiveStories : stories.filter((s) => s.authorId === user.id)),
    [archiveStories, stories, user.id]
  );

  const handleToggleTheme = useCallback(() => {
    setUser((prev) => {
      const currentEffective =
        prev.theme === 'light'
          ? 'light'
          : prev.theme === 'dark'
          ? 'dark'
          : (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches)
          ? 'dark'
          : 'light';
      return {
        ...prev,
        theme: currentEffective === 'light' ? 'dark' : 'light',
      };
    });
  }, []);

  const handleOpenCreateModal = useCallback(() => setShowCreateModal(true), []);
  const handleOpenStoryCreatorModal = useCallback(() => setShowStoryCreatorModal(true), []);
  const handleOpenNotificationsModal = useCallback(() => setShowNotificationsModal(true), []);
  const handleOpenEditProfileModal = useCallback(() => setShowEditProfileModal(true), []);
  const handleOpenCommentsModal = useCallback((postId: string) => setActiveCommentPostId(postId), []);
  const handleOpenUserProfileRoute = useCallback(
    (u: User) => openProfile(u.id === userRef.current.id ? 'me' : u.id, u),
    [openProfile]
  );
  const handleSelectConversationRoute = useCallback(
    (cId: string) => {
      setActiveConversationId(cId);
      openMessages(cId);
    },
    [openMessages]
  );
  const handleMessagesBackToList = useCallback(() => {
    setActiveConversationId('');
    if (canGoBack) {
      goBack();
    } else {
      openMessages();
    }
  }, [canGoBack, goBack, openMessages]);
  const handleOpenBookCanonical = useCallback(
    (bookId: string, ep?: number) => openBook(getCanonicalWebtoonId(bookId), ep),
    [openBook]
  );
  const handleOpenChapterCanonical = useCallback(
    (chId: string, bookId?: string, ep?: number) =>
      openChapter(chId, bookId ? getCanonicalWebtoonId(bookId) : undefined, ep),
    [openChapter]
  );
  const handleForwardMessageOpen = useCallback((msg: SocialMessage) => setMessageToForward(msg), []);
  const handleOpenReportModal = useCallback((targetId: string) => setReportingTargetId(targetId), []);
  const handleOpenProfileHighlight = useCallback(
    (hl: StoryHighlight) => {
      const pool = [...stories, ...archiveStories];
      const hlStories = (hl.storyIds || [])
        .map((id) => pool.find((s) => s.id === id))
        .filter(Boolean) as Story[];
      if (hlStories.length > 0) {
        setActiveStoryAuthorId(null);
        setActiveHighlightPlayback({ highlight: hl, stories: hlStories });
      } else {
        showToast('No stories in this highlight yet', { type: 'info' });
      }
    },
    [stories, archiveStories, showToast]
  );
  const handleOpenArchivedStory = useCallback((st: Story) => {
    setActiveStoryAuthorId(null);
    setActiveHighlightPlayback({
      highlight: {
        id: `arch-${st.id}`,
        ownerId: userRef.current.id,
        title: 'Story Archive',
        coverImage: st.thumbnailUrl || st.mediaUrl,
        storyIds: [st.id],
        createdAt: st.createdAt,
      },
      stories: [st],
    });
  }, []);
  const handleBottomNavTabChange = useCallback(
    (tab: NavDestination) => {
      if (tab === navActiveTab && !isDeepScreen) {
        const container =
          tab === 'home'
            ? homeScrollRef.current
            : tab === 'discover'
            ? discoverScrollRef.current
            : tab === 'pulse'
            ? pulseScrollRef.current
            : tab === 'profile'
            ? profileScrollRef.current
            : null;
        if (container && container.scrollTop > 24) {
          const reducedMotion =
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          triggerHaptic('light');
          container.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
        }
        return;
      }
      if (tab === 'home') {
        openHome();
      } else if (tab === 'discover') {
        openDiscover();
      } else if (tab === 'messages') {
        setActiveConversationId('');
        openMessages();
      } else if (tab === 'pulse') {
        openPulse();
      } else if (tab === 'profile') {
        openProfile('me');
      }
    },
    [navActiveTab, isDeepScreen, openHome, openDiscover, openMessages, openPulse, openProfile]
  );

  // Restore saved tab scrollTop whenever switching back to a tab
  React.useLayoutEffect(() => {
    if (isHomeVisible && homeScrollRef.current) {
      const y = tabScrollTopRef.current.home;
      homeScrollRef.current.scrollTop = y;
      requestAnimationFrame(() => {
        if (homeScrollRef.current) homeScrollRef.current.scrollTop = y;
      });
    }
  }, [isHomeVisible]);

  React.useLayoutEffect(() => {
    if (isDiscoverVisible && discoverScrollRef.current) {
      const y = tabScrollTopRef.current.discover;
      discoverScrollRef.current.scrollTop = y;
      requestAnimationFrame(() => {
        if (discoverScrollRef.current) discoverScrollRef.current.scrollTop = y;
      });
    }
  }, [isDiscoverVisible]);

  React.useLayoutEffect(() => {
    if (isPulseVisible && pulseScrollRef.current) {
      const y = tabScrollTopRef.current.pulse;
      pulseScrollRef.current.scrollTop = y;
      requestAnimationFrame(() => {
        if (pulseScrollRef.current) pulseScrollRef.current.scrollTop = y;
      });
    }
  }, [isPulseVisible]);

  React.useLayoutEffect(() => {
    if (isProfileVisible && profileScrollRef.current) {
      const y = tabScrollTopRef.current.profile;
      profileScrollRef.current.scrollTop = y;
      requestAnimationFrame(() => {
        if (profileScrollRef.current) profileScrollRef.current.scrollTop = y;
      });
    }
  }, [isProfileVisible]);

  return (
    <MotionConfig reducedMotion={user.reduceMotion ? 'always' : 'user'}>
    <div
      className={`min-h-app-screen h-app-screen w-full flex flex-col overflow-hidden ${
        isGroupedScreen ? 'bg-[#F2F2F7] dark:bg-black' : 'bg-white dark:bg-black'
      }`}
    >
      <EnmmoeIntro isDark={effectiveTheme === 'dark'} reduceMotion={Boolean(user.reduceMotion)} />

      {authStatus === 'checking' ? (
        <div className="h-app-screen w-full flex flex-col items-center justify-center bg-white dark:bg-black text-black dark:text-white px-6">
          <EnmmoeLogo height={40} ariaLabel="enmmoe" />
        </div>
      ) : authStatus === 'error' ? (
        <div
          id="enmmoe-auth-retry"
          className="h-app-screen w-full flex flex-col items-center justify-center px-6 bg-white dark:bg-black text-black dark:text-white"
        >
          <div className="flex flex-col items-center text-center max-w-sm space-y-3">
            <EnmmoeLogo height={40} ariaLabel="enmmoe" />
            <p className="text-[15px] text-[#636366] dark:text-[#98989D]">
              {authErrorMessage ||
                t(
                  'auth_connection_error',
                  'Could not verify your session due to a connection issue. Please try again.'
                )}
            </p>
            <button
              id="enmmoe-auth-retry-btn"
              type="button"
              onClick={() => {
                setAuthErrorMessage(null);
                setAuthStatus('checking');
                setAuthRetryNonce((prev) => prev + 1);
              }}
              className="mt-2 min-h-[44px] px-6 rounded-2xl bg-[#0A84FF] text-white text-[15px] font-semibold ios-press cursor-pointer"
            >
              {t('try_again', 'Try Again')}
            </button>
          </div>
        </div>
      ) : authStatus === 'unauthenticated' ? (
        <div
          id="enmmoe-auth-gate"
          className="h-app-screen w-full flex flex-col items-center justify-center px-6 bg-white dark:bg-black text-black dark:text-white relative overflow-hidden"
        >
          <div className="flex flex-col items-center text-center max-w-sm space-y-3">
            <EnmmoeLogo height={42} ariaLabel="enmmoe" />
            <p className="text-[15px] text-[#636366] dark:text-[#98989D]">
              {t(
                'auth_gate_subtitle',
                'Sign in or create an account to read webtoons, follow creators, and message friends'
              )}
            </p>
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="mt-2 min-h-[44px] px-6 rounded-2xl bg-[#0A84FF] text-white text-[15px] font-semibold ios-press cursor-pointer"
            >
              {t('continue_to_sign_in', 'Continue to Sign In')}
            </button>
          </div>
          <ChunkErrorBoundary
            fallbackTitle={t('sign_in', 'Sign In')}
            onRetry={() => AuthModal.reset()}
            className="fixed inset-0 z-50 bg-white dark:bg-[#000000]"
          >
            <Suspense fallback={null}>
              <AuthModal
                isOpen={true}
                dismissible={false}
                initialMode={sessionExpiredNotice ? 'login' : 'signup'}
                sessionExpiredMessage={sessionExpiredNotice || undefined}
                telegramOnboarding={telegramOnboarding}
                onClearTelegramOnboarding={() => setTelegramOnboarding(null)}
                onClose={() => {}}
                onSuccess={(newUser) => {
                  skipAutoTelegramRef.current = false;
                  authGenerationRef.current += 1;
                  closeActiveWebSocket();
                  setTelegramOnboarding(null);
                  hydratedUserIdRef.current = null;
                  setHydratedAuthKey('');
                  clearAccountRuntimeState({ wipeCreators: true, wipeFeed: IS_PRODUCTION_BUILD });
                  setActiveReadingStreakUserId(newUser.id);
                  applyAccountWebtoonPreferences(newUser.id);
                  const scopedStreak = loadReadingStreakState(newUser.id);
                  const quietPrefs = loadQuietPrefs();
                  const convKey =
                    newUser.id === 'user-me' ? CONVS_STORAGE_KEY : `${CONVS_STORAGE_KEY}:${newUser.id}`;
                  const nextCached = IS_PRODUCTION_BUILD
                    ? []
                    : safeStorage.getJSON<SocialConversation[]>(convKey, []);
                  conversationsOwnerRef.current = newUser.id;
                  setConversations(Array.isArray(nextCached) ? nextCached : []);
                  setUser({
                    ...GUEST_USER_SHELL,
                    ...newUser,
                    readingStreak: scopedStreak,
                    storiesReadCount: scopedStreak.totalEpisodesCompleted,
                    totalReadingSeconds: scopedStreak.totalReadingSeconds,
                    savedPostIds: Array.from(
                      new Set([...(newUser.savedPostIds || []), ...loadSavedPostIds(newUser.id)])
                    ),
                    showcasedAchievementIds:
                      newUser.showcasedAchievementIds && newUser.showcasedAchievementIds.length > 0
                        ? newUser.showcasedAchievementIds
                        : loadPinnedAchievementIds(newUser.id),
                    quietHoursEnabled: quietPrefs.quietHoursEnabled,
                    quietHoursStart: quietPrefs.quietHoursStart,
                    quietHoursEnd: quietPrefs.quietHoursEnd,
                    readingStreakNotifs: quietPrefs.readingStreakNotifs,
                    chatStreakNotifs: quietPrefs.chatStreakNotifs,
                    soundEffectsEnabled: quietPrefs.soundEffectsEnabled,
                    hapticsEnabled: quietPrefs.hapticsEnabled,
                    reduceMotion: quietPrefs.reduceMotion,
                    reduceTransparency: quietPrefs.reduceTransparency,
                    showStreakBadges: quietPrefs.showStreakBadges,
                    textSize: quietPrefs.textSize ?? 'default',
                    notificationPrefs: loadNotificationPrefs(),
                    mediaPrefs: loadMediaPrefs(),
                  });
                  setSessionExpiredNotice(null);
                  setAuthStatus('authenticated');
                  setAuthEpoch((prev) => prev + 1);
                  setShowAuthModal(false);
                }}
              />
            </Suspense>
          </ChunkErrorBoundary>
        </div>
      ) : (
      <div
        id="enmmoe-app-root"
        className={`h-app-screen w-full flex flex-col overflow-hidden relative font-sans select-none text-black dark:text-white ${
          isGroupedScreen ? 'bg-[#F2F2F7] dark:bg-black' : 'bg-white dark:bg-black'
        }`}
      >
        {isOffline && <OfflineBanner onRetry={() => window.location.reload()} />}

        {/* Persistent Tab Panels + Overlay Stack */}
        <main className="flex-1 min-h-0 w-full relative flex flex-col overflow-hidden">
          {/* TAB 1: HOME (Stories, X-style Posts, Shared Media & 3D Game World; kept mounted to preserve scroll & state) */}
          <div
            ref={homeScrollRef}
            onScroll={(e) => {
              if (isHomeVisible) {
                tabScrollTopRef.current.home = e.currentTarget.scrollTop;
              }
            }}
            style={isHomeVisible ? { touchAction: 'pan-y' } : undefined}
            className={
              isHomeVisible
                ? 'flex-1 h-full min-h-0 w-full overflow-y-auto overflow-x-hidden overscroll-y-contain [-webkit-overflow-scrolling:touch]'
                : 'hidden'
            }
            aria-hidden={!showHomeTab}
          >
            <PulseView
              currentUser={user}
              stories={stories}
              posts={posts}
              onUpdateUser={handleUpdateUserAndSync}
              onPublishStory={handlePublishStory}
              onPublishPost={handlePublishPost}
              onOpenStory={handleOpenStoryAtIndex}
              onOpenAuthorStory={handleOpenAuthorStory}
              onOpenCreate={handleOpenCreateModal}
              onOpenCreateStory={handleOpenStoryCreatorModal}
              onOpenNotifications={handleOpenNotificationsModal}
              unreadNotificationsCount={unreadNotifsCount}
              onReactPost={handleReactPost}
              onOpenComments={handleOpenCommentsModal}
              onToggleSave={handleToggleSavePost}
              onToggleRepost={handleToggleRepost}
              onVotePoll={handleVotePoll}
              onOpenUserProfile={handleOpenUserProfileRoute}
            />
          </div>

          {/* TAB 2: MESSAGES (Lazy-mounted on first visit, then kept mounted to preserve scroll & draft state) */}
          <div
            className={
              showMessagesTab
                ? 'flex-1 min-h-0 w-full flex flex-col overflow-hidden'
                : 'hidden'
            }
            aria-hidden={!showMessagesTab}
          >
            {(mountedLazy.messages || showMessagesTab) && (
              <ChunkErrorBoundary
                fallbackTitle={t('nav_messages', 'Messages')}
                isActive={showMessagesTab}
                onRetry={() => {
                  prefetchedRouteKeys.delete('messages');
                  MessagesHubView.reset();
                }}
                onDismiss={openHome}
                className="flex-1 min-h-0 w-full bg-white dark:bg-black"
              >
                <Suspense fallback={<MessagesRouteSkeleton />}>
                  <MessagesHubView
                    currentUser={user}
                    conversations={conversations}
                    creators={creators}
                    stories={stories}
                    activeConversationId={
                      currentRoute.type === 'messages'
                        ? currentRoute.conversationId || ''
                        : activeConversationId
                    }
                    onSelectConversation={handleSelectConversationRoute}
                    onStartNewConversation={handleStartConversationWithUser}
                    onOpenStory={handleOpenStoryAtIndex}
                    onOpenAuthorStory={handleOpenAuthorStory}
                    onOpenCreateStory={handleOpenStoryCreatorModal}
                    onSendMessage={handleSendMessage}
                    onRetryMessage={handleRetryMessage}
                    onReactMessage={handleReactMessage}
                    onPinMessage={handlePinMessage}
                    onDeleteMessage={handleDeleteMessage}
                    onForwardMessage={handleForwardMessageOpen}
                    onBackToList={handleMessagesBackToList}
                    onUserTyping={handleUserTyping}
                    onToggleFollow={handleToggleFollow}
                    onRequestAction={handleRequestAction}
                    onDeleteRequests={handleDeleteRequests}
                    onToggleBlockUser={handleToggleBlockUser}
                    onReportTarget={handleReportTarget}
                    onUpdatePrivacy={handleUpdateUserAndSync}
                    onCreateGroupConversation={handleCreateGroupConversation}
                    onInteractWithPet={handleInteractWithChatPet}
                    onInteractWithCompanionPet={handleInteractWithCompanionPet}
                    onOpenUserProfile={handleOpenUserProfileRoute}
                    isTabActive={showMessagesTab && !isDeepScreen}
                  />
                </Suspense>
              </ChunkErrorBoundary>
            )}
          </div>

          {/* TAB 3: SEARCH / DISCOVER (Kept mounted to preserve filters & query) */}
          <div
            ref={discoverScrollRef}
            onScroll={(e) => {
              if (isDiscoverVisible) {
                tabScrollTopRef.current.discover = e.currentTarget.scrollTop;
              }
            }}
            className={
              isDiscoverVisible
                ? 'flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden'
                : 'hidden'
            }
            aria-hidden={!showDiscoverTab}
          >
            {(mountedLazy.discover || showDiscoverTab) && (
              <ChunkErrorBoundary
                fallbackTitle={t('nav_discover', 'Search')}
                isActive={showDiscoverTab}
                onRetry={() => {
                  prefetchedRouteKeys.delete('discover');
                  DiscoverView.reset();
                }}
                onDismiss={openHome}
                className="min-h-full w-full bg-white dark:bg-black"
              >
                <Suspense
                  fallback={
                    <div className="px-4 py-4">
                      <SearchSkeleton />
                    </div>
                  }
                >
                  <DiscoverView
                    currentUser={user}
                    creators={creators}
                    posts={posts}
                    reels={reels}
                    subscribedWebtoons={subscribedWebtoons}
                    onToggleSubscribe={handleToggleSubscribeWebtoon}
                    likedWebtoons={likedWebtoons}
                    onToggleLike={handleToggleLikeWebtoon}
                    externalSearchTrigger={discoverSearchTagTrigger}
                    onBackFromExternalTag={() => {
                      if (canGoBack) {
                        goBack();
                      }
                    }}
                    onToggleFollow={handleToggleFollow}
                    onOpenReel={openPulse}
                    onOpenWebtoon={(w) =>
                      openBook(w.isLiveCatalog ? w.id : getCanonicalWebtoonId(w.id))
                    }
                    onOpenUserProfile={handleOpenUserProfileRoute}
                  />
                </Suspense>
              </ChunkErrorBoundary>
            )}
          </div>

          {/* TAB 4: ENMMOE+ (Featured Series, Continue Reading & Webtoon Feed; kept mounted to preserve scroll & state) */}
          <div
            ref={pulseScrollRef}
            onScroll={(e) => {
              if (isPulseVisible) {
                tabScrollTopRef.current.pulse = e.currentTarget.scrollTop;
              }
            }}
            style={isPulseVisible ? { touchAction: 'pan-y' } : undefined}
            className={
              isPulseVisible
                ? 'flex-1 h-full min-h-0 w-full overflow-y-auto overflow-x-hidden overscroll-y-contain [-webkit-overflow-scrolling:touch]'
                : 'hidden'
            }
            aria-hidden={!showPulseTab}
          >
            {(mountedLazy.pulse || showPulseTab) && (
              <ChunkErrorBoundary
                fallbackTitle="enmmoe+"
                isActive={showPulseTab}
                onRetry={() => {
                  prefetchedRouteKeys.delete('pulse');
                  HomeFeedView.reset();
                }}
                onDismiss={openHome}
                className="min-h-full w-full bg-white dark:bg-black"
              >
                <Suspense fallback={<HomeFeedSkeleton />}>
                  <HomeFeedView
                    currentUser={user}
                    onToggleTheme={handleToggleTheme}
                    onOpenBook={handleOpenBookCanonical}
                    onOpenChapter={handleOpenChapterCanonical}
                    onOpenUserProfile={handleOpenUserProfileRoute}
                    onOpenNotifications={handleOpenNotificationsModal}
                    onOpenGame={() => setGameOpen(true)}
                    unreadNotificationsCount={unreadNotifsCount}
                    subscribedWebtoons={subscribedWebtoons}
                    onToggleSubscribe={handleToggleSubscribeWebtoon}
                    likedWebtoons={likedWebtoons}
                    onToggleLike={handleToggleLikeWebtoon}
                    isActive={isPulseVisible}
                  />
                </Suspense>
              </ChunkErrorBoundary>
            )}
          </div>

          {/* TAB 4: OWN PROFILE (Kept mounted to preserve segment tab & scroll) */}
          <div
            ref={profileScrollRef}
            onScroll={(e) => {
              if (isProfileVisible) {
                tabScrollTopRef.current.profile = e.currentTarget.scrollTop;
              }
            }}
            className={
              isProfileVisible
                ? 'flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden'
                : 'hidden'
            }
            aria-hidden={!showMyProfileTab}
          >
            {(mountedLazy.profile || showMyProfileTab) && (
              <ChunkErrorBoundary
                fallbackTitle={t('nav_profile', 'Profile')}
                isActive={showMyProfileTab}
                onRetry={() => {
                  prefetchedRouteKeys.delete('profile');
                  ProfileView.reset();
                }}
                onDismiss={openHome}
                className="min-h-full w-full bg-white dark:bg-black"
              >
                <Suspense fallback={<ProfileSkeleton />}>
                  <ProfileView
                    currentUser={user}
                    creators={creators}
                    profileUser={null}
                    posts={posts}
                    reels={reels}
                    subscribedWebtoons={subscribedWebtoons}
                    onToggleSubscribe={handleToggleSubscribeWebtoon}
                    likedWebtoons={likedWebtoons}
                    onToggleLikeWebtoon={handleToggleLikeWebtoon}
                    highlights={highlights}
                    archiveStories={myArchiveStories}
                    onOpenHighlight={handleOpenProfileHighlight}
                    onSaveHighlight={handleSaveHighlight}
                    onDeleteHighlight={handleDeleteHighlight}
                    onOpenArchivedStory={handleOpenArchivedStory}
                    isActive={isProfileVisible}
                    showBackButton={false}
                    onBack={goBack}
                    onOpenSettings={openSettings}
                    onOpenAccountSwitcher={handleOpenAccountSwitcher}
                    onDeleteAccount={handleDeleteAccountLocal}
                    onOpenEditProfile={handleOpenEditProfileModal}
                    onReactPost={handleReactPost}
                    onOpenComments={handleOpenCommentsModal}
                    onToggleSave={handleToggleSavePost}
                    onToggleRepost={handleToggleRepost}
                    onToggleFollow={handleToggleFollow}
                    onSendMessage={(targetUserId) => {
                      handleStartConversationWithUser(targetUserId, null);
                    }}
                    onVotePoll={handleVotePoll}
                    onOpenReportModal={handleOpenReportModal}
                    onReportAccount={(targetUserId, reason) =>
                      handleReportTarget('account', targetUserId, reason)
                    }
                    onToggleBlockUser={handleToggleBlockUser}
                    onUpdateUser={handleUpdateUserAndSync}
                    onOpenBook={handleOpenBookCanonical}
                    onOpenUserProfile={handleOpenUserProfileRoute}
                  />
                </Suspense>
              </ChunkErrorBoundary>
            )}
          </div>

          {/* PUSHED SCREENS WITH SMOOTH FORWARD/BACK TRANSITIONS */}
          <AnimatePresence>
            {currentRoute.type === 'settings' && (
              <motion.div
                key="route-settings"
                initial={getRoutePushInitial(isRtl)}
                animate={{ x: 0, opacity: 1 }}
                exit={getRoutePushExit(isRtl)}
                transition={IOS_TRANSITION_ROUTE}
                className="absolute inset-0 z-20 overflow-y-auto bg-[#FFFFFF] dark:bg-[#000000]"
              >
                <ChunkErrorBoundary
                  fallbackTitle={t('settings_title', 'Settings')}
                  onRetry={() => {
                    prefetchedRouteKeys.delete('settings');
                    SettingsView.reset();
                  }}
                  onDismiss={goBack}
                  className="min-h-full bg-[#FFFFFF] dark:bg-[#000000]"
                >
                  <Suspense fallback={<SettingsRouteSkeleton />}>
                    <SettingsView
                      currentUser={user}
                      creators={creators}
                      posts={posts}
                      onBack={goBack}
                      onUpdateUser={handleUpdateUserAndSync}
                      onToggleBlockUser={handleToggleBlockUser}
                      onToggleSavePost={handleToggleSavePost}
                      onDeleteAccount={handleDeleteAccountLocal}
                      onPermanentAccountDeleted={handlePermanentAccountDeleted}
                      onOpenAuthModal={() => {
                        setAuthModalMode('login');
                        setAuthModalIdentifier('');
                        setShowAuthModal(true);
                      }}
                      onOpenAccountSwitcher={handleOpenAccountSwitcher}
                      onLogout={handleLogout}
                      onOpenEditProfile={handleOpenEditProfileModal}
                      onOpenStudio={() => openStudio()}
                    />
                  </Suspense>
                </ChunkErrorBoundary>
              </motion.div>
            )}

            {currentRoute.type === 'studio' && (
              <motion.div
                key="route-studio"
                initial={getRoutePushInitial(isRtl)}
                animate={{ x: 0, opacity: 1 }}
                exit={getRoutePushExit(isRtl)}
                transition={IOS_TRANSITION_ROUTE}
                className="absolute inset-0 z-30 overflow-y-auto bg-white dark:bg-black"
              >
                <EdgeSwipeBack onBack={goBack}>
                  <ChunkErrorBoundary
                    fallbackTitle={t('studio_title', 'Publishing Studio')}
                    onRetry={() => {
                      prefetchedRouteKeys.delete('studio');
                      AdminPublishingStudio.reset();
                    }}
                    onDismiss={goBack}
                    className="min-h-full bg-white dark:bg-black"
                  >
                    <Suspense fallback={<SettingsRouteSkeleton />}>
                      <AdminPublishingStudio
                        onBack={goBack}
                        initialSeriesId={currentRoute.seriesId}
                        initialChapterId={currentRoute.chapterId}
                        theme={effectiveTheme}
                      />
                    </Suspense>
                  </ChunkErrorBoundary>
                </EdgeSwipeBack>
              </motion.div>
            )}

            {currentRoute.type === 'profile' && !isMyProfileRoute && (() => {
              const profileTargetUser = resolvePublicUser({
                userId: currentRoute.userId,
                partialUser: currentRoute.user,
                currentUser: user,
                creators,
                posts,
                stories,
                conversations,
                webtoons: liveWebtoonItems,
              });
              return (
                <motion.div
                  key={`route-profile-${currentRoute.userId}`}
                  ref={(el) => {
                    if (el) {
                      const saved = getViewState<number>(`route-scroll-${currentRoute.userId}`) ?? 0;
                      if (saved > 0 && el.scrollTop !== saved) {
                        el.scrollTop = saved;
                        requestAnimationFrame(() => {
                          el.scrollTop = saved;
                        });
                      }
                    }
                  }}
                  onScroll={(e) => {
                    saveViewState(`route-scroll-${currentRoute.userId}`, e.currentTarget.scrollTop);
                  }}
                  initial={getRoutePushInitial(isRtl)}
                  animate={{ x: 0, opacity: 1 }}
                  exit={getRoutePushExit(isRtl)}
                  transition={IOS_TRANSITION_ROUTE}
                  className="absolute inset-0 z-20 overflow-y-auto overflow-x-hidden bg-white dark:bg-black"
                >
                  <EdgeSwipeBack onBack={goBack}>
                    <ChunkErrorBoundary
                      fallbackTitle={t('nav_profile', 'Profile')}
                      resetKey={currentRoute.userId}
                      onRetry={() => {
                        prefetchedRouteKeys.delete('profile');
                        ProfileView.reset();
                      }}
                      onDismiss={goBack}
                      className="min-h-full bg-white dark:bg-black"
                    >
                      <Suspense fallback={<ProfileSkeleton />}>
                        <ProfileView
                          currentUser={user}
                          creators={creators}
                          profileUser={profileTargetUser}
                          posts={posts}
                          reels={reels}
                          subscribedWebtoons={subscribedWebtoons}
                          onToggleSubscribe={handleToggleSubscribeWebtoon}
                          likedWebtoons={likedWebtoons}
                          onToggleLikeWebtoon={handleToggleLikeWebtoon}
                          highlights={highlights}
                          onOpenHighlight={handleOpenProfileHighlight}
                          showBackButton={true}
                          onBack={goBack}
                          onOpenSettings={openSettings}
                          onOpenEditProfile={handleOpenEditProfileModal}
                          onReactPost={handleReactPost}
                          onOpenComments={handleOpenCommentsModal}
                          onToggleSave={handleToggleSavePost}
                          onToggleRepost={handleToggleRepost}
                          onToggleFollow={handleToggleFollow}
                          onSendMessage={(targetUserId) => {
                            handleStartConversationWithUser(targetUserId, profileTargetUser);
                          }}
                          onVotePoll={handleVotePoll}
                          onOpenReportModal={handleOpenReportModal}
                          onReportAccount={(targetUserId, reason) =>
                            handleReportTarget('account', targetUserId, reason)
                          }
                          onToggleBlockUser={handleToggleBlockUser}
                          onUpdateUser={handleUpdateUserAndSync}
                          onOpenBook={handleOpenBookCanonical}
                          onOpenUserProfile={handleOpenUserProfileRoute}
                        />
                      </Suspense>
                    </ChunkErrorBoundary>
                  </EdgeSwipeBack>
                </motion.div>
              );
            })()}
          </AnimatePresence>

          {/* Book Details (/book/:bookId) */}
          {currentRoute.type === 'book' && (
            <LiveBookRouteView
              bookId={currentRoute.bookId}
              initialEpisodeNumber={currentRoute.initialEpisodeNumber}
              subscribedWebtoons={subscribedWebtoons}
              likedWebtoons={likedWebtoons}
              likedEpisodes={likedEpisodes}
              creators={creators}
              currentUser={user}
              theme={effectiveTheme}
              onClose={goBack}
              onBack={goBack}
              onOpenBook={openBook}
              onSelectChapter={openChapter}
              onOpenDiscover={openDiscover}
              onToggleSubscribe={handleToggleSubscribeWebtoon}
              onToggleLike={handleToggleLikeWebtoon}
              onToggleEpisodeLike={handleToggleEpisodeLike}
              onSelectTag={handleSelectSeriesTag}
              onEpisodeCompleted={handleEpisodeCompleted}
              onReadingTimeTick={handleReadingTimeTick}
              onOpenUserProfile={handleOpenUserProfileRoute}
            />
          )}

          {/* Full-Screen Reader (/book/:bookId/chapter/:chapterId or /chapter/:chapterId) */}
          {currentRoute.type === 'chapter' && (
            <LiveChapterRouteView
              chapterId={currentRoute.chapterId}
              bookId={currentRoute.bookId}
              episodeNumber={currentRoute.episodeNumber}
              subscribedWebtoons={subscribedWebtoons}
              likedWebtoons={likedWebtoons}
              likedEpisodes={likedEpisodes}
              creators={creators}
              currentUser={user}
              theme={effectiveTheme}
              onClose={goBack}
              onBack={goBack}
              onOpenBook={openBook}
              onSelectChapter={openChapter}
              onOpenDiscover={openDiscover}
              onToggleSubscribe={handleToggleSubscribeWebtoon}
              onToggleLike={handleToggleLikeWebtoon}
              onToggleEpisodeLike={handleToggleEpisodeLike}
              onSelectTag={handleSelectSeriesTag}
              onEpisodeCompleted={handleEpisodeCompleted}
              onReadingTimeTick={handleReadingTimeTick}
              onOpenUserProfile={handleOpenUserProfileRoute}
            />
          )}
        </main>

        {/* Compact iOS Docked Bottom Navigation */}
        {!isDeepScreen && (
          <BottomNav
            activeTab={isMyProfileRoute ? 'profile' : navActiveTab}
            onTabChange={handleBottomNavTabChange}
            onPrefetchTab={prefetchNavTab}
            onOpenAccountSwitcher={handleOpenAccountSwitcher}
            hasMultipleAccounts={savedAccounts.length > 1}
            unreadMessagesCount={unreadMessagesCount}
            userAvatar={user.avatar}
            userName={user.name}
          />
        )}

        <AccountSwitcherSheet
          isOpen={showAccountSwitcher}
          onClose={() => setShowAccountSwitcher(false)}
          activeUserId={user.id}
          savedAccounts={savedAccounts}
          onSwitchAccount={handleSwitchSavedAccount}
          onAddExistingAccount={() => {
            setShowAccountSwitcher(false);
            setAuthModalMode('login');
            setAuthModalIdentifier('');
            setSessionExpiredNotice(null);
            setShowAuthModal(true);
          }}
          onCreateNewAccount={() => {
            setShowAccountSwitcher(false);
            setAuthModalMode('signup');
            setAuthModalIdentifier('');
            setSessionExpiredNotice(null);
            setShowAuthModal(true);
          }}
          onRemoveSavedAccount={handleRemoveSavedAccountFromDevice}
          onSignOutCurrent={() => {
            setShowAccountSwitcher(false);
            void handleLogout();
          }}
          onManageSessions={() => {
            setShowAccountSwitcher(false);
            openSettings();
          }}
        />

        {/* Global Modals & Sheets (lazy-loaded on first open) */}
        {showAuthModal && (
          <ChunkErrorBoundary
            fallbackTitle={t('settings_account', 'Account')}
            onRetry={() => AuthModal.reset()}
            onDismiss={() => setShowAuthModal(false)}
            className="fixed inset-0 z-50 bg-white dark:bg-[#000000]"
          >
            <Suspense fallback={null}>
              <AuthModal
                isOpen={showAuthModal}
                dismissible={authStatus === 'authenticated'}
                initialMode={authModalMode}
                initialIdentifier={authModalIdentifier}
                sessionExpiredMessage={sessionExpiredNotice || undefined}
                telegramOnboarding={telegramOnboarding}
                onClearTelegramOnboarding={() => setTelegramOnboarding(null)}
                onClose={() => {
                  if (authStatus === 'authenticated') {
                    setShowAuthModal(false);
                  }
                }}
                onSuccess={(newUser) => {
                  skipAutoTelegramRef.current = false;
                  authGenerationRef.current += 1;
                  closeActiveWebSocket();
                  setTelegramOnboarding(null);
                  hydratedUserIdRef.current = null;
                  setHydratedAuthKey('');
                  const isDifferentAccount = newUser.id !== user.id;
                  clearAccountRuntimeState({
                    wipeCreators: IS_PRODUCTION_BUILD || isDifferentAccount,
                    wipeFeed: IS_PRODUCTION_BUILD,
                  });
                  setActiveReadingStreakUserId(newUser.id);
                  applyAccountWebtoonPreferences(newUser.id);
                  const scopedStreak = loadReadingStreakState(newUser.id);
                  const quietPrefs = loadQuietPrefs();
                  const convKey =
                    newUser.id === 'user-me' ? CONVS_STORAGE_KEY : `${CONVS_STORAGE_KEY}:${newUser.id}`;
                  const nextCached = IS_PRODUCTION_BUILD
                    ? []
                    : safeStorage.getJSON<SocialConversation[]>(convKey, []);
                  conversationsOwnerRef.current = newUser.id;
                  setConversations(Array.isArray(nextCached) ? nextCached : []);
                  setUser({
                    ...GUEST_USER_SHELL,
                    ...newUser,
                    readingStreak: scopedStreak,
                    storiesReadCount: scopedStreak.totalEpisodesCompleted,
                    totalReadingSeconds: scopedStreak.totalReadingSeconds,
                    savedPostIds: Array.from(
                      new Set([...(newUser.savedPostIds || []), ...loadSavedPostIds(newUser.id)])
                    ),
                    showcasedAchievementIds:
                      newUser.showcasedAchievementIds && newUser.showcasedAchievementIds.length > 0
                        ? newUser.showcasedAchievementIds
                        : loadPinnedAchievementIds(newUser.id),
                    quietHoursEnabled: quietPrefs.quietHoursEnabled,
                    quietHoursStart: quietPrefs.quietHoursStart,
                    quietHoursEnd: quietPrefs.quietHoursEnd,
                    readingStreakNotifs: quietPrefs.readingStreakNotifs,
                    chatStreakNotifs: quietPrefs.chatStreakNotifs,
                    soundEffectsEnabled: quietPrefs.soundEffectsEnabled,
                    hapticsEnabled: quietPrefs.hapticsEnabled,
                    reduceMotion: quietPrefs.reduceMotion,
                    reduceTransparency: quietPrefs.reduceTransparency,
                    showStreakBadges: quietPrefs.showStreakBadges,
                    textSize: quietPrefs.textSize ?? 'default',
                    notificationPrefs: loadNotificationPrefs(),
                    mediaPrefs: loadMediaPrefs(),
                  });
                  if (isDifferentAccount) {
                    openHome();
                  }
                  setSessionExpiredNotice(null);
                  setAuthStatus('authenticated');
                  setAuthEpoch((prev) => prev + 1);
                  setShowAuthModal(false);
                }}
              />
            </Suspense>
          </ChunkErrorBoundary>
        )}

        {(messageToForward || storyToShare) && (
          <ChunkErrorBoundary
            fallbackTitle={t('forward', 'Forward')}
            onRetry={() => ForwardModal.reset()}
            onDismiss={() => {
              setMessageToForward(null);
              setStoryToShare(null);
            }}
            className="fixed inset-0 z-50 bg-white dark:bg-black"
          >
            <Suspense fallback={null}>
              <ForwardModal
                isOpen={Boolean(messageToForward || storyToShare)}
                onClose={() => {
                  setMessageToForward(null);
                  setStoryToShare(null);
                }}
                messageToForward={messageToForward}
                storyToShare={storyToShare}
                conversations={conversations}
                creators={creators}
                onForward={handleForwardMessage}
              />
            </Suspense>
          </ChunkErrorBoundary>
        )}

        {(activeStoryAuthorId !== null || activeHighlightPlayback !== null) && (
          <ChunkErrorBoundary
            fallbackTitle={t('stories', 'Stories')}
            onRetry={() => StoryViewerModal.reset()}
            onDismiss={() => {
              setActiveStoryAuthorId(null);
              setActiveHighlightPlayback(null);
            }}
            className="fixed inset-0 z-50 bg-black text-white"
          >
            <Suspense fallback={null}>
              <StoryViewerModal
                isOpen={true}
                onClose={() => {
                  setActiveStoryAuthorId(null);
                  setActiveHighlightPlayback(null);
                }}
                currentUser={user}
                creators={creators}
                groups={storyGroups}
                initialAuthorId={activeStoryAuthorId || undefined}
                initialSlideIndex={activeStoryInitialSlide}
                highlightMode={activeHighlightPlayback}
                onViewStory={handleViewStory}
                onLikeStory={handleLikeStory}
                onReactStory={handleReactStory}
                onVotePoll={handleVoteStoryPoll}
                onAnswerQuestion={handleAnswerStoryQuestion}
                onInteractSticker={handleInteractStorySticker}
                onSendStoryReply={handleSendStoryReply}
                onUpdateStory={handleUpdateStoryMetadata}
                onDeleteStory={handleDeleteStory}
                onMuteAuthor={handleMuteStoryAuthor}
                onReportStory={handleReportStory}
                onShareStory={(story) => {
                  setActiveStoryAuthorId(null);
                  setActiveHighlightPlayback(null);
                  setStoryToShare(story);
                }}
                onOpenUserProfile={(u) => {
                  setActiveStoryAuthorId(null);
                  setActiveHighlightPlayback(null);
                  openProfile(u.id === user.id ? 'me' : u.id, u);
                }}
              />
            </Suspense>
          </ChunkErrorBoundary>
        )}

        {(mountedLazy.storyCreator || showStoryCreatorModal) && (
          <ChunkErrorBoundary
            fallbackTitle={t('create_story', 'Create Story')}
            isActive={showStoryCreatorModal}
            onRetry={() => StoryCreatorModal.reset()}
            onDismiss={() => setShowStoryCreatorModal(false)}
            className={showStoryCreatorModal ? 'fixed inset-0 z-50 bg-black text-white' : 'hidden'}
          >
            <Suspense fallback={null}>
              <StoryCreatorModal
                isOpen={showStoryCreatorModal}
                onClose={() => setShowStoryCreatorModal(false)}
                currentUser={user}
                creators={creators}
                onPublishStory={handlePublishStory}
                onUpdatePrivacy={handleUpdateUserAndSync}
              />
            </Suspense>
          </ChunkErrorBoundary>
        )}

        {(mountedLazy.create || showCreateModal) && (
          <ChunkErrorBoundary
            fallbackTitle={t('create_post', 'Create Post')}
            isActive={showCreateModal}
            onRetry={() => CreateModal.reset()}
            onDismiss={() => setShowCreateModal(false)}
            className={showCreateModal ? 'fixed inset-0 z-50 bg-white dark:bg-black' : 'hidden'}
          >
            <Suspense fallback={null}>
              <CreateModal
                isOpen={showCreateModal}
                onClose={() => setShowCreateModal(false)}
                currentUser={user}
                onPublishPost={handlePublishPost}
                onPublishStory={handlePublishStory}
                onOpenStoryCreator={() => setShowStoryCreatorModal(true)}
              />
            </Suspense>
          </ChunkErrorBoundary>
        )}

        {activeCommentPost && (
          <ChunkErrorBoundary
            fallbackTitle={t('comments', 'Comments')}
            resetKey={activeCommentPost.id}
            onRetry={() => CommentDrawer.reset()}
            onDismiss={() => setActiveCommentPostId(null)}
            className="fixed inset-0 z-50 bg-white dark:bg-black"
          >
            <Suspense fallback={null}>
              <CommentDrawer
                isOpen={Boolean(activeCommentPostId)}
                onClose={() => setActiveCommentPostId(null)}
                postId={activeCommentPost.id}
                comments={activeCommentPost.comments || []}
                onAddComment={handleAddComment}
                onLikeComment={handleLikeComment}
                onReportComment={(commentId) => setReportingTargetId(commentId)}
                onOpenUserProfile={(u) => {
                  setActiveCommentPostId(null);
                  openProfile(u.id === user.id ? 'me' : u.id, u);
                }}
              />
            </Suspense>
          </ChunkErrorBoundary>
        )}

        {(mountedLazy.notifications || showNotificationsModal) && (
          <ChunkErrorBoundary
            fallbackTitle={t('notifications', 'Notifications')}
            isActive={showNotificationsModal}
            onRetry={() => {
              prefetchedRouteKeys.delete('notifications');
              NotificationsModal.reset();
            }}
            onDismiss={() => setShowNotificationsModal(false)}
            className={showNotificationsModal ? 'fixed inset-0 z-50 bg-[#F2F2F7] dark:bg-black' : 'hidden'}
          >
            <Suspense fallback={null}>
              <NotificationsModal
                isOpen={showNotificationsModal}
                onClose={() => setShowNotificationsModal(false)}
                notifications={notifications}
                onMarkAllAsRead={handleMarkAllNotifsRead}
                onNotificationClick={handleNotificationClick}
                onOpenUserProfile={(u) => {
                  setShowNotificationsModal(false);
                  const matched = creators.find((c) => c.id === u.id);
                  openProfile(u.id === user.id ? 'me' : u.id, matched || u);
                }}
              />
            </Suspense>
          </ChunkErrorBoundary>
        )}

        {(mountedLazy.editProfile || showEditProfileModal) && (
          <ChunkErrorBoundary
            fallbackTitle={t('edit_profile', 'Edit Profile')}
            isActive={showEditProfileModal}
            onRetry={() => EditProfileModal.reset()}
            onDismiss={() => setShowEditProfileModal(false)}
            className={showEditProfileModal ? 'fixed inset-0 z-50 bg-[#F2F2F7] dark:bg-black' : 'hidden'}
          >
            <Suspense fallback={null}>
              <EditProfileModal
                isOpen={showEditProfileModal}
                onClose={() => setShowEditProfileModal(false)}
                currentUser={user}
                onSave={handleUpdateUserAndSync}
              />
            </Suspense>
          </ChunkErrorBoundary>
        )}

        {(mountedLazy.report || Boolean(reportingTargetId)) && (
          <ChunkErrorBoundary
            fallbackTitle={t('report', 'Report')}
            resetKey={reportingTargetId || ''}
            isActive={Boolean(reportingTargetId)}
            onRetry={() => ReportModal.reset()}
            onDismiss={() => setReportingTargetId(null)}
            className={reportingTargetId ? 'fixed inset-0 z-50 bg-white dark:bg-black' : 'hidden'}
          >
            <Suspense fallback={null}>
              <ReportModal
                isOpen={Boolean(reportingTargetId)}
                onClose={() => setReportingTargetId(null)}
                targetId={reportingTargetId || ''}
                onSubmitReport={(id, reason) => {
                  if (id) handleReportTarget('account', id, reason);
                }}
              />
            </Suspense>
          </ChunkErrorBoundary>
        )}

        {gameOpen && (
          <ChunkErrorBoundary
            fallbackTitle={t('nav_game', 'Game')}
            onRetry={() => {
              prefetchedRouteKeys.delete('game');
              GamePlaceholderModal.reset();
            }}
            onDismiss={() => setGameOpen(false)}
            className="fixed inset-0 z-[70] bg-white dark:bg-black"
          >
            <Suspense
              fallback={
                <div className="fixed inset-0 z-[70] bg-white dark:bg-black flex flex-col pt-safe" aria-busy="true">
                  <div className="shrink-0 h-14 px-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08]">
                    <SkeletonBox className="h-5 w-14 rounded-md" />
                    <SkeletonBox className="h-5 w-24 rounded-md" />
                    <div className="w-14" />
                  </div>
                  <div className="flex-1 flex flex-col items-center justify-center p-6 gap-4">
                    <SkeletonBox className="w-20 h-20 rounded-2xl" />
                    <SkeletonBox className="h-6 w-48 rounded-lg" />
                    <SkeletonBox className="h-4 w-64 rounded-md" />
                  </div>
                </div>
              }
            >
              <GamePlaceholderModal
                isOpen={gameOpen}
                onClose={() => setGameOpen(false)}
              />
            </Suspense>
          </ChunkErrorBoundary>
        )}
      </div>
      )}
    </div>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <NavigationProvider>
        <AppContent />
      </NavigationProvider>
    </ToastProvider>
  );
}
