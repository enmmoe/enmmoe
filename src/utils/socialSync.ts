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

const PROFILE_VIEWS_CACHE_TTL_MS = 60_000;
const USER_SEARCH_CACHE_TTL_MS = 60_000;
const USER_SEARCH_CACHE_MAX_ENTRIES = 50;

export type UserSearchResultItem = {
  id: string;
  name: string;
  username: string;
  avatar: string;
  bio?: string;
  isVerified: boolean;
  isPremium: boolean;
  followersCount: number;
};

const inFlightBootstrapMap = new Map<string, Promise<BootstrapResponse>>();
let profileViewsCache: {
  userId: string;
  data: ProfileViewsResponse;
  updatedAt: number;
} | null = null;
const inFlightProfileViewsMap = new Map<string, Promise<ProfileViewsResponse>>();
const userSearchCache = new Map<
  string,
  { results: UserSearchResultItem[]; updatedAt: number }
>();
const inFlightUserSearchMap = new Map<string, Promise<UserSearchResultItem[]>>();

export function clearSocialCaches(): void {
  inFlightBootstrapMap.clear();
  profileViewsCache = null;
  inFlightProfileViewsMap.clear();
  userSearchCache.clear();
  inFlightUserSearchMap.clear();
}

export function setAuthenticatedUserId(userId: string | null): void {
  const next = userId && userId.trim() ? userId.trim() : null;
  if (next !== authenticatedUserId) {
    clearSocialCaches();
  }
  authenticatedUserId = next;
}

export function getAuthenticatedUserId(): string | null {
  return authenticatedUserId;
}

export function hasAuthenticatedSession(): boolean {
  return Boolean(authenticatedUserId);
}

export function clearAuthSession(): void {
  authenticatedUserId = null;
  clearSocialCaches();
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

export const DEFAULT_API_TIMEOUT_MS = 75_000;

export type ApiErrorReason = 'timeout' | 'aborted' | 'network' | 'http';

export type ApiRequestOptions = RequestInit & {
  suppressSessionExpired?: boolean;
  timeoutMs?: number;
};

export class ApiError extends Error {
  status: number;
  reason: ApiErrorReason;
  constructor(message: string, status: number, reason: ApiErrorReason = 'http') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.reason = reason;
  }
}

export function isAuthExpiredError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

export function isRetryableNetworkError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.reason === 'timeout' || err.reason === 'network' || err.status >= 500)
  );
}

export const API_SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'X-Requested-With': 'enmmoe',
});

export function applyApiSecurityHeaders(
  setHeader: (name: string, value: string) => void,
  hasHeader?: (name: string) => boolean
): void {
  for (const [name, value] of Object.entries(API_SECURITY_HEADERS)) {
    if (!hasHeader || !hasHeader(name)) {
      setHeader(name, value);
    }
  }
}

export function handleApiUnauthorized(
  status: number,
  suppressSessionExpired?: boolean
): void {
  if (
    status === 401 &&
    !suppressSessionExpired &&
    authenticatedUserId &&
    typeof window !== 'undefined'
  ) {
    authenticatedUserId = null;
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  }
}

function resolveApiTimeoutMs(timeoutMs?: number): number {
  if (typeof timeoutMs === 'number' && Number.isFinite(timeoutMs)) {
    return timeoutMs > 0 ? timeoutMs : 0;
  }
  return DEFAULT_API_TIMEOUT_MS;
}

function createRequestAbortScope(
  callerSignal: AbortSignal | null | undefined,
  timeoutMs?: number
): {
  signal: AbortSignal;
  wasTimedOut: () => boolean;
  wasCallerAborted: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;
  let callerAborted = false;
  const resolvedTimeoutMs = resolveApiTimeoutMs(timeoutMs);

  let timerId: ReturnType<typeof setTimeout> | null = null;
  const clearTimer = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const onCallerAbort = () => {
    callerAborted = true;
    clearTimer();
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      callerAborted = true;
      controller.abort(callerSignal.reason);
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  if (!callerAborted && resolvedTimeoutMs > 0) {
    timerId = setTimeout(() => {
      timerId = null;
      timedOut = true;
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
      controller.abort();
    }, resolvedTimeoutMs);
  }

  const cleanup = () => {
    clearTimer();
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  };

  return {
    signal: controller.signal,
    wasTimedOut: () => timedOut,
    wasCallerAborted: () => callerAborted,
    cleanup,
  };
}

function normalizeFetchFailure(
  err: unknown,
  scope: { wasTimedOut: () => boolean; wasCallerAborted: () => boolean }
): ApiError {
  if (err instanceof ApiError) return err;
  if (scope.wasTimedOut()) {
    return new ApiError(
      'Request timed out. The server may still be waking up. Please try again.',
      0,
      'timeout'
    );
  }
  if (scope.wasCallerAborted()) {
    return new ApiError('Request was cancelled.', 0, 'aborted');
  }
  return new ApiError(
    'Network error. Please check your connection and try again.',
    0,
    'network'
  );
}

function raceWithAbortScope<T>(
  operation: () => Promise<T>,
  scope: {
    signal: AbortSignal;
    wasTimedOut: () => boolean;
    wasCallerAborted: () => boolean;
    cleanup: () => void;
  },
  options?: { cleanupAfter?: boolean }
): Promise<T> {
  const shouldCleanup = options?.cleanupAfter !== false;
  if (scope.wasTimedOut() || scope.wasCallerAborted()) {
    if (shouldCleanup) scope.cleanup();
    return Promise.reject(normalizeFetchFailure(new Error('aborted_before_body'), scope));
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      scope.signal.removeEventListener('abort', onAbort);
      if (shouldCleanup) scope.cleanup();
      reject(normalizeFetchFailure(new Error('aborted_during_body'), scope));
    };
    scope.signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve()
      .then(operation)
      .then(
        (value) => {
          if (settled) return;
          settled = true;
          scope.signal.removeEventListener('abort', onAbort);
          if (shouldCleanup) scope.cleanup();
          if (scope.wasTimedOut() || scope.wasCallerAborted()) {
            reject(normalizeFetchFailure(new Error('aborted_after_body'), scope));
            return;
          }
          resolve(value);
        },
        (err) => {
          if (settled) return;
          settled = true;
          scope.signal.removeEventListener('abort', onAbort);
          if (shouldCleanup) scope.cleanup();
          reject(normalizeFetchFailure(err, scope));
        }
      );
  });
}

const responseScopeCleanupMap = new WeakMap<Response, () => void>();

function cleanupResponseScope(res: Response | null | undefined): void {
  if (!res) return;
  const cleanup = responseScopeCleanupMap.get(res);
  if (cleanup) {
    responseScopeCleanupMap.delete(res);
    cleanup();
  }
}

async function disposeUnreadResponseSafely(res: Response | null | undefined): Promise<void> {
  if (!res) return;
  try {
    const body = (res as { body?: { cancel?: () => unknown } | null }).body;
    if (body && typeof body.cancel === 'function') {
      await Promise.resolve(body.cancel()).catch(() => {});
    } else if (typeof res.text === 'function') {
      await Promise.race([
        Promise.resolve(res.text()).catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 0)),
      ]);
    } else if (typeof res.json === 'function') {
      await Promise.race([
        Promise.resolve(res.json()).catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 0)),
      ]);
    }
  } catch {
    // Ignore stream cancellation/consumption failures when discarding unread responses
  } finally {
    cleanupResponseScope(res);
  }
}

function wrapResponseBodyWithScope(
  res: Response,
  scope: {
    signal: AbortSignal;
    wasTimedOut: () => boolean;
    wasCallerAborted: () => boolean;
    cleanup: () => void;
  }
): Response {
  const status = res.status;
  const contentLength =
    typeof res.headers?.get === 'function' ? res.headers.get('content-length') : null;
  if (status === 204 || status === 304 || contentLength === '0') {
    scope.cleanup();
    return res;
  }
  const trackedCleanup = () => {
    responseScopeCleanupMap.delete(res);
    scope.cleanup();
  };
  const trackedScope = { ...scope, cleanup: trackedCleanup };
  responseScopeCleanupMap.set(res, trackedCleanup);

  const methods: Array<'json' | 'text' | 'arrayBuffer' | 'blob' | 'formData'> = [
    'json',
    'text',
    'arrayBuffer',
    'blob',
    'formData',
  ];
  for (const method of methods) {
    const orig = (res as unknown as Record<string, unknown>)[method];
    if (typeof orig === 'function') {
      const boundOrig = (orig as () => Promise<unknown>).bind(res);
      try {
        Object.defineProperty(res, method, {
          configurable: true,
          enumerable: false,
          writable: true,
          value: () => raceWithAbortScope(boundOrig, trackedScope, { cleanupAfter: true }),
        });
      } catch {
        // Ignore non-configurable response properties in exotic runtimes
      }
    }
  }
  return res;
}

export async function apiFetch(
  path: string,
  options: ApiRequestOptions = {}
): Promise<Response> {
  const { suppressSessionExpired, timeoutMs, headers: rawHeaders, signal: callerSignal, ...rest } = options;
  const headers = new Headers(rawHeaders || {});
  applyApiSecurityHeaders(
    (name, value) => headers.set(name, value),
    (name) => headers.has(name)
  );
  const scope = createRequestAbortScope(callerSignal, timeoutMs);
  if (scope.wasCallerAborted()) {
    scope.cleanup();
    throw new ApiError('Request was cancelled.', 0, 'aborted');
  }
  try {
    const res = await fetch(resolveApiUrl(path), {
      ...rest,
      headers,
      signal: scope.signal,
      credentials: 'include',
    });
    handleApiUnauthorized(res.status, suppressSessionExpired);
    // Keep the abort scope active while callers read the response body so stalled streams time out cleanly.
    return wrapResponseBodyWithScope(res, scope);
  } catch (err) {
    scope.cleanup();
    throw normalizeFetchFailure(err, scope);
  }
}

export async function ensureAuthSession(userId: string): Promise<string | null> {
  if (!userId) return null;
  if (authenticatedUserId === userId) return authenticatedUserId;
  if (IS_PRODUCTION_BUILD) return null;
  if (pendingDevSessionPromise) return pendingDevSessionPromise;
  pendingDevSessionPromise = (async () => {
    let res: Response | null = null;
    try {
      res = await apiFetch('/api/auth/dev-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
        suppressSessionExpired: true,
      });
      if (!res.ok) {
        await disposeUnreadResponseSafely(res);
        return null;
      }
      const data = await res.json().catch(() => null);
      if (data?.user?.id && typeof data.user.id === 'string') {
        authenticatedUserId = data.user.id;
        return authenticatedUserId;
      }
      return null;
    } catch {
      return null;
    } finally {
      cleanupResponseScope(res);
      pendingDevSessionPromise = null;
    }
  })();
  return pendingDevSessionPromise;
}

async function apiJson<T>(
  url: string,
  options?: ApiRequestOptions
): Promise<T> {
  const { suppressSessionExpired, timeoutMs, headers: rawHeaders, signal: callerSignal, ...rest } =
    options || {};
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (rawHeaders) {
    new Headers(rawHeaders).forEach((value, key) => headers.set(key, value));
  }
  applyApiSecurityHeaders(
    (name, value) => headers.set(name, value),
    (name) => headers.has(name)
  );
  const scope = createRequestAbortScope(callerSignal, timeoutMs);
  if (scope.wasCallerAborted()) {
    scope.cleanup();
    throw new ApiError('Request was cancelled.', 0, 'aborted');
  }
  try {
    const res = await fetch(resolveApiUrl(url), {
      ...rest,
      headers,
      signal: scope.signal,
      credentials: 'include',
    });
    handleApiUnauthorized(res.status, suppressSessionExpired);
    const data = await raceWithAbortScope(
      () =>
        res.json().catch(() => {
          if (scope.wasTimedOut() || scope.wasCallerAborted()) {
            throw new Error('aborted_during_body');
          }
          return {};
        }),
      scope,
      { cleanupAfter: false }
    );
    if (scope.wasTimedOut() || scope.wasCallerAborted()) {
      throw new Error('aborted_after_body');
    }
    if (!res.ok) {
      throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, 'http');
    }
    return data as T;
  } catch (err) {
    throw normalizeFetchFailure(err, scope);
  } finally {
    scope.cleanup();
  }
}

let isRegisterInFlight = false;

export const authApi = {
  checkUsernameAvailability: (username: string, signal?: AbortSignal) =>
    apiJson<{ valid: boolean; available: boolean }>(
      `/api/auth/username-available?username=${encodeURIComponent(username)}`,
      { suppressSessionExpired: true, signal }
    ),

  register: async (payload: {
    name: string;
    username: string;
    email: string;
    emailVerificationToken: string;
    password: string;
    birthDate: string;
    avatar?: string;
    bio?: string;
  }) => {
    if (isRegisterInFlight) {
      throw new ApiError('Registration is already in progress. Please wait.', 409, 'http');
    }
    isRegisterInFlight = true;
    try {
      const res = await apiJson<AuthSessionResponse>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
        suppressSessionExpired: true,
      });
      if (res.user?.id) setAuthenticatedUserId(res.user.id);
      return res;
    } finally {
      isRegisterInFlight = false;
    }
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

  listSessions: () =>
    apiJson<{
      success: boolean;
      sessions: Array<{
        sessionId: string;
        deviceLabel: string;
        issuedAt: number;
        lastSeenAt: number;
        expiresAt: number;
        isCurrent: boolean;
      }>;
    }>('/api/auth/sessions'),

  revokeSession: (sessionId: string) =>
    apiJson<{ success: boolean; revokedCurrent?: boolean }>(
      `/api/auth/sessions/${encodeURIComponent(sessionId)}`,
      { method: 'DELETE' }
    ),

  revokeOtherSessions: () =>
    apiJson<{ success: boolean; revokedCount: number }>('/api/auth/sessions/revoke-others', {
      method: 'POST',
    }),

  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    apiJson<{ success: boolean; revokedOtherSessions?: number }>('/api/auth/password/change', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetPassword: (payload: {
    email: string;
    code?: string;
    resetToken?: string;
    newPassword: string;
  }) =>
    apiJson<{ success: boolean }>('/api/auth/password/reset', {
      method: 'POST',
      body: JSON.stringify(payload),
      suppressSessionExpired: true,
    }),

  deleteAccount: async (password?: string) => {
    const res = await apiJson<{ success: boolean }>('/api/auth/delete-account', {
      method: 'POST',
      body: JSON.stringify({ password }),
      suppressSessionExpired: true,
    });
    if (res?.success) {
      clearAuthSession();
    }
    return res;
  },
};

export const socialApi = {
  bootstrap: (userId: string) => {
    const existing = inFlightBootstrapMap.get(userId);
    if (existing) return existing;
    const req = apiJson<BootstrapResponse>(
      `/api/social/bootstrap?userId=${encodeURIComponent(userId)}`
    ).finally(() => {
      if (inFlightBootstrapMap.get(userId) === req) {
        inFlightBootstrapMap.delete(userId);
      }
    });
    inFlightBootstrapMap.set(userId, req);
    return req;
  },

  updatePrivacy: (
    userId: string,
    updates: Partial<User> & {
      name?: string;
      username?: string;
      avatar?: string;
      bio?: string;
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
    action: 'pet' | 'feed' | 'equip' | 'rename' | 'species' | 'restore';
    accessoryId?: ChatPetAccessoryId;
    name?: string;
    species?: 'maltese_pup' | 'ember_fox';
    clientDateKey?: string;
  }) =>
    apiJson<{
      success: boolean;
      petState: ChatPetState;
      chatStreak?: ChatStreakState;
      xpGained?: number;
      leveledUp?: boolean;
      cooldownRemainingMs?: number;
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
    apiJson<{ success: boolean; receiptVisible: boolean; seenAt?: number; blockedByRequest?: boolean }>('/api/messages/read', {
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

  getCachedProfileViews: (): ProfileViewsResponse | null => {
    const ownerId = authenticatedUserId || '';
    if (!profileViewsCache || profileViewsCache.userId !== ownerId) return null;
    if (Date.now() - profileViewsCache.updatedAt > PROFILE_VIEWS_CACHE_TTL_MS) {
      return null;
    }
    return profileViewsCache.data;
  },

  invalidateProfileViewsCache: (): void => {
    profileViewsCache = null;
    inFlightProfileViewsMap.clear();
  },

  getProfileViews: (options?: { force?: boolean }): Promise<ProfileViewsResponse> => {
    const ownerId = authenticatedUserId || '';
    const force = Boolean(options?.force);
    if (!force) {
      const existing = inFlightProfileViewsMap.get(ownerId);
      if (existing) return existing;
    }
    const req = apiJson<ProfileViewsResponse>('/api/profiles/views')
      .then((data) => {
        if ((authenticatedUserId || '') === ownerId) {
          profileViewsCache = { userId: ownerId, data, updatedAt: Date.now() };
        }
        return data;
      })
      .finally(() => {
        if (inFlightProfileViewsMap.get(ownerId) === req) {
          inFlightProfileViewsMap.delete(ownerId);
        }
      });
    inFlightProfileViewsMap.set(ownerId, req);
    return req;
  },

  getCachedUserSearch: (q: string, limit: number = 20): UserSearchResultItem[] | null => {
    const ownerId = authenticatedUserId || '';
    const normalized = q.trim().toLowerCase();
    if (!normalized) return [];
    const key = `${ownerId}:${limit}:${normalized}`;
    const entry = userSearchCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.updatedAt > USER_SEARCH_CACHE_TTL_MS) {
      userSearchCache.delete(key);
      return null;
    }
    return entry.results;
  },

  searchUsers: async (q: string, limit: number = 20): Promise<UserSearchResultItem[]> => {
    const ownerId = authenticatedUserId || '';
    const normalized = q.trim().toLowerCase();
    if (!normalized) return [];
    const key = `${ownerId}:${limit}:${normalized}`;
    const existing = inFlightUserSearchMap.get(key);
    if (existing) return existing;

    const req = apiJson<{ success: boolean; users: UserSearchResultItem[] }>(
      `/api/users/search?q=${encodeURIComponent(q)}&limit=${limit}`
    )
      .then((res) => {
        const users = Array.isArray(res?.users) ? res.users : [];
        if ((authenticatedUserId || '') === ownerId) {
          if (userSearchCache.has(key)) {
            userSearchCache.delete(key);
          } else if (userSearchCache.size >= USER_SEARCH_CACHE_MAX_ENTRIES) {
            const oldestKey = userSearchCache.keys().next().value;
            if (oldestKey !== undefined) {
              userSearchCache.delete(oldestKey);
            }
          }
          userSearchCache.set(key, { results: users, updatedAt: Date.now() });
        }
        return users;
      })
      .finally(() => {
        if (inFlightUserSearchMap.get(key) === req) {
          inFlightUserSearchMap.delete(key);
        }
      });

    inFlightUserSearchMap.set(key, req);
    return req;
  },

  // Stage 5: Notifications Inbox
  getNotifications: () =>
    apiJson<{ success: boolean; notifications: any[]; unreadCount: number }>('/api/notifications'),

  markNotificationsRead: (ids?: string[]) =>
    apiJson<{ success: boolean; unreadCount: number }>('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify(ids && ids.length > 0 ? { ids } : { all: true }),
    }),

  // Stage 5: Social Posts
  listPosts: (limit = 50) =>
    apiJson<{ success: boolean; posts: any[] }>(`/api/posts?limit=${encodeURIComponent(limit)}`),

  createPost: (payload: {
    content: string;
    mediaUrls?: string[];
    poll?: { question?: string; options: string[] };
    category?: string;
    visibility?: 'everyone' | 'following' | 'close_friends';
  }) =>
    apiJson<{ success: boolean; post: any }>('/api/posts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deletePost: (postId: string) =>
    apiJson<{ success: boolean; deletedId: string }>(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'DELETE',
    }),

  reactPost: (postId: string, emoji: string) =>
    apiJson<{ success: boolean; reactions: Record<string, number>; userReaction?: string | null; likesCount: number; isLiked: boolean }>(
      `/api/posts/${encodeURIComponent(postId)}/react`,
      {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      }
    ),

  commentPost: (postId: string, text: string, parentId?: string) =>
    apiJson<{ success: boolean; comment: any; commentsCount: number }>(
      `/api/posts/${encodeURIComponent(postId)}/comment`,
      {
        method: 'POST',
        body: JSON.stringify({ text, parentId }),
      }
    ),

  likePostComment: (commentId: string) =>
    apiJson<{ success: boolean; likes: number; isLiked: boolean }>(
      `/api/posts/comments/${encodeURIComponent(commentId)}/like`,
      { method: 'POST' }
    ),

  toggleBookmarkPost: (postId: string) =>
    apiJson<{ success: boolean; saved: boolean; savedPostIds: string[] }>(
      `/api/posts/${encodeURIComponent(postId)}/bookmark`,
      { method: 'POST' }
    ),

  toggleRepostPost: (postId: string) =>
    apiJson<{ success: boolean; reposted: boolean; repostsCount: number }>(
      `/api/posts/${encodeURIComponent(postId)}/repost`,
      { method: 'POST' }
    ),

  votePostPoll: (postId: string, optionId: string) =>
    apiJson<{ success: boolean; poll: any }>(
      `/api/posts/${encodeURIComponent(postId)}/poll-vote`,
      {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      }
    ),

  // Stage 5: Webtoon State, Progress, Ratings & Episode Comments
  getWebtoonState: () =>
    apiJson<{
      success: boolean;
      subscribedIds: string[];
      likedSeriesIds: string[];
      likedEpisodeIds: string[];
      ratings: Record<string, { score: number; updatedAt: number }>;
      progress: Record<string, { episodeId: string; episodeNumber: number; scrollTop: number; percent: number; updatedAt: number }>;
    }>('/api/webtoons/my-state'),

  toggleWebtoonSubscribe: (seriesId: string, subscribed?: boolean) =>
    apiJson<{ success: boolean; subscribed: boolean }>(
      `/api/webtoons/${encodeURIComponent(seriesId)}/subscribe`,
      {
        method: 'POST',
        body: JSON.stringify({ subscribed }),
      }
    ),

  toggleWebtoonLike: (seriesId: string, liked?: boolean) =>
    apiJson<{ success: boolean; liked: boolean }>(
      `/api/webtoons/${encodeURIComponent(seriesId)}/like`,
      {
        method: 'POST',
        body: JSON.stringify({ liked }),
      }
    ),

  rateWebtoon: (seriesId: string, score: number) =>
    apiJson<{ success: boolean; rating: { score: number; updatedAt: number } }>(
      `/api/webtoons/${encodeURIComponent(seriesId)}/rating`,
      {
        method: 'POST',
        body: JSON.stringify({ score }),
      }
    ),

  saveReadingProgress: (
    seriesId: string,
    payload: { episodeId: string; episodeNumber: number; scrollTop: number; percent: number }
  ) =>
    apiJson<{ success: boolean }>(
      `/api/webtoons/${encodeURIComponent(seriesId)}/progress`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getEpisodeComments: (seriesId: string, chapterId: string) =>
    apiJson<{
      success: boolean;
      comments: Array<{
        id: string;
        authorId: string;
        authorName: string;
        authorUsername?: string;
        authorAvatar?: string;
        text: string;
        createdAt: number;
        likes: number;
        isLiked: boolean;
      }>;
    }>(
      `/api/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/comments`
    ),

  postEpisodeComment: (seriesId: string, chapterId: string, text: string) =>
    apiJson<{
      success: boolean;
      comment: {
        id: string;
        authorId: string;
        authorName: string;
        authorUsername?: string;
        authorAvatar?: string;
        text: string;
        createdAt: number;
        likes: number;
        isLiked: boolean;
      };
    }>(
      `/api/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({ text }),
      }
    ),

  likeEpisodeComment: (commentId: string) =>
    apiJson<{ success: boolean; likes: number; isLiked: boolean }>(
      `/api/webtoons/comments/${encodeURIComponent(commentId)}/like`,
      { method: 'POST' }
    ),

  // Stage 5: Server-Evaluated Achievements
  getAchievements: () =>
    apiJson<{
      success: boolean;
      unlockedIds: string[];
      pinnedIds: string[];
      stats: Record<string, number>;
      progressById: Record<string, { current: number; target: number; isUnlocked: boolean; unlockedAt?: number }>;
    }>('/api/achievements'),

  updateAchievementShowcase: (achievementIds: string[]) =>
    apiJson<{ success: boolean; pinnedIds: string[] }>('/api/achievements/showcase', {
      method: 'POST',
      body: JSON.stringify({ achievementIds }),
    }),
};

