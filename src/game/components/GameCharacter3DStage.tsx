import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Loader2, RotateCcw } from 'lucide-react';
import {
  LoadedGlbCharacter,
  loadOfficialGlbCharacter,
} from '../../character3d/glbLoader';
import {
  OFFICIAL_3D_MODELS,
  OfficialModelVariant,
} from '../../character3d/officialModels';
import { applyOutfit3DToCharacter } from '../../character3d/clothingFitter';
import { useLanguage } from '../../utils/i18n';
import { getDefaultOutfit3D } from '../../character3d/clothingCatalog3D';
import { getContactShadowTexture } from '../../character3d/textures';
import { Outfit3DSelection, StudioPoseId, TimeOfDay } from '../types';

export interface GameCharacter3DStageHandle {
  capturePngDataUrl: () => string | null;
  resetCamera: () => void;
}

export interface GameCharacter3DStageProps {
  variant: OfficialModelVariant;
  mode: 'walker' | 'customizer' | 'photo';
  outfit3D?: Outfit3DSelection;
  facing?: 'left' | 'right';
  isWalking?: boolean;
  timeOfDay?: TimeOfDay;
  cameraPreset?: 'full' | 'portrait';
  studioPose?: StudioPoseId;
  accessory?: 'none' | 'glasses' | 'earrings' | 'beret' | 'headphones';
  isDarkTheme?: boolean;
  allowOrbit?: boolean;
  className?: string;
  onModelLoaded?: (loaded: LoadedGlbCharacter) => void;
}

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

function rebuildOptionalAccessory(
  group: THREE.Group,
  accessory: GameCharacter3DStageProps['accessory'],
  variant: OfficialModelVariant,
  headY: number
): void {
  // Dispose previous accessory meshes cleanly
  while (group.children.length > 0) {
    const child = group.children.pop()!;
    child.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mt) => mt?.dispose());
      }
    });
  }

  if (!accessory || accessory === 'none') return;

  const isMan = variant === 'man';
  const zForward = isMan ? 0.085 : 0.078;

  if (accessory === 'glasses') {
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x24262b,
      roughness: 0.28,
      metalness: 0.72,
    });
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff2ff,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.28,
    });
    const g = new THREE.Group();
    g.position.set(0, headY - 0.015, zForward);

    [-0.032, 0.032].forEach((x) => {
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.022, 0.0028, 10, 24),
        frameMat
      );
      rim.position.set(x, 0, 0);
      g.add(rim);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.02, 20), lensMat);
      lens.position.set(x, 0, 0.001);
      g.add(lens);
    });

    const bridge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0022, 0.0022, 0.022, 8),
      frameMat
    );
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.003, 0.002);
    g.add(bridge);
    group.add(g);
    return;
  }

  if (accessory === 'beret') {
    const beretMat = new THREE.MeshStandardMaterial({
      color: 0xd85d82,
      roughness: 0.84,
      metalness: 0.04,
    });
    const g = new THREE.Group();
    g.position.set(0.012, headY + 0.09, -0.005);
    g.rotation.z = -0.18;

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 16), beretMat);
    cap.scale.set(1.08, 0.42, 1.08);
    g.add(cap);

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.004, 0.022, 8),
      beretMat
    );
    stem.position.y = 0.052;
    g.add(stem);
    group.add(g);
    return;
  }

  if (accessory === 'headphones') {
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0x202228,
      roughness: 0.35,
      metalness: 0.65,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x0a84ff,
      roughness: 0.35,
      metalness: 0.45,
    });
    const g = new THREE.Group();
    g.position.set(0, headY + 0.015, 0);

    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.105, 0.011, 10, 28, Math.PI),
      bandMat
    );
    band.position.y = 0.02;
    g.add(band);

    [-0.106, 0.106].forEach((x) => {
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 0.028, 18),
        bandMat
      );
      cup.rotation.z = Math.PI / 2;
      cup.position.set(x, -0.01, 0);
      g.add(cup);

      const trim = new THREE.Mesh(
        new THREE.TorusGeometry(0.026, 0.003, 8, 20),
        accentMat
      );
      trim.rotation.y = Math.PI / 2;
      trim.position.set(x + (x > 0 ? 0.014 : -0.014), -0.01, 0);
      g.add(trim);
    });
    group.add(g);
    return;
  }

  if (accessory === 'earrings') {
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0xf0d690,
      roughness: 0.22,
      metalness: 0.88,
    });
    [-0.088, 0.088].forEach((x) => {
      const hoop = new THREE.Mesh(
        new THREE.TorusGeometry(0.013, 0.0024, 10, 20),
        metalMat
      );
      hoop.rotation.y = Math.PI / 2;
      hoop.position.set(x, headY - 0.045, 0.002);
      group.add(hoop);
    });
  }
}

export const GameCharacter3DStage = forwardRef<
  GameCharacter3DStageHandle,
  GameCharacter3DStageProps
>(function GameCharacter3DStage(
  {
    variant,
    mode,
    outfit3D,
    facing = 'right',
    isWalking = false,
    timeOfDay = 'afternoon',
    cameraPreset = 'full',
    studioPose = 'wave',
    accessory = 'none',
    isDarkTheme = false,
    allowOrbit = true,
    className = '',
    onModelLoaded,
  },
  ref
) {
  const { t } = useLanguage();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const characterRef = useRef<LoadedGlbCharacter | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);

  const [loadProgress, setLoadProgress] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Live animation target refs (updated without tearing down WebGL context)
  const facingRef = useRef(facing);
  facingRef.current = facing;
  const isWalkingRef = useRef(isWalking);
  isWalkingRef.current = isWalking;
  const poseRef = useRef(studioPose);
  poseRef.current = studioPose;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const cameraPresetRef = useRef(cameraPreset);
  cameraPresetRef.current = cameraPreset;
  const variantRef = useRef(variant);
  variantRef.current = variant;
  const outfit3DRef = useRef(outfit3D);
  outfit3DRef.current = outfit3D;
  const accessoryRef = useRef(accessory);
  accessoryRef.current = accessory;
  const onModelLoadedRef = useRef(onModelLoaded);
  onModelLoadedRef.current = onModelLoaded;

  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);
  const targetLookAtRef = useRef<THREE.Vector3 | null>(null);
  const currentYawRef = useRef<number>(facing === 'right' ? 0.62 : -0.62);

  const computeCameraFraming = (
    preset: 'full' | 'portrait',
    activeVariant: OfficialModelVariant,
    activeMode: GameCharacter3DStageProps['mode']
  ) => {
    const height = OFFICIAL_3D_MODELS[activeVariant].heightMeters;
    const mount = mountRef.current;
    const aspect =
      mount && mount.clientHeight > 0
        ? Math.max(0.55, Math.min(2.2, mount.clientWidth / mount.clientHeight))
        : 0.9;
    const vFovRad = THREE.MathUtils.degToRad(34);
    const halfTanV = Math.tan(vFovRad / 2);

    if (activeMode === 'walker') {
      const dist = Math.max(3.6, (height * 1.24) / (2 * halfTanV));
      return {
        camPos: new THREE.Vector3(0, height * 0.52, dist),
        lookAt: new THREE.Vector3(0, height * 0.49, 0),
      };
    }
    if (preset === 'portrait') {
      const headFocusY = height * 0.855;
      return {
        camPos: new THREE.Vector3(0.06, headFocusY + 0.02, aspect < 0.8 ? 1.15 : 0.96),
        lookAt: new THREE.Vector3(0, headFocusY - 0.02, 0),
      };
    }
    if (activeMode === 'photo') {
      const dist = Math.max(3.55, (height * 1.28) / (2 * halfTanV));
      return {
        camPos: new THREE.Vector3(0.12, height * 0.52, dist),
        lookAt: new THREE.Vector3(0, height * 0.49, 0),
      };
    }
    // Customizer full-body framing: guarantees head & shoes stay comfortably inside viewport across phones & desktops
    const fitVertDist = (height * 1.32) / (2 * halfTanV);
    const fitHorizDist = 0.88 / (2 * halfTanV * aspect);
    const dist = Math.max(3.85, fitVertDist, fitHorizDist);
    return {
      camPos: new THREE.Vector3(0.2, height * 0.52, dist),
      lookAt: new THREE.Vector3(0, height * 0.5, 0),
    };
  };

  useImperativeHandle(ref, () => ({
    capturePngDataUrl: () => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (!renderer || !scene || !camera) return null;
      renderer.render(scene, camera);
      try {
        return renderer.domElement.toDataURL('image/png');
      } catch {
        return null;
      }
    },
    resetCamera: () => {
      const next = computeCameraFraming(
        cameraPresetRef.current,
        variantRef.current,
        modeRef.current
      );
      targetCamPosRef.current = next.camPos;
      targetLookAtRef.current = next.lookAt;
    },
  }));

  // Update lighting palette smoothly based on TimeOfDay & theme
  useEffect(() => {
    const key = keyLightRef.current;
    const hemi = hemiLightRef.current;
    const rim = rimLightRef.current;
    if (!key || !hemi || !rim) return;

    if (timeOfDay === 'morning') {
      key.color.setHex(0xfff0dd);
      key.intensity = 2.15;
      hemi.color.setHex(0xffeaf4);
      hemi.groundColor.setHex(0x887670);
      hemi.intensity = 1.05;
      rim.color.setHex(0xffd7e8);
    } else if (timeOfDay === 'evening') {
      key.color.setHex(0xffd6a6);
      key.intensity = 1.85;
      hemi.color.setHex(0xb4c6ff);
      hemi.groundColor.setHex(0x3a324d);
      hemi.intensity = 0.95;
      rim.color.setHex(0x7cb8ff);
    } else {
      key.color.setHex(0xfff6eb);
      key.intensity = 2.1;
      hemi.color.setHex(0xdce8fa);
      hemi.groundColor.setHex(isDarkTheme ? 0x454552 : 0x877b74);
      hemi.intensity = 1.08;
      rim.color.setHex(0xc4deff);
    }
  }, [timeOfDay, isDarkTheme]);

  // Smoothly reframe when cameraPreset changes
  useEffect(() => {
    const next = computeCameraFraming(cameraPreset, variant, mode);
    targetCamPosRef.current = next.camPos;
    targetLookAtRef.current = next.lookAt;
  }, [cameraPreset, variant, mode]);

  // Sync optional fitted accessory onto loaded character
  useEffect(() => {
    const loaded = characterRef.current;
    if (!loaded) return;
    rebuildOptionalAccessory(
      loaded.accessoryGroup,
      accessory,
      variant,
      loaded.dimensions.headY
    );
  }, [accessory, variant]);

  // Sync fitted 3D clothing onto loaded character immediately without reloading GLB
  useEffect(() => {
    const loaded = characterRef.current;
    if (!loaded) return;
    applyOutfit3DToCharacter({
      clothingGroup: loaded.clothingGroup,
      modelRoot: loaded.modelRoot,
      variant,
      outfit: outfit3D ?? getDefaultOutfit3D(variant),
    });
  }, [outfit3D, variant]);

  // Main WebGL initialization (only once per mount)
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    let rafId = 0;

    const width = Math.max(mount.clientWidth, 160);
    const height = Math.max(mount.clientHeight, 200);
    const isMobile =
      typeof window !== 'undefined' &&
      (/iPhone|iPad|Android/i.test(navigator.userAgent) || window.innerWidth < 768);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isMobile,
        alpha: true,
        powerPreference: isMobile ? 'default' : 'high-performance',
      });
    } catch {
      setErrorMsg('WebGL is unavailable on this browser.');
      setIsLoading(false);
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL(renderer);
    const maxDpr = isSoftwareGl ? 1 : isMobile ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = !isSoftwareGl && mode !== 'walker';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      setErrorMsg('3D graphics context paused. Reopen view to restore.');
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // Lightweight RoomEnvironment IBL for realistic 4K PBR shading
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const initialFraming = computeCameraFraming(
      cameraPresetRef.current,
      variantRef.current,
      modeRef.current
    );
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
    camera.position.copy(initialFraming.camPos);
    cameraRef.current = camera;

    let controls: OrbitControls | null = null;
    if (mode !== 'walker' && allowOrbit) {
      controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(initialFraming.lookAt);
      controls.enablePan = false;
      controls.enableZoom = mode === 'customizer';
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.minDistance = 0.72;
      controls.maxDistance = 5.4;
      controls.minPolarAngle = 0.28;
      controls.maxPolarAngle = Math.PI * 0.495;
      controls.update();
      controls.addEventListener('start', () => {
        targetCamPosRef.current = null;
        targetLookAtRef.current = null;
      });
      controlsRef.current = controls;
    } else {
      camera.lookAt(initialFraming.lookAt);
    }

    const hemi = new THREE.HemisphereLight(0xdce8fa, 0x80756e, 1.05);
    hemiLightRef.current = hemi;
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff3e4, 2.1);
    key.position.set(2.3, 4.0, 3.1);
    if (renderer.shadowMap.enabled) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 0.5;
      key.shadow.camera.far = 9;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.02;
    }
    keyLightRef.current = key;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xc2dcff, 0.95);
    rim.position.set(-2.4, 2.5, -2.5);
    rimLightRef.current = rim;
    scene.add(rim);

    // Subtle grounded contact shadow beneath feet
    const contactGeo = new THREE.PlaneGeometry(0.92, 0.68);
    contactGeo.rotateX(-Math.PI / 2);
    const contactTex = getContactShadowTexture();
    const contactMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity: mode === 'walker' ? 0.36 : 0.45,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(contactGeo, contactMat);
    contactShadow.position.y = 0.002;
    scene.add(contactShadow);

    // ResizeObserver keeps mobile orientation & modal resizes sharp
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 1);
        const h = Math.max(entry.contentRect.height, 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(mount);

    const clock = new THREE.Clock();

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      const loaded = characterRef.current;
      if (loaded) {
        if (loaded.mixer) {
          // Future rigged GLBs run true skeletal AnimationMixer clips automatically
          loaded.mixer.update(dt);
        }

        const root = loaded.root;
        const activeMode = modeRef.current;

        if (activeMode === 'walker') {
          // Whole-body smooth turning & kinematic locomotion for unrigged static GLB
          const targetYaw = facingRef.current === 'right' ? 0.68 : -0.68;
          currentYawRef.current = THREE.MathUtils.damp(
            currentYawRef.current,
            targetYaw,
            9.5,
            dt
          );

          if (isWalkingRef.current) {
            const stridePhase = elapsed * 8.4;
            const hopY = Math.abs(Math.sin(stridePhase)) * 0.038;
            const swayRoll = Math.sin(stridePhase * 0.5) * 0.032;
            const hipYawOffset = Math.cos(stridePhase * 0.5) * 0.075;
            const forwardPitch = 0.055;

            root.position.y = THREE.MathUtils.damp(root.position.y, hopY, 16, dt);
            root.rotation.y = currentYawRef.current + hipYawOffset;
            root.rotation.z = THREE.MathUtils.damp(root.rotation.z, swayRoll, 12, dt);
            root.rotation.x = THREE.MathUtils.damp(root.rotation.x, forwardPitch, 10, dt);
            root.scale.y = THREE.MathUtils.damp(root.scale.y, 1, 10, dt);
          } else {
            const breathScale = 1 + Math.sin(elapsed * 2.1) * 0.0045;
            const idleSwayZ = Math.sin(elapsed * 1.05) * 0.012;
            root.position.y = THREE.MathUtils.damp(root.position.y, 0, 10, dt);
            root.rotation.y = currentYawRef.current + Math.sin(elapsed * 0.85) * 0.035;
            root.rotation.z = THREE.MathUtils.damp(root.rotation.z, idleSwayZ, 8, dt);
            root.rotation.x = THREE.MathUtils.damp(root.rotation.x, 0, 8, dt);
            root.scale.y = THREE.MathUtils.damp(root.scale.y, breathScale, 8, dt);
          }
        } else if (activeMode === 'photo') {
          // Photo studio whole-body framing angles per studioPose
          let poseYaw = 0.14;
          let poseRoll = 0;
          if (poseRef.current === 'editorial') {
            poseYaw = -0.44;
            poseRoll = -0.025;
          } else if (poseRef.current === 'cafe_pose') {
            poseYaw = 0.34;
            poseRoll = 0.02;
          } else if (poseRef.current === 'heart') {
            poseYaw = 0.08;
            poseRoll = 0.015;
          } else if (poseRef.current === 'peace') {
            poseYaw = -0.22;
            poseRoll = 0.02;
          }
          const subtleBreath = 1 + Math.sin(elapsed * 1.8) * 0.0035;
          root.rotation.y = THREE.MathUtils.damp(
            root.rotation.y,
            poseYaw + Math.sin(elapsed * 0.9) * 0.02,
            7,
            dt
          );
          root.rotation.z = THREE.MathUtils.damp(root.rotation.z, poseRoll, 7, dt);
          root.scale.y = subtleBreath;
        } else {
          // Customizer subtle living idle breathing
          root.scale.y = 1 + Math.sin(elapsed * 1.9) * 0.004;
          root.rotation.y = THREE.MathUtils.damp(
            root.rotation.y,
            Math.sin(elapsed * 0.7) * 0.05,
            5,
            dt
          );
        }
      }

      // Smooth camera preset easing
      if (targetCamPosRef.current && targetLookAtRef.current) {
        camera.position.lerp(targetCamPosRef.current, Math.min(1, dt * 6));
        if (controls) {
          controls.target.lerp(targetLookAtRef.current, Math.min(1, dt * 6));
        } else {
          camera.lookAt(targetLookAtRef.current);
        }
        if (camera.position.distanceTo(targetCamPosRef.current) < 0.01) {
          targetCamPosRef.current = null;
          targetLookAtRef.current = null;
        }
      }

      if (controls) controls.update();
      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls?.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      if (characterRef.current) {
        scene.remove(characterRef.current.root);
        characterRef.current.dispose();
        characterRef.current = null;
      }
      contactGeo.dispose();
      contactMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, [mode, allowOrbit]);

  // Lazy-load and hot-swap Male ↔ Female official GLB into the active Three.js scene
  useEffect(() => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    if (!renderer || !scene) return;

    let cancelled = false;
    setIsLoading(true);
    setErrorMsg(null);
    setLoadProgress(0);

    const isMobile =
      typeof window !== 'undefined' &&
      (/iPhone|iPad|Android/i.test(navigator.userAgent) || window.innerWidth < 768);
    const isSoftwareGl = detectSoftwareWebGL(renderer);
    const maxAnisotropy = isSoftwareGl
      ? 1
      : Math.min(isMobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
    const maxTextureSize = renderer.capabilities.maxTextureSize || 4096;

    loadOfficialGlbCharacter(variant, {
      maxAnisotropy,
      maxTextureSize,
      onProgress: (pct) => {
        if (!cancelled) setLoadProgress(pct);
      },
    })
      .then((loaded) => {
        if (cancelled || !sceneRef.current) {
          loaded.dispose();
          return;
        }
        // Dispose previous model immediately to keep mobile GPU memory lean (1 resident character max)
        if (characterRef.current) {
          sceneRef.current.remove(characterRef.current.root);
          characterRef.current.dispose();
        }
        rebuildOptionalAccessory(
          loaded.accessoryGroup,
          accessoryRef.current,
          variant,
          loaded.dimensions.headY
        );
        applyOutfit3DToCharacter({
          clothingGroup: loaded.clothingGroup,
          modelRoot: loaded.modelRoot,
          variant,
          outfit: outfit3DRef.current ?? getDefaultOutfit3D(variant),
        });
        characterRef.current = loaded;
        sceneRef.current.add(loaded.root);
        setIsLoading(false);
        onModelLoadedRef.current?.(loaded);
      })
      .catch((err) => {
        console.error('Official GLB load failed:', err);
        if (!cancelled) {
          setIsLoading(false);
          setErrorMsg('Failed to load 3D character asset.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [variant]);

  return (
    <div className={`relative w-full h-full ${className}`}>
      <div
        ref={mountRef}
        data-testid={`game-3d-canvas-${mode}`}
        data-variant={variant}
        className="w-full h-full"
      />

      {isLoading && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5">
          <div className="px-3 py-1.5 rounded-full bg-white/90 dark:bg-[#1C1C22]/90 shadow-md border border-black/10 dark:border-white/15 inline-flex items-center gap-2 text-[11px] font-semibold text-[#2F242D] dark:text-white">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0A84FF]" />
            <span>
              Loading {variant === 'man' ? 'Male' : 'Female'} 3D
              {loadProgress > 0 && loadProgress < 100 ? ` (${loadProgress}%)` : '...'}
            </span>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="absolute inset-0 flex items-center justify-center p-3">
          <div className="px-3 py-2 rounded-2xl bg-white/95 dark:bg-[#1C1C22]/95 border border-red-500/30 text-[11px] text-center font-medium text-red-600 dark:text-red-400 shadow-sm">
            {errorMsg}
          </div>
        </div>
      )}

      {mode === 'customizer' && allowOrbit && !isLoading && !errorMsg && (
        <button
          type="button"
          onClick={() => {
            const next = computeCameraFraming(cameraPreset, variant, mode);
            targetCamPosRef.current = next.camPos;
            targetLookAtRef.current = next.lookAt;
          }}
          aria-label={t('reset_3d_camera', 'Reset 3D camera')}
          className="w-9 h-9 rounded-full bg-white/90 dark:bg-[#1C1C1E]/90 backdrop-blur-md border border-black/10 dark:border-white/15 shadow-sm flex items-center justify-center text-[#1C1C1E] dark:text-white cursor-pointer hover:scale-105 transition-transform absolute bottom-3 right-3"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      )}
    </div>
  );
});
