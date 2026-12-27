import React, { useMemo } from 'react';
import { UserMinus } from 'lucide-react';
import { BackButton } from './BackButton';
import { Avatar, Button, EmptyState } from './ui';
import { User } from '../types';
import { useLanguage } from '../utils/i18n';

interface BlockedAccountsScreenProps {
  currentUser: User;
  creators: User[];
  onBack: () => void;
  onUnblock: (userId: string) => void;
}

export const BlockedAccountsScreen: React.FC<BlockedAccountsScreenProps> = ({
  currentUser,
  creators,
  onBack,
  onUnblock,
}) => {
  const { t, isRtl } = useLanguage();

  const blockedUsers = useMemo(() => {
    const ids = Array.from(new Set(currentUser.blockedUserIds || []));
    const byId = new Map(creators.map((c) => [c.id, c]));
    return ids.map((id) => {
      const found = byId.get(id);
      if (found) return found;
      return {
        id,
        name: t('blocked', 'Blocked'),
        username: id.replace(/^@/, ''),
        avatar: '',
      } as User;
    });
  }, [currentUser.blockedUserIds, creators, t]);

  return (
    <div
      id="blocked-accounts-screen"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="min-h-full w-full overflow-x-hidden flex flex-col bg-[#F2F2F7] dark:bg-black text-black dark:text-white select-none"
    >
      {/* Native iOS Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/92 dark:bg-[#1C1C1E]/92 backdrop-blur-md pt-safe border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-2xl mx-auto h-12 px-4 flex items-center justify-between gap-2">
          <div className="min-w-[76px] shrink-0 flex items-center justify-start">
            <BackButton id="blocked-accounts-back-btn" onClick={onBack} />
          </div>

          <h1 className="text-[17px] font-semibold tracking-tight truncate text-center">
            {t('blocked_accounts', 'Blocked Accounts')}
          </h1>

          <div className="min-w-[76px] shrink-0" />
        </div>
      </header>

      {/* Full-width compact continuous list */}
      <main className="flex-1 w-full max-w-2xl mx-auto pb-12">
        {blockedUsers.length === 0 ? (
          <div className="bg-white dark:bg-[#1C1C1E] px-4 py-10">
            <EmptyState
              icon={<UserMinus className="w-7 h-7" />}
              title={t('no_blocked_accounts', 'No blocked accounts')}
              description={t('blocked_accounts_empty_desc', 'Accounts you block will appear here.')}
            />
          </div>
        ) : (
          <div className="w-full bg-white dark:bg-[#1C1C1E] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {blockedUsers.map((person) => (
              <div
                key={person.id}
                id={`blocked-user-row-${person.id}`}
                className="w-full min-h-[56px] px-4 py-2.5 flex items-center justify-between gap-3"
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
                <Button
                  id={`unblock-user-btn-${person.id}`}
                  variant="secondary"
                  size="sm"
                  onClick={() => onUnblock(person.id)}
                  className="text-[#0A84FF] font-medium shrink-0"
                >
                  {t('unblock', 'Unblock')}
                </Button>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
