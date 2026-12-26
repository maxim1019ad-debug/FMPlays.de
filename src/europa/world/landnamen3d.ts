// Ländernamen groß und gerade auf dem Boden der 3D-Karte von "Europa-Krone" (v5.0, v5.12 gerade).
// Eigene, scharfe Namen-Ebene über dem Boden: je Land ein flaches, gerades Schriftband,
// gebündelt in EINEM Bildspeicher und EINEM Netz.
// Die Platzsuche ist rein rechnerisch (ohne DOM) und damit testbar.
import * as THREE from 'three';
import {parsePath} from '../lib/geo';
import {landSchriftText, punktImLand} from './landnamen';
import {WELT_SKALA, weltMasse} from './welt';

/** v7.1: Ein gemeinsamer 2048er-Bildspeicher: 4 Spalten x 16 Zeilen = 64 Zellen (2048 x 2048). */
export const LANDNAME_ATLAS = {
  spalten: 4,
  zeilen: 16,
  zelleBreite: 512,
  zelleHoehe: 128,
} as const;

/** v5.7: Größte und kleinste Buchstabenhöhe auf dem Boden (Meter, Maßstab 6 m). */
export const LANDNAME_MAX_HOEHE = 4.5;
export const LANDNAME_MIN_HOEHE = 0.9;
/** Kleinste Buchstabenhöhe für Zwergstaaten (deutlich kleiner, dafür lesbar). */
export const LANDNAME_KLEIN_MIN_HOEHE = 0.28;
/** Bis zu dieser Fläche (m²) gilt ein Land als Zwergstaat und darf mit dem Namen überstehen. */
export const LANDNAME_KLEIN_FLAECHE_M2 = 6;
/** v5.12: Bogenhöhe im Verhältnis zur Schriftbreite: 0 = alle Namen liegen gerade und flach wie "DEUTSCHLAND". */
export const LANDNAME_BOGEN_ANTEIL = 0;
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
 * Sucht den besten Platz für den geraden Ländernamen im Land.
 * Gibt null zurück, wenn kein Buchstabe im Land liegen würde oder der Name im Meer läge.
 * `istAnderesLand` (optional) prüft Kartenpunkte auf irgendein Land; fehlt sie, wird nur das eigene Land geprüft.
 */
export function landnamePlatz(
  land: LandnameEingabe,
  zelle: number,
  istAnderesLand?: (mx: number, my: number) => boolean,
): LandnamePlatz | null {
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
  // v5.12: gerade Schrift braucht keine Bogenhöhe.
  const basisHoehe = Math.max(
    klein ? LANDNAME_KLEIN_MIN_HOEHE : LANDNAME_MIN_HOEHE,
    Math.min(LANDNAME_MAX_HOEHE, (laenge * 0.95) / (n * ZEICHEN_VORSCHUB), quer * 0.95),
  );
  const bogen = 0;
  const halbBreiteKarte = (festland.maxX - festland.minX) / 2;
  const halbHoeheKarte = (festland.maxY - festland.minY) / 2;

  // Kandidaten rund um die Mitte des Festlands, der Mitte am nächsten zuerst.
  let beste: {mx: number; my: number; drin: number; imMeer: number} | null = null;
  let hoehe = basisHoehe;
  if (klein) {
    // Zwergstaaten sind kleiner als die Schrift: Name mittig auf das Land setzen.
    beste = {mx: festland.cx, my: festland.cy, drin: 0, imMeer: 0};
  } else {
    const kandidaten: {mx: number; my: number; abstand: number}[] = [];
    for (let ix = -3; ix <= 3; ix++) {
      for (let iy = -3; iy <= 3; iy++) {
        const mx = festland.cx + (ix / 3) * halbBreiteKarte * 0.55;
        const my = festland.cy + (iy / 3) * halbHoeheKarte * 0.55;
        kandidaten.push({mx, my, abstand: Math.hypot(ix, iy)});
      }
    }
    kandidaten.sort((a, b) => a.abstand - b.abstand);
    // v5.12: erst volle Größe; passt der gerade Name nirgends ganz aufs Land, wird er kleiner.
    for (const faktor of [1, 0.8, 0.65, 0.5, 0.4]) {
      hoehe = Math.max(LANDNAME_MIN_HOEHE, basisHoehe * faktor);
      const vorschub = ZEICHEN_VORSCHUB * hoehe;
      const gesamt = n * vorschub;
      const pruefe = (mx: number, my: number): {drin: number; alle: boolean; imMeer: number} => {
        let drin = 0;
        let imMeer = 0;
        for (let i = 0; i < n; i++) {
          const u = -gesamt / 2 + (i + 0.5) * vorschub;
          // lu/lv sind Meter, mx/my Karten-Einheiten (1 Einheit = WELT_SKALA Meter).
          const wx = mx + (richtung.x * u) / WELT_SKALA;
          const wy = my + (richtung.z * u) / WELT_SKALA;
          if (punktImLand(land.pfad, wx, wy)) drin += 1;
          else if (istAnderesLand && !istAnderesLand(wx, wy)) imMeer += 1;
        }
        return {drin, alle: drin === n, imMeer};
      };
      for (const k of kandidaten) {
        const r = pruefe(k.mx, k.my);
        // Buchstaben im Meer zählen stark negativ, damit der Name auf dem Land bleibt.
        const rang = r.drin * 100 - r.imMeer * 250;
        const rangAlt = beste ? beste.drin * 100 - beste.imMeer * 250 : -Infinity;
        if (!beste || rang > rangAlt) beste = {mx: k.mx, my: k.my, drin: r.drin, imMeer: r.imMeer};
        if (r.alle && r.imMeer === 0) break;
      }
      if (beste && beste.drin > 0 && beste.imMeer === 0) break;
    }
    if (!beste || beste.drin === 0) return null;
    // v5.12: kein Name, der ins Meer ragt (Zwergstaaten dürfen wie bisher überstehen).
    if (beste.imMeer > 0) return null;
    // Bei sehr kleinen Ländern lieber keinen Namen als einen, der nur im Nachbarland steht.
    if (beste.drin < Math.ceil(n * 0.5) && bboxW * bboxH < 160) return null;
  }
  const hoeheDecal = hoehe * 1.7;
  const breiteDecal = hoeheDecal * (LANDNAME_ATLAS.zelleBreite / LANDNAME_ATLAS.zelleHoehe);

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

/** Prüfer "irgendein Land" in Karten-Einheiten (für die Meer-Prüfung der Namen). */
function baueSammelland(laender: readonly LandnameEingabe[]): (mx: number, my: number) => boolean {
  const ringe: {punkte: [number, number][]; minX: number; maxX: number; minY: number; maxY: number}[] = [];
  for (const land of laender) {
    for (const ring of parsePath(land.pfad)) {
      if (ring.length < 3) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      ringe.push({punkte: ring, minX, maxX, minY, maxY});
    }
  }
  return (mx: number, my: number): boolean => {
    for (const r of ringe) {
      if (mx < r.minX || mx > r.maxX || my < r.minY || my > r.maxY) continue;
      let drin = false;
      const ring = r.punkte;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, ay] = ring[i];
        const [bx, by] = ring[j];
        if (ay > my !== by > my && mx < ((bx - ax) * (my - ay)) / (by - ay) + ax) drin = !drin;
      }
      if (drin) return true;
    }
    return false;
  };
}

/** Sucht für alle Länder die Namensplätze (Reihenfolge wie in der Karte). */
export function landnamenPlaetze(laender: readonly LandnameEingabe[]): LandnamePlatz[] {
  const plaetze: LandnamePlatz[] = [];
  const istLand = baueSammelland(laender);
  for (const land of laender) {
    if (plaetze.length >= LANDNAME_ATLAS.spalten * LANDNAME_ATLAS.zeilen) break;
    const platz = landnamePlatz(land, plaetze.length, istLand);
    if (platz) plaetze.push(platz);
  }
  return plaetze;
}

export interface LandnamenAtlas {
  textur: THREE.CanvasTexture;
  entfernen(): void;
}

/** Malt alle Ländernamen in einen gemeinsamen Bildspeicher (2048 x 2048). Ohne DOM null. */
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

/** v7.1: Felder je Namensfläche (Länge x Breite); die Fläche wird aufs Gelände gelegt. */
export const LANDNAME_FELDER = {x: 6, y: 2} as const;
/** Abstand der Namensfläche über dem Boden (Meter, gegen Flackern). */
export const LANDNAME_HOEHE_UEBER_BODEN = 0.05;

/** Baut die Namen-Ebene (ein Netz, ein Aufruf) aus den gefundenen Plätzen. Ohne DOM null. */
export function erstelleLandnamenEbene(
  plaetze: readonly LandnamePlatz[],
  hoeheBei?: (x: number, z: number) => number,
): LandnamenEbene | null {
  const atlas = erstelleLandnamenAtlas(plaetze);
  if (!atlas) return null;
  const {spalten, zeilen, zelleBreite, zelleHoehe} = LANDNAME_ATLAS;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const fx = LANDNAME_FELDER.x;
  const fy = LANDNAME_FELDER.y;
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
    // In Felder geteilt: jeder Eckpunkt sitzt auf dem Gelände (terrainY), damit der Name
    // über Hügel und Berge sauber aufliegt.
    const basis = pos.length / 3;
    for (let iy = 0; iy <= fy; iy++) {
      for (let ix = 0; ix <= fx; ix++) {
        const u = -hb + (ix / fx) * platz.breite;
        const v = -hh + (iy / fy) * platz.hoehe;
        const x = platz.cx + platz.richtung.x * u + platz.oben.x * v;
        const z = platz.cz + platz.richtung.z * u + platz.oben.z * v;
        const y = (hoeheBei ? Math.max(0, hoeheBei(x, z)) : 0) + LANDNAME_HOEHE_UEBER_BODEN;
        pos.push(x, y, z);
        nor.push(0, 1, 0);
        uv.push(u0 + (ix / fx) * (u1 - u0), v0 + (iy / fy) * (v1 - v0));
      }
    }
    const zeileBreite = fx + 1;
    for (let iy = 0; iy < fy; iy++) {
      for (let ix = 0; ix < fx; ix++) {
        const a = basis + iy * zeileBreite + ix;
        const b = a + 1;
        const c = b + zeileBreite;
        const d = a + zeileBreite;
        // Fläche so drehen, dass die Normale nach oben (+Y) zeigt.
        const ax = pos[b * 3] - pos[a * 3];
        const az = pos[b * 3 + 2] - pos[a * 3 + 2];
        const bx = pos[c * 3] - pos[a * 3];
        const bz = pos[c * 3 + 2] - pos[a * 3 + 2];
        const ny = az * bx - ax * bz;
        if (ny >= 0) idx.push(a, b, c, a, c, d);
        else idx.push(a, c, b, a, d, c);
      }
    }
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
