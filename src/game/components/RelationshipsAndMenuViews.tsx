import React, { useState } from 'react';
import { useLanguage } from '../../utils/i18n';
import {
  Clock,
  Download,
  Heart,
  MapPin,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Upload,
} from 'lucide-react';
import { getRelationshipStatusLabel, MAIN_CHARACTERS } from '../characterData';
import { LOCATION_META, formatTimeLabel } from '../saveSystem';
import {
  GameSaveState,
  GameSettings,
  LocationId,
  MainCharacterProfile,
  StoryEventMilestone,
} from '../types';
import { GIFT_CATALOG } from '../wardrobeCatalog';

export interface RelationshipsAndMenuViewProps {
  saveState: GameSaveState;
  onTalkCharacter: (npc: MainCharacterProfile) => void;
  onReplayEvent: (npc: MainCharacterProfile, event: StoryEventMilestone) => void;
  onSelectLocation: (loc: LocationId) => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onRecoverFromIDB: () => void;
  onResetGame: () => void;
  onOpenCustomizer: () => void;
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export const RelationshipsAndMenuView: React.FC<RelationshipsAndMenuViewProps> = ({
  saveState,
  onTalkCharacter,
  onReplayEvent,
  onSelectLocation,
  onUpdateSettings,
  onRecoverFromIDB,
  onResetGame,
  onOpenCustomizer,
}) => {
  const { t } = useLanguage();
  const [subTab, setSubTab] = useState<'bonds' | 'map' | 'profile'>('bonds');
  const [selectedNpcId, setSelectedNpcId] = useState<string>(MAIN_CHARACTERS[0].id);
  const [confirmReset, setConfirmReset] = useState(false);

  const selectedNpc = MAIN_CHARACTERS.find((c) => c.id === selectedNpcId) || MAIN_CHARACTERS[0];
  const selectedRel = saveState.relationships[selectedNpc.id];

  const handleDownloadBackupJson = () => {
    const blob = new Blob([JSON.stringify(saveState, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `enmmoe-seoul-save-day${saveState.day}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full bg-[#F8FAFC] dark:bg-[#0F1219] text-[#111827] dark:text-white overflow-y-auto pb-8">
      <div className="px-4 pt-3 pb-2">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#E9EEF5] dark:bg-[#1A202D]">
          {[
            { id: 'bonds', label: 'Bonds' },
            { id: 'map', label: 'Districts' },
            { id: 'profile', label: 'Save' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`h-9 rounded-xl text-[13px] font-semibold cursor-pointer ${
                subTab === tab.id
                  ? 'bg-white dark:bg-[#273044] text-[#0A84FF] shadow-sm'
                  : 'text-[#64748B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 py-3 space-y-4">
        {subTab === 'bonds' && (
          <>
            <div className="grid grid-cols-3 gap-2">
              {MAIN_CHARACTERS.map((npc) => {
                const rel = saveState.relationships[npc.id];
                const active = npc.id === selectedNpcId;
                return (
                  <button
                    key={npc.id}
                    type="button"
                    onClick={() => setSelectedNpcId(npc.id)}
                    className={`p-2.5 rounded-2xl border flex flex-col items-center gap-1.5 cursor-pointer ${
                      active
                        ? 'border-[#0A84FF] bg-[#0A84FF]/10'
                        : 'border-black/8 dark:border-white/10 bg-white dark:bg-[#171C27]'
                    }`}
                  >
                    <div
                      className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold text-white"
                      style={{ backgroundColor: npc.signatureColor || '#0A84FF' }}
                    >
                      {getInitials(npc.name)}
                    </div>
                    <span className="text-[12px] font-bold truncate max-w-full">
                      {npc.name.split(' ')[0]}
                    </span>
                    <span className="text-[11px] text-[#0A84FF] font-semibold inline-flex items-center gap-0.5 tabular-nums">
                      <Heart className="w-3 h-3 fill-current" />
                      {rel?.affection ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#171C27] border border-black/8 dark:border-white/10 space-y-4">
              <div className="flex items-start gap-3.5">
                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center text-lg font-bold text-white shrink-0"
                  style={{ backgroundColor: selectedNpc.signatureColor || '#0A84FF' }}
                >
                  {getInitials(selectedNpc.name)}
                </div>
                <div className="flex-1 min-w-0 space-y-0.5">
                  <h3 className="text-[17px] font-bold truncate">
                    {selectedNpc.name} ({selectedNpc.age})
                  </h3>
                  <p className="text-[12px] font-semibold text-[#0A84FF]">{selectedNpc.role}</p>
                  <p className="text-[12px] text-[#64748B]">
                    {getRelationshipStatusLabel(selectedRel?.affection ?? 0)} · {selectedRel?.affection ?? 0} pts
                  </p>
                  <p className="text-[12px] text-[#475569] dark:text-[#9AA8BE] leading-snug pt-1">
                    {selectedNpc.personality}
                  </p>
                </div>
              </div>

              <div className="text-[13px] space-y-2 border-t border-black/8 dark:border-white/10 pt-3">
                <p>
                  <span className="font-semibold">{t('background_label', 'Background:')}</span> {selectedNpc.backstory}
                </p>
                <p>
                  <span className="font-semibold">{t('likes_label', 'Likes:')}</span> {selectedNpc.likes.join(' · ')}
                </p>
                <p className="flex items-center gap-1.5 text-[12px] text-[#64748B]">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Morning: {LOCATION_META[selectedNpc.schedule.morning].name} · Afternoon:{' '}
                    {LOCATION_META[selectedNpc.schedule.afternoon].name} · Evening:{' '}
                    {LOCATION_META[selectedNpc.schedule.evening].name}
                  </span>
                </p>
              </div>

              <div className="space-y-2 pt-1">
                <p className="text-[12px] font-bold text-[#64748B] inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Story Milestones
                </p>
                {selectedNpc.storyEvents.map((ev) => {
                  const unlocked =
                    (selectedRel?.affection ?? 0) >= ev.requiredAffection ||
                    selectedRel?.unlockedEventIds.includes(ev.id);
                  return (
                    <div
                      key={ev.id}
                      className="p-2.5 rounded-xl bg-[#F1F5F9] dark:bg-[#1F2635] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold truncate">{ev.title}</p>
                        <p className="text-[11px] text-[#64748B] truncate">
                          {unlocked ? ev.teaser : `Unlocks at ${ev.requiredAffection} affection`}
                        </p>
                      </div>
                      {unlocked && (
                        <button
                          type="button"
                          onClick={() => onReplayEvent(selectedNpc, ev)}
                          className="shrink-0 h-8 px-3 rounded-lg bg-[#0A84FF] text-white text-[12px] font-semibold cursor-pointer"
                        >
                          View
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => onTalkCharacter(selectedNpc)}
                className="w-full min-h-[44px] rounded-xl bg-[#0A84FF] hover:bg-[#0070E0] text-white font-semibold text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Talk with {selectedNpc.name.split(' ')[0]}</span>
              </button>
            </div>
          </>
        )}

        {subTab === 'map' && (
          <div className="space-y-2.5">
            <h2 className="text-[17px] font-bold">{t('seongsu_district', 'Seongsu District')}</h2>
            <p className="text-[12px] text-[#64748B]">
              Day {saveState.day} · {formatTimeLabel(saveState.timeOfDay)}
            </p>
            {(Object.keys(LOCATION_META) as LocationId[]).map((locId) => {
              const info = LOCATION_META[locId];
              const here = MAIN_CHARACTERS.filter((c) => c.schedule[saveState.timeOfDay] === locId);
              return (
                <button
                  key={locId}
                  type="button"
                  onClick={() => onSelectLocation(locId)}
                  className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 cursor-pointer ${
                    saveState.currentLocation === locId
                      ? 'border-[#0A84FF] bg-[#0A84FF]/8'
                      : 'border-black/8 dark:border-white/10 bg-white dark:bg-[#171C27]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-[#0A84FF] shrink-0" />
                      <span className="text-[14px] font-bold">{info.name}</span>
                      <span className="text-[12px] text-[#64748B]">{info.koreanName}</span>
                    </div>
                    <p className="text-[12px] text-[#64748B] mt-0.5">{info.subtitle}</p>
                    {here.length > 0 && (
                      <p className="text-[11px] font-semibold text-[#0A84FF] mt-1">
                        Here now: {here.map((h) => h.name.split(' ')[0]).join(', ')}
                      </p>
                    )}
                  </div>
                  <span className="text-[12px] font-semibold text-[#0A84FF] shrink-0">{t('open_label', 'Open')}</span>
                </button>
              );
            })}
          </div>
        )}

        {subTab === 'profile' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#171C27] border border-black/8 dark:border-white/10 flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-[#0A84FF] text-white flex items-center justify-center font-bold text-base shrink-0">
                {getInitials(saveState.player.name)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[16px] font-bold truncate">{saveState.player.name}</p>
                <p className="text-[13px] font-semibold text-[#0A84FF] tabular-nums">
                  ₩{saveState.money.toLocaleString()}
                </p>
                <p className="text-[12px] text-[#64748B]">
                  Day {saveState.day} ({formatTimeLabel(saveState.timeOfDay)}) ·{' '}
                  {saveState.ownedOutfitIds.length} Outfits · {saveState.studioGallery.length} Photos
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenCustomizer}
                className="h-9 px-3 rounded-xl bg-[#E9EEF5] dark:bg-[#232B3B] text-[12px] font-semibold cursor-pointer"
              >
                3D World
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#171C27] border border-black/8 dark:border-white/10 space-y-2">
              <h3 className="text-[14px] font-bold">{t('gift_inventory', 'Gift Inventory')}</h3>
              {Object.entries(saveState.inventoryGifts).filter(([, qty]) => qty > 0).length === 0 ? (
                <p className="text-[12px] text-[#64748B]">{t('no_gifts_in_bag', 'No gifts in bag yet.')}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(saveState.inventoryGifts)
                    .filter(([, qty]) => qty > 0)
                    .map(([giftId, qty]) => {
                      const g = GIFT_CATALOG.find((x) => x.id === giftId);
                      if (!g) return null;
                      return (
                        <span
                          key={giftId}
                          className="px-3 py-1 rounded-xl bg-[#F1F5F9] dark:bg-[#222938] text-[12px] font-medium"
                        >
                          {g.name} ×{qty}
                        </span>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#171C27] border border-black/8 dark:border-white/10 space-y-3">
              <h3 className="text-[14px] font-bold inline-flex items-center gap-1.5">
                <Settings className="w-4 h-4 text-[#0A84FF]" />
                <span>{t('settings_save_recovery', 'Settings & Save Recovery')}</span>
              </h3>

              <div className="flex items-center justify-between">
                <span className="text-[13px]">{t('dialogue_typing_speed', 'Dialogue Typing Speed')}</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      textSpeed: saveState.settings.textSpeed === 'normal' ? 'fast' : 'normal',
                    })
                  }
                  className="h-8 px-3 rounded-lg bg-[#E9EEF5] dark:bg-[#232B3B] text-[12px] font-semibold capitalize cursor-pointer"
                >
                  {saveState.settings.textSpeed}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={onRecoverFromIDB}
                  className="min-h-[40px] px-3 rounded-xl bg-[#E9EEF5] dark:bg-[#232B3B] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#0A84FF]" />
                  <span>{t('recover_save', 'Recover Save')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadBackupJson}
                  className="min-h-[40px] px-3 rounded-xl bg-[#E9EEF5] dark:bg-[#232B3B] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#0A84FF]" />
                  <span>{t('backup_json', 'Backup JSON')}</span>
                </button>
              </div>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="w-full min-h-[38px] rounded-xl text-[12px] font-semibold text-red-500 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('reset_progress', 'Reset Progress')}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      onResetGame();
                    }}
                    className="flex-1 h-9 rounded-xl bg-red-500 text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="flex-1 h-9 rounded-xl bg-[#E9EEF5] dark:bg-[#232B3B] text-[12px] font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <p className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
                <Upload className="w-3 h-3" />
                Auto-saved locally & mirrored to IndexedDB ({new Date(saveState.lastSavedAt).toLocaleTimeString()})
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
