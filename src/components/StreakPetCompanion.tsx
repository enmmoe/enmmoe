import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, ChevronRight, Hourglass, Sparkles, X } from 'lucide-react';
import { ChatPetAccessoryId, ChatPetMood, ChatPetStage } from '../types';
import { useLanguage } from '../utils/i18n';
import { triggerHaptic } from '../utils/telegram';
import { AppIcon } from './ui';
import { EnmmoeFlame, StreakFlameStatus } from './EnmmoeFlame';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.classList.contains('reduce-motion')
  );
}

export interface EmberFlameSpriteSvgProps {
  streakDays?: number;
  status?: StreakFlameStatus;
  mood?: ChatPetMood;
  stage?: ChatPetStage;
  accessory?: ChatPetAccessoryId;
  size?: number;
  compact?: boolean;
  isReacting?: boolean;
  showBaseBadge?: boolean;
  className?: string;
}

/**
 * Original Apple-emoji-inspired Ember Fox / Marshmallow Flame Sprite SVG.
 * Features a plump rounded silhouette, warm orange-cream gradient body, glowing
 * flame crown tuft, expressive glossy eyes with randomized natural 4-6s blinking,
 * occasional gentle -2deg..2deg head/ear tilt, slow 3.6s scaleY breathing, and an
 * optional `3d` flame badge pill tucked neatly at its base.
 */
export const EmberFlameSpriteSvg: React.FC<EmberFlameSpriteSvgProps> = ({
  streakDays = 0,
  status = 'active',
  mood = 'cozy',
  stage = 'kitten',
  accessory = 'none',
  size = 64,
  compact = false,
  isReacting = false,
  showBaseBadge = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const [isBlinking, setIsBlinking] = useState(false);
  const [headTiltDeg, setHeadTiltDeg] = useState(0);

  const reduced = prefersReducedMotion();
  const isAtRisk = status === 'at_risk' || mood === 'at_risk';
  const isInactive = status === 'inactive' || status === 'expired' || status === 'none';
  const isExcited = isReacting || mood === 'excited';
  const isSleepy = mood === 'sleepy';
  const isGuardian = stage === 'guardian' || stage === 'companion';

  // Natural randomized blink every 4-6 seconds (disabled under reduced motion)
  useEffect(() => {
    if (compact || reduced) {
      setIsBlinking(false);
      return;
    }
    let blinkTimeout: ReturnType<typeof setTimeout> | null = null;
    let reopenTimeout: ReturnType<typeof setTimeout> | null = null;

    const scheduleBlink = () => {
      const nextDelay = 4000 + Math.floor(Math.random() * 2000);
      blinkTimeout = setTimeout(() => {
        setIsBlinking(true);
        reopenTimeout = setTimeout(() => {
          setIsBlinking(false);
          scheduleBlink();
        }, 145);
      }, nextDelay);
    };

    scheduleBlink();
    return () => {
      if (blinkTimeout) clearTimeout(blinkTimeout);
      if (reopenTimeout) clearTimeout(reopenTimeout);
    };
  }, [compact, reduced]);

  // Occasional gentle analog head/ear tilt (-2deg to +2deg)
  useEffect(() => {
    if (compact || reduced) {
      setHeadTiltDeg(0);
      return;
    }
    let tiltTimer: ReturnType<typeof setTimeout> | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleTilt = () => {
      const waitMs = 5200 + Math.floor(Math.random() * 4200);
      tiltTimer = setTimeout(() => {
        const deg = Math.random() < 0.5 ? -2 : 2;
        setHeadTiltDeg(deg);
        settleTimer = setTimeout(() => {
          setHeadTiltDeg(0);
          scheduleTilt();
        }, 1600);
      }, waitMs);
    };

    scheduleTilt();
    return () => {
      if (tiltTimer) clearTimeout(tiltTimer);
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [compact, reduced]);

  const bodyGradId = `ember-body-${uid}`;
  const bellyGradId = `ember-belly-${uid}`;
  const tuftGradId = `ember-tuft-${uid}`;
  const cheekGradId = `ember-cheek-${uid}`;
  const earGradId = `ember-ear-${uid}`;

  const bodyAnimClass = compact || reduced
    ? ''
    : isReacting
    ? 'enmmoe-ember-hop'
    : 'enmmoe-ember-breathe';

  const pillBg =
    status === 'active'
      ? 'bg-orange-500/15 dark:bg-orange-400/20 text-[#FF6B00] dark:text-[#FF9F0A] border-orange-500/25 dark:border-orange-400/30'
      : status === 'at_risk'
      ? 'bg-amber-500/18 dark:bg-amber-400/20 text-[#B86E00] dark:text-[#FFD60A] border-amber-500/25 dark:border-amber-400/30'
      : 'bg-[#8E8E93]/15 dark:bg-white/[0.12] text-[#636366] dark:text-[#98989D] border-black/[0.08] dark:border-white/[0.12]';

  return (
    <div
      className={`relative inline-flex flex-col items-center justify-center select-none shrink-0 ${className}`}
      style={{ width: size, height: showBaseBadge && !compact ? size + 8 : size }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={`shrink-0 overflow-visible ${bodyAnimClass}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bodyGradId} x1="32" y1="12" x2="32" y2="56" gradientUnits="userSpaceOnUse">
            {isInactive ? (
              <>
                <stop offset="0%" stopColor="#FFF7EE" />
                <stop offset="52%" stopColor="#E9DDD2" />
                <stop offset="100%" stopColor="#C8B9AB" />
              </>
            ) : isAtRisk ? (
              <>
                <stop offset="0%" stopColor="#FFF9E6" />
                <stop offset="48%" stopColor="#FFE0A3" />
                <stop offset="100%" stopColor="#FFB84D" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#FFF6EB" />
                <stop offset="46%" stopColor="#FFD3A3" />
                <stop offset="100%" stopColor="#FF9752" />
              </>
            )}
          </linearGradient>

          <linearGradient id={bellyGradId} x1="32" y1="31" x2="32" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#FFEAD2" stopOpacity="0.88" />
          </linearGradient>

          <linearGradient id={tuftGradId} x1="32" y1="3" x2="32" y2="19" gradientUnits="userSpaceOnUse">
            {isInactive ? (
              <>
                <stop offset="0%" stopColor="#D1D1D6" />
                <stop offset="100%" stopColor="#8E8E93" />
              </>
            ) : isAtRisk ? (
              <>
                <stop offset="0%" stopColor="#FFD60A" />
                <stop offset="100%" stopColor="#FF9500" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#FF9500" />
                <stop offset="55%" stopColor="#FF5E3A" />
                <stop offset="100%" stopColor="#FF3B30" />
              </>
            )}
          </linearGradient>

          <linearGradient id={earGradId} x1="32" y1="12" x2="32" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF7A45" />
            <stop offset="100%" stopColor="#FF4D38" />
          </linearGradient>

          <radialGradient id={cheekGradId} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stopColor="#FF6B5B" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#FF6B5B" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Soft ambient aura for higher streak stages */}
        {!compact && isGuardian && !isInactive && (
          <circle
            cx="32"
            cy="37"
            r="23"
            className="fill-[#FF9500]/10 dark:fill-[#FF9F0A]/14"
          />
        )}

        {/* Interactive Spring Burst (only when tapped or streak extends) */}
        {!compact && isReacting && (
          <g className="enmmoe-ember-burst">
            <path
              d="M49.5 13C49.5 11.7 50.5 10.6 51.8 10.6C52.5 10.6 53.1 11 53.5 11.6C53.9 11 54.5 10.6 55.2 10.6C56.5 10.6 57.5 11.7 57.5 13C57.5 15.3 53.5 17.8 53.5 17.8C53.5 17.8 49.5 15.3 49.5 13Z"
              fill="#FF3B30"
            />
            <path
              d="M11 14L12.1 16.9L15 18L12.1 19.1L11 22L9.9 19.1L7 18L9.9 16.9Z"
              fill="#FF9500"
            />
            <circle cx="52.5" cy="24" r="1.5" fill="#FFB340" />
          </g>
        )}

        {/* Soft ground shadow */}
        {!compact && (
          <ellipse
            cx="32"
            cy="55.5"
            rx="16.5"
            ry="3.2"
            className="fill-black/[0.1] dark:fill-black/[0.35]"
          />
        )}

        {/* Plump tucked ember fox tail peeking on end side */}
        <path
          d="M46.5 48.2C54.5 47.4 58.2 40.6 54.8 34.8C52.8 31.4 48.8 33.4 49.4 36.8C49.8 39.2 47.8 42.4 44.6 43.2"
          stroke={isInactive ? '#C8B9AB' : '#FF8C47'}
          strokeWidth="6.2"
          strokeLinecap="round"
        />
        <circle
          cx="54.5"
          cy="34.8"
          r="2.9"
          fill={isInactive ? '#EFE6DC' : '#FFF4E4'}
        />

        {/* Head/Body Tilt Group (subtle -2deg to +2deg analog motion) */}
        <g
          style={{
            transform: `rotate(${headTiltDeg}deg)`,
            transformOrigin: '32px 50px',
            transition: reduced ? 'none' : 'transform 700ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Rounded cozy fox ears */}
          <path
            d="M17.5 29.2L14 14.5C13.6 12.8 15.4 11.6 16.9 12.6L26.2 19.2Z"
            fill={isInactive ? '#C8B9AB' : '#FF9E5E'}
          />
          <path
            d="M46.5 29.2L50 14.5C50.4 12.8 48.6 11.6 47.1 12.6L37.8 19.2Z"
            fill={isInactive ? '#C8B9AB' : '#FF9E5E'}
          />
          <path
            d="M18.6 25.5L16.3 16.2L23 20.8Z"
            fill={isInactive ? '#AEAEB2' : `url(#${earGradId})`}
            opacity={isInactive ? 0.55 : 0.88}
          />
          <path
            d="M45.4 25.5L47.7 16.2L41 20.8Z"
            fill={isInactive ? '#AEAEB2' : `url(#${earGradId})`}
            opacity={isInactive ? 0.55 : 0.88}
          />

          {/* Tiny glowing flame tuft on crown */}
          <path
            d="M32.6 5.2C32.1 4.6 31.1 5 31.2 5.8C31.6 9.2 29.4 11.4 27.6 13.4C26 15.2 25.2 17 25.8 18.8C27.4 19.7 30 20 32.1 20C35.2 20 38.2 18.6 38.4 15.8C38.6 13.4 37.1 11.4 35.8 10C35.3 9.5 34.4 9.8 34.5 10.5C34.6 11.5 34.1 12.3 33.4 12.7C33.8 10 34.2 6.8 32.6 5.2Z"
            fill={`url(#${tuftGradId})`}
          />
          <path
            d="M32 11.6C31.7 11.3 31.2 11.6 31.3 12C31.4 13.1 30.4 14 29.8 14.8C29.3 15.5 29.3 16.6 30.2 17.3C31.2 18 32.8 18 33.7 17.2C34.6 16.4 34.3 13.8 32 11.6Z"
            fill="#FFF7C8"
            opacity={isInactive ? 0.45 : 0.92}
          />

          {/* Smooth plump marshmallow-fox body silhouette */}
          <path
            d="M14.8 43.2C14.8 30.2 21.8 19.5 32 19.5C42.2 19.5 49.2 30.2 49.2 43.2C49.2 50.4 43.2 54.4 32 54.4C20.8 54.4 14.8 50.4 14.8 43.2Z"
            fill={`url(#${bodyGradId})`}
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="0.9"
          />

          {/* Warm cream chest/face oval */}
          <ellipse
            cx="32"
            cy="41.8"
            rx="13.5"
            ry="11.2"
            fill={`url(#${bellyGradId})`}
          />

          {/* Specular glossy marshmallow highlight on forehead */}
          <path
            d="M22.5 25.4C25.2 22.8 29 21.8 32.8 22.2"
            stroke="#FFFFFF"
            strokeOpacity="0.65"
            strokeWidth="2.1"
            strokeLinecap="round"
          />

          {/* Rosy cheeks */}
          {!isInactive && (
            <g>
              <ellipse cx="20.6" cy="39.2" rx="3.4" ry="2.2" fill={`url(#${cheekGradId})`} />
              <ellipse cx="43.4" cy="39.2" rx="3.4" ry="2.2" fill={`url(#${cheekGradId})`} />
            </g>
          )}

          {/* Expressive Apple-style eyes */}
          {isExcited ? (
            <g stroke="#2B1B12" strokeWidth="2.3" strokeLinecap="round" fill="none">
              <path d="M21.4 35.6C22.6 32.8 25.6 32.8 26.8 35.6" />
              <path d="M37.2 35.6C38.4 32.8 41.4 32.8 42.6 35.6" />
            </g>
          ) : isBlinking || isSleepy ? (
            <g stroke="#2B1B12" strokeWidth="2.1" strokeLinecap="round" fill="none">
              <path d="M21.4 35.2C22.7 36.8 25.5 36.8 26.8 35.2" />
              <path d="M37.2 35.2C38.5 36.8 41.3 36.8 42.6 35.2" />
            </g>
          ) : (
            <g>
              {/* Left eye */}
              <ellipse cx="24.2" cy="35" rx="2.7" ry="3.1" fill="#231610" />
              <circle cx="25.1" cy="33.8" r="1.05" fill="#FFFFFF" />
              <circle cx="23.4" cy="36.1" r="0.45" fill="#FFFFFF" opacity="0.85" />
              {/* Right eye */}
              <ellipse cx="39.8" cy="35" rx="2.7" ry="3.1" fill="#231610" />
              <circle cx="40.7" cy="33.8" r="1.05" fill="#FFFFFF" />
              <circle cx="39" cy="36.1" r="0.45" fill="#FFFFFF" opacity="0.85" />
            </g>
          )}

          {/* Tiny button nose + cheerful smile */}
          <ellipse cx="32" cy="38.2" rx="1.5" ry="1.05" fill="#3D2418" />
          <path
            d="M29.6 40.4C30.4 41.4 31.4 41.4 32 40.4C32.6 41.4 33.6 41.4 34.4 40.4"
            stroke="#4A2C1D"
            strokeWidth="1.35"
            strokeLinecap="round"
            fill="none"
          />

          {/* Plump stubby paws resting at base */}
          <ellipse
            cx="21.5"
            cy="52.2"
            rx="4.4"
            ry="2.8"
            fill={isInactive ? '#DED2C6' : '#FFE4C7'}
            stroke={isInactive ? '#BFAEA0' : '#FFAD70'}
            strokeWidth="0.9"
          />
          <ellipse
            cx="42.5"
            cy="52.2"
            rx="4.4"
            ry="2.8"
            fill={isInactive ? '#DED2C6' : '#FFE4C7'}
            stroke={isInactive ? '#BFAEA0' : '#FFAD70'}
            strokeWidth="0.9"
          />

          {/* Optional Unlockable Accessories */}
          {(accessory === 'blue_collar' || accessory === 'star_tag') && (
            <g>
              <path
                d="M19.2 46.8C25.2 49.4 38.8 49.4 44.8 46.8"
                stroke="#0A84FF"
                strokeWidth="3"
                strokeLinecap="round"
              />
              {accessory === 'blue_collar' ? (
                <circle cx="32" cy="49.2" r="2.2" fill="#FFD60A" stroke="#231610" strokeWidth="0.7" />
              ) : (
                <path
                  d="M32 46.7L32.8 48.5L34.8 48.8L33.4 50.2L33.7 52.1L32 51.2L30.3 52.1L30.6 50.2L29.2 48.8L31.2 48.5Z"
                  fill="#FF9500"
                  stroke="#231610"
                  strokeWidth="0.6"
                />
              )}
            </g>
          )}

          {accessory === 'cozy_scarf' && (
            <g>
              <path
                d="M18.6 46.2C25.2 49.6 38.8 49.6 45.4 46.2"
                stroke="#FF5E3A"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <path
                d="M36.5 47.4L39.4 54.2H34.4L33.6 48.1Z"
                fill="#FF9500"
                stroke="#FF5E3A"
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
            </g>
          )}

          {accessory === 'tiny_glasses' && (
            <g stroke="#231610" strokeWidth="1.45" fill="none">
              <circle cx="24.2" cy="35" r="5" fill="#FFFFFF" fillOpacity="0.22" />
              <circle cx="39.8" cy="35" r="5" fill="#FFFFFF" fillOpacity="0.22" />
              <path d="M29.3 34.9H34.7" strokeLinecap="round" />
            </g>
          )}

          {accessory === 'royal_crown' && (
            <g>
              <path
                d="M24.2 21.5L26 14.5L29.6 17.8L32 13.4L34.4 17.8L38 14.5L39.8 21.5Z"
                fill="#FFD60A"
                stroke="#FF9500"
                strokeWidth="1.1"
                strokeLinejoin="round"
              />
              <circle cx="32" cy="18.6" r="1.1" fill="#FF3B30" />
            </g>
          )}
        </g>
      </svg>

      {/* Small `3d` flame badge pill tucked at the base */}
      {!compact && showBaseBadge && (
        <span
          className={`-mt-2.5 px-1.5 py-0.5 rounded-full border text-[10px] font-bold leading-none tabular-nums inline-flex items-center gap-0.5 shadow-sm backdrop-blur-md ${pillBg}`}
        >
          <EnmmoeFlame
            status={status === 'active' ? 'active' : status === 'at_risk' ? 'at_risk' : 'inactive'}
            size="xs"
            className="!w-2.5 !h-2.5"
          />
          <span>{Math.max(0, streakDays)}d</span>
        </span>
      )}
    </div>
  );
};

interface InteractiveStreakSpriteProps {
  size?: number;
  streakDays?: number;
  status?: StreakFlameStatus;
  ariaLabel: string;
  testId?: string;
  externalReactionNonce?: number;
  onSyncAction?: (action: 'pat' | 'play') => void;
  className?: string;
}

/**
 * Hero interactive Ember Fox / Marshmallow Flame Sprite for sheets.
 */
export const InteractiveStreakSprite: React.FC<InteractiveStreakSpriteProps> = ({
  size = 156,
  streakDays = 0,
  status = 'active',
  ariaLabel,
  testId,
  externalReactionNonce = 0,
  onSyncAction,
  className = '',
}) => {
  const [isReacting, setIsReacting] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastExtNonceRef = useRef(externalReactionNonce);
  const tapTimesRef = useRef<number[]>([]);

  const triggerReaction = useCallback(() => {
    setIsReacting(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setIsReacting(false);
      timerRef.current = null;
    }, 950);
  }, []);

  useEffect(() => {
    if (externalReactionNonce > 0 && externalReactionNonce !== lastExtNonceRef.current) {
      lastExtNonceRef.current = externalReactionNonce;
      triggerReaction();
    }
  }, [externalReactionNonce, triggerReaction]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = () => {
    const now = Date.now();
    tapTimesRef.current = tapTimesRef.current.filter((t) => now - t < 750).concat(now);
    const rapid = tapTimesRef.current.length >= 2;
    triggerHaptic(rapid ? 'medium' : 'light');
    triggerReaction();
    onSyncAction?.(rapid ? 'play' : 'pat');
  };

  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={ariaLabel}
      onClick={handleClick}
      className={`touch-none select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9500]/45 rounded-full p-2 inline-flex items-center justify-center transition-transform active:scale-95 ${className}`}
    >
      <EmberFlameSpriteSvg
        size={size}
        streakDays={streakDays}
        status={status}
        isReacting={isReacting}
        showBaseBadge={streakDays > 0}
      />
    </button>
  );
};

interface ComposerStreakPetCompanionProps {
  streakDays: number;
  status: StreakFlameStatus;
  mood: ChatPetMood;
  stage: ChatPetStage;
  accessory: ChatPetAccessoryId;
  hoursUntilReset: number;
  mySentToday: boolean;
  partnerSentToday: boolean;
  isGroup?: boolean;
  partnerName: string;
  streakExtendNonce?: number;
  externalReactionNonce?: number;
  onCheer?: () => void;
  onOpenDetails?: () => void;
  ariaLabel: string;
}

/**
 * Compact, draggable/tappable iOS Analog Streak Pet Companion positioned cleanly
 * on the start edge above `#chat-input-pill` without blocking messages.
 * Tapping or extending the streak triggers a spring happy hop, heart/sparkle burst,
 * and opens a compact frosted iOS popover card with daily progress & Feed/Cheer action.
 */
export const ComposerStreakPetCompanion: React.FC<ComposerStreakPetCompanionProps> = ({
  streakDays,
  status,
  mood,
  stage,
  accessory,
  hoursUntilReset,
  mySentToday,
  partnerSentToday,
  isGroup = false,
  partnerName,
  streakExtendNonce = 0,
  externalReactionNonce = 0,
  onCheer,
  onOpenDetails,
  ariaLabel,
}) => {
  const { t } = useLanguage();
  const [isReacting, setIsReacting] = useState(false);
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const reactTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerDownRef = useRef<{
    clientX: number;
    clientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const lastExtendNonceRef = useRef(streakExtendNonce);
  const lastExtReactionRef = useRef(externalReactionNonce);

  const triggerSpringReaction = useCallback(() => {
    setIsReacting(false);
    requestAnimationFrame(() => {
      setIsReacting(true);
    });
    if (reactTimerRef.current) clearTimeout(reactTimerRef.current);
    reactTimerRef.current = setTimeout(() => {
      setIsReacting(false);
      reactTimerRef.current = null;
    }, 1050);
  }, []);

  // React when user sends a message that extends the daily streak
  useEffect(() => {
    if (streakExtendNonce > 0 && streakExtendNonce !== lastExtendNonceRef.current) {
      lastExtendNonceRef.current = streakExtendNonce;
      triggerSpringReaction();
    }
  }, [streakExtendNonce, triggerSpringReaction]);

  // React when partner cheers/pats the shared companion
  useEffect(() => {
    if (externalReactionNonce > 0 && externalReactionNonce !== lastExtReactionRef.current) {
      lastExtReactionRef.current = externalReactionNonce;
      triggerSpringReaction();
    }
  }, [externalReactionNonce, triggerSpringReaction]);

  useEffect(() => {
    return () => {
      if (reactTimerRef.current) clearTimeout(reactTimerRef.current);
    };
  }, []);

  // Close popover when clicking/tapping outside
  useEffect(() => {
    if (!isPopoverOpen) return;
    const handleOutside = (ev: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setIsPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [isPopoverOpen]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerDownRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      originX: dragOffset.x,
      originY: dragOffset.y,
      moved: false,
    };
    setIsDragging(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = pointerDownRef.current;
    if (!start) return;
    const dx = e.clientX - start.clientX;
    const dy = e.clientY - start.clientY;
    if (!start.moved && Math.hypot(dx, dy) > 6) {
      start.moved = true;
      setIsDragging(true);
    }
    if (start.moved) {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
      const maxHorizontal = Math.max(80, vw - 110);
      const isRtl =
        typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
      const minX = isRtl ? -maxHorizontal : 0;
      const maxX = isRtl ? 0 : maxHorizontal;
      const clampedX = Math.min(maxX, Math.max(minX, Math.round(start.originX + dx)));
      const clampedY = Math.min(4, Math.max(-140, Math.round(start.originY + dy)));
      setDragOffset({ x: clampedX, y: clampedY });
    }
  };

  const handlePointerUp = () => {
    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    setIsDragging(false);
    if (!start || start.moved) return;

    triggerHaptic('light');
    triggerSpringReaction();
    setIsPopoverOpen((prev) => !prev);
  };

  const handleFeedCheer = () => {
    triggerHaptic('medium');
    triggerSpringReaction();
    onCheer?.();
  };

  const isActive = status === 'active' && streakDays >= 1;
  const isAtRisk = status === 'at_risk' && streakDays >= 1;
  const isExpired = status === 'expired';

  const statusText = isActive
    ? t('streak_active_today', 'Streak active today')
    : isAtRisk
    ? t('reply_within_hours', 'Reply within {hours}h to keep it going', {
        hours: hoursUntilReset,
      })
    : isExpired
    ? t('streak_ended', 'Streak ended')
    : t('start_chat_streak', 'Start a Chat Streak');

  return (
    <div
      ref={rootRef}
      data-testid="chat-corner-companion"
      style={{
        transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
        transition: isDragging ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className="relative inline-flex flex-col items-start pointer-events-auto"
    >
      {/* Compact iOS Translucent Popover Card */}
      <AnimatePresence>
        {isPopoverOpen && (
          <motion.div
            data-testid="streak-pet-popover"
            initial={prefersReducedMotion() ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion() ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="absolute bottom-full start-0 mb-2 w-[244px] rounded-2xl bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-xl border border-black/[0.08] dark:border-white/[0.12] shadow-xl p-3 text-start z-30"
          >
            {/* Header row: Flame + Streak Days + Close */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 text-[12px] font-semibold tabular-nums ${
                    isActive
                      ? 'bg-orange-500/12 dark:bg-orange-400/15 text-[#FF6B00] dark:text-[#FF9F0A]'
                      : isAtRisk
                      ? 'bg-amber-500/15 dark:bg-amber-400/18 text-[#B86E00] dark:text-[#FFD60A]'
                      : 'bg-[#8E8E93]/12 dark:bg-white/[0.1] text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  <EnmmoeFlame
                    status={isActive ? 'active' : isAtRisk ? 'at_risk' : 'inactive'}
                    size="xs"
                  />
                  {isAtRisk && (
                    <Hourglass
                      className="w-3 h-3 animate-pulse motion-reduce:animate-none shrink-0"
                      strokeWidth={2.2}
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {streakDays}{' '}
                    {streakDays === 1
                      ? t('day_singular', 'day')
                      : t('days_plural', 'days')}
                  </span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => setIsPopoverOpen(false)}
                aria-label={t('close', 'Close')}
                className="w-6 h-6 rounded-full flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <AppIcon icon={X} size={13} />
              </button>
            </div>

            {/* Daily Status Line */}
            <p className="mt-1.5 text-[12px] font-medium text-[#1C1C1E] dark:text-white leading-snug">
              {statusText}
            </p>

            {/* Daily Progress Status Pills (1:1 chats) */}
            {!isGroup && (
              <div className="mt-2 flex items-center gap-1.5 text-[11px]">
                <span
                  className={`flex-1 min-w-0 px-2 py-1 rounded-xl flex items-center gap-1 truncate ${
                    mySentToday
                      ? 'bg-orange-500/12 dark:bg-orange-400/15 text-[#FF6B00] dark:text-[#FF9F0A] font-semibold'
                      : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  {mySentToday && <AppIcon icon={Check} size={11} weight="emphasis" />}
                  <span className="truncate">
                    {t('you_label', 'You')} ·{' '}
                    {mySentToday ? t('sent_today', 'Sent today') : t('waiting_label', 'Waiting')}
                  </span>
                </span>
                <span
                  className={`flex-1 min-w-0 px-2 py-1 rounded-xl flex items-center gap-1 truncate ${
                    partnerSentToday
                      ? 'bg-orange-500/12 dark:bg-orange-400/15 text-[#FF6B00] dark:text-[#FF9F0A] font-semibold'
                      : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  {partnerSentToday && <AppIcon icon={Check} size={11} weight="emphasis" />}
                  <span className="truncate">
                    {partnerName} ·{' '}
                    {partnerSentToday
                      ? t('replied_today', 'Replied today')
                      : t('waiting_label', 'Waiting')}
                  </span>
                </span>
              </div>
            )}

            {/* Feed / Cheer + Details Row */}
            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                data-testid="streak-pet-cheer-btn"
                onClick={handleFeedCheer}
                className="flex-1 min-h-[32px] px-2.5 py-1 rounded-full bg-gradient-to-r from-[#FF9500] to-[#FF3B30] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1 shadow-sm active:scale-95 transition-transform cursor-pointer"
              >
                <AppIcon icon={Sparkles} size={13} />
                <span>{t('comp_btn_feed', 'Feed')}</span>
              </button>
              {onOpenDetails && (
                <button
                  type="button"
                  onClick={() => {
                    setIsPopoverOpen(false);
                    onOpenDetails();
                  }}
                  aria-label={t('details', 'Details')}
                  className="min-h-[32px] px-2.5 py-1 rounded-full bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#1C1C1E] dark:text-white text-[12px] font-medium inline-flex items-center gap-0.5 hover:bg-black/[0.06] dark:hover:bg-white/[0.12] transition-colors cursor-pointer"
                >
                  <span>{t('details', 'Details')}</span>
                  <AppIcon icon={ChevronRight} size={12} rtlFlip />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Draggable / Tappable Ember Fox / Marshmallow Flame Sprite */}
      <button
        type="button"
        data-testid="corner-companion-tap-btn"
        aria-label={ariaLabel}
        aria-expanded={isPopoverOpen}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          pointerDownRef.current = null;
          setIsDragging(false);
        }}
        className="touch-none select-none cursor-grab active:cursor-grabbing rounded-2xl p-0.5 bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9500]/50 transition-transform active:scale-95"
      >
        <EmberFlameSpriteSvg
          size={54}
          streakDays={streakDays}
          status={status}
          mood={mood}
          stage={stage}
          accessory={accessory}
          isReacting={isReacting}
          showBaseBadge
        />
      </button>
    </div>
  );
};
