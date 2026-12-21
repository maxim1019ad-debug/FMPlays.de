import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { COUNTRIES } from './countries.ts';
import { getFlag, getFlagEmoji, hasFlagSvg, isValidIso2 } from './flags.ts';

const FLAG_DIR = fileURLToPath(new URL('./flags', import.meta.url));
const MAX_PER_FLAG = 15 * 1024;
const MAX_TOTAL = 1024 * 1024;

test('für jedes Land ist eine gültige SVG-Flagge vorhanden', () => {
  const files = new Set(readdirSync(FLAG_DIR).filter((f) => f.endsWith('.svg')));
  for (const c of COUNTRIES) {
    const name = `${c.iso2}.svg`;
    assert.ok(files.has(name), `fehlt: ${name}`);
    const svg = readFileSync(join(FLAG_DIR, name), 'utf8');
    assert.match(svg, /<svg[\s>]/, `${name}: kein <svg>`);
    assert.match(svg, /viewBox="0 0 640 480"/, `${name}: kein 4:3 viewBox`);
    assert.match(svg, /<\/svg>\s*$/, `${name}: nicht abgeschlossen`);
  }
  const known = new Set(COUNTRIES.map((c) => `${c.iso2}.svg`));
  const extra = [...files].filter((f) => !known.has(f));
  assert.deepEqual(extra, [], 'überzählige Flaggen');
});

test('Flaggen sind klein genug (je unter 15 KB, gesamt unter 1 MB)', () => {
  let total = 0;
  for (const c of COUNTRIES) {
    const size = statSync(join(FLAG_DIR, `${c.iso2}.svg`)).size;
    assert.ok(size > 100, `${c.iso2}: zu klein (${size})`);
    assert.ok(size <= MAX_PER_FLAG, `${c.iso2}: zu gross (${size} Bytes)`);
    total += size;
  }
  assert.ok(total < MAX_TOTAL, `gesamt zu gross: ${total} Bytes`);
});

test('Lizenz und Herkunft sind dokumentiert', () => {
  const license = readFileSync(join(FLAG_DIR, 'LICENSE-flag-icons.txt'), 'utf8');
  assert.match(license, /MIT License/);
  const notice = readFileSync(fileURLToPath(new URL('./NOTICE.md', import.meta.url)), 'utf8');
  assert.match(notice, /flag-icons/);
  assert.match(notice, /MIT/);
});

test('getFlag liefert SVG-URL oder Emoji-Fallback', () => {
  const flag = getFlag('de');
  assert.ok(flag.length > 0, 'leer');
  assert.ok(flag === '🇩🇪' || flag.endsWith('de.svg') || flag.includes('de'), `unerwartet: ${flag}`);
  assert.equal(getFlagEmoji('fr'), '🇫🇷');
  assert.equal(getFlagEmoji('DE'), '🇩🇪');
  assert.equal(getFlag(''), '');
  assert.equal(getFlag('123'), '');
  assert.equal(isValidIso2('de'), true);
  assert.equal(isValidIso2('d1'), false);
  assert.equal(typeof hasFlagSvg('de'), 'boolean');
});
