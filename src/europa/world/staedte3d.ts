// Städte in der 3D-Laufwelt von "Europa-Krone" (v4.0): weiße Stadt-Punkte mit dunklem Rand
// (Hauptstädte mit Goldring), Häuser und Türme je Stadtstufe, Fahnen in Landesfarbe,
// weiche Blob-Schatten. Alle Stadtschilder liegen in EINEM Bildspeicher und werden als
// EIN Flächennetz gezeichnet (kein HTML); Treffer nur innerhalb 44 px um den weißen Punkt.
import * as THREE from 'three';
import {EUROPA_MAP} from '../lib/mapData';
import {lonLatZuWelt, punktAufBildschirm, staedteAnkerHoehe, staedteTreffer, type StadtAnzeige} from './staedteMathe';
import {FAHNE_SEGMENTE, fahneWelle, stadtBauteile, stadtHoehe} from './staedteBau';
import {
  LABEL_FUSS_ABSTAND,
  LABEL_KARTE_MAX,
  LABEL_MAX,
  LABEL_TREFFER_PX,
  erstelleLabelAtlas,
  erstelleLabelNetz,
  labelWichtigkeit,
  nurHauptstaedte,
  waehleSichtbareLabels,
  type LabelAtlas,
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
  entfernen(): void;
}

const FARBE_STADT = 0xf5f7fa;
const FARBE_RAND = 0x14181f;
const FARBE_GOLD = 0xf2c94c;
const FARBE_SCHATTEN = 0x000000;
const FARBE_GLOW = 0xffd700;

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

interface Layout {
  discMatrizen: THREE.Matrix4[];
  discRadien: {capital: boolean}[];
  ringMatrizen: THREE.Matrix4[];
  goldMatrizen: THREE.Matrix4[];
  koerper: BauteilInstanz[];
  daecher: BauteilInstanz[];
  fahnen: BauteilInstanz[];
  schatten: TurmSchatten[];
  staedte: StadtAnzeige[];
  anker: AnkerEintrag[];
}

const kartenStadtIndex = new Map(EUROPA_MAP.cities.map((c) => [c.id, c]));

/** Signatur aller sichtbaren Stadtmerkmale; aendert sie sich, wird die 3D-Anzeige neu gebaut. */
function stadtSignatur(daten: readonly StadtAnzeige[]): string {
  return daten
    .map((s) => `${s.id}|${s.name}|${s.farbe ?? ''}|${s.capital ? 1 : 0}|${s.stufe ?? ''}|${s.truppen ?? ''}|${s.einwohner}`)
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
  const koerper: BauteilInstanz[] = [];
  const daecher: BauteilInstanz[] = [];
  const fahnen: BauteilInstanz[] = [];
  const schatten: TurmSchatten[] = [];
  const anker: AnkerEintrag[] = [];

  for (const stadt of daten) {
    const pos = lonLatZuWelt(stadt.lon, stadt.lat);
    const kartenStadt = kartenStadtIndex.get(stadt.id);
    // Aktuelle Hauptstadt des Besitzers (im Spiel) bzw. Karten-Hauptstadt (freie Karte).
    const capital = stadt.capital ?? kartenStadt?.capital ?? false;
    const radius = capital ? 1.6 : 1.2;

    discMatrizen.push(matrixSetzen(new THREE.Matrix4(), pos.x, 0.08, pos.z, radius, 1, radius));
    discRadien.push({capital});
    // Dunkler Randring; bei Hauptstädten innen, Goldring außen.
    ringMatrizen.push(matrixSetzen(new THREE.Matrix4(), pos.x, 0.05, pos.z, capital ? 1.95 : 1.45, 1, capital ? 1.95 : 1.45));
    if (capital) {
      goldMatrizen.push(matrixSetzen(new THREE.Matrix4(), pos.x, 0.06, pos.z, 2.2, 1, 2.2));
    }

    for (const teil of stadtBauteile(stadt, capital, kartenStadtIndex.get(stadt.id)?.pop)) {
      const instanz: BauteilInstanz = {
        x: pos.x + teil.dx,
        y: teil.y + teil.h / 2,
        z: pos.z + teil.dz,
        w: teil.w,
        h: teil.h,
        d: teil.d,
        farbe: teil.farbe,
      };
      if (teil.art === 'koerper') {
        koerper.push(instanz);
        // Weicher dunkler Kreis unter hohen Türmen (weiche Schatten statt Schattenkarte).
        if (teil.y + teil.h >= 4) {
          schatten.push({x: instanz.x + 0.35, z: instanz.z - 0.25, r: Math.max(0.8, teil.w * 1.25)});
        }
      } else if (teil.art === 'dach') {
        daecher.push(instanz);
      } else {
        fahnen.push(instanz);
      }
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

  return {discMatrizen, discRadien, ringMatrizen, goldMatrizen, koerper, daecher, fahnen, schatten, staedte: daten, anker};
}

/**
 * Erstellt Stadt-Punkte, Gebäude, Türme, Fahnen, Schatten und das gemeinsame Schilder-Netz.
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
  // Fahne: dünne Fläche mit wenigen Abschnitten (2 x 5 Eckpunkte), Wellen nur über 10 Punkte.
  const flagGeo = new THREE.PlaneGeometry(1, 1, FAHNE_SEGMENTE, 1);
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

  let layout: Layout | null = null;
  let signatur = '';
  let aktiv = true;
  let labelBild = 0;
  let flagMesh: THREE.InstancedMesh | null = null;
  let labelAtlas: LabelAtlas | null = null;
  let labelNetz: LabelNetz | null = null;
  let labelLayer = new THREE.Group();
  labelLayer.name = 'stadtschilder';
  gruppe.add(labelLayer);
  let sichtbarAnzahl = 0;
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
    labelAtlas = null;
    labelNetz = null;
    sichtbarAnzahl = 0;
    flagMesh = null;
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
    return mesh;
  }

  function aufbauen(neueDaten: StadtAnzeige[]): void {
    bauteileEntfernen();
    layout = erstelleLayout(neueDaten);

    // Weiße Stadt-Punkte (flache Zylinder) in Besitzerfarbe.
    const discs = new THREE.InstancedMesh(discGeo, discMat, Math.max(1, layout.discMatrizen.length));
    discs.frustumCulled = false;
    discs.count = layout.discMatrizen.length;
    for (let i = 0; i < layout.discMatrizen.length; i++) discs.setMatrixAt(i, layout.discMatrizen[i]);
    for (let i = 0; i < layout.staedte.length; i++) {
      discs.setColorAt(i, farbeTemp.set(layout.staedte[i]?.farbe ?? '#f5f7fa'));
    }
    discs.instanceMatrix.needsUpdate = true;
    if (discs.instanceColor) discs.instanceColor.needsUpdate = true;
    gruppe.add(discs);

    const rings = new THREE.InstancedMesh(ringGeo, ringMat, Math.max(1, layout.ringMatrizen.length));
    rings.frustumCulled = false;
    rings.count = layout.ringMatrizen.length;
    for (let i = 0; i < layout.ringMatrizen.length; i++) rings.setMatrixAt(i, layout.ringMatrizen[i]);
    rings.instanceMatrix.needsUpdate = true;
    rings.renderOrder = -1;
    gruppe.add(rings);

    if (layout.goldMatrizen.length > 0) {
      const gold = new THREE.InstancedMesh(ringGeo, goldMat, layout.goldMatrizen.length);
      gold.frustumCulled = false;
      for (let i = 0; i < layout.goldMatrizen.length; i++) gold.setMatrixAt(i, layout.goldMatrizen[i]);
      gold.instanceMatrix.needsUpdate = true;
      gold.renderOrder = -1;
      gruppe.add(gold);
    }

    // Häuser/Türme, Dächer und Fahnen: je ein InstancedMesh (drei Zeichenaufrufe für alle Städte).
    if (layout.koerper.length > 0) gruppe.add(instanzMesh(layout.koerper, bodyMat, true, undefined, bodyGeo));
    if (layout.daecher.length > 0) gruppe.add(instanzMesh(layout.daecher, roofMat, true, undefined, roofGeo));
    if (layout.fahnen.length > 0) {
      const mesh = new THREE.InstancedMesh(flagGeo, flagMat, layout.fahnen.length);
      mesh.frustumCulled = false;
      for (let i = 0; i < layout.fahnen.length; i++) {
        const t = layout.fahnen[i];
        // Geometrie hängt links am Mast (x = 0), daher um die halbe Breite nach links versetzen.
        matrixSetzen(matrix, t.x - t.w / 2, t.y, t.z, t.w, t.h, 1);
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, farbeTemp.set(t.farbe));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      flagMesh = mesh;
      gruppe.add(mesh);
    }

    if (layout.schatten.length > 0) {
      const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, layout.schatten.length);
      shadows.frustumCulled = false;
      shadows.renderOrder = 1;
      for (let i = 0; i < layout.schatten.length; i++) {
        const s = layout.schatten[i];
        matrixSetzen(matrix, s.x, 0.17, s.z, s.r, 1, s.r);
        shadows.setMatrixAt(i, matrix);
      }
      shadows.instanceMatrix.needsUpdate = true;
      gruppe.add(shadows);
    }

    // Stadtschilder: EIN Bildspeicher (2048 x 1024) und EIN Flächennetz für alle Namen.
    labelAtlas = erstelleLabelAtlas(
      layout.staedte.map((s, i) => ({name: s.name, farbe: s.farbe ?? null, capital: layout?.anker[i]?.capital ?? false})),
    );
    if (labelAtlas) {
      const ankerPunkte = new Float32Array(layout.anker.length * 3);
      for (let i = 0; i < layout.anker.length; i++) {
        ankerPunkte[i * 3] = layout.anker[i].x;
        ankerPunkte[i * 3 + 1] = layout.anker[i].y;
        ankerPunkte[i * 3 + 2] = layout.anker[i].z;
      }
      labelNetz = erstelleLabelNetz(labelAtlas, ankerPunkte);
      const g = daten.groesse?.() ?? {w: Math.max(1, container.clientWidth || window.innerWidth || 800), h: Math.max(1, container.clientHeight || window.innerHeight || 600)};
      labelNetz.setzeAufloesung(g.w, g.h);
      labelLayer.add(labelNetz.mesh);
    }

    signatur = stadtSignatur(neueDaten);
  }

  const sichtJetzt = new Set<number>();

  function beschriftungAktualisieren(): void {
    if (!layout || !labelNetz) return;
    const g = daten.groesse?.() ?? {w: Math.max(1, container.clientWidth || window.innerWidth || 800), h: Math.max(1, container.clientHeight || window.innerHeight || 600)};
    const breite = g.w;
    const hoehe = g.h;
    labelNetz.setzeAufloesung(breite, hoehe);
    daten.kamera.updateMatrixWorld();
    const karteAktiv = daten.kartenAktiv?.() ?? false;
    const kartenZoom = daten.kartenZoom?.() ?? 1;
    const nurHaupt = nurHauptstaedte(karteAktiv, kartenZoom);
    const maxAnzahl = karteAktiv ? (nurHaupt ? 24 : LABEL_KARTE_MAX) : LABEL_MAX;
    const kandidaten: LabelKandidat[] = [];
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
    }
    // Rand für das HUD: oben die Pille, unten Ticker und Knöpfe, seitlich schmale Ränder.
    const flaeche = {links: 6, rechts: breite - 6, oben: 64, unten: hoehe - (karteAktiv ? 84 : 104)};
    const sichtbar = waehleSichtbareLabels(kandidaten, flaeche, maxAnzahl);
    let geaendert = false;
    const neu = new Set(sichtbar);
    for (let i = 0; i < layout.anker.length; i++) {
      const soll = neu.has(i);
      if (sichtJetzt.has(i) === soll && Math.abs(labelNetz.sicht[i * 4] - (soll ? 1 : 0)) < 0.5) continue;
      if (soll) sichtJetzt.add(i);
      else sichtJetzt.delete(i);
      labelNetz.setzeSicht(i, soll);
      geaendert = true;
    }
    if (geaendert) labelNetz.sichtUebertragen();
    sichtbarAnzahl = sichtbar.length;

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

  function fahnenBewegen(zeit: number): void {
    if (!flagMesh) return;
    const attr = flagGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      attr.setZ(i, fahneWelle(attr.getX(i), zeit));
    }
    attr.needsUpdate = true;
  }

  function schleife(): void {
    if (!aktiv) return;
    labelBild = requestAnimationFrame(schleife);
    try {
      fahnenBewegen(performance.now() / 1000);
      beschriftungAktualisieren();
    } catch {
      // Einzelne fehlerhafte Frames dürfen die Schleife nicht beenden.
    }
  }

  function aktualisiere(neueDaten: StadtAnzeige[]): void {
    const liste = Array.isArray(neueDaten) ? neueDaten : [];
    // Neu aufbauen, sobald sich Besitzerfarbe, Hauptstadt, Stufe, Truppen oder Name aendern.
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
    for (const geo of [discGeo, ringGeo, bodyGeo, roofGeo, flagGeo, shadowGeo, glowGeo]) geo.dispose();
    for (const mat of [discMat, ringMat, goldMat, bodyMat, roofMat, flagMat, shadowMat, glowMat]) mat.dispose();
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
    entfernen,
  };
}

// Hilfsfunktion für Tests/Erweiterungen: Anzahl der Hauptstädte im Layout.
export function istHauptstadtStadt(stadt: StadtAnzeige): boolean {
  return kartenStadtIndex.get(stadt.id)?.capital ?? false;
}
