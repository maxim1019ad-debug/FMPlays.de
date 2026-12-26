// 3D-Ebene fuer laufende Truppenbewegungen (v5.15, v5.16): je Bewegung marschiert eine kleine
// Figurengruppe (2 x 2) stetig auf der Linie. Resttage aus game/bewegungen.ts bleiben die
// Wahrheit; die Position wird je Bild aus Resttagen und Tagesanteil (ein Tag = 75 s) gerechnet.
// v5.16: Truppenart sichtbar (eigene Klotz-Figur je Art, Flugzeuge fliegen oben), das Schild
// zeigt kompakt Anzahl UND Art, in der Kartenansicht wandern farbige Markierungen mit Schild,
// und viele Bewegungen gleichzeitig werden ueberlagungsfrei gesetzt (max. 120, 24 Schilder).
import * as THREE from 'three';
import type {BewegungEintrag} from '../game/bewegungen';
import type {UnitType} from '../core/types';
import {baueBewegungsStrecken, punktAufWeg, type BewegungsPunkt, type BewegungsStadt, type BewegungsStrecke} from '../map/bewegungen';
import {lonLatZuWelt} from './welt';
import {erstelleEinheitGeometrie} from './figuren';
import {
  BEWEGUNG_FIGUREN,
  EINHEIT_ARTEN,
  FIGUR_BODEN_Y,
  FIGUR_HOEHE_M,
  FIGUR_LOD_NAH_M,
  FIGUR_RAND_BREITE,
  FIGUR_RAND_HOEHE,
  bewegungGruppenVersatz,
  bewegungsFortschritt,
  einheitKurz,
  einheitName,
  figurHoeheUeberBoden,
  figurSkalierung,
  figurenFarbe,
  kompakteZahl,
} from './staedteTruppen';
import {BEWEGUNGS_SCHILDER_MAX, waehleBewegungsSchilder, type SchildKandidat} from './bewegungsSchilder';

export const MAX_BEWEGUNGEN_3D = 120;
/** Groesse des Farbklecks-Bands einer marschierenden Gruppe (Meter: Breite, Tiefe). */
export const BEWEGUNG_KLECKS_BREITE = 0.5;
export const BEWEGUNG_KLECKS_TIEFE = 0.34;
/** Klotz-Schild mit Anzahl und Art: frueher Groesse in Metern; v5.16 feste Bildschirmgroesse (Pixel). */
export const BEWEGUNG_ZAHL_BREITE = 2.4;
export const BEWEGUNG_ZAHL_HOEHE = 0.8;
export const BEWEGUNG_ZAHL_Y = 0.66;
/** v5.16: Schildgroesse auf dem Bildschirm (Hoehe in px, Breite = 3-fache Hoehe). */
export const BEWEGUNG_SCHILD_HOEHE_PX = 34;
export const BEWEGUNG_SCHILD_SEITEN = 3;

export interface BewegungsZahl {
  id: string;
  anzahl: number;
  /** v5.16: Kompakte Zahl, z. B. "50k". */
  kompakt: string;
  /** v5.16: Truppenart (Hauptanteil) und kurzer Name. */
  einheit: UnitType;
  art: string;
  /** v5.16: true = Schild wird gerade angezeigt (nicht durch Ueberlappung ausgeblendet). */
  sichtbar: boolean;
  x: number;
  y: number;
  z: number;
}

/** v9.0: Vorschau der Truppen-Linie, sobald ein Ziel gewaehlt ist (vor dem Losschicken). */
export interface BewegungsVorschau {
  von: BewegungsPunkt;
  nach: BewegungsPunkt;
  pfad?: readonly BewegungsPunkt[] | null;
  anzahl: number;
  einheit: UnitType;
  farbe: string;
}

export interface BewegungsEbene {
  gruppe: THREE.Group;
  /** Zeichnet die uebergebenen Bewegungen neu (max. 120, neueste zuerst behalten). v6.5: mit Landwegen. */
  aktualisiere(
    eintraege: readonly BewegungEintrag[],
    staedte: Readonly<Record<string, BewegungsStadt>>,
    wege?: Readonly<Record<string, readonly BewegungsPunkt[] | null | undefined>>,
  ): void;
  /** v9.0: Zeigt/entfernt die Vorschau-Linie (Start -> Ziel, Pfeil, Zielring, Menge) vor dem Losschicken. */
  setzeVorschau(vorschau: BewegungsVorschau | null): void;
  /** v9.0: Lage der Weg-Linien fuer Anzeige und Browser-Test. */
  wegeLage(): {linienDreiecke: number; zielringe: number; vorschauAktiv: boolean};
  /** Anzahl der gerade gezeichneten Bewegungen. */
  anzahl(): number;
  /** Anzahl der Figuren, die gerade auf dem Brett marschieren (0 = alle als Farbklecks/Markierung). */
  figuren(): number;
  /** v5.15/v5.16: Anzahl-Schilder ueber den laufenden Trupps (fuer Anzeige und Browser-Test). */
  zahlen(): BewegungsZahl[];
  entsorge(): void;
}

/** Waehlt die neuesten Bewegungen aus (aelteste zuerst weg). */
export function waehleBewegungen(eintraege: readonly BewegungEintrag[], max = MAX_BEWEGUNGEN_3D): BewegungEintrag[] {
  const sortiert = [...eintraege].sort((a, b) => {
    if (a.startTag !== b.startTag) return b.startTag - a.startTag;
    return a.id.localeCompare(b.id);
  });
  return sortiert.slice(0, Math.max(0, max));
}

/** Rang eines Trupps fuer die Schildauswahl: eigene zuerst, dann grosse Anzahl, dann neu. */
export function bewegungsWichtigkeit(e: {eigen?: boolean; anzahl: number; startTag?: number}): number {
  return (e.eigen ? 1e9 : 0) + Math.min(1e6, Math.max(0, e.anzahl)) * 1000 + Math.max(0, e.startTag ?? 0);
}

/** Rundes Rechteck im Klotz-Stil (dick, leicht abgeschraegt). */
function klotzRechteck(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.lineTo(x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.lineTo(x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.lineTo(x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.closePath();
}

/** Malt ein kleines Klotz-Symbol der Truppenart in das Schild (linke Flaeche, 96 x 96). */
function zeichneArtSymbol(ctx: CanvasRenderingContext2D, art: UnitType, cx: number, cy: number): void {
  const s = 26;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#f7efdd';
  ctx.strokeStyle = '#173d2b';
  ctx.lineWidth = 4;
  const rect = (x: number, y: number, w: number, h: number): void => {
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
  };
  if (art === 'infantry') {
    // Kopf und Koerper (wie die Klotz-Figur).
    ctx.beginPath();
    ctx.arc(0, -s * 0.62, s * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-s * 0.42, s * 0.7);
    ctx.lineTo(-s * 0.26, -s * 0.3);
    ctx.lineTo(s * 0.26, -s * 0.3);
    ctx.lineTo(s * 0.42, s * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (art === 'tank') {
    rect(-s, s * 0.05, s * 2, s * 0.55);
    rect(-s * 0.55, -s * 0.5, s * 1.1, s * 0.55);
    rect(s * 0.4, -s * 0.32, s * 0.9, s * 0.18);
  } else if (art === 'artillery') {
    ctx.beginPath();
    ctx.arc(-s * 0.55, s * 0.35, s * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    rect(-s * 0.2, s * 0.15, s * 1.1, s * 0.35);
    ctx.beginPath();
    ctx.save();
    ctx.translate(s * 0.2, -s * 0.25);
    ctx.rotate(-Math.PI / 4);
    rect(-s * 0.18, -s * 0.95, s * 0.36, s * 1.6);
    ctx.restore();
    ctx.restore();
    return;
  } else if (art === 'aircraft') {
    // Flugzeug von oben: Rumpf und Fluegel.
    rect(-s * 0.18, -s * 0.85, s * 0.36, s * 1.75);
    rect(-s, -s * 0.18, s * 2, s * 0.3);
    rect(-s * 0.45, s * 0.62, s * 0.9, s * 0.22);
  } else {
    // Schiff: Rumpf und Aufbauten.
    ctx.beginPath();
    ctx.moveTo(-s, -s * 0.3);
    ctx.lineTo(s, -s * 0.3);
    ctx.lineTo(s * 0.6, s * 0.4);
    ctx.lineTo(-s * 0.6, s * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    rect(-s * 0.35, -s * 0.75, s * 0.7, s * 0.45);
  }
  ctx.restore();
}

/** Malt das Klotz-Schild: links das Art-Symbol, rechts gross die kompakte Zahl und die Art. */
function erstelleZahlTextur(anzahl: number, art: UnitType, gemischt: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 384, 128);
    // Weicher Schatten, damit das Schild auf hellem Grund und ueber Schnee lesbar bleibt.
    ctx.fillStyle = 'rgba(12, 24, 16, 0.32)';
    klotzRechteck(ctx, 18, 20, 346, 102, 24);
    ctx.fill();
    klotzRechteck(ctx, 10, 10, 358, 102, 22);
    ctx.fillStyle = '#173d2b';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#f7efdd';
    ctx.stroke();
    klotzRechteck(ctx, 20, 20, 338, 82, 14);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#e2c178';
    ctx.stroke();
    // Symbolfeld links (abgetrennt durch goldene Linie).
    zeichneArtSymbol(ctx, art, 76, 64);
    ctx.fillStyle = '#e2c178';
    ctx.fillRect(140, 22, 4, 78);
    // Kompakte Zahl oben, Art unten.
    const zahlText = kompakteZahl(anzahl);
    const groesse = zahlText.length <= 3 ? 66 : zahlText.length === 4 ? 56 : zahlText.length === 5 ? 46 : 38;
    ctx.font = `800 ${groesse}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff8e8';
    ctx.fillText(zahlText, 158, 50);
    const artText = `${einheitKurz(art)}${gemischt ? '+' : ''}`;
    ctx.font = '700 26px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f0d391';
    ctx.fillText(artText, 160, 92);
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.colorSpace = THREE.SRGBColorSpace;
  textur.minFilter = THREE.LinearFilter;
  textur.magFilter = THREE.LinearFilter;
  textur.generateMipmaps = false;
  return textur;
}

export function erstelleBewegungsEbene(
  opt: {
    kamera?: THREE.Camera;
    tagesAnteil?: () => number;
    /** v5.16: Laeuft die Kartenansicht? Dann wandern farbige Markierungen mit Schild. */
    karteAktiv?: () => boolean;
    /** v5.16: Bildschirmgroesse in CSS-Pixeln (fuer Schildgroesse und Ueberlappungspruefung). */
    groesse?: () => {w: number; h: number};
    /** v6.6: Grafikstufe – Hoechstzahl der Bewegungsschilder (Standard 24). */
    maxSchilder?: () => number;
    /** v6.6: Grafikstufe – Hoechstzahl der gezeichneten Bewegungen (Standard 120). */
    maxBewegungen?: () => number;
    /** v6.6: Grafikstufe – Abstand in Metern fuer Figuren statt Farbklecks (Standard 40). */
    figurNahM?: () => number;
  } = {},
): BewegungsEbene {
  const gruppe = new THREE.Group();
  gruppe.name = 'bewegungen';
  const material = new THREE.MeshLambertMaterial({color: 0xffffff});
  const randMaterial = new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.BackSide});
  const klecksMaterial = new THREE.MeshBasicMaterial({color: 0xffffff});
  const klecksGeo = new THREE.PlaneGeometry(1, 1);
  klecksGeo.rotateX(-Math.PI / 2);
  const kapazitaet = MAX_BEWEGUNGEN_3D * BEWEGUNG_FIGUREN;
  // v5.16: je Truppenart ein eigenes Figuren- und Rand-Mesh (eigene Klotz-Geometrie).
  const einheitGeos = new Map<UnitType, THREE.BufferGeometry>();
  const figurenMeshes = new Map<UnitType, {mesh: THREE.InstancedMesh; rand: THREE.InstancedMesh; geo: THREE.BufferGeometry}>();
  for (const art of EINHEIT_ARTEN) {
    const geo = erstelleEinheitGeometrie(art);
    einheitGeos.set(art, geo);
    const mesh = new THREE.InstancedMesh(geo, material, kapazitaet);
    mesh.name = art === 'infantry' ? 'bewegungsFiguren' : `bewegungsFiguren-${art}`;
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    const rand = new THREE.InstancedMesh(geo, randMaterial, kapazitaet);
    rand.name = `${mesh.name}Rand`;
    rand.count = 0;
    rand.visible = false;
    rand.frustumCulled = false;
    rand.renderOrder = 3;
    figurenMeshes.set(art, {mesh, rand, geo});
    gruppe.add(mesh, rand);
  }
  const klecksMesh = new THREE.InstancedMesh(klecksGeo, klecksMaterial, MAX_BEWEGUNGEN_3D);
  klecksMesh.name = 'bewegungsKlecks';
  klecksMesh.count = 0;
  klecksMesh.visible = false;
  klecksMesh.frustumCulled = false;
  klecksMesh.renderOrder = 3;
  gruppe.add(klecksMesh);
  // v5.16: Kartenansicht – gut sichtbare Markierung (heller Rand + Farbflaeche) je Bewegung.
  const markerGeo = new THREE.PlaneGeometry(1, 1);
  markerGeo.rotateX(-Math.PI / 2);
  const markerRandMat = new THREE.MeshBasicMaterial({color: '#f7efdd'});
  const markerMat = new THREE.MeshBasicMaterial({color: 0xffffff});
  const markerRandMesh = new THREE.InstancedMesh(markerGeo, markerRandMat, MAX_BEWEGUNGEN_3D);
  markerRandMesh.name = 'bewegungsMarkerRand';
  markerRandMesh.count = 0;
  markerRandMesh.visible = false;
  markerRandMesh.frustumCulled = false;
  markerRandMesh.renderOrder = 4;
  const markerMesh = new THREE.InstancedMesh(markerGeo, markerMat, MAX_BEWEGUNGEN_3D);
  markerMesh.name = 'bewegungsMarker';
  markerMesh.count = 0;
  markerMesh.visible = false;
  markerMesh.frustumCulled = false;
  markerMesh.renderOrder = 5;
  gruppe.add(markerRandMesh, markerMesh);

  const matrix = new THREE.Matrix4();
  const farbe = new THREE.Color();
  const versatz = bewegungGruppenVersatz();
  const weltVektor = new THREE.Vector3();
  let strecken: BewegungsStrecke[] = [];
  let vorschau: BewegungsVorschau | null = null;
  let gezeichnet = 0;
  let figurAnzahl = 0;
  let klecksAnzahl = 0;
  let markerAnzahl = 0;
  let linienDreiecke = 0;
  let zielringe = 0;
  let bild = 0;
  let aktiv = true;

  // v9.0: Sichtbare Weg-Linien (breites helles Band + Farbband), Pfeil in Laufrichtung und Zielring.
  const MAX_WEG_VERTEXE = (MAX_BEWEGUNGEN_3D + 1) * 900;
  const linienPos = new Float32Array(MAX_WEG_VERTEXE * 3);
  const linienCol = new Float32Array(MAX_WEG_VERTEXE * 3);
  const linienGeo = new THREE.BufferGeometry();
  linienGeo.setAttribute('position', new THREE.BufferAttribute(linienPos, 3));
  linienGeo.setAttribute('color', new THREE.BufferAttribute(linienCol, 3));
  linienGeo.setDrawRange(0, 0);
  const linienMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
  });
  const linienMesh = new THREE.Mesh(linienGeo, linienMat);
  linienMesh.name = 'bewegungsWegLinien';
  linienMesh.frustumCulled = false;
  linienMesh.renderOrder = 4;
  linienMesh.visible = true;
  gruppe.add(linienMesh);
  let linienVertex = 0;
  let vorschauSprite: {sprite: THREE.Sprite; material: THREE.SpriteMaterial; key: string} | null = null;
  const linienFarbe = new THREE.Color();
  const WEISS = new THREE.Color('#fff8e8');
  const GOLD = new THREE.Color('#ffe08a');
  const setzeLinienFarbe = (c: THREE.Color): void => {
    linienFarbe.copy(c);
  };
  const pushLinienVertex = (x: number, y: number, z: number, c: THREE.Color): void => {
    if (linienVertex >= MAX_WEG_VERTEXE) return;
    const i = linienVertex * 3;
    linienPos[i] = x;
    linienPos[i + 1] = y;
    linienPos[i + 2] = z;
    linienCol[i] = c.r;
    linienCol[i + 1] = c.g;
    linienCol[i + 2] = c.b;
    linienVertex += 1;
  };
  const pushLinienDreieck = (
    ax: number, az: number,
    bx: number, bz: number,
    cx: number, cz: number,
    y: number,
    c: THREE.Color,
  ): void => {
    pushLinienVertex(ax, y, az, c);
    pushLinienVertex(bx, y, bz, c);
    pushLinienVertex(cx, y, cz, c);
  };
  const wegPunkt = (p: BewegungsPunkt): {x: number; z: number} => lonLatZuWelt(p.lon, p.lat);
  /** Malt ein Band entlang des Wegs (Breite in Metern) und einen Zielring. */
  const zeichneWeg = (
    von: BewegungsPunkt,
    nach: BewegungsPunkt,
    pfad: readonly BewegungsPunkt[] | null | undefined,
    farbeWeg: THREE.Color,
    fortschritt: number,
    mitRing: boolean,
  ): void => {
    const schritte = 26;
    const punkte: {x: number; z: number}[] = [];
    for (let i = 0; i < schritte; i++) {
      const q = punktAufWeg(von, nach, pfad, i / (schritte - 1));
      punkte.push(wegPunkt(q));
    }
    // Breites helles Band als Umrandung, darueber das schmale Farbband.
    for (const [breite, y, c] of [
      [1.7, 0.085, WEISS],
      [1.0, 0.1, farbeWeg],
    ] as const) {
      const halb = breite / 2;
      for (let i = 0; i < punkte.length - 1; i++) {
        const a = punkte[i];
        const b = punkte[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 1e-4) continue;
        const nx = (-dz / len) * halb;
        const nz = (dx / len) * halb;
        const a1x = a.x + nx, a1z = a.z + nz;
        const a2x = a.x - nx, a2z = a.z - nz;
        const b1x = b.x + nx, b1z = b.z + nz;
        const b2x = b.x - nx, b2z = b.z - nz;
        pushLinienDreieck(a1x, a1z, b1x, b1z, b2x, b2z, y, c);
        pushLinienDreieck(a1x, a1z, b2x, b2z, a2x, a2z, y, c);
      }
    }
    if (mitRing) {
      // Zielmarkierung: heller Aussenring + Farbring am Ziel.
      const ziel = wegPunkt(nach);
      const segmente = 24;
      const ring = (rInnen: number, rAussen: number, y: number, c: THREE.Color): void => {
        for (let i = 0; i < segmente; i++) {
          const a0 = (i / segmente) * Math.PI * 2;
          const a1 = ((i + 1) / segmente) * Math.PI * 2;
          const c0 = Math.cos(a0), s0 = Math.sin(a0);
          const c1 = Math.cos(a1), s1 = Math.sin(a1);
          const ix0 = ziel.x + c0 * rInnen, iz0 = ziel.z + s0 * rInnen;
          const ix1 = ziel.x + c1 * rInnen, iz1 = ziel.z + s1 * rInnen;
          const ox0 = ziel.x + c0 * rAussen, oz0 = ziel.z + s0 * rAussen;
          const ox1 = ziel.x + c1 * rAussen, oz1 = ziel.z + s1 * rAussen;
          pushLinienDreieck(ix0, iz0, ox0, oz0, ox1, oz1, y, c);
          pushLinienDreieck(ix0, iz0, ox1, oz1, ix1, iz1, y, c);
        }
      };
      ring(2.1, 2.8, 0.12, WEISS);
      ring(1.25, 2.1, 0.13, farbeWeg);
    }
    // Pfeil an der aktuellen Position des Trupps in Laufrichtung.
    const f = Math.max(0, Math.min(1, fortschritt));
    const p0 = wegPunkt(punktAufWeg(von, nach, pfad, f));
    const p1 = wegPunkt(punktAufWeg(von, nach, pfad, Math.min(1, f + 0.02)));
    const pZurueck = f > 0.98 ? wegPunkt(punktAufWeg(von, nach, pfad, 0.96)) : null;
    let dx = p1.x - p0.x;
    let dz = p1.z - p0.z;
    if (Math.hypot(dx, dz) < 0.05 && pZurueck) {
      dx = p0.x - pZurueck.x;
      dz = p0.z - pZurueck.z;
    }
    if (Math.hypot(dx, dz) < 0.05) {
      const ziel = wegPunkt(nach);
      dx = ziel.x - p0.x;
      dz = ziel.z - p0.z;
    }
    const dlen = Math.hypot(dx, dz);
    if (dlen > 1e-4) {
      const ux = dx / dlen;
      const uz = dz / dlen;
      const px = -uz;
      const pz = ux;
      const spitzeX = p0.x + ux * 3.3;
      const spitzeZ = p0.z + uz * 3.3;
      const linksX = p0.x - ux * 1.1 + px * 1.95;
      const linksZ = p0.z - uz * 1.1 + pz * 1.95;
      const rechtsX = p0.x - ux * 1.1 - px * 1.95;
      const rechtsZ = p0.z - uz * 1.1 - pz * 1.95;
      // Heller Rand etwas groesser, dann Farbpfeil darueber.
      const randSpitzeX = p0.x + ux * 4.05;
      const randSpitzeZ = p0.z + uz * 4.05;
      const randLinksX = p0.x - ux * 1.55 + px * 2.5;
      const randLinksZ = p0.z - uz * 1.55 + pz * 2.5;
      const randRechtsX = p0.x - ux * 1.55 - px * 2.5;
      const randRechtsZ = p0.z - uz * 1.55 - pz * 2.5;
      pushLinienDreieck(randSpitzeX, randSpitzeZ, randLinksX, randLinksZ, randRechtsX, randRechtsZ, 0.16, WEISS);
      pushLinienDreieck(spitzeX, spitzeZ, linksX, linksZ, rechtsX, rechtsZ, 0.175, farbeWeg);
    }
    zielringe += 1;
  };

  // v5.15/v5.16: Anzahl-Schilder (Sprites mit fester Bildschirmgroesse, zeigen Art und kompakte Zahl).
  const zahlTexturen = new Map<string, THREE.CanvasTexture>();
  const zahlSprites: {sprite: THREE.Sprite; material: THREE.SpriteMaterial; key: string}[] = [];
  let zahlAnzeigen: BewegungsZahl[] = [];
  const holeZahlTextur = (anzahl: number, art: UnitType, gemischt: boolean): THREE.CanvasTexture => {
    const key = `${art}:${anzahl}:${gemischt ? 1 : 0}`;
    let textur = zahlTexturen.get(key);
    if (!textur) {
      textur = erstelleZahlTextur(anzahl, art, gemischt);
      zahlTexturen.set(key, textur);
    }
    return textur;
  };
  const holeZahlSprite = (index: number): {sprite: THREE.Sprite; material: THREE.SpriteMaterial; key: string} => {
    let eintrag = zahlSprites[index];
    if (!eintrag) {
      const zahlMaterial = new THREE.SpriteMaterial({
        map: holeZahlTextur(0, 'infantry', false),
        transparent: true,
        depthTest: false,
        depthWrite: false,
        sizeAttenuation: false,
      });
      zahlMaterial.toneMapped = false;
      const sprite = new THREE.Sprite(zahlMaterial);
      sprite.name = 'bewegungsZahl';
      sprite.renderOrder = 9;
      sprite.center.set(0.5, 0);
      sprite.visible = false;
      gruppe.add(sprite);
      eintrag = {sprite, material: zahlMaterial, key: ''};
      zahlSprites[index] = eintrag;
    }
    return eintrag;
  };

  /** Bildschirmgroesse des Containers in CSS-Pixeln. */
  const bildGroesse = (): {w: number; h: number} => {
    const g = opt.groesse?.();
    if (g && g.w > 0 && g.h > 0) return g;
    if (typeof window !== 'undefined') return {w: Math.max(1, window.innerWidth || 1), h: Math.max(1, window.innerHeight || 1)};
    return {w: 390, h: 844};
  };

  /** Setzt alle Gruppen auf den Stand zum Tagesanteil (0 = Tag beginnt, 1 = Tag ist um). */
  const schreibe = (anteil: number): void => {
    const karte = opt.karteAktiv?.() ?? false;
    const kamera = opt.kamera;
    const persp = kamera as THREE.PerspectiveCamera | undefined;
    const kameraPos = kamera?.position;
    const {w: breitePx, h: hoehePx} = bildGroesse();
    const signH = Math.max(30, Math.min(52, Math.round(hoehePx * 0.055)));
    const signW = signH * BEWEGUNG_SCHILD_SEITEN;
    const tanFov = persp && Number.isFinite(persp.fov) && persp.fov > 0 ? Math.tan((persp.fov * Math.PI) / 360) : 1;
    const spriteScaleY = (signH * 2 * tanFov) / hoehePx;
    const spriteScaleX = spriteScaleY * BEWEGUNG_SCHILD_SEITEN;

    const fi: Record<string, number> = {};
    for (const art of EINHEIT_ARTEN) fi[art] = 0;
    let ki = 0;
    let mi = 0;
    zahlAnzeigen = [];
    linienVertex = 0;
    zielringe = 0;

    type Kandidat = {strecke: BewegungsStrecke; art: UnitType; gemischt: boolean; p: {x: number; z: number}; zahlY: number; sichtX: number; sichtY: number; sichtbar: boolean; wichtig: number};
    const kandidaten: Kandidat[] = [];

    for (const strecke of strecken) {
      const f = bewegungsFortschritt(strecke.resttage, strecke.gesamtTage, anteil);
      const pWeg = punktAufWeg(strecke.von, strecke.nach, strecke.pfad, f);
      const p = lonLatZuWelt(pWeg.lon, pWeg.lat);
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      // v9.0: Linie vom Start zum Ziel, Pfeil am Trupp und Zielring – nur für eigene Truppen,
      // damit fremde Märsche die Karte nicht mit blauen Linien und Ringen zupflastern.
      if (strecke.anzahl > 0 && strecke.eigen) zeichneWeg(strecke.von, strecke.nach, strecke.pfad, linienFarbe.set(figurenFarbe(strecke.farbe)), f, true);
      const art: UnitType = strecke.einheit ?? 'infantry';
      const gemischt = strecke.einheiten.length > 1;
      farbe.set(figurenFarbe(strecke.farbe));
      const flugY = figurHoeheUeberBoden(art, karte);
      const basisY = FIGUR_BODEN_Y + flugY;
      const zahlY = basisY + BEWEGUNG_ZAHL_Y;
      let sichtX = breitePx / 2;
      let sichtY = hoehePx / 2;
      if (kamera) {
        kamera.updateMatrixWorld();
        weltVektor.set(p.x, zahlY, p.z).project(kamera);
        sichtX = (weltVektor.x * 0.5 + 0.5) * breitePx;
        // y nach oben geklappt: Schildunterkante am Trupp, Schild waechst nach oben.
        sichtY = (1 - (weltVektor.y * 0.5 + 0.5)) * hoehePx;
      }
      const wichtig = bewegungsWichtigkeit({eigen: strecke.eigen, anzahl: strecke.anzahl, startTag: strecke.startTag});
      kandidaten.push({strecke, art, gemischt, p, zahlY, sichtX, sichtY, sichtbar: false, wichtig});
      // Bewegung zeichnen: Karte = Markierung, Laufmodus = Figuren (nah) oder Farbklecks (fern).
      if (karte) {
        if (mi < markerMesh.instanceMatrix.count) {
          matrix.makeScale(1.25, 1, 1.25);
          matrix.setPosition(p.x, 0.065, p.z);
          markerRandMesh.setMatrixAt(mi, matrix);
          matrix.makeScale(0.82, 1, 0.82);
          matrix.setPosition(p.x, 0.075, p.z);
          markerMesh.setMatrixAt(mi, matrix);
          markerMesh.setColorAt(mi, farbe);
          mi += 1;
        }
      } else {
        const abstand = kameraPos ? Math.hypot(p.x - kameraPos.x, p.z - kameraPos.z) : 0;
        if (abstand > (opt.figurNahM?.() ?? FIGUR_LOD_NAH_M)) {
          // Weit weg: nur ein flaches Farbklecks-Band (2 Dreiecke).
          if (ki < klecksMesh.instanceMatrix.count) {
            matrix.makeScale(BEWEGUNG_KLECKS_BREITE, 1, BEWEGUNG_KLECKS_TIEFE);
            matrix.setPosition(p.x, basisY + 0.01, p.z);
            klecksMesh.setMatrixAt(ki, matrix);
            klecksMesh.setColorAt(ki, farbe);
            ki += 1;
          }
        } else {
          const eintrag = figurenMeshes.get(art);
          if (eintrag) {
            const skala = figurSkalierung(art);
            for (const v of versatz) {
              const idx = fi[art];
              if (idx >= eintrag.mesh.instanceMatrix.count) break;
              matrix.makeScale(skala, skala, skala);
              matrix.setPosition(p.x + v.dx, basisY, p.z + v.dz);
              eintrag.mesh.setMatrixAt(idx, matrix);
              eintrag.mesh.setColorAt(idx, farbe);
              matrix.makeScale(skala * FIGUR_RAND_BREITE, skala * FIGUR_RAND_HOEHE, skala * FIGUR_RAND_BREITE);
              matrix.setPosition(p.x + v.dx, basisY, p.z + v.dz);
              eintrag.rand.setMatrixAt(idx, matrix);
              fi[art] = idx + 1;
            }
          }
        }
      }
    }

    // v9.0: Vorschau-Linie (Ziel gewaehlt, noch nicht losgeschickt).
    if (vorschau && vorschau.anzahl > 0) {
      zeichneWeg(vorschau.von, vorschau.nach, vorschau.pfad, linienFarbe.set(figurenFarbe(vorschau.farbe)), 0.85, true);
    }
    linienGeo.setDrawRange(0, linienVertex);
    (linienGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (linienGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    linienMesh.visible = linienVertex > 0;
    linienDreiecke = Math.floor(linienVertex / 3);

    // Schilder ueberlappungsfrei waehlen (eigene und grosse Trupps zuerst).
    const schildKandidaten: SchildKandidat[] = kandidaten
      .filter((k) => k.strecke.anzahl > 0)
      .map((k) => ({id: k.strecke.id, x: k.sichtX, y: k.sichtY, breitePx: signW, hoehePx: signH, wichtigkeit: k.wichtig}));
    const maxSchilder = Math.max(1, Math.floor(opt.maxSchilder?.() ?? BEWEGUNGS_SCHILDER_MAX));
    const plaetze = waehleBewegungsSchilder(schildKandidaten, {breite: breitePx, hoehe: hoehePx, randOben: 64, randUnten: 96}, maxSchilder);
    const sichtbarIds = new Set(plaetze.map((pl) => pl.id));

    let zi = 0;
    for (const k of kandidaten) {
      const {strecke, art, gemischt, p, zahlY} = k;
      if (strecke.anzahl <= 0) continue;
      const sichtbar = sichtbarIds.has(strecke.id);
      if (sichtbar) {
        const zahl = holeZahlSprite(zi);
        const key = `${art}:${strecke.anzahl}:${gemischt ? 1 : 0}`;
        if (zahl.key !== key) {
          zahl.key = key;
          zahl.material.map = holeZahlTextur(strecke.anzahl, art, gemischt);
          zahl.material.needsUpdate = true;
        }
        zahl.sprite.position.set(p.x, zahlY, p.z);
        zahl.sprite.scale.set(spriteScaleX, spriteScaleY, 1);
        zahl.sprite.visible = true;
        zi += 1;
      }
      zahlAnzeigen.push({
        id: strecke.id,
        anzahl: strecke.anzahl,
        kompakt: kompakteZahl(strecke.anzahl),
        einheit: art,
        art: einheitName(art),
        sichtbar,
        x: p.x,
        y: zahlY,
        z: p.z,
      });
    }
    // Nicht mehr benoetigte Schilder (hintere Indizes) ausblenden.
    for (let i = zi; i < zahlSprites.length; i++) zahlSprites[i].sprite.visible = false;

    // v9.0: Mengenschild der Vorschau (Art + Anzahl) an der Vorschau-Linie.
    if (vorschau && vorschau.anzahl > 0) {
      if (!vorschauSprite) {
        const material = new THREE.SpriteMaterial({transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false});
        material.toneMapped = false;
        const sprite = new THREE.Sprite(material);
        sprite.name = 'bewegungsVorschauZahl';
        sprite.renderOrder = 10;
        sprite.center.set(0.5, 0);
        gruppe.add(sprite);
        vorschauSprite = {sprite, material, key: ''};
      }
      const key = `${vorschau.einheit}:${vorschau.anzahl}:0`;
      if (vorschauSprite.key !== key) {
        vorschauSprite.key = key;
        vorschauSprite.material.map = holeZahlTextur(vorschau.anzahl, vorschau.einheit, false);
        vorschauSprite.material.needsUpdate = true;
      }
      const mitteWeg = punktAufWeg(vorschau.von, vorschau.nach, vorschau.pfad, 0.55);
      const mitte = lonLatZuWelt(mitteWeg.lon, mitteWeg.lat);
      vorschauSprite.sprite.position.set(mitte.x, 1.1, mitte.z);
      vorschauSprite.sprite.scale.set(spriteScaleX, spriteScaleY, 1);
      vorschauSprite.sprite.visible = true;
    } else if (vorschauSprite) {
      vorschauSprite.sprite.visible = false;
    }

    figurAnzahl = 0;
    for (const art of EINHEIT_ARTEN) {
      const eintrag = figurenMeshes.get(art);
      if (!eintrag) continue;
      const anzahl = fi[art];
      figurAnzahl += anzahl;
      eintrag.mesh.count = anzahl;
      eintrag.rand.count = anzahl;
      eintrag.mesh.visible = anzahl > 0;
      eintrag.rand.visible = anzahl > 0;
      eintrag.mesh.instanceMatrix.needsUpdate = true;
      if (eintrag.mesh.instanceColor) eintrag.mesh.instanceColor.needsUpdate = true;
      eintrag.rand.instanceMatrix.needsUpdate = true;
    }
    klecksAnzahl = ki;
    markerAnzahl = mi;
    klecksMesh.count = ki;
    klecksMesh.visible = ki > 0;
    klecksMesh.instanceMatrix.needsUpdate = true;
    if (klecksMesh.instanceColor) klecksMesh.instanceColor.needsUpdate = true;
    markerMesh.count = mi;
    markerRandMesh.count = mi;
    markerMesh.visible = mi > 0;
    markerRandMesh.visible = mi > 0;
    markerMesh.instanceMatrix.needsUpdate = true;
    if (markerMesh.instanceColor) markerMesh.instanceColor.needsUpdate = true;
    markerRandMesh.instanceMatrix.needsUpdate = true;
  };

  const aktuellerAnteil = (): number => {
    const a = opt.tagesAnteil?.() ?? 0;
    return Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 0;
  };

  /**
   * Jedes Bild: Gruppe stetig weiterbewegen, solange sie sichtbar ist (auch in der Karte).
   * v4.3: Die Spieluhr wird in jedem Bild nachgezogen (auch in der Karte/Pause), damit sie
   * Pausen sauber erkennt und ueber den Tageswechsel hinweg nahtlos weiterlaeuft.
   */
  const schleife = (): void => {
    if (!aktiv) return;
    bild = requestAnimationFrame(schleife);
    const anteil = aktuellerAnteil();
    if (!gruppe.visible || (strecken.length === 0 && !vorschau)) return;
    schreibe(anteil);
  };

  const aktualisiere = (
    eintraege: readonly BewegungEintrag[],
    staedte: Readonly<Record<string, BewegungsStadt>>,
    wege?: Readonly<Record<string, readonly BewegungsPunkt[] | null | undefined>>,
  ): void => {
    const maxBewegungen = Math.max(1, Math.floor(opt.maxBewegungen?.() ?? MAX_BEWEGUNGEN_3D));
    const auswahl = waehleBewegungen(eintraege, maxBewegungen);
    strecken = baueBewegungsStrecken(auswahl, staedte, wege);
    gezeichnet = strecken.length;
    schreibe(aktuellerAnteil());
  };

  bild = requestAnimationFrame(schleife);

  return {
    gruppe,
    aktualisiere,
    setzeVorschau(neu: BewegungsVorschau | null): void {
      vorschau = neu
        ? {
            von: {...neu.von},
            nach: {...neu.nach},
            pfad: neu.pfad ? neu.pfad.map((p) => ({...p})) : null,
            anzahl: Math.max(0, Math.round(neu.anzahl)),
            einheit: neu.einheit,
            farbe: neu.farbe,
          }
        : null;
      schreibe(aktuellerAnteil());
    },
    wegeLage(): {linienDreiecke: number; zielringe: number; vorschauAktiv: boolean} {
      return {linienDreiecke, zielringe, vorschauAktiv: Boolean(vorschau)};
    },
    anzahl(): number {
      return gezeichnet;
    },
    figuren(): number {
      return figurAnzahl;
    },
    zahlen(): BewegungsZahl[] {
      return zahlAnzeigen.map((z) => ({...z}));
    },
    entsorge(): void {
      aktiv = false;
      cancelAnimationFrame(bild);
      for (const eintrag of zahlSprites) {
        gruppe.remove(eintrag.sprite);
        eintrag.material.dispose();
      }
      for (const textur of zahlTexturen.values()) textur.dispose();
      zahlTexturen.clear();
      zahlSprites.length = 0;
      if (vorschauSprite) {
        gruppe.remove(vorschauSprite.sprite);
        vorschauSprite.material.dispose();
        vorschauSprite = null;
      }
      linienGeo.dispose();
      linienMat.dispose();
      gruppe.remove(linienMesh);
      for (const art of EINHEIT_ARTEN) {
        const eintrag = figurenMeshes.get(art);
        if (eintrag) gruppe.remove(eintrag.mesh, eintrag.rand);
      }
      for (const geo of einheitGeos.values()) geo.dispose();
      einheitGeos.clear();
      figurenMeshes.clear();
      klecksGeo.dispose();
      markerGeo.dispose();
      material.dispose();
      randMaterial.dispose();
      klecksMaterial.dispose();
      markerMat.dispose();
      markerRandMat.dispose();
      gruppe.remove(klecksMesh, markerMesh, markerRandMesh);
    },
  };
}
