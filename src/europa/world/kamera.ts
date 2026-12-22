// Kamera für die 3D-Laufwelt von "Europa-Krone" (dritte Person, nah an der Figur, optionaler Schulterblick).
// Reine Rechenfunktionen (ohne DOM).

/** Blickwinkel im Querformat in Grad (Spec 70). */
export const KAMERA_FOV_QUER = 70;
/** Blickwinkel im Hochformat in Grad (Spec 80 bis 85). */
export const KAMERA_FOV_HOCH = 82;
/** Abstand hinter der Figur im Querformat (m, Spec 5). */
export const KAMERA_ABSTAND_QUER = 5.0;
/** Abstand im Hochformat (m, Spec 4,5 bis 5,5): 4,6 m, damit die Figur 20 bis 28 % der Bildhöhe füllt. */
export const KAMERA_ABSTAND_HOCH = 4.6;
/** Zoomgrenzen (m). */
export const KAMERA_MIN_ABSTAND = 3.2;
export const KAMERA_MAX_ABSTAND = 8.5;
/** Blickziel über den Füßen (m). */
export const KAMERA_ZIEL_HOEHE = 0.95;
/** Standard-Neigung: leicht von oben auf die Figur (Grad). */
export const KAMERA_START_NEIGUNG_GRAD = 12;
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
/** Mindestabstand, den die Kamera bei Hindernissen nicht unterschreitet (m). */
export const KAMERA_MINDEST_ABSTAND = 1.2;

/** Blickwinkel je Ausrichtung: Querformat 70°, Hochformat 82°. */
export function standardFov(breite: number, hoehe: number): number {
  return hoehe > breite ? KAMERA_FOV_HOCH : KAMERA_FOV_QUER;
}

/** Standardabstand je Ausrichtung: quer 5 m, hoch 5 m. */
export function standardAbstand(breite: number, hoehe: number, _mobil = true): number {
  return hoehe > breite ? KAMERA_ABSTAND_HOCH : KAMERA_ABSTAND_QUER;
}

/** Standard-Neigung (12° von oben). */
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
 * Schiebt die Kamera aus Hindernissen und unter den Boden zurück.
 * Geprüft wird die Strecke vom Blickziel zur Kamera: die Kamera wird so weit
 * zum Ziel gezogen, dass sie weder in einem Berg/Haus noch im Boden steckt.
 */
export function begrenzeKameraPosition(
  ziel: Vektor3,
  position: Vektor3,
  hindernisse: readonly KameraHindernis[],
  bodenHoehe?: (x: number, z: number) => number,
  rand = 0.35,
): Vektor3 {
  const minBoden = (x: number, z: number): number => (bodenHoehe ? bodenHoehe(x, z) : 0) + KAMERA_MIN_HOEHE;
  // Hindernisse, die das Blickziel selbst umschließen, werden ignoriert.
  const aktive = hindernisse.filter((o) => {
    const dx = ziel.x - o.x;
    const dz = ziel.z - o.z;
    return dx * dx + dz * dz >= (o.r + rand) * (o.r + rand);
  });
  const punktDrin = (o: KameraHindernis, p: Vektor3): boolean => {
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    return dx * dx + dz * dz < (o.r + rand) * (o.r + rand) && p.y < o.h + rand;
  };
  const frei = (p: Vektor3): boolean => {
    if (p.y < minBoden(p.x, p.z)) return false;
    for (const o of aktive) {
      if (punktDrin(o, p)) return false;
    }
    return true;
  };
  if (!frei(position)) {
    const nah = {x: ziel.x, y: Math.max(ziel.y, minBoden(ziel.x, ziel.z)), z: ziel.z};
    if (frei(nah)) return nah;
    return {x: position.x, y: Math.max(position.y, minBoden(position.x, position.z)), z: position.z};
  }
  const bei = (t: number): Vektor3 => ({
    x: ziel.x + (position.x - ziel.x) * t,
    y: ziel.y + (position.y - ziel.y) * t,
    z: ziel.z + (position.z - ziel.z) * t,
  });
  // Strecke vom Ziel zur Kamera prüfen: beim ersten blockierten Punkt davor haltmachen.
  const schritte = 20;
  for (let i = 1; i <= schritte; i++) {
    const t = i / schritte;
    if (frei(bei(t))) continue;
    let unten = (i - 1) / schritte;
    let oben = t;
    for (let k = 0; k < 8; k++) {
      const mitte = (unten + oben) / 2;
      if (frei(bei(mitte))) unten = mitte;
      else oben = mitte;
    }
    const ergebnis = bei(unten);
    ergebnis.y = Math.max(ergebnis.y, minBoden(ergebnis.x, ergebnis.z));
    return ergebnis;
  }
  return position;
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
