import React, { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { ChatPetAccessoryId, SocialConversation, StreakPetSpecies, User } from '../types';
import { resolveConversationCompanion } from '../utils/streaks';
import { AppIcon, BottomSheet } from './ui';
import { useLanguage } from '../utils/i18n';
import { InteractiveStreakSprite } from './StreakPetCompanion';

interface ConversationCompanionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  conversation: SocialConversation | null;
  currentUser: User;
  externalReactionNonce?: number;
  onInteract?: (payload: {
    conversationId: string;
    action: 'pet' | 'feed' | 'equip' | 'rename' | 'species' | 'restore';
    accessoryId?: ChatPetAccessoryId;
    name?: string;
    species?: StreakPetSpecies;
  }) => Promise<void> | void;
}

/**
 * Minimal, serene Shared Maltese Puppy Companion sheet synced directly
 * with the canonical conversation companion model.
 */
export const ConversationCompanionSheet: React.FC<
  ConversationCompanionSheetProps
> = ({
  isOpen,
  onClose,
  conversation,
  currentUser,
  externalReactionNonce = 0,
  onInteract,
}) => {
  const { t } = useLanguage();
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const companion = resolveConversationCompanion(conversation, currentUser.id);

  useEffect(() => {
    setDraftName(companion.name);
    setIsEditingName(false);
  }, [conversation?.id, isOpen, companion.name]);

  if (!conversation) return null;

  const handleSaveName = async () => {
    const clean = draftName.trim().slice(0, 24);
    if (!clean || !onInteract || isSaving) {
      setIsEditingName(false);
      return;
    }
    setIsSaving(true);
    try {
      await onInteract({
        conversationId: conversation.id,
        action: 'rename',
        name: clean,
      });
      setIsEditingName(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('shared_companion_pet', 'Shared Puppy Companion')}
    >
      <div
        className="px-6 pt-8 pb-12 flex flex-col items-center justify-center text-center"
        data-testid="conversation-companion-sheet"
      >
        <InteractiveStreakSprite
          size={156}
          streakDays={companion.streakDays}
          status={companion.status}
          stage={companion.stage}
          species={companion.species}
          accessory={companion.equippedClothing}
          mood={companion.mood}
          isFrozen={companion.isFrozen}
          testId="companion-hero-tap-btn"
          ariaLabel={t('tap_to_pat', 'Tap to pet')}
          externalReactionNonce={externalReactionNonce}
          onSyncAction={
            onInteract
              ? () => {
                  onInteract({ conversationId: conversation.id, action: 'pet' });
                }
              : undefined
          }
          className="p-2"
        />

        {/* Quiet inline editable name */}
        <div className="mt-5 w-full flex flex-col items-center">
          {isEditingName ? (
            <div className="flex items-center justify-center gap-2 max-w-[260px] w-full">
              <input
                type="text"
                data-testid="companion-name-input"
                value={draftName}
                maxLength={24}
                autoFocus
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveName();
                  if (e.key === 'Escape') setIsEditingName(false);
                }}
                aria-label={t('companion_name_label', 'Companion name')}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[16px] text-black dark:text-white outline-none text-center"
              />
              <button
                type="button"
                data-testid="companion-name-save-btn"
                disabled={isSaving || !draftName.trim()}
                onClick={handleSaveName}
                className="min-h-[44px] px-4 py-2 rounded-full bg-black dark:bg-white text-white dark:text-black text-[14px] font-semibold cursor-pointer disabled:opacity-40"
              >
                {t('save_label', 'Save')}
              </button>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1">
              <h3
                data-testid="companion-name-heading"
                className="text-[20px] font-semibold text-black dark:text-white tracking-tight"
              >
                {companion.name}
              </h3>
              {onInteract && (
                <button
                  type="button"
                  data-testid="companion-rename-btn"
                  aria-label={t('companion_name_label', 'Companion name')}
                  onClick={() => {
                    setDraftName(companion.name);
                    setIsEditingName(true);
                  }}
                  className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer transition-colors"
                >
                  <AppIcon icon={Pencil} size={15} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </BottomSheet>
  );
};
