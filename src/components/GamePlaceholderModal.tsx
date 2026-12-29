import React, { useEffect } from 'react';
import { X, Gamepad2, Sparkles } from 'lucide-react';
import { useLanguage } from '../utils/i18n';
import { Button } from './ui';

export interface GamePlaceholderModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const GamePlaceholderModal: React.FC<GamePlaceholderModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { t } = useLanguage();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      id="enmmoe-game-placeholder"
      role="dialog"
      aria-modal="true"
      aria-labelledby="game-placeholder-title"
      className="fixed inset-0 z-[70] h-app-screen bg-white dark:bg-black text-black dark:text-white flex flex-col overflow-hidden"
    >
      <header className="shrink-0 pt-safe border-b border-black/[0.06] dark:border-white/[0.08] bg-white/95 dark:bg-black/95 backdrop-blur-xl">
        <div className="h-12 px-4 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Gamepad2 className="w-6 h-6 text-[#0A84FF] shrink-0" />
            <h1
              id="game-placeholder-title"
              className="text-[17px] font-semibold tracking-tight truncate"
            >
              {t('game', 'Game')}
            </h1>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('close', 'Close')}
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <X className="w-6 h-6 shrink-0" />
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 flex items-center justify-center p-6 pb-safe overflow-y-auto">
        <div className="w-full max-w-sm bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-3xl p-7 text-center space-y-5">
          <div className="w-16 h-16 rounded-full bg-[#0A84FF]/10 dark:bg-[#0A84FF]/20 text-[#0A84FF] flex items-center justify-center mx-auto">
            <Gamepad2 className="w-7 h-7" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white dark:bg-[#2C2C2E] text-[12px] font-semibold text-[#0A84FF]">
              <Sparkles className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
              <span>{t('game_placeholder_badge', '2D Experience Coming Soon')}</span>
            </div>

            <h2 className="text-[22px] font-bold tracking-tight text-black dark:text-white">
              {t('game_placeholder_title', 'Rebuilding Game in 2D')}
            </h2>

            <p className="text-[15px] text-[#636366] dark:text-[#98989D] leading-relaxed">
              {t(
                'game_placeholder_description',
                "We're crafting a faster, lighter 2D game experience for enmmoe. Thanks for your patience while we get it ready."
              )}
            </p>
          </div>

          <Button
            variant="primary"
            size="md"
            onClick={onClose}
            className="w-full"
          >
            {t('game_placeholder_back', 'Back to enmmoe')}
          </Button>
        </div>
      </main>
    </div>
  );
};
