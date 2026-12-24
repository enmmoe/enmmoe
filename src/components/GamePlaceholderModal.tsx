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
      className="fixed inset-0 z-[70] bg-white dark:bg-black text-black dark:text-white flex flex-col overflow-hidden"
    >
      <header className="shrink-0 pt-safe h-14 px-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08] bg-white/95 dark:bg-black/95 backdrop-blur-xl">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#0A84FF]/10 dark:bg-[#0A84FF]/20 flex items-center justify-center shrink-0">
            <Gamepad2 className="w-4 h-4 text-[#0A84FF]" />
          </div>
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
          className="min-w-[40px] min-h-[40px] rounded-full bg-[#F2F2F7] dark:bg-[#1C1C1E] flex items-center justify-center text-black dark:text-white hover:opacity-80 transition-opacity cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      <main className="flex-1 min-h-0 flex items-center justify-center p-6 overflow-y-auto">
        <div className="w-full max-w-sm bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-3xl p-7 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#0A84FF]/12 dark:bg-[#0A84FF]/20 flex items-center justify-center">
            <Gamepad2 className="w-8 h-8 text-[#0A84FF]" />
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white dark:bg-[#2C2C2E] text-[12px] font-semibold text-[#0A84FF]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('game_placeholder_badge', '2D Experience Coming Soon')}</span>
            </div>

            <h2 className="text-[22px] font-bold tracking-tight text-black dark:text-white">
              {t('game_placeholder_title', 'Rebuilding Game in 2D')}
            </h2>

            <p className="text-[15px] text-[#8E8E93] leading-relaxed">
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
