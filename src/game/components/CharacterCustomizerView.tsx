import React, { useEffect, useRef, useState } from 'react';
import { Check, Pencil, Sparkles, X } from 'lucide-react';
import {
  getBottomsForVariant,
  getOutfitsForVariant,
  getShoesForVariant,
  getTopsForVariant,
  normalizeOutfit3DForVariant,
} from '../../character3d/clothingCatalog3D';
import { OfficialModelVariant } from '../../character3d/officialModels';
import { resolvePlayer3DModelId } from '../saveSystem';
import { Outfit3DSelection, PlayerCharacter, TimeOfDay } from '../types';
import {
  GameCharacter3DStage,
  GameCharacter3DStageHandle,
} from './GameCharacter3DStage';

type WardrobeCategory = 'outfits' | 'tops' | 'bottoms' | 'shoes';

const ACCESSORIES: Array<{ id: NonNullable<PlayerCharacter['accessory']>; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'beret', label: 'Beret' },
];

export interface CharacterCustomizerViewProps {
  player: PlayerCharacter;
  timeOfDay?: TimeOfDay;
  onSavePlayer: (updated: PlayerCharacter, silent?: boolean) => void;
  onBackToCity?: () => void;
}

export const CharacterCustomizerView: React.FC<CharacterCustomizerViewProps> = ({
  player,
  timeOfDay = 'afternoon',
  onSavePlayer,
  onBackToCity,
}) => {
  const activeVariant: OfficialModelVariant = resolvePlayer3DModelId(player);
  const currentOutfit3D = normalizeOutfit3DForVariant(player.outfit3D, activeVariant);

  const [category, setCategory] = useState<WardrobeCategory>('outfits');
  const [cameraPreset, setCameraPreset] = useState<'full' | 'portrait'>('full');
  const [showAccessories, setShowAccessories] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(player.name);

  const stage3DRef = useRef<GameCharacter3DStageHandle | null>(null);
  const lastOutfitByVariantRef = useRef<Partial<Record<OfficialModelVariant, Outfit3DSelection>>>({
    [activeVariant]: currentOutfit3D,
  });

  useEffect(() => {
    setNameInput(player.name);
  }, [player.name]);

  // Keep per-variant outfit memory updated
  lastOutfitByVariantRef.current[activeVariant] = currentOutfit3D;

  const isDarkTheme =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

  const commitUpdate = (patch: Partial<PlayerCharacter>, silent = true) => {
    onSavePlayer(
      {
        ...player,
        ...patch,
        updatedAt: Date.now(),
      },
      silent
    );
  };

  const handleSelectVariant = (nextVariant: OfficialModelVariant) => {
    if (nextVariant === activeVariant) return;
    const remembered = lastOutfitByVariantRef.current[nextVariant];
    const nextOutfit3D = normalizeOutfit3DForVariant(remembered, nextVariant);
    commitUpdate(
      {
        baseModel3D: nextVariant,
        presentation: nextVariant === 'man' ? 'masculine' : 'feminine',
        outfit3D: nextOutfit3D,
      },
      true
    );
  };

  const handleUpdateOutfit3D = (next: Outfit3DSelection) => {
    const normalized = normalizeOutfit3DForVariant(next, activeVariant);
    lastOutfitByVariantRef.current[activeVariant] = normalized;
    commitUpdate({ outfit3D: normalized }, true);
  };

  const handleSaveName = () => {
    const trimmed = nameInput.trim();
    if (trimmed && trimmed !== player.name) {
      commitUpdate({ name: trimmed }, false);
    } else {
      setNameInput(player.name);
    }
    setIsEditingName(false);
  };

  const outfitsList = getOutfitsForVariant(activeVariant);
  const topsList = getTopsForVariant(activeVariant);
  const bottomsList = getBottomsForVariant(activeVariant);
  const shoesList = getShoesForVariant(activeVariant);

  return (
    <div
      data-testid="character-customizer-root"
      className="h-full w-full flex flex-col md:flex-row bg-[#F2F2F7] dark:bg-black text-black dark:text-white overflow-hidden select-none"
    >
      {/* HERO 3D CHARACTER STAGE */}
      <div className="relative flex-1 min-h-[260px] flex flex-col bg-[#F2F2F7] dark:bg-[#0A0A0C]">
        {/* Top Overlay Controls Bar */}
        <div className="relative z-20 flex items-center justify-between gap-2 px-4 pt-3 pb-1">
          {/* Native iOS Woman / Man Segmented Switch */}
          <div
            role="tablist"
            aria-label="Character model"
            className="inline-flex p-0.5 rounded-full bg-black/[0.06] dark:bg-white/[0.12] backdrop-blur-md"
          >
            {(['woman', 'man'] as OfficialModelVariant[]).map((variantId) => {
              const selected = activeVariant === variantId;
              return (
                <button
                  key={variantId}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`select-3d-model-${variantId}`}
                  onClick={() => handleSelectVariant(variantId)}
                  className={`min-h-[34px] px-4 rounded-full text-[13px] font-semibold tracking-[-0.01em] transition-all cursor-pointer ${
                    selected
                      ? 'bg-white dark:bg-[#2C2C2E] text-black dark:text-white shadow-sm'
                      : 'text-[#6E6E73] dark:text-[#98989D]'
                  }`}
                >
                  {variantId === 'woman' ? 'Woman' : 'Man'}
                </button>
              );
            })}
          </div>

          {/* Right Controls: Camera Framing + Headwear Toggle + Name */}
          <div className="flex items-center gap-1.5">
            <div className="inline-flex p-0.5 rounded-full bg-black/[0.06] dark:bg-white/[0.12] backdrop-blur-md">
              {(['full', 'portrait'] as const).map((preset) => {
                const active = cameraPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCameraPreset(preset)}
                    className={`min-h-[34px] px-3 rounded-full text-[12px] font-semibold transition-all cursor-pointer ${
                      active
                        ? 'bg-[#0A84FF] text-white shadow-sm'
                        : 'text-[#6E6E73] dark:text-[#98989D]'
                    }`}
                  >
                    {preset === 'full' ? 'Full' : 'Face'}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowAccessories((prev) => !prev)}
              aria-label="Toggle accessories"
              className={`min-h-[36px] min-w-[36px] px-2.5 rounded-full text-[12px] font-semibold inline-flex items-center justify-center gap-1 backdrop-blur-md transition-colors cursor-pointer ${
                showAccessories || (player.accessory && player.accessory !== 'none')
                  ? 'bg-[#0A84FF] text-white'
                  : 'bg-black/[0.06] dark:bg-white/[0.12] text-black dark:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Optional Floating Accessory Strip */}
        {showAccessories && (
          <div className="relative z-20 mx-4 mt-1.5 p-1.5 rounded-2xl bg-white/90 dark:bg-[#1C1C1E]/90 backdrop-blur-md border border-black/8 dark:border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {ACCESSORIES.map((acc) => {
              const selected = (player.accessory || 'none') === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => commitUpdate({ accessory: acc.id }, true)}
                  className={`shrink-0 h-8 px-3 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#0A84FF] text-white'
                      : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-black dark:text-white'
                  }`}
                >
                  {acc.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Full-Bleed Live 3D Official GLB Viewport */}
        <div className="relative flex-1 min-h-0 w-full">
          <GameCharacter3DStage
            ref={stage3DRef}
            variant={activeVariant}
            mode="customizer"
            outfit3D={currentOutfit3D}
            cameraPreset={cameraPreset}
            timeOfDay={timeOfDay}
            accessory={player.accessory}
            isDarkTheme={isDarkTheme}
            allowOrbit
          />

          {/* Compact Floating Name Pill (Bottom-Left of Stage) */}
          <div className="absolute bottom-3 left-4 z-10">
            {isEditingName ? (
              <div className="flex items-center gap-1 bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-md rounded-full pl-3 pr-1.5 py-1 border border-[#0A84FF] shadow-sm">
                <input
                  type="text"
                  maxLength={24}
                  value={nameInput}
                  autoFocus
                  onChange={(e) => setNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveName();
                    if (e.key === 'Escape') {
                      setNameInput(player.name);
                      setIsEditingName(false);
                    }
                  }}
                  aria-label="Character Name"
                  className="w-28 bg-transparent text-[13px] font-semibold outline-none text-black dark:text-white"
                />
                <button
                  type="button"
                  onClick={handleSaveName}
                  aria-label="Confirm name"
                  className="w-7 h-7 rounded-full bg-[#0A84FF] text-white flex items-center justify-center cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNameInput(player.name);
                    setIsEditingName(false);
                  }}
                  aria-label="Cancel rename"
                  className="w-7 h-7 rounded-full text-[#8E8E93] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingName(true)}
                className="min-h-[34px] px-3 rounded-full bg-white/88 dark:bg-[#1C1C1E]/88 backdrop-blur-md border border-black/8 dark:border-white/12 shadow-sm inline-flex items-center gap-1.5 text-[13px] font-semibold cursor-pointer"
              >
                <span className="max-w-[140px] truncate">{player.name}</span>
                <Pencil className="w-3 h-3 text-[#8E8E93]" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* CLEAN APPLE-INSPIRED 3D WARDROBE TRAY */}
      <aside className="shrink-0 md:w-[360px] lg:w-[400px] bg-white dark:bg-[#1C1C1E] border-t md:border-t-0 md:border-l border-black/8 dark:border-white/10 rounded-t-[24px] md:rounded-none px-4 pt-3 pb-3 md:p-5 flex flex-col gap-3 md:h-full md:overflow-y-auto">
        {/* Category Switcher */}
        <div
          role="tablist"
          aria-label="Clothing categories"
          className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E]"
        >
          {(
            [
              { id: 'outfits', label: 'Outfits' },
              { id: 'tops', label: 'Tops' },
              { id: 'bottoms', label: 'Bottoms' },
              { id: 'shoes', label: 'Shoes' },
            ] as Array<{ id: WardrobeCategory; label: string }>
          ).map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`customizer-tab-${tab.id}`}
                onClick={() => setCategory(tab.id)}
                className={`h-9 rounded-[10px] text-[13px] font-semibold tracking-[-0.01em] transition-all cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#3A3A3C] text-black dark:text-white shadow-sm'
                    : 'text-[#8E8E93] dark:text-[#AEAEB2]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Item Picker */}
        <div className="flex md:grid md:grid-cols-2 gap-2.5 overflow-x-auto md:overflow-visible no-scrollbar pb-1 md:pb-0">
          {category === 'outfits' &&
            outfitsList.map((preset) => {
              const selected =
                currentOutfit3D.topId === preset.topId &&
                currentOutfit3D.bottomId === preset.bottomId &&
                currentOutfit3D.shoesId === preset.shoesId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`garment-card-${preset.id}`}
                  onClick={() =>
                    handleUpdateOutfit3D({
                      presetId: preset.id,
                      topId: preset.topId,
                      bottomId: preset.bottomId,
                      shoesId: preset.shoesId,
                    })
                  }
                  className={`shrink-0 w-[148px] md:w-auto min-h-[60px] p-3 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    selected
                      ? 'border-[#0A84FF] bg-[#0A84FF]/[0.08] dark:bg-[#0A84FF]/[0.18]'
                      : 'border-transparent bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C]'
                  }`}
                >
                  <span className="relative w-7 h-7 rounded-full shrink-0 overflow-hidden border border-black/15 dark:border-white/20">
                    <span
                      className="absolute inset-y-0 left-0 w-1/2"
                      style={{ backgroundColor: preset.swatchPrimary }}
                    />
                    <span
                      className="absolute inset-y-0 right-0 w-1/2"
                      style={{ backgroundColor: preset.swatchSecondary }}
                    />
                  </span>
                  <span className="text-[13px] font-semibold leading-tight line-clamp-2">
                    {preset.name}
                  </span>
                </button>
              );
            })}

          {category === 'tops' &&
            topsList.map((item) => {
              const selected = currentOutfit3D.topId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`garment-card-${item.id}`}
                  onClick={() =>
                    handleUpdateOutfit3D({
                      ...currentOutfit3D,
                      presetId: undefined,
                      topId: item.id,
                    })
                  }
                  className={`shrink-0 w-[132px] md:w-auto min-h-[60px] p-3 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    selected
                      ? 'border-[#0A84FF] bg-[#0A84FF]/[0.08] dark:bg-[#0A84FF]/[0.18]'
                      : 'border-transparent bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C]'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-full shrink-0 border border-black/15 dark:border-white/20"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-[13px] font-semibold leading-tight line-clamp-2">
                    {item.name}
                  </span>
                </button>
              );
            })}

          {category === 'bottoms' &&
            bottomsList.map((item) => {
              const selected = currentOutfit3D.bottomId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`garment-card-${item.id}`}
                  onClick={() =>
                    handleUpdateOutfit3D({
                      ...currentOutfit3D,
                      presetId: undefined,
                      bottomId: item.id,
                    })
                  }
                  className={`shrink-0 w-[132px] md:w-auto min-h-[60px] p-3 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    selected
                      ? 'border-[#0A84FF] bg-[#0A84FF]/[0.08] dark:bg-[#0A84FF]/[0.18]'
                      : 'border-transparent bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C]'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-full shrink-0 border border-black/15 dark:border-white/20"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-[13px] font-semibold leading-tight line-clamp-2">
                    {item.name}
                  </span>
                </button>
              );
            })}

          {category === 'shoes' &&
            shoesList.map((item) => {
              const selected = currentOutfit3D.shoesId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`garment-card-${item.id}`}
                  onClick={() =>
                    handleUpdateOutfit3D({
                      ...currentOutfit3D,
                      presetId: undefined,
                      shoesId: item.id,
                    })
                  }
                  className={`shrink-0 w-[132px] md:w-auto min-h-[60px] p-3 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    selected
                      ? 'border-[#0A84FF] bg-[#0A84FF]/[0.08] dark:bg-[#0A84FF]/[0.18]'
                      : 'border-transparent bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C]'
                  }`}
                >
                  <span className="relative w-6 h-6 rounded-full shrink-0 overflow-hidden border border-black/15 dark:border-white/20">
                    <span
                      className="absolute inset-x-0 top-0 h-[62%]"
                      style={{ backgroundColor: item.color }}
                    />
                    <span
                      className="absolute inset-x-0 bottom-0 h-[38%]"
                      style={{ backgroundColor: item.soleColor }}
                    />
                  </span>
                  <span className="text-[13px] font-semibold leading-tight line-clamp-2">
                    {item.name}
                  </span>
                </button>
              );
            })}
        </div>

        {/* Clean Single Action Button */}
        {onBackToCity && (
          <button
            type="button"
            onClick={onBackToCity}
            className="w-full h-11 rounded-2xl bg-[#0A84FF] text-white text-[15px] font-semibold tracking-[-0.01em] cursor-pointer active:opacity-90 transition-opacity md:mt-auto"
          >
            Done
          </button>
        )}
      </aside>
    </div>
  );
};
