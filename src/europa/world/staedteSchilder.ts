// Schilder über den Städten: eine kleine Textur-Atlas mit Name, Flagge und Truppenzahl
// sowie ein Billboard-Material, das immer zur Kamera schaut (ein Zeichenaufruf für alle Schilder).
import * as THREE from 'three';
import type {StadtAnzeige} from './staedteMathe';
import {
  SCHILD_FAKTOR,
  SCHILD_MAX_HOEHE,
  SCHILD_MIN_HOEHE,
  SCHILD_SEITENVERHAELTNIS,
} from './staedteMathe';
import {zeichneFlagge} from './staedteFlaggen';

// Zelle 112 x 48 px: Platz für Flagge, Name, Stufe (oben rechts) und Truppen.
export const ZELLE_BREITE_PX = 112;
export const ZELLE_HOEHE_PX = 48;
export const ATLAS_SPALTEN = 18;
export const ATLAS_ZEILEN = 21;
export const ATLAS_BREITE_PX = 2048;
export const ATLAS_HOEHE_PX = 1024;
export const MAX_STAEDTE = ATLAS_SPALTEN * ATLAS_ZEILEN;

export interface SchildAtlas {
  textur: THREE.CanvasTexture;
  /** Zeichnet die Zelle für den Index neu (nur diese Zelle wird überschrieben). */
  zeichne(index: number, stadt: StadtAnzeige): void;
  /** UV-Ursprung (unten links) der Zelle im Atlas. */
  uvUrsprung(index: number): [number, number];
  texturAktualisieren(): void;
  entfernen(): void;
}

function rundeFlaeche(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function kuerzen(ctx: CanvasRenderingContext2D, text: string, maxBreite: number): string {
  if (ctx.measureText(text).width <= maxBreite) return text;
  let kurz = text;
  while (kurz.length > 1 && ctx.measureText(`${kurz}…`).width > maxBreite) {
    kurz = kurz.slice(0, -1);
  }
  return `${kurz}…`;
}

/** Zeichnet eine Schild-Zelle: dunkler Hintergrund, Flagge links, Name oben, Truppen unten. */
export function zeichneSchildZelle(
  ctx: CanvasRenderingContext2D,
  spalte: number,
  zeile: number,
  stadt: StadtAnzeige,
): void {
  const x0 = spalte * ZELLE_BREITE_PX;
  const y0 = zeile * ZELLE_HOEHE_PX;
  ctx.save();
  ctx.translate(x0, y0);
  ctx.clearRect(0, 0, ZELLE_BREITE_PX, ZELLE_HOEHE_PX);

  const besitzerFarbe = typeof stadt.farbe === 'string' && /^#[0-9a-f]{6}$/i.test(stadt.farbe) ? stadt.farbe : null;

  rundeFlaeche(ctx, 1, 1, ZELLE_BREITE_PX - 2, ZELLE_HOEHE_PX - 2, 7);
  ctx.fillStyle = 'rgba(10, 16, 30, 0.84)';
  ctx.fill();
  // Besitzer: farbiger Rand in der Nationenfarbe (neutral: dünner weißer Rand).
  ctx.lineWidth = besitzerFarbe ? 2 : 1;
  ctx.strokeStyle = besitzerFarbe ?? 'rgba(255, 255, 255, 0.35)';
  ctx.stroke();

  // Flagge als einfache farbige Fläche (18 x 13,5 px, Verhältnis 4:3).
  zeichneFlagge(ctx, stadt.landId, 5, 6, 18, 13.5);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.strokeRect(5, 6, 18, 13.5);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // Stufe oben rechts (z. B. "Stufe 3"); der Name bekommt so viel Platz wie übrig bleibt.
  const stufe = typeof stadt.stufe === 'number' && Number.isFinite(stadt.stufe) ? Math.max(1, Math.round(stadt.stufe)) : null;
  let nameBreite = 66;
  if (stufe !== null) {
    const stufenText = `Stufe ${stufe}`;
    ctx.font = 'bold 10.5px "Segoe UI", Arial, sans-serif';
    const stufenBreite = ctx.measureText(stufenText).width;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffe08a';
    ctx.fillText(stufenText, ZELLE_BREITE_PX - 5, 15);
    ctx.textAlign = 'left';
    nameBreite = Math.max(18, ZELLE_BREITE_PX - 5 - stufenBreite - 3 - 26);
  }
  ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  const name = kuerzen(ctx, String(stadt.name ?? ''), nameBreite);
  ctx.fillText(name, 26, 15);

  if (typeof stadt.truppen === 'number' && Number.isFinite(stadt.truppen)) {
    const anzahl = Math.max(0, Math.round(stadt.truppen));
    ctx.font = '11.5px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#ffe08a';
    const text = `${anzahl} ${anzahl === 1 ? 'Truppe' : 'Truppen'}`;
    ctx.fillText(text, 26, 33);
  }
  ctx.restore();
}

/** Legt die Atlas-Textur an (ein 2048x1024-Canvas, alle Zellen zunächst leer). */
export function erstelleSchildAtlas(): SchildAtlas {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_BREITE_PX;
  canvas.height = ATLAS_HOEHE_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Canvas für Stadt-Schilder nicht verfügbar');
  ctx.clearRect(0, 0, ATLAS_BREITE_PX, ATLAS_HOEHE_PX);

  const textur = new THREE.CanvasTexture(canvas);
  textur.colorSpace = THREE.SRGBColorSpace;
  textur.generateMipmaps = true;
  textur.minFilter = THREE.LinearMipmapLinearFilter;
  textur.magFilter = THREE.LinearFilter;
  textur.wrapS = THREE.ClampToEdgeWrapping;
  textur.wrapT = THREE.ClampToEdgeWrapping;

  return {
    textur,
    zeichne(index: number, stadt: StadtAnzeige): void {
      const spalte = index % ATLAS_SPALTEN;
      const zeile = Math.floor(index / ATLAS_SPALTEN);
      if (zeile >= ATLAS_ZEILEN) return;
      zeichneSchildZelle(ctx, spalte, zeile, stadt);
    },
    uvUrsprung(index: number): [number, number] {
      const spalte = index % ATLAS_SPALTEN;
      const zeile = Math.floor(index / ATLAS_SPALTEN);
      const u = (spalte * ZELLE_BREITE_PX) / ATLAS_BREITE_PX;
      const v = 1 - ((zeile + 1) * ZELLE_HOEHE_PX) / ATLAS_HOEHE_PX;
      return [u, v];
    },
    texturAktualisieren(): void {
      textur.needsUpdate = true;
    },
    entfernen(): void {
      textur.dispose();
    },
  };
}

const SIGN_VERTEX = /* glsl */ `
attribute vec3 iCenter;
attribute vec2 iUv;
varying vec2 vUv;
void main() {
  vec4 mv = modelViewMatrix * vec4(iCenter, 1.0);
  float dist = length(mv.xyz);
  float h = clamp(dist * ${SCHILD_FAKTOR.toFixed(5)}, ${SCHILD_MIN_HOEHE.toFixed(3)}, ${SCHILD_MAX_HOEHE.toFixed(3)});
  float w = h * ${SCHILD_SEITENVERHAELTNIS.toFixed(3)};
  mv.xy += vec2(position.x * w, position.y * h);
  gl_Position = projectionMatrix * mv;
  vUv = iUv + uv * vec2(
    ${(ZELLE_BREITE_PX / ATLAS_BREITE_PX).toFixed(8)},
    ${(ZELLE_HOEHE_PX / ATLAS_HOEHE_PX).toFixed(8)}
  );
}
`;

const SIGN_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uMap, vUv);
  if (c.a < 0.02) discard;
  gl_FragColor = c;
  #include <colorspace_fragment>
}
`;

/** Billboard-Material für alle Schilder (ein Material, eine Textur). */
export function erstelleSchildMaterial(atlas: SchildAtlas): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: {value: atlas.textur},
    },
    vertexShader: SIGN_VERTEX,
    fragmentShader: SIGN_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
}
