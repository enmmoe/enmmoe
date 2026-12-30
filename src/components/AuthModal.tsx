import React, { useState, useEffect, useId, useRef, useMemo, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  Mail,
  Send,
  User as UserIcon,
} from 'lucide-react';
import { User, Gender } from '../types';
import { ENMMOE_AVATARS } from '../data/enmmoeAvatars';
import { AppIcon, Avatar, Button, FullScreenScreen, useToast } from './ui';
import { BackButton } from './BackButton';
import { EnmmoeAppIcon } from './EnmmoeLogo';
import { useLanguage } from '../utils/i18n';
import { IOS_EASE, IOS_TRANSITION_ROUTE, getEffectiveTransition } from '../utils/motion';
import {
  TelegramOnboardingProfile,
  apiFetch,
  authApi,
} from '../utils/socialSync';
import { getTelegramInitData, triggerHaptic } from '../utils/telegram';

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
const USERNAME_REGEX = /^[a-z0-9_.]{2,32}$/;
const WHEEL_ITEM_HEIGHT = 36;
const WHEEL_MASK_STYLE: React.CSSProperties = {
  WebkitMaskImage:
    'linear-gradient(to bottom, transparent 0%, black 28%, black 72%, transparent 100%)',
  maskImage:
    'linear-gradient(to bottom, transparent 0%, black 28%, black 72%, transparent 100%)',
};

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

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

interface WheelOption {
  value: string;
  label: string;
}

interface IosWheelColumnProps {
  options: WheelOption[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  align?: 'start' | 'center' | 'end';
}

const IosWheelColumn: React.FC<IosWheelColumnProps> = ({
  options,
  value,
  onChange,
  ariaLabel,
  align = 'center',
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef(value);
  const scrollIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isProgrammaticRef = useRef(false);

  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value)
  );

  // Sync scroll position on mount and when value changes externally (e.g., month/year clamping)
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const targetTop = selectedIndex * WHEEL_ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      isProgrammaticRef.current = true;
      el.scrollTo({ top: targetTop, behavior: 'auto' });
      requestAnimationFrame(() => {
        isProgrammaticRef.current = false;
      });
    }
    lastEmittedRef.current = value;
  }, [selectedIndex, value]);

  useEffect(() => {
    return () => {
      if (scrollIdleTimerRef.current) clearTimeout(scrollIdleTimerRef.current);
    };
  }, []);

  const commitIndex = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(options.length - 1, idx));
      const next = options[clamped];
      if (!next) return;
      if (next.value !== lastEmittedRef.current) {
        lastEmittedRef.current = next.value;
        triggerHaptic('selection');
        onChange(next.value);
      }
    },
    [onChange, options]
  );

  const handleScroll = () => {
    if (isProgrammaticRef.current) return;
    const el = scrollerRef.current;
    if (!el) return;
    const rawIdx = Math.round(el.scrollTop / WHEEL_ITEM_HEIGHT);
    commitIndex(rawIdx);
    if (scrollIdleTimerRef.current) clearTimeout(scrollIdleTimerRef.current);
    scrollIdleTimerRef.current = setTimeout(() => {
      const cur = scrollerRef.current;
      if (!cur) return;
      const finalIdx = Math.max(
        0,
        Math.min(options.length - 1, Math.round(cur.scrollTop / WHEEL_ITEM_HEIGHT))
      );
      const aligned = finalIdx * WHEEL_ITEM_HEIGHT;
      if (Math.abs(cur.scrollTop - aligned) > 1) {
        cur.scrollTo({ top: aligned, behavior: 'smooth' });
      }
    }, 110);
  };

  const scrollToIdx = (idx: number) => {
    const el = scrollerRef.current;
    const clamped = Math.max(0, Math.min(options.length - 1, idx));
    commitIndex(clamped);
    if (el) {
      el.scrollTo({ top: clamped * WHEEL_ITEM_HEIGHT, behavior: 'smooth' });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      scrollToIdx(selectedIndex + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      scrollToIdx(selectedIndex - 1);
    }
  };

  const alignClass =
    align === 'start'
      ? 'justify-start ps-4 text-start'
      : align === 'end'
      ? 'justify-end pe-4 text-end'
      : 'justify-center text-center';

  return (
    <div
      ref={scrollerRef}
      role="listbox"
      tabIndex={0}
      aria-label={ariaLabel}
      onScroll={handleScroll}
      onKeyDown={handleKeyDown}
      style={WHEEL_MASK_STYLE}
      className="relative z-10 h-[180px] overflow-y-auto snap-y snap-mandatory no-scrollbar overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0A84FF] select-none"
    >
      <div className="py-[72px]">
        {options.map((opt, idx) => {
          const dist = Math.abs(idx - selectedIndex);
          const itemStyleClass =
            dist === 0
              ? 'text-[19px] font-semibold text-black dark:text-white scale-100 opacity-100'
              : dist === 1
              ? 'text-[16px] font-normal text-[#636366] dark:text-[#98989D] scale-[0.92] opacity-75'
              : 'text-[15px] font-normal text-[#636366] dark:text-[#98989D] scale-[0.84] opacity-40';
          return (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={dist === 0}
              onClick={() => scrollToIdx(idx)}
              className={`w-full h-[36px] snap-center flex items-center ${alignClass} bg-transparent border-0 p-0 cursor-pointer tabular-nums transition-[transform,opacity,color] duration-150 outline-none ${itemStyleClass}`}
            >
              <span className="truncate">{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface IosWheelDatePickerProps {
  month: string;
  day: string;
  year: string;
  onChangeMonth: (month: string) => void;
  onChangeDay: (day: string) => void;
  onChangeYear: (year: string) => void;
  language: string;
  monthLabel: string;
  dayLabel: string;
  yearLabel: string;
}

const IosWheelDatePicker: React.FC<IosWheelDatePickerProps> = ({
  month,
  day,
  year,
  onChangeMonth,
  onChangeDay,
  onChangeYear,
  language,
  monthLabel,
  dayLabel,
  yearLabel,
}) => {
  const monthOptions = useMemo<WheelOption[]>(() => {
    let formatter: Intl.DateTimeFormat | null = null;
    try {
      formatter = new Intl.DateTimeFormat(language || 'en', { month: 'short' });
    } catch {
      formatter = null;
    }
    return Array.from({ length: 12 }, (_, idx) => {
      const val = String(idx + 1).padStart(2, '0');
      const label = formatter ? formatter.format(new Date(2000, idx, 15)) : val;
      return { value: val, label };
    });
  }, [language]);

  const yearOptions = useMemo<WheelOption[]>(() => {
    const currentYear = new Date().getFullYear();
    const minYear = 1935;
    const list: WheelOption[] = [];
    for (let y = currentYear; y >= minYear; y--) {
      const s = String(y);
      list.push({ value: s, label: s });
    }
    return list;
  }, []);

  const maxDays = useMemo(
    () => getDaysInMonth(parseInt(year, 10) || 2000, parseInt(month, 10) || 6),
    [year, month]
  );

  const dayOptions = useMemo<WheelOption[]>(
    () =>
      Array.from({ length: maxDays }, (_, idx) => {
        const val = String(idx + 1).padStart(2, '0');
        return { value: val, label: String(idx + 1) };
      }),
    [maxDays]
  );

  useEffect(() => {
    const numDay = parseInt(day, 10);
    if (numDay > maxDays) {
      onChangeDay(String(maxDays).padStart(2, '0'));
    }
  }, [day, maxDays, onChangeDay]);

  return (
    <div className="relative rounded-[14px] bg-[#FFFFFF] dark:bg-[#1C1C1E] border border-[#E5E5EA] dark:border-[#38383A] overflow-hidden">
      {/* Native iOS UIPickerView center selection band */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-2.5 top-1/2 -translate-y-1/2 h-[36px] rounded-[8px] bg-[#767680]/[0.12] dark:bg-[#767680]/[0.24] z-0"
      />
      <div className="grid grid-cols-[1.25fr_0.85fr_1fr]">
        <IosWheelColumn
          options={monthOptions}
          value={month}
          onChange={onChangeMonth}
          ariaLabel={monthLabel}
          align="start"
        />
        <IosWheelColumn
          options={dayOptions}
          value={day}
          onChange={onChangeDay}
          ariaLabel={dayLabel}
          align="center"
        />
        <IosWheelColumn
          options={yearOptions}
          value={year}
          onChange={onChangeYear}
          ariaLabel={yearLabel}
          align="end"
        />
      </div>
    </div>
  );
};

interface IosOtpInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  autoFocus?: boolean;
  disabled?: boolean;
}

const IosOtpInput: React.FC<IosOtpInputProps> = ({
  id,
  value,
  onChange,
  ariaLabel,
  autoFocus = false,
  disabled = false,
}) => {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

  const digits = useMemo(
    () => Array.from({ length: 6 }, (_, idx) => value[idx] || ''),
    [value]
  );

  const focusBox = (idx: number) => {
    const clamped = Math.max(0, Math.min(5, idx));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  };

  const applyStringFrom = (startIndex: number, rawText: string) => {
    const incoming = rawText.replace(/\D/g, '');
    if (!incoming) {
      if (rawText === '') {
        const next = digits.slice();
        next[startIndex] = '';
        onChange(next.join('').slice(0, 6));
      }
      return;
    }

    // If pasted/autofilled a full 6-digit code, always fill from index 0 cleanly
    if (incoming.length >= 6) {
      onChange(incoming.slice(0, 6));
      focusBox(5);
      return;
    }

    const next = digits.slice();
    let cursor = startIndex;
    for (const ch of incoming) {
      if (cursor > 5) break;
      next[cursor] = ch;
      cursor++;
    }
    onChange(next.join('').slice(0, 6));
    focusBox(Math.min(5, cursor));
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const next = digits.slice();
      if (next[idx]) {
        next[idx] = '';
        onChange(next.join('').slice(0, 6));
      } else if (idx > 0) {
        next[idx - 1] = '';
        onChange(next.join('').slice(0, 6));
        focusBox(idx - 1);
      }
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      focusBox(idx - 1);
    } else if (e.key === 'ArrowRight' && idx < 5) {
      e.preventDefault();
      focusBox(idx + 1);
    }
  };

  const handlePaste = (idx: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    const clean = text.replace(/\D/g, '');
    if (clean.length > 0) {
      e.preventDefault();
      applyStringFrom(clean.length >= 6 ? 0 : idx, clean);
    }
  };

  return (
    <div dir="ltr" role="group" aria-label={ariaLabel} className="grid grid-cols-6 gap-2">
      {digits.map((digit, idx) => {
        const isFocused = focusedIndex === idx;
        return (
          <input
            key={idx}
            ref={(el) => {
              inputRefs.current[idx] = el;
            }}
            id={idx === 0 ? id : `${id}-${idx}`}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
            autoFocus={autoFocus && idx === 0}
            disabled={disabled}
            maxLength={6}
            value={digit}
            aria-label={`${ariaLabel} ${idx + 1}`}
            onFocus={(e) => {
              setFocusedIndex(idx);
              e.currentTarget.select();
            }}
            onBlur={() => setFocusedIndex((cur) => (cur === idx ? null : cur))}
            onChange={(e) => applyStringFrom(idx, e.target.value)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            onPaste={(e) => handlePaste(idx, e)}
            className={`h-[54px] w-full rounded-[12px] bg-[#FFFFFF] dark:bg-[#1C1C1E] border text-center text-[22px] font-bold text-black dark:text-white tabular-nums outline-none transition-[border-color,box-shadow] ${
              isFocused
                ? 'border-[#0A84FF] ring-2 ring-[#0A84FF]/25'
                : digit
                ? 'border-[#0A84FF]/45 dark:border-[#0A84FF]/55'
                : 'border-[#E5E5EA] dark:border-[#38383A]'
            }`}
          />
        );
      })}
    </div>
  );
};

const GROUPED_CARD =
  'rounded-[14px] bg-[#F5F5F7] dark:bg-[#1C1C1E] border border-black/10 dark:border-white/10 divide-y divide-black/10 dark:divide-white/10 overflow-hidden';

const GROUPED_ROW =
  'flex items-center min-h-[50px] px-3.5 gap-2.5 transition-colors focus-within:bg-[#0A84FF]/[0.03] dark:focus-within:bg-[#0A84FF]/[0.06]';

const GROUPED_INPUT =
  'flex-1 min-w-0 bg-transparent border-0 text-[16px] leading-[1.35] text-black dark:text-white placeholder-[#636366] dark:placeholder-[#98989D] outline-none focus-visible:outline-none text-start py-3';

const PRIMARY_AUTH_BTN = '!h-[50px] !min-h-[50px] !rounded-full active:scale-[0.98] active:opacity-75 transition-all duration-150';

const SECONDARY_AUTH_BTN =
  '!h-[50px] !min-h-[50px] !rounded-full !bg-[#F5F5F7] hover:!bg-[#E5E5EA] dark:!bg-[#1C1C1E] dark:hover:!bg-[#2C2C2E] border border-black/10 dark:border-white/10 text-black dark:text-white active:scale-[0.98] active:opacity-75 transition-all duration-150';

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
  const { t, isRtl, language } = useLanguage();
  const headingId = useId();
  const usernameEditedManuallyRef = useRef(false);

  const [authMode, setAuthMode] = useState<'signup' | 'login'>(initialMode);
  const [signupStep, setSignupStep] = useState<1 | 2 | 3 | 4>(1);
  const [slideDirection, setSlideDirection] = useState<1 | -1>(1);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetStep, setResetStep] = useState<1 | 2>(1);

  // Sign-up fields
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameAvailability, setUsernameAvailability] = useState<
    'idle' | 'invalid' | 'checking' | 'available' | 'taken'
  >('idle');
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
  const [bio] = useState('Creator & story reader');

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
      setResetStep(1);
      setShowPassword(false);
      setShowResetPassword(false);
      setResetStatus(null);
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setResetPreviewCode(null);
      setAuthMode(initialMode);
      setSignupStep(1);
      setSlideDirection(1);
      usernameEditedManuallyRef.current = false;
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

  // Live debounced username availability check on Signup Step 1
  const normalizedUsername = username.trim().toLowerCase();
  useEffect(() => {
    if (!isOpen || authMode !== 'signup' || signupStep !== 1 || activeTelegramProfile) {
      return;
    }
    if (!normalizedUsername) {
      setUsernameAvailability('idle');
      return;
    }
    if (!USERNAME_REGEX.test(normalizedUsername)) {
      setUsernameAvailability('invalid');
      return;
    }

    const controller = new AbortController();
    setUsernameAvailability('checking');
    const timer = setTimeout(async () => {
      try {
        const res = await authApi.checkUsernameAvailability(normalizedUsername, controller.signal);
        if (!res.valid) {
          setUsernameAvailability('invalid');
        } else {
          setUsernameAvailability(res.available ? 'available' : 'taken');
        }
      } catch (err: any) {
        if (err?.reason === 'aborted' || err?.name === 'AbortError') return;
        // Network error must not falsely mark username taken
        setUsernameAvailability('idle');
      }
    }, 320);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, authMode, signupStep, activeTelegramProfile, normalizedUsername]);

  const normalizedSignupEmail = email.trim().toLowerCase();
  const isEmailValid = EMAIL_REGEX.test(normalizedSignupEmail);
  const isEmailAlreadyVerified = Boolean(
    emailVerificationToken && verifiedEmailAddress === normalizedSignupEmail
  );
  const meetsMinLength = password.length >= 8;
  const pwStrength = getPasswordStrength(password);
  const telegramInitData = getTelegramInitData();

  const goToSignupStep = (nextStep: 1 | 2 | 3 | 4) => {
    setSlideDirection(nextStep >= signupStep ? 1 : -1);
    setErrorMsg(null);
    setSignupStep(nextStep);
  };

  const switchMode = (next: 'login' | 'signup') => {
    setAuthMode(next);
    setShowForgotPassword(false);
    setResetStep(1);
    setShowPassword(false);
    setErrorMsg(null);
    setResetStatus(null);
    if (next === 'signup') {
      setSlideDirection(1);
      if (isCodeSent && lastSentEmail === normalizedSignupEmail && !isEmailAlreadyVerified) {
        setSignupStep(4);
      } else {
        setSignupStep(1);
      }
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
        setErrorMsg(data?.error || `Could not send verification code (${res.status})`);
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
      setErrorMsg(t('invalid_email_error', 'Please enter a valid email address'));
      goToSignupStep(3);
      return;
    }
    await requestSignupCode(normalizedSignupEmail);
  };

  const performRegistration = async (tokenToUse: string) => {
    const cleanUsername =
      username.trim().toLowerCase().replace(/[^a-z0-9_.]/g, '') ||
      fullName.trim().toLowerCase().replace(/[^a-z0-9_.]+/g, '_').replace(/^_+|_+$/g, '');
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setErrorMsg('Username must be between 2 and 32 characters');
      goToSignupStep(1);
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
      const message =
        err?.message || 'Could not create account. Please check your connection and try again.';
      if (err?.status === 403) {
        setEmailVerificationToken(null);
        setVerifiedEmailAddress(null);
        setIsCodeSent(false);
        setVerificationCode('');
        goToSignupStep(3);
      } else if (err?.status === 409) {
        // Keep verified proof intact so the user can adjust username or email without re-verifying unnecessarily.
        if (typeof message === 'string' && /username/i.test(message)) {
          setUsernameAvailability('taken');
          goToSignupStep(1);
        } else {
          goToSignupStep(3);
        }
      }
      setErrorMsg(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignupStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!fullName.trim()) {
      setErrorMsg('Please enter your display name');
      return;
    }
    if (!USERNAME_REGEX.test(normalizedUsername)) {
      setErrorMsg(t('auth_username_invalid', 'Use 2-32 characters: lowercase letters, numbers, _ or .'));
      return;
    }
    if (usernameAvailability === 'taken') {
      setErrorMsg(
        t('auth_username_taken', '@{username} is already taken', {
          username: normalizedUsername,
        })
      );
      return;
    }
    triggerHaptic('light');
    goToSignupStep(2);
  };

  const handleSignupStep2Next = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!ageValid) {
      setErrorMsg(t('auth_age_requirement_note', 'You must be at least 18 years old to join enmmoe'));
      return;
    }
    triggerHaptic('light');
    goToSignupStep(3);
  };

  const handleSignupStep3Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingCode || isSubmitting) return;
    setErrorMsg(null);

    if (!isEmailValid) {
      setErrorMsg(t('invalid_email_error', 'Please enter a valid email address'));
      return;
    }
    if (!meetsMinLength) {
      setErrorMsg(t('at_least_8_chars', 'At least 8 characters'));
      return;
    }

    // If this exact email already has a valid verification proof token, jump to Step 4 or register.
    if (isEmailAlreadyVerified && emailVerificationToken) {
      goToSignupStep(4);
      return;
    }

    // If code was already sent for this exact email and cooldown is active, proceed directly to Step 4.
    if (isCodeSent && lastSentEmail === normalizedSignupEmail && resendTimer > 0) {
      goToSignupStep(4);
      return;
    }

    const ok = await requestSignupCode(normalizedSignupEmail);
    if (ok) {
      goToSignupStep(4);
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
      setErrorMsg(t('enter_6_digit_code', 'Please enter the 6-digit verification code'));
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
        setErrorMsg(data?.error || 'Invalid or expired verification code');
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
      setErrorMsg('Please enter both your email or username and password');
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
        text: t('invalid_email_error', 'Please enter a valid email address'),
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
          text: data?.error || t('reset_code_send_failed', 'Could not send reset code'),
        });
        return;
      }
      setResetPreviewCode(typeof data.previewCode === 'string' ? data.previewCode : null);
      setResetStatus({
        kind: 'success',
        text: t(
          'reset_code_sent',
          'If an account matches that email, a 6-digit reset code was sent'
        ),
      });
      setSlideDirection(1);
      setResetStep(2);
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
        text: t('enter_6_digit_code', 'Please enter the 6-digit verification code'),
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
        text: t('passwords_do_not_match', 'New passwords do not match'),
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
      setResetStep(1);
      setResetPreviewCode(null);
      setShowForgotPassword(false);
      setResetStatus(null);
    } catch (err: any) {
      setResetStatus({
        kind: 'error',
        text: err?.message || t('password_reset_failed', 'Could not reset password'),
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
      setErrorMsg('Open this app inside Telegram to sign in with Telegram');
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
      setErrorMsg(t('auth_age_requirement_note', 'You must be at least 18 years old to join enmmoe'));
      return;
    }
    if (!fullName.trim()) {
      setErrorMsg('Please enter your display name');
      return;
    }
    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_.]/g, '');
    if (cleanUsername && cleanUsername.length < 2) {
      setErrorMsg('Username must be at least 2 characters');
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
      setErrorMsg(err?.message || 'Could not complete Telegram registration');
    } finally {
      setIsSubmitting(false);
    }
  };

  const sheetTitle = activeTelegramProfile
    ? 'Finish Telegram Setup'
    : showForgotPassword
    ? t('reset_password_title', 'Reset Password')
    : authMode === 'signup'
    ? t('auth_create_account', 'Create Account')
    : t('sign_in', 'Sign In');

  const activeViewKey = activeTelegramProfile
    ? 'telegram'
    : showForgotPassword
    ? `reset-${resetStep}`
    : authMode === 'signup'
    ? `signup-${signupStep}`
    : 'login';

  const horizontalTransition = getEffectiveTransition(IOS_TRANSITION_ROUTE);
  const slideOffset = isRtl ? -44 : 44;
  const slideExitOffset = isRtl ? 32 : -32;

  const stepVariants = {
    enter: (dir: 1 | -1) => ({
      x: dir > 0 ? slideOffset : -slideOffset,
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
    },
    exit: (dir: 1 | -1) => ({
      x: dir > 0 ? slideExitOffset : -slideExitOffset,
      opacity: 0,
    }),
  };

  const showOnboardingNavBar =
    activeViewKey.startsWith('signup-') || activeViewKey.startsWith('reset-');
  const navCurrentStep = showForgotPassword ? resetStep : signupStep;
  const navTotalSteps = showForgotPassword ? 2 : 4;

  const handleOnboardingBack = () => {
    setErrorMsg(null);
    if (showForgotPassword) {
      if (resetStep === 2) {
        setSlideDirection(-1);
        setResetStatus(null);
        setResetStep(1);
      } else {
        setResetStatus(null);
        setShowForgotPassword(false);
      }
      return;
    }

    if (signupStep > 1) {
      goToSignupStep((signupStep - 1) as 1 | 2 | 3);
    } else {
      switchMode('login');
    }
  };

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
          {t('auth_create_account', 'Create Account')}
        </button>
      </div>
    ) : activeViewKey === 'signup-1' ? (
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
      hideHeader={showOnboardingNavBar}
      hideHeaderBorder
      title={sheetTitle}
      leftAction={dismissible ? undefined : <div className="w-[44px]" aria-hidden="true" />}
      bgClassName="bg-white dark:bg-[#000000]"
      headerBgClassName="bg-white dark:bg-[#000000] border-0 shadow-none"
      footerClassName="bg-white dark:bg-[#000000] border-0 shadow-none"
      footer={bottomModeSwitchFooter}
      contentMaxWidthClass="max-w-md"
      bodyClassName={`flex flex-col bg-white dark:bg-[#000000] ${dismissible ? '' : 'pt-safe'}`}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="w-full min-h-full flex flex-col px-5 sm:px-6 pb-8"
        aria-labelledby={headingId}
      >
        {/* Top Native iOS Navigation Bar for Multi-Step Sign-Up & Forgot Password */}
        {showOnboardingNavBar && (
          <div className="sticky top-0 z-20 -mx-5 sm:-mx-6 px-4 h-[48px] flex items-center justify-between bg-white dark:bg-[#000000] border-0 shadow-none">
            <BackButton
              id="auth-step-back-btn"
              onClick={handleOnboardingBack}
            />

            <div className="flex flex-col items-center gap-1">
              <div
                aria-hidden="true"
                className="w-28 h-[4px] rounded-full bg-[#767680]/[0.18] dark:bg-white/[0.16] overflow-hidden"
              >
                <motion.div
                  className="h-full rounded-full bg-[#0A84FF] origin-start"
                  initial={false}
                  animate={{ width: `${(navCurrentStep / navTotalSteps) * 100}%` }}
                  transition={horizontalTransition}
                />
              </div>
              <span className="text-[11px] font-medium text-[#636366] dark:text-[#98989D] tabular-nums leading-none">
                {t('auth_step_of', 'Step {current} of {total}', {
                  current: navCurrentStep,
                  total: navTotalSteps,
                })}
              </span>
            </div>

            <div className="w-[44px]" aria-hidden="true" />
          </div>
        )}

        <div
          className={`w-full flex flex-col ${
            activeViewKey === 'login' ? 'my-auto pt-4 pb-2' : 'pt-5 pb-4'
          }`}
        >
          {/* Centered Native iOS Hero Branding (Sign In & Telegram) */}
          {(activeViewKey === 'login' || activeViewKey === 'telegram') && (
            <div className="mb-6 text-center">
              <div className="w-16 h-16 rounded-[18px] mx-auto mb-4 bg-[#F5F5F7] dark:bg-[#1C1C1E] border border-black/10 dark:border-white/10 text-black dark:text-white flex items-center justify-center">
                <EnmmoeAppIcon className="w-9 h-9" ariaLabel="enmmoe" />
              </div>
              <h1
                id={headingId}
                className="text-[28px] leading-[1.18] font-bold tracking-tight text-black dark:text-white"
              >
                {activeTelegramProfile
                  ? t('complete_your_profile', 'Complete your profile')
                  : t('auth_welcome_back', 'Welcome back')}
              </h1>
              <p className="mt-1.5 text-[15px] leading-[1.4] text-[#636366] dark:text-[#98989D] max-w-[300px] mx-auto">
                {activeTelegramProfile
                  ? 'Confirm your age and profile details to continue with Telegram'
                  : t('auth_sign_in_subtitle', 'Sign in to continue to enmmoe')}
              </p>
            </div>
          )}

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

          {/* Animated Screen Switcher */}
          <AnimatePresence mode="wait" custom={slideDirection} initial={false}>
            {/* ==================== SIGN IN ==================== */}
            {activeViewKey === 'login' && (
              <motion.form
                key="login"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: IOS_EASE }}
                onSubmit={handleLogin}
                className="space-y-4"
              >
                <div>
                  <div className={GROUPED_CARD}>
                    <div className={GROUPED_ROW}>
                      <label htmlFor="auth-login-identifier" className="sr-only">
                        {t('username_or_email', 'Username or email')}
                      </label>
                      <AppIcon
                        icon={UserIcon}
                        size="sm"
                        className="text-[#636366] dark:text-[#98989D] shrink-0"
                      />
                      <input
                        id="auth-login-identifier"
                        type="text"
                        autoComplete="username"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        enterKeyHint="next"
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
                      <AppIcon
                        icon={Lock}
                        size="sm"
                        className="text-[#636366] dark:text-[#98989D] shrink-0"
                      />
                      <input
                        id="auth-login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        enterKeyHint="go"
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
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer bg-transparent border-0 outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded-lg"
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
                        setResetStep(1);
                        setSlideDirection(1);
                        if (EMAIL_REGEX.test(loginIdentifier.trim().toLowerCase())) {
                          setResetEmail(loginIdentifier.trim().toLowerCase());
                        }
                        setShowForgotPassword(true);
                      }}
                      className="min-h-[44px] px-1 text-[14px] font-medium text-[#0A84FF] hover:opacity-75 transition-opacity cursor-pointer bg-transparent border-0 outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded-lg"
                    >
                      {t('auth_forgot_password', 'Forgot password?')}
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

            {/* ==================== CREATE ACCOUNT — STEP 1: NAME & USERNAME ==================== */}
            {activeViewKey === 'signup-1' && (
              <motion.form
                key="signup-1"
                custom={slideDirection}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={horizontalTransition}
                onSubmit={handleSignupStep1Next}
                className="space-y-5"
              >
                <div className="text-start">
                  <h1
                    id={headingId}
                    className="text-[28px] leading-[1.18] font-bold tracking-tight text-black dark:text-white"
                  >
                    {t('auth_signup_step1_title', "What's your name?")}
                  </h1>
                  <p className="mt-1.5 text-[15px] leading-[1.4] text-[#636366] dark:text-[#98989D]">
                    {t(
                      'auth_signup_step1_subtitle',
                      'Choose the display name and handle people will see on your profile'
                    )}
                  </p>
                </div>

                <div>
                  <div className={GROUPED_CARD}>
                    <div className={GROUPED_ROW}>
                      <label htmlFor="auth-signup-name" className="sr-only">
                        {t('example_name_placeholder', 'Full name')}
                      </label>
                      <AppIcon
                        icon={UserIcon}
                        size="sm"
                        className="text-[#636366] dark:text-[#98989D] shrink-0"
                      />
                      <input
                        id="auth-signup-name"
                        type="text"
                        autoComplete="name"
                        enterKeyHint="next"
                        autoFocus
                        value={fullName}
                        onChange={(e) => {
                          const v = e.target.value;
                          setFullName(v);
                          if (!usernameEditedManuallyRef.current) {
                            setUsername(
                              v
                                .toLowerCase()
                                .replace(/[^a-z0-9_.\s]/g, '')
                                .trim()
                                .replace(/\s+/g, '_')
                                .slice(0, 32)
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
                        spellCheck={false}
                        enterKeyHint="next"
                        value={username}
                        onChange={(e) => {
                          usernameEditedManuallyRef.current = e.target.value.trim().length > 0;
                          setUsername(
                            e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 32)
                          );
                        }}
                        placeholder={t('username_placeholder', 'username')}
                        className={GROUPED_INPUT}
                      />
                      {usernameAvailability === 'checking' && (
                        <Loader2
                          size={16}
                          aria-hidden="true"
                          className="text-[#0A84FF] animate-spin shrink-0"
                        />
                      )}
                      {usernameAvailability === 'available' && (
                        <AppIcon
                          icon={CheckCircle2}
                          size={17}
                          className="text-[#0A84FF] shrink-0"
                        />
                      )}
                      {(usernameAvailability === 'taken' || usernameAvailability === 'invalid') && (
                        <AppIcon
                          icon={AlertCircle}
                          size={17}
                          className="text-[#FF3B30] dark:text-[#FF453A] shrink-0"
                        />
                      )}
                    </div>
                  </div>

                  {/* Live username availability status */}
                  <div className="mt-2 px-1 min-h-[18px] text-[13px] text-start">
                    {usernameAvailability === 'checking' && (
                      <span className="text-[#636366] dark:text-[#98989D]">
                        {t('auth_username_checking', 'Checking availability...')}
                      </span>
                    )}
                    {usernameAvailability === 'available' && (
                      <span className="text-[#0A84FF] font-medium">
                        {t('auth_username_available', '@{username} is available', {
                          username: normalizedUsername,
                        })}
                      </span>
                    )}
                    {usernameAvailability === 'taken' && (
                      <span className="text-[#D70015] dark:text-[#FF453A] font-medium">
                        {t('auth_username_taken', '@{username} is already taken', {
                          username: normalizedUsername,
                        })}
                      </span>
                    )}
                    {usernameAvailability === 'invalid' && (
                      <span className="text-[#D70015] dark:text-[#FF453A]">
                        {t(
                          'auth_username_invalid',
                          'Use 2-32 characters: lowercase letters, numbers, _ or .'
                        )}
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <Button
                    id="auth-signup-step1-next"
                    type="submit"
                    variant="primary"
                    size="lg"
                    fullWidth
                    disabled={
                      !fullName.trim() ||
                      !USERNAME_REGEX.test(normalizedUsername) ||
                      usernameAvailability === 'taken'
                    }
                    className={PRIMARY_AUTH_BTN}
                  >
                    {t('auth_next', 'Next')}
                  </Button>

                  {telegramInitData && (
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
                  )}
                </div>
              </motion.form>
            )}

            {/* ==================== CREATE ACCOUNT — STEP 2: BIRTHDAY WHEEL PICKER ==================== */}
            {activeViewKey === 'signup-2' && (
              <motion.form
                key="signup-2"
                custom={slideDirection}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={horizontalTransition}
                onSubmit={handleSignupStep2Next}
                className="space-y-5"
              >
                <div className="text-start">
                  <h1
                    id={headingId}
                    className="text-[28px] leading-[1.18] font-bold tracking-tight text-black dark:text-white"
                  >
                    {t('auth_signup_step2_title', "When's your birthday?")}
                  </h1>
                  <p className="mt-1.5 text-[15px] leading-[1.4] text-[#636366] dark:text-[#98989D]">
                    {t(
                      'auth_signup_step2_subtitle',
                      "We use your birthday to verify you're 18 or older. It stays private and is never shown on your profile."
                    )}
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 px-1 text-[13px]">
                    <span className="font-medium text-[#636366] dark:text-[#98989D]">
                      {t('date_of_birth_18', 'Date of birth')}
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        ageValid ? 'text-[#0A84FF]' : 'text-[#D70015] dark:text-[#FF453A]'
                      }`}
                    >
                      {`Age ${calculatedAge}`}
                    </span>
                  </div>

                  <IosWheelDatePicker
                    month={birthMonth}
                    day={birthDay}
                    year={birthYear}
                    onChangeMonth={setBirthMonth}
                    onChangeDay={setBirthDay}
                    onChangeYear={setBirthYear}
                    language={language}
                    monthLabel={t('birth_month', 'Birth month')}
                    dayLabel={t('birth_day', 'Birth day')}
                    yearLabel={t('birth_year', 'Birth year')}
                  />

                  {!ageValid && (
                    <p
                      role="status"
                      className="mt-2.5 px-1 text-[13px] font-medium text-[#D70015] dark:text-[#FF453A] flex items-center gap-1.5 text-start"
                    >
                      <AppIcon icon={AlertCircle} size={15} className="shrink-0" />
                      <span>
                        {t(
                          'auth_age_requirement_note',
                          'You must be at least 18 years old to join enmmoe'
                        )}
                      </span>
                    </p>
                  )}
                </div>

                <Button
                  id="auth-signup-step2-next"
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={!ageValid}
                  className={PRIMARY_AUTH_BTN}
                >
                  {t('auth_next', 'Next')}
                </Button>
              </motion.form>
            )}

            {/* ==================== CREATE ACCOUNT — STEP 3: EMAIL & PASSWORD ==================== */}
            {activeViewKey === 'signup-3' && (
              <motion.form
                key="signup-3"
                custom={slideDirection}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={horizontalTransition}
                onSubmit={handleSignupStep3Submit}
                className="space-y-5"
              >
                <div className="text-start">
                  <h1
                    id={headingId}
                    className="text-[28px] leading-[1.18] font-bold tracking-tight text-black dark:text-white"
                  >
                    {t('auth_signup_step3_title', 'Create your login')}
                  </h1>
                  <p className="mt-1.5 text-[15px] leading-[1.4] text-[#636366] dark:text-[#98989D]">
                    {t(
                      'auth_signup_step3_subtitle',
                      'Use a valid email address and at least 8 characters for your password'
                    )}
                  </p>
                </div>

                <div>
                  <div className={GROUPED_CARD}>
                    <div className={GROUPED_ROW}>
                      <label htmlFor="auth-signup-email" className="sr-only">
                        {t('email_placeholder_example', 'name@example.com')}
                      </label>
                      <AppIcon
                        icon={Mail}
                        size="sm"
                        className="text-[#636366] dark:text-[#98989D] shrink-0"
                      />
                      <input
                        id="auth-signup-email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        enterKeyHint="next"
                        autoFocus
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
                      <AppIcon
                        icon={Lock}
                        size="sm"
                        className="text-[#636366] dark:text-[#98989D] shrink-0"
                      />
                      <input
                        id="auth-signup-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        enterKeyHint="done"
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
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer bg-transparent border-0 outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded-lg"
                      >
                        <AppIcon icon={showPassword ? EyeOff : Eye} size="sm" />
                      </button>
                    </div>
                  </div>

                  {/* Subtle iOS Password Strength Bar */}
                  <div className="mt-2.5 px-1 space-y-1.5">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          meetsMinLength
                            ? 'text-[#0A84FF]'
                            : 'text-[#636366] dark:text-[#98989D]'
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

                <div className="space-y-3 pt-1">
                  <Button
                    id="auth-signup-continue-btn"
                    type="submit"
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={isSendingCode || isSubmitting}
                    disabled={isSendingCode || isSubmitting || !isEmailValid || !meetsMinLength}
                    className={PRIMARY_AUTH_BTN}
                  >
                    {isEmailAlreadyVerified
                      ? t('auth_next', 'Next')
                      : isCodeSent && lastSentEmail === normalizedSignupEmail && resendTimer > 0
                      ? t('auth_next', 'Next')
                      : t('auth_send_verification_code', 'Send Verification Code')}
                  </Button>

                  <p className="text-[12px] leading-snug text-[#636366] dark:text-[#98989D] text-center px-1">
                    {t('sms_unavailable_notice', 'SMS verification is not connected yet')}
                  </p>
                </div>
              </motion.form>
            )}

            {/* ==================== CREATE ACCOUNT — STEP 4: 6-DIGIT VERIFICATION & AVATAR ==================== */}
            {activeViewKey === 'signup-4' && (
              <motion.form
                key="signup-4"
                custom={slideDirection}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={horizontalTransition}
                onSubmit={handleVerifyAndRegister}
                className="space-y-5"
              >
                <div className="text-start">
                  <div className="flex items-center justify-between gap-2">
                    <h1
                      id={headingId}
                      className="text-[28px] leading-[1.18] font-bold tracking-tight text-black dark:text-white"
                    >
                      {t('auth_signup_step4_title', 'Verify your email')}
                    </h1>
                    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0A84FF] shrink-0">
                      <AppIcon icon={CheckCircle2} size={14} />
                      <span>{codeSentViaRelay ? 'Code sent' : 'Preview code'}</span>
                    </span>
                  </div>
                  <p className="mt-1.5 text-[15px] leading-[1.4] text-[#636366] dark:text-[#98989D]">
                    {t(
                      'auth_signup_step4_subtitle',
                      'Enter the 6-digit code sent to {email} and pick an avatar',
                      { email: normalizedSignupEmail }
                    )}
                  </p>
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
                      className="min-h-[44px] px-2 -my-2 text-[#0A84FF] font-semibold cursor-pointer bg-transparent border-0 outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded-lg"
                    >
                      {t('fill_code', 'Fill')}
                    </button>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-2 px-1">
                    <span className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]">
                      {t('verification_code_label', 'Verification code')}
                    </span>
                    <button
                      type="button"
                      disabled={isSendingCode || resendTimer > 0}
                      onClick={handleResendSignupCode}
                      className="min-h-[44px] -my-2 px-1 text-[13px] font-medium text-[#0A84FF] hover:opacity-75 disabled:text-[#636366] dark:disabled:text-[#98989D] disabled:cursor-not-allowed cursor-pointer bg-transparent border-0 tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded-lg"
                    >
                      {resendTimer > 0
                        ? `Resend in ${resendTimer}s`
                        : t('resend_code', 'Resend code')}
                    </button>
                  </div>

                  <IosOtpInput
                    id="auth-verification-code"
                    value={verificationCode}
                    onChange={setVerificationCode}
                    ariaLabel={t('verification_code_label', 'Verification code')}
                    autoFocus
                    disabled={isVerifyingCode || isSubmitting}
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
                        onClick={() => {
                          triggerHaptic('selection');
                          setSelectedAvatar(av);
                        }}
                        className={`min-w-[44px] min-h-[44px] rounded-full p-0.5 cursor-pointer transition-transform shrink-0 bg-transparent border-0 outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] ${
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
                  {t('auth_create_account', 'Create Account')}
                </Button>
              </motion.form>
            )}

            {/* ==================== FORGOT PASSWORD — STEP 1: EMAIL ==================== */}
            {activeViewKey === 'reset-1' && (
              <motion.form
                key="reset-1"
                custom={slideDirection}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={horizontalTransition}
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendResetCode();
                }}
                className="space-y-5"
              >
                <div className="text-start">
                  <h1
                    id={headingId}
                    className="text-[28px] leading-[1.18] font-bold tracking-tight text-black dark:text-white"
                  >
                    {t('reset_password_title', 'Reset Password')}
                  </h1>
                  <p className="mt-1.5 text-[15px] leading-[1.4] text-[#636366] dark:text-[#98989D]">
                    {t(
                      'auth_reset_step1_subtitle',
                      "Enter your email address and we'll send a 6-digit reset code"
                    )}
                  </p>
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
                        resetStatus.kind === 'success'
                          ? 'text-[#0A84FF] mt-0.5 shrink-0'
                          : 'mt-0.5 shrink-0'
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
                    <AppIcon
                      icon={Mail}
                      size="sm"
                      className="text-[#636366] dark:text-[#98989D] shrink-0"
                    />
                    <input
                      id="auth-reset-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="send"
                      autoFocus
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder={t('email_placeholder_example', 'name@example.com')}
                      className={GROUPED_INPUT}
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={isSendingResetCode}
                  disabled={
                    isSendingResetCode || !EMAIL_REGEX.test(resetEmail.trim().toLowerCase())
                  }
                  className={PRIMARY_AUTH_BTN}
                >
                  {t('send_reset_code', 'Send Reset Code')}
                </Button>
              </motion.form>
            )}

            {/* ==================== FORGOT PASSWORD — STEP 2: 6-DIGIT OTP & NEW PASSWORD ==================== */}
            {activeViewKey === 'reset-2' && (
              <motion.form
                key="reset-2"
                custom={slideDirection}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={horizontalTransition}
                onSubmit={handleConfirmPasswordReset}
                className="space-y-4"
              >
                <div className="text-start">
                  <h1
                    id={headingId}
                    className="text-[28px] leading-[1.18] font-bold tracking-tight text-black dark:text-white"
                  >
                    {t('auth_reset_step2_title', 'Enter reset code')}
                  </h1>
                  <p className="mt-1.5 text-[15px] leading-[1.4] text-[#636366] dark:text-[#98989D]">
                    {t(
                      'auth_reset_step2_subtitle',
                      'Enter the 6-digit code sent to {email} and choose a new password',
                      { email: resetEmail.trim().toLowerCase() }
                    )}
                  </p>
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
                        resetStatus.kind === 'success'
                          ? 'text-[#0A84FF] mt-0.5 shrink-0'
                          : 'mt-0.5 shrink-0'
                      }
                    />
                    <span>{resetStatus.text}</span>
                  </div>
                )}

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
                      className="min-h-[44px] px-2 -my-2 text-[#0A84FF] font-semibold cursor-pointer bg-transparent border-0 outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded-lg"
                    >
                      {t('fill_code', 'Fill')}
                    </button>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-2 px-1">
                    <span className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]">
                      {t('verification_code_label', 'Verification code')}
                    </span>
                    <button
                      type="button"
                      disabled={isSendingResetCode}
                      onClick={handleSendResetCode}
                      className="min-h-[44px] -my-2 px-1 text-[13px] font-medium text-[#0A84FF] hover:opacity-75 disabled:opacity-45 cursor-pointer bg-transparent border-0 outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded-lg"
                    >
                      {t('resend_code', 'Resend code')}
                    </button>
                  </div>

                  <IosOtpInput
                    id="auth-reset-code"
                    value={resetCode}
                    onChange={setResetCode}
                    ariaLabel={t('verification_code_label', 'Verification code')}
                    autoFocus
                    disabled={isResettingPassword}
                  />
                </div>

                <div className={GROUPED_CARD}>
                  <div className={`${GROUPED_ROW} pe-1`}>
                    <label htmlFor="auth-reset-new-password" className="sr-only">
                      {t('new_password', 'New Password')}
                    </label>
                    <AppIcon
                      icon={Lock}
                      size="sm"
                      className="text-[#636366] dark:text-[#98989D] shrink-0"
                    />
                    <input
                      id="auth-reset-new-password"
                      type={showResetPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      enterKeyHint="next"
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder={t('at_least_8_chars', 'At least 8 characters')}
                      className={GROUPED_INPUT}
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword((v) => !v)}
                      aria-label={t('password_label', 'Password')}
                      aria-pressed={showResetPassword}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer bg-transparent border-0 outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded-lg"
                    >
                      <AppIcon icon={showResetPassword ? EyeOff : Eye} size="sm" />
                    </button>
                  </div>

                  <div className={GROUPED_ROW}>
                    <label htmlFor="auth-reset-confirm-password" className="sr-only">
                      {t('confirm_new_password', 'Confirm New Password')}
                    </label>
                    <AppIcon
                      icon={Lock}
                      size="sm"
                      className="text-[#636366] dark:text-[#98989D] shrink-0"
                    />
                    <input
                      id="auth-reset-confirm-password"
                      type={showResetPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      enterKeyHint="done"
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
              </motion.form>
            )}

            {/* ==================== TELEGRAM ONBOARDING ==================== */}
            {activeViewKey === 'telegram' && activeTelegramProfile && (
              <motion.form
                key="telegram"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: IOS_EASE }}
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
                    <AppIcon
                      icon={UserIcon}
                      size="sm"
                      className="text-[#636366] dark:text-[#98989D] shrink-0"
                    />
                    <input
                      id="tg-full-name"
                      type="text"
                      autoComplete="name"
                      enterKeyHint="next"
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
                      spellCheck={false}
                      enterKeyHint="next"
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
                      {t('date_of_birth_18', 'Date of birth')}
                    </span>
                    <span
                      className={`font-medium tabular-nums ${
                        ageValid ? 'text-[#0A84FF]' : 'text-[#D70015] dark:text-[#FF453A]'
                      }`}
                    >
                      {`Age ${calculatedAge}`}
                    </span>
                  </div>

                  <IosWheelDatePicker
                    month={birthMonth}
                    day={birthDay}
                    year={birthYear}
                    onChangeMonth={setBirthMonth}
                    onChangeDay={setBirthDay}
                    onChangeYear={setBirthYear}
                    language={language}
                    monthLabel={t('birth_month', 'Birth month')}
                    dayLabel={t('birth_day', 'Birth day')}
                    yearLabel={t('birth_year', 'Birth year')}
                  />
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
                    className="w-full min-h-[44px] text-[15px] font-medium text-[#0A84FF] hover:opacity-75 transition-opacity cursor-pointer bg-transparent border-0 outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded-lg"
                  >
                    {'Use email instead'}
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>
        </div>
      </div>
    </FullScreenScreen>
  );
};
