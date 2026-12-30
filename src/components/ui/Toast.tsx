import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, AlertCircle, Info, WifiOff, X } from 'lucide-react';
import { useLanguage } from '../../utils/i18n';
import { AppIcon } from './Icon';

export type ToastType = 'success' | 'error' | 'info' | 'offline';

export interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastContextValue {
  showToast: (
    message: string,
    options?: {
      type?: ToastType;
      durationMs?: number;
      actionLabel?: string;
      onAction?: () => void;
    }
  ) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  dismissToast: () => {},
});

export const useToast = () => useContext(ToastContext);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t: tr } = useLanguage();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const recentToastRef = useRef<{ message: string; type: ToastType; at: number } | null>(null);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach((timerId) => clearTimeout(timerId));
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    if (timersRef.current[id]) {
      clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (
      message: string,
      options?: {
        type?: ToastType;
        durationMs?: number;
        actionLabel?: string;
        onAction?: () => void;
      }
    ) => {
      const cleanMessage = message.trim();
      if (!cleanMessage) return;
      const type = options?.type || 'info';
      const now = Date.now();
      if (
        recentToastRef.current &&
        recentToastRef.current.message === cleanMessage &&
        recentToastRef.current.type === type &&
        now - recentToastRef.current.at < 1200
      ) {
        return;
      }
      recentToastRef.current = { message: cleanMessage, type, at: now };

      const id = `toast-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const durationMs =
        options?.durationMs ?? (type === 'error' || type === 'offline' ? 3800 : 2600);

      setToasts((prev) => {
        const filtered = prev.filter((t) => t.message !== cleanMessage);
        return [
          ...filtered.slice(-1),
          {
            id,
            message: cleanMessage,
            type,
            actionLabel: options?.actionLabel,
            onAction: options?.onAction,
          },
        ];
      });

      if (durationMs > 0) {
        timersRef.current[id] = setTimeout(() => {
          dismissToast(id);
        }, durationMs);
      }
    },
    [dismissToast]
  );

  const renderIcon = (type: ToastType) => {
    switch (type) {
      case 'success':
        return <AppIcon icon={CheckCircle2} size="xl" className="text-[#0A84FF]" />;
      case 'error':
        return <AppIcon icon={AlertCircle} size="xl" className="text-[#FF3B30]" />;
      case 'offline':
        return <AppIcon icon={WifiOff} size="xl" className="text-[#636366] dark:text-[#98989D]" />;
      default:
        return <AppIcon icon={Info} size="xl" className="text-[#0A84FF]" />;
    }
  };

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed top-[56px] inset-x-0 z-[100] pointer-events-none flex flex-col items-center gap-2 px-4 pt-safe"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              role={toast.type === 'error' ? 'alert' : 'status'}
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              drag="y"
              dragConstraints={{ top: -64, bottom: 0 }}
              dragElastic={{ top: 0.4, bottom: 0 }}
              onDragEnd={(_, info) => {
                if (info.offset.y < -28 || info.velocity.y < -260) {
                  dismissToast(toast.id);
                }
              }}
              className="pointer-events-auto max-w-sm w-auto min-w-[220px] bg-white/95 dark:bg-[#2C2C2E]/95 backdrop-blur-xl text-black dark:text-white border border-black/[0.08] dark:border-white/[0.12] rounded-2xl px-3.5 py-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.12)] flex items-center gap-2.5"
            >
              {renderIcon(toast.type)}
              <span className="text-[14px] font-medium leading-snug flex-1">
                {toast.message}
              </span>
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    dismissToast(toast.id);
                  }}
                  className="min-h-[44px] inline-flex items-center text-[13px] font-semibold text-[#0A84FF] px-3.5 -my-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                >
                  {toast.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label={tr('dismiss_notification', 'Dismiss notification')}
                className="min-w-[44px] min-h-[44px] -my-2 -me-2 flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white rounded-full cursor-pointer shrink-0 bg-transparent border-0"
              >
                <AppIcon icon={X} size="xs" weight="medium" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};
