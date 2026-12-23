// Ländernamen groß und gebogen auf dem Boden der 3D-Karte von "Europa-Krone" (v5.0).
// Eigene, scharfe Namen-Ebene über dem Boden: je Land ein gebogenes Schriftband
// (Bogen wie auf einem Globus), gebündelt in EINEM Bildspeicher und EINEM Netz.
// Die Platzsuche ist rein rechnerisch (ohne DOM) und damit testbar.
import * as THREE from 'three';
import {parsePath} from '../lib/geo';
import {landSchriftText, punktImLand} from './landnamen';
import {WELT_SKALA, weltMasse} from './welt';

/** Aufbau des Namens-Bildspeichers: 4 Spalten x 12 Zeilen = 48 Zellen. */
export const LANDNAME_ATLAS = {
  spalten: 4,
  zeilen: 12,
  zelleBreite: 768,
  zelleHoehe: 120,
} as const;

/** v5.7: Größte und kleinste Buchstabenhöhe auf dem Boden (Meter, Maßstab 6 m). */
export const LANDNAME_MAX_HOEHE = 4.5;
export const LANDNAME_MIN_HOEHE = 0.9;
/** Kleinste Buchstabenhöhe für Zwergstaaten (deutlich kleiner, dafür lesbar). */
export const LANDNAME_KLEIN_MIN_HOEHE = 0.28;
/** Bis zu dieser Fläche (m²) gilt ein Land als Zwergstaat und darf mit dem Namen überstehen. */
export const LANDNAME_KLEIN_FLAECHE_M2 = 6;
/** Bogenhöhe im Verhältnis zur Schriftbreite. */
export const LANDNAME_BOGEN_ANTEIL = 0.1;
/** Zeichenbreite je Meter Buchstabenhöhe (fette Schrift). */
const ZEICHEN_VORSCHUB = 0.76;
const FONT_STACK = '"Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';

export interface LandnameEingabe {
  id: string;
  name: string;
  /** Kartenpfad in Karten-Einheiten (wie in EUROPA_MAP). */
  pfad: string;
}

export interface LandnamePlatz {
  id: string;
  text: string;
  /** Mitte des Schriftbands in Weltmetern (x rechts, z nach Süden). */
  cx: number;
  cz: number;
  /** Größe der Namensfläche in Metern. */
  breite: number;
  hoehe: number;
  /** Buchstabenhöhe und Bogenhöhe in Metern. */
  hoeheBuchstabe: number;
  bogen: number;
  /** Leserichtung und "oben" der Schrift auf dem Boden (Einheitsvektoren in XZ). */
  richtung: {x: number; z: number};
  oben: {x: number; z: number};
  /** Zelle im Bildspeicher. */
  zelle: number;
}

interface Rechteck {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
  flaeche: number;
}

function groesstesRechteck(pfad: string): Rechteck | null {
  let beste: Rechteck | null = null;
  for (const ring of parsePath(pfad)) {
    if (ring.length < 3) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const flaeche = (maxX - minX) * (maxY - minY);
    if (!beste || flaeche > beste.flaeche) {
      beste = {minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, flaeche};
    }
  }
  return beste;
}

/** Rein rechnerischer Text für den Boden (Großbuchstaben, ohne Leerzeichen). */
export function landnameBodenText(landId: string, name: string): string {
  return landSchriftText(landId, name).replace(/\s+/g, '');
}

/**
 * Sucht den besten Platz für den gebogenen Ländernamen im Land.
 * Gibt null zurück, wenn kein Buchstabe im Land liegen würde.
 */
export function landnamePlatz(land: LandnameEingabe, zelle: number): LandnamePlatz | null {
  const text = landnameBodenText(land.id, land.name);
  const zeichen = [...text];
  if (zeichen.length === 0) return null;
  const festland = groesstesRechteck(land.pfad);
  if (!festland) return null;
  const bboxW = (festland.maxX - festland.minX) * WELT_SKALA;
  const bboxH = (festland.maxY - festland.minY) * WELT_SKALA;
  if (bboxW <= 0 || bboxH <= 0) return null;
  // v5.2: Winzige Zwergstaaten bekommen einen kleinen Namen, der überstehen darf.
  const klein = bboxW * bboxH < LANDNAME_KLEIN_FLAECHE_M2;

  const senkrecht = bboxH > bboxW * 1.15;
  const richtung = senkrecht ? {x: 0, z: -1} : {x: 1, z: 0};
  const oben = senkrecht ? {x: -1, z: 0} : {x: 0, z: -1};
  const laenge = senkrecht ? bboxH : bboxW;
  const quer = senkrecht ? bboxW : bboxH;
  const n = zeichen.length;

  // Buchstabenhöhe: begrenzt durch die Länge in Leserichtung und die Breite quer dazu.
  // v5.8: "DEUTSCHLAND" etwas kleiner, damit der ganze Name an der Startposition (Berlin) ins Bild passt.
  const hoeheMax = land.id === 'DE' ? 2.6 : LANDNAME_MAX_HOEHE;
  let hoehe = Math.min(
    hoeheMax,
    (laenge * 0.95) / (n * ZEICHEN_VORSCHUB),
    (quer * 0.95) / (1 + LANDNAME_BOGEN_ANTEIL * n * ZEICHEN_VORSCHUB),
  );
  hoehe = Math.max(klein ? LANDNAME_KLEIN_MIN_HOEHE : LANDNAME_MIN_HOEHE, hoehe);
  const vorschub = ZEICHEN_VORSCHUB * hoehe;
  const gesamt = n * vorschub;
  const bogen = gesamt * LANDNAME_BOGEN_ANTEIL;
  const radius = bogen > 1e-4 ? (gesamt * gesamt) / (8 * bogen) + bogen / 2 : 1e6;
  const hoeheDecal = hoehe * 1.7 + bogen;
  const breiteDecal = hoeheDecal * (LANDNAME_ATLAS.zelleBreite / LANDNAME_ATLAS.zelleHoehe);

  const halbBreiteKarte = (festland.maxX - festland.minX) / 2;
  const halbHoeheKarte = (festland.maxY - festland.minY) / 2;

  const pruefe = (mx: number, my: number): {drin: number; alle: boolean} => {
    let drin = 0;
    for (let i = 0; i < n; i++) {
      const u = -gesamt / 2 + (i + 0.5) * vorschub;
      const a = u / radius;
      const lu = radius * Math.sin(a);
      const lv = bogen - radius * (1 - Math.cos(a));
      // lu/lv sind Meter, mx/my Karten-Einheiten (1 Einheit = WELT_SKALA Meter).
      const wx = mx + (richtung.x * lu + oben.x * lv) / WELT_SKALA;
      const wy = my + (richtung.z * lu + oben.z * lv) / WELT_SKALA;
      if (punktImLand(land.pfad, wx, wy)) drin += 1;
    }
    return {drin, alle: drin === n};
  };

  // Kandidaten rund um die Mitte des Festlands, der Mitte am nächsten zuerst.
  let beste: {mx: number; my: number; drin: number} | null = null;
  if (klein) {
    // Zwergstaaten sind kleiner als die Schrift: Name mittig auf das Land setzen.
    beste = {mx: festland.cx, my: festland.cy, drin: 0};
  } else {
    // v5.8: "DEUTSCHLAND" etwas nach Osten/Norden setzen, damit der große Name nicht hinter
    // der Spielfigur (Start bei Berlin) und am linken Bildrand verschwindet.
    const mitteX = land.id === 'DE' ? festland.cx + halbBreiteKarte * 0.3 : festland.cx;
    const mitteY = land.id === 'DE' ? festland.cy - halbHoeheKarte * 0.58 : festland.cy;
    const kandidaten: {mx: number; my: number; abstand: number}[] = [];
    for (let ix = -3; ix <= 3; ix++) {
      for (let iy = -3; iy <= 3; iy++) {
        const mx = mitteX + (ix / 3) * halbBreiteKarte * 0.45;
        const my = mitteY + (iy / 3) * halbHoeheKarte * 0.45;
        kandidaten.push({mx, my, abstand: Math.hypot(ix, iy)});
      }
    }
    kandidaten.sort((a, b) => a.abstand - b.abstand);
    for (const k of kandidaten) {
      const {drin, alle} = pruefe(k.mx, k.my);
      if (!beste || drin > beste.drin) beste = {mx: k.mx, my: k.my, drin};
      if (alle) break;
    }
    if (!beste || beste.drin === 0) return null;
    // Bei sehr kleinen Ländern lieber keinen Namen als einen, der nur im Nachbarland steht.
    if (beste.drin < Math.ceil(n * 0.5) && bboxW * bboxH < 160) return null;
  }

  const {halbBreite, halbTiefe} = weltMasse();
  return {
    id: land.id,
    text,
    cx: beste.mx * WELT_SKALA - halbBreite,
    cz: beste.my * WELT_SKALA - halbTiefe,
    breite: breiteDecal,
    hoehe: hoeheDecal,
    hoeheBuchstabe: hoehe,
    bogen,
    richtung,
    oben,
    zelle,
  };
}

/** Sucht für alle Länder die Namensplätze (Reihenfolge wie in der Karte). */
export function landnamenPlaetze(laender: readonly LandnameEingabe[]): LandnamePlatz[] {
  const plaetze: LandnamePlatz[] = [];
  for (const land of laender) {
    if (plaetze.length >= LANDNAME_ATLAS.spalten * LANDNAME_ATLAS.zeilen) break;
    const platz = landnamePlatz(land, plaetze.length);
    if (platz) plaetze.push(platz);
  }
  return plaetze;
}

export interface LandnamenAtlas {
  textur: THREE.CanvasTexture;
  entfernen(): void;
}

/** Malt alle gebogenen Ländernamen in einen Bildspeicher (2048 x 960). Ohne DOM null. */
export function erstelleLandnamenAtlas(plaetze: readonly LandnamePlatz[]): LandnamenAtlas | null {
  if (typeof document === 'undefined') return null;
  const {spalten, zeilen, zelleBreite, zelleHoehe} = LANDNAME_ATLAS;
  const canvas = document.createElement('canvas');
  canvas.width = spalten * zelleBreite;
  canvas.height = zeilen * zelleHoehe;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const platz of plaetze) {
    const spalte = platz.zelle % spalten;
    const zeile = Math.floor(platz.zelle / spalten);
    if (zeile >= zeilen) continue;
    const x0 = spalte * zelleBreite;
    const y0 = zeile * zelleHoehe;
    const k = zelleBreite / platz.breite; // Pixel je Meter
    const zeichen = [...platz.text];
    const hPx = platz.hoeheBuchstabe * k;
    const fontPx = hPx / 0.72;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, zelleBreite, zelleHoehe);
    ctx.clip();
    ctx.font = `900 ${fontPx.toFixed(1)}px ${FONT_STACK}`;
    const breiten = zeichen.map((z) => ctx.measureText(z).width);
    const summe = breiten.reduce((a, b) => a + b, 0) || 1;
    const gesamtPx = zeichen.length * ZEICHEN_VORSCHUB * platz.hoeheBuchstabe * k;
    const bogenPx = platz.bogen * k;
    const radiusPx = bogenPx > 0.2 ? (gesamtPx * gesamtPx) / (8 * bogenPx) + bogenPx / 2 : 1e7;
    const cx = x0 + zelleBreite / 2;
    const mitteY = y0 + zelleHoehe / 2;
    const yEnde = mitteY + bogenPx;
    const aMax = gesamtPx / 2 / radiusPx;
    // v5.8: deckende, kräftige Schrift mit dunklem Rand – so bleibt "DEUTSCHLAND" scharf und lesbar.
    ctx.lineWidth = Math.max(2, fontPx * 0.15);
    ctx.strokeStyle = 'rgba(20, 26, 36, 0.72)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    let lauf = 0;
    for (let i = 0; i < zeichen.length; i++) {
      const anteil = (lauf + breiten[i] / 2) / summe; // 0 bis 1
      const u = (anteil - 0.5) * gesamtPx;
      const a = u / radiusPx;
      const px = cx + radiusPx * Math.sin(a);
      const py = yEnde - radiusPx * Math.cos(a) + radiusPx * Math.cos(aMax);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a);
      ctx.strokeText(zeichen[i], 0, 0);
      ctx.fillText(zeichen[i], 0, 0);
      ctx.restore();
      lauf += breiten[i];
    }
    ctx.restore();
  }

  const textur = new THREE.CanvasTexture(canvas);
  textur.colorSpace = THREE.SRGBColorSpace;
  textur.anisotropy = 16;
  textur.generateMipmaps = true;
  textur.minFilter = THREE.LinearMipmapLinearFilter;
  textur.magFilter = THREE.LinearFilter;
  textur.wrapS = THREE.ClampToEdgeWrapping;
  textur.wrapT = THREE.ClampToEdgeWrapping;
  return {
    textur,
    entfernen(): void {
      textur.dispose();
    },
  };
}

export interface LandnamenEbene {
  mesh: THREE.Mesh;
  atlas: LandnamenAtlas;
  plaetze: readonly LandnamePlatz[];
  entsorgen(): void;
}

/** Baut die Namen-Ebene (ein Netz, ein Aufruf) aus den gefundenen Plätzen. Ohne DOM null. */
export function erstelleLandnamenEbene(plaetze: readonly LandnamePlatz[]): LandnamenEbene | null {
  const atlas = erstelleLandnamenAtlas(plaetze);
  if (!atlas) return null;
  const {spalten, zeilen, zelleBreite, zelleHoehe} = LANDNAME_ATLAS;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let basis = 0;
  for (const platz of plaetze) {
    const spalte = platz.zelle % spalten;
    const zeile = Math.floor(platz.zelle / spalten);
    if (zeile >= zeilen) continue;
    const u0 = (spalte * zelleBreite) / (spalten * zelleBreite);
    const u1 = ((spalte + 1) * zelleBreite) / (spalten * zelleBreite);
    const v1 = 1 - (zeile * zelleHoehe) / (zeilen * zelleHoehe);
    const v0 = 1 - ((zeile + 1) * zelleHoehe) / (zeilen * zelleHoehe);
    const hb = platz.breite / 2;
    const hh = platz.hoehe / 2;
    const ecken: [number, number, number, number][] = [
      [-hb, -hh, u0, v0], // unten links
      [hb, -hh, u1, v0], // unten rechts
      [hb, hh, u1, v1], // oben rechts
      [-hb, hh, u0, v1], // oben links
    ];
    for (const [u, v, tu, tv] of ecken) {
      pos.push(platz.cx + platz.richtung.x * u + platz.oben.x * v, 0, platz.cz + platz.richtung.z * u + platz.oben.z * v);
      nor.push(0, 1, 0);
      uv.push(tu, tv);
    }
    // Fläche so drehen, dass die Normale nach oben (+Y) zeigt.
    const ax = pos[(basis + 1) * 3] - pos[basis * 3];
    const az = pos[(basis + 1) * 3 + 2] - pos[basis * 3 + 2];
    const bx = pos[(basis + 2) * 3] - pos[basis * 3];
    const bz = pos[(basis + 2) * 3 + 2] - pos[basis * 3 + 2];
    const ny = az * bx - ax * bz;
    if (ny >= 0) idx.push(basis, basis + 1, basis + 2, basis, basis + 2, basis + 3);
    else idx.push(basis, basis + 2, basis + 1, basis, basis + 3, basis + 2);
    basis += 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.MeshLambertMaterial({
    map: atlas.textur,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'landnamen';
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  mesh.userData.keinSchatten = true;
  return {
    mesh,
    atlas,
    plaetze,
    entsorgen(): void {
      geo.dispose();
      mat.dispose();
      atlas.entfernen();
    },
  };
}
