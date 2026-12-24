import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  Bell,
  Bookmark,
  CheckCircle2,
  ChevronRight,
  Globe,
  HelpCircle,
  Info,
  Lock,
  LogOut,
  Moon,
  Send,
  ShieldCheck,
  Trash2,
  UserCircle2,
  UserMinus,
  Users,
  Volume2,
} from 'lucide-react';
import { BackButton } from './BackButton';
import { EnmmoeLogo } from './EnmmoeLogo';
import { useBackLayer } from '../navigation/NavigationContext';
import { LanguageScreen } from './LanguageScreen';
import { AccountInformationScreen } from './AccountInformationScreen';
import { BlockedAccountsScreen } from './BlockedAccountsScreen';
import { CloseFriendsScreen } from './CloseFriendsScreen';
import { ProfilePrivacyModal } from './ProfilePrivacyModal';
import { EnmmoeFlame } from './EnmmoeFlame';
import { SocialPost, User } from '../types';
import { SUPPORTED_LANGUAGES, formatLocalizedTime, useLanguage } from '../utils/i18n';
import {
  isWithinQuietHours,
  loadQuietPrefs,
  saveQuietPrefs,
} from '../utils/streaks';
import {
  apiFetch,
  authApi,
  ensureAuthSession,
  hasAuthenticatedSession,
  socialApi,
} from '../utils/socialSync';
import { EmojiText } from './AppleEmoji';
import { INITIAL_CREATORS } from '../data/socialMockData';
import {
  Avatar,
  BottomSheet,
  Button,
  Dialog,
  EmptyState,
  IosSettingIcon,
  TextField,
  Toggle,
} from './ui';

interface SettingsViewProps {
  currentUser: User;
  creators?: User[];
  posts?: SocialPost[];
  onBack: () => void;
  onUpdateUser: (updatedFields: Partial<User>) => void;
  onToggleBlockUser?: (targetUserId: string, block: boolean) => void;
  onToggleSavePost?: (postId: string) => void;
  onDeleteAccount?: () => void;
  onOpenAuthModal?: () => void;
  onLogout?: () => void;
  onOpenEditProfile?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  creators,
  posts = [],
  onBack,
  onUpdateUser,
  onToggleBlockUser,
  onToggleSavePost,
  onDeleteAccount,
  onOpenAuthModal,
  onLogout,
}) => {
  const { language, t, isRtl } = useLanguage();

  const [activeSubScreen, setActiveSubScreen] = useState<
    'language' | 'account' | 'blocked' | 'close_friends' | null
  >(null);
  useBackLayer(activeSubScreen === 'language', () => setActiveSubScreen(null), 'settings-language');
  useBackLayer(activeSubScreen === 'account', () => setActiveSubScreen(null), 'settings-account');
  useBackLayer(activeSubScreen === 'blocked', () => setActiveSubScreen(null), 'settings-blocked');
  useBackLayer(
    activeSubScreen === 'close_friends',
    () => setActiveSubScreen(null),
    'settings-close-friends'
  );
  const [activeSubModal, setActiveSubModal] = useState<
    | null
    | 'privacy'
    | 'mute'
    | 'favourite'
    | 'delete_account'
    | 'email'
    | 'help'
    | 'about'
  >(null);

  // Help / Feedback State
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [feedbackStatus, setFeedbackStatus] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Quiet Hours & Sensory Preferences
  const [quietPrefs, setQuietPrefs] = useState(() => loadQuietPrefs());

  // Email & Verification State (always sourced from the real signed-in user)
  const [email, setEmail] = useState<string>(currentUser.email || '');
  const [isEmailVerified, setIsEmailVerified] = useState<boolean>(
    Boolean(currentUser.isEmailVerified)
  );
  const [emailInput, setEmailInput] = useState<string>(currentUser.email || '');
  const [isEditingEmail, setIsEditingEmail] = useState<boolean>(false);
  const [verificationCode, setVerificationCode] = useState<string>('');
  const [isSendingCode, setIsSendingCode] = useState<boolean>(false);
  const [isVerifyingCode, setIsVerifyingCode] = useState<boolean>(false);
  const [codeSentSuccess, setCodeSentSuccess] = useState<boolean>(false);
  const [codeSentForEmail, setCodeSentForEmail] = useState<string | null>(null);
  const [codeSentViaRelay, setCodeSentViaRelay] = useState<boolean>(false);
  const [resendCooldown, setResendCooldown] = useState<number>(0);
  const [devPreviewCode, setDevPreviewCode] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);

  // Email messaging
  const [messageSubject, setMessageSubject] = useState<string>('Account Activity Update');
  const [messageBody, setMessageBody] = useState<string>(
    'Hello! This is a notification dispatched from your enmmoe settings.'
  );
  const [isSendingMessage, setIsSendingMessage] = useState<boolean>(false);
  const [emailLogs, setEmailLogs] = useState<
    Array<{
      id: string;
      email: string;
      subject: string;
      message: string;
      timestamp: number;
      status: 'delivered' | 'sent';
    }>
  >([]);

  const [muteMessages, setMuteMessages] = useState<boolean>(() => {
    try {
      return localStorage.getItem('enmmoe_mute_messages') === 'true';
    } catch {
      return false;
    }
  });
  const [muteNotifications, setMuteNotifications] = useState<boolean>(() => {
    try {
      return localStorage.getItem('enmmoe_mute_notifs') === 'true';
    } catch {
      return false;
    }
  });
  const [mutedUserIds, setMutedUserIds] = useState<string[]>(
    currentUser.mutedUserIds || []
  );

  useEffect(() => {
    const nextEmail = (currentUser.email || '').trim();
    setEmail(nextEmail);
    setEmailInput(nextEmail);
    setIsEmailVerified(Boolean(currentUser.isEmailVerified));
    setMutedUserIds(currentUser.mutedUserIds || []);
    setQuietPrefs((prev) => ({
      ...prev,
      quietHoursEnabled: currentUser.quietHoursEnabled ?? prev.quietHoursEnabled,
      quietHoursStart: currentUser.quietHoursStart ?? prev.quietHoursStart,
      quietHoursEnd: currentUser.quietHoursEnd ?? prev.quietHoursEnd,
      readingStreakNotifs: currentUser.readingStreakNotifs ?? prev.readingStreakNotifs,
      chatStreakNotifs: currentUser.chatStreakNotifs ?? prev.chatStreakNotifs,
      soundEffectsEnabled: currentUser.soundEffectsEnabled ?? prev.soundEffectsEnabled,
      hapticsEnabled: currentUser.hapticsEnabled ?? prev.hapticsEnabled,
      reduceMotion: currentUser.reduceMotion ?? prev.reduceMotion,
      reduceTransparency: currentUser.reduceTransparency ?? prev.reduceTransparency,
      showStreakBadges: currentUser.showStreakBadges ?? prev.showStreakBadges,
      textSize: currentUser.textSize ?? prev.textSize ?? 'default',
    }));
  }, [currentUser]);

  const updateQuietAndSensory = (partial: Partial<typeof quietPrefs>) => {
    const next = saveQuietPrefs(partial);
    setQuietPrefs(next);
    onUpdateUser(partial);
  };

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const fetchEmailLogs = async (targetEmail?: string) => {
    const e = (targetEmail || email || '').trim().toLowerCase();
    if (!e) return;
    if (!hasAuthenticatedSession()) return;
    try {
      await ensureAuthSession(currentUser.id);
      const res = await apiFetch(`/api/email/logs?email=${encodeURIComponent(e)}`, {
        suppressSessionExpired: true,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && Array.isArray(data.logs)) {
        setEmailLogs(data.logs);
      }
    } catch {
      // ignore network error
    }
  };

  useEffect(() => {
    if (activeSubModal === 'email') {
      setEmailError(null);
      setEmailStatus(null);
      fetchEmailLogs(email);
    }
    if (activeSubModal === 'help') {
      setFeedbackStatus(null);
    }
  }, [activeSubModal]);

  // Hydrate the authenticated user's own email & verification status from /api/auth/me
  useEffect(() => {
    if (
      (activeSubScreen !== 'account' && activeSubModal !== 'email') ||
      !hasAuthenticatedSession()
    ) {
      return;
    }
    let cancelled = false;
    authApi
      .me()
      .then((res) => {
        if (cancelled) return;
        if (!res?.success || res.user?.id !== currentUser.id) return;
        const authEmail = typeof res.user.email === 'string' ? res.user.email.trim() : '';
        const authVerified =
          typeof res.user.isEmailVerified === 'boolean' ? res.user.isEmailVerified : undefined;
        const updates: Partial<User> = {};
        if (authEmail && authEmail !== currentUser.email) {
          setEmail(authEmail);
          setEmailInput((prev) => (isEditingEmail ? prev : authEmail));
          updates.email = authEmail;
        }
        if (authVerified !== undefined && authVerified !== Boolean(currentUser.isEmailVerified)) {
          setIsEmailVerified(authVerified);
          updates.isEmailVerified = authVerified;
        }
        if (Object.keys(updates).length > 0) {
          onUpdateUser(updates);
        }
      })
      .catch(() => {
        // ignore if session expired or unavailable
      });
    return () => {
      cancelled = true;
    };
  }, [activeSubScreen, activeSubModal, currentUser.id]);

  const handleSendVerificationCode = async (targetEmail?: string) => {
    if (isSendingCode) return;
    const toVerify = (targetEmail || emailInput || email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toVerify)) {
      setEmailError('Please enter a valid email address');
      return;
    }
    if (codeSentSuccess && codeSentForEmail === toVerify && resendCooldown > 0) {
      return;
    }
    setEmailError(null);
    setEmailStatus(null);
    setIsSendingCode(true);
    try {
      await ensureAuthSession(currentUser.id);
      const res = await apiFetch('/api/email/send-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: toVerify,
          userName: currentUser.name,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setEmailError(data?.error || `Failed to send verification code (${res.status})`);
        return;
      }

      const deliveredViaRelay = data.smtpSent === true;
      const previewCode = typeof data.previewCode === 'string' ? data.previewCode : null;

      if (!deliveredViaRelay && !previewCode) {
        setCodeSentSuccess(false);
        setCodeSentForEmail(null);
        setCodeSentViaRelay(false);
        setEmailError('Email delivery failed. Please try again later.');
        return;
      }

      setEmailInput(toVerify);
      setCodeSentForEmail(toVerify);
      setCodeSentViaRelay(deliveredViaRelay);
      setCodeSentSuccess(true);
      setVerificationCode('');
      setResendCooldown(60);
      setDevPreviewCode(previewCode);
      setEmailStatus(
        deliveredViaRelay
          ? `Verification code sent to ${toVerify}`
          : `Preview mode: code generated for ${toVerify} (no email sent)`
      );
    } catch {
      setEmailError('Network error while sending verification code');
    } finally {
      setIsSendingCode(false);
    }
  };

  const handleVerifyCode = async () => {
    if (isVerifyingCode) return;
    const cleanCode = verificationCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setEmailError('Please enter the 6-digit verification code');
      return;
    }
    const targetEmail = (codeSentForEmail || emailInput || email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      setEmailError('Please enter a valid email address');
      return;
    }
    setEmailError(null);
    setEmailStatus(null);
    setIsVerifyingCode(true);
    try {
      const res = await apiFetch('/api/email/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          code: cleanCode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success && data?.isVerified === true) {
        const verifiedEmail =
          typeof data.email === 'string' && data.email.trim()
            ? data.email.trim().toLowerCase()
            : targetEmail;
        setEmail(verifiedEmail);
        setEmailInput(verifiedEmail);
        setIsEmailVerified(true);
        setCodeSentSuccess(false);
        setCodeSentForEmail(null);
        setCodeSentViaRelay(false);
        setVerificationCode('');
        setDevPreviewCode(null);
        setIsEditingEmail(false);
        onUpdateUser({ email: verifiedEmail, isEmailVerified: true });
        setEmailStatus('Email verified');
        fetchEmailLogs(verifiedEmail);
      } else {
        setEmailError(data?.error || 'Invalid or expired code');
      }
    } catch {
      setEmailError('Verification failed. Please try again.');
    } finally {
      setIsVerifyingCode(false);
    }
  };

  const handleSendMessageToEmail = async () => {
    if (isSendingMessage) return;
    const targetEmail = (email || emailInput || '').trim().toLowerCase();
    if (!targetEmail || !messageSubject.trim() || !messageBody.trim()) {
      setEmailError('Please fill in email, subject, and message');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      setEmailError('Please enter a valid email address');
      return;
    }
    setEmailError(null);
    setEmailStatus(null);
    setIsSendingMessage(true);
    try {
      await ensureAuthSession(currentUser.id);
      const res = await apiFetch('/api/email/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          subject: messageSubject.trim(),
          message: messageBody.trim(),
          userName: currentUser.name,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setEmailError(data?.error || `Failed to dispatch email (${res.status})`);
        return;
      }
      if (data.smtpSent === true) {
        setEmailStatus(`Email sent to ${targetEmail}`);
        fetchEmailLogs(targetEmail);
      } else {
        setEmailError(
          'Email was not delivered by the mail relay. Check the relay status and try again.'
        );
      }
    } catch {
      setEmailError('Network error while sending email');
    } finally {
      setIsSendingMessage(false);
    }
  };

  const currentLangObj = SUPPORTED_LANGUAGES.find((l) => l.code === language);
  const currentLangLabel = currentLangObj ? currentLangObj.nativeName : 'English';
  const isDark = currentUser.theme === 'dark';

  const creatorsList = creators && creators.length > 0 ? creators : INITIAL_CREATORS;
  const mutedUsers = creatorsList.filter((c) => mutedUserIds.includes(c.id));
  const blockedCount = new Set(currentUser.blockedUserIds || []).size;
  const closeFriendsCount = new Set(currentUser.closeFriendIds || []).size;
  const savedSet = new Set(currentUser.savedPostIds || []);
  const favouritePosts: SocialPost[] = (posts || []).filter(
    (p) => Boolean(p.isSaved) || savedSet.has(p.id)
  );

  const handleUnblockUser = (targetUserId: string) => {
    if (onToggleBlockUser) {
      onToggleBlockUser(targetUserId, false);
      return;
    }
    const nextBlocked = (currentUser.blockedUserIds || []).filter((id) => id !== targetUserId);
    onUpdateUser({ blockedUserIds: nextBlocked });
    socialApi.toggleBlockUser(currentUser.id, targetUserId, false).catch(() => {});
  };

  if (activeSubScreen === 'language') {
    return (
      <LanguageScreen
        onBack={() => setActiveSubScreen(null)}
        theme={isDark ? 'dark' : 'light'}
      />
    );
  }

  return (
    <div
      id="settings-view-container"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="w-full min-h-full overflow-x-hidden bg-[#F2F2F7] dark:bg-black text-black dark:text-white select-none"
    >
      {activeSubScreen === 'account' ? (
        <AccountInformationScreen
          currentUser={currentUser}
          email={email}
          isEmailVerified={isEmailVerified}
          onBack={() => setActiveSubScreen(null)}
          onOpenEmailSheet={() => setActiveSubModal('email')}
        />
      ) : activeSubScreen === 'blocked' ? (
        <BlockedAccountsScreen
          currentUser={currentUser}
          creators={creatorsList}
          onBack={() => setActiveSubScreen(null)}
          onUnblock={handleUnblockUser}
        />
      ) : activeSubScreen === 'close_friends' ? (
        <CloseFriendsScreen
          currentUser={currentUser}
          creators={creatorsList}
          onBack={() => setActiveSubScreen(null)}
          onUpdateCloseFriends={(closeFriendIds) => onUpdateUser({ closeFriendIds })}
        />
      ) : (
        <>
          {/* Navigation Bar */}
          <header className="sticky top-0 z-30 bg-white/92 dark:bg-[#1C1C1E]/92 backdrop-blur-2xl pt-safe border-b border-black/[0.06] dark:border-white/[0.08]">
            <div className="max-w-2xl mx-auto h-12 px-4 flex items-center justify-between gap-2">
              <div className="min-w-[76px] shrink-0 flex items-center justify-start">
                <BackButton id="settings-back-btn" onClick={onBack} />
              </div>

              <h1 className="text-[17px] font-semibold tracking-tight truncate text-center">
                {t('settings_title', 'Settings')}
              </h1>

              <div className="min-w-[76px] shrink-0" />
            </div>
          </header>

          {/* Full-width compact continuous Settings list */}
          <main className="w-full max-w-2xl mx-auto pb-12">
            <div className="w-full bg-white dark:bg-[#1C1C1E] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              <button
                id="settings-item-account"
                type="button"
                onClick={() => setActiveSubScreen('account')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={UserCircle2} bg="#0A84FF" />
                  <span className="text-[17px] truncate">{t('settings_account', 'Account')}</span>
                </div>
                <ChevronRight className="w-4 h-4 text-[#C7C7CC] shrink-0 rtl:rotate-180" />
              </button>

              <button
                id="settings-item-privacy"
                type="button"
                onClick={() => setActiveSubModal('privacy')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Lock} bg="#30B0C7" />
                  <span className="text-[17px] truncate">{t('profile_privacy', 'Profile Privacy')}</span>
                </div>
                <ChevronRight className="w-4 h-4 text-[#C7C7CC] shrink-0 rtl:rotate-180" />
              </button>

              <button
                id="settings-item-close-friends"
                type="button"
                onClick={() => setActiveSubScreen('close_friends')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Users} bg="#FF9500" />
                  <span className="text-[17px] truncate">{t('close_friends', 'Close Friends')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {closeFriendsCount > 0 && (
                    <span className="text-[15px] text-[#8E8E93] tabular-nums">
                      {closeFriendsCount}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-[#C7C7CC] rtl:rotate-180" />
                </div>
              </button>

              <button
                id="settings-item-blocked"
                type="button"
                onClick={() => setActiveSubScreen('blocked')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={UserMinus} bg="#FF3B30" />
                  <span className="text-[17px] truncate">{t('blocked', 'Blocked')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {blockedCount > 0 && (
                    <span className="text-[15px] text-[#8E8E93] tabular-nums">
                      {blockedCount}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-[#C7C7CC] rtl:rotate-180" />
                </div>
              </button>

              <div className="min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Moon} bg="#5856D6" />
                  <span className="text-[17px] truncate">{t('dark_appearance', 'Dark Appearance')}</span>
                </div>
                <Toggle
                  checked={isDark}
                  onChange={(val) => onUpdateUser({ theme: val ? 'dark' : 'light' })}
                  ariaLabel={t('dark_appearance', 'Toggle dark appearance')}
                />
              </div>

              <button
                id="settings-item-language"
                type="button"
                onClick={() => setActiveSubScreen('language')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Globe} bg="#0A84FF" />
                  <span className="text-[17px] truncate">{t('settings_language', 'Language')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] text-[#8E8E93] truncate max-w-[110px]">{currentLangLabel}</span>
                  <ChevronRight className="w-4 h-4 text-[#C7C7CC] rtl:rotate-180" />
                </div>
              </button>

              <div className="min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Volume2} bg="#FF2D55" />
                  <span className="text-[17px] truncate">{t('sound_effects', 'Sound Effects')}</span>
                </div>
                <Toggle
                  checked={quietPrefs.soundEffectsEnabled}
                  onChange={(val) => updateQuietAndSensory({ soundEffectsEnabled: val })}
                  ariaLabel={t('sound_effects', 'Toggle sound effects')}
                />
              </div>

              <button
                id="settings-item-mute"
                type="button"
                onClick={() => setActiveSubModal('mute')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Bell} bg="#FF3B30" />
                  <span className="text-[17px] truncate">{t('notifications_mute', 'Mute')}</span>
                </div>
                <ChevronRight className="w-4 h-4 text-[#C7C7CC] shrink-0 rtl:rotate-180" />
              </button>

              <button
                id="settings-item-favourite"
                type="button"
                onClick={() => setActiveSubModal('favourite')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Bookmark} bg="#0A84FF" />
                  <span className="text-[17px] truncate">{t('saved_items', 'Saved Items')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] text-[#8E8E93] tabular-nums">
                    {favouritePosts.length}
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#C7C7CC] rtl:rotate-180" />
                </div>
              </button>

              <button
                id="settings-item-help"
                type="button"
                onClick={() => setActiveSubModal('help')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={HelpCircle} bg="#0A84FF" />
                  <span className="text-[17px] truncate">{t('help_feedback', 'Help')}</span>
                </div>
                <ChevronRight className="w-4 h-4 text-[#C7C7CC] shrink-0 rtl:rotate-180" />
              </button>

              <button
                id="settings-item-about"
                type="button"
                onClick={() => setActiveSubModal('about')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Info} bg="#8E8E93" />
                  <span className="text-[17px] truncate">{t('about_enmmoe', 'About enmmoe')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] text-[#8E8E93]">v2.0</span>
                  <ChevronRight className="w-4 h-4 text-[#C7C7CC] rtl:rotate-180" />
                </div>
              </button>

              {onOpenAuthModal && (
                <button
                  id="settings-item-switch-account"
                  type="button"
                  onClick={onOpenAuthModal}
                  className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IosSettingIcon icon={UserCircle2} bg="#0A84FF" />
                    <span className="text-[17px] text-[#0A84FF] font-medium truncate">
                      {t('logout_switch', 'Switch Account')}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#C7C7CC] shrink-0 rtl:rotate-180" />
                </button>
              )}

              {onLogout && (
                <button
                  id="settings-item-logout"
                  type="button"
                  onClick={onLogout}
                  className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IosSettingIcon icon={LogOut} bg="#FF9500" />
                    <span className="text-[17px] text-[#FF9500] font-medium truncate">
                      {t('log_out', 'Log Out')}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#C7C7CC] shrink-0 rtl:rotate-180" />
                </button>
              )}

              <button
                id="settings-item-delete-account"
                type="button"
                onClick={() => setActiveSubModal('delete_account')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Trash2} bg="#FF3B30" />
                  <span className="text-[17px] font-medium text-[#FF3B30] dark:text-[#FF453A] truncate">
                    {t('delete_account', 'Delete Account')}
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-[#C7C7CC] shrink-0 rtl:rotate-180" />
              </button>
            </div>
          </main>
        </>
      )}

      {/* Email Verification & Messaging Sheet (opened from Account Information) */}
      <BottomSheet
        isOpen={activeSubModal === 'email'}
        onClose={() => {
          setActiveSubModal(null);
          setIsEditingEmail(false);
          setEmailError(null);
          setEmailStatus(null);
        }}
        title={t('email_and_verification', 'Email & Verification')}
      >
        <div className="p-4 space-y-4">
          {emailError && (
            <div className="p-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/25 dark:border-white/25 text-black dark:text-white text-[14px] font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{emailError}</span>
            </div>
          )}
          {emailStatus && (
            <p className="px-1 text-[13px] font-medium text-[#0A84FF] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{emailStatus}</span>
            </p>
          )}

          <div className="p-4 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#8E8E93] uppercase">
                Linked Email
              </span>
              <span
                className={`text-[13px] font-semibold ${
                  isEmailVerified
                    ? 'text-[#0A84FF]'
                    : 'text-[#8E8E93]'
                }`}
              >
                {isEmailVerified ? 'Verified' : 'Unverified'}
              </span>
            </div>

            {isEmailVerified && !isEditingEmail ? (
              <div className="flex items-center justify-between gap-3">
                <p className="text-[16px] font-medium truncate">{email}</p>
                <Button
                  id="email-change-btn"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setIsEditingEmail(true);
                    setCodeSentSuccess(false);
                    setCodeSentForEmail(null);
                    setCodeSentViaRelay(false);
                    setVerificationCode('');
                    setDevPreviewCode(null);
                    setEmailError(null);
                    setEmailStatus(null);
                  }}
                  className="bg-white dark:bg-[#1C1C1E]"
                >
                  Change
                </Button>
              </div>
            ) : (() => {
              const normalizedEmailInput = emailInput.trim().toLowerCase();
              const isCodeActiveForInput =
                codeSentSuccess && codeSentForEmail === normalizedEmailInput;
              const isSendDisabled =
                isSendingCode ||
                !normalizedEmailInput ||
                (isCodeActiveForInput && resendCooldown > 0);
              return (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <TextField
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={emailInput}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setEmailInput(nextVal);
                        if (
                          codeSentForEmail &&
                          nextVal.trim().toLowerCase() !== codeSentForEmail
                        ) {
                          setCodeSentSuccess(false);
                          setCodeSentForEmail(null);
                          setCodeSentViaRelay(false);
                          setVerificationCode('');
                          setDevPreviewCode(null);
                        }
                        if (emailError) setEmailError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !isSendDisabled) {
                          e.preventDefault();
                          handleSendVerificationCode(emailInput);
                        }
                      }}
                      placeholder={t('email_placeholder_example', 'name@example.com')}
                    />
                    <Button
                      id="email-send-verification-btn"
                      variant="primary"
                      size="md"
                      loading={isSendingCode}
                      disabled={isSendDisabled}
                      onClick={() => handleSendVerificationCode(emailInput)}
                    >
                      {isCodeActiveForInput
                        ? resendCooldown > 0
                          ? `${resendCooldown}s`
                          : 'Resend'
                        : 'Send'}
                    </Button>
                  </div>

                  {isEditingEmail && isEmailVerified && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingEmail(false);
                          setEmailInput(email);
                          setCodeSentSuccess(false);
                          setCodeSentForEmail(null);
                          setCodeSentViaRelay(false);
                          setVerificationCode('');
                          setDevPreviewCode(null);
                          setEmailError(null);
                          setEmailStatus(null);
                        }}
                        className="text-[13px] font-medium text-[#8E8E93] hover:text-black dark:hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {isCodeActiveForInput && (
                    <div className="space-y-2.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                      {!codeSentViaRelay && devPreviewCode && (
                        <div className="p-2.5 rounded-xl bg-white dark:bg-[#1C1C1E] flex items-center justify-between text-[13px]">
                          <span className="flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-[#0A84FF]" />
                            Preview code (no email sent): <strong className="tabular-nums">{devPreviewCode}</strong>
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

                      <div className="flex gap-2">
                        <TextField
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          value={verificationCode}
                          onChange={(e) => {
                            setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                            if (emailError) setEmailError(null);
                          }}
                          onKeyDown={(e) => {
                            if (
                              e.key === 'Enter' &&
                              !isVerifyingCode &&
                              verificationCode.trim().length === 6
                            ) {
                              e.preventDefault();
                              handleVerifyCode();
                            }
                          }}
                          placeholder={t('six_digit_code', '6-digit code')}
                        />
                        <Button
                          id="email-verify-code-btn"
                          variant="primary"
                          size="md"
                          loading={isVerifyingCode}
                          disabled={isVerifyingCode || verificationCode.trim().length !== 6}
                          onClick={handleVerifyCode}
                        >
                          Verify
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Dispatch Message to Email */}
          <div className="p-4 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] space-y-3">
            <p className="text-[13px] font-semibold text-[#8E8E93] uppercase">
              Send Notification Email
            </p>
            <TextField
              value={messageSubject}
              onChange={(e) => setMessageSubject(e.target.value)}
              placeholder={t('subject', 'Subject')}
            />
            <textarea
              rows={3}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              placeholder={t('message_body_placeholder', 'Message body...')}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1C1C1E] text-[15px] border border-black/[0.06] dark:border-white/[0.08] focus:border-[#0A84FF] resize-none outline-none"
            />
            <Button
              id="email-send-message-btn"
              variant="primary"
              size="md"
              fullWidth
              loading={isSendingMessage}
              disabled={
                isSendingMessage ||
                !(email || emailInput).trim() ||
                !messageSubject.trim() ||
                !messageBody.trim()
              }
              leftIcon={<Send className="w-4 h-4" />}
              onClick={handleSendMessageToEmail}
            >
              Send Email
            </Button>

            {emailLogs.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[12px] font-semibold text-[#8E8E93]">{t('recent_logs', 'Recent Logs')}</p>
                {emailLogs.slice(0, 3).map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-white dark:bg-[#1C1C1E] text-[13px]"
                  >
                    <p className="font-semibold truncate">{log.subject}</p>
                    <p className="text-[#8E8E93] text-[12px]">
                      {formatLocalizedTime(log.timestamp, language)} · {log.status}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </BottomSheet>

      {/* Mute Sheet (Messages & Push Alerts only — no calls) */}
      <BottomSheet
        isOpen={activeSubModal === 'mute'}
        onClose={() => setActiveSubModal(null)}
        title={t('notifications_mute', 'Mute')}
      >
        <div className="p-4 space-y-4">
          <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            <div className="p-3.5 flex items-center justify-between">
              <span className="text-[16px]">{t('mute_messages', 'Mute Direct Messages')}</span>
              <Toggle
                checked={muteMessages}
                onChange={(v) => {
                  setMuteMessages(v);
                  try {
                    localStorage.setItem('enmmoe_mute_messages', String(v));
                    window.dispatchEvent(new Event('enmmoe:notif-prefs-changed'));
                  } catch {}
                }}
              />
            </div>
            <div className="p-3.5 flex items-center justify-between">
              <span className="text-[16px]">{t('pause_push_alerts', 'Pause Push Alerts')}</span>
              <Toggle
                checked={muteNotifications}
                onChange={(v) => {
                  setMuteNotifications(v);
                  try {
                    localStorage.setItem('enmmoe_mute_notifs', String(v));
                    window.dispatchEvent(new Event('enmmoe:notif-prefs-changed'));
                  } catch {}
                }}
              />
            </div>
          </div>

          {/* Quiet Hours Schedule */}
          <div className="space-y-2">
            <p className="text-[13px] font-medium text-[#8E8E93] uppercase px-1">
              {t('quiet_hours', 'Quiet Hours')}
            </p>
            <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[16px] font-medium">{t('enable_quiet_hours', 'Enable Quiet Hours')}</p>
                  <p className="text-[12px] text-[#8E8E93]">
                    {quietPrefs.quietHoursEnabled && isWithinQuietHours(quietPrefs)
                      ? 'Active now — alerts and chimes silenced'
                      : 'Silence alert chimes & streak popups during rest hours'}
                  </p>
                </div>
                <Toggle
                  checked={quietPrefs.quietHoursEnabled}
                  onChange={(v) => updateQuietAndSensory({ quietHoursEnabled: v })}
                  ariaLabel="Enable Quiet Hours"
                />
              </div>
              {quietPrefs.quietHoursEnabled && (
                <div className="p-3.5 grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[12px] text-[#8E8E93] block">{t('start_label', 'Start')}</span>
                    <input
                      type="time"
                      aria-label={t('quiet_hours_start_time', 'Quiet Hours start time')}
                      value={quietPrefs.quietHoursStart}
                      onChange={(e) =>
                        updateQuietAndSensory({ quietHoursStart: e.target.value || '22:00' })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1C1C1E] text-[15px] text-black dark:text-white outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[12px] text-[#8E8E93] block">{t('end_label', 'End')}</span>
                    <input
                      type="time"
                      aria-label={t('quiet_hours_end_time', 'Quiet Hours end time')}
                      value={quietPrefs.quietHoursEnd}
                      onChange={(e) =>
                        updateQuietAndSensory({ quietHoursEnd: e.target.value || '07:00' })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1C1C1E] text-[15px] text-black dark:text-white outline-none"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* Streak Notifications */}
          <div className="space-y-2">
            <p className="text-[13px] font-medium text-[#8E8E93] uppercase px-1 flex items-center gap-1.5">
              <EnmmoeFlame status="active" size="xs" />
              <span>{t('streak_notifications', 'Streak Notifications')}</span>
            </p>
            <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              <div className="p-3.5 flex items-center justify-between">
                <span className="text-[16px]">{t('show_streak_badges', 'Show Streak Badges')}</span>
                <Toggle
                  checked={quietPrefs.showStreakBadges}
                  onChange={(v) => updateQuietAndSensory({ showStreakBadges: v })}
                  ariaLabel={t('show_streak_badges', 'Show Streak Badges')}
                />
              </div>
              <div className="p-3.5 flex items-center justify-between">
                <span className="text-[16px]">{t('chat_streak_alerts', 'Chat Streak Alerts')}</span>
                <Toggle
                  checked={quietPrefs.chatStreakNotifs}
                  onChange={(v) => updateQuietAndSensory({ chatStreakNotifs: v })}
                  ariaLabel={t('chat_streak_alerts', 'Chat Streak Alerts')}
                />
              </div>
            </div>
          </div>

          {mutedUsers.length > 0 && (
            <div className="space-y-2">
              <p className="text-[13px] font-medium text-[#8E8E93] uppercase px-1">
                Muted Accounts
              </p>
              {mutedUsers.map((u) => (
                <div
                  key={u.id}
                  className="p-3 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <Avatar src={u.avatar} name={u.name} size="sm" />
                    <span className="text-[15px] font-medium">{u.name}</span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const next = mutedUserIds.filter((id) => id !== u.id);
                      setMutedUserIds(next);
                      onUpdateUser({ mutedUserIds: next });
                    }}
                  >
                    Unmute
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Favourites Sheet */}
      <BottomSheet
        isOpen={activeSubModal === 'favourite'}
        onClose={() => setActiveSubModal(null)}
        title={t('saved_items', 'Saved Items')}
      >
        <div className="p-4">
          {favouritePosts.length === 0 ? (
            <EmptyState
              icon={<Bookmark className="w-6 h-6" />}
              title={t('no_saved_yet', 'No saved items')}
              description="Posts and series you bookmark appear here."
            />
          ) : (
            <div className="space-y-2.5">
              {favouritePosts.map((post) => (
                <div
                  key={post.id}
                  className="p-3.5 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold truncate">{post.authorName}</p>
                    <p className="text-[13px] text-[#8E8E93] line-clamp-1"><EmojiText text={post.content} /></p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      if (onToggleSavePost) {
                        onToggleSavePost(post.id);
                      } else {
                        const next = (currentUser.savedPostIds || []).filter(
                          (id) => id !== post.id
                        );
                        onUpdateUser({ savedPostIds: next });
                      }
                    }}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Help & Feedback Sheet */}
      <BottomSheet
        isOpen={activeSubModal === 'help'}
        onClose={() => {
          setActiveSubModal(null);
          setFeedbackStatus(null);
        }}
        title={t('help_feedback', 'Help')}
      >
        <div className="p-4 space-y-4">
          <div className="p-3.5 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] space-y-2 text-[14px] text-[#8E8E93]">
            <p className="font-semibold text-black dark:text-white text-[15px]">
              Reading &amp; Community Guide
            </p>
            <p>
              Tap any series card on Home or Search to browse episodes, adjust reader preferences,
              and leave episode comments.
            </p>
          </div>
          <textarea
            rows={4}
            value={feedbackMessage}
            onChange={(e) => {
              setFeedbackMessage(e.target.value);
              if (feedbackStatus) setFeedbackStatus(null);
            }}
            placeholder={t('feedback_placeholder', 'Share a suggestion or report an issue with enmmoe...')}
            className="w-full p-3.5 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[15px] text-black dark:text-white placeholder:text-[#8E8E93] outline-none focus:ring-2 focus:ring-[#0A84FF]/25 resize-none"
          />
          {feedbackStatus && (
            <p
              className={`px-1 text-[13px] font-medium ${
                feedbackStatus.kind === 'success'
                  ? 'text-[#0A84FF]'
                  : 'text-[#FF3B30] dark:text-[#FF453A]'
              }`}
            >
              {feedbackStatus.text}
            </p>
          )}
          <Button
            variant="primary"
            size="md"
            fullWidth
            loading={isSubmittingFeedback}
            disabled={!feedbackMessage.trim() || isSubmittingFeedback}
            onClick={async () => {
              const notes = feedbackMessage.trim();
              if (!notes) return;
              setIsSubmittingFeedback(true);
              setFeedbackStatus(null);
              try {
                await socialApi.submitReport({
                  reporterId: currentUser.id,
                  targetType: 'app',
                  targetId: 'settings-feedback',
                  reason: 'other',
                  notes,
                });
                setFeedbackMessage('');
                setFeedbackStatus({ kind: 'success', text: 'Thank you for your feedback.' });
              } catch {
                setFeedbackStatus({
                  kind: 'error',
                  text: 'Could not submit feedback right now.',
                });
              } finally {
                setIsSubmittingFeedback(false);
              }
            }}
          >
            {t('submit_feedback', 'Submit Feedback')}
          </Button>
        </div>
      </BottomSheet>

      {/* About enmmoe Sheet */}
      <BottomSheet
        isOpen={activeSubModal === 'about'}
        onClose={() => setActiveSubModal(null)}
        title={t('about_enmmoe', 'About enmmoe')}
      >
        <div className="p-4 space-y-4 text-center">
          <div className="pt-1 flex justify-center">
            <EnmmoeLogo height={36} ariaLabel="enmmoe" />
          </div>
          <p className="text-[14px] text-[#8E8E93]">
            Version 2.0 · Webtoon, Novel &amp; Community Platform
          </p>
          <div className="p-4 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] divide-y divide-black/[0.06] dark:divide-white/[0.08] text-left text-[15px]">
            <div className="py-2.5 flex justify-between">
              <span className="text-[#8E8E93]">{t('interface_label', 'Interface')}</span>
              <span className="font-medium">iOS Design System</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-[#8E8E93]">{t('settings_account', 'Account')}</span>
              <span className="font-medium">@{currentUser.username}</span>
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Profile Privacy Modal (reused existing component) */}
      <ProfilePrivacyModal
        isOpen={activeSubModal === 'privacy'}
        onClose={() => setActiveSubModal(null)}
        currentUser={currentUser}
        onUpdatePrivacy={(settings) => onUpdateUser(settings)}
      />

      {/* Delete Account Dialog */}
      <Dialog
        isOpen={activeSubModal === 'delete_account'}
        onClose={() => setActiveSubModal(null)}
        title={t('delete_account', 'Delete Account?')}
        description="This action permanently clears your local account profile, reading history, and session preferences."
        confirmLabel={t('delete', 'Delete')}
        destructive
        onConfirm={() => {
          setActiveSubModal(null);
          if (onDeleteAccount) {
            onDeleteAccount();
          } else {
            if (onOpenAuthModal) onOpenAuthModal();
            else onBack();
          }
        }}
      />
    </div>
  );
};
