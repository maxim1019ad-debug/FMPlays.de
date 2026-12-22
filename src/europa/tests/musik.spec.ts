import {describe, expect, it} from 'vitest';
import {applyCommand} from '../core/state';
import {createTestGame} from '../core/testFixture';
import {
  KRIEG_TEMPO_FAKTOR,
  KRIEG_TONHOEHE_FAKTOR,
  kriegsLage,
  musikLage,
  musikStueckFuer,
  tempoFaktor,
  tonhoeheFaktor,
  wirksamesTempo,
} from '../audio/lage';
import {
  JINGLES,
  MAX_MUSIK_NOTEN,
  MUSIK_STUECKE,
  MusikBaustein,
  UEBERBLEND_ZEIT,
  midiFreq,
  notenImFenster,
  spieleJingle,
  type MusikStueckDefinition,
} from '../audio/musik';
import {KULISSE_KNOTEN, KulisseBaustein, type KulisseKontextLike, type RauschQuelleLike} from '../audio/kulisse';
import type {AudioKontextLike, AudioParamLike, OszillatorLike, VerstaerkerLike} from '../audio/toene';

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
  gestoppt: number | null = null;
  verbunden: unknown[] = [];
  connect(ziel: unknown): unknown {
    this.verbunden.push(ziel);
    return ziel;
  }
  start(zeit?: number): void {
    this.gestartet = zeit ?? 0;
  }
  stop(zeit?: number): void {
    this.gestoppt = zeit ?? 0;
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
    this.state = 'running';
    return Promise.resolve();
  }
}

class FakeRauschQuelle implements RauschQuelleLike {
  buffer: unknown = null;
  loop = false;
  gestartet: number | null = null;
  gestoppt: number | null = null;
  verbunden: unknown[] = [];
  connect(ziel: unknown): unknown {
    this.verbunden.push(ziel);
    return ziel;
  }
  disconnect(): void {}
  start(zeit?: number): void {
    this.gestartet = zeit ?? 0;
  }
  stop(zeit?: number): void {
    this.gestoppt = zeit ?? 0;
  }
}

class FakeKulisseAudio extends FakeAudio implements KulisseKontextLike {
  quellen: FakeRauschQuelle[] = [];
  pufferAnzahl = 0;
  createBuffer(_kanaele: number, laenge: number, _rate: number): {getChannelData(k: number): Float32Array} {
    this.pufferAnzahl += 1;
    const daten = new Float32Array(laenge);
    return {getChannelData: () => daten};
  }
  createBufferSource(): RauschQuelleLike {
    const quelle = new FakeRauschQuelle();
    this.quellen.push(quelle);
    return quelle;
  }
  createBiquadFilter(): {type: string; frequency: {value: number}; Q: {value: number}; connect(ziel: unknown): unknown; disconnect(): void} {
    return {type: 'lowpass', frequency: {value: 0}, Q: {value: 0}, connect: () => undefined, disconnect: () => {}};
  }
}

describe('Ton-Lage: Lage -> Musikstueck und Kriegsklang', () => {
  it('Laufen/3D ergibt das treibende Stueck, Karte/Planen das ruhige', () => {
    expect(musikStueckFuer('game', false)).toBe('karte');
    expect(musikStueckFuer('view', false)).toBe('karte');
    expect(musikStueckFuer('start', false)).toBe('karte');
    expect(musikStueckFuer('game', true)).toBe('lauf');
    expect(musikStueckFuer('view', true)).toBe('lauf');
  });

  it('Krieg wird erkannt, wenn das eigene Land im Krieg ist', () => {
    const game = createTestGame();
    expect(kriegsLage(game, 'DE')).toBe(false);
    expect(kriegsLage(game, null)).toBe(false);
    expect(kriegsLage(null, 'DE')).toBe(false);
    expect(applyCommand(game, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
    expect(kriegsLage(game, 'DE')).toBe(true);
    // Ein unbeteiligtes Land bleibt im Frieden.
    expect(kriegsLage(game, 'PL')).toBe(false);
  });

  it('im Krieg ist das Tempo etwas hoeher und die Tonhoehe tiefer', () => {
    expect(musikLage(false)).toBe('frieden');
    expect(musikLage(true)).toBe('krieg');
    expect(tempoFaktor('frieden')).toBe(1);
    expect(tempoFaktor('krieg')).toBe(KRIEG_TEMPO_FAKTOR);
    expect(tempoFaktor('krieg')).toBeGreaterThan(1);
    expect(tempoFaktor('krieg')).toBeLessThan(1.3);
    expect(tonhoeheFaktor('frieden')).toBe(1);
    expect(tonhoeheFaktor('krieg')).toBe(KRIEG_TONHOEHE_FAKTOR);
    expect(tonhoeheFaktor('krieg')).toBeLessThan(1);
    expect(wirksamesTempo('karte', 62, 'krieg')).toBeGreaterThan(wirksamesTempo('karte', 62, 'frieden'));
    expect(wirksamesTempo('lauf', 100, 'krieg')).toBeCloseTo(115, 5);
  });
});

describe('Musikstuecke (rein)', () => {
  it('Karte ist ruhiger als Laufen, beide haben Noten in der Schleife', () => {
    const karte = MUSIK_STUECKE.karte;
    const lauf = MUSIK_STUECKE.lauf;
    expect(karte.bpm).toBeLessThan(lauf.bpm);
    expect(karte.noten.length).toBeGreaterThan(0);
    expect(lauf.noten.length).toBeGreaterThan(0);
    for (const def of [karte, lauf] as MusikStueckDefinition[]) {
      for (const note of def.noten) {
        expect(note.startBeat).toBeGreaterThanOrEqual(0);
        expect(note.startBeat).toBeLessThan(def.laengeBeats);
        expect(note.dauerBeats).toBeGreaterThan(0);
        expect(note.freq).toBeGreaterThan(20);
        expect(note.pegel).toBeGreaterThan(0);
        expect(note.pegel).toBeLessThanOrEqual(1);
      }
    }
    // Laufen hat in jedem halben Schlag eine Note, Karte hat nie eine Pause von mehr als 2 Schlaegen.
    for (let beat = 0; beat < 16; beat += 0.5) {
      expect(notenImFenster('lauf', beat, beat + 0.5).length, `lauf Beat ${beat}`).toBeGreaterThan(0);
    }
    for (let beat = 0; beat < 15; beat += 1) {
      expect(notenImFenster('karte', beat, beat + 2).length, `karte Beat ${beat}`).toBeGreaterThan(0);
    }
    // Beide Stuecke haben deutlich mehr Noten als ein einzelner Klick.
    expect(karte.noten.length).toBeGreaterThan(20);
    expect(lauf.noten.length).toBeGreaterThan(60);
  });

  it('Sieg und Niederlage haben kurze eigene Musik (unter 4 s)', () => {
    for (const art of ['sieg', 'niederlage'] as const) {
      const jingle = JINGLES[art];
      expect(jingle.noten.length).toBeGreaterThanOrEqual(4);
      expect(jingle.dauer).toBeGreaterThan(1.5);
      expect(jingle.dauer).toBeLessThan(4);
      for (const note of jingle.noten) {
        expect(note.startBeat + note.dauerBeats).toBeLessThanOrEqual(jingle.dauer + 1e-9);
        expect(note.freq).toBeGreaterThan(20);
      }
    }
    // Sieg steigt, Niederlage faellt.
    expect(JINGLES.sieg.noten[3].freq).toBeGreaterThan(JINGLES.sieg.noten[0].freq);
    expect(JINGLES.niederlage.noten[4].freq).toBeLessThan(JINGLES.niederlage.noten[0].freq);
    expect(midiFreq(69)).toBeCloseTo(440, 5);
  });
});

describe('Musik-Baustein (Web Audio ohne DOM)', () => {
  function baue(audio: FakeAudio | null): MusikBaustein {
    return new MusikBaustein({kontext: () => audio});
  }

  it('startet erst mit laufendem Kontext und Hoerpegel, plant Noten und bleibt beim Knoten-Limit', () => {
    const audio = new FakeAudio();
    const musik = baue(audio);
    // Ohne Pegel oder bei gesperrtem Kontext passiert nichts.
    expect(musik.starte()).toBe(false);
    musik.setzeLautstaerke(0.25);
    audio.state = 'suspended';
    expect(musik.starte()).toBe(false);
    expect(audio.oszillatoren).toHaveLength(0);
    audio.state = 'running';
    expect(musik.starte()).toBe(true);
    expect(musik.istAktiv()).toBe(true);
    expect(musik.aktuellesStueck()).toBe('karte');
    // Musik-Pegel: 0,25 * Meisterpegel 0,7.
    const ausgang = audio.verstaerker[0];
    expect(ausgang.gain.verlauf.some((v) => v.art === 'linear' && Math.abs(v.wert - 0.175) < 1e-9)).toBe(true);
    expect(musik.gespielteNoten()).toBeGreaterThan(0);
    expect(musik.aktiveNoten()).toBeLessThanOrEqual(MAX_MUSIK_NOTEN);

    // 60 Sekunden Musik durchlaufen lassen: nie mehr als 5 Noten gleichzeitig.
    let maximum = 0;
    for (let i = 0; i < 600; i += 1) {
      audio.currentTime = i * 0.1;
      musik.tick();
      maximum = Math.max(maximum, musik.aktiveNoten());
    }
    expect(maximum).toBeLessThanOrEqual(MAX_MUSIK_NOTEN);
    // Feste Knoten: 1 Ausgang + 2 Busse. Dazu je Note genau ein Huell-Verstaerker, keine Reste.
    expect(audio.verstaerker.length).toBe(3 + musik.gespielteNoten());
    expect(audio.oszillatoren.length).toBe(musik.gespielteNoten());
    expect(musik.gespielteNoten()).toBeGreaterThan(50);
  });

  it('wechselt Karte <-> Laufen mit weicher Ueberblendung (kein harter Sprung)', () => {
    const audio = new FakeAudio();
    const musik = baue(audio);
    musik.setzeLautstaerke(0.25);
    musik.starte();
    musik.tick();
    const busse = audio.verstaerker.slice(1, 3);
    expect(musik.setzeStueck('lauf')).toBeUndefined();
    expect(musik.aktuellesStueck()).toBe('lauf');
    expect(musik.wechselAnzahl()).toBe(1);
    // Ein Bus blendet aus (Rampe auf 0.0001), der andere ein (Rampe auf 1), jeweils ueber die Ueberblendzeit.
    const rampen = [...busse[0].gain.verlauf, ...busse[1].gain.verlauf];
    const aus = rampen.find((v) => v.art === 'linear' && v.wert <= 0.0001);
    const ein = rampen.find((v) => v.art === 'linear' && v.wert === 1);
    expect(aus).toBeDefined();
    expect(ein).toBeDefined();
    expect(ein!.zeit - aus!.zeit).toBeLessThanOrEqual(UEBERBLEND_ZEIT + 0.01);
    // Alte Noten werden spaetestens am Ende der Ueberblendung gestoppt.
    expect(audio.oszillatoren[0].gestoppt).not.toBeNull();
    expect(audio.oszillatoren[0].gestoppt!).toBeLessThanOrEqual(UEBERBLEND_ZEIT + 0.1);
    // Hin und zurueck: kein Absturz, Noten laufen weiter.
    const vorher = musik.gespielteNoten();
    for (let i = 0; i < 30; i += 1) {
      audio.currentTime = 1 + i * 0.1;
      musik.tick();
    }
    expect(musik.gespielteNoten()).toBeGreaterThan(vorher);
    musik.setzeStueck('karte');
    expect(musik.wechselAnzahl()).toBe(2);
    expect(musik.aktuellesStueck()).toBe('karte');
  });

  it('im Krieg klingen die Noten tiefer', () => {
    const normal = new FakeAudio();
    const krieg = new FakeAudio();
    const a = baue(normal);
    const b = baue(krieg);
    a.setzeLautstaerke(0.25);
    b.setzeLautstaerke(0.25);
    b.setzeLage('krieg');
    a.starte();
    b.starte();
    const erlaubt = new Set(MUSIK_STUECKE.karte.noten.map((n) => Math.round(n.freq * 100) / 100));
    for (const osz of normal.oszillatoren) {
      const f = osz.frequency.verlauf[0].wert;
      expect([...erlaubt].some((e) => Math.abs(e - f) < 0.02)).toBe(true);
    }
    for (const osz of krieg.oszillatoren) {
      const f = osz.frequency.verlauf[0].wert;
      // Jede Kriegsfrequenz ist eine tiefere Variante einer Stuecknote.
      expect([...erlaubt].some((e) => Math.abs(e * KRIEG_TONHOEHE_FAKTOR - f) < 0.05)).toBe(true);
    }
    expect(krieg.oszillatoren.length).toBeGreaterThan(0);
  });

  it('stoppt sauber (Ton aus) und laesst sich wieder starten', () => {
    const audio = new FakeAudio();
    const musik = baue(audio);
    musik.setzeLautstaerke(0.25);
    musik.starte();
    musik.tick();
    const osz = audio.oszillatoren.length;
    musik.stoppe();
    expect(musik.istAktiv()).toBe(false);
    // Alle klingenden Noten werden kurzfristig gestoppt.
    for (const o of audio.oszillatoren) {
      expect(o.gestoppt).not.toBeNull();
      expect(o.gestoppt!).toBeLessThanOrEqual(0.6);
    }
    // Bei gestoppter Musik plant tick nichts Neues.
    audio.currentTime = 1;
    musik.tick();
    expect(audio.oszillatoren).toHaveLength(osz);
    // Wieder an: startet erneut.
    expect(musik.starte()).toBe(true);
    expect(musik.istAktiv()).toBe(true);
  });

  it('fehlendes Web Audio oder werfender Kontext fuehrt nicht zum Fehler', () => {
    const ohne = baue(null);
    ohne.setzeLautstaerke(0.25);
    expect(ohne.starte()).toBe(false);
    expect(ohne.tick()).toBeUndefined();
    expect(ohne.aktiveNoten()).toBe(0);
    const werfend = new MusikBaustein({
      kontext: () => {
        throw new Error('kein Audio');
      },
    });
    werfend.setzeLautstaerke(0.5);
    expect(werfend.starte()).toBe(false);
    expect(spieleJingle({state: 'suspended'} as AudioKontextLike, 'sieg', 0.25)).toBe(false);
  });

  it('Sieg- und Niederlage-Musik erzeugt kurze, eigene Klaenge', () => {
    const audio = new FakeAudio();
    const vorher = audio.verstaerker.length;
    expect(spieleJingle(audio, 'sieg', 0.25)).toBe(true);
    expect(audio.oszillatoren.length).toBe(JINGLES.sieg.noten.length);
    // Ein Jingle-Verstaerker + je Note ein Verstaerker.
    expect(audio.verstaerker.length - vorher).toBe(JINGLES.sieg.noten.length + 1);
    const letzteEnde = Math.max(...audio.oszillatoren.map((o) => o.gestoppt ?? 0));
    expect(letzteEnde).toBeLessThanOrEqual(JINGLES.sieg.dauer + 0.2);
    // Bei Musik-Regler 0 oder aus bleibt es still.
    const still = new FakeAudio();
    expect(spieleJingle(still, 'niederlage', 0)).toBe(false);
    expect(spieleJingle(still, 'niederlage', -1)).toBe(false);
    expect(still.oszillatoren).toHaveLength(0);
    expect(spieleJingle(still, 'niederlage', 0.25)).toBe(true);
    expect(still.oszillatoren.length).toBe(JINGLES.niederlage.noten.length);
  });
});

describe('Klangkulisse (Wind/Meer beim Laufen)', () => {
  it('erzeugt hoechstens drei Knoten, laeuft nur mit Kontext und stoppt sauber', () => {
    const audio = new FakeKulisseAudio();
    const kulisse = new KulisseBaustein({kontext: () => audio});
    kulisse.setzeAn(true, 0.6);
    expect(kulisse.istAktiv()).toBe(true);
    expect(kulisse.knotenAnzahl()).toBe(KULISSE_KNOTEN);
    expect(audio.pufferAnzahl).toBe(1);
    expect(audio.quellen).toHaveLength(1);
    expect(audio.quellen[0].loop).toBe(true);
    // Nicht mehr Knoten, wenn der Pegel sich aendert oder erneut "an" kommt.
    kulisse.setzeAn(true, 0.3);
    kulisse.setzeAn(true, 0.6);
    expect(audio.pufferAnzahl).toBe(1);
    expect(kulisse.knotenAnzahl()).toBeLessThanOrEqual(3);
    kulisse.setzeAn(false, 0.6);
    expect(kulisse.istAktiv()).toBe(false);
    expect(audio.quellen[0].gestoppt).not.toBeNull();
    // Pegel 0 ist ebenfalls still.
    kulisse.setzeAn(true, 0);
    expect(kulisse.istAktiv()).toBe(false);
  });

  it('bleibt still ohne Web Audio, ohne Rausch-Funktionen oder bei gesperrtem Kontext', () => {
    const audio = new FakeAudio();
    const ohneFunktionen = new KulisseBaustein({kontext: () => audio});
    ohneFunktionen.setzeAn(true, 0.6);
    expect(ohneFunktionen.istAktiv()).toBe(false);
    const gesperrt = new FakeKulisseAudio();
    gesperrt.state = 'suspended';
    const kulisse = new KulisseBaustein({kontext: () => gesperrt});
    kulisse.setzeAn(true, 0.6);
    expect(kulisse.istAktiv()).toBe(false);
    expect(gesperrt.quellen).toHaveLength(0);
    const keine = new KulisseBaustein({kontext: () => null});
    keine.setzeAn(true, 0.6);
    keine.setzeAn(false, 0);
    expect(keine.istAktiv()).toBe(false);
  });
});
