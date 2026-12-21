import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoomClient, type NetzStatusQuelle, type RoomClient } from './roomClient.ts';
import { raumcodePruefen } from './raumcode.ts';
import { FakeWelt, fakeClient, type FakeClient } from './testFakeSupabase.ts';
import { MAX_SPIELER, NetzFehler, kanalName, type FehlerCode, type NetzEreignis } from './types.ts';

const T0 = 1_000_000;

function festerZufall(start: number): () => number {
  let seed = start;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

interface Pruefstand {
  welt: FakeWelt;
  uhr: { jetzt: number };
  client(): { rc: RoomClient; fake: FakeClient };
}

function neuerPruefstand(): Pruefstand {
  const uhr = { jetzt: T0 };
  const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
  let seed = 4711;
  return {
    welt,
    uhr,
    client() {
      seed += 1;
      const fake = fakeClient(welt);
      const rc = createRoomClient({
        client: fake,
        jetzt: () => uhr.jetzt,
        zufall: festerZufall(seed * 7919),
      });
      return { rc, fake };
    },
  };
}

async function fehlerCode(versprechen: Promise<unknown>): Promise<FehlerCode> {
  try {
    await versprechen;
  } catch (fehler) {
    assert.ok(fehler instanceof NetzFehler, `erwartet NetzFehler, bekommen: ${String(fehler)}`);
    return fehler.code;
  }
  assert.fail('Es haette ein Fehler kommen muessen.');
}

test('Raum anlegen: 6-stelliger Code, Ersteller ist Host, Retry bei belegtem Code', async () => {
  const stand = neuerPruefstand();
  const a = stand.client();
  const ergebnis = await a.rc.raumAnlegen({ name: 'Max', landId: 'de' });

  assert.equal(raumcodePruefen(ergebnis.raum.code), true);
  assert.equal(ergebnis.raum.code.length, 6);
  assert.equal(ergebnis.raum.status, 'wartend');
  assert.equal(ergebnis.raum.hostSpielerId, ergebnis.spieler.id);
  assert.equal(ergebnis.raum.spielerzahl, 1);
  assert.equal(ergebnis.spieler.name, 'Max');
  assert.equal(ergebnis.spieler.landId, 'de');
  assert.equal(ergebnis.spieler.istKi, false);
  assert.equal(ergebnis.spieler.verbunden, true);
  assert.equal(ergebnis.wiederverbunden, false);
  assert.equal(await a.rc.hostPruefen(), true);
  assert.ok(a.rc.benutzerId);
  assert.equal(a.rc.raum?.code, ergebnis.raum.code);
  assert.equal(a.rc.spieler?.id, ergebnis.spieler.id);

  // Neuer Client mit gleichem Zufall: erster Code ist belegt (EUR09), dann Retry.
  const bFake = fakeClient(stand.welt);
  const b = createRoomClient({ client: bFake, jetzt: () => stand.uhr.jetzt, zufall: festerZufall(4712 * 7919) });
  const bErgebnis = await b.raumAnlegen({ name: 'Ben' });
  assert.notEqual(bErgebnis.raum.code, ergebnis.raum.code);
  assert.equal(raumcodePruefen(bErgebnis.raum.code), true);
  assert.equal(bErgebnis.raum.hostSpielerId, bErgebnis.spieler.id);
  assert.equal(bErgebnis.spieler.landId, null);

  // Leerer/zu langer Name und falsches Land werden vorab abgelehnt.
  const c = stand.client();
  assert.equal(await fehlerCode(c.rc.raumAnlegen({ name: '   ' })), 'NAME_UNGUELTIG');
  assert.equal(await fehlerCode(c.rc.raumAnlegen({ name: 'x'.repeat(25) })), 'NAME_UNGUELTIG');
  assert.equal(await fehlerCode(c.rc.raumAnlegen({ name: 'Carla', landId: 'DEU' })), 'LAND_UNGUELTIG');
});

test('Raum beitreten: Gross/Kleinschreibung egal, Spielerliste, Land belegt, Reconnect, falscher Code', async () => {
  const stand = neuerPruefstand();
  const a = stand.client();
  const raum = (await a.rc.raumAnlegen({ name: 'Max', landId: 'de' })).raum;

  stand.uhr.jetzt += 1000;
  const b = stand.client();
  const beitritt = await b.rc.raumBeitreten({ code: `  ${raum.code.slice(0, 3).toLowerCase()}-${raum.code.slice(3).toLowerCase()} `, name: 'Ben', landId: 'fr' });
  assert.equal(beitritt.raum.id, raum.id);
  assert.equal(beitritt.raum.spielerzahl, 2);
  assert.equal(beitritt.wiederverbunden, false);
  assert.equal(beitritt.spieler.landId, 'fr');

  // Lands double check
  const d = stand.client();
  assert.equal(await fehlerCode(d.rc.raumBeitreten({ code: raum.code, name: 'Dora', landId: 'de' })), 'LAND_BELEGT');

  // Schon im Raum: nur neu verbinden, gleicher Spieler, gleiches Land.
  b.rc.kanalVerlassen();
  const nochmal = await b.rc.raumBeitreten({ code: raum.code.toLowerCase(), name: 'Ben neu' });
  assert.equal(nochmal.wiederverbunden, true);
  assert.equal(nochmal.spieler.id, beitritt.spieler.id);
  assert.equal(nochmal.spieler.landId, 'fr');
  assert.equal(nochmal.spieler.name, 'Ben neu');
  assert.equal(nochmal.raum.spielerzahl, 2);

  const liste = await a.rc.spielerListe();
  assert.deepEqual(liste.map((p) => p.name), ['Max', 'Ben neu']);

  // Falsche Codes
  assert.equal(await fehlerCode(a.rc.raumBeitreten({ code: 'ZZZZZZ', name: 'X' })), 'RAUM_NICHT_GEFUNDEN');
  assert.equal(await fehlerCode(a.rc.raumBeitreten({ code: 'ABC0IO', name: 'X' })), 'CODE_UNGUELTIG');
  assert.equal(await fehlerCode(a.rc.raumBeitreten({ code: 'ABC', name: 'X' })), 'CODE_UNGUELTIG');
  assert.equal(await fehlerCode(a.rc.raumBeitreten({ code: raum.code, name: '' })), 'NAME_UNGUELTIG');
});

test('Fehler wenn Raum voll: 15. Spieler bekommt RAUM_VOLL', async () => {
  const stand = neuerPruefstand();
  const host = stand.client();
  const raum = (await host.rc.raumAnlegen({ name: 'Host', landId: 'aa' })).raum;

  for (let i = 2; i <= MAX_SPIELER; i += 1) {
    const g = stand.client();
    const land = `${String.fromCharCode(96 + i)}a`;
    await g.rc.raumBeitreten({ code: raum.code, name: `Spieler ${i}`, landId: land });
  }
  assert.equal((await host.rc.spielerListe()).length, MAX_SPIELER);
  assert.equal(stand.welt.rooms[0]!.spielerzahl, MAX_SPIELER);

  const zuViel = stand.client();
  assert.equal(await fehlerCode(zuViel.rc.raumBeitreten({ code: raum.code, name: 'Zuviel' })), 'RAUM_VOLL');
  assert.equal((await host.rc.spielerListe()).length, MAX_SPIELER);
});

test('Befehl senden und ab Runde X abholen, mit Runde, Spiele-ID und eigenem Namen', async () => {
  const stand = neuerPruefstand();
  const a = stand.client();
  const raum = (await a.rc.raumAnlegen({ name: 'Max', landId: 'de' })).raum;
  stand.uhr.jetzt += 1000;
  const b = stand.client();
  const bSpieler = (await b.rc.raumBeitreten({ code: raum.code, name: 'Ben', landId: 'fr' })).spieler;

  const aSpieler = a.rc.spieler!;
  const b1 = await a.rc.befehlSenden({ raumId: raum.id, spielerId: aSpieler.id, runde: 1, spielId: 'spiel-1', befehl: { typ: 'stadt', stadt: 'berlin' } });
  stand.uhr.jetzt += 10;
  await b.rc.befehlSenden({ raumId: raum.id, spielerId: bSpieler.id, runde: 1, spielId: 'spiel-1', befehl: { typ: 'truppe', anzahl: 3 } });
  stand.uhr.jetzt += 10;
  await a.rc.befehlSenden({ raumId: raum.id, spielerId: aSpieler.id, runde: 2, spielId: 'spiel-1', befehl: { typ: 'angriff', von: 'berlin', nach: 'paris' } });
  stand.uhr.jetzt += 10;
  await a.rc.befehlSenden({ raumId: raum.id, spielerId: aSpieler.id, runde: 3, spielId: 'spiel-2', befehl: { typ: 'stadt', stadt: 'hamburg' } });

  assert.equal(b1.spielId, 'spiel-1');
  assert.equal(b1.typ, 'stadt');
  assert.equal(b1.runde, 1);
  assert.equal(b1.spielerId, aSpieler.id);
  assert.deepEqual(b1.daten, { stadt: 'berlin' });
  assert.equal(typeof b1.id, 'number');
  assert.equal(b1.erstelltAm, stand.uhr.jetzt - 30);

  // In der Datenbank liegt jsonb mit spielId und typ.
  assert.deepEqual(stand.welt.commands[0]!.befehl, { typ: 'stadt', stadt: 'berlin', spielId: 'spiel-1' });

  const abRunde2 = await b.rc.befehleAbRunde(raum.id, 2);
  assert.deepEqual(abRunde2.map((c) => [c.runde, c.typ, c.spielId]), [[2, 'angriff', 'spiel-1'], [3, 'stadt', 'spiel-2']]);

  const nurSpiel1 = await b.rc.befehleAbRunde(raum.id, 1, 'spiel-1');
  assert.deepEqual(nurSpiel1.map((c) => c.typ), ['stadt', 'truppe', 'angriff']);
  assert.deepEqual(nurSpiel1.map((c) => c.runde), [1, 1, 2]);

  assert.equal((await a.rc.befehleAbRunde(raum.id, 0)).length, 4);
  assert.equal((await a.rc.befehleAbRunde(raum.id, 9)).length, 0);

  // Nicht im eigenen Namen: B darf nicht fuer A senden; A (Host) nicht fuer B (Mensch).
  assert.equal(await fehlerCode(b.rc.befehlSenden({ raumId: raum.id, spielerId: aSpieler.id, runde: 4, spielId: 'spiel-1', befehl: { typ: 'x' } })), 'NICHT_IM_RAUM');
  assert.equal(await fehlerCode(a.rc.befehlSenden({ raumId: raum.id, spielerId: bSpieler.id, runde: 4, spielId: 'spiel-1', befehl: { typ: 'x' } })), 'NICHT_IM_RAUM');

  // Host darf fuer KI-Spieler senden.
  const ki = stand.welt.zeileAnlegen('europa_players', { raum: raum.id, user_id: null, name: 'KI', land_id: 'pl', ist_ki: true }, stand.welt.jetztIso());
  const kiBefehl = await a.rc.befehlSenden({ raumId: raum.id, spielerId: String(ki.id), runde: 4, spielId: 'spiel-1', befehl: { typ: 'ki_zug' } });
  assert.equal(kiBefehl.spielerId, ki.id);
  assert.equal(await fehlerCode(b.rc.befehlSenden({ raumId: raum.id, spielerId: String(ki.id), runde: 4, spielId: 'spiel-1', befehl: { typ: 'ki_zug' } })), 'NICHT_IM_RAUM');

  // Ungueltige Befehle
  assert.equal(await fehlerCode(a.rc.befehlSenden({ raumId: raum.id, spielerId: aSpieler.id, runde: -1, spielId: 'spiel-1', befehl: { typ: 'x' } })), 'BEFEHL_UNGUELTIG');
  assert.equal(await fehlerCode(a.rc.befehlSenden({ raumId: raum.id, spielerId: aSpieler.id, runde: 5, spielId: '', befehl: { typ: 'x' } })), 'BEFEHL_UNGUELTIG');
  assert.equal(await fehlerCode(a.rc.befehlSenden({ raumId: raum.id, spielerId: aSpieler.id, runde: 5, spielId: 'spiel-1', befehl: { typ: '' } })), 'BEFEHL_UNGUELTIG');
  assert.equal(await fehlerCode(a.rc.befehlSenden({ raumId: raum.id, spielerId: aSpieler.id, runde: 5, spielId: 'spiel-1', befehl: { typ: 'riesig', daten: 'x'.repeat(5000) } })), 'BEFEHL_UNGUELTIG');
});

test('Spielstand: nur der Host speichert, Version zaehlt hoch, Konflikt und Groessenlimit', async () => {
  const stand = neuerPruefstand();
  const a = stand.client();
  const raum = (await a.rc.raumAnlegen({ name: 'Max', landId: 'de' })).raum;
  stand.uhr.jetzt += 1000;
  const b = stand.client();
  await b.rc.raumBeitreten({ code: raum.code, name: 'Ben', landId: 'fr' });

  // Noch kein Spielstand
  assert.equal(await b.rc.spielstandLaden(raum.id), null);
  assert.equal(await b.rc.hostPruefen(), false);
  assert.equal(await a.rc.hostPruefen(), true);

  // Nicht-Host darf nicht speichern.
  assert.equal(await fehlerCode(b.rc.spielstandSpeichern(raum.id, { runde: 1 })), 'NICHT_HOST');
  assert.equal(stand.welt.saves.length, 0);

  // Host legt an (Version 1).
  const v1 = await a.rc.spielstandSpeichern(raum.id, { runde: 1, laender: { de: 3 } });
  assert.equal(v1.version, 1);
  const geladen1 = await b.rc.spielstandLaden(raum.id);
  assert.equal(geladen1?.version, 1);
  assert.deepEqual(geladen1?.spielstand, { runde: 1, laender: { de: 3 } });
  assert.equal(geladen1?.aktualisiertAm, v1.aktualisiertAm);

  // Erneutes Anlegen mit Version 0 scheitert (schon da).
  assert.equal(await fehlerCode(a.rc.spielstandSpeichern(raum.id, { runde: 99 })), 'VERSION_KONFLIKT');

  // Update mit passender Version -> Version 2.
  stand.uhr.jetzt += 500;
  const v2 = await a.rc.spielstandSpeichern(raum.id, { runde: 2, laender: { de: 4 } }, 1);
  assert.equal(v2.version, 2);
  assert.deepEqual((await b.rc.spielstandLaden(raum.id))?.spielstand, { runde: 2, laender: { de: 4 } });

  // Veraltete Version -> Konflikt, Stand bleibt.
  assert.equal(await fehlerCode(a.rc.spielstandSpeichern(raum.id, { runde: 3 }, 1)), 'VERSION_KONFLIKT');
  assert.equal((await a.rc.spielstandLaden(raum.id))?.version, 2);

  // Groessenlimit und ungueltige Eingaben.
  assert.equal(await fehlerCode(a.rc.spielstandSpeichern(raum.id, { gross: 'x'.repeat(300_000) }, 2)), 'SPIELSTAND_UNGUELTIG');
  assert.equal(await fehlerCode(a.rc.spielstandSpeichern(raum.id, null as unknown as Record<string, unknown>, 2)), 'SPIELSTAND_UNGUELTIG');
  assert.equal(await fehlerCode(a.rc.spielstandSpeichern(raum.id, { runde: 3 }, -1)), 'SPIELSTAND_UNGUELTIG');
  assert.equal((await a.rc.spielstandLaden(raum.id))?.version, 2);
});

test('Host-Wechsel: erst nach 15 s, dann uebernimmt wer am laengsten dabei ist, kein Doppel-Host', async () => {
  const stand = neuerPruefstand();
  const a = stand.client();
  const raum = (await a.rc.raumAnlegen({ name: 'Host', landId: 'de' })).raum;
  stand.uhr.jetzt += 1000;
  const b = stand.client();
  await b.rc.raumBeitreten({ code: raum.code, name: 'Ben', landId: 'fr' });
  stand.uhr.jetzt += 1000;
  const c = stand.client();
  await c.rc.raumBeitreten({ code: raum.code, name: 'Carla', landId: 'it' });

  const host = a.rc.spieler!;
  const ben = b.rc.spieler!;
  const carla = c.rc.spieler!;

  // Host ist aktiv (Herzschlag bei t0+3000): niemand uebernimmt.
  stand.uhr.jetzt = T0 + 3000;
  await a.rc.herzschlag();
  await b.rc.herzschlag();
  await c.rc.herzschlag();
  stand.uhr.jetzt = T0 + 3000 + 15_000; // genau 15 s: noch aktiv
  const nochAktiv = await b.rc.hostWechselVorschlagen();
  assert.equal(nochAktiv.erfolgreich, false);
  assert.equal(nochAktiv.grund, 'host_aktiv');
  assert.equal(stand.welt.rooms[0]!.host_spieler_id, host.id);

  // 1 ms spaeter: Host ist stumm, Ben (laenger dabei als Carla) uebernimmt.
  stand.uhr.jetzt = T0 + 3000 + 15_001;
  await b.rc.herzschlag();
  await c.rc.herzschlag();
  stand.uhr.jetzt = T0 + 3000 + 15_001;

  const carlaZuerst = await c.rc.hostWechselVorschlagen();
  assert.equal(carlaZuerst.erfolgreich, false);
  assert.equal(carlaZuerst.grund, 'nicht_berechtigt');
  assert.equal(carlaZuerst.neuerHostId, ben.id);

  const benUebernimmt = await b.rc.hostWechselVorschlagen();
  assert.equal(benUebernimmt.erfolgreich, true);
  assert.equal(benUebernimmt.grund, 'uebernommen');
  assert.equal(benUebernimmt.bisherigerHostId, host.id);
  assert.equal(benUebernimmt.neuerHostId, ben.id);
  assert.equal(stand.welt.rooms[0]!.host_spieler_id, ben.id);
  assert.equal(b.rc.raum?.hostSpielerId, ben.id);

  // Jetzt ist Ben Host: A und C duerfen nicht speichern, Ben schon.
  assert.equal(await a.rc.hostPruefen(), false);
  assert.equal(await b.rc.hostPruefen(), true);
  assert.equal(await fehlerCode(a.rc.spielstandSpeichern(raum.id, { runde: 1 })), 'NICHT_HOST');
  assert.equal(await fehlerCode(c.rc.spielstandSpeichern(raum.id, { runde: 1 })), 'NICHT_HOST');
  const benStand = await b.rc.spielstandSpeichern(raum.id, { runde: 1 });
  assert.equal(benStand.version, 1);
  assert.equal((await c.rc.spielstandLaden(raum.id))?.version, 1);
});

test('Kein Doppel-Host bei gleichzeitigem Uebernahme-Versuch', async () => {
  const stand = neuerPruefstand();
  const a = stand.client();
  const raum = (await a.rc.raumAnlegen({ name: 'Host', landId: 'de' })).raum;
  stand.uhr.jetzt += 1000;
  const b = stand.client();
  await b.rc.raumBeitreten({ code: raum.code, name: 'Ben', landId: 'fr' });
  stand.uhr.jetzt += 1000;
  const c = stand.client();
  await c.rc.raumBeitreten({ code: raum.code, name: 'Carla', landId: 'it' });

  // Host bleibt ohne Herzschlag; Ben und Carla sind frisch.
  stand.uhr.jetzt = T0 + 10_000;
  await b.rc.herzschlag();
  await c.rc.herzschlag();
  stand.uhr.jetzt = T0 + 10_000 + 15_000;

  const [rBen, rCarla] = await Promise.all([b.rc.hostWechselVorschlagen(), c.rc.hostWechselVorschlagen()]);
  const erfolgreich = [rBen, rCarla].filter((r) => r.erfolgreich);
  assert.equal(erfolgreich.length, 1, 'genau ein Wechsel');
  assert.equal(erfolgreich[0]!.neuerHostId, b.rc.spieler!.id);
  assert.equal(stand.welt.rooms[0]!.host_spieler_id, b.rc.spieler!.id);

  // Danach ist Ben Host; Carla kann nicht auch Host werden, solange Ben lebt.
  const carlaNochmal = await c.rc.hostWechselVorschlagen();
  assert.equal(carlaNochmal.erfolgreich, false);
  assert.equal(carlaNochmal.grund, 'host_aktiv');
  assert.equal(stand.welt.rooms[0]!.host_spieler_id, b.rc.spieler!.id);

  // Host gibt selbst ab (Raum verlassen): naechster Kandidat wird Host.
  const benId = b.rc.spieler!.id;
  await b.rc.raumVerlassen();
  assert.equal(stand.welt.rooms[0]!.host_spieler_id, c.rc.spieler!.id);
  assert.equal(stand.welt.players.find((p) => p.id === benId)!.verbunden, false);
});

test('Reconnect laedt den Spielstand neu und meldet den Spieler wieder als verbunden', async () => {
  const stand = neuerPruefstand();
  const a = stand.client();
  const raum = (await a.rc.raumAnlegen({ name: 'Max', landId: 'de' })).raum;
  stand.uhr.jetzt += 1000;
  const b = stand.client();
  await b.rc.raumBeitreten({ code: raum.code, name: 'Ben', landId: 'fr' });

  await a.rc.spielstandSpeichern(raum.id, { runde: 5, zug: 'de' });
  stand.uhr.jetzt += 5000;

  // Netz weg: Spieler gilt als nicht verbunden, Stand in der DB ist neuer.
  const bZeile = stand.welt.players.find((p) => p.id === b.rc.spieler!.id)!;
  bZeile.verbunden = false;
  bZeile.letzter_kontakt = new Date(T0 + 1000).toISOString();
  await a.rc.spielstandSpeichern(raum.id, { runde: 6, zug: 'de' }, 1);
  stand.uhr.jetzt += 2000;

  const ergebnis = await b.rc.neuVerbinden();
  assert.equal(ergebnis.spieler.verbunden, true);
  assert.equal(ergebnis.spieler.letzterKontakt, stand.uhr.jetzt);
  assert.equal(bZeile.verbunden, true);
  assert.equal(bZeile.letzter_kontakt, new Date(stand.uhr.jetzt).toISOString());
  assert.equal(ergebnis.spielstand?.version, 2);
  assert.deepEqual(ergebnis.spielstand?.spielstand, { runde: 6, zug: 'de' });
  assert.equal(b.rc.verbindungsStatus, 'online');

  // Ohne Raum kein Reconnect.
  const c = stand.client();
  assert.equal(await fehlerCode(c.rc.neuVerbinden()), 'NICHT_IM_RAUM');
});

test('Realtime: privater Kanal pro Raum, Broadcast (befehl/stand/host) und Presence', async () => {
  const stand = neuerPruefstand();
  const a = stand.client();
  const raum = (await a.rc.raumAnlegen({ name: 'Max', landId: 'de' })).raum;
  const aSpieler = a.rc.spieler!;

  const kanalA = stand.welt.kanaele.find((k) => k.name === kanalName(raum.code));
  assert.ok(kanalA, 'Kanal mit Raumnamen');
  assert.equal((kanalA!.config as { private?: boolean }).private, true);
  assert.equal((kanalA!.config as { presence?: { key?: string } }).presence?.key, aSpieler.id);

  stand.uhr.jetzt += 1000;
  const b = stand.client();
  const bSpieler = (await b.rc.raumBeitreten({ code: raum.code, name: 'Ben', landId: 'fr' })).spieler;

  const beiB: NetzEreignis[] = [];
  const beiA: NetzEreignis[] = [];
  b.rc.aufEreignis((e) => beiB.push(e));
  a.rc.aufEreignis((e) => beiA.push(e));

  // Presence: beide sind im Kanal (A tritt dem Kanal neu bei, dabei wird Presence gemeldet).
  let onlineA: string[] = [];
  let onlineB: string[] = [];
  a.rc.aufEreignis((e) => {
    if (e.art === 'spieler') onlineA = e.onlineSpielerIds;
  });
  b.rc.aufEreignis((e) => {
    if (e.art === 'spieler') onlineB = e.onlineSpielerIds;
  });
  a.rc.kanalVerlassen();
  a.rc.kanalBetreten();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(onlineA.slice().sort(), [aSpieler.id, bSpieler.id].sort());
  assert.deepEqual(onlineB.slice().sort(), [aSpieler.id, bSpieler.id].sort());

  // Befehl von A kommt bei B per Broadcast an.
  const gesendet = await a.rc.befehlSenden({ raumId: raum.id, spielerId: aSpieler.id, runde: 1, spielId: 'spiel-1', befehl: { typ: 'stadt', stadt: 'berlin' } });
  const befehlEvent = beiB.find((e) => e.art === 'befehl');
  assert.ok(befehlEvent && befehlEvent.art === 'befehl');
  assert.equal(befehlEvent.befehl.typ, 'stadt');
  assert.equal(befehlEvent.befehl.runde, 1);
  assert.equal(befehlEvent.befehl.spielId, 'spiel-1');
  assert.equal(befehlEvent.befehl.spielerId, aSpieler.id);
  assert.equal(befehlEvent.befehl.typ, gesendet.typ);
  // Absender bekommt den eigenen Broadcast nicht (self: false).
  assert.equal(beiA.some((e) => e.art === 'befehl'), false);

  // Spielstand-Broadcast.
  await a.rc.spielstandSpeichern(raum.id, { runde: 1 });
  const standEvent = beiB.find((e) => e.art === 'stand');
  assert.ok(standEvent && standEvent.art === 'stand');
  assert.equal(standEvent.version, 1);
  assert.equal(standEvent.raumId, raum.id);

  // Host-Abgabe per Broadcast.
  await a.rc.raumVerlassen();
  const hostEvent = beiB.find((e) => e.art === 'host');
  assert.ok(hostEvent && hostEvent.art === 'host');
  assert.equal(hostEvent.hostSpielerId, bSpieler.id);
  assert.equal(b.rc.raum?.hostSpielerId, bSpieler.id);
});

test('Verbindung ueberwachen meldet Online/Offline und Raum verlassen gibt den Host ab', async () => {
  const uhr = { jetzt: T0 };
  const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
  const handler: Array<(online: boolean) => void> = [];
  const quelle: NetzStatusQuelle = {
    online: () => true,
    aufAenderung: (h) => {
      handler.push(h);
      return () => {
        const i = handler.indexOf(h);
        if (i >= 0) handler.splice(i, 1);
      };
    },
  };
  const fakeA = fakeClient(welt);
  const a = createRoomClient({ client: fakeA, jetzt: () => uhr.jetzt, zufall: festerZufall(11), netzStatusQuelle: quelle });
  const raum = (await a.raumAnlegen({ name: 'Max', landId: 'de' })).raum;
  uhr.jetzt += 1000;
  const fakeB = fakeClient(welt);
  const b = createRoomClient({ client: fakeB, jetzt: () => uhr.jetzt, zufall: festerZufall(12), netzStatusQuelle: quelle });
  const bSpieler = (await b.raumBeitreten({ code: raum.code, name: 'Ben', landId: 'fr' })).spieler;

  const status: string[] = [];
  const stop = a.verbindungUeberwachen((s) => status.push(s));
  assert.deepEqual(status, ['online']);
  for (const h of handler.slice()) h(false);
  assert.deepEqual(status, ['online', 'offline']);
  assert.equal(a.verbindungsStatus, 'offline');
  for (const h of handler.slice()) h(true);
  assert.deepEqual(status, ['online', 'offline', 'online']);
  stop();
  assert.equal(handler.length, 0);

  // Host verlaesst den Raum: verbunden=false, Host geht an Ben.
  await a.raumVerlassen();
  assert.equal(a.raum, null);
  assert.equal(a.spieler, null);
  const aZeile = welt.players.find((p) => p.name === 'Max')!;
  assert.equal(aZeile.verbunden, false);
  assert.equal(welt.rooms[0]!.host_spieler_id, bSpieler.id);
  // A ist aus dem Kanal raus, nur B ist noch angemeldet.
  assert.equal(fakeA.kanalAnzahl(), 1);
  assert.equal(welt.kanaele[0]!.name, kanalName(raum.code));
});
