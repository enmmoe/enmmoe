import crypto from 'crypto';
import type pg from 'pg';
import type { Queryable } from './db.js';
import { dbQuery, withTransaction } from './db.js';
import {
  EMAIL_CODE_MAX_ATTEMPTS,
  issueEmailProofToken,
  verifyVerificationCodeHash,
  type VerifyCodeResult,
} from './emailVerification.js';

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
      user.avatarUrl || '',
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
  await dbQuery(
    `INSERT INTO users (id, name, username, avatar_url, is_verified)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO NOTHING`,
    [
      id,
      fallback?.name || (id === 'user-me' ? 'Alex' : 'Creator'),
      fallback?.username || (id === 'user-me' ? 'alex_creator' : id),
      fallback?.avatar || '',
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

    const nextTgUsername = params.telegramUsername ?? null;
    const nextAvatarUrl =
      !existing.avatar_url && params.photoUrl ? params.photoUrl : existing.avatar_url;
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
        [existing.id, nextTgUsername, params.photoUrl || '', Boolean(params.isPremium)],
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
        avatarUrl: params.avatarUrl || '',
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
  created_at: Date;
  updated_at: Date;
}

export async function createEmailVerificationChallengeDb(
  params: {
    email: string;
    userId?: string | null;
    codeHash: string;
    codeSalt: string;
    expiresAt: number;
    maxAttempts?: number;
  },
  pool?: pg.Pool
): Promise<{ id: string; expiresAt: number }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const id = `ev-${crypto.randomBytes(12).toString('hex')}`;
  const maxAttempts = params.maxAttempts ?? EMAIL_CODE_MAX_ATTEMPTS;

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
  pool?: pg.Pool
): Promise<VerifyCodeResult> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanCode = rawCode.trim();
  const isSixDigits = /^\d{6}$/.test(cleanCode);

  return withTransaction(async (client) => {
    const res = await dbQuery<PgEmailVerificationRow>(
      `SELECT *
       FROM email_verifications
       WHERE email = $1 AND status = 'pending'
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [cleanEmail],
      client
    );
    const record = res.rows[0];
    if (!record) {
      return {
        ok: false,
        status: 400,
        reason: 'missing',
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
        ok: false,
        status: 400,
        reason: 'expired',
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
        ok: false,
        status: 429,
        reason: 'locked',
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
          ok: false,
          status: 429,
          reason: 'locked',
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
        ok: false,
        status: 400,
        reason: 'invalid',
        remainingAttempts,
        error: `Invalid verification code. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining.`,
      };
    }

    const proof = issueEmailProofToken({
      email: cleanEmail,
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
        ok: false,
        status: 400,
        reason: 'missing',
        error: 'This verification code has already been used. Please request a new code.',
      };
    }

    return {
      ok: true,
      email: cleanEmail,
      userId: record.user_id || undefined,
      emailVerificationToken: proof.token,
      verificationExpiresAt: proof.expiresAt,
    };
  }, pool);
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
  },
  client?: Queryable
): Promise<void> {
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
    [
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
    ],
    client
  );
}

export async function saveUserPrivacyTx(
  priv: DomainUserPrivacy,
  relationSetsToSync: Partial<Record<RelationType, string[]>>,
  profileMeta?: { name?: string; username?: string; avatar?: string; bio?: string; isVerified?: boolean }
): Promise<void> {
  await withTransaction(async (client) => {
    await ensureUserStub(priv.userId, profileMeta, client);
    if (
      profileMeta &&
      (profileMeta.name ||
        profileMeta.username ||
        profileMeta.avatar !== undefined ||
        profileMeta.bio !== undefined)
    ) {
      const existing = await findUserById(priv.userId, client);
      await upsertUser(
        {
          id: priv.userId,
          name: profileMeta.name || existing?.name || 'Creator',
          username: profileMeta.username || existing?.username || priv.userId,
          avatarUrl: profileMeta.avatar !== undefined ? profileMeta.avatar : existing?.avatar_url || '',
          bio: profileMeta.bio,
          isVerified:
            typeof profileMeta.isVerified === 'boolean'
              ? profileMeta.isVerified
              : Boolean(existing?.is_verified),
        },
        client
      );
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
  });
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
    values.push(`%${cleanQuery}%`);
    whereClause += ` AND (LOWER(ud.username) LIKE $${values.length} OR LOWER(ud.name) LIKE $${values.length})`;
  }

  if (viewerId) {
    values.push(viewerId);
    whereClause += ` AND ud.user_id <> $${values.length}`;
    whereClause += ` AND NOT EXISTS (
      SELECT 1 FROM user_relationships ur
      WHERE (ur.user_id = $${values.length} AND ur.target_id = ud.user_id AND ur.relation_type = 'block')
         OR (ur.user_id = ud.user_id AND ur.target_id = $${values.length} AND ur.relation_type = 'block')
    )`;
    whereClause += ` AND (
      COALESCE(up.is_private, false) = false
      OR ud.user_id = $${values.length}
      OR EXISTS (
        SELECT 1 FROM user_relationships ur2
        WHERE ur2.user_id = $${values.length} AND ur2.target_id = ud.user_id AND ur2.relation_type = 'follow'
      )
    )`;
  }

  values.push(safeLimit);

  const sql = `
    SELECT 
      ud.user_id,
      ud.name,
      ud.username,
      ud.avatar_url,
      ud.bio,
      ud.is_verified,
      ud.is_premium,
      (SELECT COUNT(*) FROM user_relationships r WHERE r.target_id = ud.user_id AND r.relation_type = 'follow') as followers_count
    FROM user_directory ud
    LEFT JOIN user_privacy up ON up.user_id = ud.user_id
    ${whereClause}
    ORDER BY followers_count DESC, ud.name ASC
    LIMIT $${values.length}
  `;

  const res = await dbQuery(sql, values);
  return res.rows.map((r) => ({
    id: r.user_id,
    name: r.name || r.username,
    username: r.username,
    avatar: r.avatar_url || '',
    bio: r.bio || undefined,
    isVerified: Boolean(r.is_verified),
    isPremium: Boolean(r.is_premium),
    followersCount: Number(r.followers_count || 0),
  }));
}
