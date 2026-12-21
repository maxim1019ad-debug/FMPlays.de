// Städte in der 3D-Laufwelt von "Europa-Krone": Scheibchen auf dem Kartenboden,
// schwebende Schilder (Billboard) und eine testbare Antipp-Prüfung.
import * as THREE from 'three';
import {
  SCHEIBCHEN_Y,
  SCHILD_HOEHE,
  lonLatZuWelt,
  scheibchenDurchmesser,
  staedteTreffer,
  type StadtAnzeige,
} from './staedteMathe';
import {
  MAX_STAEDTE,
  erstelleSchildAtlas,
  erstelleSchildMaterial,
  type SchildAtlas,
} from './staedteSchilder';

export type {StadtAnzeige} from './staedteMathe';

export interface Staedte3d {
  aktualisiere(daten: StadtAnzeige[]): void;
  treffer(x: number, y: number, breite: number, hoehe: number, kamera: THREE.Camera): string | null;
  entfernen(): void;
}

const WEISS = new THREE.Color(0xffffff);
const FARB_PRUEFUNG = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function besitzerFarbe(farbe: string | null | undefined, ziel: THREE.Color): THREE.Color {
  ziel.copy(WEISS);
  if (typeof farbe !== 'string') return ziel;
  const wert = farbe.trim();
  if (FARB_PRUEFUNG.test(wert)) {
    ziel.set(wert);
  } else if (wert.length > 0) {
    // CSS-Farbname oder rgb()-Angabe: drei akzeptiert das; ungültige Werte bleiben Weiß.
    ziel.set(wert);
  }
  return ziel;
}

function signatur(stadt: StadtAnzeige): string {
  // Auch Besitzerfarbe und Stufe gehören dazu, damit das Schild bei Wechsel neu gezeichnet wird.
  return `${stadt.name}|${stadt.landId}|${stadt.truppen ?? ''}|${stadt.stufe ?? ''}|${stadt.farbe ?? ''}`;
}

/**
 * Erstellt Scheibchen und Schilder für die Städte.
 * Die Gruppe wird an `ziele[0]` gehängt (falls vorhanden). Der Boden liegt bei y = 0,
 * der Kartenmittelpunkt bei x = 0, z = 0 (siehe lonLatZuWelt).
 */
export function erstelleStaedte3d(daten: {
  staedte: StadtAnzeige[];
  kamera: THREE.Camera;
  ziele: THREE.Object3D[];
}): Staedte3d {
  const gruppe = new THREE.Group();
  gruppe.name = 'staedte3d';
  const ziel = daten.ziele.length > 0 ? daten.ziele[0] : null;
  ziel?.add(gruppe);

  let aktuell: StadtAnzeige[] = [];
  let signaturen: string[] = [];
  let kapazitaet = 0;
  let scheibchen: THREE.InstancedMesh | null = null;
  let schildMesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> | null = null;
  let schildGeometrie: THREE.InstancedBufferGeometry | null = null;
  let schildMaterial: THREE.ShaderMaterial | null = null;
  let atlas: SchildAtlas | null = null;
  let iCenter: THREE.InstancedBufferAttribute | null = null;
  let iUv: THREE.InstancedBufferAttribute | null = null;

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const skalierung = new THREE.Vector3();
  const farbe = new THREE.Color();

  function bauteileEntfernen(): void {
    if (scheibchen) {
      gruppe.remove(scheibchen);
      scheibchen.geometry.dispose();
      (scheibchen.material as THREE.Material).dispose();
      scheibchen.dispose();
      scheibchen = null;
    }
    if (schildMesh) {
      gruppe.remove(schildMesh);
    }
    if (schildGeometrie) {
      schildGeometrie.dispose();
      schildGeometrie = null;
    }
    if (schildMaterial) {
      schildMaterial.dispose();
      schildMaterial = null;
    }
    atlas?.entfernen();
    atlas = null;
    iCenter = null;
    iUv = null;
    schildMesh = null;
  }

  function aufbauen(anzahl: number): void {
    bauteileEntfernen();
    kapazitaet = Math.min(MAX_STAEDTE, Math.max(anzahl, 64));

    // Scheibchen: ein InstancedMesh, ein Material (weiß, pro Instanz eingefärbt).
    const scheibchenGeo = new THREE.CircleGeometry(1, 24);
    scheibchenGeo.rotateX(-Math.PI / 2);
    const scheibchenMat = new THREE.MeshBasicMaterial({color: 0xffffff, toneMapped: false});
    scheibchen = new THREE.InstancedMesh(scheibchenGeo, scheibchenMat, kapazitaet);
    scheibchen.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scheibchen.count = 0;
    scheibchen.frustumCulled = false;
    gruppe.add(scheibchen);

    // Schilder: ein InstancedBufferGeometry-Billboard mit gemeinsamer Atlas-Textur.
    atlas = erstelleSchildAtlas();
    schildMaterial = erstelleSchildMaterial(atlas);
    const basis = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = basis.index;
    geo.setAttribute('position', basis.getAttribute('position'));
    geo.setAttribute('uv', basis.getAttribute('uv'));
    basis.dispose();

    iCenter = new THREE.InstancedBufferAttribute(new Float32Array(kapazitaet * 3), 3);
    iCenter.setUsage(THREE.DynamicDrawUsage);
    iUv = new THREE.InstancedBufferAttribute(new Float32Array(kapazitaet * 2), 2);
    iUv.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iCenter', iCenter);
    geo.setAttribute('iUv', iUv);
    geo.instanceCount = 0;
    schildGeometrie = geo;
    schildMesh = new THREE.Mesh(geo, schildMaterial);
    schildMesh.frustumCulled = false;
    schildMesh.renderOrder = 10;
    gruppe.add(schildMesh);
  }

  function aktualisiere(neueDaten: StadtAnzeige[]): void {
    const liste = Array.isArray(neueDaten) ? neueDaten.slice(0, MAX_STAEDTE) : [];
    if (!scheibchen || !atlas || !iCenter || !iUv || liste.length > kapazitaet) {
      aufbauen(Math.max(liste.length, 64));
    }
    if (!scheibchen || !atlas || !iCenter || !iUv || !schildGeometrie) return;

    const anzahl = liste.length;
    let atlasGeaendert = false;
    const naechsteSignaturen: string[] = new Array(anzahl);

    for (let i = 0; i < anzahl; i++) {
      const stadt = liste[i];
      const pos = lonLatZuWelt(stadt.lon, stadt.lat);
      const radius = scheibchenDurchmesser(stadt.einwohner) / 2;

      position.set(pos.x, SCHEIBCHEN_Y, pos.z);
      skalierung.set(radius, 1, radius);
      matrix.compose(position, quaternion, skalierung);
      scheibchen.setMatrixAt(i, matrix);
      besitzerFarbe(stadt.farbe, farbe);
      scheibchen.setColorAt(i, farbe);

      // Schild: Position und Atlas-Zelle.
      iCenter.setXYZ(i, pos.x, SCHILD_HOEHE, pos.z);
      const [u, v] = atlas.uvUrsprung(i);
      iUv.setXY(i, u, v);

      const sig = signatur(stadt);
      naechsteSignaturen[i] = sig;
      if (signaturen[i] !== sig) {
        atlas.zeichne(i, stadt);
        atlasGeaendert = true;
      }
    }

    scheibchen.count = anzahl;
    scheibchen.instanceMatrix.needsUpdate = true;
    if (scheibchen.instanceColor) scheibchen.instanceColor.needsUpdate = true;
    schildGeometrie.instanceCount = anzahl;
    iCenter.needsUpdate = true;
    iUv.needsUpdate = true;
    if (atlasGeaendert) atlas.texturAktualisieren();

    aktuell = liste;
    signaturen = naechsteSignaturen;
  }

  function entfernen(): void {
    gruppe.removeFromParent();
    bauteileEntfernen();
    aktuell = [];
    signaturen = [];
    kapazitaet = 0;
  }

  aktualisiere(daten.staedte);

  return {
    aktualisiere,
    treffer(x: number, y: number, breite: number, hoehe: number, kamera: THREE.Camera): string | null {
      return staedteTreffer(aktuell, x, y, breite, hoehe, kamera);
    },
    entfernen,
  };
}
