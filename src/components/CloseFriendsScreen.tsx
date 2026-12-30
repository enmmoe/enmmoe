import React, { useMemo, useState } from 'react';
import { Check, Users } from 'lucide-react';
import { BackButton } from './BackButton';
import {
  AppIcon,
  Avatar,
  EdgeSwipeBack,
  EmptyState,
  InsetGroupedSection,
  SearchBar,
} from './ui';
import { User } from '../types';
import { useLanguage } from '../utils/i18n';

interface CloseFriendsScreenProps {
  currentUser: User;
  creators: User[];
  onBack: () => void;
  onUpdateCloseFriends: (closeFriendIds: string[]) => void;
}

export const CloseFriendsScreen: React.FC<CloseFriendsScreenProps> = ({
  currentUser,
  creators,
  onBack,
  onUpdateCloseFriends,
}) => {
  const { t, isRtl } = useLanguage();
  const [query, setQuery] = useState('');

  const closeFriendIds = useMemo(
    () => Array.from(new Set(currentUser.closeFriendIds || [])),
    [currentUser.closeFriendIds]
  );

  const peopleList = useMemo(() => {
    const closeSet = new Set(closeFriendIds);
    const blockedSet = new Set(currentUser.blockedUserIds || []);
    const map = new Map<string, User>();

    for (const c of creators) {
      if (c.id === currentUser.id) continue;
      if (blockedSet.has(c.id) && !closeSet.has(c.id)) continue;
      map.set(c.id, c);
    }

    // Ensure existing Close Friend IDs stay visible & removable even if absent from loaded creators
    for (const id of closeFriendIds) {
      if (id === currentUser.id || map.has(id)) continue;
      map.set(id, {
        id,
        name: id,
        username: id.replace(/^@/, ''),
        avatar: '',
      } as User);
    }

    const q = query.trim().toLowerCase();
    return Array.from(map.values())
      .filter((person) => {
        if (!q) return true;
        return (
          person.name.toLowerCase().includes(q) ||
          person.username.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aSelected = closeSet.has(a.id) ? 0 : 1;
        const bSelected = closeSet.has(b.id) ? 0 : 1;
        if (aSelected !== bSelected) return aSelected - bSelected;
        return a.name.localeCompare(b.name);
      });
  }, [creators, currentUser.id, currentUser.blockedUserIds, closeFriendIds, query]);

  const toggleCloseFriend = (personId: string) => {
    const exists = closeFriendIds.includes(personId);
    const next = exists
      ? closeFriendIds.filter((id) => id !== personId)
      : [...closeFriendIds, personId];
    onUpdateCloseFriends(next);
  };

  return (
    <EdgeSwipeBack onBack={onBack}>
      <div
        id="close-friends-screen"
        dir={isRtl ? 'rtl' : 'ltr'}
        className="min-h-full w-full overflow-x-hidden flex flex-col bg-white dark:bg-[#000000] text-black dark:text-white select-none"
      >
        <header className="sticky top-0 z-30 pt-safe bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl border-0">
          <div className="max-w-2xl mx-auto flex items-center gap-2.5 px-3 min-h-[52px]">
            <BackButton id="close-friends-back-btn" onClick={onBack} />
            <h1 className="flex-1 min-w-0 text-[17px] font-semibold tracking-tight text-black dark:text-white text-start truncate">
              {t('close_friends', 'Close Friends')}
            </h1>
            {closeFriendIds.length > 0 && (
              <span className="pe-1 text-[15px] font-medium text-[#8E8E93] dark:text-[#98989D] tabular-nums shrink-0">
                {closeFriendIds.length}
              </span>
            )}
          </div>
          <div className="max-w-2xl mx-auto px-4 pb-2.5 pt-0.5">
            <SearchBar
              id="close-friends-search-input"
              value={query}
              onChange={setQuery}
              placeholder={t('search_people', 'Search people...')}
              showCancelOnFocus
              cancelLabel={t('cancel', 'Cancel')}
            />
          </div>
        </header>

        <main className="flex-1 w-full max-w-2xl mx-auto pb-[max(3rem,env(safe-area-inset-bottom,12px))] space-y-3 pt-1">
          {peopleList.length === 0 ? (
            <div className="px-4 py-10">
              <EmptyState
                icon={<AppIcon icon={Users} size="lg" />}
                title={t('no_accounts_found', 'No Accounts Found')}
                description={t('close_friends_empty_desc', 'People you can add to Close Friends will appear here')}
              />
            </div>
          ) : (
            <InsetGroupedSection
              variant="plain"
              className="[&>div]:border-0 [&>div>div[aria-hidden]]:ms-[54px]"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
              insetDivider="icon"
            >
              {peopleList.map((person) => {
                const isSelected = closeFriendIds.includes(person.id);
                return (
                  <button
                    key={person.id}
                    id={`close-friend-row-${person.id}`}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleCloseFriend(person.id)}
                    className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3 text-start cursor-pointer transition-opacity active:opacity-70"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <Avatar src={person.avatar} name={person.name} size="sm" />
                      <div className="min-w-0">
                        <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] truncate leading-snug">
                          {person.name}
                        </p>
                        <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] truncate leading-snug">
                          @{person.username.replace(/^@/, '')}
                        </p>
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`w-6 h-6 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                          : 'border-[#C7C7CC] dark:border-[#48484A]'
                      }`}
                    >
                      {isSelected && <AppIcon icon={Check} size="xs" weight="emphasis" />}
                    </span>
                  </button>
                );
              })}
            </InsetGroupedSection>
          )}
        </main>
      </div>
    </EdgeSwipeBack>
  );
};
