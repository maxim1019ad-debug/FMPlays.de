import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KERB_HEIGHT, VOLLGAS_VERSION } from '../shared/constants.ts';
import type { DriveInput } from '../controls/input.ts';
import { cameraModeLabel, cameraModesFor, chaseCameraPose, type CameraMode } from '../sim/camera.ts';
import { advanceVehicle, createVehicleState, makeInput, resetVehicleState, type SurfaceKind, type VehicleInput } from '../sim/physics.ts';
import { respawnPose, startPose, surfaceAt } from '../sim/track.ts';
import {
  VEHICLES,
  formatSpeedKmh,
  getVehicle,
  vehicleModelUrl,
  type MoodId,
  type VehicleId,
  type VehicleKind,
  type VehicleSpec,
} from '../sim/vehicles.ts';
import { loadVollgasAssets, MOODS, type VollgasAssets } from './assets.ts';
import { VollgasAudio } from './audio.ts';
import { createParticles, type ParticleSystem } from './particles.ts';
import { buildVehicleVisual, type VehicleVisual } from './vehicleVisual.ts';
import { buildWorld, type VollgasWorld } from './world.ts';

export interface VollgasSnapshot {
  version: string;
  vehicleId: VehicleId;
  vehicleName: string;
  kind: VehicleKind;
  speedKmh: number;
  gear: number;
  gearLabel: string;
  rpmNorm: number;
  throttle: number;
  brake: number;
  surface: SurfaceKind;
  cameraMode: CameraMode;
  cameraLabel: string;
  mood: MoodId;
  skidding: boolean;
  wheelie: boolean;
  paused: boolean;
}

export interface VollgasEngineOptions {
  canvas: HTMLCanvasElement;
  input: DriveInput;
  vehicleId: VehicleId;
  mood: MoodId;
  cameraMode?: CameraMode;
  onSnapshot?: (snapshot: VollgasSnapshot) => void;
  onProgress?: (fraction: number) => void;
  onReady?: () => void;
  onError?: (message: string) => void;
  onVehicleChange?: (id: VehicleId) => void;
  onMoodChange?: (mood: MoodId) => void;
  onCameraChange?: (mode: CameraMode) => void;
}

export interface VollgasEngine {
  setPaused(paused: boolean): void;
  isPaused(): boolean;
  setVehicle(id: VehicleId): void;
  setMood(mood: MoodId): void;
  setCameraMode(mode: CameraMode): void;
  cycleCamera(): CameraMode;
  resetVehicle(): void;
  startAudio(): void;
  setMuted(muted: boolean): void;
  dispose(): void;
}

function disposeObject(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
          if (value && (value as THREE.Texture).isTexture) textures.add(value as THREE.Texture);
        }
        mat.dispose();
      }
    }
  });
  for (const tex of textures) tex.dispose();
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Erzeugt Renderer, Welt, Fahrzeuge, Sound und die Spielschleife für /vollgas. */
export function createVollgasEngine(options: VollgasEngineOptions): VollgasEngine {
  const { canvas, input } = options;
  const audio = new VollgasAudio();
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const pixelRatio = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, coarse ? 1.5 : 2);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    console.error('[Vollgas] WebGL-Start fehlgeschlagen:', error);
    options.onError?.('Dein Browser kann kein WebGL. Bitte öffne die Seite in einem aktuellen Browser.');
    const noop = () => undefined;
    return {
      setPaused: noop,
      isPaused: () => true,
      setVehicle: noop,
      setMood: noop,
      setCameraMode: noop,
      cycleCamera: () => 'chase',
      resetVehicle: noop,
      startAudio: noop,
      setMuted: noop,
      dispose: noop,
    };
  }

  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = MOODS[options.mood].exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 2600);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), MOODS[options.mood].bloomStrength, 0.55, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let disposed = false;
  let ready = false;
  let paused = true;
  let raf = 0;
  let lastNow = 0;
  let vehicleId: VehicleId = options.vehicleId;
  let mood: MoodId = options.mood;
  let cameraMode: CameraMode = options.cameraMode ?? 'chase';
  let spec: VehicleSpec = getVehicle(vehicleId);
  let assets: VollgasAssets | null = null;
  let world: VollgasWorld | null = null;
  let particles: ParticleSystem | null = null;
  const visuals = new Map<VehicleId, VehicleVisual>();
  const gltfRoots: THREE.Object3D[] = [];

  const state = createVehicleState(startPose());
  let ySmooth = 0;
  let emitAccum = 0;
  let snapshotAccum = 0;
  let lastDrive: VehicleInput = makeInput();
  let lastSurface: SurfaceKind = 'road';
  let snapCamera = true;

  const camMount = new THREE.Object3D();
  camMount.name = 'camera-mount';
  const camLook = new THREE.Object3D();
  camLook.name = 'camera-look';
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (w < 2 || h < 2) return;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (particles) {
      (particles.points.material as THREE.ShaderMaterial).uniforms.uPixelRatio!.value = renderer.getPixelRatio();
    }
  };
  resize();
  window.addEventListener('resize', resize);
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(canvas);

  const updateCameraMount = () => {
    const offset = cameraMode === 'cockpit' ? spec.cockpitCamera : spec.hoodCamera;
    camMount.position.set(offset[0], offset[1], offset[2]);
    camLook.position.set(offset[0], offset[1] - 0.05, offset[2] + 16);
  };

  const pushSnapshot = () => {
    const drive = lastDrive;
    const rpmNorm = clamp01((state.rpm - spec.idleRpm) / Math.max(1, spec.redline - spec.idleRpm));
    options.onSnapshot?.({
      version: VOLLGAS_VERSION,
      vehicleId,
      vehicleName: spec.name,
      kind: spec.kind,
      speedKmh: formatSpeedKmh(state.speed),
      gear: state.gear,
      gearLabel: state.gear < 0 ? 'R' : String(state.gear),
      rpmNorm,
      throttle: drive.throttle,
      brake: drive.brake,
      surface: lastSurface,
      cameraMode,
      cameraLabel: cameraModeLabel(cameraMode),
      mood,
      skidding: state.skid > 0.35,
      wheelie: state.wheelie > 0.15,
      paused,
    });
  };

  const applyMoodInternal = (next: MoodId) => {
    if (!assets || !world) return;
    mood = next;
    world.applyMood(mood, assets.hdr[mood], assets.env[mood]);
    renderer.toneMappingExposure = MOODS[mood].exposure;
    bloom.strength = MOODS[mood].bloomStrength * (coarse ? 0.8 : 1);
    for (const visual of visuals.values()) visual.setHeadlights(false);
    visuals.get(vehicleId)?.setHeadlights(MOODS[mood].headlights);
  };

  const setVehicleInternal = (id: VehicleId) => {
    if (id === vehicleId) return;
    const nextVisual = visuals.get(id);
    if (!nextVisual) return;
    const old = visuals.get(vehicleId);
    if (old) {
      old.root.removeFromParent();
      camMount.removeFromParent();
      camLook.removeFromParent();
      old.setHeadlights(false);
    }
    vehicleId = id;
    spec = getVehicle(id);
    if (cameraMode === 'cockpit' && spec.kind !== 'motorcycle') {
      // Autos haben keinen Innenraum: zurück auf die Verfolgerkamera.
      cameraMode = 'chase';
    }
    resetVehicleState(state, { x: state.x, z: state.z, yaw: state.yaw }, spec);
    if (world && world.isBlocked(state.x, state.z)) {
      resetVehicleState(state, respawnPose(state.x, state.z), spec);
    }
    ySmooth = 0;
    nextVisual.root.position.set(state.x, 0, state.z);
    nextVisual.root.rotation.set(0, state.yaw, 0);
    nextVisual.tilt.rotation.set(0, 0, 0);
    scene.add(nextVisual.root);
    nextVisual.tilt.add(camMount, camLook);
    nextVisual.setHeadlights(MOODS[mood].headlights);
    updateCameraMount();
    snapCamera = true;
    options.onVehicleChange?.(id);
  };

  const resetVehicleInternal = () => {
    resetVehicleState(state, respawnPose(state.x, state.z), spec);
    emitAccum = 0;
    snapCamera = true;
  };

  const updateCamera = (dt: number) => {
    const speedRatio = Math.min(1, Math.abs(state.speed) / spec.maxSpeed);
    if (cameraMode === 'chase') {
      const ideal = chaseCameraPose(state.x, state.z, state.yaw, speedRatio);
      if (spec.kind === 'motorcycle') {
        // Das Motorrad ist schmaler: Kamera etwas dichter heran und tiefer.
        const pull = 0.76;
        ideal.x = state.x + (ideal.x - state.x) * pull;
        ideal.z = state.z + (ideal.z - state.z) * pull;
        ideal.y = 2.35 + speedRatio * 0.3;
        ideal.ty = 1.05;
      }
      if (snapCamera) {
        camPos.set(ideal.x, ideal.y, ideal.z);
        camTarget.set(ideal.tx, ideal.ty, ideal.tz);
        camera.fov = ideal.fov;
      } else {
        const kPos = 1 - Math.exp(-6.5 * dt);
        const kTarget = 1 - Math.exp(-10 * dt);
        const kFov = 1 - Math.exp(-4 * dt);
        camPos.x += (ideal.x - camPos.x) * kPos;
        camPos.y += (ideal.y - camPos.y) * kPos;
        camPos.z += (ideal.z - camPos.z) * kPos;
        camTarget.x += (ideal.tx - camTarget.x) * kTarget;
        camTarget.y += (ideal.ty - camTarget.y) * kTarget;
        camTarget.z += (ideal.tz - camTarget.z) * kTarget;
        camera.fov += (ideal.fov - camera.fov) * kFov;
      }
      camera.position.copy(camPos);
      camera.lookAt(camTarget);
    } else {
      camMount.getWorldPosition(camPos);
      camLook.getWorldPosition(camTarget);
      camera.position.copy(camPos);
      camera.lookAt(camTarget);
      const targetFov = cameraMode === 'cockpit' ? 67 : 64;
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-8 * dt));
    }
    camera.updateProjectionMatrix();
    snapCamera = false;
  };

  const applyVisual = (dt: number, surface: SurfaceKind) => {
    const visual = visuals.get(vehicleId);
    if (!visual) return;
    const targetY = surface === 'kerb' ? KERB_HEIGHT : 0;
    ySmooth += (targetY - ySmooth) * (1 - Math.exp(-12 * dt));
    visual.root.position.set(state.x, ySmooth, state.z);
    visual.root.rotation.set(0, state.yaw, 0);
    visual.tilt.rotation.set(-state.pitch, 0, state.roll);
    for (const wheel of visual.wheels) wheel.rotation.x = state.wheelSpin;
    for (const pivot of visual.frontPivots) pivot.rotation.y = -state.steerAngle;
    if (visual.steerNode) visual.steerNode.quaternion.setFromAxisAngle(visual.steerAxis, -state.steerAngle * 0.8);
  };

  const emitParticles = (dt: number) => {
    if (!particles) return;
    const speed = Math.abs(state.speed);
    const wantSmoke = state.skid > 0.28 && speed > 4 && lastSurface !== 'offroad';
    const wantDust = lastSurface === 'offroad' && speed > 3;
    if (!wantSmoke && !wantDust) {
      emitAccum = 0;
      return;
    }
    emitAccum += dt * (wantSmoke ? 24 + state.skid * 52 : 14 + speed * 0.9);
    const fx = Math.sin(state.yaw);
    const fz = Math.cos(state.yaw);
    const rx = -fz;
    const rz = fx;
    const rear = spec.wheelBase * 0.5;
    while (emitAccum >= 1) {
      emitAccum -= 1;
      const side = (Math.random() * 2 - 1) * (spec.kind === 'car' ? 0.82 : 0.18);
      const px = state.x - fx * rear + rx * side + (Math.random() - 0.5) * 0.35;
      const pz = state.z - fz * rear + rz * side + (Math.random() - 0.5) * 0.35;
      const vx = state.vx * 0.22 + (Math.random() - 0.5) * 1.8 + rx * side * 1.4;
      const vz = state.vz * 0.22 + (Math.random() - 0.5) * 1.8 + rz * side * 1.4;
      if (wantSmoke) {
        const g = 0.78 + Math.random() * 0.14;
        particles.emit(px, ySmooth + 0.22 + Math.random() * 0.25, pz, vx, 0.8 + Math.random() * 1.0, vz, 1.2 + Math.random() * 1.3, 0.85 + Math.random() * 0.7, [g, g, g * 1.04], 0.32 + state.skid * 0.24);
      } else {
        const t = 0.72 + Math.random() * 0.14;
        particles.emit(px, ySmooth + 0.12 + Math.random() * 0.2, pz, vx, 0.45 + Math.random() * 0.7, vz, 1.1 + Math.random() * 1.1, 0.75 + Math.random() * 0.6, [t, t * 0.86, t * 0.64], 0.3);
      }
    }
  };

  const frame = (now: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (!ready || !world || !particles) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;

    lastDrive = paused ? makeInput() : input.read(dt);
    if (!paused) {
      advanceVehicle(state, lastDrive, dt, spec, (px, pz) => ({
        surface: surfaceAt(px, pz),
        isBlocked: (bx, bz) => world!.isBlocked(bx, bz),
      }));
    }
    lastSurface = surfaceAt(state.x, state.z);
    applyVisual(dt, lastSurface);
    world.update(dt, state.x, state.z);
    emitParticles(dt);
    particles.update(dt);
    updateCamera(dt);
    audio.update(state, spec, lastDrive.throttle, paused, dt);
    snapshotAccum += dt;
    if (snapshotAccum >= 0.07) {
      snapshotAccum = 0;
      pushSnapshot();
    }
    composer.render();
  };

  const init = async () => {
    try {
      if (!renderer.capabilities.isWebGL2) {
        options.onError?.('Dein Browser unterstützt WebGL 2 nicht. Bitte nutze einen aktuellen Browser.');
        return;
      }
      assets = await loadVollgasAssets(renderer, (f) => options.onProgress?.(f * 0.62));
      if (disposed) return;

      const loader = new GLTFLoader();
      let loaded = 0;
      for (const vehicle of VEHICLES) {
        const gltf = await loader.loadAsync(vehicleModelUrl(vehicle));
        if (disposed) return;
        gltfRoots.push(gltf.scene);
        const visual = buildVehicleVisual(vehicle, gltf.scene);
        visuals.set(vehicle.id, visual);
        loaded += 1;
        options.onProgress?.(0.62 + (0.28 * loaded) / VEHICLES.length);
      }
      if (disposed) return;

      world = buildWorld(scene, assets, { shadowMapSize: coarse ? 1024 : 2048 });
      particles = createParticles(190);
      scene.add(particles.points);

      spec = getVehicle(vehicleId);
      resetVehicleState(state, startPose(), spec);
      ySmooth = 0;

      const activeVisual = visuals.get(vehicleId)!;
      scene.add(activeVisual.root);
      activeVisual.tilt.add(camMount, camLook);
      updateCameraMount();
      applyMoodInternal(mood);

      resize();
      snapCamera = true;
      updateCamera(0);
      applyVisual(0, 'road');

      options.onProgress?.(1);
      ready = true;
      lastNow = performance.now();
      pushSnapshot();
      options.onReady?.();
      raf = requestAnimationFrame(frame);
    } catch (error) {
      console.error('[Vollgas] Laden fehlgeschlagen:', error);
      if (!disposed) {
        options.onError?.('Die Spielwelt konnte nicht geladen werden. Bitte lade die Seite neu.');
      }
    }
  };

  void init();

  return {
    setPaused: (next: boolean) => {
      paused = next;
      if (paused) input.reset();
      audio.setPaused(paused);
      lastNow = performance.now();
      pushSnapshot();
    },
    isPaused: () => paused,
    setVehicle: (id: VehicleId) => {
      setVehicleInternal(id);
      pushSnapshot();
    },
    setMood: (next: MoodId) => {
      applyMoodInternal(next);
      pushSnapshot();
    },
    setCameraMode: (mode: CameraMode) => {
      cameraMode = mode;
      updateCameraMount();
      snapCamera = true;
      pushSnapshot();
      options.onCameraChange?.(mode);
    },
    cycleCamera: () => {
      const order = cameraModesFor(spec.kind);
      const next = order[(order.indexOf(cameraMode) + 1) % order.length]!;
      cameraMode = next;
      updateCameraMount();
      snapCamera = true;
      pushSnapshot();
      options.onCameraChange?.(next);
      return next;
    },
    resetVehicle: () => {
      resetVehicleInternal();
      pushSnapshot();
    },
    startAudio: () => audio.start(),
    setMuted: (muted: boolean) => audio.setMuted(muted),
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      resizeObserver?.disconnect();
      audio.dispose();
      particles?.dispose();
      for (const visual of visuals.values()) visual.dispose();
      for (const root of gltfRoots) disposeObject(root);
      visuals.clear();
      world?.dispose();
      assets?.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
