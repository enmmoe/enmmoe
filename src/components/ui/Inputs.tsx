import React, { useState, forwardRef } from 'react';
import { Search, X } from 'lucide-react';
import { useLanguage } from '../../utils/i18n';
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

    return (
      <div className={`flex items-center gap-2.5 ${className}`}>
        <div
          className={`flex-1 flex items-center min-h-[40px] py-1 px-3 rounded-[12px] bg-[#F2F2F7] dark:bg-[#1C1C1E] transition-all duration-200 border ${
            focused
              ? 'border-[#0A84FF] bg-white dark:bg-[#1C1C1E] shadow-[0_0_0_3px_rgba(10,132,255,0.12)]'
              : 'border-transparent'
          }`}
        >
          <AppIcon icon={Search} size={18} className="text-[#636366] dark:text-[#98989D] me-2" />
          <input
            ref={ref}
            type="text"
            value={value}
            autoFocus={autoFocus}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="w-full bg-transparent border-0 text-[16px] text-black dark:text-white placeholder-[#636366] dark:placeholder-[#98989D] focus:outline-none leading-none text-start"
          />
          {value && (
            <button
              type="button"
              onClick={() => onChange('')}
              aria-label={t('clear_search', 'Clear search')}
              className="min-w-[44px] min-h-[44px] -my-2 -me-2 flex items-center justify-center shrink-0 cursor-pointer hover:opacity-80 transition-opacity bg-transparent border-0"
            >
              <span className="w-5 h-5 rounded-full bg-[#8E8E93]/25 dark:bg-white/20 text-[#636366] dark:text-white/80 flex items-center justify-center">
                <AppIcon icon={X} size={12} weight="medium" />
              </span>
            </button>
          )}
        </div>

        {showCancelOnFocus && (focused || value) && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onChange('');
              onCancel?.();
            }}
            className="min-h-[44px] px-2 text-[16px] font-normal text-[#0A84FF] whitespace-nowrap shrink-0 cursor-pointer active:opacity-60 transition-opacity bg-transparent border-0"
          >
            {cancelLabel}
          </button>
        )}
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
  ...props
}) => (
  <div className="space-y-1.5 w-full">
    {label && (
      <label className="block text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1 text-start">
        {label}
      </label>
    )}
    <input
      className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[16px] text-black dark:text-white placeholder-[#636366] dark:placeholder-[#98989D] border transition-all focus:bg-white dark:focus:bg-[#2C2C2E] text-start ${
        error
          ? 'border-[#FF3B30] dark:border-[#FF453A] focus:border-[#FF3B30] dark:focus:border-[#FF453A]'
          : 'border-black/[0.06] dark:border-white/[0.08] focus:border-[#0A84FF]'
      } ${className}`}
      {...props}
    />
    {error ? (
      <p className="text-[13px] font-medium text-[#FF3B30] dark:text-[#FF453A] px-1 text-start">{error}</p>
    ) : helperText ? (
      <p className="text-[13px] text-[#636366] dark:text-[#98989D] px-1 text-start">{helperText}</p>
    ) : null}
  </div>
);
