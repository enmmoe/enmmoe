import React, { useMemo, useRef } from 'react';
import { UserMinus } from 'lucide-react';
import { BackButton } from './BackButton';
import {
  AppIcon,
  Avatar,
  Button,
  EdgeSwipeBack,
  EmptyState,
  InsetGroupedSection,
  IosLargeTitle,
  IosNavHeader,
  useNearestScrollScrolled,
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
  const rootRef = useRef<HTMLDivElement>(null);
  const isScrolled = useNearestScrollScrolled(rootRef, 12);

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
        ref={rootRef}
        id="blocked-accounts-screen"
        dir={isRtl ? 'rtl' : 'ltr'}
        className="min-h-full w-full overflow-x-hidden flex flex-col bg-[#F2F2F7] dark:bg-black text-black dark:text-white select-none"
      >
        <IosNavHeader
          title={t('blocked_accounts', 'Blocked Accounts')}
          largeTitle={t('blocked_accounts', 'Blocked Accounts')}
          scrolled={isScrolled}
          left={<BackButton id="blocked-accounts-back-btn" onClick={onBack} />}
          unscrolledBgClassName="bg-[#F2F2F7]/80 dark:bg-black/80 backdrop-blur-xl"
          scrolledBgClassName="bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl"
        />

        <main className="flex-1 w-full max-w-2xl mx-auto pb-12 space-y-4 pt-1">
          <IosLargeTitle
            title={t('blocked_accounts', 'Blocked Accounts')}
            collapsed={isScrolled}
          />

          {blockedUsers.length === 0 ? (
            <InsetGroupedSection insetDivider="none">
              <div className="px-4 py-10">
                <EmptyState
                  icon={<AppIcon icon={UserMinus} size="lg" />}
                  title={t('no_blocked_accounts', 'No blocked accounts')}
                  description={t('blocked_accounts_empty_desc', 'Accounts you block will appear here.')}
                />
              </div>
            </InsetGroupedSection>
          ) : (
            <InsetGroupedSection insetDivider="icon">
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
            </InsetGroupedSection>
          )}
        </main>
      </div>
    </EdgeSwipeBack>
  );
};
