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

// 1. Dynamic viewport infrastructure (--app-height + Telegram + visualViewport)
const css = read('src/index.css');
assert(
  css.includes('--app-height: 100dvh') &&
    css.includes('.h-app-screen') &&
    css.includes('.min-h-app-screen') &&
    css.includes('overscroll-behavior: none'),
  'index.css defines --app-height, .h-app-screen, .min-h-app-screen, and overscroll containment'
);

const telegram = read('src/utils/telegram.ts');
assert(
  telegram.includes('installDynamicViewportVars') &&
    telegram.includes('visualViewport') &&
    telegram.includes('viewportChanged') &&
    telegram.includes('--app-height'),
  'telegram.ts exports installDynamicViewportVars syncing visualViewport and Telegram viewportChanged'
);

// 2. FullScreenScreen primitive + BottomSheet / Dialog preservation
const overlay = read('src/components/ui/Overlay.tsx');
assert(
  overlay.includes('export const FullScreenScreen') &&
    overlay.includes('export const BottomSheet') &&
    overlay.includes('export const Dialog') &&
    overlay.includes('h-app-screen w-full flex flex-col overflow-hidden') &&
    overlay.includes('pt-safe') &&
    overlay.includes('pb-safe'),
  'Overlay.tsx exports FullScreenScreen, BottomSheet, and Dialog with full-screen & safe-area support'
);

// 3. App shell removes constrained max-w-4xl frame and installs dynamic viewport listener
const app = read('src/App.tsx');
assert(
  app.includes('installDynamicViewportVars()') &&
    app.includes('h-app-screen w-full') &&
    !app.includes('max-w-4xl'),
  'App.tsx wires installDynamicViewportVars and removes max-w-4xl shell constraint'
);

// 4. Screen-level experiences converted to FullScreenScreen or edge-to-edge full-screen
const fullScreenComponents = [
  'src/components/AuthModal.tsx',
  'src/components/NotificationsModal.tsx',
  'src/components/EditProfileModal.tsx',
  'src/components/ProfilePrivacyModal.tsx',
  'src/components/AchievementShowcaseModal.tsx',
  'src/components/CreateModal.tsx',
  'src/components/StoryHighlightsModal.tsx',
  'src/components/SettingsView.tsx',
];

for (const file of fullScreenComponents) {
  const src = read(file);
  assert(
    src.includes('<FullScreenScreen') && !src.includes('<BottomSheet'),
    `${file} uses FullScreenScreen without constrained BottomSheet wrappers`
  );
}

const accountSwitcher = read('src/components/AccountSwitcherSheet.tsx');
const overlayUi = read('src/components/ui/Overlay.tsx');
assert(
  accountSwitcher.includes('<BottomSheet') &&
    accountSwitcher.includes('rounded-[14px]') &&
    accountSwitcher.includes('<Dialog') &&
    overlayUi.includes('rounded-t-[20px]') &&
    overlayUi.includes('w-9 h-[5px]'),
  'AccountSwitcherSheet uses native iOS BottomSheet detent with insetGrouped cards and confirmation Dialog'
);

// 5. MessagesHubView screen-level flows (Compose & Create Group) use FullScreenScreen while contextual sheets stay BottomSheet
const messages = read('src/components/MessagesHubView.tsx');
assert(
  messages.includes('<FullScreenScreen') &&
    messages.includes('isOpen={isComposeOpen}') &&
    messages.includes('isOpen={isGroupCreateOpen}') &&
    messages.includes('<BottomSheet') &&
    messages.includes('<Dialog'),
  'MessagesHubView converts New Message & New Group Chat to FullScreenScreen while keeping contextual sheets and dialogs'
);

// 6. Stories, Game, Reader, Studio, and ErrorBoundary fill dynamic viewport cleanly
const storyViewer = read('src/components/StoryViewerModal.tsx');
assert(
  storyViewer.includes('h-app-screen') &&
    storyViewer.includes('overflow-hidden') &&
    !storyViewer.includes('sm:max-h-[92dvh]') &&
    !storyViewer.includes('sm:rounded-[28px]'),
  'StoryViewerModal occupies full viewport height without desktop box cropping'
);

const storyCreator = read('src/components/StoryCreatorModal.tsx');
assert(
  storyCreator.includes('h-app-screen') &&
    storyCreator.includes('overflow-hidden') &&
    !storyCreator.includes('sm:my-3') &&
    !storyCreator.includes('sm:rounded-[28px]'),
  'StoryCreatorModal occupies full viewport height without desktop margin/corner cropping'
);

const game = read('src/components/GamePlaceholderModal.tsx');
assert(
  game.includes('h-app-screen') && !game.includes('pt-safe h-14') && game.includes('pb-safe'),
  'GamePlaceholderModal uses h-app-screen, non-squishing safe-area header, and pb-safe'
);

const studio = read('src/components/studio/AdminPublishingStudio.tsx');
assert(
  studio.includes('min-h-full') && studio.includes('pb-safe'),
  'AdminPublishingStudio uses min-h-full inside viewport shell with pb-safe'
);

const reader = read('src/components/WebtoonReaderModal.tsx');
assert(
  reader.includes('h-app-screen w-full') &&
    reader.includes('<BottomSheet') &&
    reader.includes('showPreferencesSheet') &&
    reader.includes('showCommentsSheet'),
  'WebtoonReaderModal uses h-app-screen full-screen reader and keeps contextual reader sheets'
);

const errorBoundary = read('src/components/ErrorBoundary.tsx');
assert(
  errorBoundary.includes('min-h-app-screen'),
  'ErrorBoundary uses min-h-app-screen'
);

// 7. Contextual sheets/dialogs intentionally preserved across key surfaces
const profileView = read('src/components/ProfileView.tsx');
assert(
  profileView.includes('<BottomSheet') && profileView.includes('<Dialog'),
  'ProfileView intentionally preserves contextual BottomSheets and confirmation Dialogs'
);

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
