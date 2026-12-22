// 3D-Ebene fuer laufende Truppenbewegungen (v4.1): statt flacher Streifen marschiert je
// Bewegung eine kleine Figurengruppe (2 x 2 Figuren) auf der Linie mit. Die Position kommt
// aus den Resttagen (baueBewegungsStrecken, game/bewegungen.ts bleibt die Wahrheit).
// Alles in EINEM InstancedMesh (ein Zeichnenaufruf fuer alle Gruppen), hoechstens 60 Bewegungen.
import * as THREE from 'three';
import type {BewegungEintrag} from '../game/bewegungen';
import {baueBewegungsStrecken, type BewegungsStadt} from '../map/bewegungen';
import {lonLatZuWelt} from './welt';
import {erstelleFigurGeometrie} from './figuren';
import {BEWEGUNG_FIGUREN, FIGUR_BODEN_Y, FIGUR_HOEHE_M, bewegungGruppenVersatz, figurenFarbe} from './staedteTruppen';

export const MAX_BEWEGUNGEN_3D = 60;
/** Hoehe des Marschgruppen-Mesh: eine Figur (Basis auf dem Boden). */
const FIGUR_SKALA = FIGUR_HOEHE_M;

export interface BewegungsEbene {
  gruppe: THREE.Group;
  /** Zeichnet die uebergebenen Bewegungen neu (max. 60, neueste zuerst behalten). */
  aktualisiere(eintraege: readonly BewegungEintrag[], staedte: Readonly<Record<string, BewegungsStadt>>): void;
  /** Anzahl der gerade gezeichneten Bewegungen. */
  anzahl(): number;
  /** Anzahl der Figuren, die gerade auf dem Brett marschieren. */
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

export function erstelleBewegungsEbene(): BewegungsEbene {
  const gruppe = new THREE.Group();
  gruppe.name = 'bewegungen';
  const material = new THREE.MeshLambertMaterial({color: 0xffffff});
  const geometrie = erstelleFigurGeometrie();
  const mesh = new THREE.InstancedMesh(geometrie, material, MAX_BEWEGUNGEN_3D * BEWEGUNG_FIGUREN);
  mesh.name = 'bewegungsFiguren';
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  gruppe.add(mesh);
  const matrix = new THREE.Matrix4();
  const farbe = new THREE.Color();
  const versatz = bewegungGruppenVersatz();
  let gezeichnet = 0;
  let figurAnzahl = 0;

  const aktualisiere = (eintraege: readonly BewegungEintrag[], staedte: Readonly<Record<string, BewegungsStadt>>): void => {
    const auswahl = waehleBewegungen(eintraege);
    const strecken = baueBewegungsStrecken(auswahl, staedte);
    let index = 0;
    for (const strecke of strecken) {
      const p = lonLatZuWelt(strecke.punkt.lon, strecke.punkt.lat);
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      farbe.set(figurenFarbe(strecke.farbe));
      for (const v of versatz) {
        if (index >= mesh.instanceMatrix.count) break;
        matrix.makeScale(FIGUR_SKALA, FIGUR_SKALA, FIGUR_SKALA);
        matrix.setPosition(p.x + v.dx, FIGUR_BODEN_Y, p.z + v.dz);
        mesh.setMatrixAt(index, matrix);
        mesh.setColorAt(index, farbe);
        index += 1;
      }
      gezeichnet += 1;
    }
    figurAnzahl = index;
    mesh.count = index;
    mesh.visible = index > 0;
    if (index > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };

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
      geometrie.dispose();
      material.dispose();
      gruppe.remove(mesh);
    },
  };
}
