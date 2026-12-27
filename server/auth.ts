import crypto from 'crypto';
import type express from 'express';
import type http from 'http';
import { isDatabaseConfigured } from './db.js';
import {
  createDbSession,
  getActiveDbSession,
  revokeDbSession,
  touchDbSessionExpiry,
} from './pgRepositories.js';

export interface AuthUserCredential {
  userId: string;
  username: string;
  email?: string;
  passwordHash: string; // scrypt hex
  salt: string; // random hex
  role: 'user' | 'admin';
  createdAt: number;
  claimedAt?: number;
}

export interface AuthSession {
  jti: string;
  userId: string;
  username: string;
  role: 'user' | 'admin';
  deviceLabel?: string | null;
  lastSeenAt?: number;
  issuedAt: number;
  expiresAt: number;
}

export interface AuthenticatedRequest extends express.Request {
  auth?: {
    userId: string;
    username: string;
    role: 'user' | 'admin';
    sessionId: string;
    expiresAt: number;
    authSource: 'bearer' | 'cookie';
  };
}

export const SESSION_COOKIE_NAME = 'enmmoe_session';

// Signing secret from environment; falls back to CSPRNG in-memory key for local dev/preview only.
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export const USING_EPHEMERAL_SESSION_SECRET = !(
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
);

export const ALLOW_PREVIEW_AUTH =
  process.env.NODE_ENV !== 'production' && process.env.ALLOW_PREVIEW_AUTH !== 'false';

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const SESSION_REFRESH_THRESHOLD_MS = Math.floor(SESSION_TTL_MS / 2); // 3.5 days

export const authCredentialsByUserId = new Map<string, AuthUserCredential>();
export const activeSessionsByJti = new Map<string, AuthSession>();

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export function validatePasswordLength(
  password: unknown,
  options?: { minLength?: number; maxLength?: number }
): { ok: true; password: string } | { ok: false; error: string } {
  const minLength = options?.minLength ?? MIN_PASSWORD_LENGTH;
  const maxLength = options?.maxLength ?? MAX_PASSWORD_LENGTH;
  if (typeof password !== 'string') {
    return { ok: false, error: 'Password is required.' };
  }
  if (password.length < minLength) {
    return {
      ok: false,
      error:
        minLength === 1
          ? 'Password is required.'
          : `Password must be at least ${minLength} characters.`,
    };
  }
  if (password.length > maxLength) {
    return {
      ok: false,
      error: `Password must be at most ${maxLength} characters.`,
    };
  }
  return { ok: true, password };
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  if (typeof password !== 'string' || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Password must be at most ${MAX_PASSWORD_LENGTH} characters.`);
  }
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function signSessionRecord(session: AuthSession): string {
  const payloadB64 = base64UrlEncode(
    JSON.stringify({
      sub: session.userId,
      usr: session.username,
      role: session.role,
      jti: session.jti,
      iat: session.issuedAt,
      exp: session.expiresAt,
    })
  );
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

function createSignedSessionRecord(params: {
  userId: string;
  username: string;
  role?: 'user' | 'admin';
  deviceLabel?: string | null;
}): { token: string; session: AuthSession } {
  const now = Date.now();
  const jti = crypto.randomBytes(18).toString('hex');
  const session: AuthSession = {
    jti,
    userId: params.userId,
    username: params.username,
    role: params.role || 'user',
    deviceLabel: params.deviceLabel ?? null,
    lastSeenAt: now,
    issuedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  return { token: signSessionRecord(session), session };
}

function parseAndVerifyTokenSignature(
  rawToken: string | undefined | null
): { sub: string; usr: string; role: 'user' | 'admin'; jti: string; iat: number; exp: number } | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const trimmed = rawToken.trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= trimmed.length - 1) return null;

  const payloadB64 = trimmed.slice(0, dotIdx);
  const providedSig = trimmed.slice(dotIdx + 1);
  const expectedSig = signPayload(payloadB64);

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(payloadB64));
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.jti !== 'string') return null;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      activeSessionsByJti.delete(parsed.jti);
      return null;
    }
    return {
      sub: parsed.sub,
      usr: typeof parsed.usr === 'string' ? parsed.usr : parsed.sub,
      role: parsed.role === 'admin' ? 'admin' : 'user',
      jti: parsed.jti,
      iat: typeof parsed.iat === 'number' ? parsed.iat : Date.now(),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function issueSessionToken(params: {
  userId: string;
  username: string;
  role?: 'user' | 'admin';
  deviceLabel?: string | null;
}): { token: string; session: AuthSession } {
  const { token, session } = createSignedSessionRecord(params);
  activeSessionsByJti.set(session.jti, session);

  // Prune expired sessions lazily
  if (activeSessionsByJti.size > 5000) {
    const now = Date.now();
    for (const [key, entry] of activeSessionsByJti.entries()) {
      if (entry.expiresAt <= now) activeSessionsByJti.delete(key);
    }
  }

  return { token, session };
}

export async function issueSessionTokenAsync(params: {
  userId: string;
  username: string;
  role?: 'user' | 'admin';
  deviceLabel?: string | null;
}): Promise<{ token: string; session: AuthSession }> {
  if (!isDatabaseConfigured()) {
    return issueSessionToken(params);
  }
  const { token, session } = createSignedSessionRecord(params);
  await createDbSession({
    jti: session.jti,
    userId: session.userId,
    role: session.role,
    issuedAt: session.issuedAt,
    expiresAt: session.expiresAt,
    deviceLabel: params.deviceLabel ?? null,
  });
  return { token, session };
}

export function verifySessionToken(rawToken: string | undefined | null): AuthSession | null {
  const parsed = parseAndVerifyTokenSignature(rawToken);
  if (!parsed) return null;
  const stored = activeSessionsByJti.get(parsed.jti);
  if (!stored || stored.userId !== parsed.sub || Date.now() > stored.expiresAt) {
    return null;
  }
  return stored;
}

export async function verifySessionTokenAsync(
  rawToken: string | undefined | null
): Promise<AuthSession | null> {
  if (!isDatabaseConfigured()) {
    return verifySessionToken(rawToken);
  }
  const parsed = parseAndVerifyTokenSignature(rawToken);
  if (!parsed) return null;
  const row = await getActiveDbSession(parsed.jti);
  if (!row || row.user_id !== parsed.sub) return null;
  const expiresAt = row.expires_at instanceof Date ? row.expires_at.getTime() : parsed.exp;
  if (Date.now() > expiresAt) return null;
  return {
    jti: row.jti,
    userId: row.user_id,
    username: row.username || parsed.usr,
    role: row.role === 'admin' ? 'admin' : 'user',
    issuedAt: row.issued_at instanceof Date ? row.issued_at.getTime() : parsed.iat,
    expiresAt,
  };
}

export function revokeSession(jti: string): void {
  activeSessionsByJti.delete(jti);
}

export async function revokeSessionAsync(jti: string): Promise<void> {
  if (isDatabaseConfigured()) {
    await revokeDbSession(jti);
  } else {
    activeSessionsByJti.delete(jti);
  }
}

export function listUserSessionsMemory(userId: string): AuthSession[] {
  const now = Date.now();
  const list: AuthSession[] = [];
  for (const session of activeSessionsByJti.values()) {
    if (session.userId === userId && session.expiresAt > now) {
      list.push(session);
    }
  }
  return list.sort((a, b) => (b.lastSeenAt || b.issuedAt) - (a.lastSeenAt || a.issuedAt));
}

export function revokeOtherUserSessionsMemory(userId: string, keepJti: string): string[] {
  const revoked: string[] = [];
  for (const [jti, session] of activeSessionsByJti.entries()) {
    if (session.userId === userId && jti !== keepJti) {
      activeSessionsByJti.delete(jti);
      revoked.push(jti);
    }
  }
  return revoked;
}

export function revokeAllUserSessionsMemory(userId: string): string[] {
  const revoked: string[] = [];
  for (const [jti, session] of activeSessionsByJti.entries()) {
    if (session.userId === userId) {
      activeSessionsByJti.delete(jti);
      revoked.push(jti);
    }
  }
  return revoked;
}

export function isSecureCookieRequest(req: express.Request): boolean {
  if (process.env.NODE_ENV === 'production') {
    return true;
  }
  if (req.secure) {
    return true;
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwardedProto === 'https') {
    return true;
  }
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim().toLowerCase() : '';
  return origin.startsWith('https://');
}

function buildSessionCookieHeader(token: string, maxAgeSeconds: number, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (maxAgeSeconds <= 0) {
    parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  }
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function setManagedCookieHeader(res: express.Response, cookieHeader: string): void {
  const existing = res.getHeader('Set-Cookie');
  const prefix = `${SESSION_COOKIE_NAME}=`;
  if (!existing) {
    res.setHeader('Set-Cookie', cookieHeader);
    return;
  }
  const list = Array.isArray(existing) ? existing.map(String) : [String(existing)];
  const filtered = list.filter((entry) => !entry.trimStart().startsWith(prefix));
  filtered.push(cookieHeader);
  res.setHeader('Set-Cookie', filtered);
}

export function setSessionCookie(
  req: express.Request,
  res: express.Response,
  token: string,
  expiresAt: number
): void {
  const maxAgeSeconds = Math.max(1, Math.floor((expiresAt - Date.now()) / 1000));
  const cookieHeader = buildSessionCookieHeader(token, maxAgeSeconds, isSecureCookieRequest(req));
  setManagedCookieHeader(res, cookieHeader);
}

export function clearSessionCookie(req: express.Request, res: express.Response): void {
  const cookieHeader = buildSessionCookieHeader('', 0, isSecureCookieRequest(req));
  setManagedCookieHeader(res, cookieHeader);
}

export function parseCookieHeader(cookieHeader: string | string[] | undefined): Record<string, string> {
  const raw = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader;
  if (!raw || typeof raw !== 'string') return {};
  const result: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function extractSessionCookie(
  req: Pick<express.Request, 'headers'> | Pick<http.IncomingMessage, 'headers'>
): string | null {
  const parsed = parseCookieHeader(req.headers?.cookie);
  const tok = parsed[SESSION_COOKIE_NAME];
  return tok && tok.trim() ? tok.trim() : null;
}

export function extractBearerToken(
  req: Pick<express.Request, 'headers'> | Pick<http.IncomingMessage, 'headers'>
): string | null {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    const tok = header.slice(7).trim();
    return tok || null;
  }
  return null;
}

export function extractAuthCredentials(
  req: Pick<express.Request, 'headers'> | Pick<http.IncomingMessage, 'headers'>
): { token: string | null; source: 'bearer' | 'cookie' | null } {
  const bearer = extractBearerToken(req);
  if (bearer) {
    return { token: bearer, source: 'bearer' };
  }
  const cookieToken = extractSessionCookie(req);
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }
  return { token: null, source: null };
}

export async function refreshSessionIfNeeded(
  req: AuthenticatedRequest,
  res: express.Response
): Promise<{ refreshed: boolean; expiresAt: number }> {
  const auth = req.auth;
  if (!auth) {
    return { refreshed: false, expiresAt: Date.now() };
  }
  if (auth.authSource !== 'cookie') {
    return { refreshed: false, expiresAt: auth.expiresAt };
  }
  const remainingMs = auth.expiresAt - Date.now();
  if (remainingMs >= SESSION_REFRESH_THRESHOLD_MS) {
    return { refreshed: false, expiresAt: auth.expiresAt };
  }
  const now = Date.now();
  const nextExpiresAt = now + SESSION_TTL_MS;
  let issuedAt = now;
  if (isDatabaseConfigured()) {
    const existing = await getActiveDbSession(auth.sessionId);
    if (!existing) {
      return { refreshed: false, expiresAt: auth.expiresAt };
    }
    issuedAt = existing.issued_at instanceof Date ? existing.issued_at.getTime() : now;
    await touchDbSessionExpiry(auth.sessionId, nextExpiresAt);
  } else {
    const stored = activeSessionsByJti.get(auth.sessionId);
    if (!stored) {
      return { refreshed: false, expiresAt: auth.expiresAt };
    }
    issuedAt = stored.issuedAt;
    stored.expiresAt = nextExpiresAt;
  }
  const rotatedToken = signSessionRecord({
    jti: auth.sessionId,
    userId: auth.userId,
    username: auth.username,
    role: auth.role,
    issuedAt,
    expiresAt: nextExpiresAt,
  });
  setSessionCookie(req, res, rotatedToken, nextExpiresAt);
  auth.expiresAt = nextExpiresAt;
  return { refreshed: true, expiresAt: nextExpiresAt };
}

export const requireAuth: express.RequestHandler = async (req, res, next) => {
  try {
    const { token, source } = extractAuthCredentials(req);
    const session = await verifySessionTokenAsync(token);
    if (!session) {
      if (source === 'cookie') {
        clearSessionCookie(req, res);
      }
      return res.status(401).json({
        error: 'Authentication required. Please sign in to continue.',
      });
    }
    (req as AuthenticatedRequest).auth = {
      userId: session.userId,
      username: session.username,
      role: session.role,
      sessionId: session.jti,
      expiresAt: session.expiresAt,
      authSource: source || 'bearer',
    };
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Ensures any client-supplied identity field cannot impersonate another user.
 * Returns the verified auth userId, or null (sending 403) if the caller explicitly tried to act as someone else.
 */
export function resolveAuthorizedUserId(
  req: AuthenticatedRequest,
  res: express.Response,
  claimedUserId?: unknown
): string | null {
  const verified = req.auth?.userId;
  if (!verified) {
    res.status(401).json({ error: 'Authentication required.' });
    return null;
  }
  if (
    claimedUserId !== undefined &&
    claimedUserId !== null &&
    String(claimedUserId).trim() !== '' &&
    String(claimedUserId).trim() !== verified
  ) {
    res.status(403).json({
      error: 'Forbidden: authenticated user does not match requested account.',
    });
    return null;
  }
  return verified;
}

export function findCredentialByIdentifier(identifier: string): AuthUserCredential | undefined {
  const clean = identifier.trim().toLowerCase().replace(/^@/, '');
  for (const cred of authCredentialsByUserId.values()) {
    if (
      cred.userId.toLowerCase() === clean ||
      cred.username.toLowerCase() === clean ||
      (cred.email && cred.email.toLowerCase() === clean)
    ) {
      return cred;
    }
  }
  return undefined;
}

export function serializeAuthCredentials(): Array<[string, AuthUserCredential]> {
  return Array.from(authCredentialsByUserId.entries());
}

export function loadAuthCredentials(entries: unknown): void {
  if (!Array.isArray(entries)) return;
  for (const row of entries) {
    if (Array.isArray(row) && typeof row[0] === 'string' && row[1]?.passwordHash && row[1]?.salt) {
      authCredentialsByUserId.set(row[0], row[1] as AuthUserCredential);
    }
  }
}

export function serializeActiveSessions(): Array<[string, AuthSession]> {
  const now = Date.now();
  return Array.from(activeSessionsByJti.entries()).filter(([, s]) => s.expiresAt > now);
}

export function loadActiveSessions(entries: unknown): void {
  if (!Array.isArray(entries)) return;
  const now = Date.now();
  for (const row of entries) {
    if (Array.isArray(row) && typeof row[0] === 'string' && row[1]?.expiresAt > now) {
      activeSessionsByJti.set(row[0], row[1] as AuthSession);
    }
  }
}
