import {describe, expect, it} from 'vitest';
import {createTestGame} from '../core/testFixture';
import {deserializeGame, serializeGame} from '../core/state';
import type {GameState} from '../core/types';
import {
  AKTION_KOSTEN,
  AUFKLAERUNG_TICKS,
  ENTDECKUNG_BASIS,
  SABOTAGE_SCHADEN_TICKS,
  berichtFuer,
  bestechungPreis,
  entdeckungsChance,
  geheimdienstLesen,
  geheimdienstMoeglichkeit,
  geheimdienstTick,
  istEntdeckt,
  kiGeheimdienst,
  starteGeheimdienstAktion,
  type GeheimdienstAktion,
} from '../geheimdienst';

const KEIN_ENTDECKUNG = (): number => 0.999;
const IMMER_ENTDECKUNG = (): number => 0;

function ticks(state: GameState, anzahl: number, rng: () => number = KEIN_ENTDECKUNG): void {
  for (let i = 0; i < anzahl; i++) {
    state.tick += 1;
    geheimdienstTick(state, rng);
  }
}

function macheReich(state: GameState): void {
  state.nations.DE.money = 5000;
  state.nations.DE.politicalPower = 200;
}

describe('Geheimdienst: Kosten, Dauer und Ergebnisse', () => {
  it('Ausspähen kostet 80 Geld und 5 Macht, Ergebnis nach 2 Tagen, 10 Tage sichtbar', () => {
    const state = createTestGame();
    macheReich(state);
    const vorher = {money: state.nations.DE.money, pp: state.nations.DE.politicalPower};
    const res = starteGeheimdienstAktion(state, 'DE', 'ausspaehen', {nationId: 'FR', cityId: 'paris'});
    expect(res.ok).toBe(true);
    expect(state.nations.DE.money).toBe(vorher.money - AKTION_KOSTEN.ausspaehen.geld);
    expect(state.nations.DE.politicalPower).toBe(vorher.pp - AKTION_KOSTEN.ausspaehen.macht);
    expect(AKTION_KOSTEN.ausspaehen.tage).toBe(2);

    ticks(state, 1);
    expect(berichtFuer(state, 'DE', 'paris')).toBeNull();
    ticks(state, 1);
    const bericht = berichtFuer(state, 'DE', 'paris');
    expect(bericht).not.toBeNull();
    expect(bericht?.truppen).toEqual(state.cities.paris.units);
    expect(bericht?.verteidigung).toBe(2);
    // 10 Tage sichtbar (Tag des Ergebnisses mitgezaehlt), danach nicht mehr.
    for (let tag = 0; tag < AUFKLAERUNG_TICKS - 1; tag++) {
      ticks(state, 1);
      expect(berichtFuer(state, 'DE', 'paris')).not.toBeNull();
    }
    ticks(state, 1);
    expect(berichtFuer(state, 'DE', 'paris')).toBeNull();
  });

  it('Sabotage an der Verteidigung kostet 180 Geld und 15 Macht, Ergebnis nach 3 Tagen, hält einige Tage', () => {
    const state = createTestGame();
    macheReich(state);
    const res = starteGeheimdienstAktion(state, 'DE', 'sabotage', {
      nationId: 'FR',
      cityId: 'paris',
      sabotageZiel: 'verteidigung',
    });
    expect(res.ok).toBe(true);
    expect(state.nations.DE.money).toBe(5000 - 180);
    expect(state.nations.DE.politicalPower).toBe(200 - 15);
    expect(AKTION_KOSTEN.sabotage.tage).toBe(3);

    ticks(state, 2);
    expect(state.cities.paris.defense).toBe(2);
    ticks(state, 1);
    expect(state.cities.paris.defense).toBe(1);
    for (let tag = 0; tag < SABOTAGE_SCHADEN_TICKS - 1; tag++) {
      ticks(state, 1);
      expect(state.cities.paris.defense).toBe(1);
    }
    ticks(state, 1);
    expect(state.cities.paris.defense).toBe(2);
  });

  it('Sabotage am Betrieb senkt die Stadtstufe für einige Tage und stellt sie wieder her', () => {
    const state = createTestGame();
    macheReich(state);
    state.cities.paris.level = 3;
    const res = starteGeheimdienstAktion(state, 'DE', 'sabotage', {
      nationId: 'FR',
      cityId: 'paris',
      sabotageZiel: 'betrieb',
    });
    expect(res.ok).toBe(true);
    ticks(state, 3);
    expect(state.cities.paris.level).toBe(2);
    ticks(state, SABOTAGE_SCHADEN_TICKS);
    expect(state.cities.paris.level).toBe(3);
  });

  it('Aufhetzen kostet 150 Geld und 20 Macht, senkt das Vertrauen zweier Länder und kann Krieg auslösen', () => {
    const state = createTestGame();
    macheReich(state);
    const relation = state.relations['FR|PL'];
    expect(relation.trust).toBe(50);
    const res = starteGeheimdienstAktion(state, 'DE', 'aufhetzen', {nationId: 'FR', nationB: 'PL'});
    expect(res.ok).toBe(true);
    expect(state.nations.DE.money).toBe(5000 - 150);
    expect(state.nations.DE.politicalPower).toBe(200 - 20);
    expect(AKTION_KOSTEN.aufhetzen.tage).toBe(3);

    ticks(state, 2);
    expect(relation.trust).toBe(50);
    ticks(state, 1);
    expect(relation.trust).toBe(30);
    expect(relation.status).toBe('peace');

    // Zweites Aufhetzen: Vertrauen faellt auf 10, die beiden werden Feinde.
    expect(starteGeheimdienstAktion(state, 'DE', 'aufhetzen', {nationId: 'FR', nationB: 'PL'}).ok).toBe(true);
    ticks(state, 3);
    expect(relation.trust).toBe(10);
    expect(relation.status).toBe('war');
    expect(state.events.some((e) => e.type === 'war' && e.text.includes('aufgehetzt'))).toBe(true);
  });

  it('Bestechen kostet nach Stadtgröße, dauert 4 Tage und kauft die Stadt', () => {
    const state = createTestGame();
    macheReich(state);
    state.nations.FR.money = 100;
    // Ziel-Land schwach machen (weniger Truppen) und Ruf hoch setzen.
    state.cities.paris.units = {infantry: 1};
    state.cities.lyon.units = {};
    state.relations['DE|FR'].trust = 70;
    state.relations['DE|PL'].trust = 70;
    const preis = bestechungPreis(state.cities.lyon);
    expect(preis).toBe(210);
    const res = starteGeheimdienstAktion(state, 'DE', 'bestechen', {nationId: 'FR', cityId: 'lyon'});
    expect(res.ok).toBe(true);
    expect(state.nations.DE.money).toBe(5000 - preis);
    expect(state.nations.DE.politicalPower).toBe(200 - AKTION_KOSTEN.bestechen.macht);
    expect(AKTION_KOSTEN.bestechen.tage).toBe(4);
    expect(state.cities.lyon.ownerId).toBe('FR');

    ticks(state, 3);
    expect(state.cities.lyon.ownerId).toBe('FR');
    ticks(state, 1);
    expect(state.cities.lyon.ownerId).toBe('DE');
    expect(state.events.some((e) => e.text.includes('kauft Lyon von Frankreich'))).toBe(true);
  });
});

describe('Entdeckungschance als reine Funktion', () => {
  it('liefert die Grundchance je Aktion, unabhängig vom Zustand', () => {
    for (const aktion of ['ausspaehen', 'sabotage', 'aufhetzen', 'bestechen'] as GeheimdienstAktion[]) {
      expect(entdeckungsChance(aktion)).toBe(ENTDECKUNG_BASIS[aktion]);
      expect(entdeckungsChance(aktion, 80)).toBe(ENTDECKUNG_BASIS[aktion]);
    }
  });

  it('erhöht die Chance bei schlechtem Ruf und bleibt im gültigen Bereich', () => {
    expect(entdeckungsChance('sabotage', 20)).toBeCloseTo(ENTDECKUNG_BASIS.sabotage + 0.1, 5);
    expect(entdeckungsChance('ausspaehen', 39)).toBeCloseTo(0.3, 5);
    expect(entdeckungsChance('ausspaehen', 40)).toBe(ENTDECKUNG_BASIS.ausspaehen);
    expect(entdeckungsChance('sabotage', 0)).toBeLessThanOrEqual(1);
    expect(entdeckungsChance('bestechen', null)).toBe(ENTDECKUNG_BASIS.bestechen);
  });

  it('istEntdeckt vergleicht Wurf und Chance rein', () => {
    expect(istEntdeckt(0.3, 0.29)).toBe(true);
    expect(istEntdeckt(0.3, 0.3)).toBe(false);
    expect(istEntdeckt(0.3, 0.9)).toBe(false);
  });
});

describe('Bestechung nur unter Bedingungen', () => {
  function bestechendeLage(): GameState {
    const state = createTestGame();
    macheReich(state);
    state.nations.FR.money = 100;
    state.cities.paris.units = {infantry: 1};
    state.cities.lyon.units = {};
    state.relations['DE|FR'].trust = 70;
    state.relations['DE|PL'].trust = 70;
    return state;
  }

  it('schlägt fehl, wenn der Ruf nicht hoch genug ist', () => {
    const state = createTestGame();
    macheReich(state);
    state.cities.paris.units = {infantry: 1};
    state.cities.lyon.units = {};
    // Start: durchschnittliches Vertrauen 50 < 60.
    const m = geheimdienstMoeglichkeit(state, 'DE', 'bestechen', {nationId: 'FR', cityId: 'lyon'});
    expect(m.enabled).toBe(false);
    expect(m.reason).toMatch(/Ruf/);
  });

  it('schlägt fehl, wenn das Land nicht schwach ist', () => {
    const state = bestechendeLage();
    // Frankreich wieder stark machen (mehr Truppen als Deutschland).
    state.cities.paris.units = {infantry: 40};
    const m = geheimdienstMoeglichkeit(state, 'DE', 'bestechen', {nationId: 'FR', cityId: 'lyon'});
    expect(m.enabled).toBe(false);
    expect(m.reason).toMatch(/nicht schwach/);
  });

  it('schlägt fehl für Hauptstadt, zu große Städte, Krieg und zu wenig Geld', () => {
    const state = bestechendeLage();
    expect(geheimdienstMoeglichkeit(state, 'DE', 'bestechen', {nationId: 'FR', cityId: 'paris'}).enabled).toBe(false);
    state.cities.lyon.level = 4;
    expect(geheimdienstMoeglichkeit(state, 'DE', 'bestechen', {nationId: 'FR', cityId: 'lyon'}).enabled).toBe(false);
    state.cities.lyon.level = 1;
    state.cities.lyon.population = 900_000;
    expect(geheimdienstMoeglichkeit(state, 'DE', 'bestechen', {nationId: 'FR', cityId: 'lyon'}).enabled).toBe(false);
    state.cities.lyon.population = 520_000;
    state.relations['DE|FR'].status = 'war';
    expect(geheimdienstMoeglichkeit(state, 'DE', 'bestechen', {nationId: 'FR', cityId: 'lyon'}).enabled).toBe(false);
    state.relations['DE|FR'].status = 'peace';
    state.nations.DE.money = 10;
    const m = geheimdienstMoeglichkeit(state, 'DE', 'bestechen', {nationId: 'FR', cityId: 'lyon'});
    expect(m.enabled).toBe(false);
    expect(m.reason).toMatch(/Geld/);
  });

  it('ist erlaubt, wenn alle Bedingungen passen', () => {
    const state = bestechendeLage();
    const m = geheimdienstMoeglichkeit(state, 'DE', 'bestechen', {nationId: 'FR', cityId: 'lyon'});
    expect(m.enabled).toBe(true);
    expect(m.kostenGeld).toBe(210);
    expect(m.kostenMacht).toBe(20);
    expect(m.tage).toBe(4);
  });
});

describe('Entdeckung: Ruf, Krieg des Opfers, Vorsicht anderer Länder, Meldung', () => {
  it('meldet eine entdeckte Sabotage, senkt den Ruf und macht andere vorsichtiger', () => {
    const state = createTestGame();
    macheReich(state);
    // Deutschland (Mensch) sabotiert Paris; Frankreich (KI) ist das Opfer.
    const trustVorher = state.relations['DE|PL'].trust;
    statesetTick(state, 10);
    expect(starteGeheimdienstAktion(state, 'DE', 'sabotage', {nationId: 'FR', cityId: 'paris', sabotageZiel: 'verteidigung'}).ok).toBe(true);
    ticks(state, 3, IMMER_ENTDECKUNG);
    const meldung = state.events.find((e) => e.text.includes('Deutschland hat in Paris sabotiert'));
    expect(meldung).toBeDefined();
    // Opfer verliert mehr Vertrauen, ein unbeteiligtes Land wird vorsichtiger.
    expect(state.relations['DE|FR'].trust).toBeLessThan(50 - 15);
    expect(state.relations['DE|PL'].trust).toBe(trustVorher - 5);
    // Opfer (KI) erklaert vielleicht Krieg – bei Wurf 0 tut es das.
    expect(state.relations['DE|FR'].status).toBe('war');
  });

  it('meldet ohne Entdeckung nichts über die Tat', () => {
    const state = createTestGame();
    macheReich(state);
    statesetTick(state, 10);
    expect(starteGeheimdienstAktion(state, 'DE', 'sabotage', {nationId: 'FR', cityId: 'paris', sabotageZiel: 'verteidigung'}).ok).toBe(true);
    ticks(state, 3, KEIN_ENTDECKUNG);
    expect(state.cities.paris.defense).toBe(1);
    expect(state.events.some((e) => e.text.includes('sabotiert'))).toBe(false);
    expect(state.relations['DE|FR'].trust).toBe(50);
    expect(state.relations['DE|FR'].status).toBe('peace');
  });
});

function statesetTick(state: GameState, tick: number): void {
  state.tick = tick;
}

describe('KI nutzt den Geheimdienst selten und gegen den Spieler', () => {
  it('startet ab Tag 6 selten (mit Abstand) eine Aktion gegen den Spieler, wenn er misstrauisch ist', () => {
    const state = createTestGame();
    // Ohne Misstrauen (Vertrauen 50) handelt die KI gar nicht.
    state.tick = 6;
    for (let t = 6; t <= 200; t++) {
      state.tick = t;
      expect(kiGeheimdienst(state)).toBeNull();
    }
    // Misstrauen erzeugen: dann späht die KI aus.
    state.relations['DE|FR'].trust = 10;
    state.relations['DE|PL'].trust = 10;
    let treffer: {nationId: string; aktion: GeheimdienstAktion} | null = null;
    for (let t = 6; t <= 300 && !treffer; t++) {
      state.tick = t;
      const ergebnis = kiGeheimdienst(state);
      if (ergebnis) treffer = ergebnis;
    }
    expect(treffer).not.toBeNull();
    expect(treffer?.nationId).not.toBe('DE');
    expect(['FR', 'PL']).toContain(treffer?.nationId);
    const gd = geheimdienstLesen(state);
    expect(gd.auftraege.length).toBeGreaterThan(0);
    expect(gd.auftraege[0].zielNationId).toBe('DE');
    // Direkt danach handelt die KI nicht noch einmal (Intervall).
    const tickNachAktion = state.tick;
    state.tick = tickNachAktion + 1;
    expect(kiGeheimdienst(state)).toBeNull();
  });

  it('KI-Meldung erscheint erst nach Entdeckung, vorher nur die Wirkung', () => {
    const state = createTestGame();
    macheReich(state);
    state.tick = 10;
    expect(starteGeheimdienstAktion(state, 'FR', 'sabotage', {nationId: 'DE', cityId: 'berlin', sabotageZiel: 'verteidigung'}).ok).toBe(true);
    ticks(state, 3, KEIN_ENTDECKUNG);
    expect(state.cities.berlin.defense).toBe(1);
    expect(state.events.some((e) => e.text.includes('Frankreich hat in Berlin sabotiert'))).toBe(false);

    state.cities.berlin.defense = 2;
    state.tick += 10;
    expect(starteGeheimdienstAktion(state, 'FR', 'sabotage', {nationId: 'DE', cityId: 'berlin', sabotageZiel: 'verteidigung'}).ok).toBe(true);
    ticks(state, 3, IMMER_ENTDECKUNG);
    expect(state.events.some((e) => e.text.includes('Frankreich hat in Berlin sabotiert'))).toBe(true);
  });
});

describe('Spielstand: Geheimdienst wird gespeichert, alte Stände starten leer', () => {
  it('speichert laufende Aufträge, Berichte und Schäden mit serializeGame', () => {
    const state = createTestGame();
    macheReich(state);
    starteGeheimdienstAktion(state, 'DE', 'ausspaehen', {nationId: 'FR', cityId: 'paris'});
    ticks(state, 1);
    const json = serializeGame(state);
    const geladen = deserializeGame(json);
    expect(geladen.geheimdienst?.auftraege).toHaveLength(1);
    expect(geladen.geheimdienst?.auftraege[0].aktion).toBe('ausspaehen');
    expect(geladen.geheimdienst?.auftraege[0].ticksLeft).toBe(1);
    ticks(geladen, 1);
    expect(berichtFuer(geladen, 'DE', 'paris')).not.toBeNull();
  });

  it('alter Spielstand ohne Geheimdienst lädt weiter und startet mit leerem Geheimdienst', () => {
    const state = createTestGame();
    const raw = JSON.parse(serializeGame(state)) as Record<string, unknown>;
    delete raw.geheimdienst;
    const geladen = deserializeGame(JSON.stringify(raw));
    expect(geladen.tick).toBe(state.tick);
    const gd = geheimdienstLesen(geladen);
    expect(gd.auftraege).toEqual([]);
    expect(gd.berichte).toEqual([]);
    expect(gd.schaeden).toEqual([]);
    // Aktionen funktionieren danach ganz normal.
    macheReich(geladen);
    expect(starteGeheimdienstAktion(geladen, 'DE', 'ausspaehen', {nationId: 'FR', cityId: 'paris'}).ok).toBe(true);
    expect(stelleSicher(geladen).auftraege).toHaveLength(1);
  });
});

function stelleSicher(state: GameState) {
  // lokale Hilfe: legt den Geheimdienst bei einem alten Stand an.
  if (!state.geheimdienst) {
    state.geheimdienst = {auftraege: [], berichte: [], schaeden: [], letzteKiAktionTick: -1000};
  }
  return state.geheimdienst;
}
