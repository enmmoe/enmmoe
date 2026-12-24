import {
  ChatPetAccessoryId,
  ChatPetState,
  ChatStreakState,
  CompanionPetAccessoryId,
  CompanionPetSpecies,
  ConversationCompanionState,
  ReadingStreakState,
  ReportItem,
  SocialConversation,
  SocialMessage,
  Story,
  StoryHighlight,
  User,
} from '../types';

export interface BootstrapResponse {
  success: boolean;
  user?: AuthUserSummary;
  privacy?: Partial<User>;
  readingStreak?: ReadingStreakState;
  onlineUserIds: string[];
  conversations: SocialConversation[];
  stories: Story[];
  archiveStories: Story[];
  highlights: StoryHighlight[];
}

export interface ProfileVisitorItem {
  id: string;
  name: string;
  username: string;
  avatar: string;
  isVerified: boolean;
  lastViewedAt: number;
}

export interface ProfileViewsResponse {
  success: boolean;
  enabled: boolean;
  retentionDays: number;
  totalVisitors: number;
  visitors: ProfileVisitorItem[];
}

export const IS_PRODUCTION_BUILD =
  typeof import.meta !== 'undefined' && Boolean(import.meta.env?.PROD);

export const SESSION_EXPIRED_EVENT = 'enmmoe:session-expired';

// Active authenticated user ID kept strictly in JS memory (session token stays in HttpOnly cookie).
let authenticatedUserId: string | null = null;
let pendingDevSessionPromise: Promise<string | null> | null = null;

export function setAuthenticatedUserId(userId: string | null): void {
  authenticatedUserId = userId && userId.trim() ? userId.trim() : null;
}

export function getAuthenticatedUserId(): string | null {
  return authenticatedUserId;
}

export function hasAuthenticatedSession(): boolean {
  return Boolean(authenticatedUserId);
}

export function clearAuthSession(): void {
  authenticatedUserId = null;
}

export interface AuthUserSummary {
  id: string;
  name: string;
  username: string;
  email?: string;
  avatar?: string;
  bio?: string;
  isVerified?: boolean;
  isPremium?: boolean;
  isEmailVerified?: boolean;
  role: 'user' | 'admin';
}

export interface AuthSessionResponse {
  success: boolean;
  user: AuthUserSummary;
  expiresAt: number;
  previewOnly?: boolean;
}

export interface TelegramOnboardingProfile {
  firstName: string;
  lastName?: string;
  suggestedName: string;
  suggestedUsername?: string;
  avatar?: string;
  languageCode?: string;
}

export type TelegramAuthResponse =
  | {
      success: true;
      user: AuthUserSummary;
      expiresAt: number;
      isNewAccount?: boolean;
    }
  | {
      success: false;
      requiresRegistration: true;
      requiresAgeVerification: true;
      telegramProfile: TelegramOnboardingProfile;
    };

const PRODUCTION_RENDER_API_ORIGIN = 'https://enmmoe.onrender.com';

function computeApiBaseUrl(): string {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim().replace(/\/+$/, '')
      : '';
  if (configured) return configured;
  if (typeof window !== 'undefined' && IS_PRODUCTION_BUILD) {
    const host = window.location.hostname.toLowerCase();
    if (host === 'enmmoe.vercel.app' || (host.endsWith('.vercel.app') && host.includes('enmmoe'))) {
      return PRODUCTION_RENDER_API_ORIGIN;
    }
  }
  return '';
}

const RAW_API_BASE_URL = computeApiBaseUrl();

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return RAW_API_BASE_URL ? `${RAW_API_BASE_URL}${normalizedPath}` : normalizedPath;
}

export function getWebSocketUrl(): string {
  if (RAW_API_BASE_URL) {
    try {
      const parsed = new URL(RAW_API_BASE_URL);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}`;
    } catch {
      // Fall back to same-origin below
    }
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}`;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiFetch(
  path: string,
  options: RequestInit & { suppressSessionExpired?: boolean } = {}
): Promise<Response> {
  const { suppressSessionExpired, headers: rawHeaders, ...rest } = options;
  const headers = new Headers(rawHeaders || {});
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'enmmoe');
  }
  const res = await fetch(resolveApiUrl(path), {
    ...rest,
    headers,
    credentials: 'include',
  });
  if (
    res.status === 401 &&
    !suppressSessionExpired &&
    authenticatedUserId &&
    typeof window !== 'undefined'
  ) {
    authenticatedUserId = null;
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  }
  return res;
}

export async function ensureAuthSession(userId: string): Promise<string | null> {
  if (!userId) return null;
  if (authenticatedUserId === userId) return authenticatedUserId;
  if (IS_PRODUCTION_BUILD) return null;
  if (pendingDevSessionPromise) return pendingDevSessionPromise;
  pendingDevSessionPromise = (async () => {
    try {
      const res = await apiFetch('/api/auth/dev-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
        suppressSessionExpired: true,
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      if (data?.user?.id && typeof data.user.id === 'string') {
        authenticatedUserId = data.user.id;
        return authenticatedUserId;
      }
      return null;
    } catch {
      return null;
    } finally {
      pendingDevSessionPromise = null;
    }
  })();
  return pendingDevSessionPromise;
}

async function apiJson<T>(
  url: string,
  options?: RequestInit & { suppressSessionExpired?: boolean }
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {}),
  };
  const res = await apiFetch(url, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const authApi = {
  register: async (payload: {
    name: string;
    username: string;
    email: string;
    emailVerificationToken: string;
    password: string;
    avatar?: string;
    bio?: string;
  }) => {
    const res = await apiJson<AuthSessionResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
      suppressSessionExpired: true,
    });
    if (res.user?.id) setAuthenticatedUserId(res.user.id);
    return res;
  },

  login: async (payload: { identifier: string; password: string }) => {
    const res = await apiJson<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      suppressSessionExpired: true,
    });
    if (res.user?.id) setAuthenticatedUserId(res.user.id);
    return res;
  },

  claim: async (payload: { userId: string; password: string; email?: string }) => {
    const res = await apiJson<AuthSessionResponse>('/api/auth/claim', {
      method: 'POST',
      body: JSON.stringify(payload),
      suppressSessionExpired: true,
    });
    if (res.user?.id) setAuthenticatedUserId(res.user.id);
    return res;
  },

  logout: async () => {
    try {
      await apiJson<{ success: boolean }>('/api/auth/logout', {
        method: 'POST',
        suppressSessionExpired: true,
      });
    } finally {
      clearAuthSession();
    }
  },

  me: async () => {
    try {
      const res = await apiJson<{ success: boolean; user: AuthUserSummary; expiresAt?: number }>(
        '/api/auth/me',
        { suppressSessionExpired: true }
      );
      if (res.success && res.user?.id) {
        setAuthenticatedUserId(res.user.id);
      } else {
        clearAuthSession();
      }
      return res;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearAuthSession();
      }
      throw err;
    }
  },

  telegram: async (payload: {
    initData: string;
    birthDate?: string;
    name?: string;
    username?: string;
  }): Promise<TelegramAuthResponse> => {
    const res = await apiJson<TelegramAuthResponse>('/api/auth/telegram', {
      method: 'POST',
      body: JSON.stringify(payload),
      suppressSessionExpired: true,
    });
    if (res.success && res.user?.id) {
      setAuthenticatedUserId(res.user.id);
    }
    return res;
  },
};

export const socialApi = {
  bootstrap: (userId: string) =>
    apiJson<BootstrapResponse>(`/api/social/bootstrap?userId=${encodeURIComponent(userId)}`),

  updatePrivacy: (
    userId: string,
    updates: Partial<User> & {
      name?: string;
      username?: string;
      avatar?: string;
      bio?: string;
      isVerified?: boolean;
    }
  ) =>
    apiJson<{ success: boolean; privacy: Partial<User> }>('/api/users/privacy', {
      method: 'POST',
      body: JSON.stringify({ userId, ...updates }),
    }),

  createOrGetConversation: (payload: {
    userId: string;
    targetUserId?: string;
    targetUserData?: Partial<User>;
    title?: string;
    participantIds?: string[];
  }) =>
    apiJson<{ success: boolean; conversation: SocialConversation }>('/api/messages/conversation', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  sendMessage: (payload: {
    conversationId: string;
    senderId: string;
    senderName: string;
    senderUsername: string;
    senderAvatar: string;
    text: string;
    mediaType?: SocialMessage['mediaType'];
    mediaUrl?: string;
    voiceDuration?: number;
    replyTo?: SocialMessage['replyTo'];
    storyReply?: SocialMessage['storyReply'];
    isForwarded?: boolean;
    forwardedFrom?: SocialMessage['forwardedFrom'];
    bubbleStyle?: string;
    clientDateKey?: string;
  }) =>
    apiJson<{
      success: boolean;
      message: SocialMessage;
      chatStreak?: ChatStreakState;
      petState?: ChatPetState;
      streakExtendedToday?: boolean;
      xpGained?: number;
      leveledUp?: boolean;
    }>('/api/messages/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  interactWithChatPet: (payload: {
    conversationId: string;
    userId: string;
    action: 'pet' | 'equip' | 'rename';
    accessoryId?: ChatPetAccessoryId;
    name?: string;
  }) =>
    apiJson<{
      success: boolean;
      petState: ChatPetState;
    }>('/api/messages/pet/interact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  interactWithCompanionPet: (payload: {
    conversationId: string;
    userId: string;
    action: 'pat' | 'feed' | 'play' | 'nap' | 'equip' | 'rename' | 'species';
    accessoryId?: CompanionPetAccessoryId;
    name?: string;
    species?: CompanionPetSpecies;
    clientDateKey?: string;
  }) =>
    apiJson<{
      success: boolean;
      companionPet: ConversationCompanionState;
      xpGained?: number;
      leveledUp?: boolean;
    }>('/api/messages/companion/interact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  markConversationRead: (conversationId: string, readerId: string) =>
    apiJson<{ success: boolean; receiptVisible: boolean; seenAt: number }>('/api/messages/read', {
      method: 'POST',
      body: JSON.stringify({ conversationId, readerId }),
    }),

  reactMessage: (conversationId: string, messageId: string, userId: string, emoji: string) =>
    apiJson<{ success: boolean; reactions: Record<string, string> }>('/api/messages/react', {
      method: 'POST',
      body: JSON.stringify({ conversationId, messageId, userId, emoji }),
    }),

  pinMessage: (conversationId: string, messageId: string, userId: string, pinned: boolean) =>
    apiJson<{
      success: boolean;
      messageId: string;
      isPinned: boolean;
      pinnedBy?: string;
      pinnedAt?: number;
    }>('/api/messages/pin', {
      method: 'POST',
      body: JSON.stringify({ conversationId, messageId, userId, pinned }),
    }),

  recordReadingStreak: (payload: {
    userId: string;
    webtoonId?: string;
    episodeId?: string;
    dateKey?: string;
    deltaSeconds?: number;
  }) =>
    apiJson<{
      success: boolean;
      readingStreak: ReadingStreakState;
      streakExtendedToday?: boolean;
    }>('/api/streaks/reading', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  restoreReadingStreak: (payload: { userId: string; dateKey: string }) =>
    apiJson<{
      success: boolean;
      readingStreak: ReadingStreakState;
    }>('/api/streaks/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteMessage: (
    conversationId: string,
    messageId: string,
    userId: string,
    mode: 'delete_for_everyone' | 'delete_for_me' | 'unsend' = 'delete_for_me'
  ) =>
    apiJson<{
      success: boolean;
      messageId: string;
      mode?: 'delete_for_everyone' | 'delete_for_me' | 'unsend';
      deletedForEveryone?: boolean;
    }>(
      `/api/messages/${encodeURIComponent(conversationId)}/${encodeURIComponent(messageId)}?userId=${encodeURIComponent(userId)}&mode=${mode}`,
      { method: 'DELETE' }
    ),

  handleRequestAction: (
    conversationId: string,
    userId: string,
    action: 'accept' | 'decline' | 'block' | 'spam' | 'restore'
  ) =>
    apiJson<{ success: boolean; conversation?: SocialConversation; blockedUserId?: string }>(
      '/api/messages/request-action',
      {
        method: 'POST',
        body: JSON.stringify({ conversationId, userId, action }),
      }
    ),

  deleteMessageRequests: (payload: {
    userId: string;
    scope?: 'requests' | 'spam';
    conversationIds?: string[];
  }) =>
    apiJson<{ success: boolean; deletedIds: string[] }>('/api/messages/requests/delete-all', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleBlockUser: (userId: string, targetUserId: string, block: boolean) =>
    apiJson<{ success: boolean; blockedUserIds: string[] }>('/api/messages/block', {
      method: 'POST',
      body: JSON.stringify({ userId, targetUserId, block }),
    }),

  createStory: (payload: Partial<Story> & { authorId: string; saveToArchive?: boolean }) =>
    apiJson<{ success: boolean; story: Story; deduplicated?: boolean }>('/api/stories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStory: (
    storyId: string,
    payload: {
      userId: string;
      caption?: string;
      location?: string;
      audience?: Story['audience'];
      hiddenFromIds?: string[];
      replyPermission?: Story['replyPermission'];
    }
  ) =>
    apiJson<{ success: boolean; story: Story }>(`/api/stories/${encodeURIComponent(storyId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteStory: (storyId: string, userId: string) =>
    apiJson<{ success: boolean; deletedId: string }>(
      `/api/stories/${encodeURIComponent(storyId)}?userId=${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    ),

  viewStory: (storyId: string, viewer: { userId: string; name: string; username: string; avatar: string }) =>
    apiJson<{ success: boolean; story: Story }>(`/api/stories/${encodeURIComponent(storyId)}/view`, {
      method: 'POST',
      body: JSON.stringify(viewer),
    }),

  likeStory: (storyId: string, viewer: { userId: string; name: string; username: string; avatar: string }) =>
    apiJson<{ success: boolean; likesCount: number; liked: boolean; likedByIds: string[] }>(
      `/api/stories/${encodeURIComponent(storyId)}/like`,
      {
        method: 'POST',
        body: JSON.stringify(viewer),
      }
    ),

  reactStory: (
    storyId: string,
    payload: { userId: string; emoji: string; name: string; username: string; avatar: string }
  ) =>
    apiJson<{ success: boolean; reactions: { userId: string; emoji: string }[] }>(
      `/api/stories/${encodeURIComponent(storyId)}/react`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  voteStoryPoll: (storyId: string, userId: string, option: 'A' | 'B') =>
    apiJson<{ success: boolean; poll: Story['poll'] }>(
      `/api/stories/${encodeURIComponent(storyId)}/poll`,
      {
        method: 'POST',
        body: JSON.stringify({ userId, option }),
      }
    ),

  answerStoryQuestion: (
    storyId: string,
    payload: {
      stickerId: string;
      userId: string;
      name: string;
      username: string;
      avatar: string;
      answer: string;
    }
  ) =>
    apiJson<{ success: boolean; responses: any[] }>(
      `/api/stories/${encodeURIComponent(storyId)}/question`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  interactStorySticker: (
    storyId: string,
    payload: { stickerId: string; userId: string; sliderValue?: number; toggleReminder?: boolean }
  ) =>
    apiJson<{ success: boolean; sliderValues?: Record<string, number>; reminderUserIds?: string[] }>(
      `/api/stories/${encodeURIComponent(storyId)}/sticker-interact`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  replyToStory: (
    storyId: string,
    payload: {
      senderId: string;
      senderName: string;
      senderUsername: string;
      senderAvatar: string;
      replyText: string;
      clientDateKey?: string;
    }
  ) =>
    apiJson<{
      success: boolean;
      conversationId: string;
      message: SocialMessage;
      chatStreak?: ChatStreakState;
      petState?: ChatPetState;
      streakExtendedToday?: boolean;
      xpGained?: number;
      leveledUp?: boolean;
    }>(
      `/api/stories/${encodeURIComponent(storyId)}/reply`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getArchive: (userId: string) =>
    apiJson<{ success: boolean; archiveStories: Story[] }>(
      `/api/stories/archive?userId=${encodeURIComponent(userId)}`
    ),

  createHighlight: (payload: { ownerId: string; title: string; coverImage: string; storyIds: string[] }) =>
    apiJson<{ success: boolean; highlight: StoryHighlight }>('/api/highlights', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateHighlight: (
    highlightId: string,
    payload: { ownerId: string; title?: string; coverImage?: string; storyIds?: string[] }
  ) =>
    apiJson<{ success: boolean; highlight: StoryHighlight }>(
      `/api/highlights/${encodeURIComponent(highlightId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteHighlight: (highlightId: string, userId: string) =>
    apiJson<{ success: boolean; deletedId: string }>(
      `/api/highlights/${encodeURIComponent(highlightId)}?userId=${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    ),

  submitReport: (payload: {
    reporterId: string;
    targetType: ReportItem['targetType'];
    targetId: string;
    reason: string;
    notes?: string;
  }) =>
    apiJson<{ success: boolean; report: ReportItem }>('/api/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordProfileView: (profileId: string) =>
    apiJson<{ success: boolean; recorded: boolean; reason?: string; lastViewedAt?: number }>(
      `/api/profiles/${encodeURIComponent(profileId)}/view`,
      { method: 'POST' }
    ),

  getProfileViews: () => apiJson<ProfileViewsResponse>('/api/profiles/views'),

  searchUsers: async (q: string, limit: number = 20): Promise<Array<{
    id: string;
    name: string;
    username: string;
    avatar: string;
    bio?: string;
    isVerified: boolean;
    isPremium: boolean;
    followersCount: number;
  }>> => {
    const res = await apiJson<{ success: boolean; users: Array<{
      id: string;
      name: string;
      username: string;
      avatar: string;
      bio?: string;
      isVerified: boolean;
      isPremium: boolean;
      followersCount: number;
    }> }>(`/api/users/search?q=${encodeURIComponent(q)}&limit=${limit}`);
    return Array.isArray(res?.users) ? res.users : [];
  },
};

