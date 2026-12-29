import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, ChevronRight, Hourglass, RotateCcw, Snowflake, Sparkles, X } from 'lucide-react';
import {
  CanonicalPetStage,
  ChatPetAccessoryId,
  ChatPetMood,
  ChatPetStage,
  StreakPetClothingId,
  StreakPetSpecies,
} from '../types';
import { useLanguage } from '../utils/i18n';
import { triggerHaptic } from '../utils/telegram';
import {
  PET_FEED_COOLDOWN_MS,
  loadStoredCompanionPosition,
  normalizeClothingId,
  saveStoredCompanionPosition,
  useReducedMotion,
} from '../utils/streaks';
import { AppIcon } from './ui';
import { EnmmoeFlame, StreakFlameStatus } from './EnmmoeFlame';

export interface StreakPetSpriteSvgProps {
  streakDays?: number;
  status?: StreakFlameStatus;
  mood?: ChatPetMood;
  stage?: ChatPetStage;
  species?: StreakPetSpecies;
  accessory?: ChatPetAccessoryId;
  size?: number;
  compact?: boolean;
  isReacting?: boolean;
  isNodding?: boolean;
  isFrozen?: boolean;
  showBaseBadge?: boolean;
  className?: string;
}

/**
 * Unified 2D Streak Pet Sprite SVG:
 * Primary species: fluffy white Maltese puppy (`maltese_pup`) with head-tilt idle,
 * randomized 4-6s blinking, soft squash-stretch hop, ear wiggle, grounding shadow,
 * 4 evolution stages (`egg -> pup -> bandana_pup -> vip_pup`), unlockable clothing
 * overlays (`bandana`, `scarf`, `shades`, `hoodie`, `crown`), and frosted ice-crate
 * overlay when expired/frozen. Optional `ember_fox` look preserved for users who toggle.
 */
export const StreakPetSpriteSvg: React.FC<StreakPetSpriteSvgProps> = ({
  streakDays = 0,
  status = 'active',
  mood = 'cozy',
  stage = 'pup',
  species = 'maltese_pup',
  accessory = 'none',
  size = 64,
  compact = false,
  isReacting = false,
  isNodding = false,
  isFrozen = status === 'expired' || mood === 'frozen',
  showBaseBadge = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const reduced = useReducedMotion();
  const [isBlinking, setIsBlinking] = useState(false);
  const [headTiltDeg, setHeadTiltDeg] = useState(0);

  const isAtRisk = !isFrozen && (status === 'at_risk' || mood === 'at_risk');
  const isInactive = !isFrozen && (status === 'inactive' || status === 'none');
  const isExcited = !isFrozen && (isReacting || mood === 'excited');
  const isSleepy = mood === 'sleepy';

  const clothing: StreakPetClothingId = normalizeClothingId(accessory);
  const canonicalStage: CanonicalPetStage =
    stage === 'egg' || stage === 'kitten'
      ? 'egg'
      : stage === 'vip_pup' || stage === 'guardian'
      ? 'vip_pup'
      : stage === 'bandana_pup' || stage === 'playful' || stage === 'companion'
      ? 'bandana_pup'
      : 'pup';

  const effectiveClothing: StreakPetClothingId =
    clothing !== 'none'
      ? clothing
      : canonicalStage === 'bandana_pup'
      ? 'bandana'
      : canonicalStage === 'vip_pup'
      ? 'shades'
      : 'none';

  // Natural randomized blink every 4-6 seconds (paused under compact, frozen, or reduced motion)
  useEffect(() => {
    if (compact || reduced || isFrozen) {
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
  }, [compact, reduced, isFrozen]);

  // Gentle idle head tilt (-3deg to +3deg)
  useEffect(() => {
    if (compact || reduced || isFrozen) {
      setHeadTiltDeg(0);
      return;
    }
    let tiltTimer: ReturnType<typeof setTimeout> | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleTilt = () => {
      const waitMs = 4600 + Math.floor(Math.random() * 3800);
      tiltTimer = setTimeout(() => {
        const deg = Math.random() < 0.5 ? -3 : 3;
        setHeadTiltDeg(deg);
        settleTimer = setTimeout(() => {
          setHeadTiltDeg(0);
          scheduleTilt();
        }, 1500);
      }, waitMs);
    };

    scheduleTilt();
    return () => {
      if (tiltTimer) clearTimeout(tiltTimer);
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [compact, reduced, isFrozen]);

  const furGradId = `pup-fur-${uid}`;
  const earGradId = `pup-ear-${uid}`;
  const cheekGradId = `pup-cheek-${uid}`;
  const eggGradId = `pup-egg-${uid}`;
  const iceGradId = `pup-ice-${uid}`;
  const foxBodyGradId = `fox-body-${uid}`;
  const foxTuftGradId = `fox-tuft-${uid}`;

  const bodyAnimClass =
    compact || reduced || isFrozen
      ? ''
      : isReacting
      ? 'enmmoe-ember-hop'
      : isNodding
      ? 'enmmoe-puppy-nod'
      : 'enmmoe-ember-breathe';

  const earWiggleLeft =
    !compact && !reduced && !isFrozen && (isReacting || isExcited || isNodding)
      ? 'enmmoe-ear-wiggle-l'
      : '';
  const earWiggleRight =
    !compact && !reduced && !isFrozen && (isReacting || isExcited || isNodding)
      ? 'enmmoe-ear-wiggle-r'
      : '';

  const pillBg =
    status === 'active'
      ? 'bg-orange-500/15 dark:bg-orange-400/20 text-[#C93400] dark:text-[#FF9F0A] border-orange-500/25 dark:border-orange-400/30'
      : status === 'at_risk'
      ? 'bg-amber-500/18 dark:bg-amber-400/20 text-[#8F5200] dark:text-[#FFD60A] border-amber-500/25 dark:border-amber-400/30'
      : isFrozen
      ? 'bg-sky-500/15 dark:bg-sky-400/20 text-[#3B6487] dark:text-[#93C5FD] border-sky-500/25 dark:border-sky-400/30'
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
        xmlns="http://www.w3.org/2000/svg"
        className={`shrink-0 overflow-visible ${bodyAnimClass}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={furGradId} x1="32" y1="10" x2="32" y2="56" gradientUnits="userSpaceOnUse">
            {isFrozen ? (
              <>
                <stop offset="0%" stopColor="#F4FAFF" />
                <stop offset="65%" stopColor="#E1EDF7" />
                <stop offset="100%" stopColor="#C8D9E8" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="62%" stopColor="#FCFBF8" />
                <stop offset="100%" stopColor="#EFECE6" />
              </>
            )}
          </linearGradient>

          <linearGradient id={earGradId} x1="32" y1="18" x2="32" y2="42" gradientUnits="userSpaceOnUse">
            {isFrozen ? (
              <>
                <stop offset="0%" stopColor="#EDF5FC" />
                <stop offset="100%" stopColor="#BFD3E6" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="55%" stopColor="#F6F2EB" />
                <stop offset="100%" stopColor="#E8DFD3" />
              </>
            )}
          </linearGradient>

          <radialGradient id={cheekGradId} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stopColor="#FF8CA0" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#FF8CA0" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={eggGradId} x1="32" y1="14" x2="32" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFDF9" />
            <stop offset="65%" stopColor="#FFEAD1" />
            <stop offset="100%" stopColor="#F7C998" />
          </linearGradient>

          <linearGradient id={iceGradId} x1="12" y1="14" x2="52" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.52" />
            <stop offset="50%" stopColor="#BAE6FD" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#7DD3FC" stopOpacity="0.46" />
          </linearGradient>

          <linearGradient id={foxBodyGradId} x1="32" y1="12" x2="32" y2="56" gradientUnits="userSpaceOnUse">
            {isFrozen || isInactive ? (
              <>
                <stop offset="0%" stopColor="#FFF7EE" />
                <stop offset="52%" stopColor="#E9DDD2" />
                <stop offset="100%" stopColor="#C8B9AB" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#FFF6EB" />
                <stop offset="46%" stopColor="#FFD3A3" />
                <stop offset="100%" stopColor="#FF9752" />
              </>
            )}
          </linearGradient>

          <linearGradient id={foxTuftGradId} x1="32" y1="3" x2="32" y2="19" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF9500" />
            <stop offset="55%" stopColor="#FF5E3A" />
            <stop offset="100%" stopColor="#FF3B30" />
          </linearGradient>
        </defs>

        {/* Subtle warm or VIP aura */}
        {!compact && canonicalStage === 'vip_pup' && !isFrozen && (
          <circle
            cx="32"
            cy="36"
            r="24"
            className="fill-[#FF9500]/12 dark:fill-[#FF9F0A]/16"
          />
        )}

        {/* Interactive / Happy Reaction Sparkle & Heart Burst */}
        {!compact && (isReacting || isNodding) && !isFrozen && (
          <g className="enmmoe-ember-burst">
            <path
              d="M49.5 13C49.5 11.7 50.5 10.6 51.8 10.6C52.5 10.6 53.1 11 53.5 11.6C53.9 11 54.5 10.6 55.2 10.6C56.5 10.6 57.5 11.7 57.5 13C57.5 15.3 53.5 17.8 53.5 17.8C53.5 17.8 49.5 15.3 49.5 13Z"
              fill="#FF3B30"
            />
            {isReacting && (
              <>
                <path
                  d="M11 14L12.1 16.9L15 18L12.1 19.1L11 22L9.9 19.1L7 18L9.9 16.9Z"
                  fill="#FF9500"
                />
                <circle cx="52.5" cy="24" r="1.5" fill="#FFB340" />
              </>
            )}
          </g>
        )}

        {/* Soft Grounding Oval Shadow */}
        {!compact && (
          <ellipse
            cx="32"
            cy="55.5"
            rx="17"
            ry="3.4"
            className="fill-black/[0.12] dark:fill-black/[0.4]"
          />
        )}

        {/* STAGE 0: Cozy Woven Basket & Egg */}
        {canonicalStage === 'egg' ? (
          <g
            style={{
              transform: `rotate(${isReacting ? -4 : headTiltDeg}deg)`,
              transformOrigin: '32px 50px',
              transition: reduced ? 'none' : 'transform 450ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {/* Cozy egg resting in woven nest */}
            <path
              d="M18 39C18 25 24 15 32 15C40 15 46 25 46 39C46 47 40 50.5 32 50.5C24 50.5 18 47 18 39Z"
              fill={`url(#${eggGradId})`}
              stroke="#E5B789"
              strokeWidth="1.2"
            />
            {/* Gloss highlight on egg */}
            <path
              d="M23.2 25.5C24.4 21.8 26.8 19.5 29.4 18.8"
              stroke="#FFFFFF"
              strokeOpacity="0.85"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Flame / Paw crest inside egg */}
            <path
              d="M32.4 25.8C31.9 25.3 31 25.6 31.1 26.3C31.4 28.6 29.8 30.2 28.6 31.6C27.5 32.9 27 34.4 28 36C29.1 37.6 32.8 38.4 35.1 36.2C36.8 34.5 35.8 31.1 32.4 25.8Z"
              fill={isFrozen ? '#8CA8C4' : '#FF7A2F'}
              opacity={isFrozen ? 0.6 : 0.9}
            />
            {/* Woven basket base */}
            <path
              d="M14.5 40.5H49.5C49 48.2 42.5 53.6 32 53.6C21.5 53.6 15 48.2 14.5 40.5Z"
              fill={isFrozen ? '#A8BFCE' : '#D99B62'}
              stroke={isFrozen ? '#7B96AD' : '#B57842'}
              strokeWidth="1.2"
            />
            <path
              d="M14 40.5C20 43.2 44 43.2 50 40.5"
              stroke={isFrozen ? '#CADBE8' : '#E7B37F'}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M20 46.5H44M24 50H40"
              stroke={isFrozen ? '#85A0B8' : '#B57842'}
              strokeWidth="1.1"
              strokeLinecap="round"
              opacity="0.7"
            />
          </g>
        ) : species === 'ember_fox' ? (
          /* Optional Ember Fox Variant */
          <g
            style={{
              transform: `rotate(${headTiltDeg}deg)`,
              transformOrigin: '32px 50px',
              transition: reduced ? 'none' : 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <path
              d="M46.5 48.2C54.5 47.4 58.2 40.6 54.8 34.8C52.8 31.4 48.8 33.4 49.4 36.8C49.8 39.2 47.8 42.4 44.6 43.2"
              stroke={isFrozen ? '#B7C8D9' : '#FF8C47'}
              strokeWidth="6.2"
              strokeLinecap="round"
            />
            <circle cx="54.5" cy="34.8" r="2.9" fill="#FFF4E4" />
            <g className={earWiggleLeft}>
              <path d="M17.5 29.2L14 14.5C13.6 12.8 15.4 11.6 16.9 12.6L26.2 19.2Z" fill="#FF9E5E" />
            </g>
            <g className={earWiggleRight}>
              <path d="M46.5 29.2L50 14.5C50.4 12.8 48.6 11.6 47.1 12.6L37.8 19.2Z" fill="#FF9E5E" />
            </g>
            <path
              d="M32.6 5.2C32.1 4.6 31.1 5 31.2 5.8C31.6 9.2 29.4 11.4 27.6 13.4C26 15.2 25.2 17 25.8 18.8C27.4 19.7 30 20 32.1 20C35.2 20 38.2 18.6 38.4 15.8C38.6 13.4 37.1 11.4 35.8 10C35.3 9.5 34.4 9.8 34.5 10.5C34.6 11.5 34.1 12.3 33.4 12.7C33.8 10 34.2 6.8 32.6 5.2Z"
              fill={`url(#${foxTuftGradId})`}
            />
            <path
              d="M14.8 43.2C14.8 30.2 21.8 19.5 32 19.5C42.2 19.5 49.2 30.2 49.2 43.2C49.2 50.4 43.2 54.4 32 54.4C20.8 54.4 14.8 50.4 14.8 43.2Z"
              fill={`url(#${foxBodyGradId})`}
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="0.9"
            />
            <ellipse cx="32" cy="41.8" rx="13.5" ry="11.2" fill="#FFFFFF" fillOpacity="0.88" />
            {isExcited ? (
              <g stroke="#2B1B12" strokeWidth="2.2" strokeLinecap="round" fill="none">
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
                <ellipse cx="24.2" cy="35" rx="2.7" ry="3.1" fill="#231610" />
                <circle cx="25.1" cy="33.8" r="1.05" fill="#FFFFFF" />
                <ellipse cx="39.8" cy="35" rx="2.7" ry="3.1" fill="#231610" />
                <circle cx="40.7" cy="33.8" r="1.05" fill="#FFFFFF" />
              </g>
            )}
            <ellipse cx="32" cy="38.2" rx="1.5" ry="1.05" fill="#3D2418" />
            <path d="M29.6 40.4C30.4 41.4 31.4 41.4 32 40.4C32.6 41.4 33.6 41.4 34.4 40.4" stroke="#4A2C1D" strokeWidth="1.35" strokeLinecap="round" fill="none" />
            {renderPuppyClothing(effectiveClothing)}
          </g>
        ) : (
          /* PRIMARY 2D FLUFFY WHITE MALTESE PUPPY SPRITE */
          <g
            style={{
              transform: `rotate(${headTiltDeg}deg)`,
              transformOrigin: '32px 50px',
              transition: reduced ? 'none' : 'transform 620ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {/* Fluffy white tail peeking behind end side */}
            <path
              d="M46.5 47.6C52.5 47 55.6 41.8 53 37.8C51.2 35 47.6 36.6 47.8 39.8"
              fill={isFrozen ? '#DCE8F4' : '#FAF7F2'}
              stroke={isFrozen ? '#AFC5D9' : '#E2D8CB'}
              strokeWidth="1.2"
              strokeLinecap="round"
            />

            {/* Left fluffy Maltese drop ear with wiggle */}
            <g className={earWiggleLeft}>
              <path
                d="M17.8 24.5C12.2 25 9.8 31.8 11.4 37.8C12.4 41.4 16.4 42.4 18.8 39.2C20.2 37.2 20.4 30.2 17.8 24.5Z"
                fill={`url(#${earGradId})`}
                stroke={isFrozen ? '#AEBFD1' : '#DFD4C5'}
                strokeWidth="1.15"
              />
              <path
                d="M16.2 29.2C14 30.4 13.4 34.6 14.5 37.5"
                stroke="#F5D0D6"
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity="0.55"
              />
            </g>

            {/* Right fluffy Maltese drop ear with wiggle */}
            <g className={earWiggleRight}>
              <path
                d="M46.2 24.5C51.8 25 54.2 31.8 52.6 37.8C51.6 41.4 47.6 42.4 45.2 39.2C43.8 37.2 43.6 30.2 46.2 24.5Z"
                fill={`url(#${earGradId})`}
                stroke={isFrozen ? '#AEBFD1' : '#DFD4C5'}
                strokeWidth="1.15"
              />
              <path
                d="M47.8 29.2C50 30.4 50.6 34.6 49.5 37.5"
                stroke="#F5D0D6"
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity="0.55"
              />
            </g>

            {/* Chubby fluffy Maltese torso */}
            <path
              d="M20.2 38.8C18.5 45.5 21.6 53.6 32 53.6C42.4 53.6 45.5 45.5 43.8 38.8Z"
              fill={`url(#${furGradId})`}
              stroke={isFrozen ? '#AEBFD1' : '#E2D7C8'}
              strokeWidth="1.15"
            />

            {/* Fluffy scalloped Maltese cloud head */}
            <path
              d="M16.2 30.5C15.4 22.8 21.4 16.2 27.6 16.2C29.4 14.5 34.6 14.5 36.4 16.2C42.6 16.2 48.6 22.8 47.8 30.5C47.4 37.6 41.8 43.2 32 43.2C22.2 43.2 16.6 37.6 16.2 30.5Z"
              fill={`url(#${furGradId})`}
              stroke={isFrozen ? '#AEBFD1' : '#E2D7C8'}
              strokeWidth="1.2"
            />

            {/* Soft Maltese forehead fluff tuft & silk sheen */}
            <path
              d="M28.5 16.2C30.4 13.4 34 13.6 35.6 16.4"
              fill="#FFFFFF"
              stroke={isFrozen ? '#AEBFD1' : '#E2D7C8'}
              strokeWidth="1.05"
              strokeLinecap="round"
            />
            <path
              d="M22.8 21.2C25.5 18.8 29.2 18 32.8 18.4"
              stroke="#FFFFFF"
              strokeWidth="2.1"
              strokeLinecap="round"
              opacity="0.9"
            />

            {/* Warm blush cheeks */}
            {!isFrozen && !isInactive && (
              <g>
                <ellipse cx="20.4" cy="34.2" rx="3.4" ry="2.2" fill={`url(#${cheekGradId})`} />
                <ellipse cx="43.6" cy="34.2" rx="3.4" ry="2.2" fill={`url(#${cheekGradId})`} />
              </g>
            )}

            {/* At-risk worried brow hint */}
            {isAtRisk && (
              <g stroke="#8F5200" strokeWidth="1.35" strokeLinecap="round" opacity="0.72">
                <path d="M21.2 26.2L25.4 25.1" />
                <path d="M42.8 26.2L38.6 25.1" />
              </g>
            )}

            {/* Glossy dark puppy eyes with natural blink / happy crescent */}
            {isExcited ? (
              <g stroke="#241914" strokeWidth="2.3" strokeLinecap="round" fill="none">
                <path d="M21.4 30.8C22.6 28 25.8 28 27 30.8" />
                <path d="M37 30.8C38.2 28 41.4 28 42.6 30.8" />
              </g>
            ) : isBlinking || isSleepy ? (
              <g stroke="#241914" strokeWidth="2.1" strokeLinecap="round" fill="none">
                <path d="M21.5 30.4C22.8 32 25.6 32 26.9 30.4" />
                <path d="M37.1 30.4C38.4 32 41.2 32 42.5 30.4" />
              </g>
            ) : (
              <g>
                <ellipse cx="24.2" cy="30.1" rx="2.9" ry="3.3" fill="#1F1612" />
                <circle cx="25.2" cy="28.8" r="1.15" fill="#FFFFFF" />
                <circle cx="23.4" cy="31.3" r="0.5" fill="#FFFFFF" opacity="0.88" />

                <ellipse cx="39.8" cy="30.1" rx="2.9" ry="3.3" fill="#1F1612" />
                <circle cx="40.8" cy="28.8" r="1.15" fill="#FFFFFF" />
                <circle cx="39" cy="31.3" r="0.5" fill="#FFFFFF" opacity="0.88" />
              </g>
            )}

            {/* Cute puppy button nose + smile + cheerful pink tongue when excited/happy */}
            <ellipse cx="32" cy="33.4" rx="2.1" ry="1.45" fill="#2A1E19" />
            <ellipse cx="31.4" cy="32.9" rx="0.65" ry="0.35" fill="#FFFFFF" opacity="0.45" />
            {(isExcited || mood === 'happy') && !isFrozen && (
              <path
                d="M30.2 36.2C30.2 38.4 33.8 38.4 33.8 36.2Z"
                fill="#FF7B93"
              />
            )}
            <path
              d="M28.9 35.6C29.9 36.9 31.3 36.8 32 35.5C32.7 36.8 34.1 36.9 35.1 35.6"
              stroke="#3B2922"
              strokeWidth="1.4"
              strokeLinecap="round"
              fill="none"
            />

            {/* Plump rounded white paws */}
            <ellipse
              cx="23.5"
              cy="52.6"
              rx="4.2"
              ry="2.6"
              fill={isFrozen ? '#E8F2FA' : '#FFFFFF'}
              stroke={isFrozen ? '#AEBFD1' : '#DED2C4'}
              strokeWidth="1.05"
            />
            <ellipse
              cx="40.5"
              cy="52.6"
              rx="4.2"
              ry="2.6"
              fill={isFrozen ? '#E8F2FA' : '#FFFFFF'}
              stroke={isFrozen ? '#AEBFD1' : '#DED2C4'}
              strokeWidth="1.05"
            />

            {/* Clothing & Outfit Layer */}
            {renderPuppyClothing(effectiveClothing)}
          </g>
        )}

        {/* FROSTED ICE-CRATE OVERLAY WHEN STREAK EXPIRED / FROZEN */}
        {isFrozen && (
          <g>
            <rect
              x="11"
              y="14"
              width="42"
              height="41"
              rx="9"
              fill={`url(#${iceGradId})`}
              stroke="#7DD3FC"
              strokeOpacity="0.88"
              strokeWidth="1.75"
            />
            <rect
              x="14.5"
              y="17.5"
              width="35"
              height="34"
              rx="6"
              stroke="#FFFFFF"
              strokeOpacity="0.6"
              strokeWidth="1"
              strokeDasharray="4 3"
            />
            {/* Diagonal ice glare streaks */}
            <path
              d="M17 26L27 17M20 39L41 19M34 49L49 34"
              stroke="#FFFFFF"
              strokeOpacity="0.72"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            {/* Corner ice crystal glint */}
            <path
              d="M48 16.5V22.5M45 19.5H51M46 17.5L50 21.5M50 17.5L46 21.5"
              stroke="#FFFFFF"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </g>
        )}
      </svg>

      {/* Small base flame badge pill */}
      {!compact && showBaseBadge && (
        <span
          className={`-mt-2.5 px-1.5 py-0.5 rounded-full border text-[10px] font-bold leading-none tabular-nums inline-flex items-center gap-0.5 shadow-sm backdrop-blur-md ${pillBg}`}
        >
          <EnmmoeFlame
            status={
              status === 'active'
                ? 'active'
                : status === 'at_risk'
                ? 'at_risk'
                : isFrozen
                ? 'expired'
                : 'inactive'
            }
            size="xs"
            className="!w-2.5 !h-2.5"
          />
          <span>{Math.max(0, isFrozen ? 0 : streakDays)}d</span>
        </span>
      )}
    </div>
  );
};

function renderPuppyClothing(clothing: StreakPetClothingId) {
  if (clothing === 'none') return null;

  if (clothing === 'bandana') {
    return (
      <g>
        <path
          d="M21 41.2C26.5 44.4 37.5 44.4 43 41.2L32 49.8Z"
          fill="#FF5E3A"
          stroke="#C93400"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
        <path
          d="M21 41.2C26.5 43.4 37.5 43.4 43 41.2"
          stroke="#FF9500"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="32" cy="44.2" r="1.35" fill="#FFF7D6" />
      </g>
    );
  }

  if (clothing === 'scarf') {
    return (
      <g>
        <path
          d="M19.8 40.8C26 44.4 38 44.4 44.2 40.8"
          stroke="#FF6B2C"
          strokeWidth="4.6"
          strokeLinecap="round"
        />
        <path
          d="M36.5 42.2L39.6 50.2H34.2L33.4 43Z"
          fill="#FF9F0A"
          stroke="#C93400"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
      </g>
    );
  }

  if (clothing === 'hoodie') {
    return (
      <g>
        <path
          d="M19 41.6C21 49.8 25.4 52.8 32 52.8C38.6 52.8 43 49.8 45 41.6C40.5 44 23.5 44 19 41.6Z"
          fill="#6366F1"
          stroke="#4338CA"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          d="M27.5 44.2V49.2M36.5 44.2V49.2"
          stroke="#E0E7FF"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </g>
    );
  }

  if (clothing === 'shades') {
    return (
      <g>
        <rect
          x="18.2"
          y="26.8"
          width="11.6"
          height="6.8"
          rx="2.6"
          fill="#111827"
          stroke="#374151"
          strokeWidth="1.1"
        />
        <rect
          x="34.2"
          y="26.8"
          width="11.6"
          height="6.8"
          rx="2.6"
          fill="#111827"
          stroke="#374151"
          strokeWidth="1.1"
        />
        <path d="M29.8 29.4H34.2" stroke="#111827" strokeWidth="1.8" strokeLinecap="round" />
        <path
          d="M20.4 31.6L23.8 28M36.4 31.6L39.8 28"
          stroke="#FFFFFF"
          strokeOpacity="0.55"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </g>
    );
  }

  // crown
  return (
    <g>
      <path
        d="M24.2 17.5L26 10.6L29.6 13.8L32 9.4L34.4 13.8L38 10.6L39.8 17.5Z"
        fill="#FFD60A"
        stroke="#D97706"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="14.6" r="1.2" fill="#FF3B30" />
    </g>
  );
}

// Backward-compatible export name used across Messages & Details
export const EmberFlameSpriteSvg = StreakPetSpriteSvg;

interface InteractiveStreakSpriteProps {
  size?: number;
  streakDays?: number;
  status?: StreakFlameStatus;
  stage?: ChatPetStage;
  species?: StreakPetSpecies;
  accessory?: ChatPetAccessoryId;
  mood?: ChatPetMood;
  isFrozen?: boolean;
  ariaLabel: string;
  testId?: string;
  externalReactionNonce?: number;
  onSyncAction?: (action: 'pat' | 'play') => void;
  className?: string;
}

/**
 * Hero interactive 2D Streak Pet Sprite for sheets.
 */
export const InteractiveStreakSprite: React.FC<InteractiveStreakSpriteProps> = ({
  size = 156,
  streakDays = 0,
  status = 'active',
  stage = 'pup',
  species = 'maltese_pup',
  accessory = 'none',
  mood = 'happy',
  isFrozen = false,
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
      <StreakPetSpriteSvg
        size={size}
        streakDays={streakDays}
        status={status}
        stage={stage}
        species={species}
        accessory={accessory}
        mood={mood}
        isFrozen={isFrozen}
        isReacting={isReacting}
        showBaseBadge={streakDays > 0 && !isFrozen}
      />
    </button>
  );
};

interface ComposerStreakPetCompanionProps {
  conversationId: string;
  petName: string;
  streakDays: number;
  lastCount?: number;
  status: StreakFlameStatus;
  mood: ChatPetMood;
  stage: ChatPetStage;
  species?: StreakPetSpecies;
  accessory: ChatPetAccessoryId;
  xp?: number;
  nextThresholdXp?: number;
  isFrozen?: boolean;
  isHatched?: boolean;
  daysUntilHatch?: number;
  feedCooldownEndsAt?: number;
  hoursUntilReset: number;
  mySentToday: boolean;
  partnerSentToday: boolean;
  activeMembersToday?: number;
  isGroup?: boolean;
  partnerName: string;
  streakExtendNonce?: number;
  firstMessagePulseNonce?: number;
  externalReactionNonce?: number;
  onCheer?: () => void;
  onRestoreStreak?: () => void;
  canRestoreStreak?: boolean;
  onOpenDetails?: () => void;
  ariaLabel: string;
}

/**
 * Compact, draggable, keyboard-accessible 2D Maltese Puppy companion docked
 * cleanly in the message stream above `#chat-input-bar-container` and any reply strip.
 */
export const ComposerStreakPetCompanion: React.FC<ComposerStreakPetCompanionProps> = ({
  conversationId,
  petName,
  streakDays,
  lastCount = 0,
  status,
  mood,
  stage,
  species = 'maltese_pup',
  accessory,
  xp = 0,
  nextThresholdXp = 100,
  isFrozen = status === 'expired',
  isHatched = false,
  daysUntilHatch = 3,
  feedCooldownEndsAt = 0,
  hoursUntilReset,
  mySentToday,
  partnerSentToday,
  activeMembersToday = 0,
  isGroup = false,
  partnerName,
  streakExtendNonce = 0,
  firstMessagePulseNonce = 0,
  externalReactionNonce = 0,
  onCheer,
  onRestoreStreak,
  canRestoreStreak = false,
  onOpenDetails,
  ariaLabel,
}) => {
  const { t } = useLanguage();
  const reduced = useReducedMotion();

  const [isReacting, setIsReacting] = useState(false);
  const [isNodding, setIsNodding] = useState(false);
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [showXpFloat, setShowXpFloat] = useState(false);
  const [localCooldownEndsAt, setLocalCooldownEndsAt] = useState(feedCooldownEndsAt);
  const [cooldownSecLeft, setCooldownSecLeft] = useState(0);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>(() =>
    loadStoredCompanionPosition(conversationId)
  );
  const [isDragging, setIsDragging] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390
  );
  const [isRtlLayout, setIsRtlLayout] = useState<boolean>(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const tapButtonRef = useRef<HTMLButtonElement | null>(null);
  const reactTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nodTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const xpFloatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragMovedRef = useRef(false);
  const pointerDownRef = useRef<{
    clientX: number;
    clientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const lastExtendNonceRef = useRef(streakExtendNonce);
  const lastNodNonceRef = useRef(firstMessagePulseNonce);
  const lastExtReactionRef = useRef(externalReactionNonce);
  const prevPopoverOpenRef = useRef(false);

  const readIsRtl = useCallback(() => {
    if (typeof window === 'undefined') return false;
    if (rootRef.current) {
      return window.getComputedStyle(rootRef.current).direction === 'rtl';
    }
    return document.documentElement.dir === 'rtl';
  }, []);

  const clampDragOffset = useCallback(
    (raw: { x: number; y: number }, vw: number, rtl: boolean) => {
      // Reserve >= 64px on end edge for Scroll-to-Bottom button + companion footprint
      const maxHorizontal = Math.max(40, vw - 148);
      const minX = rtl ? -maxHorizontal : 0;
      const maxX = rtl ? 0 : maxHorizontal;
      return {
        x: Math.min(maxX, Math.max(minX, Math.round(raw.x))),
        // Tight vertical composer band so companion never overlaps messages
        y: Math.min(2, Math.max(-56, Math.round(raw.y))),
      };
    },
    []
  );

  // Sync cooldown end from props
  useEffect(() => {
    if (feedCooldownEndsAt > localCooldownEndsAt) {
      setLocalCooldownEndsAt(feedCooldownEndsAt);
    }
  }, [feedCooldownEndsAt, localCooldownEndsAt]);

  // Countdown tick for Feed cooldown
  useEffect(() => {
    const updateTick = () => {
      const rem = Math.max(0, Math.ceil((localCooldownEndsAt - Date.now()) / 1000));
      setCooldownSecLeft(rem);
    };
    updateTick();
    if (localCooldownEndsAt <= Date.now()) return;
    const iv = setInterval(updateTick, 500);
    return () => clearInterval(iv);
  }, [localCooldownEndsAt]);

  // Re-load stored position when switching conversations
  useEffect(() => {
    const stored = loadStoredCompanionPosition(conversationId);
    const rtl = readIsRtl();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    setIsRtlLayout(rtl);
    setViewportWidth(vw);
    setDragOffset(clampDragOffset(stored, vw, rtl));
  }, [conversationId, clampDragOffset, readIsRtl]);

  // Re-clamp drag bounds on window resize or RTL dir changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleReclamp = () => {
      const vw = window.innerWidth;
      const rtl = readIsRtl();
      setViewportWidth(vw);
      setIsRtlLayout((prevRtl) => {
        setDragOffset((prev) => {
          const flippedX = prevRtl !== rtl ? -prev.x : prev.x;
          return clampDragOffset({ x: flippedX, y: prev.y }, vw, rtl);
        });
        return rtl;
      });
    };

    handleReclamp();
    window.addEventListener('resize', handleReclamp);

    let mo: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(handleReclamp);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['dir'] });
    }
    return () => {
      window.removeEventListener('resize', handleReclamp);
      mo?.disconnect();
    };
  }, [clampDragOffset, readIsRtl]);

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

  const triggerHappyNod = useCallback(() => {
    setIsNodding(false);
    requestAnimationFrame(() => {
      setIsNodding(true);
    });
    if (nodTimerRef.current) clearTimeout(nodTimerRef.current);
    nodTimerRef.current = setTimeout(() => {
      setIsNodding(false);
      nodTimerRef.current = null;
    }, 650);
  }, []);

  useEffect(() => {
    if (streakExtendNonce > 0 && streakExtendNonce !== lastExtendNonceRef.current) {
      lastExtendNonceRef.current = streakExtendNonce;
      triggerSpringReaction();
    }
  }, [streakExtendNonce, triggerSpringReaction]);

  useEffect(() => {
    if (firstMessagePulseNonce > 0 && firstMessagePulseNonce !== lastNodNonceRef.current) {
      lastNodNonceRef.current = firstMessagePulseNonce;
      triggerHappyNod();
    }
  }, [firstMessagePulseNonce, triggerHappyNod]);

  useEffect(() => {
    if (externalReactionNonce > 0 && externalReactionNonce !== lastExtReactionRef.current) {
      lastExtReactionRef.current = externalReactionNonce;
      triggerSpringReaction();
    }
  }, [externalReactionNonce, triggerSpringReaction]);

  useEffect(() => {
    return () => {
      if (reactTimerRef.current) clearTimeout(reactTimerRef.current);
      if (nodTimerRef.current) clearTimeout(nodTimerRef.current);
      if (xpFloatTimerRef.current) clearTimeout(xpFloatTimerRef.current);
    };
  }, []);

  // Restore focus to companion trigger button when dialog closes
  useEffect(() => {
    if (prevPopoverOpenRef.current && !isPopoverOpen) {
      tapButtonRef.current?.focus();
    }
    prevPopoverOpenRef.current = isPopoverOpen;
  }, [isPopoverOpen]);

  // Outside pointer & Escape key dismissal
  useEffect(() => {
    if (!isPopoverOpen) return;
    const handleOutside = (ev: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setIsPopoverOpen(false);
      }
    };
    const handleEscape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        setIsPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isPopoverOpen]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragMovedRef.current = false;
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
      dragMovedRef.current = true;
      setIsDragging(true);
    }
    if (start.moved) {
      const vw = typeof window !== 'undefined' ? window.innerWidth : viewportWidth;
      const rtl = readIsRtl();
      setIsRtlLayout(rtl);
      const next = clampDragOffset({ x: start.originX + dx, y: start.originY + dy }, vw, rtl);
      setDragOffset(next);
    }
  };

  const handlePointerUp = () => {
    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    setIsDragging(false);
    if (start?.moved) {
      saveStoredCompanionPosition(conversationId, dragOffset);
    }
  };

  const togglePopoverAndReact = () => {
    triggerHaptic('light');
    triggerSpringReaction();
    setIsPopoverOpen((prev) => !prev);
  };

  const handleTriggerClick = () => {
    if (dragMovedRef.current) {
      dragMovedRef.current = false;
      return;
    }
    togglePopoverAndReact();
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      togglePopoverAndReact();
    }
  };

  const handleFeedCheer = () => {
    if (isFrozen) {
      if (canRestoreStreak && onRestoreStreak) {
        onRestoreStreak();
        setIsPopoverOpen(false);
      } else if (onOpenDetails) {
        setIsPopoverOpen(false);
        onOpenDetails();
      }
      return;
    }
    if (cooldownSecLeft > 0) return;

    triggerHaptic('medium');
    triggerSpringReaction();
    setLocalCooldownEndsAt(Date.now() + PET_FEED_COOLDOWN_MS);
    setShowXpFloat(true);
    if (xpFloatTimerRef.current) clearTimeout(xpFloatTimerRef.current);
    xpFloatTimerRef.current = setTimeout(() => {
      setShowXpFloat(false);
      xpFloatTimerRef.current = null;
    }, 1250);
    onCheer?.();
  };

  const isActive = status === 'active' && streakDays >= 1;
  const isAtRisk = status === 'at_risk' && streakDays >= 1;

  // Flip popover anchor toward end-0 once dragged past midpoint so it never clips
  const pastMidpoint = isRtlLayout
    ? dragOffset.x < -(viewportWidth * 0.28)
    : dragOffset.x > viewportWidth * 0.28;
  const popoverAlignClass = pastMidpoint ? 'end-0' : 'start-0';

  const statusText = isActive
    ? !isHatched && daysUntilHatch > 0
      ? t('pet_hatch_days_left', '{days} more streak days to hatch!', {
          days: daysUntilHatch,
        })
      : t('streak_active_today', 'Streak active today')
    : isAtRisk
    ? mySentToday && !partnerSentToday && !isGroup
      ? t('waiting_on_partner_hours', 'Waiting on {name} · {hours}h left', {
          name: partnerName,
          hours: hoursUntilReset,
        })
      : t('reply_within_hours', 'Reply within {hours}h to keep it going', {
          hours: hoursUntilReset,
        })
    : isFrozen
    ? t('streak_frozen_hint', 'Streak frozen — thaw to resume growth')
    : !isHatched
    ? t('hatch_streak_rule', 'Message together 3 days in a row to hatch')
    : t('start_chat_streak', 'Start a Chat Streak');

  return (
    <div
      ref={rootRef}
      data-testid="chat-corner-companion"
      data-popover-align={pastMidpoint ? 'end' : 'start'}
      style={{
        transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
        transition: isDragging || reduced ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className="relative inline-flex flex-col items-start pointer-events-auto"
    >
      {/* Floating +10 XP pill feedback */}
      <AnimatePresence>
        {showXpFloat && (
          <motion.span
            data-testid="pet-xp-float-badge"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 4, scale: 0.9 }}
            animate={{ opacity: 1, y: -10, scale: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute -top-5 start-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#FF9500] to-[#FF3B30] text-white text-[11px] font-bold shadow-md tabular-nums whitespace-nowrap z-40"
          >
            +10 XP
          </motion.span>
        )}
      </AnimatePresence>

      {/* Compact iOS Translucent Popover Dialog */}
      <AnimatePresence>
        {isPopoverOpen && (
          <motion.div
            role="dialog"
            aria-modal="false"
            aria-label={t('streak_pet_popover_label', '{name} companion controls', {
              name: petName,
            })}
            data-testid="streak-pet-popover"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: reduced ? 0.01 : 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={`absolute bottom-full ${popoverAlignClass} mb-2 w-[min(256px,calc(100vw-24px))] max-w-[calc(100vw-24px)] rounded-2xl bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-xl border border-black/[0.08] dark:border-white/[0.12] shadow-xl p-3 text-start z-30`}
          >
            {/* Header row: Pet Name + Streak Days + 44px Close */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 text-[12px] font-semibold tabular-nums ${
                    isActive
                      ? 'bg-orange-500/12 dark:bg-orange-400/15 text-[#C93400] dark:text-[#FF9F0A]'
                      : isAtRisk
                      ? 'bg-amber-500/15 dark:bg-amber-400/18 text-[#8F5200] dark:text-[#FFD60A]'
                      : isFrozen
                      ? 'bg-sky-500/14 dark:bg-sky-400/18 text-[#3B6487] dark:text-[#93C5FD]'
                      : 'bg-[#8E8E93]/12 dark:bg-white/[0.1] text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  <EnmmoeFlame
                    status={isActive ? 'active' : isAtRisk ? 'at_risk' : isFrozen ? 'expired' : 'inactive'}
                    size="xs"
                  />
                  {isAtRisk && (
                    <span className="animate-pulse motion-reduce:animate-none inline-flex items-center">
                      <AppIcon icon={Hourglass} size={11} />
                    </span>
                  )}
                  {isFrozen && <AppIcon icon={Snowflake} size={11} />}
                  <span>
                    {streakDays}{' '}
                    {streakDays === 1
                      ? t('day_singular', 'day')
                      : t('days_plural', 'days')}
                  </span>
                </span>
                {isFrozen && lastCount > 0 && (
                  <span className="text-[11px] font-medium text-[#636366] dark:text-[#98989D] tabular-nums truncate">
                    {t('last_streak_short', 'Last: {days}d', { days: lastCount })}
                  </span>
                )}
              </div>

              <button
                type="button"
                data-testid="streak-pet-popover-close-btn"
                onClick={() => setIsPopoverOpen(false)}
                aria-label={t('close', 'Close')}
                className="-me-1.5 -my-1.5 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <AppIcon icon={X} size={14} />
              </button>
            </div>

            {/* Pet Name + XP mini summary */}
            <div className="mt-1 flex items-center justify-between gap-2 text-[12px]">
              <span className="font-semibold text-[#1C1C1E] dark:text-white truncate">{petName}</span>
              <span className="text-[11px] font-semibold text-[#636366] dark:text-[#98989D] tabular-nums shrink-0">
                {xp}/{nextThresholdXp} XP
              </span>
            </div>

            {/* Daily Status Line */}
            <p className="mt-1 text-[12px] font-medium text-[#1C1C1E] dark:text-white leading-snug">
              {statusText}
            </p>

            {/* Daily Progress Pills (1:1 or Group) */}
            {isGroup ? (
              <div className="mt-2 px-2.5 py-1.5 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[11px] font-medium text-[#636366] dark:text-[#98989D] flex items-center justify-between gap-2">
                <span>{t('group_streak_hint', '2+ members today extend streak')}</span>
                <span className="font-bold text-[#C93400] dark:text-[#FF9F0A] tabular-nums shrink-0">
                  {activeMembersToday}/2
                </span>
              </div>
            ) : (
              <div className="mt-2 flex items-center gap-1.5 text-[11px]">
                <span
                  className={`flex-1 min-w-0 px-2 py-1 rounded-xl flex items-center gap-1 truncate ${
                    mySentToday
                      ? 'bg-orange-500/12 dark:bg-orange-400/15 text-[#C93400] dark:text-[#FF9F0A] font-semibold'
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
                      ? 'bg-orange-500/12 dark:bg-orange-400/15 text-[#C93400] dark:text-[#FF9F0A] font-semibold'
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

            {/* Feed / Restore + Details Row (44px accessible targets) */}
            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                data-testid="streak-pet-cheer-btn"
                disabled={!isFrozen && cooldownSecLeft > 0}
                onClick={handleFeedCheer}
                className={`flex-1 min-h-[44px] px-3 py-2 rounded-full text-[12px] font-semibold inline-flex items-center justify-center gap-1 shadow-sm active:scale-95 transition-transform cursor-pointer disabled:opacity-60 disabled:cursor-default ${
                  isFrozen
                    ? 'bg-[#3B6487] dark:bg-[#38BDF8] text-white dark:text-black'
                    : 'bg-gradient-to-r from-[#FF9500] to-[#FF3B30] text-white'
                }`}
              >
                {isFrozen ? (
                  <>
                    <AppIcon icon={RotateCcw} size={13} />
                    <span>
                      {canRestoreStreak
                        ? t('restore_streak_cta', 'Restore')
                        : t('thaw_streak_cta', 'Thaw')}
                    </span>
                  </>
                ) : (
                  <>
                    <AppIcon icon={Sparkles} size={13} />
                    <span>
                      {cooldownSecLeft > 0
                        ? `${cooldownSecLeft}s`
                        : `${t('comp_btn_feed', 'Feed')} +10 XP`}
                    </span>
                  </>
                )}
              </button>
              {onOpenDetails && (
                <button
                  type="button"
                  data-testid="streak-pet-details-btn"
                  onClick={() => {
                    setIsPopoverOpen(false);
                    onOpenDetails();
                  }}
                  aria-label={t('details', 'Details')}
                  className="min-h-[44px] px-3 py-2 rounded-full bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#1C1C1E] dark:text-white text-[12px] font-medium inline-flex items-center gap-0.5 hover:bg-black/[0.06] dark:hover:bg-white/[0.12] transition-colors cursor-pointer"
                >
                  <span>{t('details', 'Details')}</span>
                  <AppIcon icon={ChevronRight} size={12} rtlFlip />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Draggable & Keyboard-Accessible Maltese Puppy Sprite */}
      <button
        ref={tapButtonRef}
        type="button"
        data-testid="corner-companion-tap-btn"
        aria-label={ariaLabel}
        aria-expanded={isPopoverOpen}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        onPointerCancel={() => {
          pointerDownRef.current = null;
          setIsDragging(false);
        }}
        className="touch-none select-none cursor-grab active:cursor-grabbing rounded-2xl p-0.5 bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9500]/50 transition-transform active:scale-95"
      >
        <StreakPetSpriteSvg
          size={54}
          streakDays={streakDays}
          status={status}
          mood={mood}
          stage={stage}
          species={species}
          accessory={accessory}
          isFrozen={isFrozen}
          isReacting={isReacting}
          isNodding={isNodding}
          showBaseBadge
        />
      </button>
    </div>
  );
};
