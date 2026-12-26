// Europa-Krone v7.8: Tests fuer KI-Angebote, Buendnis-Hilfe, Frieden, Handelsabkommen,
// Ereignis-Farben und alte Spielstaende.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createTestGame, runTicks} from './testFixture';
import {createGame, applyCommand, deserializeGame, serializeGame, stepTick} from './state';
import {
  aktiveHandelsabkommen,
  getRelation,
  offerTrade,
  respondTrade,
  stepDiplomacy,
} from './diplomacy';
import {
  AI_PEACE_OFFER_INTERVAL_TICKS,
  KI_ANGEBOT_FRIST_TICKS,
  KI_ANGEBOT_PAUSE_TICKS,
  MIN_TRUST_FOR_TRADE,
  PP_COST_OFFER_ALLIANCE,
  TRADE_DURATION_TICKS,
  TRADE_GOLD_PER_DAY,
  TRADE_SIGNING_GOLD,
  TRUCE_TICKS,
} from './balance';
import {nationIncome} from './economy';
import {diplomatieFuerLand, handelMoeglichkeit} from '../actions/diplomatie';
import {ereignisStimmung, erstelleVerlauf, meldungsStufe} from '../game/meldungen';
import {pushEvent} from './types';
import type {GameState} from './types';

function ki(state: GameState, nationId: string, staerke: 'schwach' | 'mittel' | 'stark' = 'mittel'): void {
  state.ki = {profile: {...(state.ki?.profile ?? {}), [nationId]: {staerke, persoenlichkeit: 'gierig'}}};
}

test('v7.8: KI-Angebote an den Spieler haben eine Frist von 3 Tagen und kommen nicht jeden Tag', () => {
  assert.equal(KI_ANGEBOT_FRIST_TICKS, 3);
  assert.equal(TRADE_DURATION_TICKS, 5);
  assert.equal(TRUCE_TICKS, 5);
  const state = createTestGame();
  ki(state, 'FR');
  ki(state, 'PL');
  state.nations.FR.politicalPower = 100;
  state.nations.PL.politicalPower = 100;
  state.tick = 10;
  assert.equal(applyCommand(state, 'p2', {type: 'offerAlliance', targetNationId: 'DE'}).ok, true);
  const relFr = getRelation(state, 'DE', 'FR');
  assert.ok(relFr.allianceOffer);
  assert.equal(relFr.allianceOffer?.expiresTick, 10 + KI_ANGEBOT_FRIST_TICKS);
  // Zweite KI darf am naechsten Tag kein neues Angebot schicken.
  state.tick = 11;
  assert.equal(applyCommand(state, 'p3', {type: 'offerAlliance', targetNationId: 'DE'}).ok, false);
  state.tick = 10 + KI_ANGEBOT_PAUSE_TICKS;
  assert.equal(applyCommand(state, 'p3', {type: 'offerAlliance', targetNationId: 'DE'}).ok, true);
  // Das erste Angebot ist inzwischen abgelaufen und wird beim Diplomatie-Schritt entfernt.
  state.tick = 10 + KI_ANGEBOT_FRIST_TICKS + 1;
  stepDiplomacy(state);
  assert.equal(relFr.allianceOffer, null);
});

test('v7.8: Handelsangebot annehmen bringt 5 Tage lang +10 Gold pro Tag und laeuft dann aus', () => {
  const state = createTestGame();
  state.tick = 5;
  state.nations.DE.politicalPower = 100;
  state.nations.FR.politicalPower = 100;
  // Spieler bietet an, KI nimmt im eigenen Zug an (KI mag den Spieler: Standardvertrauen 50).
  assert.equal(applyCommand(state, 'p1', {type: 'offerTrade', targetNationId: 'FR'}).ok, true);
  const rel = getRelation(state, 'DE', 'FR');
  assert.ok(rel.tradeOffer);
  assert.equal(rel.tradeOffer?.goldPerDay, TRADE_GOLD_PER_DAY);
  // v9.0: Der Abschluss zahlt sofort Gold an beide Seiten aus (sichtbarer Effekt).
  const deVorher = state.nations.DE.money;
  const frVorher = state.nations.FR.money;
  assert.equal(respondTrade(state, 'FR', 'DE', true).ok, true);
  assert.equal(state.nations.DE.money, deVorher + TRADE_SIGNING_GOLD);
  assert.equal(state.nations.FR.money, frVorher + TRADE_SIGNING_GOLD);
  assert.equal(TRADE_SIGNING_GOLD, 20);
  assert.ok(rel.tradeDeal);
  assert.equal(rel.tradeDeal?.endsTick, 5 + TRADE_DURATION_TICKS);
  assert.ok(state.events.some((event) => event.text.includes('Gold sofort')));
  const ohne = createTestGame();
  const basis = nationIncome(ohne, 'DE');
  assert.equal(nationIncome(state, 'DE'), basis + TRADE_GOLD_PER_DAY);
  assert.equal(aktiveHandelsabkommen(state, 'DE').length, 1);
  assert.equal(aktiveHandelsabkommen(state, 'DE')[0].goldPerDay, TRADE_GOLD_PER_DAY);

  // Fuenf Tage lang fliesst das Gold; danach ist das Abkommen weg.
  state.nations.DE.money = 0;
  for (let tag = 0; tag < TRADE_DURATION_TICKS; tag++) {
    const vorher = state.nations.DE.money;
    stepTick(state);
    // Andere Einnahmen sind positiv; das Handelsgold kommt zusaetzlich an.
    assert.ok(state.nations.DE.money > vorher);
  }
  assert.equal(getRelation(state, 'DE', 'FR').tradeDeal, null);
  assert.ok(state.events.some((event) => event.text.includes('Handelsabkommen') && event.text.includes('ausgelaufen')));
  assert.equal(aktiveHandelsabkommen(state, 'DE').length, 0);
});

test('v7.8: KI bietet Handel nur an, wenn sie den Spieler mag; Ablehnung setzt Abklingzeit', () => {
  const state = createTestGame();
  state.tick = 10;
  const rel = getRelation(state, 'DE', 'FR');
  rel.trust = MIN_TRUST_FOR_TRADE - 1;
  assert.equal(offerTrade(state, 'FR', 'DE').ok, false);
  assert.equal(rel.tradeOffer, null);
  rel.trust = MIN_TRUST_FOR_TRADE;
  assert.equal(offerTrade(state, 'FR', 'DE').ok, true);
  assert.ok(rel.tradeOffer);
  assert.equal(respondTrade(state, 'DE', 'FR', false).ok, true);
  assert.equal(rel.tradeOffer, null);
  assert.ok(rel.tradeCooldownUntilTick > state.tick);
  assert.equal(offerTrade(state, 'FR', 'DE').ok, false);
  // KI nimmt ein Angebot des Spielers an, wenn Vertrauen und Frieden stimmen.
  const angenommen = createTestGame();
  angenommen.tick = 3;
  angenommen.nations.DE.politicalPower = 100;
  assert.equal(applyCommand(angenommen, 'p1', {type: 'offerTrade', targetNationId: 'FR'}).ok, true);
  stepTick(angenommen);
  // KI antwortet im selben Tick; hier direkt pruefen, dass das Angebot verarbeitet wird.
  const relA = getRelation(angenommen, 'DE', 'FR');
  assert.equal(relA.tradeOffer === null || relA.tradeDeal !== null, true);
});

test('v7.8: Handelsknopf ist im Frieden moeglich und im Krieg gesperrt', () => {
  const state = createTestGame();
  const rel = getRelation(state, 'DE', 'FR');
  rel.status = 'war';
  assert.equal(handelMoeglichkeit(state, 'DE', 'FR').enabled, false);
  rel.status = 'peace';
  rel.trust = 50;
  assert.equal(handelMoeglichkeit(state, 'DE', 'FR').enabled, true);
  assert.equal(diplomatieFuerLand(state, 'DE', 'FR').handel.goldProTag, TRADE_GOLD_PER_DAY);
});

test('v7.8: Buendnis-Verbuendeter greift im Krieg den Feind des Spielers an und meldet es sichtbar', () => {
  const state = createTestGame();
  ki(state, 'PL', 'stark');
  state.tick = 10;
  state.nations.DE.politicalPower = 100;
  state.nations.PL.politicalPower = 100;
  state.cities.warschau.neighbors.push('paris');
  state.cities.paris.neighbors.push('warschau');
  state.cities.warschau.units = {infantry: 40};
  state.cities.danzig.units = {};
  state.cities.berlin.units = {infantry: 2};
  state.cities.hamburg.units = {};
  state.cities.paris.units = {infantry: 30};
  state.cities.lyon.units = {};
  const rel = getRelation(state, 'DE', 'FR');
  rel.status = 'war';
  rel.warStartTick = 9;
  const allianz = getRelation(state, 'DE', 'PL');
  allianz.status = 'allied';
  allianz.sinceTick = 5;
  state.events = [];
  let meldung = false;
  for (let i = 0; i < 10 && !meldung; i++) {
    const vorher = state.events.length;
    stepTick(state);
    meldung = state.events
      .slice(vorher)
      .some((event) => event.text === 'Polen greift Frankreich an.' && event.fuerNationId === 'DE');
  }
  assert.equal(meldung, true, 'sichtbare Meldung "Polen greift Frankreich an."');
  assert.equal(getRelation(state, 'PL', 'FR').status, 'war');
  const verlauf = erstelleVerlauf(state.events, 'DE');
  assert.ok(verlauf.some((eintrag) => eintrag.text === 'Polen greift Frankreich an.'));
  assert.equal(verlauf.find((eintrag) => eintrag.text === 'Polen greift Frankreich an.')?.stimmung, 'gut');
});

test('v7.8: Frieden bringt 5 Tage Waffenruhe; Diplomatie-Anzeige zeigt sie', () => {
  const state = createTestGame();
  state.tick = 4;
  state.nations.DE.politicalPower = 100;
  state.nations.FR.politicalPower = 100;
  const rel = getRelation(state, 'DE', 'FR');
  rel.status = 'war';
  rel.warStartTick = 2;
  assert.equal(applyCommand(state, 'p1', {type: 'offerPeace', targetNationId: 'FR', reparationsPct: 0}).ok, true);
  assert.equal(applyCommand(state, 'p2', {type: 'respondPeace', targetNationId: 'DE', accept: true}).ok, true);
  assert.equal(rel.status, 'peace');
  assert.equal(rel.truceUntilTick, 4 + 5);
  assert.ok(nationIncome(state, 'DE') > 0);
  const info = diplomatieFuerLand(state, 'DE', 'FR');
  assert.equal(info.waffenruheBisTick, 9);
  assert.equal(info.status, 'peace');
  // Waffenruhe sperrt neue Kriegserklaerung, danach ist sie wieder frei.
  state.nations.DE.politicalPower = 100;
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, false);
  runTicks(state, 6);
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
});

test('v7.8: Meldungen zu Angeboten, Annahme, Ablehnung und Kuendigung sind gruen oder rot', () => {
  const offer = pushEvent(
    createTestGame(),
    'alliance',
    'Polen bietet Deutschland ein Bündnis an.',
    {actorId: 'PL', targetId: 'DE'},
  );
  assert.equal(ereignisStimmung(offer, 'DE'), 'gut');
  const accept = pushEvent(
    createTestGame(),
    'alliance',
    'Deutschland und Polen schließen ein Bündnis.',
    {actorId: 'DE', targetId: 'PL'},
  );
  assert.equal(ereignisStimmung(accept, 'DE'), 'gut');
  const reject = pushEvent(
    createTestGame(),
    'alliance',
    'Deutschland lehnt das Bündnisangebot von Polen ab.',
    {actorId: 'DE', targetId: 'PL'},
  );
  assert.equal(ereignisStimmung(reject, 'DE'), 'schlecht');
  const cancel = pushEvent(
    createTestGame(),
    'betrayal',
    'Deutschland bereitet den Bruch des Bündnisses mit Polen vor (60 Ticks).',
    {actorId: 'DE', targetId: 'PL'},
  );
  assert.equal(ereignisStimmung(cancel, 'DE'), 'schlecht');
  const trade = pushEvent(
    createTestGame(),
    'economy',
    'Deutschland und Polen schließen ein Handelsabkommen: +10 Gold pro Tag für 5 Tage.',
    {actorId: 'DE', targetId: 'PL'},
  );
  assert.equal(ereignisStimmung(trade, 'DE'), 'gut');
  assert.equal(meldungsStufe(trade, 'DE'), 'wichtig');
  const tradeOffer = pushEvent(
    createTestGame(),
    'economy',
    'Polen bietet Deutschland ein Handelsabkommen an: +10 Gold pro Tag für 5 Tage.',
    {actorId: 'PL', targetId: 'DE'},
  );
  assert.equal(meldungsStufe(tradeOffer, 'DE'), 'wichtig');
  assert.equal(ereignisStimmung(tradeOffer, 'DE'), 'gut');
  // Alte Friedensangebote bleiben fuer die Anzeige wichtig und gruen.
  const peaceOffer = pushEvent(createTestGame(), 'peace', 'Polen bietet Deutschland Frieden an.', {actorId: 'PL', targetId: 'DE'});
  assert.equal(ereignisStimmung(peaceOffer, 'DE'), 'gut');
});

test('v7.8: Alte Spielstaende ohne Handelsfelder laden mit Standardwerten und laufen weiter', () => {
  const state = createTestGame();
  state.nations.DE.politicalPower = 200;
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  const raw = JSON.parse(serializeGame(state)) as Record<string, unknown>;
  const relations = raw.relations as Record<string, Record<string, unknown>>;
  for (const relation of Object.values(relations)) {
    delete relation.tradeOffer;
    delete relation.tradeDeal;
    delete relation.tradeCooldownUntilTick;
  }
  delete raw.kiAngebotLetzterTick;
  const geladen = deserializeGame(JSON.stringify(raw));
  const rel = getRelation(geladen, 'DE', 'FR');
  assert.equal(rel.tradeOffer, null);
  assert.equal(rel.tradeDeal, null);
  assert.equal(rel.tradeCooldownUntilTick, 0);
  assert.equal(rel.status, 'war');
  runTicks(geladen, 2);
  assert.equal(geladen.tick, state.tick + 2);
  assert.doesNotThrow(() => deserializeGame(serializeGame(geladen)));
});

test('v7.8: KI bietet dem Spieler von sich aus ein Handelsabkommen an', () => {
  const state = createTestGame();
  ki(state, 'PL', 'mittel');
  state.tick = 20;
  state.nations.PL.politicalPower = 100;
  state.nations.DE.reputation = 50;
  let angebot = false;
  for (let i = 0; i < 10 && !angebot; i++) {
    stepTick(state);
    const rel = getRelation(state, 'DE', 'PL');
    angebot = Boolean(rel.tradeOffer && rel.tradeOffer.fromNationId === 'PL' && rel.tradeOffer.toNationId === 'DE');
  }
  assert.equal(angebot, true, 'KI bietet Handelsabkommen an, wenn sie den Spieler mag');
  const rel = getRelation(state, 'DE', 'PL');
  assert.ok(rel.tradeOffer);
  assert.equal(rel.tradeOffer!.goldPerDay, TRADE_GOLD_PER_DAY);
  assert.ok(rel.tradeOffer!.expiresTick - rel.tradeOffer!.createdTick >= 0);
});

test('v7.8: KI-Frieden kommt weiterhin, ohne dass eine neue Handelsaktion alte Ablaeufe stoert', () => {
  const state = createTestGame();
  ki(state, 'FR', 'mittel');
  state.tick = 20;
  state.nations.FR.politicalPower = 100;
  state.cities.berlin.units = {infantry: 30};
  state.cities.hamburg.units = {};
  state.cities.paris.units = {infantry: 5};
  state.cities.lyon.units = {};
  const rel = getRelation(state, 'DE', 'FR');
  rel.status = 'war';
  rel.warStartTick = 19;
  let angebot = false;
  for (let i = 0; i < AI_PEACE_OFFER_INTERVAL_TICKS && !angebot; i++) {
    stepTick(state);
    angebot = rel.peaceOffers.some((offer) => offer.fromNationId === 'FR' && offer.toNationId === 'DE');
  }
  assert.equal(angebot, true);
});
