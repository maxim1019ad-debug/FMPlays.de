// 3D-Ebene fuer laufende Truppenbewegungen: flache Streifen knapp ueber dem Boden,
// ein Punkt je Bewegung auf der Linie, hoechstens 60 gleichzeitig (aelteste zuerst weg).
// Alles in einer Geometrie/einem Mesh, Neuaufbau nur wenn sich die Lage aendert.
import * as THREE from 'three';
import type {BewegungEintrag} from '../game/bewegungen';
import {baueBewegungsStrecken, type BewegungsStadt} from '../map/bewegungen';
import {lonLatZuWelt} from './welt';

export const MAX_BEWEGUNGEN_3D = 60;

const STRIP_HOEHE = 0.16;
const PUNKT_HOEHE = 0.22;
const STRIP_HALBBREITE = 0.34;
const PUNKT_RADIUS = 0.62;
const STRICH_LAENGE = 2.4;
const LUECKE_LAENGE = 1.8;

export interface BewegungsEbene {
  gruppe: THREE.Group;
  /** Zeichnet die uebergebenen Bewegungen neu (max. 60, neueste zuerst behalten). */
  aktualisiere(eintraege: readonly BewegungEintrag[], staedte: Readonly<Record<string, BewegungsStadt>>): void;
  /** Anzahl der gerade gezeichneten Bewegungen. */
  anzahl(): number;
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
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  let geometrie: THREE.BufferGeometry | null = null;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.visible = false;
  gruppe.add(mesh);
  const farbe = new THREE.Color();
  let gezeichnet = 0;

  const aktualisiere = (eintraege: readonly BewegungEintrag[], staedte: Readonly<Record<string, BewegungsStadt>>): void => {
    const auswahl = waehleBewegungen(eintraege);
    const strecken = baueBewegungsStrecken(auswahl, staedte);
    const positionen: number[] = [];
    const farben: number[] = [];

    const quad = (
      ax: number,
      az: number,
      bx: number,
      bz: number,
      px: number,
      pz: number,
      halfW: number,
      y: number,
      c: THREE.Color,
    ): void => {
      const ax1 = ax + px * halfW;
      const az1 = az + pz * halfW;
      const ax2 = ax - px * halfW;
      const az2 = az - pz * halfW;
      const bx1 = bx + px * halfW;
      const bz1 = bz + pz * halfW;
      const bx2 = bx - px * halfW;
      const bz2 = bz - pz * halfW;
      positionen.push(ax1, y, az1, bx1, y, bz1, bx2, y, bz2, ax1, y, az1, bx2, y, bz2, ax2, y, az2);
      for (let i = 0; i < 6; i++) farben.push(c.r, c.g, c.b);
    };

    const kreis = (cx: number, cz: number, r: number, y: number, c: THREE.Color): void => {
      const segmente = 8;
      for (let i = 0; i < segmente; i++) {
        const a0 = (i / segmente) * Math.PI * 2;
        const a1 = ((i + 1) / segmente) * Math.PI * 2;
        positionen.push(cx, y, cz, cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r, cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r);
        for (let k = 0; k < 3; k++) farben.push(c.r, c.g, c.b);
      }
    };

    for (const strecke of strecken) {
      const a = lonLatZuWelt(strecke.von.lon, strecke.von.lat);
      const b = lonLatZuWelt(strecke.nach.lon, strecke.nach.lat);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const laenge = Math.hypot(dx, dz);
      if (laenge < 0.05) continue;
      const ux = dx / laenge;
      const uz = dz / laenge;
      // Senkrechte in der Bodenebene (x/z).
      const px = -uz;
      const pz = ux;
      farbe.set(strecke.farbe);

      if (strecke.gestrichelt) {
        const schritt = STRICH_LAENGE + LUECKE_LAENGE;
        for (let s = 0; s < laenge; s += schritt) {
          const e = Math.min(laenge, s + STRICH_LAENGE);
          quad(a.x + ux * s, a.z + uz * s, a.x + ux * e, a.z + uz * e, px, pz, STRIP_HALBBREITE, STRIP_HOEHE, farbe);
        }
      } else {
        quad(a.x, a.z, b.x, b.z, px, pz, STRIP_HALBBREITE, STRIP_HOEHE, farbe);
      }

      const t = laenge * strecke.fortschritt;
      kreis(a.x + ux * t, a.z + uz * t, PUNKT_RADIUS, PUNKT_HOEHE, farbe);
      gezeichnet += 1;
    }

    if (geometrie) geometrie.dispose();
    geometrie = new THREE.BufferGeometry();
    geometrie.setAttribute('position', new THREE.Float32BufferAttribute(positionen, 3));
    geometrie.setAttribute('color', new THREE.Float32BufferAttribute(farben, 3));
    mesh.geometry = geometrie;
    mesh.visible = positionen.length > 0;
  };

  return {
    gruppe,
    aktualisiere,
    anzahl(): number {
      return gezeichnet;
    },
    entsorge(): void {
      if (geometrie) geometrie.dispose();
      mesh.geometry.dispose();
      material.dispose();
      gruppe.remove(mesh);
    },
  };
}
