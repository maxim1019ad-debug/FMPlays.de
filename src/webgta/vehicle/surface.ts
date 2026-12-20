import {
  PROMENADE_END_Z,
  PROMENADE_START_Z,
  WATERLINE_Z,
  WORLD_HALF,
  blockIndexOfPoint,
  getBlockPlan,
  isOnRoad,
} from '../world/cityPlan';
import { LAND_MAX_X, ruralSurfaceAt } from '../rural/ruralPlan';
import { OUTSKIRTS_MAX_Z, OUTSKIRTS_MIN_Z, outskirtsSurfaceAt } from '../outskirts/mountainPlan';

/**
 * Untergrund-Erkennung für die Fahrphysik (ohne Three/DOM, testbar).
 * Nutzt die vorhandenen Stadtplan-Daten (Straßen, Gehwege, Blockflächen) und
 * die Wetter-Nässe. Eis kommt nur selten in kleinen, deterministischen Flecken vor.
 */

export type SurfaceKind = 'asphalt' | 'gravel' | 'grass' | 'curb' | 'ice';

export interface SurfaceFactors {
  /** Faktor auf den Quergrip (1 = trockener Asphalt). */
  gripMul: number;
  /** Faktor auf Antrieb und Bremsen (Traktion). */
  tractionMul: number;
  /** Faktor auf den Rollwiderstand. */
  rollingMul: number;
  /** Faktor auf die Höchstgeschwindigkeit. */
  topSpeedMul: number;
  /** true = Bordstein/Gehweg (leichte Stöße, Federung dämpft). */
  bump: boolean;
  /** 0..1 – wie stark der Untergrund Reifen quälen kann (Staub, loses Material). */
  loose: number;
}

const BASE_FACTORS: Readonly<Record<SurfaceKind, SurfaceFactors>> = {
  asphalt: { gripMul: 1, tractionMul: 1, rollingMul: 1, topSpeedMul: 1, bump: false, loose: 0 },
  curb: { gripMul: 0.9, tractionMul: 0.88, rollingMul: 1.25, topSpeedMul: 0.96, bump: true, loose: 0.1 },
  gravel: { gripMul: 0.68, tractionMul: 0.62, rollingMul: 2.2, topSpeedMul: 0.82, bump: false, loose: 0.9 },
  grass: { gripMul: 0.55, tractionMul: 0.5, rollingMul: 2.8, topSpeedMul: 0.7, bump: false, loose: 0.7 },
  ice: { gripMul: 0.2, tractionMul: 0.22, rollingMul: 0.55, topSpeedMul: 0.9, bump: false, loose: 0.35 },
};

export const SURFACE_LABELS: Readonly<Record<SurfaceKind, string>> = {
  asphalt: 'Asphalt',
  curb: 'Bordstein',
  gravel: 'Schotter/Sand',
  grass: 'Gras',
  ice: 'Eis',
};

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Faktoren eines Untergrunds bei gegebener Nässe (0..1) und Schneedecke (0..1). Regen und Schnee machen Straßen rutschiger. */
export function surfaceFactors(kind: SurfaceKind, wetness = 0, snow = 0): SurfaceFactors {
  const base = BASE_FACTORS[kind] ?? BASE_FACTORS.asphalt;
  const wet = clamp01(wetness);
  const white = clamp01(snow);
  let gripMul = base.gripMul;
  let tractionMul = base.tractionMul;
  if (white > 0) {
    // Schnee/Eisglätte: weniger Grip und deutlich längere Bremswege (weniger Traktion).
    if (kind === 'asphalt') {
      gripMul = lerp(gripMul, 0.52, white);
      tractionMul = lerp(tractionMul, 0.46, white);
    } else if (kind === 'curb') {
      gripMul = lerp(gripMul, 0.5, white);
      tractionMul = lerp(tractionMul, 0.44, white);
    } else if (kind === 'gravel' || kind === 'grass') {
      gripMul = base.gripMul * lerp(1, 0.85, white);
      tractionMul = base.tractionMul * lerp(1, 0.8, white);
    } else if (kind === 'ice') {
      gripMul = base.gripMul * lerp(1, 0.8, white);
      tractionMul = base.tractionMul * lerp(1, 0.8, white);
    }
  }
  if (wet <= 0) return { ...base, gripMul, tractionMul };
  if (kind === 'asphalt') {
    gripMul = lerp(1, 0.66, wet);
    tractionMul = lerp(1, 0.7, wet);
  } else if (kind === 'curb') {
    gripMul = lerp(base.gripMul, 0.66, wet);
    tractionMul = lerp(base.tractionMul, 0.68, wet);
  } else if (kind === 'gravel' || kind === 'grass') {
    gripMul = base.gripMul * lerp(1, 0.82, wet);
    tractionMul = base.tractionMul * lerp(1, 0.8, wet);
  } else if (kind === 'ice') {
    gripMul = base.gripMul * lerp(1, 0.85, wet);
    tractionMul = base.tractionMul * lerp(1, 0.85, wet);
  }
  return { ...base, gripMul, tractionMul };
}

// ------------------------------------------------------------ Blockflächen (gecacht)

interface CachedLot {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  surface: 'gravel' | 'grass' | 'asphalt' | 'curb';
}

const lotCache = new Map<string, CachedLot>();

function lotForBlock(bx: number, bz: number): CachedLot {
  const key = `${bx},${bz}`;
  const cached = lotCache.get(key);
  if (cached) return cached;
  const plan = getBlockPlan(bx, bz);
  let surface: CachedLot['surface'];
  switch (plan.surface) {
    case 'sand':
      surface = 'gravel';
      break;
    case 'grass':
      surface = 'grass';
      break;
    case 'asphalt':
      surface = 'asphalt';
      break;
    default:
      surface = 'curb';
      break;
  }
  const entry: CachedLot = { x0: plan.lot.x0, z0: plan.lot.z0, x1: plan.lot.x1, z1: plan.lot.z1, surface };
  lotCache.set(key, entry);
  return entry;
}

// ------------------------------------------------------------ Seltenes Eis

function hash2(ix: number, iz: number): number {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return ((h >>> 0) % 100000) / 100000;
}

const ICE_CELL = 128;
/** Wahrscheinlichkeit pro 128-m-Zelle, dass dort ein kleiner Eis Fleck liegt (selten). */
const ICE_CHANCE = 0.07;

/** true, wenn (x, z) auf einem seltenen, deterministischen Eis-Fleck liegt. */
export function isIceAt(x: number, z: number): boolean {
  const cx = Math.floor(x / ICE_CELL);
  const cz = Math.floor(z / ICE_CELL);
  if (hash2(cx, cz) >= ICE_CHANCE) return false;
  const centerX = (cx + 0.2 + hash2(cx + 11, cz + 7) * 0.6) * ICE_CELL;
  const centerZ = (cz + 0.2 + hash2(cx + 3, cz + 19) * 0.6) * ICE_CELL;
  const radius = 7 + hash2(cx + 5, cz + 23) * 6;
  const dx = x - centerX;
  const dz = z - centerZ;
  return dx * dx + dz * dz <= radius * radius;
}

/** Untergrund ohne Wetter/Sonderfall (Straße, Gehweg, Blockfläche, Strand). */
export function baseSurfaceAt(x: number, z: number): Exclude<SurfaceKind, 'ice'> {
  // Landregion westlich der Stadt: Asphalt auf der Landstraße, Schotter auf Wegen/Hof, sonst Gras.
  if (x < LAND_MAX_X) {
    const rural = ruralSurfaceAt(x, z);
    return rural === 'asphalt' ? 'asphalt' : rural === 'gravel' ? 'gravel' : 'grass';
  }
  // Berggebiet östlich der Stadt: Tunnel/Bergstraße = Asphalt, Schotterpiste = Schotter, sonst Gras.
  if (x > WORLD_HALF && z >= OUTSKIRTS_MIN_Z && z <= OUTSKIRTS_MAX_Z) {
    return outskirtsSurfaceAt(x, z);
  }
  // Südband: Promenade, Strand, Wasser (Sand gilt als Schotter/Sand).
  if (x >= 0 && z >= PROMENADE_START_Z) {
    if (z <= PROMENADE_END_Z) return 'curb';
    if (z <= WATERLINE_Z) return 'gravel';
    return 'curb';
  }
  if (isOnRoad(x, z)) return 'asphalt';
  // Innerhalb und außerhalb des Rings: Blockfläche (Park=Gras, Strand=Sand, Platz=Gehweg) oder Gehweg.
  const { bx, bz } = blockIndexOfPoint(x, z);
  const lot = lotForBlock(bx, bz);
  const inLot = x >= lot.x0 && x <= lot.x1 && z >= lot.z0 && z <= lot.z1;
  return inLot ? lot.surface : 'curb';
}

export interface SurfaceSample extends SurfaceFactors {
  kind: SurfaceKind;
}

/** Vollständiger Untergrund an (x, z) inklusive seltener Eis-Flecken. */
export function surfaceAt(x: number, z: number, wetness = 0, snow = 0): SurfaceSample {
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return { kind: 'asphalt', ...surfaceFactors('asphalt', wetness, snow) };
  }
  if (isIceAt(x, z)) {
    // Auf Sand/Gras liegt kein Glatteis; dort gilt der normale Untergrund.
    const base = baseSurfaceAt(x, z);
    if (base === 'asphalt' || base === 'curb') {
      return { kind: 'ice', ...surfaceFactors('ice', wetness, snow) };
    }
  }
  const kind = baseSurfaceAt(x, z);
  return { kind, ...surfaceFactors(kind, wetness, snow) };
}
