import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestGame, runTicks} from './testFixture';
import {applyCommand} from './state';
import {areAllied, atWar, getRelation} from './diplomacy';
import {
  ALLIANCE_BETRAYAL_WAR_TICKS,
  ALLIANCE_BREAK_PREP_TICKS,
  MAX_REPARATIONS_PCT,
  MIN_TRUST_FOR_ALLIANCE,
  OFFER_EXPIRE_TICKS,
  PP_COST_BREAK_ALLIANCE,
  PP_COST_DECLARE_WAR,
  PP_COST_OFFER_ALLIANCE,
  PP_COST_OFFER_PEACE,
  REPUTATION_ON_BREAK_ALLIANCE,
  START_REPUTATION,
  START_TRUST,
  TRUCE_TICKS,
  TRUST_ON_ALLIANCE,
  TRUST_ON_BREAK_ALLIANCE,
  TRUST_ON_DECLARE_WAR,
  TRUST_ON_PEACE,
  TRUST_PENALTY_BETRAYAL_OTHERS,
} from './balance';

test('Kriegserklärung kostet politische Macht und braucht Frieden', () => {
  const state = createTestGame();
  const ppBefore = state.nations.DE.politicalPower;
  const result = applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'});
  assert.equal(result.ok, true);
  assert.equal(state.nations.DE.politicalPower, ppBefore - PP_COST_DECLARE_WAR);
  assert.equal(atWar(state, 'DE', 'FR'), true);
  assert.equal(atWar(state, 'DE', 'PL'), false);
  assert.equal(getRelation(state, 'DE', 'FR').trust, START_TRUST + TRUST_ON_DECLARE_WAR);
  assert.equal(getRelation(state, 'DE', 'FR').warStartTick, state.tick);
  assert.ok(state.events.some((event) => event.type === 'war' && event.text === 'Deutschland erklärt Frankreich den Krieg.'));

  // Zweite Kriegserklärung: abgelehnt
  const again = applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'});
  assert.equal(again.ok, false);
  assert.match(again.reason ?? '', /bereits Krieg/);

  // Gegen sich selbst: abgelehnt
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'DE'}).ok, false);
  // Unbekannte Nation: abgelehnt
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'XX'}).ok, false);

  // Zu wenig politische Macht: abgelehnt, kein Krieg
  const poor = createTestGame();
  poor.nations.DE.politicalPower = PP_COST_DECLARE_WAR - 1;
  const failed = applyCommand(poor, 'p1', {type: 'declareWar', targetNationId: 'PL'});
  assert.equal(failed.ok, false);
  assert.match(failed.reason ?? '', /politische Macht/);
  assert.equal(atWar(poor, 'DE', 'PL'), false);
  assert.equal(poor.nations.DE.politicalPower, PP_COST_DECLARE_WAR - 1);
});

test('Frieden ohne Krieg wird abgelehnt; Frieden mit Reparationen bis 75 % und Waffenruhe', () => {
  const state = createTestGame();
  // Kein Krieg -> weder Angebot noch Antwort möglich
  const noWar = applyCommand(state, 'p1', {type: 'offerPeace', targetNationId: 'FR', reparationsPct: 0});
  assert.equal(noWar.ok, false);
  assert.match(noWar.reason ?? '', /kein Krieg/);
  const noOffer = applyCommand(state, 'p1', {type: 'respondPeace', targetNationId: 'FR', accept: true});
  assert.equal(noOffer.ok, false);
  assert.match(noOffer.reason ?? '', /Kein Friedensangebot/);

  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  state.nations.FR.money = 1000;

  // Ungültige Reparationen: abgelehnt
  assert.equal(applyCommand(state, 'p2', {type: 'offerPeace', targetNationId: 'DE', reparationsPct: MAX_REPARATIONS_PCT + 1}).ok, false);
  assert.equal(applyCommand(state, 'p2', {type: 'offerPeace', targetNationId: 'DE', reparationsPct: -1}).ok, false);
  assert.equal(applyCommand(state, 'p2', {type: 'offerPeace', targetNationId: 'DE', reparationsPct: 12.5}).ok, false);

  // Politische Macht wird beim Angebot abgezogen (Frankreich hat noch Startwert)
  const ppBefore = state.nations.FR.politicalPower;
  const offer = applyCommand(state, 'p2', {type: 'offerPeace', targetNationId: 'DE', reparationsPct: MAX_REPARATIONS_PCT});
  assert.equal(offer.ok, true);
  assert.equal(state.nations.FR.politicalPower, ppBefore - PP_COST_OFFER_PEACE);
  assert.equal(state.nations.FR.money, 1000);
  assert.equal(getRelation(state, 'DE', 'FR').peaceOffers.length, 1);

  // Falscher Absender: abgelehnt
  assert.equal(applyCommand(state, 'p1', {type: 'respondPeace', targetNationId: 'PL', accept: true}).ok, false);

  // Ablehnen: Krieg bleibt, Angebot weg
  const reject = applyCommand(state, 'p1', {type: 'respondPeace', targetNationId: 'FR', accept: false});
  assert.equal(reject.ok, true);
  assert.equal(atWar(state, 'DE', 'FR'), true);
  assert.equal(getRelation(state, 'DE', 'FR').peaceOffers.length, 0);
  assert.equal(state.nations.FR.money, 1000);

  // Neues Angebot, annehmen: 75 % von 1000 = 750 fließen an Deutschland
  const deMoneyBefore = state.nations.DE.money;
  assert.equal(applyCommand(state, 'p2', {type: 'offerPeace', targetNationId: 'DE', reparationsPct: 75}).ok, true);
  const accept = applyCommand(state, 'p1', {type: 'respondPeace', targetNationId: 'FR', accept: true});
  assert.equal(accept.ok, true);
  assert.equal(state.nations.FR.money, 250);
  assert.equal(state.nations.DE.money, deMoneyBefore + 750);
  assert.equal(atWar(state, 'DE', 'FR'), false);
  assert.equal(getRelation(state, 'DE', 'FR').status, 'peace');
  assert.equal(getRelation(state, 'DE', 'FR').trust, START_TRUST + TRUST_ON_DECLARE_WAR + TRUST_ON_PEACE);
  const truceUntil = getRelation(state, 'DE', 'FR').truceUntilTick;
  assert.ok(truceUntil > state.tick);
  assert.ok(state.events.some((event) => event.type === 'peace' && event.text.includes('schließen Frieden') && event.text.includes('750')));

  // Waffenruhe: solange sie läuft, keine neue Kriegserklärung
  state.nations.DE.politicalPower = 200;
  const duringTruce = applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'});
  assert.equal(duringTruce.ok, false);
  assert.match(duringTruce.reason ?? '', /Waffenruhe/);

  runTicks(state, TRUCE_TICKS);
  assert.equal(state.tick, truceUntil);
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, false);
  runTicks(state, 1);
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
});

test('Allianz anbieten, ablehnen, annehmen und Krieg gegen Verbündete', () => {
  const state = createTestGame();
  const ppBefore = state.nations.DE.politicalPower;
  const offer = applyCommand(state, 'p1', {type: 'offerAlliance', targetNationId: 'PL'});
  assert.equal(offer.ok, true);
  assert.equal(state.nations.DE.politicalPower, ppBefore - PP_COST_OFFER_ALLIANCE);
  const relation = getRelation(state, 'DE', 'PL');
  assert.ok(relation.allianceOffer);
  assert.equal(relation.allianceOffer?.fromNationId, 'DE');
  assert.equal(relation.status, 'peace');

  // Zweites Angebot parallel: abgelehnt
  assert.equal(applyCommand(state, 'p1', {type: 'offerAlliance', targetNationId: 'PL'}).ok, false);
  // Falscher Antwortender: abgelehnt
  assert.equal(applyCommand(state, 'p2', {type: 'respondAlliance', targetNationId: 'DE', accept: true}).ok, false);

  // Ablehnen
  const reject = applyCommand(state, 'p3', {type: 'respondAlliance', targetNationId: 'DE', accept: false});
  assert.equal(reject.ok, true);
  assert.equal(relation.status, 'peace');
  assert.equal(relation.allianceOffer, null);
  assert.ok(state.events.some((event) => event.text.includes('lehnt das Bündnisangebot')));

  // Neues Angebot, annehmen
  assert.equal(applyCommand(state, 'p1', {type: 'offerAlliance', targetNationId: 'PL'}).ok, true);
  const accept = applyCommand(state, 'p3', {type: 'respondAlliance', targetNationId: 'DE', accept: true});
  assert.equal(accept.ok, true);
  assert.equal(areAllied(state, 'DE', 'PL'), true);
  assert.equal(relation.status, 'allied');
  assert.equal(relation.allianceOffer, null);
  assert.equal(relation.trust, START_TRUST + TRUST_ON_ALLIANCE);
  assert.ok(state.events.some((event) => event.type === 'alliance' && event.text.includes('schließen ein Bündnis')));

  // Verbündete: kein Krieg, kein zweites Bündnis
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'PL'}).ok, false);
  assert.equal(applyCommand(state, 'p1', {type: 'offerAlliance', targetNationId: 'PL'}).ok, false);
  // Im Krieg: kein Bündnisangebot
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(applyCommand(state, 'p1', {type: 'offerAlliance', targetNationId: 'FR'}).ok, false);
});

test('Bündnisangebot verfällt nach Ablauf der Frist', () => {
  const state = createTestGame();
  // Polen als Mensch: die KI nimmt das Angebot nicht sofort an, es laeuft ab.
  state.players.p3.kind = 'human';
  assert.equal(applyCommand(state, 'p1', {type: 'offerAlliance', targetNationId: 'PL'}).ok, true);
  runTicks(state, 5);
  const relation = getRelation(state, 'DE', 'PL');
  assert.ok(relation.allianceOffer);
  runTicks(state, OFFER_EXPIRE_TICKS);
  assert.equal(relation.allianceOffer, null);
  assert.equal(relation.status, 'peace');
  const late = applyCommand(state, 'p3', {type: 'respondAlliance', targetNationId: 'DE', accept: true});
  assert.equal(late.ok, false);
});

test('Bündnisbruch: kostet Macht, senkt Vertrauen, wirkt erst nach 60 Ticks Vorbereitung', () => {
  const state = createTestGame();
  // Bündnis mit Polen, Krieg mit Frankreich (damit DE nicht zu viel Macht braucht)
  assert.equal(applyCommand(state, 'p1', {type: 'offerAlliance', targetNationId: 'PL'}).ok, true);
  assert.equal(applyCommand(state, 'p3', {type: 'respondAlliance', targetNationId: 'DE', accept: true}).ok, true);
  const trustDePlBefore = getRelation(state, 'DE', 'PL').trust;
  const trustDeFrBefore = getRelation(state, 'DE', 'FR').trust;
  state.nations.DE.politicalPower = 200;

  // Bündnis mit einer Nicht-Verbündeten brechen: abgelehnt
  assert.equal(applyCommand(state, 'p1', {type: 'breakAlliance', targetNationId: 'FR'}).ok, false);

  const ppBefore = state.nations.DE.politicalPower;
  const repBefore = state.nations.DE.reputation;
  assert.equal(PP_COST_BREAK_ALLIANCE, 50);
  const start = applyCommand(state, 'p1', {type: 'breakAlliance', targetNationId: 'PL'});
  assert.equal(start.ok, true);
  assert.equal(state.nations.DE.politicalPower, ppBefore - PP_COST_BREAK_ALLIANCE);
  assert.equal(state.nations.DE.reputation, repBefore + REPUTATION_ON_BREAK_ALLIANCE);
  const relation = getRelation(state, 'DE', 'PL');
  assert.equal(relation.status, 'allied'); // Bündnis gilt noch während der Vorbereitung
  assert.ok(relation.betrayal);
  assert.equal(relation.betrayal?.byNationId, 'DE');
  assert.equal(relation.betrayal?.endsTick, state.tick + ALLIANCE_BREAK_PREP_TICKS);
  assert.equal(relation.trust, trustDePlBefore + TRUST_ON_BREAK_ALLIANCE);
  // Strafe: andere Nationen verlieren Vertrauen zum Bündnisbrecher
  assert.equal(getRelation(state, 'DE', 'FR').trust, trustDeFrBefore + TRUST_PENALTY_BETRAYAL_OTHERS);
  assert.ok(state.events.some((event) => event.type === 'betrayal' && event.text.includes('bereitet den Bruch')));

  // Zweiter Bündnisbruch während der Vorbereitung: abgelehnt
  assert.equal(applyCommand(state, 'p1', {type: 'breakAlliance', targetNationId: 'PL'}).ok, false);
  // Solange das Bündnis läuft: kein Krieg
  state.nations.DE.politicalPower = 200;
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'PL'}).ok, false);

  runTicks(state, ALLIANCE_BREAK_PREP_TICKS - 1);
  assert.equal(getRelation(state, 'DE', 'PL').status, 'allied');
  assert.equal(getRelation(state, 'DE', 'PL').betrayal !== null, true);

  runTicks(state, 1);
  const after = getRelation(state, 'DE', 'PL');
  // Der Verratene fuehrt 30 Tage Krieg ohne Friedensangebot.
  assert.equal(after.status, 'war');
  assert.equal(after.betrayal, null);
  assert.equal(areAllied(state, 'DE', 'PL'), false);
  assert.equal(after.noPeaceUntilTick, state.tick + ALLIANCE_BETRAYAL_WAR_TICKS);
  assert.ok(state.events.some((event) => event.type === 'betrayal' && event.text === 'Deutschland bricht das Bündnis mit Polen.'));

  // Während der 30 Tage ist kein Friedensangebot moeglich (auch nicht vom Verraeter).
  state.nations.DE.politicalPower = 200;
  const blocked = applyCommand(state, 'p1', {type: 'offerPeace', targetNationId: 'PL', reparationsPct: 0});
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason ?? '', /Friedensangebot/);
  const blockedPl = applyCommand(state, 'p3', {type: 'offerPeace', targetNationId: 'DE', reparationsPct: 0});
  assert.equal(blockedPl.ok, false);

  runTicks(state, ALLIANCE_BETRAYAL_WAR_TICKS - 1);
  assert.equal(applyCommand(state, 'p1', {type: 'offerPeace', targetNationId: 'PL', reparationsPct: 0}).ok, false);
  runTicks(state, 1);
  assert.equal(applyCommand(state, 'p1', {type: 'offerPeace', targetNationId: 'PL', reparationsPct: 0}).ok, true);
});

test('Bündnis nur bei genügend Vertrauen', () => {
  const state = createTestGame();
  const relation = getRelation(state, 'DE', 'FR');
  relation.trust = MIN_TRUST_FOR_ALLIANCE - 1;
  const offer = applyCommand(state, 'p1', {type: 'offerAlliance', targetNationId: 'FR'});
  assert.equal(offer.ok, false);
  assert.match(offer.reason ?? '', /Vertrauen/);
  assert.equal(relation.allianceOffer, null);
  assert.equal(state.nations.DE.politicalPower, 100); // keine Macht abgezogen
});
