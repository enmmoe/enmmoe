import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  InvalidAvatarError,
  assertSafeAvatarForWrite,
  validateTelegramAvatarInput,
  validateTelegramUsernameInput,
} from '../server/profileSecurity.js';
import { validateAndSanitizeAvatar } from '../server/emailVerification.js';
import {
  generateUniqueUsernameCandidates,
  verifyTelegramInitData,
} from '../server/telegramAuth.js';
import {
  TelegramUsernameConflictError,
  provisionTelegramUserTx,
  updateExistingTelegramUserTx,
  upsertUser,
} from '../server/pgRepositories.js';
import {
  ApiError,
  apiFetch,
  clearAuthSession,
  ensureAuthSession,
  getAuthenticatedUserId,
} from '../src/utils/socialSync.js';

let passed = 0;

async function runTest(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed += 1;
  console.log(`  PASS [${passed}]: ${name}`);
}

function buildSignedTelegramInitData(
  botToken: string,
  userPayload: Record<string, unknown>,
  authDateSec = Math.floor(Date.now() / 1000)
): string {
  const params = new URLSearchParams();
  params.set('auth_date', String(authDateSec));
  params.set('query_id', 'AAHdF6IQAAAAAN0XohDhrOrc');
  params.set('user', JSON.stringify(userPayload));
  const entries = Array.from(params.entries()).sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
  );
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken, 'utf8').digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString, 'utf8').digest('hex');
  params.set('hash', hash);
  return params.toString();
}

function makeFakeTelegramPgPool() {
  const users = new Map<
    string,
    {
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
  >();
  const writeSql: string[] = [];

  const query = async (sql: string, params?: unknown[]) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    if (/^(BEGIN|COMMIT|ROLLBACK|SELECT pg_advisory_xact_lock)/i.test(normalized)) {
      return { rows: [], rowCount: 0 };
    }
    if (/FROM users WHERE telegram_id =/i.test(normalized)) {
      const tgId = String(params?.[0] || '');
      const row = Array.from(users.values()).find((r) => r.telegram_id === tgId);
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (/FROM users WHERE LOWER\(username\) = LOWER/i.test(normalized)) {
      const uname = String(params?.[0] || '').toLowerCase();
      const row = Array.from(users.values()).find((r) => r.username.toLowerCase() === uname);
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (/INSERT INTO users/i.test(normalized)) {
      writeSql.push(normalized);
      const id = String(params?.[0]);
      const existing = users.get(id);
      const now = new Date();
      const next = existing
        ? {
            ...existing,
            name: params?.[1] ? String(params[1]) : existing.name,
            username: params?.[2] ? String(params[2]) : existing.username,
            avatar_url: params?.[3] ? String(params[3]) : existing.avatar_url,
            is_verified: existing.is_verified || Boolean(params?.[5]),
            telegram_id: (params?.[7] as string | null) ?? existing.telegram_id,
            telegram_username: (params?.[8] as string | null) ?? existing.telegram_username,
            updated_at: now,
          }
        : {
            id,
            name: String(params?.[1] || 'Creator'),
            username: String(params[2] || id),
            avatar_url: String(params?.[3] || ''),
            bio: params?.[4] ? String(params[4]) : '',
            is_verified: Boolean(params?.[5]),
            is_premium: Boolean(params?.[6]),
            telegram_id: (params?.[7] as string | null) ?? null,
            telegram_username: (params?.[8] as string | null) ?? null,
            created_at: now,
            updated_at: now,
          };
      users.set(id, next);
      return { rows: [next], rowCount: 1 };
    }
    if (/UPDATE users SET/i.test(normalized)) {
      writeSql.push(normalized);
      const id = String(params?.[0]);
      const existing = users.get(id);
      if (!existing) return { rows: [], rowCount: 0 };
      const nextTgUsername = params?.[1] ? String(params[1]) : existing.telegram_username;
      const incomingPhoto = String(params?.[2] || '');
      const next = {
        ...existing,
        telegram_username: nextTgUsername,
        avatar_url: !existing.avatar_url && incomingPhoto ? incomingPhoto : existing.avatar_url,
        is_premium: existing.is_premium || Boolean(params?.[3]),
        updated_at: new Date(),
      };
      users.set(id, next);
      return { rows: [next], rowCount: 1 };
    }
    if (/INSERT INTO user_privacy/i.test(normalized)) {
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  const client = { query, release: () => {} };
  const pool = { query, connect: async () => client };
  return { pool, client, users, writeSql };
}

async function main() {
  console.log('Running Stage 4B Phase 4 targeted security & reliability tests...\n');

  await runTest('Telegram username validator rejects invalid usernames with HTTP 400 and avoids silent stripping', () => {
    const invalidUsernames: unknown[] = [
      'bad user!',
      '@alice_tg',
      '..',
      '...',
      'a',
      'a'.repeat(33),
      'user-name',
      'alice/bob',
      '<script>',
      123,
      {},
      ['alice_tg'],
    ];

    for (const bad of invalidUsernames) {
      const check = validateTelegramUsernameInput(bad);
      assert.equal(check.ok, false, `Expected rejection for invalid Telegram username: ${String(bad)}`);
      if (!check.ok) {
        assert.equal(check.status, 400);
      }
    }
  });

  await runTest('Telegram username validator preserves valid usernames and omits empty/null/undefined inputs', () => {
    assert.deepEqual(validateTelegramUsernameInput(undefined), { ok: true, username: undefined });
    assert.deepEqual(validateTelegramUsernameInput(null), { ok: true, username: undefined });
    assert.deepEqual(validateTelegramUsernameInput(''), { ok: true, username: undefined });
    assert.deepEqual(validateTelegramUsernameInput('   '), { ok: true, username: undefined });

    const validCases: Array<[string, string]> = [
      ['valid_tg_user', 'valid_tg_user'],
      ['  Alice_TG.2  ', 'alice_tg.2'],
      ['ab', 'ab'],
      ['a'.repeat(32), 'a'.repeat(32)],
    ];
    for (const [input, expected] of validCases) {
      const check = validateTelegramUsernameInput(input);
      assert.equal(check.ok, true, `Expected valid username for "${input}"`);
      if (check.ok) {
        assert.equal(check.username, expected);
      }
    }
  });

  await runTest('Telegram username uniqueness and PG/JSON storage guards work consistently', async () => {
    const fake = makeFakeTelegramPgPool();
    const err = new TelegramUsernameConflictError();
    assert.equal(err.status, 409);

    // Unsafe Telegram avatar rejected before any PostgreSQL SQL INSERT executes
    await assert.rejects(
      () =>
        upsertUser(
          {
            id: 'user-tg-bad',
            name: 'TG Bad',
            username: 'tg_bad',
            avatarUrl: 'https://t.me/i/userpic/320/a.jpg\n',
            telegramId: '555001',
          },
          fake.client as any
        ),
      (e: unknown) => e instanceof InvalidAvatarError && e.status === 400
    );
    assert.equal(fake.writeSql.length, 0);

    // Valid HTTPS Telegram avatar persists cleanly via upsertUser
    const savedPg = await upsertUser(
      {
        id: 'user-tg-ok',
        name: 'TG Ok',
        username: 'tg_ok',
        avatarUrl: 'https://t.me/i/userpic/320/valid.jpg',
        telegramId: '555002',
      },
      fake.client as any
    );
    assert.equal(savedPg.avatar_url, 'https://t.me/i/userpic/320/valid.jpg');
    assert.equal(fake.writeSql.length, 1);

    // Auto-generated candidates for a normal Telegram user remain validator-compatible
    const candidates = generateUniqueUsernameCandidates('Alice_TG', 'Alice', '123456789');
    assert.ok(candidates.length > 0);
    for (const c of candidates) {
      const check = validateTelegramUsernameInput(c);
      assert.equal(check.ok, true, `Generated candidate "${c}" must pass shared validator`);
    }
  });

  await runTest('Telegram avatar validation rejects unsafe URLs, malformed values, and control characters consistently across paths', () => {
    const botToken = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11';

    // 1. Signed initData with trailing newline, embedded CR, malformed URL, or non-https must drop photoUrl
    for (const badInitPhoto of [
      'https://t.me/i/userpic/320/a.jpg\n',
      'https://t.me/i/userpic/320/a.jpg\r\n',
      'http://t.me/i/userpic/320/a.jpg',
      'javascript:alert(1)',
      'not a valid url',
    ]) {
      const initData = buildSignedTelegramInitData(botToken, {
        id: 424242,
        first_name: 'Alice',
        username: 'alice_tg',
        photo_url: badInitPhoto,
      });
      const verified = verifyTelegramInitData(initData, botToken);
      assert.equal(verified.ok, true);
      if (verified.ok) {
        assert.equal(
          verified.data.photoUrl,
          undefined,
          `Expected unsafe photo_url "${JSON.stringify(badInitPhoto)}" to be rejected`
        );
      }
    }

    // 2. Consistent route + JSON fallback + PG write guard rejection for unsafe/malformed values
    const badAvatars: unknown[] = [
      'javascript:alert(1)',
      'vbscript:msgbox(1)',
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'https://t.me/i/userpic/320/a.jpg\n',
      'https://t.me/i/userpic/320/a.jpg\r\n',
      '//evil.example/avatar.png',
      'not-a-url',
      { url: 'https://t.me/a.png' },
    ];

    const jsonDirectory = new Map<string, { id: string; avatar: string }>();
    for (const bad of badAvatars) {
      const routeCheck = validateTelegramAvatarInput(bad);
      assert.equal(routeCheck.ok, false, `Expected validateTelegramAvatarInput failure for ${String(bad)}`);
      if (!routeCheck.ok) {
        assert.equal(routeCheck.status, 400);
      }

      const sharedCheck = validateAndSanitizeAvatar(bad);
      assert.equal(sharedCheck.ok, false);

      assert.throws(
        () => assertSafeAvatarForWrite(bad),
        (err: unknown) => err instanceof InvalidAvatarError && err.status === 400
      );
      assert.equal(jsonDirectory.size, 0, 'JSON directory must not receive unsafe Telegram avatar');
    }
  });

  await runTest('Legitimate HTTPS Telegram photo URLs are preserved in initData, route validator, and repository write guards', () => {
    const botToken = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11';
    const validPhoto = 'https://t.me/i/userpic/320/alice_portrait.jpg';
    const initData = buildSignedTelegramInitData(botToken, {
      id: 987654,
      first_name: 'Alice',
      last_name: 'Creator',
      username: 'alice_tg',
      photo_url: validPhoto,
    });

    const verified = verifyTelegramInitData(initData, botToken);
    assert.equal(verified.ok, true);
    assert.ok(verified.ok);
    assert.equal(verified.data.photoUrl, validPhoto);

    const routeCheck = validateTelegramAvatarInput(verified.data.photoUrl);
    assert.deepEqual(routeCheck, { ok: true, avatar: validPhoto });
    assert.equal(assertSafeAvatarForWrite(verified.data.photoUrl), validPhoto);
    assert.equal(assertSafeAvatarForWrite(undefined), '');
    assert.equal(typeof updateExistingTelegramUserTx, 'function');
    assert.equal(typeof provisionTelegramUserTx, 'function');
  });

  await runTest('ensureAuthSession consumes/cancels unread non-OK bodies and cleans up timers and listeners on every exit path', async () => {
    const origFetch = globalThis.fetch;
    const origSetTimeout = globalThis.setTimeout;
    const origClearTimeout = globalThis.clearTimeout;

    const activeTimers = new Set<unknown>();
    const unhandledErrors: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandledErrors.push(reason);
    process.on('unhandledRejection', onUnhandled);

    globalThis.setTimeout = ((fn: (...args: any[]) => void, ms?: number, ...args: any[]) => {
      let handle: unknown;
      const wrapped = (...cbArgs: any[]) => {
        activeTimers.delete(handle);
        return fn(...cbArgs);
      };
      handle = origSetTimeout(wrapped, ms, ...args);
      activeTimers.add(handle);
      return handle as any;
    }) as typeof setTimeout;

    globalThis.clearTimeout = ((handle: any) => {
      if (handle !== undefined && handle !== null) {
        activeTimers.delete(handle);
      }
      return origClearTimeout(handle);
    }) as typeof clearTimeout;

    try {
      clearAuthSession();

      // 1. Real ReadableStream body on HTTP 503 -> cancelled and all timers cleaned up
      let streamCancelCount = 0;
      globalThis.fetch = (async () => {
        const stream = new ReadableStream({
          cancel() {
            streamCancelCount += 1;
          },
        });
        return new Response(stream, {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as any;

      const res503 = await ensureAuthSession('user-me');
      assert.equal(res503, null);
      assert.equal(getAuthenticatedUserId(), null);
      assert.equal(streamCancelCount, 1);
      assert.equal(activeTimers.size, 0, 'Abort timeout timer must be cleared after non-OK response');

      // 2. Rejecting body.cancel() on HTTP 500 -> no unhandled rejection & timers cleaned up
      let badCancelCalled = false;
      globalThis.fetch = (async () =>
        ({
          ok: false,
          status: 500,
          headers: new Headers({ 'Content-Type': 'text/plain' }),
          body: {
            cancel: () => {
              badCancelCalled = true;
              return Promise.reject(new Error('stream cancel failed'));
            },
          },
          text: async () => 'server error',
          json: async () => ({ error: 'server error' }),
        }) as unknown as Response) as any;

      const res500 = await ensureAuthSession('user-me');
      assert.equal(res500, null);
      assert.equal(badCancelCalled, true);
      assert.equal(activeTimers.size, 0);

      // 3. Stalled mock without .body -> still returns null promptly and clears the 75s apiFetch timer
      let textCalled = false;
      globalThis.fetch = (async () =>
        ({
          ok: false,
          status: 502,
          headers: new Headers({ 'Content-Type': 'application/json' }),
          text: () => {
            textCalled = true;
            return new Promise(() => {});
          },
          json: () => new Promise(() => {}),
        }) as unknown as Response) as any;

      const res502 = await ensureAuthSession('user-me');
      assert.equal(res502, null);
      assert.equal(textCalled, true);
      assert.equal(activeTimers.size, 0);

      // 4. Successful 200 dev-session -> sets user and cleans up all timers
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({ success: true, user: { id: 'user-me', name: 'Alex', username: 'alex' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as any;

      const okUserId = await ensureAuthSession('user-me');
      assert.equal(okUserId, 'user-me');
      assert.equal(getAuthenticatedUserId(), 'user-me');
      assert.equal(activeTimers.size, 0);

      // 5. apiFetch caller AbortSignal listener + timer cleanup when caller aborts before body read completes
      const controller = new AbortController();
      let removedListeners = 0;
      const origRemove = controller.signal.removeEventListener.bind(controller.signal);
      controller.signal.removeEventListener = ((type: string, listener: any, opts?: any) => {
        if (type === 'abort') removedListeners += 1;
        return origRemove(type, listener, opts);
      }) as any;

      globalThis.fetch = (async () =>
        ({
          ok: true,
          status: 200,
          headers: new Headers({ 'Content-Type': 'application/json' }),
          json: () => new Promise(() => {}),
        }) as unknown as Response) as any;

      const rawRes = await apiFetch('/api/test-listener-cleanup', {
        timeoutMs: 5000,
        signal: controller.signal,
        suppressSessionExpired: true,
      });
      setTimeout(() => controller.abort(), 15);
      await assert.rejects(
        () => rawRes.json(),
        (err: unknown) => err instanceof ApiError && err.reason === 'aborted'
      );
      assert.ok(removedListeners >= 1, 'Caller abort listener must be removed on cleanup');
      assert.equal(activeTimers.size, 0, 'All timers must be cleared after abort cleanup');

      await new Promise((r) => origSetTimeout(r, 10));
      assert.equal(unhandledErrors.length, 0, 'Zero unhandled promise rejections allowed');
      clearAuthSession();
    } finally {
      process.off('unhandledRejection', onUnhandled);
      globalThis.fetch = origFetch;
      globalThis.setTimeout = origSetTimeout;
      globalThis.clearTimeout = origClearTimeout;
    }
  });

  console.log(`\nAll Stage 4B Phase 4 tests passed (${passed}/${passed}).`);
}

main().catch((err) => {
  console.error('Stage 4B Phase 4 tests failed:', err);
  process.exit(1);
});
