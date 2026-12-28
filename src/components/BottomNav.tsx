import React, { useState, useEffect, useRef } from 'react';
import { NavDestination } from '../types';
import { useLanguage } from '../utils/i18n';
import { triggerHaptic } from '../utils/telegram';
import { User } from 'lucide-react';
import { AppIcon, ENMMOE_ICON_WEIGHT } from './ui/Icon';

interface BottomNavProps {
  activeTab: NavDestination;
  onTabChange: (tab: NavDestination) => void;
  onPrefetchTab?: (tab: NavDestination) => void;
  onOpenAccountSwitcher?: () => void;
  hasMultipleAccounts?: boolean;
  unreadMessagesCount?: number;
  userAvatar?: string;
  userName?: string;
  theme?: 'light' | 'dark';
}

const SEARCH_CAT_PATH =
  'M13.25 3.19Q13.7 2.29 13.79 2.26Q13.88 2.24 13.91 2.32Q13.94 2.4 13.57 3.06Q13.2 3.73 13.09 4.14Q12.99 4.55 12.8 4.61Q12.61 4.66 12.4 4.42Q12.19 4.18 11.98 4.28Q11.77 4.37 12.15 5.15Q12.52 5.93 12.59 6.37Q12.66 6.82 12.36 7.1Q12.06 7.38 11.75 7.21Q11.43 7.04 11.37 7.09Q11.3 7.14 11.21 7.5Q11.11 7.85 11.12 8.55Q11.13 9.26 11.35 9.36Q11.58 9.45 11.79 9.42Q12 9.39 12.47 8.43Q12.94 7.48 13.41 6.86Q13.88 6.25 13.91 6.33Q13.94 6.41 13.18 7.92Q12.42 9.42 12.44 9.57Q12.47 9.73 12.63 9.76Q12.79 9.79 13.21 8.92Q13.63 8.05 14.37 7.03Q15.11 6.02 15.25 5.46Q15.4 4.89 15.61 4.86Q15.82 4.83 16.21 5.27Q16.61 5.72 17.06 6.43Q17.52 7.14 17.8 7.83Q18.08 8.51 18.35 9.48Q18.62 10.44 18.56 11.98Q18.5 13.53 18.71 13.56Q18.92 13.59 20.17 13.09Q21.41 12.59 22.01 12.49Q22.61 12.4 22.58 12.48Q22.55 12.56 20.73 13.44Q18.91 14.32 18.99 14.4Q19.07 14.48 20.3 14.24Q21.53 14 22.51 14.03Q23.5 14.06 21.26 14.59Q19.02 15.11 19.05 15.19Q19.08 15.28 20.3 15.49Q21.51 15.7 21.93 15.86Q22.35 16.02 22.32 16.1Q22.29 16.18 21.78 16.19Q21.27 16.2 20.31 16.08Q19.34 15.95 19.18 16.12Q19.02 16.28 19.05 16.42Q19.08 16.57 19.56 16.74Q20.04 16.91 20.33 17.2Q20.62 17.49 20.77 17.79Q20.93 18.09 21.07 18.6Q21.2 19.11 21.08 19.5Q20.96 19.9 21.07 20.16Q21.19 20.42 21.16 20.7Q21.14 20.98 20.94 21.11Q20.73 21.23 20.49 21.24Q20.25 21.26 20.04 21.44Q19.83 21.62 19.46 21.62Q19.08 21.62 18.88 21.51Q18.68 21.41 18.36 21.58Q18.03 21.76 17.71 21.63Q17.39 21.5 16.94 21.56Q16.5 21.62 16 21.07Q15.51 20.53 15.15 20.43Q14.8 20.34 9.75 20.14Q4.71 19.95 4.39 20.02Q4.07 20.1 3.96 20.43Q3.85 20.77 3.69 20.94Q3.52 21.1 3.28 21.05Q3.04 21 2.83 21.18Q2.62 21.36 2.43 21.25Q2.25 21.15 2.05 21.26Q1.86 21.37 1.37 21.21Q0.89 21.05 0.77 20.85Q0.65 20.65 0.57 20.07Q0.5 19.5 0.79 18.43Q1.08 17.36 1.54 17.04Q1.99 16.71 2.24 16.72Q2.49 16.73 2.96 17.04Q3.43 17.35 3.51 17.31Q3.59 17.28 3.47 17.03Q3.35 16.78 2.35 16.29Q1.36 15.79 1.27 15.64Q1.18 15.49 1.32 15.4Q1.47 15.32 2.19 15.69Q2.91 16.05 3.24 16.09Q3.57 16.13 2.56 15.28Q1.55 14.43 1.58 14.3Q1.6 14.16 2.25 14.59Q2.91 15.02 3.18 15.06Q3.44 15.1 2.51 13.74Q1.57 12.38 1.65 12.23Q1.73 12.09 1.79 12.14Q1.86 12.19 2.76 13.4Q3.67 14.61 3.77 13.95Q3.86 13.29 3.86 12.97Q3.85 12.66 3.15 11.28Q2.46 9.91 2.13 8.93Q1.81 7.96 1.68 7.2Q1.55 6.44 1.7 6.4Q1.86 6.36 2.15 6.46Q2.44 6.56 3.44 7.48Q4.45 8.4 4.47 8.26Q4.5 8.13 4.33 7.73Q4.16 7.33 4.29 7.24Q4.43 7.16 4.87 8.21Q5.3 9.26 5.59 9.54Q5.87 9.82 5.95 9.74Q6.03 9.66 5.85 8.96Q5.66 8.26 5.17 6.95Q4.67 5.65 4.75 5.51Q4.83 5.36 5.74 7.66Q6.65 9.95 6.68 9.16Q6.71 8.37 6.61 7.82Q6.52 7.27 6.61 7.24Q6.69 7.22 6.82 7.54Q6.95 7.87 7.03 8.69Q7.12 9.52 7.21 9.68Q7.31 9.84 7.7 9.66Q8.09 9.48 8.85 9.34Q9.61 9.19 9.71 8.78Q9.82 8.37 9.82 7.27Q9.82 6.17 9.91 6.08Q9.99 5.99 10.04 7.56Q10.09 9.13 10.37 9.16Q10.64 9.19 10.75 8.34Q10.87 7.48 11.02 6.99Q11.18 6.49 11.34 6.46Q11.5 6.43 11.73 6.71Q11.97 6.99 12.18 6.9Q12.39 6.8 12.39 6.49Q12.39 6.19 11.95 5.39Q11.51 4.6 11.51 4.29Q11.51 3.99 11.61 3.89Q11.71 3.79 11.89 3.78Q12.08 3.78 12.44 3.94Q12.79 4.1 13.25 3.19ZM14.18 15.08Q14.04 15.05 13.36 15.28Q12.68 15.5 12.87 16.01Q13.05 16.52 12.98 16.77Q12.91 17.02 12.72 17.22Q12.53 17.43 12.06 17.45Q11.58 17.48 11.26 17.3Q10.93 17.12 10.84 17.22Q10.74 17.31 10.62 17.76Q10.5 18.2 10.77 18.3Q11.05 18.4 11.31 18.34Q11.58 18.28 11.83 18.34Q12.08 18.4 12.76 18.24Q13.44 18.07 13.73 17.78Q14.02 17.49 14.18 17.06Q14.33 16.63 14.39 16.07Q14.46 15.5 14.39 15.31Q14.33 15.11 14.18 15.08ZM5.44 15.22Q5.22 15.07 5.13 15.22Q5.05 15.37 4.99 15.95Q4.93 16.52 5.18 17.16Q5.43 17.8 5.92 18.02Q6.4 18.25 6.84 18.25Q7.28 18.25 7.32 17.9Q7.36 17.56 7.25 17.27Q7.15 16.99 6.77 17.18Q6.39 17.36 6.2 17.35Q6.02 17.35 5.88 17.22Q5.74 17.1 5.59 16.55Q5.45 16 5.55 15.69Q5.66 15.37 5.44 15.22ZM11.93 16.11Q11.71 15.95 11.54 16.17Q11.37 16.39 11.59 16.55Q11.81 16.7 11.97 16.6Q12.13 16.5 12.14 16.38Q12.15 16.26 11.93 16.11ZM6.23 15.99Q6.14 15.95 6.11 16.04Q6.08 16.12 6.17 16.21Q6.26 16.29 6.28 16.16Q6.31 16.02 6.23 15.99Z';

const CatGlyph: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    preserveAspectRatio="xMidYMid meet"
    className={className}
    fill="currentColor"
    aria-hidden="true"
  >
    <path d={SEARCH_CAT_PATH} fillRule="evenodd" clipRule="evenodd" />
  </svg>
);

const HomeNavIcon: React.FC<{ active: boolean }> = ({ active }) =>
  active ? (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className="w-[24px] h-[24px] transition-opacity duration-200 opacity-100"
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
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-[24px] h-[24px] transition-opacity duration-200 opacity-85"
      aria-hidden="true"
    >
      <path d="M9.45 20.4H6.5C4.84 20.4 3.5 19.06 3.5 17.4V10.75C3.5 9.86 3.91 9.02 4.61 8.47L10.45 3.89C11.36 3.18 12.64 3.18 13.55 3.89L19.39 8.47C20.09 9.02 20.5 9.86 20.5 10.75V17.4C20.5 19.06 19.16 20.4 17.5 20.4H14.55V15.35C14.55 13.94 13.41 12.8 12 12.8C10.59 12.8 9.45 13.94 9.45 15.35V20.4Z" />
    </svg>
  );

const StoriesNavIcon: React.FC<{ active: boolean }> = ({ active }) =>
  active ? (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className="w-[24px] h-[24px] opacity-100 transition-opacity duration-200"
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
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-[24px] h-[24px] opacity-85 transition-opacity duration-200"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="6" />
      <path d="M9.95 9.42C9.95 8.68 10.76 8.23 11.39 8.62L15.33 11.08C15.92 11.45 15.92 12.3 15.33 12.67L11.39 15.13C10.76 15.52 9.95 15.07 9.95 14.33V9.42Z" />
    </svg>
  );

export function MessagesNavIcon({ active = false }: { active?: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-[24px] h-[24px] shrink-0 transition-transform duration-200 rtl:-scale-x-100"
      aria-hidden="true"
    >
      {active ? (
        /* Authentic iOS message.fill */
        <path
          d="M12 2.75C6.62 2.75 2.25 6.68 2.25 11.53c0 2.38 1.05 4.54 2.76 6.13-.26 1.25-.92 2.58-1.66 3.44-.24.28-.06.72.31.68 1.69-.18 3.63-.77 4.92-1.56 1.08.35 2.23.54 3.42.54 5.38 0 9.75-3.93 9.75-8.78S17.38 2.75 12 2.75Z"
          fill="currentColor"
        />
      ) : (
        /* Smooth iOS message outline matching HomeNavIcon weight */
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

const SearchNavIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={active ? 2.2 : 1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`w-[24px] h-[24px] transition-opacity duration-200 ${active ? 'opacity-100' : 'opacity-85'}`}
    aria-hidden="true"
  >
    <circle cx="10.8" cy="10.8" r="6.8" />
    <path d="M15.8 15.8L20 20" />
  </svg>
);

const ProfileFallbackIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <AppIcon
    icon={User}
    size="xl"
    active={active}
    filledWhenActive
    className={`transition-opacity duration-200 ${active ? 'opacity-100' : 'opacity-80'}`}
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
  const longPressTriggeredRef = useRef(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [userAvatar]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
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
          return (
            <button
              key={id}
              id={`nav-btn-${id}`}
              type="button"
              onClick={() => {
                if (isProfile && longPressTriggeredRef.current) {
                  longPressTriggeredRef.current = false;
                  return;
                }
                onTabChange(id);
              }}
              onPointerDown={() => {
                if (!isProfile || !onOpenAccountSwitcher) return;
                longPressTriggeredRef.current = false;
                clearLongPress();
                longPressTimerRef.current = setTimeout(() => {
                  longPressTriggeredRef.current = true;
                  triggerHaptic('medium');
                  onOpenAccountSwitcher();
                }, 480);
              }}
              onPointerUp={clearLongPress}
              onPointerLeave={clearLongPress}
              onPointerCancel={clearLongPress}
              onContextMenu={(e) => {
                if (isProfile && onOpenAccountSwitcher) {
                  e.preventDefault();
                  clearLongPress();
                  onOpenAccountSwitcher();
                }
              }}
              onPointerEnter={() => onPrefetchTab?.(id)}
              onTouchStart={() => onPrefetchTab?.(id)}
              onFocus={() => onPrefetchTab?.(id)}
              aria-label={
                isProfile && onOpenAccountSwitcher
                  ? `${label} — ${t('accounts_switcher_title', 'Accounts')}`
                  : label
              }
              title={label}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex items-center justify-center min-h-[44px] h-full w-full bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-[#0A84FF] [-webkit-tap-highlight-color:transparent] transition-colors ios-press ${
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
                        className={`w-[26px] h-[26px] aspect-square rounded-full overflow-hidden ${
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

                  {id === 'profile' && hasMultipleAccounts && (
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-0.5 -end-0.5 w-2 h-2 rounded-full bg-[#0A84FF] border-[1.5px] border-white dark:border-black"
                    />
                  )}

                  {id === 'messages' && unreadMessagesCount > 0 && (
                    <span className="absolute -top-1.5 -end-2.5 z-20 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF3B30] text-white text-[11px] font-semibold flex items-center justify-center leading-none border-[1.5px] border-white dark:border-black tabular-nums">
                      {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                    </span>
                  )}
                </div>
              </div>
              <span className="sr-only">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
});
