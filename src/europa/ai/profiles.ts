import type { AiCountryProfile, AiDifficulty, CountryCode } from '../shared/types.ts';

/** Werte, die eine Schwierigkeitsstufe für Figuren und spätere Strategie festlegt. */
export interface AiDifficultyPreset {
  difficulty: AiDifficulty;
  label: string;
  /** Laufgeschwindigkeit der Figuren in Welt-Einheiten pro Sekunde. */
  speed: number;
  /** Wie lange eine Figur etwa bis zur nächsten Entscheidung läuft (Sekunden). */
  decisionMinSec: number;
  decisionMaxSec: number;
  /** Chance, an einem Ziel eine Pause zu machen (0 bis 1). */
  pauseChance: number;
  pauseMinSec: number;
  pauseMaxSec: number;
  /** Chance auf einen Umweg oder eine falsche Abzweigung (menschliche Fehler). */
  errorChance: number;
  /** Kurze Bedenkzeit vor dem Loslaufen (Sekunden). */
  reactionSec: number;
  /** Anzahl Figuren für dieses Land (eine kleine Gruppe). */
  figures: number;
  aggression: number;
  caution: number;
  expansion: number;
}

/** Erweiterte Profilwerte eines Landes, die der KI-Controller direkt nutzt. */
export interface AiCountryBehaviorProfile extends AiCountryProfile {
  label: string;
  speed: number;
  decisionMinSec: number;
  decisionMaxSec: number;
  pauseChance: number;
  pauseMinSec: number;
  pauseMaxSec: number;
  errorChance: number;
  reactionSec: number;
  figureCount: number;
}

/**
 * Vier Stufen von leicht bis profi.
 * Leicht: langsam, viele Pausen, viele Umwege, wenig angriffslustig.
 * Profi: schnell, kurze Entscheidungen, kaum Fehler, sehr angriffslustig.
 */
export const DIFFICULTY_PRESETS: Record<AiDifficulty, AiDifficultyPreset> = {
  leicht: {
    difficulty: 'leicht',
    label: 'Leicht',
    speed: 1.7,
    decisionMinSec: 3.2,
    decisionMaxSec: 6.4,
    pauseChance: 0.45,
    pauseMinSec: 1.1,
    pauseMaxSec: 2.8,
    errorChance: 0.34,
    reactionSec: 0.7,
    figures: 2,
    aggression: 0.2,
    caution: 0.78,
    expansion: 0.25,
  },
  normal: {
    difficulty: 'normal',
    label: 'Normal',
    speed: 2.2,
    decisionMinSec: 2.4,
    decisionMaxSec: 4.8,
    pauseChance: 0.3,
    pauseMinSec: 0.8,
    pauseMaxSec: 2.0,
    errorChance: 0.2,
    reactionSec: 0.45,
    figures: 3,
    aggression: 0.45,
    caution: 0.55,
    expansion: 0.5,
  },
  schwer: {
    difficulty: 'schwer',
    label: 'Schwer',
    speed: 2.7,
    decisionMinSec: 1.8,
    decisionMaxSec: 3.4,
    pauseChance: 0.18,
    pauseMinSec: 0.5,
    pauseMaxSec: 1.3,
    errorChance: 0.11,
    reactionSec: 0.28,
    figures: 3,
    aggression: 0.7,
    caution: 0.35,
    expansion: 0.72,
  },
  profi: {
    difficulty: 'profi',
    label: 'Profi',
    speed: 3.2,
    decisionMinSec: 1.2,
    decisionMaxSec: 2.4,
    pauseChance: 0.08,
    pauseMinSec: 0.3,
    pauseMaxSec: 0.8,
    errorChance: 0.05,
    reactionSec: 0.16,
    figures: 4,
    aggression: 0.88,
    caution: 0.2,
    expansion: 0.92,
  },
};

export const AI_DIFFICULTIES: AiDifficulty[] = ['leicht', 'normal', 'schwer', 'profi'];

/** Anteil der Länder je Schwierigkeit (summiert sich auf 1). */
const DIFFICULTY_SHARE: Record<AiDifficulty, number> = {
  profi: 0.14,
  schwer: 0.26,
  normal: 0.34,
  leicht: 0.26,
};

export function difficultyPreset(difficulty: AiDifficulty): AiDifficultyPreset {
  return DIFFICULTY_PRESETS[difficulty];
}

/** Kleiner stabiler Hash, damit jedes Land immer dasselbe Profil bekommt. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Baut aus Schwierigkeit und Ländercode ein leicht variiertes Profil. */
export function createCountryProfile(country: CountryCode, difficulty: AiDifficulty): AiCountryBehaviorProfile {
  const preset = DIFFICULTY_PRESETS[difficulty];
  const h = hashString(`${country}:${difficulty}`);
  // Jitter -0.08 bis +0.08, damit nicht alle Länder derselben Stufe gleich spielen.
  const jitter = ((h % 1000) / 999 - 0.5) * 0.16;
  const speedJitter = (((h >>> 10) % 1000) / 999 - 0.5) * 0.1;
  return {
    country,
    difficulty,
    label: preset.label,
    aggression: round2(clamp01(preset.aggression + jitter)),
    caution: round2(clamp01(preset.caution - jitter * 0.7)),
    expansion: round2(clamp01(preset.expansion + jitter * 0.5)),
    speed: round2(preset.speed * (1 + speedJitter)),
    decisionMinSec: preset.decisionMinSec,
    decisionMaxSec: preset.decisionMaxSec,
    pauseChance: preset.pauseChance,
    pauseMinSec: preset.pauseMinSec,
    pauseMaxSec: preset.pauseMaxSec,
    errorChance: preset.errorChance,
    reactionSec: preset.reactionSec,
    figureCount: preset.figures,
  };
}

/**
 * Verteilt die Schwierigkeiten stabil auf alle Länder: die Länder mit dem
 * höchsten Hash werden profi, danach schwer, normal und leicht.
 */
export function createCountryProfiles(codes: CountryCode[]): Record<CountryCode, AiCountryBehaviorProfile> {
  const unique = [...new Set(codes)].sort();
  const ranked = unique
    .map((code) => ({ code, rank: hashString(`difficulty:${code}`) }))
    .sort((a, b) => b.rank - a.rank || a.code.localeCompare(b.code));

  const n = ranked.length;
  const profi = Math.round(n * DIFFICULTY_SHARE.profi);
  const schwer = Math.round(n * DIFFICULTY_SHARE.schwer);
  const normal = Math.round(n * DIFFICULTY_SHARE.normal);

  const profiles: Record<CountryCode, AiCountryBehaviorProfile> = {};
  ranked.forEach((entry, index) => {
    let difficulty: AiDifficulty = 'leicht';
    if (index < profi) difficulty = 'profi';
    else if (index < profi + schwer) difficulty = 'schwer';
    else if (index < profi + schwer + normal) difficulty = 'normal';
    profiles[entry.code] = createCountryProfile(entry.code, difficulty);
  });
  return profiles;
}

/** Wie ein Land im späteren Strategie-Modus gewichtet handeln soll (0 bis 1). */
export function strategyTendencies(profile: AiCountryBehaviorProfile): {
  attack: number;
  defend: number;
  expand: number;
  pace: number;
} {
  const preset = DIFFICULTY_PRESETS[profile.difficulty];
  return {
    attack: profile.aggression,
    defend: profile.caution,
    expand: profile.expansion,
    pace: clamp01((preset.speed - 1.5) / 2),
  };
}
