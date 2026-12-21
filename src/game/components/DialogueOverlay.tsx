import React, { useEffect, useState } from 'react';
import { useLanguage } from '../../utils/i18n';
import { Coffee, Gift, Heart, X } from 'lucide-react';
import { GIFT_CATALOG } from '../wardrobeCatalog';
import {
  DialogueChoice,
  DialogueLine,
  ExpressionId,
  LocationId,
  MainCharacterProfile,
  OutfitItem,
  RelationshipState,
  TimeOfDay,
} from '../types';

export interface DialogueOverlayProps {
  character: MainCharacterProfile;
  relationship: RelationshipState;
  lines: DialogueLine[];
  location: LocationId;
  timeOfDay: TimeOfDay;
  textSpeed: 'normal' | 'fast';
  customOutfits: OutfitItem[];
  inventoryGifts: Record<string, number>;
  onGiveGift: (giftId: string) => { affectionGain: number; reactionText: string; expression: ExpressionId };
  onChoiceSelected: (choice: DialogueChoice) => void;
  onInviteCafeDate: () => void;
  onClose: () => void;
}

export const DialogueOverlay: React.FC<DialogueOverlayProps> = ({
  character,
  relationship,
  lines,
  textSpeed,
  inventoryGifts,
  onGiveGift,
  onChoiceSelected,
  onInviteCafeDate,
  onClose,
}) => {
  const { t } = useLanguage();
  const [lineIndex, setLineIndex] = useState(0);
  const [overrideLine, setOverrideLine] = useState<{
    text: string;
    expression: ExpressionId;
    endAfter?: boolean;
  } | null>(null);
  const [displayedCount, setDisplayedCount] = useState(0);
  const [showGiftTray, setShowGiftTray] = useState(false);

  const activeBaseLine = lines[Math.min(lineIndex, lines.length - 1)];
  const currentText = overrideLine ? overrideLine.text : activeBaseLine?.text || '';
  const currentExpression: ExpressionId = overrideLine
    ? overrideLine.expression
    : activeBaseLine?.expression || 'smiling';
  const currentChoices = overrideLine ? undefined : activeBaseLine?.choices;

  useEffect(() => {
    setDisplayedCount(0);
    const intervalMs = textSpeed === 'fast' ? 12 : 22;
    const timer = window.setInterval(() => {
      setDisplayedCount((prev) => {
        if (prev >= currentText.length) {
          window.clearInterval(timer);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [currentText, textSpeed]);

  const isTypingFinished = displayedCount >= currentText.length;
  const ownedGifts = GIFT_CATALOG.filter((g) => (inventoryGifts[g.id] || 0) > 0);
  const initials = character.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleAdvance = () => {
    if (!isTypingFinished) {
      setDisplayedCount(currentText.length);
      return;
    }
    if (overrideLine) {
      if (overrideLine.endAfter) {
        onClose();
        return;
      }
      setOverrideLine(null);
      if (lineIndex + 1 < lines.length) {
        setLineIndex(lineIndex + 1);
      } else {
        onClose();
      }
      return;
    }
    if (currentChoices && currentChoices.length > 0) {
      return;
    }
    if (lineIndex + 1 < lines.length) {
      setLineIndex(lineIndex + 1);
    } else {
      onClose();
    }
  };

  const handlePickChoice = (choice: DialogueChoice) => {
    onChoiceSelected(choice);
    setOverrideLine({
      text: choice.replyText,
      expression: choice.expression,
      endAfter: true,
    });
  };

  const handleSendGift = (giftId: string) => {
    const result = onGiveGift(giftId);
    setShowGiftTray(false);
    setOverrideLine({
      text: result.reactionText,
      expression: result.expression,
      endAfter: false,
    });
  };

  const heartCount = Math.min(5, Math.max(1, Math.ceil(relationship.affection / 20)));

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/30">
      {/* Top Action Strip (keeps live 3D world visible behind) */}
      <div className="absolute top-0 left-0 right-0 z-20 px-3 pt-safe pt-2 flex items-center justify-between gap-2">
        <div className="px-3 py-1.5 rounded-xl bg-white/95 dark:bg-[#141822]/95 border border-black/10 dark:border-white/15 shadow-sm flex items-center gap-2">
          <span
            className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
            style={{ backgroundColor: character.signatureColor || '#0A84FF' }}
          >
            {initials}
          </span>
          <span className="text-[13px] font-bold text-[#111827] dark:text-white">
            {character.name}
          </span>
          <div className="flex items-center gap-0.5" aria-label={`Affection ${relationship.affection}`}>
            {Array.from({ length: 5 }).map((_, idx) => (
              <Heart
                key={idx}
                className={`w-3.5 h-3.5 ${
                  idx < heartCount
                    ? 'text-[#0A84FF] fill-[#0A84FF]'
                    : 'text-[#CBD5E1] dark:text-white/25'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowGiftTray((v) => !v)}
            className="min-h-[36px] px-3 rounded-xl bg-white/95 dark:bg-[#141822]/95 border border-black/10 dark:border-white/15 text-[#111827] dark:text-white text-[12px] font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Gift className="w-3.5 h-3.5 text-[#0A84FF]" />
            <span>{t('gift_label', 'Gift')}</span>
          </button>
          <button
            type="button"
            onClick={onInviteCafeDate}
            className="min-h-[36px] px-3 rounded-xl bg-white/95 dark:bg-[#141822]/95 border border-black/10 dark:border-white/15 text-[#111827] dark:text-white text-[12px] font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Coffee className="w-3.5 h-3.5 text-[#0A84FF]" />
            <span>{t('cafe_label', 'Café')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close_dialogue', 'Close dialogue')}
            className="w-9 h-9 rounded-xl bg-white/95 dark:bg-[#141822]/95 border border-black/10 dark:border-white/15 text-[#111827] dark:text-white flex items-center justify-center shadow-sm cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Gift Drawer */}
      {showGiftTray && (
        <div className="relative z-20 mx-3 mb-2 p-3 rounded-2xl bg-white/96 dark:bg-[#141822]/96 shadow-lg border border-black/10 dark:border-white/15">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[13px] font-semibold text-[#111827] dark:text-white">{t('give_a_gift', 'Give a Gift')}</span>
            <span className="text-[11px] text-[#64748B]">{t('buy_more_boutique', 'Buy more at Boutique')}</span>
          </div>
          {ownedGifts.length === 0 ? (
            <p className="text-[12px] text-[#64748B] py-1">
              No gifts in bag yet. Visit Atelier Boutique or ON-MART 24.
            </p>
          ) : (
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {ownedGifts.map((gift) => (
                <button
                  key={gift.id}
                  type="button"
                  onClick={() => handleSendGift(gift.id)}
                  className="shrink-0 px-3 py-2 rounded-xl bg-[#F1F5F9] dark:bg-[#1E2432] border border-black/8 dark:border-white/12 text-left cursor-pointer"
                >
                  <p className="text-[12px] font-semibold text-[#111827] dark:text-white">{gift.name}</p>
                  <p className="text-[11px] text-[#64748B]">x{inventoryGifts[gift.id]}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Clean Solid Bottom Dialogue Sheet (no backdrop-blur over WebGL, no 2D cartoon portrait) */}
      <div className="relative z-30 bg-white dark:bg-[#141822] rounded-t-3xl px-5 pt-4 pb-safe pb-5 shadow-2xl border-t border-black/10 dark:border-white/12">
        <div className="flex items-center justify-between mb-1.5">
          <div className="inline-flex items-center gap-2">
            <span className="text-[15px] font-bold text-[#111827] dark:text-white">
              {character.name}
            </span>
            <span className="text-[11px] font-medium text-[#64748B] capitalize">
              {currentExpression}
            </span>
          </div>
          <span className="text-[11px] font-medium text-[#64748B]">
            {character.koreanName}
          </span>
        </div>

        <p
          onClick={handleAdvance}
          className="min-h-[60px] text-[15px] leading-relaxed text-[#1F2937] dark:text-white/95 cursor-pointer select-text"
        >
          {currentText.slice(0, displayedCount)}
        </p>

        {isTypingFinished && currentChoices && currentChoices.length > 0 ? (
          <div className="mt-3 space-y-2">
            {currentChoices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                onClick={() => handlePickChoice(choice)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] dark:bg-[#1E2534] dark:hover:bg-[#273044] border border-black/8 dark:border-white/12 text-left text-[13px] font-medium text-[#111827] dark:text-white cursor-pointer"
              >
                {choice.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={handleAdvance}
              className="min-h-[40px] px-5 rounded-xl bg-[#0A84FF] hover:bg-[#0070E0] text-white text-[13px] font-semibold cursor-pointer"
            >
              {!isTypingFinished
                ? 'Skip'
                : overrideLine?.endAfter || lineIndex + 1 >= lines.length
                ? 'Finish'
                : 'Continue'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
