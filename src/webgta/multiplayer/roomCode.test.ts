import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  buildInviteUrl,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  readRoomCodeFromUrl,
  stripRoomCodeFromUrl,
} from './roomCode.ts';

test('Raumcode-Alphabet enthält kein I, O, 0 oder 1', () => {
  for (const forbidden of ['I', 'O', '0', '1']) {
    assert.equal(ROOM_CODE_ALPHABET.includes(forbidden), false);
  }
  assert.equal(new Set(ROOM_CODE_ALPHABET).size, ROOM_CODE_ALPHABET.length);
  assert.equal(ROOM_CODE_ALPHABET.length, 32);
});

test('generateRoomCode liefert 6 gültige Zeichen und ist deterministisch mit fester Zufallsquelle', () => {
  let seed = 12345;
  const rng = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const seen = new Set<string>();
  for (let i = 0; i < 200; i += 1) {
    const code = generateRoomCode(rng);
    assert.equal(code.length, ROOM_CODE_LENGTH);
    assert.equal(isValidRoomCode(code), true);
    seen.add(code);
  }
  assert.ok(seen.size > 150);
});

test('normalizeRoomCode macht Eingaben groß und entfernt Trenner', () => {
  assert.equal(normalizeRoomCode('k7m-2q x'), 'K7M2QX');
  assert.equal(normalizeRoomCode('  abcd  '), 'ABCD');
  assert.equal(normalizeRoomCode('K7M2QXEXTRA'), 'K7M2QX');
});

test('isValidRoomCode lehnt falsche Länge und verbotene Zeichen ab', () => {
  assert.equal(isValidRoomCode('K7M2QX'), true);
  assert.equal(isValidRoomCode('K7M2Q'), false);
  assert.equal(isValidRoomCode('K7M2Q0'), false);
  assert.equal(isValidRoomCode('K7M2QI'), false);
  assert.equal(isValidRoomCode('k7m2qx'), false);
});

test('buildInviteUrl ersetzt vorhandenen mp-Parameter und erhält andere Parameter', () => {
  const url = buildInviteUrl('https://fm-plays-de.vercel.app/webgta?foo=1&mp=ALT#hash', 'k7m2qx');
  assert.equal(url, 'https://fm-plays-de.vercel.app/webgta?foo=1&mp=K7M2QX');
  assert.equal(buildInviteUrl('not a url', 'K7M2QX'), 'https://fmplays.de/webgta?mp=K7M2QX');
});

test('readRoomCodeFromUrl liest ?mp=CODE und lehnt ungültige Codes ab', () => {
  assert.equal(readRoomCodeFromUrl('https://fmplays.de/webgta?mp=K7M2QX'), 'K7M2QX');
  assert.equal(readRoomCodeFromUrl('/webgta?foo=1&mp=k7m-2qx'), 'K7M2QX');
  assert.equal(readRoomCodeFromUrl('https://fmplays.de/webgta?mp=BAD'), null);
  assert.equal(readRoomCodeFromUrl('https://fmplays.de/webgta?mp=AAA0AA'), null);
  assert.equal(readRoomCodeFromUrl('https://fmplays.de/webgta'), null);
  assert.equal(readRoomCodeFromUrl(''), null);
});

test('stripRoomCodeFromUrl entfernt nur mp', () => {
  assert.equal(stripRoomCodeFromUrl('https://fmplays.de/webgta?foo=1&mp=K7M2QX'), 'https://fmplays.de/webgta?foo=1');
  assert.equal(stripRoomCodeFromUrl('https://fmplays.de/webgta?mp=K7M2QX'), 'https://fmplays.de/webgta');
  assert.equal(stripRoomCodeFromUrl('/webgta?mp=K7M2QX&x=2'), '/webgta?x=2');
});
