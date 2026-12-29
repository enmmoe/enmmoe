import React, { useCallback, useEffect, useState } from 'react';
import { Footprints, EyeOff, Loader2 } from 'lucide-react';
import { User } from '../types';
import {
  ProfileVisitorItem,
  ensureAuthSession,
  hasAuthenticatedSession,
  socialApi,
} from '../utils/socialSync';
import { formatLocalizedNumber, formatLocalizedTime, useLanguage } from '../utils/i18n';
import { BackButton } from './BackButton';
import { Avatar, Button, EmptyState, Toggle, VerifiedBadge } from './ui';

export interface ProfileViewsScreenProps {
  currentUser: User;
  onBack: () => void;
  onUpdateUser?: (updatedFields: Partial<User>) => void;
  onOpenUserProfile?: (user: {
    id: string;
    name: string;
    username: string;
    avatar: string;
    isVerified?: boolean;
  }) => void;
}

// Localized time formatting handled via formatLocalizedTime(timestamp, language)

export const ProfileViewsScreen: React.FC<ProfileViewsScreenProps> = React.memo(({
  currentUser,
  onBack,
  onUpdateUser,
  onOpenUserProfile,
}) => {
  const { t, isRtl, language } = useLanguage();
  const initialCache = socialApi.getCachedProfileViews();
  const [enabled, setEnabled] = useState<boolean>(
    initialCache ? Boolean(initialCache.enabled) : currentUser.profileViewsEnabled !== false
  );
  const [retentionDays, setRetentionDays] = useState<number>(
    initialCache && Number(initialCache.retentionDays) > 0 ? Number(initialCache.retentionDays) : 30
  );
  const [visitors, setVisitors] = useState<ProfileVisitorItem[]>(
    initialCache && Array.isArray(initialCache.visitors) ? initialCache.visitors : []
  );
  const [totalVisitors, setTotalVisitors] = useState<number>(
    initialCache && Array.isArray(initialCache.visitors) ? initialCache.visitors.length : 0
  );
  const [isLoading, setIsLoading] = useState<boolean>(!initialCache);
  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(Boolean(initialCache));
  const [isSavingToggle, setIsSavingToggle] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof currentUser.profileViewsEnabled === 'boolean') {
      setEnabled(currentUser.profileViewsEnabled);
    }
  }, [currentUser.profileViewsEnabled]);

  const activeUserIdRef = React.useRef<string>(currentUser.id);
  activeUserIdRef.current = currentUser.id;
  const latestProfileViewsEnabledRef = React.useRef<boolean | undefined>(
    currentUser.profileViewsEnabled
  );
  latestProfileViewsEnabledRef.current = currentUser.profileViewsEnabled;
  const hasLoadedOnceRef = React.useRef<boolean>(Boolean(initialCache));

  const loadViews = useCallback(async (options?: { force?: boolean; silent?: boolean }) => {
    const targetUserId = currentUser.id;
    const showSpinner = !options?.silent && !hasLoadedOnceRef.current;
    if (showSpinner) {
      setIsLoading(true);
    }
    setError(null);
    try {
      if (!hasAuthenticatedSession()) {
        await ensureAuthSession(targetUserId);
        if (activeUserIdRef.current !== targetUserId) return;
      }
      const data = await socialApi.getProfileViews({ force: options?.force });
      if (activeUserIdRef.current !== targetUserId) return;
      setEnabled(Boolean(data.enabled));
      setRetentionDays(Number(data.retentionDays) > 0 ? Number(data.retentionDays) : 30);
      setTotalVisitors(Array.isArray(data.visitors) ? data.visitors.length : 0);
      setVisitors(Array.isArray(data.visitors) ? data.visitors : []);
      hasLoadedOnceRef.current = true;
      setHasLoadedOnce(true);
    } catch {
      if (activeUserIdRef.current !== targetUserId) return;
      if (!hasLoadedOnceRef.current) {
        setError(t('profile_views_error', 'Could not load profile visitors.'));
      }
    } finally {
      if (showSpinner && activeUserIdRef.current === targetUserId) {
        setIsLoading(false);
      }
    }
  }, [currentUser.id, t]);

  useEffect(() => {
    const nextCache = socialApi.getCachedProfileViews();
    hasLoadedOnceRef.current = Boolean(nextCache);
    setHasLoadedOnce(Boolean(nextCache));
    setIsLoading(!nextCache);
    setIsSavingToggle(false);
    setError(null);
    if (nextCache) {
      setEnabled(Boolean(nextCache.enabled));
      setRetentionDays(Number(nextCache.retentionDays) > 0 ? Number(nextCache.retentionDays) : 30);
      const list = Array.isArray(nextCache.visitors) ? nextCache.visitors : [];
      setVisitors(list);
      setTotalVisitors(list.length);
    } else {
      setEnabled(latestProfileViewsEnabledRef.current !== false);
      setVisitors([]);
      setTotalVisitors(0);
    }
    loadViews({ silent: Boolean(nextCache) });
  }, [currentUser.id, loadViews]);

  const handleToggleHistory = async (nextEnabled: boolean) => {
    if (isSavingToggle) return;
    const targetUserId = currentUser.id;
    const prevEnabled = enabled;
    setEnabled(nextEnabled);
    setIsSavingToggle(true);
    setError(null);

    if (!nextEnabled) {
      setVisitors([]);
      setTotalVisitors(0);
    }

    try {
      if (!hasAuthenticatedSession()) {
        await ensureAuthSession(targetUserId);
        if (activeUserIdRef.current !== targetUserId) return;
      }
      await socialApi.updatePrivacy(targetUserId, {
        profileViewsEnabled: nextEnabled,
      });
      if (activeUserIdRef.current !== targetUserId) return;
      socialApi.invalidateProfileViewsCache();
      onUpdateUser?.({ profileViewsEnabled: nextEnabled });
      await loadViews({ force: true, silent: true });
    } catch {
      if (activeUserIdRef.current !== targetUserId) return;
      setEnabled(prevEnabled);
      setError(t('profile_views_error', 'Could not load profile visitors.'));
    } finally {
      if (activeUserIdRef.current === targetUserId) {
        setIsSavingToggle(false);
      }
    }
  };

  const summaryText = t(
    'profile_views_summary',
    '{count} unique visitors · Last {days} days'
  )
    .replace('{count}', formatLocalizedNumber(totalVisitors, language))
    .replace('{days}', formatLocalizedNumber(retentionDays, language));

  return (
    <div
      id="profile-views-screen"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="min-h-full w-full overflow-x-hidden flex flex-col bg-white dark:bg-black text-black dark:text-white select-none"
    >
      {/* Minimal iOS Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/92 dark:bg-black/92 backdrop-blur-md pt-safe border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-2xl mx-auto h-[48px] px-3 sm:px-4 flex items-center justify-between gap-2">
          <div className="min-w-[44px] shrink-0 flex items-center justify-start">
            <BackButton id="profile-views-back-btn" onClick={onBack} />
          </div>

          <h1 className="text-[17px] font-semibold tracking-tight truncate text-center">
            {t('profile_views', 'Profile Views')}
          </h1>

          <div className="min-w-[44px] shrink-0" />
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto pb-12">
        {/* Privacy Control Row */}
        <section className="px-4 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-medium text-black dark:text-white leading-snug">
              {t('profile_views_history', 'Profile Views History')}
            </p>
            <p className="text-[13px] text-[#636366] dark:text-[#98989D] leading-snug mt-0.5">
              {t(
                'profile_views_history_desc',
                'See who viewed your profile and let others see when you viewed theirs.'
              )}
            </p>
          </div>
          <div className="shrink-0">
            <Toggle
              checked={enabled}
              onChange={handleToggleHistory}
              disabled={isSavingToggle}
              ariaLabel={t('profile_views_history', 'Profile Views History')}
            />
          </div>
        </section>

        {/* Visitor Count Summary */}
        {enabled && !isLoading && !error && (
          <div
            id="profile-views-summary"
            className="px-4 py-2.5 text-[13px] font-medium text-[#636366] dark:text-[#98989D] border-b border-black/[0.06] dark:border-white/[0.08]"
          >
            {summaryText}
          </div>
        )}

        {/* Loading State */}
        {isLoading && (
          <div className="py-16 flex items-center justify-center">
            <Loader2 className="w-6 h-6 text-[#0A84FF] animate-spin" aria-hidden="true" />
          </div>
        )}

        {/* Error State */}
        {!isLoading && error && (
          <div className="px-4 py-12 flex flex-col items-center justify-center gap-3 text-center">
            <p className="text-[15px] text-[#636366] dark:text-[#98989D]">{error}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => loadViews({ force: true })}
              className="text-[#0A84FF] font-medium"
            >
              {t('retry', 'Try Again')}
            </Button>
          </div>
        )}

        {/* Disabled State (Reciprocal Privacy) */}
        {!isLoading && !error && !enabled && (
          <div className="px-4 py-14">
            <EmptyState
              icon={<EyeOff className="w-7 h-7" />}
              title={t('profile_views_off_title', 'Profile Views History is off')}
              description={t(
                'profile_views_off_desc',
                'Turn this on to see who viewed your profile. Your visits to other profiles are also hidden.'
              )}
            />
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !error && enabled && visitors.length === 0 && (
          <div className="px-4 py-14">
            <EmptyState
              icon={<Footprints className="w-7 h-7" />}
              title={t('profile_views_empty_title', 'No profile visitors yet')}
              description={t(
                'profile_views_empty_desc',
                'People who visit your profile while Profile Views History is on will appear here.'
              )}
            />
          </div>
        )}

        {/* Real Visitor List (Most Recent First) */}
        {!isLoading && !error && enabled && visitors.length > 0 && (
          <div
            id="profile-views-list"
            className="w-full divide-y divide-black/[0.06] dark:divide-white/[0.08]"
          >
            {visitors.map((visitor) => {
              const handle = visitor.username.replace(/^@+/, '');
              return (
                <button
                  key={visitor.id}
                  id={`profile-visitor-row-${visitor.id}`}
                  type="button"
                  onClick={() =>
                    onOpenUserProfile?.({
                      id: visitor.id,
                      name: visitor.name,
                      username: handle,
                      avatar: visitor.avatar,
                      isVerified: visitor.isVerified,
                    })
                  }
                  className="w-full min-h-[60px] px-4 py-2.5 flex items-center justify-between gap-3 bg-transparent border-0 text-start cursor-pointer active:bg-black/[0.04] dark:active:bg-white/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Avatar src={visitor.avatar} name={visitor.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-[16px] font-medium text-black dark:text-white truncate leading-snug">
                          {visitor.name}
                        </span>
                        {visitor.isVerified && <VerifiedBadge size={14} />}
                      </div>
                      <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate leading-snug">
                        @{handle}
                      </p>
                    </div>
                  </div>
                  <span className="text-[13px] text-[#636366] dark:text-[#98989D] shrink-0 tabular-nums">
                    {formatLocalizedTime(visitor.lastViewedAt, language)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
});
