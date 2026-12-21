import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '../utils/i18n';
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
  ANIMATION_OPTIONS,
  CHARACTER_PRESETS,
  EXPRESSION_OPTIONS,
  CharacterAnimationId,
  CharacterGender,
  FacialExpressionId,
  GlbInspectionReport,
} from './types';
import {
  loadAndInspectGlbFile,
  loadOfficialGlbCharacter,
  LoadedGlbCharacter,
} from './glbLoader';
import {
  COMPATIBLE_RIGGING_WORKFLOW,
  OFFICIAL_3D_MODELS,
} from './officialModels';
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
  const { t } = useLanguage();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [studioDark, setStudioDark] = useState(isDarkTheme);
  const [gender, setGender] = useState<CharacterGender>(initialGender);
  const [expression, setExpression] = useState<FacialExpressionId>('smile');
  const [animation, setAnimation] = useState<CharacterAnimationId>('idle');
  const [activeTab, setActiveTab] = useState<DockTab>('character');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('full');
  const [webglError, setWebglError] = useState<string | null>(null);
  const [interactionNote, setInteractionNote] = useState<string | null>(null);
  const [glbError, setGlbError] = useState<string | null>(null);
  const [glbLoading, setGlbLoading] = useState(false);
  const [activeSource, setActiveSource] = useState<'official' | 'uploaded'>('official');
  const [inspectionReport, setInspectionReport] = useState<GlbInspectionReport | null>(null);
  const [glbActiveClipIdx, setGlbActiveClipIdx] = useState(0);

  // Refs shared with Three.js render loop (avoids scene teardown on every button click!)
  const glbRef = useRef<LoadedGlbCharacter | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const shadowMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const animationRef = useRef<CharacterAnimationId>('idle');
  const anisotropyRef = useRef(4);
  const maxTexSizeRef = useRef(4096);
  const reduceMotionRef = useRef(reduceMotion);
  const noteTimeoutRef = useRef<number | null>(null);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);
  const targetControlsRef = useRef<THREE.Vector3 | null>(null);
  const rebuildCharRef = useRef<((g: CharacterGender) => void) | null>(null);

  useEffect(() => {
    setStudioDark(isDarkTheme);
  }, [isDarkTheme]);

  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
  }, [reduceMotion]);

  useEffect(() => {
    animationRef.current = animation;
  }, [animation]);

  useEffect(() => {
    if (glbRef.current) {
      glbRef.current.applyMorphExpression(expression);
    }
  }, [expression]);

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
      const targetY = gender === 'male' ? 1.54 : 1.44;
      targetCamPosRef.current = new THREE.Vector3(0.14, targetY + 0.02, aspect < 0.7 ? 1.05 : 0.9);
      targetControlsRef.current = new THREE.Vector3(0, targetY - 0.02, 0);
    } else {
      const dist = aspect < 0.85 ? 4.2 : 3.45;
      targetCamPosRef.current = new THREE.Vector3(0.28, 1.06, dist);
      targetControlsRef.current = new THREE.Vector3(0, 0.88, 0);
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
      floorMatRef.current.color.set('#ffffff');
      floorMatRef.current.needsUpdate = true;
    }
    if (shadowMatRef.current) {
      shadowMatRef.current.opacity = studioDark ? 0.65 : 0.42;
    }
  }, [studioDark]);

  // Switch Male ↔ Female official GLB cleanly
  const handleSelectGender = useCallback((nextGender: CharacterGender) => {
    setGender(nextGender);
    setActiveSource('official');
    setGlbError(null);
    if (rebuildCharRef.current) {
      rebuildCharRef.current(nextGender);
    }
    showTempNote(`Loading ${nextGender === 'male' ? 'Man' : 'Woman'} Original GLB`);
  }, [showTempNote]);

  // Upload and inspect a local .glb / .gltf file
  const handleGlbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !sceneRef.current) return;

    setGlbError(null);
    setGlbLoading(true);
    try {
      const loaded = await loadAndInspectGlbFile(file, {
        maxAnisotropy: anisotropyRef.current,
        maxTextureSize: maxTexSizeRef.current,
      });
      const scene = sceneRef.current;
      if (glbRef.current) {
        scene.remove(glbRef.current.root);
        glbRef.current.dispose();
        glbRef.current = null;
      }
      glbRef.current = loaded;
      scene.add(loaded.root);
      setActiveSource('uploaded');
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
    const isMobile =
      typeof window !== 'undefined' &&
      (/iPhone|iPad|Android/i.test(navigator.userAgent) || window.innerWidth < 768);
    const maxAniso = isSoftwareGl
      ? 1
      : Math.min(isMobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
    anisotropyRef.current = maxAniso;
    maxTexSizeRef.current = renderer.capabilities.maxTextureSize || 4096;

    renderer.setPixelRatio(
      isSoftwareGl ? 1.0 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2)
    );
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

    // Build/load official GLB character
    let activeReqToken = 0;
    const buildAndMount = (targetGender: CharacterGender) => {
      const token = ++activeReqToken;
      setGlbLoading(true);
      setGlbError(null);
      loadOfficialGlbCharacter(targetGender === 'male' ? 'man' : 'woman', {
        maxAnisotropy: maxAniso,
        maxTextureSize: maxTexSizeRef.current,
      })
        .then((loaded) => {
          if (disposed || token !== activeReqToken) {
            loaded.dispose();
            return;
          }
          if (glbRef.current) {
            scene.remove(glbRef.current.root);
            glbRef.current.dispose();
          }
          glbRef.current = loaded;
          scene.add(loaded.root);
          setInspectionReport(loaded.report);
          setGlbLoading(false);
        })
        .catch((err) => {
          console.error('Official GLB studio load error:', err);
          if (!disposed && token === activeReqToken) {
            setGlbError('Failed to fetch official GLB character.');
            setGlbLoading(false);
          }
        });
    };
    rebuildCharRef.current = buildAndMount;
    buildAndMount(gender);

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
    let elapsed = 0;
    let disposed = false;

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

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

      if (glbRef.current) {
        const model = glbRef.current;
        if (model.mixer) {
          model.mixer.update(dt);
        } else if (!reduceMotionRef.current) {
          // Honest whole-body kinematic motion for unrigged static GLB
          const mode = animationRef.current;
          if (mode === 'walk') {
            model.root.position.y = Math.abs(Math.sin(elapsed * 7.8)) * 0.032;
            model.root.rotation.z = Math.sin(elapsed * 3.9) * 0.025;
            model.root.rotation.y = Math.cos(elapsed * 3.9) * 0.06;
          } else if (mode === 'turn_head' || mode === 'look_around') {
            model.root.position.y = 0;
            model.root.rotation.y = Math.sin(elapsed * 1.4) * 0.45;
            model.root.rotation.z = 0;
          } else {
            model.root.position.y = 0;
            model.root.rotation.z = Math.sin(elapsed * 1.0) * 0.01;
            model.root.rotation.y = Math.sin(elapsed * 0.65) * 0.04;
            model.root.scale.y = 1 + Math.sin(elapsed * 1.9) * 0.004;
          }
        }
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
      activeReqToken++;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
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
      aria-label={t('character_3d_studio', '3D Character Studio')}
    >
      {/* Hidden GLB File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={handleGlbUpload}
        aria-label={t('upload_glb_model', 'Upload GLB or GLTF 3D model')}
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
            aria-label={t('close_3d_studio', 'Close 3D Character Studio')}
          >
            <X className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold leading-tight truncate">
              3D Character Studio
            </h1>
            <p className={`text-[12px] leading-tight truncate ${mutedTextCls}`}>
              {glbLoading
                ? 'Loading 4K GLB...'
                : inspectionReport
                ? `${inspectionReport.sourceName} · ${inspectionReport.triangleCount.toLocaleString()} tris`
                : OFFICIAL_3D_MODELS[gender === 'male' ? 'man' : 'woman'].label}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="studio-camera-preset-btn"
            onClick={() => applyCameraPreset(cameraPreset === 'full' ? 'portrait' : 'full')}
            className={`min-h-[36px] px-2.5 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer ${subSurfaceCls}`}
            aria-label={t('toggle_camera_framing', 'Toggle camera framing')}
          >
            <Eye className="w-3.5 h-3.5 text-[#0A84FF]" />
            <span className="hidden sm:inline">{cameraPreset === 'full' ? 'Face' : 'Full'}</span>
          </button>

          <button
            type="button"
            onClick={() => applyCameraPreset('full')}
            className={`w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer ${subSurfaceCls}`}
            aria-label={t('reset_camera_view', 'Reset camera view')}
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
            aria-label={t('toggle_studio_theme', 'Toggle light or dark studio theme')}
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
              <span>{t('show_controls', 'Show Controls')}</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-4 h-4 text-[#0A84FF]" />
              <span>{t('hide_controls', 'Hide Controls')}</span>
            </>
          )}
        </button>
      </main>

      {/* Collapsible Bottom Studio Control Dock */}
      {!dockCollapsed && (
        <section
          aria-label={t('character_3d_controls', '3D Character Controls')}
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
                    const active = activeSource === 'official' && gender === g;
                    const spec = OFFICIAL_3D_MODELS[g === 'male' ? 'man' : 'woman'];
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
                          {g === 'male' ? 'Man Base GLB' : 'Woman Base GLB'}
                        </div>
                        <div className={`text-[12px] ${mutedTextCls}`}>
                          {spec.heightMeters}m · {spec.triangleCount.toLocaleString()} tris
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Upload Local Rigged Test GLB */}
                <div className={`p-3 rounded-xl space-y-2 ${subSurfaceCls}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold">{t('inspect_local_glb', 'Inspect Local Rigged .GLB')}</p>
                      <p className={`text-[12px] ${mutedTextCls}`}>
                        Test updated rigged exports without overwriting originals.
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
              </div>
            )}

            {/* WARDROBE TAB */}
            {activeTab === 'wardrobe' && (
              <div className={`p-3 rounded-xl text-[13px] space-y-1.5 ${subSurfaceCls}`}>
                <p className="font-semibold">{t('single_fused_base_mesh', 'Single Fused Base Mesh Detected')}</p>
                <p className={`text-[12px] leading-snug ${mutedTextCls}`}>
                  This GLB contains 1 fused mesh without separated garment nodes (Top/Bottom/Shoes). Modular 3D cloth swaps require splitting clothing meshes in Blender (see Inspect → Upgrade Workflow).
                </p>
              </div>
            )}

            {/* FACE EXPRESSIONS TAB */}
            {activeTab === 'face' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                  {EXPRESSION_OPTIONS.map((opt) => {
                    const active = expression === opt.id;
                    const disabledMorph = !inspectionReport?.hasFacialRig;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`expr-btn-${opt.id}`}
                        onClick={() => setExpression(opt.id)}
                        className={`min-h-[42px] px-2 rounded-xl text-[13px] font-semibold border cursor-pointer ${
                          active
                            ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                            : studioDark
                              ? 'bg-[#2C2C2E] border-white/10 text-white'
                              : 'bg-[#F2F2F7] border-black/10 text-black'
                        } ${disabledMorph ? 'opacity-70' : ''}`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className={`text-[12px] ${mutedTextCls}`}>
                  {inspectionReport?.hasFacialRig
                    ? 'Driving embedded ARKit / facial morph targets natively.'
                    : '0 morph targets detected in this GLB — expressions remain neutral until ARKit shape keys are added.'}
                </p>
              </div>
            )}

            {/* BODY ACTIONS TAB */}
            {activeTab === 'action' && (
              <div className="space-y-2.5">
                {glbRef.current && glbRef.current.clips.length > 0 ? (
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
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      {ANIMATION_OPTIONS.filter((o) =>
                        ['idle', 'walk', 'turn_head'].includes(o.id)
                      ).map((opt) => {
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
                            {opt.id === 'turn_head' ? 'Whole-Body Turn' : opt.label}
                          </button>
                        );
                      })}
                    </div>
                    <p className={`text-[12px] ${mutedTextCls}`}>
                      Unrigged static GLB (0 bones): running whole-body breathing, stride bob & turn transforms instead of skeletal limb bending.
                    </p>
                  </>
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
                    Upload .GLB
                  </button>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[
                    ['Meshes', String(inspectionReport.meshCount)],
                    ['Triangles', inspectionReport.triangleCount.toLocaleString()],
                    ['Materials', String(inspectionReport.materialCount)],
                    ['4K Maps', String(inspectionReport.embeddedTextureCount)],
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
                    <p className="text-[12px] font-semibold text-[#0A84FF]">{t('verified_binary_findings', 'Verified Binary Findings')}</p>
                    {inspectionReport.warnings.map((w, i) => (
                      <p key={i} className="text-[12px] leading-snug">{w}</p>
                    ))}
                  </div>
                )}

                <div className={`p-3 rounded-xl space-y-1.5 ${subSurfaceCls}`}>
                  <p className="text-[12px] font-semibold">{t('non_destructive_rigging', 'Non-Destructive Rigging & Wardrobe Workflow')}</p>
                  {COMPATIBLE_RIGGING_WORKFLOW.map((step) => (
                    <p key={step.stage} className={`text-[11px] leading-snug ${mutedTextCls}`}>
                      <strong className={studioDark ? 'text-white' : 'text-black'}>{step.stage}:</strong>{' '}
                      {step.details}
                    </p>
                  ))}
                </div>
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
