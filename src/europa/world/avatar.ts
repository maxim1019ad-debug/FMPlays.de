// Blockfigur für die 3D-Laufwelt von "Europa-Krone": klotziger Block-Avatar mit
// echter Kleidung (v5.7): dunkle Jacke mit weißen Streifen, Hemd in Landesfarbe,
// dunkle Hose, Kopf mit Gesicht und schwarzen Haaren. Keine Krone mehr.
// Sichtbare Größe rund 3,4 m (Maßstab 1,5). Arme und Beine schwingen beim Laufen.
import * as THREE from 'three';
import {DREH_TEMPO} from './bewegung';
import {pruefeFarbe, STANDARD_LANDFARBE} from './welt';

const HAUT_FARBE = '#e8b98d';
const HAARE_FARBE = '#0e0f12';
const JACKE_FARBE = '#23262e';
const HOSE_FARBE = '#1c2233';
const SCHUH_FARBE = '#11141a';
const STREIFEN_FARBE = '#f4f6f9';
/** Sichtbare Größe der Figur: 2,3 m × 1,5 = 3,45 m (v4.0: klar größer als die Kapsel). */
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
  private readonly akzentMat: THREE.MeshLambertMaterial;
  private readonly arme: Glied[] = [];
  private readonly beine: Glied[] = [];
  private phase = 0;
  private blickYaw = 0;

  constructor(farbe: string) {
    this.gruppe.add(this.innen);
    this.innen.scale.setScalar(FIGUR_MASSSTAB);
    const landFarbe = pruefeFarbe(farbe, STANDARD_LANDFARBE);
    this.akzentMat = new THREE.MeshLambertMaterial({color: new THREE.Color(landFarbe)});
    const jackeMat = new THREE.MeshLambertMaterial({color: new THREE.Color(JACKE_FARBE)});
    const streifenMat = new THREE.MeshLambertMaterial({color: new THREE.Color(STREIFEN_FARBE)});
    const beinMat = new THREE.MeshLambertMaterial({color: new THREE.Color(HOSE_FARBE)});
    const schuhMat = new THREE.MeshLambertMaterial({color: new THREE.Color(SCHUH_FARBE)});
    const hautMat = new THREE.MeshLambertMaterial({color: new THREE.Color(HAUT_FARBE)});
    const haarMat = new THREE.MeshLambertMaterial({color: new THREE.Color(HAARE_FARBE)});
    const augeMat = new THREE.MeshLambertMaterial({color: new THREE.Color('#14161a')});
    const mundMat = new THREE.MeshLambertMaterial({color: new THREE.Color('#8a4b45')});

    // Maße in Metern. Gesamthöhe: 0,92 Beine + 0,78 Körper + 0,56 Kopf (+ Haare) ≈ 2,3 m.
    const beinH = 0.92;
    const beinB = 0.3;
    const beinT = 0.34;
    const koerperH = 0.78;
    const koerperB = 0.66;
    const koerperT = 0.36;
    const armH = 0.78;
    const armB = 0.22;
    const armT = 0.3;
    const kopfB = 0.56;
    const kopfMitte = beinH + koerperH + kopfB / 2;

    const box = (b: number, h: number, t: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b, h, t), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      return mesh;
    };

    // Hose und Schuhe: Drehpunkt an der Hüfte (y = beinH), Bein hängt darunter.
    for (const seite of [-1, 1]) {
      const gelenk = new THREE.Group();
      gelenk.position.set(seite * (beinB / 2 + 0.015), beinH, 0);
      gelenk.add(box(beinB, beinH, beinT, beinMat, 0, -beinH / 2, 0));
      gelenk.add(box(beinB + 0.03, 0.13, beinT + 0.09, schuhMat, 0, -beinH + 0.065, 0.035));
      this.innen.add(gelenk);
      this.beine.push({gruppe: gelenk, ruhe: 0});
    }

    // Körper: dunkle Jacke mit weißen Streifen, Hemd in Landesfarbe und Reißverschluss.
    const rumpfY = beinH + koerperH / 2;
    this.innen.add(box(koerperB, koerperH, koerperT, jackeMat, 0, rumpfY, 0));
    // Zwei weiße Streifen um den Körper (Brust und Bauch).
    this.innen.add(box(koerperB + 0.015, 0.075, koerperT + 0.015, streifenMat, 0, beinH + 0.56, 0));
    this.innen.add(box(koerperB + 0.015, 0.075, koerperT + 0.015, streifenMat, 0, beinH + 0.3, 0));
    // Hemd in Landesfarbe auf der Brust und weißer Reißverschluss.
    this.innen.add(box(0.26, 0.2, 0.02, this.akzentMat, 0, beinH + 0.64, koerperT / 2 + 0.005));
    this.innen.add(box(0.05, koerperH * 0.82, 0.02, streifenMat, 0, rumpfY, koerperT / 2 + 0.012));
    this.innen.add(box(0.05, koerperH * 0.82, 0.02, streifenMat, 0, rumpfY, -(koerperT / 2 + 0.012)));

    // Ärmel (dunkle Jacke) mit weißem Streifen, Armband in Landesfarbe und Händen.
    for (const seite of [-1, 1]) {
      const gelenk = new THREE.Group();
      gelenk.position.set(seite * (koerperB / 2 + armB / 2 + 0.01), beinH + koerperH, 0);
      gelenk.add(box(armB, armH, armT, jackeMat, 0, -armH / 2 + 0.02, 0));
      gelenk.add(box(armB + 0.015, 0.09, armT + 0.015, streifenMat, 0, -0.22, 0));
      gelenk.add(box(armB + 0.02, 0.1, armT + 0.02, this.akzentMat, 0, -0.48, 0));
      gelenk.add(box(armB - 0.02, 0.14, armT - 0.02, hautMat, 0, -armH + 0.06, 0));
      this.innen.add(gelenk);
      this.arme.push({gruppe: gelenk, ruhe: 0});
    }

    // Kopf mit Gesicht (Augen, Mund) und schwarzen Haaren.
    this.innen.add(box(kopfB, kopfB, kopfB, hautMat, 0, kopfMitte, 0));
    const vorne = kopfB / 2 + 0.012;
    for (const seite of [-1, 1]) {
      this.innen.add(box(0.085, 0.11, 0.02, augeMat, seite * 0.13, kopfMitte + 0.04, vorne));
    }
    this.innen.add(box(0.17, 0.045, 0.02, mundMat, 0, kopfMitte - 0.15, vorne));
    this.innen.add(box(0.07, 0.06, 0.03, hautMat, 0, kopfMitte - 0.05, vorne + 0.01));
    // Haare: Kappe oben, Hinterkopf und Pony, dazu ein paar Zacken.
    const oben = kopfMitte + kopfB / 2;
    this.innen.add(box(kopfB + 0.05, 0.2, kopfB + 0.05, haarMat, 0, oben - 0.03, -0.01));
    this.innen.add(box(kopfB + 0.04, 0.4, 0.14, haarMat, 0, kopfMitte + 0.05, -(kopfB / 2 + 0.02)));
    for (const seite of [-1, 1]) {
      this.innen.add(box(0.09, 0.3, kopfB * 0.8, haarMat, seite * (kopfB / 2 + 0.005), kopfMitte + 0.08, -0.05));
    }
    // Pony: drei schräge Strähnen über der Stirn.
    for (const [dx, dz, b, h] of [
      [-0.18, 0.27, 0.16, 0.15],
      [0, 0.28, 0.18, 0.19],
      [0.18, 0.27, 0.16, 0.15],
    ] as const) {
      this.innen.add(box(b, h, 0.09, haarMat, dx, oben - 0.06, dz));
    }
    // Zackige Haarspitzen oben.
    for (let i = 0; i < 4; i++) {
      const zacke = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 4), haarMat);
      zacke.position.set(-0.21 + i * 0.14, oben + 0.15, -0.06 + (i % 2) * 0.1);
      zacke.rotation.y = Math.PI / 4;
      zacke.castShadow = true;
      this.innen.add(zacke);
    }
  }

  /** Setzt die Blickrichtung sofort (z. B. beim Start). */
  setzeBlick(yaw: number): void {
    this.blickYaw = yaw;
    this.gruppe.rotation.y = yaw;
  }

  /** Setzt die Akzentfarbe (Hemd und Armband) auf die Landesfarbe. */
  setzeFarbe(farbe: string): void {
    const farbeOk = pruefeFarbe(farbe, STANDARD_LANDFARBE);
    this.akzentMat.color.set(farbeOk);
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
