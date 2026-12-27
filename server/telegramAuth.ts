import crypto from 'crypto';

export interface VerifiedTelegramUserData {
  telegramId: string;
  telegramUsername?: string;
  firstName: string;
  lastName?: string;
  displayName: string;
  photoUrl?: string;
  languageCode?: string;
  isPremium: boolean;
  authDate: number;
  queryId?: string;
  hashPrefix: string;
}

export type VerifyTelegramInitDataResult =
  | { ok: true; data: VerifiedTelegramUserData }
  | {
      ok: false;
      status: 400 | 401;
      code:
        | 'malformed_init_data'
        | 'missing_hash'
        | 'invalid_signature'
        | 'missing_auth_date'
        | 'expired_auth_date'
        | 'future_auth_date'
        | 'invalid_user_payload'
        | 'bot_not_allowed';
      error: string;
    };

export const DEFAULT_TELEGRAM_AUTH_MAX_AGE_SECONDS = 3600; // 1 hour
export const MAX_TELEGRAM_FUTURE_SKEW_SECONDS = 60;
const MAX_INIT_DATA_LENGTH = 8192;

function stripControlChars(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
}

function sanitizeHttpsUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  if (/[\u0000-\u001F\u007F]/.test(raw)) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function sanitizeTelegramHandle(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 32);
  return clean.length >= 1 ? clean : undefined;
}

function sanitizeLanguageCode(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().toLowerCase().slice(0, 12);
  if (/^[a-z]{2}(?:-[a-z0-9]{2,4})?$/.test(clean)) {
    return clean;
  }
  return undefined;
}

export function resolveTelegramMaxAuthAgeSeconds(override?: number): number {
  const raw =
    typeof override === 'number' && Number.isFinite(override)
      ? override
      : Number(process.env.TELEGRAM_AUTH_MAX_AGE_SECONDS);
  if (!Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_TELEGRAM_AUTH_MAX_AGE_SECONDS;
  }
  return Math.min(86400, Math.max(60, Math.floor(raw)));
}

/**
 * Cryptographically verifies Telegram WebApp initData per Telegram's documented algorithm:
 *   secret_key = HMAC-SHA256("WebAppData", bot_token)
 *   expected_hash = HMAC-SHA256(secret_key, data_check_string)
 */
export function verifyTelegramInitData(
  rawInitData: unknown,
  botToken: string,
  options?: { maxAgeSeconds?: number; nowMs?: number }
): VerifyTelegramInitDataResult {
  if (typeof rawInitData !== 'string') {
    return {
      ok: false,
      status: 400,
      code: 'malformed_init_data',
      error: 'Telegram initData must be a non-empty string.',
    };
  }
  const trimmed = rawInitData.trim();
  if (!trimmed || trimmed.length > MAX_INIT_DATA_LENGTH) {
    return {
      ok: false,
      status: 400,
      code: 'malformed_init_data',
      error: 'Telegram initData is empty or exceeds maximum allowed size.',
    };
  }

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(trimmed);
  } catch {
    return {
      ok: false,
      status: 400,
      code: 'malformed_init_data',
      error: 'Malformed Telegram initData query string.',
    };
  }

  const seenKeys = new Set<string>();
  const dataEntries: Array<[string, string]> = [];
  let providedHash = '';

  for (const [key, value] of params.entries()) {
    if (seenKeys.has(key)) {
      return {
        ok: false,
        status: 400,
        code: 'malformed_init_data',
        error: 'Duplicate parameter detected in Telegram initData.',
      };
    }
    seenKeys.add(key);
    if (key === 'hash') {
      providedHash = value.trim().toLowerCase();
    } else {
      dataEntries.push([key, value]);
    }
  }

  if (!providedHash) {
    return {
      ok: false,
      status: 401,
      code: 'missing_hash',
      error: 'Telegram authentication signature is missing.',
    };
  }

  if (!/^[a-f0-9]{64}$/.test(providedHash)) {
    return {
      ok: false,
      status: 401,
      code: 'invalid_signature',
      error: 'Telegram authentication signature has an invalid format.',
    };
  }

  if (dataEntries.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'malformed_init_data',
      error: 'Telegram initData contains no signed fields.',
    };
  }

  dataEntries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const dataCheckString = dataEntries.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken, 'utf8').digest();
  const expectedDigest = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString, 'utf8')
    .digest();
  const providedDigest = Buffer.from(providedHash, 'hex');

  if (
    expectedDigest.length !== providedDigest.length ||
    !crypto.timingSafeEqual(expectedDigest, providedDigest)
  ) {
    return {
      ok: false,
      status: 401,
      code: 'invalid_signature',
      error: 'Invalid Telegram authentication signature.',
    };
  }

  const fieldMap = new Map<string, string>(dataEntries);
  const authDateRaw = fieldMap.get('auth_date');
  if (!authDateRaw || !/^\d+$/.test(authDateRaw.trim())) {
    return {
      ok: false,
      status: 400,
      code: 'missing_auth_date',
      error: 'Telegram initData is missing a valid auth_date.',
    };
  }

  const authDateSec = Number(authDateRaw.trim());
  if (!Number.isSafeInteger(authDateSec) || authDateSec <= 0) {
    return {
      ok: false,
      status: 400,
      code: 'missing_auth_date',
      error: 'Telegram auth_date is invalid.',
    };
  }

  const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
  if (authDateSec > nowSec + MAX_TELEGRAM_FUTURE_SKEW_SECONDS) {
    return {
      ok: false,
      status: 401,
      code: 'future_auth_date',
      error: 'Telegram authentication timestamp is invalid.',
    };
  }

  const maxAgeSeconds = resolveTelegramMaxAuthAgeSeconds(options?.maxAgeSeconds);
  if (nowSec - authDateSec > maxAgeSeconds) {
    return {
      ok: false,
      status: 401,
      code: 'expired_auth_date',
      error: 'Telegram authentication session has expired. Please reopen the app in Telegram.',
    };
  }

  const rawUserJson = fieldMap.get('user');
  if (!rawUserJson) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_user_payload',
      error: 'Telegram initData is missing user details.',
    };
  }

  let parsedUser: unknown;
  try {
    parsedUser = JSON.parse(rawUserJson);
  } catch {
    return {
      ok: false,
      status: 400,
      code: 'invalid_user_payload',
      error: 'Malformed Telegram user payload.',
    };
  }

  if (!parsedUser || typeof parsedUser !== 'object' || Array.isArray(parsedUser)) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_user_payload',
      error: 'Telegram user payload must be an object.',
    };
  }

  const userObj = parsedUser as Record<string, unknown>;
  if (userObj.is_bot === true) {
    return {
      ok: false,
      status: 400,
      code: 'bot_not_allowed',
      error: 'Telegram bot accounts cannot sign in.',
    };
  }

  if (typeof userObj.id !== 'number' || !Number.isSafeInteger(userObj.id) || userObj.id <= 0) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_user_payload',
      error: 'Telegram user payload has an invalid numeric ID.',
    };
  }

  const rawFirstName = typeof userObj.first_name === 'string' ? stripControlChars(userObj.first_name) : '';
  const firstName = rawFirstName.slice(0, 60);
  if (!firstName) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_user_payload',
      error: 'Telegram user payload is missing first_name.',
    };
  }

  const rawLastName = typeof userObj.last_name === 'string' ? stripControlChars(userObj.last_name) : '';
  const lastName = rawLastName ? rawLastName.slice(0, 60) : undefined;
  const displayName = [firstName, lastName].filter(Boolean).join(' ').slice(0, 60);
  const telegramUsername = sanitizeTelegramHandle(userObj.username);
  const photoUrl = sanitizeHttpsUrl(userObj.photo_url);
  const languageCode = sanitizeLanguageCode(userObj.language_code);
  const queryIdRaw = fieldMap.get('query_id');
  const queryId =
    typeof queryIdRaw === 'string' && stripControlChars(queryIdRaw)
      ? stripControlChars(queryIdRaw).slice(0, 128)
      : undefined;

  return {
    ok: true,
    data: {
      telegramId: String(userObj.id),
      telegramUsername,
      firstName,
      lastName,
      displayName,
      photoUrl,
      languageCode,
      isPremium: Boolean(userObj.is_premium),
      authDate: authDateSec,
      queryId,
      hashPrefix: providedHash.slice(0, 12),
    },
  };
}

export type BirthDateValidationResult =
  | { ok: true; birthDate: string; age: number }
  | { ok: false; status: 400 | 403; error: string };

export function parseAdultBirthDate(rawBirthDate: unknown, nowDate = new Date()): BirthDateValidationResult {
  if (typeof rawBirthDate !== 'string') {
    return {
      ok: false,
      status: 400,
      error: 'A valid date of birth (YYYY-MM-DD) is required to register.',
    };
  }
  const clean = rawBirthDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) {
    return {
      ok: false,
      status: 400,
      error: 'Date of birth must be formatted as YYYY-MM-DD.',
    };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Please enter a valid calendar date of birth.',
    };
  }

  const todayY = nowDate.getUTCFullYear();
  const todayM = nowDate.getUTCMonth() + 1;
  const todayD = nowDate.getUTCDate();

  let age = todayY - year;
  if (todayM < month || (todayM === month && todayD < day)) {
    age -= 1;
  }

  if (age < 0 || age > 120) {
    return {
      ok: false,
      status: 400,
      error: 'Please enter a valid date of birth.',
    };
  }

  if (age < 18) {
    return {
      ok: false,
      status: 403,
      error: 'You must be at least 18 years old to create an account.',
    };
  }

  return { ok: true, birthDate: clean, age };
}

export function sanitizeUsernameBase(
  telegramUsername: string | undefined,
  firstName: string,
  telegramId: string
): string {
  const seed = (telegramUsername || firstName || '')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.]|[_.]$/g, '');
  let base = seed.slice(0, 24);
  if (base.length < 3) {
    const suffix = telegramId.slice(-6) || 'user';
    base = `${base ? `${base}_` : 'tg_'}${suffix}`.slice(0, 24);
  }
  return base;
}

export function generateUniqueUsernameCandidates(
  telegramUsername: string | undefined,
  firstName: string,
  telegramId: string
): string[] {
  const base = sanitizeUsernameBase(telegramUsername, firstName, telegramId);
  const idTail = telegramId.slice(-4) || '1';
  const candidates = [
    base,
    `${base.slice(0, 28)}_tg`,
    `${base.slice(0, 26)}_${idTail}`,
  ];
  for (let i = 1; i <= 15; i++) {
    candidates.push(`${base.slice(0, 27)}_${i}`);
  }
  for (let i = 0; i < 6; i++) {
    candidates.push(`${base.slice(0, 24)}_${crypto.randomBytes(3).toString('hex')}`);
  }
  return Array.from(new Set(candidates.map((c) => c.slice(0, 32))));
}
