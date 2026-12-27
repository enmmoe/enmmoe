import {
  normalizeAndValidateEmail,
  sanitizeRegistrationBio,
  sanitizeRegistrationName,
  validateAndSanitizeAvatar,
  validateRegistrationUsername,
} from './emailVerification.js';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, validatePasswordLength } from './auth.js';
import { parseAdultBirthDate } from './telegramAuth.js';

export class InvalidAvatarError extends Error {
  status = 400;
  constructor(message = 'Invalid avatar URL.') {
    super(message);
    this.name = 'InvalidAvatarError';
  }
}

export type RegistrationInputResult =
  | {
      ok: true;
      cleanName: string;
      cleanUsername: string;
      cleanEmail: string;
      cleanPassword: string;
      cleanAvatar: string;
      cleanBio: string;
      birthDate: string;
      age: number;
    }
  | {
      ok: false;
      status: 400 | 403;
      error: string;
      reason: 'name' | 'username' | 'email' | 'password' | 'avatar' | 'age';
    };

/**
 * Validates all email registration inputs including mandatory server-side 18+ age
 * verification via parseAdultBirthDate(). Must run before password hashing, email
 * proof consumption, credential creation, or user creation.
 * Birth date is validated only and never persisted by this helper.
 */
export function validateEmailRegistrationInput(
  body: Record<string, unknown> | null | undefined,
  nowDate = new Date()
): RegistrationInputResult {
  const input = body || {};
  const cleanName = sanitizeRegistrationName(input.name);
  const cleanUsername = validateRegistrationUsername(input.username);
  const cleanEmail = normalizeAndValidateEmail(input.email);
  const avatarCheck = validateAndSanitizeAvatar(input.avatar);
  const cleanBio = sanitizeRegistrationBio(input.bio);

  if (!cleanName) {
    return { ok: false, status: 400, reason: 'name', error: 'Display name is required.' };
  }
  if (!cleanUsername) {
    return {
      ok: false,
      status: 400,
      reason: 'username',
      error: 'Username must be 2-32 characters using lowercase letters, numbers, underscores, or periods.',
    };
  }
  if (!cleanEmail) {
    return {
      ok: false,
      status: 400,
      reason: 'email',
      error: 'A valid verified email address is required.',
    };
  }

  const passwordCheck = validatePasswordLength(input.password, {
    minLength: MIN_PASSWORD_LENGTH,
    maxLength: MAX_PASSWORD_LENGTH,
  });
  if (passwordCheck.ok === false) {
    return { ok: false, status: 400, reason: 'password', error: passwordCheck.error };
  }

  if (avatarCheck.ok === false) {
    return { ok: false, status: 400, reason: 'avatar', error: avatarCheck.error };
  }

  const ageCheck = parseAdultBirthDate(input.birthDate, nowDate);
  if (ageCheck.ok === false) {
    return { ok: false, status: ageCheck.status, reason: 'age', error: ageCheck.error };
  }

  return {
    ok: true,
    cleanName,
    cleanUsername,
    cleanEmail,
    cleanPassword: passwordCheck.password,
    cleanAvatar: avatarCheck.avatar,
    cleanBio,
    birthDate: ageCheck.birthDate,
    age: ageCheck.age,
  };
}

/**
 * Validates an optional client-supplied avatar field so unsafe protocols, SVG data URIs,
 * control characters, and malformed values are rejected even when the route ignores
 * client profile fields and uses trusted server records instead.
 */
export function validateOptionalAvatarField(
  raw: unknown
): { ok: true } | { ok: false; status: 400; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true };
  }
  const check = validateAndSanitizeAvatar(raw);
  if (check.ok === false) {
    return { ok: false, status: 400, error: check.error };
  }
  return { ok: true };
}

/**
 * Defense-in-depth sanitizer used immediately before any DB avatar_url write.
 * Throws InvalidAvatarError (HTTP 400) if an unsafe URL ever reaches a repository writer.
 */
export function assertSafeAvatarForWrite(raw: unknown): string {
  const check = validateAndSanitizeAvatar(raw);
  if (check.ok === false) {
    throw new InvalidAvatarError(check.error);
  }
  return check.avatar;
}

export interface TrustedProfileSnapshot {
  name: string;
  username: string;
  avatar: string;
  isVerified: boolean;
}

/**
 * Resolves a user's displayed identity strictly from trusted server/database records.
 * Never accepts client-supplied name, username, avatar, or verification status.
 */
export function resolveTrustedUserProfile(
  record:
    | {
        name?: string | null;
        username?: string | null;
        avatar_url?: string | null;
        avatar?: string | null;
        is_verified?: boolean | null;
        isVerified?: boolean | null;
      }
    | null
    | undefined,
  fallbackUsername: string,
  fallbackName?: string
): TrustedProfileSnapshot {
  const safeAvatar = validateAndSanitizeAvatar(record?.avatar_url ?? record?.avatar ?? '');
  return {
    name: String(record?.name || fallbackName || fallbackUsername || 'Creator').slice(0, 60),
    username: String(record?.username || fallbackUsername || 'creator').slice(0, 40),
    avatar: safeAvatar.ok ? safeAvatar.avatar : '',
    isVerified: Boolean(record?.is_verified ?? record?.isVerified),
  };
}

/**
 * Validates an optional Telegram requested username strictly using the shared
 * validateRegistrationUsername() validator instead of silently stripping characters.
 */
export function validateTelegramUsernameInput(
  raw: unknown
): { ok: true; username: string | undefined } | { ok: false; status: 400; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, username: undefined };
  }
  if (typeof raw === 'string' && raw.trim() === '') {
    return { ok: true, username: undefined };
  }
  const validated = validateRegistrationUsername(raw);
  if (!validated) {
    return {
      ok: false,
      status: 400,
      error: 'Username must be 2-32 characters using lowercase letters, numbers, underscores, or periods.',
    };
  }
  return { ok: true, username: validated };
}

/**
 * Validates and sanitizes a Telegram photoUrl consistently across PostgreSQL and JSON fallback.
 */
export function validateTelegramAvatarInput(
  raw: unknown
): { ok: true; avatar: string } | { ok: false; status: 400; error: string } {
  const check = validateAndSanitizeAvatar(raw);
  if (check.ok === false) {
    return { ok: false, status: 400, error: check.error };
  }
  return { ok: true, avatar: check.avatar };
}
