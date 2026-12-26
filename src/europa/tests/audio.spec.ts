import {describe, expect, it} from 'vitest';
import {
  MAX_GLEICHZEITIG,
  MAX_TON_DAUER,
  TON_ARTEN,
  TON_DEFINITIONEN,
  TonBaustein,
  type AudioKontextLike,
  type AudioParamLike,
  type OszillatorLike,
  type VerstaerkerLike,
} from '../audio/toene';
import {
  STANDARD_EFFEKTE,
  STANDARD_LAUTSTAERKE,
  STANDARD_MUSIK,
  TON_SPEICHER_KEY,
  kanalPegel,
  ladeTonEinstellungen,
  normalisiereEffekte,
  normalisiereLautstaerke,
  normalisiereMusik,
  speichereTonEinstellungen,
  type TonEinstellungen,
} from '../audio/einstellungen';
import {neueEreignisseSeit, tonFuerBefehl, tonFuerEreignis, tonFuerEreignisse} from '../audio/ereignisse';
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

class FakeParam implements AudioParamLike {
  value = 0;
  verlauf: {art: string; wert: number; zeit: number}[] = [];
  setValueAtTime(wert: number, zeit: number): void {
    this.value = wert;
    this.verlauf.push({art: 'set', wert, zeit});
  }
  linearRampToValueAtTime(wert: number, zeit: number): void {
    this.value = wert;
    this.verlauf.push({art: 'linear', wert, zeit});
  }
  exponentialRampToValueAtTime(wert: number, zeit: number): void {
    this.value = wert;
    this.verlauf.push({art: 'expo', wert, zeit});
  }
}

class FakeOszillator implements OszillatorLike {
  type = 'sine';
  frequency = new FakeParam();
  onended: (() => void) | null = null;
  gestartet: number | null = null;
  gestopptZiele: number[] = [];
  verbunden: unknown[] = [];
  connect(ziel: unknown): unknown {
    this.verbunden.push(ziel);
    return ziel;
  }
  start(zeit?: number): void {
    this.gestartet = zeit ?? 0;
  }
  stop(zeit?: number): void {
    this.gestopptZiele.push(zeit ?? 0);
  }
  get gestoppt(): number | null {
    return this.gestopptZiele.length > 0 ? this.gestopptZiele[this.gestopptZiele.length - 1] : null;
  }
}

class FakeVerstaerker implements VerstaerkerLike {
  gain = new FakeParam();
  verbunden: unknown[] = [];
  connect(ziel: unknown): unknown {
    this.verbunden.push(ziel);
    return ziel;
  }
}

class FakeAudio implements AudioKontextLike {
  state = 'running';
  currentTime = 0;
  destination = {connect: () => undefined, disconnect: () => undefined};
  oszillatoren: FakeOszillator[] = [];
  verstaerker: FakeVerstaerker[] = [];
  resumeAufrufe = 0;
  suspendAufrufe = 0;
  createOscillator(): OszillatorLike {
    const osz = new FakeOszillator();
    this.oszillatoren.push(osz);
    return osz;
  }
  createGain(): VerstaerkerLike {
    const ver = new FakeVerstaerker();
    this.verstaerker.push(ver);
    return ver;
  }
  resume(): Promise<void> {
    this.resumeAufrufe += 1;
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspendAufrufe += 1;
    this.state = 'suspended';
    return Promise.resolve();
  }
}

function baueBaustein(audio: FakeAudio | null, start = 0): {baustein: TonBaustein; setzeJetzt: (ms: number) => void} {
  let jetzt = start;
  const baustein = new TonBaustein({
    kontext: () => audio,
    jetzt: () => jetzt,
  });
  return {baustein, setzeJetzt: (ms: number) => (jetzt = ms)};
}

describe('Ton-Definitionen', () => {
  it('deckt alle sechzehn Geraeusche ab und jeder Ton bleibt unter 0,6 Sekunden', () => {
    expect(TON_ARTEN).toHaveLength(16);
    for (const art of TON_ARTEN) {
      const def = TON_DEFINITIONEN[art];
      expect(def.art).toBe(art);
      expect(def.noten.length).toBeGreaterThan(0);
      expect(def.dauer).toBeGreaterThan(0);
      expect(def.dauer).toBeLessThan(MAX_TON_DAUER);
      for (const note of def.noten) {
        expect(note.dauer).toBeGreaterThan(0);
        expect(note.start + note.dauer).toBeLessThanOrEqual(def.dauer + 1e-9);
        expect(note.freq).toBeGreaterThan(0);
        if (note.freqEnde !== undefined) expect(note.freqEnde).toBeGreaterThan(0);
        expect(note.pegel).toBeGreaterThan(0);
        expect(note.pegel).toBeLessThanOrEqual(1);
      }
    }
  });

  it('Krieg und Angriff (Trommel) sind tief, Frieden hat zwei freundliche Toene, Tag ist sehr leise', () => {
    const krieg = TON_DEFINITIONEN.krieg;
    const angriff = TON_DEFINITIONEN.angriff;
    const frieden = TON_DEFINITIONEN.frieden;
    expect(Math.max(...krieg.noten.map((n) => n.freq))).toBeLessThan(200);
    expect(Math.max(...angriff.noten.map((n) => n.freq))).toBeLessThan(200);
    // Trommel: zwei Schlaege kurz hintereinander.
    expect(angriff.noten.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...angriff.noten.map((n) => n.start))).toBeGreaterThan(0.1);
    expect(frieden.noten).toHaveLength(2);
    expect(frieden.noten[1].freq).toBeGreaterThan(frieden.noten[0].freq);
    const tag = TON_DEFINITIONEN.tag;
    for (const art of TON_ARTEN) {
      if (art === 'tag') continue;
      expect(tag.noten[0].pegel).toBeLessThan(TON_DEFINITIONEN[art].noten[0].pegel);
    }
    // Das Klick ist das leiseste der normalen Toene.
    expect(TON_DEFINITIONEN.klick.noten[0].pegel).toBeLessThan(TON_DEFINITIONEN.stadt.noten[0].pegel);
  });

  it('Treffer (dumpfer Schlag) und Verlust (zwei absteigende, dunkle Toene) sind kurz und leiser als die Glocke', () => {
    const treffer = TON_DEFINITIONEN.treffer;
    const verlust = TON_DEFINITIONEN.verlust;
    // Treffer: kurzer Schlag mit fallender Tonhoehe.
    expect(treffer.dauer).toBeLessThanOrEqual(0.3);
    expect(treffer.noten[0].freqEnde).toBeLessThan(treffer.noten[0].freq);
    // Verlust: zwei Toene, der zweite tiefer als der erste.
    expect(verlust.noten).toHaveLength(2);
    expect(verlust.noten[1].freq).toBeLessThan(verlust.noten[0].freq);
    expect(verlust.noten[1].start).toBeGreaterThan(0);
    expect(verlust.dauer).toBeGreaterThan(0.3);
    expect(verlust.dauer).toBeLessThan(MAX_TON_DAUER);
    expect(verlust.noten[0].pegel).toBeLessThan(TON_DEFINITIONEN.glocke.noten[0].pegel);
  });

  it('Glocke bei Eroberung und Muenzklirren haben eigene, hohe Toene', () => {
    const glocke = TON_DEFINITIONEN.glocke;
    const muenzen = TON_DEFINITIONEN.muenzen;
    expect(glocke.noten.length).toBeGreaterThanOrEqual(2);
    expect(glocke.noten[0].freq).toBeGreaterThan(400);
    expect(Math.max(...glocke.noten.map((n) => n.freq))).toBeGreaterThan(1000);
    // Glocke klingt laenger als ein Klick, bleibt aber unter 0,6 s.
    expect(glocke.dauer).toBeGreaterThan(0.3);
    expect(glocke.dauer).toBeLessThan(MAX_TON_DAUER);
    expect(muenzen.noten.length).toBeGreaterThanOrEqual(3);
    for (const note of muenzen.noten) expect(note.freq).toBeGreaterThan(1000);
  });
});

describe('Ton-Einstellungen (localStorage)', () => {
  it('Standard: Ton an, Musik aus, Geraeusche an, Lautstaerken mittel (50)', () => {
    const standard = {an: true, musikAn: false, geraeuscheAn: true, musik: 50, effekte: 50};
    expect(ladeTonEinstellungen(null)).toEqual(standard);
    expect(ladeTonEinstellungen(new FakeStorage())).toEqual(standard);
    expect(STANDARD_MUSIK).toBe(50);
    expect(STANDARD_EFFEKTE).toBe(50);
    expect(STANDARD_LAUTSTAERKE).toBe(50);
  });

  it('speichert und laedt alles aus, Musik und Geraeusche', () => {
    const storage = new FakeStorage();
    expect(speichereTonEinstellungen(storage, {an: false, musikAn: true, geraeuscheAn: false, musik: 15, effekte: 35})).toBe(true);
    expect(storage.getItem(TON_SPEICHER_KEY)).toBe('{"an":false,"musikAn":true,"geraeuscheAn":false,"musik":15,"effekte":35}');
    expect(ladeTonEinstellungen(storage)).toEqual({an: false, musikAn: true, geraeuscheAn: false, musik: 15, effekte: 35});
    // Rundlauf mit anderen Werten.
    const einstellungen: TonEinstellungen = {an: true, musikAn: true, geraeuscheAn: true, musik: 40, effekte: 80};
    speichereTonEinstellungen(storage, einstellungen);
    expect(ladeTonEinstellungen(storage)).toEqual(einstellungen);
  });

  it('liest alte Speicherstaende mit nur lautstaerke weiter (Musik aus, Geraeusche an)', () => {
    const storage = new FakeStorage();
    storage.setItem(TON_SPEICHER_KEY, JSON.stringify({an: false, lautstaerke: 35}));
    expect(ladeTonEinstellungen(storage)).toEqual({an: false, musikAn: false, geraeuscheAn: true, musik: 50, effekte: 35});
    storage.setItem(TON_SPEICHER_KEY, JSON.stringify({an: true, lautstaerke: 80}));
    expect(ladeTonEinstellungen(storage)).toEqual({an: true, musikAn: false, geraeuscheAn: true, musik: 50, effekte: 80});
    // Neuer Wert schlaegt alten.
    storage.setItem(TON_SPEICHER_KEY, JSON.stringify({an: true, lautstaerke: 80, musik: 10, effekte: 20}));
    expect(ladeTonEinstellungen(storage)).toEqual({an: true, musikAn: false, geraeuscheAn: true, musik: 10, effekte: 20});
  });

  it('begrenzt Regler auf 0 bis 100 und rundet', () => {
    expect(normalisiereLautstaerke(-20)).toBe(0);
    expect(normalisiereLautstaerke(140)).toBe(100);
    expect(normalisiereLautstaerke(42.6)).toBe(43);
    expect(normalisiereLautstaerke('70')).toBe(70);
    expect(normalisiereLautstaerke('kaputt')).toBe(50);
    expect(normalisiereLautstaerke(undefined)).toBe(50);
    // Musik und Effekte fallen auf 50 zurueck.
    expect(normalisiereMusik('kaputt')).toBe(50);
    expect(normalisiereEffekte(undefined)).toBe(50);
    expect(normalisiereMusik(25.4)).toBe(25);
    expect(normalisiereEffekte(120)).toBe(100);
    const storage = new FakeStorage();
    speichereTonEinstellungen(storage, {an: true, musikAn: true, geraeuscheAn: true, musik: 999, effekte: -5});
    expect(ladeTonEinstellungen(storage)).toEqual({an: true, musikAn: true, geraeuscheAn: true, musik: 100, effekte: 0});
  });

  it('Regler -> wirksame Lautstaerke (0..1), Schalter und "alles aus" beachten', () => {
    const basis = {an: true, musikAn: true, geraeuscheAn: true};
    expect(kanalPegel({...basis, musik: 25, effekte: 60}, 'musik')).toBe(0.25);
    expect(kanalPegel({...basis, musik: 25, effekte: 60}, 'effekte')).toBe(0.6);
    expect(kanalPegel({...basis, musik: 0, effekte: 0}, 'musik')).toBe(0);
    expect(kanalPegel({...basis, musik: 0, effekte: 100}, 'effekte')).toBe(1);
    expect(kanalPegel({...basis, an: false, musik: 100, effekte: 100}, 'musik')).toBe(0);
    expect(kanalPegel({...basis, an: false, musik: 100, effekte: 100}, 'effekte')).toBe(0);
    // Musik-Schalter aus: Musik bleibt still, Geraeusche duerfen klingen.
    expect(kanalPegel({...basis, musikAn: false, musik: 100, effekte: 100}, 'musik')).toBe(0);
    expect(kanalPegel({...basis, musikAn: false, musik: 100, effekte: 100}, 'effekte')).toBe(1);
    // Geraeusche-Schalter aus: Geraeusche still, Musik darf klingen.
    expect(kanalPegel({...basis, geraeuscheAn: false, musik: 100, effekte: 100}, 'musik')).toBe(1);
    expect(kanalPegel({...basis, geraeuscheAn: false, musik: 100, effekte: 100}, 'effekte')).toBe(0);
  });

  it('faellt bei kaputten oder fremden Daten auf den Standard zurueck', () => {
    const storage = new FakeStorage();
    const standard = {an: true, musikAn: false, geraeuscheAn: true, musik: 50, effekte: 50};
    storage.setItem(TON_SPEICHER_KEY, '{kaputt');
    expect(ladeTonEinstellungen(storage)).toEqual(standard);
    storage.setItem(TON_SPEICHER_KEY, '"nur text"');
    expect(ladeTonEinstellungen(storage)).toEqual(standard);
    storage.setItem(TON_SPEICHER_KEY, JSON.stringify({an: 'ja', musikAn: 'ja', geraeuscheAn: 'nein', musik: 'laut', effekte: 'sehr laut'}));
    expect(ladeTonEinstellungen(storage)).toEqual(standard);
    storage.setItem(TON_SPEICHER_KEY, JSON.stringify({an: false}));
    expect(ladeTonEinstellungen(storage)).toEqual({...standard, an: false});
    storage.setItem(TON_SPEICHER_KEY, JSON.stringify({musik: 40}));
    expect(ladeTonEinstellungen(storage)).toEqual({...standard, musik: 40});
  });

  it('kaputter Speicher wirft nicht', () => {
    const kaputt: StorageLike = {
      getItem: () => {
        throw new Error('gesperrt');
      },
      setItem: () => {
        throw new Error('voll');
      },
      removeItem: () => undefined,
    };
    expect(ladeTonEinstellungen(kaputt)).toEqual({an: true, musikAn: false, geraeuscheAn: true, musik: 50, effekte: 50});
    expect(speichereTonEinstellungen(kaputt, {an: true, musikAn: false, geraeuscheAn: true, musik: 50, effekte: 50})).toBe(false);
  });
});

describe('Ton-Baustein (Web Audio ohne DOM)', () => {
  it('erzeugt fuer einen Ton Oszillatoren mit Huellkurve und startet sie', () => {
    const audio = new FakeAudio();
    const {baustein} = baueBaustein(audio);
    expect(baustein.spielen('frieden')).toBe(true);
    expect(audio.oszillatoren).toHaveLength(2);
    expect(audio.verstaerker).toHaveLength(2);
    for (const osz of audio.oszillatoren) {
      expect(osz.gestartet).not.toBeNull();
      expect(osz.gestoppt).not.toBeNull();
      expect(osz.verbunden).toHaveLength(1);
      expect(osz.gestoppt!).toBeLessThanOrEqual(TON_DEFINITIONEN.frieden.dauer + 0.03);
      const huelle = audio.verstaerker[audio.oszillatoren.indexOf(osz)];
      expect(huelle.verbunden).toContain(audio.destination);
      expect(huelle.gain.verlauf[0].art).toBe('set');
      expect(huelle.gain.verlauf[1].art).toBe('linear');
      expect(huelle.gain.verlauf[2].art).toBe('expo');
      expect(huelle.gain.verlauf[1].wert).toBeGreaterThan(0);
    }
  });

  it('Zaehl-Test: Klick erzeugt Geraeusche, bei "aus" wird keiner erzeugt', () => {
    const audio = new FakeAudio();
    const {baustein, setzeJetzt} = baueBaustein(audio);
    for (let i = 0; i < 10; i += 1) {
      // 0,7 s Abstand: die laengste Glocke (0,58 s) ist dann sicher vorbei.
      audio.currentTime = i * 0.7;
      setzeJetzt(i * 700);
      expect(baustein.spielen('klick')).toBe(true);
      expect(baustein.spielen('glocke')).toBe(true);
      expect(baustein.spielen('muenzen')).toBe(true);
    }
    const vorher = audio.oszillatoren.length;
    expect(vorher).toBeGreaterThan(0);
    expect(baustein.gespielteAnzahl()).toBe(30);
    // Ton aus: kein einziger neuer Ton, keine neuen Knoten.
    baustein.setzeAn(false);
    for (let i = 0; i < 10; i += 1) {
      audio.currentTime = 10 + i * 0.7;
      setzeJetzt(10000 + i * 700);
      expect(baustein.spielen('klick')).toBe(false);
      expect(baustein.spielen('angriff')).toBe(false);
    }
    expect(audio.oszillatoren).toHaveLength(vorher);
    expect(audio.verstaerker).toHaveLength(vorher);
    expect(baustein.gespielteAnzahl()).toBe(30);
    // Wieder an und Lautstaerke 0: ebenfalls still.
    baustein.setzeAn(true);
    baustein.setzeLautstaerke(0);
    expect(baustein.spielen('klick')).toBe(false);
    expect(audio.oszillatoren).toHaveLength(vorher);
  });

  it('Lautstaerke skaliert den Pegel: 60 ist leiser als 100 und 0 bleibt still', () => {
    const leise = new FakeAudio();
    const laut = new FakeAudio();
    const a = baueBaustein(leise).baustein;
    const b = baueBaustein(laut).baustein;
    a.setzeLautstaerke(60);
    b.setzeLautstaerke(100);
    a.spielen('krieg');
    b.spielen('krieg');
    const pegelLeise = leise.verstaerker[0].gain.verlauf[1].wert;
    const pegelLaut = laut.verstaerker[0].gain.verlauf[1].wert;
    expect(pegelLeise).toBeGreaterThan(0);
    expect(pegelLeise).toBeLessThan(pegelLaut);
    expect(pegelLeise / pegelLaut).toBeCloseTo(0.6, 5);
  });

  it('spielt nichts, solange der Audio-Kontext gesperrt ist (erste Beruehrung fehlt)', () => {
    const audio = new FakeAudio();
    audio.state = 'suspended';
    const {baustein} = baueBaustein(audio);
    expect(baustein.spielen('klick')).toBe(false);
    expect(audio.oszillatoren).toHaveLength(0);
    expect(baustein.gespielteAnzahl()).toBe(0);
    // Nach dem Entsperren klingt der naechste Ton.
    audio.state = 'running';
    expect(baustein.spielen('klick')).toBe(true);
  });

  it('fehlendes Web Audio fuehrt nicht zum Absturz', () => {
    const {baustein} = baueBaustein(null);
    expect(baustein.spielen('klick')).toBe(false);
    expect(baustein.aktiveAnzahl()).toBe(0);
    const werfend = new TonBaustein({
      kontext: () => {
        throw new Error('kein Audio');
      },
    });
    expect(werfend.spielen('klick')).toBe(false);
  });

  it('derselbe Ton klingt nicht doppelt innerhalb des Mindestabstands', () => {
    const audio = new FakeAudio();
    const {baustein, setzeJetzt} = baueBaustein(audio);
    expect(baustein.spielen('klick')).toBe(true);
    expect(baustein.spielen('klick')).toBe(false);
    expect(audio.oszillatoren).toHaveLength(1);
    setzeJetzt(TON_DEFINITIONEN.klick.mindestabstandMs - 1);
    expect(baustein.spielen('klick')).toBe(false);
    setzeJetzt(TON_DEFINITIONEN.klick.mindestabstandMs);
    // Zeit im Audio-Kontext weiterdrehen, damit der erste Klick nicht mehr "klingt".
    audio.currentTime = 1;
    expect(baustein.spielen('klick')).toBe(true);
    expect(baustein.gespielteAnzahl()).toBe(2);
  });

  it('hoechstens 3 Toene gleichzeitig, auch bei einem Schwall von Ereignissen', () => {
    const audio = new FakeAudio();
    const {baustein, setzeJetzt} = baueBaustein(audio);
    // Alle innerhalb von 10 ms, verschiedene Toene, damit der Mindestabstand nicht greift.
    const arten = ['stadt', 'truppen', 'frieden', 'forschung', 'baustelle', 'krieg'] as const;
    let gespielt = 0;
    for (let i = 0; i < arten.length; i += 1) {
      audio.currentTime = i * 0.01;
      if (baustein.spielen(arten[i])) gespielt += 1;
      expect(baustein.aktiveAnzahl()).toBeLessThanOrEqual(MAX_GLEICHZEITIG);
    }
    expect(gespielt).toBe(MAX_GLEICHZEITIG);
    expect(MAX_GLEICHZEITIG).toBe(3);
    // Nach Ablauf der Toene ist wieder Platz.
    audio.currentTime = 2;
    setzeJetzt(TON_DEFINITIONEN.stadt.mindestabstandMs);
    expect(baustein.aktiveAnzahl()).toBe(0);
    expect(baustein.spielen('stadt')).toBe(true);
  });

  it('100 Ereignisse in einer Sekunde ergeben nie mehr als 3 gleichzeitige Toene', () => {
    const audio = new FakeAudio();
    const {baustein} = baueBaustein(audio);
    const arten = ['stadt', 'truppen', 'frieden', 'forschung', 'baustelle', 'krieg'] as const;
    let maximum = 0;
    for (let i = 0; i < 100; i += 1) {
      audio.currentTime = i * 0.01;
      baustein.spielen(arten[i % arten.length]);
      maximum = Math.max(maximum, baustein.aktiveAnzahl());
    }
    expect(maximum).toBeLessThanOrEqual(3);
  });
});

describe('Ereignis-Zuordnung', () => {
  const event = (teil: Partial<GameEvent>): GameEvent => ({tick: 1, type: 'info', text: '', ...teil});

  it('Befehle: Truppen, Angriff, Krieg, Frieden/Buendnis', () => {
    expect(tonFuerBefehl({type: 'moveUnits', fromCityId: 'a', toCityId: 'b', units: {}})).toBe('truppen');
    expect(tonFuerBefehl({type: 'attackCity', fromCityId: 'a', toCityId: 'b', units: {}})).toBe('angriff');
    expect(tonFuerBefehl({type: 'declareWar', targetNationId: 'FR'})).toBe('krieg');
    expect(tonFuerBefehl({type: 'offerAlliance', targetNationId: 'FR'})).toBe('frieden');
    expect(tonFuerBefehl({type: 'respondAlliance', targetNationId: 'FR', accept: true})).toBe('frieden');
    expect(tonFuerBefehl({type: 'respondAlliance', targetNationId: 'FR', accept: false})).toBeNull();
    expect(tonFuerBefehl({type: 'offerPeace', targetNationId: 'FR', reparationsPct: 0})).toBe('frieden');
    expect(tonFuerBefehl({type: 'respondPeace', targetNationId: 'FR', accept: true})).toBe('frieden');
    expect(tonFuerBefehl({type: 'respondPeace', targetNationId: 'FR', accept: false})).toBeNull();
    expect(tonFuerBefehl({type: 'offerTrade', targetNationId: 'FR'})).toBe('angebot');
    expect(tonFuerBefehl({type: 'respondTrade', targetNationId: 'FR', accept: true})).toBe('frieden');
    expect(tonFuerBefehl({type: 'respondTrade', targetNationId: 'FR', accept: false})).toBeNull();
    expect(tonFuerBefehl({type: 'upgradeCity', cityId: 'a'})).toBe('kauf');
    expect(tonFuerBefehl({type: 'upgradeDefense', cityId: 'a'})).toBe('kauf');
    expect(tonFuerBefehl({type: 'buildUnit', cityId: 'a', unit: 'infantry'})).toBeNull();
    expect(tonFuerBefehl({type: 'startResearch', techId: 'x'})).toBeNull();
  });

  it('Krieg nur, wenn der Spieler beteiligt ist', () => {
    const krieg = event({type: 'war', text: 'Frankreich erklärt Deutschland den Krieg.', actorId: 'FR', targetId: 'DE'});
    expect(tonFuerEreignis(krieg, 'DE')).toBe('krieg');
    expect(tonFuerEreignis(krieg, 'IT')).toBeNull();
    expect(tonFuerEreignis(krieg, null)).toBeNull();
  });

  it('Eroberung klingt als Glocke fuer den Eroberer und als Verlust fuer den Verteidiger (v4.3)', () => {
    const capture = event({type: 'capture', text: 'Deutschland erobert Paris von Frankreich.', actorId: 'DE', targetId: 'FR'});
    expect(tonFuerEreignis(capture, 'DE')).toBe('glocke');
    expect(tonFuerEreignis(capture, 'FR')).toBe('verlust');
    expect(tonFuerEreignis(capture, 'PL')).toBeNull();
  });

  it('Frieden und Buendnis klingen nur beim Abschluss mit dem Spieler', () => {
    const frieden = event({type: 'peace', text: 'Deutschland und Frankreich schließen Frieden.', actorId: 'DE', targetId: 'FR'});
    const angebot = event({type: 'peace', text: 'Deutschland bietet Frankreich Frieden an (Reparationen: 0 % = 0 Geld).', actorId: 'DE', targetId: 'FR'});
    const ablehnung = event({type: 'peace', text: 'Frankreich lehnt das Friedensangebot von Deutschland ab.', actorId: 'FR', targetId: 'DE'});
    expect(tonFuerEreignis(frieden, 'DE')).toBe('frieden');
    expect(tonFuerEreignis(angebot, 'DE')).toBeNull();
    expect(tonFuerEreignis(ablehnung, 'DE')).toBeNull();
    const buendnis = event({type: 'alliance', text: 'Deutschland und Frankreich schließen ein Bündnis.', actorId: 'DE', targetId: 'FR'});
    const buendnisAngebot = event({type: 'alliance', text: 'Deutschland bietet Frankreich ein Bündnis an.', actorId: 'DE', targetId: 'FR'});
    expect(tonFuerEreignis(buendnis, 'FR')).toBe('frieden');
    expect(tonFuerEreignis(buendnisAngebot, 'DE')).toBeNull();
  });

  it('Forschung klingt erst beim Abschluss, nicht beim Start', () => {
    const start = event({type: 'research', text: 'Deutschland startet die Forschung Panzerung (6 Ticks).', actorId: 'DE'});
    const fertig = event({type: 'research', text: 'Deutschland hat Panzerung erforscht.', actorId: 'DE'});
    const fremd = event({type: 'research', text: 'Frankreich hat Panzerung erforscht.', actorId: 'FR'});
    expect(tonFuerEreignis(start, 'DE')).toBeNull();
    expect(tonFuerEreignis(fertig, 'DE')).toBe('forschung');
    expect(tonFuerEreignis(fremd, 'DE')).toBeNull();
  });

  it('Baustelle klingt beim Fertigwerden und Ausbau, nicht beim Auftrag', () => {
    const fertig = event({type: 'build', text: 'Deutschland stellt 1 Infanterie in Berlin fertig.', actorId: 'DE', cityId: 'berlin'});
    const auftrag = event({type: 'build', text: 'Deutschland baut 1 Infanterie in Berlin (2 Ticks Bauzeit).', actorId: 'DE', cityId: 'berlin'});
    const ausbau = event({type: 'build', text: 'Deutschland baut Berlin auf Stufe 2 aus.', actorId: 'DE', cityId: 'berlin'});
    const verteidigung = event({type: 'build', text: 'Deutschland verstärkt die Verteidigung von Berlin auf Stufe 2.', actorId: 'DE', cityId: 'berlin'});
    const fremd = event({type: 'build', text: 'Frankreich stellt 1 Infanterie in Paris fertig.', actorId: 'FR', cityId: 'paris'});
    expect(tonFuerEreignis(fertig, 'DE')).toBe('baustelle');
    expect(tonFuerEreignis(auftrag, 'DE')).toBeNull();
    expect(tonFuerEreignis(ausbau, 'DE')).toBe('baustelle');
    expect(tonFuerEreignis(verteidigung, 'DE')).toBe('baustelle');
    expect(tonFuerEreignis(fremd, 'DE')).toBeNull();
  });

  it('Truppen und Angriff: eigener Aufbruch, eigene Ankunft, Schlachtbeginn', () => {
    const zug = event({type: 'movement', text: 'Deutschland verlegt 2 Infanterie von Berlin nach München.', actorId: 'DE'});
    const angriff = event({type: 'movement', text: 'Deutschland greift Paris (Frankreich) mit 2 Infanterie an.', actorId: 'DE', targetId: 'FR'});
    const schlacht = event({type: 'combat', text: 'Deutschland beginnt die Schlacht um Paris gegen Frankreich (2 Infanterie gegen 1 Infanterie).', actorId: 'DE', targetId: 'FR'});
    const runde = event({type: 'combat', text: 'Schlacht um Paris, Runde 1: Deutschland verliert 0 Einheiten.', actorId: 'DE', targetId: 'FR'});
    const kiAngriff = event({type: 'movement', text: 'Frankreich greift München (Deutschland) mit 2 Infanterie an.', actorId: 'FR', targetId: 'DE'});
    expect(tonFuerEreignis(zug, 'DE')).toBe('truppen');
    expect(tonFuerEreignis(angriff, 'DE')).toBe('angriff');
    expect(tonFuerEreignis(kiAngriff, 'DE')).toBeNull();
    expect(tonFuerEreignis(schlacht, 'DE')).toBe('angriff');
    expect(tonFuerEreignis(runde, 'DE')).toBeNull();
  });

  it('mehrere Ereignisse desselben Typs ergeben nur einen Ton', () => {
    const a = event({type: 'build', text: 'Deutschland stellt 1 Infanterie in Berlin fertig.', actorId: 'DE'});
    const b = event({type: 'build', text: 'Deutschland stellt 1 Panzer in Berlin fertig.', actorId: 'DE'});
    const c = event({type: 'research', text: 'Deutschland hat Panzerung erforscht.', actorId: 'DE'});
    expect(tonFuerEreignisse([a, b, c], 'DE')).toEqual(['baustelle', 'forschung']);
    expect(tonFuerEreignisse([event({type: 'economy', text: 'Geld.'})], 'DE')).toEqual([]);
  });

  it('neue Ereignisse werden auch bei voller Liste gefunden (alte fallen vorne heraus)', () => {
    const liste: GameEvent[] = [];
    for (let i = 0; i < 1000; i += 1) liste.push(event({tick: i, type: 'economy', text: `alt ${i}`}));
    const letztes = liste[liste.length - 1];
    // Neuer Tag: 2 alte Eintraege fallen vorne heraus, 2 neue kommen hinten dazu.
    liste.splice(0, 2);
    liste.push(event({tick: 1000, type: 'build', text: 'Deutschland stellt 1 Infanterie in Berlin fertig.', actorId: 'DE'}));
    const forschung = event({tick: 1000, type: 'research', text: 'Deutschland hat Panzerung erforscht.', actorId: 'DE'});
    liste.push(forschung);
    expect(liste).toHaveLength(1000);
    const neue = neueEreignisseSeit(liste, letztes);
    expect(neue).toEqual([liste[liste.length - 2], forschung]);
    expect(tonFuerEreignisse(neue, 'DE')).toEqual(['baustelle', 'forschung']);
    // Ohne gemerktes Ereignis (erster Tick) zaehlt die ganze Liste.
    expect(neueEreignisseSeit(liste, undefined)).toHaveLength(1000);
    // Gemerktes Ereignis nicht mehr in der Liste: nichts erfinden.
    expect(neueEreignisseSeit(liste, event({tick: 5, text: 'weg'}))).toEqual([]);
  });
});
