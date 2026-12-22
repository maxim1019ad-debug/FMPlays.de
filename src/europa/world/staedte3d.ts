// Städte in der 3D-Laufwelt von "Europa-Krone" (v4.1): weiße Stadt-Punkte mit dunklem Rand
// (Hauptstädte mit Goldring), Häuser und Türme je Stadtstufe (LOD: weit weg nur Turm und Flagge),
// Fahnen in Landesfarbe (still, ohne Animation), Kronen für Hauptstädte, Baustellen-Gerüste mit
// Restzeit-Schild, Figuren-Paare für die Truppen. Alle Stadtschilder liegen in EINEM Bildspeicher
// und werden als EIN Flächennetz gezeichnet (kein HTML; in der Karte mit Truppenzahl in Klammern).
import * as THREE from 'three';
import {EUROPA_MAP} from '../lib/mapData';
import {lonLatZuWelt, punktAufBildschirm, staedteAnkerHoehe, staedteTreffer, stadtMitHaeusern, type StadtAnzeige} from './staedteMathe';
import {stadtBauteile, stadtHoehe, stadtStufe, turmHoehe} from './staedteBau';
import {erstelleFigurGeometrie, erstelleGeruestGeometrie, erstelleKronenGeometrie} from './figuren';
import {
  FIGUR_BAND_BREITE,
  FIGUR_BAND_TIEFE,
  FIGUR_BAND_Z_M,
  FIGUR_BODEN_Y,
  FIGUR_HOEHE_M,
  FIGUR_RAND_BREITE,
  FIGUR_RAND_HOEHE,
  figurenFarbe,
  figurenNah,
  figurenPaare,
  stadtFigurenVersatz,
  truppenKlammer,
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
import {zeichneFlagge} from './staedteFlaggen';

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
const FARBE_SCHATTEN = 0x000000;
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

interface TurmSchatten {
  x: number;
  z: number;
  r: number;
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

/** v5.0: Flaggenmast (weißer Mast mit goldener Kugel) an einer Stadt. */
interface MastInstanz {
  x: number;
  z: number;
  /** Höhe des Masts in Metern. */
  h: number;
}

/** v5.0: Fahnentuch am Mast (weht leicht gewellt nach Osten). */
interface FahneInstanz {
  x: number;
  z: number;
  /** Mitte des Tuchs über dem Boden. */
  y: number;
  w: number;
  h: number;
  /** Landes-ID für die Flaggenfarbe. */
  landId: string;
  saat: number;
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
  discRadien: {capital: boolean}[];
  ringMatrizen: THREE.Matrix4[];
  goldMatrizen: THREE.Matrix4[];
  /** Häuser: nur aus der Nähe (LOD), je Stadt gruppiert. */
  hausJeStadt: {k: BauteilInstanz[]; d: BauteilInstanz[]}[];
  hausAnzahlK: number;
  hausAnzahlD: number;
  /** Türme und Turm-Zubehör: immer sichtbar. */
  turmKoerper: BauteilInstanz[];
  turmDaecher: BauteilInstanz[];
  fahnen: BauteilInstanz[];
  kronen: {x: number; y: number; z: number}[];
  figuren: FigurInstanz[];
  /** Je Stadt: Bereich in `figuren` und Index des Farbklecks-Bands (-1 = keine Truppen). */
  figurStaedte: {start: number; anzahl: number; band: number}[];
  /** Ein Farbklecks-Band je Stadt mit Truppen (weit weg statt Figuren, v4.2). */
  figurenBand: FigurInstanz[];
  gerueste: GeruestInstanz[];
  schilder: SchildInstanz[];
  schatten: TurmSchatten[];
  /** v5.0: Flaggenmasten, Fahnentücher und weiße Truppenplatten. */
  masten: MastInstanz[];
  fahnenTuch: FahneInstanz[];
  platten: PlattenInstanz[];
  staedte: StadtAnzeige[];
  anker: AnkerEintrag[];
}

const kartenStadtIndex = new Map(EUROPA_MAP.cities.map((c) => [c.id, c]));

/** Signatur aller sichtbaren Stadtmerkmale; aendert sie sich, wird die 3D-Anzeige neu gebaut. */
function stadtSignatur(daten: readonly StadtAnzeige[]): string {
  return daten
    .map((s) => `${s.id}|${s.name}|${s.farbe ?? ''}|${s.capital ? 1 : 0}|${s.stufe ?? ''}|${s.truppen ?? ''}|${s.maenner ?? ''}|${s.baustelle ?? ''}|${s.einwohner}`)
    .join(',');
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
  const discRadien: {capital: boolean}[] = [];
  const ringMatrizen: THREE.Matrix4[] = [];
  const goldMatrizen: THREE.Matrix4[] = [];
  const hausJeStadt: {k: BauteilInstanz[]; d: BauteilInstanz[]}[] = [];
  const turmKoerper: BauteilInstanz[] = [];
  const turmDaecher: BauteilInstanz[] = [];
  const fahnen: BauteilInstanz[] = [];
  const kronen: {x: number; y: number; z: number}[] = [];
  const figuren: FigurInstanz[] = [];
  const figurStaedte: {start: number; anzahl: number; band: number}[] = [];
  const figurenBand: FigurInstanz[] = [];
  const gerueste: GeruestInstanz[] = [];
  const schilder: SchildInstanz[] = [];
  const schatten: TurmSchatten[] = [];
  const masten: MastInstanz[] = [];
  const fahnenTuch: FahneInstanz[] = [];
  const platten: PlattenInstanz[] = [];
  const anker: AnkerEintrag[] = [];
  let hausAnzahlK = 0;
  let hausAnzahlD = 0;

  for (const stadt of daten) {
    const pos = lonLatZuWelt(stadt.lon, stadt.lat);
    const kartenStadt = kartenStadtIndex.get(stadt.id);
    // Aktuelle Hauptstadt des Besitzers (im Spiel) bzw. Karten-Hauptstadt (freie Karte).
    const capital = stadt.capital ?? kartenStadt?.capital ?? false;
    const stufe = stadtStufe(stadt);
    // v5.0: Weiße, runde Stadt-Punkte (etwas größer als früher).
    const radius = capital ? 1.9 : 1.45;

    discMatrizen.push(matrixSetzen(new THREE.Matrix4(), pos.x, 0.08, pos.z, radius, 1, radius));
    discRadien.push({capital});
    // Dunkler Randring; bei Hauptstädten innen, Goldring außen.
    ringMatrizen.push(matrixSetzen(new THREE.Matrix4(), pos.x, 0.05, pos.z, capital ? 2.35 : 1.8, 1, capital ? 2.35 : 1.8));
    if (capital) {
      goldMatrizen.push(matrixSetzen(new THREE.Matrix4(), pos.x, 0.06, pos.z, 2.6, 1, 2.6));
    }

    const haeuser: {k: BauteilInstanz[]; d: BauteilInstanz[]} = {k: [], d: []};
    for (const teil of stadtBauteile(stadt, capital)) {
      const instanz: BauteilInstanz = {
        x: pos.x + teil.dx,
        y: teil.y + teil.h / 2,
        z: pos.z + teil.dz,
        w: teil.w,
        h: teil.h,
        d: teil.d,
        farbe: teil.farbe,
      };
      if (teil.art === 'fahne') {
        fahnen.push(instanz);
      } else if (teil.art === 'koerper') {
        if (teil.turm) {
          turmKoerper.push(instanz);
          // Weicher dunkler Kreis unter hohen Türmen (weiche Schatten statt Schattenkarte).
          if (teil.y + teil.h >= 4) {
            schatten.push({x: instanz.x + 0.35, z: instanz.z - 0.25, r: Math.max(0.8, teil.w * 1.25)});
          }
        } else {
          haeuser.k.push(instanz);
        }
      } else if (teil.turm) {
        turmDaecher.push(instanz);
      } else {
        haeuser.d.push(instanz);
      }
    }
    hausAnzahlK += haeuser.k.length;
    hausAnzahlD += haeuser.d.length;
    hausJeStadt.push(haeuser);

    // Krone auf dem Turm der Hauptstadt (v4.1).
    if (capital) {
      kronen.push({x: pos.x, y: turmHoehe(stufe, true) + 0.02, z: pos.z});
    }

    // Figuren-Paare der Truppen: je 100 Mann ein Paar, hoechstens 6 Paare je Stadt.
    // Weit weg (ab 40 m) und in der Karte stehen dafuer nur ein billiges Farbklecks-Band.
    const paare = figurenPaare(stadt.maenner ?? 0);
    const figurStart = figuren.length;
    for (const v of stadtFigurenVersatz(paare)) {
      figuren.push({x: pos.x + v.dx, z: pos.z + v.dz, farbe: figurenFarbe(stadt.farbe)});
    }
    let bandIndex = -1;
    if (paare > 0) {
      figurenBand.push({x: pos.x, z: pos.z + FIGUR_BAND_Z_M, farbe: figurenFarbe(stadt.farbe)});
      bandIndex = figurenBand.length - 1;
    }
    figurStaedte.push({start: figurStart, anzahl: figuren.length - figurStart, band: bandIndex});

    // v5.0: Einheiten stehen auf einer weißen Platte (mit Truppenzahl im Stadtschild).
    if (paare > 0) {
      const reihen = Math.floor((paare - 1) / 3); // 1 Reihe bis 3 Paare, 2 Reihen bis 6 Paare
      platten.push({x: pos.x, z: pos.z + 0.62 + reihen * 0.17, w: 1.5, d: 1.08 + reihen * 0.34});
    }

    // v5.0: Flaggenmast mit Landesflagge an Hauptstädten und großen Städten (ab Stufe 5).
    if (capital || stufe >= 5) {
      const dx = capital ? -2.45 : 2.25;
      const dz = capital ? 0.35 : -1.7;
      const h = capital ? 5.4 : 4.4;
      masten.push({x: pos.x + dx, z: pos.z + dz, h});
      fahnenTuch.push({
        x: pos.x + dx,
        z: pos.z + dz,
        y: h - 0.68,
        w: capital ? 1.85 : 1.55,
        h: capital ? 1.15 : 0.98,
        landId: stadt.landId,
        saat: (masten.length * 1.7) % 6.28,
      });
    }

    // Baustelle: Geruest mit Restzeit-Schild, solange ein Bauauftrag der Stadt laeuft.
    const tage = Math.max(0, Math.round(stadt.baustelle ?? 0));
    if (tage > 0) {
      const hoehe = 1.6 + 0.15 * stufe;
      gerueste.push({x: pos.x, z: pos.z, h: hoehe});
      schilder.push({x: pos.x, y: FIGUR_BODEN_Y + hoehe + 0.55, z: pos.z, tage});
    }

    anker.push({
      id: stadt.id,
      x: pos.x,
      y: Math.max(staedteAnkerHoehe(stadt, capital), stadtHoehe(stadt, capital) + 0.7),
      z: pos.z,
      capital,
      wichtigkeit: labelWichtigkeit(capital, stadt.einwohner),
    });
  }

  return {
    discMatrizen,
    discRadien,
    ringMatrizen,
    goldMatrizen,
    hausJeStadt,
    hausAnzahlK,
    hausAnzahlD,
    turmKoerper,
    turmDaecher,
    fahnen,
    kronen,
    figuren,
    figurStaedte,
    figurenBand,
    gerueste,
    schilder,
    schatten,
    masten,
    fahnenTuch,
    platten,
    staedte: daten,
    anker,
  };
}

interface FlaggenAtlas {
  textur: THREE.CanvasTexture;
  uv: Map<string, [number, number, number, number]>;
  entfernen(): void;
}

/** Kleiner Flaggen-Bildspeicher (512 x 512, 8 x 8 Zellen à 64 px) mit echten Flaggen. */
function erstelleFlaggenAtlas(landIds: readonly string[]): FlaggenAtlas | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 512, 512);
  const uv = new Map<string, [number, number, number, number]>();
  let i = 0;
  for (const id of landIds) {
    if (uv.has(id) || i >= 64) continue;
    const spalte = i % 8;
    const zeile = Math.floor(i / 8);
    const fx = spalte * 64 + 4;
    const fy = zeile * 64 + 13;
    const fw = 56;
    const fh = 38;
    zeichneFlagge(ctx, id, fx, fy, fw, fh);
    uv.set(id, [fx / 512, 1 - (fy + fh) / 512, (fx + fw) / 512, 1 - fy / 512]);
    i += 1;
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.colorSpace = THREE.SRGBColorSpace;
  textur.generateMipmaps = true;
  textur.minFilter = THREE.LinearMipmapLinearFilter;
  textur.magFilter = THREE.LinearFilter;
  textur.wrapS = THREE.ClampToEdgeWrapping;
  textur.wrapT = THREE.ClampToEdgeWrapping;
  return {
    textur,
    uv,
    entfernen(): void {
      textur.dispose();
    },
  };
}

/** Baut alle Fahnentücher als EIN gewelltes Netz (5 Spalten x 2 Reihen je Fahne, 8 Dreiecke). */
function fahnenTuchGeometrie(
  fahnen: readonly FahneInstanz[],
  atlas: FlaggenAtlas,
  masten: readonly MastInstanz[],
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const spalten = 4;
  let basis = 0;
  for (let i = 0; i < fahnen.length; i++) {
    const f = fahnen[i];
    const zelle = atlas.uv.get(String(f.landId).toLowerCase());
    const m = masten[i];
    const mx = m ? m.x : f.x;
    const mz = m ? m.z : f.z;
    if (!zelle) continue;
    const [u0, v0, u1, v1] = zelle;
    for (let s = 0; s <= spalten; s++) {
      const t = s / spalten;
      // Das Tuch weht nach Osten (Welt +x) und wellt sich leicht.
      const lx = t * f.w;
      const lz = Math.sin(t * Math.PI * 2.2 + f.saat) * 0.17 * (0.25 + t);
      const senken = -0.07 * t * t;
      const u = u0 + (u1 - u0) * t;
      pos.push(mx + lx, f.y + f.h / 2 + senken, mz + lz);
      uv.push(u, v1);
      pos.push(mx + lx, f.y - f.h / 2 + senken, mz + lz);
      uv.push(u, v0);
      if (s < spalten) {
        const a = basis + s * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    basis += (spalten + 1) * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Erstellt Stadt-Punkte, Gebäude (mit LOD), Türme, Fahnen, Kronen, Figuren, Gerüste,
 * Schatten und die Schilder-Netze. Die 3D-Gruppe wird an `ziele[0]` gehängt (falls vorhanden).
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
}): Staedte3d {
  const gruppe = new THREE.Group();
  gruppe.name = 'staedte3d';
  const ziel = daten.ziele.length > 0 ? daten.ziele[0] : null;
  ziel?.add(gruppe);
  const container = daten.container ?? document.body;

  // Materialien und Grundgeometrien einmal anlegen.
  const discGeo = new THREE.CylinderGeometry(1, 1, 0.16, 12);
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
  // Fahne: ein flaches Viereck in Landesfarbe, steht still (v4.1: keine Wellen-Animation).
  const flagGeo = new THREE.PlaneGeometry(1, 1);
  flagGeo.translate(0.5, 0, 0);
  const flagMat = new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.DoubleSide});
  const shadowGeo = new THREE.CircleGeometry(1, 10);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({color: FARBE_SCHATTEN, transparent: true, opacity: 0.26, depthWrite: false});
  const glowGeo = new THREE.RingGeometry(1, 1.12, 32);
  glowGeo.rotateX(-Math.PI / 2);
  const glowMat = new THREE.MeshBasicMaterial({color: FARBE_GLOW, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false});
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.visible = false;
  glow.renderOrder = 2;
  gruppe.add(glow);

  // v4.1: Figuren, Kronen und Gerueste (je ein InstancedMesh fuer die ganze Welt).
  const figurGeo = erstelleFigurGeometrie();
  const figurMat = new THREE.MeshLambertMaterial({color: 0xffffff});
  // v4.2: heller Rand um jede Figur (Inverted Hull: gleiche Geometrie, weiss, Rueckseiten) und
  // das flache Farbklecks-Band fuer die Ferne (ab 40 m).
  const figurRandMat = new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.BackSide});
  const bandGeo = new THREE.PlaneGeometry(1, 1);
  bandGeo.rotateX(-Math.PI / 2);
  const kronenGeo = erstelleKronenGeometrie();
  const kronenMat = new THREE.MeshLambertMaterial({color: FARBE_GOLD, emissive: 0x3a2c08});
  const geruestGeo = erstelleGeruestGeometrie();
  const geruestMat = new THREE.MeshLambertMaterial({color: FARBE_GERUEST});
  const bauAtlas: LabelAtlas | null = erstelleTextAtlas(BAU_TEXTE, 22);
  // v5.0: Flaggenmasten (weißer Mast, goldene Kugel), Fahnentuch und weiße Truppenplatten.
  const mastGeo = new THREE.CylinderGeometry(0.055, 0.08, 1, 6);
  mastGeo.translate(0, 0.5, 0);
  const mastMat = new THREE.MeshLambertMaterial({color: 0xf1ede2});
  const kugelGeo = new THREE.SphereGeometry(0.12, 6, 4);
  const kugelMat = new THREE.MeshLambertMaterial({color: FARBE_GOLD, emissive: 0x3a2c08});
  const platteGeo = new THREE.BoxGeometry(1, 1, 1);
  platteGeo.translate(0, 0.5, 0);
  const platteMat = new THREE.MeshLambertMaterial({color: 0xfcfbf6});
  const plattenRandMat = new THREE.MeshLambertMaterial({color: 0xc4ccd6});
  let flaggenAtlas: FlaggenAtlas | null = null;
  let fahnenTuchMat: THREE.MeshBasicMaterial | null = null;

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
  let figurenMesh: THREE.InstancedMesh | null = null;
  let figurRandMesh: THREE.InstancedMesh | null = null;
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
    flaggenAtlas?.entfernen();
    fahnenTuchMat?.dispose();
    flaggenAtlas = null;
    fahnenTuchMat = null;
    labelAtlas = null;
    labelNetz = null;
    schildNetz = null;
    hausKoerperMesh = null;
    hausDaecherMesh = null;
    figurenMesh = null;
    figurRandMesh = null;
    figurenBandMesh = null;
    figurenAnzahl = 0;
    figurNahJetzt = [];
    figurNahAnzahl = 0;
    geruestMesh = null;
    geruestAnzahl = 0;
    lodNah = [];
    sichtJetzt = new Uint8Array(0);
    sichtbarAnzahl = 0;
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

  /** LOD (v4.1): Häuser nur im Laufmodus und nur für Städte im Umkreis LOD_NAH_M; sonst nur Turm und Flagge. */
  function lodAktualisieren(karteAktiv: boolean): void {
    if (!layout || !hausKoerperMesh || !hausDaecherMesh) return;
    const kamera = daten.kamera.position;
    const nah: boolean[] = [];
    let geaendert = false;
    for (let i = 0; i < layout.anker.length; i++) {
      const a = layout.anker[i];
      const mit = stadtMitHaeusern(karteAktiv, Math.hypot(a.x - kamera.x, a.z - kamera.z));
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

    // Türme und Turm-Zubehör: immer sichtbar (zwei Zeichenaufrufe für alle Städte).
    if (ortsLayout.turmKoerper.length > 0) {
      const mesh = instanzMesh(ortsLayout.turmKoerper, bodyMat, true, undefined, bodyGeo);
      mesh.name = 'stadtTurmKoerper';
      gruppe.add(mesh);
    }
    if (ortsLayout.turmDaecher.length > 0) {
      const mesh = instanzMesh(ortsLayout.turmDaecher, roofMat, true, undefined, roofGeo);
      mesh.name = 'stadtTurmDaecher';
      gruppe.add(mesh);
    }
    if (ortsLayout.fahnen.length > 0) {
      const mesh = new THREE.InstancedMesh(flagGeo, flagMat, ortsLayout.fahnen.length);
      mesh.name = 'stadtFlaggen';
      mesh.frustumCulled = false;
      for (let i = 0; i < ortsLayout.fahnen.length; i++) {
        const t = ortsLayout.fahnen[i];
        // Geometrie hängt links am Mast (x = 0), daher um die halbe Breite nach links versetzen.
        matrixSetzen(matrix, t.x - t.w / 2, t.y, t.z, t.w, t.h, 1);
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, farbeTemp.set(t.farbe));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      gruppe.add(mesh);
    }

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
        matrixSetzen(matrix, p.x, 0.015, p.z, p.w + 0.12, 0.06, p.d + 0.12);
        raender.setMatrixAt(i, matrix);
        matrixSetzen(matrix, p.x, 0.07, p.z, p.w, 0.1, p.d);
        platten.setMatrixAt(i, matrix);
      }
      raender.instanceMatrix.needsUpdate = true;
      platten.instanceMatrix.needsUpdate = true;
      gruppe.add(raender, platten);
    }

    // v5.0: Flaggenmasten mit goldener Kugel und Fahnentücher in echten Landesflaggen.
    if (ortsLayout.masten.length > 0) {
      const masten = new THREE.InstancedMesh(mastGeo, mastMat, ortsLayout.masten.length);
      masten.name = 'flaggenMasten';
      masten.frustumCulled = false;
      masten.castShadow = true;
      const kugeln = new THREE.InstancedMesh(kugelGeo, kugelMat, ortsLayout.masten.length);
      kugeln.name = 'flaggenKugeln';
      kugeln.frustumCulled = false;
      for (let i = 0; i < ortsLayout.masten.length; i++) {
        const m = ortsLayout.masten[i];
        matrixSetzen(matrix, m.x, 0.02, m.z, 1, m.h, 1);
        masten.setMatrixAt(i, matrix);
        matrixSetzen(matrix, m.x, m.h + 0.08, m.z, 1, 1, 1);
        kugeln.setMatrixAt(i, matrix);
      }
      masten.instanceMatrix.needsUpdate = true;
      kugeln.instanceMatrix.needsUpdate = true;
      gruppe.add(masten, kugeln);
    }
    if (ortsLayout.fahnenTuch.length > 0) {
      const landIds = [...new Set(ortsLayout.fahnenTuch.map((f) => String(f.landId).toLowerCase()))];
      flaggenAtlas = erstelleFlaggenAtlas(landIds);
      if (flaggenAtlas) {
        const tuchGeo = fahnenTuchGeometrie(ortsLayout.fahnenTuch, flaggenAtlas, ortsLayout.masten);
        fahnenTuchMat = new THREE.MeshBasicMaterial({map: flaggenAtlas.textur, side: THREE.DoubleSide});
        const tuch = new THREE.Mesh(tuchGeo, fahnenTuchMat);
        tuch.name = 'flaggenTuch';
        tuch.frustumCulled = false;
        gruppe.add(tuch);
      }
    }

    // Kronen der Hauptstädte (golden, auf dem Turm).
    if (ortsLayout.kronen.length > 0) {
      const mesh = new THREE.InstancedMesh(kronenGeo, kronenMat, ortsLayout.kronen.length);
      mesh.name = 'stadtKronen';
      mesh.frustumCulled = false;
      for (let i = 0; i < ortsLayout.kronen.length; i++) {
        const k = ortsLayout.kronen[i];
        matrixSetzen(matrix, k.x, k.y, k.z, 0.72, 0.36, 0.72);
        mesh.setMatrixAt(i, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      gruppe.add(mesh);
    }

    // Figuren-Paare der Truppen: EIN InstancedMesh für alle Städte, Farbe des Landes.
    figurenAnzahl = ortsLayout.figuren.length;
    if (figurenAnzahl > 0) {
      const mesh = new THREE.InstancedMesh(figurGeo, figurMat, figurenAnzahl);
      mesh.name = 'truppenFiguren';
      mesh.frustumCulled = false;
      for (let i = 0; i < figurenAnzahl; i++) {
        const f = ortsLayout.figuren[i];
        matrixSetzen(matrix, f.x, FIGUR_BODEN_Y, f.z, FIGUR_HOEHE_M, FIGUR_HOEHE_M, FIGUR_HOEHE_M);
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, farbeTemp.set(f.farbe));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = true;
      figurenMesh = mesh;
      gruppe.add(mesh);
    }
    // Heller Rand (Inverted Hull) und Farbklecks-Band fuer die Ferne: gleiche Figurenliste.
    if (figurenAnzahl > 0) {
      const rand = new THREE.InstancedMesh(figurGeo, figurRandMat, figurenAnzahl);
      rand.name = 'truppenFigurenRand';
      rand.frustumCulled = false;
      rand.count = 0;
      rand.visible = false;
      figurRandMesh = rand;
      gruppe.add(rand);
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

    if (ortsLayout.schatten.length > 0) {
      const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, ortsLayout.schatten.length);
      shadows.frustumCulled = false;
      shadows.renderOrder = 1;
      for (let i = 0; i < ortsLayout.schatten.length; i++) {
        const s = ortsLayout.schatten[i];
        matrixSetzen(matrix, s.x, 0.17, s.z, s.r, 1, s.r);
        shadows.setMatrixAt(i, matrix);
      }
      shadows.instanceMatrix.needsUpdate = true;
      gruppe.add(shadows);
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
  function figurenLodAktualisieren(karteAktiv: boolean): void {
    if (!layout || !figurenMesh || !figurRandMesh) {
      if (figurenMesh) figurenMesh.visible = false;
      if (figurRandMesh) figurRandMesh.visible = false;
      if (figurenBandMesh) figurenBandMesh.visible = false;
      return;
    }
    const kamera = daten.kamera.position;
    let geaendert = figurNahJetzt.length !== layout.figurStaedte.length;
    const neu: boolean[] = new Array(layout.figurStaedte.length);
    for (let i = 0; i < layout.figurStaedte.length; i++) {
      const f = layout.figurStaedte[i];
      const a = layout.anker[i];
      const nah = f.anzahl > 0 && figurenNah(karteAktiv, Math.hypot(a.x - kamera.x, a.z - kamera.z));
      neu[i] = nah;
      if (figurNahJetzt[i] !== nah) geaendert = true;
    }
    if (geaendert) {
      figurNahJetzt = neu;
      let k = 0;
      for (let i = 0; i < layout.figurStaedte.length; i++) {
        if (!neu[i]) continue;
        const f = layout.figurStaedte[i];
        for (let j = f.start; j < f.start + f.anzahl; j++) {
          const fi = layout.figuren[j];
          matrixSetzen(matrix, fi.x, FIGUR_BODEN_Y, fi.z, FIGUR_HOEHE_M, FIGUR_HOEHE_M, FIGUR_HOEHE_M);
          figurenMesh.setMatrixAt(k, matrix);
          figurenMesh.setColorAt(k, farbeTemp.set(fi.farbe));
          matrixSetzen(
            matrix,
            fi.x,
            FIGUR_BODEN_Y,
            fi.z,
            FIGUR_HOEHE_M * FIGUR_RAND_BREITE,
            FIGUR_HOEHE_M * FIGUR_RAND_HOEHE,
            FIGUR_HOEHE_M * FIGUR_RAND_BREITE,
          );
          figurRandMesh.setMatrixAt(k, matrix);
          k += 1;
        }
      }
      figurNahAnzahl = k;
      figurenMesh.count = k;
      figurRandMesh.count = k;
      figurenMesh.instanceMatrix.needsUpdate = true;
      figurRandMesh.instanceMatrix.needsUpdate = true;
      if (figurenMesh.instanceColor) figurenMesh.instanceColor.needsUpdate = true;
    }
    const nahSichtbar = !karteAktiv && figurNahAnzahl > 0;
    figurenMesh.visible = nahSichtbar;
    figurRandMesh.visible = nahSichtbar;
    if (figurenBandMesh) figurenBandMesh.visible = !karteAktiv && layout.figurenBand.length > 0;
  }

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
    const maxAnzahl = karteAktiv ? (nurHaupt ? 24 : LABEL_KARTE_MAX) : LABEL_MAX;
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
      if (!karteAktiv && p.abstand > LABEL_FUSS_ABSTAND) continue;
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
    if (karteAktiv && kandidatenTruppen.length > 0) {
      // Erst die Fassung mit Truppenzahl setzen; wer keinen Platz mehr findet, bekommt das normale Schild.
      const belegt: LabelFlaeche[] = [];
      const mit = waehleSichtbareLabels(kandidatenTruppen, flaeche, maxAnzahl, belegt, bevorzugt);
      const mitSet = new Set(mit);
      const rest = kandidaten.filter((k) => !mitSet.has(k.index));
      const ohne = waehleSichtbareLabels(rest, flaeche, maxAnzahl - mit.length, belegt, bevorzugt);
      auswahl = [...mit.map((index) => ({index, truppen: true})), ...ohne.map((index) => ({index, truppen: false}))];
    } else {
      auswahl = waehleSichtbareLabels(kandidaten, flaeche, maxAnzahl, undefined, bevorzugt).map((index) => ({index, truppen: false}));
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

    // Bodenring leuchtet gold, wenn der Avatar näher als 4 m an einer Stadt steht.
    const avatar = karteAktiv ? null : daten.avatarPosition?.();
    if (avatar) {
      let bester: {pos: {x: number; z: number}; radius: number; dist: number} | null = null;
      for (const stadt of layout.staedte) {
        const pos = lonLatZuWelt(stadt.lon, stadt.lat);
        const kartenStadt = kartenStadtIndex.get(stadt.id);
        const capital = stadt.capital ?? kartenStadt?.capital ?? false;
        const dist = Math.hypot(pos.x - avatar.x, pos.z - avatar.z);
        if (dist <= 4 && (!bester || dist < bester.dist)) {
          bester = {pos, radius: capital ? 2.55 : 2.1, dist};
        }
      }
      if (bester) {
        glow.position.set(bester.pos.x, 0.09, bester.pos.z);
        glow.scale.set(bester.radius, 1, bester.radius);
        glow.visible = true;
      } else {
        glow.visible = false;
      }
    } else {
      glow.visible = false;
    }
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
    for (const geo of [discGeo, ringGeo, bodyGeo, roofGeo, flagGeo, shadowGeo, glowGeo, figurGeo, bandGeo, kronenGeo, geruestGeo, mastGeo, kugelGeo, platteGeo]) geo.dispose();
    for (const mat of [discMat, ringMat, goldMat, bodyMat, roofMat, flagMat, shadowMat, glowMat, figurMat, figurRandMat, kronenMat, geruestMat, mastMat, kugelMat, platteMat, plattenRandMat]) mat.dispose();
    bauAtlas?.entfernen();
  }

  aktualisiere(daten.staedte);
  beschriftungAktualisieren();
  labelBild = requestAnimationFrame(schleife);

  return {
    aktualisiere,
    treffer(x: number, y: number, breite: number, hoehe: number, kamera: THREE.Camera): string | null {
      return staedteTreffer(layout?.staedte ?? [], x, y, breite, hoehe, kamera, LABEL_TREFFER_PX);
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
