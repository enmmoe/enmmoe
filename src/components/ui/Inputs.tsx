import React, { useId, useState, forwardRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Search, X } from 'lucide-react';
import { useLanguage } from '../../utils/i18n';
import { IOS_EASE, getEffectiveTransition } from '../../utils/motion';
import { AppIcon } from './Icon';

export interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  onFocusChange?: (focused: boolean) => void;
  onCancel?: () => void;
  showCancelOnFocus?: boolean;
  cancelLabel?: string;
  autoFocus?: boolean;
  id?: string;
  inputId?: string;
  className?: string;
}

export const SearchBar = forwardRef<HTMLInputElement, SearchBarProps>(
  (
    {
      value,
      onChange,
      placeholder = 'Search',
      onFocusChange,
      onCancel,
      showCancelOnFocus = false,
      cancelLabel = 'Cancel',
      autoFocus = false,
      id,
      inputId,
      className = '',
    },
    ref
  ) => {
    const { t } = useLanguage();
    const [focused, setFocused] = useState(false);

    const handleFocus = () => {
      setFocused(true);
      onFocusChange?.(true);
    };

    const handleBlur = () => {
      setFocused(false);
      onFocusChange?.(false);
    };

    const showCancel = Boolean(showCancelOnFocus && (focused || value));

    return (
      <div className={`flex items-center ${className}`}>
        <div
          className="flex-1 flex items-center h-[38px] px-3.5 rounded-full bg-[#767680]/[0.12] dark:bg-[#767680]/[0.24] border-0 transition-colors"
        >
          <AppIcon
            icon={Search}
            size={17}
            className="text-[#636366] dark:text-[#98989D] me-2"
          />
          <input
            id={inputId ?? id}
            ref={ref}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={value}
            autoFocus={autoFocus}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                if (value) {
                  onChange('');
                } else if (onCancel) {
                  onCancel();
                  e.currentTarget.blur();
                } else {
                  e.currentTarget.blur();
                }
              }
            }}
            placeholder={placeholder}
            className="w-full bg-transparent border-0 text-[16px] text-black dark:text-white placeholder:text-[#636366] dark:placeholder:text-[#98989D] focus:outline-none leading-none text-start [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
          />
          {value && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange('')}
              aria-label={t('clear_search', 'Clear search')}
              className="min-w-[44px] min-h-[44px] -my-2 -me-2.5 flex items-center justify-center shrink-0 cursor-pointer hover:opacity-80 transition-opacity bg-transparent border-0"
            >
              <span className="w-[18px] h-[18px] rounded-full bg-[#636366]/65 dark:bg-white/30 text-white dark:text-black flex items-center justify-center">
                <AppIcon icon={X} size={11} weight="emphasis" />
              </span>
            </button>
          )}
        </div>

        <AnimatePresence initial={false}>
          {showCancel && (
            <motion.button
              key="ios-search-cancel"
              type="button"
              initial={{ opacity: 0, width: 0, marginInlineStart: 0 }}
              animate={{ opacity: 1, width: 'auto', marginInlineStart: 8 }}
              exit={{ opacity: 0, width: 0, marginInlineStart: 0 }}
              transition={getEffectiveTransition({ duration: 0.2, ease: IOS_EASE })}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange('');
                onCancel?.();
              }}
              className="min-h-[44px] px-1.5 text-[17px] font-normal text-[#0A84FF] whitespace-nowrap shrink-0 overflow-hidden cursor-pointer active:opacity-60 transition-opacity bg-transparent border-0"
            >
              {cancelLabel}
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    );
  }
);

SearchBar.displayName = 'SearchBar';

export interface TextFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export const TextField: React.FC<TextFieldProps> = ({
  label,
  error,
  helperText,
  className = '',
  id,
  ...props
}) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const feedbackId = error || helperText ? `${fieldId}-feedback` : undefined;

  return (
    <div className="space-y-1.5 w-full">
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1 text-start"
        >
          {label}
        </label>
      )}
      <input
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={feedbackId}
        className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-[12px] bg-[#767680]/[0.12] dark:bg-[#1C1C1E] text-[16px] text-black dark:text-white placeholder:text-[#636366] dark:placeholder:text-[#98989D] border transition-colors focus:bg-white dark:focus:bg-[#2C2C2E] text-start ${
          error
            ? 'border-[#FF3B30] dark:border-[#FF453A] focus:border-[#FF3B30] dark:focus:border-[#FF453A]'
            : 'border-transparent focus:border-[#0A84FF]'
        } ${className}`}
        {...props}
      />
      {error ? (
        <p id={feedbackId} className="text-[13px] font-medium text-[#FF3B30] dark:text-[#FF453A] px-1 text-start">{error}</p>
      ) : helperText ? (
        <p id={feedbackId} className="text-[13px] text-[#636366] dark:text-[#98989D] px-1 text-start">{helperText}</p>
      ) : null}
    </div>
  );
};
