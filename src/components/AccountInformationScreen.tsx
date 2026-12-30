import React from 'react';
import { CheckCircle2, ChevronRight } from 'lucide-react';
import { BackButton } from './BackButton';
import { User } from '../types';
import { useLanguage } from '../utils/i18n';
import {
  AppIcon,
  EdgeSwipeBack,
  InsetGroupedSection,
} from './ui';

interface AccountInformationScreenProps {
  currentUser: User;
  email: string;
  isEmailVerified: boolean;
  onBack: () => void;
  onOpenEmailSheet: () => void;
}

export const AccountInformationScreen: React.FC<AccountInformationScreenProps> = ({
  currentUser,
  email,
  isEmailVerified,
  onBack,
  onOpenEmailSheet,
}) => {
  const { t, isRtl } = useLanguage();

  const fullName = [currentUser.name, currentUser.surname]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(' ')
    .trim();

  const displayEmail = (email || '').trim();

  const infoRows: Array<{ id: string; label: string; value: string }> = [];

  if (currentUser.username?.trim()) {
    infoRows.push({
      id: 'account-info-username',
      label: t('username', 'Username'),
      value: `@${currentUser.username.replace(/^@/, '')}`,
    });
  }

  if (fullName) {
    infoRows.push({
      id: 'account-info-name',
      label: t('name', 'Name'),
      value: fullName,
    });
  }

  if (currentUser.pronouns?.trim()) {
    infoRows.push({
      id: 'account-info-pronouns',
      label: t('pronouns', 'Pronouns'),
      value: currentUser.pronouns.trim(),
    });
  }

  if (currentUser.gender) {
    infoRows.push({
      id: 'account-info-gender',
      label: t('gender', 'Gender'),
      value: currentUser.gender,
    });
  }

  if (typeof currentUser.age === 'number' && Number.isFinite(currentUser.age) && currentUser.age > 0) {
    infoRows.push({
      id: 'account-info-age',
      label: t('age', 'Age'),
      value: String(currentUser.age),
    });
  }

  if (currentUser.location?.trim()) {
    infoRows.push({
      id: 'account-info-location',
      label: t('region', 'Region'),
      value: currentUser.location.trim(),
    });
  }

  if (currentUser.joinDate?.trim()) {
    infoRows.push({
      id: 'account-info-joined',
      label: t('joined', 'Joined'),
      value: currentUser.joinDate.trim(),
    });
  }

  if (currentUser.telegramUsername?.trim()) {
    infoRows.push({
      id: 'account-info-telegram',
      label: 'Telegram',
      value: `@${currentUser.telegramUsername.replace(/^@/, '')}`,
    });
  }

  if (currentUser.referralCode?.trim()) {
    infoRows.push({
      id: 'account-info-referral',
      label: t('referral_code', 'Referral Code'),
      value: currentUser.referralCode.trim(),
    });
  }

  const accountTypeLabel = currentUser.isPublisher
    ? t('account_type_publisher', 'Publisher')
    : currentUser.isAuthor
    ? t('account_type_creator', 'Creator')
    : currentUser.verificationBadge === 'official'
    ? t('account_type_official', 'Official')
    : currentUser.isPremium
    ? t('account_type_premium', 'Premium')
    : currentUser.isVerified
    ? t('verified', 'Verified')
    : '';

  if (accountTypeLabel) {
    infoRows.push({
      id: 'account-info-status',
      label: t('account_status', 'Account Status'),
      value: accountTypeLabel,
    });
  }

  return (
    <EdgeSwipeBack onBack={onBack}>
      <div
        id="account-information-screen"
        dir={isRtl ? 'rtl' : 'ltr'}
        className="min-h-full w-full overflow-x-hidden flex flex-col bg-white dark:bg-[#000000] text-black dark:text-white select-none"
      >
        <header className="sticky top-0 z-30 pt-safe bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl border-0">
          <div className="max-w-2xl mx-auto flex items-center gap-2.5 px-3 min-h-[52px]">
            <BackButton id="account-info-back-btn" onClick={onBack} />
            <h1 className="text-[17px] font-semibold tracking-tight text-black dark:text-white text-start truncate">
              {t('account_information', 'Account Information')}
            </h1>
          </div>
        </header>

        <main className="flex-1 w-full max-w-2xl mx-auto pb-[max(3rem,env(safe-area-inset-bottom,12px))] space-y-6 pt-2">
          <InsetGroupedSection
            variant="plain"
            className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
            cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
            title={t('email_and_verification', 'Email & Verification')}
            insetDivider="text"
          >
            <button
              id="account-info-email-row"
              type="button"
              onClick={onOpenEmailSheet}
              className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3.5 text-start cursor-pointer transition-opacity active:opacity-70"
            >
              <span className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] shrink-0">
                {t('email', 'Email')}
              </span>
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  id="account-info-email-value"
                  className={`text-[15px] truncate max-w-[200px] sm:max-w-[280px] ${
                    displayEmail ? 'text-[#8E8E93] dark:text-[#98989D]' : 'text-[#0A84FF]'
                  }`}
                >
                  {displayEmail || t('add_email', 'Add email')}
                </span>
                {displayEmail && isEmailVerified && (
                  <span
                    role="img"
                    aria-label={t('verified', 'Verified')}
                    className="inline-flex shrink-0"
                  >
                    <AppIcon icon={CheckCircle2} size="sm" className="text-[#0A84FF]" />
                  </span>
                )}
                <ChevronRight
                  className="w-4 h-4 text-[#8E8E93] dark:text-[#98989D] shrink-0 rtl:rotate-180"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
            </button>

            {displayEmail && (
              <button
                id="account-info-email-status-row"
                type="button"
                onClick={onOpenEmailSheet}
                className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3.5 text-start cursor-pointer transition-opacity active:opacity-70"
              >
                <span className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] shrink-0">
                  {t('email_status', 'Email Status')}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`text-[15px] ${
                      isEmailVerified ? 'text-[#0A84FF] font-medium' : 'text-[#8E8E93] dark:text-[#98989D]'
                    }`}
                  >
                    {isEmailVerified ? t('verified', 'Verified') : t('unverified', 'Unverified')}
                  </span>
                  <ChevronRight
                    className="w-4 h-4 text-[#8E8E93] dark:text-[#98989D] shrink-0 rtl:rotate-180"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </div>
              </button>
            )}
          </InsetGroupedSection>

          {infoRows.length > 0 && (
            <InsetGroupedSection
              variant="plain"
              className="[&>h2]:text-[#000000] dark:[&>h2]:text-[#FFFFFF] [&>h2]:px-4 [&>div]:border-0"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
              title={t('settings_account', 'Account')}
              insetDivider="text"
            >
              {infoRows.map((row) => (
                <div
                  key={row.id}
                  id={row.id}
                  className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3.5"
                >
                  <span className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] shrink-0">
                    {row.label}
                  </span>
                  <span className="text-[15px] text-[#8E8E93] dark:text-[#98989D] text-end truncate min-w-0">
                    {row.value}
                  </span>
                </div>
              ))}
            </InsetGroupedSection>
          )}
        </main>
      </div>
    </EdgeSwipeBack>
  );
};
