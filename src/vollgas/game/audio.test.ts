import { existsSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createVehicleState } from '../sim/physics.ts';
import { getVehicle } from '../sim/vehicles.ts';
import {
  AUDIO_FILES,
  AUDIO_LEVEL,
  AUDIO_LOOP,
  backfireParams,
  clampRate,
  driftLevel,
  engineCutoff,
  engineLayerWeights,
  engineLevel,
  loopRate,
  roadLevel,
  shouldBackfire,
  sirenCutoffFor,
  sirenLevelFor,
  squealLevel,
  VollgasAudio,
  windLevel,
} from './audio.ts';

describe('Audio ohne AudioContext', () => {
  it('crasht nicht, wenn es keinen AudioContext gibt (Node, gesperrter Browser)', () => {
    const audio = new VollgasAudio();
    expect(() => {
      audio.start();
      audio.setMuted(true);
      audio.setMuted(false);
      audio.setPaused(true);
      audio.setPaused(false);
      const spec = getVehicle('rally');
      const state = createVehicleState();
      state.rpm = spec.redline;
      state.speed = 40;
      state.gear = 4;
      state.skid = 0.7;
      audio.update(state, spec, 1, false, 1 / 60);
      audio.update(state, spec, 0, false, 1 / 60);
      audio.update(state, getVehicle('motorcycle'), 1, false, 1 / 60);
      audio.update(state, spec, 0, true, 1 / 60);
    }).not.toThrow();
    const info = audio.debug();
    expect(info.started).toBe(false);
    expect(info.buffersLoaded).toBe(0);
    expect(info.ctxState).toBe('kein Kontext');
    expect(info.muted).toBe(false);
    audio.dispose();
    audio.dispose();
  });
});

describe('Rate-Grenzen', () => {
  it('begrenzt die Wiedergaberate hart auf 0,80 bis 1,25', () => {
    expect(clampRate(0.3)).toBe(0.8);
    expect(clampRate(0.8)).toBe(0.8);
    expect(clampRate(1)).toBe(1);
    expect(clampRate(1.25)).toBe(1.25);
    expect(clampRate(1.9)).toBe(1.25);
    expect(clampRate(Number.NaN)).toBe(1);
  });

  it('rechnet Rate = Drehzahl / Schleifendrehzahl und begrenzt sie', () => {
    expect(loopRate(900, 900)).toBeCloseTo(1, 6);
    expect(loopRate(600, 900)).toBe(0.8); // 0,667 -> 0,80
    expect(loopRate(4000, 3400)).toBeCloseTo(4000 / 3400, 6);
    expect(loopRate(7200, 6000)).toBe(1.2);
    expect(loopRate(9000, 6000)).toBe(1.25);
    expect(loopRate(1300, 1300)).toBeCloseTo(1, 6);
    expect(loopRate(8800, 6200)).toBe(1.25);
    // Schleifendrehzahlen steigen vom Leerlauf zur hohen Schicht.
    expect(AUDIO_LOOP.carLoopRpm.idle).toBeLessThan(AUDIO_LOOP.carLoopRpm.mid);
    expect(AUDIO_LOOP.carLoopRpm.mid).toBeLessThan(AUDIO_LOOP.carLoopRpm.high);
    expect(AUDIO_LOOP.motoLoopRpm.idle).toBeLessThan(AUDIO_LOOP.motoLoopRpm.mid);
    expect(AUDIO_LOOP.motoLoopRpm.mid).toBeLessThan(AUDIO_LOOP.motoLoopRpm.high);
  });
});

describe('Wind-Kurve', () => {
  it('ist bis 80 km/h null und folgt darüber 0,34 * ((v-80)/120)^1,1', () => {
    expect(windLevel(0)).toBe(0);
    expect(windLevel(60)).toBe(0);
    expect(windLevel(80)).toBe(0);
    expect(windLevel(120)).toBeCloseTo(0.34 * Math.pow(40 / 120, 1.1), 6);
    expect(windLevel(120)).toBeCloseTo(0.1015, 3);
    expect(windLevel(160)).toBeCloseTo(0.34 * Math.pow(80 / 120, 1.1), 6);
    expect(windLevel(160)).toBeCloseTo(0.218, 3);
    expect(windLevel(200)).toBeCloseTo(0.34, 6);
    // Über 200 km/h nicht weiter steigen.
    expect(windLevel(260)).toBeCloseTo(0.34, 6);
    // Monoton steigend.
    let prev = -1;
    for (let v = 0; v <= 260; v += 10) {
      const w = windLevel(v);
      expect(w).toBeGreaterThanOrEqual(prev);
      prev = w;
    }
  });
});

describe('Motorschichten', () => {
  it('überblendet Leerlauf, Mitte und hoch equal-power (bis 45 %, ab 50 %, ab 55 %)', () => {
    expect(engineLayerWeights(0)).toEqual({ idle: 1, mid: 0, high: 0 });
    expect(engineLayerWeights(0.3)).toEqual({ idle: 1, mid: 0, high: 0 });
    expect(engineLayerWeights(0.45).idle).toBeCloseTo(1, 6);
    const cross1 = engineLayerWeights(0.475);
    expect(cross1.idle).toBeGreaterThan(0.5);
    expect(cross1.mid).toBeGreaterThan(0.5);
    expect(cross1.high).toBe(0);
    expect(cross1.idle ** 2 + cross1.mid ** 2).toBeCloseTo(1, 6);
    expect(engineLayerWeights(0.5)).toEqual({ idle: 0, mid: 1, high: 0 });
    const cross2 = engineLayerWeights(0.525);
    expect(cross2.mid).toBeGreaterThan(0.5);
    expect(cross2.high).toBeGreaterThan(0.5);
    expect(cross2.idle).toBe(0);
    expect(cross2.mid ** 2 + cross2.high ** 2).toBeCloseTo(1, 6);
    expect(engineLayerWeights(0.55)).toEqual({ idle: 0, mid: 0, high: 1 });
    expect(engineLayerWeights(1)).toEqual({ idle: 0, mid: 0, high: 1 });
    // Leistung bleibt auf der ganzen Spanne gleich.
    for (let x = 0; x <= 1.0001; x += 0.01) {
      const w = engineLayerWeights(x);
      expect(w.idle ** 2 + w.mid ** 2 + w.high ** 2).toBeCloseTo(1, 6);
    }
  });

  it('setzt Motorpegel (0,14 / 0,58 / 0,40) und Tiefpass (6,2 bis 8 kHz / 1,9 kHz)', () => {
    expect(engineLevel(0, 0)).toBeCloseTo(0.14, 6);
    expect(engineLevel(0, 1)).toBeCloseTo(0.4, 6);
    expect(engineLevel(1, 0)).toBeCloseTo(0.58, 6);
    expect(engineLevel(1, 0.8)).toBeCloseTo(0.58, 6);
    expect(engineCutoff(1, 0)).toBeCloseTo(6200, 6);
    expect(engineCutoff(1, 1)).toBeCloseTo(8000, 6);
    expect(engineCutoff(0.5, 0.5)).toBeCloseTo(7100, 6);
    expect(engineCutoff(0, 0)).toBeCloseTo(1900, 6);
    expect(engineCutoff(0, 1)).toBeCloseTo(1900, 6);
  });
});

describe('Fahrgeräusche', () => {
  it('Reifenquietschen: ab 18 % Schlupf, voll ab 55 %, erst ab 10 km/h, max 0,24', () => {
    expect(squealLevel(0.9, 5)).toBe(0);
    expect(squealLevel(0.1, 80)).toBe(0);
    expect(squealLevel(0.18, 80)).toBeCloseTo(0, 6);
    expect(squealLevel(0.55, 80)).toBeCloseTo(0.24, 6);
    expect(squealLevel(1, 80)).toBeCloseTo(0.24, 6);
    expect(squealLevel(0.365, 50)).toBeCloseTo(0.12, 3);
    expect(squealLevel(1, 10)).toBeCloseTo(0.24, 6);
    expect(squealLevel(1, 9.9)).toBe(0);
  });

  it('Drift: ab 40 km/h, max 0,20; Asphalt max 0,08 bei 160 km/h', () => {
    expect(driftLevel(0.9, 39)).toBe(0);
    expect(driftLevel(0.9, 40)).toBeCloseTo(0.2, 6);
    expect(driftLevel(0.2, 80)).toBe(0);
    expect(driftLevel(1, 120)).toBeCloseTo(0.2, 6);
    expect(roadLevel(0)).toBe(0);
    expect(roadLevel(80)).toBeCloseTo(0.04, 6);
    expect(roadLevel(160)).toBeCloseTo(0.08, 6);
    expect(roadLevel(300)).toBeCloseTo(0.08, 6);
    expect(AUDIO_LEVEL.master).toBe(0.34);
    expect(AUDIO_LEVEL.reverb).toBe(0.12);
    expect(AUDIO_LEVEL.city).toBeLessThanOrEqual(0.1);
  });

  it('Knallen: nur bei Lupfer über 55 % Drehzahl, ca. 60 %, 1 bis 3 Pops mit Grenzwerten', () => {
    expect(shouldBackfire(0.9, 0.1, 0.6, 0.59)).toBe(true);
    expect(shouldBackfire(0.9, 0.1, 0.6, 0.61)).toBe(false);
    expect(shouldBackfire(0.9, 0.1, 0.55, 0.1)).toBe(false);
    expect(shouldBackfire(0.4, 0.0, 0.9, 0.1)).toBe(false);
    expect(shouldBackfire(0.9, 0.6, 0.9, 0.1)).toBe(false);
    const lo = backfireParams(0, 0, 0);
    const hi = backfireParams(1, 1, 1);
    expect(lo.count).toBe(1);
    expect(hi.count).toBe(3);
    for (const p of [lo, hi, backfireParams(0.4, 0.5, 0.3)]) {
      expect(p.count).toBeGreaterThanOrEqual(1);
      expect(p.count).toBeLessThanOrEqual(3);
      expect(p.level).toBeGreaterThanOrEqual(0.22);
      expect(p.level).toBeLessThanOrEqual(0.42);
      expect(p.rate).toBeGreaterThanOrEqual(0.85);
      expect(p.rate).toBeLessThanOrEqual(1.15);
    }
  });
});

describe('Polizeisirene (v1.17)', () => {
  it('schwillt beim Näherkommen hörbar an und bleibt auch bei 200 m hörbar', () => {
    const nah = sirenLevelFor(3);
    const mittel = sirenLevelFor(30);
    const fern = sirenLevelFor(200);
    expect(nah).toBeGreaterThan(0.4);
    expect(mittel).toBeGreaterThan(0.32);
    expect(mittel).toBeLessThan(nah);
    expect(fern).toBeGreaterThan(0.08);
    expect(fern).toBeLessThan(mittel);
    expect(sirenLevelFor(239)).toBeGreaterThan(0.07);
    expect(sirenLevelFor(240)).toBe(0);
    expect(sirenLevelFor(500)).toBe(0);
    expect(sirenLevelFor(Number.NaN)).toBe(0);
    // Fern dumpfer, nah klarer.
    expect(sirenCutoffFor(3)).toBeGreaterThan(sirenCutoffFor(200));
    expect(sirenCutoffFor(200)).toBeGreaterThan(900);
    expect(AUDIO_LEVEL.siren).toBeGreaterThanOrEqual(0.4);
  });
});

describe('Audiodateien', () => {
  const dir = new URL('../../../public/vollgas/audio/', import.meta.url).pathname;
  const names: string[] = [];
  for (const set of [AUDIO_FILES.car, AUDIO_FILES.motorcycle]) names.push(set.idle, set.mid, set.high);
  names.push(AUDIO_FILES.shift, ...AUDIO_FILES.popsCar, ...AUDIO_FILES.popsMoto);
  names.push(AUDIO_FILES.squeal, AUDIO_FILES.drift, AUDIO_FILES.peel, AUDIO_FILES.road, AUDIO_FILES.wind, AUDIO_FILES.city);

  it('liegen vollständig lokal, ohne ungenutzte Dateien, zusammen unter 12 MB', () => {
    expect(new Set(names).size).toBe(names.length);
    let total = 0;
    for (const name of names) {
      const file = `${dir}/${name}`;
      expect(existsSync(file), `${name} fehlt`).toBe(true);
      const size = statSync(file).size;
      expect(size).toBeGreaterThan(1000);
      total += size;
    }
    expect(total).toBeLessThan(12 * 1024 * 1024);
    const onDisk = readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort();
    expect(onDisk).toEqual([...names].sort());
    expect(existsSync(`${dir}/credits.md`)).toBe(true);
    // Fade-Fenster der Schleifen liegt im vorgegebenen Bereich 30 bis 50 ms.
    expect(AUDIO_LOOP.fadeMs).toBeGreaterThanOrEqual(30);
    expect(AUDIO_LOOP.fadeMs).toBeLessThanOrEqual(50);
  });
});
