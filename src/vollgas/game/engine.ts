import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KERB_HEIGHT, VOLLGAS_VERSION } from '../shared/constants.ts';
import type { DriveInput } from '../controls/input.ts';
import {
  cameraModeLabel,
  cameraModesFor,
  chaseCameraPose,
  decayTrauma,
  fovForMode,
  shakeOffset,
  type CameraMode,
} from '../sim/camera.ts';
import { advanceVehicle, createVehicleState, makeInput, resetVehicleState, type SurfaceKind, type VehicleInput } from '../sim/physics.ts';
import { PedestrianSystem } from '../sim/pedestrians.ts';
import { MANHOLES, respawnPose, roadRumbleAt, startPose, surfaceAt } from '../sim/track.ts';
import { createTrafficNetwork, signalAt, TrafficSystem, type TrafficNetwork } from '../sim/traffic.ts';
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
import { createPedestrianVisuals, type PedestrianVisuals } from './pedestrianVisual.ts';
import { createTrafficVisuals, type TrafficVisuals } from './trafficVisual.ts';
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
  /** Entwicklungsdaten: Draw-Calls, Dreiecke und Bildrate des letzten Bildes. */
  drawCalls: number;
  triangles: number;
  fps: number;
  pixelRatio: number;
  renderMs: number;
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

/** Radialer Unschärfe-Effekt für hohes Tempo (nur aktiv, wenn die Bildrate es hergibt). */
const SpeedBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uStrength: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    varying vec2 vUv;
    void main() {
      vec2 dir = vUv - vec2(0.5, 0.47);
      float edge = smoothstep(0.16, 0.7, length(dir));
      float w = uStrength * edge;
      vec3 col = vec3(0.0);
      for (int i = 0; i < 5; i++) {
        float t = float(i) / 4.0;
        col += texture2D(tDiffuse, vUv - dir * w * t * 0.055).rgb;
      }
      gl_FragColor = vec4(col / 5.0, 1.0);
    }
  `,
};

/** Erzeugt Renderer, Welt, Fahrzeuge, Sound und die Spielschleife für /vollgas. */
export function createVollgasEngine(options: VollgasEngineOptions): VollgasEngine {
  const { canvas, input } = options;
  const audio = new VollgasAudio();
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  // Pixelverhältnis auf höchstens 2 begrenzen (Handy-Schonung).
  const pixelRatioCap = 2;
  let pixelRatio = Math.min(rawDpr, pixelRatioCap);
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const blurParam = params.get('blur');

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
  // EIN Schattenlicht mit 1024er Karte; auf Handys das günstigere PCF.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = coarse ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.12, 2200);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.addPass(new RenderPass(scene, camera));
  const initMood = MOODS[options.mood];
  const bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), initMood.bloomStrength, initMood.bloomRadius, initMood.bloomThreshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const speedBlur = new ShaderPass(SpeedBlurShader);
  speedBlur.enabled = false;
  composer.addPass(speedBlur);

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
  let sparks: ParticleSystem | null = null;
  let network: TrafficNetwork | null = null;
  let traffic: TrafficSystem | null = null;
  let trafficVisual: TrafficVisuals | null = null;
  let peds: PedestrianSystem | null = null;
  let pedVisual: PedestrianVisuals | null = null;
  let simTime = 0;
  const visuals = new Map<VehicleId, VehicleVisual>();
  const gltfRoots: THREE.Object3D[] = [];

  const state = createVehicleState(startPose());
  let ySmooth = 0;
  let emitAccum = 0;
  let snapshotAccum = 0;
  let lastDrive: VehicleInput = makeInput();
  let lastSurface: SurfaceKind = 'road';
  let prevSurface: SurfaceKind = 'road';
  let prevRumble: string | null = null;
  let rumbleCooldown = 0;
  let accelSmooth = 0;
  let snapCamera = true;
  let trauma = 0;
  let shakeTime = 0;
  let prevWheelie = 0;
  let fpsEma = 60;
  let renderMsEma = 2;
  let lastDrawCalls = 0;
  let lastTriangles = 0;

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
    pixelRatio = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, pixelRatioCap);
    renderer.setPixelRatio(pixelRatio);
    composer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (particles) (particles.points.material as THREE.ShaderMaterial).uniforms.uPixelRatio!.value = renderer.getPixelRatio();
    if (sparks) (sparks.points.material as THREE.ShaderMaterial).uniforms.uPixelRatio!.value = renderer.getPixelRatio();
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
      drawCalls: lastDrawCalls,
      triangles: lastTriangles,
      fps: Math.round(fpsEma),
      pixelRatio: Math.round(pixelRatio * 100) / 100,
      renderMs: Math.round(renderMsEma * 10) / 10,
    });
  };

  const applyMoodInternal = (next: MoodId) => {
    if (!assets || !world) return;
    mood = next;
    const cfg = MOODS[mood];
    world.applyMood(mood, assets.hdr[mood], assets.env[mood]);
    renderer.toneMappingExposure = cfg.exposure;
    bloom.strength = cfg.bloomStrength;
    bloom.radius = cfg.bloomRadius;
    bloom.threshold = cfg.bloomThreshold;
    for (const visual of visuals.values()) visual.setHeadlights(false);
    visuals.get(vehicleId)?.setHeadlights(cfg.headlights);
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
      old.setBrake(false);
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
    trauma = 0;
    prevWheelie = 0;
    accelSmooth = 0;
    prevRumble = null;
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
    trauma = 0;
    prevWheelie = 0;
    accelSmooth = 0;
    snapCamera = true;
  };

  const updateCamera = (dt: number) => {
    const speedRatio = Math.min(1, Math.abs(state.speed) / spec.maxSpeed);
    const shake = shakeOffset(trauma, shakeTime);
    if (cameraMode === 'chase') {
      const ideal = chaseCameraPose(state.x, state.z, state.yaw, speedRatio);
      // Beim Beschleunigen zieht die Kamera kurz etwas nach hinten (gedämpft, kein Zucken).
      const pullBack = Math.max(0, Math.min(1, accelSmooth / 8));
      ideal.x -= Math.sin(state.yaw) * pullBack * 1.0;
      ideal.z -= Math.cos(state.yaw) * pullBack * 1.0;
      ideal.y += pullBack * 0.12;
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
      camera.position.set(camPos.x + shake.x, camPos.y + shake.y, camPos.z);
      camera.lookAt(camTarget.x + shake.yaw * 14, camTarget.y + shake.pitch * 14, camTarget.z);
      camera.rotateZ(shake.roll);
    } else {
      camMount.getWorldPosition(camPos);
      camLook.getWorldPosition(camTarget);
      camera.position.set(camPos.x + shake.x * 0.4, camPos.y + shake.y * 0.4, camPos.z);
      camera.lookAt(camTarget.x, camTarget.y + shake.pitch * 14, camTarget.z);
      camera.rotateZ(shake.roll * 0.65);
      const targetFov = fovForMode(cameraMode, speedRatio);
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
    // Ruck von Bordstein, Zebrastreifen oder Kanaldeckel: kurzer Hüpfer und Nicker, klingt schnell ab.
    const bump = state.bump;
    const bumpPhase = (1 - bump) * 28;
    visual.root.position.set(state.x, ySmooth + bump * 0.045 * Math.sin(bumpPhase), state.z);
    visual.root.rotation.set(0, state.yaw, 0);
    visual.tilt.rotation.set(
      -state.pitch + bump * 0.03 * Math.sin(bumpPhase * 1.4),
      0,
      state.roll + bump * 0.016 * Math.sin(bumpPhase * 1.6),
    );
    for (const wheel of visual.wheels) wheel.rotation.x = state.wheelSpin;
    for (const pivot of visual.frontPivots) pivot.rotation.y = -state.steerAngle;
    if (visual.steerNode) visual.steerNode.quaternion.setFromAxisAngle(visual.steerAxis, -state.steerAngle * 0.8);
    const braking =
      !paused &&
      Math.abs(state.speed) > 0.4 &&
      ((lastDrive.brake > 0.1 && state.speed > 0.3) || (lastDrive.handbrake && Math.abs(state.speed) > 1.2));
    visual.setBrake(braking);
  };

  const burstSparks = (nx: number, nz: number, count: number, strength: number) => {
    if (!sparks) return;
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = (1.5 + Math.random() * 4.5) * strength;
      sparks.emit(
        state.x + (Math.random() - 0.5) * 0.5,
        0.18 + Math.random() * 0.35,
        state.z + (Math.random() - 0.5) * 0.5,
        Math.cos(a) * s + nx * 2.2,
        1.2 + Math.random() * 3.2,
        Math.sin(a) * s + nz * 2.2,
        0.26 + Math.random() * 0.2,
        0.26 + Math.random() * 0.34,
        [1.0, 0.68 + Math.random() * 0.2, 0.28],
        0.95,
        -9.5,
      );
    }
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
    emitAccum += dt * (wantSmoke ? 26 + state.skid * 58 : 14 + speed * 0.9);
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
        const g = 0.74 + Math.random() * 0.16;
        particles.emit(px, ySmooth + 0.22 + Math.random() * 0.25, pz, vx, 0.8 + Math.random() * 1.0, vz, 1.2 + Math.random() * 1.3, 0.85 + Math.random() * 0.7, [g, g, g * 1.04], 0.3 + state.skid * 0.24);
      } else {
        const t = 0.68 + Math.random() * 0.14;
        particles.emit(px, ySmooth + 0.12 + Math.random() * 0.2, pz, vx, 0.45 + Math.random() * 0.7, vz, 1.1 + Math.random() * 1.1, 0.75 + Math.random() * 0.6, [t, t * 0.84, t * 0.62], 0.3);
      }
    }
  };

  const frame = (now: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (!ready || !world || !particles || !sparks) return;

    const rawDt = Math.max(0.001, (now - lastNow) / 1000);
    // Bildrate nur aus echten Bildabständen (nicht aus der Physik-Zeit) schätzen.
    if (rawDt < 1.5) fpsEma += (1 / rawDt - fpsEma) * 0.08;
    const dt = Math.min(0.05, rawDt);
    lastNow = now;
    shakeTime += dt;

    lastDrive = paused ? makeInput() : input.read(dt);
    const speedBefore = state.speed;
    if (!paused) {
      advanceVehicle(state, lastDrive, dt, spec, (px, pz) => ({
        surface: surfaceAt(px, pz),
        isBlocked: (bx, bz) => world!.isBlocked(bx, bz),
      }));
    }
    lastSurface = surfaceAt(state.x, state.z);
    const speedNow = Math.abs(state.speed);
    const speedNorm = clamp01(speedNow / spec.maxSpeed);
    const speedKmhNow = speedNow * 3.6;
    accelSmooth += ((paused ? 0 : Math.max(-12, Math.min(12, state.accelLong))) - accelSmooth) * (1 - Math.exp(-3 * dt));

    // Kurzer Ruck bei Bordsteinkante, Zebrastreifen und Kanaldeckel (kein Bremsen, nur ein Hüpfer).
    rumbleCooldown = Math.max(0, rumbleCooldown - dt);
    if (!paused && network) {
      const rumble = roadRumbleAt(state.x, state.z, network.junctions);
      const kerbHit = lastSurface === 'kerb' && prevSurface !== 'kerb';
      if (speedNow > 2.5 && rumbleCooldown <= 0 && (kerbHit || (rumble !== null && rumble !== prevRumble))) {
        const strength = clamp01(speedNow / 24 + 0.15);
        state.bump = Math.max(state.bump, strength);
        trauma = Math.min(1, trauma + 0.04 + 0.05 * strength);
        audio.bump(strength);
        rumbleCooldown = 0.16;
      }
      prevRumble = rumble;
    }
    prevSurface = lastSurface;

    // Trauma: Aufprall, Gelände, Bordsteine, hohes Tempo und Wheelie-Landung.
    const fx = Math.sin(state.yaw);
    const fz = Math.cos(state.yaw);
    if (state.collision && Math.abs(speedBefore) > 2.2) {
      trauma = Math.min(1, trauma + 0.34 + Math.min(0.4, Math.abs(speedBefore) * 0.014));
      burstSparks(fx, fz, 14, 1.0);
    }
    if (!paused && lastSurface === 'offroad' && speedNow > 5) {
      trauma = Math.min(0.55, trauma + dt * 0.5);
    } else if (!paused && lastSurface === 'kerb' && speedNow > 9) {
      trauma = Math.min(0.3, trauma + dt * 0.18);
    } else if (!paused && speedNorm > 0.8) {
      trauma = Math.min(0.3, trauma + dt * 0.9 * (speedNorm - 0.76));
    }
    // Leichtes Wackeln ab 120 km/h (gedeckelt, damit es nicht zappelig wird).
    if (!paused && speedKmhNow > 120) {
      trauma = Math.max(trauma, Math.min(0.2, ((speedKmhNow - 120) / 160) * 0.2));
    }
    if (prevWheelie > 0.35 && state.wheelie < 0.12) {
      trauma = Math.min(1, trauma + 0.22);
      const rearX = state.x - fx * spec.wheelBase * 0.5;
      const rearZ = state.z - fz * spec.wheelBase * 0.5;
      for (let i = 0; i < 8; i += 1) {
        const a = Math.random() * Math.PI * 2;
        sparks?.emit(rearX, 0.14, rearZ, Math.cos(a) * (1 + Math.random() * 2.2) - fx * 1.5, 0.6 + Math.random() * 1.4, Math.sin(a) * (1 + Math.random() * 2.2) - fz * 1.5, 0.24, 0.28 + Math.random() * 0.2, [1.0, 0.66, 0.26], 0.85, -9);
      }
    }
    prevWheelie = state.wheelie;
    trauma = decayTrauma(trauma, dt);

    // Verkehr und Fußgänger laufen nur, solange das Spiel läuft (nicht im Pausenmenü).
    if (!paused) {
      simTime += dt;
      traffic?.update(dt, simTime, { x: state.x, z: state.z, vx: state.vx, vz: state.vz });
      peds?.update(dt, simTime);
    }
    trafficVisual?.update(simTime, state.x, state.z);
    pedVisual?.update(dt, simTime, state.x, state.z);

    applyVisual(dt, lastSurface);
    world.update(dt, state.x, state.z);
    emitParticles(dt);
    particles.update(dt);
    sparks.update(dt);
    updateCamera(dt);
    audio.update(state, spec, lastDrive.throttle, paused, dt);

    // Motion Blur nur bei hohem Tempo und guter Bildrate (oder per ?blur=1 erzwungen).
    const blurAllowed = blurParam === '1' || (blurParam !== '0' && fpsEma > 48);
    const speedBlurAmount = clamp01((speedNorm - 0.68) / 0.3) * 0.9;
    // ?blur=1 erzwingt eine sichtbare Unschärfe (nur zur Kontrolle im Entwicklungsmodus).
    const blurAmount = blurParam === '1' ? Math.max(0.35, speedBlurAmount) : blurAllowed ? speedBlurAmount : 0;
    speedBlur.enabled = blurAmount > 0.02;
    speedBlur.uniforms.uStrength!.value = blurAmount;

    snapshotAccum += dt;
    if (snapshotAccum >= 0.07) {
      snapshotAccum = 0;
      pushSnapshot();
    }

    renderer.info.reset();
    const tRender = performance.now();
    composer.render();
    const renderCost = performance.now() - tRender;
    if (renderCost < 200) renderMsEma += (renderCost - renderMsEma) * 0.1;
    lastDrawCalls = renderer.info.render.calls;
    lastTriangles = renderer.info.render.triangles;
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

      world = buildWorld(scene, assets, { shadowMapSize: 1024 });
      particles = createParticles(200);
      scene.add(particles.points);
      sparks = createParticles(64, { additive: true });
      scene.add(sparks.points);

      spec = getVehicle(vehicleId);
      resetVehicleState(state, startPose(), spec);
      // ?spawn=x,z,yaw setzt den Startpunkt (nur zur Kontrolle im Entwicklungsmodus).
      const spawnParam = params.get('spawn');
      if (spawnParam) {
        const [sx, sz, syaw] = spawnParam.split(',').map(Number);
        if (sx !== undefined && sz !== undefined && syaw !== undefined && [sx, sz, syaw].every(Number.isFinite)) {
          resetVehicleState(state, { x: sx, z: sz, yaw: syaw }, spec);
          if (world.isBlocked(state.x, state.z)) resetVehicleState(state, respawnPose(state.x, state.z), spec);
        }
      }
      ySmooth = 0;

      // Verkehr (Spur-Netz, Ampeln, Bots) und Fußgänger aufbauen.
      network = createTrafficNetwork();
      traffic = new TrafficSystem(network, { x: state.x, z: state.z });
      trafficVisual = createTrafficVisuals(scene, network, traffic);
      peds = new PedestrianSystem(network);
      options.onProgress?.(0.94);
      pedVisual = await createPedestrianVisuals(scene, peds);
      if (disposed) return;
      simTime = 0;
      // ?warp=Sekunden lässt Verkehr und Fußgänger vor dem ersten Bild laufen (nur zur Kontrolle).
      const warp = Number(params.get('warp') ?? '0');
      if (Number.isFinite(warp) && warp > 0) {
        const playerAt = { x: state.x, z: state.z, vx: 0, vz: 0 };
        const steps = Math.min(120, warp) * 30;
        for (let i = 0; i < steps; i += 1) {
          simTime += 1 / 30;
          traffic.update(1 / 30, simTime, playerAt);
          peds.update(1 / 30, simTime);
        }
      }
      if (import.meta.env.DEV) {
        const w = window as unknown as Record<string, unknown>;
        w.__vollgasDebug = () => ({
          time: Math.round(simTime * 10) / 10,
          player: { x: Math.round(state.x * 10) / 10, z: Math.round(state.z * 10) / 10 },
          traffic: traffic!.debug(simTime),
          signals: network!.junctions.map((j) => {
            const c = signalAt(network!, j.index, simTime);
            return { j: j.index, road: j.road.id, phase: c.phase, ring: c.ring, side: c.side, ped: c.ped };
          }),
          peds: peds!.debug(),
          audio: audio.debug(),
          physics: {
            speed: Math.round(state.speed * 100) / 100,
            kmh: Math.round(state.speed * 36) / 10,
            lateralSpeed: Math.round(state.lateralSpeed * 100) / 100,
            yawRate: Math.round(state.yawRate * 1000) / 1000,
            rpm: Math.round(state.rpm),
            gear: state.gear,
            accelLong: Math.round(state.accelLong * 100) / 100,
            steerAngle: Math.round(state.steerAngle * 1000) / 1000,
            pitch: Math.round(state.pitch * 1000) / 1000,
            roll: Math.round(state.roll * 1000) / 1000,
            wheelie: Math.round(state.wheelie * 100) / 100,
            skid: Math.round(state.skid * 100) / 100,
            frontLoad: Math.round(state.frontLoad),
            rearLoad: Math.round(state.rearLoad),
            bump: Math.round(state.bump * 100) / 100,
            shiftTimer: Math.round(state.shiftTimer * 1000) / 1000,
            clamp: state.collision,
          },
          camera: { fov: Math.round(camera.fov * 10) / 10, x: camPos.x, y: camPos.y, z: camPos.z, trauma: Math.round(trauma * 100) / 100, pullBack: Math.round(Math.max(0, Math.min(1, accelSmooth / 8)) * 100) / 100 },
          manholes: MANHOLES.length,
        });
      }

      const activeVisual = visuals.get(vehicleId)!;
      scene.add(activeVisual.root);
      activeVisual.tilt.add(camMount, camLook);
      updateCameraMount();
      applyMoodInternal(mood);

      resize();
      snapCamera = true;
      updateCamera(0);
      applyVisual(0, 'road');
      trafficVisual.update(simTime, state.x, state.z);
      pedVisual?.update(0, simTime, state.x, state.z);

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
      sparks?.dispose();
      trafficVisual?.dispose();
      pedVisual?.dispose();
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
