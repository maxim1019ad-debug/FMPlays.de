// Haus- und Turm-Logik der 3D-Städte von "Europa-Krone".
// Reine Rechenfunktionen ohne DOM: Stufe, Häuserzahl, Türme, Hauptstadt-Fahne
// und die Bauteile einer Stadt (deterministisch aus der Stadt-ID).
import {landFarbe} from './welt';
import type {StadtAnzeige} from './staedteMathe';
import type {KameraHindernis} from './kamera';

export type BauteilArt = 'koerper' | 'dach' | 'fahne';

export interface StadtBauteil {
  art: BauteilArt;
  /** Versatz vom Stadtmittelpunkt in Metern. */
  dx: number;
  dz: number;
  /** Unterkante über dem Boden in Metern. */
  y: number;
  w: number;
  h: number;
  d: number;
  farbe: string;
  /** Turm oder Turm-Zubehör (v4.1): bleibt in der Ferne sichtbar, wenn Häuser ausgeblendet sind. */
  turm?: boolean;
}

/** Häuser je Stadtstufe 1 bis 10 (winziges Dorf bis große Stadt). */
export const HAUS_ANZAHL: readonly number[] = [2, 4, 6, 9, 12, 15, 19, 23, 27, 32];

const FARBEN_DORF = ['#eadfcd', '#dfd1b8', '#e6d6bd'];
const FARBEN_STADT = ['#dce2e8', '#c2ccd6', '#aab6c2', '#e8edf2'];
const DAECHER_DORF = ['#8a4a3a', '#7a4a36', '#96523d'];
const DAECHER_STADT = ['#39424e', '#4a5563', '#8a4a3a'];

function clampGanz(wert: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(wert)));
}

/** Stadtstufe 1 bis 10: vorhandene Stufe aus dem Spiel, sonst aus der Einwohnerzahl geschätzt. */
export function stadtStufe(stadt: Pick<StadtAnzeige, 'stufe' | 'einwohner'>): number {
  if (typeof stadt.stufe === 'number' && Number.isFinite(stadt.stufe)) {
    return clampGanz(stadt.stufe, 1, 10);
  }
  const pop = Math.max(1, Number.isFinite(stadt.einwohner) ? stadt.einwohner : 1);
  const minPop = Math.log10(800);
  const maxPop = Math.log10(15_000_000);
  const t = Math.min(1, Math.max(0, (Math.log10(pop) - minPop) / (maxPop - minPop)));
  return clampGanz(1 + t * 9, 1, 10);
}

/** Anzahl der Häuser für eine Stufe (1 bis 10). */
export function hausAnzahl(stufe: number): number {
  const s = clampGanz(Number.isFinite(stufe) ? stufe : 1, 1, 10);
  return HAUS_ANZAHL[s - 1];
}

/** Türme je Stufe (nicht Hauptstädte), v4.1: 1 Turm bei Stufe 1-2, 2 Türme bei Stufe 3-4, 3 ab Stufe 5. */
export function turmAnzahl(stufe: number): number {
  const s = clampGanz(Number.isFinite(stufe) ? stufe : 1, 1, 10);
  if (s <= 2) return 1;
  if (s <= 4) return 2;
  return 3;
}

/** Höhe des Hauptstadt-Turms in Metern (etwas niedriger und schlanker als früher). */
export const HAUPTSTADT_TURM_HOEHE = 6.2;
export const HAUPTSTADT_TURM_ZUSATZ = 0.3;

export function turmHoehe(stufe: number, capital: boolean): number {
  const s = clampGanz(Number.isFinite(stufe) ? stufe : 1, 1, 10);
  if (capital) return HAUPTSTADT_TURM_HOEHE + (s - 5) * HAUPTSTADT_TURM_ZUSATZ;
  return 3.4 + s * 0.45;
}

/** Flaggenfarbe der Hauptstadt: Landesfarbe aus den Kartendaten. */
export function hauptstadtFlagge(landId: string): string {
  return landFarbe(landId);
}

/** Fußabdruck-Radius der Stadt in Metern (wächst mit der Stufe). */
export function stadtRadius(stufe: number): number {
  const s = clampGanz(Number.isFinite(stufe) ? stufe : 1, 1, 10);
  return 1.7 + (s - 1) * 0.25;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Bauteile einer Stadt: Häuser je Stufe, Türme, Fahne ab Stufe 3, bei Hauptstädten Turm mit Fahne. */
export function stadtBauteile(stadt: StadtAnzeige, capital?: boolean): StadtBauteil[] {
  const istHauptstadt = capital ?? Boolean(stadt.capital);
  const stufe = stadtStufe(stadt);
  const rng = mulberry32(hashText(stadt.id + '|' + stadt.name));
  const teile: StadtBauteil[] = [];
  const dorf = stufe <= 3;
  const koerperFarben = dorf ? FARBEN_DORF : FARBEN_STADT;
  const dachFarben = dorf ? DAECHER_DORF : DAECHER_STADT;
  const radius = stadtRadius(stufe);
  const skala = 0.85 + stufe * 0.065;

  // Häuser auf lockeren Ringen um den Stadtmittelpunkt.
  const anzahl = hausAnzahl(stufe);
  const ringe = Math.max(1, Math.min(4, Math.ceil(stufe / 2.6)));
  for (let i = 0; i < anzahl; i++) {
    const ring = i % ringe;
    const ringRadius = 1.95 + (ringe === 1 ? 0 : (ring / (ringe - 1)) * (radius - 1.95));
    const winkel = (i / anzahl) * Math.PI * 2 + rng() * 1.4;
    const r = ringRadius + (rng() - 0.5) * 0.5;
    const dx = Math.cos(winkel) * r;
    const dz = Math.sin(winkel) * r;
    const w = 0.52 + rng() * 0.3;
    const d = 0.52 + rng() * 0.3;
    const h = (0.95 + rng() * 0.45) * skala;
    teile.push({
      art: 'koerper',
      dx,
      dz,
      y: 0,
      w,
      h,
      d,
      farbe: koerperFarben[Math.floor(rng() * koerperFarben.length)],
    });
    teile.push({
      art: 'dach',
      dx,
      dz,
      y: h,
      w: w * 1.12,
      h: 0.2 + rng() * 0.08,
      d: d * 1.12,
      farbe: dachFarben[Math.floor(rng() * dachFarben.length)],
    });
  }

  // Türme: 1 Turm bei Stufe 1-2, 2 Türme bei Stufe 3-4, 3 Türme ab Stufe 5.
  const türme = istHauptstadt ? 0 : turmAnzahl(stufe);
  for (let i = 0; i < türme; i++) {
    const winkel = rng() * Math.PI * 2;
    const r = 1.1 + rng() * (radius - 2.2);
    const dx = Math.cos(winkel) * r;
    const dz = Math.sin(winkel) * r;
    const h = turmHoehe(stufe, false);
    const w = 0.82;
    teile.push({art: 'koerper', dx, dz, y: 0, w, h, d: w, farbe: '#dce2e8', turm: true});
    teile.push({art: 'dach', dx, dz, y: h, w: 0.96, h: 0.24, d: 0.96, farbe: '#39424e', turm: true});
  }

  // Hauptstadt: schlanker Turm in der Mitte und kleinere Fahne in Landesfarbe obenauf.
  if (istHauptstadt) {
    const hoehe = turmHoehe(stufe, true);
    teile.push({art: 'koerper', dx: 0, dz: 0, y: 0, w: 0.58, h: hoehe, d: 0.58, farbe: '#eef2f6', turm: true});
    // Farbiges Band unter der Turmspitze in Landesfarbe.
    teile.push({art: 'dach', dx: 0, dz: 0, y: hoehe - 1.1, w: 0.66, h: 0.5, d: 0.66, farbe: hauptstadtFlagge(stadt.landId), turm: true});
    teile.push({art: 'dach', dx: 0, dz: 0, y: hoehe, w: 0.72, h: 0.22, d: 0.72, farbe: '#39424e', turm: true});
    // Kleinere Fahne in Landesfarbe seitlich am Turm, damit man sie aus jeder Blickrichtung sieht.
    const fahneY = Math.max(2.4, hoehe - 2.4);
    teile.push({
      art: 'fahne',
      dx: 0.06 + 1.1 / 2,
      dz: 0,
      y: fahneY,
      w: 1.1,
      h: 0.68,
      d: 0.06,
      farbe: hauptstadtFlagge(stadt.landId),
    });
    teile.push({art: 'dach', dx: 0.06, dz: 0, y: fahneY, w: 0.07, h: 0.7, d: 0.07, farbe: '#f4f6f8', turm: true});
    // Kurzer Mast mit kleiner Wimpelspitze obenauf.
    teile.push({art: 'dach', dx: 0, dz: 0, y: hoehe + 0.22, w: 0.06, h: 0.8, d: 0.06, farbe: '#f4f6f8', turm: true});
  }

  // Ab Stufe 3 (mit eigenem Turm) bekommt jede Stadt eine Fahne in Landesfarbe auf den höchsten Turm
  // (v4.1: Stufe 1-2 ohne Fahne, alle Flaggen in EINEM InstancedMesh, ohne Animation).
  if (!istHauptstadt && stufe >= 3) {
    let hoechster: {dx: number; dz: number; h: number} | null = null;
    for (const t of teile) {
      if (t.art !== 'koerper' || !t.turm) continue;
      if (!hoechster || t.h > hoechster.h) hoechster = {dx: t.dx, dz: t.dz, h: t.h};
    }
    if (hoechster) {
      teile.push({art: 'dach', dx: hoechster.dx, dz: hoechster.dz, y: hoechster.h + 0.24, w: 0.06, h: 0.7, d: 0.06, farbe: '#f4f6f8', turm: true});
      teile.push({
        art: 'fahne',
        dx: hoechster.dx + 0.03 + 0.42,
        dz: hoechster.dz,
        y: hoechster.h + 0.42,
        w: 0.84,
        h: 0.52,
        d: 0.05,
        farbe: hauptstadtFlagge(stadt.landId),
      });
    }
  }

  return teile;
}

/** Sichtbare Höhe einer Stadt (für das Namensschild). */
export function stadtHoehe(stadt: StadtAnzeige, capital?: boolean): number {
  let hoehe = 0;
  for (const teil of stadtBauteile(stadt, capital)) {
    if (teil.art === 'fahne') continue;
    hoehe = Math.max(hoehe, teil.y + teil.h);
  }
  return hoehe;
}

/** Hindernisse (Körper von Häusern und Türmen) für die Kamerakollision. */
export function hindernisseAusStaedten(
  staedte: readonly StadtAnzeige[],
  position: (stadt: StadtAnzeige) => {x: number; z: number},
): KameraHindernis[] {
  const liste: KameraHindernis[] = [];
  for (const stadt of staedte) {
    const pos = position(stadt);
    for (const teil of stadtBauteile(stadt)) {
      if (teil.art !== 'koerper') continue;
      liste.push({
        x: pos.x + teil.dx,
        z: pos.z + teil.dz,
        r: Math.max(teil.w, teil.d) * 0.62,
        h: teil.y + teil.h,
      });
    }
  }
  return liste;
}
