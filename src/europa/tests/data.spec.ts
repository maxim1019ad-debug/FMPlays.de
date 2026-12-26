import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {EUROPA_MAP, flagEmoji, formatPopulation} from '../lib/mapData';
import {EUROPA_VERSION} from '../version';

const rootDir = path.resolve(__dirname, '..', '..', '..');
const dataFile = path.join(rootDir, 'src/europa/data/europa-map.json');
const SIZE_BUDGET_BYTES = 400 * 1024;

const EXPECTED_COUNTRIES: Record<string, string> = {
  PT: 'Portugal',
  ES: 'Spanien',
  AD: 'Andorra',
  FR: 'Frankreich',
  MC: 'Monaco',
  BE: 'Belgien',
  NL: 'Niederlande',
  LU: 'Luxemburg',
  DE: 'Deutschland',
  CH: 'Schweiz',
  LI: 'Liechtenstein',
  AT: 'Österreich',
  IT: 'Italien',
  SM: 'San Marino',
  VA: 'Vatikanstadt',
  MT: 'Malta',
  SI: 'Slowenien',
  HR: 'Kroatien',
  BA: 'Bosnien und Herzegowina',
  RS: 'Serbien',
  ME: 'Montenegro',
  XK: 'Kosovo',
  AL: 'Albanien',
  MK: 'Nordmazedonien',
  GR: 'Griechenland',
  BG: 'Bulgarien',
  RO: 'Rumänien',
  MD: 'Moldau',
  HU: 'Ungarn',
  SK: 'Slowakei',
  CZ: 'Tschechien',
  PL: 'Polen',
  UA: 'Ukraine',
  BY: 'Weissrussland',
  LT: 'Litauen',
  LV: 'Lettland',
  EE: 'Estland',
  FI: 'Finnland',
  SE: 'Schweden',
  NO: 'Norwegen',
  DK: 'Dänemark',
  IS: 'Island',
  GB: 'Vereinigtes Königreich',
  IE: 'Irland',
  TR: 'Türkei',
  CY: 'Zypern',
  RU: 'Russland',
};

describe('Kartendaten Europa-Krone', () => {
  it('Datei bleibt unter dem Größenbudget von 400 KB', () => {
    const size = fs.statSync(dataFile).size;
    expect(size).toBeGreaterThan(10 * 1024);
    expect(size).toBeLessThan(SIZE_BUDGET_BYTES);
  });

  it('enthält alle 47 erwarteten Länder mit deutschen Namen', () => {
    expect(EUROPA_MAP.countries).toHaveLength(Object.keys(EXPECTED_COUNTRIES).length);
    for (const [code, name] of Object.entries(EXPECTED_COUNTRIES)) {
      const country = EUROPA_MAP.countries.find((c) => c.id === code);
      expect(country, `Land fehlt: ${code}`).toBeDefined();
      expect(country?.name).toBe(name);
    }
  });

  it('jedes Land hat einen gültigen Pfad, eine eigene Farbe und Einwohner', () => {
    const colors = new Set<string>();
    for (const country of EUROPA_MAP.countries) {
      expect(country.path.startsWith('M'), country.name).toBe(true);
      expect(country.path.endsWith('Z'), country.name).toBe(true);
      expect(country.path.length, country.name).toBeGreaterThan(30);
      expect(country.path, country.name).not.toMatch(/NaN|Infinity|undefined/);
      expect(country.color, country.name).toMatch(/^#[0-9a-f]{6}$/);
      expect(country.pop, country.name).toBeGreaterThan(0);
      colors.add(country.color);
    }
    expect(colors.size).toBe(EUROPA_MAP.countries.length);
  });

  it('enthält graue Nachbarländer (Nordafrika/Nahost) als eigene Pfade', () => {
    expect(EUROPA_MAP.neighbors.length).toBeGreaterThan(5);
    for (const neighbor of EUROPA_MAP.neighbors) {
      expect(neighbor.name.length).toBeGreaterThan(0);
      expect(neighbor.path.startsWith('M')).toBe(true);
    }
  });

  it('hat 250 bis 383 Städte, alle innerhalb des Kartenausschnitts', () => {
    expect(EUROPA_MAP.cities.length).toBeGreaterThanOrEqual(250);
    expect(EUROPA_MAP.cities.length).toBeLessThanOrEqual(383);
    const {lonMin, lonMax, latMin, latMax} = EUROPA_MAP.view;
    const ids = new Set<string>();
    for (const city of EUROPA_MAP.cities) {
      expect(ids.has(city.id), `doppelte ID: ${city.id}`).toBe(false);
      ids.add(city.id);
      expect(city.name.length, city.id).toBeGreaterThan(0);
      expect(city.pop, city.name).toBeGreaterThan(0);
      expect(city.lon, city.name).toBeGreaterThanOrEqual(lonMin);
      expect(city.lon, city.name).toBeLessThanOrEqual(lonMax);
      expect(city.lat, city.name).toBeGreaterThanOrEqual(latMin);
      expect(city.lat, city.name).toBeLessThanOrEqual(latMax);
      expect(EXPECTED_COUNTRIES[city.country], `unbekanntes Land: ${city.country}`).toBeDefined();
    }
  });

  it('jedes Land hat mindestens eine Stadt, große Länder haben mehrere', () => {
    for (const country of EUROPA_MAP.countries) {
      const count = EUROPA_MAP.cities.filter((c) => c.country === country.id).length;
      expect(count, country.name).toBeGreaterThanOrEqual(1);
      expect(count, country.name).toBeLessThanOrEqual(20);
    }
    const big = ['DE', 'FR', 'IT', 'ES', 'GB', 'PL', 'RU', 'TR', 'UA'];
    for (const code of big) {
      expect(EUROPA_MAP.cities.filter((c) => c.country === code).length, code).toBeGreaterThanOrEqual(8);
    }
  });

  it('enthält wichtige Städte und Hauptstädte', () => {
    const find = (name: string, country: string) =>
      EUROPA_MAP.cities.find((c) => c.name === name && c.country === country);
    expect(find('Berlin', 'DE')?.capital).toBe(true);
    expect(find('Paris', 'FR')?.capital).toBe(true);
    expect(find('Moscow', 'RU')?.capital).toBe(true);
    expect(find('Lisbon', 'PT')?.capital).toBe(true);
    expect(find('Reykjavík', 'IS')?.capital).toBe(true);
    expect(find('Nicosia', 'CY')?.capital).toBe(true);
    expect(find('Valletta', 'MT')?.capital).toBe(true);
    expect(find('Pristina', 'XK')?.capital).toBe(true);
    expect(find('Vatican City', 'VA')).toBeDefined();
    expect(find('Monaco', 'MC')?.capital).toBe(true);
    expect(find('Kyiv', 'UA')?.capital).toBe(true);
    expect(find('Minsk', 'BY')?.capital).toBe(true);
    expect(find('Tallinn', 'EE')?.capital).toBe(true);
    expect(find('Ankara', 'TR')?.capital).toBe(true);
  });

  it('Hilfsfunktionen für Flagge und Einwohnerzahl', () => {
    expect(flagEmoji('DE')).toBe('🇩🇪');
    expect(flagEmoji('FR')).toBe('🇫🇷');
    expect(flagEmoji('XK')).toBe('XK');
    expect(formatPopulation(84500000)).toBe('85 Mio.'); // 84,5 wird auf 10er-Mio. gerundet
    expect(formatPopulation(5300000)).toBe('5,3 Mio.');
    expect(formatPopulation(368250)).toBe('368.000');
    expect(formatPopulation(832)).toBe('832');
  });

  it('Version v7.7 ist gesetzt und die Seite trägt den Arbeitstitel', () => {
    expect(EUROPA_VERSION).toBe('v7.7');
    const html = fs.readFileSync(path.join(rootDir, 'europa.html'), 'utf8');
    expect(html).toContain('<title>Europa-Krone');
    expect(html).toContain('Europa-Krone');
    expect(html).not.toContain('Karte ansehen');
    expect(html).not.toContain('ek-svg');
    expect(html).toContain('Spiel starten');
    expect(html).toContain('Land wählen');
    expect(html).toContain('Server-ID beitreten');
    expect(html).toContain('Neuer Server');
    expect(html).toContain('Mit Freunden kommt bald');
    expect(html).not.toContain('ek-winter-deco');
    expect(html).toContain('data-version>v7.7<');
    expect(html).toContain('id="ek-shop"');
    expect(html).toContain('id="ek-shop-body"');
    expect(html).toContain('id="ek-shop-btn"');
    expect(html).toContain('data-testid="ek-shop-btn"');
    expect(html).not.toContain('ek-walk-bald');
    expect(html).not.toContain('data-version>v4.4<');
    expect(html).not.toContain('data-version>v4.0<');
    expect(html).not.toContain('data-version>v3.6<');
    expect(html).not.toContain('data-version>v3.7<');
    expect(html).not.toContain('data-version>v3.5<');
    expect(html).not.toContain('data-version>v3.3<');
    expect(html).not.toContain('data-version>v3.2<');
    expect(html).not.toContain('data-version>v3.0<');
    expect(html).not.toContain('data-version>v2.9<');
    expect(html).not.toContain('data-version>v2.8<');
    expect(html).not.toContain('data-version>v2.7<');
    expect(html).not.toContain('data-version>v2.6<');    expect(html).not.toContain('data-version>v2.4<');
    expect(html).not.toContain('data-version>v2.5<');
    expect(html).not.toContain('data-version>v2.2<');
    expect(html).not.toContain('data-version>v1.8<');
    expect(html).not.toContain('data-version>v2.1<');
    expect(html).not.toContain('data-version>v1.2<');
    expect(html).not.toContain('data-version>v1.1<');
    expect(html).not.toContain('data-version>v0.9<');
    expect(html).not.toContain('data-version>v0.6<');
    expect(html).not.toContain('data-version>v0.4<');
    expect(html).not.toContain('data-version>v0.3<');
    expect(html).not.toContain('data-version>v0.2<');
    expect(html).not.toContain('data-version>v0.1<');
  });

  it('jeder Rail-Knopf öffnet sein Panel mit genau einem Klick-Listener', () => {
    const main = fs.readFileSync(path.join(rootDir, 'src/europa/main.ts'), 'utf8');
    for (const name of ['wirtschaftBtn', 'shopBtn', 'weltlageBtn', 'armyBtn', 'buildBtn', 'tasksBtn', 'statsBtn']) {
      const treffer = main.match(new RegExp(`${name}\\.addEventListener\\('click'`, 'g')) ?? [];
      expect(treffer, name).toHaveLength(1);
    }
  });

  it('keine fremden Markennamen in Seite und Spielcode', () => {
    const forbidden = [/control europe/i, /roblox/i, /openfront/i, /\brisk\b/i];
    const files = [path.join(rootDir, 'europa.html'), path.join(rootDir, 'src/europa/main.ts')];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== 'tests') walk(full);
        } else if (/\.(ts|css)$/.test(entry.name)) {
          files.push(full);
        }
      }
    };
    walk(path.join(rootDir, 'src/europa'));
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      for (const pattern of forbidden) {
        expect(pattern.test(text), `${pattern} in ${path.relative(rootDir, file)}`).toBe(false);
      }
    }
  });
});
