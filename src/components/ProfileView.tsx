import React, { useState, useMemo, useEffect, useRef } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  Ban,
  BookOpen,
  Bookmark,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  Flag,
  Flame,
  Heart,
  Info,
  Link2,
  Lock,
  MessageCircle,
  Repeat2,
  ShieldBan,
  Star,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AchievementItem,
  ReadingStoryItem,
  ShortVideo,
  SocialPost,
  Story,
  StoryHighlight,
  User,
} from '../types';
import {
  INITIAL_ACHIEVEMENTS,
  INITIAL_COMPLETED_STORIES,
  INITIAL_CURRENTLY_READING,
  INITIAL_SAVED_STORIES,
} from '../data/achievementsData';
import { INITIAL_CREATORS } from '../data/socialMockData';
import {
  ALL_WEBTOONS,
  WebtoonItem,
  getCanonicalWebtoonId,
  resolveWebtoonById,
} from '../data/webtoonData';
import { formatLocalizedNumber, useLanguage } from '../utils/i18n';
import { getAuthoredWebtoons, resolvePublicUser } from '../utils/profileResolver';
import {
  applyLocalGraceRestore,
  canRestoreReadingStreak,
  formatReadingDuration,
  getEffectiveStreakCount,
  getLast7DaysReadingHistory,
  getLocalDateKey,
  loadReadingStreakState,
} from '../utils/streaks';
import { socialApi } from '../utils/socialSync';
import { triggerHaptic } from '../utils/telegram';
import {
  getLikedWebtoonItems,
  isWebtoonLiked,
  isWebtoonSubscribed,
  loadLikedWebtoons,
} from '../utils/webtoonInteractions';
import { EmojiText } from './AppleEmoji';
import { BackButton } from './BackButton';
import { HamburgerButton } from './HamburgerButton';
import { useBackLayer, useOptionalNavigation } from '../navigation/NavigationContext';
import { SettingsView } from './SettingsView';
import {
  BadgesExplanationModal,
  BlueVerifiedBadge,
  TelegramPremiumStar,
} from './Badges';
import { AchievementShowcaseModal } from './AchievementShowcaseModal';
import { ProfilePrivacyModal } from './ProfilePrivacyModal';
import { ReportModal } from './ReportModal';
import { UserProfileModal } from './UserProfileModal';
import { HighlightEditorModal, StoryArchiveModal } from './StoryHighlightsModal';
import { WebtoonReaderModal, getAllReadingProgress } from './WebtoonReaderModal';
import {
  Avatar,
  BookCover,
  BottomSheet,
  Button,
  Dialog,
  EmptyState,
  ProgressBar,
  SmartImage,
  VerifiedBadge,
  useToast,
} from './ui';

export interface ProfileViewProps {
  currentUser: User;
  creators?: User[];
  profileUser?:
    | (Partial<User> & {
        id: string;
        name: string;
        username: string;
        avatar: string;
        isVerified?: boolean;
      })
    | null;
  posts?: SocialPost[];
  reels?: ShortVideo[];
  isFollowing?: boolean;
  onOpenSettings?: () => void;
  onDeleteAccount?: () => void;
  onOpenEditProfile?: () => void;
  onReactPost?: (postId: string, reaction: unknown) => void;
  onOpenComments?: (postId: string) => void;
  onToggleSave?: (postId: string) => void;
  onToggleRepost?: (postId: string) => void;
  onToggleFollow?: (authorId: string) => void;
  onSendMessage?: (authorId: string) => void;
  onVotePoll?: (postId: string, optionId: string) => void;
  onOpenReportModal?: (targetId: string) => void;
  onReportAccount?: (targetUserId: string, reason: string) => void;
  onToggleBlockUser?: (targetUserId: string, block: boolean) => void;
  onUpdateUser?: (updatedFields: Partial<User>) => void;
  onBack?: () => void;
  showBackButton?: boolean;
  onOpenBook?: (bookId: string, initialEpisodeNumber?: number) => void;
  onOpenUserProfile?: (user: {
    id: string;
    name: string;
    username: string;
    avatar: string;
    isVerified?: boolean;
  }) => void;
  subscribedWebtoons?: Record<string, boolean>;
  onToggleSubscribe?: (webtoonId: string) => void;
  likedWebtoons?: Record<string, boolean>;
  onToggleLikeWebtoon?: (webtoonId: string) => void;
  highlights?: StoryHighlight[];
  archiveStories?: Story[];
  onOpenHighlight?: (highlight: StoryHighlight) => void;
  onSaveHighlight?: (payload: {
    id?: string;
    title: string;
    coverImage: string;
    storyIds: string[];
  }) => Promise<void> | void;
  onDeleteHighlight?: (highlightId: string) => Promise<void> | void;
  onOpenArchivedStory?: (story: Story) => void;
  isLoadingPosts?: boolean;
  postsError?: string | null;
  isActive?: boolean;
}

function formatRelativePostTime(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  creators = INITIAL_CREATORS,
  profileUser,
  posts = [],
  onOpenSettings,
  onDeleteAccount,
  onOpenEditProfile,
  onReactPost,
  onOpenComments,
  onToggleSave,
  onToggleRepost,
  onVotePoll,
  onOpenReportModal,
  onReportAccount,
  onToggleBlockUser,
  onUpdateUser,
  onToggleFollow,
  onSendMessage,
  onBack,
  showBackButton,
  onOpenBook,
  onOpenUserProfile,
  isFollowing,
  subscribedWebtoons,
  onToggleSubscribe,
  likedWebtoons,
  onToggleLikeWebtoon,
  archiveStories = [],
  onSaveHighlight,
  onDeleteHighlight,
  onOpenArchivedStory,
  isLoadingPosts = false,
  postsError = null,
  isActive,
}) => {
  const { language, t } = useLanguage();
  const { showToast } = useToast();

  const safePosts = useMemo(() => (Array.isArray(posts) ? posts.filter(Boolean) : []), [posts]);

  const isOtherUser = Boolean(
    profileUser && profileUser.id && profileUser.id !== currentUser.id
  );

  const displayUser: User = useMemo(
    () =>
      isOtherUser
        ? resolvePublicUser({
            userId: profileUser!.id,
            partialUser: profileUser,
            currentUser,
            creators,
            posts: safePosts,
            webtoons: ALL_WEBTOONS,
          })
        : currentUser,
    [isOtherUser, profileUser, currentUser, creators, safePosts]
  );

  const isFollowed = isOtherUser
    ? (currentUser.followingIds || []).includes(displayUser.id) || Boolean(isFollowing)
    : false;
  const cleanUsername = (displayUser.username || '').replace(/^@+/, '').trim() || 'creator';
  const isBlocked = isOtherUser && (currentUser.blockedUserIds || []).includes(displayUser.id);
  const isPrivateLocked = isOtherUser && Boolean(displayUser.isPrivate) && !isFollowed;
  const canViewProfileContent = !isOtherUser || (!isBlocked && !isPrivateLocked);
  const canMessage = !isOtherUser || (!isBlocked && displayUser.allowMessagesFrom !== 'nobody');

  const nav = useOptionalNavigation();
  const savedProfileState = nav?.getViewState<{
    activeTab?: 'posts' | 'library' | 'reposts' | 'achievements';
    libraryTab?: 'continue' | 'saved' | 'completed' | 'likes' | null;
  }>(`profile:${displayUser.id}`);

  const [activeTab, setActiveTab] = useState<'posts' | 'library' | 'reposts' | 'achievements'>(
    () => savedProfileState?.activeTab || 'posts'
  );
  const [libraryTab, setLibraryTab] = useState<
    'continue' | 'saved' | 'completed' | 'likes' | null
  >(() => savedProfileState?.libraryTab ?? null);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  const [showSettingsPage, setShowSettingsPage] = useState(false);
  useBackLayer(libraryTab !== null, () => setLibraryTab(null), `profile-lib-${displayUser.id}`);
  useBackLayer(showSettingsPage, () => setShowSettingsPage(false), `profile-settings-${displayUser.id}`);
  useBackLayer(Boolean(selectedPostId), () => setSelectedPostId(null), `profile-post-${displayUser.id}`);
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const [showAchievementsModal, setShowAchievementsModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showBadgesExplanation, setShowBadgesExplanation] = useState(false);
  const [showHighlightEditor, setShowHighlightEditor] = useState(false);
  const [editingHighlight, setEditingHighlight] = useState<StoryHighlight | null>(null);
  const [preselectedArchiveStoryId, setPreselectedArchiveStoryId] = useState<string | null>(null);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [followSheetMode, setFollowSheetMode] = useState<'followers' | 'following' | null>(
    null
  );
  const [inspectUser, setInspectUser] = useState<User | null>(null);
  const [isOtherProfileMenuOpen, setIsOtherProfileMenuOpen] = useState(false);
  const [isOtherAccountInfoOpen, setIsOtherAccountInfoOpen] = useState(false);
  const [isBlockConfirmOpen, setIsBlockConfirmOpen] = useState(false);
  const [localReportTargetId, setLocalReportTargetId] = useState<string | null>(null);
  const [heartPopPostId, setHeartPopPostId] = useState<string | null>(null);
  const lastPostTapRef = useRef<{ postId: string; ts: number; x: number; y: number } | null>(null);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartPopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [activeReadingWebtoon, setActiveReadingWebtoon] = useState<{
    webtoon: WebtoonItem;
    episode: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      if (heartPopTimerRef.current) clearTimeout(heartPopTimerRef.current);
    };
  }, []);

  const handleProfilePostArticleClick = (e: React.MouseEvent<HTMLElement>, postId: string) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, a, input, textarea, select, audio, video')) return;

    const now = Date.now();
    const prev = lastPostTapRef.current;
    if (
      prev &&
      prev.postId === postId &&
      now - prev.ts <= 260 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= 24
    ) {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastPostTapRef.current = null;
      triggerHaptic('light');
      onReactPost?.(postId, 'love');
      setHeartPopPostId(postId);
      if (heartPopTimerRef.current) clearTimeout(heartPopTimerRef.current);
      heartPopTimerRef.current = setTimeout(() => setHeartPopPostId(null), 650);
    } else {
      lastPostTapRef.current = { postId, ts: now, x: e.clientX, y: e.clientY };
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = setTimeout(() => {
        singleTapTimerRef.current = null;
        setSelectedPostId(postId);
      }, 230);
    }
  };
  useBackLayer(
    isOtherProfileMenuOpen,
    () => {
      if (isOtherAccountInfoOpen) {
        setIsOtherAccountInfoOpen(false);
      } else {
        setIsOtherProfileMenuOpen(false);
      }
    },
    `other-profile-menu-${displayUser.id}`
  );
  useBackLayer(
    isBlockConfirmOpen,
    () => setIsBlockConfirmOpen(false),
    `other-profile-block-${displayUser.id}`
  );
  useBackLayer(
    Boolean(localReportTargetId),
    () => setLocalReportTargetId(null),
    `other-profile-report-${displayUser.id}`
  );
  useBackLayer(Boolean(inspectUser), () => setInspectUser(null), `profile-inspect-${displayUser.id}`);
  useBackLayer(
    Boolean(activeReadingWebtoon),
    () => setActiveReadingWebtoon(null),
    `profile-reader-${displayUser.id}`
  );

  const isInCloseFriends = (currentUser.closeFriendIds || []).includes(displayUser.id);
  const isStoryMuted = (currentUser.mutedStoryAuthorIds || []).includes(displayUser.id);

  const handleSetBlockState = (block: boolean) => {
    if (onToggleBlockUser) {
      onToggleBlockUser(displayUser.id, block);
    } else {
      const prevBlocked = currentUser.blockedUserIds || [];
      const nextBlocked = block
        ? Array.from(new Set([...prevBlocked, displayUser.id]))
        : prevBlocked.filter((id) => id !== displayUser.id);
      onUpdateUser?.({ blockedUserIds: nextBlocked });
    }
    showToast(
      block
        ? `${t('blocked', 'Blocked')} @${cleanUsername}`
        : `${t('unblocked', 'Unblocked')} @${cleanUsername}`,
      { type: block ? 'info' : 'success' }
    );
  };

  const handleCopyProfileLink = async () => {
    const profileUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/profile/${displayUser.id}`
        : `https://enmmoe.app/profile/${displayUser.id}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(profileUrl);
      } else if (typeof document !== 'undefined') {
        const ta = document.createElement('textarea');
        ta.value = profileUrl;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(t('profile_link_copied', 'Profile link copied'), { type: 'success' });
    } catch {
      showToast(t('profile_link_copied', 'Profile link copied'), { type: 'success' });
    }
    setIsOtherProfileMenuOpen(false);
    setIsOtherAccountInfoOpen(false);
  };
  const [progressTick, setProgressTick] = useState(0);

  const [selectedStatusIcon, setSelectedStatusIcon] = useState<string>(() => {
    const raw = currentUser.premiumStatusIcon;
    if (raw === '⭐️') return 'star';
    if (raw) return raw;
    return currentUser.isPremium ? 'star' : currentUser.isVerified ? 'verified' : 'none';
  });

  const [pinnedAchievementIds, setPinnedAchievementIds] = useState<string[]>(() =>
    isOtherUser
      ? displayUser.showcasedAchievementIds || []
      : currentUser.showcasedAchievementIds || [
          'author',
          'midnight_reader',
          'bookworm',
          'first_chapter',
        ]
  );

  const [achievements] = useState<AchievementItem[]>(INITIAL_ACHIEVEMENTS);
  const [completedStories] = useState<ReadingStoryItem[]>(INITIAL_COMPLETED_STORIES);
  const [savedStories] = useState<ReadingStoryItem[]>(INITIAL_SAVED_STORIES);

  useEffect(() => {
    if (isActive) {
      setProgressTick((prev) => prev + 1);
    }
  }, [isActive]);

  useEffect(() => {
    const restored = nav?.getViewState<{
      activeTab?: 'posts' | 'library' | 'reposts' | 'achievements';
      libraryTab?: 'continue' | 'saved' | 'completed' | 'likes' | null;
    }>(`profile:${displayUser.id}`);
    setActiveTab(restored?.activeTab || 'posts');
    setLibraryTab(restored?.libraryTab ?? null);
    setSelectedPostId(null);
    setFollowSheetMode(null);
    setPinnedAchievementIds(
      isOtherUser
        ? displayUser.showcasedAchievementIds || []
        : displayUser.showcasedAchievementIds || [
            'author',
            'midnight_reader',
            'bookworm',
            'first_chapter',
          ]
    );
  }, [displayUser.id, isOtherUser]);

  useEffect(() => {
    nav?.saveViewState(`profile:${displayUser.id}`, { activeTab, libraryTab });
  }, [nav, displayUser.id, activeTab, libraryTab]);

  // Merge static currently-reading list with live persisted reader progress (strictly scoped to own profile)
  const currentlyReading = useMemo<ReadingStoryItem[]>(() => {
    if (isOtherUser) return [];
    const progressMap = getAllReadingProgress();
    const baseMap = new Map<string, ReadingStoryItem>();

    INITIAL_CURRENTLY_READING.forEach((item) => {
      const canonicalId = getCanonicalWebtoonId(item.webtoonId);
      const live = progressMap[canonicalId] || progressMap[item.webtoonId];
      baseMap.set(canonicalId, {
        ...item,
        webtoonId: canonicalId,
        currentEpisode: live?.episodeNumber ?? item.currentEpisode,
        lastReadDate: live?.updatedAt ? 'Recently' : item.lastReadDate,
      });
    });

    Object.entries(progressMap).forEach(([webtoonId, prog]) => {
      const canonicalId = getCanonicalWebtoonId(webtoonId);
      const w = resolveWebtoonById(canonicalId);
      if (!w) return;
      const pct = Math.min(
        100,
        Math.round((prog.episodeNumber / Math.max(1, w.totalEpisodes)) * 100)
      );
      const existing = baseMap.get(canonicalId);
      if (existing) {
        if (prog.updatedAt) {
          baseMap.set(canonicalId, {
            ...existing,
            currentEpisode: prog.episodeNumber,
            progressPercentage: pct,
            lastReadDate: 'Recently',
          });
        }
      } else {
        baseMap.set(canonicalId, {
          id: `live-${w.id}`,
          webtoonId: w.id,
          title: w.title,
          author: w.author,
          coverImage: w.coverImage,
          currentEpisode: prog.episodeNumber,
          totalEpisodes: w.totalEpisodes,
          progressPercentage: pct,
          lastReadDate: 'Recently',
          genre: w.genre,
          status: pct >= 100 ? 'completed' : 'currently_reading',
        });
      }
    });

    return Array.from(baseMap.values());
  }, [isOtherUser, progressTick]);

  const userPosts = useMemo(
    () =>
      safePosts
        .filter(
          (p) =>
            p.authorId === displayUser.id ||
            (p.authorUsername &&
              displayUser.username &&
              p.authorUsername.toLowerCase() === displayUser.username.toLowerCase())
        )
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    [safePosts, displayUser.id, displayUser.username]
  );

  const repostedPosts = useMemo(
    () =>
      safePosts
        .filter((p) =>
          isOtherUser
            ? Boolean((p.repostedByIds || []).includes(displayUser.id))
            : Boolean(p.isReposted || (p.repostedByIds || []).includes(currentUser.id))
        )
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    [safePosts, isOtherUser, displayUser.id, currentUser.id]
  );

  const otherAuthoredSeries = useMemo(
    () => (isOtherUser ? getAuthoredWebtoons(displayUser, ALL_WEBTOONS) : []),
    [isOtherUser, displayUser]
  );

  const selectedPost = useMemo(
    () => (selectedPostId ? safePosts.find((p) => p.id === selectedPostId) ?? null : null),
    [safePosts, selectedPostId]
  );

  if (showSettingsPage) {
    return (
      <SettingsView
        currentUser={currentUser}
        creators={creators}
        posts={safePosts}
        onBack={() => setShowSettingsPage(false)}
        onUpdateUser={(updated) => onUpdateUser?.(updated)}
        onToggleBlockUser={onToggleBlockUser}
        onToggleSavePost={onToggleSave}
        onDeleteAccount={onDeleteAccount}
        onOpenEditProfile={onOpenEditProfile}
      />
    );
  }

  const renderBadge = () => {
    if (displayUser.isVerified) {
      return <VerifiedBadge size={17} />;
    }
    if (displayUser.isPremium) {
      return <TelegramPremiumStar size={17} />;
    }
    return null;
  };

  const handleOpenReader = (webtoonId: string, episodeNumber: number = 1) => {
    const canonicalId = getCanonicalWebtoonId(webtoonId);
    if (onOpenBook) {
      onOpenBook(canonicalId, episodeNumber);
      return;
    }
    const found = resolveWebtoonById(canonicalId) || ALL_WEBTOONS[0];
    setActiveReadingWebtoon({ webtoon: found, episode: episodeNumber });
  };

  const continueReadingItems = useMemo(
    () =>
      isOtherUser
        ? []
        : currentlyReading.filter(
            (item) => item.status !== 'completed' && item.progressPercentage < 100
          ),
    [isOtherUser, currentlyReading]
  );

  const completedList = useMemo(() => {
    if (isOtherUser) return [];
    const map = new Map<string, ReadingStoryItem>();
    completedStories.forEach((item) => {
      map.set(getCanonicalWebtoonId(item.webtoonId), item);
    });
    currentlyReading.forEach((item) => {
      if (item.status === 'completed' || item.progressPercentage >= 100) {
        const cid = getCanonicalWebtoonId(item.webtoonId);
        if (!map.has(cid)) {
          map.set(cid, {
            ...item,
            progressPercentage: 100,
            status: 'completed',
          });
        }
      }
    });
    return Array.from(map.values());
  }, [isOtherUser, completedStories, currentlyReading]);

  const savedPostsList = useMemo(
    () => (isOtherUser ? [] : safePosts.filter((p) => Boolean(p.isSaved))),
    [isOtherUser, safePosts]
  );
  const scopedSavedStories = isOtherUser ? [] : savedStories;
  const totalSavedCount = scopedSavedStories.length + savedPostsList.length;

  const localReadingStreak = !isOtherUser ? loadReadingStreakState() : null;
  const activeReadingStreakState = isOtherUser
    ? displayUser.readingStreak
    : currentUser.readingStreak ?? localReadingStreak;
  const displayReadingStreak = getEffectiveStreakCount(activeReadingStreakState);
  const readingSeconds = isOtherUser
    ? displayUser.totalReadingSeconds ?? 0
    : Math.max(
        currentUser.totalReadingSeconds ?? 0,
        localReadingStreak?.totalReadingSeconds ?? 0
      );
  const totalEpisodesRead = isOtherUser
    ? displayUser.storiesReadCount ?? 0
    : Math.max(
        currentUser.storiesReadCount ?? 0,
        localReadingStreak?.totalEpisodesCompleted ?? 0
      );
  const totalSeriesCount = continueReadingItems.length + completedList.length;
  const effectiveLikedWebtoons = useMemo(
    () => (isOtherUser ? {} : likedWebtoons ?? loadLikedWebtoons()),
    [isOtherUser, likedWebtoons, progressTick]
  );
  const likedSeriesItems = useMemo(
    () => (isOtherUser ? [] : getLikedWebtoonItems(effectiveLikedWebtoons)),
    [isOtherUser, effectiveLikedWebtoons]
  );
  const likedPostsList = useMemo(
    () => (isOtherUser ? [] : safePosts.filter((p) => Boolean(p.userReaction))),
    [isOtherUser, safePosts]
  );
  const totalLikesCount = isOtherUser
    ? displayUser.likesCount ?? 0
    : likedSeriesItems.length + likedPostsList.length;

  const earnedAchievements = achievements.filter((a) => a.isUnlocked);
  const publicShowcasedBadges = useMemo(() => {
    if (!isOtherUser) return [];
    const showcasedIds = displayUser.showcasedAchievementIds || [];
    return achievements.filter((a) => showcasedIds.includes(a.id));
  }, [isOtherUser, displayUser.showcasedAchievementIds, achievements]);

  const followingIds = currentUser.followingIds || [];
  const allDirectoryPool = useMemo(
    () => [currentUser, ...creators],
    [currentUser, creators]
  );
  const followListUsers = useMemo(() => {
    if (isOtherUser) {
      if (!canViewProfileContent) return [];
      const targetIds =
        followSheetMode === 'following'
          ? displayUser.followingIds || []
          : displayUser.followersIds || [];
      return allDirectoryPool.filter(
        (c) => targetIds.includes(c.id) && c.id !== displayUser.id
      );
    }
    if (followSheetMode === 'following') {
      return creators.filter((c) => followingIds.includes(c.id));
    }
    return creators.filter((c) => (currentUser.followersIds || []).includes(c.id));
  }, [
    isOtherUser,
    canViewProfileContent,
    followSheetMode,
    displayUser.followingIds,
    displayUser.followersIds,
    displayUser.id,
    allDirectoryPool,
    creators,
    followingIds,
    currentUser.followersIds,
  ]);

  return (
    <div
      id="webtoon-profile-root"
      className="w-full min-h-full bg-white dark:bg-black text-black dark:text-white pb-12 select-none overflow-x-clip"
    >
      {/* Unified Instagram-Style Borderless Top Bar */}
      <header className="sticky top-0 z-30 bg-white/92 dark:bg-black/92 backdrop-blur-2xl pt-safe">
        <div className="max-w-3xl mx-auto h-12 px-4 flex items-center justify-between gap-2">
          <div className="min-w-[76px] shrink-0 flex items-center justify-start">
            {(isOtherUser || showBackButton) && (
              <BackButton id="profile-top-back-btn" onClick={onBack} />
            )}
          </div>

          <div className="flex-1 min-w-0 flex items-center justify-center gap-1.5 px-1" />

          <div className="min-w-[76px] shrink-0 flex items-center justify-end">
            {!isOtherUser ? (
              <HamburgerButton
                id="profile-top-more-button"
                ariaLabel={t('settings_title', 'Settings')}
                onClick={() => {
                  if (onOpenSettings) onOpenSettings();
                  else setShowSettingsPage(true);
                }}
              />
            ) : (
              <HamburgerButton
                id="other-profile-top-menu-btn"
                ariaLabel={t('more_options', 'More options')}
                ariaExpanded={isOtherProfileMenuOpen}
                ariaHaspopup="menu"
                onClick={() => {
                  setIsOtherAccountInfoOpen(false);
                  setIsOtherProfileMenuOpen(true);
                }}
              />
            )}
          </div>
        </div>
      </header>

      <div className="max-w-3xl mx-auto">
        {/* Unified Profile Header */}
        <section className="px-4 pt-4 pb-5 space-y-3.5">
          <div className="flex items-center gap-3.5 sm:gap-5">
            <Avatar
              src={displayUser.avatar}
              name={displayUser.name}
              size="xl"
              onClick={isOtherUser ? undefined : onOpenEditProfile}
              className="!w-[76px] !h-[76px] min-[400px]:!w-[84px] min-[400px]:!h-[84px] sm:!w-[88px] sm:!h-[88px]"
            />

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[19px] sm:text-[22px] font-bold tracking-tight truncate leading-tight">
                  {displayUser.name}
                </h2>
                {renderBadge() && (
                  isOtherUser ? (
                    <span className="shrink-0 inline-flex items-center">{renderBadge()}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowPremiumModal(true)}
                      className="shrink-0 inline-flex items-center cursor-pointer bg-transparent border-0 p-0"
                      aria-label={t('profile_badge', 'Profile badge')}
                    >
                      {renderBadge()}
                    </button>
                  )
                )}
              </div>
              <div className="flex items-center gap-2 min-w-0 mt-0.5">
                <p className="text-[14px] sm:text-[15px] text-[#8E8E93] truncate leading-snug">
                  @{cleanUsername}
                </p>
                {displayReadingStreak > 0 &&
                  (isOtherUser || currentUser.showStreakBadges !== false) && (
                    <span
                      data-testid="profile-reading-streak"
                      title={`Reading streak: ${displayReadingStreak} ${
                        displayReadingStreak === 1 ? 'day' : 'days'
                      }`}
                      className="inline-flex items-center gap-0.5 text-[13px] font-medium text-[#FF9500] tabular-nums shrink-0"
                    >
                      <Flame className="w-3.5 h-3.5 fill-[#FF9500]/25 shrink-0" strokeWidth={2} aria-hidden="true" />
                      <span>{displayReadingStreak}</span>
                    </span>
                  )}
              </div>

              {/* Clean Tabular 3-Stat Row (Always Visible & Responsive Across Mobile Widths) */}
              <div className="flex items-center justify-between gap-2 sm:justify-start sm:gap-8 mt-2.5 tabular-nums">
                <button
                  id="profile-stat-subscribers-btn"
                  type="button"
                  onClick={() => {
                    if (!canViewProfileContent) {
                      showToast(
                        isBlocked ? 'Unblock to view account activity' : 'This account is private',
                        { type: 'info' }
                      );
                      return;
                    }
                    setFollowSheetMode('followers');
                  }}
                  className="min-w-0 text-left cursor-pointer ios-press bg-transparent border-0 p-0"
                >
                  <span className="text-[16px] sm:text-[18px] font-semibold block leading-tight truncate">
                    {formatLocalizedNumber(displayUser.followersCount ?? 0, language)}
                  </span>
                  <span className="text-[12px] sm:text-[13px] text-[#8E8E93] block leading-tight truncate mt-0.5">
                    {t('subscribers', 'Subscribers')}
                  </span>
                </button>

                <button
                  id="profile-stat-subscriptions-btn"
                  type="button"
                  onClick={() => {
                    if (!canViewProfileContent) {
                      showToast(
                        isBlocked ? 'Unblock to view account activity' : 'This account is private',
                        { type: 'info' }
                      );
                      return;
                    }
                    setFollowSheetMode('following');
                  }}
                  className="min-w-0 text-left cursor-pointer ios-press bg-transparent border-0 p-0"
                >
                  <span className="text-[16px] sm:text-[18px] font-semibold block leading-tight truncate">
                    {formatLocalizedNumber(
                      isOtherUser
                        ? displayUser.followingCount ?? 0
                        : followingIds.length || displayUser.followingCount || 0,
                      language
                    )}
                  </span>
                  <span className="text-[12px] sm:text-[13px] text-[#8E8E93] block leading-tight truncate mt-0.5">
                    {t('subscriptions', 'Subscriptions')}
                  </span>
                </button>

                <button
                  id="profile-stat-likes-btn"
                  type="button"
                  onClick={() => {
                    if (!isOtherUser) {
                      setActiveTab('library');
                      setLibraryTab('likes');
                    }
                  }}
                  className={`min-w-0 text-left bg-transparent border-0 p-0 ${
                    !isOtherUser ? 'cursor-pointer ios-press' : 'cursor-default'
                  }`}
                >
                  <span className="text-[16px] sm:text-[18px] font-semibold block leading-tight truncate">
                    {formatLocalizedNumber(totalLikesCount, language)}
                  </span>
                  <span className="text-[12px] sm:text-[13px] text-[#8E8E93] block leading-tight truncate mt-0.5">
                    {t('profile_stat_likes', 'Likes')}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Bio */}
          {displayUser.bio && (
            <p className="text-[14.5px] sm:text-[15px] text-black/85 dark:text-white/85 leading-relaxed break-words">
              <EmojiText text={displayUser.bio} />
            </p>
          )}

          {/* Clean Action Buttons (Text Only) */}
          {isOtherUser ? (
            isBlocked ? (
              <div className="pt-1">
                <Button
                  id="profile-btn-unblock"
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={() => {
                    const nextBlocked = (currentUser.blockedUserIds || []).filter(
                      (id) => id !== displayUser.id
                    );
                    onUpdateUser?.({ blockedUserIds: nextBlocked });
                    showToast(`Unblocked ${displayUser.name}`, { type: 'success' });
                  }}
                >
                  {t('unblock', 'Unblock')} @{displayUser.username}
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <Button
                  id="profile-btn-follow"
                  variant={isFollowed ? 'secondary' : 'primary'}
                  size="md"
                  className="min-w-0"
                  aria-label={
                    isFollowed
                      ? t('unsubscribe', 'Unsubscribe')
                      : t('subscribe', 'Subscribe')
                  }
                  title={
                    isFollowed
                      ? t('unsubscribe', 'Unsubscribe')
                      : t('subscribe', 'Subscribe')
                  }
                  onClick={() => onToggleFollow?.(displayUser.id)}
                >
                  {isFollowed
                    ? t('subscribed', 'Subscribed')
                    : t('subscribe', 'Subscribe')}
                </Button>
                <Button
                  id="profile-btn-message"
                  variant="secondary"
                  size="md"
                  className="min-w-0"
                  disabled={!canMessage}
                  title={
                    !canMessage
                      ? 'This user does not accept direct messages'
                      : undefined
                  }
                  onClick={() => {
                    if (!canMessage) {
                      showToast('This user has turned off direct messages', { type: 'info' });
                      return;
                    }
                    onSendMessage?.(displayUser.id);
                  }}
                >
                  {canMessage ? t('nav_messages', 'Message') : 'Messages Off'}
                </Button>
              </div>
            )
          ) : (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Button
                id="profile-btn-edit-profile"
                variant="secondary"
                size="md"
                className="min-w-0"
                onClick={onOpenEditProfile}
              >
                {t('edit_profile', 'Edit Profile')}
              </Button>
              <Button
                id="profile-btn-premium"
                variant="primary"
                size="md"
                className="min-w-0"
                onClick={() => setShowPremiumModal(true)}
              >
                Premium
              </Button>
            </div>
          )}
        </section>

        {/* UNIFIED PROFILE BODY (Same 4-Section Navigation & Layout for Own & Public Profiles) */}
        {isOtherUser && isBlocked ? (
          <div id="profile-blocked-notice" className="px-4 pt-6">
            <EmptyState
              icon={<ShieldBan className="w-6 h-6" />}
              title={`@${displayUser.username} is blocked`}
              description="You won't see posts or messages from this account while it's blocked."
            />
          </div>
        ) : isOtherUser && isPrivateLocked ? (
          <div id="profile-private-notice" className="px-4 pt-6">
            <EmptyState
              icon={<Lock className="w-6 h-6" />}
              title={t('private_account_title', 'This Account is Private')}
              description={`Subscribe to @${displayUser.username} to see their posts and public activity.`}
            />
          </div>
        ) : (
          <>
            <div className="px-4 pt-1 pb-2 sticky top-[48px] z-20 bg-white/95 dark:bg-black/95 backdrop-blur-xl">
              <div
                role="tablist"
                aria-label={t('profile_sections', 'Profile sections')}
                className="flex items-center justify-between gap-2 sm:gap-6"
              >
                {(
                  [
                    { id: 'posts' as const, label: t('posts', 'Posts') },
                    { id: 'library' as const, label: t('library', 'Library') },
                    { id: 'reposts' as const, label: t('reposts_tab', 'Reposts') },
                    { id: 'achievements' as const, label: t('achievements', 'Achievements') },
                  ] as const
                ).map((tab) => {
                  const tabActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      id={isOtherUser ? `other-profile-tab-${tab.id}` : `profile-tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={tabActive}
                      onClick={() => {
                        if (tab.id === 'library' && activeTab === 'library' && !isOtherUser) {
                          setLibraryTab(null);
                        } else {
                          setActiveTab(tab.id);
                        }
                      }}
                      className={`relative min-h-[44px] inline-flex items-center px-0 pt-1 pb-2 text-[14px] min-[390px]:text-[15px] sm:text-[16px] font-semibold tracking-tight whitespace-nowrap shrink-0 transition-colors cursor-pointer bg-transparent border-0 ${
                        tabActive
                          ? 'text-black dark:text-white'
                          : 'text-[#8E8E93] hover:text-black dark:hover:text-white'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {tabActive && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-black dark:bg-white"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {activeTab === 'posts' ? (
              <div id="profile-posts-section" className="px-4 pt-1">
                {isLoadingPosts ? (
                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                    {[0, 1, 2].map((idx) => (
                      <div key={idx} className="py-4 space-y-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full ios-skeleton" />
                          <div className="h-3.5 w-32 rounded ios-skeleton" />
                        </div>
                        <div className="h-4 w-4/5 rounded ios-skeleton" />
                        <div className="h-4 w-2/3 rounded ios-skeleton" />
                      </div>
                    ))}
                  </div>
                ) : postsError ? (
                  <EmptyState
                    icon={<AlertCircle className="w-6 h-6" />}
                    title={t('unable_to_load_posts', 'Unable to load posts')}
                    description={postsError}
                  />
                ) : userPosts.length === 0 ? (
                  <EmptyState
                    icon={<BookOpen className="w-6 h-6" />}
                    title={t('no_posts_yet', 'No posts yet')}
                    description={
                      isOtherUser
                        ? `Posts shared by ${displayUser.name} will appear here.`
                        : 'Posts you publish will appear here.'
                    }
                  />
                ) : (
                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                    {userPosts.map((post) => {
                      const isLiked = Boolean(post.userReaction);
                      const mediaList = Array.isArray(post.mediaUrls) ? post.mediaUrls : [];
                      return (
                        <article
                          key={post.id}
                          id={`profile-post-item-${post.id}`}
                          onClick={(e) => handleProfilePostArticleClick(e, post.id)}
                          className="relative py-4 space-y-2.5 cursor-pointer"
                        >
                          {heartPopPostId === post.id && (
                            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                              <Heart className="w-12 h-12 text-[#FF3B30] fill-[#FF3B30] drop-shadow-sm animate-ios-heart-pop" />
                            </div>
                          )}
                          <div className="flex items-center gap-2.5">
                            <Avatar
                              src={post.authorAvatar || displayUser.avatar}
                              name={post.authorName || displayUser.name}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="text-[14px] font-semibold text-black dark:text-white truncate">
                                {post.authorName || displayUser.name}
                              </span>
                              {(post.authorVerified || displayUser.isVerified) && (
                                <VerifiedBadge size={13} />
                              )}
                              <span className="text-[13px] text-[#8E8E93] truncate">
                                @{post.authorUsername || displayUser.username}
                              </span>
                              <span className="text-[13px] text-[#8E8E93]">
                                · {formatRelativePostTime(post.createdAt)}
                              </span>
                            </div>
                          </div>

                          {post.content && (
                            <p className="text-[15px] leading-[1.45] text-black/90 dark:text-white/90 break-words">
                              <EmojiText text={post.content} />
                            </p>
                          )}

                          {mediaList.length > 0 && (
                            <div
                              className={`grid gap-1.5 ${
                                mediaList.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                              }`}
                            >
                              {mediaList.slice(0, 2).map((url, mIdx) => (
                                <div
                                  key={mIdx}
                                  className="rounded-2xl overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E]"
                                >
                                  <SmartImage
                                    src={url}
                                    alt={post.authorName || displayUser.name}
                                    aspectClassName={
                                      mediaList.length > 1
                                        ? 'aspect-square w-full'
                                        : 'aspect-[16/10] w-full'
                                    }
                                  />
                                </div>
                              ))}
                            </div>
                          )}

                          {post.linkPreview && (
                            <a
                              href={post.linkPreview.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="block rounded-2xl overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E] transition-opacity hover:opacity-90"
                            >
                              {post.linkPreview.image && (
                                <SmartImage
                                  src={post.linkPreview.image}
                                  alt={post.linkPreview.title}
                                  aspectClassName="aspect-[16/9] w-full"
                                />
                              )}
                              <div className="p-3 space-y-0.5">
                                <p className="text-[12px] text-[#8E8E93] flex items-center gap-1">
                                  <span>{post.linkPreview.siteName || 'enmmoe'}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </p>
                                <p className="text-[15px] font-semibold text-black dark:text-white line-clamp-1">
                                  {post.linkPreview.title}
                                </p>
                              </div>
                            </a>
                          )}

                          {post.poll && (
                            <div className="space-y-1.5 pt-0.5">
                              <p className="text-[14px] font-semibold">{post.poll.question}</p>
                              <div className="space-y-1.5">
                                {post.poll.options.map((opt) => {
                                  const voted = post.poll?.userVotedOptionId === opt.id;
                                  const pct = post.poll?.totalVotes
                                    ? Math.round((opt.votes / post.poll.totalVotes) * 100)
                                    : 0;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onVotePoll?.(post.id, opt.id);
                                      }}
                                      className={`w-full px-3.5 py-2 rounded-xl text-[14px] font-medium flex items-center justify-between cursor-pointer ios-press ${
                                        voted
                                          ? 'bg-[#0A84FF]/12 text-[#0A84FF] font-semibold'
                                          : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-black dark:text-white'
                                      }`}
                                    >
                                      <span className="truncate">{opt.text}</span>
                                      <span className="tabular-nums text-[#8E8E93] ml-2">
                                        {pct}%
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-0.5 -ml-1.5 text-[13px] text-[#8E8E93]">
                            <div className="flex items-center gap-5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onReactPost?.(post.id, 'love');
                                }}
                                aria-label={t('like_post', 'Like post')}
                                className={`min-h-[34px] px-1.5 inline-flex items-center gap-1.5 cursor-pointer ios-press ${
                                  isLiked ? 'text-[#0A84FF] font-semibold' : ''
                                }`}
                              >
                                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                                <span className="tabular-nums">{post.likesCount}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenComments?.(post.id);
                                }}
                                aria-label={t('comments', 'Comments')}
                                className="min-h-[34px] px-1.5 inline-flex items-center gap-1.5 hover:text-black dark:hover:text-white cursor-pointer ios-press"
                              >
                                <MessageCircle className="w-4 h-4" />
                                <span className="tabular-nums">{post.commentsCount}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleRepost?.(post.id);
                                }}
                                aria-label={post.isReposted ? t('remove_repost', 'Remove repost') : t('repost', 'Repost')}
                                className={`min-h-[34px] px-1.5 inline-flex items-center gap-1.5 cursor-pointer ios-press ${
                                  post.isReposted ? 'text-[#0A84FF] font-semibold' : ''
                                }`}
                              >
                                <Repeat2 className="w-4 h-4" />
                                <span className="tabular-nums">{post.sharesCount}</span>
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleSave?.(post.id);
                              }}
                              aria-label={post.isSaved ? t('remove_bookmark', 'Remove bookmark') : t('save_post', 'Save post')}
                              className={`min-w-[34px] min-h-[34px] flex items-center justify-center cursor-pointer ios-press ${
                                post.isSaved ? 'text-[#0A84FF]' : 'text-[#8E8E93]'
                              }`}
                            >
                              <Bookmark
                                className={`w-4 h-4 ${post.isSaved ? 'fill-current' : ''}`}
                              />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : activeTab === 'library' ? (
              isOtherUser ? (
                <div id="profile-library-section" className="px-4 pt-2 space-y-4">
                  {displayUser.isReadingActivityPublic === false ? (
                    <EmptyState
                      icon={<Lock className="w-6 h-6" />}
                      title={t('library_is_private', 'Library is Private')}
                      description={`@${displayUser.username}'s library activity is private.`}
                    />
                  ) : otherAuthoredSeries.length === 0 ? (
                    <EmptyState
                      icon={<BookOpen className="w-6 h-6" />}
                      title={t('no_public_library', 'No public library items yet')}
                      description={`Public library items shared by ${displayUser.name} will appear here.`}
                    />
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <h3 className="text-[18px] font-semibold tracking-tight text-black dark:text-white">
                          Published Series
                        </h3>
                        <span className="text-[13px] font-medium text-[#8E8E93] tabular-nums">
                          {otherAuthoredSeries.length === 1
                            ? '1 series'
                            : `${otherAuthoredSeries.length} series`}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3.5 gap-y-5">
                        {otherAuthoredSeries.map((series) => (
                          <BookCover
                            key={series.id}
                            title={series.title}
                            subtitle={`${series.genre} · ${series.totalEpisodes} Eps`}
                            coverImage={series.coverImage}
                            onClick={() => handleOpenReader(series.id, 1)}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>
              ) : (
              <div id="profile-library-section" className="px-4 pt-2">
                {libraryTab === null ? (
                  /* YouTube Library-Inspired Collections List */
                  <div id="profile-library-collections" className="space-y-4">
                    {(
                      [
                        {
                          id: 'continue' as const,
                          title: t('continue_reading', 'Continue Reading'),
                          count: continueReadingItems.length,
                          countLabel:
                            continueReadingItems.length === 1
                              ? '1 series'
                              : `${continueReadingItems.length} series`,
                          thumbnail: continueReadingItems[0]?.coverImage || '',
                          icon: <Clock className="w-3.5 h-3.5" aria-hidden="true" />,
                          emptyIcon: <Clock className="w-6 h-6" aria-hidden="true" />,
                        },
                        {
                          id: 'saved' as const,
                          title: 'Favourite',
                          count: totalSavedCount,
                          countLabel:
                            totalSavedCount === 1 ? '1 item' : `${totalSavedCount} items`,
                          thumbnail:
                            savedStories[0]?.coverImage ||
                            savedPostsList.find((p) => p.mediaUrls?.length)?.mediaUrls?.[0] ||
                            '',
                          icon: <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />,
                          emptyIcon: <Bookmark className="w-6 h-6" aria-hidden="true" />,
                        },
                        {
                          id: 'completed' as const,
                          title: t('completed', 'Completed'),
                          count: completedList.length,
                          countLabel:
                            completedList.length === 1
                              ? '1 series'
                              : `${completedList.length} series`,
                          thumbnail: completedList[0]?.coverImage || '',
                          icon: <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />,
                          emptyIcon: <CheckCircle2 className="w-6 h-6" aria-hidden="true" />,
                        },
                        {
                          id: 'likes' as const,
                          title: t('liked', 'Liked'),
                          count: totalLikesCount,
                          countLabel:
                            totalLikesCount === 1 ? '1 item' : `${totalLikesCount} items`,
                          thumbnail:
                            likedSeriesItems[0]?.coverImage ||
                            likedPostsList.find((p) => p.mediaUrls?.length)?.mediaUrls?.[0] ||
                            '',
                          icon: <Heart className="w-3.5 h-3.5 fill-current" aria-hidden="true" />,
                          emptyIcon: <Heart className="w-6 h-6" aria-hidden="true" />,
                        },
                      ] as const
                    ).map((collection) => (
                      <button
                        key={collection.id}
                        id={`profile-library-tab-${collection.id}`}
                        type="button"
                        onClick={() => setLibraryTab(collection.id)}
                        className="w-full flex items-center gap-4 text-left cursor-pointer ios-press bg-transparent border-0 p-0 group"
                      >
                        <div className="w-[116px] sm:w-[128px] shrink-0">
                          <div
                            aria-hidden="true"
                            className="mx-3 h-[3px] rounded-t-full bg-black/[0.12] dark:bg-white/[0.18] mb-[2px]"
                          />
                          <div className="relative aspect-[16/10] w-full rounded-[12px] overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E]">
                            {collection.thumbnail ? (
                              <>
                                <SmartImage
                                  src={collection.thumbnail}
                                  alt={collection.title}
                                  aspectClassName="w-full h-full"
                                  className="object-cover object-[center_18%]"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent pointer-events-none" />
                                <span className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-full bg-black/65 backdrop-blur-sm text-white flex items-center justify-center">
                                  {collection.icon}
                                </span>
                              </>
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[#8E8E93]">
                                {collection.emptyIcon}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex-1 min-w-0">
                          <h3 className="text-[17px] font-semibold tracking-tight text-black dark:text-white leading-snug truncate">
                            {collection.title}
                          </h3>
                          <p className="text-[13px] text-[#8E8E93] mt-0.5 truncate tabular-nums">
                            {collection.countLabel}
                          </p>
                        </div>

                        <ChevronRight
                          className="w-[18px] h-[18px] text-[#C7C7CC] dark:text-[#48484A] shrink-0"
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>
                ) : (
                  /* Selected Collection Detail View */
                  <div id={`profile-library-collection-${libraryTab}`} className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <BackButton
                        id="profile-library-back-btn"
                        onClick={() => setLibraryTab(null)}
                      />

                      <span className="text-[13px] font-medium text-[#8E8E93] tabular-nums">
                        {libraryTab === 'continue'
                          ? continueReadingItems.length === 1
                            ? '1 series'
                            : `${continueReadingItems.length} series`
                          : libraryTab === 'saved'
                          ? totalSavedCount === 1
                            ? '1 item'
                            : `${totalSavedCount} items`
                          : libraryTab === 'completed'
                          ? completedList.length === 1
                            ? '1 series'
                            : `${completedList.length} series`
                          : totalLikesCount === 1
                          ? '1 item'
                          : `${totalLikesCount} items`}
                      </span>
                    </div>

                    <h3 className="text-[20px] font-bold tracking-tight text-black dark:text-white">
                      {libraryTab === 'continue'
                        ? t('continue_reading', 'Continue Reading')
                        : libraryTab === 'saved'
                        ? t('favourite', 'Favourite')
                        : libraryTab === 'completed'
                        ? t('completed', 'Completed')
                        : t('liked', 'Liked')}
                    </h3>

                    {libraryTab === 'continue' ? (
                      continueReadingItems.length === 0 ? (
                        <EmptyState
                          icon={<Clock className="w-6 h-6" />}
                          title={t('no_series_in_progress', 'No series in progress')}
                          description={t('series_start_reading_hint', 'Series you start reading will appear here.')}
                        />
                      ) : (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3.5 gap-y-5">
                          {continueReadingItems.map((item) => {
                            const pct = Math.min(
                              99,
                              Math.max(
                                1,
                                Math.round(
                                  (item.currentEpisode / Math.max(1, item.totalEpisodes)) * 100
                                )
                              )
                            );
                            return (
                              <BookCover
                                key={item.id}
                                title={item.title}
                                subtitle={`Ep. ${item.currentEpisode} / ${item.totalEpisodes}`}
                                coverImage={item.coverImage}
                                progressPercent={pct}
                                onClick={() =>
                                  handleOpenReader(item.webtoonId, item.currentEpisode)
                                }
                              />
                            );
                          })}
                        </div>
                      )
                    ) : libraryTab === 'saved' ? (
                      savedStories.length === 0 && savedPostsList.length === 0 ? (
                        <EmptyState
                          icon={<Bookmark className="w-6 h-6" />}
                          title={t('nothing_saved_yet', 'Nothing saved yet')}
                          description="Series and posts you save will appear here."
                        />
                      ) : (
                        <div id="profile-saved-list" className="space-y-6">
                          {savedStories.length > 0 && (
                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3.5 gap-y-5">
                              {savedStories.map((item) => (
                                <BookCover
                                  key={item.id}
                                  title={item.title}
                                  subtitle={`${item.genre} · ${item.totalEpisodes} Eps`}
                                  coverImage={item.coverImage}
                                  onClick={() => handleOpenReader(item.webtoonId, 1)}
                                />
                              ))}
                            </div>
                          )}

                          {savedPostsList.length > 0 && (
                            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                              {savedPostsList.map((post) => (
                                <article
                                  key={post.id}
                                  onClick={() => setSelectedPostId(post.id)}
                                  className="py-3.5 space-y-2 cursor-pointer"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[14px] font-semibold text-black dark:text-white truncate">
                                      {post.authorName}
                                      <span className="text-[#8E8E93] font-normal ml-1.5">
                                        @{post.authorUsername}
                                      </span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onToggleSave?.(post.id);
                                      }}
                                      aria-label={t('remove_bookmark', 'Remove bookmark')}
                                      className="inline-flex items-center gap-1 text-[13px] text-[#0A84FF] font-semibold cursor-pointer ios-press bg-transparent border-0 p-0"
                                    >
                                      <Bookmark className="w-3.5 h-3.5 fill-current" />
                                    </button>
                                  </div>
                                  {post.content && (
                                    <p className="text-[14px] leading-snug text-black/85 dark:text-white/85 line-clamp-2">
                                      <EmojiText text={post.content} />
                                    </p>
                                  )}
                                </article>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    ) : libraryTab === 'completed' ? (
                      completedList.length === 0 ? (
                        <EmptyState
                          icon={<CheckCircle2 className="w-6 h-6" />}
                          title={t('no_completed_series', 'No completed series yet')}
                          description="Series you finish reading will appear here."
                        />
                      ) : (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3.5 gap-y-5">
                          {completedList.map((item) => (
                            <BookCover
                              key={item.id}
                              title={item.title}
                              subtitle="Completed"
                              coverImage={item.coverImage}
                              progressPercent={100}
                              onClick={() => handleOpenReader(item.webtoonId, 1)}
                            />
                          ))}
                        </div>
                      )
                    ) : likedSeriesItems.length === 0 && likedPostsList.length === 0 ? (
                      <EmptyState
                        icon={<Heart className="w-6 h-6" />}
                        title={t('no_likes_yet', 'No likes yet')}
                        description="Series and posts you like will appear here."
                      />
                    ) : (
                      <div id="profile-likes-list" className="space-y-6">
                        {likedSeriesItems.length > 0 && (
                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3.5 gap-y-5">
                            {likedSeriesItems.map((series) => (
                              <BookCover
                                key={series.id}
                                title={series.title}
                                subtitle={`${series.genre} · ${series.totalEpisodes} Eps`}
                                coverImage={series.coverImage}
                                onClick={() => handleOpenReader(series.id, 1)}
                              />
                            ))}
                          </div>
                        )}

                        {likedPostsList.length > 0 && (
                          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                            {likedPostsList.map((post) => (
                              <article
                                key={post.id}
                                onClick={() => setSelectedPostId(post.id)}
                                className="py-3.5 space-y-2 cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[14px] font-semibold text-black dark:text-white truncate">
                                    {post.authorName}
                                    <span className="text-[#8E8E93] font-normal ml-1.5">
                                      @{post.authorUsername}
                                    </span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onReactPost?.(post.id, post.userReaction || 'love');
                                    }}
                                    aria-label={t('remove_like', 'Remove like')}
                                    className="inline-flex items-center gap-1 text-[13px] text-[#FF3B30] font-semibold cursor-pointer ios-press bg-transparent border-0 p-0"
                                  >
                                    <Heart className="w-3.5 h-3.5 fill-current" />
                                    <span className="tabular-nums">{post.likesCount}</span>
                                  </button>
                                </div>
                                {post.content && (
                                  <p className="text-[14px] leading-snug text-black/85 dark:text-white/85 line-clamp-2">
                                    <EmojiText text={post.content} />
                                  </p>
                                )}
                              </article>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              )
            ) : activeTab === 'reposts' ? (
              <div id="profile-reposts-section" className="px-4 pt-1">
                {isLoadingPosts ? (
                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                    {[0, 1].map((idx) => (
                      <div key={idx} className="py-4 space-y-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full ios-skeleton" />
                          <div className="h-3.5 w-32 rounded ios-skeleton" />
                        </div>
                        <div className="h-4 w-4/5 rounded ios-skeleton" />
                      </div>
                    ))}
                  </div>
                ) : postsError ? (
                  <EmptyState
                    icon={<AlertCircle className="w-6 h-6" />}
                    title={t('unable_to_load_reposts', 'Unable to load reposts')}
                    description={postsError}
                  />
                ) : repostedPosts.length === 0 ? (
                  <EmptyState
                    icon={<Repeat2 className="w-6 h-6" />}
                    title={t('no_reposts_yet', 'No reposts yet')}
                    description={
                      isOtherUser
                        ? t('user_reposts_appear_here', 'Posts reposted by {name} will appear here.', { name: displayUser.name })
                        : t('reposts_appear_here', 'Posts you repost from the feed will appear here.')
                    }
                  />
                ) : (
                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                    {repostedPosts.map((post) => {
                      const isLiked = Boolean(post.userReaction);
                      const mediaList = Array.isArray(post.mediaUrls) ? post.mediaUrls : [];
                      return (
                        <article
                          key={post.id}
                          id={`profile-repost-item-${post.id}`}
                          onClick={(e) => handleProfilePostArticleClick(e, post.id)}
                          className="relative py-4 space-y-2.5 cursor-pointer"
                        >
                          {heartPopPostId === post.id && (
                            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                              <Heart className="w-12 h-12 text-[#FF3B30] fill-[#FF3B30] drop-shadow-sm animate-ios-heart-pop" />
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#8E8E93]">
                            <Repeat2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {isOtherUser
                                ? t('user_reposted', '{name} reposted', { name: displayUser.name })
                                : t('you_reposted', 'You reposted')}
                            </span>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenUserProfile?.({
                                  id: post.authorId,
                                  name: post.authorName,
                                  username: post.authorUsername,
                                  avatar: post.authorAvatar,
                                  isVerified: post.authorVerified,
                                });
                              }}
                              aria-label={post.authorName}
                              className="shrink-0 cursor-pointer bg-transparent border-0 p-0"
                            >
                              <Avatar src={post.authorAvatar} name={post.authorName} size="sm" />
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenUserProfile?.({
                                  id: post.authorId,
                                  name: post.authorName,
                                  username: post.authorUsername,
                                  avatar: post.authorAvatar,
                                  isVerified: post.authorVerified,
                                });
                              }}
                              className="min-w-0 flex-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-left cursor-pointer bg-transparent border-0 p-0"
                            >
                              <span className="text-[14px] font-semibold text-black dark:text-white truncate">
                                {post.authorName}
                              </span>
                              {post.authorVerified && <VerifiedBadge size={13} />}
                              <span className="text-[13px] text-[#8E8E93] truncate">
                                @{post.authorUsername}
                              </span>
                              <span className="text-[13px] text-[#8E8E93]">
                                · {formatRelativePostTime(post.createdAt)}
                              </span>
                            </button>
                          </div>

                          {post.content && (
                            <p className="text-[15px] leading-[1.45] text-black/90 dark:text-white/90 break-words">
                              <EmojiText text={post.content} />
                            </p>
                          )}

                          {mediaList.length > 0 && (
                            <div
                              className={`grid gap-1.5 ${
                                mediaList.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                              }`}
                            >
                              {mediaList.slice(0, 2).map((url, mIdx) => (
                                <div
                                  key={mIdx}
                                  className="rounded-2xl overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E]"
                                >
                                  <SmartImage
                                    src={url}
                                    alt={post.authorName}
                                    aspectClassName={
                                      mediaList.length > 1
                                        ? 'aspect-square w-full'
                                        : 'aspect-[16/10] w-full'
                                    }
                                  />
                                </div>
                              ))}
                            </div>
                          )}

                          {post.linkPreview && (
                            <a
                              href={post.linkPreview.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="block rounded-2xl overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E] transition-opacity hover:opacity-90"
                            >
                              {post.linkPreview.image && (
                                <SmartImage
                                  src={post.linkPreview.image}
                                  alt={post.linkPreview.title}
                                  aspectClassName="aspect-[16/9] w-full"
                                />
                              )}
                              <div className="p-3 space-y-0.5">
                                <p className="text-[12px] text-[#8E8E93] flex items-center gap-1">
                                  <span>{post.linkPreview.siteName || 'enmmoe'}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </p>
                                <p className="text-[15px] font-semibold text-black dark:text-white line-clamp-1">
                                  {post.linkPreview.title}
                                </p>
                              </div>
                            </a>
                          )}

                          {post.poll && (
                            <div className="space-y-1.5 pt-0.5">
                              <p className="text-[14px] font-semibold">{post.poll.question}</p>
                              <div className="space-y-1.5">
                                {post.poll.options.map((opt) => {
                                  const voted = post.poll?.userVotedOptionId === opt.id;
                                  const pct = post.poll?.totalVotes
                                    ? Math.round((opt.votes / post.poll.totalVotes) * 100)
                                    : 0;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onVotePoll?.(post.id, opt.id);
                                      }}
                                      className={`w-full px-3.5 py-2 rounded-xl text-[14px] font-medium flex items-center justify-between cursor-pointer ios-press ${
                                        voted
                                          ? 'bg-[#0A84FF]/12 text-[#0A84FF] font-semibold'
                                          : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-black dark:text-white'
                                      }`}
                                    >
                                      <span className="truncate">{opt.text}</span>
                                      <span className="tabular-nums text-[#8E8E93] ml-2">
                                        {pct}%
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-0.5 -ml-1.5 text-[13px] text-[#8E8E93]">
                            <div className="flex items-center gap-5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onReactPost?.(post.id, 'love');
                                }}
                                aria-label={t('like_post', 'Like post')}
                                className={`min-h-[34px] px-1.5 inline-flex items-center gap-1.5 cursor-pointer ios-press ${
                                  isLiked ? 'text-[#0A84FF] font-semibold' : ''
                                }`}
                              >
                                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                                <span className="tabular-nums">{post.likesCount}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenComments?.(post.id);
                                }}
                                aria-label={t('comments', 'Comments')}
                                className="min-h-[34px] px-1.5 inline-flex items-center gap-1.5 hover:text-black dark:hover:text-white cursor-pointer ios-press"
                              >
                                <MessageCircle className="w-4 h-4" />
                                <span className="tabular-nums">{post.commentsCount}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleRepost?.(post.id);
                                }}
                                aria-label={t('remove_repost', 'Remove repost')}
                                className="min-h-[34px] px-1.5 inline-flex items-center gap-1.5 text-[#0A84FF] font-semibold cursor-pointer ios-press"
                              >
                                <Repeat2 className="w-4 h-4" />
                                <span className="tabular-nums">{post.sharesCount}</span>
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleSave?.(post.id);
                              }}
                              aria-label={post.isSaved ? 'Remove bookmark' : 'Save post'}
                              className={`min-w-[34px] min-h-[34px] flex items-center justify-center cursor-pointer ios-press ${
                                post.isSaved ? 'text-[#0A84FF]' : 'text-[#8E8E93]'
                              }`}
                            >
                              <Bookmark
                                className={`w-4 h-4 ${post.isSaved ? 'fill-current' : ''}`}
                              />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : isOtherUser ? (
              /* Public Achievements Tab (Scoped Strictly to Target User) */
              <div id="profile-achievements-section" className="px-4 pt-3 space-y-5">
                {displayUser.isAchievementsPublic === false ? (
                  <EmptyState
                    icon={<Lock className="w-6 h-6" />}
                    title={t('achievements_private', 'Achievements are Private')}
                    description={`@${displayUser.username}'s achievements are private.`}
                  />
                ) : publicShowcasedBadges.length === 0 && !displayUser.achievementsCount ? (
                  <EmptyState
                    icon={<BookOpen className="w-6 h-6" />}
                    title={t('no_public_achievements', 'No public achievements yet')}
                    description={`Badges showcased by ${displayUser.name} will appear here.`}
                  />
                ) : (
                  <>
                    {typeof displayUser.achievementsCount === 'number' &&
                      displayUser.achievementsCount > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-baseline justify-between">
                            <h3 className="text-[18px] font-semibold">{t('progress', 'Progress')}</h3>
                            <span className="text-[14px] font-semibold text-[#0A84FF] tabular-nums">
                              {displayUser.achievementsCount} unlocked
                            </span>
                          </div>
                          <ProgressBar
                            value={displayUser.achievementsCount}
                            max={57}
                            heightClass="h-1.5"
                          />
                        </div>
                      )}

                    {publicShowcasedBadges.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-[18px] font-semibold">{t('showcased_badges', 'Showcased Badges')}</h3>
                        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                          {publicShowcasedBadges.map((ach) => (
                            <div key={ach.id} className="py-3 flex items-center gap-3.5">
                              <div className="w-12 h-12 rounded-xl bg-[#F2F2F7] dark:bg-[#1C1C1E] overflow-hidden shrink-0 flex items-center justify-center p-1.5">
                                {ach.imageUrl ? (
                                  <SmartImage
                                    src={ach.imageUrl}
                                    alt={ach.name}
                                    aspectClassName="w-full h-full"
                                    className="object-contain"
                                  />
                                ) : (
                                  <span className="text-xl">{ach.icon}</span>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-[15px] font-semibold truncate text-black dark:text-white">
                                  {ach.name}
                                </p>
                                <p className="text-[13px] text-[#8E8E93] truncate">
                                  {ach.shortDescription}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {displayUser.joinDate && (
                      <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] text-[15px]">
                        <div className="py-3 flex items-center justify-between">
                          <span className="text-[#8E8E93]">{t('joined', 'Joined')}</span>
                          <span className="font-medium">{displayUser.joinDate}</span>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              /* Own Achievements Tab */
              <div id="profile-achievements-section" className="px-4 pt-3 space-y-6">
                {/* Clean Overall Progress */}
                <div className="space-y-2.5">
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-[18px] font-semibold">{t('progress', 'Progress')}</h3>
                    <span className="text-[14px] font-semibold text-[#0A84FF] tabular-nums">
                      {earnedAchievements.length} / 57 unlocked
                    </span>
                  </div>
                  <ProgressBar value={earnedAchievements.length} max={57} heightClass="h-1.5" />

                  <div className="grid grid-cols-3 gap-4 pt-2 tabular-nums">
                    <div>
                      <p className="text-[20px] font-bold text-black dark:text-white">
                        {totalSeriesCount}
                      </p>
                      <p className="text-[12px] text-[#8E8E93]">{t('series_label', 'Series')}</p>
                    </div>
                    <div>
                      <p className="text-[20px] font-bold text-black dark:text-white">
                        {formatLocalizedNumber(totalEpisodesRead, language)}
                      </p>
                      <p className="text-[12px] text-[#8E8E93]">{t('episodes', 'Episodes')}</p>
                    </div>
                    <div>
                      <p
                        data-testid="profile-achievements-streak"
                        className="text-[20px] font-bold text-[#0A84FF]"
                      >
                        {displayReadingStreak}d
                      </p>
                      <p className="text-[12px] text-[#8E8E93]">{t('streak', 'Streak')}</p>
                    </div>
                  </div>

                  {/* Calm 7-Day Reading History Strip */}
                  {!isOtherUser && (
                    <div
                      data-testid="profile-streak-history"
                      className="pt-2 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="font-medium text-[#8E8E93]">{t('last_7_days', 'Last 7 days')}</span>
                        <span className="text-[#8E8E93] tabular-nums">
                          Best: {activeReadingStreakState?.longestStreak || 0}d
                        </span>
                      </div>
                      <div className="grid grid-cols-7 gap-2">
                        {getLast7DaysReadingHistory(activeReadingStreakState).map((day) => {
                          const active = day.completedCount > 0;
                          return (
                            <div
                              key={day.dateKey}
                              title={`${day.dateKey}: ${day.completedCount} episode${
                                day.completedCount === 1 ? '' : 's'
                              }`}
                              className="flex flex-col items-center gap-1"
                            >
                              <div
                                className={`w-full h-7 rounded-lg flex items-center justify-center text-[12px] font-semibold tabular-nums transition-colors ${
                                  active
                                    ? 'bg-[#0A84FF] text-white'
                                    : day.isToday
                                    ? 'bg-[#F2F2F7] dark:bg-[#1C1C1E] ring-1 ring-[#0A84FF]/45 text-[#8E8E93]'
                                    : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[#8E8E93]'
                                }`}
                              >
                                {active ? day.completedCount : '·'}
                              </div>
                              <span
                                className={`text-[11px] font-medium ${
                                  day.isToday
                                    ? 'text-[#0A84FF]'
                                    : 'text-[#8E8E93]'
                                }`}
                              >
                                {day.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {canRestoreReadingStreak(activeReadingStreakState) && (
                        <button
                          type="button"
                          data-testid="restore-reading-streak-btn"
                          onClick={async () => {
                            const restored = applyLocalGraceRestore();
                            if (restored) {
                              setProgressTick((t) => t + 1);
                              socialApi
                                .restoreReadingStreak({
                                  userId: currentUser.id,
                                  dateKey: getLocalDateKey(),
                                })
                                .catch(() => {});
                              showToast('Reading streak restored with grace day', {
                                type: 'success',
                              });
                            }
                          }}
                          className="w-full min-h-[44px] px-4 rounded-xl bg-[#0A84FF]/12 text-[#0A84FF] text-[14px] font-semibold ios-press cursor-pointer"
                        >
                          Restore yesterday&apos;s streak (free grace day)
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Clean Achievements Grid */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-[18px] font-semibold">{t('badges', 'Badges')}</h3>
                      <p className="text-[13px] text-[#8E8E93]">
                        {pinnedAchievementIds.length} pinned to showcase
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAchievementsModal(true)}
                      className="text-[15px] font-medium text-[#0A84FF] cursor-pointer ios-press"
                    >
                      See All
                    </button>
                  </div>

                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                    {achievements.slice(0, 6).map((ach) => {
                      const isPinned = pinnedAchievementIds.includes(ach.id);
                      return (
                        <button
                          key={ach.id}
                          type="button"
                          onClick={() => setShowAchievementsModal(true)}
                          className={`w-full py-3 flex items-center justify-between gap-3.5 text-left cursor-pointer ios-press ${
                            !ach.isUnlocked ? 'opacity-65' : ''
                          }`}
                        >
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <div className="w-12 h-12 rounded-xl bg-[#F2F2F7] dark:bg-[#1C1C1E] overflow-hidden shrink-0 flex items-center justify-center p-1.5">
                              {ach.imageUrl && (
                                <SmartImage
                                  src={ach.imageUrl}
                                  alt={ach.name}
                                  aspectClassName="w-full h-full"
                                  className={`object-contain ${
                                    !ach.isUnlocked ? 'grayscale opacity-55' : ''
                                  }`}
                                />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="text-[15px] font-semibold truncate text-black dark:text-white">
                                {ach.name}
                              </p>
                              <p className="text-[13px] text-[#8E8E93] truncate">
                                {ach.shortDescription}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`text-[13px] font-medium shrink-0 ${
                              isPinned
                                ? 'text-[#0A84FF]'
                                : 'text-[#8E8E93] inline-flex items-center gap-1'
                            }`}
                          >
                            {ach.isUnlocked ? (
                              isPinned ? 'Pinned' : 'Unlocked'
                            ) : (
                              <>
                                <Lock className="w-3.5 h-3.5" />
                                <span>{t('locked', 'Locked')}</span>
                              </>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quiet Account Summary */}
                <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] text-[15px]">
                  <div className="py-3 flex items-center justify-between">
                    <span className="text-[#8E8E93]">{t('top_genres', 'Top Genres')}</span>
                    <span className="font-medium text-right">{t('genres_sample_list', 'Fantasy · Sci-Fi · Action')}</span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="text-[#8E8E93]">{t('reading_time', 'Reading Time')}</span>
                    <span
                      data-testid="profile-reading-time"
                      className="font-medium tabular-nums"
                    >
                      {formatReadingDuration(readingSeconds)}
                    </span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="text-[#8E8E93]">{t('joined', 'Joined')}</span>
                    <span className="font-medium">{displayUser.joinDate || 'March 2024'}</span>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modals & Sheets */}
      <AchievementShowcaseModal
        isOpen={showAchievementsModal}
        achievements={achievements}
        pinnedAchievementIds={pinnedAchievementIds}
        onTogglePinAchievement={(id) => {
          setPinnedAchievementIds((prev) => {
            const next = prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id].slice(-4);
            onUpdateUser?.({ showcasedAchievementIds: next });
            return next;
          });
        }}
        onClose={() => setShowAchievementsModal(false)}
      />

      <ProfilePrivacyModal
        isOpen={showPrivacyModal}
        currentUser={currentUser}
        onUpdatePrivacy={(settings) => onUpdateUser?.(settings)}
        onClose={() => setShowPrivacyModal(false)}
      />

      <HighlightEditorModal
        isOpen={showHighlightEditor}
        onClose={() => {
          setShowHighlightEditor(false);
          setEditingHighlight(null);
          setPreselectedArchiveStoryId(null);
        }}
        editingHighlight={editingHighlight}
        availableStories={archiveStories}
        preselectedStoryId={preselectedArchiveStoryId}
        onSave={async (payload) => {
          await onSaveHighlight?.(payload);
        }}
        onDelete={onDeleteHighlight}
      />

      <StoryArchiveModal
        isOpen={showArchiveModal}
        onClose={() => setShowArchiveModal(false)}
        currentUser={currentUser}
        creators={creators}
        archiveStories={archiveStories}
        onOpenStory={(st) => {
          setShowArchiveModal(false);
          onOpenArchivedStory?.(st);
        }}
        onCreateHighlightFromStory={(st) => {
          setShowArchiveModal(false);
          setEditingHighlight(null);
          setPreselectedArchiveStoryId(st.id);
          setShowHighlightEditor(true);
        }}
        onUpdateCloseFriends={(closeFriendIds) => onUpdateUser?.({ closeFriendIds })}
      />

      <BadgesExplanationModal
        isOpen={showBadgesExplanation}
        onClose={() => setShowBadgesExplanation(false)}
      />

      {/* Subscribers / Subscriptions Bottom Sheet */}
      <BottomSheet
        isOpen={Boolean(followSheetMode)}
        onClose={() => setFollowSheetMode(null)}
        title={
          followSheetMode === 'following'
            ? t('subscriptions', 'Subscriptions')
            : t('subscribers', 'Subscribers')
        }
      >
        <div className="px-4 py-2 divide-y divide-black/[0.06] dark:divide-white/[0.08]">
          {followListUsers.length === 0 ? (
            <EmptyState
              icon={<Users className="w-6 h-6" />}
              title={
                followSheetMode === 'following' ? 'No subscriptions yet' : 'No subscribers yet'
              }
              description={
                isOtherUser
                  ? followSheetMode === 'following'
                    ? `${displayUser.name} isn't subscribed to anyone publicly.`
                    : `No public subscribers listed for ${displayUser.name}.`
                  : 'Discover creators in Search to build your subscriptions.'
              }
            />
          ) : (
            followListUsers.map((creator) => {
              const followed = followingIds.includes(creator.id);
              const isSelfRow = creator.id === currentUser.id;
              return (
                <div
                  key={creator.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setFollowSheetMode(null);
                      if (onOpenUserProfile) {
                        onOpenUserProfile(creator);
                      } else {
                        setInspectUser(creator);
                      }
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <Avatar src={creator.avatar} name={creator.name} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="text-[15px] font-semibold truncate">
                          {creator.name}
                        </span>
                        {creator.isVerified && <VerifiedBadge size={14} />}
                      </div>
                      <p className="text-[13px] text-[#8E8E93] truncate">
                        @{creator.username}
                      </p>
                    </div>
                  </button>

                  {onToggleFollow && !isSelfRow && (
                    <Button
                      variant={followed ? 'secondary' : 'primary'}
                      size="sm"
                      aria-label={
                        followed
                          ? `Unsubscribe from ${creator.name}`
                          : `Subscribe to ${creator.name}`
                      }
                      title={
                        followed
                          ? t('unsubscribe', 'Unsubscribe')
                          : t('subscribe', 'Subscribe')
                      }
                      onClick={() => onToggleFollow(creator.id)}
                    >
                      {followed
                        ? t('subscribed', 'Subscribed')
                        : t('subscribe', 'Subscribe')}
                    </Button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </BottomSheet>

      <AnimatePresence>
        {inspectUser && (
          <UserProfileModal
            isOpen={!!inspectUser}
            user={inspectUser}
            currentUser={currentUser}
            creators={creators}
            posts={safePosts}
            isFollowing={(currentUser.followingIds || []).includes(inspectUser.id)}
            onToggleFollow={(id) => onToggleFollow?.(id)}
            onSendMessage={(targetId) => {
              setInspectUser(null);
              onSendMessage?.(targetId);
            }}
            onOpenEditProfile={onOpenEditProfile}
            onOpenBadgeInfo={() => setShowBadgesExplanation(true)}
            onOpenUserProfile={onOpenUserProfile}
            onOpenStoryReader={(bookId, ep) => {
              setInspectUser(null);
              handleOpenReader(bookId, ep);
            }}
            onUpdateUser={onUpdateUser}
            onToggleBlockUser={onToggleBlockUser}
            onOpenReportModal={onOpenReportModal}
            onReportAccount={onReportAccount}
            onClose={() => setInspectUser(null)}
          />
        )}
      </AnimatePresence>

      {activeReadingWebtoon && (
        <WebtoonReaderModal
          webtoon={activeReadingWebtoon.webtoon}
          initialEpisodeNumber={activeReadingWebtoon.episode}
          onClose={() => {
            setActiveReadingWebtoon(null);
            setProgressTick((prev) => prev + 1);
          }}
          isSubscribed={isWebtoonSubscribed(
            subscribedWebtoons,
            activeReadingWebtoon.webtoon.id,
            Boolean(activeReadingWebtoon.webtoon.isSubscribed)
          )}
          isLiked={isWebtoonLiked(
            effectiveLikedWebtoons,
            activeReadingWebtoon.webtoon.id
          )}
          onToggleSubscribe={onToggleSubscribe}
          onToggleLike={onToggleLikeWebtoon}
        />
      )}

      {/* Clean Premium & Badges BottomSheet */}
      <BottomSheet
        isOpen={showPremiumModal}
        onClose={() => setShowPremiumModal(false)}
        title={t('enmmoe_premium', 'enmmoe Premium')}
      >
        <div className="px-4 py-3 space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h4 className="text-[20px] font-bold tracking-tight truncate">
                  {currentUser.name}
                </h4>
                {selectedStatusIcon === 'verified' ? (
                  <BlueVerifiedBadge size={18} />
                ) : selectedStatusIcon !== 'none' ? (
                  <TelegramPremiumStar size={18} />
                ) : null}
              </div>
              <p className="text-[14px] text-[#8E8E93] mt-0.5">
                {selectedStatusIcon === 'none'
                  ? 'Standard account'
                  : selectedStatusIcon === 'verified'
                  ? 'Verified profile badge'
                  : 'Premium status active'}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-[13px] font-medium text-[#8E8E93]">
              Profile Badge
            </p>
            <div className="grid grid-cols-4 p-1 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] gap-1">
              {[
                { icon: 'verified', label: 'Verified' },
                { icon: 'star', label: 'Star' },
                { icon: 'premium', label: 'Premium' },
                { icon: 'none', label: 'None' },
              ].map((opt) => {
                const selected = selectedStatusIcon === opt.icon;
                return (
                  <button
                    key={opt.icon}
                    type="button"
                    onClick={() => setSelectedStatusIcon(opt.icon)}
                    className={`min-h-[40px] rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
                      selected
                        ? 'bg-white dark:bg-[#1C1C1E] text-[#0A84FF] shadow-xs'
                        : 'text-[#8E8E93] hover:text-black dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => {
              onUpdateUser?.({
                isVerified: selectedStatusIcon === 'verified',
                isPremium: selectedStatusIcon !== 'none',
                premiumStatusIcon:
                  selectedStatusIcon === 'none' ? undefined : selectedStatusIcon,
              });
              showToast('Premium status updated', { type: 'success' });
              setShowPremiumModal(false);
            }}
          >
            Save Settings
          </Button>
        </div>
      </BottomSheet>

      {/* Post Detail Sheet (Opened when tapping a post in Posts or Reposts) */}
      <BottomSheet
        isOpen={Boolean(selectedPost)}
        onClose={() => setSelectedPostId(null)}
        title={t('posts', 'Post')}
      >
        {selectedPost && (
          <div id="profile-post-detail-sheet" className="px-4 py-3 space-y-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedPostId(null);
                  if (selectedPost.authorId !== currentUser.id) {
                    onOpenUserProfile?.({
                      id: selectedPost.authorId,
                      name: selectedPost.authorName,
                      username: selectedPost.authorUsername,
                      avatar: selectedPost.authorAvatar,
                      isVerified: selectedPost.authorVerified,
                    });
                  }
                }}
                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer bg-transparent border-0 p-0"
              >
                <Avatar src={selectedPost.authorAvatar} name={selectedPost.authorName} size="md" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[16px] font-semibold text-black dark:text-white truncate">
                      {selectedPost.authorName}
                    </span>
                    {selectedPost.authorVerified && <VerifiedBadge size={14} />}
                  </div>
                  <p className="text-[13px] text-[#8E8E93] truncate">
                    @{selectedPost.authorUsername} · {formatRelativePostTime(selectedPost.createdAt)}
                  </p>
                </div>
              </button>
            </div>

            {selectedPost.content && (
              <p className="text-[16px] leading-[1.5] text-black dark:text-white break-words">
                <EmojiText text={selectedPost.content} />
              </p>
            )}

            {Array.isArray(selectedPost.mediaUrls) && selectedPost.mediaUrls.length > 0 && (
              <div className="space-y-2">
                {selectedPost.mediaUrls.map((url, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E]"
                  >
                    <SmartImage
                      src={url}
                      alt={selectedPost.authorName}
                      aspectClassName="aspect-[16/10] w-full"
                    />
                  </div>
                ))}
              </div>
            )}

            {selectedPost.linkPreview && (
              <a
                href={selectedPost.linkPreview.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-2xl overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E] transition-opacity hover:opacity-90"
              >
                {selectedPost.linkPreview.image && (
                  <SmartImage
                    src={selectedPost.linkPreview.image}
                    alt={selectedPost.linkPreview.title}
                    aspectClassName="aspect-[16/9] w-full"
                  />
                )}
                <div className="p-3 space-y-0.5">
                  <p className="text-[12px] text-[#8E8E93] flex items-center gap-1">
                    <span>{selectedPost.linkPreview.siteName || 'enmmoe'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </p>
                  <p className="text-[15px] font-semibold text-black dark:text-white">
                    {selectedPost.linkPreview.title}
                  </p>
                  {selectedPost.linkPreview.description && (
                    <p className="text-[13px] text-[#8E8E93]">
                      {selectedPost.linkPreview.description}
                    </p>
                  )}
                </div>
              </a>
            )}

            {selectedPost.poll && (
              <div className="space-y-2">
                <p className="text-[15px] font-semibold">{selectedPost.poll.question}</p>
                <div className="space-y-1.5">
                  {selectedPost.poll.options.map((opt) => {
                    const voted = selectedPost.poll?.userVotedOptionId === opt.id;
                    const pct = selectedPost.poll?.totalVotes
                      ? Math.round((opt.votes / selectedPost.poll.totalVotes) * 100)
                      : 0;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onVotePoll?.(selectedPost.id, opt.id)}
                        className={`w-full px-3.5 py-2.5 rounded-xl text-[14px] font-medium flex items-center justify-between cursor-pointer ios-press ${
                          voted
                            ? 'bg-[#0A84FF]/12 text-[#0A84FF] font-semibold'
                            : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-black dark:text-white'
                        }`}
                      >
                        <span className="truncate">{opt.text}</span>
                        <span className="tabular-nums text-[#8E8E93] ml-2">{pct}%</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between text-[14px] text-[#8E8E93]">
              <div className="flex items-center gap-6">
                <button
                  type="button"
                  onClick={() => onReactPost?.(selectedPost.id, 'love')}
                  className={`inline-flex items-center gap-1.5 cursor-pointer ios-press ${
                    selectedPost.userReaction ? 'text-[#0A84FF] font-semibold' : ''
                  }`}
                >
                  <Heart
                    className={`w-[18px] h-[18px] ${
                      selectedPost.userReaction ? 'fill-current' : ''
                    }`}
                  />
                  <span className="tabular-nums">{selectedPost.likesCount}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const targetId = selectedPost.id;
                    setSelectedPostId(null);
                    onOpenComments?.(targetId);
                  }}
                  aria-label={t('comments', 'Comments')}
                  className="inline-flex items-center gap-1.5 hover:text-black dark:hover:text-white cursor-pointer ios-press"
                >
                  <MessageCircle className="w-[18px] h-[18px]" />
                  <span className="tabular-nums">{selectedPost.commentsCount}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleRepost?.(selectedPost.id)}
                  aria-label={selectedPost.isReposted ? t('remove_repost', 'Remove repost') : t('repost', 'Repost')}
                  className={`inline-flex items-center gap-1.5 cursor-pointer ios-press ${
                    selectedPost.isReposted ? 'text-[#0A84FF] font-semibold' : ''
                  }`}
                >
                  <Repeat2 className="w-[18px] h-[18px]" />
                  <span className="tabular-nums">{selectedPost.sharesCount}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onToggleSave?.(selectedPost.id)}
                aria-label={selectedPost.isSaved ? t('remove_bookmark', 'Remove bookmark') : t('save_post', 'Save post')}
                className={`inline-flex items-center justify-center cursor-pointer ios-press ${
                  selectedPost.isSaved ? 'text-[#0A84FF]' : 'text-[#8E8E93]'
                }`}
              >
                <Bookmark
                  className={`w-[18px] h-[18px] ${selectedPost.isSaved ? 'fill-current' : ''}`}
                />
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Other User's Profile Hamburger Action Menu */}
      {isOtherUser && (
        <>
          <BottomSheet
            isOpen={isOtherProfileMenuOpen}
            onClose={() => {
              setIsOtherProfileMenuOpen(false);
              setIsOtherAccountInfoOpen(false);
            }}
            title={
              isOtherAccountInfoOpen
                ? t('about_this_account', 'About This Account')
                : `@${cleanUsername}`
            }
          >
            {isOtherAccountInfoOpen ? (
              <div id="other-profile-account-info" className="px-4 py-2 space-y-4">
                <div className="flex items-center justify-between -mt-1">
                  <BackButton
                    id="other-profile-info-back-btn"
                    onClick={() => setIsOtherAccountInfoOpen(false)}
                  />
                </div>

                <div className="flex items-center gap-3 px-1">
                  <Avatar src={displayUser.avatar} name={displayUser.name} size="md" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[17px] font-bold truncate">{displayUser.name}</p>
                      {renderBadge() && <span className="shrink-0">{renderBadge()}</span>}
                    </div>
                    <p className="text-[14px] text-[#8E8E93] truncate">@{cleanUsername}</p>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden text-[15px]">
                  <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                    <span className="text-[#8E8E93]">{t('account_status', 'Status')}</span>
                    <span className="font-medium text-right">
                      {displayUser.isVerified
                        ? t('verified_creator', 'Verified Creator')
                        : t('standard_account', 'Public Account')}
                    </span>
                  </div>
                  {displayUser.joinDate && (
                    <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                      <span className="text-[#8E8E93]">{t('date_joined', 'Date Joined')}</span>
                      <span className="font-medium text-right">{displayUser.joinDate}</span>
                    </div>
                  )}
                  {displayUser.location && (
                    <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                      <span className="text-[#8E8E93]">{t('location', 'Account Based In')}</span>
                      <span className="font-medium text-right">{displayUser.location}</span>
                    </div>
                  )}
                  <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                    <span className="text-[#8E8E93]">{t('subscribers', 'Subscribers')}</span>
                    <span className="font-medium tabular-nums">
                      {formatLocalizedNumber(displayUser.followersCount ?? 0, language)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div
                id="other-profile-menu-content"
                role="menu"
                aria-label={`Options for @${cleanUsername}`}
                className="px-4 py-2 space-y-3"
              >
                {/* Account & Interaction Actions */}
                <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
                  {!isBlocked && canMessage && onSendMessage && (
                    <button
                      id="other-profile-menu-message"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsOtherProfileMenuOpen(false);
                        onSendMessage(displayUser.id);
                      }}
                      className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                    >
                      <MessageCircle className="w-5 h-5 text-[#0A84FF] shrink-0" />
                      <span className="font-medium">{t('send_message', 'Send Message')}</span>
                    </button>
                  )}

                  {!isBlocked && onToggleFollow && (
                    <button
                      id="other-profile-menu-subscribe"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onToggleFollow(displayUser.id);
                        setIsOtherProfileMenuOpen(false);
                      }}
                      className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                    >
                      {isFollowed ? (
                        <UserMinus className="w-5 h-5 text-black dark:text-white shrink-0" />
                      ) : (
                        <UserPlus className="w-5 h-5 text-[#0A84FF] shrink-0" />
                      )}
                      <span className="font-medium">
                        {isFollowed
                          ? t('unsubscribe', 'Unsubscribe')
                          : t('subscribe', 'Subscribe')}
                      </span>
                    </button>
                  )}

                  {!isBlocked && onUpdateUser && (
                    <button
                      id="other-profile-menu-close-friends"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        const prev = currentUser.closeFriendIds || [];
                        const next = isInCloseFriends
                          ? prev.filter((id) => id !== displayUser.id)
                          : Array.from(new Set([...prev, displayUser.id]));
                        onUpdateUser({ closeFriendIds: next });
                        showToast(
                          isInCloseFriends
                            ? `Removed @${cleanUsername} from Close Friends`
                            : `Added @${cleanUsername} to Close Friends`,
                          { type: 'success' }
                        );
                        setIsOtherProfileMenuOpen(false);
                      }}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Star
                          className={`w-5 h-5 shrink-0 ${
                            isInCloseFriends ? 'text-[#0A84FF] fill-[#0A84FF]' : 'text-[#0A84FF]'
                          }`}
                        />
                        <span className="font-medium truncate">
                          {isInCloseFriends
                            ? t('remove_close_friends', 'Remove from Close Friends')
                            : t('add_close_friends', 'Add to Close Friends')}
                        </span>
                      </span>
                    </button>
                  )}

                  {!isBlocked && onUpdateUser && (
                    <button
                      id="other-profile-menu-mute-stories"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        const prev = currentUser.mutedStoryAuthorIds || [];
                        const next = isStoryMuted
                          ? prev.filter((id) => id !== displayUser.id)
                          : Array.from(new Set([...prev, displayUser.id]));
                        onUpdateUser({ mutedStoryAuthorIds: next });
                        showToast(
                          isStoryMuted
                            ? `Unmuted stories from @${cleanUsername}`
                            : `Muted stories from @${cleanUsername}`,
                          { type: 'info' }
                        );
                        setIsOtherProfileMenuOpen(false);
                      }}
                      className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                    >
                      {isStoryMuted ? (
                        <Volume2 className="w-5 h-5 text-[#0A84FF] shrink-0" />
                      ) : (
                        <VolumeX className="w-5 h-5 text-[#8E8E93] shrink-0" />
                      )}
                      <span className="font-medium">
                        {isStoryMuted
                          ? t('unmute_stories', 'Unmute Stories')
                          : t('mute_stories', 'Mute Stories')}
                      </span>
                    </button>
                  )}

                  <button
                    id="other-profile-menu-copy-link"
                    type="button"
                    role="menuitem"
                    onClick={handleCopyProfileLink}
                    className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                  >
                    <Link2 className="w-5 h-5 text-[#0A84FF] shrink-0" />
                    <span className="font-medium">{t('copy_profile_url', 'Copy Profile URL')}</span>
                  </button>

                  <button
                    id="other-profile-menu-about"
                    type="button"
                    role="menuitem"
                    onClick={() => setIsOtherAccountInfoOpen(true)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <Info className="w-5 h-5 text-[#0A84FF] shrink-0" />
                      <span className="font-medium">
                        {t('about_this_account', 'About This Account')}
                      </span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#C7C7CC] shrink-0" />
                  </button>
                </div>

                {/* Safety & Moderation Actions */}
                <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
                  <button
                    id="other-profile-menu-block"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsOtherProfileMenuOpen(false);
                      if (isBlocked) {
                        handleSetBlockState(false);
                      } else {
                        setIsBlockConfirmOpen(true);
                      }
                    }}
                    className={`w-full px-4 py-3.5 flex items-center gap-3 text-left text-[16px] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer ${
                      isBlocked ? 'text-[#0A84FF]' : 'text-[#FF3B30]'
                    }`}
                  >
                    <Ban className="w-5 h-5 shrink-0" />
                    <span className="font-semibold">
                      {isBlocked
                        ? `${t('unblock', 'Unblock')} @${cleanUsername}`
                        : `${t('block', 'Block')} @${cleanUsername}`}
                    </span>
                  </button>

                  <button
                    id="other-profile-menu-report"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsOtherProfileMenuOpen(false);
                      if (onOpenReportModal) {
                        onOpenReportModal(displayUser.id);
                      } else {
                        setLocalReportTargetId(displayUser.id);
                      }
                    }}
                    className="w-full px-4 py-3.5 flex items-center gap-3 text-left text-[16px] text-[#FF3B30] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                  >
                    <Flag className="w-5 h-5 shrink-0" />
                    <span className="font-semibold">
                      {t('report_account', 'Report')} @{cleanUsername}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </BottomSheet>

          {/* Block Confirmation Dialog */}
          <Dialog
            isOpen={isBlockConfirmOpen}
            onClose={() => setIsBlockConfirmOpen(false)}
            title={`${t('block', 'Block')} @${cleanUsername}?`}
            description={`They won't be able to message you or find your posts and stories on enmmoe.`}
            confirmLabel={t('block', 'Block')}
            cancelLabel={t('cancel', 'Cancel')}
            destructive
            onConfirm={() => handleSetBlockState(true)}
          />

          {/* Local Fallback ReportModal when rendered outside root App (e.g., inside modals) */}
          <ReportModal
            isOpen={Boolean(localReportTargetId)}
            onClose={() => setLocalReportTargetId(null)}
            targetId={localReportTargetId || ''}
            onSubmitReport={(id, reason) => {
              onReportAccount?.(id, reason);
            }}
          />
        </>
      )}
    </div>
  );
};
