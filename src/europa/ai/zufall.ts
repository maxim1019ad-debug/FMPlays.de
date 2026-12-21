// Europa-Krone – deterministischer Zufall fuer die KI (kein Math.random).

/** Stabiler Text-Hash (FNV-1a, 32 Bit). */
export function hashText(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Mischt Seed und Zusatzteile (Tick, Land-Id usw.) zu einer 32-Bit-Zahl. */
export function seedZahl(seed: number | string, ...teile: (string | number)[]): number {
  const text = [String(seed), ...teile.map(String)].join('|');
  const start = typeof seed === 'number' && Number.isFinite(seed) ? Math.floor(seed) >>> 0 : 0;
  return (hashText(text) ^ start) >>> 0;
}

/** Kleiner, schneller, deterministischer Zufallsgenerator (Werte 0..1). */
export function mulberry32(seed: number): () => number {
  let zustand = seed >>> 0;
  return () => {
    zustand = (zustand + 0x6d2b79f5) >>> 0;
    let t = zustand;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Zufallsgenerator je Seed, Tick und Land-Id. */
export function zufallsgenerator(seed: number | string | undefined, tick: number, landId: string): () => number {
  return mulberry32(seedZahl(seed ?? 1, tick, landId));
}
