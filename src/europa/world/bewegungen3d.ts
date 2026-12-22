// 3D-Ebene fuer laufende Truppenbewegungen (v4.2): je Bewegung marschiert eine kleine
// Figurengruppe (2 x 2) stetig auf der Linie. Resttage aus game/bewegungen.ts bleiben die
// Wahrheit; die Position wird je Bild aus Resttagen und Tagesanteil (ein Tag = 20 s) gerechnet.
// Figuren mit hellem Rand; ab FIGUR_LOD_NAH_M (40 m) nur noch ein billiges Farbklecks-Band.
// Alles in InstancedMeshes (ein Zeichnenaufruf je Typ), hoechstens 60 Bewegungen.
import * as THREE from 'three';
import type {BewegungEintrag} from '../game/bewegungen';
import {baueBewegungsStrecken, type BewegungsStadt, type BewegungsStrecke} from '../map/bewegungen';
import {lonLatZuWelt} from './welt';
import {erstelleFigurGeometrie} from './figuren';
import {
  BEWEGUNG_FIGUREN,
  FIGUR_BODEN_Y,
  FIGUR_HOEHE_M,
  FIGUR_LOD_NAH_M,
  FIGUR_RAND_BREITE,
  FIGUR_RAND_HOEHE,
  bewegungGruppenVersatz,
  bewegungsFortschritt,
  figurenFarbe,
} from './staedteTruppen';

export const MAX_BEWEGUNGEN_3D = 60;
/** Groesse des Farbklecks-Bands einer marschierenden Gruppe (Meter: Breite, Tiefe). */
export const BEWEGUNG_KLECKS_BREITE = 0.5;
export const BEWEGUNG_KLECKS_TIEFE = 0.34;

export interface BewegungsEbene {
  gruppe: THREE.Group;
  /** Zeichnet die uebergebenen Bewegungen neu (max. 60, neueste zuerst behalten). */
  aktualisiere(eintraege: readonly BewegungEintrag[], staedte: Readonly<Record<string, BewegungsStadt>>): void;
  /** Anzahl der gerade gezeichneten Bewegungen. */
  anzahl(): number;
  /** Anzahl der Figuren, die gerade auf dem Brett marschieren (0 = alle als Farbklecks). */
  figuren(): number;
  entsorge(): void;
}

/** Waehlt die neuesten 60 Bewegungen aus (aelteste zuerst weg). */
export function waehleBewegungen(eintraege: readonly BewegungEintrag[], max = MAX_BEWEGUNGEN_3D): BewegungEintrag[] {
  const sortiert = [...eintraege].sort((a, b) => {
    if (a.startTag !== b.startTag) return b.startTag - a.startTag;
    return a.id.localeCompare(b.id);
  });
  return sortiert.slice(0, Math.max(0, max));
}

export function erstelleBewegungsEbene(opt: {kamera?: THREE.Camera; tagesAnteil?: () => number} = {}): BewegungsEbene {
  const gruppe = new THREE.Group();
  gruppe.name = 'bewegungen';
  const material = new THREE.MeshLambertMaterial({color: 0xffffff});
  const randMaterial = new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.BackSide});
  const klecksMaterial = new THREE.MeshBasicMaterial({color: 0xffffff});
  const geometrie = erstelleFigurGeometrie();
  const klecksGeo = new THREE.PlaneGeometry(1, 1);
  klecksGeo.rotateX(-Math.PI / 2);
  const kapazitaet = MAX_BEWEGUNGEN_3D * BEWEGUNG_FIGUREN;
  const mesh = new THREE.InstancedMesh(geometrie, material, kapazitaet);
  mesh.name = 'bewegungsFiguren';
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  const randMesh = new THREE.InstancedMesh(geometrie, randMaterial, kapazitaet);
  randMesh.name = 'bewegungsFigurenRand';
  randMesh.count = 0;
  randMesh.visible = false;
  randMesh.frustumCulled = false;
  randMesh.renderOrder = 3;
  const klecksMesh = new THREE.InstancedMesh(klecksGeo, klecksMaterial, MAX_BEWEGUNGEN_3D);
  klecksMesh.name = 'bewegungsKlecks';
  klecksMesh.count = 0;
  klecksMesh.visible = false;
  klecksMesh.frustumCulled = false;
  klecksMesh.renderOrder = 3;
  gruppe.add(mesh, randMesh, klecksMesh);

  const matrix = new THREE.Matrix4();
  const farbe = new THREE.Color();
  const versatz = bewegungGruppenVersatz();
  let strecken: BewegungsStrecke[] = [];
  let gezeichnet = 0;
  let figurAnzahl = 0;
  let klecksAnzahl = 0;
  let bild = 0;
  let aktiv = true;

  /** Setzt alle Gruppen auf den Stand zum Tagesanteil (0 = Tag beginnt, 1 = Tag ist um). */
  const schreibe = (anteil: number): void => {
    let fi = 0;
    let ki = 0;
    const kamera = opt.kamera?.position;
    for (const strecke of strecken) {
      const f = bewegungsFortschritt(strecke.resttage, strecke.gesamtTage, anteil);
      const lon = strecke.von.lon + (strecke.nach.lon - strecke.von.lon) * f;
      const lat = strecke.von.lat + (strecke.nach.lat - strecke.von.lat) * f;
      const p = lonLatZuWelt(lon, lat);
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      farbe.set(figurenFarbe(strecke.farbe));
      const abstand = kamera ? Math.hypot(p.x - kamera.x, p.z - kamera.z) : 0;
      if (abstand > FIGUR_LOD_NAH_M) {
        // Weit weg: nur ein flaches Farbklecks-Band (2 Dreiecke).
        if (ki < klecksMesh.instanceMatrix.count) {
          matrix.makeScale(BEWEGUNG_KLECKS_BREITE, 1, BEWEGUNG_KLECKS_TIEFE);
          matrix.setPosition(p.x, FIGUR_BODEN_Y + 0.01, p.z);
          klecksMesh.setMatrixAt(ki, matrix);
          klecksMesh.setColorAt(ki, farbe);
          ki += 1;
        }
        continue;
      }
      for (const v of versatz) {
        if (fi >= mesh.instanceMatrix.count) break;
        matrix.makeScale(FIGUR_HOEHE_M, FIGUR_HOEHE_M, FIGUR_HOEHE_M);
        matrix.setPosition(p.x + v.dx, FIGUR_BODEN_Y, p.z + v.dz);
        mesh.setMatrixAt(fi, matrix);
        mesh.setColorAt(fi, farbe);
        matrix.makeScale(FIGUR_HOEHE_M * FIGUR_RAND_BREITE, FIGUR_HOEHE_M * FIGUR_RAND_HOEHE, FIGUR_HOEHE_M * FIGUR_RAND_BREITE);
        matrix.setPosition(p.x + v.dx, FIGUR_BODEN_Y, p.z + v.dz);
        randMesh.setMatrixAt(fi, matrix);
        fi += 1;
      }
    }
    figurAnzahl = fi;
    klecksAnzahl = ki;
    mesh.count = fi;
    randMesh.count = fi;
    klecksMesh.count = ki;
    mesh.visible = fi > 0;
    randMesh.visible = fi > 0;
    klecksMesh.visible = ki > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    randMesh.instanceMatrix.needsUpdate = true;
    klecksMesh.instanceMatrix.needsUpdate = true;
    if (klecksMesh.instanceColor) klecksMesh.instanceColor.needsUpdate = true;
  };

  const aktuellerAnteil = (): number => {
    const a = opt.tagesAnteil?.() ?? 0;
    return Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 0;
  };

  /**
   * Jedes Bild: Gruppe stetig weiterbewegen, solange sie sichtbar ist (nicht in der Karte).
   * v4.3: Die Spieluhr wird in jedem Bild nachgezogen (auch in der Karte/Pause), damit sie
   * Pausen sauber erkennt und ueber den Tageswechsel hinweg nahtlos weiterlaeuft.
   */
  const schleife = (): void => {
    if (!aktiv) return;
    bild = requestAnimationFrame(schleife);
    const anteil = aktuellerAnteil();
    if (!gruppe.visible || strecken.length === 0) return;
    schreibe(anteil);
  };

  const aktualisiere = (eintraege: readonly BewegungEintrag[], staedte: Readonly<Record<string, BewegungsStadt>>): void => {
    const auswahl = waehleBewegungen(eintraege);
    strecken = baueBewegungsStrecken(auswahl, staedte);
    gezeichnet = strecken.length;
    schreibe(aktuellerAnteil());
  };

  bild = requestAnimationFrame(schleife);

  return {
    gruppe,
    aktualisiere,
    anzahl(): number {
      return gezeichnet;
    },
    figuren(): number {
      return figurAnzahl;
    },
    entsorge(): void {
      aktiv = false;
      cancelAnimationFrame(bild);
      geometrie.dispose();
      klecksGeo.dispose();
      material.dispose();
      randMaterial.dispose();
      klecksMaterial.dispose();
      gruppe.remove(mesh, randMesh, klecksMesh);
    },
  };
}
