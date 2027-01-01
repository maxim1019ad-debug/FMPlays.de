/** Vollgas v1.24: Ruf-Level aus echten Sternen (höchste Wertung je Auftrag). */

export interface ReputationLevel {
  name: string;
  minStars: number;
}

export const REPUTATION_LEVELS: readonly ReputationLevel[] = [
  { name: 'Anfänger', minStars: 0 },
  { name: 'Kurvenjäger', minStars: 8 },
  { name: 'Passfahrer', minStars: 24 },
  { name: 'Vollgas-Legende', minStars: 48 },
];

export interface ReputationStatus {
  stars: number;
  name: string;
  minStars: number;
  nextName: string | null;
  nextMinStars: number | null;
  remaining: number;
  /** Fortschritt innerhalb der aktuellen Stufe, 0 bis 1. */
  progress: number;
}

/**
 * Leitet das Ruf-Level allein aus der Gesamtzahl echter Sterne ab.
 * Geld, Autos oder Challenges können das Level nicht verändern.
 */
export function reputationFor(stars: number): ReputationStatus {
  const safeStars = Math.max(0, Math.floor(Number.isFinite(stars) ? stars : 0));
  let index = 0;
  for (let i = 0; i < REPUTATION_LEVELS.length; i += 1) {
    if (safeStars >= REPUTATION_LEVELS[i]!.minStars) index = i;
  }
  const current = REPUTATION_LEVELS[index]!;
  const next = REPUTATION_LEVELS[index + 1] ?? null;
  if (!next) {
    return {
      stars: safeStars,
      name: current.name,
      minStars: current.minStars,
      nextName: null,
      nextMinStars: null,
      remaining: 0,
      progress: 1,
    };
  }
  const span = Math.max(1, next.minStars - current.minStars);
  const progress = Math.min(1, Math.max(0, (safeStars - current.minStars) / span));
  return {
    stars: safeStars,
    name: current.name,
    minStars: current.minStars,
    nextName: next.name,
    nextMinStars: next.minStars,
    remaining: Math.max(0, next.minStars - safeStars),
    progress,
  };
}
