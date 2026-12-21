import React, { useCallback, useEffect, useRef } from 'react';
import { useLanguage } from '../../utils/i18n';

export interface AnalogJoystickVector {
  x: number; // -1 (left) .. +1 (right)
  y: number; // -1 (backward/down) .. +1 (forward/up)
  magnitude: number; // 0 .. 1 after deadzone
  active: boolean;
}

export interface AnalogJoystickProps {
  onChange: (vec: AnalogJoystickVector) => void;
  className?: string;
}

const DEADZONE = 0.08;
const MAX_TRAVEL_PX = 36;

export const AnalogJoystick: React.FC<AnalogJoystickProps> = ({
  onChange,
  className = '',
}) => {
  const { t } = useLanguage();
  const baseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const inputModeRef = useRef<'pointer' | 'touch' | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const activeTouchIdRef = useRef<number | null>(null);
  const currentVecRef = useRef<AnalogJoystickVector>({
    x: 0,
    y: 0,
    magnitude: 0,
    active: false,
  });

  const applyKnobPosition = useCallback((kx: number, ky: number, isActive: boolean) => {
    const knob = knobRef.current;
    if (!knob) return;
    knob.style.transition = isActive
      ? 'none'
      : 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)';
    knob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
  }, []);

  const updateFromClientCoords = useCallback(
    (clientX: number, clientY: number) => {
      const base = baseRef.current;
      if (!base) return;

      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;

      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);

      const clampedDist = Math.min(dist, MAX_TRAVEL_PX);
      const nx = dist > 0.0001 ? dx / dist : 0;
      const ny = dist > 0.0001 ? dy / dist : 0;

      const knobX = nx * clampedDist;
      const knobY = ny * clampedDist;
      applyKnobPosition(knobX, knobY, true);

      const rawMag = Math.min(1, dist / MAX_TRAVEL_PX);
      let nextVec: AnalogJoystickVector;
      if (rawMag <= DEADZONE) {
        nextVec = { x: 0, y: 0, magnitude: 0, active: true };
      } else {
        const mag = (rawMag - DEADZONE) / (1 - DEADZONE);
        nextVec = {
          x: nx * mag,
          y: -ny * mag, // screen UP (-dy) -> forward (+y)
          magnitude: mag,
          active: true,
        };
      }

      currentVecRef.current = nextVec;
      onChangeRef.current(nextVec);
    },
    [applyKnobPosition]
  );

  const resetStick = useCallback(() => {
    inputModeRef.current = null;
    activePointerIdRef.current = null;
    activeTouchIdRef.current = null;
    applyKnobPosition(0, 0, false);

    const idle: AnalogJoystickVector = { x: 0, y: 0, magnitude: 0, active: false };
    currentVecRef.current = idle;
    onChangeRef.current(idle);
  }, [applyKnobPosition]);

  // Ensure release even if window loses focus mid-drag
  useEffect(() => {
    const onBlur = () => {
      if (inputModeRef.current !== null) {
        resetStick();
      }
    };
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
    };
  }, [resetStick]);

  // Pointer handlers (native pointer events handle mouse + real touch with setPointerCapture)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (inputModeRef.current !== null) return;

    e.stopPropagation();
    inputModeRef.current = 'pointer';
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events may not support capture
    }
    updateFromClientCoords(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      inputModeRef.current !== 'pointer' ||
      activePointerIdRef.current !== e.pointerId
    ) {
      return;
    }
    e.stopPropagation();
    updateFromClientCoords(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      inputModeRef.current !== 'pointer' ||
      activePointerIdRef.current !== e.pointerId
    ) {
      return;
    }
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    resetStick();
  };

  // Fallback Touch handlers for synthetic TouchEvent dispatch or WebViews without PointerEvents
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (inputModeRef.current === 'pointer') return;
    if (activeTouchIdRef.current !== null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    inputModeRef.current = 'touch';
    activeTouchIdRef.current = touch.identifier;
    updateFromClientCoords(touch.clientX, touch.clientY);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (inputModeRef.current !== 'touch' || activeTouchIdRef.current === null) {
      return;
    }
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === activeTouchIdRef.current) {
        updateFromClientCoords(touch.clientX, touch.clientY);
        break;
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (inputModeRef.current !== 'touch' || activeTouchIdRef.current === null) {
      return;
    }
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === activeTouchIdRef.current) {
        resetStick();
        break;
      }
    }
  };

  return (
    <div
      ref={baseRef}
      data-testid="analog-joystick"
      role="slider"
      aria-label={t('movement_joystick', 'Movement joystick')}
      aria-valuetext={`${currentVecRef.current.x.toFixed(2)},${currentVecRef.current.y.toFixed(2)}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      style={{ touchAction: 'none' }}
      className={`relative w-[116px] h-[116px] rounded-full flex items-center justify-center select-none cursor-grab active:cursor-grabbing bg-white/75 dark:bg-[#1C1C1E]/75 border border-black/15 dark:border-white/20 shadow-[0_6px_24px_rgba(0,0,0,0.16)] ${className}`}
    >
      {/* Subtle inner guide ring */}
      <div className="pointer-events-none w-[74px] h-[74px] rounded-full border border-black/10 dark:border-white/12" />

      {/* Analog Thumb Knob */}
      <div
        ref={knobRef}
        data-testid="analog-joystick-knob"
        className="pointer-events-none absolute w-[48px] h-[48px] rounded-full bg-[#0A84FF] border-2 border-white/90 dark:border-white/80 shadow-[0_4px_14px_rgba(10,132,255,0.45)]"
      />
    </div>
  );
};
