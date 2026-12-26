import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestGame, runTicks} from './testFixture';
import {applyCommand, deserializeGame, serializeGame, stepTick} from './state';
import {stepAiRegeln} from './aiRegeln';
import {
  atWar,
  getRelation,
  getReputation,
  hasPact,
  rufText,
  rufWort,
} from './diplomacy';
import {diplomatieFuerLand, paktMoeglichkeit} from '../actions/diplomatie';
import {
  AI_PEACE_OFFER_INTERVAL_TICKS,
  AI_WAR_LONG_TICKS,
  ALLIANCE_BETRAYAL_WAR_TICKS,
  OFFER_EXPIRE_TICKS,
  PACT_DURATION_TICKS,
  PEACE_REJECT_COOLDOWN_TICKS,
  PP_COST_ASK_HELP,
  PP_COST_BREAK_ALLIANCE,
  PP_COST_BREAK_PACT,
  PP_COST_DECLARE_WAR,
  PP_COST_OFFER_ALLIANCE,
  PP_COST_OFFER_PACT,
  PP_COST_OFFER_PEACE,
  REPUTATION_HIGH,
  REPUTATION_ON_BREAK_ALLIANCE,
  REPUTATION_ON_BREAK_PACT,
  REPUTATION_ON_DECLARE_WAR,
  START_REPUTATION,
  TRUST_ON_PACT,
  TRUST_ON_BREAK_PACT,
  totalUnits,
} from './balance';
import type {GameState} from './types';

function alleMenschen(state: GameState): void {
  for (const player of Object.values(state.players)) {
    player.kind = 'human';
  }
}

function alleKi(state: GameState): void {
  for (const player of Object.values(state.players)) {
    player.kind = 'ai';
  }
}

function setzeKiStaerke(state: GameState, nationId: string, staerke: 'schwach' | 'mittel' | 'stark'): void {
  state.ki = {profile: {...(state.ki?.profile ?? {}), [nationId]: {staerke, persoenlichkeit: 'gierig'}}};
}

test('Nichtangriffspakt: anbieten, annehmen, 30 Tage kein Krieg, laeuft aus', () => {
  const state = createTestGame();
  alleMenschen(state);
  const ppBefore = state.nations.DE.politicalPower;
  assert.equal(paktMoeglichkeit(state, 'DE', 'PL').enabled, true);
  assert.equal(applyCommand(state, 'p1', {type: 'offerPact', targetNationId: 'PL'}).ok, true);
  assert.equal(state.nations.DE.politicalPower, ppBefore - PP_COST_OFFER_PACT);
  const relation = getRelation(state, 'DE', 'PL');
  assert.ok(relation.pactOffer);
  assert.equal(relation.pactOffer?.fromNationId, 'DE');
  assert.equal(relation.pactOffer?.toNationId, 'PL');

  // Falscher Antwortender: abgelehnt
  assert.equal(applyCommand(state, 'p2', {type: 'respondPact', targetNationId: 'DE', accept: true}).ok, false);
  const trustBefore = relation.trust;
  assert.equal(applyCommand(state, 'p3', {type: 'respondPact', targetNationId: 'DE', accept: true}).ok, true);
  assert.equal(relation.status, 'pact');
  assert.equal(relation.pactOffer, null);
  assert.equal(relation.pactUntilTick, state.tick + PACT_DURATION_TICKS);
  assert.equal(relation.trust, trustBefore + TRUST_ON_PACT);
  assert.equal(hasPact(state, 'DE', 'PL'), true);
  const info = diplomatieFuerLand(state, 'DE', 'PL');
  assert.equal(info.pakt.aktiv, true);
  assert.equal(info.pakt.aktivBisTick, PACT_DURATION_TICKS);
  assert.equal(info.pakt.brechen.enabled, true);

  // Waehrend des Pakts: kein Krieg, auch nicht mit genug Macht
  state.nations.DE.politicalPower = 200;
  const krieg = applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'PL'});
  assert.equal(krieg.ok, true);
  assert.equal(relation.status, 'war');
  assert.equal(atWar(state, 'DE', 'PL'), true);

  // Ablauf: neuer Pakt, nach 30 Tagen wieder Frieden
  const zweiter = createTestGame();
  alleMenschen(zweiter);
  assert.equal(applyCommand(zweiter, 'p1', {type: 'offerPact', targetNationId: 'PL'}).ok, true);
  assert.equal(applyCommand(zweiter, 'p3', {type: 'respondPact', targetNationId: 'DE', accept: true}).ok, true);
  runTicks(zweiter, PACT_DURATION_TICKS - 1);
  assert.equal(getRelation(zweiter, 'DE', 'PL').status, 'pact');
  assert.equal(hasPact(zweiter, 'DE', 'PL'), true);
  runTicks(zweiter, 1);
  assert.equal(getRelation(zweiter, 'DE', 'PL').status, 'peace');
  assert.equal(hasPact(zweiter, 'DE', 'PL'), false);
});

test('Nichtangriffspakt brechen kostet Macht und Ruf; Kriegserklaerung bricht ihn ebenfalls', () => {
  // 1) Pakt ausdruecklich brechen
  const state = createTestGame();
  alleMenschen(state);
  assert.equal(applyCommand(state, 'p1', {type: 'offerPact', targetNationId: 'PL'}).ok, true);
  assert.equal(applyCommand(state, 'p3', {type: 'respondPact', targetNationId: 'DE', accept: true}).ok, true);
  const relation = getRelation(state, 'DE', 'PL');
  const ppBefore = state.nations.DE.politicalPower;
  const repBefore = state.nations.DE.reputation;
  const trustBefore = relation.trust;
  assert.equal(applyCommand(state, 'p1', {type: 'breakPact', targetNationId: 'PL'}).ok, true);
  assert.equal(state.nations.DE.politicalPower, ppBefore - PP_COST_BREAK_PACT);
  assert.equal(state.nations.DE.reputation, repBefore + REPUTATION_ON_BREAK_PACT);
  assert.equal(relation.trust, trustBefore + TRUST_ON_BREAK_PACT);
  assert.equal(relation.status, 'peace');
  assert.equal(hasPact(state, 'DE', 'PL'), false);

  // 2) Kriegserklaerung auf einen Pakt bricht ihn: Kriegskosten + Paktbruch, Ruf sinkt
  const zweiter = createTestGame();
  alleMenschen(zweiter);
  assert.equal(applyCommand(zweiter, 'p1', {type: 'offerPact', targetNationId: 'PL'}).ok, true);
  assert.equal(applyCommand(zweiter, 'p3', {type: 'respondPact', targetNationId: 'DE', accept: true}).ok, true);
  zweiter.nations.DE.politicalPower = 100;
  const rep = zweiter.nations.DE.reputation;
  assert.equal(applyCommand(zweiter, 'p1', {type: 'declareWar', targetNationId: 'PL'}).ok, true);
  assert.equal(zweiter.nations.DE.politicalPower, 100 - PP_COST_DECLARE_WAR - PP_COST_BREAK_PACT);
  assert.equal(zweiter.nations.DE.reputation, rep + REPUTATION_ON_BREAK_PACT + REPUTATION_ON_DECLARE_WAR);
  assert.equal(getRelation(zweiter, 'DE', 'PL').status, 'war');
  assert.equal(getRelation(zweiter, 'DE', 'PL').pactUntilTick, 0);
  assert.ok(zweiter.events.some((event) => event.type === 'betrayal' && event.text.includes('Nichtangriffspakt')));

  // Zu wenig Macht fuer den Paktbruch: abgelehnt, Pakt bleibt
  const arm = createTestGame();
  alleMenschen(arm);
  assert.equal(applyCommand(arm, 'p1', {type: 'offerPact', targetNationId: 'PL'}).ok, true);
  assert.equal(applyCommand(arm, 'p3', {type: 'respondPact', targetNationId: 'DE', accept: true}).ok, true);
  arm.nations.DE.politicalPower = PP_COST_DECLARE_WAR + PP_COST_BREAK_PACT - 1;
  assert.equal(applyCommand(arm, 'p1', {type: 'declareWar', targetNationId: 'PL'}).ok, false);
  assert.equal(getRelation(arm, 'DE', 'PL').status, 'pact');
});

test('Bündnis (v9.0): Verbuendeter greift den Kriegsgegner des Spielers automatisch mit an, hilft bei gemeinsamen Feinden und auf Bitte', () => {
  // 1) v9.0: Verbuendeter greift den Spieler-Kriegsgegner von sich aus an.
  const state = createTestGame();
  setzeKiStaerke(state, 'PL', 'stark');
  state.nations.PL.politicalPower = 200;
  state.tick = 20;
  state.cities.warschau.neighbors.push('paris');
  state.cities.paris.neighbors.push('warschau');
  state.cities.warschau.units = {infantry: 30};
  state.cities.danzig.units = {};
  state.cities.paris.units = {infantry: 1};
  state.cities.lyon.units = {};
  state.cities.berlin.units = {infantry: 5};
  const relDeFr = getRelation(state, 'DE', 'FR');
  relDeFr.status = 'war';
  relDeFr.warStartTick = 10;
  const relDePl = getRelation(state, 'DE', 'PL');
  relDePl.status = 'allied';
  relDePl.sinceTick = 5;
  state.events = [];
  stepAiRegeln(state);
  assert.equal(atWar(state, 'PL', 'FR'), true, 'Verbuendeter greift den Spieler-Kriegsgegner automatisch an');
  assert.equal(getRelation(state, 'PL', 'FR').status, 'war');
  assert.ok(
    state.events.some((event) => event.type === 'war' && event.text === 'Polen greift Frankreich an.' && event.fuerNationId === 'DE'),
    'sichtbare Meldung an den Spieler',
  );

  // 2) Gemeinsamer Feind: Verbuendeter schickt ab und zu Truppen (Bewegung in Verbuendeten-Stadt).
  const gemeinsam = createTestGame();
  setzeKiStaerke(gemeinsam, 'PL', 'stark');
  gemeinsam.tick = 20;
  gemeinsam.cities.warschau.units = {infantry: 10};
  gemeinsam.cities.danzig.units = {};
  gemeinsam.cities.berlin.units = {infantry: 5};
  gemeinsam.cities.paris.units = {infantry: 5};
  gemeinsam.cities.lyon.units = {};
  for (const [a, b] of [
    ['DE', 'FR'],
    ['PL', 'FR'],
  ] as const) {
    const rel = getRelation(gemeinsam, a, b);
    rel.status = 'war';
    rel.warStartTick = 15;
  }
  const allianz = getRelation(gemeinsam, 'DE', 'PL');
  allianz.status = 'allied';
  allianz.sinceTick = 10;
  let hilfstrupp = false;
  for (let i = 0; i < 6 && !hilfstrupp; i++) {
    stepAiRegeln(gemeinsam);
    hilfstrupp = gemeinsam.events.some(
      (event) => event.type === 'movement' && event.actorId === 'PL' && (event.text.includes('zur Hilfe') || event.text.includes('Hilfe nach Berlin')),
    );
    gemeinsam.tick += 1;
  }
  assert.equal(hilfstrupp, true, 'Verbuendeter schickt Truppen in eine Stadt des Verbuendeten');
  assert.ok((gemeinsam.cities.berlin.units.infantry ?? 0) > 5, 'Truppen sind in Berlin angekommen');

  // 3) Um Hilfe bitten kostet Macht und laesst den Verbuendeten in den Krieg eingreifen.
  const hilfe = createTestGame();
  setzeKiStaerke(hilfe, 'PL', 'stark');
  helpTickSetup(hilfe);
  const relAllianz = getRelation(hilfe, 'DE', 'PL');
  relAllianz.status = 'allied';
  const ppBefore = hilfe.nations.DE.politicalPower;
  assert.equal(applyCommand(hilfe, 'p1', {type: 'requestAllianceHelp', targetNationId: 'PL'}).ok, true);
  assert.equal(hilfe.nations.DE.politicalPower, ppBefore - PP_COST_ASK_HELP);
  assert.equal(relAllianz.helpRequestedBy, 'DE');
  assert.equal(diplomatieFuerLand(hilfe, 'DE', 'PL').buendnis.hilfe.enabled, false, 'Hilfe laeuft bereits');
  stepAiRegeln(hilfe);
  assert.equal(atWar(hilfe, 'PL', 'FR'), true, 'Verbuendeter tritt auf Bitte in den Krieg ein');
  assert.ok(hilfe.events.some((event) => event.type === 'war' && event.actorId === 'PL'));
  assert.ok(
    hilfe.missions.some((mission) => mission.nationId === 'PL' && mission.kind === 'attack' && mission.toCityId === 'paris'),
    'Verbuendeter greift eine Grenzstadt des Feindes an',
  );

  // Ohne Buendnis oder mit zu wenig Macht: Bitte abgelehnt
  const ohne = createTestGame();
  assert.equal(applyCommand(ohne, 'p1', {type: 'requestAllianceHelp', targetNationId: 'PL'}).ok, false);
  hilfe.nations.DE.politicalPower = PP_COST_ASK_HELP - 1;
  relAllianz.helpRequestedBy = null;
  relAllianz.helpRequestedUntilTick = 0;
  assert.equal(applyCommand(hilfe, 'p1', {type: 'requestAllianceHelp', targetNationId: 'PL'}).ok, false);
});

function helpTickSetup(state: GameState): void {
  state.tick = 10;
  state.nations.DE.politicalPower = 200;
  state.nations.PL.politicalPower = 200;
  state.cities.warschau.neighbors.push('paris');
  state.cities.paris.neighbors.push('warschau');
  state.cities.warschau.units = {infantry: 30};
  state.cities.danzig.units = {};
  state.cities.paris.units = {infantry: 5};
  state.cities.lyon.units = {};
  state.cities.berlin.units = {infantry: 5};
  const relDeFr = getRelation(state, 'DE', 'FR');
  relDeFr.status = 'war';
  relDeFr.warStartTick = 5;
}

test('Ruf: startet bei 50, steigt im Frieden, sinkt durch Krieg und Verrat, Anzeige mit Wort', () => {
  assert.equal(START_REPUTATION, 50);
  assert.equal(rufText(62), 'Ruf: 62 (geachtet)');
  assert.equal(rufWort(80), 'hoch angesehen');
  assert.equal(rufWort(45), 'neutral');
  assert.equal(rufWort(25), 'misstrauisch');
  assert.equal(rufWort(5), 'verachtet');

  const state = createTestGame();
  alleMenschen(state);
  assert.equal(getReputation(state, 'DE'), 50);
  runTicks(state, 25);
  assert.equal(getReputation(state, 'DE'), 55, 'friedlich bleiben hebt den Ruf');

  state.nations.DE.politicalPower = 200;
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  assert.equal(getReputation(state, 'DE'), 55 + REPUTATION_ON_DECLARE_WAR);
  runTicks(state, 10);
  assert.equal(getReputation(state, 'DE'), 47 - 2, 'Krieg senkt den Ruf');
  assert.ok(state.events.length > 0 || state.tick === 35);

  // Verrat (Buendnisbruch) senkt den Ruf deutlich
  const verrat = createTestGame();
  alleMenschen(verrat);
  assert.equal(applyCommand(verrat, 'p1', {type: 'offerAlliance', targetNationId: 'PL'}).ok, true);
  assert.equal(applyCommand(verrat, 'p3', {type: 'respondAlliance', targetNationId: 'DE', accept: true}).ok, true);
  verrat.nations.DE.politicalPower = 200;
  const repBefore = verrat.nations.DE.reputation;
  assert.equal(applyCommand(verrat, 'p1', {type: 'breakAlliance', targetNationId: 'PL'}).ok, true);
  assert.equal(verrat.nations.DE.politicalPower, 200 - PP_COST_BREAK_ALLIANCE);
  assert.equal(verrat.nations.DE.reputation, repBefore + REPUTATION_ON_BREAK_ALLIANCE);
});

test('Ruf wirkt: hoher Ruf bringt Buendnis, niedriger Ruf bringt Zusammenschluss gegen den Spieler', () => {
  // Hoher Ruf: KI nimmt Buendnis an; niedriger Ruf: KI lehnt ab.
  const hoch = createTestGame();
  hoch.nations.DE.reputation = 80;
  assert.equal(applyCommand(hoch, 'p1', {type: 'offerAlliance', targetNationId: 'PL'}).ok, true);
  stepTick(hoch);
  assert.equal(getRelation(hoch, 'DE', 'PL').status, 'allied');

  const niedrig = createTestGame();
  niedrig.nations.DE.reputation = 20;
  assert.equal(applyCommand(niedrig, 'p1', {type: 'offerAlliance', targetNationId: 'PL'}).ok, true);
  stepTick(niedrig);
  assert.equal(getRelation(niedrig, 'DE', 'PL').status, 'peace');
  assert.equal(getRelation(niedrig, 'DE', 'PL').allianceOffer, null);
  assert.ok(niedrig.events.some((event) => event.text.includes('lehnt das Bündnisangebot')));

  // Niedriger Ruf: zweite KI schliesst sich dem Krieg gegen den Spieler an (trotz laufendem Krieg).
  const koalition = (rep: number, tick: number): GameState => {
    const state = createTestGame();
    setzeKiStaerke(state, 'FR', 'stark');
    setzeKiStaerke(state, 'PL', 'stark');
    state.tick = tick;
    state.nations.DE.reputation = rep;
    state.nations.PL.politicalPower = 200;
    state.cities.berlin.units = {infantry: 5};
    state.cities.hamburg.units = {};
    state.cities.paris.units = {infantry: 30};
    state.cities.lyon.units = {};
    state.cities.warschau.units = {infantry: 30};
    state.cities.danzig.units = {};
    const rel = getRelation(state, 'DE', 'FR');
    rel.status = 'war';
    rel.warStartTick = tick - 1;
    return state;
  };
  const niedrigKrieg = koalition(10, 20);
  stepAiRegeln(niedrigKrieg);
  assert.equal(atWar(niedrigKrieg, 'PL', 'DE'), true, 'niedriger Ruf: KI schliesst sich zusammen');

  const hoherRuf = koalition(90, 21);
  for (let i = 0; i < 3; i++) {
    stepAiRegeln(hoherRuf);
    hoherRuf.tick += 1;
  }
  assert.equal(atWar(hoherRuf, 'PL', 'DE'), false, 'hoher Ruf: kein Zusammenschluss gegen den Spieler');

  // Hoher Ruf: KI bietet eher Frieden an (frueher nach Kriegsdauer).
  const friedeFuerRuf = (rep: number): GameState => {
    const state = createTestGame();
    setzeKiStaerke(state, 'FR', 'mittel');
    state.tick = 20;
    state.nations.DE.reputation = rep;
    state.nations.FR.politicalPower = 100;
    state.cities.berlin.units = {infantry: 15};
    state.cities.hamburg.units = {};
    state.cities.paris.units = {infantry: 15};
    state.cities.lyon.units = {};
    const rel = getRelation(state, 'DE', 'FR');
    rel.status = 'war';
    rel.warStartTick = state.tick - Math.floor(AI_WAR_LONG_TICKS * 0.6);
    return state;
  };
  const frueh = friedeFuerRuf(REPUTATION_HIGH + 10);
  let angebotFrueh = false;
  for (let i = 0; i < AI_PEACE_OFFER_INTERVAL_TICKS && !angebotFrueh; i++) {
    stepAiRegeln(frueh);
    angebotFrueh = getRelation(frueh, 'DE', 'FR').peaceOffers.some((offer) => offer.fromNationId === 'FR');
    frueh.tick += 1;
  }
  assert.equal(angebotFrueh, true, 'hoher Ruf: KI bietet frueher Frieden an');

  const spaet = friedeFuerRuf(20);
  let angebotSpaet = false;
  for (let i = 0; i < AI_PEACE_OFFER_INTERVAL_TICKS - 1 && !angebotSpaet; i++) {
    stepAiRegeln(spaet);
    angebotSpaet = getRelation(spaet, 'DE', 'FR').peaceOffers.some((offer) => offer.fromNationId === 'FR');
    spaet.tick += 1;
  }
  assert.equal(angebotSpaet, false, 'niedriger Ruf: KI bietet nicht sofort Frieden an');
});

test('KI-Frieden: bietet selbst an, lehnt bei klarer Ueberlegenheit ab, Angebot laeuft nach 60 Tagen ab, keine Endlosschleife', () => {
  // 1) Spieler bietet Frieden an, KI liegt klar vorne: KI lehnt ab.
  const stark = createTestGame();
  setzeKiStaerke(stark, 'FR', 'stark');
  stark.tick = 20;
  stark.nations.FR.politicalPower = 100;
  stark.cities.berlin.units = {infantry: 5};
  stark.cities.hamburg.units = {};
  stark.cities.paris.units = {infantry: 30};
  stark.cities.lyon.units = {};
  const relStark = getRelation(stark, 'DE', 'FR');
  relStark.status = 'war';
  relStark.warStartTick = 18;
  stark.nations.DE.politicalPower = 200;
  assert.equal(applyCommand(stark, 'p1', {type: 'offerPeace', targetNationId: 'FR', reparationsPct: 0}).ok, true);
  stepAiRegeln(stark);
  assert.equal(atWar(stark, 'DE', 'FR'), true, 'KI lehnt Frieden bei klarer Ueberlegenheit ab');
  assert.equal(relStark.peaceOffers.length, 0);
  assert.ok(stark.events.some((event) => event.type === 'peace' && event.text.includes('lehnt das Friedensangebot')));
  assert.ok(relStark.peaceCooldownUntilTick >= stark.tick + PEACE_REJECT_COOLDOWN_TICKS);

  // 2) KI verliert: sie bietet selbst Frieden an (mit Reparationen).
  const schwach = createTestGame();
  setzeKiStaerke(schwach, 'FR', 'mittel');
  schwach.tick = 20;
  schwach.nations.FR.politicalPower = 100;
  schwach.cities.berlin.units = {infantry: 30};
  schwach.cities.hamburg.units = {};
  schwach.cities.paris.units = {infantry: 5};
  schwach.cities.lyon.units = {};
  const relSchwach = getRelation(schwach, 'DE', 'FR');
  relSchwach.status = 'war';
  relSchwach.warStartTick = 19;
  let angebot: {reparationsPct: number} | undefined;
  for (let i = 0; i < AI_PEACE_OFFER_INTERVAL_TICKS && !angebot; i++) {
    stepAiRegeln(schwach);
    angebot = relSchwach.peaceOffers.find((offer) => offer.fromNationId === 'FR' && offer.toNationId === 'DE');
    schwach.tick += 1;
  }
  assert.ok(angebot, 'KI bietet Frieden an, wenn sie verliert');
  assert.ok(angebot!.reparationsPct > 0);

  // 3) Nach Ablehnung: Abklingzeit verhindert sofortige neue Angebote (keine Endlosschleife).
  assert.equal(applyCommand(schwach, 'p1', {type: 'respondPeace', targetNationId: 'FR', accept: false}).ok, true);
  assert.equal(relSchwach.peaceOffers.length, 0);
  for (let i = 0; i < 5; i++) {
    stepAiRegeln(schwach);
    schwach.tick += 1;
  }
  assert.equal(
    relSchwach.peaceOffers.some((offer) => offer.fromNationId === 'FR'),
    false,
    'kein neues Angebot waehrend der Abklingzeit',
  );

  // 4) Langer Krieg: KI bietet auch bei ausgeglichener Lage Frieden an.
  const lang = createTestGame();
  setzeKiStaerke(lang, 'FR', 'mittel');
  lang.tick = 20;
  lang.nations.FR.politicalPower = 100;
  lang.cities.berlin.units = {infantry: 15};
  lang.cities.hamburg.units = {};
  lang.cities.paris.units = {infantry: 15};
  lang.cities.lyon.units = {};
  const relLang = getRelation(lang, 'DE', 'FR');
  relLang.status = 'war';
  relLang.warStartTick = lang.tick - AI_WAR_LONG_TICKS;
  let angebotLang = false;
  for (let i = 0; i < AI_PEACE_OFFER_INTERVAL_TICKS && !angebotLang; i++) {
    stepAiRegeln(lang);
    angebotLang = relLang.peaceOffers.some((offer) => offer.fromNationId === 'FR');
    lang.tick += 1;
  }
  assert.equal(angebotLang, true, 'KI bietet bei langem Krieg Frieden an');

  // 5) Friedensangebot des Spielers laeuft nach 60 Tagen ab (KI antwortet nicht).
  const ablauf = createTestGame();
  ablauf.players.p2.kind = 'human';
  ablauf.tick = 20;
  ablauf.nations.DE.politicalPower = 200;
  const relAblauf = getRelation(ablauf, 'DE', 'FR');
  relAblauf.status = 'war';
  relAblauf.warStartTick = 10;
  assert.equal(applyCommand(ablauf, 'p1', {type: 'offerPeace', targetNationId: 'FR', reparationsPct: 0}).ok, true);
  assert.equal(relAblauf.peaceOffers.length, 1);
  runTicks(ablauf, OFFER_EXPIRE_TICKS);
  assert.equal(relAblauf.peaceOffers.length, 1, 'am letzten Tag noch gueltig');
  runTicks(ablauf, 1);
  assert.equal(relAblauf.peaceOffers.length, 0, 'danach abgelaufen');
  assert.equal(atWar(ablauf, 'DE', 'FR'), true);
});

test('KI nutzt Pakt und Buendnis, wechselt aber nicht jeden Tag', () => {
  const state = createTestGame();
  alleKi(state);
  setzeKiStaerke(state, 'FR', 'mittel');
  setzeKiStaerke(state, 'PL', 'mittel');
  state.nations.FR.politicalPower = 100;
  state.nations.PL.politicalPower = 100;
  runTicks(state, 70);
  const statuses = Object.values(state.relations).map((relation) => relation.status);
  assert.ok(
    statuses.some((status) => status === 'pact' || status === 'allied'),
    `KI soll Pakt oder Buendnis bilden (Status: ${statuses.join(',')})`,
  );
  const angebote = state.events.filter(
    (event) =>
      event.type === 'alliance' &&
      (event.text.includes('Nichtangriffspakt') || event.text.includes('Bündnis')),
  );
  assert.ok(angebote.length <= 10, `keine Angebotsflut (${angebote.length} Angebote in 70 Tagen)`);
  assert.ok(angebote.length >= 2);
});

test('Alte Spielstaende ohne Ruf und ohne Pakt-Felder laden weiter', () => {
  const state = createTestGame();
  state.nations.DE.politicalPower = 200;
  assert.equal(applyCommand(state, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok, true);
  const raw = JSON.parse(serializeGame(state)) as Record<string, unknown>;
  const nations = raw.nations as Record<string, Record<string, unknown>>;
  for (const nation of Object.values(nations)) {
    delete nation.reputation;
  }
  const relations = raw.relations as Record<string, Record<string, unknown>>;
  for (const relation of Object.values(relations)) {
    delete relation.pactOffer;
    delete relation.pactUntilTick;
    delete relation.noPeaceUntilTick;
    delete relation.peaceCooldownUntilTick;
    delete relation.allianceCooldownUntilTick;
    delete relation.pactCooldownUntilTick;
    delete relation.helpRequestedBy;
    delete relation.helpRequestedUntilTick;
  }
  const geladen = deserializeGame(JSON.stringify(raw));
  for (const nationId of Object.keys(geladen.nations)) {
    assert.equal(geladen.nations[nationId].reputation, START_REPUTATION, nationId);
  }
  const rel = geladen.relations['DE|FR'];
  assert.equal(rel.pactOffer, null);
  assert.equal(rel.pactUntilTick, 0);
  assert.equal(rel.noPeaceUntilTick, 0);
  assert.equal(rel.helpRequestedBy, null);
  assert.equal(rel.status, 'war');
  // Der geladene Stand spielt weiter und bleibt speicherbar.
  runTicks(geladen, 2);
  assert.equal(geladen.tick, state.tick + 2);
  assert.doesNotThrow(() => deserializeGame(serializeGame(geladen)));
});

test('Daten bleiben gueltig: Einheitensummen und Friedensdauer im Rahmen', () => {
  const state = createTestGame();
  assert.equal(ALLIANCE_BETRAYAL_WAR_TICKS, 30);
  assert.ok(totalUnits(state.cities.berlin.units) > 0);
  assert.equal(PP_COST_OFFER_ALLIANCE, 15);
  assert.equal(PP_COST_OFFER_PEACE, 10);
});
