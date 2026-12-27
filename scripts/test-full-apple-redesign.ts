import fs from 'node:fs';
import path from 'node:path';

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, details?: string) {
  if (condition) {
    passed++;
    console.log(`PASS: ${label}`);
  } else {
    failed++;
    console.error(`FAIL: ${label}${details ? ` — ${details}` : ''}`);
  }
}

function read(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
}

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

// 1. Unified Icon System exports
const iconSource = read('src/components/ui/Icon.tsx');
const uiBarrel = read('src/components/ui/index.ts');
assert(
  iconSource.includes('ENMMOE_ICON_SIZE') &&
    iconSource.includes('ENMMOE_ICON_WEIGHT') &&
    iconSource.includes('export const AppIcon') &&
    iconSource.includes('rtlFlip') &&
    iconSource.includes('aria-hidden') &&
    uiBarrel.includes("./Icon"),
  'Unified SF-Symbol-inspired Icon.tsx exports ENMMOE_ICON_SIZE, ENMMOE_ICON_WEIGHT, AppIcon and is re-exported from ui/index.ts'
);

// 2. Icon weight adoption across shared chrome
const iosSettingIcon = read('src/components/ui/IosSettingIcon.tsx');
const backButton = read('src/components/BackButton.tsx');
const hamburgerButton = read('src/components/HamburgerButton.tsx');
const bottomNav = read('src/components/BottomNav.tsx');
const badge = read('src/components/ui/Badge.tsx');
const switcher = read('src/components/AccountSwitcherSheet.tsx');
const storiesBar = read('src/components/StoriesBar.tsx');
const highlightsModal = read('src/components/StoryHighlightsModal.tsx');
assert(
  iosSettingIcon.includes('ENMMOE_ICON_WEIGHT') &&
    backButton.includes('ENMMOE_ICON_WEIGHT') &&
    hamburgerButton.includes('ENMMOE_ICON_WEIGHT') &&
    bottomNav.includes('ENMMOE_ICON_WEIGHT') &&
    badge.includes('ENMMOE_ICON_WEIGHT') &&
    switcher.includes('ENMMOE_ICON_WEIGHT') &&
    storiesBar.includes('ENMMOE_ICON_WEIGHT') &&
    highlightsModal.includes('ENMMOE_ICON_WEIGHT'),
  'All core shared chrome and navigation components consume ENMMOE_ICON_WEIGHT'
);

// 3. Zero green branding across src/components and src/App.tsx
const componentFiles = walkTs(path.join(process.cwd(), 'src/components'));
const appSource = read('src/App.tsx');
const greenHits: string[] = [];
const greenPattern = /#34C759|#30D158|#248A3D|\bbg-green-|\btext-green-|\bborder-green-|\bbg-emerald-|\btext-emerald-|\bborder-emerald-/;
for (const file of componentFiles) {
  const rel = path.relative(process.cwd(), file);
  const src = fs.readFileSync(file, 'utf8');
  if (greenPattern.test(src)) greenHits.push(rel);
}
if (greenPattern.test(appSource)) greenHits.push('src/App.tsx');
assert(greenHits.length === 0, 'Zero green branding colors remain in src/components or src/App.tsx', greenHits.join(', '));

// 4. MessagesHubView RTL bubble tails, attachments, contrast, and honesty (no fake edit message)
const messages = read('src/components/MessagesHubView.tsx');
const server = read('server.ts');
assert(
  messages.includes('rtl:rounded-br-[18px] rtl:rounded-bl-[5px]') &&
    messages.includes('rtl:rounded-bl-[18px] rtl:rounded-br-[5px]') &&
    !/\btext-left\b/.test(messages),
  'MessagesHubView uses RTL-safe bubble tails and zero hardcoded text-left classes'
);
assert(
  messages.includes('<Paperclip') &&
    messages.includes('<SmartImage') &&
    messages.includes('showRetryOnError') &&
    messages.includes('tabular-nums'),
  'MessagesHubView uses Paperclip file links, SmartImage with retry fallback for images, and tabular-nums durations'
);
assert(
  !/\/api\/messages\/edit/.test(server) &&
    !/\/api\/messages\/edit/.test(messages) &&
    !/edit_message/.test(messages),
  'No fake Edit Message control is exposed while server.ts lacks an edit message endpoint'
);

// 5. Contrast hygiene: zero low-contrast text-[#8E8E93] without dark pairing across src/components
const lowContrastHits: string[] = [];
for (const file of componentFiles) {
  const rel = path.relative(process.cwd(), file);
  if (rel.includes('ChatCatMascot') || rel.includes('ConversationCompanionMascot')) continue;
  const src = fs.readFileSync(file, 'utf8');
  if (/text-\[#8E8E93\](?!\s+dark:text-)/.test(src)) lowContrastHits.push(rel);
}
assert(
  lowContrastHits.length === 0,
  'Zero unpaired low-contrast text-[#8E8E93] tokens remain in src/components',
  lowContrastHits.join(', ')
);

// 6. RTL BackButton & HamburgerButton & CloseFriends & LanguageScreen
assert(
  backButton.includes('-ms-1') &&
    hamburgerButton.includes('-me-[7px]') &&
    !read('src/components/CloseFriendsScreen.tsx').includes('text-left') &&
    !read('src/components/LanguageScreen.tsx').includes('text-left'),
  'BackButton, HamburgerButton, CloseFriendsScreen, and LanguageScreen use RTL-safe directional classes'
);

// 7. Preserve critical security and static contract invariants
const settings = read('src/components/SettingsView.tsx');
assert(
  settings.includes('fetchStudioStatus({ suppressSessionExpired: true })') &&
    !settings.includes('currentUser.role') &&
    !settings.includes('variant="danger"'),
  'SettingsView preserves studio auth check, no currentUser.role references, and destructive button variant'
);

const studioFiles = walkTs(path.join(process.cwd(), 'src/components/studio'));
const studioViolations: string[] = [];
for (const file of studioFiles) {
  const rel = path.relative(process.cwd(), file);
  const src = fs.readFileSync(file, 'utf8');
  if (/imagekit/i.test(src) || src.includes('currentUser.role') || src.includes('localStorage') || src.includes('/api/webtoons/')) {
    studioViolations.push(rel);
  }
}
assert(studioViolations.length === 0, 'Studio components preserve all security isolation bans', studioViolations.join(', '));

const migrations = fs.readdirSync(path.join(process.cwd(), 'db/migrations')).sort();
assert(
  migrations.length === 6 && migrations[5] === '006_complete_product_and_security.sql',
  'db/migrations remains untouched with exactly 6 files ending in unapplied 006_complete_product_and_security.sql',
  migrations.join(', ')
);

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
