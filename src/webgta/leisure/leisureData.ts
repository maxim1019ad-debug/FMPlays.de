/**
 * Freizeit-Orte (ab v7.9): Angeln, Bolzplatz, Schwimmbad/See, Kneipe (Dart & Billard).
 * Reine Daten/Logik ohne Three/DOM – vollständig testbar.
 *
 * - Orte + Markerpositionen (Minimap, große Karte, Pause-Karte, Handy-Karte).
 * - Angeln: Rute, Auswerfen, Warten, Biss (Rute zuckt + Ton), Ziehen im richtigen Moment.
 * - Fische nach Tageszeit und Wetter, Sammlung mit Größe und Gewicht, Verkauf (Imbiss/Hehler).
 * - Bolzplatz: Ballphysik, 3 Fußgänger-Gegner, Tore zählen, Zeit-Spiel mit Belohnung.
 * - Schwimmen: Ausdauer, Sauerstoff, Sprung vom Sprungbrett, kein sofortiges Ertrinken.
 * - Kneipe: Dart (3 Würfe) und Billard (eine Runde) mit kleinem Einsatz.
 * - Spielstand `leisure` (additiv, SAVE_VERSION bleibt 3).
 */
import { scoreDart, type DartHit } from '../minigames/minigamesData.ts';
import { isOnRuralPier } from '../rural/ruralPlan.ts';

/* ------------------------------------------------------------------ Orte */

export type LeisurePlaceId = 'fishing' | 'imbiss' | 'lake' | 'football' | 'pool' | 'pub';

export interface LeisurePlace {
  id: LeisurePlaceId;
  title: string;
  subtitle: string;
  tagline: string;
  color: string;
  icon: string;
  markerX: number;
  markerZ: number;
  interactX: number;
  interactZ: number;
  interactRadius: number;
}

/** Alle Freizeit-Orte mit Marker- und Interaktionspunkt (Weltkoordinaten in Metern). */
export const LEISURE_PLACES: readonly LeisurePlace[] = [
  {
    id: 'fishing',
    title: 'Angelsteg Kiefernsee',
    subtitle: 'Angeln am Steg',
    tagline: 'Rute kaufen, auswerfen, auf den Biss warten und im richtigen Moment ziehen.',
    color: '#4be3ff',
    icon: '🎣',
    markerX: -1250,
    markerZ: -303,
    interactX: -1250,
    interactZ: -302,
    interactRadius: 4.2,
  },
  {
    id: 'imbiss',
    title: 'Imbiss Kiefernsee',
    subtitle: 'Fischverkauf',
    tagline: 'Frische Fänge direkt am See verkaufen.',
    color: '#ffb347',
    icon: '🍟',
    markerX: -1262,
    markerZ: -336,
    interactX: -1262,
    interactZ: -335,
    interactRadius: 4.2,
  },
  {
    id: 'lake',
    title: 'Badestelle Kiefernsee',
    subtitle: 'Schwimmen im See',
    tagline: 'Ins Wasser gehen und schwimmen – mit Ausdauer und Sauerstoff.',
    color: '#35d7ff',
    icon: '🏊',
    markerX: -1205,
    markerZ: -253,
    interactX: -1196,
    interactZ: -253,
    interactRadius: 5.5,
  },
  {
    id: 'football',
    title: 'Bolzplatz Lindenpark',
    subtitle: 'Fußball am Stadtrand',
    tagline: 'Gegen drei Fußgänger auf Zeit kicken und Tore schießen.',
    color: '#7dffb2',
    icon: '⚽',
    markerX: -680,
    markerZ: -280,
    interactX: -680,
    interactZ: -266,
    interactRadius: 5.5,
  },
  {
    id: 'pool',
    title: 'Freibad Lindenau',
    subtitle: 'Schwimmbad',
    tagline: 'Bahnen schwimmen, untertauchen und vom Sprungbrett springen.',
    color: '#35d7ff',
    icon: '🏊',
    markerX: 41,
    markerZ: -43,
    interactX: 41,
    interactZ: -31,
    interactRadius: 4.5,
  },
  {
    id: 'pub',
    title: 'Kneipe Zum Krummen Krug',
    subtitle: 'Dart & Billard',
    tagline: 'Ruhiges Zielspiel: drei Darts oder eine Runde Billard mit kleinem Einsatz.',
    color: '#b388ff',
    icon: '🎯',
    markerX: -699,
    markerZ: -600,
    interactX: -699,
    interactZ: -598,
    interactRadius: 4.5,
  },
];

export function leisurePlace(id: LeisurePlaceId): LeisurePlace {
  return LEISURE_PLACES.find((place) => place.id === id) ?? LEISURE_PLACES[0]!;
}

/* ------------------------------------------------------------------ Wasserflächen */

/** Freibadbecken (Lindenau, Block 10,9): Wasseroberfläche liegt unter dem Boden. */
export const LEISURE_POOL = {
  x0: 33,
  x1: 49,
  z0: -49,
  z1: -37,
  /** Sprungbrett am Ostende. */
  boardX: 50.4,
  boardZ: -43,
  /** Einsprungpunkt im Becken. */
  jumpX: 44,
  jumpZ: -43,
} as const;

/** Kiefernsee (Badestelle): Ellipse aus ruralPlan. */
export const LEISURE_LAKE = { x: -1250, z: -250, rx: 62, rz: 48 } as const;

/** Ist (x, z) in einer Freizeit-Wasserfläche (Freibad oder See)? */
export function isLeisureWaterAt(x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (x >= LEISURE_POOL.x0 && x <= LEISURE_POOL.x1 && z >= LEISURE_POOL.z0 && z <= LEISURE_POOL.z1) {
    return true;
  }
  if (isOnRuralPier(x, z)) return false;
  const lr = ((x - LEISURE_LAKE.x) / LEISURE_LAKE.rx) ** 2 + ((z - LEISURE_LAKE.z) / LEISURE_LAKE.rz) ** 2;
  return lr <= 0.86;
}

/* ------------------------------------------------------------------ Fische */

export type FishSpeciesId =
  | 'rotfeder'
  | 'barsch'
  | 'regenbogenforelle'
  | 'karpfen'
  | 'hecht'
  | 'wels'
  | 'aal';

export type FishTimeSlot = 'morgen' | 'tag' | 'abend' | 'nacht';
export type FishWeatherGroup = 'sonne' | 'regen' | 'schnee';

export interface FishSpeciesDef {
  id: FishSpeciesId;
  name: string;
  minKg: number;
  maxKg: number;
  cmPerKg: number;
  pricePerKg: number;
  time: readonly FishTimeSlot[] | 'any';
  weather: readonly FishWeatherGroup[] | 'any';
  /** Relative Häufigkeit (größer = öfter). */
  weight: number;
  color: string;
}

export const FISH_SPECIES: Readonly<Record<FishSpeciesId, FishSpeciesDef>> = {
  rotfeder: {
    id: 'rotfeder',
    name: 'Rotfeder',
    minKg: 0.12,
    maxKg: 0.7,
    cmPerKg: 38,
    pricePerKg: 8,
    time: 'any',
    weather: 'any',
    weight: 30,
    color: '#e6a15c',
  },
  barsch: {
    id: 'barsch',
    name: 'Barsch',
    minKg: 0.25,
    maxKg: 1.8,
    cmPerKg: 30,
    pricePerKg: 12,
    time: 'any',
    weather: 'any',
    weight: 26,
    color: '#7fae5a',
  },
  regenbogenforelle: {
    id: 'regenbogenforelle',
    name: 'Regenbogenforelle',
    minKg: 0.4,
    maxKg: 2.4,
    cmPerKg: 34,
    pricePerKg: 16,
    time: ['morgen', 'abend'],
    weather: ['sonne', 'regen'],
    weight: 18,
    color: '#ff7ad9',
  },
  karpfen: {
    id: 'karpfen',
    name: 'Karpfen',
    minKg: 1.5,
    maxKg: 7.5,
    cmPerKg: 28,
    pricePerKg: 10,
    time: ['morgen', 'abend'],
    weather: ['sonne'],
    weight: 14,
    color: '#c9a35a',
  },
  hecht: {
    id: 'hecht',
    name: 'Hecht',
    minKg: 1.2,
    maxKg: 6.0,
    cmPerKg: 42,
    pricePerKg: 18,
    time: ['morgen', 'abend', 'nacht'],
    weather: ['regen', 'sonne'],
    weight: 10,
    color: '#5f8f6a',
  },
  wels: {
    id: 'wels',
    name: 'Wels',
    minKg: 3.0,
    maxKg: 14.0,
    cmPerKg: 36,
    pricePerKg: 14,
    time: ['nacht'],
    weather: ['regen'],
    weight: 5,
    color: '#6b6f80',
  },
  aal: {
    id: 'aal',
    name: 'Aal',
    minKg: 0.6,
    maxKg: 2.2,
    cmPerKg: 62,
    pricePerKg: 22,
    time: ['nacht', 'abend'],
    weather: ['regen', 'schnee'],
    weight: 8,
    color: '#4a5a4a',
  },
};

export const FISH_SPECIES_ORDER: readonly FishSpeciesId[] = [
  'rotfeder',
  'barsch',
  'regenbogenforelle',
  'karpfen',
  'hecht',
  'wels',
  'aal',
];

export function timeSlotForHour(hour: number): FishTimeSlot {
  const h = ((Number.isFinite(hour) ? hour : 12) % 24 + 24) % 24;
  if (h >= 5 && h < 11) return 'morgen';
  if (h >= 11 && h < 17) return 'tag';
  if (h >= 17 && h < 22) return 'abend';
  return 'nacht';
}

export function timeSlotLabel(slot: FishTimeSlot): string {
  switch (slot) {
    case 'morgen':
      return 'Morgen';
    case 'tag':
      return 'Tag';
    case 'abend':
      return 'Abend';
    case 'nacht':
      return 'Nacht';
  }
}

/** Ordnet das Wetter eines Spielstands einer Fischgruppe zu. */
export function weatherGroupFor(kind: string): FishWeatherGroup {
  const k = (kind || '').toLowerCase();
  if (k.includes('rain') || k.includes('thunder') || k.includes('storm')) return 'regen';
  if (k.includes('snow')) return 'schnee';
  return 'sonne';
}

export function fishMatches(
  def: FishSpeciesDef,
  slot: FishTimeSlot,
  weather: FishWeatherGroup,
): boolean {
  const timeOk = def.time === 'any' || def.time.includes(slot);
  const weatherOk = def.weather === 'any' || def.weather.includes(weather);
  return timeOk && weatherOk;
}

/** Wählt eine Fischart passend zu Tageszeit und Wetter (gewichtet). */
export function pickFishSpecies(
  hour: number,
  weatherKind: string,
  rng: () => number = Math.random,
): FishSpeciesDef {
  const slot = timeSlotForHour(hour);
  const group = weatherGroupFor(weatherKind);
  let candidates = FISH_SPECIES_ORDER.map((id) => FISH_SPECIES[id]).filter((def) =>
    fishMatches(def, slot, group),
  );
  if (candidates.length === 0) {
    candidates = FISH_SPECIES_ORDER.map((id) => FISH_SPECIES[id]).filter((def) => def.time === 'any' || def.time.includes(slot));
  }
  if (candidates.length === 0) candidates = [FISH_SPECIES.rotfeder];
  const total = candidates.reduce((sum, def) => sum + def.weight, 0);
  let roll = rng() * total;
  for (const def of candidates) {
    roll -= def.weight;
    if (roll <= 0) return def;
  }
  return candidates[candidates.length - 1]!;
}

export interface FishCatch {
  species: FishSpeciesId;
  name: string;
  kg: number;
  cm: number;
  price: number;
  hour: number;
  weather: string;
}

/** Erzeugt Größe, Gewicht und Preis eines Fangs. */
export function rollFishCatch(
  def: FishSpeciesDef,
  hour: number,
  weatherKind: string,
  rng: () => number = Math.random,
): FishCatch {
  const t = Math.pow(Math.max(0, Math.min(1, rng())), 1.4);
  const kg = Math.round((def.minKg + (def.maxKg - def.minKg) * t) * 100) / 100;
  const jitter = 0.88 + rng() * 0.24;
  const cm = Math.max(8, Math.round((kg * def.cmPerKg * jitter + 10) * 10) / 10);
  const price = Math.max(3, Math.round(kg * def.pricePerKg));
  return { species: def.id, name: def.name, kg, cm, price, hour, weather: weatherKind };
}

/* ------------------------------------------------------------------ Angeln (Runde) */

export const ROD_PRICE = 25;
export const FISHING_WAIT_MIN = 1.6;
export const FISHING_WAIT_MAX = 4.8;
export const FISHING_BITE_WINDOW = 1.15;

export type FishingPhase = 'idle' | 'waiting' | 'bite' | 'caught' | 'missed';

export interface ReelResult {
  result: 'caught' | 'missed' | 'tooEarly' | 'idle';
  fish?: FishCatch;
}

/** Eine Angelrunde: auswerfen → warten → Biss (Fenster) → ziehen. */
export class FishingRound {
  phase: FishingPhase = 'idle';
  /** Restzeit bis zum Biss (nur waiting). */
  waitLeft = 0;
  /** Restzeit im Biss-Fenster (nur bite). */
  biteLeft = 0;
  /** Dauer bis zum Biss beim letzten Auswurf (für Tests/Anzeige). */
  waitTime = 0;
  biteWindow = FISHING_BITE_WINDOW;
  hooked: FishCatch | null = null;
  private hour = 12;
  private weather = 'clear';

  /** Wirft aus; liefert false, wenn gerade schon eine Runde läuft. */
  cast(hour: number, weatherKind: string, rng: () => number = Math.random): boolean {
    if (this.phase === 'waiting' || this.phase === 'bite') return false;
    this.hour = hour;
    this.weather = weatherKind;
    this.waitTime = FISHING_WAIT_MIN + rng() * (FISHING_WAIT_MAX - FISHING_WAIT_MIN);
    this.waitLeft = this.waitTime;
    this.biteWindow = FISHING_BITE_WINDOW;
    this.biteLeft = 0;
    this.hooked = null;
    this.phase = 'waiting';
    return true;
  }

  /** Läuft die Zeit weiter; 'bite' beim ersten Biss, 'escaped' wenn das Fenster abläuft. */
  tick(dt: number): 'none' | 'bite' | 'escaped' {
    const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25));
    if (this.phase === 'waiting') {
      this.waitLeft -= step;
      if (this.waitLeft <= 0) {
        this.waitLeft = 0;
        this.phase = 'bite';
        this.biteLeft = this.biteWindow;
        return 'bite';
      }
      return 'none';
    }
    if (this.phase === 'bite') {
      this.biteLeft -= step;
      if (this.biteLeft <= 0) {
        this.biteLeft = 0;
        this.phase = 'missed';
        this.hooked = null;
        return 'escaped';
      }
    }
    return 'none';
  }

  /** Zieht die Rute. Nur im Biss-Fenster wird der Fisch gefangen. */
  reel(rng: () => number = Math.random): ReelResult {
    if (this.phase === 'waiting' || this.phase === 'idle') {
      if (this.phase === 'waiting') this.phase = 'idle';
      return { result: 'tooEarly' };
    }
    if (this.phase === 'bite') {
      const def = pickFishSpecies(this.hour, this.weather, rng);
      const fish = rollFishCatch(def, this.hour, this.weather, rng);
      this.hooked = fish;
      this.phase = 'caught';
      return { result: 'caught', fish };
    }
    if (this.phase === 'missed') {
      this.phase = 'idle';
      return { result: 'missed' };
    }
    this.phase = 'idle';
    return { result: 'idle' };
  }

  reset(): void {
    this.phase = 'idle';
    this.waitLeft = 0;
    this.biteLeft = 0;
    this.hooked = null;
  }
}

/* ------------------------------------------------------------------ Fußball (Bolzplatz) */

export const FOOTBALL_DURATION = 60;
export const FOOTBALL_HALF_WIDTH = 11;
export const FOOTBALL_HALF_DEPTH = 7;
export const FOOTBALL_GOAL_HALF_WIDTH = 2.2;
export const FOOTBALL_REWARD_PER_GOAL = 15;
export const FOOTBALL_WIN_GOALS = 4;
export const FOOTBALL_WIN_BONUS = 60;
export const FOOTBALL_NPC_COUNT = 3;

export interface FootballNpc {
  x: number;
  z: number;
  vx: number;
  vz: number;
  cooldown: number;
}

export interface FootballResult {
  goals: number;
  reward: number;
  won: boolean;
}

/** Bolzplatz-Spiel: Ballphysik in 2D, drei Fußgänger als Gegner, Tore zählen, Zeit läuft. */
export class FootballMatch {
  ballX = 0;
  ballZ = 3;
  ballVx = 0;
  ballVz = 0;
  goals = 0;
  timeLeft = FOOTBALL_DURATION;
  running = false;
  finished = false;
  readonly npcs: FootballNpc[] = [];
  private readonly rng: () => number;

  constructor(seed = 1) {
    this.rng = makeRng(seed);
    this.resetNpcs();
  }

  private resetNpcs(): void {
    this.npcs.length = 0;
    const starts: Array<[number, number]> = [
      [-3.5, -1.5],
      [0, -2.5],
      [3.5, -1.5],
    ];
    for (let i = 0; i < FOOTBALL_NPC_COUNT; i += 1) {
      const start = starts[i] ?? [0, 0];
      this.npcs.push({ x: start[0], z: start[1], vx: 0, vz: 0, cooldown: 0 });
    }
  }

  start(): void {
    this.ballX = 0;
    this.ballZ = 3;
    this.ballVx = 0;
    this.ballVz = 0;
    this.goals = 0;
    this.timeLeft = FOOTBALL_DURATION;
    this.running = true;
    this.finished = false;
    this.resetNpcs();
  }

  /** Ball kicken (nur wenn der Spieler nah genug am Ball steht). */
  kick(playerX: number, playerZ: number, aimX: number, aimZ: number, power = 15): boolean {
    if (!this.running || this.finished) return false;
    if (Math.hypot(playerX - this.ballX, playerZ - this.ballZ) > 2.4) return false;
    const len = Math.hypot(aimX, aimZ);
    if (len < 0.001) return false;
    const p = Math.max(4, Math.min(22, Number.isFinite(power) ? power : 15));
    this.ballVx = (aimX / len) * p;
    this.ballVz = (aimZ / len) * p;
    return true;
  }

  /** Ein Physikschritt: Ball rollt/rollt aus, Banden, Tor, Gegner laufen zum Ball. */
  step(dt: number): FootballResult | null {
    if (!this.running || this.finished) return null;
    const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.1));
    this.timeLeft -= step;

    // Ballbewegung mit Reibung.
    this.ballX += this.ballVx * step;
    this.ballZ += this.ballVz * step;
    const damping = Math.max(0, 1 - 2.2 * step);
    this.ballVx *= damping;
    this.ballVz *= damping;

    // Tor oder Bande an der Nordseite (z = -HALF_DEPTH).
    if (this.ballZ <= -FOOTBALL_HALF_DEPTH) {
      if (Math.abs(this.ballX) <= FOOTBALL_GOAL_HALF_WIDTH) {
        this.goals += 1;
        this.ballX = 0;
        this.ballZ = 2.5;
        this.ballVx = 0;
        this.ballVz = 0;
        for (const npc of this.npcs) {
          npc.z = Math.max(-4, npc.z - 1.5);
        }
        this.applyNpcPositions();
      } else {
        this.ballZ = -FOOTBALL_HALF_DEPTH + 0.05;
        this.ballVz = Math.abs(this.ballVz) * 0.55;
      }
    }
    if (this.ballZ >= FOOTBALL_HALF_DEPTH) {
      this.ballZ = FOOTBALL_HALF_DEPTH - 0.05;
      this.ballVz = -Math.abs(this.ballVz) * 0.55;
    }
    if (Math.abs(this.ballX) >= FOOTBALL_HALF_WIDTH) {
      this.ballX = Math.sign(this.ballX) * (FOOTBALL_HALF_WIDTH - 0.05);
      this.ballVx = -this.ballVx * 0.55;
    }

    // Gegner: laufen zum Ball und kicken ihn weg, wenn sie nah dran sind.
    for (const npc of this.npcs) {
      npc.cooldown = Math.max(0, npc.cooldown - step);
      const dx = this.ballX - npc.x;
      const dz = this.ballZ - npc.z;
      const dist = Math.hypot(dx, dz);
      const speed = 3.3;
      if (dist > 0.6) {
        npc.vx = (dx / dist) * speed;
        npc.vz = (dz / dist) * speed;
      } else {
        npc.vx = 0;
        npc.vz = 0;
      }
      npc.x = clamp(npc.x + npc.vx * step, -FOOTBALL_HALF_WIDTH + 0.5, FOOTBALL_HALF_WIDTH - 0.5);
      npc.z = clamp(npc.z + npc.vz * step, -FOOTBALL_HALF_DEPTH + 0.5, FOOTBALL_HALF_DEPTH - 0.5);
      if (dist <= 0.95 && npc.cooldown <= 0) {
        const away = Math.atan2(this.ballZ - npc.z, this.ballX - npc.x);
        const dir = away + (this.rng() - 0.5) * 1.4;
        const clearPower = 5 + this.rng() * 5;
        this.ballVx = Math.cos(dir) * clearPower;
        this.ballVz = Math.sin(dir) * clearPower;
        npc.cooldown = 1.8;
      }
    }
    this.applyNpcPositions();

    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.running = false;
      this.finished = true;
      return footballResult(this.goals);
    }
    return null;
  }

  private applyNpcPositions(): void {
    // Gegner nicht in der Nähe des Tores stapeln (einfach auseinanderschieben).
    for (let i = 0; i < this.npcs.length; i += 1) {
      for (let j = i + 1; j < this.npcs.length; j += 1) {
        const a = this.npcs[i]!;
        const b = this.npcs[j]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < 1.2) {
          const push = (1.2 - dist) / 2;
          a.x -= (dx / dist) * push;
          a.z -= (dz / dist) * push;
          b.x += (dx / dist) * push;
          b.z += (dz / dist) * push;
        }
      }
    }
  }
}

export function footballResult(goals: number): FootballResult {
  const g = Math.max(0, Math.round(Number.isFinite(goals) ? goals : 0));
  const won = g >= FOOTBALL_WIN_GOALS;
  const reward = g > 0 ? g * FOOTBALL_REWARD_PER_GOAL + (won ? FOOTBALL_WIN_BONUS : 0) : 0;
  return { goals: g, reward, won };
}

/* ------------------------------------------------------------------ Schwimmen */

export const SWIM_TUNING = {
  staminaMax: 100,
  staminaDrain: 3.2,
  staminaSprintDrain: 10,
  staminaRecover: 12,
  oxygenMax: 100,
  oxygenDrain: 9,
  oxygenRefill: 30,
  /** Sekunden mit leerem Sauerstoff, bevor Schaden beginnt (kein sofortiges Ertrinken). */
  graceSec: 4,
  damagePerSec: 4,
} as const;

export interface SwimState {
  stamina: number;
  oxygen: number;
  health: number;
  emptyOxygenSec: number;
}

export interface SwimInput {
  /** Bewegung im Wasser (schwimmen). */
  moving: boolean;
  sprint: boolean;
  /** Kopf unter Wasser. */
  underwater: boolean;
}

export interface SwimStepResult extends SwimState {
  /** Schaden in diesem Schritt (0 solange die Gnadenzeit läuft). */
  damage: number;
  exhausted: boolean;
}

export function createSwimState(health = 100): SwimState {
  return {
    stamina: SWIM_TUNING.staminaMax,
    oxygen: SWIM_TUNING.oxygenMax,
    health: Math.max(0, Math.min(100, health)),
    emptyOxygenSec: 0,
  };
}

/** Ein Schwimmschritt: Ausdauer beim Schwimmen/Sprinten, Sauerstoff unter Wasser, Gnadenzeit. */
export function stepLeisureSwim(state: SwimState, input: SwimInput, dt: number): SwimStepResult {
  const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25));
  let stamina = state.stamina;
  let oxygen = state.oxygen;
  let health = state.health;
  let emptyOxygenSec = state.emptyOxygenSec;

  if (input.moving) {
    const drain = input.sprint && stamina > 0 ? SWIM_TUNING.staminaSprintDrain : SWIM_TUNING.staminaDrain;
    stamina = Math.max(0, stamina - drain * step);
  } else {
    stamina = Math.min(SWIM_TUNING.staminaMax, stamina + SWIM_TUNING.staminaRecover * step);
  }

  let damage = 0;
  if (input.underwater) {
    oxygen = Math.max(0, oxygen - SWIM_TUNING.oxygenDrain * step);
    if (oxygen <= 0) {
      emptyOxygenSec += step;
      if (emptyOxygenSec > SWIM_TUNING.graceSec) {
        damage = SWIM_TUNING.damagePerSec * step;
        health = Math.max(0, health - damage);
      }
    } else {
      emptyOxygenSec = 0;
    }
  } else {
    oxygen = Math.min(SWIM_TUNING.oxygenMax, oxygen + SWIM_TUNING.oxygenRefill * step);
    emptyOxygenSec = 0;
  }

  return { stamina, oxygen, health, emptyOxygenSec, damage, exhausted: stamina <= 0 };
}

export interface SpringboardJump {
  duration: number;
  peakY: number;
  distance: number;
  quality: number;
}

/** Sprung vom Sprungbrett: Qualität 0..1 (Timing) ergibt Höhe und Weite. */
export function springboardJump(quality: number): SpringboardJump {
  const q = Math.max(0, Math.min(1, Number.isFinite(quality) ? quality : 0.5));
  return {
    duration: 0.75 + q * 0.35,
    peakY: 1.2 + q * 1.4,
    distance: 3 + q * 3.5,
    quality: q,
  };
}

/** Höhe des Spielers über dem Start beim Sprung (t in 0..1). */
export function jumpArcHeight(jump: SpringboardJump, t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return Math.sin(u * Math.PI) * jump.peakY;
}

/* ------------------------------------------------------------------ Kneipe: Dart & Billard */

export const PUB_STAKES: readonly number[] = [0, 10, 25];
export const DART_THROWS = 3;
/** Ab dieser Summe (3 Darts) gewinnt man den Einsatz. */
export const DART_WIN_SCORE = 120;
export const BILLIARDS_SHOTS = 3;
/** Ab dieser Zahl eingelochter Kugeln gewinnt man die Runde. */
export const BILLIARDS_WIN_POTS = 2;

export interface DartThrowResult {
  hit: DartHit;
  throws: number;
  total: number;
  done: boolean;
}

/** Eine Dart-Runde: drei Würfe auf die Scheibe. */
export class DartRound {
  throws = 0;
  total = 0;
  readonly hits: DartHit[] = [];

  get done(): boolean {
    return this.throws >= DART_THROWS;
  }

  get remainingDarts(): number {
    return Math.max(0, DART_THROWS - this.throws);
  }

  throwAt(x: number, y: number): DartThrowResult {
    const hit = this.done
      ? ({ score: 0, ring: 'miss', segment: null, label: '—' } as DartHit)
      : scoreDart(x, y);
    if (!this.done) {
      this.hits.push(hit);
      this.throws += 1;
      this.total += hit.score;
    }
    return { hit, throws: this.throws, total: this.total, done: this.done };
  }

  reset(): void {
    this.throws = 0;
    this.total = 0;
    this.hits.length = 0;
  }
}

export interface BilliardsShotResult {
  potted: boolean;
  shots: number;
  pots: number;
  done: boolean;
}

/** Eine Billard-Runde: drei Zielstöße, Kugel muss in der Nähe einer Tasche landen. */
export class BilliardsRound {
  shots = 0;
  pots = 0;
  readonly results: boolean[] = [];

  get done(): boolean {
    return this.shots >= BILLIARDS_SHOTS;
  }

  shootAt(x: number, y: number): BilliardsShotResult {
    if (this.done) {
      return { potted: false, shots: this.shots, pots: this.pots, done: true };
    }
    // Taschen in den vier Ecken und an den langen Seiten (x,y in -1..1).
    const px = Math.max(-1, Math.min(1, Number.isFinite(x) ? x : 0));
    const py = Math.max(-1, Math.min(1, Number.isFinite(y) ? y : 0));
    const pockets: Array<[number, number]> = [
      [-0.88, -0.82],
      [0.88, -0.82],
      [-0.88, 0.82],
      [0.88, 0.82],
      [-0.9, 0],
      [0.9, 0],
    ];
    let best = Infinity;
    for (const pocket of pockets) {
      best = Math.min(best, Math.hypot(px - pocket[0], py - pocket[1]));
    }
    const potted = best <= 0.24;
    this.results.push(potted);
    this.shots += 1;
    if (potted) this.pots += 1;
    return { potted, shots: this.shots, pots: this.pots, done: this.done };
  }

  reset(): void {
    this.shots = 0;
    this.pots = 0;
    this.results.length = 0;
  }
}

export interface PubPayout {
  won: boolean;
  /** Netto-Gewinn/Verlust (0 bei Einsatz 0). */
  net: number;
}

export function settleDartRound(total: number, stake: number): PubPayout {
  const s = PUB_STAKES.includes(stake) ? stake : 0;
  if (s === 0) return { won: total >= DART_WIN_SCORE, net: 0 };
  const won = total >= DART_WIN_SCORE;
  return { won, net: won ? s : -s };
}

export function settleBilliardsRound(pots: number, stake: number): PubPayout {
  const s = PUB_STAKES.includes(stake) ? stake : 0;
  if (s === 0) return { won: pots >= BILLIARDS_WIN_POTS, net: 0 };
  const won = pots >= BILLIARDS_WIN_POTS;
  return { won, net: won ? s : -s };
}

/* ------------------------------------------------------------------ Spielstand */

export interface CaughtFishRecord {
  id: string;
  species: FishSpeciesId;
  name: string;
  kg: number;
  cm: number;
  price: number;
  hour: number;
  weather: string;
  at: number;
}

export interface LeisureSave {
  rodOwned: boolean;
  fish: CaughtFishRecord[];
  /** Anzahl Fänge je Art (additiv ab v9.4). */
  speciesCounts: Record<FishSpeciesId, number>;
  fishCaught: number;
  fishSold: number;
  fishEarned: number;
  footballBest: number;
  footballMatches: number;
  footballWins: number;
  footballEarned: number;
  springboardJumps: number;
  swimSeconds: number;
  diveSeconds: number;
  dartBest: number;
  dartRounds: number;
  dartEarned: number;
  billiardsBest: number;
  billiardsRounds: number;
  billiardsEarned: number;
}

export const LEISURE_MAX_FISH = 40;

export function createDefaultLeisureSave(): LeisureSave {
  const speciesCounts = {} as Record<FishSpeciesId, number>;
  for (const id of FISH_SPECIES_ORDER) speciesCounts[id] = 0;
  return {
    rodOwned: false,
    fish: [],
    speciesCounts,
    fishCaught: 0,
    fishSold: 0,
    fishEarned: 0,
    footballBest: 0,
    footballMatches: 0,
    footballWins: 0,
    footballEarned: 0,
    springboardJumps: 0,
    swimSeconds: 0,
    diveSeconds: 0,
    dartBest: 0,
    dartRounds: 0,
    dartEarned: 0,
    billiardsBest: 0,
    billiardsRounds: 0,
    billiardsEarned: 0,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, n));
}

function clampNum(value: unknown, min: number, max: number, fallback = min): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, n));
}

function isSpeciesId(value: unknown): value is FishSpeciesId {
  return typeof value === 'string' && (FISH_SPECIES_ORDER as readonly string[]).includes(value);
}

/** Bereinigt den leisure-Teil eines Spielstands; alte Stände starten mit leerer Sammlung. */
export function sanitizeLeisureSave(raw: unknown): LeisureSave {
  const out = createDefaultLeisureSave();
  const root = asRecord(raw);
  out.rodOwned = root.rodOwned === true;
  if (Array.isArray(root.fish)) {
    const seen = new Set<string>();
    for (const item of root.fish) {
      const rec = asRecord(item);
      const id = typeof rec.id === 'string' ? rec.id.slice(0, 80) : '';
      if (!id || seen.has(id)) continue;
      let species: FishSpeciesId = 'rotfeder';
      if (isSpeciesId(rec.species)) {
        species = rec.species;
      } else {
        const found = FISH_SPECIES_ORDER.find((sid) => FISH_SPECIES[sid].name === rec.name);
        if (found) species = found;
      }
      const def = FISH_SPECIES[species];
      seen.add(id);
      out.fish.push({
        id,
        species,
        name: def.name,
        kg: Math.round(clampNum(rec.kg, 0.01, 200, def.minKg) * 100) / 100,
        cm: Math.round(clampNum(rec.cm, 1, 400, 20) * 10) / 10,
        price: clampInt(rec.price, 1, 100000, 5),
        hour: clampNum(rec.hour, 0, 23.99, 12),
        weather: typeof rec.weather === 'string' ? rec.weather.slice(0, 24) : 'clear',
        at: Math.max(0, Math.round(clampNum(rec.at, 0, 1e15, 0))),
      });
      if (out.fish.length >= LEISURE_MAX_FISH) break;
    }
  }
  out.fishCaught = Math.max(out.fish.length, clampInt(root.fishCaught, 0, 1e7, out.fish.length));
  const countsRaw = asRecord(root.speciesCounts);
  const heldCounts = {} as Record<FishSpeciesId, number>;
  for (const entry of out.fish) heldCounts[entry.species] = (heldCounts[entry.species] ?? 0) + 1;
  for (const id of FISH_SPECIES_ORDER) {
    const stored = clampInt(countsRaw[id], 0, 1e7, 0);
    out.speciesCounts[id] = Math.max(stored, heldCounts[id] ?? 0);
  }
  out.fishSold = Math.min(out.fishCaught, clampInt(root.fishSold, 0, 1e7, 0));
  out.fishEarned = clampInt(root.fishEarned, 0, 1e9, 0);
  out.footballBest = clampInt(root.footballBest, 0, 1e4, 0);
  out.footballMatches = clampInt(root.footballMatches, 0, 1e7, 0);
  out.footballWins = Math.min(out.footballMatches, clampInt(root.footballWins, 0, 1e7, 0));
  out.footballEarned = clampInt(root.footballEarned, 0, 1e9, 0);
  out.springboardJumps = clampInt(root.springboardJumps, 0, 1e7, 0);
  out.swimSeconds = clampInt(root.swimSeconds, 0, 1e9, 0);
  out.diveSeconds = clampInt(root.diveSeconds, 0, 1e9, 0);
  out.dartBest = clampInt(root.dartBest, 0, 180, 0);
  out.dartRounds = clampInt(root.dartRounds, 0, 1e7, 0);
  out.dartEarned = clampInt(root.dartEarned, -1e9, 1e9, 0);
  out.billiardsBest = clampInt(root.billiardsBest, 0, BILLIARDS_SHOTS, 0);
  out.billiardsRounds = clampInt(root.billiardsRounds, 0, 1e7, 0);
  out.billiardsEarned = clampInt(root.billiardsEarned, -1e9, 1e9, 0);
  return out;
}

/** Fügt einen Fang zur Sammlung hinzu (max. LEISURE_MAX_FISH aufbewahrte Fische). */
export function addCaughtFish(save: LeisureSave, fish: FishCatch, at: number, id?: string): { save: LeisureSave; record: CaughtFishRecord } {
  const base = sanitizeLeisureSave(save);
  const record: CaughtFishRecord = {
    id: id ?? `fish-${at}-${base.fishCaught + 1}`,
    species: fish.species,
    name: fish.name,
    kg: fish.kg,
    cm: fish.cm,
    price: fish.price,
    hour: fish.hour,
    weather: fish.weather,
    at,
  };
  const list = base.fish.length >= LEISURE_MAX_FISH ? base.fish.slice(1) : base.fish;
  return {
    save: {
      ...base,
      fish: [...list, record],
      speciesCounts: {
        ...base.speciesCounts,
        [fish.species]: (base.speciesCounts[fish.species] ?? 0) + 1,
      },
      fishCaught: base.fishCaught + 1,
    },
    record,
  };
}

/** Verkauft Fische (alle oder die angegebenen IDs); Hehler zahlt 10 % mehr. */
export function sellFish(
  save: LeisureSave,
  ids: readonly string[] | 'all',
  bonus = 1,
): { save: LeisureSave; sold: number; earned: number } {
  const base = sanitizeLeisureSave(save);
  const chosen = ids === 'all' ? base.fish : base.fish.filter((entry) => ids.includes(entry.id));
  if (chosen.length === 0) return { save: base, sold: 0, earned: 0 };
  const chosenIds = new Set(chosen.map((entry) => entry.id));
  const mult = Number.isFinite(bonus) ? Math.max(1, Math.min(2, bonus)) : 1;
  let earned = 0;
  for (const entry of chosen) earned += Math.round(entry.price * mult);
  const remaining = base.fish.filter((entry) => !chosenIds.has(entry.id));
  return {
    save: {
      ...base,
      fish: remaining,
      fishSold: base.fishSold + chosen.length,
      fishEarned: base.fishEarned + earned,
    },
    sold: chosen.length,
    earned,
  };
}

export function fishInventoryValue(save: LeisureSave, bonus = 1): number {
  const mult = Number.isFinite(bonus) ? Math.max(1, Math.min(2, bonus)) : 1;
  return save.fish.reduce((sum, entry) => sum + Math.round(entry.price * mult), 0);
}

export function totalFishWeight(save: LeisureSave): number {
  const total = save.fish.reduce((sum, entry) => sum + entry.kg, 0);
  return Math.round(total * 100) / 100;
}

export interface FishSpeciesSummary {
  id: FishSpeciesId;
  name: string;
  count: number;
  bestKg: number;
  bestCm: number;
  color: string;
}

/** Sammlung je Art: Anzahl und größter Fang (Gewicht und Länge). */
export function fishCollection(save: LeisureSave): FishSpeciesSummary[] {
  const map = new Map<FishSpeciesId, FishSpeciesSummary>();
  for (const id of FISH_SPECIES_ORDER) {
    map.set(id, { id, name: FISH_SPECIES[id].name, count: 0, bestKg: 0, bestCm: 0, color: FISH_SPECIES[id].color });
  }
  for (const entry of save.fish) {
    const slot = map.get(entry.species);
    if (!slot) continue;
    slot.count += 1;
    if (entry.kg > slot.bestKg) slot.bestKg = entry.kg;
    if (entry.cm > slot.bestCm) slot.bestCm = entry.cm;
  }
  return [...map.values()];
}

/** Handy-Modell: Freizeit-Orte und Fischsammlung (Größe/Gewicht). */
export interface LeisurePhoneModel {
  places: Array<{ id: LeisurePlaceId; title: string; subtitle: string; x: number; z: number; color: string; icon: string }>;
  fishCount: number;
  fishValue: number;
  totalKg: number;
  caught: number;
  species: FishSpeciesSummary[];
  recent: Array<{ id: string; name: string; kg: number; cm: number; price: number }>;
}

export function leisurePhoneModel(save: LeisureSave | undefined | null): LeisurePhoneModel {
  const data = sanitizeLeisureSave(save);
  return {
    places: LEISURE_PLACES.map((place) => ({
      id: place.id,
      title: place.title,
      subtitle: place.subtitle,
      x: place.markerX,
      z: place.markerZ,
      color: place.color,
      icon: place.icon,
    })),
    fishCount: data.fish.length,
    fishValue: fishInventoryValue(data),
    totalKg: totalFishWeight(data),
    caught: data.fishCaught,
    species: fishCollection(data),
    recent: data.fish
      .slice(-12)
      .reverse()
      .map((entry) => ({ id: entry.id, name: entry.name, kg: entry.kg, cm: entry.cm, price: entry.price })),
  };
}

/* ------------------------------------------------------------------ Hilfen */

function clamp(value: number, min: number, max: number): number {
  const n = Number.isFinite(value) ? value : 0;
  return Math.max(min, Math.min(max, n));
}

function makeRng(seed: number): () => number {
  let a = (Math.floor(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
