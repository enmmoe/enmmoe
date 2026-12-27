import type { Transition } from 'motion/react';

/**
 * Unified iOS-inspired motion language for enmmoe.
 * Uses compositor-only properties (transform, opacity) and keeps routine
 * feedback under 200ms while preserving spring responsiveness for sheets.
 */
export const IOS_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const IOS_EASE_EXIT: [number, number, number, number] = [0.4, 0, 1, 1];

export const IOS_DURATION = {
  instant: 0.12,
  fast: 0.16,
  standard: 0.2,
  route: 0.24,
} as const;

export const IOS_SPRING_SHEET: Transition = {
  type: 'spring',
  damping: 32,
  stiffness: 360,
  mass: 0.9,
};

export const IOS_SPRING_SNAP: Transition = {
  type: 'spring',
  damping: 26,
  stiffness: 420,
  mass: 0.75,
};

export const IOS_TRANSITION_FAST: Transition = {
  duration: IOS_DURATION.fast,
  ease: IOS_EASE,
};

export const IOS_TRANSITION_STANDARD: Transition = {
  duration: IOS_DURATION.standard,
  ease: IOS_EASE,
};

export const IOS_TRANSITION_ROUTE: Transition = {
  duration: IOS_DURATION.route,
  ease: IOS_EASE,
};

export const IOS_SHEET_DISMISS_OFFSET = 90;
export const IOS_SHEET_DISMISS_VELOCITY = 450;

export function getRoutePushInitial(isRtl: boolean) {
  return { x: isRtl ? '-100%' : '100%', opacity: 0.92 };
}

export function getRoutePushExit(isRtl: boolean) {
  return { x: isRtl ? '-100%' : '100%', opacity: 0.92 };
}

export function isReducedMotionActive(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (document.documentElement.classList.contains('reduce-motion')) {
      return true;
    }
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

export function getEffectiveTransition(
  transition: Transition,
  reducedMotion?: boolean
): Transition {
  if (reducedMotion ?? isReducedMotionActive()) {
    return { duration: 0.01 };
  }
  return transition;
}
