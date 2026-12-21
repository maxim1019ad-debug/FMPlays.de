// Nachbarschaften für "Europa-Krone".
// Landgrenzen werden aus einer Kantenliste gebaut, damit die Listen immer symmetrisch sind.
// Inseln haben keine Landgrenze, bekommen aber Seeweg-Nachbarn.
// Nachbarn ausserhalb Europas stehen getrennt in OUTSIDE_BORDERS (nur Landgrenzen).

export const ISLAND_COUNTRIES = ['gb', 'ie', 'is', 'mt', 'cy'] as const;

/** Landgrenzen innerhalb Europas, je Kante einmal. */
const LAND_BORDER_EDGES: ReadonlyArray<readonly [string, string]> = [
  ['pt', 'es'],
  ['es', 'fr'],
  ['es', 'ad'],
  ['fr', 'ad'],
  ['fr', 'mc'],
  ['fr', 'it'],
  ['fr', 'ch'],
  ['fr', 'de'],
  ['fr', 'lu'],
  ['fr', 'be'],
  ['it', 'ch'],
  ['it', 'at'],
  ['it', 'si'],
  ['it', 'sm'],
  ['it', 'va'],
  ['ch', 'de'],
  ['ch', 'at'],
  ['ch', 'li'],
  ['at', 'de'],
  ['at', 'cz'],
  ['at', 'sk'],
  ['at', 'hu'],
  ['at', 'si'],
  ['at', 'li'],
  ['de', 'dk'],
  ['de', 'pl'],
  ['de', 'cz'],
  ['de', 'nl'],
  ['de', 'be'],
  ['de', 'lu'],
  ['nl', 'be'],
  ['be', 'lu'],
  ['no', 'se'],
  ['no', 'fi'],
  ['no', 'ru'],
  ['se', 'fi'],
  ['fi', 'ru'],
  ['ee', 'lv'],
  ['ee', 'ru'],
  ['lv', 'lt'],
  ['lv', 'by'],
  ['lv', 'ru'],
  ['lt', 'by'],
  ['lt', 'pl'],
  ['lt', 'ru'], // Kaliningrad
  ['pl', 'cz'],
  ['pl', 'sk'],
  ['pl', 'ua'],
  ['pl', 'by'],
  ['pl', 'ru'], // Kaliningrad
  ['cz', 'sk'],
  ['sk', 'ua'],
  ['sk', 'hu'],
  ['hu', 'ua'],
  ['hu', 'ro'],
  ['hu', 'rs'],
  ['hu', 'hr'],
  ['hu', 'si'],
  ['si', 'hr'],
  ['hr', 'rs'],
  ['hr', 'ba'],
  ['hr', 'me'],
  ['ba', 'rs'],
  ['ba', 'me'],
  ['rs', 'me'],
  ['rs', 'xk'],
  ['rs', 'ro'],
  ['rs', 'bg'],
  ['rs', 'mk'],
  ['me', 'xk'],
  ['me', 'al'],
  ['xk', 'al'],
  ['xk', 'mk'],
  ['al', 'mk'],
  ['al', 'gr'],
  ['mk', 'gr'],
  ['mk', 'bg'],
  ['gr', 'bg'],
  ['gr', 'tr'],
  ['bg', 'tr'],
  ['bg', 'ro'],
  ['ro', 'md'],
  ['ro', 'ua'],
  ['md', 'ua'],
  ['ua', 'by'],
  ['ua', 'ru'],
  ['by', 'ru'],
];

/** Seeweg-Nachbarn für Inseln (nächste sinnvolle Länder über See). */
export const SEA_ROUTES: Readonly<Record<string, readonly string[]>> = {
  gb: ['ie', 'fr', 'be', 'nl', 'no', 'is'],
  ie: ['gb'],
  is: ['no', 'gb', 'ie', 'dk'],
  mt: ['it', 'gr'],
  cy: ['tr', 'gr'],
};

/** Landnachbarn ausserhalb Europas (nicht Teil der Europa-Karte). */
export const OUTSIDE_BORDERS: Readonly<Record<string, readonly string[]>> = {
  ru: ['ge', 'az', 'kz', 'cn', 'mn', 'kp'],
  tr: ['ge', 'am', 'az', 'ir', 'iq', 'sy'],
  es: ['ma'],
  fr: ['br', 'sr'],
};

/** Symmetrische Landnachbarn innerhalb Europas. */
export const LAND_BORDERS: Readonly<Record<string, readonly string[]>> = (() => {
  const map: Record<string, string[]> = {};
  for (const [a, b] of LAND_BORDER_EDGES) {
    if (!map[a]) map[a] = [];
    if (!map[b]) map[b] = [];
    if (!map[a].includes(b)) map[a].push(b);
    if (!map[b].includes(a)) map[b].push(a);
  }
  for (const key of Object.keys(map)) map[key].sort();
  return map;
})();

export function getLandNeighbors(iso2: string): readonly string[] {
  return LAND_BORDERS[iso2.toLowerCase()] ?? [];
}

export function getSeaNeighbors(iso2: string): readonly string[] {
  return SEA_ROUTES[iso2.toLowerCase()] ?? [];
}

export function getOutsideNeighbors(iso2: string): readonly string[] {
  return OUTSIDE_BORDERS[iso2.toLowerCase()] ?? [];
}

/** Alle Nachbarn eines Landes (Land + See, ohne "ausserhalb"). */
export function getAllNeighbors(iso2: string): string[] {
  return [...new Set([...getLandNeighbors(iso2), ...getSeaNeighbors(iso2)])];
}

export function hasLandBorder(a: string, b: string): boolean {
  return getLandNeighbors(a).includes(b.toLowerCase());
}

export function isIsland(iso2: string): boolean {
  return (ISLAND_COUNTRIES as readonly string[]).includes(iso2.toLowerCase());
}
