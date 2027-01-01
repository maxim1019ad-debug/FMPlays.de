/**
 * Vollgas v1.4: Rennen gegen drei KI-Gegner.
 * Reine Logik ohne Three.js: Strecken, Startaufstellung, Gegner-Fahrphysik
 * (Gas, Bremse, Lenkung, Überholen), Runden, Platzierung und Preisgeld.
 */
import { ALTSTADT_RACE_LOOP, HAFEN_RACE_LOOP } from './districts.ts';
import { BERG_ROUTE } from './berg.ts';
import { hwLength, hwPoint, laneRadius } from './highway.ts';
import { TRACK_PATH, pointAtDistance } from './track.ts';

export type RaceRouteId = 'altstadt' | 'hafen' | 'stadt' | 'berg' | 'autobahn';
export type RacePhase = 'countdown' | 'running' | 'finished';
export type RaceLevel = 'leicht' | 'mittel' | 'hart';

export interface RoutePoint {
  x: number;
  z: number;
}

export interface RaceRoute {
  id: RaceRouteId;
  name: string;
  points: RoutePoint[];
  /** Länge einer Runde in Metern. */
  length: number;
  /** Höchste Kurvengeschwindigkeit je Streckenpunkt (m/s, bei 12 m/s² Querhaftung). */
  cornerSpeed: number[];
  /** Maximaler seitlicher Versatz für die Fahrbahn (m). */
  maxLat: number;
  /** v1.21: Hoehe und Steigung je Streckenpunkt (nur Bergstrecke, fuer Optik und Tests). */
  elevation?: number[];
  grade?: number[];
}

const wrapAngle = (a: number): number => {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
};

function buildRoute(id: RaceRouteId, name: string, raw: ReadonlyArray<readonly [number, number]>, maxLat: number, cornerLat = 12): RaceRoute {
  // Geschlossene Schleife: doppelten Endpunkt weglassen.
  const pts: RoutePoint[] = [];
  for (const p of raw) {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(last.x - p[0], last.z - p[1]) > 0.05) pts.push({ x: p[0], z: p[1] });
  }
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  if (pts.length > 1 && Math.hypot(last.x - first.x, last.z - first.z) < 0.05) pts.pop();
  const n = pts.length;
  const seg = pts.map((p, i) => {
    const q = pts[(i + 1) % n]!;
    return Math.hypot(q.x - p.x, q.z - p.z) || 0.001;
  });
  const length = seg.reduce((a, b) => a + b, 0);
  const cum: number[] = [0];
  for (let i = 0; i < n; i += 1) cum.push(cum[i]! + seg[i]!);

  const headingAt = (s: number): number => {
    const wrapped = ((s % length) + length) % length;
    let i = 0;
    while (i < n - 1 && cum[i + 1]! <= wrapped) i += 1;
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    return Math.atan2(b.x - a.x, b.z - a.z);
  };
  const cornerSpeed: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const s = cum[i]!;
    // v1.19: engeres Fenster (3 m statt 8 m), damit 90-Grad-Ecken mit 4,5 m Radius
    // wirklich als eng erkannt werden und die KI dort nicht mit 34 km/h durchfährt.
    const span = 3;
    const h1 = headingAt(s - span);
    const h2 = headingAt(s + span);
    const turn = Math.abs(wrapAngle(h2 - h1));
    const curvature = Math.max(0.0005, turn / (span * 2));
    const radius = 1 / curvature;
    cornerSpeed.push(Math.min(42, Math.max(6.5, Math.sqrt(cornerLat * radius))));
  }
  return { id, name, points: pts, length, cornerSpeed, maxLat };
}

function trackLoop(): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const len = TRACK_PATH.length;
  const step = 10;
  for (let s = 0; s < len - step * 0.5; s += step) {
    const p = pointAtDistance(s);
    out.push([p.x, p.z]);
  }
  return out;
}

function districtLoop(src: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
  return src.map((p) => [p[0], p[1]] as [number, number]);
}

function bergLoop(): Array<[number, number]> {
  // Start/Ziel auf die gerade Zufahrt legen (rund 190 m nach dem Anschluss), damit die
  // Startaufstellung nicht in der Kehre am Brueckenkopf steht.
  const pts = BERG_ROUTE.points;
  const startIdx = Math.max(0, pts.findIndex((p) => p.s >= 190));
  const ordered = [...pts.slice(startIdx), ...pts.slice(0, startIdx)];
  return ordered.map((p) => [p.x, p.z] as [number, number]);
}

function highwayLoop(): Array<[number, number]> {
  // v1.29: Ideallinie auf der Außenfahrbahn (Fahrtrichtung Ring, kein Standstreifen),
  // mitten auf Spur 1 (der mittleren der drei Spuren).
  const radial = laneRadius('outer', 1);
  const count = 320;
  const L = hwLength();
  const out: Array<[number, number]> = [];
  for (let i = 0; i < count; i += 1) {
    const p = hwPoint((i / count) * L, radial);
    out.push([p.x, p.z]);
  }
  return out;
}

// v1.21: Bergstrecke mit engen Kehren (Radius 14 m). Die Querhaftung fuer die Kurventempi
// liegt bei 4,2 m/s², damit die KI in den Kehren deutlich langsamer wird (rund 7 m/s statt 10–11).
const bergRoute = buildRoute('berg', 'Passstrasse', bergLoop(), 2.0, 4.2);
bergRoute.elevation = BERG_ROUTE.points.map((p) => p.y);
bergRoute.grade = BERG_ROUTE.points.map((p) => p.grade);

// v1.29: Autobahnring auf der Außenfahrbahn (Gegenrichtung der inneren Fahrbahn ausweichend).
// An den beiden Anschlussstellen Ost (0,55 rad) und West (π) liegt das Kurventempo etwas tiefer,
// damit die KI dort sauber vom Gas geht und vor der Kurve bremst.
const autobahnRoute = buildRoute('autobahn', 'Autobahnring', highwayLoop(), 1.9);
{
  const zones = [0.55, Math.PI];
  for (let i = 0; i < autobahnRoute.points.length; i += 1) {
    const p = autobahnRoute.points[i]!;
    let theta = Math.atan2(p.z, p.x);
    if (theta < 0) theta += Math.PI * 2;
    const near = zones.some((z) => Math.abs(theta - z) <= 0.12);
    // v1.29: Auf den Geraden ist 50 m/s kein Kurvenlimit, sondern die Leitplanke der
    // automatischen Bremshilfe: so bleiben mit Standard-Lenkhilfe ueber 150 km/h moeglich.
    if (near) autobahnRoute.cornerSpeed[i] = Math.min(autobahnRoute.cornerSpeed[i]!, 34);
    else autobahnRoute.cornerSpeed[i] = Math.max(autobahnRoute.cornerSpeed[i]!, 50);
  }
}

export const RACE_ROUTES: Record<RaceRouteId, RaceRoute> = {
  altstadt: buildRoute('altstadt', 'Altstadt-Gassen', districtLoop(ALTSTADT_RACE_LOOP), 1.45),
  hafen: buildRoute('hafen', 'Hafenrunde', districtLoop(HAFEN_RACE_LOOP), 1.75),
  stadt: buildRoute('stadt', 'Stadtstrecke', trackLoop(), 2.9),
  berg: bergRoute,
  autobahn: autobahnRoute,
};

export function getRaceRoute(id: RaceRouteId): RaceRoute {
  return RACE_ROUTES[id];
}

/** Punkt auf der Strecke bei Bogenlänge s (auch negativ, wird umlaufen). */
export function routePoseAt(route: RaceRoute, s: number, lateral = 0): { x: number; z: number; yaw: number } {
  const len = route.length;
  const wrapped = ((s % len) + len) % len;
  const pts = route.points;
  const n = pts.length;
  let acc = 0;
  let i = 0;
  while (i < n - 1) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (acc + d > wrapped) break;
    acc += d;
    i += 1;
  }
  const a = pts[i]!;
  const b = pts[(i + 1) % n]!;
  const d = Math.hypot(b.x - a.x, b.z - a.z) || 0.001;
  const t = Math.min(1, Math.max(0, (wrapped - acc) / d));
  const tx = (b.x - a.x) / d;
  const tz = (b.z - a.z) / d;
  const nx = -tz;
  const nz = tx;
  return { x: a.x + (b.x - a.x) * t + nx * lateral, z: a.z + (b.z - a.z) * t + nz * lateral, yaw: Math.atan2(tx, tz) };
}

export interface RouteProjection {
  s: number;
  lateral: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
}

/** Nächster Punkt der geschlossenen Strecke (Bogenlänge und Querabstand). */
export function projectOnRoute(route: RaceRoute, x: number, z: number): RouteProjection {
  const pts = route.points;
  const n = pts.length;
  let best: RouteProjection | null = null;
  let bestDist = Infinity;
  let acc = 0;
  for (let i = 0; i < n; i += 1) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const d2 = abx * abx + abz * abz || 1;
    let t = ((x - a.x) * abx + (z - a.z) * abz) / d2;
    t = Math.min(1, Math.max(0, t));
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dx = x - px;
    const dz = z - pz;
    const dist = dx * dx + dz * dz;
    if (dist < bestDist) {
      bestDist = dist;
      const d = Math.sqrt(d2);
      const tx = abx / d;
      const tz = abz / d;
      best = { s: acc + d * t, lateral: dx * -tz + dz * tx, x: px, z: pz, tx, tz };
    }
    acc += Math.sqrt(d2);
  }
  return best!;
}

// ---------- Startaufstellung ----------

export interface GridSlot {
  x: number;
  z: number;
  yaw: number;
  lateral: number;
  s: number;
}

/** Vier Startplätze: zwei Reihen nebeneinander, der Spieler startet in der zweiten Reihe rechts. */
export function raceGrid(route: RaceRoute): GridSlot[] {
  const lat = route.id === 'altstadt' ? 1.3 : route.id === 'hafen' || route.id === 'berg' ? 1.6 : route.id === 'autobahn' ? 1.7 : 2.2;
  // v1.20: Stadtrennen startet 280 m vor der Startlinie, damit die eine Runde 90–120 s dauert.
  const offset = route.id === 'stadt' ? -280 : 0;
  // v1.29: Auf der Autobahn etwas mehr Abstand zwischen den beiden Reihen (kein Startkontakt).
  const rear = route.id === 'autobahn' ? -10.2 : -8.4;
  const slots: Array<{ s: number; lateral: number }> = [
    { s: offset - 3.0, lateral: lat },
    { s: offset - 3.0, lateral: -lat },
    { s: offset + rear, lateral: lat },
    { s: offset + rear, lateral: -lat },
  ];
  return slots.map((slot) => ({ ...routePoseAt(route, slot.s, slot.lateral), ...slot }));
}

export const PLAYER_GRID_SLOT = 3;

export function raceStartPose(routeId: RaceRouteId): { x: number; z: number; yaw: number } {
  const pose = raceGrid(getRaceRoute(routeId))[PLAYER_GRID_SLOT]!;
  return { x: pose.x, z: pose.z, yaw: pose.yaw };
}

// ---------- Preisgeld und Sterne ----------

/** Anteil am Preisgeld je Platz (1. voll, 2. 60 %, 3. 35 %, 4. Trostgeld 15 %). */
export const RACE_PRIZE_SHARE = [1, 0.6, 0.35, 0.15] as const;

export function racePrize(reward: number, place: number, daily = false): number {
  const share = RACE_PRIZE_SHARE[Math.min(RACE_PRIZE_SHARE.length - 1, Math.max(0, Math.floor(place) - 1))]!;
  return Math.round(reward * share * (daily ? 2 : 1));
}

export function starsForRacePlace(place: number): number {
  if (place <= 1) return 3;
  if (place === 2) return 2;
  if (place === 3) return 1;
  return 0;
}

// ---------- Gegner und Spieler ----------

interface AiStyle {
  /** Höchstgeschwindigkeit (m/s). */
  vmax: number;
  /** Beschleunigung (m/s²). */
  accel: number;
  /** Bremsverzögerung (m/s²). */
  brake: number;
  /** Querhaftung in Kurven (m/s²), skaliert die Kurvengeschwindigkeit. */
  grip: number;
  /** Eigene Spur (m) relativ zur Streckenmitte. */
  lane: number;
  /** Lenk-Reaktion. */
  steerGain: number;
}

// v1.21: Berg-Gegner (mittel 9,8–10,8 m/s, in den Kehren rund 7 m/s).
const BERG_AI_STYLES: Record<RaceLevel, AiStyle[]> = {
  leicht: [
    { vmax: 9.2, accel: 4.2, brake: 8.5, grip: 0.92, lane: 0.4, steerGain: 1.65 },
    { vmax: 8.9, accel: 4.0, brake: 8.2, grip: 0.88, lane: -0.4, steerGain: 1.6 },
    { vmax: 8.6, accel: 3.8, brake: 7.9, grip: 0.84, lane: 0.1, steerGain: 1.55 },
  ],
  mittel: [
    { vmax: 10.8, accel: 5.0, brake: 9.5, grip: 0.96, lane: 0.45, steerGain: 1.7 },
    { vmax: 10.3, accel: 4.8, brake: 9.2, grip: 0.91, lane: -0.45, steerGain: 1.65 },
    { vmax: 9.8, accel: 4.6, brake: 8.9, grip: 0.86, lane: 0.1, steerGain: 1.6 },
  ],
  hart: [
    { vmax: 11.6, accel: 5.4, brake: 10, grip: 0.98, lane: 0.5, steerGain: 1.75 },
    { vmax: 11.2, accel: 5.2, brake: 9.8, grip: 0.94, lane: -0.5, steerGain: 1.7 },
    { vmax: 10.8, accel: 5.0, brake: 9.5, grip: 0.9, lane: 0.1, steerGain: 1.65 },
  ],
};

// v1.29: Autobahn-Gegner: 130–150 km/h Spitze auf der Außenfahrbahn (Spur 1), sauber in der Spur.
const AUTOBAHN_AI_STYLES: Record<RaceLevel, AiStyle[]> = {
  leicht: [
    { vmax: 39.5, accel: 6.2, brake: 9.5, grip: 0.94, lane: 0.45, steerGain: 1.7 },
    { vmax: 38.0, accel: 6.0, brake: 9.3, grip: 0.90, lane: -0.45, steerGain: 1.65 },
    { vmax: 36.5, accel: 5.8, brake: 9.0, grip: 0.86, lane: 0.1, steerGain: 1.6 },
  ],
  mittel: [
    { vmax: 41.7, accel: 6.8, brake: 10, grip: 0.98, lane: 0.45, steerGain: 1.75 },
    { vmax: 40.3, accel: 6.5, brake: 9.8, grip: 0.94, lane: -0.45, steerGain: 1.7 },
    { vmax: 38.9, accel: 6.2, brake: 9.5, grip: 0.90, lane: 0.1, steerGain: 1.65 },
  ],
  hart: [
    { vmax: 41.7, accel: 7.2, brake: 10.5, grip: 0.99, lane: 0.5, steerGain: 1.8 },
    { vmax: 41.0, accel: 6.9, brake: 10.2, grip: 0.95, lane: -0.5, steerGain: 1.75 },
    { vmax: 40.0, accel: 6.6, brake: 10, grip: 0.91, lane: 0.1, steerGain: 1.7 },
  ],
};

const AI_STYLES: Record<RaceLevel, AiStyle[]> = {
  // v1.7: gedrosselte Gegner. Leicht ist mit dem Startwagen schlagbar,
  // mittel und hart verlangen saubere Linien und Tempo.
  // v1.16: leicht etwas langsamer und mit sauberer Linie (rund 10 % weniger Tempo),
  // damit ein guter Lauf mit Tastatur gewinnbar ist, ohne langweilig zu werden.
  leicht: [
    { vmax: 7.0, accel: 3.4, brake: 7.5, grip: 0.88, lane: 0.42, steerGain: 1.25 },
    { vmax: 6.6, accel: 3.2, brake: 7.2, grip: 0.84, lane: -0.42, steerGain: 1.2 },
    { vmax: 6.2, accel: 3.0, brake: 6.8, grip: 0.8, lane: 0.08, steerGain: 1.15 },
  ],
  // v1.20: mittel wieder auf das alte Tempo angehoben (10,0/9,5/9,0 m/s).
  mittel: [
    { vmax: 10.0, accel: 5.2, brake: 10, grip: 0.96, lane: 0.6, steerGain: 1.6 },
    { vmax: 9.5, accel: 5.0, brake: 9.5, grip: 0.91, lane: -0.6, steerGain: 1.55 },
    { vmax: 9.0, accel: 4.8, brake: 9, grip: 0.86, lane: 0.1, steerGain: 1.5 },
  ],
  // v1.20: harte Gegner fahren jetzt bis 18,0 m/s, damit das Stadtrennen ein echter Kampf wird.
  hart: [
    { vmax: 18.0, accel: 8.2, brake: 12, grip: 0.99, lane: 0.7, steerGain: 1.7 },
    { vmax: 17.5, accel: 7.9, brake: 11.5, grip: 0.94, lane: -0.7, steerGain: 1.65 },
    { vmax: 17.0, accel: 7.6, brake: 11, grip: 0.89, lane: 0.1, steerGain: 1.6 },
  ],
};

export interface AiRacer {
  index: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  steer: number;
  throttle: number;
  brake: number;
  lateral: number;
  targetLateral: number;
  s: number;
  lap: number;
  finished: boolean;
  finishTime: number | null;
  style: AiStyle;
}

export interface RaceStanding {
  /** 0..2 = Gegner, 3 = Spieler. */
  index: number;
  isPlayer: boolean;
  place: number;
  progress: number;
  lap: number;
  s: number;
  finished: boolean;
  finishTime: number | null;
}

export interface RaceResult {
  place: number;
  timeUsed: number;
  stars: number;
  total: number;
  /** v1.27: Zielreihenfolge (Gegner 0..2, Spieler 3) für die Meisterschaftstabelle. */
  order: number[];
}

export interface RaceHud {
  routeId: RaceRouteId;
  routeName: string;
  phase: RacePhase;
  countdown: number;
  go: number;
  elapsed: number;
  lap: number;
  laps: number;
  place: number;
  total: number;
  /** Abstand in Metern zum Gegner direkt vor dem Spieler (null = Spieler führt). */
  gapAhead: number | null;
  finished: boolean;
  result: RaceResult | null;
}

export interface RaceStartConfig {
  routeId: RaceRouteId;
  laps: number;
  level: RaceLevel;
}

const AI_COUNT = 3;

/**
 * Ein laufendes Rennen: Countdown (3-2-1-Start), drei Gegner mit eigener
 * Fahrphysik und der Spieler, dessen Position von außen gemeldet wird.
 */
export class RaceSession {
  route: RaceRoute | null = null;
  /** Zaehler: wie oft ein Gegner an der Wandgeometrie gebremst und zurueckgeholt wurde (v1.7). */
  wallCorrections = 0;
  laps = 2;
  level: RaceLevel = 'leicht';
  phase: RacePhase = 'countdown';
  countdown = 0;
  go = 0;
  elapsed = 0;
  racers: AiRacer[] = [];
  playerS = 0;
  playerLap = 0;
  playerLateral = 0;
  playerProgress = 0;
  playerFinished = false;
  playerFinishTime: number | null = null;
  result: RaceResult | null = null;
  private lastRawS = 0;
  private lastPlayerX = 0;
  private lastPlayerZ = 0;

  start(config: RaceStartConfig): void {
    const route = getRaceRoute(config.routeId);
    this.route = route;
    this.laps = Math.max(1, config.laps);
    this.level = config.level;
    this.phase = 'countdown';
    this.countdown = 3;
    this.go = 0;
    this.elapsed = 0;
    this.playerLap = 0;
    this.playerFinished = false;
    this.playerFinishTime = null;
    this.result = null;
    const grid = raceGrid(route);
    const playerSlot = grid[PLAYER_GRID_SLOT]!;
    this.playerS = playerSlot.s;
    this.lastRawS = ((playerSlot.s % route.length) + route.length) % route.length;
    this.playerLateral = playerSlot.lateral;
    this.playerProgress = playerSlot.s;
    this.lastPlayerX = playerSlot.x;
    this.lastPlayerZ = playerSlot.z;
    const styles = route.id === 'berg' ? BERG_AI_STYLES[config.level] : route.id === 'autobahn' ? AUTOBAHN_AI_STYLES[config.level] : AI_STYLES[config.level];
    this.racers = [];
    for (let i = 0; i < AI_COUNT; i += 1) {
      const slot = grid[i]!;
      const style = { ...styles[i]!, lane: Math.max(-route.maxLat, Math.min(route.maxLat, styles[i]!.lane)) };
      this.racers.push({
        index: i,
        x: slot.x,
        z: slot.z,
        yaw: slot.yaw,
        speed: 0,
        steer: 0,
        throttle: 0,
        brake: 0,
        lateral: slot.lateral,
        targetLateral: slot.lateral,
        s: slot.s,
        lap: 0,
        finished: false,
        finishTime: null,
        style,
      });
    }
  }

  private wrapS(s: number): number {
    const len = this.route!.length;
    return ((s % len) + len) % len;
  }

  private aiProgress(r: AiRacer): number {
    return r.lap * this.route!.length + r.s;
  }

  standings(): RaceStanding[] {
    const route = this.route!;
    const list: Array<Omit<RaceStanding, 'place'>> = this.racers.map((r) => ({
      index: r.index,
      isPlayer: false,
      progress: this.aiProgress(r),
      lap: r.lap,
      s: r.s,
      finished: r.finished,
      finishTime: r.finishTime,
    }));
    list.push({
      index: AI_COUNT,
      isPlayer: true,
      progress: this.playerLap * route.length + this.playerS,
      lap: this.playerLap,
      s: this.playerS,
      finished: this.playerFinished,
      finishTime: this.playerFinishTime,
    });
    list.sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    return list.map((entry, i) => ({ ...entry, place: i + 1 }));
  }

  playerPlace(): number {
    return this.standings().find((s) => s.isPlayer)?.place ?? 4;
  }

  hud(): RaceHud | null {
    if (!this.route) return null;
    const table = this.standings();
    const me = table.find((s) => s.isPlayer)!;
    const ahead = table[me.place - 2];
    const gapAhead = ahead ? Math.max(0, ahead.progress - me.progress) : null;
    return {
      routeId: this.route.id,
      routeName: this.route.name,
      phase: this.phase,
      countdown: this.countdown,
      go: this.go,
      elapsed: this.elapsed,
      lap: Math.min(this.laps, Math.max(1, me.lap + 1)),
      laps: this.laps,
      place: me.place,
      total: AI_COUNT + 1,
      gapAhead,
      finished: this.playerFinished,
      result: this.result,
    };
  }

  /** Ergebnis abholen (einmal) für die Auswertung. */
  takeResult(): RaceResult | null {
    if (this.phase !== 'finished' || !this.result) return null;
    const r = this.result;
    this.result = null;
    return r;
  }

  private finishPlayer(): void {
    const route = this.route!;
    this.playerFinished = true;
    this.playerFinishTime = this.elapsed;
    this.phase = 'finished';
    const place = this.playerPlace();
    const order = this.standings().map((entry) => entry.index);
    this.result = {
      place,
      timeUsed: this.elapsed,
      stars: starsForRacePlace(place),
      total: AI_COUNT + 1,
      order,
    };
    // Restliche Gegner für die Endwertung hinter dem Spieler einsortieren.
    for (const r of this.racers) {
      if (!r.finished) r.finished = false;
    }
    void route;
  }

  /**
   * Ein Bild weiterrechnen. Der Spieler meldet seine Physik-Position.
   * Gibt 'start' zurück, wenn der Countdown gerade auf Start springt.
   */
  update(dt: number, player: { x: number; z: number; yaw: number; speed: number }, isBlocked?: (x: number, z: number) => boolean): 'start' | null {
    const route = this.route;
    if (!route) return null;
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.phase = 'running';
        this.go = 1.1;
        this.elapsed = 0;
        return 'start';
      }
      return null;
    }
    if (this.phase !== 'running') {
      if (this.go > 0) this.go = Math.max(0, this.go - dt);
      return null;
    }
    this.elapsed += dt;
    if (this.go > 0) this.go = Math.max(0, this.go - dt);

    // Spieler: Fortschritt und Runde aus der Position auf der Strecke.
    const proj = projectOnRoute(route, player.x, player.z);
    const raw = proj.s;
    let delta = raw - this.lastRawS;
    const half = route.length / 2;
    if (delta < -half) delta += route.length;
    if (delta > half) delta -= route.length;
    this.lastRawS = raw;
    this.playerS += delta;
    this.playerLateral = proj.lateral;
    this.lastPlayerX = player.x;
    this.lastPlayerZ = player.z;
    if (this.playerS >= route.length) {
      this.playerS -= route.length;
      this.playerLap += 1;
      if (this.playerLap >= this.laps) {
        this.playerProgress = this.laps * route.length;
        this.finishPlayer();
        return null;
      }
    }
    this.playerProgress = this.playerLap * route.length + this.playerS;

    // Gegner fahren mit eigener Physik.
    for (const r of this.racers) this.stepAi(r, dt, route, isBlocked);
    return null;
  }

  /** Kollision Spieler/Gegner: schiebt beide auseinander und bremst den Gegner leicht. */
  resolveCollisions(player: { x: number; z: number }, isBlocked?: (x: number, z: number) => boolean): boolean {
    if (!this.route || this.phase === 'idle' as RacePhase) return false;
    let touched = false;
    for (const r of this.racers) {
      const dx = player.x - r.x;
      const dz = player.z - r.z;
      const d = Math.hypot(dx, dz);
      const minD = 3.15;
      if (d > 0.001 && d < minD) {
        const push = (minD - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        // v1.16: Spieler nie in eine Wand schieben (sonst klebt er dort fest).
        const px = player.x + nx * push;
        const pz = player.z + nz * push;
        if (!isBlocked || !isBlocked(px, pz)) {
          player.x = px;
          player.z = pz;
        }
        const rx = r.x - nx * push;
        const rz = r.z - nz * push;
        if (!isBlocked || !isBlocked(rx, rz)) {
          r.x = rx;
          r.z = rz;
        }
        r.speed *= 0.94;
        touched = true;
      }
    }
    return touched;
  }

  private stepAi(r: AiRacer, dt: number, route: RaceRoute, isBlocked?: (x: number, z: number) => boolean): void {
    const len = route.length;
    const style = r.style;
    // Nächster Punkt auf der Strecke (für Runde und Abstand).
    const proj = projectOnRoute(route, r.x, r.z);
    let delta = proj.s - this.wrapS(r.s);
    const half = len / 2;
    if (delta < -half) delta += len;
    if (delta > half) delta -= len;
    r.s += delta;
    r.lateral = proj.lateral;
    if (r.s >= len) {
      r.s -= len;
      r.lap += 1;
      if (!r.finished && r.lap >= this.laps) {
        r.finished = true;
        r.finishTime = this.elapsed;
      } else if (r.finished) {
        r.lap = this.laps;
      }
    }
    if (r.finished) {
      // Ausgerollt am Rand, damit das Ziel nicht blockiert.
      r.targetLateral = Math.max(-route.maxLat, Math.min(route.maxLat, style.lane >= 0 ? route.maxLat : -route.maxLat));
      r.speed = Math.max(0, r.speed - style.brake * dt * 0.6);
    }

    const myProgress = this.aiProgress(r);
    const myLat = r.lateral;
    let speedCap = style.vmax;

    // Andere Fahrer (Gegner + Spieler): überholen, seitlich ausweichen, nicht auffahren.
    type Other = { progress: number; lateral: number; speed: number };
    const others: Other[] = [];
    for (const o of this.racers) {
      if (o === r) continue;
      others.push({ progress: this.aiProgress(o), lateral: o.lateral, speed: o.speed });
    }
    // Spieler: Fortschritt aus Position auf der Strecke (auch leicht neben der Strecke).
    others.push({ progress: this.playerLap * len + this.playerS, lateral: this.playerLateral, speed: Math.max(0, 0) });
    for (const o of others) {
      const dsRaw = o.progress - myProgress;
      // Nur Fahrer auf gleicher Runde / direkt vor oder neben mir beachten.
      if (dsRaw < -6 || dsRaw > 22) continue;
      const latDiff = o.lateral - r.targetLateral;
      if (dsRaw > 0.8 && dsRaw < 16 && Math.abs(latDiff) < 2.3) {
        // Vor mir: auf die freie Seite wechseln und erst seitlich vorbei, dann Gas.
        const roomLeft = route.maxLat - o.lateral;
        const roomRight = route.maxLat + o.lateral;
        const side = roomLeft >= roomRight ? 1 : -1;
        r.targetLateral = Math.max(-route.maxLat, Math.min(route.maxLat, o.lateral + side * 2.15));
        if (dsRaw < 4.2 && Math.abs(latDiff) < 1.35) {
          speedCap = Math.min(speedCap, Math.max(4, o.speed - 0.5));
        }
      } else if (Math.abs(dsRaw) <= 3.2 && Math.abs(latDiff) < 1.6) {
        // Direkt neben mir: etwas zur Seite rücken.
        const side = myLat >= o.lateral ? 1 : -1;
        r.targetLateral = Math.max(-route.maxLat, Math.min(route.maxLat, o.lateral + side * 1.9));
      }
    }
    if (!r.finished && r.targetLateral === r.lateral) {
      // Zurück auf die eigene Spur, wenn niemand im Weg ist.
      const blocked = others.some((o) => {
        const d = o.progress - myProgress;
        return d > -4 && d < 12 && Math.abs(o.lateral - style.lane) < 2.1;
      });
      if (!blocked) r.targetLateral = Math.max(-route.maxLat, Math.min(route.maxLat, style.lane));
    }

    // Zielpunkt für die Lenkung: etwas voraus auf der Strecke, auf der Wunschspur.
    const speed = Math.max(0, r.speed);
    const lookahead = Math.min(11, 4.2 + speed * 0.34);
    const targetPose = routePoseAt(route, r.s + lookahead, r.targetLateral);
    const desired = Math.atan2(targetPose.x - r.x, targetPose.z - r.z);
    const err = wrapAngle(desired - r.yaw);
    // Fahrzeuglänge ~4,3 m: Lenkwinkel aus dem Pure-Pursuit-Verfahren.
    const wheelBase = 4.3;
    const wantSteer = Math.atan2(2 * wheelBase * Math.sin(err), Math.max(2, lookahead));
    const maxSteer = 0.62;
    const steerTarget = Math.max(-maxSteer, Math.min(maxSteer, wantSteer * style.steerGain));
    r.steer += (steerTarget - r.steer) * Math.min(1, dt * 8);

    // Zieltempo: Kurvengeschwindigkeit voraus, mit Bremsweg eingerechnet.
    let targetSpeed = r.finished ? Math.min(speedCap, 12) : speedCap;
    const checkFrom = 6;
    const checkTo = 46;
    for (let d = checkFrom; d <= checkTo; d += 4) {
      const probeS = this.wrapS(r.s + d);
      // Kurvengeschwindigkeit am nächsten Streckenpunkt (Index über Bogenlänge).
      let idx = Math.floor((probeS / len) * route.cornerSpeed.length);
      idx = Math.min(route.cornerSpeed.length - 1, Math.max(0, idx));
      const cs = route.cornerSpeed[idx]! * style.grip;
      const allowed = Math.sqrt(cs * cs + 2 * style.brake * Math.max(0, d - checkFrom));
      if (allowed < targetSpeed) targetSpeed = allowed;
    }
    targetSpeed = Math.max(3.5, targetSpeed);

    let accel = 0;
    if (speed < targetSpeed) {
      accel = Math.min(style.accel, (targetSpeed - speed) / Math.max(0.05, dt) + 0.5);
      r.throttle = 1;
      r.brake = 0;
    } else if (speed > targetSpeed + 0.3) {
      accel = -Math.min(style.brake, (speed - targetSpeed) / Math.max(0.05, dt));
      r.throttle = 0;
      r.brake = Math.min(1, (speed - targetSpeed) / 6);
    } else {
      // Konstante Geschwindigkeit halten.
      accel = (targetSpeed - speed) / Math.max(0.05, dt);
      r.throttle = accel >= 0 ? 0.4 : 0;
      r.brake = accel < 0 ? 0.3 : 0;
    }
    const nextSpeed = Math.max(0, Math.min(style.vmax, speed + accel * dt));
    // Lenkung wirkt nur mit Geschwindigkeit (Stand: kein Drehen auf der Stelle).
    const yawRate = (nextSpeed / wheelBase) * Math.tan(r.steer);
    r.yaw = wrapAngle(r.yaw + Math.max(-2.8, Math.min(2.8, yawRate)) * dt);
    r.speed = nextSpeed;
    const nx = r.x + Math.sin(r.yaw) * nextSpeed * dt;
    const nz = r.z + Math.cos(r.yaw) * nextSpeed * dt;
    // Wandkollision (v1.7): nicht nur auf der Streckenlinie bleiben, sondern gegen die echte Wandgeometrie pruefen.
    if (isBlocked && isBlocked(nx, nz)) {
      this.wallCorrections += 1;
      r.targetLateral = Math.max(-route.maxLat, Math.min(route.maxLat, r.lateral * 0.25));
      const safe = routePoseAt(route, r.s, r.targetLateral);
      r.x = safe.x;
      r.z = safe.z;
      r.yaw = safe.yaw;
      r.speed = Math.max(0, nextSpeed * 0.45);
      return;
    }
    r.x = nx;
    r.z = nz;
  }
}
