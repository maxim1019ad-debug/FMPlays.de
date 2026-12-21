// Bewegung und einfache Kollision für die 3D-Laufwelt von "Europa-Krone".
// Reine Rechenfunktionen, damit sie ohne Browser getestet werden können.

/** Schwerkraft in m/s² (Spec: 24). */
export const SCHWERKRAFT = 24;
/** Gewünschte Sprunghöhe in Metern (Spec: 2,6). */
export const SPRUNG_HOEHE = 2.6;
/** Laufgeschwindigkeit in m/s (Spec: 16). */
export const LAUF_TEMPO = 16;
/** Radius der Figur für die Kollision (m): Figur ist 1,1 m breit. */
export const FIGUR_RADIUS = 0.55;
/** Höhe der Figur für die Kollision (m). */
export const FIGUR_HOEHE = 2.3;

/** Absprunggeschwindigkeit für eine Sprunghöhe h bei Schwerkraft g. */
export function sprungGeschwindigkeit(hoehe = SPRUNG_HOEHE, g = SCHWERKRAFT): number {
  return Math.sqrt(2 * g * Math.max(0, hoehe));
}

/** Maximal erreichte Sprunghöhe (zur Kontrolle/Test). */
export function maximaleSprunghoehe(startGeschwindigkeit: number, g = SCHWERKRAFT): number {
  if (g <= 0) return Infinity;
  return (startGeschwindigkeit * startGeschwindigkeit) / (2 * g);
}

export interface EingabeVektor {
  /** -1 zurück bis +1 vorwärts (relativ zur Kamera). */
  vor: number;
  /** -1 links bis +1 rechts (relativ zur Kamera). */
  rechts: number;
}

/** Bewegungsrichtung in der XZ-Ebene relativ zur Kamera (yaw). */
export function richtungAusEingabe(eingabe: EingabeVektor, yaw: number): {x: number; z: number; laenge: number} {
  let vor = clamp(eingabe.vor, -1, 1);
  let rechts = clamp(eingabe.rechts, -1, 1);
  const laenge = Math.hypot(vor, rechts);
  if (laenge > 1) {
    vor /= laenge;
    rechts /= laenge;
  }
  // Kamera schaut bei yaw=0 nach Norden (-z); vorwärts = (-sin(yaw), -cos(yaw)), rechts = (cos(yaw), -sin(yaw)).
  const vx = -Math.sin(yaw) * vor + Math.cos(yaw) * rechts;
  const vz = -Math.cos(yaw) * vor - Math.sin(yaw) * rechts;
  return {x: vx, z: vz, laenge: Math.min(1, laenge)};
}

export interface Kasten {
  /** Mittelpunkt in X/Z (Meter). */
  x: number;
  z: number;
  /** Halbe Ausdehnung in X/Z (Meter). */
  halbX: number;
  halbZ: number;
  /** Unterkante und Oberkante in Metern. */
  unten: number;
  oben: number;
}

export interface Koerper {
  x: number;
  y: number;
  z: number;
  vy: number;
  amBoden: boolean;
}

/** Höchste Fläche unter der Figur (Boden 0 oder Kastendeckel). */
export function traegendeHoehe(x: number, z: number, radius: number, kaesten: readonly Kasten[], aktuellesY: number): number {
  let hoehe = 0;
  for (const k of kaesten) {
    const dx = Math.max(Math.abs(x - k.x) - k.halbX, 0);
    const dz = Math.max(Math.abs(z - k.z) - k.halbZ, 0);
    if (dx * dx + dz * dz > radius * radius) continue;
    // Nur Kästen, deren Deckel nicht über der Figur liegt (sonst wäre es eine Wand).
    if (k.oben <= aktuellesY + 0.25 && k.oben > hoehe) hoehe = k.oben;
  }
  return hoehe;
}

/** Schiebt die Figur aus Kästen heraus, in die sie seitlich hineinragt. */
export function loeseWaagerecht(x: number, y: number, z: number, radius: number, hoehe: number, kaesten: readonly Kasten[]): {x: number; z: number} {
  let px = x;
  let pz = z;
  const kopf = y + hoehe;
  for (let runde = 0; runde < 2; runde++) {
    for (const k of kaesten) {
      // Über oder unter dem Kasten? Dann keine Wand-Kollision.
      if (kopf <= k.unten + 0.02 || y >= k.oben - 0.05) continue;
      const dx = px - k.x;
      const dz = pz - k.z;
      const ueberX = k.halbX + radius - Math.abs(dx);
      const ueberZ = k.halbZ + radius - Math.abs(dz);
      if (ueberX <= 0 || ueberZ <= 0) continue;
      if (ueberX < ueberZ) {
        px = k.x + Math.sign(dx || 1) * (k.halbX + radius);
      } else {
        pz = k.z + Math.sign(dz || 1) * (k.halbZ + radius);
      }
    }
  }
  return {x: px, z: pz};
}

export interface BewegungsSchritt {
  koerper: Koerper;
  /** Tatsächlich zurückgelegte waagerechte Strecke (m) für die Lauf-Animation. */
  strecke: number;
  /** Blickrichtung der Figur (Bogenmaß) oder null, wenn sie steht. */
  blickYaw: number | null;
}

/**
 * Ein Zeitschritt der Bewegung: waagerecht laufen, dann Schwerkraft und Sprung,
 * dann einfache Kollision mit Boden und Kästen.
 */
export function schrittBewegung(
  vorher: Koerper,
  eingabe: EingabeVektor,
  yaw: number,
  dt: number,
  springen: boolean,
  kaesten: readonly Kasten[],
  tempo = LAUF_TEMPO,
  g = SCHWERKRAFT,
  sprungGeschw = sprungGeschwindigkeit(),
): BewegungsSchritt {
  const dtS = clamp(dt, 0, 0.05);
  const koerper: Koerper = {...vorher};
  const startX = koerper.x;
  const startZ = koerper.z;

  // Waagerecht bewegen.
  const richtung = richtungAusEingabe(eingabe, yaw);
  koerper.x += richtung.x * tempo * dtS;
  koerper.z += richtung.z * tempo * dtS;

  // Absprung.
  if (springen && koerper.amBoden) {
    koerper.vy = sprungGeschw;
    koerper.amBoden = false;
  }

  // Schwerkraft und Senkrechte.
  koerper.vy -= g * dtS;
  koerper.y += koerper.vy * dtS;

  // Waagerechte Kollision mit Kästen (nur wenn die Figur nicht oben drauf steht).
  const vorigeHoehe = vorher.y;
  const geloest = loeseWaagerecht(koerper.x, Math.min(vorigeHoehe, koerper.y), koerper.z, FIGUR_RADIUS, FIGUR_HOEHE, kaesten);
  koerper.x = geloest.x;
  koerper.z = geloest.z;

  // Boden oder Kastendeckel.
  const traegt = traegendeHoehe(koerper.x, koerper.z, FIGUR_RADIUS, kaesten, Math.max(vorigeHoehe, koerper.y));
  if (koerper.y <= traegt && koerper.vy <= 0) {
    koerper.y = traegt;
    koerper.vy = 0;
    koerper.amBoden = true;
  } else if (koerper.y > traegt + 0.001) {
    koerper.amBoden = false;
  }

  const dx = koerper.x - startX;
  const dz = koerper.z - startZ;
  const strecke = Math.hypot(dx, dz);
  const blickYaw = strecke > 0.0005 ? Math.atan2(dx, dz) : null;
  return {koerper, strecke, blickYaw};
}

export function clamp(wert: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, wert));
}
