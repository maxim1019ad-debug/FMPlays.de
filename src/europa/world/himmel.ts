// Himmel und Sonnenstand für die 3D-Welt von "Europa-Krone".
// Reine Rechenfunktionen: Sonnenstand und Lichtfarben passend zur Tageszeit.

export interface Sonnenstand {
  /** Höhe der Sonne über dem Horizont in Grad (kann nachts negativ sein). */
  hoeheGrad: number;
  /** Himmelsrichtung der Sonne in der Welt (x nach Osten, z nach Süden). */
  richtung: {x: number; y: number; z: number};
  /** Stärke des Sonnenlichts (0 bis 1,3). */
  staerke: number;
  /** Farbe des Sonnenlichts. */
  lichtFarbe: string;
  /** Himmelsfarbe (Hintergrund). */
  himmelFarbe: string;
  /** Nebelfarbe in der Ferne. */
  nebelFarbe: string;
  /** Stärke des Himmelslichts (Hemisphere). */
  himmelStaerke: number;
  nacht: boolean;
}

function runde(wert: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, wert));
}

function mische(a: string, b: string, t: number): string {
  const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
  const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
  const f = runde(t, 0, 1);
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * f));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const FARBE_TAG_HIMMEL = '#7ec4f2';
const FARBE_ABEND_HIMMEL = '#e9a074';
const FARBE_NACHT_HIMMEL = '#1b2a4a';
const FARBE_TAG_NEBEL = '#9dd0f2';
const FARBE_ABEND_NEBEL = '#e8b08c';
const FARBE_NACHT_NEBEL = '#22304f';
const FARBE_TAG_LICHT = '#fff6e0';
const FARBE_ABEND_LICHT = '#ffb878';
const FARBE_NACHT_LICHT = '#9fb4e8';

/**
 * Sonnenstand für eine lokale Stunde (0 bis 24).
 * Tag ist etwa 6 bis 20 Uhr: morgens im Osten, mittags im Süden, abends im Westen.
 */
export function sonneFuerStunde(stunde: number): Sonnenstand {
  const h = ((Number.isFinite(stunde) ? stunde : 12) % 24 + 24) % 24;
  const tagStart = 6;
  const tagEnde = 20;
  if (h < tagStart || h > tagEnde) {
    // Nacht: schwaches Mondlicht schräg von oben, dunkler Himmel.
    const nachtAnteil = h < tagStart ? 1 - h / tagStart : 1 - (24 - h) / (24 - tagEnde);
    const f = runde(nachtAnteil, 0, 1);
    const hoehe = 30 + 8 * f;
    const el = (hoehe * Math.PI) / 180;
    return {
      hoeheGrad: -10,
      richtung: {x: 0.35, y: Math.sin(el), z: Math.cos(el) * 0.9},
      staerke: 0.22 + 0.08 * f,
      lichtFarbe: FARBE_NACHT_LICHT,
      himmelFarbe: mische(FARBE_ABEND_HIMMEL, FARBE_NACHT_HIMMEL, f),
      nebelFarbe: mische(FARBE_ABEND_NEBEL, FARBE_NACHT_NEBEL, f),
      himmelStaerke: 0.42,
      nacht: true,
    };
  }
  const t = (h - tagStart) / (tagEnde - tagStart); // 0 = Sonnenaufgang, 1 = Sonnenuntergang
  const el = Math.sin(t * Math.PI) * (62 * Math.PI) / 180;
  const az = t * Math.PI; // 0 = Osten (+x), 90° = Süden (+z), 180° = Westen (-x)
  const cosEl = Math.cos(el);
  const richtung = {x: Math.cos(az) * cosEl, y: Math.sin(el), z: Math.sin(az) * cosEl};
  // Dämmerung nahe Sonnenauf- und -untergang.
  const daemmerung = runde(1 - Math.sin(t * Math.PI) * 2.2, 0, 1);
  return {
    hoeheGrad: (el * 180) / Math.PI,
    richtung,
    staerke: 0.45 + 0.75 * Math.sin(t * Math.PI),
    lichtFarbe: mische(FARBE_TAG_LICHT, FARBE_ABEND_LICHT, daemmerung * 0.8),
    himmelFarbe: mische(FARBE_TAG_HIMMEL, FARBE_ABEND_HIMMEL, daemmerung * 0.55),
    nebelFarbe: mische(FARBE_TAG_NEBEL, FARBE_ABEND_NEBEL, daemmerung * 0.55),
    himmelStaerke: 1.1 - 0.3 * daemmerung,
    nacht: false,
  };
}

/** Lokale Stunde aus einer Zeit (für Tests und Szene). */
export function lokaleStunde(datum: Date = new Date()): number {
  return datum.getHours() + datum.getMinutes() / 60;
}

/** v4.4: Hoechstens so viele flache Wolkenflaechen ueber der Karte (InstancedMesh, 1 Aufruf). */
export const HIMMEL_WOLKEN_MAX = 8;

export interface LichtStimmung {
  /** Farbe des Sonnenlichts. */
  lichtFarbe: string;
  /** Staerke des Sonnenlichts (etwa 0,85 bis 1,15). */
  sonneStaerke: number;
  /** Himmelblau-Toenung im Schatten (Himmelslicht / Hemisphere). */
  schattenFarbe: string;
  /** Himmelsfarbe oben (Zenit der Kuppel). */
  zenitFarbe: string;
  /** Himmelsfarbe am Horizont (auch Dunst/Nebel und Hintergrund). */
  horizontFarbe: string;
  /** Staerke des Himmelslichts. */
  himmelStaerke: number;
  /** Leichte Toenung der Wolken. */
  wolkenFarbe: string;
}

/** Ruhiges, neutrales Licht fuer die Kartenansicht (ganz raus): kein Tageslauf, keine Wolken. */
export const KARTEN_LICHT: LichtStimmung = {
  lichtFarbe: '#fffaf0',
  sonneStaerke: 1.0,
  schattenFarbe: '#d6e9ff',
  zenitFarbe: '#6cb7ee',
  horizontFarbe: '#b9e1f8',
  himmelStaerke: 1.0,
  wolkenFarbe: '#ffffff',
};

// v5.6: Klarer hellblauer Himmel bei allen Tageszeiten, kein beige-grauer Dunst.
// Drei Haltepunkte des Tageslaufs: Morgen und Abend nur leicht wärmer, Mittag am hellsten.
const LICHT_MORGEN: LichtStimmung = {
  lichtFarbe: '#fff0d8',
  sonneStaerke: 1.0,
  schattenFarbe: '#d4e8ff',
  zenitFarbe: '#5aabee',
  horizontFarbe: '#b6def8',
  himmelStaerke: 1.05,
  wolkenFarbe: '#ffffff',
};
const LICHT_MITTAG: LichtStimmung = {
  lichtFarbe: '#fffaf0',
  sonneStaerke: 1.15,
  schattenFarbe: '#d2e8ff',
  zenitFarbe: '#4aa3e8',
  horizontFarbe: '#a9d8f5',
  himmelStaerke: 1.12,
  wolkenFarbe: '#ffffff',
};
const LICHT_ABEND: LichtStimmung = {
  lichtFarbe: '#ffe8cc',
  sonneStaerke: 0.95,
  schattenFarbe: '#d6e4fa',
  zenitFarbe: '#5a9fe0',
  horizontFarbe: '#c4dff5',
  himmelStaerke: 1.04,
  wolkenFarbe: '#f6faff',
};

function zwischen(a: LichtStimmung, b: LichtStimmung, t: number): LichtStimmung {
  const f = runde(t, 0, 1);
  return {
    lichtFarbe: mische(a.lichtFarbe, b.lichtFarbe, f),
    sonneStaerke: a.sonneStaerke + (b.sonneStaerke - a.sonneStaerke) * f,
    schattenFarbe: mische(a.schattenFarbe, b.schattenFarbe, f),
    zenitFarbe: mische(a.zenitFarbe, b.zenitFarbe, f),
    horizontFarbe: mische(a.horizontFarbe, b.horizontFarbe, f),
    himmelStaerke: a.himmelStaerke + (b.himmelStaerke - a.himmelStaerke) * f,
    wolkenFarbe: mische(a.wolkenFarbe, b.wolkenFarbe, f),
  };
}

/**
 * v4.4: Leichter Tageslauf ueber einen Spieltag (Tagesanteil 0 bis 1, ein Tag = 20 s).
 * Erste Haelfte: Morgen -> Mittag -> Abend; zweite Haelfte: Abend -> Mittag -> Morgen.
 * Am Tageswechsel (0 = 1) ist die Stimmung gleich, sie springt also nicht.
 * Bei Pause bleibt der Tagesanteil stehen, damit auch das Licht.
 */
export function tagesLicht(anteil: number): LichtStimmung {
  const a = (((Number.isFinite(anteil) ? anteil : 0.25) % 1) + 1) % 1;
  // phase: 0 = Morgen, 1 = Abend; die zweite Tageshaelfte laeuft zurueck.
  const phase = a < 0.5 ? a * 2 : (1 - a) * 2;
  if (phase <= 0.5) return zwischen(LICHT_MORGEN, LICHT_MITTAG, phase * 2);
  return zwischen(LICHT_MITTAG, LICHT_ABEND, (phase - 0.5) * 2);
}

/** Wolkenzug: langsam nach Osten, am Kartenrand wieder von vorn. */
export function wolkenX(startX: number, zeit: number, geschwindigkeit: number, halbBreite: number): number {
  const spanne = halbBreite * 2 + 80;
  const x = startX + 40 + zeit * geschwindigkeit;
  return ((x % spanne) + spanne) % spanne - halbBreite - 40;
}
