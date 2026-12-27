import React, { useMemo, useState } from 'react';
import { Check, Search, Users, X } from 'lucide-react';
import { BackButton } from './BackButton';
import { AppIcon, Avatar, EmptyState } from './ui';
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
    <div
      id="close-friends-screen"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="min-h-full w-full overflow-x-hidden flex flex-col bg-[#F2F2F7] dark:bg-black text-black dark:text-white select-none"
    >
      {/* Native iOS Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/92 dark:bg-[#1C1C1E]/92 backdrop-blur-md pt-safe border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-2xl mx-auto h-12 px-4 flex items-center justify-between gap-2">
          <div className="min-w-[76px] shrink-0 flex items-center justify-start">
            <BackButton id="close-friends-back-btn" onClick={onBack} />
          </div>

          <h1 className="text-[17px] font-semibold tracking-tight truncate text-center">
            {t('close_friends', 'Close Friends')}
          </h1>

          <div className="min-w-[76px] shrink-0 flex items-center justify-end">
            {closeFriendIds.length > 0 && (
              <span className="text-[15px] text-[#636366] dark:text-[#98989D] tabular-nums">
                {closeFriendIds.length}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Full-width compact continuous list */}
      <main className="flex-1 w-full max-w-2xl mx-auto pb-12">
        <div className="w-full bg-white dark:bg-[#1C1C1E] border-b border-black/[0.06] dark:border-white/[0.08] px-4 py-2.5">
          <div className="flex items-center gap-2 px-3 h-9 rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E]">
            <Search className="w-4 h-4 text-[#636366] dark:text-[#98989D] shrink-0" />
            <input
              id="close-friends-search-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('search_people', 'Search people...')}
              className="w-full bg-transparent text-[15px] text-black dark:text-white placeholder:text-[#636366] dark:placeholder:text-[#98989D] outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t('clear_all', 'Clear all')}
                className="w-4 h-4 rounded-full bg-[#8E8E93]/30 text-[#636366] dark:text-[#98989D] inline-flex items-center justify-center hover:opacity-80 cursor-pointer shrink-0 transition-opacity"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        </div>

        {peopleList.length === 0 ? (
          <div className="bg-white dark:bg-[#1C1C1E] px-4 py-10">
            <EmptyState
              icon={<Users className="w-7 h-7" />}
              title={t('no_accounts_found', 'No Accounts Found')}
              description={t('close_friends_empty_desc', 'People you can add to Close Friends will appear here.')}
            />
          </div>
        ) : (
          <div className="w-full bg-white dark:bg-[#1C1C1E] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {peopleList.map((person) => {
              const isSelected = closeFriendIds.includes(person.id);
              return (
                <button
                  key={person.id}
                  id={`close-friend-row-${person.id}`}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleCloseFriend(person.id)}
                  className="w-full min-h-[56px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Avatar src={person.avatar} name={person.name} size="sm" />
                    <div className="min-w-0">
                      <p className="text-[16px] font-normal text-black dark:text-white truncate leading-snug">
                        {person.name}
                      </p>
                      <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate leading-snug">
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
          </div>
        )}
      </main>
    </div>
  );
};
