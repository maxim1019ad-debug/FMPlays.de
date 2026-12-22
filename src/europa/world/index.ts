// Schnittstelle der 3D-Laufwelt von "Europa-Krone" für die Seite /europa.
// Die Seite ruft starteLaufwelt() auf und arbeitet danach nur mit dem zurückgegebenen Laufwelt-Objekt.
import * as THREE from 'three';
import {EUROPA_MAP} from '../lib/mapData';
import {Avatar} from './avatar';
import {Eingabe} from './eingabe';
import {
  FIGUR_RADIUS,
  LAUF_TEMPO,
  SCHWERKRAFT,
  schrittBewegung,
  sprungGeschwindigkeit,
  type EingabeVektor,
  type Kasten,
  type Koerper,
} from './bewegung';
import {
  KAMERA_LERP,
  KAMERA_VORLAUF_HOCH,
  begrenzeAbstand,
  dreheKamera,
  halteKameraAbstand,
  kameraPositionNah,
  kameraZiel,
  kameraZielVorlauf,
  standardAbstand,
  standardNeigung,
  zoomMitRadNah,
  type KameraHindernis,
  type KameraZustand,
  type Vektor3,
} from './kamera';
import {BAEUME_MOBIL, BAEUME_PC, verteileBaeume} from './baeume';
import {landSchriftDarstellung, landSchriftSegmente} from './landnamen';
import {landUnterBildschirm} from './landtreffer';
import {parsePath} from '../lib/geo';
import {flussBaender, reliefHoehe, verteileRelief, type ReliefPunkt} from './gelaende';
import {findeSchiffsrouten, schiffPosition} from './schiffe';
import {lokaleStunde, sonneFuerStunde, wolkenX} from './himmel';
import {
  WASSER_FARBE,
  WASSER_STRUKTUR,
  WELT_SKALA,
  begrenzeAufKarte,
  erstelleLandPruefer,
  kartenEinheitZuWelt,
  landFarbe,
  landPaletteFarbe,
  lonLatZuWelt,
  normalisiereLandId,
  pruefeFarbe,
  startPunktFuerLand,
  weltMasse,
  weltZuLonLat,
  zeichneKarte,
} from './welt';

export interface LaufweltOptionen {
  /** Land-ID, z. B. "DE" (Groß- oder Kleinschreibung ist egal). */
  landId: string;
  /** Startpunkt (z. B. Hauptstadt); ohne Angabe wird die Hauptstadt des Landes genutzt. */
  startStadt?: {lat: number; lon: number};
  /** Farbe der Figur und des eigenen Landes (#rrggbb). */
  farbe: string;
}

export interface Laufwelt {
  /** Hält die Laufwelt an und räumt alles auf. */
  stoppe(): void;
  /** Wechselt Land und Farbe (Karte und Figur werden neu eingefärbt). */
  setzeLand(landId: string, farbe: string): void;
  /** Setzt die Figur an geografische Koordinaten. */
  springeZu(lat: number, lon: number): void;
  /** Kamera wieder hinter die Figur setzen (Fokus-Knopf). */
  fokus(): void;
  /** Aktuelle Position der Figur in der Welt (für Städte-Labels und Nah-Ring). */
  avatarPosition(): {x: number; z: number};
  /** True, sobald das erste Bild gezeichnet wurde. */
  istBereit(): boolean;
  /** Aktuelle Position der Figur als Längen- und Breitengrad. */
  aktuellePosition(): {lat: number; lon: number};
  /** Kamera der Laufwelt (für Städte-Labels und Antipp-Prüfung). */
  readonly kamera: THREE.Camera;
  /** Wurzel der 3D-Welt (ziele[0] = Szene), an die eigene 3D-Inhalte gehängt werden. */
  readonly ziele: THREE.Object3D[];
  /** Hindernisse (Häuser, Türme) für die Kamerakollision setzen. */
  setzeHindernisse(hindernisse: readonly KameraHindernis[]): void;
  /** Land-ID der Plattform unter dem Bildschirmpunkt (x, y); radiusPx > 0 prüft großzügig für Finger. */
  landUnter(x: number, y: number, breite: number, hoehe: number, radiusPx?: number): string | null;
}

function istMobil(): boolean {
  if (typeof window === 'undefined') return false;
  const grob = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const klein = Math.min(window.screen?.width ?? 1280, window.screen?.height ?? 720) < 820;
  return grob || klein;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Wassertextur 128 x 128 mit heller, langsam scrollender Struktur. */
function erstelleWasserTextur(breite: number, tiefe: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = WASSER_FARBE;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = WASSER_STRUKTUR;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let reihe = 0; reihe < 5; reihe++) {
      const y0 = 14 + reihe * 26;
      ctx.beginPath();
      for (let px = 0; px <= 128; px += 8) {
        const py = y0 + Math.sin((px / 128) * Math.PI * 2 + reihe * 1.3) * 5;
        if (px === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // Kurze helle Wellenkämme.
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const cx = (i * 53 + 17) % 128;
      const cy = (i * 37 + 9) % 128;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(cx + 8, cy - 4, cx + 16, cy);
      ctx.stroke();
    }
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.wrapS = THREE.RepeatWrapping;
  textur.wrapT = THREE.RepeatWrapping;
  textur.colorSpace = THREE.SRGBColorSpace;
  // Kachel ~14 m.
  textur.repeat.set((breite * 4) / 14, (tiefe * 4) / 14);
  return textur;
}

/** Wassertextur für die Uferkante: helle Flachwasser-Zone um alle Küsten (transparent über tiefem Wasser). */
function erstelleUferTextur(breitePx: number, hoehePx: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = breitePx;
  canvas.height = hoehePx;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const {lonMin, lonMax, latMin, latMax, k} = EUROPA_MAP.view;
    const mapBreite = (lonMax - lonMin) * k;
    const mapHoehe = latMax - latMin;
    const s = Math.min(breitePx / mapBreite, hoehePx / mapHoehe);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const pfade: Path2D[] = [];
    for (const nachbar of EUROPA_MAP.neighbors) pfade.push(new Path2D(nachbar.path));
    for (const land of EUROPA_MAP.countries) pfade.push(new Path2D(land.path));
    // Außen: breiter Flachwasser-Saum, innen: heller flacher Uferrand.
    ctx.strokeStyle = '#6fc4ee';
    ctx.lineWidth = 1.0;
    for (const p of pfade) ctx.stroke(p);
    ctx.strokeStyle = '#9fdcf7';
    ctx.lineWidth = 0.45;
    for (const p of pfade) ctx.stroke(p);
    ctx.fillStyle = '#9fdcf7';
    for (const p of pfade) ctx.fill(p);
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.colorSpace = THREE.SRGBColorSpace;
  return textur;
}

/** Dünne helle Wellenlinien als transparente Textur (bewegt sich über das Wasser). */
function erstelleWellenTextur(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(225, 244, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const cx = (i * 47 + 13) % 128;
      const cy = (i * 71 + 21) % 128;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(cx + 7, cy - 4, cx + 14, cy);
      ctx.stroke();
    }
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.wrapS = THREE.RepeatWrapping;
  textur.wrapT = THREE.RepeatWrapping;
  textur.colorSpace = THREE.SRGBColorSpace;
  return textur;
}

/** Weiche Wolkenfläche (ein rundlicher weißer Fleck mit weichem Rand). */
function erstelleWolkenTextur(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 64, 64);
    const fleck = (cx: number, cy: number, r: number): void => {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    };
    fleck(24, 34, 20);
    fleck(40, 30, 22);
    fleck(32, 24, 16);
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.colorSpace = THREE.SRGBColorSpace;
  return textur;
}

/** Zwei Baumscheiben (2-stufige Krone) zu einer Geometrie mit Vertexfarben verbinden. */
function verschmelzeKronen(teile: {geo: THREE.BufferGeometry; farbe: THREE.Color}[]): THREE.BufferGeometry {
  const positionen: number[] = [];
  const normalen: number[] = [];
  const farben: number[] = [];
  for (const teil of teile) {
    const geo = teil.geo.index ? teil.geo.toNonIndexed() : teil.geo;
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      positionen.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (nor) normalen.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      farben.push(teil.farbe.r, teil.farbe.g, teil.farbe.b);
    }
    if (geo !== teil.geo) geo.dispose();
    teil.geo.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positionen, 3));
  if (normalen.length > 0) geo.setAttribute('normal', new THREE.Float32BufferAttribute(normalen, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(farben, 3));
  return geo;
}

interface BaumTeile {
  staemme: THREE.InstancedMesh;
  kronen: THREE.InstancedMesh;
  anzahl: number;
}

/** 1500 (Handy) bzw. 1700 (PC) Bäume: rund um Städte, an Küsten und in Gruppen, nur auf Land. */
function baueBaeume(anzahl: number, staedtePunkte: {x: number; z: number}[], land = erstelleLandPruefer(1024)): BaumTeile {
  const masse = weltMasse();
  const staemme = verteileBaeume({
    anzahl,
    staedte: staedtePunkte,
    istLand: land,
    halbBreite: masse.halbBreite,
    halbTiefe: masse.halbTiefe,
    rng: mulberry32(20261221),
  });

  // Stamm: Zylinder 0,26 hoch; Krone: zwei Kegel bis 1,0 hoch (Weltmassstab über Instanz-Skalierung).
  const stammGeo = new THREE.CylinderGeometry(0.05, 0.075, 0.26, 5);
  stammGeo.translate(0, 0.13, 0);
  const stammMat = new THREE.MeshLambertMaterial({color: 0x5c3d28});
  const untereKrone = new THREE.ConeGeometry(0.28, 0.48, 6);
  untereKrone.translate(0, 0.48, 0);
  const obereKrone = new THREE.ConeGeometry(0.2, 0.34, 6);
  obereKrone.translate(0, 0.83, 0);
  const kronenGeo = verschmelzeKronen([
    {geo: untereKrone, farbe: new THREE.Color('#2b7a30')},
    {geo: obereKrone, farbe: new THREE.Color('#3fa342')},
  ]);
  const kronenMat = new THREE.MeshLambertMaterial({vertexColors: true});

  const stammMesh = new THREE.InstancedMesh(stammGeo, stammMat, Math.max(1, staemme.length));
  const kronenMesh = new THREE.InstancedMesh(kronenGeo, kronenMat, Math.max(1, staemme.length));
  stammMesh.frustumCulled = false;
  kronenMesh.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < staemme.length; i++) {
    const b = staemme[i];
    quat.setFromAxisAngle(up, b.dreh);
    matrix.compose(new THREE.Vector3(b.x, 0, b.z), quat, new THREE.Vector3(b.breite, b.hoehe, b.breite));
    stammMesh.setMatrixAt(i, matrix);
    kronenMesh.setMatrixAt(i, matrix);
  }
  stammMesh.count = staemme.length;
  kronenMesh.count = staemme.length;
  stammMesh.instanceMatrix.needsUpdate = true;
  kronenMesh.instanceMatrix.needsUpdate = true;
  return {staemme: stammMesh, kronen: kronenMesh, anzahl: staemme.length};
}

interface LandNameEintrag {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  x: number;
  z: number;
}

interface LandNameTeile {
  gruppe: THREE.Group;
  eintraege: LandNameEintrag[];
  entsorgen: () => void;
}

interface ReliefTeile {
  gruppe: THREE.Group;
  punkte: ReliefPunkt[];
  entsorgen: () => void;
}

/** Berge (mit Schneespitze) und Hügel als zwei InstancedMeshes, Flüsse als flache Bänder. */
function baueRelief(staedtePunkte: {x: number; z: number}[], land: (x: number, z: number) => boolean, faktor: number): ReliefTeile {
  const masse = weltMasse();
  const gruppe = new THREE.Group();
  gruppe.name = 'relief';
  const punkte = verteileRelief({
    staedte: staedtePunkte,
    istLand: land,
    halbBreite: masse.halbBreite,
    halbTiefe: masse.halbTiefe,
    rng: mulberry32(20261222),
    faktor,
  });
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  const bergPunkte = punkte.filter((p) => p.art === 'berg');
  const huegelPunkte = punkte.filter((p) => p.art === 'huegel');
  const geometrien: THREE.BufferGeometry[] = [];
  const materialien: THREE.Material[] = [];

  if (bergPunkte.length > 0) {
    // Einfacher Kegel, oben etwas abgerundet, mit hellem Schnee.
    const fels = new THREE.ConeGeometry(1, 0.82, 6);
    fels.translate(0, 0.41, 0);
    const schnee = new THREE.ConeGeometry(0.36, 0.36, 6);
    schnee.translate(0, 0.66, 0);
    const kappe = new THREE.SphereGeometry(0.14, 6, 4);
    kappe.scale(1, 0.85, 1);
    kappe.translate(0, 0.9, 0);
    const bergGeo = verschmelzeKronen([
      {geo: fels, farbe: new THREE.Color('#857e72')},
      {geo: schnee, farbe: new THREE.Color('#ffffff')},
      {geo: kappe, farbe: new THREE.Color('#ffffff')},
    ]);
    const bergMat = new THREE.MeshLambertMaterial({vertexColors: true});
    const berge = new THREE.InstancedMesh(bergGeo, bergMat, bergPunkte.length);
    berge.frustumCulled = false;
    for (let i = 0; i < bergPunkte.length; i++) {
      const p = bergPunkte[i];
      quat.setFromAxisAngle(up, i * 1.7);
      matrix.compose(new THREE.Vector3(p.x, 0, p.z), quat, new THREE.Vector3(p.radius, p.hoehe, p.radius));
      berge.setMatrixAt(i, matrix);
    }
    berge.instanceMatrix.needsUpdate = true;
    gruppe.add(berge);
    geometrien.push(bergGeo);
    materialien.push(bergMat);
  }

  if (huegelPunkte.length > 0) {
    const huegelGeo = new THREE.ConeGeometry(1, 1, 7);
    huegelGeo.translate(0, 0.5, 0);
    const huegelMat = new THREE.MeshLambertMaterial({color: 0xffffff});
    const huegel = new THREE.InstancedMesh(huegelGeo, huegelMat, huegelPunkte.length);
    huegel.frustumCulled = false;
    const farben = ['#4f7d3b', '#5d8c46', '#69934c'];
    const farbe = new THREE.Color();
    for (let i = 0; i < huegelPunkte.length; i++) {
      const p = huegelPunkte[i];
      quat.setFromAxisAngle(up, i * 2.3);
      matrix.compose(new THREE.Vector3(p.x, 0, p.z), quat, new THREE.Vector3(p.radius, p.hoehe, p.radius));
      huegel.setMatrixAt(i, matrix);
      huegel.setColorAt(i, farbe.set(farben[i % farben.length]));
    }
    huegel.instanceMatrix.needsUpdate = true;
    if (huegel.instanceColor) huegel.instanceColor.needsUpdate = true;
    gruppe.add(huegel);
    geometrien.push(huegelGeo);
    materialien.push(huegelMat);
  }

  // Flüsse: flache helle Bänder auf dem Boden.
  const band = flussBaender();
  const flussPositionen = new Float32Array((band.length / 2) * 3);
  for (let i = 0, j = 0; i < band.length; i += 2, j += 3) {
    flussPositionen[j] = band[i];
    flussPositionen[j + 1] = 0.06;
    flussPositionen[j + 2] = band[i + 1];
  }
  const flussGeo = new THREE.BufferGeometry();
  flussGeo.setAttribute('position', new THREE.BufferAttribute(flussPositionen, 3));
  flussGeo.computeVertexNormals();
  const flussMat = new THREE.MeshBasicMaterial({color: 0x8fd3f6, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide});
  const fluesse = new THREE.Mesh(flussGeo, flussMat);
  fluesse.frustumCulled = false;
  gruppe.add(fluesse);
  geometrien.push(flussGeo);
  materialien.push(flussMat);

  return {
    gruppe,
    punkte,
    entsorgen(): void {
      for (const g of geometrien) g.dispose();
      for (const m of materialien) m.dispose();
    },
  };
}

interface SchiffsTeile {
  mesh: THREE.InstancedMesh;
  routen: ReturnType<typeof findeSchiffsrouten>;
  entsorgen: () => void;
}

/** Kleine Schiffe auf Seerouten zwischen Küstenstädten (ein InstancedMesh). */
function baueSchiffe(staedtePunkte: {x: number; z: number; einwohner: number}[], land: (x: number, z: number) => boolean, maxAnzahl: number): SchiffsTeile {
  const routen = findeSchiffsrouten({
    staedte: staedtePunkte,
    istLand: land,
    maxAnzahl,
    rng: mulberry32(20261223),
  });
  const rumpf = new THREE.BoxGeometry(0.24, 0.1, 0.72);
  rumpf.translate(0, 0.05, 0);
  const mast = new THREE.BoxGeometry(0.05, 0.44, 0.05);
  mast.translate(0, 0.3, 0.02);
  const segel = new THREE.BoxGeometry(0.04, 0.3, 0.38);
  segel.translate(0, 0.4, -0.12);
  const geo = verschmelzeKronen([
    {geo: rumpf, farbe: new THREE.Color('#5b3b28')},
    {geo: mast, farbe: new THREE.Color('#e8e2d8')},
    {geo: segel, farbe: new THREE.Color('#f6f6f2')},
  ]);
  const mat = new THREE.MeshLambertMaterial({vertexColors: true});
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, routen.length));
  mesh.count = routen.length;
  mesh.frustumCulled = false;
  return {
    mesh,
    routen,
    entsorgen(): void {
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
}

interface WolkenTeile {
  mesh: THREE.InstancedMesh;
  daten: {x0: number; z: number; y: number; sx: number; sz: number; speed: number; yaw: number}[];
  texture: THREE.Texture;
  entsorgen: () => void;
}

/** Weiche Wolken hoch über der Karte, langsam nach Osten ziehend (ein InstancedMesh). */
function baueWolken(anzahl: number, halbBreite: number, halbTiefe: number): WolkenTeile {
  const texture = erstelleWolkenTextur();
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({map: texture, transparent: true, opacity: 0.5, depthWrite: false, fog: false, side: THREE.DoubleSide});
  const rng = mulberry32(20261224);
  const daten: WolkenTeile['daten'] = [];
  for (let i = 0; i < anzahl; i++) {
    const sx = 20 + rng() * 22;
    daten.push({
      x0: (rng() * 2 - 1) * halbBreite,
      z: (rng() * 2 - 1) * halbTiefe * 0.9,
      // Tiefer als früher, damit die Wolken im Blickfeld liegen und nicht nur über der Kamera schweben.
      y: 7 + rng() * 5,
      sx,
      sz: sx * (0.5 + rng() * 0.2),
      speed: 0.9 + rng() * 1.4,
      yaw: rng() * Math.PI * 2,
    });
  }
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, daten.length));
  mesh.count = daten.length;
  mesh.frustumCulled = false;
  return {
    mesh,
    daten,
    texture,
    entsorgen(): void {
      geo.dispose();
      mat.dispose();
      mesh.dispose();
      texture.dispose();
    },
  };
}

/**
 * Dünne, leicht durchsichtige Länderschrift flach im Boden (Y = 0,08 m), nur auf Land.
 * Große Länder tragen 2 bis 3 Schriftzüge zu je 3 bis 5 Buchstaben, verteilt im Land.
 * Deckkraft und Größe hängen vom Kameraabstand ab (im Nahbereich weg, fern blasser).
 */
function baueLandnamen(): LandNameTeile {
  const gruppe = new THREE.Group();
  gruppe.name = 'landnamen';
  const materialien: THREE.Material[] = [];
  const geometrien: THREE.BufferGeometry[] = [];
  const texturen: THREE.Texture[] = [];
  const eintraege: LandNameEintrag[] = [];
  const font = '600 96px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const mess = document.createElement('canvas');
  const mctx = mess.getContext('2d');
  if (!mctx) return {gruppe, eintraege, entsorgen(): void {}};
  mctx.font = font;
  const fontPx = 96;
  const ch = fontPx + 48;
  for (const land of EUROPA_MAP.countries) {
    const segmente = landSchriftSegmente(land.id, land.name, land.path);
    for (let i = 0; i < segmente.length; i++) {
      const segment = segmente[i];
      const text = segment.text;
      const textBreite = Math.ceil(mctx.measureText(text).width);
      const cw = Math.max(16, textBreite + 48);
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(20, 28, 38, 0.55)';
      ctx.strokeText(text, cw / 2, ch / 2 + 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, cw / 2, ch / 2 + 2);

      const textur = new THREE.CanvasTexture(canvas);
      textur.colorSpace = THREE.SRGBColorSpace;
      textur.anisotropy = 4;
      const planeH = segment.hoehe * (ch / (fontPx * 0.72));
      const planeW = planeH * (cw / ch);
      const geo = new THREE.PlaneGeometry(planeW, planeH);
      const mat = new THREE.MeshBasicMaterial({
        map: textur,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      const pos = kartenEinheitZuWelt(segment.cx, segment.cy);
      mesh.position.set(pos.x, 0.08 + (i % 3) * 0.004, pos.z);
      mesh.renderOrder = 1;
      gruppe.add(mesh);
      eintraege.push({mesh, mat, x: pos.x, z: pos.z});
      geometrien.push(geo);
      materialien.push(mat);
      texturen.push(textur);
    }
  }
  return {
    gruppe,
    eintraege,
    entsorgen(): void {
      for (const g of geometrien) g.dispose();
      for (const m of materialien) m.dispose();
      for (const t of texturen) t.dispose();
    },
  };
}

export function starteLaufwelt(container: HTMLElement, optionen: LaufweltOptionen): Laufwelt {
  const masse = weltMasse();
  const mobil = istMobil();

  // --- Renderer -------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({antialias: !mobil, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobil ? 1.5 : 2));
  renderer.shadowMap.enabled = false;
  const vorherTouchAction = container.style.touchAction;
  const vorherPosition = container.style.position;
  const vorherOverflow = container.style.overflow;
  if (typeof getComputedStyle === 'function' && getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
  }
  container.style.overflow = 'hidden';
  container.style.touchAction = 'none';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.outline = 'none';
  container.appendChild(renderer.domElement);

  const groesse = (): {w: number; h: number} => ({
    w: Math.max(1, container.clientWidth || window.innerWidth || 800),
    h: Math.max(1, container.clientHeight || window.innerHeight || 600),
  });
  let {w, h} = groesse();
  renderer.setSize(w, h, false);
  let mobilLayout = mobil;

  // --- Szene, Himmel, Nebel -------------------------------------------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7ec4f2');
  scene.fog = new THREE.Fog(0x9dd0f2, 130, 290);

  const camera = new THREE.PerspectiveCamera(mobil && h > w ? 58 : 50, w / h, 0.1, 400);

  const hemisphaere = new THREE.HemisphereLight(0xd8efff, 0x5a7052, 1.1);
  scene.add(hemisphaere);
  const sonne = new THREE.DirectionalLight(0xfff6e0, 1.0);
  sonne.position.set(-60, 80, 60);
  scene.add(sonne);

  // Sonnenstand passend zur lokalen Tageszeit (alle 30 s neu).
  let letzteSonne = -Infinity;
  const wendeSonneAn = (): void => {
    const stand = sonneFuerStunde(lokaleStunde());
    sonne.position.set(stand.richtung.x * 90, Math.max(8, stand.richtung.y * 90), stand.richtung.z * 90);
    sonne.intensity = stand.staerke;
    sonne.color.set(stand.lichtFarbe);
    hemisphaere.intensity = stand.himmelStaerke;
    (scene.background as THREE.Color).set(stand.himmelFarbe);
    if (scene.fog instanceof THREE.Fog) scene.fog.color.set(stand.nebelFarbe);
  };
  wendeSonneAn();

  // --- Wasser (Y = -0,35 m) mit scrollender Struktur und leichter Wellenbewegung ---
  const wasserTextur = erstelleWasserTextur(masse.breite, masse.tiefe);
  const wasserGeo = new THREE.PlaneGeometry(masse.breite * 4, masse.tiefe * 4);
  const wasserMat = new THREE.MeshLambertMaterial({color: 0x9fd2f5, map: wasserTextur});
  const wasser = new THREE.Mesh(wasserGeo, wasserMat);
  wasser.rotation.x = -Math.PI / 2;
  wasser.position.y = -0.35;
  wasser.renderOrder = -4;
  scene.add(wasser);

  // Dünne helle Wellenlinien, die schneller und versetzt über das Wasser ziehen.
  const wellenTextur = erstelleWellenTextur();
  wellenTextur.repeat.set(wasserTextur.repeat.x * 1.5, wasserTextur.repeat.y * 1.5);
  const wellenMat = new THREE.MeshBasicMaterial({map: wellenTextur, transparent: true, opacity: 0.5, depthWrite: false});
  const wellen = new THREE.Mesh(wasserGeo, wellenMat);
  wellen.rotation.x = -Math.PI / 2;
  wellen.position.y = -0.32;
  wellen.renderOrder = -3;
  scene.add(wellen);

  // --- Karte als Textur auf dem Boden (Y = 0) -------------------------------
  let landId = normalisiereLandId(optionen.landId);
  let farbe = pruefeFarbe(optionen.farbe, landFarbe(landId));

  const texBreite = mobil ? 1024 : 2048;
  const texHoehe = Math.round((texBreite * masse.tiefe) / masse.breite);
  const canvas = document.createElement('canvas');
  canvas.width = texBreite;
  canvas.height = texHoehe;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Zeichenfläche für die Karte fehlt.');
  // Die Karte nutzt immer die kräftige Länderpalette; `farbe` ist die Figurfarbe.
  zeichneKarte(ctx, texBreite, texHoehe, {landId, farbe: landPaletteFarbe(landId), transparentesWasser: true});

  const kartenTextur = new THREE.CanvasTexture(canvas);
  kartenTextur.colorSpace = THREE.SRGBColorSpace;
  kartenTextur.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  kartenTextur.needsUpdate = true;

  const bodenGeo = new THREE.PlaneGeometry(masse.breite, masse.tiefe, 1, 1);
  const bodenMat = new THREE.MeshLambertMaterial({map: kartenTextur, transparent: true});
  const boden = new THREE.Mesh(bodenGeo, bodenMat);
  boden.rotation.x = -Math.PI / 2;
  // Leicht über den Plattformen, damit die Karte (Farben, Grenzen, Küstensaum) oben liegt.
  boden.position.y = 0.02;
  scene.add(boden);

  // --- Länder als begehbare Plattformen: jede Fläche ist eine flache Platte mit eigener
  // Farbe und sichtbarer Kante über dem Wasser (Y = 0 oben, 0,7 m hoch). -----------------
  const plattformGruppe = new THREE.Group();
  plattformGruppe.name = 'landplattformen';
  const plattformMaterialien = new Map<string, THREE.MeshLambertMaterial>();
  const plattformGeos: THREE.BufferGeometry[] = [];
  const PLATTFORM_HOEHE = 0.7;
  for (const land of EUROPA_MAP.countries) {
    const farbeText = landPaletteFarbe(land.id);
    let material = plattformMaterialien.get(farbeText);
    if (!material) {
      // Seitenkante etwas dunkler als die Fläche: so hebt sich jede Plattform vom Wasser ab.
      material = new THREE.MeshLambertMaterial({color: new THREE.Color(farbeText).multiplyScalar(0.68)});
      plattformMaterialien.set(farbeText, material);
    }
    for (const ring of parsePath(land.path)) {
      if (ring.length < 3) continue;
      const form = new THREE.Shape();
      for (let i = 0; i < ring.length; i++) {
        const p = kartenEinheitZuWelt(ring[i][0], ring[i][1]);
        // Spiegeln an z, damit die Extrusion nach der Drehung um X an der richtigen Stelle liegt.
        if (i === 0) form.moveTo(p.x, -p.z);
        else form.lineTo(p.x, -p.z);
      }
      const geo = new THREE.ExtrudeGeometry(form, {depth: PLATTFORM_HOEHE, bevelEnabled: false, steps: 1, curveSegments: 1});
      geo.translate(0, -PLATTFORM_HOEHE, 0);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = -1;
      plattformGruppe.add(mesh);
      plattformGeos.push(geo);
    }
  }
  scene.add(plattformGruppe);

  // Flache Uferkante: helle Flachwasser-Zone, die unter dem Land liegt und nur am Saum sichtbar ist.
  const uferTextur = erstelleUferTextur(1024, Math.max(1, Math.round((1024 * masse.tiefe) / masse.breite)));
  const uferGeo = new THREE.PlaneGeometry(masse.breite, masse.tiefe);
  const uferMat = new THREE.MeshBasicMaterial({map: uferTextur, transparent: true, depthWrite: false});
  const ufer = new THREE.Mesh(uferGeo, uferMat);
  ufer.rotation.x = -Math.PI / 2;
  ufer.position.y = -0.22;
  ufer.renderOrder = -2;
  scene.add(ufer);

  // --- Länderschrift im Boden ------------------------------------------------
  const landnamen = baueLandnamen();
  scene.add(landnamen.gruppe);

  // --- Landprüfer, Bäume, Berge/Hügel/Flüsse, Schiffe, Wolken ---------------
  const landPruefer = erstelleLandPruefer(1024);
  const staedtePunkte = EUROPA_MAP.cities.map((c) => lonLatZuWelt(c.lon, c.lat));
  const baeume = baueBaeume(mobil ? BAEUME_MOBIL : BAEUME_PC, staedtePunkte, landPruefer);
  scene.add(baeume.staemme, baeume.kronen);

  const relief = baueRelief(staedtePunkte, landPruefer, mobil ? 0.6 : 1);
  scene.add(relief.gruppe);
  const reliefHindernisse: KameraHindernis[] = relief.punkte.map((p) => ({
    x: p.x,
    z: p.z,
    r: p.radius * (p.art === 'berg' ? 0.78 : 0.62),
    h: p.hoehe,
  }));
  const bodenHoehe = (x: number, z: number): number => reliefHoehe(x, z, relief.punkte);

  const schiffe = baueSchiffe(
    EUROPA_MAP.cities.map((c) => ({...lonLatZuWelt(c.lon, c.lat), einwohner: c.pop})),
    landPruefer,
    mobil ? 12 : 18,
  );
  scene.add(schiffe.mesh);

  const wolken = baueWolken(mobil ? 40 : 56, masse.halbBreite, masse.halbTiefe);
  scene.add(wolken.mesh);

  // --- Figur ----------------------------------------------------------------
  const avatar = new Avatar(farbe);
  const start = optionen.startStadt
    ? {lat: optionen.startStadt.lat, lon: optionen.startStadt.lon}
    : startPunktFuerLand(landId);
  const startWelt = lonLatZuWelt(start.lon, start.lat);
  // Die Figur startet etwas südlich der Stadtmitte, damit sie nicht in den Häusern steht.
  const startZ = startWelt.z + 3.9;
  const koerper: Koerper = {x: startWelt.x, y: 0, z: startZ, vy: 0, amBoden: true};
  scene.add(avatar.gruppe);

  // Weicher Blob-Schatten unter dem Avatar (Radius 0,95 m).
  const schattenGeo = new THREE.CircleGeometry(0.95, 24);
  schattenGeo.rotateX(-Math.PI / 2);
  const schattenMat = new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false});
  const avatarSchatten = new THREE.Mesh(schattenGeo, schattenMat);
  avatarSchatten.renderOrder = 2;
  scene.add(avatarSchatten);

  // --- Hindernisse für die Kamera: Berge/Hügel (fest) und Häuser/Türme (aus staedte3d) ---
  const kaesten: Kasten[] = [];
  let hausHindernisse: readonly KameraHindernis[] = [];
  let kameraSicher: Vektor3 | null = null;
  const naheHindernisse = (ziel: Vektor3, pos: Vektor3): KameraHindernis[] => {
    const liste: KameraHindernis[] = [];
    for (const h of reliefHindernisse) {
      const beiPos = Math.abs(h.x - pos.x) < h.r + 16 && Math.abs(h.z - pos.z) < h.r + 16;
      const beiZiel = Math.abs(h.x - ziel.x) < h.r + 16 && Math.abs(h.z - ziel.z) < h.r + 16;
      if (beiPos || beiZiel) liste.push(h);
    }
    for (const h of hausHindernisse) {
      const beiPos = Math.abs(h.x - pos.x) < h.r + 16 && Math.abs(h.z - pos.z) < h.r + 16;
      const beiZiel = Math.abs(h.x - ziel.x) < h.r + 16 && Math.abs(h.z - ziel.z) < h.r + 16;
      if (beiPos || beiZiel) liste.push(h);
    }
    return liste;
  };

  // --- Kamera-Zustand -------------------------------------------------------
  const kameraZustand: KameraZustand = {
    yaw: 0,
    neigung: standardNeigung(w, h, mobil),
    abstand: standardAbstand(w, h, mobil),
  };
  let nutzerZoom = false;
  let nutzerNeigung = false;
  // Hochformat: Blickziel etwas vor der Figur, damit sie tiefer im Bild sitzt.
  const blickVorlauf = (): number => (mobil && h > w ? KAMERA_VORLAUF_HOCH : 0);
  const zielFuerKamera = (): Vektor3 =>
    kameraZielVorlauf(kameraZiel(koerper), kameraZustand.yaw, blickVorlauf());
  // Figur schaut anfangs dorthin, wohin die Kamera blickt.
  avatar.setzeBlick(Math.atan2(-Math.sin(kameraZustand.yaw), -Math.cos(kameraZustand.yaw)));
  let zielGeglaettet: Vektor3 = zielFuerKamera();

  // --- Eingabe --------------------------------------------------------------
  const eingabe = new Eingabe({
    container,
    onKameraZiehen: (dx, dy) => {
      const neu = dreheKamera(kameraZustand, dx, dy);
      kameraZustand.yaw = neu.yaw;
      kameraZustand.neigung = neu.neigung;
      nutzerNeigung = true;
    },
    onRad: (deltaY) => {
      kameraZustand.abstand = zoomMitRadNah(kameraZustand.abstand, deltaY);
      nutzerZoom = true;
    },
  });

  // --- Größe ändern ---------------------------------------------------------
  // Das Bild füllt immer den ganzen Container (keine schwarzen Balken): Größe aus dem
  // sichtbaren Bereich (visualViewport, sonst Fenster), Seitenverhältnis der Kamera nachziehen.
  const setzeGroesse = (): void => {
    const neu = groesse();
    if (neu.w === w && neu.h === h && Math.abs(camera.aspect - neu.w / neu.h) < 1e-6) return;
    w = neu.w;
    h = neu.h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Hochformat am Handy: etwas weiterer Blickwinkel, damit Nation und Umgebung ins Bild passen.
    // Das Seitenverhältnis bleibt echt (aspect = w/h), nichts wird verzerrt.
    camera.fov = mobilLayout && h > w ? 58 : 50;
    camera.updateProjectionMatrix();
    if (!nutzerZoom) kameraZustand.abstand = standardAbstand(w, h, mobilLayout);
    if (!nutzerNeigung) kameraZustand.neigung = standardNeigung(w, h, mobilLayout);
  };
  const groesseNachziehen = (): void => {
    setzeGroesse();
    // Adressleiste ein/aus und Drehen brauchen manchmal einen Moment, bis die neue Größe steht.
    for (const ms of [60, 240, 600]) window.setTimeout(setzeGroesse, ms);
  };
  setzeGroesse();
  let beobachter: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    beobachter = new ResizeObserver(setzeGroesse);
    beobachter.observe(container);
  }
  const vv = window.visualViewport;
  window.addEventListener('resize', groesseNachziehen);
  window.addEventListener('orientationchange', groesseNachziehen);
  vv?.addEventListener('resize', groesseNachziehen);
  vv?.addEventListener('scroll', groesseNachziehen);

  // --- Hilfsfunktionen für außen -------------------------------------------
  const setzeFigurPosition = (): void => {
    avatar.gruppe.position.set(koerper.x, koerper.y, koerper.z);
    avatarSchatten.position.set(koerper.x, 0.085, koerper.z);
    const schattenSkala = Math.max(0.55, 1 - Math.min(0.45, koerper.y * 0.12));
    avatarSchatten.scale.set(schattenSkala, 1, schattenSkala);
  };
  setzeFigurPosition();

  const sprungGeschw = sprungGeschwindigkeit();
  let bereit = false;
  let aktiv = true;
  let letzteZeit = performance.now();
  let bildId = 0;
  let zeit = 0;
  const matrixTemp = new THREE.Matrix4();
  const quatTemp = new THREE.Quaternion();
  const upTemp = new THREE.Vector3(0, 1, 0);

  const neuesBild = (jetzt: number): void => {
    if (!aktiv) return;
    bildId = requestAnimationFrame(neuesBild);
    const dt = Math.min(0.05, Math.max(0, (jetzt - letzteZeit) / 1000));
    letzteZeit = jetzt;
    zeit += dt;

    // Sonnenstand gelegentlich aktualisieren (Tageszeit).
    if (zeit - letzteSonne > 30) {
      letzteSonne = zeit;
      wendeSonneAn();
    }

    // Wasser langsam scrollen, Wellenlinien schneller und gegenläufig.
    wasserTextur.offset.x = (wasserTextur.offset.x + dt * 0.012) % 1;
    wasserTextur.offset.y = (wasserTextur.offset.y + dt * 0.007) % 1;
    wellenTextur.offset.x = (wellenTextur.offset.x - dt * 0.021) % 1;
    wellenTextur.offset.y = (wellenTextur.offset.y + dt * 0.013) % 1;

    // Schiffe fahren auf ihren Seerouten und schaukeln leicht.
    if (schiffe.routen.length > 0) {
      for (let i = 0; i < schiffe.routen.length; i++) {
        const p = schiffPosition(schiffe.routen[i], zeit);
        const wippen = Math.sin(zeit * 1.6 + i * 1.3) * 0.035;
        quatTemp.setFromAxisAngle(upTemp, p.yaw);
        matrixTemp.compose(new THREE.Vector3(p.x, -0.33 + wippen, p.z), quatTemp, new THREE.Vector3(1.5, 1.5, 1.5));
        schiffe.mesh.setMatrixAt(i, matrixTemp);
      }
      schiffe.mesh.instanceMatrix.needsUpdate = true;
    }

    // Länderschrift: im Nahbereich weg, fern blasser und etwas größer.
    if (landnamen.eintraege.length > 0) {
      const camX = camera.position.x;
      const camY = camera.position.y;
      const camZ = camera.position.z;
      for (const e of landnamen.eintraege) {
        const abstand = Math.hypot(camX - e.x, camY - 0.08, camZ - e.z);
        const d = landSchriftDarstellung(abstand);
        if (e.mesh.visible !== d.sichtbar) e.mesh.visible = d.sichtbar;
        if (!d.sichtbar) continue;
        if (Math.abs(e.mat.opacity - d.deckkraft) > 0.01) e.mat.opacity = d.deckkraft;
        if (Math.abs(e.mesh.scale.x - d.groesse) > 0.005) e.mesh.scale.setScalar(d.groesse);
      }
    }

    // Wolken ziehen langsam nach Osten.
    if (wolken.daten.length > 0) {
      for (let i = 0; i < wolken.daten.length; i++) {
        const w = wolken.daten[i];
        const x = wolkenX(w.x0, zeit, w.speed, masse.halbBreite);
        quatTemp.setFromAxisAngle(upTemp, w.yaw);
        matrixTemp.compose(new THREE.Vector3(x, w.y, w.z), quatTemp, new THREE.Vector3(w.sx, 1, w.sz));
        wolken.mesh.setMatrixAt(i, matrixTemp);
      }
      wolken.mesh.instanceMatrix.needsUpdate = true;
    }

    // Bewegung relativ zur Kamera.
    const eingabeWert: EingabeVektor = eingabe.liesBewegung();
    const springen = eingabe.willSpringen();
    const schritt = schrittBewegung(
      koerper,
      eingabeWert,
      kameraZustand.yaw,
      dt,
      springen,
      kaesten,
      LAUF_TEMPO,
      SCHWERKRAFT,
      sprungGeschw,
    );
    koerper.x = schritt.koerper.x;
    koerper.y = schritt.koerper.y;
    koerper.z = schritt.koerper.z;
    koerper.vy = schritt.koerper.vy;
    koerper.amBoden = schritt.koerper.amBoden;
    // Nicht von der Kartenfläche laufen (dahinter liegt nur Wasser).
    const begrenzt = begrenzeAufKarte(koerper.x, koerper.z, FIGUR_RADIUS + 0.2);
    koerper.x = begrenzt.x;
    koerper.z = begrenzt.z;
    setzeFigurPosition();

    // Figur: Lauf-Animation und Blickrichtung.
    avatar.aktualisiere(dt, schritt.strecke > 0.0004, koerper.amBoden, schritt.blickYaw);

    // Kamera zieht sanft hinterher (Lerp 0,12 pro Bild bei 60 FPS).
    const ziel = zielFuerKamera();
    const f = 1 - Math.pow(1 - KAMERA_LERP, Math.min(2.5, dt * 60));
    zielGeglaettet = {
      x: zielGeglaettet.x + (ziel.x - zielGeglaettet.x) * f,
      y: zielGeglaettet.y + (ziel.y - zielGeglaettet.y) * f,
      z: zielGeglaettet.z + (ziel.z - zielGeglaettet.z) * f,
    };
    // Kameraposition mit Nah-Zoom und Kollision gegen Berge, Häuser und Boden.
    const roh = kameraPositionNah(zielGeglaettet, kameraZustand);
    const nahe = naheHindernisse(zielGeglaettet, roh);
    // Mindestabstand halten: bei Hindernis hebt sich die Kamera an, statt an der Figur zu kleben.
    const sicher = halteKameraAbstand(zielGeglaettet, roh, nahe, bodenHoehe);
    if (!kameraSicher) {
      kameraSicher = sicher;
    } else {
      // Sanft nachziehen: etwas schneller heran, langsamer wieder heraus, nie unter den Mindestabstand.
      const dIst = Math.hypot(kameraSicher.x - zielGeglaettet.x, kameraSicher.y - zielGeglaettet.y, kameraSicher.z - zielGeglaettet.z);
      const dSoll = Math.hypot(sicher.x - zielGeglaettet.x, sicher.y - zielGeglaettet.y, sicher.z - zielGeglaettet.z);
      const f = 1 - Math.pow(dSoll <= dIst ? 0.55 : 0.86, Math.min(2.5, dt * 60));
      kameraSicher = {
        x: kameraSicher.x + (sicher.x - kameraSicher.x) * f,
        y: kameraSicher.y + (sicher.y - kameraSicher.y) * f,
        z: kameraSicher.z + (sicher.z - kameraSicher.z) * f,
      };
      kameraSicher = halteKameraAbstand(zielGeglaettet, kameraSicher, nahe, bodenHoehe);
    }
    camera.position.set(kameraSicher.x, kameraSicher.y, kameraSicher.z);
    camera.lookAt(zielGeglaettet.x, zielGeglaettet.y, zielGeglaettet.z);

    renderer.render(scene, camera);
    if (!bereit) bereit = true;
  };
  bildId = requestAnimationFrame(neuesBild);

  const laufwelt: Laufwelt = {
    stoppe(): void {
      if (!aktiv) return;
      aktiv = false;
      cancelAnimationFrame(bildId);
      eingabe.stoppe();
      beobachter?.disconnect();
      window.removeEventListener('resize', groesseNachziehen);
      window.removeEventListener('orientationchange', groesseNachziehen);
      vv?.removeEventListener('resize', groesseNachziehen);
      vv?.removeEventListener('scroll', groesseNachziehen);
      for (const g of plattformGeos) g.dispose();
      for (const m of plattformMaterialien.values()) m.dispose();
      avatar.entsorge();
      landnamen.entsorgen();
      relief.entsorgen();
      schiffe.entsorgen();
      wolken.entsorgen();
      for (const mesh of [baeume.staemme, baeume.kronen]) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        mesh.dispose();
      }
      schattenGeo.dispose();
      schattenMat.dispose();
      kartenTextur.dispose();
      wasserTextur.dispose();
      wellenTextur.dispose();
      uferTextur.dispose();
      uferGeo.dispose();
      uferMat.dispose();
      bodenGeo.dispose();
      bodenMat.dispose();
      wasserGeo.dispose();
      wasserMat.dispose();
      wellenMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      container.style.touchAction = vorherTouchAction;
      container.style.overflow = vorherOverflow;
      container.style.position = vorherPosition;
    },

    setzeLand(neuLandId: string, neuFarbe: string): void {
      landId = normalisiereLandId(neuLandId);
      farbe = pruefeFarbe(neuFarbe, landPaletteFarbe(landId));
      zeichneKarte(ctx, texBreite, texHoehe, {landId, farbe: landPaletteFarbe(landId), transparentesWasser: true});
      kartenTextur.needsUpdate = true;
      avatar.setzeFarbe(farbe);
    },

    springeZu(lat: number, lon: number): void {
      const punkt = lonLatZuWelt(lon, lat);
      const begrenzt = begrenzeAufKarte(punkt.x, punkt.z, FIGUR_RADIUS + 0.2);
      koerper.x = begrenzt.x;
      koerper.z = begrenzt.z;
      koerper.y = 0;
      koerper.vy = 0;
      koerper.amBoden = true;
      setzeFigurPosition();
      zielGeglaettet = zielFuerKamera();
      kameraSicher = null;
      const roh = kameraPositionNah(zielGeglaettet, kameraZustand);
      const cam = halteKameraAbstand(zielGeglaettet, roh, naheHindernisse(zielGeglaettet, roh), bodenHoehe);
      camera.position.set(cam.x, cam.y, cam.z);
      camera.lookAt(zielGeglaettet.x, zielGeglaettet.y, zielGeglaettet.z);
    },

    fokus(): void {
      kameraZustand.yaw = 0;
      kameraZustand.neigung = standardNeigung(w, h, mobil);
      nutzerNeigung = false;
      zielGeglaettet = zielFuerKamera();
      kameraSicher = null;
    },

    setzeHindernisse(hindernisse: readonly KameraHindernis[]): void {
      hausHindernisse = Array.isArray(hindernisse) ? hindernisse : [];
    },

    landUnter(x: number, y: number, breite: number, hoehe: number, radiusPx = 0): string | null {
      return landUnterBildschirm(x, y, breite, hoehe, camera, radiusPx);
    },

    avatarPosition(): {x: number; z: number} {
      return {x: koerper.x, z: koerper.z};
    },

    istBereit(): boolean {
      return bereit;
    },

    aktuellePosition(): {lat: number; lon: number} {
      return weltZuLonLat(koerper.x, koerper.z);
    },

    kamera: camera,
    ziele: [scene],
  };

  return laufwelt;
}

// begrenzeAbstand bleibt als wiederverwendbarer Export der Kamera-Hilfen im Modul verfügbar.
void begrenzeAbstand;
