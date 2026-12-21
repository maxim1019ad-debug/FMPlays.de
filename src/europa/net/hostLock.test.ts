import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HOST_HERZSCHLAG_MS,
  HOST_TIMEOUT_MS,
  hostAnspruchErlaubt,
  hostAnspruchGueltig,
  hostHerzschlagFaellig,
  hostUeberfaellig,
  hostUebernahmePruefen,
  naechsterHost,
  spielerLebt,
  uebernahmeReihenfolge,
  type HostSpielerSicht,
} from './hostLock.ts';

const T0 = 1_000_000;

function spieler(
  id: string,
  beigetretenAm: number,
  letzterKontakt: number,
  extra: Partial<HostSpielerSicht> = {},
): HostSpielerSicht {
  return { id, verbunden: true, istKi: false, beigetretenAm, letzterKontakt, ...extra };
}

test('Frist 15 s: genau 15000 ms gilt als lebendig, 15001 ms als stumm, fehlender Kontakt ist stumm', () => {
  assert.equal(HOST_TIMEOUT_MS, 15_000);
  assert.equal(spielerLebt(T0, T0 + 15_000), true);
  assert.equal(spielerLebt(T0, T0 + 15_001), false);
  assert.equal(hostUeberfaellig(T0, T0 + 15_000), false);
  assert.equal(hostUeberfaellig(T0, T0 + 15_001), true);
  assert.equal(hostUeberfaellig(null, T0), true);
  assert.equal(hostUeberfaellig(undefined, T0), true);
  assert.equal(hostUeberfaellig(Number.NaN, T0), true);
});

test('uebernahmeReihenfolge und naechsterHost: am laengsten dabei, nur verbundene lebende Menschen', () => {
  const jetzt = T0 + 20_000;
  const liste: HostSpielerSicht[] = [
    spieler('host', T0, T0), // stumm
    spieler('carla', T0 + 3_000, jetzt),
    spieler('ben', T0 + 1_000, jetzt),
    spieler('anna', T0 + 1_000, jetzt), // gleicher Beitritt wie ben: id entscheidet
    spieler('weg', T0 - 5_000, jetzt, { verbunden: false }), // war am laengsten dabei, ist aber weg
    spieler('stumm', T0 - 4_000, T0 + 1_000), // kein Lebenszeichen
    spieler('ki', T0 - 9_000, jetzt, { istKi: true }),
  ];

  const reihenfolge = uebernahmeReihenfolge(liste, jetzt).map((p) => p.id);
  assert.deepEqual(reihenfolge, ['anna', 'ben', 'carla']);

  // Der bisherige Host zaehlt nicht als Kandidat.
  assert.equal(naechsterHost(liste, 'host', jetzt), 'anna');
  assert.equal(naechsterHost(liste, 'anna', jetzt), 'ben');
  assert.equal(naechsterHost([spieler('host', T0, jetzt)], 'host', jetzt), null);
});

test('hostUebernahmePruefen: solange der Host lebt, uebernimmt niemand', () => {
  const p = [spieler('host', T0, T0), spieler('ben', T0 + 1_000, T0 + 15_000)];
  const bei15s = hostUebernahmePruefen({ spieler: p, aktuellerHostId: 'host', ichId: 'ben', jetzt: T0 + 15_000 });
  assert.equal(bei15s.uebernehmen, false);
  assert.equal(bei15s.grund, 'host_aktiv');

  const hostSelbst = hostUebernahmePruefen({ spieler: p, aktuellerHostId: 'host', ichId: 'host', jetzt: T0 + 20_000 });
  assert.equal(hostSelbst.uebernehmen, false);
  assert.equal(hostSelbst.grund, 'ich_bin_host');
});

test('hostUebernahmePruefen: nach 15 s ohne Lebenszeichen uebernimmt nur der erste Kandidat', () => {
  const jetzt = T0 + 15_001;
  const p = [
    spieler('host', T0, T0),
    spieler('carla', T0 + 3_000, jetzt),
    spieler('ben', T0 + 1_000, jetzt),
  ];

  const ben = hostUebernahmePruefen({ spieler: p, aktuellerHostId: 'host', ichId: 'ben', jetzt });
  assert.equal(ben.uebernehmen, true);
  assert.equal(ben.grund, 'uebernehmen');
  assert.equal(ben.naechsterHostId, 'ben');

  const carla = hostUebernahmePruefen({ spieler: p, aktuellerHostId: 'host', ichId: 'carla', jetzt });
  assert.equal(carla.uebernehmen, false);
  assert.equal(carla.grund, 'nicht_berechtigt');
  assert.equal(carla.naechsterHostId, 'ben');

  // Niemand sonst da: kein Uebernehmen.
  const allein = hostUebernahmePruefen({
    spieler: [spieler('host', T0, T0), spieler('ben', T0 + 1_000, T0)],
    aktuellerHostId: 'host',
    ichId: 'ben',
    jetzt,
  });
  assert.equal(allein.uebernehmen, false);
  assert.equal(allein.grund, 'niemand_verfuegbar');
  assert.equal(allein.naechsterHostId, null);
});

test('Kein Doppel-Host: nur der eine Kandidat mit passender alter Host-ID darf wechseln (CAS)', () => {
  const jetzt = T0 + 15_001;
  const p = [spieler('host', T0, T0), spieler('ben', T0 + 1_000, jetzt), spieler('carla', T0 + 2_000, jetzt)];

  const ben = hostUebernahmePruefen({ spieler: p, aktuellerHostId: 'host', ichId: 'ben', jetzt });
  const carla = hostUebernahmePruefen({ spieler: p, aktuellerHostId: 'host', ichId: 'carla', jetzt });

  // Ben und Carla pruefen gleichzeitig gegen denselben gelesenen Host.
  const benDarf = hostAnspruchErlaubt({ erwarteterHostId: 'host', gelesenerHostId: 'host', ichId: 'ben', naechsterHostId: ben.naechsterHostId });
  const carlaDarf = hostAnspruchErlaubt({ erwarteterHostId: 'host', gelesenerHostId: 'host', ichId: 'carla', naechsterHostId: ben.naechsterHostId });
  assert.equal(benDarf, true);
  assert.equal(carlaDarf, false, 'zwei Kandidaten mit demselben Anspruch: nur der Kandidat selbst');

  // Ben hat gewechselt: Carlas CAS mit alter Host-ID schlaegt fehl.
  const carlaVeraltet = hostAnspruchErlaubt({ erwarteterHostId: 'host', gelesenerHostId: 'ben', ichId: 'carla', naechsterHostId: 'carla' });
  assert.equal(carlaVeraltet, false, 'veraltete Host-ID: kein zweiter Wechsel');

  // Der bisherige Host kann sich nicht selbst als neuer Host eintragen.
  assert.equal(hostAnspruchErlaubt({ erwarteterHostId: 'host', gelesenerHostId: 'host', ichId: 'host', naechsterHostId: 'host' }), false);
  // Ohne Kandidat kein Wechsel.
  assert.equal(hostAnspruchErlaubt({ erwarteterHostId: 'host', gelesenerHostId: 'host', ichId: 'ben', naechsterHostId: null }), false);
  // Erster Host (alter Host null) darf von einem Mitglied gesetzt werden.
  assert.equal(hostAnspruchErlaubt({ erwarteterHostId: null, gelesenerHostId: null, ichId: 'ben', naechsterHostId: 'ben' }), true);
});

test('Herzschlag-Takt und Gueltigkeit eines Host-Anspruchs aus dem Netz', () => {
  assert.equal(HOST_HERZSCHLAG_MS, 3_000);
  assert.equal(hostHerzschlagFaellig(T0, T0 + 2_999), false);
  assert.equal(hostHerzschlagFaellig(T0, T0 + 3_000), true);
  assert.equal(hostHerzschlagFaellig(Number.NaN, T0), true);

  const basis = {
    bisherigerHostId: 'host',
    bisherigerHostLetzterKontakt: T0,
    anspruchstellerId: 'ben',
    anspruchGestelltAm: T0 + 15_100,
  };
  assert.equal(hostAnspruchGueltig({ ...basis, jetzt: T0 + 16_000 }), true);
  assert.equal(hostAnspruchGueltig({ ...basis, jetzt: T0 + 15_000 }), false, 'Host noch nicht lange genug stumm');
  assert.equal(hostAnspruchGueltig({ ...basis, jetzt: T0 + 15_100 + 15_001 }), false, 'Anspruch zu alt');
  assert.equal(hostAnspruchGueltig({ ...basis, anspruchstellerId: 'host', jetzt: T0 + 16_000 }), false, 'Host kann nicht selbst beanspruchen');
});
