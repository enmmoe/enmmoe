import React, { useState, useEffect, useId } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  Info,
  Lock,
  Mail,
  Send,
  User as UserIcon,
} from 'lucide-react';
import { User, Gender } from '../types';
import { ENMMOE_AVATARS } from '../data/enmmoeAvatars';
import { AppIcon, Avatar, Button, FullScreenScreen, useToast } from './ui';
import { EnmmoeAppIcon } from './EnmmoeLogo';
import { useLanguage } from '../utils/i18n';
import { IOS_EASE } from '../utils/motion';
import {
  TelegramOnboardingProfile,
  apiFetch,
  authApi,
} from '../utils/socialSync';
import { getTelegramInitData } from '../utils/telegram';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: User) => void;
  initialMode?: 'signup' | 'login';
  initialIdentifier?: string;
  sessionExpiredMessage?: string;
  dismissible?: boolean;
  telegramOnboarding?: TelegramOnboardingProfile | null;
  onClearTelegramOnboarding?: () => void;
}

const AVATAR_PRESETS = ENMMOE_AVATARS.map((a) => a.src);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getPasswordStrength(pw: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (!pw) return { score: 0, label: '' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12 || (/[A-Z]/.test(pw) && /[a-z]/.test(pw))) score++;
  if (/[0-9]/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score++;
  const clamped = Math.min(3, Math.max(1, score)) as 1 | 2 | 3;
  return {
    score: clamped,
    label: clamped === 1 ? 'Needs work' : clamped === 2 ? 'Good' : 'Strong',
  };
}

function buildUserFromAuth(
  srvUser: {
    id: string;
    name: string;
    username: string;
    email?: string;
    avatar?: string;
    bio?: string;
    isVerified?: boolean;
    isPremium?: boolean;
    isEmailVerified?: boolean;
  },
  fallback: {
    gender: Gender;
    age: number;
    email?: string;
    avatar?: string;
    bio?: string;
    joinDate: string;
    isNew?: boolean;
  }
): User {
  return {
    id: srvUser.id,
    name: srvUser.name,
    surname: '',
    username: srvUser.username,
    email: srvUser.email || fallback.email,
    isEmailVerified: Boolean(srvUser.isEmailVerified),
    avatar: srvUser.avatar ?? fallback.avatar ?? '',
    gender: fallback.gender,
    age: fallback.age,
    bio: srvUser.bio ?? fallback.bio ?? '',
    location: '',
    joinDate: fallback.joinDate,
    isVerified: Boolean(srvUser.isVerified),
    isPremium: Boolean(srvUser.isPremium),
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    likesCount: 0,
    followingIds: [],
    blockedUserIds: [],
    mutedUserIds: [],
    closeFriendIds: [],
    hiddenStoryUserIds: [],
    mutedStoryAuthorIds: [],
    savedPostIds: [],
    hearts: fallback.isNew ? 250 : 0,
    moneyPoints: fallback.isNew ? 500 : 0,
    walletBalance: 0,
    level: 1,
    xp: 0,
    maxXp: 500,
    kissPoints: 0,
    emotionPoints: 0,
    admire: 0,
    league: 'Bronze',
    rank: fallback.isNew ? 450 : 1,
    referralCode: fallback.isNew
      ? `ENM${Math.floor(100000 + Math.random() * 900000)}`
      : '',
    referralCount: 0,
    lastClaimTimestamp: Date.now(),
    isChannelJoined: true,
    inventory: [],
    relationships: [],
    guests: [],
    theme: 'light',
  };
}

const VIEW_MOTION = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: { duration: 0.18, ease: IOS_EASE },
};

const GROUPED_CARD =
  'rounded-[14px] bg-[#FFFFFF] dark:bg-[#1C1C1E] border border-[#E5E5EA] dark:border-[#38383A] divide-y divide-[#E5E5EA] dark:divide-[#38383A] overflow-hidden';

const GROUPED_ROW =
  'flex items-center min-h-[50px] px-3.5 gap-2.5 transition-colors focus-within:bg-[#0A84FF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.06]';

const GROUPED_INPUT =
  'flex-1 min-w-0 bg-transparent border-0 text-[16px] leading-[1.35] text-black dark:text-white placeholder-[#636366] dark:placeholder-[#98989D] outline-none text-start py-3';

const GROUPED_SELECT =
  'w-full min-h-[50px] bg-transparent border-0 px-3 text-[16px] text-black dark:text-white outline-none focus:bg-[#0A84FF]/[0.04] dark:focus:bg-[#0A84FF]/[0.08] transition-colors cursor-pointer';

const PRIMARY_AUTH_BTN = '!h-[50px] !min-h-[50px] !rounded-[14px] active:scale-[0.98]';

const SECONDARY_AUTH_BTN =
  '!h-[50px] !min-h-[50px] !rounded-[14px] !bg-[#FFFFFF] hover:!bg-[#E5E5EA]/60 dark:!bg-[#1C1C1E] dark:hover:!bg-[#2C2C2E] border border-[#E5E5EA] dark:border-[#38383A] active:scale-[0.98]';

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'login',
  initialIdentifier = '',
  sessionExpiredMessage,
  dismissible = true,
  telegramOnboarding = null,
  onClearTelegramOnboarding,
}) => {
  const { showToast } = useToast();
  const { t, isRtl } = useLanguage();
  const headingId = useId();

  const [authMode, setAuthMode] = useState<'signup' | 'login'>(initialMode);
  // Two-phase progressive signup: 'details' -> 'verify' (no 3-step bloat, no duplicate Send Code)
  const [signupStage, setSignupStage] = useState<'details' | 'verify'>('details');
  const [showForgotPassword, setShowForgotPassword] = useState(false);

  // Sign-up fields
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [birthYear, setBirthYear] = useState('2000');
  const [birthMonth, setBirthMonth] = useState('06');
  const [birthDay, setBirthDay] = useState('15');
  const [calculatedAge, setCalculatedAge] = useState(24);
  const [ageValid, setAgeValid] = useState(true);
  const [gender] = useState<Gender>('Girl');
  const [selectedAvatar, setSelectedAvatar] = useState(AVATAR_PRESETS[0] || '');
  const [bio] = useState('Creator & story reader.');

  // Email verification state
  const [verificationCode, setVerificationCode] = useState('');
  const [isCodeSent, setIsCodeSent] = useState(false);
  const [lastSentEmail, setLastSentEmail] = useState<string | null>(null);
  const [codeSentViaRelay, setCodeSentViaRelay] = useState(false);
  const [devPreviewCode, setDevPreviewCode] = useState<string | null>(null);
  const [emailVerificationToken, setEmailVerificationToken] = useState<string | null>(null);
  const [verifiedEmailAddress, setVerifiedEmailAddress] = useState<string | null>(null);
  const [resendTimer, setResendTimer] = useState(0);

  // Login fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Forgot-password reset fields
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetCodeSent, setResetCodeSent] = useState(false);
  const [resetPreviewCode, setResetPreviewCode] = useState<string | null>(null);
  const [resetStatus, setResetStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [isSendingResetCode, setIsSendingResetCode] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Telegram onboarding
  const [activeTelegramProfile, setActiveTelegramProfile] =
    useState<TelegramOnboardingProfile | null>(telegramOnboarding);

  // Feedback & busy states
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setShowForgotPassword(false);
      setShowPassword(false);
      setShowResetPassword(false);
      setResetStatus(null);
      setResetCodeSent(false);
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setResetPreviewCode(null);
      setAuthMode(initialMode);
      setSignupStage('details');
      if (initialIdentifier) {
        setLoginIdentifier(initialIdentifier);
      }
      setLoginPassword('');
    }
  }, [isOpen, initialMode, initialIdentifier]);

  useEffect(() => {
    setActiveTelegramProfile(telegramOnboarding);
    if (telegramOnboarding) {
      setFullName((prev) => prev || telegramOnboarding.suggestedName || '');
      setUsername((prev) => prev || telegramOnboarding.suggestedUsername || '');
      setErrorMsg(null);
    }
  }, [telegramOnboarding]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const interval = setInterval(() => setResendTimer((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearInterval(interval);
  }, [resendTimer]);

  useEffect(() => {
    const birthDate = new Date(
      parseInt(birthYear, 10),
      parseInt(birthMonth, 10) - 1,
      parseInt(birthDay, 10)
    );
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const mDiff = today.getMonth() - birthDate.getMonth();
    if (mDiff < 0 || (mDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    setCalculatedAge(age);
    setAgeValid(age >= 18);
  }, [birthYear, birthMonth, birthDay]);

  const normalizedSignupEmail = email.trim().toLowerCase();
  const isEmailValid = EMAIL_REGEX.test(normalizedSignupEmail);
  const isEmailAlreadyVerified = Boolean(
    emailVerificationToken && verifiedEmailAddress === normalizedSignupEmail
  );
  const meetsMinLength = password.length >= 8;
  const pwStrength = getPasswordStrength(password);
  const telegramInitData = getTelegramInitData();

  const switchMode = (next: 'login' | 'signup') => {
    setAuthMode(next);
    setShowForgotPassword(false);
    setShowPassword(false);
    setErrorMsg(null);
    setResetStatus(null);
    if (next === 'signup' && isCodeSent && lastSentEmail === normalizedSignupEmail && !isEmailAlreadyVerified) {
      setSignupStage('verify');
    } else {
      setSignupStage('details');
    }
  };

  const requestSignupCode = async (targetEmail: string): Promise<boolean> => {
    setIsSendingCode(true);
    try {
      const res = await apiFetch('/api/email/send-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail, userName: fullName.trim() || undefined }),
        suppressSessionExpired: true,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || `Could not send verification code (${res.status}).`);
        return false;
      }
      const deliveredViaRelay = data.smtpSent === true;
      const previewCode = typeof data.previewCode === 'string' ? data.previewCode : null;
      if (!deliveredViaRelay && !previewCode) {
        setIsCodeSent(false);
        setCodeSentViaRelay(false);
        setErrorMsg('Email delivery failed. Please try again later.');
        return false;
      }
      setLastSentEmail(targetEmail);
      setCodeSentViaRelay(deliveredViaRelay);
      setDevPreviewCode(previewCode);
      setIsCodeSent(true);
      setVerificationCode('');
      setResendTimer(60);
      if (deliveredViaRelay) {
        showToast('Verification code sent', { type: 'success' });
      } else {
        showToast('Preview mode: code generated locally (no email sent)', { type: 'info' });
      }
      return true;
    } catch {
      setErrorMsg('Network error sending verification code. Please try again.');
      return false;
    } finally {
      setIsSendingCode(false);
    }
  };

  const handleResendSignupCode = async () => {
    if (isSendingCode || resendTimer > 0) return;
    setErrorMsg(null);
    if (!isEmailValid) {
      setErrorMsg(t('invalid_email_error', 'Please enter a valid email address.'));
      setSignupStage('details');
      return;
    }
    await requestSignupCode(normalizedSignupEmail);
  };

  const performRegistration = async (tokenToUse: string) => {
    const cleanUsername =
      username.trim().toLowerCase().replace(/[^a-z0-9_.]/g, '') ||
      fullName.trim().toLowerCase().replace(/[^a-z0-9_.]+/g, '_').replace(/^_+|_+$/g, '');
    if (cleanUsername.length < 2 || cleanUsername.length > 32) {
      setErrorMsg('Username must be between 2 and 32 characters.');
      setSignupStage('details');
      return;
    }
    const formattedBirthDate = `${birthYear}-${birthMonth}-${birthDay}`;
    setIsSubmitting(true);
    try {
      const authRes = await authApi.register({
        name: fullName.trim(),
        username: cleanUsername,
        email: normalizedSignupEmail,
        emailVerificationToken: tokenToUse,
        password,
        birthDate: formattedBirthDate,
        avatar: selectedAvatar,
        bio,
      });

      const newUser = buildUserFromAuth(authRes.user, {
        gender,
        age: calculatedAge,
        email: normalizedSignupEmail,
        avatar: selectedAvatar,
        bio,
        joinDate: 'Just now',
        isNew: true,
      });

      setEmailVerificationToken(null);
      setVerifiedEmailAddress(null);
      setPassword('');
      setVerificationCode('');
      showToast(`Welcome, ${newUser.name}`, { type: 'success' });
      onSuccess(newUser);
      onClose();
    } catch (err: any) {
      if (err?.status === 403) {
        setEmailVerificationToken(null);
        setVerifiedEmailAddress(null);
        setIsCodeSent(false);
        setVerificationCode('');
        setSignupStage('details');
      } else if (err?.status === 409) {
        // Keep verified proof intact so the user can adjust username/email without re-verifying.
        setSignupStage('details');
      }
      setErrorMsg(
        err?.message || 'Could not create account. Please check your connection and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignupDetailsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingCode || isSubmitting) return;
    setErrorMsg(null);

    if (!fullName.trim()) {
      setErrorMsg('Please enter your display name.');
      return;
    }
    if (!isEmailValid) {
      setErrorMsg(t('invalid_email_error', 'Please enter a valid email address.'));
      return;
    }
    if (!meetsMinLength) {
      setErrorMsg(t('at_least_8_chars', 'At least 8 characters'));
      return;
    }
    if (!ageValid) {
      setErrorMsg('You must be at least 18 years old.');
      return;
    }

    // If this exact email already has a valid verification proof token, register immediately.
    if (isEmailAlreadyVerified && emailVerificationToken) {
      await performRegistration(emailVerificationToken);
      return;
    }

    // If code was already sent for this exact email and cooldown is active, proceed directly to code entry.
    if (isCodeSent && lastSentEmail === normalizedSignupEmail && resendTimer > 0) {
      setSignupStage('verify');
      return;
    }

    const ok = await requestSignupCode(normalizedSignupEmail);
    if (ok) {
      setSignupStage('verify');
    }
  };

  const handleVerifyAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifyingCode || isSubmitting) return;
    setErrorMsg(null);

    if (isEmailAlreadyVerified && emailVerificationToken) {
      await performRegistration(emailVerificationToken);
      return;
    }

    const cleanCode = verificationCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setErrorMsg(t('enter_6_digit_code', 'Please enter the 6-digit verification code.'));
      return;
    }

    setIsVerifyingCode(true);
    let verifiedToken: string | null = null;
    try {
      const res = await apiFetch('/api/email/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normalizedSignupEmail,
          code: cleanCode,
        }),
        suppressSessionExpired: true,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || 'Invalid or expired verification code.');
        return;
      }
      if (
        !data?.isVerified ||
        typeof data?.emailVerificationToken !== 'string' ||
        !data.emailVerificationToken
      ) {
        setErrorMsg(
          'Could not confirm email verification with the server. Please request a new code.'
        );
        return;
      }
      verifiedToken = data.emailVerificationToken;
      setEmailVerificationToken(verifiedToken);
      setVerifiedEmailAddress(normalizedSignupEmail);
    } catch {
      setErrorMsg('Network error verifying code. Please check your connection and try again.');
      return;
    } finally {
      setIsVerifyingCode(false);
    }

    if (verifiedToken) {
      await performRegistration(verifiedToken);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);
    if (!loginIdentifier.trim() || !loginPassword.trim()) {
      setErrorMsg('Please enter both your email or username and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const authRes = await authApi.login({
        identifier: loginIdentifier.trim(),
        password: loginPassword,
      });

      const loggedUser = buildUserFromAuth(authRes.user, {
        gender: 'Girl',
        age: 22,
        joinDate: 'Member',
      });

      setLoginPassword('');
      showToast('Signed in', { type: 'success' });
      onSuccess(loggedUser);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid credentials. Please check your details and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendResetCode = async () => {
    if (isSendingResetCode) return;
    setResetStatus(null);
    const normalized = resetEmail.trim().toLowerCase();
    if (!EMAIL_REGEX.test(normalized)) {
      setResetStatus({
        kind: 'error',
        text: t('invalid_email_error', 'Please enter a valid email address.'),
      });
      return;
    }
    setIsSendingResetCode(true);
    try {
      const res = await apiFetch('/api/email/send-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalized, purpose: 'password_reset' }),
        suppressSessionExpired: true,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setResetStatus({
          kind: 'error',
          text: data?.error || t('reset_code_send_failed', 'Could not send reset code.'),
        });
        return;
      }
      setResetCodeSent(true);
      setResetPreviewCode(typeof data.previewCode === 'string' ? data.previewCode : null);
      setResetStatus({
        kind: 'success',
        text: t(
          'reset_code_sent',
          'If an account matches that email, a 6-digit reset code was sent.'
        ),
      });
    } catch {
      setResetStatus({
        kind: 'error',
        text: t('network_error', 'Network error. Please try again.'),
      });
    } finally {
      setIsSendingResetCode(false);
    }
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isResettingPassword) return;
    setResetStatus(null);
    const normalized = resetEmail.trim().toLowerCase();
    if (!/^\d{6}$/.test(resetCode.trim())) {
      setResetStatus({
        kind: 'error',
        text: t('enter_6_digit_code', 'Please enter the 6-digit verification code.'),
      });
      return;
    }
    if (resetNewPassword.length < 8) {
      setResetStatus({
        kind: 'error',
        text: t('at_least_8_chars', 'At least 8 characters'),
      });
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setResetStatus({
        kind: 'error',
        text: t('passwords_do_not_match', 'New passwords do not match.'),
      });
      return;
    }
    setIsResettingPassword(true);
    try {
      await authApi.resetPassword({
        email: normalized,
        code: resetCode.trim(),
        newPassword: resetNewPassword,
      });
      showToast(t('password_reset_success', 'Password reset. Please sign in.'), {
        type: 'success',
      });
      setLoginIdentifier(normalized);
      setLoginPassword('');
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setResetCodeSent(false);
      setResetPreviewCode(null);
      setShowForgotPassword(false);
      setResetStatus(null);
    } catch (err: any) {
      setResetStatus({
        kind: 'error',
        text: err?.message || t('password_reset_failed', 'Could not reset password.'),
      });
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleTelegramContinue = async () => {
    if (isSubmitting) return;
    setErrorMsg(null);
    const rawInitData = getTelegramInitData();
    if (!rawInitData) {
      setErrorMsg('Open this app inside Telegram to sign in with Telegram.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await authApi.telegram({ initData: rawInitData });
      if (res.success === true) {
        if (res.user?.id) {
          showToast(`Welcome, ${res.user.name}`, { type: 'success' });
          onSuccess(buildUserFromAuth(res.user, { gender, age: 22, joinDate: 'Member' }));
          onClose();
        }
        return;
      } else if (res.requiresRegistration) {
        setActiveTelegramProfile(res.telegramProfile);
        setFullName(res.telegramProfile.suggestedName || '');
        setUsername(res.telegramProfile.suggestedUsername || '');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not verify Telegram session. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCompleteTelegramSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);
    const rawInitData = getTelegramInitData();
    if (!rawInitData) {
      setErrorMsg('Telegram authentication data is unavailable. Please reopen inside Telegram.');
      return;
    }
    if (!ageValid) {
      setErrorMsg('You must be at least 18 years old to create an account.');
      return;
    }
    if (!fullName.trim()) {
      setErrorMsg('Please enter your display name.');
      return;
    }
    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_.]/g, '');
    if (cleanUsername && cleanUsername.length < 2) {
      setErrorMsg('Username must be at least 2 characters.');
      return;
    }
    const formattedBirthDate = `${birthYear}-${birthMonth}-${birthDay}`;

    setIsSubmitting(true);
    try {
      const res = await authApi.telegram({
        initData: rawInitData,
        birthDate: formattedBirthDate,
        name: fullName.trim(),
        username: cleanUsername || undefined,
      });
      if (res.success && res.user?.id) {
        showToast(`Welcome, ${res.user.name}`, { type: 'success' });
        onSuccess(
          buildUserFromAuth(res.user, {
            gender,
            age: calculatedAge,
            joinDate: 'Just now',
            isNew: true,
          })
        );
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not complete Telegram registration.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const sheetTitle = activeTelegramProfile
    ? 'Finish Telegram Setup'
    : showForgotPassword
    ? t('reset_password_title', 'Reset Password')
    : authMode === 'signup'
    ? 'Create Account'
    : t('sign_in', 'Sign In');

  const activeViewKey = activeTelegramProfile
    ? 'telegram'
    : showForgotPassword
    ? 'reset'
    : authMode === 'signup'
    ? `signup-${signupStage}`
    : 'login';

  const bottomModeSwitchFooter =
    activeViewKey === 'login' ? (
      <div className="flex items-center justify-center gap-1.5 text-[15px]">
        <span className="text-[#636366] dark:text-[#98989D]">
          {t('new_to_enmmoe', 'New to enmmoe?')}
        </span>
        <button
          id="auth-switch-to-signup"
          type="button"
          onClick={() => switchMode('signup')}
          className="min-h-[44px] px-1 font-semibold text-[#0A84FF] hover:opacity-75 transition-opacity cursor-pointer bg-transparent border-0"
        >
          {'Create Account'}
        </button>
      </div>
    ) : activeViewKey === 'signup-details' ? (
      <div className="flex items-center justify-center gap-1.5 text-[15px]">
        <span className="text-[#636366] dark:text-[#98989D]">
          {t('already_have_account', 'Already have an account?')}
        </span>
        <button
          id="auth-switch-to-login"
          type="button"
          onClick={() => switchMode('login')}
          className="min-h-[44px] px-1 font-semibold text-[#0A84FF] hover:opacity-75 transition-opacity cursor-pointer bg-transparent border-0"
        >
          {t('sign_in', 'Sign In')}
        </button>
      </div>
    ) : undefined;

  return (
    <FullScreenScreen
      isOpen={isOpen}
      onClose={onClose}
      dismissible={dismissible}
      showCloseButton={dismissible}
      hideHeader={!dismissible}
      hideHeaderBorder
      title={sheetTitle}
      bgClassName="bg-[#F2F2F7] dark:bg-black"
      headerBgClassName="bg-[#F2F2F7]/95 dark:bg-black/95 backdrop-blur-xl"
      footerClassName="bg-[#F2F2F7]/95 dark:bg-black/95 backdrop-blur-xl border-t border-[#E5E5EA]/70 dark:border-[#38383A]/70"
      footer={bottomModeSwitchFooter}
      contentMaxWidthClass="max-w-md"
      bodyClassName={`flex flex-col ${dismissible ? '' : 'pt-safe'}`}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="w-full my-auto px-5 sm:px-6 pt-4 pb-6 flex flex-col"
        aria-labelledby={headingId}
      >
        {/* Centered Native iOS Hero Branding */}
        <div className="mb-6 text-center">
          <div className="w-16 h-16 rounded-[18px] mx-auto mb-4 bg-[#FFFFFF] dark:bg-[#1C1C1E] border border-[#E5E5EA] dark:border-[#38383A] shadow-[0_6px_18px_rgba(0,0,0,0.08)] dark:shadow-[0_8px_22px_rgba(0,0,0,0.45)] flex items-center justify-center">
            <EnmmoeAppIcon className="w-9 h-9" ariaLabel="enmmoe" />
          </div>
          <h1
            id={headingId}
            className="text-[28px] leading-[1.18] font-bold tracking-tight text-black dark:text-white"
          >
            {activeTelegramProfile
              ? 'Complete your profile'
              : showForgotPassword
              ? t('reset_password_title', 'Reset Password')
              : authMode === 'signup'
              ? signupStage === 'verify'
                ? 'Verify your email'
                : 'Create Account'
              : 'Welcome back'}
          </h1>
          <p className="mt-1.5 text-[15px] leading-[1.4] text-[#636366] dark:text-[#98989D] max-w-[300px] mx-auto">
            {activeTelegramProfile
              ? 'Confirm your age and profile details to continue with Telegram.'
              : showForgotPassword
              ? 'Enter your email and we will send a 6-digit code to set a new password.'
              : authMode === 'signup'
              ? signupStage === 'verify'
                ? `Enter the 6-digit code sent to ${normalizedSignupEmail}.`
                : 'Read stories, follow creators, and stay connected.'
              : 'Sign in to continue to enmmoe.'}
          </p>
        </div>

        {/* Session Expired Notice */}
        {sessionExpiredMessage && (
          <div
            role="status"
            className="mb-4 px-3.5 py-3 rounded-[14px] bg-[#0A84FF]/10 text-black dark:text-white text-[13.5px] font-medium flex items-start gap-2.5 text-start"
          >
            <AppIcon icon={Info} size="sm" className="text-[#0A84FF] mt-0.5 shrink-0" />
            <span>{sessionExpiredMessage}</span>
          </div>
        )}

        {/* Inline Error Banner */}
        <AnimatePresence initial={false}>
          {errorMsg && (
            <motion.div
              key="auth-error"
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: IOS_EASE }}
              className="mb-4 px-3.5 py-3 rounded-[14px] bg-[#FF3B30]/10 dark:bg-[#FF453A]/15 text-[#B40011] dark:text-[#FF6961] text-[13.5px] font-medium flex items-start gap-2.5 text-start"
            >
              <AppIcon icon={AlertCircle} size="sm" className="mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Animated View Area */}
        <AnimatePresence mode="wait" initial={false}>
          {/* ==================== TELEGRAM ONBOARDING ==================== */}
          {activeViewKey === 'telegram' && activeTelegramProfile && (
            <motion.form
              key="telegram"
              {...VIEW_MOTION}
              onSubmit={handleCompleteTelegramSignup}
              className="space-y-4"
            >
              <div className="flex items-center gap-3 p-3 rounded-[14px] bg-[#FFFFFF] dark:bg-[#1C1C1E] border border-[#E5E5EA] dark:border-[#38383A]">
                <Avatar
                  src={activeTelegramProfile.avatar || ''}
                  name={activeTelegramProfile.suggestedName}
                  size="md"
                />
                <div className="min-w-0 flex-1 text-start">
                  <p className="text-[15px] font-semibold text-black dark:text-white truncate">
                    {activeTelegramProfile.suggestedName}
                  </p>
                  <p className="text-[12.5px] text-[#0A84FF] font-medium">
                    {'Telegram account verified'}
                  </p>
                </div>
              </div>

              <div className={GROUPED_CARD}>
                <div className={GROUPED_ROW}>
                  <label htmlFor="tg-full-name" className="sr-only">
                    {t('example_name_placeholder', 'Full name')}
                  </label>
                  <AppIcon icon={UserIcon} size="sm" className="text-[#636366] dark:text-[#98989D] shrink-0" />
                  <input
                    id="tg-full-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={t('example_name_placeholder', 'Full name')}
                    className={GROUPED_INPUT}
                  />
                </div>

                <div className={GROUPED_ROW}>
                  <label htmlFor="tg-username" className="sr-only">
                    {t('username_placeholder', 'username')}
                  </label>
                  <span className="text-[16px] text-[#636366] dark:text-[#98989D] select-none w-4 text-center shrink-0">
                    @
                  </span>
                  <input
                    id="tg-username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={username}
                    onChange={(e) =>
                      setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))
                    }
                    placeholder={t('username_placeholder', 'username')}
                    className={GROUPED_INPUT}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5 px-1 text-[13px]">
                  <span className="font-medium text-[#636366] dark:text-[#98989D]">
                    {t('date_of_birth_18', 'Date of birth (18+)')}
                  </span>
                  <span
                    className={`font-medium tabular-nums ${
                      ageValid ? 'text-[#0A84FF]' : 'text-[#D70015] dark:text-[#FF453A]'
                    }`}
                  >
                    {`Age ${calculatedAge}`}
                  </span>
                </div>
                <div className="rounded-[14px] bg-[#FFFFFF] dark:bg-[#1C1C1E] border border-[#E5E5EA] dark:border-[#38383A] grid grid-cols-3 divide-x rtl:divide-x-reverse divide-[#E5E5EA] dark:divide-[#38383A] overflow-hidden">
                  <select
                    aria-label={t('birth_month', 'Birth month')}
                    value={birthMonth}
                    onChange={(e) => setBirthMonth(e.target.value)}
                    className={GROUPED_SELECT}
                  >
                    {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map(
                      (m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      )
                    )}
                  </select>
                  <select
                    aria-label={t('birth_day', 'Birth day')}
                    value={birthDay}
                    onChange={(e) => setBirthDay(e.target.value)}
                    className={GROUPED_SELECT}
                  >
                    {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map(
                      (d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      )
                    )}
                  </select>
                  <select
                    aria-label={t('birth_year', 'Birth year')}
                    value={birthYear}
                    onChange={(e) => setBirthYear(e.target.value)}
                    className={GROUPED_SELECT}
                  >
                    {Array.from({ length: 70 }, (_, i) => String(2008 - i)).map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-1 space-y-2.5">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={!ageValid}
                  loading={isSubmitting}
                  className={PRIMARY_AUTH_BTN}
                >
                  {'Continue with Telegram'}
                </Button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setActiveTelegramProfile(null);
                    setErrorMsg(null);
                    onClearTelegramOnboarding?.();
                  }}
                  className="w-full min-h-[44px] text-[15px] font-medium text-[#0A84FF] hover:opacity-75 transition-opacity cursor-pointer bg-transparent border-0"
                >
                  {'Use email instead'}
                </button>
              </div>
            </motion.form>
          )}

          {/* ==================== FORGOT PASSWORD SUB-VIEW ==================== */}
          {activeViewKey === 'reset' && (
            <motion.form
              key="reset"
              {...VIEW_MOTION}
              onSubmit={handleConfirmPasswordReset}
              className="space-y-4"
            >
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotPassword(false);
                    setResetStatus(null);
                  }}
                  className="min-h-[44px] -ms-1.5 px-1 inline-flex items-center gap-1 text-[15px] font-medium text-[#0A84FF] hover:opacity-75 transition-opacity cursor-pointer bg-transparent border-0"
                >
                  <AppIcon icon={ChevronLeft} size="md" active rtlFlip />
                  <span>{t('back', 'Back')}</span>
                </button>
              </div>

              {resetStatus && (
                <div
                  role={resetStatus.kind === 'error' ? 'alert' : 'status'}
                  className={`px-3.5 py-3 rounded-[14px] text-[13.5px] font-medium flex items-start gap-2.5 text-start ${
                    resetStatus.kind === 'success'
                      ? 'bg-[#0A84FF]/10 text-black dark:text-white'
                      : 'bg-[#FF3B30]/10 dark:bg-[#FF453A]/15 text-[#B40011] dark:text-[#FF6961]'
                  }`}
                >
                  <AppIcon
                    icon={resetStatus.kind === 'success' ? CheckCircle2 : AlertCircle}
                    size="sm"
                    className={
                      resetStatus.kind === 'success' ? 'text-[#0A84FF] mt-0.5 shrink-0' : 'mt-0.5 shrink-0'
                    }
                  />
                  <span>{resetStatus.text}</span>
                </div>
              )}

              <div className={GROUPED_CARD}>
                <div className={GROUPED_ROW}>
                  <label htmlFor="auth-reset-email" className="sr-only">
                    {t('email', 'Email')}
                  </label>
                  <AppIcon icon={Mail} size="sm" className="text-[#636366] dark:text-[#98989D] shrink-0" />
                  <input
                    id="auth-reset-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder={t('email_placeholder_example', 'name@example.com')}
                    className={GROUPED_INPUT}
                  />
                </div>
              </div>

              {!resetCodeSent ? (
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={isSendingResetCode}
                  disabled={isSendingResetCode || !EMAIL_REGEX.test(resetEmail.trim().toLowerCase())}
                  onClick={handleSendResetCode}
                  className={PRIMARY_AUTH_BTN}
                >
                  {t('send_reset_code', 'Send Reset Code')}
                </Button>
              ) : (
                <div className="space-y-4">
                  {resetPreviewCode && (
                    <div className="px-3.5 py-2.5 rounded-[14px] bg-[#FFFFFF] dark:bg-[#1C1C1E] border border-[#E5E5EA] dark:border-[#38383A] flex items-center justify-between text-[13px]">
                      <span className="text-[#636366] dark:text-[#98989D]">
                        {t('preview_code_label', 'Preview code')}:{' '}
                        <strong className="text-black dark:text-white tabular-nums">
                          {resetPreviewCode}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setResetCode(resetPreviewCode)}
                        className="min-h-[44px] px-2 -my-2 text-[#0A84FF] font-semibold cursor-pointer bg-transparent border-0"
                      >
                        {t('fill_code', 'Fill')}
                      </button>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5 px-1">
                      <label
                        htmlFor="auth-reset-code"
                        className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]"
                      >
                        {t('verification_code_label', 'Verification code')}
                      </label>
                      <button
                        type="button"
                        disabled={isSendingResetCode}
                        onClick={handleSendResetCode}
                        className="text-[13px] font-medium text-[#0A84FF] hover:opacity-75 disabled:opacity-45 cursor-pointer bg-transparent border-0"
                      >
                        {t('resend_code', 'Resend code')}
                      </button>
                    </div>
                    <input
                      id="auth-reset-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full min-h-[52px] rounded-[14px] bg-[#FFFFFF] dark:bg-[#1C1C1E] border border-[#E5E5EA] dark:border-[#38383A] text-center text-[22px] font-bold tracking-[0.34em] text-black dark:text-white placeholder-[#636366]/60 dark:placeholder-[#98989D]/60 outline-none focus:ring-2 focus:ring-[#0A84FF]/35 tabular-nums"
                    />
                  </div>

                  <div className={GROUPED_CARD}>
                    <div className={`${GROUPED_ROW} pe-1`}>
                      <label htmlFor="auth-reset-new-password" className="sr-only">
                        {t('new_password', 'New Password')}
                      </label>
                      <AppIcon icon={Lock} size="sm" className="text-[#636366] dark:text-[#98989D] shrink-0" />
                      <input
                        id="auth-reset-new-password"
                        type={showResetPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={resetNewPassword}
                        onChange={(e) => setResetNewPassword(e.target.value)}
                        placeholder={t('at_least_8_chars', 'At least 8 characters')}
                        className={GROUPED_INPUT}
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetPassword((v) => !v)}
                        aria-label={t('password_label', 'Password')}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer bg-transparent border-0"
                      >
                        <AppIcon icon={showResetPassword ? EyeOff : Eye} size="sm" />
                      </button>
                    </div>

                    <div className={GROUPED_ROW}>
                      <label htmlFor="auth-reset-confirm-password" className="sr-only">
                        {t('confirm_new_password', 'Confirm New Password')}
                      </label>
                      <AppIcon icon={Lock} size="sm" className="text-[#636366] dark:text-[#98989D] shrink-0" />
                      <input
                        id="auth-reset-confirm-password"
                        type={showResetPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={resetConfirmPassword}
                        onChange={(e) => setResetConfirmPassword(e.target.value)}
                        placeholder={t('confirm_new_password', 'Confirm New Password')}
                        className={GROUPED_INPUT}
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={isResettingPassword}
                    disabled={
                      isResettingPassword ||
                      resetCode.trim().length !== 6 ||
                      resetNewPassword.length < 8
                    }
                    className={PRIMARY_AUTH_BTN}
                  >
                    {t('reset_password_confirm', 'Reset Password')}
                  </Button>
                </div>
              )}
            </motion.form>
          )}

          {/* ==================== SIGN IN ==================== */}
          {activeViewKey === 'login' && (
            <motion.form key="login" {...VIEW_MOTION} onSubmit={handleLogin} className="space-y-4">
              <div>
                <div className={GROUPED_CARD}>
                  <div className={GROUPED_ROW}>
                    <label htmlFor="auth-login-identifier" className="sr-only">
                      {t('username_or_email', 'Username or email')}
                    </label>
                    <AppIcon icon={UserIcon} size="sm" className="text-[#636366] dark:text-[#98989D] shrink-0" />
                    <input
                      id="auth-login-identifier"
                      type="text"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={loginIdentifier}
                      onChange={(e) => setLoginIdentifier(e.target.value)}
                      placeholder={t('username_or_email', 'Username or email')}
                      className={GROUPED_INPUT}
                    />
                  </div>

                  <div className={`${GROUPED_ROW} pe-1`}>
                    <label htmlFor="auth-login-password" className="sr-only">
                      {t('password_label', 'Password')}
                    </label>
                    <AppIcon icon={Lock} size="sm" className="text-[#636366] dark:text-[#98989D] shrink-0" />
                    <input
                      id="auth-login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder={t('password_label', 'Password')}
                      className={GROUPED_INPUT}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={t('password_label', 'Password')}
                      aria-pressed={showPassword}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer bg-transparent border-0"
                    >
                      <AppIcon icon={showPassword ? EyeOff : Eye} size="sm" />
                    </button>
                  </div>
                </div>

                <div className="flex justify-end mt-1 px-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setResetStatus(null);
                      if (EMAIL_REGEX.test(loginIdentifier.trim().toLowerCase())) {
                        setResetEmail(loginIdentifier.trim().toLowerCase());
                      }
                      setShowForgotPassword(true);
                    }}
                    className="min-h-[44px] px-1 text-[14px] font-medium text-[#0A84FF] hover:opacity-75 transition-opacity cursor-pointer bg-transparent border-0"
                  >
                    {'Forgot password?'}
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <Button
                  id="auth-login-submit-btn"
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={isSubmitting}
                  disabled={isSubmitting || !loginIdentifier.trim() || !loginPassword}
                  className={PRIMARY_AUTH_BTN}
                >
                  {t('sign_in', 'Sign In')}
                </Button>

                {telegramInitData && (
                  <>
                    <div className="flex items-center gap-3 py-1" aria-hidden="true">
                      <div className="flex-1 h-px bg-[#E5E5EA] dark:bg-[#38383A]" />
                      <span className="text-[12px] font-medium text-[#636366] dark:text-[#98989D]">
                        {'or'}
                      </span>
                      <div className="flex-1 h-px bg-[#E5E5EA] dark:bg-[#38383A]" />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="lg"
                      fullWidth
                      disabled={isSubmitting}
                      leftIcon={<AppIcon icon={Send} size="sm" />}
                      onClick={handleTelegramContinue}
                      className={SECONDARY_AUTH_BTN}
                    >
                      {'Continue with Telegram'}
                    </Button>
                  </>
                )}
              </div>
            </motion.form>
          )}

          {/* ==================== CREATE ACCOUNT — PHASE 1: DETAILS ==================== */}
          {activeViewKey === 'signup-details' && (
            <motion.form
              key="signup-details"
              {...VIEW_MOTION}
              onSubmit={handleSignupDetailsSubmit}
              className="space-y-4"
            >
              <div>
                <div className={GROUPED_CARD}>
                  <div className={GROUPED_ROW}>
                    <label htmlFor="auth-signup-name" className="sr-only">
                      {t('example_name_placeholder', 'Full name')}
                    </label>
                    <AppIcon icon={UserIcon} size="sm" className="text-[#636366] dark:text-[#98989D] shrink-0" />
                    <input
                      id="auth-signup-name"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => {
                        const v = e.target.value;
                        setFullName(v);
                        if (!username) {
                          setUsername(
                            v
                              .toLowerCase()
                              .replace(/[^a-z0-9_.\s]/g, '')
                              .trim()
                              .replace(/\s+/g, '_')
                          );
                        }
                      }}
                      placeholder={t('example_name_placeholder', 'Full name')}
                      className={GROUPED_INPUT}
                    />
                  </div>

                  <div className={GROUPED_ROW}>
                    <label htmlFor="auth-signup-username" className="sr-only">
                      {t('username_placeholder', 'username')}
                    </label>
                    <span className="text-[16px] text-[#636366] dark:text-[#98989D] select-none w-4 text-center shrink-0">
                      @
                    </span>
                    <input
                      id="auth-signup-username"
                      type="text"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={username}
                      onChange={(e) =>
                        setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))
                      }
                      placeholder={t('username_placeholder', 'username')}
                      className={GROUPED_INPUT}
                    />
                  </div>

                  <div className={GROUPED_ROW}>
                    <label htmlFor="auth-signup-email" className="sr-only">
                      {t('email_placeholder_example', 'name@example.com')}
                    </label>
                    <AppIcon icon={Mail} size="sm" className="text-[#636366] dark:text-[#98989D] shrink-0" />
                    <input
                      id="auth-signup-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      value={email}
                      onChange={(e) => {
                        const nextEmail = e.target.value;
                        setEmail(nextEmail);
                        const norm = nextEmail.trim().toLowerCase();
                        if (norm !== verifiedEmailAddress) {
                          setEmailVerificationToken(null);
                          setVerifiedEmailAddress(null);
                        }
                        if (isCodeSent && norm !== lastSentEmail) {
                          setIsCodeSent(false);
                          setVerificationCode('');
                          setDevPreviewCode(null);
                          setCodeSentViaRelay(false);
                        }
                      }}
                      placeholder={t('email_placeholder_example', 'name@example.com')}
                      className={GROUPED_INPUT}
                    />
                    {isEmailAlreadyVerified && (
                      <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0A84FF] shrink-0">
                        <AppIcon icon={CheckCircle2} size={13} />
                        <span>{t('verified', 'Verified')}</span>
                      </span>
                    )}
                  </div>

                  <div className={`${GROUPED_ROW} pe-1`}>
                    <label htmlFor="auth-signup-password" className="sr-only">
                      {t('password_label', 'Password')}
                    </label>
                    <AppIcon icon={Lock} size="sm" className="text-[#636366] dark:text-[#98989D] shrink-0" />
                    <input
                      id="auth-signup-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t('at_least_8_chars', 'At least 8 characters')}
                      className={GROUPED_INPUT}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={t('password_label', 'Password')}
                      aria-pressed={showPassword}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer bg-transparent border-0"
                    >
                      <AppIcon icon={showPassword ? EyeOff : Eye} size="sm" />
                    </button>
                  </div>
                </div>

                <div className="mt-2 px-1 space-y-1.5">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        meetsMinLength ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D]'
                      }`}
                    >
                      <AppIcon
                        icon={Check}
                        size={13}
                        weight="emphasis"
                        className={meetsMinLength ? 'opacity-100' : 'opacity-40'}
                      />
                      <span>{t('at_least_8_chars', 'At least 8 characters')}</span>
                    </span>
                    {pwStrength.label && (
                      <span className="text-[#636366] dark:text-[#98989D] font-medium">
                        {pwStrength.label}
                      </span>
                    )}
                  </div>
                  {password.length > 0 && (
                    <div className="grid grid-cols-3 gap-1" aria-hidden="true">
                      {[1, 2, 3].map((lvl) => (
                        <div
                          key={lvl}
                          className={`h-1 rounded-full transition-colors ${
                            pwStrength.score >= lvl
                              ? 'bg-[#0A84FF]'
                              : 'bg-black/[0.08] dark:bg-white/[0.12]'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5 px-1 text-[13px]">
                  <span className="font-medium text-[#636366] dark:text-[#98989D]">
                    {t('date_of_birth_18', 'Date of birth (18+)')}
                  </span>
                  <span
                    className={`font-medium tabular-nums ${
                      ageValid ? 'text-[#0A84FF]' : 'text-[#D70015] dark:text-[#FF453A]'
                    }`}
                  >
                    {`Age ${calculatedAge}`}
                  </span>
                </div>
                <div className="rounded-[14px] bg-[#FFFFFF] dark:bg-[#1C1C1E] border border-[#E5E5EA] dark:border-[#38383A] grid grid-cols-3 divide-x rtl:divide-x-reverse divide-[#E5E5EA] dark:divide-[#38383A] overflow-hidden">
                  <select
                    aria-label={t('birth_month', 'Birth month')}
                    value={birthMonth}
                    onChange={(e) => setBirthMonth(e.target.value)}
                    className={GROUPED_SELECT}
                  >
                    {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map(
                      (m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      )
                    )}
                  </select>
                  <select
                    aria-label={t('birth_day', 'Birth day')}
                    value={birthDay}
                    onChange={(e) => setBirthDay(e.target.value)}
                    className={GROUPED_SELECT}
                  >
                    {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map(
                      (d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      )
                    )}
                  </select>
                  <select
                    aria-label={t('birth_year', 'Birth year')}
                    value={birthYear}
                    onChange={(e) => setBirthYear(e.target.value)}
                    className={GROUPED_SELECT}
                  >
                    {Array.from({ length: 70 }, (_, i) => String(2008 - i)).map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-1 space-y-3">
                <Button
                  id="auth-signup-continue-btn"
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={isSendingCode || isSubmitting}
                  disabled={
                    isSendingCode ||
                    isSubmitting ||
                    !fullName.trim() ||
                    !isEmailValid ||
                    !meetsMinLength ||
                    !ageValid
                  }
                  className={PRIMARY_AUTH_BTN}
                >
                  {isEmailAlreadyVerified
                    ? 'Create Account'
                    : isCodeSent && lastSentEmail === normalizedSignupEmail && resendTimer > 0
                    ? 'Enter Verification Code'
                    : t('send_code', 'Send Code')}
                </Button>

                {telegramInitData && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    fullWidth
                    disabled={isSubmitting || isSendingCode}
                    leftIcon={<AppIcon icon={Send} size="sm" />}
                    onClick={handleTelegramContinue}
                    className={SECONDARY_AUTH_BTN}
                  >
                    {'Continue with Telegram'}
                  </Button>
                )}

                <p className="text-[12px] leading-snug text-[#636366] dark:text-[#98989D] text-center px-1">
                  {t('sms_unavailable_notice', 'SMS verification is not connected yet.')}
                </p>
              </div>
            </motion.form>
          )}

          {/* ==================== CREATE ACCOUNT — PHASE 2: VERIFY EMAIL ==================== */}
          {activeViewKey === 'signup-verify' && (
            <motion.form
              key="signup-verify"
              {...VIEW_MOTION}
              onSubmit={handleVerifyAndRegister}
              className="space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setSignupStage('details');
                  }}
                  className="min-h-[44px] -ms-1.5 px-1 inline-flex items-center gap-1 text-[15px] font-medium text-[#0A84FF] hover:opacity-75 transition-opacity cursor-pointer bg-transparent border-0"
                >
                  <AppIcon icon={ChevronLeft} size="md" active rtlFlip />
                  <span>{t('back', 'Back')}</span>
                </button>

                <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#0A84FF]">
                  <AppIcon icon={CheckCircle2} size={14} />
                  <span>{codeSentViaRelay ? 'Code sent' : 'Preview code'}</span>
                </span>
              </div>

              {!codeSentViaRelay && devPreviewCode && (
                <div className="px-3.5 py-2.5 rounded-[14px] bg-[#FFFFFF] dark:bg-[#1C1C1E] border border-[#E5E5EA] dark:border-[#38383A] flex items-center justify-between text-[13px]">
                  <span className="text-[#636366] dark:text-[#98989D]">
                    {t('preview_code_label', 'Preview code')}:{' '}
                    <strong className="text-black dark:text-white tabular-nums">
                      {devPreviewCode}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setVerificationCode(devPreviewCode)}
                    className="min-h-[44px] px-2 -my-2 text-[#0A84FF] font-semibold cursor-pointer bg-transparent border-0"
                  >
                    {t('fill_code', 'Fill')}
                  </button>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5 px-1">
                  <label
                    htmlFor="auth-verification-code"
                    className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]"
                  >
                    {t('verification_code_label', 'Verification code')}
                  </label>
                  <button
                    type="button"
                    disabled={isSendingCode || resendTimer > 0}
                    onClick={handleResendSignupCode}
                    className="text-[13px] font-medium text-[#0A84FF] hover:opacity-75 disabled:text-[#636366] dark:disabled:text-[#98989D] disabled:cursor-not-allowed cursor-pointer bg-transparent border-0 tabular-nums"
                  >
                    {resendTimer > 0
                      ? `Resend in ${resendTimer}s`
                      : t('resend_code', 'Resend code')}
                  </button>
                </div>
                <input
                  id="auth-verification-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={6}
                  value={verificationCode}
                  onChange={(e) =>
                    setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="000000"
                  className="w-full min-h-[54px] rounded-[14px] bg-[#FFFFFF] dark:bg-[#1C1C1E] border border-[#E5E5EA] dark:border-[#38383A] text-center text-[24px] font-bold tracking-[0.36em] text-black dark:text-white placeholder-[#636366]/55 dark:placeholder-[#98989D]/55 outline-none focus:ring-2 focus:ring-[#0A84FF]/35 tabular-nums"
                />
              </div>

              <div>
                <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] mb-2 px-1 text-start">
                  {t('choose_avatar', 'Choose avatar')}
                </p>
                <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar py-1 px-0.5">
                  {AVATAR_PRESETS.map((av, idx) => (
                    <button
                      key={idx}
                      type="button"
                      aria-label={t('choose_avatar', 'Choose avatar')}
                      aria-pressed={selectedAvatar === av}
                      onClick={() => setSelectedAvatar(av)}
                      className={`rounded-full p-0.5 cursor-pointer transition-transform shrink-0 bg-transparent border-0 ${
                        selectedAvatar === av ? 'ring-2 ring-[#0A84FF] scale-105' : 'opacity-70'
                      }`}
                    >
                      <Avatar src={av} name={`Avatar ${idx + 1}`} size="md" />
                    </button>
                  ))}
                </div>
              </div>

              <Button
                id="auth-verify-submit-btn"
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={isVerifyingCode || isSubmitting}
                disabled={
                  isVerifyingCode ||
                  isSubmitting ||
                  (!isEmailAlreadyVerified && verificationCode.trim().length !== 6)
                }
                className={PRIMARY_AUTH_BTN}
              >
                {isEmailAlreadyVerified ? 'Create Account' : 'Verify & Create Account'}
              </Button>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    </FullScreenScreen>
  );
};
