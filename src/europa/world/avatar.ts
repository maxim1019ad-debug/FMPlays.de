// Blockfigur für die 3D-Laufwelt von "Europa-Krone": 2,3 m hoch, 1,1 m breit,
// Körperfarbe = eigenes Land, dunkle Hose, goldene Krone mit 4 Zacken.
// v5.5: deutlich größer (Maßstab 1,5 = 3,45 m sichtbar), damit sie wie im Vorbild wirkt.
// Arme und Beine schwingen beim Laufen.
import * as THREE from 'three';
import {DREH_TEMPO} from './bewegung';
import {pruefeFarbe, STANDARD_LANDFARBE} from './welt';

const HAUT_FARBE = '#f0c18f';
const KRONEN_FARBE = '#ffd700';
const HOSEN_FARBE = '#1e242c';
/** Sichtbare Größe der Figur: 2,3 m × 1,5 = 3,45 m (v5.5: klar größer als die Kapsel). */
export const FIGUR_MASSSTAB = 1.5;
/** Sichtbare Höhe der Figur in Metern (für Bildanteil und Kamera). */
export const FIGUR_SICHTBAR_HOEHE = 2.3 * FIGUR_MASSSTAB;

interface Glied {
  gruppe: THREE.Group;
  ruhe: number;
}

export class Avatar {
  /** Außenpunkt: Position in der Welt und Blickrichtung. */
  readonly gruppe = new THREE.Group();
  /** Innenpunkt für das leichte Wippen beim Laufen. */
  private readonly innen = new THREE.Group();
  private readonly koerperMat: THREE.MeshLambertMaterial;
  private readonly armMat: THREE.MeshLambertMaterial;
  private readonly beinMat: THREE.MeshLambertMaterial;
  private readonly arme: Glied[] = [];
  private readonly beine: Glied[] = [];
  private phase = 0;
  private blickYaw = 0;

  constructor(farbe: string) {
    this.gruppe.add(this.innen);
    this.innen.scale.setScalar(FIGUR_MASSSTAB);
    const landFarbe = pruefeFarbe(farbe, STANDARD_LANDFARBE);
    this.koerperMat = new THREE.MeshLambertMaterial({color: new THREE.Color(landFarbe)});
    this.armMat = new THREE.MeshLambertMaterial({color: new THREE.Color(landFarbe)});
    this.beinMat = new THREE.MeshLambertMaterial({color: new THREE.Color(HOSEN_FARBE)});
    const hautMat = new THREE.MeshLambertMaterial({color: new THREE.Color(HAUT_FARBE)});
    const kronenMat = new THREE.MeshLambertMaterial({color: new THREE.Color(KRONEN_FARBE), emissive: new THREE.Color('#4a3600')});
    const schuhMat = new THREE.MeshLambertMaterial({color: new THREE.Color('#141920')});

    // Maße in Metern. Gesamthöhe: 0,95 Beine + 0,78 Körper + 0,57 Kopf = 2,30.
    // Breite: 0,64 Körper + 2 × 0,23 Arme = 1,10.
    const beinH = 0.95;
    const beinB = 0.3;
    const beinT = 0.34;
    const koerperH = 0.78;
    const koerperB = 0.64;
    const koerperT = 0.34;
    const armH = 0.8;
    const armB = 0.23;
    const armT = 0.3;
    const kopfB = 0.57;

    const box = (b: number, h: number, t: number, mat: THREE.Material, yMitte: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b, h, t), mat);
      mesh.position.y = yMitte;
      mesh.castShadow = true;
      return mesh;
    };

    // Beine: Drehpunkt an der Hüfte (y = 0,95), Box hängt darunter.
    for (const seite of [-1, 1]) {
      const gelenk = new THREE.Group();
      gelenk.position.set(seite * (beinB / 2 + 0.01), beinH, 0);
      gelenk.add(box(beinB, beinH, beinT, this.beinMat, -beinH / 2));
      const schuh = box(beinB + 0.02, 0.12, beinT + 0.08, schuhMat, -beinH + 0.06);
      schuh.position.z = 0.03;
      gelenk.add(schuh);
      this.innen.add(gelenk);
      this.beine.push({gruppe: gelenk, ruhe: 0});
    }

    // Körper.
    const koerper = box(koerperB, koerperH, koerperT, this.koerperMat, beinH + koerperH / 2);
    this.innen.add(koerper);

    // Arme: Drehpunkt an der Schulter (y = 0,95 + 0,78), Box hängt darunter.
    for (const seite of [-1, 1]) {
      const gelenk = new THREE.Group();
      gelenk.position.set(seite * (koerperB / 2 + armB / 2 + 0.005), beinH + koerperH, 0);
      gelenk.add(box(armB, armH, armT, this.armMat, -armH / 2 + 0.02));
      gelenk.add(box(armB - 0.02, 0.14, armT - 0.02, hautMat, -armH + 0.09));
      this.innen.add(gelenk);
      this.arme.push({gruppe: gelenk, ruhe: 0});
    }

    // Kopf.
    this.innen.add(box(kopfB, kopfB, kopfB, hautMat, beinH + koerperH + kopfB / 2));

    // Krone: goldener Ring, 0,48 m breit, mit 4 Zacken.
    const krone = new THREE.Group();
    krone.position.y = beinH + koerperH + kopfB;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.15, 8), kronenMat);
    ring.position.y = 0.075;
    ring.castShadow = true;
    krone.add(ring);
    for (let i = 0; i < 4; i++) {
      const winkel = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const zacke = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 4), kronenMat);
      zacke.position.set(Math.cos(winkel) * 0.18, 0.24, Math.sin(winkel) * 0.18);
      zacke.castShadow = true;
      krone.add(zacke);
    }
    this.innen.add(krone);
  }

  /** Setzt die Blickrichtung sofort (z. B. beim Start). */
  setzeBlick(yaw: number): void {
    this.blickYaw = yaw;
    this.gruppe.rotation.y = yaw;
  }

  /** Setzt die Farbe von Körper und Armen (Krone bleibt gold). */
  setzeFarbe(farbe: string): void {
    const farbeOk = pruefeFarbe(farbe, STANDARD_LANDFARBE);
    this.koerperMat.color.set(farbeOk);
    this.armMat.color.set(farbeOk);
  }

  /**
   * Aktualisiert Lauf-Animation und Blickrichtung.
   * @param dt Sekunden seit dem letzten Bild
   * @param laeuft Figur bewegt sich gerade
   * @param amBoden Figur steht auf dem Boden
   * @param blickYaw Ziel-Blickrichtung (Bogenmaß) oder null
   */
  aktualisiere(dt: number, laeuft: boolean, amBoden: boolean, blickYaw: number | null): void {
    const dtS = Math.min(0.05, Math.max(0, dt));
    if (blickYaw !== null) {
      // Kürzesten Weg drehen, höchstens DREH_TEMPO (10 rad/s).
      let diff = blickYaw - this.blickYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxSchritt = DREH_TEMPO * dtS;
      if (Math.abs(diff) <= maxSchritt) this.blickYaw = blickYaw;
      else this.blickYaw += Math.sign(diff) * maxSchritt;
    }
    this.gruppe.rotation.y = this.blickYaw;

    if (laeuft && amBoden) {
      // Schrittfrequenz bei 5,4 m/s: etwa 2,5 Schritte pro Sekunde.
      this.phase += dtS * 8.5;
    } else {
      // In der Luft oder im Stand sanft in die Ruhehaltung zurück.
      this.phase = 0;
    }

    const schwung = laeuft && amBoden ? Math.sin(this.phase) * 0.78 : 0;
    const luft = !amBoden ? 0.4 : 0;

    // Beine: links vor, rechts zurück (und umgekehrt).
    this.setzeGlied(this.beine[0], schwung, dtS);
    this.setzeGlied(this.beine[1], -schwung, dtS);
    // Arme schwingen gegenläufig zu den Beinen; in der Luft leicht nach oben.
    this.setzeGlied(this.arme[0], -schwung - luft, dtS);
    this.setzeGlied(this.arme[1], schwung - luft, dtS);

    // Leichtes Wippen beim Laufen.
    const wippen = laeuft && amBoden ? Math.abs(Math.sin(this.phase)) * 0.055 : 0;
    this.innen.position.y = wippen;
  }

  private setzeGlied(glied: Glied, ziel: number, dt: number): void {
    glied.ruhe += (ziel - glied.ruhe) * Math.min(1, dt * 16);
    glied.gruppe.rotation.x = glied.ruhe;
  }

  /** Nur für Aufräumarbeiten. */
  entsorge(): void {
    this.gruppe.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    });
  }
}
