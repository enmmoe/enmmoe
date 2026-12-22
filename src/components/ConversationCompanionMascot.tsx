import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CompanionPetAccessoryId,
  CompanionPetMood,
  CompanionPetSpecies,
  CompanionPetStage,
  CompanionThoughtTopic,
} from '../types';
import { triggerHaptic } from '../utils/telegram';

export type CompanionCatReaction =
  | 'idle'
  | 'happy'
  | 'playful'
  | 'pet'
  | 'tilt'
  | 'stretch'
  | 'paw_wave'
  | 'sleepy';

interface ConversationCompanionMascotProps {
  reaction?: CompanionCatReaction;
  reactionKey?: number;
  size?: number;
  compact?: boolean;
  tapBurst?: boolean;
  className?: string;
  // Kept optional for backward compatibility with existing callers; not rendered visually.
  species?: CompanionPetSpecies;
  stage?: CompanionPetStage;
  mood?: CompanionPetMood;
  accessory?: CompanionPetAccessoryId;
  thoughtTopic?: CompanionThoughtTopic;
  showThoughtBubble?: boolean;
}

/**
 * New Shared Conversation Pet — pure animated black cat companion inspired by
 * enmmoe's iconic ChatCatMascot silhouette and personality.
 * Completely independent from the Friendship Streak Cat state and visuals.
 * No blue streak graphic, no thought bubbles, no XP/level overlays.
 */
export const ConversationCompanionMascot: React.FC<
  ConversationCompanionMascotProps
> = ({
  reaction = 'idle',
  reactionKey = 0,
  size = 80,
  compact = false,
  tapBurst = false,
  className = '',
}) => {
  const activeReaction: CompanionCatReaction = tapBurst ? 'happy' : reaction;

  const isHappy = activeReaction === 'happy';
  const isPlayful = activeReaction === 'playful';
  const isPet = activeReaction === 'pet';
  const isTilt = activeReaction === 'tilt';
  const isStretch = activeReaction === 'stretch';
  const isPawWave = activeReaction === 'paw_wave';
  const isSleepy = activeReaction === 'sleepy';
  const isExcitedTail = isHappy || isPlayful || isPet || isPawWave;

  const bodyAnimClass = compact
    ? ''
    : isPlayful
    ? 'enmmoe-pet-playful-dance'
    : isHappy
    ? 'enmmoe-pet-happy-hop'
    : isPet
    ? 'enmmoe-pet-purr-nuzzle'
    : isTilt
    ? 'enmmoe-pet-head-tilt'
    : isStretch
    ? 'enmmoe-pet-stretch'
    : isSleepy
    ? 'enmmoe-pet-sleepy'
    : 'enmmoe-pet-breathe';

  const tailAnimClass = compact
    ? ''
    : isExcitedTail
    ? 'enmmoe-pet-tail-wag'
    : 'enmmoe-pet-tail-sway';

  const showFloatingHeart = !compact && (isHappy || isPet);
  const showPlayfulSparks = !compact && isPlayful;
  const showBlush = !compact && (isPet || isHappy || isPlayful);

  return (
    <svg
      key={reactionKey > 0 ? `cat-r-${activeReaction}-${reactionKey}` : undefined}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={`shrink-0 select-none overflow-visible ${bodyAnimClass} ${className}`}
      aria-hidden="true"
    >
      {/* Subtle transient affection heart only during happy / petting reactions */}
      {showFloatingHeart && (
        <g className="enmmoe-pet-accent-rise">
          <path
            d="M49.5 14.5C49.5 13 50.7 11.8 52.1 11.8C53 11.8 53.7 12.2 54.1 12.9C54.5 12.2 55.2 11.8 56.1 11.8C57.5 11.8 58.7 13 58.7 14.5C58.7 17.2 54.1 20 54.1 20C54.1 20 49.5 17.2 49.5 14.5Z"
            className="fill-[#121216]/85 dark:fill-white/90"
          />
        </g>
      )}

      {/* Subtle transient sparkle accents only during rapid playful taps */}
      {showPlayfulSparks && (
        <g className="enmmoe-pet-accent-pop">
          <path
            d="M11 16L12.1 19L15 20.1L12.1 21.2L11 24.2L9.9 21.2L7 20.1L9.9 19Z"
            className="fill-[#121216]/80 dark:fill-white/85"
          />
          <circle
            cx="53.5"
            cy="15.5"
            r="1.9"
            className="fill-[#121216]/70 dark:fill-white/80"
          />
          <circle
            cx="56.5"
            cy="22"
            r="1.3"
            className="fill-[#121216]/55 dark:fill-white/65"
          />
        </g>
      )}

      {/* Expressive curled tail with subtle dark-mode rim visibility */}
      <g className={tailAnimClass}>
        <path
          d="M45.8 49.5C53.6 49 57.4 42.2 54.8 36C53.1 32 49.5 33 50 36.2C50.4 39.2 48.2 43.3 44.6 44.2"
          strokeWidth="6.2"
          strokeLinecap="round"
          className="stroke-transparent dark:stroke-white/22"
        />
        <path
          d="M45.8 49.5C53.6 49 57.4 42.2 54.8 36C53.1 32 49.5 33 50 36.2C50.4 39.2 48.2 43.3 44.6 44.2"
          strokeWidth="4.9"
          strokeLinecap="round"
          className="stroke-[#141418] dark:stroke-[#232329]"
        />
      </g>

      {/* Main black cat silhouette with crisp dark-mode rim contrast */}
      <g className="stroke-transparent dark:stroke-white/28" strokeWidth="1.1">
        {/* Left pointed ear (independent twitch) */}
        <path
          d="M16.5 29.8L13.1 12C12.9 10.8 14.2 10 15.3 10.7L25.6 18.6Z"
          className={`${compact ? '' : 'enmmoe-pet-ear-l'} fill-[#121216] dark:fill-[#1D1D22]`}
        />
        {/* Right pointed ear (independent twitch) */}
        <path
          d="M47.5 29.8L50.9 12C51.1 10.8 49.8 10 48.7 10.7L38.4 18.6Z"
          className={`${compact ? '' : 'enmmoe-pet-ear-r'} fill-[#121216] dark:fill-[#1D1D22]`}
        />

        {/* Rounded cozy cat body + head dome matching ChatCatMascot */}
        <path
          d="M15 48.8V35.8C15 24.6 22.3 17.4 32 17.4C41.7 17.4 49 24.6 49 35.8V48.8C49 50.2 47.9 51.2 46.6 51.2H17.4C16.1 51.2 15 50.2 15 48.8Z"
          className="fill-[#121216] dark:fill-[#1D1D22]"
        />

        {/* Signature 3-strand crown tufts */}
        {!compact && (
          <g
            className="stroke-[#121216] dark:stroke-[#E5E5EA]/75"
            strokeWidth="1.35"
            strokeLinecap="round"
          >
            <path d="M29.2 17.5L28 13.4" />
            <path d="M32.2 17.3L32.6 12.5" />
            <path d="M35.2 17.7L36.9 14" />
          </g>
        )}

        {/* Inner ear subtle highlights */}
        <path
          d="M17.8 23.4L15.9 14.6L22.2 19.6Z"
          className="fill-white/16 stroke-none"
        />
        <path
          d="M46.2 23.4L48.1 14.6L41.8 19.6Z"
          className="fill-white/16 stroke-none"
        />

        {/* Little left resting paw */}
        <ellipse
          cx="19.5"
          cy="50.4"
          rx="5.2"
          ry="4.1"
          className="fill-[#121216] dark:fill-[#1D1D22]"
        />

        {/* Right paw (waves hello during spontaneous paw_wave or playful dance!) */}
        <g className={!compact && (isPawWave || isPlayful) ? 'enmmoe-pet-paw-wave' : ''}>
          <ellipse
            cx="44.5"
            cy="50.4"
            rx="5.2"
            ry="4.1"
            className="fill-[#121216] dark:fill-[#1D1D22]"
          />
          {!compact && (isPawWave || isPlayful) && (
            <g className="fill-white/24 stroke-none">
              <circle cx="43" cy="49.8" r="0.85" />
              <circle cx="44.5" cy="49.1" r="0.85" />
              <circle cx="46" cy="49.8" r="0.85" />
            </g>
          )}
        </g>
      </g>

      {/* Crisp side whiskers extending smoothly like reference cat */}
      <g
        className="stroke-[#121216] dark:stroke-white/75"
        strokeWidth={compact ? '1.7' : '1.45'}
        strokeLinecap="round"
      >
        <path d="M15.8 33.8L7.2 31.2" />
        <path d="M15.3 37.3L6.2 37.3" />
        <path d="M15.8 40.8L7.8 43.4" />

        <path d="M48.2 33.8L56.8 31.2" />
        <path d="M48.7 37.3L57.8 37.3" />
        <path d="M48.2 40.8L56.2 43.4" />
      </g>

      {/* Soft subtle cheek blush when happy, playful, or petted */}
      {showBlush && (
        <g opacity={isPet ? 0.52 : 0.34}>
          <ellipse cx="20.4" cy="39.2" rx="2.6" ry="1.45" fill="#F2B8B5" />
          <ellipse cx="43.6" cy="39.2" rx="2.6" ry="1.45" fill="#F2B8B5" />
        </g>
      )}

      {/* Expressive Eyes */}
      {isHappy || isStretch ? (
        /* Joyful arched smiling eyes */
        <g stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" fill="none">
          <path d="M21 34.8C22.2 31.9 25.8 31.9 27 34.8" />
          <path d="M37 34.8C38.2 31.9 41.8 31.9 43 34.8" />
        </g>
      ) : isPet ? (
        /* Blissful affectionate closed eyes */
        <g stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" fill="none">
          <path d="M20.8 34.3C22.2 36.6 25.8 36.6 27.2 34.3" />
          <path d="M36.8 34.3C38.2 36.6 41.8 36.6 43.2 34.3" />
        </g>
      ) : isPawWave ? (
        /* Cute friendly wink while waving */
        <g>
          <path
            d="M19.5 32.3C19.5 36.5 22.8 38.4 26.4 37.6C28.1 37.2 28.6 35.1 27.5 33.5C25.9 31.3 22 31.1 19.5 32.3Z"
            fill="#FFFFFF"
          />
          <circle cx="24.3" cy="34.7" r="2.25" fill="#121216" />
          <circle cx="25.2" cy="33.7" r="0.8" fill="#FFFFFF" />
          <path
            d="M37 34.8C38.2 32.1 41.8 32.1 43 34.8"
            stroke="#FFFFFF"
            strokeWidth="2.3"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      ) : isSleepy ? (
        /* Cozy half-closed dozing eyes */
        <g>
          <path
            d="M19.8 33.8C20.4 36.9 26.6 37.1 27.6 34.2L20.5 33.2Z"
            fill="#FFFFFF"
          />
          <circle cx="24" cy="34.9" r="1.4" fill="#121216" />
          <path
            d="M44.2 33.8C43.6 36.9 37.4 37.1 36.4 34.2L43.5 33.2Z"
            fill="#FFFFFF"
          />
          <circle cx="40" cy="34.9" r="1.4" fill="#121216" />
        </g>
      ) : isPlayful ? (
        /* Sparkling wide excited eyes on rapid playful taps */
        <g>
          <path
            d="M19.2 32C19.2 36.7 22.8 38.8 26.7 37.9C28.5 37.4 29 35.1 27.8 33.4C26 30.9 21.9 30.6 19.2 32Z"
            fill="#FFFFFF"
          />
          <circle cx="24" cy="34.5" r="2.6" fill="#121216" />
          <circle cx="25" cy="33.3" r="1" fill="#FFFFFF" />
          <circle cx="22.8" cy="35.6" r="0.55" fill="#FFFFFF" />

          <path
            d="M44.8 32C44.8 36.7 41.2 38.8 37.3 37.9C35.5 37.4 35 35.1 36.2 33.4C38 30.9 42.1 30.6 44.8 32Z"
            fill="#FFFFFF"
          />
          <circle cx="40" cy="34.5" r="2.6" fill="#121216" />
          <circle cx="41" cy="33.3" r="1" fill="#FFFFFF" />
          <circle cx="38.8" cy="35.6" r="0.55" fill="#FFFFFF" />
        </g>
      ) : (
        /* Iconic blinking eyes from ChatCatMascot */
        <g className={compact ? '' : 'enmmoe-pet-blink'}>
          <path
            d="M19.5 32.3C19.5 36.5 22.8 38.4 26.4 37.6C28.1 37.2 28.6 35.1 27.5 33.5C25.9 31.3 22 31.1 19.5 32.3Z"
            fill="#FFFFFF"
          />
          <circle cx="24.2" cy="34.7" r="2.25" fill="#121216" />
          <circle cx="25.1" cy="33.8" r="0.75" fill="#FFFFFF" />

          <path
            d="M44.5 32.3C44.5 36.5 41.2 38.4 37.6 37.6C35.9 37.2 35.4 35.1 36.5 33.5C38.1 31.3 42 31.1 44.5 32.3Z"
            fill="#FFFFFF"
          />
          <circle cx="39.8" cy="34.7" r="2.25" fill="#121216" />
          <circle cx="40.7" cy="33.8" r="0.75" fill="#FFFFFF" />
        </g>
      )}

      {/* Tiny delicate nose & expressive :3 smile */}
      {!compact && (
        <>
          <ellipse
            cx="32"
            cy="39.4"
            rx="1.4"
            ry="1"
            fill="#F2F2F7"
            opacity="0.9"
          />
          {isPlayful ? (
            <path
              d="M28.8 41.6C29.8 44.4 34.2 44.4 35.2 41.6"
              fill="#FFFFFF"
              fillOpacity="0.9"
            />
          ) : (
            <path
              d="M29.2 41.8C30.2 43.1 31.3 43.1 32 41.8C32.7 43.1 33.8 43.1 34.8 41.8"
              stroke="#F2F2F7"
              strokeOpacity="0.8"
              strokeWidth="1.25"
              strokeLinecap="round"
              fill="none"
            />
          )}
        </>
      )}
    </svg>
  );
};

interface InteractiveCompanionCatProps {
  size?: number;
  ariaLabel: string;
  testId?: string;
  externalReactionNonce?: number;
  externalReactionType?: CompanionCatReaction;
  onSyncAction?: (action: 'pat' | 'play') => void;
  className?: string;
}

const SPONTANEOUS_REACTIONS: CompanionCatReaction[] = [
  'tilt',
  'paw_wave',
  'stretch',
  'sleepy',
];

/**
 * Self-contained TikTok-style interactive cat companion controller:
 * - Single tap -> happy hop & smiling eyes
 * - Repeated rapid taps -> playful dance & sparkling eyes
 * - Press-and-hold or gentle stroke/drag -> affectionate purr-nuzzle
 * - Spontaneous cute idle animations (head tilt, paw wave, stretch, cozy doze)
 * - Reacts live when the other conversation participant interacts over WebSocket
 */
export const InteractiveCompanionCat: React.FC<
  InteractiveCompanionCatProps
> = ({
  size = 76,
  ariaLabel,
  testId,
  externalReactionNonce = 0,
  externalReactionType = 'happy',
  onSyncAction,
  className = '',
}) => {
  const [reaction, setReaction] = useState<CompanionCatReaction>('idle');
  const [reactionKey, setReactionKey] = useState(0);

  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const petHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTimestampsRef = useRef<number[]>([]);
  const lastSyncAtRef = useRef<number>(0);
  const isPointerDownRef = useRef<boolean>(false);
  const didPetGestureRef = useRef<boolean>(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastExternalNonceRef = useRef<number>(externalReactionNonce);

  const clearResetTimer = useCallback(() => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, []);

  const clearPetHoldTimer = useCallback(() => {
    if (petHoldTimerRef.current) {
      clearTimeout(petHoldTimerRef.current);
      petHoldTimerRef.current = null;
    }
  }, []);

  const emitSyncedAction = useCallback(
    (action: 'pat' | 'play') => {
      if (!onSyncAction) return;
      const now = Date.now();
      // Gently throttle network calls during rapid playful tapping while keeping animations instant
      if (now - lastSyncAtRef.current < 1200) return;
      lastSyncAtRef.current = now;
      onSyncAction(action);
    },
    [onSyncAction]
  );

  const scheduleNextSpontaneous = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    const reduced =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.classList.contains('reduce-motion'));
    if (reduced) return;

    const delay = 6500 + Math.floor(Math.random() * 5200);
    idleTimerRef.current = setTimeout(() => {
      if (!isPointerDownRef.current) {
        const pick =
          SPONTANEOUS_REACTIONS[
            Math.floor(Math.random() * SPONTANEOUS_REACTIONS.length)
          ];
        setReaction(pick);
        setReactionKey((k) => k + 1);
        clearResetTimer();
        const duration = pick === 'sleepy' ? 2800 : pick === 'tilt' ? 2200 : 1850;
        resetTimerRef.current = setTimeout(() => {
          setReaction('idle');
          scheduleNextSpontaneous();
        }, duration);
      } else {
        scheduleNextSpontaneous();
      }
    }, delay);
  }, [clearResetTimer]);

  const playReaction = useCallback(
    (next: CompanionCatReaction, durationMs: number) => {
      clearResetTimer();
      setReaction(next);
      setReactionKey((k) => k + 1);
      resetTimerRef.current = setTimeout(() => {
        setReaction('idle');
        resetTimerRef.current = null;
        scheduleNextSpontaneous();
      }, durationMs);
    },
    [clearResetTimer, scheduleNextSpontaneous]
  );

  useEffect(() => {
    scheduleNextSpontaneous();
    return () => {
      clearResetTimer();
      clearPetHoldTimer();
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [clearResetTimer, clearPetHoldTimer, scheduleNextSpontaneous]);

  // React visibly when the partner interacts with the shared cat over WebSocket
  useEffect(() => {
    if (
      externalReactionNonce > 0 &&
      externalReactionNonce !== lastExternalNonceRef.current
    ) {
      lastExternalNonceRef.current = externalReactionNonce;
      playReaction(
        externalReactionType,
        externalReactionType === 'playful' ? 1100 : 950
      );
    }
  }, [externalReactionNonce, externalReactionType, playReaction]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    isPointerDownRef.current = true;
    didPetGestureRef.current = false;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };

    clearPetHoldTimer();
    petHoldTimerRef.current = setTimeout(() => {
      if (!isPointerDownRef.current) return;
      didPetGestureRef.current = true;
      triggerHaptic('light');
      playReaction('pet', 1900);
      emitSyncedAction('pat');
    }, 320);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isPointerDownRef.current || !pointerStartRef.current) return;
    const dx = Math.abs(e.clientX - pointerStartRef.current.x);
    const dy = Math.abs(e.clientY - pointerStartRef.current.y);
    // Gentle rubbing/stroking gesture across the cat triggers affectionate purr-nuzzle
    if (!didPetGestureRef.current && dx + dy > 10) {
      clearPetHoldTimer();
      didPetGestureRef.current = true;
      triggerHaptic('light');
      playReaction('pet', 2100);
      emitSyncedAction('pat');
    }
  };

  const handlePointerEnd = () => {
    isPointerDownRef.current = false;
    pointerStartRef.current = null;
    clearPetHoldTimer();
  };

  const handleClick = () => {
    if (didPetGestureRef.current) {
      didPetGestureRef.current = false;
      return;
    }
    const now = Date.now();
    tapTimestampsRef.current = tapTimestampsRef.current
      .filter((t) => now - t < 720)
      .concat(now);

    const isRapid = tapTimestampsRef.current.length >= 2;
    triggerHaptic(isRapid ? 'medium' : 'light');

    if (isRapid) {
      playReaction('playful', 1050);
      emitSyncedAction('play');
    } else {
      playReaction('happy', 900);
      emitSyncedAction('pat');
    }
  };

  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={ariaLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      onClick={handleClick}
      className={`touch-none select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/25 dark:focus-visible:ring-white/30 rounded-full p-1 inline-flex items-center justify-center transition-transform active:scale-95 ${className}`}
    >
      <ConversationCompanionMascot
        reaction={reaction}
        reactionKey={reactionKey}
        size={size}
      />
    </button>
  );
};

export interface CompanionMoveTarget {
  x: number;
  y: number;
  nonce: number;
}

interface FloatingRoamingCompanionCatProps {
  ariaLabel: string;
  testId?: string;
  externalReactionNonce?: number;
  externalReactionType?: CompanionCatReaction;
  moveTarget?: CompanionMoveTarget | null;
  onSyncAction?: (action: 'pat' | 'play') => void;
}

function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.classList.contains('reduce-motion')
  );
}

/**
 * TikTok-style floating companion cat that lives strictly inside the visible
 * conversation content area (below header, above composer).
 * - Naturally wanders along safe peripheral/lower open lanes.
 * - Moves smoothly toward tapped empty chat positions and reacts on arrival.
 * - Adapts bounds & scale via ResizeObserver when mobile keyboard opens/closes.
 * - Never overlaps header, message composer, or blocks reading/tapping messages.
 */
export const FloatingRoamingCompanionCat: React.FC<
  FloatingRoamingCompanionCatProps
> = ({
  ariaLabel,
  testId = 'corner-companion-tap-btn',
  externalReactionNonce = 0,
  externalReactionType = 'happy',
  moveTarget = null,
  onSyncAction,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [facing, setFacing] = useState<'right' | 'left'>('right');
  const [isWalking, setIsWalking] = useState(false);
  const [moveDurationMs, setMoveDurationMs] = useState(1800);
  const [arrivalPulse, setArrivalPulse] = useState<{
    nonce: number;
    type: CompanionCatReaction;
  }>({ nonce: 0, type: 'happy' });

  const posRef = useRef<{ x: number; y: number } | null>(null);
  const wanderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arriveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMoveNonceRef = useRef<number>(moveTarget?.nonce || 0);
  const pauseWanderUntilRef = useRef<number>(0);
  const hasInteractedPosRef = useRef(false);

  const stageW = stageSize.width;
  const stageH = stageSize.height;
  const isVeryCompact = stageH > 0 && stageH < 68;
  const isCompact = stageH > 0 && stageH < 280;

  // Responsive cat size so it stays cute and unobtrusive on small phones & open keyboards
  const catSize = isCompact
    ? Math.max(46, Math.min(54, stageH - 18))
    : stageW > 0
    ? Math.min(72, Math.max(60, Math.round(stageW * 0.17)))
    : 66;
  const boxSize = catSize + 8; // Matches InteractiveCompanionCat p-1 padding

  const getBounds = useCallback(
    (w: number, h: number, bSize: number) => {
      const padX = 8;
      const padTop = 10;
      const padBottom = 6;
      const minX = padX;
      const maxX = Math.max(padX, w - bSize - padX);
      const minY = padTop;
      const maxY = Math.max(padTop, h - bSize - padBottom);
      return { minX, maxX, minY, maxY };
    },
    []
  );

  const clampPoint = useCallback(
    (x: number, y: number, w: number, h: number, bSize: number) => {
      const { minX, maxX, minY, maxY } = getBounds(w, h, bSize);
      return {
        x: Math.round(Math.min(maxX, Math.max(minX, x))),
        y: Math.round(Math.min(maxY, Math.max(minY, y))),
      };
    },
    [getBounds]
  );

  const clearTimers = useCallback(() => {
    if (wanderTimerRef.current) {
      clearTimeout(wanderTimerRef.current);
      wanderTimerRef.current = null;
    }
    if (arriveTimerRef.current) {
      clearTimeout(arriveTimerRef.current);
      arriveTimerRef.current = null;
    }
  }, []);

  const pickWanderPoint = useCallback(
    (w: number, h: number, bSize: number, current: { x: number; y: number }) => {
      const { minX, maxX, minY, maxY } = getBounds(w, h, bSize);
      const spanX = Math.max(0, maxX - minX);
      const spanY = Math.max(0, maxY - minY);
      const roll = Math.random();

      let rawX = minX;
      let rawY = maxY;

      if (h < 280) {
        // When mobile keyboard is open, gently stroll along the safe bottom edge only
        const goLeft = current.x > minX + spanX * 0.5;
        rawX = goLeft
          ? minX + Math.random() * spanX * 0.25
          : maxX - Math.random() * spanX * 0.25;
        rawY = maxY - Math.random() * Math.min(10, spanY);
      } else if (roll < 0.35) {
        // Calm lower-left corner lane
        rawX = minX + Math.random() * spanX * 0.2;
        rawY = maxY - Math.random() * Math.min(26, spanY * 0.25);
      } else if (roll < 0.7) {
        // Calm lower-right corner lane
        rawX = maxX - Math.random() * spanX * 0.2;
        rawY = maxY - Math.random() * Math.min(26, spanY * 0.25);
      } else if (roll < 0.86) {
        // Gentle walk along lower open band
        rawX = minX + Math.random() * spanX;
        rawY = maxY - Math.random() * Math.min(22, spanY * 0.18);
      } else {
        // Playful edge peek on left or right side (keeps center messages clear)
        const hugLeft = Math.random() < 0.5;
        rawX = hugLeft ? minX + Math.random() * 10 : maxX - Math.random() * 10;
        rawY = minY + spanY * (0.45 + Math.random() * 0.42);
      }

      return clampPoint(rawX, rawY, w, h, bSize);
    },
    [clampPoint, getBounds]
  );

  const scheduleNextWander = useCallback(
    (delayMs?: number) => {
      if (wanderTimerRef.current) {
        clearTimeout(wanderTimerRef.current);
        wanderTimerRef.current = null;
      }
      if (isReducedMotionPreferred() || stageW <= 0 || stageH <= 0 || isVeryCompact) {
        return;
      }
      const delay = delayMs ?? 6000 + Math.floor(Math.random() * 4200);
      wanderTimerRef.current = setTimeout(() => {
        if (Date.now() < pauseWanderUntilRef.current) {
          scheduleNextWander(2600);
          return;
        }
        const current = posRef.current || clampPoint(8, stageH, stageW, stageH, boxSize);
        const next = pickWanderPoint(stageW, stageH, boxSize, current);
        const dist = Math.hypot(next.x - current.x, next.y - current.y);
        if (dist < 18) {
          scheduleNextWander(4500);
          return;
        }
        const duration = Math.min(2700, Math.max(1500, Math.round(dist * 7.5)));
        if (next.x < current.x - 4) setFacing('left');
        else if (next.x > current.x + 4) setFacing('right');

        setMoveDurationMs(duration);
        setIsWalking(true);
        posRef.current = next;
        setPos(next);

        if (arriveTimerRef.current) clearTimeout(arriveTimerRef.current);
        arriveTimerRef.current = setTimeout(() => {
          setIsWalking(false);
          arriveTimerRef.current = null;
          scheduleNextWander();
        }, duration);
      }, delay);
    },
    [boxSize, clampPoint, isVeryCompact, pickWanderPoint, stageH, stageW]
  );

  // Measure container dynamically (adapts to viewport size, safe area, and keyboard open/close)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      setStageSize((prev) =>
        Math.abs(prev.width - rect.width) < 1 && Math.abs(prev.height - rect.height) < 1
          ? prev
          : { width: rect.width, height: rect.height }
      );
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Initialize / clamp position whenever container bounds or cat size change
  useEffect(() => {
    if (stageW <= 0 || stageH <= 0) return;
    const { minX, maxY } = getBounds(stageW, stageH, boxSize);
    const desired =
      posRef.current && hasInteractedPosRef.current
        ? posRef.current
        : { x: minX + 4, y: maxY };
    const clamped = clampPoint(desired.x, desired.y, stageW, stageH, boxSize);
    if (!posRef.current) {
      posRef.current = clamped;
      setPos(clamped);
    } else if (posRef.current.x !== clamped.x || posRef.current.y !== clamped.y) {
      // Smoothly pull back inside visible safe area (e.g. keyboard just appeared)
      setMoveDurationMs(320);
      posRef.current = clamped;
      setPos(clamped);
    }
  }, [boxSize, clampPoint, getBounds, stageH, stageW]);

  // Start natural gentle wandering once stage is ready
  useEffect(() => {
    if (stageW <= 0 || stageH <= 0) return;
    scheduleNextWander(4200);
    return () => clearTimers();
  }, [clearTimers, scheduleNextWander, stageH, stageW]);

  // Move smoothly toward tapped open space inside the conversation stream
  useEffect(() => {
    if (
      !moveTarget ||
      moveTarget.nonce === 0 ||
      moveTarget.nonce === lastMoveNonceRef.current ||
      stageW <= 0 ||
      stageH <= 0
    ) {
      return;
    }
    lastMoveNonceRef.current = moveTarget.nonce;
    hasInteractedPosRef.current = true;
    pauseWanderUntilRef.current = Date.now() + 8500;

    const current = posRef.current || clampPoint(12, stageH, stageW, stageH, boxSize);
    const target = clampPoint(
      moveTarget.x - boxSize / 2,
      moveTarget.y - boxSize / 2,
      stageW,
      stageH,
      boxSize
    );
    const dist = Math.hypot(target.x - current.x, target.y - current.y);
    const reduced = isReducedMotionPreferred();
    const duration = reduced
      ? 0
      : dist < 12
      ? 0
      : Math.min(1100, Math.max(460, Math.round(dist * 3.1)));

    if (target.x < current.x - 4) setFacing('left');
    else if (target.x > current.x + 4) setFacing('right');

    clearTimers();
    setMoveDurationMs(duration);
    setIsWalking(duration > 0);
    posRef.current = target;
    setPos(target);

    if (duration === 0) {
      setArrivalPulse((prev) => ({ nonce: prev.nonce + 1, type: 'happy' }));
      scheduleNextWander(8500);
      return;
    }

    arriveTimerRef.current = setTimeout(() => {
      setIsWalking(false);
      arriveTimerRef.current = null;
      setArrivalPulse((prev) => ({ nonce: prev.nonce + 1, type: 'happy' }));
      scheduleNextWander(8500);
    }, duration);
  }, [boxSize, clampPoint, clearTimers, moveTarget, scheduleNextWander, stageH, stageW]);

  // Combine partner WebSocket reactions and arrival reactions cleanly
  const combinedReactionNonce = externalReactionNonce + arrivalPulse.nonce;
  const [mergedReaction, setMergedReaction] = useState<{
    nonce: number;
    type: CompanionCatReaction;
  }>({ nonce: 0, type: 'happy' });
  const prevExtRef = useRef(externalReactionNonce);
  const prevArrRef = useRef(arrivalPulse.nonce);

  useEffect(() => {
    if (externalReactionNonce !== prevExtRef.current) {
      prevExtRef.current = externalReactionNonce;
      setMergedReaction((prev) => ({
        nonce: prev.nonce + 1,
        type: externalReactionType,
      }));
    } else if (arrivalPulse.nonce !== prevArrRef.current) {
      prevArrRef.current = arrivalPulse.nonce;
      setMergedReaction((prev) => ({
        nonce: prev.nonce + 1,
        type: arrivalPulse.type,
      }));
    }
  }, [arrivalPulse.nonce, arrivalPulse.type, externalReactionNonce, externalReactionType]);

  // Handle direct tap/pet on the cat itself: pause wandering briefly and keep inside bounds
  const handleSyncedAction = useCallback(
    (action: 'pat' | 'play') => {
      hasInteractedPosRef.current = true;
      pauseWanderUntilRef.current = Date.now() + 7000;
      onSyncAction?.(action);
    },
    [onSyncAction]
  );

  if (isVeryCompact) return null;

  return (
    <div
      ref={stageRef}
      data-testid="chat-roaming-companion-stage"
      aria-hidden={false}
      className="absolute inset-0 pointer-events-none overflow-hidden z-10"
    >
      {pos && (
        <div
          data-testid="chat-corner-companion"
          className="absolute top-0 left-0 will-change-transform"
          style={{
            transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
            transition: `transform ${moveDurationMs}ms cubic-bezier(0.32, 0.72, 0, 1)`,
          }}
        >
          {/* Outer facing & stroll bob wrapper so internal SVG reactions never fight horizontal flip */}
          <div className={isWalking ? 'enmmoe-pet-stroll' : ''}>
            <div
              className="pointer-events-auto transition-transform duration-300 ease-out"
              style={{
                transform: facing === 'left' ? 'scaleX(-1)' : 'scaleX(1)',
              }}
            >
              <InteractiveCompanionCat
                size={catSize}
                testId={testId}
                ariaLabel={ariaLabel}
                externalReactionNonce={combinedReactionNonce > 0 ? mergedReaction.nonce : 0}
                externalReactionType={mergedReaction.type}
                onSyncAction={handleSyncedAction}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

