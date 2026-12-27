import { isWithinQuietHours, loadQuietPrefs } from './streaks';

/**
 * Telegram WebApp & Sensory Haptics Integration Helper
 */

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        initDataUnsafe?: {
          user?: {
            id: number;
            first_name: string;
            last_name?: string;
            username?: string;
            language_code?: string;
            photo_url?: string;
            is_premium?: boolean;
          };
        };
        colorScheme?: 'light' | 'dark';
        themeParams?: Record<string, string>;
        isExpanded?: boolean;
        viewportHeight?: number;
        viewportStableHeight?: number;
        expand: () => void;
        ready: () => void;
        close: () => void;
        onEvent?: (eventType: string, callback: () => void) => void;
        offEvent?: (eventType: string, callback: () => void) => void;
        openInvoice?: (url: string, callback?: (status: string) => void) => void;
        HapticFeedback?: {
          impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
          notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
          selectionChanged: () => void;
        };
      };
    };
  }
}

/**
 * Returns the raw signed Telegram WebApp initData string for server-side verification.
 * Never use initDataUnsafe as authentication proof.
 */
export const getTelegramInitData = (): string => {
  if (typeof window !== 'undefined' && typeof window.Telegram?.WebApp?.initData === 'string') {
    return window.Telegram.WebApp.initData.trim();
  }
  return '';
};

export const isTelegramWebApp = (): boolean => {
  return Boolean(getTelegramInitData());
};

export const initTelegramWebApp = () => {
  if (typeof window !== 'undefined' && window.Telegram?.WebApp) {
    const webApp = window.Telegram.WebApp;
    webApp.ready?.();
    webApp.expand?.();
  }
};

export const installDynamicViewportVars = (): (() => void) => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const root = document.documentElement;
  const updateHeight = () => {
    const tgHeight = window.Telegram?.WebApp?.viewportHeight;
    const vvHeight = window.visualViewport?.height;
    const innerH = window.innerHeight;
    const nextHeight = Math.round(
      typeof vvHeight === 'number' && vvHeight > 0
        ? typeof tgHeight === 'number' && tgHeight > 0
          ? Math.min(tgHeight, vvHeight)
          : vvHeight
        : typeof tgHeight === 'number' && tgHeight > 0
          ? tgHeight
          : innerH
    );
    if (nextHeight > 0) {
      root.style.setProperty('--app-height', `${nextHeight}px`);
    }
  };

  updateHeight();

  const onViewportChanged = () => {
    window.Telegram?.WebApp?.expand?.();
    updateHeight();
  };

  window.addEventListener('resize', updateHeight, { passive: true });
  window.addEventListener('orientationchange', updateHeight, { passive: true });
  window.visualViewport?.addEventListener('resize', updateHeight, { passive: true });
  window.visualViewport?.addEventListener('scroll', updateHeight, { passive: true });
  window.Telegram?.WebApp?.onEvent?.('viewportChanged', onViewportChanged);

  return () => {
    window.removeEventListener('resize', updateHeight);
    window.removeEventListener('orientationchange', updateHeight);
    window.visualViewport?.removeEventListener('resize', updateHeight);
    window.visualViewport?.removeEventListener('scroll', updateHeight);
    window.Telegram?.WebApp?.offEvent?.('viewportChanged', onViewportChanged);
  };
};

export const getTelegramUserData = () => {
  if (typeof window !== 'undefined' && window.Telegram?.WebApp?.initDataUnsafe?.user) {
    return window.Telegram.WebApp.initDataUnsafe.user;
  }
  return null;
};

export const triggerHaptic = (
  type: 'light' | 'medium' | 'heavy' | 'success' | 'selection' | 'warning' | 'error' = 'medium'
) => {
  if (typeof window === 'undefined') return;
  try {
    const prefs = loadQuietPrefs();
    if (!prefs.hapticsEnabled || isWithinQuietHours(prefs)) {
      return;
    }
  } catch {}

  if (window.Telegram?.WebApp?.HapticFeedback) {
    const haptic = window.Telegram.WebApp.HapticFeedback;
    if (type === 'success' || type === 'warning' || type === 'error') {
      haptic.notificationOccurred(type);
    } else if (type === 'selection') {
      haptic.selectionChanged();
    } else {
      haptic.impactOccurred(type);
    }
    return;
  }

  // Gentle mobile Web Vibration fallback
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      const durationMap: Record<string, number | number[]> = {
        light: 8,
        selection: 6,
        medium: 14,
        heavy: 22,
        success: [10, 35, 14],
        warning: [16, 40, 16],
        error: [22, 35, 22],
      };
      navigator.vibrate(durationMap[type] ?? 10);
    } catch {}
  }
};

export const openTelegramInvoice = (invoiceUrl: string): Promise<string> => {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.Telegram?.WebApp?.openInvoice) {
      window.Telegram.WebApp.openInvoice(invoiceUrl, (status) => {
        resolve(status); // 'paid' | 'cancelled' | 'failed' | 'pending'
      });
    } else {
      // Direct Web Fallback simulation for preview testing
      setTimeout(() => {
        resolve('paid');
      }, 1500);
    }
  });
};
