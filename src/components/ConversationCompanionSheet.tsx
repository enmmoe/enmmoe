import React, { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import {
  CompanionPetAccessoryId,
  CompanionPetSpecies,
  SocialConversation,
  User,
} from '../types';
import { normalizeCompanionPetState } from '../utils/companionPet';
import { BottomSheet } from './ui';
import { useLanguage } from '../utils/i18n';
import { InteractiveStreakSprite } from './StreakPetCompanion';

interface ConversationCompanionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  conversation: SocialConversation | null;
  currentUser: User;
  externalReactionNonce?: number;
  externalReactionType?: 'happy' | 'playful' | 'pet';
  onInteract?: (payload: {
    conversationId: string;
    action: 'pat' | 'feed' | 'play' | 'nap' | 'equip' | 'rename' | 'species';
    accessoryId?: CompanionPetAccessoryId;
    name?: string;
    species?: CompanionPetSpecies;
  }) => Promise<void> | void;
}

/**
 * Minimal, serene Shared Cat Companion view.
 * No XP meters, no energy/happiness bars, no level badges, no dashboards.
 * Just the expressive animated black cat and its optional editable name.
 */
export const ConversationCompanionSheet: React.FC<
  ConversationCompanionSheetProps
> = ({
  isOpen,
  onClose,
  conversation,
  externalReactionNonce = 0,
  externalReactionType = 'happy',
  onInteract,
}) => {
  const { t } = useLanguage();
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const companion = normalizeCompanionPetState(conversation?.companionPet);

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
      title={t('shared_companion_pet', 'Shared Companion Pet')}
    >
      <div
        className="px-6 pt-8 pb-12 flex flex-col items-center justify-center text-center"
        data-testid="conversation-companion-sheet"
      >
        {/* Pure, spacious animated Ember Fox / Marshmallow Flame Sprite */}
        <InteractiveStreakSprite
          size={156}
          streakDays={conversation.chatStreak?.currentStreak || 0}
          status={conversation.chatStreak?.currentStreak ? 'active' : 'inactive'}
          testId="companion-hero-tap-btn"
          ariaLabel={t('tap_to_pat', 'Tap to pat')}
          externalReactionNonce={externalReactionNonce}
          onSyncAction={
            onInteract
              ? (action) => {
                  onInteract({ conversationId: conversation.id, action });
                }
              : undefined
          }
          className="p-2"
        />

        {/* Quiet inline editable name */}
        <div className="mt-5 w-full flex flex-col items-center">
          {isEditingName ? (
            <div className="flex items-center justify-center gap-2 max-w-[240px] w-full">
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
                className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[16px] text-black dark:text-white outline-none text-center"
              />
              <button
                type="button"
                data-testid="companion-name-save-btn"
                disabled={isSaving || !draftName.trim()}
                onClick={handleSaveName}
                className="px-4 py-1.5 rounded-full bg-black dark:bg-white text-white dark:text-black text-[14px] font-semibold cursor-pointer disabled:opacity-40"
              >
                {t('save_label', 'Save')}
              </button>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5">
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
                  className="p-1.5 text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </BottomSheet>
  );
};
