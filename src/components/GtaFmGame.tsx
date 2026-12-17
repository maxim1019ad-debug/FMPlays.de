import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import {
  ArrowLeft,
  Camera,
  Car,
  Check,
  Compass,
  Flag,
  Gauge,
  Hand,
  Loader2,
  Lock,
  MapPin,
  Maximize2,
  Package,
  Radio,
  RotateCw,
  Settings,
  Smartphone,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  GTA_BARRIERS,
  GTA_BLOCK_BOUNDS,
  GTA_BUILDINGS,
  GTA_CAMERA_MODES,
  GTA_CITY_ROAD_MAX_Z,
  GTA_COLLIDERS,
  GTA_CONNECTORS,
  GTA_DELIVERY_MISSION_ID,
  GTA_DELIVERY_STOPS,
  GTA_DELIVERY_TIME_LIMIT_SEC,
  GTA_DRIFT_YARD,
  GTA_FM_VERSION,
  GTA_LEADERBOARD_MAX_ENTRIES,
  GTA_PARKING_BAYS,
  GTA_PHYSICS_WORLD,
  GTA_PROPS,
  GTA_RACE_COUNTDOWN_SEC,
  GTA_RACE_LAPS,
  GTA_RACE_START_GRID,
  GTA_RACE_TOTAL_CHECKPOINTS,
  GTA_RACE_TRACK_ID,
  GTA_RADIO_STATIONS,
  GTA_ROAD_HALF_WIDTH,
  GTA_ROAD_X,
  GTA_ROAD_Z,
  GTA_SOUTH_ZONE,
  GTA_SPEEDWAY,
  GTA_SPOTS,
  GTA_TRACK_GATES,
  GTA_VEHICLES,
  addLocalGtaLeaderboardEntry,
  collidesAtGta,
  computeGtaCameraPosition,
  createGtaDeliveryState,
  createGtaRaceState,
  createGtaTrackState,
  createInitialGtaPlayerState,
  createInitialGtaTestVehicleState,
  formatGtaDeliveryTime,
  formatGtaLapTime,
  getGtaDeliveryStop,
  getGtaGraphicsProfile,
  getGtaGroundHeight,
  getGtaParkingBayRect,
  getGtaRaceCheckpointGate,
  getGtaTestVehicleCollider,
  getGtaVehicleSpec,
  getNearestGtaSpot,
  interactWithGtaSpot,
  isNearGtaTestVehicle,
  loadLocalGtaLeaderboard,
  loadStoredGtaDeliveryBestMs,
  loadStoredGtaBestLap,
  loadStoredGtaProgress,
  loadStoredGtaVehicleId,
  normalizeGtaLeaderboardEntries,
  resolveGtaQualityTier,
  saveStoredGtaBestLap,
  saveStoredGtaDeliveryBestMs,
  saveStoredGtaProgress,
  saveStoredGtaVehicleId,
  startGtaDelivery,
  startGtaRace,
  stepGtaDelivery,
  stepGtaPlayer,
  stepGtaRace,
  stepGtaTrackLap,
  type GtaCameraMode,
  type GtaDeliveryPhase,
  type GtaDeliveryState,
  type GtaDeliveryStop,
  type GtaLeaderboardEntry,
  type GtaParkingBay,
  type GtaPlayerState,
  type GtaProgress,
  type GtaRacePhase,
  type GtaRaceState,
  type GtaSpot,
  type GtaTrackState,
  type GtaVehicleId,
  type GtaVehicleSpec,
} from '../data/gtaFm';
import { GTA_HDRI_FILE, type GtaPbrSetName } from '../data/gtaFmAssets';
import {
  GTA_ENV_BOLLARDS,
  GTA_ENV_BUILDINGS,
  GTA_ENV_GREENERY,
  GTA_ENV_GROUND_PATCHES,
  GTA_ENV_LAMPS,
  GTA_ENV_PROPS,
  GTA_ENV_TIRE_STACKS,
  type GtaEnvDensity,
  type GtaEnvPlacement,
} from '../data/gtaFmEnvironment';
import { GtaFmAudio } from '../game/gtaFmAudio';
import { GtaModelLibrary, type GtaCarWheelRef } from '../game/gtaFmModels';
import {
  GtaPbrLibrary,
  tileBoxGeometryUv,
  tileUvAttribute,
  type GtaPbrApplyOptions,
} from '../game/gtaFmPbr';
import {
  computeJoystickVector,
  mapJoystickToDrive,
  mapJoystickToWalk,
} from '../game/gtaTouchControls';
import {
  getDriveCameraRig,
  getVehicleSpeedKmh,
  shortestAngleDelta,
  smoothChaseCamera,
  stepVehicle,
  type VehicleState,
} from '../game/gtaFmPhysics';
import {
  createGtaTrafficCars,
  getGtaTrafficColliders,
  stepGtaTraffic,
  type GtaTrafficCar,
} from '../game/gtaTraffic';
import {
  fetchGtaFmLeaderboard,
  submitGtaFmRaceTime,
  verifyGtaFmAccess,
} from '../portal/apiClient';
import {
  createAsphaltTexture,
  createAwningTexture,
  createBlobShadowTexture,
  createCheckeredTexture,
  createConcreteTexture,
  createDriftPadTexture,
  createGrassTexture,
  createLabelTexture,
  createPaintedBillboardTexture,
  createPaintedSignTexture,
  createPaintedStorefrontTexture,
  createPierTexture,
  createRadialGlowTexture,
  createSidewalkTexture,
  createStreetSignTexture,
  createSunsetEnvironmentTexture,
  hexToCss,
} from '../game/gtaFmSceneTextures';
import type { GraphicsQuality, PortalSettings as PortalSettingsConfig } from '../utils/portalLogic';
import { useDeviceProfile } from '../utils/useDeviceProfile';

interface GtaFmGameProps {
  /** ID des serverseitig verifizierten Admin-Kontos (GTA FM ist aktuell Admin-Beta). */
  adminAccountId: string;
  playerName: string;
  audioEnabled: boolean;
  audioVolume: number;
  graphicsQuality: GraphicsQuality;
  lowSpecMode: boolean;
  onUpdatePortalSettings: (next: Partial<PortalSettingsConfig>) => void;
  onExit: () => void;
}

interface DialogueState {
  title: string;
  body: string;
  accentHex: number;
}

interface RaceUiState {
  phase: GtaRacePhase;
  countdown: number;
  lap: number;
  checkpointIndex: number;
  lastLapTime: number | null;
  bestLapTime: number | null;
  totalTime: number | null;
}

interface RaceSubmitState {
  status: 'idle' | 'sending' | 'saved' | 'local';
  rank: number | null;
  message: string | null;
}

interface DeliveryUiState {
  phase: GtaDeliveryPhase;
  stopIndex: number;
  remaining: number;
  totalTime: number | null;
  bestMs: number | null;
  isBest: boolean;
}

const IDLE_RACE_UI: RaceUiState = {
  phase: 'idle',
  countdown: 0,
  lap: 1,
  checkpointIndex: 0,
  lastLapTime: null,
  bestLapTime: null,
  totalTime: null,
};

const MOVEMENT_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
  'Space',
]);

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = false,
  receive = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

function addRoundedBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  radius: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = false,
  receive = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

/** Box mit gekachelten UVs in Weltmaßen (für PBR-Texturen mit Repeat = 1). */
function addTiledBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  tileMeters: number,
  cast = false,
  receive = false,
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(w, h, d);
  tileBoxGeometryUv(geometry, w, h, d, tileMeters);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

/** Plane mit gekachelten UVs in Weltmaßen; liegt flach (XZ) und zeigt nach oben. */
function addTiledPlane(
  parent: THREE.Object3D,
  w: number,
  d: number,
  tileMeters: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  receive = true,
): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(w, d);
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  tileUvAttribute(uv, w / tileMeters, d / tileMeters);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

/** Sichtbarkeit der Umgebungs-Dichte nach Leistungsstufe (Low = sparsam, High = alles). */
function envDensityVisible(density: GtaEnvDensity | undefined, level: number): boolean {
  if (!density || density === 'all') return true;
  if (density === 'normal') return level >= 1;
  return level >= 2;
}

/** Bodenhöhe für Umgebungs-Props aus der Lage (Gehweg, Süd-Zone, Grünfläche, Pflaster). */
function envGroundY(x: number, z: number): number {
  if (z >= 142) {
    for (const patch of GTA_ENV_GROUND_PATCHES) {
      if (
        patch.material === 'grass' &&
        x >= patch.minX &&
        x <= patch.maxX &&
        z >= patch.minZ &&
        z <= patch.maxZ
      ) {
        return patch.y + 0.004;
      }
    }
    return 0.026;
  }
  // Gehwege entlang der Stadtstraßen (Breite 5,6 m ab Straßenrand)
  if (x >= GTA_BLOCK_BOUNDS.minX && x <= GTA_BLOCK_BOUNDS.maxX) {
    for (const rz of GTA_ROAD_Z) {
      const dz = Math.abs(z - rz);
      if (dz >= 4.0 && dz <= 9.9 && z <= 141.9 && z >= -40) return 0.18;
    }
  }
  if (z >= GTA_BLOCK_BOUNDS.minZ && z <= GTA_CITY_ROAD_MAX_Z + GTA_ROAD_HALF_WIDTH + 5.7) {
    for (const rx of GTA_ROAD_X) {
      const dx = Math.abs(x - rx);
      if (dx >= 4.0 && dx <= 9.9) return 0.18;
    }
  }
  if (z <= 141.9 && z >= GTA_BLOCK_BOUNDS.minZ && x >= GTA_BLOCK_BOUNDS.minX && x <= GTA_BLOCK_BOUNDS.maxX) {
    for (const patch of GTA_ENV_GROUND_PATCHES) {
      if (
        patch.id.startsWith('park-lawn') &&
        x >= patch.minX &&
        x <= patch.maxX &&
        z >= patch.minZ &&
        z <= patch.maxZ
      ) {
        return patch.y + 0.003;
      }
    }
    return 0.012;
  }
  return 0.012;
}

/** Setzt Schatten für neu hinzugefügte GLB-Props und optional Natur-Materialwerte. */
function markShadows(root: THREE.Object3D, cast: boolean, receive: boolean): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
  });
}

function buildPlayerModel(shadows: boolean) {
  const group = new THREE.Group();
  const hoodieMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.55,
    metalness: 0.08,
    emissive: 0x0a2a66,
    emissiveIntensity: 0.35,
  });
  const hoodieDark = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x151c2c, roughness: 0.8 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2c18b, roughness: 0.65 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.7 });
  const neonMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.8,
    roughness: 0.25,
  });
  const backpackMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });

  // Torso (hoodie)
  const torso = addRoundedBox(group, 0.64, 0.78, 0.4, 0.16, hoodieMat, 0, 1.2, 0, shadows);
  addBox(group, 0.66, 0.09, 0.42, neonMat, 0, 1.32, 0, false);
  addRoundedBox(group, 0.4, 0.26, 0.06, 0.05, hoodieDark, 0, 1.02, 0.205);
  // Hood collar
  const hood = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.075, 8, 18), hoodieDark);
  hood.rotation.x = Math.PI / 2;
  hood.position.set(0, 1.6, -0.04);
  group.add(hood);
  // Backpack with LED strip
  addRoundedBox(group, 0.44, 0.54, 0.24, 0.08, backpackMat, 0, 1.22, -0.34, shadows);
  addBox(group, 0.32, 0.05, 0.03, neonMat, 0, 1.28, -0.47, false);

  // Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.82, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 16), skinMat);
  head.castShadow = shadows;
  headGroup.add(head);
  // Beanie cap
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.255, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.7 }),
  );
  cap.position.y = 0.045;
  headGroup.add(cap);
  const capBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.255, 0.26, 0.09, 20),
    new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.6 }),
  );
  capBand.position.y = 0.07;
  headGroup.add(capBand);
  // Neon visor
  addRoundedBox(headGroup, 0.34, 0.09, 0.06, 0.025, neonMat, 0, 0.03, 0.215);
  // Headphones
  const cupMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.4,
    metalness: 0.5,
    emissive: 0x22d3ee,
    emissiveIntensity: 0.8,
  });
  for (const side of [-1, 1]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 14), cupMat);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(side * 0.255, 0.02, 0);
    headGroup.add(cup);
  }
  group.add(headGroup);

  // Legs (pivot at hips)
  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.16, 0.9, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.5, 5, 10), pantsMat);
    leg.position.y = -0.32;
    leg.castShadow = shadows;
    hip.add(leg);
    addRoundedBox(hip, 0.2, 0.14, 0.36, 0.055, shoeMat, 0, -0.64, 0.07, shadows);
    addBox(hip, 0.21, 0.045, 0.38, soleMat, 0, -0.71, 0.07);
    group.add(hip);
    return hip;
  };
  const legLeft = makeLeg(-1);
  const legRight = makeLeg(1);

  // Arms (pivot at shoulders)
  const makeArm = (side: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.42, 1.47, 0);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.44, 5, 10), hoodieMat);
    arm.position.y = -0.26;
    arm.castShadow = shadows;
    shoulder.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), skinMat);
    hand.position.y = -0.54;
    shoulder.add(hand);
    shoulder.rotation.z = side * 0.1;
    group.add(shoulder);
    return shoulder;
  };
  const armLeft = makeArm(-1);
  const armRight = makeArm(1);

  return { group, torso, headGroup, legLeft, legRight, armLeft, armRight };
}

function buildCar(colorHex: number, shadows: boolean, glowPlaneMat?: THREE.Material) {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.24,
    metalness: 0.72,
    envMapIntensity: 1.4,
  });
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x0a0f1b, roughness: 0.7, metalness: 0.3 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1626,
    roughness: 0.06,
    metalness: 0.92,
    envMapIntensity: 1.8,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x090c13, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xb8c2d6,
    roughness: 0.22,
    metalness: 0.92,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff4cf,
    emissive: 0xfff0bd,
    emissiveIntensity: 2.4,
    toneMapped: false,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff4d5e,
    emissive: 0xff2440,
    emissiveIntensity: 2,
    toneMapped: false,
  });

  addRoundedBox(group, 1.94, 0.5, 4.05, 0.17, paint, 0, 0.72, 0, shadows);
  addRoundedBox(group, 1.7, 0.5, 2.0, 0.16, glassMat, 0, 1.15, -0.14, shadows);
  addRoundedBox(group, 1.56, 0.09, 1.66, 0.04, paint, 0, 1.43, -0.16, shadows);
  addRoundedBox(group, 1.9, 0.2, 0.2, 0.06, darkTrim, 0, 0.5, 2.0);
  addRoundedBox(group, 1.9, 0.2, 0.2, 0.06, darkTrim, 0, 0.5, -2.0);
  // side skirts
  addBox(group, 0.08, 0.16, 2.6, darkTrim, -0.97, 0.46, 0);
  addBox(group, 0.08, 0.16, 2.6, darkTrim, 0.97, 0.46, 0);
  // mirrors
  addBox(group, 0.16, 0.08, 0.12, paint, -1.02, 1.06, 0.62);
  addBox(group, 0.16, 0.08, 0.12, paint, 1.02, 1.06, 0.62);

  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.28, 18);
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12);
  const wheels: Array<{ pivot: THREE.Group; spin: THREE.Group; front: boolean }> = [];
  for (const [wx, wz] of [
    [-0.92, 1.3],
    [0.92, 1.3],
    [-0.92, -1.3],
    [0.92, -1.3],
  ]) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.36, wz);
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = shadows;
    spin.add(tire);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.z = Math.PI / 2;
    spin.add(rim);
    pivot.add(spin);
    group.add(pivot);
    wheels.push({ pivot, spin, front: wz > 0 });
  }
  group.userData.wheels = wheels;
  group.userData.tailMat = tailMat;

  addRoundedBox(group, 0.42, 0.14, 0.07, 0.03, headMat, -0.6, 0.76, 2.03);
  addRoundedBox(group, 0.42, 0.14, 0.07, 0.03, headMat, 0.6, 0.76, 2.03);
  addRoundedBox(group, 0.46, 0.12, 0.07, 0.03, tailMat, -0.58, 0.78, -2.03);
  addRoundedBox(group, 0.46, 0.12, 0.07, 0.03, tailMat, 0.58, 0.78, -2.03);
  // license plate
  addBox(
    group,
    0.5,
    0.14,
    0.03,
    new THREE.MeshBasicMaterial({ color: 0xdfe7f5, toneMapped: false }),
    0,
    0.62,
    -2.09,
  );

  if (glowPlaneMat) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 4.6), glowPlaneMat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(0, 0.06, 3.7);
    group.add(beam);
    const under = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 5.2),
      new THREE.MeshBasicMaterial({
        map: (glowPlaneMat as THREE.MeshBasicMaterial).map,
        color: colorHex,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    under.rotation.x = -Math.PI / 2;
    under.position.set(0, 0.045, 0);
    group.add(under);
  }
  return group;
}

function createLightConeMaterial(colorHex: number, strength: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uStrength: { value: strength },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uStrength;
      varying vec2 vUv;
      void main() {
        float alpha = pow(clamp(vUv.y, 0.0, 1.0), 1.9) * uStrength;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

function buildLamp(rotationY: number, shadows: boolean) {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x5c6468, roughness: 0.5, metalness: 0.65 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.42, 12), metal);
  base.position.y = 0.21;
  group.add(base);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.1, 4.6, 10), metal);
  pole.position.y = 2.5;
  pole.castShadow = shadows;
  group.add(pole);
  addRoundedBox(group, 1.4, 0.08, 0.09, 0.03, metal, 0.62, 4.86, 0);
  addRoundedBox(group, 0.72, 0.13, 0.32, 0.05, metal, 1.24, 4.8, 0);
  addBox(
    group,
    0.56,
    0.04,
    0.22,
    new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 0.4, metalness: 0.15 }),
    1.24,
    4.72,
    0,
  );
  group.rotation.y = rotationY;
  return group;
}

/** Flutlicht-Mast für Drift-Gelände und Speedway: Stahlmast mit Traverse und ausgeschalteten Scheinwerfern. */
function buildFloodlight(shadows: boolean) {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x6a7276, roughness: 0.5, metalness: 0.65 });
  const concreteBase = new THREE.MeshStandardMaterial({ color: 0x9c9890, roughness: 0.9 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.4, 0.9), concreteBase);
  base.position.y = 0.2;
  base.castShadow = shadows;
  group.add(base);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, 9.2, 10), metal);
  pole.position.y = 4.9;
  pole.castShadow = shadows;
  group.add(pole);
  addRoundedBox(group, 2.7, 0.16, 0.16, 0.04, metal, 0, 9.35, 0, shadows);
  addRoundedBox(group, 2.5, 0.26, 0.42, 0.05, metal, 0, 9.62, 0, shadows);
  const lampBody = new THREE.MeshStandardMaterial({ color: 0x3c4246, roughness: 0.55, metalness: 0.5 });
  const lampGlass = new THREE.MeshStandardMaterial({ color: 0xbfc4c2, roughness: 0.25, metalness: 0.15, envMapIntensity: 0.8 });
  for (let i = 0; i < 4; i++) {
    const lx = -0.84 + i * 0.56;
    addBox(group, 0.44, 0.26, 0.3, lampBody, lx, 9.6, 0.02, shadows);
    addBox(group, 0.38, 0.06, 0.2, lampGlass, lx, 9.46, 0.06);
  }
  // Streben für den Gittermast-Look
  for (const side of [-1, 1]) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.6, 0.06), metal);
    brace.position.set(side * 0.32, 8.0, 0);
    brace.rotation.z = side * 0.22;
    group.add(brace);
  }
  return group;
}

function buildPalm(shadows: boolean) {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.95 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 3.9, 9), trunkMat);
  trunk.position.y = 1.95;
  trunk.rotation.z = 0.04;
  trunk.castShadow = shadows;
  group.add(trunk);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4f6b3a, roughness: 0.85 });
  const leafDark = new THREE.MeshStandardMaterial({ color: 0x3d5730, roughness: 0.88 });
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 10, 8),
      i % 2 === 0 ? leafMat : leafDark,
    );
    leaf.scale.set(2.4, 0.16, 0.62);
    const angle = (i / 7) * Math.PI * 2;
    leaf.position.set(Math.cos(angle) * 0.95, 3.98, Math.sin(angle) * 0.95);
    leaf.rotation.y = -angle;
    leaf.rotation.z = 0.32;
    leaf.castShadow = shadows;
    group.add(leaf);
  }
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), leafDark);
  crown.position.y = 3.92;
  group.add(crown);
  return group;
}

function buildTrafficLight(rotationY: number) {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x1b2335, roughness: 0.5, metalness: 0.7 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 3.9, 10), metal);
  pole.position.y = 1.95;
  group.add(pole);
  addRoundedBox(group, 1.5, 0.08, 0.08, 0.02, metal, 0.68, 3.75, 0);
  addRoundedBox(group, 0.36, 1.05, 0.32, 0.08, new THREE.MeshStandardMaterial({ color: 0x0a1120, roughness: 0.7 }), 1.28, 3.15, 0);
  const lensGeo = new THREE.SphereGeometry(0.1, 12, 10);
  const red = new THREE.Mesh(
    lensGeo,
    new THREE.MeshStandardMaterial({ color: 0x3b0a10, emissive: 0xff2d45, emissiveIntensity: 0.15 }),
  );
  red.position.set(1.28, 3.46, 0.17);
  group.add(red);
  const amber = new THREE.Mesh(
    lensGeo,
    new THREE.MeshStandardMaterial({ color: 0x3b2a08, emissive: 0xffb020, emissiveIntensity: 0.12 }),
  );
  amber.position.set(1.28, 3.15, 0.17);
  group.add(amber);
  const green = new THREE.Mesh(
    lensGeo,
    new THREE.MeshStandardMaterial({
      color: 0x6f9a6a,
      emissive: 0x3f7a4a,
      emissiveIntensity: 0.4,
    }),
  );
  green.position.set(1.28, 2.84, 0.17);
  group.add(green);
  group.rotation.y = rotationY;
  return group;
}

function buildBench() {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a4a2c, roughness: 0.8 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x1b2335, roughness: 0.45, metalness: 0.75 });
  addRoundedBox(group, 1.9, 0.1, 0.56, 0.03, wood, 0, 0.52, 0);
  addRoundedBox(group, 1.9, 0.46, 0.09, 0.03, wood, 0, 0.88, -0.25);
  for (const x of [-0.76, 0.76]) {
    addBox(group, 0.1, 0.5, 0.5, metal, x, 0.25, 0);
    addBox(group, 0.08, 0.6, 0.08, metal, x, 0.72, -0.26);
  }
  return group;
}

function buildHydrant() {
  const group = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xd13a3a, roughness: 0.55, metalness: 0.25 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.62, 12), red);
  body.position.y = 0.31;
  group.add(body);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), red);
  cap.position.y = 0.66;
  group.add(cap);
  for (const x of [-0.2, 0.2]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 10), red);
    nozzle.rotation.z = Math.PI / 2;
    nozzle.position.set(x, 0.45, 0);
    group.add(nozzle);
  }
  return group;
}

function buildBin() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x24503f, roughness: 0.6, metalness: 0.3 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.78, 12), mat);
  body.position.y = 0.39;
  group.add(body);
  const lid = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.045, 8, 16), mat);
  lid.rotation.x = Math.PI / 2;
  lid.position.y = 0.8;
  group.add(lid);
  return group;
}

function buildPlanter() {
  const group = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9a958c, roughness: 0.92, metalness: 0.02 });
  addRoundedBox(group, 1.5, 0.55, 1.5, 0.08, concrete, 0, 0.28, 0, true, true);
  addBox(group, 1.25, 0.08, 1.25, new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 }), 0, 0.57, 0);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x4f6b3a, roughness: 0.88 });
  const bushLight = new THREE.MeshStandardMaterial({ color: 0x627d48, roughness: 0.86 });
  const offsets: Array<[number, number, number, number]> = [
    [0, 0.9, 0, 0.42],
    [-0.34, 0.8, 0.24, 0.3],
    [0.32, 0.82, -0.2, 0.32],
    [0.18, 0.78, 0.32, 0.25],
    [-0.2, 0.8, -0.3, 0.27],
  ];
  offsets.forEach(([x, y, z, r], i) => {
    const bush = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), i % 2 === 0 ? bushMat : bushLight);
    bush.position.set(x, y, z);
    bush.castShadow = true;
    group.add(bush);
  });
  return group;
}

function buildStreetSign(line1: string, line2: string, texture: THREE.Texture) {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.7 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.9, 8), metal);
  pole.position.y = 1.45;
  group.add(pole);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.48, 0.04),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
  );
  sign.position.y = 2.7;
  group.add(sign);
  void line1;
  void line2;
  return group;
}

export function GtaFmGame({
  adminAccountId,
  playerName,
  audioEnabled,
  audioVolume,
  graphicsQuality,
  lowSpecMode,
  onUpdatePortalSettings,
  onExit,
}: GtaFmGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<GtaFmAudio | null>(null);
  const progressRef = useRef<GtaProgress>(loadStoredGtaProgress());
  const stateRef = useRef<GtaPlayerState>(createInitialGtaPlayerState());
  const vehicleRef = useRef<VehicleState>(createInitialGtaTestVehicleState());
  const drivingRef = useRef(false);
  const nearVehicleRef = useRef(false);
  const nearestSpotRef = useRef<GtaSpot | null>(null);
  const dialogueOpenRef = useRef(false);
  const interactHandlerRef = useRef<() => void>(() => {});
  const speedValueRef = useRef<HTMLSpanElement | null>(null);
  const gearValueRef = useRef<HTMLSpanElement | null>(null);
  const cameraRigRef = useRef({
    yaw: 0,
    pitch: 0.32,
    distance: 7.6,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });
  const device = useDeviceProfile();
  const joystickBaseRef = useRef<HTMLDivElement | null>(null);
  const joystickKnobRef = useRef<HTMLDivElement | null>(null);
  const joystickPointerRef = useRef<number | null>(null);
  const touchMoveRef = useRef({ x: 0, y: 0, magnitude: 0, active: false });
  const touchSprintRef = useRef(false);
  const touchHandbrakeRef = useRef(false);
  const uiBlockedRef = useRef(false);

  const [accessState, setAccessState] = useState<'checking' | 'granted' | 'denied'>('checking');
  const [accessError, setAccessError] = useState<string | null>(null);
  const [progress, setProgress] = useState<GtaProgress>(progressRef.current);
  const [nearbySpot, setNearbySpot] = useState<GtaSpot | null>(null);
  const [nearVehicle, setNearVehicle] = useState(false);
  const [driving, setDriving] = useState(false);
  const [dialogue, setDialogue] = useState<DialogueState | null>(null);
  const [muted, setMuted] = useState(!audioEnabled);
  const [volume, setVolume] = useState(Math.max(0, Math.min(1, audioVolume)));
    const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [touchSeen, setTouchSeen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [qualityOverride, setQualityOverride] = useState<GraphicsQuality | null>(null);
  const [vehicleId, setVehicleId] = useState<GtaVehicleId>(() => loadStoredGtaVehicleId());
  const vehicleIdRef = useRef<GtaVehicleId>(vehicleId);
  const vehicleSwapRef = useRef<GtaVehicleId | null>(null);
  const [cameraMode, setCameraMode] = useState<GtaCameraMode>('chase');
  const cameraModeRef = useRef<GtaCameraMode>('chase');
  const lapStateRef = useRef<GtaTrackState>(createGtaTrackState(loadStoredGtaBestLap()));
  const lapTimeRef = useRef<HTMLSpanElement | null>(null);
  const bestLapRef = useRef<HTMLSpanElement | null>(null);
  const raceStateRef = useRef<GtaRaceState>(createGtaRaceState());
  const raceTimeRef = useRef<HTMLSpanElement | null>(null);
  const raceStartRef = useRef<() => void>(() => {});
  const raceFinishRef = useRef<(state: GtaRaceState) => void>(() => {});
  const deliveryRef = useRef<GtaDeliveryState>(createGtaDeliveryState());
  const deliveryTimeRef = useRef<HTMLSpanElement | null>(null);
  const deliveryDistanceRef = useRef<HTMLSpanElement | null>(null);
  const deliveryStopRef = useRef<(state: GtaDeliveryState) => void>(() => {});
  const deliveryFinishRef = useRef<(state: GtaDeliveryState) => void>(() => {});
  const deliveryFailRef = useRef<(state: GtaDeliveryState) => void>(() => {});
  const deliveryToastTimerRef = useRef<number | null>(null);
  const [deliveryUi, setDeliveryUi] = useState<DeliveryUiState>(() => ({
    phase: 'idle',
    stopIndex: 0,
    remaining: GTA_DELIVERY_TIME_LIMIT_SEC,
    totalTime: null,
    bestMs: loadStoredGtaDeliveryBestMs(),
    isBest: false,
  }));
  const [deliveryResultOpen, setDeliveryResultOpen] = useState(false);
  const [deliveryToast, setDeliveryToast] = useState<string | null>(null);
  const [raceUi, setRaceUi] = useState<RaceUiState>(IDLE_RACE_UI);
  const [raceSubmit, setRaceSubmit] = useState<RaceSubmitState>({
    status: 'idle',
    rank: null,
    message: null,
  });
  const [resultOpen, setResultOpen] = useState(false);
  const [goFlash, setGoFlash] = useState(false);
  const [leaderboard, setLeaderboard] = useState<GtaLeaderboardEntry[]>(() => loadLocalGtaLeaderboard());
  const [leaderboardPersistent, setLeaderboardPersistent] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);

  const [radioStationIndex, setRadioStationIndex] = useState(
    progressRef.current.radioStationIndex,
  );

  dialogueOpenRef.current = dialogue !== null;
  const activeStation = GTA_RADIO_STATIONS[radioStationIndex] ?? GTA_RADIO_STATIONS[0];
  const showTouchControls = device.isMobile || touchSeen;
  const compactHud = showTouchControls;
  const rotateBlocked = device.isMobile && !device.isLandscape;
  // Handys starten automatisch mit der leichten Grafikstufe; im Menü ist mehr möglich.
  const effectiveGraphicsQuality: GraphicsQuality =
    qualityOverride ??
    (device.isMobile && (graphicsQuality === 'high' || graphicsQuality === 'ultra')
      ? 'low'
      : graphicsQuality);
  const qualityTier = resolveGtaQualityTier(effectiveGraphicsQuality, lowSpecMode);
  const selectedVehicle = getGtaVehicleSpec(vehicleId);
  const cameraModeLabel =
    GTA_CAMERA_MODES.find((mode) => mode.id === cameraMode)?.label ?? 'Verfolger';

  // GTA FM ist aktuell nur für Admins spielbar: Freigabe kommt vom Server (kein Offline-Bypass).
  useEffect(() => {
    let cancelled = false;
    const deniedMessage = 'GTA FM ist aktuell nur für Admins spielbar.';
    if (!adminAccountId || adminAccountId.startsWith('local_')) {
      setAccessState('denied');
      setAccessError(deniedMessage);
      return;
    }
    const verify = async (initial: boolean) => {
      if (initial) setAccessState('checking');
      try {
        const res = await verifyGtaFmAccess();
        if (cancelled) return;
        if (
          res.allowed === true &&
          res.role === 'admin' &&
          res.accountId === adminAccountId &&
          !res.accountId.startsWith('local_')
        ) {
          setAccessState('granted');
          setAccessError(null);
        } else {
          setAccessState('denied');
          setAccessError(deniedMessage);
        }
      } catch (error) {
        if (cancelled) return;
        setAccessState('denied');
        setAccessError(
          error instanceof Error
            ? `Admin-Prüfung fehlgeschlagen: ${error.message}`
            : deniedMessage,
        );
      }
    };
    void verify(true);
    const timer = window.setInterval(() => void verify(false), 45_000);
    const onFocus = () => void verify(false);
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [adminAccountId]);

  useEffect(() => {
    const audio = new GtaFmAudio();
    audio.setMuted(muted);
    audio.setVolume(volume);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    audioRef.current?.setVolume(volume);
  }, [volume]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      onUpdatePortalSettings({ audioEnabled: !next });
      if (!next) {
        audioRef.current?.unlock();
        audioRef.current?.playUnlockChime();
      }
      return next;
    });
  }, [onUpdatePortalSettings]);

  const handleVolumeChange = useCallback(
    (nextVolume: number) => {
      const clamped = Math.max(0, Math.min(1, nextVolume));
      setVolume(clamped);
      onUpdatePortalSettings({ audioVolume: clamped });
    },
    [onUpdatePortalSettings],
  );

  const handleQualityChange = useCallback(
    (tier: 'low' | 'normal' | 'high') => {
      const mapped: GraphicsQuality =
        tier === 'low' ? 'low' : tier === 'normal' ? 'medium' : 'high';
      setQualityOverride(mapped);
      onUpdatePortalSettings({ graphicsQuality: mapped, lowSpecMode: false });
    },
    [onUpdatePortalSettings],
  );

  const handleSelectVehicle = useCallback((nextId: GtaVehicleId) => {
    if (nextId === vehicleIdRef.current) return;
    vehicleIdRef.current = nextId;
    vehicleSwapRef.current = nextId;
    setVehicleId(nextId);
    saveStoredGtaVehicleId(nextId);
    audioRef.current?.unlock();
    audioRef.current?.playInteract();
  }, []);

  const cycleCameraMode = useCallback(() => {
    const currentIndex = GTA_CAMERA_MODES.findIndex((mode) => mode.id === cameraModeRef.current);
    const next = GTA_CAMERA_MODES[(currentIndex + 1) % GTA_CAMERA_MODES.length].id;
    cameraModeRef.current = next;
    setCameraMode(next);
    const rig = cameraRigRef.current;
    rig.pitch = next === 'far' ? 0.42 : 0.3;
    rig.distance = next === 'far' ? 12.6 : 8.8;
  }, []);
  const cycleCameraRef = useRef(cycleCameraMode);
  cycleCameraRef.current = cycleCameraMode;

  const refreshLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true);
    setLeaderboardError(null);
    try {
      const res = await fetchGtaFmLeaderboard();
      setLeaderboard(normalizeGtaLeaderboardEntries(res.entries));
      setLeaderboardPersistent(Boolean(res.persistent));
    } catch (error) {
      setLeaderboard(loadLocalGtaLeaderboard());
      setLeaderboardPersistent(false);
      setLeaderboardError(
        error instanceof Error ? error.message : 'Bestenliste konnte nicht geladen werden.',
      );
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  const resetRaceUi = useCallback(() => {
    raceStateRef.current = createGtaRaceState();
    setRaceUi(IDLE_RACE_UI);
    setRaceSubmit({ status: 'idle', rank: null, message: null });
    setResultOpen(false);
    setGoFlash(false);
  }, []);

  const handleStartRace = useCallback(() => {
    if (!drivingRef.current) return;
    const grid = GTA_RACE_START_GRID;
    vehicleRef.current = {
      ...vehicleRef.current,
      x: grid.x,
      z: grid.z,
      y: getGtaGroundHeight(grid.x, grid.z),
      vx: 0,
      vz: 0,
      vy: 0,
      yaw: grid.yaw,
      yawRate: 0,
      steer: 0,
      speedForward: 0,
      slip: 0,
      gear: 'N',
      collided: false,
      lastImpactSpeed: 0,
      landed: false,
    };
    const rig = cameraRigRef.current;
    rig.yaw = grid.yaw + Math.PI;
    rig.pitch = 0.3;
    rig.distance = 8.8;
    raceStateRef.current = startGtaRace(vehicleIdRef.current);
    setRaceUi({
      phase: 'countdown',
      countdown: GTA_RACE_COUNTDOWN_SEC,
      lap: 1,
      checkpointIndex: 0,
      lastLapTime: null,
      bestLapTime: null,
      totalTime: null,
    });
    setRaceSubmit({ status: 'idle', rank: null, message: null });
    setResultOpen(false);
    setGoFlash(false);
    setLeaderboardOpen(false);
    setMobileMenuOpen(false);
    audioRef.current?.unlock();
    audioRef.current?.playRaceBeep(false);
  }, []);
  raceStartRef.current = handleStartRace;

  const handleRaceFinished = useCallback(
    async (state: GtaRaceState) => {
      const totalTime = state.totalTime ?? state.elapsed;
      const totalMs = Math.round(totalTime * 1000);
      const bestLapMs = state.bestLapTime !== null ? Math.round(state.bestLapTime * 1000) : null;
      const vehicleId = state.vehicleId;
      const username = playerName || 'Admin';
      const createdAt = Date.now();
      const localEntry: GtaLeaderboardEntry = {
        id: `local-${createdAt}-${totalMs}`,
        username,
        vehicleId,
        totalMs,
        bestLapMs,
        createdAt,
      };
      const localEntries = addLocalGtaLeaderboardEntry(localEntry);
      setLeaderboard(localEntries);
      setResultOpen(true);
      setRaceSubmit({ status: 'sending', rank: null, message: null });
      try {
        const res = await submitGtaFmRaceTime({
          trackId: GTA_RACE_TRACK_ID,
          vehicleId,
          totalMs,
          bestLapMs,
          laps: GTA_RACE_LAPS,
        });
        const entries = normalizeGtaLeaderboardEntries(res.entries);
        setLeaderboard(entries);
        setLeaderboardPersistent(Boolean(res.persistent));
        const rankIndex = res.entry ? entries.findIndex((entry) => entry.id === res.entry?.id) : -1;
        setRaceSubmit({
          status: 'saved',
          rank: rankIndex >= 0 ? rankIndex + 1 : null,
          message: res.persistent
            ? null
            : 'Lokal gespeichert – Server-Bestenliste ist ohne Datenbank nicht verfügbar.',
        });
      } catch {
        setLeaderboard(localEntries);
        setLeaderboardPersistent(false);
        setRaceSubmit({
          status: 'local',
          rank: null,
          message: 'Lokal gespeichert – Server-Bestenliste nicht erreichbar.',
        });
      }
    },
    [playerName],
  );
  raceFinishRef.current = handleRaceFinished;

  const showDeliveryToast = useCallback((text: string) => {
    setDeliveryToast(text);
    if (deliveryToastTimerRef.current !== null) window.clearTimeout(deliveryToastTimerRef.current);
    deliveryToastTimerRef.current = window.setTimeout(() => {
      setDeliveryToast(null);
      deliveryToastTimerRef.current = null;
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (deliveryToastTimerRef.current !== null) window.clearTimeout(deliveryToastTimerRef.current);
    };
  }, []);

  const handleStartDelivery = useCallback(() => {
    deliveryRef.current = startGtaDelivery();
    setDeliveryUi({
      phase: 'active',
      stopIndex: 0,
      remaining: GTA_DELIVERY_TIME_LIMIT_SEC,
      totalTime: null,
      bestMs: loadStoredGtaDeliveryBestMs(),
      isBest: false,
    });
    setDeliveryResultOpen(false);
    const nextProgress: GtaProgress = {
      ...progressRef.current,
      activeMissionId: GTA_DELIVERY_MISSION_ID,
    };
    progressRef.current = nextProgress;
    setProgress(nextProgress);
    saveStoredGtaProgress(nextProgress);
    showDeliveryToast(
      `Kurierfahrt gestartet · ${GTA_DELIVERY_STOPS.length} Stopps · ${GTA_DELIVERY_TIME_LIMIT_SEC} s`,
    );
    audioRef.current?.unlock();
    audioRef.current?.playMissionAccept();
  }, [showDeliveryToast]);

  const handleDeliveryStop = useCallback(
    (state: GtaDeliveryState) => {
      const stop = GTA_DELIVERY_STOPS[state.stopIndex - 1];
      setDeliveryUi((prev) => ({ ...prev, stopIndex: state.stopIndex, remaining: state.remaining }));
      if (stop) showDeliveryToast(`Stopp geliefert: ${stop.name}`);
      audioRef.current?.playDeliveryStop();
    },
    [showDeliveryToast],
  );
  deliveryStopRef.current = handleDeliveryStop;

  const handleDeliveryFinished = useCallback((state: GtaDeliveryState) => {
    const totalTime = state.totalTime ?? state.elapsed;
    const totalMs = Math.max(0, Math.round(totalTime * 1000));
    const previousBest = loadStoredGtaDeliveryBestMs();
    const isBest = previousBest === null || totalMs < previousBest;
    if (isBest) saveStoredGtaDeliveryBestMs(totalMs);
    const bestMs = isBest ? totalMs : previousBest;
    setDeliveryUi({
      phase: 'finished',
      stopIndex: state.stopIndex,
      remaining: 0,
      totalTime,
      bestMs,
      isBest,
    });
    setDeliveryResultOpen(true);
    const nextProgress: GtaProgress = { ...progressRef.current, activeMissionId: null };
    progressRef.current = nextProgress;
    setProgress(nextProgress);
    saveStoredGtaProgress(nextProgress);
    audioRef.current?.playDeliveryComplete();
  }, []);
  deliveryFinishRef.current = handleDeliveryFinished;

  const handleDeliveryFailed = useCallback((state: GtaDeliveryState) => {
    setDeliveryUi((prev) => ({
      ...prev,
      phase: 'failed',
      remaining: 0,
      totalTime: null,
      stopIndex: state.stopIndex,
      isBest: false,
    }));
    setDeliveryResultOpen(true);
    const nextProgress: GtaProgress = { ...progressRef.current, activeMissionId: null };
    progressRef.current = nextProgress;
    setProgress(nextProgress);
    saveStoredGtaProgress(nextProgress);
    audioRef.current?.playDeliveryFailed();
  }, []);
  deliveryFailRef.current = handleDeliveryFailed;

  const handleCloseDeliveryResult = useCallback(() => {
    setDeliveryResultOpen(false);
    const phase = deliveryRef.current.phase;
    if (phase === 'finished' || phase === 'failed') {
      deliveryRef.current = createGtaDeliveryState();
      setDeliveryUi({
        phase: 'idle',
        stopIndex: 0,
        remaining: GTA_DELIVERY_TIME_LIMIT_SEC,
        totalTime: null,
        bestMs: loadStoredGtaDeliveryBestMs(),
        isBest: false,
      });
    }
  }, []);

  useEffect(() => {
    if (accessState !== 'granted') return;
    void refreshLeaderboard();
  }, [accessState, refreshLeaderboard]);

  const handleToggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    const root = document.documentElement;
    if (typeof root.requestFullscreen !== 'function') return;
    void root
      .requestFullscreen()
      .then(() => {
        const orientation =
          typeof screen !== 'undefined'
            ? (screen.orientation as ScreenOrientation & {
                lock?: (mode: string) => Promise<void>;
              })
            : null;
        orientation?.lock?.('landscape').catch(() => {});
      })
      .catch(() => {});
  }, []);

  const enterVehicle = useCallback(() => {
    if (drivingRef.current) return;
    drivingRef.current = true;
    nearVehicleRef.current = false;
    setDriving(true);
    setNearVehicle(false);
    setDialogue(null);
    nearestSpotRef.current = null;
    setNearbySpot(null);
    const rig = cameraRigRef.current;
    const mode = cameraModeRef.current;
    rig.yaw = vehicleRef.current.yaw + Math.PI;
    rig.pitch = mode === 'far' ? 0.42 : 0.34;
    rig.distance = mode === 'far' ? 12.6 : 9.4;
    lapStateRef.current = createGtaTrackState(lapStateRef.current.bestLapTime);
    audioRef.current?.unlock();
  }, []);

  const exitVehicle = useCallback(() => {
    if (!drivingRef.current) return;
    const vehicle = vehicleRef.current;
    const sin = Math.sin(vehicle.yaw);
    const cos = Math.cos(vehicle.yaw);
    // Ausstieg seitlich (links/rechts) oder hinter dem Fahrzeug, immer auf freiem Grund.
    const candidates: Array<[number, number]> = [
      [vehicle.x + cos * 2.15, vehicle.z - sin * 2.15],
      [vehicle.x - cos * 2.15, vehicle.z + sin * 2.15],
      [vehicle.x - sin * 2.3, vehicle.z - cos * 2.3],
      [vehicle.x + sin * 2.3, vehicle.z + cos * 2.3],
    ];
    const blockingColliders = [
      ...GTA_COLLIDERS,
      getGtaTestVehicleCollider(vehicle, getGtaVehicleSpec(vehicleIdRef.current).config),
    ];
    const minX = GTA_BLOCK_BOUNDS.minX + 0.6;
    const maxX = GTA_BLOCK_BOUNDS.maxX - 0.6;
    const minZ = GTA_BLOCK_BOUNDS.minZ + 0.6;
    const maxZ = GTA_BLOCK_BOUNDS.maxZ - 0.6;
    let exitX = Math.max(minX, Math.min(maxX, candidates[0][0]));
    let exitZ = Math.max(minZ, Math.min(maxZ, candidates[0][1]));
    for (const [cx, cz] of candidates) {
      if (cx < minX || cx > maxX || cz < minZ || cz > maxZ) continue;
      if (!collidesAtGta(cx, cz, blockingColliders)) {
        exitX = cx;
        exitZ = cz;
        break;
      }
    }
    vehicleRef.current = {
      ...vehicle,
      vx: 0,
      vz: 0,
      vy: 0,
      yawRate: 0,
      steer: 0,
      speedForward: 0,
      slip: 0,
      gear: 'N',
    };
    stateRef.current = {
      ...stateRef.current,
      x: exitX,
      z: exitZ,
      vx: 0,
      vz: 0,
      yaw: vehicle.yaw,
      moving: false,
      sprinting: false,
    };
    drivingRef.current = false;
    setDriving(false);
    resetRaceUi();
    audioRef.current?.stopEngine();
    const rig = cameraRigRef.current;
    rig.yaw = vehicle.yaw + Math.PI;
    rig.pitch = 0.32;
    rig.distance = 7.6;
  }, [resetRaceUi]);

  const handleInteract = useCallback(() => {
    if (dialogueOpenRef.current) {
      setDialogue(null);
      return;
    }
    if (drivingRef.current) {
      exitVehicle();
      return;
    }
    if (isNearGtaTestVehicle(stateRef.current.x, stateRef.current.z, vehicleRef.current)) {
      enterVehicle();
      return;
    }
    const spot = nearestSpotRef.current;
    if (!spot) return;
    const result = interactWithGtaSpot(spot, progressRef.current);
    progressRef.current = result.progress;
    setProgress(result.progress);
    saveStoredGtaProgress(result.progress);
    let body = result.body;
    let startedDelivery = false;
    if (spot.kind === 'mission') {
      if (deliveryRef.current.phase !== 'active') {
        handleStartDelivery();
        startedDelivery = true;
        body = `Kurierfahrt gestartet! Bringe die Pakete zu ${GTA_DELIVERY_STOPS.map((s) => s.name).join(' → ')}. Zeitlimit: ${GTA_DELIVERY_TIME_LIMIT_SEC} Sekunden. Tipp: Mit einem Fahrzeug bist du schneller als zu Fuß.`;
      } else {
        const stopNow = getGtaDeliveryStop(deliveryRef.current);
        body = `Die Kurierfahrt läuft bereits. Nächster Stopp: ${stopNow?.name ?? '–'} – noch ${Math.max(0, Math.ceil(deliveryRef.current.remaining))} Sekunden.`;
      }
    }
    setDialogue({ title: result.title, body, accentHex: spot.accentHex });
    const audio = audioRef.current;
    audio?.playInteract();
    if (result.radioStation) {
      setRadioStationIndex(result.progress.radioStationIndex);
      audio?.playRadioTune(result.radioStation);
    } else if (spot.kind === 'mission') {
      // handleStartDelivery spielt den Mission-Sound; bei laufender Fahrt reicht der Interaktions-Ton.
      if (!startedDelivery) audio?.playInteract();
    } else if (result.firstVisit) {
      audio?.playSpotDiscovered();
    }
  }, [enterVehicle, exitVehicle, handleStartDelivery]);
  interactHandlerRef.current = handleInteract;

  const resetTouchState = useCallback(() => {
    joystickPointerRef.current = null;
    touchMoveRef.current = { x: 0, y: 0, magnitude: 0, active: false };
    touchSprintRef.current = false;
    touchHandbrakeRef.current = false;
    const knob = joystickKnobRef.current;
    if (knob) knob.style.transform = 'translate(-50%, -50%) translate3d(0px, 0px, 0)';
  }, []);

  useEffect(() => {
    uiBlockedRef.current = mobileMenuOpen || rotateBlocked;
    if (mobileMenuOpen || rotateBlocked || !showTouchControls) resetTouchState();
  }, [mobileMenuOpen, rotateBlocked, showTouchControls, resetTouchState]);

  useEffect(() => () => resetTouchState(), [resetTouchState]);

  const updateJoystickFromPointer = useCallback((clientX: number, clientY: number) => {
    const base = joystickBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const rawX = clientX - (rect.left + rect.width / 2);
    const rawY = clientY - (rect.top + rect.height / 2);
    // Knob ist 56 px groß; der Mittelpunkt darf bis an den Rand wandern.
    const maxRadius = Math.max(8, rect.width / 2 - 28 - 4);
    const vector = computeJoystickVector(rawX, rawY, maxRadius);
    touchMoveRef.current = {
      x: vector.x,
      y: vector.y,
      magnitude: vector.magnitude,
      active: vector.active,
    };
    const knob = joystickKnobRef.current;
    if (knob) {
      const rawLength = Math.hypot(rawX, rawY);
      const factor = rawLength > maxRadius ? maxRadius / rawLength : 1;
      knob.style.transform = `translate(-50%, -50%) translate3d(${rawX * factor}px, ${rawY * factor}px, 0)`;
    }
  }, []);

  const handleJoystickPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      if (joystickPointerRef.current !== null) return;
      joystickPointerRef.current = event.pointerId;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Pointer Capture ist optional.
      }
      updateJoystickFromPointer(event.clientX, event.clientY);
    },
    [updateJoystickFromPointer],
  );

  const handleJoystickPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (joystickPointerRef.current !== event.pointerId) return;
      event.preventDefault();
      updateJoystickFromPointer(event.clientX, event.clientY);
    },
    [updateJoystickFromPointer],
  );

  const handleJoystickPointerEnd = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (joystickPointerRef.current !== null && joystickPointerRef.current !== event.pointerId) {
        return;
      }
      joystickPointerRef.current = null;
      touchMoveRef.current = { x: 0, y: 0, magnitude: 0, active: false };
      const knob = joystickKnobRef.current;
      if (knob) knob.style.transform = 'translate(-50%, -50%) translate3d(0px, 0px, 0)';
    },
    [],
  );

  const handleSprintPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.stopPropagation();
      touchSprintRef.current = true;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Pointer Capture ist optional.
      }
    },
    [],
  );
  const releaseSprint = useCallback(() => {
    touchSprintRef.current = false;
  }, []);

  const handleHandbrakePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.stopPropagation();
      touchHandbrakeRef.current = true;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Pointer Capture ist optional.
      }
    },
    [],
  );
  const releaseHandbrake = useCallback(() => {
    touchHandbrakeRef.current = false;
  }, []);

  const handleRootPointerDownCapture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType === 'touch' && !touchSeen) setTouchSeen(true);
      const audio = audioRef.current;
      if (audio && !audio.isUnlocked) {
        audio.unlock();
        setAudioUnlocked(audio.isUnlocked);
      }
    },
    [touchSeen],
  );

  useEffect(() => {
    if (accessState !== 'granted') return;
    const container = mountRef.current;
    if (!container) return;
    let disposed = false;

    const profile = getGtaGraphicsProfile(effectiveGraphicsQuality, lowSpecMode);
    const shadows = profile.shadows;
    const textures: THREE.Texture[] = [];
    const track = <T extends THREE.Texture>(texture: T): T => {
      textures.push(texture);
      return texture;
    };

    const renderer = new THREE.WebGLRenderer({
      antialias: profile.antialias,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap));
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    renderer.shadowMap.enabled = shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    // Natürliche Sonnenuntergangs-Stimmung: warmer Dunst über der Bucht.
    scene.background = new THREE.Color(0xd9c3aa);
    scene.fog = new THREE.FogExp2(0xd7c0a6, profile.tier === 'low' ? 0.0052 : profile.tier === 'normal' ? 0.0045 : 0.0038);

    const envTexture = track(createSunsetEnvironmentTexture());
    scene.environment = envTexture;
    if ('environmentIntensity' in scene) {
      (scene as unknown as { environmentIntensity: number }).environmentIntensity =
        profile.environmentIntensity;
    }
    // Echte Sonnenuntergangs-Reflexionen: CC0-HDRI (Poly Haven „Industrial Sunset“) ersetzt
    // die prozedurale Umgebung, sobald geladen. Bei Fehler bleibt der Verlauf aktiv.
    void new RGBELoader()
      .loadAsync(GTA_HDRI_FILE)
      .then((hdr) => {
        if (disposed) {
          hdr.dispose();
          return;
        }
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        textures.push(hdr);
        scene.environment = hdr;
      })
      .catch(() => {
        // prozedurale Umgebung bleibt aktiv
      });

    const camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.1,
      520,
    );

    // ---------------- Sky dome (Sonnenuntergang mit Sonne über der Bucht im Nordwesten) ----------------
    const sunDir = new THREE.Vector3(-0.42, 0.1, -1.0).normalize();
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x2f5c8f) },
        uMid: { value: new THREE.Color(0x7fa2c2) },
        uHorizon: { value: new THREE.Color(0xf1c792) },
        uGlow: { value: new THREE.Color(0xffcf98) },
        uSunDir: { value: sunDir },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(world.xyz);
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uGlow;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, -0.1, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
          col = mix(col, uTop, smoothstep(0.2, 0.78, h));
          float s = max(0.0, dot(dir, uSunDir));
          col += uGlow * pow(s, 8.0) * 0.32 * smoothstep(-0.06, 0.16, dir.y);
          col += vec3(1.0, 0.88, 0.66) * smoothstep(0.9990, 0.9997, s) * 1.5;
          // unter dem Horizont in warmen Dunst ersetzen
          col = mix(uHorizon * 0.82, col, smoothstep(-0.03, 0.02, dir.y));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 18), skyMat);
    sky.frustumCulled = false;
    scene.add(sky);

    // ---------------- Lights: warme Sonne + k├╝hler Himmel + weiches F├╝lllicht ----------------
    const hemi = new THREE.HemisphereLight(0xbfd4e8, 0x6b5b4a, profile.tier === 'low' ? 0.7 : 0.55);
    scene.add(hemi);
    const sunOffset = new THREE.Vector3(-58, 46, -72);
    const sunLight = new THREE.DirectionalLight(
      0xffd2a0,
      profile.tier === 'low' ? 1.6 : profile.tier === 'normal' ? 1.85 : 2.0,
    );
    sunLight.position.copy(sunOffset);
    if (shadows) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      sunLight.shadow.camera.left = -58;
      sunLight.shadow.camera.right = 58;
      sunLight.shadow.camera.top = 58;
      sunLight.shadow.camera.bottom = -58;
      sunLight.shadow.camera.near = 4;
      sunLight.shadow.camera.far = 210;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.04;
    }
    scene.add(sunLight);
    scene.add(sunLight.target);
    const fillLight = new THREE.DirectionalLight(0x9cb6d8, 0.25);
    fillLight.position.set(46, 22, 40);
    scene.add(fillLight);

    // ---------------- Ground, roads, sidewalks (echte PBR-Texturen, lokal gekachelt) ----------------
    const pbr = new GtaPbrLibrary();
    const pbrTargets: Array<{
      mat: THREE.MeshStandardMaterial;
      set: GtaPbrSetName;
      opts?: GtaPbrApplyOptions;
    }> = [];
    const makePbrMaterial = (
      params: THREE.MeshStandardMaterialParameters,
      set: GtaPbrSetName,
      opts?: GtaPbrApplyOptions,
    ) => {
      const mat = new THREE.MeshStandardMaterial(params);
      pbrTargets.push({ mat, set, opts });
      return mat;
    };
    void pbr.loadAll().then(() => {
      if (disposed) return;
      for (const target of pbrTargets) pbr.apply(target.mat, target.set, target.opts);
    });

    const grassFallback = track(createGrassTexture());
    const asphaltFallback = track(createAsphaltTexture());
    const sidewalkFallback = track(createSidewalkTexture());
    const concreteFallback = track(createConcreteTexture());
    const grassMat = makePbrMaterial(
      { map: grassFallback, color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.4 },
      'grass',
      { roughness: 1, normalScale: 0.8 },
    );
    const asphaltMat = makePbrMaterial(
      { map: asphaltFallback, color: 0xdedede, roughness: 1, metalness: 0.02, envMapIntensity: 0.8 },
      'asphalt',
      { roughness: 0.95, normalScale: 1.0 },
    );
    const sidewalkMat = makePbrMaterial(
      { map: sidewalkFallback, color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.45 },
      'sidewalk',
      { roughness: 1, normalScale: 0.8 },
    );
    const concreteMat = makePbrMaterial(
      { map: concreteFallback, color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.4 },
      'concrete',
      { roughness: 1, normalScale: 0.8 },
    );
    const brickMat = makePbrMaterial(
      { color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.4 },
      'brick',
      { roughness: 1, normalScale: 0.8 },
    );
    const corrugatedMat = makePbrMaterial(
      { color: 0xffffff, roughness: 0.9, metalness: 0.25, envMapIntensity: 0.7 },
      'corrugated',
      { roughness: 0.9, metalness: 0.25, normalScale: 1.0 },
    );
    const curbMat = concreteMat;
    const groundMat = grassMat;
    const wallMat = makePbrMaterial(
      { color: 0xd8d2c6, roughness: 0.95, metalness: 0.02, envMapIntensity: 0.35 },
      'brick',
      { roughness: 1, normalScale: 0.7 },
    );

    // Große Grasfläche unter allem; Stadtblöcke und Promenade liegen als Pflaster darüber.
    addTiledPlane(scene, 440, 440, 5, grassMat, 0, 0.004, 20);
    addTiledPlane(scene, 248, 179.4, 3.4, concreteMat, 0, 0.009, 52.3);
    addTiledPlane(scene, 248, 3.0, 2.4, sidewalkMat, 0, 0.015, -38.1);

    const cityMinX = GTA_BLOCK_BOUNDS.minX;
    const cityMaxX = GTA_BLOCK_BOUNDS.maxX;
    const cityMinZ = GTA_BLOCK_BOUNDS.minZ;
    const cityMaxZ = GTA_BLOCK_BOUNDS.maxZ;
    const roadMidX = (cityMinX + cityMaxX) / 2;
    const roadMidZ = (cityMinZ + cityMaxZ) / 2;
    for (const rz of GTA_ROAD_Z) {
      addTiledPlane(scene, cityMaxX - cityMinX, GTA_ROAD_HALF_WIDTH * 2, 5, asphaltMat, roadMidX, 0.02, rz);
    }
    // Vertikale Stadtstraßen enden an der Südachse (z = 132) vor dem Industriegebiet.
    const verticalRoadEndZ = GTA_CITY_ROAD_MAX_Z - GTA_ROAD_HALF_WIDTH;
    for (const rx of GTA_ROAD_X) {
      addTiledPlane(
        scene,
        GTA_ROAD_HALF_WIDTH * 2,
        verticalRoadEndZ - cityMinZ,
        5,
        asphaltMat,
        rx,
        0.021,
        (cityMinZ + verticalRoadEndZ) / 2,
      );
    }

    // Sidewalks with curbs
    const sidewalkDepth = 5.6;
    const sidewalkOffset = GTA_ROAD_HALF_WIDTH + sidewalkDepth / 2;
    // Teilt eine Straßenlänge an Kreuzungen, damit Gehwege nicht über Querstraßen laufen.
    const splitByCrossings = (min: number, max: number, crossings: readonly number[]) => {
      const cuts = crossings
        .flatMap((c) => [c - GTA_ROAD_HALF_WIDTH, c + GTA_ROAD_HALF_WIDTH])
        .filter((v) => v > min && v < max)
        .sort((a, b) => a - b);
      const edges = [min, ...cuts, max];
      const segments: Array<[number, number]> = [];
      for (let i = 0; i < edges.length - 1; i++) {
        if (edges[i + 1] - edges[i] > 0.6) segments.push([edges[i], edges[i + 1]]);
      }
      return segments;
    };
    // Parkbuchten: unterbrechen den Gehweg auf der jeweiligen Straßenseite.
    const bayEntries = GTA_PARKING_BAYS.map((bay) => ({ bay, rect: getGtaParkingBayRect(bay) }));
    const bayIntervalsOn = (
      orientation: GtaParkingBay['orientation'],
      roadCoord: number,
      side: GtaParkingBay['side'],
    ): Array<[number, number]> =>
      bayEntries
        .filter(
          ({ bay }) =>
            bay.orientation === orientation && bay.roadCoord === roadCoord && bay.side === side,
        )
        .map(({ bay }) => [bay.center - bay.length / 2, bay.center + bay.length / 2]);
    const subtractIntervals = (
      segments: Array<[number, number]>,
      cuts: Array<[number, number]>,
    ): Array<[number, number]> => {
      let remaining = segments;
      for (const [cutStart, cutEnd] of cuts) {
        const next: Array<[number, number]> = [];
        for (const [start, end] of remaining) {
          if (cutEnd <= start || cutStart >= end) {
            next.push([start, end]);
            continue;
          }
          if (cutStart - start > 0.6) next.push([start, cutStart]);
          if (end - cutEnd > 0.6) next.push([cutEnd, end]);
        }
        remaining = next;
      }
      return remaining;
    };
    for (const rz of GTA_ROAD_Z) {
      const segments = splitByCrossings(cityMinX, cityMaxX, GTA_ROAD_X);
      for (const side of [1, -1] as const) {
        for (const [a, b] of subtractIntervals(segments, bayIntervalsOn('horizontal', rz, side))) {
          const mid = (a + b) / 2;
          addTiledBox(scene, b - a, 0.18, sidewalkDepth, sidewalkMat, mid, 0.09, rz + side * sidewalkOffset, 2.4, false, shadows);
          addTiledBox(scene, b - a, 0.22, 0.24, curbMat, mid, 0.11, rz + side * (GTA_ROAD_HALF_WIDTH - 0.02), 2.0);
        }
      }
    }
    for (const rx of GTA_ROAD_X) {
      const segments = splitByCrossings(cityMinZ, verticalRoadEndZ, GTA_ROAD_Z);
      for (const side of [1, -1] as const) {
        for (const [a, b] of subtractIntervals(segments, bayIntervalsOn('vertical', rx, side))) {
          const mid = (a + b) / 2;
          addTiledBox(scene, sidewalkDepth, 0.18, b - a, sidewalkMat, rx + side * sidewalkOffset, 0.09, mid, 2.4, false, shadows);
          addTiledBox(scene, 0.24, 0.22, b - a, curbMat, rx + side * (GTA_ROAD_HALF_WIDTH - 0.02), 0.11, mid, 2.0);
        }
      }
    }
    // Parkbuchten: Asphaltfläche auf Straßenniveau und Bordstein am äußeren Rand.
    for (const { bay, rect } of bayEntries) {
      const width = rect.maxX - rect.minX;
      const depth = rect.maxZ - rect.minZ;
      const midX = (rect.minX + rect.maxX) / 2;
      const midZ = (rect.minZ + rect.maxZ) / 2;
      addTiledPlane(scene, width, depth, 5, asphaltMat, midX, 0.022, midZ);
      if (bay.orientation === 'horizontal') {
        const outerZ = bay.side > 0 ? rect.maxZ : rect.minZ;
        addTiledBox(scene, width, 0.22, 0.24, curbMat, midX, 0.11, outerZ + bay.side * 0.12, 2.0, false, shadows);
      } else {
        const outerX = bay.side > 0 ? rect.maxX : rect.minX;
        addTiledBox(scene, 0.24, 0.22, depth, curbMat, outerX + bay.side * 0.12, 0.11, midZ, 2.0);
      }
    }

    // Road markings
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xd9b25c, roughness: 0.9, metalness: 0.02 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.9, metalness: 0.02 });
    const markY = 0.05;
    const yellowGeos: THREE.BufferGeometry[] = [];
    const whiteGeos: THREE.BufferGeometry[] = [];
    const pushMark = (list: THREE.BufferGeometry[], w: number, d: number, x: number, z: number) => {
      const geo = new THREE.BoxGeometry(w, 0.02, d);
      geo.translate(x, markY, z);
      list.push(geo);
    };
    const nearAnyLine = (value: number, lines: readonly number[], margin: number) =>
      lines.some((line) => Math.abs(value - line) < margin);
    for (const rz of GTA_ROAD_Z) {
      for (let x = cityMinX + 2; x <= cityMaxX - 2; x += 2.4) {
        if (nearAnyLine(x, GTA_ROAD_X, 5.6)) continue;
        pushMark(yellowGeos, 1.3, 0.12, x, rz + 0.16);
        pushMark(yellowGeos, 1.3, 0.12, x, rz - 0.16);
      }
      for (let x = cityMinX + 2; x <= cityMaxX - 2; x += 3.6) {
        if (nearAnyLine(x, GTA_ROAD_X, 6.5)) continue;
        pushMark(whiteGeos, 1.5, 0.1, x, rz + 2.1);
        pushMark(whiteGeos, 1.5, 0.1, x, rz - 2.1);
      }
    }
    for (const rx of GTA_ROAD_X) {
      for (let z = cityMinZ + 2; z <= verticalRoadEndZ - 2; z += 2.4) {
        if (nearAnyLine(z, GTA_ROAD_Z, 5.6)) continue;
        pushMark(yellowGeos, 0.12, 1.3, rx + 0.16, z);
        pushMark(yellowGeos, 0.12, 1.3, rx - 0.16, z);
      }
      for (let z = cityMinZ + 2; z <= verticalRoadEndZ - 2; z += 3.6) {
        if (nearAnyLine(z, GTA_ROAD_Z, 6.5)) continue;
        pushMark(whiteGeos, 0.1, 1.5, rx + 2.1, z);
        pushMark(whiteGeos, 0.1, 1.5, rx - 2.1, z);
      }
    }
    // Parkbuchten-Markierung: weiße Linien an den Rändern, offen zur Fahrbahn.
    for (const { bay, rect } of bayEntries) {
      const width = rect.maxX - rect.minX;
      const depth = rect.maxZ - rect.minZ;
      const midX = (rect.minX + rect.maxX) / 2;
      const midZ = (rect.minZ + rect.maxZ) / 2;
      if (bay.orientation === 'horizontal') {
        const outerZ = bay.side > 0 ? rect.maxZ : rect.minZ;
        pushMark(whiteGeos, width - 0.12, 0.1, midX, outerZ - bay.side * 0.11);
        pushMark(whiteGeos, 0.12, depth - 0.12, rect.minX + 0.12, midZ);
        pushMark(whiteGeos, 0.12, depth - 0.12, rect.maxX - 0.12, midZ);
      } else {
        const outerX = bay.side > 0 ? rect.maxX : rect.minX;
        pushMark(whiteGeos, 0.1, depth - 0.12, outerX - bay.side * 0.11, midZ);
        pushMark(whiteGeos, width - 0.12, 0.12, midX, rect.minZ + 0.12);
        pushMark(whiteGeos, width - 0.12, 0.12, midX, rect.maxZ - 0.12);
      }
    }
    // Zebrastreifen + Haltelinien an jeder Kreuzung
    for (const rx of GTA_ROAD_X) {
      for (const rz of GTA_ROAD_Z) {
        for (let i = -3; i <= 3; i++) {
          if (Math.abs(i) < 0.5) continue;
          pushMark(whiteGeos, 0.55, 1.6, rx + i * 1.08, rz + 5.05);
          pushMark(whiteGeos, 0.55, 1.6, rx + i * 1.08, rz - 5.05);
          pushMark(whiteGeos, 1.6, 0.55, rx + 5.05, rz + i * 1.08);
          pushMark(whiteGeos, 1.6, 0.55, rx - 5.05, rz + i * 1.08);
        }
        pushMark(whiteGeos, 7.5, 0.22, rx, rz + 6.2);
        pushMark(whiteGeos, 7.5, 0.22, rx, rz - 6.2);
        pushMark(whiteGeos, 0.22, 7.5, rx + 6.2, rz);
        pushMark(whiteGeos, 0.22, 7.5, rx - 6.2, rz);
      }
    }
    const addMergedMarks = (geos: THREE.BufferGeometry[], mat: THREE.Material) => {
      if (geos.length === 0) return;
      const merged = mergeGeometries(geos, false);
      for (const geo of geos) geo.dispose();
      if (!merged) return;
      scene.add(new THREE.Mesh(merged, mat));
    };
    addMergedMarks(yellowGeos, yellowMat);
    addMergedMarks(whiteGeos, whiteMat);
    // Manhole covers
    const manholeMat = new THREE.MeshStandardMaterial({
      color: 0x3a3a38,
      roughness: 0.55,
      metalness: 0.7,
    });
    for (const [mx, mz] of [
      [-11, 1.6],
      [14, -1.8],
      [1.7, 18],
      [-1.8, -15],
    ]) {
      const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.03, 18), manholeMat);
      cover.position.set(mx, 0.045, mz);
      scene.add(cover);
    }

    // ---------------- Süd-Zone: Industrie, Drift-Gelände & Neon Bay Speedway ----------------
    // Heller Betonboden der Süd-Zone (ersetzt die dunkle Einfarben-Fläche)
    const southPadW = GTA_SOUTH_ZONE.maxX - GTA_SOUTH_ZONE.minX;
    const southPadD = GTA_SOUTH_ZONE.maxZ - GTA_SOUTH_ZONE.minZ;
    addTiledPlane(
      scene,
      southPadW,
      southPadD,
      3.4,
      concreteMat,
      (GTA_SOUTH_ZONE.minX + GTA_SOUTH_ZONE.maxX) / 2,
      0.018,
      (GTA_SOUTH_ZONE.minZ + GTA_SOUTH_ZONE.maxZ) / 2,
    );

    // Grünflächen und Beton-Apron der Süd-Zone (Boden-Patches)
    for (const patch of GTA_ENV_GROUND_PATCHES) {
      const w = patch.maxX - patch.minX;
      const d = patch.maxZ - patch.minZ;
      addTiledPlane(
        scene,
        w,
        d,
        patch.material === 'grass' ? 4 : 2.4,
        patch.material === 'grass' ? grassMat : sidewalkMat,
        (patch.minX + patch.maxX) / 2,
        patch.y,
        (patch.minZ + patch.maxZ) / 2,
        true,
      );
    }

    // Zufahrten von der Südachse (z = 132) zu Drift-Gelände und Speedway
    const connectorMarks: THREE.BufferGeometry[] = [];
    for (const connector of GTA_CONNECTORS) {
      addTiledPlane(
        scene,
        connector.maxX - connector.minX,
        connector.maxZ - connector.minZ,
        5,
        asphaltMat,
        (connector.minX + connector.maxX) / 2,
        0.022,
        (connector.minZ + connector.maxZ) / 2,
      );
      const cx = (connector.minX + connector.maxX) / 2;
      for (let z = 137.2; z < 146; z += 2.2) {
        const g = new THREE.BoxGeometry(0.14, 0.02, 1.1);
        g.translate(cx, 0.05, z + 0.55);
        connectorMarks.push(g);
      }
    }
    addMergedMarks(connectorMarks, yellowMat);

    // Drift-Gelände
    const driftMinX = GTA_DRIFT_YARD.minX;
    const driftMaxX = GTA_DRIFT_YARD.maxX;
    const driftMinZ = GTA_DRIFT_YARD.minZ;
    const driftMaxZ = GTA_DRIFT_YARD.maxZ;
    const driftCenterX = (driftMinX + driftMaxX) / 2;
    const driftCenterZ = (driftMinZ + driftMaxZ) / 2;
    addTiledPlane(scene, driftMaxX - driftMinX, driftMaxZ - driftMinZ, 5, asphaltMat, driftCenterX, 0.03, driftCenterZ);
    const driftDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(driftMaxX - driftMinX - 3, driftMaxZ - driftMinZ - 3),
      new THREE.MeshBasicMaterial({
        map: track(createDriftPadTexture()),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        opacity: 0.92,
      }),
    );
    driftDecal.rotation.x = -Math.PI / 2;
    driftDecal.position.set(driftCenterX, 0.043, driftCenterZ);
    scene.add(driftDecal);
    const driftMarks: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.BoxGeometry(1.4, 0.02, 0.5);
      g.translate(-47 + i * 3.4, 0.05, 146.2);
      driftMarks.push(g);
    }
    addMergedMarks(driftMarks, yellowMat);

    // Speedway: vier Asphaltbahnen + Infield (Beton-Apron mit Gras-Patch)
    const spOuter = GTA_SPEEDWAY.outer;
    const spInner = GTA_SPEEDWAY.inner;
    const outerW = spOuter.maxX - spOuter.minX;
    const outerD = spOuter.maxZ - spOuter.minZ;
    const laneD = spInner.minZ - spOuter.minZ;
    const laneW = spInner.minX - spOuter.minX;
    const sideD = spInner.maxZ - spInner.minZ;
    const spCenterX = (spOuter.minX + spOuter.maxX) / 2;
    const spCenterZ = (spOuter.minZ + spOuter.maxZ) / 2;
    const innerW = spInner.maxX - spInner.minX;
    const innerD = spInner.maxZ - spInner.minZ;
    const addTrackStrip = (w: number, d: number, x: number, z: number) => {
      addTiledPlane(scene, w, d, 5, asphaltMat, x, 0.024, z);
    };
    addTrackStrip(outerW, laneD, spCenterX, spOuter.minZ + laneD / 2);
    addTrackStrip(outerW, laneD, spCenterX, spOuter.maxZ - laneD / 2);
    addTrackStrip(laneW, sideD, spOuter.minX + laneW / 2, spCenterZ);
    addTrackStrip(laneW, sideD, spOuter.maxX - laneW / 2, spCenterZ);
    void innerW;
    void innerD;

    // Streckenmarkierungen: Randlinien (weiß) + gestrichelte Mittellinie (gelb)
    const trackWhiteMarks: THREE.BufferGeometry[] = [];
    const trackYellowMarks: THREE.BufferGeometry[] = [];
    const pushTrackMark = (
      list: THREE.BufferGeometry[],
      w: number,
      d: number,
      x: number,
      z: number,
    ) => {
      const g = new THREE.BoxGeometry(w, 0.02, d);
      g.translate(x, 0.05, z);
      list.push(g);
    };
    pushTrackMark(trackWhiteMarks, outerW - 0.8, 0.16, spCenterX, spOuter.minZ + 0.45);
    pushTrackMark(trackWhiteMarks, outerW - 0.8, 0.16, spCenterX, spOuter.maxZ - 0.45);
    pushTrackMark(trackWhiteMarks, 0.16, outerD - 1, spOuter.minX + 0.45, spCenterZ);
    pushTrackMark(trackWhiteMarks, 0.16, outerD - 1, spOuter.maxX - 0.45, spCenterZ);
    pushTrackMark(trackWhiteMarks, innerW + 0.6, 0.16, spCenterX, spInner.minZ - 0.4);
    pushTrackMark(trackWhiteMarks, innerW + 0.6, 0.16, spCenterX, spInner.maxZ + 0.4);
    pushTrackMark(trackWhiteMarks, 0.16, innerD, spInner.minX - 0.4, spCenterZ);
    pushTrackMark(trackWhiteMarks, 0.16, innerD, spInner.maxX + 0.4, spCenterZ);
    for (let x = spInner.minX + 2; x <= spInner.maxX - 2; x += 4) {
      pushTrackMark(trackYellowMarks, 1.8, 0.1, x, GTA_SPEEDWAY.startLine.z);
      pushTrackMark(trackYellowMarks, 1.8, 0.1, x, spInner.maxZ + 4.2);
    }
    for (let z = spInner.minZ + 2; z <= spInner.maxZ - 2; z += 4) {
      pushTrackMark(trackYellowMarks, 0.1, 1.8, spOuter.minX + 4.2, z);
      pushTrackMark(trackYellowMarks, 0.1, 1.8, spOuter.maxX - 4.2, z);
    }
    addMergedMarks(trackWhiteMarks, whiteMat);
    addMergedMarks(trackYellowMarks, yellowMat);

    // Start/Ziel-Linie + Stahl-Gantry mit gemaltem Schild (kein Neon)
    const checkerTex = track(createCheckeredTexture());
    const startLine = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, laneD - 0.6),
      new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.85, metalness: 0.05 }),
    );
    startLine.rotation.x = -Math.PI / 2;
    startLine.position.set(GTA_SPEEDWAY.startLine.x, 0.053, GTA_SPEEDWAY.startLine.z);
    scene.add(startLine);
    const gantryMat = new THREE.MeshStandardMaterial({
      color: 0x5c666d,
      roughness: 0.55,
      metalness: 0.62,
      envMapIntensity: 0.8,
    });
    for (const gz of [spOuter.minZ - 0.2, spOuter.maxZ + 0.2]) {
      addRoundedBox(scene, 0.55, 7.4, 0.55, 0.05, gantryMat, GTA_SPEEDWAY.startLine.x, 3.7, gz, shadows);
      addTiledBox(scene, 1.0, 0.5, 1.0, concreteMat, GTA_SPEEDWAY.startLine.x, 0.27, gz, 2.0, false, shadows);
    }
    addRoundedBox(scene, 0.62, 0.7, outerD + 1.1, 0.06, gantryMat, GTA_SPEEDWAY.startLine.x, 7.35, spCenterZ, shadows);
    const speedwaySignTex = track(
      createPaintedSignTexture('NEON BAY SPEEDWAY', 'START · ZIEL', 0xc98a3c, 640, 160),
    );
    const speedwaySignMat = new THREE.MeshStandardMaterial({
      map: speedwaySignTex,
      transparent: true,
      roughness: 0.8,
      metalness: 0.05,
    });
    for (const side of [-1, 1]) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 3.05), speedwaySignMat);
      sign.position.set(GTA_SPEEDWAY.startLine.x + side * 0.33, 5.75, spCenterZ);
      sign.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
      scene.add(sign);
    }

    // Checkpoint-Tore für das Speedway-Rennen: Lichtsäulen + Schild an K1, K2, K3 und Ziel.
    const raceGateMarkers: Array<{
      gateIndex: number;
      mat: THREE.MeshStandardMaterial;
      labelMat: THREE.SpriteMaterial;
      label: THREE.Sprite;
    }> = [];
    for (const gate of GTA_TRACK_GATES) {
      const isFinishGate = gate.index === 0;
      const accent = isFinishGate ? 0xd9a441 : 0x5a949a;
      const mat = new THREE.MeshStandardMaterial({
        color: accent,
        emissive: accent,
        emissiveIntensity: 0.28,
        roughness: 0.55,
        metalness: 0.25,
      });
      const perpX = gate.dirZ;
      const perpZ = -gate.dirX;
      const halfSpan = 4.5;
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 5.2, 8), mat);
        post.position.set(gate.x + perpX * halfSpan * side, 2.6, gate.z + perpZ * halfSpan * side);
        scene.add(post);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.22, 10), mat);
        base.position.set(post.position.x, 0.11, post.position.z);
        scene.add(base);
      }
      const labelTex = track(
        createLabelTexture(
          isFinishGate ? 'ZIEL' : `K${gate.index}`,
          isFinishGate ? 'START · ZIEL' : 'CHECKPOINT',
          accent,
        ),
      );
      const labelMat = new THREE.SpriteMaterial({
        map: labelTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.78,
      });
      const label = new THREE.Sprite(labelMat);
      label.position.set(gate.x, 6.4, gate.z);
      label.scale.set(3.4, 0.95, 1);
      scene.add(label);
      raceGateMarkers.push({ gateIndex: gate.index, mat, labelMat, label });
    }

    // Kurierfahrt-Zielmarker (v1.7): Lichtsäule, Ringe und Schild am nächsten Lieferstopp.
    const deliveryMarker = new THREE.Group();
    const deliveryBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 1.6, 9, 20, 1, true),
      createLightConeMaterial(0xf2c27a, 0.22),
    );
    deliveryBeam.position.y = 4.5;
    deliveryMarker.add(deliveryBeam);
    const deliveryRingMat = new THREE.MeshBasicMaterial({ color: 0xe2b15c });
    const deliveryRing = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.08, 8, 44), deliveryRingMat);
    deliveryRing.rotation.x = -Math.PI / 2;
    deliveryRing.position.y = 0.08;
    deliveryMarker.add(deliveryRing);
    const deliveryRingOuterMat = new THREE.MeshBasicMaterial({
      color: 0xc98a3c,
      transparent: true,
      opacity: 0.5,
    });
    const deliveryRingOuter = new THREE.Mesh(
      new THREE.TorusGeometry(2.8, 0.04, 6, 44),
      deliveryRingOuterMat,
    );
    deliveryRingOuter.rotation.x = -Math.PI / 2;
    deliveryRingOuter.position.y = 0.07;
    deliveryMarker.add(deliveryRingOuter);
    let deliveryLabelTex: THREE.Texture | null = null;
    let deliveryLabelId = '';
    const deliveryLabelMat = new THREE.SpriteMaterial({
      transparent: true,
      depthWrite: false,
    });
    const deliveryLabel = new THREE.Sprite(deliveryLabelMat);
    deliveryLabel.position.y = 6.6;
    deliveryLabel.scale.set(4.2, 1.18, 1);
    deliveryMarker.add(deliveryLabel);
    const ensureDeliveryLabel = (stop: GtaDeliveryStop, index: number) => {
      if (deliveryLabelId === stop.id) return;
      deliveryLabelId = stop.id;
      const nextTex = createLabelTexture(
        stop.name,
        `Kurierfahrt · Stopp ${index + 1}/${GTA_DELIVERY_STOPS.length}`,
        stop.accentHex,
      );
      textures.push(nextTex);
      const oldTex = deliveryLabelTex;
      deliveryLabelTex = nextTex;
      deliveryLabelMat.map = nextTex;
      deliveryLabelMat.needsUpdate = true;
      oldTex?.dispose();
    };
    deliveryMarker.visible = false;
    scene.add(deliveryMarker);

    // Barrieren: echte Reifen (InstancedMesh), verzinkte Leitplanken mit Pfosten, Betonblöcke mit PBR
    const guardrailMat = new THREE.MeshStandardMaterial({
      color: 0xaab1b4,
      roughness: 0.42,
      metalness: 0.72,
      envMapIntensity: 0.95,
    });
    const barrierBandMat = new THREE.MeshStandardMaterial({
      color: 0xa8513f,
      roughness: 0.82,
      metalness: 0.04,
    });
    const tireGeometry = new THREE.TorusGeometry(0.34, 0.15, 8, 14);
    const tireMaterial = new THREE.MeshStandardMaterial({
      color: 0x1b1b1d,
      roughness: 0.92,
      metalness: 0.02,
    });
    const tireTransforms: Array<{ x: number; y: number; z: number; rotY: number; s: number }> = [];
    const tireSpacing = profile.tier === 'low' ? 1.9 : 1.25;
    const tireRows = profile.tier === 'low' ? 1 : 2;
    const tireLayers = profile.tier === 'low' ? 2 : profile.tier === 'normal' ? 2 : 3;
    for (const barrier of GTA_BARRIERS) {
      const w = barrier.maxX - barrier.minX;
      const d = barrier.maxZ - barrier.minZ;
      const bx = (barrier.minX + barrier.maxX) / 2;
      const bz = (barrier.minZ + barrier.maxZ) / 2;
      const alongX = w >= d;
      const length = alongX ? w : d;
      if (barrier.kind === 'tire') {
        const count = Math.max(1, Math.floor(length / tireSpacing));
        const step = length / count;
        for (let i = 0; i < count; i++) {
          const along = -length / 2 + step * (i + 0.5);
          for (let row = 0; row < tireRows; row++) {
            const lateral = tireRows === 1 ? 0 : (row - 0.5) * 0.42;
            for (let layer = 0; layer < tireLayers; layer++) {
              tireTransforms.push({
                x: alongX ? bx + along : bx + lateral,
                y: 0.2 + layer * 0.31,
                z: alongX ? bz + lateral : bz + along,
                rotY: (i + layer) * 0.7,
                s: 1,
              });
            }
          }
        }
      } else if (barrier.kind === 'guardrail') {
        // Doppelter Stahlholm auf Pfosten (W-Profil-Look)
        const railH = barrier.height;
        const railT = 0.09;
        const beamW = 0.26;
        for (const frac of [0.42, 0.78]) {
          if (alongX) {
            addRoundedBox(scene, w, beamW, railT, 0.03, guardrailMat, bx, 0.02 + railH * frac, bz, shadows, true);
          } else {
            addRoundedBox(scene, railT, beamW, d, 0.03, guardrailMat, bx, 0.02 + railH * frac, bz, shadows, true);
          }
        }
        const postCount = Math.max(1, Math.round(length / 2.4));
        for (let i = 0; i <= postCount; i++) {
          const along = -length / 2 + (length * i) / postCount;
          const px = alongX ? bx + along : bx;
          const pz = alongX ? bz : bz + along;
          addRoundedBox(scene, 0.13, railH + 0.02, 0.13, 0.02, guardrailMat, px, 0.02 + railH / 2, pz, shadows, true);
        }
      } else {
        addTiledBox(scene, w, barrier.height, d, concreteMat, bx, 0.02 + barrier.height / 2, bz, 2.0, shadows, true);
        addBox(scene, w + 0.03, 0.16, d + 0.03, barrierBandMat, bx, 0.02 + barrier.height * 0.78, bz);
      }
    }
    if (tireTransforms.length > 0) {
      const tires = new THREE.InstancedMesh(tireGeometry, tireMaterial, tireTransforms.length);
      const dummy = new THREE.Object3D();
      tireTransforms.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(Math.PI / 2, t.rotY, 0);
        dummy.scale.setScalar(t.s);
        dummy.updateMatrix();
        tires.setMatrixAt(i, dummy.matrix);
      });
      tires.instanceMatrix.needsUpdate = true;
      tires.castShadow = shadows;
      tires.receiveShadow = shadows;
      scene.add(tires);
    }

    // Container im Infield: Wellblech-PBR mit Rahmen (RoundedBox)
    const containerMats = [
      makePbrMaterial({ color: 0x4f7a86, roughness: 0.9, metalness: 0.25, envMapIntensity: 0.7 }, 'corrugated', { roughness: 0.9, metalness: 0.25, normalScale: 1.0 }),
      makePbrMaterial({ color: 0xc09a5a, roughness: 0.9, metalness: 0.25, envMapIntensity: 0.7 }, 'corrugated', { roughness: 0.9, metalness: 0.25, normalScale: 1.0 }),
      makePbrMaterial({ color: 0xa65b4a, roughness: 0.9, metalness: 0.25, envMapIntensity: 0.7 }, 'corrugated', { roughness: 0.9, metalness: 0.25, normalScale: 1.0 }),
    ];
    const containerFrameMat = new THREE.MeshStandardMaterial({ color: 0x2c3236, roughness: 0.6, metalness: 0.5 });
    const addContainer = (cx2: number, cz2: number, matIndex: number, baseY = 0.036) => {
      const body = addRoundedBox(scene, 8.6, 2.6, 2.5, 0.08, containerMats[matIndex], cx2, baseY + 1.3, cz2, shadows, true);
      void body;
      for (const sx of [-4.28, 4.28]) {
        addBox(scene, 0.12, 2.62, 2.54, containerFrameMat, cx2 + sx, baseY + 1.3, cz2, shadows);
      }
      addBox(scene, 8.64, 0.1, 2.54, containerFrameMat, cx2, baseY + 2.58, cz2, shadows);
      addBox(scene, 8.64, 0.1, 2.54, containerFrameMat, cx2, baseY + 0.05, cz2);
    };
    addContainer(spInner.minX + 11, spInner.minZ + 10, 0);
    addContainer(spInner.minX + 11, spInner.maxZ - 11, 1);
    addContainer(spInner.maxX - 11, spInner.maxZ - 10, 2);
    addContainer(spInner.maxX - 11, spInner.minZ + 10, 0);
    addContainer(spInner.maxX - 11, spInner.minZ + 10, 1, 0.036 + 2.62);

    // Flutlicht-Masten rund um Drift-Gelände und Speedway (tagsüber aus, reine Metall-Optik)
    const floodlightSpots: Array<[number, number, number]> = [
      [-73.2, 151, -Math.PI / 2],
      [-73.2, 187, -Math.PI / 2],
      [-7.4, 150, Math.PI / 2],
      [-7.4, 189, Math.PI / 2],
      [4.6, 145.5, -Math.PI / 2],
      [4.6, 190.5, -Math.PI / 2],
      [122.6, 145.5, Math.PI / 2],
      [122.6, 190.5, Math.PI / 2],
    ];
    for (const [fx, fz, rotY] of floodlightSpots) {
      const mast = buildFloodlight(shadows);
      mast.position.set(fx, 0.03, fz);
      mast.rotation.y = rotY;
      scene.add(mast);
    }

    // ---------------- Speedway-Paddock, Team-Zelte & Tribüne (Ausbau Etappe 2) ----------------
    {
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x7d868b, roughness: 0.5, metalness: 0.65, envMapIntensity: 0.8 });
      const darkSteel = new THREE.MeshStandardMaterial({ color: 0x4a5257, roughness: 0.55, metalness: 0.55 });
      const woodMat = new THREE.MeshStandardMaterial({ color: 0xa07f5a, roughness: 0.86, metalness: 0.02 });

      // Tribüne im Infield Süd (Blick auf die Südbahn): 4 PBR-Betonstufen mit Holzbänken
      const standMinX = 64;
      const standMaxX = 92;
      const standW = standMaxX - standMinX;
      const standCX = (standMinX + standMaxX) / 2;
      const standBaseY = 0.036;
      for (let row = 0; row < 4; row++) {
        const h = (row + 1) * 0.44;
        const zRow = 182.4 - row * 1.3;
        addTiledBox(scene, standW, h, 1.3, concreteMat, standCX, standBaseY + h / 2, zRow, 2.0, shadows, true);
        const topY = standBaseY + h;
        addRoundedBox(scene, standW - 1, 0.1, 0.5, 0.03, woodMat, standCX, topY + 0.36, zRow + 0.25, shadows, true);
        addRoundedBox(scene, standW - 1, 0.42, 0.08, 0.03, woodMat, standCX, topY + 0.66, zRow - 0.18, shadows, true);
        for (const lx of [-12, -4, 4, 12]) {
          addBox(scene, 0.08, 0.4, 0.08, darkSteel, standCX + lx, topY + 0.2, zRow + 0.25);
        }
      }
      // Schutzwand zur Bahn
      addTiledBox(scene, standW + 1, 1.0, 0.35, concreteMat, standCX, standBaseY + 0.5, 183.35, 2.0, shadows, true);
      // Stahltragewerk + Wellblechdach
      for (const px of [-13.5, -4.5, 4.5, 13.5]) {
        for (const pz of [176.2, 182.4]) {
          addRoundedBox(scene, 0.22, 5.6, 0.22, 0.03, steelMat, standCX + px, standBaseY + 2.8, pz, shadows);
        }
      }
      addTiledBox(scene, standW + 3, 0.18, 8.0, corrugatedMat, standCX, standBaseY + 5.7, 179.4, 2.2, shadows, true);
      addRoundedBox(scene, standW + 3, 0.22, 0.22, 0.04, steelMat, standCX, standBaseY + 5.55, 175.5, shadows);
      addRoundedBox(scene, standW + 3, 0.22, 0.22, 0.04, steelMat, standCX, standBaseY + 5.55, 183.3, shadows);
      // Gemaltes Tribünen-Schild
      const standSignTex = track(createPaintedSignTexture('NEON BAY SPEEDWAY', 'TRIBÜNE · KURVE 4', 0xc98a3c, 640, 160));
      const standSign = new THREE.Mesh(
        new THREE.PlaneGeometry(11.5, 2.6),
        new THREE.MeshStandardMaterial({ map: standSignTex, transparent: true, roughness: 0.82, metalness: 0.04 }),
      );
      standSign.position.set(standCX, standBaseY + 7.35, 183.58);
      scene.add(standSign);
      addRoundedBox(scene, 12.0, 2.9, 0.16, 0.05, darkSteel, standCX, standBaseY + 7.35, 183.44, shadows);

      // Paddock-Zelte hinter der Boxenmauer (gedeckte Stofffarben, Stahlgestänge, Rückwand, Werkbank)
      const tentColors = [0x3f6b6b, 0xb8843c, 0x9c4438, 0x6e7f8c, 0x7a6a52];
      const tentCenters = [46, 57, 68, 79];
      tentCenters.forEach((tx, index) => {
        const fabric = new THREE.MeshStandardMaterial({ color: tentColors[index % tentColors.length], roughness: 0.86, metalness: 0.02 });
        addRoundedBox(scene, 9.0, 0.18, 6.0, 0.06, fabric, tx, 3.25, 166.8, shadows, true);
        addBox(scene, 8.6, 2.7, 0.08, fabric, tx, 1.55, 164.0, shadows);
        addBox(scene, 0.08, 2.7, 5.2, fabric, tx - 4.3, 1.55, 166.9, shadows);
        addBox(scene, 0.08, 2.7, 5.2, fabric, tx + 4.3, 1.55, 166.9, shadows);
        for (const [lx, lz] of [[-4.3, 164.0], [4.3, 164.0], [-4.3, 169.7], [4.3, 169.7]]) {
          addBox(scene, 0.12, 3.3, 0.12, steelMat, tx + lx, 1.65, lz, shadows);
        }
        // Werkbank + Werkzeugkisten
        addTiledBox(scene, 3.4, 0.9, 0.8, concreteMat, tx - 1.4, 0.486, 164.6, 2.0, shadows, true);
        addRoundedBox(scene, 3.5, 0.1, 0.95, 0.03, woodMat, tx - 1.4, 0.98, 164.6, shadows);
        addBox(scene, 0.9, 0.5, 0.55, darkSteel, tx + 2.2, 0.29, 164.6, shadows);
        addBox(scene, 1.8, 0.35, 0.5, new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.85 }), tx + 0.4, 0.2, 164.6, shadows);
        // Team-Banner an der Vorderkante
        const teamTex = track(createPaintedSignTexture(`TEAM ${String(index + 1).padStart(2, '0')}`, 'NEON BAY PADDOCK', tentColors[index % tentColors.length], 512, 176));
        const teamSign = new THREE.Mesh(
          new THREE.PlaneGeometry(4.2, 1.3),
          new THREE.MeshStandardMaterial({ map: teamTex, transparent: true, roughness: 0.85, metalness: 0.03 }),
        );
        teamSign.position.set(tx, 2.7, 169.88);
        scene.add(teamSign);
      });

      // Starter-Kontrollturm am Paddock-Ende (Blick auf Start/Ziel)
      const towerX = 92.8;
      const towerZ = 163.0;
      addTiledBox(scene, 4.6, 5.8, 4.6, concreteMat, towerX, 2.94, towerZ, 2.4, shadows, true);
      const controlGlass = makePbrMaterial(
        { color: 0x9fb6c2, roughness: 0.25, metalness: 0.35, envMapIntensity: 0.9 },
        'sidewalk',
        { roughness: 0.6, normalScale: 0.5 },
      );
      addRoundedBox(scene, 5.4, 1.9, 5.4, 0.08, controlGlass, towerX, 6.6, towerZ, shadows, true);
      addTiledBox(scene, 6.2, 0.24, 6.2, corrugatedMat, towerX, 7.75, towerZ, 2.2, shadows, true);
      const controlLabel = track(createPaintedSignTexture('RACE CONTROL', 'NEON BAY SPEEDWAY', 0x4f7a86, 512, 160));
      const controlSign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4, 1.35),
        new THREE.MeshStandardMaterial({ map: controlLabel, transparent: true, roughness: 0.85, metalness: 0.03 }),
      );
      controlSign.position.set(towerX, 4.6, towerZ - 2.36);
      controlSign.rotation.y = Math.PI;
      scene.add(controlSign);
    }

    // ---------------- Waterfront (pier, water, clock tower) ----------------
    // Ruhiges Bucht-Wasser ohne Leuchtfarbe: Reflexion kommt aus HDRI und Himmel.
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x3d5666,
      roughness: 0.14,
      metalness: 0.55,
      envMapIntensity: 1.15,
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(340, 60), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.015, -70);
    scene.add(water);

    // Quay wall along the water edge (Beton)
    addTiledBox(scene, 320, 1.2, 0.7, concreteMat, 0, 0.4, -40.2, 2.4, false, true);
    // Railing along the quay
    const railMat = new THREE.MeshStandardMaterial({ color: 0x4a5258, roughness: 0.45, metalness: 0.7 });
    for (let x = -156; x <= 156; x += 4) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.05, 8), railMat);
      post.position.set(x, 1.0, -40.2);
      scene.add(post);
    }
    addBox(scene, 312, 0.07, 0.07, railMat, 0, 1.5, -40.2);
    addBox(scene, 312, 0.05, 0.05, railMat, 0, 1.05, -40.2);

    // Wooden pier extending into the bay
    const pierTex = track(createPierTexture());
    pierTex.repeat.set(3, 5);
    const pierMat = new THREE.MeshStandardMaterial({
      map: pierTex,
      color: 0xb08a6a,
      roughness: 0.85,
    });
    addBox(scene, 9, 0.22, 15, pierMat, 0, 0.42, -47.5, false, shadows);
    const pierLampMat = new THREE.MeshStandardMaterial({ color: 0xe8dcc4, roughness: 0.5, metalness: 0.2 });
    for (const x of [-4.4, 4.4]) {
      for (let z = -41; z >= -54; z -= 3.2) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.25, 8), railMat);
        post.position.set(x, 0.98, z);
        scene.add(post);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), pierLampMat);
        lamp.position.set(x, 1.67, z);
        scene.add(lamp);
      }
    }
    // Moored boat
    {
      const boat = new THREE.Group();
      const hullMat = new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 0.55, metalness: 0.1 });
      addRoundedBox(boat, 2.6, 0.8, 6.4, 0.3, hullMat, 0, 0.35, 0, shadows);
      addRoundedBox(boat, 1.9, 0.9, 2.4, 0.2, hullMat, 0, 1.05, -0.8, shadows);
      addBox(boat, 1.7, 0.45, 0.08, new THREE.MeshStandardMaterial({ color: 0x1c2a32, roughness: 0.1, metalness: 0.8 }), 0, 1.15, 0.42);
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0x9a5a3e, roughness: 0.55, metalness: 0.2 });
      addBox(boat, 2.64, 0.16, 6.3, stripeMat, 0, 0.48, 0);
      boat.position.set(9.5, 0.05, -46);
      boat.rotation.y = 0.25;
      scene.add(boat);
    }

    // Clock tower across the bay for depth
    {
      const towerGroup = new THREE.Group();
      const stone = new THREE.MeshStandardMaterial({ color: 0x7d766a, roughness: 0.9, metalness: 0.04 });
      addRoundedBox(towerGroup, 6, 30, 6, 0.3, stone, 0, 15, 0);
      addRoundedBox(towerGroup, 7.4, 1.2, 7.4, 0.2, stone, 0, 30.4, 0);
      addRoundedBox(towerGroup, 5, 5.5, 5, 0.25, stone, 0, 33.6, 0);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(3.6, 11, 4), stone);
      spire.position.y = 42;
      spire.rotation.y = Math.PI / 4;
      towerGroup.add(spire);
      const clockMat = new THREE.MeshStandardMaterial({ color: 0xe8d9b8, roughness: 0.6, metalness: 0.05 });
      const handMat = new THREE.MeshStandardMaterial({ color: 0x2a241c, roughness: 0.6, metalness: 0.2 });
      for (const face of [
        [0, 0, 3.06, 0],
        [0, 0, -3.06, Math.PI],
        [3.06, 0, 0, Math.PI / 2],
        [-3.06, 0, 0, -Math.PI / 2],
      ]) {
        const clockFace = new THREE.Mesh(new THREE.CircleGeometry(1.8, 24), clockMat);
        clockFace.position.set(face[0], 33.6, face[2]);
        clockFace.rotation.y = face[3];
        towerGroup.add(clockFace);
        const hand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.2, 0.05), handMat);
        hand.position.set(face[0], 33.9, face[2]);
        hand.rotation.y = face[3];
        towerGroup.add(hand);
      }
      towerGroup.position.set(8, 0, -78);
      scene.add(towerGroup);
    }

    // ---------------- Buildings ----------------
    const storefrontTextures = new Map<string, THREE.Texture>();
    const signLookup: Record<string, { variant: 'garage' | 'diner' | 'hq' | 'radio'; title: string; sub: string }> = {
      'fm-garage': { variant: 'garage', title: 'BMR AUTOHANDEL', sub: '336i GRATIS · Sechszylinder' },
      'liberty-diner': { variant: 'diner', title: 'LIBERTY DINER', sub: 'Open 24h · Kaffee & Burger' },
      'contact-hq': { variant: 'hq', title: 'KONTAKT HQ', sub: 'Missionen · Neon Bay' },
      'radio-tower-base': { variant: 'radio', title: 'RADIO FM', sub: '98.4 · 101.2 · 104.6' },
    };
    const awningCache = new Map<string, THREE.Texture>();
    const getAwning = (a: number, b: number) => {
      const key = `${a}-${b}`;
      let tex = awningCache.get(key);
      if (!tex) {
        tex = track(createAwningTexture(a, b));
        awningCache.set(key, tex);
      }
      return tex;
    };

    const buildingVisuals = new Map<string, THREE.Mesh>();
    // Natürliche gedeckte Akzentfarben für Ladenfronten und Schilder (kein Neon).
    const naturalAccents: Record<string, number> = {
      'fm-garage': 0xb8843c,
      'liberty-diner': 0x9c4438,
      'contact-hq': 0x4f5a63,
      'radio-tower-base': 0x3f6b6b,
    };
    GTA_BUILDINGS.forEach((b) => {
      // Fallback-Box (nur sichtbar, bis das GLB-Modell geladen ist): PBR-Beton statt Einfarbenfläche.
      const facadeMat = concreteMat;
      const box = new THREE.Mesh(new THREE.BoxGeometry(b.width, b.height, b.depth), facadeMat);
      box.position.set(b.x, b.height / 2 + 0.15, b.z);
      box.castShadow = shadows;
      box.receiveShadow = shadows;
      scene.add(box);
      buildingVisuals.set(b.id, box);

      // Betonsockel (PBR) statt dunkler Plinth-Box; keine Neon-Dachlinien oder Dachkästen mehr.
      addTiledBox(scene, b.width + 0.3, 0.9, b.depth + 0.3, concreteMat, b.x, 0.45, b.z, 2.4, false, shadows);
      const frontZ = b.z > 0 ? b.z - b.depth / 2 : b.z + b.depth / 2;
      const frontDir = b.z > 0 ? -1 : 1;
      const frontRot = b.z > 0 ? Math.PI : 0;

      const spec = signLookup[b.id];
      if (spec) {
        const accentHex = naturalAccents[b.id] ?? b.accentHex;
        // Gemalte Ladenfront + Markise + gemaltes Schild (Tageslicht, keine Leuchtreklame)
        let storeTex = storefrontTextures.get(spec.variant);
        if (!storeTex) {
          storeTex = track(createPaintedStorefrontTexture(spec.variant, accentHex));
          storefrontTextures.set(spec.variant, storeTex);
        }
        const storePlane = new THREE.Mesh(
          new THREE.PlaneGeometry(11.2, 4.1),
          new THREE.MeshStandardMaterial({ map: storeTex, roughness: 0.85, metalness: 0.04 }),
        );
        storePlane.position.set(b.x, 2.6, frontZ + frontDir * 0.2);
        storePlane.rotation.y = frontRot;
        storePlane.receiveShadow = true;
        scene.add(storePlane);

        // Markise mit natürlichen Stofffarben
        const awningTex = getAwning(
          spec.variant === 'diner' ? 0x9c4438 : accentHex,
          spec.variant === 'diner' ? 0xe6d5b8 : 0x2b2620,
        );
        const awning = new THREE.Mesh(
          new THREE.BoxGeometry(11.8, 0.16, 1.35),
          new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.85, metalness: 0.03 }),
        );
        awning.position.set(b.x, 4.75, frontZ + frontDir * 0.78);
        awning.rotation.x = frontDir * 0.14;
        awning.castShadow = shadows;
        scene.add(awning);

        // Gemaltes Schild
        const signTex = track(createPaintedSignTexture(spec.title, spec.sub, accentHex));
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(8.2, 2.6),
          new THREE.MeshStandardMaterial({ map: signTex, transparent: true, roughness: 0.8, metalness: 0.05 }),
        );
        sign.position.set(b.x, b.height - 1.75, frontZ + frontDir * 0.2);
        sign.rotation.y = frontRot;
        scene.add(sign);
      }
    });

    // Rooftop billboards
    {
      const billboardTex = track(createPaintedBillboardTexture());
      const billboardMat = new THREE.MeshStandardMaterial({ map: billboardTex, roughness: 0.85, metalness: 0.04 });
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x4c5459, roughness: 0.55, metalness: 0.6 });
      const makeBillboard = (x: number, y: number, z: number, rotationY: number, w: number, h: number) => {
        const group = new THREE.Group();
        const board = new THREE.Mesh(new THREE.PlaneGeometry(w, h), billboardMat);
        board.position.z = 0.06;
        group.add(board);
        addBox(group, w + 0.5, h + 0.5, 0.16, frameMat, 0, 0, -0.02);
        addBox(group, 0.2, 3.2, 0.2, frameMat, -w * 0.3, -(h / 2) - 1.4, -0.2);
        addBox(group, 0.2, 3.2, 0.2, frameMat, w * 0.3, -(h / 2) - 1.4, -0.2);
        addBox(group, w + 0.7, 0.12, 0.4, frameMat, 0, h / 2 + 0.3, 0.2);
        group.position.set(x, y, z);
        group.rotation.y = rotationY;
        scene.add(group);
      };
      makeBillboard(-21, 19.4, 28.5, Math.PI, 10.5, 5.2);
      makeBillboard(19, 17.4, -28.5, 0, 8.4, 4.2);
    }

    // ---------------- Street props (prozedurale Fallbacks, bis die GLB-Modelle geladen sind) ----------------
    const carVisuals = new Map<string, THREE.Group>();
    const streetLampVisuals: Array<{ fallback: THREE.Group; x: number; z: number; rotation: number }> = [];
    const palmVisuals: Array<{ fallback: THREE.Group; x: number; z: number; rotation: number }> = [];
    const planterPositions: Array<{ x: number; z: number }> = [];
    const trafficLightVisuals: Array<{ fallback: THREE.Group; x: number; z: number; rotation: number }> = [];
    for (const prop of GTA_PROPS) {
      if (prop.kind === 'lamp') {
        const rotationY = prop.x > 0 ? Math.PI : 0;
        const lamp = buildLamp(rotationY, shadows);
        lamp.position.set(prop.x, 0.18, prop.z);
        scene.add(lamp);
        streetLampVisuals.push({ fallback: lamp, x: prop.x, z: prop.z, rotation: rotationY });
      } else if (prop.kind === 'palm') {
        const palm = buildPalm(shadows);
        palm.position.set(prop.x, 0.18, prop.z);
        palm.rotation.y = prop.x * 1.7 + prop.z;
        scene.add(palm);
        palmVisuals.push({ fallback: palm, x: prop.x, z: prop.z, rotation: prop.x * 1.7 + prop.z });
      } else if (prop.kind === 'car') {
        const car = buildCar(prop.colorHex ?? 0xf43f5e, shadows);
        car.position.set(prop.x, 0.04, prop.z);
        car.rotation.y = prop.rotation ?? 0;
        scene.add(car);
        carVisuals.set(prop.id, car);
      } else if (prop.kind === 'tower') {
        // Stahlgittermast mit Warnfarbe oben (natürlicher Funkmast statt Neon-Zylinder)
        const steel = new THREE.MeshStandardMaterial({ color: 0x8a9195, roughness: 0.5, metalness: 0.6 });
        const redPaint = new THREE.MeshStandardMaterial({ color: 0x9a4136, roughness: 0.72, metalness: 0.2 });
        addTiledBox(scene, 2.4, 0.7, 2.4, concreteMat, prop.x, 6.55, prop.z, 2.0, false, shadows);
        for (const [sx, sz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 24, 6), steel);
          leg.position.set(prop.x + sx, 6.9 + 12, prop.z + sz);
          leg.castShadow = shadows;
          scene.add(leg);
        }
        for (let y = 8.4; y < 30.5; y += 2.4) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.07, 0.9), y > 24 ? redPaint : steel);
          rail.position.set(prop.x, y, prop.z);
          scene.add(rail);
        }
        addBox(scene, 0.12, 5.4, 0.12, steel, prop.x, 32.1, prop.z, shadows);
        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 12, 10),
          new THREE.MeshStandardMaterial({
            color: 0xb54a3c,
            roughness: 0.45,
            metalness: 0.1,
            emissive: 0x7a2d22,
            emissiveIntensity: 0.35,
          }),
        );
        beacon.position.set(prop.x, 34.9, prop.z);
        scene.add(beacon);
      } else if (prop.kind === 'bench') {
        if (!profile.extraDetails) continue;
        const bench = buildBench();
        bench.position.set(prop.x, 0.18, prop.z);
        bench.rotation.y = prop.rotation ?? 0;
        scene.add(bench);
      } else if (prop.kind === 'hydrant') {
        if (!profile.extraDetails) continue;
        const hydrant = buildHydrant();
        hydrant.position.set(prop.x, 0.18, prop.z);
        scene.add(hydrant);
      } else if (prop.kind === 'bin') {
        if (!profile.extraDetails) continue;
        const bin = buildBin();
        bin.position.set(prop.x, 0.18, prop.z);
        scene.add(bin);
      } else if (prop.kind === 'planter') {
        if (!profile.extraDetails) continue;
        const planter = buildPlanter();
        planter.position.set(prop.x, 0.18, prop.z);
        scene.add(planter);
        planterPositions.push({ x: prop.x, z: prop.z });
      } else if (prop.kind === 'trafficLight') {
        if (!profile.extraDetails) continue;
        const traffic = buildTrafficLight(prop.rotation ?? 0);
        traffic.position.set(prop.x, 0.18, prop.z);
        scene.add(traffic);
        trafficLightVisuals.push({ fallback: traffic, x: prop.x, z: prop.z, rotation: prop.rotation ?? 0 });
      }
    }

    // Street name signs
    if (profile.extraDetails) {
      const signAveTex = track(createStreetSignTexture('NEON AVE', '98.4 FM'));
      const signHarborTex = track(createStreetSignTexture('HARBOR ST', '→ Pier'));
      const signs: Array<[number, number, THREE.Texture]> = [
        [-7.2, 8.3, signAveTex],
        [7.2, -8.3, signAveTex],
        [-8.6, -9.4, signHarborTex],
        [8.6, 9.8, signHarborTex],
      ];
      for (const [sx, sz, tex] of signs) {
        const sign = buildStreetSign('', '', tex);
        sign.position.set(sx, 0.18, sz);
        sign.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        scene.add(sign);
      }
    }


    // ---------------- Spielerfahrzeug (umschaltbar: BMR 336i / Volt E) ----------------
    const interactGlyph = device.isMobile ? 'Tippen' : 'E';
    const modelLibrary = new GtaModelLibrary();
    let activeVehicleSpec: GtaVehicleSpec = getGtaVehicleSpec(vehicleIdRef.current);
    let playerModelLoaded = false;
    const testVehicle = new THREE.Group();
    const vehicleBody = new THREE.Group();
    testVehicle.add(vehicleBody);
    testVehicle.position.set(vehicleRef.current.x, vehicleRef.current.y, vehicleRef.current.z);
    testVehicle.rotation.y = vehicleRef.current.yaw;
    scene.add(testVehicle);
    let testVehicleLabelTex = track(
      createLabelTexture(
        activeVehicleSpec.name,
        `${interactGlyph} · ${activeVehicleSpec.modelLabel}`,
        activeVehicleSpec.accentHex,
      ),
    );
    const testVehicleLabel = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: testVehicleLabelTex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    testVehicleLabel.position.set(0, 2.65, 0);
    testVehicleLabel.scale.set(3.4, 0.95, 1);
    testVehicle.add(testVehicleLabel);
    let testVehicleWheels: GtaCarWheelRef[] = [];
    let testVehicleTailMat: THREE.MeshStandardMaterial | null | undefined = null;

    const buildFallbackVehicleBody = (spec: GtaVehicleSpec) => {
      for (const child of [...vehicleBody.children]) vehicleBody.remove(child);
      const fallback = buildCar(spec.paintHex, shadows);
      vehicleBody.add(fallback);
      testVehicleWheels = (fallback.userData.wheels ?? []) as GtaCarWheelRef[];
      testVehicleTailMat = fallback.userData.tailMat as THREE.MeshStandardMaterial | undefined;
    };
    const setPlayerVehicleLabel = (spec: GtaVehicleSpec) => {
      const nextTex = createLabelTexture(
        spec.name,
        `${interactGlyph} · ${spec.modelLabel}`,
        spec.accentHex,
      );
      textures.push(nextTex);
      const oldTex = testVehicleLabelTex;
      testVehicleLabelTex = nextTex;
      const labelMat = testVehicleLabel.material as THREE.SpriteMaterial;
      labelMat.map = nextTex;
      labelMat.needsUpdate = true;
      oldTex.dispose();
    };
    const applyPlayerVehicleVisual = (spec: GtaVehicleSpec, refreshLabel: boolean) => {
      const model = playerModelLoaded ? modelLibrary.createCarFor(spec.modelKey, shadows) : null;
      if (model) {
        for (const child of [...vehicleBody.children]) vehicleBody.remove(child);
        vehicleBody.add(model.group);
        testVehicleWheels = model.wheels;
        testVehicleTailMat = model.tailMat ?? null;
      } else {
        buildFallbackVehicleBody(spec);
      }
      if (refreshLabel) setPlayerVehicleLabel(spec);
    };
    applyPlayerVehicleVisual(activeVehicleSpec, false);

    const switchPlayerVehicle = (nextId: GtaVehicleId) => {
      const spec = getGtaVehicleSpec(nextId);
      activeVehicleSpec = spec;
      if (drivingRef.current) {
        const v = vehicleRef.current;
        vehicleRef.current = {
          ...v,
          vx: 0,
          vz: 0,
          vy: 0,
          yawRate: 0,
          steer: 0,
          speedForward: 0,
          slip: 0,
          gear: 'N',
        };
        const rig = cameraRigRef.current;
        rig.yaw = v.yaw + Math.PI;
        lapStateRef.current = createGtaTrackState(lapStateRef.current.bestLapTime);
      } else {
        vehicleRef.current = createInitialGtaTestVehicleState();
        const rig = cameraRigRef.current;
        rig.yaw = vehicleRef.current.yaw + Math.PI;
        rig.pitch = 0.32;
        rig.distance = 7.6;
      }
      audioRef.current?.stopEngine(true);
      applyPlayerVehicleVisual(spec, true);
      raceStateRef.current = createGtaRaceState();
      setRaceUi(IDLE_RACE_UI);
      setRaceSubmit({ status: 'idle', rank: null, message: null });
      setResultOpen(false);
      setGoFlash(false);
    };

    // ---------------- NPC-Verkehr auf Südring und Innenringen (x = 0 / z = 0) ----------------
    const trafficCount = profile.tier === 'low' ? 6 : profile.tier === 'normal' ? 9 : 12;
    const trafficCars: GtaTrafficCar[] = createGtaTrafficCars(trafficCount);
    const trafficVisuals = new Map<string, THREE.Group>();
    for (const car of trafficCars) {
      const visual = new THREE.Group();
      visual.position.set(car.x, 0.04, car.z);
      visual.rotation.y = car.yaw;
      const fallback = buildCar(car.colorHex, shadows);
      visual.add(fallback);
      scene.add(visual);
      trafficVisuals.set(car.id, visual);
    }

    // ---------------- CC0-Modelle (Kenney GLB + Fahrzeuge) nachladen und einsetzen ----------------
    void modelLibrary.loadAll().then(() => {
      if (disposed) return;

      for (const b of GTA_BUILDINGS) {
        const model = modelLibrary.createBuildingFor(b, shadows);
        if (!model) continue;
        const box = buildingVisuals.get(b.id);
        if (box) box.visible = false;
        scene.add(model);
      }

      for (const prop of GTA_PROPS) {
        if (prop.kind !== 'car') continue;
        const visual = carVisuals.get(prop.id);
        if (!visual) continue;
        const carModel = modelLibrary.createCarFor(prop.id, shadows, prop.colorHex);
        if (!carModel) continue;
        for (const child of [...visual.children]) visual.remove(child);
        visual.add(carModel.group);
      }

      for (const car of trafficCars) {
        const visual = trafficVisuals.get(car.id);
        if (!visual) continue;
        const carModel = modelLibrary.createCarFor(car.modelKey, shadows, car.colorHex);
        if (!carModel) continue;
        for (const child of [...visual.children]) visual.remove(child);
        visual.add(carModel.group);
      }

      // ---- GLB-Umgebung: Stadt-Laternen, Ampeln, Planter-Pflanzen, Kulissen & Props ----
      const tierLevel = profile.skylineDensity; // 0 = low, 1 = normal, 2 = high
      for (const lamp of streetLampVisuals) {
        const model = modelLibrary.createEnvProp('lampCurvedDouble', shadows, { height: 6.9 });
        if (!model) continue;
        model.position.set(lamp.x, 0.18, lamp.z);
        model.rotation.y = lamp.rotation;
        lamp.fallback.visible = false;
        scene.add(model);
      }
      for (const palm of palmVisuals) {
        const model = modelLibrary.createEnvProp('palmTall', shadows, { height: 5.8 });
        if (!model) continue;
        model.position.set(palm.x, 0.18, palm.z);
        model.rotation.y = palm.rotation;
        palm.fallback.visible = false;
        scene.add(model);
      }
      for (const tl of trafficLightVisuals) {
        const model = modelLibrary.createEnvProp('trafficLight', shadows, { height: 4.8 });
        if (!model) continue;
        model.position.set(tl.x, 0.18, tl.z);
        model.rotation.y = tl.rotation;
        tl.fallback.visible = false;
        scene.add(model);
      }
      // Planter-Grün aus echten GLB-Büschen
      let planterIndex = 0;
      for (const p of planterPositions) {
        const bush = modelLibrary.createEnvProp(planterIndex % 2 === 0 ? 'bushDetailed' : 'bush', shadows, { height: 0.95 });
        if (bush) {
          bush.position.set(p.x, 0.72, p.z);
          bush.rotation.y = planterIndex * 1.7;
          scene.add(bush);
        }
        planterIndex++;
      }
      // Kulissen-Gebäude außerhalb der Stadtgrenzen (nach Leistungsstufe)
      for (const gb of GTA_ENV_BUILDINGS) {
        if (!envDensityVisible(gb.density, tierLevel)) continue;
        const model = modelLibrary.createSceneryBuilding(gb, shadows);
        if (model) scene.add(model);
      }
      // Straßenlaternen der Umgebung (Einzel- oder Doppelarm)
      for (const lamp of GTA_ENV_LAMPS) {
        if (!envDensityVisible(lamp.density, tierLevel)) continue;
        const model = modelLibrary.createEnvProp(lamp.model, shadows, { height: 7.2 });
        if (!model) continue;
        model.position.set(lamp.x, envGroundY(lamp.x, lamp.z), lamp.z);
        model.rotation.y = lamp.rotation ?? 0;
        scene.add(model);
      }
      const placeEnv = (placement: GtaEnvPlacement) => {
        const model = modelLibrary.createEnvProp(placement.model, shadows, {
          ...(placement.height !== undefined ? { height: placement.height } : {}),
          ...(placement.width !== undefined ? { width: placement.width } : {}),
          ...(placement.depth !== undefined ? { depth: placement.depth } : {}),
        });
        if (!model) return;
        model.position.set(placement.x, placement.y ?? envGroundY(placement.x, placement.z), placement.z);
        model.rotation.y = placement.rotation ?? 0;
        scene.add(model);
      };
      for (const plant of GTA_ENV_GREENERY) {
        if (!envDensityVisible(plant.density, tierLevel)) continue;
        placeEnv(plant);
      }
      for (const prop of GTA_ENV_PROPS) {
        if (prop.model === 'bollard') continue; // Poller werden unten als Zylinder gebaut
        if (!envDensityVisible(prop.density, tierLevel)) continue;
        placeEnv(prop);
      }
      // Gelbe Poller vor Garage und Diner: abgerundete Zylinder mit Kappe
      const bollardMat = new THREE.MeshStandardMaterial({ color: 0xc29a45, roughness: 0.55, metalness: 0.25 });
      const bollardCapMat = new THREE.MeshStandardMaterial({ color: 0x2e2c28, roughness: 0.7, metalness: 0.15 });
      for (const b of GTA_ENV_BOLLARDS) {
        const y = envGroundY(b.x, b.z);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.86, 12), bollardMat);
        post.position.set(b.x, y + 0.43, b.z);
        post.castShadow = shadows;
        post.receiveShadow = true;
        scene.add(post);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 8), bollardCapMat);
        cap.position.set(b.x, y + 0.88, b.z);
        cap.castShadow = shadows;
        scene.add(cap);
      }
      // Reifenstapel an Drift-Gelände, Boxengasse und Grünstreifen (InstancedMesh aus Torus-Reifen)
      const stackTires: Array<{ x: number; y: number; z: number; rotY: number }> = [];
      for (const stack of GTA_ENV_TIRE_STACKS) {
        if (!envDensityVisible(stack.density, tierLevel)) continue;
        const baseY = envGroundY(stack.x, stack.z);
        const count = profile.tier === 'low' ? Math.min(2, stack.tires) : stack.tires;
        for (let i = 0; i < count; i++) {
          stackTires.push({ x: stack.x, y: baseY + 0.17 + i * 0.305, z: stack.z, rotY: (stack.x * 0.7 + i * 0.45) % Math.PI });
        }
      }
      if (stackTires.length > 0) {
        const stackMesh = new THREE.InstancedMesh(tireGeometry, tireMaterial, stackTires.length);
        const dummy = new THREE.Object3D();
        stackTires.forEach((t, i) => {
          dummy.position.set(t.x, t.y, t.z);
          dummy.rotation.set(Math.PI / 2, t.rotY, 0);
          dummy.scale.setScalar(1.0);
          dummy.updateMatrix();
          stackMesh.setMatrixAt(i, dummy.matrix);
        });
        stackMesh.instanceMatrix.needsUpdate = true;
        stackMesh.castShadow = shadows;
        stackMesh.receiveShadow = true;
        scene.add(stackMesh);
      }

      playerModelLoaded = true;
      activeVehicleSpec = getGtaVehicleSpec(vehicleIdRef.current);
      applyPlayerVehicleVisual(activeVehicleSpec, true);
    });

    // ---------------- Spot markers ----------------
    const spotMarkerMap = new Map<
      string,
      {
        group: THREE.Group;
        ring: THREE.Mesh;
        ringOuter: THREE.Mesh;
        glow: THREE.Mesh;
        beam: THREE.Mesh;
        crystal: THREE.Mesh;
        label: THREE.Sprite;
        light: THREE.PointLight;
        baseColor: number;
      }
    >();
    for (const spot of GTA_SPOTS) {
      const group = new THREE.Group();
      const spotOnSidewalk = Math.abs(spot.x) > 4.2 || Math.abs(spot.z) > 4.2;
      group.position.set(spot.x, spotOnSidewalk ? 0.18 : 0.02, spot.z);

      const padGlowTex = track(createRadialGlowTexture(spot.accentHex, 1));
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(3.6, 3.6),
        new THREE.MeshBasicMaterial({
          map: padGlowTex,
          transparent: true,
          opacity: 0.32,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.04;
      group.add(glow);

      const ringMat = new THREE.MeshBasicMaterial({ color: spot.accentHex });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.055, 8, 40), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.07;
      group.add(ring);

      const ringOuterMat = new THREE.MeshBasicMaterial({
        color: spot.accentHex,
        transparent: true,
        opacity: 0.45,
      });
      const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.03, 6, 40), ringOuterMat);
      ringOuter.rotation.x = -Math.PI / 2;
      ringOuter.position.y = 0.06;
      group.add(ringOuter);

      const beamMat = createLightConeMaterial(spot.accentHex, 0.16);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.95, 3.1, 20, 1, true),
        beamMat,
      );
      beam.position.y = 1.6;
      group.add(beam);

      const crystalMat = new THREE.MeshStandardMaterial({
        color: spot.accentHex,
        emissive: spot.accentHex,
        emissiveIntensity: 0.4,
        roughness: 0.35,
        metalness: 0.35,
      });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), crystalMat);
      crystal.position.y = 2.35;
      group.add(crystal);

      const labelTex = track(
        createLabelTexture(spot.name, `${spot.kind} · ${interactGlyph}`, spot.accentHex),
      );
      const label = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: labelTex,
          transparent: true,
          depthWrite: false,
        }),
      );
      label.position.y = 3.5;
      label.scale.set(3.6, 1.02, 1);
      group.add(label);

      const light = new THREE.PointLight(spot.accentHex, 3, 7, 2);
      light.position.y = 1.6;
      group.add(light);

      scene.add(group);
      spotMarkerMap.set(spot.id, {
        group,
        ring,
        ringOuter,
        glow,
        beam,
        crystal,
        label,
        light,
        baseColor: spot.accentHex,
      });
    }

    // ---------------- Player ----------------
    const player = buildPlayerModel(shadows);
    scene.add(player.group);

    const blobShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.7),
      new THREE.MeshBasicMaterial({
        map: track(createBlobShadowTexture()),
        transparent: true,
        opacity: shadows ? 0.45 : 0.75,
        depthWrite: false,
      }),
    );
    blobShadow.rotation.x = -Math.PI / 2;
    blobShadow.position.y = 0.035;
    scene.add(blobShadow);

    // ---------------- Atmosphere: dezente Staub-/Pollenpartikel im Sonnenlicht ----------------
    const dust = (() => {
      if (!profile.atmosphereParticles) return null;
      const count = 90;
      const positions = new Float32Array(count * 3);
      let s = 777;
      const rnd = () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 0xffffffff;
      };
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (rnd() - 0.5) * 70;
        positions[i * 3 + 1] = 0.8 + rnd() * 9;
        positions[i * 3 + 2] = (rnd() - 0.5) * 70;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: 0xffe2bd,
        size: 0.11,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      });
      const points = new THREE.Points(geo, mat);
      scene.add(points);
      return points;
    })();

    // ---------------- Post-processing ----------------
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    const width = container.clientWidth || 1280;
    const height = container.clientHeight || 720;
    if (profile.bloom) {
      composer = new EffectComposer(renderer);
      composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap));
      composer.setSize(width, height);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), profile.bloomStrength, 0.45, 0.9);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    // ---------------- Input & camera state ----------------
    // Kamera-Zustand liegt in einem Ref und überlebt Grafikstufen-Wechsel.
    const camState = cameraRigRef.current;
    const targetVec = new THREE.Vector3();
    const desiredCam = new THREE.Vector3();
    camera.position.set(0, 4.4, 34);
    camera.lookAt(0, 1.7, 26);

    const keys = new Set<string>();
    let rafId = 0;
    let lastTime = performance.now();
    let stepAccumulator = 0;
    let elapsed = 0;
    let currentVisitedKey = '';
    let visualYaw = stateRef.current.yaw;
    const minimap = minimapRef.current;
    const mctx = minimap ? minimap.getContext('2d') : null;

    const unlockAudio = () => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.unlock();
      setAudioUnlocked(audio.isUnlocked);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (uiBlockedRef.current) return;
      if (MOVEMENT_KEYS.has(event.code)) event.preventDefault();
      unlockAudio();
      if (event.repeat) return;
      keys.add(event.code);
      if (event.code === 'KeyC') {
        cycleCameraRef.current();
        return;
      }
      if (event.code === 'KeyE' || event.code === 'Enter') {
        interactHandlerRef.current();
      }
      if (event.code === 'KeyR') {
        raceStartRef.current();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      keys.delete(event.code);
    };
    const onWindowBlur = () => keys.clear();

    let dragPointerId: number | null = null;
    const onPointerDown = (event: PointerEvent) => {
      if (dragPointerId !== null) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      unlockAudio();
      dragPointerId = event.pointerId;
      camState.dragging = true;
      camState.lastX = event.clientX;
      camState.lastY = event.clientY;
      try {
        renderer.domElement.setPointerCapture(event.pointerId);
      } catch {
        // Pointer Capture ist optional.
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!camState.dragging || dragPointerId !== event.pointerId) return;
      const dx = event.clientX - camState.lastX;
      const dy = event.clientY - camState.lastY;
      camState.lastX = event.clientX;
      camState.lastY = event.clientY;
      camState.yaw -= dx * 0.0052;
      camState.pitch = Math.max(0.1, Math.min(0.92, camState.pitch + dy * 0.0038));
    };
    const onPointerUp = (event: PointerEvent) => {
      if (dragPointerId !== null && dragPointerId !== event.pointerId) return;
      dragPointerId = null;
      camState.dragging = false;
      if (renderer.domElement.hasPointerCapture(event.pointerId)) {
        renderer.domElement.releasePointerCapture(event.pointerId);
      }
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      camState.distance = Math.max(4.4, Math.min(16.5, camState.distance + event.deltaY * 0.004));
    };
    const onContextMenu = (event: Event) => event.preventDefault();
    const onResize = () => {
      const w = container.clientWidth || 1280;
      const h = container.clientHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer?.setSize(w, h);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('resize', onResize);

    const isPressed = (...codes: string[]) => codes.some((code) => keys.has(code));

    const drawMinimap = (view: { x: number; z: number; yaw: number }, time: number) => {
      if (!minimap || !mctx) return;
      const size = 164;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (minimap.width !== Math.round(size * dpr)) {
        minimap.width = Math.round(size * dpr);
        minimap.height = Math.round(size * dpr);
      }
      mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      mctx.clearRect(0, 0, size, size);
      const pad = 10;
      const mapRange = 300;
      const mapMinX = -150;
      const mapMinZ = -96;
      const toMap = (x: number, z: number): [number, number] => [
        pad + ((x - mapMinX) / mapRange) * (size - pad * 2),
        pad + ((z - mapMinZ) / mapRange) * (size - pad * 2),
      ];

      // background
      const bg = mctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 1.6);
      bg.addColorStop(0, 'rgba(17,28,52,0.92)');
      bg.addColorStop(1, 'rgba(5,9,18,0.92)');
      mctx.fillStyle = bg;
      mctx.beginPath();
      mctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
      mctx.fill();

      // water at north edge
      const [, waterY] = toMap(0, -38);
      mctx.fillStyle = 'rgba(12,54,92,0.75)';
      mctx.fillRect(0, 0, size, waterY);

      // Süd-Zone (Industrie, Drift-Gelände, Speedway)
      {
        const [sx1, sz1] = toMap(GTA_SOUTH_ZONE.minX, GTA_SOUTH_ZONE.minZ);
        const [sx2, sz2] = toMap(GTA_SOUTH_ZONE.maxX, GTA_SOUTH_ZONE.maxZ);
        mctx.fillStyle = 'rgba(26,34,54,0.9)';
        mctx.fillRect(sx1, sz1, sx2 - sx1, sz2 - sz1);
        const [dx1, dz1] = toMap(GTA_DRIFT_YARD.minX, GTA_DRIFT_YARD.minZ);
        const [dx2, dz2] = toMap(GTA_DRIFT_YARD.maxX, GTA_DRIFT_YARD.maxZ);
        mctx.fillStyle = 'rgba(120,90,26,0.55)';
        mctx.fillRect(dx1, dz1, dx2 - dx1, dz2 - dz1);
        mctx.strokeStyle = 'rgba(251,191,36,0.85)';
        mctx.lineWidth = 1;
        mctx.strokeRect(dx1 + 0.5, dz1 + 0.5, dx2 - dx1 - 1, dz2 - dz1 - 1);
        const [ox1, oz1] = toMap(GTA_SPEEDWAY.outer.minX, GTA_SPEEDWAY.outer.minZ);
        const [ox2, oz2] = toMap(GTA_SPEEDWAY.outer.maxX, GTA_SPEEDWAY.outer.maxZ);
        const [ix1, iz1] = toMap(GTA_SPEEDWAY.inner.minX, GTA_SPEEDWAY.inner.minZ);
        const [ix2, iz2] = toMap(GTA_SPEEDWAY.inner.maxX, GTA_SPEEDWAY.inner.maxZ);
        mctx.fillStyle = 'rgba(88,106,146,0.95)';
        mctx.fillRect(ox1, oz1, ox2 - ox1, oz2 - oz1);
        mctx.fillStyle = 'rgba(14,22,39,0.98)';
        mctx.fillRect(ix1, iz1, ix2 - ix1, iz2 - iz1);
        mctx.strokeStyle = 'rgba(56,189,248,0.8)';
        mctx.lineWidth = 1;
        mctx.strokeRect(ox1 + 0.5, oz1 + 0.5, ox2 - ox1 - 1, oz2 - oz1 - 1);
        const [fx1, fz1] = toMap(GTA_SPEEDWAY.startLine.x - 0.9, GTA_SPEEDWAY.startLine.z);
        const [fx2, fz2] = toMap(GTA_SPEEDWAY.startLine.x + 0.9, GTA_SPEEDWAY.startLine.z + 4.2);
        mctx.fillStyle = '#f8fafc';
        mctx.fillRect(fx1, fz1, Math.max(1.2, fx2 - fx1), Math.max(1.5, fz2 - fz1));
        // Nächstes Renn-Checkpoint-Tor gelb markieren
        const nextRaceGate = getGtaRaceCheckpointGate(raceStateRef.current);
        if (nextRaceGate) {
          const [gx, gy] = toMap(nextRaceGate.x, nextRaceGate.z);
          mctx.beginPath();
          mctx.arc(gx, gy, 4 + Math.sin(time * 6) * 1.2, 0, Math.PI * 2);
          mctx.fillStyle = '#facc15';
          mctx.fill();
          mctx.strokeStyle = '#ffffff';
          mctx.lineWidth = 1.2;
          mctx.stroke();
        }
      }

      // roads (Straßenraster der Stadt; vertikale Straßen enden an der Südachse)
      mctx.fillStyle = 'rgba(70,86,120,0.85)';
      for (const connector of GTA_CONNECTORS) {
        const [cx1, cz1] = toMap(connector.minX, connector.minZ);
        const [cx2, cz2] = toMap(connector.maxX, connector.maxZ);
        mctx.fillRect(cx1, cz1, Math.max(1, cx2 - cx1), cz2 - cz1);
      }
      for (const rz of GTA_ROAD_Z) {
        const [x1, z1] = toMap(GTA_BLOCK_BOUNDS.minX, rz - GTA_ROAD_HALF_WIDTH);
        const [x2, z2] = toMap(GTA_BLOCK_BOUNDS.maxX, rz + GTA_ROAD_HALF_WIDTH);
        mctx.fillRect(x1, z1, x2 - x1, Math.max(1.5, z2 - z1));
      }
      for (const rx of GTA_ROAD_X) {
        const [x1, z1] = toMap(rx - GTA_ROAD_HALF_WIDTH, GTA_BLOCK_BOUNDS.minZ);
        const [x2, z2] = toMap(rx + GTA_ROAD_HALF_WIDTH, GTA_CITY_ROAD_MAX_Z);
        mctx.fillRect(x1, z1, Math.max(1.5, x2 - x1), z2 - z1);
      }

      // buildings
      for (const b of GTA_BUILDINGS) {
        const [bx1, bz1] = toMap(b.x - b.width / 2, b.z - b.depth / 2);
        const [bx2, bz2] = toMap(b.x + b.width / 2, b.z + b.depth / 2);
        mctx.fillStyle = 'rgba(58,58,56,0.95)';
        mctx.fillRect(bx1, bz1, bx2 - bx1, bz2 - bz1);
        mctx.strokeStyle = 'rgba(214,202,180,0.55)';
        mctx.lineWidth = 1;
        mctx.strokeRect(bx1 + 0.5, bz1 + 0.5, bx2 - bx1 - 1, bz2 - bz1 - 1);
      }

      // spots
      for (const spot of GTA_SPOTS) {
        const [sx, sy] = toMap(spot.x, spot.z);
        const visited = progressRef.current.visitedSpotIds.includes(spot.id);
        const isNearby = nearestSpotRef.current?.id === spot.id;
        if (isNearby) {
          mctx.beginPath();
          mctx.arc(sx, sy, 7 + Math.sin(time * 5) * 1.4, 0, Math.PI * 2);
          mctx.strokeStyle = '#ffffff';
          mctx.lineWidth = 1.4;
          mctx.stroke();
        }
        mctx.beginPath();
        mctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
        mctx.fillStyle = visited ? '#34d399' : hexToCss(spot.accentHex);
        mctx.fill();
      }

      // NPC-Verkehr
      for (const car of trafficCars) {
        const [tcx, tcy] = toMap(car.x, car.z);
        mctx.fillStyle = hexToCss(car.colorHex);
        mctx.fillRect(tcx - 1.6, tcy - 1.6, 3.2, 3.2);
      }

      // Nächster Kurierfahrt-Stopp (pulsierende Raute)
      const deliveryStopNow = getGtaDeliveryStop(deliveryRef.current);
      if (deliveryStopNow) {
        const [dsx, dsy] = toMap(deliveryStopNow.x, deliveryStopNow.z);
        const diamond = 5.5 + Math.sin(time * 5) * 1.3;
        mctx.beginPath();
        mctx.moveTo(dsx, dsy - diamond);
        mctx.lineTo(dsx + diamond, dsy);
        mctx.lineTo(dsx, dsy + diamond);
        mctx.lineTo(dsx - diamond, dsy);
        mctx.closePath();
        mctx.fillStyle = hexToCss(deliveryStopNow.accentHex);
        mctx.fill();
        mctx.strokeStyle = '#ffffff';
        mctx.lineWidth = 1.2;
        mctx.stroke();
      }

      // Spielerfahrzeug
      const [tvx, tvy] = toMap(vehicleRef.current.x, vehicleRef.current.z);
      mctx.fillStyle = hexToCss(activeVehicleSpec.accentHex);
      mctx.fillRect(tvx - 2.2, tvy - 2.2, 4.4, 4.4);

      // player / vehicle arrow
      const [px, py] = toMap(view.x, view.z);
      const headingX = Math.sin(view.yaw);
      const headingZ = Math.cos(view.yaw);
      const perpX = Math.cos(view.yaw);
      const perpZ = -Math.sin(view.yaw);
      const tipX = px + headingX * 7.5;
      const tipY = py + headingZ * 7.5;
      mctx.beginPath();
      mctx.moveTo(tipX, tipY);
      mctx.lineTo(px - headingX * 4 + perpX * 4.4, py - headingZ * 4 + perpZ * 4.4);
      mctx.lineTo(px - headingX * 4 - perpX * 4.4, py - headingZ * 4 - perpZ * 4.4);
      mctx.closePath();
      mctx.fillStyle = '#ffffff';
      mctx.shadowColor = '#38bdf8';
      mctx.shadowBlur = 8;
      mctx.fill();
      mctx.shadowBlur = 0;

      // north marker
      mctx.fillStyle = 'rgba(191,219,254,0.9)';
      mctx.font = '700 10px "JetBrains Mono", monospace';
      mctx.textAlign = 'center';
      mctx.fillText('N', size / 2, 13);
    };

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      if (vehicleSwapRef.current) {
        const nextVehicleId = vehicleSwapRef.current;
        vehicleSwapRef.current = null;
        if (nextVehicleId !== activeVehicleSpec.id) switchPlayerVehicle(nextVehicleId);
      }

      const drivingNow = drivingRef.current;
      const inputBlocked = uiBlockedRef.current;
      const keyDown = (...codes: string[]) =>
        !inputBlocked && codes.some((code) => keys.has(code));
      const touchWalk = inputBlocked
        ? { forward: false, back: false, left: false, right: false, sprint: false }
        : mapJoystickToWalk(touchMoveRef.current);
      const touchDrive = inputBlocked
        ? { throttle: 0, brake: 0, steer: 0 }
        : mapJoystickToDrive(touchMoveRef.current);
      // NPC-Verkehr bewegen (bremst vor Kurven, anderen Autos und dem Spieler).
      const trafficObstacle = drivingNow
        ? { x: vehicleRef.current.x, z: vehicleRef.current.z, radius: 1.3 }
        : { x: stateRef.current.x, z: stateRef.current.z, radius: 0.5 };
      const trafficNext = stepGtaTraffic(trafficCars, dt, [trafficObstacle]);
      for (let i = 0; i < trafficCars.length; i++) trafficCars[i] = trafficNext[i];
      for (const car of trafficCars) {
        const visual = trafficVisuals.get(car.id);
        if (!visual) continue;
        visual.position.set(car.x, 0.04, car.z);
        visual.rotation.y = car.yaw;
      }

      let vehicleAccel = 0;
      if (drivingNow) {
        const raceLocked = raceStateRef.current.phase === 'countdown';
        const keyboardThrottle = keyDown('KeyW', 'ArrowUp') ? 1 : 0;
        const keyboardBrake = keyDown('KeyS', 'ArrowDown') ? 1 : 0;
        const keyboardSteer =
          (keyDown('KeyA', 'ArrowLeft') ? 1 : 0) -
          (keyDown('KeyD', 'ArrowRight') ? 1 : 0);
        const vehicleInput = raceLocked
          ? { throttle: 0, brake: 0, steer: 0, handbrake: true }
          : {
              throttle: Math.max(keyboardThrottle, touchDrive.throttle),
              brake: Math.max(keyboardBrake, touchDrive.brake),
              steer: Math.abs(keyboardSteer) > 0 ? keyboardSteer : touchDrive.steer,
              handbrake: keyDown('Space') || touchHandbrakeRef.current,
            };
        if (raceLocked) {
          // Während des Countdowns bleibt das Fahrzeug auf der Startaufstellung stehen.
          vehicleRef.current = { ...vehicleRef.current, vx: 0, vz: 0, yawRate: 0, steer: 0 };
        }
        const previousForward = vehicleRef.current.speedForward;
        // Verkehrsautos sind für das Spielerfahrzeug feste Kollider (Auffahrschutz).
        const drivingWorld = {
          ...GTA_PHYSICS_WORLD,
          colliders: [...GTA_PHYSICS_WORLD.colliders, ...getGtaTrafficColliders(trafficCars)],
        };
        const steppedVehicle = stepVehicle(
          vehicleRef.current,
          vehicleInput,
          dt,
          activeVehicleSpec.config,
          drivingWorld,
        );
        vehicleAccel = (steppedVehicle.speedForward - previousForward) / Math.max(dt, 1e-3);
        vehicleRef.current = steppedVehicle;
        const lapBefore = lapStateRef.current.lapCount;
        const nextLapState = stepGtaTrackLap(lapStateRef.current, steppedVehicle, elapsed);
        lapStateRef.current = nextLapState;
        if (nextLapState.lapCount > lapBefore && nextLapState.bestLapTime !== null) {
          saveStoredGtaBestLap(nextLapState.bestLapTime);
        }
        // Checkpoint-Rennen auf dem Speedway: Countdown, Tore, Runden, Ziel.
        const raceBefore = raceStateRef.current;
        if (raceBefore.phase === 'countdown' || raceBefore.phase === 'racing') {
          const raceStep = stepGtaRace(raceBefore, steppedVehicle, dt);
          raceStateRef.current = raceStep.state;
          const raceEvents = raceStep.events;
          if (raceEvents.countdownTick !== null) {
            audioRef.current?.playRaceBeep(raceEvents.countdownTick === 0);
            if (raceEvents.countdownTick > 0) {
              setRaceUi((prev) => ({ ...prev, countdown: raceEvents.countdownTick ?? prev.countdown }));
            }
          }
          if (raceEvents.go) {
            setRaceUi((prev) => ({ ...prev, phase: 'racing', countdown: 0 }));
            setGoFlash(true);
            window.setTimeout(() => setGoFlash(false), 950);
          }
          if (raceEvents.checkpointPassed && !raceEvents.finished) {
            audioRef.current?.playRaceCheckpoint();
            setRaceUi((prev) => ({
              ...prev,
              checkpointIndex: raceStep.state.checkpointIndex,
              lap: raceStep.state.lap,
              lastLapTime: raceStep.state.lastLapTime,
              bestLapTime: raceStep.state.bestLapTime,
            }));
          }
          if (raceEvents.finished) {
            audioRef.current?.playRaceFinish();
            setRaceUi({
              phase: 'finished',
              countdown: 0,
              lap: GTA_RACE_LAPS,
              checkpointIndex: GTA_RACE_TOTAL_CHECKPOINTS,
              lastLapTime: raceStep.state.lastLapTime,
              bestLapTime: raceStep.state.bestLapTime,
              totalTime: raceStep.state.totalTime,
            });
            raceFinishRef.current(raceStep.state);
          }
        }
        const audio = audioRef.current;
        if (audio) {
          audio.updateEngine({
            speedKmh: getVehicleSpeedKmh(steppedVehicle),
            throttle: vehicleInput.throttle,
            brake: Math.max(vehicleInput.brake, vehicleInput.handbrake ? 1 : 0),
            slip: steppedVehicle.slip,
            gear: steppedVehicle.gear,
            profile: activeVehicleSpec.soundProfile,
          });
          if (steppedVehicle.collided && steppedVehicle.lastImpactSpeed > 2.5) {
            audio.playCrash(Math.min(1, steppedVehicle.lastImpactSpeed / 14));
          }
          if (nextLapState.lapCount > lapBefore && nextLapState.bestLapTime !== null) {
            audio.playSpotDiscovered();
          }
        }
      } else {
        const input = {
          forward: keyDown('KeyW', 'ArrowUp') || touchWalk.forward,
          back: keyDown('KeyS', 'ArrowDown') || touchWalk.back,
          left: keyDown('KeyA', 'ArrowLeft') || touchWalk.left,
          right: keyDown('KeyD', 'ArrowRight') || touchWalk.right,
          sprint: keyDown('ShiftLeft', 'ShiftRight') || touchWalk.sprint || touchSprintRef.current,
          cameraYaw: camState.yaw,
        };
        const dynamicColliders = [
          ...GTA_COLLIDERS,
          getGtaTestVehicleCollider(vehicleRef.current, activeVehicleSpec.config),
        ];
        stateRef.current = stepGtaPlayer(stateRef.current, input, dt, dynamicColliders);
      }
      const next = stateRef.current;
      const vehicle = vehicleRef.current;
      const focusX = drivingNow ? vehicle.x : next.x;
      const focusZ = drivingNow ? vehicle.z : next.z;

      // Kurierfahrt: Timer, Stopps in Reihenfolge, Ziel oder Zeit abgelaufen.
      if (deliveryRef.current.phase === 'active') {
        const deliveryStep = stepGtaDelivery(deliveryRef.current, { x: focusX, z: focusZ }, dt);
        deliveryRef.current = deliveryStep.state;
        if (deliveryStep.events.stopReached) deliveryStopRef.current(deliveryStep.state);
        if (deliveryStep.events.finished) deliveryFinishRef.current(deliveryStep.state);
        if (deliveryStep.events.failed) deliveryFailRef.current(deliveryStep.state);
      }
      if (deliveryTimeRef.current) {
        const deliveryNow = deliveryRef.current;
        deliveryTimeRef.current.textContent = formatGtaLapTime(
          deliveryNow.phase === 'active'
            ? deliveryNow.remaining
            : deliveryNow.phase === 'finished'
              ? deliveryNow.totalTime
              : null,
        );
      }
      if (deliveryDistanceRef.current) {
        const stopNow = getGtaDeliveryStop(deliveryRef.current);
        deliveryDistanceRef.current.textContent = stopNow
          ? `${Math.round(Math.hypot(stopNow.x - focusX, stopNow.z - focusZ))} m`
          : '--';
      }
      // Kurierfahrt-Zielmarker: Lichtsäule pulsiert am aktiven Stopp.
      {
        const stopNow = getGtaDeliveryStop(deliveryRef.current);
        deliveryMarker.visible = stopNow !== null;
        if (stopNow) {
          const stopIdx = Math.max(
            0,
            GTA_DELIVERY_STOPS.findIndex((stop) => stop.id === stopNow.id),
          );
          ensureDeliveryLabel(stopNow, stopIdx);
          deliveryMarker.position.set(stopNow.x, 0.02, stopNow.z);
          const beamMat = deliveryBeam.material as THREE.ShaderMaterial;
          beamMat.uniforms.uColor.value.setHex(stopNow.accentHex);
          beamMat.uniforms.uStrength.value = 0.36 + Math.sin(elapsed * 4) * 0.1;
          deliveryRingMat.color.setHex(stopNow.accentHex);
          deliveryRingOuterMat.color.setHex(stopNow.accentHex);
          deliveryRing.rotation.z = elapsed * 0.5;
          deliveryRingOuter.rotation.z = -elapsed * 0.35;
          const markerPulse = 1 + Math.sin(elapsed * 5) * 0.05;
          deliveryRing.scale.set(markerPulse, markerPulse, 1);
          deliveryLabelMat.opacity = 0.85 + Math.sin(elapsed * 5) * 0.15;
          deliveryLabel.position.y = 6.6 + Math.sin(elapsed * 2) * 0.12;
        }
      }

      // Spieler-Mesh (zu Fuß) inkl. Lauf-Animation & Kontaktschatten
      player.group.visible = !drivingNow;
      blobShadow.visible = !drivingNow;
      if (!drivingNow) {
        // Smooth mesh yaw toward movement direction
        let yawDiff = next.yaw - visualYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        visualYaw += yawDiff * Math.min(1, dt * 14);

        const groundLevel = getGtaGroundHeight(next.x, next.z);
        const onSidewalk = groundLevel > 0.1;
        player.group.position.set(next.x, groundLevel - 0.17, next.z);
        player.group.rotation.y = visualYaw;
        const speed = Math.hypot(next.vx, next.vz);
        const swing = next.moving ? Math.sin(next.bobTime * 4.9) * Math.min(1, speed / 4) : 0;
        player.legLeft.rotation.x = swing * 0.82;
        player.legRight.rotation.x = -swing * 0.82;
        player.armLeft.rotation.x = -swing * 0.62;
        player.armRight.rotation.x = swing * 0.62;
        player.torso.position.y = 1.2 + Math.abs(swing) * 0.035 + (next.moving ? 0 : Math.sin(elapsed * 2) * 0.012);
        player.torso.rotation.x = next.sprinting && next.moving ? 0.14 : 0.03 * speed * 0.1;
        player.headGroup.position.y = 1.82 + Math.abs(swing) * 0.02;
        blobShadow.position.set(next.x, groundLevel + 0.025, next.z);
        const shadowScale = 1 - Math.min(0.25, next.sprinting ? 0.12 : 0);
        blobShadow.scale.set(shadowScale, shadowScale, 1);

        // Footsteps
        if (speed > 0.6) {
          stepAccumulator += speed * dt;
          const stride = next.sprinting ? 2.35 : 1.7;
          if (stepAccumulator >= stride) {
            stepAccumulator = 0;
            audioRef.current?.playFootstep(next.sprinting);
          }
        } else {
          stepAccumulator = Math.min(stepAccumulator, 0.8);
        }
      } else {
        stepAccumulator = 0;
      }

      // Spielerfahrzeug-Mesh: Position, Ausrichtung, Räder, Federung/Roll-Neigung, Bremslichter
      const cameraModeNow = cameraModeRef.current;
      testVehicle.position.set(vehicle.x, vehicle.y, vehicle.z);
      testVehicle.rotation.y = vehicle.yaw;
      testVehicle.visible = !(drivingNow && cameraModeNow === 'hood');
      for (const wheel of testVehicleWheels) {
        if (wheel.front) wheel.pivot.rotation.y = vehicle.steer;
        wheel.spin.rotation.x = vehicle.wheelSpin;
      }
      {
        // Karosserie neigt sich beim Bremsen/Beschleunigen und lehnt sich in Kurven nach außen.
        // Das Motorrad legt sich in Kurven deutlich stärker in die Schräge.
        const isBike = activeVehicleSpec.kind === 'bike';
        const targetPitch = drivingNow ? Math.max(-0.055, Math.min(0.07, -vehicleAccel * 0.006)) : 0;
        const rollLimit = isBike ? 0.3 : 0.1;
        const rollScale = isBike ? 0.011 : 0.0045;
        const targetRoll = drivingNow
          ? Math.max(-rollLimit, Math.min(rollLimit, -vehicle.yawRate * vehicle.speedForward * rollScale))
          : 0;
        const bodySmooth = 1 - Math.exp(-8 * dt);
        vehicleBody.rotation.x += (targetPitch - vehicleBody.rotation.x) * bodySmooth;
        vehicleBody.rotation.z += (targetRoll - vehicleBody.rotation.z) * bodySmooth;
        const bounce = drivingNow ? Math.min(0.05, Math.abs(vehicleAccel) * 0.0025) : 0;
        vehicleBody.position.y += (bounce - vehicleBody.position.y) * bodySmooth;
      }
      if (testVehicleTailMat) {
        const brakingNow =
          keyDown('KeyS', 'ArrowDown') || keyDown('Space') || touchDrive.brake > 0.2 || touchHandbrakeRef.current;
        testVehicleTailMat.emissiveIntensity = brakingNow ? 5.2 : 2;
      }
      testVehicleLabel.visible = !drivingNow;

      // Einsteigen anbieten, wenn der Spieler zu Fuß nah am Spielerfahrzeug ist
      const nearVeh = !drivingNow && isNearGtaTestVehicle(next.x, next.z, vehicle);
      if (nearVeh !== nearVehicleRef.current) {
        nearVehicleRef.current = nearVeh;
        setNearVehicle(nearVeh);
      }

      // HUD-Werte (direkt im DOM, keine React-Rerenders pro Frame)
      if (speedValueRef.current) {
        speedValueRef.current.textContent = String(Math.round(getVehicleSpeedKmh(vehicle)));
      }
      if (gearValueRef.current) {
        gearValueRef.current.textContent = drivingNow ? vehicle.gear : 'N';
      }
      const lapNow = lapStateRef.current;
      if (lapTimeRef.current) {
        lapTimeRef.current.textContent = formatGtaLapTime(
          lapNow.lapActive && drivingNow ? lapNow.currentLapTime : null,
        );
      }
      if (bestLapRef.current) {
        bestLapRef.current.textContent = formatGtaLapTime(lapNow.bestLapTime);
      }
      if (raceTimeRef.current) {
        const raceNow = raceStateRef.current;
        raceTimeRef.current.textContent = formatGtaLapTime(
          raceNow.phase === 'racing'
            ? raceNow.elapsed
            : raceNow.phase === 'finished'
              ? raceNow.totalTime
              : null,
        );
      }

      // Checkpoint-Tore: das nächste Tor leuchtet gelb und pulsiert.
      {
        const raceNow = raceStateRef.current;
        const nextRaceGate = getGtaRaceCheckpointGate(raceNow);
        const raceHighlight = raceNow.phase === 'racing' || raceNow.phase === 'countdown';
        for (const marker of raceGateMarkers) {
          const active = raceHighlight && nextRaceGate !== null && marker.gateIndex === nextRaceGate.index;
          const baseColor = marker.gateIndex === 0 ? 0xd9a441 : 0x5a949a;
          const color = active ? 0xf2c14e : baseColor;
          marker.mat.color.setHex(color);
          marker.mat.emissive.setHex(color);
          marker.mat.emissiveIntensity = active ? 1.1 + Math.sin(elapsed * 7) * 0.3 : 0.28;
          marker.labelMat.opacity = active ? 1 : 0.78;
          const pulse = active ? 1 + Math.sin(elapsed * 6) * 0.06 : 1;
          marker.label.scale.set(3.4 * pulse, 0.95 * pulse, 1);
        }
      }

      // Spot proximity (während der Fahrt deaktiviert)
      let nearest: GtaSpot | null = null;
      if (!drivingNow) {
        nearest = getNearestGtaSpot(next.x, next.z, GTA_SPOTS);
      }
      const nearestId = nearest?.id ?? null;
      const currentNearestId = nearestSpotRef.current?.id ?? null;
      if (nearestId !== currentNearestId) {
        nearestSpotRef.current = nearest;
        setNearbySpot(nearest);
      }

      // Spot marker animation
      const visitedKey = progressRef.current.visitedSpotIds.join(',');
      const visitedChanged = visitedKey !== currentVisitedKey;
      if (visitedChanged) currentVisitedKey = visitedKey;
      let idx = 0;
      for (const spot of GTA_SPOTS) {
        const marker = spotMarkerMap.get(spot.id);
        if (!marker) continue;
        const visited = progressRef.current.visitedSpotIds.includes(spot.id);
        const isNearby = nearestId === spot.id;
        const color = visited ? 0x34d399 : marker.baseColor;
        if (visitedChanged) {
          (marker.ring.material as THREE.MeshBasicMaterial).color.setHex(color);
          (marker.ringOuter.material as THREE.MeshBasicMaterial).color.setHex(color);
          (marker.beam.material as THREE.ShaderMaterial).uniforms.uColor.value.setHex(color);
          (marker.crystal.material as THREE.MeshStandardMaterial).color.setHex(color);
          (marker.crystal.material as THREE.MeshStandardMaterial).emissive.setHex(color);
          (marker.glow.material as THREE.MeshBasicMaterial).color.setHex(color);
          marker.light.color.setHex(color);
          marker.light.intensity = visited ? 1.5 : 3;
          marker.label.material.color.setHex(visited ? 0x9ff5cf : 0xffffff);
        }
        marker.crystal.position.y = 2.35 + Math.sin(elapsed * 2.1 + idx * 1.3) * 0.2;
        marker.crystal.rotation.y = elapsed * 1.3 + idx;
        marker.ring.rotation.z = elapsed * 0.45 * (idx % 2 === 0 ? 1 : -1);
        marker.ringOuter.rotation.z = -elapsed * 0.3 * (idx % 2 === 0 ? 1 : -1);
        const pulse = isNearby ? 1 + Math.sin(elapsed * 6) * 0.06 : 1;
        marker.ring.scale.set(pulse, pulse, 1);
        (marker.beam.material as THREE.ShaderMaterial).uniforms.uStrength.value = isNearby
          ? 0.3
          : visited
            ? 0.08
            : 0.16;
        (marker.glow.material as THREE.MeshBasicMaterial).opacity = isNearby ? 0.55 : visited ? 0.18 : 0.32;
        marker.label.position.y = 3.5 + Math.sin(elapsed * 1.8 + idx) * 0.08;
        idx++;
      }

      // Water shimmer (Roughness statt Emissive: echte HDRI-Reflexionen)
      waterMat.roughness = 0.14 + Math.sin(elapsed * 0.7) * 0.025;

      // Dust drift
      if (dust) {
        dust.rotation.y = elapsed * 0.015;
        dust.position.y = Math.sin(elapsed * 0.4) * 0.15;
      }

      // Sonne folgt dem Fokuspunkt: weiche Schatten bleiben immer im Blickfeld.
      sunLight.position.set(focusX + sunOffset.x, sunOffset.y, focusZ + sunOffset.z);
      sunLight.target.position.set(focusX, 0, focusZ);
      sunLight.target.updateMatrixWorld();

      // Kamera: zu Fuß Orbit; beim Fahren dynamische Verfolger-/Weit-/Hauben-Kamera.
      let targetFov = 58;
      if (drivingNow && cameraModeNow === 'hood') {
        const hoodRig = getDriveCameraRig(
          'hood',
          getVehicleSpeedKmh(vehicle),
          vehicle.slip,
          activeVehicleSpec.kind,
        );
        const sin = Math.sin(vehicle.yaw);
        const cos = Math.cos(vehicle.yaw);
        const hoodX = vehicle.x + sin * hoodRig.forwardOffset;
        const hoodY = vehicle.y + hoodRig.height;
        const hoodZ = vehicle.z + cos * hoodRig.forwardOffset;
        const smoothedHood = smoothChaseCamera(
          { x: camera.position.x, y: camera.position.y, z: camera.position.z },
          { x: hoodX, y: hoodY, z: hoodZ },
          dt,
          { damping: hoodRig.damping, minHeight: 0.6 },
        );
        camera.position.set(smoothedHood.x, smoothedHood.y, smoothedHood.z);
        camera.lookAt(hoodX + sin * 14, hoodY - 0.22, hoodZ + cos * 14);
        targetFov = hoodRig.fov + Math.min(10, getVehicleSpeedKmh(vehicle) * 0.05);
      } else {
        const speedKmhNow = drivingNow ? getVehicleSpeedKmh(vehicle) : 0;
        const rig = getDriveCameraRig(
          drivingNow ? cameraModeNow : 'chase',
          speedKmhNow,
          drivingNow ? vehicle.slip : 0,
          activeVehicleSpec.kind,
        );
        if (drivingNow) {
          if (!camState.dragging) {
            // Kamera blickt beim Driften zwischen Fahrzeugrichtung und Fahrtrichtung.
            const speedAbs = Math.hypot(vehicle.vx, vehicle.vz);
            const travelYaw = speedAbs > 3 ? Math.atan2(vehicle.vx, vehicle.vz) : vehicle.yaw;
            const driftBlend = Math.min(1, vehicle.slip * 1.15) * 0.5;
            const viewYaw = vehicle.yaw + shortestAngleDelta(vehicle.yaw, travelYaw) * driftBlend;
            const desiredYaw = viewYaw + Math.PI;
            camState.yaw +=
              shortestAngleDelta(camState.yaw, desiredYaw) * (1 - Math.exp(-rig.yawResponse * dt));
          }
          targetVec.set(vehicle.x, vehicle.y + rig.height, vehicle.z);
        } else {
          targetVec.set(next.x, 1.75, next.z);
        }
        const baseDistance = cameraModeNow === 'far' ? 12.6 : 8.8;
        const basePitch = cameraModeNow === 'far' ? 0.42 : 0.3;
        const camDistance = drivingNow
          ? camState.distance + Math.max(0, rig.distance - baseDistance)
          : camState.distance;
        const camPitch = Math.max(
          0.08,
          Math.min(0.92, camState.pitch + (drivingNow ? rig.pitch - basePitch : 0)),
        );
        const camPos = computeGtaCameraPosition(
          { x: targetVec.x, y: targetVec.y, z: targetVec.z },
          camState.yaw,
          camPitch,
          camDistance,
        );
        desiredCam.set(camPos.x, Math.max(1.15, camPos.y), camPos.z);
        const smoothedCamera = smoothChaseCamera(
          { x: camera.position.x, y: camera.position.y, z: camera.position.z },
          { x: desiredCam.x, y: desiredCam.y, z: desiredCam.z },
          dt,
          { damping: drivingNow ? rig.damping : 10, minHeight: 1.15 },
        );
        camera.position.set(smoothedCamera.x, smoothedCamera.y, smoothedCamera.z);
        camera.lookAt(targetVec.x, targetVec.y + 0.25, targetVec.z);
        targetFov = drivingNow ? rig.fov + Math.min(9, speedKmhNow * 0.05) : 58;
      }
      const nextFov = camera.fov + (targetFov - camera.fov) * (1 - Math.exp(-4 * dt));
      if (Math.abs(nextFov - camera.fov) > 0.01) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }

      drawMinimap(
        drivingNow
          ? { x: vehicle.x, z: vehicle.z, yaw: vehicle.yaw }
          : { x: next.x, z: next.z, yaw: next.yaw },
        elapsed,
      );

      if (composer) composer.render();
      else renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      camState.dragging = false;
      dragPointerId = null;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      bloomPass?.dispose();
      composer?.dispose();
      pbr.dispose();
      for (const texture of textures) texture.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) {
          material.forEach((m) => m.dispose());
        } else {
          material?.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveGraphicsQuality, lowSpecMode, accessState, device.isMobile]);

  const qualityButtonClass = (active: boolean) =>
    `rounded-md px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide transition-colors ${
      active
        ? 'bg-sky-400 text-[#08101c]'
        : 'border border-sky-400/20 bg-[#0b1524] text-slate-300 hover:text-white'
    }`;
  const vehicleButtonClass = (active: boolean) =>
    `rounded-lg px-2 py-1.5 text-left text-[10px] font-extrabold uppercase leading-tight tracking-wide transition-colors ${
      active
        ? 'bg-emerald-400 text-[#08101c] shadow-[0_0_16px_rgba(52,211,153,0.35)]'
        : 'border border-sky-400/20 bg-[#0b1524] text-slate-300 hover:text-white'
    }`;
  const touchInteractionLabel = dialogue
    ? 'Weiter'
    : driving
      ? 'Aussteigen'
      : nearVehicle
        ? 'Einsteigen'
        : nearbySpot
          ? nearbySpot.prompt
          : 'Interagieren';
  const touchInteractionEnabled = Boolean(dialogue || driving || nearVehicle || nearbySpot);
  const raceHudVisible = raceUi.phase === 'countdown' || raceUi.phase === 'racing';

  if (accessState !== 'granted') {
    return (
      <div
        data-testid="gta-fm-access-gate"
        className="relative flex h-[100dvh] w-full flex-col items-center justify-center overflow-hidden bg-[#050814] px-4 text-white"
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 30% 20%, rgba(244,63,94,0.18), transparent 45%), radial-gradient(circle at 75% 75%, rgba(56,189,248,0.16), transparent 50%)',
          }}
        />
        <div className="relative w-full max-w-md rounded-2xl border border-sky-400/25 bg-gradient-to-b from-[#0c1730]/95 to-[#060b17]/95 p-6 text-center shadow-2xl backdrop-blur-md">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-950/40 text-amber-300">
            {accessState === 'checking' ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <Lock className="h-6 w-6" />
            )}
          </div>
          <p className="mt-4 font-mono text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
            GTA FM · Admin-Beta
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-white">
            {accessState === 'checking' ? 'Admin-Zugang wird geprüft …' : 'Kein Admin-Zugang'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            {accessState === 'checking'
              ? 'Der Server prüft deine Admin-Sitzung, bevor Neon Bay geladen wird.'
              : 'GTA FM ist aktuell nur für Admins spielbar. Melde dich mit einem verifizierten Admin-Konto an.'}
          </p>
          {accessState === 'denied' && accessError && (
            <p className="mt-3 break-words rounded-xl border border-rose-400/30 bg-rose-950/40 px-3 py-2 text-[11px] font-semibold text-rose-200">
              {accessError}
            </p>
          )}
          {accessState === 'denied' && (
            <button
              type="button"
              onClick={onExit}
              data-testid="gta-fm-gate-exit-btn"
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-sky-400/30 bg-[#122033] px-4 py-2.5 text-xs font-extrabold text-slate-200 hover:bg-[#1a2c46] hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" /> Zurück zum Portal
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="gta-fm-game"
      data-device={device.kind}
      data-controls={showTouchControls ? 'touch' : 'keyboard'}
      onPointerDownCapture={handleRootPointerDownCapture}
      className="relative h-[100dvh] w-full overflow-hidden overscroll-none bg-[#050814] text-white select-none"
    >
      <div ref={mountRef} className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing" />

      {/* Cinematic vignette */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(2,4,12,0.42) 100%)',
        }}
      />

      {!compactHud && (
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 sm:p-5">
        {/* Top row */}
        <div className="flex items-start justify-between gap-3">
          {/* Location / objective card + Kurierfahrt-HUD */}
          <div className="flex w-[250px] flex-col gap-2 sm:w-[280px]">
          <div className="pointer-events-auto overflow-hidden rounded-2xl border border-sky-400/25 bg-gradient-to-b from-[#0c1730]/92 to-[#060b17]/92 shadow-2xl backdrop-blur-md">
            <div className="relative border-b border-sky-400/15 px-4 py-3">
              <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-fuchsia-500 via-amber-400 to-cyan-400" />
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-black uppercase tracking-[0.14em] text-amber-300">
                  GTA FM · {GTA_FM_VERSION} · Beta
                </span>
                <span className="rounded border border-cyan-400/40 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-cyan-200">
                  {getGtaGraphicsProfile(effectiveGraphicsQuality, lowSpecMode).label}
                </span>
              </div>
              <h1 className="mt-1.5 font-display text-xl font-extrabold leading-none tracking-tight text-white">
                NEON BAY
              </h1>
              <p className="mt-1 text-[11px] font-semibold text-slate-400">
                Admin-Beta · Stadt · Drift · Speedway · {playerName || 'Runner'}
              </p>
            </div>

            <div className="px-4 py-3">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-sky-200">
                <span className="flex items-center gap-1.5">
                  <Compass className="h-3.5 w-3.5" /> Orte erkundet
                </span>
                <span className="font-mono text-white">
                  {progress.visitedSpotIds.length}/{GTA_SPOTS.length}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#13203a]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-400 transition-all"
                  style={{ width: `${(progress.visitedSpotIds.length / GTA_SPOTS.length) * 100}%` }}
                />
              </div>
              <ul className="mt-2.5 space-y-1">
                {GTA_SPOTS.map((spot) => {
                  const visited = progress.visitedSpotIds.includes(spot.id);
                  const near = nearbySpot?.id === spot.id;
                  return (
                    <li
                      key={spot.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                        near
                          ? 'border-sky-300/60 bg-[#142747] text-white'
                          : 'border-sky-400/10 bg-[#0a1324]/80 text-slate-300'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full shadow-[0_0_8px_currentColor]"
                          style={{ backgroundColor: hexToCss(spot.accentHex), color: hexToCss(spot.accentHex) }}
                        />
                        <span className="truncate">{spot.name}</span>
                      </span>
                      {visited ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      ) : (
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      )}
                    </li>
                  );
                })}
              </ul>
              {progress.activeMissionId === GTA_DELIVERY_MISSION_ID && deliveryUi.phase !== 'active' && (
                <p className="mt-2.5 rounded-lg border border-amber-400/40 bg-amber-950/40 px-2.5 py-2 text-[11px] font-bold leading-snug text-amber-200">
                  Kurierfahrt unterbrochen – am Kontakt-HQ neu starten.
                </p>
              )}
            </div>
          </div>
          {deliveryUi.phase === 'active' && (
            <div
              data-testid="gta-fm-delivery-hud"
              className="pointer-events-auto overflow-hidden rounded-2xl border border-amber-300/45 bg-gradient-to-b from-[#1a1408]/94 to-[#0b1524]/94 shadow-2xl backdrop-blur-md"
            >
              <div className="flex items-center justify-between gap-2 border-b border-amber-400/20 px-3 py-2">
                <span className="flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-[0.12em] text-amber-300">
                  <Package className="h-3.5 w-3.5" /> Kurierfahrt
                </span>
                <span className="font-mono text-[10px] font-bold text-slate-300">
                  Stopp {Math.min(deliveryUi.stopIndex + 1, GTA_DELIVERY_STOPS.length)}/
                  {GTA_DELIVERY_STOPS.length}
                </span>
              </div>
              <div className="px-3 py-2">
                <p className="text-[11px] font-extrabold text-white">
                  Nächster Stopp: {getGtaDeliveryStop(deliveryUi)?.name ?? '–'}
                </p>
                <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[10px]">
                  <span className="flex items-center gap-1 text-slate-300">
                    <Timer className="h-3 w-3 text-amber-300" />
                    <span
                      ref={deliveryTimeRef}
                      data-testid="gta-fm-delivery-time"
                      className="text-sm font-black text-white"
                    >
                      {formatGtaLapTime(deliveryUi.remaining)}
                    </span>
                  </span>
                  <span
                    ref={deliveryDistanceRef}
                    data-testid="gta-fm-delivery-distance"
                    className="font-bold text-cyan-200"
                  >
                    --
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[9px] font-bold text-slate-400">
                  <span>Mit Auto schneller als zu Fuß</span>
                  <span>Best {formatGtaDeliveryTime(deliveryUi.bestMs)}</span>
                </div>
              </div>
            </div>
          )}
          </div>

          {/* Right stack: exit, graphics, sound, radio */}
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={onExit}
              data-testid="gta-fm-exit-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/25 bg-[#08101c]/85 px-3 py-2 text-xs font-bold text-slate-200 backdrop-blur hover:bg-[#122033] hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Zurück zum Portal
            </button>

            <div className="w-[236px] rounded-2xl border border-sky-400/25 bg-[#08101c]/88 p-3 shadow-2xl backdrop-blur-md">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-200">
                  <Car className="h-3.5 w-3.5" /> Fahrzeug
                </span>
                <span className="font-mono text-[9px] text-slate-400">Wählbar</span>
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1">
                {GTA_VEHICLES.map((vehicleOption) => (
                  <button
                    key={vehicleOption.id}
                    type="button"
                    data-testid={`gta-fm-vehicle-${vehicleOption.id}`}
                    onClick={() => handleSelectVehicle(vehicleOption.id)}
                    aria-pressed={selectedVehicle.id === vehicleOption.id}
                    className={vehicleButtonClass(selectedVehicle.id === vehicleOption.id)}
                  >
                    <span className="block">{vehicleOption.name}</span>
                    <span className="block truncate text-[8px] font-bold normal-case opacity-80">
                      {vehicleOption.modelLabel}
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[10px] leading-snug text-slate-400">{selectedVehicle.tagline}</p>
              <button
                type="button"
                onClick={cycleCameraMode}
                data-testid="gta-fm-camera-btn"
                className="mt-2 flex w-full items-center justify-between gap-2 rounded-xl border border-sky-400/20 bg-[#0b1524] px-2.5 py-1.5 text-[10px] font-extrabold text-slate-200 hover:text-white"
              >
                <span className="flex items-center gap-1.5">
                  <Camera className="h-3.5 w-3.5 text-cyan-300" /> Kamera: {cameraModeLabel}
                </span>
                <span className="rounded border border-sky-400/30 px-1.5 py-0.5 font-mono text-[9px] text-sky-300">
                  C
                </span>
              </button>

              <div className="mt-2 grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={handleStartRace}
                  disabled={!driving}
                  data-testid="gta-fm-race-start-btn"
                  title={driving ? 'Checkpoint-Rennen auf dem Speedway starten (R)' : 'Erst einsteigen'}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[10px] font-extrabold transition-colors ${
                    driving
                      ? 'border-amber-300/50 bg-amber-400/15 text-amber-100 hover:bg-amber-400/25'
                      : 'cursor-not-allowed border-slate-700/60 bg-[#0b1524] text-slate-500'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  {raceUi.phase === 'countdown' || raceUi.phase === 'racing' ? 'Neu starten' : 'Rennen'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLeaderboardOpen(true);
                    void refreshLeaderboard();
                  }}
                  data-testid="gta-fm-leaderboard-btn"
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/25 bg-[#0b1524] px-2 py-1.5 text-[10px] font-extrabold text-sky-100 hover:bg-[#122033]"
                >
                  <Trophy className="h-3.5 w-3.5 text-amber-300" /> Bestenliste
                </button>
              </div>
              <p className="mt-1.5 text-[9px] leading-snug text-slate-400">
                {driving
                  ? `Speedway-Rennen · ${GTA_RACE_LAPS} Runden · Taste R`
                  : 'Rennen: erst einsteigen, dann R drücken.'}
              </p>

              <div className="mt-3 h-px bg-sky-400/15" />

              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-200">
                  <Gauge className="h-3.5 w-3.5" /> Grafik
                </span>
                <span className="font-mono text-[9px] text-slate-400">Qualität</span>
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1">
                {(
                  [
                    ['low', 'Low'],
                    ['normal', 'Normal'],
                    ['high', 'High'],
                  ] as const
                ).map(([tier, label]) => (
                  <button
                    key={tier}
                    type="button"
                    data-testid={`gta-fm-quality-${tier}`}
                    onClick={() => handleQualityChange(tier)}
                    className={qualityButtonClass(qualityTier === tier)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="mt-3 h-px bg-sky-400/15" />

              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-200">Sound</span>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  data-testid="gta-fm-mute-btn"
                  aria-pressed={muted}
                  aria-label={muted ? 'Sound einschalten' : 'Sound stummschalten'}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-extrabold ${
                    muted
                      ? 'border-rose-400/50 bg-rose-950/60 text-rose-200'
                      : 'border-emerald-400/40 bg-emerald-950/40 text-emerald-200'
                  }`}
                >
                  {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  {muted ? 'Stumm' : 'An'}
                </button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Volume2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label="GTA FM Lautstärke"
                  data-testid="gta-fm-volume-slider"
                  className="h-1.5 w-full accent-sky-400"
                />
                <span className="w-8 shrink-0 text-right font-mono text-[10px] text-slate-300">
                  {Math.round(volume * 100)}%
                </span>
              </div>

              <div className="mt-3 flex items-center gap-2 rounded-xl border border-sky-400/15 bg-[#0b1524] px-2.5 py-2">
                <Radio className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-bold text-white">{activeStation.name}</p>
                  <p className="truncate text-[10px] text-slate-400">
                    {activeStation.frequency} MHz · {activeStation.tagline}
                  </p>
                </div>
                <div className="flex h-4 items-end gap-[2px]">
                  {[0, 1, 2, 3].map((bar) => (
                    <span
                      key={bar}
                      className="w-[3px] rounded-sm bg-cyan-300"
                      style={{
                        height: `${[40, 95, 65, 80][bar]}%`,
                        opacity: muted ? 0.25 : 0.9,
                        animation: muted ? 'none' : `pulse ${0.7 + bar * 0.18}s ease-in-out infinite alternate`,
                      }}
                    />
                  ))}
                </div>
              </div>
              {!audioUnlocked && (
                <p className="mt-2 text-[10px] leading-snug text-amber-200/90">
                  Klicke ins Spiel oder drücke eine Taste, um Stadt-Sound zu aktivieren.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Bottom row */}
        <div className="flex items-end justify-between gap-3">
          {/* Minimap + controls */}
          <div className="pointer-events-auto hidden flex-col items-start gap-2 sm:flex">
            <div className="relative rounded-full border border-sky-400/30 bg-[#060b17]/85 p-1 shadow-2xl backdrop-blur-md">
              <canvas
                ref={minimapRef}
                width={164}
                height={164}
                aria-label="Minikarte Neon Bay"
                className="block h-[164px] w-[164px] rounded-full"
              />
            </div>
            <div className="max-w-[340px] rounded-xl border border-sky-400/15 bg-[#08101c]/70 px-3 py-1.5 text-[10px] leading-relaxed text-slate-300 backdrop-blur">
              {driving ? (
                <>
                  <span className="font-mono font-bold text-white">W/S</span> Gas &amp; Bremse ·{' '}
                  <span className="font-mono font-bold text-white">A/D</span> Lenken ·{' '}
                  <span className="font-mono font-bold text-white">Space</span> Handbremse ·{' '}
                  <span className="font-mono font-bold text-white">C</span> Kamera-Ansicht ·{' '}
                  <span className="font-mono font-bold text-white">Maus</span> Kamera ·{' '}
                  <span className="font-mono font-bold text-white">E</span> Aussteigen
                </>
              ) : (
                <>
                  <span className="font-mono font-bold text-white">WASD</span> Bewegen ·{' '}
                  <span className="font-mono font-bold text-white">Shift</span> Sprint ·{' '}
                  <span className="font-mono font-bold text-white">Maus</span> Kamera ·{' '}
                  <span className="font-mono font-bold text-white">Rad</span> Zoom ·{' '}
                  <span className="font-mono font-bold text-white">E</span> Interagieren
                </>
              )}
            </div>
          </div>

          <div className="flex flex-1 flex-col items-center gap-2">
            {dialogue && (
              <div
                data-testid="gta-fm-dialogue"
                className="pointer-events-auto w-full max-w-xl overflow-hidden rounded-2xl border bg-[#060b17]/95 shadow-2xl backdrop-blur-md"
                style={{ borderColor: `${hexToCss(dialogue.accentHex)}99` }}
              >
                <div
                  className="h-1 w-full"
                  style={{ backgroundColor: hexToCss(dialogue.accentHex) }}
                />
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display text-base font-extrabold text-white sm:text-lg">
                      {dialogue.title}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setDialogue(null)}
                      aria-label="Dialog schließen"
                      className="rounded-lg border border-slate-700 bg-[#122033] p-1.5 text-slate-300 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-200 sm:text-sm">
                    {dialogue.body}
                  </p>
                  <p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-sky-300/80">
                    [E] oder Button zum Schließen
                  </p>
                </div>
              </div>
            )}

            {!dialogue && driving && (
              <div
                data-testid="gta-fm-speed-hud"
                className="pointer-events-none w-full max-w-xl rounded-2xl border border-fuchsia-400/40 bg-[#060b17]/92 px-4 py-3 shadow-2xl backdrop-blur-md"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">
                      <Car className="h-3.5 w-3.5" /> {selectedVehicle.name} ·{' '}
                      {selectedVehicle.modelLabel}
                    </p>
                    <p className="mt-0.5 text-[10px] leading-snug text-slate-400">
                      {selectedVehicle.drivetrainLabel} · W/S Gas &amp; Bremse · A/D Lenken · Space
                      Handbremse · C Kamera · R Rennen · E Aussteigen
                    </p>
                  </div>
                  <div className="flex shrink-0 items-end gap-2">
                    <span
                      ref={speedValueRef}
                      data-testid="gta-fm-speed-value"
                      className="font-mono text-2xl font-black leading-none text-white"
                    >
                      0
                    </span>
                    <span className="pb-0.5 text-[10px] font-bold text-slate-400">km/h</span>
                    <span
                      ref={gearValueRef}
                      data-testid="gta-fm-gear-value"
                      className="mb-0.5 rounded-md border border-sky-400/40 bg-sky-400/10 px-1.5 py-0.5 font-mono text-[11px] font-black text-sky-200"
                    >
                      N
                    </span>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-fuchsia-400/15 pt-1.5 font-mono text-[10px] text-slate-300">
                  <span className="flex items-center gap-1 font-bold uppercase tracking-wider text-cyan-300">
                    <Flag className="h-3 w-3" /> Speedway
                  </span>
                  <span className="text-slate-400">Runde</span>
                  <span ref={lapTimeRef} data-testid="gta-fm-lap-time">
                    --:--.--
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-400">Best</span>
                  <span ref={bestLapRef} data-testid="gta-fm-best-lap" className="text-cyan-200">
                    {formatGtaLapTime(lapStateRef.current.bestLapTime)}
                  </span>
                </div>
              </div>
            )}

            {!dialogue && !driving && nearVehicle && (
              <button
                type="button"
                onClick={handleInteract}
                data-testid="gta-fm-test-car-btn"
                className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-fuchsia-300/60 bg-[#060b17]/92 px-4 py-2.5 text-xs font-extrabold text-white shadow-2xl backdrop-blur-md transition-transform hover:scale-[1.02] hover:bg-[#122033] sm:text-sm"
              >
                <span className="rounded-lg bg-fuchsia-400 px-2 py-0.5 font-mono text-[11px] font-black text-[#08101c]">
                  E
                </span>
                <span>{selectedVehicle.name} einsteigen</span>
                <span className="text-slate-500">·</span>
                <span className="text-fuchsia-300">{selectedVehicle.modelLabel}</span>
              </button>
            )}

            {!dialogue && !driving && !nearVehicle && nearbySpot && (
              <button
                type="button"
                onClick={handleInteract}
                data-testid="gta-fm-interact-btn"
                className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-sky-300/50 bg-[#060b17]/92 px-4 py-2.5 text-xs font-extrabold text-white shadow-2xl backdrop-blur-md transition-transform hover:scale-[1.02] hover:bg-[#122033] sm:text-sm"
              >
                <span className="rounded-lg bg-sky-400 px-2 py-0.5 font-mono text-[11px] font-black text-[#08101c]">
                  E
                </span>
                <span>{nearbySpot.prompt}</span>
                <span className="text-slate-500">·</span>
                <span style={{ color: hexToCss(nearbySpot.accentHex) }}>{nearbySpot.name}</span>
              </button>
            )}
          </div>

          <div className="hidden w-[164px] sm:block" aria-hidden="true" />
        </div>
      </div>
      )}

      {compactHud && (
        <>
          {/* Kompakte Handy-HUD oben */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2"
            style={{
              paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
              paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
            }}
          >
            <div className="pointer-events-auto flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onExit}
                data-testid="gta-fm-exit-btn"
                aria-label="Zurück zum Portal"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-400/25 bg-[#08101c]/85 text-slate-200 backdrop-blur hover:bg-[#122033] hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0 rounded-xl border border-sky-400/25 bg-gradient-to-b from-[#0c1730]/92 to-[#060b17]/92 px-2.5 py-1.5 shadow-2xl backdrop-blur-md">
                <div className="flex items-center gap-2">
                  <p className="truncate font-mono text-[9px] font-black uppercase tracking-[0.12em] text-amber-300">
                    GTA FM · NEON BAY
                  </p>
                  <span className="shrink-0 rounded border border-cyan-400/40 bg-cyan-400/10 px-1 py-px font-mono text-[8px] font-bold text-cyan-200">
                    {getGtaGraphicsProfile(effectiveGraphicsQuality, lowSpecMode).label}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="flex items-center gap-1 text-[10px] font-extrabold leading-none text-white">
                    <Compass className="h-3 w-3 text-sky-300" />
                    Orte {progress.visitedSpotIds.length}/{GTA_SPOTS.length}
                  </span>
                  <span className="h-1 w-14 overflow-hidden rounded-full bg-[#13203a]">
                    <span
                      className="block h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-400"
                      style={{
                        width: `${(progress.visitedSpotIds.length / GTA_SPOTS.length) * 100}%`,
                      }}
                    />
                  </span>
                  <span className="truncate text-[10px] font-semibold text-slate-400">
                    {playerName || 'Runner'}
                  </span>
                </div>
              </div>
            </div>
            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Sound einschalten' : 'Sound stummschalten'}
                aria-pressed={muted}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border backdrop-blur ${
                  muted
                    ? 'border-rose-400/50 bg-rose-950/70 text-rose-200'
                    : 'border-emerald-400/40 bg-emerald-950/60 text-emerald-200'
                }`}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((open) => !open)}
                data-testid="gta-fm-mobile-menu-btn"
                aria-label="GTA FM Menü öffnen"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-sky-400/30 bg-[#08101c]/85 px-3 text-xs font-extrabold text-slate-100 backdrop-blur hover:bg-[#122033]"
              >
                <Settings className="h-4 w-4" />
                Menü
              </button>
            </div>
          </div>

          {deliveryUi.phase === 'active' && (
            <div
              data-testid="gta-fm-delivery-hud-compact"
              className={`pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-xl border border-amber-300/45 bg-[#060b17]/90 px-3 py-1.5 shadow-2xl backdrop-blur-md ${
                raceHudVisible ? 'top-28' : 'top-14'
              }`}
            >
              <Package className="h-3.5 w-3.5 text-amber-300" />
              <span className="text-[10px] font-extrabold text-amber-100">
                Stopp {Math.min(deliveryUi.stopIndex + 1, GTA_DELIVERY_STOPS.length)}/{GTA_DELIVERY_STOPS.length}
              </span>
              <span className="text-[10px] font-bold text-white">
                {getGtaDeliveryStop(deliveryUi)?.name ?? '–'}
              </span>
              <span className="text-slate-500">·</span>
              <Timer className="h-3 w-3 text-cyan-300" />
              <span
                ref={deliveryTimeRef}
                data-testid="gta-fm-delivery-time"
                className="font-mono text-[11px] font-black text-white"
              >
                {formatGtaLapTime(deliveryUi.remaining)}
              </span>
              <span
                ref={deliveryDistanceRef}
                data-testid="gta-fm-delivery-distance"
                className="font-mono text-[10px] font-bold text-cyan-200"
              >
                --
              </span>
            </div>
          )}

          {!dialogue && driving && (
            <div
              data-testid="gta-fm-speed-hud"
              className="pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 rounded-2xl border border-fuchsia-400/40 bg-[#060b17]/88 px-3 py-1.5 shadow-2xl backdrop-blur-md"
              style={{ bottom: 'max(0.85rem, env(safe-area-inset-bottom))' }}
            >
              <div className="flex items-center gap-2">
                <Car className="h-3.5 w-3.5 text-fuchsia-300" />
                <span className="text-[9px] font-extrabold uppercase tracking-wide text-fuchsia-200">
                  {selectedVehicle.name}
                </span>
                <span
                  ref={speedValueRef}
                  data-testid="gta-fm-speed-value"
                  className="font-mono text-xl font-black leading-none text-white"
                >
                  0
                </span>
                <span className="text-[9px] font-bold text-slate-400">km/h</span>
                <span
                  ref={gearValueRef}
                  data-testid="gta-fm-gear-value"
                  className="rounded-md border border-sky-400/40 bg-sky-400/10 px-1.5 py-0.5 font-mono text-[10px] font-black text-sky-200"
                >
                  N
                </span>
                <span className="h-4 w-px bg-fuchsia-400/25" />
                <Flag className="h-3 w-3 text-cyan-300" />
                <span
                  ref={lapTimeRef}
                  data-testid="gta-fm-lap-time"
                  className="font-mono text-[10px] font-bold text-cyan-200"
                >
                  --:--.--
                </span>
                <span className="font-mono text-[9px] text-slate-500">Best</span>
                <span
                  ref={bestLapRef}
                  data-testid="gta-fm-best-lap"
                  className="font-mono text-[9px] text-slate-300"
                >
                  {formatGtaLapTime(lapStateRef.current.bestLapTime)}
                </span>
              </div>
            </div>
          )}

          {dialogue && (
            <div
              data-testid="gta-fm-dialogue"
              className="pointer-events-auto absolute left-1/2 top-1/2 z-30 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border bg-[#060b17]/95 shadow-2xl backdrop-blur-md"
              style={{ borderColor: `${hexToCss(dialogue.accentHex)}99` }}
            >
              <div className="h-1 w-full" style={{ backgroundColor: hexToCss(dialogue.accentHex) }} />
              <div className="p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display text-base font-extrabold text-white">
                    {dialogue.title}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setDialogue(null)}
                    aria-label="Dialog schließen"
                    className="rounded-lg border border-slate-700 bg-[#122033] p-1.5 text-slate-300 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-1.5 max-h-[28dvh] overflow-y-auto text-xs leading-relaxed text-slate-200">
                  {dialogue.body}
                </p>
                <p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-sky-300/80">
                  Button „Weiter“ zum Schließen
                </p>
              </div>
            </div>
          )}
        </>
      )}

      {compactHud && showTouchControls && !mobileMenuOpen && !rotateBlocked && (
        <div
          data-testid="gta-fm-touch-controls"
          className="pointer-events-none absolute inset-0 z-20"
        >
          <div
            ref={joystickBaseRef}
            data-testid="gta-fm-joystick"
            aria-label={driving ? 'Joystick: Gas, Bremse und Lenkung' : 'Joystick: Bewegen'}
            className="pointer-events-auto absolute h-36 w-36 touch-none rounded-full border border-sky-400/35 bg-[#060b17]/50 shadow-2xl backdrop-blur-sm"
            style={{
              left: 'max(0.85rem, env(safe-area-inset-left))',
              bottom: 'max(0.85rem, env(safe-area-inset-bottom))',
            }}
            onPointerDown={handleJoystickPointerDown}
            onPointerMove={handleJoystickPointerMove}
            onPointerUp={handleJoystickPointerEnd}
            onPointerCancel={handleJoystickPointerEnd}
            onLostPointerCapture={handleJoystickPointerEnd}
          >
            <div className="pointer-events-none absolute inset-2 rounded-full border border-dashed border-sky-300/15" />
            <div className="pointer-events-none absolute inset-x-0 top-2.5 text-center font-mono text-[8px] font-bold uppercase tracking-[0.14em] text-sky-200/70">
              {driving ? 'Gas · Lenken' : 'Bewegen'}
            </div>
            <div
              ref={joystickKnobRef}
              className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 rounded-full border border-sky-300/70 bg-sky-400/30 shadow-[0_0_20px_rgba(56,189,248,0.35)]"
              style={{ transform: 'translate(-50%, -50%) translate3d(0px, 0px, 0)' }}
            />
          </div>

          <div
            className="pointer-events-auto absolute flex flex-col items-end gap-2"
            style={{
              right: 'max(0.85rem, env(safe-area-inset-right))',
              bottom: 'max(0.85rem, env(safe-area-inset-bottom))',
            }}
          >
            {driving ? (
              <button
                type="button"
                data-testid="gta-fm-touch-handbrake"
                aria-label="Handbremse halten"
                onPointerDown={handleHandbrakePointerDown}
                onPointerUp={releaseHandbrake}
                onPointerCancel={releaseHandbrake}
                onLostPointerCapture={releaseHandbrake}
                className="flex h-14 w-14 touch-none flex-col items-center justify-center gap-0.5 rounded-full border border-amber-300/60 bg-amber-500/20 text-[7px] font-black uppercase leading-none tracking-wide text-amber-100 shadow-xl active:scale-95 active:bg-amber-400/35"
              >
                <Hand className="h-4 w-4" />
                Handbremse
              </button>
            ) : (
              <button
                type="button"
                data-testid="gta-fm-touch-sprint"
                aria-label="Sprint halten"
                onPointerDown={handleSprintPointerDown}
                onPointerUp={releaseSprint}
                onPointerCancel={releaseSprint}
                onLostPointerCapture={releaseSprint}
                className="flex h-14 w-14 touch-none flex-col items-center justify-center gap-0.5 rounded-full border border-cyan-300/50 bg-cyan-500/15 text-[8px] font-black uppercase leading-none tracking-wide text-cyan-100 shadow-xl active:scale-95 active:bg-cyan-400/30"
              >
                <span className="text-base leading-none">»</span>
                Sprint
              </button>
            )}
            <button
              type="button"
              data-testid="gta-fm-touch-interact"
              disabled={!touchInteractionEnabled}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => {
                if (touchInteractionEnabled) handleInteract();
              }}
              className={`flex min-h-14 min-w-[118px] touch-none items-center justify-center gap-2 rounded-2xl border px-4 py-2 text-xs font-extrabold shadow-2xl transition active:scale-95 ${
                touchInteractionEnabled
                  ? driving || nearVehicle
                    ? 'border-fuchsia-300/70 bg-fuchsia-500/25 text-white'
                    : 'border-sky-300/60 bg-sky-500/20 text-white'
                  : 'border-slate-600/50 bg-[#08101c]/60 text-slate-500'
              }`}
            >
              {dialogue ? (
                <Check className="h-4 w-4" />
              ) : driving || nearVehicle ? (
                <Car className="h-4 w-4" />
              ) : nearbySpot ? (
                <MapPin className="h-4 w-4" />
              ) : (
                <Hand className="h-4 w-4" />
              )}
              <span>{touchInteractionLabel}</span>
            </button>
          </div>
        </div>
      )}

      {deliveryToast && (
        <div
          data-testid="gta-fm-delivery-toast"
          className={`pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-xl border border-amber-300/50 bg-[#060b17]/94 px-3.5 py-2 text-[11px] font-extrabold text-amber-100 shadow-2xl backdrop-blur-md ${
            compactHud ? 'top-1/3' : 'top-24'
          }`}
        >
          {deliveryToast}
        </div>
      )}

      {(raceUi.phase === 'countdown' || raceUi.phase === 'racing') && (
        <div
          data-testid="gta-fm-race-hud"
          className={`pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 rounded-2xl border border-amber-300/50 bg-[#060b17]/92 px-3.5 py-2 shadow-2xl backdrop-blur-md ${
            compactHud ? 'top-14' : 'top-3'
          }`}
        >
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 font-mono text-[10px] font-bold text-slate-200">
            <Flag className="h-3.5 w-3.5 text-amber-300" />
            <span className="uppercase tracking-wider text-amber-200">Speedway-Rennen</span>
            <span className="text-slate-500">·</span>
            <span>
              Runde {raceUi.lap}/{GTA_RACE_LAPS}
            </span>
            <span className="text-slate-500">·</span>
            <span>
              Checkpoint {Math.min(raceUi.checkpointIndex + 1, GTA_RACE_TOTAL_CHECKPOINTS)}/
              {GTA_RACE_TOTAL_CHECKPOINTS}
            </span>
            <span className="text-slate-500">·</span>
            <Timer className="h-3.5 w-3.5 text-cyan-300" />
            <span ref={raceTimeRef} data-testid="gta-fm-race-time" className="text-sm font-black text-white">
              --:--.--
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-400">Best</span>
            <span className="text-cyan-200">{formatGtaLapTime(raceUi.bestLapTime)}</span>
          </div>
        </div>
      )}

      {raceUi.phase === 'countdown' && (
        <div
          data-testid="gta-fm-race-countdown"
          className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center"
        >
          <p className="font-mono text-xs font-black uppercase tracking-[0.3em] text-amber-200">
            Bereit machen
          </p>
          <p className="font-display text-8xl font-black text-white drop-shadow-[0_0_30px_rgba(250,204,21,0.65)]">
            {Math.max(1, Math.ceil(raceUi.countdown))}
          </p>
          <p className="mt-1 text-xs font-bold text-slate-200">
            Speedway · {GTA_RACE_LAPS} Runden · {GTA_RACE_TOTAL_CHECKPOINTS} Checkpoints
          </p>
        </div>
      )}

      {goFlash && raceUi.phase === 'racing' && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <p className="font-display text-7xl font-black text-emerald-300 drop-shadow-[0_0_30px_rgba(52,211,153,0.7)]">
            GO!
          </p>
        </div>
      )}

      {resultOpen && raceUi.phase === 'finished' && (
        <div
          data-testid="gta-fm-race-result"
          className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-[#030610]/70 p-3 backdrop-blur-sm"
        >
          <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-amber-300/40 bg-[#081221]/96 p-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] font-black uppercase tracking-[0.18em] text-amber-300">
                  Neon Bay Speedway
                </p>
                <h2 className="font-display text-xl font-extrabold text-white">Rennen beendet!</h2>
              </div>
              <button
                type="button"
                onClick={() => setResultOpen(false)}
                data-testid="gta-fm-race-result-close"
                aria-label="Ergebnis schließen"
                className="rounded-lg border border-slate-700 bg-[#122033] p-1.5 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-sky-400/20 bg-[#0b1524] p-2.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Gesamtzeit</p>
                <p
                  data-testid="gta-fm-race-result-total"
                  className="font-mono text-2xl font-black text-white"
                >
                  {formatGtaLapTime(raceUi.totalTime)}
                </p>
              </div>
              <div className="rounded-xl border border-sky-400/20 bg-[#0b1524] p-2.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Beste Runde</p>
                <p className="font-mono text-2xl font-black text-cyan-200">
                  {formatGtaLapTime(raceUi.bestLapTime)}
                </p>
              </div>
            </div>
            <p className="mt-2 text-[11px] font-semibold text-slate-300">
              {selectedVehicle.name} · {GTA_RACE_LAPS} Runden · {GTA_RACE_TOTAL_CHECKPOINTS} Checkpoints
            </p>
            <p
              data-testid="gta-fm-race-submit-status"
              className="mt-2 rounded-lg border border-sky-400/20 bg-[#0b1524] px-2.5 py-2 text-[11px] font-bold text-slate-200"
            >
              {raceSubmit.status === 'sending' && 'Speichere Zeit in der Bestenliste …'}
              {raceSubmit.status === 'saved' &&
                (raceSubmit.rank
                  ? `Platz #${raceSubmit.rank} in der Bestenliste!`
                  : 'Zeit in der Bestenliste gespeichert.')}
              {raceSubmit.status === 'saved' && raceSubmit.message && (
                <span className="mt-1 block text-[10px] font-semibold text-amber-200">
                  {raceSubmit.message}
                </span>
              )}
              {raceSubmit.status === 'local' &&
                (raceSubmit.message ?? 'Lokal gespeichert – Server-Bestenliste nicht erreichbar.')}
              {raceSubmit.status === 'idle' && 'Ergebnis wird gespeichert …'}
            </p>
            {leaderboard.length > 0 && (
              <div className="mt-3">
                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                  <Trophy className="h-3.5 w-3.5" /> Bestenliste
                </p>
                <ol className="mt-1.5 space-y-1">
                  {leaderboard.slice(0, 5).map((entry, index) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-sky-400/10 bg-[#0a1324]/80 px-2.5 py-1 text-[11px] font-semibold text-slate-200"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="w-4 shrink-0 font-mono text-[10px] font-black text-amber-300">
                          {index + 1}.
                        </span>
                        <span className="truncate">{entry.username}</span>
                        <span className="shrink-0 text-[9px] text-slate-500">
                          {getGtaVehicleSpec(entry.vehicleId).name}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-black text-cyan-200">
                        {formatGtaLapTime(entry.totalMs / 1000)}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleStartRace}
                data-testid="gta-fm-race-again-btn"
                className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-amber-300/50 bg-amber-400/20 px-3 py-2 text-xs font-extrabold text-amber-100 hover:bg-amber-400/30"
              >
                <Flag className="h-4 w-4" /> Nochmal fahren
              </button>
              <button
                type="button"
                onClick={() => {
                  setResultOpen(false);
                  setLeaderboardOpen(true);
                  void refreshLeaderboard();
                }}
                className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-[#122033] px-3 py-2 text-xs font-extrabold text-slate-100 hover:bg-[#1a2c46]"
              >
                <Trophy className="h-4 w-4 text-amber-300" /> Bestenliste
              </button>
            </div>
          </div>
        </div>
      )}

      {deliveryResultOpen && (deliveryUi.phase === 'finished' || deliveryUi.phase === 'failed') && (
        <div
          data-testid="gta-fm-delivery-result"
          className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-[#030610]/70 p-3 backdrop-blur-sm"
        >
          <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-amber-300/45 bg-[#081221]/96 p-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] font-black uppercase tracking-[0.18em] text-amber-300">
                  Kontakt-HQ · Kurierfahrt
                </p>
                <h2 className="font-display text-xl font-extrabold text-white">
                  {deliveryUi.phase === 'finished' ? 'Lieferung abgeschlossen!' : 'Zeit abgelaufen'}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleCloseDeliveryResult}
                data-testid="gta-fm-delivery-result-close"
                aria-label="Ergebnis schließen"
                className="rounded-lg border border-slate-700 bg-[#122033] p-1.5 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {deliveryUi.phase === 'finished' ? (
              <>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-sky-400/20 bg-[#0b1524] p-2.5">
                    <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      Lieferzeit
                    </p>
                    <p
                      data-testid="gta-fm-delivery-result-total"
                      className="font-mono text-2xl font-black text-white"
                    >
                      {formatGtaLapTime(deliveryUi.totalTime)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-sky-400/20 bg-[#0b1524] p-2.5">
                    <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      Bestzeit
                    </p>
                    <p className="font-mono text-2xl font-black text-cyan-200">
                      {formatGtaDeliveryTime(deliveryUi.bestMs)}
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-[11px] font-semibold text-slate-300">
                  {GTA_DELIVERY_STOPS.length} Stopps · {GTA_DELIVERY_TIME_LIMIT_SEC} s Zeitlimit ·{' '}
                  {deliveryUi.isBest ? 'Neue Bestzeit!' : 'Bestzeit bleibt stehen.'}
                </p>
              </>
            ) : (
              <>
                <p className="mt-3 text-sm font-semibold text-slate-200">
                  Die {GTA_DELIVERY_TIME_LIMIT_SEC} Sekunden sind um. {deliveryUi.stopIndex} von{' '}
                  {GTA_DELIVERY_STOPS.length} Stopps waren geliefert.
                </p>
                <p className="mt-2 text-[11px] font-semibold text-slate-400">
                  Tipp: Nimm ein Auto – BMR 336i, Volt E oder MX 450 stehen am Autohändler.
                </p>
              </>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleStartDelivery}
                data-testid="gta-fm-delivery-again-btn"
                className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-amber-300/50 bg-amber-400/20 px-3 py-2 text-xs font-extrabold text-amber-100 hover:bg-amber-400/30"
              >
                <Package className="h-4 w-4" /> Nochmal liefern
              </button>
              <button
                type="button"
                onClick={handleCloseDeliveryResult}
                className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-[#122033] px-3 py-2 text-xs font-extrabold text-slate-100 hover:bg-[#1a2c46]"
              >
                Schließen
              </button>
            </div>
          </div>
        </div>
      )}

      {leaderboardOpen && (
        <div
          data-testid="gta-fm-leaderboard-modal"
          className="pointer-events-auto absolute inset-0 z-50 flex items-center justify-center bg-[#030610]/78 p-3 backdrop-blur-md"
        >
          <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-amber-300/35 bg-[#081221]/97 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-sky-400/15 px-4 py-3">
              <div>
                <p className="font-mono text-[10px] font-black uppercase tracking-[0.18em] text-amber-300">
                  Neon Bay Speedway
                </p>
                <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-white">
                  <Trophy className="h-5 w-5 text-amber-300" /> Bestenliste
                </h2>
                <p className="mt-0.5 text-[10px] font-semibold text-slate-400">
                  {GTA_RACE_LAPS} Runden · {GTA_RACE_TOTAL_CHECKPOINTS} Checkpoints ·{' '}
                  {leaderboardPersistent ? 'Server (Neon)' : 'Lokal auf diesem Gerät'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void refreshLeaderboard()}
                  disabled={leaderboardLoading}
                  data-testid="gta-fm-leaderboard-refresh"
                  aria-label="Bestenliste aktualisieren"
                  className="rounded-lg border border-sky-400/25 bg-[#0b1524] p-1.5 text-slate-300 hover:text-white disabled:opacity-50"
                >
                  <RotateCw className={`h-4 w-4 ${leaderboardLoading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setLeaderboardOpen(false)}
                  data-testid="gta-fm-leaderboard-close"
                  aria-label="Bestenliste schließen"
                  className="rounded-lg border border-slate-700 bg-[#122033] p-1.5 text-slate-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="overflow-y-auto px-4 py-3">
              {leaderboardError && (
                <p className="mb-2 rounded-lg border border-amber-400/30 bg-amber-950/40 px-2.5 py-1.5 text-[10px] font-semibold text-amber-200">
                  Server nicht erreichbar – lokale Bestenliste aktiv.
                </p>
              )}
              {leaderboard.length === 0 ? (
                <p className="rounded-xl border border-sky-400/15 bg-[#0a1324]/80 px-3 py-4 text-center text-xs font-semibold text-slate-300">
                  Noch keine Zeiten. Starte ein Rennen auf dem Speedway und setze die erste Bestzeit!
                </p>
              ) : (
                <ol data-testid="gta-fm-leaderboard-list" className="space-y-1">
                  {leaderboard.slice(0, GTA_LEADERBOARD_MAX_ENTRIES).map((entry, index) => (
                    <li
                      key={entry.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                        index === 0
                          ? 'border-amber-300/50 bg-amber-400/10 text-white'
                          : 'border-sky-400/10 bg-[#0a1324]/80 text-slate-200'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className={`w-5 shrink-0 font-mono text-[11px] font-black ${
                            index === 0
                              ? 'text-amber-300'
                              : index < 3
                                ? 'text-cyan-300'
                                : 'text-slate-400'
                          }`}
                        >
                          {index + 1}.
                        </span>
                        <span className="truncate">{entry.username}</span>
                        <span className="shrink-0 rounded border border-sky-400/20 px-1 py-0.5 text-[8px] font-bold uppercase tracking-wide text-slate-400">
                          {getGtaVehicleSpec(entry.vehicleId).name}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end leading-tight">
                        <span className="font-mono text-[12px] font-black text-cyan-200">
                          {formatGtaLapTime(entry.totalMs / 1000)}
                        </span>
                        <span className="font-mono text-[8px] text-slate-500">
                          Best {formatGtaLapTime(entry.bestLapMs !== null ? entry.bestLapMs / 1000 : null)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </div>
      )}

      {rotateBlocked && (
        <div
          data-testid="gta-fm-rotate-overlay"
          className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[#030610]/92 px-6 text-center backdrop-blur-md"
        >
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-sky-400/40 bg-sky-400/10 text-sky-200">
            <Smartphone className="h-8 w-8 rotate-90 animate-pulse" />
            <RotateCw className="absolute -right-2 -top-2 h-5 w-5 text-amber-300" />
          </div>
          <h2 className="font-display text-xl font-extrabold text-white">Handy quer halten</h2>
          <p className="max-w-xs text-sm leading-relaxed text-slate-300">
            Dreh dein Handy ins Querformat, um GTA FM mit Joystick und Touch-Buttons zu spielen.
          </p>
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-sky-300/80">
            Gerät erkannt: {device.isTablet ? 'Tablet' : 'Handy'}
          </p>
        </div>
      )}

      {compactHud && mobileMenuOpen && (
        <div
          data-testid="gta-fm-mobile-menu"
          className="absolute inset-0 z-40 flex items-center justify-center bg-[#030610]/82 p-2.5 backdrop-blur-md sm:p-4"
        >
          <div
            className="gta-mobile-menu-scroll flex max-h-full w-full max-w-lg touch-pan-y flex-col overflow-y-auto rounded-2xl border border-sky-400/30 bg-[#081221]/95 p-2.5 shadow-2xl"
            style={{
              paddingTop: 'max(0.6rem, env(safe-area-inset-top))',
              paddingBottom: 'max(0.6rem, env(safe-area-inset-bottom))',
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[9px] font-black uppercase tracking-[0.18em] text-amber-300">
                  GTA FM · {GTA_FM_VERSION} · Admin-Beta
                </p>
                <h2 className="font-display text-lg font-extrabold leading-tight text-white">
                  Neon Bay · Menü
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                data-testid="gta-fm-mobile-menu-close"
                aria-label="Menü schließen"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-400/25 bg-[#0b1524] text-slate-200 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2 grid gap-2.5 landscape:grid-cols-2">
              <div className="rounded-xl border border-sky-400/15 bg-[#0a1324]/85 p-2">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-sky-200">
                  <span className="flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5" /> Orte erkundet
                  </span>
                  <span className="font-mono text-white">
                    {progress.visitedSpotIds.length}/{GTA_SPOTS.length}
                  </span>
                </div>
                <ul className="mt-1.5 space-y-0.5">
                  {GTA_SPOTS.map((spot) => {
                    const visited = progress.visitedSpotIds.includes(spot.id);
                    const near = nearbySpot?.id === spot.id;
                    return (
                      <li
                        key={spot.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${
                          near
                            ? 'border-sky-300/60 bg-[#142747] text-white'
                            : 'border-sky-400/10 bg-[#0a1324]/70 text-slate-300'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full shadow-[0_0_8px_currentColor]"
                            style={{
                              backgroundColor: hexToCss(spot.accentHex),
                              color: hexToCss(spot.accentHex),
                            }}
                          />
                          <span className="truncate">{spot.name}</span>
                        </span>
                        {visited ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : (
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                        )}
                      </li>
                    );
                  })}
                </ul>
                {progress.activeMissionId === GTA_DELIVERY_MISSION_ID && (
                  <p className="mt-2 rounded-lg border border-amber-400/40 bg-amber-950/40 px-2 py-1.5 text-[10px] font-bold leading-snug text-amber-200">
                    {deliveryUi.phase === 'active'
                      ? `Kurierfahrt läuft · Stopp ${Math.min(deliveryUi.stopIndex + 1, GTA_DELIVERY_STOPS.length)}/${GTA_DELIVERY_STOPS.length} · ${getGtaDeliveryStop(deliveryUi)?.name ?? '–'}`
                      : 'Kurierfahrt unterbrochen – am Kontakt-HQ neu starten.'}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-sky-400/15 bg-[#0a1324]/85 p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-200">
                    <Car className="h-3.5 w-3.5" /> Fahrzeug
                  </span>
                  <span className="font-mono text-[9px] text-slate-400">Wählbar</span>
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1">
                  {GTA_VEHICLES.map((vehicleOption) => (
                    <button
                      key={vehicleOption.id}
                      type="button"
                      data-testid={`gta-fm-vehicle-${vehicleOption.id}`}
                      onClick={() => handleSelectVehicle(vehicleOption.id)}
                      aria-pressed={selectedVehicle.id === vehicleOption.id}
                      className={`${vehicleButtonClass(selectedVehicle.id === vehicleOption.id)} min-h-9 text-xs`}
                    >
                      <span className="block">{vehicleOption.name}</span>
                      <span className="block truncate text-[8px] font-bold normal-case opacity-80">
                        {vehicleOption.modelLabel}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[10px] leading-snug text-slate-400">
                  {selectedVehicle.tagline}
                </p>
                <button
                  type="button"
                  onClick={cycleCameraMode}
                  data-testid="gta-fm-camera-btn"
                  className="mt-2 flex min-h-8 w-full items-center justify-between gap-2 rounded-lg border border-sky-400/20 bg-[#0b1524] px-2.5 py-1.5 text-[10px] font-extrabold text-slate-200 hover:text-white"
                >
                  <span className="flex items-center gap-1.5">
                    <Camera className="h-3.5 w-3.5 text-cyan-300" /> Kamera: {cameraModeLabel}
                  </span>
                  <span className="rounded border border-sky-400/30 px-1.5 py-0.5 font-mono text-[9px] text-sky-300">
                    C
                  </span>
                </button>

                <div className="mt-2 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={handleStartRace}
                    disabled={!driving}
                    data-testid="gta-fm-race-start-btn"
                    className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[10px] font-extrabold ${
                      driving
                        ? 'border-amber-300/50 bg-amber-400/15 text-amber-100'
                        : 'border-slate-700/60 bg-[#0b1524] text-slate-500'
                    }`}
                  >
                    <Flag className="h-3.5 w-3.5" />
                    {raceUi.phase === 'countdown' || raceUi.phase === 'racing' ? 'Neu starten' : 'Rennen'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setLeaderboardOpen(true);
                      void refreshLeaderboard();
                    }}
                    data-testid="gta-fm-leaderboard-btn"
                    className="flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-sky-400/25 bg-[#0b1524] px-2 py-1.5 text-[10px] font-extrabold text-sky-100"
                  >
                    <Trophy className="h-3.5 w-3.5 text-amber-300" /> Bestenliste
                  </button>
                </div>
                <p className="mt-1.5 text-[9px] leading-snug text-slate-400">
                  {driving
                    ? `Speedway-Rennen · ${GTA_RACE_LAPS} Runden · startet an der Startlinie`
                    : 'Rennen: erst einsteigen, dann Rennen starten.'}
                </p>

                <div className="mt-2 h-px bg-sky-400/15" />

                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-200">
                    <Gauge className="h-3.5 w-3.5" /> Grafik
                  </span>
                  <span className="font-mono text-[9px] text-slate-400">Qualität</span>
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1">
                  {(
                    [
                      ['low', 'Low'],
                      ['normal', 'Normal'],
                      ['high', 'High'],
                    ] as const
                  ).map(([tier, label]) => (
                    <button
                      key={tier}
                      type="button"
                      data-testid={`gta-fm-quality-${tier}`}
                      onClick={() => handleQualityChange(tier)}
                      className={`${qualityButtonClass(qualityTier === tier)} min-h-9 text-xs`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="mt-2 h-px bg-sky-400/15" />

                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-200">
                    Sound
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    data-testid="gta-fm-mute-btn"
                    aria-pressed={muted}
                    aria-label={muted ? 'Sound einschalten' : 'Sound stummschalten'}
                    className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-extrabold ${
                      muted
                        ? 'border-rose-400/50 bg-rose-950/60 text-rose-200'
                        : 'border-emerald-400/40 bg-emerald-950/40 text-emerald-200'
                    }`}
                  >
                    {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    {muted ? 'Stumm' : 'An'}
                  </button>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <Volume2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    aria-label="GTA FM Lautstärke"
                    data-testid="gta-fm-volume-slider"
                    className="h-6 w-full accent-sky-400"
                  />
                  <span className="w-8 shrink-0 text-right font-mono text-[10px] text-slate-300">
                    {Math.round(volume * 100)}%
                  </span>
                </div>

                <div className="mt-2 flex items-center gap-2 rounded-xl border border-sky-400/15 bg-[#0b1524] px-2.5 py-1.5">
                  <Radio className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-bold text-white">{activeStation.name}</p>
                    <p className="truncate text-[10px] text-slate-400">
                      {activeStation.frequency} MHz · {activeStation.tagline}
                    </p>
                  </div>
                </div>

                {typeof document !== 'undefined' &&
                  typeof document.documentElement.requestFullscreen === 'function' && (
                    <button
                      type="button"
                      onClick={handleToggleFullscreen}
                      data-testid="gta-fm-fullscreen-btn"
                      className="mt-2 inline-flex min-h-8 w-full items-center justify-center gap-2 rounded-xl border border-sky-400/30 bg-[#122033] px-3 py-1.5 text-xs font-extrabold text-slate-100 hover:bg-[#1a2c46]"
                    >
                      <Maximize2 className="h-4 w-4" />
                      Vollbild
                    </button>
                  )}
              </div>
            </div>

            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] leading-snug text-slate-400">
              <span className="font-mono font-bold text-white">Joystick</span> Bewegen/Lenken ·
              <span className="font-mono font-bold text-white">Wischen</span> Kamera ·{' '}
              <span className="font-mono font-bold text-white">Buttons</span> Sprint, Handbremse,
              Aktion
            </p>
            <p className="mt-1 text-[10px] font-semibold text-sky-300/80">
              {device.isMobile
                ? `Gerät erkannt: ${device.isTablet ? 'Tablet' : 'Handy'}${
                    device.isIOS ? ' (iOS)' : device.isAndroid ? ' (Android)' : ''
                  } · Touch-Steuerung aktiv`
                : 'Gerät erkannt: Desktop · Touch-Steuerung nach erster Berührung aktiv'}
            </p>
            {!audioUnlocked && (
              <p className="mt-1 text-[10px] leading-snug text-amber-200/90">
                Tippe für Stadt-Sound und Radio.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
