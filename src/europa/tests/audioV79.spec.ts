// Europa-Krone v7.9: Tests fuer Ton, Musik, Einstellungen und neue Geraeusche.
import {describe, expect, it} from 'vitest';
import {
  STANDARD_EFFEKTE,
  STANDARD_GERAUSCHE_AN,
  STANDARD_LAUTSTAERKE,
  STANDARD_MUSIK,
  STANDARD_MUSIK_AN,
  STANDARD_TON_AN,
  TON_SPEICHER_KEY,
  kanalPegel,
  ladeTonEinstellungen,
  speichereTonEinstellungen,
  standardTonEinstellungen,
  type TonEinstellungen,
} from '../audio/einstellungen';
import {MAX_GLEICHZEITIG, TON_ARTEN, TON_DEFINITIONEN, TonBaustein, type AudioKontextLike} from '../audio/toene';
import {tonFuerBefehl, tonFuerEreignis} from '../audio/ereignisse';
import type {StorageLike} from '../game/storage';
import type {GameEvent} from '../core/types';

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

function event(teil: Partial<GameEvent>): GameEvent {
  return {tick: 1, type: 'info', text: '', ...teil};
}

describe('v7.9: Ton-Einstellungen und Musik-Schalter', () => {
  it('Standardwerte: Ton an, Musik aus, Geraeusche an, Lautstaerken mittel', () => {
    expect(standardTonEinstellungen()).toEqual({
      an: true,
      musikAn: false,
      geraeuscheAn: true,
      musik: 50,
      effekte: 50,
    });
    expect(STANDARD_TON_AN).toBe(true);
    expect(STANDARD_MUSIK_AN).toBe(false);
    expect(STANDARD_GERAUSCHE_AN).toBe(true);
    expect(STANDARD_MUSIK).toBe(50);
    expect(STANDARD_EFFEKTE).toBe(50);
    expect(STANDARD_LAUTSTAERKE).toBe(50);
    expect(ladeTonEinstellungen(null)).toEqual(standardTonEinstellungen());
  });

  it('merkt sich Musik-Schalter, Geraeusche-Schalter und beide Regler', () => {
    const storage = new FakeStorage();
    const einstellungen: TonEinstellungen = {an: true, musikAn: true, geraeuscheAn: false, musik: 72, effekte: 33};
    expect(speichereTonEinstellungen(storage, einstellungen)).toBe(true);
    expect(ladeTonEinstellungen(storage)).toEqual(einstellungen);
    const roh = JSON.parse(storage.getItem(TON_SPEICHER_KEY) ?? '{}') as Record<string, unknown>;
    expect(roh).toMatchObject({musikAn: true, geraeuscheAn: false, musik: 72, effekte: 33});
  });

  it('alte Ton-Speicherstaende ohne neue Schalter laden weiter: Musik bleibt aus', () => {
    const storage = new FakeStorage();
    storage.setItem(TON_SPEICHER_KEY, JSON.stringify({an: true, lautstaerke: 35}));
    expect(ladeTonEinstellungen(storage)).toEqual({
      an: true,
      musikAn: false,
      geraeuscheAn: true,
      musik: 50,
      effekte: 35,
    });
    storage.setItem(TON_SPEICHER_KEY, JSON.stringify({an: true, musikAn: true, musik: 60}));
    expect(ladeTonEinstellungen(storage)).toEqual({
      an: true,
      musikAn: true,
      geraeuscheAn: true,
      musik: 60,
      effekte: 50,
    });
  });

  it('Musik bleibt bei Musik-Schalter aus still, Geraeusche bei Geraeusche-Schalter aus', () => {
    const basis: TonEinstellungen = {an: true, musikAn: false, geraeuscheAn: true, musik: 80, effekte: 60};
    expect(kanalPegel(basis, 'musik')).toBe(0);
    expect(kanalPegel(basis, 'effekte')).toBe(0.6);
    expect(kanalPegel({...basis, musikAn: true}, 'musik')).toBe(0.8);
    expect(kanalPegel({...basis, musikAn: true, geraeuscheAn: false}, 'effekte')).toBe(0);
    expect(kanalPegel({...basis, musikAn: true, geraeuscheAn: false}, 'musik')).toBe(0.8);
    expect(kanalPegel({...basis, musikAn: true, an: false}, 'musik')).toBe(0);
  });
});

describe('v7.9: Geraeusche', () => {
  it('Angebot hat zwei aufsteigende Toene, Kauf drei aufsteigende', () => {
    const angebot = TON_DEFINITIONEN.angebot;
    expect(angebot.noten).toHaveLength(2);
    expect(angebot.noten[1].freq).toBeGreaterThan(angebot.noten[0].freq);
    expect(angebot.noten[1].start).toBeGreaterThan(0);
    expect(angebot.dauer).toBeLessThanOrEqual(0.6);
    const kauf = TON_DEFINITIONEN.kauf;
    expect(kauf.noten).toHaveLength(3);
    expect(kauf.noten[1].freq).toBeGreaterThan(kauf.noten[0].freq);
    expect(kauf.noten[2].freq).toBeGreaterThan(kauf.noten[1].freq);
    expect(kauf.noten.map((n) => n.start)).toEqual([...kauf.noten.map((n) => n.start)].sort((a, b) => a - b));
  });

  it('Truppen marschieren klingen als leises Klopfen (zwei dumpfe, kurze Schlaege)', () => {
    const truppen = TON_DEFINITIONEN.truppen;
    expect(truppen.noten).toHaveLength(2);
    for (const note of truppen.noten) {
      expect(note.freq).toBeLessThan(250);
      expect(note.pegel).toBeLessThan(0.3);
      expect(note.freqEnde).toBeLessThan(note.freq);
    }
    expect(truppen.dauer).toBeLessThanOrEqual(0.3);
  });

  it('alle Geraeusche bleiben kurz und leise; hoechstens drei gleichzeitig', () => {
    expect(TON_ARTEN).toContain('angebot');
    expect(TON_ARTEN).toContain('kauf');
    expect(MAX_GLEICHZEITIG).toBe(3);
    for (const art of TON_ARTEN) {
      const def = TON_DEFINITIONEN[art];
      expect(def.dauer).toBeLessThan(0.6);
      expect(def.mindestabstandMs).toBeGreaterThan(0);
      for (const note of def.noten) expect(note.pegel).toBeLessThanOrEqual(0.75);
    }
  });

  it('derselbe Ton wird kurz gedämpft und stapelt sich nicht', () => {
    let jetzt = 0;
    const audio = {
      state: 'running',
      currentTime: 0,
      destination: {connect: () => undefined},
      createOscillator: () => ({
        type: 'sine',
        frequency: {value: 0, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined},
        connect: () => undefined,
        start: () => undefined,
        stop: () => undefined,
        onended: null,
      }),
      createGain: () => ({
        gain: {value: 0, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined},
        connect: () => undefined,
      }),
    } as unknown as AudioKontextLike;
    const baustein = new TonBaustein({kontext: () => audio, jetzt: () => jetzt});
    expect(baustein.spielen('angebot')).toBe(true);
    expect(baustein.spielen('angebot')).toBe(false);
    audio.currentTime = 0.5;
    jetzt = TON_DEFINITIONEN.angebot.mindestabstandMs - 1;
    expect(baustein.spielen('angebot')).toBe(false);
    jetzt = TON_DEFINITIONEN.angebot.mindestabstandMs;
    expect(baustein.spielen('angebot')).toBe(true);
    expect(baustein.gespielteAnzahl()).toBe(2);
  });

  it('Befehle: Krieg, Truppen, Angebot und Kauf loesen den richtigen Ton aus', () => {
    expect(tonFuerBefehl({type: 'declareWar', targetNationId: 'FR'})).toBe('krieg');
    expect(tonFuerBefehl({type: 'moveUnits', fromCityId: 'a', toCityId: 'b', units: {}})).toBe('truppen');
    expect(tonFuerBefehl({type: 'offerTrade', targetNationId: 'FR'})).toBe('angebot');
    expect(tonFuerBefehl({type: 'upgradeCity', cityId: 'a'})).toBe('kauf');
  });

  it('eingehende Angebote klingen mit zwei Toenen, eigene Angebote nicht', () => {
    const handel = event({
      type: 'economy',
      text: 'Polen bietet Deutschland ein Handelsabkommen an: +10 Gold pro Tag für 5 Tage.',
      actorId: 'PL',
      targetId: 'DE',
    });
    const frieden = event({
      type: 'peace',
      text: 'Polen bietet Deutschland Frieden an (Reparationen: 0 % = 0 Geld).',
      actorId: 'PL',
      targetId: 'DE',
    });
    const buendnis = event({
      type: 'alliance',
      text: 'Polen bietet Deutschland ein Bündnis an.',
      actorId: 'PL',
      targetId: 'DE',
    });
    expect(tonFuerEreignis(handel, 'DE')).toBe('angebot');
    expect(tonFuerEreignis(frieden, 'DE')).toBe('angebot');
    expect(tonFuerEreignis(buendnis, 'DE')).toBe('angebot');
    expect(tonFuerEreignis(handel, 'FR')).toBeNull();
    const eigenes = event({
      type: 'peace',
      text: 'Deutschland bietet Frankreich Frieden an (Reparationen: 0 % = 0 Geld).',
      actorId: 'DE',
      targetId: 'FR',
    });
    expect(tonFuerEreignis(eigenes, 'DE')).toBeNull();
    const handelAnnahme = event({
      type: 'economy',
      text: 'Deutschland und Polen schließen ein Handelsabkommen: +10 Gold pro Tag für 5 Tage.',
      actorId: 'DE',
      targetId: 'PL',
    });
    expect(tonFuerEreignis(handelAnnahme, 'DE')).toBe('frieden');
  });

  it('Stadt erobert klingt hell, Stadt verloren tief, Krieg dumpf', () => {
    const erobert = event({type: 'capture', text: 'Deutschland erobert Paris von Frankreich.', actorId: 'DE', targetId: 'FR'});
    const verloren = event({type: 'capture', text: 'Frankreich erobert Berlin von Deutschland.', actorId: 'FR', targetId: 'DE'});
    const krieg = event({type: 'war', text: 'Frankreich erklärt Deutschland den Krieg.', actorId: 'FR', targetId: 'DE'});
    expect(tonFuerEreignis(erobert, 'DE')).toBe('glocke');
    expect(tonFuerEreignis(verloren, 'DE')).toBe('verlust');
    expect(tonFuerEreignis(krieg, 'DE')).toBe('krieg');
    expect(Math.max(...TON_DEFINITIONEN.glocke.noten.map((n) => n.freq))).toBeGreaterThan(
      Math.max(...TON_DEFINITIONEN.verlust.noten.map((n) => n.freq)),
    );
    expect(Math.max(...TON_DEFINITIONEN.krieg.noten.map((n) => n.freq))).toBeLessThan(200);
  });
});
