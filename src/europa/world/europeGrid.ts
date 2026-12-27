import type { CityDef, CountryDef } from '../shared/types.ts';

/** Meer-Zeichen im Raster. */
export const SEA = '.';

/**
 * Europakarte als Zeichenraster, 56 Spalten × 36 Zeilen.
 * Spalte c deckt Längengrad [c - 12, c - 11] ab, Zeile r Breitengrad [69 - r, 70 - r].
 * Jedes Zeichen ist ein Land (Code) oder Meer ('.').
 */
export const EUROPE_ROWS: string[] = [
  '.........................NNNSSSSSffffffRRRRRRRRRRRRRRRRR', // 70–69
  '........................NNNNNSSSSfffffffRRRRRRRRRRRRRRRR', // 69–68
  '.......................NNNNNSSSSSfffffffRRRRRRRRRRRRR...', // 68–67
  '......................NNNNNNSSSSSfffffffffRRRRRRRRRRRRRR', // 67–66
  '.....................NNNNNNNSSSSSSfffffffffRRRRRRRRRRRRR', // 66–65
  '....................NNNNNNNNSSSSSSfffffffffRRRRRRRRRRRRR', // 65–64
  '...................NNNNNNNNNSSSSSSfffffffffRRRRRRRRRRRRR', // 64–63
  '..................NNNNNNNNNSSSSSSSffffffffRRRRRRRRRRRRRR', // 63–62
  '..................NNNNNNNNSSSSSSSSfffffffRRRRRRRRRRRRRRR', // 62–61
  '..................NNNNNNNSSSSSSSSSfffffffRRRRRRRRRRRRRRR', // 61–60
  '..................NNNNNNSSSSSSSSS.EEEEEERRRRRRRRRRRRRRRR', // 60–59
  '..................NNNNNSSSSSSSSS..EEEEEERRRRRRRRRRRRRRRR', // 59–58
  '..................NNNNSSSSSSSSSS..LLLLLLRRRRRRRRRRRRRRRR', // 58–57
  '....................DDDDD.SSSSS..LLLLLRRRRRRRRRRRRRRRRRR', // 57–56
  '.....................DDDD......TTTTTTTT.BBBBBRRRRRRRRRRR', // 56–55
  '.eeee.....KKKK......DGGGG..PPPPPPRTTTTBBBBBRRRRRRRRRRRRR', // 55–54
  '.eeeee....KKKKK...HHGGGGGGPPPPPPPPBBBBBBBBBBRRRRRRRRRRRR', // 54–53
  '.ee.......KKKKKKHHHHGGGGGGGPPPPPPPPBBBBBBRRRRRRRRRRRRRRR', // 53–52
  '..........KKKKKJJJGGGGGGGGGGPPPPPPPPBBBBBBUUUUURRRRRRRRR', // 52–51
  '......KKKKKKKFFJJJGGGGGGCCCCCCCCPPPPUUUUUUUUUUUURRRRRRRR', // 51–50
  '......KKK.FFFFFFFFFGGGGGGCCCCCCVVVVUUUUUUUUUUUUURRRRRRRR', // 50–49
  '..........FFFFFFFWWWWAGGAAAAAVVVVUUUUUUUUUUUUUUUUUUURRRR', // 49–48
  '..........FFFFFFFWWWWWAAAAMMMMMMMMrrrrrUUUUUUUUUUUUURRRR', // 48–47
  '..........FFFFFFWWWWWWAAAssssMMrrrrrrUUUUUUUUUUUUUUURRRR', // 47–46
  '..........FFFFFF...IIIIIIccczZZZrrrrrrUUUU..............', // 46–45
  '..........FFFFFFFFFIIIIIIczzzzZZZrrrrrr.................', // 45–44
  '..YYYYYYYYYYYYFFFFF..IIII..ccczzZZbbbbb.................', // 44–43
  '..YYYYYYYYYYYYF.......IIIIII.cZZddbbbbb.................', // 43–42
  '..YYYYYYYYYYYY..........IIIII..nnddbbbb.ttttttttttttt...', // 42–41
  '..YYYYYYYYYYY............IIIII....gggggttttttttttttttt..', // 41–40
  '.OOOYYYYYYYYY..............IIII...gggggtttttttttttttt...', // 40–39
  '.OOOYYYYYYYYYY.............II.....gggggttttttttttttttttt', // 39–38
  '.OOOYYYYYYYYYY..........IIII......gggggttttttttttttttttt', // 38–37
  '.OOOYYYYYYYYYY..........II........ggggtttttttttttttttttt', // 37–36
  '...................................ggggttttttttttttttt..', // 36–35
  '........................................................', // 35–34
];

/** Länder mit sichtbarem Namen, Blockfarbe und Blockhöhe. */
export const COUNTRIES: CountryDef[] = [
  { code: 'N', name: 'Norwegen', color: '#5d7fa8', height: 1.5 },
  { code: 'S', name: 'Schweden', color: '#3f6fc0', height: 1.0 },
  { code: 'f', name: 'Finnland', color: '#cfe0ee', height: 0.95 },
  { code: 'D', name: 'Dänemark', color: '#c94f5a', height: 0.8 },
  { code: 'E', name: 'Estland', color: '#6aa9c4', height: 0.8 },
  { code: 'L', name: 'Lettland', color: '#8d5fa8', height: 0.8 },
  { code: 'T', name: 'Litauen', color: '#b8903f', height: 0.85 },
  { code: 'B', name: 'Belarus', color: '#6f9a5f', height: 0.85 },
  { code: 'U', name: 'Ukraine', color: '#e2b84a', height: 0.9 },
  { code: 'R', name: 'Russland', color: '#9a7f72', height: 0.85 },
  { code: 'P', name: 'Polen', color: '#d98aa0', height: 0.9 },
  { code: 'G', name: 'Deutschland', color: '#4c8c74', height: 0.85 },
  { code: 'H', name: 'Niederlande', color: '#e08a3c', height: 0.8 },
  { code: 'J', name: 'Belgien', color: '#e0c04a', height: 0.8 },
  { code: 'C', name: 'Tschechien', color: '#a8734a', height: 0.95 },
  { code: 'A', name: 'Österreich', color: '#d8d2c4', height: 1.6 },
  { code: 'W', name: 'Schweiz', color: '#c0454a', height: 1.9 },
  { code: 'I', name: 'Italien', color: '#4f9d5d', height: 1.25 },
  { code: 'K', name: 'Großbritannien', color: '#b8566a', height: 0.85 },
  { code: 'e', name: 'Irland', color: '#6bb37a', height: 0.8 },
  { code: 'F', name: 'Frankreich', color: '#4a6fd1', height: 0.95 },
  { code: 'Y', name: 'Spanien', color: '#d9a441', height: 1.15 },
  { code: 'O', name: 'Portugal', color: '#4f8f5a', height: 0.95 },
  { code: 'Z', name: 'Serbien', color: '#9a6a8a', height: 1.1 },
  { code: 'z', name: 'Bosnien-Herzegowina', color: '#8a9a5a', height: 1.2 },
  { code: 'c', name: 'Kroatien', color: '#d06a5a', height: 0.95 },
  { code: 's', name: 'Slowenien', color: '#7ab0a0', height: 1.2 },
  { code: 'M', name: 'Ungarn', color: '#b07a5a', height: 0.9 },
  { code: 'V', name: 'Slowakei', color: '#6a8ac0', height: 1.0 },
  { code: 'r', name: 'Rumänien', color: '#c98a4a', height: 1.1 },
  { code: 'b', name: 'Bulgarien', color: '#7a9a4a', height: 1.0 },
  { code: 'g', name: 'Griechenland', color: '#4a9ad9', height: 0.95 },
  { code: 't', name: 'Türkei', color: '#c86a5a', height: 1.15 },
  { code: 'n', name: 'Albanien', color: '#b05a6a', height: 1.15 },
  { code: 'd', name: 'Nordmazedonien', color: '#a08a4a', height: 1.15 },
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
