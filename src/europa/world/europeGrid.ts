import type { CityDef, CountryDef } from '../shared/types.ts';

/** Meer-Zeichen im Raster. */
export const SEA = '.';

/**
 * Europakarte als Zeichenraster, 56 Spalten × 36 Zeilen.
 * Spalte c deckt Längengrad [c - 12, c - 11] ab, Zeile r Breitengrad [69 - r, 70 - r].
 * Jedes Zeichen ist ein Land (Code) oder Meer ('.').
 */
export const EUROPE_ROWS: string[] = [
  '..............................NNNNNNNNNNNNNRRRRRRRRRRRRR', // 70-69
  '............................NNSSSSNNfffffffRRRRRRRRRRRRR', // 69-68
  '..........................NNSSSSSSSSffffffRRRRRRRRRRRRRR', // 68-67
  '.........................NNSSSSSSSSSffffffRRRRRRRRRRRRRR', // 67-66
  '........................NNSSSSSSSSS..ffffffRRRRRRRRRRRRR', // 66-65
  '......................NNNSSSSSSSS...ffffffffRRRRRRRRRRRR', // 65-64
  '....................NNNNNSSSSSSS...fffffffffRRRRRRRRRRRR', // 64-63
  '..................NNNNNNSSSSSS....fffffffffRRRRRRRRRRRRR', // 63-62
  '.................NNNNNNNSSSSS.....ffffffffRRRRRRRRRRRRRR', // 62-61
  '..........K......NNNNNNNSSSSSS...fffffffRRRRRRRRRRRRRRRR', // 61-60
  '.................NNNNNN.SSSSSSS...EEEEEERRRRRRRRRRRRRRRR', // 60-59
  '.......KK........NNNN..SSSSSSS....EEEEEERRRRRRRRRRRRRRRR', // 59-58
  '......KKKK...........DD.SSSSS....LLLLLL.RRRRRRRRRRRRRRRR', // 58-57
  '......KKKK..........DD...SSS.....LLLLLLLRRRRRRRRRRRRRRRR', // 57-56
  '......KKKK..........DD.DDS.......TTTTT.BBBBRRRRRRRRRRRRR', // 56-55
  '..eeKKK..KK.........GGG......PP...TTTTBBBBBBRRRRRRRRRRRR', // 55-54
  '..eeee.KKKKK.......GGGGGGGPPPPPPPPPPBBBBBBBBRRRRRRRRRRRR', // 54-53
  '..eeee..KKKKKK..HHHGGGGGGGPPPPPPPPPPBBBBBBBUURRRRRRRRRRR', // 53-52
  '..e......KKKKK..HHGGGGGGGGGPPPPPPPPPUUUUUUUUUURRRRRRRRRR', // 52-51
  '......KKKKKKKFFJJJGGGGGGGCCCCCPPPPPPUUUUUUUUUUURRRRRRRRR', // 51-50
  '............FFFFFFGGGGGGCCCCCCCPPPPUUUUUUUUUUURRRRRRRRRR', // 50-49
  '.......FFFFFFFFFFFFFGGGGGGAAAVVVVVUUUUUUUUUUURRRRRRRRRRR', // 49-48
  '.........FFFFFFFFFFWWWAAAAAA.MMMrrrrrrrrUUUUURRRRRRRRRRR', // 48-47
  '..........FFFFFFFFWWWIIIIsssMMMMrrrrrrrrUUUUUURRRRRRRRRR', // 47-46
  '...........FFFFFFFFIIIIII.sccccZZrrrrrrrUU....URRRRRRRRR', // 46-45
  '..........FFFFFFFFFIIIII...czzzzZZZrrrrrr........RRRRRRR', // 45-44
  '...YYYYY..FFFFFFFF....IIII..zzzZZZbbbbbbb...............', // 44-43
  '...YYYYYYYYYYYF......F.IIII...cnZZbbbbb.................', // 43-42
  '..OOOOYYYYYYYY..........IIII...ndddbb..tttttttttt.......', // 42-41
  '..OOOYYYYYYYY.......II....IIII.nnggg..tttttttttttttttttt', // 41-40
  '..OOOYYYYYYY.YYY....I......II...gggg...ttttttttttttttttt', // 40-39
  '..OOOYYYYYYY................I....ggg..tttttttttttttttttt', // 39-38
  '..OOOYYYYYY.............III......ggg...ttttttttttttttttt', // 38-37
  '......YY................................................', // 37-36
  '...................................ggg..................', // 36-35
  '........................................................', // 35-34
];

/** Länder mit sichtbarem Namen, Blockfarbe und Blockhöhe. */
export const COUNTRIES: CountryDef[] = [
  { code: 'N', name: 'Norwegen', color: '#6f8aa6', height: 1.5 },
  { code: 'S', name: 'Schweden', color: '#4f7fb0', height: 1.0 },
  { code: 'f', name: 'Finnland', color: '#b9c9d6', height: 0.95 },
  { code: 'D', name: 'Dänemark', color: '#b85a63', height: 0.8 },
  { code: 'E', name: 'Estland', color: '#6fa3b5', height: 0.8 },
  { code: 'L', name: 'Lettland', color: '#8f6aa0', height: 0.8 },
  { code: 'T', name: 'Litauen', color: '#b59454', height: 0.85 },
  { code: 'B', name: 'Belarus', color: '#7d9a6c', height: 0.85 },
  { code: 'U', name: 'Ukraine', color: '#cdb066', height: 0.9 },
  { code: 'R', name: 'Russland', color: '#9a887c', height: 0.85 },
  { code: 'P', name: 'Polen', color: '#c78b98', height: 0.9 },
  { code: 'G', name: 'Deutschland', color: '#5a917c', height: 0.85 },
  { code: 'H', name: 'Niederlande', color: '#d18f58', height: 0.8 },
  { code: 'J', name: 'Belgien', color: '#cdb65e', height: 0.8 },
  { code: 'C', name: 'Tschechien', color: '#a67c5c', height: 0.95 },
  { code: 'A', name: 'Österreich', color: '#cfc9ba', height: 1.6 },
  { code: 'W', name: 'Schweiz', color: '#b3555a', height: 1.9 },
  { code: 'I', name: 'Italien', color: '#5e9a68', height: 1.25 },
  { code: 'K', name: 'Großbritannien', color: '#b3616f', height: 0.85 },
  { code: 'e', name: 'Irland', color: '#6fa87c', height: 0.8 },
  { code: 'F', name: 'Frankreich', color: '#5a78bf', height: 0.95 },
  { code: 'Y', name: 'Spanien', color: '#cca052', height: 1.15 },
  { code: 'O', name: 'Portugal', color: '#5a9163', height: 0.95 },
  { code: 'Z', name: 'Serbien', color: '#97708f', height: 1.1 },
  { code: 'z', name: 'Bosnien-Herzegowina', color: '#8c9a66', height: 1.2 },
  { code: 'c', name: 'Kroatien', color: '#c67465', height: 0.95 },
  { code: 's', name: 'Slowenien', color: '#7aa89c', height: 1.2 },
  { code: 'M', name: 'Ungarn', color: '#b08566', height: 0.9 },
  { code: 'V', name: 'Slowakei', color: '#7089b8', height: 1.0 },
  { code: 'r', name: 'Rumänien', color: '#c08f5c', height: 1.1 },
  { code: 'b', name: 'Bulgarien', color: '#839c5c', height: 1.0 },
  { code: 'g', name: 'Griechenland', color: '#5f9cc9', height: 0.95 },
  { code: 't', name: 'Türkei', color: '#bd7568', height: 1.15 },
  { code: 'n', name: 'Albanien', color: '#ad6574', height: 1.15 },
  { code: 'd', name: 'Nordmazedonien', color: '#a18d5c', height: 1.15 },
];

/** Städte auf der Karte. Hauptstädte und die Städte aus der Aufgabe (Hamburg, Kiel, Magdeburg). */
export const CITIES: CityDef[] = [
  // Deutschland
  { name: 'Kiel', country: 'G', lon: 10.13, lat: 54.32, kind: 'city' },
  { name: 'Hamburg', country: 'G', lon: 9.99, lat: 53.55, kind: 'city' },
  { name: 'Magdeburg', country: 'G', lon: 11.63, lat: 52.13, kind: 'city' },
  { name: 'Berlin', country: 'G', lon: 13.4, lat: 52.52, kind: 'capital' },
  { name: 'München', country: 'G', lon: 11.58, lat: 48.14, kind: 'city' },
  // Nordeuropa
  { name: 'Kopenhagen', country: 'D', lon: 12.57, lat: 55.68, kind: 'capital' },
  { name: 'Oslo', country: 'N', lon: 10.75, lat: 59.91, kind: 'capital' },
  { name: 'Stockholm', country: 'S', lon: 18.07, lat: 59.33, kind: 'capital' },
  { name: 'Helsinki', country: 'f', lon: 24.94, lat: 60.17, kind: 'capital' },
  { name: 'Tallinn', country: 'E', lon: 24.75, lat: 59.44, kind: 'capital' },
  { name: 'Riga', country: 'L', lon: 24.1, lat: 56.95, kind: 'capital' },
  { name: 'Vilnius', country: 'T', lon: 25.28, lat: 54.69, kind: 'capital' },
  // Westeuropa
  { name: 'London', country: 'K', lon: -0.13, lat: 51.51, kind: 'capital' },
  { name: 'Dublin', country: 'e', lon: -6.26, lat: 53.35, kind: 'capital' },
  { name: 'Paris', country: 'F', lon: 2.35, lat: 48.86, kind: 'capital' },
  { name: 'Amsterdam', country: 'H', lon: 4.9, lat: 52.37, kind: 'capital' },
  { name: 'Brüssel', country: 'J', lon: 4.35, lat: 50.85, kind: 'capital' },
  { name: 'Madrid', country: 'Y', lon: -3.7, lat: 40.42, kind: 'capital' },
  { name: 'Lissabon', country: 'O', lon: -9.14, lat: 38.72, kind: 'capital' },
  // Mitte
  { name: 'Bern', country: 'W', lon: 7.45, lat: 46.95, kind: 'capital' },
  { name: 'Wien', country: 'A', lon: 16.37, lat: 48.21, kind: 'capital' },
  { name: 'Prag', country: 'C', lon: 14.42, lat: 50.08, kind: 'capital' },
  { name: 'Warschau', country: 'P', lon: 21.01, lat: 52.23, kind: 'capital' },
  { name: 'Bratislava', country: 'V', lon: 17.11, lat: 48.15, kind: 'capital' },
  { name: 'Budapest', country: 'M', lon: 19.04, lat: 47.5, kind: 'capital' },
  { name: 'Ljubljana', country: 's', lon: 14.51, lat: 46.06, kind: 'capital' },
  { name: 'Zagreb', country: 'c', lon: 15.98, lat: 45.81, kind: 'capital' },
  { name: 'Sarajevo', country: 'z', lon: 18.41, lat: 43.86, kind: 'capital' },
  { name: 'Belgrad', country: 'Z', lon: 20.46, lat: 44.8, kind: 'capital' },
  // Süd- und Osteuropa
  { name: 'Rom', country: 'I', lon: 12.5, lat: 41.9, kind: 'capital' },
  { name: 'Minsk', country: 'B', lon: 27.56, lat: 53.9, kind: 'capital' },
  { name: 'Kiew', country: 'U', lon: 30.52, lat: 50.45, kind: 'capital' },
  { name: 'Moskau', country: 'R', lon: 37.62, lat: 55.75, kind: 'capital' },
  { name: 'Bukarest', country: 'r', lon: 26.1, lat: 44.43, kind: 'capital' },
  { name: 'Sofia', country: 'b', lon: 23.32, lat: 42.7, kind: 'capital' },
  { name: 'Tirana', country: 'n', lon: 19.82, lat: 41.33, kind: 'capital' },
  { name: 'Skopje', country: 'd', lon: 21.43, lat: 42.0, kind: 'capital' },
  { name: 'Athen', country: 'g', lon: 23.73, lat: 37.98, kind: 'capital' },
  { name: 'Istanbul', country: 't', lon: 28.98, lat: 41.01, kind: 'city' },
];
