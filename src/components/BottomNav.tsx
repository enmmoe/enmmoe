import React, { useState, useEffect, useRef } from 'react';
import { NavDestination } from '../types';
import { useLanguage } from '../utils/i18n';
import { triggerHaptic } from '../utils/telegram';
import { AppIcon, AppIconProps } from './ui/Icon';

interface BottomNavProps {
  activeTab: NavDestination;
  onTabChange: (tab: NavDestination) => void;
  onPrefetchTab?: (tab: NavDestination) => void;
  onOpenAccountSwitcher?: () => void;
  hasMultipleAccounts?: boolean;
  unreadMessagesCount?: number;
  userAvatar?: string;
  userName?: string;
}

export function HomeNavIcon({ active = false }: { active?: boolean }) {
  return active ? (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      className="w-[24px] h-[24px] shrink-0 transition-opacity duration-200 opacity-100"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10.42 3.38C11.34 2.66 12.66 2.66 13.58 3.38L19.86 8.27C20.58 8.83 21 9.69 21 10.6V17.4C21 19.39 19.39 21 17.4 21H6.6C4.61 21 3 19.39 3 17.4V10.6C3 9.69 3.42 8.83 4.14 8.27L10.42 3.38ZM9.5 21V15.5C9.5 14.12 10.62 13 12 13C13.38 13 14.5 14.12 14.5 15.5V21H9.5Z"
      />
    </svg>
  ) : (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
      className="w-[24px] h-[24px] shrink-0 transition-opacity duration-200 opacity-85"
      aria-hidden="true"
    >
      <path d="M9.45 20.4H6.5C4.84 20.4 3.5 19.06 3.5 17.4V10.75C3.5 9.86 3.91 9.02 4.61 8.47L10.45 3.89C11.36 3.18 12.64 3.18 13.55 3.89L19.39 8.47C20.09 9.02 20.5 9.86 20.5 10.75V17.4C20.5 19.06 19.16 20.4 17.5 20.4H14.55V15.35C14.55 13.94 13.41 12.8 12 12.8C10.59 12.8 9.45 13.94 9.45 15.35V20.4Z" />
    </svg>
  );
}

export function StoriesNavIcon({ active = false }: { active?: boolean }) {
  return active ? (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      className="w-[24px] h-[24px] shrink-0 opacity-100 transition-opacity duration-200"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M9 2.6H15C18.53 2.6 21.4 5.47 21.4 9V15C21.4 18.53 18.53 21.4 15 21.4H9C5.47 21.4 2.6 18.53 2.6 15V9C2.6 5.47 5.47 2.6 9 2.6ZM9.75 9.16C9.75 8.32 10.67 7.81 11.39 8.26L15.72 10.95C16.39 11.36 16.39 12.34 15.72 12.75L11.39 15.44C10.67 15.89 9.75 15.38 9.75 14.54V9.16Z"
      />
    </svg>
  ) : (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
      className="w-[24px] h-[24px] shrink-0 opacity-85 transition-opacity duration-200"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="6" />
      <path d="M9.95 9.42C9.95 8.68 10.76 8.23 11.39 8.62L15.33 11.08C15.92 11.45 15.92 12.3 15.33 12.67L11.39 15.13C10.76 15.52 9.95 15.07 9.95 14.33V9.42Z" />
    </svg>
  );
}

export function MessagesNavIcon({ active = false }: { active?: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`w-[24px] h-[24px] shrink-0 transition-opacity duration-200 rtl:-scale-x-100 ${
        active ? 'opacity-100' : 'opacity-85'
      }`}
      aria-hidden="true"
    >
      {active ? (
        /* iOS message.fill */
        <path
          d="M12 2.75C6.62 2.75 2.25 6.68 2.25 11.53c0 2.38 1.05 4.54 2.76 6.13-.26 1.25-.92 2.58-1.66 3.44-.24.28-.06.72.31.68 1.69-.18 3.63-.77 4.92-1.56 1.08.35 2.23.54 3.42.54 5.38 0 9.75-3.93 9.75-8.78S17.38 2.75 12 2.75Z"
          fill="currentColor"
        />
      ) : (
        /* Smooth iOS message outline */
        <path
          d="M12 3C6.89 3 2.75 6.76 2.75 11.4c0 2.27.99 4.33 2.61 5.85-.24 1.18-.85 2.43-1.53 3.24-.17.2-.04.51.22.49 1.56-.16 3.35-.71 4.54-1.44 1.05.33 2.2.51 3.41.51 5.11 0 9.25-3.76 9.25-8.4S17.11 3 12 3Z"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export function SearchNavIcon({ active = false }: { active?: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`w-[24px] h-[24px] shrink-0 transition-opacity duration-200 ${
        active ? 'opacity-100' : 'opacity-85'
      }`}
      aria-hidden="true"
    >
      <circle
        cx="10.75"
        cy="10.75"
        r="7.5"
        stroke="currentColor"
        strokeWidth={active ? 2.4 : 1.9}
      />
      <path
        d="M16.25 16.25L21 21"
        stroke="currentColor"
        strokeWidth={active ? 2.4 : 1.9}
        strokeLinecap="round"
      />
    </svg>
  );
}

const ProfilePersonGlyph: AppIconProps['icon'] = ({
  size = 24,
  strokeWidth = 1.8,
  strokeLinecap = 'round',
  strokeLinejoin = 'round',
  fill = 'none',
  className = '',
  ...rest
}) => {
  const isFilled = fill === 'currentColor';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`.trim()}
      {...rest}
    >
      {isFilled ? (
        <>
          <circle cx="12" cy="7.25" r="4.25" fill="currentColor" />
          <path
            d="M12 13.75c-4.65 0-8.25 2.4-8.25 5.75 0 .97.78 1.75 1.75 1.75h13c.97 0 1.75-.78 1.75-1.75 0-3.35-3.6-5.75-8.25-5.75Z"
            fill="currentColor"
          />
        </>
      ) : (
        <>
          <circle
            cx="12"
            cy="7.5"
            r="4"
            stroke="currentColor"
            strokeWidth={strokeWidth}
          />
          <path
            d="M12 14c-4.15 0-7.5 2.2-7.5 5.35 0 .77.63 1.4 1.4 1.4h12.2c.77 0 1.4-.63 1.4-1.4 0-3.15-3.35-5.35-7.5-5.35Z"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap={strokeLinecap}
            strokeLinejoin={strokeLinejoin}
          />
        </>
      )}
    </svg>
  );
};

const ProfileFallbackIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <AppIcon
    icon={ProfilePersonGlyph}
    size="xl"
    active={active}
    filledWhenActive
    className={`transition-opacity duration-200 ${active ? 'opacity-100' : 'opacity-85'}`}
  />
);

export const BottomNav: React.FC<BottomNavProps> = React.memo(({
  activeTab,
  onTabChange,
  onPrefetchTab,
  onOpenAccountSwitcher,
  hasMultipleAccounts = false,
  unreadMessagesCount = 0,
  userAvatar,
  userName,
}) => {
  const { t } = useLanguage();
  const [avatarFailed, setAvatarFailed] = useState(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetSuppressionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);

  const safeUnreadMessagesCount = Math.max(0, Math.floor(unreadMessagesCount || 0));

  useEffect(() => {
    setAvatarFailed(false);
  }, [userAvatar]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
      if (resetSuppressionTimerRef.current) {
        clearTimeout(resetSuppressionTimerRef.current);
      }
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const clearResetSuppressionTimer = () => {
    if (resetSuppressionTimerRef.current) {
      clearTimeout(resetSuppressionTimerRef.current);
      resetSuppressionTimerRef.current = null;
    }
  };

  const scheduleResetLongPressFlag = () => {
    clearResetSuppressionTimer();
    resetSuppressionTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = false;
      resetSuppressionTimerRef.current = null;
    }, 60);
  };

  const navItems: Array<{ id: NavDestination; label: string }> = [
    { id: 'home', label: t('nav_home', 'Home') },
    { id: 'pulse', label: 'enmmoe+' },
    { id: 'messages', label: t('nav_messages', 'Messages') },
    { id: 'discover', label: t('nav_discover', 'Discover') },
    { id: 'profile', label: t('nav_profile', 'Profile') },
  ];

  return (
    <nav
      id="ios-tab-bar"
      aria-label={t('main_navigation', 'Main Navigation')}
      className="shrink-0 w-full z-40 bg-white/90 dark:bg-[#000000]/90 backdrop-blur-xl border-t-[0.5px] border-black/[0.08] dark:border-white/[0.12] select-none"
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      <div className="grid grid-cols-5 h-[56px] max-w-2xl mx-auto px-2">
        {navItems.map(({ id, label }) => {
          const isActive = activeTab === id;
          const isProfile = id === 'profile';
          const isMessages = id === 'messages';
          const buttonAriaLabel =
            isProfile && onOpenAccountSwitcher && hasMultipleAccounts
              ? `${label} — ${t('accounts_switcher_title', 'Accounts')}`
              : isMessages && safeUnreadMessagesCount > 0
              ? `${label}, ${safeUnreadMessagesCount} ${t('unread_label', 'Unread')}`
              : label;

          return (
            <button
              key={id}
              id={`nav-btn-${id}`}
              type="button"
              onClick={() => {
                if (isProfile && longPressTriggeredRef.current) {
                  clearResetSuppressionTimer();
                  longPressTriggeredRef.current = false;
                  return;
                }
                onTabChange(id);
              }}
              onPointerDown={(e) => {
                if (!isProfile || !onOpenAccountSwitcher || e.button !== 0) return;
                clearResetSuppressionTimer();
                longPressTriggeredRef.current = false;
                clearLongPress();
                longPressTimerRef.current = setTimeout(() => {
                  longPressTriggeredRef.current = true;
                  triggerHaptic('medium');
                  onOpenAccountSwitcher();
                }, 480);
              }}
              onPointerUp={() => {
                clearLongPress();
                if (isProfile && longPressTriggeredRef.current) {
                  scheduleResetLongPressFlag();
                }
              }}
              onPointerLeave={clearLongPress}
              onPointerCancel={() => {
                clearLongPress();
                clearResetSuppressionTimer();
                longPressTriggeredRef.current = false;
              }}
              onContextMenu={(e) => {
                if (isProfile && onOpenAccountSwitcher) {
                  e.preventDefault();
                  clearLongPress();
                  if (longPressTriggeredRef.current) {
                    clearResetSuppressionTimer();
                    longPressTriggeredRef.current = false;
                    return;
                  }
                  onOpenAccountSwitcher();
                }
              }}
              onPointerEnter={() => onPrefetchTab?.(id)}
              onTouchStart={() => onPrefetchTab?.(id)}
              onFocus={() => onPrefetchTab?.(id)}
              aria-label={buttonAriaLabel}
              title={label}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex items-center justify-center min-h-[44px] h-full w-full bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0A84FF] [-webkit-tap-highlight-color:transparent] transition-colors ios-press ${
                isActive ? 'text-black dark:text-white' : 'text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white'
              }`}
            >
              <div
                className={`relative flex items-center justify-center rounded-full transition-colors duration-200 ${
                  isActive
                    ? 'w-[60px] h-[38px] bg-[#767680]/[0.12] dark:bg-[#767680]/[0.24]'
                    : 'w-[48px] h-[38px]'
                }`}
              >
                <div className="relative flex items-center justify-center w-6 h-6">
                  {id === 'home' && <HomeNavIcon active={isActive} />}
                  {id === 'pulse' && <StoriesNavIcon active={isActive} />}
                  {id === 'messages' && <MessagesNavIcon active={isActive} />}
                  {id === 'discover' && <SearchNavIcon active={isActive} />}
                  {id === 'profile' &&
                    (userAvatar && !avatarFailed ? (
                      <div
                        className={`w-6 h-6 aspect-square rounded-full overflow-hidden ${
                          isActive
                            ? 'ring-[2px] ring-black/80 dark:ring-white/90'
                            : 'ring-1 ring-black/15 dark:ring-white/20'
                        }`}
                      >
                        <img
                          src={userAvatar}
                          alt={userName || label}
                          decoding="async"
                          onError={() => setAvatarFailed(true)}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <ProfileFallbackIcon active={isActive} />
                    ))}

                  {isProfile && hasMultipleAccounts && (
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-0.5 -end-0.5 w-2 h-2 rounded-full bg-[#0A84FF] border-[1.5px] border-white dark:border-black"
                    />
                  )}

                  {isMessages && safeUnreadMessagesCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-2 -end-3 z-20 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF3B30] text-white text-[11px] font-semibold flex items-center justify-center leading-none border-[1.5px] border-white dark:border-black tabular-nums"
                    >
                      {safeUnreadMessagesCount > 99 ? '99+' : safeUnreadMessagesCount}
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </nav>
  );
});
