import React, { useState, useEffect, useRef } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BookOpen,
  Bookmark,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  Globe,
  HelpCircle,
  Info,
  KeyRound,
  Lock,
  LogOut,
  MonitorSmartphone,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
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
import { NotificationPreferences, SocialPost, User } from '../types';
import { SUPPORTED_LANGUAGES, formatLocalizedTime, useLanguage } from '../utils/i18n';
import { setActiveImageQualityTier } from '../utils/imagekit';
import {
  TEXT_SIZE_OPTIONS,
  TextSizeOption,
  applyTextSizeToDocument,
  isWithinQuietHours,
  loadMediaPrefs,
  loadNotificationPrefs,
  loadQuietPrefs,
  saveMediaPrefs,
  saveNotificationPrefs,
  saveQuietPrefs,
} from '../utils/streaks';
import {
  IS_PRODUCTION_BUILD,
  apiFetch,
  authApi,
  ensureAuthSession,
  hasAuthenticatedSession,
  socialApi,
} from '../utils/socialSync';
import { fetchStudioStatus } from '../utils/adminCatalogApi';
import { EmojiText } from './AppleEmoji';
import { INITIAL_CREATORS } from '../data/socialMockData';
import {
  AppIcon,
  Avatar,
  Button,
  Dialog,
  EdgeSwipeBack,
  EmptyState,
  FullScreenScreen,
  InsetGroupedSection,
  IosLargeTitle,
  IosNavHeader,
  IosSettingIcon,
  SegmentedControl,
  TextField,
  Toggle,
  useNearestScrollScrolled,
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
  onPermanentAccountDeleted?: () => void;
  onOpenAuthModal?: () => void;
  onOpenAccountSwitcher?: () => void;
  onLogout?: () => void;
  onOpenEditProfile?: () => void;
  onOpenStudio?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = React.memo(({
  currentUser,
  creators,
  posts = [],
  onBack,
  onUpdateUser,
  onToggleBlockUser,
  onToggleSavePost,
  onDeleteAccount,
  onPermanentAccountDeleted,
  onOpenAuthModal,
  onOpenAccountSwitcher,
  onLogout,
  onOpenStudio,
}) => {
  const { language, t, isRtl } = useLanguage();
  const [studioAuthorized, setStudioAuthorized] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setStudioAuthorized(false);
    if (!onOpenStudio || !hasAuthenticatedSession()) return;
    let cancelled = false;
    fetchStudioStatus({ suppressSessionExpired: true })
      .then((res) => {
        if (!cancelled) setStudioAuthorized(Boolean(res.authorized));
      })
      .catch(() => {
        if (!cancelled) setStudioAuthorized(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser.id, onOpenStudio]);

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
    | 'appearance'
    | 'media'
    | 'security'
    | 'sessions'
    | 'mute'
    | 'favourite'
    | 'delete_account'
    | 'permanent_delete'
    | 'email'
    | 'help'
    | 'about'
  >(null);
  useBackLayer(Boolean(activeSubModal), () => setActiveSubModal(null), 'settings-submodal');

  // Help / Feedback State
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [feedbackStatus, setFeedbackStatus] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Quiet Hours, Sensory, Notification & Media Preferences
  const [quietPrefs, setQuietPrefs] = useState(() => loadQuietPrefs());
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(() =>
    loadNotificationPrefs()
  );
  const [mediaPrefs, setMediaPrefs] = useState(() => loadMediaPrefs());

  // Password Change State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Active Sessions State
  const [sessionsList, setSessionsList] = useState<
    Array<{
      sessionId: string;
      deviceLabel: string;
      issuedAt: number;
      lastSeenAt: number;
      expiresAt: number;
      isCurrent: boolean;
    }>
  >([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);

  // Permanent Account Deletion State
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [showPermanentDeleteDialog, setShowPermanentDeleteDialog] = useState(false);

  // Email & Verification State (always sourced from the real signed-in user)
  const [email, setEmail] = useState<string>(currentUser.email || '');
  const [isEmailVerified, setIsEmailVerified] = useState<boolean>(
    Boolean(currentUser.isEmailVerified)
  );
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);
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
    if (currentUser.notificationPrefs) {
      setNotifPrefs((prev) => ({ ...prev, ...currentUser.notificationPrefs }));
    }
    if (currentUser.mediaPrefs) {
      setMediaPrefs((prev) => ({ ...prev, ...currentUser.mediaPrefs }));
    }
  }, [currentUser]);

  const updateQuietAndSensory = (partial: Partial<typeof quietPrefs>) => {
    const next = saveQuietPrefs(partial);
    setQuietPrefs(next);
    if (partial.textSize) {
      applyTextSizeToDocument(partial.textSize);
    }
    onUpdateUser(partial);
  };

  const updateNotifCategory = (key: keyof NotificationPreferences, value: boolean) => {
    const next = saveNotificationPrefs({ [key]: value });
    setNotifPrefs(next);
    onUpdateUser({ notificationPrefs: next });
  };

  const updateMediaPref = <K extends keyof typeof mediaPrefs>(
    key: K,
    value: (typeof mediaPrefs)[K]
  ) => {
    const next = saveMediaPrefs({ [key]: value });
    setMediaPrefs(next);
    if (key === 'imageQuality') {
      setActiveImageQualityTier(next.imageQuality);
    }
    onUpdateUser({ mediaPrefs: next });
  };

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

  const loadSessions = async () => {
    if (!hasAuthenticatedSession()) return;
    setIsLoadingSessions(true);
    setSessionsError(null);
    try {
      const res = await authApi.listSessions();
      if (res.success && Array.isArray(res.sessions)) {
        setSessionsList(res.sessions);
      }
    } catch (err: any) {
      setSessionsError(err?.message || t('sessions_load_failed', 'Could not load active sessions.'));
    } finally {
      setIsLoadingSessions(false);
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
    if (activeSubModal === 'security') {
      setPasswordStatus(null);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    }
    if (activeSubModal === 'sessions') {
      void loadSessions();
    }
    if (activeSubModal === 'permanent_delete') {
      setDeletePassword('');
      setDeleteConfirmText('');
      setDeleteError(null);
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

  const emailChangeUnavailableMsg = t(
    'email_change_unavailable_notice',
    'Changing or updating your linked email address is not yet available. Your current registered email and verification status remain unchanged.'
  );

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isChangingPassword) return;
    setPasswordStatus(null);
    if (!currentPassword || !newPassword) {
      setPasswordStatus({
        kind: 'error',
        text: t('password_fields_required', 'Please enter your current and new password.'),
      });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordStatus({
        kind: 'error',
        text: t('at_least_8_chars', 'At least 8 characters'),
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordStatus({
        kind: 'error',
        text: t('passwords_do_not_match', 'New passwords do not match.'),
      });
      return;
    }
    setIsChangingPassword(true);
    try {
      const res = await authApi.changePassword({ currentPassword, newPassword });
      if (res.success) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setPasswordStatus({
          kind: 'success',
          text: t(
            'password_changed_success',
            'Password updated. Other active sessions were signed out.'
          ),
        });
      }
    } catch (err: any) {
      setPasswordStatus({
        kind: 'error',
        text: err?.message || t('password_change_failed', 'Could not update password.'),
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    if (revokingSessionId) return;
    setRevokingSessionId(sessionId);
    setSessionsError(null);
    try {
      const res = await authApi.revokeSession(sessionId);
      if (res.revokedCurrent) {
        onLogout?.();
        return;
      }
      setSessionsList((prev) => prev.filter((s) => s.sessionId !== sessionId));
    } catch (err: any) {
      setSessionsError(err?.message || t('session_revoke_failed', 'Could not sign out session.'));
    } finally {
      setRevokingSessionId(null);
    }
  };

  const handleRevokeOthers = async () => {
    setSessionsError(null);
    try {
      await authApi.revokeOtherSessions();
      setSessionsList((prev) => prev.filter((s) => s.isCurrent));
    } catch (err: any) {
      setSessionsError(
        err?.message || t('sessions_revoke_others_failed', 'Could not sign out other sessions.')
      );
    }
  };

  const handleConfirmPermanentDelete = (e: React.FormEvent) => {
    e.preventDefault();
    if (isDeletingAccount) return;
    setDeleteError(null);
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError(t('type_delete_to_confirm', 'Type DELETE to confirm permanent account removal.'));
      return;
    }
    setShowPermanentDeleteDialog(true);
  };

  const executePermanentDelete = async () => {
    if (isDeletingAccount) return;
    setDeleteError(null);
    setIsDeletingAccount(true);
    try {
      await authApi.deleteAccount(deletePassword || undefined);
      setShowPermanentDeleteDialog(false);
      setDeletePassword('');
      setDeleteConfirmText('');
      setActiveSubModal(null);
      if (onPermanentAccountDeleted) {
        onPermanentAccountDeleted();
      } else if (onDeleteAccount) {
        onDeleteAccount();
      } else if (onOpenAuthModal) {
        onOpenAuthModal();
      }
    } catch (err: any) {
      setDeleteError(
        err?.message || t('delete_account_failed', 'Could not permanently delete account.')
      );
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const currentLangObj = SUPPORTED_LANGUAGES.find((l) => l.code === language);
  const currentLangLabel = currentLangObj ? currentLangObj.nativeName : 'English';
  const prefersDarkSystem =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark =
    currentUser.theme === 'dark' || (currentUser.theme === 'system' && prefersDarkSystem);
  const themeLabel =
    currentUser.theme === 'system'
      ? t('theme_system', 'System')
      : currentUser.theme === 'light'
      ? t('theme_light', 'Light')
      : t('theme_dark', 'Dark');

  const creatorsList =
    creators && creators.length > 0
      ? creators
      : IS_PRODUCTION_BUILD
      ? []
      : INITIAL_CREATORS;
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

  const isScrolled = useNearestScrollScrolled(rootRef, 12, activeSubScreen);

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
      ref={rootRef}
      id="settings-view-container"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="w-full min-h-full overflow-x-hidden bg-[#FFFFFF] dark:bg-[#000000] text-black dark:text-white select-none"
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
        <EdgeSwipeBack onBack={onBack}>
          <IosNavHeader
            title={t('settings_title', 'Settings')}
            largeTitle={t('settings_title', 'Settings')}
            scrolled={isScrolled}
            left={<BackButton id="settings-back-btn" onClick={onBack} />}
            unscrolledBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            scrolledBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
          />

          <main className="w-full max-w-2xl mx-auto pb-[max(3rem,env(safe-area-inset-bottom,12px))] space-y-6 pt-1">
            <IosLargeTitle
              title={t('settings_title', 'Settings')}
              collapsed={isScrolled}
            />

            {/* 1. Account */}
            <InsetGroupedSection
              variant="plain"
              title={t('settings_account', 'Account')}
              insetDivider="icon"
            >
              <button
                id="settings-item-account"
                type="button"
                onClick={() => setActiveSubScreen('account')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={UserCircle2} bg="#0A84FF" />
                  <span className="text-[17px] truncate">{t('settings_account', 'Account')}</span>
                </div>
                <AppIcon
                  icon={ChevronRight}
                  size="sm"
                  className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                />
              </button>

              <button
                id="settings-item-security"
                type="button"
                onClick={() => setActiveSubModal('security')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={KeyRound} bg="#5856D6" />
                  <span className="text-[17px] truncate">
                    {t('password_and_security', 'Password & Security')}
                  </span>
                </div>
                <AppIcon
                  icon={ChevronRight}
                  size="sm"
                  className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                />
              </button>

              <button
                id="settings-item-sessions"
                type="button"
                onClick={() => setActiveSubModal('sessions')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={MonitorSmartphone} bg="#5856D6" />
                  <span className="text-[17px] truncate">
                    {t('active_sessions', 'Active Sessions')}
                  </span>
                </div>
                <AppIcon
                  icon={ChevronRight}
                  size="sm"
                  className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                />
              </button>

              {onOpenStudio && studioAuthorized && (
                <button
                  id="settings-item-publishing-studio"
                  type="button"
                  onClick={onOpenStudio}
                  className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IosSettingIcon icon={BookOpen} bg="#0A84FF" />
                    <span className="text-[17px] font-medium truncate">
                      {t('studio_title', 'Publishing Studio')}
                    </span>
                  </div>
                  <AppIcon
                    icon={ChevronRight}
                    size="sm"
                    className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                  />
                </button>
              )}
            </InsetGroupedSection>

            {/* 2. Privacy & Safety */}
            <InsetGroupedSection
              variant="plain"
              title={t('privacy_safety', 'Privacy & Safety')}
              insetDivider="icon"
            >
              <button
                id="settings-item-privacy"
                type="button"
                onClick={() => setActiveSubModal('privacy')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Lock} bg="#30B0C7" />
                  <span className="text-[17px] truncate">{t('profile_privacy', 'Profile Privacy')}</span>
                </div>
                <AppIcon
                  icon={ChevronRight}
                  size="sm"
                  className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                />
              </button>

              <button
                id="settings-item-close-friends"
                type="button"
                onClick={() => setActiveSubScreen('close_friends')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Users} bg="#FF9500" />
                  <span className="text-[17px] truncate">{t('close_friends', 'Close Friends')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {closeFriendsCount > 0 && (
                    <span className="text-[15px] text-[#636366] dark:text-[#98989D] tabular-nums">
                      {closeFriendsCount}
                    </span>
                  )}
                  <AppIcon
                    icon={ChevronRight}
                    size="sm"
                    className="text-[#C7C7CC] dark:text-[#636366] rtl:rotate-180"
                  />
                </div>
              </button>

              <button
                id="settings-item-blocked"
                type="button"
                onClick={() => setActiveSubScreen('blocked')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={UserMinus} bg="#FF3B30" />
                  <span className="text-[17px] truncate">{t('blocked', 'Blocked')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {blockedCount > 0 && (
                    <span className="text-[15px] text-[#636366] dark:text-[#98989D] tabular-nums">
                      {blockedCount}
                    </span>
                  )}
                  <AppIcon
                    icon={ChevronRight}
                    size="sm"
                    className="text-[#C7C7CC] dark:text-[#636366] rtl:rotate-180"
                  />
                </div>
              </button>
            </InsetGroupedSection>

            {/* 3. Preferences */}
            <InsetGroupedSection
              variant="plain"
              title={t('settings_section_preferences', 'Preferences')}
              insetDivider="icon"
            >
              <button
                id="settings-item-appearance"
                type="button"
                onClick={() => setActiveSubModal('appearance')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Moon} bg="#5856D6" />
                  <span className="text-[17px] truncate">{t('appearance_title', 'Appearance')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] text-[#636366] dark:text-[#98989D]">{themeLabel}</span>
                  <AppIcon
                    icon={ChevronRight}
                    size="sm"
                    className="text-[#C7C7CC] dark:text-[#636366] rtl:rotate-180"
                  />
                </div>
              </button>

              <button
                id="settings-item-media"
                type="button"
                onClick={() => setActiveSubModal('media')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={SlidersHorizontal} bg="#0A84FF" />
                  <span className="text-[17px] truncate">
                    {t('media_and_playback', 'Media & Playback')}
                  </span>
                </div>
                <AppIcon
                  icon={ChevronRight}
                  size="sm"
                  className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                />
              </button>

              <button
                id="settings-item-language"
                type="button"
                onClick={() => setActiveSubScreen('language')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Globe} bg="#0A84FF" />
                  <span className="text-[17px] truncate">{t('settings_language', 'Language')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] text-[#636366] dark:text-[#98989D] truncate max-w-[110px]">{currentLangLabel}</span>
                  <AppIcon
                    icon={ChevronRight}
                    size="sm"
                    className="text-[#C7C7CC] dark:text-[#636366] rtl:rotate-180"
                  />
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
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Bell} bg="#FF3B30" />
                  <span className="text-[17px] truncate">{t('notifications_mute', 'Notifications & Mute')}</span>
                </div>
                <AppIcon
                  icon={ChevronRight}
                  size="sm"
                  className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                />
              </button>

              <button
                id="settings-item-favourite"
                type="button"
                onClick={() => setActiveSubModal('favourite')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Bookmark} bg="#0A84FF" />
                  <span className="text-[17px] truncate">{t('saved_items', 'Saved Items')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] text-[#636366] dark:text-[#98989D] tabular-nums">
                    {favouritePosts.length}
                  </span>
                  <AppIcon
                    icon={ChevronRight}
                    size="sm"
                    className="text-[#C7C7CC] dark:text-[#636366] rtl:rotate-180"
                  />
                </div>
              </button>
            </InsetGroupedSection>

            {/* 4. Support */}
            <InsetGroupedSection
              variant="plain"
              title={t('settings_section_support', 'Support')}
              insetDivider="icon"
            >
              <button
                id="settings-item-help"
                type="button"
                onClick={() => setActiveSubModal('help')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={HelpCircle} bg="#0A84FF" />
                  <span className="text-[17px] truncate">{t('help_feedback', 'Help')}</span>
                </div>
                <AppIcon
                  icon={ChevronRight}
                  size="sm"
                  className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                />
              </button>

              <button
                id="settings-item-about"
                type="button"
                onClick={() => setActiveSubModal('about')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Info} bg="#8E8E93" />
                  <span className="text-[17px] truncate">{t('about_enmmoe', 'About enmmoe')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] text-[#636366] dark:text-[#98989D]">v2.0</span>
                  <AppIcon
                    icon={ChevronRight}
                    size="sm"
                    className="text-[#C7C7CC] dark:text-[#636366] rtl:rotate-180"
                  />
                </div>
              </button>
            </InsetGroupedSection>

            {/* 5. Account Actions */}
            <InsetGroupedSection
              variant="plain"
              title={t('settings_section_actions', 'Account Actions')}
              insetDivider="icon"
            >
              {(onOpenAccountSwitcher || onOpenAuthModal) && (
                <button
                  id="settings-item-switch-account"
                  type="button"
                  onClick={() => {
                    if (onOpenAccountSwitcher) onOpenAccountSwitcher();
                    else onOpenAuthModal?.();
                  }}
                  className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IosSettingIcon icon={UserCircle2} bg="#0A84FF" />
                    <span className="text-[17px] text-[#0A84FF] font-medium truncate">
                      {t('logout_switch', 'Switch Account')}
                    </span>
                  </div>
                  <AppIcon
                    icon={ChevronRight}
                    size="sm"
                    className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                  />
                </button>
              )}

              {onLogout && (
                <button
                  id="settings-item-logout"
                  type="button"
                  onClick={onLogout}
                  className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <IosSettingIcon icon={LogOut} bg="#FF9500" />
                    <span className="text-[17px] text-[#FF9500] font-medium truncate">
                      {t('log_out', 'Log Out')}
                    </span>
                  </div>
                  <AppIcon
                    icon={ChevronRight}
                    size="sm"
                    className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                  />
                </button>
              )}

              <button
                id="settings-item-delete-account"
                type="button"
                onClick={() => setActiveSubModal('delete_account')}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Trash2} bg="#FF9500" />
                  <span className="text-[17px] font-medium text-[#FF9500] truncate">
                    {t('clear_local_data', 'Clear Local Data & Log Out')}
                  </span>
                </div>
                <AppIcon
                  icon={ChevronRight}
                  size="sm"
                  className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                />
              </button>

              <button
                id="settings-item-permanent-delete"
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setShowPermanentDeleteDialog(false);
                  setActiveSubModal('permanent_delete');
                }}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <IosSettingIcon icon={Trash2} bg="#FF3B30" />
                  <span className="text-[17px] font-medium text-[#FF3B30] dark:text-[#FF453A] truncate">
                    {t('delete_account_permanently', 'Delete Account Permanently')}
                  </span>
                </div>
                <AppIcon
                  icon={ChevronRight}
                  size="sm"
                  className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                />
              </button>
            </InsetGroupedSection>
          </main>
        </EdgeSwipeBack>
      )}

      {/* Email Verification & Messaging Full-Screen */}
      <FullScreenScreen
        isOpen={activeSubModal === 'email'}
        onClose={() => {
          setActiveSubModal(null);
          setEmailError(null);
          setEmailStatus(null);
        }}
        leftAction="back"
        title={t('email_and_verification', 'Email & Verification')}
        largeTitle={t('email_and_verification', 'Email & Verification')}
        bgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
        headerBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
      >
        <div className="py-4 space-y-5">
          {emailError && (
            <div className="mx-4 p-3 rounded-[14px] bg-[#FFFFFF] dark:bg-[#000000] border border-[#FF3B30]/30 text-black dark:text-white text-[14px] font-medium flex items-center gap-2">
              <AppIcon icon={AlertCircle} size="sm" className="text-[#FF3B30] shrink-0" />
              <span>{emailError}</span>
            </div>
          )}
          {emailStatus && (
            <p className="px-5 text-[13px] font-medium text-[#0A84FF] flex items-center gap-1.5">
              <AppIcon icon={CheckCircle2} size="sm" className="text-[#0A84FF] shrink-0" />
              <span>{emailStatus}</span>
            </p>
          )}

          <InsetGroupedSection
            variant="plain"
            title={t('linked_email', 'Linked Email')}
            insetDivider="text"
          >
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] uppercase text-start">
                  {t('email_status', 'Email Status')}
                </span>
                <span
                  className={`text-[13px] font-semibold ${
                    isEmailVerified
                      ? 'text-[#0A84FF]'
                      : 'text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  {isEmailVerified ? t('verified', 'Verified') : t('unverified', 'Unverified')}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <p className="text-[16px] font-medium truncate text-start">
                  {email || t('no_email_linked', 'No email linked')}
                </p>
                <Button
                  id="email-change-btn"
                  variant="secondary"
                  size="sm"
                  disabled
                  aria-disabled="true"
                  className="opacity-60 shrink-0"
                >
                  {email ? t('change', 'Change') : t('unavailable', 'Unavailable')}
                </Button>
              </div>

              <div
                id="email-change-unavailable-notice"
                role="note"
                className="p-3 rounded-[12px] bg-[#FFFFFF] dark:bg-[#000000] border-[0.5px] border-black/[0.08] dark:border-white/[0.12] text-[13px] text-[#636366] dark:text-[#98989D] leading-relaxed flex items-start gap-2.5 text-start"
              >
                <AppIcon icon={ShieldCheck} size="sm" className="text-[#0A84FF] shrink-0 mt-0.5" />
                <span>{emailChangeUnavailableMsg}</span>
              </div>
            </div>
          </InsetGroupedSection>

          {emailLogs.length > 0 && (
            <InsetGroupedSection variant="plain" title={t('recent_logs', 'Recent Logs')} insetDivider="text">
              {emailLogs.slice(0, 3).map((log) => (
                <div key={log.id} className="px-4 py-3 text-[13px] text-start">
                  <p className="font-semibold truncate">{log.subject}</p>
                  <p className="text-[#636366] dark:text-[#98989D] text-[12px] mt-0.5">
                    {formatLocalizedTime(log.timestamp, language)} · {log.status}
                  </p>
                </div>
              ))}
            </InsetGroupedSection>
          )}
        </div>
      </FullScreenScreen>

      {/* Appearance & Accessibility Full-Screen */}
      <FullScreenScreen
        isOpen={activeSubModal === 'appearance'}
        onClose={() => setActiveSubModal(null)}
        leftAction="back"
        title={t('appearance_title', 'Appearance')}
        largeTitle={t('appearance_title', 'Appearance')}
        bgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
        headerBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
      >
        <div className="py-4 space-y-6">
          <InsetGroupedSection variant="plain" title={t('theme_mode', 'Theme')} insetDivider="none">
            <div className="px-4 py-3">
              <SegmentedControl
                layoutId="settings-theme-mode"
                value={(currentUser.theme || 'dark') as 'system' | 'light' | 'dark'}
                onChange={(val) => onUpdateUser({ theme: val })}
                ariaLabel={t('theme_mode', 'Theme')}
                options={[
                  { id: 'system', label: t('theme_system', 'System') },
                  { id: 'light', label: t('theme_light', 'Light') },
                  { id: 'dark', label: t('theme_dark', 'Dark') },
                ]}
              />
            </div>
          </InsetGroupedSection>

          <InsetGroupedSection variant="plain" title={t('text_size', 'Text Size')} insetDivider="none">
            <div className="px-4 py-3 grid grid-cols-2 gap-2">
              {TEXT_SIZE_OPTIONS.map((opt) => {
                const active = (quietPrefs.textSize || 'default') === opt.id;
                const labelMap: Record<TextSizeOption, string> = {
                  small: t('text_size_small', 'Small'),
                  default: t('text_size_default', 'Default'),
                  large: t('text_size_large', 'Large'),
                  xlarge: t('text_size_xlarge', 'Extra Large'),
                };
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateQuietAndSensory({ textSize: opt.id })}
                    className={`min-h-[44px] px-3.5 rounded-full text-[14px] font-semibold cursor-pointer ios-press active:scale-[0.98] transition-all ${
                      active
                        ? 'bg-[#0A84FF] text-white'
                        : 'bg-black/[0.06] dark:bg-white/[0.10] text-black dark:text-white'
                    }`}
                  >
                    {labelMap[opt.id]}
                  </button>
                );
              })}
            </div>
          </InsetGroupedSection>

          <InsetGroupedSection variant="plain" insetDivider="text">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="text-start">
                <p className="text-[16px] font-medium">{t('reduce_motion', 'Reduce Motion')}</p>
                <p className="text-[12px] text-[#636366] dark:text-[#98989D]">
                  {t('reduce_motion_desc', 'Minimize transitions and animations')}
                </p>
              </div>
              <Toggle
                checked={quietPrefs.reduceMotion}
                onChange={(v) => updateQuietAndSensory({ reduceMotion: v })}
                ariaLabel={t('reduce_motion', 'Reduce Motion')}
              />
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="text-start">
                <p className="text-[16px] font-medium">
                  {t('reduce_transparency', 'Reduce Transparency')}
                </p>
                <p className="text-[12px] text-[#636366] dark:text-[#98989D]">
                  {t('reduce_transparency_desc', 'Use solid surfaces instead of blur')}
                </p>
              </div>
              <Toggle
                checked={quietPrefs.reduceTransparency}
                onChange={(v) => updateQuietAndSensory({ reduceTransparency: v })}
                ariaLabel={t('reduce_transparency', 'Reduce Transparency')}
              />
            </div>
          </InsetGroupedSection>
        </div>
      </FullScreenScreen>

      {/* Media & Playback Full-Screen */}
      <FullScreenScreen
        isOpen={activeSubModal === 'media'}
        onClose={() => setActiveSubModal(null)}
        leftAction="back"
        title={t('media_and_playback', 'Media & Playback')}
        largeTitle={t('media_and_playback', 'Media & Playback')}
        bgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
        headerBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
      >
        <div className="py-4 space-y-6">
          <InsetGroupedSection variant="plain" title={t('image_quality', 'Image Quality')} insetDivider="none">
            <div className="px-4 py-3">
              <SegmentedControl
                layoutId="settings-image-quality"
                value={mediaPrefs.imageQuality}
                onChange={(val) => updateMediaPref('imageQuality', val)}
                ariaLabel={t('image_quality', 'Image Quality')}
                options={[
                  { id: 'auto', label: t('quality_auto', 'Auto') },
                  { id: 'high', label: t('quality_high', 'High') },
                  { id: 'data_saver', label: t('quality_data_saver', 'Data Saver') },
                ]}
              />
            </div>
          </InsetGroupedSection>

          <InsetGroupedSection variant="plain" title={t('story_audio_default', 'Story Audio Default')} insetDivider="none">
            <div className="px-4 py-3">
              <SegmentedControl
                layoutId="settings-story-audio"
                value={mediaPrefs.storyAudioDefault}
                onChange={(val) => updateMediaPref('storyAudioDefault', val)}
                ariaLabel={t('story_audio_default', 'Story Audio Default')}
                options={[
                  { id: 'muted', label: t('audio_muted', 'Muted') },
                  { id: 'unmuted', label: t('audio_unmuted', 'Unmuted') },
                  { id: 'remember', label: t('audio_remember', 'Remember') },
                ]}
              />
            </div>
          </InsetGroupedSection>

          <InsetGroupedSection variant="plain" title={t('video_autoplay', 'Video Autoplay')} insetDivider="none">
            <div className="px-4 py-3">
              <SegmentedControl
                layoutId="settings-video-autoplay"
                value={mediaPrefs.videoAutoplay}
                onChange={(val) => updateMediaPref('videoAutoplay', val)}
                ariaLabel={t('video_autoplay', 'Video Autoplay')}
                options={[
                  { id: 'always', label: t('autoplay_always', 'Always') },
                  { id: 'wifi', label: t('autoplay_wifi', 'Wi-Fi') },
                  { id: 'never', label: t('autoplay_never', 'Never') },
                ]}
              />
            </div>
          </InsetGroupedSection>

          <InsetGroupedSection variant="plain" insetDivider="text">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-[16px]">{t('haptics_enabled', 'Haptic Feedback')}</span>
              <Toggle
                checked={quietPrefs.hapticsEnabled}
                onChange={(v) => updateQuietAndSensory({ hapticsEnabled: v })}
                ariaLabel={t('haptics_enabled', 'Haptic Feedback')}
              />
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-[16px]">{t('sound_effects', 'Sound Effects')}</span>
              <Toggle
                checked={quietPrefs.soundEffectsEnabled}
                onChange={(v) => updateQuietAndSensory({ soundEffectsEnabled: v })}
                ariaLabel={t('sound_effects', 'Sound Effects')}
              />
            </div>
          </InsetGroupedSection>
        </div>
      </FullScreenScreen>

      {/* Password & Security Full-Screen */}
      <FullScreenScreen
        isOpen={activeSubModal === 'security'}
        onClose={() => setActiveSubModal(null)}
        leftAction="back"
        title={t('password_and_security', 'Password & Security')}
        largeTitle={t('password_and_security', 'Password & Security')}
        bgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
        headerBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
      >
        <form onSubmit={handleChangePassword} className="p-4 space-y-4">
          {passwordStatus && (
            <div
              className={`p-3 rounded-[14px] text-[14px] font-medium flex items-center gap-2 ${
                passwordStatus.kind === 'success'
                  ? 'bg-[#0A84FF]/10 text-[#0A84FF]'
                  : 'bg-[#FF3B30]/10 text-[#FF3B30] dark:text-[#FF453A]'
              }`}
            >
              <AppIcon
                icon={passwordStatus.kind === 'success' ? CheckCircle2 : AlertCircle}
                size="sm"
                className="shrink-0"
              />
              <span>{passwordStatus.text}</span>
            </div>
          )}

          <TextField
            label={t('current_password', 'Current Password')}
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder={t('current_password', 'Current Password')}
          />
          <TextField
            label={t('new_password', 'New Password')}
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={t('at_least_8_chars', 'At least 8 characters')}
          />
          <TextField
            label={t('confirm_new_password', 'Confirm New Password')}
            type="password"
            autoComplete="new-password"
            value={confirmNewPassword}
            onChange={(e) => setConfirmNewPassword(e.target.value)}
            placeholder={t('confirm_new_password', 'Confirm New Password')}
          />

          <Button
            type="submit"
            variant="primary"
            size="md"
            fullWidth
            loading={isChangingPassword}
            disabled={isChangingPassword || !currentPassword || !newPassword || !confirmNewPassword}
          >
            {t('update_password', 'Update Password')}
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="md"
            fullWidth
            onClick={() => setActiveSubModal('sessions')}
          >
            {t('manage_active_sessions', 'Manage Active Sessions')}
          </Button>
        </form>
      </FullScreenScreen>

      {/* Active Sessions Full-Screen */}
      <FullScreenScreen
        isOpen={activeSubModal === 'sessions'}
        onClose={() => setActiveSubModal(null)}
        leftAction="back"
        title={t('active_sessions', 'Active Sessions')}
        largeTitle={t('active_sessions', 'Active Sessions')}
        bgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
        headerBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
      >
        <div className="py-4 space-y-4">
          {sessionsError && (
            <div className="mx-4 p-3 rounded-[14px] bg-[#FF3B30]/10 text-[#FF3B30] dark:text-[#FF453A] text-[14px] flex items-center gap-2">
              <AppIcon icon={AlertCircle} size="sm" className="shrink-0" />
              <span>{sessionsError}</span>
            </div>
          )}

          {isLoadingSessions ? (
            <p className="py-6 text-center text-[14px] text-[#636366] dark:text-[#98989D]">
              {t('loading', 'Loading...')}
            </p>
          ) : sessionsList.length === 0 ? (
            <div className="px-4">
              <EmptyState
                icon={<AppIcon icon={MonitorSmartphone} size="lg" />}
                title={t('no_sessions_found', 'No active sessions')}
                description={t('sessions_empty_desc', 'Your signed-in devices will appear here.')}
              />
            </div>
          ) : (
            <div className="space-y-4">
              <InsetGroupedSection variant="plain" insetDivider="text">
                {sessionsList.map((s) => (
                  <div
                    key={s.sessionId}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 text-start">
                      <div className="flex items-center gap-2">
                        <p className="text-[15px] font-semibold truncate">
                          {s.deviceLabel || t('unknown_device', 'Web Browser')}
                        </p>
                        {s.isCurrent && (
                          <span className="text-[11px] font-semibold text-[#0A84FF] shrink-0">
                            {t('this_device', 'This device')}
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[#636366] dark:text-[#98989D]">
                        {formatLocalizedTime(s.lastSeenAt || s.issuedAt, language)}
                      </p>
                    </div>
                    {!s.isCurrent && (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={revokingSessionId === s.sessionId}
                        onClick={() => handleRevokeSession(s.sessionId)}
                      >
                        {t('sign_out_action', 'Sign Out')}
                      </Button>
                    )}
                  </div>
                ))}
              </InsetGroupedSection>
              {sessionsList.length > 1 && (
                <div className="px-4">
                  <Button
                    variant="secondary"
                    size="md"
                    fullWidth
                    className="text-[#FF3B30] dark:text-[#FF453A]"
                    onClick={handleRevokeOthers}
                  >
                    {t('sign_out_other_devices', 'Sign Out All Other Devices')}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </FullScreenScreen>

      {/* Mute & Notification Categories Full-Screen */}
      <FullScreenScreen
        isOpen={activeSubModal === 'mute'}
        onClose={() => setActiveSubModal(null)}
        leftAction="back"
        title={t('notifications_mute', 'Notifications & Mute')}
        largeTitle={t('notifications_mute', 'Notifications & Mute')}
        bgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
        headerBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
      >
        <div className="py-4 space-y-6">
          <InsetGroupedSection variant="plain" insetDivider="text">
            <div className="px-4 py-3 flex items-center justify-between">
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
            <div className="px-4 py-3 flex items-center justify-between">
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
          </InsetGroupedSection>

          {/* Quiet Hours Schedule */}
          <InsetGroupedSection variant="plain" title={t('quiet_hours', 'Quiet Hours')} insetDivider="text">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-[16px] font-medium">{t('enable_quiet_hours', 'Enable Quiet Hours')}</p>
                <p className="text-[12px] text-[#636366] dark:text-[#98989D]">
                  {quietPrefs.quietHoursEnabled && isWithinQuietHours(quietPrefs)
                    ? t('quiet_hours_active_desc', 'Active now — alerts and chimes silenced')
                    : t('quiet_hours_inactive_desc', 'Silence alert chimes & streak popups during rest hours')}
                </p>
              </div>
              <Toggle
                checked={quietPrefs.quietHoursEnabled}
                onChange={(v) => updateQuietAndSensory({ quietHoursEnabled: v })}
                ariaLabel={t('enable_quiet_hours', 'Enable Quiet Hours')}
              />
            </div>
            {quietPrefs.quietHoursEnabled && (
              <div className="px-4 py-3 grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[12px] text-[#636366] dark:text-[#98989D] block">{t('start_label', 'Start')}</span>
                  <input
                    type="time"
                    aria-label={t('quiet_hours_start_time', 'Quiet Hours start time')}
                    value={quietPrefs.quietHoursStart}
                    onChange={(e) =>
                      updateQuietAndSensory({ quietHoursStart: e.target.value || '22:00' })
                    }
                    className="w-full px-3 py-2 rounded-[12px] bg-black/[0.05] dark:bg-white/[0.08] border-[0.5px] border-black/[0.08] dark:border-white/[0.12] text-[15px] text-black dark:text-white outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[12px] text-[#636366] dark:text-[#98989D] block">{t('end_label', 'End')}</span>
                  <input
                    type="time"
                    aria-label={t('quiet_hours_end_time', 'Quiet Hours end time')}
                    value={quietPrefs.quietHoursEnd}
                    onChange={(e) =>
                      updateQuietAndSensory({ quietHoursEnd: e.target.value || '07:00' })
                    }
                    className="w-full px-3 py-2 rounded-[12px] bg-black/[0.05] dark:bg-white/[0.08] border-[0.5px] border-black/[0.08] dark:border-white/[0.12] text-[15px] text-black dark:text-white outline-none"
                  />
                </label>
              </div>
            )}
          </InsetGroupedSection>

          {/* Notification Categories */}
          <InsetGroupedSection variant="plain" title={t('notification_categories', 'Alert Categories')} insetDivider="text">
            {(
              [
                { key: 'likes', label: t('notif_likes', 'Likes') },
                { key: 'comments', label: t('notif_comments', 'Comments') },
                { key: 'follows', label: t('notif_follows', 'New Followers') },
                { key: 'messages', label: t('notif_messages', 'Messages') },
                { key: 'streaks', label: t('notif_streaks', 'Streaks') },
                { key: 'achievements', label: t('notif_achievements', 'Achievements') },
                { key: 'newEpisodes', label: t('notif_new_episodes', 'New Episodes') },
              ] as const
            ).map((item) => (
              <div key={item.key} className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[16px]">{item.label}</span>
                <Toggle
                  checked={notifPrefs[item.key]}
                  onChange={(v) => updateNotifCategory(item.key, v)}
                  ariaLabel={item.label}
                />
              </div>
            ))}
          </InsetGroupedSection>

          {/* Streak Notifications */}
          <InsetGroupedSection variant="plain" title={t('streak_notifications', 'Streak Notifications')} insetDivider="text">
            <div className="px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <EnmmoeFlame status="active" size="xs" />
                <span className="text-[16px]">{t('show_streak_badges', 'Show Streak Badges')}</span>
              </div>
              <Toggle
                checked={quietPrefs.showStreakBadges}
                onChange={(v) => updateQuietAndSensory({ showStreakBadges: v })}
                ariaLabel={t('show_streak_badges', 'Show Streak Badges')}
              />
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-[16px]">{t('reading_streak_alerts', 'Reading Streak Alerts')}</span>
              <Toggle
                checked={quietPrefs.readingStreakNotifs}
                onChange={(v) => updateQuietAndSensory({ readingStreakNotifs: v })}
                ariaLabel={t('reading_streak_alerts', 'Reading Streak Alerts')}
              />
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-[16px]">{t('chat_streak_alerts', 'Chat Streak Alerts')}</span>
              <Toggle
                checked={quietPrefs.chatStreakNotifs}
                onChange={(v) => updateQuietAndSensory({ chatStreakNotifs: v })}
                ariaLabel={t('chat_streak_alerts', 'Chat Streak Alerts')}
              />
            </div>
          </InsetGroupedSection>

          {mutedUsers.length > 0 && (
            <InsetGroupedSection variant="plain" title={t('muted_accounts', 'Muted Accounts')} insetDivider="icon">
              {mutedUsers.map((u) => (
                <div key={u.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={u.avatar} name={u.name} size="sm" />
                    <span className="text-[15px] font-medium truncate">{u.name}</span>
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
                    {t('unmute', 'Unmute')}
                  </Button>
                </div>
              ))}
            </InsetGroupedSection>
          )}
        </div>
      </FullScreenScreen>

      {/* Saved Items Full-Screen */}
      <FullScreenScreen
        isOpen={activeSubModal === 'favourite'}
        onClose={() => setActiveSubModal(null)}
        leftAction="back"
        title={t('saved_items', 'Saved Items')}
        largeTitle={t('saved_items', 'Saved Items')}
        bgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
        headerBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
      >
        <div className="py-4">
          {favouritePosts.length === 0 ? (
            <div className="px-4">
              <EmptyState
                icon={<AppIcon icon={Bookmark} size="lg" />}
                title={t('no_saved_yet', 'No saved items')}
                description={t('saved_items_empty_desc', 'Posts and series you bookmark appear here.')}
              />
            </div>
          ) : (
            <InsetGroupedSection variant="plain" insetDivider="text">
              {favouritePosts.map((post) => (
                <div
                  key={post.id}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 text-start">
                    <p className="text-[15px] font-semibold truncate">{post.authorName}</p>
                    <p className="text-[13px] text-[#636366] dark:text-[#98989D] line-clamp-1"><EmojiText text={post.content} /></p>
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
                    {t('remove', 'Remove')}
                  </Button>
                </div>
              ))}
            </InsetGroupedSection>
          )}
        </div>
      </FullScreenScreen>

      {/* Help & Feedback Full-Screen */}
      <FullScreenScreen
        isOpen={activeSubModal === 'help'}
        onClose={() => {
          setActiveSubModal(null);
          setFeedbackStatus(null);
        }}
        leftAction="back"
        title={t('help_feedback', 'Help')}
        largeTitle={t('help_feedback', 'Help')}
        bgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
        headerBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
      >
        <div className="py-4 space-y-5">
          <InsetGroupedSection variant="plain" insetDivider="none">
            <div className="p-4 space-y-2 text-[14px] text-[#636366] dark:text-[#98989D] text-start">
              <p className="font-semibold text-black dark:text-white text-[15px]">
                {t('reading_community_guide', 'Reading & Community Guide')}
              </p>
              <p>
                {t(
                  'reading_community_guide_desc',
                  'Tap any series card on Home or Search to browse episodes, adjust reader preferences, and leave episode comments.'
                )}
              </p>
            </div>
          </InsetGroupedSection>

          <div className="px-4 space-y-3">
            <textarea
              rows={4}
              value={feedbackMessage}
              onChange={(e) => {
                setFeedbackMessage(e.target.value);
                if (feedbackStatus) setFeedbackStatus(null);
              }}
              placeholder={t('feedback_placeholder', 'Share a suggestion or report an issue with enmmoe...')}
              className="w-full p-3.5 rounded-[14px] bg-[#FFFFFF] dark:bg-[#000000] border-[0.5px] border-black/[0.12] dark:border-white/[0.16] text-[15px] text-black dark:text-white placeholder:text-[#636366] dark:placeholder:text-[#98989D] outline-none focus:ring-2 focus:ring-[#0A84FF]/25 resize-none"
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
                  setFeedbackStatus({
                    kind: 'success',
                    text: t('feedback_thanks', 'Thank you for your feedback.'),
                  });
                } catch {
                  setFeedbackStatus({
                    kind: 'error',
                    text: t('feedback_failed', 'Could not submit feedback right now.'),
                  });
                } finally {
                  setIsSubmittingFeedback(false);
                }
              }}
            >
              {t('submit_feedback', 'Submit Feedback')}
            </Button>
          </div>
        </div>
      </FullScreenScreen>

      {/* About enmmoe Full-Screen */}
      <FullScreenScreen
        isOpen={activeSubModal === 'about'}
        onClose={() => setActiveSubModal(null)}
        leftAction="back"
        title={t('about_enmmoe', 'About enmmoe')}
        bgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
        headerBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
      >
        <div className="py-6 space-y-5 text-center">
          <div className="pt-1 flex justify-center">
            <EnmmoeLogo height={36} ariaLabel="enmmoe" />
          </div>
          <p className="text-[14px] text-[#636366] dark:text-[#98989D] px-4">
            {t('about_platform_tagline', 'Version 2.0 · Webtoon, Novel & Community Platform')}
          </p>
          <InsetGroupedSection variant="plain" insetDivider="text">
            <div className="px-4 py-3 flex justify-between text-start text-[15px]">
              <span className="text-[#636366] dark:text-[#98989D]">{t('interface_label', 'Interface')}</span>
              <span className="font-medium">{t('design_system_label', 'iOS Design System')}</span>
            </div>
            <div className="px-4 py-3 flex justify-between text-start text-[15px]">
              <span className="text-[#636366] dark:text-[#98989D]">{t('settings_account', 'Account')}</span>
              <span className="font-medium">@{currentUser.username}</span>
            </div>
          </InsetGroupedSection>
        </div>
      </FullScreenScreen>

      {/* Profile Privacy Modal (reused existing component) */}
      <ProfilePrivacyModal
        isOpen={activeSubModal === 'privacy'}
        onClose={() => setActiveSubModal(null)}
        currentUser={currentUser}
        onUpdatePrivacy={(settings) => onUpdateUser(settings)}
      />

      {/* Clear Local Data Dialog (local-only logout & device storage cleanup) */}
      <Dialog
        isOpen={activeSubModal === 'delete_account'}
        onClose={() => setActiveSubModal(null)}
        title={t('clear_local_data_title', 'Clear Local Data?')}
        description={t(
          'clear_local_data_description',
          'This signs you out and clears saved account data, reading history, and preferences on this device only. Your server account and stored records are not permanently deleted.'
        )}
        confirmLabel={t('clear_local_data_confirm', 'Clear Data')}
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
      {/* Permanent Delete Account Full-Screen */}
      <FullScreenScreen
        isOpen={activeSubModal === 'permanent_delete'}
        onClose={() => {
          setActiveSubModal(null);
          setShowPermanentDeleteDialog(false);
          setDeleteError(null);
          setShowDeletePassword(false);
        }}
        leftAction="back"
        title={t('delete_account_permanently', 'Delete Account Permanently')}
        largeTitle={t('delete_account_permanently', 'Delete Account Permanently')}
        bgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
        headerBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
      >
        <form onSubmit={handleConfirmPermanentDelete} className="py-4 pb-8 space-y-6">
          {/* Flat Full-Width Warning Section */}
          <div className="px-4 py-4 border-y-[0.5px] border-black/[0.06] dark:border-white/[0.08] space-y-3.5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-[#FF3B30]/10 dark:bg-[#FF453A]/15 text-[#FF3B30] dark:text-[#FF453A] flex items-center justify-center shrink-0">
                <AppIcon icon={AlertTriangle} size={20} weight="medium" />
              </div>
              <div className="min-w-0 flex-1 text-start">
                <h3 className="text-[16px] font-semibold text-black dark:text-white leading-snug">
                  {t('delete_account_warning_title', 'This action is permanent')}
                </h3>
                <p className="text-[13.5px] text-[#636366] dark:text-[#98989D] leading-relaxed mt-1">
                  {t(
                    'delete_account_permanent_warning',
                    'This permanently deletes your account, sessions, messages, posts, and preferences on the server. This action cannot be undone.'
                  )}
                </p>
              </div>
            </div>

            <div className="border-t-[0.5px] border-black/[0.08] dark:border-white/[0.12] pt-3">
              <ul className="space-y-2.5 text-[13.5px] text-[#636366] dark:text-[#98989D] text-start">
                <li className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF3B30] dark:bg-[#FF453A] mt-2 shrink-0" />
                  <span>
                    {t(
                      'delete_account_bullet_profile',
                      'Your profile, bio, stories, and published posts will be erased.'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF3B30] dark:bg-[#FF453A] mt-2 shrink-0" />
                  <span>
                    {t(
                      'delete_account_bullet_messages',
                      'Your conversations, messages, and media history cannot be recovered.'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF3B30] dark:bg-[#FF453A] mt-2 shrink-0" />
                  <span>
                    {t(
                      'delete_account_bullet_sessions',
                      'All active sessions and saved credentials on every device will be revoked.'
                    )}
                  </span>
                </li>
              </ul>
            </div>
          </div>

          {deleteError && (
            <div className="mx-4 p-3.5 rounded-[14px] bg-[#FF3B30]/10 dark:bg-[#FF453A]/15 text-[#FF3B30] dark:text-[#FF453A] text-[14px] flex items-start gap-2.5 text-start">
              <AppIcon icon={AlertCircle} size="sm" className="shrink-0 mt-0.5" />
              <span>{deleteError}</span>
            </div>
          )}

          {/* Verification Full-Width Section */}
          <div className="space-y-1">
            <h4 className="px-4 text-[12px] font-medium uppercase tracking-wide text-[#636366] dark:text-[#98989D] text-start">
              {t('delete_account_confirm_section', 'Verification')}
            </h4>
            <div className="border-y-[0.5px] border-black/[0.06] dark:border-white/[0.08] divide-y-[0.5px] divide-black/[0.06] dark:divide-white/[0.08]">
              {currentUser.email && (
                <div className="min-h-[50px] px-4 flex items-center gap-2">
                  <label htmlFor="delete-account-password" className="sr-only">
                    {t('current_password', 'Current Password')}
                  </label>
                  <input
                    id="delete-account-password"
                    type={showDeletePassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder={t('current_password', 'Current Password')}
                    className="flex-1 min-w-0 min-h-[50px] bg-transparent text-[16px] text-black dark:text-white placeholder:text-[#636366]/70 dark:placeholder:text-[#98989D]/70 outline-none text-start"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDeletePassword((v) => !v)}
                    aria-label={showDeletePassword ? t('hide', 'Hide') : t('show', 'Show')}
                    className="min-w-[44px] min-h-[44px] -me-2 flex items-center justify-center rounded-full text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white bg-transparent border-0 cursor-pointer transition-colors"
                  >
                    <AppIcon icon={showDeletePassword ? EyeOff : Eye} size={18} />
                  </button>
                </div>
              )}

              <div className="min-h-[50px] px-4 flex items-center">
                <label htmlFor="delete-account-confirm-input" className="sr-only">
                  {t('type_delete_label', 'Type DELETE to confirm')}
                </label>
                <input
                  id="delete-account-confirm-input"
                  type="text"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder={t('type_delete_label', 'Type DELETE to confirm')}
                  className="w-full min-h-[50px] bg-transparent text-[16px] text-black dark:text-white placeholder:text-[#636366]/70 dark:placeholder:text-[#98989D]/70 outline-none text-start"
                />
              </div>
            </div>
          </div>

          <div className="px-4">
            <Button
              type="submit"
              variant="destructive"
              size="lg"
              fullWidth
              loading={isDeletingAccount}
              disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
              className="!h-[50px] !min-h-[50px] !rounded-full !bg-[#FF3B30] hover:!bg-[#E5342A] dark:!bg-[#FF453A] dark:hover:!bg-[#FF594F] !text-white !text-[17px] !font-semibold shadow-sm"
            >
              {t('delete_account_permanently', 'Delete Account Permanently')}
            </Button>
          </div>
        </form>
      </FullScreenScreen>

      <Dialog
        isOpen={showPermanentDeleteDialog}
        onClose={() => setShowPermanentDeleteDialog(false)}
        title={t('delete_account_dialog_title', 'Delete Account?')}
        description={t(
          'delete_account_permanent_warning',
          'This permanently deletes your account, sessions, messages, posts, and preferences on the server. This action cannot be undone.'
        )}
        cancelLabel={t('cancel', 'Cancel')}
        confirmLabel={t('delete_action', 'Delete')}
        destructive
        onConfirm={() => {
          void executePermanentDelete();
        }}
      />
    </div>
  );
});
