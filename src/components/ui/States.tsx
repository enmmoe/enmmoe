import React from 'react';
import { WifiOff, AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './Button';
import { useLanguage } from '../../utils/i18n';
import { AppIcon } from './Icon';

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}> = ({ icon, title, description, actionLabel, onAction, className = '' }) => (
  <div className={`py-14 px-6 flex flex-col items-center justify-center text-center ${className}`}>
    <div className="w-16 h-16 rounded-full bg-[#767680]/[0.10] dark:bg-[#767680]/[0.20] flex items-center justify-center text-[#636366] dark:text-[#98989D] mb-3.5">
      {icon}
    </div>
    <h3 className="text-[18px] font-semibold text-black dark:text-white">{title}</h3>
    {description && (
      <p className="text-[15px] text-[#636366] dark:text-[#98989D] mt-1 max-w-xs leading-snug">{description}</p>
    )}
    {actionLabel && onAction && (
      <Button variant="secondary" size="sm" onClick={onAction} className="mt-4">
        {actionLabel}
      </Button>
    )}
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}> = ({
  title,
  description,
  onRetry,
  retryLabel,
  className = '',
}) => {
  const { t } = useLanguage();
  const resolvedTitle = title ?? t('something_went_wrong', 'Something went wrong');
  const resolvedDesc =
    description ?? t('error_generic_desc', 'Unable to load content right now. Please try again.');
  const resolvedRetry = retryLabel ?? t('try_again', 'Try Again');
  return (
    <div className={`py-14 px-6 flex flex-col items-center justify-center text-center ${className}`}>
      <div className="w-16 h-16 rounded-full bg-[#767680]/[0.10] dark:bg-[#767680]/[0.20] flex items-center justify-center text-[#FF9500] mb-3.5">
        <AppIcon icon={AlertTriangle} size="hero" />
      </div>
      <h3 className="text-[18px] font-semibold text-black dark:text-white">{resolvedTitle}</h3>
      <p className="text-[15px] text-[#636366] dark:text-[#98989D] mt-1 max-w-xs leading-snug">
        {resolvedDesc}
      </p>
      {onRetry && (
        <Button
          variant="primary"
          size="sm"
          onClick={onRetry}
          leftIcon={<AppIcon icon={RefreshCw} size="sm" />}
          className="mt-4"
        >
          {resolvedRetry}
        </Button>
      )}
    </div>
  );
};

export const OfflineBanner: React.FC<{ onRetry?: () => void }> = ({ onRetry }) => {
  const { t } = useLanguage();
  return (
    <div
      role="status"
      className="w-full px-4 py-1 bg-[#F2F2F7] dark:bg-[#1C1C1E] border-b border-black/[0.08] dark:border-white/[0.1] flex items-center justify-between gap-3 text-[13px] text-black dark:text-white shrink-0 min-h-[44px]"
    >
      <div className="flex items-center gap-2 min-w-0">
        <AppIcon icon={WifiOff} size="sm" className="text-[#636366] dark:text-[#98989D]" />
        <span className="font-medium truncate">
          {t('offline_banner', 'You are offline. Some actions may be unavailable.')}
        </span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[44px] px-2 text-[13px] font-semibold text-[#0A84FF] shrink-0 cursor-pointer flex items-center ios-press bg-transparent border-0"
        >
          {t('retry', 'Retry')}
        </button>
      )}
    </div>
  );
};
