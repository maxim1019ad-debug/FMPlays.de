// Wasser für die 3D-Welt von "Europa-Krone" (v5.14): tiefenabhängige Farbe (türkis an der Küste,
// dunkler weit draußen), weiche Wellen, Lichtspiegel und Schaumkante am Ufer.
// Alles prozedural im Shader aus Weltkoordinaten: keine Kacheln, keine harten Kanten.
import * as THREE from 'three';
import {EUROPA_MAP} from '../lib/mapData';
import {parsePath} from '../lib/geo';
import {filtereKleineRinge, kartenEinheitZuWelt, weltMasse} from './welt';

/** Größte Küstenentfernung, die in der Abstands-Textur gespeichert wird (Meter). */
export const KUESTEN_ABSTAND_MAX_M = 95;
/** Breite der Abstands-Textur in Pixeln (Weltkoordinaten). */
export const KUESTEN_TEXTUR_BREITE = 768;

export interface KuestenFeld {
  textur: THREE.DataTexture;
  maxMeter: number;
  halbBreite: number;
  halbTiefe: number;
  /** Nur für Tests/Doku: größte gespeicherte Distanz in Metern. */
  breite: number;
  hoehe: number;
}

/**
 * Baut aus den Landesflächen eine weiche Küstenabstands-Karte (0 = Land, 1 = 95 m und mehr).
 * Zweimalige Chamfer-Distanz auf einem Raster; als Datentextur (R-Kanal) für den Wasser-Shader.
 */
export function erstelleKuestenFeld(breitePx = KUESTEN_TEXTUR_BREITE): KuestenFeld | null {
  if (typeof document === 'undefined') return null;
  const masse = weltMasse();
  const breite = Math.max(8, Math.round(breitePx));
  const hoehe = Math.max(8, Math.round((breite * masse.tiefe) / masse.breite));
  const canvas = document.createElement('canvas');
  canvas.width = breite;
  canvas.height = hoehe;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) return null;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, breite, hoehe);
  // Weltkoordinaten (Meter, x rechts, z nach Süden) direkt auf das Raster zeichnen.
  ctx.setTransform(breite / masse.breite, 0, 0, hoehe / masse.tiefe, breite / 2, hoehe / 2);
  ctx.fillStyle = '#ffffff';
  for (const land of EUROPA_MAP.countries) {
    const ringe = parsePath(land.path)
      .filter((ring) => ring.length >= 3)
      .map((ring) => ring.map(([ex, ey]) => kartenEinheitZuWelt(ex, ey)));
    for (const ring of filtereKleineRinge(ringe)) {
      ctx.beginPath();
      for (let i = 0; i < ring.length; i++) {
        if (i === 0) ctx.moveTo(ring[i].x, ring[i].z);
        else ctx.lineTo(ring[i].x, ring[i].z);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  const bild = ctx.getImageData(0, 0, breite, hoehe).data;
  const anz = breite * hoehe;
  const land = new Uint8Array(anz);
  for (let i = 0; i < anz; i++) land[i] = bild[i * 4] > 128 ? 1 : 0;
  const dx = masse.breite / breite;
  const dz = masse.tiefe / hoehe;
  const diag = Math.hypot(dx, dz);
  const gross = KUESTEN_ABSTAND_MAX_M + 20;
  const dist = new Float32Array(anz);
  for (let i = 0; i < anz; i++) dist[i] = land[i] ? 0 : gross;
  const hol = (x: number, y: number): number => (x < 0 || y < 0 || x >= breite || y >= hoehe ? gross : dist[y * breite + x]);
  // Vorwärts: links, oben, oben-links, oben-rechts.
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      let d = dist[y * breite + x];
      if (d === 0) continue;
      d = Math.min(d, hol(x - 1, y) + dx, hol(x, y - 1) + dz, hol(x - 1, y - 1) + diag, hol(x + 1, y - 1) + diag);
      dist[y * breite + x] = d;
    }
  }
  // Rückwärts: rechts, unten, unten-rechts, unten-links.
  for (let y = hoehe - 1; y >= 0; y--) {
    for (let x = breite - 1; x >= 0; x--) {
      let d = dist[y * breite + x];
      if (d === 0) continue;
      d = Math.min(d, hol(x + 1, y) + dx, hol(x, y + 1) + dz, hol(x + 1, y + 1) + diag, hol(x - 1, y + 1) + diag);
      dist[y * breite + x] = d;
    }
  }
  const daten = new Uint8Array(anz * 4);
  for (let i = 0; i < anz; i++) {
    const wert = Math.max(0, Math.min(1, dist[i] / KUESTEN_ABSTAND_MAX_M));
    daten[i * 4] = Math.round(wert * 255);
    daten[i * 4 + 1] = Math.round(wert * 255);
    daten[i * 4 + 2] = Math.round(wert * 255);
    daten[i * 4 + 3] = 255;
  }
  const textur = new THREE.DataTexture(daten, breite, hoehe, THREE.RGBAFormat);
  textur.magFilter = THREE.LinearFilter;
  textur.minFilter = THREE.LinearFilter;
  textur.wrapS = THREE.ClampToEdgeWrapping;
  textur.wrapT = THREE.ClampToEdgeWrapping;
  textur.needsUpdate = true;
  return {textur, maxMeter: KUESTEN_ABSTAND_MAX_M, halbBreite: masse.halbBreite, halbTiefe: masse.halbTiefe, breite, hoehe};
}

const WASSER_VERT = `
varying vec3 vWelt;
varying float vTiefe;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWelt = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vTiefe = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const WASSER_FRAG = `
precision highp float;
uniform float uZeit;
uniform sampler2D uAbstand;
uniform float uKuesteAktiv;
uniform float uMaxMeter;
uniform float uBinnen;
uniform vec2 uHalb;
uniform vec3 uSonne;
uniform vec3 uHimmel;
uniform vec3 uNebel;
uniform float uNebelNah;
uniform float uNebelFern;
// v6.6: Grafikstufe – Wellenaufwand (0 = ruhig, 2,2 = feinste Wellen) und Staerke der Spiegelung.
uniform float uWellen;
uniform float uSpiegel;
varying vec3 vWelt;
varying float vTiefe;

float ekHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ekNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ekHash(i), ekHash(i + vec2(1.0, 0.0)), f.x),
             mix(ekHash(i + vec2(0.0, 1.0)), ekHash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// Wellenhöhe und Neigung aus vier weichen, unterschiedlich gerichteten Wellen.
void ekWellen(vec2 p, float t, out float h, out vec2 g) {
  h = 0.0;
  g = vec2(0.0);
  float ph;
  vec2 d;
  float a;
  float k;
  d = vec2(0.86, 0.52); k = 0.36; a = 0.30; ph = dot(p, d) * k + t * 1.05;
  h += a * sin(ph); g += a * cos(ph) * k * d;
  d = vec2(-0.42, 0.91); k = 0.58; a = 0.17; ph = dot(p, d) * k + t * 1.35;
  h += a * sin(ph); g += a * cos(ph) * k * d;
  float fein = clamp(uWellen, 0.0, 1.0);
  d = vec2(0.95, -0.31); k = 1.12; a = 0.075 * fein; ph = dot(p, d) * k + t * 1.8;
  h += a * sin(ph); g += a * cos(ph) * k * d;
  d = vec2(-0.22, 0.98); k = 2.35; a = 0.028 * fein; ph = dot(p, d) * k + t * 2.5;
  h += a * sin(ph); g += a * cos(ph) * k * d;
  // Hoch und Ultra: zusaetzliche feine Kraeuselwellen (nur wenn uWellen > 1).
  float extra = max(uWellen - 1.0, 0.0);
  if (extra > 0.001) {
    d = vec2(0.64, 0.77); k = 4.3; a = 0.011 * extra; ph = dot(p, d) * k + t * 3.1;
    h += a * sin(ph); g += a * cos(ph) * k * d;
    d = vec2(-0.81, 0.58); k = 6.9; a = 0.006 * extra; ph = dot(p, d) * k + t * 3.7;
    h += a * sin(ph); g += a * cos(ph) * k * d;
  }
}

void main() {
  vec2 p = vWelt.xz;
  float h;
  vec2 g;
  ekWellen(p, uZeit, h, g);
  // Feine, unregelmäßige Kräuselung (kein Muster): kleine Neigung aus weichem Rauschen.
  float nx = ekNoise(p * 0.9 + vec2(uZeit * 0.22, 0.0)) - 0.5;
  float nz = ekNoise(p * 0.9 + vec2(0.0, uZeit * 0.18) + 9.3) - 0.5;
  g += vec2(nx, nz) * (0.04 + 0.08 * clamp(uWellen, 0.0, 1.5));
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(cameraPosition - vWelt);

  float d = 200.0;
  if (uKuesteAktiv > 0.5) {
    vec2 uv = vec2((p.x + uHalb.x) / (2.0 * uHalb.x), (p.y + uHalb.y) / (2.0 * uHalb.y));
    d = texture2D(uAbstand, uv).r * uMaxMeter;
  }

  // v7.1: kräftiges Blau, heller an der Küste (helles Blau am Ufer, sattes Blau draußen).
  vec3 flach = vec3(0.24, 0.62, 0.90);
  vec3 mittel = vec3(0.09, 0.40, 0.80);
  vec3 tief = vec3(0.04, 0.24, 0.62);
  vec3 tiefer = vec3(0.02, 0.15, 0.46);
  vec3 col;
  if (uBinnen > 0.5) {
    col = mix(vec3(0.28, 0.60, 0.88), vec3(0.12, 0.42, 0.78), clamp(0.5 + h * 1.5, 0.0, 1.0));
  } else {
    float dd = d + h * 1.5;
    col = mix(flach, mittel, smoothstep(0.4, 7.0, dd));
    col = mix(col, tief, smoothstep(6.0, 24.0, dd));
    col = mix(col, tiefer, smoothstep(20.0, 70.0, dd));
    col *= 0.94 + h * 0.22;
  }

  // Himmelsspiegelung (Fresnel) und weiches Licht.
  vec3 L = normalize(uSonne);
  float diff = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
  col *= 0.84 + 0.24 * diff;
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  col = mix(col, uHimmel, fres * 0.38 * uSpiegel);

  // Glanz/Sonnenlichtspiegel: schmaler, heller Glitzer plus breiter weicher Schein.
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  float glanz = (pow(nh, 120.0) * 1.35 + pow(nh, 26.0) * 0.16) * uSpiegel;
  col += uSonne * glanz * (uBinnen > 0.5 ? 0.55 : 1.0);

  // Schaumkante an der Küste: weich, bewegt, mit unregelmäßigem Rauschen (keine harten Kanten).
  if (uKuesteAktiv > 0.5) {
    float rausch = ekNoise(p * 0.75 + vec2(uZeit * 0.12, -uZeit * 0.08));
    float rausch2 = ekNoise(p * 1.9 - vec2(uZeit * 0.2, uZeit * 0.1));
    float breite = 0.95 + 0.35 * sin(uZeit * 1.05 + p.x * 0.22 + p.y * 0.17) + rausch * 0.45;
    float ufer = 1.0 - smoothstep(0.1, max(0.5, breite), d + h * 0.65);
    float kante = (1.0 - smoothstep(0.0, 0.34, d)) * 0.65;
    float schaum = clamp(ufer * (0.55 + 0.45 * rausch2) + kante, 0.0, 1.0);
    // Weicher weißer Schaum, leicht türkis getönt.
    col = mix(col, vec3(0.94, 0.985, 0.98), schaum * 0.82);
  }

  // Dunst am Horizont statt harter Kante.
  float nebel = smoothstep(uNebelNah, uNebelFern, vTiefe);
  col = mix(col, uNebel, nebel);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Baut das prozedurale Wasser-Material. `binnen = true` für Flüsse, Seen und Fjorde. */
export function erstelleWasserMaterial(opt: {
  abstand: THREE.Texture;
  kuesteAktiv: boolean;
  halbBreite: number;
  halbTiefe: number;
  maxMeter: number;
  binnen?: boolean;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uZeit: {value: 0},
      uAbstand: {value: opt.abstand},
      uKuesteAktiv: {value: opt.kuesteAktiv ? 1 : 0},
      uMaxMeter: {value: opt.maxMeter},
      uBinnen: {value: opt.binnen ? 1 : 0},
      uHalb: {value: new THREE.Vector2(opt.halbBreite, opt.halbTiefe)},
      uSonne: {value: new THREE.Color('#fff3d8')},
      uHimmel: {value: new THREE.Color('#bfe0f7')},
      uNebel: {value: new THREE.Color('#bfe0f7')},
      uNebelNah: {value: 70},
      uNebelFern: {value: 360},
      uWellen: {value: 1},
      uSpiegel: {value: 1},
    },
    vertexShader: WASSER_VERT,
    fragmentShader: WASSER_FRAG,
    polygonOffset: true,
    polygonOffsetFactor: opt.binnen ? -1 : 2,
    polygonOffsetUnits: opt.binnen ? -1 : 2,
    side: opt.binnen ? THREE.DoubleSide : THREE.FrontSide,
  });
}
