// Schnittstelle der 3D-Laufwelt von "Europa-Krone" für die Seite /europa.
// Die Seite ruft starteLaufwelt() auf und arbeitet danach nur mit dem zurückgegebenen Laufwelt-Objekt.
// v3.9: dicke Plattform-Klötze mit Kachel-Textur, Schatten, nahe Kamera (5 m, 70°/82°),
// Rapier-Charakter-Controller, optionaler Schulterblick.
import * as THREE from 'three';
import {EUROPA_MAP} from '../lib/mapData';
import {Avatar} from './avatar';
import {Eingabe} from './eingabe';
import {
  FIGUR_HOEHE,
  LAUF_TEMPO,
  type EingabeVektor,
} from './bewegung';
import {
  KAMERA_LERP,
  begrenzeKameraPosition,
  dreheKamera,
  kameraPosition,
  kameraZiel,
  standardAbstand,
  standardFov,
  standardNeigung,
  zoomMitRad,
  type KameraHindernis,
  type KameraZustand,
  type Vektor3,
} from './kamera';
import {BAEUME_MOBIL, BAEUME_PC, verteileBaeume} from './baeume';
import {baueBrett, erstelleBrettTextur, type BrettLand} from './brett';
import {DEKO_HAEUSER_MOBIL, DEKO_HAEUSER_PC, verteileDecoHaeuser, type DecoHausStandort} from './deko';
import {KARTE_FOV, KARTE_ZOOM_MIN, begrenzeKartenMitte, begrenzeKartenZoom, kartenKameraHoehe, kartenSichtGroesse} from './kartenansicht';
import {landUnterBildschirm} from './landtreffer';
import {parsePath} from '../lib/geo';
import {reliefHoehe, verteileRelief, type ReliefPunkt} from './gelaende';
import {GEWAESSER_Y, baueGewaesserNetz} from './gewaesser';
import {erstelleLandnamenEbene, landnamenPlaetze} from './landnamen3d';
import {findeSchiffsrouten, schiffPosition} from './schiffe';
import {HIMMEL_WOLKEN_MAX, KARTEN_LICHT, tagesLicht, wolkenX, type LichtStimmung} from './himmel';
import {
  KANTE_BREITE,
  KACHEL_GROESSE,
  PLATTFORM_HOEHE,
  WASSER_HOEHE,
  erstelleKachelTextur,
  type Punkt2,
} from './plattformen';
import {CharakterPhysik, ladeRapier} from './physik';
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
} from './welt';

export interface LaufweltOptionen {
  /** Land-ID, z. B. "DE" (Groß- oder Kleinschreibung ist egal). */
  landId: string;
  /** Startpunkt (z. B. Hauptstadt); ohne Angabe wird die Hauptstadt des Landes genutzt. */
  startStadt?: {lat: number; lon: number};
  /** Farbe der Figur und des eigenen Landes (#rrggbb). */
  farbe: string;
  /** v4.4: Tagesanteil des Spieltages (0 bis 1, ein Tag = 20 s) fuer den leichten Tageslauf des Lichts. */
  tagesAnteil?: () => number;
}

export interface Laufwelt {
  /** Hält die Laufwelt an und räumt alles auf. */
  stoppe(): void;
  /** Wechselt Land und Farbe (Figur wird neu eingefärbt). */
  setzeLand(landId: string, farbe: string): void;
  /** Setzt die Figur an geografische Koordinaten. */
  springeZu(lat: number, lon: number): void;
  /** Kamera wieder hinter die Figur setzen (Fokus-Knopf). */
  fokus(): void;
  /** Schulterblick an- oder abschalten (0,5 m rechts, 0,35 m hoch). */
  setzeSchulter(aktiv: boolean): void;
  /** Ist der Schulterblick an? */
  schulterAktiv(): boolean;
  /** Anteil der Bildhöhe, den die Figur gerade einnimmt (0 bis 1, für Test und Feinjustage). */
  figurImBild(): number;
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
  /** Hindernisse (Häuser, Türme) für Kamerakollision und Charakter-Physik setzen. */
  setzeHindernisse(hindernisse: readonly KameraHindernis[]): void;
  /** Land-ID der Plattform unter dem Bildschirmpunkt (x, y); radiusPx > 0 prüft großzügig für Finger. */
  landUnter(x: number, y: number, breite: number, hoehe: number, radiusPx?: number): string | null;
  /** Kartenansicht an- oder ausschalten (ganze Karte von oben als Brett, ohne Figur, feste Kamera). */
  setzeAnsicht(karte: boolean): void;
  /** Läuft gerade die Kartenansicht? */
  ansichtAktiv(): boolean;
  /** Zoom der Kartenansicht (1 = ganz raus, 2,4 = etwa halb nah). */
  setzeKartenZoom(zoom: number): void;
  kartenZoom(): number;
  /** Kartenmittelpunkt in Weltkoordinaten (Meter, x rechts, z nach Süden), wird begrenzt. */
  setzeKartenMitte(x: number, z: number): void;
  /** Aktueller Kartenmittelpunkt in Weltkoordinaten. */
  kartenMitte(): {x: number; z: number};
  /** Zählt die Zeichenaufrufe und Dreiecke des letzten Bilds (für Test und Doku). */
  statistik(): {calls: number; dreiecke: number; pixelVerhaeltnis: number};
  /** v4.4: aktuelle Lichtstimmung und Himmel (fuer Test und Doku). */
  lichtLage(): LichtLage;
}

export interface LichtLage {
  lichtFarbe: string;
  sonneStaerke: number;
  schattenFarbe: string;
  himmelFarbe: string;
  nebelFarbe: string;
  himmelStaerke: number;
  wolkenAnzahl: number;
  wolkenSichtbar: boolean;
  kuppelSichtbar: boolean;
  tagesAnteil: number;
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

/** Kantenlänge der Wasser-Kachel auf dem Meer (Meter). */
const MEER_KACHEL_M = 110;
/** Kantenlänge der Binnenwasser-Kachel (Meter, passend zu gewaesser.ts). */
const BINNEN_KACHEL_M = 14;

/** Helle, nahtlose Wassertextur (256 px) mit Dünung, Wellenlinien und Glitzer für das Meer. */
function erstelleWasserTextur(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Einheitliche helle Grundfarbe (kein Verlauf, damit die Kachel keine sichtbaren Ränder hat).
    ctx.fillStyle = '#62b6ed';
    ctx.fillRect(0, 0, 256, 256);
    // Weiche helle Flecken (Dünung), an den Rändern gespiegelt für den nahtlosen Übergang.
    let saat = 4711;
    const rnd = (): number => {
      saat = (saat * 1664525 + 1013904223) >>> 0;
      return saat / 4294967296;
    };
    for (let i = 0; i < 22; i++) {
      const cx = rnd() * 256;
      const cy = rnd() * 256;
      const r = 22 + rnd() * 46;
      const dunkel = i % 3 === 0;
      for (const ox of [-256, 0, 256]) {
        for (const oy of [-256, 0, 256]) {
          const rg = ctx.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r);
          rg.addColorStop(0, dunkel ? 'rgba(80, 160, 218, 0.09)' : 'rgba(200, 238, 255, 0.09)');
          rg.addColorStop(1, dunkel ? 'rgba(80, 160, 218, 0)' : 'rgba(200, 238, 255, 0)');
          ctx.fillStyle = rg;
          ctx.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2);
        }
      }
    }
    // Verstreute, kurze Wellenbögen (kein Muster, keine sichtbaren Kachel-Ränder).
    ctx.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      const cx = rnd() * 256;
      const cy = rnd() * 256;
      const breite = 10 + rnd() * 22;
      const bogen = 2 + rnd() * 4;
      const schraeg = (rnd() - 0.5) * 0.5;
      ctx.strokeStyle = `rgba(206, 240, 255, ${(0.1 + rnd() * 0.12).toFixed(3)})`;
      ctx.lineWidth = 1.2 + rnd() * 1.1;
      for (const ox of [-256, 0, 256]) {
        for (const oy of [-256, 0, 256]) {
          const px = cx + ox;
          const py = cy + oy;
          if (px < -40 || px > 296 || py < -40 || py > 296) continue;
          ctx.beginPath();
          ctx.moveTo(px - breite / 2, py - (schraeg * breite) / 2);
          ctx.quadraticCurveTo(px, py - bogen, px + breite / 2, py + (schraeg * breite) / 2);
          ctx.stroke();
        }
      }
    }
    // Feines Glitzern auf den Wellenkämmen.
    ctx.fillStyle = 'rgba(240, 250, 255, 0.38)';
    for (let i = 0; i < 36; i++) {
      ctx.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 2, 1.5);
    }
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.wrapS = THREE.RepeatWrapping;
  textur.wrapT = THREE.RepeatWrapping;
  textur.colorSpace = THREE.SRGBColorSpace;
  textur.anisotropy = 4;
  return textur;
}

/** Helle Binnenwasser-Textur (128 px) für Flüsse, Seen und Fjorde (blau mit leichten Wellen). */
function erstelleBinnenwasserTextur(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2b86d6';
    ctx.fillRect(0, 0, 128, 128);
    ctx.lineCap = 'round';
    for (let reihe = 0; reihe < 5; reihe++) {
      const y0 = 12 + reihe * 26;
      ctx.strokeStyle = 'rgba(160, 218, 250, 0.55)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let px = 0; px <= 128; px += 8) {
        const py = y0 + Math.sin((px / 128) * Math.PI * 4 + reihe * 1.4) * 4;
        if (px === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(225, 244, 255, 0.55)';
    for (let i = 0; i < 24; i++) ctx.fillRect((i * 53 + 11) % 128, (i * 37 + 5) % 128, 3, 1.5);
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.wrapS = THREE.RepeatWrapping;
  textur.wrapT = THREE.RepeatWrapping;
  textur.colorSpace = THREE.SRGBColorSpace;
  textur.anisotropy = 4;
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
    // Nur die begehbaren Länder bekommen eine helle Flachwasser-Zone (keine Geisterküsten im Meer).
    const pfade: Path2D[] = [];
    for (const land of EUROPA_MAP.countries) pfade.push(new Path2D(land.path));
    // Flachwasser-Zone: mehrere weiche Schichten von außen nach innen (türkis -> hell).
    const schichten: [number, string][] = [
      [0.8, 'rgba(110, 200, 242, 0.18)'],
      [0.5, 'rgba(150, 220, 250, 0.28)'],
      [0.28, 'rgba(200, 236, 254, 0.4)'],
      [0.12, 'rgba(240, 250, 255, 0.62)'],
    ];
    for (const [breite, farbe] of schichten) {
      ctx.strokeStyle = farbe;
      ctx.lineWidth = breite;
      for (const p of pfade) ctx.stroke(p);
    }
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
    ctx.strokeStyle = 'rgba(228, 246, 255, 0.85)';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const cx = (i * 47 + 13) % 128;
      const cy = (i * 71 + 21) % 128;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(cx + 8, cy - 5, cx + 16, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 20, cy + 9);
      ctx.quadraticCurveTo(cx + 26, cy + 6, cx + 32, cy + 9);
      ctx.stroke();
    }
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.wrapS = THREE.RepeatWrapping;
  textur.wrapT = THREE.RepeatWrapping;
  textur.colorSpace = THREE.SRGBColorSpace;
  return textur;
}

/** Feine Bodenstruktur (Grasbüschel, Steinchen) als nahtlose Kachel für die Nahansicht. */
function erstelleDetailTextur(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    let saat = 8123;
    const rnd = (): number => {
      saat = (saat * 1664525 + 1013904223) >>> 0;
      return saat / 4294967296;
    };
    const kacheln = [-256, 0, 256];
    for (let i = 0; i < 420; i++) {
      const x = rnd() * 256;
      const y = rnd() * 256;
      const hell = rnd() > 0.52;
      const laenge = 3 + rnd() * 9;
      const winkel = (rnd() - 0.5) * 1.2;
      ctx.strokeStyle = hell ? `rgba(255, 255, 235, ${(0.1 + rnd() * 0.16).toFixed(3)})` : `rgba(28, 48, 20, ${(0.1 + rnd() * 0.18).toFixed(3)})`;
      ctx.lineWidth = 0.8 + rnd() * 1.4;
      for (const ox of kacheln) {
        for (const oy of kacheln) {
          const px = x + ox;
          const py = y + oy;
          if (px < -20 || px > 276 || py < -20 || py > 276) continue;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(winkel) * laenge, py + Math.sin(winkel) * laenge);
          ctx.stroke();
        }
      }
    }
    for (let i = 0; i < 90; i++) {
      const x = rnd() * 256;
      const y = rnd() * 256;
      const r = 1 + rnd() * 2.2;
      ctx.fillStyle = rnd() > 0.5 ? `rgba(255, 250, 225, ${(0.12 + rnd() * 0.14).toFixed(3)})` : `rgba(20, 36, 16, ${(0.12 + rnd() * 0.14).toFixed(3)})`;
      for (const ox of kacheln) {
        for (const oy of kacheln) {
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.wrapS = THREE.RepeatWrapping;
  textur.wrapT = THREE.RepeatWrapping;
  textur.colorSpace = THREE.SRGBColorSpace;
  textur.anisotropy = 4;
  return textur;
}

/** Weiche Wolkenfläche (ein rundlicher weißer Fleck mit weichem Rand). */
function erstelleWolkenTextur(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const fleck = (cx: number, cy: number, r: number, ton: string): void => {
      const g = ctx.createRadialGradient(cx, cy - r * 0.15, r * 0.1, cx, cy, r);
      g.addColorStop(0, ton);
      g.addColorStop(0.6, ton.replace('1)', '0.6)'));
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    };
    // Weiche Schattenseite unten, dann helle Wolkenballen (wie eine echte Wolke).
    fleck(48, 80, 34, 'rgba(180, 200, 220, 0.55)');
    fleck(82, 76, 34, 'rgba(180, 200, 220, 0.55)');
    fleck(36, 70, 28, 'rgba(255, 255, 255, 1)');
    fleck(64, 52, 36, 'rgba(255, 255, 255, 1)');
    fleck(92, 66, 30, 'rgba(255, 255, 255, 1)');
    fleck(58, 78, 34, 'rgba(255, 255, 255, 1)');
    fleck(84, 86, 22, 'rgba(255, 255, 255, 0.95)');
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.colorSpace = THREE.SRGBColorSpace;
  return textur;
}

/** Weicher Kontaktkreis unter den Füßen (dunkler Kern, weicher Rand). */
function erstelleKontaktTextur(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.46)');
    g.addColorStop(0.45, 'rgba(0, 0, 0, 0.28)');
    g.addColorStop(0.8, 'rgba(0, 0, 0, 0.08)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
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
  punkte: {x: number; z: number; breite: number}[];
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
  return {
    staemme: stammMesh,
    kronen: kronenMesh,
    anzahl: staemme.length,
    punkte: staemme.map((b) => ({x: b.x, z: b.z, breite: b.breite})),
  };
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
    berge.castShadow = true;
    berge.receiveShadow = true;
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
    huegel.castShadow = true;
    huegel.receiveShadow = true;
    const farben = ['#6d9a4c', '#7aa556', '#86ae5c'];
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

  // Flüsse, Seen und Fjorde kommen seit v5.0 als echtes Wasser aus gewaesser.ts.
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
  mat.opacity = 0.9;
  const daten: WolkenTeile['daten'] = [];
  for (let i = 0; i < anzahl; i++) {
    const sx = 30 + rng() * 30;
    daten.push({
      x0: (rng() * 2 - 1) * halbBreite,
      z: (rng() * 2 - 1) * halbTiefe * 0.9,
      // Hoch über der Figur, damit sie im nahen Blickfeld nicht stören.
      y: 20 + rng() * 10,
      sx,
      sz: sx * (0.5 + rng() * 0.2),
      speed: 0.9 + rng() * 1.4,
      yaw: rng() * Math.PI * 2,
    });
  }
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, daten.length));
  mesh.count = daten.length;
  mesh.frustumCulled = false;
  mesh.userData.keinSchatten = true;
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
 * v4.4: Himmelskuppel mit weichem Farbverlauf (Zenit -> Horizont), ein Netz, ein Aufruf.
 * Folgt der Kamera; in der Kartenansicht aus. Der Dunst am Horizont kommt vom Nebel.
 */
function baueHimmelskuppel(): {mesh: THREE.Mesh; setzeFarben(zenit: string, horizont: string): void; entsorgen(): void} {
  const geo = new THREE.SphereGeometry(180, 24, 10);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenit: {value: new THREE.Color(KARTEN_LICHT.zenitFarbe)},
      uHorizont: {value: new THREE.Color(KARTEN_LICHT.horizontFarbe)},
    },
    vertexShader: 'varying vec3 vRichtung; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vRichtung = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform vec3 uZenit; uniform vec3 uHorizont; varying vec3 vRichtung; void main() { float h = clamp(normalize(vRichtung).y, 0.0, 1.0); float f = pow(h, 0.55); gl_FragColor = vec4(mix(uHorizont, uZenit, f), 1.0); #include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'himmelkuppel';
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  mesh.userData.keinSchatten = true;
  return {
    mesh,
    setzeFarben(zenit: string, horizont: string): void {
      mat.uniforms.uZenit.value.set(zenit);
      mat.uniforms.uHorizont.value.set(horizont);
    },
    entsorgen(): void {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Deko-Häuser (ein InstancedMesh für Körper, eines für Dächer) und weiche dunkle Schattenkreise
 * unter Bäumen und Häusern (ein InstancedMesh mit weicher Textur, statt Schattenkarte).
 */
function baueDeko(
  standorte: readonly DecoHausStandort[],
  baeume: readonly {x: number; z: number; breite: number}[],
  schattenTextur: THREE.Texture,
): {gruppe: THREE.Group; anzahlHaeuser: number; anzahlSchatten: number; entsorgen: () => void} {
  const gruppe = new THREE.Group();
  gruppe.name = 'deko';
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const farbe = new THREE.Color();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  if (standorte.length > 0) {
    const koerperGeo = new THREE.BoxGeometry(1, 1, 1);
    koerperGeo.translate(0, 0.5, 0);
    const dachGeo = new THREE.ConeGeometry(0.72, 0.45, 4);
    dachGeo.rotateY(Math.PI / 4);
    dachGeo.translate(0, 0.22, 0);
    const koerperMat = new THREE.MeshLambertMaterial({color: 0xffffff});
    const dachMat = new THREE.MeshLambertMaterial({color: 0xffffff});
    const koerper = new THREE.InstancedMesh(koerperGeo, koerperMat, standorte.length);
    const daecher = new THREE.InstancedMesh(dachGeo, dachMat, standorte.length);
    koerper.frustumCulled = false;
    daecher.frustumCulled = false;
    koerper.castShadow = true;
    daecher.castShadow = true;
    koerper.receiveShadow = true;
    daecher.receiveShadow = true;
    for (let i = 0; i < standorte.length; i++) {
      const h = standorte[i];
      quat.setFromAxisAngle(up, h.yaw);
      matrix.compose(new THREE.Vector3(h.x, 0, h.z), quat, new THREE.Vector3(h.w, h.h, h.d));
      koerper.setMatrixAt(i, matrix);
      koerper.setColorAt(i, farbe.set(h.farbe));
      matrix.compose(new THREE.Vector3(h.x, h.h, h.z), quat, new THREE.Vector3(h.w, h.h * 0.85, h.d));
      daecher.setMatrixAt(i, matrix);
      daecher.setColorAt(i, farbe.set(h.dachFarbe));
    }
    koerper.instanceMatrix.needsUpdate = true;
    daecher.instanceMatrix.needsUpdate = true;
    if (koerper.instanceColor) koerper.instanceColor.needsUpdate = true;
    if (daecher.instanceColor) daecher.instanceColor.needsUpdate = true;
    gruppe.add(koerper, daecher);
    geos.push(koerperGeo, dachGeo);
    mats.push(koerperMat, dachMat);
  }
  const schattenAnz = baeume.length + standorte.length;
  if (schattenAnz > 0 && schattenTextur) {
    const schattenGeo = new THREE.PlaneGeometry(1, 1);
    schattenGeo.rotateX(-Math.PI / 2);
    const schattenMat = new THREE.MeshBasicMaterial({
      map: schattenTextur,
      color: 0x000000,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const schatten = new THREE.InstancedMesh(schattenGeo, schattenMat, schattenAnz);
    schatten.frustumCulled = false;
    schatten.renderOrder = 2;
    schatten.userData.keinSchatten = true;
    let k = 0;
    for (const b of baeume) {
      const r = Math.max(0.42, b.breite * 1.35);
      matrix.compose(new THREE.Vector3(b.x + 0.14, 0.05, b.z - 0.1), quat.identity(), new THREE.Vector3(r, 1, r));
      schatten.setMatrixAt(k++, matrix);
    }
    for (const h of standorte) {
      const r = Math.max(1.0, Math.max(h.w, h.d) * 1.5);
      matrix.compose(new THREE.Vector3(h.x + 0.22, 0.05, h.z - 0.14), quat.identity(), new THREE.Vector3(r, 1, r));
      schatten.setMatrixAt(k++, matrix);
    }
    schatten.instanceMatrix.needsUpdate = true;
    gruppe.add(schatten);
    geos.push(schattenGeo);
    mats.push(schattenMat);
  }
  return {
    gruppe,
    anzahlHaeuser: standorte.length,
    anzahlSchatten: schattenAnz,
    entsorgen(): void {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

/** Nächste freie Landstelle rund um einen Punkt (Start der Figur nicht im Wasser). */
function findeStartAufLand(land: (x: number, z: number) => boolean, x: number, z: number): {x: number; z: number} {
  if (land(x, z)) return {x, z};
  for (const r of [2, 4, 6, 9, 13, 18, 25]) {
    for (let i = 0; i < 12; i++) {
      const w = (i / 12) * Math.PI * 2;
      const px = x + Math.cos(w) * r;
      const pz = z + Math.sin(w) * r;
      if (land(px, pz)) return {x: px, z: pz};
    }
  }
  return {x, z};
}

export async function starteLaufwelt(container: HTMLElement, optionen: LaufweltOptionen): Promise<Laufwelt> {
  await ladeRapier();
  const masse = weltMasse();
  const mobil = istMobil();

  // --- Renderer -------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({antialias: !mobil, powerPreference: 'high-performance'});
  // Pixelverhältnis immer höchstens 1,5 (Spec v4.0), weiche Schatten (PCFSoft) seit v5.0 an.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const vorherTouchAction = container.style.touchAction;
  const vorherPosition = container.style.position;
  const vorherOverflow = container.style.overflow;
  if (typeof getComputedStyle === 'function' && getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
  }
  container.style.overflow = 'hidden';
  container.style.touchAction = 'none';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.position = 'absolute';
  renderer.domElement.style.left = '0';
  renderer.domElement.style.top = '0';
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

  // --- Szene, Himmel, Nebel (v4.4: Kuppel mit Farbverlauf, Dunst am Horizont) -------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(KARTEN_LICHT.horizontFarbe);
  // v5.0: etwas weiterer Dunst, damit das helle Meer bis zum Horizont reicht.
  scene.fog = new THREE.Fog(0xcfe7f5, 120, 320);

  const camera = new THREE.PerspectiveCamera(standardFov(w, h), w / h, 0.08, 400);

  // v5.0: Warmes Licht mit weichen Schatten (PCFSoft, 1024 auf dem Handy, 2048 am PC).
  const hemisphaere = new THREE.HemisphereLight(0xd6e9ff, 0x8d7c63, 1.0);
  scene.add(hemisphaere);
  const sonne = new THREE.DirectionalLight(0xfff1d6, 1.8);
  sonne.castShadow = true;
  sonne.shadow.mapSize.set(mobil ? 1024 : 2048, mobil ? 1024 : 2048);
  sonne.shadow.camera.near = 1;
  sonne.shadow.camera.far = 150;
  sonne.shadow.camera.left = -32;
  sonne.shadow.camera.right = 32;
  sonne.shadow.camera.top = 32;
  sonne.shadow.camera.bottom = -32;
  sonne.shadow.bias = -0.0003;
  sonne.shadow.normalBias = 0.06;
  sonne.shadow.radius = 2.5;
  scene.add(sonne);
  scene.add(sonne.target);
  // Warme Sonne von oben schraeg (Richtung bleibt; nur Farbe und Staerke laufen mit dem Spieltag).
  const sonneRichtung = new THREE.Vector3(-0.5, 0.8, 0.5).normalize();
  const himmelkuppel = baueHimmelskuppel();
  scene.add(himmelkuppel.mesh);

  // Schattenbereich umschalten: im Laufen eng um die Figur, in der Karte weit über Europa.
  const setzeSchattenFuerKarte = (karte: boolean): void => {
    const sc = sonne.shadow.camera;
    if (karte) {
      sc.left = -640;
      sc.right = 640;
      sc.top = 640;
      sc.bottom = -640;
      sc.near = 10;
      sc.far = 2200;
      sonne.shadow.normalBias = 0.9;
      sonne.shadow.bias = -0.0012;
      sonne.position.set(-430, 780, 370);
      sonne.target.position.set(0, 0, 0);
    } else {
      sc.left = -32;
      sc.right = 32;
      sc.top = 32;
      sc.bottom = -32;
      sc.near = 1;
      sc.far = 170;
      sonne.shadow.normalBias = 0.06;
      sonne.shadow.bias = -0.0003;
    }
    sc.updateProjectionMatrix();
    sonne.target.updateMatrixWorld();
  };

  // v4.4/v5.0: Lichtstimmung setzen (Himmel, Nebel, Sonne, Himmelslicht, Wolkenfarbe).
  const wendeStimmungAn = (stimmung: LichtStimmung): void => {
    sonne.intensity = stimmung.sonneStaerke * 1.8;
    sonne.color.set(stimmung.lichtFarbe);
    hemisphaere.intensity = stimmung.himmelStaerke;
    hemisphaere.color.set(stimmung.schattenFarbe);
    (scene.background as THREE.Color).set(stimmung.horizontFarbe);
    if (scene.fog instanceof THREE.Fog) scene.fog.color.set(stimmung.horizontFarbe);
    himmelkuppel.setzeFarben(stimmung.zenitFarbe, stimmung.horizontFarbe);
    (wolken.mesh.material as THREE.MeshBasicMaterial).color.set(stimmung.wolkenFarbe);
  };
  // Leichter Tageslauf: Tagesanteil des Spieltages (0 bis 1). Bei Pause steht der Anteil und damit das Licht.
  let letzterAnteil = -1;
  const tagesAnteilJetzt = (): number => {
    const a = optionen.tagesAnteil?.();
    return typeof a === 'number' && Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 0.25;
  };
  const wendeTagesLichtAn = (): void => {
    const anteil = tagesAnteilJetzt();
    if (Math.abs(anteil - letzterAnteil) < 0.002) return;
    letzterAnteil = anteil;
    wendeStimmungAn(tagesLicht(anteil));
  };

  // --- Meer (unter den Plattformen): hell, groß genug für die ganze Karte, mit sanften Wellen ---
  const MEER_GROESSE = 16000;
  const wasserTextur = erstelleWasserTextur();
  const meerKacheln = MEER_GROESSE / MEER_KACHEL_M;
  wasserTextur.repeat.set(meerKacheln, meerKacheln);
  const wasserGeo = new THREE.PlaneGeometry(MEER_GROESSE, MEER_GROESSE);
  const wasserMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: wasserTextur,
    emissive: new THREE.Color('#2a72ad'),
    emissiveIntensity: 0.42,
  });
  const wasser = new THREE.Mesh(wasserGeo, wasserMat);
  wasser.rotation.x = -Math.PI / 2;
  wasser.position.y = WASSER_HOEHE;
  wasser.renderOrder = -4;
  wasser.userData.keinSchatten = true;
  scene.add(wasser);

  // Dünne helle Wellenlinien, die schneller und versetzt über das Wasser ziehen.
  const wellenTextur = erstelleWellenTextur();
  const wellenKacheln = MEER_GROESSE / 40;
  wellenTextur.repeat.set(wellenKacheln, wellenKacheln);
  const wellenMat = new THREE.MeshBasicMaterial({map: wellenTextur, transparent: true, opacity: 0.22, depthWrite: false});
  const wellen = new THREE.Mesh(wasserGeo, wellenMat);
  wellen.rotation.x = -Math.PI / 2;
  wellen.position.y = WASSER_HOEHE + 0.02;
  wellen.renderOrder = -3;
  wellen.userData.keinSchatten = true;
  scene.add(wellen);

  // --- Karte, Farben ---------------------------------------------------------
  let landId = normalisiereLandId(optionen.landId);
  let farbe = pruefeFarbe(optionen.farbe, landFarbe(landId));

  // --- Die Karte als gemaltes Brett im Wasser (v4.0) -------------------------
  // Alle Länder-Klötze sind zu DREI Netzen verschmolzen (Oberseiten, Seitenwände, Kanten):
  // oben helle Kacheln (1 Kachel = 2 m) mit leichter Landestönung, Seitenwände in Landesfarbe
  // mit dunklem Fußstreifen, helle Kante am Rand. Darüber liegt EIN gemaltes Overlay
  // (Landesfarbe als Tönung, heller Küstensaum, dunkle Grenzlinie, gemalte Ländernamen).
  const kachelTextur = erstelleKachelTextur(256);
  const brettFlaechen: BrettLand[] = [];
  for (const land of EUROPA_MAP.countries) {
    const ringe: Punkt2[][] = [];
    for (const pfadTeile of parsePath(land.path)) {
      if (pfadTeile.length < 3) continue;
      ringe.push(pfadTeile.map(([ex, ey]) => kartenEinheitZuWelt(ex, ey)));
    }
    brettFlaechen.push({id: land.id, name: land.name, farbe: landPaletteFarbe(land.id), pfad: land.path, ringe});
  }
  const brett = baueBrett(brettFlaechen);
  const plattformGruppe = new THREE.Group();
  plattformGruppe.name = 'landbrett';
  const plattformMaterialien: THREE.Material[] = [];
  const plattformGeos: THREE.BufferGeometry[] = [brett.oben, brett.seiten, brett.kante];
  const brettObenMat = new THREE.MeshLambertMaterial({map: kachelTextur, vertexColors: true});
  const brettSeitenMat = new THREE.MeshLambertMaterial({vertexColors: true});
  const brettKanteMat = new THREE.MeshBasicMaterial({vertexColors: true});
  plattformMaterialien.push(brettObenMat, brettSeitenMat, brettKanteMat);
  const brettObenMesh = new THREE.Mesh(brett.oben, brettObenMat);
  brettObenMesh.renderOrder = -1;
  brettObenMesh.receiveShadow = true;
  const brettSeitenMesh = new THREE.Mesh(brett.seiten, brettSeitenMat);
  brettSeitenMesh.renderOrder = -1;
  const brettKantenMesh = new THREE.Mesh(brett.kante, brettKanteMat);
  brettKantenMesh.renderOrder = 0;
  brettKantenMesh.userData.keinSchatten = true;
  plattformGruppe.add(brettObenMesh, brettSeitenMesh, brettKantenMesh);
  const brettTextur = erstelleBrettTextur(brettFlaechen);
  if (brettTextur) {
    const overlayGeo = new THREE.PlaneGeometry(masse.breite, masse.tiefe);
    // v5.0: Lambert statt Basic, damit das warme Licht und die weichen Schatten auf dem Boden liegen.
    const overlayMat = new THREE.MeshLambertMaterial({
      map: brettTextur,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const overlay = new THREE.Mesh(overlayGeo, overlayMat);
    overlay.rotation.x = -Math.PI / 2;
    overlay.position.y = 0.035;
    overlay.renderOrder = 1;
    overlay.receiveShadow = true;
    overlay.userData.keinSchatten = true;
    plattformGruppe.add(overlay);
    plattformGeos.push(overlayGeo);
    plattformMaterialien.push(overlayMat);
  }
  // v5.0: Feine Bodenstruktur (Grasbüschel, Steinchen) nur beim Laufen – gibt dem Boden Nahdetails.
  const detailTextur = erstelleDetailTextur();
  detailTextur.repeat.set(masse.breite / 7, masse.tiefe / 7);
  const detailGeo = new THREE.PlaneGeometry(masse.breite, masse.tiefe);
  const detailMat = new THREE.MeshLambertMaterial({
    map: detailTextur,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const detail = new THREE.Mesh(detailGeo, detailMat);
  detail.rotation.x = -Math.PI / 2;
  detail.position.y = 0.037;
  detail.renderOrder = 1;
  detail.receiveShadow = true;
  detail.userData.keinSchatten = true;
  plattformGruppe.add(detail);
  plattformGeos.push(detailGeo);
  plattformMaterialien.push(detailMat);
  scene.add(plattformGruppe);

  // v5.0/v5.2: Große, gebogene Ländernamen als eigene scharfe Ebene über dem Boden,
  // in Karte und Laufansicht sichtbar (nur wenige Dreiecke, ein Zeichenaufruf).
  const landnamen = erstelleLandnamenEbene(landnamenPlaetze(brettFlaechen));
  if (landnamen) {
    landnamen.mesh.visible = true;
    scene.add(landnamen.mesh);
  }

  // Flache Uferkante: helle Flachwasser-Zone knapp über dem Wasser, unter den Plattformen verdeckt.
  const uferTextur = erstelleUferTextur(1024, Math.max(1, Math.round((1024 * masse.tiefe) / masse.breite)));
  const uferGeo = new THREE.PlaneGeometry(masse.breite, masse.tiefe);
  const uferMat = new THREE.MeshBasicMaterial({map: uferTextur, transparent: true, depthWrite: false});
  const ufer = new THREE.Mesh(uferGeo, uferMat);
  ufer.rotation.x = -Math.PI / 2;
  ufer.position.y = WASSER_HOEHE + 0.01;
  ufer.renderOrder = -2;
  ufer.userData.keinSchatten = true;
  scene.add(ufer);

  // --- Landprüfer, Bäume, Berge/Hügel/Flüsse, Schiffe, Wolken ---------------
  const landPruefer = erstelleLandPruefer(1024);

  // v5.0: Flüsse, Seen und Fjorde als echtes Wasser (ein Netz, blaue Flächen mit leichten Wellen).
  const gewaesserTextur = erstelleBinnenwasserTextur();
  const gewaesser = baueGewaesserNetz(landPruefer);
  const gewaesserMat = new THREE.MeshPhongMaterial({
    map: gewaesserTextur,
    color: 0xf4fcff,
    specular: 0xc4ebff,
    shininess: 80,
    emissive: new THREE.Color('#0f4a7d'),
    emissiveIntensity: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
  });
  const gewaesserMesh = new THREE.Mesh(gewaesser.geo, gewaesserMat);
  gewaesserMesh.name = 'binnenwasser';
  gewaesserMesh.position.y = GEWAESSER_Y;
  gewaesserMesh.renderOrder = 2;
  gewaesserMesh.userData.keinSchatten = true;
  scene.add(gewaesserMesh);

  const staedtePunkte = EUROPA_MAP.cities.map((c) => lonLatZuWelt(c.lon, c.lat));
  const baeume = baueBaeume(mobil ? BAEUME_MOBIL : BAEUME_PC, staedtePunkte, landPruefer);
  baeume.staemme.castShadow = true;
  baeume.kronen.castShadow = true;
  scene.add(baeume.staemme, baeume.kronen);

  const relief = baueRelief(staedtePunkte, landPruefer, mobil ? 0.6 : 1);
  scene.add(relief.gruppe);
  const reliefHindernisse: KameraHindernis[] = relief.punkte.map((p) => ({
    x: p.x,
    z: p.z,
    r: p.radius * (p.art === 'berg' ? 0.78 : 0.62),
    h: p.hoehe,
  }));
  const reliefPhysik = relief.punkte.map((p) => ({
    x: p.x,
    z: p.z,
    r: p.radius * (p.art === 'berg' ? 0.5 : 0.42),
    h: p.hoehe * (p.art === 'berg' ? 0.75 : 0.9),
  }));
  const bodenHoehe = (x: number, z: number): number => reliefHoehe(x, z, relief.punkte);

  const schiffe = baueSchiffe(
    EUROPA_MAP.cities.map((c) => ({...lonLatZuWelt(c.lon, c.lat), einwohner: c.pop})),
    landPruefer,
    mobil ? 12 : 18,
  );
  scene.add(schiffe.mesh);

  // v4.4: hoechstens 8 flache Wolkenflaechen hoch ueber der Karte (ein InstancedMesh).
  const wolken = baueWolken(HIMMEL_WOLKEN_MAX, masse.halbBreite, masse.halbTiefe);
  scene.add(wolken.mesh);
  wendeTagesLichtAn();

  // --- Figur ----------------------------------------------------------------
  const avatar = new Avatar(farbe);
  const start = optionen.startStadt
    ? {lat: optionen.startStadt.lat, lon: optionen.startStadt.lon}
    : startPunktFuerLand(landId);
  const startWelt = lonLatZuWelt(start.lon, start.lat);
  // Die Figur startet etwas südlich der Stadtmitte, damit sie nicht in den Häusern steht.
  const startFrei = findeStartAufLand(landPruefer, startWelt.x, startWelt.z + 3.9);
  scene.add(avatar.gruppe);

  // --- Rapier-Charakter-Controller ------------------------------------------
  const physik = new CharakterPhysik({
    hindernisse: reliefPhysik,
    istErlaubt: (x, z) => landPruefer(x, z),
    start: {x: startFrei.x, y: 0, z: startFrei.z},
  });

  // Weicher Kontaktkreis unter den Füßen (dunkler Kern, weicher Rand) plus gerichteter Schatten.
  const kontaktTextur = erstelleKontaktTextur();
  const kontaktGeo = new THREE.CircleGeometry(0.62, 24);
  kontaktGeo.rotateX(-Math.PI / 2);
  const kontaktMat = new THREE.MeshBasicMaterial({map: kontaktTextur, transparent: true, depthWrite: false, opacity: 0.9});
  const kontaktKreis = new THREE.Mesh(kontaktGeo, kontaktMat);
  kontaktKreis.position.y = 0.02;
  kontaktKreis.renderOrder = 2;
  kontaktKreis.userData.keinSchatten = true;
  scene.add(kontaktKreis);

  // --- Deko: kleine Häuser auf dem Land und weiche dunkle Schattenkreise ----------
  // Häuser nur auf begehbarem Land, nicht im Wasser, nicht in Städten; Schattenkreise unter
  // Bäumen und Häusern als EIN InstancedMesh (keine Schattenkarte).
  const dekoStandorte = verteileDecoHaeuser({
    anzahl: mobil ? DEKO_HAEUSER_MOBIL : DEKO_HAEUSER_PC,
    staedte: EUROPA_MAP.cities.map((c) => {
      const p = lonLatZuWelt(c.lon, c.lat);
      return {x: p.x, z: p.z, r: Math.min(7, 2.2 + Math.sqrt(Math.max(0, c.pop ?? 0)) * 0.06)};
    }),
    istLand: landPruefer,
    halbBreite: masse.halbBreite,
    halbTiefe: masse.halbTiefe,
    rng: mulberry32(20261225),
  });
  const deko = baueDeko(dekoStandorte, baeume.punkte, kontaktTextur);
  scene.add(deko.gruppe);

  // --- Hindernisse für Kamera und Physik: Berge/Hügel (fest) und Häuser/Türme (aus staedte3d) ---
  let hausHindernisse: readonly KameraHindernis[] = [];
  const naheHindernisse = (ziel: Vektor3, pos: Vektor3): KameraHindernis[] => {
    const liste: KameraHindernis[] = [];
    for (const h of reliefHindernisse) {
      const beiPos = Math.abs(h.x - pos.x) < h.r + 12 && Math.abs(h.z - pos.z) < h.r + 12;
      const beiZiel = Math.abs(h.x - ziel.x) < h.r + 12 && Math.abs(h.z - ziel.z) < h.r + 12;
      if (beiPos || beiZiel) liste.push(h);
    }
    for (const h of hausHindernisse) {
      const beiPos = Math.abs(h.x - pos.x) < h.r + 12 && Math.abs(h.z - pos.z) < h.r + 12;
      const beiZiel = Math.abs(h.x - ziel.x) < h.r + 12 && Math.abs(h.z - ziel.z) < h.r + 12;
      if (beiPos || beiZiel) liste.push(h);
    }
    return liste;
  };

  // --- Kamera-Zustand -------------------------------------------------------
  const kameraZustand: KameraZustand = {
    yaw: 0,
    neigung: standardNeigung(w, h, mobil),
    abstand: standardAbstand(w, h, mobil),
    schulter: true,
  };
  let nutzerZoom = false;
  let nutzerNeigung = false;
  // Kartenansicht "Karte" aktiv? (wird schon in setzeGroesse gebraucht)
  let ansichtKarte = false;
  const zielFuerKamera = (): Vektor3 => {
    const p = physik.position();
    return kameraZiel({x: p.x, y: p.y, z: p.z}, kameraZustand);
  };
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
      kameraZustand.abstand = zoomMitRad(kameraZustand.abstand, deltaY);
      nutzerZoom = true;
    },
  });

  // --- Größe ändern ---------------------------------------------------------
  // Das Bild füllt immer den ganzen Container (100dvh, viewport-fit=cover): bei jeder
  // Änderung werden Canvas-Größe, Kamera-Seitenverhältnis, Blickwinkel und Projektion neu gesetzt.
  const setzeGroesse = (): void => {
    const neu = groesse();
    const fov = ansichtKarte ? KARTE_FOV : standardFov(neu.w, neu.h);
    if (neu.w === w && neu.h === h && Math.abs(camera.aspect - neu.w / neu.h) < 1e-6 && Math.abs(camera.fov - fov) < 1e-6) return;
    w = neu.w;
    h = neu.h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    if (!nutzerZoom) kameraZustand.abstand = standardAbstand(w, h, mobilLayout || mobil);
    if (!nutzerNeigung) kameraZustand.neigung = standardNeigung(w, h, mobilLayout || mobil);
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
    const p = physik.position();
    avatar.gruppe.position.set(p.x, p.y, p.z);
    // Kontaktkreis bleibt auf der Plattform (Y = 0) und wird beim Springen kleiner und blasser.
    const hoehe = Math.max(0, p.y);
    kontaktKreis.position.set(p.x, 0.02, p.z);
    const skala = Math.max(0.45, 1 - hoehe * 0.35);
    kontaktKreis.scale.set(skala, 1, skala);
    kontaktMat.opacity = Math.max(0.25, 0.9 - hoehe * 0.4);
  };
  setzeFigurPosition();

  let bereit = false;
  let aktiv = true;
  let letzteZeit = performance.now();
  let bildId = 0;
  let zeit = 0;
  let kameraSicher: Vektor3 | null = null;
  const matrixTemp = new THREE.Matrix4();
  const quatTemp = new THREE.Quaternion();
  const upTemp = new THREE.Vector3(0, 1, 0);

  // Kartenansicht "Karte": feste Kamera senkrecht von oben, nur Kartenmitte und Zoom ändern sich.
  let kartenZoomWert = KARTE_ZOOM_MIN;
  const kartenMitteWert = {x: 0, z: 0};
  const himmelFog = scene.fog;
  const setzeKartenMitteBegrenzt = (x: number, z: number): void => {
    const hoehe = kartenKameraHoehe(w, h, masse.breite, masse.tiefe, kartenZoomWert, KARTE_FOV);
    const sicht = kartenSichtGroesse(w, h, hoehe, KARTE_FOV);
    const mitte = begrenzeKartenMitte(x, z, sicht.breite, sicht.tiefe, masse.halbBreite, masse.halbTiefe);
    kartenMitteWert.x = mitte.x;
    kartenMitteWert.z = mitte.z;
  };

  const neuesBild = (jetzt: number): void => {
    if (!aktiv) return;
    bildId = requestAnimationFrame(neuesBild);
    const dt = Math.min(0.05, Math.max(0, (jetzt - letzteZeit) / 1000));
    letzteZeit = jetzt;
    zeit += dt;

    // v5.0: Meer und Binnenwasser sanft weiterziehen (nur Textur-Offsets, kein neues Netz).
    wasserTextur.offset.x = (wasserTextur.offset.x + dt * 0.02) % 1;
    wasserTextur.offset.y = (wasserTextur.offset.y + dt * 0.012) % 1;
    wellenTextur.offset.x = (wellenTextur.offset.x - dt * 0.028) % 1;
    wellenTextur.offset.y = (wellenTextur.offset.y + dt * 0.017) % 1;
    gewaesserTextur.offset.x = (gewaesserTextur.offset.x + dt * 0.055) % 1;
    gewaesserTextur.offset.y = (gewaesserTextur.offset.y + dt * 0.03) % 1;

    // Schiffe fahren auf ihren Seerouten und schaukeln leicht.
    if (schiffe.routen.length > 0) {
      for (let i = 0; i < schiffe.routen.length; i++) {
        const p = schiffPosition(schiffe.routen[i], zeit);
        const wippen = Math.sin(zeit * 1.6 + i * 1.3) * 0.035;
        quatTemp.setFromAxisAngle(upTemp, p.yaw);
        matrixTemp.compose(new THREE.Vector3(p.x, WASSER_HOEHE + 0.02 + wippen, p.z), quatTemp, new THREE.Vector3(1.5, 1.5, 1.5));
        schiffe.mesh.setMatrixAt(i, matrixTemp);
      }
      schiffe.mesh.instanceMatrix.needsUpdate = true;
    }

    // Kartenansicht (v4.0): ganze Karte von oben als Brett, feste Kamera, kein Laufen.
    if (ansichtKarte) {
      const hoehe = kartenKameraHoehe(w, h, masse.breite, masse.tiefe, kartenZoomWert, KARTE_FOV);
      setzeKartenMitteBegrenzt(kartenMitteWert.x, kartenMitteWert.z);
      camera.up.set(0, 0, -1);
      camera.position.set(kartenMitteWert.x, hoehe, kartenMitteWert.z);
      camera.near = Math.max(5, hoehe - 150);
      camera.far = hoehe + 250;
      camera.fov = KARTE_FOV;
      camera.aspect = w / h;
      camera.lookAt(kartenMitteWert.x, 0, kartenMitteWert.z);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
      if (!bereit) bereit = true;
      return;
    }

    // Leichter Tageslauf: Lichtfarbe und Helligkeit folgen dem Tagesanteil (bei Pause steht er still).
    wendeTagesLichtAn();
    // Himmelskuppel folgt der Kamera, damit der Farbverlauf immer im Hintergrund steht.
    himmelkuppel.mesh.position.copy(camera.position);

    // Wolken (hoechstens 8 flache Flaechen) ziehen langsam nach Osten.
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

    // Bewegung relativ zur Kamera über den Rapier-Charakter-Controller.
    const eingabeWert: EingabeVektor = eingabe.liesBewegung();
    const springen = eingabe.willSpringen();
    const schritt = physik.schritt(eingabeWert, kameraZustand.yaw, dt, springen);
    setzeFigurPosition();

    // Figur: Lauf-Animation und Blickrichtung (dreht mit 10 rad/s).
    const laeuft = schritt.strecke > 0.0004 || physik.tempo() > 0.25;
    avatar.aktualisiere(dt, laeuft, schritt.amBoden, laeuft ? physik.blick() : null);

    // Sonne folgt der Figur, damit der Schatten scharf bleibt.
    sonne.position.set(
      schritt.x + sonneRichtung.x * 45,
      Math.max(12, sonneRichtung.y * 45),
      schritt.z + sonneRichtung.z * 45,
    );
    sonne.target.position.set(schritt.x, 0, schritt.z);
    sonne.target.updateMatrixWorld();

    // Kamera zieht sanft hinterher (Lerp 0,12 pro Bild bei 60 FPS).
    const ziel = zielFuerKamera();
    const f = 1 - Math.pow(1 - KAMERA_LERP, Math.min(2.5, dt * 60));
    zielGeglaettet = {
      x: zielGeglaettet.x + (ziel.x - zielGeglaettet.x) * f,
      y: zielGeglaettet.y + (ziel.y - zielGeglaettet.y) * f,
      z: zielGeglaettet.z + (ziel.z - zielGeglaettet.z) * f,
    };
    // Kameraposition mit Kollision gegen Berge, Häuser und Boden.
    const roh = kameraPosition(zielGeglaettet, kameraZustand);
    const nahe = naheHindernisse(zielGeglaettet, roh);
    const sicher = begrenzeKameraPosition(zielGeglaettet, roh, nahe, bodenHoehe);
    if (!kameraSicher) {
      kameraSicher = sicher;
    } else {
      // Schneller heran (Hindernis), langsamer wieder heraus.
      const dIst = Math.hypot(kameraSicher.x - zielGeglaettet.x, kameraSicher.y - zielGeglaettet.y, kameraSicher.z - zielGeglaettet.z);
      const dSoll = Math.hypot(sicher.x - zielGeglaettet.x, sicher.y - zielGeglaettet.y, sicher.z - zielGeglaettet.z);
      const fk = 1 - Math.pow(dSoll <= dIst ? 0.5 : 0.82, Math.min(2.5, dt * 60));
      kameraSicher = {
        x: kameraSicher.x + (sicher.x - kameraSicher.x) * fk,
        y: kameraSicher.y + (sicher.y - kameraSicher.y) * fk,
        z: kameraSicher.z + (sicher.z - kameraSicher.z) * fk,
      };
      kameraSicher = begrenzeKameraPosition(zielGeglaettet, kameraSicher, nahe, bodenHoehe);
    }
    camera.position.set(kameraSicher.x, kameraSicher.y, kameraSicher.z);
    camera.lookAt(zielGeglaettet.x, zielGeglaettet.y, zielGeglaettet.z);
    camera.updateMatrixWorld();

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
      physik.entferne();
      for (const g of plattformGeos) g.dispose();
      for (const m of plattformMaterialien) m.dispose();
      kachelTextur?.dispose();
      brettTextur?.dispose();
      detailTextur.dispose();
      landnamen?.entsorgen();
      gewaesser.geo.dispose();
      gewaesserMat.dispose();
      gewaesserTextur.dispose();
      avatar.entsorge();
      deko.entsorgen();
      relief.entsorgen();
      schiffe.entsorgen();
      wolken.entsorgen();
      himmelkuppel.entsorgen();
      for (const mesh of [baeume.staemme, baeume.kronen]) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        mesh.dispose();
      }
      kontaktGeo.dispose();
      kontaktMat.dispose();
      kontaktTextur.dispose();
      wasserTextur.dispose();
      wellenTextur.dispose();
      uferTextur.dispose();
      uferGeo.dispose();
      uferMat.dispose();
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
      avatar.setzeFarbe(farbe);
    },

    springeZu(lat: number, lon: number): void {
      const punkt = lonLatZuWelt(lon, lat);
      if (ansichtKarte) {
        // In der Kartenansicht wird die Karte nur dorthin geschoben (keine Figur in der Nähe).
        setzeKartenMitteBegrenzt(punkt.x, punkt.z);
        return;
      }
      const begrenzt = begrenzeAufKarte(punkt.x, punkt.z, 1);
      const frei = findeStartAufLand(landPruefer, begrenzt.x, begrenzt.z);
      physik.springeZu(frei.x, 0, frei.z);
      setzeFigurPosition();
      zielGeglaettet = zielFuerKamera();
      kameraSicher = null;
      const roh = kameraPosition(zielGeglaettet, kameraZustand);
      const cam = begrenzeKameraPosition(zielGeglaettet, roh, naheHindernisse(zielGeglaettet, roh), bodenHoehe);
      camera.position.set(cam.x, cam.y, cam.z);
      camera.lookAt(zielGeglaettet.x, zielGeglaettet.y, zielGeglaettet.z);
      camera.updateMatrixWorld();
    },

    fokus(): void {
      kameraZustand.yaw = 0;
      kameraZustand.neigung = standardNeigung(w, h, mobil);
      kameraZustand.abstand = standardAbstand(w, h, mobil);
      nutzerNeigung = false;
      nutzerZoom = false;
      zielGeglaettet = zielFuerKamera();
      kameraSicher = null;
    },

    setzeSchulter(aktiviert: boolean): void {
      kameraZustand.schulter = Boolean(aktiviert);
    },

    schulterAktiv(): boolean {
      return Boolean(kameraZustand.schulter);
    },

    figurImBild(): number {
      if (ansichtKarte) return 0;
      const p = physik.position();
      camera.updateMatrixWorld();
      const unten = new THREE.Vector3(p.x, p.y, p.z).project(camera);
      const oben = new THREE.Vector3(p.x, p.y + FIGUR_HOEHE, p.z).project(camera);
      return Math.abs(oben.y - unten.y) / 2;
    },

    setzeHindernisse(hindernisse: readonly KameraHindernis[]): void {
      hausHindernisse = Array.isArray(hindernisse) ? hindernisse : [];
      physik.setzeHindernisse([...reliefPhysik, ...hausHindernisse]);
      // Steckt die Figur in einem neuen Hindernis (z. B. Haus direkt am Start), nach außen schieben.
      const p = physik.position();
      for (const h of hausHindernisse) {
        const dx = p.x - h.x;
        const dz = p.z - h.z;
        const d = Math.hypot(dx, dz);
        const min = h.r + 0.5;
        if (d < min && p.y < h.h) {
          const nx = d > 1e-4 ? dx / d : 1;
          const nz = d > 1e-4 ? dz / d : 0;
          const zielX = h.x + nx * (min + 0.1);
          const zielZ = h.z + nz * (min + 0.1);
          if (landPruefer(zielX, zielZ)) {
            physik.springeZu(zielX, 0, zielZ);
            setzeFigurPosition();
            zielGeglaettet = zielFuerKamera();
            kameraSicher = null;
          }
          break;
        }
      }
    },

    landUnter(x: number, y: number, breite: number, hoehe: number, radiusPx = 0): string | null {
      return landUnterBildschirm(x, y, breite, hoehe, camera, radiusPx);
    },

    avatarPosition(): {x: number; z: number} {
      const p = physik.position();
      return {x: p.x, z: p.z};
    },

    istBereit(): boolean {
      return bereit;
    },

    aktuellePosition(): {lat: number; lon: number} {
      const p = physik.position();
      return weltZuLonLat(p.x, p.z);
    },

    setzeAnsicht(karte: boolean): void {
      const an = Boolean(karte);
      if (an === ansichtKarte) return;
      ansichtKarte = an;
      // Figur, Kontaktkreis und Wolken stören die Draufsicht; die Eingabe ist gesperrt.
      avatar.gruppe.visible = !an;
      kontaktKreis.visible = !an;
      wolken.mesh.visible = !an;
      himmelkuppel.mesh.visible = !an;
      detail.visible = !an;
      wellen.visible = !an;
      eingabe.sperre(an);
      scene.fog = an ? null : himmelFog;
      if (an) {
        // v4.4: Kartenansicht (ganz raus) – ruhiges, neutrales Licht, keine Wolken ueber der Karte.
        wendeStimmungAn(KARTEN_LICHT);
        (scene.background as THREE.Color).set(KARTEN_LICHT.horizontFarbe);
        // v5.0: warme Sonne und weiche Schatten über ganz Europa.
        setzeSchattenFuerKarte(true);
        setzeKartenMitteBegrenzt(kartenMitteWert.x, kartenMitteWert.z);
      } else {
        // Zurueck zum Laufen: naechstes Bild setzt wieder das Tageslicht.
        letzterAnteil = -1;
        setzeSchattenFuerKarte(false);
        // Zurück zum Laufen: Kamera wieder hinter die Figur.
        camera.up.set(0, 1, 0);
        camera.near = 0.08;
        camera.far = 400;
        camera.fov = standardFov(w, h);
        camera.updateProjectionMatrix();
        zielGeglaettet = zielFuerKamera();
        kameraSicher = null;
      }
    },

    ansichtAktiv(): boolean {
      return ansichtKarte;
    },

    setzeKartenZoom(zoom: number): void {
      kartenZoomWert = begrenzeKartenZoom(zoom);
      setzeKartenMitteBegrenzt(kartenMitteWert.x, kartenMitteWert.z);
    },

    kartenZoom(): number {
      return kartenZoomWert;
    },

    setzeKartenMitte(x: number, z: number): void {
      setzeKartenMitteBegrenzt(x, z);
    },

    kartenMitte(): {x: number; z: number} {
      return {x: kartenMitteWert.x, z: kartenMitteWert.z};
    },

    statistik(): {calls: number; dreiecke: number; pixelVerhaeltnis: number} {
      return {
        calls: renderer.info.render.calls,
        dreiecke: renderer.info.render.triangles,
        pixelVerhaeltnis: renderer.getPixelRatio(),
      };
    },

    lichtLage(): LichtLage {
      return {
        lichtFarbe: `#${sonne.color.getHexString()}`,
        sonneStaerke: sonne.intensity,
        schattenFarbe: `#${hemisphaere.color.getHexString()}`,
        himmelFarbe: `#${(scene.background as THREE.Color).getHexString()}`,
        nebelFarbe: scene.fog instanceof THREE.Fog ? `#${scene.fog.color.getHexString()}` : '',
        himmelStaerke: hemisphaere.intensity,
        wolkenAnzahl: wolken.mesh.count,
        wolkenSichtbar: wolken.mesh.visible,
        kuppelSichtbar: himmelkuppel.mesh.visible,
        tagesAnteil: ansichtKarte ? 0 : tagesAnteilJetzt(),
      };
    },

    kamera: camera,
    ziele: [scene],
  };

  return laufwelt;
}

// Maße, die in der Anzeige verwendet werden (für Tests und Doku).
export const LAUFWELT_MASSE = {
  LAUF_TEMPO,
  PLATTFORM_HOEHE,
  KACHEL_GROESSE,
  KANTE_BREITE,
  WASSER_HOEHE,
} as const;
