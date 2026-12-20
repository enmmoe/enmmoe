import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  getDefaultOutfit3D,
  normalizeOutfit3DForVariant,
} from '../../character3d/clothingCatalog3D';
import { applyOutfit3DToCharacter } from '../../character3d/clothingFitter';
import {
  LoadedGlbCharacter,
  loadOfficialGlbCharacter,
} from '../../character3d/glbLoader';
import {
  OFFICIAL_3D_MODELS,
  OfficialModelVariant,
} from '../../character3d/officialModels';
import { getContactShadowTexture } from '../../character3d/textures';
import {
  PlazaWorldHandle,
  WorldObstacle,
  createPlazaWorld,
} from '../../character3d/worldEnvironment';
import { resolvePlayer3DModelId } from '../saveSystem';
import { PlayerCharacter, TimeOfDay } from '../types';
import { AnalogJoystick, AnalogJoystickVector } from './AnalogJoystick';

export interface CharacterCustomizerViewProps {
  player: PlayerCharacter;
  timeOfDay?: TimeOfDay;
  onSavePlayer: (updated: PlayerCharacter, silent?: boolean) => void;
  onBackToCity?: () => void;
}

interface CharacterRuntimeState {
  variant: OfficialModelVariant;
  entityGroup: THREE.Group;
  selectionRing: THREE.Mesh;
  loaded: LoadedGlbCharacter | null;
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  stridePhase: number;
}

const WORLD_RADIUS = 22;
const CHARACTER_COLLISION_RADIUS = 0.34;
const MAX_WALK_SPEED = 3.2;

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const rendererName = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof rendererName === 'string') {
        return /swiftshader|llvmpipe|softpipe|mesa offscreen|angle.*swiftshader/i.test(
          rendererName
        );
      }
    }
  } catch {
    // ignore
  }
  return false;
}

function dampAngle(
  current: number,
  target: number,
  lambda: number,
  dt: number
): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function resolveCircleCollisions(
  state: CharacterRuntimeState,
  other: CharacterRuntimeState,
  obstacles: WorldObstacle[]
): void {
  // Static architectural & tree obstacles
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const minSep = obs.radius + CHARACTER_COLLISION_RADIUS;
    const dx = state.x - obs.x;
    const dz = state.z - obs.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < minSep * minSep && distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const push = minSep - dist;
      state.x += (dx / dist) * push;
      state.z += (dz / dist) * push;
    }
  }

  // Keep both characters smoothly separated without clipping into each other
  const charSep = CHARACTER_COLLISION_RADIUS * 2.15;
  const cdx = state.x - other.x;
  const cdz = state.z - other.z;
  const cDistSq = cdx * cdx + cdz * cdz;
  if (cDistSq < charSep * charSep && cDistSq > 1e-6) {
    const cDist = Math.sqrt(cDistSq);
    const push = charSep - cDist;
    state.x += (cdx / cDist) * push;
    state.z += (cdz / cDist) * push;
  }

  // Keep inside walkable courtyard radius
  const radialSq = state.x * state.x + state.z * state.z;
  if (radialSq > WORLD_RADIUS * WORLD_RADIUS) {
    const r = Math.sqrt(radialSq);
    state.x = (state.x / r) * WORLD_RADIUS;
    state.z = (state.z / r) * WORLD_RADIUS;
  }
}

export const CharacterCustomizerView: React.FC<CharacterCustomizerViewProps> = ({
  player,
  onSavePlayer,
}) => {
  const activeVariant: OfficialModelVariant = resolvePlayer3DModelId(player);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  const playerRef = useRef(player);
  playerRef.current = player;
  const activeVariantRef = useRef<OfficialModelVariant>(activeVariant);
  activeVariantRef.current = activeVariant;
  const onSavePlayerRef = useRef(onSavePlayer);
  onSavePlayerRef.current = onSavePlayer;

  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : false
  );
  const [loadedMap, setLoadedMap] = useState<Record<OfficialModelVariant, boolean>>({
    woman: false,
    man: false,
  });

  // Live joystick input vector (zero React re-renders during drag)
  const joystickRef = useRef<AnalogJoystickVector>({
    x: 0,
    y: 0,
    magnitude: 0,
    active: false,
  });

  const handleJoystickChange = useCallback((vec: AnalogJoystickVector) => {
    joystickRef.current = vec;
  }, []);

  const worldRef = useRef<PlazaWorldHandle | null>(null);
  const charsRef = useRef<Record<OfficialModelVariant, CharacterRuntimeState> | null>(
    null
  );

  // Sync theme reactively if user toggles Light <-> Dark mode
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const htmlEl = document.documentElement;
    const sync = () => setIsDarkTheme(htmlEl.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(htmlEl, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    worldRef.current?.setTheme(isDarkTheme);
  }, [isDarkTheme]);

  // Keep saved 3D outfit synced onto the selected character without rebuilding WebGL
  useEffect(() => {
    const chars = charsRef.current;
    if (!chars) return;
    const target = chars[activeVariant];
    if (target?.loaded) {
      applyOutfit3DToCharacter({
        clothingGroup: target.loaded.clothingGroup,
        modelRoot: target.loaded.modelRoot,
        variant: activeVariant,
        outfit: normalizeOutfit3DForVariant(player.outfit3D, activeVariant),
      });
    }
    chars.woman.selectionRing.visible = activeVariant === 'woman';
    chars.man.selectionRing.visible = activeVariant === 'man';
  }, [activeVariant, player.outfit3D]);

  // Initialize single immersive 3D world with both Man & Woman GLBs + camera follow
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let disposed = false;
    let frameHandle = 0;
    let timeoutHandle: number | null = null;

    const width = Math.max(host.clientWidth, 240);
    const height = Math.max(host.clientHeight, 260);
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
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const maxAnisotropy = isSoftwareGl
      ? 1
      : Math.min(isMobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
    const maxTextureSize = Math.min(
      renderer.capabilities.maxTextureSize || 4096,
      isSoftwareGl ? 1024 : 4096
    );

    const world = createPlazaWorld({
      scene,
      isDarkTheme:
        typeof document !== 'undefined' &&
        document.documentElement.classList.contains('dark'),
      shadowsEnabled: renderer.shadowMap.enabled,
      anisotropy: maxAnisotropy,
    });
    worldRef.current = world;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);

    // Build shared floor elements (contact shadows + subtle blue active indicator ring)
    const contactGeo = new THREE.PlaneGeometry(0.98, 0.76);
    contactGeo.rotateX(-Math.PI / 2);
    const contactMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });

    const ringGeo = new THREE.RingGeometry(0.36, 0.43, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x0a84ff,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const initialActive = activeVariantRef.current;
    const initialCompanion: OfficialModelVariant =
      initialActive === 'man' ? 'woman' : 'man';

    const makeCharState = (
      variant: OfficialModelVariant,
      x: number,
      z: number,
      yaw: number
    ): CharacterRuntimeState => {
      const entityGroup = new THREE.Group();
      entityGroup.name = `world_character_${variant}`;
      entityGroup.userData.variant = variant;
      entityGroup.position.set(x, 0, z);

      const shadowMesh = new THREE.Mesh(contactGeo, contactMat);
      shadowMesh.position.y = 0.006;
      entityGroup.add(shadowMesh);

      const selectionRing = new THREE.Mesh(ringGeo, ringMat);
      selectionRing.position.y = 0.011;
      selectionRing.visible = variant === initialActive;
      entityGroup.add(selectionRing);

      scene.add(entityGroup);

      return {
        variant,
        entityGroup,
        selectionRing,
        loaded: null,
        x,
        z,
        yaw,
        vx: 0,
        vz: 0,
        stridePhase: 0,
      };
    };

    // Place both Woman and Man cleanly inside even narrow 360px portrait viewports on load
    const charStates: Record<OfficialModelVariant, CharacterRuntimeState> = {
      [initialActive]: makeCharState(initialActive, -0.34, 0.5, Math.PI * 0.9),
      [initialCompanion]: makeCharState(
        initialCompanion,
        0.38,
        -1.55,
        -0.28
      ),
    } as Record<OfficialModelVariant, CharacterRuntimeState>;
    charsRef.current = charStates;

    // Third-person camera follow state + multi-touch orbit drag
    let camYaw = 0.12;
    let camPitch = 0.21;
    let camDistance = width / height < 0.85 ? 5.35 : 4.25;

    const activeInit = charStates[initialActive];
    const smoothLook = new THREE.Vector3(
      activeInit.x,
      OFFICIAL_3D_MODELS[initialActive].heightMeters * 0.56,
      activeInit.z
    );
    camera.position.set(
      smoothLook.x + Math.sin(camYaw) * Math.cos(camPitch) * camDistance,
      smoothLook.y + Math.sin(camPitch) * camDistance,
      smoothLook.z + Math.cos(camYaw) * Math.cos(camPitch) * camDistance
    );
    camera.lookAt(smoothLook);

    // Pre-allocated scratch vectors for zero per-frame GC allocations
    const raycaster = new THREE.Raycaster();
    const ndcPointer = new THREE.Vector2();
    const tapTargets = [charStates.woman.entityGroup, charStates.man.entityGroup];

    // Touch/mouse orbit + tap-to-switch-character on canvas (never captures joystick touches)
    let dragPointerId: number | null = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragLastX = 0;
    let dragLastY = 0;
    let dragMoved = 0;
    let dragStartMs = 0;

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (dragPointerId !== null) return;
      dragPointerId = e.pointerId;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      dragMoved = 0;
      dragStartMs = performance.now();
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return;
      const dx = e.clientX - dragLastX;
      const dy = e.clientY - dragLastY;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      dragMoved += Math.hypot(dx, dy);

      camYaw -= dx * 0.0065;
      camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0045, 0.12, 0.72);
    };

    const onCanvasPointerUp = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return;
      dragPointerId = null;
      try {
        if (renderer.domElement.hasPointerCapture(e.pointerId)) {
          renderer.domElement.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }

      const elapsedMs = performance.now() - dragStartMs;
      if (dragMoved < 8 && elapsedMs < 380) {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          ndcPointer.set(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1
          );
          raycaster.setFromCamera(ndcPointer, camera);
          const hits = raycaster.intersectObjects(tapTargets, true);
          for (let i = 0; i < hits.length; i++) {
            let cur: THREE.Object3D | null = hits[i].object;
            while (cur && !cur.userData?.variant) {
              cur = cur.parent;
            }
            const hitVariant = cur?.userData?.variant as
              | OfficialModelVariant
              | undefined;
            if (hitVariant && hitVariant !== activeVariantRef.current) {
              const latestPlayer = playerRef.current;
              const nextOutfit = normalizeOutfit3DForVariant(
                latestPlayer.outfit3D,
                hitVariant
              );
              onSavePlayerRef.current(
                {
                  ...latestPlayer,
                  baseModel3D: hitVariant,
                  presentation: hitVariant === 'man' ? 'masculine' : 'feminine',
                  outfit3D: nextOutfit,
                  updatedAt: Date.now(),
                },
                true
              );
              break;
            }
          }
        }
      }
      void dragStartX;
      void dragStartY;
    };

    const onCanvasWheel = (e: WheelEvent) => {
      e.preventDefault();
      camDistance = THREE.MathUtils.clamp(camDistance + e.deltaY * 0.0035, 2.5, 7.2);
    };

    renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
    renderer.domElement.addEventListener('pointermove', onCanvasPointerMove);
    renderer.domElement.addEventListener('pointerup', onCanvasPointerUp);
    renderer.domElement.addEventListener('pointercancel', onCanvasPointerUp);
    renderer.domElement.addEventListener('wheel', onCanvasWheel, { passive: false });

    // Load BOTH official GLB characters into the shared 3D world
    (['woman', 'man'] as OfficialModelVariant[]).forEach((variant) => {
      loadOfficialGlbCharacter(variant, {
        maxAnisotropy,
        maxTextureSize,
      })
        .then((loaded) => {
          if (disposed) {
            loaded.dispose();
            return;
          }
          const runtime = charStates[variant];
          const isCurrentActive = variant === activeVariantRef.current;
          const fittedOutfit = isCurrentActive
            ? normalizeOutfit3DForVariant(playerRef.current.outfit3D, variant)
            : getDefaultOutfit3D(variant);

          applyOutfit3DToCharacter({
            clothingGroup: loaded.clothingGroup,
            modelRoot: loaded.modelRoot,
            variant,
            outfit: fittedOutfit,
          });

          loaded.root.rotation.order = 'YXZ';
          loaded.root.rotation.y = runtime.yaw;
          runtime.loaded = loaded;
          runtime.entityGroup.add(loaded.root);

          setLoadedMap((prev) => ({ ...prev, [variant]: true }));
        })
        .catch((err) => {
          console.error(`Failed loading ${variant} GLB in 3D world:`, err);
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

    const clock = new THREE.Clock();

    const scheduleNext = (fn: () => void) => {
      if (isSoftwareGl) {
        frameHandle = requestAnimationFrame(() => {
          if (disposed) return;
          timeoutHandle = window.setTimeout(fn, 0);
        });
      } else {
        frameHandle = requestAnimationFrame(fn);
      }
    };

    const tick = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.hidden) {
        scheduleNext(tick);
        return;
      }

      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      const curVariant = activeVariantRef.current;
      const companionVariant: OfficialModelVariant =
        curVariant === 'man' ? 'woman' : 'man';
      const active = charStates[curVariant];
      const companion = charStates[companionVariant];

      // 1) Update controlled character velocity & yaw from analog joystick
      const joy = joystickRef.current;
      const hasInput = joy.magnitude > 0.01;
      if (hasInput) {
        const fwdX = -Math.sin(camYaw);
        const fwdZ = -Math.cos(camYaw);
        const rightX = Math.cos(camYaw);
        const rightZ = -Math.sin(camYaw);

        const moveX = fwdX * joy.y + rightX * joy.x;
        const moveZ = fwdZ * joy.y + rightZ * joy.x;
        const moveLen = Math.hypot(moveX, moveZ);

        if (moveLen > 0.0001) {
          const dirX = moveX / moveLen;
          const dirZ = moveZ / moveLen;
          const desiredVx = dirX * MAX_WALK_SPEED * joy.magnitude;
          const desiredVz = dirZ * MAX_WALK_SPEED * joy.magnitude;
          active.vx = THREE.MathUtils.damp(active.vx, desiredVx, 11, dt);
          active.vz = THREE.MathUtils.damp(active.vz, desiredVz, 11, dt);

          const targetYaw = Math.atan2(dirX, dirZ);
          active.yaw = dampAngle(active.yaw, targetYaw, 10.5, dt);
        }
      } else {
        active.vx = THREE.MathUtils.damp(active.vx, 0, 15, dt);
        active.vz = THREE.MathUtils.damp(active.vz, 0, 15, dt);
        if (Math.hypot(active.vx, active.vz) < 0.012) {
          active.vx = 0;
          active.vz = 0;
        }
      }

      // Bring companion momentum smoothly to rest when inactive
      companion.vx = THREE.MathUtils.damp(companion.vx, 0, 14, dt);
      companion.vz = THREE.MathUtils.damp(companion.vz, 0, 14, dt);
      if (Math.hypot(companion.vx, companion.vz) < 0.01) {
        companion.vx = 0;
        companion.vz = 0;
      }

      // 2) Integrate horizontal positions & resolve collisions
      active.x += active.vx * dt;
      active.z += active.vz * dt;
      resolveCircleCollisions(active, companion, world.obstacles);
      active.entityGroup.position.set(active.x, 0, active.z);

      companion.x += companion.vx * dt;
      companion.z += companion.vz * dt;
      companion.entityGroup.position.set(companion.x, 0, companion.z);

      // 3) Animate both characters smoothly (whole-body gait / skeletal clips if rigged)
      const updateCharacterBody = (
        st: CharacterRuntimeState,
        isActiveChar: boolean
      ) => {
        if (!st.loaded) return;
        const { loaded } = st;
        if (loaded.mixer) loaded.mixer.update(dt);

        const speed = Math.hypot(st.vx, st.vz);
        const speedNorm = Math.min(1, speed / MAX_WALK_SPEED);
        const root = loaded.root;

        if (speedNorm > 0.04) {
          st.stridePhase += dt * (5.2 + speedNorm * 5.4);
          const hopY = Math.abs(Math.sin(st.stridePhase)) * 0.036 * speedNorm;
          const swayRoll = Math.sin(st.stridePhase * 0.5) * 0.028 * speedNorm;
          const hipYaw = Math.cos(st.stridePhase * 0.5) * 0.06 * speedNorm;
          const pitch = 0.055 * speedNorm;

          root.position.y = THREE.MathUtils.damp(root.position.y, hopY, 16, dt);
          root.rotation.y = st.yaw + hipYaw;
          root.rotation.x = THREE.MathUtils.damp(root.rotation.x, pitch, 12, dt);
          root.rotation.z = THREE.MathUtils.damp(root.rotation.z, swayRoll, 12, dt);
          root.scale.y = THREE.MathUtils.damp(root.scale.y, 1, 10, dt);
        } else {
          const breath = 1 + Math.sin(elapsed * 2.0 + (st.variant === 'man' ? 1.1 : 0)) * 0.004;
          const idleSway = Math.sin(elapsed * 1.1) * 0.008;
          root.position.y = THREE.MathUtils.damp(root.position.y, 0, 12, dt);
          root.rotation.y = st.yaw;
          root.rotation.x = THREE.MathUtils.damp(root.rotation.x, 0, 10, dt);
          root.rotation.z = THREE.MathUtils.damp(root.rotation.z, idleSway, 8, dt);
          root.scale.y = THREE.MathUtils.damp(root.scale.y, breath, 8, dt);
        }

        if (isActiveChar) {
          st.selectionRing.scale.setScalar(1 + Math.sin(elapsed * 3.2) * 0.035);
        }
      };

      updateCharacterBody(active, true);
      updateCharacterBody(companion, false);

      // 4) Smooth third-person camera follow keeping active character nicely framed
      const activeH =
        active.loaded?.dimensions.height ??
        OFFICIAL_3D_MODELS[curVariant].heightMeters;
      const targetLookX = active.x;
      const targetLookY = activeH * 0.56;
      const targetLookZ = active.z;

      smoothLook.x = THREE.MathUtils.damp(smoothLook.x, targetLookX, 8.5, dt);
      smoothLook.y = THREE.MathUtils.damp(smoothLook.y, targetLookY, 8.5, dt);
      smoothLook.z = THREE.MathUtils.damp(smoothLook.z, targetLookZ, 8.5, dt);

      const desiredCamX =
        smoothLook.x + Math.sin(camYaw) * Math.cos(camPitch) * camDistance;
      const desiredCamY = Math.max(
        0.5,
        smoothLook.y + Math.sin(camPitch) * camDistance
      );
      const desiredCamZ =
        smoothLook.z + Math.cos(camYaw) * Math.cos(camPitch) * camDistance;

      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        desiredCamX,
        10,
        dt
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        desiredCamY,
        10,
        dt
      );
      camera.position.z = THREE.MathUtils.damp(
        camera.position.z,
        desiredCamZ,
        10,
        dt
      );
      camera.lookAt(smoothLook);

      // Keep shadow frustum sharp around player
      world.updateShadowFocus(active.x, active.z);
      world.update(elapsed);

      renderer.render(scene, camera);

      // Expose non-visual coordinates cleanly on root data attributes for verification
      if (rootRef.current) {
        const ds = rootRef.current.dataset;
        ds.activeVariant = curVariant;
        ds.playerX = active.x.toFixed(3);
        ds.playerZ = active.z.toFixed(3);
        ds.playerYaw = active.yaw.toFixed(3);
        ds.camX = camera.position.x.toFixed(3);
        ds.camZ = camera.position.z.toFixed(3);
        ds.joyX = joy.x.toFixed(2);
        ds.joyY = joy.y.toFixed(2);
      }

      scheduleNext(tick);
    };

    scheduleNext(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameHandle);
      if (timeoutHandle !== null) clearTimeout(timeoutHandle);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
      renderer.domElement.removeEventListener('pointermove', onCanvasPointerMove);
      renderer.domElement.removeEventListener('pointerup', onCanvasPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onCanvasPointerUp);
      renderer.domElement.removeEventListener('wheel', onCanvasWheel);

      (['woman', 'man'] as OfficialModelVariant[]).forEach((v) => {
        const st = charStates[v];
        if (st.loaded) {
          st.entityGroup.remove(st.loaded.root);
          st.loaded.dispose();
          st.loaded = null;
        }
        scene.remove(st.entityGroup);
      });

      charsRef.current = null;
      contactGeo.dispose();
      contactMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      world.dispose();
      worldRef.current = null;
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={rootRef}
      data-testid="character-customizer-root"
      data-active-variant={activeVariant}
      data-woman-loaded={loadedMap.woman ? 'true' : 'false'}
      data-man-loaded={loadedMap.man ? 'true' : 'false'}
      style={{ touchAction: 'none', overscrollBehavior: 'none' }}
      className="relative w-full h-full overflow-hidden select-none bg-[#DCE8F5] dark:bg-[#0B0F1A]"
    >
      {/* Full-Bleed Immersive 3D World Canvas */}
      <div
        ref={canvasHostRef}
        data-testid="world-3d-canvas-host"
        style={{ touchAction: 'none' }}
        className="w-full h-full"
      />

      {/* Single Circular Analog Virtual Joystick (Bottom-Left) */}
      <div className="absolute bottom-5 left-5 z-20">
        <AnalogJoystick onChange={handleJoystickChange} />
      </div>
    </div>
  );
};
