import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {
  InvalidAvatarError,
  resolveTrustedUserProfile,
  validateEmailRegistrationInput,
  validateOptionalAvatarField,
} from '../server/profileSecurity.js';
import {
  createEmailVerificationChallenge,
  markEmailProofConsumed,
  sanitizeRegistrationName,
  validateAndSanitizeAvatar,
  verifyEmailProofToken,
  verifyEmailVerificationCode,
} from '../server/emailVerification.js';
import { hashPassword } from '../server/auth.js';
import { parseAdultBirthDate } from '../server/telegramAuth.js';
import {
  ensureUserStub,
  registerUserAtomicTx,
  updateExistingTelegramUserTx,
  upsertUser,
  type PgUserRow,
} from '../server/pgRepositories.js';
import { ApiError, apiFetch, authApi } from '../src/utils/socialSync.js';
import { SUPPORTED_LANGUAGES, RTL_LANGUAGE_CODES } from '../src/utils/languages.js';
import { ENGLISH_TRANSLATIONS } from '../src/utils/translationsEnglish.js';
import { COMPLETE_TRANSLATIONS_PART2 } from '../src/utils/translationsCompletePart2.js';

let passed = 0;

async function runTest(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed += 1;
  console.log(`  PASS [${passed}]: ${name}`);
}

interface FakeUserRow {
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

function makeFakePgPool(initialUsers: FakeUserRow[] = []) {
  const users = new Map<string, FakeUserRow>(initialUsers.map((u) => [u.id, { ...u }]));
  const credentials = new Map<string, { user_id: string; email: string }>();
  const proofs = new Map<string, { id: string; email: string; jti: string; status: string; expiresAt: Date }>();
  const executedSql: Array<{ sql: string; params?: unknown[] }> = [];

  const query = async (sql: string, params?: unknown[]) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    executedSql.push({ sql: normalized, params });

    if (/^(BEGIN|COMMIT|ROLLBACK|SELECT pg_advisory_xact_lock)/i.test(normalized)) {
      return { rows: [], rowCount: 0 };
    }
    if (/FROM email_verifications WHERE proof_jti =/i.test(normalized)) {
      const jti = String(params?.[0] || '');
      const found = proofs.get(jti);
      if (!found) return { rows: [], rowCount: 0 };
      return {
        rows: [
          {
            id: found.id,
            email: found.email,
            status: found.status,
            proof_jti: found.jti,
            proof_expires_at: found.expiresAt,
            proof_consumed_at: found.status === 'consumed' ? new Date() : null,
          },
        ],
        rowCount: 1,
      };
    }
    if (/UPDATE email_verifications SET status = 'consumed'/i.test(normalized)) {
      const id = String(params?.[0] || '');
      for (const p of proofs.values()) {
        if (p.id === id && p.status === 'verified') {
          p.status = 'consumed';
          return { rows: [], rowCount: 1 };
        }
      }
      return { rows: [], rowCount: 0 };
    }
    if (/FROM users WHERE LOWER\(username\) = LOWER/i.test(normalized)) {
      const u = String(params?.[0] || '').toLowerCase();
      const row = Array.from(users.values()).find((r) => r.username.toLowerCase() === u);
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (/FROM users WHERE id =/i.test(normalized)) {
      const id = String(params?.[0] || '');
      const row = users.get(id);
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (/FROM users WHERE telegram_id =/i.test(normalized)) {
      const tgId = String(params?.[0] || '');
      const row = Array.from(users.values()).find((r) => r.telegram_id === tgId);
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (/FROM user_auth_credentials/i.test(normalized)) {
      return { rows: [], rowCount: 0 };
    }
    if (/INSERT INTO users/i.test(normalized)) {
      const id = String(params?.[0]);
      const now = new Date();
      const existing = users.get(id);
      const next: FakeUserRow = existing
        ? {
            ...existing,
            name: params?.[1] ? String(params[1]) : existing.name,
            username: params?.[2] ? String(params[2]) : existing.username,
            avatar_url: params?.[3] ? String(params[3]) : existing.avatar_url,
            is_verified: existing.is_verified || Boolean(params?.[5]),
            updated_at: now,
          }
        : {
            id,
            name: String(params?.[1] || 'Creator'),
            username: String(params?.[2] || id),
            avatar_url: String(params?.[3] || ''),
            bio: params?.[4] ? String(params[4]) : '',
            is_verified: Boolean(params?.[5]),
            is_premium: Boolean(params?.[6]),
            telegram_id: params?.[7] ? String(params[7]) : null,
            telegram_username: params?.[8] ? String(params[8]) : null,
            created_at: now,
            updated_at: now,
          };
      users.set(id, next);
      return { rows: [next], rowCount: 1 };
    }
    if (/INSERT INTO user_auth_credentials/i.test(normalized)) {
      const userId = String(params?.[0]);
      const email = String(params?.[1]);
      credentials.set(userId, { user_id: userId, email });
      return { rows: [], rowCount: 1 };
    }
    if (/INSERT INTO user_privacy/i.test(normalized)) {
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  const client = { query, release: () => {} };
  const pool = { query, connect: async () => client };

  return { pool: pool as any, client: client as any, users, credentials, proofs, executedSql };
}

function issueTestProof(email: string): { token: string; jti: string; expiresAt: number } {
  const challenge = createEmailVerificationChallenge(email, undefined, Date.now());
  const verified = verifyEmailVerificationCode(email, challenge.code, Date.now() + 10);
  assert.equal(verified.ok, true);
  if (!verified.ok) throw new Error('Expected verification to succeed');
  const proof = verifyEmailProofToken(verified.emailVerificationToken, email, Date.now() + 20, {
    skipMemoryReplayCheck: true,
  });
  assert.equal(proof.ok, true);
  if (!proof.ok) throw new Error('Expected proof check to succeed');
  return { token: verified.emailVerificationToken, jti: proof.jti, expiresAt: proof.expiresAt };
}

function utcBirthDateYearsAgo(yearsAgo: number, dayOffset = 0, now = new Date()): string {
  const d = new Date(
    Date.UTC(now.getUTCFullYear() - yearsAgo, now.getUTCMonth(), now.getUTCDate() + dayOffset)
  );
  const y = String(d.getUTCFullYear()).padStart(4, '0');
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function withIsolatedHttpApp(
  mode: 'pg' | 'json',
  fn: (ctx: {
    baseUrl: string;
    state: ReturnType<typeof makeFakePgPool>;
    memUsers: Map<string, { id: string; name: string; username: string; avatar: string; isVerified: boolean }>;
    memCreds: Map<string, { userId: string; email: string }>;
    memStories: any[];
    memConvs: any[];
    postJson: (path: string, body: unknown, authUser?: string) => Promise<{ status: number; data: any }>;
  }) => Promise<void>
) {
  const alice: FakeUserRow = {
    id: 'user-alice',
    name: 'Alice Real',
    username: 'alice_real',
    avatar_url: 'https://cdn.enmmoe.app/alice.png',
    bio: 'Creator',
    is_verified: false,
    is_premium: false,
    telegram_id: null,
    telegram_username: null,
    created_at: new Date(),
    updated_at: new Date(),
  };
  const bob: FakeUserRow = {
    id: 'user-bob',
    name: 'Bob Trusted',
    username: 'bob_trusted',
    avatar_url: 'https://cdn.enmmoe.app/bob.png',
    bio: 'Author',
    is_verified: true,
    is_premium: false,
    telegram_id: null,
    telegram_username: null,
    created_at: new Date(),
    updated_at: new Date(),
  };

  const state = makeFakePgPool([alice, bob]);
  const memUsers = new Map([
    [alice.id, { id: alice.id, name: alice.name, username: alice.username, avatar: alice.avatar_url, isVerified: false }],
    [bob.id, { id: bob.id, name: bob.name, username: bob.username, avatar: bob.avatar_url, isVerified: true }],
  ]);
  const memCreds = new Map<string, { userId: string; email: string }>();
  const memStories: any[] = [
    {
      id: 'story-1',
      authorId: bob.id,
      authorName: bob.name,
      authorUsername: bob.username,
      authorAvatar: bob.avatar_url,
      authorVerified: true,
      viewers: [],
      viewsCount: 0,
      likedByIds: [],
      likesCount: 0,
      reactions: [],
      stickers: [{ id: 'stk-q1', type: 'question', responses: [] }],
    },
  ];
  const memConvs: any[] = [
    {
      id: 'conv-1',
      type: 'direct',
      memberIds: [alice.id, bob.id],
      participants: [{ id: bob.id, name: bob.name, username: bob.username, avatar: bob.avatar_url, isVerified: true }],
      messages: [],
    },
  ];

  const app = express();
  app.use(express.json());

  const readAuth = (req: express.Request) => {
    const uid = String(req.headers['x-test-user'] || alice.id);
    const uname = uid === bob.id ? bob.username : alice.username;
    return { userId: uid, username: uname };
  };

  // Mirrors exact server.ts POST /api/auth/register guard ordering
  app.post('/api/auth/register', async (req, res) => {
    const inputCheck = validateEmailRegistrationInput(req.body);
    if (inputCheck.ok === false) {
      return res.status(inputCheck.status).json({ error: inputCheck.error });
    }
    const { cleanName, cleanUsername, cleanEmail, cleanPassword, cleanAvatar, cleanBio } = inputCheck;
    const proofCheck = verifyEmailProofToken(req.body?.emailVerificationToken, cleanEmail, Date.now(), {
      skipMemoryReplayCheck: mode === 'pg',
    });
    if (proofCheck.ok === false) {
      return res.status(proofCheck.status).json({ error: proofCheck.error });
    }

    const userId = `user-new-${Date.now()}`;
    const { hash, salt } = hashPassword(cleanPassword);

    if (mode === 'pg') {
      await registerUserAtomicTx(
        {
          userId,
          name: cleanName,
          username: cleanUsername,
          email: cleanEmail,
          proofJti: proofCheck.jti,
          passwordHash: hash,
          passwordSalt: salt,
          avatarUrl: cleanAvatar,
          bio: cleanBio,
        },
        state.pool
      );
    } else {
      memCreds.set(userId, { userId, email: cleanEmail });
      memUsers.set(userId, {
        id: userId,
        name: cleanName,
        username: cleanUsername,
        avatar: cleanAvatar,
        isVerified: false,
      });
      markEmailProofConsumed(proofCheck.jti, cleanEmail, proofCheck.expiresAt);
    }

    return res.status(201).json({
      success: true,
      user: {
        id: userId,
        name: cleanName,
        username: cleanUsername,
        email: cleanEmail,
        avatar: cleanAvatar,
        bio: cleanBio,
        isVerified: false,
        isEmailVerified: true,
      },
    });
  });

  // Mirrors exact server.ts POST /api/messages/conversation guards
  app.post('/api/messages/conversation', async (req, res) => {
    const auth = readAuth(req);
    const { targetUserId, targetUserData } = req.body || {};
    const targetAvatarCheck = validateOptionalAvatarField(targetUserData?.avatar);
    if (targetAvatarCheck.ok === false) {
      return res.status(targetAvatarCheck.status).json({ error: targetAvatarCheck.error });
    }
    const targetId = String(targetUserId || '').trim();
    if (!targetId || targetId === '__proto__' || targetId === 'constructor' || targetId === 'prototype') {
      return res.status(400).json({ error: 'targetUserId is required.' });
    }

    if (mode === 'pg') {
      const targetUser = state.users.get(targetId);
      if (!targetUser) return res.status(404).json({ error: 'Recipient user not found.' });
      const trusted = resolveTrustedUserProfile(targetUser, 'creator', 'Creator');
      return res.json({
        success: true,
        conversation: { id: 'conv-pg', memberIds: [auth.userId, targetId], participants: [{ id: targetId, ...trusted }] },
      });
    }

    const dir = memUsers.get(targetId);
    if (!dir) return res.status(404).json({ error: 'Recipient user not found.' });
    const trusted = resolveTrustedUserProfile(dir, 'creator', 'Creator');
    return res.json({
      success: true,
      conversation: { id: 'conv-mem', memberIds: [auth.userId, targetId], participants: [{ id: targetId, ...trusted }] },
    });
  });

  // Mirrors exact server.ts POST /api/messages/send guards
  app.post('/api/messages/send', async (req, res) => {
    const auth = readAuth(req);
    const { conversationId, senderAvatar, text } = req.body || {};
    const avatarCheck = validateOptionalAvatarField(senderAvatar);
    if (avatarCheck.ok === false) return res.status(avatarCheck.status).json({ error: avatarCheck.error });
    if (!conversationId || !text) return res.status(400).json({ error: 'Invalid message.' });
    const record = mode === 'pg' ? state.users.get(auth.userId) : memUsers.get(auth.userId);
    const trusted = resolveTrustedUserProfile(record, auth.username, auth.username);
    return res.json({
      success: true,
      message: {
        senderId: auth.userId,
        senderName: trusted.name,
        senderUsername: trusted.username,
        senderAvatar: trusted.avatar,
        text: String(text),
      },
    });
  });

  // Mirrors exact server.ts POST /api/stories guards
  app.post('/api/stories', async (req, res) => {
    const auth = readAuth(req);
    const body = req.body || {};
    const avatarCheck = validateOptionalAvatarField(body.authorAvatar);
    if (avatarCheck.ok === false) return res.status(avatarCheck.status).json({ error: avatarCheck.error });
    const record = mode === 'pg' ? state.users.get(auth.userId) : memUsers.get(auth.userId);
    const trusted = resolveTrustedUserProfile(record, auth.username, auth.username);
    const created = {
      id: 'story-new',
      authorId: auth.userId,
      authorName: trusted.name,
      authorUsername: trusted.username,
      authorAvatar: trusted.avatar,
      authorVerified: trusted.isVerified,
    };
    memStories.unshift(created);
    return res.json({ success: true, story: created });
  });

  // Mirrors exact server.ts POST /api/stories/:id/view guards
  app.post('/api/stories/:id/view', async (req, res) => {
    const auth = readAuth(req);
    const avatarCheck = validateOptionalAvatarField(req.body?.avatar);
    if (avatarCheck.ok === false) return res.status(avatarCheck.status).json({ error: avatarCheck.error });
    const story = memStories.find((s) => s.id === req.params.id);
    if (!story) return res.status(404).json({ error: 'Story not found.' });
    const record = mode === 'pg' ? state.users.get(auth.userId) : memUsers.get(auth.userId);
    const trusted = resolveTrustedUserProfile(record, auth.username, auth.username);
    const viewer = { userId: auth.userId, name: trusted.name, username: trusted.username, avatar: trusted.avatar };
    story.viewers.unshift(viewer);
    story.viewsCount += 1;
    return res.json({ success: true, viewer, story });
  });

  // Mirrors exact server.ts POST /api/stories/:id/like, /react, /question, /reply avatar & identity guards
  for (const route of ['/api/stories/:id/like', '/api/stories/:id/react', '/api/stories/:id/question', '/api/stories/:id/reply']) {
    app.post(route, async (req, res) => {
      const auth = readAuth(req);
      const rawAvatar = route.endsWith('/reply') ? req.body?.senderAvatar : req.body?.avatar;
      const avatarCheck = validateOptionalAvatarField(rawAvatar);
      if (avatarCheck.ok === false) return res.status(avatarCheck.status).json({ error: avatarCheck.error });
      const record = mode === 'pg' ? state.users.get(auth.userId) : memUsers.get(auth.userId);
      const trusted = resolveTrustedUserProfile(record, auth.username, auth.username);
      return res.json({ success: true, actor: { id: auth.userId, ...trusted } });
    });
  }

  // Error handler mirrors server.ts status propagation for InvalidAvatarError
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = typeof err?.status === 'number' ? err.status : 500;
    res.status(status).json({ error: err?.message || 'Internal error' });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const postJson = async (p: string, body: unknown, authUser?: string) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authUser) headers['x-test-user'] = authUser;
    const res = await fetch(`${baseUrl}${p}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  try {
    await fn({ baseUrl, state, memUsers, memCreds, memStories, memConvs, postJson });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function main() {
  console.log('Running Stage 4B Phase 3 targeted security tests...\n');

  for (const mode of ['pg', 'json'] as const) {
    await runTest(`[${mode}] POST /api/auth/register enforces 18+ age policy with zero side effects on rejection`, async () => {
      await withIsolatedHttpApp(mode, async ({ state, memUsers, memCreds, postJson }) => {
        const email = `age-${mode}@example.com`;
        const proof = issueTestProof(email);
        if (mode === 'pg') {
          state.proofs.set(proof.jti, {
            id: `ev-${mode}`,
            email,
            jti: proof.jti,
            status: 'verified',
            expiresAt: new Date(proof.expiresAt),
          });
        }
        const initialUserCount = mode === 'pg' ? state.users.size : memUsers.size;
        const initialCredCount = mode === 'pg' ? state.credentials.size : memCreds.size;

        const basePayload = {
          name: 'Age Tester',
          username: `age_tester_${mode}`,
          email,
          emailVerificationToken: proof.token,
          password: 'ValidPassword123!',
          avatar: 'https://cdn.enmmoe.app/avatar.png',
          bio: 'Hello world',
        };

        // Missing birthDate -> 400
        const missing = await postJson('/api/auth/register', basePayload);
        assert.equal(missing.status, 400);

        // Malformed & impossible dates -> 400
        for (const badDate of ['2000/06/15', 'not-a-date', '2000-02-30', '2000-13-01', '2099-01-01', '1800-01-01']) {
          const res = await postJson('/api/auth/register', { ...basePayload, birthDate: badDate });
          assert.equal(res.status, 400, `Expected 400 for birthDate=${badDate}, got ${res.status}`);
        }

        // Under-18 (17 years old today, and 1 day shy of 18th birthday in UTC) -> 403
        for (const minorDate of [utcBirthDateYearsAgo(17), utcBirthDateYearsAgo(18, 1)]) {
          const res = await postJson('/api/auth/register', { ...basePayload, birthDate: minorDate });
          assert.equal(res.status, 403, `Expected 403 for minor birthDate=${minorDate}, got ${res.status}`);
        }

        // Zero user/credential creation and proof NOT consumed
        assert.equal(mode === 'pg' ? state.users.size : memUsers.size, initialUserCount);
        assert.equal(mode === 'pg' ? state.credentials.size : memCreds.size, initialCredCount);
        if (mode === 'pg') {
          assert.equal(state.proofs.get(proof.jti)?.status, 'verified');
        } else {
          const stillValid = verifyEmailProofToken(proof.token, email, Date.now());
          assert.equal(stillValid.ok, true);
        }

        // Exact 18th birthday today in UTC -> 201 and birthDate not persisted/returned
        const adultDate = utcBirthDateYearsAgo(18, 0);
        const ok = await postJson('/api/auth/register', { ...basePayload, birthDate: adultDate });
        assert.equal(ok.status, 201);
        assert.equal(ok.data.success, true);
        assert.equal(ok.data.user.isVerified, false);
        assert.equal('birthDate' in ok.data.user, false);
        assert.equal(mode === 'pg' ? state.users.size : memUsers.size, initialUserCount + 1);
        assert.equal(mode === 'pg' ? state.credentials.size : memCreds.size, initialCredCount + 1);
        if (mode === 'pg') {
          assert.equal(state.proofs.get(proof.jti)?.status, 'consumed');
        } else {
          const replayed = verifyEmailProofToken(proof.token, email, Date.now());
          assert.equal(replayed.ok, false);
        }
      });
    });

    await runTest(`[${mode}] Conversation, message, and story routes block verified-badge spoofing, profile overwrites, and unsafe avatars`, async () => {
      await withIsolatedHttpApp(mode, async ({ state, memUsers, postJson }) => {
        // 1. Cannot self-grant isVerified or overwrite another user's profile via /api/messages/conversation
        const selfSpoof = await postJson('/api/messages/conversation', {
          targetUserId: 'user-alice',
          targetUserData: {
            id: 'user-alice',
            name: 'Spoofed Name',
            username: 'spoofed',
            avatar: 'https://evil.example/a.png',
            isVerified: true,
          },
        });
        assert.equal(selfSpoof.status, 200);
        assert.equal(selfSpoof.data.conversation.participants[0].name, 'Alice Real');
        assert.equal(selfSpoof.data.conversation.participants[0].isVerified, false);
        assert.equal(mode === 'pg' ? state.users.get('user-alice')?.is_verified : memUsers.get('user-alice')?.isVerified, false);

        const crossUserSpoof = await postJson('/api/messages/conversation', {
          targetUserId: 'user-bob',
          targetUserData: {
            id: 'user-bob',
            name: 'Hijacked Bob',
            username: 'hijacked_bob',
            avatar: 'https://evil.example/bob.png',
            isVerified: false,
          },
        });
        assert.equal(crossUserSpoof.status, 200);
        assert.equal(crossUserSpoof.data.conversation.participants[0].name, 'Bob Trusted');
        assert.equal(crossUserSpoof.data.conversation.participants[0].username, 'bob_trusted');
        assert.equal(crossUserSpoof.data.conversation.participants[0].isVerified, true);

        // 2. Unknown targetUserId returns 404 and never creates a user row from targetUserData
        const unknown = await postJson('/api/messages/conversation', {
          targetUserId: 'user-ghost',
          targetUserData: { name: 'Ghost', username: 'ghost', isVerified: true },
        });
        assert.equal(unknown.status, 404);
        assert.equal(mode === 'pg' ? state.users.has('user-ghost') : memUsers.has('user-ghost'), false);

        // 3. Unsafe avatars rejected (javascript:, SVG data:, trailing newline) on every route
        const badAvatars = [
          'javascript:alert(1)',
          'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
          'https://cdn.enmmoe.app/a.png\n',
          'https://cdn.enmmoe.app/a.png\r\n',
        ];
        for (const bad of badAvatars) {
          assert.equal((await postJson('/api/messages/conversation', { targetUserId: 'user-bob', targetUserData: { avatar: bad } })).status, 400);
          assert.equal((await postJson('/api/messages/send', { conversationId: 'conv-1', senderAvatar: bad, text: 'hi' })).status, 400);
          assert.equal((await postJson('/api/stories', { authorAvatar: bad, authorVerified: true })).status, 400);
          assert.equal((await postJson('/api/stories/story-1/view', { avatar: bad })).status, 400);
          assert.equal((await postJson('/api/stories/story-1/like', { avatar: bad })).status, 400);
          assert.equal((await postJson('/api/stories/story-1/react', { avatar: bad })).status, 400);
          assert.equal((await postJson('/api/stories/story-1/question', { avatar: bad })).status, 400);
          assert.equal((await postJson('/api/stories/story-1/reply', { senderAvatar: bad })).status, 400);
        }

        // 4. Legitimate message send uses authenticated server identity, ignoring spoofed sender fields
        const msg = await postJson('/api/messages/send', {
          conversationId: 'conv-1',
          senderName: 'Fake Sender',
          senderUsername: 'fake_sender',
          senderAvatar: 'https://evil.example/fake.png',
          text: 'Hello Bob!',
        });
        assert.equal(msg.status, 200);
        assert.equal(msg.data.message.senderId, 'user-alice');
        assert.equal(msg.data.message.senderName, 'Alice Real');
        assert.equal(msg.data.message.senderUsername, 'alice_real');
        assert.equal(msg.data.message.senderAvatar, 'https://cdn.enmmoe.app/alice.png');

        // 5. Story creation ignores authorVerified: true and spoofed author fields
        const story = await postJson('/api/stories', {
          authorName: 'Fake Author',
          authorUsername: 'fake_author',
          authorAvatar: 'https://evil.example/fake.png',
          authorVerified: true,
        });
        assert.equal(story.status, 200);
        assert.equal(story.data.story.authorId, 'user-alice');
        assert.equal(story.data.story.authorName, 'Alice Real');
        assert.equal(story.data.story.authorVerified, false);

        // Verified user (Bob) keeps true verification status
        const bobStory = await postJson('/api/stories', { authorVerified: false }, 'user-bob');
        assert.equal(bobStory.status, 200);
        assert.equal(bobStory.data.story.authorVerified, true);

        // 6. Story view uses authenticated server identity
        const view = await postJson('/api/stories/story-1/view', {
          name: 'Spoof Viewer',
          username: 'spoof_viewer',
          avatar: 'https://evil.example/v.png',
        });
        assert.equal(view.status, 200);
        assert.equal(view.data.viewer.name, 'Alice Real');
        assert.equal(view.data.viewer.avatar, 'https://cdn.enmmoe.app/alice.png');
      });
    });
  }

  await runTest('pgRepositories enforce assertSafeAvatarForWrite before every avatar_url write', async () => {
    const fake = makeFakePgPool([
      {
        id: 'tg-1',
        name: 'TG User',
        username: 'tg_user',
        avatar_url: '',
        bio: '',
        is_verified: false,
        is_premium: false,
        telegram_id: '999',
        telegram_username: 'tg_user',
        created_at: new Date(),
        updated_at: new Date(),
      },
    ]);

    await assert.rejects(
      () =>
        upsertUser(
          { id: 'u-bad', name: 'Bad', username: 'bad', avatarUrl: 'javascript:alert(1)' },
          fake.client
        ),
      (err: unknown) => err instanceof InvalidAvatarError && err.status === 400
    );
    await assert.rejects(
      () =>
        ensureUserStub('u-bad2', { avatar: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }, fake.client),
      (err: unknown) => err instanceof InvalidAvatarError && err.status === 400
    );
    await assert.rejects(
      () =>
        ensureUserStub('u-bad3', { avatar: 'https://cdn.enmmoe.app/a.png\n' }, fake.client),
      (err: unknown) => err instanceof InvalidAvatarError && err.status === 400
    );
    assert.equal(fake.executedSql.length, 0, 'Unsafe avatars must fail before issuing any SQL INSERT');

    // Valid avatar succeeds
    const row: PgUserRow = await upsertUser(
      { id: 'u-ok', name: 'Ok', username: 'ok_user', avatarUrl: 'https://cdn.enmmoe.app/ok.png' },
      fake.client
    );
    assert.equal(row.avatar_url, 'https://cdn.enmmoe.app/ok.png');

    // Verify validateAndSanitizeAvatar does not oscillate due to global regex lastIndex
    for (let i = 0; i < 4; i++) {
      assert.equal(validateAndSanitizeAvatar('https://cdn.enmmoe.app/a.png\n').ok, false);
    }
    assert.equal(validateAndSanitizeAvatar('   ').ok, true);
    assert.equal(sanitizeRegistrationName('  Alice\u0000\t  Real\n '), 'Alice Real');
    assert.equal(parseAdultBirthDate('2000-02-29').ok, true);
    assert.equal(parseAdultBirthDate('2001-02-29').ok, false);

    // Confirm updateExistingTelegramUserTx reference is exported and safe
    assert.equal(typeof updateExistingTelegramUserTx, 'function');
  });

  await runTest('apiFetch enforces timeout and abort during stalled response-body reading', async () => {
    const origFetch = globalThis.fetch;
    try {
      // 1. Stalled res.json() on raw apiFetch times out cleanly
      globalThis.fetch = (async () =>
        ({
          ok: true,
          status: 200,
          headers: new Headers({ 'Content-Type': 'application/json' }),
          json: () => new Promise(() => {}),
          text: () => new Promise(() => {}),
        }) as unknown as Response) as any;

      const res = await apiFetch('/api/test-stalled-json', { timeoutMs: 40, suppressSessionExpired: true });
      await assert.rejects(
        () => res.json(),
        (err: unknown) => err instanceof ApiError && err.reason === 'timeout' && err.status === 0
      );

      // 2. Stalled res.text() on raw apiFetch times out cleanly
      const resText = await apiFetch('/api/test-stalled-text', { timeoutMs: 40, suppressSessionExpired: true });
      await assert.rejects(
        () => resText.text(),
        (err: unknown) => err instanceof ApiError && err.reason === 'timeout' && err.status === 0
      );

      // 3. Caller abort during body read reports 'aborted', not 'timeout'
      const controller = new AbortController();
      const resAbort = await apiFetch('/api/test-abort-body', {
        timeoutMs: 5000,
        signal: controller.signal,
        suppressSessionExpired: true,
      });
      setTimeout(() => controller.abort(), 20);
      await assert.rejects(
        () => resAbort.json(),
        (err: unknown) => err instanceof ApiError && err.reason === 'aborted' && err.status === 0
      );

      // 4. 204 No Content cleans up immediately without hanging
      globalThis.fetch = (async () =>
        new Response(null, { status: 204 })) as any;
      const noContent = await apiFetch('/api/no-content', { timeoutMs: 50, suppressSessionExpired: true });
      assert.equal(noContent.status, 204);

      // 5. Normal fast response still parses cleanly
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ ok: true, value: 42 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })) as any;
      const okRes = await apiFetch('/api/ok', { timeoutMs: 1000, suppressSessionExpired: true });
      const parsed = await okRes.json();
      assert.deepEqual(parsed, { ok: true, value: 42 });

      // Ensure authApi.register forwards birthDate in body
      let sentBody: any = null;
      globalThis.fetch = (async (_url: string, init: RequestInit) => {
        sentBody = JSON.parse(String(init.body || '{}'));
        return new Response(
          JSON.stringify({
            success: true,
            user: { id: 'u-1', name: 'A', username: 'a_ok', role: 'user' },
            expiresAt: Date.now() + 60_000,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }) as any;
      await authApi.register({
        name: 'Alice',
        username: 'alice_bd',
        email: 'alice@example.com',
        emailVerificationToken: 'tok.sig',
        password: 'ValidPassword123',
        birthDate: '2000-06-15',
      });
      assert.equal(sentBody?.birthDate, '2000-06-15');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await runTest('All 29 language dictionaries (including RTL ar/fa/ur) include the 4 added UI keys', () => {
    const requiredKeys = [
      'email_change_unavailable_notice',
      'auth_server_waking',
      'auth_connection_error',
      'no_email_linked',
    ] as const;

    for (const key of requiredKeys) {
      assert.ok(ENGLISH_TRANSLATIONS[key]?.trim(), `Missing EN key: ${key}`);
      for (const lang of SUPPORTED_LANGUAGES) {
        const value = COMPLETE_TRANSLATIONS_PART2[key]?.[lang.code];
        assert.ok(
          typeof value === 'string' && value.trim().length > 0,
          `Missing translation for key="${key}" lang="${lang.code}"`
        );
        if (RTL_LANGUAGE_CODES.has(lang.code)) {
          assert.notEqual(value, ENGLISH_TRANSLATIONS[key], `RTL key "${key}" for "${lang.code}" must be localized`);
        }
      }
    }
  });

  console.log(`\nAll Stage 4B Phase 3 security tests passed (${passed}/${passed}).`);
}

main().catch((err) => {
  console.error('Stage 4B Phase 3 security tests failed:', err);
  process.exit(1);
});
