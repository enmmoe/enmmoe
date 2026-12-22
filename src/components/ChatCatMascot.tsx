import React from 'react';
import { ChatPetAccessoryId, ChatPetMood, ChatPetStage } from '../types';

interface ChatCatMascotProps {
  stage?: ChatPetStage;
  mood?: ChatPetMood;
  accessory?: ChatPetAccessoryId;
  size?: number;
  compact?: boolean;
  tapBurst?: boolean;
  className?: string;
}

/**
 * Animated Shared Cat Pet character inspired by enmmoe's iconic peeking black cat icon.
 * Supports Light & Dark Mode with crisp rim contrast, stage growth cues, mood expressions,
 * eye blinking, ear twitching, tail sway, and unlockable accessories.
 */
export const ChatCatMascot: React.FC<ChatCatMascotProps> = ({
  stage = 'kitten',
  mood = 'cozy',
  accessory = 'none',
  size = 96,
  compact = false,
  tapBurst = false,
  className = '',
}) => {
  const showTail = stage !== 'kitten' || !compact;
  const isExcited = mood === 'excited' || tapBurst;
  const isSleepyOrAtRisk = mood === 'at_risk' || mood === 'sleepy';
  const isGuardian = stage === 'guardian' || stage === 'companion';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={`shrink-0 select-none ${
        tapBurst ? 'enmmoe-cat-hop' : compact ? '' : 'enmmoe-cat-breathe'
      } ${className}`}
      aria-hidden="true"
    >
      {/* Subtle aura halo for higher growth stages in full mode */}
      {!compact && isGuardian && (
        <circle
          cx="32"
          cy="35"
          r="24"
          className="fill-[#0A84FF]/10 dark:fill-[#0A84FF]/18"
        />
      )}

      {/* Celebratory / petting sparks */}
      {!compact && isExcited && (
        <g>
          <path
            d="M49 14.5C49 13.1 50.1 12 51.4 12C52.2 12 52.8 12.4 53.2 13C53.6 12.4 54.2 12 55 12C56.3 12 57.4 13.1 57.4 14.5C57.4 17 53.2 19.6 53.2 19.6C53.2 19.6 49 17 49 14.5Z"
            fill="#FF9500"
          />
          <circle cx="11.5" cy="18.5" r="1.7" fill="#0A84FF" />
          <circle cx="53.5" cy="25.5" r="1.4" fill="#0A84FF" />
        </g>
      )}

      {/* Sleepy / At-Risk cue */}
      {!compact && mood === 'at_risk' && (
        <g>
          <circle cx="52" cy="17" r="6" className="fill-[#FF9500]/18" />
          <path
            d="M52 13.6V17.2M52 19.7V19.9"
            stroke="#FF9500"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Expressive curled tail (visible as cat grows or in full sheet) */}
      {showTail && (
        <path
          d="M46 49C53.5 48.5 57 42 54.5 36.2C52.8 32.5 49.4 33.4 49.8 36.4C50.2 39.2 48.2 43.2 44.8 44"
          strokeWidth="5.2"
          strokeLinecap="round"
          className={`enmmoe-cat-tail stroke-[#141418] dark:stroke-[#232329]`}
        />
      )}

      {/* Little peeking surface / shelf line */}
      {!compact && (
        <path
          d="M11 50.5H53"
          stroke="currentColor"
          strokeOpacity="0.14"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      )}

      {/* Cat silhouette group: Obsidian coat with subtle rim contrast in Dark Mode */}
      <g className="stroke-transparent dark:stroke-white/25" strokeWidth="1.1">
        {/* Left pointed ear (animated subtle twitch) */}
        <path
          d="M16.5 29.5L13.2 12.2C13 11 14.3 10.2 15.3 10.9L25.4 18.6Z"
          className="enmmoe-cat-ear fill-[#121216] dark:fill-[#1D1D22]"
        />
        {/* Right pointed ear */}
        <path
          d="M47.5 29.5L50.8 12.2C51 11 49.7 10.2 48.7 10.9L38.6 18.6Z"
          className="enmmoe-cat-ear fill-[#121216] dark:fill-[#1D1D22]"
        />

        {/* Peeking rounded body + head dome (inspired by Search cat path) */}
        <path
          d="M15 48.5V35.8C15 24.8 22.3 17.5 32 17.5C41.7 17.5 49 24.8 49 35.8V48.5C49 49.6 48.1 50.5 47 50.5H17C15.9 50.5 15 49.6 15 48.5Z"
          className="fill-[#121216] dark:fill-[#1D1D22]"
        />

        {/* Playful tuft hairs on crown matching the reference silhouette */}
        {!compact && (
          <g className="stroke-[#121216] dark:stroke-[#E5E5EA]/70" strokeWidth="1.3" strokeLinecap="round">
            <path d="M29.2 17.6L28.1 13.6" />
            <path d="M32.3 17.4L32.6 12.7" />
            <path d="M35.2 17.8L36.8 14.2" />
          </g>
        )}

        {/* Inner ear subtle highlights */}
        <path
          d="M17.8 23.4L16 14.8L22.2 19.6Z"
          className="fill-white/15 stroke-none"
        />
        <path
          d="M46.2 23.4L48 14.8L41.8 19.6Z"
          className="fill-white/15 stroke-none"
        />

        {/* Front peeking paws resting on ledge */}
        <ellipse
          cx="18.2"
          cy="49.2"
          rx="5.2"
          ry="4.2"
          className="fill-[#121216] dark:fill-[#1D1D22]"
        />
        <ellipse
          cx="45.8"
          cy="49.2"
          rx="5.2"
          ry="4.2"
          className="fill-[#121216] dark:fill-[#1D1D22]"
        />
      </g>

      {/* Crisp Whiskers extending both sides like reference image */}
      <g className="stroke-[#121216] dark:stroke-white/75" strokeWidth={compact ? '1.8' : '1.45'} strokeLinecap="round">
        <path d="M16 33.8L7.2 31.2" />
        <path d="M15.4 37.2L6.2 37.2" />
        <path d="M16 40.6L8 43.2" />

        <path d="M48 33.8L56.8 31.2" />
        <path d="M48.6 37.2L57.8 37.2" />
        <path d="M48 40.6L56 43.2" />
      </g>

      {/* Expressive Eyes (White eye shapes + black pupils like reference silhouette) */}
      {isExcited ? (
        <g stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" fill="none">
          <path d="M21.2 34.8C22.4 32.3 25.6 32.3 26.8 34.8" />
          <path d="M37.2 34.8C38.4 32.3 41.6 32.3 42.8 34.8" />
        </g>
      ) : isSleepyOrAtRisk ? (
        <g>
          <path
            d="M19.8 33.8C20.4 36.8 26.6 37 27.6 34.2L20.5 33.2Z"
            fill="#FFFFFF"
          />
          <circle cx="24" cy="34.9" r="1.5" fill="#121216" />
          <path
            d="M44.2 33.8C43.6 36.8 37.4 37 36.4 34.2L43.5 33.2Z"
            fill="#FFFFFF"
          />
          <circle cx="40" cy="34.9" r="1.5" fill="#121216" />
        </g>
      ) : (
        <g className="enmmoe-cat-blink">
          {/* Left eye white patch */}
          <path
            d="M19.5 32.3C19.5 36.5 22.8 38.4 26.4 37.6C28.1 37.2 28.6 35.1 27.5 33.5C25.9 31.3 22 31.1 19.5 32.3Z"
            fill="#FFFFFF"
          />
          <circle cx="24.2" cy="34.7" r="2.25" fill="#121216" />
          <circle cx="25.1" cy="33.8" r="0.75" fill="#FFFFFF" />

          {/* Right eye white patch */}
          <path
            d="M44.5 32.3C44.5 36.5 41.2 38.4 37.6 37.6C35.9 37.2 35.4 35.1 36.5 33.5C38.1 31.3 42 31.1 44.5 32.3Z"
            fill="#FFFFFF"
          />
          <circle cx="39.8" cy="34.7" r="2.25" fill="#121216" />
          <circle cx="40.7" cy="33.8" r="0.75" fill="#FFFFFF" />
        </g>
      )}

      {/* Tiny nose dot & subtle smile */}
      {!compact && (
        <>
          <ellipse cx="32" cy="39.4" rx="1.4" ry="1" fill="#F2F2F7" opacity="0.85" />
          <path
            d="M29.4 41.8C30.3 42.9 31.4 42.9 32 41.8C32.6 42.9 33.7 42.9 34.6 41.8"
            stroke="#F2F2F7"
            strokeOpacity="0.75"
            strokeWidth="1.2"
            strokeLinecap="round"
            fill="none"
          />
        </>
      )}

      {/* ==================== EQUIPPED ACCESSORIES ==================== */}
      {(accessory === 'blue_collar' || accessory === 'star_tag') && (
        <g>
          <path
            d="M17.2 44.8C24 47.4 40 47.4 46.8 44.8"
            stroke="#0A84FF"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          {accessory === 'blue_collar' ? (
            <circle cx="32" cy="47.4" r="2.3" fill="#FFD60A" stroke="#121216" strokeWidth="0.8" />
          ) : (
            <path
              d="M32 44.8L32.9 46.7L35 47L33.5 48.5L33.8 50.6L32 49.6L30.2 50.6L30.5 48.5L29 47L31.1 46.7Z"
              fill="#FF9500"
              stroke="#121216"
              strokeWidth="0.6"
            />
          )}
        </g>
      )}

      {accessory === 'cozy_scarf' && (
        <g>
          <path
            d="M16.5 44.2C23.8 47.8 40.2 47.8 47.5 44.2"
            stroke="#0A84FF"
            strokeWidth="4.4"
            strokeLinecap="round"
          />
          <path
            d="M36.5 45.6L39.6 52.8H34.4L33.5 46.4Z"
            fill="#5AC8FA"
            stroke="#0A84FF"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </g>
      )}

      {accessory === 'tiny_glasses' && (
        <g stroke="#0A84FF" strokeWidth="1.5" fill="none">
          <circle cx="24" cy="34.5" r="5.3" fill="#0A84FF" fillOpacity="0.12" />
          <circle cx="40" cy="34.5" r="5.3" fill="#0A84FF" fillOpacity="0.12" />
          <path d="M29.4 34.4H34.6" strokeLinecap="round" />
        </g>
      )}

      {accessory === 'royal_crown' && (
        <g>
          <path
            d="M24.2 19L26 11.8L29.6 15.2L32 10.6L34.4 15.2L38 11.8L39.8 19Z"
            fill="#FF9500"
            stroke="#FFD60A"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="16.2" r="1.1" fill="#0A84FF" />
        </g>
      )}
    </svg>
  );
};
