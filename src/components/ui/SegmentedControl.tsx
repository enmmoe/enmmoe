import React from 'react';
import { motion } from 'motion/react';
import { IOS_SPRING_SNAP, getEffectiveTransition } from '../../utils/motion';

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  buttonId?: string;
  badge?: number;
}

export interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  layoutId: string;
  ariaLabel?: string;
  className?: string;
}

/**
 * Native iOS UISegmentedControl:
 * - Compact 32px-34px visual pill track (`rounded-[9px]`)
 * - Preserves >= 44px accessible interactive touch target via outer negative margin
 * - Spring-animated sliding thumb (`IOS_SPRING_SNAP`) honoring Reduce Motion
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  ariaLabel,
  className = '',
}: SegmentedControlProps<T>) {
  const transition = getEffectiveTransition(IOS_SPRING_SNAP);

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`w-full grid rounded-[9px] bg-[#767680]/[0.12] dark:bg-[#767680]/[0.24] p-[2px] ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const isActive = value === opt.id;
        return (
          <button
            key={opt.id}
            id={opt.buttonId}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(opt.id)}
            className="relative -my-[6px] py-[6px] min-h-[44px] flex items-center justify-center cursor-pointer bg-transparent border-0 p-0 focus-visible:outline-none group"
          >
            <span className="relative w-full h-[30px] flex items-center justify-center px-2 rounded-[7px] z-10 overflow-hidden">
              {isActive && (
                <motion.span
                  layoutId={layoutId}
                  transition={transition}
                  className="absolute inset-0 rounded-[7px] bg-white dark:bg-[#636366]/65 shadow-[0_1px_3px_rgba(0,0,0,0.12),0_1px_2px_rgba(0,0,0,0.06)] -z-10"
                />
              )}
              <span
                className={`text-[13px] tracking-tight whitespace-nowrap truncate transition-colors ${
                  isActive
                    ? 'font-semibold text-black dark:text-white'
                    : 'font-medium text-[#636366] dark:text-[#98989D] group-hover:text-black dark:group-hover:text-white'
                }`}
              >
                {opt.label}
              </span>
              {typeof opt.badge === 'number' && opt.badge > 0 && (
                <span className="ms-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#0A84FF] text-white text-[10px] font-semibold inline-flex items-center justify-center tabular-nums leading-none">
                  {opt.badge > 99 ? '99+' : opt.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
