import {describe, expect, it} from 'vitest';
import {applyCommand, createGame, serializeGame, stepTick} from '../core/state';
import {HUMAN_PLAYER_ID, buildGameSetup} from '../game/setup';
import {SAVE_KEY, type StorageLike} from '../game/storage';
import {ladeSpielstand, speichereSpielstand} from '../game/speicher';
import {TUTORIAL_SCHRITT_GESAMT, fertigerStand, normalisiereStand} from './stand';
import {
  angriffGewinnt,
  benoetigteInfanterie,
  benoetigteTruppen,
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
import {EUROPA_MAP} from '../lib/mapData';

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
    // v5.7: mit den neuen Nachbarstädten führt der Einstieg über Dresden nach Liberec (Tschechien).
    expect(stand.quelleStadtId).toBe('c326');
    expect(stand.zielStadtId).toBe('c185');
    expect(stand.zielNationId).toBe('CZ');
    expect(stand.plan).toBe('truppen');
    expect(tutorialSchrittText(state, nationId, stand)).toBe('Tippe auf deine Stadt Dresden.');

    // Klick allein ohne eigene Stadt aendert nichts.
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(0);
    expect(tutorialStadtGetippt(state, nationId, stand, 'c185')).toBe(stand);
    stand = tutorialStadtGetippt(state, nationId, stand, 'c326');
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(1);
    expect(benoetigteTruppen(state, nationId, stand)).toBe(3);
    expect(tutorialSchrittText(state, nationId, stand)).toBe('Baue in Dresden 3× Infanterie (0/3).');

    // Schritt 1 bleibt offen, bis die Infanterie wirklich fertig im Spielstand steht.
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(1);
    let gebaut = 0;
    let wach = 0;
    // Wie ein Spieler: bezahlbare Stuecke bestellen und je zwei Tage auf die Lieferung warten.
    while (gebaut < 3 && wach < 40) {
      wach += 1;
      const nation = state.nations[nationId];
      const stueck = Math.min(3 - gebaut, Math.floor(nation.money / 50), Math.floor(nation.manpower / 1000));
      if (stueck > 0) {
        expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'buildUnit', cityId: 'c326', unit: 'infantry', count: stueck}).ok).toBe(true);
        gebaut += stueck;
      }
      stepTick(state);
      stepTick(state);
    }
    expect(gebaut).toBe(3);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(2);
    expect(tutorialSchrittText(state, nationId, stand)).toBe('Erkläre Tschechien den Krieg.');

    // Krieg mit dem falschen Land zaehlt nicht.
    expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(2);
    expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'declareWar', targetNationId: 'CZ'}).ok).toBe(true);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(3);
    expect(tutorialSchrittText(state, nationId, stand)).toBe('Greife Liberec von Dresden an.');

    // Ein abgelehnter Befehl (eigene Stadt angreifen) zaehlt nicht.
    expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'attackCity', fromCityId: 'c326', toCityId: 'c53', units: {infantry: 1}}).ok).toBe(false);
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(3);
    // Angriff auf Liberec von Dresden aus mit allen Truppen der Stadt.
    expect(
      applyCommand(state, HUMAN_PLAYER_ID, {type: 'attackCity', fromCityId: 'c326', toCityId: 'c185', units: {...state.cities.c326.units}}).ok,
    ).toBe(true);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(4);
    expect(tutorialSchrittText(state, nationId, stand)).toBe('Erobere Liberec.');
    expect(stand.fertig).toBe(false);

    // Eroberung passiert erst nach echten Spieltagen.
    expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(4);
    let runden = 0;
    while (state.cities.c185.ownerId !== 'DE' && runden < 15) {
      stepTick(state);
      runden += 1;
    }
    expect(state.cities.c185.ownerId).toBe('DE');
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(TUTORIAL_SCHRITT_GESAMT);
    expect(stand.fertig).toBe(true);
    expect(stand.naechsterTippTag).toBe(state.tick + 1 + 3);
    // Danach bleibt der Einstieg fertig.
    expect(tutorialFortschritt(state, nationId, stand)).toBe(stand);
  });

  it('Laender mit gleichem Starttruppenanteil: erst die noetige Zahl Infanterien bauen, dann erobern', () => {
    // v5.7: Italien braucht im Einstieg zuerst gebaute Infanterie (1 Stueck).
    const {state, nationId} = neuePartie('IT');
    let stand = starteTutorial(state, nationId);
    expect(stand.plan).toBe('truppen');
    const quelle = state.cities[stand.quelleStadtId as string];
    const ziel = state.cities[stand.zielStadtId as string];
    expect(ziel.ownerId).not.toBe('IT');
    const noetig = benoetigteTruppen(state, nationId, stand);
    expect(noetig).toBeGreaterThanOrEqual(1);
    expect(angriffGewinnt(state, nationId, quelle, ziel, 0)).toBe(false);
    expect(angriffGewinnt(state, nationId, quelle, ziel, noetig)).toBe(true);
    if (noetig > 1) expect(angriffGewinnt(state, nationId, quelle, ziel, noetig - 1)).toBe(false);

    stand = tutorialStadtGetippt(state, nationId, stand, quelle.id);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(1);
    expect(tutorialSchrittText(state, nationId, stand)).toBe(`Baue in ${quelle.name} ${noetig}× Infanterie (0/${noetig}).`);
    // In bezahlbaren Stuecken bauen und jeweils zwei Tage warten.
    let gebaut = 0;
    while (gebaut < noetig) {
      let stueck = Math.min(noetig - gebaut, Math.floor(state.nations[nationId].money / 50), Math.floor(state.nations[nationId].manpower / 1000));
      if (stueck <= 0) {
        stepTick(state);
        continue;
      }
      expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'buildUnit', cityId: quelle.id, unit: 'infantry', count: stueck}).ok).toBe(true);
      gebaut += stueck;
      // Noch nicht fertig gebaut.
      expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(1);
      stepTick(state);
      expect(tutorialFortschritt(state, nationId, stand).schritt).toBe(1);
      stepTick(state);
    }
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
    while (state.cities[ziel.id].ownerId !== nationId && runden < 15) {
      stepTick(state);
      runden += 1;
    }
    expect(state.cities[ziel.id].ownerId, `${runden} Tage`).toBe(nationId);
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.fertig).toBe(true);
  });

  it('alle 47 Laender: Einstieg ist erreichbar, Truppen reichen fuer die Zielstadt', () => {
    expect(EUROPA_MAP.countries).toHaveLength(47);
    for (const land of EUROPA_MAP.countries.map((country) => country.id)) {
      const {state, nationId} = neuePartie(land);
      let stand = starteTutorial(state, nationId);
      const ziel = findeTutorialZiel(state, nationId);
      if (!ziel) {
        // v6.9: Inselstaat ohne Landnachbarn (z. B. Malta, Island): kein Landangriff im Einstieg, also sofort fertig.
        expect(stand.fertig, land).toBe(true);
        continue;
      }
      expect(stand.fertig, land).toBe(false);
      const quelle = state.cities[ziel.quelleStadtId];
      const zielStadt = state.cities[ziel.zielStadtId];
      // Ziel ist ein direkter Nachbar einer eigenen Stadt und gehoert einem anderen Land.
      expect(quelle.ownerId, land).toBe(nationId);
      expect(quelle.neighbors, land).toContain(zielStadt.id);
      expect(zielStadt.ownerId, land).toBe(ziel.zielNationId);
      expect(zielStadt.ownerId, land).not.toBe(nationId);

      stand = tutorialStadtGetippt(state, nationId, stand, quelle.id);
      stand = tutorialFortschritt(state, nationId, stand);
      expect(stand.schritt, land).toBe(1);

      if (stand.plan === 'truppen') {
        const noetig = benoetigteTruppen(state, nationId, stand);
        expect(noetig, land).toBeGreaterThanOrEqual(1);
        expect(angriffGewinnt(state, nationId, quelle, zielStadt, noetig), land).toBe(true);
        expect(tutorialSchrittText(state, nationId, stand), land).toContain(`${noetig}× Infanterie`);
        let gebaut = 0;
        let wach = 0;
        while (gebaut < noetig && wach < 40) {
          wach += 1;
          const nation = state.nations[nationId];
          const stueck = Math.min(
            noetig - gebaut,
            Math.floor(nation.money / 50),
            Math.floor(nation.manpower / 1000),
          );
          if (stueck <= 0) {
            stepTick(state);
            continue;
          }
          expect(
            applyCommand(state, HUMAN_PLAYER_ID, {type: 'buildUnit', cityId: quelle.id, unit: 'infantry', count: stueck}).ok,
            land,
          ).toBe(true);
          gebaut += stueck;
          stepTick(state);
          stepTick(state);
        }
        expect(gebaut, land).toBe(noetig);
      } else {
        expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'upgradeCity', cityId: quelle.id}).ok, land).toBe(true);
      }
      stand = tutorialFortschritt(state, nationId, stand);
      expect(stand.schritt, land).toBe(2);
      expect(applyCommand(state, HUMAN_PLAYER_ID, {type: 'declareWar', targetNationId: ziel.zielNationId}).ok, land).toBe(true);
      stand = tutorialFortschritt(state, nationId, stand);
      expect(stand.schritt, land).toBe(3);
      expect(
        applyCommand(state, HUMAN_PLAYER_ID, {
          type: 'attackCity',
          fromCityId: quelle.id,
          toCityId: zielStadt.id,
          units: {...quelle.units},
        }).ok,
        land,
      ).toBe(true);
      stand = tutorialFortschritt(state, nationId, stand);
      expect(stand.schritt, land).toBe(4);
      let runden = 0;
      while (state.cities[zielStadt.id].ownerId !== nationId && runden < 15) {
        stepTick(state);
        runden += 1;
      }
      expect(state.cities[zielStadt.id].ownerId, `${land} nach ${runden} Tagen`).toBe(nationId);
      stand = tutorialFortschritt(state, nationId, stand);
      expect(stand.fertig, land).toBe(true);
    }
  });

  it('bei sehr starken Nachbarn wird das schwaechere Nachbarland gewaehlt (BY)', () => {
    const {state, nationId} = neuePartie('BY');
    const ziel = findeTutorialZiel(state, nationId);
    expect(ziel).not.toBeNull();
    if (!ziel) return;
    expect(ziel.plan).toBe('truppen');
    const quelle = state.cities[ziel.quelleStadtId];
    const zielStadt = state.cities[ziel.zielStadtId];
    const noetig = benoetigteInfanterie(state, nationId, quelle, zielStadt);
    expect(noetig).toBeGreaterThan(2);
    expect(noetig).toBeLessThanOrEqual(60);
    expect(angriffGewinnt(state, nationId, quelle, zielStadt, noetig)).toBe(true);
    expect(angriffGewinnt(state, nationId, quelle, zielStadt, noetig - 1)).toBe(false);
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
    expect(neu.quelleStadtId).toBe('c326');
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
    stand = tutorialStadtGetippt(state, nationId, stand, 'c326');
    stand = tutorialFortschritt(state, nationId, stand);
    expect(stand.schritt).toBe(1);
    const storage = new FakeStorage();
    expect(speichereSpielstand(storage, state, HUMAN_PLAYER_ID, new Date(), [], stand)).toBe(true);
    const geladen = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(geladen.status).toBe('ok');
    if (geladen.status === 'ok') {
      expect(geladen.tutorial.fertig).toBe(false);
      expect(geladen.tutorial.schritt).toBe(1);
      expect(geladen.tutorial.quelleStadtId).toBe('c326');
      expect(geladen.tutorial.zielStadtId).toBe('c185');
      expect(geladen.tutorial.zielNationId).toBe('CZ');
      expect(geladen.tutorial.plan).toBe('truppen');
      expect(geladen.tutorial.getippteStadtId).toBe('c326');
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
