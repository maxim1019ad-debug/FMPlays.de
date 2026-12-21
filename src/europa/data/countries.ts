// Länderdaten für "Europa-Krone" (47 Länder).
// Einwohnerzahlen: gerundete Schätzungen Mitte 2025 (UN World Population Prospects 2024),
// sofern nicht anders angegeben. Hauptstadt-Einwohner: Stadtgebiet, gerundet.
// Flächen: Gesamtfläche in km² (Wikipedia/UN Statistics Division).

export interface Country {
  /** ISO 3166-1 alpha-2 (klein geschrieben) */
  iso2: string;
  /** ISO 3166-1 alpha-3 (groß geschrieben) */
  iso3: string;
  nameDe: string;
  nameEn: string;
  capital: string;
  capitalPopulation: number;
  population: number;
  populationSource: string;
  areaKm2: number;
  /** Startfarbe im Spiel (kräftig, unterscheidbar) */
  color: string;
  /** Breitengrad der Hauptstadt */
  lat: number;
  /** Längengrad der Hauptstadt */
  lng: number;
  /** Teilweise ausserhalb Europas (transkontinental) */
  transcontinental?: boolean;
}

const UN_SOURCE = 'UN World Population Prospects 2024 (Schätzung Mitte 2025)';

export const COUNTRIES: Country[] = [
  {
    iso2: 'pt', iso3: 'PRT', nameDe: 'Portugal', nameEn: 'Portugal',
    capital: 'Lissabon', capitalPopulation: 545_000, population: 10_411_000,
    populationSource: UN_SOURCE, areaKm2: 92_230, color: '#b43d22', lat: 38.7223, lng: -9.1393,
  },
  {
    iso2: 'es', iso3: 'ESP', nameDe: 'Spanien', nameEn: 'Spain',
    capital: 'Madrid', capitalPopulation: 3_332_000, population: 47_910_000,
    populationSource: UN_SOURCE, areaKm2: 505_990, color: '#1dd373', lat: 40.4168, lng: -3.7038,
  },
  {
    iso2: 'ad', iso3: 'AND', nameDe: 'Andorra', nameEn: 'Andorra',
    capital: 'Andorra la Vella', capitalPopulation: 22_000, population: 82_000,
    populationSource: UN_SOURCE, areaKm2: 468, color: '#bb1eeb', lat: 42.5063, lng: 1.5218,
  },
  {
    iso2: 'fr', iso3: 'FRA', nameDe: 'Frankreich', nameEn: 'France',
    capital: 'Paris', capitalPopulation: 2_103_000, population: 66_650_000,
    populationSource: UN_SOURCE, areaKm2: 551_695, color: '#d3dc47', lat: 48.8566, lng: 2.3522,
  },
  {
    iso2: 'mc', iso3: 'MCO', nameDe: 'Monaco', nameEn: 'Monaco',
    capital: 'Monaco', capitalPopulation: 39_000, population: 39_000,
    populationSource: UN_SOURCE, areaKm2: 2.02, color: '#1a83bc', lat: 43.7384, lng: 7.4246,
  },
  {
    iso2: 'it', iso3: 'ITA', nameDe: 'Italien', nameEn: 'Italy',
    capital: 'Rom', capitalPopulation: 2_750_000, population: 58_870_000,
    populationSource: UN_SOURCE, areaKm2: 301_340, color: '#dd135b', lat: 41.9028, lng: 12.4964,
  },
  {
    iso2: 'sm', iso3: 'SMR', nameDe: 'San Marino', nameEn: 'San Marino',
    capital: 'San Marino', capitalPopulation: 4_000, population: 34_000,
    populationSource: UN_SOURCE, areaKm2: 61.2, color: '#3cd831', lat: 43.9424, lng: 12.4578,
  },
  {
    iso2: 'va', iso3: 'VAT', nameDe: 'Vatikanstadt', nameEn: 'Vatican City',
    capital: 'Vatikanstadt', capitalPopulation: 764, population: 764,
    populationSource: 'Vatikanstadt, Angaben 2024', areaKm2: 0.49, color: '#643ee5', lat: 41.9029, lng: 12.4534,
  },
  {
    iso2: 'ch', iso3: 'CHE', nameDe: 'Schweiz', nameEn: 'Switzerland',
    capital: 'Bern', capitalPopulation: 134_000, population: 8_960_000,
    populationSource: UN_SOURCE, areaKm2: 41_285, color: '#c56e11', lat: 46.948, lng: 7.4474,
  },
  {
    iso2: 'at', iso3: 'AUT', nameDe: 'Österreich', nameEn: 'Austria',
    capital: 'Wien', capitalPopulation: 2_000_000, population: 9_180_000,
    populationSource: UN_SOURCE, areaKm2: 83_879, color: '#26c9aa', lat: 48.2082, lng: 16.3738,
  },
  {
    iso2: 'li', iso3: 'LIE', nameDe: 'Liechtenstein', nameEn: 'Liechtenstein',
    capital: 'Vaduz', capitalPopulation: 5_700, population: 40_000,
    populationSource: UN_SOURCE, areaKm2: 160, color: '#e228cf', lat: 47.141, lng: 9.5209,
  },
  {
    iso2: 'de', iso3: 'DEU', nameDe: 'Deutschland', nameEn: 'Germany',
    capital: 'Berlin', capitalPopulation: 3_850_000, population: 84_080_000,
    populationSource: UN_SOURCE, areaKm2: 357_588, color: '#a5ed35', lat: 52.52, lng: 13.405,
  },
  {
    iso2: 'nl', iso3: 'NLD', nameDe: 'Niederlande', nameEn: 'Netherlands',
    capital: 'Amsterdam', capitalPopulation: 925_000, population: 18_350_000,
    populationSource: UN_SOURCE, areaKm2: 41_543, color: '#2250b4', lat: 52.3676, lng: 4.9041,
  },
  {
    iso2: 'be', iso3: 'BEL', nameDe: 'Belgien', nameEn: 'Belgium',
    capital: 'Brüssel', capitalPopulation: 195_000, population: 11_780_000,
    populationSource: UN_SOURCE, areaKm2: 30_688, color: '#d31d21', lat: 50.8503, lng: 4.3517,
  },
  {
    iso2: 'lu', iso3: 'LUX', nameDe: 'Luxemburg', nameEn: 'Luxembourg',
    capital: 'Luxemburg', capitalPopulation: 134_000, population: 680_000,
    populationSource: UN_SOURCE, areaKm2: 2_586, color: '#1eeb55', lat: 49.6116, lng: 6.1319,
  },
  {
    iso2: 'gb', iso3: 'GBR', nameDe: 'Vereinigtes Königreich', nameEn: 'United Kingdom',
    capital: 'London', capitalPopulation: 8_900_000, population: 69_550_000,
    populationSource: UN_SOURCE, areaKm2: 242_495, color: '#9a47dc', lat: 51.5074, lng: -0.1278,
  },
  {
    iso2: 'ie', iso3: 'IRL', nameDe: 'Irland', nameEn: 'Ireland',
    capital: 'Dublin', capitalPopulation: 590_000, population: 5_400_000,
    populationSource: UN_SOURCE, areaKm2: 70_273, color: '#bca41a', lat: 53.3498, lng: -6.2603,
  },
  {
    iso2: 'is', iso3: 'ISL', nameDe: 'Island', nameEn: 'Iceland',
    capital: 'Reykjavík', capitalPopulation: 140_000, population: 393_000,
    populationSource: UN_SOURCE, areaKm2: 103_000, color: '#13c0dd', lat: 64.1466, lng: -21.9426,
  },
  {
    iso2: 'no', iso3: 'NOR', nameDe: 'Norwegen', nameEn: 'Norway',
    capital: 'Oslo', capitalPopulation: 720_000, population: 5_610_000,
    populationSource: UN_SOURCE, areaKm2: 385_207, color: '#d8318f', lat: 59.9139, lng: 10.7522,
  },
  {
    iso2: 'se', iso3: 'SWE', nameDe: 'Schweden', nameEn: 'Sweden',
    capital: 'Stockholm', capitalPopulation: 980_000, population: 10_660_000,
    populationSource: UN_SOURCE, areaKm2: 450_295, color: '#6be53e', lat: 59.3293, lng: 18.0686,
  },
  {
    iso2: 'fi', iso3: 'FIN', nameDe: 'Finnland', nameEn: 'Finland',
    capital: 'Helsinki', capitalPopulation: 680_000, population: 5_610_000,
    populationSource: UN_SOURCE, areaKm2: 338_455, color: '#1511c5', lat: 60.1699, lng: 24.9384,
  },
  {
    iso2: 'dk', iso3: 'DNK', nameDe: 'Dänemark', nameEn: 'Denmark',
    capital: 'Kopenhagen', capitalPopulation: 660_000, population: 5_980_000,
    populationSource: UN_SOURCE, areaKm2: 42_933, color: '#c95926', lat: 55.6761, lng: 12.5683,
  },
  {
    iso2: 'ee', iso3: 'EST', nameDe: 'Estland', nameEn: 'Estonia',
    capital: 'Tallinn', capitalPopulation: 450_000, population: 1_370_000,
    populationSource: UN_SOURCE, areaKm2: 45_227, color: '#28e298', lat: 59.437, lng: 24.7536,
  },
  {
    iso2: 'lv', iso3: 'LVA', nameDe: 'Lettland', nameEn: 'Latvia',
    capital: 'Riga', capitalPopulation: 600_000, population: 1_860_000,
    populationSource: UN_SOURCE, areaKm2: 64_589, color: '#da35ed', lat: 56.9496, lng: 24.1052,
  },
  {
    iso2: 'lt', iso3: 'LTU', nameDe: 'Litauen', nameEn: 'Lithuania',
    capital: 'Vilnius', capitalPopulation: 590_000, population: 2_860_000,
    populationSource: UN_SOURCE, areaKm2: 65_300, color: '#99b422', lat: 54.6872, lng: 25.2797,
  },
  {
    iso2: 'pl', iso3: 'POL', nameDe: 'Polen', nameEn: 'Poland',
    capital: 'Warschau', capitalPopulation: 1_860_000, population: 36_690_000,
    populationSource: UN_SOURCE, areaKm2: 312_696, color: '#1d7cd3', lat: 52.2297, lng: 21.0122,
  },
  {
    iso2: 'cz', iso3: 'CZE', nameDe: 'Tschechien', nameEn: 'Czechia',
    capital: 'Prag', capitalPopulation: 1_350_000, population: 10_740_000,
    populationSource: UN_SOURCE, areaKm2: 78_871, color: '#eb1e4d', lat: 50.0755, lng: 14.4378,
  },
  {
    iso2: 'sk', iso3: 'SVK', nameDe: 'Slowakei', nameEn: 'Slovakia',
    capital: 'Bratislava', capitalPopulation: 480_000, population: 5_420_000,
    populationSource: UN_SOURCE, areaKm2: 49_035, color: '#47dc50', lat: 48.1486, lng: 17.1077,
  },
  {
    iso2: 'hu', iso3: 'HUN', nameDe: 'Ungarn', nameEn: 'Hungary',
    capital: 'Budapest', capitalPopulation: 1_680_000, population: 9_630_000,
    populationSource: UN_SOURCE, areaKm2: 93_028, color: '#531abc', lat: 47.4979, lng: 19.0402,
  },
  {
    iso2: 'si', iso3: 'SVN', nameDe: 'Slowenien', nameEn: 'Slovenia',
    capital: 'Ljubljana', capitalPopulation: 295_000, population: 2_120_000,
    populationSource: UN_SOURCE, areaKm2: 20_271, color: '#dd9513', lat: 46.0569, lng: 14.5058,
  },
  {
    iso2: 'hr', iso3: 'HRV', nameDe: 'Kroatien', nameEn: 'Croatia',
    capital: 'Zagreb', capitalPopulation: 760_000, population: 3_870_000,
    populationSource: UN_SOURCE, areaKm2: 56_594, color: '#31d8cd', lat: 45.815, lng: 15.9819,
  },
  {
    iso2: 'ba', iso3: 'BIH', nameDe: 'Bosnien und Herzegowina', nameEn: 'Bosnia and Herzegovina',
    capital: 'Sarajevo', capitalPopulation: 275_000, population: 3_160_000,
    populationSource: UN_SOURCE, areaKm2: 51_209, color: '#e53ebe', lat: 43.8563, lng: 18.4131,
  },
  {
    iso2: 'rs', iso3: 'SRB', nameDe: 'Serbien', nameEn: 'Serbia',
    capital: 'Belgrad', capitalPopulation: 1_200_000, population: 6_620_000,
    populationSource: UN_SOURCE, areaKm2: 77_474, color: '#67c511', lat: 44.7866, lng: 20.4489,
  },
  {
    iso2: 'me', iso3: 'MNE', nameDe: 'Montenegro', nameEn: 'Montenegro',
    capital: 'Podgorica', capitalPopulation: 180_000, population: 620_000,
    populationSource: UN_SOURCE, areaKm2: 13_812, color: '#2645c9', lat: 42.4304, lng: 19.2594,
  },
  {
    iso2: 'xk', iso3: 'XKX', nameDe: 'Kosovo', nameEn: 'Kosovo',
    capital: 'Pristina', capitalPopulation: 210_000, population: 1_590_000,
    populationSource: UN_SOURCE, areaKm2: 10_887, color: '#e23b28', lat: 42.6629, lng: 21.1655,
  },
  {
    iso2: 'al', iso3: 'ALB', nameDe: 'Albanien', nameEn: 'Albania',
    capital: 'Tirana', capitalPopulation: 600_000, population: 2_370_000,
    populationSource: UN_SOURCE, areaKm2: 28_748, color: '#35ed7e', lat: 41.3275, lng: 19.8187,
  },
  {
    iso2: 'mk', iso3: 'MKD', nameDe: 'Nordmazedonien', nameEn: 'North Macedonia',
    capital: 'Skopje', capitalPopulation: 520_000, population: 1_820_000,
    populationSource: UN_SOURCE, areaKm2: 25_713, color: '#8722b4', lat: 41.9981, lng: 21.4254,
  },
  {
    iso2: 'gr', iso3: 'GRC', nameDe: 'Griechenland', nameEn: 'Greece',
    capital: 'Athen', capitalPopulation: 640_000, population: 9_940_000,
    populationSource: UN_SOURCE, areaKm2: 131_957, color: '#d3cf1d', lat: 37.9838, lng: 23.7275,
  },
  {
    iso2: 'bg', iso3: 'BGR', nameDe: 'Bulgarien', nameEn: 'Bulgaria',
    capital: 'Sofia', capitalPopulation: 1_280_000, population: 6_750_000,
    populationSource: UN_SOURCE, areaKm2: 110_994, color: '#1eb4eb', lat: 42.6977, lng: 23.3219,
  },
  {
    iso2: 'ro', iso3: 'ROU', nameDe: 'Rumänien', nameEn: 'Romania',
    capital: 'Bukarest', capitalPopulation: 1_710_000, population: 18_910_000,
    populationSource: UN_SOURCE, areaKm2: 238_397, color: '#dc4788', lat: 44.4268, lng: 26.1025,
  },
  {
    iso2: 'md', iso3: 'MDA', nameDe: 'Moldau', nameEn: 'Moldova',
    capital: 'Chișinău', capitalPopulation: 640_000, population: 2_380_000,
    populationSource: UN_SOURCE, areaKm2: 33_846, color: '#31bc1a', lat: 47.0105, lng: 28.8638,
  },
  {
    iso2: 'ua', iso3: 'UKR', nameDe: 'Ukraine', nameEn: 'Ukraine',
    capital: 'Kyjiw', capitalPopulation: 2_950_000, population: 38_000_000,
    populationSource: UN_SOURCE, areaKm2: 603_628, color: '#3113dd', lat: 50.4501, lng: 30.5234,
  },
  {
    iso2: 'by', iso3: 'BLR', nameDe: 'Weissrussland', nameEn: 'Belarus',
    capital: 'Minsk', capitalPopulation: 1_990_000, population: 9_130_000,
    populationSource: UN_SOURCE, areaKm2: 207_600, color: '#d87a31', lat: 53.9006, lng: 27.559,
  },
  {
    iso2: 'tr', iso3: 'TUR', nameDe: 'Türkei', nameEn: 'Turkey',
    capital: 'Ankara', capitalPopulation: 5_800_000, population: 87_690_000,
    populationSource: UN_SOURCE, areaKm2: 783_562, color: '#3ee5b8', lat: 39.9334, lng: 32.8597,
    transcontinental: true,
  },
  {
    iso2: 'cy', iso3: 'CYP', nameDe: 'Zypern', nameEn: 'Cyprus',
    capital: 'Nikosia', capitalPopulation: 330_000, population: 1_360_000,
    populationSource: UN_SOURCE, areaKm2: 9_251, color: '#c511c1', lat: 35.1856, lng: 33.3823,
  },
  {
    iso2: 'mt', iso3: 'MLT', nameDe: 'Malta', nameEn: 'Malta',
    capital: 'Valletta', capitalPopulation: 6_000, population: 545_000,
    populationSource: UN_SOURCE, areaKm2: 316, color: '#96c926', lat: 35.8989, lng: 14.5146,
  },
  {
    iso2: 'ru', iso3: 'RUS', nameDe: 'Russland', nameEn: 'Russia',
    capital: 'Moskau', capitalPopulation: 13_150_000, population: 144_000_000,
    populationSource: UN_SOURCE, areaKm2: 17_098_242, color: '#2871e2', lat: 55.7558, lng: 37.6173,
    transcontinental: true,
  },
];

const BY_ISO2 = new Map(COUNTRIES.map((c) => [c.iso2, c]));
const BY_ISO3 = new Map(COUNTRIES.map((c) => [c.iso3, c]));

export function getCountry(iso2: string): Country | undefined {
  return BY_ISO2.get(iso2.toLowerCase());
}

export function getCountryByIso3(iso3: string): Country | undefined {
  return BY_ISO3.get(iso3.toUpperCase());
}

export const COUNTRY_COUNT = COUNTRIES.length;
