import React, { useEffect, useRef, useState } from 'react';
import { motion, useDragControls, useMotionValue, animate } from 'motion/react';
import { useLanguage } from '../../utils/i18n';
import { IOS_SPRING_SNAP, isReducedMotionActive } from '../../utils/motion';

/**
 * Observes scroll position of the target element OR its nearest scrollable ancestor.
 * Returns true once scrollTop crosses `threshold` (default 10px).
 */
export function useNearestScrollScrolled(
  targetRef: React.RefObject<HTMLElement | null>,
  threshold = 10,
  resetKey?: unknown
): boolean {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const startNode = targetRef.current;
    if (!startNode || typeof window === 'undefined') return;

    const findScrollParent = (el: HTMLElement | null): HTMLElement | Window => {
      let cur: HTMLElement | null = el;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const style = window.getComputedStyle(cur);
        if (
          (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
          cur.scrollHeight >= cur.clientHeight
        ) {
          return cur;
        }
        cur = cur.parentElement;
      }
      return window;
    };

    const scrollTarget = findScrollParent(startNode);

    const readTop = () => {
      if (scrollTarget === window) {
        return window.scrollY || document.documentElement.scrollTop || 0;
      }
      return (scrollTarget as HTMLElement).scrollTop || 0;
    };

    const onScroll = () => {
      const next = readTop() > threshold;
      setScrolled((prev) => (prev === next ? prev : next));
    };

    onScroll();
    scrollTarget.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scrollTarget.removeEventListener('scroll', onScroll);
    };
  }, [targetRef, threshold, resetKey]);

  return scrolled;
}

export interface IosNavHeaderProps {
  id?: string;
  title?: React.ReactNode;
  largeTitle?: string;
  /** True when content has scrolled under the bar (shows frosted title & 0.5px hairline). */
  scrolled?: boolean;
  /** Force visible bottom hairline even at scrollTop 0. */
  alwaysShowBorder?: boolean;
  /** Show centered title even when largeTitle is present and not scrolled. */
  alwaysShowTitle?: boolean;
  left?: React.ReactNode;
  center?: React.ReactNode;
  right?: React.ReactNode;
  subContent?: React.ReactNode;
  maxWidthClass?: string;
  /** Unscrolled background class (e.g. grouped canvas or crisp canvas). */
  unscrolledBgClassName?: string;
  /** Scrolled frosted glass background class. */
  scrolledBgClassName?: string;
  className?: string;
}

/**
 * Authentic iOS Navigation Header with:
 * - Sticky frosted translucent surface when scrolled (`bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl`)
 * - Dynamic 0.5px hairline bottom separator only when scrolled
 * - Compact 17px centered title that cross-fades cleanly when Large Title scrolls away
 */
export const IosNavHeader: React.FC<IosNavHeaderProps> = ({
  id,
  title,
  largeTitle,
  scrolled = false,
  alwaysShowBorder = false,
  alwaysShowTitle = false,
  left,
  center,
  right,
  subContent,
  maxWidthClass = 'max-w-2xl',
  unscrolledBgClassName = 'bg-white/80 dark:bg-black/80 backdrop-blur-xl',
  scrolledBgClassName = 'bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl',
  className = '',
}) => {
  const showCompactTitle = alwaysShowTitle || !largeTitle || scrolled;
  const showHairline = alwaysShowBorder || scrolled;

  return (
    <header
      id={id}
      className={`sticky top-0 z-30 pt-safe transition-colors duration-200 ${
        scrolled ? scrolledBgClassName : unscrolledBgClassName
      } ${
        showHairline
          ? 'border-b-[0.5px] border-black/[0.12] dark:border-white/[0.14]'
          : 'border-b-[0.5px] border-transparent'
      } ${className}`}
    >
      <div
        className={`${maxWidthClass} mx-auto h-[44px] sm:h-[48px] px-3 sm:px-4 flex items-center justify-between gap-2`}
      >
        <div className="min-w-[44px] shrink-0 flex items-center justify-start">
          {left}
        </div>

        <div className="flex-1 min-w-0 flex items-center justify-center">
          {center ? (
            center
          ) : title ? (
            <span
              className={`text-[17px] font-semibold tracking-tight truncate text-center text-black dark:text-white transition-all duration-200 ${
                showCompactTitle
                  ? 'opacity-100 translate-y-0'
                  : 'opacity-0 translate-y-1 pointer-events-none'
              }`}
            >
              {title}
            </span>
          ) : null}
        </div>

        <div className="min-w-[44px] shrink-0 flex items-center justify-end gap-0.5">
          {right}
        </div>
      </div>

      {subContent && (
        <div className={`${maxWidthClass} mx-auto px-4 pb-2.5 pt-0.5`}>
          {subContent}
        </div>
      )}
    </header>
  );
};

export interface IosLargeTitleProps {
  title: string;
  subtitle?: string;
  collapsed?: boolean;
  rightSlot?: React.ReactNode;
  maxWidthClass?: string;
  className?: string;
}

/**
 * 34px Bold SF-style Large Title placed inside the scrollable body right below IosNavHeader.
 * Smoothly softens/fades as it scrolls under the navigation bar while compact title appears above.
 */
export const IosLargeTitle: React.FC<IosLargeTitleProps> = ({
  title,
  subtitle,
  collapsed = false,
  rightSlot,
  maxWidthClass = 'max-w-2xl',
  className = '',
}) => (
  <div
    className={`${maxWidthClass} mx-auto px-4 pt-1 pb-2.5 flex items-end justify-between gap-3 transition-opacity duration-150 ${
      collapsed ? 'opacity-20' : 'opacity-100'
    } ${className}`}
  >
    <div className="min-w-0">
      <h1 className="text-[34px] font-bold tracking-tight leading-[1.12] text-black dark:text-white truncate">
        {title}
      </h1>
      {subtitle && (
        <p className="text-[13px] text-[#6E6E73] dark:text-[#98989D] mt-0.5 truncate">
          {subtitle}
        </p>
      )}
    </div>
    {rightSlot && <div className="shrink-0">{rightSlot}</div>}
  </div>
);

export interface EdgeSwipeBackProps {
  onBack: () => void;
  enabled?: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Leading-edge horizontal swipe-back wrapper (left-edge in LTR, right-edge in RTL).
 * Starts drag strictly from the 36px leading screen edge so vertical scroll and horizontal carousels remain untouched.
 */
export const EdgeSwipeBack: React.FC<EdgeSwipeBackProps> = ({
  onBack,
  enabled = true,
  children,
  className = '',
}) => {
  const { isRtl } = useLanguage();
  const dragControls = useDragControls();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const x = useMotionValue(0);

  const reduced = isReducedMotionActive();
  const canDrag = enabled && !reduced;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canDrag || e.button > 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [data-no-edge-swipe="true"]')) {
      return;
    }
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const distFromLeadingEdge = isRtl ? rect.right - e.clientX : e.clientX - rect.left;
    if (distFromLeadingEdge >= 0 && distFromLeadingEdge <= 36) {
      dragControls.start(e);
    }
  };

  return (
    <motion.div
      ref={containerRef}
      style={{ x }}
      drag={canDrag ? 'x' : false}
      dragControls={dragControls}
      dragListener={false}
      dragConstraints={isRtl ? { left: -320, right: 0 } : { left: 0, right: 320 }}
      dragElastic={isRtl ? { left: 0.15, right: 0 } : { left: 0, right: 0.15 }}
      onPointerDown={handlePointerDown}
      onDragEnd={(_, info) => {
        if (!canDrag) return;
        const directionalOffset = isRtl ? -info.offset.x : info.offset.x;
        const directionalVelocity = isRtl ? -info.velocity.x : info.velocity.x;
        if (directionalOffset > 82 || directionalVelocity > 440) {
          onBack();
        } else {
          animate(x, 0, IOS_SPRING_SNAP);
        }
      }}
      className={`min-h-full w-full ${className}`}
    >
      {children}
    </motion.div>
  );
};
