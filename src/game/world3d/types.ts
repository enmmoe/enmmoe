import { LocationId, TimeOfDay } from '../types';

export type WorldPhase = 'morning' | 'afternoon' | 'evening' | 'night';

export interface AABBCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  blocksCamera?: boolean;
}

export interface CircleCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  blocksCamera?: boolean;
}

export type InteractableKind =
  | 'building'
  | 'bench'
  | 'npc'
  | 'companion'
  | 'transit';

export interface InteractablePoint {
  id: string;
  kind: InteractableKind;
  label: string;
  sublabel?: string;
  x: number;
  z: number;
  interactRadius: number;
  locationId?: LocationId;
  npcId?: string;
  seatY?: number;
  seatYaw?: number;
}

export interface WorldZoneDef {
  id: string;
  name: string;
  koreanName: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  locationId?: LocationId;
  entryX: number;
  entryZ: number;
  entryYaw: number;
}

export interface NpcScheduleWaypoint {
  x: number;
  z: number;
  yaw: number;
  patrolTo?: { x: number; z: number };
}

export interface NpcWorldSpec {
  id: string;
  name: string;
  koreanName: string;
  role: string;
  isMainCharacter: boolean;
  bodyColor: string;
  legColor: string;
  hairColor: string;
  skinColor: string;
  accentColor: string;
  heightMeters: number;
  schedule: Record<TimeOfDay, NpcScheduleWaypoint>;
}

export interface PlayerWorldPose {
  x: number;
  z: number;
  yaw: number;
}

export interface WorldTimeSnapshot {
  minutes: number; // 0..1439
  phase: WorldPhase;
  legacyTimeOfDay: TimeOfDay;
  formatted: string; // e.g. "08:30"
  isNight: boolean;
  lampFactor: number; // 0..1 emissive strength for lamps, windows, headlights
}

export function computeWorldTimeSnapshot(rawMinutes: number): WorldTimeSnapshot {
  const m = ((rawMinutes % 1440) + 1440) % 1440;
  const hh = Math.floor(m / 60);
  const mm = Math.floor(m % 60);
  const formatted = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;

  let phase: WorldPhase = 'afternoon';
  let legacyTimeOfDay: TimeOfDay = 'afternoon';
  if (m >= 330 && m < 690) {
    phase = 'morning';
    legacyTimeOfDay = 'morning';
  } else if (m >= 690 && m < 1020) {
    phase = 'afternoon';
    legacyTimeOfDay = 'afternoon';
  } else if (m >= 1020 && m < 1200) {
    phase = 'evening';
    legacyTimeOfDay = 'evening';
  } else {
    phase = 'night';
    legacyTimeOfDay = 'evening';
  }

  // Smooth emissive ramp for dusk (17:00–19:15) and dawn (05:15–07:00)
  let lampFactor = 0;
  if (m >= 1155 || m < 315) {
    lampFactor = 1;
  } else if (m >= 1020 && m < 1155) {
    lampFactor = (m - 1020) / 135;
  } else if (m >= 315 && m < 420) {
    lampFactor = 1 - (m - 315) / 105;
  }

  return {
    minutes: m,
    phase,
    legacyTimeOfDay,
    formatted,
    isNight: phase === 'night',
    lampFactor: Math.max(0, Math.min(1, lampFactor)),
  };
}

export function legacyTimeToMinutes(timeOfDay: TimeOfDay): number {
  if (timeOfDay === 'morning') return 8 * 60 + 30;
  if (timeOfDay === 'afternoon') return 13 * 60 + 45;
  return 18 * 60 + 20;
}

export function groundHeightAt(x: number, z: number): number {
  // E-W main avenue asphalt: z in [-5, 5]
  // N-S cross street asphalt: x in [-4.5, 4.5]
  const onEwRoad = Math.abs(z) < 5.0;
  const onNsRoad = Math.abs(x) < 4.5;
  if (onEwRoad || onNsRoad) {
    return 0;
  }
  // Raised Seoul granite sidewalks & park grounds sit flush at y = 0.08
  return 0.08;
}
