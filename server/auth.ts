import crypto from 'crypto';
import type express from 'express';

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
  issuedAt: number;
  expiresAt: number;
}

export interface AuthenticatedRequest extends express.Request {
  auth?: {
    userId: string;
    username: string;
    role: 'user' | 'admin';
    sessionId: string;
  };
}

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

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const authCredentialsByUserId = new Map<string, AuthUserCredential>();
export const activeSessionsByJti = new Map<string, AuthSession>();

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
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

export function issueSessionToken(params: {
  userId: string;
  username: string;
  role?: 'user' | 'admin';
}): { token: string; session: AuthSession } {
  const now = Date.now();
  const jti = crypto.randomBytes(18).toString('hex');
  const session: AuthSession = {
    jti,
    userId: params.userId,
    username: params.username,
    role: params.role || 'user',
    issuedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  activeSessionsByJti.set(jti, session);

  // Prune expired sessions lazily
  if (activeSessionsByJti.size > 5000) {
    for (const [key, entry] of activeSessionsByJti.entries()) {
      if (entry.expiresAt <= now) activeSessionsByJti.delete(key);
    }
  }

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
  return { token: `${payloadB64}.${sig}`, session };
}

export function verifySessionToken(rawToken: string | undefined | null): AuthSession | null {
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
    const stored = activeSessionsByJti.get(parsed.jti);
    if (!stored || stored.userId !== parsed.sub || Date.now() > stored.expiresAt) {
      return null;
    }
    return stored;
  } catch {
    return null;
  }
}

export function revokeSession(jti: string): void {
  activeSessionsByJti.delete(jti);
}

export function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    const tok = header.slice(7).trim();
    return tok || null;
  }
  return null;
}

export const requireAuth: express.RequestHandler = (req, res, next) => {
  const token = extractBearerToken(req);
  const session = verifySessionToken(token);
  if (!session) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in to continue.',
    });
  }
  (req as AuthenticatedRequest).auth = {
    userId: session.userId,
    username: session.username,
    role: session.role,
    sessionId: session.jti,
  };
  next();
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
