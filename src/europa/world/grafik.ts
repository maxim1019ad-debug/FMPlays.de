// Europa-Krone – Grafik-Qualitätsstufen (v6.6): niedrig, mittel, hoch, ultra.
// Reine Logik ohne DOM und ohne Three.js, damit Stufen und Speichern testbar sind.
// Klötzchen-Look bleibt in allen Stufen; die Stufen ändern nur Aufwand und Detailgrad.
import type {StorageLike} from '../game/storage';

export const GRAFIK_SPEICHER_KEY = 'europa-krone.grafik';

export type GrafikStufe = 'niedrig' | 'mittel' | 'hoch' | 'ultra';

/** Feste Reihenfolge: von wenig Aufwand (niedrig) bis alles an (ultra). */
export const GRAFIK_STUFEN: readonly GrafikStufe[] = ['niedrig', 'mittel', 'hoch', 'ultra'];

export const GRAFIK_NAMEN: Readonly<Record<GrafikStufe, string>> = {
  niedrig: 'Niedrig',
  mittel: 'Mittel',
  hoch: 'Hoch',
  ultra: 'Ultra',
};

export interface GrafikWerte {
  stufe: GrafikStufe;
  /** Schattenkarte an? (niedrig = aus) */
  schatten: boolean;
  /** Kantenglättung beim Start (nur PC, auf Handy wie bisher aus). */
  kantenGlaettung: boolean;
  /** Auflösung der Schattenkarte in Pixeln (0 = keine Schatten). */
  schattenKarte: number;
  /** Größtes Pixelverhältnis (Bildpunkte je CSS-Pixel). */
  pixelRatio: number;
  /** Zahl der gezeichneten Bäume (Objektzahl, live änderbar). */
  baeume: number;
  /** Zahl der Wolkenflächen über der Karte (0 = aus). */
  wolken: number;
  /** Sichtweite der Kamera im Laufmodus in Metern. */
  sichtweite: number;
  /** Nebel (Dunst) Nah- und Fernwert in Metern. */
  nebelNah: number;
  nebelFern: number;
  /** Wellenaufwand im Wasser-Shader (0 = zwei ruhige Wellen, 2,2 = feinste Wellen). */
  wasserWellen: number;
  /** Stärke von Himmelsspiegelung und Glanz im Wasser (0 = kein Glanz). */
  wasserSpiegel: number;
  /** Höchstzahl der Stadtschilder im Laufmodus. */
  labelsLauf: number;
  /** Höchstzahl der Stadtschilder in der Kartenansicht. */
  labelsKarte: number;
  /** Größter Abstand in Metern, in dem im Laufmodus noch Stadtschilder stehen. */
  labelAbstand: number;
  /** Höchstzahl der Bewegungsschilder gleichzeitig. */
  bewegungsSchilder: number;
  /** Höchstzahl der gezeichneten Bewegungen gleichzeitig. */
  bewegungen: number;
  /** Abstand in Metern, bis zu dem Häuser einer Stadt gezeigt werden. */
  hausLod: number;
  /** Abstand in Metern, bis zu dem Truppen als Figuren (statt Farbklecks) gezeigt werden. */
  figurNah: number;
  /** Weiche Schattenkreise unter Bäumen an? */
  dekoSchatten: boolean;
  /** Werfen Bäume Schatten über die Schattenkarte? */
  baumSchatten: boolean;
}

/** Standard: mittel auf dem Handy, hoch auf dem PC. Download-Fassung startet auf hoch. */
export function standardGrafikStufe(mobil: boolean, download = false): GrafikStufe {
  if (download) return 'hoch';
  return mobil ? 'mittel' : 'hoch';
}

/** Erkennt ein Handy/Tablet grob wie die Laufwelt (grober Zeiger oder kleiner Bildschirm). */
export function istMobilGeraet(): boolean {
  if (typeof window === 'undefined') return false;
  const grob = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const klein = Math.min(window.screen?.width ?? 1280, window.screen?.height ?? 720) < 820;
  return grob || klein;
}

export function istGrafikStufe(wert: unknown): wert is GrafikStufe {
  return wert === 'niedrig' || wert === 'mittel' || wert === 'hoch' || wert === 'ultra';
}

/** Unbekannte oder kaputte Werte werden zu null (Aufrufer nimmt den Standard). */
export function normalisiereGrafikStufe(wert: unknown): GrafikStufe | null {
  if (!istGrafikStufe(wert)) return null;
  return wert;
}

/**
 * Feste Werte je Stufe. "mittel" entspricht dem bisherigen Stand (v5.x):
 * 600 Bäume auf dem Handy / 900 am PC, 8 Wolken, Schatten mit 1024er Karte,
 * Sicht 70..360 m, Wasser mit Spiegelung 1,0, 40/70 Schilder, 24 Bewegungsschilder, 120 Bewegungen.
 */
export function werteFuer(stufe: GrafikStufe, mobil: boolean): GrafikWerte {
  const s: GrafikStufe = istGrafikStufe(stufe) ? stufe : 'mittel';
  if (s === 'niedrig') {
    return {
      stufe: 'niedrig',
      schatten: false,
      kantenGlaettung: false,
      schattenKarte: 0,
      pixelRatio: 0.75,
      baeume: mobil ? 160 : 220,
      wolken: 0,
      sichtweite: 260,
      nebelNah: 35,
      nebelFern: 170,
      wasserWellen: 0,
      wasserSpiegel: 0,
      labelsLauf: 16,
      labelsKarte: 28,
      labelAbstand: 45,
      bewegungsSchilder: 8,
      bewegungen: 40,
      hausLod: 30,
      figurNah: 22,
      dekoSchatten: false,
      baumSchatten: false,
    };
  }
  if (s === 'hoch') {
    return {
      stufe: 'hoch',
      schatten: true,
      kantenGlaettung: true,
      schattenKarte: 2048,
      pixelRatio: 2,
      baeume: mobil ? 1500 : 1800,
      wolken: 12,
      sichtweite: 900,
      nebelNah: 110,
      nebelFern: 620,
      wasserWellen: 1.6,
      wasserSpiegel: 1.25,
      labelsLauf: 55,
      labelsKarte: 100,
      labelAbstand: 100,
      bewegungsSchilder: 36,
      bewegungen: 170,
      hausLod: 95,
      figurNah: 55,
      dekoSchatten: true,
      baumSchatten: true,
    };
  }
  if (s === 'ultra') {
    return {
      stufe: 'ultra',
      schatten: true,
      kantenGlaettung: true,
      schattenKarte: 4096,
      pixelRatio: 2,
      baeume: mobil ? 2200 : 2600,
      wolken: 20,
      sichtweite: 1500,
      nebelNah: 170,
      nebelFern: 1150,
      wasserWellen: 2.2,
      wasserSpiegel: 1.9,
      labelsLauf: 70,
      labelsKarte: 140,
      labelAbstand: 160,
      bewegungsSchilder: 48,
      bewegungen: 240,
      hausLod: 130,
      figurNah: 75,
      dekoSchatten: true,
      baumSchatten: true,
    };
  }
  // mittel = bisheriger Stand
  return {
    stufe: 'mittel',
    schatten: true,
    kantenGlaettung: true,
    schattenKarte: 1024,
    pixelRatio: 1.5,
    baeume: mobil ? 600 : 900,
    wolken: 8,
    sichtweite: 600,
    nebelNah: 70,
    nebelFern: 360,
    wasserWellen: 1,
    wasserSpiegel: 1,
    labelsLauf: 40,
    labelsKarte: 70,
    labelAbstand: 30,
    bewegungsSchilder: 24,
    bewegungen: 120,
    hausLod: 70,
    figurNah: 40,
    dekoSchatten: true,
    baumSchatten: true,
  };
}

/** Lädt die gespeicherte Stufe; fehlt sie oder ist sie kaputt, gilt der Standard des Geräts. */
export function ladeGrafikStufe(storage: StorageLike | null, mobil: boolean, download = false): GrafikStufe {
  const standard = standardGrafikStufe(mobil, download);
  if (!storage) return standard;
  let raw: string | null;
  try {
    raw = storage.getItem(GRAFIK_SPEICHER_KEY);
  } catch {
    return standard;
  }
  if (!raw) return standard;
  try {
    const daten = JSON.parse(raw) as unknown;
    if (typeof daten === 'string') return normalisiereGrafikStufe(daten) ?? standard;
    if (daten && typeof daten === 'object' && !Array.isArray(daten)) {
      return normalisiereGrafikStufe((daten as {stufe?: unknown}).stufe) ?? standard;
    }
  } catch {
    // Kaputter Text: Standard nehmen.
  }
  return standard;
}

/** Speichert die gewählte Stufe; false, wenn der Speicher voll oder gesperrt ist. */
export function speichereGrafikStufe(storage: StorageLike | null, stufe: GrafikStufe): boolean {
  if (!storage) return false;
  const sauber = normalisiereGrafikStufe(stufe);
  if (!sauber) return false;
  try {
    storage.setItem(GRAFIK_SPEICHER_KEY, JSON.stringify({stufe: sauber}));
    return true;
  } catch {
    return false;
  }
}

/** Schalter "Grafik automatisch anpassen": eigener Speicher-Schlüssel, Standard an. */
export const GRAFIK_AUTO_KEY = 'europa-krone.grafik-auto';
/** Unter dieser Bildrate wird automatisch eine Stufe heruntergeschaltet. */
export const GRAFIK_AUTO_MIN_FPS = 25;
/** Über dieser Bildrate wird automatisch eine Stufe hochgeschaltet. */
export const GRAFIK_AUTO_MAX_FPS = 55;

/** Lädt den Schalter; fehlt er oder ist er kaputt, ist die Automatik an. */
export function ladeGrafikAuto(storage: StorageLike | null): boolean {
  if (!storage) return true;
  let raw: string | null;
  try {
    raw = storage.getItem(GRAFIK_AUTO_KEY);
  } catch {
    return true;
  }
  if (!raw) return true;
  try {
    const daten = JSON.parse(raw) as unknown;
    if (typeof daten === 'boolean') return daten;
    if (daten && typeof daten === 'object' && !Array.isArray(daten)) {
      const an = (daten as {an?: unknown}).an;
      if (typeof an === 'boolean') return an;
    }
  } catch {
    // Kaputter Text: Standard an.
  }
  return true;
}

/** Speichert den Schalter; false, wenn der Speicher voll oder gesperrt ist. */
export function speichereGrafikAuto(storage: StorageLike | null, an: boolean): boolean {
  if (!storage) return false;
  try {
    storage.setItem(GRAFIK_AUTO_KEY, JSON.stringify({an: Boolean(an)}));
    return true;
  } catch {
    return false;
  }
}

/**
 * Zielstufe nach einer Leistungsmessung: unter 25 fps eine Stufe runter,
 * über 55 fps eine Stufe hoch, sonst bleibt es (null). Am Rand bleibt es auch null.
 */
export function autoGrafikZiel(stufe: GrafikStufe, fps: number): GrafikStufe | null {
  if (!Number.isFinite(fps) || fps <= 0) return null;
  const index = GRAFIK_STUFEN.indexOf(stufe);
  if (index < 0) return null;
  if (fps < GRAFIK_AUTO_MIN_FPS) return index > 0 ? GRAFIK_STUFEN[index - 1] : null;
  if (fps > GRAFIK_AUTO_MAX_FPS) return index < GRAFIK_STUFEN.length - 1 ? GRAFIK_STUFEN[index + 1] : null;
  return null;
}
