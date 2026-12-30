import React, { Suspense, useEffect, useState } from 'react';
import { ArrowLeft, Wallet } from 'lucide-react';
import { SocialPost, Story } from '../types';
import { GIFT_CATALOG } from './wardrobeCatalog';
import { buildConversationLines } from './characterData';
import {
  LOCATION_META,
  advanceGameTime,
  formatTimeLabel,
  getOutfitById,
  loadGameSaveSync,
  persistGameSave,
  recoverGameSaveFromIDB,
  resetGameSave,
} from './saveSystem';
import {
  DialogueChoice,
  DialogueLine,
  ExpressionId,
  GameSaveState,
  LocationId,
  MainCharacterProfile,
  OutfitItem,
  PlayerCharacter,
  StoryEventMilestone,
} from './types';
import { DialogueOverlay } from './components/DialogueOverlay';
import { RelationshipsAndMenuView } from './components/RelationshipsAndMenuViews';
import { useBackLayer } from '../navigation/NavigationContext';
import { hasAnyOverlay, useToast } from '../components/ui';
import { useLanguage } from '../utils/i18n';

const LocationSceneView = React.lazy(() =>
  import('./components/LocationSceneView').then((m) => ({
    default: m.LocationSceneView,
  }))
);
const PhotoStudioView = React.lazy(() =>
  import('./components/PhotoStudioView').then((m) => ({
    default: m.PhotoStudioView,
  }))
);
const SeoulWorld3DView = React.lazy(() =>
  import('./world3d/SeoulWorld3DView').then((m) => ({
    default: m.SeoulWorld3DView,
  }))
);

export type WebtoonGameMode = 'explore' | 'creator' | 'studio';
type GameScreen = 'world' | 'location' | 'studio' | 'bonds';

export interface WebtoonGameModalProps {
  isOpen: boolean;
  initialMode?: WebtoonGameMode;
  playerDefaultName?: string;
  onClose: () => void;
  onSelectAvatar: (avatarUrl: string) => void;
  onPublishStory?: (storyData: Partial<Story>) => void;
  onPublishPost?: (postData: Partial<SocialPost>) => void;
}

export const WebtoonGameModal: React.FC<WebtoonGameModalProps> = ({
  isOpen,
  initialMode = 'explore',
  playerDefaultName = 'Seo-yeon',
  onClose,
  onSelectAvatar,
  onPublishPost,
}) => {
  const { showToast } = useToast();
  const { t } = useLanguage();

  const [saveState, setSaveState] = useState<GameSaveState>(() => {
    const loaded = loadGameSaveSync(playerDefaultName);
    return loaded.state;
  });

  const [screen, setScreen] = useState<GameScreen>(() =>
    initialMode === 'studio' ? 'studio' : 'world'
  );

  useEffect(() => {
    if (!isOpen) return;
    if (initialMode === 'studio') setScreen('studio');
    else setScreen('world');
  }, [isOpen, initialMode]);

  useEffect(() => {
    const syncCheck = loadGameSaveSync(playerDefaultName);
    if (syncCheck.recoveredFromBackup) {
      showToast('Recovered your progress from backup save', { type: 'info' });
    } else if (syncCheck.isNewSave) {
      void recoverGameSaveFromIDB().then((restored) => {
        if (restored) {
          setSaveState(restored);
          showToast('Restored your saved Seoul life progress!', { type: 'info' });
        }
      });
    }
  }, [playerDefaultName, showToast]);

  const [dialogueSession, setDialogueSession] = useState<{
    npc: MainCharacterProfile;
    lines: DialogueLine[];
    unlockEventId?: string;
  } | null>(null);

  const handleBackStep = () => {
    if (dialogueSession) {
      setDialogueSession(null);
      return;
    }
    if (screen !== 'world' && initialMode !== 'studio') {
      setScreen('world');
      return;
    }
    onClose();
  };

  useBackLayer(isOpen, handleBackStep, 'webtoon-game-modal');

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || hasAnyOverlay()) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      e.preventDefault();
      handleBackStep();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, dialogueSession, screen, initialMode, onClose]);

  if (!isOpen) return null;

  const commitSave = (updater: (prev: GameSaveState) => GameSaveState) => {
    setSaveState((prev) => persistGameSave(updater(prev)));
  };

  const handleEnterLocation = (locId: LocationId) => {
    if (locId === 'street') {
      commitSave((prev) => ({ ...prev, currentLocation: 'street' }));
      setScreen('world');
      return;
    }
    if (locId === 'photo_studio') {
      commitSave((prev) => ({
        ...prev,
        currentLocation: 'photo_studio',
        playerX: LOCATION_META.photo_studio.streetX,
      }));
      setScreen('studio');
      return;
    }
    commitSave((prev) => ({
      ...prev,
      currentLocation: locId,
      playerX: LOCATION_META[locId]?.streetX ?? prev.playerX,
    }));
    setScreen('location');
  };

  const handleReturnTo3DWorld = () => {
    commitSave((prev) => ({ ...prev, currentLocation: 'street' }));
    setScreen('world');
  };

  const handleStartConversation = (npc: MainCharacterProfile) => {
    const rel = saveState.relationships[npc.id];
    const equipped = getOutfitById(saveState.player.equippedOutfitId, saveState.customOutfits);
    const pendingMilestone = npc.storyEvents.find(
      (ev) => rel.affection >= ev.requiredAffection && !rel.unlockedEventIds.includes(ev.id)
    );
    const lines = buildConversationLines(npc, rel, saveState.timeOfDay, equipped.category);
    setDialogueSession({
      npc,
      lines,
      unlockEventId: pendingMilestone?.id,
    });
  };

  const handleReplayEvent = (npc: MainCharacterProfile, ev: StoryEventMilestone) => {
    setDialogueSession({
      npc,
      lines: ev.dialogue,
    });
  };

  const handleChoiceSelected = (choice: DialogueChoice) => {
    if (!dialogueSession) return;
    const npcId = dialogueSession.npc.id;
    commitSave((prev) => {
      const prevRel = prev.relationships[npcId];
      const nextMemories = choice.rememberKey
        ? { ...prevRel.rememberedChoices, [choice.rememberKey]: choice.rememberValue || choice.label }
        : prevRel.rememberedChoices;
      const nextEvents =
        dialogueSession.unlockEventId &&
        !prevRel.unlockedEventIds.includes(dialogueSession.unlockEventId)
          ? [...prevRel.unlockedEventIds, dialogueSession.unlockEventId]
          : prevRel.unlockedEventIds;
      return {
        ...prev,
        relationships: {
          ...prev.relationships,
          [npcId]: {
            ...prevRel,
            affection: Math.max(0, prevRel.affection + choice.affectionDelta),
            conversationsHad: prevRel.conversationsHad + 1,
            unlockedEventIds: nextEvents,
            rememberedChoices: nextMemories,
            lastMetDay: prev.day,
          },
        },
        choiceLog: choice.rememberKey
          ? [
              ...prev.choiceLog,
              {
                characterId: npcId,
                key: choice.rememberKey,
                value: choice.rememberValue || choice.label,
                day: prev.day,
              },
            ]
          : prev.choiceLog,
      };
    });
  };

  const handleGiveGift = (
    giftId: string
  ): { affectionGain: number; reactionText: string; expression: ExpressionId } => {
    if (!dialogueSession) {
      return { affectionGain: 0, reactionText: '', expression: 'smiling' };
    }
    const npc = dialogueSession.npc;
    const gift = GIFT_CATALOG.find((g) => g.id === giftId);
    const isFav = npc.favoriteGifts.includes(giftId);
    const gain = isFav ? 14 : 6;

    commitSave((prev) => {
      const qty = prev.inventoryGifts[giftId] || 0;
      if (qty <= 0) return prev;
      const prevRel = prev.relationships[npc.id];
      return {
        ...prev,
        inventoryGifts: {
          ...prev.inventoryGifts,
          [giftId]: qty - 1,
        },
        relationships: {
          ...prev.relationships,
          [npc.id]: {
            ...prevRel,
            affection: prevRel.affection + gain,
            giftsGiven: prevRel.giftsGiven + 1,
          },
        },
      };
    });

    return {
      affectionGain: gain,
      expression: isFav ? 'happy' : 'smiling',
      reactionText: isFav
        ? `${gift?.name || 'This'} is my favorite — thank you so much! (+${gain} affection)`
        : `Thank you for ${gift?.name || 'this gift'}! (+${gain} affection)`,
    };
  };

  const handleBuyOutfit = (outfit: OutfitItem): boolean => {
    if (saveState.ownedOutfitIds.includes(outfit.id)) {
      commitSave((prev) => ({
        ...prev,
        player: { ...prev.player, equippedOutfitId: outfit.id, updatedAt: Date.now() },
      }));
      return true;
    }
    if (saveState.money < outfit.price) {
      showToast(`Not enough won! Need ₩${outfit.price.toLocaleString()}.`, { type: 'error' });
      return false;
    }
    commitSave((prev) => ({
      ...prev,
      money: prev.money - outfit.price,
      ownedOutfitIds: [...prev.ownedOutfitIds, outfit.id],
      player: { ...prev.player, equippedOutfitId: outfit.id, updatedAt: Date.now() },
    }));
    showToast(`Purchased & equipped "${outfit.name}"`, { type: 'success' });
    return true;
  };

  const handleBuyGift = (giftId: string): boolean => {
    const gift = GIFT_CATALOG.find((g) => g.id === giftId);
    if (!gift) return false;
    if (saveState.money < gift.price) {
      showToast(`Need ₩${gift.price.toLocaleString()} for ${gift.name}`, { type: 'error' });
      return false;
    }
    commitSave((prev) => ({
      ...prev,
      money: prev.money - gift.price,
      inventoryGifts: {
        ...prev.inventoryGifts,
        [gift.id]: (prev.inventoryGifts[gift.id] || 0) + 1,
      },
    }));
    showToast(`Bought ${gift.name}`, { type: 'success' });
    return true;
  };

  const handleUpdatePlayer = (patch: Partial<PlayerCharacter>) => {
    commitSave((prev) => ({
      ...prev,
      player: {
        ...prev.player,
        ...patch,
        updatedAt: Date.now(),
      },
    }));
  };

  const screenTitle =
    screen === 'studio'
      ? 'Starlight Photo Studio'
      : screen === 'bonds'
      ? 'Bonds & Progress'
      : LOCATION_META[saveState.currentLocation]?.name || 'Seongsu';

  return (
    <div
      id="webtoon-life-game-modal"
      className="fixed inset-0 z-[70] bg-[#0F1219] text-[#111827] dark:text-white flex flex-col overflow-hidden select-none"
    >
      {/* Full-bleed real-time 3D Seoul Open World */}
      {screen === 'world' ? (
        <main className="flex-1 min-h-0 relative overflow-hidden">
          <Suspense
            fallback={
              <div className="w-full h-full bg-[#0F1219] flex flex-col items-center justify-center gap-3 text-white/80 text-[13px]">
                <div className="w-7 h-7 rounded-full border-2 border-[#0A84FF] border-t-transparent animate-spin" />
                <span>{t('game_loading_seoul', 'Loading 3D Seoul...')}</span>
              </div>
            }
          >
            <SeoulWorld3DView
              player={saveState.player}
              day={saveState.day}
              timeOfDay={saveState.timeOfDay}
              clockMinutes={saveState.clockMinutes}
              money={saveState.money}
              initialPose={saveState.worldPos}
              soundEnabled={saveState.settings.soundEnabled}
              onClose={onClose}
              onPoseCommit={(pose, minutes, nextTime) => {
                commitSave((prev) => ({
                  ...prev,
                  worldPos: pose,
                  clockMinutes: minutes,
                  timeOfDay: nextTime,
                }));
              }}
              onUpdatePlayer={handleUpdatePlayer}
              onEnterLocation={handleEnterLocation}
              onTalkNpc={handleStartConversation}
              onOpenBonds={() => setScreen('bonds')}
              onOpenStudio={() => setScreen('studio')}
              onToggleSound={() =>
                commitSave((prev) => ({
                  ...prev,
                  settings: {
                    ...prev.settings,
                    soundEnabled: !prev.settings.soundEnabled,
                  },
                }))
              }
            />
          </Suspense>
        </main>
      ) : (
        <>
          {/* Clean enmmoe Neutral Header on Contextual Interior / Studio / Bonds Views */}
          <header className="shrink-0 pt-safe bg-white dark:bg-[#141822] border-b border-black/10 dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleReturnTo3DWorld}
              className="h-9 px-3 rounded-xl bg-[#E9EEF5] dark:bg-[#222938] text-[#111827] dark:text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>3D City</span>
            </button>

            <div className="min-w-0 text-center">
              <p className="text-[13px] font-bold text-[#111827] dark:text-white truncate">
                {screenTitle}
              </p>
              <p className="text-[10px] font-medium text-[#64748B]">
                Day {saveState.day} · {formatTimeLabel(saveState.timeOfDay)}
              </p>
            </div>

            <div className="px-2.5 py-1.5 rounded-xl bg-[#F1F5F9] dark:bg-[#1E2534] border border-black/8 dark:border-white/10 inline-flex items-center gap-1 text-[12px] font-bold tabular-nums text-[#111827] dark:text-white">
              <Wallet className="w-3.5 h-3.5 text-[#0A84FF]" />
              <span>₩{saveState.money.toLocaleString()}</span>
            </div>
          </header>

          <main className="flex-1 min-h-0 relative overflow-hidden">
            {screen === 'location' && (
              <Suspense
                fallback={
                  <div className="w-full h-full bg-[#0F1219] flex flex-col items-center justify-center gap-3 text-white/80 text-[13px]">
                    <div className="w-7 h-7 rounded-full border-2 border-[#0A84FF] border-t-transparent animate-spin" />
                    <span>{t('game_loading_scene', 'Loading scene...')}</span>
                  </div>
                }
              >
                <LocationSceneView
                  location={saveState.currentLocation}
                  timeOfDay={saveState.timeOfDay}
                  player={saveState.player}
                  money={saveState.money}
                  ownedOutfitIds={saveState.ownedOutfitIds}
                  customOutfits={saveState.customOutfits}
                  inventoryGifts={saveState.inventoryGifts}
                  relationships={saveState.relationships}
                  onLeaveToStreet={handleReturnTo3DWorld}
                  onTalkCharacter={handleStartConversation}
                  onBuyOutfit={handleBuyOutfit}
                  onEquipOutfit={(id) =>
                    commitSave((prev) => ({
                      ...prev,
                      player: { ...prev.player, equippedOutfitId: id, updatedAt: Date.now() },
                    }))
                  }
                  onAddCustomOutfit={(item) =>
                    commitSave((prev) => ({
                      ...prev,
                      customOutfits: [item, ...prev.customOutfits],
                      ownedOutfitIds: [...prev.ownedOutfitIds, item.id],
                    }))
                  }
                  onBuyGift={handleBuyGift}
                  onCafeDateComplete={({ partner, totalPrice, affectionGain }) => {
                    commitSave((prev) => {
                      const rel = prev.relationships[partner.id];
                      const nextTime = advanceGameTime(prev.day, prev.timeOfDay, 1);
                      return {
                        ...prev,
                        money: Math.max(0, prev.money - totalPrice),
                        day: nextTime.day,
                        timeOfDay: nextTime.timeOfDay,
                        relationships: {
                          ...prev.relationships,
                          [partner.id]: {
                            ...rel,
                            affection: rel.affection + affectionGain,
                            datesHad: rel.datesHad + 1,
                            lastMetDay: prev.day,
                          },
                        },
                      };
                    });
                    showToast(
                      `Café visit with ${partner.name.split(' ')[0]} (+${affectionGain} affection)`,
                      { type: 'success' }
                    );
                  }}
                  onEarnMoney={(amount, summary) => {
                    commitSave((prev) => ({
                      ...prev,
                      money: Math.max(0, prev.money + amount),
                    }));
                    showToast(
                      amount >= 0
                        ? `${summary}: +₩${amount.toLocaleString()}`
                        : `${summary}: -₩${Math.abs(amount).toLocaleString()}`,
                      { type: amount >= 0 ? 'success' : 'info' }
                    );
                  }}
                  onAdvanceTime={(steps = 1, toMorning = false) => {
                    commitSave((prev) => {
                      if (toMorning) {
                        return {
                          ...prev,
                          day: prev.day + 1,
                          timeOfDay: 'morning',
                          clockMinutes: 8 * 60 + 30,
                        };
                      }
                      const nextTime = advanceGameTime(prev.day, prev.timeOfDay, steps);
                      return {
                        ...prev,
                        day: nextTime.day,
                        timeOfDay: nextTime.timeOfDay,
                        clockMinutes:
                          nextTime.timeOfDay === 'morning'
                            ? 8 * 60 + 30
                            : nextTime.timeOfDay === 'afternoon'
                            ? 13 * 60 + 45
                            : 18 * 60 + 30,
                      };
                    });
                  }}
                  onOpenPhotoStudio={() => setScreen('studio')}
                  onShowToast={(msg, type = 'info') => showToast(msg, { type })}
                />
              </Suspense>
            )}

            {screen === 'studio' && (
              <Suspense
                fallback={
                  <div className="w-full h-full bg-[#0F1219] flex flex-col items-center justify-center gap-3 text-white/80 text-[13px]">
                    <div className="w-7 h-7 rounded-full border-2 border-[#0A84FF] border-t-transparent animate-spin" />
                    <span>{t('game_loading_photo_studio', 'Loading photo studio...')}</span>
                  </div>
                }
              >
                <PhotoStudioView
                  player={saveState.player}
                  timeOfDay={saveState.timeOfDay}
                  ownedOutfitIds={saveState.ownedOutfitIds}
                  customOutfits={saveState.customOutfits}
                  studioGallery={saveState.studioGallery}
                  onSavePhoto={(creation) => {
                    commitSave((prev) => ({
                      ...prev,
                      studioGallery: [creation, ...prev.studioGallery].slice(0, 36),
                    }));
                    showToast('Photo saved to IndexedDB album', { type: 'success' });
                  }}
                  onDeletePhoto={(creationId) => {
                    commitSave((prev) => ({
                      ...prev,
                      studioGallery: prev.studioGallery.filter((g) => g.id !== creationId),
                    }));
                  }}
                  onSharePhotoToFeed={
                    onPublishPost
                      ? (dataUrl, caption) => {
                          onPublishPost({
                            content: caption || `${saveState.player.name} in Seoul`,
                            mediaType: 'photo',
                            mediaUrls: [dataUrl],
                            location: 'Seongsu Photo Studio',
                            tags: ['enmmoe', 'seoul'],
                          });
                          showToast('Shared portrait to enmmoe+', { type: 'success' });
                        }
                      : undefined
                  }
                  onSetAvatar={(dataUrl) => {
                    onSelectAvatar(dataUrl);
                    showToast('Updated your enmmoe profile photo', { type: 'success' });
                  }}
                />
              </Suspense>
            )}

            {screen === 'bonds' && (
              <RelationshipsAndMenuView
                saveState={saveState}
                onTalkCharacter={handleStartConversation}
                onReplayEvent={handleReplayEvent}
                onSelectLocation={handleEnterLocation}
                onUpdateSettings={(patch) =>
                  commitSave((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, ...patch },
                  }))
                }
                onRecoverFromIDB={async () => {
                  const recovered = await recoverGameSaveFromIDB();
                  if (recovered) {
                    setSaveState(recovered);
                    showToast('Recovered latest save from IndexedDB', { type: 'success' });
                  } else {
                    showToast('Current save is already up to date', { type: 'info' });
                  }
                }}
                onResetGame={() => {
                  const fresh = resetGameSave(playerDefaultName);
                  setSaveState(fresh);
                  setScreen('world');
                  showToast('Started fresh at Day 1 with ₩135,000', { type: 'info' });
                }}
                onOpenCustomizer={handleReturnTo3DWorld}
              />
            )}
          </main>
        </>
      )}

      {/* Dialogue Sheet Overlay */}
      {dialogueSession && (
        <DialogueOverlay
          character={dialogueSession.npc}
          relationship={saveState.relationships[dialogueSession.npc.id]}
          lines={dialogueSession.lines}
          location={saveState.currentLocation}
          timeOfDay={saveState.timeOfDay}
          textSpeed={saveState.settings.textSpeed}
          customOutfits={saveState.customOutfits}
          inventoryGifts={saveState.inventoryGifts}
          onGiveGift={handleGiveGift}
          onChoiceSelected={handleChoiceSelected}
          onInviteCafeDate={() => {
            setDialogueSession(null);
            handleEnterLocation('cafe');
          }}
          onClose={() => setDialogueSession(null)}
        />
      )}
    </div>
  );
};
