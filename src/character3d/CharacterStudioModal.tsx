import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  FileSearch,
  Moon,
  Palette,
  PersonStanding,
  RotateCcw,
  Shirt,
  Smile,
  Sun,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  ACCESSORY_COLORS,
  ACCESSORY_STYLES,
  ANIMATION_OPTIONS,
  BOTTOM_STYLES,
  CHARACTER_PRESETS,
  CLOTHING_COLORS,
  DEFAULT_APPEARANCE,
  DEFAULT_OUTFITS,
  EXPRESSION_OPTIONS,
  EYE_COLORS,
  HAIR_COLORS,
  OUTERWEAR_STYLES,
  SHOE_COLORS,
  SHOES_STYLES,
  SKIN_TONES,
  TOP_STYLES,
  CharacterAnimationId,
  CharacterAppearance,
  CharacterGender,
  FacialExpressionId,
  GlbInspectionReport,
  OutfitConfig,
} from './types';
import { buildHumanCharacter, CharacterRig } from './humanBuilder';
import {
  createAnimatorState,
  triggerAnimatorReaction,
  updateCharacterAnimator,
} from './animator';
import { loadAndInspectGlbFile, LoadedGlbCharacter } from './glbLoader';
import {
  disposeTextureCache,
  getContactShadowTexture,
  getStudioFloorTexture,
} from './textures';

export interface CharacterStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDarkTheme: boolean;
  onToggleTheme?: () => void;
  reduceMotion?: boolean;
  initialGender?: CharacterGender;
}

type DockTab = 'character' | 'wardrobe' | 'face' | 'action' | 'inspect';
type WardrobeSlot = 'top' | 'outerwear' | 'bottom' | 'shoes' | 'accessory';
type CameraPreset = 'full' | 'portrait';

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const param = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof param === 'string') {
        return /swiftshader|llvmpipe|softpipe|mesa offscreen|angle.*swiftshader/i.test(param);
      }
    }
  } catch {
    // ignore
  }
  return false;
}

export const CharacterStudioModal: React.FC<CharacterStudioModalProps> = ({
  isOpen,
  onClose,
  isDarkTheme,
  onToggleTheme,
  reduceMotion = false,
  initialGender = 'female',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [studioDark, setStudioDark] = useState(isDarkTheme);
  const [gender, setGender] = useState<CharacterGender>(initialGender);
  const [appearances, setAppearances] = useState<Record<CharacterGender, CharacterAppearance>>({
    male: { ...DEFAULT_APPEARANCE.male },
    female: { ...DEFAULT_APPEARANCE.female },
  });
  const [outfits, setOutfits] = useState<Record<CharacterGender, OutfitConfig>>({
    male: { ...DEFAULT_OUTFITS.male },
    female: { ...DEFAULT_OUTFITS.female },
  });
  const [expression, setExpression] = useState<FacialExpressionId>('smile');
  const [animation, setAnimation] = useState<CharacterAnimationId>('idle');
  const [activeTab, setActiveTab] = useState<DockTab>('wardrobe');
  const [wardrobeSlot, setWardrobeSlot] = useState<WardrobeSlot>('top');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('full');
  const [webglError, setWebglError] = useState<string | null>(null);
  const [interactionNote, setInteractionNote] = useState<string | null>(null);
  const [glbError, setGlbError] = useState<string | null>(null);
  const [glbLoading, setGlbLoading] = useState(false);
  const [activeSource, setActiveSource] = useState<'procedural' | 'glb'>('procedural');
  const [inspectionReport, setInspectionReport] = useState<GlbInspectionReport | null>(null);
  const [glbActiveClipIdx, setGlbActiveClipIdx] = useState(0);

  // Refs shared with Three.js render loop (avoids scene teardown on every button click!)
  const rigRef = useRef<CharacterRig | null>(null);
  const glbRef = useRef<LoadedGlbCharacter | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const shadowMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const animatorRef = useRef(createAnimatorState());
  const anisotropyRef = useRef(4);
  const reduceMotionRef = useRef(reduceMotion);
  const noteTimeoutRef = useRef<number | null>(null);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);
  const targetControlsRef = useRef<THREE.Vector3 | null>(null);
  const activeSourceRef = useRef<'procedural' | 'glb'>('procedural');
  const rebuildCharRef = useRef<((g: CharacterGender) => void) | null>(null);

  useEffect(() => {
    setStudioDark(isDarkTheme);
  }, [isDarkTheme]);

  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
  }, [reduceMotion]);

  useEffect(() => {
    animatorRef.current.animation = animation;
  }, [animation]);

  useEffect(() => {
    animatorRef.current.expression = expression;
    if (activeSourceRef.current === 'glb' && glbRef.current) {
      glbRef.current.applyMorphExpression(expression);
    }
  }, [expression]);

  useEffect(() => {
    activeSourceRef.current = activeSource;
  }, [activeSource]);

  const showTempNote = useCallback((msg: string) => {
    setInteractionNote(msg);
    if (noteTimeoutRef.current) window.clearTimeout(noteTimeoutRef.current);
    noteTimeoutRef.current = window.setTimeout(() => setInteractionNote(null), 2200);
  }, []);

  // Move camera smoothly between Full body and Portrait close-up
  const applyCameraPreset = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    const mount = mountRef.current;
    const aspect = mount && mount.clientHeight > 0 ? mount.clientWidth / mount.clientHeight : 0.8;
    if (preset === 'portrait') {
      const targetY = gender === 'male' ? 1.56 : 1.46;
      targetCamPosRef.current = new THREE.Vector3(0.14, targetY + 0.02, aspect < 0.7 ? 1.02 : 0.88);
      targetControlsRef.current = new THREE.Vector3(0, targetY - 0.02, 0);
    } else {
      const dist = aspect < 0.85 ? 4.15 : 3.25;
      targetCamPosRef.current = new THREE.Vector3(0.28, 1.08, dist);
      targetControlsRef.current = new THREE.Vector3(0, 0.9, 0);
    }
  }, [gender]);

  // Apply studio backdrop / fog / floor colors on Light ↔ Dark switch
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const bgHex = studioDark ? 0x121316 : 0xf2f2f7;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 4.5, 10.5);
    if (floorMatRef.current) {
      floorMatRef.current.map = getStudioFloorTexture(studioDark, anisotropyRef.current);
      floorMatRef.current.color.set(studioDark ? '#ffffff' : '#ffffff');
      floorMatRef.current.needsUpdate = true;
    }
    if (shadowMatRef.current) {
      shadowMatRef.current.opacity = studioDark ? 0.65 : 0.42;
    }
  }, [studioDark]);

  // Apply live appearance & outfit changes directly to existing procedural rig
  useEffect(() => {
    if (rigRef.current && activeSource === 'procedural') {
      rigRef.current.applyAppearance(appearances[gender]);
    }
  }, [appearances, gender, activeSource]);

  useEffect(() => {
    if (rigRef.current && activeSource === 'procedural') {
      rigRef.current.applyOutfit(outfits[gender]);
      setInspectionReport(rigRef.current.getInspectionReport());
    }
  }, [outfits, gender, activeSource]);

  // Switch Male ↔ Female cleanly
  const handleSelectGender = useCallback((nextGender: CharacterGender) => {
    setGender(nextGender);
    setActiveSource('procedural');
    setGlbError(null);
    if (rebuildCharRef.current) {
      rebuildCharRef.current(nextGender);
    }
    showTempNote(`Switched to ${CHARACTER_PRESETS[nextGender].name}`);
  }, [showTempNote]);

  // Upload and inspect a local .glb / .gltf file
  const handleGlbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !sceneRef.current) return;

    setGlbError(null);
    setGlbLoading(true);
    try {
      const loaded = await loadAndInspectGlbFile(file);
      const scene = sceneRef.current;
      // Remove previous procedural or GLB model from scene
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
        rigRef.current = null;
      }
      if (glbRef.current) {
        scene.remove(glbRef.current.root);
        glbRef.current.dispose();
        glbRef.current = null;
      }
      glbRef.current = loaded;
      scene.add(loaded.root);
      setActiveSource('glb');
      setGlbActiveClipIdx(0);
      setInspectionReport(loaded.report);
      setActiveTab('inspect');
      showTempNote(`Loaded ${file.name}`);
      applyCameraPreset('full');
    } catch (err) {
      console.error('GLB parse failed:', err);
      setGlbError('Could not read that .glb/.gltf file. Ensure it is a valid binary GLB or embedded GLTF.');
    } finally {
      setGlbLoading(false);
    }
  };

  // === MAIN THREE.JS LIFECYCLE ===
  useEffect(() => {
    if (!isOpen) return;
    const mount = mountRef.current;
    if (!mount) return;

    setWebglError(null);
    const width = Math.max(mount.clientWidth, 1);
    const height = Math.max(mount.clientHeight, 1);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError('WebGL is unavailable on this browser or device.');
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL(renderer);
    const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    anisotropyRef.current = maxAniso;

    renderer.setPixelRatio(isSoftwareGl ? 1.0 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = studioDark ? 0x121316 : 0xf2f2f7;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 4.5, 10.5);
    sceneRef.current = scene;

    // Studio IBL environment (always active on every GPU & software GL!)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const aspect = width / height;
    const camera = new THREE.PerspectiveCamera(34, aspect, 0.1, 40);
    camera.position.set(0.28, 1.08, aspect < 0.85 ? 4.15 : 3.25);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.9, 0);
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 0.72;
    controls.maxDistance = 5.4;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.update();
    controlsRef.current = controls;

    // Cancel camera preset easing when user interacts manually
    const onControlStart = () => {
      targetCamPosRef.current = null;
      targetControlsRef.current = null;
    };
    controls.addEventListener('start', onControlStart);

    // 3-Point Warm Key / Cool Fill / Soft Rim Lighting Rig
    const hemi = new THREE.HemisphereLight(0xdce8fa, 0x7c7269, 1.05);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1df, 2.1);
    keyLight.position.set(2.4, 4.1, 3.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.8;
      keyLight.shadow.camera.far = 10;
      keyLight.shadow.camera.left = -1.6;
      keyLight.shadow.camera.right = 1.6;
      keyLight.shadow.camera.top = 2.4;
      keyLight.shadow.camera.bottom = -0.6;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xc2dcff, 1.0);
    rimLight.position.set(-2.6, 2.6, -2.5);
    scene.add(rimLight);

    // Studio Cyclorama Floor
    const floorGeo = new THREE.CircleGeometry(7.5, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: getStudioFloorTexture(studioDark, maxAniso),
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.35,
    });
    floorMatRef.current = floorMat;
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = !isSoftwareGl;
    scene.add(floor);

    // Subtle circular studio pedestal ring
    const ringGeo = new THREE.RingGeometry(0.46, 0.475, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x0a84ff,
      transparent: true,
      opacity: 0.22,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.002;
    scene.add(ring);

    // Soft radial contact shadow always grounding feet
    const contactGeo = new THREE.PlaneGeometry(0.95, 0.72);
    contactGeo.rotateX(-Math.PI / 2);
    const contactMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      opacity: studioDark ? 0.65 : 0.42,
      depthWrite: false,
    });
    shadowMatRef.current = contactMat;
    const contactPlane = new THREE.Mesh(contactGeo, contactMat);
    contactPlane.position.y = 0.003;
    scene.add(contactPlane);

    // Build initial character rig
    const buildAndMount = (targetGender: CharacterGender) => {
      if (glbRef.current) {
        scene.remove(glbRef.current.root);
        glbRef.current.dispose();
        glbRef.current = null;
      }
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
        rigRef.current = null;
      }
      const nextRig = buildHumanCharacter(
        targetGender,
        appearances[targetGender],
        outfits[targetGender],
        maxAniso
      );
      rigRef.current = nextRig;
      scene.add(nextRig.root);
      setInspectionReport(nextRig.getInspectionReport());
    };
    rebuildCharRef.current = buildAndMount;
    buildAndMount(gender);

    // Pointer raycasting for alive character touch/tap reactions
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (dist > 8) return; // Dragging camera, not tapping character!
      if (!rigRef.current || activeSourceRef.current !== 'procedural') return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(rigRef.current.root, true);
      if (hits.length > 0) {
        const hitZone = (hits[0].object.userData.hitZone as 'head' | 'torso' | 'hand' | 'legs') || 'torso';
        const reactExpr = triggerAnimatorReaction(animatorRef.current, hitZone);
        setExpression(reactExpr);
        const labels: Record<typeof hitZone, string> = {
          head: 'Happy reaction',
          hand: 'Friendly wave',
          torso: 'Chuckle reaction',
          legs: 'Surprised hop',
        };
        showTempNote(labels[hitZone]);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver keeps viewport razor sharp on phone rotation & desktop resizing
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 1);
        const h = Math.max(entry.contentRect.height, 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    ro.observe(mount);

    // Render loop
    let rafId = 0;
    let lastTime = performance.now();
    let disposed = false;

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // Smoothly ease camera presets if active
      if (targetCamPosRef.current && targetControlsRef.current) {
        camera.position.lerp(targetCamPosRef.current, Math.min(1, dt * 6));
        controls.target.lerp(targetControlsRef.current, Math.min(1, dt * 6));
        if (
          camera.position.distanceTo(targetCamPosRef.current) < 0.01 &&
          controls.target.distanceTo(targetControlsRef.current) < 0.01
        ) {
          targetCamPosRef.current = null;
          targetControlsRef.current = null;
        }
      }

      if (activeSourceRef.current === 'procedural' && rigRef.current) {
        updateCharacterAnimator(rigRef.current, animatorRef.current, dt, reduceMotionRef.current);
      } else if (activeSourceRef.current === 'glb' && glbRef.current?.mixer) {
        glbRef.current.mixer.update(dt);
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(tick);
        }, 40);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      if (rigRef.current) {
        rigRef.current.dispose();
        rigRef.current = null;
      }
      if (glbRef.current) {
        glbRef.current.dispose();
        glbRef.current = null;
      }
      floorGeo.dispose();
      floorMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      envTarget.dispose();
      disposeTextureCache();
      renderer.dispose();
      if (mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
      if (noteTimeoutRef.current) {
        window.clearTimeout(noteTimeoutRef.current);
      }
    };
    // Mount/teardown strictly tied to modal open state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const currentAppearance = appearances[gender];
  const currentOutfit = outfits[gender];

  const updateAppearance = (patch: Partial<CharacterAppearance>) => {
    setAppearances((prev) => ({
      ...prev,
      [gender]: { ...prev[gender], ...patch },
    }));
  };

  const updateOutfit = (patch: Partial<OutfitConfig>) => {
    setOutfits((prev) => ({
      ...prev,
      [gender]: { ...prev[gender], ...patch },
    }));
  };

  const surfaceCls = studioDark
    ? 'bg-[#1C1C1E] text-white border-white/10'
    : 'bg-white text-black border-black/10';
  const subSurfaceCls = studioDark ? 'bg-[#2C2C2E] text-white' : 'bg-[#F2F2F7] text-black';
  const mutedTextCls = 'text-[#8E8E93]';

  const dockTabs: Array<{ id: DockTab; label: string; icon: React.ReactNode }> = [
    { id: 'character', label: 'Model', icon: <User className="w-4 h-4" /> },
    { id: 'wardrobe', label: 'Wardrobe', icon: <Shirt className="w-4 h-4" /> },
    { id: 'face', label: 'Face', icon: <Smile className="w-4 h-4" /> },
    { id: 'action', label: 'Action', icon: <PersonStanding className="w-4 h-4" /> },
    { id: 'inspect', label: 'Inspect', icon: <FileSearch className="w-4 h-4" /> },
  ];

  const wardrobeSlots: Array<{ id: WardrobeSlot; label: string }> = [
    { id: 'top', label: 'Top' },
    { id: 'outerwear', label: 'Jacket' },
    { id: 'bottom', label: 'Bottom' },
    { id: 'shoes', label: 'Shoes' },
    { id: 'accessory', label: 'Extra' },
  ];

  return (
    <div
      data-testid="character-3d-studio-modal"
      className={`fixed inset-0 z-[120] flex flex-col overflow-hidden ${
        studioDark ? 'bg-[#121316] text-white' : 'bg-[#F2F2F7] text-black'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="3D Character Studio"
    >
      {/* Hidden GLB File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={handleGlbUpload}
        aria-label="Upload GLB or GLTF 3D model"
      />

      {/* Top Bar — Solid crisp chrome, no blur over WebGL */}
      <header
        className={`shrink-0 h-14 px-3 sm:px-4 border-b flex items-center justify-between gap-2 ${surfaceCls}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            data-testid="studio-close-btn"
            onClick={onClose}
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Close 3D Character Studio"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold leading-tight truncate">
              3D Character Studio
            </h1>
            <p className={`text-[12px] leading-tight truncate ${mutedTextCls}`}>
              {activeSource === 'glb' && inspectionReport
                ? inspectionReport.sourceName
                : `${CHARACTER_PRESETS[gender].name} · Tap character to interact`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="studio-camera-preset-btn"
            onClick={() => applyCameraPreset(cameraPreset === 'full' ? 'portrait' : 'full')}
            className={`min-h-[36px] px-2.5 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer ${subSurfaceCls}`}
            aria-label="Toggle camera framing"
          >
            <Eye className="w-3.5 h-3.5 text-[#0A84FF]" />
            <span className="hidden sm:inline">{cameraPreset === 'full' ? 'Face' : 'Full'}</span>
          </button>

          <button
            type="button"
            onClick={() => applyCameraPreset('full')}
            className={`w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer ${subSurfaceCls}`}
            aria-label="Reset camera view"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="studio-theme-toggle-btn"
            onClick={() => {
              setStudioDark((v) => !v);
              onToggleTheme?.();
            }}
            className={`w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer ${subSurfaceCls}`}
            aria-label="Toggle light or dark studio theme"
          >
            {studioDark ? <Sun className="w-4 h-4 text-[#0A84FF]" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Isolated 3D WebGL Viewport */}
      <main className="relative flex-1 min-h-0 overflow-hidden">
        {webglError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-3">
            <p className="text-[16px] font-semibold">3D Preview Unavailable</p>
            <p className={`text-[14px] max-w-sm ${mutedTextCls}`}>{webglError}</p>
          </div>
        ) : (
          <div
            ref={mountRef}
            data-testid="studio-webgl-mount"
            className="w-full h-full touch-none select-none cursor-grab active:cursor-grabbing"
          />
        )}

        {/* Lightweight reaction feedback label (top-center, non-blocking) */}
        {interactionNote && (
          <div
            className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full text-[12px] font-semibold border shadow-sm ${surfaceCls}`}
          >
            {interactionNote}
          </div>
        )}

        {/* Collapsible Dock Toggle Button */}
        <button
          type="button"
          data-testid="studio-toggle-dock-btn"
          onClick={() => setDockCollapsed((c) => !c)}
          className={`absolute right-3 bottom-3 min-h-[38px] px-3 rounded-xl border text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer shadow-sm ${surfaceCls}`}
          aria-expanded={!dockCollapsed}
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-4 h-4 text-[#0A84FF]" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-4 h-4 text-[#0A84FF]" />
              <span>Hide Controls</span>
            </>
          )}
        </button>
      </main>

      {/* Collapsible Bottom Studio Control Dock */}
      {!dockCollapsed && (
        <section
          aria-label="3D Character Controls"
          className={`shrink-0 border-t ${surfaceCls} max-h-[44vh] sm:max-h-[40vh] flex flex-col`}
        >
          {/* Tab Strip */}
          <div className="grid grid-cols-5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
            {dockTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`studio-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] flex flex-col sm:flex-row items-center justify-center gap-1 text-[11px] sm:text-[13px] font-semibold cursor-pointer border-b-2 transition-colors ${
                    active
                      ? 'border-[#0A84FF] text-[#0A84FF]'
                      : 'border-transparent text-[#8E8E93]'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Scrollable Dock Content */}
          <div className="overflow-y-auto px-3.5 py-3 space-y-3">
            {/* MODEL TAB */}
            {activeTab === 'character' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {(['female', 'male'] as CharacterGender[]).map((g) => {
                    const active = activeSource === 'procedural' && gender === g;
                    const info = CHARACTER_PRESETS[g];
                    return (
                      <button
                        key={g}
                        type="button"
                        data-testid={`studio-gender-${g}`}
                        onClick={() => handleSelectGender(g)}
                        className={`min-h-[48px] px-3 py-2 rounded-xl text-left border cursor-pointer transition-colors ${
                          active
                            ? 'border-[#0A84FF] bg-[#0A84FF]/10'
                            : studioDark
                              ? 'border-white/10 bg-[#2C2C2E]'
                              : 'border-black/10 bg-[#F2F2F7]'
                        }`}
                      >
                        <div className="text-[14px] font-semibold leading-tight">
                          {info.name}
                        </div>
                        <div className={`text-[12px] ${mutedTextCls}`}>
                          {g === 'male' ? 'Male' : 'Female'} · {info.heightLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Upload Local GLB */}
                <div className={`p-3 rounded-xl space-y-2 ${subSurfaceCls}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold">Load External .GLB Model</p>
                      <p className={`text-[12px] ${mutedTextCls}`}>
                        Inspect meshes, bones, blendshapes, and clips locally.
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="studio-upload-glb-btn"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={glbLoading}
                      className="min-h-[38px] px-3 rounded-xl bg-[#0A84FF] text-white text-[13px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <Upload className="w-4 h-4" />
                      <span>{glbLoading ? 'Loading…' : 'Upload .GLB'}</span>
                    </button>
                  </div>
                  {glbError && (
                    <p className="text-[12px] text-[#FF3B30] font-medium">{glbError}</p>
                  )}
                </div>

                {/* Skin / Hair / Eye Swatches (for procedural rig) */}
                {activeSource === 'procedural' && (
                  <div className="space-y-2.5">
                    <SwatchRow
                      label="Skin Tone"
                      options={SKIN_TONES}
                      value={currentAppearance.skinTone}
                      onChange={(hex) => updateAppearance({ skinTone: hex })}
                    />
                    <SwatchRow
                      label="Hair Color"
                      options={HAIR_COLORS}
                      value={currentAppearance.hairColor}
                      onChange={(hex) => updateAppearance({ hairColor: hex })}
                    />
                    <SwatchRow
                      label="Eye Color"
                      options={EYE_COLORS}
                      value={currentAppearance.eyeColor}
                      onChange={(hex) => updateAppearance({ eyeColor: hex })}
                    />
                  </div>
                )}
              </div>
            )}

            {/* WARDROBE TAB */}
            {activeTab === 'wardrobe' && (
              <div className="space-y-3">
                {activeSource === 'glb' ? (
                  <div className={`p-3 rounded-xl text-[13px] ${subSurfaceCls}`}>
                    Clothing swaps are enabled on enmmoe’s modular Male and Female studio rigs. Switch back to <strong>Model</strong> to preview full wardrobe swaps, or check the <strong>Inspect</strong> tab for this GLB’s mesh breakdown.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E]">
                      {wardrobeSlots.map((slot) => {
                        const active = wardrobeSlot === slot.id;
                        return (
                          <button
                            key={slot.id}
                            type="button"
                            data-testid={`wardrobe-slot-${slot.id}`}
                            onClick={() => setWardrobeSlot(slot.id)}
                            className={`min-h-[36px] rounded-lg text-[12px] font-semibold cursor-pointer ${
                              active
                                ? studioDark
                                  ? 'bg-[#1C1C1E] text-[#0A84FF]'
                                  : 'bg-white text-[#0A84FF]'
                                : 'text-[#8E8E93]'
                            }`}
                          >
                            {slot.label}
                          </button>
                        );
                      })}
                    </div>

                    {wardrobeSlot === 'top' && (
                      <div className="space-y-2.5">
                        <StyleRow
                          options={TOP_STYLES}
                          value={currentOutfit.topStyle}
                          dark={studioDark}
                          onChange={(id) => updateOutfit({ topStyle: id })}
                        />
                        <SwatchRow
                          label="Top Color"
                          options={CLOTHING_COLORS}
                          value={currentOutfit.topColor}
                          onChange={(hex) => updateOutfit({ topColor: hex })}
                        />
                      </div>
                    )}

                    {wardrobeSlot === 'outerwear' && (
                      <div className="space-y-2.5">
                        <StyleRow
                          options={OUTERWEAR_STYLES}
                          value={currentOutfit.outerwearStyle}
                          dark={studioDark}
                          onChange={(id) => updateOutfit({ outerwearStyle: id })}
                        />
                        {currentOutfit.outerwearStyle !== 'none' && (
                          <SwatchRow
                            label="Jacket Color"
                            options={CLOTHING_COLORS}
                            value={currentOutfit.outerwearColor}
                            onChange={(hex) => updateOutfit({ outerwearColor: hex })}
                          />
                        )}
                      </div>
                    )}

                    {wardrobeSlot === 'bottom' && (
                      <div className="space-y-2.5">
                        <StyleRow
                          options={BOTTOM_STYLES}
                          value={currentOutfit.bottomStyle}
                          dark={studioDark}
                          onChange={(id) => updateOutfit({ bottomStyle: id })}
                        />
                        <SwatchRow
                          label="Bottom Color"
                          options={CLOTHING_COLORS}
                          value={currentOutfit.bottomColor}
                          onChange={(hex) => updateOutfit({ bottomColor: hex })}
                        />
                      </div>
                    )}

                    {wardrobeSlot === 'shoes' && (
                      <div className="space-y-2.5">
                        <StyleRow
                          options={SHOES_STYLES}
                          value={currentOutfit.shoesStyle}
                          dark={studioDark}
                          onChange={(id) => updateOutfit({ shoesStyle: id })}
                        />
                        <SwatchRow
                          label="Shoe Color"
                          options={SHOE_COLORS}
                          value={currentOutfit.shoesColor}
                          onChange={(hex) => updateOutfit({ shoesColor: hex })}
                        />
                      </div>
                    )}

                    {wardrobeSlot === 'accessory' && (
                      <div className="space-y-2.5">
                        <StyleRow
                          options={ACCESSORY_STYLES}
                          value={currentOutfit.accessoryStyle}
                          dark={studioDark}
                          onChange={(id) => updateOutfit({ accessoryStyle: id })}
                        />
                        {currentOutfit.accessoryStyle !== 'none' && (
                          <SwatchRow
                            label="Finish"
                            options={ACCESSORY_COLORS}
                            value={currentOutfit.accessoryColor}
                            onChange={(hex) => updateOutfit({ accessoryColor: hex })}
                          />
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* FACE EXPRESSIONS TAB */}
            {activeTab === 'face' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                  {EXPRESSION_OPTIONS.map((opt) => {
                    const active = expression === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`expr-btn-${opt.id}`}
                        onClick={() => {
                          setExpression(opt.id);
                          if (opt.id === 'laugh' && activeSource === 'procedural') {
                            setAnimation('laugh');
                          }
                        }}
                        className={`min-h-[42px] px-2 rounded-xl text-[13px] font-semibold border cursor-pointer ${
                          active
                            ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                            : studioDark
                              ? 'bg-[#2C2C2E] border-white/10 text-white'
                              : 'bg-[#F2F2F7] border-black/10 text-black'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className={`text-[12px] ${mutedTextCls}`}>
                  {activeSource === 'glb'
                    ? 'Drives matching ARKit/standard morph targets if embedded in your uploaded .glb.'
                    : 'Includes smooth eyelid damping, natural auto-blinking, eye saccades, and subtle cheek blush.'}
                </p>
              </div>
            )}

            {/* BODY ACTIONS TAB */}
            {activeTab === 'action' && (
              <div className="space-y-2.5">
                {activeSource === 'glb' && glbRef.current ? (
                  glbRef.current.clips.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {glbRef.current.clips.map((clip, i) => (
                        <button
                          key={`${clip.name}-${i}`}
                          type="button"
                          onClick={() => {
                            setGlbActiveClipIdx(i);
                            glbRef.current?.playClipByIndex(i);
                          }}
                          className={`min-h-[42px] px-3 rounded-xl text-[13px] font-semibold border truncate cursor-pointer ${
                            glbActiveClipIdx === i
                              ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                              : studioDark
                                ? 'bg-[#2C2C2E] border-white/10 text-white'
                                : 'bg-[#F2F2F7] border-black/10 text-black'
                          }`}
                        >
                          {clip.name || `Clip ${i + 1}`}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className={`p-3 rounded-xl text-[13px] ${subSurfaceCls}`}>
                      No embedded AnimationClips were found inside this .glb file.
                    </div>
                  )
                ) : (
                  <div className="grid grid-cols-4 gap-2">
                    {ANIMATION_OPTIONS.map((opt) => {
                      const active = animation === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`anim-btn-${opt.id}`}
                          onClick={() => setAnimation(opt.id)}
                          className={`min-h-[42px] px-2 rounded-xl text-[13px] font-semibold border cursor-pointer ${
                            active
                              ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                              : studioDark
                                ? 'bg-[#2C2C2E] border-white/10 text-white'
                                : 'bg-[#F2F2F7] border-black/10 text-black'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* INSPECT TAB */}
            {activeTab === 'inspect' && inspectionReport && (
              <div className="space-y-2.5 text-[13px]" data-testid="studio-inspect-panel">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Palette className="w-4 h-4 text-[#0A84FF] shrink-0" />
                    <span className="font-semibold truncate">{inspectionReport.sourceName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-[12px] font-semibold text-[#0A84FF] shrink-0 cursor-pointer"
                  >
                    Inspect .GLB
                  </button>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[
                    ['Meshes', String(inspectionReport.meshCount)],
                    ['Triangles', inspectionReport.triangleCount.toLocaleString()],
                    ['Materials', String(inspectionReport.materialCount)],
                    ['Textures', String(inspectionReport.embeddedTextureCount)],
                    ['Bones', String(inspectionReport.boneCount)],
                    ['Morphs', String(inspectionReport.morphTargetNames.length)],
                  ].map(([k, v]) => (
                    <div key={k} className={`p-2 rounded-xl ${subSurfaceCls}`}>
                      <div className={`text-[11px] ${mutedTextCls}`}>{k}</div>
                      <div className="text-[14px] font-semibold">{v}</div>
                    </div>
                  ))}
                </div>

                {inspectionReport.warnings.length > 0 && (
                  <div className={`p-3 rounded-xl space-y-1 border ${studioDark ? 'border-white/10 bg-[#2C2C2E]' : 'border-black/10 bg-[#F2F2F7]'}`}>
                    <p className="text-[12px] font-semibold text-[#0A84FF]">Asset Report Notes</p>
                    {inspectionReport.warnings.map((w, i) => (
                      <p key={i} className="text-[12px] leading-snug">{w}</p>
                    ))}
                  </div>
                )}

                {inspectionReport.recommendations.length > 0 && (
                  <div className={`p-3 rounded-xl space-y-1 ${subSurfaceCls}`}>
                    <p className="text-[12px] font-semibold">For External GLB Models</p>
                    {inspectionReport.recommendations.map((r, i) => (
                      <p key={i} className={`text-[12px] leading-snug ${mutedTextCls}`}>{r}</p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

function StyleRow<T extends string>({
  options,
  value,
  dark,
  onChange,
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  dark: boolean;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            data-testid={`style-opt-${opt.id}`}
            onClick={() => onChange(opt.id)}
            className={`min-h-[38px] px-3 rounded-xl text-[13px] font-semibold border cursor-pointer ${
              active
                ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                : dark
                  ? 'bg-[#2C2C2E] border-white/10 text-white'
                  : 'bg-[#F2F2F7] border-black/10 text-black'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function SwatchRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ id: string; label: string; hex: string }>;
  value: string;
  onChange: (hex: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-semibold text-[#8E8E93]">{label}</span>
        <span className="text-[12px] text-[#8E8E93]">
          {options.find((o) => o.hex.toLowerCase() === value.toLowerCase())?.label || value}
        </span>
      </div>
      <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
        {options.map((sw) => {
          const active = sw.hex.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={sw.id}
              type="button"
              data-testid={`swatch-${label.toLowerCase().replace(/\s+/g, '-')}-${sw.id}`}
              onClick={() => onChange(sw.hex)}
              title={sw.label}
              aria-label={`${label}: ${sw.label}`}
              className={`w-8 h-8 rounded-full shrink-0 border-2 cursor-pointer transition-transform ${
                active ? 'border-[#0A84FF] scale-105' : 'border-black/15 dark:border-white/20'
              }`}
              style={{ backgroundColor: sw.hex }}
            />
          );
        })}
      </div>
    </div>
  );
}

export default CharacterStudioModal;
