// Kamera für die 3D-Laufwelt von "Europa-Krone" (dritte Person, schräg von oben).
// Reine Rechenfunktionen (ohne DOM).

/** Standardabstand hinter der Figur (m): PC. */
export const KAMERA_ABSTAND = 24;
/** Standardabstand auf dem Handy quer bzw. hoch. */
export const KAMERA_ABSTAND_QUER = 28;
/** Handy hoch: 24 m (22 bis 26 m), damit die Figur größer im Bild ist. */
export const KAMERA_ABSTAND_HOCH = 24;
/** Zoomgrenzen (m). */
export const KAMERA_MIN_ABSTAND = 15;
export const KAMERA_MAX_ABSTAND = 48;
/** Blickziel über den Füßen (m). */
export const KAMERA_ZIEL_HOEHE = 1.4;
/** Standard-Neigung: 44 Grad von oben auf die Figur (PC und Handy quer). */
export const KAMERA_START_NEIGUNG = (44 * Math.PI) / 180;
/** Handy hoch: 52 Grad (50 bis 55 Grad), damit mehr Karte im Bild liegt. */
export const KAMERA_START_NEIGUNG_HOCH = (52 * Math.PI) / 180;
export const KAMERA_MIN_NEIGUNG = 0.35;
export const KAMERA_MAX_NEIGUNG = 1.3;
/** Unterkante der Kamera über dem Boden (m). */
export const KAMERA_MIN_HOEHE = 0.5;
/** Empfindlichkeit für Ziehen mit Maus/Finger (Bogenmaß pro Pixel). */
export const KAMERA_EMPFINDLICHKEIT = 0.006;
/** Sanftes Hinterherziehen: Lerp-Faktor pro Bild bei 60 FPS. */
export const KAMERA_LERP = 0.12;

/** Standardabstand je Gerät und Ausrichtung: PC 24 m, Handy quer 28 m, Handy hoch 24 m. */
export function standardAbstand(breite: number, hoehe: number, mobil: boolean): number {
  if (!mobil) return KAMERA_ABSTAND;
  return hoehe > breite ? KAMERA_ABSTAND_HOCH : KAMERA_ABSTAND_QUER;
}

/** Standard-Neigung je Gerät und Ausrichtung: PC/quer 44 Grad, Handy hoch 52 Grad. */
export function standardNeigung(breite: number, hoehe: number, mobil: boolean): number {
  if (!mobil) return KAMERA_START_NEIGUNG;
  return hoehe > breite ? KAMERA_START_NEIGUNG_HOCH : KAMERA_START_NEIGUNG;
}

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

/** Vorlauf im Hochformat (m): Blickziel liegt etwas vor der Figur, Figur sitzt tiefer im Bild. */
export const KAMERA_VORLAUF_HOCH = 3.5;

/** Blickziel mit Vorlauf in Blickrichtung (x/z in Metern). */
export function kameraZielVorlauf(ziel: Vektor3, yaw: number, vorlauf: number): Vektor3 {
  return {
    x: ziel.x - Math.sin(yaw) * vorlauf,
    y: ziel.y,
    z: ziel.z - Math.cos(yaw) * vorlauf,
  };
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
