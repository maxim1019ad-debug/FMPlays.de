import type { MoodId } from './vehicles.ts';

/**
 * Vollgas v0.8: Stimmung, dynamische Tageszeit, Regen und Nässe.
 * Reine Rechenfunktionen ohne Three.js, damit sie in Tests direkt prüfbar sind.
 */

export const MOOD_IDS: MoodId[] = ['day', 'evening', 'night', 'rain'];

/** Ein voller Umlauf Tag -> Abend -> Nacht -> Tag in Sekunden (12 min). */
export const DYNAMIC_CYCLE_SECONDS = 720;
/** Bis Nacht erreicht ist, dauert es die Hälfte des Umlaufs (6 min). */
export const DYNAMIC_DAY_TO_NIGHT_SECONDS = DYNAMIC_CYCLE_SECONDS * 0.5;

/** Grip-Faktor auf nasser Fahrbahn (mu 0,85 statt 1,0). */
export const WET_GRIP = 0.85;

const MOOD_LABEL: Record<MoodId, string> = {
  day: 'Tag',
  evening: 'Abend',
  night: 'Nacht',
  rain: 'Regen',
};

export function moodLabel(mood: MoodId): string {
  return MOOD_LABEL[mood] ?? 'Tag';
}

/** Nasse Fahrbahn: nur bei Regen. */
export function isWetMood(mood: MoodId): boolean {
  return mood === 'rain';
}

/** Gripfaktor der Fahrbahn: trocken 1, nass 0,85. */
export function gripFactor(wet: boolean): number {
  return wet ? WET_GRIP : 1;
}

/** Scheinwerfer an? Tag aus, Abend/Nacht/Regen an. */
export function headlightsOn(mood: MoodId): boolean {
  return mood !== 'day';
}

/** Wie viele Fußgänger sichtbar sind (Anteil 0..1): nachts und bei Regen weniger. */
export function pedFactor(mood: MoodId): number {
  if (mood === 'night') return 0.35;
  if (mood === 'rain') return 0.45;
  if (mood === 'evening') return 0.7;
  return 1;
}

/** Regenpartikel: am Handy deutlich weniger als am PC. */
export function rainDropCount(mood: MoodId, coarse: boolean): number {
  if (!isWetMood(mood)) return 0;
  return coarse ? 420 : 1150;
}

/** Wahrscheinlichkeit, dass ein Blitz in der nächsten Sekunde kommt (nur Regen). */
export function lightningChance(mood: MoodId): number {
  return isWetMood(mood) ? 1 / 9 : 0;
}

/** Nächste Wartezeit bis zum Blitz in Sekunden (6 bis 14 s), rng liefert 0..1. */
export function nextLightningDelay(rng: number): number {
  const r = Math.min(1, Math.max(0, Number.isFinite(rng) ? rng : 0));
  return 6 + r * 8;
}

// ---------- Dynamische Tageszeit ----------

/**
 * Tagesphase 0..1: 0 bis 0,35 Tag, 0,35 bis 0,5 Abend, 0,5 bis 1 Nacht.
 * Start 0 ist Mittag; nach 6 Minuten (halber Umlauf) ist es Nacht.
 */
export function moodForPhase(phase: number): 'day' | 'evening' | 'night' {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.35) return 'day';
  if (p < 0.5) return 'evening';
  return 'night';
}

/** Phase, die zur aktuellen Stimmung passt (Startpunkt für "Dynamisch"). */
export function phaseForMood(mood: MoodId): number {
  if (mood === 'evening') return 0.42;
  if (mood === 'night' || mood === 'rain') return 0.68;
  return 0.08;
}

/** Tagesphase um dt Sekunden weiterdrehen (mit Umlauf 0..1). */
export function stepPhase(phase: number, dt: number): number {
  const p = ((phase % 1) + 1) % 1;
  const step = Math.max(0, Number.isFinite(dt) ? dt : 0) / DYNAMIC_CYCLE_SECONDS;
  return (p + step) % 1;
}

/** Nächste Stimmung bei laufender Tageszeit. Regen bleibt Regen. */
export function moodForPhaseFrom(current: MoodId, phase: number): MoodId {
  if (current === 'rain') return 'rain';
  return moodForPhase(phase);
}

/** Sekunden bis von Tag (Phase 0) Nacht (Phase 0,5) erreicht ist. */
export function secondsDayToNight(): number {
  return DYNAMIC_DAY_TO_NIGHT_SECONDS;
}

// ---------- Speichern (Wetter bleibt nach Neuladen) ----------

export interface WeatherSave {
  mood: MoodId;
  dynamic: boolean;
}

/** Liest Stimmung und Dynamisch-Schalter aus einem gespeicherten Objekt. */
export function parseWeatherFields(raw: { mood?: unknown; dynamic?: unknown } | null | undefined, fallback: MoodId = 'evening'): WeatherSave {
  const moodRaw = typeof raw?.mood === 'string' ? raw.mood : null;
  const mood = (MOOD_IDS as string[]).includes(moodRaw ?? '') ? (moodRaw as MoodId) : fallback;
  return { mood, dynamic: raw?.dynamic === true };
}

/** Felder für localStorage (wird mit Fahrzeug und Ton zusammen gespeichert). */
export function weatherToStorage(save: WeatherSave): WeatherSave {
  return { mood: save.mood, dynamic: save.dynamic === true };
}

export function serializeWeather(save: WeatherSave): string {
  return JSON.stringify(weatherToStorage(save));
}

export function parseWeather(raw: string | null | undefined): WeatherSave {
  if (!raw) return { mood: 'evening', dynamic: false };
  try {
    return parseWeatherFields(JSON.parse(raw) as { mood?: unknown; dynamic?: unknown });
  } catch {
    return { mood: 'evening', dynamic: false };
  }
}
