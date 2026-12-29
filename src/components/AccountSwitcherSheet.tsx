import React, { useState } from 'react';
import {
  Check,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  AlertCircle,
  ChevronRight,
} from 'lucide-react';
import { AppIcon, Avatar, BottomSheet, Dialog, VerifiedBadge } from './ui';
import { useLanguage } from '../utils/i18n';
import type { SavedAccountEntry } from '../utils/accountSwitcher';

export interface AccountSwitcherSheetProps {
  isOpen: boolean;
  onClose: () => void;
  activeUserId: string;
  savedAccounts: SavedAccountEntry[];
  onSwitchAccount: (account: SavedAccountEntry) => void;
  onAddExistingAccount: () => void;
  onCreateNewAccount: () => void;
  onRemoveSavedAccount: (userId: string) => void;
  onSignOutCurrent: () => void;
  onManageSessions?: () => void;
}

export const AccountSwitcherSheet: React.FC<AccountSwitcherSheetProps> = ({
  isOpen,
  onClose,
  activeUserId,
  savedAccounts,
  onSwitchAccount,
  onAddExistingAccount,
  onCreateNewAccount,
  onRemoveSavedAccount,
  onSignOutCurrent,
  onManageSessions,
}) => {
  const { t } = useLanguage();
  const [accountToRemove, setAccountToRemove] = useState<SavedAccountEntry | null>(null);

  return (
    <>
      <BottomSheet
        isOpen={isOpen}
        onClose={onClose}
        title={t('accounts_switcher_title', 'Accounts')}
        surfaceClassName="bg-[#F2F2F7] dark:bg-black"
        maxHeightClass="max-h-[min(84vh,calc(var(--app-height,100dvh)-24px))]"
      >
        <div className="px-4 pt-2 pb-5 space-y-4">
          {/* Primary iOS Inset Grouped Card: Saved Accounts + Add Account */}
          <div className="rounded-[14px] bg-[#FFFFFF] dark:bg-[#1C1C1E] divide-y-[0.5px] divide-black/[0.08] dark:divide-white/[0.12] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            {savedAccounts.length === 0 ? (
              <div className="px-4 py-5 text-center text-[14px] text-[#636366] dark:text-[#98989D]">
                {t('no_saved_accounts', 'No accounts saved on this device yet.')}
              </div>
            ) : (
              savedAccounts.map((account) => {
                const isActive = account.userId === activeUserId;
                const displayHandle = account.username
                  ? `@${account.username.replace(/^@+/, '')}`
                  : account.name;
                return (
                  <div
                    key={account.userId}
                    className="flex items-center justify-between gap-2 ps-4 pe-2 py-2.5 min-h-[64px]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (isActive) {
                          onClose();
                          return;
                        }
                        onSwitchAccount(account);
                      }}
                      aria-current={isActive ? 'true' : undefined}
                      className="flex-1 min-w-0 flex items-center gap-3 py-0.5 text-start cursor-pointer bg-transparent border-0 ios-press"
                    >
                      <Avatar
                        src={account.avatar}
                        name={account.name}
                        size="md"
                        className="!w-[44px] !h-[44px]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-[16px] font-semibold text-black dark:text-white truncate leading-tight">
                            {account.name}
                          </span>
                          {account.isVerified && <VerifiedBadge size={14} />}
                        </div>
                        <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate flex items-center gap-1.5 mt-0.5">
                          <span>{displayHandle}</span>
                          {isActive ? (
                            <span className="text-[#0A84FF] font-medium">
                              · {t('active_account_label', 'Active')}
                            </span>
                          ) : account.sessionExpired ? (
                            <span className="text-[#FF3B30] dark:text-[#FF453A] font-medium inline-flex items-center gap-0.5">
                              · <AppIcon icon={AlertCircle} size={12} className="shrink-0" />
                              {t('session_expired_short', 'Sign in again')}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      {isActive && (
                        <span
                          aria-label={t('active_account_label', 'Active')}
                          className="min-w-[32px] min-h-[32px] flex items-center justify-center shrink-0 me-1"
                        >
                          <AppIcon
                            icon={Check}
                            size="xl"
                            weight="emphasis"
                            className="text-[#0A84FF]"
                          />
                        </span>
                      )}
                    </button>

                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => setAccountToRemove(account)}
                        aria-label={t('remove_account_from_device', 'Remove from device')}
                        title={t('remove_account_from_device', 'Remove from device')}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#636366] dark:text-[#98989D] hover:text-[#FF3B30] dark:hover:text-[#FF453A] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer bg-transparent border-0 transition-colors ios-press shrink-0"
                      >
                        <AppIcon icon={Trash2} size="xl" />
                      </button>
                    )}
                  </div>
                );
              })
            )}

            {/* Add Account row at bottom of saved-accounts grouped list */}
            <button
              id="account-switcher-add-existing"
              type="button"
              onClick={onAddExistingAccount}
              className="w-full min-h-[56px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors bg-transparent border-0 ios-press"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-[44px] h-[44px] rounded-full bg-[#0A84FF]/10 text-[#0A84FF] flex items-center justify-center shrink-0">
                  <AppIcon icon={Plus} size="xl" weight="medium" />
                </span>
                <span className="text-[16px] font-medium text-[#0A84FF] truncate">
                  {t('add_account', 'Add Account')}
                </span>
              </div>
              <AppIcon
                icon={ChevronRight}
                size="sm"
                className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
              />
            </button>
          </div>

          {/* Account Actions & Session Management */}
          <div className="rounded-[14px] bg-[#FFFFFF] dark:bg-[#1C1C1E] divide-y-[0.5px] divide-black/[0.08] dark:divide-white/[0.12] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <button
              id="account-switcher-create-new"
              type="button"
              onClick={onCreateNewAccount}
              className="w-full min-h-[50px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors bg-transparent border-0 ios-press"
            >
              <div className="flex items-center gap-3 min-w-0">
                <AppIcon icon={UserPlus} size="xl" className="text-[#0A84FF] shrink-0" />
                <span className="text-[16px] font-normal text-black dark:text-white truncate">
                  {t('create_new_account', 'Create New Account')}
                </span>
              </div>
              <AppIcon
                icon={ChevronRight}
                size="sm"
                className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
              />
            </button>

            {onManageSessions && (
              <button
                id="account-switcher-manage-sessions"
                type="button"
                onClick={onManageSessions}
                className="w-full min-h-[50px] px-4 py-2.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors bg-transparent border-0 ios-press"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AppIcon
                    icon={ShieldCheck}
                    size="xl"
                    className="text-[#636366] dark:text-[#98989D] shrink-0"
                  />
                  <span className="text-[16px] font-normal text-black dark:text-white truncate">
                    {t('manage_active_sessions', 'Manage Active Sessions')}
                  </span>
                </div>
                <AppIcon
                  icon={ChevronRight}
                  size="sm"
                  className="text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180"
                />
              </button>
            )}

            <button
              id="account-switcher-sign-out"
              type="button"
              onClick={onSignOutCurrent}
              className="w-full min-h-[50px] px-4 py-2.5 flex items-center gap-3 text-start cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors bg-transparent border-0 ios-press"
            >
              <AppIcon icon={LogOut} size="xl" className="text-[#FF3B30] dark:text-[#FF453A] shrink-0" />
              <span className="text-[16px] font-medium text-[#FF3B30] dark:text-[#FF453A] truncate">
                {t('sign_out_current_account', 'Sign Out Current Account')}
              </span>
            </button>
          </div>

          <p className="px-2 text-[12px] leading-relaxed text-[#636366] dark:text-[#98989D] text-center">
            {t(
              'account_switcher_security_note',
              'Only display profiles are remembered on this device. Switching accounts always verifies securely and keeps each account separated.'
            )}
          </p>
        </div>
      </BottomSheet>

      <Dialog
        isOpen={Boolean(accountToRemove)}
        onClose={() => setAccountToRemove(null)}
        title={t('remove_account_from_device', 'Remove from device')}
        description={t(
          'remove_account_confirm_desc',
          'Remove @{username} from the switcher on this device? Your account itself will not be deleted.',
          { username: accountToRemove?.username || accountToRemove?.name || '' }
        )}
        confirmLabel={t('remove', 'Remove')}
        cancelLabel={t('cancel', 'Cancel')}
        destructive
        onConfirm={() => {
          if (accountToRemove) {
            onRemoveSavedAccount(accountToRemove.userId);
          }
          setAccountToRemove(null);
        }}
      />
    </>
  );
};
