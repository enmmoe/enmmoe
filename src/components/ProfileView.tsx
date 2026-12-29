import React, { useState, useMemo, useEffect, useRef } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  Ban,
  BookOpen,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Flag,
  Footprints,
  Gamepad2,
  Heart,
  Info,
  Link2,
  Lock,
  MessageCircle,
  Repeat2,
  Settings,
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
  INITIAL_SAVED_STORIES,
} from '../data/achievementsData';
import { INITIAL_CREATORS } from '../data/socialMockData';
import { WebtoonItem, getCanonicalWebtoonId } from '../data/webtoonData';
import { toLegacyWebtoonItem } from '../utils/webtoonCatalogApi';
import { useWebtoonCatalog } from '../utils/useWebtoonCatalog';
import { formatLocalizedNumber, formatLocalizedTime, useLanguage } from '../utils/i18n';
import { getAuthoredWebtoons, resolvePublicUser } from '../utils/profileResolver';
import {
  formatReadingDuration,
  loadReadingStreakState,
} from '../utils/streaks';
import {
  IS_PRODUCTION_BUILD,
  ensureAuthSession,
  hasAuthenticatedSession,
  socialApi,
} from '../utils/socialSync';
import { triggerHaptic } from '../utils/telegram';
import {
  CHAPTER_COMMENTS_KEY,
  getLikedWebtoonItemsFromCatalog,
  getWebtoonPrefsStorageKey,
  isWebtoonLiked,
  isWebtoonSubscribed,
  loadLikedWebtoons,
  loadPinnedAchievementIds,
  savePinnedAchievementIds,
} from '../utils/webtoonInteractions';
import { safeStorage } from '../utils/storage';
import { EmojiText } from './AppleEmoji';
import { BackButton } from './BackButton';
import { EnmmoeLogo } from './EnmmoeLogo';
import { HamburgerButton } from './HamburgerButton';
import { useBackLayer, useOptionalNavigation } from '../navigation/NavigationContext';
import { ProfileViewsScreen } from './ProfileViewsScreen';
import {
  BadgesExplanationModal,
  BlueVerifiedBadge,
  TelegramPremiumStar,
} from './Badges';
import { AchievementShowcaseModal } from './AchievementShowcaseModal';
import { AchievementDetailSheet } from './AchievementDetailSheet';
import {
  AchievementShieldBadge,
  PersonalRecordCardData,
  getAchievementBadgeNumber,
} from './AchievementShieldBadge';
import { ProfilePrivacyModal } from './ProfilePrivacyModal';
import { ReportModal } from './ReportModal';
import { HighlightEditorModal, StoryArchiveModal } from './StoryHighlightsModal';
import { ChunkErrorBoundary, lazyWithRetry } from './ChunkErrorBoundary';

const loadSettingsView = () =>
  import('./SettingsView').then((m) => ({ default: m.SettingsView }));
const SettingsView = lazyWithRetry(loadSettingsView);
const UserProfileModal = lazyWithRetry(() =>
  import('./UserProfileModal').then((m) => ({ default: m.UserProfileModal }))
);
import { WebtoonReaderModal, getAllReadingProgress } from './WebtoonReaderModal';
import {
  Avatar,
  AppIcon,
  BookCover,
  BottomSheet,
  Button,
  Dialog,
  EmptyState,
  ProgressBar,
  SegmentedControl,
  SkeletonBox,
  SmartImage,
  VerifiedBadge,
  useNearestScrollScrolled,
  useToast,
} from './ui';

function PostsTabIcon({ active = false }: { active?: boolean }) {
  return active ? (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      className="w-6 h-6 shrink-0 transition-opacity duration-200 opacity-100"
      aria-hidden="true"
    >
      <rect x="2.75" y="2.75" width="8.25" height="8.25" rx="2.5" />
      <rect x="13" y="2.75" width="8.25" height="8.25" rx="2.5" />
      <rect x="2.75" y="13" width="8.25" height="8.25" rx="2.5" />
      <rect x="13" y="13" width="8.25" height="8.25" rx="2.5" />
    </svg>
  ) : (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
      className="w-6 h-6 shrink-0 transition-opacity duration-200 opacity-85"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="7.75" height="7.75" rx="2.25" />
      <rect x="13.25" y="3" width="7.75" height="7.75" rx="2.25" />
      <rect x="3" y="13.25" width="7.75" height="7.75" rx="2.25" />
      <rect x="13.25" y="13.25" width="7.75" height="7.75" rx="2.25" />
    </svg>
  );
}

function LibraryTabIcon({ active = false }: { active?: boolean }) {
  return active ? (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      className="w-6 h-6 shrink-0 transition-opacity duration-200 opacity-100"
      aria-hidden="true"
    >
      <path d="M6.85 2.6h10.3c1.57 0 2.85 1.28 2.85 2.85v14.87c0 .88-.97 1.4-1.69.91l-5.73-3.92a1.02 1.02 0 0 0-1.16 0l-5.73 3.92c-.72.49-1.69-.03-1.69-.91V5.45C4 3.88 5.28 2.6 6.85 2.6Z" />
    </svg>
  ) : (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
      className="w-6 h-6 shrink-0 transition-opacity duration-200 opacity-85"
      aria-hidden="true"
    >
      <path d="M7 3h10a2.25 2.25 0 0 1 2.25 2.25v14.88c0 .67-.74 1.07-1.29.7l-5.41-3.71a.98.98 0 0 0-1.1 0l-5.41 3.71c-.55.37-1.29-.03-1.29-.7V5.25A2.25 2.25 0 0 1 7 3Z" />
    </svg>
  );
}

function RepostsTabIcon({ active = false }: { active?: boolean }) {
  const strokeWidth = active ? 2.2 : 1.8;
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`w-[26px] h-[26px] shrink-0 transition-opacity duration-200 rtl:-scale-x-100 ${
        active ? 'opacity-100' : 'opacity-85'
      }`}
      aria-hidden="true"
    >
      <path
        d="M5.25 13.75V11.25A4.75 4.75 0 0 1 10 6.5h6"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.75 3.25 16 6.5l-3.25 3.25"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18.75 10.25v2.5A4.75 4.75 0 0 1 14 17.5H8"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.25 14.25 8 17.5l3.25 3.25"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AchievementsTabIcon({ active = false }: { active?: boolean }) {
  return active ? (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-6 h-6 shrink-0 transition-opacity duration-200 opacity-100"
      aria-hidden="true"
    >
      <path
        d="M5.75 4.25A1.5 1.5 0 0 1 7.25 2.75h9.5a1.5 1.5 0 0 1 1.5 1.5V7.5a6.25 6.25 0 0 1-12.5 0V4.25Z"
        fill="currentColor"
      />
      <path
        d="M5.75 5H4.25A1.5 1.5 0 0 0 2.75 6.5v1.35A3.15 3.15 0 0 0 5.9 11h.65M18.25 5h1.5a1.5 1.5 0 0 1 1.5 1.5v1.35A3.15 3.15 0 0 1 18.1 11h-.65M12 13.5v4.5"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="7.25" y="17.75" width="9.5" height="3.25" rx="1.625" fill="currentColor" />
    </svg>
  ) : (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
      className="w-6 h-6 shrink-0 transition-opacity duration-200 opacity-85"
      aria-hidden="true"
    >
      <path d="M6 4.25A1.25 1.25 0 0 1 7.25 3h9.5A1.25 1.25 0 0 1 18 4.25V7.5a6 6 0 0 1-12 0V4.25Z" />
      <path d="M6 5H4.25A1.25 1.25 0 0 0 3 6.25v1.5a3 3 0 0 0 3 3" />
      <path d="M18 5h1.75A1.25 1.25 0 0 1 21 6.25v1.5a3 3 0 0 1-3 3" />
      <path d="M12 13.5V18" />
      <rect x="7.5" y="18" width="9" height="3" rx="1.5" />
    </svg>
  );
}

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
  onOpenAccountSwitcher?: () => void;
  onDeleteAccount?: () => void;
  onOpenEditProfile?: () => void;
  onOpenProfileViews?: () => void;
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
  onOpenGame?: () => void;
}

const PRODUCTION_ACHIEVEMENTS_CATALOG: AchievementItem[] = INITIAL_ACHIEVEMENTS.map((ach) => ({
  ...ach,
  isUnlocked: false,
  unlockedDate: undefined,
  progress: ach.progress ? { ...ach.progress, current: 0 } : undefined,
}));

export const ProfileView: React.FC<ProfileViewProps> = React.memo(({
  currentUser,
  creators = IS_PRODUCTION_BUILD ? [] : INITIAL_CREATORS,
  profileUser,
  posts = [],
  onOpenSettings,
  onOpenAccountSwitcher,
  onDeleteAccount,
  onOpenEditProfile,
  onOpenProfileViews,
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
  onOpenGame,
}) => {
  const { language, isRtl, t } = useLanguage();
  const { showToast } = useToast();

  const safePosts = useMemo(() => (Array.isArray(posts) ? posts.filter(Boolean) : []), [posts]);

  const isOtherUser = Boolean(
    profileUser && profileUser.id && profileUser.id !== currentUser.id
  );

  const { data: liveCatalogSeries } = useWebtoonCatalog({ limit: 100 });
  const liveWebtoonItems = useMemo(
    () => liveCatalogSeries.map((s) => toLegacyWebtoonItem(s)),
    [liveCatalogSeries]
  );
  const liveWebtoonById = useMemo(
    () => new Map(liveWebtoonItems.map((w) => [w.id, w])),
    [liveWebtoonItems]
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
            webtoons: liveWebtoonItems,
          })
        : currentUser,
    [isOtherUser, profileUser, currentUser, creators, safePosts, liveWebtoonItems]
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const isScrolled = useNearestScrollScrolled(rootRef, 12, displayUser.id);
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
  const [showProfileViewsPage, setShowProfileViewsPage] = useState(false);
  const lastRecordedVisitRef = useRef<string | null>(null);
  useBackLayer(libraryTab !== null, () => setLibraryTab(null), `profile-lib-${displayUser.id}`);
  useBackLayer(showSettingsPage, () => setShowSettingsPage(false), `profile-settings-${displayUser.id}`);
  useBackLayer(showProfileViewsPage, () => setShowProfileViewsPage(false), `profile-views-${displayUser.id}`);
  useBackLayer(Boolean(selectedPostId), () => setSelectedPostId(null), `profile-post-${displayUser.id}`);

  useEffect(() => {
    if (!isOtherUser || !displayUser.id || displayUser.id === currentUser.id) return;
    if (isBlocked || currentUser.profileViewsEnabled === false) return;
    const visitKey = `${currentUser.id}->${displayUser.id}`;
    if (lastRecordedVisitRef.current === visitKey) return;
    lastRecordedVisitRef.current = visitKey;

    let cancelled = false;
    (async () => {
      if (!hasAuthenticatedSession()) {
        await ensureAuthSession(currentUser.id);
      }
      if (cancelled || !hasAuthenticatedSession()) return;
      try {
        await socialApi.recordProfileView(displayUser.id);
      } catch {
        // Non-blocking background tracking; never disrupt profile viewing
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOtherUser, isBlocked, currentUser.id, currentUser.profileViewsEnabled, displayUser.id]);
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const [showAchievementsModal, setShowAchievementsModal] = useState(false);
  const [selectedAchievement, setSelectedAchievement] = useState<AchievementItem | null>(null);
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
    if (raw && raw !== 'verified') return raw;
    return currentUser.isPremium ? 'star' : 'none';
  });

  const [pinnedAchievementIds, setPinnedAchievementIds] = useState<string[]>(() => {
    if (isOtherUser) {
      return displayUser.showcasedAchievementIds || [];
    }
    if (currentUser.showcasedAchievementIds && currentUser.showcasedAchievementIds.length > 0) {
      return currentUser.showcasedAchievementIds;
    }
    return loadPinnedAchievementIds(currentUser.id);
  });

  const [completedStories] = useState<ReadingStoryItem[]>(() =>
    IS_PRODUCTION_BUILD ? [] : INITIAL_COMPLETED_STORIES
  );
  const [savedStories] = useState<ReadingStoryItem[]>(() =>
    IS_PRODUCTION_BUILD ? [] : INITIAL_SAVED_STORIES
  );

  useEffect(() => {
    if (isActive) {
      setProgressTick((prev) => prev + 1);
    }
  }, [isActive, currentUser.id]);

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
        : displayUser.showcasedAchievementIds && displayUser.showcasedAchievementIds.length > 0
        ? displayUser.showcasedAchievementIds
        : loadPinnedAchievementIds(currentUser.id)
    );
  }, [displayUser.id, displayUser.showcasedAchievementIds, isOtherUser, currentUser.id]);

  useEffect(() => {
    nav?.saveViewState(`profile:${displayUser.id}`, { activeTab, libraryTab });
  }, [nav, displayUser.id, activeTab, libraryTab]);

  // Resolve persisted account-scoped reader progress strictly against the live catalog
  const currentlyReading = useMemo<ReadingStoryItem[]>(() => {
    if (isOtherUser) return [];
    const progressMap = getAllReadingProgress(currentUser.id);
    const baseMap = new Map<string, ReadingStoryItem>();

    Object.entries(progressMap).forEach(([webtoonId, prog]) => {
      const canonicalId = getCanonicalWebtoonId(webtoonId);
      const w = liveWebtoonById.get(webtoonId) || liveWebtoonById.get(canonicalId);
      if (!w || w.totalEpisodes <= 0) return;
      const pct = Math.min(
        100,
        Math.round((prog.episodeNumber / Math.max(1, w.totalEpisodes)) * 100)
      );
      baseMap.set(w.id, {
        id: `live-${w.id}`,
        webtoonId: w.id,
        title: w.title,
        author: w.author,
        coverImage: w.coverImage,
        currentEpisode: prog.episodeNumber,
        totalEpisodes: w.totalEpisodes,
        progressPercentage: pct,
        lastReadDate: t('recently', 'Recently'),
        genre: w.genre,
        status: pct >= 100 ? 'completed' : 'currently_reading',
      });
    });

    return Array.from(baseMap.values());
  }, [isOtherUser, currentUser.id, progressTick, liveWebtoonById, t]);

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
    () => (isOtherUser ? getAuthoredWebtoons(displayUser, liveWebtoonItems) : []),
    [isOtherUser, displayUser, liveWebtoonItems]
  );

  const selectedPost = useMemo(
    () => (selectedPostId ? safePosts.find((p) => p.id === selectedPostId) ?? null : null),
    [safePosts, selectedPostId]
  );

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
    const found = liveWebtoonById.get(webtoonId) || liveWebtoonById.get(canonicalId);
    if (!found) {
      showToast(t('series_unavailable_title', 'Series unavailable'), { type: 'info' });
      return;
    }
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

  const savedPostsList = useMemo(() => {
    if (isOtherUser) return [];
    const savedSet = new Set(currentUser.savedPostIds || []);
    return safePosts.filter((p) => Boolean(p.isSaved) || savedSet.has(p.id));
  }, [isOtherUser, safePosts, currentUser.savedPostIds]);
  const scopedSavedStories = isOtherUser ? [] : savedStories;
  const totalSavedCount = scopedSavedStories.length + savedPostsList.length;

  const localReadingStreak = !isOtherUser ? loadReadingStreakState(currentUser.id) : null;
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
    () => (isOtherUser ? {} : likedWebtoons ?? loadLikedWebtoons(currentUser.id)),
    [isOtherUser, likedWebtoons, currentUser.id, progressTick]
  );
  const likedSeriesItems = useMemo(
    () =>
      isOtherUser
        ? []
        : getLikedWebtoonItemsFromCatalog(effectiveLikedWebtoons, liveWebtoonItems),
    [isOtherUser, effectiveLikedWebtoons, liveWebtoonItems]
  );
  const likedPostsList = useMemo(
    () => (isOtherUser ? [] : safePosts.filter((p) => Boolean(p.userReaction))),
    [isOtherUser, safePosts]
  );
  const totalLikesCount = isOtherUser
    ? displayUser.likesCount ?? 0
    : likedSeriesItems.length + likedPostsList.length;

  const achievements = useMemo<AchievementItem[]>(() => {
    if (isOtherUser) {
      return PRODUCTION_ACHIEVEMENTS_CATALOG;
    }

    const activeStreak = currentUser.readingStreak || localReadingStreak;
    const activeReadingDays = Object.keys(activeStreak?.dailyCompletedKeys || {}).length;
    const longestStreak = activeStreak?.longestStreak || 0;
    const streakDays = Math.max(longestStreak, activeReadingDays);
    const completedCount = completedList.length;
    const postsCount = Math.max(userPosts.length, currentUser.postsCount || 0);
    const followingCountReal = (currentUser.followingIds || []).length;
    const hoursRead = Math.floor(readingSeconds / 3600);
    const readingProgressMap = getAllReadingProgress(currentUser.id);
    const hasAnyReadProgress = Object.keys(readingProgressMap).length > 0;

    const genresSet = new Set<string>();
    [...currentlyReading, ...completedList].forEach((item) => {
      if (item.genre && (item.status === 'completed' || item.currentEpisode >= 5)) {
        genresSet.add(item.genre);
      }
    });
    const genresRead5Plus = genresSet.size;

    const commentsKey = getWebtoonPrefsStorageKey(CHAPTER_COMMENTS_KEY, currentUser.id);
    const commentsMap = commentsKey
      ? safeStorage.getJSON<Record<string, unknown[]>>(commentsKey, {})
      : {};
    const userCommentsCount = Object.values(commentsMap).reduce(
      (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
      0
    );
    const communityInteractions =
      userCommentsCount + likedPostsList.length + likedSeriesItems.length;

    const hasPostReactionFromOthers = userPosts.some(
      (p) => (p.likesCount || 0) > (p.userReaction ? 1 : 0)
    );

    return PRODUCTION_ACHIEVEMENTS_CATALOG.map((ach) => {
      let current = 0;
      let isUnlocked = false;

      switch (ach.id) {
        case 'first_chapter':
          current = totalEpisodesRead >= 1 || hasAnyReadProgress ? 1 : 0;
          isUnlocked = current >= 1;
          break;
        case 'dedicated_reader':
          current = Math.min(activeReadingDays, 7);
          isUnlocked = current >= 7;
          break;
        case 'devoted':
          current = Math.min(streakDays, 7);
          isUnlocked = current >= 7;
          break;
        case 'veteran':
          current = Math.min(streakDays, 30);
          isUnlocked = current >= 30;
          break;
        case 'reading_champion':
          current = Math.min(streakDays, 14);
          isUnlocked = totalEpisodesRead >= 50 && current >= 14;
          break;
        case 'bookworm':
          current = Math.min(totalEpisodesRead, 50);
          isUnlocked = current >= 50;
          break;
        case 'story_master':
          current = Math.min(completedCount, 10);
          isUnlocked = current >= 10;
          break;
        case 'marathon_hundred':
          current = Math.min(hoursRead, 100);
          isUnlocked = current >= 100;
          break;
        case 'author':
          current = Math.min(postsCount, 10);
          isUnlocked = current >= 10;
          break;
        case 'prolific':
          current = Math.min(postsCount, 100);
          isUnlocked = current >= 100;
          break;
        case 'creator_patron':
          current = Math.min(followingCountReal, 15);
          isUnlocked = current >= 15;
          break;
        case 'genre_explorer':
          current = Math.min(genresRead5Plus, 6);
          isUnlocked = current >= 6;
          break;
        case 'community_voice':
          current = Math.min(communityInteractions, 25);
          isUnlocked = current >= 25;
          break;
        case 'first_fan':
          current = hasPostReactionFromOthers ? 1 : 0;
          isUnlocked = current >= 1;
          break;
        default:
          current = 0;
          isUnlocked = false;
          break;
      }

      return {
        ...ach,
        isUnlocked,
        unlockedDate: undefined,
        progress: ach.progress ? { ...ach.progress, current } : undefined,
      };
    });
  }, [
    isOtherUser,
    currentUser.id,
    currentUser.readingStreak,
    currentUser.postsCount,
    currentUser.followingIds,
    localReadingStreak,
    completedList,
    currentlyReading,
    userPosts,
    readingSeconds,
    totalEpisodesRead,
    likedPostsList.length,
    likedSeriesItems.length,
    progressTick,
  ]);

  const earnedAchievements = useMemo(
    () => achievements.filter((a) => a.isUnlocked),
    [achievements]
  );
  const validPinnedAchievementIds = useMemo(
    () =>
      isOtherUser
        ? pinnedAchievementIds
        : pinnedAchievementIds.filter((id) =>
            earnedAchievements.some((a) => a.id === id)
          ),
    [isOtherUser, pinnedAchievementIds, earnedAchievements]
  );
  const publicShowcasedBadges = useMemo(() => {
    if (!isOtherUser) return [];
    const showcasedIds = displayUser.showcasedAchievementIds || [];
    return achievements.filter((a) => showcasedIds.includes(a.id));
  }, [isOtherUser, displayUser.showcasedAchievementIds, achievements]);

  const personalRecords = useMemo<PersonalRecordCardData[]>(() => {
    const activeStreak = currentUser.readingStreak || localReadingStreak;
    const longestStreakVal = Math.max(
      activeStreak?.longestStreak || 0,
      Object.keys(activeStreak?.dailyCompletedKeys || {}).length
    );
    const hoursReadVal = Math.floor(readingSeconds / 3600);
    const joinedSubtitle = displayUser.joinDate || formatReadingDuration(readingSeconds);

    return [
      {
        id: 'awards',
        badgeId: 'record_awards',
        value: formatLocalizedNumber(earnedAchievements.length, language),
        label: t('awards_unlocked', 'Awards Unlocked'),
        subtitle: t('award_progress_of', '{current} of {max}', {
          current: formatLocalizedNumber(earnedAchievements.length, language),
          max: formatLocalizedNumber(achievements.length, language),
        }),
      },
      {
        id: 'streak',
        badgeId: 'record_streak',
        value: formatLocalizedNumber(longestStreakVal, language),
        label: t('longest_streak', 'Longest streak'),
        subtitle: t('days_plural', 'days'),
      },
      {
        id: 'episodes',
        badgeId: 'record_episodes',
        value: formatLocalizedNumber(totalEpisodesRead, language),
        label: t('episodes_read_label', 'Episodes Read'),
        subtitle: joinedSubtitle,
      },
      {
        id: 'hours',
        badgeId: 'record_hours',
        value: formatLocalizedNumber(hoursReadVal, language),
        label: t('reading_hours_label', 'Hours Read'),
        subtitle: formatReadingDuration(readingSeconds),
      },
    ];
  }, [
    currentUser.readingStreak,
    localReadingStreak,
    readingSeconds,
    displayUser.joinDate,
    earnedAchievements.length,
    achievements.length,
    totalEpisodesRead,
    language,
    t,
  ]);

  const handleTogglePinAchievement = (id: string) => {
    if (!earnedAchievements.some((a) => a.id === id)) return;
    const next = validPinnedAchievementIds.includes(id)
      ? validPinnedAchievementIds.filter((i) => i !== id)
      : [...validPinnedAchievementIds, id].slice(-4);
    setPinnedAchievementIds(next);
    savePinnedAchievementIds(next, currentUser.id);
    onUpdateUser?.({ showcasedAchievementIds: next });
  };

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

  if (showSettingsPage) {
    return (
      <ChunkErrorBoundary
        fallbackTitle={t('settings_title', 'Settings')}
        onRetry={() => SettingsView.reset()}
        onDismiss={() => setShowSettingsPage(false)}
        className="min-h-full bg-[#F2F2F7] dark:bg-black"
      >
        <React.Suspense
          fallback={
            <div className="min-h-full w-full bg-[#F2F2F7] dark:bg-black pt-safe" aria-busy="true">
              <div className="h-[48px] px-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#1C1C1E]">
                <SkeletonBox className="h-5 w-14 rounded-md" />
                <SkeletonBox className="h-5 w-24 rounded-md" />
                <div className="w-14" />
              </div>
              <div className="max-w-2xl mx-auto px-4 py-5 space-y-5">
                <div className="rounded-2xl bg-white dark:bg-[#1C1C1E] p-3.5 space-y-3.5">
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
          }
        >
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
        </React.Suspense>
      </ChunkErrorBoundary>
    );
  }

  if (showProfileViewsPage && !isOtherUser) {
    return (
      <ProfileViewsScreen
        currentUser={currentUser}
        onBack={() => setShowProfileViewsPage(false)}
        onUpdateUser={(updated) => onUpdateUser?.(updated)}
        onOpenUserProfile={(target) => {
          setShowProfileViewsPage(false);
          onOpenUserProfile?.(target);
        }}
      />
    );
  }

  return (
    <div
      ref={rootRef}
      id="webtoon-profile-root"
      className="w-full min-h-full bg-white dark:bg-black text-black dark:text-white pb-12 select-none overflow-x-clip"
    >
      {/* Unified Translucent iOS Top Bar */}
      <header
        id="profile-top-bar"
        className={`sticky top-0 z-30 pt-safe transition-colors duration-200 ${
          isScrolled
            ? 'bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl border-b-[0.5px] border-black/[0.12] dark:border-white/[0.14]'
            : 'bg-white/90 dark:bg-[#000000]/90 backdrop-blur-xl border-b-[0.5px] border-transparent'
        }`}
      >
        {isOtherUser || showBackButton ? (
          <div className="max-w-3xl mx-auto h-[48px] px-3 sm:px-4 flex items-center justify-between gap-2">
            <div className="min-w-[44px] shrink-0 flex items-center justify-start">
              <BackButton id="profile-top-back-btn" onClick={onBack} />
            </div>

            <div className="flex-1 min-w-0 flex items-center justify-center gap-1.5 px-1" />

            <div className="min-w-[44px] shrink-0 flex items-center justify-end">
              {!isOtherUser ? (
                <button
                  id="profile-top-more-button"
                  type="button"
                  aria-label={t('settings_title', 'Settings')}
                  onPointerEnter={() => { loadSettingsView().catch(() => {}); }}
                  onTouchStart={() => { loadSettingsView().catch(() => {}); }}
                  onFocus={() => { loadSettingsView().catch(() => {}); }}
                  onClick={() => {
                    if (onOpenSettings) onOpenSettings();
                    else setShowSettingsPage(true);
                  }}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none ios-press"
                >
                  <AppIcon icon={Settings} size="xl" />
                </button>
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
        ) : (
          <div className="h-[48px] px-4 flex items-center justify-between gap-3">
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

            <div className="flex items-center justify-end gap-1 shrink-0">
              {onOpenGame && (
                <button
                  id="profile-top-game-btn"
                  type="button"
                  onClick={onOpenGame}
                  aria-label={t('open_game', 'Play Mini Game')}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none ios-press"
                >
                  <AppIcon icon={Gamepad2} size="xl" />
                </button>
              )}
              <button
                id="profile-top-views-btn"
                type="button"
                onClick={() => {
                  if (onOpenProfileViews) onOpenProfileViews();
                  else setShowProfileViewsPage(true);
                }}
                aria-label={t('profile_views', 'Profile Views')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none ios-press"
              >
                <AppIcon icon={Footprints} size="xl" />
              </button>
              <button
                id="profile-top-more-button"
                type="button"
                aria-label={t('settings_title', 'Settings')}
                onPointerEnter={() => { loadSettingsView().catch(() => {}); }}
                onTouchStart={() => { loadSettingsView().catch(() => {}); }}
                onFocus={() => { loadSettingsView().catch(() => {}); }}
                onClick={() => {
                  if (onOpenSettings) onOpenSettings();
                  else setShowSettingsPage(true);
                }}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none ios-press shrink-0"
              >
                <AppIcon icon={Settings} size="xl" />
              </button>
            </div>
          </div>
        )}
      </header>

      <div className="max-w-3xl mx-auto">
        {/* Unified Profile Header */}
        <section className="px-4 pt-3 pb-5 space-y-3.5">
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
                {!isOtherUser && onOpenAccountSwitcher ? (
                  <button
                    id="profile-account-switcher-btn"
                    type="button"
                    onClick={onOpenAccountSwitcher}
                    aria-label={t('accounts_switcher_title', 'Accounts')}
                    className="min-h-[44px] -my-2 inline-flex items-center gap-1 text-[14px] sm:text-[15px] text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white truncate leading-snug bg-transparent border-0 p-0 cursor-pointer ios-press max-w-full"
                  >
                    <span className="truncate">@{cleanUsername}</span>
                    <AppIcon icon={ChevronDown} size="sm" className="opacity-80" />
                  </button>
                ) : (
                  <p className="text-[14px] sm:text-[15px] text-[#636366] dark:text-[#98989D] truncate leading-snug">
                    @{cleanUsername}
                  </p>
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
                  className="min-w-0 text-start cursor-pointer ios-press bg-transparent border-0 p-0"
                >
                  <span className="text-[16px] sm:text-[18px] font-semibold block leading-tight truncate">
                    {formatLocalizedNumber(displayUser.followersCount ?? 0, language)}
                  </span>
                  <span className="text-[12px] sm:text-[13px] text-[#636366] dark:text-[#98989D] block leading-tight truncate mt-0.5">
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
                  className="min-w-0 text-start cursor-pointer ios-press bg-transparent border-0 p-0"
                >
                  <span className="text-[16px] sm:text-[18px] font-semibold block leading-tight truncate">
                    {formatLocalizedNumber(
                      isOtherUser
                        ? displayUser.followingCount ?? 0
                        : followingIds.length || displayUser.followingCount || 0,
                      language
                    )}
                  </span>
                  <span className="text-[12px] sm:text-[13px] text-[#636366] dark:text-[#98989D] block leading-tight truncate mt-0.5">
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
                  className={`min-w-0 text-start bg-transparent border-0 p-0 ${
                    !isOtherUser ? 'cursor-pointer ios-press' : 'cursor-default'
                  }`}
                >
                  <span className="text-[16px] sm:text-[18px] font-semibold block leading-tight truncate">
                    {formatLocalizedNumber(totalLikesCount, language)}
                  </span>
                  <span className="text-[12px] sm:text-[13px] text-[#636366] dark:text-[#98989D] block leading-tight truncate mt-0.5">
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
                  {canMessage ? t('nav_messages', 'Message') : t('messages_off', 'Messages Off')}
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
                {t('account_type_premium', 'Premium')}
              </Button>
            </div>
          )}
        </section>

        {/* UNIFIED PROFILE BODY (Same 4-Section Navigation & Layout for Own & Public Profiles) */}
        {isOtherUser && isBlocked ? (
          <div id="profile-blocked-notice" className="px-4 pt-6">
            <EmptyState
              icon={<AppIcon icon={ShieldBan} size="hero" />}
              title={`@${displayUser.username} is blocked`}
              description="You won't see posts or messages from this account while it's blocked."
            />
          </div>
        ) : isOtherUser && isPrivateLocked ? (
          <div id="profile-private-notice" className="px-4 pt-6">
            <EmptyState
              icon={<AppIcon icon={Lock} size="hero" />}
              title={t('private_account_title', 'This Account is Private')}
              description={`Subscribe to @${displayUser.username} to see their posts and public activity.`}
            />
          </div>
        ) : (
          <>
            <div className="sticky top-[48px] z-20 bg-white dark:bg-[#000000] border-0 px-2">
              <div
                role="tablist"
                aria-label={t('profile_sections', 'Profile sections')}
                className="grid grid-cols-4 h-[48px] items-center border-0"
              >
                {(
                  [
                    {
                      id: 'posts' as const,
                      label: t('posts', 'Posts'),
                      buttonId: isOtherUser ? 'other-profile-tab-posts' : 'profile-tab-posts',
                    },
                    {
                      id: 'library' as const,
                      label: t('library', 'Library'),
                      buttonId: isOtherUser ? 'other-profile-tab-library' : 'profile-tab-library',
                    },
                    {
                      id: 'reposts' as const,
                      label: t('reposts_tab', 'Reposts'),
                      buttonId: isOtherUser ? 'other-profile-tab-reposts' : 'profile-tab-reposts',
                    },
                    {
                      id: 'achievements' as const,
                      label: t('achievements', 'Achievements'),
                      buttonId: isOtherUser
                        ? 'other-profile-tab-achievements'
                        : 'profile-tab-achievements',
                    },
                  ] as const
                ).map((tab, idx, tabs) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      id={tab.buttonId}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={tab.label}
                      title={tab.label}
                      onClick={() => {
                        if (tab.id === 'library' && activeTab === 'library' && !isOtherUser) {
                          setLibraryTab(null);
                        } else {
                          setActiveTab(tab.id);
                        }
                      }}
                      onKeyDown={(e) => {
                        let nextIdx: number | null = null;
                        if (e.key === 'ArrowRight') {
                          nextIdx = isRtl
                            ? (idx - 1 + tabs.length) % tabs.length
                            : (idx + 1) % tabs.length;
                        } else if (e.key === 'ArrowLeft') {
                          nextIdx = isRtl
                            ? (idx + 1) % tabs.length
                            : (idx - 1 + tabs.length) % tabs.length;
                        } else if (e.key === 'Home') {
                          nextIdx = 0;
                        } else if (e.key === 'End') {
                          nextIdx = tabs.length - 1;
                        }
                        if (nextIdx !== null) {
                          e.preventDefault();
                          const nextTab = tabs[nextIdx];
                          setActiveTab(nextTab.id);
                          document.getElementById(nextTab.buttonId)?.focus();
                        }
                      }}
                      className={`relative flex items-center justify-center min-h-[44px] h-full w-full bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0A84FF] [-webkit-tap-highlight-color:transparent] transition-colors ios-press ${
                        isActive
                          ? 'text-black dark:text-white'
                          : 'text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white'
                      }`}
                    >
                      <div
                        className={`relative flex items-center justify-center rounded-full transition-colors duration-200 ${
                          isActive
                            ? 'w-[60px] h-[38px] bg-[#767680]/[0.12] dark:bg-[#767680]/[0.24]'
                            : 'w-[48px] h-[38px]'
                        }`}
                      >
                        <div className="relative flex items-center justify-center w-6 h-6">
                          {tab.id === 'posts' && <PostsTabIcon active={isActive} />}
                          {tab.id === 'library' && <LibraryTabIcon active={isActive} />}
                          {tab.id === 'reposts' && <RepostsTabIcon active={isActive} />}
                          {tab.id === 'achievements' && <AchievementsTabIcon active={isActive} />}
                        </div>
                      </div>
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
                    icon={<AppIcon icon={AlertCircle} size="hero" />}
                    title={t('unable_to_load_posts', 'Unable to load posts')}
                    description={postsError}
                  />
                ) : userPosts.length === 0 ? (
                  <EmptyState
                    icon={<AppIcon icon={BookOpen} size="hero" />}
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
                              <AppIcon
                                icon={Heart}
                                size={48}
                                active
                                filledWhenActive
                                className="text-[#FF3B30] drop-shadow-sm animate-ios-heart-pop"
                              />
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
                              <span className="text-[13px] text-[#636366] dark:text-[#98989D] truncate">
                                @{post.authorUsername || displayUser.username}
                              </span>
                              <span className="text-[13px] text-[#636366] dark:text-[#98989D]">
                                · {formatLocalizedTime(post.createdAt, language)}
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
                                <p className="text-[12px] text-[#636366] dark:text-[#98989D] flex items-center gap-1">
                                  <span>{post.linkPreview.siteName || 'enmmoe'}</span>
                                  <AppIcon icon={ExternalLink} size={12} />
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
                                      className={`w-full px-4 py-2 rounded-full text-[14px] font-medium flex items-center justify-between cursor-pointer ios-press ${
                                        voted
                                          ? 'bg-[#0A84FF]/12 text-[#0A84FF] font-semibold'
                                          : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-black dark:text-white'
                                      }`}
                                    >
                                      <span className="truncate">{opt.text}</span>
                                      <span className="tabular-nums text-[#636366] dark:text-[#98989D] ms-2">
                                        {pct}%
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-0.5 -ms-2 text-[13px] text-[#636366] dark:text-[#98989D]">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onReactPost?.(post.id, 'love');
                                }}
                                aria-label={t('like_post', 'Like post')}
                                className={`min-h-[44px] px-2 inline-flex items-center gap-1.5 cursor-pointer ios-press ${
                                  isLiked ? 'text-[#0A84FF] font-semibold' : ''
                                }`}
                              >
                                <AppIcon
                                  icon={Heart}
                                  size="md"
                                  active={isLiked}
                                  filledWhenActive={isLiked}
                                  className={isLiked ? 'text-[#FF3B30]' : ''}
                                />
                                <span className="tabular-nums">{post.likesCount}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenComments?.(post.id);
                                }}
                                aria-label={t('comments', 'Comments')}
                                className="min-h-[44px] px-2 inline-flex items-center gap-1.5 hover:text-black dark:hover:text-white cursor-pointer ios-press"
                              >
                                <AppIcon icon={MessageCircle} size="md" />
                                <span className="tabular-nums">{post.commentsCount}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleRepost?.(post.id);
                                }}
                                aria-label={post.isReposted ? t('remove_repost', 'Remove repost') : t('repost', 'Repost')}
                                className={`min-h-[44px] px-2 inline-flex items-center gap-1.5 cursor-pointer ios-press ${
                                  post.isReposted ? 'text-[#0A84FF] font-semibold' : ''
                                }`}
                              >
                                <AppIcon icon={Repeat2} size="md" active={post.isReposted} />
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
                              className={`min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer ios-press ${
                                post.isSaved ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D]'
                              }`}
                            >
                              <AppIcon
                                icon={Bookmark}
                                size="md"
                                active={Boolean(post.isSaved)}
                                filledWhenActive={Boolean(post.isSaved)}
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
                      icon={<AppIcon icon={Lock} size="hero" />}
                      title={t('library_is_private', 'Library is Private')}
                      description={`@${displayUser.username}'s library activity is private.`}
                    />
                  ) : otherAuthoredSeries.length === 0 ? (
                    <EmptyState
                      icon={<AppIcon icon={BookOpen} size="hero" />}
                      title={t('no_public_library', 'No public library items yet')}
                      description={`Public library items shared by ${displayUser.name} will appear here.`}
                    />
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <h3 className="text-[18px] font-semibold tracking-tight text-black dark:text-white">
                          Published Series
                        </h3>
                        <span className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] tabular-nums">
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
                          icon: <span className="w-6 h-6 rounded-full bg-black/45 backdrop-blur-sm text-white flex items-center justify-center"><AppIcon icon={Clock} size={14} /></span>,
                          emptyIcon: <AppIcon icon={Clock} size="hero" className="text-[#636366] dark:text-[#98989D]" />,
                        },
                        {
                          id: 'saved' as const,
                          title: t('favourite', 'Favourite'),
                          count: totalSavedCount,
                          countLabel:
                            totalSavedCount === 1 ? '1 item' : `${totalSavedCount} items`,
                          thumbnail:
                            savedStories[0]?.coverImage ||
                            savedPostsList.find((p) => p.mediaUrls?.length)?.mediaUrls?.[0] ||
                            '',
                          icon: <span className="w-6 h-6 rounded-full bg-black/45 backdrop-blur-sm text-white flex items-center justify-center"><AppIcon icon={Bookmark} size={14} /></span>,
                          emptyIcon: <AppIcon icon={Bookmark} size="hero" className="text-[#636366] dark:text-[#98989D]" />,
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
                          icon: <span className="w-6 h-6 rounded-full bg-black/45 backdrop-blur-sm text-white flex items-center justify-center"><AppIcon icon={CheckCircle2} size={14} /></span>,
                          emptyIcon: <AppIcon icon={CheckCircle2} size="hero" className="text-[#636366] dark:text-[#98989D]" />,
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
                          icon: <span className="w-6 h-6 rounded-full bg-black/45 backdrop-blur-sm text-white flex items-center justify-center"><AppIcon icon={Heart} size={14} active filledWhenActive /></span>,
                          emptyIcon: <AppIcon icon={Heart} size="hero" className="text-[#636366] dark:text-[#98989D]" />,
                        },
                      ] as const
                    ).map((collection) => (
                      <button
                        key={collection.id}
                        id={`profile-library-tab-${collection.id}`}
                        type="button"
                        onClick={() => setLibraryTab(collection.id)}
                        className="w-full flex items-center gap-4 text-start cursor-pointer ios-press bg-transparent border-0 p-0 group"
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
                                <span className="absolute bottom-1.5 end-1.5 inline-flex items-center justify-center">
                                  {collection.icon}
                                </span>
                              </>
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                {collection.emptyIcon}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex-1 min-w-0">
                          <h3 className="text-[17px] font-semibold tracking-tight text-black dark:text-white leading-snug truncate">
                            {collection.title}
                          </h3>
                          <p className="text-[13px] text-[#636366] dark:text-[#98989D] mt-0.5 truncate tabular-nums">
                            {collection.countLabel}
                          </p>
                        </div>

                        <AppIcon
                          icon={ChevronRight}
                          size={18}
                          rtlFlip
                          className="text-[#C7C7CC] dark:text-[#48484A]"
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

                      <span className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] tabular-nums">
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
                          icon={<AppIcon icon={Clock} size="hero" />}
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
                          icon={<AppIcon icon={Bookmark} size="hero" />}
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
                                      <span className="text-[#636366] dark:text-[#98989D] font-normal ms-1.5">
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
                                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-end gap-1 text-[13px] text-[#0A84FF] font-semibold cursor-pointer ios-press bg-transparent border-0 p-0"
                                    >
                                      <AppIcon icon={Bookmark} size="sm" active filledWhenActive className="text-[#0A84FF]" />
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
                          icon={<AppIcon icon={CheckCircle2} size="hero" />}
                          title={t('no_completed_series', 'No completed series yet')}
                          description={t('completed_series_appear_here', 'Series you finish reading will appear here.')}
                        />
                      ) : (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3.5 gap-y-5">
                          {completedList.map((item) => (
                            <BookCover
                              key={item.id}
                              title={item.title}
                              subtitle={t('completed', 'Completed')}
                              coverImage={item.coverImage}
                              progressPercent={100}
                              onClick={() => handleOpenReader(item.webtoonId, 1)}
                            />
                          ))}
                        </div>
                      )
                    ) : likedSeriesItems.length === 0 && likedPostsList.length === 0 ? (
                      <EmptyState
                        icon={<AppIcon icon={Heart} size="hero" />}
                        title={t('no_likes_yet', 'No likes yet')}
                        description={t('likes_appear_here', 'Series and posts you like will appear here.')}
                      />
                    ) : (
                      <div id="profile-likes-list" className="space-y-6">
                        {likedSeriesItems.length > 0 && (
                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3.5 gap-y-5">
                            {likedSeriesItems.map((series) => (
                              <BookCover
                                key={series.id}
                                title={series.title}
                                subtitle={
                                  series.totalEpisodes === 0
                                    ? `${series.genre} · ${t('coming_soon', 'Coming Soon')}`
                                    : `${series.genre} · ${series.totalEpisodes} ${t('eps_short', 'Eps')}`
                                }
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
                                    <span className="text-[#636366] dark:text-[#98989D] font-normal ms-1.5">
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
                                    className="min-h-[44px] inline-flex items-center gap-1 text-[13px] text-[#FF3B30] font-semibold cursor-pointer ios-press bg-transparent border-0 p-0"
                                  >
                                    <AppIcon icon={Heart} size={14} active filledWhenActive className="text-[#FF3B30]" />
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
                    icon={<AppIcon icon={AlertCircle} size="hero" />}
                    title={t('unable_to_load_reposts', 'Unable to load reposts')}
                    description={postsError}
                  />
                ) : repostedPosts.length === 0 ? (
                  <EmptyState
                    icon={<AppIcon icon={Repeat2} size="hero" />}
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
                              <AppIcon
                                icon={Heart}
                                size={48}
                                active
                                filledWhenActive
                                className="text-[#FF3B30] drop-shadow-sm animate-ios-heart-pop"
                              />
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#636366] dark:text-[#98989D]">
                            <AppIcon icon={Repeat2} size="xs" className="text-[#636366] dark:text-[#98989D]" />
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
                              className="min-w-0 flex-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-start cursor-pointer bg-transparent border-0 p-0"
                            >
                              <span className="text-[14px] font-semibold text-black dark:text-white truncate">
                                {post.authorName}
                              </span>
                              {post.authorVerified && <VerifiedBadge size={13} />}
                              <span className="text-[13px] text-[#636366] dark:text-[#98989D] truncate">
                                @{post.authorUsername}
                              </span>
                              <span className="text-[13px] text-[#636366] dark:text-[#98989D]">
                                · {formatLocalizedTime(post.createdAt, language)}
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
                                <p className="text-[12px] text-[#636366] dark:text-[#98989D] flex items-center gap-1">
                                  <span>{post.linkPreview.siteName || 'enmmoe'}</span>
                                  <AppIcon icon={ExternalLink} size={12} />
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
                                      className={`w-full px-4 py-2 rounded-full text-[14px] font-medium flex items-center justify-between cursor-pointer ios-press ${
                                        voted
                                          ? 'bg-[#0A84FF]/12 text-[#0A84FF] font-semibold'
                                          : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-black dark:text-white'
                                      }`}
                                    >
                                      <span className="truncate">{opt.text}</span>
                                      <span className="tabular-nums text-[#636366] dark:text-[#98989D] ms-2">
                                        {pct}%
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-0.5 -ms-2 text-[13px] text-[#636366] dark:text-[#98989D]">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onReactPost?.(post.id, 'love');
                                }}
                                aria-label={t('like_post', 'Like post')}
                                className={`min-h-[44px] px-2 inline-flex items-center gap-1.5 cursor-pointer ios-press ${
                                  isLiked ? 'text-[#0A84FF] font-semibold' : ''
                                }`}
                              >
                                  <AppIcon
                                    icon={Heart}
                                    size="md"
                                    active={isLiked}
                                    filledWhenActive={isLiked}
                                    className={isLiked ? 'text-[#FF3B30]' : ''}
                                  />
                                  <span className="tabular-nums">{post.likesCount}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenComments?.(post.id);
                                  }}
                                  aria-label={t('comments', 'Comments')}
                                  className="min-h-[44px] px-2 inline-flex items-center gap-1.5 hover:text-black dark:hover:text-white cursor-pointer ios-press"
                                >
                                  <AppIcon icon={MessageCircle} size="md" />
                                  <span className="tabular-nums">{post.commentsCount}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleRepost?.(post.id);
                                  }}
                                  aria-label={t('remove_repost', 'Remove repost')}
                                  className="min-h-[44px] px-2 inline-flex items-center gap-1.5 text-[#0A84FF] font-semibold cursor-pointer ios-press"
                                >
                                  <AppIcon icon={Repeat2} size="md" active />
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
                                className={`min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer ios-press ${
                                  post.isSaved ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D]'
                                }`}
                              >
                                <AppIcon
                                  icon={Bookmark}
                                  size="md"
                                  active={Boolean(post.isSaved)}
                                  filledWhenActive={Boolean(post.isSaved)}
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
                <div id="profile-achievements-section" className="px-4 pt-3 space-y-6">
                  {displayUser.isAchievementsPublic === false ? (
                    <EmptyState
                      icon={<AppIcon icon={Lock} size="hero" />}
                      title={t('achievements_private', 'Achievements are Private')}
                      description={`@${displayUser.username}'s achievements are private.`}
                    />
                  ) : publicShowcasedBadges.length === 0 && !displayUser.achievementsCount ? (
                    <EmptyState
                      icon={<AppIcon icon={BookOpen} size="hero" />}
                      title={t('no_public_achievements', 'No public achievements yet')}
                      description={`Badges showcased by ${displayUser.name} will appear here.`}
                    />
                  ) : (
                    <>
                      {typeof displayUser.achievementsCount === 'number' &&
                        displayUser.achievementsCount > 0 && (
                          <div className="space-y-2">
                            <div className="flex items-baseline justify-between">
                              <h3 className="text-[20px] font-bold tracking-tight text-[#1C1C1E] dark:text-white">
                                {t('awards', 'Awards')}
                              </h3>
                              <span className="text-[13px] font-semibold text-[#0A84FF] tabular-nums">
                                {displayUser.achievementsCount} {t('unlocked_label', 'unlocked')}
                              </span>
                            </div>
                            <ProgressBar
                              value={displayUser.achievementsCount}
                              max={achievements.length}
                              heightClass="h-1.5"
                            />
                          </div>
                        )}

                      {publicShowcasedBadges.length > 0 && (
                        <section className="space-y-4">
                          <h3 className="text-[20px] font-bold tracking-tight text-[#1C1C1E] dark:text-white">
                            {t('showcased_badges', 'Showcased Badges')}
                          </h3>
                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3 gap-y-6">
                            {publicShowcasedBadges.map((ach) => (
                              <button
                                key={ach.id}
                                type="button"
                                onClick={() => setSelectedAchievement(ach)}
                                className="flex flex-col items-center text-center bg-transparent border-0 p-1 rounded-[16px] cursor-pointer ios-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF]"
                              >
                                <AchievementShieldBadge
                                  id={ach.id}
                                  size={64}
                                  label={getAchievementBadgeNumber(ach)}
                                />
                                <span className="text-[13px] font-semibold leading-tight text-[#1C1C1E] dark:text-white mt-2 line-clamp-2">
                                  {ach.name}
                                </span>
                              </button>
                            ))}
                          </div>
                        </section>
                      )}

                      {displayUser.joinDate && (
                        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] text-[15px]">
                          <div className="py-3 flex items-center justify-between">
                            <span className="text-[#636366] dark:text-[#98989D]">{t('joined', 'Joined')}</span>
                            <span className="font-medium">{displayUser.joinDate}</span>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : (
                /* Own Achievements Tab */
                <div id="profile-achievements-section" className="px-4 pt-3 space-y-7">
                  {/* Section 1 — Personal Records */}
                  <section className="space-y-3.5">
                    <h3 className="text-[20px] font-bold tracking-tight text-[#1C1C1E] dark:text-white">
                      {t('personal_records', 'Personal Records')}
                    </h3>

                    <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-4 sm:overflow-visible">
                      {personalRecords.map((rec) => (
                        <div
                          key={rec.id}
                          className="shrink-0 w-[108px] sm:w-auto rounded-[16px] border border-[#E5E5EA] dark:border-[#2C2C2E] bg-white dark:bg-[#1C1C1E] p-3 flex flex-col items-center text-center"
                        >
                          <AchievementShieldBadge id={rec.badgeId} size={56} label={rec.value} />
                          <p className="text-[13px] font-bold leading-tight text-[#1C1C1E] dark:text-white mt-2.5 line-clamp-2">
                            {rec.label}
                          </p>
                          <p className="text-[11px] leading-snug text-[#636366] dark:text-[#98989D] mt-0.5 tabular-nums line-clamp-1">
                            {rec.subtitle}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Section 2 — Awards Shield Grid */}
                  <section className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-[20px] font-bold tracking-tight text-[#1C1C1E] dark:text-white">
                        {t('awards', 'Awards')}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowAchievementsModal(true)}
                        className="min-h-[44px] px-2 -me-2 inline-flex items-center text-[15px] font-medium text-[#0A84FF] cursor-pointer ios-press bg-transparent border-0"
                      >
                        {t('see_all', 'See All')}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3 gap-y-6">
                      {achievements.map((ach) => {
                        const isPinned = validPinnedAchievementIds.includes(ach.id);
                        const badgeNum = getAchievementBadgeNumber(ach);
                        const hasMultiProgress = Boolean(ach.progress && ach.progress.max > 1);
                        const showProgressText =
                          hasMultiProgress &&
                          (ach.isUnlocked || (ach.progress && ach.progress.current > 0));

                        return (
                          <button
                            key={ach.id}
                            type="button"
                            onClick={() => setSelectedAchievement(ach)}
                            className="flex flex-col items-center text-center bg-transparent border-0 p-1 rounded-[16px] cursor-pointer ios-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF]"
                          >
                            <div className="relative inline-flex items-center justify-center">
                              <AchievementShieldBadge
                                id={ach.id}
                                size={64}
                                label={badgeNum}
                                locked={!ach.isUnlocked}
                              />
                              {ach.isUnlocked && isPinned && (
                                <span
                                  className="w-2.5 h-2.5 rounded-full bg-[#0A84FF] ring-2 ring-white dark:ring-black absolute top-0.5 end-0.5"
                                  aria-hidden="true"
                                />
                              )}
                            </div>

                            <span
                              className={`text-[13px] leading-tight mt-2 line-clamp-2 ${
                                ach.isUnlocked
                                  ? 'font-semibold text-[#1C1C1E] dark:text-white'
                                  : 'font-medium text-[#636366] dark:text-[#98989D]'
                              }`}
                            >
                              {ach.name}
                            </span>

                            {showProgressText && ach.progress && (
                              <span className="text-[11px] leading-snug text-[#636366] dark:text-[#98989D] mt-0.5 tabular-nums">
                                {t('award_progress_of', '{current} of {max}', {
                                  current: formatLocalizedNumber(ach.progress.current, language),
                                  max: formatLocalizedNumber(ach.progress.max, language),
                                })}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Quiet Account Summary */}
                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] text-[15px]">
                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-[#636366] dark:text-[#98989D]">{t('top_genres', 'Top Genres')}</span>
                      <span className="font-medium text-end">
                        {(() => {
                          const realGenres = Array.from(
                            new Set(
                              [...currentlyReading, ...completedList, ...likedSeriesItems]
                                .map((s) => s.genre)
                                .filter(Boolean)
                            )
                          ).slice(0, 3);
                          if (realGenres.length > 0) return realGenres.join(' · ');
                          return IS_PRODUCTION_BUILD
                            ? '—'
                            : t('genres_sample_list', 'Fantasy · Sci-Fi · Action');
                        })()}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-[#636366] dark:text-[#98989D]">{t('reading_time', 'Reading Time')}</span>
                      <span
                        data-testid="profile-reading-time"
                        className="font-medium tabular-nums"
                      >
                        {formatReadingDuration(readingSeconds)}
                      </span>
                    </div>
                    {(displayUser.joinDate || !IS_PRODUCTION_BUILD) && (
                      <div className="py-3 flex items-center justify-between">
                        <span className="text-[#636366] dark:text-[#98989D]">{t('joined', 'Joined')}</span>
                        <span className="font-medium">{displayUser.joinDate || 'March 2024'}</span>
                      </div>
                    )}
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
        personalRecords={personalRecords}
        pinnedAchievementIds={validPinnedAchievementIds}
        onTogglePinAchievement={handleTogglePinAchievement}
        onClose={() => setShowAchievementsModal(false)}
      />

      <AchievementDetailSheet
        achievement={selectedAchievement}
        onClose={() => setSelectedAchievement(null)}
        isPublicPreview={isOtherUser}
        isPinned={
          selectedAchievement
            ? validPinnedAchievementIds.includes(selectedAchievement.id)
            : false
        }
        onTogglePin={handleTogglePinAchievement}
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
              icon={<AppIcon icon={Users} size="hero" />}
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
                    className="flex items-center gap-3 min-w-0 flex-1 text-start cursor-pointer"
                  >
                    <Avatar src={creator.avatar} name={creator.name} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="text-[15px] font-semibold truncate">
                          {creator.name}
                        </span>
                        {creator.isVerified && <VerifiedBadge size={14} />}
                      </div>
                      <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate">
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
          <ChunkErrorBoundary
            fallbackTitle={t('nav_profile', 'Profile')}
            onRetry={() => UserProfileModal.reset()}
            onDismiss={() => setInspectUser(null)}
            className="fixed inset-0 z-50 bg-white dark:bg-black"
          >
            <React.Suspense fallback={null}>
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
            </React.Suspense>
          </ChunkErrorBoundary>
        )}
      </AnimatePresence>

      {activeReadingWebtoon && (
        <WebtoonReaderModal
          webtoon={activeReadingWebtoon.webtoon}
          initialEpisodeNumber={activeReadingWebtoon.episode}
          currentUser={currentUser}
          creators={creators}
          onClose={() => {
            setActiveReadingWebtoon(null);
            setProgressTick((prev) => prev + 1);
          }}
          isSubscribed={isWebtoonSubscribed(
            subscribedWebtoons,
            activeReadingWebtoon.webtoon.id,
            false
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
                {currentUser.isVerified && <BlueVerifiedBadge size={18} />}
                {selectedStatusIcon !== 'none' && <TelegramPremiumStar size={18} />}
              </div>
              <p className="text-[14px] text-[#636366] dark:text-[#98989D] mt-0.5">
                {selectedStatusIcon === 'none'
                  ? t('standard_account_desc', 'Standard account')
                  : t('premium_status_active', 'Premium status active')}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]">
              {t('profile_badge', 'Profile Badge')}
            </p>
            <SegmentedControl
              layoutId="profile-premium-badge-pill"
              ariaLabel={t('profile_badge', 'Profile Badge')}
              value={selectedStatusIcon as 'star' | 'premium' | 'none'}
              onChange={(val) => setSelectedStatusIcon(val)}
              options={[
                { id: 'star', label: t('badge_star', 'Star') },
                { id: 'premium', label: t('account_type_premium', 'Premium') },
                { id: 'none', label: t('none', 'None') },
              ]}
            />
            {currentUser.isVerified && (
              <p className="text-[12px] text-[#636366] dark:text-[#98989D]">
                {t('verified_badge_server_managed', 'Verified status is granted and managed automatically by enmmoe.')}
              </p>
            )}
          </div>

          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => {
              onUpdateUser?.({
                isPremium: selectedStatusIcon !== 'none',
                premiumStatusIcon:
                  selectedStatusIcon === 'none' ? undefined : selectedStatusIcon,
              });
              showToast(t('premium_status_updated', 'Premium status updated'), { type: 'success' });
              setShowPremiumModal(false);
            }}
          >
            {t('save_settings', 'Save Settings')}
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
                className="flex items-center gap-3 min-w-0 flex-1 text-start cursor-pointer bg-transparent border-0 p-0"
              >
                <Avatar src={selectedPost.authorAvatar} name={selectedPost.authorName} size="md" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[16px] font-semibold text-black dark:text-white truncate">
                      {selectedPost.authorName}
                    </span>
                    {selectedPost.authorVerified && <VerifiedBadge size={14} />}
                  </div>
                  <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate">
                    @{selectedPost.authorUsername} · {formatLocalizedTime(selectedPost.createdAt, language)}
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
                  <p className="text-[12px] text-[#636366] dark:text-[#98989D] flex items-center gap-1">
                    <span>{selectedPost.linkPreview.siteName || 'enmmoe'}</span>
                    <AppIcon icon={ExternalLink} size={12} />
                  </p>
                  <p className="text-[15px] font-semibold text-black dark:text-white">
                    {selectedPost.linkPreview.title}
                  </p>
                  {selectedPost.linkPreview.description && (
                    <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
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
                        className={`w-full px-4 py-2.5 rounded-full text-[14px] font-medium flex items-center justify-between cursor-pointer ios-press ${
                          voted
                            ? 'bg-[#0A84FF]/12 text-[#0A84FF] font-semibold'
                            : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-black dark:text-white'
                        }`}
                      >
                        <span className="truncate">{opt.text}</span>
                        <span className="tabular-nums text-[#636366] dark:text-[#98989D] ms-2">{pct}%</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between text-[14px] text-[#636366] dark:text-[#98989D]">
              <div className="flex items-center gap-6">
                <button
                  type="button"
                  onClick={() => onReactPost?.(selectedPost.id, 'love')}
                  className={`inline-flex items-center gap-1.5 cursor-pointer ios-press ${
                    selectedPost.userReaction ? 'text-[#0A84FF] font-semibold' : ''
                  }`}
                >
                  <AppIcon
                    icon={Heart}
                    size="md"
                    active={Boolean(selectedPost.userReaction)}
                    filledWhenActive={Boolean(selectedPost.userReaction)}
                    className={selectedPost.userReaction ? 'text-[#FF3B30]' : ''}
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
                  <AppIcon icon={MessageCircle} size="md" />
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
                  <AppIcon icon={Repeat2} size="md" active={selectedPost.isReposted} />
                  <span className="tabular-nums">{selectedPost.sharesCount}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onToggleSave?.(selectedPost.id)}
                aria-label={selectedPost.isSaved ? t('remove_bookmark', 'Remove bookmark') : t('save_post', 'Save post')}
                className={`inline-flex items-center justify-center cursor-pointer ios-press ${
                  selectedPost.isSaved ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D]'
                }`}
              >
                <AppIcon
                  icon={Bookmark}
                  size="md"
                  active={Boolean(selectedPost.isSaved)}
                  filledWhenActive={Boolean(selectedPost.isSaved)}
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
                    <p className="text-[14px] text-[#636366] dark:text-[#98989D] truncate">@{cleanUsername}</p>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden text-[15px]">
                  <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                    <span className="text-[#636366] dark:text-[#98989D]">{t('account_status', 'Status')}</span>
                    <span className="font-medium text-end">
                      {displayUser.isVerified
                        ? t('verified_creator', 'Verified Creator')
                        : t('standard_account', 'Public Account')}
                    </span>
                  </div>
                  {displayUser.joinDate && (
                    <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                      <span className="text-[#636366] dark:text-[#98989D]">{t('date_joined', 'Date Joined')}</span>
                      <span className="font-medium text-end">{displayUser.joinDate}</span>
                    </div>
                  )}
                  {displayUser.location && (
                    <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                      <span className="text-[#636366] dark:text-[#98989D]">{t('location', 'Account Based In')}</span>
                      <span className="font-medium text-end">{displayUser.location}</span>
                    </div>
                  )}
                  <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                    <span className="text-[#636366] dark:text-[#98989D]">{t('subscribers', 'Subscribers')}</span>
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
                      className="w-full px-4 py-3.5 flex items-center gap-3 text-start text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                    >
                      <AppIcon icon={MessageCircle} size="md" className="text-[#0A84FF]" />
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
                      className="w-full px-4 py-3.5 flex items-center gap-3 text-start text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                    >
                      {isFollowed ? (
                        <AppIcon icon={UserMinus} size="md" className="text-[#FF3B30]" />
                      ) : (
                        <AppIcon icon={UserPlus} size="md" className="text-[#0A84FF]" />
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
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-start text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <AppIcon
                          icon={Star}
                          size="md"
                          active={isInCloseFriends}
                          filledWhenActive={isInCloseFriends}
                          className={isInCloseFriends ? 'text-[#FF9500]' : 'text-[#636366] dark:text-[#98989D]'}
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
                      className="w-full px-4 py-3.5 flex items-center gap-3 text-start text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                    >
                      <AppIcon
                        icon={isStoryMuted ? Volume2 : VolumeX}
                        size="md"
                        className="text-[#636366] dark:text-[#98989D]"
                      />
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
                    className="w-full px-4 py-3.5 flex items-center gap-3 text-start text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                  >
                    <AppIcon icon={Link2} size="md" className="text-[#636366] dark:text-[#98989D]" />
                    <span className="font-medium">{t('copy_profile_url', 'Copy Profile URL')}</span>
                  </button>

                  <button
                    id="other-profile-menu-about"
                    type="button"
                    role="menuitem"
                    onClick={() => setIsOtherAccountInfoOpen(true)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-start text-[16px] text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <AppIcon icon={Info} size="md" className="text-[#636366] dark:text-[#98989D]" />
                      <span className="font-medium">
                        {t('about_this_account', 'About This Account')}
                      </span>
                    </span>
                    <AppIcon icon={ChevronRight} size="sm" rtlFlip className="text-[#C7C7CC]" />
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
                    className={`w-full px-4 py-3.5 flex items-center gap-3 text-start text-[16px] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer ${
                      isBlocked ? 'text-[#0A84FF]' : 'text-[#FF3B30]'
                    }`}
                  >
                    <AppIcon
                      icon={Ban}
                      size="md"
                      className={isBlocked ? 'text-[#0A84FF]' : 'text-[#FF3B30]'}
                    />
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
                    className="w-full px-4 py-3.5 flex items-center gap-3 text-start text-[16px] text-[#FF3B30] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
                  >
                    <AppIcon icon={Flag} size="md" className="text-[#FF3B30]" />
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
});
