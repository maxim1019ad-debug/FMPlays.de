import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RAUMCODE_ALPHABET,
  RAUMCODE_LAENGE,
  raumcodeAusLink,
  raumcodeErzeugen,
  raumcodeNormalisieren,
  raumcodePruefen,
  raumLinkBauen,
} from './raumcode.ts';

function festerZufall(start: number): () => number {
  let seed = start;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

test('Raumcode-Zeichenvorrat: 31 Zeichen, keine verwechselbaren Zeichen 0/O/1/I/L', () => {
  assert.equal(RAUMCODE_LAENGE, 6);
  assert.equal(RAUMCODE_ALPHABET.length, 31);
  assert.equal(new Set(RAUMCODE_ALPHABET).size, RAUMCODE_ALPHABET.length);
  for (const verboten of ['0', 'O', '1', 'I', 'L']) {
    assert.equal(RAUMCODE_ALPHABET.includes(verboten), false, `verboten: ${verboten}`);
  }
  assert.match(RAUMCODE_ALPHABET, /^[A-Z2-9]+$/);
});

test('raumcodeErzeugen liefert 6 gueltige Zeichen, mit fester Zufallsquelle reproduzierbar und vielfaeltig', () => {
  const a = raumcodeErzeugen(festerZufall(12345));
  const b = raumcodeErzeugen(festerZufall(12345));
  assert.equal(a, b);
  assert.equal(a.length, 6);
  assert.equal(raumcodePruefen(a), true);

  const zufall = festerZufall(99);
  const gesehen = new Set<string>();
  for (let i = 0; i < 400; i += 1) {
    const code = raumcodeErzeugen(zufall);
    assert.equal(raumcodePruefen(code), true);
    gesehen.add(code);
  }
  assert.ok(gesehen.size > 350, `nur ${gesehen.size} verschiedene Codes`);
});

test('raumcodeNormalisieren und raumcodePruefen: Gross/Kleinschreibung und Trenner egal, verbotene Zeichen abgelehnt', () => {
  assert.equal(raumcodeNormalisieren('  k7m-2q x '), 'K7M2QX');
  assert.equal(raumcodeNormalisieren('ab_cd ef'), 'ABCDEF');
  assert.equal(raumcodePruefen('k7m2qx'), true);
  assert.equal(raumcodePruefen(' K7M-2QX '), true);
  assert.equal(raumcodePruefen('K7M2Q'), false, 'zu kurz');
  assert.equal(raumcodePruefen('K7M2QX9'), false, 'zu lang');
  assert.equal(raumcodePruefen('K7M2Q0'), false, '0 verboten');
  assert.equal(raumcodePruefen('K7M2QO'), false, 'O verboten');
  assert.equal(raumcodePruefen('K7M2Q1'), false, '1 verboten');
  assert.equal(raumcodePruefen('K7M2QI'), false, 'I verboten');
  assert.equal(raumcodePruefen('K7M2QL'), false, 'L verboten');
  assert.equal(raumcodePruefen('K7M2Q!'), false, 'Sonderzeichen');
  assert.equal(raumcodePruefen(''), false);
});

test('raumLinkBauen baut #/raum/CODE und volle Links, lehnt ungueltige Codes ab', () => {
  assert.equal(raumLinkBauen('k7m-2qx'), '#/raum/K7M2QX');
  assert.equal(
    raumLinkBauen('K7M2QX', 'https://fmplays.de/europa.html'),
    'https://fmplays.de/europa.html#/raum/K7M2QX',
  );
  assert.equal(
    raumLinkBauen('K7M2QX', 'https://fmplays.de/europa.html#/raum/ALT'),
    'https://fmplays.de/europa.html#/raum/K7M2QX',
  );
  assert.throws(() => raumLinkBauen('ABC0IO'));
  assert.throws(() => raumLinkBauen(''));
});

test('raumcodeAusLink liest #/raum/CODE aus Hash, voller URL und direkter Eingabe', () => {
  assert.equal(raumcodeAusLink('#/raum/K7M2QX'), 'K7M2QX');
  assert.equal(raumcodeAusLink('#/raum/k7m2qx'), 'K7M2QX');
  assert.equal(raumcodeAusLink('https://fmplays.de/europa.html#/raum/k7m2qx'), 'K7M2QX');
  assert.equal(raumcodeAusLink('https://fmplays.de/europa.html#/raum/K7M2QX/'), 'K7M2QX');
  assert.equal(raumcodeAusLink('https://fmplays.de/europa.html#/raum/K7M2QX?x=1'), 'K7M2QX');
  assert.equal(raumcodeAusLink('#/raum/K7M-2QX'), 'K7M2QX');
  assert.equal(raumcodeAusLink('k7m-2qx'), 'K7M2QX');
  assert.equal(raumcodeAusLink('#/raum/K7M2Q0'), null, 'verbotenes Zeichen');
  assert.equal(raumcodeAusLink('#/raum/ABC'), null, 'zu kurz');
  assert.equal(raumcodeAusLink('https://fmplays.de/europa.html'), null);
  assert.equal(raumcodeAusLink(''), null);
  assert.equal(raumcodeAusLink('   '), null);
});
