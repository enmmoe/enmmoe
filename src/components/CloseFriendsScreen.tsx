import React, { useMemo, useRef, useState } from 'react';
import { Check, Users } from 'lucide-react';
import { BackButton } from './BackButton';
import {
  AppIcon,
  Avatar,
  EdgeSwipeBack,
  EmptyState,
  InsetGroupedSection,
  IosLargeTitle,
  IosNavHeader,
  SearchBar,
  useNearestScrollScrolled,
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
  const rootRef = useRef<HTMLDivElement>(null);
  const isScrolled = useNearestScrollScrolled(rootRef, 12);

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
        ref={rootRef}
        id="close-friends-screen"
        dir={isRtl ? 'rtl' : 'ltr'}
        className="min-h-full w-full overflow-x-hidden flex flex-col bg-[#F2F2F7] dark:bg-black text-black dark:text-white select-none"
      >
        <IosNavHeader
          title={t('close_friends', 'Close Friends')}
          largeTitle={t('close_friends', 'Close Friends')}
          scrolled={isScrolled}
          left={<BackButton id="close-friends-back-btn" onClick={onBack} />}
          right={
            closeFriendIds.length > 0 ? (
              <span className="text-[15px] font-medium text-[#636366] dark:text-[#98989D] tabular-nums">
                {closeFriendIds.length}
              </span>
            ) : null
          }
          unscrolledBgClassName="bg-[#F2F2F7]/80 dark:bg-black/80 backdrop-blur-xl"
          scrolledBgClassName="bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl"
          subContent={
            <SearchBar
              id="close-friends-search-input"
              value={query}
              onChange={setQuery}
              placeholder={t('search_people', 'Search people...')}
              showCancelOnFocus
              cancelLabel={t('cancel', 'Cancel')}
            />
          }
        />

        <main className="flex-1 w-full max-w-2xl mx-auto pb-12 space-y-3 pt-1">
          <IosLargeTitle
            title={t('close_friends', 'Close Friends')}
            collapsed={isScrolled}
          />

          {peopleList.length === 0 ? (
            <InsetGroupedSection insetDivider="none">
              <div className="px-4 py-10">
                <EmptyState
                  icon={<AppIcon icon={Users} size="lg" />}
                  title={t('no_accounts_found', 'No Accounts Found')}
                  description={t('close_friends_empty_desc', 'People you can add to Close Friends will appear here.')}
                />
              </div>
            </InsetGroupedSection>
          ) : (
            <InsetGroupedSection insetDivider="icon">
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
            </InsetGroupedSection>
          )}
        </main>
      </div>
    </EdgeSwipeBack>
  );
};
