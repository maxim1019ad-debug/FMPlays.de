import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestGame, runTicks} from '../core/testFixture';
import {applyCommand} from '../core/state';
import {getRelation} from '../core/diplomacy';
import {
  MAX_REPARATIONS_PCT,
  MIN_TRUST_FOR_ALLIANCE,
  PP_COST_DECLARE_WAR,
  PP_COST_OFFER_ALLIANCE,
  PP_COST_OFFER_PEACE,
  TECHS,
} from '../core/balance';
import {
  alleTruppen,
  buendnisAntwortBefehl,
  buendnisBefehl,
  buendnisMoeglichkeit,
  diplomatieFuerLand,
  diplomatieListe,
  forschungMoeglichkeit,
  forschungsBefehl,
  forschungsLage,
  friedensBefehl,
  friedenAntwortBefehl,
  friedenMoeglichkeit,
  kiAnzeigeJeLand,
  kiStufeText,
  kriegBefehl,
  kriegMoeglichkeit,
  mengeSetzen,
  reparationsBetrag,
  schwierigkeitAnwenden,
  truppenBefehl,
  truppenZielPruefen,
  truppenZiele,
  vorhandeneEinheiten,
  zielBeschreibung,
} from './index';

test('Truppen verschieben in eigene Nachbarstadt wird vorher geprüft und läuft über applyCommand', () => {
  const state = createTestGame();
  const berlin = state.cities.berlin;
  assert.deepEqual(alleTruppen(berlin), {infantry: 15});
  assert.equal(vorhandeneEinheiten(berlin).length, 1);

  const ok = truppenZielPruefen(state, 'DE', 'berlin', 'hamburg', {infantry: 5});
  assert.equal(ok.ok, true);
  assert.equal(ok.art, 'move');
  assert.equal(ok.ticks, 1);

  // Zu viele Truppen: abgelehnt mit Grund
  const zuViel = truppenZielPruefen(state, 'DE', 'berlin', 'hamburg', {infantry: 16});
  assert.equal(zuViel.ok, false);
  assert.match(zuViel.reason ?? '', /Nicht genug Infanterie/);

  // Gleiche Stadt: abgelehnt
  assert.equal(truppenZielPruefen(state, 'DE', 'berlin', 'berlin', {infantry: 1}).ok, false);

  // Leere Auswahl: abgelehnt
  const leer = truppenZielPruefen(state, 'DE', 'berlin', 'hamburg', {});
  assert.equal(leer.ok, false);
  assert.match(leer.reason ?? '', /Keine Truppen/);

  const result = applyCommand(state, 'p1', truppenBefehl('move', 'berlin', 'hamburg', {infantry: 5}));
  assert.equal(result.ok, true, result.reason);
  assert.equal(berlin.units.infantry, 10);
  const mission = state.missions.find((entry) => entry.toCityId === 'hamburg');
  assert.ok(mission);
  assert.equal(mission.kind, 'move');
  runTicks(state, 1);
  assert.equal(state.cities.hamburg.units.infantry, 5 + 15);
});

test('Angriff braucht Krieg, Nachbarschaft und genug Truppen; Grund wird angezeigt', () => {
  const state = createTestGame();
  // Frieden: Angriff nicht erlaubt, Grund nennt fehlende Kriegserklärung
  const frieden = truppenZielPruefen(state, 'DE', 'berlin', 'paris', {infantry: 5});
  assert.equal(frieden.ok, false);
  assert.equal(frieden.art, 'attack');
  assert.match(frieden.reason ?? '', /Kein Krieg mit Frankreich/);

  // Zu weit weg (Lyon ist 2 Hops von Berlin): auch im Krieg nicht erreichbar
  assert.equal(applyCommand(state, 'p1', kriegBefehl('FR')).ok, true);
  const zuWeit = truppenZielPruefen(state, 'DE', 'berlin', 'lyon', {infantry: 5});
  assert.equal(zuWeit.ok, false);
  assert.match(zuWeit.reason ?? '', /nicht erreichen/);

  // Angriff auf Paris: erlaubt
  const angriff = truppenZielPruefen(state, 'DE', 'berlin', 'paris', {infantry: 10});
  assert.equal(angriff.ok, true);
  assert.equal(angriff.art, 'attack');
  assert.equal(angriff.ticks, 1);

  const result = applyCommand(state, 'p1', truppenBefehl('attack', 'berlin', 'paris', {infantry: 10}));
  assert.equal(result.ok, true, result.reason);
  runTicks(state, 1);
  assert.ok(state.battles.some((battle) => battle.cityId === 'paris'), 'Schlacht um Paris hat begonnen');
});

test('Seeweg nur über Hafen: Schlachtschiff braucht Hafen an beiden Enden', () => {
  const state = createTestGame();
  state.cities.hamburg.units.battleship = 2;
  state.nations.DE.politicalPower = 200;
  assert.equal(applyCommand(state, 'p1', kriegBefehl('PL')).ok, true);
  assert.equal(applyCommand(state, 'p1', kriegBefehl('FR')).ok, true);

  // Hamburg (Hafen) -> Danzig (Hafen): Angriff erlaubt, 2 Tage Fahrtzeit
  const see = truppenZielPruefen(state, 'DE', 'hamburg', 'danzig', {battleship: 1});
  assert.equal(see.ok, true);
  assert.equal(see.ticks, 2);

  // Hamburg (Hafen) -> Paris (kein Hafen): abgelehnt
  state.cities.paris.harbor = false;
  const keinHafen = truppenZielPruefen(state, 'DE', 'hamburg', 'paris', {battleship: 1});
  assert.equal(keinHafen.ok, false);
  assert.match(keinHafen.reason ?? '', /Hafen zu Hafen/);

  // Ziel ohne Hafen: abgelehnt
  state.cities.danzig.harbor = false;
  const zielOhneHafen = truppenZielPruefen(state, 'DE', 'hamburg', 'danzig', {battleship: 1});
  assert.equal(zielOhneHafen.ok, false);
  assert.match(zielOhneHafen.reason ?? '', /Hafen zu Hafen/);
});

test('Ziel-Liste zeigt erreichbare Ziele, Angriffe und Gründe für nicht wählbare Ziele', () => {
  const state = createTestGame();
  const vorher = truppenZiele(state, 'DE', 'berlin');
  // Eigene Stadt Hamburg ist erreichbar, Paris ohne Krieg mit Grund gesperrt
  const hamburg = vorher.find((ziel) => ziel.toCityId === 'hamburg');
  assert.ok(hamburg);
  assert.equal(hamburg.erreichbar, true);
  assert.equal(hamburg.art, 'move');
  assert.equal(hamburg.ticks, 1);
  const parisVorher = vorher.find((ziel) => ziel.toCityId === 'paris');
  assert.ok(parisVorher);
  assert.equal(parisVorher.erreichbar, false);
  assert.match(parisVorher.reason ?? '', /Kein Krieg/);
  // Erreichbare Ziele stehen oben
  assert.equal(vorher[0].erreichbar, true);

  // Krieg mit Frankreich: Paris wird zum Angriffsziel, Lyon bleibt zu weit
  assert.equal(applyCommand(state, 'p1', kriegBefehl('FR')).ok, true);
  const nachher = truppenZiele(state, 'DE', 'berlin');
  const paris = nachher.find((ziel) => ziel.toCityId === 'paris');
  assert.ok(paris);
  assert.equal(paris.erreichbar, true);
  assert.equal(paris.art, 'attack');
  assert.match(zielBeschreibung(paris), /Paris · Angriff · 1 Tag/);

  // Auswahl-Menge wird auf den Bestand begrenzt
  const auswahl = mengeSetzen({}, state.cities.berlin, 'infantry', 99);
  assert.equal(auswahl.infantry, 15);
  assert.deepEqual(mengeSetzen(auswahl, state.cities.berlin, 'infantry', 0), {});
});

test('Diplomatie: Krieg, Frieden mit Reparationen und Bündnis achten auf Macht, Waffenruhe und Vertrauen', () => {
  const state = createTestGame();
  // Frieden: Kriegserklärung möglich
  assert.equal(kriegMoeglichkeit(state, 'DE', 'FR').enabled, true);
  // Zu wenig Macht: ausgegraut mit Grund
  state.nations.DE.politicalPower = PP_COST_DECLARE_WAR - 1;
  const zuWenig = kriegMoeglichkeit(state, 'DE', 'FR');
  assert.equal(zuWenig.enabled, false);
  assert.match(zuWenig.reason ?? '', /politische Macht/);
  state.nations.DE.politicalPower = 200;

  // Kriegserklärung über Befehl
  assert.equal(applyCommand(state, 'p1', kriegBefehl('FR')).ok, true);
  assert.equal(kriegMoeglichkeit(state, 'DE', 'FR').enabled, false);
  assert.match(kriegMoeglichkeit(state, 'DE', 'FR').reason ?? '', /bereits Krieg/);

  // Frieden: Regler 0..75, 76 wird abgelehnt
  assert.equal(friedenMoeglichkeit(state, 'DE', 'FR', 0).enabled, true);
  assert.equal(friedenMoeglichkeit(state, 'DE', 'FR', MAX_REPARATIONS_PCT).enabled, true);
  const zuViel = friedenMoeglichkeit(state, 'DE', 'FR', MAX_REPARATIONS_PCT + 1);
  assert.equal(zuViel.enabled, false);
  assert.match(zuViel.reason ?? '', /zwischen 0 und 75/);
  // Kein Krieg mit Polen: Frieden nicht möglich
  assert.match(friedenMoeglichkeit(state, 'DE', 'PL', 0).reason ?? '', /kein Krieg/);
  // Zu wenig Macht für Friedensangebot
  state.nations.DE.politicalPower = PP_COST_OFFER_PEACE - 1;
  assert.match(friedenMoeglichkeit(state, 'DE', 'FR', 0).reason ?? '', /politische Macht/);
  state.nations.DE.politicalPower = 200;

  // Eigenes Angebot senden
  state.nations.DE.money = 1000;
  assert.equal(applyCommand(state, 'p1', friedensBefehl('FR', 25)).ok, true);
  assert.equal(reparationsBetrag(state, 'DE', 25), 250);
  let info = diplomatieFuerLand(state, 'DE', 'FR');
  assert.ok(info.frieden.eigenesAngebot);
  assert.equal(info.frieden.eigenesAngebot?.reparationsPct, 25);
  assert.equal(info.frieden.eingehendesAngebot, null);
  assert.equal(info.frieden.annehmen.enabled, false);

  // Gegenangebot von Frankreich: Annehmen und Ablehnen werden angeboten
  state.nations.FR.money = 400;
  assert.equal(applyCommand(state, 'p2', friedensBefehl('DE', 50)).ok, true);
  info = diplomatieFuerLand(state, 'DE', 'FR');
  assert.equal(info.frieden.eingehendesAngebot?.reparationsPct, 50);
  assert.equal(info.frieden.annehmen.enabled, true);
  assert.equal(info.frieden.ablehnen.enabled, true);

  // Ablehnen: Krieg bleibt
  assert.equal(applyCommand(state, 'p1', friedenAntwortBefehl('FR', false)).ok, true);
  assert.equal(getRelation(state, 'DE', 'FR').status, 'war');
  assert.equal(diplomatieFuerLand(state, 'DE', 'FR').frieden.eingehendesAngebot, null);

  // Neues Angebot, annehmen: Frieden + Waffenruhe, Kriegserklärung gesperrt
  assert.equal(applyCommand(state, 'p2', friedensBefehl('DE', 50)).ok, true);
  const frMoneyBefore = state.nations.FR.money;
  assert.equal(applyCommand(state, 'p1', friedenAntwortBefehl('FR', true)).ok, true);
  assert.equal(getRelation(state, 'DE', 'FR').status, 'peace');
  assert.equal(state.nations.FR.money, frMoneyBefore - Math.floor((frMoneyBefore * 50) / 100));
  const inTruce = kriegMoeglichkeit(state, 'DE', 'FR');
  assert.equal(inTruce.enabled, false);
  assert.match(inTruce.reason ?? '', /Waffenruhe/);

  // Bündnis mit Polen
  assert.equal(buendnisMoeglichkeit(state, 'DE', 'PL').enabled, true);
  assert.equal(applyCommand(state, 'p1', buendnisBefehl('PL')).ok, true);
  let buendnis = diplomatieFuerLand(state, 'DE', 'PL').buendnis;
  assert.equal(buendnis.angebotVonMir, true);
  assert.equal(buendnis.enabled, false);
  assert.equal(buendnis.reason?.includes('Angebot läuft'), true);
  // Vertrauen zu gering: gesperrt mit Grund
  state.relations['DE|FR'].trust = MIN_TRUST_FOR_ALLIANCE - 1;
  const misstrauen = buendnisMoeglichkeit(state, 'DE', 'FR');
  assert.equal(misstrauen.enabled, false);
  assert.match(misstrauen.reason ?? '', /Vertrauen/);
  // Zu wenig Macht
  state.nations.DE.politicalPower = PP_COST_OFFER_ALLIANCE - 1;
  assert.match(buendnisMoeglichkeit(state, 'DE', 'PL').reason ?? '', /bereits|Macht/);
  state.nations.DE.politicalPower = 200;

  // Polen lehnt das erste Angebot ab und bietet dann selbst an
  assert.equal(applyCommand(state, 'p3', {type: 'respondAlliance', targetNationId: 'DE', accept: false}).ok, true);
  assert.equal(applyCommand(state, 'p3', buendnisBefehl('DE')).ok, true);
  buendnis = diplomatieFuerLand(state, 'DE', 'PL').buendnis;
  assert.equal(buendnis.angebotVomGegenueber, true);
  assert.equal(buendnis.annehmen.enabled, true);
  assert.equal(buendnis.ablehnen.enabled, true);
  assert.equal(applyCommand(state, 'p1', buendnisAntwortBefehl('PL', true)).ok, true);
  assert.equal(getRelation(state, 'DE', 'PL').status, 'allied');
  const infoAllied = diplomatieFuerLand(state, 'DE', 'PL');
  assert.equal(infoAllied.status, 'allied');
  assert.equal(infoAllied.krieg.enabled, false);
  assert.match(infoAllied.krieg.reason ?? '', /Bündnis/);
  assert.equal(infoAllied.buendnis.enabled, false);

  // Liste: Krieg steht vor Bündnis und Frieden, Ausgeschlossenes fehlt nicht
  assert.equal(applyCommand(state, 'p1', kriegBefehl('FR')).ok, false, 'Waffenruhe gilt noch');
  const liste = diplomatieListe(state, 'DE');
  assert.equal(liste.length, 2);
  assert.equal(liste[0].status, 'allied');
  assert.equal(getRelation(state, 'DE', 'FR').trust, MIN_TRUST_FOR_ALLIANCE - 1);
});

test('Forschung: Techniken aus balance, Start nur mit genug Geld und ohne laufendes Projekt', () => {
  const state = createTestGame();
  const lage = forschungsLage(state, 'DE');
  assert.equal(lage.techniken.length, TECHS.length);
  assert.equal(lage.laufend, null);
  const agrar = lage.techniken.find((tech) => tech.techId === 'agriculture');
  assert.ok(agrar);
  assert.equal(agrar.enabled, true);
  assert.equal(agrar.cost, 400);
  assert.equal(agrar.ticks, 5);

  // Zu wenig Geld: gesperrt mit Grund
  state.nations.DE.money = 100;
  const arm = forschungMoeglichkeit(state, 'DE', 'agriculture');
  assert.equal(arm.enabled, false);
  assert.match(arm.reason ?? '', /Nicht genug Geld/);
  state.nations.DE.money = 1000;

  // Starten
  assert.equal(applyCommand(state, 'p1', forschungsBefehl('agriculture')).ok, true);
  assert.equal(state.nations.DE.money, 600);
  const laufend = forschungsLage(state, 'DE');
  assert.ok(laufend.laufend);
  assert.equal(laufend.laufend?.techId, 'agriculture');
  assert.equal(laufend.laufend?.ticksLeft, 5);
  assert.equal(laufend.laufend?.prozent, 0);
  const andere = laufend.techniken.find((tech) => tech.techId === 'conscription');
  assert.ok(andere);
  assert.equal(andere.enabled, false);
  assert.match(andere.reason ?? '', /läuft bereits/);
  const laufendeTech = laufend.techniken.find((tech) => tech.techId === 'agriculture');
  assert.equal(laufendeTech?.laeuft, true);

  // Nach Ablauf erforscht, Restzeit zählt herunter (Landwirtschaft dauert 5 Tage)
  runTicks(state, 2);
  assert.equal(forschungsLage(state, 'DE').laufend?.ticksLeft, 3);
  runTicks(state, 3);
  const fertig = forschungsLage(state, 'DE');
  assert.equal(fertig.laufend, null);
  assert.equal(fertig.erforscht.includes('Landwirtschaft'), true);
  assert.equal(fertig.techniken.find((tech) => tech.techId === 'agriculture')?.erforscht, true);
  assert.match(forschungMoeglichkeit(state, 'DE', 'agriculture').reason ?? '', /bereits erforscht/);
});

test('Schwierigkeit beim Spielstart setzt KI-Profile und zeigt die Stufe je Land', () => {
  const stark = createTestGame();
  schwierigkeitAnwenden(stark, 'stark', 1);
  assert.equal(stark.ki?.profile.DE.staerke, 'stark');
  assert.equal(stark.ki?.profile.FR.staerke, 'stark');
  const anzeigeStark = kiAnzeigeJeLand(stark);
  assert.equal(kiStufeText(anzeigeStark.DE), '', 'Menschen-Land zeigt keine KI-Stufe');
  assert.equal(kiStufeText(anzeigeStark.FR), 'KI: stark');

  const mittel = createTestGame();
  schwierigkeitAnwenden(mittel, 'mittel', 1);
  assert.equal(Object.values(mittel.ki?.profile ?? {}).every((profil) => profil.staerke === 'mittel'), true);
  assert.equal(kiStufeText(kiAnzeigeJeLand(mittel).PL), 'KI: mittel');

  const gemischt = createTestGame();
  schwierigkeitAnwenden(gemischt, 'gemischt', 1);
  const stufen = Object.values(gemischt.ki?.profile ?? {}).map((profil) => profil.staerke);
  assert.equal(stufen.length, 3);
  assert.equal(stufen.every((stufe) => stufe === 'schwach' || stufe === 'mittel' || stufe === 'stark'), true);
  for (const key of ['berlin', 'hamburg', 'paris', 'lyon', 'warschau', 'danzig']) {
    assert.ok(gemischt.cities[key], key);
  }
});
