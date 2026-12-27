import { safeStorage } from './storage';

/**
 * Strictly non-secret saved account registry for Instagram-inspired multi-account
 * switching on this device.
 *
 * SECURITY INVARIANTS:
 * - Never stores passwords, session tokens, cookies, API keys, refresh tokens,
 *   private messages, or raw emails.
 * - `isVerified` is strictly a display cache for the switcher row and is NEVER
 *   used for authorization or privilege checks.
 * - Switching to another saved account always requires server-side authentication
 *   (or restoring a valid server session).
 */
export const SAVED_ACCOUNTS_STORAGE_KEY = 'enmmoe_saved_accounts_v1';
export const MAX_SAVED_ACCOUNTS = 10;

const FORBIDDEN_SECRET_KEYS = new Set([
  'password',
  'passwd',
  'pwd',
  'token',
  'sessiontoken',
  'accesstoken',
  'refreshtoken',
  'secret',
  'cookie',
  'authorization',
  'auth',
  'email',
  'phone',
  'role',
  'isadmin',
  'isowner',
]);

export interface SavedAccountEntry {
  userId: string;
  username: string;
  name: string;
  avatar: string;
  /** Display hint only — never trusted for authorization. */
  isVerified?: boolean;
  lastActiveAt: number;
  sessionExpired?: boolean;
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeAvatarUrl(value: unknown): string {
  const clean = sanitizeText(value, 512);
  if (!clean) return '';
  if (clean.startsWith('/') && !clean.startsWith('//')) return clean;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeSavedAccountEntry(input: unknown): SavedAccountEntry | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;

  const userId = sanitizeText(raw.userId ?? raw.id, 128);
  if (!userId || userId === 'user-me') return null;

  const username = sanitizeText(raw.username, 64).replace(/^@+/, '');
  const name = sanitizeText(raw.name, 100) || (username ? `@${username}` : 'enmmoe user');
  const avatar = sanitizeAvatarUrl(raw.avatar);
  const lastActiveRaw = Number(raw.lastActiveAt);
  const lastActiveAt =
    Number.isFinite(lastActiveRaw) && lastActiveRaw > 0 ? lastActiveRaw : Date.now();

  return {
    userId,
    username,
    name,
    avatar,
    isVerified: Boolean(raw.isVerified),
    lastActiveAt,
    sessionExpired: Boolean(raw.sessionExpired),
  };
}

export function hasForbiddenSecretKeys(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) return obj.some(hasForbiddenSecretKeys);
  for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
    if (FORBIDDEN_SECRET_KEYS.has(key.toLowerCase())) return true;
    if (val && typeof val === 'object' && hasForbiddenSecretKeys(val)) return true;
  }
  return false;
}

export function loadSavedAccounts(): SavedAccountEntry[] {
  const raw = safeStorage.getJSON<unknown>(SAVED_ACCOUNTS_STORAGE_KEY, []);
  if (!Array.isArray(raw)) return [];
  const deduped = new Map<string, SavedAccountEntry>();
  for (const item of raw) {
    const clean = sanitizeSavedAccountEntry(item);
    if (!clean) continue;
    const prev = deduped.get(clean.userId);
    if (!prev || clean.lastActiveAt >= prev.lastActiveAt) {
      deduped.set(clean.userId, clean);
    }
  }
  return Array.from(deduped.values())
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
    .slice(0, MAX_SAVED_ACCOUNTS);
}

function persistSavedAccounts(entries: SavedAccountEntry[]): SavedAccountEntry[] {
  const normalized = entries
    .map((e) => sanitizeSavedAccountEntry(e))
    .filter((e): e is SavedAccountEntry => e !== null)
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
    .slice(0, MAX_SAVED_ACCOUNTS);

  // Defense-in-depth: never persist objects containing forbidden keys
  if (hasForbiddenSecretKeys(normalized)) {
    return [];
  }
  safeStorage.setJSON(SAVED_ACCOUNTS_STORAGE_KEY, normalized);
  return normalized;
}

export function upsertSavedAccount(input: {
  userId: string;
  username?: string;
  name?: string;
  avatar?: string;
  isVerified?: boolean;
  sessionExpired?: boolean;
}): SavedAccountEntry[] {
  const clean = sanitizeSavedAccountEntry({
    userId: input.userId,
    username: input.username,
    name: input.name,
    avatar: input.avatar,
    isVerified: input.isVerified,
    sessionExpired: Boolean(input.sessionExpired),
    lastActiveAt: Date.now(),
  });
  if (!clean) return loadSavedAccounts();

  const existing = loadSavedAccounts().filter((a) => a.userId !== clean.userId);
  return persistSavedAccounts([clean, ...existing]);
}

export function markSavedAccountExpired(userId: string, expired = true): SavedAccountEntry[] {
  const cleanId = sanitizeText(userId, 128);
  if (!cleanId) return loadSavedAccounts();
  const next = loadSavedAccounts().map((a) =>
    a.userId === cleanId ? { ...a, sessionExpired: expired } : a
  );
  return persistSavedAccounts(next);
}

export function removeSavedAccount(userId: string): SavedAccountEntry[] {
  const cleanId = sanitizeText(userId, 128);
  if (!cleanId) return loadSavedAccounts();
  const next = loadSavedAccounts().filter((a) => a.userId !== cleanId);
  return persistSavedAccounts(next);
}

export function clearAllSavedAccounts(): void {
  safeStorage.removeItem(SAVED_ACCOUNTS_STORAGE_KEY);
}
