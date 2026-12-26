// Schnittstelle der 3D-Laufwelt von "Europa-Krone" für die Seite /europa.
// Die Seite ruft starteLaufwelt() auf und arbeitet danach nur mit dem zurückgegebenen Laufwelt-Objekt.
// v5.7: dichte Welt (6 m je Breitengrad), Städte als weiße Ovale mit dunklem Namensschild
// ohne 3D-Gebäude, gekörnter Pastellboden, dicke schwarze Grenzlinien flach auf dem Boden,
// flaches hellblaues Wasser ohne hohe Küstenwände, Blockfigur mit Kleidung, flache Kamera
// mit Horizont bei rund 39 % von oben und weißen Wolken am Horizont.
// v5.5: flache Länderfarben, Wasser begehbar, Rapier.
import * as THREE from 'three';
import {EUROPA_MAP} from '../lib/mapData';
import {Avatar, FIGUR_SICHTBAR_HOEHE} from './avatar';
import {Eingabe} from './eingabe';
import {
  LAUF_TEMPO,
  type EingabeVektor,
} from './bewegung';
import {
  KAMERA_LERP,
  KAMERA_START_YAW,
  begrenzeKameraPosition,
  bildVersatzPixel,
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
import {
  EROBERT_RAND_FARBE,
  VERBUENDET_RAND_FARBE,
  VERBUENDET_RAND_M,
  VERBUENDET_RAND_Y,
  baueErobertRaender,
  baueGleichfarbenGrenzen,
  baueBrett,
  setzeLandFarben as setzeBrettFarben,
  type BrettLand,
} from './brett';
import {gleichfarbigeNachbarn} from './landFarben';
import {type DecoHausStandort} from './deko';
import {KARTE_FOV, KARTE_ZOOM_MIN, begrenzeKartenMitte, begrenzeKartenZoom, kartenKameraHoehe, kartenSichtGroesse} from './kartenansicht';
import {bodenPunktAusBildschirm, landUnterBildschirm} from './landtreffer';
import {parsePath} from '../lib/geo';
import {terrainY, verteileRelief, type ReliefPunkt} from './gelaende';
import {GEWAESSER_Y, baueGewaesserNetz, markiereFlussnaehe, sperreBinnenwasser} from './gewaesser';
import {erstelleLandwegNetz, type LandwegNetz} from '../map/landweg';
import {KUESTEN_ABSTAND_MAX_M as KUESTEN_ABSTAND_MAX, erstelleKuestenFeld, erstelleWasserMaterial} from './wasser';
import {LANDNAME_ATLAS, erstelleLandnamenEbene, landnamenPlaetze} from './landnamen3d';
import {findeSchiffsrouten, schiffPosition} from './schiffe';
import {HIMMEL_WOLKEN_MAX, KARTEN_LICHT, tagesLicht, wolkenX, type LichtStimmung} from './himmel';
import {istGrafikStufe, werteFuer, type GrafikStufe, type GrafikWerte} from './grafik';
import {anzahlFuerArt, baumArtFuer, ladeModellPaket, nutztModelle, type ModellPaket} from './modelle';
import {
  KANTE_BREITE,
  KACHEL_GROESSE,
  PLATTFORM_HOEHE,
  WASSER_HOEHE,
  type Punkt2,
} from './plattformen';
import {CharakterPhysik, ladeRapier} from './physik';
import {
  WELT_SKALA,
  begrenzeAufKarte,
  erstelleLandPruefer,
  istAufKartenFlaeche,
  filtereKleineRinge,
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
  /** v4.4: Tagesanteil des Spieltages (0 bis 1, ein Tag = 75 s) fuer den leichten Tageslauf des Lichts. */
  tagesAnteil?: () => number;
  /** v6.6: Grafik-Qualitaetsstufe beim Start (Standard: mittel). */
  grafik?: GrafikStufe;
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
  /** v7.2: Bodenhoehe (terrainY) an einem Weltpunkt; Staedte und Schilder sitzen darauf. */
  bodenHoehe(x: number, z: number): number;
  /** Kartenmittelpunkt in Weltkoordinaten (Meter, x rechts, z nach Süden), wird begrenzt. */
  setzeKartenMitte(x: number, z: number): void;
  /** Aktueller Kartenmittelpunkt in Weltkoordinaten. */
  kartenMitte(): {x: number; z: number};
  /** Zählt die Zeichenaufrufe und Dreiecke des letzten Bilds (für Test und Doku). */
  statistik(): {calls: number; dreiecke: number; pixelVerhaeltnis: number};
  /** v4.4: aktuelle Lichtstimmung und Himmel (fuer Test und Doku). */
  lichtLage(): LichtLage;
  /** v5.14: Fliese unter Maus/Finger hervorheben (eigen = grün, feind = rot). */
  zeigeFlieseMarkierung(x: number, z: number, art: 'eigen' | 'feind' | 'neutral', dauerS?: number): void;
  /** v5.14: Fliesen-Markierung ausblenden. */
  versteckeFlieseMarkierung(): void;
  /** v5.14: Anteil des Meeres im Blick (0..1) für das Wassergeräusch. */
  meerImBlick(): number;
  /** v5.15: Lage der Figur (Fuesse, Bodenhoehe, Land/Wasser) fuer Pruefung und Doku. */
  figurLage(): {x: number; y: number; z: number; standHoehe: number; aufLand: boolean; wasserY: number};
  /** v5.16: Landfarben nach Besitz setzen (Erobererfarbe mit Muster/Rand) oder null fuer Kartenfarben. */
  setzeLandFarben(besitz: Readonly<Record<string, {farbe: string; erobert?: boolean; besitzer?: string | null}>> | null): void;
  /** v9.0: Verbündete Länder bekommen einen kräftig grünen Rand auf der Karte. */
  setzeVerbuendete(ids: readonly string[]): void;
  /** v9.0: Aktuell markierte verbündete Länder (für Prüfung und Doku). */
  verbuendete(): string[];
  /** v5.16/v7.5: Aktuelle Landfarben, Erobert-Kennzeichen und Besitzer auf dem Brett. */
  landFarben(): {id: string; farbe: string; erobert: boolean; besitzer?: string | null}[];
  /**
   * v6.5: Landweg zwischen zwei Orten (Meter in Weltkoordinaten wird hier uebernommen).
   * Liefert Stuetzpunkte von Start bis Ziel nur ueber Land; null, wenn Wasser dazwischen liegt.
   */
  landweg(von: {lat: number; lon: number}, nach: {lat: number; lon: number}): {lon: number; lat: number}[] | null;
  /** v6.6: Grafik-Qualitaetsstufe live umschalten (niedrig, mittel, hoch, ultra). */
  setzeGrafik(stufe: GrafikStufe): void;
  /** v6.6: Aktuelle, messbare Grafikwerte (Schatten, Objekte, Sicht, Wasser, Schilder). */
  grafikLage(): GrafikLage;
}

/**
 * v6.5: Baut das Landweg-Netz aus der Landmaske der Laufwelt. Seen und Fjorde sind Wasser
 * (nicht begehbar), Flussnaehe kostet nur Zusatzkosten (sonst waeren viele Staedte getrennt).
 */
function erstelleKartenLandweg(landPruefer: (x: number, z: number) => boolean): LandwegNetz {
  const masse = weltMasse();
  const W = 1024;
  const H = Math.max(1, Math.round((W * masse.tiefe) / masse.breite));
  const raster = new Uint8Array(W * H);
  for (let py = 0; py < H; py++) {
    const z = ((py + 0.5) / H) * masse.tiefe - masse.halbTiefe;
    for (let px = 0; px < W; px++) {
      const x = ((px + 0.5) / W) * masse.breite - masse.halbBreite;
      raster[py * W + px] = landPruefer(x, z) ? 1 : 0;
    }
  }
  const kosten = new Uint8Array(W * H);
  const grund = {land: raster, breitePx: W, hoehePx: H, weltBreite: masse.breite, weltTiefe: masse.tiefe};
  sperreBinnenwasser({...grund, fluesse: false});
  markiereFlussnaehe(kosten, grund);
  return erstelleLandwegNetz({...grund, zusatzKosten: kosten});
}

export interface GrafikLage extends GrafikWerte {
  wolkenSichtbar: boolean;
  dekoSchattenAnzahl: number;
  kartenModus: boolean;
  /** echte 3D-Modelle: aus (niedrig/mittel), laedt, an (hoch/ultra) oder fehler */
  modelle: 'aus' | 'laedt' | 'an' | 'fehler';
  /** Zahl der sichtbaren Bäume aus echten Modellen (0 auf niedrig/mittel). */
  baumModelle: number;
  /** Zeigt die Spielfigur gerade das echte Menschen-Modell? */
  figurModell: boolean;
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


/** v5.14: Weicher Rahmen für die hervorgehobene Fliese beim Truppen-Klick (weiß, wird eingefärbt). */
function erstelleFliesenTextur(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const r = 22;
    const umriss = (x: number, y: number, w: number, h: number): void => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };
    umriss(17, 17, 94, 94);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.fill();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 8;
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(255, 255, 255, 1)';
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(20, 40, 25, 0.55)';
    ctx.stroke();
    umriss(34, 34, 60, 60);
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.55;
    ctx.stroke();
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
  standorte: {x: number; z: number; hoehe: number; breite: number; dreh: number}[];
}

/** Zielhöhe der echten Baum-Modelle je Einheit Baumhöhe (Klötzchen: rund 1,17). */
const BAUM_MODELL_HOEHE = 1.25;

/** Backt ein geladenes Baum-Modell auf Höhe 1, Füße bei y = 0, Mitte bei x/z = 0. */
function baueBaumVorlage(wurzel: THREE.Object3D): {geometrie: THREE.BufferGeometry; material: THREE.Material}[] {
  wurzel.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wurzel);
  const hoehe = Math.max(0.001, box.max.y - box.min.y);
  const mitteX = (box.min.x + box.max.x) / 2;
  const mitteZ = (box.min.z + box.max.z) / 2;
  const norm = new THREE.Matrix4()
    .makeScale(1 / hoehe, 1 / hoehe, 1 / hoehe)
    .multiply(new THREE.Matrix4().makeTranslation(-mitteX, -box.min.y, -mitteZ));
  const teile: {geometrie: THREE.BufferGeometry; material: THREE.Material}[] = [];
  wurzel.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometrie = mesh.geometry.clone();
    geometrie.applyMatrix4(norm.clone().multiply(mesh.matrixWorld));
    const quelle = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    // Eigene Materialkopie je Baumart; die Kenney-Farben werden auf Welt-Grün/Braun gebracht.
    const mat = quelle.clone() as THREE.Material & {color?: THREE.Color};
    if ((mat.name === 'leafsGreen' || mat.name === '_defaultMat') && mat.color) mat.color.set('#3f9c45');
    else if (mat.name === 'woodBark' && mat.color) mat.color.set('#6e4a2e');
    teile.push({geometrie, material: mat});
    mesh.geometry.dispose();
  });
  return teile;
}

/** 1500 (Handy) bzw. 1700 (PC) Bäume: rund um Städte, an Küsten und in Gruppen, nur auf Land. */
function baueBaeume(anzahl: number, staedtePunkte: {x: number; z: number}[], land = erstelleLandPruefer(1024), hoeheBei?: (x: number, z: number) => number): BaumTeile {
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
    // v7.1: Bäume stehen auf terrainY (dieselbe Höhenfunktion wie Städte und Figur).
    const by = hoeheBei ? Math.max(0, hoeheBei(b.x, b.z)) : 0;
    matrix.compose(new THREE.Vector3(b.x, by, b.z), quat, new THREE.Vector3(b.breite, b.hoehe, b.breite));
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
    standorte: staemme,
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
    const schnee = new THREE.ConeGeometry(0.34, 0.34, 6);
    schnee.translate(0, 0.67, 0);
    const bergGeo = verschmelzeKronen([
      {geo: fels, farbe: new THREE.Color('#8a8578')},
      {geo: schnee, farbe: new THREE.Color('#f4f6f8')},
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
    // v5.7: weiche weiße Wolken am Horizont (nur Farbverlauf + Wolkenband im Shader).
    fragmentShader: [
      'uniform vec3 uZenit; uniform vec3 uHorizont; varying vec3 vRichtung;',
      'void main() {',
      '  vec3 d = normalize(vRichtung);',
      '  float h = clamp(d.y, 0.0, 1.0);',
      '  float f = pow(h, 0.55);',
      '  vec3 farbe = mix(uHorizont, uZenit, f);',
      '  float az = atan(d.z, d.x);',
      '  float band = smoothstep(0.012, 0.055, h) * (1.0 - smoothstep(0.07, 0.2, h));',
      '  float w1 = sin(az * 5.0 + sin(az * 3.0 + 1.3) * 2.0 + h * 34.0);',
      '  float w2 = sin(az * 11.0 + sin(az * 4.0 + 0.4) * 1.5 - h * 46.0);',
      '  float w3 = sin(az * 19.0 + h * 70.0);',
      '  float wolke = smoothstep(0.2, 0.85, 0.5 * w1 + 0.3 * w2 + 0.2 * w3 + 0.3);',
      '  farbe = mix(farbe, vec3(1.0), band * wolke * 0.85);',
      '  gl_FragColor = vec4(farbe, 1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '}',
    ].join('\n'),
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
): {gruppe: THREE.Group; anzahlHaeuser: number; anzahlSchatten: number; schattenMesh: THREE.InstancedMesh | null; entsorgen: () => void} {
  const gruppe = new THREE.Group();
  gruppe.name = 'deko';
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const farbe = new THREE.Color();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  let schattenMesh: THREE.InstancedMesh | null = null;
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
    schattenMesh = schatten;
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
    schattenMesh,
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
  let grafikStufe: GrafikStufe = optionen.grafik && istGrafikStufe(optionen.grafik) ? optionen.grafik : 'mittel';
  let grafik: GrafikWerte = werteFuer(grafikStufe, mobil);

  // --- Renderer -------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({antialias: !mobil && grafik.kantenGlaettung, powerPreference: 'high-performance'});
  // Pixelverhältnis je Grafikstufe (mittel hoechstens 1,5 wie seit v4.0), weiche Schatten seit v5.0.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, grafik.pixelRatio));
  renderer.shadowMap.enabled = true;
  // v5.8: PCFShadowMap mit Radius 3 (weiche Schatten, kein veralteter PCFSoft-Modus).
  renderer.shadowMap.type = THREE.PCFShadowMap;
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
  // v5.7/v6.6: hellblauer Himmel, Dunst in der Ferne (Nah/Fern und Sichtweite je Grafikstufe).
  scene.fog = new THREE.Fog(0xbfe0f7, grafik.nebelNah, grafik.nebelFern);
  const himmelFog = scene.fog;

  const camera = new THREE.PerspectiveCamera(standardFov(w, h), w / h, 0.08, grafik.sichtweite);

  // v5.0: Warmes Licht mit weichen Schatten (PCFSoft, 1024 auf dem Handy, 2048 am PC).
  // v5.6: neutrales Himmelslicht von unten (kein beiger Boden-Schein).
  const hemisphaere = new THREE.HemisphereLight(0xd6e9ff, 0xcfd9e4, 1.0);
  scene.add(hemisphaere);
  const sonne = new THREE.DirectionalLight(0xfff1d6, 1.8);
  sonne.castShadow = grafik.schatten;
  // v5.8/v6.6: Schattenkarte je Stufe (1024 mittel, 2048 hoch, 4096 ultra), enger Bereich um die Figur.
  let letzteSchattenKarte = Math.max(1024, grafik.schattenKarte);
  sonne.shadow.mapSize.set(letzteSchattenKarte, letzteSchattenKarte);
  sonne.shadow.camera.near = 1;
  sonne.shadow.camera.far = 150;
  sonne.shadow.camera.left = -32;
  sonne.shadow.camera.right = 32;
  sonne.shadow.camera.top = 32;
  sonne.shadow.camera.bottom = -32;
  sonne.shadow.bias = -0.0003;
  sonne.shadow.normalBias = 0.06;
  sonne.shadow.radius = 3;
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

  // v5.14: Materialien des prozeduralen Wassers (Meer, Flüsse, Seen).
  const wasserMaterialien: THREE.ShaderMaterial[] = [];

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
    for (const m of wasserMaterialien) {
      m.uniforms.uSonne.value.set(stimmung.lichtFarbe);
      m.uniforms.uHimmel.value.set(stimmung.horizontFarbe);
      m.uniforms.uNebel.value.set(stimmung.horizontFarbe);
    }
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

  // --- Meer (unter den Plattformen): prozedurales Wasser (v5.14) -----------------
  // Farbe nach Küstenabstand (Türkis am Ufer, dunkel draußen), weiche Wellen, Glanz und Schaumkante.
  const MEER_GROESSE = 16000;
  const kuestenFeld = erstelleKuestenFeld();
  const leerTextur = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  leerTextur.needsUpdate = true;
  const abstandsTextur = kuestenFeld?.textur ?? leerTextur;
  const abstandMax = kuestenFeld?.maxMeter ?? KUESTEN_ABSTAND_MAX;
  const wasserGeo = new THREE.PlaneGeometry(MEER_GROESSE, MEER_GROESSE);
  const wasserMat = erstelleWasserMaterial({
    abstand: abstandsTextur,
    kuesteAktiv: Boolean(kuestenFeld),
    halbBreite: masse.halbBreite,
    halbTiefe: masse.halbTiefe,
    maxMeter: abstandMax,
  });
  wasserMaterialien.push(wasserMat);
  const wasser = new THREE.Mesh(wasserGeo, wasserMat);
  wasser.rotation.x = -Math.PI / 2;
  // v5.14: 8 cm unter der Landesfläche (y = 0), damit der Tiefenpuffer das Wasser an der Küste
  // sicher hinter dem Land hält (mit Shader-Material nötig; polygonOffset bleibt an).
  wasser.position.y = WASSER_HOEHE - 0.08;
  wasser.renderOrder = -4;
  // v7.1: Das Meer schreibt keinen Tiefenwert. Es wird zuerst gezeichnet, danach das Land:
  // so kann das Wasser an der Küste und im flachen Blickwinkel nie über das Land flackern.
  wasserMat.depthWrite = false;
  wasser.userData.keinSchatten = true;
  scene.add(wasser);
  // v7.1: Seeboden unter dem Wasser (Sandton), damit von unten und an der Küste kein Loch zu sehen ist.
  const seebodenMat = new THREE.MeshLambertMaterial({color: '#c9b98a'});
  const seeboden = new THREE.Mesh(wasserGeo, seebodenMat);
  seeboden.name = 'seeboden';
  seeboden.rotation.x = -Math.PI / 2;
  seeboden.position.y = WASSER_HOEHE - 1.6;
  seeboden.renderOrder = -5;
  seeboden.userData.keinSchatten = true;
  scene.add(seeboden);

  // --- Karte, Farben ---------------------------------------------------------
  let landId = normalisiereLandId(optionen.landId);
  let farbe = pruefeFarbe(optionen.farbe, landFarbe(landId));

  // --- Die Karte als flaches Brett im Wasser (v5.5, Küsten v5.6) -------------
  // Alle Länder-Klötze sind zu vier Netzen verschmolzen: Oberseiten in klarer Landesfarbe,
  // Seitenwände in dunklerer Landesfarbe, dünne Kante und schmale dunkle Grenzlinien.
  // v5.6: Winzige Insel-Reste (unter MIN_INSEL_FLAECHE_M2) kommen nicht aufs Brett.
  const brettFlaechen: BrettLand[] = [];
  for (const land of EUROPA_MAP.countries) {
    const ringe: Punkt2[][] = [];
    for (const pfadTeile of parsePath(land.path)) {
      if (pfadTeile.length < 3) continue;
      ringe.push(pfadTeile.map(([ex, ey]) => kartenEinheitZuWelt(ex, ey)));
    }
    brettFlaechen.push({id: land.id, name: land.name, farbe: landPaletteFarbe(land.id), pfad: land.path, ringe: filtereKleineRinge(ringe)});
  }
  const brett = baueBrett(brettFlaechen);
  const plattformGruppe = new THREE.Group();
  plattformGruppe.name = 'landbrett';
  const plattformMaterialien: THREE.Material[] = [];
  const plattformGeos: THREE.BufferGeometry[] = [brett.oben, brett.seiten, brett.kante, brett.grenzen, brett.kueste];
  // v5.8: Pastell-Landesfarben als Vertex-Farben; die Körnung kommt als prozedurales Noise
  // direkt im Shader aus den Weltkoordinaten – keine Textur, kein Kacheln.
  const brettObenMat = new THREE.MeshLambertMaterial({vertexColors: true});
  brettObenMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aErobert;\nvarying vec2 vWeltXZ;\nvarying float vErobert;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWeltXZ = (modelMatrix * vec4(position, 1.0)).xz;\nvErobert = aErobert;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', [
        '#include <common>',
        'varying vec2 vWeltXZ;',
        'varying float vErobert;',
        'float ekHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float ekNoise(vec2 p) {',
        '  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(ekHash(i), ekHash(i + vec2(1.0, 0.0)), f.x), mix(ekHash(i + vec2(0.0, 1.0)), ekHash(i + vec2(1.0, 1.0)), f.x), f.y);',
        '}',
      ].join('\n'))
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'float ekKorn = ekNoise(vWeltXZ * 7.0) * 0.5 + ekNoise(vWeltXZ * 21.0) * 0.32 + ekNoise(vWeltXZ * 2.1) * 0.18;',
        'float ekFleck = ekNoise(vWeltXZ * 0.8 + 17.0);',
        'diffuseColor.rgb *= 0.9 + ekKorn * 0.14 + (ekFleck - 0.5) * 0.08;',
        // v7.1: Schnee- und Sandflecken als weiches prozedurales Rauschen aus Weltkoordinaten.
        'float ekSchnee = smoothstep(0.7, 0.86, ekNoise(vWeltXZ * 0.23 + 4.7)) * smoothstep(0.35, 0.7, ekNoise(vWeltXZ * 0.9 + 11.0));',
        'float ekSand = smoothstep(0.66, 0.84, ekNoise(vWeltXZ * 0.31 + 31.0)) * smoothstep(0.35, 0.7, ekNoise(vWeltXZ * 1.1 + 5.0));',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.93, 0.95), ekSchnee * 0.22);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.82, 0.62), ekSand * 0.2);',
        // v5.16: Erobertes Gebiet traegt die Farbe des Eroberers mit klaren diagonalen Streifen.
        'if (vErobert > 0.5) {',
        '  float ekStreifen = step(0.5, fract((vWeltXZ.x + vWeltXZ.y) * 0.42));',
        '  diffuseColor.rgb *= mix(0.74, 1.0, ekStreifen);',
        '}',
      ].join('\n'));
  };
  brettObenMat.customProgramCacheKey = () => 'ek-boden-korn-v71';
  const brettSeitenMat = new THREE.MeshLambertMaterial({vertexColors: true});
  const brettKanteMat = new THREE.MeshBasicMaterial({vertexColors: true});
  // v7.1: dicke schwarze Linie (Band 6 m, 6 cm über dem Boden) flach auf dem Boden,
  // entlang aller Grenzen und Küsten; polygonOffset + depthWrite: false gegen Flackern.
  const brettGrenzenMat = new THREE.MeshBasicMaterial({color: '#111418', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false});
  const brettKuesteMat = new THREE.MeshBasicMaterial({color: '#9fdcf8', polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, depthWrite: false});
  plattformMaterialien.push(brettObenMat, brettSeitenMat, brettKanteMat, brettGrenzenMat, brettKuesteMat);
  const brettObenMesh = new THREE.Mesh(brett.oben, brettObenMat);
  brettObenMesh.renderOrder = -1;
  brettObenMesh.receiveShadow = true;
  const brettSeitenMesh = new THREE.Mesh(brett.seiten, brettSeitenMat);
  brettSeitenMesh.renderOrder = -1;
  const brettKantenMesh = new THREE.Mesh(brett.kante, brettKanteMat);
  brettKantenMesh.renderOrder = 0;
  brettKantenMesh.userData.keinSchatten = true;
  // v5.9: kein Flachwasser-Band mehr (es lag als hellblauer Rahmen um jedes Land und ließ Europa wie Inseln wirken).
  const brettGrenzenMesh = new THREE.Mesh(brett.grenzen, brettGrenzenMat);
  brettGrenzenMesh.renderOrder = 3;
  brettGrenzenMesh.userData.keinSchatten = true;
  // v7.2: dicke schwarze Grenzlinien nur in der Kartenansicht (Laufmodus schlanker).
  const brettGrenzenDickMesh = new THREE.Mesh(brett.grenzenDick, brettGrenzenMat);
  brettGrenzenDickMesh.renderOrder = 3;
  brettGrenzenDickMesh.userData.keinSchatten = true;
  brettGrenzenDickMesh.visible = false;
  plattformGruppe.add(brettObenMesh, brettSeitenMesh, brettKantenMesh, brettGrenzenMesh, brettGrenzenDickMesh);
  scene.add(plattformGruppe);
  // v5.16: Heller Rand um eroberte Gebiete (wird beim Besitzerwechsel neu gebaut).
  const erobertMaterial = new THREE.MeshBasicMaterial({color: EROBERT_RAND_FARBE, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, depthWrite: false});
  plattformMaterialien.push(erobertMaterial);
  let erobertGrenzen = new THREE.BufferGeometry();
  const erobertGrenzenMesh = new THREE.Mesh(erobertGrenzen, erobertMaterial);
  erobertGrenzenMesh.name = 'erobertRaender';
  erobertGrenzenMesh.renderOrder = 4;
  erobertGrenzenMesh.visible = false;
  erobertGrenzenMesh.userData.keinSchatten = true;
  plattformGruppe.add(erobertGrenzenMesh);
  // v9.0: Grüner Rand um verbündete Länder – so ist ein Bündnis auf der Karte sofort sichtbar.
  const verbuendetMaterial = new THREE.MeshBasicMaterial({color: VERBUENDET_RAND_FARBE, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, depthWrite: false});
  plattformMaterialien.push(verbuendetMaterial);
  let verbuendetGrenzen = new THREE.BufferGeometry();
  const verbuendetGrenzenMesh = new THREE.Mesh(verbuendetGrenzen, verbuendetMaterial);
  verbuendetGrenzenMesh.name = 'verbuendetRaender';
  verbuendetGrenzenMesh.renderOrder = 5;
  verbuendetGrenzenMesh.visible = false;
  verbuendetGrenzenMesh.userData.keinSchatten = true;
  plattformGruppe.add(verbuendetGrenzenMesh);
  // v7.5: Helle, gestrichelte Trennlinie zwischen gleichfarbigen Nachbarn.
  const gleichfarbenMaterial = new THREE.MeshBasicMaterial({color: EROBERT_RAND_FARBE, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false, side: THREE.DoubleSide});
  plattformMaterialien.push(gleichfarbenMaterial);
  let gleichfarbenGrenzen = new THREE.BufferGeometry();
  const gleichfarbenGrenzenMesh = new THREE.Mesh(gleichfarbenGrenzen, gleichfarbenMaterial);
  gleichfarbenGrenzenMesh.name = 'gleichfarbenGrenzen';
  gleichfarbenGrenzenMesh.renderOrder = 5;
  gleichfarbenGrenzenMesh.visible = false;
  gleichfarbenGrenzenMesh.userData.keinSchatten = true;
  plattformGruppe.add(gleichfarbenGrenzenMesh);

  // v5.0/v5.2: Große, gebogene Ländernamen als eigene scharfe Ebene über dem Boden,
  // in Karte und Laufansicht sichtbar (nur wenige Dreiecke, ein Zeichenaufruf).
  const landnamenPlaetzeListe = landnamenPlaetze(brettFlaechen);
  // v5.9: "DEUTSCHLAND" flach, groß, gerade (ohne Bogen) und frei vor der Figur im Blickfeld.
  const deName = landnamenPlaetzeListe.find((p) => p.id === 'DE');
  if (deName) {
    // v5.10: "DEUTSCHLAND" flach, gerade von links nach rechts, komplett auf deutschem Land,
    // nicht über Städten und nicht im Wasser. Passt es nicht, wird die Schrift kleiner.
    const deRinge = brettFlaechen.find((f) => f.id === 'DE')?.ringe ?? [];
    let ring: {x: number; z: number}[] = [];
    let groessteFlaeche = 0;
    for (const r of deRinge) {
      let flaeche = 0;
      for (let i = 0; i < r.length; i++) {
        const a = r[i];
        const b = r[(i + 1) % r.length];
        flaeche += a.x * b.z - b.x * a.z;
      }
      if (Math.abs(flaeche) > groessteFlaeche) {
        groessteFlaeche = Math.abs(flaeche);
        ring = r;
      }
    }
    const imDeLand = (x: number, z: number): boolean => {
      let drin = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i];
        const b = ring[j];
        if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) drin = !drin;
      }
      return drin;
    };
    const alleStaedte = EUROPA_MAP.cities.map((c) => lonLatZuWelt(c.lon, c.lat));
    const startRef = lonLatZuWelt(13.4, 52.52);
    const fw = {x: -Math.sin(KAMERA_START_YAW), z: -Math.cos(KAMERA_START_YAW)};
    const rt = {x: Math.cos(KAMERA_START_YAW), z: -Math.sin(KAMERA_START_YAW)};
    const orte: {f: number; r: number; s: number}[] = [];
    for (let f = 5; f <= 14; f += 0.5) {
      for (let r = -3; r <= 7; r += 0.5) orte.push({f, r, s: Math.abs(f - 8.5) + Math.abs(r - 3.2) * 1.3});
    }
    orte.sort((a, b) => a.s - b.s);
    let gesetzt = false;
    for (const h of [1.6, 1.4, 1.2, 1.0, 0.9]) {
      if (gesetzt) break;
      const halbW = (11 * 0.76 * h) / 2 + 0.35;
      const halbH = (h * 1.7) / 2 + 0.25;
      for (const o of orte) {
        const cx = startRef.x + fw.x * o.f + rt.x * o.r;
        const cz = startRef.z + fw.z * o.f + rt.z * o.r;
        let ok = true;
        for (let ix = -2; ix <= 2 && ok; ix++) {
          for (let iz = -1; iz <= 1 && ok; iz++) {
            if (!imDeLand(cx + (ix / 2) * halbW, cz + iz * halbH)) ok = false;
          }
        }
        if (ok) {
          for (const st of alleStaedte) {
            if (Math.abs(st.x - cx) < halbW + 2.0 && Math.abs(st.z - cz) < halbH + 2.0) {
              ok = false;
              break;
            }
          }
        }
        if (ok && Math.abs(startRef.x - cx) < halbW + 1.5 && Math.abs(startRef.z - cz) < halbH + 1.5) ok = false;
        if (!ok) continue;
        deName.cx = cx;
        deName.cz = cz;
        deName.richtung = {x: 1, z: 0};
        deName.oben = {x: 0, z: -1};
        deName.hoeheBuchstabe = h;
        deName.bogen = 0;
        deName.hoehe = h * 1.7;
        deName.breite = deName.hoehe * (LANDNAME_ATLAS.zelleBreite / LANDNAME_ATLAS.zelleHoehe);
        gesetzt = true;
        break;
      }
    }
  }
  // --- Landprüfer, Bäume, Berge/Hügel/Flüsse, Schiffe, Wolken ---------------
  const landPruefer = erstelleLandPruefer(1024);
  // v6.5: Landwege erst beim ersten Bedarf bauen (schneller Start der Laufwelt).
  let landwegNetz: LandwegNetz | null = null;

  // v5.14: Flüsse, Seen und Fjorde nutzen dasselbe prozedurale Wasser (ohne Schaumkante).
  // v9.0: ohne Flusslinien (sie sahen wie blaue Handelslinien aus); Seen und Fjorde bleiben.
  const gewaesser = baueGewaesserNetz(landPruefer, {ohneFluesse: true});
  const gewaesserMat = erstelleWasserMaterial({
    abstand: abstandsTextur,
    kuesteAktiv: false,
    halbBreite: masse.halbBreite,
    halbTiefe: masse.halbTiefe,
    maxMeter: abstandMax,
    binnen: true,
  });
  gewaesserMat.uniforms.uNebelNah.value = 30;
  gewaesserMat.uniforms.uNebelFern.value = 240;
  wasserMaterialien.push(gewaesserMat);
  const gewaesserMesh = new THREE.Mesh(gewaesser.geo, gewaesserMat);
  gewaesserMesh.name = 'binnenwasser';
  gewaesserMesh.position.y = GEWAESSER_Y;
  gewaesserMesh.renderOrder = 2;
  gewaesserMesh.userData.keinSchatten = true;
  scene.add(gewaesserMesh);

  const staedtePunkte = EUROPA_MAP.cities.map((c) => lonLatZuWelt(c.lon, c.lat));
  const relief = baueRelief(staedtePunkte, landPruefer, mobil ? 0.6 : 1);
  scene.add(relief.gruppe);
  const reliefHindernisse: KameraHindernis[] = relief.punkte.map((p) => ({
    x: p.x,
    z: p.z,
    r: p.radius * (p.art === 'berg' ? 0.78 : 0.62),
    h: p.hoehe,
  }));
  // v7.1: eine gemeinsame Höhenfunktion terrainY für alle Requisiten (Bäume, Namen, Städte, Figur).
  const bodenHoehe = (x: number, z: number): number => terrainY(x, z, relief.punkte);
  // v7.1: Ländernamen in Feldern aufs Gelände gelegt, ein gemeinsamer 2048er-Atlas, ein Aufruf.
  const landnamen = erstelleLandnamenEbene(landnamenPlaetzeListe, bodenHoehe);
  if (landnamen) {
    landnamen.mesh.visible = true;
    scene.add(landnamen.mesh);
  }

  // v6.6: alle Stufen teilen sich einen Baumvorrat (groesste Stufe); die sichtbare Zahl steuert die Grafikstufe.
  const maxGrafik = werteFuer('ultra', mobil);
  const baeume = baueBaeume(Math.max(maxGrafik.baeume, mobil ? BAEUME_MOBIL : BAEUME_PC), staedtePunkte, landPruefer, bodenHoehe);
  baeume.staemme.castShadow = grafik.schatten && grafik.baumSchatten;
  baeume.kronen.castShadow = grafik.schatten && grafik.baumSchatten;
  scene.add(baeume.staemme, baeume.kronen);

  // v5.10: keine Schiffe mehr im Wasser – die einfachen Klötze sahen aus wie dunkle Planken.
  const schiffe = baueSchiffe(
    EUROPA_MAP.cities.map((c) => ({...lonLatZuWelt(c.lon, c.lat), einwohner: c.pop})),
    landPruefer,
    0,
  );
  scene.add(schiffe.mesh);

  // v4.4/v6.6: flache Wolkenflaechen hoch ueber der Karte (ein InstancedMesh); sichtbare Zahl je Grafikstufe (0 bis 20).
  const wolken = baueWolken(Math.max(HIMMEL_WOLKEN_MAX, maxGrafik.wolken), masse.halbBreite, masse.halbTiefe);
  scene.add(wolken.mesh);
  wendeTagesLichtAn();

  // --- Figur ----------------------------------------------------------------
  const avatar = new Avatar(farbe);
  const start = optionen.startStadt
    ? {lat: optionen.startStadt.lat, lon: optionen.startStadt.lon}
    : startPunktFuerLand(landId);
  const startWelt = lonLatZuWelt(start.lon, start.lat);
  // Die Figur startet etwas südlich der Stadtmitte, damit sie nicht in den Häusern steht.
  const startFrei = findeStartAufLand(landPruefer, startWelt.x, startWelt.z + 1.6);
  scene.add(avatar.gruppe);

  // v5.7: Wasser ist begehbar und liegt fast auf Bodenhöhe. Auf dem Meer steht die Figur
  // knapp über der Wasserfläche, auf dem Land auf der Plattform (Y = 0).
  const WASSER_STAND_Y = WASSER_HOEHE + 0.06;
  // v5.8: begehbar über max(terrainY, 0) – auf dem Meer steht die Figur knapp über der Wasserfläche.
  const standHoeheFuer = (x: number, z: number): number => (landPruefer(x, z) ? Math.max(bodenHoehe(x, z), 0) : WASSER_STAND_Y);
  let standHoehe = standHoeheFuer(startFrei.x, startFrei.z);

  // --- Rapier-Charakter-Controller ------------------------------------------
  const physik = new CharakterPhysik({
    // v9.0: Berge und Hügel sind keine unsichtbaren Blocker mehr – die Figur läuft über die
    // Oberfläche (Höhe folgt terrainY), bleibt also an Hängen nicht mehr stecken. Häuser blocken weiter.
    hindernisse: [],
    // v8.0: Die Figur darf über Wasser laufen; nur der äußere Kartenrand blockt.
    istErlaubt: (x, z) => istAufKartenFlaeche(x, z, 1),
    start: {x: startFrei.x, y: 0, z: startFrei.z},
  });

  // Weicher Kontaktkreis unter den Füßen (dunkler Kern, weicher Rand) plus gerichteter Schatten.
  const kontaktTextur = erstelleKontaktTextur();
  const kontaktGeo = new THREE.CircleGeometry(0.85, 24);
  kontaktGeo.rotateX(-Math.PI / 2);
  const kontaktMat = new THREE.MeshBasicMaterial({map: kontaktTextur, transparent: true, depthWrite: false, opacity: 0.9});
  const kontaktKreis = new THREE.Mesh(kontaktGeo, kontaktMat);
  kontaktKreis.position.y = 0.02;
  kontaktKreis.renderOrder = 2;
  kontaktKreis.userData.keinSchatten = true;
  scene.add(kontaktKreis);

  // v5.14: Markierung der Fliese unter Maus/Finger beim Truppen-Schicken (eigen grün, Feind rot).
  const fliesenTextur = erstelleFliesenTextur();
  const fliesenGeo = new THREE.PlaneGeometry(3.6, 3.6);
  fliesenGeo.rotateX(-Math.PI / 2);
  const fliesenMat = new THREE.MeshBasicMaterial({
    map: fliesenTextur,
    color: '#58d17c',
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    side: THREE.DoubleSide,
  });
  const fliesenMarkierung = new THREE.Mesh(fliesenGeo, fliesenMat);
  fliesenMarkierung.name = 'fliesenMarkierung';
  fliesenMarkierung.visible = false;
  fliesenMarkierung.renderOrder = 6;
  fliesenMarkierung.userData.keinSchatten = true;
  scene.add(fliesenMarkierung);
  let markierungBis = 0;

  // --- Deko: v5.7 keine 3D-Häuser mehr (keine braunen Klötze), nur weiche Schattenkreise unter Bäumen ---
  const deko = baueDeko([], baeume.punkte, kontaktTextur);
  scene.add(deko.gruppe);

  // --- Echte 3D-Modelle (nur hoch/ultra, CC0, lokal unter public/models/europa/) ---
  const ladeAnzeige = document.createElement('div');
  ladeAnzeige.className = 'ekw-modell-laden';
  ladeAnzeige.textContent = 'Grafikmodelle werden geladen …';
  ladeAnzeige.hidden = true;
  container.appendChild(ladeAnzeige);

  let modellPaket: ModellPaket | null = null;
  let modellLaeuft = false;
  let modellFehler = false;
  let modellBeendet = false;
  let modellGruppe: THREE.Group | null = null;
  let modellBaeumeNachArt: THREE.InstancedMesh[][] = [];

  const entsorgeBaumMeshes = (): void => {
    for (const liste of modellBaeumeNachArt) {
      for (const mesh of liste) {
        mesh.geometry.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
        mesh.dispose();
      }
    }
    modellBaeumeNachArt = [];
    if (modellGruppe) {
      modellGruppe.removeFromParent();
      modellGruppe = null;
    }
  };

  const entsorgeFremdesPaket = (paket: ModellPaket): void => {
    for (const wurzel of [paket.figur, ...paket.baeume]) {
      wurzel.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      });
    }
  };

  const baueModellBaeume = (paket: ModellPaket): void => {
    const gruppe = new THREE.Group();
    gruppe.name = 'baumModelle';
    const arten = paket.baeume.length;
    const up = new THREE.Vector3(0, 1, 0);
    for (let art = 0; art < arten; art++) {
      const teile = baueBaumVorlage(paket.baeume[art]);
      const indizes: number[] = [];
      for (let i = 0; i < baeume.standorte.length; i++) if (baumArtFuer(i, arten) === art) indizes.push(i);
      const meshes: THREE.InstancedMesh[] = [];
      const matrix = new THREE.Matrix4();
      const quat = new THREE.Quaternion();
      for (const teil of teile) {
        const mesh = new THREE.InstancedMesh(teil.geometrie, teil.material, Math.max(1, indizes.length));
        mesh.name = `baumModell-${art}`;
        mesh.frustumCulled = false;
        indizes.forEach((idx, k) => {
          const b = baeume.standorte[idx];
          const hoehe = b.hoehe * BAUM_MODELL_HOEHE;
          quat.setFromAxisAngle(up, b.dreh);
          matrix.compose(new THREE.Vector3(b.x, 0, b.z), quat, new THREE.Vector3(hoehe, hoehe, hoehe));
          mesh.setMatrixAt(k, matrix);
        });
        mesh.count = indizes.length;
        mesh.instanceMatrix.needsUpdate = true;
        gruppe.add(mesh);
        meshes.push(mesh);
      }
      modellBaeumeNachArt.push(meshes);
    }
    modellGruppe = gruppe;
    gruppe.visible = false;
    scene.add(gruppe);
  };

  /** Zeigt je nach Stufe und Ladestand entweder echte Modelle oder die Klötzchen. */
  const setzeModellSichtbarkeit = (): void => {
    const an = modellPaket !== null && nutztModelle(grafik.stufe);
    const baumAnz = Math.max(0, Math.min(grafik.baeume, baeume.anzahl));
    if (an) {
      baeume.staemme.count = 0;
      baeume.kronen.count = 0;
      baeume.staemme.visible = false;
      baeume.kronen.visible = false;
      if (modellGruppe) modellGruppe.visible = true;
      const arten = modellBaeumeNachArt.length;
      for (let art = 0; art < arten; art++) {
        const liste = modellBaeumeNachArt[art];
        const anzahl = Math.min(liste[0]?.instanceMatrix.count ?? 0, anzahlFuerArt(baumAnz, art, arten));
        for (const mesh of liste) {
          mesh.count = anzahl;
          mesh.castShadow = grafik.schatten && grafik.baumSchatten;
        }
      }
      avatar.setzeMenschModellAktiv(true);
    } else {
      baeume.staemme.visible = true;
      baeume.kronen.visible = true;
      baeume.staemme.count = baumAnz;
      baeume.kronen.count = baumAnz;
      if (modellGruppe) modellGruppe.visible = false;
      avatar.setzeMenschModellAktiv(false);
    }
  };

  const ladeModelleJetzt = (): void => {
    if (modellLaeuft || modellPaket || modellFehler) return;
    modellLaeuft = true;
    ladeAnzeige.hidden = false;
    ladeModellPaket()
      .then((paket) => {
        modellLaeuft = false;
        if (modellBeendet) {
          entsorgeFremdesPaket(paket);
          return;
        }
        modellPaket = paket;
        ladeAnzeige.hidden = true;
        baueModellBaeume(paket);
        avatar.setzeMenschModell(paket.figur);
        setzeModellSichtbarkeit();
      })
      .catch(() => {
        // Fehler: Klötzchen bleiben stehen, die Ladeanzeige verschwindet.
        modellLaeuft = false;
        modellFehler = true;
        ladeAnzeige.hidden = true;
      });
  };

  // v6.6: Grafikstufe live anwenden (Schatten, Pixelverhaeltnis, Objekte, Nebel, Sicht, Wasser).
  const wendeGrafikAn = (stufe: GrafikStufe): void => {
    grafik = werteFuer(stufe, mobil);
    grafikStufe = grafik.stufe;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    renderer.setPixelRatio(Math.min(dpr, grafik.pixelRatio));
    renderer.setSize(w, h, false);
    sonne.castShadow = grafik.schatten;
    if (grafik.schattenKarte !== letzteSchattenKarte) {
      letzteSchattenKarte = Math.max(1024, grafik.schattenKarte);
      sonne.shadow.mapSize.set(letzteSchattenKarte, letzteSchattenKarte);
      if (sonne.shadow.map) {
        sonne.shadow.map.dispose();
        sonne.shadow.map = null;
      }
    }
    const baumAnz = Math.max(0, Math.min(grafik.baeume, baeume.anzahl));
    baeume.staemme.castShadow = grafik.schatten && grafik.baumSchatten;
    baeume.kronen.castShadow = grafik.schatten && grafik.baumSchatten;
    // Echte Modelle nur auf hoch/ultra; erstes Umschalten lädt sie nach (mit Ladeanzeige).
    setzeModellSichtbarkeit();
    if (nutztModelle(grafik.stufe) && !modellPaket && !modellLaeuft && !modellFehler) ladeModelleJetzt();
    ladeAnzeige.hidden = !(modellLaeuft && nutztModelle(grafik.stufe));
    if (deko.schattenMesh) {
      const anzahl = grafik.dekoSchatten ? Math.min(baumAnz, deko.schattenMesh.instanceMatrix.count) : 0;
      deko.schattenMesh.count = anzahl;
      deko.schattenMesh.visible = anzahl > 0;
      deko.schattenMesh.instanceMatrix.needsUpdate = true;
    }
    const wolkenAnz = Math.max(0, Math.min(grafik.wolken, wolken.daten.length));
    wolken.mesh.count = wolkenAnz;
    wolken.mesh.visible = !ansichtKarte && wolkenAnz > 0;
    if (himmelFog instanceof THREE.Fog) {
      himmelFog.near = grafik.nebelNah;
      himmelFog.far = grafik.nebelFern;
    }
    wasserMat.uniforms.uWellen.value = grafik.wasserWellen;
    wasserMat.uniforms.uSpiegel.value = grafik.wasserSpiegel;
    wasserMat.uniforms.uNebelNah.value = grafik.nebelNah;
    wasserMat.uniforms.uNebelFern.value = grafik.nebelFern;
    if (!ansichtKarte) {
      camera.far = grafik.sichtweite;
      camera.updateProjectionMatrix();
    }
  };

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
    yaw: KAMERA_START_YAW,
    neigung: standardNeigung(w, h, mobil),
    abstand: standardAbstand(w, h, mobil),
    schulter: false,
  };
  let nutzerZoom = false;
  let nutzerNeigung = false;
  // Kartenansicht "Karte" aktiv? (wird schon in setzeGroesse gebraucht)
  let ansichtKarte = false;
  // v6.6: Startwerte der Grafikstufe anwenden (alle Teile sind jetzt angelegt).
  wendeGrafikAn(grafikStufe);
  const zielFuerKamera = (): Vektor3 => {
    const p = physik.position();
    return kameraZiel({x: p.x, y: p.y + standHoehe, z: p.z}, kameraZustand);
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
  // v5.6: Figur 25 % nach links und 10 % nach unten rücken, damit die Bildmitte frei ist.
  // Das verschiebt nur das Bildfenster (setViewOffset), nicht Drehung oder Steuerung.
  const setzeBildVersatz = (): void => {
    if (ansichtKarte) {
      camera.clearViewOffset();
      return;
    }
    const versatz = bildVersatzPixel(w, h);
    camera.setViewOffset(w, h, versatz.x, versatz.y, w, h);
  };
  const setzeGroesse = (): void => {
    const neu = groesse();
    const fov = ansichtKarte ? KARTE_FOV : standardFov(neu.w, neu.h);
    if (neu.w === w && neu.h === h && Math.abs(camera.aspect - neu.w / neu.h) < 1e-6 && Math.abs(camera.fov - fov) < 1e-6) {
      // v5.7: Auch beim ersten Aufruf den Bildversatz (Figur links unten) setzen.
      setzeBildVersatz();
      return;
    }
    w = neu.w;
    h = neu.h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, grafik.pixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    setzeBildVersatz();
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
    avatar.gruppe.position.set(p.x, p.y + standHoehe, p.z);
    // Kontaktkreis bleibt auf dem Boden (Land oder Wasser) und wird beim Springen kleiner und blasser.
    const hoehe = Math.max(0, p.y);
    kontaktKreis.position.set(p.x, standHoehe + 0.025, p.z);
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

    // v5.14: Wellen und Glanz des prozeduralen Wassers über die Zeit bewegen.
    for (const m of wasserMaterialien) m.uniforms.uZeit.value = zeit;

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

    // Bewegung relativ zur Kamera über den Rapier-Charakter-Controller (v9.0: kein Springen mehr).
    const eingabeWert: EingabeVektor = eingabe.liesBewegung();
    const schritt = physik.schritt(eingabeWert, kameraZustand.yaw, dt, false);
    // v9.0: Höhe exakt auf die Oberfläche setzen (Land oder Wasser) – kein Nachziehen, kein Einsinken.
    standHoehe = standHoeheFuer(schritt.x, schritt.z);
    setzeFigurPosition();

    // Figur: Lauf-Animation und Blickrichtung folgen der tatsächlichen Bewegung.
    const laeuft = schritt.strecke > 0.0008;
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

    // v5.14: Fliesen-Markierung pulsiert leicht und verschwindet nach einer Bestätigung von selbst.
    if (fliesenMarkierung.visible) {
      if (markierungBis > 0 && zeit >= markierungBis) {
        fliesenMarkierung.visible = false;
        markierungBis = 0;
      } else {
        const puls = 1 + Math.sin(zeit * 4.2) * 0.055;
        fliesenMarkierung.scale.set(puls, 1, puls);
        fliesenMat.opacity = 0.86 + Math.sin(zeit * 4.2) * 0.1;
      }
    }

    renderer.render(scene, camera);
    if (!bereit) bereit = true;
  };
  bildId = requestAnimationFrame(neuesBild);

  // v5.16/v7.5: Landfarben nach Besitz (Erobererfarbe, Streifenmuster, heller Rand um eroberte Gebiete,
  // gestrichelte Trennlinie zwischen gleichfarbigen Nachbarn).
  let erobertSignatur = '';
  let gleichfarbenSignatur = '';
  let verbuendetSignatur = '';
  let verbuendetJetzt: string[] = [];
  const wendeVerbuendeteAn = (ids: readonly string[]): void => {
    const bekannt = new Set(EUROPA_MAP.countries.map((l) => l.id));
    const sauber: string[] = [];
    const menge = new Set<string>();
    for (const roh of ids) {
      const id = normalisiereLandId(roh);
      const treffer = bekannt.has(id) ? id : [...bekannt].find((k) => k.toLowerCase() === roh.toLowerCase());
      if (treffer && !menge.has(treffer)) {
        menge.add(treffer);
        sauber.push(treffer);
      }
    }
    sauber.sort();
    const sig = sauber.join(',');
    verbuendetJetzt = sauber;
    if (sig === verbuendetSignatur) return;
    verbuendetSignatur = sig;
    const alt = verbuendetGrenzen;
    verbuendetGrenzen = baueErobertRaender(brettFlaechen, menge, VERBUENDET_RAND_M, VERBUENDET_RAND_Y);
    verbuendetGrenzenMesh.geometry = verbuendetGrenzen;
    verbuendetGrenzenMesh.visible = menge.size > 0;
    alt.dispose();
  };
  let landFarbenJetzt: {id: string; farbe: string; erobert: boolean; besitzer: string | null}[] = [];
  const wendeLandFarbenAn = (besitz: Readonly<Record<string, {farbe: string; erobert?: boolean; besitzer?: string | null}>> | null): void => {
    const farben: Record<string, {farbe: string; erobert: boolean; besitzer?: string | null}> = {};
    const erobert = new Set<string>();
    for (const land of EUROPA_MAP.countries) {
      const id = normalisiereLandId(land.id);
      const e = besitz ? besitz[id] ?? besitz[land.id] ?? besitz[id.toLowerCase()] : undefined;
      if (e) {
        farben[land.id] = {farbe: e.farbe, erobert: Boolean(e.erobert), besitzer: e.besitzer ?? null};
        if (e.erobert) erobert.add(land.id);
      } else {
        farben[land.id] = {farbe: landPaletteFarbe(land.id), erobert: false, besitzer: null};
      }
    }
    setzeBrettFarben(brett, farben);
    landFarbenJetzt = EUROPA_MAP.countries.map((l) => ({
      id: l.id,
      farbe: farben[l.id]?.farbe ?? landPaletteFarbe(l.id),
      erobert: Boolean(farben[l.id]?.erobert),
      besitzer: farben[l.id]?.besitzer ?? null,
    }));
    const sig = [...erobert].sort().join(',');
    if (sig !== erobertSignatur) {
      erobertSignatur = sig;
      const alt = erobertGrenzen;
      erobertGrenzen = baueErobertRaender(brettFlaechen, erobert);
      erobertGrenzenMesh.geometry = erobertGrenzen;
      erobertGrenzenMesh.visible = erobert.size > 0;
      alt.dispose();
    }
    const gleichfarbenIds = new Set(gleichfarbigeNachbarn(farben));
    const gsig = [...gleichfarbenIds].sort().join(',');
    if (gsig !== gleichfarbenSignatur) {
      gleichfarbenSignatur = gsig;
      const alt = gleichfarbenGrenzen;
      gleichfarbenGrenzen = baueGleichfarbenGrenzen(brettFlaechen, gleichfarbenIds);
      gleichfarbenGrenzenMesh.geometry = gleichfarbenGrenzen;
      gleichfarbenGrenzenMesh.visible = gleichfarbenIds.size > 0;
      alt.dispose();
    }
  };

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
      erobertGrenzen.dispose();
      verbuendetGrenzen.dispose();
      gleichfarbenGrenzen.dispose();
      for (const m of plattformMaterialien) m.dispose();
      landnamen?.entsorgen();
      modellBeendet = true;
      ladeAnzeige.hidden = true;
      ladeAnzeige.remove();
      entsorgeBaumMeshes();
      modellPaket = null;
      gewaesser.geo.dispose();
      gewaesserMat.dispose();
      kuestenFeld?.textur.dispose();
      leerTextur.dispose();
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
      fliesenGeo.dispose();
      fliesenMat.dispose();
      fliesenTextur.dispose();
      wasserGeo.dispose();
      wasserMat.dispose();
      seebodenMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      container.style.touchAction = vorherTouchAction;
      container.style.overflow = vorherOverflow;
      container.style.position = vorherPosition;
    },

    setzeLandFarben(besitz: Readonly<Record<string, {farbe: string; erobert?: boolean; besitzer?: string | null}>> | null): void {
      wendeLandFarbenAn(besitz);
    },

    setzeVerbuendete(ids: readonly string[]): void {
      wendeVerbuendeteAn(ids);
    },

    verbuendete(): string[] {
      return [...verbuendetJetzt];
    },

    landFarben(): {id: string; farbe: string; erobert: boolean; besitzer?: string | null}[] {
      return landFarbenJetzt.map((e) => ({...e}));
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
      // v8.0: Auch aufs Wasser springen dürfen; nur auf Land wird ein freier Platz gesucht.
      const ziel = landPruefer(begrenzt.x, begrenzt.z) ? findeStartAufLand(landPruefer, begrenzt.x, begrenzt.z) : begrenzt;
      physik.springeZu(ziel.x, 0, ziel.z);
      standHoehe = standHoeheFuer(ziel.x, ziel.z);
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
      kameraZustand.yaw = KAMERA_START_YAW;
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
      const basisY = p.y + standHoehe;
      const unten = new THREE.Vector3(p.x, basisY, p.z).project(camera);
      const oben = new THREE.Vector3(p.x, basisY + FIGUR_SICHTBAR_HOEHE, p.z).project(camera);
      return Math.abs(oben.y - unten.y) / 2;
    },

    setzeHindernisse(hindernisse: readonly KameraHindernis[]): void {
      hausHindernisse = Array.isArray(hindernisse) ? hindernisse : [];
      physik.setzeHindernisse(hausHindernisse);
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
            standHoehe = standHoeheFuer(zielX, zielZ);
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

    zeigeFlieseMarkierung(x: number, z: number, art: 'eigen' | 'feind' | 'neutral', dauerS = 0): void {
      if (ansichtKarte) {
        fliesenMarkierung.visible = false;
        return;
      }
      const y = (landPruefer(x, z) ? Math.max(bodenHoehe(x, z), 0) : WASSER_STAND_Y) + 0.07;
      fliesenMarkierung.position.set(x, y, z);
      fliesenMat.color.set(art === 'eigen' ? '#58d17c' : art === 'feind' ? '#e25757' : '#f0c36a');
      fliesenMarkierung.visible = true;
      markierungBis = dauerS > 0 ? zeit + dauerS : 0;
    },

    versteckeFlieseMarkierung(): void {
      fliesenMarkierung.visible = false;
      markierungBis = 0;
    },

    figurLage(): {x: number; y: number; z: number; standHoehe: number; aufLand: boolean; wasserY: number} {
      const p = physik.position();
      return {x: p.x, y: p.y, z: p.z, standHoehe, aufLand: landPruefer(p.x, p.z), wasserY: WASSER_HOEHE - 0.08};
    },

    landweg(von: {lat: number; lon: number}, nach: {lat: number; lon: number}): {lon: number; lat: number}[] | null {
      if (!landwegNetz) landwegNetz = erstelleKartenLandweg(landPruefer);
      const a = lonLatZuWelt(von.lon, von.lat);
      const b = lonLatZuWelt(nach.lon, nach.lat);
      const weg = landwegNetz.weg(a, b);
      return weg ? weg.map((p) => weltZuLonLat(p.x, p.z)) : null;
    },

    meerImBlick(): number {
      if (ansichtKarte) return 0;
      camera.updateMatrixWorld();
      let wasser = 0;
      let gesamt = 0;
      for (const fy of [0.42, 0.58, 0.74, 0.9]) {
        for (const fx of [0.1, 0.35, 0.6, 0.85]) {
          const p = bodenPunktAusBildschirm(fx * w, fy * h, w, h, camera);
          gesamt += 1;
          if (!p || !landPruefer(p.x, p.z)) wasser += 1;
        }
      }
      return gesamt > 0 ? wasser / gesamt : 0;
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
      // v7.2: Grenzlinien in der Karte dick und schwarz, beim Laufen schlanker.
      brettGrenzenMesh.visible = !an;
      brettGrenzenDickMesh.visible = an;
      // Figur, Kontaktkreis und Wolken stören die Draufsicht; die Eingabe ist gesperrt.
      avatar.gruppe.visible = !an;
      kontaktKreis.visible = !an;
      wolken.mesh.visible = !an && wolken.mesh.count > 0;
      himmelkuppel.mesh.visible = !an;
      eingabe.sperre(an);
      scene.fog = an ? null : himmelFog;
      if (an) {
        // v4.4: Kartenansicht (ganz raus) – ruhiges, neutrales Licht, keine Wolken ueber der Karte.
        wendeStimmungAn(KARTEN_LICHT);
        (scene.background as THREE.Color).set(KARTEN_LICHT.horizontFarbe);
        // v5.0: warme Sonne und weiche Schatten über ganz Europa.
        setzeSchattenFuerKarte(true);
        setzeKartenMitteBegrenzt(kartenMitteWert.x, kartenMitteWert.z);
        // v5.6: Kartenansicht mittig, ohne Bildversatz für die Figur.
        camera.clearViewOffset();
      } else {
        // Zurueck zum Laufen: naechstes Bild setzt wieder das Tageslicht.
        letzterAnteil = -1;
        setzeSchattenFuerKarte(false);
        // Zurück zum Laufen: Kamera wieder hinter die Figur.
        camera.up.set(0, 1, 0);
        camera.near = 0.08;
        camera.far = grafik.sichtweite;
        camera.fov = standardFov(w, h);
        setzeBildVersatz();
        camera.updateProjectionMatrix();
        zielGeglaettet = zielFuerKamera();
        kameraSicher = null;
      }
    },

    ansichtAktiv(): boolean {
      return ansichtKarte;
    },

    bodenHoehe(x: number, z: number): number {
      return bodenHoehe(x, z);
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

    setzeGrafik(stufe: GrafikStufe): void {
      if (!istGrafikStufe(stufe)) return;
      wendeGrafikAn(stufe);
    },

    grafikLage(): GrafikLage {
      return {
        ...grafik,
        schatten: sonne.castShadow,
        schattenKarte: sonne.castShadow ? sonne.shadow.mapSize.x : 0,
        pixelRatio: renderer.getPixelRatio(),
        kantenGlaettung: Boolean(renderer.getContext().getContextAttributes()?.antialias),
        baeume: baeume.staemme.count,
        wolken: wolken.mesh.count,
        wolkenSichtbar: wolken.mesh.visible,
        nebelNah: himmelFog instanceof THREE.Fog ? himmelFog.near : 0,
        nebelFern: himmelFog instanceof THREE.Fog ? himmelFog.far : 0,
        sichtweite: ansichtKarte ? grafik.sichtweite : camera.far,
        wasserWellen: wasserMat.uniforms.uWellen.value,
        wasserSpiegel: wasserMat.uniforms.uSpiegel.value,
        dekoSchatten: (deko.schattenMesh?.count ?? 0) > 0,
        dekoSchattenAnzahl: deko.schattenMesh?.count ?? 0,
        kartenModus: ansichtKarte,
        modelle: modellFehler
          ? 'fehler'
          : modellPaket
            ? nutztModelle(grafik.stufe)
              ? 'an'
              : 'aus'
            : modellLaeuft
              ? 'laedt'
              : 'aus',
        baumModelle:
          modellPaket && nutztModelle(grafik.stufe)
            ? modellBaeumeNachArt.reduce((summe, liste) => summe + (liste[0]?.count ?? 0), 0)
            : 0,
        figurModell: avatar.nutztModell(),
      };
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
