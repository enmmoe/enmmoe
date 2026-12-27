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

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

const files = [...walkTs(path.join(process.cwd(), 'src/components')), path.join(process.cwd(), 'src/App.tsx')];

// 1. ZERO text-left / text-right anywhere in src/components or src/App.tsx
const rtlTextHits: string[] = [];
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  if (/\b(text-left|text-right)\b/.test(src)) rtlTextHits.push(path.relative(process.cwd(), file));
}
assert(rtlTextHits.length === 0, 'Zero text-left or text-right utilities remain in src/components or src/App.tsx', rtlTextHits.join(', '));

// 2. ZERO low-contrast placeholder-[#8E8E93] anywhere in src/components or src/App.tsx
const phHits: string[] = [];
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  if (/placeholder-\[#8E8E93\]/.test(src)) phHits.push(path.relative(process.cwd(), file));
}
assert(phHits.length === 0, 'Zero low-contrast placeholder-[#8E8E93] tokens remain', phHits.join(', '));

// 3. ZERO raw Tailwind stroke-[...] icon overrides
const strokeHits: string[] = [];
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  if (/stroke-\[[0-9.]+\]/.test(src)) strokeHits.push(path.relative(process.cwd(), file));
}
assert(strokeHits.length === 0, 'Zero raw Tailwind stroke-[...] icon overrides remain', strokeHits.join(', '));

// 4. AppIcon actively adopted across all 7 Lucide-using UI primitives
const uiPrimitives = [
  'src/components/ui/Button.tsx',
  'src/components/ui/Inputs.tsx',
  'src/components/ui/Overlay.tsx',
  'src/components/ui/Toast.tsx',
  'src/components/ui/States.tsx',
  'src/components/ui/SmartImage.tsx',
  'src/components/ui/ProgressIndicator.tsx',
];
const missingUiAppIcon = uiPrimitives.filter((f) => !fs.readFileSync(path.join(process.cwd(), f), 'utf8').includes('<AppIcon'));
assert(missingUiAppIcon.length === 0, 'All 7 Lucide-using UI primitives render <AppIcon>', missingUiAppIcon.join(', '));

// 5. Overlay.tsx focus management (save & restore focus on BottomSheet and Dialog)
const overlay = fs.readFileSync(path.join(process.cwd(), 'src/components/ui/Overlay.tsx'), 'utf8');
assert(
  overlay.includes('prevFocusRef.current = document.activeElement') &&
    overlay.includes('sheetRef.current?.focus') &&
    overlay.includes('dialogRef.current?.focus') &&
    overlay.includes('tabIndex={-1}'),
  'BottomSheet and Dialog save/restore focus for keyboard & screen-reader users'
);

// 6. Toast.tsx action button enforces min-h-[44px] touch target
const toast = fs.readFileSync(path.join(process.cwd(), 'src/components/ui/Toast.tsx'), 'utf8');
assert(
  toast.includes('min-h-[44px] inline-flex items-center text-[13px] font-semibold text-[#0A84FF]'),
  'Toast action button meets 44px minimum touch target'
);

// 7. StoryHighlightsModal add-to-highlight button meets 44px touch target
const highlights = fs.readFileSync(path.join(process.cwd(), 'src/components/StoryHighlightsModal.tsx'), 'utf8');
assert(
  highlights.includes('min-w-[44px] min-h-[44px] flex items-start justify-end p-1.5'),
  'StoryHighlightsModal add-to-highlight overlay button meets 44px minimum touch target'
);

// 8. Selection controls expose accessible aria-pressed states
const report = fs.readFileSync(path.join(process.cwd(), 'src/components/ReportModal.tsx'), 'utf8');
const forward = fs.readFileSync(path.join(process.cwd(), 'src/components/ForwardModal.tsx'), 'utf8');
const language = fs.readFileSync(path.join(process.cwd(), 'src/components/LanguageScreen.tsx'), 'utf8');
assert(
  report.includes('aria-pressed={selected}') &&
    forward.includes('aria-pressed={isSent}') &&
    forward.includes('disabled:cursor-not-allowed') &&
    language.includes('aria-pressed={isSelected}'),
  'ReportModal, ForwardModal, and LanguageScreen expose aria-pressed states and disabled cursor clarity'
);

// 9. AppIcon call-site coverage threshold across core app chrome & screens
let appIconFiles = 0;
for (const file of files) {
  if (file.endsWith('ui/Icon.tsx')) continue;
  if (fs.readFileSync(file, 'utf8').includes('<AppIcon')) appIconFiles++;
}
assert(appIconFiles >= 25, `AppIcon adopted in ${appIconFiles} component files (>=25)`);

// 10. Custom artwork and strict boundaries remain intact
const mascotsIntact =
  fs.existsSync(path.join(process.cwd(), 'src/components/ChatCatMascot.tsx')) &&
  fs.existsSync(path.join(process.cwd(), 'src/components/ConversationCompanionMascot.tsx')) &&
  fs.existsSync(path.join(process.cwd(), 'src/components/EnmmoeLogo.tsx')) &&
  fs.existsSync(path.join(process.cwd(), 'src/components/EnmmoeFlame.tsx'));
const migrations = fs.readdirSync(path.join(process.cwd(), 'db/migrations')).sort();
assert(
  mascotsIntact && migrations.length === 6 && migrations[5] === '006_complete_product_and_security.sql',
  'Custom artwork/mascots intact and db/migrations untouched (exact 6 files, 006 unapplied)'
);

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
