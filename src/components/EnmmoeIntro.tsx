import React, { useEffect, useState } from 'react';
import { EnmmoeLogo } from './EnmmoeLogo';

interface EnmmoeIntroProps {
  onFinished?: () => void;
  isDark?: boolean;
  reduceMotion?: boolean;
}

const INTRO_SESSION_KEY = 'enmmoe_intro_shown_v1';
let inMemoryIntroShown = false;

function hasShownIntroThisSession(): boolean {
  if (inMemoryIntroShown) return true;
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(INTRO_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function markIntroShownThisSession(): void {
  inMemoryIntroShown = true;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
  } catch {
    // ignore storage errors in restricted WebViews/private mode
  }
}

export const EnmmoeIntro: React.FC<EnmmoeIntroProps> = ({
  onFinished,
  isDark = false,
  reduceMotion: propReduceMotion = false,
}) => {
  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.classList.contains('reduce-motion')
    );
  });

  const reducedMotion = propReduceMotion || systemReducedMotion;
  const [visible, setVisible] = useState<boolean>(() => !hasShownIntroThisSession());
  const [fadingOut, setFadingOut] = useState(false);
  const onFinishedRef = React.useRef(onFinished);
  onFinishedRef.current = onFinished;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => {
      setSystemReducedMotion(
        mq.matches || document.documentElement.classList.contains('reduce-motion')
      );
    };
    mq.addEventListener('change', syncMotion);
    return () => mq.removeEventListener('change', syncMotion);
  }, []);

  useEffect(() => {
    if (!visible) {
      onFinishedRef.current?.();
      return;
    }

    const holdMs = reducedMotion ? 180 : 650;
    const unmountMs = reducedMotion ? 320 : 920;

    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, holdMs);

    const doneTimer = window.setTimeout(() => {
      markIntroShownThisSession();
      setVisible(false);
      onFinishedRef.current?.();
    }, unmountMs);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [visible, reducedMotion]);

  if (!visible) return null;

  return (
    <div
      id="enmmoe-intro-overlay"
      data-testid="enmmoe-intro-overlay"
      data-theme-mode={isDark ? 'dark' : 'light'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className={`fixed inset-0 z-[100] flex items-center justify-center select-none pointer-events-none ${
        isDark ? 'bg-[#000000]' : 'bg-[#FFFFFF]'
      }`}
      style={{
        opacity: fadingOut ? 0 : 1,
        transition: reducedMotion
          ? 'opacity 140ms ease-out'
          : 'opacity 270ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      aria-hidden="true"
    >
      <div
        className="flex items-center justify-center px-6"
        style={{
          transform: fadingOut && !reducedMotion ? 'scale(1.02)' : 'scale(1)',
          transition: reducedMotion
            ? 'none'
            : 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <EnmmoeLogo
          theme={isDark ? 'dark' : 'light'}
          animated={!reducedMotion}
          height={54}
          className="w-[172px] sm:w-[210px] h-auto"
          decorative
        />
      </div>
    </div>
  );
};
