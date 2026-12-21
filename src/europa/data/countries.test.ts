import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COUNTRIES,
  COUNTRY_COUNT,
  getCountry,
  getCountryByIso3,
} from './countries.ts';

const REQUIRED = [
  'pt', 'es', 'ad', 'fr', 'mc', 'it', 'sm', 'va', 'ch', 'at', 'li', 'de', 'nl', 'be', 'lu',
  'gb', 'ie', 'is', 'no', 'se', 'fi', 'dk', 'ee', 'lv', 'lt', 'pl', 'cz', 'sk', 'hu', 'si',
  'hr', 'ba', 'rs', 'me', 'xk', 'al', 'mk', 'gr', 'bg', 'ro', 'md', 'ua', 'by', 'tr', 'cy',
  'mt', 'ru',
];

test('Anzahl Länder im erwarteten Bereich (45-51)', () => {
  assert.ok(COUNTRIES.length >= 45 && COUNTRIES.length <= 51, `Anzahl: ${COUNTRIES.length}`);
  assert.equal(COUNTRY_COUNT, COUNTRIES.length);
});

test('alle geforderten Länder sind dabei', () => {
  const have = new Set(COUNTRIES.map((c) => c.iso2));
  for (const code of REQUIRED) assert.ok(have.has(code), `fehlt: ${code}`);
  const extra = [...have].filter((c) => !REQUIRED.includes(c));
  assert.deepEqual(extra, [], 'unerwartete Länder');
});

test('keine doppelten ISO-Codes, Namen oder Hauptstädte', () => {
  const uniq = (vals: string[], label: string) => {
    const dup = vals.filter((v, i) => vals.indexOf(v) !== i);
    assert.deepEqual(dup, [], `doppelt (${label}): ${dup.join(', ')}`);
  };
  uniq(COUNTRIES.map((c) => c.iso2), 'iso2');
  uniq(COUNTRIES.map((c) => c.iso3), 'iso3');
  uniq(COUNTRIES.map((c) => c.nameDe), 'nameDe');
  uniq(COUNTRIES.map((c) => c.nameEn), 'nameEn');
  uniq(COUNTRIES.map((c) => c.capital), 'capital');
  uniq(COUNTRIES.map((c) => c.color), 'color');
});

test('ISO-Codes, Namen und Zahlen sind plausibel', () => {
  for (const c of COUNTRIES) {
    assert.match(c.iso2, /^[a-z]{2}$/, c.nameDe);
    assert.match(c.iso3, /^[A-Z]{3}$/, c.nameDe);
    assert.ok(c.nameDe.length > 1 && c.nameEn.length > 1, c.iso2);
    assert.ok(c.capital.length > 1, c.iso2);
    assert.ok(Number.isInteger(c.population) && c.population > 0, `Bevölkerung ${c.iso2}`);
    assert.ok(Number.isInteger(c.capitalPopulation) && c.capitalPopulation > 0, `Hauptstadt ${c.iso2}`);
    assert.ok(c.capitalPopulation <= c.population, `Hauptstadt > Land ${c.iso2}`);
    assert.ok(c.areaKm2 > 0, `Fläche ${c.iso2}`);
    assert.ok(c.populationSource.length > 3, `Quelle ${c.iso2}`);
    assert.match(c.color, /^#[0-9a-f]{6}$/i, `Farbe ${c.iso2}`);
  }
});

test('alle Hauptstädte liegen im Europa-Bereich', () => {
  for (const c of COUNTRIES) {
    assert.ok(c.lat >= 34 && c.lat <= 72, `Breite ${c.iso2}: ${c.lat}`);
    assert.ok(c.lng >= -25 && c.lng <= 45, `Länge ${c.iso2}: ${c.lng}`);
  }
});

test('Lookup per ISO-2 und ISO-3 funktioniert', () => {
  assert.equal(getCountry('de')?.nameDe, 'Deutschland');
  assert.equal(getCountry('DE')?.nameDe, 'Deutschland');
  assert.equal(getCountryByIso3('FRA')?.nameDe, 'Frankreich');
  assert.equal(getCountry('xx'), undefined);
});
