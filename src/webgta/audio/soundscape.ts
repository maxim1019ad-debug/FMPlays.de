import type { InteriorId } from '../gameplay/interiorData';
import { lakeDistanceAt, voiceBudgetForPreset } from './urbanAudioLogic';

/**
 * Reine Sound-Logik für Web GTA (ohne DOM/Three): wählt Umgebung und Musik
 * nach Ort, Tageszeit, Wetter und Gebäude und berechnet einfache 3D-Position
 * (Distanz + Stereo-Panorama). Die Laufzeit liegt in CitySoundscape/BackgroundMusic.
 */

export type SoundPlace =
  | 'downtown'
  | 'industrial'
  | 'kiez'
  | 'market'
  | 'harbor'
  | 'lagoon'
  | 'quiet'
  | 'workshop'
  | 'cafe'
  | 'bar'
  | 'store'
  | 'shop'
  | 'lobby'
  | 'safehouse'
  | 'altstadt'
  | 'wohnpark'
  | 'neonstrip'
  | 'restaurant'
  | 'police'
  | 'gas'
  | 'casino'
  | 'cinema'
  | 'land';

export type AmbientLayerId =
  | 'city_day'
  | 'city_night'
  | 'wind'
  | 'rain'
  | 'thunder'
  | 'seagulls'
  | 'sea'
  | 'voices'
  | 'laughs'
  | 'harbor_crane'
  | 'harbor_water'
  | 'lagoon_waves'
  | 'construction'
  | 'pub_music'
  | 'market'
  | 'subway'
  | 'aircraft'
  | 'checkout'
  | 'workshop_motor'
  | 'tool_screw'
  | 'tool_impact'
  | 'cafe_murmur'
  | 'cafe_cups'
  | 'bar_crowd'
  | 'store_hum'
  | 'lobby_hum'
  | 'quiet_air'
  | 'city_crowd'
  | 'park_birds'
  | 'lake_water';

export type MusicMood = 'day' | 'night' | 'kiez' | 'quiet';

/** Layer, die AmbientAudio bereits abdeckt (nicht doppelt in CitySoundscape bauen). */
export const CORE_AMBIENT_LAYERS: readonly AmbientLayerId[] = [
  'city_day',
  'city_night',
  'wind',
  'rain',
  'thunder',
  'seagulls',
  'sea',
  'lake_water',
];

export const SOUND_PLACE_LABEL: Readonly<Record<SoundPlace, string>> = {
  downtown: 'Neon Heights',
  industrial: 'Eisenkai',
  kiez: 'Kiez am Hafen',
  market: 'Markt',
  harbor: 'Hafen',
  lagoon: 'Lagune',
  quiet: 'Ruhige Gegend',
  workshop: 'Werkstatt',
  cafe: 'Café',
  bar: 'Kneipe',
  store: 'Laden',
  shop: 'Geschäft',
  lobby: 'Lobby',
  safehouse: 'Wohnung',
  altstadt: 'Altstadt Kronenviertel',
  wohnpark: 'Lindenpark',
  neonstrip: 'Neon Strip',
  restaurant: 'Restaurant',
  police: 'Polizeiwache',
  gas: 'Tankstelle',
  casino: 'Casino',
  cinema: 'Kino',
  land: 'Landkreis Kiefernbrunn',
};

export interface SoundscapeInput {
  x: number;
  z: number;
  hours: number;
  nightFactor: number;
  rain: number;
  interior?: InteriorId | null;
  inSafehouse?: boolean;
  lowQuality?: boolean;
  /** Optionales Layer-Limit aus dem Grafikstufen-Stimmenbudget (überschreibt lowQuality-Standard). */
  ambientLayers?: number;
  musicEnabled?: boolean;
}

export interface SoundscapePlan {
  place: SoundPlace;
  layers: AmbientLayerId[];
  music: MusicMood | null;
  /** 0..1, wie oft gelegentliche Stimmen/Ereignisse kommen. */
  voiceDensity: number;
}

export interface SpatialMix {
  distance: number;
  /** 0..1 Lautstärke nach Distanz. */
  gain: number;
  /** -1 links .. +1 rechts. */
  pan: number;
}

export interface SoundSettings {
  /** Effekte (Schritte, Waffen, Türen, Hupe …), 0..1. */
  sfxVolume: number;
  /** Umgebung (Stadt, Orte, Stimmen, Wetter), 0..1. */
  ambienceVolume: number;
  /** Hintergrundmusik nach Tageszeit/Ort, 0..1. */
  musicVolume: number;
  /** Autoradio, 0..1. */
  radioVolume: number;
  /** Stimmen (Sprachaufnahmen/Funk), 0..1. */
  voiceVolume: number;
  /** Hintergrundmusik ein/aus. */
  musicEnabled: boolean;
}

export const DEFAULT_SOUND_SETTINGS: Readonly<SoundSettings> = {
  sfxVolume: 0.85,
  ambienceVolume: 0.85,
  musicVolume: 0.45,
  radioVolume: 0.6,
  voiceVolume: 0.8,
  musicEnabled: true,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, 0, 1) : fallback;
}

/** Bereinigt Sound-Einstellungen; fehlende/alte Werte fallen auf Standard zurück. */
export function sanitizeSoundSettings(raw: unknown): SoundSettings {
  const root = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    sfxVolume: clamp01(root.sfxVolume, DEFAULT_SOUND_SETTINGS.sfxVolume),
    ambienceVolume: clamp01(root.ambienceVolume, DEFAULT_SOUND_SETTINGS.ambienceVolume),
    musicVolume: clamp01(root.musicVolume, DEFAULT_SOUND_SETTINGS.musicVolume),
    radioVolume: clamp01(root.radioVolume, DEFAULT_SOUND_SETTINGS.radioVolume),
    voiceVolume: clamp01(root.voiceVolume, DEFAULT_SOUND_SETTINGS.voiceVolume),
    musicEnabled:
      typeof root.musicEnabled === 'boolean' ? root.musicEnabled : DEFAULT_SOUND_SETTINGS.musicEnabled,
  };
}

const KIEZ_POINT = { x: -200, z: 648 };
const HARBOR_ANCHORS = [
  { x: -320, z: 688 },
  { x: -160, z: 690 },
  { x: -480, z: 688 },
];
const MARKET_ANCHORS = [
  { x: 0, z: 0 },
  { x: 300, z: 648 },
  { x: 168, z: -180 },
  { x: -40, z: -680 },
  { x: 660, z: -120 },
];
const STRIP_POINT = { x: 660, z: -100 };
const PARK_POINT = { x: 280, z: -280 };
const SPAWN_POINT = { x: 9.2, z: -88 };

function distance(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

function nearestAnchor(
  anchors: readonly { x: number; z: number }[],
  x: number,
  z: number,
): { x: number; z: number; d: number } {
  let best = anchors[0]!;
  let bestD = Infinity;
  for (const anchor of anchors) {
    const d = distance(anchor.x, anchor.z, x, z);
    if (d < bestD) {
      best = anchor;
      bestD = d;
    }
  }
  return { ...best, d: bestD };
}

/** Ort für Ambience/Musik aus Position, Gebäude und Wohnung. */
export function placeAt(
  x: number,
  z: number,
  interior?: InteriorId | null,
  inSafehouse = false,
): SoundPlace {
  if (inSafehouse) return 'safehouse';
  if (interior) {
    switch (interior) {
      case 'workshop':
        return 'workshop';
      case 'cafe':
        return 'cafe';
      case 'harborBar':
        return 'bar';
      case 'shop247':
      case 'foodStand':
        return 'store';
      case 'weaponShop':
        return 'shop';
      case 'lobby':
      case 'autohaus':
      case 'bank':
        return 'lobby';
      case 'restaurant':
        return 'restaurant';
      case 'policeStation':
        return 'police';
      case 'gasStation':
        return 'gas';
      case 'casino':
        return 'casino';
      case 'cinema':
      case 'arcadeHall':
        return 'cinema';
      case 'neonBowl':
        return 'casino';
      case 'billiardClub':
        return 'bar';
      case 'landBarn':
        return 'store';
      case 'landInn':
        return 'bar';
      case 'landRast':
        return 'gas';
    }
  }
  // Landregion westlich der Stadt (Kiefernbrunn, See, Küste).
  if (x < -800) return 'land';
  // Hafen (Eisenkai, Süden) und Lagune (Osten, Süden) liegen an der Wasserlinie.
  // Der Kiez liegt direkt an der Kneipe (Nordrand des Hafens).
  if (z >= 560 && x < 0) {
    if (z <= 675 && distance(x, z, KIEZ_POINT.x, KIEZ_POINT.z) <= 95) return 'kiez';
    return 'harbor';
  }
  if (z >= 560 && x >= 0) return 'lagoon';
  // Industriegebiet Ost (v8.8): zwischen Innenstadt und Lagune.
  if (x >= 320 && x < 560 && z >= 320 && z < 560) return 'industrial';
  // Neue Stadtteile im Außenband.
  if (z < -560) return 'altstadt';
  if (x < -560 && z < 560) return 'wohnpark';
  if (x > 560 && z < 560) return 'neonstrip';
  if (x < 0 && z > 0) {
    if (nearestAnchor(HARBOR_ANCHORS, x, z).d <= 130) return 'harbor';
    return 'industrial';
  }
  if (x >= 0 && z < 0) {
    // Palmenhain: ruhige Wohngegend um den Aurora Park und im Osten.
    if (distance(x, z, PARK_POINT.x, PARK_POINT.z) <= 150 || x >= 330) return 'quiet';
    if (distance(x, z, SPAWN_POINT.x, SPAWN_POINT.z) < 50) return 'downtown';
  }
  if (nearestAnchor(MARKET_ANCHORS, x, z).d <= 75) return 'market';
  return 'downtown';
}

/** Feste Weltposition eines Orts-Layers (für Distanz/Panorama). */
export function layerAnchor(
  layer: AmbientLayerId,
  listenerX: number,
  listenerZ: number,
): { x: number; z: number } {
  switch (layer) {
    case 'pub_music':
      return listenerX > 450 ? STRIP_POINT : KIEZ_POINT;
    case 'harbor_crane':
    case 'harbor_water': {
      const n = nearestAnchor(HARBOR_ANCHORS, listenerX, listenerZ);
      return { x: n.x, z: n.z };
    }
    case 'lagoon_waves':
      return { x: 280, z: 655 };
    case 'construction':
      return { x: -320, z: 360 };
    case 'market':
    case 'checkout': {
      const n = nearestAnchor(MARKET_ANCHORS, listenerX, listenerZ);
      return { x: n.x, z: n.z };
    }
    case 'subway':
      return { x: 0, z: 0 };
    default:
      return { x: listenerX, z: listenerZ };
  }
}

function basePlaceLayers(place: SoundPlace): AmbientLayerId[] {
  switch (place) {
    case 'harbor':
      return ['harbor_crane', 'harbor_water', 'city_crowd', 'voices'];
    case 'lagoon':
      return ['lagoon_waves', 'city_crowd', 'voices', 'laughs'];
    case 'kiez':
      return ['pub_music', 'market', 'city_crowd', 'voices', 'laughs'];
    case 'market':
      return ['market', 'city_crowd', 'voices', 'laughs', 'checkout'];
    case 'quiet':
      return ['park_birds', 'quiet_air'];
    case 'industrial':
      return ['construction', 'subway', 'city_crowd', 'voices'];
    case 'downtown':
      return ['city_crowd', 'voices', 'subway', 'construction', 'aircraft', 'laughs'];
    case 'workshop':
      return ['workshop_motor', 'tool_screw', 'tool_impact', 'voices'];
    case 'cafe':
      return ['cafe_murmur', 'cafe_cups', 'voices'];
    case 'bar':
      return ['pub_music', 'bar_crowd', 'voices', 'laughs'];
    case 'store':
      return ['store_hum', 'voices', 'checkout'];
    case 'shop':
      return ['store_hum', 'voices'];
    case 'lobby':
      return ['lobby_hum', 'voices'];
    case 'safehouse':
      return ['quiet_air', 'voices'];
    case 'altstadt':
      return ['market', 'city_crowd', 'voices', 'laughs', 'subway', 'checkout'];
    case 'wohnpark':
      return ['park_birds', 'quiet_air', 'voices', 'wind'];
    case 'neonstrip':
      return ['pub_music', 'city_crowd', 'voices', 'laughs', 'checkout', 'subway'];
    case 'restaurant':
      return ['cafe_murmur', 'voices', 'cafe_cups'];
    case 'police':
      return ['lobby_hum', 'voices'];
    case 'gas':
      return ['store_hum', 'checkout', 'voices'];
    case 'casino':
      return ['pub_music', 'bar_crowd', 'voices', 'laughs'];
    case 'cinema':
      return ['lobby_hum', 'voices', 'laughs'];
    case 'land':
      return ['park_birds', 'quiet_air', 'wind'];
  }
}

function isInteriorPlace(place: SoundPlace): boolean {
  return (
    place === 'workshop' ||
    place === 'cafe' ||
    place === 'bar' ||
    place === 'store' ||
    place === 'shop' ||
    place === 'lobby' ||
    place === 'safehouse' ||
    place === 'restaurant' ||
    place === 'police' ||
    place === 'gas' ||
    place === 'casino' ||
    place === 'cinema'
  );
}

/** Hintergrundmusik-Stimmung: Tag, Nacht, Kiez oder ruhige Gegend; null = aus. */
export function selectMusicMood(
  place: SoundPlace,
  hours: number,
  nightFactor: number,
  musicEnabled: boolean,
): MusicMood | null {
  if (!musicEnabled) return null;
  if (place === 'bar' || place === 'kiez' || place === 'neonstrip' || place === 'casino' || place === 'cinema') return 'kiez';
  if (
    place === 'workshop' ||
    place === 'cafe' ||
    place === 'store' ||
    place === 'shop' ||
    place === 'lobby' ||
    place === 'restaurant' ||
    place === 'police' ||
    place === 'gas'
  ) {
    return null;
  }
  if (place === 'quiet' || place === 'safehouse' || place === 'lagoon' || place === 'land') return 'quiet';
  const night = nightFactor >= 0.5 || hours >= 20 || hours < 6;
  return night ? 'night' : 'day';
}

/**
 * Wählt Ambience-Layer und Musik für Ort, Zeit, Regen und Grafikstufe.
 * Niedrige Grafik begrenzt die gleichzeitigen Ambient-Sounds auf 4.
 */
export function selectAmbientPlan(input: SoundscapeInput): SoundscapePlan {
  const place = placeAt(input.x, input.z, input.interior, input.inSafehouse === true);
  const interiorish = isInteriorPlace(place);
  const rain = clamp(input.rain, 0, 1);
  const hours = ((input.hours % 24) + 24) % 24;
  const night = input.nightFactor >= 0.5;

  const placeLayers = basePlaceLayers(place);
  const layers: AmbientLayerId[] = [];
  const push = (id: AmbientLayerId): void => {
    if (!layers.includes(id)) layers.push(id);
  };

  // Orts-Primärklänge zuerst, damit Niedrig-Grafik sie nicht wegkürzt.
  for (const layer of placeLayers) push(layer);

  if (!interiorish) {
    if (rain > 0.12) push('rain');
    if (rain > 0.7) push('thunder');
    if (rain <= 0.4) push('wind');
    push(night ? 'city_night' : 'city_day');
    if (place === 'harbor' || place === 'lagoon') push('seagulls');
    if (place === 'lagoon') push('sea');
    // Kiefernsee im Landkreis: Wasser-Layer auch ohne Lagune.
    if (place === 'land' && lakeDistanceAt(input.x, input.z) < 150) push('lake_water');
  } else {
    push('quiet_air');
  }

  const maxLayers =
    typeof input.ambientLayers === 'number' && Number.isFinite(input.ambientLayers)
      ? Math.max(1, Math.min(12, Math.round(input.ambientLayers)))
      : voiceBudgetForPreset(input.lowQuality === true ? 'low' : 'high').ambientLayers;
  const limited = layers.slice(0, maxLayers);

  let voiceDensity: number;
  switch (place) {
    case 'bar':
      voiceDensity = 1;
      break;
    case 'kiez':
    case 'market':
      voiceDensity = 0.9;
      break;
    case 'downtown':
    case 'cafe':
    case 'store':
      voiceDensity = 0.7;
      break;
    case 'workshop':
    case 'lobby':
      voiceDensity = 0.5;
      break;
    case 'quiet':
      voiceDensity = 0.1;
      break;
    case 'safehouse':
      voiceDensity = 0.18;
      break;
    default:
      voiceDensity = 0.45;
  }
  // Nachts ist es ruhiger: weniger Gelegenheitsstimmen.
  voiceDensity *= 1 - clamp(input.nightFactor, 0, 1) * 0.45;
  if (rain > 0.7) voiceDensity *= 0.5;
  voiceDensity = clamp(voiceDensity, 0.02, 1);

  return {
    place,
    layers: limited,
    music: selectMusicMood(place, hours, input.nightFactor, input.musicEnabled !== false),
    voiceDensity,
  };
}

/**
 * Vereinfachter 3D-Raumsound: Lautstärke sinkt mit der Distanz, das Panorama
 * folgt der Seite relativ zur Blickrichtung (yaw). Reine Mathematik, testbar.
 */
export function spatialAudio(
  sourceX: number,
  sourceZ: number,
  listenerX: number,
  listenerZ: number,
  listenerYaw: number,
  range: number,
): SpatialMix {
  const dx = sourceX - listenerX;
  const dz = sourceZ - listenerZ;
  const dist = Math.hypot(dx, dz);
  const safeRange = Math.max(1, range);
  if (dist >= safeRange) return { distance: dist, gain: 0, pan: 0 };
  const gain = Math.pow(1 - dist / safeRange, 1.6);
  // Rechts-Vektor bei Blickrichtung (sin yaw, cos yaw) ist (cos yaw, -sin yaw).
  const right = dx * Math.cos(listenerYaw) - dz * Math.sin(listenerYaw);
  const pan = dist < 0.5 ? 0 : clamp(right / Math.max(4, dist * 0.8), -0.85, 0.85);
  return { distance: dist, gain, pan };
}

/** Polizei-Sirene: näher = lauter (0 weit weg, 1 direkt am Spieler). */
export function sirenProximity(distanceMeters: number, maxRange = 220): number {
  const d = Math.max(0, Number.isFinite(distanceMeters) ? distanceMeters : maxRange);
  return Math.pow(clamp(1 - d / maxRange, 0, 1), 1.4);
}

/** Entfernung, in der das Autoradio zu Fuß noch leise spielt. */
export const RADIO_NEAR_RADIUS = 15;
