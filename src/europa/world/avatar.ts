// Spielfigur für die 3D-Laufwelt von "Europa-Krone": klotziger Block-Avatar mit
// echter Kleidung (v5.7) als schnelle Fassung für niedrig/mittel und als Fallback.
// Auf den hohen Grafikstufen (hoch/ultra) wird ein echtes CC0-Menschen-Modell
// (Quaternius "Ultimate Modular Men") eingesetzt, sobald es geladen ist.
// Sichtbare Größe rund 2,99 m (2,3 m × Maßstab 1,3). Arme und Beine schwingen beim Laufen.
import * as THREE from 'three';
import {DREH_TEMPO} from './bewegung';
import {pruefeFarbe, STANDARD_LANDFARBE} from './welt';

const HAUT_FARBE = '#e8b98d';
const HAARE_FARBE = '#0e0f12';
const JACKE_FARBE = '#23262e';
const HOSE_FARBE = '#1c2233';
const SCHUH_FARBE = '#11141a';
const STREIFEN_FARBE = '#f4f6f9';
/** v5.12: Figur bei 1280x720 etwa 22 % der Bildhöhe (2,3 m × 1,30 = 2,99 m), weiter klein unten links. */
export const FIGUR_MASSSTAB = 1.3;
/** Sichtbare Höhe der Figur in Metern (für Bildanteil und Kamera). */
export const FIGUR_SICHTBAR_HOEHE = 2.3 * FIGUR_MASSSTAB;
/** Höhe des Menschen-Modells vor dem gemeinsamen Maßstab (entspricht dem Klötzchen-Körper). */
const MODELL_HOEHE = 2.3;

interface Glied {
  gruppe: THREE.Group;
  ruhe: number;
}

interface MenschGlied {
  knochen: THREE.Object3D;
  ruhe: THREE.Quaternion;
  wert: number;
  faktor: number;
  /** Arme aus der T-Haltung nach unten drehen (Bogenmaß um die Vorwärtsachse). */
  senken: number;
  /** Zusätzliche Beugung (Knie) um die seitliche Achse. */
  beugen: number;
  /** +1/−1: welche Seite sich beugt, wenn das Bein nach hinten schwingt. */
  beugeFaktor: number;
  /** Achsen im Bezugssystem des Elternknochens (aus der Ruhehaltung berechnet). */
  achseSeite: THREE.Vector3;
  achseVor: THREE.Vector3;
}

export class Avatar {
  /** Außenpunkt: Position in der Welt und Blickrichtung. */
  readonly gruppe = new THREE.Group();
  /** Innenpunkt für das leichte Wippen beim Laufen. */
  private readonly innen = new THREE.Group();
  /** Alle Klötzchen-Teile; wird ausgeblendet, wenn das echte Modell aktiv ist. */
  private readonly klotz = new THREE.Group();
  private readonly akzentMat: THREE.MeshLambertMaterial;
  private readonly arme: Glied[] = [];
  private readonly beine: Glied[] = [];
  private phase = 0;
  private blickYaw = 0;
  private landFarbe: string = STANDARD_LANDFARBE;
  private modell: THREE.Group | null = null;
  private modellAktiv = false;
  private readonly stoffe: THREE.MeshStandardMaterial[] = [];
  private readonly glieder: MenschGlied[] = [];
  private readonly qTemp = new THREE.Quaternion();

  constructor(farbe: string) {
    this.gruppe.add(this.innen);
    this.innen.scale.setScalar(FIGUR_MASSSTAB);
    this.innen.add(this.klotz);
    const landFarbe = pruefeFarbe(farbe, STANDARD_LANDFARBE);
    this.landFarbe = landFarbe;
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
      this.klotz.add(gelenk);
      this.beine.push({gruppe: gelenk, ruhe: 0});
    }

    // Körper: dunkle Jacke mit weißen Streifen, Hemd in Landesfarbe und Reißverschluss.
    const rumpfY = beinH + koerperH / 2;
    this.klotz.add(box(koerperB, koerperH, koerperT, jackeMat, 0, rumpfY, 0));
    // Zwei weiße Streifen um den Körper (Brust und Bauch).
    this.klotz.add(box(koerperB + 0.015, 0.075, koerperT + 0.015, streifenMat, 0, beinH + 0.56, 0));
    this.klotz.add(box(koerperB + 0.015, 0.075, koerperT + 0.015, streifenMat, 0, beinH + 0.3, 0));
    // Hemd in Landesfarbe auf der Brust und weißer Reißverschluss.
    this.klotz.add(box(0.26, 0.2, 0.02, this.akzentMat, 0, beinH + 0.64, koerperT / 2 + 0.005));
    this.klotz.add(box(0.05, koerperH * 0.82, 0.02, streifenMat, 0, rumpfY, koerperT / 2 + 0.012));
    this.klotz.add(box(0.05, koerperH * 0.82, 0.02, streifenMat, 0, rumpfY, -(koerperT / 2 + 0.012)));

    // Ärmel (dunkle Jacke) mit weißem Streifen, Armband in Landesfarbe und Händen.
    for (const seite of [-1, 1]) {
      const gelenk = new THREE.Group();
      gelenk.position.set(seite * (koerperB / 2 + armB / 2 + 0.01), beinH + koerperH, 0);
      gelenk.add(box(armB, armH, armT, jackeMat, 0, -armH / 2 + 0.02, 0));
      gelenk.add(box(armB + 0.015, 0.09, armT + 0.015, streifenMat, 0, -0.22, 0));
      gelenk.add(box(armB + 0.02, 0.1, armT + 0.02, this.akzentMat, 0, -0.48, 0));
      gelenk.add(box(armB - 0.02, 0.14, armT - 0.02, hautMat, 0, -armH + 0.06, 0));
      this.klotz.add(gelenk);
      this.arme.push({gruppe: gelenk, ruhe: 0});
    }

    // Kopf mit Gesicht (Augen, Mund) und schwarzen Haaren.
    this.klotz.add(box(kopfB, kopfB, kopfB, hautMat, 0, kopfMitte, 0));
    const vorne = kopfB / 2 + 0.012;
    for (const seite of [-1, 1]) {
      this.klotz.add(box(0.085, 0.11, 0.02, augeMat, seite * 0.13, kopfMitte + 0.04, vorne));
    }
    this.klotz.add(box(0.17, 0.045, 0.02, mundMat, 0, kopfMitte - 0.15, vorne));
    this.klotz.add(box(0.07, 0.06, 0.03, hautMat, 0, kopfMitte - 0.05, vorne + 0.01));
    // v5.9: glatte Haare als klarer Block – Kappe oben, Hinterkopf, Seiten und ein flacher Pony.
    // Keine Zacken mehr (die sahen von hinten wie eine Krone aus).
    const oben = kopfMitte + kopfB / 2;
    this.klotz.add(box(kopfB + 0.05, 0.16, kopfB + 0.05, haarMat, 0, oben - 0.02, -0.005));
    this.klotz.add(box(kopfB + 0.04, 0.42, 0.12, haarMat, 0, kopfMitte + 0.04, -(kopfB / 2 + 0.015)));
    for (const seite of [-1, 1]) {
      this.klotz.add(box(0.08, 0.34, kopfB * 0.86, haarMat, seite * (kopfB / 2 + 0.005), kopfMitte + 0.07, -0.035));
    }
    // Pony: ein flacher, gerader Streifen über der Stirn.
    this.klotz.add(box(kopfB + 0.05, 0.11, 0.08, haarMat, 0, oben - 0.08, kopfB / 2 - 0.01));
  }

  /** Setzt die Blickrichtung sofort (z. B. beim Start). */
  setzeBlick(yaw: number): void {
    this.blickYaw = yaw;
    this.gruppe.rotation.y = yaw;
  }

  /** Setzt die Akzentfarbe (beim Modell: Oberteil) auf die Landesfarbe. */
  setzeFarbe(farbe: string): void {
    const farbeOk = pruefeFarbe(farbe, STANDARD_LANDFARBE);
    this.landFarbe = farbeOk;
    this.akzentMat.color.set(farbeOk);
    for (const stoff of this.stoffe) stoff.color.set(farbeOk);
  }

  /**
   * Setzt das geladene Menschen-Modell ein (nur hoch/ultra). Es wird auf dieselbe
   * Größe wie die Klötzchen-Figur gebracht, Füße auf den Boden, Mitte bei x/z = 0.
   */
  setzeMenschModell(wurzel: THREE.Object3D): void {
    if (this.modell) return;
    wurzel.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(wurzel);
    const hoehe = Math.max(0.001, box.max.y - box.min.y);
    const massstab = MODELL_HOEHE / hoehe;
    const mitteX = (box.min.x + box.max.x) / 2;
    const mitteZ = (box.min.z + box.max.z) / 2;
    const normalisiert = new THREE.Group();
    normalisiert.position.set(-mitteX, -box.min.y, -mitteZ);
    normalisiert.add(wurzel);
    const halter = new THREE.Group();
    halter.name = 'menschModell';
    halter.add(normalisiert);
    // v9.0: Das Modell schaut wie die Klötzchen-Figur von Haus aus nach +Z (vorn). Nicht mehr drehen,
    // sonst läuft die Figur rückwärts (Gesicht zeigt nach hinten).
    halter.rotation.y = 0;
    halter.scale.setScalar(massstab);
    halter.visible = false;
    this.innen.add(halter);
    this.modell = halter;

    wurzel.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mat = mesh.material;
      const liste = Array.isArray(mat) ? mat : [mat];
      for (const m of liste) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        if (m.name === 'Purple' && !this.stoffe.includes(m)) {
          m.color.set(this.landFarbe);
          this.stoffe.push(m);
        }
      }
    });

    // Gewünschte Drehachsen sind die lokalen Achsen der Figur (seitlich = X, vorwärts = Z),
    // egal wie sie gerade in der Welt steht. Für jeden Knochen in das Bezugssystem seines
    // Elternknochens umrechnen, damit die Drehung auch bei schräger Blickrichtung stimmt.
    this.gruppe.updateMatrixWorld(true);
    const qGruppe = new THREE.Quaternion();
    this.gruppe.getWorldQuaternion(qGruppe);
    const seiteWelt = new THREE.Vector3(1, 0, 0).applyQuaternion(qGruppe);
    const vorWelt = new THREE.Vector3(0, 0, 1).applyQuaternion(qGruppe);
    const qEltern = new THREE.Quaternion();
    const knochen = (name: string, faktor: number, senken = 0, beugen = 0, beugeFaktor = 0): void => {
      // GLTFLoader entfernt Punkte aus den Knotennamen ("UpperLeg.L" wird "UpperLegL").
      const k = wurzel.getObjectByName(name) ?? wurzel.getObjectByName(name.replace(/\./g, ''));
      if (!k || !k.parent) return;
      k.parent.getWorldQuaternion(qEltern);
      const qInv = qEltern.clone().invert();
      const achseSeite = seiteWelt.clone().applyQuaternion(qInv);
      const achseVor = vorWelt.clone().applyQuaternion(qInv);
      this.glieder.push({knochen: k, ruhe: k.quaternion.clone(), wert: 0, faktor, senken, beugen, beugeFaktor, achseSeite, achseVor});
    };
    // Laufbewegung über die vorhandenen Knochen: Beine und Arme gegenläufig schwingen.
    // Arme werden aus der T-Haltung seitlich nach unten gedreht (v9.0: Vorzeichen passt zum
    // nicht mehr um 180° gedrehten Modell, sonst zeigten die Arme beim Laufen nach oben).
    knochen('UpperLeg.L', 1);
    knochen('UpperLeg.R', -1);
    knochen('LowerLeg.L', 0, 0, 0.8, 1);
    knochen('LowerLeg.R', 0, 0, 0.8, -1);
    knochen('UpperArm.L', -0.7, -1.22);
    knochen('UpperArm.R', 0.7, 1.22);
  }

  /** Blendet zwischen echtem Modell (hoch/ultra) und Klötzchen-Figur um. */
  setzeMenschModellAktiv(an: boolean): void {
    const aktiv = Boolean(an && this.modell);
    if (aktiv === this.modellAktiv) return;
    this.modellAktiv = aktiv;
    this.klotz.visible = !aktiv;
    if (this.modell) this.modell.visible = aktiv;
    if (!aktiv) {
      // Knochen in die Ruhehaltung zurück, bevor wieder die Klötzchen erscheinen.
      for (const g of this.glieder) {
        g.wert = 0;
        g.knochen.quaternion.copy(g.ruhe);
      }
    }
  }

  /** Läuft gerade das echte Modell? (für Test und Doku) */
  nutztModell(): boolean {
    return this.modellAktiv;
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

    if (this.modellAktiv && this.modell) {
      // Knochen in ihrem Eltern-Bezugssystem schwingen (Modell schaut nach +Z).
      const winkel = laeuft && amBoden ? Math.sin(this.phase) * 0.62 : 0;
      const f = Math.min(1, dtS * 16);
      for (const g of this.glieder) {
        const ziel = winkel * g.faktor;
        g.wert += (ziel - g.wert) * f;
        g.knochen.quaternion.copy(g.ruhe);
        if (g.senken !== 0) {
          this.qTemp.setFromAxisAngle(g.achseVor, g.senken);
          g.knochen.quaternion.premultiply(this.qTemp);
        }
        // Knie beugen, wenn das Bein nach hinten schwingt.
        const beuge = g.beugen > 0 ? Math.max(0, winkel * g.beugeFaktor) * g.beugen : 0;
        const drehung = g.wert + beuge;
        if (Math.abs(drehung) > 0.0005) {
          this.qTemp.setFromAxisAngle(g.achseSeite, drehung);
          g.knochen.quaternion.premultiply(this.qTemp);
        }
      }
    } else {
      // Beine: links vor, rechts zurück (und umgekehrt).
      this.setzeGlied(this.beine[0], schwung, dtS);
      this.setzeGlied(this.beine[1], -schwung, dtS);
      // Arme schwingen gegenläufig zu den Beinen; in der Luft leicht nach oben.
      this.setzeGlied(this.arme[0], -schwung - luft, dtS);
      this.setzeGlied(this.arme[1], schwung - luft, dtS);
    }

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
