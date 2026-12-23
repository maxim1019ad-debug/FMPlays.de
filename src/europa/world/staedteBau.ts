// Haus-Logik der 3D-Städte von "Europa-Krone".
// Reine Rechenfunktionen ohne DOM: Stufe, Häuserzahl, Fußabdruck und die Bauteile
// einer Stadt (deterministisch aus der Stadt-ID). v5.5: schlichte Städte – keine Türme,
// Masten oder Fahnen mehr, nur kleine Häuser rund um den weißen Stadt-Punkt.
import type {StadtAnzeige} from './staedteMathe';
import type {KameraHindernis} from './kamera';

export type BauteilArt = 'koerper' | 'dach';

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
}

/** Häuser je Stadtstufe 1 bis 10 (winziges Dorf bis große Stadt). */
export const HAUS_ANZAHL: readonly number[] = [2, 4, 6, 9, 12, 15, 19, 23, 27, 32];

const FARBEN_DORF = ['#f0e2c8', '#e6d4b0', '#eedbb8'];
const FARBEN_STADT = ['#f2ede2', '#ded6c6', '#d2c8b6', '#f6f2e8'];
const DAECHER_DORF = ['#a84f3a', '#8e4a32', '#b25a3c'];
const DAECHER_STADT = ['#7c4a3a', '#8a4a3a', '#b25a3c'];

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

/** Bauteile einer Stadt: kleine Häuser auf lockeren Ringen um den Stadtmittelpunkt. */
export function stadtBauteile(stadt: StadtAnzeige): StadtBauteil[] {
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

  return teile;
}

/** Sichtbare Höhe einer Stadt (für das Namensschild). */
export function stadtHoehe(stadt: StadtAnzeige): number {
  let hoehe = 0;
  for (const teil of stadtBauteile(stadt)) {
    hoehe = Math.max(hoehe, teil.y + teil.h);
  }
  return hoehe;
}

/** Hindernisse (Körper von Häusern) für die Kamerakollision. */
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
