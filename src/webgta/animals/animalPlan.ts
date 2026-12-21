import type { GraphicsPresetName } from '../gfx/GraphicsPresets';

/**
 * Tiere in der Stadt (ab v10.7): reine Daten und Logik, ohne Three/DOM.
 * - Tauben (Stadt, Strand, Hafen) und Möwen (Strand, Hafen): picken am Boden,
 *   fliegen auf bei Spielernähe, schnellen Autos, Schüssen/Panik.
 * - Taubenschwärme auf Plätzen: bewegen sich gemeinsam und fliegen gemeinsam auf.
 * - Hunde mit Besitzer an der Leine auf Gehwegen.
 * - Katzen in Gassen, Ratten in dunklen Ecken und am Hafen.
 * - Tiere sind nicht tötbar, nur betäubbar (kein Blut, keine Entfernung).
 */

export type GroundBirdKind = 'pigeon' | 'gull';
export type SmallAnimalKind = 'cat' | 'rat';
export type AnimalSpecies = GroundBirdKind | 'dog' | SmallAnimalKind;
export type AnimalZone = 'city' | 'plaza' | 'beach' | 'harbor' | 'alley' | 'sidewalk';

export interface AnimalPreset {
  /** Sichtweite in Metern (Tiere nur in Spielernähe). */
  viewDistance: number;
  maxPigeons: number;
  maxGulls: number;
  maxDogs: number;
  maxCats: number;
  maxRats: number;
  /** Zusatzteile (Beine, Flügelschlag, Leine) nur ab Mittel. */
  detail: boolean;
}

export const ANIMAL_PRESETS: Readonly<Record<GraphicsPresetName, AnimalPreset>> = {
  low: { viewDistance: 70, maxPigeons: 16, maxGulls: 7, maxDogs: 3, maxCats: 3, maxRats: 5, detail: false },
  medium: { viewDistance: 110, maxPigeons: 30, maxGulls: 13, maxDogs: 4, maxCats: 6, maxRats: 9, detail: true },
  high: { viewDistance: 160, maxPigeons: 48, maxGulls: 19, maxDogs: 5, maxCats: 9, maxRats: 14, detail: true },
  ultra: { viewDistance: 200, maxPigeons: 63, maxGulls: 24, maxDogs: 6, maxCats: 12, maxRats: 18, detail: true },
};

export function animalPresetFor(name: string): AnimalPreset {
  return ANIMAL_PRESETS[name as GraphicsPresetName] ?? ANIMAL_PRESETS.medium;
}

export function animalLimit(preset: AnimalPreset, species: AnimalSpecies): number {
  switch (species) {
    case 'pigeon':
      return preset.maxPigeons;
    case 'gull':
      return preset.maxGulls;
    case 'dog':
      return preset.maxDogs;
    case 'cat':
      return preset.maxCats;
    default:
      return preset.maxRats;
  }
}

/* ------------------------------------------------------------------ Bedrohungen (Panik, Autos, Schüsse) */

export interface ThreatCar {
  x: number;
  z: number;
  speed: number;
}

export interface PanicWave {
  x: number;
  z: number;
  radius: number;
  strength: number;
}

export interface AnimalThreats {
  playerX: number;
  playerZ: number;
  playerOnFoot: boolean;
  /** Nur schnelle Autos (>= FAST_CAR_SPEED). */
  cars: readonly ThreatCar[];
  panic: readonly PanicWave[];
}

export const EMPTY_THREATS: AnimalThreats = { playerX: 0, playerZ: 0, playerOnFoot: false, cars: [], panic: [] };

export const FAST_CAR_SPEED = 6;
export const FAST_CAR_RADIUS = 9;

/** Filtert aus allen Fahrzeugen nur die schnellen (für die Tier-Angst). */
export function buildThreatCars(
  cars: readonly { x: number; z: number; speed: number; active?: boolean; state?: string }[],
  playerCar: { x: number; z: number; speed: number } | null = null,
): ThreatCar[] {
  const out: ThreatCar[] = [];
  for (const car of cars) {
    if (car.active === false) continue;
    if (car.state === 'wreck') continue;
    const speed = Math.abs(car.speed);
    if (speed >= FAST_CAR_SPEED) out.push({ x: car.x, z: car.z, speed });
  }
  if (playerCar) {
    const speed = Math.abs(playerCar.speed);
    if (speed >= FAST_CAR_SPEED) out.push({ x: playerCar.x, z: playerCar.z, speed });
  }
  return out;
}

function clampDt(dt: number): number {
  return Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
}

/** Nächste Bedrohung, von der ein Tier wegläuft (null = keine in Reichweite). */
function fleeAway(
  x: number,
  z: number,
  fleeRadius: number,
  carRadius: number,
  threats: AnimalThreats,
): { ux: number; uz: number } | null {
  let best = Infinity;
  let ux = 0;
  let uz = 0;
  if (threats.playerOnFoot) {
    const dx = x - threats.playerX;
    const dz = z - threats.playerZ;
    const d = Math.hypot(dx, dz);
    if (d < fleeRadius && d > 0.001 && d < best) {
      best = d;
      ux = dx / d;
      uz = dz / d;
    }
  }
  for (const car of threats.cars) {
    if (Math.abs(car.speed) < FAST_CAR_SPEED) continue;
    const dx = x - car.x;
    const dz = z - car.z;
    const d = Math.hypot(dx, dz);
    if (d < carRadius && d > 0.001 && d < best) {
      best = d;
      ux = dx / d;
      uz = dz / d;
    }
  }
  for (const panic of threats.panic) {
    const dx = x - panic.x;
    const dz = z - panic.z;
    const d = Math.hypot(dx, dz);
    if (d < panic.radius && d > 0.001 && d < best) {
      best = d;
      ux = dx / d;
      uz = dz / d;
    }
  }
  return best < Infinity ? { ux, uz } : null;
}

/* ------------------------------------------------------------------ Vögel am Boden */

export const PIGEON_FLEE_RADIUS = 4.2;
export const GULL_FLEE_RADIUS = 5.5;
export const BIRD_FLY_SPEED = 7.5;
export const BIRD_FLY_RISE = 5;
export const BIRD_FLY_HEIGHT = 9;
export const BIRD_RETURN_SPEED = 7;
export const BIRD_SCARE_SECONDS = 4.2;
export const FLOCK_SCARE_SECONDS = 4.6;
export const FLOCK_FLEE_DISTANCE = 26;

export interface BirdDef {
  id: string;
  kind: GroundBirdKind;
  zone: AnimalZone;
  x: number;
  z: number;
  radius: number;
  color: number;
  phase: number;
  /** Mitglied eines Taubenschwarms (Position relativ zum Schwarmzentrum). */
  flockId?: string;
  ox?: number;
  oz?: number;
}

export interface GroundBirdState {
  x: number;
  z: number;
  /** Flughöhe über dem Boden (0 = am Boden). */
  y: number;
  homeX: number;
  homeZ: number;
  heading: number;
  mode: 'ground' | 'fly' | 'return';
  timer: number;
  phase: number;
  ux: number;
  uz: number;
  altitude: number;
  sedatedTimer: number;
  scared: boolean;
  /** true, wenn der Vogel in diesem Schritt aufgestiegen ist (Tests). */
  didFly: boolean;
}

export function createBirdState(def: BirdDef): GroundBirdState {
  return {
    x: def.x,
    z: def.z,
    y: 0,
    homeX: def.x,
    homeZ: def.z,
    heading: def.phase,
    mode: 'ground',
    timer: 0,
    phase: def.phase,
    ux: 0,
    uz: -1,
    altitude: 0,
    sedatedTimer: 0,
    scared: false,
    didFly: false,
  };
}

/** Taube/Möwe am Boden: picken, auffliegen bei Bedrohung, landen und zurückkehren. */
export function stepGroundBird(state: GroundBirdState, def: BirdDef, dt: number, threats: AnimalThreats): GroundBirdState {
  const step = clampDt(dt);
  const next: GroundBirdState = { ...state, didFly: false };
  if (next.sedatedTimer > 0) {
    next.sedatedTimer = Math.max(0, next.sedatedTimer - step);
    next.mode = 'ground';
    next.altitude = 0;
    next.y = 0;
    next.scared = false;
    return next;
  }
  const fleeRadius = def.kind === 'gull' ? GULL_FLEE_RADIUS : PIGEON_FLEE_RADIUS;
  if (next.mode === 'ground') {
    next.phase = state.phase + step;
    const nx = def.x + Math.sin(next.phase * 0.7) * def.radius;
    const nz = def.z + Math.cos(next.phase * 0.7) * def.radius;
    const mdx = nx - state.x;
    const mdz = nz - state.z;
    if (Math.hypot(mdx, mdz) > 0.0005) next.heading = Math.atan2(mdx, mdz);
    next.x = nx;
    next.z = nz;
    next.y = 0;
    next.altitude = 0;
    next.scared = false;
    const flee = fleeAway(nx, nz, fleeRadius, FAST_CAR_RADIUS, threats);
    if (flee) {
      next.mode = 'fly';
      next.scared = true;
      next.didFly = true;
      next.timer = BIRD_SCARE_SECONDS;
      next.ux = flee.ux;
      next.uz = flee.uz;
      next.altitude = 0.25;
      next.heading = Math.atan2(flee.ux, flee.uz);
    }
    return next;
  }
  if (next.mode === 'fly') {
    next.timer = Math.max(0, state.timer - step);
    next.altitude = Math.min(BIRD_FLY_HEIGHT, state.altitude + BIRD_FLY_RISE * step);
    next.y = next.altitude;
    next.scared = true;
    next.phase = state.phase + step;
    const nx = state.x + state.ux * BIRD_FLY_SPEED * step;
    const nz = state.z + state.uz * BIRD_FLY_SPEED * step;
    if (Math.hypot(nx - def.x, nz - def.z) <= FLOCK_FLEE_DISTANCE) {
      next.x = nx;
      next.z = nz;
    }
    next.heading = Math.atan2(state.ux, state.uz);
    if (next.timer <= 0) next.mode = 'return';
    return next;
  }
  // Rückflug zum Platz.
  next.phase = state.phase + step;
  const dx = def.x - state.x;
  const dz = def.z - state.z;
  const d = Math.hypot(dx, dz);
  const t = Math.min(1, (BIRD_RETURN_SPEED * step) / Math.max(0.001, d));
  next.x = state.x + dx * t;
  next.z = state.z + dz * t;
  next.altitude = Math.max(0, state.altitude - 4.5 * step);
  next.y = next.altitude;
  next.scared = false;
  if (d > 0.001) next.heading = Math.atan2(dx, dz);
  if (d < 0.6) {
    next.x = def.x;
    next.z = def.z;
    next.altitude = 0;
    next.y = 0;
    next.mode = 'ground';
  }
  return next;
}

/* ------------------------------------------------------------------ Taubenschwärme (gemeinsam) */

export interface FlockDef {
  id: string;
  label: string;
  zone: AnimalZone;
  x: number;
  z: number;
  radius: number;
  memberCount: number;
  spread: number;
  color: number;
}

export const PIGEON_FLOCKS: readonly FlockDef[] = [
  { id: 'schwarm-markt', label: 'Taubenschwarm Marktplatz Altstadt', zone: 'plaza', x: -52, z: -668, radius: 5.5, memberCount: 10, spread: 2.4, color: 0x7d8794 },
  { id: 'schwarm-aurora', label: 'Taubenschwarm Aurora Park', zone: 'plaza', x: 280, z: -272, radius: 6, memberCount: 9, spread: 2.6, color: 0x8a94a0 },
  { id: 'schwarm-linden', label: 'Taubenschwarm Lindenpark', zone: 'plaza', x: -676, z: -44, radius: 5.5, memberCount: 8, spread: 2.4, color: 0x6e7884 },
  { id: 'schwarm-lagune', label: 'Taubenschwarm Lagunenpromenade', zone: 'plaza', x: 168, z: 452, radius: 6, memberCount: 9, spread: 2.6, color: 0x8892a0 },
  { id: 'schwarm-hafen', label: 'Taubenschwarm Eisenkai', zone: 'harbor', x: -236, z: 612, radius: 5.5, memberCount: 8, spread: 2.4, color: 0x76808c },
];

export interface FlockState {
  cx: number;
  cz: number;
  phase: number;
  fleeing: boolean;
  fleeTimer: number;
  ux: number;
  uz: number;
  /** true, wenn der Schwarm in diesem Schritt aufgeschreckt ist (Tests). */
  didFlee: boolean;
}

export function createFlockState(def: FlockDef): FlockState {
  return { cx: def.x, cz: def.z, phase: 0, fleeing: false, fleeTimer: 0, ux: 0, uz: -1, didFlee: false };
}

/** Schwarmzentrum: wandert langsam über den Platz und flieht gemeinsam vor Bedrohungen. */
export function stepFlock(state: FlockState, def: FlockDef, dt: number, threats: AnimalThreats): FlockState {
  const step = clampDt(dt);
  const next: FlockState = { ...state, didFlee: false };
  next.phase = state.phase + step;
  if (next.fleeing) {
    next.fleeTimer = Math.max(0, state.fleeTimer - step);
    const nx = state.cx + next.ux * BIRD_FLY_SPEED * step;
    const nz = state.cz + next.uz * BIRD_FLY_SPEED * step;
    if (Math.hypot(nx - def.x, nz - def.z) <= FLOCK_FLEE_DISTANCE) {
      next.cx = nx;
      next.cz = nz;
    }
    if (next.fleeTimer <= 0) next.fleeing = false;
    return next;
  }
  const flee = fleeAway(state.cx, state.cz, PIGEON_FLEE_RADIUS + 1, FAST_CAR_RADIUS + 1, threats);
  if (flee) {
    next.fleeing = true;
    next.fleeTimer = FLOCK_SCARE_SECONDS;
    next.ux = flee.ux;
    next.uz = flee.uz;
    next.didFlee = true;
    const nx = state.cx + flee.ux * BIRD_FLY_SPEED * step;
    const nz = state.cz + flee.uz * BIRD_FLY_SPEED * step;
    if (Math.hypot(nx - def.x, nz - def.z) <= FLOCK_FLEE_DISTANCE) {
      next.cx = nx;
      next.cz = nz;
    }
    return next;
  }
  const tx = def.x + Math.sin(next.phase * 0.22) * def.radius;
  const tz = def.z + Math.cos(next.phase * 0.17) * def.radius;
  const dx = tx - state.cx;
  const dz = tz - state.cz;
  const d = Math.hypot(dx, dz);
  if (d > 0.05) {
    const move = Math.min(d, Math.max(0.5, d) * step * 0.8);
    next.cx = state.cx + (dx / d) * move;
    next.cz = state.cz + (dz / d) * move;
  }
  return next;
}

/** Versatz eines Schwarmmitglieds in Schwarmkoordinaten (deterministisch). */
export function flockMemberOffset(index: number, spread: number): { ox: number; oz: number } {
  const angle = index * 2.399;
  const r = spread * (0.35 + 0.65 * (((index * 37) % 10) / 9));
  return { ox: Math.cos(angle) * r, oz: Math.sin(angle) * r };
}

export function flockMemberAnchor(flockState: FlockState, def: BirdDef): { x: number; z: number } {
  return { x: flockState.cx + (def.ox ?? 0), z: flockState.cz + (def.oz ?? 0) };
}

/** Schwarmmitglied: bleibt beim Schwarm, steigt mit ihm auf und landet wieder. */
export function stepFlockMember(
  state: GroundBirdState,
  def: BirdDef,
  flockState: FlockState,
  dt: number,
): GroundBirdState {
  const step = clampDt(dt);
  const next: GroundBirdState = { ...state, didFly: false };
  if (next.sedatedTimer > 0) {
    next.sedatedTimer = Math.max(0, next.sedatedTimer - step);
    next.mode = 'ground';
    next.altitude = 0;
    next.y = 0;
    next.scared = false;
    return next;
  }
  next.phase = state.phase + step;
  const anchor = flockMemberAnchor(flockState, def);
  const nx = anchor.x + Math.sin(next.phase * 2.1) * 0.3;
  const nz = anchor.z + Math.cos(next.phase * 1.7) * 0.3;
  const mdx = nx - state.x;
  const mdz = nz - state.z;
  next.x = nx;
  next.z = nz;

  if (flockState.fleeing) {
    if (state.mode !== 'fly') {
      next.mode = 'fly';
      next.scared = true;
      next.didFly = true;
      next.timer = flockState.fleeTimer;
      next.ux = flockState.ux;
      next.uz = flockState.uz;
      next.altitude = Math.max(0.4, state.altitude);
    } else {
      next.timer = Math.max(0, state.timer - step);
    }
    next.altitude = Math.min(BIRD_FLY_HEIGHT, Math.max(next.altitude, state.altitude) + BIRD_FLY_RISE * step);
    next.y = next.altitude;
    next.scared = true;
    next.heading = Math.atan2(flockState.ux, flockState.uz);
    return next;
  }

  if (state.mode !== 'ground' || state.altitude > 0.01) {
    // Schwarm gelandet: sanft sinken, dann am Boden weiterpicken.
    next.altitude = Math.max(0, state.altitude - 4.5 * step);
    next.y = next.altitude;
    next.scared = next.altitude > 0.01;
    next.mode = next.altitude > 0.01 ? 'return' : 'ground';
    if (Math.hypot(mdx, mdz) > 0.0005) next.heading = Math.atan2(mdx, mdz);
    return next;
  }

  next.mode = 'ground';
  next.altitude = 0;
  next.y = 0;
  next.scared = false;
  if (Math.hypot(mdx, mdz) > 0.0005) next.heading = Math.atan2(mdx, mdz);
  return next;
}

/* ------------------------------------------------------------------ Katzen und Ratten */

export interface SmallAnimalDef {
  id: string;
  kind: SmallAnimalKind;
  zone: AnimalZone;
  x: number;
  z: number;
  roamRadius: number;
  fleeRadius: number;
  fleeSpeed: number;
  fleeDistance: number;
  color: number;
  phase: number;
}

export interface SmallAnimalState {
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  heading: number;
  phase: number;
  mode: 'roam' | 'flee' | 'return';
  timer: number;
  ux: number;
  uz: number;
  sedatedTimer: number;
  scared: boolean;
  didFlee: boolean;
}

export function createSmallAnimalState(def: SmallAnimalDef): SmallAnimalState {
  return {
    x: def.x,
    z: def.z,
    homeX: def.x,
    homeZ: def.z,
    heading: def.phase,
    phase: def.phase,
    mode: 'roam',
    timer: 0,
    ux: 0,
    uz: -1,
    sedatedTimer: 0,
    scared: false,
    didFlee: false,
  };
}

/** Katze/Ratte: streift um ihren Platz, läuft bei Bedrohung weg und kommt zurück. */
export function stepSmallAnimal(
  state: SmallAnimalState,
  def: SmallAnimalDef,
  dt: number,
  threats: AnimalThreats,
): SmallAnimalState {
  const step = clampDt(dt);
  const next: SmallAnimalState = { ...state, didFlee: false };
  if (next.sedatedTimer > 0) {
    next.sedatedTimer = Math.max(0, next.sedatedTimer - step);
    next.scared = false;
    return next;
  }
  if (next.mode === 'roam') {
    next.phase = state.phase + step * (def.kind === 'cat' ? 0.55 : 1.1);
    const nx = def.x + Math.sin(next.phase * 0.6) * def.roamRadius;
    const nz = def.z + Math.cos(next.phase * 0.47) * def.roamRadius;
    const mdx = nx - state.x;
    const mdz = nz - state.z;
    if (Math.hypot(mdx, mdz) > 0.0005) next.heading = Math.atan2(mdx, mdz);
    next.x = nx;
    next.z = nz;
    next.scared = false;
    const flee = fleeAway(nx, nz, def.fleeRadius, FAST_CAR_RADIUS, threats);
    if (flee) {
      next.mode = 'flee';
      next.timer = 3.2;
      next.ux = flee.ux;
      next.uz = flee.uz;
      next.scared = true;
      next.didFlee = true;
      next.heading = Math.atan2(flee.ux, flee.uz);
    }
    return next;
  }
  if (next.mode === 'flee') {
    next.timer = Math.max(0, state.timer - step);
    const nx = state.x + state.ux * def.fleeSpeed * step;
    const nz = state.z + state.uz * def.fleeSpeed * step;
    if (Math.hypot(nx - def.x, nz - def.z) <= def.fleeDistance) {
      next.x = nx;
      next.z = nz;
    }
    next.scared = true;
    if (next.timer <= 0) next.mode = 'return';
    return next;
  }
  // Zurück zum Platz.
  const dx = def.x - state.x;
  const dz = def.z - state.z;
  const d = Math.hypot(dx, dz);
  next.scared = false;
  if (d < 0.4) {
    next.mode = 'roam';
    return next;
  }
  const move = Math.min(d, def.fleeSpeed * 0.55 * step);
  next.x = state.x + (dx / d) * move;
  next.z = state.z + (dz / d) * move;
  next.heading = Math.atan2(dx, dz);
  return next;
}

/* ------------------------------------------------------------------ Hunde mit Besitzer an der Leine */

export interface DogDef {
  id: string;
  label: string;
  zone: AnimalZone;
  points: readonly { x: number; z: number }[];
  startDist: number;
  speed: number;
  ownerColor: number;
  ownerSkin: number;
  dogColor: number;
}

export const DOG_SCARE_RADIUS = 4.5;
export const DOG_SCARE_SECONDS = 1.8;
/** Maximale Entfernung Besitzer–Hund (Leine bleibt gespannt, nie länger). */
export const DOG_LEASH_LENGTH = 1.35;

export const DOG_DEFS: readonly DogDef[] = [
  {
    id: 'hund-altstadt',
    label: 'Hundehalter Altstadt',
    zone: 'sidewalk',
    points: [
      { x: -64, z: -666 },
      { x: -30, z: -646 },
      { x: -20, z: -684 },
      { x: -58, z: -700 },
    ],
    startDist: 0,
    speed: 1.2,
    ownerColor: 0x4b8c5a,
    ownerSkin: 0xe0b48f,
    dogColor: 0x9c6b3f,
  },
  {
    id: 'hund-lagune',
    label: 'Hundehalter Lagunenpromenade',
    zone: 'sidewalk',
    points: [
      { x: 140, z: 430 },
      { x: 190, z: 438 },
      { x: 230, z: 470 },
      { x: 180, z: 492 },
    ],
    startDist: 12,
    speed: 1.15,
    ownerColor: 0xd07a3a,
    ownerSkin: 0xd9a07a,
    dogColor: 0x3a3632,
  },
  {
    id: 'hund-linden',
    label: 'Hundehalter Lindenpark',
    zone: 'sidewalk',
    points: [
      { x: -690, z: -42 },
      { x: -656, z: -58 },
      { x: -638, z: -28 },
      { x: -676, z: -12 },
    ],
    startDist: 5,
    speed: 1.1,
    ownerColor: 0x8a5cc9,
    ownerSkin: 0xf0c3a0,
    dogColor: 0xc8a878,
  },
  {
    id: 'hund-palmen',
    label: 'Hundehalter Palmenhain',
    zone: 'sidewalk',
    points: [
      { x: 78, z: -96 },
      { x: 52, z: -74 },
      { x: 34, z: -36 },
      { x: 16, z: -72 },
      { x: 40, z: -96 },
    ],
    startDist: 22,
    speed: 1.25,
    ownerColor: 0x3b5b8c,
    ownerSkin: 0xb97a55,
    dogColor: 0x6b4a35,
  },
  {
    id: 'hund-neon',
    label: 'Hundehalter Neon Strip',
    zone: 'sidewalk',
    points: [
      { x: 656, z: -140 },
      { x: 634, z: -100 },
      { x: 646, z: -58 },
      { x: 630, z: -12 },
    ],
    startDist: 16,
    speed: 1.3,
    ownerColor: 0xa8553f,
    ownerSkin: 0x8a5a3c,
    dogColor: 0xb8a88a,
  },
  {
    id: 'hund-hafen',
    label: 'Hundehalter Eisenkai',
    zone: 'sidewalk',
    points: [
      { x: -252, z: 572 },
      { x: -224, z: 586 },
      { x: -214, z: 614 },
      { x: -246, z: 626 },
      { x: -258, z: 594 },
    ],
    startDist: 8,
    speed: 1.1,
    ownerColor: 0x4f7a6a,
    ownerSkin: 0xd9a982,
    dogColor: 0x4a4038,
  },
];

export interface DogState {
  dist: number;
  ownerX: number;
  ownerZ: number;
  ownerHeading: number;
  dogX: number;
  dogZ: number;
  dogHeading: number;
  phase: number;
  sedatedTimer: number;
  scaredTimer: number;
  /** true, wenn der Hund in diesem Schritt erschrocken ist (Tests). */
  didStartle: boolean;
}

export function routeLength(points: readonly { x: number; z: number }[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    total += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return total;
}

export function sampleClosedLoop(
  points: readonly { x: number; z: number }[],
  dist: number,
): { x: number; z: number; heading: number; total: number } {
  const total = routeLength(points);
  if (total <= 0.001 || points.length === 0) {
    const p = points[0] ?? { x: 0, z: 0 };
    return { x: p.x, z: p.z, heading: 0, total: 0 };
  }
  const d = ((dist % total) + total) % total;
  let acc = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (d <= acc + len || i === points.length - 1) {
      const f = len > 0.001 ? (d - acc) / len : 0;
      return {
        x: a.x + (b.x - a.x) * f,
        z: a.z + (b.z - a.z) * f,
        heading: Math.atan2(b.x - a.x, b.z - a.z),
        total,
      };
    }
    acc += len;
  }
  const p = points[0]!;
  return { x: p.x, z: p.z, heading: 0, total };
}

export function createDogState(def: DogDef): DogState {
  const o = sampleClosedLoop(def.points, def.startDist);
  const fx = Math.sin(o.heading);
  const fz = Math.cos(o.heading);
  const rx = Math.cos(o.heading);
  const rz = -Math.sin(o.heading);
  return {
    dist: def.startDist,
    ownerX: o.x,
    ownerZ: o.z,
    ownerHeading: o.heading,
    dogX: o.x + fx * 0.3 + rx * 0.72,
    dogZ: o.z + fz * 0.3 + rz * 0.72,
    dogHeading: o.heading,
    phase: 0,
    sedatedTimer: 0,
    scaredTimer: 0,
    didStartle: false,
  };
}

/** Hund an der Leine: läuft mit dem Besitzer, erschrickt kurz, wartet betäubt. */
export function stepDog(state: DogState, def: DogDef, dt: number, threats: AnimalThreats): DogState {
  const step = clampDt(dt);
  const next: DogState = { ...state, didStartle: false };
  next.phase = state.phase + step;
  if (state.sedatedTimer > 0) {
    // Hund liegt still, Besitzer wartet an dieser Stelle.
    next.sedatedTimer = Math.max(0, state.sedatedTimer - step);
    if (next.scaredTimer > 0) next.scaredTimer = Math.max(0, next.scaredTimer - step);
    return next;
  }
  if (next.scaredTimer > 0) next.scaredTimer = Math.max(0, state.scaredTimer - step);
  const near = fleeAway(state.dogX, state.dogZ, DOG_SCARE_RADIUS, FAST_CAR_RADIUS, threats);
  if (near && next.scaredTimer <= 0) {
    next.scaredTimer = DOG_SCARE_SECONDS;
    next.didStartle = true;
  }
  next.dist = state.dist + def.speed * step;
  const o = sampleClosedLoop(def.points, next.dist);
  next.ownerX = o.x;
  next.ownerZ = o.z;
  next.ownerHeading = o.heading;
  const scare = next.scaredTimer > 0;
  const side = scare ? 0.38 : 0.72;
  const fwd = scare ? 0.05 : 0.3;
  const fx = Math.sin(o.heading);
  const fz = Math.cos(o.heading);
  const rx = Math.cos(o.heading);
  const rz = -Math.sin(o.heading);
  next.dogX = o.x + fx * fwd + rx * side;
  next.dogZ = o.z + fz * fwd + rz * side;
  next.dogHeading = o.heading + Math.sin(next.phase * 2.2) * 0.12;
  return next;
}

/* ------------------------------------------------------------------ Betäubung (nie tödlich) */

export const SEDATE_SECONDS = 9;
export const SEDATE_RANGE = 45;

export interface SedateTarget {
  x: number;
  y: number;
  z: number;
  radius: number;
  active: boolean;
  sedated: boolean;
}

/** Schusswaffen können Tiere betäuben; Fäuste, Messer, Schläger usw. nicht. */
export function isSedatingWeapon(weaponId: string): boolean {
  return !['fists', 'knife', 'bat', 'molotov', 'grenade', 'flashbang', 'smoke'].includes(weaponId);
}

/**
 * Nächstes aktives, nicht betäubtes Tier auf dem Schussstrahl.
 * Tiere werden nur betäubt (Zustand), nie entfernt oder verletzt.
 */
export function raySedationIndex(
  origin: { x: number; y: number; z: number },
  direction: { x: number; y: number; z: number },
  targets: readonly SedateTarget[],
  maxDist = SEDATE_RANGE,
): number {
  const len = Math.hypot(direction.x, direction.y, direction.z);
  if (len < 0.0001) return -1;
  const dx = direction.x / len;
  const dy = direction.y / len;
  const dz = direction.z / len;
  let bestT = Infinity;
  let bestIndex = -1;
  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i]!;
    if (!target.active || target.sedated) continue;
    const ox = target.x - origin.x;
    const oy = target.y - origin.y;
    const oz = target.z - origin.z;
    const along = ox * dx + oy * dy + oz * dz;
    if (along < 0.8 || along > maxDist) continue;
    const px = ox - dx * along;
    const py = oy - dy * along;
    const pz = oz - dz * along;
    const miss = Math.hypot(px, py, pz);
    if (miss <= 0.55 + target.radius && along < bestT) {
      bestT = along;
      bestIndex = i;
    }
  }
  return bestIndex;
}

/* ------------------------------------------------------------------ Definitionen: Tauben, Möwen, Katzen, Ratten */

export const PIGEON_SPOTS: readonly { id: string; zone: AnimalZone; x: number; z: number }[] = [
  { id: 'taube-stadt-1', zone: 'plaza', x: -40, z: -658 },
  { id: 'taube-stadt-2', zone: 'plaza', x: -62, z: -640 },
  { id: 'taube-stadt-3', zone: 'plaza', x: -20, z: -690 },
  { id: 'taube-stadt-4', zone: 'city', x: 280, z: -290 },
  { id: 'taube-stadt-5', zone: 'city', x: 270, z: -268 },
  { id: 'taube-stadt-6', zone: 'city', x: -660, z: -30 },
  { id: 'taube-stadt-7', zone: 'city', x: -700, z: -52 },
  { id: 'taube-stadt-8', zone: 'city', x: 640, z: -60 },
  { id: 'taube-stadt-9', zone: 'city', x: 650, z: -112 },
  { id: 'taube-stadt-10', zone: 'city', x: 42, z: -68 },
  { id: 'taube-stadt-11', zone: 'city', x: 68, z: -50 },
  { id: 'taube-stadt-12', zone: 'city', x: 170, z: 440 },
  { id: 'taube-stadt-13', zone: 'city', x: -222, z: 600 },
  { id: 'taube-stadt-14', zone: 'city', x: -250, z: 594 },
  { id: 'taube-strand-1', zone: 'beach', x: 290, z: 650 },
  { id: 'taube-strand-2', zone: 'beach', x: 316, z: 672 },
  { id: 'taube-strand-3', zone: 'beach', x: 254, z: 668 },
  { id: 'taube-hafen-1', zone: 'harbor', x: -246, z: 688 },
  { id: 'taube-hafen-2', zone: 'harbor', x: -232, z: 660 },
];

export const GULL_SPOTS: readonly { id: string; zone: AnimalZone; x: number; z: number }[] = [
  { id: 'moewe-strand-1', zone: 'beach', x: 240, z: 680 },
  { id: 'moewe-strand-2', zone: 'beach', x: 270, z: 695 },
  { id: 'moewe-strand-3', zone: 'beach', x: 295, z: 688 },
  { id: 'moewe-strand-4', zone: 'beach', x: 320, z: 700 },
  { id: 'moewe-strand-5', zone: 'beach', x: 340, z: 675 },
  { id: 'moewe-strand-6', zone: 'beach', x: 310, z: 660 },
  { id: 'moewe-strand-7', zone: 'beach', x: 280, z: 672 },
  { id: 'moewe-strand-8', zone: 'beach', x: 225, z: 660 },
  { id: 'moewe-strand-9', zone: 'beach', x: 352, z: 690 },
  { id: 'moewe-strand-10', zone: 'beach', x: 260, z: 648 },
  { id: 'moewe-hafen-1', zone: 'harbor', x: -210, z: 640 },
  { id: 'moewe-hafen-2', zone: 'harbor', x: -240, z: 672 },
  { id: 'moewe-hafen-3', zone: 'harbor', x: -260, z: 688 },
  { id: 'moewe-hafen-4', zone: 'harbor', x: -285, z: 655 },
  { id: 'moewe-hafen-5', zone: 'harbor', x: -225, z: 690 },
  { id: 'moewe-hafen-6', zone: 'harbor', x: -250, z: 640 },
  { id: 'moewe-hafen-7', zone: 'harbor', x: -295, z: 682 },
  { id: 'moewe-hafen-8', zone: 'harbor', x: -205, z: 668 },
  { id: 'moewe-hafen-9', zone: 'harbor', x: -270, z: 640 },
  { id: 'moewe-hafen-10', zone: 'harbor', x: -300, z: 640 },
  { id: 'moewe-stadt-1', zone: 'city', x: 150, z: 650 },
  { id: 'moewe-stadt-2', zone: 'city', x: 200, z: 648 },
  { id: 'moewe-stadt-3', zone: 'city', x: -180, z: 690 },
  { id: 'moewe-stadt-4', zone: 'city', x: 360, z: 700 },
];

const PIGEON_COLORS = [0x7d8794, 0x6a7480, 0x8f98a4, 0x5c6672, 0x9aa0a8];

function buildPigeonDefs(): BirdDef[] {
  const out: BirdDef[] = [];
  for (let f = 0; f < PIGEON_FLOCKS.length; f += 1) {
    const flock = PIGEON_FLOCKS[f]!;
    for (let i = 0; i < flock.memberCount; i += 1) {
      const off = flockMemberOffset(i, flock.spread);
      out.push({
        id: `${flock.id}-${i + 1}`,
        kind: 'pigeon',
        zone: flock.zone,
        x: flock.x + off.ox,
        z: flock.z + off.oz,
        radius: 0.6,
        color: flock.color,
        phase: (i * 1.37 + f * 0.9) % (Math.PI * 2),
        flockId: flock.id,
        ox: off.ox,
        oz: off.oz,
      });
    }
  }
  for (let i = 0; i < PIGEON_SPOTS.length; i += 1) {
    const spot = PIGEON_SPOTS[i]!;
    out.push({
      id: spot.id,
      kind: 'pigeon',
      zone: spot.zone,
      x: spot.x,
      z: spot.z,
      radius: 1.6 + (i % 3) * 0.4,
      color: PIGEON_COLORS[i % PIGEON_COLORS.length]!,
      phase: (i * 0.83) % (Math.PI * 2),
    });
  }
  return out;
}

export const PIGEON_DEFS: readonly BirdDef[] = buildPigeonDefs();

export const GULL_DEFS: readonly BirdDef[] = GULL_SPOTS.map((spot, i) => ({
  id: spot.id,
  kind: 'gull' as const,
  zone: spot.zone,
  x: spot.x,
  z: spot.z,
  radius: 2 + (i % 3) * 0.5,
  color: 0xf2f3f0,
  phase: (i * 0.71) % (Math.PI * 2),
}));

export const CAT_DEFS: readonly SmallAnimalDef[] = [
  { id: 'katze-altstadt-1', kind: 'cat', zone: 'alley', x: -84, z: -696, roamRadius: 4, fleeRadius: 5.5, fleeSpeed: 6.2, fleeDistance: 16, color: 0x6a6258, phase: 0.2 },
  { id: 'katze-altstadt-2', kind: 'cat', zone: 'alley', x: -12, z: -646, roamRadius: 3.5, fleeRadius: 5.5, fleeSpeed: 6.2, fleeDistance: 15, color: 0x2e2c2a, phase: 1.1 },
  { id: 'katze-neon-1', kind: 'cat', zone: 'alley', x: 644, z: -92, roamRadius: 4, fleeRadius: 5.5, fleeSpeed: 6.4, fleeDistance: 17, color: 0xb08a5a, phase: 2.0 },
  { id: 'katze-neon-2', kind: 'cat', zone: 'alley', x: 652, z: -30, roamRadius: 3.5, fleeRadius: 5.5, fleeSpeed: 6.4, fleeDistance: 16, color: 0x55504a, phase: 2.8 },
  { id: 'katze-palmen-1', kind: 'cat', zone: 'alley', x: 54, z: -66, roamRadius: 3.5, fleeRadius: 5.5, fleeSpeed: 6.2, fleeDistance: 15, color: 0x8a7a64, phase: 3.4 },
  { id: 'katze-palmen-2', kind: 'cat', zone: 'alley', x: 32, z: -80, roamRadius: 3, fleeRadius: 5.5, fleeSpeed: 6.2, fleeDistance: 14, color: 0x3a3632, phase: 4.1 },
  { id: 'katze-linden-1', kind: 'cat', zone: 'alley', x: -670, z: -52, roamRadius: 4, fleeRadius: 5.5, fleeSpeed: 6.2, fleeDistance: 16, color: 0xc8b49a, phase: 4.9 },
  { id: 'katze-linden-2', kind: 'cat', zone: 'alley', x: -694, z: -28, roamRadius: 3.5, fleeRadius: 5.5, fleeSpeed: 6.2, fleeDistance: 15, color: 0x6a5a4a, phase: 5.5 },
  { id: 'katze-hafen-1', kind: 'cat', zone: 'alley', x: -256, z: 600, roamRadius: 4, fleeRadius: 5.5, fleeSpeed: 6.2, fleeDistance: 16, color: 0x4a443e, phase: 0.7 },
  { id: 'katze-hafen-2', kind: 'cat', zone: 'alley', x: -206, z: 596, roamRadius: 3.5, fleeRadius: 5.5, fleeSpeed: 6.2, fleeDistance: 15, color: 0x9a8a74, phase: 1.7 },
  { id: 'katze-lagune-1', kind: 'cat', zone: 'alley', x: 160, z: 438, roamRadius: 4, fleeRadius: 5.5, fleeSpeed: 6.2, fleeDistance: 16, color: 0x7a6a58, phase: 2.5 },
  { id: 'katze-lagune-2', kind: 'cat', zone: 'alley', x: 188, z: 446, roamRadius: 3.5, fleeRadius: 5.5, fleeSpeed: 6.2, fleeDistance: 15, color: 0x2f2d2b, phase: 3.8 },
];

export const RAT_DEFS: readonly SmallAnimalDef[] = [
  { id: 'ratte-hafen-1', kind: 'rat', zone: 'harbor', x: -240, z: 690, roamRadius: 1.6, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 10, color: 0x4a4642, phase: 0.3 },
  { id: 'ratte-hafen-2', kind: 'rat', zone: 'harbor', x: -250, z: 680, roamRadius: 1.4, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x3e3a36, phase: 1.0 },
  { id: 'ratte-hafen-3', kind: 'rat', zone: 'harbor', x: -225, z: 670, roamRadius: 1.6, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 10, color: 0x55504a, phase: 1.6 },
  { id: 'ratte-hafen-4', kind: 'rat', zone: 'harbor', x: -270, z: 660, roamRadius: 1.5, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x45403c, phase: 2.2 },
  { id: 'ratte-hafen-5', kind: 'rat', zone: 'harbor', x: -210, z: 650, roamRadius: 1.6, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 10, color: 0x3a3532, phase: 2.9 },
  { id: 'ratte-hafen-6', kind: 'rat', zone: 'harbor', x: -285, z: 645, roamRadius: 1.5, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x504a44, phase: 3.5 },
  { id: 'ratte-kai-1', kind: 'rat', zone: 'harbor', x: -262, z: 604, roamRadius: 1.6, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 10, color: 0x44403a, phase: 4.1 },
  { id: 'ratte-kai-2', kind: 'rat', zone: 'harbor', x: -230, z: 618, roamRadius: 1.5, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x4c4842, phase: 4.8 },
  { id: 'ratte-kai-3', kind: 'rat', zone: 'harbor', x: -206, z: 610, roamRadius: 1.4, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x3c3834, phase: 5.3 },
  { id: 'ratte-ecke-1', kind: 'rat', zone: 'alley', x: -90, z: -688, roamRadius: 1.6, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x46423e, phase: 0.6 },
  { id: 'ratte-ecke-2', kind: 'rat', zone: 'alley', x: -6, z: -668, roamRadius: 1.4, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x504c46, phase: 1.4 },
  { id: 'ratte-ecke-3', kind: 'rat', zone: 'alley', x: 650, z: -125, roamRadius: 1.5, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 10, color: 0x423e3a, phase: 2.1 },
  { id: 'ratte-ecke-4', kind: 'rat', zone: 'alley', x: 638, z: -35, roamRadius: 1.4, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x484440, phase: 2.7 },
  { id: 'ratte-ecke-5', kind: 'rat', zone: 'alley', x: 58, z: -70, roamRadius: 1.5, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x4e4a44, phase: 3.3 },
  { id: 'ratte-ecke-6', kind: 'rat', zone: 'alley', x: -664, z: -50, roamRadius: 1.4, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x443f3b, phase: 4.0 },
  { id: 'ratte-ecke-7', kind: 'rat', zone: 'alley', x: -688, z: -20, roamRadius: 1.5, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x4a4642, phase: 4.6 },
  { id: 'ratte-ecke-8', kind: 'rat', zone: 'alley', x: 176, z: 444, roamRadius: 1.4, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x403c38, phase: 5.2 },
  { id: 'ratte-ecke-9', kind: 'rat', zone: 'alley', x: 344, z: 452, roamRadius: 1.5, fleeRadius: 3.6, fleeSpeed: 5.2, fleeDistance: 9, color: 0x4c4844, phase: 5.8 },
];

/** Zählung je Art (für Tests/Debug). */
export function animalTotals(): { pigeons: number; gulls: number; dogs: number; cats: number; rats: number; flocks: number } {
  return {
    pigeons: PIGEON_DEFS.length,
    gulls: GULL_DEFS.length,
    dogs: DOG_DEFS.length,
    cats: CAT_DEFS.length,
    rats: RAT_DEFS.length,
    flocks: PIGEON_FLOCKS.length,
  };
}
