import {describe, expect, it} from 'vitest';
import {applyCommand, createGame, serializeGame, stepTick} from '../core/state';
import {HUMAN_PLAYER_ID, buildGameSetup} from '../game/setup';
import {SAVE_KEY, type StorageLike} from '../game/storage';
import {ladeSpielstand, speichereSpielstand} from '../game/speicher';
import {TUTORIAL_SCHRITT_GESAMT, fertigerStand, normalisiereStand} from './stand';
import {
  angriffGewinnt,
  findeTutorialZiel,
  schrittErfuellt,
  starteTutorial,
  tutorialFortschritt,
  tutorialNeuStarten,
  tutorialSchrittText,
  tutorialStadtGetippt,
  tutorialUeberspringen,
} from './schritte';
import {MAX_TIPPS, TIPPS, tippFuerTag, tippsAktualisieren} from './tipps';

class FakeStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

function neuePartie(land: string) {
  const state = createGame(buildGameSetup(land));
  const nationId = state.playerNation[HUMAN_PLAYER_ID];
  return {state, nationId};
}

describe('Einstieg: Schritt-Logik', () => {
  it('Deutschland: 5 Schritte in fester Reihenfolge, nur echte Handlungen zaehlen', () => {
    const {state, nationId} = neuePartie('DE');
    let stand = starteTutorial(state, nationId);
    expect(stand.schritt).toBe(0);
    expect(stand.fertig).toBe(false);
    expect(stand.quelleStadtId).toBe('c51');
    expect(stand.zielStadtId).toBe('c195');
    expect(stand.zielNationId).toBe('PL');
    expect(stand.plan).toBe('ausbau');
    expect(tutorialSchrittText(state, nationId, stand)).toBe('Tippe auf deine Stadt Berlin.');

    // Klick allein ohne eigene Stadt aendert nichts.
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(0);
    expect(tutorialStadtGetippt(state, nationId, stand, 'c195')).toBe(stand);
    stand = tutorialStadtGetippt(state, nationId, stand, 'c51');
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(1);
    expect(tutorialSchrittText(state, nationId, stand)).toBe('Baue in Berlin einen Ausbau.');

    // Schritt 1 bleibt offen, bis der Ausbau wirklich fertig im Spielstand steht.
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(1);
    expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'upgradeCity', cityId: 'c51'}).ok).toBe(true);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(2);
    expect(tutorialSchrittText(state, nationId, stand)).toBe('Erkläre Polen den Krieg.');

    // Krieg mit dem falschen Land zaehlt nicht.
    expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(2);
    expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'declareWar', targetNationId: 'PL'}).ok).toBe(true);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(3);
    expect(tutorialSchrittText(state, nationId, stand)).toBe('Greife Poznań von Berlin an.');

    // Ein abgelehnter Befehl (eigene Stadt angreifen) zaehlt nicht.
    expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'attackCity', fromCityId: 'c51', toCityId: 'c53', units: {infantry: 1}}).ok).toBe(false);
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(3);
    // Angriff auf Poznań von Berlin aus.
    expect(
      applyCommand(state, HUMAN_PLAYER_ID, {type: 'attackCity', fromCityId: 'c51', toCityId: 'c195', units: {infantry: 6}}).ok,
    ).toBe(true);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(4);
    expect(tutorialSchrittText(state, nationId, stand)).toBe('Erobere Poznań.');
    expect(stand.fertig).toBe(false);

    // Eroberung passiert erst nach echten Spieltagen.
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(4);
    stepTick(state);
    stepTick(state);
    expect(state.cities.c195.ownerId).toBe('DE');
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(TUTORIAL_SCHRITT_GESAMT);
    expect(stand.fertig).toBe(true);
    expect(stand.naechsterTippTag).toBe(state.tick + 1 + 3);
    // Danach bleibt der Einstieg fertig.
    expect(tutorialFortschritt(state, nationId, stand)).toBe(stand);
  });

  it('Laender mit gleichem Starttruppenanteil: erst 2 Infanterien bauen, dann erobern', () => {
    const {state, nationId} = neuePartie('FR');
    let stand = starteTutorial(state, nationId);
    expect(stand.plan).toBe('truppen');
    const quelle = state.cities[stand.quelleStadtId as string];
    const ziel = state.cities[stand.zielStadtId as string];
    expect(ziel.ownerId).not.toBe('FR');
    expect(angriffGewinnt(state, nationId, quelle, ziel, 0)).toBe(false);
    expect(angriffGewinnt(state, nationId, quelle, ziel, 2)).toBe(true);

    stand = tutorialStadtGetippt(state, nationId, stand, quelle.id);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(1);
    expect(tutorialSchrittText(state, nationId, stand)).toBe(`Baue in ${quelle.name} 2× Infanterie (0/2).`);
    expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'buildUnit', cityId: quelle.id, unit: 'infantry', count: 2}).ok).toBe(true);
    // Noch nicht fertig gebaut.
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(1);
    stepTick(state);
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(1);
    stepTick(state);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(2);
    expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'declareWar', targetNationId: ziel.ownerId}).ok).toBe(true);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(3);
    expect(
      applyCommand(state, HUMAN_PLAYER_ID, {
        type: 'attackCity',
        fromCityId: quelle.id,
        toCityId: ziel.id,
        units: {...quelle.units},
      }).ok,
    ).toBe(true);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(4);
    let runden = 0;
    while (state.missions.length > 0 || state.battles.length > 0) {
      stepTick(state);
      runden += 1;
      if (runden > 12) break;
    }
    expect(state.cities[ziel.id].ownerId).toBe('FR');
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.fertig).toBe(true);
  });

  it('jedes Land bekommt ein Ziel als direkten Nachbarn einer eigenen Stadt', () => {
    let mitZiel = 0;
    const ohneChance: string[] = [];
    for (const land of ['DE', 'FR', 'PL', 'AT', 'PT', 'BY', 'RU', 'GB', 'TR', 'NO']) {
      const {state, nationId} = neuePartie(land);
      const ziel = findeTutorialZiel(state, nationId);
      expect(ziel).not.toBeNull();
      if (!ziel) continue;
      mitZiel += 1;
      const quelle = state.cities[ziel.quelleStadtId];
      const zielStadt = state.cities[ziel.zielStadtId];
      const extra = ziel.plan === 'truppen' ? 2 : 0;
      if (!angriffGewinnt(state, nationId, quelle, zielStadt, extra)) ohneChance.push(land);
      // Ziel ist ein direkter Nachbar einer eigenen Stadt.
      expect(quelle.ownerId).toBe(nationId);
      expect(quelle.neighbors).toContain(zielStadt.id);
      expect(zielStadt.ownerId).toBe(ziel.zielNationId);
    }
    expect(mitZiel).toBe(10);
    // Nur Belarus hat keinen Nachbarn, der mit 2 gebauten Infanterien faellt.
    expect(ohneChance).toEqual(['BY']);
  });
});

describe('Einstieg: Ueberspringen und Neustart', () => {
  it('Ueberspringen beendet den Einstieg sofort und plant den ersten Tipp', () => {
    const {state, nationId} = neuePartie('DE');
    let stand = starteTutorial(state, nationId);
    stand = tutorialFortschritt(state, nationId, tutorialStadtGetippt(state, nationId, stand, 'c51'));
    expect(stand.schritt).toBe(1);
    const tag = state.tick + 1;
    stand = tutorialUeberspringen(state, stand);
    expect(stand.fertig).toBe(true);
    expect(stand.schritt).toBe(TUTORIAL_SCHRITT_GESAMT);
    expect(stand.naechsterTippTag).toBe(tag + 3);
    // Spaetere Handlungen aendern nichts mehr.
    expect(tutorialFortschritt(state, nationId, stand)).toBe(stand);
    expect(tutorialUeberspringen(state, stand)).toBe(stand);
  });

  it('Nochmal zeigen startet bei Schritt 0 neu und behaelt die Tipp-Historie', () => {
    const {state, nationId} = neuePartie('DE');
    let stand = starteTutorial(state, nationId);
    stand = tutorialUeberspringen(state, stand);
    // Tipp-Historie fuellen.
    for (let tag = 1; tag <= 30; tag++) stand = tippsAktualisieren(stand, tag);
    const gezeigt = [...stand.tippIds];
    expect(gezeigt.length).toBeGreaterThan(0);
    const neu = tutorialNeuStarten(state, nationId, stand);
    expect(neu.fertig).toBe(false);
    expect(neu.schritt).toBe(0);
    expect(neu.quelleStadtId).toBe('c51');
    expect(neu.tippIds).toEqual(gezeigt);
    expect(neu.getippteStadtId).toBeNull();
    // Schritte laufen wieder von vorn.
    let lauf = tutorialStadtGetippt(state, nationId, neu, 'c51');
    lauf = tutorialFortschritt(state, nationId, lauf);
    expect(lauf.schritt).toBe(1);
  });
});

describe('Tipps nach dem Einstieg', () => {
  it('hoechstens 12 Tipps, keiner doppelt, Abstand 3 bis 5 Spieltage', () => {
    let stand = fertigerStand(0);
    stand = {...stand, naechsterTippTag: 1};
    const gesehen: {tag: number; text: string}[] = [];
    let letzterTipp: string | null = null;
    for (let tag = 1; tag <= 400; tag++) {
      const vorher = stand;
      stand = tippsAktualisieren(stand, tag);
      const text = tippFuerTag(stand, tag);
      if (stand !== vorher && stand.aktuellerTippId !== letzterTipp) {
        letzterTipp = stand.aktuellerTippId;
        expect(text).not.toBeNull();
        if (text) gesehen.push({tag, text});
      }
    }
    expect(gesehen).toHaveLength(MAX_TIPPS);
    expect(MAX_TIPPS).toBe(12);
    const texte = gesehen.map((eintrag) => eintrag.text);
    expect(new Set(texte).size).toBe(texte.length);
    for (const text of texte) {
      expect(TIPPS.some((tipp) => tipp.text === text)).toBe(true);
    }
    for (let i = 1; i < gesehen.length; i++) {
      const abstand = gesehen[i].tag - gesehen[i - 1].tag;
      expect(abstand).toBeGreaterThanOrEqual(3);
      expect(abstand).toBeLessThanOrEqual(5);
    }
    // Nach 12 Tipps kommt keiner mehr.
    const ende = tippsAktualisieren(stand, 1000);
    expect(ende.tippIds).toHaveLength(MAX_TIPPS);
    expect(ende.aktuellerTippId).toBe(stand.aktuellerTippId);
  });

  it('vor dem Ende des Einstiegs gibt es keine Tipps', () => {
    let stand = starteTutorial(...(() => {
      const {state, nationId} = neuePartie('DE');
      return [state, nationId] as const;
    })());
    const tag = 50;
    expect(tippFuerTag(stand, tag)).toBeNull();
    expect(tippsAktualisieren(stand, tag)).toBe(stand);
  });
});

describe('Alte Spielstaende und Speichern', () => {
  it('alter Spielstand ohne Einstieg gilt als fertig', () => {
    const stand = normalisiereStand(undefined, 7);
    expect(stand.fertig).toBe(true);
    expect(stand.schritt).toBe(TUTORIAL_SCHRITT_GESAMT);
    expect(normalisiereStand({kaputt: true}, 7).fertig).toBe(true);
    expect(normalisiereStand(null, 7).fertig).toBe(true);
  });

  it('Spielstand ohne tutorial-Feld laedt mit fertigem Einstieg (kein Einstieg mehr)', () => {
    const {state, nationId} = neuePartie('DE');
    const storage = new FakeStorage();
    expect(speichereSpielstand(storage, state, HUMAN_PLAYER_ID)).toBe(true);
    // Wie ein alter Spielstand: Feld fehlt ganz.
    const roh = JSON.parse(storage.getItem(SAVE_KEY) as string);
    delete roh.tutorial;
    storage.setItem(SAVE_KEY, JSON.stringify(roh));
    const geladen = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(geladen.status).toBe('ok');
    if (geladen.status === 'ok') {
      expect(geladen.tutorial.fertig).toBe(true);
      expect(geladen.tutorial.schritt).toBe(TUTORIAL_SCHRITT_GESAMT);
      expect(tutorialSchrittText(geladen.state, nationId, geladen.tutorial)).toBe('');
    }
  });

  it('Fortschritt des Einstiegs wird gespeichert und wieder geladen', () => {
    const {state, nationId} = neuePartie('DE');
    let stand = starteTutorial(state, nationId);
    stand = tutorialStadtGetippt(state, nationId, stand, 'c51');
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(1);
    const storage = new FakeStorage();
    expect(speichereSpielstand(storage, state, HUMAN_PLAYER_ID, new Date(), [], stand)).toBe(true);
    const geladen = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(geladen.status).toBe('ok');
    if (geladen.status === 'ok') {
      expect(geladen.tutorial.fertig).toBe(false);
      expect(geladen.tutorial.schritt).toBe(1);
      expect(geladen.tutorial.quelleStadtId).toBe('c51');
      expect(geladen.tutorial.zielStadtId).toBe('c195');
      expect(geladen.tutorial.zielNationId).toBe('PL');
      expect(geladen.tutorial.plan).toBe('ausbau');
      expect(geladen.tutorial.getippteStadtId).toBe('c51');
      // Nach dem Laden geht es an derselben Stelle weiter.
      expect(schrittErfuellt(geladen.state, nationId, geladen.tutorial, 0)).toBe(true);
    }
  });

  it('kaputter Einstiegs-Stand im Speicher gilt als fertig', () => {
    const {state} = neuePartie('DE');
    const storage = new FakeStorage();
    speichereSpielstand(storage, state, HUMAN_PLAYER_ID);
    const roh = JSON.parse(serializeGame(state)) as Record<string, unknown>;
    roh.tutorial = {schritt: 'kaputt'};
    storage.setItem(SAVE_KEY, JSON.stringify(roh));
    const geladen = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(geladen.status).toBe('ok');
    if (geladen.status === 'ok') {
      expect(geladen.tutorial.fertig).toBe(true);
    }
  });
});
