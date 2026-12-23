// 3D-Ebene fuer laufende Truppenbewegungen (v5.15): je Bewegung marschiert eine kleine
// Figurengruppe (2 x 2) stetig auf der Linie. Resttage aus game/bewegungen.ts bleiben die
// Wahrheit; die Position wird je Bild aus Resttagen und Tagesanteil (ein Tag = 20 s) gerechnet.
// Figuren mit hellem Rand; ab FIGUR_LOD_NAH_M (40 m) nur noch ein billiges Farbklecks-Band.
// v5.15: Ueber jeder laufenden Gruppe schwebt ein gut lesbares Klotz-Schild mit der Anzahl.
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
/** Klotz-Schild mit der Truppenzahl: Groesse in Metern und Hoehe ueber dem Boden. */
export const BEWEGUNG_ZAHL_BREITE = 2.0;
export const BEWEGUNG_ZAHL_HOEHE = 1.0;
export const BEWEGUNG_ZAHL_Y = 0.66;

export interface BewegungsZahl {
  id: string;
  anzahl: number;
  x: number;
  y: number;
  z: number;
  sichtbar: boolean;
}

export interface BewegungsEbene {
  gruppe: THREE.Group;
  /** Zeichnet die uebergebenen Bewegungen neu (max. 60, neueste zuerst behalten). */
  aktualisiere(eintraege: readonly BewegungEintrag[], staedte: Readonly<Record<string, BewegungsStadt>>): void;
  /** Anzahl der gerade gezeichneten Bewegungen. */
  anzahl(): number;
  /** Anzahl der Figuren, die gerade auf dem Brett marschieren (0 = alle als Farbklecks). */
  figuren(): number;
  /** v5.15: Anzahl-Schilder ueber den laufenden Trupps (fuer Anzeige und Browser-Test). */
  zahlen(): BewegungsZahl[];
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

/** Rundes Rechteck im Klotz-Stil (dick, leicht abgeschraegt). */
function klotzRechteck(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.lineTo(x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.lineTo(x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.lineTo(x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.closePath();
}

/** Malt die Zahl als Klotz-Schild (dunkles Tannengruen, heller Rand, goldene Innenlinie). */
function erstelleZahlTextur(anzahl: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 128);
    // Weicher Schatten, damit die Zahl auch auf hellem Grund und ueber Schnee/Strand lesbar bleibt.
    ctx.fillStyle = 'rgba(12, 24, 16, 0.3)';
    klotzRechteck(ctx, 14, 18, 230, 102, 24);
    ctx.fill();
    // Schild
    klotzRechteck(ctx, 8, 8, 240, 104, 22);
    ctx.fillStyle = '#173d2b';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#f7efdd';
    ctx.stroke();
    klotzRechteck(ctx, 18, 18, 220, 84, 14);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#e2c178';
    ctx.stroke();
    const text = String(anzahl);
    const groesse = text.length >= 5 ? 46 : text.length === 4 ? 56 : text.length === 3 ? 66 : 78;
    ctx.font = `800 ${groesse}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff8e8';
    ctx.fillText(text, 128, 62);
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.colorSpace = THREE.SRGBColorSpace;
  textur.minFilter = THREE.LinearFilter;
  textur.magFilter = THREE.LinearFilter;
  textur.generateMipmaps = false;
  return textur;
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

  // v5.15: Anzahl-Schilder (Sprites drehen sich automatisch zur Kamera).
  const zahlTexturen = new Map<number, THREE.CanvasTexture>();
  const zahlSprites: {sprite: THREE.Sprite; material: THREE.SpriteMaterial; anzahl: number}[] = [];
  let zahlAnzeigen: BewegungsZahl[] = [];
  const holeZahlTextur = (anzahl: number): THREE.CanvasTexture => {
    let textur = zahlTexturen.get(anzahl);
    if (!textur) {
      textur = erstelleZahlTextur(anzahl);
      zahlTexturen.set(anzahl, textur);
    }
    return textur;
  };
  const holeZahlSprite = (index: number): {sprite: THREE.Sprite; material: THREE.SpriteMaterial; anzahl: number} => {
    let eintrag = zahlSprites[index];
    if (!eintrag) {
      const zahlMaterial = new THREE.SpriteMaterial({
        map: holeZahlTextur(0),
        transparent: true,
        depthTest: false,
        depthWrite: false,
        sizeAttenuation: true,
      });
      zahlMaterial.toneMapped = false;
      const sprite = new THREE.Sprite(zahlMaterial);
      sprite.name = 'bewegungsZahl';
      sprite.renderOrder = 8;
      sprite.scale.set(BEWEGUNG_ZAHL_BREITE, BEWEGUNG_ZAHL_HOEHE, 1);
      sprite.visible = false;
      gruppe.add(sprite);
      eintrag = {sprite, material: zahlMaterial, anzahl: -1};
      zahlSprites[index] = eintrag;
    }
    return eintrag;
  };

  /** Setzt alle Gruppen auf den Stand zum Tagesanteil (0 = Tag beginnt, 1 = Tag ist um). */
  const schreibe = (anteil: number): void => {
    let fi = 0;
    let ki = 0;
    let zi = 0;
    const kamera = opt.kamera?.position;
    zahlAnzeigen = [];
    for (const strecke of strecken) {
      const f = bewegungsFortschritt(strecke.resttage, strecke.gesamtTage, anteil);
      const lon = strecke.von.lon + (strecke.nach.lon - strecke.von.lon) * f;
      const lat = strecke.von.lat + (strecke.nach.lat - strecke.von.lat) * f;
      const p = lonLatZuWelt(lon, lat);
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      farbe.set(figurenFarbe(strecke.farbe));
      // v5.15: Anzahl-Schild ueber dem Trupp (auch beim Farbklecks in der Ferne).
      if (strecke.anzahl > 0) {
        const zahl = holeZahlSprite(zi);
        if (zahl.anzahl !== strecke.anzahl) {
          zahl.anzahl = strecke.anzahl;
          zahl.material.map = holeZahlTextur(strecke.anzahl);
          zahl.material.needsUpdate = true;
        }
        const zahlY = FIGUR_BODEN_Y + BEWEGUNG_ZAHL_Y;
        zahl.sprite.position.set(p.x, zahlY, p.z);
        zahl.sprite.visible = true;
        zahlAnzeigen.push({id: strecke.id, anzahl: strecke.anzahl, x: p.x, y: zahlY, z: p.z, sichtbar: true});
        zi += 1;
      }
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
    for (let i = zi; i < zahlSprites.length; i++) zahlSprites[i].sprite.visible = false;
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
    zahlen(): BewegungsZahl[] {
      return zahlAnzeigen.map((z) => ({...z}));
    },
    entsorge(): void {
      aktiv = false;
      cancelAnimationFrame(bild);
      for (const eintrag of zahlSprites) {
        gruppe.remove(eintrag.sprite);
        eintrag.material.dispose();
      }
      for (const textur of zahlTexturen.values()) textur.dispose();
      zahlTexturen.clear();
      zahlSprites.length = 0;
      geometrie.dispose();
      klecksGeo.dispose();
      material.dispose();
      randMaterial.dispose();
      klecksMaterial.dispose();
      gruppe.remove(mesh, randMesh, klecksMesh);
    },
  };
}
