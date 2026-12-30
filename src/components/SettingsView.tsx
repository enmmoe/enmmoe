import React, { useState, useEffect, useRef } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Eye,
  EyeOff,
  MonitorSmartphone,
  ShieldCheck,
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
  SegmentedControl,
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
  onPermanentAccountDeleted?: () => void;
  onOpenAuthModal?: () => void;
  onOpenAccountSwitcher?: () => void;
  onLogout?: () => void;
  onOpenEditProfile?: () => void;
  onOpenStudio?: () => void;
}

const SettingsDisclosureChevron: React.FC = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-4 h-4 text-[#8E8E93] dark:text-[#98989D] shrink-0 rtl:rotate-180"
    aria-hidden="true"
  >
    <path
      d="M8.75 4.75 16.25 12l-7.5 7.25"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

type SettingsMenuIconName =
  | 'account'
  | 'security'
  | 'sessions'
  | 'studio'
  | 'privacy'
  | 'close_friends'
  | 'blocked'
  | 'appearance'
  | 'media'
  | 'language'
  | 'sound'
  | 'mute'
  | 'saved'
  | 'help'
  | 'about'
  | 'switch_account'
  | 'logout'
  | 'trash';

const SettingsMenuIcon: React.FC<{
  name: SettingsMenuIconName;
}> = ({ name }) => {
  // 1.7 in a 24x24 viewBox renders at ~1.98px visually when scaled to 28x28px,
  // matching enmmoe's Home and BottomNav rounded monochrome stroke language.
  const strokeProps = {
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  const rtlFlip = name === 'blocked' || name === 'sound' || name === 'logout';

  return (
    <span
      aria-hidden="true"
      className="w-6 h-6 flex items-center justify-center shrink-0 text-[#000000] dark:text-[#FFFFFF]"
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`w-6 h-6 shrink-0 ${rtlFlip ? 'rtl:-scale-x-100' : ''}`}
        aria-hidden="true"
      >
        {name === 'account' && (
          <>
            <circle cx="12" cy="12" r="8.75" {...strokeProps} />
            <circle cx="12" cy="9.4" r="2.75" {...strokeProps} />
            <path d="M6.85 18.25c1.15-2.1 2.95-3.15 5.15-3.15s4 1.05 5.15 3.15" {...strokeProps} />
          </>
        )}
        {name === 'security' && (
          <>
            <circle cx="8.25" cy="12" r="4.1" {...strokeProps} />
            <circle cx="7.75" cy="12" r="1" fill="currentColor" />
            <path d="M12.35 12h7.9M17.25 12v3M20.25 12v2.1" {...strokeProps} />
          </>
        )}
        {name === 'sessions' && (
          <>
            <path d="M13 16.75H5.5a2.25 2.25 0 0 1-2.25-2.25v-7.5A2.25 2.25 0 0 1 5.5 4.75h10a2.25 2.25 0 0 1 2.25 2.25v1.5" {...strokeProps} />
            <path d="M7.5 19.75h5.25M10.1 16.75v3" {...strokeProps} />
            <rect x="15.25" y="10.25" width="5.5" height="9.5" rx="1.65" {...strokeProps} />
            <path d="M17.6 17.5h.8" {...strokeProps} />
          </>
        )}
        {name === 'studio' && (
          <>
            <path d="M12 6.25c-1.55-1.35-3.95-1.95-7.15-1.7-.72.06-1.3.67-1.3 1.4v10.8c0 .8.68 1.42 1.48 1.37 3.05-.2 5.37.38 6.97 1.63" {...strokeProps} />
            <path d="M12 6.25c1.55-1.35 3.95-1.95 7.15-1.7.72.06 1.3.67 1.3 1.4v10.8c0 .8-.68 1.42-1.48 1.37-3.05-.2-5.37.38-6.97 1.63" {...strokeProps} />
            <path d="M12 6.25v13.5" {...strokeProps} />
          </>
        )}
        {name === 'privacy' && (
          <>
            <rect x="4.75" y="10.5" width="14.5" height="9.75" rx="3.1" {...strokeProps} />
            <path d="M8.25 10.5V7.9a3.75 3.75 0 0 1 7.5 0v2.6" {...strokeProps} />
            <path d="M12 14.25v2.1" {...strokeProps} />
          </>
        )}
        {name === 'close_friends' && (
          <>
            <circle cx="9.25" cy="8.5" r="3.25" {...strokeProps} />
            <path d="M3.5 19.25c0-2.9 2.55-4.85 5.75-4.85s5.75 1.95 5.75 4.85" {...strokeProps} />
            <circle cx="16.5" cy="9.4" r="2.45" {...strokeProps} />
            <path d="M17.25 14.75c2.05.35 3.5 1.75 3.5 3.75" {...strokeProps} />
          </>
        )}
        {name === 'blocked' && (
          <>
            <circle cx="9.5" cy="8.25" r="3.5" {...strokeProps} />
            <path d="M3.5 19.4c0-3 2.65-5 6-5s6 2 6 5" {...strokeProps} />
            <path d="M15.75 11.75h5" {...strokeProps} />
          </>
        )}
        {name === 'appearance' && (
          <path
            d="M19.4 14.35A7.85 7.85 0 0 1 9.65 4.6a7.85 7.85 0 1 0 9.75 9.75Z"
            {...strokeProps}
          />
        )}
        {name === 'media' && (
          <>
            <path d="M4.25 7h8.25M17 7h2.75" {...strokeProps} />
            <circle cx="14.75" cy="7" r="2.1" {...strokeProps} />
            <path d="M4.25 12h2.75M11.5 12h8.25" {...strokeProps} />
            <circle cx="9.25" cy="12" r="2.1" {...strokeProps} />
            <path d="M4.25 17h9.25M18 17h1.75" {...strokeProps} />
            <circle cx="15.75" cy="17" r="2.1" {...strokeProps} />
          </>
        )}
        {name === 'language' && (
          <>
            <circle cx="12" cy="12" r="8.75" {...strokeProps} />
            <ellipse cx="12" cy="12" rx="3.9" ry="8.75" {...strokeProps} />
            <path d="M3.7 9.4h16.6M3.7 14.6h16.6" {...strokeProps} />
          </>
        )}
        {name === 'sound' && (
          <>
            <path
              d="M5.25 9.5h2.6l3.9-3.25a.9.9 0 0 1 1.5.68v10.14a.9.9 0 0 1-1.5.68L7.85 14.5h-2.6A1.5 1.5 0 0 1 3.75 13v-2a1.5 1.5 0 0 1 1.5-1.5Z"
              {...strokeProps}
            />
            <path d="M16.25 9.35a3.75 3.75 0 0 1 0 5.3M18.85 7a7.1 7.1 0 0 1 0 10" {...strokeProps} />
          </>
        )}
        {name === 'mute' && (
          <>
            <path
              d="M6.25 10.25a5.75 5.75 0 0 1 11.5 0c0 3.7 1.1 5.4 1.95 6.35.34.39.06 1-.46 1H4.76c-.52 0-.8-.61-.46-1 .85-.95 1.95-2.65 1.95-6.35Z"
              {...strokeProps}
            />
            <path d="M9.75 19.65a2.4 2.4 0 0 0 4.5 0" {...strokeProps} />
          </>
        )}
        {name === 'saved' && (
          <path
            d="M7 3.75h10A2.25 2.25 0 0 1 19.25 6v13.7c0 .67-.74 1.07-1.29.7l-5.41-3.71a.98.98 0 0 0-1.1 0l-5.41 3.71c-.55.37-1.29-.03-1.29-.7V6A2.25 2.25 0 0 1 7 3.75Z"
            {...strokeProps}
          />
        )}
        {name === 'help' && (
          <>
            <circle cx="12" cy="12" r="8.75" {...strokeProps} />
            <path d="M9.55 9.35a2.55 2.55 0 1 1 4.1 2.02c-.9.68-1.65 1.15-1.65 2.38" {...strokeProps} />
            <circle cx="12" cy="16.75" r="0.85" fill="currentColor" />
          </>
        )}
        {name === 'about' && (
          <>
            <circle cx="12" cy="12" r="8.75" {...strokeProps} />
            <path d="M12 11.25v5" {...strokeProps} />
            <circle cx="12" cy="8.15" r="0.85" fill="currentColor" />
          </>
        )}
        {name === 'switch_account' && (
          <>
            <path d="M5.25 10.5A7.25 7.25 0 0 1 17.5 6.8l1.25 1.45" {...strokeProps} />
            <path d="M18.75 4.75v3.5h-3.5" {...strokeProps} />
            <path d="M18.75 13.5A7.25 7.25 0 0 1 6.5 17.2l-1.25-1.45" {...strokeProps} />
            <path d="M5.25 19.25v-3.5h3.5" {...strokeProps} />
          </>
        )}
        {name === 'logout' && (
          <>
            <path d="M10.25 4.25H6.85a2.6 2.6 0 0 0-2.6 2.6v10.3a2.6 2.6 0 0 0 2.6 2.6h3.4" {...strokeProps} />
            <path d="M15.65 8.15 19.5 12l-3.85 3.85M19.25 12H9.5" {...strokeProps} />
          </>
        )}
        {name === 'trash' && (
          <>
            <path d="M4.25 6.75h15.5" {...strokeProps} />
            <path d="M9.15 6.75V5.1a1.6 1.6 0 0 1 1.6-1.6h2.5a1.6 1.6 0 0 1 1.6 1.6v1.65" {...strokeProps} />
            <path d="M6.5 6.75l.85 11.35a2.4 2.4 0 0 0 2.4 2.22h4.5a2.4 2.4 0 0 0 2.4-2.22l.85-11.35" {...strokeProps} />
            <path d="M10.25 11v5.25M13.75 11v5.25" {...strokeProps} />
          </>
        )}
      </svg>
    </span>
  );
};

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
      setSessionsError(err?.message || t('sessions_load_failed', 'Could not load active sessions'));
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
        text: t('password_fields_required', 'Please enter your current and new password'),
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
        text: t('passwords_do_not_match', 'New passwords do not match'),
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
        text: err?.message || t('password_change_failed', 'Could not update password'),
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
      setSessionsError(err?.message || t('session_revoke_failed', 'Could not sign out session'));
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
        err?.message || t('sessions_revoke_others_failed', 'Could not sign out other sessions')
      );
    }
  };

  const handleConfirmPermanentDelete = (e: React.FormEvent) => {
    e.preventDefault();
    if (isDeletingAccount) return;
    setDeleteError(null);
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError(t('type_delete_to_confirm', 'Type DELETE to confirm permanent account removal'));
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
        err?.message || t('delete_account_failed', 'Could not permanently delete account')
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
      className="w-full min-h-full overflow-x-hidden bg-[#FFFFFF] dark:bg-[#000000] text-[#000000] dark:text-[#FFFFFF] select-none"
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
          <header className="sticky top-0 z-30 pt-safe bg-white dark:bg-[#000000] border-0">
            <div className="max-w-2xl mx-auto flex items-center gap-2.5 px-3 min-h-[52px]">
              <BackButton id="settings-back-btn" onClick={onBack} />
              <h1 className="text-[17px] font-semibold tracking-tight text-black dark:text-white text-start truncate">
                {t('settings_title', 'Settings')}
              </h1>
            </div>
          </header>

          <main className="w-full max-w-2xl mx-auto pb-[max(3rem,env(safe-area-inset-bottom,12px))] space-y-6 pt-2">
            {/* 1. Account */}
            <InsetGroupedSection
              variant="plain"
              className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0 [&>div>div[aria-hidden]]:ms-[54px]"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
              title={t('settings_account', 'Account')}
              insetDivider="icon"
            >
              <button
                id="settings-item-account"
                type="button"
                onClick={() => setActiveSubScreen('account')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="account" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('settings_account', 'Account')}</span>
                </div>
                <SettingsDisclosureChevron />
              </button>

              <button
                id="settings-item-security"
                type="button"
                onClick={() => setActiveSubModal('security')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="security" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">
                    {t('password_and_security', 'Password & Security')}
                  </span>
                </div>
                <SettingsDisclosureChevron />
              </button>

              <button
                id="settings-item-sessions"
                type="button"
                onClick={() => setActiveSubModal('sessions')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="sessions" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">
                    {t('active_sessions', 'Active Sessions')}
                  </span>
                </div>
                <SettingsDisclosureChevron />
              </button>

              {onOpenStudio && studioAuthorized && (
                <button
                  id="settings-item-publishing-studio"
                  type="button"
                  onClick={onOpenStudio}
                  className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <SettingsMenuIcon name="studio" />
                    <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] font-medium truncate">
                      {t('studio_title', 'Publishing Studio')}
                    </span>
                  </div>
                  <SettingsDisclosureChevron />
                </button>
              )}
            </InsetGroupedSection>

            {/* 2. Privacy & Safety */}
            <InsetGroupedSection
              variant="plain"
              className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0 [&>div>div[aria-hidden]]:ms-[54px]"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
              title={t('privacy_safety', 'Privacy & Safety')}
              insetDivider="icon"
            >
              <button
                id="settings-item-privacy"
                type="button"
                onClick={() => setActiveSubModal('privacy')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="privacy" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('profile_privacy', 'Profile Privacy')}</span>
                </div>
                <SettingsDisclosureChevron />
              </button>

              <button
                id="settings-item-close-friends"
                type="button"
                onClick={() => setActiveSubScreen('close_friends')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="close_friends" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('close_friends', 'Close Friends')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {closeFriendsCount > 0 && (
                    <span className="text-[15px] text-[#000000] dark:text-[#FFFFFF] tabular-nums">
                      {closeFriendsCount}
                    </span>
                  )}
                  <SettingsDisclosureChevron />
                </div>
              </button>

              <button
                id="settings-item-blocked"
                type="button"
                onClick={() => setActiveSubScreen('blocked')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="blocked" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('blocked', 'Blocked')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {blockedCount > 0 && (
                    <span className="text-[15px] text-[#000000] dark:text-[#FFFFFF] tabular-nums">
                      {blockedCount}
                    </span>
                  )}
                  <SettingsDisclosureChevron />
                </div>
              </button>
            </InsetGroupedSection>

            {/* 3. Preferences */}
            <InsetGroupedSection
              variant="plain"
              className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0 [&>div>div[aria-hidden]]:ms-[54px]"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
              title={t('settings_section_preferences', 'Preferences')}
              insetDivider="icon"
            >
              <button
                id="settings-item-appearance"
                type="button"
                onClick={() => setActiveSubModal('appearance')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="appearance" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('appearance_title', 'Appearance')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] text-[#000000] dark:text-[#FFFFFF]">{themeLabel}</span>
                  <SettingsDisclosureChevron />
                </div>
              </button>

              <button
                id="settings-item-media"
                type="button"
                onClick={() => setActiveSubModal('media')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="media" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">
                    {t('media_and_playback', 'Media & Playback')}
                  </span>
                </div>
                <SettingsDisclosureChevron />
              </button>

              <button
                id="settings-item-language"
                type="button"
                onClick={() => setActiveSubScreen('language')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="language" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('settings_language', 'Language')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] text-[#000000] dark:text-[#FFFFFF] truncate max-w-[110px]">{currentLangLabel}</span>
                  <SettingsDisclosureChevron />
                </div>
              </button>

              <div className="group min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="sound" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('sound_effects', 'Sound Effects')}</span>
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
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="mute" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('notifications_mute', 'Notifications & Mute')}</span>
                </div>
                <SettingsDisclosureChevron />
              </button>

              <button
                id="settings-item-favourite"
                type="button"
                onClick={() => setActiveSubModal('favourite')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="saved" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('saved_items', 'Saved Items')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] text-[#000000] dark:text-[#FFFFFF] tabular-nums">
                    {favouritePosts.length}
                  </span>
                  <SettingsDisclosureChevron />
                </div>
              </button>
            </InsetGroupedSection>

            {/* 4. Support */}
            <InsetGroupedSection
              variant="plain"
              className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0 [&>div>div[aria-hidden]]:ms-[54px]"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
              title={t('settings_section_support', 'Support')}
              insetDivider="icon"
            >
              <button
                id="settings-item-help"
                type="button"
                onClick={() => setActiveSubModal('help')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="help" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('help_feedback', 'Help')}</span>
                </div>
                <SettingsDisclosureChevron />
              </button>

              <button
                id="settings-item-about"
                type="button"
                onClick={() => setActiveSubModal('about')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="about" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('about_enmmoe', 'About enmmoe')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[15px] text-[#000000] dark:text-[#FFFFFF]">v2.0</span>
                  <SettingsDisclosureChevron />
                </div>
              </button>
            </InsetGroupedSection>

            {/* 5. Account Actions */}
            <InsetGroupedSection
              variant="plain"
              className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0 [&>div>div[aria-hidden]]:ms-[54px]"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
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
                  className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <SettingsMenuIcon name="switch_account" />
                    <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] font-medium truncate">
                      {t('logout_switch', 'Switch Account')}
                    </span>
                  </div>
                  <SettingsDisclosureChevron />
                </button>
              )}

              {onLogout && (
                <button
                  id="settings-item-logout"
                  type="button"
                  onClick={onLogout}
                  className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <SettingsMenuIcon name="logout" />
                    <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] font-medium truncate">
                      {t('log_out', 'Log Out')}
                    </span>
                  </div>
                  <SettingsDisclosureChevron />
                </button>
              )}

              <button
                id="settings-item-delete-account"
                type="button"
                onClick={() => setActiveSubModal('delete_account')}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="trash" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] font-medium truncate">
                    {t('clear_local_data', 'Clear Local Data & Log Out')}
                  </span>
                </div>
                <SettingsDisclosureChevron />
              </button>

              <button
                id="settings-item-permanent-delete"
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setShowPermanentDeleteDialog(false);
                  setActiveSubModal('permanent_delete');
                }}
                className="group w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <SettingsMenuIcon name="trash" />
                  <span className="text-[17px] text-[#000000] dark:text-[#FFFFFF] font-medium truncate">
                    {t('delete_account_permanently', 'Delete Account Permanently')}
                  </span>
                </div>
                <SettingsDisclosureChevron />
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
        headerAlign="start"
        hideHeaderBorder
        title={t('email_and_verification', 'Email & Verification')}
        bgClassName="bg-white dark:bg-[#000000]"
        headerBgClassName="bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      >
        <div className="py-2 space-y-6">
          {emailError && (
            <div className="mx-4 p-3 rounded-[14px] bg-[#FF3B30]/10 dark:bg-[#FF453A]/15 text-[#FF3B30] dark:text-[#FF453A] text-[14px] font-medium flex items-center gap-2.5">
              <AppIcon icon={AlertCircle} size="sm" className="text-[#FF3B30] shrink-0" />
              <span>{emailError}</span>
            </div>
          )}
          {emailStatus && (
            <p className="px-4 text-[13px] font-medium text-[#0A84FF] flex items-center gap-2">
              <AppIcon icon={CheckCircle2} size="sm" className="text-[#0A84FF] shrink-0" />
              <span>{emailStatus}</span>
            </p>
          )}

          <InsetGroupedSection
            variant="plain"
            className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            title={t('linked_email', 'Linked Email')}
            insetDivider="text"
          >
            <div className="px-4 py-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-[#8E8E93] dark:text-[#98989D] uppercase text-start">
                  {t('email_status', 'Email Status')}
                </span>
                <span
                  className={`text-[13px] font-semibold ${
                    isEmailVerified
                      ? 'text-[#0A84FF]'
                      : 'text-[#8E8E93] dark:text-[#98989D]'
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
                className="pt-2 text-[13px] text-[#8E8E93] dark:text-[#98989D] leading-relaxed flex items-start gap-3.5 text-start"
              >
                <ShieldCheck className="w-6 h-6 text-[#0A84FF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>{emailChangeUnavailableMsg}</span>
              </div>
            </div>
          </InsetGroupedSection>

          {emailLogs.length > 0 && (
            <InsetGroupedSection
              variant="plain"
              className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
              title={t('recent_logs', 'Recent Logs')}
              insetDivider="text"
            >
              {emailLogs.slice(0, 3).map((log) => (
                <div key={log.id} className="min-h-[52px] px-4 py-3.5 text-[13px] text-start">
                  <p className="font-semibold truncate">{log.subject}</p>
                  <p className="text-[#8E8E93] dark:text-[#98989D] text-[12px] mt-0.5">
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
        headerAlign="start"
        hideHeaderBorder
        title={t('appearance_title', 'Appearance')}
        bgClassName="bg-white dark:bg-[#000000]"
        headerBgClassName="bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      >
        <div className="py-2 space-y-6">
          <InsetGroupedSection
            variant="plain"
            className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            title={t('theme_mode', 'Theme')}
            insetDivider="none"
          >
            <div className="px-4 py-3.5">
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

          <InsetGroupedSection
            variant="plain"
            className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            title={t('text_size', 'Text Size')}
            insetDivider="none"
          >
            <div className="px-4 py-3.5 grid grid-cols-2 gap-2">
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

          <InsetGroupedSection
            variant="plain"
            className="[&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            insetDivider="text"
          >
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="text-start">
                <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF]">{t('reduce_motion', 'Reduce Motion')}</p>
                <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D]">
                  {t('reduce_motion_desc', 'Minimize transitions and animations')}
                </p>
              </div>
              <Toggle
                checked={quietPrefs.reduceMotion}
                onChange={(v) => updateQuietAndSensory({ reduceMotion: v })}
                ariaLabel={t('reduce_motion', 'Reduce Motion')}
              />
            </div>
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="text-start">
                <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF]">
                  {t('reduce_transparency', 'Reduce Transparency')}
                </p>
                <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D]">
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
        headerAlign="start"
        hideHeaderBorder
        title={t('media_and_playback', 'Media & Playback')}
        bgClassName="bg-white dark:bg-[#000000]"
        headerBgClassName="bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      >
        <div className="py-2 space-y-6">
          <InsetGroupedSection
            variant="plain"
            className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            title={t('image_quality', 'Image Quality')}
            insetDivider="none"
          >
            <div className="px-4 py-3.5">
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

          <InsetGroupedSection
            variant="plain"
            className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            title={t('story_audio_default', 'Story Audio Default')}
            insetDivider="none"
          >
            <div className="px-4 py-3.5">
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

          <InsetGroupedSection
            variant="plain"
            className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            title={t('video_autoplay', 'Video Autoplay')}
            insetDivider="none"
          >
            <div className="px-4 py-3.5">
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

          <InsetGroupedSection
            variant="plain"
            className="[&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            insetDivider="text"
          >
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[16px] text-[#000000] dark:text-[#FFFFFF]">{t('haptics_enabled', 'Haptic Feedback')}</span>
              <Toggle
                checked={quietPrefs.hapticsEnabled}
                onChange={(v) => updateQuietAndSensory({ hapticsEnabled: v })}
                ariaLabel={t('haptics_enabled', 'Haptic Feedback')}
              />
            </div>
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[16px] text-[#000000] dark:text-[#FFFFFF]">{t('sound_effects', 'Sound Effects')}</span>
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
        headerAlign="start"
        hideHeaderBorder
        title={t('password_and_security', 'Password & Security')}
        bgClassName="bg-white dark:bg-[#000000]"
        headerBgClassName="bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      >
        <form onSubmit={handleChangePassword} className="px-4 py-3.5 space-y-4">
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
            enterKeyHint="next"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder={t('current_password', 'Current Password')}
          />
          <TextField
            label={t('new_password', 'New Password')}
            type="password"
            autoComplete="new-password"
            enterKeyHint="next"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={t('at_least_8_chars', 'At least 8 characters')}
          />
          <TextField
            label={t('confirm_new_password', 'Confirm New Password')}
            type="password"
            autoComplete="new-password"
            enterKeyHint="done"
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
        headerAlign="start"
        hideHeaderBorder
        title={t('active_sessions', 'Active Sessions')}
        bgClassName="bg-white dark:bg-[#000000]"
        headerBgClassName="bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      >
        <div className="py-2 space-y-4">
          {sessionsError && (
            <div className="mx-4 p-3 rounded-[14px] bg-[#FF3B30]/10 text-[#FF3B30] dark:text-[#FF453A] text-[14px] flex items-center gap-2.5">
              <AppIcon icon={AlertCircle} size="sm" className="shrink-0" />
              <span>{sessionsError}</span>
            </div>
          )}

          {isLoadingSessions ? (
            <p className="py-6 text-center text-[14px] text-[#8E8E93] dark:text-[#98989D]">
              {t('loading', 'Loading...')}
            </p>
          ) : sessionsList.length === 0 ? (
            <div className="px-4">
              <EmptyState
                icon={<AppIcon icon={MonitorSmartphone} size="lg" />}
                title={t('no_sessions_found', 'No active sessions')}
                description={t('sessions_empty_desc', 'Your signed-in devices will appear here')}
              />
            </div>
          ) : (
            <div className="space-y-4">
              <InsetGroupedSection
                variant="plain"
                className="[&>div]:border-0"
                cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
                insetDivider="text"
              >
                {sessionsList.map((s) => (
                  <div
                    key={s.sessionId}
                    className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3.5"
                  >
                    <div className="min-w-0 text-start">
                      <div className="flex items-center gap-2">
                        <p className="text-[16px] font-medium text-[#000000] dark:text-[#FFFFFF] truncate">
                          {s.deviceLabel || t('unknown_device', 'Web Browser')}
                        </p>
                        {s.isCurrent && (
                          <span className="text-[12px] font-semibold text-[#0A84FF] shrink-0">
                            {t('this_device', 'This device')}
                          </span>
                        )}
                      </div>
                      <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D]">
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
        headerAlign="start"
        hideHeaderBorder
        title={t('notifications_mute', 'Notifications & Mute')}
        bgClassName="bg-white dark:bg-[#000000]"
        headerBgClassName="bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      >
        <div className="py-2 space-y-6">
          <InsetGroupedSection
            variant="plain"
            className="[&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            insetDivider="text"
          >
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[16px] text-[#000000] dark:text-[#FFFFFF]">{t('mute_messages', 'Mute Direct Messages')}</span>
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
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[16px] text-[#000000] dark:text-[#FFFFFF]">{t('pause_push_alerts', 'Pause Push Alerts')}</span>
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
          <InsetGroupedSection
            variant="plain"
            className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            title={t('quiet_hours', 'Quiet Hours')}
            insetDivider="text"
          >
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="text-start">
                <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF]">{t('enable_quiet_hours', 'Enable Quiet Hours')}</p>
                <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D]">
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
              <div className="px-4 py-3.5 grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[12px] text-[#8E8E93] dark:text-[#98989D] block">{t('start_label', 'Start')}</span>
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
                  <span className="text-[12px] text-[#8E8E93] dark:text-[#98989D] block">{t('end_label', 'End')}</span>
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
          <InsetGroupedSection
            variant="plain"
            className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            title={t('notification_categories', 'Alert Categories')}
            insetDivider="text"
          >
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
              <div key={item.key} className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-[16px] text-[#000000] dark:text-[#FFFFFF]">{item.label}</span>
                <Toggle
                  checked={notifPrefs[item.key]}
                  onChange={(v) => updateNotifCategory(item.key, v)}
                  ariaLabel={item.label}
                />
              </div>
            ))}
          </InsetGroupedSection>

          {/* Streak Notifications */}
          <InsetGroupedSection
            variant="plain"
            className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            title={t('streak_notifications', 'Streak Notifications')}
            insetDivider="text"
          >
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <EnmmoeFlame status="active" size="xs" />
                <span className="text-[16px] text-[#000000] dark:text-[#FFFFFF] truncate">{t('show_streak_badges', 'Show Streak Badges')}</span>
              </div>
              <Toggle
                checked={quietPrefs.showStreakBadges}
                onChange={(v) => updateQuietAndSensory({ showStreakBadges: v })}
                ariaLabel={t('show_streak_badges', 'Show Streak Badges')}
              />
            </div>
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[16px] text-[#000000] dark:text-[#FFFFFF]">{t('reading_streak_alerts', 'Reading Streak Alerts')}</span>
              <Toggle
                checked={quietPrefs.readingStreakNotifs}
                onChange={(v) => updateQuietAndSensory({ readingStreakNotifs: v })}
                ariaLabel={t('reading_streak_alerts', 'Reading Streak Alerts')}
              />
            </div>
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[16px] text-[#000000] dark:text-[#FFFFFF]">{t('chat_streak_alerts', 'Chat Streak Alerts')}</span>
              <Toggle
                checked={quietPrefs.chatStreakNotifs}
                onChange={(v) => updateQuietAndSensory({ chatStreakNotifs: v })}
                ariaLabel={t('chat_streak_alerts', 'Chat Streak Alerts')}
              />
            </div>
          </InsetGroupedSection>

          {mutedUsers.length > 0 && (
            <InsetGroupedSection
              variant="plain"
              className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0 [&>div>div[aria-hidden]]:ms-[54px]"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
              title={t('muted_accounts', 'Muted Accounts')}
              insetDivider="icon"
            >
              {mutedUsers.map((u) => (
                <div key={u.id} className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Avatar src={u.avatar} name={u.name} size="sm" />
                    <span className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] truncate">{u.name}</span>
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
        headerAlign="start"
        hideHeaderBorder
        title={t('saved_items', 'Saved Items')}
        bgClassName="bg-white dark:bg-[#000000]"
        headerBgClassName="bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      >
        <div className="py-2">
          {favouritePosts.length === 0 ? (
            <div className="px-4 py-8">
              <EmptyState
                icon={<AppIcon icon={Bookmark} size="lg" />}
                title={t('no_saved_yet', 'No saved items')}
                description={t('saved_items_empty_desc', 'Posts and series you bookmark appear here')}
              />
            </div>
          ) : (
            <InsetGroupedSection
              variant="plain"
              className="[&>div]:border-0"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
              insetDivider="text"
            >
              {favouritePosts.map((post) => (
                <div
                  key={post.id}
                  className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3.5"
                >
                  <div className="min-w-0 text-start">
                    <p className="text-[16px] font-medium text-[#000000] dark:text-[#FFFFFF] truncate">{post.authorName}</p>
                    <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] line-clamp-1"><EmojiText text={post.content} /></p>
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
        headerAlign="start"
        hideHeaderBorder
        title={t('help_feedback', 'Help')}
        bgClassName="bg-white dark:bg-[#000000]"
        headerBgClassName="bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      >
        <div className="py-2 space-y-5">
          <InsetGroupedSection
            variant="plain"
            className="[&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            insetDivider="none"
          >
            <div className="px-4 py-3.5 space-y-2 text-[14px] text-[#8E8E93] dark:text-[#98989D] text-start">
              <p className="font-semibold text-[#000000] dark:text-[#FFFFFF] text-[16px]">
                {t('reading_community_guide', 'Reading & Community Guide')}
              </p>
              <p>
                {t(
                  'reading_community_guide_desc',
                  'Tap any series card on Home or Search to browse episodes, adjust reader preferences, and leave episode comments'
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
                    text: t('feedback_thanks', 'Thank you for your feedback'),
                  });
                } catch {
                  setFeedbackStatus({
                    kind: 'error',
                    text: t('feedback_failed', 'Could not submit feedback right now'),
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
        headerAlign="start"
        hideHeaderBorder
        title={t('about_enmmoe', 'About enmmoe')}
        bgClassName="bg-white dark:bg-[#000000]"
        headerBgClassName="bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      >
        <div className="py-6 space-y-6 text-center">
          <div className="pt-1 flex justify-center">
            <EnmmoeLogo height={36} ariaLabel="enmmoe" />
          </div>
          <p className="text-[14px] text-[#8E8E93] dark:text-[#98989D] px-4">
            {t('about_platform_tagline', 'Version 2.0 · Webtoon, Novel & Community Platform')}
          </p>
          <InsetGroupedSection
            variant="plain"
            className="[&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            insetDivider="text"
          >
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3.5 text-start text-[16px]">
              <span className="text-[#8E8E93] dark:text-[#98989D]">{t('interface_label', 'Interface')}</span>
              <span className="font-normal text-[#000000] dark:text-[#FFFFFF]">{t('design_system_label', 'iOS Design System')}</span>
            </div>
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3.5 text-start text-[16px]">
              <span className="text-[#8E8E93] dark:text-[#98989D]">{t('settings_account', 'Account')}</span>
              <span className="font-normal text-[#000000] dark:text-[#FFFFFF]">@{currentUser.username}</span>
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
        headerAlign="start"
        hideHeaderBorder
        title={t('delete_account_permanently', 'Delete Account Permanently')}
        bgClassName="bg-white dark:bg-[#000000]"
        headerBgClassName="bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      >
        <form onSubmit={handleConfirmPermanentDelete} className="py-2 pb-8 space-y-6">
          {/* Flat Full-Width Warning Section */}
          <div className="px-4 py-3.5 space-y-3.5">
            <div className="flex items-start gap-3.5">
              <AlertTriangle className="w-6 h-6 text-[#FF3B30] dark:text-[#FF453A] shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <div className="min-w-0 flex-1 text-start">
                <h3 className="text-[16px] font-semibold text-[#000000] dark:text-[#FFFFFF] leading-snug">
                  {t('delete_account_warning_title', 'This action is permanent')}
                </h3>
                <p className="text-[13.5px] text-[#8E8E93] dark:text-[#98989D] leading-relaxed mt-1">
                  {t(
                    'delete_account_permanent_warning',
                    'This permanently deletes your account, sessions, messages, posts, and preferences on the server. This action cannot be undone.'
                  )}
                </p>
              </div>
            </div>

            <div className="border-t-[0.5px] border-black/[0.06] dark:border-white/[0.08] pt-3.5 ms-[38px]">
              <ul className="space-y-2.5 text-[13.5px] text-[#8E8E93] dark:text-[#98989D] text-start">
                <li className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF3B30] dark:bg-[#FF453A] mt-2 shrink-0" />
                  <span>
                    {t(
                      'delete_account_bullet_profile',
                      'Your profile, bio, stories, and published posts will be erased'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF3B30] dark:bg-[#FF453A] mt-2 shrink-0" />
                  <span>
                    {t(
                      'delete_account_bullet_messages',
                      'Your conversations, messages, and media history cannot be recovered'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF3B30] dark:bg-[#FF453A] mt-2 shrink-0" />
                  <span>
                    {t(
                      'delete_account_bullet_sessions',
                      'All active sessions and saved credentials on every device will be revoked'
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
            <h4 className="px-4 text-[12px] font-medium uppercase tracking-wide text-[#000000] dark:text-[#FFFFFF] text-start">
              {t('delete_account_confirm_section', 'Verification')}
            </h4>
            <div className="divide-y-[0.5px] divide-black/[0.06] dark:divide-white/[0.08]">
              {currentUser.email && (
                <div className="min-h-[50px] px-4 flex items-center gap-2">
                  <label htmlFor="delete-account-password" className="sr-only">
                    {t('current_password', 'Current Password')}
                  </label>
                  <input
                    id="delete-account-password"
                    type={showDeletePassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    enterKeyHint="next"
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
                    <AppIcon icon={showDeletePassword ? EyeOff : Eye} size="xl" />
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
