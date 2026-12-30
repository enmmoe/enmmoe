import React, { useMemo } from 'react';
import { UserMinus } from 'lucide-react';
import { BackButton } from './BackButton';
import {
  AppIcon,
  Avatar,
  Button,
  EdgeSwipeBack,
  EmptyState,
  InsetGroupedSection,
} from './ui';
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
    <EdgeSwipeBack onBack={onBack}>
      <div
        id="blocked-accounts-screen"
        dir={isRtl ? 'rtl' : 'ltr'}
        className="min-h-full w-full overflow-x-hidden flex flex-col bg-white dark:bg-[#000000] text-black dark:text-white select-none"
      >
        <header className="sticky top-0 z-30 pt-safe bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl border-0">
          <div className="max-w-2xl mx-auto flex items-center gap-2.5 px-3 min-h-[52px]">
            <BackButton id="blocked-accounts-back-btn" onClick={onBack} />
            <h1 className="text-[17px] font-semibold tracking-tight text-black dark:text-white text-start truncate">
              {t('blocked_accounts', 'Blocked Accounts')}
            </h1>
          </div>
        </header>

        <main className="flex-1 w-full max-w-2xl mx-auto pb-[max(3rem,env(safe-area-inset-bottom,12px))] space-y-4 pt-2">
          {blockedUsers.length === 0 ? (
            <div className="px-4 py-10">
              <EmptyState
                icon={<AppIcon icon={UserMinus} size="lg" />}
                title={t('no_blocked_accounts', 'No blocked accounts')}
                description={t('blocked_accounts_empty_desc', 'Accounts you block will appear here')}
              />
            </div>
          ) : (
            <InsetGroupedSection
              variant="plain"
              className="[&>div]:border-0 [&>div>div[aria-hidden]]:ms-[54px]"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
              insetDivider="icon"
            >
              {blockedUsers.map((person) => (
                <div
                  key={person.id}
                  id={`blocked-user-row-${person.id}`}
                  className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <Avatar src={person.avatar} name={person.name} size="sm" />
                    <div className="min-w-0 text-start">
                      <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] truncate leading-snug">
                        {person.name}
                      </p>
                      <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] truncate leading-snug">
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
            </InsetGroupedSection>
          )}
        </main>
      </div>
    </EdgeSwipeBack>
  );
};
