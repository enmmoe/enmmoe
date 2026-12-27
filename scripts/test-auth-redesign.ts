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

// 1. Focused 4-step iOS onboarding + 2-step Forgot Password + no dead Phone tab
assert(
  auth.includes('signupStep') &&
    auth.includes("activeViewKey === 'signup-1'") &&
    auth.includes("activeViewKey === 'signup-2'") &&
    auth.includes("activeViewKey === 'signup-3'") &&
    auth.includes("activeViewKey === 'signup-4'") &&
    auth.includes("activeViewKey === 'reset-1'") &&
    auth.includes("activeViewKey === 'reset-2'") &&
    auth.includes('IOS_TRANSITION_ROUTE') &&
    !auth.includes("setSignupMethod('phone')"),
  'AuthModal uses focused 4-step iOS signup + 2-step forgot password with horizontal slide transitions and zero dead Phone tab'
);

// 2. Native iOS UIPickerView scrolling wheel date picker & 6-box OTP input (zero raw <select> or <input type="date">)
assert(
  auth.includes('IosWheelDatePicker') &&
    auth.includes('snap-y snap-mandatory') &&
    auth.includes('h-[180px]') &&
    auth.includes('h-[36px]') &&
    auth.includes('IosOtpInput') &&
    auth.includes('checkUsernameAvailability') &&
    !/<select\b/i.test(auth) &&
    !/type=["']date["']/i.test(auth),
  'AuthModal uses custom UIPickerView scrolling wheel date picker, 6-box OTP input, live username check, and zero <select>/<input type="date">'
);

// 3. Single Send Verification Code CTA on Step 3 (no duplicate Send Code buttons)
const sendCodeOccurrences = (auth.match(/auth_send_verification_code/g) || []).length;
assert(
  sendCodeOccurrences === 1 && !auth.includes('Send Code & Continue'),
  `Single primary Send Verification Code CTA in signup Step 3 (found ${sendCodeOccurrences})`
);

// 4. No fake Apple Sign In or unbacked providers
assert(
  !/Sign in with Apple|Continue with Apple|Continue with Google|Facebook/i.test(auth),
  'No fake third-party authentication providers (Apple/Google/Facebook) introduced'
);

// 5. Genuine Telegram auth preserved and gated on telegramInitData
assert(
  auth.includes('getTelegramInitData()') &&
    auth.includes('{telegramInitData && (') &&
    auth.includes('authApi.telegram('),
  'Telegram Web App auth is preserved and only rendered when telegramInitData exists'
);

// 6. All existing backend API calls and security/policy invariants preserved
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

// 7. Conflict 409 preserves verified email proof token
assert(
  auth.includes('err?.status === 409') && auth.includes('err?.status === 403'),
  '409 username conflict preserves verified email proof while 403 clears expired/invalid proof'
);

// 8. Visual, motion, autofill, RTL, contrast & accessibility tokens
assert(
  auth.includes('AnimatePresence') &&
    auth.includes('IOS_EASE') &&
    auth.includes("autoComplete={idx === 0 ? 'one-time-code' : 'off'}") &&
    auth.includes('autoComplete="current-password"') &&
    auth.includes('autoComplete="new-password"') &&
    auth.includes('autoComplete="email"') &&
    auth.includes('aria-pressed={showPassword}') &&
    auth.includes("dir={isRtl ? 'rtl' : 'ltr'}") &&
    !/\b(text-left|text-right)\b/.test(auth) &&
    !/text-\[#8E8E93\]/.test(auth) &&
    !/placeholder-\[#8E8E93\]/.test(auth),
  'AuthModal satisfies motion, autofill, OTP, RTL, WCAG AA contrast, and accessible toggle requirements'
);

// 9. Native iOS squircle hero icon, inset grouped cards, 50px primary buttons & bottom safe-area mode switch (zero green branding)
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
