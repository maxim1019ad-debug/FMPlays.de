// Städte in der 3D-Laufwelt von "Europa-Krone" (v5.5): kleine weiße Stadt-Punkte mit dunklem
// Rand (Hauptstädte mit Goldring) und schlichtem dunklem Namensschild, kleine Häuser je
// Stadtstufe (LOD: weit weg ausgeblendet), Figuren-Paare für die Truppen und Baustellen-
// Gerüste mit Restzeit-Schild. Keine Türme, Masten oder Fahnen mehr. Alle Stadtschilder
// liegen in EINEM Bildspeicher und werden als EIN Flächennetz gezeichnet (kein HTML; in der
// Karte mit Truppenzahl in Klammern).
import * as THREE from 'three';
import {EUROPA_MAP} from '../lib/mapData';
import {LOD_NAH_M, lonLatZuWelt, punktAufBildschirm, scheibchenDurchmesser, staedteAnkerHoehe, staedteTreffer, type SchildFlaeche, type StadtAnzeige} from './staedteMathe';
import {erstelleEinheitGeometrie, erstelleGeruestGeometrie} from './figuren';
import type {UnitType} from '../core/types';
import {
  EINHEIT_ARTEN,
  FIGUR_BAND_BREITE,
  FIGUR_BAND_TIEFE,
  FIGUR_BAND_Z_M,
  FIGUR_BODEN_Y,
  FIGUR_HOEHE_M,
  FIGUR_LOD_NAH_M,
  FIGUR_RAND_BREITE,
  FIGUR_RAND_HOEHE,
  figurHoeheUeberBoden,
  figurSkalierung,
  figurenFarbe,
  figurenPaare,
  stadtFigurenVersatz,
  truppenKlammer,
  verteileFiguren,
} from './staedteTruppen';
import {
  LABEL_FUSS_ABSTAND,
  LABEL_KARTE_MAX,
  LABEL_MAX,
  LABEL_TREFFER_PX,
  erstelleLabelAtlas,
  erstelleLabelNetz,
  erstelleTextAtlas,
  labelWichtigkeit,
  nurHauptstaedte,
  waehleSichtbareLabels,
  type LabelAtlas,
  type LabelFlaeche,
  type LabelKandidat,
  type LabelNetz,
} from './staedteLabels';

export type {StadtAnzeige} from './staedteMathe';

export interface Staedte3d {
  aktualisiere(daten: StadtAnzeige[]): void;
  treffer(x: number, y: number, breite: number, hoehe: number, kamera: THREE.Camera): string | null;
  /** Bildschirmposition des weißen Punktes einer Stadt (für das kleine Stadtpanel) oder null. */
  bildschirmPunkt(id: string, breite: number, hoehe: number): {x: number; y: number} | null;
  /** Wie viele Schilder gerade sichtbar sind (für Test und Doku). */
  sichtbareSchilder(): number;
  /** v4.3: laesst das Schild einer Stadt fuer dauerMs blinken (waehrend des Gefechts). */
  blinkeStadt(id: string, dauerMs: number): void;
  entfernen(): void;
}

const FARBE_STADT = 0xf5f7fa;
const FARBE_RAND = 0x14181f;
const FARBE_GOLD = 0xf2c94c;
const FARBE_GLOW = 0xffd700;
const FARBE_GERUEST = 0xb0834c;
/** Höchstens so viele Tage zeigt das Baustellen-Schild als Text. */
const BAU_TAGE_MAX = 12;
const BAU_TEXTE: string[] = Array.from({length: BAU_TAGE_MAX}, (_, i) => (i === 0 ? 'noch 1 Tag' : `noch ${i + 1} Tage`));

interface BauteilInstanz {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  farbe: string;
}

interface AnkerEintrag {
  id: string;
  x: number;
  y: number;
  z: number;
  capital: boolean;
  wichtigkeit: number;
}

interface FigurInstanz {
  x: number;
  z: number;
  farbe: string;
  /** v5.16: Truppenart (eigene Klotz-Geometrie) und Hoehe (Flugzeuge fliegen oben). */
  art: UnitType;
  y: number;
  skala: number;
}

interface GeruestInstanz {
  x: number;
  z: number;
  h: number;
}

interface SchildInstanz {
  x: number;
  y: number;
  z: number;
  tage: number;
}

/** v5.0: Weiße Truppenplatte unter den Figuren einer Stadt. */
interface PlattenInstanz {
  x: number;
  z: number;
  w: number;
  d: number;
}

interface Layout {
  discMatrizen: THREE.Matrix4[];
  ringMatrizen: THREE.Matrix4[];
  goldMatrizen: THREE.Matrix4[];
  /** Häuser: nur aus der Nähe (LOD), je Stadt gruppiert. */
  hausJeStadt: {k: BauteilInstanz[]; d: BauteilInstanz[]}[];
  hausAnzahlK: number;
  hausAnzahlD: number;
  figuren: FigurInstanz[];
  /** Je Stadt: Bereich in `figuren` und Index des Farbklecks-Bands (-1 = keine Truppen). */
  figurStaedte: {start: number; anzahl: number; band: number}[];
  /** Ein Farbklecks-Band je Stadt mit Truppen (weit weg statt Figuren, v4.2). */
  figurenBand: FigurInstanz[];
  gerueste: GeruestInstanz[];
  schilder: SchildInstanz[];
  /** v5.0: weiße Truppenplatten. */
  platten: PlattenInstanz[];
  staedte: StadtAnzeige[];
  anker: AnkerEintrag[];
}

const kartenStadtIndex = new Map(EUROPA_MAP.cities.map((c) => [c.id, c]));

/** Signatur aller sichtbaren Stadtmerkmale; aendert sie sich, wird die 3D-Anzeige neu gebaut. */
function stadtSignatur(daten: readonly StadtAnzeige[]): string {
  return daten
    .map((s) => `${s.id}|${s.name}|${s.farbe ?? ''}|${s.capital ? 1 : 0}|${s.stufe ?? ''}|${s.truppen ?? ''}|${s.maenner ?? ''}|${s.baustelle ?? ''}|${s.einwohner}|${s.einheiten ? EINHEIT_ARTEN.map((a) => s.einheiten?.[a] ?? 0).join('.') : ''}`)
    .join(',');
}

/** v5.16: Mesh-Name der Figuren einer Truppenart (Infanterie behaelt den alten Namen). */
export function figurenMeshName(art: UnitType): string {
  return art === 'infantry' ? 'truppenFiguren' : `truppenFiguren-${art}`;
}

/**
 * Quader 1 x 1 x 1 um den Ursprung, wahlweise mit Deckel und/oder Boden.
 * Seitenwaende in Gegenrichtung des Uhrzeigers von außen, feste Normalen (8 oder 10 Dreiecke).
 */
export function quaderFlaeche(deckel: boolean, boden: boolean): THREE.BufferGeometry {
  const p: number[] = [];
  const n: number[] = [];
  const h = 0.5;
  const flaeche = (a: number[], b: number[], c: number[], d: number[], nx: number, ny: number, nz: number): void => {
    p.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) n.push(nx, ny, nz);
  };
  flaeche([h, -h, h], [h, -h, -h], [h, h, -h], [h, h, h], 1, 0, 0);
  flaeche([-h, -h, -h], [-h, -h, h], [-h, h, h], [-h, h, -h], -1, 0, 0);
  flaeche([-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h], 0, 0, 1);
  flaeche([h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h], 0, 0, -1);
  if (deckel) flaeche([-h, h, h], [h, h, h], [h, h, -h], [-h, h, -h], 0, 1, 0);
  if (boden) flaeche([-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h], 0, -1, 0);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  return geo;
}

function matrixSetzen(m: THREE.Matrix4, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Matrix4 {
  m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
  return m;
}

function erstelleLayout(daten: StadtAnzeige[]): Layout {
  const discMatrizen: THREE.Matrix4[] = [];
  const ringMatrizen: THREE.Matrix4[] = [];
  const goldMatrizen: THREE.Matrix4[] = [];
  const hausJeStadt: {k: BauteilInstanz[]; d: BauteilInstanz[]}[] = [];
  const figuren: FigurInstanz[] = [];
  const figurStaedte: {start: number; anzahl: number; band: number}[] = [];
  const figurenBand: FigurInstanz[] = [];
  const gerueste: GeruestInstanz[] = [];
  const schilder: SchildInstanz[] = [];
  const platten: PlattenInstanz[] = [];
  const anker: AnkerEintrag[] = [];
  let hausAnzahlK = 0;
  let hausAnzahlD = 0;

  for (const stadt of daten) {
    const pos = lonLatZuWelt(stadt.lon, stadt.lat);
    const kartenStadt = kartenStadtIndex.get(stadt.id);
    // Aktuelle Hauptstadt des Besitzers (im Spiel) bzw. Karten-Hauptstadt (freie Karte).
    const capital = stadt.capital ?? kartenStadt?.capital ?? false;
    // v5.7: Nur eine weiße, flache Platte (leicht oval, 1,2 bis 1,8 m breit) mit dünnem dunklem Rand.
    // Keine Häuser, Säulen, Kugeln oder Gerüste an den Städten mehr.
    const breite = scheibchenDurchmesser(stadt.einwohner);
    const rx = breite / 2;
    const rz = rx * 0.78;
    discMatrizen.push(matrixSetzen(new THREE.Matrix4(), pos.x, 0.03, pos.z, rx, 1, rz));
    ringMatrizen.push(matrixSetzen(new THREE.Matrix4(), pos.x, 0.058, pos.z, rx * 1.09, 1, rz * 1.09));
    const haeuser: {k: BauteilInstanz[]; d: BauteilInstanz[]} = {k: [], d: []};
    hausJeStadt.push(haeuser);

    // Figuren-Paare der Truppen: je 100 Mann ein Paar, hoechstens 6 Paare je Stadt.
    // Weit weg (ab 40 m) und in der Karte stehen dafuer nur ein billiges Farbklecks-Band.
    // v5.16: Die Plaetze werden auf die vorhandenen Truppenarten verteilt (eigene Geometrie je Art).
    const paare = figurenPaare(stadt.maenner ?? 0);
    const figurStart = figuren.length;
    const versatzListe = stadtFigurenVersatz(paare);
    const artenListe = verteileFiguren(stadt.einheiten, versatzListe.length);
    for (let i = 0; i < versatzListe.length; i++) {
      const v = versatzListe[i];
      const art: UnitType = artenListe[i] ?? 'infantry';
      figuren.push({
        x: pos.x + v.dx,
        z: pos.z + v.dz,
        farbe: figurenFarbe(stadt.farbe),
        art,
        y: FIGUR_BODEN_Y + figurHoeheUeberBoden(art),
        skala: figurSkalierung(art),
      });
    }
    let bandIndex = -1;
    if (paare > 0) {
      figurenBand.push({x: pos.x, z: pos.z + FIGUR_BAND_Z_M, farbe: figurenFarbe(stadt.farbe), art: 'infantry', y: FIGUR_BODEN_Y, skala: FIGUR_HOEHE_M});
      bandIndex = figurenBand.length - 1;
    }
    figurStaedte.push({start: figurStart, anzahl: figuren.length - figurStart, band: bandIndex});

    // v5.0: Einheiten stehen auf einer weißen Platte (mit Truppenzahl im Stadtschild).
    if (paare > 0) {
      const reihen = Math.floor((paare - 1) / 3); // 1 Reihe bis 3 Paare, 2 Reihen bis 6 Paare
      platten.push({x: pos.x, z: pos.z + 0.62 + reihen * 0.17, w: 1.5, d: 1.08 + reihen * 0.34});
    }

    // v5.7: kein Baustellen-Gerüst mehr an Städten.

    // v5.7: drei leichte Schildhöhen, damit dicht beieinanderliegende Städte (Kiel/Lübeck) lesbar bleiben.
    const stufe = [...stadt.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 3;
    anker.push({
      id: stadt.id,
      x: pos.x,
      y: staedteAnkerHoehe(stadt) + stufe * 0.3,
      z: pos.z,
      capital,
      wichtigkeit: labelWichtigkeit(capital, stadt.einwohner),
    });
  }

  return {
    discMatrizen,
    ringMatrizen,
    goldMatrizen,
    hausJeStadt,
    hausAnzahlK,
    hausAnzahlD,
    figuren,
    figurStaedte,
    figurenBand,
    gerueste,
    schilder,
    platten,
    staedte: daten,
    anker,
  };
}

/**
 * Erstellt Stadt-Punkte, Gebäude (mit LOD), Figuren, Gerüste, Platten und die Schilder-Netze.
 * Die 3D-Gruppe wird an `ziele[0]` gehängt (falls vorhanden).
 */
export function erstelleStaedte3d(daten: {
  staedte: StadtAnzeige[];
  kamera: THREE.Camera;
  ziele: THREE.Object3D[];
  container?: HTMLElement;
  avatarPosition?: () => {x: number; z: number} | null;
  /** Läuft gerade die Kartenansicht (ganze Karte von oben)? */
  kartenAktiv?: () => boolean;
  /** Zoom der Kartenansicht (1 = ganz raus). */
  kartenZoom?: () => number;
  /** Größe des Containers in CSS-Pixeln (für die Schilder). */
  groesse?: () => {w: number; h: number};
  /** v5.11: Liegt ein Punkt auf Land? Truppenplatten im Wasser werden weggelassen. */
  istLand?: (x: number, z: number) => boolean;
  /** v6.6: Grafikstufe – Abstand in Metern fuer Haeuser (Standard LOD_NAH_M = 70). */
  hausLod?: () => number;
  /** v6.6: Grafikstufe – Abstand in Metern fuer Stadtschilder im Laufmodus (Standard 30). */
  labelAbstand?: () => number;
  /** v6.6: Grafikstufe – Hoechstzahl der Stadtschilder im Laufmodus / in der Karte. */
  maxLabelsLauf?: () => number;
  maxLabelsKarte?: () => number;
  /** v6.6: Grafikstufe – Abstand in Metern fuer Truppen-Figuren statt Farbklecks. */
  figurNahM?: () => number;
}): Staedte3d {
  const gruppe = new THREE.Group();
  gruppe.name = 'staedte3d';
  const ziel = daten.ziele.length > 0 ? daten.ziele[0] : null;
  ziel?.add(gruppe);
  const container = daten.container ?? document.body;

  // Materialien und Grundgeometrien einmal anlegen.
  const discGeo = new THREE.CylinderGeometry(1, 1, 0.05, 16);
  const discMat = new THREE.MeshLambertMaterial({color: FARBE_STADT});
  const ringGeo = new THREE.RingGeometry(0.82, 1, 16);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({color: FARBE_RAND, side: THREE.DoubleSide});
  const goldMat = new THREE.MeshBasicMaterial({color: FARBE_GOLD, side: THREE.DoubleSide});
  // Körper ohne Boden, Dächer ohne Boden (spart je Instanz 2 bis 4 Dreiecke; die Flächen
  // liegen auf dem Boden oder auf dem Körper und sind nie zu sehen).
  const bodyGeo = quaderFlaeche(false, false);
  const roofGeo = quaderFlaeche(true, false);
  const bodyMat = new THREE.MeshLambertMaterial({color: 0xffffff});
  const roofMat = new THREE.MeshLambertMaterial({color: 0xffffff});
  const glowGeo = new THREE.RingGeometry(1, 1.12, 32);
  glowGeo.rotateX(-Math.PI / 2);
  const glowMat = new THREE.MeshBasicMaterial({color: FARBE_GLOW, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false});
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.visible = false;
  glow.renderOrder = 2;
  gruppe.add(glow);

  // v4.1/v5.16: Figuren (je Truppenart ein eigenes InstancedMesh) und Gerueste.
  const figurGeos = new Map<UnitType, THREE.BufferGeometry>();
  for (const art of EINHEIT_ARTEN) figurGeos.set(art, erstelleEinheitGeometrie(art));
  const figurMat = new THREE.MeshLambertMaterial({color: 0xffffff});
  // v4.2: heller Rand um jede Figur (Inverted Hull: gleiche Geometrie, weiss, Rueckseiten) und
  // das flache Farbklecks-Band fuer die Ferne (ab 40 m).
  const figurRandMat = new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.BackSide});
  const bandGeo = new THREE.PlaneGeometry(1, 1);
  bandGeo.rotateX(-Math.PI / 2);
  const geruestGeo = erstelleGeruestGeometrie();
  const geruestMat = new THREE.MeshLambertMaterial({color: FARBE_GERUEST});
  const bauAtlas: LabelAtlas | null = erstelleTextAtlas(BAU_TEXTE, 22);
  // v5.0: weiße Truppenplatten.
  const platteGeo = new THREE.BoxGeometry(1, 1, 1);
  platteGeo.translate(0, 0.5, 0);
  const platteMat = new THREE.MeshLambertMaterial({color: 0xfcfbf6});
  const plattenRandMat = new THREE.MeshLambertMaterial({color: 0xc4ccd6});

  let layout: Layout | null = null;
  let signatur = '';
  let aktiv = true;
  let labelBild = 0;
  let labelAtlas: LabelAtlas | null = null;
  let labelNetz: LabelNetz | null = null;
  let schildNetz: LabelNetz | null = null;
  let labelLayer = new THREE.Group();
  labelLayer.name = 'stadtschilder';
  gruppe.add(labelLayer);
  let hausKoerperMesh: THREE.InstancedMesh | null = null;
  let hausDaecherMesh: THREE.InstancedMesh | null = null;
  let figurMeshes = new Map<UnitType, {mesh: THREE.InstancedMesh; rand: THREE.InstancedMesh}>();
  let figurenBandMesh: THREE.InstancedMesh | null = null;
  let figurenAnzahl = 0;
  /** Je Stadt: Figuren nah genug (unter 40 m, Laufmodus)? */
  let figurNahJetzt: boolean[] = [];
  let figurNahAnzahl = 0;
  let geruestMesh: THREE.InstancedMesh | null = null;
  let geruestAnzahl = 0;
  let lodNah: boolean[] = [];
  let sichtJetzt = new Uint8Array(0);
  let sichtbarAnzahl = 0;
  /** v6.9: Bildschirm-Rechtecke der gerade sichtbaren Stadtschilder (für die Trefferprüfung). */
  let schildFlaechenJetzt: SchildFlaeche[] = [];
  // v4.3: Schild der Stadt im Gefecht (blinkt bis blinkBis).
  let blinkStadtId: string | null = null;
  let blinkBis = 0;
  const farbeTemp = new THREE.Color();
  const matrix = new THREE.Matrix4();

  function bauteileEntfernen(): void {
    for (const kind of [...gruppe.children]) {
      if (kind === glow || kind === labelLayer) continue;
      gruppe.remove(kind);
      const inst = kind as THREE.InstancedMesh;
      if (inst.isInstancedMesh) inst.dispose();
      else if ((kind as THREE.Mesh).isMesh) (kind as THREE.Mesh).geometry.dispose();
    }
    labelLayer.removeFromParent();
    labelLayer = new THREE.Group();
    labelLayer.name = 'stadtschilder';
    gruppe.add(labelLayer);
    labelAtlas?.entfernen();
    labelNetz?.entfernen();
    schildNetz?.entfernen();
    labelAtlas = null;
    labelNetz = null;
    schildNetz = null;
    // v5.12: nach einem Neuaufbau startet das neue Schildernetz ohne Versatz; die alten Werte
    // zurücksetzen, damit verschobene Schilder (z. B. Lübeck über Kiel) wieder gesetzt werden.
    versatzJetzt.fill(0);
    versatzGeaendert = false;
    hausKoerperMesh = null;
    hausDaecherMesh = null;
    figurMeshes = new Map();
    figurenBandMesh = null;
    figurenAnzahl = 0;
    figurNahJetzt = [];
    figurNahAnzahl = 0;
    geruestMesh = null;
    geruestAnzahl = 0;
    lodNah = [];
    sichtJetzt = new Uint8Array(0);
    sichtbarAnzahl = 0;
    schildFlaechenJetzt = [];
    layout = null;
    signatur = '';
  }

  function instanzMesh(teile: BauteilInstanz[], mat: THREE.Material, mitFarbe: boolean, renderOrder?: number, geo: THREE.BufferGeometry = bodyGeo): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, teile.length));
    mesh.frustumCulled = false;
    mesh.count = teile.length;
    if (renderOrder !== undefined) mesh.renderOrder = renderOrder;
    for (let i = 0; i < teile.length; i++) {
      const t = teile[i];
      matrixSetzen(matrix, t.x, t.y, t.z, t.w, t.h, t.d);
      mesh.setMatrixAt(i, matrix);
      if (mitFarbe) mesh.setColorAt(i, farbeTemp.set(t.farbe));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  /** LOD (v4.1): Häuser nur im Laufmodus und nur für Städte im Umkreis LOD_NAH_M. */
  function lodAktualisieren(karteAktiv: boolean): void {
    if (!layout || !hausKoerperMesh || !hausDaecherMesh) return;
    const kamera = daten.kamera.position;
    const nah: boolean[] = [];
    let geaendert = false;
    const hausAbstand = daten.hausLod?.() ?? LOD_NAH_M;
    for (let i = 0; i < layout.anker.length; i++) {
      const a = layout.anker[i];
      const abstand = Math.hypot(a.x - kamera.x, a.z - kamera.z);
      const mit = !karteAktiv && Number.isFinite(abstand) && abstand <= hausAbstand;
      nah.push(mit);
      if (mit !== lodNah[i]) geaendert = true;
    }
    if (!geaendert) return;
    lodNah = nah;
    let ik = 0;
    let id = 0;
    for (let i = 0; i < layout.hausJeStadt.length; i++) {
      if (!nah[i]) continue;
      const stadtTeile = layout.hausJeStadt[i];
      for (const t of stadtTeile.k) {
        matrixSetzen(matrix, t.x, t.y, t.z, t.w, t.h, t.d);
        hausKoerperMesh.setMatrixAt(ik, matrix);
        hausKoerperMesh.setColorAt(ik, farbeTemp.set(t.farbe));
        ik += 1;
      }
      for (const t of stadtTeile.d) {
        matrixSetzen(matrix, t.x, t.y, t.z, t.w, t.h, t.d);
        hausDaecherMesh.setMatrixAt(id, matrix);
        hausDaecherMesh.setColorAt(id, farbeTemp.set(t.farbe));
        id += 1;
      }
    }
    hausKoerperMesh.count = ik;
    hausDaecherMesh.count = id;
    hausKoerperMesh.instanceMatrix.needsUpdate = true;
    hausDaecherMesh.instanceMatrix.needsUpdate = true;
    if (hausKoerperMesh.instanceColor) hausKoerperMesh.instanceColor.needsUpdate = true;
    if (hausDaecherMesh.instanceColor) hausDaecherMesh.instanceColor.needsUpdate = true;
  }

  function aufbauen(neueDaten: StadtAnzeige[]): void {
    bauteileEntfernen();
    layout = erstelleLayout(neueDaten);
    const ortsLayout = layout;

    // Weiße Stadt-Punkte (flache Zylinder) in Besitzerfarbe.
    const discs = new THREE.InstancedMesh(discGeo, discMat, Math.max(1, ortsLayout.discMatrizen.length));
    discs.frustumCulled = false;
    discs.count = ortsLayout.discMatrizen.length;
    for (let i = 0; i < ortsLayout.discMatrizen.length; i++) discs.setMatrixAt(i, ortsLayout.discMatrizen[i]);
    // v5.0: Die runden Stadt-Punkte sind immer weiß (wie im Vorbild).
    for (let i = 0; i < ortsLayout.staedte.length; i++) {
      discs.setColorAt(i, farbeTemp.set('#ffffff'));
    }
    discs.instanceMatrix.needsUpdate = true;
    if (discs.instanceColor) discs.instanceColor.needsUpdate = true;
    discs.receiveShadow = true;
    gruppe.add(discs);

    const rings = new THREE.InstancedMesh(ringGeo, ringMat, Math.max(1, ortsLayout.ringMatrizen.length));
    rings.frustumCulled = false;
    rings.count = ortsLayout.ringMatrizen.length;
    for (let i = 0; i < ortsLayout.ringMatrizen.length; i++) rings.setMatrixAt(i, ortsLayout.ringMatrizen[i]);
    rings.instanceMatrix.needsUpdate = true;
    rings.renderOrder = -1;
    gruppe.add(rings);

    if (ortsLayout.goldMatrizen.length > 0) {
      const gold = new THREE.InstancedMesh(ringGeo, goldMat, ortsLayout.goldMatrizen.length);
      gold.frustumCulled = false;
      for (let i = 0; i < ortsLayout.goldMatrizen.length; i++) gold.setMatrixAt(i, ortsLayout.goldMatrizen[i]);
      gold.instanceMatrix.needsUpdate = true;
      gold.renderOrder = -1;
      gruppe.add(gold);
    }

    // Häuser (nur aus der Nähe, LOD): je ein InstancedMesh für Körper und Dächer; die Füllung
    // macht lodAktualisieren (Anzahl startet bei 0).
    hausKoerperMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, Math.max(1, ortsLayout.hausAnzahlK));
    hausKoerperMesh.name = 'stadtHausKoerper';
    hausKoerperMesh.frustumCulled = false;
    hausKoerperMesh.castShadow = true;
    hausKoerperMesh.receiveShadow = true;
    hausKoerperMesh.count = 0;
    hausDaecherMesh = new THREE.InstancedMesh(roofGeo, roofMat, Math.max(1, ortsLayout.hausAnzahlD));
    hausDaecherMesh.name = 'stadtHausDaecher';
    hausDaecherMesh.frustumCulled = false;
    hausDaecherMesh.castShadow = true;
    hausDaecherMesh.receiveShadow = true;
    hausDaecherMesh.count = 0;
    // Farbpuffer anlegen, damit setColorAt spaeter ohne Neuaufbau schreiben kann.
    hausKoerperMesh.setColorAt(0, farbeTemp.set('#ffffff'));
    hausDaecherMesh.setColorAt(0, farbeTemp.set('#ffffff'));
    gruppe.add(hausKoerperMesh, hausDaecherMesh);

    // v5.0: Weiße Truppenplatten unter den Figuren (heller weißer Rand, dünne graue Kante).
    if (ortsLayout.platten.length > 0) {
      const raender = new THREE.InstancedMesh(platteGeo, plattenRandMat, ortsLayout.platten.length);
      raender.name = 'truppenPlattenRand';
      raender.frustumCulled = false;
      raender.receiveShadow = true;
      const platten = new THREE.InstancedMesh(platteGeo, platteMat, ortsLayout.platten.length);
      platten.name = 'truppenPlatten';
      platten.frustumCulled = false;
      platten.receiveShadow = true;
      for (let i = 0; i < ortsLayout.platten.length; i++) {
        const p = ortsLayout.platten[i];
        // v5.11: Platten, die ganz oder teilweise im Wasser liegen, werden unsichtbar gemacht.
        const imWasser = daten.istLand && (!daten.istLand(p.x, p.z) || !daten.istLand(p.x + p.w / 2, p.z + p.d / 2) || !daten.istLand(p.x - p.w / 2, p.z - p.d / 2) || !daten.istLand(p.x, p.z - p.d / 2));
        if (imWasser) {
          matrixSetzen(matrix, p.x, -50, p.z, 0.001, 0.001, 0.001);
          raender.setMatrixAt(i, matrix);
          platten.setMatrixAt(i, matrix);
          continue;
        }
        matrixSetzen(matrix, p.x, 0.015, p.z, p.w + 0.12, 0.06, p.d + 0.12);
        raender.setMatrixAt(i, matrix);
        matrixSetzen(matrix, p.x, 0.07, p.z, p.w, 0.1, p.d);
        platten.setMatrixAt(i, matrix);
      }
      raender.instanceMatrix.needsUpdate = true;
      platten.instanceMatrix.needsUpdate = true;
      gruppe.add(raender, platten);
    }

    // Figuren-Paare der Truppen: v5.16 je Truppenart ein eigenes InstancedMesh, Farbe des Landes.
    figurenAnzahl = ortsLayout.figuren.length;
    if (figurenAnzahl > 0) {
      const anzahlJeArt = new Map<UnitType, number>();
      for (const f of ortsLayout.figuren) anzahlJeArt.set(f.art, (anzahlJeArt.get(f.art) ?? 0) + 1);
      for (const art of EINHEIT_ARTEN) {
        const anzahl = anzahlJeArt.get(art) ?? 0;
        if (anzahl <= 0) continue;
        const geo = figurGeos.get(art) ?? figurGeos.get('infantry')!;
        const mesh = new THREE.InstancedMesh(geo, figurMat, anzahl);
        mesh.name = figurenMeshName(art);
        mesh.frustumCulled = false;
        mesh.count = 0;
        mesh.visible = false;
        mesh.castShadow = true;
        const rand = new THREE.InstancedMesh(geo, figurRandMat, anzahl);
        rand.name = `${figurenMeshName(art)}Rand`;
        rand.frustumCulled = false;
        rand.count = 0;
        rand.visible = false;
        figurMeshes.set(art, {mesh, rand});
        gruppe.add(mesh, rand);
      }
    }
    if (ortsLayout.figurenBand.length > 0) {
      const band = new THREE.InstancedMesh(bandGeo, figurMat, ortsLayout.figurenBand.length);
      band.name = 'truppenBand';
      band.frustumCulled = false;
      for (let i = 0; i < ortsLayout.figurenBand.length; i++) {
        const b = ortsLayout.figurenBand[i];
        matrixSetzen(matrix, b.x, FIGUR_BODEN_Y + 0.01, b.z, FIGUR_BAND_BREITE, 1, FIGUR_BAND_TIEFE);
        band.setMatrixAt(i, matrix);
        band.setColorAt(i, farbeTemp.set(b.farbe));
      }
      band.instanceMatrix.needsUpdate = true;
      if (band.instanceColor) band.instanceColor.needsUpdate = true;
      figurenBandMesh = band;
      gruppe.add(band);
    }

    // Baustellen: Geruest (EIN InstancedMesh) und Restzeit-Schilder (eigenes kleines Text-Netz).
    geruestAnzahl = ortsLayout.gerueste.length;
    if (geruestAnzahl > 0) {
      const mesh = new THREE.InstancedMesh(geruestGeo, geruestMat, geruestAnzahl);
      mesh.name = 'baustellenGeruest';
      mesh.frustumCulled = false;
      for (let i = 0; i < geruestAnzahl; i++) {
        const g = ortsLayout.gerueste[i];
        matrixSetzen(matrix, g.x, FIGUR_BODEN_Y, g.z, 1.6, g.h, 1.6);
        mesh.setMatrixAt(i, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      geruestMesh = mesh;
      gruppe.add(mesh);
    }
    if (bauAtlas && ortsLayout.schilder.length > 0) {
      const punkte = new Float32Array(ortsLayout.schilder.length * 3);
      const zuordnung: number[] = [];
      for (let i = 0; i < ortsLayout.schilder.length; i++) {
        const s = ortsLayout.schilder[i];
        punkte[i * 3] = s.x;
        punkte[i * 3 + 1] = s.y;
        punkte[i * 3 + 2] = s.z;
        zuordnung.push(Math.min(BAU_TAGE_MAX, Math.max(1, s.tage)) - 1);
      }
      schildNetz = erstelleLabelNetz(bauAtlas, punkte, zuordnung);
      for (let i = 0; i < ortsLayout.schilder.length; i++) schildNetz.setzeSicht(i, true);
      schildNetz.sichtUebertragen();
      const g = daten.groesse?.() ?? {w: Math.max(1, container.clientWidth || window.innerWidth || 800), h: Math.max(1, container.clientHeight || window.innerHeight || 600)};
      schildNetz.setzeAufloesung(g.w, g.h);
      labelLayer.add(schildNetz.mesh);
    }

    // Stadtschilder: EIN Bildspeicher (2048 x 1024) und EIN Flächennetz für alle Namen.
    labelAtlas = erstelleLabelAtlas(
      ortsLayout.staedte.map((s, i) => ({
        name: s.name,
        farbe: s.farbe ?? null,
        capital: ortsLayout.anker[i]?.capital ?? false,
        klammer: truppenKlammer(s.truppen),
      })),
    );
    if (labelAtlas) {
      const ankerPunkte = new Float32Array(ortsLayout.anker.length * 3);
      for (let i = 0; i < ortsLayout.anker.length; i++) {
        ankerPunkte[i * 3] = ortsLayout.anker[i].x;
        ankerPunkte[i * 3 + 1] = ortsLayout.anker[i].y;
        ankerPunkte[i * 3 + 2] = ortsLayout.anker[i].z;
      }
      labelNetz = erstelleLabelNetz(labelAtlas, ankerPunkte);
      const g = daten.groesse?.() ?? {w: Math.max(1, container.clientWidth || window.innerWidth || 800), h: Math.max(1, container.clientHeight || window.innerHeight || 600)};
      labelNetz.setzeAufloesung(g.w, g.h);
      labelLayer.add(labelNetz.mesh);
    }

    sichtJetzt = new Uint8Array(ortsLayout.anker.length);
    lodNah = [];
    figurNahJetzt = [];
    figurNahAnzahl = 0;
    signatur = stadtSignatur(neueDaten);
    lodAktualisieren(daten.kartenAktiv?.() ?? false);
    figurenLodAktualisieren(daten.kartenAktiv?.() ?? false);
  }

  /**
   * v4.2: Im Laufmodus bis 40 m Figuren mit hellem Rand, weiter weg nur das Farbklecks-Band.
   * In der Karte ist beides aus. Die Entscheidung faellt je Stadt (Abstand zur Kamera) und
   * wird nur bei Aenderung neu in die InstancedMeshes geschrieben.
   */
  function figurMeshesSichtbar(an: boolean): void {
    for (const {mesh, rand} of figurMeshes.values()) {
      mesh.visible = an && mesh.count > 0;
      rand.visible = an && rand.count > 0;
    }
  }

  function figurenLodAktualisieren(karteAktiv: boolean): void {
    if (!layout || figurMeshes.size === 0) {
      figurMeshesSichtbar(false);
      if (figurenBandMesh) figurenBandMesh.visible = false;
      return;
    }
    const kamera = daten.kamera.position;
    let geaendert = figurNahJetzt.length !== layout.figurStaedte.length;
    const neu: boolean[] = new Array(layout.figurStaedte.length);
    for (let i = 0; i < layout.figurStaedte.length; i++) {
      const f = layout.figurStaedte[i];
      const a = layout.anker[i];
      const figurAbstand = daten.figurNahM?.() ?? FIGUR_LOD_NAH_M;
      const nah = f.anzahl > 0 && !karteAktiv && Number.isFinite(figurAbstand) && Math.hypot(a.x - kamera.x, a.z - kamera.z) <= figurAbstand;
      neu[i] = nah;
      if (figurNahJetzt[i] !== nah) geaendert = true;
    }
    if (geaendert) {
      figurNahJetzt = neu;
      const zaehler = new Map<UnitType, number>();
      for (const art of EINHEIT_ARTEN) zaehler.set(art, 0);
      let k = 0;
      for (let i = 0; i < layout.figurStaedte.length; i++) {
        if (!neu[i]) continue;
        const f = layout.figurStaedte[i];
        for (let j = f.start; j < f.start + f.anzahl; j++) {
          const fi = layout.figuren[j];
          const eintrag = figurMeshes.get(fi.art);
          if (!eintrag) continue;
          const idx = zaehler.get(fi.art) ?? 0;
          if (idx >= eintrag.mesh.instanceMatrix.count) continue;
          matrixSetzen(matrix, fi.x, fi.y, fi.z, fi.skala, fi.skala, fi.skala);
          eintrag.mesh.setMatrixAt(idx, matrix);
          eintrag.mesh.setColorAt(idx, farbeTemp.set(fi.farbe));
          matrixSetzen(
            matrix,
            fi.x,
            fi.y,
            fi.z,
            fi.skala * FIGUR_RAND_BREITE,
            fi.skala * FIGUR_RAND_HOEHE,
            fi.skala * FIGUR_RAND_BREITE,
          );
          eintrag.rand.setMatrixAt(idx, matrix);
          zaehler.set(fi.art, idx + 1);
          k += 1;
        }
      }
      figurNahAnzahl = k;
      for (const art of EINHEIT_ARTEN) {
        const eintrag = figurMeshes.get(art);
        if (!eintrag) continue;
        const anzahl = zaehler.get(art) ?? 0;
        eintrag.mesh.count = anzahl;
        eintrag.rand.count = anzahl;
        eintrag.mesh.instanceMatrix.needsUpdate = true;
        eintrag.rand.instanceMatrix.needsUpdate = true;
        if (eintrag.mesh.instanceColor) eintrag.mesh.instanceColor.needsUpdate = true;
      }
    }
    const nahSichtbar = !karteAktiv && figurNahAnzahl > 0;
    figurMeshesSichtbar(nahSichtbar);
    if (figurenBandMesh) figurenBandMesh.visible = !karteAktiv && layout.figurenBand.length > 0;
  }

  const versatzJetzt = new Float32Array(2048);
  let versatzGeaendert = false;

  function beschriftungAktualisieren(): void {
    if (!layout || !labelNetz) return;
    const g = daten.groesse?.() ?? {w: Math.max(1, container.clientWidth || window.innerWidth || 800), h: Math.max(1, container.clientHeight || window.innerHeight || 600)};
    const breite = g.w;
    const hoehe = g.h;
    labelNetz.setzeAufloesung(breite, hoehe);
    schildNetz?.setzeAufloesung(breite, hoehe);
    daten.kamera.updateMatrixWorld();
    const karteAktiv = daten.kartenAktiv?.() ?? false;
    const kartenZoom = daten.kartenZoom?.() ?? 1;
    const nurHaupt = nurHauptstaedte(karteAktiv, kartenZoom);
    const maxAnzahl = karteAktiv ? (nurHaupt ? 24 : (daten.maxLabelsKarte?.() ?? LABEL_KARTE_MAX)) : (daten.maxLabelsLauf?.() ?? LABEL_MAX);
    // v4.1/v4.2: Figuren (bis 40 m) bzw. Farbklecks-Band, Gerueste und Restzeit-Schilder nur im
    // Laufmodus (in der Karte: Truppenzahl im Schild).
    figurenLodAktualisieren(karteAktiv);
    if (geruestMesh) geruestMesh.visible = !karteAktiv;
    if (schildNetz) schildNetz.mesh.visible = !karteAktiv;
    lodAktualisieren(karteAktiv);
    const kandidaten: LabelKandidat[] = [];
    const kandidatenTruppen: LabelKandidat[] = [];
    for (let i = 0; i < layout.anker.length; i++) {
      const a = layout.anker[i];
      if (nurHaupt && !a.capital) continue;
      const p = punktAufBildschirm({x: a.x, y: a.y, z: a.z}, daten.kamera, breite, hoehe);
      if (!p.sichtbar) continue;
      if (!karteAktiv && p.abstand > (daten.labelAbstand?.() ?? LABEL_FUSS_ABSTAND)) continue;
      const e = labelAtlas?.eintraege[i];
      if (!e || e.rechtsPx <= 0) continue;
      if (p.x < -30 || p.x > breite + 30 || p.y < -30 || p.y > hoehe + 30) continue;
      kandidaten.push({
        index: i,
        x: p.x,
        y: p.y,
        links: e.linksPx,
        rechts: e.rechtsPx,
        hoehe: e.hoehePx,
        wichtigkeit: a.wichtigkeit,
      });
      // In der Karte: Fassung mit Farbpunkt und Truppenzahl (nur wenn Platz ist).
      const t = karteAktiv ? labelAtlas?.eintraegeTruppen[i] ?? null : null;
      if (t && t.rechtsPx > 0) {
        kandidatenTruppen.push({
          index: i,
          x: p.x,
          y: p.y,
          links: t.linksPx,
          rechts: t.rechtsPx,
          hoehe: t.hoehePx,
          wichtigkeit: a.wichtigkeit,
          truppen: true,
        });
      }
    }
    // Rand für das HUD: oben die Pille, unten Ticker und Knöpfe, seitlich schmale Ränder.
    const flaeche = {links: 6, rechts: breite - 6, oben: 64, unten: hoehe - (karteAktiv ? 84 : 104)};
    // v4.3: Gefecht – das Schild der Stadt blinkt (im 160-ms-Takt an/aus) und wird beim Setzen bevorzugt.
    const jetztMs = performance.now();
    if (blinkStadtId !== null && jetztMs >= blinkBis) blinkStadtId = null;
    let blinkIndex = -1;
    if (blinkStadtId !== null) {
      for (let i = 0; i < layout.staedte.length; i++) {
        if (layout.staedte[i].id === blinkStadtId) {
          blinkIndex = i;
          break;
        }
      }
    }
    const blinkAus = blinkIndex >= 0 && Math.floor(jetztMs / 160) % 2 === 1;
    const bevorzugt = blinkIndex >= 0 ? new Set<number>([blinkIndex]) : undefined;
    let auswahl: {index: number; truppen: boolean}[];
    // v5.7: Schilder, die sich sonst überlappen würden, dürfen eine Schildhöhe nach oben rücken.
    const versatz = new Map<number, number>();
    if (karteAktiv && kandidatenTruppen.length > 0) {
      // Erst die Fassung mit Truppenzahl setzen; wer keinen Platz mehr findet, bekommt das normale Schild.
      const belegt: LabelFlaeche[] = [];
      const mit = waehleSichtbareLabels(kandidatenTruppen, flaeche, maxAnzahl, belegt, bevorzugt);
      const mitSet = new Set(mit);
      const rest = kandidaten.filter((k) => !mitSet.has(k.index));
      const ohne = waehleSichtbareLabels(rest, flaeche, maxAnzahl - mit.length, belegt, bevorzugt, versatz);
      auswahl = [...mit.map((index) => ({index, truppen: true})), ...ohne.map((index) => ({index, truppen: false}))];
    } else {
      auswahl = waehleSichtbareLabels(kandidaten, flaeche, maxAnzahl, undefined, bevorzugt, versatz).map((index) => ({index, truppen: false}));
    }
    for (let i = 0; i < layout.anker.length; i++) {
      const dy = versatz.get(i) ?? 0;
      if (dy !== versatzJetzt[i]) {
        versatzJetzt[i] = dy;
        // Auswahl rechnet mit Bildschirm-y nach unten (negativ = hoch); das Netz erwartet y nach unten.
        labelNetz.setzeVersatz(i, 0, -dy);
        versatzGeaendert = true;
      }
    }
    if (versatzGeaendert) {
      versatzGeaendert = false;
      labelNetz.versatzUebertragen();
    }
    // Variante je Stadt: 0 aus, 1 normale Fassung, 2 Fassung mit Truppenzahl.
    const neu = new Uint8Array(layout.anker.length);
    for (const a of auswahl) neu[a.index] = a.truppen ? 2 : 1;
    if (blinkAus) neu[blinkIndex] = 0;
    let geaendert = false;
    for (let i = 0; i < layout.anker.length; i++) {
      const soll = neu[i];
      const alt = sichtJetzt[i];
      if (soll === alt) continue;
      sichtJetzt[i] = soll;
      labelNetz.setzeSicht(i, soll > 0, soll === 2);
      geaendert = true;
    }
    if (geaendert) labelNetz.sichtUebertragen();
    sichtbarAnzahl = auswahl.length - (blinkAus ? 1 : 0);
    // v6.9: Rechtecke der sichtbaren Schilder für Klicks (Pille inkl. Versatz).
    const neueFlaechen: SchildFlaeche[] = [];
    for (const a of auswahl) {
      if (blinkAus && a.index === blinkIndex) continue;
      const stadt = layout.staedte[a.index];
      const k = (a.truppen ? kandidatenTruppen : kandidaten).find((eintrag) => eintrag.index === a.index);
      if (!stadt || !k) continue;
      const dy = versatz.get(a.index) ?? 0;
      neueFlaechen.push({
        id: stadt.id,
        links: k.x + k.links,
        rechts: k.x + k.rechts,
        oben: k.y + dy - k.hoehe / 2,
        unten: k.y + dy + k.hoehe / 2,
      });
    }
    schildFlaechenJetzt = neueFlaechen;

    // v5.7: kein goldener Bodenring mehr an Städten (nur weiße Platte und Namensschild).
    glow.visible = false;
  }

  function schleife(): void {
    if (!aktiv) return;
    labelBild = requestAnimationFrame(schleife);
    try {
      beschriftungAktualisieren();
    } catch {
      // Einzelne fehlerhafte Frames dürfen die Schleife nicht beenden.
    }
  }

  function aktualisiere(neueDaten: StadtAnzeige[]): void {
    const liste = Array.isArray(neueDaten) ? neueDaten : [];
    // Neu aufbauen, sobald sich Besitzerfarbe, Hauptstadt, Stufe, Truppen, Figuren, Baustelle oder Name aendern.
    const neu = stadtSignatur(liste);
    if (!layout || neu !== signatur) {
      aufbauen(liste);
    } else {
      layout.staedte = liste;
    }
  }

  function entfernen(): void {
    aktiv = false;
    cancelAnimationFrame(labelBild);
    gruppe.removeFromParent();
    bauteileEntfernen();
    for (const geo of [discGeo, ringGeo, bodyGeo, roofGeo, glowGeo, bandGeo, geruestGeo, platteGeo]) geo.dispose();
    for (const geo of figurGeos.values()) geo.dispose();
    figurGeos.clear();
    for (const mat of [discMat, ringMat, goldMat, bodyMat, roofMat, glowMat, figurMat, figurRandMat, geruestMat, platteMat, plattenRandMat]) mat.dispose();
    bauAtlas?.entfernen();
  }

  aktualisiere(daten.staedte);
  beschriftungAktualisieren();
  labelBild = requestAnimationFrame(schleife);

  return {
    aktualisiere,
    treffer(x: number, y: number, breite: number, hoehe: number, kamera: THREE.Camera): string | null {
      return staedteTreffer(layout?.staedte ?? [], x, y, breite, hoehe, kamera, LABEL_TREFFER_PX, schildFlaechenJetzt);
    },
    bildschirmPunkt(id: string, breite: number, hoehe: number): {x: number; y: number} | null {
      const a = layout?.anker.find((e) => e.id === id);
      if (!a) return null;
      daten.kamera.updateMatrixWorld();
      const p = punktAufBildschirm({x: a.x, y: a.y, z: a.z}, daten.kamera, breite, hoehe);
      return p.sichtbar ? {x: p.x, y: p.y} : null;
    },
    sichtbareSchilder(): number {
      return sichtbarAnzahl;
    },
    blinkeStadt(id: string, dauerMs: number): void {
      blinkStadtId = id;
      blinkBis = performance.now() + Math.max(0, dauerMs);
    },
    entfernen,
  };
}

// Hilfsfunktion für Tests/Erweiterungen: Anzahl der Hauptstädte im Layout.
export function istHauptstadtStadt(stadt: StadtAnzeige): boolean {
  return kartenStadtIndex.get(stadt.id)?.capital ?? false;
}
