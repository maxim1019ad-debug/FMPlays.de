// Biome der 3D-Karte von "Europa-Krone" (v5.0): Schnee, Sand, Wiese und Steppe.
// Reine Rechenfunktionen ohne DOM: aus Längengrad/Breitengrad kommt eine weiche
// Mischfarbe, damit der Boden nicht mehr wie flaches Plastik aussieht.

export type BiomArt = 'schnee' | 'sand' | 'wiese' | 'steppe';

export interface Farbe3 {
  r: number;
  g: number;
  b: number;
}

/** Grenzwerte der Biome (Grad). */
export const BIOM_GRENZEN = {
  /** Ab dieser Breite beginnt der Schnee im Norden (mit Wellenrand). */
  schneeNord: 62.2,
  /** Ab dieser Breite (plus Welle) beginnt der Sand im Süden. */
  sandSued: 43.9,
  /** Ab diesem Längengrad beginnt die Steppe im Osten. */
  steppeOst: 27.0,
  /** Bis zu dieser Breite reicht die Steppe. */
  steppeNord: 53.5,
} as const;

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Weicher Übergang 0 bis 1 zwischen a und b. */
function weich(x: number, a: number, b: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Wellenrand, damit die Biomgrenzen nicht wie Lineale aussehen. */
function welle(a: number, b: number, x: number): number {
  return a * Math.sin(x * 1.7) + b * Math.sin(x * 4.1 + 0.7);
}

const FARBE_SCHNEE: Farbe3 = {r: 238, g: 243, b: 250};
const FARBE_SCHNEE_TIEF: Farbe3 = {r: 205, g: 223, b: 242};
const FARBE_SAND: Farbe3 = {r: 226, g: 199, b: 148};
const FARBE_SAND_TIEF: Farbe3 = {r: 201, g: 171, b: 116};
const FARBE_WIESE: Farbe3 = {r: 134, g: 182, b: 94};
const FARBE_WIESE_TIEF: Farbe3 = {r: 102, g: 152, b: 76};
const FARBE_STEPPE: Farbe3 = {r: 204, g: 192, b: 122};
const FARBE_STEPPE_TIEF: Farbe3 = {r: 168, g: 164, b: 98};

function mische(a: Farbe3, b: Farbe3, t: number): Farbe3 {
  return {r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t};
}

/** Gewichte der vier Biome an einem Ort (Summe 1). */
export function biomGewichte(lon: number, lat: number): Record<BiomArt, number> {
  // Schnee: Norden (Skandinavien, Finnland, Nordrussland), Island, Alpen, Skanden.
  // Ruhige, weite Wellen statt feiner Zacken, damit der Schneerand weich ausläuft.
  const nordGrenze = BIOM_GRENZEN.schneeNord + 0.8 * Math.sin(lon * 0.8 + 0.4) + 0.25 * Math.sin(lon * 2.1 + 0.7);
  const nord = weich(lat, nordGrenze, nordGrenze + 2.4);
  const island = lon < -8 ? weich(lat, 62.2, 64.2) : 0;
  const alpenBand = Math.exp(-Math.pow((lat - (46.7 - 0.025 * (lon - 10))) / 0.8, 2));
  const alpen = weich(alpenBand * weich(lon, 5.6, 6.8) * (1 - weich(lon, 13.0, 14.8)), 0.32, 0.72);
  const skanden =
    weich(lat, 60.0, 61.8) * weich(lon, 4.2, 6.8) * (1 - weich(lon, 12.5, 15.5)) * (1 - weich(lat, 65.0, 67.0));
  const schnee = clamp01(Math.max(nord, island, alpen, skanden));

  // Sand: Mittelmeerraum (Spanien, Südeuropa, Nordafrika, Türkei).
  const sandGrenze = BIOM_GRENZEN.sandSued + welle(0.55, 0.25, lon);
  const sandSued = lon > -12 && lon < 46 ? weich(sandGrenze - lat, 0, 1.3) : 0;
  const sandOst = weich(lon, 30, 36) * weich(42.5 - lat, 0, 1.2);
  const sand = clamp01(Math.max(sandSued, sandOst)) * (1 - schnee);

  // Steppe: Osteuropa (Ukraine, Südrussland, Kasachstan).
  const steppe =
    weich(lon, BIOM_GRENZEN.steppeOst - 1.0, BIOM_GRENZEN.steppeOst + 2.0) *
    weich(lat, 43.6, 45.4) *
    (1 - weich(lat, BIOM_GRENZEN.steppeNord, BIOM_GRENZEN.steppeNord + 2.2)) *
    (1 - schnee) *
    (1 - sand);

  const wiese = clamp01(1 - schnee - sand - steppe);
  return {schnee, sand, wiese, steppe};
}

/** Klare Biomart an einem Ort (die mit dem größten Gewicht). */
export function biomArt(lon: number, lat: number): BiomArt {
  const g = biomGewichte(lon, lat);
  let beste: BiomArt = 'wiese';
  let wert = -1;
  for (const art of ['schnee', 'sand', 'wiese', 'steppe'] as const) {
    if (g[art] > wert) {
      wert = g[art];
      beste = art;
    }
  }
  return beste;
}

/**
 * Mischfarbe des Bodens an einem Ort (0 bis 255 je Kanal).
 * `variation` (0 bis 1) wählt zwischen heller und tiefer Nuance des Bioms.
 */
export function biomFarbe(lon: number, lat: number, variation = 0.5): Farbe3 {
  const g = biomGewichte(lon, lat);
  const v = clamp01(variation);
  const schnee = mische(FARBE_SCHNEE_TIEF, FARBE_SCHNEE, 0.35 + v * 0.65);
  const sand = mische(FARBE_SAND_TIEF, FARBE_SAND, 0.25 + v * 0.75);
  const wiese = mische(FARBE_WIESE_TIEF, FARBE_WIESE, 0.2 + v * 0.8);
  const steppe = mische(FARBE_STEPPE_TIEF, FARBE_STEPPE, 0.25 + v * 0.75);
  const r = schnee.r * g.schnee + sand.r * g.sand + wiese.r * g.wiese + steppe.r * g.steppe;
  const gg = schnee.g * g.schnee + sand.g * g.sand + wiese.g * g.wiese + steppe.g * g.steppe;
  const b = schnee.b * g.schnee + sand.b * g.sand + wiese.b * g.wiese + steppe.b * g.steppe;
  return {r, g: gg, b};
}

/** Streufarbe für feine Flecken im Boden (heller/dunkler Fleck je Biom). */
export function biomFleckFarbe(art: BiomArt, hell: boolean): Farbe3 {
  switch (art) {
    case 'schnee':
      return hell ? {r: 255, g: 255, b: 255} : {r: 170, g: 198, b: 228};
    case 'sand':
      return hell ? {r: 246, g: 228, b: 184} : {r: 168, g: 134, b: 86};
    case 'steppe':
      return hell ? {r: 214, g: 200, b: 132} : {r: 122, g: 122, b: 66};
    default:
      return hell ? {r: 168, g: 198, b: 108} : {r: 58, g: 104, b: 52};
  }
}
