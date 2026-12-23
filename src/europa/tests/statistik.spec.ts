import {describe, expect, it} from 'vitest';
import {createGame, stepTick} from '../core/state';
import {pushEvent, type GameState} from '../core/types';
import {HUMAN_PLAYER_ID, buildGameSetup} from '../game/setup';
import {SAVE_KEY, type StorageLike} from '../game/storage';
import {ladeSpielstand, speichereSpielstand} from '../game/speicher';
import {
  VERLAUF_ABSTAND_TAGE,
  VERLAUF_MAX_PUNKTE,
  fuegeVerlaufspunktHinzu,
  sanitizeVerlauf,
  verlaufLetzteTage,
  verlaufPunkt,
  verlaufPunktFaellig,
  type VerlaufPunkt,
} from '../statistik/verlauf';
import {skaliereDiagramm} from '../statistik/diagramm';
import {
  ERFOLGE,
  ERFOLG_IDS,
  erreichteErfolge,
  erfolgEintraege,
  erfolgErfuellt,
  erfolgMeldung,
  hatErfolgsKennung,
  pruefeErfolge,
  type ErfolgId,
} from '../statistik/erfolge';
import {statistikLage, truppenJeArt, verlaufNachTick, verlaufPunktFuer} from '../statistik/lage';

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

function neuesSpiel(land = 'DE'): GameState {
  return createGame(buildGameSetup(land));
}

describe('Verlauf (verlauf.ts)', () => {
  it('setzt einen Punkt alle 5 Spieltage', () => {
    expect(VERLAUF_ABSTAND_TAGE).toBe(5);
    expect(verlaufPunktFaellig(1)).toBe(false);
    expect(verlaufPunktFaellig(4)).toBe(false);
    expect(verlaufPunktFaellig(5)).toBe(true);
    expect(verlaufPunktFaellig(10)).toBe(true);
    expect(verlaufPunktFaellig(15)).toBe(true);
    expect(verlaufPunktFaellig(0)).toBe(false);
    expect(verlaufPunktFaellig(-5)).toBe(false);
    expect(verlaufPunktFaellig(7.5)).toBe(false);
  });

  it('hängt im Spiel nur an Tag 5, 10, 15 einen Punkt mit den richtigen Werten an', () => {
    const state = neuesSpiel('DE');
    let verlauf: VerlaufPunkt[] = [];
    const erwartet: VerlaufPunkt[] = [];
    for (let i = 0; i < 15; i++) {
      stepTick(state);
      const vorher = verlauf.length;
      verlauf = verlaufNachTick(verlauf, state, 'DE');
      if (verlauf.length > vorher) erwartet.push(verlaufPunktFuer(state, 'DE'));
      if ((state.tick + 1) % 5 !== 0) expect(verlauf).toHaveLength(Math.floor((state.tick + 1) / 5));
    }
    expect(verlauf.map((punkt) => punkt.tag)).toEqual([5, 10, 15]);
    expect(verlauf).toEqual(erwartet);
    expect(verlauf[2]).toEqual(erwartet[2]);
  });

  it('behaelt hoechstens 200 Punkte und wirft die aeltesten raus', () => {
    expect(VERLAUF_MAX_PUNKTE).toBe(200);
    let verlauf: VerlaufPunkt[] = [];
    for (let i = 1; i <= 205; i++) {
      verlauf = fuegeVerlaufspunktHinzu(verlauf, verlaufPunkt(i * 5, 1, i * 100, 2));
    }
    expect(verlauf).toHaveLength(200);
    expect(verlauf[0].tag).toBe(6 * 5);
    expect(verlauf[199].tag).toBe(205 * 5);
  });

  it('ersetzt einen Punkt mit demselben Tag, statt ihn doppelt zu speichern', () => {
    let verlauf = fuegeVerlaufspunktHinzu([], verlaufPunkt(10, 3, 500, 20));
    verlauf = fuegeVerlaufspunktHinzu(verlauf, verlaufPunkt(5, 2, 400, 10));
    verlauf = fuegeVerlaufspunktHinzu(verlauf, verlaufPunkt(10, 4, 650, 25));
    expect(verlauf.map((punkt) => punkt.tag)).toEqual([5, 10]);
    expect(verlauf[1]).toEqual({tag: 10, staedte: 4, geld: 650, truppen: 25});
  });

  it('filtert die letzten 30 Tage fuer das Diagramm', () => {
    const verlauf: VerlaufPunkt[] = [5, 10, 20, 30, 35, 40, 45].map((tag) => verlaufPunkt(tag, 1, tag * 10, 1));
    const fenster = verlaufLetzteTage(verlauf, 45, 30);
    expect(fenster.map((punkt) => punkt.tag)).toEqual([20, 30, 35, 40, 45]);
  });

  it('bereinigt kaputte oder fehlende Verlaufsdaten', () => {
    expect(sanitizeVerlauf(undefined)).toEqual([]);
    expect(sanitizeVerlauf(null)).toEqual([]);
    expect(sanitizeVerlauf('kaputt')).toEqual([]);
    expect(
      sanitizeVerlauf([
        {tag: 10, staedte: 9, geld: 700, truppen: 30},
        null,
        {tag: 'x', staedte: 1, geld: 1, truppen: 1},
        {tag: 5, staedte: 8.9, geld: 650.4, truppen: 28.7},
        {tag: 10, staedte: 9, geld: 700, truppen: 30},
      ]),
    ).toEqual([
      {tag: 5, staedte: 8, geld: 650, truppen: 28},
      {tag: 10, staedte: 9, geld: 700, truppen: 30},
    ]);
    const viele = Array.from({length: 230}, (_, index) => verlaufPunkt(index + 1, 1, 1, 1));
    expect(sanitizeVerlauf(viele)).toHaveLength(200);
  });

  it('speichert den Verlauf im Spielstand und laedt ihn wieder', () => {
    const storage = new FakeStorage();
    const state = neuesSpiel('DE');
    const punkte = [verlaufPunkt(5, 9, 700, 34), verlaufPunkt(10, 10, 820, 40)];
    expect(speichereSpielstand(storage, state, HUMAN_PLAYER_ID, new Date(2026, 11, 22), punkte)).toBe(true);
    const loaded = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.verlauf).toEqual(punkte);
    }
  });

  it('laedt einen alten Spielstand ohne Verlauf mit leerem Verlauf', () => {
    const storage = new FakeStorage();
    const state = neuesSpiel('FR');
    speichereSpielstand(storage, state, HUMAN_PLAYER_ID);
    const raw = JSON.parse(storage.getItem(SAVE_KEY) as string);
    delete raw.verlauf;
    storage.setItem(SAVE_KEY, JSON.stringify(raw));
    const loaded = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.verlauf).toEqual([]);
      expect(loaded.state.tick).toBe(state.tick);
    }
    // Auch ein kaputter Verlauf im alten Stand verhindert das Laden nicht.
    raw.verlauf = 'kaputt';
    storage.setItem(SAVE_KEY, JSON.stringify(raw));
    const loaded2 = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(loaded2.status).toBe('ok');
    if (loaded2.status === 'ok') expect(loaded2.verlauf).toEqual([]);
  });
});

describe('Diagramm-Skalierung (diagramm.ts)', () => {
  it('liefert ohne Werte einen leeren Pfad', () => {
    const skala = skaliereDiagramm([], {breite: 300, hoehe: 120});
    expect(skala.punkte).toEqual([]);
    expect(skala.pfad).toBe('');
    expect(skala.flaeche).toBe('');
    expect(skala.min).toBe(0);
    expect(skala.max).toBe(1);
  });

  it('skaliert Werte linear: kleiner Wert unten, grosser Wert oben, x nach Tag', () => {
    const skala = skaliereDiagramm(
      [
        {tag: 5, wert: 0},
        {tag: 10, wert: 50},
        {tag: 15, wert: 100},
      ],
      {breite: 300, hoehe: 120, randX: 10, randY: 20, tagMin: 5, tagMax: 15},
    );
    expect(skala.min).toBe(0);
    expect(skala.max).toBe(100);
    expect(skala.oben).toBe(20);
    expect(skala.unten).toBe(100);
    expect(skala.punkte[0]).toMatchObject({tag: 5, x: 10, y: 100});
    expect(skala.punkte[1]).toMatchObject({tag: 10, x: 150, y: 60});
    expect(skala.punkte[2]).toMatchObject({tag: 15, x: 290, y: 20});
    expect(skala.pfad).toBe('M 10 100 L 150 60 L 290 20');
    expect(skala.flaeche.startsWith('M 10 100 L 150 60 L 290 20')).toBe(true);
    expect(skala.flaeche.endsWith('Z')).toBe(true);
  });

  it('bleibt bei einem einzelnen Punkt und bei gleichen Werten endlich (kein NaN)', () => {
    const einzeln = skaliereDiagramm([{tag: 5, wert: 9}], {breite: 240, hoehe: 100, randX: 12, randY: 10});
    expect(einzeln.punkte).toHaveLength(1);
    expect(Number.isFinite(einzeln.punkte[0].x)).toBe(true);
    expect(Number.isFinite(einzeln.punkte[0].y)).toBe(true);
    expect(einzeln.min).toBeLessThan(einzeln.max);
    expect(einzeln.punkte[0].y).toBeGreaterThanOrEqual(einzeln.oben);
    expect(einzeln.punkte[0].y).toBeLessThanOrEqual(einzeln.unten);

    const gleich = skaliereDiagramm(
      [
        {tag: 5, wert: 500},
        {tag: 10, wert: 500},
      ],
      {breite: 300, hoehe: 120},
    );
    expect(gleich.max).toBeGreaterThan(gleich.min);
    for (const punkt of gleich.punkte) {
      expect(Number.isFinite(punkt.x)).toBe(true);
      expect(Number.isFinite(punkt.y)).toBe(true);
      expect(punkt.x).toBeGreaterThanOrEqual(0);
      expect(punkt.x).toBeLessThanOrEqual(300);
      expect(punkt.y).toBeGreaterThanOrEqual(0);
      expect(punkt.y).toBeLessThanOrEqual(120);
    }
    // Gleiche Werte liegen auf derselben Hoehe (Mitte).
    expect(gleich.punkte[0].y).toBe(gleich.punkte[1].y);
    const nullWerte = skaliereDiagramm([{tag: 5, wert: 0}], {breite: 200, hoehe: 80});
    expect(nullWerte.max).toBeGreaterThan(nullWerte.min);
    expect(Number.isFinite(nullWerte.punkte[0].y)).toBe(true);
  });

  it('passt sich an jede Breite an und haelt Punkte im Zeichenbereich', () => {
    const werte = [5, 10, 15, 20, 25].map((tag) => ({tag, wert: tag * 37}));
    for (const breite of [220, 320, 540, 700]) {
      const skala = skaliereDiagramm(werte, {breite, hoehe: 128, tagMin: 1, tagMax: 30});
      expect(skala.breite).toBe(breite);
      for (const punkt of skala.punkte) {
        expect(punkt.x).toBeGreaterThanOrEqual(0);
        expect(punkt.x).toBeLessThanOrEqual(breite);
        expect(punkt.y).toBeGreaterThanOrEqual(0);
        expect(punkt.y).toBeLessThanOrEqual(128);
      }
    }
  });
});

describe('Statistik-Lage (lage.ts)', () => {
  it('liefert Staedte, Truppen je Art, Geld, Einnahmen, Macht, Ruf, Kriege und Tag', () => {
    const state = neuesSpiel('DE');
    const lage = statistikLage(state, 'DE');
    expect(lage).not.toBeNull();
    if (!lage) return;
    expect(lage.tag).toBe(1);
    expect(lage.staedte).toBe(19);
    expect(lage.truppen).toBe(30);
    expect(lage.geld).toBe(600);
    expect(lage.einnahmenProTag).toBeGreaterThan(0);
    expect(lage.macht).toBeGreaterThan(0);
    expect(lage.kriege).toEqual([]);
    expect(lage.erobert).toBe(0);
    expect(lage.verloren).toBe(0);
    expect(lage.ruf).not.toBeNull();
    if (lage.ruf !== null) {
      expect(lage.ruf).toBeGreaterThanOrEqual(0);
      expect(lage.ruf).toBeLessThanOrEqual(100);
    }
  });

  it('zaehlt Truppen je Art und Kriege sowie eroberte und verlorene Staedte', () => {
    const state = neuesSpiel('DE');
    for (const city of Object.values(state.cities)) {
      if (city.ownerId === 'DE') city.units = {};
    }
    const stadt = Object.values(state.cities).find((city) => city.ownerId === 'DE');
    expect(stadt).toBeDefined();
    if (stadt) stadt.units = {infantry: 3, tank: 2, aircraft: 1, battleship: 0};
    expect(truppenJeArt(state, 'DE')).toEqual({infantry: 3, tank: 2, artillery: 0, aircraft: 1, battleship: 0});

    state.relations['DE|FR'] = {
      ...state.relations['DE|FR'],
      status: 'war',
    };
    pushEvent(state, 'capture', 'Deutschland erobert Paris von Frankreich.', {actorId: 'DE', targetId: 'FR', cityId: 'c20'});
    pushEvent(state, 'capture', 'Frankreich erobert Saarbrücken von Deutschland.', {actorId: 'FR', targetId: 'DE', cityId: 'c52'});
    const lage = statistikLage(state, 'DE');
    expect(lage?.kriege.map((gegner) => gegner.id)).toContain('FR');
    expect(lage?.erobert).toBe(1);
    expect(lage?.verloren).toBe(1);
  });
});

describe('Erfolge (erfolge.ts)', () => {
  it('hat genau 12 Erfolge mit eindeutigen IDs und Titeln', () => {
    expect(ERFOLGE).toHaveLength(12);
    expect(new Set(ERFOLG_IDS).size).toBe(12);
    for (const erfolg of ERFOLGE) {
      expect(erfolg.titel.length).toBeGreaterThan(2);
      expect(erfolg.beschreibung.length).toBeGreaterThan(5);
      expect(erfolg.ziel).toBeGreaterThan(0);
    }
  });

  const faelle: {id: ErfolgId; erfuellen: (state: GameState) => void}[] = [
    {
      id: 'erste-eroberung',
      erfuellen: (state) => {
        pushEvent(state, 'capture', 'Deutschland erobert Paris von Frankreich.', {actorId: 'DE', targetId: 'FR'});
      },
    },
    {
      id: 'zehn-staedte',
      erfuellen: (state) => {
        const fremd = Object.values(state.cities).find((city) => city.ownerId !== 'DE');
        if (fremd) fremd.ownerId = 'DE';
      },
    },
    {
      id: 'hauptstadt-stufe-10',
      erfuellen: (state) => {
        state.cities[state.nations.DE.capitalCityId].level = 10;
      },
    },
    {
      id: 'drei-kriege',
      erfuellen: (state) => {
        const gegner = ['FR', 'PL', 'IT'];
        for (const ziel of gegner) {
          pushEvent(state, 'war', `Deutschland erklärt ${ziel} den Krieg.`, {actorId: 'DE', targetId: ziel});
        }
        for (const ziel of gegner) {
          pushEvent(state, 'capture', `Deutschland erobert eine Stadt von ${ziel}.`, {actorId: 'DE', targetId: ziel});
        }
        for (const ziel of gegner) {
          pushEvent(state, 'peace', `Deutschland und ${ziel} schließen Frieden.`, {actorId: 'DE', targetId: ziel});
        }
      },
    },
    {
      id: 'tausend-truppen',
      erfuellen: (state) => {
        const stadt = Object.values(state.cities).find((city) => city.ownerId === 'DE');
        if (stadt) stadt.units.infantry = 1000;
      },
    },
    {
      id: 'flugzeug-gebaut',
      erfuellen: (state) => {
        pushEvent(state, 'build', 'Deutschland stellt 1 Flugzeug in Berlin fertig.', {actorId: 'DE'});
      },
    },
    {
      id: 'frieden-nach-langem-krieg',
      erfuellen: (state) => {
        state.tick = 10;
        pushEvent(state, 'peace', 'Deutschland und Frankreich schließen Frieden.', {actorId: 'DE', targetId: 'FR'});
      },
    },
    {
      id: 'tag-50',
      erfuellen: (state) => {
        state.tick = 49;
      },
    },
    {
      id: 'tag-100',
      erfuellen: (state) => {
        state.tick = 99;
      },
    },
    {
      id: 'volle-kasse',
      erfuellen: (state) => {
        state.nations.DE.money = 1000;
      },
    },
    {
      id: 'erstes-buendnis',
      erfuellen: (state) => {
        pushEvent(state, 'alliance', 'Deutschland und Frankreich schließen ein Bündnis.', {actorId: 'DE', targetId: 'FR'});
      },
    },
    {
      id: 'technik-meister',
      erfuellen: (state) => {
        state.nations.DE.technologies = ['infantry1', 'tank1', 'artillery1'];
      },
    },
  ];

  it('deckt alle 12 Erfolge mit Bedingung ab', () => {
    expect(faelle.map((fall) => fall.id).sort()).toEqual([...ERFOLG_IDS].sort());
  });

  it('jeder Erfolg ist vorher nicht erfuellt und nach der Bedingung erfuellt', () => {
    for (const fall of faelle) {
      const vorher = neuesSpiel('DE');
      expect(erfolgErfuellt(vorher, 'DE', fall.id), `${fall.id} vorher`).toBe(false);
      const nachher = neuesSpiel('DE');
      if (fall.id === 'frieden-nach-langem-krieg') {
        pushEvent(nachher, 'war', 'Deutschland erklärt Frankreich den Krieg.', {actorId: 'DE', targetId: 'FR'});
      }
      fall.erfuellen(nachher);
      expect(erfolgErfuellt(nachher, 'DE', fall.id), `${fall.id} nachher`).toBe(true);
    }
  });

  it('Bedingungen bleiben unterhalb der Schwelle falsch', () => {
    const state = neuesSpiel('DE');
    state.cities[state.nations.DE.capitalCityId].level = 9;
    expect(erfolgErfuellt(state, 'DE', 'hauptstadt-stufe-10')).toBe(false);
    state.nations.DE.money = 999;
    expect(erfolgErfuellt(state, 'DE', 'volle-kasse')).toBe(false);
    state.tick = 48;
    expect(erfolgErfuellt(state, 'DE', 'tag-50')).toBe(false);
    state.nations.DE.technologies = ['a', 'b'];
    expect(erfolgErfuellt(state, 'DE', 'technik-meister')).toBe(false);
    pushEvent(state, 'build', 'Deutschland stellt 1 Panzer in Berlin fertig.', {actorId: 'DE'});
    expect(erfolgErfuellt(state, 'DE', 'flugzeug-gebaut')).toBe(false);
    // Krieg 9 Tage lang, dann Frieden: zaehlt noch nicht als "langer Krieg".
    pushEvent(state, 'war', 'Deutschland erklärt Frankreich den Krieg.', {actorId: 'DE', targetId: 'FR'});
    state.tick = 8;
    pushEvent(state, 'peace', 'Deutschland und Frankreich schließen Frieden.', {actorId: 'DE', targetId: 'FR'});
    expect(erfolgErfuellt(state, 'DE', 'frieden-nach-langem-krieg')).toBe(false);
    // Zwei Kriege gewonnen reichen nicht fuer "3 Kriege gleichzeitig gewonnen".
    for (const ziel of ['FR', 'PL']) {
      pushEvent(state, 'war', `Deutschland erklärt ${ziel} den Krieg.`, {actorId: 'DE', targetId: ziel});
      pushEvent(state, 'capture', `Deutschland erobert eine Stadt von ${ziel}.`, {actorId: 'DE', targetId: ziel});
      pushEvent(state, 'peace', `Deutschland und ${ziel} schließen Frieden.`, {actorId: 'DE', targetId: ziel});
    }
    expect(erfolgErfuellt(state, 'DE', 'drei-kriege')).toBe(false);
  });

  it('schreibt jeden Erfolg nur einmal gut, auch nach Speichern und Laden', () => {
    const state = neuesSpiel('DE');
    state.nations.DE.money = 1000;
    state.tick = 49;
    const neu = pruefeErfolge(state, 'DE');
    expect(neu.map((erfolg) => erfolg.id).sort()).toEqual(['tag-50', 'volle-kasse']);

    const meldungen = state.events.filter(hatErfolgsKennung);
    expect(meldungen).toHaveLength(2);
    expect(meldungen[0].text).toBe(erfolgMeldung({titel: 'Tag 50 erreicht'}));
    expect(meldungen[0].type).toBe('info');
    expect(meldungen[0].actorId).toBe('DE');
    expect(erreichteErfolge(state, 'DE').sort()).toEqual(['tag-50', 'volle-kasse']);
    // Zweiter Aufruf meldet nichts mehr.
    expect(pruefeErfolge(state, 'DE')).toEqual([]);
    expect(state.events.filter(hatErfolgsKennung)).toHaveLength(2);

    // Speichern und laden: Erfolge bleiben erreicht, keine neue Meldung.
    const storage = new FakeStorage();
    speichereSpielstand(storage, state, HUMAN_PLAYER_ID, new Date(), []);
    const loaded = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(pruefeErfolge(loaded.state, 'DE')).toEqual([]);
      expect(erreichteErfolge(loaded.state, 'DE').sort()).toEqual(['tag-50', 'volle-kasse']);
      expect(loaded.state.events.filter(hatErfolgsKennung)).toHaveLength(2);
    }
  });

  it('behaelt Erfolgs-Meldungen beim Speichern, auch wenn viele Ereignisse dazukommen', () => {
    const state = neuesSpiel('DE');
    state.nations.DE.money = 1000;
    pruefeErfolge(state, 'DE');
    for (let i = 0; i < 90; i++) {
      pushEvent(state, 'info', `Normale Meldung ${i}`);
    }
    const storage = new FakeStorage();
    speichereSpielstand(storage, state, HUMAN_PLAYER_ID, new Date(), []);
    const loaded = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.state.events.filter(hatErfolgsKennung)).toHaveLength(1);
      expect(erreichteErfolge(loaded.state, 'DE')).toEqual(['volle-kasse']);
      expect(pruefeErfolge(loaded.state, 'DE')).toEqual([]);
    }
  });

  it('listet alle 12 Erfolge mit erreicht/offen und Fortschritt auf', () => {
    const state = neuesSpiel('DE');
    const vorher = erfolgEintraege(state, 'DE');
    expect(vorher).toHaveLength(12);
    expect(vorher.every((eintrag) => !eintrag.erreicht)).toBe(true);
    expect(vorher.find((eintrag) => eintrag.id === 'zehn-staedte')?.fortschrittText).toBe('19/20');

    state.nations.DE.money = 1000;
    pruefeErfolge(state, 'DE');
    const nachher = erfolgEintraege(state, 'DE');
    const kasse = nachher.find((eintrag) => eintrag.id === 'volle-kasse');
    expect(kasse?.erreicht).toBe(true);
    expect(kasse?.fortschrittText).toBe('1000/1000');
    expect(nachher.filter((eintrag) => eintrag.erreicht)).toHaveLength(1);
    expect(nachher.find((eintrag) => eintrag.id === 'tag-50')?.erreicht).toBe(false);
  });
});
