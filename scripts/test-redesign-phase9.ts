import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_SAVED_ACCOUNTS,
  clearAllSavedAccounts,
  hasForbiddenSecretKeys,
  loadSavedAccounts,
  markSavedAccountExpired,
  removeSavedAccount,
  sanitizeSavedAccountEntry,
  upsertSavedAccount,
} from '../src/utils/accountSwitcher';
import {
  IOS_DURATION,
  getEffectiveTransition,
  getRoutePushExit,
  getRoutePushInitial,
} from '../src/utils/motion';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

test('1. Motion system: routine durations <=200ms, RTL push directions, reduced-motion collapse', () => {
  assert.ok(IOS_DURATION.fast <= 0.2, 'Fast duration should be <= 200ms');
  assert.ok(IOS_DURATION.standard <= 0.2, 'Standard duration should be <= 200ms');
  assert.equal(getRoutePushInitial(false).x, '100%');
  assert.equal(getRoutePushInitial(true).x, '-100%');
  assert.equal(getRoutePushExit(false).x, '100%');
  assert.equal(getRoutePushExit(true).x, '-100%');
  const reduced = getEffectiveTransition({ duration: 0.24 }, true) as { duration?: number };
  assert.equal(reduced.duration, 0.01);
});

test('2. Design system CSS: WCAG AA secondary contrast & OS reduced-transparency solid fallback', () => {
  const css = read('src/index.css');
  assert.match(css, /--ios-text-secondary:\s*#636366;/, 'Light secondary text must use accessible #636366');
  assert.match(css, /--ios-text-secondary:\s*#98989D;/, 'Dark secondary text must use #98989D');
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\)[\s\S]*background-color:\s*#FFFFFF !important;/);
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\)[\s\S]*background-color:\s*#1C1C1E !important;/);
  assert.match(css, /\.ios-hairline-b/);
  assert.match(css, /\.ios-scrim-bottom/);
  assert.match(css, /\.ios-tabular/);
});

test('3. Overlay & States accessibility: dragControls, Escape dialog, 44px offline retry, localized ErrorState', () => {
  const overlay = read('src/components/ui/Overlay.tsx');
  assert.match(overlay, /useDragControls/);
  assert.match(overlay, /dragListener=\{false\}/);
  assert.match(overlay, /e\.key === 'Escape'/);
  const dialogSection = overlay.slice(overlay.indexOf('export const Dialog'));
  assert.match(dialogSection, /e\.key === 'Escape'/, 'Dialog must handle Escape key');

  const states = read('src/components/ui/States.tsx');
  assert.match(states, /min-h-\[44px\]/, 'OfflineBanner retry must meet 44px minimum target');
  assert.match(states, /t\('error_generic_desc'/);
});

test('4. Media experience: visibilitychange pause, play button, retry button, saveData preload guard, connection listener', () => {
  const story = read('src/components/StoryViewerModal.tsx');
  assert.match(story, /visibilitychange/);
  assert.match(story, /t\('play_video'/);
  assert.match(story, /setMediaRetryNonce/);

  const reader = read('src/components/WebtoonReaderModal.tsx');
  assert.match(reader, /saveData/);
  assert.match(reader, /isPreviewMode/);
  assert.match(reader, /rtl:rotate-180/);

  const smartImg = read('src/components/ui/SmartImage.tsx');
  assert.match(smartImg, /addEventListener\?\.\('change',\s*syncQuality\)/);
});

test('5. Account switcher security: strips forbidden secrets, rejects unsafe avatars, caps at 10, isolates removal/expiry', () => {
  clearAllSavedAccounts();

  const dirty = sanitizeSavedAccountEntry({
    userId: 'u_sec_1',
    username: '@alice',
    name: 'Alice',
    avatar: 'javascript:alert(1)',
    password: 'SHOULD_NEVER_BE_STORED',
    token: 'raw_jwt_secret',
    email: 'alice@example.com',
    role: 'admin',
    isVerified: true,
    lastActiveAt: 1000,
  });
  assert.ok(dirty);
  assert.equal(dirty.username, 'alice');
  assert.equal(dirty.avatar, '', 'Unsafe javascript: avatar must be stripped');
  assert.equal(hasForbiddenSecretKeys(dirty), false, 'Forbidden keys must never survive sanitization');
  assert.equal(sanitizeSavedAccountEntry({ userId: 'user-me', name: 'Guest' }), null);

  for (let i = 1; i <= MAX_SAVED_ACCOUNTS + 3; i++) {
    upsertSavedAccount({
      userId: `acct_${i}`,
      username: `user${i}`,
      name: `User ${i}`,
      avatar: `https://example.com/a${i}.png`,
    });
  }
  const list = loadSavedAccounts();
  assert.equal(list.length, MAX_SAVED_ACCOUNTS, 'Saved accounts list must cap at MAX_SAVED_ACCOUNTS');
  assert.equal(hasForbiddenSecretKeys(list), false);

  markSavedAccountExpired('acct_13', true);
  assert.equal(loadSavedAccounts().find((a) => a.userId === 'acct_13')?.sessionExpired, true);
  assert.equal(loadSavedAccounts().find((a) => a.userId === 'acct_12')?.sessionExpired, false);

  removeSavedAccount('acct_13');
  assert.equal(loadSavedAccounts().find((a) => a.userId === 'acct_13'), undefined);
  assert.ok(loadSavedAccounts().find((a) => a.userId === 'acct_12'));

  clearAllSavedAccounts();
  assert.equal(loadSavedAccounts().length, 0);
});

test('6. Multi-account switcher UI wiring: BottomNav long-press, Profile dropdown, Settings row, AuthModal pre-fill', () => {
  const bottomNav = read('src/components/BottomNav.tsx');
  assert.match(bottomNav, /onOpenAccountSwitcher/);
  assert.match(bottomNav, /hasMultipleAccounts/);
  assert.match(bottomNav, /clearLongPress/);

  const profile = read('src/components/ProfileView.tsx');
  assert.match(profile, /profile-account-switcher-btn/);
  assert.doesNotMatch(profile, /\/\s*57\b/, 'ProfileView must not contain hardcoded / 57');

  const auth = read('src/components/AuthModal.tsx');
  assert.match(auth, /initialIdentifier/);

  const app = read('src/App.tsx');
  assert.match(app, /AccountSwitcherSheet/);
  assert.match(app, /markSavedAccountExpired/);
  assert.match(app, /getRoutePushInitial\(isRtl\)/);
});

test('7. Stage 3D & 5 regression invariants: SettingsView, studio isolation, migrations 001-006 untouched', () => {
  const settings = read('src/components/SettingsView.tsx');
  assert.doesNotMatch(settings, /currentUser\.role/);
  assert.match(settings, /fetchStudioStatus\(\{\s*suppressSessionExpired:\s*true\s*\}\)/);
  assert.doesNotMatch(settings, /variant="danger"/);

  const migrations = fs
    .readdirSync(path.resolve(process.cwd(), 'db/migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  assert.equal(migrations.length, 6, `Expected 6 migrations, got ${migrations.length}`);
  assert.ok(migrations[5].startsWith('006_complete_product_and_security.sql'));
});

console.log(`\nALL REDESIGN PHASE 9 TESTS PASSED: ${passed}/7`);
