// Kamera für die 3D-Laufwelt von "Europa-Krone" (dritte Person, optionaler Schulterblick).
// Reine Rechenfunktionen (ohne DOM).

/** Blickwinkel im Querformat in Grad (Spec 70). */
export const KAMERA_FOV_QUER = 70;
/** Blickwinkel im Hochformat in Grad (Spec 80 bis 85). */
export const KAMERA_FOV_HOCH = 82;
/** Abstand hinter der Figur im Querformat (m, v5.7: flacher Blick, Figur links unten). */
export const KAMERA_ABSTAND_QUER = 8.0;
/** Abstand im Hochformat (m, v5.7: 7,2 m). */
export const KAMERA_ABSTAND_HOCH = 7.2;
/** Zoomgrenzen (m). */
export const KAMERA_MIN_ABSTAND = 3.2;
export const KAMERA_MAX_ABSTAND = 12;
/** Blickziel über den Füßen (m, v5.5: Mitte der größeren Figur). */
export const KAMERA_ZIEL_HOEHE = 1.6;
/** v5.11: Blick 29° nach unten – zusammen mit dem Bildversatz liegt der Horizont bei rund einem Drittel von oben. */
export const KAMERA_START_NEIGUNG_GRAD = 29;
export const KAMERA_START_NEIGUNG = (KAMERA_START_NEIGUNG_GRAD * Math.PI) / 180;
/** Grenzen der Neigung (Grad von oben; negativ = Kamera blickt leicht nach oben). */
export const KAMERA_MIN_NEIGUNG = (-10 * Math.PI) / 180;
export const KAMERA_MAX_NEIGUNG = (55 * Math.PI) / 180;
/** Unterkante der Kamera über dem Boden (m). */
export const KAMERA_MIN_HOEHE = 0.35;
/** Wischen rechts: Grad Drehung pro Pixel quer und hoch/runter (Spec 0,45 / 0,34). */
export const KAMERA_GRAD_PRO_PX_QUER = 0.45;
export const KAMERA_GRAD_PRO_PX_HOCH = 0.34;
export const KAMERA_EMPFINDLICHKEIT_QUER = (KAMERA_GRAD_PRO_PX_QUER * Math.PI) / 180;
export const KAMERA_EMPFINDLICHKEIT_HOCH = (KAMERA_GRAD_PRO_PX_HOCH * Math.PI) / 180;
/** Sanftes Hinterherziehen: Lerp-Faktor pro Bild bei 60 FPS. */
export const KAMERA_LERP = 0.12;
/** Schulterblick: Kamera und Blickziel 0,5 m nach rechts, Kamera 0,35 m nach oben. */
export const SCHULTER_RECHTS = 0.5;
export const SCHULTER_HOCH = 0.35;
/** v5.7: Start-Blickrichtung (Grad): von Deutschland aus nach Nordwesten, damit Hamburg, Kiel,
 * Magdeburg, Hannover, Bremen, Lübeck und Rostock zusammen im Blick liegen. */
export const KAMERA_START_YAW_GRAD = 68;
export const KAMERA_START_YAW = (KAMERA_START_YAW_GRAD * Math.PI) / 180;
/** v5.11: Anteil am Bild, um den die Figur nach links rückt (klein unten links, Karte und Name frei). */
export const KAMERA_BILD_RECHTS_ANTEIL = 0.32;
/** v5.11: Anteil am Bild, um den die Figur nach unten rückt. */
export const KAMERA_BILD_HOCH_ANTEIL = 0.24;

/**
 * v5.6: Pixel-Versatz für camera.setViewOffset: Die Figur steht 25 % links und 10 % unter
 * der Bildmitte. Der Blickwinkel und die Steuerung (relativ zur Kamera) bleiben unverändert.
 */
export function bildVersatzPixel(breite: number, hoehe: number): {x: number; y: number} {
  return {x: KAMERA_BILD_RECHTS_ANTEIL * breite, y: -KAMERA_BILD_HOCH_ANTEIL * hoehe};
}
/** Mindestabstand, den die Kamera zur Figur nie unterschreitet (m, v4.0: 3,2). */
export const KAMERA_MINDEST_ABSTAND = 3.2;
/** So hoch steigt die Kamera höchstens über das Blickziel, wenn ein Hindernis im Weg steht (m). */
export const KAMERA_MAX_AUSWEICH_HOEHE = 14;

/** Blickwinkel je Ausrichtung: Querformat 70°, Hochformat 82°. */
export function standardFov(breite: number, hoehe: number): number {
  return hoehe > breite ? KAMERA_FOV_HOCH : KAMERA_FOV_QUER;
}

/** Standardabstand je Ausrichtung: quer 8,0 m, hoch 7,2 m. */
export function standardAbstand(breite: number, hoehe: number, _mobil = true): number {
  return hoehe > breite ? KAMERA_ABSTAND_HOCH : KAMERA_ABSTAND_QUER;
}

/** Standard-Neigung (20° nach unten). */
export function standardNeigung(_breite: number, _hoehe: number, _mobil = true): number {
  return KAMERA_START_NEIGUNG;
}

export function begrenzeAbstand(abstand: number): number {
  if (!Number.isFinite(abstand)) return KAMERA_ABSTAND_QUER;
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
  /** Optionaler Schulterblick (0,5 m rechts, 0,35 m hoch). */
  schulter?: boolean;
}

/** Ziehen mit Maus/Finger: dreht die Kamera um die Figur. */
export function dreheKamera(
  zustand: KameraZustand,
  dxPx: number,
  dyPx: number,
  quer = KAMERA_EMPFINDLICHKEIT_QUER,
  hoch = KAMERA_EMPFINDLICHKEIT_HOCH,
): KameraZustand {
  return {
    yaw: zustand.yaw - dxPx * quer,
    neigung: begrenzeNeigung(zustand.neigung + dyPx * hoch),
    abstand: zustand.abstand,
    schulter: zustand.schulter,
  };
}

export interface Vektor3 {
  x: number;
  y: number;
  z: number;
}

/** Rechte Richtung der Kamera in der XZ-Ebene. */
export function kameraRechts(yaw: number): {x: number; z: number} {
  return {x: Math.cos(yaw), z: -Math.sin(yaw)};
}

/** Kameraposition aus Zielpunkt und Orbitwerten (mit optionalem Schulterblick). */
export function kameraPosition(ziel: Vektor3, zustand: KameraZustand): Vektor3 {
  const d = begrenzeAbstand(zustand.abstand);
  const n = begrenzeNeigung(zustand.neigung);
  const cosN = Math.cos(n);
  const rechts = kameraRechts(zustand.yaw);
  const seit = zustand.schulter ? SCHULTER_RECHTS : 0;
  const hoch = zustand.schulter ? SCHULTER_HOCH : 0;
  const x = ziel.x + Math.sin(zustand.yaw) * cosN * d + rechts.x * seit;
  const z = ziel.z + Math.cos(zustand.yaw) * cosN * d + rechts.z * seit;
  const y = Math.max(KAMERA_MIN_HOEHE, ziel.y + Math.sin(n) * d + hoch);
  return {x, y, z};
}

/** Blickziel der Kamera (auf Höhe der Figur), beim Schulterblick 0,5 m nach rechts versetzt. */
export function kameraZiel(figur: Vektor3, zustand?: Pick<KameraZustand, 'yaw' | 'schulter'>): Vektor3 {
  const basis = {x: figur.x, y: figur.y + KAMERA_ZIEL_HOEHE, z: figur.z};
  if (!zustand?.schulter) return basis;
  const rechts = kameraRechts(zustand.yaw);
  return {x: basis.x + rechts.x * SCHULTER_RECHTS, y: basis.y, z: basis.z + rechts.z * SCHULTER_RECHTS};
}

/** Sanftes Hinterherziehen: Glättungsfaktor für einen Zeitschritt. */
export function glaettungsFaktor(dt: number, staerke = 14): number {
  const dtS = Math.min(0.05, Math.max(0, dt));
  return 1 - Math.exp(-staerke * dtS);
}

/** Interpoliert einen Punkt sanft zum Ziel. */
export function folgePunkt(aktuell: Vektor3, ziel: Vektor3, dt: number, staerke = 14): Vektor3 {
  const f = glaettungsFaktor(dt, staerke);
  return {
    x: aktuell.x + (ziel.x - aktuell.x) * f,
    y: aktuell.y + (ziel.y - aktuell.y) * f,
    z: aktuell.z + (ziel.z - aktuell.z) * f,
  };
}

/** Ein Hindernis für die Kamera: senkrechter Zylinder (Berge, Häuser, Türme). */
export interface KameraHindernis {
  x: number;
  z: number;
  /** Radius in Metern. */
  r: number;
  /** Höhe in Metern. */
  h: number;
}

/**
 * Weicht Hindernissen nach oben aus, statt dicht an die Figur zu rücken (v4.0).
 * Die waagerechte Entfernung zum Ziel bleibt; die Kamera steigt so weit, dass die Sichtlinie
 * vom Blickziel zur Kamera über jedem Hindernis verläuft (höchstens KAMERA_MAX_AUSWEICH_HOEHE
 * über dem Ziel). Der Mindestabstand von 3,2 m bleibt so immer erhalten, und die Kamera
 * steht nie im Boden.
 */
export function begrenzeKameraPosition(
  ziel: Vektor3,
  position: Vektor3,
  hindernisse: readonly KameraHindernis[],
  bodenHoehe?: (x: number, z: number) => number,
  rand = 0.35,
): Vektor3 {
  const minBoden = (x: number, z: number): number => (bodenHoehe ? bodenHoehe(x, z) : 0) + KAMERA_MIN_HOEHE;
  const basis = Math.max(position.y, minBoden(position.x, position.z));
  const ergebnis: Vektor3 = {x: position.x, y: basis, z: position.z};
  const dx = ergebnis.x - ziel.x;
  const dz = ergebnis.z - ziel.z;
  const laenge = Math.hypot(dx, dz);
  const ux = laenge > 1e-6 ? dx / laenge : 0;
  const uz = laenge > 1e-6 ? dz / laenge : 1;
  let noetig = basis;
  for (const o of hindernisse) {
    const r = o.r + rand;
    const rx = o.x - ziel.x;
    const rz = o.z - ziel.z;
    // Steht das Blickziel im Hindernis, wird es ignoriert (die Kamera soll nicht sinnlos steigen).
    if (Math.hypot(rx, rz) < r) continue;
    // Lage des Hindernisses auf der waagerechten Strecke Ziel -> Kamera (0 = Ziel, 1 = Kamera).
    const t = laenge > 1e-6 ? (rx * ux + rz * uz) / laenge : 1;
    const s = Math.max(0, Math.min(1, t));
    const seite = Math.hypot(rx - ux * laenge * s, rz - uz * laenge * s);
    if (seite > r) continue;
    if (s <= 1e-3) continue;
    // Sichtlinie muss an dieser Stelle über dem Hindernis liegen: y(s) = ziel.y + (y - ziel.y) * s.
    const noetigeHoehe = ziel.y + (o.h + rand - ziel.y) / s;
    if (noetigeHoehe > noetig) noetig = noetigeHoehe;
  }
  ergebnis.y = Math.max(basis, Math.min(noetig, ziel.y + KAMERA_MAX_AUSWEICH_HOEHE));
  return ergebnis;
}

/** Zieht eine Kameraposition auf den Mindestabstand zum Ziel (nur wenn sie näher liegt). */
export function halteMindestAbstand(ziel: Vektor3, position: Vektor3, minAbstand = KAMERA_MINDEST_ABSTAND): Vektor3 {
  const dx = position.x - ziel.x;
  const dy = position.y - ziel.y;
  const dz = position.z - ziel.z;
  const d = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(d) || d >= minAbstand) return position;
  if (d < 1e-6) return {x: ziel.x, y: ziel.y + minAbstand, z: ziel.z};
  const f = minAbstand / d;
  return {x: ziel.x + dx * f, y: ziel.y + dy * f, z: ziel.z + dz * f};
}
