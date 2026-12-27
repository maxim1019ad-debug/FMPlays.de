/** Qualitätsstufen der Welt. Reine Werte ohne Three.js, damit testbar. */
export type QualityLevel = 'niedrig' | 'mittel' | 'hoch' | 'ultra';

export interface QualitySettings {
  level: QualityLevel;
  /** Sichtbarer Name. */
  label: string;
  /** Unterzellen pro Rasterzelle (1 = grob, 4 = fein). */
  resolution: number;
  /** Anzahl Bäume, Büsche und Felsen. */
  trees: number;
  bushes: number;
  rocks: number;
  /** Anzahl Wolken. */
  clouds: number;
  /** Echtzeit-Schatten. */
  shadows: boolean;
  shadowMapSize: number;
  /** Wellen im Wasser. */
  waterWaves: boolean;
  /** Häuser pro Stadt (Hauptstädte bekommen mehr). */
  housesPerCity: number;
}

export const QUALITY_ORDER: QualityLevel[] = ['niedrig', 'mittel', 'hoch', 'ultra'];

export const QUALITY_SETTINGS: Record<QualityLevel, QualitySettings> = {
  niedrig: {
    level: 'niedrig',
    label: 'Niedrig',
    resolution: 1,
    trees: 320,
    bushes: 110,
    rocks: 70,
    clouds: 8,
    shadows: false,
    shadowMapSize: 512,
    waterWaves: false,
    housesPerCity: 3,
  },
  mittel: {
    level: 'mittel',
    label: 'Mittel',
    resolution: 2,
    trees: 850,
    bushes: 300,
    rocks: 200,
    clouds: 12,
    shadows: false,
    shadowMapSize: 1024,
    waterWaves: true,
    housesPerCity: 4,
  },
  hoch: {
    level: 'hoch',
    label: 'Hoch',
    resolution: 3,
    trees: 1700,
    bushes: 600,
    rocks: 420,
    clouds: 18,
    shadows: true,
    shadowMapSize: 1024,
    waterWaves: true,
    housesPerCity: 6,
  },
  ultra: {
    level: 'ultra',
    label: 'Ultra',
    resolution: 4,
    trees: 2800,
    bushes: 1000,
    rocks: 720,
    clouds: 26,
    shadows: true,
    shadowMapSize: 2048,
    waterWaves: true,
    housesPerCity: 8,
  },
};

export const QUALITY_STORAGE_KEY = 'fmplays_europa_quality';

/** Wandelt einen beliebigen Text in eine gültige Stufe um (oder null). */
export function parseQuality(value: string | null | undefined): QualityLevel | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  for (const level of QUALITY_ORDER) {
    if (normalized === level) return level;
  }
  return null;
}

export interface DeviceHints {
  coarsePointer: boolean;
  viewportWidth: number;
  deviceMemory?: number;
}

/** Wählt eine passende Stufe: alte Handys bekommen niedrig, Computer hoch. */
export function defaultQuality(hints: DeviceHints): QualityLevel {
  const smallTouch = hints.coarsePointer || hints.viewportWidth < 700;
  if (smallTouch) {
    if (hints.deviceMemory !== undefined && hints.deviceMemory <= 2) return 'niedrig';
    if (hints.viewportWidth < 420) return 'niedrig';
    return 'mittel';
  }
  if (hints.deviceMemory !== undefined && hints.deviceMemory <= 4) return 'mittel';
  return 'hoch';
}

/** Speichert die gewählte Stufe und liest sie beim nächsten Start wieder. */
export function saveQuality(level: QualityLevel): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(QUALITY_STORAGE_KEY, level);
    }
  } catch {
    // Ohne Speicher startet das Spiel mit der Standardstufe.
  }
}

export function loadSavedQuality(): QualityLevel | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return parseQuality(window.localStorage.getItem(QUALITY_STORAGE_KEY));
    }
  } catch {
    // ignorieren
  }
  return null;
}
