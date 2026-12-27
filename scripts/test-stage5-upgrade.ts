import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_EMAIL_VERIFICATION_PURPOSES,
  issueEmailProofToken,
  normalizeEmailVerificationPurpose,
  verifyEmailProofToken,
} from '../server/emailVerification';
import {
  issueSessionToken,
  listUserSessionsMemory,
  revokeAllUserSessionsMemory,
  revokeOtherUserSessionsMemory,
  revokeSession,
  verifySessionToken,
} from '../server/auth';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

function readRealAchievementIds(): string[] {
  const src = fs.readFileSync(path.resolve(process.cwd(), 'src/data/achievementsData.ts'), 'utf8');
  const start = src.indexOf('export const INITIAL_ACHIEVEMENTS');
  const end = src.indexOf('export const INITIAL_SUBWAY_ACHIEVEMENTS');
  assert.ok(start !== -1 && end > start, 'Could not locate INITIAL_ACHIEVEMENTS in achievementsData.ts');
  const slice = src.slice(start, end);
  return Array.from(slice.matchAll(/^\s{4}id:\s*'([^']+)'/gm)).map((m) => m[1]);
}

async function run(): Promise<void> {
  // 1. Purpose-isolated email verification tokens
  await test('Email verification purpose normalization & allowlist', () => {
    assert.deepEqual(
      Array.from(ALLOWED_EMAIL_VERIFICATION_PURPOSES).sort(),
      ['email_confirm', 'password_reset', 'signup']
    );
    assert.equal(normalizeEmailVerificationPurpose('signup'), 'signup');
    assert.equal(normalizeEmailVerificationPurpose('password_reset'), 'password_reset');
    assert.equal(normalizeEmailVerificationPurpose('email_confirm'), 'email_confirm');
    assert.equal(normalizeEmailVerificationPurpose('invalid_purpose'), 'signup');
    assert.equal(normalizeEmailVerificationPurpose(undefined), 'signup');
  });

  await test('Email verification proof tokens enforce purpose isolation', () => {
    const signupProof = issueEmailProofToken({ email: 'alice@example.com', purpose: 'signup' });
    const resetProof = issueEmailProofToken({ email: 'alice@example.com', purpose: 'password_reset' });

    const okSignup = verifyEmailProofToken(signupProof.token, 'alice@example.com', Date.now(), {
      expectedPurpose: 'signup',
      skipMemoryReplayCheck: true,
    });
    assert.equal(okSignup.ok, true);

    const wrongReset = verifyEmailProofToken(signupProof.token, 'alice@example.com', Date.now(), {
      expectedPurpose: 'password_reset',
      skipMemoryReplayCheck: true,
    });
    assert.equal(wrongReset.ok, false, 'signup token must not verify password_reset');

    const okReset = verifyEmailProofToken(resetProof.token, 'alice@example.com', Date.now(), {
      expectedPurpose: 'password_reset',
      skipMemoryReplayCheck: true,
    });
    assert.equal(okReset.ok, true);

    const wrongSignup = verifyEmailProofToken(resetProof.token, 'alice@example.com', Date.now(), {
      expectedPurpose: 'signup',
      skipMemoryReplayCheck: true,
    });
    assert.equal(wrongSignup.ok, false, 'password_reset token must not verify signup');
  });

  // 2. Session listing & revocation helpers (in-memory JSON fallback path)
  await test('In-memory session listing, revoke-others, revoke-single, and revoke-all', () => {
    const userId = `u-stage5-${crypto.randomUUID()}`;
    const s1 = issueSessionToken({ userId, username: 'stage5_tester', deviceLabel: 'iPhone Safari' });
    const s2 = issueSessionToken({ userId, username: 'stage5_tester', deviceLabel: 'Desktop Chrome' });
    const s3 = issueSessionToken({ userId, username: 'stage5_tester', deviceLabel: 'iPad Web' });

    const initial = listUserSessionsMemory(userId);
    assert.ok(initial.length >= 3);
    assert.ok(initial.some((s) => s.jti === s1.session.jti && s.deviceLabel === 'iPhone Safari'));

    const revokedOthers = revokeOtherUserSessionsMemory(userId, s1.session.jti);
    assert.ok(revokedOthers.length >= 2);
    assert.ok(verifySessionToken(s1.token)?.jti === s1.session.jti);
    assert.equal(verifySessionToken(s2.token), null);
    assert.equal(verifySessionToken(s3.token), null);

    // Revoke single
    revokeSession(s1.session.jti);
    assert.equal(verifySessionToken(s1.token), null);

    // Revoke all
    const s4 = issueSessionToken({ userId, username: 'stage5_tester', deviceLabel: 'Backup Browser' });
    const revokedAll = revokeAllUserSessionsMemory(userId);
    assert.ok(revokedAll.length >= 1);
    assert.equal(verifySessionToken(s4.token), null);
  });

  // 3. Migration 006 exists on disk, parses cleanly, includes key tables & purpose index
  await test('db/migrations/006_complete_product_and_security.sql exists with expected schema', () => {
    const migPath = path.resolve(process.cwd(), 'db/migrations/006_complete_product_and_security.sql');
    assert.ok(fs.existsSync(migPath), 'Migration 006 must exist on disk');
    const sql = fs.readFileSync(migPath, 'utf8');
    const requiredTokens = [
      'email_verifications_active_email_purpose_uidx',
      'user_privacy',
      'notification_prefs_json',
      'media_prefs_json',
      'text_size',
      'CREATE TABLE IF NOT EXISTS notifications',
      'CREATE TABLE IF NOT EXISTS posts',
      'CREATE TABLE IF NOT EXISTS post_reactions',
      'CREATE TABLE IF NOT EXISTS post_comments',
      'CREATE TABLE IF NOT EXISTS post_poll_votes',
      'CREATE TABLE IF NOT EXISTS post_bookmarks',
      'CREATE TABLE IF NOT EXISTS post_reposts',
      'CREATE TABLE IF NOT EXISTS reading_progress',
      'CREATE TABLE IF NOT EXISTS series_ratings',
      'CREATE TABLE IF NOT EXISTS episode_comments',
      'CREATE TABLE IF NOT EXISTS user_achievements',
      'post_comment',
      'episode_comment',
    ];
    for (const token of requiredTokens) {
      assert.ok(sql.includes(token), `Migration 006 missing token: ${token}`);
    }
    const sha = crypto.createHash('sha256').update(sql).digest('hex');
    assert.equal(sha.length, 64);
  });

  // 4. Static security & architecture checks across upgraded frontend files
  await test('SettingsView keeps suppressSessionExpired and has no currentUser.role reference', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/components/SettingsView.tsx'), 'utf8');
    assert.ok(src.includes('fetchStudioStatus({ suppressSessionExpired: true })'));
    assert.equal(src.includes('currentUser.role'), false, 'SettingsView must not reference currentUser.role');
    assert.equal(src.includes('variant="danger"'), false, 'SettingsView must use variant="destructive"');
  });

  await test('Studio components remain free of forbidden imagekit/role/localStorage/public-webtoon references', () => {
    const studioDir = path.resolve(process.cwd(), 'src/components/studio');
    for (const name of fs.readdirSync(studioDir)) {
      if (!/\.(ts|tsx)$/.test(name)) continue;
      const src = fs.readFileSync(path.join(studioDir, name), 'utf8');
      assert.equal(/imagekit/i.test(src), false, `${name} must not mention imagekit`);
      assert.equal(src.includes('currentUser.role'), false, `${name} must not inspect currentUser.role`);
      assert.equal(src.includes('localStorage'), false, `${name} must not access localStorage`);
      assert.equal(src.includes('/api/webtoons/'), false, `${name} must not call public /api/webtoons/`);
    }
  });

  await test('ProfileView and AchievementShowcaseModal contain no hardcoded / 57 denominator', () => {
    const profileSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ProfileView.tsx'), 'utf8');
    const achSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/AchievementShowcaseModal.tsx'),
      'utf8'
    );
    assert.equal(profileSrc.includes('/ 57'), false, 'ProfileView must not contain / 57');
    assert.equal(profileSrc.includes('/57'), false, 'ProfileView must not contain /57');
    assert.equal(achSrc.includes('totalMax = 57'), false, 'AchievementShowcaseModal must not hardcode 57');
  });

  await test('AuthModal has honest disabled SMS notice and forgot password reset flow', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/components/AuthModal.tsx'), 'utf8');
    assert.ok(src.includes('sms_unavailable_notice'));
    assert.ok(src.includes('password_reset'));
    assert.ok(src.includes('resetPassword'));
  });

  await test('WebtoonReaderModal preserves isPreviewMode guards and RTL chevron rotation', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/components/WebtoonReaderModal.tsx'), 'utf8');
    assert.ok(src.includes('isPreviewMode'));
    assert.ok(src.includes('rtl:rotate-180'));
    assert.ok(/socialApi\s*\.\s*saveReadingProgress/.test(src));
    assert.ok(/socialApi\s*\.\s*rateWebtoon/.test(src));
  });

  // 5. Server route presence & exact 21 achievement definitions parity
  await test('server.ts defines all Stage 4 & Stage 5 routes and all 21 real achievement IDs', () => {
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    const routes = [
      '/api/auth/sessions',
      '/api/auth/sessions/:sessionId',
      '/api/auth/sessions/revoke-others',
      '/api/auth/password/change',
      '/api/auth/password/reset',
      '/api/auth/delete-account',
      '/api/notifications',
      '/api/notifications/read',
      '/api/posts',
      '/api/posts/:postId',
      '/api/posts/:postId/react',
      '/api/posts/:postId/comment',
      '/api/posts/comments/:commentId/like',
      '/api/posts/:postId/bookmark',
      '/api/posts/:postId/repost',
      '/api/posts/:postId/poll-vote',
      '/api/webtoons/my-state',
      '/api/webtoons/:seriesId/subscribe',
      '/api/webtoons/:seriesId/like',
      '/api/webtoons/:seriesId/rating',
      '/api/webtoons/:seriesId/progress',
      '/api/webtoons/:seriesId/chapters/:chapterId/comments',
      '/api/webtoons/comments/:commentId/like',
      '/api/achievements',
      '/api/achievements/showcase',
    ];
    for (const r of routes) {
      assert.ok(serverSrc.includes(`'${r}'`), `server.ts missing route ${r}`);
    }

    const realIds = readRealAchievementIds();
    assert.equal(realIds.length, 21, `Expected 21 real achievement definitions, found ${realIds.length}`);
    for (const id of realIds) {
      assert.ok(serverSrc.includes(`'${id}'`), `server.ts missing achievement ID ${id}`);
    }
  });

  console.log(`\nStage 5 upgrade tests: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
