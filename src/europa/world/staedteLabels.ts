// Stadtschilder der 3D-Welt von "Europa-Krone" (v4.1): alle Namen in EINEM Bildspeicher
// (2048 x 1024) und als EIN zusammengelegtes Flächennetz (ein Zeichenaufruf für alle Städte).
// Die Schilder haben feste Bildschirmgrößen (Höhe 24 px, Schrift 14 px fett, weißer Punkt 9 px)
// und werden nach Wichtigkeit gesetzt; wer überlappt, wird ausgeblendet.
// v4.1: je Stadt eine zweite Fassung mit Farbpunkt und Truppenzahl in Klammern (Kartenansicht);
// dazu ein kleiner Text-Bildspeicher für Baustellen-Schilder ("noch 3 Tage").
import * as THREE from 'three';

/** Höhe eines Schilds auf dem Bildschirm in Pixeln (20 bis 26). */
export const LABEL_HOEHE_PX = 24;
/** Schriftgröße auf dem Bildschirm in Pixeln (13 bis 16, fett). */
export const LABEL_SCHRIFT_PX = 13;
/** Durchmesser des weißen Punktes auf dem Bildschirm in Pixeln (8 bis 10). */
export const LABEL_PUNKT_PX = 9;
/** Trefferfläche rund um den Punkt: 22 px Radius = 44 px Durchmesser. */
export const LABEL_TREFFER_PX = 22;
/** Textur-Pixel je Bildschirm-Pixel (1,5-fach für scharfe Schrift). */
export const LABEL_SKALA = 1.5;
/** v5.7: größerer Bildspeicher, damit alle 327 Städte (plus Truppenzahl-Fassung) Platz haben. */
export const LABEL_ATLAS_BREITE = 4096;
export const LABEL_ATLAS_HOEHE = 1536;
/** Höchstens so viele Schilder gleichzeitig (der Rest wird ausgeblendet). */
export const LABEL_MAX = 40;
/** Im Laufmodus nur Städte bis zu diesem Abstand (Meter). */
export const LABEL_FUSS_ABSTAND = 30;
/** In der Kartenansicht: unter diesem Zoom nur Hauptstädte. */
export const LABEL_FERN_ZOOM = 1.6;
/** In der Kartenansicht höchstens so viele Schilder. */
export const LABEL_KARTE_MAX = 70;

export interface LabelEintrag {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  linksPx: number;
  rechtsPx: number;
  hoehePx: number;
}

export interface LabelAtlas {
  textur: THREE.CanvasTexture;
  /** UV-Ecken und Größe je Stadtindex (Bildschirm-Pixel relativ zum Punkt). */
  eintraege: LabelEintrag[];
  /** v4.1: Fassung mit Farbpunkt und Truppenzahl in Klammern (Karte), null wenn ohne Truppen. */
  eintraegeTruppen: (LabelEintrag | null)[];
  /** Anzahl der Schilder, die Platz im Atlas gefunden haben. */
  anzahl: number;
  entfernen(): void;
}

/** Wichtigkeit eines Schilds: Hauptstädte zuerst, dann nach Einwohnerzahl. */
export function labelWichtigkeit(capital: boolean, einwohner: number): number {
  const pop = Number.isFinite(einwohner) ? Math.max(0, einwohner) : 0;
  return (capital ? 1e9 : 0) + pop;
}

/** Aus der Ferne (Karte ganz raus) nur Hauptstädte zeigen. */
export function nurHauptstaedte(karteAktiv: boolean, kartenZoom: number): boolean {
  return karteAktiv && !(kartenZoom >= LABEL_FERN_ZOOM);
}

export interface LabelKandidat {
  index: number;
  /** Bildschirmposition des weißen Punktes (Pixel). */
  x: number;
  y: number;
  /** Ausdehnung des Schilds um den Punkt (Pixel). */
  links: number;
  rechts: number;
  hoehe: number;
  wichtigkeit: number;
  /** v4.1: true = Fassung mit Truppenzahl (Karte, nur wenn Platz ist). */
  truppen?: boolean;
}

export interface LabelFlaeche {
  links: number;
  rechts: number;
  oben: number;
  unten: number;
}

/**
 * Wählt die sichtbaren Schilder: wichtigste zuerst, wer außerhalb der Fläche liegt oder ein
 * schon gesetztes Schild überlappt, wird ausgeblendet. Gibt die Stadtindizes zurück.
 * `belegte` (optional): bereits belegte Flächen (z. B. aus einem ersten Durchgang mit Truppenzahl);
 * die gewählten Flächen werden dort angehängt, damit ein zweiter Durchgang sie meidet.
 * `bevorzugt` (optional, v4.3): diese Stadtindizes kommen zuerst dran (z. B. das blinkende Schild
 * einer Stadt im Gefecht), damit es nicht von einem anderen Schild verdraengt wird.
 * `versatz` (optional, v5.7): erhält je sichtbarem Schild die senkrechte Verschiebung in Pixeln
 * (0 oder nach oben), damit dicht beieinanderliegende Städte (Kiel/Lübeck) beide lesbar bleiben.
 */
export function waehleSichtbareLabels(
  kandidaten: readonly LabelKandidat[],
  flaeche: LabelFlaeche,
  maxAnzahl: number = LABEL_MAX,
  belegte?: LabelFlaeche[],
  bevorzugt?: ReadonlySet<number>,
  versatz?: Map<number, number>,
): number[] {
  const rang = (k: LabelKandidat): number => (bevorzugt?.has(k.index) ? 1 : 0);
  const sortiert = kandidaten.slice().sort((a, b) => rang(b) - rang(a) || b.wichtigkeit - a.wichtigkeit);
  const gesetzt: {l: number; r: number; o: number; u: number}[] = [];
  if (belegte) {
    for (const f of belegte) gesetzt.push({l: f.links, r: f.rechts, o: f.oben, u: f.unten});
  }
  const start = gesetzt.length;
  const sichtbar: number[] = [];
  const rand = 1;
  for (const k of sortiert) {
    if (sichtbar.length >= maxAnzahl) break;
    const l = k.x + k.links;
    const r = k.x + k.rechts;
    // v5.8: erst am Anker, dann höchstens EINE Schildhöhe nach oben (nie nach unten über den Boden),
    // damit die Schilder am Boden hängen und nicht über dem Horizont schweben (v5.7-Problem Lübeck).
    // Nur wenn der Aufrufer einen Versatz möchte (versatz übergeben); sonst gilt die strenge Regel
    // "wer überlappt, wird ausgeblendet" (z. B. für die breite Fassung mit Truppenzahl).
    let dy = 0;
    let o = 0;
    let u = 0;
    let passt = false;
    const schritt = k.hoehe + 8;
    // v5.12: an der Küste (Kiel, Lübeck, Rostock) dürfen Schilder bis zu ZWEI Stufen nach oben rücken,
    // damit kein lesbares Schild ausfällt und nichts überlappt.
    const versuche = versatz ? [0, -schritt, -2 * schritt] : [0];
    for (const versuch of versuche) {
      o = k.y + versuch - k.hoehe / 2;
      u = k.y + versuch + k.hoehe / 2;
      if (l < flaeche.links || r > flaeche.rechts || o < flaeche.oben || u > flaeche.unten) continue;
      let ueberlappt = false;
      for (const g of gesetzt) {
        if (l - rand < g.r && r + rand > g.l && o - rand < g.u && u + rand > g.o) {
          ueberlappt = true;
          break;
        }
      }
      if (!ueberlappt) {
        passt = true;
        dy = versuch;
        break;
      }
    }
    if (!passt) continue;
    gesetzt.push({l, r, o, u});
    versatz?.set(k.index, dy);
    sichtbar.push(k.index);
  }
  if (belegte) {
    for (let i = start; i < gesetzt.length; i++) {
      const g = gesetzt[i];
      belegte.push({links: g.l, rechts: g.r, oben: g.o, unten: g.u});
    }
  }
  return sichtbar;
}

export interface LabelStadt {
  name: string;
  farbe: string | null;
  capital: boolean;
  /** v4.1: Truppenzahl in Klammern, z. B. "(6)"; fehlt = keine zweite Fassung. */
  klammer?: string | null;
}

function rundeFlaeche(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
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

function istHex(farbe: string | null | undefined): farbe is string {
  return typeof farbe === 'string' && /^#[0-9a-f]{6}$/i.test(farbe);
}

const LABEL_FONT = `700 ${Math.round(LABEL_SCHRIFT_PX * LABEL_SKALA)}px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif`;
const LABEL_LEER: LabelEintrag = {u0: 0, v0: 0, u1: 0, v1: 0, linksPx: 0, rechtsPx: 0, hoehePx: LABEL_HOEHE_PX};

function atlasTextur(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const textur = new THREE.CanvasTexture(canvas);
  // Roh (ohne Farbraum-Umrechnung) im Shader auslesen, damit die Farben genau stimmen.
  textur.colorSpace = THREE.NoColorSpace;
  textur.generateMipmaps = false;
  textur.minFilter = THREE.LinearFilter;
  textur.magFilter = THREE.LinearFilter;
  textur.wrapS = THREE.ClampToEdgeWrapping;
  textur.wrapT = THREE.ClampToEdgeWrapping;
  return textur;
}

/**
 * Packt alle Stadtschilder in EINEN Bildspeicher (2048 x 1024): weißer Punkt links, dahinter
 * eine dunkle Pille mit dem Namen in fetter Schrift. Je Stadt mit Truppen kommt eine zweite
 * Zelle dazu: Name, Farbpunkt in Landesfarbe und Truppenzahl in Klammern. Ohne DOM null.
 */
export function erstelleLabelAtlas(staedte: readonly LabelStadt[]): LabelAtlas | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = LABEL_ATLAS_BREITE;
  canvas.height = LABEL_ATLAS_HOEHE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, LABEL_ATLAS_BREITE, LABEL_ATLAS_HOEHE);

  const zellH = Math.round(LABEL_HOEHE_PX * LABEL_SKALA);
  const zeilenAbstand = 3;
  const font = LABEL_FONT;
  const pilleH = zellH - 6;
  const pilleOben = (zellH - pilleH) / 2;
  const farbPunktR = 3.6 * LABEL_SKALA;
  ctx.font = font;

  const eintraege: LabelEintrag[] = [];
  const eintraegeTruppen: (LabelEintrag | null)[] = [];
  let x = 0;
  let y = 0;
  let anzahl = 0;

  const zeichne = (stadt: LabelStadt, name: string, extra: string | null): LabelEintrag => {
    const textBreite = Math.ceil(ctx.measureText(name).width);
    const extraBreite = extra ? Math.ceil(farbPunktR * 2 + 3 + ctx.measureText(extra).width) : 0;
    const innenBreite = textBreite + (extra ? 6 + extraBreite : 0);
    // v5.3: schlichte dunkle Pille mittig über der Stadt (ohne Punkt und Rahmen, wie im Vorbild).
    const zellW = Math.ceil(innenBreite + 20);
    if (zellW > LABEL_ATLAS_BREITE) return LABEL_LEER;
    if (x + zellW > LABEL_ATLAS_BREITE) {
      x = 0;
      y += zellH + zeilenAbstand;
    }
    if (y + zellH > LABEL_ATLAS_HOEHE) return LABEL_LEER;

    ctx.save();
    ctx.translate(x, y);
    rundeFlaeche(ctx, 0, pilleOben, zellW - 1, pilleH, pilleH / 2);
    ctx.fillStyle = 'rgba(12, 17, 24, 0.84)';
    ctx.fill();
    ctx.font = font;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const textX = (zellW - 1 - innenBreite) / 2;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(name, textX, zellH / 2 + 1);
    if (extra) {
      // Farbpunkt in Landesfarbe und Truppenzahl in Klammern.
      const dotX = textX + textBreite + 6 + farbPunktR;
      ctx.beginPath();
      ctx.arc(dotX, zellH / 2 + 1, farbPunktR, 0, Math.PI * 2);
      ctx.fillStyle = istHex(stadt.farbe) ? stadt.farbe : '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(12, 17, 24, 0.85)';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(extra, dotX + farbPunktR + 3, zellH / 2 + 1);
    }
    ctx.restore();

    const eintrag: LabelEintrag = {
      u0: x / LABEL_ATLAS_BREITE,
      u1: (x + zellW) / LABEL_ATLAS_BREITE,
      v1: 1 - y / LABEL_ATLAS_HOEHE,
      v0: 1 - (y + zellH) / LABEL_ATLAS_HOEHE,
      linksPx: -(zellW / 2) / LABEL_SKALA,
      rechtsPx: (zellW / 2) / LABEL_SKALA,
      hoehePx: zellH / LABEL_SKALA,
    };
    x += zellW + 3;
    anzahl += 1;
    return eintrag;
  };

  for (const stadt of staedte) {
    const name = String(stadt.name ?? '').trim();
    eintraege.push(zeichne(stadt, name, null));
    const klammer = typeof stadt.klammer === 'string' && stadt.klammer.length > 0 ? stadt.klammer : null;
    eintraegeTruppen.push(klammer ? zeichne(stadt, name, klammer) : null);
  }

  const textur = atlasTextur(canvas);
  return {
    textur,
    eintraege,
    eintraegeTruppen,
    anzahl,
    entfernen(): void {
      textur.dispose();
    },
  };
}

/**
 * Kleiner Text-Bildspeicher für Baustellen-Schilder ("noch 3 Tage"): dunkle Pille mit hellem
 * Rahmen und weißem Text, mittig um den Anker. Höhe 22 px auf dem Bildschirm.
 */
export function erstelleTextAtlas(texte: readonly string[], hoehePx = 22): LabelAtlas | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const zellH = Math.round(hoehePx * LABEL_SKALA);
  const pilleH = zellH - 4;
  const pilleOben = (zellH - pilleH) / 2;
  const font = LABEL_FONT;
  ctx.font = font;
  const eintraege: LabelEintrag[] = [];
  const leer: LabelEintrag = {u0: 0, v0: 0, u1: 0, v1: 0, linksPx: 0, rechtsPx: 0, hoehePx};
  let x = 2;
  let y = 2;
  for (const text of texte) {
    const textBreite = Math.ceil(ctx.measureText(text).width);
    const zellW = Math.max(8, textBreite + 16);
    if (x + zellW + 2 > canvas.width) {
      x = 2;
      y += zellH + 2;
    }
    if (y + zellH + 2 > canvas.height || zellW + 4 > canvas.width) {
      eintraege.push(leer);
      continue;
    }
    rundeFlaeche(ctx, x, y + pilleOben, zellW, pilleH, pilleH / 2);
    ctx.fillStyle = 'rgba(12, 17, 24, 0.88)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(242, 201, 76, 0.95)';
    ctx.stroke();
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, x + zellW / 2, y + zellH / 2 + 1);
    eintraege.push({
      u0: x / canvas.width,
      u1: (x + zellW) / canvas.width,
      v1: 1 - y / canvas.height,
      v0: 1 - (y + zellH) / canvas.height,
      linksPx: -zellW / 2 / LABEL_SKALA,
      rechtsPx: zellW / 2 / LABEL_SKALA,
      hoehePx: zellH / LABEL_SKALA,
    });
    x += zellW + 4;
  }
  const textur = atlasTextur(canvas);
  return {
    textur,
    eintraege,
    eintraegeTruppen: [],
    anzahl: eintraege.filter((e) => e.linksPx !== 0 || e.rechtsPx !== 0).length,
    entfernen(): void {
      textur.dispose();
    },
  };
}

const LABEL_VERTEX = /* glsl */ `
attribute vec2 aEcke;
attribute vec2 aVersatz;
attribute float aSicht;
uniform vec2 uAufloesung;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 clip = projectionMatrix * viewMatrix * vec4(position, 1.0);
  // Feste Größe in Bildschirm-Pixeln (aEcke in CSS-Pixeln, Ursprung im weißen Punkt).
  clip.xy += (aEcke + aVersatz) * aSicht * 2.0 / uAufloesung * clip.w;
  gl_Position = clip;
}
`;

const LABEL_FRAGMENT = /* glsl */ `
uniform sampler2D uKarte;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uKarte, vUv);
  if (c.a < 0.04 || vUv.x < 0.0 || vUv.x > 1.0) discard;
  gl_FragColor = vec4(c.rgb, c.a);
}
`;

export interface LabelNetz {
  mesh: THREE.Mesh;
  /** Ankerposition (Weltkoordinaten) je Stadt. */
  anker: Float32Array;
  /** Sichtbarkeit (0 oder 1) je Eckpunkt: 8 Einträge je Stadt (4 normale Fassung, 4 mit Truppenzahl;
   *  das Netz ist nicht indiziert nach Stadt, sondern nach Eckpunkt). */
  sicht: Float32Array;
  /** Setzt die Sichtbarkeit einer Stadt: normale Fassung, oder mit truppen=true die Fassung mit Truppenzahl. */
  setzeSicht(index: number, sichtbar: boolean, truppen?: boolean): void;
  /** Überträgt die Sichtbarkeiten ans GPU-Puffer. */
  sichtUebertragen(): void;
  /** v5.7: verschiebt ein Schild in Bildschirm-Pixeln (x nach rechts, y nach unten). */
  setzeVersatz(index: number, dx: number, dy: number): void;
  /** Überträgt die Versätze ans GPU-Puffer. */
  versatzUebertragen(): void;
  /** Aktuelle Auflösung (CSS-Pixel) für die Pixelgröße. */
  setzeAufloesung(breite: number, hoehe: number): void;
  entfernen(): void;
}

const LEER_EINTRAG: LabelEintrag = {u0: 0, v0: 0, u1: 0, v1: 0, linksPx: 0, rechtsPx: 0, hoehePx: 0};

/**
 * Baut EIN Flächennetz für alle Texte eines Atlasses (8 Ecken je Eintrag: normale Fassung und
 * Fassung mit Truppenzahl, Anker = Weltposition). `zuordnung[i]` sagt, welcher Atlas-Eintrag
 * zu Eintrag i gehört (Standard: i); so lässt sich derselbe Atlas für Baustellen-Schilder nutzen.
 */
export function erstelleLabelNetz(atlas: LabelAtlas, anker: Float32Array, zuordnung?: readonly number[]): LabelNetz {
  const anzahl = Math.floor(anker.length / 3);
  const n = Math.max(1, anzahl);
  const ECKEN_JE_EINTRAG = 8;
  const position = new Float32Array(n * ECKEN_JE_EINTRAG * 3);
  const ecke = new Float32Array(n * ECKEN_JE_EINTRAG * 2);
  const uv = new Float32Array(n * ECKEN_JE_EINTRAG * 2);
  const sicht = new Float32Array(n * ECKEN_JE_EINTRAG);
  const versatz = new Float32Array(n * ECKEN_JE_EINTRAG * 2);
  const index: number[] = [];
  for (let i = 0; i < anzahl; i++) {
    const j = zuordnung ? zuordnung[i] ?? -1 : i;
    const e = j >= 0 ? atlas.eintraege[j] ?? LEER_EINTRAG : LEER_EINTRAG;
    const t = j >= 0 ? atlas.eintraegeTruppen?.[j] ?? null : null;
    const ax = anker[i * 3];
    const ay = anker[i * 3 + 1];
    const az = anker[i * 3 + 2];
    for (let variante = 0; variante < 2; variante++) {
      const q = variante === 0 ? e : t ?? LEER_EINTRAG;
      const halb = q.hoehePx / 2;
      // Reihenfolge: links unten, rechts unten, rechts oben, links oben.
      const ecken: [number, number, number, number][] = [
        [q.linksPx, -halb, q.u0, q.v0],
        [q.rechtsPx, -halb, q.u1, q.v0],
        [q.rechtsPx, halb, q.u1, q.v1],
        [q.linksPx, halb, q.u0, q.v1],
      ];
      for (let c = 0; c < 4; c++) {
        const v = i * ECKEN_JE_EINTRAG + variante * 4 + c;
        position[v * 3] = ax;
        position[v * 3 + 1] = ay;
        position[v * 3 + 2] = az;
        ecke[v * 2] = ecken[c][0];
        ecke[v * 2 + 1] = ecken[c][1];
        uv[v * 2] = ecken[c][2];
        uv[v * 2 + 1] = ecken[c][3];
      }
      const b = i * ECKEN_JE_EINTRAG + variante * 4;
      index.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('aEcke', new THREE.BufferAttribute(ecke, 2));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const sichtAttr = new THREE.BufferAttribute(sicht, 1);
  geo.setAttribute('aSicht', sichtAttr);
  const versatzAttr = new THREE.BufferAttribute(versatz, 2);
  geo.setAttribute('aVersatz', versatzAttr);
  geo.setIndex(index);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uKarte: {value: atlas.textur},
      uAufloesung: {value: new THREE.Vector2(390, 844)},
    },
    vertexShader: LABEL_VERTEX,
    fragmentShader: LABEL_FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  mesh.userData.keinSchatten = true;
  return {
    mesh,
    anker,
    sicht,
    setzeSicht(i: number, sichtbar: boolean, truppen = false): void {
      if (i < 0 || i >= anzahl) return;
      const normal = sichtbar && !truppen ? 1 : 0;
      const mitTruppen = sichtbar && truppen ? 1 : 0;
      for (let c = 0; c < 4; c++) {
        sicht[i * ECKEN_JE_EINTRAG + c] = normal;
        sicht[i * ECKEN_JE_EINTRAG + 4 + c] = mitTruppen;
      }
    },
    sichtUebertragen(): void {
      sichtAttr.needsUpdate = true;
    },
    setzeVersatz(i: number, dx: number, dy: number): void {
      if (i < 0 || i >= anzahl) return;
      for (let v = 0; v < ECKEN_JE_EINTRAG; v++) {
        const o = (i * ECKEN_JE_EINTRAG + v) * 2;
        versatz[o] = dx;
        versatz[o + 1] = dy;
      }
    },
    versatzUebertragen(): void {
      versatzAttr.needsUpdate = true;
    },
    setzeAufloesung(breite: number, hoehe: number): void {
      (mat.uniforms.uAufloesung.value as THREE.Vector2).set(Math.max(1, breite), Math.max(1, hoehe));
    },
    entfernen(): void {
      geo.dispose();
      mat.dispose();
    },
  };
}
