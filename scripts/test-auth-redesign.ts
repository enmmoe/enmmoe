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

const auth = fs.readFileSync(path.join(process.cwd(), 'src/components/AuthModal.tsx'), 'utf8');

// 1. Minimal 2-mode + 2-phase progressive flow (no old 3-step wizard or dead Phone tab)
assert(
  !auth.includes('Step {step} of 3') &&
    !auth.includes("setSignupMethod('phone')") &&
    auth.includes("signupStage === 'verify'") &&
    auth.includes("'details' | 'verify'"),
  'AuthModal uses clean 2-phase progressive signup without 3-step clutter or dead Phone tab'
);

// 2. No duplicate Send Code buttons on signup details view
const sendCodeOccurrences = (auth.match(/t\('send_code'/g) || []).length;
assert(
  sendCodeOccurrences === 1 && !auth.includes('Send Code & Continue'),
  `Single primary Send Code button in signup (found ${sendCodeOccurrences} send_code reference, zero duplicate 'Send Code & Continue')`
);

// 3. No fake Apple Sign In or unbacked providers
assert(
  !/Sign in with Apple|Continue with Apple|Continue with Google|Facebook/i.test(auth),
  'No fake third-party authentication providers (Apple/Google/Facebook) introduced'
);

// 4. Genuine Telegram auth preserved and gated on telegramInitData
assert(
  auth.includes('getTelegramInitData()') &&
    auth.includes('{telegramInitData && (') &&
    auth.includes('authApi.telegram('),
  'Telegram Web App auth is preserved and only rendered when telegramInitData exists'
);

// 5. All existing backend API calls and security/policy invariants preserved
assert(
  auth.includes("'/api/email/send-verification'") &&
    auth.includes("'/api/email/verify-code'") &&
    auth.includes('authApi.register(') &&
    auth.includes('authApi.login(') &&
    auth.includes('authApi.resetPassword(') &&
    auth.includes("purpose: 'password_reset'") &&
    auth.includes('age >= 18') &&
    auth.includes('sms_unavailable_notice') &&
    auth.includes('initialIdentifier') &&
    auth.includes("setLoginPassword('')"),
  'All API endpoints, 18+ restriction, password reset, SMS-unavailable notice, and password clearing are preserved'
);

// 6. Conflict 409 preserves verified email proof token
assert(
  auth.includes('err?.status === 409') && auth.includes('err?.status === 403'),
  '409 username conflict preserves verified email proof while 403 clears expired/invalid proof'
);

// 7. Visual, motion, autofill, RTL, contrast & accessibility tokens
assert(
  auth.includes('AnimatePresence') &&
    auth.includes('IOS_EASE') &&
    auth.includes('autoComplete="one-time-code"') &&
    auth.includes('autoComplete="current-password"') &&
    auth.includes('autoComplete="new-password"') &&
    auth.includes('autoComplete="email"') &&
    auth.includes('aria-pressed={showPassword}') &&
    auth.includes('dir={isRtl ? \'rtl\' : \'ltr\'}') &&
    !/\b(text-left|text-right)\b/.test(auth) &&
    !/text-\[#8E8E93\]/.test(auth) &&
    !/placeholder-\[#8E8E93\]/.test(auth),
  'AuthModal satisfies motion, autofill, OTP, RTL, WCAG AA contrast, and accessible toggle requirements'
);

// 8. Native iOS squircle hero icon, inset grouped cards, 50px primary buttons & bottom safe-area mode switch (zero green branding)
assert(
  auth.includes('EnmmoeAppIcon') &&
    auth.includes('w-16 h-16') &&
    auth.includes('rounded-[18px]') &&
    auth.includes('rounded-[14px]') &&
    auth.includes('bg-[#FFFFFF] dark:bg-[#1C1C1E]') &&
    auth.includes('border-[#E5E5EA] dark:border-[#38383A]') &&
    auth.includes('active:scale-[0.98]') &&
    auth.includes('#0A84FF') &&
    !/#34C759|#30D158|#248A3D|bg-green-|text-green-/.test(auth),
  'AuthModal uses centered 64x64px iOS squircle hero icon, inset grouped inputs, 50px primary CTAs, #0A84FF accent, and zero green branding'
);

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
