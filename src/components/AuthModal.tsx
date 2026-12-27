import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Lock,
  Mail,
  Phone,
  Smartphone,
  User as UserIcon,
} from 'lucide-react';
import { User, Gender } from '../types';
import { ENMMOE_AVATARS } from '../data/enmmoeAvatars';
import { Avatar, BottomSheet, Button, TextField, useToast } from './ui';
import { EnmmoeLogo } from './EnmmoeLogo';
import { useLanguage } from '../utils/i18n';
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

const COUNTRY_CODES = [
  { code: '+1', name: 'US / CA' },
  { code: '+44', name: 'UK' },
  { code: '+49', name: 'DE' },
  { code: '+33', name: 'FR' },
  { code: '+81', name: 'JP' },
  { code: '+82', name: 'KR' },
  { code: '+91', name: 'IN' },
  { code: '+251', name: 'ET' },
];

const AVATAR_PRESETS = ENMMOE_AVATARS.map((a) => a.src);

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

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'signup',
  initialIdentifier = '',
  sessionExpiredMessage,
  dismissible = true,
  telegramOnboarding = null,
  onClearTelegramOnboarding,
}) => {
  const { showToast } = useToast();
  const { t } = useLanguage();
  const [authMode, setAuthMode] = useState<'signup' | 'login'>(initialMode);
  const [signupMethod, setSignupMethod] = useState<'email' | 'phone'>('email');
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [email, setEmail] = useState('');
  const [selectedCountryCode, setSelectedCountryCode] = useState('+1');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [isCodeSent, setIsCodeSent] = useState(false);
  const [lastSentEmail, setLastSentEmail] = useState<string | null>(null);
  const [codeSentViaRelay, setCodeSentViaRelay] = useState(false);
  const [devPreviewCode, setDevPreviewCode] = useState<string | null>(null);
  const [emailVerificationToken, setEmailVerificationToken] = useState<string | null>(null);
  const [verifiedEmailAddress, setVerifiedEmailAddress] = useState<string | null>(null);
  const [resendTimer, setResendTimer] = useState(0);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [birthYear, setBirthYear] = useState('2000');
  const [birthMonth, setBirthMonth] = useState('06');
  const [birthDay, setBirthDay] = useState('15');
  const [calculatedAge, setCalculatedAge] = useState(24);
  const [ageValid, setAgeValid] = useState(true);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [bio] = useState('Creator & story reader.');
  const [gender, setGender] = useState<Gender>('Girl');
  const [selectedAvatar, setSelectedAvatar] = useState(AVATAR_PRESETS[0] || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [resetCodeSent, setResetCodeSent] = useState(false);
  const [resetPreviewCode, setResetPreviewCode] = useState<string | null>(null);
  const [resetStatus, setResetStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [isSendingResetCode, setIsSendingResetCode] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [activeTelegramProfile, setActiveTelegramProfile] =
    useState<TelegramOnboardingProfile | null>(telegramOnboarding);

  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setShowForgotPassword(false);
      setResetStatus(null);
      setResetCodeSent(false);
      setResetCode('');
      setResetPreviewCode(null);
      setAuthMode(initialMode);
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
    const interval = setInterval(() => setResendTimer((prev) => prev - 1), 1000);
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

  const handleSendCode = async () => {
    if (isSendingCode) return;
    setErrorMsg(null);
    if (signupMethod === 'email') {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        setErrorMsg('Please enter a valid email address.');
        return;
      }
      if (resendTimer > 0 && lastSentEmail === normalizedEmail) {
        return;
      }
      setIsSendingCode(true);
      try {
        const res = await apiFetch('/api/email/send-verification', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail, userName: fullName || undefined }),
          suppressSessionExpired: true,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success) {
          setErrorMsg(data?.error || `Could not send verification code (${res.status}).`);
          return;
        }
        const deliveredViaRelay = data.smtpSent === true;
        const previewCode = typeof data.previewCode === 'string' ? data.previewCode : null;
        if (!deliveredViaRelay && !previewCode) {
          setIsCodeSent(false);
          setCodeSentViaRelay(false);
          setErrorMsg('Email delivery failed. Please try again later.');
          return;
        }
        setLastSentEmail(normalizedEmail);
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
      } catch {
        setErrorMsg('Network error sending verification code. Please try again.');
      } finally {
        setIsSendingCode(false);
      }
      return;
    }
    if (!phoneNumber || phoneNumber.length < 6) {
      setErrorMsg('Please enter a valid phone number.');
      return;
    }
    setErrorMsg('SMS verification requires an external SMS provider. Please sign up with email.');
  };

  const handleStep1Next = async () => {
    if (isSendingCode || isVerifyingCode) return;
    setErrorMsg(null);
    if (signupMethod !== 'email') {
      setErrorMsg('SMS verification requires an external SMS provider. Please sign up with email.');
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    // If already server-verified for this exact email, allow advancing without re-consuming the code.
    if (emailVerificationToken && verifiedEmailAddress === normalizedEmail) {
      setStep(2);
      return;
    }
    if (!isCodeSent) {
      await handleSendCode();
      return;
    }
    if (verificationCode.trim().length < 6) {
      setErrorMsg('Please enter the 6-digit verification code.');
      return;
    }
    setIsVerifyingCode(true);
    try {
      const res = await apiFetch('/api/email/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normalizedEmail,
          code: verificationCode.trim(),
        }),
        suppressSessionExpired: true,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || 'Invalid or expired verification code.');
        return;
      }
      if (!data?.isVerified || typeof data?.emailVerificationToken !== 'string' || !data.emailVerificationToken) {
        setErrorMsg('Could not confirm email verification with the server. Please request a new code.');
        return;
      }
      setEmailVerificationToken(data.emailVerificationToken);
      setVerifiedEmailAddress(normalizedEmail);
      setStep(2);
    } catch {
      setErrorMsg('Network error verifying code. Please check your connection and try again.');
    } finally {
      setIsVerifyingCode(false);
    }
  };

  const handleStep2Next = () => {
    setErrorMsg(null);
    if (!password || password.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    if (!ageValid) {
      setErrorMsg('You must be at least 18 years old.');
      return;
    }
    setStep(3);
  };

  const handleFinalSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);
    if (!fullName.trim()) {
      setErrorMsg('Please enter your display name.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (
      signupMethod !== 'email' ||
      !emailVerificationToken ||
      !verifiedEmailAddress ||
      verifiedEmailAddress !== cleanEmail
    ) {
      setErrorMsg('Please verify your email address before creating an account.');
      setStep(1);
      return;
    }
    const cleanUsername =
      username.trim().toLowerCase().replace(/[^a-z0-9_.]/g, '') ||
      fullName.trim().toLowerCase().replace(/[^a-z0-9_.]+/g, '_').replace(/^_+|_+$/g, '');
    if (cleanUsername.length < 2 || cleanUsername.length > 32) {
      setErrorMsg('Username must be between 2 and 32 characters.');
      return;
    }

    if (!ageValid) {
      setErrorMsg('You must be at least 18 years old.');
      setStep(2);
      return;
    }

    const formattedBirthDate = `${birthYear}-${birthMonth}-${birthDay}`;
    setIsSubmitting(true);
    try {
      const authRes = await authApi.register({
        name: fullName.trim(),
        username: cleanUsername,
        email: cleanEmail,
        emailVerificationToken,
        password,
        birthDate: formattedBirthDate,
        avatar: selectedAvatar,
        bio,
      });

      const newUser: User = {
        id: authRes.user.id,
        name: authRes.user.name,
        surname: '',
        username: authRes.user.username,
        email: authRes.user.email || cleanEmail,
        isEmailVerified: Boolean(authRes.user.isEmailVerified),
        age: calculatedAge,
        gender,
        avatar: authRes.user.avatar ?? selectedAvatar,
        bio: authRes.user.bio ?? bio,
        location: '',
        joinDate: 'Just now',
        isVerified: Boolean(authRes.user.isVerified),
        isPremium: Boolean(authRes.user.isPremium),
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
        hearts: 250,
        moneyPoints: 500,
        walletBalance: 0,
        level: 1,
        xp: 0,
        maxXp: 500,
        kissPoints: 0,
        emotionPoints: 0,
        admire: 0,
        league: 'Bronze',
        rank: 450,
        referralCode: `ENM${Math.floor(100000 + Math.random() * 900000)}`,
        referralCount: 0,
        lastClaimTimestamp: Date.now(),
        isChannelJoined: true,
        inventory: [],
        relationships: [],
        guests: [],
        theme: 'light',
      };

      setEmailVerificationToken(null);
      setVerifiedEmailAddress(null);
      showToast(`Welcome, ${newUser.name}`, { type: 'success' });
      onSuccess(newUser);
      onClose();
    } catch (err: any) {
      if (err?.status === 403) {
        setEmailVerificationToken(null);
        setVerifiedEmailAddress(null);
        setIsCodeSent(false);
        setVerificationCode('');
        setStep(1);
      }
      setErrorMsg(
        err?.message || 'Could not create account. Please check your connection and try again.'
      );
    } finally {
      setIsSubmitting(false);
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

      const loggedUser: User = {
        id: authRes.user.id,
        name: authRes.user.name,
        username: authRes.user.username,
        email: authRes.user.email,
        isEmailVerified: Boolean(authRes.user.isEmailVerified),
        avatar: authRes.user.avatar || '',
        gender: 'Girl',
        age: 22,
        bio: authRes.user.bio || '',
        location: '',
        joinDate: 'Member',
        isVerified: Boolean(authRes.user.isVerified),
        isPremium: Boolean(authRes.user.isPremium),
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
        hearts: 0,
        moneyPoints: 0,
        walletBalance: 0,
        level: 1,
        xp: 0,
        maxXp: 500,
        kissPoints: 0,
        emotionPoints: 0,
        admire: 0,
        league: 'Bronze',
        rank: 1,
        referralCode: '',
        referralCount: 0,
        lastClaimTimestamp: Date.now(),
        isChannelJoined: true,
        inventory: [],
        relationships: [],
        guests: [],
        theme: 'light',
      };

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
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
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
        text: t('reset_code_sent', 'If an account matches that email, a 6-digit reset code was sent.'),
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

  const handleConfirmPasswordReset = async () => {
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
      showToast(t('password_reset_success', 'Password reset. Please sign in.'), { type: 'success' });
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

  const telegramInitData = getTelegramInitData();

  const buildAuthenticatedUser = (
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
    ageValue: number
  ): User => ({
    id: srvUser.id,
    name: srvUser.name,
    surname: '',
    username: srvUser.username,
    email: srvUser.email,
    isEmailVerified: Boolean(srvUser.isEmailVerified),
    avatar: srvUser.avatar || '',
    gender,
    age: ageValue,
    bio: srvUser.bio || '',
    location: '',
    joinDate: 'Member',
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
    hearts: 0,
    moneyPoints: 0,
    walletBalance: 0,
    level: 1,
    xp: 0,
    maxXp: 500,
    kissPoints: 0,
    emotionPoints: 0,
    admire: 0,
    league: 'Bronze',
    rank: 1,
    referralCode: '',
    referralCount: 0,
    lastClaimTimestamp: Date.now(),
    isChannelJoined: true,
    inventory: [],
    relationships: [],
    guests: [],
    theme: 'light',
  });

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
          onSuccess(buildAuthenticatedUser(res.user, 22));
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
        onSuccess(buildAuthenticatedUser(res.user, calculatedAge));
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not complete Telegram registration.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const pwStrength = getPasswordStrength(password);
  const meetsMinLength = password.length >= 8;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      dismissible={dismissible}
      showCloseButton={dismissible}
      title={
        activeTelegramProfile
          ? 'Finish Telegram Setup'
          : authMode === 'signup'
          ? 'Create Account'
          : 'Sign In'
      }
    >
      <div className="px-4 py-3 pb-6 space-y-4">
        {/* Welcome Header */}
        <div className="text-center pt-1 pb-1 flex flex-col items-center">
          <EnmmoeLogo height={32} ariaLabel="enmmoe" />
          <p className="text-[14px] text-[#636366] dark:text-[#98989D] mt-2">
            {activeTelegramProfile
              ? 'Verify your age and profile details to continue with Telegram.'
              : authMode === 'signup'
              ? 'Read stories, follow creators, and stay connected.'
              : 'Welcome back. Sign in to continue reading.'}
          </p>
        </div>

        {/* Session Expired Notice */}
        {sessionExpiredMessage && (
          <div
            role="status"
            className="p-3 rounded-2xl bg-[#0A84FF]/10 border border-[#0A84FF]/25 text-black dark:text-white text-[13px] font-medium flex items-start gap-2"
          >
            <Info className="w-4 h-4 text-[#0A84FF] shrink-0" />
            <span>{sessionExpiredMessage}</span>
          </div>
        )}

        {/* Segmented Mode Switcher (hidden while completing Telegram registration) */}
        {!activeTelegramProfile && (
          <div className="grid grid-cols-2 p-1 rounded-[12px] bg-[#F2F2F7] dark:bg-[#2C2C2E]">
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setShowForgotPassword(false);
                setErrorMsg(null);
              }}
              className={`min-h-[40px] py-2 rounded-[9px] text-[14px] font-medium cursor-pointer transition-all ${
                authMode === 'signup'
                  ? 'bg-white dark:bg-[#1C1C1E] text-black dark:text-white shadow-xs font-semibold'
                  : 'text-[#636366] dark:text-[#98989D]'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setShowForgotPassword(false);
                setErrorMsg(null);
              }}
              className={`min-h-[40px] py-2 rounded-[9px] text-[14px] font-medium cursor-pointer transition-all ${
                authMode === 'login'
                  ? 'bg-white dark:bg-[#1C1C1E] text-black dark:text-white shadow-xs font-semibold'
                  : 'text-[#636366] dark:text-[#98989D]'
              }`}
            >
              Sign In
            </button>
          </div>
        )}

        {!activeTelegramProfile && telegramInitData && (
          <Button
            type="button"
            variant="secondary"
            size="md"
            fullWidth
            loading={isSubmitting}
            onClick={handleTelegramContinue}
          >
            Continue with Telegram
          </Button>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/20 dark:border-white/20 text-black dark:text-white text-[13px] font-medium flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-[#FF3B30] shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {activeTelegramProfile ? (
          <form onSubmit={handleCompleteTelegramSignup} className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E]">
              <Avatar
                src={activeTelegramProfile.avatar || ''}
                name={activeTelegramProfile.suggestedName}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-black dark:text-white truncate">
                  {activeTelegramProfile.suggestedName}
                </p>
                <p className="text-[12px] text-[#0A84FF] font-medium">
                  Telegram account verified
                </p>
              </div>
            </div>

            <TextField
              label="Display name"
              value={fullName}
              autoComplete="name"
              onChange={(e) => setFullName(e.target.value)}
              placeholder={t('example_name_placeholder', 'Full name')}
            />

            <TextField
              label="Username"
              value={username}
              autoComplete="username"
              onChange={(e) =>
                setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))
              }
              placeholder={t('username_placeholder', 'username')}
            />

            <div>
              <div className="flex items-center justify-between mb-1.5 text-[13px]">
                <span className="font-medium text-[#636366] dark:text-[#98989D]">
                  {t('date_of_birth_18', 'Date of birth (18+)')}
                </span>
                <span
                  className={
                    ageValid
                      ? 'text-[#0A84FF] font-medium tabular-nums'
                      : 'text-black dark:text-white font-semibold tabular-nums'
                  }
                >
                  Age: {calculatedAge}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  aria-label={t('birth_month', 'Birth month')}
                  value={birthMonth}
                  onChange={(e) => setBirthMonth(e.target.value)}
                  className="min-h-[44px] rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[14px] text-black dark:text-white outline-none"
                >
                  {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map(
                    (m) => (
                      <option key={m} value={m}>
                        Month {m}
                      </option>
                    )
                  )}
                </select>
                <select
                  aria-label={t('birth_day', 'Birth day')}
                  value={birthDay}
                  onChange={(e) => setBirthDay(e.target.value)}
                  className="min-h-[44px] rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[14px] text-black dark:text-white outline-none"
                >
                  {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map(
                    (d) => (
                      <option key={d} value={d}>
                        Day {d}
                      </option>
                    )
                  )}
                </select>
                <select
                  aria-label={t('birth_year', 'Birth year')}
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  className="min-h-[44px] rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[14px] text-black dark:text-white outline-none"
                >
                  {Array.from({ length: 70 }, (_, i) => String(2008 - i)).map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={isSubmitting}
                onClick={() => {
                  setActiveTelegramProfile(null);
                  setErrorMsg(null);
                  onClearTelegramOnboarding?.();
                }}
              >
                Use Email
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={!ageValid}
                loading={isSubmitting}
                className="flex-1"
              >
                Continue with Telegram
              </Button>
            </div>
          </form>
        ) : authMode === 'signup' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#0A84FF]">
                Step {step} of 3
              </span>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {[1, 2, 3].map((s) => (
                  <div
                    key={s}
                    className={`w-6 h-1.5 rounded-full transition-colors ${
                      step >= s ? 'bg-[#0A84FF]' : 'bg-black/[0.08] dark:bg-white/[0.12]'
                    }`}
                  />
                ))}
              </div>
            </div>

            {step === 1 && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSignupMethod('email');
                      setIsCodeSent(false);
                      setErrorMsg(null);
                    }}
                    className={`min-h-[44px] rounded-2xl border flex items-center justify-center gap-2 text-[14px] font-medium cursor-pointer transition-colors ${
                      signupMethod === 'email'
                        ? 'border-[#0A84FF] bg-[#0A84FF]/10 text-[#0A84FF]'
                        : 'border-black/[0.06] dark:border-white/[0.08] bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#636366] dark:text-[#98989D]'
                    }`}
                  >
                    <Mail className="w-4 h-4 shrink-0" />
                    <span>{t('email', 'Email')}</span>
                  </button>
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    title={t('sms_unavailable_notice', 'SMS verification is not connected yet.')}
                    className="min-h-[44px] rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#636366] dark:text-[#98989D] flex items-center justify-center gap-2 text-[14px] font-medium opacity-55 cursor-not-allowed"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    <span>{t('phone_label', 'Phone')}</span>
                  </button>
                </div>
                <p className="text-[12px] text-[#636366] dark:text-[#98989D] text-start px-1">
                  {t(
                    'sms_unavailable_notice',
                    'SMS phone verification is not connected yet. Please register with Email or Telegram.'
                  )}
                </p>

                {signupMethod === 'email' ? (
                  <div className="space-y-2">
                    <TextField
                      label="Email address"
                      value={email}
                      onChange={(e) => {
                        const nextEmail = e.target.value;
                        setEmail(nextEmail);
                        if (nextEmail.trim().toLowerCase() !== verifiedEmailAddress) {
                          setEmailVerificationToken(null);
                          setVerifiedEmailAddress(null);
                        }
                        if (isCodeSent && nextEmail.trim().toLowerCase() !== lastSentEmail) {
                          setIsCodeSent(false);
                          setVerificationCode('');
                          setDevPreviewCode(null);
                          setCodeSentViaRelay(false);
                        }
                      }}
                      placeholder={t('email_placeholder_example', 'name@example.com')}
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                    />
                    <Button
                      id="auth-send-code-btn"
                      type="button"
                      variant="secondary"
                      size="sm"
                      loading={isSendingCode}
                      disabled={
                        isSendingCode ||
                        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase()) ||
                        (resendTimer > 0 && email.trim().toLowerCase() === lastSentEmail)
                      }
                      onClick={handleSendCode}
                    >
                      {resendTimer > 0 && email.trim().toLowerCase() === lastSentEmail
                        ? `Resend in ${resendTimer}s`
                        : isCodeSent
                        ? 'Resend code'
                        : 'Send code'}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <select
                        aria-label={t('country_code', 'Country code')}
                        value={selectedCountryCode}
                        onChange={(e) => setSelectedCountryCode(e.target.value)}
                        className="min-h-[44px] rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[15px] text-black dark:text-white outline-none"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name} {c.code}
                          </option>
                        ))}
                      </select>
                      <div className="flex-1 flex items-center min-h-[44px] rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3.5 gap-2">
                        <Phone className="w-4 h-4 text-[#636366] dark:text-[#98989D] shrink-0" />
                        <input
                          type="tel"
                          autoComplete="tel-national"
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          placeholder="555 123 4567"
                          className="flex-1 bg-transparent text-[15px] text-black dark:text-white placeholder-[#8E8E93] outline-none"
                        />
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={resendTimer > 0}
                      onClick={handleSendCode}
                    >
                      {resendTimer > 0
                        ? `Resend in ${resendTimer}s`
                        : isCodeSent
                        ? 'Resend code'
                        : 'Send code'}
                    </Button>
                  </div>
                )}

                {isCodeSent && (
                  <div className="p-3.5 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] space-y-2">
                    <div className="flex items-center justify-between text-[13px]">
                      <label htmlFor="auth-verification-code" className="font-medium text-black dark:text-white">
                        Verification code
                      </label>
                      <span className="text-[#0A84FF] font-medium inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#0A84FF] shrink-0" /> {codeSentViaRelay ? 'Sent' : 'Preview'}
                      </span>
                    </div>
                    {!codeSentViaRelay && devPreviewCode && (
                      <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#1C1C1E] flex items-center justify-between text-[12px]">
                        <span className="text-[#636366] dark:text-[#98989D]">
                          Preview code (no email sent): <strong className="text-black dark:text-white tabular-nums">{devPreviewCode}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setVerificationCode(devPreviewCode)}
                          className="text-[#0A84FF] font-semibold cursor-pointer"
                        >
                          Fill
                        </button>
                      </div>
                    )}
                    <input
                      id="auth-verification-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={verificationCode}
                      onChange={(e) =>
                        setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      maxLength={6}
                      placeholder="000000"
                      className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#1C1C1E] text-center text-[18px] font-bold tracking-[0.28em] text-black dark:text-white outline-none tabular-nums"
                    />
                  </div>
                )}

                <Button
                  id="auth-step1-next-btn"
                  type="button"
                  variant="primary"
                  size="md"
                  fullWidth
                  loading={isSendingCode || isVerifyingCode}
                  disabled={
                    isSendingCode ||
                    isVerifyingCode ||
                    (signupMethod === 'email' &&
                      !(emailVerificationToken && verifiedEmailAddress === email.trim().toLowerCase()) &&
                      isCodeSent &&
                      verificationCode.trim().length !== 6)
                  }
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                  onClick={handleStep1Next}
                >
                  {emailVerificationToken && verifiedEmailAddress === email.trim().toLowerCase()
                    ? 'Continue'
                    : isCodeSent
                    ? 'Verify & Continue'
                    : 'Send Code & Continue'}
                </Button>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <label
                    htmlFor="auth-signup-password"
                    className="block text-[13px] font-medium text-[#636366] dark:text-[#98989D]"
                  >
                    Create password
                  </label>
                  <div className="flex items-center min-h-[44px] rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] pl-3.5 pr-1 gap-2 border border-transparent focus-within:border-[#0A84FF] transition-colors">
                    <Lock className="w-4 h-4 text-[#636366] dark:text-[#98989D] shrink-0" />
                    <input
                      id="auth-signup-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t('at_least_8_chars', 'At least 8 characters')}
                      className="flex-1 bg-transparent text-[16px] text-black dark:text-white placeholder-[#8E8E93] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer hover:opacity-80 transition-opacity"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Live Password Requirement & Strength Feedback */}
                  <div className="space-y-1.5 px-1">
                    <div className="flex items-center justify-between text-[13px]">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          meetsMinLength ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D]'
                        }`}
                      >
                        <Check className={`w-3.5 h-3.5 ${meetsMinLength ? 'opacity-100' : 'opacity-35'}`} />
                        <span>{t('at_least_8_chars', 'At least 8 characters')}</span>
                      </span>
                      {pwStrength.label && (
                        <span className="text-[#636366] dark:text-[#98989D] font-medium">{pwStrength.label}</span>
                      )}
                    </div>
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
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5 text-[13px]">
                    <span className="font-medium text-[#636366] dark:text-[#98989D]">{t('date_of_birth_18', 'Date of birth (18+)')}</span>
                    <span
                      className={
                        ageValid
                          ? 'text-[#0A84FF] font-medium tabular-nums'
                          : 'text-black dark:text-white font-semibold tabular-nums'
                      }
                    >
                      Age: {calculatedAge}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      aria-label={t('birth_month', 'Birth month')}
                      value={birthMonth}
                      onChange={(e) => setBirthMonth(e.target.value)}
                      className="min-h-[44px] rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[14px] text-black dark:text-white outline-none"
                    >
                      {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map(
                        (m) => (
                          <option key={m} value={m}>
                            Month {m}
                          </option>
                        )
                      )}
                    </select>
                    <select
                      aria-label={t('birth_day', 'Birth day')}
                      value={birthDay}
                      onChange={(e) => setBirthDay(e.target.value)}
                      className="min-h-[44px] rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[14px] text-black dark:text-white outline-none"
                    >
                      {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map(
                        (d) => (
                          <option key={d} value={d}>
                            Day {d}
                          </option>
                        )
                      )}
                    </select>
                    <select
                      aria-label={t('birth_year', 'Birth year')}
                      value={birthYear}
                      onChange={(e) => setBirthYear(e.target.value)}
                      className="min-h-[44px] rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[14px] text-black dark:text-white outline-none"
                    >
                      {Array.from({ length: 70 }, (_, i) => String(2008 - i)).map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button type="button" variant="secondary" size="md" onClick={() => setStep(1)}>
                    Back
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    disabled={!ageValid}
                    className="flex-1"
                    onClick={handleStep2Next}
                  >
                    Continue
                  </Button>
                </div>
              </div>
            )}

            {step === 3 && (
              <form onSubmit={handleFinalSignup} className="space-y-4">
                <div>
                  <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] mb-2">{t('choose_avatar', 'Choose avatar')}</p>
                  <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar py-1 px-0.5">
                    {AVATAR_PRESETS.map((av, idx) => (
                      <button
                        key={idx}
                        type="button"
                        aria-label={`Select avatar ${idx + 1}`}
                        onClick={() => setSelectedAvatar(av)}
                        className={`rounded-full p-0.5 cursor-pointer transition-transform shrink-0 ${
                          selectedAvatar === av ? 'ring-2 ring-[#0A84FF] scale-105' : 'opacity-70'
                        }`}
                      >
                        <Avatar src={av} name={`Preset ${idx + 1}`} size="md" />
                      </button>
                    ))}
                  </div>
                </div>

                <TextField
                  label="Display name"
                  value={fullName}
                  autoComplete="name"
                  onChange={(e) => {
                    const v = e.target.value;
                    setFullName(v);
                    if (!username) setUsername(v.toLowerCase().replace(/\s+/g, '_'));
                  }}
                  placeholder={t('example_name_placeholder', 'Full name')}
                />

                <TextField
                  label="Username"
                  value={username}
                  autoComplete="username"
                  onChange={(e) =>
                    setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))
                  }
                  placeholder={t('username_placeholder', 'username')}
                />

                <div className="grid grid-cols-3 gap-2">
                  {(['Girl', 'Boy', 'Non-binary'] as Gender[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGender(g)}
                      className={`min-h-[44px] py-2.5 rounded-xl text-[14px] font-medium cursor-pointer transition-colors ${
                        gender === g
                          ? 'bg-[#0A84FF] text-white font-semibold'
                          : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#636366] dark:text-[#98989D]'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    disabled={isSubmitting}
                    onClick={() => setStep(2)}
                  >
                    Back
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    loading={isSubmitting}
                    className="flex-1"
                  >
                    Finish Setup
                  </Button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="auth-login-identifier"
                className="block text-[13px] font-medium text-[#636366] dark:text-[#98989D] mb-1.5"
              >
                Email or username
              </label>
              <div className="flex items-center min-h-[44px] rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3.5 gap-2 border border-transparent focus-within:border-[#0A84FF] transition-colors">
                <UserIcon className="w-4 h-4 text-[#636366] dark:text-[#98989D] shrink-0" />
                <input
                  id="auth-login-identifier"
                  type="text"
                  autoComplete="username"
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder={t('username_or_email', 'Username or email')}
                  className="flex-1 bg-transparent text-[16px] text-black dark:text-white placeholder-[#8E8E93] outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="auth-login-password"
                  className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotPassword((prev) => !prev)}
                  className="text-[13px] font-medium text-[#0A84FF] cursor-pointer hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="flex items-center min-h-[44px] rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] pl-3.5 pr-1 gap-2 border border-transparent focus-within:border-[#0A84FF] transition-colors">
                <Lock className="w-4 h-4 text-[#636366] dark:text-[#98989D] shrink-0" />
                <input
                  id="auth-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder={t('password_label', 'Password')}
                  className="flex-1 bg-transparent text-[16px] text-black dark:text-white placeholder-[#8E8E93] outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer hover:opacity-80 transition-opacity"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {showForgotPassword && (
              <div className="p-3.5 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] space-y-3 text-start">
                <p className="text-[13px] font-semibold text-black dark:text-white">
                  {t('reset_password_title', 'Reset Password')}
                </p>
                {resetStatus && (
                  <p
                    className={`text-[12px] font-medium ${
                      resetStatus.kind === 'success'
                        ? 'text-[#0A84FF]'
                        : 'text-[#FF3B30] dark:text-[#FF453A]'
                    }`}
                  >
                    {resetStatus.text}
                  </p>
                )}
                <TextField
                  label={t('email', 'Email')}
                  type="email"
                  autoComplete="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder={t('email_placeholder_example', 'name@example.com')}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={isSendingResetCode}
                  disabled={isSendingResetCode || !resetEmail.trim()}
                  onClick={handleSendResetCode}
                >
                  {resetCodeSent
                    ? t('resend_code', 'Resend code')
                    : t('send_reset_code', 'Send Reset Code')}
                </Button>

                {resetCodeSent && (
                  <div className="space-y-2.5 pt-1">
                    {resetPreviewCode && (
                      <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#1C1C1E] flex items-center justify-between text-[12px]">
                        <span className="text-[#636366] dark:text-[#98989D]">
                          {t('preview_code_label', 'Preview code')}:{' '}
                          <strong className="text-black dark:text-white tabular-nums">
                            {resetPreviewCode}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setResetCode(resetPreviewCode)}
                          className="text-[#0A84FF] font-semibold cursor-pointer min-h-[32px] px-2"
                        >
                          {t('fill_code', 'Fill')}
                        </button>
                      </div>
                    )}
                    <TextField
                      label={t('verification_code_label', 'Verification code')}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                    />
                    <TextField
                      label={t('new_password', 'New Password')}
                      type="password"
                      autoComplete="new-password"
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder={t('at_least_8_chars', 'At least 8 characters')}
                    />
                    <TextField
                      label={t('confirm_new_password', 'Confirm New Password')}
                      type="password"
                      autoComplete="new-password"
                      value={resetConfirmPassword}
                      onChange={(e) => setResetConfirmPassword(e.target.value)}
                      placeholder={t('confirm_new_password', 'Confirm New Password')}
                    />
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      fullWidth
                      loading={isResettingPassword}
                      disabled={
                        isResettingPassword ||
                        resetCode.trim().length !== 6 ||
                        resetNewPassword.length < 8
                      }
                      onClick={handleConfirmPasswordReset}
                    >
                      {t('reset_password_confirm', 'Reset Password')}
                    </Button>
                  </div>
                )}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              loading={isSubmitting}
            >
              Sign In
            </Button>
          </form>
        )}
      </div>
    </BottomSheet>
  );
};
