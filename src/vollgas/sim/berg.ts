/**
 * Vollgas v1.21: Bergstrecke im Nordwesten (Passstrasse mit Serpentinen, Tunnel und Aussichtspunkten).
 * Reine Daten und Hilfsfunktionen ohne Three.js, damit Physik, Rennen, Karte, Kollision und
 * Landschaft dieselbe Strecke, Hoehe und Sperren nutzen.
 */

export interface BergPoint {
  x: number;
  z: number;
  y: number;
  /** Bogenlaenge ab Start (Bruecke an der Landstrasse). */
  s: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  /** Steigung in Fahrtrichtung (positiv = bergauf). */
  grade: number;
}

export interface BergRoute {
  points: BergPoint[];
  length: number;
}

export interface BergNear {
  dist: number;
  s: number;
  lateral: number;
  x: number;
  z: number;
  y: number;
  tx: number;
  tz: number;
  index: number;
  grade: number;
}

/** Bruecke/Anschluss an die Landstrasse (Nordwest-Bogen der Stadtrunde). */
export const BERG_JUNCTION = { x: -169.6, z: -149.1, radius: 24 } as const;

/** Strassenbreite der Passstrasse (eine Fahrbahn, zwei Richtungen). */
export const BERG_ROAD_HALF = 4.6;

/** Bereich, in dem die Bergwelt Bäume, Felder und Zufallsobjekte der Ebene verdraengt. */
export const BERG_BOUNDS = { minX: -650, maxX: -120, minZ: -460, maxZ: -78 } as const;

/** Tunnel auf der Gipfelgeraden, exakt 120 m lang. */
export const BERG_TUNNEL = { x0: -455, x1: -335, z: -310, halfWidth: 4.9, height: 6.2, length: 120 } as const;

export interface BergLookout {
  id: string;
  name: string;
  /** Mitte der Parkbucht. */
  x: number;
  z: number;
  y: number;
  radius: number;
  /** Punkt auf der Fahrbahn, von dem die Bucht abgeht. */
  roadX: number;
  roadZ: number;
  yaw: number;
}

/** Zwei Aussichtspunkte mit Parkbucht, Gelaender und Bank. */
export const BERG_LOOKOUTS: readonly BergLookout[] = [
  { id: 'nordwand', name: 'Nordwand-Blick', x: -500, z: -301, y: 0, radius: 8.6, roadX: -500, roadZ: -310, yaw: 0 },
  { id: 'tal-blick', name: 'Tal-Blick', x: -300, z: -263, y: 0, radius: 8.6, roadX: -300, roadZ: -254, yaw: -Math.PI / 2 },
];

function buildRawPath(): Array<[number, number]> {
  const raw: Array<[number, number]> = [];
  const add = (x: number, z: number) => {
    const last = raw[raw.length - 1];
    if (!last || Math.hypot(last[0] - x, last[1] - z) > 0.05) raw.push([x, z]);
  };
  const line = (x1: number, z1: number, step = 3) => {
    const last = raw[raw.length - 1];
    if (!last) {
      add(x1, z1);
      return;
    }
    const dx = x1 - last[0];
    const dz = z1 - last[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return;
    const n = Math.max(1, Math.ceil(len / step));
    for (let i = 1; i <= n; i += 1) add(last[0] + (dx * i) / n, last[1] + (dz * i) / n);
  };
  const arc = (cx: number, cz: number, r: number, a0: number, a1: number) => {
    const delta = a1 - a0;
    const n = Math.max(6, Math.ceil((Math.abs(delta) * r) / 2.6));
    for (let i = 0; i <= n; i += 1) {
      const a = a0 + (delta * i) / n;
      add(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
    }
  };

  const { x: jx, z: jz } = BERG_JUNCTION;
  add(jx, jz);
  // Zufahrt von der Landstrasse nach Nordwesten, dann Basisgerade nach Westen.
  line(-188, -160);
  line(-212, -174);
  line(-240, -182);
  line(-270, -182);
  line(-300, -170);
  line(-540, -170);
  // Aufstieg: fuenf Kehren, Radius 14 m, jede Kehre versetzt 28 m nach Norden.
  arc(-540, -184, 14, Math.PI / 2, (3 * Math.PI) / 2);
  line(-465, -198);
  arc(-465, -212, 14, Math.PI / 2, -Math.PI / 2);
  line(-552, -226);
  arc(-552, -240, 14, Math.PI / 2, (3 * Math.PI) / 2);
  line(-452, -254);
  arc(-452, -268, 14, Math.PI / 2, -Math.PI / 2);
  line(-535, -282);
  arc(-535, -296, 14, Math.PI / 2, (3 * Math.PI) / 2);
  // Gipfelgerade nach Osten, mit dem 120-m-Tunnel zwischen x = -455 und x = -335.
  line(-300, -310);
  // Abstieg: vier Kehren, Radius 14 m, nach Osten versetzt.
  arc(-300, -296, 14, -Math.PI / 2, Math.PI / 2);
  line(-350, -282);
  arc(-350, -268, 14, -Math.PI / 2, (-3 * Math.PI) / 2);
  line(-255, -254);
  arc(-255, -240, 14, -Math.PI / 2, Math.PI / 2);
  line(-325, -226);
  arc(-325, -212, 14, -Math.PI / 2, (-3 * Math.PI) / 2);
  line(-255, -198);
  // Rueckfahrt zur Landstrasse.
  line(-225, -190);
  line(-198, -178);
  line(-180, -162);
  line(jx, jz);
  raw.pop();
  return raw;
}

const smooth = (t: number): number => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

function buildRoute(): BergRoute {
  const raw = buildRawPath();
  const n = raw.length;
  const seg: number[] = [];
  const sArr: number[] = [0];
  for (let i = 0; i < n; i += 1) {
    const a = raw[i]!;
    const b = raw[(i + 1) % n]!;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 0.001;
    seg.push(d);
    sArr.push(sArr[i]! + d);
  }
  const length = sArr[n]!;
  // Hoehenprofil: 0..47 % bergauf, 47..55 % Gipfelplateau, 55..100 % bergab.
  // Maximale Steigung rund 13 %.
  const summit = Math.max(55, Math.min(92, 0.13 * (length * 0.47) / 1.5));
  const elevation = (u: number): number => {
    if (u < 0.47) return summit * smooth(u / 0.47);
    if (u < 0.55) return summit;
    return summit * (1 - smooth((u - 0.55) / 0.45));
  };
  const points: BergPoint[] = [];
  for (let i = 0; i < n; i += 1) {
    const p = raw[i]!;
    const prev = raw[(i - 1 + n) % n]!;
    const next = raw[(i + 1) % n]!;
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    const s = sArr[i]!;
    points.push({
      x: p[0],
      z: p[1],
      y: elevation(s / length),
      s,
      tx,
      tz,
      nx: -tz,
      nz: tx,
      grade: 0,
    });
  }
  for (let i = 0; i < n; i += 1) {
    const prev = points[(i - 1 + n) % n]!;
    const next = points[(i + 1) % n]!;
    const a = points[i]!;
    let ds = next.s - prev.s;
    if (ds < 0) ds += length;
    const dy = next.y - prev.y;
    a.grade = ds > 0.01 ? dy / ds : 0;
  }
  return { points, length };
}

export const BERG_ROUTE: BergRoute = buildRoute();

/** Bogenlaenge eines Punktes auf der Route (fuer Tunnel, Aussichtspunkte und Tests). */
export function bergSNear(x: number, z: number): number {
  let best = Infinity;
  let bestS = 0;
  const pts = BERG_ROUTE.points;
  for (const p of pts) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) {
      best = d;
      bestS = p.s;
    }
  }
  return bestS;
}

const tunnelS0 = bergSNear(BERG_TUNNEL.x0, BERG_TUNNEL.z);
const tunnelS1 = bergSNear(BERG_TUNNEL.x1, BERG_TUNNEL.z);
export const BERG_TUNNEL_S = { start: Math.min(tunnelS0, tunnelS1), end: Math.max(tunnelS0, tunnelS1) } as const;

// Hoehen der Aussichtspunkte nach dem Routenbau nachtragen (reine Datenobjekte).
for (const l of BERG_LOOKOUTS) {
  (l as { y: number }).y = bergHeightAt(l.roadX, l.roadZ);
}

/** Naechster Punkt der Bergroute mit Abstand, Bogenlaenge, Querlage und Hoehe. */
export function bergNearest(x: number, z: number): BergNear {
  const pts = BERG_ROUTE.points;
  const n = pts.length;
  let best: BergNear | null = null;
  let bestD = Infinity;
  for (let i = 0; i < n; i += 1) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const d2 = abx * abx + abz * abz || 1;
    let t = ((x - a.x) * abx + (z - a.z) * abz) / d2;
    t = Math.max(0, Math.min(1, t));
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dx = x - px;
    const dz = z - pz;
    const dist = dx * dx + dz * dz;
    if (dist < bestD) {
      bestD = dist;
      const len = Math.sqrt(d2);
      const tx = abx / len;
      const tz = abz / len;
      const s = a.s + len * t;
      const u = s / BERG_ROUTE.length;
      const y = a.y + (b.y - a.y) * t;
      best = {
        dist: Math.sqrt(dist),
        s: u >= 1 ? s - BERG_ROUTE.length : s,
        lateral: dx * -tz + dz * tx,
        x: px,
        z: pz,
        y,
        tx,
        tz,
        index: i,
        grade: a.grade + (b.grade - a.grade) * t,
      };
    }
  }
  return best!;
}

/** Hoehe der Fahrbahn (oder des Gelaendes direkt an der Strecke); ausserhalb 0. */
export function bergHeightAt(x: number, z: number): number {
  const near = bergNearest(x, z);
  if (near.dist > 16) return 0;
  return near.y;
}

/** Steigung in Fahrtrichtung an einer Stelle (positiv = bergauf, 0 ausserhalb der Strecke). */
export function bergGradeAt(x: number, z: number, yaw: number): number {
  const near = bergNearest(x, z);
  if (near.dist > 14) return 0;
  const dir = Math.sin(yaw) * near.tx + Math.cos(yaw) * near.tz;
  return Math.max(-0.18, Math.min(0.18, near.grade * dir));
}

/** true, wenn der Punkt in einer Parkbucht der Aussichtspunkte liegt. */
export function inBergLookoutBay(x: number, z: number): boolean {
  for (const l of BERG_LOOKOUTS) {
    if (Math.hypot(x - l.x, z - l.z) <= l.radius) return true;
  }
  return false;
}

/** Untergrund der Bergstrecke: 'road' auf Fahrbahn und Parkbuchten, sonst null. */
export function bergSurfaceAt(x: number, z: number): 'road' | null {
  if (inBergLookoutBay(x, z)) return 'road';
  const near = bergNearest(x, z);
  if (near.dist <= BERG_ROAD_HALF) return 'road';
  return null;
}

/** Kollision: Felswaende, Gelaender und Tunnelwaende begrenzen die Fahrbahn auf 5,35 m Halbbreite. */
export function bergBlocked(x: number, z: number): boolean {
  // Anschluss an die Landstrasse bleibt offen, damit die Stadtrunde frei bleibt.
  if (Math.hypot(x - BERG_JUNCTION.x, z - BERG_JUNCTION.z) < BERG_JUNCTION.radius) return false;
  if (inBergLookoutBay(x, z)) return false;
  const near = bergNearest(x, z);
  if (near.dist > 9) return false;
  if (near.dist <= 5.35) return false;
  // In der Parkbucht-Verbindung nicht sperren.
  for (const l of BERG_LOOKOUTS) {
    if (Math.hypot(x - l.roadX, z - l.roadZ) < 12) return false;
  }
  return true;
}

/** Grober Bergbereich fuer Karte, Landscape-Reservierung und Tests. */
export function inBergReserved(x: number, z: number, margin = 0): boolean {
  return (
    x >= BERG_BOUNDS.minX - margin &&
    x <= BERG_BOUNDS.maxX + margin &&
    z >= BERG_BOUNDS.minZ - margin &&
    z <= BERG_BOUNDS.maxZ + margin
  );
}

/** Punkt auf der Bergroute bei Bogenlaenge s (auch negativ). */
export function bergPoseAt(s: number, lateral = 0): { x: number; z: number; y: number; yaw: number; tx: number; tz: number } {
  const pts = BERG_ROUTE.points;
  const n = pts.length;
  const len = BERG_ROUTE.length;
  const wrapped = ((s % len) + len) % len;
  let i = 0;
  while (i < n - 1 && pts[i + 1]!.s <= wrapped) i += 1;
  const a = pts[i]!;
  const b = pts[(i + 1) % n]!;
  let segLen = b.s - a.s;
  if (segLen <= 0) segLen += len;
  const d = Math.hypot(b.x - a.x, b.z - a.z) || 0.001;
  const t = segLen > 0 ? Math.max(0, Math.min(1, ((wrapped - a.s + len) % len) / segLen)) : 0;
  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;
  const y = a.y + (b.y - a.y) * t;
  const tx = (b.x - a.x) / d;
  const tz = (b.z - a.z) / d;
  return { x: x - tz * lateral, z: z + tx * lateral, y, yaw: Math.atan2(tx, tz), tx, tz };
}

/** Gelaendehoehe der Bergwelt fuer die Optik (Fels, Wiese, Wald); an der Landstrasse und Strecke ausgeschnitten. */
export function bergTerrainHeight(x: number, z: number): number {
  const near = bergNearest(x, z);
  const roadY = near.y;
  if (near.dist <= BERG_ROAD_HALF + 1.0) return roadY - 0.2;
  // Parkbuchten flach halten.
  for (const l of BERG_LOOKOUTS) {
    const d = Math.hypot(x - l.x, z - l.z);
    if (d <= l.radius + 1.6) return l.y - 0.16;
  }
  const rise = smooth((near.dist - 5.6) / 34) * (12 + 8 * Math.sin(x * 0.043 + z * 0.031));
  let h = roadY + rise;
  // Sanft zum ebenen Umland abfallen (sonst haette der Berg eine Wandkante).
  const edge = Math.min(
    smooth((x - BERG_BOUNDS.minX) / 55),
    smooth((BERG_BOUNDS.maxX - x) / 55),
    smooth((z - BERG_BOUNDS.minZ) / 55),
    smooth((BERG_BOUNDS.maxZ - z) / 55),
  );
  h *= edge;
  return h - 0.08 * (1 - edge);
}
