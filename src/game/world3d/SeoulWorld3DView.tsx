import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../../utils/i18n';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Camera,
  Clock,
  Footprints,
  Heart,
  Loader2,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
  Shirt,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  LoadedGlbCharacter,
  loadOfficialGlbCharacter,
} from '../../character3d/glbLoader';
import { OfficialModelVariant } from '../../character3d/officialModels';
import { applyOutfit3DToCharacter } from '../../character3d/clothingFitter';
import {
  getBottomsForVariant,
  getDefaultOutfit3D,
  getOutfitsForVariant,
  getShoesForVariant,
  getTopsForVariant,
} from '../../character3d/clothingCatalog3D';
import { getContactShadowTexture } from '../../character3d/textures';
import { MAIN_CHARACTERS } from '../characterData';
import {
  LocationId,
  MainCharacterProfile,
  Outfit3DSelection,
  PlayerCharacter,
  TimeOfDay,
} from '../types';
import { AnalogJoystick } from '../components/AnalogJoystick';
import { BackButton } from '../../components/BackButton';
import { WorldAmbientAudio } from './ambientAudio';
import {
  DISTRICT_ZONES,
  FOUNTAIN_POS,
  SeoulDistrictHandle,
  WORLD_BOUND_RADIUS,
  buildSeoulDistrict,
} from './seoulDistrict';
import {
  InteractablePoint,
  PlayerWorldPose,
  computeWorldTimeSnapshot,
  groundHeightAt,
  legacyTimeToMinutes,
} from './types';

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const name = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof name === 'string') {
        return /swiftshader|llvmpipe|softpipe|mesa offscreen|angle.*swiftshader/i.test(name);
      }
    }
  } catch {
    // ignore
  }
  return false;
}

function wrapAngleRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export interface SeoulWorld3DViewProps {
  player: PlayerCharacter;
  day: number;
  timeOfDay: TimeOfDay;
  clockMinutes?: number;
  money: number;
  initialPose?: PlayerWorldPose;
  soundEnabled: boolean;
  onClose: () => void;
  onPoseCommit: (pose: PlayerWorldPose, clockMinutes: number, nextTimeOfDay: TimeOfDay) => void;
  onUpdatePlayer: (patch: Partial<PlayerCharacter>) => void;
  onEnterLocation: (locId: LocationId) => void;
  onTalkNpc: (npc: MainCharacterProfile) => void;
  onOpenBonds: () => void;
  onOpenStudio: () => void;
  onToggleSound: () => void;
}

const DEFAULT_SPAWN: PlayerWorldPose = { x: -5.8, z: -7.6, yaw: 0.4 };
const COMPANION_HOME_POS: Record<OfficialModelVariant, { x: number; z: number; yaw: number }> = {
  woman: { x: -8.2, z: -7.9, yaw: 0.72 },
  man: { x: -3.2, z: -7.9, yaw: -0.72 },
};

export const SeoulWorld3DView: React.FC<SeoulWorld3DViewProps> = ({
  player,
  day,
  timeOfDay,
  clockMinutes,
  money,
  initialPose,
  soundEnabled,
  onClose,
  onPoseCommit,
  onUpdatePlayer,
  onEnterLocation,
  onTalkNpc,
  onOpenBonds,
  onOpenStudio,
  onToggleSound,
}) => {
  const { t } = useLanguage();
  const activeVariant: OfficialModelVariant =
    player.baseModel3D === 'man' || player.baseModel3D === 'woman'
      ? player.baseModel3D
      : player.presentation === 'masculine'
      ? 'man'
      : 'woman';
  const companionVariant: OfficialModelVariant = activeVariant === 'woman' ? 'man' : 'woman';

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<WorldAmbientAudio | null>(null);

  // Loaded characters refs (kept outside React renders)
  const charsRef = useRef<Record<OfficialModelVariant, LoadedGlbCharacter | null>>({
    woman: null,
    man: null,
  });
  const shadowsRef = useRef<Record<OfficialModelVariant, THREE.Mesh | null>>({
    woman: null,
    man: null,
  });

  const activeVariantRef = useRef<OfficialModelVariant>(activeVariant);
  activeVariantRef.current = activeVariant;

  const joyVecRef = useRef({ x: 0, y: 0 });
  const keysRef = useRef<Record<string, boolean>>({});
  const runToggleRef = useRef(false);
  const isClockPausedRef = useRef(false);
  const clockMinutesRef = useRef(
    typeof clockMinutes === 'number' && Number.isFinite(clockMinutes)
      ? clockMinutes
      : legacyTimeToMinutes(timeOfDay)
  );
  const timeOfDayRef = useRef<TimeOfDay>(timeOfDay);
  timeOfDayRef.current = timeOfDay;

  const poseRef = useRef<PlayerWorldPose>({
    x: initialPose?.x ?? DEFAULT_SPAWN.x,
    z: initialPose?.z ?? DEFAULT_SPAWN.z,
    yaw: initialPose?.yaw ?? DEFAULT_SPAWN.yaw,
  });
  const velRef = useRef({ x: 0, z: 0 });
  const sittingBenchRef = useRef<InteractablePoint | null>(null);

  // Camera orbit state
  const camYawRef = useRef(Math.PI * 0.08);
  const camPitchRef = useRef(0.32);
  const camDistRef = useRef(5.8);
  const camCurrentPosRef = useRef(new THREE.Vector3(poseRef.current.x, 3.0, poseRef.current.z + 6));
  const camCurrentTargetRef = useRef(new THREE.Vector3(poseRef.current.x, 1.35, poseRef.current.z));
  const dragStateRef = useRef<{ active: boolean; id: number; lastX: number; lastY: number }>({
    active: false,
    id: -1,
    lastX: 0,
    lastY: 0,
  });

  const districtRef = useRef<SeoulDistrictHandle | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const onPoseCommitRef = useRef(onPoseCommit);
  onPoseCommitRef.current = onPoseCommit;

  const [loadStatus, setLoadStatus] = useState<{
    woman: 'loading' | 'ready' | 'error';
    man: 'loading' | 'ready' | 'error';
    womanPct: number;
    manPct: number;
  }>({ woman: 'loading', man: 'loading', womanPct: 0, manPct: 0 });
  const [contextError, setContextError] = useState<string | null>(null);
  const [hudClock, setHudClock] = useState(() =>
    computeWorldTimeSnapshot(clockMinutesRef.current)
  );
  const [hudZone, setHudZone] = useState('Seongsu Promenade');
  const [nearby, setNearby] = useState<InteractablePoint | null>(null);
  const [isSitting, setIsSitting] = useState(false);
  const [runMode, setRunMode] = useState(false);
  const [clockPaused, setClockPaused] = useState(false);
  const [openDrawer, setOpenDrawer] = useState<'none' | 'wardrobe' | 'map'>('none');
  const [wardrobeTab, setWardrobeTab] = useState<'preset' | 'top' | 'bottom' | 'shoes'>('preset');
  const [mapPlayerPos, setMapPlayerPos] = useState({ x: poseRef.current.x, z: poseRef.current.z });

  const outfitSelection: Outfit3DSelection = useMemo(
    () => player.outfit3D ?? getDefaultOutfit3D(activeVariant),
    [player.outfit3D, activeVariant]
  );

  // Sync sound toggle with procedural Web Audio bed
  useEffect(() => {
    if (!audioRef.current) {
      audioRef.current = new WorldAmbientAudio();
    }
    audioRef.current.setEnabled(soundEnabled);
  }, [soundEnabled]);

  // Apply live 3D outfit updates onto the active official GLB without reload
  useEffect(() => {
    const loaded = charsRef.current[activeVariant];
    if (!loaded) return;
    applyOutfit3DToCharacter({
      clothingGroup: loaded.clothingGroup,
      modelRoot: loaded.modelRoot,
      variant: activeVariant,
      outfit: outfitSelection,
    });
  }, [outfitSelection, activeVariant]);

  // Keep run/pause refs synced
  useEffect(() => {
    runToggleRef.current = runMode;
  }, [runMode]);

  useEffect(() => {
    isClockPausedRef.current = clockPaused;
  }, [clockPaused]);

  // Keyboard support for desktop testing & play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Main Three.js scene lifecycle (isolated <canvas> inside ref, runs once)
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let disposed = false;
    let rafId = 0;
    let fenceTimer = 0;

    const width = Math.max(host.clientWidth, 240);
    const height = Math.max(host.clientHeight, 320);
    const isMobile =
      typeof window !== 'undefined' &&
      (/iPhone|iPad|Android/i.test(navigator.userAgent) || window.innerWidth < 768);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isMobile,
        powerPreference: isMobile ? 'default' : 'high-performance',
      });
    } catch {
      setContextError('WebGL is unavailable on this browser.');
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL(renderer);
    const maxDpr = isSoftwareGl ? 1 : isMobile ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      setContextError('3D graphics paused. Reopen game to restore.');
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    // Camera orbit pointer drag + wheel zoom (joystick sits on top in z-index so it owns its touches)
    const onPointerDown = (e: PointerEvent) => {
      if (dragStateRef.current.active) return;
      dragStateRef.current = {
        active: true,
        id: e.pointerId,
        lastX: e.clientX,
        lastY: e.clientY,
      };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragStateRef.current.active || dragStateRef.current.id !== e.pointerId) return;
      const dx = e.clientX - dragStateRef.current.lastX;
      const dy = e.clientY - dragStateRef.current.lastY;
      dragStateRef.current.lastX = e.clientX;
      dragStateRef.current.lastY = e.clientY;
      camYawRef.current -= dx * 0.0068;
      camPitchRef.current = THREE.MathUtils.clamp(camPitchRef.current + dy * 0.0045, 0.16, 0.88);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (dragStateRef.current.id === e.pointerId) {
        dragStateRef.current.active = false;
        dragStateRef.current.id = -1;
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camDistRef.current = THREE.MathUtils.clamp(
        camDistRef.current + e.deltaY * 0.004,
        3.2,
        9.6
      );
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // RoomEnvironment IBL for realistic 4K PBR character shading
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.15, 220);

    const maxAnisotropy = isSoftwareGl
      ? 1
      : Math.min(isMobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
    const district = buildSeoulDistrict({
      maxAnisotropy,
      shadowsEnabled: !isSoftwareGl,
    });
    scene.add(district.group);
    districtRef.current = district;
    district.setWorldTime(clockMinutesRef.current, scene);

    // Contact shadow planes for both official GLBs
    const contactGeo = new THREE.PlaneGeometry(0.95, 0.72);
    contactGeo.rotateX(-Math.PI / 2);
    const contactTex = getContactShadowTexture();
    (['woman', 'man'] as OfficialModelVariant[]).forEach((v) => {
      const mat = new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(contactGeo, mat);
      mesh.position.y = 0.095;
      scene.add(mesh);
      shadowsRef.current[v] = mesh;
    });

    // Lazy-load BOTH official GLBs into the connected Seoul world
    const maxTexSize = renderer.capabilities.maxTextureSize || 4096;
    (['woman', 'man'] as OfficialModelVariant[]).forEach((v) => {
      loadOfficialGlbCharacter(v, {
        maxAnisotropy,
        maxTextureSize: maxTexSize,
        onProgress: (pct) => {
          if (disposed) return;
          setLoadStatus((prev) => ({
            ...prev,
            [v === 'woman' ? 'womanPct' : 'manPct']: pct,
          }));
        },
      })
        .then((loaded) => {
          if (disposed) {
            loaded.dispose();
            return;
          }
          // Enable shadow casting on official character meshes
          loaded.modelRoot.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (m.isMesh && !isSoftwareGl) {
              m.castShadow = true;
              m.receiveShadow = true;
            }
          });
          applyOutfit3DToCharacter({
            clothingGroup: loaded.clothingGroup,
            modelRoot: loaded.modelRoot,
            variant: v,
            outfit:
              v === activeVariantRef.current
                ? player.outfit3D ?? getDefaultOutfit3D(v)
                : getDefaultOutfit3D(v),
          });
          const startPos =
            v === activeVariantRef.current ? poseRef.current : COMPANION_HOME_POS[v];
          loaded.root.position.set(
            startPos.x,
            groundHeightAt(startPos.x, startPos.z),
            startPos.z
          );
          loaded.root.rotation.y = startPos.yaw;
          charsRef.current[v] = loaded;
          scene.add(loaded.root);
          setLoadStatus((prev) => ({ ...prev, [v]: 'ready' }));
        })
        .catch(() => {
          if (!disposed) {
            setLoadStatus((prev) => ({ ...prev, [v]: 'error' }));
          }
        });
    });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 1);
        const h = Math.max(entry.contentRect.height, 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(host);

    // Pre-allocated scratch vectors (zero per-frame GC)
    const desiredCamPos = new THREE.Vector3();
    const clampedCamPos = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();
    const camForward = new THREE.Vector3();
    const camRight = new THREE.Vector3();

    const clock = new THREE.Clock();
    let hudAccum = 0;
    let saveAccum = 0;
    let timeLightAccum = 0;
    let stridePhase = 0;
    let lastNearbyId = '';
    let lastZoneName = '';

    const scheduleAfterDraw = (cb: () => void) => {
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(cb);
        return;
      }
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          if (!sync) {
            fenceTimer = window.setTimeout(cb, 80);
            return;
          }
          const status = gl.clientWaitSync(sync, 0, 0);
          if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
            gl.deleteSync(sync);
            fenceTimer = window.setTimeout(cb, 40);
          } else {
            fenceTimer = window.setTimeout(poll, 16);
          }
        };
        fenceTimer = window.setTimeout(poll, 16);
      } else {
        fenceTimer = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      // Advance authoritative world clock smoothly (1 game minute per real ~1.25s)
      if (!isClockPausedRef.current) {
        clockMinutesRef.current = (clockMinutesRef.current + dt * 0.8) % 1440;
      }

      const snap = computeWorldTimeSnapshot(clockMinutesRef.current);
      timeLightAccum += dt;
      if (timeLightAccum >= 0.4) {
        timeLightAccum = 0;
        district.setWorldTime(clockMinutesRef.current, scene);
      }

      // Compute combined joystick + keyboard input vector
      let inX = joyVecRef.current.x;
      let inY = joyVecRef.current.y; // positive = forward
      const keys = keysRef.current;
      if (keys['KeyA'] || keys['ArrowLeft']) inX -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) inX += 1;
      if (keys['KeyW'] || keys['ArrowUp']) inY += 1;
      if (keys['KeyS'] || keys['ArrowDown']) inY -= 1;

      const rawMag = Math.hypot(inX, inY);
      const clampedMag = Math.min(1, rawMag);
      if (rawMag > 1e-3) {
        inX /= rawMag;
        inY /= rawMag;
      }

      const wantsSprint =
        Boolean(keys['ShiftLeft'] || keys['ShiftRight']) ||
        runToggleRef.current ||
        clampedMag > 0.78;
      const moveMaxSpeed = wantsSprint ? 6.2 : 3.2;

      // Stand up automatically if player moves joystick while seated
      if (sittingBenchRef.current && clampedMag > 0.22) {
        sittingBenchRef.current = null;
        setIsSitting(false);
      }

      // Camera-basis movement (forward = away from camera yaw)
      const activeV = activeVariantRef.current;
      const compV: OfficialModelVariant = activeV === 'woman' ? 'man' : 'woman';
      const activeChar = charsRef.current[activeV];
      const compChar = charsRef.current[compV];

      let speed = 0;
      if (!sittingBenchRef.current) {
        camForward.set(-Math.sin(camYawRef.current), 0, -Math.cos(camYawRef.current));
        camRight.set(Math.cos(camYawRef.current), 0, -Math.sin(camYawRef.current));
        const targetVx = (camRight.x * inX + camForward.x * inY) * moveMaxSpeed * clampedMag;
        const targetVz = (camRight.z * inX + camForward.z * inY) * moveMaxSpeed * clampedMag;

        velRef.current.x = THREE.MathUtils.damp(velRef.current.x, targetVx, clampedMag > 0.05 ? 10 : 12, dt);
        velRef.current.z = THREE.MathUtils.damp(velRef.current.z, targetVz, clampedMag > 0.05 ? 10 : 12, dt);
        speed = Math.hypot(velRef.current.x, velRef.current.z);

        const nextX = poseRef.current.x + velRef.current.x * dt;
        const nextZ = poseRef.current.z + velRef.current.z * dt;
        const resolved = district.resolvePlayerCollision(nextX, nextZ, 0.42);
        poseRef.current.x = resolved.x;
        poseRef.current.z = resolved.z;

        if (speed > 0.14) {
          const targetYaw = Math.atan2(velRef.current.x, velRef.current.z);
          const diff = wrapAngleRad(targetYaw - poseRef.current.yaw);
          poseRef.current.yaw += diff * Math.min(1, dt * 11.5);
        }
      } else {
        velRef.current.x = 0;
        velRef.current.z = 0;
      }

      // Position active player GLB (whole-body kinematic motion for unrigged GLB; mixer auto-used if rigged later)
      const pGroundY = groundHeightAt(poseRef.current.x, poseRef.current.z);
      if (activeChar) {
        if (activeChar.mixer) activeChar.mixer.update(dt);
        const root = activeChar.root;
        if (sittingBenchRef.current) {
          root.position.set(
            sittingBenchRef.current.x,
            pGroundY + (sittingBenchRef.current.seatY ?? 0.16),
            sittingBenchRef.current.z
          );
          root.rotation.y = sittingBenchRef.current.seatYaw ?? 0;
          root.rotation.x = THREE.MathUtils.damp(root.rotation.x, -0.06, 8, dt);
          root.rotation.z = THREE.MathUtils.damp(root.rotation.z, 0, 8, dt);
        } else if (speed > 0.18) {
          const strideRate = wantsSprint ? 12.2 : 8.2;
          stridePhase += dt * strideRate;
          const hop = Math.abs(Math.sin(stridePhase)) * (wantsSprint ? 0.058 : 0.032);
          const sway = Math.sin(stridePhase * 0.5) * (wantsSprint ? 0.038 : 0.022);
          const twist = Math.cos(stridePhase * 0.5) * (wantsSprint ? 0.095 : 0.055);
          root.position.set(poseRef.current.x, pGroundY + hop, poseRef.current.z);
          root.rotation.y = poseRef.current.yaw + twist;
          root.rotation.x = THREE.MathUtils.damp(root.rotation.x, wantsSprint ? 0.09 : 0.04, 10, dt);
          root.rotation.z = THREE.MathUtils.damp(root.rotation.z, sway, 12, dt);
        } else {
          root.position.set(poseRef.current.x, pGroundY, poseRef.current.z);
          root.rotation.y = poseRef.current.yaw + Math.sin(elapsed * 0.7) * 0.015;
          root.rotation.x = THREE.MathUtils.damp(root.rotation.x, 0, 8, dt);
          root.rotation.z = THREE.MathUtils.damp(root.rotation.z, Math.sin(elapsed * 1.1) * 0.008, 8, dt);
          root.scale.y = 1 + Math.sin(elapsed * 1.9) * 0.0038;
        }
      }
      const pShadow = shadowsRef.current[activeV];
      if (pShadow) {
        pShadow.position.set(poseRef.current.x, pGroundY + 0.015, poseRef.current.z);
      }

      // Position companion official GLB calmly on promenade
      const compHome = COMPANION_HOME_POS[compV];
      const compGroundY = groundHeightAt(compHome.x, compHome.z);
      if (compChar) {
        if (compChar.mixer) compChar.mixer.update(dt);
        compChar.root.position.set(compHome.x, compGroundY, compHome.z);
        compChar.root.rotation.y = compHome.yaw + Math.sin(elapsed * 0.65) * 0.05;
        compChar.root.scale.y = 1 + Math.sin(elapsed * 1.7 + 1.2) * 0.0035;
      }
      const cShadow = shadowsRef.current[compV];
      if (cShadow) {
        cShadow.position.set(compHome.x, compGroundY + 0.015, compHome.z);
      }

      // Update district traffic, lights, fountain & scheduled NPCs
      district.update(dt, elapsed, snap.legacyTimeOfDay, snap.lampFactor);
      district.updateShadowFocus(poseRef.current.x, poseRef.current.z);

      // Update spatial ambient audio near fountain
      if (audioRef.current?.isEnabled()) {
        const fDist = Math.hypot(
          poseRef.current.x - FOUNTAIN_POS.x,
          poseRef.current.z - FOUNTAIN_POS.y
        );
        audioRef.current.updateSpatial(fDist);
      }

      // Third-person damped follow camera + building collision pullback
      lookTarget.set(poseRef.current.x, pGroundY + 1.38, poseRef.current.z);
      const horiz = Math.cos(camPitchRef.current) * camDistRef.current;
      const vert = Math.sin(camPitchRef.current) * camDistRef.current;
      desiredCamPos.set(
        lookTarget.x + Math.sin(camYawRef.current) * horiz,
        lookTarget.y + vert,
        lookTarget.z + Math.cos(camYawRef.current) * horiz
      );
      district.clampCameraCollision(lookTarget, desiredCamPos, clampedCamPos);

      camCurrentTargetRef.current.lerp(lookTarget, Math.min(1, dt * 10));
      camCurrentPosRef.current.lerp(clampedCamPos, Math.min(1, dt * 8.5));
      camera.position.copy(camCurrentPosRef.current);
      camera.lookAt(camCurrentTargetRef.current);

      renderer.render(scene, camera);

      // Update HUD state gently (~4Hz) so React stays lightweight during 60fps 3D walking
      hudAccum += dt;
      if (hudAccum >= 0.22) {
        hudAccum = 0;
        const zone = district.getZoneAt(poseRef.current.x, poseRef.current.z);
        if (zone.name !== lastZoneName) {
          lastZoneName = zone.name;
          setHudZone(zone.name);
        }
        setHudClock(snap);
        setMapPlayerPos({ x: poseRef.current.x, z: poseRef.current.z });

        // Find nearest interactable (doors, benches, transit, companion, main NPCs)
        let best: InteractablePoint | null = null;
        let bestDist = Infinity;

        const consider = (pt: InteractablePoint) => {
          const d = Math.hypot(poseRef.current.x - pt.x, poseRef.current.z - pt.z);
          if (d <= pt.interactRadius && d < bestDist) {
            bestDist = d;
            best = pt;
          }
        };

        district.staticInteractables.forEach(consider);
        district.getNpcActors().forEach((n) => {
          if (!n.isMainCharacter) return;
          consider({
            id: `npc_${n.id}`,
            kind: 'npc',
            label: `Talk to ${n.name.split(' ')[1] || n.name}`,
            sublabel: n.koreanName,
            x: n.x,
            z: n.z,
            interactRadius: 2.75,
            npcId: n.id,
          });
        });
        consider({
          id: `companion_${compV}`,
          kind: 'companion',
          label: `Switch to ${compV === 'man' ? 'Male' : 'Female'}`,
          sublabel: 'Playable character',
          x: compHome.x,
          z: compHome.z,
          interactRadius: 2.5,
        });

        const nextId = best ? (best as InteractablePoint).id : '';
        if (nextId !== lastNearbyId) {
          lastNearbyId = nextId;
          setNearby(best);
        }
      }

      // Auto-persist pose & clock every 3.5 seconds gently
      saveAccum += dt;
      if (saveAccum >= 3.5) {
        saveAccum = 0;
        onPoseCommitRef.current(
          { ...poseRef.current },
          Math.floor(clockMinutesRef.current),
          snap.legacyTimeOfDay
        );
      }

      scheduleAfterDraw(tick);
    };

    scheduleAfterDraw(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(fenceTimer);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);

      (['woman', 'man'] as OfficialModelVariant[]).forEach((v) => {
        const loaded = charsRef.current[v];
        if (loaded) {
          scene.remove(loaded.root);
          loaded.dispose();
          charsRef.current[v] = null;
        }
        const sh = shadowsRef.current[v];
        if (sh) {
          scene.remove(sh);
          (sh.material as THREE.Material).dispose();
          shadowsRef.current[v] = null;
        }
      });
      contactGeo.dispose();
      district.dispose();
      envTarget.dispose();
      renderer.dispose();
      districtRef.current = null;
      sceneRef.current = null;
    };
  }, []);

  const handleInteract = useCallback(() => {
    if (isSitting) {
      sittingBenchRef.current = null;
      setIsSitting(false);
      return;
    }
    if (!nearby) return;
    audioRef.current?.playSoftChime();

    if (nearby.kind === 'bench') {
      sittingBenchRef.current = nearby;
      setIsSitting(true);
      return;
    }
    if (nearby.kind === 'companion') {
      const nextV: OfficialModelVariant = activeVariant === 'woman' ? 'man' : 'woman';
      onUpdatePlayer({
        baseModel3D: nextV,
        presentation: nextV === 'man' ? 'masculine' : 'feminine',
        outfit3D: getDefaultOutfit3D(nextV),
      });
      return;
    }
    if (nearby.kind === 'npc' && nearby.npcId) {
      const npc = MAIN_CHARACTERS.find((c) => c.id === nearby.npcId);
      if (npc) onTalkNpc(npc);
      return;
    }
    if ((nearby.kind === 'building' || nearby.kind === 'transit') && nearby.locationId) {
      onPoseCommit(
        { ...poseRef.current },
        Math.floor(clockMinutesRef.current),
        computeWorldTimeSnapshot(clockMinutesRef.current).legacyTimeOfDay
      );
      onEnterLocation(nearby.locationId);
    }
  }, [isSitting, nearby, activeVariant, onUpdatePlayer, onTalkNpc, onEnterLocation, onPoseCommit]);

  const handleQuickTravel = (zoneId: string) => {
    const zone = DISTRICT_ZONES.find((z) => z.id === zoneId);
    if (!zone) return;
    sittingBenchRef.current = null;
    setIsSitting(false);
    poseRef.current = { x: zone.entryX, z: zone.entryZ, yaw: zone.entryYaw };
    velRef.current = { x: 0, z: 0 };
    camCurrentTargetRef.current.set(zone.entryX, 1.38, zone.entryZ);
    camYawRef.current = zone.entryYaw + Math.PI;
    setOpenDrawer('none');
    audioRef.current?.playSoftChime();
  };

  const handleAdvanceHour = () => {
    clockMinutesRef.current = (clockMinutesRef.current + 180) % 1440;
    const snap = computeWorldTimeSnapshot(clockMinutesRef.current);
    if (sceneRef.current && districtRef.current) {
      districtRef.current.setWorldTime(clockMinutesRef.current, sceneRef.current);
    }
    setHudClock(snap);
    onPoseCommit({ ...poseRef.current }, Math.floor(clockMinutesRef.current), snap.legacyTimeOfDay);
  };

  const handleSwitchVariant = (nextV: OfficialModelVariant) => {
    if (nextV === activeVariant) return;
    onUpdatePlayer({
      baseModel3D: nextV,
      presentation: nextV === 'man' ? 'masculine' : 'feminine',
      outfit3D: getDefaultOutfit3D(nextV),
    });
  };

  const handleUpdateOutfit3D = (patch: Partial<Outfit3DSelection>) => {
    onUpdatePlayer({
      outfit3D: {
        ...outfitSelection,
        ...patch,
      },
    });
  };

  const bothLoading = loadStatus.woman === 'loading' || loadStatus.man === 'loading';
  const loadPct = Math.round((loadStatus.womanPct + loadStatus.manPct) / 2);

  return (
    <div
      ref={rootRef}
      data-testid="seoul-world-3d"
      data-player-x={mapPlayerPos.x.toFixed(2)}
      data-player-z={mapPlayerPos.z.toFixed(2)}
      data-active-variant={activeVariant}
      data-woman-loaded={loadStatus.woman}
      data-man-loaded={loadStatus.man}
      data-world-time={hudClock.formatted}
      data-nearby-id={nearby?.id ?? ''}
      data-zone={hudZone}
      className="relative w-full h-full overflow-hidden bg-[#C7DFF5] dark:bg-[#141E30] select-none"
    >
      {/* Isolated Full-Bleed WebGL Canvas Host */}
      <div ref={canvasHostRef} className="absolute inset-0 w-full h-full" />

      {/* Loading Indicator (solid surface — no backdrop-blur over WebGL) */}
      {bothLoading && !contextError && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full bg-white/95 dark:bg-[#161922]/95 border border-black/10 dark:border-white/15 shadow-sm inline-flex items-center gap-2 text-[12px] font-semibold text-[#111827] dark:text-white">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0A84FF]" />
          <span>Loading 3D characters {loadPct > 0 && loadPct < 100 ? `${loadPct}%` : ''}</span>
        </div>
      )}

      {contextError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#141E30]/90">
          <div className="max-w-xs rounded-2xl bg-white dark:bg-[#1C1F2A] p-4 text-center shadow-lg border border-black/10 dark:border-white/15">
            <p className="text-sm font-semibold text-[#111827] dark:text-white">{contextError}</p>
          </div>
        </div>
      )}

      {/* Minimal Top HUD (enmmoe #0A84FF blue + solid neutral surfaces, zero blur) */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 z-20 pt-safe px-3 pt-2 flex items-start justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2 min-w-0">
          <BackButton tone="overlay" id="game-modal-back-btn" onClick={onClose} />
          <div className="min-w-0 px-2.5 py-1.5 rounded-xl bg-white/92 dark:bg-[#141822]/92 border border-black/10 dark:border-white/15 shadow-sm">
            <div className="text-[11px] font-bold leading-tight text-[#111827] dark:text-white truncate">
              Day {day} · {hudClock.formatted}
            </div>
            <div className="text-[10px] font-medium leading-tight text-[#526072] dark:text-[#9AA8BE] truncate">
              {hudZone}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <div className="px-2.5 py-1.5 rounded-xl bg-white/92 dark:bg-[#141822]/92 border border-black/10 dark:border-white/15 shadow-sm inline-flex items-center gap-1 text-[11px] font-bold tabular-nums text-[#111827] dark:text-white">
            <Wallet className="w-3.5 h-3.5 text-[#0A84FF]" />
            <span>₩{money.toLocaleString()}</span>
          </div>
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute ambient audio' : 'Enable ambient audio'}
            className="w-9 h-9 rounded-xl bg-white/92 dark:bg-[#141822]/92 border border-black/10 dark:border-white/15 shadow-sm flex items-center justify-center text-[#111827] dark:text-white cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-[#0A84FF]" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleAdvanceHour}
            aria-label={t('advance_time_3h', 'Advance time by 3 hours')}
            title={t('advance_time_3h_short', 'Advance time (+3h)')}
            className="w-9 h-9 rounded-xl bg-white/92 dark:bg-[#141822]/92 border border-black/10 dark:border-white/15 shadow-sm flex items-center justify-center text-[#111827] dark:text-white cursor-pointer"
          >
            <Clock className="w-4 h-4 text-[#0A84FF]" />
          </button>
        </div>
      </div>

      {/* Bottom Controls Layer */}
      <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-20 pb-safe px-3 pb-3 flex items-end justify-between gap-2">
        {/* Left: Real Analog Joystick + Compact Sprint Toggle */}
        <div className="pointer-events-auto flex items-end gap-2">
          <AnalogJoystick
            onChange={(vec) => {
              joyVecRef.current = vec;
            }}
          />
          <button
            type="button"
            onClick={() => setRunMode((r) => !r)}
            aria-label={runMode ? 'Switch to walk' : 'Switch to run'}
            className={`w-10 h-10 mb-1 rounded-full border shadow-sm flex items-center justify-center cursor-pointer transition-colors ${
              runMode
                ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                : 'bg-white/92 dark:bg-[#141822]/92 border-black/10 dark:border-white/15 text-[#111827] dark:text-white'
            }`}
          >
            <Footprints className="w-4 h-4" />
          </button>
        </div>

        {/* Center: Contextual Interact Prompt ONLY when near a door, bench, NPC, or companion */}
        <div className="pointer-events-auto flex flex-col items-center mb-1 min-w-0">
          {(isSitting || nearby) && (
            <button
              type="button"
              onClick={handleInteract}
              data-testid="world-interact-btn"
              className="px-4 py-2.5 rounded-2xl bg-[#0A84FF] hover:bg-[#0070E0] active:scale-95 transition-transform text-white font-semibold text-[13px] shadow-md whitespace-nowrap cursor-pointer border border-white/20"
            >
              {isSitting ? 'Stand Up' : nearby?.label}
            </button>
          )}
        </div>

        {/* Right: Minimal Action Dock */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setClockPaused((p) => !p)}
              aria-label={clockPaused ? 'Resume clock' : 'Pause clock'}
              className="w-9 h-9 rounded-xl bg-white/92 dark:bg-[#141822]/92 border border-black/10 dark:border-white/15 shadow-sm flex items-center justify-center text-[#111827] dark:text-white cursor-pointer"
            >
              {clockPaused ? <Play className="w-4 h-4 text-[#0A84FF]" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                camDistRef.current = THREE.MathUtils.clamp(camDistRef.current - 1.2, 3.2, 9.6);
              }}
              aria-label={t('zoom_camera_in', 'Zoom camera in')}
              className="w-9 h-9 rounded-xl bg-white/92 dark:bg-[#141822]/92 border border-black/10 dark:border-white/15 shadow-sm flex items-center justify-center text-[#111827] dark:text-white cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                camDistRef.current = THREE.MathUtils.clamp(camDistRef.current + 1.2, 3.2, 9.6);
              }}
              aria-label={t('zoom_camera_out', 'Zoom camera out')}
              className="w-9 h-9 rounded-xl bg-white/92 dark:bg-[#141822]/92 border border-black/10 dark:border-white/15 shadow-sm flex items-center justify-center text-[#111827] dark:text-white cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                camYawRef.current = poseRef.current.yaw + Math.PI;
                camPitchRef.current = 0.32;
                camDistRef.current = 5.8;
              }}
              aria-label={t('reset_camera', 'Reset camera')}
              className="w-9 h-9 rounded-xl bg-white/92 dark:bg-[#141822]/92 border border-black/10 dark:border-white/15 shadow-sm flex items-center justify-center text-[#111827] dark:text-white cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOpenDrawer(openDrawer === 'wardrobe' ? 'none' : 'wardrobe')}
              aria-label={t('wardrobe_and_switch', 'Wardrobe and Character Switch')}
              className={`w-10 h-10 rounded-xl border shadow-sm flex items-center justify-center cursor-pointer ${
                openDrawer === 'wardrobe'
                  ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                  : 'bg-white/92 dark:bg-[#141822]/92 border-black/10 dark:border-white/15 text-[#111827] dark:text-white'
              }`}
            >
              <Shirt className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setOpenDrawer(openDrawer === 'map' ? 'none' : 'map')}
              aria-label={t('district_map', 'District map')}
              className={`w-10 h-10 rounded-xl border shadow-sm flex items-center justify-center cursor-pointer ${
                openDrawer === 'map'
                  ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                  : 'bg-white/92 dark:bg-[#141822]/92 border-black/10 dark:border-white/15 text-[#111827] dark:text-white'
              }`}
            >
              <MapIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenStudio}
              aria-label={t('photo_studio', 'Photo Studio')}
              className="w-10 h-10 rounded-xl bg-white/92 dark:bg-[#141822]/92 border border-black/10 dark:border-white/15 shadow-sm flex items-center justify-center text-[#111827] dark:text-white cursor-pointer"
            >
              <Camera className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenBonds}
              aria-label={t('relationships_and_journal', 'Relationships and Journal')}
              className="w-10 h-10 rounded-xl bg-white/92 dark:bg-[#141822]/92 border border-black/10 dark:border-white/15 shadow-sm flex items-center justify-center text-[#111827] dark:text-white cursor-pointer"
            >
              <Heart className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Compact 3D Wardrobe & Character Switch Drawer (solid surface, zero blur) */}
      {openDrawer === 'wardrobe' && (
        <div className="absolute inset-x-0 bottom-0 z-30 pb-safe px-3 pb-3 max-w-md ml-auto">
          <div className="rounded-2xl bg-white/96 dark:bg-[#141822]/96 border border-black/10 dark:border-white/15 shadow-xl p-3.5 text-[#111827] dark:text-white">
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Users className="w-4 h-4 text-[#0A84FF]" />
                <span>{t('character_and_3d_outfit', 'Character & 3D Outfit')}</span>
              </div>
              <button
                type="button"
                onClick={() => setOpenDrawer('none')}
                className="w-7 h-7 rounded-lg bg-black/5 dark:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Official GLB Variant Switch */}
            <div className="grid grid-cols-2 gap-1.5 mb-2.5">
              {(['woman', 'man'] as OfficialModelVariant[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => handleSwitchVariant(v)}
                  className={`py-2 rounded-xl text-xs font-semibold cursor-pointer border transition-colors ${
                    activeVariant === v
                      ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                      : 'bg-black/[0.04] dark:bg-white/[0.06] border-transparent text-[#111827] dark:text-white'
                  }`}
                >
                  {v === 'woman' ? 'Female (GLB)' : 'Male (GLB)'}
                </button>
              ))}
            </div>

            {/* Category Tabs */}
            <div className="grid grid-cols-4 gap-1 mb-2.5">
              {(['preset', 'top', 'bottom', 'shoes'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setWardrobeTab(t)}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                    wardrobeTab === t
                      ? 'bg-[#0A84FF]/14 text-[#0A84FF]'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {/* Options Grid */}
            <div className="max-h-40 overflow-y-auto grid grid-cols-2 gap-1.5 pr-0.5">
              {wardrobeTab === 'preset' &&
                getOutfitsForVariant(activeVariant).map((p) => {
                  const selected = outfitSelection.presetId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        handleUpdateOutfit3D({
                          presetId: p.id,
                          topId: p.topId,
                          bottomId: p.bottomId,
                          shoesId: p.shoesId,
                        })
                      }
                      className={`px-2.5 py-2 rounded-xl text-left border text-[11px] font-semibold flex items-center gap-2 cursor-pointer ${
                        selected
                          ? 'border-[#0A84FF] bg-[#0A84FF]/10 text-[#0A84FF]'
                          : 'border-black/8 dark:border-white/10'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                        style={{ backgroundColor: p.swatchPrimary }}
                      />
                      <span className="truncate">{p.name}</span>
                    </button>
                  );
                })}
              {wardrobeTab === 'top' &&
                getTopsForVariant(activeVariant).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleUpdateOutfit3D({ presetId: undefined, topId: g.id })}
                    className={`px-2.5 py-2 rounded-xl text-left border text-[11px] font-semibold flex items-center gap-2 cursor-pointer ${
                      outfitSelection.topId === g.id
                        ? 'border-[#0A84FF] bg-[#0A84FF]/10 text-[#0A84FF]'
                        : 'border-black/8 dark:border-white/10'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: g.color }}
                    />
                    <span className="truncate">{g.name}</span>
                  </button>
                ))}
              {wardrobeTab === 'bottom' &&
                getBottomsForVariant(activeVariant).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleUpdateOutfit3D({ presetId: undefined, bottomId: g.id })}
                    className={`px-2.5 py-2 rounded-xl text-left border text-[11px] font-semibold flex items-center gap-2 cursor-pointer ${
                      outfitSelection.bottomId === g.id
                        ? 'border-[#0A84FF] bg-[#0A84FF]/10 text-[#0A84FF]'
                        : 'border-black/8 dark:border-white/10'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: g.color }}
                    />
                    <span className="truncate">{g.name}</span>
                  </button>
                ))}
              {wardrobeTab === 'shoes' &&
                getShoesForVariant(activeVariant).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleUpdateOutfit3D({ presetId: undefined, shoesId: g.id })}
                    className={`px-2.5 py-2 rounded-xl text-left border text-[11px] font-semibold flex items-center gap-2 cursor-pointer ${
                      outfitSelection.shoesId === g.id
                        ? 'border-[#0A84FF] bg-[#0A84FF]/10 text-[#0A84FF]'
                        : 'border-black/8 dark:border-white/10'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: g.color }}
                    />
                    <span className="truncate">{g.name}</span>
                  </button>
                ))}
            </div>
            <p className="mt-2 text-[10px] text-[#64748B] dark:text-[#94A3B8]">
              Original static GLB scans use whole-body motion until rigged copies are attached.
            </p>
          </div>
        </div>
      )}

      {/* Compact District Map & Quick Travel Drawer */}
      {openDrawer === 'map' && (
        <div className="absolute inset-x-0 bottom-0 z-30 pb-safe px-3 pb-3 max-w-md ml-auto">
          <div className="rounded-2xl bg-white/96 dark:bg-[#141822]/96 border border-black/10 dark:border-white/15 shadow-xl p-3.5 text-[#111827] dark:text-white">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-bold">{t('seongsu_district_map', 'Seongsu District Map')}</span>
              <button
                type="button"
                onClick={() => setOpenDrawer('none')}
                className="w-7 h-7 rounded-lg bg-black/5 dark:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live top-down schematic radar */}
            <div className="relative h-36 rounded-xl bg-[#E8EEF5] dark:bg-[#1C2332] border border-black/8 dark:border-white/10 overflow-hidden mb-2.5">
              {/* E-W & N-S Roads */}
              <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-4 bg-[#454D59]" />
              <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-3.5 bg-[#454D59]" />
              {/* Park block */}
              <div
                className="absolute bg-[#6D9B5F]/75 rounded-sm"
                style={{ left: '72%', top: '57%', width: '22%', height: '30%' }}
              />
              {/* Zone markers */}
              {DISTRICT_ZONES.filter((z) => z.id !== 'seongsu_promenade').map((z) => {
                const lx = ((z.entryX + WORLD_BOUND_RADIUS) / (WORLD_BOUND_RADIUS * 2)) * 100;
                const lz = ((z.entryZ + WORLD_BOUND_RADIUS) / (WORLD_BOUND_RADIUS * 2)) * 100;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => handleQuickTravel(z.id)}
                    title={z.name}
                    style={{ left: `${lx}%`, top: `${lz}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white border-2 border-[#0A84FF] shadow-sm cursor-pointer"
                  />
                );
              })}
              {/* Live player arrow/dot */}
              <div
                style={{
                  left: `${((mapPlayerPos.x + WORLD_BOUND_RADIUS) / (WORLD_BOUND_RADIUS * 2)) * 100}%`,
                  top: `${((mapPlayerPos.z + WORLD_BOUND_RADIUS) / (WORLD_BOUND_RADIUS * 2)) * 100}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-[#0A84FF] border-2 border-white shadow-md"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
              {DISTRICT_ZONES.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => handleQuickTravel(z.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-left border text-[11px] font-semibold truncate cursor-pointer ${
                    hudZone === z.name
                      ? 'border-[#0A84FF] bg-[#0A84FF]/10 text-[#0A84FF]'
                      : 'border-black/8 dark:border-white/10'
                  }`}
                >
                  {z.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
