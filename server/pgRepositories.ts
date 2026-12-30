import crypto from 'crypto';
import type pg from 'pg';
import type { Queryable } from './db.js';
import { dbQuery, withTransaction } from './db.js';
import {
  EMAIL_CODE_MAX_ATTEMPTS,
  issueEmailProofToken,
  verifyVerificationCodeHash,
  type EmailVerificationPurpose,
  type VerifyCodeResult,
} from './emailVerification.js';
import { assertSafeAvatarForWrite } from './profileSecurity.js';

export interface PgUserRow {
  id: string;
  name: string;
  username: string;
  avatar_url: string;
  bio: string;
  is_verified: boolean;
  is_premium: boolean;
  telegram_id: string | null;
  telegram_username: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface PgAuthCredentialRow {
  user_id: string;
  email: string | null;
  password_hash: string;
  password_salt: string;
  role: 'user' | 'admin';
  claimed_at: Date | null;
  created_at: Date;
  updated_at: Date;
  username?: string;
}

export interface PgSessionRow {
  jti: string;
  user_id: string;
  role: 'user' | 'admin';
  device_label: string | null;
  last_seen_at: Date | null;
  issued_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
  username?: string;
}

export interface PgMessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_temp_id: string | null;
  text: string;
  media_type: string | null;
  external_media_url: string | null;
  voice_duration: string | number | null;
  status: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
  seen_at: Date | null;
  reply_to_json: Record<string, unknown> | null;
  story_reply_json: Record<string, unknown> | null;
  is_forwarded: boolean;
  forwarded_from_json: Record<string, unknown> | null;
  bubble_style: string;
  is_pinned: boolean;
  pinned_by: string | null;
  pinned_at: Date | null;
  deleted_for_users: string[];
  created_at: Date;
}

export type RelationType = 'follow' | 'block' | 'mute' | 'close_friend' | 'hide_story' | 'mute_story';

export interface DomainUserPrivacy {
  userId: string;
  showActivityStatus: boolean;
  readReceiptsEnabled: boolean;
  typingIndicatorsEnabled: boolean;
  allowMessagesFrom: 'everyone' | 'following' | 'nobody';
  storyDefaultAudience: 'everyone' | 'subscribers' | 'close_friends';
  storyReplyPermission: 'everyone' | 'subscribers' | 'off';
  saveStoriesToArchive: boolean;
  followingIds: string[];
  blockedUserIds: string[];
  mutedUserIds: string[];
  closeFriendIds: string[];
  hiddenStoryUserIds: string[];
  mutedStoryAuthorIds: string[];
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  readingStreakNotifs: boolean;
  chatStreakNotifs: boolean;
  soundEffectsEnabled: boolean;
  hapticsEnabled: boolean;
  reduceMotion: boolean;
  reduceTransparency: boolean;
  showStreakBadges: boolean;
  profileViewsEnabled: boolean;
  preferredLanguage?: string;
  textSize?: 'small' | 'default' | 'large' | 'xlarge';
  notificationPrefs?: Record<string, boolean>;
  mediaPrefs?: {
    imageQuality?: 'auto' | 'high' | 'data_saver';
    storyAudioDefault?: 'muted' | 'unmuted' | 'remember';
    videoAutoplay?: 'always' | 'wifi' | 'never';
  };
}

export interface DomainReadingStreak {
  currentStreak: number;
  longestStreak: number;
  lastCompletedDate?: string;
  dailyCompletedKeys: Record<string, string[]>;
  totalEpisodesCompleted: number;
  totalReadingSeconds: number;
  graceRestoreUsedAt?: number;
  lastGraceRestoreDate?: string;
  updatedAt: number;
}

function toMs(d: Date | string | null | undefined): number | undefined {
  if (!d) return undefined;
  const dt = d instanceof Date ? d : new Date(d);
  const t = dt.getTime();
  return Number.isFinite(t) ? t : undefined;
}

function toDateKey(d: Date | string | null | undefined): string | undefined {
  if (!d) return undefined;
  if (typeof d === 'string') {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(d);
    if (m) return m[1];
  }
  const dt = d instanceof Date ? d : new Date(d);
  if (!Number.isFinite(dt.getTime())) return undefined;
  return dt.toISOString().slice(0, 10);
}

// ── Users & Telegram Identity ─────────────────────────────────────────────────

export async function findUserById(id: string, client?: Queryable): Promise<PgUserRow | null> {
  const res = await dbQuery<PgUserRow>('SELECT * FROM users WHERE id = $1 LIMIT 1', [id], client);
  return res.rows[0] || null;
}

export async function findUserByUsernameLower(
  username: string,
  client?: Queryable
): Promise<PgUserRow | null> {
  const clean = username.trim().toLowerCase();
  if (!clean) return null;
  const res = await dbQuery<PgUserRow>(
    'SELECT * FROM users WHERE LOWER(username) = $1 LIMIT 1',
    [clean],
    client
  );
  return res.rows[0] || null;
}

export async function getUsersByIds(
  ids: string[],
  client?: Queryable
): Promise<Map<string, PgUserRow>> {
  const map = new Map<string, PgUserRow>();
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return map;
  const res = await dbQuery<PgUserRow>(
    'SELECT * FROM users WHERE id = ANY($1::text[])',
    [unique],
    client
  );
  for (const row of res.rows) map.set(row.id, row);
  return map;
}

export async function findUserByTelegramId(
  telegramId: string,
  client?: Queryable
): Promise<PgUserRow | null> {
  const res = await dbQuery<PgUserRow>(
    'SELECT * FROM users WHERE telegram_id = $1 LIMIT 1',
    [telegramId],
    client
  );
  return res.rows[0] || null;
}

export async function upsertUser(
  user: {
    id: string;
    name: string;
    username: string;
    avatarUrl?: string;
    bio?: string;
    isVerified?: boolean;
    isPremium?: boolean;
    telegramId?: string | null;
    telegramUsername?: string | null;
  },
  client?: Queryable
): Promise<PgUserRow> {
  const safeAvatarUrl = assertSafeAvatarForWrite(user.avatarUrl);
  const res = await dbQuery<PgUserRow>(
    `INSERT INTO users (id, name, username, avatar_url, bio, is_verified, is_premium, telegram_id, telegram_username)
     VALUES ($1, $2, $3, $4, COALESCE($5, ''), $6, $7, $8, $9)
     ON CONFLICT (id) DO UPDATE SET
       name = COALESCE(NULLIF(EXCLUDED.name, ''), users.name),
       username = COALESCE(NULLIF(EXCLUDED.username, ''), users.username),
       avatar_url = CASE WHEN EXCLUDED.avatar_url <> '' THEN EXCLUDED.avatar_url ELSE users.avatar_url END,
       bio = COALESCE($5, users.bio),
       is_verified = users.is_verified OR EXCLUDED.is_verified,
       telegram_id = COALESCE(EXCLUDED.telegram_id, users.telegram_id),
       telegram_username = COALESCE(EXCLUDED.telegram_username, users.telegram_username),
       updated_at = NOW()
     RETURNING *`,
    [
      user.id,
      user.name,
      user.username,
      safeAvatarUrl,
      user.bio !== undefined ? user.bio : null,
      Boolean(user.isVerified),
      Boolean(user.isPremium),
      user.telegramId ?? null,
      user.telegramUsername ?? null,
    ],
    client
  );
  return res.rows[0];
}

export async function ensureUserStub(
  id: string,
  fallback?: { name?: string; username?: string; avatar?: string; isVerified?: boolean },
  client?: Queryable
): Promise<void> {
  const safeAvatarUrl = assertSafeAvatarForWrite(fallback?.avatar);
  await dbQuery(
    `INSERT INTO users (id, name, username, avatar_url, is_verified)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO NOTHING`,
    [
      id,
      fallback?.name || (id === 'user-me' ? 'Alex' : 'Creator'),
      fallback?.username || (id === 'user-me' ? 'alex_creator' : id),
      safeAvatarUrl,
      Boolean(fallback?.isVerified),
    ],
    client
  );
}

export class TelegramUsernameConflictError extends Error {
  status = 409;
  constructor(message = 'That username is already taken. Please choose another.') {
    super(message);
    this.name = 'TelegramUsernameConflictError';
  }
}

export async function updateExistingTelegramUserTx(params: {
  telegramId: string;
  telegramUsername?: string;
  photoUrl?: string;
  isPremium?: boolean;
}): Promise<PgUserRow | null> {
  return withTransaction(async (client) => {
    await dbQuery('SELECT pg_advisory_xact_lock(hashtext($1))', [`tg:${params.telegramId}`], client);
    const existing = await findUserByTelegramId(params.telegramId, client);
    if (!existing) return null;

    const safePhotoUrl = assertSafeAvatarForWrite(params.photoUrl);
    const nextTgUsername = params.telegramUsername ?? null;
    const nextAvatarUrl =
      !existing.avatar_url && safePhotoUrl ? safePhotoUrl : existing.avatar_url;
    const nextPremium = Boolean(existing.is_premium || params.isPremium);

    let resultRow = existing;
    if (
      nextTgUsername !== existing.telegram_username ||
      nextAvatarUrl !== existing.avatar_url ||
      nextPremium !== existing.is_premium
    ) {
      const updated = await dbQuery<PgUserRow>(
        `UPDATE users
         SET telegram_username = COALESCE($2, telegram_username),
             avatar_url = CASE WHEN avatar_url = '' AND $3 <> '' THEN $3 ELSE avatar_url END,
             is_premium = is_premium OR $4,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [existing.id, nextTgUsername, safePhotoUrl, Boolean(params.isPremium)],
        client
      );
      if (updated.rows[0]) {
        resultRow = updated.rows[0];
      }
    }

    await dbQuery(
      `INSERT INTO user_privacy (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [existing.id],
      client
    );
    return resultRow;
  });
}

export async function provisionTelegramUserTx(params: {
  userId: string;
  telegramId: string;
  telegramUsername?: string;
  name: string;
  requestedUsername?: string;
  usernameCandidates: string[];
  avatarUrl?: string;
  bio?: string;
  isPremium?: boolean;
  preferredLanguage?: string;
}): Promise<{ user: PgUserRow; isNewAccount: boolean }> {
  const safeAvatarUrl = assertSafeAvatarForWrite(params.avatarUrl);
  return withTransaction(async (client) => {
    await dbQuery('SELECT pg_advisory_xact_lock(hashtext($1))', [`tg:${params.telegramId}`], client);

    const existing = await findUserByTelegramId(params.telegramId, client);
    if (existing) {
      await dbQuery(
        `INSERT INTO user_privacy (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
        [existing.id],
        client
      );
      return { user: existing, isNewAccount: false };
    }

    let chosenUsername = '';
    if (params.requestedUsername) {
      const taken = await findUserByUsernameLower(params.requestedUsername, client);
      if (taken) {
        throw new TelegramUsernameConflictError();
      }
      chosenUsername = params.requestedUsername;
    } else {
      for (const candidate of params.usernameCandidates) {
        if (!candidate) continue;
        const taken = await findUserByUsernameLower(candidate, client);
        if (!taken) {
          chosenUsername = candidate;
          break;
        }
      }
      if (!chosenUsername) {
        chosenUsername = `tg_${params.telegramId.slice(-8)}_${Date.now().toString(36).slice(-4)}`;
      }
    }

    const inserted = await upsertUser(
      {
        id: params.userId,
        name: params.name,
        username: chosenUsername,
        avatarUrl: safeAvatarUrl,
        bio: params.bio ?? 'Creator & story reader.',
        isVerified: false,
        isPremium: Boolean(params.isPremium),
        telegramId: params.telegramId,
        telegramUsername: params.telegramUsername ?? null,
      },
      client
    );

    const defaults = defaultUserPrivacy(inserted.id);
    if (params.preferredLanguage) {
      defaults.preferredLanguage = params.preferredLanguage;
    }
    await upsertUserPrivacy(defaults, client);

    return { user: inserted, isNewAccount: true };
  });
}

// ── Credentials & Persistent Sessions ─────────────────────────────────────────

export async function upsertAuthCredential(
  cred: {
    userId: string;
    email?: string | null;
    passwordHash: string;
    passwordSalt: string;
    role?: 'user' | 'admin';
    claimedAt?: number | null;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO user_auth_credentials (user_id, email, password_hash, password_salt, role, claimed_at)
     VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($6::double precision / 1000.0) END)
     ON CONFLICT (user_id) DO UPDATE SET
       email = COALESCE(EXCLUDED.email, user_auth_credentials.email),
       password_hash = EXCLUDED.password_hash,
       password_salt = EXCLUDED.password_salt,
       role = EXCLUDED.role,
       claimed_at = COALESCE(EXCLUDED.claimed_at, user_auth_credentials.claimed_at),
       updated_at = NOW()`,
    [
      cred.userId,
      cred.email ?? null,
      cred.passwordHash,
      cred.passwordSalt,
      cred.role || 'user',
      cred.claimedAt ?? null,
    ],
    client
  );
}

export class RegistrationConflictError extends Error {
  status = 409;
  field: 'email' | 'username' | 'account';
  constructor(field: 'email' | 'username' | 'account', message: string) {
    super(message);
    this.name = 'RegistrationConflictError';
    this.field = field;
  }
}

function mapPgUniqueViolation(err: any): RegistrationConflictError | null {
  if (!err || err.code !== '23505') return null;
  const constraint = String(err.constraint || '').toLowerCase();
  const detail = String(err.detail || '').toLowerCase();
  if (constraint.includes('email') || detail.includes('email')) {
    return new RegistrationConflictError(
      'email',
      'An account with that email address already exists.'
    );
  }
  if (constraint.includes('username') || detail.includes('username')) {
    return new RegistrationConflictError(
      'username',
      'That username is already taken. Please choose another.'
    );
  }
  return new RegistrationConflictError(
    'account',
    'An account with that username or email already exists.'
  );
}

export class EmailVerificationProofError extends Error {
  status = 403;
  constructor(message: string) {
    super(message);
    this.name = 'EmailVerificationProofError';
  }
}

export interface PgEmailVerificationRow {
  id: string;
  email: string;
  user_id: string | null;
  code_hash: string;
  code_salt: string;
  status: 'pending' | 'verified' | 'consumed' | 'locked' | 'expired' | 'superseded';
  attempts: number;
  max_attempts: number;
  expires_at: Date;
  locked_at: Date | null;
  verified_at: Date | null;
  proof_jti: string | null;
  proof_expires_at: Date | null;
  proof_consumed_at: Date | null;
  consumed_by_user_id: string | null;
  purpose?: EmailVerificationPurpose;
  created_at: Date;
  updated_at: Date;
}

export function isSchemaUpgradeRequiredError(err: any): boolean {
  const code = err?.code;
  return code === '42P01' || code === '42703';
}

export async function createEmailVerificationChallengeDb(
  params: {
    email: string;
    purpose?: EmailVerificationPurpose;
    userId?: string | null;
    codeHash: string;
    codeSalt: string;
    expiresAt: number;
    maxAttempts?: number;
  },
  pool?: pg.Pool
): Promise<{ id: string; expiresAt: number }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const purpose: EmailVerificationPurpose = params.purpose || 'signup';
  const id = `ev-${crypto.randomBytes(12).toString('hex')}`;
  const maxAttempts = params.maxAttempts ?? EMAIL_CODE_MAX_ATTEMPTS;

  try {
    return await withTransaction(async (client) => {
      await dbQuery(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        [`ev:email:${purpose}:${cleanEmail}`],
        client
      );
      await dbQuery(
        `UPDATE email_verifications
         SET status = 'superseded', updated_at = NOW()
         WHERE email = $1 AND purpose = $2 AND status = 'pending'`,
        [cleanEmail, purpose],
        client
      );
      await dbQuery(
        `INSERT INTO email_verifications (
           id, email, purpose, user_id, code_hash, code_salt, status, attempts, max_attempts, expires_at
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, 'pending', 0, $7,
           TO_TIMESTAMP($8::double precision / 1000.0)
         )`,
        [
          id,
          cleanEmail,
          purpose,
          params.userId ?? null,
          params.codeHash,
          params.codeSalt,
          maxAttempts,
          params.expiresAt,
        ],
        client
      );
      return { id, expiresAt: params.expiresAt };
    }, pool);
  } catch (err: any) {
    // Graceful pre-006 compatibility: only allow legacy signup fallback when purpose column does not exist yet
    if (err?.code === '42703' && purpose === 'signup') {
      return withTransaction(async (client) => {
        await dbQuery('SELECT pg_advisory_xact_lock(hashtext($1))', [`ev:email:${cleanEmail}`], client);
        await dbQuery(
          `UPDATE email_verifications
           SET status = 'superseded', updated_at = NOW()
           WHERE email = $1 AND status = 'pending'`,
          [cleanEmail],
          client
        );
        await dbQuery(
          `INSERT INTO email_verifications (
             id, email, user_id, code_hash, code_salt, status, attempts, max_attempts, expires_at
           )
           VALUES (
             $1, $2, $3, $4, $5, 'pending', 0, $6,
             TO_TIMESTAMP($7::double precision / 1000.0)
           )`,
          [
            id,
            cleanEmail,
            params.userId ?? null,
            params.codeHash,
            params.codeSalt,
            maxAttempts,
            params.expiresAt,
          ],
          client
        );
        return { id, expiresAt: params.expiresAt };
      }, pool);
    }
    throw err;
  }
}

export async function deletePendingEmailVerificationChallengeDb(
  id: string,
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `DELETE FROM email_verifications WHERE id = $1 AND status = 'pending'`,
    [id],
    client
  );
}

export async function verifyEmailVerificationCodeDb(
  email: string,
  rawCode: string,
  now = Date.now(),
  pool?: pg.Pool,
  purpose: EmailVerificationPurpose = 'signup'
): Promise<VerifyCodeResult> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanCode = rawCode.trim();
  const isSixDigits = /^\d{6}$/.test(cleanCode);

  const runVerify = (filterPurpose: boolean) =>
    withTransaction(async (client) => {
      const res = await dbQuery<PgEmailVerificationRow>(
        filterPurpose
          ? `SELECT *
             FROM email_verifications
             WHERE email = $1 AND purpose = $2 AND status = 'pending'
             ORDER BY created_at DESC
             LIMIT 1
             FOR UPDATE`
          : `SELECT *
             FROM email_verifications
             WHERE email = $1 AND status = 'pending'
             ORDER BY created_at DESC
             LIMIT 1
             FOR UPDATE`,
        filterPurpose ? [cleanEmail, purpose] : [cleanEmail],
        client
      );
      const record = res.rows[0];
      if (!record) {
        return {
          ok: false as const,
          status: 400 as const,
          reason: 'missing' as const,
          error: 'No pending verification found for this email. Please request a new code.',
        };
      }

      const expiresMs = new Date(record.expires_at).getTime();
      if (now > expiresMs) {
        await dbQuery(
          `UPDATE email_verifications
           SET status = 'expired', updated_at = NOW()
           WHERE id = $1`,
          [record.id],
          client
        );
        return {
          ok: false as const,
          status: 400 as const,
          reason: 'expired' as const,
          error: 'Verification code has expired. Please request a new code.',
        };
      }

      if (record.attempts >= record.max_attempts) {
        await dbQuery(
          `UPDATE email_verifications
           SET status = 'locked', locked_at = COALESCE(locked_at, NOW()), updated_at = NOW()
           WHERE id = $1`,
          [record.id],
          client
        );
        return {
          ok: false as const,
          status: 429 as const,
          reason: 'locked' as const,
          error: 'Too many invalid attempts. Please request a new verification code.',
        };
      }

      const matches =
        isSixDigits &&
        verifyVerificationCodeHash(cleanEmail, record.code_salt, cleanCode, record.code_hash);

      if (!matches) {
        const nextAttempts = record.attempts + 1;
        if (nextAttempts >= record.max_attempts) {
          await dbQuery(
            `UPDATE email_verifications
             SET attempts = $2, status = 'locked', locked_at = NOW(), updated_at = NOW()
             WHERE id = $1`,
            [record.id, nextAttempts],
            client
          );
          return {
            ok: false as const,
            status: 429 as const,
            reason: 'locked' as const,
            error: 'Too many invalid attempts. Please request a new verification code.',
          };
        }
        await dbQuery(
          `UPDATE email_verifications
           SET attempts = $2, updated_at = NOW()
           WHERE id = $1`,
          [record.id, nextAttempts],
          client
        );
        const remainingAttempts = record.max_attempts - nextAttempts;
        return {
          ok: false as const,
          status: 400 as const,
          reason: 'invalid' as const,
          remainingAttempts,
          error: `Invalid verification code. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining.`,
        };
      }

      const effectivePurpose: EmailVerificationPurpose = record.purpose || purpose;
      const proof = issueEmailProofToken({
        email: cleanEmail,
        purpose: effectivePurpose,
        userId: record.user_id || undefined,
        now,
      });

      const updateRes = await dbQuery(
        `UPDATE email_verifications
         SET status = 'verified',
             verified_at = NOW(),
             proof_jti = $2,
             proof_expires_at = TO_TIMESTAMP($3::double precision / 1000.0),
             updated_at = NOW()
         WHERE id = $1 AND status = 'pending'`,
        [record.id, proof.jti, proof.expiresAt],
        client
      );
      if ((updateRes.rowCount || 0) !== 1) {
        return {
          ok: false as const,
          status: 400 as const,
          reason: 'missing' as const,
          error: 'This verification code has already been used. Please request a new code.',
        };
      }

      return {
        ok: true as const,
        email: cleanEmail,
        purpose: effectivePurpose,
        userId: record.user_id || undefined,
        emailVerificationToken: proof.token,
        verificationExpiresAt: proof.expiresAt,
      };
    }, pool);

  try {
    return await runVerify(true);
  } catch (err: any) {
    if (err?.code === '42703' && purpose === 'signup') {
      return await runVerify(false);
    }
    throw err;
  }
}

export async function hasVerifiedEmailForUserDb(
  email: string,
  userId: string,
  client?: Queryable
): Promise<boolean> {
  const cleanEmail = email.trim().toLowerCase();
  const res = await dbQuery(
    `SELECT 1
     FROM email_verifications
     WHERE email = $1 AND user_id = $2 AND status IN ('verified', 'consumed')
     LIMIT 1`,
    [cleanEmail, userId],
    client
  );
  return (res.rowCount || 0) > 0;
}

export async function pruneExpiredEmailVerificationsDb(client?: Queryable): Promise<number> {
  const res = await dbQuery(
    `DELETE FROM email_verifications
     WHERE (status = 'pending' AND expires_at < NOW() - INTERVAL '1 hour')
        OR (status = 'verified' AND COALESCE(proof_expires_at, expires_at) < NOW() - INTERVAL '1 hour')
        OR (status IN ('expired', 'locked', 'superseded', 'consumed') AND updated_at < NOW() - INTERVAL '7 days')`,
    [],
    client
  );
  return res.rowCount || 0;
}

export async function registerUserAtomicTx(
  params: {
    userId: string;
    name: string;
    username: string;
    email: string;
    proofJti: string;
    passwordHash: string;
    passwordSalt: string;
    avatarUrl: string;
    bio: string;
    now?: number;
  },
  pool?: pg.Pool
): Promise<PgUserRow> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanUsername = params.username.trim().toLowerCase();
  const nowMs = params.now ?? Date.now();
  const lockKeys = [
    `reg:email:${cleanEmail}`,
    `reg:username:${cleanUsername}`,
  ].sort();

  try {
    return await withTransaction(async (client) => {
      // Deterministic lock ordering prevents deadlocks across concurrent registrations.
      for (const key of lockKeys) {
        await dbQuery('SELECT pg_advisory_xact_lock(hashtext($1))', [key], client);
      }

      // Lock and validate the persistent single-use proof row BEFORE checking conflicts or inserting.
      const proofRes = await dbQuery<PgEmailVerificationRow>(
        `SELECT *
         FROM email_verifications
         WHERE proof_jti = $1
         LIMIT 1
         FOR UPDATE`,
        [params.proofJti],
        client
      );
      const proofRow = proofRes.rows[0];
      if (!proofRow) {
        throw new EmailVerificationProofError(
          'Please verify your email address before creating an account.'
        );
      }
      if (proofRow.email !== cleanEmail) {
        throw new EmailVerificationProofError(
          'Email verification does not match this email address. Please verify again.'
        );
      }
      if (proofRow.purpose && proofRow.purpose !== 'signup') {
        throw new EmailVerificationProofError(
          'This verification token cannot be used to create an account. Please verify your email again.'
        );
      }
      if (proofRow.status === 'consumed' || proofRow.proof_consumed_at !== null) {
        throw new EmailVerificationProofError(
          'This email verification has already been used. Please verify your email again.'
        );
      }
      if (proofRow.status !== 'verified') {
        throw new EmailVerificationProofError(
          'Invalid email verification state. Please verify your email again.'
        );
      }
      const proofExpiresMs = proofRow.proof_expires_at
        ? new Date(proofRow.proof_expires_at).getTime()
        : 0;
      if (!proofExpiresMs || nowMs > proofExpiresMs) {
        throw new EmailVerificationProofError(
          'Your email verification has expired. Please request a new verification code.'
        );
      }

      const existingByUsername = await findUserByUsernameLower(cleanUsername, client);
      const existingCredByUsername = await findAuthCredentialByIdentifier(cleanUsername, client);
      const existingCredByEmail = await findAuthCredentialByIdentifier(cleanEmail, client);

      if (existingCredByEmail) {
        throw new RegistrationConflictError(
          'email',
          'An account with that email address already exists.'
        );
      }
      if (existingByUsername || existingCredByUsername) {
        // Throwing rolls back the transaction, leaving the proof row 'verified' so the user can retry.
        throw new RegistrationConflictError(
          'username',
          'That username is already taken. Please choose another.'
        );
      }

      const inserted = await upsertUser(
        {
          id: params.userId,
          name: params.name,
          username: cleanUsername,
          avatarUrl: params.avatarUrl,
          bio: params.bio,
          isVerified: false,
          isPremium: false,
        },
        client
      );

      await upsertAuthCredential(
        {
          userId: params.userId,
          email: cleanEmail,
          passwordHash: params.passwordHash,
          passwordSalt: params.passwordSalt,
          role: 'user',
        },
        client
      );

      await upsertUserPrivacy(defaultUserPrivacy(params.userId), client);

      const consumeRes = await dbQuery(
        `UPDATE email_verifications
         SET status = 'consumed',
             proof_consumed_at = NOW(),
             consumed_by_user_id = $2,
             updated_at = NOW()
         WHERE id = $1 AND status = 'verified' AND proof_consumed_at IS NULL`,
        [proofRow.id, params.userId],
        client
      );
      if ((consumeRes.rowCount || 0) !== 1) {
        throw new EmailVerificationProofError(
          'This email verification has already been used. Please verify your email again.'
        );
      }

      await dbQuery(
        `UPDATE email_verifications
         SET status = 'superseded', updated_at = NOW()
         WHERE email = $1 AND status = 'pending'`,
        [cleanEmail],
        client
      );

      return inserted;
    }, pool);
  } catch (err: any) {
    if (err instanceof RegistrationConflictError || err instanceof EmailVerificationProofError) {
      throw err;
    }
    const mapped = mapPgUniqueViolation(err);
    if (mapped) {
      throw mapped;
    }
    throw err;
  }
}

export async function findAuthCredentialByUserId(
  userId: string,
  client?: Queryable
): Promise<PgAuthCredentialRow | null> {
  const res = await dbQuery<PgAuthCredentialRow>(
    `SELECT c.*, u.username
     FROM user_auth_credentials c
     INNER JOIN users u ON u.id = c.user_id
     WHERE c.user_id = $1
     LIMIT 1`,
    [userId],
    client
  );
  return res.rows[0] || null;
}

export async function findAuthCredentialByIdentifier(
  identifier: string,
  client?: Queryable
): Promise<PgAuthCredentialRow | null> {
  const clean = identifier.trim().toLowerCase().replace(/^@/, '');
  const res = await dbQuery<PgAuthCredentialRow>(
    `SELECT c.*, u.username
     FROM user_auth_credentials c
     INNER JOIN users u ON u.id = c.user_id
     WHERE LOWER(c.user_id) = $1 OR LOWER(u.username) = $1 OR (c.email IS NOT NULL AND LOWER(c.email) = $1)
     LIMIT 1`,
    [clean],
    client
  );
  return res.rows[0] || null;
}

export async function createDbSession(
  session: {
    jti: string;
    userId: string;
    role: 'user' | 'admin';
    issuedAt: number;
    expiresAt: number;
    deviceLabel?: string | null;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO user_sessions (jti, user_id, role, device_label, issued_at, expires_at, last_seen_at)
     VALUES ($1, $2, $3, $4, TO_TIMESTAMP($5::double precision / 1000.0), TO_TIMESTAMP($6::double precision / 1000.0), NOW())
     ON CONFLICT (jti) DO NOTHING`,
    [
      session.jti,
      session.userId,
      session.role,
      session.deviceLabel ?? null,
      session.issuedAt,
      session.expiresAt,
    ],
    client
  );
}

export async function getActiveDbSession(
  jti: string,
  client?: Queryable
): Promise<PgSessionRow | null> {
  const res = await dbQuery<PgSessionRow>(
    `SELECT s.*, u.username
     FROM user_sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.jti = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()
     LIMIT 1`,
    [jti],
    client
  );
  return res.rows[0] || null;
}

export async function touchDbSessionExpiry(
  jti: string,
  expiresAt: number,
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `UPDATE user_sessions
     SET expires_at = TO_TIMESTAMP($2::double precision / 1000.0),
         last_seen_at = NOW()
     WHERE jti = $1 AND revoked_at IS NULL`,
    [jti, expiresAt],
    client
  );
}

export async function revokeDbSession(jti: string, client?: Queryable): Promise<void> {
  await dbQuery(
    'UPDATE user_sessions SET revoked_at = NOW() WHERE jti = $1 AND revoked_at IS NULL',
    [jti],
    client
  );
}

export async function revokeAllUserSessions(userId: string, client?: Queryable): Promise<void> {
  await dbQuery(
    'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId],
    client
  );
}

export async function pruneExpiredDbSessions(client?: Queryable): Promise<number> {
  const res = await dbQuery(
    "DELETE FROM user_sessions WHERE expires_at <= NOW() OR (revoked_at IS NOT NULL AND revoked_at < NOW() - INTERVAL '30 days')",
    [],
    client
  );
  return res.rowCount || 0;
}

// ── Privacy & Relationships ───────────────────────────────────────────────────

export function defaultUserPrivacy(userId: string): DomainUserPrivacy {
  return {
    userId,
    showActivityStatus: true,
    readReceiptsEnabled: true,
    typingIndicatorsEnabled: true,
    allowMessagesFrom: 'everyone',
    storyDefaultAudience: 'everyone',
    storyReplyPermission: 'everyone',
    saveStoriesToArchive: true,
    followingIds: [],
    blockedUserIds: [],
    mutedUserIds: [],
    closeFriendIds: [],
    hiddenStoryUserIds: [],
    mutedStoryAuthorIds: [],
    quietHoursEnabled: false,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
    readingStreakNotifs: true,
    chatStreakNotifs: true,
    soundEffectsEnabled: false,
    hapticsEnabled: true,
    reduceMotion: false,
    reduceTransparency: false,
    showStreakBadges: true,
    profileViewsEnabled: true,
  };
}

export async function getUserPrivacyState(
  userId: string,
  client?: Queryable
): Promise<DomainUserPrivacy> {
  const [privRes, relRes] = await Promise.all([
    dbQuery<Record<string, any>>(
      'SELECT * FROM user_privacy WHERE user_id = $1 LIMIT 1',
      [userId],
      client
    ),
    dbQuery<{ target_id: string; relation_type: RelationType }>(
      'SELECT target_id, relation_type FROM user_relationships WHERE actor_id = $1 ORDER BY created_at ASC',
      [userId],
      client
    ),
  ]);

  const base = defaultUserPrivacy(userId);
  const row = privRes.rows[0];
  if (row) {
    base.showActivityStatus = row.show_activity_status !== false;
    base.readReceiptsEnabled = row.read_receipts_enabled !== false;
    base.typingIndicatorsEnabled = row.typing_indicators_enabled !== false;
    base.allowMessagesFrom = row.allow_messages_from || 'everyone';
    base.storyDefaultAudience = row.story_default_audience || 'everyone';
    base.storyReplyPermission = row.story_reply_permission || 'everyone';
    base.saveStoriesToArchive = row.save_stories_to_archive !== false;
    base.quietHoursEnabled = Boolean(row.quiet_hours_enabled);
    base.quietHoursStart = row.quiet_hours_start || '22:00';
    base.quietHoursEnd = row.quiet_hours_end || '07:00';
    base.readingStreakNotifs = row.reading_streak_notifs !== false;
    base.chatStreakNotifs = row.chat_streak_notifs !== false;
    base.soundEffectsEnabled = Boolean(row.sound_effects_enabled);
    base.hapticsEnabled = row.haptics_enabled !== false;
    base.reduceMotion = Boolean(row.reduce_motion);
    base.reduceTransparency = Boolean(row.reduce_transparency);
    base.showStreakBadges = row.show_streak_badges !== false;
    base.profileViewsEnabled = row.profile_views_enabled !== false;
    if (row.preferred_language) base.preferredLanguage = row.preferred_language;
    if (row.text_size === 'small' || row.text_size === 'default' || row.text_size === 'large' || row.text_size === 'xlarge') {
      base.textSize = row.text_size;
    }
    if (row.notification_prefs_json && typeof row.notification_prefs_json === 'object') {
      base.notificationPrefs = row.notification_prefs_json;
    }
    if (row.media_prefs_json && typeof row.media_prefs_json === 'object') {
      base.mediaPrefs = row.media_prefs_json;
    }
  }

  for (const r of relRes.rows) {
    if (r.relation_type === 'follow') base.followingIds.push(r.target_id);
    else if (r.relation_type === 'block') base.blockedUserIds.push(r.target_id);
    else if (r.relation_type === 'mute') base.mutedUserIds.push(r.target_id);
    else if (r.relation_type === 'close_friend') base.closeFriendIds.push(r.target_id);
    else if (r.relation_type === 'hide_story') base.hiddenStoryUserIds.push(r.target_id);
    else if (r.relation_type === 'mute_story') base.mutedStoryAuthorIds.push(r.target_id);
  }

  return base;
}

export async function getUserPrivacyMap(
  userIds: string[],
  client?: Queryable
): Promise<Map<string, DomainUserPrivacy>> {
  const unique = Array.from(new Set(userIds.filter(Boolean)));
  const result = new Map<string, DomainUserPrivacy>();
  for (const id of unique) result.set(id, defaultUserPrivacy(id));
  if (unique.length === 0) return result;

  const [privRes, relRes] = await Promise.all([
    dbQuery<Record<string, any>>(
      'SELECT * FROM user_privacy WHERE user_id = ANY($1::text[])',
      [unique],
      client
    ),
    dbQuery<{ actor_id: string; target_id: string; relation_type: RelationType }>(
      'SELECT actor_id, target_id, relation_type FROM user_relationships WHERE actor_id = ANY($1::text[])',
      [unique],
      client
    ),
  ]);

  for (const row of privRes.rows) {
    const p = result.get(row.user_id) || defaultUserPrivacy(row.user_id);
    p.showActivityStatus = row.show_activity_status !== false;
    p.readReceiptsEnabled = row.read_receipts_enabled !== false;
    p.typingIndicatorsEnabled = row.typing_indicators_enabled !== false;
    p.allowMessagesFrom = row.allow_messages_from || 'everyone';
    p.storyDefaultAudience = row.story_default_audience || 'everyone';
    p.storyReplyPermission = row.story_reply_permission || 'everyone';
    p.saveStoriesToArchive = row.save_stories_to_archive !== false;
    p.quietHoursEnabled = Boolean(row.quiet_hours_enabled);
    p.quietHoursStart = row.quiet_hours_start || '22:00';
    p.quietHoursEnd = row.quiet_hours_end || '07:00';
    p.readingStreakNotifs = row.reading_streak_notifs !== false;
    p.chatStreakNotifs = row.chat_streak_notifs !== false;
    p.soundEffectsEnabled = Boolean(row.sound_effects_enabled);
    p.hapticsEnabled = row.haptics_enabled !== false;
    p.reduceMotion = Boolean(row.reduce_motion);
    p.reduceTransparency = Boolean(row.reduce_transparency);
    p.showStreakBadges = row.show_streak_badges !== false;
    p.profileViewsEnabled = row.profile_views_enabled !== false;
    if (row.preferred_language) p.preferredLanguage = row.preferred_language;
    if (row.text_size === 'small' || row.text_size === 'default' || row.text_size === 'large' || row.text_size === 'xlarge') {
      p.textSize = row.text_size;
    }
    if (row.notification_prefs_json && typeof row.notification_prefs_json === 'object') {
      p.notificationPrefs = row.notification_prefs_json;
    }
    if (row.media_prefs_json && typeof row.media_prefs_json === 'object') {
      p.mediaPrefs = row.media_prefs_json;
    }
    result.set(row.user_id, p);
  }

  for (const r of relRes.rows) {
    const p = result.get(r.actor_id);
    if (!p) continue;
    if (r.relation_type === 'follow') p.followingIds.push(r.target_id);
    else if (r.relation_type === 'block') p.blockedUserIds.push(r.target_id);
    else if (r.relation_type === 'mute') p.mutedUserIds.push(r.target_id);
    else if (r.relation_type === 'close_friend') p.closeFriendIds.push(r.target_id);
    else if (r.relation_type === 'hide_story') p.hiddenStoryUserIds.push(r.target_id);
    else if (r.relation_type === 'mute_story') p.mutedStoryAuthorIds.push(r.target_id);
  }

  return result;
}

export async function upsertUserPrivacy(
  p: {
    userId: string;
    showActivityStatus?: boolean;
    readReceiptsEnabled?: boolean;
    typingIndicatorsEnabled?: boolean;
    allowMessagesFrom?: 'everyone' | 'following' | 'nobody';
    storyDefaultAudience?: 'everyone' | 'subscribers' | 'close_friends';
    storyReplyPermission?: 'everyone' | 'subscribers' | 'off';
    saveStoriesToArchive?: boolean;
    quietHoursEnabled?: boolean;
    quietHoursStart?: string;
    quietHoursEnd?: string;
    readingStreakNotifs?: boolean;
    chatStreakNotifs?: boolean;
    soundEffectsEnabled?: boolean;
    hapticsEnabled?: boolean;
    reduceMotion?: boolean;
    reduceTransparency?: boolean;
    showStreakBadges?: boolean;
    profileViewsEnabled?: boolean;
    preferredLanguage?: string | null;
    textSize?: 'small' | 'default' | 'large' | 'xlarge';
    notificationPrefs?: Record<string, boolean>;
    mediaPrefs?: {
      imageQuality?: 'auto' | 'high' | 'data_saver';
      storyAudioDefault?: 'muted' | 'unmuted' | 'remember';
      videoAutoplay?: 'always' | 'wifi' | 'never';
    };
  },
  client?: Queryable
): Promise<void> {
  const baseValues = [
    p.userId,
    p.showActivityStatus !== false,
    p.readReceiptsEnabled !== false,
    p.typingIndicatorsEnabled !== false,
    p.allowMessagesFrom || 'everyone',
    p.storyDefaultAudience || 'everyone',
    p.storyReplyPermission || 'everyone',
    p.saveStoriesToArchive !== false,
    Boolean(p.quietHoursEnabled),
    p.quietHoursStart || '22:00',
    p.quietHoursEnd || '07:00',
    p.readingStreakNotifs !== false,
    p.chatStreakNotifs !== false,
    Boolean(p.soundEffectsEnabled),
    p.hapticsEnabled !== false,
    Boolean(p.reduceMotion),
    Boolean(p.reduceTransparency),
    p.showStreakBadges !== false,
    p.profileViewsEnabled !== false,
    p.preferredLanguage ?? null,
  ];
  const savepointName = 'sp_upsert_user_privacy';
  const useSavepoint = Boolean(client);
  let savepointActive = false;

  try {
    if (useSavepoint) {
      await dbQuery(`SAVEPOINT ${savepointName}`, undefined, client);
      savepointActive = true;
    }
    await dbQuery(
      `INSERT INTO user_privacy (
         user_id, show_activity_status, read_receipts_enabled, typing_indicators_enabled,
         allow_messages_from, story_default_audience, story_reply_permission, save_stories_to_archive,
         quiet_hours_enabled, quiet_hours_start, quiet_hours_end,
         reading_streak_notifs, chat_streak_notifs, sound_effects_enabled, haptics_enabled,
         reduce_motion, reduce_transparency, show_streak_badges, profile_views_enabled, preferred_language,
         text_size, notification_prefs_json, media_prefs_json
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb,$23::jsonb)
       ON CONFLICT (user_id) DO UPDATE SET
         show_activity_status = EXCLUDED.show_activity_status,
         read_receipts_enabled = EXCLUDED.read_receipts_enabled,
         typing_indicators_enabled = EXCLUDED.typing_indicators_enabled,
         allow_messages_from = EXCLUDED.allow_messages_from,
         story_default_audience = EXCLUDED.story_default_audience,
         story_reply_permission = EXCLUDED.story_reply_permission,
         save_stories_to_archive = EXCLUDED.save_stories_to_archive,
         quiet_hours_enabled = EXCLUDED.quiet_hours_enabled,
         quiet_hours_start = EXCLUDED.quiet_hours_start,
         quiet_hours_end = EXCLUDED.quiet_hours_end,
         reading_streak_notifs = EXCLUDED.reading_streak_notifs,
         chat_streak_notifs = EXCLUDED.chat_streak_notifs,
         sound_effects_enabled = EXCLUDED.sound_effects_enabled,
         haptics_enabled = EXCLUDED.haptics_enabled,
         reduce_motion = EXCLUDED.reduce_motion,
         reduce_transparency = EXCLUDED.reduce_transparency,
         show_streak_badges = EXCLUDED.show_streak_badges,
         profile_views_enabled = EXCLUDED.profile_views_enabled,
         preferred_language = COALESCE(EXCLUDED.preferred_language, user_privacy.preferred_language),
         text_size = COALESCE(EXCLUDED.text_size, user_privacy.text_size),
         notification_prefs_json = COALESCE(EXCLUDED.notification_prefs_json, user_privacy.notification_prefs_json),
         media_prefs_json = COALESCE(EXCLUDED.media_prefs_json, user_privacy.media_prefs_json),
         updated_at = NOW()`,
      [
        ...baseValues,
        p.textSize || 'default',
        JSON.stringify(p.notificationPrefs || {}),
        JSON.stringify(p.mediaPrefs || {}),
      ],
      client
    );
    if (savepointActive) {
      await dbQuery(`RELEASE SAVEPOINT ${savepointName}`, undefined, client);
      savepointActive = false;
    }
  } catch (err: any) {
    if (savepointActive) {
      try {
        await dbQuery(`ROLLBACK TO SAVEPOINT ${savepointName}`, undefined, client);
        await dbQuery(`RELEASE SAVEPOINT ${savepointName}`, undefined, client);
      } catch {
        // Ignore savepoint cleanup errors so the original database error surfaces
      }
      savepointActive = false;
    }
    // Graceful pre-006 compatibility: fall back to base columns if migration 006 is not yet applied
    if (err?.code === '42703') {
      await dbQuery(
        `INSERT INTO user_privacy (
           user_id, show_activity_status, read_receipts_enabled, typing_indicators_enabled,
           allow_messages_from, story_default_audience, story_reply_permission, save_stories_to_archive,
           quiet_hours_enabled, quiet_hours_start, quiet_hours_end,
           reading_streak_notifs, chat_streak_notifs, sound_effects_enabled, haptics_enabled,
           reduce_motion, reduce_transparency, show_streak_badges, profile_views_enabled, preferred_language
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
         ON CONFLICT (user_id) DO UPDATE SET
           show_activity_status = EXCLUDED.show_activity_status,
           read_receipts_enabled = EXCLUDED.read_receipts_enabled,
           typing_indicators_enabled = EXCLUDED.typing_indicators_enabled,
           allow_messages_from = EXCLUDED.allow_messages_from,
           story_default_audience = EXCLUDED.story_default_audience,
           story_reply_permission = EXCLUDED.story_reply_permission,
           save_stories_to_archive = EXCLUDED.save_stories_to_archive,
           quiet_hours_enabled = EXCLUDED.quiet_hours_enabled,
           quiet_hours_start = EXCLUDED.quiet_hours_start,
           quiet_hours_end = EXCLUDED.quiet_hours_end,
           reading_streak_notifs = EXCLUDED.reading_streak_notifs,
           chat_streak_notifs = EXCLUDED.chat_streak_notifs,
           sound_effects_enabled = EXCLUDED.sound_effects_enabled,
           haptics_enabled = EXCLUDED.haptics_enabled,
           reduce_motion = EXCLUDED.reduce_motion,
           reduce_transparency = EXCLUDED.reduce_transparency,
           show_streak_badges = EXCLUDED.show_streak_badges,
           profile_views_enabled = EXCLUDED.profile_views_enabled,
           preferred_language = COALESCE(EXCLUDED.preferred_language, user_privacy.preferred_language),
           updated_at = NOW()`,
        baseValues,
        client
      );
      return;
    }
    throw err;
  }
}

export async function saveUserPrivacyTx(
  priv: DomainUserPrivacy,
  relationSetsToSync: Partial<Record<RelationType, string[]>>,
  profileMeta?: { name?: string; username?: string; avatar?: string; bio?: string },
  pool?: pg.Pool
): Promise<void> {
  try {
    await withTransaction(async (client) => {
      const cleanUsername = profileMeta?.username?.trim().toLowerCase() || undefined;
      if (cleanUsername) {
        await dbQuery(
          'SELECT pg_advisory_xact_lock(hashtext($1))',
          [`reg:username:${cleanUsername}`],
          client
        );
        const conflictUser = await findUserByUsernameLower(cleanUsername, client);
        if (conflictUser && conflictUser.id !== priv.userId) {
          throw new RegistrationConflictError('username', 'That username is already taken.');
        }
      }

      await ensureUserStub(
        priv.userId,
        profileMeta
          ? {
              name: profileMeta.name,
              username: cleanUsername,
              avatar: profileMeta.avatar,
            }
          : undefined,
        client
      );
      if (
        profileMeta &&
        (profileMeta.name ||
          cleanUsername ||
          profileMeta.avatar !== undefined ||
          profileMeta.bio !== undefined)
      ) {
        const existing = await findUserById(priv.userId, client);
        await upsertUser(
          {
            id: priv.userId,
            name: profileMeta.name || existing?.name || 'Creator',
            username: cleanUsername || existing?.username || priv.userId,
            avatarUrl:
              profileMeta.avatar !== undefined
                ? profileMeta.avatar
                : existing?.avatar_url || '',
            bio: profileMeta.bio,
            isVerified: Boolean(existing?.is_verified),
          },
          client
        );
        // upsertUser preserves existing avatar_url when passed '', so deliberate clearing updates explicitly.
        if (profileMeta.avatar === '') {
          await dbQuery(
            `UPDATE users SET avatar_url = '', updated_at = NOW() WHERE id = $1`,
            [priv.userId],
            client
          );
        }
      }

      await upsertUserPrivacy(
        {
          userId: priv.userId,
          showActivityStatus: priv.showActivityStatus,
          readReceiptsEnabled: priv.readReceiptsEnabled,
          typingIndicatorsEnabled: priv.typingIndicatorsEnabled,
          allowMessagesFrom: priv.allowMessagesFrom,
          storyDefaultAudience: priv.storyDefaultAudience,
          storyReplyPermission: priv.storyReplyPermission,
          saveStoriesToArchive: priv.saveStoriesToArchive,
          quietHoursEnabled: priv.quietHoursEnabled,
          quietHoursStart: priv.quietHoursStart,
          quietHoursEnd: priv.quietHoursEnd,
          readingStreakNotifs: priv.readingStreakNotifs,
          chatStreakNotifs: priv.chatStreakNotifs,
          soundEffectsEnabled: priv.soundEffectsEnabled,
          hapticsEnabled: priv.hapticsEnabled,
          reduceMotion: priv.reduceMotion,
          reduceTransparency: priv.reduceTransparency,
          showStreakBadges: priv.showStreakBadges,
          profileViewsEnabled: priv.profileViewsEnabled,
          preferredLanguage: priv.preferredLanguage ?? null,
          textSize: priv.textSize,
          notificationPrefs: priv.notificationPrefs,
          mediaPrefs: priv.mediaPrefs,
        },
        client
      );

      for (const [relType, targetList] of Object.entries(relationSetsToSync) as Array<
        [RelationType, string[] | undefined]
      >) {
        if (!Array.isArray(targetList)) continue;
        const cleanTargets = Array.from(new Set(targetList.filter((t) => t && t !== priv.userId)));
        await dbQuery(
          'DELETE FROM user_relationships WHERE actor_id = $1 AND relation_type = $2',
          [priv.userId, relType],
          client
        );
        for (const targetId of cleanTargets) {
          await ensureUserStub(targetId, undefined, client);
          await dbQuery(
            `INSERT INTO user_relationships (actor_id, target_id, relation_type)
             VALUES ($1, $2, $3)
             ON CONFLICT (actor_id, target_id, relation_type) DO NOTHING`,
            [priv.userId, targetId, relType],
            client
          );
        }
      }
    }, pool);
  } catch (err: any) {
    if (err instanceof RegistrationConflictError) {
      throw err;
    }
    const mapped = mapPgUniqueViolation(err);
    if (mapped) {
      throw mapped;
    }
    throw err;
  }
}

export async function setUserRelationship(
  actorId: string,
  targetId: string,
  relationType: RelationType,
  active: boolean,
  client?: Queryable
): Promise<void> {
  if (actorId === targetId) return;
  if (active) {
    await ensureUserStub(actorId, undefined, client);
    await ensureUserStub(targetId, undefined, client);
    await dbQuery(
      `INSERT INTO user_relationships (actor_id, target_id, relation_type)
       VALUES ($1, $2, $3)
       ON CONFLICT (actor_id, target_id, relation_type) DO NOTHING`,
      [actorId, targetId, relationType],
      client
    );
  } else {
    await dbQuery(
      'DELETE FROM user_relationships WHERE actor_id = $1 AND target_id = $2 AND relation_type = $3',
      [actorId, targetId, relationType],
      client
    );
  }
}

export async function isBlockedBetween(
  userA: string,
  userB: string,
  client?: Queryable
): Promise<boolean> {
  const res = await dbQuery(
    `SELECT 1 FROM user_relationships
     WHERE relation_type = 'block'
       AND ((actor_id = $1 AND target_id = $2) OR (actor_id = $2 AND target_id = $1))
     LIMIT 1`,
    [userA, userB],
    client
  );
  return (res.rowCount || 0) > 0;
}

// ── Reading Streaks ───────────────────────────────────────────────────────────

export async function getReadingStreakDb(
  userId: string,
  client?: Queryable
): Promise<DomainReadingStreak> {
  const res = await dbQuery<Record<string, any>>(
    'SELECT * FROM reading_streaks WHERE user_id = $1 LIMIT 1',
    [userId],
    client
  );
  const row = res.rows[0];
  if (!row) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      dailyCompletedKeys: {},
      totalEpisodesCompleted: 0,
      totalReadingSeconds: 0,
      updatedAt: Date.now(),
    };
  }
  return {
    currentStreak: Number(row.current_streak || 0),
    longestStreak: Number(row.longest_streak || 0),
    lastCompletedDate: toDateKey(row.last_completed_date),
    dailyCompletedKeys:
      row.daily_completed_keys && typeof row.daily_completed_keys === 'object'
        ? row.daily_completed_keys
        : {},
    totalEpisodesCompleted: Number(row.total_episodes_completed || 0),
    totalReadingSeconds: Number(row.total_reading_seconds || 0),
    graceRestoreUsedAt: toMs(row.grace_restore_used_at),
    lastGraceRestoreDate: toDateKey(row.last_grace_restore_date),
    updatedAt: toMs(row.updated_at) || Date.now(),
  };
}

export async function upsertReadingStreakDb(
  userId: string,
  streak: DomainReadingStreak,
  client?: Queryable
): Promise<void> {
  await ensureUserStub(userId, undefined, client);
  await dbQuery(
    `INSERT INTO reading_streaks (
       user_id, current_streak, longest_streak, last_completed_date, daily_completed_keys,
       total_episodes_completed, total_reading_seconds, grace_restore_used_at, last_grace_restore_date, updated_at
     ) VALUES (
       $1,$2,$3,$4::date,$5::jsonb,$6,$7,
       CASE WHEN $8::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($8::double precision / 1000.0) END,
       $9::date,
       TO_TIMESTAMP($10::double precision / 1000.0)
     )
     ON CONFLICT (user_id) DO UPDATE SET
       current_streak = EXCLUDED.current_streak,
       longest_streak = GREATEST(reading_streaks.longest_streak, EXCLUDED.longest_streak),
       last_completed_date = EXCLUDED.last_completed_date,
       daily_completed_keys = EXCLUDED.daily_completed_keys,
       total_episodes_completed = EXCLUDED.total_episodes_completed,
       total_reading_seconds = EXCLUDED.total_reading_seconds,
       grace_restore_used_at = EXCLUDED.grace_restore_used_at,
       last_grace_restore_date = EXCLUDED.last_grace_restore_date,
       updated_at = EXCLUDED.updated_at`,
    [
      userId,
      streak.currentStreak,
      streak.longestStreak,
      streak.lastCompletedDate || null,
      JSON.stringify(streak.dailyCompletedKeys || {}),
      streak.totalEpisodesCompleted,
      streak.totalReadingSeconds,
      streak.graceRestoreUsedAt ?? null,
      streak.lastGraceRestoreDate || null,
      streak.updatedAt || Date.now(),
    ],
    client
  );
}

// ── Conversations, Membership & Messages ──────────────────────────────────────

export async function isConversationMember(
  conversationId: string,
  userId: string,
  client?: Queryable
): Promise<boolean> {
  const res = await dbQuery(
    'SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2 LIMIT 1',
    [conversationId, userId],
    client
  );
  return (res.rowCount || 0) > 0;
}

export async function getConversationMemberIdsDb(
  conversationId: string,
  client?: Queryable
): Promise<string[]> {
  const res = await dbQuery<{ user_id: string }>(
    'SELECT user_id FROM conversation_members WHERE conversation_id = $1 ORDER BY joined_at ASC',
    [conversationId],
    client
  );
  return res.rows.map((r) => r.user_id);
}

export async function findDirectConversationBetweenDb(
  userA: string,
  userB: string,
  client?: Queryable
): Promise<string | null> {
  const res = await dbQuery<{ id: string }>(
    `SELECT c.id
     FROM conversations c
     INNER JOIN conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = $1
     INNER JOIN conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = $2
     WHERE c.conv_type = 'direct'
     ORDER BY c.created_at ASC
     LIMIT 1`,
    [userA, userB],
    client
  );
  return res.rows[0]?.id || null;
}

export async function getConversationMetaDb(
  conversationId: string,
  client?: Queryable
): Promise<{
  id: string;
  convType: 'direct' | 'group';
  isRequest: boolean;
  requestStatus: 'pending' | 'accepted' | 'spam' | null;
  memberIds: string[];
} | null> {
  const convRes = await dbQuery<{
    id: string;
    conv_type: 'direct' | 'group';
    is_request: boolean;
    request_status: 'pending' | 'accepted' | 'spam' | null;
  }>('SELECT id, conv_type, is_request, request_status FROM conversations WHERE id = $1 LIMIT 1', [
    conversationId,
  ], client);
  const row = convRes.rows[0];
  if (!row) return null;
  const memberIds = await getConversationMemberIdsDb(conversationId, client);
  return {
    id: row.id,
    convType: row.conv_type,
    isRequest: Boolean(row.is_request),
    requestStatus: row.request_status || null,
    memberIds,
  };
}

export async function isStoryInHighlightDb(
  storyId: string,
  client?: Queryable
): Promise<boolean> {
  const res = await dbQuery(
    'SELECT 1 FROM highlights WHERE $1 = ANY(story_ids) LIMIT 1',
    [storyId],
    client
  );
  return (res.rowCount || 0) > 0;
}

export async function createConversationTx(params: {
  id: string;
  convType: 'direct' | 'group';
  title?: string | null;
  isRequest?: boolean;
  requestStatus?: 'pending' | 'accepted' | 'spam' | null;
  memberIds: string[];
}): Promise<void> {
  const uniqueMembers = Array.from(new Set(params.memberIds.filter(Boolean)));
  await withTransaction(async (client) => {
    await dbQuery(
      `INSERT INTO conversations (id, conv_type, title, is_request, request_status)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [
        params.id,
        params.convType,
        params.title ?? null,
        Boolean(params.isRequest),
        params.requestStatus ?? null,
      ],
      client
    );
    for (const memberId of uniqueMembers) {
      await ensureUserStub(memberId, undefined, client);
      await dbQuery(
        `INSERT INTO conversation_members (conversation_id, user_id)
         VALUES ($1, $2)
         ON CONFLICT (conversation_id, user_id) DO NOTHING`,
        [params.id, memberId],
        client
      );
    }
  });
}

export function mapPgMessageToApi(
  row: PgMessageRow,
  userMap: Map<string, PgUserRow>,
  reactionsByMsg: Map<string, Record<string, string>>,
  viewerId: string,
  viewerSeesReceipts: boolean
) {
  const sender = userMap.get(row.sender_id);
  let status = row.status;
  let seenAt = toMs(row.seen_at);
  if (!viewerSeesReceipts && row.sender_id === viewerId && status === 'read') {
    status = 'delivered';
    seenAt = undefined;
  }
  const reactions = reactionsByMsg.get(row.id);
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    senderName: sender?.name || 'User',
    senderUsername: sender?.username || 'user',
    senderAvatar: sender?.avatar_url || '',
    text: row.text || '',
    mediaType: row.media_type || undefined,
    mediaUrl: row.external_media_url || undefined,
    voiceDuration: row.voice_duration !== null && row.voice_duration !== undefined ? Number(row.voice_duration) : undefined,
    timestamp: toMs(row.created_at) || Date.now(),
    status,
    seenAt,
    replyTo: row.reply_to_json || undefined,
    storyReply: row.story_reply_json || undefined,
    isForwarded: row.is_forwarded || undefined,
    forwardedFrom: row.forwarded_from_json || undefined,
    bubbleStyle: row.bubble_style || 'default',
    isPinned: row.is_pinned || undefined,
    pinnedBy: row.pinned_by || undefined,
    pinnedAt: toMs(row.pinned_at),
    reactions: reactions && Object.keys(reactions).length > 0 ? reactions : undefined,
  };
}

export async function getRawConversationsForViewerDb(
  viewerId: string,
  convIdFilter?: string,
  client?: Queryable
): Promise<any[]> {
  const convRes = await dbQuery<Record<string, any>>(
    convIdFilter
      ? `SELECT c.*, vm.unread_count AS viewer_unread_count, vm.is_pinned AS viewer_is_pinned, vm.is_muted AS viewer_is_muted
         FROM conversations c
         INNER JOIN conversation_members vm ON vm.conversation_id = c.id AND vm.user_id = $1
         WHERE c.id = $2`
      : `SELECT c.*, vm.unread_count AS viewer_unread_count, vm.is_pinned AS viewer_is_pinned, vm.is_muted AS viewer_is_muted
         FROM conversations c
         INNER JOIN conversation_members vm ON vm.conversation_id = c.id AND vm.user_id = $1
         ORDER BY c.updated_at DESC`,
    convIdFilter ? [viewerId, convIdFilter] : [viewerId],
    client
  );
  if (convRes.rows.length === 0) return [];

  const convIds = convRes.rows.map((c) => c.id as string);
  const [membersRes, streaksRes, petsRes, companionsRes, msgsRes] = await Promise.all([
    dbQuery<{ conversation_id: string; user_id: string }>(
      'SELECT conversation_id, user_id FROM conversation_members WHERE conversation_id = ANY($1::text[]) ORDER BY joined_at ASC',
      [convIds],
      client
    ),
    dbQuery<Record<string, any>>(
      'SELECT * FROM chat_streaks WHERE conversation_id = ANY($1::text[])',
      [convIds],
      client
    ),
    dbQuery<Record<string, any>>(
      'SELECT * FROM chat_pets WHERE conversation_id = ANY($1::text[])',
      [convIds],
      client
    ),
    dbQuery<Record<string, any>>(
      'SELECT * FROM conversation_companions WHERE conversation_id = ANY($1::text[])',
      [convIds],
      client
    ),
    dbQuery<PgMessageRow>(
      `SELECT m.* FROM (
         SELECT *, ROW_NUMBER() OVER (PARTITION BY conversation_id ORDER BY created_at DESC, id DESC) AS rn
         FROM messages
         WHERE conversation_id = ANY($1::text[])
           AND NOT ($2 = ANY(deleted_for_users))
       ) m
       WHERE m.rn <= 100
       ORDER BY m.created_at ASC, m.id ASC`,
      [convIds, viewerId],
      client
    ),
  ]);

  const msgIds = msgsRes.rows.map((m) => m.id);
  const reactionsRes =
    msgIds.length > 0
      ? await dbQuery<{ message_id: string; user_id: string; emoji: string }>(
          'SELECT message_id, user_id, emoji FROM message_reactions WHERE message_id = ANY($1::text[])',
          [msgIds],
          client
        )
      : { rows: [] };

  const allUserIds = new Set<string>([viewerId]);
  const membersByConv = new Map<string, string[]>();
  for (const r of membersRes.rows) {
    allUserIds.add(r.user_id);
    const list = membersByConv.get(r.conversation_id) || [];
    list.push(r.user_id);
    membersByConv.set(r.conversation_id, list);
  }
  for (const m of msgsRes.rows) allUserIds.add(m.sender_id);

  const userMap = await getUsersByIds(Array.from(allUserIds), client);

  const reactionsByMsg = new Map<string, Record<string, string>>();
  for (const r of reactionsRes.rows) {
    const entry = reactionsByMsg.get(r.message_id) || {};
    entry[r.user_id] = r.emoji;
    reactionsByMsg.set(r.message_id, entry);
  }

  const streakByConv = new Map(streaksRes.rows.map((r) => [r.conversation_id, r]));
  const petByConv = new Map(petsRes.rows.map((r) => [r.conversation_id, r]));
  const compByConv = new Map(companionsRes.rows.map((r) => [r.conversation_id, r]));
  const msgsByConv = new Map<string, PgMessageRow[]>();
  for (const m of msgsRes.rows) {
    const list = msgsByConv.get(m.conversation_id) || [];
    list.push(m);
    msgsByConv.set(m.conversation_id, list);
  }

  return convRes.rows.map((c) => {
    const memberIds = membersByConv.get(c.id) || [];
    const participants = memberIds
      .filter((id) => id !== viewerId)
      .map((pid) => {
        const u = userMap.get(pid);
        return {
          id: pid,
          name: u?.name || 'Creator',
          username: u?.username || 'creator',
          avatar: u?.avatar_url || '',
          isVerified: Boolean(u?.is_verified),
          lastSeen: 'Active recently',
        };
      });

    const csRow = streakByConv.get(c.id);
    const chatStreak = csRow
      ? {
          currentStreak: Number(csRow.current_streak || 0),
          longestStreak: Number(csRow.longest_streak || 0),
          lastCompletedDate: toDateKey(csRow.last_completed_date),
          lastSentDateByUser:
            csRow.last_sent_by_user && typeof csRow.last_sent_by_user === 'object'
              ? csRow.last_sent_by_user
              : {},
          updatedAt: toMs(csRow.updated_at) || Date.now(),
        }
      : undefined;

    const cpRow = petByConv.get(c.id);
    const petState = cpRow
      ? {
          name: cpRow.name,
          xp: Number(cpRow.xp || 0),
          level: Number(cpRow.level || 1),
          stage: cpRow.stage,
          equippedAccessory: cpRow.equipped_accessory,
          unlockedAccessories: Array.isArray(cpRow.unlocked_accessories)
            ? cpRow.unlocked_accessories
            : ['none'],
          totalMessagesCount: Number(cpRow.total_messages_count || 0),
          totalMediaSharedCount: Number(cpRow.total_media_shared_count || 0),
          totalMutualDays: Number(cpRow.total_mutual_days || 0),
          dailyXpByDate:
            cpRow.daily_xp_by_date && typeof cpRow.daily_xp_by_date === 'object'
              ? cpRow.daily_xp_by_date
              : {},
          lastPettedBy: cpRow.last_petted_by || undefined,
          lastPettedAt: toMs(cpRow.last_petted_at),
          moodOverrideUntil: toMs(cpRow.mood_override_until),
          lastInteractionAt: toMs(cpRow.last_interaction_at),
          updatedAt: toMs(cpRow.updated_at) || Date.now(),
        }
      : undefined;

    const ccRow = compByConv.get(c.id);
    const companionPet = ccRow
      ? {
          name: ccRow.name,
          species: ccRow.species,
          xp: Number(ccRow.xp || 0),
          level: Number(ccRow.level || 1),
          stage: ccRow.stage,
          happiness: Number(ccRow.happiness ?? 78),
          energy: Number(ccRow.energy ?? 85),
          equippedAccessory: ccRow.equipped_accessory,
          unlockedAccessories: Array.isArray(ccRow.unlocked_accessories)
            ? ccRow.unlocked_accessories
            : ['none'],
          thoughtTopic: ccRow.thought_topic,
          totalInteractionsCount: Number(ccRow.total_interactions_count || 0),
          totalPatsCount: Number(ccRow.total_pats_count || 0),
          totalFeedsCount: Number(ccRow.total_feeds_count || 0),
          totalPlaysCount: Number(ccRow.total_plays_count || 0),
          dailyCareByDate:
            ccRow.daily_care_by_date && typeof ccRow.daily_care_by_date === 'object'
              ? ccRow.daily_care_by_date
              : {},
          recentActivities: Array.isArray(ccRow.recent_activities) ? ccRow.recent_activities : [],
          lastCareByUserId: ccRow.last_care_by_user_id || undefined,
          lastInteractionAt: toMs(ccRow.last_interaction_at),
          lastFedAt: toMs(ccRow.last_fed_at),
          lastPlayedAt: toMs(ccRow.last_played_at),
          moodOverride: ccRow.mood_override || undefined,
          moodOverrideUntil: toMs(ccRow.mood_override_until),
          updatedAt: toMs(ccRow.updated_at) || Date.now(),
        }
      : undefined;

    const rawMsgs = (msgsByConv.get(c.id) || []).map((row) =>
      mapPgMessageToApi(row, userMap, reactionsByMsg, viewerId, true)
    );

    return {
      id: c.id,
      type: c.conv_type,
      title: c.title || undefined,
      memberIds,
      participants,
      unreadCount: Number(c.viewer_unread_count || 0),
      isPinned: Boolean(c.viewer_is_pinned),
      isMuted: Boolean(c.viewer_is_muted),
      isRequest: Boolean(c.is_request),
      requestStatus: c.request_status || undefined,
      messages: rawMsgs,
      lastMessage: rawMsgs[rawMsgs.length - 1],
      chatStreak,
      petState,
      companionPet,
    };
  });
}

export async function insertMessageIdempotent(
  msg: {
    id: string;
    conversationId: string;
    senderId: string;
    clientTempId?: string | null;
    text: string;
    mediaType?: string | null;
    externalMediaUrl?: string | null;
    voiceDuration?: number | null;
    status?: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
    replyTo?: Record<string, unknown> | null;
    storyReply?: Record<string, unknown> | null;
    isForwarded?: boolean;
    forwardedFrom?: Record<string, unknown> | null;
    bubbleStyle?: string;
    timestampMs?: number;
  },
  client?: Queryable
): Promise<{ row: PgMessageRow; deduplicated: boolean }> {
  const cleanTempId = msg.clientTempId?.trim() || null;

  if (cleanTempId) {
    const existing = await dbQuery<PgMessageRow>(
      `SELECT * FROM messages
       WHERE conversation_id = $1 AND sender_id = $2 AND client_temp_id = $3
       LIMIT 1`,
      [msg.conversationId, msg.senderId, cleanTempId],
      client
    );
    if (existing.rows[0]) {
      return { row: existing.rows[0], deduplicated: true };
    }
  }

  const inserted = await dbQuery<PgMessageRow>(
    `INSERT INTO messages (
       id, conversation_id, sender_id, client_temp_id, text, media_type, external_media_url,
       voice_duration, status, reply_to_json, story_reply_json, is_forwarded, forwarded_from_json,
       bubble_style, created_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13::jsonb,$14,
       TO_TIMESTAMP($15::double precision / 1000.0)
     )
     ON CONFLICT (id) DO NOTHING
     RETURNING *`,
    [
      msg.id,
      msg.conversationId,
      msg.senderId,
      cleanTempId,
      msg.text,
      msg.mediaType ?? null,
      msg.externalMediaUrl ?? null,
      msg.voiceDuration ?? null,
      msg.status || 'sent',
      msg.replyTo ? JSON.stringify(msg.replyTo) : null,
      msg.storyReply ? JSON.stringify(msg.storyReply) : null,
      Boolean(msg.isForwarded),
      msg.forwardedFrom ? JSON.stringify(msg.forwardedFrom) : null,
      msg.bubbleStyle || 'default',
      msg.timestampMs ?? Date.now(),
    ],
    client
  );

  if (inserted.rows[0]) {
    return { row: inserted.rows[0], deduplicated: false };
  }

  const fallback = await dbQuery<PgMessageRow>(
    'SELECT * FROM messages WHERE id = $1 LIMIT 1',
    [msg.id],
    client
  );
  return { row: fallback.rows[0], deduplicated: true };
}

export async function persistConversationSendTx(params: {
  msg: Parameters<typeof insertMessageIdempotent>[0];
  chatStreak?: Parameters<typeof upsertChatStreak>[1];
  petState?: Parameters<typeof upsertChatPet>[1];
}): Promise<{ row: PgMessageRow; deduplicated: boolean }> {
  return withTransaction(async (client) => {
    const res = await insertMessageIdempotent(params.msg, client);
    if (!res.deduplicated) {
      await dbQuery('UPDATE conversations SET updated_at = NOW() WHERE id = $1', [
        params.msg.conversationId,
      ], client);
      await dbQuery(
        `UPDATE conversation_members
         SET unread_count = unread_count + 1
         WHERE conversation_id = $1 AND user_id <> $2`,
        [params.msg.conversationId, params.msg.senderId],
        client
      );
      if (params.chatStreak) {
        await upsertChatStreak(params.msg.conversationId, params.chatStreak, client);
      }
      if (params.petState) {
        await upsertChatPet(params.msg.conversationId, params.petState, client);
      }
    }
    return res;
  });
}

export async function markConversationReadDb(
  conversationId: string,
  readerId: string,
  allowSeenReceipt: boolean,
  seenAtMs: number
): Promise<void> {
  await withTransaction(async (client) => {
    await dbQuery(
      `UPDATE conversation_members
       SET unread_count = 0, last_read_at = TO_TIMESTAMP($3::double precision / 1000.0)
       WHERE conversation_id = $1 AND user_id = $2`,
      [conversationId, readerId, seenAtMs],
      client
    );
    if (allowSeenReceipt) {
      await dbQuery(
        `UPDATE messages
         SET status = 'read', seen_at = TO_TIMESTAMP($3::double precision / 1000.0)
         WHERE conversation_id = $1 AND sender_id <> $2 AND status <> 'read'`,
        [conversationId, readerId, seenAtMs],
        client
      );
    } else {
      await dbQuery(
        `UPDATE messages
         SET status = 'delivered', seen_at = NULL
         WHERE conversation_id = $1 AND sender_id <> $2 AND status = 'sent'`,
        [conversationId, readerId],
        client
      );
    }
  });
}

export async function getMessageInConversationDb(
  conversationId: string,
  messageId: string,
  client?: Queryable
): Promise<PgMessageRow | null> {
  const res = await dbQuery<PgMessageRow>(
    'SELECT * FROM messages WHERE id = $1 AND conversation_id = $2 LIMIT 1',
    [messageId, conversationId],
    client
  );
  return res.rows[0] || null;
}

export async function toggleMessageReaction(
  messageId: string,
  userId: string,
  emoji: string,
  client?: Queryable
): Promise<Record<string, string>> {
  const cleanEmoji = emoji.trim();
  const existing = await dbQuery<{ emoji: string }>(
    'SELECT emoji FROM message_reactions WHERE message_id = $1 AND user_id = $2 LIMIT 1',
    [messageId, userId],
    client
  );
  if (!cleanEmoji || existing.rows[0]?.emoji === cleanEmoji) {
    await dbQuery(
      'DELETE FROM message_reactions WHERE message_id = $1 AND user_id = $2',
      [messageId, userId],
      client
    );
  } else {
    await dbQuery(
      `INSERT INTO message_reactions (message_id, user_id, emoji)
       VALUES ($1, $2, $3)
       ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji, created_at = NOW()`,
      [messageId, userId, cleanEmoji],
      client
    );
  }
  const res = await dbQuery<{ user_id: string; emoji: string }>(
    'SELECT user_id, emoji FROM message_reactions WHERE message_id = $1',
    [messageId],
    client
  );
  const out: Record<string, string> = {};
  for (const row of res.rows) out[row.user_id] = row.emoji;
  return out;
}

export async function pinMessageDb(
  conversationId: string,
  messageId: string,
  userId: string,
  pinned: boolean,
  pinnedAtMs: number
): Promise<void> {
  await dbQuery(
    `UPDATE messages
     SET is_pinned = $3,
         pinned_by = CASE WHEN $3 THEN $4 ELSE NULL END,
         pinned_at = CASE WHEN $3 THEN TO_TIMESTAMP($5::double precision / 1000.0) ELSE NULL END
     WHERE id = $1 AND conversation_id = $2`,
    [messageId, conversationId, pinned, userId, pinnedAtMs]
  );
}

export async function deleteMessageDb(
  conversationId: string,
  messageId: string,
  userId: string,
  mode: 'delete_for_everyone' | 'delete_for_me'
): Promise<{ lastMessage: Record<string, any> | null }> {
  return withTransaction(async (client) => {
    if (mode === 'delete_for_everyone') {
      await dbQuery('DELETE FROM messages WHERE id = $1 AND conversation_id = $2', [
        messageId,
        conversationId,
      ], client);
    } else {
      await dbQuery(
        `UPDATE messages
         SET deleted_for_users = CASE
           WHEN NOT ($3 = ANY(deleted_for_users)) THEN array_append(deleted_for_users, $3)
           ELSE deleted_for_users
         END
         WHERE id = $1 AND conversation_id = $2`,
        [messageId, conversationId, userId],
        client
      );
    }
    const latestRes = await dbQuery<PgMessageRow>(
      `SELECT * FROM messages
       WHERE conversation_id = $1 AND NOT ($2 = ANY(deleted_for_users))
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [conversationId, userId],
      client
    );
    const lastRow = latestRes.rows[0];
    if (!lastRow) return { lastMessage: null };
    const users = await getUsersByIds([lastRow.sender_id], client);
    return {
      lastMessage: mapPgMessageToApi(lastRow, users, new Map(), userId, true),
    };
  });
}

export async function updateConversationRequestStatusDb(
  conversationId: string,
  isRequest: boolean,
  requestStatus: 'pending' | 'accepted' | 'spam' | null
): Promise<void> {
  await dbQuery(
    'UPDATE conversations SET is_request = $2, request_status = $3, updated_at = NOW() WHERE id = $1',
    [conversationId, isRequest, requestStatus]
  );
}

export async function deleteConversationDb(conversationId: string): Promise<void> {
  await dbQuery('DELETE FROM conversations WHERE id = $1', [conversationId]);
}

export async function deleteRequestsScopeDb(
  userId: string,
  scope: 'requests' | 'spam',
  conversationIds?: string[]
): Promise<{ deletedIds: string[]; affectedMembers: string[] }> {
  return withTransaction(async (client) => {
    const res = await dbQuery<{ id: string; is_request: boolean; request_status: string | null }>(
      `SELECT c.id, c.is_request, c.request_status
       FROM conversations c
       INNER JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = $1
       WHERE c.is_request = TRUE OR c.request_status = 'spam'`,
      [userId],
      client
    );

    const idFilterSet =
      Array.isArray(conversationIds) && conversationIds.length > 0
        ? new Set(conversationIds.map(String))
        : null;

    const deletedIds: string[] = [];
    for (const c of res.rows) {
      const isPendingRequest = Boolean(
        c.is_request && c.request_status !== 'accepted' && c.request_status !== 'spam'
      );
      const isSpamRequest = c.request_status === 'spam';
      const shouldDelete = idFilterSet
        ? idFilterSet.has(c.id) && (isPendingRequest || isSpamRequest)
        : scope === 'spam'
        ? isSpamRequest
        : isPendingRequest;
      if (shouldDelete) deletedIds.push(c.id);
    }

    const affectedSet = new Set<string>([userId]);
    if (deletedIds.length > 0) {
      const mRes = await dbQuery<{ user_id: string }>(
        'SELECT DISTINCT user_id FROM conversation_members WHERE conversation_id = ANY($1::text[])',
        [deletedIds],
        client
      );
      for (const r of mRes.rows) affectedSet.add(r.user_id);
      await dbQuery('DELETE FROM conversations WHERE id = ANY($1::text[])', [deletedIds], client);
    }
    return { deletedIds, affectedMembers: Array.from(affectedSet) };
  });
}

// ── Friendship Streak Cat & Shared Companion Pet ──────────────────────────────

export async function upsertChatStreak(
  conversationId: string,
  streak: {
    currentStreak: number;
    longestStreak: number;
    lastCompletedDate?: string | null;
    lastSentDateByUser?: Record<string, string>;
    updatedAt?: number;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO chat_streaks (conversation_id, current_streak, longest_streak, last_completed_date, last_sent_by_user, updated_at)
     VALUES ($1, $2, $3, $4::date, $5::jsonb, TO_TIMESTAMP($6::double precision / 1000.0))
     ON CONFLICT (conversation_id) DO UPDATE SET
       current_streak = EXCLUDED.current_streak,
       longest_streak = GREATEST(chat_streaks.longest_streak, EXCLUDED.longest_streak),
       last_completed_date = COALESCE(EXCLUDED.last_completed_date, chat_streaks.last_completed_date),
       last_sent_by_user = EXCLUDED.last_sent_by_user,
       updated_at = EXCLUDED.updated_at`,
    [
      conversationId,
      streak.currentStreak,
      streak.longestStreak,
      streak.lastCompletedDate || null,
      JSON.stringify(streak.lastSentDateByUser || {}),
      streak.updatedAt ?? Date.now(),
    ],
    client
  );
}

export async function upsertChatPet(
  conversationId: string,
  pet: {
    name: string;
    xp: number;
    level: number;
    stage: string;
    equippedAccessory: string;
    unlockedAccessories: string[];
    totalMessagesCount: number;
    totalMediaSharedCount: number;
    totalMutualDays: number;
    dailyXpByDate: Record<string, unknown>;
    lastPettedBy?: string | null;
    lastPettedAt?: number | null;
    moodOverrideUntil?: number | null;
    lastInteractionAt?: number | null;
    updatedAt?: number;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO chat_pets (
       conversation_id, name, xp, level, stage, equipped_accessory, unlocked_accessories,
       total_messages_count, total_media_shared_count, total_mutual_days, daily_xp_by_date,
       last_petted_by, last_petted_at, mood_override_until, last_interaction_at, updated_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7::text[],$8,$9,$10,$11::jsonb,$12,
       CASE WHEN $13::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($13::double precision / 1000.0) END,
       CASE WHEN $14::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($14::double precision / 1000.0) END,
       CASE WHEN $15::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($15::double precision / 1000.0) END,
       TO_TIMESTAMP($16::double precision / 1000.0)
     )
     ON CONFLICT (conversation_id) DO UPDATE SET
       name = EXCLUDED.name,
       xp = GREATEST(chat_pets.xp, EXCLUDED.xp),
       level = GREATEST(chat_pets.level, EXCLUDED.level),
       stage = EXCLUDED.stage,
       equipped_accessory = EXCLUDED.equipped_accessory,
       unlocked_accessories = EXCLUDED.unlocked_accessories,
       total_messages_count = EXCLUDED.total_messages_count,
       total_media_shared_count = EXCLUDED.total_media_shared_count,
       total_mutual_days = EXCLUDED.total_mutual_days,
       daily_xp_by_date = EXCLUDED.daily_xp_by_date,
       last_petted_by = EXCLUDED.last_petted_by,
       last_petted_at = EXCLUDED.last_petted_at,
       mood_override_until = EXCLUDED.mood_override_until,
       last_interaction_at = EXCLUDED.last_interaction_at,
       updated_at = EXCLUDED.updated_at`,
    [
      conversationId,
      pet.name,
      pet.xp,
      pet.level,
      pet.stage,
      pet.equippedAccessory,
      pet.unlockedAccessories.length > 0 ? pet.unlockedAccessories : ['none'],
      pet.totalMessagesCount,
      pet.totalMediaSharedCount,
      pet.totalMutualDays,
      JSON.stringify(pet.dailyXpByDate || {}),
      pet.lastPettedBy ?? null,
      pet.lastPettedAt ?? null,
      pet.moodOverrideUntil ?? null,
      pet.lastInteractionAt ?? null,
      pet.updatedAt ?? Date.now(),
    ],
    client
  );
}

export async function upsertConversationCompanion(
  conversationId: string,
  pet: {
    name: string;
    species: string;
    xp: number;
    level: number;
    stage: string;
    happiness: number;
    energy: number;
    equippedAccessory: string;
    unlockedAccessories: string[];
    thoughtTopic: string;
    totalInteractionsCount: number;
    totalPatsCount: number;
    totalFeedsCount: number;
    totalPlaysCount: number;
    dailyCareByDate: Record<string, unknown>;
    recentActivities: unknown[];
    lastCareByUserId?: string | null;
    lastInteractionAt?: number | null;
    lastFedAt?: number | null;
    lastPlayedAt?: number | null;
    moodOverride?: string | null;
    moodOverrideUntil?: number | null;
    updatedAt?: number;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO conversation_companions (
       conversation_id, name, species, xp, level, stage, happiness, energy,
       equipped_accessory, unlocked_accessories, thought_topic,
       total_interactions_count, total_pats_count, total_feeds_count, total_plays_count,
       daily_care_by_date, recent_activities, last_care_by_user_id,
       last_interaction_at, last_fed_at, last_played_at, mood_override, mood_override_until, updated_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10::text[],$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb,$18,
       CASE WHEN $19::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($19::double precision / 1000.0) END,
       CASE WHEN $20::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($20::double precision / 1000.0) END,
       CASE WHEN $21::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($21::double precision / 1000.0) END,
       $22,
       CASE WHEN $23::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($23::double precision / 1000.0) END,
       TO_TIMESTAMP($24::double precision / 1000.0)
     )
     ON CONFLICT (conversation_id) DO UPDATE SET
       name = EXCLUDED.name,
       species = EXCLUDED.species,
       xp = GREATEST(conversation_companions.xp, EXCLUDED.xp),
       level = GREATEST(conversation_companions.level, EXCLUDED.level),
       stage = EXCLUDED.stage,
       happiness = EXCLUDED.happiness,
       energy = EXCLUDED.energy,
       equipped_accessory = EXCLUDED.equipped_accessory,
       unlocked_accessories = EXCLUDED.unlocked_accessories,
       thought_topic = EXCLUDED.thought_topic,
       total_interactions_count = EXCLUDED.total_interactions_count,
       total_pats_count = EXCLUDED.total_pats_count,
       total_feeds_count = EXCLUDED.total_feeds_count,
       total_plays_count = EXCLUDED.total_plays_count,
       daily_care_by_date = EXCLUDED.daily_care_by_date,
       recent_activities = EXCLUDED.recent_activities,
       last_care_by_user_id = EXCLUDED.last_care_by_user_id,
       last_interaction_at = EXCLUDED.last_interaction_at,
       last_fed_at = EXCLUDED.last_fed_at,
       last_played_at = EXCLUDED.last_played_at,
       mood_override = EXCLUDED.mood_override,
       mood_override_until = EXCLUDED.mood_override_until,
       updated_at = EXCLUDED.updated_at`,
    [
      conversationId,
      pet.name,
      pet.species,
      pet.xp,
      pet.level,
      pet.stage,
      pet.happiness,
      pet.energy,
      pet.equippedAccessory,
      pet.unlockedAccessories.length > 0 ? pet.unlockedAccessories : ['none'],
      pet.thoughtTopic,
      pet.totalInteractionsCount,
      pet.totalPatsCount,
      pet.totalFeedsCount,
      pet.totalPlaysCount,
      JSON.stringify(pet.dailyCareByDate || {}),
      JSON.stringify(pet.recentActivities || []),
      pet.lastCareByUserId ?? null,
      pet.lastInteractionAt ?? null,
      pet.lastFedAt ?? null,
      pet.lastPlayedAt ?? null,
      pet.moodOverride ?? null,
      pet.moodOverrideUntil ?? null,
      pet.updatedAt ?? Date.now(),
    ],
    client
  );
}

// ── Stories & Highlights ──────────────────────────────────────────────────────

function hydrateStoryRow(
  row: Record<string, any>,
  author: PgUserRow | undefined,
  viewRows: Array<Record<string, any>>,
  likeUserIds: string[],
  userMap: Map<string, PgUserRow>
) {
  const rawStickers = row.stickers_json;
  const meta =
    rawStickers && !Array.isArray(rawStickers) && typeof rawStickers === 'object'
      ? rawStickers.meta || {}
      : {};
  const stickers = Array.isArray(rawStickers)
    ? rawStickers
    : Array.isArray(rawStickers?.items)
    ? rawStickers.items
    : [];

  const viewers = viewRows
    .filter((v) => v.viewer_id !== row.author_id)
    .map((v) => {
      const u = userMap.get(v.viewer_id);
      return {
        userId: v.viewer_id,
        name: u?.name || 'Creator',
        username: u?.username || 'creator',
        avatar: u?.avatar_url || '',
        viewedAt: toMs(v.viewed_at) || Date.now(),
        ...(v.reacted_emoji ? { reactedEmoji: v.reacted_emoji } : {}),
        ...(v.liked ? { liked: true } : {}),
      };
    });

  const reactions = viewRows
    .filter((v) => Boolean(v.reacted_emoji))
    .map((v) => ({ userId: v.viewer_id, emoji: String(v.reacted_emoji) }));

  const authorViewed = viewRows.some((v) => v.viewer_id === row.author_id);

  return {
    id: row.id,
    authorId: row.author_id,
    authorName: author?.name || 'Creator',
    authorUsername: author?.username || 'creator',
    authorAvatar: author?.avatar_url || '',
    authorVerified: Boolean(author?.is_verified),
    mediaUrl: row.external_media_url || '',
    thumbnailUrl: meta.thumbnailUrl || row.external_media_url || '',
    mediaType: row.media_type,
    backgroundGradient: meta.backgroundGradient || undefined,
    cropTransform: meta.cropTransform || undefined,
    drawingDataUrl: meta.drawingDataUrl || undefined,
    textOverlays: Array.isArray(meta.textOverlays) ? meta.textOverlays : [],
    stickers,
    caption: row.caption || undefined,
    musicTitle: row.music_title || undefined,
    musicArtist: row.music_artist || undefined,
    location: row.location || undefined,
    poll: row.poll_json || undefined,
    audience: row.audience || 'everyone',
    hiddenFromIds: Array.isArray(row.hidden_from_ids) ? row.hidden_from_ids : [],
    replyPermission: row.reply_permission || 'everyone',
    isArchived: row.is_archived !== false,
    mediaHash: meta.mediaHash || undefined,
    createdAt: toMs(row.created_at) || Date.now(),
    expiresAt: toMs(row.expires_at) || Date.now(),
    canEditUntil: meta.canEditUntil || undefined,
    isSeen: authorViewed,
    viewsCount: viewers.length,
    likesCount: likeUserIds.length,
    likedByIds: likeUserIds,
    viewers,
    reactions,
  };
}

async function hydrateStoriesList(
  rows: Array<Record<string, any>>,
  client?: Queryable
): Promise<any[]> {
  if (rows.length === 0) return [];
  const storyIds = rows.map((r) => r.id as string);
  const [viewsRes, likesRes] = await Promise.all([
    dbQuery<Record<string, any>>(
      'SELECT * FROM story_views WHERE story_id = ANY($1::text[]) ORDER BY viewed_at DESC',
      [storyIds],
      client
    ),
    dbQuery<{ target_id: string; user_id: string }>(
      "SELECT target_id, user_id FROM content_likes WHERE target_type = 'story' AND target_id = ANY($1::text[])",
      [storyIds],
      client
    ),
  ]);

  const userIds = new Set<string>();
  for (const r of rows) userIds.add(r.author_id);
  for (const v of viewsRes.rows) userIds.add(v.viewer_id);
  const userMap = await getUsersByIds(Array.from(userIds), client);

  const viewsByStory = new Map<string, Array<Record<string, any>>>();
  for (const v of viewsRes.rows) {
    const list = viewsByStory.get(v.story_id) || [];
    list.push(v);
    viewsByStory.set(v.story_id, list);
  }
  const likesByStory = new Map<string, string[]>();
  for (const l of likesRes.rows) {
    const list = likesByStory.get(l.target_id) || [];
    list.push(l.user_id);
    likesByStory.set(l.target_id, list);
  }

  return rows.map((r) =>
    hydrateStoryRow(
      r,
      userMap.get(r.author_id),
      viewsByStory.get(r.id) || [],
      likesByStory.get(r.id) || [],
      userMap
    )
  );
}

export async function getAllStoriesHydratedDb(client?: Queryable): Promise<any[]> {
  const res = await dbQuery<Record<string, any>>(
    'SELECT * FROM stories ORDER BY created_at DESC LIMIT 500',
    [],
    client
  );
  return hydrateStoriesList(res.rows, client);
}

export async function getStoryHydratedByIdDb(
  storyId: string,
  client?: Queryable
): Promise<any | null> {
  const res = await dbQuery<Record<string, any>>(
    'SELECT * FROM stories WHERE id = $1 LIMIT 1',
    [storyId],
    client
  );
  if (res.rows.length === 0) return null;
  const list = await hydrateStoriesList(res.rows, client);
  return list[0] || null;
}

export async function getArchivedStoriesForAuthorDb(
  authorId: string,
  client?: Queryable
): Promise<any[]> {
  const res = await dbQuery<Record<string, any>>(
    'SELECT * FROM stories WHERE author_id = $1 AND is_archived = TRUE ORDER BY created_at DESC LIMIT 250',
    [authorId],
    client
  );
  return hydrateStoriesList(res.rows, client);
}

export async function findRecentDuplicateStoryDb(
  authorId: string,
  mediaHash: string,
  windowMs = 30_000
): Promise<any | null> {
  const cutoffMs = Date.now() - windowMs;
  const res = await dbQuery<Record<string, any>>(
    `SELECT * FROM stories
     WHERE author_id = $1
       AND created_at >= TO_TIMESTAMP($2::double precision / 1000.0)
       AND stickers_json->'meta'->>'mediaHash' = $3
     ORDER BY created_at DESC
     LIMIT 1`,
    [authorId, cutoffMs, mediaHash]
  );
  if (res.rows.length === 0) return null;
  const list = await hydrateStoriesList(res.rows);
  return list[0] || null;
}

export async function createStoryDb(story: {
  id: string;
  authorId: string;
  mediaType: 'photo' | 'video' | 'text';
  mediaUrl: string;
  thumbnailUrl?: string;
  caption?: string;
  musicTitle?: string;
  musicArtist?: string;
  location?: string;
  audience: string;
  hiddenFromIds: string[];
  replyPermission: string;
  isArchived: boolean;
  poll?: Record<string, unknown>;
  stickers: unknown[];
  backgroundGradient?: unknown;
  cropTransform?: unknown;
  drawingDataUrl?: string;
  textOverlays?: unknown[];
  mediaHash?: string;
  canEditUntil?: number;
  createdAt: number;
  expiresAt: number;
}): Promise<any> {
  await ensureUserStub(story.authorId);
  const stickersPayload = {
    items: story.stickers || [],
    meta: {
      thumbnailUrl: story.thumbnailUrl,
      backgroundGradient: story.backgroundGradient,
      cropTransform: story.cropTransform,
      drawingDataUrl: story.drawingDataUrl,
      textOverlays: story.textOverlays || [],
      mediaHash: story.mediaHash,
      canEditUntil: story.canEditUntil,
    },
  };
  await dbQuery(
    `INSERT INTO stories (
       id, author_id, media_type, external_media_url, caption, music_title, music_artist,
       location, audience, hidden_from_ids, reply_permission, is_archived,
       poll_json, stickers_json, created_at, expires_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10::text[],$11,$12,$13::jsonb,$14::jsonb,
       TO_TIMESTAMP($15::double precision / 1000.0),
       TO_TIMESTAMP($16::double precision / 1000.0)
     )`,
    [
      story.id,
      story.authorId,
      story.mediaType,
      story.mediaUrl,
      story.caption || '',
      story.musicTitle ?? null,
      story.musicArtist ?? null,
      story.location ?? null,
      story.audience || 'everyone',
      story.hiddenFromIds || [],
      story.replyPermission || 'everyone',
      story.isArchived !== false,
      story.poll ? JSON.stringify(story.poll) : null,
      JSON.stringify(stickersPayload),
      story.createdAt,
      story.expiresAt,
    ]
  );
  return getStoryHydratedByIdDb(story.id);
}

export async function updateStoryMetadataDb(
  storyId: string,
  updates: {
    caption?: string;
    location?: string | null;
    audience?: string;
    hiddenFromIds?: string[];
    replyPermission?: string;
  }
): Promise<any | null> {
  await dbQuery(
    `UPDATE stories SET
       caption = COALESCE($2, caption),
       location = CASE WHEN $3::boolean THEN $4 ELSE location END,
       audience = COALESCE($5, audience),
       hidden_from_ids = COALESCE($6::text[], hidden_from_ids),
       reply_permission = COALESCE($7, reply_permission)
     WHERE id = $1`,
    [
      storyId,
      updates.caption !== undefined ? updates.caption : null,
      updates.location !== undefined,
      updates.location ?? null,
      updates.audience ?? null,
      updates.hiddenFromIds ?? null,
      updates.replyPermission ?? null,
    ]
  );
  return getStoryHydratedByIdDb(storyId);
}

export async function deleteStoryDb(storyId: string): Promise<void> {
  await withTransaction(async (client) => {
    await dbQuery('UPDATE highlights SET story_ids = array_remove(story_ids, $1)', [storyId], client);
    await dbQuery('DELETE FROM stories WHERE id = $1', [storyId], client);
  });
}

export async function recordStoryViewDb(storyId: string, viewerId: string): Promise<any | null> {
  await ensureUserStub(viewerId);
  await dbQuery(
    `INSERT INTO story_views (story_id, viewer_id, viewed_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (story_id, viewer_id) DO NOTHING`,
    [storyId, viewerId]
  );
  return getStoryHydratedByIdDb(storyId);
}

export async function toggleStoryLikeDb(
  storyId: string,
  userId: string
): Promise<{ likesCount: number; liked: boolean; likedByIds: string[] }> {
  return withTransaction(async (client) => {
    await ensureUserStub(userId, undefined, client);
    const existing = await dbQuery(
      "SELECT 1 FROM content_likes WHERE user_id = $1 AND target_type = 'story' AND target_id = $2 LIMIT 1",
      [userId, storyId],
      client
    );
    const liked = (existing.rowCount || 0) === 0;
    if (liked) {
      await dbQuery(
        "INSERT INTO content_likes (user_id, target_type, target_id) VALUES ($1, 'story', $2) ON CONFLICT DO NOTHING",
        [userId, storyId],
        client
      );
    } else {
      await dbQuery(
        "DELETE FROM content_likes WHERE user_id = $1 AND target_type = 'story' AND target_id = $2",
        [userId, storyId],
        client
      );
    }
    await dbQuery(
      `INSERT INTO story_views (story_id, viewer_id, liked, viewed_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (story_id, viewer_id) DO UPDATE SET liked = EXCLUDED.liked`,
      [storyId, userId, liked],
      client
    );
    const allRes = await dbQuery<{ user_id: string }>(
      "SELECT user_id FROM content_likes WHERE target_type = 'story' AND target_id = $1",
      [storyId],
      client
    );
    const likedByIds = allRes.rows.map((r) => r.user_id);
    return { likesCount: likedByIds.length, liked, likedByIds };
  });
}

export async function reactToStoryDb(
  storyId: string,
  userId: string,
  emoji: string
): Promise<Array<{ userId: string; emoji: string }>> {
  return withTransaction(async (client) => {
    await ensureUserStub(userId, undefined, client);
    await dbQuery(
      `INSERT INTO story_views (story_id, viewer_id, reacted_emoji, viewed_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (story_id, viewer_id) DO UPDATE SET reacted_emoji = EXCLUDED.reacted_emoji`,
      [storyId, userId, emoji],
      client
    );
    const res = await dbQuery<{ viewer_id: string; reacted_emoji: string }>(
      'SELECT viewer_id, reacted_emoji FROM story_views WHERE story_id = $1 AND reacted_emoji IS NOT NULL',
      [storyId],
      client
    );
    return res.rows.map((r) => ({ userId: r.viewer_id, emoji: r.reacted_emoji }));
  });
}

export async function voteStoryPollDb(
  storyId: string,
  userId: string,
  option: 'A' | 'B'
): Promise<Record<string, any> | null> {
  return withTransaction(async (client) => {
    const res = await dbQuery<{ poll_json: Record<string, any> | null }>(
      'SELECT poll_json FROM stories WHERE id = $1 FOR UPDATE',
      [storyId],
      client
    );
    const poll = res.rows[0]?.poll_json;
    if (!poll) return null;
    const voterVotes = { ...(poll.voterVotes || {}) };
    const prevVote = voterVotes[userId];
    let votesA = Number(poll.votesA || 0);
    let votesB = Number(poll.votesB || 0);
    if (prevVote !== option) {
      if (prevVote === 'A') votesA = Math.max(0, votesA - 1);
      if (prevVote === 'B') votesB = Math.max(0, votesB - 1);
      if (option === 'A') votesA += 1;
      if (option === 'B') votesB += 1;
      voterVotes[userId] = option;
    }
    const nextPoll = { ...poll, votesA, votesB, voterVotes };
    await dbQuery('UPDATE stories SET poll_json = $2::jsonb WHERE id = $1', [
      storyId,
      JSON.stringify(nextPoll),
    ], client);
    return nextPoll;
  });
}

export async function addStoryQuestionResponseDb(
  storyId: string,
  stickerId: string,
  responseEntry: Record<string, any>
): Promise<{ found: boolean; responses: any[] }> {
  return withTransaction(async (client) => {
    const res = await dbQuery<{ stickers_json: any }>(
      'SELECT stickers_json FROM stories WHERE id = $1 FOR UPDATE',
      [storyId],
      client
    );
    if (res.rows.length === 0) return { found: false, responses: [] };
    const raw = res.rows[0].stickers_json;
    const isArr = Array.isArray(raw);
    const items: any[] = isArr ? [...raw] : Array.isArray(raw?.items) ? [...raw.items] : [];
    const target = items.find((st) => st?.id === stickerId && st?.type === 'question');
    if (!target) return { found: false, responses: [] };
    target.responses = [responseEntry, ...(Array.isArray(target.responses) ? target.responses : [])];
    const nextJson = isArr ? items : { ...(raw || {}), items };
    await dbQuery('UPDATE stories SET stickers_json = $2::jsonb WHERE id = $1', [
      storyId,
      JSON.stringify(nextJson),
    ], client);
    return { found: true, responses: target.responses };
  });
}

export async function interactStoryStickerDb(
  storyId: string,
  stickerId: string,
  userId: string,
  opts: { sliderValue?: number; toggleReminder?: boolean }
): Promise<{ found: boolean; sliderValues?: Record<string, number>; reminderUserIds?: string[] }> {
  return withTransaction(async (client) => {
    const res = await dbQuery<{ stickers_json: any }>(
      'SELECT stickers_json FROM stories WHERE id = $1 FOR UPDATE',
      [storyId],
      client
    );
    if (res.rows.length === 0) return { found: false };
    const raw = res.rows[0].stickers_json;
    const isArr = Array.isArray(raw);
    const items: any[] = isArr ? [...raw] : Array.isArray(raw?.items) ? [...raw.items] : [];
    const target = items.find((st) => st?.id === stickerId);
    if (!target) return { found: false };

    if (target.type === 'slider' && typeof opts.sliderValue === 'number' && Number.isFinite(opts.sliderValue)) {
      target.sliderValues = { ...(target.sliderValues || {}), [userId]: Math.max(0, Math.min(100, Math.round(opts.sliderValue))) };
      const nextJson = isArr ? items : { ...(raw || {}), items };
      await dbQuery('UPDATE stories SET stickers_json = $2::jsonb WHERE id = $1', [
        storyId,
        JSON.stringify(nextJson),
      ], client);
      return { found: true, sliderValues: target.sliderValues };
    }

    if (target.type === 'countdown' && opts.toggleReminder) {
      const prev: string[] = Array.isArray(target.reminderUserIds) ? target.reminderUserIds : [];
      target.reminderUserIds = prev.includes(userId)
        ? prev.filter((x) => x !== userId)
        : [...prev, userId];
      const nextJson = isArr ? items : { ...(raw || {}), items };
      await dbQuery('UPDATE stories SET stickers_json = $2::jsonb WHERE id = $1', [
        storyId,
        JSON.stringify(nextJson),
      ], client);
      return { found: true, reminderUserIds: target.reminderUserIds };
    }

    return { found: false };
  });
}

export async function getHighlightsDb(client?: Queryable): Promise<any[]> {
  const res = await dbQuery<Record<string, any>>(
    'SELECT * FROM highlights ORDER BY created_at DESC LIMIT 200',
    [],
    client
  );
  return res.rows.map((h) => ({
    id: h.id,
    ownerId: h.owner_id,
    title: h.title,
    coverImage: h.cover_image || '',
    storyIds: Array.isArray(h.story_ids) ? h.story_ids : [],
    createdAt: toMs(h.created_at) || Date.now(),
  }));
}

export async function getHighlightByIdDb(id: string, client?: Queryable): Promise<any | null> {
  const res = await dbQuery<Record<string, any>>(
    'SELECT * FROM highlights WHERE id = $1 LIMIT 1',
    [id],
    client
  );
  const h = res.rows[0];
  if (!h) return null;
  return {
    id: h.id,
    ownerId: h.owner_id,
    title: h.title,
    coverImage: h.cover_image || '',
    storyIds: Array.isArray(h.story_ids) ? h.story_ids : [],
    createdAt: toMs(h.created_at) || Date.now(),
  };
}

export async function createHighlightDb(hl: {
  id: string;
  ownerId: string;
  title: string;
  coverImage: string;
  storyIds: string[];
  createdAt: number;
}): Promise<any> {
  await ensureUserStub(hl.ownerId);
  await dbQuery(
    `INSERT INTO highlights (id, owner_id, title, cover_image, story_ids, created_at)
     VALUES ($1, $2, $3, $4, $5::text[], TO_TIMESTAMP($6::double precision / 1000.0))`,
    [hl.id, hl.ownerId, hl.title, hl.coverImage, hl.storyIds, hl.createdAt]
  );
  return hl;
}

export async function updateHighlightDb(
  id: string,
  updates: { title?: string; coverImage?: string; storyIds?: string[] }
): Promise<any | null> {
  await dbQuery(
    `UPDATE highlights SET
       title = COALESCE($2, title),
       cover_image = COALESCE($3, cover_image),
       story_ids = COALESCE($4::text[], story_ids)
     WHERE id = $1`,
    [id, updates.title ?? null, updates.coverImage ?? null, updates.storyIds ?? null]
  );
  return getHighlightByIdDb(id);
}

export async function deleteHighlightDb(id: string): Promise<void> {
  await dbQuery('DELETE FROM highlights WHERE id = $1', [id]);
}

// ── Profile Views, Rewards, Hearts, Telegram Verification, Reports & Audit ───

export async function recordProfileViewDb(
  ownerId: string,
  viewerId: string,
  viewedAtMs = Date.now(),
  client?: Queryable
): Promise<void> {
  if (ownerId === viewerId) return;
  await dbQuery(
    `INSERT INTO profile_views (profile_owner_id, viewer_id, last_viewed_at)
     VALUES ($1, $2, TO_TIMESTAMP($3::double precision / 1000.0))
     ON CONFLICT (profile_owner_id, viewer_id)
     DO UPDATE SET last_viewed_at = GREATEST(profile_views.last_viewed_at, EXCLUDED.last_viewed_at)`,
    [ownerId, viewerId, viewedAtMs],
    client
  );
}

export async function getProfileViewsForOwnerDb(
  ownerId: string,
  retentionDays = 30
): Promise<
  Array<{
    id: string;
    name: string;
    username: string;
    avatar: string;
    isVerified: boolean;
    lastViewedAt: number;
  }>
> {
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const res = await dbQuery<Record<string, any>>(
    `SELECT u.id, u.name, u.username, u.avatar_url, u.is_verified, pv.last_viewed_at
     FROM profile_views pv
     INNER JOIN users u ON u.id = pv.viewer_id
     LEFT JOIN user_privacy vp ON vp.user_id = pv.viewer_id
     WHERE pv.profile_owner_id = $1
       AND pv.viewer_id <> $1
       AND pv.last_viewed_at >= TO_TIMESTAMP($2::double precision / 1000.0)
       AND COALESCE(vp.profile_views_enabled, TRUE) = TRUE
       AND NOT EXISTS (
         SELECT 1 FROM user_relationships b
         WHERE b.relation_type = 'block'
           AND ((b.actor_id = $1 AND b.target_id = pv.viewer_id) OR (b.actor_id = pv.viewer_id AND b.target_id = $1))
       )
     ORDER BY pv.last_viewed_at DESC
     LIMIT 500`,
    [ownerId, cutoffMs]
  );

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    username: r.username,
    avatar: r.avatar_url || '',
    isVerified: Boolean(r.is_verified),
    lastViewedAt: toMs(r.last_viewed_at) || Date.now(),
  }));
}

export async function insertReportDb(report: {
  id: string;
  reporterId: string;
  targetType: string;
  targetId: string;
  reason: string;
  notes?: string;
  createdAt: number;
}): Promise<void> {
  await ensureUserStub(report.reporterId);
  await dbQuery(
    `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, notes, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, TO_TIMESTAMP($7::double precision / 1000.0))`,
    [
      report.id,
      report.reporterId,
      report.targetType,
      report.targetId,
      report.reason,
      report.notes ?? null,
      report.createdAt,
    ]
  );
}

export async function getReportedStoryIdsByUserDb(userId: string): Promise<Set<string>> {
  const res = await dbQuery<{ target_id: string }>(
    "SELECT target_id FROM reports WHERE reporter_id = $1 AND target_type = 'story'",
    [userId]
  );
  return new Set(res.rows.map((r) => r.target_id));
}

export async function getDailyRewardDb(
  userId: string
): Promise<{ lastClaimTimestamp: number; streakDays: number } | null> {
  const res = await dbQuery<{ last_claim_timestamp: string | number; streak_days: number }>(
    'SELECT last_claim_timestamp, streak_days FROM daily_rewards WHERE user_id = $1 LIMIT 1',
    [userId]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    lastClaimTimestamp: Number(row.last_claim_timestamp),
    streakDays: Number(row.streak_days || 1),
  };
}

export async function upsertDailyReward(
  userId: string,
  lastClaimTimestamp: number,
  streakDays: number,
  client?: Queryable
): Promise<void> {
  await ensureUserStub(userId, undefined, client);
  await dbQuery(
    `INSERT INTO daily_rewards (user_id, last_claim_timestamp, streak_days)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET
       streak_days = CASE
         WHEN EXCLUDED.last_claim_timestamp >= daily_rewards.last_claim_timestamp
         THEN EXCLUDED.streak_days
         ELSE daily_rewards.streak_days
       END,
       last_claim_timestamp = GREATEST(daily_rewards.last_claim_timestamp, EXCLUDED.last_claim_timestamp),
       updated_at = NOW()`,
    [userId, Math.floor(lastClaimTimestamp), Math.max(1, Math.floor(streakDays))],
    client
  );
}

export async function getStoreHeartsClaimDb(
  userId: string
): Promise<{ lastClaimTimestamp: number } | null> {
  const res = await dbQuery<{ last_claim_timestamp: string | number }>(
    'SELECT last_claim_timestamp FROM store_hearts WHERE user_id = $1 LIMIT 1',
    [userId]
  );
  const row = res.rows[0];
  if (!row) return null;
  return { lastClaimTimestamp: Number(row.last_claim_timestamp) };
}

export async function upsertStoreHeartsClaim(
  userId: string,
  lastClaimTimestamp: number,
  client?: Queryable
): Promise<void> {
  await ensureUserStub(userId, undefined, client);
  await dbQuery(
    `INSERT INTO store_hearts (user_id, last_claim_timestamp)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET
       last_claim_timestamp = GREATEST(store_hearts.last_claim_timestamp, EXCLUDED.last_claim_timestamp),
       updated_at = NOW()`,
    [userId, Math.floor(lastClaimTimestamp)],
    client
  );
}

export async function hasTelegramVerificationDb(userId: string): Promise<boolean> {
  const res = await dbQuery(
    'SELECT 1 FROM telegram_verifications WHERE user_id = $1 LIMIT 1',
    [userId]
  );
  return (res.rowCount || 0) > 0;
}

export async function upsertTelegramVerification(
  userId: string,
  verifiedAtMs: number,
  telegramUserId?: string | null,
  client?: Queryable
): Promise<void> {
  await ensureUserStub(userId, undefined, client);
  await dbQuery(
    `INSERT INTO telegram_verifications (user_id, telegram_user_id, verified_at)
     VALUES ($1, $2, TO_TIMESTAMP($3::double precision / 1000.0))
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, telegramUserId ?? null, verifiedAtMs],
    client
  );
}

export async function writeAuditLog(
  entry: {
    actorId?: string | null;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [
      entry.actorId ?? null,
      entry.action,
      entry.targetType ?? null,
      entry.targetId ?? null,
      JSON.stringify(entry.metadata || {}),
    ],
    client
  );
}

export async function searchUsersDb(
  query: string,
  viewerId?: string,
  limit: number = 20
): Promise<Array<{
  id: string;
  name: string;
  username: string;
  avatar: string;
  bio?: string;
  isVerified: boolean;
  isPremium: boolean;
  followersCount: number;
}>> {
  const cleanQuery = query.trim().replace(/^@/, '').toLowerCase();
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));

  const values: any[] = [];
  let whereClause = 'WHERE 1=1';

  if (cleanQuery) {
    const escapedQuery = cleanQuery.replace(/[\\%_]/g, '\\$&');
    values.push(`%${escapedQuery}%`);
    whereClause += ` AND (LOWER(u.username) LIKE $${values.length} ESCAPE '\\' OR LOWER(u.name) LIKE $${values.length} ESCAPE '\\')`;
  }

  if (viewerId) {
    values.push(viewerId);
    const viewerParam = `$${values.length}`;
    whereClause += ` AND u.id <> ${viewerParam}`;
    whereClause += ` AND NOT EXISTS (
      SELECT 1 FROM user_relationships ur
      WHERE ur.relation_type = 'block'
        AND ((ur.actor_id = ${viewerParam} AND ur.target_id = u.id)
          OR (ur.actor_id = u.id AND ur.target_id = ${viewerParam}))
    )`;
  }

  values.push(safeLimit);

  const sql = `
    SELECT
      u.id,
      u.name,
      u.username,
      u.avatar_url,
      u.bio,
      u.is_verified,
      u.is_premium,
      (SELECT COUNT(*) FROM user_relationships r WHERE r.target_id = u.id AND r.relation_type = 'follow') AS followers_count
    FROM users u
    ${whereClause}
    ORDER BY followers_count DESC, u.name ASC
    LIMIT $${values.length}
  `;

  const res = await dbQuery(sql, values);
  return res.rows.map((r) => ({
    id: r.id,
    name: r.name || r.username,
    username: r.username,
    avatar: r.avatar_url || '',
    bio: r.bio || undefined,
    isVerified: Boolean(r.is_verified),
    isPremium: Boolean(r.is_premium),
    followersCount: Number(r.followers_count || 0),
  }));
}

// ── Media Assets & Production Webtoon Catalog (Stage 3A) ─────────────────────

export type MediaAssetProvider = 'local' | 'imagekit' | 'gcs' | 's3' | 'r2';
export type WebtoonSeriesPlacement = 'featured' | 'trending' | 'new_release' | 'recommended' | 'standard';
export type WebtoonSeriesStatus = 'draft' | 'published' | 'archived';
export type WebtoonChapterStatus = 'draft' | 'published';
export type WebtoonDayOfWeek = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
export type ChapterPanelMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

const MAX_CHAPTER_PANELS = 1000;
const MAX_CHAPTER_PANEL_BYTES = 5 * 1024 * 1024;
const PG_INTEGER_MAX = 2_147_483_647;
const CATALOG_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const ALLOWED_MEDIA_PROVIDERS = new Set<MediaAssetProvider>(['local', 'imagekit', 'gcs', 's3', 'r2']);
const ALLOWED_SERIES_PLACEMENTS = new Set<WebtoonSeriesPlacement>([
  'featured',
  'trending',
  'new_release',
  'recommended',
  'standard',
]);
const ALLOWED_SERIES_STATUSES = new Set<WebtoonSeriesStatus>(['draft', 'published', 'archived']);
const ALLOWED_CHAPTER_STATUSES = new Set<WebtoonChapterStatus>(['draft', 'published']);
const ALLOWED_DAYS_OF_WEEK = new Set<WebtoonDayOfWeek>(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);
const ALLOWED_PANEL_MIME_TYPES = new Set<ChapterPanelMimeType>(['image/jpeg', 'image/png', 'image/webp']);

function assertCatalogSlugId(value: string, label: string): string {
  if (typeof value !== 'string' || !CATALOG_ID_REGEX.test(value)) {
    throw new Error(`${label} must match ^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$.`);
  }
  return value;
}

function assertNonEmptyText(value: string, maxLength: number, label: string): string {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be a string.`);
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > maxLength) {
    throw new Error(`${label} must be between 1 and ${maxLength} characters.`);
  }
  return trimmed;
}

function assertHttpsUrl(value: string, allowEmpty: boolean, label: string): string {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be a string.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    if (allowEmpty) return '';
    throw new Error(`${label} must be a non-empty HTTPS URL.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${label} must be a valid HTTPS URL.`);
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname || !trimmed.startsWith('https://')) {
    throw new Error(`${label} must use https://.`);
  }
  return trimmed;
}

function assertPositiveInt(value: number, label: string, max: number = PG_INTEGER_MAX): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`${label} must be an integer between 1 and ${max}.`);
  }
  return value;
}

function assertOptionalPositiveInt(
  value: number | null | undefined,
  label: string,
  max: number = PG_INTEGER_MAX
): number | null {
  if (value === undefined || value === null) return null;
  return assertPositiveInt(value, label, max);
}

function assertPanelMimeType(value: string, label: string = 'mimeType'): ChapterPanelMimeType {
  if (!ALLOWED_PANEL_MIME_TYPES.has(value as ChapterPanelMimeType)) {
    throw new Error(`${label} must be image/jpeg, image/png, or image/webp.`);
  }
  return value as ChapterPanelMimeType;
}

function assertFileId(value: string | null | undefined, required: true, label: string): string;
function assertFileId(value: string | null | undefined, required: false, label: string): string | null;
function assertFileId(value: string | null | undefined, required: boolean, label: string): string | null {
  if (value === undefined || value === null) {
    if (required) {
      throw new Error(`${label} is required.`);
    }
    return null;
  }
  if (typeof value !== 'string') {
    throw new Error(`${label} must be a string.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    if (required) {
      throw new Error(`${label} must not be empty.`);
    }
    return null;
  }
  if (trimmed.length < 6) {
    throw new Error(`${label} must be at least 6 characters.`);
  }
  return trimmed;
}

function assertSeriesPlacement(value: WebtoonSeriesPlacement): WebtoonSeriesPlacement {
  if (!ALLOWED_SERIES_PLACEMENTS.has(value)) {
    throw new Error(`Invalid webtoon placement: ${String(value)}`);
  }
  return value;
}

function assertSeriesStatus(value: WebtoonSeriesStatus): WebtoonSeriesStatus {
  if (!ALLOWED_SERIES_STATUSES.has(value)) {
    throw new Error(`Invalid webtoon series status: ${String(value)}`);
  }
  return value;
}

function assertChapterStatus(value: WebtoonChapterStatus): WebtoonChapterStatus {
  if (!ALLOWED_CHAPTER_STATUSES.has(value)) {
    throw new Error(`Invalid webtoon chapter status: ${String(value)}`);
  }
  return value;
}

function assertDayOfWeek(value: WebtoonDayOfWeek | null | undefined): WebtoonDayOfWeek | null {
  if (value === undefined || value === null) return null;
  if (!ALLOWED_DAYS_OF_WEEK.has(value)) {
    throw new Error(`Invalid dayOfWeek: ${String(value)}`);
  }
  return value;
}

export interface DomainMediaAsset {
  id: string;
  ownerId: string;
  objectKey: string;
  visibility: 'public' | 'private';
  purpose: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  conversationId: string | null;
  provider: MediaAssetProvider;
  externalFileId: string | null;
  cdnUrl: string | null;
  folderPath: string | null;
  sha256: string | null;
  seriesId: string | null;
  chapterId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface DomainWebtoonSeries {
  id: string;
  title: string;
  authorName: string;
  publishedByUserId: string | null;
  genre: string;
  subGenres: string[];
  summary: string;
  coverUrl: string;
  coverFileId: string | null;
  coverMediaAssetId: string | null;
  bannerUrl: string;
  bannerFileId: string | null;
  bannerMediaAssetId: string | null;
  dayOfWeek: WebtoonDayOfWeek | null;
  placement: WebtoonSeriesPlacement;
  rankOrder: number | null;
  status: WebtoonSeriesStatus;
  publishedAt: number | null;
  createdAt: number;
  updatedAt: number;
  publishedEpisodeCount?: number;
  totalEpisodeCount?: number;
}

export interface DomainWebtoonChapter {
  id: string;
  seriesId: string;
  episodeNumber: number;
  title: string;
  thumbnailUrl: string;
  thumbnailFileId: string | null;
  thumbnailMediaAssetId: string | null;
  isFree: boolean;
  status: WebtoonChapterStatus;
  publishedAt: number | null;
  createdAt: number;
  updatedAt: number;
  panelCount?: number;
}

export interface DomainWebtoonChapterPanel {
  id: string;
  chapterId: string;
  seriesId: string;
  panelOrder: number;
  mediaAssetId: string | null;
  imagekitFileId: string;
  cdnUrl: string;
  mimeType: ChapterPanelMimeType;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  sha256: string | null;
  createdAt: number;
  updatedAt: number;
}

function mapMediaAssetRow(r: any): DomainMediaAsset {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    objectKey: String(r.object_key),
    visibility: r.visibility === 'private' ? 'private' : 'public',
    purpose: String(r.purpose),
    mimeType: String(r.mime_type),
    sizeBytes: Number(r.size_bytes),
    width: r.width !== null && r.width !== undefined ? Number(r.width) : null,
    height: r.height !== null && r.height !== undefined ? Number(r.height) : null,
    conversationId: r.conversation_id ? String(r.conversation_id) : null,
    provider: (r.provider || 'local') as MediaAssetProvider,
    externalFileId: r.external_file_id ? String(r.external_file_id) : null,
    cdnUrl: r.cdn_url ? String(r.cdn_url) : null,
    folderPath: r.folder_path ? String(r.folder_path) : null,
    sha256: r.sha256 ? String(r.sha256) : null,
    seriesId: r.series_id ? String(r.series_id) : null,
    chapterId: r.chapter_id ? String(r.chapter_id) : null,
    createdAt: toMs(r.created_at) ?? Date.now(),
    updatedAt: toMs(r.updated_at) ?? Date.now(),
  };
}

function mapWebtoonSeriesRow(r: any): DomainWebtoonSeries {
  return {
    id: String(r.id),
    title: String(r.title),
    authorName: String(r.author_name),
    publishedByUserId: r.published_by_user_id ? String(r.published_by_user_id) : null,
    genre: String(r.genre),
    subGenres: Array.isArray(r.sub_genres) ? r.sub_genres.map(String) : [],
    summary: String(r.summary || ''),
    coverUrl: String(r.cover_url || ''),
    coverFileId: r.cover_file_id ? String(r.cover_file_id) : null,
    coverMediaAssetId: r.cover_media_asset_id ? String(r.cover_media_asset_id) : null,
    bannerUrl: String(r.banner_url || ''),
    bannerFileId: r.banner_file_id ? String(r.banner_file_id) : null,
    bannerMediaAssetId: r.banner_media_asset_id ? String(r.banner_media_asset_id) : null,
    dayOfWeek: r.day_of_week ? (String(r.day_of_week) as WebtoonDayOfWeek) : null,
    placement: (r.placement || 'standard') as WebtoonSeriesPlacement,
    rankOrder: r.rank_order !== null && r.rank_order !== undefined ? Number(r.rank_order) : null,
    status: (r.status || 'draft') as WebtoonSeriesStatus,
    publishedAt: toMs(r.published_at) ?? null,
    createdAt: toMs(r.created_at) ?? Date.now(),
    updatedAt: toMs(r.updated_at) ?? Date.now(),
    ...(r.published_episode_count !== undefined
      ? { publishedEpisodeCount: Number(r.published_episode_count || 0) }
      : {}),
    ...(r.total_episode_count !== undefined
      ? { totalEpisodeCount: Number(r.total_episode_count || 0) }
      : {}),
  };
}

function mapWebtoonChapterRow(r: any): DomainWebtoonChapter {
  return {
    id: String(r.id),
    seriesId: String(r.series_id),
    episodeNumber: Number(r.episode_number),
    title: String(r.title),
    thumbnailUrl: String(r.thumbnail_url || ''),
    thumbnailFileId: r.thumbnail_file_id ? String(r.thumbnail_file_id) : null,
    thumbnailMediaAssetId: r.thumbnail_media_asset_id ? String(r.thumbnail_media_asset_id) : null,
    isFree: Boolean(r.is_free),
    status: (r.status || 'draft') as WebtoonChapterStatus,
    publishedAt: toMs(r.published_at) ?? null,
    createdAt: toMs(r.created_at) ?? Date.now(),
    updatedAt: toMs(r.updated_at) ?? Date.now(),
    ...(r.panel_count !== undefined ? { panelCount: Number(r.panel_count || 0) } : {}),
  };
}

function mapWebtoonChapterPanelRow(r: any): DomainWebtoonChapterPanel {
  return {
    id: String(r.id),
    chapterId: String(r.chapter_id),
    seriesId: String(r.series_id),
    panelOrder: Number(r.panel_order),
    mediaAssetId: r.media_asset_id ? String(r.media_asset_id) : null,
    imagekitFileId: String(r.imagekit_file_id),
    cdnUrl: String(r.cdn_url),
    mimeType: String(r.mime_type) as ChapterPanelMimeType,
    sizeBytes: Number(r.size_bytes),
    width: r.width !== null && r.width !== undefined ? Number(r.width) : null,
    height: r.height !== null && r.height !== undefined ? Number(r.height) : null,
    sha256: r.sha256 ? String(r.sha256) : null,
    createdAt: toMs(r.created_at) ?? Date.now(),
    updatedAt: toMs(r.updated_at) ?? Date.now(),
  };
}

type CatalogAssetSlot =
  | {
      kind: 'series_cover';
      seriesId: string;
      allowedMediaAssetId?: string | null;
      requireMediaAssetIdWhenTracked?: boolean;
      expectedObjectKey?: string;
    }
  | {
      kind: 'series_banner';
      seriesId: string;
      allowedMediaAssetId?: string | null;
      requireMediaAssetIdWhenTracked?: boolean;
      expectedObjectKey?: string;
    }
  | {
      kind: 'chapter_thumbnail';
      seriesId: string;
      chapterId: string;
      allowedMediaAssetId?: string | null;
      requireMediaAssetIdWhenTracked?: boolean;
      expectedObjectKey?: string;
    }
  | {
      kind: 'chapter_panel';
      seriesId: string;
      chapterId: string;
      panelId?: string;
      allowedMediaAssetId?: string | null;
      requireMediaAssetIdWhenTracked?: boolean;
      expectedObjectKey?: string;
    };

function sortImageKitFileIdsByteOrder(
  fileIds: ReadonlyArray<string | null | undefined>
): string[] {
  const unique = Array.from(
    new Set(
      fileIds
        .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        .map((f) => f.trim())
    )
  );
  // Deterministic byte/code-point sort matching PostgreSQL COLLATE "C" ASC to prevent lock-order deadlocks
  return unique.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

async function acquireImageKitFileAdvisoryLocksDb(
  client: Queryable,
  fileIds: ReadonlyArray<string | null | undefined>
): Promise<string[]> {
  const sorted = sortImageKitFileIdsByteOrder(fileIds);
  if (sorted.length === 0) return [];

  await dbQuery(
    `SELECT sub.file_id,
            pg_advisory_xact_lock(hashtextextended('enmmoe:ik:' || sub.file_id, 0))
     FROM (
       SELECT DISTINCT BTRIM(u.val) AS file_id
       FROM UNNEST($1::text[]) AS u(val)
       WHERE u.val IS NOT NULL AND BTRIM(u.val) <> ''
     ) AS sub
     ORDER BY sub.file_id COLLATE "C" ASC`,
    [sorted],
    client
  );
  return sorted;
}

async function assertImageKitFileIdExclusiveDb(
  client: Queryable,
  fileId: string,
  slot: CatalogAssetSlot
): Promise<void> {
  const seriesRes = await dbQuery<{ id: string; cover_file_id: string | null; banner_file_id: string | null }>(
    `SELECT id, cover_file_id, banner_file_id
     FROM webtoon_series
     WHERE cover_file_id = $1 OR banner_file_id = $1`,
    [fileId],
    client
  );
  for (const row of seriesRes.rows) {
    const isSameCoverSlot =
      slot.kind === 'series_cover' && row.id === slot.seriesId && row.cover_file_id === fileId && row.banner_file_id !== fileId;
    const isSameBannerSlot =
      slot.kind === 'series_banner' && row.id === slot.seriesId && row.banner_file_id === fileId && row.cover_file_id !== fileId;
    if (!isSameCoverSlot && !isSameBannerSlot) {
      throw new Error(`ImageKit file ID "${fileId}" is already assigned to a webtoon series.`);
    }
  }

  const chapterRes = await dbQuery<{ id: string; series_id: string }>(
    `SELECT id, series_id
     FROM webtoon_chapters
     WHERE thumbnail_file_id = $1`,
    [fileId],
    client
  );
  for (const row of chapterRes.rows) {
    const isSameThumbSlot =
      slot.kind === 'chapter_thumbnail' && row.series_id === slot.seriesId && row.id === slot.chapterId;
    if (!isSameThumbSlot) {
      throw new Error(`ImageKit file ID "${fileId}" is already assigned to a webtoon chapter thumbnail.`);
    }
  }

  const panelRes = await dbQuery<{ id: string; series_id: string; chapter_id: string }>(
    `SELECT id, series_id, chapter_id
     FROM webtoon_chapter_panels
     WHERE imagekit_file_id = $1`,
    [fileId],
    client
  );
  for (const row of panelRes.rows) {
    const isSamePanelSlot =
      slot.kind === 'chapter_panel' &&
      slot.panelId !== undefined &&
      row.id === slot.panelId &&
      row.series_id === slot.seriesId &&
      row.chapter_id === slot.chapterId;
    if (!isSamePanelSlot) {
      throw new Error(`ImageKit file ID "${fileId}" is already assigned to a chapter panel.`);
    }
  }

  const expectedPurpose =
    slot.kind === 'series_cover'
      ? 'webtoon_cover'
      : slot.kind === 'series_banner'
        ? 'webtoon_banner'
        : slot.kind === 'chapter_thumbnail'
          ? 'chapter_thumbnail'
          : 'chapter_panel';
  const expectedChapterId =
    slot.kind === 'chapter_thumbnail' || slot.kind === 'chapter_panel' ? slot.chapterId : null;

  if (slot.allowedMediaAssetId) {
    const allowedRes = await dbQuery<{
      id: string;
      provider: string;
      external_file_id: string | null;
      purpose: string;
      series_id: string | null;
      chapter_id: string | null;
    }>(
      `SELECT id, provider, external_file_id, purpose, series_id, chapter_id
       FROM media_assets
       WHERE id = $1
       LIMIT 1`,
      [slot.allowedMediaAssetId],
      client
    );
    const allowedRow = allowedRes.rows[0];
    if (
      !allowedRow ||
      allowedRow.provider !== 'imagekit' ||
      allowedRow.external_file_id !== fileId ||
      allowedRow.purpose !== expectedPurpose ||
      (allowedRow.series_id !== null && allowedRow.series_id !== slot.seriesId) ||
      (expectedChapterId === null
        ? allowedRow.chapter_id !== null
        : allowedRow.chapter_id !== null && allowedRow.chapter_id !== expectedChapterId)
    ) {
      throw new Error(
        `Media asset "${slot.allowedMediaAssetId}" fails ownership validation for ImageKit file ID "${fileId}".`
      );
    }
  }

  const assetRes = await dbQuery<{
    id: string;
    object_key: string;
    purpose: string;
    series_id: string | null;
    chapter_id: string | null;
  }>(
    `SELECT id, object_key, purpose, series_id, chapter_id
     FROM media_assets
     WHERE provider = 'imagekit' AND external_file_id = $1`,
    [fileId],
    client
  );
  for (const row of assetRes.rows) {
    if (slot.allowedMediaAssetId) {
      if (row.id !== slot.allowedMediaAssetId) {
        throw new Error(`ImageKit file ID "${fileId}" is already tracked by another media asset.`);
      }
      continue;
    }

    if (slot.requireMediaAssetIdWhenTracked) {
      throw new Error(
        `ImageKit file ID "${fileId}" is already tracked by media asset "${row.id}" and requires matching mediaAssetId ownership.`
      );
    }

    const matchesTargetContext =
      row.purpose === expectedPurpose &&
      row.series_id === slot.seriesId &&
      (row.chapter_id ?? null) === expectedChapterId &&
      (!slot.expectedObjectKey || row.object_key === slot.expectedObjectKey);
    if (!matchesTargetContext) {
      throw new Error(`ImageKit file ID "${fileId}" is already tracked by another media asset.`);
    }
  }
}

async function deleteScopedMediaAssetIfUnreferencedDb(
  client: Queryable,
  options: {
    assetId?: string | null;
    externalFileId?: string | null;
    seriesId: string;
    chapterId?: string | null;
    purpose?: string;
  }
): Promise<void> {
  if (options.assetId) {
    await dbQuery(
      `DELETE FROM media_assets m
       WHERE m.id = $1
         AND m.series_id = $2
         AND ($3::text IS NULL OR m.chapter_id = $3)
         AND NOT EXISTS (SELECT 1 FROM webtoon_series s WHERE s.cover_media_asset_id = m.id OR s.banner_media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapters c WHERE c.thumbnail_media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapter_panels p WHERE p.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM messages msg WHERE msg.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM stories st WHERE st.media_asset_id = m.id)
         AND (
           m.external_file_id IS NULL
           OR (
             NOT EXISTS (SELECT 1 FROM webtoon_series s2 WHERE s2.cover_file_id = m.external_file_id OR s2.banner_file_id = m.external_file_id)
             AND NOT EXISTS (SELECT 1 FROM webtoon_chapters c2 WHERE c2.thumbnail_file_id = m.external_file_id)
             AND NOT EXISTS (SELECT 1 FROM webtoon_chapter_panels p2 WHERE p2.imagekit_file_id = m.external_file_id)
           )
         )`,
      [options.assetId, options.seriesId, options.chapterId ?? null],
      client
    );
  }

  if (options.externalFileId) {
    await dbQuery(
      `DELETE FROM media_assets m
       WHERE m.provider = 'imagekit'
         AND m.external_file_id = $1
         AND m.series_id = $2
         AND ($3::text IS NULL OR m.chapter_id = $3)
         AND ($4::text IS NULL OR m.purpose = $4)
         AND NOT EXISTS (SELECT 1 FROM webtoon_series s WHERE s.cover_media_asset_id = m.id OR s.banner_media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapters c WHERE c.thumbnail_media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapter_panels p WHERE p.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM messages msg WHERE msg.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM stories st WHERE st.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_series s2 WHERE s2.cover_file_id = m.external_file_id OR s2.banner_file_id = m.external_file_id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapters c2 WHERE c2.thumbnail_file_id = m.external_file_id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapter_panels p2 WHERE p2.imagekit_file_id = m.external_file_id)`,
      [options.externalFileId, options.seriesId, options.chapterId ?? null, options.purpose ?? null],
      client
    );
  }
}

async function filterUnreferencedImageKitFileIdsDb(
  client: Queryable,
  candidates: ReadonlyArray<string | null | undefined>
): Promise<string[]> {
  const unique = sortImageKitFileIdsByteOrder(candidates);
  if (unique.length === 0) return [];

  const res = await dbQuery<{ file_id: string }>(
    `SELECT candidate.id AS file_id
     FROM UNNEST($1::text[]) AS candidate(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM webtoon_series s
       WHERE s.cover_file_id = candidate.id OR s.banner_file_id = candidate.id
     )
     AND NOT EXISTS (
       SELECT 1 FROM webtoon_chapters c
       WHERE c.thumbnail_file_id = candidate.id
     )
     AND NOT EXISTS (
       SELECT 1 FROM webtoon_chapter_panels p
       WHERE p.imagekit_file_id = candidate.id
     )
     AND NOT EXISTS (
       SELECT 1 FROM media_assets m
       WHERE m.provider = 'imagekit' AND m.external_file_id = candidate.id
     )`,
    [unique],
    client
  );
  return res.rows.map((r) => String(r.file_id));
}

export async function recordMediaAssetDb(
  input: {
    id?: string;
    ownerId: string;
    objectKey: string;
    visibility: 'public' | 'private';
    purpose: string;
    mimeType: string;
    sizeBytes: number;
    width?: number | null;
    height?: number | null;
    conversationId?: string | null;
    provider?: MediaAssetProvider;
    externalFileId?: string | null;
    cdnUrl?: string | null;
    folderPath?: string | null;
    sha256?: string | null;
    seriesId?: string | null;
    chapterId?: string | null;
  },
  client?: Queryable
): Promise<DomainMediaAsset> {
  const ownerId = assertNonEmptyText(input.ownerId, 128, 'ownerId');
  const objectKey = assertNonEmptyText(input.objectKey, 512, 'objectKey');
  const visibility = input.visibility === 'private' ? 'private' : 'public';
  const purpose = assertNonEmptyText(input.purpose, 120, 'purpose');
  const mimeType = assertNonEmptyText(input.mimeType, 120, 'mimeType');
  const sizeBytes = assertPositiveInt(input.sizeBytes, 'sizeBytes');
  const width = assertOptionalPositiveInt(input.width, 'width');
  const height = assertOptionalPositiveInt(input.height, 'height');
  const provider: MediaAssetProvider = input.provider || 'imagekit';
  if (!ALLOWED_MEDIA_PROVIDERS.has(provider)) {
    throw new Error(`Invalid media asset provider: ${String(provider)}`);
  }
  const externalFileId = assertFileId(input.externalFileId, false, 'externalFileId');
  const cdnUrl =
    input.cdnUrl !== undefined && input.cdnUrl !== null
      ? assertHttpsUrl(input.cdnUrl, false, 'cdnUrl')
      : null;
  const seriesId = input.seriesId ? assertCatalogSlugId(input.seriesId, 'seriesId') : null;
  const chapterId = input.chapterId ? assertCatalogSlugId(input.chapterId, 'chapterId') : null;
  if (chapterId !== null && seriesId === null) {
    throw new Error('chapterId cannot be set without seriesId on media_assets.');
  }

  const runInTx = async (txClient: Queryable): Promise<DomainMediaAsset> => {
    if (provider === 'imagekit' && externalFileId) {
      await acquireImageKitFileAdvisoryLocksDb(txClient, [externalFileId]);
    }

    const existingByKey = await dbQuery<{
      id: string;
      provider: string;
      external_file_id: string | null;
      purpose: string;
      series_id: string | null;
      chapter_id: string | null;
    }>(
      `SELECT id, provider, external_file_id, purpose, series_id, chapter_id
       FROM media_assets
       WHERE object_key = $1
       LIMIT 1`,
      [objectKey],
      txClient
    );
    const keyRow = existingByKey.rows[0];
    if (keyRow) {
      if (
        keyRow.provider !== provider ||
        (keyRow.external_file_id !== null && externalFileId !== keyRow.external_file_id) ||
        (keyRow.series_id && seriesId && keyRow.series_id !== seriesId) ||
        (keyRow.chapter_id && chapterId && keyRow.chapter_id !== chapterId) ||
        keyRow.purpose !== purpose
      ) {
        throw new Error(`Media asset object_key "${objectKey}" is already owned by another record.`);
      }
    }

    const expectedAssetId = keyRow ? String(keyRow.id) : input.id || null;
    const effectiveExternalFileId = keyRow?.external_file_id ? String(keyRow.external_file_id) : externalFileId;
    const effectiveSeriesId = keyRow?.series_id ? String(keyRow.series_id) : seriesId;
    const effectiveChapterId = keyRow?.chapter_id ? String(keyRow.chapter_id) : chapterId;

    if (expectedAssetId) {
      const reverseSeriesRes = await dbQuery<{
        id: string;
        cover_file_id: string | null;
        cover_media_asset_id: string | null;
        banner_file_id: string | null;
        banner_media_asset_id: string | null;
      }>(
        `SELECT id, cover_file_id, cover_media_asset_id, banner_file_id, banner_media_asset_id
         FROM webtoon_series
         WHERE cover_media_asset_id = $1 OR banner_media_asset_id = $1`,
        [expectedAssetId],
        txClient
      );
      for (const s of reverseSeriesRes.rows) {
        if (s.cover_media_asset_id === expectedAssetId) {
          if (
            provider !== 'imagekit' ||
            !effectiveExternalFileId ||
            s.cover_file_id !== effectiveExternalFileId ||
            purpose !== 'webtoon_cover' ||
            effectiveSeriesId !== s.id ||
            effectiveChapterId !== null
          ) {
            throw new Error(`Media asset "${expectedAssetId}" fails reverse ownership validation for series cover "${s.id}".`);
          }
        }
        if (s.banner_media_asset_id === expectedAssetId) {
          if (
            provider !== 'imagekit' ||
            !effectiveExternalFileId ||
            s.banner_file_id !== effectiveExternalFileId ||
            purpose !== 'webtoon_banner' ||
            effectiveSeriesId !== s.id ||
            effectiveChapterId !== null
          ) {
            throw new Error(`Media asset "${expectedAssetId}" fails reverse ownership validation for series banner "${s.id}".`);
          }
        }
      }

      const reverseChapterRes = await dbQuery<{
        id: string;
        series_id: string;
        thumbnail_file_id: string | null;
      }>(
        `SELECT id, series_id, thumbnail_file_id
         FROM webtoon_chapters
         WHERE thumbnail_media_asset_id = $1`,
        [expectedAssetId],
        txClient
      );
      for (const c of reverseChapterRes.rows) {
        if (
          provider !== 'imagekit' ||
          !effectiveExternalFileId ||
          c.thumbnail_file_id !== effectiveExternalFileId ||
          purpose !== 'chapter_thumbnail' ||
          effectiveSeriesId !== c.series_id ||
          effectiveChapterId !== c.id
        ) {
          throw new Error(`Media asset "${expectedAssetId}" fails reverse ownership validation for chapter thumbnail "${c.id}".`);
        }
      }

      const reversePanelRes = await dbQuery<{
        id: string;
        series_id: string;
        chapter_id: string;
        imagekit_file_id: string | null;
      }>(
        `SELECT id, series_id, chapter_id, imagekit_file_id
         FROM webtoon_chapter_panels
         WHERE media_asset_id = $1`,
        [expectedAssetId],
        txClient
      );
      for (const p of reversePanelRes.rows) {
        if (
          provider !== 'imagekit' ||
          !effectiveExternalFileId ||
          p.imagekit_file_id !== effectiveExternalFileId ||
          purpose !== 'chapter_panel' ||
          effectiveSeriesId !== p.series_id ||
          effectiveChapterId !== p.chapter_id
        ) {
          throw new Error(`Media asset "${expectedAssetId}" fails reverse ownership validation for chapter panel "${p.id}".`);
        }
      }
    }

    if (externalFileId) {
      const existingByFile = await dbQuery<{
        id: string;
        object_key: string;
        purpose: string;
        series_id: string | null;
        chapter_id: string | null;
      }>(
        `SELECT id, object_key, purpose, series_id, chapter_id
         FROM media_assets
         WHERE provider = $1 AND external_file_id = $2
         LIMIT 1`,
        [provider, externalFileId],
        txClient
      );
      const fileRow = existingByFile.rows[0];
      if (fileRow && fileRow.object_key !== objectKey) {
        throw new Error(
          `Media asset file ID "${externalFileId}" (${provider}) is already assigned to another object_key.`
        );
      }

      if (provider === 'imagekit') {
        const seriesOwnerRes = await dbQuery<{
          id: string;
          cover_file_id: string | null;
          cover_media_asset_id: string | null;
          banner_file_id: string | null;
          banner_media_asset_id: string | null;
        }>(
          `SELECT id, cover_file_id, cover_media_asset_id, banner_file_id, banner_media_asset_id
           FROM webtoon_series
           WHERE cover_file_id = $1 OR banner_file_id = $1`,
          [externalFileId],
          txClient
        );
        for (const s of seriesOwnerRes.rows) {
          if (s.cover_file_id === externalFileId) {
            if (
              purpose !== 'webtoon_cover' ||
              chapterId !== null ||
              (seriesId !== null && seriesId !== s.id) ||
              (s.cover_media_asset_id && expectedAssetId !== s.cover_media_asset_id)
            ) {
              throw new Error(`ImageKit file ID "${externalFileId}" is already owned by a series cover.`);
            }
          }
          if (s.banner_file_id === externalFileId) {
            if (
              purpose !== 'webtoon_banner' ||
              chapterId !== null ||
              (seriesId !== null && seriesId !== s.id) ||
              (s.banner_media_asset_id && expectedAssetId !== s.banner_media_asset_id)
            ) {
              throw new Error(`ImageKit file ID "${externalFileId}" is already owned by a series banner.`);
            }
          }
        }

        const chapterOwnerRes = await dbQuery<{
          id: string;
          series_id: string;
          thumbnail_media_asset_id: string | null;
        }>(
          `SELECT id, series_id, thumbnail_media_asset_id
           FROM webtoon_chapters
           WHERE thumbnail_file_id = $1`,
          [externalFileId],
          txClient
        );
        for (const c of chapterOwnerRes.rows) {
          if (
            purpose !== 'chapter_thumbnail' ||
            (seriesId !== null && seriesId !== c.series_id) ||
            (chapterId !== null && chapterId !== c.id) ||
            (c.thumbnail_media_asset_id && expectedAssetId !== c.thumbnail_media_asset_id)
          ) {
            throw new Error(`ImageKit file ID "${externalFileId}" is already owned by a chapter thumbnail.`);
          }
        }

        const panelOwnerRes = await dbQuery<{
          id: string;
          series_id: string;
          chapter_id: string;
          media_asset_id: string | null;
        }>(
          `SELECT id, series_id, chapter_id, media_asset_id
           FROM webtoon_chapter_panels
           WHERE imagekit_file_id = $1`,
          [externalFileId],
          txClient
        );
        for (const p of panelOwnerRes.rows) {
          if (
            purpose !== 'chapter_panel' ||
            (seriesId !== null && seriesId !== p.series_id) ||
            (chapterId !== null && chapterId !== p.chapter_id) ||
            (p.media_asset_id && expectedAssetId !== p.media_asset_id)
          ) {
            throw new Error(`ImageKit file ID "${externalFileId}" is already owned by a chapter panel.`);
          }
        }
      }
    }

    const id = input.id || `asset-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const res = await dbQuery(
      `INSERT INTO media_assets (
         id, owner_id, object_key, visibility, purpose, mime_type, size_bytes,
         width, height, conversation_id, provider, external_file_id, cdn_url,
         folder_path, sha256, series_id, chapter_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       ON CONFLICT (object_key) DO UPDATE SET
         external_file_id = COALESCE(media_assets.external_file_id, EXCLUDED.external_file_id),
         cdn_url = COALESCE(EXCLUDED.cdn_url, media_assets.cdn_url),
         folder_path = COALESCE(EXCLUDED.folder_path, media_assets.folder_path),
         sha256 = COALESCE(EXCLUDED.sha256, media_assets.sha256),
         width = COALESCE(EXCLUDED.width, media_assets.width),
         height = COALESCE(EXCLUDED.height, media_assets.height),
         series_id = COALESCE(media_assets.series_id, EXCLUDED.series_id),
         chapter_id = COALESCE(media_assets.chapter_id, EXCLUDED.chapter_id),
         updated_at = NOW()
       RETURNING *`,
      [
        id,
        ownerId,
        objectKey,
        visibility,
        purpose,
        mimeType,
        sizeBytes,
        width,
        height,
        input.conversationId ?? null,
        provider,
        externalFileId,
        cdnUrl,
        input.folderPath ?? null,
        input.sha256 ?? null,
        seriesId,
        chapterId,
      ],
      txClient
    );
    return mapMediaAssetRow(res.rows[0]);
  };

  return client ? runInTx(client) : withTransaction(runInTx);
}

export async function getMediaAssetByExternalFileIdDb(
  provider: MediaAssetProvider,
  externalFileId: string,
  client?: Queryable
): Promise<DomainMediaAsset | null> {
  const res = await dbQuery(
    `SELECT * FROM media_assets WHERE provider = $1 AND external_file_id = $2 LIMIT 1`,
    [provider, externalFileId],
    client
  );
  return res.rows[0] ? mapMediaAssetRow(res.rows[0]) : null;
}

export async function deleteMediaAssetByExternalFileIdDb(
  provider: MediaAssetProvider,
  externalFileId: string,
  client?: Queryable
): Promise<DomainMediaAsset | null> {
  const cleanFileId = assertFileId(externalFileId, true, 'externalFileId');

  const runInTx = async (txClient: Queryable): Promise<DomainMediaAsset | null> => {
    if (provider === 'imagekit') {
      await acquireImageKitFileAdvisoryLocksDb(txClient, [cleanFileId]);
    }

    const res = await dbQuery(
      `DELETE FROM media_assets m
       WHERE m.provider = $1
         AND m.external_file_id = $2
         AND NOT EXISTS (SELECT 1 FROM webtoon_series s WHERE s.cover_media_asset_id = m.id OR s.banner_media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapters c WHERE c.thumbnail_media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapter_panels p WHERE p.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM messages msg WHERE msg.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM stories st WHERE st.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_series s2 WHERE s2.cover_file_id = m.external_file_id OR s2.banner_file_id = m.external_file_id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapters c2 WHERE c2.thumbnail_file_id = m.external_file_id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapter_panels p2 WHERE p2.imagekit_file_id = m.external_file_id)
       RETURNING *`,
      [provider, cleanFileId],
      txClient
    );
    return res.rows[0] ? mapMediaAssetRow(res.rows[0]) : null;
  };

  return client ? runInTx(client) : withTransaction(runInTx);
}

export async function listWebtoonSeriesDb(
  options: {
    includeUnpublished?: boolean;
    placement?: WebtoonSeriesPlacement;
    genre?: string;
    dayOfWeek?: WebtoonDayOfWeek;
    query?: string;
    limit?: number;
  } = {}
): Promise<DomainWebtoonSeries[]> {
  const values: any[] = [];
  const where: string[] = [];

  if (!options.includeUnpublished) {
    where.push(`s.status = 'published'`);
  }
  if (options.placement) {
    assertSeriesPlacement(options.placement);
    values.push(options.placement);
    where.push(`s.placement = $${values.length}`);
  }
  if (options.genre && options.genre.trim()) {
    values.push(options.genre.trim().toLowerCase());
    where.push(`LOWER(s.genre) = $${values.length}`);
  }
  if (options.dayOfWeek) {
    const day = assertDayOfWeek(options.dayOfWeek);
    if (day) {
      values.push(day);
      where.push(`s.day_of_week = $${values.length}`);
    }
  }
  if (options.query && options.query.trim()) {
    const escaped = options.query.trim().toLowerCase().replace(/[\\%_]/g, '\\$&');
    values.push(`%${escaped}%`);
    where.push(
      `(LOWER(s.title) LIKE $${values.length} ESCAPE '\\' OR LOWER(s.author_name) LIKE $${values.length} ESCAPE '\\' OR LOWER(s.genre) LIKE $${values.length} ESCAPE '\\')`
    );
  }

  const safeLimit = Math.max(1, Math.min(200, Math.floor(options.limit ?? 100)));
  values.push(safeLimit);

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const totalCountSelect = options.includeUnpublished
    ? `, (SELECT COUNT(*) FROM webtoon_chapters c WHERE c.series_id = s.id) AS total_episode_count`
    : '';
  const sql = `
    SELECT
      s.*,
      (
        SELECT COUNT(*)
        FROM webtoon_chapters c
        WHERE c.series_id = s.id
          AND c.status = 'published'
          AND EXISTS (
            SELECT 1 FROM webtoon_chapter_panels p
            WHERE p.series_id = c.series_id AND p.chapter_id = c.id
          )
      ) AS published_episode_count
      ${totalCountSelect}
    FROM webtoon_series s
    ${whereSql}
    ORDER BY s.rank_order ASC NULLS LAST, COALESCE(s.published_at, s.created_at) DESC, s.created_at DESC
    LIMIT $${values.length}
  `;
  const res = await dbQuery(sql, values);
  return res.rows.map(mapWebtoonSeriesRow);
}

export async function getWebtoonSeriesByIdDb(
  seriesId: string,
  options: { includeUnpublished?: boolean } = {},
  client?: Queryable
): Promise<DomainWebtoonSeries | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const statusFilter = options.includeUnpublished ? '' : `AND s.status = 'published'`;
  const totalCountSelect = options.includeUnpublished
    ? `, (SELECT COUNT(*) FROM webtoon_chapters c WHERE c.series_id = s.id) AS total_episode_count`
    : '';
  const res = await dbQuery(
    `SELECT
       s.*,
       (
         SELECT COUNT(*)
         FROM webtoon_chapters c
         WHERE c.series_id = s.id
           AND c.status = 'published'
           AND EXISTS (
             SELECT 1 FROM webtoon_chapter_panels p
             WHERE p.series_id = c.series_id AND p.chapter_id = c.id
           )
       ) AS published_episode_count
       ${totalCountSelect}
     FROM webtoon_series s
     WHERE s.id = $1 ${statusFilter}
     LIMIT 1`,
    [cleanSeriesId],
    client
  );
  return res.rows[0] ? mapWebtoonSeriesRow(res.rows[0]) : null;
}

export async function createWebtoonSeriesDb(input: {
  id: string;
  title: string;
  authorName: string;
  publishedByUserId?: string | null;
  genre: string;
  subGenres?: string[];
  summary?: string;
  coverUrl?: string;
  coverFileId?: string | null;
  coverMediaAssetId?: string | null;
  bannerUrl?: string;
  bannerFileId?: string | null;
  bannerMediaAssetId?: string | null;
  dayOfWeek?: WebtoonDayOfWeek | null;
  placement?: WebtoonSeriesPlacement;
  rankOrder?: number | null;
  status?: WebtoonSeriesStatus;
  actorUserId?: string | null;
}): Promise<DomainWebtoonSeries> {
  const seriesId = assertCatalogSlugId(input.id, 'seriesId');
  const title = assertNonEmptyText(input.title, 160, 'title');
  const authorName = assertNonEmptyText(input.authorName, 120, 'authorName');
  const genre = assertNonEmptyText(input.genre, 60, 'genre');
  const subGenres = Array.isArray(input.subGenres) ? input.subGenres.map((g) => g.trim()).filter(Boolean) : [];
  const summary = typeof input.summary === 'string' ? input.summary.trim() : '';
  const coverUrl = assertHttpsUrl(input.coverUrl ?? '', true, 'coverUrl');
  const bannerUrl = assertHttpsUrl(input.bannerUrl ?? '', true, 'bannerUrl');
  const coverFileId = assertFileId(input.coverFileId, false, 'coverFileId');
  const bannerFileId = assertFileId(input.bannerFileId, false, 'bannerFileId');
  const coverMediaAssetId = input.coverMediaAssetId
    ? assertNonEmptyText(input.coverMediaAssetId, 128, 'coverMediaAssetId')
    : null;
  const bannerMediaAssetId = input.bannerMediaAssetId
    ? assertNonEmptyText(input.bannerMediaAssetId, 128, 'bannerMediaAssetId')
    : null;
  if (coverFileId && !coverUrl) {
    throw new Error('coverUrl is required when coverFileId is provided.');
  }
  if (bannerFileId && !bannerUrl) {
    throw new Error('bannerUrl is required when bannerFileId is provided.');
  }
  if (coverMediaAssetId && !coverFileId) {
    throw new Error('coverFileId is required when coverMediaAssetId is provided.');
  }
  if (bannerMediaAssetId && !bannerFileId) {
    throw new Error('bannerFileId is required when bannerMediaAssetId is provided.');
  }
  if (coverFileId && bannerFileId && coverFileId === bannerFileId) {
    throw new Error('coverFileId and bannerFileId must be distinct.');
  }
  const dayOfWeek = assertDayOfWeek(input.dayOfWeek);
  const placement = assertSeriesPlacement(input.placement || 'standard');
  const rankOrder = assertOptionalPositiveInt(input.rankOrder, 'rankOrder');
  const requestedStatus = assertSeriesStatus(input.status || 'draft');
  if (requestedStatus === 'published') {
    throw new Error('New series must be created as draft and published via publishWebtoonSeriesDb.');
  }
  const status: WebtoonSeriesStatus = requestedStatus;
  const isPublished = false;

  return withTransaction(async (client) => {
    // Acquire advisory locks for both file IDs in deterministic "C" byte-sort order before exclusivity checks
    await acquireImageKitFileAdvisoryLocksDb(client, [coverFileId, bannerFileId]);

    if (coverFileId) {
      await assertImageKitFileIdExclusiveDb(client, coverFileId, {
        kind: 'series_cover',
        seriesId,
        allowedMediaAssetId: coverMediaAssetId,
        requireMediaAssetIdWhenTracked: true,
      });
    }
    if (bannerFileId) {
      await assertImageKitFileIdExclusiveDb(client, bannerFileId, {
        kind: 'series_banner',
        seriesId,
        allowedMediaAssetId: bannerMediaAssetId,
        requireMediaAssetIdWhenTracked: true,
      });
    }

    if (coverMediaAssetId) {
      const attachCoverRes = await dbQuery<{ id: string }>(
        `UPDATE media_assets
         SET series_id = $1, updated_at = NOW()
         WHERE id = $2
           AND provider = 'imagekit'
           AND purpose = 'webtoon_cover'
           AND external_file_id = $3
           AND chapter_id IS NULL
           AND (series_id IS NULL OR series_id = $1)
         RETURNING id`,
        [seriesId, coverMediaAssetId, coverFileId],
        client
      );
      if (!attachCoverRes.rows[0]) {
        throw new Error(
          `Cover media asset "${coverMediaAssetId}" could not be bound exclusively to series "${seriesId}".`
        );
      }
    }
    if (bannerMediaAssetId) {
      const attachBannerRes = await dbQuery<{ id: string }>(
        `UPDATE media_assets
         SET series_id = $1, updated_at = NOW()
         WHERE id = $2
           AND provider = 'imagekit'
           AND purpose = 'webtoon_banner'
           AND external_file_id = $3
           AND chapter_id IS NULL
           AND (series_id IS NULL OR series_id = $1)
         RETURNING id`,
        [seriesId, bannerMediaAssetId, bannerFileId],
        client
      );
      if (!attachBannerRes.rows[0]) {
        throw new Error(
          `Banner media asset "${bannerMediaAssetId}" could not be bound exclusively to series "${seriesId}".`
        );
      }
    }

    const res = await dbQuery(
      `INSERT INTO webtoon_series (
         id, title, author_name, published_by_user_id, genre, sub_genres, summary,
         cover_url, cover_file_id, cover_media_asset_id,
         banner_url, banner_file_id, banner_media_asset_id,
         day_of_week, placement, rank_order, status, published_at
       )
       VALUES (
         $1, $2, $3, $4, $5, $6::text[], $7,
         $8, $9, $10,
         $11, $12, $13,
         $14, $15, $16, $17,
         CASE WHEN $18::boolean THEN NOW() ELSE NULL END
       )
       RETURNING *`,
      [
        seriesId,
        title,
        authorName,
        input.publishedByUserId ?? null,
        genre,
        subGenres,
        summary,
        coverUrl,
        coverFileId,
        coverMediaAssetId,
        bannerUrl,
        bannerFileId,
        bannerMediaAssetId,
        dayOfWeek,
        placement,
        rankOrder,
        status,
        isPublished,
      ],
      client
    );

    const created = mapWebtoonSeriesRow(res.rows[0]);
    await writeAuditLog(
      {
        actorId: input.actorUserId ?? input.publishedByUserId ?? null,
        action: 'webtoon_series_created',
        targetType: 'webtoon_series',
        targetId: created.id,
        metadata: { title: created.title, status: created.status },
      },
      client
    );

    return created;
  });
}

export async function updateWebtoonSeriesDb(
  seriesId: string,
  updates: {
    title?: string;
    authorName?: string;
    genre?: string;
    subGenres?: string[];
    summary?: string;
    dayOfWeek?: WebtoonDayOfWeek | null;
    placement?: WebtoonSeriesPlacement;
    rankOrder?: number | null;
    status?: WebtoonSeriesStatus;
  },
  options: { actorUserId?: string | null; auditFields?: string[] } = {}
): Promise<DomainWebtoonSeries | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const validatedTitle = updates.title !== undefined ? assertNonEmptyText(updates.title, 160, 'title') : undefined;
  const validatedAuthor =
    updates.authorName !== undefined ? assertNonEmptyText(updates.authorName, 120, 'authorName') : undefined;
  const validatedGenre = updates.genre !== undefined ? assertNonEmptyText(updates.genre, 60, 'genre') : undefined;
  const validatedDay = updates.dayOfWeek !== undefined ? assertDayOfWeek(updates.dayOfWeek) : undefined;
  const validatedPlacement =
    updates.placement !== undefined ? assertSeriesPlacement(updates.placement) : undefined;
  const validatedRank =
    updates.rankOrder !== undefined ? assertOptionalPositiveInt(updates.rankOrder, 'rankOrder') : undefined;
  const validatedStatus = updates.status !== undefined ? assertSeriesStatus(updates.status) : undefined;

  return withTransaction(async (client) => {
    const sets: string[] = [];
    const values: any[] = [];

    if (validatedTitle !== undefined) {
      values.push(validatedTitle);
      sets.push(`title = $${values.length}`);
    }
    if (validatedAuthor !== undefined) {
      values.push(validatedAuthor);
      sets.push(`author_name = $${values.length}`);
    }
    if (validatedGenre !== undefined) {
      values.push(validatedGenre);
      sets.push(`genre = $${values.length}`);
    }
    if (updates.subGenres !== undefined) {
      values.push(updates.subGenres.map((g) => g.trim()).filter(Boolean));
      sets.push(`sub_genres = $${values.length}::text[]`);
    }
    if (updates.summary !== undefined) {
      values.push(updates.summary.trim());
      sets.push(`summary = $${values.length}`);
    }
    if (validatedDay !== undefined) {
      values.push(validatedDay);
      sets.push(`day_of_week = $${values.length}`);
    }
    if (validatedPlacement !== undefined) {
      values.push(validatedPlacement);
      sets.push(`placement = $${values.length}`);
    }
    if (validatedRank !== undefined) {
      values.push(validatedRank);
      sets.push(`rank_order = $${values.length}`);
    }
    if (validatedStatus !== undefined) {
      if (validatedStatus === 'published') {
        throw new Error('Use publishWebtoonSeriesDb to publish a webtoon series.');
      }
      values.push(validatedStatus);
      sets.push(`status = $${values.length}`);
      // Preserve historical published_at when moving content back to 'draft' or 'archived'
    }

    if (sets.length === 0) {
      const existing = await getWebtoonSeriesByIdDb(cleanSeriesId, { includeUnpublished: true }, client);
      if (existing) {
        await writeAuditLog(
          {
            actorId: options.actorUserId ?? null,
            action: 'webtoon_series_updated',
            targetType: 'webtoon_series',
            targetId: existing.id,
            metadata: { fields: (options.auditFields ?? Object.keys(updates)).slice(0, 20) },
          },
          client
        );
      }
      return existing;
    }

    sets.push('updated_at = NOW()');
    values.push(cleanSeriesId);

    const res = await dbQuery(
      `UPDATE webtoon_series SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING *`,
      values,
      client
    );
    if (!res.rows[0]) return null;
    const updated = mapWebtoonSeriesRow(res.rows[0]);
    await writeAuditLog(
      {
        actorId: options.actorUserId ?? null,
        action: 'webtoon_series_updated',
        targetType: 'webtoon_series',
        targetId: updated.id,
        metadata: { fields: (options.auditFields ?? Object.keys(updates)).slice(0, 20) },
      },
      client
    );
    return updated;
  });
}

export async function publishWebtoonSeriesDb(
  seriesId: string,
  actorUserId: string
): Promise<DomainWebtoonSeries | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanActorId = assertNonEmptyText(actorUserId, 128, 'actorUserId');

  return withTransaction(async (client) => {
    const res = await dbQuery(
      `SELECT * FROM webtoon_series WHERE id = $1 FOR UPDATE`,
      [cleanSeriesId],
      client
    );
    const row = res.rows[0];
    if (!row) return null;

    const missing: string[] = [];
    if (!row.title || !String(row.title).trim()) missing.push('title');
    if (!row.author_name || !String(row.author_name).trim()) missing.push('authorName');
    if (!row.genre || !String(row.genre).trim()) missing.push('genre');
    if (!row.summary || !String(row.summary).trim()) missing.push('summary');
    if (!row.cover_url || !/^https:\/\//i.test(String(row.cover_url).trim())) missing.push('coverUrl');
    if (!row.cover_file_id || String(row.cover_file_id).trim().length < 6) missing.push('coverFileId');
    if (!row.cover_media_asset_id || !String(row.cover_media_asset_id).trim()) missing.push('coverMediaAssetId');

    if (missing.length > 0) {
      const err = new Error(`Series cannot be published until required fields are set: ${missing.join(', ')}.`);
      (err as any).statusCode = 400;
      (err as any).code = 'SERIES_NOT_PUBLISHABLE';
      throw err;
    }

    const updatedRes = await dbQuery(
      `UPDATE webtoon_series
       SET status = 'published',
           published_at = COALESCE(published_at, NOW()),
           published_by_user_id = $2,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [cleanSeriesId, cleanActorId],
      client
    );

    await writeAuditLog(
      {
        actorId: cleanActorId,
        action: 'webtoon_series_published',
        targetType: 'webtoon_series',
        targetId: cleanSeriesId,
        metadata: { previousStatus: String(row.status) },
      },
      client
    );

    return getWebtoonSeriesByIdDb(cleanSeriesId, { includeUnpublished: true }, client)
      || mapWebtoonSeriesRow(updatedRes.rows[0]);
  });
}

export async function archiveWebtoonSeriesDb(
  seriesId: string,
  actorUserId: string
): Promise<DomainWebtoonSeries | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanActorId = assertNonEmptyText(actorUserId, 128, 'actorUserId');

  return withTransaction(async (client) => {
    const res = await dbQuery(
      `SELECT id, status FROM webtoon_series WHERE id = $1 FOR UPDATE`,
      [cleanSeriesId],
      client
    );
    const row = res.rows[0];
    if (!row) return null;

    await dbQuery(
      `UPDATE webtoon_series SET status = 'archived', updated_at = NOW() WHERE id = $1`,
      [cleanSeriesId],
      client
    );

    await writeAuditLog(
      {
        actorId: cleanActorId,
        action: 'webtoon_series_archived',
        targetType: 'webtoon_series',
        targetId: cleanSeriesId,
        metadata: { previousStatus: String(row.status) },
      },
      client
    );

    return getWebtoonSeriesByIdDb(cleanSeriesId, { includeUnpublished: true }, client);
  });
}

export async function unpublishWebtoonSeriesDb(
  seriesId: string,
  actorUserId: string
): Promise<DomainWebtoonSeries | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanActorId = assertNonEmptyText(actorUserId, 128, 'actorUserId');

  return withTransaction(async (client) => {
    const res = await dbQuery(
      `SELECT id, status FROM webtoon_series WHERE id = $1 FOR UPDATE`,
      [cleanSeriesId],
      client
    );
    const row = res.rows[0];
    if (!row) return null;

    await dbQuery(
      `UPDATE webtoon_series SET status = 'draft', updated_at = NOW() WHERE id = $1`,
      [cleanSeriesId],
      client
    );

    await writeAuditLog(
      {
        actorId: cleanActorId,
        action: 'webtoon_series_unpublished',
        targetType: 'webtoon_series',
        targetId: cleanSeriesId,
        metadata: { previousStatus: String(row.status) },
      },
      client
    );

    return getWebtoonSeriesByIdDb(cleanSeriesId, { includeUnpublished: true }, client);
  });
}

export async function replaceWebtoonSeriesArtworkDb(
  seriesId: string,
  kind: 'cover' | 'banner',
  next: {
    cdnUrl: string;
    fileId: string;
    ownerId: string;
    objectKey: string;
    mimeType: ChapterPanelMimeType;
    sizeBytes: number;
    width?: number | null;
    height?: number | null;
    folderPath?: string | null;
    sha256?: string | null;
  },
  options: { requestedBy?: string | null; enqueueOutbox?: boolean } = {}
): Promise<{
  series: DomainWebtoonSeries;
  replacedFileId: string | null;
  queuedOutboxJobs: DomainImageKitDeletionJob[];
} | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cdnUrl = assertHttpsUrl(next.cdnUrl, false, 'cdnUrl');
  const fileId = assertFileId(next.fileId, true, 'fileId');
  const ownerId = assertNonEmptyText(next.ownerId, 128, 'ownerId');
  const objectKey = assertNonEmptyText(next.objectKey, 512, 'objectKey');
  const mimeType = assertPanelMimeType(next.mimeType);
  const sizeBytes = assertPositiveInt(next.sizeBytes, 'sizeBytes');
  const width = assertOptionalPositiveInt(next.width, 'width');
  const height = assertOptionalPositiveInt(next.height, 'height');
  const purpose = kind === 'cover' ? 'webtoon_cover' : 'webtoon_banner';
  const enqueueOutbox = options.enqueueOutbox !== false;
  const requestedBy = options.requestedBy ?? ownerId;

  return withTransaction(async (client) => {
    const existingRes = await dbQuery(
      `SELECT cover_file_id, cover_media_asset_id, banner_file_id, banner_media_asset_id
       FROM webtoon_series
       WHERE id = $1
       FOR UPDATE`,
      [cleanSeriesId],
      client
    );
    const existing = existingRes.rows[0];
    if (!existing) return null;

    const oldFileId =
      kind === 'cover'
        ? (existing.cover_file_id ? String(existing.cover_file_id) : null)
        : (existing.banner_file_id ? String(existing.banner_file_id) : null);
    const oldMediaAssetId =
      kind === 'cover'
        ? (existing.cover_media_asset_id ? String(existing.cover_media_asset_id) : null)
        : (existing.banner_media_asset_id ? String(existing.banner_media_asset_id) : null);

    // Hold sorted advisory locks on both old and new file IDs until COMMIT
    await acquireImageKitFileAdvisoryLocksDb(client, [oldFileId, fileId]);

    await assertImageKitFileIdExclusiveDb(client, fileId, {
      kind: kind === 'cover' ? 'series_cover' : 'series_banner',
      seriesId: cleanSeriesId,
      allowedMediaAssetId: oldFileId === fileId ? oldMediaAssetId : null,
      expectedObjectKey: objectKey,
    });

    const asset = await recordMediaAssetDb(
      {
        ownerId,
        objectKey,
        visibility: 'public',
        purpose,
        mimeType,
        sizeBytes,
        width,
        height,
        provider: 'imagekit',
        externalFileId: fileId,
        cdnUrl,
        folderPath: next.folderPath ?? null,
        sha256: next.sha256 ?? null,
        seriesId: cleanSeriesId,
      },
      client
    );

    const urlCol = kind === 'cover' ? 'cover_url' : 'banner_url';
    const fileCol = kind === 'cover' ? 'cover_file_id' : 'banner_file_id';
    const assetCol = kind === 'cover' ? 'cover_media_asset_id' : 'banner_media_asset_id';

    const updatedRes = await dbQuery(
      `UPDATE webtoon_series
       SET ${urlCol} = $1, ${fileCol} = $2, ${assetCol} = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [cdnUrl, fileId, asset.id, cleanSeriesId],
      client
    );

    if ((oldFileId && oldFileId !== fileId) || (oldMediaAssetId && oldMediaAssetId !== asset.id)) {
      await deleteScopedMediaAssetIfUnreferencedDb(client, {
        assetId: oldMediaAssetId && oldMediaAssetId !== asset.id ? oldMediaAssetId : null,
        externalFileId: oldFileId && oldFileId !== fileId ? oldFileId : null,
        seriesId: cleanSeriesId,
        chapterId: null,
        purpose,
      });
    }

    const unreferenced =
      oldFileId && oldFileId !== fileId
        ? await filterUnreferencedImageKitFileIdsDb(client, [oldFileId])
        : [];

    const queuedOutboxJobs =
      enqueueOutbox && unreferenced.length > 0
        ? await enqueueImageKitDeletionsDb(
            client,
            unreferenced.map((fid) => ({
              fileId: fid,
              reason: `replaced_series_${kind}`,
              seriesId: cleanSeriesId,
              requestedBy,
            }))
          )
        : [];

    await writeAuditLog(
      {
        actorId: requestedBy,
        action: kind === 'cover' ? 'webtoon_series_cover_updated' : 'webtoon_series_banner_updated',
        targetType: 'webtoon_series',
        targetId: cleanSeriesId,
        metadata: {
          newFileId: fileId,
          replacedFileId: unreferenced[0] ?? null,
          queuedDeletionCount: queuedOutboxJobs.length,
        },
      },
      client
    );

    return {
      series: mapWebtoonSeriesRow(updatedRes.rows[0]),
      replacedFileId: unreferenced[0] ?? null,
      queuedOutboxJobs,
    };
  });
}

export async function clearWebtoonSeriesBannerDb(
  seriesId: string,
  options: { requestedBy?: string | null; enqueueOutbox?: boolean } = {}
): Promise<{
  series: DomainWebtoonSeries;
  clearedFileId: string | null;
  queuedOutboxJobs: DomainImageKitDeletionJob[];
} | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const enqueueOutbox = options.enqueueOutbox !== false;
  const requestedBy = options.requestedBy ?? null;

  return withTransaction(async (client) => {
    const existingRes = await dbQuery(
      `SELECT banner_file_id, banner_media_asset_id
       FROM webtoon_series
       WHERE id = $1
       FOR UPDATE`,
      [cleanSeriesId],
      client
    );
    const existing = existingRes.rows[0];
    if (!existing) return null;

    const oldFileId = existing.banner_file_id ? String(existing.banner_file_id) : null;
    const oldMediaAssetId = existing.banner_media_asset_id
      ? String(existing.banner_media_asset_id)
      : null;

    if (oldFileId) {
      await acquireImageKitFileAdvisoryLocksDb(client, [oldFileId]);
    }

    const updatedRes = await dbQuery(
      `UPDATE webtoon_series
       SET banner_url = '', banner_file_id = NULL, banner_media_asset_id = NULL, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [cleanSeriesId],
      client
    );

    if (oldFileId || oldMediaAssetId) {
      await deleteScopedMediaAssetIfUnreferencedDb(client, {
        assetId: oldMediaAssetId,
        externalFileId: oldFileId,
        seriesId: cleanSeriesId,
        chapterId: null,
        purpose: 'webtoon_banner',
      });
    }

    const unreferenced = oldFileId
      ? await filterUnreferencedImageKitFileIdsDb(client, [oldFileId])
      : [];

    const queuedOutboxJobs =
      enqueueOutbox && unreferenced.length > 0
        ? await enqueueImageKitDeletionsDb(
            client,
            unreferenced.map((fid) => ({
              fileId: fid,
              reason: 'cleared_series_banner',
              seriesId: cleanSeriesId,
              requestedBy,
            }))
          )
        : [];

    await writeAuditLog(
      {
        actorId: requestedBy,
        action: 'webtoon_series_banner_cleared',
        targetType: 'webtoon_series',
        targetId: cleanSeriesId,
        metadata: {
          clearedFileId: unreferenced[0] ?? null,
          queuedDeletionCount: queuedOutboxJobs.length,
        },
      },
      client
    );

    return {
      series: mapWebtoonSeriesRow(updatedRes.rows[0]),
      clearedFileId: unreferenced[0] ?? null,
      queuedOutboxJobs,
    };
  });
}

export async function deleteWebtoonSeriesDb(
  seriesId: string,
  options: { requestedBy?: string | null; enqueueOutbox?: boolean } = {}
): Promise<{
  deleted: boolean;
  fileIdsToDelete: string[];
  queuedOutboxJobs: DomainImageKitDeletionJob[];
}> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const enqueueOutbox = options.enqueueOutbox !== false;
  const requestedBy = options.requestedBy ?? null;
  return withTransaction(async (client) => {
    const seriesRes = await dbQuery(
      `SELECT cover_file_id, banner_file_id FROM webtoon_series WHERE id = $1 FOR UPDATE`,
      [cleanSeriesId],
      client
    );
    const seriesRow = seriesRes.rows[0];
    if (!seriesRow) {
      return { deleted: false, fileIdsToDelete: [], queuedOutboxJobs: [] };
    }

    const chapterThumbsRes = await dbQuery(
      `SELECT thumbnail_file_id
       FROM webtoon_chapters
       WHERE series_id = $1
       ORDER BY episode_number ASC
       FOR UPDATE`,
      [cleanSeriesId],
      client
    );
    const panelFilesRes = await dbQuery(
      `SELECT imagekit_file_id
       FROM webtoon_chapter_panels
       WHERE series_id = $1
       ORDER BY chapter_id ASC, panel_order ASC
       FOR UPDATE`,
      [cleanSeriesId],
      client
    );
    const extraAssetsRes = await dbQuery(
      `SELECT external_file_id
       FROM media_assets
       WHERE series_id = $1 AND provider = 'imagekit' AND external_file_id IS NOT NULL`,
      [cleanSeriesId],
      client
    );

    const fileIdSet = new Set<string>();
    if (seriesRow.cover_file_id) fileIdSet.add(String(seriesRow.cover_file_id));
    if (seriesRow.banner_file_id) fileIdSet.add(String(seriesRow.banner_file_id));
    for (const r of chapterThumbsRes.rows) {
      if (r.thumbnail_file_id) fileIdSet.add(String(r.thumbnail_file_id));
    }
    for (const r of panelFilesRes.rows) {
      if (r.imagekit_file_id) fileIdSet.add(String(r.imagekit_file_id));
    }
    for (const r of extraAssetsRes.rows) {
      if (r.external_file_id) fileIdSet.add(String(r.external_file_id));
    }

    // Lock all candidate file IDs in sorted "C" order AFTER row locks and BEFORE delete/unreferenced check
    await acquireImageKitFileAdvisoryLocksDb(client, Array.from(fileIdSet));

    await dbQuery(`DELETE FROM webtoon_series WHERE id = $1`, [cleanSeriesId], client);
    await dbQuery(
      `DELETE FROM media_assets m
       WHERE m.series_id = $1
         AND NOT EXISTS (SELECT 1 FROM webtoon_series s WHERE s.cover_media_asset_id = m.id OR s.banner_media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapters c WHERE c.thumbnail_media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapter_panels p WHERE p.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM messages msg WHERE msg.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM stories st WHERE st.media_asset_id = m.id)
         AND (
           m.external_file_id IS NULL
           OR (
             NOT EXISTS (SELECT 1 FROM webtoon_series s2 WHERE s2.cover_file_id = m.external_file_id OR s2.banner_file_id = m.external_file_id)
             AND NOT EXISTS (SELECT 1 FROM webtoon_chapters c2 WHERE c2.thumbnail_file_id = m.external_file_id)
             AND NOT EXISTS (SELECT 1 FROM webtoon_chapter_panels p2 WHERE p2.imagekit_file_id = m.external_file_id)
           )
         )`,
      [cleanSeriesId],
      client
    );

    const fileIdsToDelete = await filterUnreferencedImageKitFileIdsDb(client, Array.from(fileIdSet));
    const queuedOutboxJobs =
      enqueueOutbox && fileIdsToDelete.length > 0
        ? await enqueueImageKitDeletionsDb(
            client,
            fileIdsToDelete.map((fid) => ({
              fileId: fid,
              reason: 'deleted_series',
              seriesId: cleanSeriesId,
              requestedBy,
            }))
          )
        : [];

    await writeAuditLog(
      {
        actorId: requestedBy,
        action: 'webtoon_series_deleted',
        targetType: 'webtoon_series',
        targetId: cleanSeriesId,
        metadata: { queuedDeletionCount: queuedOutboxJobs.length },
      },
      client
    );

    return {
      deleted: true,
      fileIdsToDelete,
      queuedOutboxJobs,
    };
  });
}

export async function listChaptersForSeriesDb(
  seriesId: string,
  options: { includeUnpublished?: boolean } = {},
  client?: Queryable
): Promise<DomainWebtoonChapter[]> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const chapterFilter = options.includeUnpublished
    ? ''
    : `AND c.status = 'published' AND s.status = 'published' AND EXISTS (SELECT 1 FROM webtoon_chapter_panels p2 WHERE p2.series_id = c.series_id AND p2.chapter_id = c.id)`;
  const res = await dbQuery(
    `SELECT
       c.*,
       (SELECT COUNT(*) FROM webtoon_chapter_panels p WHERE p.series_id = c.series_id AND p.chapter_id = c.id) AS panel_count
     FROM webtoon_chapters c
     INNER JOIN webtoon_series s ON s.id = c.series_id
     WHERE c.series_id = $1 ${chapterFilter}
     ORDER BY c.episode_number ASC, c.created_at ASC`,
    [cleanSeriesId],
    client
  );
  return res.rows.map(mapWebtoonChapterRow);
}

export async function getWebtoonChapterByIdDb(
  seriesId: string,
  chapterId: string,
  options: { includeUnpublished?: boolean } = {},
  client?: Queryable
): Promise<DomainWebtoonChapter | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanChapterId = assertCatalogSlugId(chapterId, 'chapterId');
  const statusFilter = options.includeUnpublished
    ? ''
    : `AND c.status = 'published' AND s.status = 'published' AND EXISTS (SELECT 1 FROM webtoon_chapter_panels p2 WHERE p2.series_id = c.series_id AND p2.chapter_id = c.id)`;
  const res = await dbQuery(
    `SELECT
       c.*,
       (SELECT COUNT(*) FROM webtoon_chapter_panels p WHERE p.series_id = c.series_id AND p.chapter_id = c.id) AS panel_count
     FROM webtoon_chapters c
     INNER JOIN webtoon_series s ON s.id = c.series_id
     WHERE c.series_id = $1 AND c.id = $2 ${statusFilter}
     LIMIT 1`,
    [cleanSeriesId, cleanChapterId],
    client
  );
  return res.rows[0] ? mapWebtoonChapterRow(res.rows[0]) : null;
}

export async function createWebtoonChapterDb(input: {
  id: string;
  seriesId: string;
  episodeNumber: number;
  title: string;
  thumbnailUrl?: string;
  thumbnailFileId?: string | null;
  thumbnailMediaAssetId?: string | null;
  isFree?: boolean;
  status?: WebtoonChapterStatus;
  actorUserId?: string | null;
}): Promise<DomainWebtoonChapter> {
  const chapterId = assertCatalogSlugId(input.id, 'chapterId');
  const seriesId = assertCatalogSlugId(input.seriesId, 'seriesId');
  const episodeNumber = assertPositiveInt(input.episodeNumber, 'episodeNumber');
  const title = assertNonEmptyText(input.title, 180, 'title');
  const thumbnailUrl = assertHttpsUrl(input.thumbnailUrl ?? '', true, 'thumbnailUrl');
  const thumbnailFileId = assertFileId(input.thumbnailFileId, false, 'thumbnailFileId');
  const thumbnailMediaAssetId = input.thumbnailMediaAssetId
    ? assertNonEmptyText(input.thumbnailMediaAssetId, 128, 'thumbnailMediaAssetId')
    : null;
  if (thumbnailFileId && !thumbnailUrl) {
    throw new Error('thumbnailUrl is required when thumbnailFileId is provided.');
  }
  if (thumbnailMediaAssetId && !thumbnailFileId) {
    throw new Error('thumbnailFileId is required when thumbnailMediaAssetId is provided.');
  }
  const requestedStatus = assertChapterStatus(input.status || 'draft');
  if (requestedStatus === 'published') {
    throw new Error('Cannot publish a chapter with zero uploaded panels.');
  }

  return withTransaction(async (client) => {
    const seriesCheck = await dbQuery(
      `SELECT id FROM webtoon_series WHERE id = $1 FOR SHARE`,
      [seriesId],
      client
    );
    if (!seriesCheck.rows[0]) {
      throw new Error('Target webtoon series not found.');
    }

    if (thumbnailFileId) {
      await acquireImageKitFileAdvisoryLocksDb(client, [thumbnailFileId]);
      await assertImageKitFileIdExclusiveDb(client, thumbnailFileId, {
        kind: 'chapter_thumbnail',
        seriesId,
        chapterId,
        allowedMediaAssetId: thumbnailMediaAssetId,
        requireMediaAssetIdWhenTracked: true,
      });
    }

    if (thumbnailMediaAssetId) {
      const attachThumbRes = await dbQuery<{ id: string }>(
        `UPDATE media_assets
         SET series_id = $1,
             chapter_id = $2,
             updated_at = NOW()
         WHERE id = $3
           AND provider = 'imagekit'
           AND purpose = 'chapter_thumbnail'
           AND external_file_id = $4
           AND (series_id IS NULL OR series_id = $1)
           AND (chapter_id IS NULL OR chapter_id = $2)
         RETURNING id`,
        [seriesId, chapterId, thumbnailMediaAssetId, thumbnailFileId],
        client
      );
      if (!attachThumbRes.rows[0]) {
        throw new Error(
          `Thumbnail media asset "${thumbnailMediaAssetId}" could not be bound exclusively to chapter "${chapterId}".`
        );
      }
    }

    const res = await dbQuery(
      `INSERT INTO webtoon_chapters (
         id, series_id, episode_number, title,
         thumbnail_url, thumbnail_file_id, thumbnail_media_asset_id,
         is_free, status, published_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL)
       RETURNING *`,
      [
        chapterId,
        seriesId,
        episodeNumber,
        title,
        thumbnailUrl,
        thumbnailFileId,
        thumbnailMediaAssetId,
        input.isFree !== false,
        'draft',
      ],
      client
    );

    const created = mapWebtoonChapterRow(res.rows[0]);
    await writeAuditLog(
      {
        actorId: input.actorUserId ?? null,
        action: 'webtoon_chapter_created',
        targetType: 'webtoon_chapter',
        targetId: created.id,
        metadata: {
          seriesId: created.seriesId,
          episodeNumber: created.episodeNumber,
          status: created.status,
        },
      },
      client
    );

    return created;
  });
}

export async function updateWebtoonChapterDb(
  seriesId: string,
  chapterId: string,
  updates: {
    episodeNumber?: number;
    title?: string;
    isFree?: boolean;
    status?: WebtoonChapterStatus;
  },
  options: { actorUserId?: string | null; auditFields?: string[] } = {}
): Promise<DomainWebtoonChapter | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanChapterId = assertCatalogSlugId(chapterId, 'chapterId');
  const validatedEpisodeNumber =
    updates.episodeNumber !== undefined ? assertPositiveInt(updates.episodeNumber, 'episodeNumber') : undefined;
  const validatedTitle = updates.title !== undefined ? assertNonEmptyText(updates.title, 180, 'title') : undefined;
  const validatedStatus = updates.status !== undefined ? assertChapterStatus(updates.status) : undefined;

  return withTransaction(async (client) => {
    const existingRes = await dbQuery(
      `SELECT id FROM webtoon_chapters WHERE series_id = $1 AND id = $2 FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    if (!existingRes.rows[0]) return null;

    if (validatedStatus === 'published') {
      const panelCountRes = await dbQuery(
        `SELECT COUNT(*)::int AS cnt FROM webtoon_chapter_panels WHERE series_id = $1 AND chapter_id = $2`,
        [cleanSeriesId, cleanChapterId],
        client
      );
      if (Number(panelCountRes.rows[0]?.cnt || 0) < 1) {
        throw new Error('Cannot publish a chapter with zero uploaded panels.');
      }
    }

    const sets: string[] = [];
    const values: any[] = [];

    if (validatedEpisodeNumber !== undefined) {
      values.push(validatedEpisodeNumber);
      sets.push(`episode_number = $${values.length}`);
    }
    if (validatedTitle !== undefined) {
      values.push(validatedTitle);
      sets.push(`title = $${values.length}`);
    }
    if (updates.isFree !== undefined) {
      values.push(Boolean(updates.isFree));
      sets.push(`is_free = $${values.length}`);
    }
    if (validatedStatus !== undefined) {
      if (validatedStatus === 'published') {
        throw new Error('Use publishWebtoonChapterDb to publish a webtoon chapter.');
      }
      values.push(validatedStatus);
      sets.push(`status = $${values.length}`);
      // Preserve historical published_at when moving chapter back to 'draft'
    }

    if (sets.length === 0) {
      const existing = await getWebtoonChapterByIdDb(
        cleanSeriesId,
        cleanChapterId,
        { includeUnpublished: true },
        client
      );
      if (existing) {
        await writeAuditLog(
          {
            actorId: options.actorUserId ?? null,
            action: 'webtoon_chapter_updated',
            targetType: 'webtoon_chapter',
            targetId: existing.id,
            metadata: {
              seriesId: existing.seriesId,
              fields: (options.auditFields ?? Object.keys(updates)).slice(0, 20),
            },
          },
          client
        );
      }
      return existing;
    }

    sets.push('updated_at = NOW()');
    values.push(cleanSeriesId, cleanChapterId);

    const res = await dbQuery(
      `UPDATE webtoon_chapters
       SET ${sets.join(', ')}
       WHERE series_id = $${values.length - 1} AND id = $${values.length}
       RETURNING *`,
      values,
      client
    );
    if (!res.rows[0]) return null;
    const updated = mapWebtoonChapterRow(res.rows[0]);
    await writeAuditLog(
      {
        actorId: options.actorUserId ?? null,
        action: 'webtoon_chapter_updated',
        targetType: 'webtoon_chapter',
        targetId: updated.id,
        metadata: {
          seriesId: updated.seriesId,
          fields: (options.auditFields ?? Object.keys(updates)).slice(0, 20),
        },
      },
      client
    );
    return updated;
  });
}

export async function publishWebtoonChapterDb(
  seriesId: string,
  chapterId: string,
  actorUserId: string
): Promise<DomainWebtoonChapter | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanChapterId = assertCatalogSlugId(chapterId, 'chapterId');
  const cleanActorId = assertNonEmptyText(actorUserId, 128, 'actorUserId');

  return withTransaction(async (client) => {
    const chRes = await dbQuery(
      `SELECT id, status, title, episode_number FROM webtoon_chapters WHERE series_id = $1 AND id = $2 FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    const ch = chRes.rows[0];
    if (!ch) return null;

    const panelCountRes = await dbQuery(
      `SELECT COUNT(*)::int AS cnt FROM webtoon_chapter_panels WHERE series_id = $1 AND chapter_id = $2`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    const panelCount = Number(panelCountRes.rows[0]?.cnt || 0);
    if (!ch.title || !String(ch.title).trim() || Number(ch.episode_number) < 1 || panelCount < 1) {
      const err = new Error('Cannot publish a chapter without title, valid episode number, and at least 1 uploaded panel.');
      (err as any).statusCode = 400;
      (err as any).code = 'CHAPTER_NOT_PUBLISHABLE';
      throw err;
    }

    await dbQuery(
      `UPDATE webtoon_chapters
       SET status = 'published',
           published_at = COALESCE(published_at, NOW()),
           updated_at = NOW()
       WHERE series_id = $1 AND id = $2`,
      [cleanSeriesId, cleanChapterId],
      client
    );

    await writeAuditLog(
      {
        actorId: cleanActorId,
        action: 'webtoon_chapter_published',
        targetType: 'webtoon_chapter',
        targetId: cleanChapterId,
        metadata: {
          seriesId: cleanSeriesId,
          previousStatus: String(ch.status),
          panelCount,
        },
      },
      client
    );

    return getWebtoonChapterByIdDb(cleanSeriesId, cleanChapterId, { includeUnpublished: true }, client);
  });
}

export async function unpublishWebtoonChapterDb(
  seriesId: string,
  chapterId: string,
  actorUserId: string
): Promise<DomainWebtoonChapter | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanChapterId = assertCatalogSlugId(chapterId, 'chapterId');
  const cleanActorId = assertNonEmptyText(actorUserId, 128, 'actorUserId');

  return withTransaction(async (client) => {
    const chRes = await dbQuery(
      `SELECT id, status FROM webtoon_chapters WHERE series_id = $1 AND id = $2 FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    const ch = chRes.rows[0];
    if (!ch) return null;

    await dbQuery(
      `UPDATE webtoon_chapters SET status = 'draft', updated_at = NOW() WHERE series_id = $1 AND id = $2`,
      [cleanSeriesId, cleanChapterId],
      client
    );

    await writeAuditLog(
      {
        actorId: cleanActorId,
        action: 'webtoon_chapter_unpublished',
        targetType: 'webtoon_chapter',
        targetId: cleanChapterId,
        metadata: { seriesId: cleanSeriesId, previousStatus: String(ch.status) },
      },
      client
    );

    return getWebtoonChapterByIdDb(cleanSeriesId, cleanChapterId, { includeUnpublished: true }, client);
  });
}

export async function replaceWebtoonChapterThumbnailDb(
  seriesId: string,
  chapterId: string,
  next: {
    cdnUrl: string;
    fileId: string;
    ownerId: string;
    objectKey: string;
    mimeType: ChapterPanelMimeType;
    sizeBytes: number;
    width?: number | null;
    height?: number | null;
    folderPath?: string | null;
    sha256?: string | null;
  },
  options: { requestedBy?: string | null; enqueueOutbox?: boolean } = {}
): Promise<{
  chapter: DomainWebtoonChapter;
  replacedFileId: string | null;
  queuedOutboxJobs: DomainImageKitDeletionJob[];
} | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanChapterId = assertCatalogSlugId(chapterId, 'chapterId');
  const cdnUrl = assertHttpsUrl(next.cdnUrl, false, 'cdnUrl');
  const fileId = assertFileId(next.fileId, true, 'fileId');
  const ownerId = assertNonEmptyText(next.ownerId, 128, 'ownerId');
  const objectKey = assertNonEmptyText(next.objectKey, 512, 'objectKey');
  const mimeType = assertPanelMimeType(next.mimeType);
  const sizeBytes = assertPositiveInt(next.sizeBytes, 'sizeBytes');
  const width = assertOptionalPositiveInt(next.width, 'width');
  const height = assertOptionalPositiveInt(next.height, 'height');
  const enqueueOutbox = options.enqueueOutbox !== false;
  const requestedBy = options.requestedBy ?? ownerId;

  return withTransaction(async (client) => {
    const existingRes = await dbQuery(
      `SELECT thumbnail_file_id, thumbnail_media_asset_id
       FROM webtoon_chapters
       WHERE series_id = $1 AND id = $2
       FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    const existing = existingRes.rows[0];
    if (!existing) return null;

    const oldFileId = existing.thumbnail_file_id ? String(existing.thumbnail_file_id) : null;
    const oldMediaAssetId = existing.thumbnail_media_asset_id
      ? String(existing.thumbnail_media_asset_id)
      : null;

    // Hold sorted advisory locks on both old and new file IDs until COMMIT
    await acquireImageKitFileAdvisoryLocksDb(client, [oldFileId, fileId]);

    await assertImageKitFileIdExclusiveDb(client, fileId, {
      kind: 'chapter_thumbnail',
      seriesId: cleanSeriesId,
      chapterId: cleanChapterId,
      allowedMediaAssetId: oldFileId === fileId ? oldMediaAssetId : null,
      expectedObjectKey: objectKey,
    });

    const asset = await recordMediaAssetDb(
      {
        ownerId,
        objectKey,
        visibility: 'public',
        purpose: 'chapter_thumbnail',
        mimeType,
        sizeBytes,
        width,
        height,
        provider: 'imagekit',
        externalFileId: fileId,
        cdnUrl,
        folderPath: next.folderPath ?? null,
        sha256: next.sha256 ?? null,
        seriesId: cleanSeriesId,
        chapterId: cleanChapterId,
      },
      client
    );

    const updatedRes = await dbQuery(
      `UPDATE webtoon_chapters
       SET thumbnail_url = $1, thumbnail_file_id = $2, thumbnail_media_asset_id = $3, updated_at = NOW()
       WHERE series_id = $4 AND id = $5
       RETURNING *`,
      [cdnUrl, fileId, asset.id, cleanSeriesId, cleanChapterId],
      client
    );

    if ((oldFileId && oldFileId !== fileId) || (oldMediaAssetId && oldMediaAssetId !== asset.id)) {
      await deleteScopedMediaAssetIfUnreferencedDb(client, {
        assetId: oldMediaAssetId && oldMediaAssetId !== asset.id ? oldMediaAssetId : null,
        externalFileId: oldFileId && oldFileId !== fileId ? oldFileId : null,
        seriesId: cleanSeriesId,
        chapterId: cleanChapterId,
        purpose: 'chapter_thumbnail',
      });
    }

    const unreferenced =
      oldFileId && oldFileId !== fileId
        ? await filterUnreferencedImageKitFileIdsDb(client, [oldFileId])
        : [];

    const queuedOutboxJobs =
      enqueueOutbox && unreferenced.length > 0
        ? await enqueueImageKitDeletionsDb(
            client,
            unreferenced.map((fid) => ({
              fileId: fid,
              reason: 'replaced_chapter_thumbnail',
              seriesId: cleanSeriesId,
              chapterId: cleanChapterId,
              requestedBy,
            }))
          )
        : [];

    await writeAuditLog(
      {
        actorId: requestedBy,
        action: 'webtoon_chapter_thumbnail_updated',
        targetType: 'webtoon_chapter',
        targetId: cleanChapterId,
        metadata: {
          seriesId: cleanSeriesId,
          newFileId: fileId,
          replacedFileId: unreferenced[0] ?? null,
          queuedDeletionCount: queuedOutboxJobs.length,
        },
      },
      client
    );

    return {
      chapter: mapWebtoonChapterRow(updatedRes.rows[0]),
      replacedFileId: unreferenced[0] ?? null,
      queuedOutboxJobs,
    };
  });
}

export async function clearWebtoonChapterThumbnailDb(
  seriesId: string,
  chapterId: string,
  options: { requestedBy?: string | null; enqueueOutbox?: boolean } = {}
): Promise<{
  chapter: DomainWebtoonChapter;
  clearedFileId: string | null;
  queuedOutboxJobs: DomainImageKitDeletionJob[];
} | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanChapterId = assertCatalogSlugId(chapterId, 'chapterId');
  const enqueueOutbox = options.enqueueOutbox !== false;
  const requestedBy = options.requestedBy ?? null;

  return withTransaction(async (client) => {
    const existingRes = await dbQuery(
      `SELECT thumbnail_file_id, thumbnail_media_asset_id
       FROM webtoon_chapters
       WHERE series_id = $1 AND id = $2
       FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    const existing = existingRes.rows[0];
    if (!existing) return null;

    const oldFileId = existing.thumbnail_file_id ? String(existing.thumbnail_file_id) : null;
    const oldMediaAssetId = existing.thumbnail_media_asset_id
      ? String(existing.thumbnail_media_asset_id)
      : null;

    if (oldFileId) {
      await acquireImageKitFileAdvisoryLocksDb(client, [oldFileId]);
    }

    const updatedRes = await dbQuery(
      `UPDATE webtoon_chapters
       SET thumbnail_url = '', thumbnail_file_id = NULL, thumbnail_media_asset_id = NULL, updated_at = NOW()
       WHERE series_id = $1 AND id = $2
       RETURNING *`,
      [cleanSeriesId, cleanChapterId],
      client
    );

    if (oldFileId || oldMediaAssetId) {
      await deleteScopedMediaAssetIfUnreferencedDb(client, {
        assetId: oldMediaAssetId,
        externalFileId: oldFileId,
        seriesId: cleanSeriesId,
        chapterId: cleanChapterId,
        purpose: 'chapter_thumbnail',
      });
    }

    const unreferenced = oldFileId
      ? await filterUnreferencedImageKitFileIdsDb(client, [oldFileId])
      : [];

    const queuedOutboxJobs =
      enqueueOutbox && unreferenced.length > 0
        ? await enqueueImageKitDeletionsDb(
            client,
            unreferenced.map((fid) => ({
              fileId: fid,
              reason: 'cleared_chapter_thumbnail',
              seriesId: cleanSeriesId,
              chapterId: cleanChapterId,
              requestedBy,
            }))
          )
        : [];

    await writeAuditLog(
      {
        actorId: requestedBy,
        action: 'webtoon_chapter_thumbnail_cleared',
        targetType: 'webtoon_chapter',
        targetId: cleanChapterId,
        metadata: {
          seriesId: cleanSeriesId,
          clearedFileId: unreferenced[0] ?? null,
          queuedDeletionCount: queuedOutboxJobs.length,
        },
      },
      client
    );

    return {
      chapter: mapWebtoonChapterRow(updatedRes.rows[0]),
      clearedFileId: unreferenced[0] ?? null,
      queuedOutboxJobs,
    };
  });
}

export async function deleteWebtoonChapterDb(
  seriesId: string,
  chapterId: string,
  options: { requestedBy?: string | null; enqueueOutbox?: boolean } = {}
): Promise<{
  deleted: boolean;
  fileIdsToDelete: string[];
  queuedOutboxJobs: DomainImageKitDeletionJob[];
}> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanChapterId = assertCatalogSlugId(chapterId, 'chapterId');
  const enqueueOutbox = options.enqueueOutbox !== false;
  const requestedBy = options.requestedBy ?? null;

  return withTransaction(async (client) => {
    // Chapter-first lock ordering matching all panel mutations
    const chRes = await dbQuery(
      `SELECT thumbnail_file_id FROM webtoon_chapters WHERE series_id = $1 AND id = $2 FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    const chRow = chRes.rows[0];
    if (!chRow) {
      return { deleted: false, fileIdsToDelete: [], queuedOutboxJobs: [] };
    }

    const panelFilesRes = await dbQuery(
      `SELECT imagekit_file_id
       FROM webtoon_chapter_panels
       WHERE series_id = $1 AND chapter_id = $2
       ORDER BY panel_order ASC
       FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    const extraAssetsRes = await dbQuery(
      `SELECT external_file_id
       FROM media_assets
       WHERE series_id = $1 AND chapter_id = $2 AND provider = 'imagekit' AND external_file_id IS NOT NULL`,
      [cleanSeriesId, cleanChapterId],
      client
    );

    const fileIdSet = new Set<string>();
    if (chRow.thumbnail_file_id) fileIdSet.add(String(chRow.thumbnail_file_id));
    for (const r of panelFilesRes.rows) {
      if (r.imagekit_file_id) fileIdSet.add(String(r.imagekit_file_id));
    }
    for (const r of extraAssetsRes.rows) {
      if (r.external_file_id) fileIdSet.add(String(r.external_file_id));
    }

    // Lock all candidate file IDs in sorted "C" order AFTER row locks and BEFORE delete/unreferenced check
    await acquireImageKitFileAdvisoryLocksDb(client, Array.from(fileIdSet));

    await dbQuery(
      `DELETE FROM webtoon_chapters WHERE series_id = $1 AND id = $2`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    await dbQuery(
      `DELETE FROM media_assets m
       WHERE m.series_id = $1
         AND m.chapter_id = $2
         AND NOT EXISTS (SELECT 1 FROM webtoon_series s WHERE s.cover_media_asset_id = m.id OR s.banner_media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapters c WHERE c.thumbnail_media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM webtoon_chapter_panels p WHERE p.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM messages msg WHERE msg.media_asset_id = m.id)
         AND NOT EXISTS (SELECT 1 FROM stories st WHERE st.media_asset_id = m.id)
         AND (
           m.external_file_id IS NULL
           OR (
             NOT EXISTS (SELECT 1 FROM webtoon_series s2 WHERE s2.cover_file_id = m.external_file_id OR s2.banner_file_id = m.external_file_id)
             AND NOT EXISTS (SELECT 1 FROM webtoon_chapters c2 WHERE c2.thumbnail_file_id = m.external_file_id)
             AND NOT EXISTS (SELECT 1 FROM webtoon_chapter_panels p2 WHERE p2.imagekit_file_id = m.external_file_id)
           )
         )`,
      [cleanSeriesId, cleanChapterId],
      client
    );

    const fileIdsToDelete = await filterUnreferencedImageKitFileIdsDb(client, Array.from(fileIdSet));
    const queuedOutboxJobs =
      enqueueOutbox && fileIdsToDelete.length > 0
        ? await enqueueImageKitDeletionsDb(
            client,
            fileIdsToDelete.map((fid) => ({
              fileId: fid,
              reason: 'deleted_chapter',
              seriesId: cleanSeriesId,
              chapterId: cleanChapterId,
              requestedBy,
            }))
          )
        : [];

    await writeAuditLog(
      {
        actorId: requestedBy,
        action: 'webtoon_chapter_deleted',
        targetType: 'webtoon_chapter',
        targetId: cleanChapterId,
        metadata: {
          seriesId: cleanSeriesId,
          queuedDeletionCount: queuedOutboxJobs.length,
        },
      },
      client
    );

    return {
      deleted: true,
      fileIdsToDelete,
      queuedOutboxJobs,
    };
  });
}

export async function listChapterPanelsDb(
  seriesId: string,
  chapterId: string,
  options: { includeUnpublished?: boolean } = {},
  client?: Queryable
): Promise<DomainWebtoonChapterPanel[]> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanChapterId = assertCatalogSlugId(chapterId, 'chapterId');
  const statusFilter = options.includeUnpublished
    ? ''
    : `AND c.status = 'published' AND s.status = 'published'`;
  const res = await dbQuery(
    `SELECT p.*
     FROM webtoon_chapter_panels p
     INNER JOIN webtoon_chapters c ON c.id = p.chapter_id AND c.series_id = p.series_id
     INNER JOIN webtoon_series s ON s.id = p.series_id
     WHERE p.series_id = $1 AND p.chapter_id = $2 ${statusFilter}
     ORDER BY p.panel_order ASC, p.created_at ASC`,
    [cleanSeriesId, cleanChapterId],
    client
  );
  return res.rows.map(mapWebtoonChapterPanelRow);
}

export async function addChapterPanelDb(input: {
  id?: string;
  seriesId: string;
  chapterId: string;
  panelOrder?: number | null;
  imagekitFileId: string;
  cdnUrl: string;
  mimeType: ChapterPanelMimeType;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  sha256?: string | null;
  ownerId: string;
  objectKey: string;
  folderPath?: string | null;
  actorUserId?: string | null;
}): Promise<DomainWebtoonChapterPanel> {
  const seriesId = assertCatalogSlugId(input.seriesId, 'seriesId');
  const chapterId = assertCatalogSlugId(input.chapterId, 'chapterId');
  const requestedOrder = assertOptionalPositiveInt(input.panelOrder, 'panelOrder', MAX_CHAPTER_PANELS);
  const imagekitFileId = assertFileId(input.imagekitFileId, true, 'imagekitFileId');
  const cdnUrl = assertHttpsUrl(input.cdnUrl, false, 'cdnUrl');
  const mimeType = assertPanelMimeType(input.mimeType);
  const sizeBytes = assertPositiveInt(input.sizeBytes, 'panel sizeBytes', MAX_CHAPTER_PANEL_BYTES);
  const width = assertOptionalPositiveInt(input.width, 'width');
  const height = assertOptionalPositiveInt(input.height, 'height');
  const ownerId = assertNonEmptyText(input.ownerId, 128, 'ownerId');
  const objectKey = assertNonEmptyText(input.objectKey, 512, 'objectKey');
  const panelId = input.id
    ? assertCatalogSlugId(input.id, 'panelId')
    : `panel-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;

  return withTransaction(async (client) => {
    // 1. Lock parent chapter first (consistent lock order across all panel mutations)
    const chLock = await dbQuery(
      `SELECT id FROM webtoon_chapters WHERE series_id = $1 AND id = $2 FOR UPDATE`,
      [seriesId, chapterId],
      client
    );
    if (!chLock.rows[0]) {
      throw new Error('Target chapter not found for panel upload.');
    }

    // 2. Lock existing chapter panels in deterministic order
    const existingPanelsRes = await dbQuery<{ id: string; panel_order: number }>(
      `SELECT id, panel_order
       FROM webtoon_chapter_panels
       WHERE series_id = $1 AND chapter_id = $2
       ORDER BY panel_order ASC
       FOR UPDATE`,
      [seriesId, chapterId],
      client
    );
    const currentCount = existingPanelsRes.rows.length;
    if (currentCount >= MAX_CHAPTER_PANELS) {
      throw new Error(`Chapter has reached the maximum limit of ${MAX_CHAPTER_PANELS} panels.`);
    }

    // 3. Serialize candidate ImageKit file ID assignment via advisory lock
    await acquireImageKitFileAdvisoryLocksDb(client, [imagekitFileId]);

    await assertImageKitFileIdExclusiveDb(client, imagekitFileId, {
      kind: 'chapter_panel',
      seriesId,
      chapterId,
      panelId,
      expectedObjectKey: objectKey,
    });

    // Transactional insertion strategy: clamp to [1, currentCount + 1] and shift panels >= targetOrder
    // to preserve a strict gap-free 1..N invariant without deferred-constraint commit surprises.
    const targetOrder =
      requestedOrder !== null ? Math.min(requestedOrder, currentCount + 1) : currentCount + 1;

    if (targetOrder <= currentCount) {
      await dbQuery('SET CONSTRAINTS webtoon_chapter_panels_chapter_order_ukey DEFERRED', [], client);
      await dbQuery(
        `UPDATE webtoon_chapter_panels
         SET panel_order = panel_order + 1, updated_at = NOW()
         WHERE series_id = $1 AND chapter_id = $2 AND panel_order >= $3`,
        [seriesId, chapterId, targetOrder],
        client
      );
    }

    const asset = await recordMediaAssetDb(
      {
        ownerId,
        objectKey,
        visibility: 'public',
        purpose: 'chapter_panel',
        mimeType,
        sizeBytes,
        width,
        height,
        provider: 'imagekit',
        externalFileId: imagekitFileId,
        cdnUrl,
        folderPath: input.folderPath ?? null,
        sha256: input.sha256 ?? null,
        seriesId,
        chapterId,
      },
      client
    );

    const res = await dbQuery(
      `INSERT INTO webtoon_chapter_panels (
         id, chapter_id, series_id, panel_order, media_asset_id,
         imagekit_file_id, cdn_url, mime_type, size_bytes, width, height, sha256
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        panelId,
        chapterId,
        seriesId,
        targetOrder,
        asset.id,
        imagekitFileId,
        cdnUrl,
        mimeType,
        sizeBytes,
        width,
        height,
        input.sha256 ?? null,
      ],
      client
    );

    await dbQuery(
      `UPDATE webtoon_chapters SET updated_at = NOW() WHERE series_id = $1 AND id = $2`,
      [seriesId, chapterId],
      client
    );

    const panel = mapWebtoonChapterPanelRow(res.rows[0]);
    await writeAuditLog(
      {
        actorId: input.actorUserId ?? ownerId,
        action: 'webtoon_chapter_panel_added',
        targetType: 'webtoon_chapter_panel',
        targetId: panel.id,
        metadata: {
          seriesId,
          chapterId,
          panelOrder: panel.panelOrder,
          fileId: panel.imagekitFileId,
        },
      },
      client
    );

    return panel;
  });
}

export async function replaceChapterPanelAssetDb(
  seriesId: string,
  chapterId: string,
  panelId: string,
  next: {
    imagekitFileId: string;
    cdnUrl: string;
    mimeType: ChapterPanelMimeType;
    sizeBytes: number;
    width?: number | null;
    height?: number | null;
    sha256?: string | null;
    ownerId: string;
    objectKey: string;
    folderPath?: string | null;
  },
  options: { requestedBy?: string | null; enqueueOutbox?: boolean } = {}
): Promise<{
  panel: DomainWebtoonChapterPanel;
  replacedFileId: string | null;
  queuedOutboxJobs: DomainImageKitDeletionJob[];
} | null> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanChapterId = assertCatalogSlugId(chapterId, 'chapterId');
  const cleanPanelId = assertNonEmptyText(panelId, 128, 'panelId');
  const imagekitFileId = assertFileId(next.imagekitFileId, true, 'imagekitFileId');
  const cdnUrl = assertHttpsUrl(next.cdnUrl, false, 'cdnUrl');
  const mimeType = assertPanelMimeType(next.mimeType);
  const sizeBytes = assertPositiveInt(next.sizeBytes, 'panel sizeBytes', MAX_CHAPTER_PANEL_BYTES);
  const width = assertOptionalPositiveInt(next.width, 'width');
  const height = assertOptionalPositiveInt(next.height, 'height');
  const ownerId = assertNonEmptyText(next.ownerId, 128, 'ownerId');
  const objectKey = assertNonEmptyText(next.objectKey, 512, 'objectKey');
  const enqueueOutbox = options.enqueueOutbox !== false;
  const requestedBy = options.requestedBy ?? ownerId;

  return withTransaction(async (client) => {
    // 1. Lock parent chapter first (consistent lock ordering with add/reorder/delete panel & chapter delete)
    const chLock = await dbQuery(
      `SELECT id FROM webtoon_chapters WHERE series_id = $1 AND id = $2 FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    if (!chLock.rows[0]) return null;

    // 2. Lock target panel row under (series_id, chapter_id, id)
    const existingRes = await dbQuery(
      `SELECT imagekit_file_id, media_asset_id
       FROM webtoon_chapter_panels
       WHERE series_id = $1 AND chapter_id = $2 AND id = $3
       FOR UPDATE`,
      [cleanSeriesId, cleanChapterId, cleanPanelId],
      client
    );
    const existing = existingRes.rows[0];
    if (!existing) return null;

    const oldFileId = existing.imagekit_file_id ? String(existing.imagekit_file_id) : null;
    const oldMediaAssetId = existing.media_asset_id ? String(existing.media_asset_id) : null;

    // 3. Hold sorted advisory locks on both old and new file IDs until COMMIT
    await acquireImageKitFileAdvisoryLocksDb(client, [oldFileId, imagekitFileId]);

    await assertImageKitFileIdExclusiveDb(client, imagekitFileId, {
      kind: 'chapter_panel',
      seriesId: cleanSeriesId,
      chapterId: cleanChapterId,
      panelId: cleanPanelId,
      allowedMediaAssetId: oldFileId === imagekitFileId ? oldMediaAssetId : null,
      expectedObjectKey: objectKey,
    });

    const asset = await recordMediaAssetDb(
      {
        ownerId,
        objectKey,
        visibility: 'public',
        purpose: 'chapter_panel',
        mimeType,
        sizeBytes,
        width,
        height,
        provider: 'imagekit',
        externalFileId: imagekitFileId,
        cdnUrl,
        folderPath: next.folderPath ?? null,
        sha256: next.sha256 ?? null,
        seriesId: cleanSeriesId,
        chapterId: cleanChapterId,
      },
      client
    );

    const updatedRes = await dbQuery(
      `UPDATE webtoon_chapter_panels
       SET media_asset_id = $1,
           imagekit_file_id = $2,
           cdn_url = $3,
           mime_type = $4,
           size_bytes = $5,
           width = $6,
           height = $7,
           sha256 = $8,
           updated_at = NOW()
       WHERE series_id = $9 AND chapter_id = $10 AND id = $11
       RETURNING *`,
      [
        asset.id,
        imagekitFileId,
        cdnUrl,
        mimeType,
        sizeBytes,
        width,
        height,
        next.sha256 ?? null,
        cleanSeriesId,
        cleanChapterId,
        cleanPanelId,
      ],
      client
    );

    if ((oldFileId && oldFileId !== imagekitFileId) || (oldMediaAssetId && oldMediaAssetId !== asset.id)) {
      await deleteScopedMediaAssetIfUnreferencedDb(client, {
        assetId: oldMediaAssetId && oldMediaAssetId !== asset.id ? oldMediaAssetId : null,
        externalFileId: oldFileId && oldFileId !== imagekitFileId ? oldFileId : null,
        seriesId: cleanSeriesId,
        chapterId: cleanChapterId,
        purpose: 'chapter_panel',
      });
    }

    await dbQuery(
      `UPDATE webtoon_chapters SET updated_at = NOW() WHERE series_id = $1 AND id = $2`,
      [cleanSeriesId, cleanChapterId],
      client
    );

    const unreferenced =
      oldFileId && oldFileId !== imagekitFileId
        ? await filterUnreferencedImageKitFileIdsDb(client, [oldFileId])
        : [];

    const queuedOutboxJobs =
      enqueueOutbox && unreferenced.length > 0
        ? await enqueueImageKitDeletionsDb(
            client,
            unreferenced.map((fid) => ({
              fileId: fid,
              reason: 'replaced_chapter_panel',
              seriesId: cleanSeriesId,
              chapterId: cleanChapterId,
              requestedBy,
            }))
          )
        : [];

    await writeAuditLog(
      {
        actorId: requestedBy,
        action: 'webtoon_chapter_panel_replaced',
        targetType: 'webtoon_chapter_panel',
        targetId: cleanPanelId,
        metadata: {
          seriesId: cleanSeriesId,
          chapterId: cleanChapterId,
          newFileId: imagekitFileId,
          replacedFileId: unreferenced[0] ?? null,
          queuedDeletionCount: queuedOutboxJobs.length,
        },
      },
      client
    );

    return {
      panel: mapWebtoonChapterPanelRow(updatedRes.rows[0]),
      replacedFileId: unreferenced[0] ?? null,
      queuedOutboxJobs,
    };
  });
}

export async function reorderChapterPanelsDb(
  seriesId: string,
  chapterId: string,
  orderedPanelIds: string[],
  options: { actorUserId?: string | null } = {}
): Promise<DomainWebtoonChapterPanel[]> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanChapterId = assertCatalogSlugId(chapterId, 'chapterId');
  if (!Array.isArray(orderedPanelIds)) {
    throw new Error('orderedPanelIds must be an array.');
  }
  if (orderedPanelIds.length > MAX_CHAPTER_PANELS) {
    throw new Error(`orderedPanelIds cannot exceed ${MAX_CHAPTER_PANELS} panels.`);
  }
  for (const pid of orderedPanelIds) {
    if (typeof pid !== 'string' || !pid.trim()) {
      throw new Error('orderedPanelIds must contain non-empty panel IDs.');
    }
  }

  return withTransaction(async (client) => {
    const chLock = await dbQuery(
      `SELECT id FROM webtoon_chapters WHERE series_id = $1 AND id = $2 FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    if (!chLock.rows[0]) {
      throw new Error('Target chapter not found for panel reorder.');
    }

    const existingRes = await dbQuery<{ id: string }>(
      `SELECT id FROM webtoon_chapter_panels WHERE series_id = $1 AND chapter_id = $2 ORDER BY panel_order ASC FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    const existingIds = existingRes.rows.map((r) => String(r.id));
    if (existingIds.length !== orderedPanelIds.length) {
      throw new Error('orderedPanelIds must include every panel in the chapter.');
    }
    const existingSet = new Set(existingIds);
    const seen = new Set<string>();
    for (const pid of orderedPanelIds) {
      if (!existingSet.has(pid) || seen.has(pid)) {
        throw new Error('orderedPanelIds must be an exact permutation of chapter panel IDs.');
      }
      seen.add(pid);
    }

    if (orderedPanelIds.length > 0) {
      await dbQuery('SET CONSTRAINTS webtoon_chapter_panels_chapter_order_ukey DEFERRED', [], client);
      const orders = orderedPanelIds.map((_, idx) => idx + 1);
      await dbQuery(
        `UPDATE webtoon_chapter_panels AS p
         SET panel_order = v.new_order, updated_at = NOW()
         FROM UNNEST($1::text[], $2::int[]) AS v(panel_id, new_order)
         WHERE p.series_id = $3 AND p.chapter_id = $4 AND p.id = v.panel_id`,
        [orderedPanelIds, orders, cleanSeriesId, cleanChapterId],
        client
      );
      await dbQuery(
        `UPDATE webtoon_chapters SET updated_at = NOW() WHERE series_id = $1 AND id = $2`,
        [cleanSeriesId, cleanChapterId],
        client
      );
    }

    const panels = await listChapterPanelsDb(cleanSeriesId, cleanChapterId, { includeUnpublished: true }, client);
    await writeAuditLog(
      {
        actorId: options.actorUserId ?? null,
        action: 'webtoon_chapter_panels_reordered',
        targetType: 'webtoon_chapter',
        targetId: cleanChapterId,
        metadata: { seriesId: cleanSeriesId, count: panels.length },
      },
      client
    );

    return panels;
  });
}

export async function deleteChapterPanelDb(
  seriesId: string,
  chapterId: string,
  panelId: string,
  options: { requestedBy?: string | null; enqueueOutbox?: boolean } = {}
): Promise<{
  deleted: boolean;
  deletedFileId: string | null;
  queuedOutboxJobs: DomainImageKitDeletionJob[];
  panels: DomainWebtoonChapterPanel[];
}> {
  const cleanSeriesId = assertCatalogSlugId(seriesId, 'seriesId');
  const cleanChapterId = assertCatalogSlugId(chapterId, 'chapterId');
  const cleanPanelId = assertNonEmptyText(panelId, 128, 'panelId');
  const enqueueOutbox = options.enqueueOutbox !== false;
  const requestedBy = options.requestedBy ?? null;

  return withTransaction(async (client) => {
    // 1. Lock parent chapter first (consistent lock ordering)
    const chLock = await dbQuery<{ id: string; status: WebtoonChapterStatus }>(
      `SELECT id, status FROM webtoon_chapters WHERE series_id = $1 AND id = $2 FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    const chRow = chLock.rows[0];
    if (!chRow) {
      return { deleted: false, deletedFileId: null, queuedOutboxJobs: [], panels: [] };
    }

    // 2. Lock chapter panels in deterministic order before deleting
    const lockedPanelsRes = await dbQuery<{
      id: string;
      imagekit_file_id: string | null;
      media_asset_id: string | null;
    }>(
      `SELECT id, imagekit_file_id, media_asset_id
       FROM webtoon_chapter_panels
       WHERE series_id = $1 AND chapter_id = $2
       ORDER BY panel_order ASC
       FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    const targetPanel = lockedPanelsRes.rows.find((r) => String(r.id) === cleanPanelId);
    if (!targetPanel) {
      const current = await listChapterPanelsDb(cleanSeriesId, cleanChapterId, { includeUnpublished: true }, client);
      return { deleted: false, deletedFileId: null, queuedOutboxJobs: [], panels: current };
    }

    // 3. Acquire advisory lock on target file ID BEFORE delete and unreferenced check, holding until COMMIT
    if (targetPanel.imagekit_file_id) {
      await acquireImageKitFileAdvisoryLocksDb(client, [String(targetPanel.imagekit_file_id)]);
    }

    const delRes = await dbQuery<{ imagekit_file_id: string | null; media_asset_id: string | null }>(
      `DELETE FROM webtoon_chapter_panels
       WHERE series_id = $1 AND chapter_id = $2 AND id = $3
       RETURNING imagekit_file_id, media_asset_id`,
      [cleanSeriesId, cleanChapterId, cleanPanelId],
      client
    );
    const deletedRow = delRes.rows[0];
    if (!deletedRow) {
      const current = await listChapterPanelsDb(cleanSeriesId, cleanChapterId, { includeUnpublished: true }, client);
      return { deleted: false, deletedFileId: null, queuedOutboxJobs: [], panels: current };
    }

    const deletedFileId = deletedRow.imagekit_file_id ? String(deletedRow.imagekit_file_id) : null;
    const deletedMediaAssetId = deletedRow.media_asset_id ? String(deletedRow.media_asset_id) : null;

    // Re-compact remaining panel_order sequentially (1..N) inside deferred constraint
    const remainingRes = await dbQuery<{ id: string }>(
      `SELECT id FROM webtoon_chapter_panels WHERE series_id = $1 AND chapter_id = $2 ORDER BY panel_order ASC FOR UPDATE`,
      [cleanSeriesId, cleanChapterId],
      client
    );
    if (remainingRes.rows.length > 0) {
      await dbQuery('SET CONSTRAINTS webtoon_chapter_panels_chapter_order_ukey DEFERRED', [], client);
      const ids = remainingRes.rows.map((r) => String(r.id));
      const orders = ids.map((_, idx) => idx + 1);
      await dbQuery(
        `UPDATE webtoon_chapter_panels AS p
         SET panel_order = v.new_order, updated_at = NOW()
         FROM UNNEST($1::text[], $2::int[]) AS v(panel_id, new_order)
         WHERE p.series_id = $3 AND p.chapter_id = $4 AND p.id = v.panel_id`,
        [ids, orders, cleanSeriesId, cleanChapterId],
        client
      );
    }

    await deleteScopedMediaAssetIfUnreferencedDb(client, {
      assetId: deletedMediaAssetId,
      externalFileId: deletedFileId,
      seriesId: cleanSeriesId,
      chapterId: cleanChapterId,
      purpose: 'chapter_panel',
    });

    // Enforce >= 1 panel invariant if the last panel of a published chapter is deleted (preserving published_at)
    const autoDemoted = remainingRes.rows.length === 0 && chRow.status === 'published';
    if (autoDemoted) {
      await dbQuery(
        `UPDATE webtoon_chapters SET status = 'draft', updated_at = NOW() WHERE series_id = $1 AND id = $2`,
        [cleanSeriesId, cleanChapterId],
        client
      );
    } else {
      await dbQuery(
        `UPDATE webtoon_chapters SET updated_at = NOW() WHERE series_id = $1 AND id = $2`,
        [cleanSeriesId, cleanChapterId],
        client
      );
    }

    const unreferenced = deletedFileId
      ? await filterUnreferencedImageKitFileIdsDb(client, [deletedFileId])
      : [];

    const queuedOutboxJobs =
      enqueueOutbox && unreferenced.length > 0
        ? await enqueueImageKitDeletionsDb(
            client,
            unreferenced.map((fid) => ({
              fileId: fid,
              reason: 'deleted_chapter_panel',
              seriesId: cleanSeriesId,
              chapterId: cleanChapterId,
              requestedBy,
            }))
          )
        : [];

    await writeAuditLog(
      {
        actorId: requestedBy,
        action: 'webtoon_chapter_panel_deleted',
        targetType: 'webtoon_chapter_panel',
        targetId: cleanPanelId,
        metadata: {
          seriesId: cleanSeriesId,
          chapterId: cleanChapterId,
          deletedFileId: unreferenced[0] ?? null,
          autoDemotedChapterToDraft: autoDemoted,
          queuedDeletionCount: queuedOutboxJobs.length,
        },
      },
      client
    );

    const panels = await listChapterPanelsDb(cleanSeriesId, cleanChapterId, { includeUnpublished: true }, client);
    return {
      deleted: true,
      deletedFileId: unreferenced[0] ?? null,
      queuedOutboxJobs,
      panels,
    };
  });
}

// ================= IMAGEKIT DELETION OUTBOX (STAGE 3B / MIGRATION 005) =================

export type ImageKitOutboxStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'cancelled'
  | 'failed'
  | 'dead_letter';

const ALLOWED_OUTBOX_STATUSES = new Set<ImageKitOutboxStatus>([
  'pending',
  'processing',
  'completed',
  'cancelled',
  'failed',
  'dead_letter',
]);

export interface DomainImageKitDeletionJob {
  id: string;
  fileId: string;
  reason: string;
  seriesId: string | null;
  chapterId: string | null;
  requestedBy: string | null;
  status: ImageKitOutboxStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: number;
  lockedUntil: number | null;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export interface ClaimedImageKitDeletionJob extends DomainImageKitDeletionJob {
  leaseToken: string;
}

function mapImageKitDeletionJobRow(r: any): DomainImageKitDeletionJob {
  return {
    id: String(r.id),
    fileId: String(r.file_id),
    reason: String(r.reason),
    seriesId: r.series_id ? String(r.series_id) : null,
    chapterId: r.chapter_id ? String(r.chapter_id) : null,
    requestedBy: r.requested_by ? String(r.requested_by) : null,
    status: String(r.status) as ImageKitOutboxStatus,
    attempts: Number(r.attempts || 0),
    maxAttempts: Number(r.max_attempts || 8),
    nextAttemptAt: toMs(r.next_attempt_at) ?? Date.now(),
    lockedUntil: toMs(r.locked_until) ?? null,
    lastError: r.last_error ? String(r.last_error) : null,
    createdAt: toMs(r.created_at) ?? Date.now(),
    updatedAt: toMs(r.updated_at) ?? Date.now(),
    completedAt: toMs(r.completed_at) ?? null,
  };
}

function sanitizeOutboxError(raw: string): string {
  const cleaned = String(raw || 'Deletion failed.')
    .replace(/Basic\s+[A-Za-z0-9+/=]+/gi, 'Basic [redacted]')
    .replace(/private_[A-Za-z0-9_]+/gi, '[redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
  return cleaned.slice(0, 500) || 'Deletion failed.';
}

export async function enqueueImageKitDeletionsDb(
  client: Queryable,
  items: ReadonlyArray<{
    fileId: string;
    reason: string;
    seriesId?: string | null;
    chapterId?: string | null;
    requestedBy?: string | null;
    maxAttempts?: number;
  }>
): Promise<DomainImageKitDeletionJob[]> {
  if (!items.length) return [];

  const byFileId = new Map<
    string,
    {
      fileId: string;
      reason: string;
      seriesId: string | null;
      chapterId: string | null;
      requestedBy: string | null;
      maxAttempts: number;
    }
  >();

  for (const item of items) {
    const cleanFileId = assertFileId(item.fileId, true, 'fileId');
    if (byFileId.has(cleanFileId)) continue;
    const reason = assertNonEmptyText(item.reason, 200, 'reason');
    const maxAttempts = Math.max(1, Math.min(50, Math.floor(item.maxAttempts ?? 8)));
    byFileId.set(cleanFileId, {
      fileId: cleanFileId,
      reason,
      seriesId: item.seriesId ? item.seriesId.trim() : null,
      chapterId: item.chapterId ? item.chapterId.trim() : null,
      requestedBy: item.requestedBy ? item.requestedBy.trim() : null,
      maxAttempts,
    });
  }

  const sortedFileIds = sortImageKitFileIdsByteOrder(Array.from(byFileId.keys()));
  if (sortedFileIds.length === 0) return [];

  await acquireImageKitFileAdvisoryLocksDb(client, sortedFileIds);

  const inserted: DomainImageKitDeletionJob[] = [];
  for (const fid of sortedFileIds) {
    const entry = byFileId.get(fid)!;
    const id = `ikdel-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const res = await dbQuery(
      `INSERT INTO imagekit_deletion_outbox (
         id, file_id, reason, series_id, chapter_id, requested_by, status, attempts, max_attempts
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', 0, $7)
       ON CONFLICT (file_id) WHERE status <> 'cancelled' DO NOTHING
       RETURNING *`,
      [id, entry.fileId, entry.reason, entry.seriesId, entry.chapterId, entry.requestedBy, entry.maxAttempts],
      client
    );
    if (res.rows[0]) {
      inserted.push(mapImageKitDeletionJobRow(res.rows[0]));
    }
  }
  return inserted;
}

/**
 * Records a failed post-upload database write's ImageKit file into the deletion outbox
 * only if no catalog record or media_assets row references that file ID.
 */
export async function recordFailedUploadOutboxDb(
  fileId: string,
  reason: string,
  context: {
    seriesId?: string | null;
    chapterId?: string | null;
    requestedBy?: string | null;
  } = {}
): Promise<DomainImageKitDeletionJob | null> {
  const cleanFileId = assertFileId(fileId, true, 'fileId');
  const cleanReason = assertNonEmptyText(reason, 200, 'reason');

  return withTransaction(async (client) => {
    await acquireImageKitFileAdvisoryLocksDb(client, [cleanFileId]);
    const unreferenced = await filterUnreferencedImageKitFileIdsDb(client, [cleanFileId]);
    if (unreferenced.length === 0) {
      return null;
    }

    const jobs = await enqueueImageKitDeletionsDb(client, [
      {
        fileId: cleanFileId,
        reason: cleanReason,
        seriesId: context.seriesId ?? null,
        chapterId: context.chapterId ?? null,
        requestedBy: context.requestedBy ?? null,
      },
    ]);

    if (jobs[0]) {
      await writeAuditLog(
        {
          actorId: context.requestedBy ?? null,
          action: 'imagekit_orphan_upload_queued',
          targetType: 'imagekit_deletion_outbox',
          targetId: jobs[0].id,
          metadata: {
            fileId: cleanFileId,
            reason: cleanReason,
            seriesId: context.seriesId ?? null,
            chapterId: context.chapterId ?? null,
          },
        },
        client
      );
    }

    return jobs[0] ?? null;
  });
}

export async function claimImageKitDeletionJobsDb(
  limit: number = 10,
  leaseSeconds: number = 60
): Promise<ClaimedImageKitDeletionJob[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const safeLease = Math.max(15, Math.min(600, Math.floor(leaseSeconds)));

  return withTransaction(async (client) => {
    const candidateRes = await dbQuery(
      `SELECT *
       FROM imagekit_deletion_outbox
       WHERE (status IN ('pending', 'failed') AND next_attempt_at <= NOW())
          OR (status = 'processing' AND locked_until <= NOW())
       ORDER BY next_attempt_at ASC, created_at ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [safeLimit],
      client
    );
    if (candidateRes.rows.length === 0) return [];

    // Lock all candidate file IDs in deterministic "C" byte-sort order before re-checking references
    const fileIds = candidateRes.rows.map((r: any) => String(r.file_id));
    await acquireImageKitFileAdvisoryLocksDb(client, fileIds);

    const claimed: ClaimedImageKitDeletionJob[] = [];
    for (const row of candidateRes.rows) {
      const id = String(row.id);
      const fileId = String(row.file_id);
      const attempts = Number(row.attempts || 0);
      const maxAttempts = Number(row.max_attempts || 8);

      const unreferenced = await filterUnreferencedImageKitFileIdsDb(client, [fileId]);
      if (unreferenced.length === 0) {
        await dbQuery(
          `UPDATE imagekit_deletion_outbox
           SET status = 'cancelled',
               lease_token = NULL,
               locked_until = NULL,
               last_error = 'Cancelled: file_id is still referenced in database.',
               updated_at = NOW()
           WHERE id = $1`,
          [id],
          client
        );
        continue;
      }

      if (attempts >= maxAttempts) {
        await dbQuery(
          `UPDATE imagekit_deletion_outbox
           SET status = 'dead_letter',
               lease_token = NULL,
               locked_until = NULL,
               last_error = COALESCE(last_error, 'Lease expired after maximum attempts.'),
               updated_at = NOW()
           WHERE id = $1`,
          [id],
          client
        );
        continue;
      }

      const leaseToken = crypto.randomBytes(16).toString('hex');
      const updRes = await dbQuery(
        `UPDATE imagekit_deletion_outbox
         SET status = 'processing',
             attempts = attempts + 1,
             lease_token = $2,
             locked_until = NOW() + make_interval(secs => $3),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, leaseToken, safeLease],
        client
      );
      if (updRes.rows[0]) {
        claimed.push({
          ...mapImageKitDeletionJobRow(updRes.rows[0]),
          leaseToken,
        });
      }
    }

    return claimed;
  });
}

export async function completeImageKitDeletionJobDb(
  id: string,
  leaseToken: string
): Promise<boolean> {
  const cleanId = assertNonEmptyText(id, 128, 'id');
  const cleanToken = assertNonEmptyText(leaseToken, 128, 'leaseToken');
  const res = await dbQuery(
    `UPDATE imagekit_deletion_outbox
     SET status = 'completed',
         completed_at = NOW(),
         lease_token = NULL,
         locked_until = NULL,
         last_error = NULL,
         updated_at = NOW()
     WHERE id = $1
       AND status = 'processing'
       AND lease_token = $2
       AND locked_until > NOW()
     RETURNING id`,
    [cleanId, cleanToken]
  );
  return Boolean(res.rows[0]);
}

export async function failImageKitDeletionJobDb(
  id: string,
  leaseToken: string,
  errorMessage: string,
  retryable: boolean,
  backoffSeconds: number
): Promise<DomainImageKitDeletionJob | null> {
  const cleanId = assertNonEmptyText(id, 128, 'id');
  const cleanToken = assertNonEmptyText(leaseToken, 128, 'leaseToken');
  const safeError = sanitizeOutboxError(errorMessage);
  const safeBackoff = Math.max(5, Math.min(86_400, Math.floor(backoffSeconds)));

  const res = await dbQuery(
    `UPDATE imagekit_deletion_outbox
     SET status = CASE
                    WHEN $4::boolean = FALSE OR attempts >= max_attempts THEN 'dead_letter'
                    ELSE 'failed'
                  END,
         lease_token = NULL,
         locked_until = NULL,
         last_error = $3,
         next_attempt_at = CASE
                             WHEN $4::boolean = FALSE OR attempts >= max_attempts THEN next_attempt_at
                             ELSE NOW() + make_interval(secs => $5)
                           END,
         updated_at = NOW()
     WHERE id = $1
       AND status = 'processing'
       AND lease_token = $2
       AND locked_until > NOW()
     RETURNING *`,
    [cleanId, cleanToken, safeError, Boolean(retryable), safeBackoff]
  );
  return res.rows[0] ? mapImageKitDeletionJobRow(res.rows[0]) : null;
}

export async function listImageKitDeletionOutboxDb(
  options: { status?: ImageKitOutboxStatus; limit?: number } = {}
): Promise<DomainImageKitDeletionJob[]> {
  const values: any[] = [];
  let whereSql = '';
  if (options.status) {
    if (!ALLOWED_OUTBOX_STATUSES.has(options.status)) {
      throw new Error(`Invalid deletion outbox status: ${String(options.status)}`);
    }
    values.push(options.status);
    whereSql = `WHERE status = $${values.length}`;
  }
  const safeLimit = Math.max(1, Math.min(200, Math.floor(options.limit ?? 50)));
  values.push(safeLimit);

  const res = await dbQuery(
    `SELECT *
     FROM imagekit_deletion_outbox
     ${whereSql}
     ORDER BY created_at DESC
     LIMIT $${values.length}`,
    values
  );
  return res.rows.map(mapImageKitDeletionJobRow);
}

/**
 * Requeues a dead_letter deletion outbox entry strictly by outbox row ID (never client fileId).
 */
export async function requeueImageKitDeletionJobDb(
  id: string,
  actorUserId: string
): Promise<DomainImageKitDeletionJob | null> {
  const cleanId = assertNonEmptyText(id, 128, 'id');
  const cleanActorId = assertNonEmptyText(actorUserId, 128, 'actorUserId');

  return withTransaction(async (client) => {
    const existingRes = await dbQuery(
      `SELECT * FROM imagekit_deletion_outbox WHERE id = $1 FOR UPDATE`,
      [cleanId],
      client
    );
    const row = existingRes.rows[0];
    if (!row) return null;
    if (String(row.status) !== 'dead_letter') {
      const err = new Error(`Only dead_letter outbox jobs can be retried (current status: ${String(row.status)}).`);
      (err as any).statusCode = 409;
      (err as any).code = 'OUTBOX_NOT_RETRYABLE';
      throw err;
    }

    const updatedRes = await dbQuery(
      `UPDATE imagekit_deletion_outbox
       SET status = 'pending',
           attempts = 0,
           next_attempt_at = NOW(),
           locked_until = NULL,
           lease_token = NULL,
           last_error = NULL,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [cleanId],
      client
    );

    await writeAuditLog(
      {
        actorId: cleanActorId,
        action: 'imagekit_deletion_outbox_retried',
        targetType: 'imagekit_deletion_outbox',
        targetId: cleanId,
        metadata: { fileId: String(row.file_id) },
      },
      client
    );

    return updatedRes.rows[0] ? mapImageKitDeletionJobRow(updatedRes.rows[0]) : null;
  });
}

// ── Stage 4: Sessions, Password Lifecycle & Account Deletion ─────────────────

export async function listActiveDbSessionsForUser(
  userId: string,
  client?: Queryable
): Promise<PgSessionRow[]> {
  const res = await dbQuery<PgSessionRow>(
    `SELECT jti, user_id, role, device_label, last_seen_at, issued_at, expires_at, revoked_at
     FROM user_sessions
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
     ORDER BY COALESCE(last_seen_at, issued_at) DESC
     LIMIT 50`,
    [userId],
    client
  );
  return res.rows;
}

export async function revokeOtherUserSessionsDb(
  userId: string,
  keepJti: string,
  client?: Queryable
): Promise<string[]> {
  const res = await dbQuery<{ jti: string }>(
    `UPDATE user_sessions
     SET revoked_at = NOW()
     WHERE user_id = $1 AND jti <> $2 AND revoked_at IS NULL
     RETURNING jti`,
    [userId, keepJti],
    client
  );
  return res.rows.map((r) => r.jti);
}

export async function updateAuthCredentialPasswordDb(
  params: { userId: string; passwordHash: string; passwordSalt: string },
  client?: Queryable
): Promise<boolean> {
  const res = await dbQuery(
    `UPDATE user_auth_credentials
     SET password_hash = $2, password_salt = $3, updated_at = NOW()
     WHERE user_id = $1`,
    [params.userId, params.passwordHash, params.passwordSalt],
    client
  );
  return (res.rowCount || 0) > 0;
}

export async function resetPasswordWithProofAtomicTx(
  params: {
    email: string;
    proofJti: string;
    passwordHash: string;
    passwordSalt: string;
    now?: number;
  },
  pool?: pg.Pool
): Promise<{ userId: string; revokedJtis: string[] }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const nowMs = params.now ?? Date.now();
  return withTransaction(async (client) => {
    await dbQuery('SELECT pg_advisory_xact_lock(hashtext($1))', [`pwreset:${cleanEmail}`], client);

    const proofRes = await dbQuery<PgEmailVerificationRow>(
      `SELECT *
       FROM email_verifications
       WHERE proof_jti = $1
       LIMIT 1
       FOR UPDATE`,
      [params.proofJti],
      client
    );
    const proofRow = proofRes.rows[0];
    if (!proofRow || proofRow.email !== cleanEmail) {
      throw new EmailVerificationProofError('Invalid password reset verification token.');
    }
    if (proofRow.purpose !== 'password_reset') {
      throw new EmailVerificationProofError(
        'This verification token is not valid for password reset. Please request a new code.'
      );
    }
    if (proofRow.status === 'consumed' || proofRow.proof_consumed_at !== null) {
      throw new EmailVerificationProofError(
        'This verification token has already been used. Please request a new code.'
      );
    }
    if (proofRow.status !== 'verified') {
      throw new EmailVerificationProofError('Invalid verification state. Please request a new code.');
    }
    const proofExpiresMs = proofRow.proof_expires_at
      ? new Date(proofRow.proof_expires_at).getTime()
      : 0;
    if (!proofExpiresMs || nowMs > proofExpiresMs) {
      throw new EmailVerificationProofError(
        'Your reset verification has expired. Please request a new code.'
      );
    }

    const cred = await findAuthCredentialByIdentifier(cleanEmail, client);
    if (!cred) {
      throw new EmailVerificationProofError('No account matches this verified email.');
    }

    await dbQuery(
      `UPDATE user_auth_credentials
       SET password_hash = $2, password_salt = $3, updated_at = NOW()
       WHERE user_id = $1`,
      [cred.user_id, params.passwordHash, params.passwordSalt],
      client
    );

    const consumeRes = await dbQuery(
      `UPDATE email_verifications
       SET status = 'consumed',
           proof_consumed_at = NOW(),
           consumed_by_user_id = $2,
           updated_at = NOW()
       WHERE id = $1 AND status = 'verified' AND proof_consumed_at IS NULL`,
      [proofRow.id, cred.user_id],
      client
    );
    if ((consumeRes.rowCount || 0) !== 1) {
      throw new EmailVerificationProofError('This verification token has already been used.');
    }

    await dbQuery(
      `UPDATE email_verifications
       SET status = 'superseded', updated_at = NOW()
       WHERE email = $1 AND purpose = 'password_reset' AND status = 'pending'`,
      [cleanEmail],
      client
    );

    const revokedRes = await dbQuery<{ jti: string }>(
      `UPDATE user_sessions
       SET revoked_at = NOW()
       WHERE user_id = $1 AND revoked_at IS NULL
       RETURNING jti`,
      [cred.user_id],
      client
    );

    return {
      userId: cred.user_id,
      revokedJtis: revokedRes.rows.map((r) => r.jti),
    };
  }, pool);
}

export async function checkUserOwnsProtectedCatalogDb(
  userId: string,
  client?: Queryable
): Promise<{ ownsSeries: boolean; ownsCatalogMedia: boolean }> {
  let ownsSeries = false;
  let ownsCatalogMedia = false;
  try {
    const seriesRes = await dbQuery(
      `SELECT 1 FROM webtoon_series WHERE published_by_user_id = $1 LIMIT 1`,
      [userId],
      client
    );
    ownsSeries = (seriesRes.rowCount || 0) > 0;
  } catch (err: any) {
    if (err?.code !== '42P01') throw err;
  }
  try {
    const mediaRes = await dbQuery(
      `SELECT 1
       FROM media_assets m
       WHERE m.owner_id = $1
         AND m.provider = 'imagekit'
         AND (
           EXISTS (SELECT 1 FROM webtoon_series s WHERE s.cover_media_asset_id = m.id OR s.banner_media_asset_id = m.id)
           OR EXISTS (SELECT 1 FROM webtoon_chapters c WHERE c.thumbnail_media_asset_id = m.id)
           OR EXISTS (SELECT 1 FROM webtoon_chapter_panels p WHERE p.media_asset_id = m.id)
         )
       LIMIT 1`,
      [userId],
      client
    );
    ownsCatalogMedia = (mediaRes.rowCount || 0) > 0;
  } catch (err: any) {
    if (err?.code !== '42P01' && err?.code !== '42703') throw err;
  }
  return { ownsSeries, ownsCatalogMedia };
}

export async function deleteUserAccountAtomicTx(
  userId: string,
  pool?: pg.Pool
): Promise<{ deleted: boolean; revokedJtis: string[] }> {
  return withTransaction(async (client) => {
    const sessRes = await dbQuery<{ jti: string }>(
      `SELECT jti FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId],
      client
    );
    const revokedJtis = sessRes.rows.map((r) => r.jti);

    // Anonymize messages sent by this user rather than failing ON DELETE RESTRICT
    const deletedPlaceholderId = `deleted-${userId}`;
    const hasMessagesRes = await dbQuery(
      `SELECT 1 FROM messages WHERE sender_id = $1 LIMIT 1`,
      [userId],
      client
    );
    if ((hasMessagesRes.rowCount || 0) > 0) {
      await dbQuery(
        `INSERT INTO users (id, name, username, avatar_url, bio, is_verified, is_premium)
         VALUES ($1, 'Deleted User', $2, '', '', FALSE, FALSE)
         ON CONFLICT (id) DO NOTHING`,
        [deletedPlaceholderId, `deleted_${crypto.randomBytes(6).toString('hex')}`],
        client
      );
      await dbQuery(
        `UPDATE messages SET sender_id = $2 WHERE sender_id = $1`,
        [userId, deletedPlaceholderId],
        client
      );
    }

    const delRes = await dbQuery(`DELETE FROM users WHERE id = $1`, [userId], client);
    return { deleted: (delRes.rowCount || 0) > 0, revokedJtis };
  }, pool);
}

// ── Stage 5: Notifications, Posts, Webtoon State/Progress/Ratings/Comments & Achievements ──

export async function createNotificationDb(
  params: {
    id: string;
    recipientId: string;
    actorId?: string | null;
    notifType: 'like' | 'comment' | 'follow' | 'message' | 'streak' | 'achievement' | 'new_episode' | 'repost' | 'system';
    title: string;
    body: string;
    targetType?: string | null;
    targetId?: string | null;
    metadata?: Record<string, any>;
  },
  client?: Queryable
): Promise<any> {
  const res = await dbQuery(
    `INSERT INTO notifications (
       id, recipient_id, actor_id, notif_type, title, body, target_type, target_id, metadata_json
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)
     RETURNING *`,
    [
      params.id,
      params.recipientId,
      params.actorId ?? null,
      params.notifType,
      params.title,
      params.body,
      params.targetType ?? null,
      params.targetId ?? null,
      JSON.stringify(params.metadata || {}),
    ],
    client
  );
  return res.rows[0];
}

export async function getNotificationsForUserDb(
  userId: string,
  limit = 60,
  client?: Queryable
): Promise<any[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const res = await dbQuery(
    `SELECT n.*, u.name AS actor_name, u.username AS actor_username, u.avatar_url AS actor_avatar
     FROM notifications n
     LEFT JOIN users u ON u.id = n.actor_id
     WHERE n.recipient_id = $1
     ORDER BY n.created_at DESC
     LIMIT $2`,
    [userId, safeLimit],
    client
  );
  return res.rows.map((r) => ({
    id: r.id,
    recipientId: r.recipient_id,
    actorId: r.actor_id || undefined,
    actorName: r.actor_name || undefined,
    actorUsername: r.actor_username || undefined,
    actorAvatar: r.actor_avatar || undefined,
    type: r.notif_type,
    title: r.title,
    body: r.body,
    targetType: r.target_type || undefined,
    targetId: r.target_id || undefined,
    metadata: r.metadata_json || {},
    isRead: Boolean(r.is_read),
    readAt: r.read_at ? new Date(r.read_at).getTime() : undefined,
    createdAt: new Date(r.created_at).getTime(),
  }));
}

export async function markNotificationsReadDb(
  userId: string,
  ids?: string[],
  client?: Queryable
): Promise<number> {
  if (Array.isArray(ids) && ids.length > 0) {
    const res = await dbQuery(
      `UPDATE notifications
       SET is_read = TRUE, read_at = NOW()
       WHERE recipient_id = $1 AND id = ANY($2::text[]) AND is_read = FALSE`,
      [userId, ids.slice(0, 200)],
      client
    );
    return res.rowCount || 0;
  }
  const res = await dbQuery(
    `UPDATE notifications
     SET is_read = TRUE, read_at = NOW()
     WHERE recipient_id = $1 AND is_read = FALSE`,
    [userId],
    client
  );
  return res.rowCount || 0;
}

export async function listPostsDb(
  viewerId: string,
  limit = 40,
  client?: Queryable
): Promise<any[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const postsRes = await dbQuery(
    `SELECT p.*, u.name AS author_name, u.username AS author_username, u.avatar_url AS author_avatar, u.is_verified AS author_verified
     FROM posts p
     INNER JOIN users u ON u.id = p.author_id
     WHERE p.visibility = 'public' OR p.author_id = $1
     ORDER BY p.created_at DESC
     LIMIT $2`,
    [viewerId, safeLimit],
    client
  );
  const postIds = postsRes.rows.map((r) => r.id);
  if (postIds.length === 0) return [];

  const [rxRes, cmRes, pvRes, bmRes, rpRes] = await Promise.all([
    dbQuery(
      `SELECT post_id, user_id, emoji FROM post_reactions WHERE post_id = ANY($1::text[])`,
      [postIds],
      client
    ),
    dbQuery(
      `SELECT c.*, u.name AS author_name, u.username AS author_username, u.avatar_url AS author_avatar,
              (SELECT COUNT(*)::int FROM content_likes cl WHERE cl.target_type = 'post_comment' AND cl.target_id = c.id) AS likes_count,
              EXISTS(SELECT 1 FROM content_likes cl WHERE cl.target_type = 'post_comment' AND cl.target_id = c.id AND cl.user_id = $2) AS liked_by_me
       FROM post_comments c
       INNER JOIN users u ON u.id = c.author_id
       WHERE c.post_id = ANY($1::text[])
       ORDER BY c.created_at ASC`,
      [postIds, viewerId],
      client
    ),
    dbQuery(
      `SELECT post_id, user_id, option_id FROM post_poll_votes WHERE post_id = ANY($1::text[])`,
      [postIds],
      client
    ),
    dbQuery(
      `SELECT post_id FROM post_bookmarks WHERE user_id = $1 AND post_id = ANY($2::text[])`,
      [viewerId, postIds],
      client
    ),
    dbQuery(
      `SELECT post_id, user_id FROM post_reposts WHERE post_id = ANY($1::text[])`,
      [postIds],
      client
    ),
  ]);

  const myBookmarks = new Set(bmRes.rows.map((r) => r.post_id));
  const rxByPost = new Map<string, Array<{ userId: string; emoji: string }>>();
  for (const r of rxRes.rows) {
    const arr = rxByPost.get(r.post_id) || [];
    arr.push({ userId: r.user_id, emoji: r.emoji });
    rxByPost.set(r.post_id, arr);
  }
  const commentsByPost = new Map<string, any[]>();
  for (const r of cmRes.rows) {
    const arr = commentsByPost.get(r.post_id) || [];
    arr.push({
      id: r.id,
      postId: r.post_id,
      authorId: r.author_id,
      authorName: r.author_name,
      authorUsername: r.author_username,
      authorAvatar: r.author_avatar || '',
      parentId: r.parent_id || undefined,
      text: r.text,
      likes: Number(r.likes_count || 0),
      isLiked: Boolean(r.liked_by_me),
      createdAt: new Date(r.created_at).getTime(),
    });
    commentsByPost.set(r.post_id, arr);
  }
  const votesByPost = new Map<string, Array<{ userId: string; optionId: string }>>();
  for (const r of pvRes.rows) {
    const arr = votesByPost.get(r.post_id) || [];
    arr.push({ userId: r.user_id, optionId: r.option_id });
    votesByPost.set(r.post_id, arr);
  }
  const repostsByPost = new Map<string, string[]>();
  for (const r of rpRes.rows) {
    const arr = repostsByPost.get(r.post_id) || [];
    arr.push(r.user_id);
    repostsByPost.set(r.post_id, arr);
  }

  return postsRes.rows.map((r) => {
    const reactions = rxByPost.get(r.id) || [];
    const reactionCounts: Record<string, number> = {};
    let myReaction: string | undefined;
    for (const rx of reactions) {
      reactionCounts[rx.emoji] = (reactionCounts[rx.emoji] || 0) + 1;
      if (rx.userId === viewerId) myReaction = rx.emoji;
    }
    const repostUserIds = repostsByPost.get(r.id) || [];
    const pollVotes = votesByPost.get(r.id) || [];
    const pollVoteCounts: Record<string, number> = {};
    let myPollVoteOptionId: string | undefined;
    for (const v of pollVotes) {
      pollVoteCounts[v.optionId] = (pollVoteCounts[v.optionId] || 0) + 1;
      if (v.userId === viewerId) myPollVoteOptionId = v.optionId;
    }
    return {
      id: r.id,
      authorId: r.author_id,
      author: {
        id: r.author_id,
        name: r.author_name,
        username: r.author_username,
        avatar: r.author_avatar || '',
        isVerified: Boolean(r.author_verified),
      },
      text: r.text,
      mediaUrls: Array.isArray(r.media_urls) ? r.media_urls : [],
      poll: r.poll_json || undefined,
      pollVoteCounts,
      myPollVoteOptionId,
      tags: Array.isArray(r.tags) ? r.tags : [],
      visibility: r.visibility,
      reactionCounts,
      myReaction,
      likes: reactions.length,
      comments: commentsByPost.get(r.id) || [],
      isBookmarked: myBookmarks.has(r.id),
      repostCount: repostUserIds.length,
      isReposted: repostUserIds.includes(viewerId),
      createdAt: new Date(r.created_at).getTime(),
    };
  });
}

export async function createPostDb(
  params: {
    id: string;
    authorId: string;
    text: string;
    mediaUrls?: string[];
    poll?: Record<string, any> | null;
    tags?: string[];
    visibility?: 'public' | 'subscribers' | 'private';
  },
  client?: Queryable
): Promise<any> {
  const res = await dbQuery(
    `INSERT INTO posts (id, author_id, text, media_urls, poll_json, tags, visibility)
     VALUES ($1,$2,$3,$4::text[],$5::jsonb,$6::text[],$7)
     RETURNING *`,
    [
      params.id,
      params.authorId,
      params.text,
      params.mediaUrls || [],
      params.poll ? JSON.stringify(params.poll) : null,
      params.tags || [],
      params.visibility || 'public',
    ],
    client
  );
  return res.rows[0];
}

export async function deletePostDb(
  postId: string,
  actorUserId: string,
  isAdmin: boolean,
  client?: Queryable
): Promise<boolean> {
  const res = isAdmin
    ? await dbQuery(`DELETE FROM posts WHERE id = $1`, [postId], client)
    : await dbQuery(`DELETE FROM posts WHERE id = $1 AND author_id = $2`, [postId, actorUserId], client);
  return (res.rowCount || 0) > 0;
}

export async function reactPostDb(
  postId: string,
  userId: string,
  emoji: string,
  client?: Queryable
): Promise<{ authorId: string | null; myReaction: string | null; reactionCounts: Record<string, number> }> {
  return withTransaction(async (tx) => {
    const postRes = await dbQuery<{ author_id: string }>(`SELECT author_id FROM posts WHERE id = $1 LIMIT 1`, [postId], tx);
    if (!postRes.rows[0]) return { authorId: null, myReaction: null, reactionCounts: {} };
    const existing = await dbQuery<{ emoji: string }>(
      `SELECT emoji FROM post_reactions WHERE post_id = $1 AND user_id = $2`,
      [postId, userId],
      tx
    );
    let myReaction: string | null = emoji;
    if (existing.rows[0]?.emoji === emoji) {
      await dbQuery(`DELETE FROM post_reactions WHERE post_id = $1 AND user_id = $2`, [postId, userId], tx);
      myReaction = null;
    } else {
      await dbQuery(
        `INSERT INTO post_reactions (post_id, user_id, emoji) VALUES ($1,$2,$3)
         ON CONFLICT (post_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji, created_at = NOW()`,
        [postId, userId, emoji],
        tx
      );
    }
    const countsRes = await dbQuery<{ emoji: string; cnt: number }>(
      `SELECT emoji, COUNT(*)::int AS cnt FROM post_reactions WHERE post_id = $1 GROUP BY emoji`,
      [postId],
      tx
    );
    const reactionCounts: Record<string, number> = {};
    for (const r of countsRes.rows) reactionCounts[r.emoji] = Number(r.cnt);
    return { authorId: postRes.rows[0].author_id, myReaction, reactionCounts };
  });
}

export async function createPostCommentDb(
  params: { id: string; postId: string; authorId: string; text: string; parentId?: string | null },
  client?: Queryable
): Promise<{ comment: any; postAuthorId: string } | null> {
  const postRes = await dbQuery<{ author_id: string }>(`SELECT author_id FROM posts WHERE id = $1 LIMIT 1`, [params.postId], client);
  if (!postRes.rows[0]) return null;
  const res = await dbQuery(
    `INSERT INTO post_comments (id, post_id, author_id, parent_id, text)
     VALUES ($1,$2,$3,$4,$5)
     RETURNING *`,
    [params.id, params.postId, params.authorId, params.parentId ?? null, params.text],
    client
  );
  return { comment: res.rows[0], postAuthorId: postRes.rows[0].author_id };
}

export async function togglePostCommentLikeDb(
  commentId: string,
  userId: string,
  client?: Queryable
): Promise<{ isLiked: boolean; likes: number }> {
  return withTransaction(async (tx) => {
    const existing = await dbQuery(
      `SELECT 1 FROM content_likes WHERE user_id = $1 AND target_type = 'post_comment' AND target_id = $2`,
      [userId, commentId],
      tx
    );
    let isLiked = false;
    if ((existing.rowCount || 0) > 0) {
      await dbQuery(
        `DELETE FROM content_likes WHERE user_id = $1 AND target_type = 'post_comment' AND target_id = $2`,
        [userId, commentId],
        tx
      );
    } else {
      await dbQuery(
        `INSERT INTO content_likes (user_id, target_type, target_id) VALUES ($1, 'post_comment', $2) ON CONFLICT DO NOTHING`,
        [userId, commentId],
        tx
      );
      isLiked = true;
    }
    const cntRes = await dbQuery<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM content_likes WHERE target_type = 'post_comment' AND target_id = $1`,
      [commentId],
      tx
    );
    return { isLiked, likes: Number(cntRes.rows[0]?.cnt || 0) };
  });
}

export async function togglePostBookmarkDb(postId: string, userId: string): Promise<boolean> {
  return withTransaction(async (tx) => {
    const existing = await dbQuery(
      `SELECT 1 FROM post_bookmarks WHERE post_id = $1 AND user_id = $2`,
      [postId, userId],
      tx
    );
    if ((existing.rowCount || 0) > 0) {
      await dbQuery(`DELETE FROM post_bookmarks WHERE post_id = $1 AND user_id = $2`, [postId, userId], tx);
      return false;
    }
    await dbQuery(`INSERT INTO post_bookmarks (post_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [postId, userId], tx);
    return true;
  });
}

export async function togglePostRepostDb(
  postId: string,
  userId: string
): Promise<{ isReposted: boolean; repostCount: number; postAuthorId: string | null }> {
  return withTransaction(async (tx) => {
    const postRes = await dbQuery<{ author_id: string }>(`SELECT author_id FROM posts WHERE id = $1 LIMIT 1`, [postId], tx);
    if (!postRes.rows[0]) return { isReposted: false, repostCount: 0, postAuthorId: null };
    const existing = await dbQuery(
      `SELECT 1 FROM post_reposts WHERE post_id = $1 AND user_id = $2`,
      [postId, userId],
      tx
    );
    let isReposted = false;
    if ((existing.rowCount || 0) > 0) {
      await dbQuery(`DELETE FROM post_reposts WHERE post_id = $1 AND user_id = $2`, [postId, userId], tx);
    } else {
      await dbQuery(`INSERT INTO post_reposts (post_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [postId, userId], tx);
      isReposted = true;
    }
    const cntRes = await dbQuery<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM post_reposts WHERE post_id = $1`, [postId], tx);
    return { isReposted, repostCount: Number(cntRes.rows[0]?.cnt || 0), postAuthorId: postRes.rows[0].author_id };
  });
}

export async function votePostPollDb(
  postId: string,
  userId: string,
  optionId: string
): Promise<{ myPollVoteOptionId: string; pollVoteCounts: Record<string, number> }> {
  return withTransaction(async (tx) => {
    await dbQuery(
      `INSERT INTO post_poll_votes (post_id, user_id, option_id) VALUES ($1,$2,$3)
       ON CONFLICT (post_id, user_id) DO UPDATE SET option_id = EXCLUDED.option_id, created_at = NOW()`,
      [postId, userId, optionId],
      tx
    );
    const res = await dbQuery<{ option_id: string; cnt: number }>(
      `SELECT option_id, COUNT(*)::int AS cnt FROM post_poll_votes WHERE post_id = $1 GROUP BY option_id`,
      [postId],
      tx
    );
    const pollVoteCounts: Record<string, number> = {};
    for (const r of res.rows) pollVoteCounts[r.option_id] = Number(r.cnt);
    return { myPollVoteOptionId: optionId, pollVoteCounts };
  });
}

export async function getWebtoonStateForUserDb(userId: string): Promise<{
  subscribedSeriesIds: string[];
  likedSeriesIds: string[];
  ratings: Record<string, number>;
  progress: Record<string, { chapterId: string; chapterNumber: number; progressPct: number; scrollY: number; completed: boolean; updatedAt: number }>;
}> {
  const [subsRes, likesRes, ratingsRes, progRes] = await Promise.all([
    dbQuery<{ series_id: string }>(`SELECT series_id FROM subscriptions WHERE subscriber_id = $1`, [userId]),
    dbQuery<{ target_id: string }>(`SELECT target_id FROM content_likes WHERE user_id = $1 AND target_type = 'series'`, [userId]),
    dbQuery<{ series_id: string; score: number }>(`SELECT series_id, score FROM series_ratings WHERE user_id = $1`, [userId]).catch((e: any) => {
      if (e?.code === '42P01') return { rows: [] as Array<{ series_id: string; score: number }> };
      throw e;
    }),
    dbQuery<any>(`SELECT * FROM reading_progress WHERE user_id = $1`, [userId]).catch((e: any) => {
      if (e?.code === '42P01') return { rows: [] as any[] };
      throw e;
    }),
  ]);
  const ratings: Record<string, number> = {};
  for (const r of ratingsRes.rows) ratings[r.series_id] = Number(r.score);
  const progress: Record<string, any> = {};
  for (const r of progRes.rows) {
    progress[r.series_id] = {
      chapterId: r.chapter_id,
      chapterNumber: Number(r.chapter_number || 1),
      progressPct: Number(r.progress_pct || 0),
      scrollY: Number(r.scroll_y || 0),
      completed: Boolean(r.completed),
      updatedAt: new Date(r.updated_at).getTime(),
    };
  }
  return {
    subscribedSeriesIds: subsRes.rows.map((r) => r.series_id),
    likedSeriesIds: likesRes.rows.map((r) => r.target_id),
    ratings,
    progress,
  };
}

export async function setWebtoonSubscriptionDb(
  userId: string,
  seriesId: string,
  subscribed?: boolean
): Promise<boolean> {
  return withTransaction(async (tx) => {
    const existing = await dbQuery(
      `SELECT 1 FROM subscriptions WHERE subscriber_id = $1 AND series_id = $2`,
      [userId, seriesId],
      tx
    );
    const shouldSub = typeof subscribed === 'boolean' ? subscribed : (existing.rowCount || 0) === 0;
    if (shouldSub) {
      await dbQuery(
        `INSERT INTO subscriptions (subscriber_id, series_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [userId, seriesId],
        tx
      );
      return true;
    }
    await dbQuery(
      `DELETE FROM subscriptions WHERE subscriber_id = $1 AND series_id = $2`,
      [userId, seriesId],
      tx
    );
    return false;
  });
}

export async function setWebtoonLikeDb(
  userId: string,
  seriesId: string,
  liked?: boolean
): Promise<boolean> {
  return withTransaction(async (tx) => {
    const existing = await dbQuery(
      `SELECT 1 FROM content_likes WHERE user_id = $1 AND target_type = 'series' AND target_id = $2`,
      [userId, seriesId],
      tx
    );
    const shouldLike = typeof liked === 'boolean' ? liked : (existing.rowCount || 0) === 0;
    if (shouldLike) {
      await dbQuery(
        `INSERT INTO content_likes (user_id, target_type, target_id) VALUES ($1, 'series', $2) ON CONFLICT DO NOTHING`,
        [userId, seriesId],
        tx
      );
      return true;
    }
    await dbQuery(
      `DELETE FROM content_likes WHERE user_id = $1 AND target_type = 'series' AND target_id = $2`,
      [userId, seriesId],
      tx
    );
    return false;
  });
}

export async function upsertSeriesRatingDb(
  userId: string,
  seriesId: string,
  score: number
): Promise<{ score: number; averageScore: number; ratingCount: number }> {
  return withTransaction(async (tx) => {
    await dbQuery(
      `INSERT INTO series_ratings (user_id, series_id, score) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, series_id) DO UPDATE SET score = EXCLUDED.score, updated_at = NOW()`,
      [userId, seriesId, score],
      tx
    );
    const stats = await dbQuery<{ avg_score: string | null; cnt: number }>(
      `SELECT AVG(score)::numeric(4,2) AS avg_score, COUNT(*)::int AS cnt FROM series_ratings WHERE series_id = $1`,
      [seriesId],
      tx
    );
    return {
      score,
      averageScore: Number(stats.rows[0]?.avg_score || score),
      ratingCount: Number(stats.rows[0]?.cnt || 1),
    };
  });
}

export async function upsertReadingProgressDb(params: {
  userId: string;
  seriesId: string;
  chapterId: string;
  chapterNumber: number;
  progressPct: number;
  scrollY: number;
  completed: boolean;
}): Promise<void> {
  await dbQuery(
    `INSERT INTO reading_progress (
       user_id, series_id, chapter_id, chapter_number, progress_pct, scroll_y, completed, completed_at, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7, CASE WHEN $7::boolean THEN NOW() ELSE NULL END, NOW())
     ON CONFLICT (user_id, series_id) DO UPDATE SET
       chapter_id = EXCLUDED.chapter_id,
       chapter_number = EXCLUDED.chapter_number,
       progress_pct = EXCLUDED.progress_pct,
       scroll_y = EXCLUDED.scroll_y,
       completed = EXCLUDED.completed,
       completed_at = CASE WHEN EXCLUDED.completed THEN COALESCE(reading_progress.completed_at, NOW()) ELSE reading_progress.completed_at END,
       updated_at = NOW()`,
    [
      params.userId,
      params.seriesId,
      params.chapterId,
      Math.max(1, Math.floor(params.chapterNumber || 1)),
      Math.max(0, Math.min(100, Number(params.progressPct || 0))),
      Math.max(0, Math.floor(params.scrollY || 0)),
      Boolean(params.completed),
    ]
  );
}

export async function listEpisodeCommentsDb(
  seriesId: string,
  chapterId: string,
  viewerId?: string
): Promise<any[]> {
  const res = await dbQuery(
    `SELECT c.*, u.name AS author_name, u.username AS author_username, u.avatar_url AS author_avatar,
            (SELECT COUNT(*)::int FROM content_likes cl WHERE cl.target_type = 'episode_comment' AND cl.target_id = c.id) AS likes_count,
            CASE WHEN $3::text IS NULL THEN FALSE
                 ELSE EXISTS(SELECT 1 FROM content_likes cl WHERE cl.target_type = 'episode_comment' AND cl.target_id = c.id AND cl.user_id = $3)
            END AS liked_by_me
     FROM episode_comments c
     INNER JOIN users u ON u.id = c.author_id
     WHERE c.series_id = $1 AND c.chapter_id = $2
     ORDER BY c.created_at DESC
     LIMIT 150`,
    [seriesId, chapterId, viewerId ?? null]
  );
  return res.rows.map((r) => ({
    id: r.id,
    seriesId: r.series_id,
    chapterId: r.chapter_id,
    authorId: r.author_id,
    authorName: r.author_name,
    authorUsername: r.author_username,
    authorAvatar: r.author_avatar || '',
    text: r.text,
    likes: Number(r.likes_count || 0),
    isLiked: Boolean(r.liked_by_me),
    createdAt: new Date(r.created_at).getTime(),
  }));
}

export async function createEpisodeCommentDb(params: {
  id: string;
  seriesId: string;
  chapterId: string;
  authorId: string;
  text: string;
}): Promise<any> {
  const res = await dbQuery(
    `INSERT INTO episode_comments (id, series_id, chapter_id, author_id, text)
     VALUES ($1,$2,$3,$4,$5)
     RETURNING *`,
    [params.id, params.seriesId, params.chapterId, params.authorId, params.text]
  );
  return res.rows[0];
}

export async function toggleEpisodeCommentLikeDb(
  commentId: string,
  userId: string
): Promise<{ isLiked: boolean; likes: number }> {
  return withTransaction(async (tx) => {
    const existing = await dbQuery(
      `SELECT 1 FROM content_likes WHERE user_id = $1 AND target_type = 'episode_comment' AND target_id = $2`,
      [userId, commentId],
      tx
    );
    let isLiked = false;
    if ((existing.rowCount || 0) > 0) {
      await dbQuery(
        `DELETE FROM content_likes WHERE user_id = $1 AND target_type = 'episode_comment' AND target_id = $2`,
        [userId, commentId],
        tx
      );
    } else {
      await dbQuery(
        `INSERT INTO content_likes (user_id, target_type, target_id) VALUES ($1, 'episode_comment', $2) ON CONFLICT DO NOTHING`,
        [userId, commentId],
        tx
      );
      isLiked = true;
    }
    const cntRes = await dbQuery<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM content_likes WHERE target_type = 'episode_comment' AND target_id = $1`,
      [commentId],
      tx
    );
    return { isLiked, likes: Number(cntRes.rows[0]?.cnt || 0) };
  });
}

export async function getUserAchievementMetricsDb(userId: string): Promise<{
  followersCount: number;
  followingCount: number;
  postsCount: number;
  postCommentsCount: number;
  episodeCommentsCount: number;
  storiesCount: number;
  seriesSubscribedCount: number;
  seriesLikedCount: number;
  ratingsCount: number;
  episodesCompleted: number;
  currentStreak: number;
  longestStreak: number;
  totalReadingSeconds: number;
  hasNightRead: boolean;
}> {
  const safeCount = async (sql: string, args: any[]): Promise<number> => {
    try {
      const r = await dbQuery<{ cnt: number }>(sql, args);
      return Number(r.rows[0]?.cnt || 0);
    } catch (e: any) {
      if (e?.code === '42P01' || e?.code === '42703') return 0;
      throw e;
    }
  };
  const [
    followersCount,
    followingCount,
    postsCount,
    postCommentsCount,
    episodeCommentsCount,
    storiesCount,
    seriesSubscribedCount,
    seriesLikedCount,
    ratingsCount,
    streakRow,
  ] = await Promise.all([
    safeCount(`SELECT COUNT(*)::int AS cnt FROM user_relationships WHERE target_id = $1 AND relation_type = 'follow'`, [userId]),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM user_relationships WHERE actor_id = $1 AND relation_type = 'follow'`, [userId]),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM posts WHERE author_id = $1`, [userId]),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM post_comments WHERE author_id = $1`, [userId]),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM episode_comments WHERE author_id = $1`, [userId]),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM stories WHERE author_id = $1`, [userId]),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM subscriptions WHERE subscriber_id = $1`, [userId]),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM content_likes WHERE user_id = $1 AND target_type = 'series'`, [userId]),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM series_ratings WHERE user_id = $1`, [userId]),
    dbQuery<any>(`SELECT * FROM reading_streaks WHERE user_id = $1 LIMIT 1`, [userId]).catch(() => ({ rows: [] as any[] })),
  ]);
  const s = streakRow.rows[0];
  return {
    followersCount,
    followingCount,
    postsCount,
    postCommentsCount,
    episodeCommentsCount,
    storiesCount,
    seriesSubscribedCount,
    seriesLikedCount,
    ratingsCount,
    episodesCompleted: Number(s?.total_episodes_completed || 0),
    currentStreak: Number(s?.current_streak || 0),
    longestStreak: Number(s?.longest_streak || 0),
    totalReadingSeconds: Number(s?.total_reading_seconds || 0),
    hasNightRead: false,
  };
}

export async function getUserAchievementsDb(
  userId: string
): Promise<Array<{ achievementId: string; unlockedAt: number; isPinned: boolean; pinOrder: number | null }>> {
  const res = await dbQuery<any>(
    `SELECT achievement_id, unlocked_at, is_pinned, pin_order
     FROM user_achievements
     WHERE user_id = $1
     ORDER BY is_pinned DESC, pin_order ASC NULLS LAST, unlocked_at DESC`,
    [userId]
  );
  return res.rows.map((r) => ({
    achievementId: r.achievement_id,
    unlockedAt: new Date(r.unlocked_at).getTime(),
    isPinned: Boolean(r.is_pinned),
    pinOrder: r.pin_order !== null && r.pin_order !== undefined ? Number(r.pin_order) : null,
  }));
}

export async function upsertUserAchievementsDb(
  userId: string,
  achievementIds: string[]
): Promise<string[]> {
  const newlyUnlocked: string[] = [];
  for (const achievementId of achievementIds) {
    const res = await dbQuery(
      `INSERT INTO user_achievements (user_id, achievement_id)
       VALUES ($1,$2)
       ON CONFLICT (user_id, achievement_id) DO NOTHING
       RETURNING achievement_id`,
      [userId, achievementId]
    );
    if ((res.rowCount || 0) > 0) newlyUnlocked.push(achievementId);
  }
  return newlyUnlocked;
}

export async function setAchievementShowcaseDb(
  userId: string,
  achievementIds: string[]
): Promise<string[]> {
  const cleanIds = Array.from(new Set(achievementIds)).slice(0, 6);
  return withTransaction(async (tx) => {
    const unlockedRes = await dbQuery<{ achievement_id: string }>(
      `SELECT achievement_id FROM user_achievements WHERE user_id = $1`,
      [userId],
      tx
    );
    const unlockedSet = new Set(unlockedRes.rows.map((r) => r.achievement_id));
    const validIds = cleanIds.filter((id) => unlockedSet.has(id));
    await dbQuery(
      `UPDATE user_achievements SET is_pinned = FALSE, pin_order = NULL WHERE user_id = $1`,
      [userId],
      tx
    );
    for (let i = 0; i < validIds.length; i++) {
      await dbQuery(
        `UPDATE user_achievements SET is_pinned = TRUE, pin_order = $3 WHERE user_id = $1 AND achievement_id = $2`,
        [userId, validIds[i], i + 1],
        tx
      );
    }
    return validIds;
  });
}
