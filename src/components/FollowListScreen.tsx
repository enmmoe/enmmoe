import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Search, Users } from 'lucide-react';
import { User } from '../types';
import { formatLocalizedNumber, useLanguage } from '../utils/i18n';
import {
  IOS_TRANSITION_ROUTE,
  getEffectiveTransition,
  getRoutePushExit,
  getRoutePushInitial,
} from '../utils/motion';
import {
  AppIcon,
  Avatar,
  BackButton,
  Button,
  EmptyState,
  SearchBar,
  VerifiedBadge,
} from './ui';

export type FollowListMode = 'followers' | 'following';

export interface FollowListScreenProps {
  mode: FollowListMode | null;
  onModeChange: (mode: FollowListMode) => void;
  onClose: () => void;
  profileUsername: string;
  profileName: string;
  isOtherUser: boolean;
  followersCount: number;
  followingCount: number;
  users: User[];
  currentUserId: string;
  followingIds: string[];
  onSelectUser: (user: User) => void;
  onToggleFollow?: (userId: string) => void;
  isInspectingUser?: boolean;
}

export const FollowListScreen: React.FC<FollowListScreenProps> = React.memo(({
  mode,
  onModeChange,
  onClose,
  profileUsername,
  profileName,
  isOtherUser,
  followersCount,
  followingCount,
  users,
  currentUserId,
  followingIds,
  onSelectUser,
  onToggleFollow,
  isInspectingUser = false,
}) => {
  const { language, isRtl, t } = useLanguage();
  const prefersReducedMotion = useReducedMotion();
  const [searchQuery, setSearchQuery] = useState('');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const screenRef = useRef<HTMLDivElement | null>(null);

  const isOpen = mode !== null;
  const cleanUsername = (profileUsername || '').replace(/^@+/, '').trim() || 'creator';

  // Reset search query when closed or profile changes
  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
    }
  }, [isOpen, cleanUsername]);

  // Reset scroll offset when switching between Subscribers and Subscriptions
  useEffect(() => {
    if (isOpen && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [isOpen, mode]);

  // Focus restoration & Escape-key handling
  useEffect(() => {
    if (!isOpen) return;
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const raf = requestAnimationFrame(() => {
      screenRef.current?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      prevFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || isInspectingUser) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isInspectingUser, onClose]);

  const trimmedQuery = searchQuery.trim();
  const filteredUsers = useMemo(() => {
    if (!trimmedQuery) return users;
    const q = trimmedQuery.toLowerCase();
    return users.filter(
      (u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q)
    );
  }, [users, trimmedQuery]);

  const activeTitle =
    mode === 'following'
      ? t('subscriptions', 'Subscriptions')
      : t('subscribers', 'Subscribers');

  const tabs: ReadonlyArray<{
    id: FollowListMode;
    label: string;
    count: number;
    buttonId: string;
  }> = [
    {
      id: 'followers',
      label: t('subscribers', 'Subscribers'),
      count: followersCount,
      buttonId: 'follow-list-tab-followers',
    },
    {
      id: 'following',
      label: t('subscriptions', 'Subscriptions'),
      count: followingCount,
      buttonId: 'follow-list-tab-following',
    },
  ];

  const routeTransition = getEffectiveTransition(
    IOS_TRANSITION_ROUTE,
    prefersReducedMotion ? true : undefined
  );

  return (
    <AnimatePresence>
      {isOpen && mode && (
        <motion.div
          key="follow-list-fullscreen"
          ref={screenRef}
          tabIndex={-1}
          role="region"
          aria-label={activeTitle}
          id="profile-follow-list-screen"
          initial={getRoutePushInitial(isRtl)}
          animate={{ x: 0, opacity: 1 }}
          exit={getRoutePushExit(isRtl)}
          transition={routeTransition}
          className="fixed inset-0 z-[45] min-h-[100dvh] w-full bg-white dark:bg-[#000000] text-black dark:text-white flex flex-col overflow-hidden outline-none select-none"
        >
          {/* Borderless iOS/Instagram Top Header */}
          <header className="sticky top-0 z-20 shrink-0 bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl pt-[env(safe-area-inset-top,0px)] border-0">
            <div className="max-w-3xl mx-auto w-full min-h-[52px] px-2 flex items-center justify-between gap-2">
              <div className="w-9 h-9 shrink-0 flex items-center justify-center">
                <BackButton id="follow-list-back-btn" onClick={onClose} />
              </div>

              <h1 className="flex-1 min-w-0 text-center text-[16px] font-semibold tracking-tight text-black dark:text-white truncate">
                @{cleanUsername}
              </h1>

              <div className="w-9 h-9 shrink-0" aria-hidden="true" />
            </div>

            {/* Borderless Segmented Capsule Tab Switcher */}
            <div className="max-w-3xl mx-auto w-full px-4 pb-2.5">
              <div
                role="tablist"
                aria-label={t('profile_sections', 'Profile sections')}
                className="grid grid-cols-2 gap-1.5 items-center border-0"
              >
                {tabs.map((tab, idx) => {
                  const isActive = mode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      id={tab.buttonId}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => onModeChange(tab.id)}
                      onKeyDown={(e) => {
                        let nextIdx: number | null = null;
                        if (e.key === 'ArrowRight') {
                          nextIdx = isRtl
                            ? (idx - 1 + tabs.length) % tabs.length
                            : (idx + 1) % tabs.length;
                        } else if (e.key === 'ArrowLeft') {
                          nextIdx = isRtl
                            ? (idx + 1) % tabs.length
                            : (idx - 1 + tabs.length) % tabs.length;
                        } else if (e.key === 'Home') {
                          nextIdx = 0;
                        } else if (e.key === 'End') {
                          nextIdx = tabs.length - 1;
                        }
                        if (nextIdx !== null) {
                          e.preventDefault();
                          const nextTab = tabs[nextIdx];
                          onModeChange(nextTab.id);
                          document.getElementById(nextTab.buttonId)?.focus();
                        }
                      }}
                      className={`min-h-[44px] h-[44px] w-full px-3 rounded-full flex items-center justify-center gap-1.5 text-[14px] border-0 cursor-pointer transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0A84FF] [-webkit-tap-highlight-color:transparent] ios-press ${
                        isActive
                          ? 'bg-[#767680]/[0.12] dark:bg-[#767680]/[0.24] text-black dark:text-white font-semibold'
                          : 'bg-transparent text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white font-medium'
                      }`}
                    >
                      <span className="truncate">{tab.label}</span>
                      <span
                        className={`tabular-nums text-[13px] shrink-0 ${
                          isActive
                            ? 'text-[#636366] dark:text-[#98989D] font-medium'
                            : 'opacity-75'
                        }`}
                      >
                        {formatLocalizedNumber(tab.count, language)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Search Filter Bar */}
            <div className="max-w-3xl mx-auto w-full px-4 pb-2.5">
              <SearchBar
                id="follow-list-search-input"
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder={t('search', 'Search')}
              />
            </div>
          </header>

          {/* Full-Height Scrollable User List */}
          <div
            ref={scrollContainerRef}
            className="flex-1 overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+20px)]"
          >
            <div className="max-w-3xl mx-auto w-full px-4">
              {filteredUsers.length === 0 ? (
                trimmedQuery ? (
                  <EmptyState
                    icon={<AppIcon icon={Search} size="hero" />}
                    title={t('no_results_for_query', 'No results for "{query}"', {
                      query: trimmedQuery,
                    })}
                    description={t('no_results', 'No results found')}
                    actionLabel={t('clear_search', 'Clear Search')}
                    onAction={() => setSearchQuery('')}
                  />
                ) : (
                  <EmptyState
                    icon={<AppIcon icon={Users} size="hero" />}
                    title={
                      mode === 'following'
                        ? 'No subscriptions yet'
                        : 'No subscribers yet'
                    }
                    description={
                      isOtherUser
                        ? mode === 'following'
                          ? `${profileName} isn't subscribed to anyone publicly.`
                          : `No public subscribers listed for ${profileName}.`
                        : 'Discover creators in Search to build your subscriptions.'
                    }
                  />
                )
              ) : (
                <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                  {filteredUsers.map((creator) => {
                    const followed = followingIds.includes(creator.id);
                    const isSelfRow = creator.id === currentUserId;
                    return (
                      <div
                        key={creator.id}
                        id={`follow-list-row-${creator.id}`}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectUser(creator)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-start bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0A84FF] focus-visible:rounded-lg ios-press"
                        >
                          <Avatar src={creator.avatar} name={creator.name} size="md" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="text-[15px] font-semibold text-black dark:text-white truncate">
                                {creator.name}
                              </span>
                              {creator.isVerified && <VerifiedBadge size={14} />}
                            </div>
                            <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate">
                              @{creator.username}
                            </p>
                          </div>
                        </button>

                        {onToggleFollow && !isSelfRow && (
                          <Button
                            variant={followed ? 'secondary' : 'primary'}
                            size="sm"
                            aria-label={
                              followed
                                ? `${t('unsubscribe', 'Unsubscribe')} ${creator.name}`
                                : t('subscribe_to_creator', 'Subscribe to {name}', {
                                    name: creator.name,
                                  })
                            }
                            title={
                              followed
                                ? t('unsubscribe', 'Unsubscribe')
                                : t('subscribe', 'Subscribe')
                            }
                            onClick={() => onToggleFollow(creator.id)}
                          >
                            {followed
                              ? t('subscribed', 'Subscribed')
                              : t('subscribe', 'Subscribe')}
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});

FollowListScreen.displayName = 'FollowListScreen';
