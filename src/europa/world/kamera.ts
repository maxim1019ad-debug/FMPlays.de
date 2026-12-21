// Kamera für die 3D-Laufwelt von "Europa-Krone" (dritte Person, Orbit um die Figur).
// Reine Rechenfunktionen (ohne DOM).

/** Standardabstand hinter der Figur (m). */
export const KAMERA_ABSTAND = 4;
/** Zoomsgrenzen (m). */
export const KAMERA_MIN_ABSTAND = 2;
export const KAMERA_MAX_ABSTAND = 8;
/** Blickziel über den Füßen (m). */
export const KAMERA_ZIEL_HOEHE = 1.4;
/** Standard-Neigung: Kamera etwa 2 m über der Figur, Blick leicht nach unten. */
export const KAMERA_START_NEIGUNG = Math.atan2(2.0 - KAMERA_ZIEL_HOEHE, KAMERA_ABSTAND);
export const KAMERA_MIN_NEIGUNG = -0.25;
export const KAMERA_MAX_NEIGUNG = 1.15;
/** Unterkante der Kamera über dem Boden (m). */
export const KAMERA_MIN_HOEHE = 0.35;
/** Empfindlichkeit für Ziehen mit Maus/Finger (Bogenmaß pro Pixel). */
export const KAMERA_EMPFINDLICHKEIT = 0.006;

export function begrenzeAbstand(abstand: number): number {
  if (!Number.isFinite(abstand)) return KAMERA_ABSTAND;
  return Math.min(KAMERA_MAX_ABSTAND, Math.max(KAMERA_MIN_ABSTAND, abstand));
}

export function begrenzeNeigung(neigung: number): number {
  if (!Number.isFinite(neigung)) return KAMERA_START_NEIGUNG;
  return Math.min(KAMERA_MAX_NEIGUNG, Math.max(KAMERA_MIN_NEIGUNG, neigung));
}

/** Mausrad: neuer Abstand (Ziehen nach unten zoomt heraus). */
export function zoomMitRad(abstand: number, deltaY: number): number {
  const d = Math.max(-240, Math.min(240, deltaY));
  return begrenzeAbstand(abstand * Math.exp(d * 0.0012));
}

export interface KameraZustand {
  yaw: number;
  neigung: number;
  abstand: number;
}

/** Ziehen mit Maus/Finger: dreht die Kamera um die Figur. */
export function dreheKamera(zustand: KameraZustand, dxPx: number, dyPx: number, empfindlichkeit = KAMERA_EMPFINDLICHKEIT): KameraZustand {
  return {
    yaw: zustand.yaw - dxPx * empfindlichkeit,
    neigung: begrenzeNeigung(zustand.neigung + dyPx * empfindlichkeit),
    abstand: zustand.abstand,
  };
}

export interface Vektor3 {
  x: number;
  y: number;
  z: number;
}

/** Kameraposition aus Zielpunkt und Orbitwerten. */
export function kameraPosition(ziel: Vektor3, zustand: KameraZustand): Vektor3 {
  const d = begrenzeAbstand(zustand.abstand);
  const n = begrenzeNeigung(zustand.neigung);
  const cosN = Math.cos(n);
  const x = ziel.x + Math.sin(zustand.yaw) * cosN * d;
  const z = ziel.z + Math.cos(zustand.yaw) * cosN * d;
  const y = Math.max(KAMERA_MIN_HOEHE, ziel.y + Math.sin(n) * d);
  return {x, y, z};
}

/** Blickziel der Kamera (auf Höhe der Figur). */
export function kameraZiel(figur: Vektor3): Vektor3 {
  return {x: figur.x, y: figur.y + KAMERA_ZIEL_HOEHE, z: figur.z};
}

/** Sanftes Hinterherziehen: Glättungsfaktor für einen Zeitschritt. */
export function glaettungsFaktor(dt: number, staerke = 10): number {
  const dtS = Math.min(0.05, Math.max(0, dt));
  return 1 - Math.exp(-staerke * dtS);
}

/** Interpoliert einen Punkt sanft zum Ziel. */
export function folgePunkt(aktuell: Vektor3, ziel: Vektor3, dt: number, staerke = 10): Vektor3 {
  const f = glaettungsFaktor(dt, staerke);
  return {
    x: aktuell.x + (ziel.x - aktuell.x) * f,
    y: aktuell.y + (ziel.y - aktuell.y) * f,
    z: aktuell.z + (ziel.z - aktuell.z) * f,
  };
}
