import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type pg from 'pg';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  SESSION_COOKIE_NAME,
  activeSessionsByJti,
  hashPassword,
  issueSessionTokenAsync,
  resolveAuthorizedUserId,
  revokeSessionAsync,
  setSessionCookie,
  validatePasswordLength,
  verifyPassword,
  verifySessionTokenAsync,
  type AuthenticatedRequest,
} from '../server/auth.js';
import {
  EMAIL_CODE_MAX_ATTEMPTS,
  createEmailVerificationChallenge,
  issueEmailProofToken,
  markEmailProofConsumed,
  normalizeAndValidateEmail,
  sanitizeRegistrationBio,
  sanitizeRegistrationName,
  validateAndSanitizeAvatar,
  validateRegistrationUsername,
  verifyEmailProofToken,
  verifyEmailVerificationCode,
} from '../server/emailVerification.js';
import {
  EmailVerificationProofError,
  RegistrationConflictError,
  registerUserAtomicTx,
  saveUserPrivacyTx,
  type DomainUserPrivacy,
} from '../server/pgRepositories.js';
import {
  ApiError,
  DEFAULT_API_TIMEOUT_MS,
  SESSION_EXPIRED_EVENT,
  apiFetch,
  authApi,
  clearAuthSession,
  getAuthenticatedUserId,
  isAuthExpiredError,
  isRetryableNetworkError,
  setAuthenticatedUserId,
} from '../src/utils/socialSync.js';

interface RecordedQuery {
  text: string;
  values: unknown[];
}

function makeMockPool(handler: (text: string, values: unknown[], clientState: { queries: RecordedQuery[] }) => any): {
  pool: pg.Pool;
  queries: RecordedQuery[];
  txEvents: string[];
} {
  const queries: RecordedQuery[] = [];
  const txEvents: string[] = [];
  const client = {
    query: async (text: string, values: unknown[] = []) => {
      const normalized = String(text).trim();
      if (normalized === 'BEGIN' || normalized === 'COMMIT' || normalized === 'ROLLBACK') {
        txEvents.push(normalized);
        return { rows: [], rowCount: 0 };
      }
      queries.push({ text: normalized, values });
      return handler(normalized, values, { queries });
    },
    release: () => {},
  };
  const pool = {
    connect: async () => client,
    query: client.query,
  } as unknown as pg.Pool;
  return { pool, queries, txEvents };
}

function basePrivacy(userId: string): DomainUserPrivacy {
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

function createMockRes() {
  const state: { statusCode: number; body: any; headers: Record<string, string | string[]> } = {
    statusCode: 200,
    body: undefined,
    headers: {},
  };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(payload: any) {
      state.body = payload;
      return this;
    },
    setHeader(key: string, val: string | string[]) {
      state.headers[key.toLowerCase()] = val;
      return this;
    },
    getHeader(key: string) {
      return state.headers[key.toLowerCase()];
    },
  } as any;
  return { res, state };
}

async function runTest(name: string, fn: () => Promise<void> | void) {
  await fn();
  console.log(`PASS: ${name}`);
}

async function main() {
  await runTest('Registration input validation (name, email, username, bio)', () => {
    assert.equal(normalizeAndValidateEmail('  Alice@Example.COM \n'), 'alice@example.com');
    assert.equal(normalizeAndValidateEmail('not-an-email'), null);
    assert.equal(normalizeAndValidateEmail(`${'a'.repeat(250)}@b.com`), null);

    assert.equal(sanitizeRegistrationName('  Alex\u0000  Reader  '), 'Alex Reader');
    assert.equal(sanitizeRegistrationName('x'.repeat(100)).length, 60);

    assert.equal(validateRegistrationUsername('alice_01.ok'), 'alice_01.ok');
    assert.equal(validateRegistrationUsername('a'), null);
    assert.equal(validateRegistrationUsername('a'.repeat(33)), null);
    assert.equal(validateRegistrationUsername('bad name!'), null);
    assert.equal(validateRegistrationUsername('bad$user'), null);
    assert.equal(validateRegistrationUsername('..'), null);

    assert.equal(sanitizeRegistrationBio('hello\r\nworld\u0007'), 'hello\nworld');
    assert.equal(sanitizeRegistrationBio('b'.repeat(400)).length, 300);
  });

  await runTest('Password length boundaries and scrypt DoS protection', () => {
    assert.equal(MIN_PASSWORD_LENGTH, 8);
    assert.equal(MAX_PASSWORD_LENGTH, 128);

    assert.equal(validatePasswordLength('1234567').ok, false);
    assert.equal(validatePasswordLength('12345678').ok, true);
    assert.equal(validatePasswordLength('p'.repeat(128)).ok, true);
    const tooLong = validatePasswordLength('p'.repeat(129));
    assert.equal(tooLong.ok, false);
    if (tooLong.ok === false) {
      assert.match(tooLong.error, /128/);
    }
    assert.equal(validatePasswordLength(12345678).ok, false);

    // Login mode allows minLength: 1 while still enforcing maxLength: 128
    assert.equal(validatePasswordLength('x', { minLength: 1 }).ok, true);
    assert.equal(validatePasswordLength('', { minLength: 1 }).ok, false);
    assert.equal(validatePasswordLength('x'.repeat(129), { minLength: 1 }).ok, false);

    // No silent truncation in hashPassword
    assert.throws(() => hashPassword('z'.repeat(129)), /128/);
    assert.throws(() => hashPassword('z'.repeat(50_000)), /128/);
  });

  await runTest('Password hashing and verification compatibility', () => {
    const pw = 'CorrectHorseBatteryStaple!2026';
    const { hash, salt } = hashPassword(pw);
    assert.equal(salt.length, 32); // 16 random bytes hex
    assert.equal(hash.length, 128); // 64 derived bytes hex
    assert.equal(verifyPassword(pw, salt, hash), true);
    assert.equal(verifyPassword('wrong-password', salt, hash), false);
    assert.equal(verifyPassword(pw + ' ', salt, hash), false);
    // Max-length password round-trip works
    const maxPw = 'A'.repeat(MAX_PASSWORD_LENGTH);
    const maxHashed = hashPassword(maxPw);
    assert.equal(verifyPassword(maxPw, maxHashed.salt, maxHashed.hash), true);
    assert.equal(verifyPassword(maxPw + 'B', maxHashed.salt, maxHashed.hash), false);
    assert.equal(verifyPassword('B'.repeat(10_000), maxHashed.salt, maxHashed.hash), false);
  });

  await runTest('Avatar URL validation rejects unsafe protocols and SVG, allows valid URLs & clear', () => {
    assert.deepEqual(validateAndSanitizeAvatar(''), { ok: true, avatar: '' });
    assert.deepEqual(validateAndSanitizeAvatar('   '), { ok: true, avatar: '' });
    assert.deepEqual(validateAndSanitizeAvatar(undefined), { ok: true, avatar: '' });
    assert.deepEqual(validateAndSanitizeAvatar(null), { ok: true, avatar: '' });
    assert.deepEqual(validateAndSanitizeAvatar('/assets/avatar-1.png'), {
      ok: true,
      avatar: '/assets/avatar-1.png',
    });
    const httpsRes = validateAndSanitizeAvatar('https://ik.imagekit.io/enmmoe/a.webp');
    assert.equal(httpsRes.ok, true);
    const pngData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    assert.equal(validateAndSanitizeAvatar(pngData).ok, true);

    assert.equal(validateAndSanitizeAvatar('javascript:alert(1)').ok, false);
    assert.equal(validateAndSanitizeAvatar('JAVASCRIPT:alert(1)').ok, false);
    assert.equal(validateAndSanitizeAvatar('vbscript:msgbox(1)').ok, false);
    assert.equal(validateAndSanitizeAvatar('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=').ok, false);
    assert.equal(validateAndSanitizeAvatar('data:text/html,<script>alert(1)</script>').ok, false);
    assert.equal(validateAndSanitizeAvatar('//evil.example/avatar.png').ok, false);
    assert.equal(validateAndSanitizeAvatar('ftp://example.com/a.png').ok, false);
    assert.equal(validateAndSanitizeAvatar('not a url').ok, false);
    assert.equal(validateAndSanitizeAvatar({ url: 'https://example.com/a.png' }).ok, false);
    assert.equal(validateAndSanitizeAvatar('https://example.com/a.png\n').ok, false);
    assert.equal(validateAndSanitizeAvatar('https://example.com/a.png\r\n').ok, false);
    assert.equal(validateAndSanitizeAvatar('https://example.com/a\u0000.png').ok, false);
  });

  await runTest('saveUserPrivacyTx prevents self-verified badge promotion, preserves verified accounts, supports explicit avatar clear', async () => {
    // Case 1: unverified user stays unverified even if extra isVerified field passed at runtime
    const mockUnverified = makeMockPool((text) => {
      if (text.startsWith('SELECT * FROM users WHERE id =')) {
        return {
          rows: [
            {
              id: 'u-1',
              name: 'Reader',
              username: 'reader_one',
              avatar_url: 'https://ik.imagekit.io/enmmoe/old.png',
              bio: '',
              is_verified: false,
            },
          ],
          rowCount: 1,
        };
      }
      return { rows: [{ id: 'u-1', is_verified: false }], rowCount: 1 };
    });

    await saveUserPrivacyTx(
      basePrivacy('u-1'),
      {},
      { bio: 'Updated bio', avatar: '', isVerified: true } as any,
      mockUnverified.pool
    );

    const upsertCall1 = mockUnverified.queries.find((q) => q.text.startsWith('INSERT INTO users (id, name, username, avatar_url, bio, is_verified'));
    assert.ok(upsertCall1, 'Expected upsertUser query');
    assert.equal(upsertCall1.values[5], false, 'Client must never promote is_verified to true');

    const clearAvatarCall = mockUnverified.queries.find((q) =>
      q.text.includes("UPDATE users SET avatar_url = ''")
    );
    assert.ok(clearAvatarCall, 'Expected explicit avatar_url clear when avatar === ""');
    assert.deepEqual(mockUnverified.txEvents, ['BEGIN', 'COMMIT']);

    // Case 2: already verified user remains verified
    const mockVerified = makeMockPool((text) => {
      if (text.startsWith('SELECT * FROM users WHERE id =')) {
        return {
          rows: [
            {
              id: 'u-2',
              name: 'Verified Creator',
              username: 'verified_creator',
              avatar_url: 'https://ik.imagekit.io/enmmoe/v.png',
              bio: 'hi',
              is_verified: true,
            },
          ],
          rowCount: 1,
        };
      }
      return { rows: [{ id: 'u-2', is_verified: true }], rowCount: 1 };
    });

    await saveUserPrivacyTx(
      basePrivacy('u-2'),
      {},
      { bio: 'New bio', isVerified: false } as any,
      mockVerified.pool
    );

    const upsertCall2 = mockVerified.queries.find((q) => q.text.startsWith('INSERT INTO users (id, name, username, avatar_url, bio, is_verified'));
    assert.ok(upsertCall2);
    assert.equal(upsertCall2.values[5], true, 'Existing verified account must remain verified');
    assert.equal(
      mockVerified.queries.some((q) => q.text.includes("UPDATE users SET avatar_url = ''")),
      false,
      'Omitting avatar must not clear existing avatar_url'
    );
  });

  await runTest('saveUserPrivacyTx enforces transactional username advisory lock and maps 409 conflicts', async () => {
    const conflictMock = makeMockPool((text) => {
      if (text.startsWith('SELECT * FROM users WHERE LOWER(username) =')) {
        return { rows: [{ id: 'other-user', username: 'taken_name' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });

    await assert.rejects(
      () =>
        saveUserPrivacyTx(
          basePrivacy('u-1'),
          {},
          { username: 'taken_name' },
          conflictMock.pool
        ),
      (err: unknown) => err instanceof RegistrationConflictError && err.status === 409
    );
    assert.ok(
      conflictMock.queries.some(
        (q) =>
          q.text.includes('pg_advisory_xact_lock') &&
          q.values[0] === 'reg:username:taken_name'
      ),
      'Expected advisory lock on reg:username:<name>'
    );
    assert.deepEqual(conflictMock.txEvents, ['BEGIN', 'ROLLBACK']);

    // PG unique violation 23505 mapped cleanly to RegistrationConflictError(409)
    const uniqueErrMock = makeMockPool((text) => {
      if (text.startsWith('INSERT INTO users (id, name, username, avatar_url, bio, is_verified')) {
        const err: any = new Error('duplicate key');
        err.code = '23505';
        err.constraint = 'users_username_lower_uidx';
        throw err;
      }
      if (text.startsWith('SELECT * FROM users WHERE id =')) {
        return { rows: [{ id: 'u-1', name: 'A', username: 'old', avatar_url: '', bio: '', is_verified: false }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });

    await assert.rejects(
      () =>
        saveUserPrivacyTx(
          basePrivacy('u-1'),
          {},
          { username: 'race_name' },
          uniqueErrMock.pool
        ),
      (err: unknown) => err instanceof RegistrationConflictError && err.status === 409
    );
    assert.deepEqual(uniqueErrMock.txEvents, ['BEGIN', 'ROLLBACK']);
  });

  await runTest('Email verification code lockout and single-use proof (in-memory)', () => {
    const email = 'verify-test@example.com';
    const { code } = createEmailVerificationChallenge(email);

    // 4 wrong attempts leave 1 remaining
    for (let i = 1; i < EMAIL_CODE_MAX_ATTEMPTS; i++) {
      const bad = verifyEmailVerificationCode(email, '000000' === code ? '999999' : '000000');
      assert.equal(bad.ok, false);
      if (bad.ok === false) assert.equal(bad.status, 400);
    }
    // 5th wrong attempt locks challenge
    const locked = verifyEmailVerificationCode(email, '000000' === code ? '999999' : '000000');
    assert.equal(locked.ok, false);
    if (locked.ok === false) {
      assert.equal(locked.status, 429);
      assert.equal(locked.reason, 'locked');
    }

    // Fresh challenge succeeds once, then code cannot be reused
    const second = createEmailVerificationChallenge(email);
    const verified = verifyEmailVerificationCode(email, second.code);
    assert.equal(verified.ok, true);
    if (!verified.ok) throw new Error('expected verified');

    const replayCode = verifyEmailVerificationCode(email, second.code);
    assert.equal(replayCode.ok, false);

    // Proof token valid for matching email, rejected for wrong email, rejected after consume
    const wrongEmailProof = verifyEmailProofToken(verified.emailVerificationToken, 'other@example.com');
    assert.equal(wrongEmailProof.ok, false);

    const okProof = verifyEmailProofToken(verified.emailVerificationToken, email);
    assert.equal(okProof.ok, true);
    if (!okProof.ok) throw new Error('expected valid proof');

    markEmailProofConsumed(okProof.jti, email, okProof.expiresAt);
    const replayProof = verifyEmailProofToken(verified.emailVerificationToken, email);
    assert.equal(replayProof.ok, false);
  });

  await runTest('registerUserAtomicTx enforces single-use proof_jti and preserves proof on username conflict', async () => {
    const email = 'atomic@example.com';
    const proof = issueEmailProofToken({ email });
    let proofState: {
      id: string;
      email: string;
      status: string;
      proof_jti: string;
      proof_expires_at: Date;
      proof_consumed_at: Date | null;
    } = {
      id: 'ev-1',
      email,
      status: 'verified',
      proof_jti: proof.jti,
      proof_expires_at: new Date(proof.expiresAt),
      proof_consumed_at: null,
    };
    const takenUsernames = new Set<string>(['taken_user']);

    const mock = makeMockPool((text, values) => {
      if (text.includes('FROM email_verifications') && text.includes('WHERE proof_jti =')) {
        return { rows: [{ ...proofState }], rowCount: 1 };
      }
      if (text.startsWith('SELECT * FROM users WHERE LOWER(username) =')) {
        const u = String(values[0]);
        return takenUsernames.has(u) ? { rows: [{ id: 'existing', username: u }], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      if (text.includes('FROM user_auth_credentials')) {
        return { rows: [], rowCount: 0 };
      }
      if (text.startsWith('INSERT INTO users (')) {
        takenUsernames.add(String(values[2]));
        return { rows: [{ id: values[0], name: values[1], username: values[2] }], rowCount: 1 };
      }
      if (text.includes("SET status = 'consumed'")) {
        if (proofState.status !== 'verified' || proofState.proof_consumed_at !== null) {
          return { rows: [], rowCount: 0 };
        }
        proofState = { ...proofState, status: 'consumed', proof_consumed_at: new Date() };
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });

    const { hash, salt } = hashPassword('ValidPass123!');

    // Username conflict rolls back and leaves proof 'verified'
    await assert.rejects(
      () =>
        registerUserAtomicTx(
          {
            userId: 'u-new-1',
            name: 'Atomic User',
            username: 'taken_user',
            email,
            proofJti: proof.jti,
            passwordHash: hash,
            passwordSalt: salt,
            avatarUrl: '',
            bio: '',
          },
          mock.pool
        ),
      (err: unknown) => err instanceof RegistrationConflictError && err.field === 'username'
    );
    assert.equal(proofState.status, 'verified');

    // Retry with free username succeeds and consumes proof
    const created = await registerUserAtomicTx(
      {
        userId: 'u-new-1',
        name: 'Atomic User',
        username: 'free_user',
        email,
        proofJti: proof.jti,
        passwordHash: hash,
        passwordSalt: salt,
        avatarUrl: '',
        bio: '',
      },
      mock.pool
    );
    assert.equal(created.username, 'free_user');
    assert.equal(proofState.status, 'consumed');

    // Replaying the same proof is rejected
    await assert.rejects(
      () =>
        registerUserAtomicTx(
          {
            userId: 'u-new-2',
            name: 'Replay User',
            username: 'another_user',
            email,
            proofJti: proof.jti,
            passwordHash: hash,
            passwordSalt: salt,
            avatarUrl: '',
            bio: '',
          },
          mock.pool
        ),
      (err: unknown) => err instanceof EmailVerificationProofError
    );
  });

  await runTest('Session lifecycle, cookie flags, logout revocation, and cross-account ownership', async () => {
    const { token, session } = await issueSessionTokenAsync({
      userId: 'alice-1',
      username: 'alice',
      role: 'user',
    });
    const verified = await verifySessionTokenAsync(token);
    assert.ok(verified);
    assert.equal(verified.userId, 'alice-1');

    // Cookie flags on HTTPS include HttpOnly, SameSite=None, Secure, Partitioned
    const { res: cookieRes, state: cookieState } = createMockRes();
    setSessionCookie(
      { headers: { 'x-forwarded-proto': 'https' }, secure: true } as any,
      cookieRes,
      token,
      session.expiresAt
    );
    const setCookie = String(cookieState.headers['set-cookie'] || '');
    assert.ok(setCookie.includes(`${SESSION_COOKIE_NAME}=`));
    assert.ok(setCookie.includes('HttpOnly'));
    assert.ok(setCookie.includes('SameSite=None'));
    assert.ok(setCookie.includes('Secure'));
    assert.ok(setCookie.includes('Partitioned'));

    // Cross-account ownership checks via resolveAuthorizedUserId
    const reqAlice = { auth: { userId: 'alice-1', username: 'alice', role: 'user', sessionId: session.jti, expiresAt: session.expiresAt, authSource: 'cookie' } } as AuthenticatedRequest;
    const { res: resOk } = createMockRes();
    assert.equal(resolveAuthorizedUserId(reqAlice, resOk, 'alice-1'), 'alice-1');

    const { res: resOmitted } = createMockRes();
    assert.equal(resolveAuthorizedUserId(reqAlice, resOmitted, undefined), 'alice-1');

    const { res: resDeny, state: stateDeny } = createMockRes();
    assert.equal(resolveAuthorizedUserId(reqAlice, resDeny, 'bob-2'), null);
    assert.equal(stateDeny.statusCode, 403);

    // Account-scoped routes strictly reject mismatched userId even for admin sessions
    const reqAdmin = { auth: { userId: 'admin-1', username: 'owner', role: 'admin', sessionId: session.jti, expiresAt: session.expiresAt, authSource: 'cookie' } } as AuthenticatedRequest;
    const { res: resAdmin, state: stateAdmin } = createMockRes();
    assert.equal(resolveAuthorizedUserId(reqAdmin, resAdmin, 'bob-2'), null);
    assert.equal(stateAdmin.statusCode, 403);

    // Logout revocation invalidates session token
    await revokeSessionAsync(session.jti);
    assert.equal(await verifySessionTokenAsync(token), null);
    assert.equal(activeSessionsByJti.has(session.jti), false);
  });

  await runTest('apiFetch timeout, caller abort, 401, 5xx, network failure, and duplicate registration guard', async () => {
    assert.equal(DEFAULT_API_TIMEOUT_MS, 75_000);

    const origFetch = globalThis.fetch;
    const origWindow = (globalThis as any).window;
    let expiredEvents = 0;
    const mockWindow = {
      location: { hostname: 'localhost', protocol: 'http:', host: 'localhost:3000' },
      dispatchEvent: (ev: any) => {
        if (ev?.type === SESSION_EXPIRED_EVENT) expiredEvents += 1;
        return true;
      },
    };
    (globalThis as any).window = mockWindow;

    try {
      // 1. Timeout aborts cleanly and never dispatches SESSION_EXPIRED_EVENT
      setAuthenticatedUserId('alice-1');
      globalThis.fetch = ((_url: any, init: any) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        })) as any;

      await assert.rejects(
        () => apiFetch('/api/auth/me', { timeoutMs: 25 }),
        (err: unknown) =>
          err instanceof ApiError &&
          err.reason === 'timeout' &&
          err.status === 0 &&
          isRetryableNetworkError(err) &&
          !isAuthExpiredError(err)
      );
      assert.equal(expiredEvents, 0);
      assert.equal(getAuthenticatedUserId(), 'alice-1');

      // 2. Caller abort distinguishes 'aborted' from 'timeout'
      const caller = new AbortController();
      setTimeout(() => caller.abort(), 15);
      await assert.rejects(
        () => apiFetch('/api/auth/me', { timeoutMs: 5000, signal: caller.signal }),
        (err: unknown) =>
          err instanceof ApiError &&
          err.reason === 'aborted' &&
          !isRetryableNetworkError(err)
      );
      assert.equal(expiredEvents, 0);

      // 3. Network error preserves session and is retryable
      globalThis.fetch = (async () => {
        throw new TypeError('Failed to fetch');
      }) as any;
      await assert.rejects(
        () => authApi.me(),
        (err: unknown) =>
          err instanceof ApiError &&
          err.reason === 'network' &&
          isRetryableNetworkError(err)
      );
      assert.equal(getAuthenticatedUserId(), 'alice-1');

      // 4. HTTP 503 preserves session and is retryable
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: 'Service starting' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        })) as any;
      await assert.rejects(
        () => authApi.me(),
        (err: unknown) =>
          err instanceof ApiError &&
          err.status === 503 &&
          isRetryableNetworkError(err)
      );
      assert.equal(expiredEvents, 0);
      assert.equal(getAuthenticatedUserId(), 'alice-1');

      // 5. Headers (X-Requested-With, credentials) sent on every call; 401 triggers SESSION_EXPIRED_EVENT unless suppressed
      let seenHeader = '';
      let seenCredentials = '';
      globalThis.fetch = (async (_url: any, init: any) => {
        seenHeader = new Headers(init.headers).get('X-Requested-With') || '';
        seenCredentials = init.credentials || '';
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as any;
      const res401 = await apiFetch('/api/social/bootstrap');
      assert.equal(res401.status, 401);
      assert.equal(seenHeader, 'enmmoe');
      assert.equal(seenCredentials, 'include');
      assert.equal(expiredEvents, 1);
      assert.equal(getAuthenticatedUserId(), null);

      // authApi.me() clears authenticatedUserId on confirmed 401
      setAuthenticatedUserId('alice-1');
      await assert.rejects(
        () => authApi.me(),
        (err: unknown) => err instanceof ApiError && err.status === 401 && isAuthExpiredError(err)
      );
      assert.equal(getAuthenticatedUserId(), null);

      // 6. Concurrent duplicate authApi.register calls blocked
      let releaseRegister!: (v: Response) => void;
      globalThis.fetch = (() =>
        new Promise<Response>((resolve) => {
          releaseRegister = resolve;
        })) as any;
      const p1 = authApi.register({
        name: 'Alice',
        username: 'alice_ok',
        email: 'alice@example.com',
        emailVerificationToken: 'tok.sig',
        password: 'ValidPassword123',
        birthDate: '2000-06-15',
      });
      await assert.rejects(
        () =>
          authApi.register({
            name: 'Alice',
            username: 'alice_ok',
            email: 'alice@example.com',
            emailVerificationToken: 'tok.sig',
            password: 'ValidPassword123',
            birthDate: '2000-06-15',
          }),
        (err: unknown) => err instanceof ApiError && err.status === 409
      );
      releaseRegister(
        new Response(
          JSON.stringify({
            success: true,
            user: { id: 'u-alice', name: 'Alice', username: 'alice_ok', role: 'user' },
            expiresAt: Date.now() + 60_000,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await p1;
      clearAuthSession();
    } finally {
      globalThis.fetch = origFetch;
      (globalThis as any).window = origWindow;
    }
  });

  await runTest('Client profile sync removes isVerified and SettingsView disables unavailable email change', () => {
    const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    const syncKeysMatch = appSrc.match(/const syncKeys = \[([\s\S]*?)\] as const;/);
    assert.ok(syncKeysMatch, 'Expected syncKeys array in App.tsx');
    assert.equal(
      syncKeysMatch[1].includes("'isVerified'"),
      false,
      'App.tsx syncKeys must not include isVerified'
    );

    const serverSrc = fs.readFileSync(path.resolve('server.ts'), 'utf8');
    assert.equal(
      serverSrc.includes('isVerified: typeof isVerified'),
      false,
      'server.ts must not forward client isVerified'
    );
    assert.equal(
      serverSrc.includes('cleanAvatarInput ='),
      true,
      'server.ts POST /api/users/privacy must sanitize avatar via validateAndSanitizeAvatar'
    );

    const settingsSrc = fs.readFileSync(path.resolve('src/components/SettingsView.tsx'), 'utf8');
    assert.ok(settingsSrc.includes('email_change_unavailable_notice'));
    assert.ok(settingsSrc.includes('id="email-change-unavailable-notice"'));
    assert.equal(
      settingsSrc.includes('/api/email/send-verification'),
      false,
      'SettingsView must not call /api/email/send-verification while backend email-change route does not exist'
    );
    assert.equal(
      settingsSrc.includes('/api/email/verify-code'),
      false,
      'SettingsView must not call /api/email/verify-code while backend email-change route does not exist'
    );
    assert.equal(
      settingsSrc.includes('onUpdateUser({ email: verifiedEmail, isEmailVerified: true })'),
      false,
      'SettingsView must not locally pretend the email was changed'
    );
  });

  console.log('\nAll Stage 4B auth tests passed (11/11).');
}

main().catch((err) => {
  console.error('Stage 4B auth tests failed:', err);
  process.exit(1);
});
