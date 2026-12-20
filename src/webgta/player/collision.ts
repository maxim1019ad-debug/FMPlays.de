/**
 * Leichte, allokationsfreie Kollision für den Spieler zu Fuss.
 * Die Welt meldet ihre festen Hindernisse als AABBs (WorldBox) an.
 * Strahlentests (Kugeln, Kamera-Schutz) laufen direkt auf den AABBs – ohne THREE.Raycaster-Allokation.
 */
export interface WorldBox {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export function boxFromCenter(
  cx: number,
  cy: number,
  cz: number,
  width: number,
  height: number,
  depth: number,
): WorldBox {
  return {
    minX: cx - width / 2,
    maxX: cx + width / 2,
    minY: cy - height / 2,
    maxY: cy + height / 2,
    minZ: cz - depth / 2,
    maxZ: cz + depth / 2,
  };
}

/**
 * Strahl gegen AABB (Slab-Methode). Liefert den Eintrittsparameter t >= 0 oder Infinity.
 * Bei einem Startpunkt innerhalb der Box wird 0 geliefert.
 */
export function rayBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: WorldBox,
  maxT = Infinity,
): number {
  let tMin = 0;
  let tMax = maxT;

  if (dx !== 0) {
    const inv = 1 / dx;
    let t1 = (box.minX - ox) * inv;
    let t2 = (box.maxX - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return Infinity;
  } else if (ox < box.minX || ox > box.maxX) {
    return Infinity;
  }

  if (dy !== 0) {
    const inv = 1 / dy;
    let t1 = (box.minY - oy) * inv;
    let t2 = (box.maxY - oy) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return Infinity;
  } else if (oy < box.minY || oy > box.maxY) {
    return Infinity;
  }

  if (dz !== 0) {
    const inv = 1 / dz;
    let t1 = (box.minZ - oz) * inv;
    let t2 = (box.maxZ - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return Infinity;
  } else if (oz < box.minZ || oz > box.maxZ) {
    return Infinity;
  }

  return tMin <= maxT ? tMin : Infinity;
}

/** Nächster Wandtreffer eines Strahls gegen eine Liste von Boxen (Infinity, wenn frei). */
export function rayBoxes(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  boxes: readonly WorldBox[],
  maxT: number,
): number {
  let best = Infinity;
  for (let i = 0; i < boxes.length; i += 1) {
    const t = rayBox(ox, oy, oz, dx, dy, dz, boxes[i]!, maxT < best ? maxT : best);
    if (t < best) best = t;
  }
  return best;
}

export interface WallHit {
  /** Eintritt in die Box (Meter). */
  t: number;
  /** Wandstärke entlang des Strahls (Meter). */
  thickness: number;
  box: WorldBox;
}

/** Schnittintervall [tMin, tMax] eines Strahls mit einer Box (oder null). */
function rayBoxInterval(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: WorldBox,
  maxT: number,
): [number, number] | null {
  let tMin = 0;
  let tMax = maxT;
  const axes: Array<[o: number, d: number, min: number, max: number]> = [
    [ox, dx, box.minX, box.maxX],
    [oy, dy, box.minY, box.maxY],
    [oz, dz, box.minZ, box.maxZ],
  ];
  for (const [o, d, min, max] of axes) {
    if (d !== 0) {
      const inv = 1 / d;
      let t1 = (min - o) * inv;
      let t2 = (max - o) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return null;
    } else if (o < min || o > max) {
      return null;
    }
  }
  return [tMin, tMax];
}

/** Erste getroffene Wand eines Strahls samt Stärke entlang des Strahls. */
export function firstWallHit(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  boxes: readonly WorldBox[],
  maxT: number,
): WallHit | null {
  let best: WallHit | null = null;
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    const interval = rayBoxInterval(ox, oy, oz, dx, dy, dz, box, best ? best.t : maxT);
    if (!interval) continue;
    const [tMin, tMax] = interval;
    if (tMin >= (best ? best.t : maxT)) continue;
    best = { t: tMin, thickness: Math.max(0, tMax - tMin), box };
  }
  return best;
}

export interface WallPass {
  /** Wo der Schuss endet (Wand oder maxT). */
  hitT: number;
  /** Wand getroffen? */
  hitWall: boolean;
  /** Wand wurde durchschlagen (dünn genug + Durchschlag erlaubt). */
  penetrated: boolean;
}

/**
 * Wandprüfung mit Durchschlag: Nur Wände bis `maxThickness` Meter werden durchschlagen
 * (maxThickness <= 0 = kein Durchschlag). Danach zählt die nächste Wand als Ende.
 */
export function resolveWallPass(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  boxes: readonly WorldBox[],
  maxT: number,
  maxThickness: number,
): WallPass {
  const first = firstWallHit(ox, oy, oz, dx, dy, dz, boxes, maxT);
  if (!first) return { hitT: maxT, hitWall: false, penetrated: false };
  if (maxThickness <= 0 || first.thickness > maxThickness || first.thickness <= 0) {
    return { hitT: first.t, hitWall: true, penetrated: false };
  }
  // Hinter der Wand weitersuchen (die durchschlagene Box nicht noch einmal treffen).
  const exit = first.t + first.thickness + 0.01;
  const sx = ox + dx * exit;
  const sy = oy + dy * exit;
  const sz = oz + dz * exit;
  const restT = maxT - exit;
  if (restT <= 0) return { hitT: maxT, hitWall: false, penetrated: true };
  let nextT = Infinity;
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    if (box === first.box) continue;
    const t = rayBox(sx, sy, sz, dx, dy, dz, box, restT);
    if (t < nextT) nextT = t;
  }
  if (!Number.isFinite(nextT)) return { hitT: maxT, hitWall: false, penetrated: true };
  return { hitT: exit + nextT, hitWall: true, penetrated: true };
}

/** Sichtlinie zwischen zwei Punkten? Wahr, wenn keine Box dazwischen liegt. */
export function segmentBlocked(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  boxes: readonly WorldBox[],
  padding = 0.05,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-4) return false;
  const inv = 1 / dist;
  const hitT = rayBoxes(ax, ay, az, dx * inv, dy * inv, dz * inv, boxes, Math.max(dist - padding, 0));
  return Number.isFinite(hitT);
}

/**
 * Strahl gegen Kugel (Mittelpunkt + Radius, Richtung normalisiert).
 * Liefert den Eintrittsparameter t >= 0 oder Infinity.
 */
export function raySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
): number {
  const mx = ox - cx;
  const my = oy - cy;
  const mz = oz - cz;
  const b = mx * dx + my * dy + mz * dz;
  const c = mx * mx + my * my + mz * mz - radius * radius;
  if (c > 0 && b > 0) return Infinity;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t < 0 ? 0 : t;
}

export interface HorizontalMoveResult {
  x: number;
  z: number;
  blocked: boolean;
}

/**
 * Schiebt einen Spieler-Kreis (Radius r) aus allen vertikal überlappenden Boxen heraus.
 * Boxen, deren Oberkante höchstens `stepHeight` über den Füßen liegt, werden ignoriert
 * (Bordsteine/Gehwege kann man einfach hochlaufen). Mutiert `out` (keine Allokation).
 */
export function resolveHorizontal(
  posX: number,
  posY: number,
  posZ: number,
  radius: number,
  height: number,
  stepHeight: number,
  boxes: readonly WorldBox[],
  out: HorizontalMoveResult,
): HorizontalMoveResult {
  let x = posX;
  let z = posZ;
  let blocked = false;
  const feetY = posY;
  const headY = posY + height;
  const rSq = radius * radius;

  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    // Vertikale Überlappung prüfen; begehbare Stufen ignorieren.
    if (box.maxY <= feetY + stepHeight + 0.001) continue;
    if (box.minY >= headY) continue;

    const closestX = x < box.minX ? box.minX : x > box.maxX ? box.maxX : x;
    const closestZ = z < box.minZ ? box.minZ : z > box.maxZ ? box.maxZ : z;
    const dx = x - closestX;
    const dz = z - closestZ;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rSq) continue;

    blocked = true;
    if (d2 > 1e-8) {
      const dist = Math.sqrt(d2);
      const push = radius - dist;
      x += (dx / dist) * push;
      z += (dz / dist) * push;
    } else {
      // Mittelpunkt steckt in der Box: zur nächsten Seite herausschieben.
      const toMinX = x - box.minX;
      const toMaxX = box.maxX - x;
      const toMinZ = z - box.minZ;
      const toMaxZ = box.maxZ - z;
      const minPen = Math.min(toMinX, toMaxX, toMinZ, toMaxZ);
      if (minPen === toMinX) x = box.minX - radius;
      else if (minPen === toMaxX) x = box.maxX + radius;
      else if (minPen === toMinZ) z = box.minZ - radius;
      else z = box.maxZ + radius;
    }
  }

  out.x = x;
  out.z = z;
  out.blocked = blocked;
  return out;
}

/**
 * Prüft, ob ein Spieler-Kreis an (x, z) mit gegebener Fußhöhe und Körperhöhe frei steht
 * (keine vertikal überlappende Box). Begehbare Stufen bis stepHeight werden ignoriert.
 * Wird für Vault-Landepunkte und die Aufsteh-Prüfung beim Ducken genutzt.
 */
export function isCircleFree(
  x: number,
  z: number,
  feetY: number,
  height: number,
  radius: number,
  boxes: readonly WorldBox[],
  stepHeight: number,
): boolean {
  const headY = feetY + height;
  const rSq = radius * radius;
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    if (box.maxY <= feetY + stepHeight + 0.001) continue;
    if (box.minY >= headY) continue;
    const closestX = x < box.minX ? box.minX : x > box.maxX ? box.maxX : x;
    const closestZ = z < box.minZ ? box.minZ : z > box.maxZ ? box.maxZ : z;
    const dx = x - closestX;
    const dz = z - closestZ;
    if (dx * dx + dz * dz < rSq) return false;
  }
  return true;
}

/**
 * Bodenhöhe an (x, z): höchste Box-Oberkante, die der Spieler von seiner Fußhöhe aus
 * erreichen kann (Stufen bis stepHeight), sonst 0 (Straßenebene).
 */
export function findGroundY(
  x: number,
  z: number,
  feetY: number,
  radius: number,
  stepHeight: number,
  boxes: readonly WorldBox[],
): number {
  let ground = 0;
  const reach = feetY + stepHeight + 0.02;
  // Beim Fallen zählt auch der Boden unter den Füßen (nicht nur die Stufe darüber).
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    if (box.maxY > reach) continue;
    if (x + radius < box.minX || x - radius > box.maxX) continue;
    if (z + radius < box.minZ || z - radius > box.maxZ) continue;
    if (box.maxY > ground) ground = box.maxY;
  }
  return ground;
}

/** Einfacher Raycast gegen alle Boxen plus optionale Kugelziele (für Kamera-Schutz). */
export function rayBoxesAny(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  boxes: readonly WorldBox[],
  maxT: number,
): number {
  return rayBoxes(ox, oy, oz, dx, dy, dz, boxes, maxT);
}
