import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { useLanguage } from '../utils/i18n';
import { ENMMOE_ICON_WEIGHT } from './ui/Icon';

export interface BackButtonProps {
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  id?: string;
  dataTestId?: string;
  ariaLabel?: string;
  title?: string;
  className?: string;
  /**
   * 'auto': Apple iOS system blue (#0A84FF).
   * 'overlay': Apple iOS system blue (#0A84FF) with subtle legibility treatment on media overlays.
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
}) => {
  const { t } = useLanguage();
  const labelText = t('back', 'Back');
  const resolvedAriaLabel = ariaLabel || labelText || 'Back';

  const overlayClass =
    tone === 'overlay' ? 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]' : '';

  return (
    <button
      id={id}
      data-testid={dataTestId}
      type="button"
      onClick={onClick}
      aria-label={resolvedAriaLabel}
      title={title || resolvedAriaLabel}
      className={`min-h-[44px] inline-flex items-center justify-start gap-1.5 ps-0 pe-1.5 py-1 bg-transparent border-0 shadow-none text-[#0A84FF] ${overlayClass} hover:opacity-75 transition-opacity cursor-pointer ios-press select-none shrink-0 focus-visible:outline-none ${className}`}
    >
      <ChevronLeft className="w-[22px] h-[22px] -ms-1 shrink-0 rtl:rotate-180" strokeWidth={ENMMOE_ICON_WEIGHT.active} />
      <span className="text-[17px] font-normal tracking-[-0.022em] leading-none whitespace-nowrap">
        {labelText}
      </span>
    </button>
  );
};
