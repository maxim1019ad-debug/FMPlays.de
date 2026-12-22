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

/** Wolkenzug: langsam nach Osten, am Kartenrand wieder von vorn. */
export function wolkenX(startX: number, zeit: number, geschwindigkeit: number, halbBreite: number): number {
  const spanne = halbBreite * 2 + 80;
  const x = startX + 40 + zeit * geschwindigkeit;
  return ((x % spanne) + spanne) % spanne - halbBreite - 40;
}
