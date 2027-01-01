/**
 * Vollgas v1.9: Autobahnring um die Stadt, Anschlussstellen und Autobahn-Verkehr.
 * Reine Rechenlogik (kein Three.js), damit Strecke, Verkehr, Karte und Tests dieselben Daten nutzen.
 */

export const HW_RADIUS = 760;
export const HW_LANE_W = 3.5;
export const HW_LANES = 3;
export const HW_SHOULDER = 3.8; // v1.16: mehr Platz zwischen Spur 0 und Außenrand
/** Breite einer Richtungsfahrbahn (3 Spuren + Standstreifen). */
export const HW_HALF = HW_LANES * HW_LANE_W + HW_SHOULDER; // v1.16: 14.3 m
/** Abstand der beiden Fahrbahninnenkanten von der Ringmitte (Mittelstreifen dazwischen). */
export const HW_MEDIAN_HALF = 1.6;
export const HW_MEDIAN_GAP = HW_MEDIAN_HALF * 2;

export type HighwayDir = 'outer' | 'inner';
export const HW_DIRS: readonly HighwayDir[] = ['outer', 'inner'];

/** Radiale Lage der Fahrbahnränder. */
export function carriagewayRange(dir: HighwayDir): { inner: number; outer: number } {
  if (dir === 'outer') return { inner: HW_RADIUS + HW_MEDIAN_HALF, outer: HW_RADIUS + HW_MEDIAN_HALF + HW_HALF };
  return { inner: HW_RADIUS - HW_MEDIAN_HALF - HW_HALF, outer: HW_RADIUS - HW_MEDIAN_HALF };
}

/** Radiale Mitte einer Spur: 0 = rechte (langsame) Spur, 2 = linke (schnelle) Spur. */
export function laneRadius(dir: HighwayDir, lane: number): number {
  const l = Math.max(0, Math.min(HW_LANES - 1, Math.floor(lane)));
  if (dir === 'outer') return HW_RADIUS + HW_MEDIAN_HALF + HW_HALF - HW_SHOULDER - HW_LANE_W * (l + 0.5);
  return HW_RADIUS - HW_MEDIAN_HALF - HW_HALF + HW_SHOULDER + HW_LANE_W * (l + 0.5);
}

export function hwLength(): number {
  return Math.PI * 2 * HW_RADIUS;
}

/** Punkt auf der Autobahn bei Bogenlänge s (0..L) und radialer Lage. */
export function hwPoint(s: number, radial: number): { x: number; z: number; theta: number; tx: number; tz: number; nx: number; nz: number } {
  const theta = s / HW_RADIUS;
  const c = Math.cos(theta);
  const sn = Math.sin(theta);
  // Innere Fahrbahn fährt gegen die Ringrichtung.
  return { x: c * radial, z: sn * radial, theta, tx: -sn, tz: c, nx: c, nz: sn };
}

export interface HighwayHit {
  dir: HighwayDir;
  /** Abstand zum radialen Mittelpunkt der Fahrbahn (0 = in der Mitte). */
  radial: number;
  /** Spur 0..2 (0 langsam, 2 schnell), grob nach Abstand zur Spurenmitte. */
  lane: number;
  /** Bogenlänge in Fahrtrichtung (0..L). */
  s: number;
}

/** Liegt der Punkt auf einer Autobahnfahrbahn? */
export function highwayHit(x: number, z: number): HighwayHit | null {
  const r = Math.hypot(x, z);
  const a = Math.atan2(z, x);
  for (const dir of HW_DIRS) {
    const range = carriagewayRange(dir);
    if (r < range.inner - 0.25 || r > range.outer + 0.25) continue;
    const theta = a < 0 ? a + Math.PI * 2 : a;
    let s = theta * HW_RADIUS;
    if (dir === 'inner') s = (Math.PI * 2 - theta) * HW_RADIUS;
    s = ((s % hwLength()) + hwLength()) % hwLength();
    let lane = 0;
    let best = Infinity;
    for (let l = 0; l < HW_LANES; l += 1) {
      const d = Math.abs(r - laneRadius(dir, l));
      if (d < best) {
        best = d;
        lane = l;
      }
    }
    return { dir, radial: r, lane, s };
  }
  return null;
}

export function onHighway(x: number, z: number): boolean {
  return highwayHit(x, z) !== null;
}

/** Zurücksetzen auf der Autobahn: langsame Spur der passenden Richtung, geradeaus. */
export function highwayRespawnPose(x: number, z: number): { x: number; z: number; yaw: number } | null {
  const hit = highwayHit(x, z);
  if (!hit) return null;
  const r = laneRadius(hit.dir, hit.lane);
  const p = hwPoint(hit.s, r);
  const tx = hit.dir === 'outer' ? -p.nz : p.nz;
  const tz = hit.dir === 'outer' ? p.nx : -p.nx;
  return { x: p.x, z: p.z, yaw: Math.atan2(tx, tz) };
}

// ---------- Anschlussstellen: Zubringer und Rampen ----------

export interface HwRoadPath {
  id: string;
  /** 'connector' = Zubringer von der Stadt zur Gabelung, 'ramp' = Auffahrt/Abfahrt. */
  kind: 'connector' | 'ramp';
  interchange: string;
  dir?: HighwayDir;
  /** 'entry' = Auffahrt (Stadt -> Autobahn), 'exit' = Abfahrt (Autobahn -> Stadt). */
  slip?: 'entry' | 'exit';
  width: number;
  points: Array<{ x: number; z: number }>;
  length: number;
}

const bezier = (p0: [number, number], c1: [number, number], c2: [number, number], p3: [number, number], n = 22): Array<{ x: number; z: number }> => {
  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    const u = 1 - t;
    out.push({
      x: u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0],
      z: u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1],
    });
  }
  return out;
};

const polyLength = (pts: Array<{ x: number; z: number }>): number => {
  let sum = 0;
  for (let i = 1; i < pts.length; i += 1) sum += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
  return sum;
};

const makePath = (
  id: string,
  kind: HwRoadPath['kind'],
  interchange: string,
  width: number,
  points: Array<{ x: number; z: number }>,
  dir?: HighwayDir,
  slip?: HwRoadPath['slip'],
): HwRoadPath => ({ id, kind, interchange, dir, slip, width, points, length: polyLength(points) });

interface InterchangeDef {
  name: string;
  theta: number;
  connector: Array<[number, number]>;
}

/**
 * Zwei Anschlussstellen: Ost (Hafen/Südost) und West (Altstadt).
 * Die Gabelung liegt vor dem Ring; je Fahrtrichtung gibt es eine Auffahrt und eine Abfahrt.
 */
const INTERCHANGES: InterchangeDef[] = [
  { name: 'ost', theta: 0.55, connector: [[322, 172], [326, 238], [372, 282], [478, 292]] },
  { name: 'west', theta: Math.PI, connector: [[-370, 18], [-430, 14], [-520, 8], [-600, 0]] },
];

function buildRoads(): HwRoadPath[] {
  const roads: HwRoadPath[] = [];
  for (const ic of INTERCHANGES) {
    const conn = ic.connector.map(([x, z]) => ({ x, z }));
    roads.push(makePath(`${ic.name}-zubringer`, 'connector', ic.name, 8.6, conn));
    const fork = conn[conn.length - 1]!;
    // Je Richtung: Auffahrt etwas hinter, Abfahrt etwas vor der Gabelung.
    for (const dir of HW_DIRS) {
      const sign = dir === 'outer' ? 1 : -1;
      for (const slip of ['entry', 'exit'] as const) {
        // Auffahrt mündet in Fahrtrichtung (spitzer Winkel), Abfahrt zweigt in Fahrtrichtung ab.
        const thetaM = ic.theta + sign * (slip === 'entry' ? 0.11 : -0.11); // v1.16: längerer, breiterer Ein-/Ausfaden
        const rad = dir === 'outer' ? laneRadius('outer', 0) : laneRadius('inner', 0);
        // Bogenlänge passend zur Ringrichtung.
        let sM = thetaM * HW_RADIUS;
        if (dir === 'inner') sM = (Math.PI * 2 - thetaM) * HW_RADIUS;
        const p = hwPoint(sM, rad);
        const M: [number, number] = [p.x, p.z];
        const T: [number, number] = dir === 'outer' ? [-Math.sin(thetaM), Math.cos(thetaM)] : [Math.sin(thetaM), -Math.cos(thetaM)];
        const d = Math.hypot(M[0] - fork.x, M[1] - fork.z);
        const ux = (M[0] - fork.x) / d;
        const uz = (M[1] - fork.z) / d;
        const c1: [number, number] = [fork.x + ux * d * 0.38, fork.z + uz * d * 0.38];
        const c2: [number, number] = [M[0] - T[0] * Math.min(130, d * 0.5), M[1] - T[1] * Math.min(130, d * 0.5)];
        const pts = bezier([fork.x, fork.z], c1, c2, M, 24);
        roads.push(makePath(`${ic.name}-${dir}-${slip}`, 'ramp', ic.name, 7.6, pts, dir, slip));
      }
    }
  }
  return roads;
}

export const HW_ROADS: readonly HwRoadPath[] = buildRoads();

/** v1.29: Leitplanken-Grenze der Außenfahrbahn für Autobahn-Rennen (Fahrzeugmitte). */
export function highwayRaceBlocked(x: number, z: number): boolean {
  const r = Math.hypot(x, z);
  const range = carriagewayRange('outer');
  return r < range.inner + 0.6 || r > range.outer - 0.6;
}

/** Abstand eines Punktes zu einer Polylinie und die lokale Breite. */
export function distanceToPath(x: number, z: number, path: HwRoadPath): { dist: number; along: number } {
  let best = Infinity;
  let bestAlong = 0;
  let acc = 0;
  for (let i = 1; i < path.points.length; i += 1) {
    const a = path.points[i - 1]!;
    const b = path.points[i]!;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz || 1;
    const len = Math.sqrt(lenSq);
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq));
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) {
      best = d;
      bestAlong = acc + len * t;
    }
    acc += len;
  }
  return { dist: best, along: bestAlong };
}

/** Liegt der Punkt auf Zubringer oder Rampe (Asphalt)? */
export function onHighwayLink(x: number, z: number): HwRoadPath | null {
  // Grobe Vorfilter: nur außerhalb der Stadt (r > 300) prüfen.
  const r = Math.hypot(x, z);
  if (r < 250 || r > HW_RADIUS + 60) return null;
  for (const road of HW_ROADS) {
    if (distanceToPath(x, z, road).dist <= road.width * 0.5 + 0.2) return road;
  }
  return null;
}

/** Startplatz auf einer Rampe/Zubringer (für Dev-Spawns und Tests). */
export function linkPose(path: HwRoadPath, along = 0): { x: number; z: number; yaw: number } {
  let remaining = Math.max(0, Math.min(path.length, along));
  for (let i = 1; i < path.points.length; i += 1) {
    const a = path.points[i - 1]!;
    const b = path.points[i]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (remaining <= len || i === path.points.length - 1) {
      const t = len > 0 ? Math.min(1, remaining / len) : 0;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
    }
    remaining -= len;
  }
  const a = path.points[path.points.length - 2]!;
  const b = path.points[path.points.length - 1]!;
  return { x: b.x, z: b.z, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
}

// ---------- Autobahn-Verkehr ----------

export interface HwBot {
  id: number;
  /** v1.29: Im Autobahn-Rennen nur die Bots auf aktiven Spuren zeichnen und rechnen. */
  active: boolean;
  dir: HighwayDir;
  /** Bogenlänge in Fahrtrichtung. */
  s: number;
  lane: number;
  /** Spurwechsel-Ziel und Fortschritt 0..1. */
  fromLane: number;
  targetLane: number;
  mix: number;
  speed: number;
  desired: number;
  color: number;
  variant: number;
}

export interface HwBotPose {
  x: number;
  z: number;
  yaw: number;
  speed: number;
}

export const HW_BOT_SPECS: ReadonlyArray<{ dir: HighwayDir; lane: number; s: number; speed: number; color: number; variant: number }> = [
  { dir: 'outer', lane: 0, s: 60, speed: 112, color: 0x8a8d88, variant: 0 },
  { dir: 'outer', lane: 0, s: 100, speed: 124, color: 0x1c1f1e, variant: 2 },
  { dir: 'outer', lane: 1, s: 240, speed: 118, color: 0xd8d6cf, variant: 1 },
  { dir: 'outer', lane: 2, s: 520, speed: 128, color: 0x24384a, variant: 0 },
  { dir: 'outer', lane: 1, s: 900, speed: 115, color: 0x6e7072, variant: 2 },
  { dir: 'outer', lane: 0, s: 1300, speed: 110, color: 0x2c3f33, variant: 1 },
  { dir: 'outer', lane: 2, s: 1900, speed: 126, color: 0x5a2c2c, variant: 0 },
  { dir: 'inner', lane: 0, s: 300, speed: 113, color: 0x9a9b95, variant: 0 },
  { dir: 'inner', lane: 0, s: 340, speed: 125, color: 0x2a2f2e, variant: 1 },
  { dir: 'inner', lane: 1, s: 620, speed: 120, color: 0xd0c9b8, variant: 2 },
  { dir: 'inner', lane: 2, s: 1080, speed: 128, color: 0x33444f, variant: 0 },
  { dir: 'inner', lane: 1, s: 1660, speed: 117, color: 0x777b76, variant: 1 },
];

const HW_IDM = { a: 1.5, b: 2.2, T: 1.4, s0: 6 };
const HW_MIN_SPEED = 110 / 3.6;
const HW_MAX_SPEED = 130 / 3.6;

function wrapS(s: number): number {
  const L = hwLength();
  return ((s % L) + L) % L;
}

function ahead(dir: HighwayDir, sA: number, sB: number): number {
  const L = hwLength();
  return dir === 'outer' ? wrapS(sB - sA) : wrapS(sA - sB);
}

export class HighwayTraffic {
  readonly bots: HwBot[] = [];
  private laneTimer = 0;

  private raceMode = false;

  constructor() {
    HW_BOT_SPECS.forEach((spec, id) => {
      this.bots.push({
        id,
        active: true,
        dir: spec.dir,
        s: wrapS(spec.s),
        lane: spec.lane,
        fromLane: spec.lane,
        targetLane: spec.lane,
        mix: 1,
        speed: spec.speed / 3.6,
        desired: spec.speed / 3.6,
        color: spec.color,
        variant: spec.variant,
      });
    });
  }

  /**
   * v1.29: Rennmodus auf der Außenfahrbahn. Auf der Rennrichtung bleiben nur zwei Bots
   * (rechte Spur 0, ruhiges Tempo 90 km/h), alle anderen sind aus; die Gegenrichtung
   * fährt unverändert weiter.
   */
  setRaceMode(on: boolean): void {
    this.raceMode = on;
    for (const bot of this.bots) {
      const spec = HW_BOT_SPECS[bot.id]!;
      if (bot.dir === 'inner') {
        bot.active = true;
        continue;
      }
      if (on) {
        bot.active = bot.id === 0 || bot.id === 5;
        if (bot.active) {
          bot.lane = 0;
          bot.fromLane = 0;
          bot.targetLane = 0;
          bot.mix = 1;
          bot.desired = 90 / 3.6;
          bot.speed = Math.min(bot.speed, bot.desired);
        }
      } else {
        bot.active = true;
        bot.lane = spec.lane;
        bot.fromLane = spec.lane;
        bot.targetLane = spec.lane;
        bot.mix = 1;
        bot.desired = spec.speed / 3.6;
      }
    }
  }

  /** Aktuelle radiale Lage eines Fahrzeugs (während eines Spurwechsels weich überblendet). */
  radial(bot: HwBot): number {
    const a = laneRadius(bot.dir, bot.fromLane);
    const b = laneRadius(bot.dir, bot.targetLane);
    return a + (b - a) * bot.mix;
  }

  pose(bot: HwBot): HwBotPose {
    const r = this.radial(bot);
    const theta = bot.dir === 'outer' ? bot.s / HW_RADIUS : Math.PI * 2 - bot.s / HW_RADIUS;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const tx = bot.dir === 'outer' ? -Math.sin(theta) : Math.sin(theta);
    const tz = bot.dir === 'outer' ? Math.cos(theta) : -Math.cos(theta);
    return { x, z, yaw: Math.atan2(tx, tz), speed: bot.speed };
  }

  /** Ein Schritt: Folgen (IDM), Bremsen vor Langsameren, Spurwechsel zum Überholen, Weiterfahren. */
  update(dt: number): void {
    const step = Math.max(0, Math.min(0.1, dt));
    if (step <= 0) return;
    this.laneTimer -= step;
    const canCheckLane = this.laneTimer <= 0;
    if (canCheckLane) this.laneTimer = 0.7;

    for (const bot of this.bots) {
      if (!bot.active) continue;
      const L = hwLength();
      // Vorausfahrendes Fahrzeug in der eigenen (bzw. Ziel-)Spur.
      let gap = Infinity;
      let leadSpeed = bot.desired;
      const checkLane = bot.mix >= 1 ? bot.lane : bot.targetLane;
      for (const other of this.bots) {
        if (other === bot || !other.active || other.dir !== bot.dir) continue;
        const otherLane = other.mix >= 1 ? other.lane : other.targetLane;
        if (otherLane !== checkLane) continue;
        const d = ahead(bot.dir, bot.s, other.s);
        if (d > 0.1 && d < gap) {
          gap = d;
          leadSpeed = other.speed;
        }
      }
      // IDM.
      const v = bot.speed;
      const v0 = bot.desired;
      const free = 1 - Math.pow(v / Math.max(0.1, v0), 4);
      const sStar = HW_IDM.s0 + Math.max(0, v * HW_IDM.T + (v * (v - leadSpeed)) / (2 * Math.sqrt(HW_IDM.a * HW_IDM.b)));
      const follow = Number.isFinite(gap) ? Math.pow(sStar / Math.max(0.5, gap - 4.3), 2) : 0;
      const accel = HW_IDM.a * Math.max(-4.5, free - follow);
      bot.speed = Math.max(0, Math.min(HW_MAX_SPEED, v + accel * step));
      // Im freien Fluss nicht unter das Mindesttempo der Autobahn fallen.
      if (!Number.isFinite(gap) || gap > 120) bot.speed = Math.max(bot.speed, Math.min(v0, HW_MIN_SPEED) - 0.2);

      // Spurwechsel nur auf gerader Strecke und wenn die Nachbarspur frei ist.
      // v1.29: Im Rennmodus bleiben die Bots der Rennrichtung auf Spur 0 (rechts).
      const holdRight = this.raceMode && bot.dir === 'outer';
      if (!holdRight && canCheckLane && bot.mix >= 1 && Number.isFinite(gap) && gap < 70 && bot.speed > leadSpeed + 0.8) {
        const options = [bot.lane + 1, bot.lane - 1].filter((l) => l >= 0 && l < HW_LANES);
        // Bevorzugt links (schnellere Spur).
        options.sort((a, b) => b - a);
        for (const cand of options) {
          let safe = true;
          for (const other of this.bots) {
            if (other === bot || !other.active || other.dir !== bot.dir) continue;
            const otherLane = other.mix >= 1 ? other.lane : other.targetLane;
            if (otherLane !== cand) continue;
            const dAhead = ahead(bot.dir, bot.s, other.s);
            const dBehind = ahead(bot.dir, other.s, bot.s);
            if (dAhead < 45 || (dBehind < 28 && other.speed > bot.speed + 1)) {
              safe = false;
              break;
            }
          }
          if (safe) {
            bot.fromLane = bot.lane;
            bot.targetLane = cand;
            bot.mix = 0;
            break;
          }
        }
      }
      if (bot.mix < 1) {
        bot.mix = Math.min(1, bot.mix + step * 0.55);
        if (bot.mix >= 1) bot.lane = bot.targetLane;
      }
      bot.s = wrapS(bot.s + bot.speed * step);
      void L;
    }
  }
}
