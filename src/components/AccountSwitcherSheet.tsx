import React, { useState } from 'react';
import {
  Check,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  AlertCircle,
} from 'lucide-react';
import { Avatar, Dialog, ENMMOE_ICON_WEIGHT, FullScreenScreen, VerifiedBadge } from './ui';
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
      <FullScreenScreen
        isOpen={isOpen}
        onClose={onClose}
        title={t('accounts_switcher_title', 'Accounts')}
        bgClassName="bg-[#F2F2F7] dark:bg-black"
        headerBgClassName="bg-[#F2F2F7]/95 dark:bg-black/95 backdrop-blur-xl"
      >
        <div className="px-4 py-4 space-y-4">
          {/* Saved Accounts List */}
          <div className="rounded-2xl bg-white dark:bg-[#1C1C1E] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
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
                    className="flex items-center justify-between gap-2 px-3 py-2 min-h-[60px]"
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
                      className="flex-1 min-w-0 flex items-center gap-3 py-1.5 text-start cursor-pointer bg-transparent border-0 ios-press"
                    >
                      <Avatar
                        src={account.avatar}
                        name={account.name}
                        size="md"
                        ring={isActive}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-[16px] font-semibold text-black dark:text-white truncate">
                            {account.name}
                          </span>
                          {account.isVerified && <VerifiedBadge size={14} />}
                        </div>
                        <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate flex items-center gap-1.5">
                          <span>{displayHandle}</span>
                          {isActive ? (
                            <span className="text-[#0A84FF] font-medium">
                              · {t('active_account_label', 'Active')}
                            </span>
                          ) : account.sessionExpired ? (
                            <span className="text-[#D70015] dark:text-[#FF453A] font-medium inline-flex items-center gap-0.5">
                              · <AlertCircle className="w-3 h-3 shrink-0" />
                              {t('session_expired_short', 'Sign in again')}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      {isActive && (
                        <span
                          aria-label={t('active_account_label', 'Active')}
                          className="w-6 h-6 rounded-full bg-[#0A84FF] text-white flex items-center justify-center shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={ENMMOE_ICON_WEIGHT.emphasis} />
                        </span>
                      )}
                    </button>

                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => setAccountToRemove(account)}
                        aria-label={t('remove_account_from_device', 'Remove from device')}
                        title={t('remove_account_from_device', 'Remove from device')}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#636366] dark:text-[#98989D] hover:text-[#D70015] dark:hover:text-[#FF453A] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer bg-transparent border-0 transition-colors shrink-0"
                      >
                        <Trash2 className="w-[18px] h-[18px]" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Add / Create Actions */}
          <div className="rounded-2xl bg-white dark:bg-[#1C1C1E] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
            <button
              id="account-switcher-add-existing"
              type="button"
              onClick={onAddExistingAccount}
              className="w-full min-h-[52px] px-4 py-2.5 flex items-center gap-3 text-start cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors bg-transparent border-0"
            >
              <span className="w-9 h-9 rounded-full bg-[#0A84FF]/12 text-[#0A84FF] flex items-center justify-center shrink-0">
                <Plus className="w-5 h-5" />
              </span>
              <span className="text-[16px] font-medium text-black dark:text-white truncate">
                {t('add_existing_account', 'Add Existing Account')}
              </span>
            </button>

            <button
              id="account-switcher-create-new"
              type="button"
              onClick={onCreateNewAccount}
              className="w-full min-h-[52px] px-4 py-2.5 flex items-center gap-3 text-start cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors bg-transparent border-0"
            >
              <span className="w-9 h-9 rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-black dark:text-white flex items-center justify-center shrink-0">
                <UserPlus className="w-[18px] h-[18px]" />
              </span>
              <span className="text-[16px] font-medium text-black dark:text-white truncate">
                {t('create_new_account', 'Create New Account')}
              </span>
            </button>
          </div>

          {/* Security & Sign Out */}
          <div className="rounded-2xl bg-white dark:bg-[#1C1C1E] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
            {onManageSessions && (
              <button
                id="account-switcher-manage-sessions"
                type="button"
                onClick={onManageSessions}
                className="w-full min-h-[50px] px-4 py-2.5 flex items-center gap-3 text-start cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors bg-transparent border-0"
              >
                <ShieldCheck className="w-5 h-5 text-[#636366] dark:text-[#98989D] shrink-0" />
                <span className="text-[16px] font-normal text-black dark:text-white truncate">
                  {t('manage_active_sessions', 'Manage Active Sessions')}
                </span>
              </button>
            )}

            <button
              id="account-switcher-sign-out"
              type="button"
              onClick={onSignOutCurrent}
              className="w-full min-h-[50px] px-4 py-2.5 flex items-center gap-3 text-start cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors bg-transparent border-0"
            >
              <LogOut className="w-5 h-5 text-[#D70015] dark:text-[#FF453A] shrink-0" />
              <span className="text-[16px] font-medium text-[#D70015] dark:text-[#FF453A] truncate">
                {t('sign_out_current_account', 'Sign Out Current Account')}
              </span>
            </button>
          </div>

          <p className="px-2 pb-2 text-[12px] leading-relaxed text-[#636366] dark:text-[#98989D] text-center">
            {t(
              'account_switcher_security_note',
              'Only display profiles are remembered on this device. Switching accounts always verifies securely and keeps each account separated.'
            )}
          </p>
        </div>
      </FullScreenScreen>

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
