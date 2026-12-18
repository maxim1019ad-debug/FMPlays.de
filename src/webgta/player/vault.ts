import { findGroundY, isCircleFree, type WorldBox } from './collision';

/**
 * Reine Kletter-/Vault-Erkennung (ohne Three/DOM):
 * Findet ein niedriges Hindernis (Mauer, Geländer, Auto, Kiste, Zaun) direkt vor dem
 * Spieler, das man mit einem Sprung überklettern kann. Prüft Höhe, Tiefe, Anlaufwinkel
 * und ob der Landepunkt hinter dem Hindernis frei ist.
 */
export interface VaultTuning {
  /** Mindesthöhe des Hindernisses (niedrigere Stufen läuft man einfach hoch). */
  minHeight: number;
  /** Maximalhöhe, die überklettert werden kann. */
  maxHeight: number;
  /** Zusätzliche Reichweite ab Spielerrand bis zur Hindernisvorderseite. */
  reach: number;
  /** Maximale Tiefe des Hindernisses entlang der Laufrichtung (z. B. Autobreite). */
  maxDepth: number;
  /** Mindestwert |Richtung · Flächennormale| = cos(maximaler Anlaufwinkel). */
  minApproachCos: number;
  /** Abstand des Landepunkts hinter der Hindernisrückseite. */
  landingMargin: number;
  /** Prüfradius am Landepunkt (etwas kleiner als der Spielerradius). */
  landingRadiusFactor: number;
}

export interface VaultOptions {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  radius: number;
  standHeight: number;
  stepHeight: number;
  boxes: readonly WorldBox[];
  tuning: VaultTuning;
  /** Optionale Weltbodenhöhe (Straßen, Gehwege, Stege) für den Landepunkt. */
  groundHeight?: (x: number, z: number, feetY: number) => number;
}

export interface VaultTarget {
  /** Landepunkt hinter dem Hindernis. */
  landingX: number;
  landingY: number;
  landingZ: number;
  /** Oberkante des Hindernisses. */
  topY: number;
  /** Normalisierte Überkletter-Richtung. */
  dirX: number;
  dirZ: number;
  /** Dauer der Kletterbewegung in Sekunden. */
  duration: number;
  /** Index der Box in der Kollisionsliste. */
  boxIndex: number;
}

/**
 * Sucht das nächste überkletterbare Hindernis in Laufrichtung.
 * Liefert null, wenn nichts passt, der Winkel zu schräg ist oder der Landepunkt blockiert ist.
 */
export function findVaultTarget(options: VaultOptions): VaultTarget | null {
  const { x, y, z, radius, boxes, tuning } = options;
  const len = Math.hypot(options.dirX, options.dirZ);
  if (!Number.isFinite(len) || len < 1e-4) return null;
  const dx = options.dirX / len;
  const dz = options.dirZ / len;
  const maxEntry = radius + Math.max(0, tuning.reach);
  const landingRadius = Math.max(0.05, radius * tuning.landingRadiusFactor);

  let best: VaultTarget | null = null;
  let bestEntry = Infinity;

  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    const relTop = box.maxY - y;
    if (relTop < tuning.minHeight || relTop > tuning.maxHeight) continue;
    // Das Hindernis muss vom Boden aus erreichbar sein (kein schwebendes Brett).
    if (box.minY > y + 0.5) continue;

    // Strahl in der XZ-Ebene durch die Box (Slab-Methode).
    let tMin = 0;
    let tMax = Infinity;
    let entryAxis: 'x' | 'z' | null = null;

    if (Math.abs(dx) < 1e-6) {
      if (x < box.minX || x > box.maxX) continue;
    } else {
      const inv = 1 / dx;
      let t1 = (box.minX - x) * inv;
      let t2 = (box.maxX - x) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tMin) {
        tMin = t1;
        entryAxis = 'x';
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) continue;
    }

    if (Math.abs(dz) < 1e-6) {
      if (z < box.minZ || z > box.maxZ) continue;
    } else {
      const inv = 1 / dz;
      let t1 = (box.minZ - z) * inv;
      let t2 = (box.maxZ - z) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tMin) {
        tMin = t1;
        entryAxis = 'z';
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) continue;
    }

    if (entryAxis === null) continue;
    if (tMax < 0.001) continue;
    // Vorderseite muss in Reichweite sein (Spieler kann direkt davor stehen).
    if (tMin > maxEntry) continue;
    const depth = tMax - tMin;
    if (depth <= 0.02 || depth > tuning.maxDepth) continue;

    // Anlaufwinkel: wie frontal trifft der Spieler auf die Fläche?
    const approach = entryAxis === 'x' ? Math.abs(dx) : Math.abs(dz);
    if (approach < tuning.minApproachCos) continue;

    // Landepunkt hinter dem Hindernis.
    const exitX = x + dx * tMax;
    const exitZ = z + dz * tMax;
    const landingX = exitX + dx * (radius + tuning.landingMargin);
    const landingZ = exitZ + dz * (radius + tuning.landingMargin);

    let landingY = findGroundY(
      landingX,
      landingZ,
      Math.max(y, box.maxY),
      landingRadius,
      options.stepHeight,
      boxes,
    );
    if (options.groundHeight) {
      const worldY = options.groundHeight(landingX, landingZ, Math.max(y, box.maxY));
      if (worldY > landingY) landingY = worldY;
    }
    // Landepunkt darf nicht in einem anderen Hindernis stecken.
    if (
      !isCircleFree(
        landingX,
        landingZ,
        landingY,
        options.standHeight,
        landingRadius,
        boxes,
        options.stepHeight,
      )
    ) {
      continue;
    }

    if (tMin < bestEntry) {
      bestEntry = tMin;
      best = {
        landingX,
        landingY,
        landingZ,
        topY: box.maxY,
        dirX: dx,
        dirZ: dz,
        duration: Math.min(0.55, Math.max(0.32, 0.32 + depth * 0.12)),
        boxIndex: i,
      };
    }
  }

  return best;
}
