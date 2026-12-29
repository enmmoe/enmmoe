import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Snowflake,
  Sparkles,
} from 'lucide-react';
import {
  CanonicalPetStage,
  ChatPetAccessoryId,
  SocialConversation,
  StreakPetClothingId,
  StreakPetSpecies,
  User,
} from '../types';
import {
  PET_ACCESSORY_DEFS,
  PET_FEED_COOLDOWN_MS,
  PET_HATCH_STREAK_DAYS,
  PET_STAGE_THRESHOLDS,
  resolveConversationCompanion,
} from '../utils/streaks';
import { AppIcon, Avatar, BottomSheet, Toggle } from './ui';
import { useLanguage } from '../utils/i18n';
import { EnmmoeFlame } from './EnmmoeFlame';
import { StreakPetSpriteSvg } from './StreakPetCompanion';

interface ChatStreakDetailSheetProps {
  isOpen: boolean;
  onClose: () => void;
  conversation: SocialConversation | null;
  currentUser: User;
  showCompanionInChat?: boolean;
  onToggleShowCompanionInChat?: (enabled: boolean) => void;
  onToggleChatStreakNotifs?: (enabled: boolean) => void;
  onToggleShowStreakBadges?: (enabled: boolean) => void;
  onPetInteract?: (payload: {
    conversationId: string;
    action: 'pet' | 'feed' | 'equip' | 'rename' | 'species' | 'restore';
    accessoryId?: ChatPetAccessoryId;
    name?: string;
    species?: StreakPetSpecies;
  }) => Promise<void> | void;
}

interface StageOutfitPreviewItem {
  key: string;
  stage: CanonicalPetStage;
  clothing: StreakPetClothingId;
  unlocked: boolean;
  unlockHint?: string;
}

export const ChatStreakDetailSheet: React.FC<ChatStreakDetailSheetProps> = ({
  isOpen,
  onClose,
  conversation,
  currentUser,
  showCompanionInChat = true,
  onToggleShowCompanionInChat,
  onToggleChatStreakNotifs,
  onToggleShowStreakBadges,
  onPetInteract,
}) => {
  const { t } = useLanguage();
  const [tapBurst, setTapBurst] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isCardMenuOpen, setIsCardMenuOpen] = useState(false);
  const [showXpFloat, setShowXpFloat] = useState(false);
  const [cooldownSecLeft, setCooldownSecLeft] = useState(0);
  const [localFeedEndsAt, setLocalFeedEndsAt] = useState(0);
  const [previewIdx, setPreviewIdx] = useState(0);

  const tapBurstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const xpFloatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeStartXRef = useRef<number | null>(null);

  const pet = useMemo(
    () =>
      resolveConversationCompanion(conversation, currentUser.id, {
        visibleInChat: showCompanionInChat,
      }),
    [conversation, currentUser.id, showCompanionInChat]
  );

  const stageLabelMap: Record<CanonicalPetStage, string> = {
    egg: t('pet_stage_egg', 'Egg & Basket'),
    pup: t('pet_stage_pup', 'Maltese Pup'),
    bandana_pup: t('pet_stage_bandana_pup', 'Bandana Pup'),
    vip_pup: t('pet_stage_vip_pup', 'VIP Shades Pup'),
  };

  const clothingLabelMap: Record<StreakPetClothingId, string> = {
    none: t('pet_acc_none', 'Classic'),
    bandana: t('pet_acc_bandana', 'Bandana'),
    scarf: t('pet_acc_cozy_scarf', 'Cozy Scarf'),
    shades: t('pet_acc_shades', 'VIP Shades'),
    hoodie: t('pet_acc_hoodie', 'Hoodie'),
    crown: t('pet_acc_royal_crown', 'Crown'),
  };

  const moodLabelMap = {
    excited: t('pet_mood_excited', 'Excited'),
    happy: t('pet_mood_happy', 'Happy'),
    at_risk: t('pet_mood_at_risk', 'Needs a reply'),
    sleepy: t('pet_mood_sleepy', 'Sleepy'),
    cozy: t('pet_mood_cozy', 'Cozy'),
    frozen: t('pet_mood_frozen', 'Frozen'),
  };

  const previewItems: StageOutfitPreviewItem[] = useMemo(() => {
    const items: StageOutfitPreviewItem[] = [
      {
        key: 'stage-egg',
        stage: 'egg',
        clothing: 'none',
        unlocked: true,
      },
      {
        key: 'stage-pup',
        stage: 'pup',
        clothing: 'none',
        unlocked: pet.isHatched || pet.xp >= PET_STAGE_THRESHOLDS.pup,
        unlockHint: t('pet_unlock_hatch_xp', 'Hatch at 3d streak or {xp} XP', {
          xp: PET_STAGE_THRESHOLDS.pup,
        }),
      },
      {
        key: 'outfit-bandana',
        stage: pet.stage === 'egg' ? 'pup' : pet.stage,
        clothing: 'bandana',
        unlocked: pet.unlockedClothing.includes('bandana'),
        unlockHint: t('pet_unlock_xp_short', '{xp} XP', { xp: 100 }),
      },
      {
        key: 'outfit-scarf',
        stage: pet.stage === 'egg' ? 'pup' : pet.stage,
        clothing: 'scarf',
        unlocked: pet.unlockedClothing.includes('scarf'),
        unlockHint: t('pet_unlock_xp_short', '{xp} XP', { xp: 200 }),
      },
      {
        key: 'outfit-shades',
        stage: pet.stage === 'egg' || pet.stage === 'pup' ? 'bandana_pup' : pet.stage,
        clothing: 'shades',
        unlocked: pet.unlockedClothing.includes('shades'),
        unlockHint: t('pet_unlock_xp_short', '{xp} XP', { xp: 300 }),
      },
      {
        key: 'outfit-hoodie',
        stage: 'vip_pup',
        clothing: 'hoodie',
        unlocked: pet.unlockedClothing.includes('hoodie'),
        unlockHint: t('pet_unlock_xp_short', '{xp} XP', { xp: 450 }),
      },
      {
        key: 'outfit-crown',
        stage: 'vip_pup',
        clothing: 'crown',
        unlocked: pet.unlockedClothing.includes('crown'),
        unlockHint: t('pet_unlock_xp_short', '{xp} XP', { xp: 600 }),
      },
    ];
    return items;
  }, [pet.isHatched, pet.stage, pet.unlockedClothing, pet.xp, t]);

  useEffect(() => {
    setDraftName(pet.name);
    setIsEditingName(false);
    setIsCardMenuOpen(false);
    const activeIdx = previewItems.findIndex(
      (item) =>
        item.clothing === pet.equippedClothing &&
        (pet.equippedClothing !== 'none' || item.stage === pet.stage)
    );
    setPreviewIdx(activeIdx >= 0 ? activeIdx : pet.stage === 'egg' ? 0 : 1);
  }, [conversation?.id, isOpen, pet.name, pet.equippedClothing, pet.stage, previewItems]);

  useEffect(() => {
    if (pet.feedCooldownEndsAt > localFeedEndsAt) {
      setLocalFeedEndsAt(pet.feedCooldownEndsAt);
    }
  }, [pet.feedCooldownEndsAt, localFeedEndsAt]);

  useEffect(() => {
    const tick = () => {
      setCooldownSecLeft(Math.max(0, Math.ceil((localFeedEndsAt - Date.now()) / 1000)));
    };
    tick();
    if (localFeedEndsAt <= Date.now()) return;
    const iv = setInterval(tick, 500);
    return () => clearInterval(iv);
  }, [localFeedEndsAt]);

  useEffect(() => {
    return () => {
      if (tapBurstTimerRef.current) clearTimeout(tapBurstTimerRef.current);
      if (xpFloatTimerRef.current) clearTimeout(xpFloatTimerRef.current);
    };
  }, []);

  if (!conversation) return null;

  const partner = conversation.participants[0];
  const partnerName =
    conversation.type === 'group'
      ? conversation.title || t('groups', 'Groups')
      : partner?.name || 'Creator';

  const isActive = pet.status === 'active';
  const isAtRisk = pet.status === 'at_risk';
  const isExpired = pet.isFrozen;

  // Never contradict header/inbox 0d pill on expired state
  const bigCounter = isExpired ? 0 : pet.streakDays;

  const statusTitle = isActive
    ? t('streak_active_today', 'Streak active today')
    : isAtRisk
    ? pet.mySentToday && !pet.partnerSentToday && conversation.type !== 'group'
      ? t('waiting_on_partner_hours', 'Waiting on {name} · {hours}h left', {
          name: partnerName,
          hours: pet.hoursRemaining,
        })
      : t('reply_within_hours', 'Reply within {hours}h to keep it going', {
          hours: pet.hoursRemaining,
        })
    : isExpired
    ? t('streak_frozen_hint', 'Streak frozen — thaw to resume growth')
    : !pet.isHatched
    ? t('hatch_streak_rule', 'Message together 3 days in a row to hatch')
    : t('start_chat_streak', 'Start a Chat Streak');

  const cardSurfaceClass = isExpired
    ? 'bg-gradient-to-br from-[#E6EFF8] via-[#D8E7F5] to-[#C7DCF0] dark:from-[#132030] dark:via-[#19283B] dark:to-[#1E3147] border border-sky-400/35 dark:border-sky-300/20'
    : isAtRisk
    ? 'bg-gradient-to-br from-[#FFF4D6] via-[#FFE2A8] to-[#FFC966] dark:from-[#2B1F0A] dark:via-[#3A270B] dark:to-[#4A2F0D] border-2 border-[#FF9500]/65 shadow-[0_0_24px_rgba(255,149,0,0.22)]'
    : pet.stage === 'vip_pup'
    ? 'bg-gradient-to-br from-[#F3E8FF] via-[#FCE7F3] to-[#FFE4E6] dark:from-[#241638] dark:via-[#33172D] dark:to-[#3A1925] border border-fuchsia-300/40 dark:border-fuchsia-400/20'
    : pet.stage === 'pup' || pet.stage === 'bandana_pup'
    ? 'bg-gradient-to-br from-[#FFE8D6] via-[#FFD1B3] to-[#FFB38A] dark:from-[#2E190E] dark:via-[#3D2011] dark:to-[#4A2412] border border-orange-300/45 dark:border-orange-400/20'
    : 'bg-gradient-to-br from-[#FFF6D6] via-[#FFEAB0] to-[#FFD678] dark:from-[#2A200D] dark:via-[#382A10] dark:to-[#463312] border border-amber-300/45 dark:border-amber-400/20';

  const nextAppearanceHelperText = isExpired
    ? t('streak_frozen_xp_paused', 'XP paused while frozen — restore or message together to thaw')
    : pet.stage === 'egg' && !pet.isHatched
    ? t('xp_to_hatch_pup', '{xp} XP left (or {days}d streak) to hatch Maltese Pup', {
        xp: pet.xpToNextAppearance,
        days: Math.max(1, PET_HATCH_STREAK_DAYS - pet.streakDays),
      })
    : pet.nextAppearanceStage
    ? t('xp_to_next_appearance', '{xp} XP needed for {stage}', {
        xp: pet.xpToNextAppearance,
        stage: stageLabelMap[pet.nextAppearanceStage],
      })
    : t('xp_next_vip_milestone', 'VIP form unlocked · {xp} XP to next milestone', {
        xp: pet.xpToNextAppearance,
      });

  const activePreview = previewItems[previewIdx] || previewItems[0];

  const handleCyclePreview = (delta: -1 | 1) => {
    setPreviewIdx((prev) => (prev + delta + previewItems.length) % previewItems.length);
  };

  const handlePetTap = async () => {
    setTapBurst(true);
    if (tapBurstTimerRef.current) clearTimeout(tapBurstTimerRef.current);
    tapBurstTimerRef.current = setTimeout(() => {
      setTapBurst(false);
      tapBurstTimerRef.current = null;
    }, 1050);
    if (onPetInteract) {
      await onPetInteract({ conversationId: conversation.id, action: 'pet' });
    }
  };

  const handleFeed = async () => {
    if (!onPetInteract || isSaving || isExpired || cooldownSecLeft > 0) return;
    setIsSaving(true);
    setTapBurst(true);
    setLocalFeedEndsAt(Date.now() + PET_FEED_COOLDOWN_MS);
    setShowXpFloat(true);
    if (xpFloatTimerRef.current) clearTimeout(xpFloatTimerRef.current);
    xpFloatTimerRef.current = setTimeout(() => {
      setShowXpFloat(false);
      xpFloatTimerRef.current = null;
    }, 1250);
    try {
      await onPetInteract({ conversationId: conversation.id, action: 'feed' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestore = async () => {
    if (!onPetInteract || isSaving || !pet.canRestoreStreak) return;
    setIsSaving(true);
    try {
      await onPetInteract({ conversationId: conversation.id, action: 'restore' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveName = async () => {
    const clean = draftName.trim().slice(0, 24);
    if (!clean || !onPetInteract || isSaving) {
      setIsEditingName(false);
      return;
    }
    setIsSaving(true);
    try {
      await onPetInteract({
        conversationId: conversation.id,
        action: 'rename',
        name: clean,
      });
      setIsEditingName(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleEquip = async (accessoryId: StreakPetClothingId) => {
    if (!onPetInteract || isSaving) return;
    if (!pet.unlockedClothing.includes(accessoryId)) return;
    if (pet.equippedClothing === accessoryId) return;
    setIsSaving(true);
    try {
      await onPetInteract({
        conversationId: conversation.id,
        action: 'equip',
        accessoryId,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const notifsEnabled = currentUser.chatStreakNotifs !== false;
  const badgesVisible = currentUser.showStreakBadges !== false;

  const avatarPartners = conversation.participants.slice(0, 2);

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('shared_pet_and_streak', 'Streak Pet & Rewards')}
    >
      <div className="p-4 pb-6 space-y-5" data-testid="chat-streak-detail-sheet">
        {/* ==================== TIKTOK-STYLE STREAK PET CARD ==================== */}
        <div
          className={`relative rounded-[26px] p-4 shadow-sm transition-colors ${cardSurfaceClass}`}
          data-testid="tiktok-streak-pet-card"
        >
          {/* Card Top Row: Streak label + bold counter on start; overlapping partner avatars + ... menu on end */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 text-start">
              <span className="text-[11px] font-bold uppercase tracking-wider text-black/55 dark:text-white/65">
                {t('streak_label', 'Streak')}
              </span>
              <div className="mt-0.5 flex items-center gap-2 tabular-nums">
                <EnmmoeFlame
                  status={
                    isActive
                      ? 'active'
                      : isAtRisk
                      ? 'at_risk'
                      : isExpired
                      ? 'expired'
                      : 'inactive'
                  }
                  size="md"
                />
                <span
                  data-testid="sheet-streak-count"
                  className="text-[32px] font-extrabold leading-none text-black dark:text-white"
                >
                  {bigCounter}
                </span>
                <span className="text-[14px] font-semibold text-black/65 dark:text-white/70 self-end pb-0.5">
                  {bigCounter === 1
                    ? t('day_singular', 'day')
                    : t('days_plural', 'days')}
                </span>
              </div>
              {isExpired && pet.lastCount > 0 ? (
                <p
                  data-testid="expired-last-streak-sublabel"
                  className="mt-1 text-[12px] font-semibold text-[#3B6487] dark:text-[#93C5FD] tabular-nums"
                >
                  {t('last_streak_short', 'Last: {days}d', { days: pet.lastCount })} ·{' '}
                  {t('longest_streak', 'Best')}: {pet.longestStreak}d
                </p>
              ) : (
                <p className="mt-1 text-[12px] font-medium text-black/65 dark:text-white/70 tabular-nums">
                  {t('longest_streak', 'Longest streak')}: {pet.longestStreak}d
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center -space-x-2 rtl:space-x-reverse">
                <div className="rounded-full ring-2 ring-white/90 dark:ring-black/70">
                  <Avatar src={currentUser.avatar} name={currentUser.name} size="xs" />
                </div>
                {avatarPartners.map((p) => (
                  <div key={p.id} className="rounded-full ring-2 ring-white/90 dark:ring-black/70">
                    <Avatar src={p.avatar} name={p.name} size="xs" />
                  </div>
                ))}
              </div>
              <button
                type="button"
                data-testid="streak-card-menu-btn"
                aria-label={t('streak_preferences', 'Streak preferences')}
                aria-expanded={isCardMenuOpen}
                onClick={() => setIsCardMenuOpen((prev) => !prev)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-white/60 dark:bg-black/30 backdrop-blur-md flex items-center justify-center text-black dark:text-white hover:bg-white/80 dark:hover:bg-black/45 transition-colors cursor-pointer"
              >
                <AppIcon icon={MoreHorizontal} size={18} />
              </button>
            </div>
          </div>

          {/* Inline ... Quick Menu Drawer */}
          {isCardMenuOpen && (
            <div className="mt-2.5 p-3 rounded-2xl bg-white/90 dark:bg-[#1C1C1E]/95 backdrop-blur-xl border border-black/[0.08] dark:border-white/[0.12] space-y-2.5 text-start shadow-md">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#636366] dark:text-[#98989D]">
                  {t('companion_species_label', 'Companion look')}
                </span>
                <div className="flex items-center gap-1.5">
                  {(['maltese_pup', 'ember_fox'] as StreakPetSpecies[]).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      disabled={isSaving}
                      onClick={() =>
                        onPetInteract?.({
                          conversationId: conversation.id,
                          action: 'species',
                          species: sp,
                        })
                      }
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                        pet.species === sp
                          ? 'bg-black dark:bg-white text-white dark:text-black'
                          : 'bg-black/[0.06] dark:bg-white/[0.08] text-black dark:text-white'
                      }`}
                    >
                      {sp === 'maltese_pup'
                        ? t('species_maltese_pup', 'Maltese Pup')
                        : t('species_ember_fox', 'Ember Fox')}
                    </button>
                  ))}
                </div>
              </div>
              {onToggleShowCompanionInChat && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-black dark:text-white">
                    {t('show_companion_in_chat', 'Show companion in chat')}
                  </span>
                  <Toggle
                    checked={showCompanionInChat}
                    onChange={onToggleShowCompanionInChat}
                    ariaLabel={t('show_companion_in_chat', 'Show companion in chat')}
                  />
                </div>
              )}
            </div>
          )}

          {/* Center Stage: Left/Right Preview Arrows + Tap-to-Hop Maltese Puppy Sprite */}
          <div
            className="relative my-3 py-2 flex flex-col items-center justify-center"
            onTouchStart={(e) => {
              swipeStartXRef.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              const startX = swipeStartXRef.current;
              swipeStartXRef.current = null;
              if (startX === null) return;
              const endX = e.changedTouches[0]?.clientX ?? startX;
              const delta = endX - startX;
              if (Math.abs(delta) > 36) {
                handleCyclePreview(delta < 0 ? 1 : -1);
              }
            }}
          >
            {showXpFloat && (
              <span className="enmmoe-xp-float pointer-events-none absolute top-0 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#FF9500] to-[#FF3B30] text-white text-[12px] font-bold shadow-md tabular-nums z-20">
                +10 XP
              </span>
            )}

            <div className="w-full flex items-center justify-between gap-2">
              <button
                type="button"
                data-testid="pet-preview-prev-btn"
                aria-label={t('previous', 'Previous')}
                onClick={() => handleCyclePreview(-1)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-white/60 dark:bg-black/30 backdrop-blur-md flex items-center justify-center text-black dark:text-white hover:bg-white/85 dark:hover:bg-black/45 transition-colors cursor-pointer shrink-0"
              >
                <AppIcon icon={ChevronLeft} size={18} rtlFlip />
              </button>

              <button
                type="button"
                data-testid="pet-mascot-tap-btn"
                onClick={handlePetTap}
                aria-label={t('tap_to_pet', 'Tap to pet')}
                className="relative flex flex-col items-center justify-center rounded-3xl p-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] active:scale-[0.97] transition-transform cursor-pointer"
              >
                <StreakPetSpriteSvg
                  streakDays={bigCounter}
                  status={
                    isActive
                      ? 'active'
                      : isAtRisk
                      ? 'at_risk'
                      : isExpired
                      ? 'expired'
                      : 'inactive'
                  }
                  stage={activePreview.stage}
                  species={pet.species}
                  mood={pet.mood}
                  accessory={activePreview.clothing}
                  isFrozen={isExpired}
                  size={128}
                  isReacting={tapBurst}
                />
              </button>

              <button
                type="button"
                data-testid="pet-preview-next-btn"
                aria-label={t('next', 'Next')}
                onClick={() => handleCyclePreview(1)}
                className="min-w-[44px] min-h-[44px] rounded-full bg-white/60 dark:bg-black/30 backdrop-blur-md flex items-center justify-center text-black dark:text-white hover:bg-white/85 dark:hover:bg-black/45 transition-colors cursor-pointer shrink-0"
              >
                <AppIcon icon={ChevronRight} size={18} rtlFlip />
              </button>
            </div>

            {/* Preview Label / Quick Equip */}
            <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
              <span className="px-2.5 py-0.5 rounded-full bg-white/65 dark:bg-black/30 text-black dark:text-white font-semibold backdrop-blur-md">
                {stageLabelMap[activePreview.stage]} · {clothingLabelMap[activePreview.clothing]}
              </span>
              {!activePreview.unlocked && activePreview.unlockHint ? (
                <span className="px-2.5 py-0.5 rounded-full bg-black/[0.08] dark:bg-white/[0.12] text-[#636366] dark:text-[#D1D1D6] font-medium inline-flex items-center gap-1">
                  <AppIcon icon={Lock} size={11} />
                  <span>{activePreview.unlockHint}</span>
                </span>
              ) : activePreview.clothing !== pet.equippedClothing &&
                activePreview.stage !== 'egg' &&
                onPetInteract ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleEquip(activePreview.clothing)}
                  className="px-2.5 py-0.5 rounded-full bg-black dark:bg-white text-white dark:text-black font-semibold cursor-pointer"
                >
                  {t('equip_label', 'Equip')}
                </button>
              ) : null}
            </div>
          </div>

          {/* Frozen Recovery Guidance Banner */}
          {isExpired && (
            <div
              data-testid="frozen-streak-guidance"
              className="mb-3 p-3 rounded-2xl bg-white/75 dark:bg-black/40 backdrop-blur-md border border-sky-400/35 flex flex-col gap-2 text-start"
            >
              <div className="flex items-start gap-2">
                <span className="mt-0.5 text-[#3B6487] dark:text-[#93C5FD]">
                  <AppIcon icon={Snowflake} size={16} />
                </span>
                <p className="text-[12px] font-medium text-[#1C1C1E] dark:text-white leading-snug">
                  {pet.canRestoreStreak
                    ? t(
                        'streak_frozen_restore_desc',
                        'Your puppy is frozen in ice. Restore your {days}d streak now or both send a message today to thaw.',
                        { days: pet.lastCount }
                      )
                    : t(
                        'streak_frozen_message_desc',
                        'Your puppy is frozen in ice. Send messages with {name} today to thaw and restart your streak.',
                        { name: partnerName }
                      )}
                </p>
              </div>
              {pet.canRestoreStreak && onPetInteract && (
                <button
                  type="button"
                  data-testid="streak-restore-btn"
                  disabled={isSaving}
                  onClick={handleRestore}
                  className="w-full min-h-[44px] px-4 py-2 rounded-full bg-[#3B6487] dark:bg-[#38BDF8] text-white dark:text-black text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <AppIcon icon={RotateCcw} size={15} />
                  <span>
                    {t('restore_days_streak', 'Restore {days}d Streak', {
                      days: pet.lastCount,
                    })}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Card Footer: Editable Pet Name + Diagonal-Striped XP Bar */}
          <div className="pt-2 border-t border-black/[0.08] dark:border-white/[0.12] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              {isEditingName ? (
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <input
                    type="text"
                    value={draftName}
                    maxLength={24}
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveName();
                      if (e.key === 'Escape') setIsEditingName(false);
                    }}
                    aria-label={t('pet_name_label', 'Pet name')}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white dark:bg-[#1C1C1E] text-[15px] text-black dark:text-white outline-none border border-[#0A84FF]/50"
                  />
                  <button
                    type="button"
                    disabled={isSaving || !draftName.trim()}
                    onClick={handleSaveName}
                    className="min-h-[44px] px-4 py-2 rounded-full bg-black dark:bg-white text-white dark:text-black text-[13px] font-semibold cursor-pointer disabled:opacity-40"
                  >
                    {t('save_label', 'Save')}
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1 min-w-0">
                    <h3
                      data-testid="pet-name-heading"
                      className="text-[20px] font-bold text-black dark:text-white tracking-tight truncate"
                    >
                      {pet.name}
                    </h3>
                    {onPetInteract && (
                      <button
                        type="button"
                        data-testid="pet-rename-btn"
                        aria-label={t('pet_name_label', 'Pet name')}
                        onClick={() => {
                          setDraftName(pet.name);
                          setIsEditingName(true);
                        }}
                        className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-black/65 dark:text-white/75 hover:text-black dark:hover:text-white cursor-pointer"
                      >
                        <AppIcon icon={Pencil} size={15} />
                      </button>
                    )}
                  </div>
                  <span className="text-[12px] font-semibold text-black/70 dark:text-white/75 shrink-0">
                    {stageLabelMap[pet.stage]} · {moodLabelMap[pet.mood]}
                  </span>
                </>
              )}
            </div>

            {/* Diagonal-Striped XP Progress Bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[12px] tabular-nums">
                <span
                  className={`font-semibold ${
                    isExpired
                      ? 'text-[#3B6487] dark:text-[#93C5FD]'
                      : 'text-[#C93400] dark:text-[#FF9F0A]'
                  }`}
                >
                  {t('pet_level_short', 'Lv. {level}', { level: pet.level })}
                </span>
                <span
                  data-testid="pet-xp-readout"
                  className="font-bold text-black dark:text-white"
                >
                  {pet.xp}/{pet.nextThresholdXp} XP
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-black/[0.1] dark:bg-white/[0.14] overflow-hidden p-0.5">
                <div
                  data-testid="pet-xp-progress-bar"
                  className={`h-full rounded-full enmmoe-xp-striped transition-[width] duration-300 ${
                    isExpired
                      ? 'bg-[#6D8CA8]'
                      : 'bg-gradient-to-r from-[#FF9500] to-[#FF3B30]'
                  }`}
                  style={{ width: `${Math.max(6, pet.progressPercent)}%` }}
                />
              </div>
              <p className="text-[11px] font-medium text-black/70 dark:text-white/75 text-start">
                {nextAppearanceHelperText}
              </p>
            </div>

            {/* Card Care Actions Row: Feed +10 XP & Status Line */}
            <div className="pt-1 flex items-center justify-between gap-2">
              <p
                className={`text-[12px] font-semibold flex items-center gap-1 min-w-0 truncate ${
                  isActive
                    ? 'text-[#C93400] dark:text-[#FF9F0A]'
                    : isAtRisk
                    ? 'text-[#8F5200] dark:text-[#FFD60A]'
                    : isExpired
                    ? 'text-[#3B6487] dark:text-[#93C5FD]'
                    : 'text-[#636366] dark:text-[#D1D1D6]'
                }`}
              >
                {isAtRisk && <AppIcon icon={Clock} size={13} />}
                <span className="truncate">{statusTitle}</span>
              </p>
              {onPetInteract && !isExpired && (
                <button
                  type="button"
                  data-testid="sheet-feed-pet-btn"
                  disabled={isSaving || cooldownSecLeft > 0}
                  onClick={handleFeed}
                  className="min-h-[44px] px-3.5 py-2 rounded-full bg-gradient-to-r from-[#FF9500] to-[#FF3B30] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 shadow-sm active:scale-95 transition-transform cursor-pointer shrink-0 disabled:opacity-60 disabled:cursor-default"
                >
                  <AppIcon icon={Sparkles} size={14} />
                  <span>
                    {cooldownSecLeft > 0
                      ? `${cooldownSecLeft}s`
                      : `${t('comp_btn_feed', 'Feed')} +10 XP`}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Today's Mutual Reply Checklist */}
        {conversation.type !== 'group' ? (
          <div className="space-y-2">
            <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1">
              {t('todays_activity', "Today's activity")}
            </p>
            <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[15px] font-medium text-black dark:text-white">
                  {t('you_label', 'You')}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[14px] font-semibold ${
                    pet.mySentToday
                      ? 'text-[#C93400] dark:text-[#FF9F0A]'
                      : 'text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  {pet.mySentToday ? (
                    <>
                      <AppIcon icon={Check} size="sm" weight="emphasis" />
                      <span>{t('sent_today', 'Sent today')}</span>
                    </>
                  ) : (
                    <span>{t('waiting_label', 'Waiting')}</span>
                  )}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[15px] font-medium text-black dark:text-white truncate">
                  {partnerName}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[14px] font-semibold shrink-0 ${
                    pet.partnerSentToday
                      ? 'text-[#C93400] dark:text-[#FF9F0A]'
                      : 'text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  {pet.partnerSentToday ? (
                    <>
                      <AppIcon icon={Check} size="sm" weight="emphasis" />
                      <span>{t('replied_today', 'Replied today')}</span>
                    </>
                  ) : (
                    <span>{t('waiting_label', 'Waiting')}</span>
                  )}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-[14px] font-medium text-black dark:text-white">
              {t('group_streak_hint', '2+ members today extend streak')}
            </span>
            <span className="text-[14px] font-bold text-[#C93400] dark:text-[#FF9F0A] tabular-nums shrink-0">
              {pet.activeMembersToday}/2
            </span>
          </div>
        )}

        {/* Shared Wardrobe & Outfits */}
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1">
            {t('shared_accessories', 'Puppy wardrobe & rewards')}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {PET_ACCESSORY_DEFS.map((acc) => {
              const unlocked = pet.unlockedClothing.includes(acc.id);
              const equipped = pet.equippedClothing === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  data-testid={`pet-acc-${acc.id}`}
                  disabled={!unlocked || isSaving}
                  onClick={() => handleEquip(acc.id)}
                  className={`min-h-[84px] p-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 text-center transition-colors cursor-pointer disabled:cursor-default ${
                    equipped
                      ? 'bg-orange-500/12 dark:bg-orange-400/18 ring-1.5 ring-[#FF9500] text-[#C93400] dark:text-[#FF9F0A]'
                      : unlocked
                      ? 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-black dark:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                      : 'bg-[#F2F2F7]/65 dark:bg-[#2C2C2E]/55 text-[#636366] dark:text-[#98989D] opacity-75'
                  }`}
                >
                  <StreakPetSpriteSvg
                    status="active"
                    stage={pet.stage === 'egg' ? 'pup' : pet.stage}
                    species={pet.species}
                    mood="cozy"
                    accessory={acc.id}
                    size={36}
                    compact
                  />
                  <span className="text-[12px] font-medium leading-tight truncate max-w-full">
                    {clothingLabelMap[acc.id]}
                  </span>
                  {!unlocked && (
                    <span className="text-[10px] text-[#636366] dark:text-[#98989D] inline-flex items-center gap-0.5 tabular-nums">
                      <AppIcon icon={Lock} size={10} />
                      <span>
                        {t('pet_unlock_xp_short', '{xp} XP', {
                          xp: acc.unlockXp,
                        })}
                      </span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="text-[12px] text-[#636366] dark:text-[#98989D] px-1 leading-snug">
            {t(
              'pet_growth_rules',
              'Mutual messages, feeding (+10 XP), and daily streaks grow your shared Maltese puppy together.'
            )}
          </p>
        </div>

        {/* Streak Preferences */}
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1">
            {t('streak_preferences', 'Streak preferences')}
          </p>
          <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {onToggleChatStreakNotifs && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AppIcon icon={Bell} size="sm" className="text-[#C93400] dark:text-[#FF9F0A]" />
                  <span className="text-[15px] text-black dark:text-white truncate">
                    {t('chat_streak_alerts', 'Chat Streak Alerts')}
                  </span>
                </div>
                <Toggle
                  checked={notifsEnabled}
                  onChange={onToggleChatStreakNotifs}
                  ariaLabel={t('chat_streak_alerts', 'Chat Streak Alerts')}
                />
              </div>
            )}
            {onToggleShowStreakBadges && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <EnmmoeFlame status="active" size="sm" />
                  <span className="text-[15px] text-black dark:text-white truncate">
                    {t('show_streak_badges', 'Show Streak Badges')}
                  </span>
                </div>
                <Toggle
                  checked={badgesVisible}
                  onChange={onToggleShowStreakBadges}
                  ariaLabel={t('show_streak_badges', 'Show Streak Badges')}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
};
