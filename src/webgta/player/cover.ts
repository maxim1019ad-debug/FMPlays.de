import type { WorldBox } from './collision';

/**
 * Reine Deckungslogik zu Fuss (ohne Three/DOM, testbar):
 * - Deckung an Waenden, Mauern, Containern/Kisten und (optional) Autos finden.
 * - Winkel- und Abstandsbedingungen fuer das Einleuchten in Deckung.
 * - Naechste Deckung in Bewegungsrichtung (Deckungswechsel per Sprint/Dash).
 * - Streuungsfaktoren fuer gezieltes und blindes Feuern aus der Deckung.
 */
export const COVER_TUNING = {
  /** Maximale Entfernung Spielermitte zur Deckungsflaeche (zusaetzlich zum Radius). */
  maxDistance: 1.05,
  /** Deckung muss mindestens so hoch ueber den Fuessen liegen. */
  minHeight: 0.8,
  /** Bis zu dieser Deckungshoehe gilt Deckung als niedrig (automatisch ducken). */
  lowHeight: 1.35,
  /** Minimaler Kosinus zwischen Blickrichtung und Richtung zur Deckung (ca. 81 Grad). */
  minFacingDot: 0.15,
  /** Seitlicher Versatz beim Anlehnen (Meter, visuell). */
  leanOffset: 0.28,
  /** Ausfahr-Versatz beim gezielten Feuern ueber die Deckung. */
  peekOffset: 0.22,
  /** Streuung blind aus der Deckung (Vielfaches). */
  blindSpreadMultiplier: 2.4,
  /** Streuung gezielt ueber die Deckung (Vielfaches, schlechter als frei). */
  aimedSpreadMultiplier: 1.35,
  /** Trefferchance feindlicher Schüsse auf den Spieler in Deckung (Vielfaches). */
  exposureAim: 0.6,
  exposureBlind: 0.3,
  /** Reichweite fuer Deckungswechsel per Sprint/Dash. */
  dashRange: 9,
  dashSpeed: 10,
  /** Ausdauerkosten fuer einen Deckungswechsel. */
  dashStaminaCost: 10,
  /** Seitliche Schiebegeschwindigkeit in Deckung. */
  slideSpeed: 2.6,
  /** Abstand des Spielerkreises zur Deckungsflaeche. */
  gap: 0.05,
};

export type CoverFireMode = 'none' | 'aim' | 'blind';

export interface CoverInfo {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  /** Flaeche senkrecht zu X oder Z. */
  axis: 'x' | 'z';
  /** 1 = Flaeche zeigt nach +Achse, -1 = nach -Achse (Normale zeigt zum Spieler). */
  sign: 1 | -1;
  /** Normale der Deckungsflaeche (zeigt vom Kasten zum Spieler). */
  normalX: number;
  normalZ: number;
  /** Tangente entlang der Deckung. */
  tangentX: number;
  tangentZ: number;
  /** Niedrige Deckung (Brustwehr, Auto, Kiste). */
  low: boolean;
  /** Abstand Spielermitte zur Flaeche (Meter). */
  distance: number;
}

export interface CoverContact {
  /** Punkt auf der Deckungsflaeche. */
  contactX: number;
  contactZ: number;
  normalX: number;
  normalZ: number;
  /** Liegt der Spieler noch innerhalb der Flaeche (nicht ueber die Kante)? */
  onFace: boolean;
  /** Senkrechter Abstand zur Flaeche (positiv = ausserhalb). */
  distance: number;
}

function copyBox(box: WorldBox, axis: 'x' | 'z', sign: 1 | -1, low: boolean, distance: number): CoverInfo {
  const normalX = axis === 'x' ? sign : 0;
  const normalZ = axis === 'z' ? sign : 0;
  // Tangente = Normale um 90 Grad gedreht.
  const tangentX = axis === 'x' ? 0 : -sign;
  const tangentZ = axis === 'x' ? sign : 0;
  return {
    minX: box.minX,
    maxX: box.maxX,
    minZ: box.minZ,
    maxZ: box.maxZ,
    maxY: box.maxY,
    axis,
    sign,
    normalX,
    normalZ,
    tangentX,
    tangentZ,
    low,
    distance,
  };
}

export function boxFromCover(cover: CoverInfo): WorldBox {
  return {
    minX: cover.minX,
    maxX: cover.maxX,
    minY: -1000,
    maxY: cover.maxY,
    minZ: cover.minZ,
    maxZ: cover.maxZ,
  };
}

/**
 * Sucht die naechste geeignete Deckung fuer einen Spieler an (px, pz, feetY).
 * `faceX/faceZ` ist die Blickrichtung (muss zur Deckung zeigen, Winkelbedingung).
 * Gibt null zurueck, wenn keine Flaeche nah genug und im Blickwinkel liegt.
 */
export function findCover(
  boxes: readonly WorldBox[],
  px: number,
  pz: number,
  feetY: number,
  faceX: number,
  faceZ: number,
  radius = 0.36,
  maxDist = COVER_TUNING.maxDistance,
  minFacingDot = COVER_TUNING.minFacingDot,
): CoverInfo | null {
  const faceLen = Math.hypot(faceX, faceZ);
  const fx = faceLen > 1e-6 ? faceX / faceLen : 0;
  const fz = faceLen > 1e-6 ? faceZ / faceLen : 1;
  let best: CoverInfo | null = null;

  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    // Vertikal muss die Deckung den Koerper decken koennen.
    if (box.maxY < feetY + COVER_TUNING.minHeight) continue;
    if (box.minY > feetY + 1.5) continue;
    if (box.maxY - box.minY < COVER_TUNING.minHeight) continue;
    const low = box.maxY - feetY < COVER_TUNING.lowHeight;

    // Vier Seitenflaechen pruefen.
    // +X (rechts), -X (links), +Z (Sued), -Z (Nord).
    const faces: ReadonlyArray<[axis: 'x' | 'z', sign: 1 | -1]> = [
      ['x', 1],
      ['x', -1],
      ['z', 1],
      ['z', -1],
    ];
    for (const [axis, sign] of faces) {
      let normalX: number;
      let normalZ: number;
      let dist: number;
      let tangentPos: number;
      let tangentMin: number;
      let tangentMax: number;
      if (axis === 'x') {
        const faceX = sign > 0 ? box.maxX : box.minX;
        normalX = sign;
        normalZ = 0;
        dist = (px - faceX) * sign;
        tangentPos = pz;
        tangentMin = box.minZ;
        tangentMax = box.maxZ;
      } else {
        const faceZ = sign > 0 ? box.maxZ : box.minZ;
        normalX = 0;
        normalZ = sign;
        dist = (pz - faceZ) * sign;
        tangentPos = px;
        tangentMin = box.minX;
        tangentMax = box.maxX;
      }
      // Spieler muss ausserhalb (oder direkt an) der Flaeche stehen, nicht im Kasten.
      if (dist < -0.1) continue;
      if (dist > radius + maxDist) continue;
      // Tangential innerhalb der Flaeche (kleiner Ueberstand am Eck erlaubt).
      if (tangentPos < tangentMin - 0.1 || tangentPos > tangentMax + 0.1) continue;
      // Blickwinkel: Blickrichtung muss zur Deckung zeigen.
      const towardDot = fx * -normalX + fz * -normalZ;
      if (towardDot < minFacingDot) continue;
      if (best === null || dist < best.distance) {
        best = copyBox(box, axis, sign, low, dist);
      }
    }
  }
  return best;
}

/**
 * Aktualisiert Kontaktpunkt und gueltigkeit einer bestehenden Deckung, wenn der Spieler
 * seitlich daran entlang rutscht. `onFace` wird false, sobald er ueber die Kante rutscht.
 */
export function coverContactAt(cover: CoverInfo, px: number, pz: number): CoverContact {
  if (cover.axis === 'x') {
    const faceX = cover.sign > 0 ? cover.maxX : cover.minX;
    const margin = 0.02;
    const onFace = pz >= cover.minZ - margin && pz <= cover.maxZ + margin;
    const contactZ = Math.min(cover.maxZ, Math.max(cover.minZ, pz));
    return {
      contactX: faceX,
      contactZ,
      normalX: cover.sign,
      normalZ: 0,
      onFace,
      distance: (px - faceX) * cover.sign,
    };
  }
  const faceZ = cover.sign > 0 ? cover.maxZ : cover.minZ;
  const margin = 0.02;
  const onFace = px >= cover.minX - margin && px <= cover.maxX + margin;
  const contactX = Math.min(cover.maxX, Math.max(cover.minX, px));
  return {
    contactX,
    contactZ: faceZ,
    normalX: 0,
    normalZ: cover.sign,
    onFace,
    distance: (pz - faceZ) * cover.sign,
  };
}

/** Punkt, an dem der Spieler in Deckung steht (Flaeche + Abstand). */
export function coverStandPoint(
  cover: CoverInfo,
  px: number,
  pz: number,
  radius = 0.36,
): { x: number; z: number } {
  const contact = coverContactAt(cover, px, pz);
  const d = radius + COVER_TUNING.gap;
  return {
    x: contact.contactX + contact.normalX * d,
    z: contact.contactZ + contact.normalZ * d,
  };
}

/** Standpunkt fuer Deckungswechsel: trifft die Flaeche entlang der Bewegungsrichtung. */
export function coverStandPointAlong(
  cover: CoverInfo,
  px: number,
  pz: number,
  dirX: number,
  dirZ: number,
  radius = 0.36,
): { x: number; z: number } {
  const len = Math.hypot(dirX, dirZ) || 1;
  const dx = dirX / len;
  const dz = dirZ / len;
  const d = radius + COVER_TUNING.gap;
  if (cover.axis === 'x') {
    const faceX = cover.sign > 0 ? cover.maxX : cover.minX;
    const t = Math.abs(dx) > 1e-6 ? (faceX - px) / dx : 0;
    const z = pz + dz * Math.max(t, 0);
    return { x: faceX + cover.sign * d, z: Math.min(cover.maxZ, Math.max(cover.minZ, z)) };
  }
  const faceZ = cover.sign > 0 ? cover.maxZ : cover.minZ;
  const t = Math.abs(dz) > 1e-6 ? (faceZ - pz) / dz : 0;
  const x = px + dx * Math.max(t, 0);
  return { x: Math.min(cover.maxX, Math.max(cover.minX, x)), z: faceZ + cover.sign * d };
}

/**
 * Sucht die naechste Deckung in Bewegungsrichtung (dirX, dirZ) im Umkreis `range`.
 * Genutzt fuer den Deckungswechsel per Sprint/Dash. Die aktuelle Deckung wird ignoriert.
 */
export function findNextCover(
  boxes: readonly WorldBox[],
  px: number,
  pz: number,
  feetY: number,
  dirX: number,
  dirZ: number,
  current: CoverInfo | null,
  radius = 0.36,
  range = COVER_TUNING.dashRange,
): CoverInfo | null {
  void radius;
  const len = Math.hypot(dirX, dirZ);
  if (len < 1e-6) return null;
  const dx = dirX / len;
  const dz = dirZ / len;
  let best: CoverInfo | null = null;
  let bestT = range;

  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    if (box.maxY < feetY + COVER_TUNING.minHeight) continue;
    if (box.minY > feetY + 1.5) continue;
    if (
      current &&
      box.minX === current.minX &&
      box.maxX === current.maxX &&
      box.minZ === current.minZ &&
      box.maxZ === current.maxZ
    ) {
      continue;
    }
    const low = box.maxY - feetY < COVER_TUNING.lowHeight;

    // Zwei Flaechentypen, auf die man zulaufen kann: +X/-X und +Z/-Z.
    // Fuer jede Achse die Flaeche waehlen, deren Normale der Bewegung entgegenzeigt.
    if (Math.abs(dx) > 0.15) {
      const sign: 1 | -1 = dx > 0 ? -1 : 1;
      const faceX = sign > 0 ? box.maxX : box.minX;
      if ((dx > 0 && faceX > px) || (dx < 0 && faceX < px)) {
        const t = (faceX - px) / dx;
        if (t > 0.6 && t < bestT) {
          const hitZ = pz + dz * t;
          if (hitZ >= box.minZ - 0.2 && hitZ <= box.maxZ + 0.2) {
            bestT = t;
            best = copyBox(box, 'x', sign, low, t);
          }
        }
      }
    }
    if (Math.abs(dz) > 0.15) {
      const sign: 1 | -1 = dz > 0 ? -1 : 1;
      const faceZ = sign > 0 ? box.maxZ : box.minZ;
      if ((dz > 0 && faceZ > pz) || (dz < 0 && faceZ < pz)) {
        const t = (faceZ - pz) / dz;
        if (t > 0.6 && t < bestT) {
          const hitX = px + dx * t;
          if (hitX >= box.minX - 0.2 && hitX <= box.maxX + 0.2) {
            bestT = t;
            best = copyBox(box, 'z', sign, low, t);
          }
        }
      }
    }
  }
  return best;
}

/** Streuungsfaktor: blind > gezielt in Deckung > frei. */
export function coverSpreadMultiplier(mode: CoverFireMode): number {
  if (mode === 'blind') return COVER_TUNING.blindSpreadMultiplier;
  if (mode === 'aim') return COVER_TUNING.aimedSpreadMultiplier;
  return 1;
}

/**
 * Wie stark feindliches Feuer den Spieler noch treffen kann: frei 1, gezielt
 * ueber die Deckung gespitzt (halb gedeckt), blind geduckt (fast voll gedeckt).
 */
export function coverExposureMultiplier(mode: CoverFireMode): number {
  if (mode === 'blind') return COVER_TUNING.exposureBlind;
  if (mode === 'aim') return COVER_TUNING.exposureAim;
  return 1;
}
