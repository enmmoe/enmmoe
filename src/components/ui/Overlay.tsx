import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence, useDragControls } from 'motion/react';
import { ChevronLeft, X } from 'lucide-react';
import { useLanguage } from '../../utils/i18n';
import { AppIcon } from './Icon';
import {
  IOS_EASE,
  IOS_SHEET_DISMISS_OFFSET,
  IOS_SHEET_DISMISS_VELOCITY,
  IOS_SPRING_SHEET,
  IOS_TRANSITION_FAST,
  IOS_TRANSITION_ROUTE,
} from '../../utils/motion';

export interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  maxHeightClass?: string;
  showCloseButton?: boolean;
  dismissible?: boolean;
  headerRight?: React.ReactNode;
  surfaceClassName?: string;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  children,
  maxHeightClass = 'max-h-[min(88vh,calc(var(--app-height,100dvh)-16px))]',
  showCloseButton = true,
  dismissible = true,
  headerRight,
  surfaceClassName = 'bg-white dark:bg-[#1C1C1E]',
}) => {
  const { t } = useLanguage();
  const dragControls = useDragControls();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const raf = requestAnimationFrame(() => {
      sheetRef.current?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      prevFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !dismissible) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, dismissible, onClose]);

  const effectiveCloseButton = dismissible && showCloseButton;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: IOS_EASE }}
            onClick={() => {
              if (dismissible) onClose();
            }}
            className="absolute inset-0 bg-black/35 dark:bg-black/65 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ y: '100%', opacity: 0.94 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.94 }}
            transition={IOS_SPRING_SHEET}
            drag={dismissible ? 'y' : false}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0, bottom: 0.35 }}
            onDragEnd={(_, info) => {
              if (
                dismissible &&
                (info.offset.y > IOS_SHEET_DISMISS_OFFSET ||
                  info.velocity.y > IOS_SHEET_DISMISS_VELOCITY)
              ) {
                onClose();
              }
            }}
            onClick={(e) => e.stopPropagation()}
            ref={sheetRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={title || t('sheet_label', 'Sheet')}
            className={`relative z-10 w-full sm:max-w-md ${surfaceClassName} text-black dark:text-white rounded-t-[20px] sm:rounded-[20px] shadow-[0_-10px_40px_rgba(0,0,0,0.16)] flex flex-col overflow-hidden outline-none ${maxHeightClass}`}
          >
            {/* Drag Handle (exclusive drag trigger so inner scroll never fights dismissal) */}
            {dismissible && (
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="pt-2.5 pb-1.5 flex justify-center shrink-0 cursor-grab active:cursor-grabbing touch-none"
              >
                <div className="w-9 h-[5px] rounded-full bg-black/[0.2] dark:bg-white/[0.28]" />
              </div>
            )}

            {(title || effectiveCloseButton || headerRight) && (
              <div
                onPointerDown={(e) => {
                  const target = e.target as HTMLElement | null;
                  if (dismissible && !target?.closest('button, a, input, select, textarea')) {
                    dragControls.start(e);
                  }
                }}
                className={`px-4 ${dismissible ? 'py-1.5' : 'pt-4 pb-1.5'} flex items-center justify-between shrink-0 touch-none`}
              >
                <h3 className="text-[18px] font-semibold truncate">{title}</h3>
                <div className="flex items-center gap-1 -me-1.5">
                  {headerRight}
                  {effectiveCloseButton && (
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label={t('close', 'Close')}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors ios-press cursor-pointer bg-transparent border-0"
                    >
                      <AppIcon icon={X} size="md" weight="medium" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto overscroll-contain pb-safe">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export interface DialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  destructive?: boolean;
  children?: React.ReactNode;
}

export const Dialog: React.FC<DialogProps> = ({
  isOpen,
  onClose,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  destructive = false,
  children,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const raf = requestAnimationFrame(() => {
      dialogRef.current?.focus({ preventScroll: true });
    });
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', handleKey);
      prevFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: IOS_EASE }}
            onClick={onClose}
            className="absolute inset-0 bg-black/35 dark:bg-black/65 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={IOS_TRANSITION_FAST}
            onClick={(e) => e.stopPropagation()}
            ref={dialogRef}
            tabIndex={-1}
            role="alertdialog"
            aria-modal="true"
            aria-label={title}
            className="relative z-10 w-full max-w-[320px] bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-2xl rounded-[20px] border border-black/[0.08] dark:border-white/[0.12] shadow-2xl overflow-hidden text-center outline-none"
          >
            <div className="p-5">
              <h3 className="text-[18px] font-semibold text-black dark:text-white">{title}</h3>
              {description && (
                <p className="text-[14px] text-[#636366] dark:text-[#98989D] mt-1.5 leading-snug">
                  {description}
                </p>
              )}
              {children && <div className="mt-3 text-start">{children}</div>}
            </div>

            <div className="grid grid-cols-2 border-t border-black/[0.08] dark:border-white/[0.1] divide-x rtl:divide-x-reverse divide-black/[0.08] dark:divide-white/[0.1]">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] py-3 text-[17px] font-normal text-[#0A84FF] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer transition-colors"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onConfirm?.();
                  onClose();
                }}
                className={`min-h-[44px] py-3 text-[17px] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer transition-colors ${
                  destructive
                    ? 'font-bold text-[#FF3B30] dark:text-[#FF453A]'
                    : 'font-semibold text-[#0A84FF]'
                }`}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export interface FullScreenScreenProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  largeTitle?: string;
  children: React.ReactNode;
  dismissible?: boolean;
  showCloseButton?: boolean;
  enableSwipeBack?: boolean;
  leftAction?: 'back' | 'close' | React.ReactNode;
  headerCenter?: React.ReactNode;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  id?: string;
  zIndexClass?: string;
  bgClassName?: string;
  headerBgClassName?: string;
  contentMaxWidthClass?: string;
  bodyClassName?: string;
  hideHeader?: boolean;
  hideHeaderBorder?: boolean;
  footerClassName?: string;
}

export const FullScreenScreen: React.FC<FullScreenScreenProps> = ({
  isOpen,
  onClose,
  title,
  largeTitle,
  children,
  dismissible = true,
  showCloseButton = true,
  enableSwipeBack,
  leftAction = 'close',
  headerCenter,
  headerRight,
  footer,
  id,
  zIndexClass = 'z-50',
  bgClassName = 'bg-white dark:bg-black',
  headerBgClassName,
  contentMaxWidthClass = 'max-w-2xl',
  bodyClassName = '',
  hideHeader = false,
  hideHeaderBorder = false,
  footerClassName,
}) => {
  const isGroupedCanvas = bgClassName.includes('[#F2F2F7]');
  const resolvedHeaderBgClassName =
    headerBgClassName ??
    (isGroupedCanvas
      ? 'bg-[#F2F2F7]/85 dark:bg-black/85 backdrop-blur-xl'
      : 'bg-white/80 dark:bg-black/80 backdrop-blur-xl');
  const resolvedFooterClassName =
    footerClassName ??
    (isGroupedCanvas
      ? 'border-t-[0.5px] border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7]/85 dark:bg-black/85 backdrop-blur-xl'
      : 'border-t-[0.5px] border-black/[0.1] dark:border-white/[0.12] bg-white/80 dark:bg-black/80 backdrop-blur-xl');
  const { t, isRtl } = useLanguage();
  const screenRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const [isBodyScrolled, setIsBodyScrolled] = React.useState(false);
  const swipeControls = useDragControls();
  const canSwipeBack =
    dismissible && (enableSwipeBack ?? leftAction === 'back');

  useEffect(() => {
    if (!isOpen) {
      setIsBodyScrolled(false);
      return;
    }
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const raf = requestAnimationFrame(() => {
      screenRef.current?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      prevFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !dismissible) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, dismissible, onClose]);

  const effectiveCloseButton = dismissible && showCloseButton;
  const resolvedCompactTitle = title ?? largeTitle;
  const showCompactTitle = !largeTitle || isBodyScrolled;
  const showHairline = !hideHeaderBorder && (!largeTitle || isBodyScrolled);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          id={id}
          ref={screenRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={resolvedCompactTitle || t('sheet_label', 'Screen')}
          dir={isRtl ? 'rtl' : 'ltr'}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 14 }}
          transition={IOS_TRANSITION_ROUTE}
          drag={canSwipeBack ? 'x' : false}
          dragControls={swipeControls}
          dragListener={false}
          dragConstraints={isRtl ? { left: -320, right: 0 } : { left: 0, right: 320 }}
          dragElastic={isRtl ? { left: 0.15, right: 0 } : { left: 0, right: 0.15 }}
          onPointerDown={(e) => {
            if (!canSwipeBack || e.button > 0) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest('input, textarea, select')) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const distFromEdge = isRtl ? rect.right - e.clientX : e.clientX - rect.left;
            if (distFromEdge >= 0 && distFromEdge <= 36) {
              swipeControls.start(e);
            }
          }}
          onDragEnd={(_, info) => {
            if (!canSwipeBack) return;
            const directionalOffset = isRtl ? -info.offset.x : info.offset.x;
            const directionalVelocity = isRtl ? -info.velocity.x : info.velocity.x;
            if (directionalOffset > 82 || directionalVelocity > 440) {
              onClose();
            }
          }}
          className={`fixed inset-0 ${zIndexClass} h-app-screen w-full flex flex-col overflow-hidden outline-none text-black dark:text-white ${bgClassName}`}
        >
          {!hideHeader && (
            <header
              className={`shrink-0 pt-safe transition-colors duration-200 ${
                showHairline
                  ? 'border-b-[0.5px] border-black/[0.12] dark:border-white/[0.14]'
                  : 'border-b-[0.5px] border-transparent'
              } ${resolvedHeaderBgClassName}`}
            >
              <div
                className={`w-full ${contentMaxWidthClass} mx-auto min-h-[46px] px-3 sm:px-4 flex items-center justify-between gap-2`}
              >
                <div className="min-w-[44px] flex items-center justify-start">
                  {React.isValidElement(leftAction) ? (
                    leftAction
                  ) : effectiveCloseButton && leftAction === 'back' ? (
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label={t('back', 'Back')}
                      className="min-w-[44px] min-h-[44px] -ms-2 px-1.5 flex items-center justify-center gap-0.5 text-[#0A84FF] hover:opacity-80 transition-opacity ios-press cursor-pointer bg-transparent border-0"
                    >
                      <AppIcon icon={ChevronLeft} size="lg" weight="medium" className="rtl:rotate-180" />
                    </button>
                  ) : effectiveCloseButton && leftAction === 'close' ? (
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label={t('close', 'Close')}
                      className="min-w-[44px] min-h-[44px] -ms-2 flex items-center justify-center rounded-full text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors ios-press cursor-pointer bg-transparent border-0"
                    >
                      <AppIcon icon={X} size="md" weight="medium" />
                    </button>
                  ) : null}
                </div>

                <div className="flex-1 min-w-0 flex items-center justify-center">
                  {headerCenter ? (
                    headerCenter
                  ) : resolvedCompactTitle ? (
                    <h2
                      className={`text-[17px] font-semibold tracking-tight truncate text-center transition-all duration-200 ${
                        showCompactTitle
                          ? 'opacity-100 translate-y-0'
                          : 'opacity-0 translate-y-1 pointer-events-none'
                      }`}
                    >
                      {resolvedCompactTitle}
                    </h2>
                  ) : null}
                </div>

                <div className="min-w-[44px] flex items-center justify-end gap-1">
                  {headerRight}
                </div>
              </div>
            </header>
          )}

          <div
            onScroll={(e) => {
              const nextScrolled = e.currentTarget.scrollTop > 10;
              setIsBodyScrolled((prev) => (prev === nextScrolled ? prev : nextScrolled));
            }}
            className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${footer ? '' : 'pb-safe'}`}
          >
            <div className={`w-full min-h-full ${contentMaxWidthClass} mx-auto ${bodyClassName}`}>
              {largeTitle && (
                <div
                  className={`px-4 pt-1 pb-2 transition-opacity duration-150 ${
                    isBodyScrolled ? 'opacity-25' : 'opacity-100'
                  }`}
                >
                  <h1 className="text-[34px] font-bold tracking-tight leading-[1.12] text-black dark:text-white truncate">
                    {largeTitle}
                  </h1>
                </div>
              )}
              {children}
            </div>
          </div>

          {footer && (
            <div className={`shrink-0 pb-safe ${resolvedFooterClassName}`}>
              <div className={`w-full ${contentMaxWidthClass} mx-auto px-4 py-3`}>
                {footer}
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

