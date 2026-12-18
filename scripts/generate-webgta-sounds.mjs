// Einmal-Generator für eigene, synthetische Web-GTA-Sounds (keine Fremdaufnahmen).
// Aufrufbeispiel: node scripts/generate-webgta-sounds.mjs
// Benötigt temporär @breezystack/lamejs (z. B. npm i --prefix /tmp/lame @breezystack/lamejs).
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let Mp3Encoder;
try {
  ({ Mp3Encoder } = require('@breezystack/lamejs'));
} catch {
  // Temporäre Installation, z. B. npm i --prefix /tmp/lame @breezystack/lamejs
  ({ Mp3Encoder } = require('/tmp/lame/node_modules/@breezystack/lamejs'));
}

const OUT = new URL('../public/assets/webgta/audio/', import.meta.url).pathname;
const SR = 22050;
const TAU = Math.PI * 2;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function makeBuf(sec) { return new Float32Array(Math.floor(sec * SR)); }
function addTone(buf, t0, dur, freq, gain, type = 'sine', attack = 0.01, release = 0.05, slide = 0) {
  const s = Math.floor(t0 * SR), n = Math.floor(dur * SR);
  let ph = 0;
  for (let i = 0; i < n && s + i < buf.length; i++) {
    if (s + i < 0) continue;
    const t = i / SR, p = t / dur;
    const f = freq * (1 + slide * p);
    ph += TAU * f / SR;
    let w = Math.sin(ph);
    if (type === 'saw') w = 2 * ((ph / TAU) % 1) - 1;
    else if (type === 'tri') w = (2 / Math.PI) * Math.asin(Math.sin(ph));
    else if (type === 'square') w = Math.sin(ph) >= 0 ? 1 : -1;
    let env = 1;
    if (t < attack) env = t / attack;
    else if (t > dur - release) env = Math.max(0, (dur - t) / release);
    buf[s + i] += w * gain * env;
  }
}
function addNoise(buf, t0, dur, gain, r, filter = 'band', f1 = 1000, f2 = 2000, envFn = null) {
  const s = Math.floor(t0 * SR), n = Math.floor(dur * SR);
  let lp = 0, hpPrev = 0, bp = 0;
  const center = (f1 + f2) / 2, q = Math.max(0.5, center / Math.max(20, f2 - f1));
  for (let i = 0; i < n && s + i < buf.length; i++) {
    if (s + i < 0) continue;
    const t = i / SR, p = t / dur;
    const x = r() * 2 - 1;
    let w = x;
    if (filter === 'low') {
      const a = 1 - Math.exp(-TAU * f2 / SR); lp += a * (x - lp); w = lp;
    } else if (filter === 'high') {
      hpPrev += 0.05 * (x - hpPrev); w = x - hpPrev;
    } else {
      lp += (TAU * center / SR) * bp;
      const hp = x - lp - bp / q;
      bp += (TAU * center / SR) * hp;
      w = bp;
    }
    const e = envFn ? envFn(p) : Math.min(1, t / 0.01) * Math.min(1, (dur - t) / 0.04);
    buf[s + i] += w * gain * e;
  }
}
function onePoleLow(buf, cutoff) {
  const a = 1 - Math.exp(-TAU * cutoff / SR); let y = 0;
  for (let i = 0; i < buf.length; i++) { y += a * (buf[i] - y); buf[i] = y; }
}
function normalize(buf, peak = 0.85) {
  let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v));
  if (m < 1e-6) return buf;
  const g = peak / m; for (let i = 0; i < buf.length; i++) buf[i] *= g; return buf;
}
function fadeEnds(buf, sec = 0.04) {
  const n = Math.floor(sec * SR);
  for (let i = 0; i < n; i++) { const e = i / n; buf[i] *= e; buf[buf.length - 1 - i] *= e; }
}
function loopify(buf, sec = 0.08) { fadeEnds(buf, sec); }

// --- speech-like formant babble -------------------------------------------------
function addBabble(buf, t0, dur, basePitch, gain, r, style = 'talk') {
  let t = 0;
  while (t < dur) {
    const syl = style === 'laugh' ? 0.13 + r() * 0.03 : 0.11 + r() * 0.12;
    const len = Math.min(syl, dur - t);
    if (len < 0.04) break;
    const gap = style === 'laugh' ? 0.04 : 0.015 + r() * 0.06;
    const f0 = basePitch * (style === 'laugh' ? 1.2 - (t / dur) * 0.35 : 0.85 + r() * 0.35);
    const v = Math.floor(r() * 4);
    const F = [[620, 1150, 2600], [420, 1900, 2600], [700, 1350, 2500], [500, 950, 2400]][v];
    const s = Math.floor((t0 + t) * SR), n = Math.floor(len * SR);
    let ph = 0, lp = 0, bp = 0, hpPrev = 0;
    for (let i = 0; i < n && s + i < buf.length; i++) {
      if (s + i < 0) continue;
      const x = i / SR, p = x / len;
      let env = Math.sin(Math.PI * clamp(p * 1.05, 0, 1));
      if (style === 'laugh') env = Math.min(1, x / 0.015) * Math.pow(1 - p, 1.4);
      ph += TAU * f0 * (1 + 0.04 * Math.sin(TAU * 5 * x)) / SR;
      const voiced = 0.55 * Math.sin(ph) + 0.25 * (2 * ((ph / TAU) % 1) - 1);
      const noise = (r() * 2 - 1) * (style === 'laugh' ? 0.35 : 0.55);
      const src = voiced + noise;
      let out = 0;
      for (let k = 0; k < 3; k++) {
        const fc = F[k], q = 6 + k * 2;
        lp += (TAU * fc / SR) * bp;
        const hp = src - lp - bp / q;
        bp += (TAU * fc / SR) * hp;
        out += bp * [1, 0.55, 0.25][k];
      }
      hpPrev += 0.03 * (out - hpPrev);
      buf[s + i] += (out * 0.55 + hpPrev * 0.2) * gain * env;
    }
    t += syl + gap;
  }
}
function addCupClink(buf, t0, gain, r) {
  const f = 2200 + r() * 1400;
  addTone(buf, t0, 0.35, f, gain, 'sine', 0.002, 0.33);
  addTone(buf, t0, 0.28, f * 1.51, gain * 0.45, 'sine', 0.002, 0.27);
  addNoise(buf, t0, 0.03, gain * 0.5, r, 'high', 0, 4000);
}
function addBlipLine(buf, t0, dur, freq, gain) { addTone(buf, t0, dur, freq, gain, 'sine', 0.005, 0.03); }

function ofLow(buf, c) { onePoleLow(buf, c); }
function noteHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
function padChord(b, t0, dur, midi, gain, type = 'tri') {
  for (const m of midi) {
    addTone(b, t0, dur, noteHz(m), gain, type, 0.7, 0.9);
    addTone(b, t0, dur, noteHz(m + 12), gain * 0.32, 'sine', 0.9, 0.9);
  }
}
function makeMusic(mode) {
  const b = makeBuf(16), r = rng(mode === 'day' ? 201 : mode === 'night' ? 202 : mode === 'kiez' ? 203 : 204);
  if (mode === 'day') {
    const chords = [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67]];
    chords.forEach((c, i) => padChord(b, i * 4, 4.1, c, 0.085, 'tri'));
    for (let i = 0; i < 32; i++) { const c = chords[Math.floor(i / 8)]; addTone(b, i * 0.5 + 0.03, 0.4, noteHz(c[i % 4] + 12), 0.055, 'sine', 0.03, 0.3); }
  } else if (mode === 'night') {
    const chords = [[45, 48, 52, 55], [41, 45, 48, 52], [43, 47, 50, 55], [40, 43, 47, 50]];
    chords.forEach((c, i) => padChord(b, i * 4, 4.2, c, 0.1, 'sine'));
    for (let i = 0; i < 8; i++) addTone(b, i * 2, 0.5, noteHz(chords[Math.floor(i / 2)][0] - 12), 0.11, 'tri', 0.05, 0.35);
    for (let i = 0; i < 16; i++) { const c = chords[Math.floor(i / 4)]; addTone(b, i + 0.25, 0.9, noteHz(c[(i % 4)] + 12), 0.045, 'sine', 0.2, 0.6); }
  } else if (mode === 'kiez') {
    const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [50, 53, 57, 60], [55, 59, 62, 65]];
    const beat = 0.5;
    for (let i = 0; i < 32; i++) {
      const t = i * beat, c = chords[Math.floor(i / 8) % 4];
      if (i % 2 === 0) addTone(b, t, 0.24, 58, 0.42, 'sine', 0.003, 0.2, -0.45);
      if (i % 8 === 4 || i % 8 === 12) addNoise(b, t, 0.12, 0.14, r, 'band', 1100, 2500);
      if (i % 2 === 0) for (const m of c) addTone(b, t, 0.7, noteHz(m), 0.055, 'tri', 0.03, 0.35);
      addTone(b, t, 0.34, noteHz(c[0] - 24), 0.24, 'saw', 0.01, 0.12);
    }
    onePoleLow(b, 1400);
  } else {
    const chords = [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 69]];
    chords.forEach((c, i) => padChord(b, i * 4, 4.3, c, 0.07, 'sine'));
    const seq = [74, 69, 66, 69, 73, 69, 64, 69, 71, 66, 62, 66, 69, 66, 61, 64];
    seq.forEach((m, i) => addTone(b, i + 0.08, 1.4, noteHz(m), 0.08, 'sine', 0.02, 0.6));
  }
  fadeEnds(b, 0.35); return normalize(b, mode === 'kiez' ? 0.68 : 0.62);
}

const builders = {
  traffic_pass_1() {
    const b = makeBuf(1.8), r = rng(11);
    addNoise(b, 0, 1.8, 0.55, r, 'low', 0, 700, (p) => Math.pow(Math.sin(Math.PI * p), 2.2));
    addTone(b, 0, 1.8, 85, 0.28, 'saw', 0.2, 0.3, 0.8);
    addTone(b, 0.25, 1.3, 180, 0.08, 'sine', 0.25, 0.3, 0.5);
    addNoise(b, 0.2, 1.2, 0.12, r, 'band', 800, 1800, (p) => Math.sin(Math.PI * p));
    return normalize(b, 0.8);
  },
  traffic_pass_2() {
    const b = makeBuf(1.6), r = rng(12);
    addNoise(b, 0, 1.6, 0.5, r, 'low', 0, 950, (p) => Math.pow(Math.sin(Math.PI * p), 2.5));
    addTone(b, 0, 1.6, 58, 0.34, 'saw', 0.15, 0.3, 1.1);
    addNoise(b, 0.1, 0.9, 0.1, r, 'band', 1200, 2500, (p) => Math.sin(Math.PI * p));
    return normalize(b, 0.8);
  },
  construction() {
    const b = makeBuf(4), r = rng(21);
    addTone(b, 0, 4, 55, 0.08, 'saw', 0.1, 0.1, 0);
    for (let t = 0.05; t < 3.9; t += 0.52) {
      const dur = 0.34;
      const s = Math.floor(t * SR), n = Math.floor(dur * SR);
      for (let i = 0; i < n && s + i < b.length; i++) {
        const p = i / SR; const env = Math.min(1, p / 0.004) * Math.min(1, (dur - p) / 0.03);
        b[s + i] += (Math.sin(TAU * 32 * p) * 0.42 + (r() * 2 - 1) * 0.35) * env * 0.5;
      }
      addNoise(b, t, dur, 0.25, r, 'band', 1200, 3200);
      addTone(b, t, dur, 120, 0.15, 'saw', 0.005, 0.03);
    }
    addTone(b, 0.2, 3.6, 420, 0.06, 'saw', 0.2, 0.3, 0.04);
    addNoise(b, 0.2, 3.6, 0.08, r, 'band', 1800, 3800);
    onePoleLow(b, 4200); loopify(b, 0.06); return normalize(b, 0.82);
  },
  pub_music() {
    const b = makeBuf(8), r = rng(31); const beat = 0.5;
    const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    for (let i = 0; i < 16; i++) {
      const t = i * beat; const ch = chords[Math.floor(i / 4) % 4];
      addTone(b, t, 0.42, 110 * Math.pow(2, ((ch[0] - 57) / 12)), 0.45, 'saw', 0.005, 0.1);
      if (i % 2 === 0) addTone(b, t, 0.25, 140, 0.3, 'sine', 0.002, 0.2, -0.5);
      if (i % 4 === 1 || i % 4 === 3) addNoise(b, t, 0.12, 0.18, r, 'band', 1200, 2800);
      for (const n of ch) addTone(b, t, beat * 0.8, 440 * Math.pow(2, ((n - 69) / 12)), 0.07, 'tri', 0.04, 0.25, 0);
    }
    onePoleLow(b, 900); loopify(b, 0.08); return normalize(b, 0.8);
  },
  market() {
    const b = makeBuf(5), r = rng(41);
    addNoise(b, 0, 5, 0.12, r, 'band', 300, 900, () => 1);
    for (let i = 0; i < 9; i++) addBabble(b, r() * 4.2, 0.7 + r() * 0.9, 110 + r() * 130, 0.45, r);
    ofLow(b, 2600); loopify(b, 0.12); return normalize(b, 0.72);
  },
  harbor_crane() {
    const b = makeBuf(4), r = rng(51);
    addTone(b, 0, 4, 50, 0.2, 'saw', 0.1, 0.1, 0);
    addNoise(b, 0, 4, 0.08, r, 'low', 0, 320);
    for (let i = 0; i < 4; i++) { addTone(b, 0.25 + i, 0.16, 780, 0.22, 'square', 0.01, 0.03); addTone(b, 0.25 + i, 0.16, 780, 0.1, 'sine', 0.01, 0.03); }
    for (let i = 0; i < 3; i++) addTone(b, 0.4 + i * 1.3, 0.5, 140, 0.16, 'saw', 0.1, 0.2, -0.2);
    loopify(b, 0.08); return normalize(b, 0.75);
  },
  lagoon_waves() {
    const b = makeBuf(6), r = rng(61);
    addNoise(b, 0, 6, 0.55, r, 'low', 0, 1100, (p) => 0.45 + 0.55 * Math.sin(Math.PI * ((p * 2) % 1)));
    addNoise(b, 0, 6, 0.16, r, 'band', 1800, 4200, (p) => Math.pow(Math.max(0, Math.sin(Math.PI * (((p * 2) + 0.2) % 1))), 3));
    loopify(b, 0.25); return normalize(b, 0.8);
  },
  subway() {
    const b = makeBuf(5), r = rng(71);
    addNoise(b, 0, 5, 0.55, r, 'low', 0, 260, (p) => Math.sin(Math.PI * p));
    addTone(b, 0, 5, 48, 0.28, 'saw', 0.5, 0.5, 0.2);
    for (let t = 0.7; t < 4.4; t += 0.42) { addNoise(b, t, 0.07, 0.3, r, 'band', 500, 1200); addTone(b, t, 0.06, 90, 0.2, 'sine', 0.002, 0.04); }
    addTone(b, 1.8, 0.55, 310, 0.16, 'saw', 0.05, 0.1, 0.03);
    addTone(b, 2.0, 0.55, 370, 0.12, 'saw', 0.05, 0.1, 0.03);
    addNoise(b, 0.5, 4, 0.12, r, 'band', 1200, 2800, (p) => Math.sin(Math.PI * p));
    loopify(b, 0.12); return normalize(b, 0.82);
  },
  aircraft_heli() {
    const b = makeBuf(4), r = rng(81);
    for (let i = 0; i < b.length; i++) {
      const t = i / SR; const chop = 0.5 + 0.5 * Math.sin(TAU * 13 * t);
      const x = r() * 2 - 1; const env = Math.pow(chop, 2.2);
      b[i] += x * 0.5 * env + Math.sin(TAU * 92 * t) * 0.28 * env + Math.sin(TAU * 184 * t) * 0.08;
    }
    addTone(b, 0, 4, 760, 0.05, 'sine', 0.1, 0.1, 0.01);
    addNoise(b, 0, 4, 0.12, r, 'band', 600, 1600);
    loopify(b, 0.08); return normalize(b, 0.8);
  },
  aircraft_plane() {
    const b = makeBuf(5), r = rng(82);
    addNoise(b, 0, 5, 0.6, r, 'band', 300, 2400, (p) => Math.pow(Math.sin(Math.PI * p), 1.8));
    addTone(b, 0, 5, 70, 0.25, 'saw', 1.5, 1.5, 0.15);
    addNoise(b, 0, 5, 0.2, r, 'high', 2500, 5000, (p) => Math.pow(Math.sin(Math.PI * p), 3));
    return normalize(b, 0.8);
  },
  voices_1() { const b = makeBuf(1.5), r = rng(101); addBabble(b, 0.02, 1.4, 165, 1, r); return normalize(b, 0.75); },
  voices_2() { const b = makeBuf(1.3), r = rng(102); addBabble(b, 0.02, 1.2, 115, 1, r); return normalize(b, 0.75); },
  voices_3() { const b = makeBuf(1.7), r = rng(103); addBabble(b, 0.02, 1.55, 205, 1, r); return normalize(b, 0.74); },
  voices_4() { const b = makeBuf(1.4), r = rng(104); addBabble(b, 0.02, 1.28, 140, 1, r); return normalize(b, 0.75); },
  laugh_1() { const b = makeBuf(1.15), r = rng(111); addBabble(b, 0.02, 0.95, 190, 1, r, 'laugh'); return normalize(b, 0.78); },
  laugh_2() { const b = makeBuf(1.1), r = rng(112); addBabble(b, 0.02, 0.9, 135, 1, r, 'laugh'); return normalize(b, 0.78); },
  checkout() {
    const b = makeBuf(0.95), r = rng(121);
    addBlipLine(b, 0.02, 0.12, 1650, 0.45); addBlipLine(b, 0.17, 0.14, 2100, 0.4);
    addNoise(b, 0.38, 0.12, 0.3, r, 'low', 0, 500); addTone(b, 0.38, 0.18, 110, 0.35, 'sine', 0.002, 0.14, -0.4);
    addCupClink(b, 0.58, 0.3, r); addCupClink(b, 0.68, 0.22, r); addNoise(b, 0.5, 0.3, 0.12, r, 'high', 3000, 6000);
    return normalize(b, 0.8);
  },
  door_building_open() {
    const b = makeBuf(0.95), r = rng(131);
    addTone(b, 0.02, 0.62, 160, 0.24, 'saw', 0.08, 0.15, 0.55); addNoise(b, 0.05, 0.6, 0.12, r, 'band', 300, 900);
    addTone(b, 0.7, 0.09, 320, 0.3, 'sine', 0.002, 0.07, -0.4); addNoise(b, 0.7, 0.08, 0.35, r, 'band', 1200, 3000);
    return normalize(b, 0.8);
  },
  door_building_close() {
    const b = makeBuf(0.7), r = rng(132);
    addTone(b, 0.03, 0.5, 190, 0.2, 'saw', 0.05, 0.1, -0.3); addNoise(b, 0.08, 0.35, 0.12, r, 'band', 250, 800);
    addTone(b, 0.45, 0.18, 92, 0.55, 'sine', 0.002, 0.16, -0.4); addNoise(b, 0.45, 0.1, 0.4, r, 'low', 0, 700);
    return normalize(b, 0.85);
  },
  tool_screw() {
    const b = makeBuf(1.3), r = rng(141);
    for (let i = 0; i < 13; i++) { const t = 0.03 + i * 0.085; addNoise(b, t, 0.035, 0.42, r, 'band', 1600, 3600); addTone(b, t, 0.035, 900 + (i % 2) * 240, 0.18, 'square', 0.002, 0.03); }
    addTone(b, 0.02, 1.2, 220, 0.08, 'saw', 0.05, 0.1, 0.1);
    return normalize(b, 0.8);
  },
  tool_impact() {
    const b = makeBuf(1.25), r = rng(142);
    for (let k = 0; k < 3; k++) {
      const t0 = 0.03 + k * 0.38, dur = 0.28;
      const s = Math.floor(t0 * SR), n = Math.floor(dur * SR);
      for (let i = 0; i < n && s + i < b.length; i++) {
        const t = i / SR; const env = Math.min(1, t / 0.008) * Math.min(1, (dur - t) / 0.04);
        const pulse = Math.sin(TAU * 24 * t) > 0 ? 1 : 0.25;
        b[s + i] += (Math.sin(TAU * 180 * t) * 0.4 + (r() * 2 - 1) * 0.35) * env * pulse;
      }
      addNoise(b, t0, dur, 0.26, r, 'band', 1200, 3200);
    }
    return normalize(b, 0.84);
  },
  workshop_motor() {
    const b = makeBuf(4), r = rng(143);
    let ph = 0;
    for (let i = 0; i < b.length; i++) {
      const t = i / SR; const rev = 0.5 + 0.5 * Math.sin(TAU * (t / 4) * 2 - Math.PI / 2);
      ph += TAU * (48 + rev * 55) * (1 + 0.015 * Math.sin(TAU * 6 * t)) / SR;
      const w = 2 * ((ph / TAU) % 1) - 1; const env = 0.55 + 0.45 * rev;
      b[i] += (w * 0.5 + Math.sin(ph * 0.5) * 0.3 + (r() * 2 - 1) * 0.06) * env;
    }
    onePoleLow(b, 800); loopify(b, 0.1); return normalize(b, 0.8);
  },
  cafe_murmur() {
    const b = makeBuf(5), r = rng(151);
    addNoise(b, 0, 5, 0.07, r, 'band', 400, 1200, () => 1);
    for (let i = 0; i < 8; i++) addBabble(b, r() * 4.1, 0.6 + r() * 0.8, 120 + r() * 150, 0.36, r);
    for (let i = 0; i < 4; i++) addCupClink(b, r() * 4.6, 0.16, r);
    addNoise(b, 0.2, 1.2, 0.08, r, 'high', 2500, 5000, (p) => Math.sin(Math.PI * p));
    onePoleLow(b, 3600); loopify(b, 0.12); return normalize(b, 0.68);
  },
  cafe_cups() { const b = makeBuf(0.9), r = rng(152); addCupClink(b, 0.03, 0.6, r); addCupClink(b, 0.24, 0.42, r); addCupClink(b, 0.42, 0.3, r); return normalize(b, 0.8); },
  bar_crowd() {
    const b = makeBuf(5), r = rng(161);
    addNoise(b, 0, 5, 0.08, r, 'low', 0, 380, () => 1);
    for (let i = 0; i < 10; i++) addBabble(b, r() * 4.0, 0.6 + r() * 0.9, 95 + r() * 130, 0.42, r);
    for (let i = 0; i < 5; i++) addCupClink(b, r() * 4.5, 0.14, r);
    onePoleLow(b, 3000); loopify(b, 0.12); return normalize(b, 0.72);
  },
  sprint_burst() {
    const b = makeBuf(0.55), r = rng(171); addNoise(b, 0, 0.5, 0.45, r, 'band', 350, 1400, (p) => Math.sin(Math.PI * p)); addNoise(b, 0.02, 0.4, 0.18, r, 'high', 2500, 5000, (p) => Math.sin(Math.PI * p)); addTone(b, 0, 0.22, 150, 0.08, 'sine', 0.01, 0.15, -0.2); return normalize(b, 0.72);
  },
  jump() { const b = makeBuf(0.38), r = rng(172); addNoise(b, 0, 0.32, 0.55, r, 'band', 350, 1100, (p) => Math.sin(Math.PI * p)); addTone(b, 0, 0.2, 130, 0.12, 'sine', 0.006, 0.15, 0.7); return normalize(b, 0.72); },
  land() { const b = makeBuf(0.36), r = rng(173); addTone(b, 0.01, 0.25, 78, 0.7, 'sine', 0.003, 0.2, -0.45); addNoise(b, 0.01, 0.18, 0.4, r, 'low', 0, 380); addNoise(b, 0.06, 0.14, 0.14, r, 'band', 900, 2200); return normalize(b, 0.82); },
  vault() { const b = makeBuf(0.5), r = rng(174); addNoise(b, 0, 0.42, 0.45, r, 'band', 450, 1600, (p) => Math.sin(Math.PI * p)); addTone(b, 0.03, 0.34, 95, 0.28, 'sine', 0.01, 0.15, 0.35); addNoise(b, 0.3, 0.1, 0.2, r, 'low', 0, 500); return normalize(b, 0.74); },
  crouch() { const b = makeBuf(0.28), r = rng(175); addNoise(b, 0, 0.24, 0.35, r, 'low', 0, 700, (p) => Math.sin(Math.PI * p)); addTone(b, 0.02, 0.18, 120, 0.16, 'sine', 0.01, 0.12, -0.3); return normalize(b, 0.6); },
  weapon_draw() { const b = makeBuf(0.5), r = rng(176); addNoise(b, 0.03, 0.09, 0.4, r, 'band', 1400, 3400); addTone(b, 0.03, 0.08, 720, 0.2, 'square', 0.002, 0.06, -0.2); addNoise(b, 0.2, 0.1, 0.35, r, 'band', 900, 2400); addTone(b, 0.2, 0.1, 520, 0.18, 'square', 0.002, 0.08, 0.2); addNoise(b, 0.05, 0.3, 0.1, r, 'high', 2500, 5000, (p) => Math.sin(Math.PI * p)); return normalize(b, 0.75); },
  phone_vibrate() { const b = makeBuf(0.9); for (let k = 0; k < 3; k++) { for (let i = 0; i < 0.16 * SR; i++) { const t = i / SR; const env = Math.sin(Math.PI * t / 0.16); b[Math.floor((0.03 + k * 0.27) * SR) + i] += Math.sin(TAU * 145 * t) * 0.7 * env * (0.7 + 0.3 * Math.sin(TAU * 28 * t)); } } return normalize(b, 0.78); },
  phone_ring() { const b = makeBuf(2.3); for (let k = 0; k < 2; k++) { const t0 = 0.03 + k * 1.05; for (let i = 0; i < 0.55 * SR; i++) { const t = i / SR; const env = Math.min(1, t / 0.02) * Math.min(1, (0.55 - t) / 0.05); b[Math.floor(t0 * SR) + i] += (Math.sin(TAU * 1320 * t) * 0.45 + Math.sin(TAU * 1660 * t) * 0.35) * env * (0.6 + 0.4 * Math.sin(TAU * 18 * t)); } } return normalize(b, 0.75); },
  medkit() { const b = makeBuf(1.1), r = rng(181); addNoise(b, 0.02, 0.3, 0.22, r, 'band', 1800, 4000, (p) => Math.sin(Math.PI * p)); addNoise(b, 0.36, 0.52, 0.3, r, 'high', 2800, 6000, (p) => Math.sin(Math.PI * p)); addTone(b, 0.86, 0.14, 880, 0.16, 'sine', 0.01, 0.1); addTone(b, 0.86, 0.14, 1320, 0.1, 'sine', 0.01, 0.1); return normalize(b, 0.7); },
  parachute_open() { const b = makeBuf(1.6), r = rng(182); addNoise(b, 0.02, 0.28, 0.65, r, 'low', 0, 600, (p) => Math.pow(Math.sin(Math.PI * p), 0.6)); addNoise(b, 0.22, 1.25, 0.4, r, 'band', 250, 1200, (p) => Math.sin(Math.PI * p)); for (let i = 0; i < 7; i++) addNoise(b, 0.26 + i * 0.13, 0.06, 0.3, r, 'low', 0, 450); addTone(b, 0.02, 0.5, 85, 0.2, 'sine', 0.02, 0.3, -0.2); return normalize(b, 0.82); },
  parachute_land() { const b = makeBuf(0.9), r = rng(183); addTone(b, 0.02, 0.3, 68, 0.65, 'sine', 0.004, 0.24, -0.45); addNoise(b, 0.02, 0.22, 0.38, r, 'low', 0, 400); addNoise(b, 0.2, 0.6, 0.26, r, 'band', 280, 1100, (p) => Math.sin(Math.PI * p)); return normalize(b, 0.8); },
  flat_tire() { const b = makeBuf(1.3), r = rng(184); for (let i = 0; i < b.length; i++) { const t = i / SR; const flap = 0.45 + 0.55 * Math.pow(Math.abs(Math.sin(Math.PI * 7.5 * t)), 0.6); b[i] += (r() * 2 - 1) * 0.35 * flap; } addNoise(b, 0, 1.3, 0.28, r, 'band', 700, 1600, (p) => 0.35 + 0.35 * Math.sin(TAU * 7.5 * p)); addTone(b, 0, 1.3, 58, 0.12, 'saw', 0.05, 0.05, 0); loopify(b, 0.03); return normalize(b, 0.78); },
  music_day() { return makeMusic('day'); },
  music_night() { return makeMusic('night'); },
  music_kiez() { return makeMusic('kiez'); },
  music_quiet() { return makeMusic('quiet'); },
};

function encodeMp3(samples, kbps) {
  const enc = new Mp3Encoder(1, SR, kbps);
  const scale = (x) => clamp(Math.round(x * 32767), -32768, 32767);
  const chunk = 1152 * 8; const parts = []; const pcm = new Int16Array(chunk);
  for (let i = 0; i < samples.length; i += chunk) {
    const n = Math.min(chunk, samples.length - i);
    for (let j = 0; j < n; j++) pcm[j] = scale(samples[i + j]);
    const d = enc.encodeBuffer(pcm.subarray(0, n)); if (d.length) parts.push(Buffer.from(d));
  }
  const end = enc.flush(); if (end.length) parts.push(Buffer.from(end));
  return Buffer.concat(parts);
}

const args = process.argv.slice(2);
const names = args.length ? args : Object.keys(builders);
let total = 0;
for (const name of names) {
  const fn = builders[name];
  if (!fn) { console.error('unknown', name); continue; }
  const buf = fn();
  const music = name.startsWith('music_');
  const bytes = encodeMp3(buf, music ? 32 : 40);
  fs.writeFileSync(`${OUT}${name}.mp3`, bytes);
  total += bytes.length;
  console.log(name, (buf.length / SR).toFixed(2) + 's', (bytes.length / 1024).toFixed(1) + 'KB');
}
console.log('TOTAL', (total / 1024).toFixed(1) + 'KB');
