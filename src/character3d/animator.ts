import * as THREE from 'three';
import { CharacterRig } from './humanBuilder';
import { CharacterAnimationId, FacialExpressionId } from './types';

interface ExpressionPreset {
  lidUpper: number; // resting open = -0.36, closed = +0.58
  lidLower: number; // resting = 0.08, squint = -0.22
  browY: number;
  browRotZ: number; // tilt inner brow up/down
  mouthScaleY: number; // cavity open amount
  lipSmileRotZ: number; // curve mouth up/down via tilt + y shift
  lipUpperY: number;
  lipLowerY: number;
  mouthWidth: number;
  showTeeth: boolean;
  blush: number;
  headPitchOffset: number;
  headRollOffset: number;
}

const EXPRESSIONS: Record<FacialExpressionId, ExpressionPreset> = {
  neutral: {
    lidUpper: -0.46,
    lidLower: 0.08,
    browY: 0.0,
    browRotZ: 0.0,
    mouthScaleY: 0.08,
    lipSmileRotZ: 0.0,
    lipUpperY: 0.0015,
    lipLowerY: -0.0022,
    mouthWidth: 1.0,
    showTeeth: false,
    blush: 0.08,
    headPitchOffset: 0.0,
    headRollOffset: 0.0,
  },
  smile: {
    lidUpper: -0.44,
    lidLower: -0.02,
    browY: 0.0028,
    browRotZ: -0.04,
    mouthScaleY: 0.24,
    lipSmileRotZ: 0.22,
    lipUpperY: 0.0038,
    lipLowerY: -0.0042,
    mouthWidth: 1.18,
    showTeeth: true,
    blush: 0.22,
    headPitchOffset: -0.02,
    headRollOffset: 0.04,
  },
  laugh: {
    lidUpper: 0.08,
    lidLower: -0.2,
    browY: 0.0055,
    browRotZ: -0.06,
    mouthScaleY: 1.05,
    lipSmileRotZ: 0.28,
    lipUpperY: 0.0068,
    lipLowerY: -0.011,
    mouthWidth: 1.24,
    showTeeth: true,
    blush: 0.34,
    headPitchOffset: -0.07,
    headRollOffset: 0.06,
  },
  happy: {
    lidUpper: -0.38,
    lidLower: -0.08,
    browY: 0.0045,
    browRotZ: -0.05,
    mouthScaleY: 0.42,
    lipSmileRotZ: 0.26,
    lipUpperY: 0.0048,
    lipLowerY: -0.0055,
    mouthWidth: 1.22,
    showTeeth: true,
    blush: 0.28,
    headPitchOffset: -0.03,
    headRollOffset: -0.04,
  },
  surprised: {
    lidUpper: -0.62,
    lidLower: 0.22,
    browY: 0.011,
    browRotZ: -0.02,
    mouthScaleY: 0.92,
    lipSmileRotZ: 0.0,
    lipUpperY: 0.007,
    lipLowerY: -0.01,
    mouthWidth: 0.78,
    showTeeth: false,
    blush: 0.14,
    headPitchOffset: -0.06,
    headRollOffset: 0.0,
  },
  sad: {
    lidUpper: -0.12,
    lidLower: 0.05,
    browY: 0.002,
    browRotZ: -0.22, // inner brow raised (worried/sad)
    mouthScaleY: 0.1,
    lipSmileRotZ: -0.18,
    lipUpperY: -0.001,
    lipLowerY: -0.0015,
    mouthWidth: 0.88,
    showTeeth: false,
    blush: 0.05,
    headPitchOffset: 0.11,
    headRollOffset: -0.05,
  },
  thinking: {
    lidUpper: -0.2,
    lidLower: -0.02,
    browY: -0.001,
    browRotZ: 0.14,
    mouthScaleY: 0.08,
    lipSmileRotZ: -0.05,
    lipUpperY: 0.0012,
    lipLowerY: -0.0018,
    mouthWidth: 0.82,
    showTeeth: false,
    blush: 0.06,
    headPitchOffset: 0.04,
    headRollOffset: 0.11,
  },
};

export interface AnimatorState {
  elapsed: number;
  animation: CharacterAnimationId;
  expression: FacialExpressionId;
  blinkTimer: number;
  nextBlinkAt: number;
  blinkWeight: number;
  saccadeTimer: number;
  lookTargetX: number;
  lookTargetY: number;
  reactionTimer: number;
  reactionKind: 'none' | 'tap_head' | 'tap_torso' | 'tap_hand' | 'tap_legs';
}

export function createAnimatorState(): AnimatorState {
  return {
    elapsed: 0,
    animation: 'idle',
    expression: 'smile',
    blinkTimer: 0,
    nextBlinkAt: 2.8,
    blinkWeight: 0,
    saccadeTimer: 0,
    lookTargetX: 0,
    lookTargetY: 0,
    reactionTimer: 0,
    reactionKind: 'none',
  };
}

export function triggerAnimatorReaction(
  state: AnimatorState,
  zone: 'head' | 'torso' | 'hand' | 'legs'
): FacialExpressionId {
  state.reactionTimer = 1.4;
  state.reactionKind =
    zone === 'head'
      ? 'tap_head'
      : zone === 'hand'
        ? 'tap_hand'
        : zone === 'legs'
          ? 'tap_legs'
          : 'tap_torso';
  if (zone === 'head') return 'happy';
  if (zone === 'hand') return 'smile';
  if (zone === 'legs') return 'surprised';
  return 'laugh';
}

/**
 * Updates procedural skeletal pose & smooth facial expression with zero per-frame allocations.
 */
export function updateCharacterAnimator(
  rig: CharacterRig,
  state: AnimatorState,
  dt: number,
  reduceMotion = false
): void {
  const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
  state.elapsed += safeDt * (reduceMotion ? 0.35 : 1.0);
  const t = state.elapsed;
  const j = rig.joints;
  const f = rig.face;

  // Automatic blinking
  state.blinkTimer += safeDt;
  if (state.blinkTimer >= state.nextBlinkAt) {
    state.blinkTimer = 0;
    state.nextBlinkAt = 2.6 + ((Math.sin(t * 7.3) + 1) * 0.5) * 2.8;
  }
  const blinkPhase = state.blinkTimer;
  if (blinkPhase < 0.08) {
    state.blinkWeight = blinkPhase / 0.08;
  } else if (blinkPhase < 0.19) {
    state.blinkWeight = 1 - (blinkPhase - 0.08) / 0.11;
  } else {
    state.blinkWeight = 0;
  }

  // Subtle natural eye gaze drift (saccades)
  state.saccadeTimer += safeDt;
  if (state.saccadeTimer > 2.2) {
    state.saccadeTimer = 0;
    state.lookTargetX = Math.sin(t * 1.9) * 0.12;
    state.lookTargetY = Math.cos(t * 1.3) * 0.06;
  }

  // Reaction timer decay
  if (state.reactionTimer > 0) {
    state.reactionTimer = Math.max(0, state.reactionTimer - safeDt);
    if (state.reactionTimer === 0) state.reactionKind = 'none';
  }
  const rAlpha = state.reactionTimer > 0 ? Math.sin((state.reactionTimer / 1.4) * Math.PI) : 0;

  // === BODY POSE TARGETS ===
  let hipY = rig.baseHipY;
  let hipRotX = 0;
  let hipRotY = 0;
  let hipRotZ = 0;
  let hipX = 0;

  let spineX = 0;
  let spineY = 0;
  let spineZ = 0;
  let chestX = 0;
  let chestY = 0;
  let chestScale = 1.0;

  let neckX = 0;
  let neckY = 0;
  let headX = 0;
  let headY = 0;
  let headZ = 0;

  let shLX = 0.04;
  let shLZ = -0.14;
  let shRX = 0.04;
  let shRZ = 0.14;
  let elLX = -0.18;
  let elRX = -0.18;
  let elRZ = 0;
  let wrLX = 0;
  let wrRX = 0;
  let wrRZ = 0;

  let hipLX = 0;
  let hipRX = 0;
  let kneeLX = 0.03;
  let kneeRX = 0.03;
  let ankleLX = -0.02;
  let ankleRX = -0.02;

  const breathe = Math.sin(t * 1.7);
  chestScale = 1.0 + breathe * 0.012;

  switch (state.animation) {
    case 'idle': {
      hipY = rig.baseHipY + Math.sin(t * 0.85) * 0.004;
      hipX = Math.sin(t * 0.65) * 0.01;
      hipRotZ = Math.sin(t * 0.65) * 0.022;
      spineZ = -hipRotZ * 0.7;
      spineY = Math.sin(t * 0.45) * 0.025;
      chestX = breathe * 0.018;
      headX = Math.sin(t * 0.55) * 0.025;
      headY = Math.sin(t * 0.38) * 0.06;
      headZ = Math.cos(t * 0.42) * 0.025;
      shLZ = -0.13 + breathe * 0.012;
      shRZ = 0.13 - breathe * 0.012;
      elLX = -0.16 + Math.sin(t * 0.85) * 0.03;
      elRX = -0.16 - Math.sin(t * 0.85) * 0.03;
      break;
    }
    case 'walk': {
      const w = t * 5.2;
      const swing = Math.sin(w);
      const bob = Math.abs(Math.sin(w));
      hipY = rig.baseHipY - 0.018 + bob * 0.034;
      hipRotY = swing * 0.095;
      hipRotZ = swing * 0.035;
      spineY = -swing * 0.11;
      chestY = -swing * 0.06;
      chestX = 0.05;
      headX = -0.02 + Math.sin(w * 2) * 0.02;

      hipLX = -swing * 0.52;
      hipRX = swing * 0.52;
      kneeLX = Math.max(0.04, Math.sin(w + 0.9) * 0.62);
      kneeRX = Math.max(0.04, Math.sin(w + Math.PI + 0.9) * 0.62);
      ankleLX = -hipLX * 0.3 - kneeLX * 0.18;
      ankleRX = -hipRX * 0.3 - kneeRX * 0.18;

      shLX = swing * 0.46;
      shRX = -swing * 0.46;
      shLZ = -0.14;
      shRZ = 0.14;
      elLX = -0.26 - Math.max(0, -swing) * 0.34;
      elRX = -0.26 - Math.max(0, swing) * 0.34;
      break;
    }
    case 'sit': {
      hipY = rig.baseHipY * 0.56;
      hipRotX = -0.08;
      spineX = 0.08;
      chestX = breathe * 0.015;
      hipLX = -1.42;
      hipRX = -1.42;
      kneeLX = 1.48;
      kneeRX = 1.48;
      ankleLX = -0.06;
      ankleRX = -0.06;
      shLX = -0.34;
      shRX = -0.34;
      shLZ = -0.2;
      shRZ = 0.2;
      elLX = -0.78;
      elRX = -0.78;
      headY = Math.sin(t * 0.5) * 0.05;
      break;
    }
    case 'turn_head': {
      const scan = Math.sin(t * 1.15);
      hipRotZ = Math.sin(t * 0.55) * 0.015;
      chestY = scan * 0.08;
      neckY = scan * 0.2;
      headY = scan * 0.42;
      headZ = scan * 0.04;
      shLZ = -0.14;
      shRZ = 0.14;
      break;
    }
    case 'look_around': {
      const sweep = Math.sin(t * 0.9);
      const nod = Math.sin(t * 1.65);
      spineY = sweep * 0.14;
      chestY = sweep * 0.12;
      neckY = sweep * 0.16;
      headY = sweep * 0.38;
      headX = nod * 0.14;
      headZ = Math.cos(t * 0.9) * 0.06;
      elLX = -0.32;
      elRX = -0.28;
      break;
    }
    case 'wave': {
      hipRotZ = -0.025;
      spineZ = 0.035;
      chestY = -0.07;
      headZ = -0.08;
      headY = 0.06;
      shRX = -0.2;
      shRZ = 2.08; // Raise right arm gracefully outward/up
      elRX = -0.35;
      elRZ = 0.62 + Math.sin(t * 7.4) * 0.28; // Friendly bent side-to-side wave!
      wrRZ = Math.sin(t * 7.4) * 0.22;
      shLZ = -0.18;
      elLX = -0.32;
      break;
    }
    case 'laugh': {
      const chuckle = Math.sin(t * 10.5);
      hipY = rig.baseHipY + Math.abs(chuckle) * 0.012;
      spineX = -0.1 + chuckle * 0.045;
      chestX = -0.06 + chuckle * 0.035;
      headX = -0.14 + chuckle * 0.06;
      headZ = Math.sin(t * 2.4) * 0.06;
      shLX = -0.45;
      shRX = -0.45;
      shLZ = -0.24;
      shRZ = 0.24;
      elLX = -1.12;
      elRX = -1.12;
      break;
    }
    case 'talk': {
      const g1 = Math.sin(t * 2.9);
      const g2 = Math.cos(t * 2.1);
      spineY = Math.sin(t * 1.1) * 0.05;
      chestX = Math.sin(t * 1.8) * 0.025;
      headX = Math.sin(t * 2.6) * 0.05;
      headY = Math.sin(t * 1.2) * 0.09;
      headZ = Math.sin(t * 1.5) * 0.04;
      shLX = -0.38 - g1 * 0.14;
      shRX = -0.42 - g2 * 0.16;
      shLZ = -0.24;
      shRZ = 0.24;
      elLX = -1.05 + g1 * 0.22;
      elRX = -1.12 + g2 * 0.24;
      wrLX = g1 * 0.18;
      wrRX = g2 * 0.18;
      break;
    }
  }

  // Layer tactile touch reaction on top smoothly
  if (rAlpha > 0) {
    if (state.reactionKind === 'tap_head') {
      headZ += rAlpha * 0.16;
      headX -= rAlpha * 0.08;
      hipY += rAlpha * 0.022;
    } else if (state.reactionKind === 'tap_hand') {
      shRZ += rAlpha * 0.65;
      elRX -= rAlpha * 0.5;
    } else if (state.reactionKind === 'tap_torso') {
      hipY += rAlpha * 0.03;
      chestX -= rAlpha * 0.09;
      shLZ -= rAlpha * 0.15;
      shRZ += rAlpha * 0.15;
    } else if (state.reactionKind === 'tap_legs') {
      hipY += rAlpha * 0.045;
      headX += rAlpha * 0.12;
      spineX += rAlpha * 0.08;
    }
  }

  // Apply expression head offsets
  const expr = EXPRESSIONS[state.expression];
  headX += expr.headPitchOffset;
  headZ += expr.headRollOffset;

  // Frame-rate independent damping factor
  const k = state.animation === 'wave' || state.animation === 'laugh' || state.animation === 'walk' ? 11 : 7.5;

  j.hips.position.y = THREE.MathUtils.damp(j.hips.position.y, hipY, k, safeDt);
  j.hips.position.x = THREE.MathUtils.damp(j.hips.position.x, hipX, k, safeDt);
  j.hips.rotation.x = THREE.MathUtils.damp(j.hips.rotation.x, hipRotX, k, safeDt);
  j.hips.rotation.y = THREE.MathUtils.damp(j.hips.rotation.y, hipRotY, k, safeDt);
  j.hips.rotation.z = THREE.MathUtils.damp(j.hips.rotation.z, hipRotZ, k, safeDt);

  j.spine.rotation.x = THREE.MathUtils.damp(j.spine.rotation.x, spineX, k, safeDt);
  j.spine.rotation.y = THREE.MathUtils.damp(j.spine.rotation.y, spineY, k, safeDt);
  j.spine.rotation.z = THREE.MathUtils.damp(j.spine.rotation.z, spineZ, k, safeDt);

  j.chest.rotation.x = THREE.MathUtils.damp(j.chest.rotation.x, chestX, k, safeDt);
  j.chest.rotation.y = THREE.MathUtils.damp(j.chest.rotation.y, chestY, k, safeDt);
  j.chest.scale.set(
    THREE.MathUtils.damp(j.chest.scale.x, chestScale, 6, safeDt),
    1.0,
    THREE.MathUtils.damp(j.chest.scale.z, chestScale, 6, safeDt)
  );

  j.neck.rotation.x = THREE.MathUtils.damp(j.neck.rotation.x, neckX, k, safeDt);
  j.neck.rotation.y = THREE.MathUtils.damp(j.neck.rotation.y, neckY, k, safeDt);

  j.head.rotation.x = THREE.MathUtils.damp(j.head.rotation.x, headX, k, safeDt);
  j.head.rotation.y = THREE.MathUtils.damp(j.head.rotation.y, headY, k, safeDt);
  j.head.rotation.z = THREE.MathUtils.damp(j.head.rotation.z, headZ, k, safeDt);

  j.shoulderL.rotation.x = THREE.MathUtils.damp(j.shoulderL.rotation.x, shLX, k, safeDt);
  j.shoulderL.rotation.z = THREE.MathUtils.damp(j.shoulderL.rotation.z, shLZ, k, safeDt);
  j.shoulderR.rotation.x = THREE.MathUtils.damp(j.shoulderR.rotation.x, shRX, k, safeDt);
  j.shoulderR.rotation.z = THREE.MathUtils.damp(j.shoulderR.rotation.z, shRZ, k, safeDt);

  j.elbowL.rotation.x = THREE.MathUtils.damp(j.elbowL.rotation.x, elLX, k, safeDt);
  j.elbowR.rotation.x = THREE.MathUtils.damp(j.elbowR.rotation.x, elRX, k, safeDt);
  j.elbowR.rotation.z = THREE.MathUtils.damp(j.elbowR.rotation.z, elRZ, k, safeDt);

  j.wristL.rotation.x = THREE.MathUtils.damp(j.wristL.rotation.x, wrLX, k, safeDt);
  j.wristR.rotation.x = THREE.MathUtils.damp(j.wristR.rotation.x, wrRX, k, safeDt);
  j.wristR.rotation.z = THREE.MathUtils.damp(j.wristR.rotation.z, wrRZ, k, safeDt);

  j.hipL.rotation.x = THREE.MathUtils.damp(j.hipL.rotation.x, hipLX, k, safeDt);
  j.hipR.rotation.x = THREE.MathUtils.damp(j.hipR.rotation.x, hipRX, k, safeDt);
  j.kneeL.rotation.x = THREE.MathUtils.damp(j.kneeL.rotation.x, kneeLX, k, safeDt);
  j.kneeR.rotation.x = THREE.MathUtils.damp(j.kneeR.rotation.x, kneeRX, k, safeDt);
  j.ankleL.rotation.x = THREE.MathUtils.damp(j.ankleL.rotation.x, ankleLX, k, safeDt);
  j.ankleR.rotation.x = THREE.MathUtils.damp(j.ankleR.rotation.x, ankleRX, k, safeDt);

  // === FACIAL EXPRESSION BLENDING ===
  const fk = 12;
  const closedLid = 0.6;
  const targetLidUpper = THREE.MathUtils.lerp(expr.lidUpper, closedLid, state.blinkWeight);
  const targetLidLower = THREE.MathUtils.lerp(expr.lidLower, -0.14, state.blinkWeight);

  f.eyelidUpperL.rotation.x = THREE.MathUtils.damp(f.eyelidUpperL.rotation.x, targetLidUpper, 22, safeDt);
  f.eyelidUpperR.rotation.x = THREE.MathUtils.damp(f.eyelidUpperR.rotation.x, targetLidUpper, 22, safeDt);
  f.eyelidLowerL.rotation.x = THREE.MathUtils.damp(f.eyelidLowerL.rotation.x, targetLidLower, 18, safeDt);
  f.eyelidLowerR.rotation.x = THREE.MathUtils.damp(f.eyelidLowerR.rotation.x, targetLidLower, 18, safeDt);

  // Eye gaze drift
  const eyeYaw = state.animation === 'look_around' ? Math.sin(t * 2.2) * 0.24 : state.lookTargetX;
  const eyePitch = state.lookTargetY;
  f.eyeL.rotation.y = THREE.MathUtils.damp(f.eyeL.rotation.y, eyeYaw, 10, safeDt);
  f.eyeR.rotation.y = THREE.MathUtils.damp(f.eyeR.rotation.y, eyeYaw, 10, safeDt);
  f.eyeL.rotation.x = THREE.MathUtils.damp(f.eyeL.rotation.x, eyePitch, 10, safeDt);
  f.eyeR.rotation.x = THREE.MathUtils.damp(f.eyeR.rotation.x, eyePitch, 10, safeDt);

  // Brows
  const targetBrowY = f.baseBrowY + expr.browY;
  f.browL.position.y = THREE.MathUtils.damp(f.browL.position.y, targetBrowY, fk, safeDt);
  f.browR.position.y = THREE.MathUtils.damp(f.browR.position.y, targetBrowY, fk, safeDt);
  f.browL.rotation.z = THREE.MathUtils.damp(f.browL.rotation.z, expr.browRotZ, fk, safeDt);
  f.browR.rotation.z = THREE.MathUtils.damp(f.browR.rotation.z, -expr.browRotZ, fk, safeDt);

  // Mouth (add dynamic talking lip-sync when talking!)
  const talkPulse = state.animation === 'talk' ? Math.abs(Math.sin(t * 8.8)) * 0.58 : 0;
  const laughPulse = state.animation === 'laugh' ? Math.sin(t * 10.5) * 0.16 : 0;
  const targetMouthOpen = Math.max(0.06, expr.mouthScaleY + talkPulse + laughPulse);

  f.mouthCavity.scale.y = THREE.MathUtils.damp(f.mouthCavity.scale.y, targetMouthOpen, 18, safeDt);
  f.mouthGroup.scale.x = THREE.MathUtils.damp(f.mouthGroup.scale.x, expr.mouthWidth, fk, safeDt);

  f.lipUpper.position.y = THREE.MathUtils.damp(f.lipUpper.position.y, expr.lipUpperY + talkPulse * 0.004, 18, safeDt);
  f.lipLower.position.y = THREE.MathUtils.damp(f.lipLower.position.y, expr.lipLowerY - talkPulse * 0.008, 18, safeDt);
  f.lipUpper.rotation.z = THREE.MathUtils.damp(f.lipUpper.rotation.z, expr.lipSmileRotZ * 0.12, fk, safeDt);
  f.lipLower.rotation.x = THREE.MathUtils.damp(f.lipLower.rotation.x, -expr.lipSmileRotZ * 0.55, fk, safeDt);

  f.teethTop.visible = expr.showTeeth || targetMouthOpen > 0.34;
  f.cheekBlushMat.opacity = THREE.MathUtils.damp(
    f.cheekBlushMat.opacity,
    rig.isMale ? expr.blush * 0.55 : expr.blush,
    6,
    safeDt
  );
}
