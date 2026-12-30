import React, { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUpToLine,
  BadgeCheck,
  Ban,
  BellOff,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  Flag,
  FolderInput,
  Heart,
  Inbox,
  Languages,
  Loader2,
  Lock,
  Menu,
  MessageCircle,
  Mic,
  MoreHorizontal,
  OctagonAlert,
  Palette,
  Paperclip,
  PenLine,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  SmilePlus,
  Sparkles,
  SquarePen,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ChatPetAccessoryId,
  CompanionPetAccessoryId,
  CompanionPetSpecies,
  SocialConversation,
  SocialMessage,
  Story,
  StreakPetSpecies,
  User,
} from '../types';
import { INITIAL_CREATORS } from '../data/socialMockData';
import { IS_PRODUCTION_BUILD } from '../utils/socialSync';
import {
  formatLocalizedChatDateSeparator,
  formatLocalizedCompactTime,
  formatLocalizedDate,
  formatLocalizedTime,
  getLocalCalendarDateKey,
  getLocalCalendarDayDiff,
  useLanguage,
} from '../utils/i18n';
import type { LanguageCode } from '../utils/languages';
import { translateMessageText } from '../utils/translator';
import { triggerHaptic } from '../utils/telegram';
import { safeStorage } from '../utils/storage';
import {
  getChatStreakStatus,
  getEffectiveStreakCount,
  resolveConversationCompanion,
  useReducedMotion,
} from '../utils/streaks';
import { ChatStreakDetailSheet } from './ChatStreakDetailSheet';
import { EnmmoeFlame, StreakFlamePill } from './EnmmoeFlame';
import {
  ComposerStreakPetCompanion,
  StreakPetSpriteSvg,
} from './StreakPetCompanion';
import { ConversationCompanionSheet } from './ConversationCompanionSheet';
import { AppleEmoji, EmojiText } from './AppleEmoji';
import {
  Avatar,
  BottomSheet,
  Button,
  Dialog,
  AppIcon,
  EdgeSwipeBack,
  EmptyState,
  ENMMOE_ICON_WEIGHT,
  FullScreenScreen,
  SearchBar,
  SmartImage,
  TextField,
  Toggle,
  VerifiedBadge,
  hasAnyOverlay,
  useToast,
} from './ui';
import { UserProfileModal } from './UserProfileModal';
import {
  InstagramEmojiPickerModal,
  getStoredQuickReactions,
} from './InstagramEmojiPickerModal';
import {
  TikTokBubbleStyleModal,
  getBubbleStyle,
} from './TikTokBubbleStyleModal';
import { StoriesBar } from './StoriesBar';
import { StoryAuthorGroup } from '../utils/storyMedia';
import { BackButton } from './BackButton';
import { EnmmoeLogo } from './EnmmoeLogo';
import { useBackLayer } from '../navigation/NavigationContext';

const DirectPlaneIcon: React.FC = () => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-6 h-6 shrink-0 text-white rtl:-scale-x-100"
    aria-hidden="true"
  >
    <path
      d="M20.65 3.6c1.25-.45 2.45.75 2 2l-5.05 13.85c-.52 1.42-2.51 1.48-3.12.11l-2.58-5.8 4.42-4.42a.85.85 0 1 0-1.2-1.2l-4.42 4.42-5.8-2.58c-1.37-.61-1.31-2.6.11-3.12L20.65 3.6Z"
      fill="currentColor"
    />
  </svg>
);

const ChatDetailsIcon: React.FC<{
  icon: React.ComponentType<{
    className?: string;
    strokeWidth?: number;
    strokeLinecap?: 'round' | 'butt' | 'square';
    strokeLinejoin?: 'round' | 'bevel' | 'miter';
    'aria-hidden'?: boolean | 'true' | 'false';
  }>;
  destructive?: boolean;
}> = ({ icon: Icon, destructive = false }) => (
  <span
    aria-hidden="true"
    className={`w-6 h-6 flex items-center justify-center shrink-0 ${
      destructive
        ? 'text-[#FF3B30] dark:text-[#FF453A]'
        : 'text-[#000000] dark:text-[#FFFFFF]'
    }`}
  >
    <Icon
      className="w-6 h-6 shrink-0"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    />
  </span>
);

const ChatDetailsChevron: React.FC = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-4 h-4 text-[#8E8E93] dark:text-[#98989D] shrink-0 rtl:rotate-180"
    aria-hidden="true"
  >
    <path
      d="M8.75 4.75 16.25 12l-7.5 7.25"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

interface MessagesHubViewProps {
  currentUser: User;
  conversations: SocialConversation[];
  creators?: User[];
  stories?: Story[];
  activeConversationId?: string;
  onSelectConversation: (convId: string) => void;
  onStartNewConversation?: (
    targetUserId: string,
    targetUserData?: Partial<User> & { id: string; name: string; username: string; avatar: string; isVerified?: boolean }
  ) => void;
  onOpenStory?: (storyIndex: number) => void;
  onOpenAuthorStory?: (authorId: string, group?: StoryAuthorGroup) => void;
  onOpenCreateStory?: () => void;
  onSendMessage: (
    convId: string,
    text: string,
    replyTo?: any,
    storyReply?: SocialMessage['storyReply'],
    media?: {
      mediaType?: SocialMessage['mediaType'];
      mediaUrl?: string;
      voiceDuration?: number;
    }
  ) => void;
  onRetryMessage?: (convId: string, messageId: string) => void;
  onReactMessage: (convId: string, messageId: string, emoji: string) => void;
  onPinMessage?: (convId: string, messageId: string, pinned: boolean) => void;
  onDeleteMessage: (
    convId: string,
    messageId: string,
    mode?: 'delete_for_everyone' | 'delete_for_me' | 'unsend'
  ) =>
    | void
    | boolean
    | { ok: boolean; deletedForEveryone: boolean; error?: string }
    | Promise<void | boolean | { ok: boolean; deletedForEveryone: boolean; error?: string }>;
  onForwardMessage?: (message: SocialMessage) => void;
  onBackToList?: () => void;
  onUserTyping?: (convId: string, isTyping: boolean) => void;
  onToggleFollow?: (userId: string) => void;
  onRequestAction?: (
    convId: string,
    action: 'accept' | 'decline' | 'block' | 'spam' | 'restore'
  ) => void;
  onDeleteRequests?: (
    scope: 'requests' | 'spam',
    conversationIds?: string[]
  ) => Promise<boolean> | boolean | void;
  onToggleBlockUser?: (targetUserId: string, block: boolean) => void;
  onReportTarget?: (targetType: 'conversation' | 'message' | 'account', targetId: string, reason: string) => void;
  onUpdatePrivacy?: (updates: Partial<User>) => void;
  onCreateGroupConversation?: (title: string, memberIds: string[]) => void;
  onInteractWithPet?: (payload: {
    conversationId: string;
    action: 'pet' | 'feed' | 'equip' | 'rename' | 'species' | 'restore';
    accessoryId?: ChatPetAccessoryId;
    name?: string;
    species?: StreakPetSpecies;
  }) => Promise<void> | void;
  onInteractWithCompanionPet?: (payload: {
    conversationId: string;
    action: 'pat' | 'feed' | 'play' | 'nap' | 'equip' | 'rename' | 'species';
    accessoryId?: CompanionPetAccessoryId;
    name?: string;
    species?: CompanionPetSpecies;
  }) => Promise<void> | void;
  onOpenUserProfile?: (user: {
    id: string;
    name: string;
    username: string;
    avatar: string;
    isVerified?: boolean;
  }) => void;
  isTabActive?: boolean;
}

export function formatClockTime(timestamp: number): string {
  if (!timestamp || isNaN(timestamp)) return '';
  const date = new Date(timestamp);
  const hours = date.getHours().toString().padStart(2, '0');
  const minutes = date.getMinutes().toString().padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatChatTimestamp(timestamp: number): string {
  return formatClockTime(timestamp);
}

export function formatCompactRequestTime(
  timestamp: number,
  lang: LanguageCode = 'en',
  justNowLabel = ''
): string {
  if (!timestamp || isNaN(timestamp)) return '';
  return formatLocalizedCompactTime(timestamp, lang, justNowLabel);
}

export interface DeleteMessageDialogConfig {
  canDeleteForEveryone: boolean;
  isGroup: boolean;
  recipientName: string;
  alsoDeleteLabel: string | null;
}

export function getDeleteMessageDialogConfig(
  conversation: SocialConversation | undefined,
  message: SocialMessage | null,
  currentUserId: string,
  nicknameOverride?: string
): DeleteMessageDialogConfig {
  if (!conversation || !message) {
    return {
      canDeleteForEveryone: false,
      isGroup: false,
      recipientName: '',
      alsoDeleteLabel: null,
    };
  }
  const isGroup = conversation.type === 'group';
  const otherMembers = (conversation.participants || []).filter((p) => p.id !== currentUserId);
  const recipientName = isGroup
    ? otherMembers.length === 1
      ? otherMembers[0].name
      : conversation.title || 'everyone'
    : nicknameOverride || otherMembers[0]?.name || 'this user';

  const isOwnMsg = message.senderId === currentUserId;
  const canDeleteForEveryone = isOwnMsg && otherMembers.length > 0;

  let alsoDeleteLabel: string | null = null;
  if (canDeleteForEveryone) {
    if (isGroup) {
      alsoDeleteLabel =
        otherMembers.length === 1
          ? `Also delete for ${otherMembers[0].name}`
          : 'Also delete for everyone';
    } else {
      alsoDeleteLabel = `Also delete for ${recipientName}`;
    }
  }

  return {
    canDeleteForEveryone,
    isGroup,
    recipientName,
    alsoDeleteLabel,
  };
}

export interface MessageMenuAnchor {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  isMine: boolean;
}

export function computeFloatingMessageMenuLayout(
  anchor: MessageMenuAnchor,
  viewportW: number,
  viewportH: number,
  isMoreView = false
) {
  const EDGE_MARGIN = 12;
  const TOP_SAFE = 16;
  const BOTTOM_SAFE = 16;
  const BAR_HEIGHT = 46;
  const GAP = 8;
  const MENU_EST_HEIGHT = isMoreView ? 104 : 304;

  const vw = Math.max(320, viewportW || 390);
  const vh = Math.max(420, viewportH || 844);

  const clamp = (val: number, min: number, max: number) =>
    Math.min(Math.max(val, min), Math.max(min, max));

  // Compact Instagram width: ~48-52% of typical phone screen width, capped cleanly
  const menuWidth = Math.round(
    Math.min(238, Math.max(188, vw * 0.5), vw - EDGE_MARGIN * 2)
  );
  const reactionBarWidth = Math.round(Math.min(312, vw - EDGE_MARGIN * 2));

  const rawMenuLeft = anchor.isMine ? anchor.right - menuWidth : anchor.left;
  const rawBarLeft = anchor.isMine ? anchor.right - reactionBarWidth : anchor.left;

  const menuLeft = Math.round(
    clamp(rawMenuLeft, EDGE_MARGIN, vw - menuWidth - EDGE_MARGIN)
  );
  const reactionBarLeft = Math.round(
    clamp(rawBarLeft, EDGE_MARGIN, vw - reactionBarWidth - EDGE_MARGIN)
  );

  const barAboveBubbleTop = anchor.top - BAR_HEIGHT - GAP;
  const menuBelowBubbleTop = anchor.bottom + GAP;
  const stackAboveMenuTop = anchor.top - GAP - MENU_EST_HEIGHT;
  const stackAboveBarTop = stackAboveMenuTop - GAP - BAR_HEIGHT;

  let reactionBarTop: number;
  let menuTop: number;

  if (
    barAboveBubbleTop >= TOP_SAFE &&
    menuBelowBubbleTop + MENU_EST_HEIGHT <= vh - BOTTOM_SAFE
  ) {
    // Default Instagram-like placement: reaction bar right above bubble, menu right below bubble
    reactionBarTop = barAboveBubbleTop;
    menuTop = menuBelowBubbleTop;
  } else if (stackAboveBarTop >= TOP_SAFE) {
    // Bubble is low on screen: place [reaction bar] + [menu] neatly above bubble
    menuTop = Math.min(stackAboveMenuTop, vh - BOTTOM_SAFE - MENU_EST_HEIGHT);
    reactionBarTop = menuTop - GAP - BAR_HEIGHT;
  } else if (menuBelowBubbleTop + MENU_EST_HEIGHT <= vh - BOTTOM_SAFE) {
    // Bubble is near very top: clamp reaction bar safely inside top & push menu below bar/bubble
    reactionBarTop = TOP_SAFE;
    menuTop = Math.min(
      Math.max(menuBelowBubbleTop, reactionBarTop + BAR_HEIGHT + GAP),
      vh - BOTTOM_SAFE - MENU_EST_HEIGHT
    );
  } else {
    // Tight viewport fallback: keep bar strictly above menu and clamp within safe vertical bounds
    const minMenuTop = TOP_SAFE + BAR_HEIGHT + GAP;
    const maxMenuTop = Math.max(minMenuTop, vh - BOTTOM_SAFE - MENU_EST_HEIGHT);
    menuTop = clamp(
      anchor.top > vh * 0.5 ? stackAboveMenuTop : menuBelowBubbleTop,
      minMenuTop,
      maxMenuTop
    );
    reactionBarTop = Math.max(TOP_SAFE, menuTop - GAP - BAR_HEIGHT);
  }

  return {
    menuWidth,
    reactionBarWidth,
    menuLeft,
    reactionBarLeft,
    reactionBarTop: Math.round(reactionBarTop),
    menuTop: Math.round(menuTop),
  };
}

const CHAT_THEMES = [
  {
    id: 'default',
    name: 'iOS Blue',
    gradient: 'bg-[#0A84FF]',
    preview: 'bg-[#0A84FF]',
  },
  {
    id: 'deep-blue',
    name: 'Deep Blue',
    gradient: 'bg-[#0051B3]',
    preview: 'bg-[#0051B3]',
  },
  {
    id: 'slate',
    name: 'Slate Ink',
    gradient: 'bg-[#1C1C1E]',
    preview: 'bg-[#1C1C1E]',
  },
  {
    id: 'graphite',
    name: 'Graphite',
    gradient: 'bg-[#3A3A3C]',
    preview: 'bg-[#3A3A3C]',
  },
];

export const MessagesHubView: React.FC<MessagesHubViewProps> = React.memo(({
  currentUser,
  conversations,
  creators = IS_PRODUCTION_BUILD ? [] : INITIAL_CREATORS,
  stories = [],
  activeConversationId,
  onSelectConversation,
  onStartNewConversation,
  onOpenStory,
  onOpenAuthorStory,
  onOpenCreateStory,
  onSendMessage,
  onRetryMessage,
  onReactMessage,
  onPinMessage,
  onDeleteMessage,
  onForwardMessage,
  onBackToList,
  onUserTyping,
  onToggleFollow,
  onRequestAction,
  onDeleteRequests,
  onToggleBlockUser,
  onReportTarget,
  onUpdatePrivacy,
  onCreateGroupConversation,
  onInteractWithPet,
  onInteractWithCompanionPet,
  onOpenUserProfile,
  isTabActive = true,
}) => {
  const { t, language } = useLanguage();
  const { showToast } = useToast();

  // Inbox list controls
  const [listSearchQuery, setListSearchQuery] = useState('');
  const [inboxTab, setInboxTab] = useState<'primary' | 'requests' | 'general'>('primary');
  const [inboxFilter, setInboxFilter] = useState<
    'all' | 'unread' | 'unanswered' | 'verified' | 'groups'
  >('all');
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState(false);
  const [isSpamOpen, setIsSpamOpen] = useState(false);
  const [isEditRequestsMode, setIsEditRequestsMode] = useState(false);
  const [selectedRequestIds, setSelectedRequestIds] = useState<string[]>([]);
  const [isMessageControlsSheetOpen, setIsMessageControlsSheetOpen] = useState(false);
  const [deleteRequestsConfirm, setDeleteRequestsConfirm] = useState<{
    scope: 'requests' | 'spam';
    ids?: string[];
  } | null>(null);
  const [isDeletingRequests, setIsDeletingRequests] = useState(false);
  const [streakDetailConv, setStreakDetailConv] = useState<SocialConversation | null>(null);
  const [companionDetailConv, setCompanionDetailConv] = useState<SocialConversation | null>(null);
  const [companionRemotePulse, setCompanionRemotePulse] = useState<{
    nonce: number;
    type: 'happy' | 'playful' | 'pet';
  }>({ nonce: 0, type: 'happy' });
  const [streakExtendNonce, setStreakExtendNonce] = useState(0);
  const [firstMessagePulseNonce, setFirstMessagePulseNonce] = useState(0);
  const lastCompanionSyncRef = useRef<Record<string, number>>({});
  const [minimizedCompanionByConv, setMinimizedCompanionByConv] = useState<Record<string, boolean>>(() =>
    safeStorage.getJSON('social_conv_companion_hidden', {})
  );
  const [petCelebrationText, setPetCelebrationText] = useState<string | null>(null);
  const lastPetSnapshotRef = useRef<
    Record<string, { streak: number; level: number; mySentToday: boolean }>
  >({});
  const reducedMotion = useReducedMotion();
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeSearch, setComposeSearch] = useState('');
  const [customUsername, setCustomUsername] = useState('');

  // Local created conversations fallback if onStartNewConversation is not supplied
  const [extraConvs, setExtraConvs] = useState<SocialConversation[]>([]);
  const allConversations = useMemo(
    () => [...extraConvs, ...conversations],
    [extraConvs, conversations]
  );

  // Active chat composer & scroll state
  const [inputText, setInputText] = useState('');
  const [replyingMessage, setReplyingMessage] = useState<SocialMessage | null>(null);
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStartedAtRef = useRef<number>(0);
  const recordingCancelledRef = useRef<boolean>(false);

  // Message context menu, deletion dialog & translation
  const [selectedMenuMessage, setSelectedMenuMessage] = useState<SocialMessage | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<MessageMenuAnchor | null>(null);
  const [showMoreMenuActions, setShowMoreMenuActions] = useState(false);
  const [pendingDeleteMessage, setPendingDeleteMessage] = useState<SocialMessage | null>(null);
  const [deleteForEveryoneChecked, setDeleteForEveryoneChecked] = useState(false);
  const [isDeletingMessage, setIsDeletingMessage] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [emojiPickerTarget, setEmojiPickerTarget] = useState<'reaction' | 'composer'>('reaction');
  const [quickReactions, setQuickReactions] = useState<string[]>(() => getStoredQuickReactions());
  const [translationMap, setTranslationMap] = useState<
    Record<string, { translatedText: string; isVisible: boolean }>
  >({});
  const [translatingIds, setTranslatingIds] = useState<Record<string, boolean>>({});

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPressTriggeredRef = useRef<boolean>(false);

  // Persistent chat settings
  const [mutedConvs, setMutedConvs] = useState<Record<string, boolean>>(() =>
    safeStorage.getJSON('social_conv_muted', {})
  );
  const [blockedConvs, setBlockedConvs] = useState<Record<string, boolean>>(() =>
    safeStorage.getJSON('social_conv_blocked', {})
  );
  const [pinnedConvs, setPinnedConvs] = useState<Record<string, boolean>>(() =>
    safeStorage.getJSON('social_conv_pinned', {})
  );
  const [nicknames, setNicknames] = useState<Record<string, string>>(() =>
    safeStorage.getJSON('social_conv_nicknames', {})
  );
  const [chatThemes, setChatThemes] = useState<Record<string, string>>(() =>
    safeStorage.getJSON('social_conv_chat_themes', {})
  );
  const [disappearingByConv, setDisappearingByConv] = useState<
    Record<string, 'off' | '24h' | '7d' | '90d'>
  >(() => safeStorage.getJSON('social_conv_disappearing', {}));
  const [convCategories, setConvCategories] = useState<Record<string, 'primary' | 'general'>>(() =>
    safeStorage.getJSON('social_conv_categories', {})
  );

  const [globalBubbleStyle, setGlobalBubbleStyle] = useState<string>(
    () => safeStorage.getItem('enmmoe_bubble_style') || safeStorage.getItem('tiktok_bubble_style') || 'default'
  );

  // Details, in-chat search, pinned messages & sub-modals
  const [isInboxScrolled, setIsInboxScrolled] = useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isInChatSearchOpen, setIsInChatSearchOpen] = useState(false);
  const [inChatSearchQuery, setInChatSearchQuery] = useState('');
  const [inChatMatchIdx, setInChatMatchIdx] = useState(0);
  const [pinnedBannerIdx, setPinnedBannerIdx] = useState(0);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [heartPopMsgId, setHeartPopMsgId] = useState<string | null>(null);
  const [isThemeSheetOpen, setIsThemeSheetOpen] = useState(false);
  const [isBubbleStyleModalOpen, setIsBubbleStyleModalOpen] = useState(false);

  // Android / browser hardware back integration for Messages subscreens
  useBackLayer(
    !activeConversationId && inboxTab === 'requests',
    () => {
      setIsSpamOpen(false);
      setIsEditRequestsMode(false);
      setSelectedRequestIds([]);
      setInboxTab('primary');
    },
    'messages-requests-tab'
  );
  useBackLayer(
    !activeConversationId && inboxTab === 'requests' && isSpamOpen,
    () => {
      setIsSpamOpen(false);
      setIsEditRequestsMode(false);
      setSelectedRequestIds([]);
    },
    'messages-spam-screen'
  );
  useBackLayer(
    Boolean(activeConversationId) && isDetailsOpen,
    () => setIsDetailsOpen(false),
    'messages-chat-details'
  );
  useBackLayer(
    isBubbleStyleModalOpen,
    () => setIsBubbleStyleModalOpen(false),
    'messages-bubble-style'
  );
  const [isChatControlsOpen, setIsChatControlsOpen] = useState(false);
  const [isPrivacySheetOpen, setIsPrivacySheetOpen] = useState(false);
  const [isNicknameSheetOpen, setIsNicknameSheetOpen] = useState(false);
  const [tempNickname, setTempNickname] = useState('');
  const [isGroupCreateOpen, setIsGroupCreateOpen] = useState(false);
  const [selectedGroupUsers, setSelectedGroupUsers] = useState<string[]>([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [isBlockDialogOpen, setIsBlockDialogOpen] = useState(false);
  const [isReportSheetOpen, setIsReportSheetOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Harassment or bullying');
  const [reportTargetId, setReportTargetId] = useState<string>('');
  const [reportTargetType, setReportTargetType] = useState<'conversation' | 'message'>('conversation');
  const [viewportBottomInset, setViewportBottomInset] = useState(0);

  const readReceipts = currentUser.readReceiptsEnabled !== false;
  const typingIndicatorsEnabled = currentUser.typingIndicatorsEnabled !== false;

  const getMessageAttachmentLabel = (msg: SocialMessage, isOutgoing: boolean): string => {
    if (msg.isForwarded || msg.forwardedFrom) {
      return isOutgoing
        ? t('you_forwarded_message', 'You forwarded a message')
        : t('forwarded_message_label', 'Forwarded message');
    }
    switch (msg.mediaType) {
      case 'image':
        return t('sent_a_photo', 'Sent a photo');
      case 'video':
        return t('sent_a_video', 'Sent a video');
      case 'voice':
        return t('sent_a_voice_message', 'Sent a voice message');
      case 'gif':
        return t('sent_a_gif', 'Sent a GIF');
      case 'sticker':
        return t('sent_a_sticker', 'Sent a sticker');
      case 'file':
        return t('sent_a_file', 'Sent a file');
      default:
        return t('sent_an_attachment', 'Sent an attachment');
    }
  };

  const formatOutgoingSentPreview = (timestamp?: number): string => {
    if (!timestamp || Number.isNaN(timestamp)) return t('sent', 'Sent');
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return t('sent', 'Sent');
    const now = new Date();
    const diffSec = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));
    if (diffSec < 60) {
      return t('sent_just_now', 'Sent just now');
    }
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) {
      return t('sent_minutes_ago', 'Sent {count}m ago', { count: diffMin });
    }
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) {
      return t('sent_hours_ago', 'Sent {count}h ago', { count: diffHr });
    }
    const dayDiff = getLocalCalendarDayDiff(date, now);
    if (dayDiff === 1) {
      return t('sent_yesterday', 'Sent yesterday');
    }
    const dateLabel = formatLocalizedDate(
      date,
      language,
      date.getFullYear() === now.getFullYear()
        ? { month: 'short', day: 'numeric' }
        : { month: 'short', day: 'numeric', year: 'numeric' }
    );
    return dateLabel
      ? t('sent_on_date', 'Sent {date}', { date: dateLabel })
      : t('sent', 'Sent');
  };

  const renderOutgoingInboxPreview = (msg: SocialMessage) => {
    if (msg.status === 'failed') {
      return (
        <span className="text-[#FF3B30] font-normal">
          {t('message_not_sent', 'Not sent')}
        </span>
      );
    }
    if (msg.status === 'sending') {
      return (
        <span className="text-[#636366] dark:text-[#98989D] font-normal">
          {t('sending', 'Sending...')}
        </span>
      );
    }
    return (
      <span className="text-[#636366] dark:text-[#98989D] font-normal">
        {formatOutgoingSentPreview(msg.timestamp)}
      </span>
    );
  };

  // Inspected profile modal
  const [isProfileOverviewOpen, setIsProfileOverviewOpen] = useState(false);
  const [inspectedUser, setInspectedUser] = useState<
    (Partial<User> & { id: string; name: string; username: string; avatar: string; isVerified?: boolean; isOnline?: boolean }) | null
  >(null);
  const [followedUserIds, setFollowedUserIds] = useState<string[]>([]);

  useBackLayer(
    Boolean(activeConversationId) && isInChatSearchOpen,
    () => {
      setIsInChatSearchOpen(false);
      setInChatSearchQuery('');
    },
    'messages-in-chat-search'
  );
  const inboxListScrollRef = useRef<HTMLDivElement>(null);
  const savedInboxScrollTopRef = useRef<number>(0);
  const messagesStreamRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const inChatSearchInputRef = useRef<HTMLInputElement>(null);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const lastConvIdForScrollRef = useRef<string>('');
  const lastBubbleTapRef = useRef<{ msgId: string; ts: number; x: number; y: number } | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartPopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cleanupVoiceRecorder = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
  };

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      if (heartPopTimerRef.current) clearTimeout(heartPopTimerRef.current);
      recordingCancelledRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      cleanupVoiceRecorder();
    };
  }, []);

  useEffect(() => {
    recordingCancelledRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    cleanupVoiceRecorder();
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
  }, [activeConversationId]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [inputText, activeConversationId]);

  useLayoutEffect(() => {
    if (isTabActive && !activeConversationId && inboxListScrollRef.current) {
      inboxListScrollRef.current.scrollTop = savedInboxScrollTopRef.current;
    }
  }, [isTabActive, activeConversationId]);

  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return;
    const handleViewportResize = () => {
      const keyboardHeight = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setViewportBottomInset(keyboardHeight > 80 ? keyboardHeight : 0);
    };
    handleViewportResize();
    vv.addEventListener('resize', handleViewportResize);
    vv.addEventListener('scroll', handleViewportResize);
    return () => {
      vv.removeEventListener('resize', handleViewportResize);
      vv.removeEventListener('scroll', handleViewportResize);
    };
  }, []);

  // Persist maps
  useEffect(() => safeStorage.setJSON('social_conv_muted', mutedConvs), [mutedConvs]);
  useEffect(() => safeStorage.setJSON('social_conv_blocked', blockedConvs), [blockedConvs]);
  useEffect(() => safeStorage.setJSON('social_conv_pinned', pinnedConvs), [pinnedConvs]);
  useEffect(() => safeStorage.setJSON('social_conv_nicknames', nicknames), [nicknames]);
  useEffect(() => safeStorage.setJSON('social_conv_chat_themes', chatThemes), [chatThemes]);
  useEffect(() => safeStorage.setJSON('social_conv_disappearing', disappearingByConv), [disappearingByConv]);
  useEffect(() => safeStorage.setJSON('social_conv_categories', convCategories), [convCategories]);
  useEffect(() => safeStorage.setJSON('social_conv_companion_hidden', minimizedCompanionByConv), [minimizedCompanionByConv]);

  const activeConversation = allConversations.find((c) => c.id === activeConversationId);
  const activeConvId = activeConversation?.id || '';
  const isGroup = activeConversation?.type === 'group';
  const partner = activeConversation?.participants[0];
  const customNickname = activeConvId ? nicknames[activeConvId] : null;
  const displayName =
    customNickname ||
    (isGroup ? activeConversation.title : partner?.name || 'Chat');

  const isCurrentMuted = Boolean(activeConvId && mutedConvs[activeConvId]);
  const isCurrentBlocked = Boolean(
    (partner?.id && (currentUser.blockedUserIds || []).includes(partner.id)) ||
      (activeConvId && blockedConvs[activeConvId])
  );
  const isCurrentPinned = Boolean(
    activeConvId && (pinnedConvs[activeConvId] ?? activeConversation?.isPinned)
  );
  const currentThemeName = activeConvId ? chatThemes[activeConvId] || 'iOS Blue' : 'iOS Blue';
  const activeThemeConfig =
    CHAT_THEMES.find((th) => th.name === currentThemeName || th.id === currentThemeName) ||
    CHAT_THEMES[0];
  const currentDisappearing = activeConvId ? disappearingByConv[activeConvId] || 'off' : 'off';

  const isOtherUserTyping = Boolean(
    !isCurrentBlocked &&
      activeConversation?.isTyping &&
      activeConversation?.typingUserId !== currentUser.id &&
      (!activeConversation?.typingUserName || activeConversation.typingUserName !== currentUser.name)
  );

  const activeCompanionModel = useMemo(
    () =>
      activeConversation
        ? resolveConversationCompanion(activeConversation, currentUser.id, {
            visibleInChat: !minimizedCompanionByConv[activeConvId],
          })
        : null,
    [activeConversation, currentUser.id, minimizedCompanionByConv, activeConvId]
  );

  // Track celebratory streak / pet level-up reaction & subtle first-message nod inside active chat
  const activeStreakVal = activeCompanionModel?.streakDays ?? getEffectiveStreakCount(activeConversation?.chatStreak);
  const activePetLevelVal = activeCompanionModel?.level ?? (activeConversation?.petState?.level || 1);
  const activePetNameVal = activeCompanionModel?.name ?? (activeConversation?.petState?.name || 'Mochi');
  const activeMySentToday = Boolean(activeCompanionModel?.mySentToday);
  const activePartnerSentToday = Boolean(activeCompanionModel?.partnerSentToday);

  // React live when the partner interacts with the shared companion (skip initial hydration)
  const activeCompanionTs =
    activeConversation?.petState?.lastInteractionAt ||
    activeConversation?.companionPet?.lastInteractionAt ||
    0;
  const activeCompanionActorId =
    activeConversation?.petState?.lastPettedBy ||
    activeConversation?.companionPet?.lastCareByUserId ||
    '';

  useEffect(() => {
    if (!activeConvId) return;
    const prevTs = lastCompanionSyncRef.current[activeConvId];
    if (prevTs === undefined) {
      lastCompanionSyncRef.current[activeConvId] = activeCompanionTs;
      return;
    }
    if (activeCompanionTs > prevTs) {
      lastCompanionSyncRef.current[activeConvId] = activeCompanionTs;
      if (activeCompanionActorId && activeCompanionActorId !== currentUser.id) {
        setCompanionRemotePulse((prev) => ({ nonce: prev.nonce + 1, type: 'pet' }));
      }
    }
  }, [activeConvId, activeCompanionTs, activeCompanionActorId, currentUser.id]);

  useEffect(() => {
    if (!activeConvId || !activeConversation) return;
    const prev = lastPetSnapshotRef.current[activeConvId];
    if (prev) {
      if (activeStreakVal > prev.streak && activeStreakVal > 0) {
        setStreakExtendNonce((n) => n + 1);
        setPetCelebrationText(
          t('streak_continued_banner', '{days}-day streak continued!', {
            days: activeStreakVal,
          })
        );
      } else if (activePetLevelVal > prev.level) {
        setStreakExtendNonce((n) => n + 1);
        setPetCelebrationText(
          t('pet_level_up_banner', '{name} reached Level {level}!', {
            name: activePetNameVal,
            level: activePetLevelVal,
          })
        );
      } else if (!prev.mySentToday && activeMySentToday && !activePartnerSentToday) {
        // Subtle happy nod on user's first message of the day before partner replies
        setFirstMessagePulseNonce((n) => n + 1);
      }
    }
    lastPetSnapshotRef.current[activeConvId] = {
      streak: activeStreakVal,
      level: activePetLevelVal,
      mySentToday: activeMySentToday,
    };
  }, [
    activeConvId,
    activeConversation,
    activeStreakVal,
    activePetLevelVal,
    activePetNameVal,
    activeMySentToday,
    activePartnerSentToday,
    t,
  ]);

  useEffect(() => {
    if (!petCelebrationText) return;
    const timer = setTimeout(() => setPetCelebrationText(null), 3800);
    return () => clearTimeout(timer);
  }, [petCelebrationText]);

  // Reset sub-panels on conversation switch
  useEffect(() => {
    setIsDetailsOpen(false);
    setIsInChatSearchOpen(false);
    setInChatSearchQuery('');
    setInChatMatchIdx(0);
    setPinnedBannerIdx(0);
    setHighlightedMsgId(null);
    setShowScrollBottomBtn(false);
    setPetCelebrationText(null);
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (activeConversationId && onUserTyping) {
      onUserTyping(activeConversationId, false);
    }
  }, [activeConversationId]);

  const pinnedMessages = useMemo(
    () => (activeConversation?.messages || []).filter((m) => Boolean(m.isPinned)),
    [activeConversation?.messages]
  );

  useEffect(() => {
    if (pinnedMessages.length > 0 && pinnedBannerIdx >= pinnedMessages.length) {
      setPinnedBannerIdx(0);
    }
  }, [pinnedMessages.length, pinnedBannerIdx]);

  const inChatMatches = useMemo(() => {
    const q = inChatSearchQuery.trim().toLowerCase();
    if (!q || !activeConversation?.messages) return [];
    return activeConversation.messages.filter((m) =>
      (m.text || '').toLowerCase().includes(q)
    );
  }, [inChatSearchQuery, activeConversation?.messages]);

  useEffect(() => {
    setInChatMatchIdx(inChatMatches.length > 0 ? inChatMatches.length - 1 : 0);
  }, [inChatSearchQuery, inChatMatches.length]);

  const scrollToMessage = (msgId: string) => {
    if (!msgId) return;
    const streamEl = messagesStreamRef.current;
    if (!streamEl) return;
    const target = streamEl.querySelector(`[data-message-id="${msgId}"]`) as HTMLElement | null;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(msgId);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => setHighlightedMsgId(null), 1600);
    }
  };

  useEffect(() => {
    if (isInChatSearchOpen && inChatMatches.length > 0) {
      const match = inChatMatches[inChatMatchIdx];
      if (match) scrollToMessage(match.id);
    }
  }, [isInChatSearchOpen, inChatMatchIdx, inChatMatches]);

  // Auto-scroll to bottom: instant on initial thread open, smooth on new incoming/outgoing messages
  useEffect(() => {
    if (!activeConversationId) {
      lastConvIdForScrollRef.current = '';
      return;
    }
    const isInitialThreadOpen = lastConvIdForScrollRef.current !== activeConversationId;
    lastConvIdForScrollRef.current = activeConversationId;
    try {
      messagesEndRef.current?.scrollIntoView?.({
        behavior: isInitialThreadOpen ? 'auto' : 'smooth',
      });
    } catch {}
  }, [activeConversationId, activeConversation?.messages?.length, isOtherUserTyping, viewportBottomInset]);

  const renderHighlightedMessageText = (text: string, query: string) => {
    const cleanQ = query.trim();
    if (!isInChatSearchOpen || !cleanQ) {
      return <EmojiText text={text} emojiSize={17} />;
    }
    const lower = text.toLowerCase();
    const lowerQ = cleanQ.toLowerCase();
    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    let idx = lower.indexOf(lowerQ, cursor);
    let keyIdx = 0;
    while (idx !== -1) {
      if (idx > cursor) {
        nodes.push(
          <EmojiText key={`t-${keyIdx++}`} text={text.slice(cursor, idx)} emojiSize={17} />
        );
      }
      nodes.push(
        <mark
          key={`m-${keyIdx++}`}
          className="bg-[#FFD60A]/85 text-black rounded-[3px] px-0.5"
        >
          {text.slice(idx, idx + cleanQ.length)}
        </mark>
      );
      cursor = idx + cleanQ.length;
      idx = lower.indexOf(lowerQ, cursor);
    }
    if (cursor < text.length) {
      nodes.push(<EmojiText key={`t-${keyIdx++}`} text={text.slice(cursor)} emojiSize={17} />);
    }
    return <>{nodes}</>;
  };

  const handleMessageBubbleClick = (e: React.MouseEvent<HTMLDivElement>, msg: SocialMessage) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, a, input, textarea, select, audio, video')) return;
    if (isLongPressTriggeredRef.current) {
      isLongPressTriggeredRef.current = false;
      return;
    }
    const now = Date.now();
    const prev = lastBubbleTapRef.current;
    if (
      prev &&
      prev.msgId === msg.id &&
      now - prev.ts <= 280 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= 24
    ) {
      lastBubbleTapRef.current = null;
      if (activeConversation) {
        triggerHaptic('light');
        onReactMessage(activeConversation.id, msg.id, '❤️');
        setHeartPopMsgId(msg.id);
        if (heartPopTimerRef.current) clearTimeout(heartPopTimerRef.current);
        heartPopTimerRef.current = setTimeout(() => setHeartPopMsgId(null), 650);
      }
    } else {
      lastBubbleTapRef.current = { msgId: msg.id, ts: now, x: e.clientX, y: e.clientY };
    }
  };

  const handleOpenUserProfile = (
    targetUser?: (Partial<User> & { id: string; name: string; username: string; avatar: string; isVerified?: boolean }) | null
  ) => {
    if (!targetUser) return;
    triggerHaptic('light');
    if (onOpenUserProfile) {
      const fullCreator = creators.find((c) => c.id === targetUser.id);
      onOpenUserProfile({
        ...fullCreator,
        ...targetUser,
        id: targetUser.id,
        name: targetUser.name || fullCreator?.name || displayName,
        username: targetUser.username || fullCreator?.username || 'creator',
        avatar: targetUser.avatar || fullCreator?.avatar || '',
        isVerified: targetUser.isVerified ?? fullCreator?.isVerified,
      });
      return;
    }
    setInspectedUser(targetUser);
    setIsProfileOverviewOpen(true);
  };

  // Start or switch to direct conversation
  const handleComposeSelectUser = (
    target: Partial<User> & { id: string; name: string; username: string; avatar: string; isVerified?: boolean }
  ) => {
    setIsComposeOpen(false);
    setComposeSearch('');
    setCustomUsername('');

    const existing = allConversations.find((c) =>
      c.participants.some((p) => p.id === target.id || p.username === target.username)
    );
    if (existing) {
      onSelectConversation(existing.id);
      return;
    }

    if (onStartNewConversation) {
      onStartNewConversation(target.id, target);
      return;
    }

    // Local fallback
    const created: SocialConversation = {
      id: `conv-${Date.now()}`,
      type: 'direct',
      participants: [
        {
          id: target.id,
          name: target.name,
          username: target.username,
          avatar: target.avatar,
          isVerified: target.isVerified,
          isOnline: true,
        },
      ],
      unreadCount: 0,
      messages: [],
    };
    setExtraConvs((prev) => [created, ...prev]);
    onSelectConversation(created.id);
  };

  const closeMessageMenu = () => {
    setSelectedMenuMessage(null);
    setMenuAnchor(null);
    setShowMoreMenuActions(false);
  };

  const openMessageMenu = (
    msg: SocialMessage,
    isMine: boolean,
    targetEl?: HTMLElement | null
  ) => {
    const rect = targetEl?.getBoundingClientRect();
    const fallbackW = typeof window !== 'undefined' ? window.innerWidth : 390;
    const fallbackH = typeof window !== 'undefined' ? window.innerHeight : 844;
    setMenuAnchor(
      rect && rect.width > 0
        ? {
            top: rect.top,
            left: rect.left,
            right: rect.right,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
            isMine,
          }
        : {
            top: fallbackH * 0.42,
            left: isMine ? fallbackW * 0.45 : 16,
            right: isMine ? fallbackW - 16 : fallbackW * 0.58,
            bottom: fallbackH * 0.48,
            width: fallbackW * 0.4,
            height: 44,
            isMine,
          }
    );
    setShowMoreMenuActions(false);
    setSelectedMenuMessage(msg);
  };

  useEffect(() => {
    if (!selectedMenuMessage || showEmojiPicker) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !hasAnyOverlay()) {
        closeMessageMenu();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedMenuMessage, showEmojiPicker]);

  const closeDeleteDialog = () => {
    if (isDeletingMessage) return;
    setPendingDeleteMessage(null);
    setDeleteForEveryoneChecked(false);
  };

  useEffect(() => {
    if (!pendingDeleteMessage) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeletingMessage && !hasAnyOverlay()) {
        setPendingDeleteMessage(null);
        setDeleteForEveryoneChecked(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingDeleteMessage, isDeletingMessage]);

  const deleteDialogConfig = useMemo(
    () =>
      getDeleteMessageDialogConfig(
        activeConversation,
        pendingDeleteMessage,
        currentUser.id,
        !isGroup && activeConvId ? nicknames[activeConvId] : undefined
      ),
    [activeConversation, pendingDeleteMessage, currentUser.id, isGroup, activeConvId, nicknames]
  );

  const handleConfirmDeleteMessage = async () => {
    if (!pendingDeleteMessage || !activeConversation || isDeletingMessage) return;
    const targetMsg = pendingDeleteMessage;
    const requestEveryone =
      deleteDialogConfig.canDeleteForEveryone && deleteForEveryoneChecked;
    const mode: 'delete_for_everyone' | 'delete_for_me' = requestEveryone
      ? 'delete_for_everyone'
      : 'delete_for_me';

    setIsDeletingMessage(true);
    try {
      const rawResult = await Promise.resolve(
        onDeleteMessage(activeConversation.id, targetMsg.id, mode)
      );

      let succeeded = true;
      let deletedForEveryone = mode === 'delete_for_everyone';
      let errorMsg: string | undefined;

      if (typeof rawResult === 'boolean') {
        succeeded = rawResult;
        deletedForEveryone = rawResult && mode === 'delete_for_everyone';
      } else if (rawResult && typeof rawResult === 'object') {
        succeeded = rawResult.ok !== false;
        deletedForEveryone = rawResult.deletedForEveryone === true;
        errorMsg = rawResult.error;
      }

      if (!succeeded || (mode === 'delete_for_everyone' && !deletedForEveryone)) {
        showToast(
          errorMsg ||
            t(
              'delete_everyone_failed',
              'Could not delete this message for the other participant'
            ),
          { type: 'error', durationMs: 2400 }
        );
        return;
      }

      setExtraConvs((prev) =>
        prev.map((c) => {
          if (c.id !== activeConversation.id) return c;
          const remaining = (c.messages || []).filter((m) => m.id !== targetMsg.id);
          return { ...c, messages: remaining, lastMessage: remaining[remaining.length - 1] };
        })
      );

      setPendingDeleteMessage(null);
      setDeleteForEveryoneChecked(false);

      if (deletedForEveryone) {
        showToast(
          deleteDialogConfig.isGroup
            ? t('deleted_for_everyone', 'Deleted for everyone')
            : `${t('deleted_for_you_and', 'Deleted for you and')} ${deleteDialogConfig.recipientName}`,
          { type: 'info', durationMs: 2000 }
        );
      } else {
        showToast(t('deleted_for_you', 'Deleted for you'), {
          type: 'info',
          durationMs: 1800,
        });
      }
    } finally {
      setIsDeletingMessage(false);
    }
  };

  // Message Long-Press & Menu (never triggers on normal tap or scroll drag)
  const startLongPress = (
    msg: SocialMessage,
    clientX?: number,
    clientY?: number,
    targetEl?: HTMLElement | null,
    isMine = false
  ) => {
    isLongPressTriggeredRef.current = false;
    pressOriginRef.current =
      typeof clientX === 'number' && typeof clientY === 'number'
        ? { x: clientX, y: clientY }
        : null;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      isLongPressTriggeredRef.current = true;
      triggerHaptic('medium');
      openMessageMenu(msg, isMine, targetEl);
    }, 380);
  };

  const handleLongPressMove = (clientX?: number, clientY?: number) => {
    if (pressOriginRef.current && typeof clientX === 'number' && typeof clientY === 'number') {
      const dx = Math.abs(clientX - pressOriginRef.current.x);
      const dy = Math.abs(clientY - pressOriginRef.current.y);
      if (dx > 8 || dy > 8) {
        cancelLongPress();
      }
    }
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressOriginRef.current = null;
  };

  // Composer Input
  const handleInputChange = (val: string) => {
    setInputText(val);
    if (!typingIndicatorsEnabled) return;
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    if (val.trim().length > 0) {
      if (activeConversationId && onUserTyping) {
        onUserTyping(activeConversationId, true);
      }
      typingTimeoutRef.current = setTimeout(() => {
        if (activeConversationId && onUserTyping) {
          onUserTyping(activeConversationId, false);
        }
      }, 1400);
    } else if (activeConversationId && onUserTyping) {
      onUserTyping(activeConversationId, false);
    }
  };

  const submitComposerMessage = () => {
    if (!inputText.trim() || !activeConversationId) return;

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (onUserTyping) onUserTyping(activeConversationId, false);

    triggerHaptic('light');
    onSendMessage(
      activeConversationId,
      inputText.trim(),
      replyingMessage
        ? {
            id: replyingMessage.id,
            text: replyingMessage.text,
            senderName: replyingMessage.senderName,
          }
        : undefined
    );

    if (activeConversation) {
      const memberIds = Array.from(
        new Set([currentUser.id, ...activeConversation.participants.map((m) => m.id)].filter(Boolean))
      );
      const preInfo = getChatStreakStatus(
        activeConversation.chatStreak,
        currentUser.id,
        partner?.id,
        new Date(),
        memberIds
      );
      if (!preInfo.mySentToday) {
        if (
          activeConversation.type === 'group'
            ? preInfo.activeMembersToday >= 1
            : preInfo.partnerSentToday
        ) {
          setStreakExtendNonce((n) => n + 1);
        } else {
          setFirstMessagePulseNonce((n) => n + 1);
        }
      }
    }

    setInputText('');
    setReplyingMessage(null);
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    submitComposerMessage();
  };

  const handleStartVoiceRecording = async () => {
    if (isRecordingVoice || !activeConversationId) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      showToast(t('error_generic', 'Something went wrong. Please try again.'), { type: 'error' });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
        .find((m) => {
          try {
            return MediaRecorder.isTypeSupported(m);
          } catch {
            return false;
          }
        });
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recordingCancelledRef.current = false;
      audioChunksRef.current = [];
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordingStartedAtRef.current = Date.now();
      setRecordingSeconds(0);
      setIsRecordingVoice(true);
      triggerHaptic('medium');

      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds(
          Math.max(1, Math.floor((Date.now() - recordingStartedAtRef.current) / 1000))
        );
      }, 250);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = recordingCancelledRef.current;
        const durationSec = Math.max(
          1,
          Math.round((Date.now() - recordingStartedAtRef.current) / 1000)
        );
        const chunks = audioChunksRef.current;
        const mimeType = recorder.mimeType || 'audio/webm';
        cleanupVoiceRecorder();
        setIsRecordingVoice(false);
        setRecordingSeconds(0);

        if (wasCancelled || chunks.length === 0 || !activeConversationId) return;

        const blob = new Blob(chunks, { type: mimeType });
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl || dataUrl.length > 512 * 1024) {
            showToast(t('error_generic', 'Something went wrong. Please try again.'), {
              type: 'error',
            });
            return;
          }
          triggerHaptic('light');
          onSendMessage(
            activeConversationId,
            '',
            replyingMessage
              ? {
                  id: replyingMessage.id,
                  text: replyingMessage.text,
                  senderName: replyingMessage.senderName,
                }
              : undefined,
            undefined,
            {
              mediaType: 'voice',
              mediaUrl: dataUrl,
              voiceDuration: durationSec,
            }
          );
          setReplyingMessage(null);
        };
        reader.readAsDataURL(blob);
      };

      recorder.start(250);
    } catch (err: any) {
      cleanupVoiceRecorder();
      setIsRecordingVoice(false);
      setRecordingSeconds(0);
      showToast(err?.message || t('error_generic', 'Something went wrong. Please try again.'), {
        type: 'error',
      });
    }
  };

  const handleStopVoiceRecording = (cancel = false) => {
    recordingCancelledRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
        return;
      } catch {}
    }
    cleanupVoiceRecorder();
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
  };

  const handleTranslate = async (msg: SocialMessage) => {
    const cacheKey = `${msg.id}:${language}`;
    const existing = translationMap[cacheKey];
    if (existing?.translatedText) {
      setTranslationMap((prev) => ({
        ...prev,
        [cacheKey]: { ...prev[cacheKey], isVisible: !prev[cacheKey].isVisible },
      }));
      closeMessageMenu();
      return;
    }
    if (translatingIds[cacheKey]) return;

    closeMessageMenu();
    setTranslatingIds((prev) => ({ ...prev, [cacheKey]: true }));
    try {
      const result = await translateMessageText({
        messageId: msg.id,
        text: msg.text,
        targetLanguage: language,
      });
      setTranslationMap((prev) => ({
        ...prev,
        [cacheKey]: { translatedText: result.translatedText, isVisible: true },
      }));
    } catch (err: any) {
      showToast(
        err?.message || t('translation_unavailable', 'Translation failed. Please try again.'),
        { type: 'error' }
      );
    } finally {
      setTranslatingIds((prev) => {
        const next = { ...prev };
        delete next[cacheKey];
        return next;
      });
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard?.writeText?.(text);
      showToast(t('copied_to_clipboard', 'Copied to clipboard'), { type: 'success', durationMs: 1800 });
    } catch {
      showToast(t('unable_to_copy', 'Unable to copy text'), { type: 'error' });
    }
    closeMessageMenu();
  };

  // Close Filters popover on Escape
  useEffect(() => {
    if (!isFilterMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFilterMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFilterMenuOpen]);

  // Split conversations cleanly: Primary vs Pending Requests vs General vs Filtered Spam
  const {
    primaryConversations,
    requestConversations,
    generalConversations,
    spamConversations,
    totalRequestCount,
  } = useMemo(() => {
    const q = listSearchQuery.toLowerCase().trim();
    const matchesSearch = (conv: SocialConversation) => {
      if (!q) return true;
      const p = conv.participants[0];
      const title = conv.type === 'group' ? conv.title : p?.name;
      const lastText = conv.lastMessage?.text || '';
      return Boolean(
        title?.toLowerCase().includes(q) ||
          p?.name?.toLowerCase().includes(q) ||
          p?.username?.toLowerCase().includes(q) ||
          lastText.toLowerCase().includes(q)
      );
    };

    const matchesFilter = (conv: SocialConversation) => {
      if (inboxFilter === 'all') return true;
      if (inboxFilter === 'unread') return conv.unreadCount > 0;
      if (inboxFilter === 'unanswered') {
        const last = conv.lastMessage;
        return Boolean(last && last.senderId !== currentUser.id);
      }
      if (inboxFilter === 'verified') {
        return (conv.participants || []).some((p) => Boolean(p.isVerified));
      }
      if (inboxFilter === 'groups') {
        return conv.type === 'group';
      }
      return true;
    };

    const sortedAllByTime = [...allConversations].sort((a, b) => {
      const ap = (pinnedConvs[a.id] ?? Boolean(a.isPinned)) ? 1 : 0;
      const bp = (pinnedConvs[b.id] ?? Boolean(b.isPinned)) ? 1 : 0;
      if (ap !== bp) return bp - ap;
      return (b.lastMessage?.timestamp || 0) - (a.lastMessage?.timestamp || 0);
    });

    const primary: SocialConversation[] = [];
    const requests: SocialConversation[] = [];
    const general: SocialConversation[] = [];
    const spam: SocialConversation[] = [];
    let pendingCount = 0;

    sortedAllByTime.forEach((c) => {
      if (c.requestStatus === 'spam') {
        spam.push(c);
        return;
      }
      if (c.isRequest && c.requestStatus !== 'accepted') {
        pendingCount += 1;
        requests.push(c);
        return;
      }
      if (!matchesSearch(c) || !matchesFilter(c)) return;
      const resolvedCategory =
        convCategories[c.id] || c.inboxCategory || (mutedConvs[c.id] ? 'general' : 'primary');
      if (resolvedCategory === 'general') {
        general.push(c);
      } else {
        primary.push(c);
      }
    });

    return {
      primaryConversations: primary,
      requestConversations: requests,
      generalConversations: general,
      spamConversations: spam,
      totalRequestCount: pendingCount,
    };
  }, [
    allConversations,
    listSearchQuery,
    pinnedConvs,
    inboxFilter,
    currentUser.id,
    convCategories,
    mutedConvs,
  ]);

  const displayedConversations =
    inboxTab === 'general' ? generalConversations : primaryConversations;

  const handleSwitchInboxTab = (next: 'primary' | 'requests' | 'general') => {
    setIsFilterMenuOpen(false);
    if (next === inboxTab) return;
    setInboxTab(next);
    setIsSpamOpen(false);
    setIsEditRequestsMode(false);
    setSelectedRequestIds([]);
  };

  // Suggested recipients for Compose Sheet
  const composeCandidates = useMemo(() => {
    const q = composeSearch.toLowerCase().trim();
    const pool: Array<Partial<User> & { id: string; name: string; username: string; avatar: string; isVerified?: boolean; isOnline?: boolean }> = [];
    const seen = new Set<string>();
    [...creators, ...allConversations.flatMap((c) => c.participants)].forEach((u) => {
      if (u && !seen.has(u.id) && u.id !== currentUser.id) {
        seen.add(u.id);
        pool.push(u);
      }
    });
    if (!q) return pool;
    return pool.filter(
      (u) => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)
    );
  }, [creators, allConversations, composeSearch, currentUser.id]);

  return (
    <div
      id="messages-hub-container"
      className="w-full h-full flex-1 min-h-0 flex flex-col select-none relative overflow-hidden bg-white dark:bg-black text-black dark:text-white"
    >
      {/* ==================== VIEW 1A: MESSAGE REQUESTS SCREEN (INSTAGRAM-STYLE) ==================== */}
      {!activeConversation && inboxTab === 'requests' && (
        <EdgeSwipeBack
          onBack={() => {
            if (isSpamOpen) {
              setIsSpamOpen(false);
              setIsEditRequestsMode(false);
              setSelectedRequestIds([]);
            } else {
              handleSwitchInboxTab('primary');
            }
          }}
          className="flex-1 min-h-0 flex flex-col"
        >
        <div
          id="message-requests-screen"
          data-testid="message-requests-screen"
          className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white dark:bg-black text-black dark:text-white"
        >
          {/* Header: Top-left Back control, Centered bold title, Top-right blue Edit */}
          <header className="px-4 pt-safe h-[52px] shrink-0 relative flex items-center justify-between bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl border-b-[0.5px] border-black/[0.08] dark:border-white/[0.1]">
            <BackButton
              id="message-requests-back-btn"
              dataTestId="message-requests-back-btn"
              className="relative z-10"
              onClick={() => {
                if (isSpamOpen) {
                  setIsSpamOpen(false);
                  setIsEditRequestsMode(false);
                  setSelectedRequestIds([]);
                } else {
                  handleSwitchInboxTab('primary');
                }
              }}
            />

            <h1
              data-testid="message-requests-title"
              className="absolute left-1/2 -translate-x-1/2 pointer-events-none text-[17px] font-bold tracking-[-0.01em] text-black dark:text-white whitespace-nowrap"
            >
              {isSpamOpen ? t('spam', 'Spam') : t('message_requests', 'Message requests')}
            </h1>

            <button
              id="message-requests-edit-btn"
              data-testid="message-requests-edit-btn"
              type="button"
              onClick={() => {
                setIsEditRequestsMode((prev) => {
                  const next = !prev;
                  if (!next) setSelectedRequestIds([]);
                  return next;
                });
              }}
              className="relative z-10 min-w-[44px] min-h-[44px] px-3 inline-flex items-center justify-center text-[16px] font-medium text-[#0A84FF] hover:opacity-75 transition-opacity cursor-pointer whitespace-nowrap"
            >
              {isEditRequestsMode ? t('done', 'Done') : t('edit', 'Edit')}
            </button>
          </header>

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch]">
            {isSpamOpen ? (
              <div data-testid="message-requests-spam-view">
                <div className="px-6 py-3 text-center border-b border-black/[0.08] dark:border-white/[0.1]">
                  <p className="text-[13px] leading-[1.4] text-[#636366] dark:text-[#98989D] max-w-[330px] mx-auto">
                    {t(
                      'spam_info_desc',
                      'Messages filtered as spam appear here. Opening a chat will not notify the sender.'
                    )}
                  </p>
                </div>

                {spamConversations.length === 0 ? (
                  <div className="py-16 px-6 text-center">
                    <div className="w-16 h-16 rounded-full bg-[#767680]/[0.10] dark:bg-[#767680]/[0.20] flex items-center justify-center mx-auto mb-3">
                      <AppIcon icon={OctagonAlert} size="hero" className="text-[#636366] dark:text-[#98989D]" />
                    </div>
                    <p className="text-[16px] font-semibold text-black dark:text-white">
                      {t('no_spam_messages', 'No spam messages')}
                    </p>
                    <p className="text-[13px] text-[#636366] dark:text-[#98989D] mt-1">
                      {t('no_spam_desc', 'Messages marked as spam will appear here')}
                    </p>
                  </div>
                ) : (
                  <div className="py-1">
                    {spamConversations.map((conv) => {
                      const rp = conv.participants[0];
                      const rName = rp?.name || conv.title || 'Creator';
                      const rHandle = rp?.username || rName;
                      const isSelected = selectedRequestIds.includes(conv.id);
                      const hasUnread =
                        conv.unreadCount > 0 ||
                        Boolean(
                          conv.lastMessage &&
                            conv.lastMessage.senderId !== currentUser.id &&
                            conv.lastMessage.status !== 'read'
                        );
                      const isLastMsgMine = conv.lastMessage?.senderId === currentUser.id;
                      const timeStr = conv.lastMessage?.timestamp
                        ? formatLocalizedCompactTime(
                            conv.lastMessage.timestamp,
                            language,
                            t('just_now', 'Just now')
                          )
                        : '';

                      return (
                        <div
                          key={conv.id}
                          data-testid={`spam-request-row-${conv.id}`}
                          onClick={() => {
                            if (isEditRequestsMode) {
                              setSelectedRequestIds((prev) =>
                                prev.includes(conv.id)
                                  ? prev.filter((id) => id !== conv.id)
                                  : [...prev, conv.id]
                              );
                            } else {
                              onSelectConversation(conv.id);
                            }
                          }}
                          className="px-4 py-3 flex items-center gap-3.5 cursor-pointer hover:bg-black/[0.025] dark:hover:bg-white/[0.04] active:bg-black/[0.05] transition-colors"
                        >
                          {isEditRequestsMode && (
                            <span
                              aria-hidden="true"
                              className={`w-[22px] h-[22px] rounded-full border-2 shrink-0 flex items-center justify-center transition-colors ${
                                isSelected
                                  ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                                  : 'border-[#C7C7CC] dark:border-[#636366]'
                              }`}
                            >
                              {isSelected && <AppIcon icon={Check} size="xs" weight="emphasis" />}
                            </span>
                          )}

                          <Avatar
                            src={rp?.avatar}
                            name={rName}
                            size="md"
                            className="w-[52px] h-[52px] shrink-0"
                          />

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="text-[15px] font-bold text-black dark:text-white truncate leading-snug">
                                {rHandle}
                              </span>
                              {rp?.isVerified && (
                                <VerifiedBadge size={13} className="shrink-0" />
                              )}
                            </div>
                            <div
                              className={`flex items-center gap-1 mt-0.5 text-[14px] leading-snug min-w-0 ${
                                hasUnread
                                  ? 'text-black dark:text-white font-medium'
                                  : 'text-[#636366] dark:text-[#98989D]'
                              }`}
                            >
                              {isLastMsgMine && conv.lastMessage ? (
                                <span className="truncate min-w-0">
                                  {renderOutgoingInboxPreview(conv.lastMessage)}
                                </span>
                              ) : (
                                <>
                                  <span className="truncate min-w-0">
                                    {conv.lastMessage?.text ? (
                                      <EmojiText text={conv.lastMessage.text} emojiSize={14} />
                                    ) : conv.lastMessage &&
                                      (conv.lastMessage.isForwarded ||
                                        conv.lastMessage.forwardedFrom ||
                                        conv.lastMessage.mediaUrl ||
                                        conv.lastMessage.mediaType) ? (
                                      getMessageAttachmentLabel(conv.lastMessage, false)
                                    ) : (
                                      t('sent_a_message', 'Sent a message')
                                    )}
                                  </span>
                                  {timeStr && (
                                    <span className="shrink-0 whitespace-nowrap text-[#636366] dark:text-[#98989D] font-normal tabular-nums">
                                      · {timeStr}
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          {hasUnread && !isEditRequestsMode && (
                            <span
                              aria-label={t('unread_spam_request', 'Unread spam request')}
                              className="w-[8px] h-[8px] rounded-full bg-[#0A84FF] dark:bg-[#0A84FF] shrink-0"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div>
                {/* Information Section + Subtle Horizontal Divider */}
                <div className="px-7 pt-2 pb-4 text-center border-b border-black/[0.08] dark:border-white/[0.1]">
                  <p className="text-[13px] leading-[1.4] text-[#636366] dark:text-[#98989D] max-w-[330px] mx-auto">
                    {t(
                      'message_requests_info_copy',
                      "Open a chat to get more info about who's messaging you. They won't know that you've seen it until you accept."
                    )}
                  </p>
                  <button
                    id="decide-who-can-message-btn"
                    data-testid="decide-who-can-message-btn"
                    type="button"
                    onClick={() => setIsMessageControlsSheetOpen(true)}
                    className="mt-2 text-[13.5px] font-semibold text-[#0A84FF] dark:text-[#0A84FF] hover:opacity-75 transition-opacity cursor-pointer inline-block py-1 px-2"
                  >
                    {t('decide_who_can_message_you', 'Decide who can message you')}
                  </button>
                </div>

                {/* Incoming Request List */}
                {requestConversations.length === 0 ? (
                  <div className="py-10 px-6 text-center">
                    <p className="text-[15px] font-semibold text-black dark:text-white">
                      {t('no_message_requests', 'No message requests')}
                    </p>
                    <p className="text-[13px] text-[#636366] dark:text-[#98989D] mt-1">
                      {t(
                        'no_requests_desc',
                        "Messages from people you don't subscribe to will appear here"
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="pt-1">
                    {requestConversations.map((reqConv) => {
                      const rp = reqConv.participants[0];
                      const rName = rp?.name || reqConv.title || 'Creator';
                      const rHandle = rp?.username || rName;
                      const isSelected = selectedRequestIds.includes(reqConv.id);
                      const hasUnread =
                        reqConv.unreadCount > 0 ||
                        Boolean(
                          reqConv.lastMessage &&
                            reqConv.lastMessage.senderId !== currentUser.id &&
                            reqConv.lastMessage.status !== 'read'
                        );
                      const isLastMsgMine = reqConv.lastMessage?.senderId === currentUser.id;
                      const timeStr = reqConv.lastMessage?.timestamp
                        ? formatLocalizedCompactTime(
                            reqConv.lastMessage.timestamp,
                            language,
                            t('just_now', 'Just now')
                          )
                        : '';

                      return (
                        <div
                          key={reqConv.id}
                          data-testid={`message-request-row-${reqConv.id}`}
                          onClick={() => {
                            if (isEditRequestsMode) {
                              setSelectedRequestIds((prev) =>
                                prev.includes(reqConv.id)
                                  ? prev.filter((id) => id !== reqConv.id)
                                  : [...prev, reqConv.id]
                              );
                            } else {
                              onSelectConversation(reqConv.id);
                            }
                          }}
                          className="px-4 py-3 flex items-center gap-3.5 cursor-pointer hover:bg-black/[0.025] dark:hover:bg-white/[0.04] active:bg-black/[0.05] transition-colors"
                        >
                          {isEditRequestsMode && (
                            <span
                              aria-hidden="true"
                              className={`w-[22px] h-[22px] rounded-full border-2 shrink-0 flex items-center justify-center transition-colors ${
                                isSelected
                                  ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                                  : 'border-[#C7C7CC] dark:border-[#636366]'
                              }`}
                            >
                              {isSelected && <AppIcon icon={Check} size="xs" weight="emphasis" />}
                            </span>
                          )}

                          <Avatar
                            src={rp?.avatar}
                            name={rName}
                            size="md"
                            className="w-[52px] h-[52px] shrink-0"
                          />

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="text-[15px] font-bold text-black dark:text-white truncate leading-snug">
                                {rHandle}
                              </span>
                              {rp?.isVerified && (
                                <VerifiedBadge size={13} className="shrink-0" />
                              )}
                            </div>

                            <div
                              className={`flex items-center gap-1 mt-0.5 text-[14px] leading-snug min-w-0 ${
                                hasUnread
                                  ? 'text-black dark:text-white font-medium'
                                  : 'text-[#636366] dark:text-[#98989D]'
                              }`}
                            >
                              {isLastMsgMine && reqConv.lastMessage ? (
                                <span className="truncate min-w-0">
                                  {renderOutgoingInboxPreview(reqConv.lastMessage)}
                                </span>
                              ) : (
                                <>
                                  <span className="truncate min-w-0">
                                    {reqConv.lastMessage?.text ? (
                                      <EmojiText text={reqConv.lastMessage.text} emojiSize={14} />
                                    ) : reqConv.lastMessage &&
                                      (reqConv.lastMessage.isForwarded ||
                                        reqConv.lastMessage.forwardedFrom ||
                                        reqConv.lastMessage.mediaUrl ||
                                        reqConv.lastMessage.mediaType) ? (
                                      getMessageAttachmentLabel(reqConv.lastMessage, false)
                                    ) : (
                                      t('sent_a_message', 'Sent a message')
                                    )}
                                  </span>
                                  {timeStr && (
                                    <span className="shrink-0 whitespace-nowrap text-[#636366] dark:text-[#98989D] font-normal tabular-nums">
                                      · {timeStr}
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          {hasUnread && !isEditRequestsMode && (
                            <span
                              aria-label={t('unread_message_request', 'Unread message request')}
                              className="w-[8px] h-[8px] rounded-full bg-[#0A84FF] dark:bg-[#0A84FF] shrink-0"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Spam Section (BELOW incoming requests) */}
                <button
                  id="message-requests-spam-row"
                  data-testid="message-requests-spam-row"
                  type="button"
                  onClick={() => {
                    setIsEditRequestsMode(false);
                    setSelectedRequestIds([]);
                    setIsSpamOpen(true);
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3.5 hover:bg-black/[0.025] dark:hover:bg-white/[0.04] active:bg-black/[0.05] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-[52px] h-[52px] rounded-full bg-[#EFEFF4] dark:bg-[#1C1C1E] flex items-center justify-center shrink-0">
                      <AppIcon icon={OctagonAlert} size="lg" className="text-black dark:text-white" />
                    </div>
                    <span className="text-[15px] font-semibold text-black dark:text-white">
                      {t('spam', 'Spam')}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {spamConversations.length > 0 && (
                      <span className="text-[14px] text-[#636366] dark:text-[#98989D] tabular-nums">
                        {spamConversations.length}
                      </span>
                    )}
                    <AppIcon icon={ChevronRight} size="md" rtlFlip className="text-[#C7C7CC] dark:text-[#636366]" />
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Bottom Delete All / Edit Selection Bar */}
          <div className="shrink-0 px-4 pt-2 pb-3 bg-white dark:bg-black">
            {isEditRequestsMode && selectedRequestIds.length > 0 ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  id="message-requests-bulk-secondary-btn"
                  type="button"
                  onClick={() => {
                    const action = isSpamOpen ? 'restore' : 'spam';
                    selectedRequestIds.forEach((id) => onRequestAction?.(id, action));
                    setSelectedRequestIds([]);
                    setIsEditRequestsMode(false);
                  }}
                  className="h-[46px] rounded-full bg-[#EFEFF4] dark:bg-[#1C1C1E] text-black dark:text-white text-[15px] font-semibold flex items-center justify-center cursor-pointer active:scale-[0.98] transition-[transform,opacity]"
                >
                  {isSpamOpen
                    ? `${t('restore', 'Restore')} (${selectedRequestIds.length})`
                    : `${t('spam', 'Spam')} (${selectedRequestIds.length})`}
                </button>
                <button
                  id="message-requests-bulk-delete-btn"
                  type="button"
                  onClick={() =>
                    setDeleteRequestsConfirm({
                      scope: isSpamOpen ? 'spam' : 'requests',
                      ids: selectedRequestIds,
                    })
                  }
                  className="h-[46px] rounded-full bg-[#EFEFF4] dark:bg-[#1C1C1E] text-[#FF3B30] text-[15px] font-semibold flex items-center justify-center cursor-pointer active:scale-[0.98] transition-[transform,opacity]"
                >
                  {`${t('delete', 'Delete')} (${selectedRequestIds.length})`}
                </button>
              </div>
            ) : (
              <button
                id="message-requests-delete-all-btn"
                data-testid="message-requests-delete-all-btn"
                type="button"
                disabled={
                  (isSpamOpen ? spamConversations.length : requestConversations.length) === 0
                }
                onClick={() =>
                  setDeleteRequestsConfirm({
                    scope: isSpamOpen ? 'spam' : 'requests',
                  })
                }
                className="w-full h-[46px] rounded-full bg-[#EFEFF4] dark:bg-[#1C1C1E] text-[#FF3B30] text-[15px] font-semibold flex items-center justify-center cursor-pointer hover:opacity-90 active:scale-[0.98] transition-[transform,opacity] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {t('delete_all', 'Delete All')}
              </button>
            )}
          </div>
        </div>
        </EdgeSwipeBack>
      )}

      {/* ==================== VIEW 1B: MAIN INBOX CONVERSATION LIST ==================== */}
      {!activeConversation && inboxTab !== 'requests' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Header: Official Left Logo + Right Compose Action */}
          <header
            id="messages-top-bar"
            className={`sticky top-0 z-30 pt-safe shrink-0 transition-colors duration-200 ${
              isInboxScrolled
                ? 'bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl border-b-[0.5px] border-black/[0.12] dark:border-white/[0.14]'
                : 'bg-white/80 dark:bg-black/80 backdrop-blur-xl border-b-[0.5px] border-transparent'
            }`}
          >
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

              <div className="flex items-center justify-end gap-1 shrink-0 -me-2.5">
                <button
                  id="messages-compose-btn"
                  type="button"
                  onClick={() => {
                    setIsComposeOpen(true);
                  }}
                  aria-label={t('new_message', 'New Message')}
                  title={t('new_message', 'New Message')}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-black dark:text-white transition-opacity hover:opacity-70 ios-press cursor-pointer"
                >
                  <AppIcon icon={SquarePen} size="xl" />
                </button>
              </div>
            </div>
          </header>

          {/* Search Bar */}
          <div className="px-4 pb-2 shrink-0">
            <SearchBar
              value={listSearchQuery}
              onChange={setListSearchQuery}
              placeholder={t('search_messages', 'Search messages or creators')}
            />
          </div>

          {/* Grouped Active Stories Bar */}
          {!listSearchQuery && inboxTab === 'primary' && (
            <StoriesBar
              currentUser={currentUser}
              stories={stories}
              onOpenAuthorStory={(authorId, group) => {
                if (onOpenAuthorStory) {
                  onOpenAuthorStory(authorId, group);
                } else if (onOpenStory && group.stories[0]) {
                  const idx = stories.findIndex((s) => s.id === group.stories[0].id);
                  if (idx >= 0) onOpenStory(idx);
                }
              }}
              onOpenCreateStory={() => onOpenCreateStory?.()}
              className="shrink-0"
            />
          )}

          {/* Clean iOS Pill Controls: Filters | Primary | Requests | General */}
          <div className="px-4 pt-1 pb-2 shrink-0 relative border-b-[0.5px] border-black/[0.06] dark:border-white/[0.08]">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {/* 1. Filters */}
              <button
                id="messages-filters-btn"
                data-testid="messages-filters-btn"
                type="button"
                aria-haspopup="menu"
                aria-expanded={isFilterMenuOpen}
                onClick={() => setIsFilterMenuOpen((prev) => !prev)}
                className={`min-h-[34px] px-3 rounded-full text-[13.5px] transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ios-press ${
                  isFilterMenuOpen || inboxFilter !== 'all'
                    ? 'bg-[#0A84FF]/14 text-[#0A84FF] font-semibold'
                    : 'bg-[#767680]/[0.12] dark:bg-[#767680]/[0.24] font-medium text-black dark:text-white'
                }`}
              >
                <AppIcon icon={SlidersHorizontal} size={14} />
                <span>{t('filters', 'Filters')}</span>
                {inboxFilter !== 'all' && (
                  <span
                    aria-label={t('filter_active', 'Filter active')}
                    className="w-1.5 h-1.5 rounded-full bg-[#0A84FF] shrink-0"
                  />
                )}
              </button>

              <div
                role="tablist"
                aria-label={t('inbox_sections', 'Inbox sections')}
                className="flex items-center gap-2 shrink-0"
              >
                {/* 2. Primary */}
                <button
                  id="messages-primary-tab-btn"
                  type="button"
                  role="tab"
                  aria-selected={inboxTab === 'primary'}
                  onClick={() => handleSwitchInboxTab('primary')}
                  className={`min-h-[34px] px-3.5 rounded-full text-[13.5px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ios-press ${
                    inboxTab === 'primary'
                      ? 'bg-[#0A84FF] text-white font-semibold'
                      : 'bg-[#767680]/[0.12] dark:bg-[#767680]/[0.24] font-medium text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white'
                  }`}
                >
                  <span>{t('primary', 'Primary')}</span>
                </button>

                {/* 3. Requests */}
                <button
                  id="messages-requests-header-btn"
                  type="button"
                  role="tab"
                  aria-selected={false}
                  onClick={() => handleSwitchInboxTab('requests')}
                  className="min-h-[34px] px-3.5 rounded-full text-[13.5px] transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 bg-[#767680]/[0.12] dark:bg-[#767680]/[0.24] font-medium text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white ios-press"
                >
                  <span>{t('requests', 'Requests')}</span>
                  {totalRequestCount > 0 && (
                    <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-[#0A84FF] text-white text-[11px] font-semibold inline-flex items-center justify-center tabular-nums leading-none">
                      {totalRequestCount}
                    </span>
                  )}
                </button>

                {/* 4. General */}
                <button
                  id="messages-general-tab-btn"
                  type="button"
                  role="tab"
                  aria-selected={inboxTab === 'general'}
                  onClick={() => handleSwitchInboxTab('general')}
                  className={`min-h-[34px] px-3.5 rounded-full text-[13.5px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ios-press ${
                    inboxTab === 'general'
                      ? 'bg-[#0A84FF] text-white font-semibold'
                      : 'bg-[#767680]/[0.12] dark:bg-[#767680]/[0.24] font-medium text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white'
                  }`}
                >
                  <span>{t('general', 'General')}</span>
                </button>
              </div>
            </div>

            {/* Compact Instagram-Inspired Filters Menu */}
            <AnimatePresence>
              {isFilterMenuOpen && (
                <>
                  <div
                    data-testid="messages-filter-backdrop"
                    onClick={() => setIsFilterMenuOpen(false)}
                    className="fixed inset-0 z-30"
                  />
                  <motion.div
                    role="menu"
                    aria-label={t('filters', 'Filters')}
                    data-testid="messages-filter-menu"
                    initial={{ opacity: 0, scale: 0.95, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: -4 }}
                    transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute start-4 top-full mt-1 z-40 w-[220px] rounded-[20px] bg-white/95 dark:bg-[#262628]/95 backdrop-blur-xl shadow-[0_12px_36px_rgba(0,0,0,0.16)] py-1.5 text-black dark:text-white origin-top-start"
                  >
                    {[
                      {
                        id: 'all' as const,
                        label: t('filter_all_messages', 'All messages'),
                        icon: <AppIcon icon={Inbox} size="xl" className="text-[#636366] dark:text-[#98989D]" />,
                      },
                      {
                        id: 'unread' as const,
                        label: t('filter_unread', 'Unread'),
                        icon: <AppIcon icon={MessageCircle} size="xl" className="text-[#636366] dark:text-[#98989D]" />,
                      },
                      {
                        id: 'unanswered' as const,
                        label: t('filter_unanswered', 'Unanswered'),
                        icon: <AppIcon icon={Reply} size="xl" className="text-[#636366] dark:text-[#98989D]" />,
                      },
                      {
                        id: 'verified' as const,
                        label: t('filter_verified', 'Verified accounts'),
                        icon: <AppIcon icon={BadgeCheck} size="xl" className="text-[#0A84FF]" />,
                      },
                      {
                        id: 'groups' as const,
                        label: t('filter_groups', 'Groups'),
                        icon: <AppIcon icon={Users} size="xl" className="text-[#636366] dark:text-[#98989D]" />,
                      },
                    ].map((opt) => {
                      const isSelected = inboxFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          onClick={() => {
                            setInboxFilter((prev) =>
                              opt.id !== 'all' && prev === opt.id ? 'all' : opt.id
                            );
                            setIsFilterMenuOpen(false);
                          }}
                          className="w-full px-3.5 py-[9px] flex items-center justify-between gap-2.5 text-[14.5px] leading-tight text-start cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] dark:active:bg-white/[0.09] transition-colors"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span className="shrink-0 inline-flex">
                              {opt.icon}
                            </span>
                            <span className={`truncate ${isSelected ? 'font-semibold' : 'font-normal'}`}>
                              {opt.label}
                            </span>
                          </span>
                          {isSelected && (
                            <AppIcon icon={Check} size="sm" weight="emphasis" className="text-[#0A84FF]" />
                          )}
                        </button>
                      );
                    })}
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          {/* Scrollable Body */}
          <div
            ref={inboxListScrollRef}
            onScroll={(e) => {
              const st = e.currentTarget.scrollTop;
              setIsInboxScrolled(st > 10);
              if (isTabActive && !activeConversationId) {
                savedInboxScrollTopRef.current = st;
              }
            }}
            className="flex-1 overflow-y-auto pb-28"
          >
            {displayedConversations.length === 0 ? (
              <div className="pt-10">
                <EmptyState
                  icon={<AppIcon icon={MessageCircle} size="hero" />}
                  title={
                    listSearchQuery
                      ? t('no_conversations_found', 'No Conversations Found')
                      : inboxFilter !== 'all'
                      ? t('no_matching_conversations', 'No Matching Conversations')
                      : inboxTab === 'general'
                      ? t('no_general_messages', 'No General Messages')
                      : t('no_messages_yet', 'No Messages Yet')
                  }
                  description={
                    listSearchQuery
                      ? `"${listSearchQuery}"`
                      : inboxFilter !== 'all'
                      ? t('clear_filter_desc', 'No conversations match the selected filter')
                      : inboxTab === 'general'
                      ? t('general_inbox_desc', 'Other conversations or muted threads appear here')
                      : t('start_conversation_desc', 'Start a conversation with a creator or friend')
                  }
                  actionLabel={
                    listSearchQuery
                      ? t('clear_search', 'Clear Search')
                      : inboxFilter !== 'all'
                      ? t('clear_filter', 'Clear Filter')
                      : t('new_message', 'New Message')
                  }
                  onAction={() => {
                    if (listSearchQuery) setListSearchQuery('');
                    else if (inboxFilter !== 'all') setInboxFilter('all');
                    else setIsComposeOpen(true);
                  }}
                />
              </div>
            ) : (
              <div>
                {displayedConversations.map((conv) => {
                  const p = conv.participants[0];
                  const title = nicknames[conv.id] || (conv.type === 'group' ? conv.title : p?.name || 'Creator');
                  const avatar = p?.avatar;
                  const isPartnerBlocked = Boolean(
                    (p?.id && (currentUser.blockedUserIds || []).includes(p.id)) || blockedConvs[conv.id]
                  );
                  const isOnline = Boolean(p?.isOnline && !isPartnerBlocked);
                  const isPinned = pinnedConvs[conv.id] ?? Boolean(conv.isPinned);
                  const isMuted = mutedConvs[conv.id];
                  const isLastMsgMine = conv.lastMessage?.senderId === currentUser.id;
                  const statusTime = conv.lastMessage?.timestamp
                    ? formatLocalizedCompactTime(
                        conv.lastMessage.timestamp,
                        language,
                        t('just_now', 'Just now')
                      )
                    : '';
                  const hasUnread = conv.unreadCount > 0;
                  const isPartnerTyping =
                    !isPartnerBlocked && conv.isTyping && conv.typingUserId !== currentUser.id;

                  return (
                    <div
                      key={conv.id}
                      className="px-4 py-2.5 flex items-center gap-3.5 hover:bg-[#F2F2F7]/50 dark:hover:bg-[#1C1C1E]/50 active:bg-[#F2F2F7] dark:active:bg-[#1C1C1E] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (conv.type === 'group') {
                            onSelectConversation(conv.id);
                          } else if (p) {
                            handleOpenUserProfile(p);
                          }
                        }}
                        aria-label={title}
                        className="shrink-0 ios-press cursor-pointer"
                      >
                        <Avatar src={avatar} name={title} size="md" className="w-[52px] h-[52px]" isOnline={isOnline} />
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectConversation(conv.id)}
                            className="flex items-center gap-1.5 min-w-0 text-start cursor-pointer"
                          >
                            <span
                              className={`text-[15px] leading-snug truncate ${
                                hasUnread ? 'font-bold text-black dark:text-white' : 'font-semibold text-black dark:text-white'
                              }`}
                            >
                              {title}
                            </span>
                            {conv.type !== 'group' && p?.isVerified && (
                              <VerifiedBadge size={14} className="shrink-0" />
                            )}
                          </button>

                          {(isPinned || isMuted) && (
                            <div className="flex items-center gap-1 shrink-0">
                              {isPinned && (
                                <AppIcon
                                  icon={Pin}
                                  size={12}
                                  label={t('pinned_label', 'Pinned')}
                                  className="text-[#636366] dark:text-[#98989D] rotate-45"
                                />
                              )}
                              {isMuted && (
                                <AppIcon
                                  icon={BellOff}
                                  size={12}
                                  label={t('muted', 'Muted')}
                                  className="text-[#636366] dark:text-[#98989D]"
                                />
                              )}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onSelectConversation(conv.id)}
                          className="w-full text-start flex items-center justify-between gap-2.5 mt-0.5 cursor-pointer"
                        >
                          <div
                            className={`flex items-center gap-1 min-w-0 flex-1 text-[14px] leading-snug ${
                              isPartnerTyping
                                ? 'text-[#0A84FF] font-medium'
                                : hasUnread
                                ? 'text-black dark:text-white font-semibold'
                                : 'text-[#636366] dark:text-[#98989D]'
                            }`}
                          >
                            {isPartnerTyping ? (
                              <span className="truncate min-w-0">{t('typing', 'Typing...')}</span>
                            ) : isLastMsgMine && conv.lastMessage ? (
                              <span className="truncate min-w-0">
                                {renderOutgoingInboxPreview(conv.lastMessage)}
                              </span>
                            ) : (
                              <>
                                <span className="truncate min-w-0">
                                  {conv.lastMessage?.text ? (
                                    <EmojiText text={conv.lastMessage.text} emojiSize={14} />
                                  ) : conv.lastMessage &&
                                    (conv.lastMessage.isForwarded ||
                                      conv.lastMessage.forwardedFrom ||
                                      conv.lastMessage.mediaUrl ||
                                      conv.lastMessage.mediaType) ? (
                                    getMessageAttachmentLabel(conv.lastMessage, false)
                                  ) : (
                                    t('start_conversation_prompt', 'Send a message to start the conversation')
                                  )}
                                </span>
                                {conv.lastMessage && statusTime && (
                                  <span className="shrink-0 whitespace-nowrap text-[#636366] dark:text-[#98989D] font-normal tabular-nums">
                                    · {statusTime}
                                  </span>
                                )}
                              </>
                            )}
                          </div>

                          {hasUnread && (
                            <span
                              aria-label={t('unread_messages_count', '{count} unread', {
                                count: conv.unreadCount,
                              })}
                              className="w-2.5 h-2.5 rounded-full bg-[#0A84FF] shrink-0"
                            />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== VIEW 2: ACTIVE CHAT CONVERSATION ==================== */}
      {activeConversation && (
        <div className="flex-1 min-h-0 flex flex-col h-full overflow-hidden bg-white dark:bg-black">
          {isDetailsOpen ? (
            /* -------------------- CONVERSATION DETAILS SUBSCREEN -------------------- */
            <EdgeSwipeBack
              onBack={() => setIsDetailsOpen(false)}
              className="flex-1 min-h-0 flex flex-col"
            >
            <div className="flex-1 min-h-0 flex flex-col overflow-y-auto bg-white dark:bg-[#000000] pb-10">
              <header className="sticky top-0 z-20 pt-[env(safe-area-inset-top)] bg-white dark:bg-[#000000] border-0">
                <div className="max-w-2xl mx-auto flex items-center px-3 min-h-[52px]">
                  <BackButton
                    id="tiktok-details-back-btn"
                    onClick={() => setIsDetailsOpen(false)}
                  />
                </div>
              </header>

              {/* Compact Contact Summary */}
              <div className="px-4 pt-3 pb-5 flex flex-col items-center text-center">
                <button
                  type="button"
                  onClick={() => !isGroup && handleOpenUserProfile(partner)}
                  className={isGroup ? 'cursor-default' : 'ios-press cursor-pointer'}
                >
                  <Avatar
                    src={partner?.avatar}
                    name={displayName}
                    size="lg"
                    isOnline={!isGroup && partner?.isOnline}
                    className="!w-20 !h-20 text-[24px] rounded-full [&>div]:border-0"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => !isGroup && handleOpenUserProfile(partner)}
                  className={`mt-3 text-center ${isGroup ? 'cursor-default' : 'cursor-pointer ios-press'}`}
                >
                  <div className="flex items-center justify-center gap-1.5">
                    <h2 className="text-[17px] font-bold tracking-tight">{displayName}</h2>
                    {!isGroup && partner?.isVerified && <VerifiedBadge size={15} />}
                  </div>
                </button>

                {/* Primary Profile Actions */}
                {!isGroup && (
                  <div className="flex items-center justify-center gap-8 mt-4">
                    <button
                      id="tiktok-action-create-group"
                      type="button"
                      onClick={() => {
                        setSelectedGroupUsers([partner?.id || '']);
                        setNewGroupName('');
                        setIsGroupCreateOpen(true);
                      }}
                      className="flex flex-col items-center gap-1.5 cursor-pointer ios-press"
                    >
                      <span className="w-11 h-11 rounded-full bg-[#F2F2F7] dark:bg-[#1C1C1E] border-0 flex items-center justify-center">
                        <AppIcon icon={Users} size="md" className="w-5 h-5 text-black dark:text-white" />
                      </span>
                      <span className="text-[12px] font-medium text-[#636366] dark:text-[#98989D]">{t('create_group', 'Create Group')}</span>
                    </button>

                    <button
                      id="tiktok-action-view-profile"
                      type="button"
                      onClick={() => handleOpenUserProfile(partner)}
                      className="flex flex-col items-center gap-1.5 cursor-pointer ios-press"
                    >
                      <span className="w-11 h-11 rounded-full bg-[#F2F2F7] dark:bg-[#1C1C1E] border-0 flex items-center justify-center">
                        <AppIcon icon={UserIcon} size="md" className="w-5 h-5 text-black dark:text-white" />
                      </span>
                      <span className="text-[12px] font-medium text-[#636366] dark:text-[#98989D]">{t('nav_profile', 'Profile')}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Borderless monochrome list matching TikTok reference */}
              <div className="w-full max-w-2xl mx-auto">
                <div className="bg-white dark:bg-[#000000]">
                  {isGroup &&
                    activeConversation.participants.length > 0 &&
                    activeConversation.participants.map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => {
                          setIsDetailsOpen(false);
                          handleOpenUserProfile(member);
                        }}
                        className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-opacity active:opacity-70 cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <Avatar src={member.avatar} name={member.name} size="sm" />
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{member.name}</span>
                            {member.isVerified && <VerifiedBadge size={14} />}
                          </div>
                        </div>
                        <ChatDetailsChevron />
                      </button>
                    ))}

                  {(!activeConversation.isRequest || activeConversation.requestStatus === 'accepted') &&
                    !isCurrentBlocked &&
                    activeCompanionModel && (
                        <>
                          <button
                            type="button"
                            data-testid="details-companion-row"
                            onClick={() => setStreakDetailConv(activeConversation)}
                            className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-opacity active:opacity-70 cursor-pointer"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div
                                className="w-6 h-6 flex items-center justify-center shrink-0"
                                aria-hidden="true"
                              >
                                <StreakPetSpriteSvg
                                  size={22}
                                  streakDays={activeCompanionModel.streakDays}
                                  status={activeCompanionModel.status}
                                  stage={activeCompanionModel.stage}
                                  species={activeCompanionModel.species}
                                  accessory={activeCompanionModel.equippedClothing}
                                  isFrozen={activeCompanionModel.isFrozen}
                                  compact
                                />
                              </div>
                              <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">
                                {activeCompanionModel.name}
                              </span>
                            </div>
                            <ChatDetailsChevron />
                          </button>

                          <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3.5 min-w-0">
                              <ChatDetailsIcon icon={Eye} />
                              <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">
                                {t('show_companion_in_chat', 'Show companion in chat')}
                              </span>
                            </div>
                            <Toggle
                              checked={!minimizedCompanionByConv[activeConvId]}
                              onChange={(checked) =>
                                setMinimizedCompanionByConv((prev) => ({
                                  ...prev,
                                  [activeConvId]: !checked,
                                }))
                              }
                              ariaLabel={t('show_companion_in_chat', 'Show companion in chat')}
                            />
                          </div>
                        </>
                    )}

                  <button
                    type="button"
                    onClick={() => setIsThemeSheetOpen(true)}
                    className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-opacity active:opacity-70 cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ChatDetailsIcon icon={Palette} />
                      <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('chat_theme', 'Chat Theme')}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[15px] text-[#636366] dark:text-[#98989D] truncate max-w-[110px]">
                        {currentThemeName}
                      </span>
                      <ChatDetailsChevron />
                    </div>
                  </button>

                  <button
                    id="tiktok-opt-chat-bubble"
                    type="button"
                    onClick={() => setIsBubbleStyleModalOpen(true)}
                    className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-opacity active:opacity-70 cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ChatDetailsIcon icon={Sparkles} />
                      <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('bubble_style', 'Bubble Style')}</span>
                    </div>
                    <ChatDetailsChevron />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTempNickname(customNickname || '');
                      setIsNicknameSheetOpen(true);
                    }}
                    className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-opacity active:opacity-70 cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ChatDetailsIcon icon={PenLine} />
                      <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('nickname', 'Nickname')}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {customNickname && (
                        <span className="text-[15px] text-[#636366] dark:text-[#98989D] truncate max-w-[120px]">
                          {customNickname}
                        </span>
                      )}
                      <ChatDetailsChevron />
                    </div>
                  </button>

                  <button
                    id="chat-details-search-btn"
                    type="button"
                    onClick={() => {
                      setIsDetailsOpen(false);
                      setIsInChatSearchOpen(true);
                      setTimeout(() => inChatSearchInputRef.current?.focus(), 60);
                    }}
                    className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-opacity active:opacity-70 cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ChatDetailsIcon icon={Search} />
                      <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">
                        {t('search_in_conversation', 'Search in Conversation')}
                      </span>
                    </div>
                    <ChatDetailsChevron />
                  </button>

                  <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ChatDetailsIcon icon={BellOff} />
                      <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('mute_messages', 'Mute Messages')}</span>
                    </div>
                    <Toggle
                      checked={isCurrentMuted}
                      onChange={(next) => {
                        setMutedConvs((prev) => ({ ...prev, [activeConvId]: next }));
                        showToast(next ? t('muted', 'Muted') : t('mute_messages', 'Mute Messages'), {
                          type: 'info',
                          durationMs: 1800,
                        });
                      }}
                      ariaLabel={t('mute_messages', 'Mute Messages')}
                    />
                  </div>

                  <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ChatDetailsIcon icon={ArrowUpToLine} />
                      <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('pin_to_top', 'Pin to Top')}</span>
                    </div>
                    <Toggle
                      checked={isCurrentPinned}
                      onChange={(next) => {
                        setPinnedConvs((prev) => ({ ...prev, [activeConvId]: next }));
                        showToast(t('pin_to_top', 'Pin to Top'), {
                          type: 'info',
                          durationMs: 1800,
                        });
                      }}
                      ariaLabel={t('pin_to_top', 'Pin to Top')}
                    />
                  </div>

                  {(!activeConversation.isRequest || activeConversation.requestStatus === 'accepted') && (
                    <button
                      type="button"
                      onClick={() => {
                        const currentCat =
                          convCategories[activeConvId] ||
                          activeConversation.inboxCategory ||
                          (isCurrentMuted ? 'general' : 'primary');
                        const nextCat: 'primary' | 'general' =
                          currentCat === 'general' ? 'primary' : 'general';
                        setConvCategories((prev) => ({ ...prev, [activeConvId]: nextCat }));
                        showToast(
                          nextCat === 'general'
                            ? t('moved_to_general', 'Moved to General')
                            : t('moved_to_primary', 'Moved to Primary'),
                          { type: 'info', durationMs: 1800 }
                        );
                      }}
                      className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-opacity active:opacity-70 cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <ChatDetailsIcon icon={FolderInput} />
                        <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">
                          {(convCategories[activeConvId] ||
                            activeConversation.inboxCategory ||
                            (isCurrentMuted ? 'general' : 'primary')) === 'general'
                            ? t('move_to_primary', 'Move to Primary')
                            : t('move_to_general', 'Move to General')}
                        </span>
                      </div>
                      <ChatDetailsChevron />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsChatControlsOpen(true)}
                    className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-opacity active:opacity-70 cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ChatDetailsIcon icon={Clock} />
                      <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('disappearing_messages', 'Disappearing Messages')}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[15px] text-[#636366] dark:text-[#98989D]">
                        {currentDisappearing === 'off'
                          ? t('off', 'Off')
                          : currentDisappearing === '24h'
                          ? t('hours_24', '24 hours')
                          : currentDisappearing === '7d'
                          ? t('days_7', '7 days')
                          : t('days_90', '90 days')}
                      </span>
                      <ChatDetailsChevron />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsPrivacySheetOpen(true)}
                    className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-opacity active:opacity-70 cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ChatDetailsIcon icon={Lock} />
                      <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('privacy_safety', 'Privacy & Safety')}</span>
                    </div>
                    <ChatDetailsChevron />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (isCurrentBlocked) {
                        setBlockedConvs((prev) => ({ ...prev, [activeConvId]: false }));
                        if (partner?.id) onToggleBlockUser?.(partner.id, false);
                        showToast(t('account_unblocked', 'Account unblocked'), { type: 'success' });
                      } else {
                        setIsBlockDialogOpen(true);
                      }
                    }}
                    className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-opacity active:opacity-70 cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ChatDetailsIcon icon={Ban} destructive />
                      <span className="text-[17px] font-medium text-[#FF3B30] dark:text-[#FF453A] truncate">
                        {isCurrentBlocked ? `${t('unblock', 'Unblock')} ${displayName}` : `${t('block', 'Block')} ${displayName}`}
                      </span>
                    </div>
                    <ChatDetailsChevron />
                  </button>

                  <button
                    id="tiktok-opt-report"
                    type="button"
                    onClick={() => {
                      setReportTargetType('conversation');
                      setReportTargetId(activeConvId);
                      setIsReportSheetOpen(true);
                    }}
                    className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-opacity active:opacity-70 cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ChatDetailsIcon icon={Flag} destructive />
                      <span className="text-[17px] font-medium text-[#FF3B30] dark:text-[#FF453A] truncate">
                        {t('report_conversation', 'Report Conversation')}
                      </span>
                    </div>
                    <ChatDetailsChevron />
                  </button>
                </div>
              </div>
            </div>
            </EdgeSwipeBack>
          ) : (
            /* -------------------- CHAT THREAD SCREEN -------------------- */
            <EdgeSwipeBack
              onBack={() => onBackToList?.()}
              enabled={Boolean(onBackToList)}
              className="flex-1 min-h-0 flex flex-col"
            >
              {/* Borderless Left-Aligned Instagram Direct Chat Header */}
              <header className="shrink-0 bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
                <div className="min-h-[56px] px-3 flex items-center">
                  {/* Start Side: iOS Left Chevron + Back */}
                  <BackButton
                    id="chat-screen-back-btn"
                    onClick={onBackToList}
                  />

                  {/* Left-Aligned User Identity (immediately after BackButton) */}
                  <div
                    id="chat-header-identity"
                    className="ms-2 flex items-center min-w-0 flex-1 me-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (isGroup) {
                          setIsDetailsOpen(true);
                        } else if (partner) {
                          handleOpenUserProfile(partner);
                        }
                      }}
                      aria-label={isGroup ? `Open ${displayName} details` : `Open ${displayName} profile`}
                      className="shrink-0 cursor-pointer ios-press"
                    >
                      <Avatar
                        src={partner?.avatar}
                        name={displayName}
                        size="sm"
                        className="w-9 h-9"
                        isOnline={Boolean(!isGroup && partner?.isOnline && !isCurrentBlocked)}
                      />
                    </button>

                    <div className="flex flex-col min-w-0 ms-2.5 text-start">
                      <div className="flex items-center gap-1 min-w-0 max-w-full">
                        <button
                          id="chat-topbar-profile-btn"
                          type="button"
                          onClick={() => {
                            if (isGroup) {
                              setIsDetailsOpen(true);
                            } else if (partner) {
                              handleOpenUserProfile(partner);
                            } else {
                              setIsDetailsOpen(true);
                            }
                          }}
                          className="flex items-center gap-1 min-w-0 text-start cursor-pointer ios-press"
                        >
                          <span className="text-[15px] font-semibold leading-tight text-[#1C1C1E] dark:text-white truncate">
                            {displayName}
                          </span>
                          {!isGroup && partner?.isVerified && (
                            <VerifiedBadge size={14} className="shrink-0" />
                          )}
                        </button>
                        {(!activeConversation.isRequest || activeConversation.requestStatus === 'accepted') &&
                          currentUser.showStreakBadges !== false &&
                          activeCompanionModel && (
                            <StreakFlamePill
                              testId="chat-header-streak"
                              status={activeCompanionModel.status}
                              streakDays={activeCompanionModel.streakDays}
                              ariaLabel={t('streak_and_pet_btn', 'Shared pet Lv.{level} · {days}d streak', {
                                level: activeCompanionModel.level,
                                days: activeCompanionModel.streakDays,
                              })}
                              title={t('streak_and_pet_btn', 'Shared pet Lv.{level} · {days}d streak', {
                                level: activeCompanionModel.level,
                                days: activeCompanionModel.streakDays,
                              })}
                              onClick={(e) => {
                                e.stopPropagation();
                                setStreakDetailConv(activeConversation);
                              }}
                              className="ms-0.5"
                            />
                          )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (isGroup) {
                            setIsDetailsOpen(true);
                          } else if (partner) {
                            handleOpenUserProfile(partner);
                          } else {
                            setIsDetailsOpen(true);
                          }
                        }}
                        className={`mt-0.5 text-[12px] leading-tight truncate max-w-full flex items-center gap-1 text-start cursor-pointer ${
                          isCurrentBlocked
                            ? 'text-[#1C1C1E] dark:text-white font-medium'
                            : isOtherUserTyping
                            ? 'text-[#0A84FF] font-medium'
                            : 'text-[#8E8E93] dark:text-[#98989D]'
                        }`}
                      >
                        {isCurrentBlocked ? (
                          <span>{t('blocked', 'Blocked')}</span>
                        ) : isOtherUserTyping ? (
                          <span>{t('typing', 'Typing...')}</span>
                        ) : isCurrentMuted ? (
                          <span>{t('muted', 'Muted')}</span>
                        ) : isGroup ? (
                          <span>
                            {t('members_count', '{count} members', {
                              count: activeConversation.participants.length,
                            })}
                          </span>
                        ) : (
                          <span>@{partner?.username || 'creator'}</span>
                        )}
                        {currentDisappearing !== 'off' ? ` · ${currentDisappearing}` : ''}
                      </button>
                    </div>
                  </div>

                  {/* End Side: Monochrome In-Chat Search + Details Menu */}
                  <div className="ms-auto flex items-center gap-1 shrink-0">
                    <button
                      id="chat-topbar-search-btn"
                      data-testid="chat-topbar-search-btn"
                      type="button"
                      onClick={() => {
                        setIsInChatSearchOpen((prev) => {
                          const next = !prev;
                          if (next) setTimeout(() => inChatSearchInputRef.current?.focus(), 50);
                          else setInChatSearchQuery('');
                          return next;
                        });
                      }}
                      aria-label={t('search_in_conversation', 'Search in conversation')}
                      className="w-9 h-9 flex items-center justify-center rounded-full text-[#1C1C1E] dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.08] cursor-pointer active:opacity-60 transition-colors"
                    >
                      <AppIcon icon={Search} size="xl" weight="regular" />
                    </button>
                    <button
                      id="chat-topbar-tiktok-menu-btn"
                      type="button"
                      onClick={() => setIsDetailsOpen(true)}
                      aria-label={t('details', 'Details')}
                      className="w-9 h-9 flex items-center justify-center rounded-full text-[#1C1C1E] dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.08] cursor-pointer active:opacity-60 transition-colors"
                    >
                      <AppIcon icon={Menu} size="xl" weight="regular" />
                    </button>
                  </div>
                </div>

                {/* Collapsible In-Chat Search Bar */}
                {isInChatSearchOpen && (
                  <div
                    data-testid="in-chat-search-bar"
                    className="px-4 py-2 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2 bg-white dark:bg-black"
                  >
                    <div className="flex-1 min-w-0 flex items-center gap-2 px-3 h-9 rounded-full bg-[#F2F2F7] dark:bg-[#1C1C1E]">
                      <AppIcon icon={Search} size="sm" className="text-[#636366] dark:text-[#98989D]" />
                      <input
                        ref={inChatSearchInputRef}
                        type="text"
                        value={inChatSearchQuery}
                        onChange={(e) => setInChatSearchQuery(e.target.value)}
                        placeholder={t('search_messages', 'Search messages...')}
                        className="flex-1 min-w-0 bg-transparent text-[15px] text-black dark:text-white placeholder:text-[#636366] dark:placeholder:text-[#98989D] outline-none select-text"
                      />
                      {inChatSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setInChatSearchQuery('')}
                          aria-label={t('clear_search', 'Clear search')}
                          className="inline-flex items-center justify-center hover:opacity-80 cursor-pointer shrink-0 transition-opacity"
                        >
                          <AppIcon icon={X} size="xs" className="text-[#636366] dark:text-[#98989D]" />
                        </button>
                      )}
                    </div>
                    {inChatSearchQuery.trim() && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <span
                          data-testid="in-chat-search-count"
                          className="text-[12px] text-[#636366] dark:text-[#98989D] tabular-nums px-1"
                        >
                          {inChatMatches.length > 0
                            ? `${inChatMatchIdx + 1}/${inChatMatches.length}`
                            : '0/0'}
                        </span>
                        <button
                          type="button"
                          disabled={inChatMatches.length === 0}
                          onClick={() =>
                            setInChatMatchIdx(
                              (i) => (i - 1 + inChatMatches.length) % inChatMatches.length
                            )
                          }
                          aria-label={t('previous_match', 'Previous match')}
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[#0A84FF] disabled:opacity-30 cursor-pointer"
                        >
                          <AppIcon icon={ChevronUp} size="xl" />
                        </button>
                        <button
                          type="button"
                          disabled={inChatMatches.length === 0}
                          onClick={() =>
                            setInChatMatchIdx((i) => (i + 1) % inChatMatches.length)
                          }
                          aria-label={t('next_match', 'Next match')}
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[#0A84FF] disabled:opacity-30 cursor-pointer"
                        >
                          <AppIcon icon={ChevronDown} size="xl" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsInChatSearchOpen(false);
                        setInChatSearchQuery('');
                      }}
                      className="text-[15px] font-medium text-[#0A84FF] px-1 min-h-[36px] cursor-pointer shrink-0"
                    >
                      {t('cancel', 'Cancel')}
                    </button>
                  </div>
                )}

                {/* Sticky Pinned Message Banner */}
                {pinnedMessages.length > 0 && (() => {
                  const safeIdx = Math.min(pinnedBannerIdx, pinnedMessages.length - 1);
                  const activePinned = pinnedMessages[safeIdx] || pinnedMessages[0];
                  return (
                    <div
                      data-testid="pinned-message-banner"
                      className="px-4 py-2 bg-[#F2F2F7]/90 dark:bg-[#1C1C1E]/95 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          scrollToMessage(activePinned.id);
                          if (pinnedMessages.length > 1) {
                            setPinnedBannerIdx((safeIdx + 1) % pinnedMessages.length);
                          }
                        }}
                        className="flex items-center gap-2.5 flex-1 min-w-0 text-start cursor-pointer"
                      >
                        <div className="w-0.5 h-7 rounded-full bg-[#0A84FF] shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold text-[#0A84FF] flex items-center gap-1 leading-tight">
                            <AppIcon icon={Pin} size={12} className="text-[#0A84FF]" />
                            <span>
                              {pinnedMessages.length > 1
                                ? `Pinned Message (${safeIdx + 1}/${pinnedMessages.length})`
                                : t('pinned_message', 'Pinned Message')}
                            </span>
                          </p>
                          <p className="text-[13px] text-black dark:text-white truncate leading-snug">
                            {activePinned.text || t('attachment', 'Attachment')}
                          </p>
                        </div>
                      </button>
                      {onPinMessage && (
                        <button
                          type="button"
                          aria-label={t('unpin_message', 'Unpin message')}
                          onClick={() => {
                            onPinMessage(activeConversation.id, activePinned.id, false);
                            showToast(t('message_unpinned', 'Message unpinned'), {
                              type: 'info',
                              durationMs: 1600,
                            });
                          }}
                          className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white active:opacity-75 transition-opacity duration-150 cursor-pointer shrink-0"
                        >
                          <AppIcon icon={X} size="xl" className="text-[#636366] dark:text-[#98989D]" />
                        </button>
                      )}
                    </div>
                  );
                })()}

                {/* Pending Message Request Action Banner */}
                {activeConversation.isRequest && activeConversation.requestStatus !== 'accepted' && (
                  <div className="px-4 py-2.5 bg-[#F2F2F7] dark:bg-[#1C1C1E] flex items-center justify-between gap-2">
                    <span className="text-[12px] text-[#636366] dark:text-[#98989D] truncate">
                      {t('message_request_from', 'Message request from')} {displayName}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onRequestAction?.(activeConversation.id, 'accept')}
                        className="px-3.5 py-1 rounded-full bg-[#0A84FF] text-white text-[12px] font-semibold cursor-pointer ios-press"
                      >
                        {t('accept', 'Accept')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestAction?.(activeConversation.id, 'decline')}
                        className="px-3 py-1 rounded-full bg-white dark:bg-[#2C2C2E] text-black dark:text-white text-[12px] font-medium cursor-pointer ios-press"
                      >
                        {t('delete', 'Delete')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestAction?.(activeConversation.id, 'block')}
                        className="px-2 py-1 text-[12px] font-medium text-[#636366] dark:text-[#98989D] cursor-pointer"
                      >
                        {t('block', 'Block')}
                      </button>
                    </div>
                  </div>
                )}
                {/* Subtle Non-Obstructive Shared Pet Celebration Bar */}
                <AnimatePresence>
                  {petCelebrationText && activeCompanionModel && (
                    <motion.button
                      type="button"
                      data-testid="pet-celebration-banner"
                      initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                      transition={{ duration: reducedMotion ? 0.01 : 0.2 }}
                      onClick={() => {
                        setPetCelebrationText(null);
                        setStreakDetailConv(activeConversation);
                      }}
                      className="w-full px-4 py-1.5 bg-orange-500/12 dark:bg-orange-400/15 border-b border-orange-500/20 flex items-center justify-center gap-2 text-[12px] font-semibold text-[#C93400] dark:text-[#FF9F0A] cursor-pointer"
                    >
                      <StreakPetSpriteSvg
                        streakDays={activeCompanionModel.streakDays}
                        status={activeCompanionModel.status}
                        stage={activeCompanionModel.stage}
                        species={activeCompanionModel.species}
                        mood="excited"
                        accessory={activeCompanionModel.equippedClothing}
                        size={20}
                        compact
                        isReacting
                      />
                      <EnmmoeFlame status="active" size="xs" />
                      <span className="truncate">{petCelebrationText}</span>
                    </motion.button>
                  )}
                </AnimatePresence>
              </header>

              {/* Messages Stream */}
              <div className="relative flex-1 min-h-0 flex flex-col">
                <div
                  ref={messagesStreamRef}
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                    setShowScrollBottomBtn(distFromBottom > 180);
                  }}
                  className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch] px-3.5 py-3 relative"
                >
                  <div
                    className={`min-h-full flex flex-col justify-end space-y-2 ${
                      (!activeConversation.isRequest ||
                        activeConversation.requestStatus === 'accepted') &&
                      !isCurrentBlocked &&
                      !minimizedCompanionByConv[activeConvId]
                        ? 'pb-[72px]'
                        : ''
                    }`}
                  >
                {(activeConversation.messages || []).length === 0 ? (
                  <div className="my-auto py-8">
                    <EmptyState
                      icon={<AppIcon icon={MessageCircle} size="hero" />}
                      title={`${t('say_hello', 'Say hello')} · ${displayName}`}
                      description={t('start_conversation_prompt', 'Send a message to start the conversation')}
                    />
                  </div>
                ) : (
                  (() => {
                    const msgs = activeConversation.messages || [];
                    const nowDate = new Date();
                    const yesterdayLabel = t('yesterday_label', 'YESTERDAY');
                    let prevDateKey = '';

                    return msgs.map((msg, idx) => {
                      const currentDateKey = getLocalCalendarDateKey(msg.timestamp);
                      const showDateSeparator = Boolean(
                        currentDateKey && currentDateKey !== prevDateKey
                      );
                      if (currentDateKey) {
                        prevDateKey = currentDateKey;
                      }
                      const dateSeparatorText = showDateSeparator
                        ? formatLocalizedChatDateSeparator(
                            msg.timestamp,
                            language,
                            yesterdayLabel,
                            nowDate
                          )
                        : '';

                      const isMine = msg.senderId === currentUser.id;
                      const transKey = `${msg.id}:${language}`;
                      const translationState = translationMap[transKey];
                      const isTranslating = Boolean(translatingIds[transKey]);
                      const hasTranslation = Boolean(translationState?.translatedText);
                      const isTranslationVisible = Boolean(translationState?.isVisible && hasTranslation);
                      const isLastOutgoing = isMine && idx === msgs.length - 1;

                      const selectedStyle = msg.bubbleStyle || 'default';
                      const msgBubbleDef = getBubbleStyle(selectedStyle);
                      const isCustomBubble = selectedStyle !== 'default';
                      const outgoingBubbleClass = isCustomBubble
                        ? `${msgBubbleDef.bubbleClass} rounded-br-[5px] rtl:rounded-br-[18px] rtl:rounded-bl-[5px]`
                        : `${activeThemeConfig.gradient} text-white rounded-[18px] rounded-br-[5px] rtl:rounded-br-[18px] rtl:rounded-bl-[5px]`;

                      return (
                        <React.Fragment key={msg.id}>
                          {showDateSeparator && dateSeparatorText && (
                            <div
                              data-testid={`chat-date-separator-${currentDateKey}`}
                              className="w-full flex items-center justify-center pt-2.5 pb-1 select-none"
                            >
                              <time
                                dateTime={currentDateKey}
                                className="text-[11.5px] font-medium tracking-[0.02em] text-[#636366] dark:text-[#98989D] text-center tabular-nums"
                              >
                                {dateSeparatorText}
                              </time>
                            </div>
                          )}

                          <div
                            data-message-id={msg.id}
                            className={`flex flex-col rounded-2xl transition-colors duration-300 ${
                              highlightedMsgId === msg.id ? 'bg-[#0A84FF]/12' : ''
                            } ${isMine ? 'items-end' : 'items-start'}`}
                          >
                          {(msg.isForwarded || msg.forwardedFrom) && !msg.replyTo && (
                            <span
                              data-forwarded-indicator="true"
                              className={`text-[11px] text-[#636366] dark:text-[#98989D] px-1 mb-1 leading-tight ${
                                isMine ? 'self-end' : 'self-start'
                              }`}
                            >
                              {isMine
                                ? t('you_forwarded_message', 'You forwarded a message')
                                : t('forwarded_message_label', 'Forwarded message')}
                            </span>
                          )}

                          {msg.storyReply && (
                            <button
                              type="button"
                              onClick={() => {
                                const storyIdx = stories.findIndex(
                                  (s) => s.id === msg.storyReply?.storyId
                                );
                                if (storyIdx >= 0 && onOpenStory) {
                                  onOpenStory(storyIdx);
                                } else {
                                  showToast(
                                    t(
                                      'story_unavailable',
                                      'This story has expired or is no longer available'
                                    ),
                                    { type: 'info' }
                                  );
                                }
                              }}
                              className={`mb-1 max-w-[72%] flex items-center gap-2 p-2 rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] hover:bg-[#E5E5EA] dark:hover:bg-[#2C2C2E] transition-colors cursor-pointer text-start ${
                                isMine ? 'self-end' : 'self-start'
                              }`}
                            >
                              {msg.storyReply.thumbnailUrl ? (
                                <img
                                  src={msg.storyReply.thumbnailUrl}
                                  alt="Story"
                                  loading="lazy"
                                  decoding="async"
                                  className="w-9 h-12 rounded-lg object-cover shrink-0 bg-black/10"
                                />
                              ) : null}
                              <div className="min-w-0 pr-1">
                                <p className="text-[11px] font-medium text-[#636366] dark:text-[#98989D] truncate">
                                  {msg.storyReply.authorName}
                                </p>
                                {msg.storyReply.storyCaption && (
                                  <p className="text-[12px] text-black/80 dark:text-white/80 truncate mt-0.5">
                                    <EmojiText text={msg.storyReply.storyCaption} emojiSize={13} />
                                  </p>
                                )}
                              </div>
                            </button>
                          )}

                          {msg.replyTo && (
                            <div
                              className={`flex flex-col mb-1 max-w-[74%] ${
                                isMine ? 'items-end' : 'items-start'
                              }`}
                            >
                              <span className="text-[11px] text-[#636366] dark:text-[#98989D] px-1 mb-0.5">
                                {isMine ? t('you_replied', 'You replied') : `${msg.senderName} ${t('replied', 'replied')}`}
                              </span>
                              <div className="px-3 py-1.5 rounded-[14px] bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[#636366] dark:text-[#98989D] text-[12.5px]">
                                <p className="line-clamp-2">
                                  <EmojiText text={msg.replyTo.text} emojiSize={13} />
                                </p>
                              </div>
                            </div>
                          )}

                          {!isMine && isGroup && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenUserProfile({
                                  id: msg.senderId,
                                  name: msg.senderName,
                                  username: msg.senderUsername,
                                  avatar: msg.senderAvatar,
                                })
                              }
                              className="inline-flex items-center gap-1.5 mb-1 px-1 cursor-pointer bg-transparent border-0 text-start"
                            >
                              <Avatar src={msg.senderAvatar} name={msg.senderName} size="xs" />
                              <span className="text-[12px] font-semibold text-[#636366] dark:text-[#98989D] hover:underline">
                                {msg.senderName}
                              </span>
                            </button>
                          )}

                          <div className="max-w-[74%] flex flex-col">
                            <div
                              data-msg-bubble="true"
                              onClick={(e) => handleMessageBubbleClick(e, msg)}
                              onTouchStart={(e) => {
                                const touch = e.touches[0];
                                startLongPress(msg, touch?.clientX, touch?.clientY, e.currentTarget, isMine);
                              }}
                              onTouchMove={(e) => {
                                const touch = e.touches[0];
                                handleLongPressMove(touch?.clientX, touch?.clientY);
                              }}
                              onTouchEnd={cancelLongPress}
                              onTouchCancel={cancelLongPress}
                              onMouseDown={(e) => startLongPress(msg, e.clientX, e.clientY, e.currentTarget, isMine)}
                              onMouseMove={(e) => handleLongPressMove(e.clientX, e.clientY)}
                              onMouseUp={cancelLongPress}
                              onMouseLeave={cancelLongPress}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                openMessageMenu(msg, isMine, e.currentTarget);
                              }}
                              className={`px-3.5 py-2 text-[15px] leading-[1.38] break-words select-none relative transition-transform duration-150 ${
                                selectedMenuMessage?.id === msg.id ? 'scale-[0.98]' : ''
                              } ${
                                isMine
                                  ? outgoingBubbleClass
                                  : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-black dark:text-white rounded-[18px] rounded-bl-[5px] rtl:rounded-bl-[18px] rtl:rounded-br-[5px]'
                              }`}
                            >
                              {heartPopMsgId === msg.id && (
                                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                                  <AppIcon
                                    icon={Heart}
                                    size={32}
                                    active
                                    filledWhenActive
                                    className="text-[#FF3B30] drop-shadow-sm animate-ios-heart-pop"
                                  />
                                </div>
                              )}
                              {isMine && isCustomBubble && msgBubbleDef.renderCharacter('chat')}

                              {msg.mediaUrl && (
                                <div className={msg.text ? 'mb-1.5' : ''}>
                                  {msg.mediaType === 'video' ? (
                                    <video
                                      src={msg.mediaUrl}
                                      controls
                                      playsInline
                                      className="rounded-xl max-h-64 w-full bg-black"
                                    />
                                  ) : msg.mediaType === 'voice' ? (
                                    <div className="flex items-center gap-2 py-0.5">
                                      <audio src={msg.mediaUrl} controls className="max-w-full h-8" />
                                      {typeof msg.voiceDuration === 'number' && (
                                        <span className="text-[11px] opacity-80 shrink-0 tabular-nums">
                                          {Math.round(msg.voiceDuration)}s
                                        </span>
                                      )}
                                    </div>
                                  ) : msg.mediaType === 'file' ? (
                                    <a
                                      href={msg.mediaUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="min-h-[44px] inline-flex items-center gap-1.5 underline underline-offset-2 text-[14px] font-medium"
                                    >
                                      <Paperclip className="w-4 h-4 shrink-0" strokeWidth={ENMMOE_ICON_WEIGHT.regular} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" />
                                      <span>{t('attachment', 'Attachment')}</span>
                                    </a>
                                  ) : (
                                    <SmartImage
                                      src={msg.mediaUrl}
                                      alt={t('attachment', 'Attachment')}
                                      showRetryOnError
                                      containerClassName="rounded-xl max-h-64 min-w-[140px] max-w-full"
                                      className="rounded-xl max-h-64 w-auto object-cover"
                                    />
                                  )}
                                </div>
                              )}

                              {msg.text && (
                                <p className={`whitespace-pre-wrap ${isMine && isCustomBubble ? msgBubbleDef.textClass : ''}`}>
                                  {renderHighlightedMessageText(msg.text, inChatSearchQuery)}
                                </p>
                              )}

                              {isTranslating && (
                                <div
                                  className={`mt-1.5 pt-1.5 border-t flex items-center gap-1.5 text-[12px] opacity-80 ${
                                    isMine
                                      ? 'border-white/20'
                                      : 'border-black/10 dark:border-white/10'
                                  }`}
                                >
                                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                  <span>{t('translating', 'Translating...')}</span>
                                </div>
                              )}

                              {!isTranslating && isTranslationVisible && translationState?.translatedText && (
                                <div
                                  className={`mt-1.5 pt-1.5 border-t text-[13.5px] leading-[1.38] opacity-95 ${
                                    isMine
                                      ? 'border-white/20'
                                      : 'border-black/10 dark:border-white/10'
                                  } ${isMine && isCustomBubble ? msgBubbleDef.textClass : ''}`}
                                >
                                  <EmojiText text={translationState.translatedText} emojiSize={16} />
                                </div>
                              )}
                            </div>

                            {hasTranslation && !isTranslating && (
                              <button
                                type="button"
                                onClick={() =>
                                  setTranslationMap((prev) => ({
                                    ...prev,
                                    [transKey]: {
                                      ...prev[transKey],
                                      isVisible: !prev[transKey]?.isVisible,
                                    },
                                  }))
                                }
                                className={`mt-0.5 min-h-[36px] px-1.5 inline-flex items-center text-[12px] font-medium text-[#636366] dark:text-[#98989D] hover:text-[#0A84FF] cursor-pointer ${
                                  isMine ? 'self-end' : 'self-start'
                                }`}
                              >
                                {isTranslationVisible
                                  ? t('hide_translation', 'Hide translation')
                                  : t('show_translation', 'Show translation')}
                              </button>
                            )}

                            {/* Reactions */}
                            {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                              <div
                                className={`flex items-center gap-1 -mt-1.5 z-10 ${
                                  isMine ? 'justify-end pr-2' : 'justify-start pl-2'
                                }`}
                              >
                                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-[#2C2C2E] shadow-sm">
                                  {Object.entries(msg.reactions).map(([uId, emoji]) => (
                                    <AppleEmoji key={uId} char={emoji} size={14} />
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Minimal Failed Indicator + Retry Action or Neutral Grey Sending / Sent / Delivered / Seen Label */}
                            {isMine && msg.status === 'failed' ? (
                              <div className="flex items-center justify-end gap-1.5 mt-1 px-1 text-[11px] text-[#FF3B30]">
                                <AppIcon icon={AlertCircle} size={12} />
                                <span>{t('message_not_sent', 'Not sent')}</span>
                                {onRetryMessage && (
                                  <button
                                    type="button"
                                    data-msg-bubble="true"
                                    data-testid={`retry-message-${msg.id}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onRetryMessage(activeConversation.id, msg.id);
                                    }}
                                    className="font-semibold underline underline-offset-2 active:opacity-70 transition-opacity"
                                  >
                                    {t('retry', 'Retry')}
                                  </button>
                                )}
                              </div>
                            ) : (
                              isLastOutgoing && (
                                <div className="flex items-center justify-end mt-1 px-1 text-[11px] text-[#636366] dark:text-[#98989D]">
                                  <span>
                                    {!activeConversation.isRequest && msg.status === 'read' && readReceipts
                                      ? t('seen', 'Seen')
                                      : msg.status === 'sending'
                                      ? t('sending', 'Sending...')
                                      : t('sent', 'Sent')}
                                  </span>
                                </div>
                              )
                            )}
                          </div>
                        </div>
                        </React.Fragment>
                      );
                    });
                  })()
                )}

                {/* Animated 3-Dot Typing Bubble */}
                <AnimatePresence>
                  {isOtherUserTyping && (
                    <motion.div
                      id="instagram-typing-indicator"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      transition={{ duration: 0.16 }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[18px] rounded-bl-[5px] rtl:rounded-bl-[18px] rtl:rounded-br-[5px] bg-[#F2F2F7] dark:bg-[#1C1C1E] self-start"
                    >
                      <span className="w-2 h-2 rounded-full bg-[#636366] dark:bg-[#98989D] animate-bounce [animation-delay:-0.32s]" />
                      <span className="w-2 h-2 rounded-full bg-[#636366] dark:bg-[#98989D] animate-bounce [animation-delay:-0.16s]" />
                      <span className="w-2 h-2 rounded-full bg-[#636366] dark:bg-[#98989D] animate-bounce" />
                    </motion.div>
                  )}
                </AnimatePresence>

                <div ref={messagesEndRef} />
                </div>
              </div>

              {/* Floating Scroll-to-Bottom Button */}
              <AnimatePresence>
                {showScrollBottomBtn && (
                  <motion.button
                    type="button"
                    initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
                    onClick={() =>
                      messagesEndRef.current?.scrollIntoView({
                        behavior: reducedMotion ? 'auto' : 'smooth',
                      })
                    }
                    aria-label={t('scroll_to_latest', 'Scroll to latest message')}
                    className="absolute end-4 bottom-3 z-20 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center cursor-pointer ios-press"
                  >
                    <span className="w-9 h-9 rounded-full bg-white/90 dark:bg-[#2C2C2E]/90 backdrop-blur-xl border border-black/[0.08] dark:border-white/[0.12] shadow-md flex items-center justify-center text-black dark:text-white"><AppIcon icon={ArrowDown} size="sm" /></span>
                  </motion.button>
                )}
              </AnimatePresence>

              {/* Draggable/Tappable 2D Maltese Puppy Companion anchored cleanly in message stream above reply strip & composer */}
              {(!activeConversation.isRequest || activeConversation.requestStatus === 'accepted') &&
                !isCurrentBlocked &&
                !minimizedCompanionByConv[activeConvId] &&
                activeCompanionModel && (
                  <div className="absolute bottom-2 start-3 z-20 pointer-events-none">
                    <ComposerStreakPetCompanion
                      key={activeConvId}
                      conversationId={activeConvId}
                      petName={activeCompanionModel.name}
                      streakDays={activeCompanionModel.streakDays}
                      lastCount={activeCompanionModel.lastCount}
                      status={activeCompanionModel.status}
                      mood={activeCompanionModel.mood}
                      stage={activeCompanionModel.stage}
                      species={activeCompanionModel.species}
                      accessory={activeCompanionModel.equippedClothing}
                      xp={activeCompanionModel.xp}
                      nextThresholdXp={activeCompanionModel.nextThresholdXp}
                      isFrozen={activeCompanionModel.isFrozen}
                      isHatched={activeCompanionModel.isHatched}
                      daysUntilHatch={activeCompanionModel.daysUntilHatch}
                      feedCooldownEndsAt={activeCompanionModel.feedCooldownEndsAt}
                      hoursUntilReset={activeCompanionModel.hoursRemaining}
                      mySentToday={activeCompanionModel.mySentToday}
                      partnerSentToday={activeCompanionModel.partnerSentToday}
                      activeMembersToday={activeCompanionModel.activeMembersToday}
                      isGroup={isGroup}
                      partnerName={displayName}
                      streakExtendNonce={streakExtendNonce}
                      firstMessagePulseNonce={firstMessagePulseNonce}
                      externalReactionNonce={companionRemotePulse.nonce}
                      canRestoreStreak={activeCompanionModel.canRestoreStreak}
                      ariaLabel={t('streak_and_pet_btn', 'Shared pet Lv.{level} · {days}d streak', {
                        level: activeCompanionModel.level,
                        days: activeCompanionModel.streakDays,
                      })}
                      onCheer={() => {
                        onInteractWithPet?.({
                          conversationId: activeConversation.id,
                          action: 'feed',
                        });
                      }}
                      onRestoreStreak={() => {
                        onInteractWithPet?.({
                          conversationId: activeConversation.id,
                          action: 'restore',
                        });
                      }}
                      onOpenDetails={() => setStreakDetailConv(activeConversation)}
                    />
                  </div>
                )}
              </div>

              {/* Reply Context Strip */}
              {replyingMessage && (
                <div className="px-4 py-2 bg-[#F2F2F7] dark:bg-[#1C1C1E] flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-[3px] h-7 rounded-full bg-[#0A84FF] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-semibold text-[#0A84FF] truncate">
                        {t('replying_to', 'Replying to')} {replyingMessage.senderName}
                      </p>
                      <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate">
                        <EmojiText text={replyingMessage.text} emojiSize={14} />
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingMessage(null)}
                    aria-label={t('cancel', 'Cancel')}
                    className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white active:opacity-75 transition-opacity duration-150 cursor-pointer"
                  >
                    <AppIcon icon={X} size="xl" />
                  </button>
                </div>
              )}

              {/* Keyboard-Safe Sticky Composer Bar */}
              <div
                id="chat-input-bar-container"
                style={{ paddingBottom: viewportBottomInset > 0 ? `${viewportBottomInset + 8}px` : undefined }}
                className="relative z-20 px-3 py-2 pb-safe bg-white/95 dark:bg-black/95 backdrop-blur-xl shrink-0"
              >
                {isCurrentBlocked ? (
                  <div className="px-4 py-2 rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <AppIcon icon={Ban} size="xl" className="text-[#FF3B30]" />
                      <span className="text-[14px] font-medium text-black dark:text-white truncate">
                        {t('you_blocked', 'You blocked')} {displayName}
                      </span>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setBlockedConvs((prev) => ({ ...prev, [activeConvId]: false }));
                        if (partner?.id) onToggleBlockUser?.(partner.id, false);
                        showToast(t('account_unblocked', 'Account unblocked'), { type: 'success' });
                      }}
                    >
                      {t('unblock', 'Unblock')}
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleSend} className="w-full">
                    <div
                      id="chat-input-pill"
                      className="w-full min-h-[44px] rounded-full bg-[#EFEFEF] dark:bg-[#1C1C1E] px-1.5 py-1 flex items-center gap-2 border-0 ring-0 focus-within:ring-0 focus-within:outline-none"
                    >
                      {isRecordingVoice ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStopVoiceRecording(true)}
                            aria-label={t('cancel', 'Cancel')}
                            className="w-8 h-8 rounded-full bg-black/[0.08] dark:bg-white/[0.12] flex items-center justify-center text-black dark:text-white shrink-0 cursor-pointer ios-press"
                          >
                            <AppIcon icon={X} size="xl" />
                          </button>

                          <div className="flex-1 min-w-0 flex items-center gap-2 px-1">
                            <span className="w-2 h-2 rounded-full bg-[#FF3B30] animate-pulse shrink-0" />
                            <span className="text-[14px] font-medium text-black dark:text-white truncate">
                              {t('voice_recording', 'Recording voice...')}
                            </span>
                            <span className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] tabular-nums ms-auto pe-1">
                              {Math.floor(recordingSeconds / 60)}:
                              {String(recordingSeconds % 60).padStart(2, '0')}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleStopVoiceRecording(false)}
                            aria-label={t('send_message', 'Send message')}
                            className="w-[46px] h-[32px] rounded-full bg-[#0095F6] hover:bg-[#0086E0] flex items-center justify-center text-white shrink-0 transition-transform active:scale-95 cursor-pointer"
                          >
                            <DirectPlaneIcon />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEmojiPickerTarget('composer');
                              setShowEmojiPicker((prev) =>
                                emojiPickerTarget === 'composer' ? !prev : true
                              );
                            }}
                            aria-label={t('insert_emoji', 'Insert emoji')}
                            className="w-8 h-8 rounded-full bg-[#0095F6] hover:bg-[#0086E0] flex items-center justify-center text-white shrink-0 cursor-pointer ios-press"
                          >
                            <AppIcon icon={Smile} size="xl" weight="regular" />
                          </button>

                          <textarea
                            id="chat-message-input"
                            ref={inputRef}
                            rows={1}
                            dir="auto"
                            value={inputText}
                            onFocus={() => {
                              setTimeout(() => {
                                messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
                              }, 120);
                            }}
                            onKeyDown={(e) => {
                              if (
                                e.key === 'Enter' &&
                                !e.shiftKey &&
                                !e.nativeEvent.isComposing
                              ) {
                                e.preventDefault();
                                submitComposerMessage();
                              }
                            }}
                            onChange={(e) => handleInputChange(e.target.value)}
                            enterKeyHint="send"
                            placeholder={t('message_placeholder', 'Message...')}
                            className="flex-1 min-w-0 bg-transparent border-0 ring-0 outline-none focus:ring-0 focus:outline-none text-[15px] leading-[20px] text-black dark:text-white placeholder:text-[#636366] dark:placeholder:text-[#98989D] resize-none max-h-[120px] overflow-y-auto py-1.5"
                          />

                          {inputText.trim().length > 0 ? (
                            <button
                              type="submit"
                              aria-label={t('send_message', 'Send message')}
                              className="w-[46px] h-[32px] rounded-full bg-[#0095F6] hover:bg-[#0086E0] flex items-center justify-center text-white shrink-0 transition-transform active:scale-95 cursor-pointer"
                            >
                              <DirectPlaneIcon />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleStartVoiceRecording}
                              aria-label={t('voice_recording', 'Recording voice...')}
                              className="flex items-center justify-center shrink-0 text-[#1C1C1E] dark:text-[#F2F2F7] me-2 cursor-pointer hover:opacity-75 transition-opacity ios-press rounded-full"
                            >
                              <AppIcon icon={Mic} size="xl" weight="regular" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </form>
                )}
              </div>
            </EdgeSwipeBack>
          )}
        </div>
      )}

      {/* ==================== COMPOSE NEW MESSAGE FULL-SCREEN ==================== */}
      <FullScreenScreen
        isOpen={isComposeOpen}
        onClose={() => setIsComposeOpen(false)}
        leftAction="close"
        title={t('new_message', 'New Message')}
      >
        <div className="px-4 py-4 space-y-4">
          <SearchBar
            value={composeSearch}
            onChange={setComposeSearch}
            placeholder={t('search_people_hint', 'Search people by name or @username')}
            autoFocus
          />

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField
                label={t('or_message_by_username', 'Or message by username')}
                value={customUsername}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                onChange={(e) => setCustomUsername(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && customUsername.trim()) {
                    e.preventDefault();
                    const clean = customUsername.trim().replace(/^@/, '');
                    handleComposeSelectUser({
                      id: `custom-${clean.toLowerCase()}`,
                      name: clean,
                      username: clean.toLowerCase(),
                      avatar: '',
                    });
                  }
                }}
                placeholder={t('example_handle_placeholder', 'e.g. username')}
              />
            </div>
            <Button
              variant="primary"
              size="md"
              disabled={!customUsername.trim()}
              onClick={() => {
                const clean = customUsername.trim().replace(/^@/, '');
                handleComposeSelectUser({
                  id: `custom-${clean.toLowerCase()}`,
                  name: clean,
                  username: clean.toLowerCase(),
                  avatar: '',
                });
              }}
            >
              {t('chat', 'Chat')}
            </Button>
          </div>

          <div>
            <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] uppercase tracking-wider mb-2">
              {t('suggested_creators', 'Suggested Creators')}
            </p>
            {composeCandidates.length === 0 ? (
              <EmptyState
                icon={<AppIcon icon={UserPlus} size="hero" />}
                title={t('no_matching_people', 'No Matching People')}
                description=""
              />
            ) : (
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                {composeCandidates.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => handleComposeSelectUser(person)}
                    className="w-full py-2.5 flex items-center justify-between text-start hover:bg-[#F2F2F7]/60 dark:hover:bg-[#2C2C2E]/40 rounded-xl px-1.5 cursor-pointer ios-press"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={person.avatar}
                        name={person.name}
                        size="md"
                        isOnline={person.isOnline}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-[16px] font-semibold truncate">{person.name}</span>
                          {person.isVerified && <VerifiedBadge size={14} />}
                        </div>
                        <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate">@{person.username}</p>
                      </div>
                    </div>
                    <AppIcon icon={ChevronRight} size="sm" rtlFlip className="text-[#C7C7CC]" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </FullScreenScreen>

      {/* ==================== INSTAGRAM-STYLE FLOATING MESSAGE CONTEXT MENU ==================== */}
      <AnimatePresence>
        {selectedMenuMessage && activeConversation && !showEmojiPicker && (() => {
          const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
          const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
          const fallbackAnchor: MessageMenuAnchor = menuAnchor || {
            top: vh * 0.42,
            left: selectedMenuMessage.senderId === currentUser.id ? vw * 0.45 : 16,
            right: selectedMenuMessage.senderId === currentUser.id ? vw - 16 : vw * 0.58,
            bottom: vh * 0.48,
            width: vw * 0.4,
            height: 44,
            isMine: selectedMenuMessage.senderId === currentUser.id,
          };
          const layout = computeFloatingMessageMenuLayout(
            fallbackAnchor,
            vw,
            vh,
            showMoreMenuActions
          );
          const isOwnMsg = selectedMenuMessage.senderId === currentUser.id;
          const translationState = translationMap[`${selectedMenuMessage.id}:${language}`];
          const translateLabel = translationState?.translatedText
            ? translationState.isVisible
              ? t('hide_translation', 'Hide translation')
              : t('show_translation', 'Show translation')
            : t('translate', 'Translate');

          return (
            <motion.div
              key="instagram-message-context-overlay"
              data-testid="message-context-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={closeMessageMenu}
              className="fixed inset-0 z-50 bg-black/20 dark:bg-black/45 backdrop-blur-[2px]"
            >
              {/* Floating Reaction Bar Pill (above contextual menu) */}
              <motion.div
                data-testid="message-reaction-bar"
                initial={{ opacity: 0, scale: 0.9, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: 4 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'fixed',
                  top: layout.reactionBarTop,
                  left: layout.reactionBarLeft,
                  width: layout.reactionBarWidth,
                }}
                className="rounded-full bg-white dark:bg-[#262628] shadow-[0_8px_28px_rgba(0,0,0,0.14)] px-2.5 py-1.5 flex items-center justify-between"
              >
                {quickReactions.slice(0, 6).map((emoji) => {
                  const isSelected = selectedMenuMessage.reactions?.[currentUser.id] === emoji;
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        triggerHaptic('medium');
                        onReactMessage(activeConversation.id, selectedMenuMessage.id, emoji);
                        closeMessageMenu();
                      }}
                      aria-label={emoji}
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform hover:scale-115 active:scale-95 cursor-pointer ${
                        isSelected ? 'bg-[#0A84FF]/12 dark:bg-[#0A84FF]/25' : ''
                      }`}
                    >
                      <AppleEmoji char={emoji} size={22} />
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setEmojiPickerTarget('reaction');
                    setShowEmojiPicker(true);
                  }}
                  aria-label={t('choose_emoji', 'Choose Emoji')}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer active:scale-95 transition-colors"
                >
                  <AppIcon icon={Plus} size="xl" className="text-[#636366] dark:text-[#98989D]" />
                </button>
              </motion.div>

              {/* Floating Compact Contextual Action Menu */}
              <motion.div
                data-testid="message-action-menu"
                initial={{ opacity: 0, scale: 0.94, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -4 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'fixed',
                  top: layout.menuTop,
                  left: layout.menuLeft,
                  width: layout.menuWidth,
                }}
                className="rounded-[24px] bg-white dark:bg-[#262628] shadow-[0_12px_36px_rgba(0,0,0,0.16)] overflow-hidden text-black dark:text-white"
              >
                {!showMoreMenuActions ? (
                  <div className="py-1.5">
                    {selectedMenuMessage.timestamp > 0 && (
                      <div className="px-4 pt-1.5 pb-1 text-[11px] font-medium text-[#636366] dark:text-[#98989D] tracking-tight">
                        {formatLocalizedTime(selectedMenuMessage.timestamp, language)}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setReplyingMessage(selectedMenuMessage);
                        closeMessageMenu();
                        inputRef.current?.focus();
                      }}
                      className="w-full px-4 py-[9px] flex items-center gap-3 text-[15px] leading-tight text-start cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] dark:active:bg-white/[0.09] transition-colors"
                    >
                      <AppIcon icon={Reply} size="xl" className="text-[#636366] dark:text-[#98989D]" />
                      <span className="truncate">{t('reply', 'Reply')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEmojiPickerTarget('reaction');
                        setShowEmojiPicker(true);
                      }}
                      className="w-full px-4 py-[9px] flex items-center gap-3 text-[15px] leading-tight text-start cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] dark:active:bg-white/[0.09] transition-colors"
                    >
                      <AppIcon icon={SmilePlus} size="xl" className="text-[#636366] dark:text-[#98989D]" />
                      <span className="truncate">{t('add_sticker', 'Add sticker')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (onForwardMessage) onForwardMessage(selectedMenuMessage);
                        closeMessageMenu();
                      }}
                      className="w-full px-4 py-[9px] flex items-center gap-3 text-[15px] leading-tight text-start cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] dark:active:bg-white/[0.09] transition-colors"
                    >
                      <AppIcon icon={Send} size="xl" className="text-[#636366] dark:text-[#98989D]" />
                      <span className="truncate">{t('forward', 'Forward')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy(selectedMenuMessage.text)}
                      className="w-full px-4 py-[9px] flex items-center gap-3 text-[15px] leading-tight text-start cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] dark:active:bg-white/[0.09] transition-colors"
                    >
                      <AppIcon icon={Copy} size="xl" className="text-[#636366] dark:text-[#98989D]" />
                      <span className="truncate">{t('copy', 'Copy')}</span>
                    </button>

                    {onPinMessage && activeConversation && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextPinned = !selectedMenuMessage.isPinned;
                          onPinMessage(activeConversation.id, selectedMenuMessage.id, nextPinned);
                          closeMessageMenu();
                          showToast(
                            nextPinned
                              ? t('message_pinned', 'Message pinned')
                              : t('message_unpinned', 'Message unpinned'),
                            { type: 'info', durationMs: 1600 }
                          );
                        }}
                        className="w-full px-4 py-[9px] flex items-center gap-3 text-[15px] leading-tight text-start cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] dark:active:bg-white/[0.09] transition-colors"
                      >
                        <AppIcon icon={Pin} size="xl" className="text-[#636366] dark:text-[#98989D]" />
                        <span className="truncate">
                          {selectedMenuMessage.isPinned ? t('unpin', 'Unpin') : t('pin', 'Pin')}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleTranslate(selectedMenuMessage)}
                      className="w-full px-4 py-[9px] flex items-center gap-3 text-[15px] leading-tight text-start cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] dark:active:bg-white/[0.09] transition-colors"
                    >
                      <AppIcon icon={Languages} size="xl" className="text-[#636366] dark:text-[#98989D]" />
                      <span className="truncate">{translateLabel}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setReportTargetType('message');
                        setReportTargetId(selectedMenuMessage.id);
                        closeMessageMenu();
                        setIsReportSheetOpen(true);
                      }}
                      className="w-full px-4 py-[9px] flex items-center gap-3 text-[15px] leading-tight text-start text-[#FF3B30] cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] dark:active:bg-white/[0.09] transition-colors"
                    >
                      <AppIcon icon={AlertCircle} size="xl" className="text-[#FF3B30]" />
                      <span className="truncate">{t('report', 'Report')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowMoreMenuActions(true)}
                      className="w-full px-4 py-[9px] flex items-center justify-between text-[15px] leading-tight text-start cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] dark:active:bg-white/[0.09] transition-colors"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <AppIcon icon={MoreHorizontal} size="xl" className="text-[#636366] dark:text-[#98989D]" />
                        <span className="truncate">{t('more', 'More')}</span>
                      </span>
                      <AppIcon icon={ChevronRight} size="sm" rtlFlip className="text-[#636366] dark:text-[#98989D]" />
                    </button>
                  </div>
                ) : (
                  <div className="py-1.5">
                    <button
                      type="button"
                      onClick={() => setShowMoreMenuActions(false)}
                      className="w-full px-3.5 py-2 flex items-center gap-2 text-[14px] font-medium text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer border-b border-black/[0.06] dark:border-white/[0.08]"
                    >
                      <AppIcon icon={ArrowLeft} size="xs" rtlFlip className="text-[#0A84FF]" />
                      <span>{t('back', 'Back')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDeleteMessage(selectedMenuMessage);
                        setDeleteForEveryoneChecked(false);
                        closeMessageMenu();
                      }}
                      className="w-full px-4 py-2.5 flex items-center gap-3 text-[15px] leading-tight text-start text-[#FF3B30] cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] dark:active:bg-white/[0.09] transition-colors"
                    >
                      <AppIcon icon={Trash2} size="xl" className="text-[#FF3B30]" />
                      <span className="truncate">{t('delete', 'Delete')}</span>
                    </button>
                  </div>
                )}
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* ==================== EMOJI PICKER MODAL ==================== */}
      <InstagramEmojiPickerModal
        isOpen={showEmojiPicker}
        theme={currentUser.theme === 'light' ? 'light' : 'dark'}
        onClose={() => {
          setShowEmojiPicker(false);
          if (emojiPickerTarget === 'reaction') closeMessageMenu();
        }}
        onSelectReaction={(emoji) => {
          if (emojiPickerTarget === 'reaction' && selectedMenuMessage && activeConversation) {
            triggerHaptic('medium');
            onReactMessage(activeConversation.id, selectedMenuMessage.id, emoji);
          } else {
            setInputText((prev) => prev + emoji);
          }
          setShowEmojiPicker(false);
          closeMessageMenu();
        }}
        onQuickReactionsChange={(next) => setQuickReactions(next)}
      />

      {/* ==================== THEME PICKER SHEET ==================== */}
      <BottomSheet
        isOpen={isThemeSheetOpen}
        onClose={() => setIsThemeSheetOpen(false)}
        title={t('chat_theme', 'Chat Theme')}
      >
        <div className="px-4 py-3 space-y-2">
          {CHAT_THEMES.map((cfg) => {
            const isSelected = currentThemeName === cfg.name;
            return (
              <button
                key={cfg.id}
                type="button"
                onClick={() => {
                  setChatThemes((prev) => ({ ...prev, [activeConvId]: cfg.name }));
                  setIsThemeSheetOpen(false);
                  showToast(`${t('chat_theme', 'Chat Theme')}: ${cfg.name}`, { type: 'success', durationMs: 1800 });
                }}
                className="w-full p-3 rounded-2xl flex items-center justify-between bg-[#F2F2F7] dark:bg-[#2C2C2E] cursor-pointer ios-press"
              >
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-full ${cfg.preview}`} />
                  <span className="text-[16px] font-medium">{cfg.name}</span>
                </div>
                {isSelected && <AppIcon icon={Check} size="xl" weight="emphasis" className="text-[#0A84FF]" />}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* ==================== BUBBLE STYLE MODAL ==================== */}
      <TikTokBubbleStyleModal
        isOpen={isBubbleStyleModalOpen}
        onClose={() => setIsBubbleStyleModalOpen(false)}
        currentStyleId={globalBubbleStyle}
        isLight={currentUser.theme === 'light'}
        onSave={(newStyleId) => {
          setGlobalBubbleStyle(newStyleId);
          safeStorage.setItem('enmmoe_bubble_style', newStyleId);
          showToast(t('status_updated', 'Saved successfully'), { type: 'success', durationMs: 1800 });
        }}
      />

      {/* ==================== CHAT CONTROLS & DISAPPEARING MESSAGES ==================== */}
      <BottomSheet
        isOpen={isChatControlsOpen}
        onClose={() => setIsChatControlsOpen(false)}
        title={t('chat_controls', 'Chat Controls')}
      >
        <div className="px-4 py-3 space-y-5">
          <div className="rounded-[18px] bg-[#F2F2F7] dark:bg-[#2C2C2E] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            <div className="px-4 py-3 flex items-center justify-between">
              <div className="pr-3">
                <p className="text-[16px] font-medium">{t('read_receipts', 'Read Receipts')}</p>
                <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
                  Show people when you have seen their messages
                </p>
              </div>
              <Toggle
                checked={readReceipts}
                onChange={(val) => onUpdatePrivacy?.({ readReceiptsEnabled: val })}
                ariaLabel={t('read_receipts', 'Read Receipts')}
              />
            </div>

            <div className="px-4 py-3 flex items-center justify-between">
              <div className="pr-3">
                <p className="text-[16px] font-medium">{t('typing_indicators', 'Typing Indicators')}</p>
                <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
                  Show when you are actively typing
                </p>
              </div>
              <Toggle
                checked={typingIndicatorsEnabled}
                onChange={(val) => onUpdatePrivacy?.({ typingIndicatorsEnabled: val })}
                ariaLabel={t('typing_indicators', 'Typing Indicators')}
              />
            </div>
          </div>

          <div>
            <p className="text-[15px] font-semibold mb-1">{t('disappearing_messages', 'Disappearing Messages')}</p>
            <p className="text-[13px] text-[#636366] dark:text-[#98989D] mb-3">
              New messages in this chat clear automatically after the selected timer
            </p>
            <div className="grid grid-cols-4 gap-2">
              {(['off', '24h', '7d', '90d'] as const).map((opt) => {
                const selected = currentDisappearing === opt;
                const label =
                  opt === 'off'
                    ? t('off', 'Off')
                    : opt === '24h'
                    ? t('hours_24', '24 hours')
                    : opt === '7d'
                    ? t('days_7', '7 days')
                    : t('days_90', '90 days');
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      if (!activeConvId) return;
                      setDisappearingByConv((prev) => ({ ...prev, [activeConvId]: opt }));
                      showToast(`${t('disappearing_messages', 'Disappearing Messages')}: ${label}`, {
                        type: 'success',
                        durationMs: 1800,
                      });
                    }}
                    className={`py-2.5 rounded-full text-[14px] font-medium transition-colors cursor-pointer ios-press ${
                      selected
                        ? 'bg-[#0A84FF] text-white font-semibold'
                        : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-black dark:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* ==================== PRIVACY & ENCRYPTION SHEET ==================== */}
      <BottomSheet
        isOpen={isPrivacySheetOpen}
        onClose={() => setIsPrivacySheetOpen(false)}
        title={t('privacy_safety', 'Privacy & Safety')}
      >
        <div className="px-4 py-3 space-y-4">
          <div className="p-3.5 rounded-2xl bg-[#0A84FF]/12 flex items-start gap-3">
            <AppIcon icon={ShieldCheck} size="xl" className="text-[#0A84FF] mt-0.5" />
            <div>
              <p className="text-[15px] font-semibold text-[#0A84FF]">{t('privacy_moderation', 'Privacy & Moderation')}</p>
              <p className="text-[13px] text-[#636366] dark:text-[#98989D] mt-0.5 leading-relaxed">
                Manage blocking, reporting, and disappearing message controls for this conversation
              </p>
            </div>
          </div>

          <div className="rounded-[18px] bg-[#F2F2F7] dark:bg-[#2C2C2E] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setIsPrivacySheetOpen(false);
                if (isCurrentBlocked) {
                  setBlockedConvs((prev) => ({ ...prev, [activeConvId]: false }));
                  if (partner?.id) onToggleBlockUser?.(partner.id, false);
                  showToast(t('account_unblocked', 'Account unblocked'), { type: 'success' });
                } else {
                  setIsBlockDialogOpen(true);
                }
              }}
              className="w-full px-4 py-3.5 text-start text-[16px] text-black dark:text-white font-semibold cursor-pointer"
            >
              {isCurrentBlocked ? `${t('unblock', 'Unblock')} ${displayName}` : `${t('block', 'Block')} ${displayName}`}
            </button>
            <button
              type="button"
              onClick={() => {
                setReportTargetType('conversation');
                setReportTargetId(activeConvId);
                setIsPrivacySheetOpen(false);
                setIsReportSheetOpen(true);
              }}
              className="w-full px-4 py-3.5 text-start text-[16px] text-black dark:text-white font-semibold cursor-pointer"
            >
              {t('report_conversation', 'Report Conversation')}
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* ==================== NICKNAME SHEET ==================== */}
      <BottomSheet
        isOpen={isNicknameSheetOpen}
        onClose={() => setIsNicknameSheetOpen(false)}
        title={t('nickname', 'Nickname')}
      >
        <div className="px-4 py-3 space-y-4">
          <TextField
            label={`${t('nickname', 'Nickname')} · ${partner?.name || ''}`}
            value={tempNickname}
            onChange={(e) => setTempNickname(e.target.value)}
            placeholder={partner?.name || t('set_name', 'Set name')}
          />
          <div className="flex items-center gap-2.5">
            {customNickname && (
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  setNicknames((prev) => {
                    const next = { ...prev };
                    delete next[activeConvId];
                    return next;
                  });
                  setIsNicknameSheetOpen(false);
                  showToast(t('nickname_cleared', 'Nickname cleared'), { type: 'info' });
                }}
              >
                {t('reset', 'Reset')}
              </Button>
            )}
            <Button
              variant="primary"
              size="md"
              className="flex-1"
              onClick={() => {
                if (tempNickname.trim()) {
                  setNicknames((prev) => ({
                    ...prev,
                    [activeConvId]: tempNickname.trim(),
                  }));
                  showToast(t('nickname_saved', 'Nickname saved'), { type: 'success' });
                } else {
                  setNicknames((prev) => {
                    const next = { ...prev };
                    delete next[activeConvId];
                    return next;
                  });
                }
                setIsNicknameSheetOpen(false);
              }}
            >
              {t('save_nickname', 'Save Nickname')}
            </Button>
          </div>
        </div>
      </BottomSheet>

      {/* ==================== CREATE GROUP FULL-SCREEN ==================== */}
      <FullScreenScreen
        isOpen={isGroupCreateOpen}
        onClose={() => setIsGroupCreateOpen(false)}
        leftAction="close"
        title={t('new_group_chat', 'New Group Chat')}
        footer={
          <Button
            variant="primary"
            size="md"
            disabled={selectedGroupUsers.length === 0}
            className="w-full"
            onClick={() => {
              const title = newGroupName.trim() || 'Group Chat';
              if (onCreateGroupConversation) {
                onCreateGroupConversation(title, selectedGroupUsers);
                setIsGroupCreateOpen(false);
                setIsDetailsOpen(false);
                return;
              }
              const members = allConversations
                .map((c) => c.participants[0])
                .filter((p) => p && selectedGroupUsers.includes(p.id));
              const newGroup: SocialConversation = {
                id: `group-${Date.now()}`,
                type: 'group',
                title,
                participants: members.map((m) => ({
                  id: m!.id,
                  name: m!.name,
                  username: m!.username,
                  avatar: m!.avatar,
                  isOnline: m!.isOnline,
                })),
                unreadCount: 0,
                messages: [],
              };
              setExtraConvs((prev) => [newGroup, ...prev]);
              setIsGroupCreateOpen(false);
              setIsDetailsOpen(false);
              onSelectConversation(newGroup.id);
              showToast(`${title}`, { type: 'success' });
            }}
          >
            {t('create_group', 'Create Group')} ({selectedGroupUsers.length})
          </Button>
        }
      >
        <div className="px-4 py-4 space-y-4">
          <TextField
            label={t('group_name', 'Group Name')}
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder={t('example_group_placeholder', 'e.g. Weekend Readers')}
          />

          <div className="space-y-1">
            {allConversations
              .map((c) => c.participants[0])
              .filter((p, idx, self) => p && self.findIndex((s) => s?.id === p?.id) === idx)
              .map((contact) => {
                if (!contact) return null;
                const isSelected = selectedGroupUsers.includes(contact.id);
                return (
                  <button
                    key={contact.id}
                    type="button"
                    onClick={() =>
                      setSelectedGroupUsers((prev) =>
                        prev.includes(contact.id)
                          ? prev.filter((id) => id !== contact.id)
                          : [...prev, contact.id]
                      )
                    }
                    className="w-full p-2.5 rounded-2xl flex items-center justify-between hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E] cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar src={contact.avatar} name={contact.name} size="sm" />
                      <div className="text-start">
                        <p className="text-[15px] font-semibold">{contact.name}</p>
                        <p className="text-[13px] text-[#636366] dark:text-[#98989D]">@{contact.username}</p>
                      </div>
                    </div>
                    <div
                      className={`w-6 h-6 rounded-full border flex items-center justify-center ${
                        isSelected
                          ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                          : 'border-[#C7C7CC] dark:border-[#48484A]'
                      }`}
                    >
                      {isSelected && <AppIcon icon={Check} size="xs" weight="emphasis" />}
                    </div>
                  </button>
                );
              })}
          </div>
        </div>
      </FullScreenScreen>

      {/* ==================== REPORT CONVERSATION / MESSAGE SHEET ==================== */}
      <BottomSheet
        isOpen={isReportSheetOpen}
        onClose={() => setIsReportSheetOpen(false)}
        title={
          reportTargetType === 'message'
            ? t('report_message', 'Report Message')
            : t('report_conversation', 'Report Conversation')
        }
      >
        <div className="px-4 py-3 space-y-4">
          <p className="text-[15px] text-[#636366] dark:text-[#98989D]">
            Select a reason for submitting this report
          </p>
          <div className="space-y-1.5">
            {[
              'Harassment or bullying',
              'Spam or scam',
              'Inappropriate or explicit content',
              'Impersonation',
            ].map((reason) => (
              <button
                key={reason}
                type="button"
                onClick={() => setReportReason(reason)}
                className={`w-full px-4 py-3 rounded-2xl flex items-center justify-between text-[15px] cursor-pointer ${
                  reportReason === reason
                    ? 'bg-[#0A84FF]/10 text-[#0A84FF] font-semibold'
                    : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-black dark:text-white'
                }`}
              >
                <span>{reason}</span>
                {reportReason === reason && <AppIcon icon={Check} size="sm" weight="emphasis" />}
              </button>
            ))}
          </div>
          <Button
            variant="destructive"
            size="md"
            className="w-full"
            onClick={() => {
              onReportTarget?.(
                reportTargetType,
                reportTargetId || activeConvId,
                reportReason
              );
              setIsReportSheetOpen(false);
              showToast(t('report_submitted', 'Report submitted'), { type: 'success' });
            }}
          >
            {t('submit_report', 'Submit Report')}
          </Button>
        </div>
      </BottomSheet>

      {/* ==================== BLOCK CONFIRMATION DIALOG ==================== */}
      <Dialog
        isOpen={isBlockDialogOpen}
        onClose={() => setIsBlockDialogOpen(false)}
        title={`${t('block', 'Block')} ${displayName}?`}
        description="They will no longer be able to send you messages. You can unblock them anytime in conversation details."
        confirmLabel={t('block', 'Block')}
        destructive
        onConfirm={() => {
          if (activeConvId) {
            setBlockedConvs((prev) => ({ ...prev, [activeConvId]: true }));
            if (partner?.id) onToggleBlockUser?.(partner.id, true);
            showToast(`${displayName} · ${t('blocked', 'Blocked')}`, { type: 'info' });
          }
          setIsBlockDialogOpen(false);
        }}
      />

      {/* ==================== DELETE MESSAGE CONFIRMATION DIALOG ==================== */}
      <AnimatePresence>
        {pendingDeleteMessage && activeConversation && (
          <div
            data-testid="delete-message-dialog-backdrop"
            className="fixed inset-0 z-[70] flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={closeDeleteDialog}
              className="absolute inset-0 bg-black/35 dark:bg-black/65 backdrop-blur-[2px]"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-message-dialog-title"
              data-testid="delete-message-dialog"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="relative z-10 w-full max-w-[328px] rounded-[22px] bg-white dark:bg-[#1C1C1E] shadow-[0_16px_48px_rgba(0,0,0,0.22)] p-5 text-start"
            >
              <h3
                id="delete-message-dialog-title"
                className="text-[18px] font-semibold text-black dark:text-white tracking-tight"
              >
                {t('delete_message', 'Delete message')}
              </h3>
              <p className="text-[14px] text-[#636366] dark:text-[#98989D] mt-1.5 leading-snug">
                {t(
                  'delete_message_confirm_text',
                  'Are you sure you want to delete this message?'
                )}
              </p>

              {deleteDialogConfig.canDeleteForEveryone && deleteDialogConfig.alsoDeleteLabel ? (
                <button
                  id="delete-for-everyone-checkbox"
                  data-testid="delete-for-everyone-checkbox"
                  type="button"
                  role="checkbox"
                  aria-checked={deleteForEveryoneChecked}
                  disabled={isDeletingMessage}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!isDeletingMessage) {
                      setDeleteForEveryoneChecked((prev) => !prev);
                    }
                  }}
                  className="mt-4 w-full flex items-center gap-3 py-2 px-2 -mx-2 rounded-xl text-start cursor-pointer select-none hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:bg-black/[0.07] dark:active:bg-white/[0.09] transition-colors disabled:opacity-50"
                >
                  <span
                    aria-hidden="true"
                    className={`w-[22px] h-[22px] rounded-[6px] shrink-0 inline-flex items-center justify-center transition-colors ${
                      deleteForEveryoneChecked
                        ? 'bg-[#0A84FF] border-2 border-[#0A84FF]'
                        : 'border-2 border-[#C7C7CC] dark:border-[#636366] bg-white dark:bg-[#2C2C2E]'
                    }`}
                  >
                    {deleteForEveryoneChecked && (
                      <AppIcon icon={Check} size="xs" weight="emphasis" className="text-white" />
                    )}
                  </span>
                  <span className="text-[14px] font-medium text-black dark:text-white leading-snug">
                    {deleteDialogConfig.alsoDeleteLabel}
                  </span>
                </button>
              ) : (
                <div className="mt-4 space-y-1.5">
                  <div
                    id="delete-for-everyone-checkbox-disabled"
                    data-testid="delete-for-everyone-checkbox-disabled"
                    role="checkbox"
                    aria-checked="false"
                    aria-disabled="true"
                    className="flex items-center gap-3 py-1 opacity-55 cursor-not-allowed select-none"
                  >
                    <span
                      aria-hidden="true"
                      className="w-[22px] h-[22px] rounded-[6px] border-2 border-[#C7C7CC] dark:border-[#48484A] bg-[#F2F2F7] dark:bg-[#2C2C2E] shrink-0 inline-flex items-center justify-center text-[#636366] dark:text-[#98989D]"
                    >
                      <AppIcon icon={Lock} size={12} weight="medium" />
                    </span>
                    <span className="text-[14px] font-medium text-black dark:text-white leading-snug">
                      {deleteDialogConfig.isGroup
                        ? t('also_delete_for_everyone', 'Also delete for everyone')
                        : `${t('also_delete_for', 'Also delete for')} ${deleteDialogConfig.recipientName}`}
                    </span>
                  </div>
                  <p className="text-[12px] text-[#636366] dark:text-[#98989D] leading-snug pl-[34px]">
                    {t(
                      'only_sender_can_delete_everyone',
                      'Only messages you sent can be deleted for others'
                    )}
                  </p>
                </div>
              )}

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeDeleteDialog}
                  disabled={isDeletingMessage}
                  className="px-4 py-2 rounded-full text-[15px] font-medium text-[#0A84FF] hover:bg-[#0A84FF]/8 active:bg-[#0A84FF]/12 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {t('cancel', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteMessage}
                  disabled={isDeletingMessage}
                  className="px-4 py-2 rounded-full text-[15px] font-semibold text-[#FF3B30] hover:bg-[#FF3B30]/10 active:bg-[#FF3B30]/15 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isDeletingMessage ? t('deleting', 'Deleting...') : t('delete', 'Delete')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== PARTNER PROFILE MODAL ==================== */}
      <AnimatePresence>
        {isProfileOverviewOpen && (inspectedUser || activeConversation?.participants[0]) && (
          <UserProfileModal
            isOpen={isProfileOverviewOpen}
            onClose={() => {
              setIsProfileOverviewOpen(false);
              setInspectedUser(null);
            }}
            currentUser={currentUser}
            user={(() => {
              const target = inspectedUser || activeConversation!.participants[0];
              const fullCreator = creators.find((c) => c.id === target.id);
              return {
                ...fullCreator,
                ...target,
                id: target.id,
                name: target.name || fullCreator?.name || displayName,
                username: target.username || fullCreator?.username || 'creator',
                avatar: target.avatar || fullCreator?.avatar || '',
                isVerified: target.isVerified ?? fullCreator?.isVerified,
                isPremium: Boolean(target.isVerified ?? fullCreator?.isVerified),
                bio: (target as any).bio ?? fullCreator?.bio,
                followersCount: (target as any).followersCount ?? fullCreator?.followersCount ?? 0,
                followingCount: (target as any).followingCount ?? fullCreator?.followingCount ?? 0,
                postsCount: (target as any).postsCount ?? fullCreator?.postsCount ?? 0,
                likesCount: (target as any).likesCount ?? fullCreator?.likesCount ?? 0,
                storiesReadCount: (target as any).storiesReadCount ?? fullCreator?.storiesReadCount,
                achievementsCount: (target as any).achievementsCount ?? fullCreator?.achievementsCount,
              };
            })()}
            creators={creators}
            onOpenUserProfile={onOpenUserProfile}
            isFollowing={
              onToggleFollow
                ? (currentUser.followingIds || []).includes(
                    (inspectedUser || activeConversation!.participants[0]).id
                  )
                : followedUserIds.includes(
                    (inspectedUser || activeConversation!.participants[0]).id
                  )
            }
            onToggleFollow={(id) => {
              if (onToggleFollow) {
                onToggleFollow(id);
              } else {
                setFollowedUserIds((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                );
              }
            }}
            onSendMessage={() => {
              setIsProfileOverviewOpen(false);
              setIsDetailsOpen(false);
              setInspectedUser(null);
            }}
            onUpdateUser={onUpdatePrivacy}
            onToggleBlockUser={onToggleBlockUser}
            onReportAccount={(targetUserId, reason) => {
              onReportTarget?.('account', targetUserId, reason);
            }}
            isLight={currentUser.theme === 'light'}
          />
        )}
      </AnimatePresence>

      {/* ==================== WHO CAN MESSAGE YOU SHEET ==================== */}
      <BottomSheet
        isOpen={isMessageControlsSheetOpen}
        onClose={() => setIsMessageControlsSheetOpen(false)}
        title={t('who_can_message_you', 'Who can message you')}
      >
        <div className="px-4 py-3 space-y-2.5">
          <p className="text-[13px] text-[#636366] dark:text-[#98989D] leading-relaxed pb-1">
            {t(
              'message_controls_desc',
              'Choose whether new people can send you message requests or if only people you follow can reach your inbox.'
            )}
          </p>
          {[
            {
              id: 'everyone' as const,
              title: t('everyone', 'Everyone'),
              desc: t('msg_everyone_desc', 'Receive message requests from anyone on enmmoe'),
            },
            {
              id: 'following' as const,
              title: t('people_you_follow', 'People you follow'),
              desc: t('msg_following_desc', 'Filter messages from others into your requests folder'),
            },
            {
              id: 'nobody' as const,
              title: t('dont_receive_requests', "Don't receive requests"),
              desc: t('msg_nobody_desc', 'Stop new message requests from people you do not chat with'),
            },
          ].map((opt) => {
            const currentSetting = currentUser.allowMessagesFrom || 'everyone';
            const isSelected = currentSetting === opt.id;
            return (
              <button
                key={opt.id}
                data-testid={`message-control-option-${opt.id}`}
                type="button"
                onClick={() => {
                  onUpdatePrivacy?.({ allowMessagesFrom: opt.id });
                  setIsMessageControlsSheetOpen(false);
                  showToast(t('status_updated', 'Message preferences updated'), {
                    type: 'success',
                  });
                }}
                className="w-full p-3.5 rounded-2xl flex items-center justify-between gap-3 text-start bg-[#F2F2F7] dark:bg-[#2C2C2E] cursor-pointer ios-press"
              >
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-black dark:text-white">{opt.title}</p>
                  <p className="text-[13px] text-[#636366] dark:text-[#98989D] mt-0.5 leading-snug">{opt.desc}</p>
                </div>
                <div
                  className={`w-6 h-6 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors ${
                    isSelected
                      ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                      : 'border-[#C7C7CC] dark:border-[#636366]'
                  }`}
                >
                  {isSelected && <AppIcon icon={Check} size="xs" weight="emphasis" />}
                </div>
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* ==================== DELETE MESSAGE REQUESTS CONFIRMATION DIALOG ==================== */}
      <AnimatePresence>
        {deleteRequestsConfirm && (
          <div
            data-testid="delete-requests-dialog-backdrop"
            className="fixed inset-0 z-[70] flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={() => {
                if (!isDeletingRequests) setDeleteRequestsConfirm(null);
              }}
              className="absolute inset-0 bg-black/35 dark:bg-black/65 backdrop-blur-[2px]"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-requests-dialog-title"
              data-testid="delete-requests-dialog"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="relative z-10 w-full max-w-[320px] rounded-[22px] bg-white dark:bg-[#1C1C1E] shadow-[0_16px_48px_rgba(0,0,0,0.22)] p-5 text-start"
            >
              <h3
                id="delete-requests-dialog-title"
                className="text-[18px] font-semibold text-black dark:text-white tracking-tight"
              >
                {deleteRequestsConfirm.ids?.length
                  ? t('delete_selected_requests', 'Delete {count} requests?', { count: deleteRequestsConfirm.ids.length })
                  : deleteRequestsConfirm.scope === 'spam'
                  ? t('delete_all_spam', 'Delete all spam?')
                  : t('delete_all_requests', 'Delete all requests?')}
              </h3>
              <p className="text-[14px] text-[#636366] dark:text-[#98989D] mt-1.5 leading-snug">
                {t(
                  'delete_all_requests_desc',
                  'These message requests will be permanently deleted from your inbox'
                )}
              </p>

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  data-testid="delete-requests-cancel-btn"
                  disabled={isDeletingRequests}
                  onClick={() => setDeleteRequestsConfirm(null)}
                  className="px-4 py-2 rounded-full text-[15px] font-medium text-[#0A84FF] hover:bg-[#0A84FF]/8 active:bg-[#0A84FF]/12 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {t('cancel', 'Cancel')}
                </button>
                <button
                  type="button"
                  data-testid="delete-requests-confirm-btn"
                  disabled={isDeletingRequests}
                  onClick={async () => {
                    if (isDeletingRequests) return;
                    setIsDeletingRequests(true);
                    try {
                      if (onDeleteRequests) {
                        await onDeleteRequests(
                          deleteRequestsConfirm.scope,
                          deleteRequestsConfirm.ids
                        );
                      } else if (onRequestAction) {
                        const targetIds =
                          deleteRequestsConfirm.ids ||
                          (deleteRequestsConfirm.scope === 'spam'
                            ? spamConversations.map((c) => c.id)
                            : requestConversations.map((c) => c.id));
                        targetIds.forEach((id) => onRequestAction(id, 'decline'));
                      }
                      setSelectedRequestIds([]);
                      setIsEditRequestsMode(false);
                      setDeleteRequestsConfirm(null);
                      showToast(t('requests_deleted', 'Message requests deleted'), { type: 'info' });
                    } finally {
                      setIsDeletingRequests(false);
                    }
                  }}
                  className="px-4 py-2 rounded-full text-[15px] font-semibold text-[#FF3B30] hover:bg-[#FF3B30]/10 active:bg-[#FF3B30]/15 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isDeletingRequests
                    ? t('deleting', 'Deleting...')
                    : deleteRequestsConfirm.ids?.length
                    ? t('delete', 'Delete')
                    : t('delete_all', 'Delete All')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== UNIFIED STREAK PET CARD & REWARDS SHEET ==================== */}
      <ChatStreakDetailSheet
        isOpen={Boolean(streakDetailConv)}
        onClose={() => setStreakDetailConv(null)}
        conversation={
          streakDetailConv
            ? allConversations.find((c) => c.id === streakDetailConv.id) || streakDetailConv
            : null
        }
        currentUser={currentUser}
        showCompanionInChat={
          streakDetailConv ? !minimizedCompanionByConv[streakDetailConv.id] : true
        }
        onToggleShowCompanionInChat={
          streakDetailConv
            ? (enabled) =>
                setMinimizedCompanionByConv((prev) => ({
                  ...prev,
                  [streakDetailConv.id]: !enabled,
                }))
            : undefined
        }
        onToggleChatStreakNotifs={
          onUpdatePrivacy
            ? (enabled) => onUpdatePrivacy({ chatStreakNotifs: enabled })
            : undefined
        }
        onToggleShowStreakBadges={
          onUpdatePrivacy
            ? (enabled) => onUpdatePrivacy({ showStreakBadges: enabled })
            : undefined
        }
        onPetInteract={onInteractWithPet}
      />

      {/* ==================== MINIMAL COMPANION INTERACTION SHEET ==================== */}
      <ConversationCompanionSheet
        isOpen={Boolean(companionDetailConv)}
        onClose={() => setCompanionDetailConv(null)}
        conversation={
          companionDetailConv
            ? allConversations.find((c) => c.id === companionDetailConv.id) || companionDetailConv
            : null
        }
        currentUser={currentUser}
        externalReactionNonce={companionRemotePulse.nonce}
        onInteract={onInteractWithPet}
      />
    </div>
  );
});
