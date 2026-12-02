import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useLanguage } from '../utils/i18n';

export interface BackButtonProps {
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  id?: string;
  dataTestId?: string;
  ariaLabel?: string;
  title?: string;
  className?: string;
  /**
   * 'auto': respects Light Mode (black) and Dark Mode (white).
   * 'overlay': white with subtle drop-shadow for dark/media overlays (e.g., StoryViewer).
   */
  tone?: 'auto' | 'overlay';
  /** Optional explicit light/dark override for modals that manage theme via prop. */
  isLight?: boolean;
}

export const BackButton: React.FC<BackButtonProps> = ({
  onClick,
  id,
  dataTestId,
  ariaLabel,
  title,
  className = '',
  tone = 'auto',
  isLight,
}) => {
  const { t } = useLanguage();
  const labelText = t('back', 'Back');
  const resolvedAriaLabel = ariaLabel || labelText || 'Back';

  const colorClass =
    tone === 'overlay'
      ? 'text-[#FFFFFF]'
      : isLight === true
      ? 'text-[#000000]'
      : isLight === false
      ? 'text-[#FFFFFF]'
      : 'text-[#000000] dark:text-[#FFFFFF]';

  return (
    <button
      id={id}
      data-testid={dataTestId}
      type="button"
      onClick={onClick}
      aria-label={resolvedAriaLabel}
      title={title || resolvedAriaLabel}
      className={`w-[48px] h-[48px] min-w-[48px] min-h-[48px] -ml-3 inline-flex items-center justify-center p-0 bg-transparent border-0 shadow-none rounded-none ${colorClass} hover:opacity-70 transition-opacity cursor-pointer ios-press select-none shrink-0 focus-visible:outline-none ${className}`}
    >
      <ArrowLeft className="w-[24px] h-[24px] shrink-0" strokeWidth={2} aria-hidden="true" />
    </button>
  );
};
