import crypto from 'crypto';

// Dedicated signing secret for email verification codes & single-use proof tokens.
// Falls back to SESSION_SECRET, then an in-memory CSPRNG key for local dev/preview only.
function resolveVerificationSecret(): { secret: string; ephemeral: boolean } {
  const dedicated = process.env.EMAIL_VERIFICATION_SECRET?.trim();
  if (dedicated && dedicated.length >= 16) {
    return { secret: dedicated, ephemeral: false };
  }
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  if (sessionSecret && sessionSecret.length >= 16) {
    return { secret: sessionSecret, ephemeral: false };
  }
  return { secret: crypto.randomBytes(32).toString('hex'), ephemeral: true };
}

const resolvedSecret = resolveVerificationSecret();
const VERIFICATION_SECRET = resolvedSecret.secret;
export const USING_EPHEMERAL_EMAIL_VERIFICATION_SECRET = resolvedSecret.ephemeral;

export const EMAIL_CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const EMAIL_PROOF_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const EMAIL_CODE_MAX_ATTEMPTS = 5;

export type EmailVerificationPurpose = 'signup' | 'password_reset' | 'email_confirm';

export const ALLOWED_EMAIL_VERIFICATION_PURPOSES: ReadonlySet<EmailVerificationPurpose> = new Set([
  'signup',
  'password_reset',
  'email_confirm',
]);

export function normalizeEmailVerificationPurpose(raw: unknown): EmailVerificationPurpose {
  if (raw === 'password_reset') return 'password_reset';
  if (raw === 'email_confirm') return 'email_confirm';
  return 'signup';
}

function challengeKey(email: string, purpose: EmailVerificationPurpose): string {
  return `${purpose}:${email}`;
}

export interface PendingEmailChallenge {
  email: string;
  purpose: EmailVerificationPurpose;
  codeHash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  maxAttempts: number;
  userId?: string;
  createdAt: number;
}

export interface ConsumedProofRecord {
  jti: string;
  email: string;
  consumedAt: number;
  expiresAt: number;
}

export interface SerializedEmailVerificationState {
  challenges: Array<[string, PendingEmailChallenge]>;
  consumedProofs: Array<[string, ConsumedProofRecord]>;
  verifiedEmailOwners: Array<[string, string]>;
}

const pendingChallenges = new Map<string, PendingEmailChallenge>();
const consumedProofs = new Map<string, ConsumedProofRecord>();
export const verifiedEmailOwners = new Map<string, string>(); // normalizedEmail -> verifiedUserId | 'unassigned'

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

function signTokenPayload(payloadB64: string): string {
  return crypto
    .createHmac('sha256', VERIFICATION_SECRET)
    .update(`ev_tok:${payloadB64}`)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function hashVerificationCode(email: string, salt: string, code: string): string {
  return crypto
    .createHmac('sha256', VERIFICATION_SECRET)
    .update(`ev_code:${email}:${salt}:${code}`)
    .digest('hex');
}

export function verifyVerificationCodeHash(
  email: string,
  salt: string,
  candidateCode: string,
  expectedHashHex: string
): boolean {
  try {
    const computed = Buffer.from(hashVerificationCode(email, salt, candidateCode), 'hex');
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (computed.length === 0 || computed.length !== expected.length) return false;
    return crypto.timingSafeEqual(computed, expected);
  } catch {
    return false;
  }
}

export function pruneEmailVerificationState(now = Date.now()): void {
  for (const [email, rec] of pendingChallenges.entries()) {
    if (!rec || now > rec.expiresAt) {
      pendingChallenges.delete(email);
    }
  }
  for (const [jti, rec] of consumedProofs.entries()) {
    if (!rec || now > rec.expiresAt) {
      consumedProofs.delete(jti);
    }
  }
}

export function generateEmailVerificationChallengeMaterial(
  email: string,
  now = Date.now()
): {
  code: string;
  codeHash: string;
  salt: string;
  expiresAt: number;
  maxAttempts: number;
} {
  const code = crypto.randomInt(100000, 1000000).toString();
  const salt = crypto.randomBytes(16).toString('hex');
  const codeHash = hashVerificationCode(email, salt, code);
  const expiresAt = now + EMAIL_CODE_TTL_MS;
  return { code, codeHash, salt, expiresAt, maxAttempts: EMAIL_CODE_MAX_ATTEMPTS };
}

export function createEmailVerificationChallenge(
  email: string,
  userId?: string,
  now = Date.now(),
  purpose: EmailVerificationPurpose = 'signup'
): { code: string; expiresAt: number } {
  pruneEmailVerificationState(now);
  const { code, codeHash, salt, expiresAt, maxAttempts } =
    generateEmailVerificationChallengeMaterial(email, now);

  pendingChallenges.set(challengeKey(email, purpose), {
    email,
    purpose,
    codeHash,
    salt,
    expiresAt,
    attempts: 0,
    maxAttempts,
    userId,
    createdAt: now,
  });

  // Never store plaintext code; return only for outbound SMTP dispatch.
  return { code, expiresAt };
}

export function deleteEmailVerificationChallenge(
  email: string,
  purpose: EmailVerificationPurpose = 'signup'
): void {
  pendingChallenges.delete(challengeKey(email, purpose));
}

export function issueEmailProofToken(params: {
  email: string;
  purpose?: EmailVerificationPurpose;
  userId?: string;
  now?: number;
  ttlMs?: number;
}): { token: string; jti: string; expiresAt: number } {
  const now = params.now ?? Date.now();
  const expiresAt = now + (params.ttlMs ?? EMAIL_PROOF_TTL_MS);
  const jti = crypto.randomBytes(18).toString('hex');
  const purpose: EmailVerificationPurpose = params.purpose || 'signup';
  const payloadB64 = base64UrlEncode(
    JSON.stringify({
      typ: 'email_verified',
      pur: purpose,
      email: params.email,
      jti,
      iat: now,
      exp: expiresAt,
      ...(params.userId ? { uid: params.userId } : {}),
    })
  );
  const sig = signTokenPayload(payloadB64);
  return { token: `${payloadB64}.${sig}`, jti, expiresAt };
}

export type VerifyCodeResult =
  | {
      ok: true;
      email: string;
      purpose: EmailVerificationPurpose;
      userId?: string;
      emailVerificationToken: string;
      verificationExpiresAt: number;
    }
  | {
      ok: false;
      status: 400 | 429;
      reason: 'missing' | 'expired' | 'invalid' | 'locked';
      error: string;
      remainingAttempts?: number;
    };

export function verifyEmailVerificationCode(
  email: string,
  rawCode: string,
  now = Date.now(),
  purpose: EmailVerificationPurpose = 'signup'
): VerifyCodeResult {
  const key = challengeKey(email, purpose);
  const record = pendingChallenges.get(key);
  if (!record) {
    pruneEmailVerificationState(now);
    return {
      ok: false,
      status: 400,
      reason: 'missing',
      error: 'No pending verification found for this email. Please request a new code.',
    };
  }

  if (now > record.expiresAt) {
    pendingChallenges.delete(key);
    pruneEmailVerificationState(now);
    return {
      ok: false,
      status: 400,
      reason: 'expired',
      error: 'Verification code has expired. Please request a new code.',
    };
  }
  pruneEmailVerificationState(now);

  const cleanCode = rawCode.trim();
  const isSixDigits = /^\d{6}$/.test(cleanCode);
  const matches =
    isSixDigits && verifyVerificationCodeHash(email, record.salt, cleanCode, record.codeHash);

  if (!matches) {
    record.attempts = (record.attempts || 0) + 1;
    const maxAttempts = record.maxAttempts || EMAIL_CODE_MAX_ATTEMPTS;
    if (record.attempts >= maxAttempts) {
      pendingChallenges.delete(key);
      return {
        ok: false,
        status: 429,
        reason: 'locked',
        error: 'Too many invalid attempts. Please request a new verification code.',
      };
    }
    const remainingAttempts = maxAttempts - record.attempts;
    return {
      ok: false,
      status: 400,
      reason: 'invalid',
      remainingAttempts,
      error: `Invalid verification code. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining.`,
    };
  }

  // Single-use: consume challenge immediately on valid match.
  pendingChallenges.delete(key);
  if (purpose === 'signup' || purpose === 'email_confirm') {
    verifiedEmailOwners.set(email, record.userId || 'unassigned');
  }

  const proof = issueEmailProofToken({
    email,
    purpose,
    userId: record.userId,
    now,
  });

  return {
    ok: true,
    email,
    purpose,
    userId: record.userId,
    emailVerificationToken: proof.token,
    verificationExpiresAt: proof.expiresAt,
  };
}

export type VerifyEmailProofResult =
  | {
      ok: true;
      email: string;
      purpose: EmailVerificationPurpose;
      jti: string;
      expiresAt: number;
      userId?: string;
    }
  | {
      ok: false;
      status: 403;
      error: string;
    };

export function verifyEmailProofToken(
  rawToken: unknown,
  expectedEmail: string,
  now = Date.now(),
  options?: { skipMemoryReplayCheck?: boolean; expectedPurpose?: EmailVerificationPurpose }
): VerifyEmailProofResult {
  if (!options?.skipMemoryReplayCheck) {
    pruneEmailVerificationState(now);
  }
  if (typeof rawToken !== 'string' || !rawToken.trim()) {
    return {
      ok: false,
      status: 403,
      error: 'Please verify your email address before creating an account.',
    };
  }

  const trimmed = rawToken.trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= trimmed.length - 1) {
    return {
      ok: false,
      status: 403,
      error: 'Invalid email verification token. Please verify your email again.',
    };
  }

  const payloadB64 = trimmed.slice(0, dotIdx);
  const providedSig = trimmed.slice(dotIdx + 1);
  const expectedSig = signTokenPayload(payloadB64);

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      ok: false,
      status: 403,
      error: 'Invalid email verification token. Please verify your email again.',
    };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(base64UrlDecode(payloadB64));
  } catch {
    return {
      ok: false,
      status: 403,
      error: 'Invalid email verification token. Please verify your email again.',
    };
  }

  if (
    !parsed ||
    parsed.typ !== 'email_verified' ||
    typeof parsed.email !== 'string' ||
    typeof parsed.jti !== 'string' ||
    typeof parsed.exp !== 'number'
  ) {
    return {
      ok: false,
      status: 403,
      error: 'Invalid email verification token. Please verify your email again.',
    };
  }

  if (now > parsed.exp) {
    return {
      ok: false,
      status: 403,
      error: 'Your email verification has expired. Please request a new verification code.',
    };
  }

  if (parsed.email !== expectedEmail) {
    return {
      ok: false,
      status: 403,
      error: 'Email verification does not match this email address. Please verify again.',
    };
  }

  const tokenPurpose: EmailVerificationPurpose =
    parsed.pur === 'password_reset' || parsed.pur === 'email_confirm' ? parsed.pur : 'signup';
  const expectedPurpose: EmailVerificationPurpose = options?.expectedPurpose || 'signup';
  if (tokenPurpose !== expectedPurpose) {
    return {
      ok: false,
      status: 403,
      error: 'Verification token purpose does not match this action. Please request a new code.',
    };
  }

  if (!options?.skipMemoryReplayCheck && consumedProofs.has(parsed.jti)) {
    return {
      ok: false,
      status: 403,
      error: 'This email verification has already been used. Please verify your email again.',
    };
  }

  return {
    ok: true,
    email: parsed.email,
    purpose: tokenPurpose,
    jti: parsed.jti,
    expiresAt: parsed.exp,
    userId: typeof parsed.uid === 'string' ? parsed.uid : undefined,
  };
}

export function markEmailProofConsumed(
  jti: string,
  email: string,
  expiresAt: number,
  now = Date.now()
): void {
  consumedProofs.set(jti, {
    jti,
    email,
    consumedAt: now,
    expiresAt,
  });
  pruneEmailVerificationState(now);
}

export function serializeEmailVerificationState(
  now = Date.now()
): SerializedEmailVerificationState {
  pruneEmailVerificationState(now);
  return {
    challenges: Array.from(pendingChallenges.entries()),
    consumedProofs: Array.from(consumedProofs.entries()),
    verifiedEmailOwners: Array.from(verifiedEmailOwners.entries()),
  };
}

export function loadEmailVerificationState(raw: any): void {
  if (!raw || typeof raw !== 'object') return;
  const now = Date.now();
  if (Array.isArray(raw.challenges)) {
    for (const row of raw.challenges) {
      if (
        Array.isArray(row) &&
        typeof row[0] === 'string' &&
        row[1] &&
        typeof row[1].codeHash === 'string' &&
        typeof row[1].salt === 'string' &&
        typeof row[1].expiresAt === 'number' &&
        now <= row[1].expiresAt
      ) {
        const purpose = normalizeEmailVerificationPurpose(row[1].purpose);
        const recEmail = typeof row[1].email === 'string' ? row[1].email : row[0].replace(/^(signup|password_reset|email_confirm):/, '');
        pendingChallenges.set(challengeKey(recEmail, purpose), {
          email: recEmail,
          purpose,
          codeHash: row[1].codeHash,
          salt: row[1].salt,
          expiresAt: row[1].expiresAt,
          attempts: Number(row[1].attempts || 0),
          maxAttempts: Number(row[1].maxAttempts || EMAIL_CODE_MAX_ATTEMPTS),
          userId: typeof row[1].userId === 'string' ? row[1].userId : undefined,
          createdAt: Number(row[1].createdAt || now),
        });
      }
    }
  }
  if (Array.isArray(raw.consumedProofs)) {
    for (const row of raw.consumedProofs) {
      if (
        Array.isArray(row) &&
        typeof row[0] === 'string' &&
        row[1] &&
        typeof row[1].expiresAt === 'number' &&
        now <= row[1].expiresAt
      ) {
        consumedProofs.set(row[0], {
          jti: row[0],
          email: String(row[1].email || ''),
          consumedAt: Number(row[1].consumedAt || now),
          expiresAt: row[1].expiresAt,
        });
      }
    }
  }
  if (Array.isArray(raw.verifiedEmailOwners)) {
    for (const row of raw.verifiedEmailOwners) {
      if (Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'string') {
        verifiedEmailOwners.set(row[0], row[1]);
      }
    }
  }
}

// ── Registration input validation & sanitization ─────────────────────────────

const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_FORMAT_REGEX = /^[a-z0-9_.]{2,32}$/;
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/g;
const CONTROL_CHARS_TEST_REGEX = /[\u0000-\u001F\u007F]/;

export function normalizeAndValidateEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.replace(/[\r\n]/g, '').trim().toLowerCase();
  if (!clean || clean.length > 254 || !EMAIL_FORMAT_REGEX.test(clean)) return null;
  return clean;
}

export function sanitizeRegistrationName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(CONTROL_CHARS_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

export function validateRegistrationUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!USERNAME_FORMAT_REGEX.test(trimmed)) return null;
  if (/^\.+$/.test(trimmed)) return null;
  return trimmed;
}

export function sanitizeRegistrationBio(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, 300);
}

export function validateAndSanitizeAvatar(
  raw: unknown
): { ok: true; avatar: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, avatar: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Invalid avatar format.' };
  }
  if (CONTROL_CHARS_TEST_REGEX.test(raw)) {
    return { ok: false, error: 'Invalid characters in avatar URL.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, avatar: '' };
  }
  // Safe bundled relative asset paths (disallow protocol-relative //)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (trimmed.length > 2048) {
      return { ok: false, error: 'Avatar URL is too long.' };
    }
    return { ok: true, avatar: trimmed };
  }
  // Safe raster data URLs (SVG explicitly excluded)
  if (trimmed.startsWith('data:')) {
    if (trimmed.length > 200000 || !SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
      return { ok: false, error: 'Unsupported avatar image format.' };
    }
    return { ok: true, avatar: trimmed };
  }
  // Safe http/https URLs only
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || trimmed.length > 2048) {
      return { ok: false, error: 'Avatar URL must use http or https.' };
    }
    return { ok: true, avatar: parsed.toString() };
  } catch {
    return { ok: false, error: 'Invalid avatar URL.' };
  }
}
