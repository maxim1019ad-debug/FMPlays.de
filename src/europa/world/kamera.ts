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
/** Mindestabstand der Kamera zum Blickziel, wenn Häuser oder Türme im Weg stehen (m). */
export const KAMERA_MINDEST_ABSTAND = 7;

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

/** Nächster Zoomabstand (m): Nahaufnahme bis fast an die Figur/Stadt heran. */
export const KAMERA_NAH_MIN_ABSTAND = 3.5;

/** Begrenzt den Abstand für die Nahaufnahme (3,5 bis 48 m). */
export function begrenzeAbstandNah(abstand: number): number {
  if (!Number.isFinite(abstand)) return KAMERA_ABSTAND;
  return Math.min(KAMERA_MAX_ABSTAND, Math.max(KAMERA_NAH_MIN_ABSTAND, abstand));
}

/** Mausrad für die Nahaufnahme: zoomt bis KAMERA_NAH_MIN_ABSTAND. */
export function zoomMitRadNah(abstand: number, deltaY: number): number {
  const d = Math.max(-240, Math.min(240, deltaY));
  return begrenzeAbstandNah(abstand * Math.exp(d * 0.0012));
}

/** Kameraposition mit Nahbereich (Abstand bis 3,5 m). */
export function kameraPositionNah(ziel: Vektor3, zustand: KameraZustand): Vektor3 {
  const d = begrenzeAbstandNah(zustand.abstand);
  const n = begrenzeNeigung(zustand.neigung);
  const cosN = Math.cos(n);
  const x = ziel.x + Math.sin(zustand.yaw) * cosN * d;
  const z = ziel.z + Math.cos(zustand.yaw) * cosN * d;
  const y = Math.max(KAMERA_MIN_HOEHE, ziel.y + Math.sin(n) * d);
  return {x, y, z};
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
  rand = 0.45,
): Vektor3 {
  const minBoden = (x: number, z: number): number => (bodenHoehe ? bodenHoehe(x, z) : 0) + 0.7;
  // Hindernisse, die das Blickziel selbst umschließen (z. B. der Turm direkt neben der Figur),
  // werden ignoriert. Sonst würde die Kamera am Ziel kleben.
  const aktive = hindernisse.filter((o) => {
    const dx = ziel.x - o.x;
    const dz = ziel.z - o.z;
    return dx * dx + dz * dz >= (o.r + rand) * (o.r + rand);
  });
  // Niedrige Häuser blockieren die Sicht von oben nicht; nur wenn die Kamera selbst
  // darin steckt, wird sie herausgezogen. Türme und Berge (hoch) blockieren immer.
  const hoch = (o: KameraHindernis): boolean => o.h >= 4.5;
  const punktDrin = (o: KameraHindernis, p: Vektor3): boolean => {
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    return dx * dx + dz * dz < (o.r + rand) * (o.r + rand) && p.y < o.h + rand;
  };
  const kameraInNiedrig = aktive.some((o) => !hoch(o) && punktDrin(o, position));
  const frei = (p: Vektor3): boolean => {
    if (p.y < minBoden(p.x, p.z)) return false;
    for (const o of aktive) {
      if (!hoch(o) && !(kameraInNiedrig && punktDrin(o, p))) continue;
      if (punktDrin(o, p)) return false;
    }
    return true;
  };
  if (!frei(position)) {
    // Kamera steckt selbst im Hindernis: senkrecht über den Boden heben, sonst am Ziel bleiben.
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
  const schritte = 24;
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

/** Zieht eine Kameraposition mindestens auf den Mindestabstand vom Ziel hinaus. */
export function halteMindestAbstand(ziel: Vektor3, position: Vektor3, minAbstand = KAMERA_MINDEST_ABSTAND): Vektor3 {
  const dx = position.x - ziel.x;
  const dy = position.y - ziel.y;
  const dz = position.z - ziel.z;
  const d = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(d)) return {x: ziel.x, y: ziel.y + minAbstand, z: ziel.z};
  if (d >= minAbstand) return position;
  if (d < 1e-6) return {x: ziel.x, y: ziel.y + minAbstand, z: ziel.z};
  const f = minAbstand / d;
  return {x: ziel.x + dx * f, y: ziel.y + dy * f, z: ziel.z + dz * f};
}

/**
 * Kamerakollision mit Mindestabstand: steht ein Haus oder Turm im Weg, wird die Kamera
 * nicht bis an die Figur gezogen, sondern hebt sich bei gleicher Richtung an, bis sie
 * mindestens KAMERA_MINDEST_ABSTAND entfernt und frei ist.
 */
export function halteKameraAbstand(
  ziel: Vektor3,
  position: Vektor3,
  hindernisse: readonly KameraHindernis[],
  bodenHoehe?: (x: number, z: number) => number,
  minAbstand = KAMERA_MINDEST_ABSTAND,
  rand = 0.45,
): Vektor3 {
  const begrenzt = begrenzeKameraPosition(ziel, position, hindernisse, bodenHoehe, rand);
  const abstand = (p: Vektor3): number => Math.hypot(p.x - ziel.x, p.y - ziel.y, p.z - ziel.z);
  if (abstand(begrenzt) >= minAbstand) return begrenzt;
  const dx = position.x - ziel.x;
  const dz = position.z - ziel.z;
  const hLen = Math.hypot(dx, dz);
  const yaw = hLen > 1e-4 ? Math.atan2(dx, dz) : 0;
  // Gleiche Blickrichtung, steilere Neigung: Kamera steigt über das Hindernis.
  for (let neigung = 0.6; neigung <= 1.45; neigung += 0.12) {
    const cosN = Math.cos(neigung);
    const kandidat = {
      x: ziel.x + Math.sin(yaw) * cosN * minAbstand,
      y: ziel.y + Math.sin(neigung) * minAbstand,
      z: ziel.z + Math.cos(yaw) * cosN * minAbstand,
    };
    const frei = begrenzeKameraPosition(ziel, kandidat, hindernisse, bodenHoehe, rand);
    if (abstand(frei) >= minAbstand - 0.01) return frei;
  }
  return halteMindestAbstand(ziel, begrenzt, minAbstand);
}
