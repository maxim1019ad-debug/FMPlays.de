// Klotzfigur für die 3D-Laufwelt von "Europa-Krone": Kopf, Körper, Arme, Beine aus Boxen,
// etwa 1,7 m hoch, mit Krone, in der Farbe des eigenen Landes. Arme und Beine schwingen beim Laufen.
import * as THREE from 'three';
import {pruefeFarbe, STANDARD_LANDFARBE} from './welt';

const HAUT_FARBE = '#f0c18f';
const KRONEN_FARBE = '#ffd23f';
const SCHUH_FARBE = '#2b2f38';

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
  private readonly beinMat: THREE.MeshLambertMaterial;
  private readonly arme: Glied[] = [];
  private readonly beine: Glied[] = [];
  private phase = 0;
  private blickYaw = 0;

  constructor(farbe: string) {
    this.gruppe.add(this.innen);
    this.koerperMat = new THREE.MeshLambertMaterial({color: new THREE.Color(pruefeFarbe(farbe, STANDARD_LANDFARBE))});
    this.beinMat = new THREE.MeshLambertMaterial({color: new THREE.Color(pruefeFarbe(farbe, STANDARD_LANDFARBE)).multiplyScalar(0.72)});
    const hautMat = new THREE.MeshLambertMaterial({color: new THREE.Color(HAUT_FARBE)});
    const kronenMat = new THREE.MeshLambertMaterial({color: new THREE.Color(KRONEN_FARBE), emissive: new THREE.Color('#3a2a00')});
    const schuhMat = new THREE.MeshLambertMaterial({color: new THREE.Color(SCHUH_FARBE)});

    // Maße in Metern. Gesamthöhe ohne Krone: 0,70 Beine + 0,60 Körper + 0,40 Kopf = 1,70.
    const beinH = 0.7;
    const beinB = 0.24;
    const beinT = 0.28;
    const koerperH = 0.6;
    const koerperB = 0.5;
    const koerperT = 0.28;
    const armH = 0.66;
    const armB = 0.18;
    const armT = 0.22;
    const kopfB = 0.4;

    const box = (b: number, h: number, t: number, mat: THREE.Material, yMitte: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b, h, t), mat);
      mesh.position.y = yMitte;
      return mesh;
    };

    // Beine: Drehpunkt an der Hüfte (y = 0,7), Box hängt darunter.
    for (const seite of [-1, 1]) {
      const gelenk = new THREE.Group();
      gelenk.position.set(seite * (beinB / 2 + 0.02), beinH, 0);
      gelenk.add(box(beinB, beinH, beinT, this.beinMat, -beinH / 2));
      const schuh = box(beinB + 0.02, 0.1, beinT + 0.08, schuhMat, -beinH + 0.05);
      schuh.position.z = 0.03;
      gelenk.add(schuh);
      this.innen.add(gelenk);
      this.beine.push({gruppe: gelenk, ruhe: 0});
    }

    // Körper.
    const koerper = box(koerperB, koerperH, koerperT, this.koerperMat, beinH + koerperH / 2);
    this.innen.add(koerper);

    // Arme: Drehpunkt an der Schulter (y = 1,3), Box hängt darunter.
    for (const seite of [-1, 1]) {
      const gelenk = new THREE.Group();
      gelenk.position.set(seite * (koerperB / 2 + armB / 2 + 0.01), beinH + koerperH - 0.02, 0);
      gelenk.add(box(armB, armH, armT, this.koerperMat, -armH / 2 + 0.04));
      // Hand in Hautfarbe.
      gelenk.add(box(armB - 0.02, 0.12, armT - 0.02, hautMat, -armH + 0.1));
      this.innen.add(gelenk);
      this.arme.push({gruppe: gelenk, ruhe: 0});
    }

    // Kopf.
    const kopf = box(kopfB, kopfB, kopfB, hautMat, beinH + koerperH + kopfB / 2);
    this.innen.add(kopf);

    // Krone: goldener Ring mit Zacken.
    const krone = new THREE.Group();
    krone.position.y = beinH + koerperH + kopfB;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.12, 8), kronenMat);
    ring.position.y = 0.06;
    krone.add(ring);
    for (let i = 0; i < 5; i++) {
      const winkel = (i / 5) * Math.PI * 2;
      const zacke = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 4), kronenMat);
      zacke.position.set(Math.cos(winkel) * 0.155, 0.17, Math.sin(winkel) * 0.155);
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
    this.beinMat.color.set(farbeOk).multiplyScalar(0.72);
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
      // Kürzesten Weg drehen.
      let diff = blickYaw - this.blickYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.blickYaw += diff * Math.min(1, dtS * 14);
    }
    this.gruppe.rotation.y = this.blickYaw;

    if (laeuft && amBoden) {
      // Schrittfrequenz: etwa zwei Schritte pro Sekunde bei 4,5 m/s.
      this.phase += dtS * 11;
    } else {
      // In der Luft oder im Stand sanft in die Ruhehaltung zurück.
      this.phase = 0;
    }

    const schwung = laeuft && amBoden ? Math.sin(this.phase) * 0.75 : 0;
    const luft = !amBoden ? 0.35 : 0;
    const ziel = laeuft && amBoden ? 0 : 0;

    // Beine: links vor, rechts zurück (und umgekehrt).
    this.setzeGlied(this.beine[0], schwung + ziel, dtS);
    this.setzeGlied(this.beine[1], -schwung + ziel, dtS);
    // Arme schwingen gegenläufig zu den Beinen; in der Luft leicht nach oben.
    this.setzeGlied(this.arme[0], -schwung - luft, dtS);
    this.setzeGlied(this.arme[1], schwung - luft, dtS);

    // Leichtes Wippen beim Laufen.
    const wippen = laeuft && amBoden ? Math.abs(Math.sin(this.phase)) * 0.04 : 0;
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
