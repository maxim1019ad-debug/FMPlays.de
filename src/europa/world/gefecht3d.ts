// Gefecht auf dem Brett (v4.3): kurze Darstellung (1 bis 2 s), wenn der Tick an einer Stadt kaempft.
// Zwei kleine Gruppen (4 Angreifer an der Stadtmitte, 4 Verteidiger von Norden) treffen aufeinander,
// kleine Staubwolken (InstancedMesh, hoechstens MAX_WOLKEN = 20, keine Partikeltexte), danach blitzt
// eine eroberte Stadt kurz in der neuen Farbe auf. Kein Kampfsystem: alle Zahlen kommen aus dem
// Ergebnis von core/state.ts; hier wird nur gezeichnet.
import * as THREE from 'three';
import {erstelleFigurGeometrie} from './figuren';
import {
  BEWEGUNG_FIGUREN,
  FIGUR_BODEN_Y,
  FIGUR_HOEHE_M,
  FIGUR_RAND_BREITE,
  FIGUR_RAND_HOEHE,
  bewegungGruppenVersatz,
} from './staedteTruppen';

/** Hoechstens so viele Staubwolken gleichzeitig (InstancedMesh-Kapazitaet). */
export const MAX_WOLKEN = 20;
/** Anlauf der Verteidiger bis zum Aufeinandertreffen. */
export const GEFECHT_ANLAUF_MS = 450;
/** Ab hier ist das Ergebnis da: Farbe/Flagge wechseln, die eroberte Stadt blitzt auf. */
export const GEFECHT_ERGEBNIS_MS = 1100;
/** Danach ist die Darstellung ganz vorbei (Staub ist ausgeklungen). */
export const GEFECHT_DAUER_MS = 1900;
/** Anlaufstrecke der Verteidiger (Meter, aus der Stadt heraus bis zum Treffpunkt). */
export const GEFECHT_ANLAUF_M = 3.4;
/** Abstand der Verteidiger zur Stadtmitte beim Aufeinandertreffen. */
export const GEFECHT_TREFFER_M = 0.4;
/** Das Gefecht steigt vor der Stadt (Suedseite, Standard-Blickrichtung): vor den Haeusern, gut sichtbar. */
export const GEFECHT_RAND_M = 4.6;
/** Lebensdauer einer Staubwolke. */
export const WOLKE_LEBEN_MS = 800;
/** Abstand zwischen zwei neuen Staubwolken waehrend des Gefechts. */
export const WOLKE_ABSTAND_MS = 70;
export const WOLKE_START_M = 0.16;
export const WOLKE_MAX_M = 0.62;
/** Dauer des Aufblitzens einer eroberten Stadt. */
export const BLITZ_DAUER_MS = 800;
export const BLITZ_START_M = 2.2;
export const BLITZ_ENDE_M = 4.6;

export interface GefechtBild {
  /** Stadtmitte in Weltkoordinaten. */
  x: number;
  z: number;
  /** Figurenfarbe (#rrggbb, wie bei den marschierenden Gruppen) der Angreifer und der Stadt. */
  angreiferFarbe: string;
  verteidigerFarbe: string;
}

export interface GefechtsEbene {
  gruppe: THREE.Group;
  /** Startet das Gefecht an einer Stadt (Anlauf, Aufeinandertreffen, Staub). */
  starte(bild: GefechtBild): void;
  /** Kurzes Aufblitzen einer eroberten Stadt in der neuen Farbe. */
  blitze(x: number, z: number, farbe: string): void;
  /** Fuer Test und Anzeige: was gerade gezeichnet wird. */
  zahlen(): {aktiv: boolean; kaempfer: number; wolken: number; blitze: number};
  entsorge(): void;
}

/** Groesse einer Staubwolke im Alter alterMs; 0 = noch nicht da oder schon weg. */
export function wolkeGroesse(alterMs: number): number {
  if (!(alterMs >= 0) || alterMs >= WOLKE_LEBEN_MS) return 0;
  const t = alterMs / WOLKE_LEBEN_MS;
  // Schnell aufbluehen (bis 35 %), dann langsam ausduennen.
  const form = t < 0.35 ? t / 0.35 : 1 - (t - 0.35) / 0.65;
  return WOLKE_START_M + (WOLKE_MAX_M - WOLKE_START_M) * Math.max(0, form);
}

/** Wie viele Staubwolken sind zum Zeitpunkt zeitMs (ab Gefechtsbeginn) insgesamt entstanden? */
export function wolkenEntstanden(zeitMs: number): number {
  if (!(zeitMs > GEFECHT_ANLAUF_MS)) return 0;
  // Neue Wolken nur bis zum Ergebnis; insgesamt nie mehr als MAX_WOLKEN.
  const bis = Math.min(zeitMs, GEFECHT_ERGEBNIS_MS);
  return Math.min(MAX_WOLKEN, 1 + Math.floor((bis - GEFECHT_ANLAUF_MS) / WOLKE_ABSTAND_MS));
}

/** Wie viele Staubwolken sind zum Zeitpunkt zeitMs gerade sichtbar? */
export function wolkenAktiv(zeitMs: number): number {
  let anzahl = 0;
  const entstanden = wolkenEntstanden(zeitMs);
  for (let i = 0; i < entstanden; i++) {
    const alter = zeitMs - (GEFECHT_ANLAUF_MS + i * WOLKE_ABSTAND_MS);
    if (wolkeGroesse(alter) > 0) anzahl += 1;
  }
  return anzahl;
}

/** Lage einer Staubwolke i (relativ zur Stadtmitte, in Metern) und ihre Steighoehe. */
export function wolkeLage(i: number): {dx: number; dz: number; steigt: number} {
  const winkel = i * 2.399963; // goldener Winkel: gleichmaessig verteilt, aber vorhersagbar
  const radius = 0.3 + 0.07 * (i % 5);
  return {
    dx: Math.cos(winkel) * radius,
    dz: -GEFECHT_TREFFER_M + Math.sin(winkel) * radius * 0.8,
    steigt: 0.2 + 0.06 * (i % 4),
  };
}

/** Anlauf der Verteidiger nach Norden (negatives z): 0 = noch weit, 1 = am Treffpunkt. */
export function anlaufFortschritt(zeitMs: number): number {
  if (!(zeitMs > 0)) return 0;
  if (zeitMs >= GEFECHT_ANLAUF_MS) return 1;
  const t = zeitMs / GEFECHT_ANLAUF_MS;
  return t * t * (3 - 2 * t);
}

/** Versatz der Verteidiger in z-Richtung (relativ zur Stadtmitte): von Norden bis zum Treffpunkt. */
export function verteidigerVersatzZ(zeitMs: number): number {
  const f = anlaufFortschritt(zeitMs);
  return -(GEFECHT_ANLAUF_M - (GEFECHT_ANLAUF_M - GEFECHT_TREFFER_M) * f);
}

/** Positionen der Kaempfer zum Zeitpunkt zeitMs: erst die 4 Angreifer, dann die 4 Verteidiger. */
export function kaempferPositionen(zeitMs: number): {dx: number; dz: number; seite: 0 | 1}[] {
  const versatz = bewegungGruppenVersatz();
  const zVerteidiger = verteidigerVersatzZ(zeitMs);
  // Nach dem Aufeinandertreffen: kleines Rucken (kurzes Hin und Her).
  const ruck = zeitMs > GEFECHT_ANLAUF_MS ? Math.sin(zeitMs / 38) * 0.035 : 0;
  const angreifer = versatz.map((v) => ({dx: v.dx, dz: v.dz + ruck, seite: 0 as const}));
  const verteidiger = versatz.map((v) => ({dx: v.dx, dz: zVerteidiger + v.dz - ruck, seite: 1 as const}));
  return [...angreifer, ...verteidiger];
}

interface LaufenderKampf {
  bild: GefechtBild;
  start: number;
}

interface LaufenderBlitz {
  x: number;
  z: number;
  start: number;
}

export function erstelleGefechtsEbene(): GefechtsEbene {
  const gruppe = new THREE.Group();
  gruppe.name = 'gefecht';

  const figurMaterial = new THREE.MeshLambertMaterial({color: 0xffffff});
  const randMaterial = new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.BackSide});
  const figurGeo = erstelleFigurGeometrie();
  const kaempferKapazitaet = 2 * BEWEGUNG_FIGUREN;
  const kaempfer = new THREE.InstancedMesh(figurGeo, figurMaterial, kaempferKapazitaet);
  kaempfer.name = 'gefechtKaempfer';
  kaempfer.count = 0;
  kaempfer.visible = false;
  kaempfer.frustumCulled = false;
  kaempfer.renderOrder = 4;
  const kaempferRand = new THREE.InstancedMesh(figurGeo, randMaterial, kaempferKapazitaet);
  kaempferRand.name = 'gefechtKaempferRand';
  kaempferRand.count = 0;
  kaempferRand.visible = false;
  kaempferRand.frustumCulled = false;
  kaempferRand.renderOrder = 4;

  // Staubwolke: einfacher Low-Poly-Klumpen (20 Dreiecke), InstancedMesh mit hoechstens MAX_WOLKEN.
  const wolkeGeo = new THREE.IcosahedronGeometry(0.5, 0);
  const wolkeMaterial = new THREE.MeshBasicMaterial({color: 0xe9e2d6, transparent: true, opacity: 0.62, depthWrite: false});
  const wolkenMesh = new THREE.InstancedMesh(wolkeGeo, wolkeMaterial, MAX_WOLKEN);
  wolkenMesh.name = 'gefechtStaub';
  wolkenMesh.count = 0;
  wolkenMesh.visible = false;
  wolkenMesh.frustumCulled = false;
  wolkenMesh.renderOrder = 5;

  // Aufblitzen der eroberten Stadt: flacher Ring in der neuen Farbe.
  const blitzGeo = new THREE.RingGeometry(0.78, 1, 28);
  blitzGeo.rotateX(-Math.PI / 2);
  const blitzMaterial = new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide});
  const blitzMesh = new THREE.Mesh(blitzGeo, blitzMaterial);
  blitzMesh.name = 'gefechtBlitz';
  blitzMesh.visible = false;
  blitzMesh.renderOrder = 2;
  blitzMesh.position.y = FIGUR_BODEN_Y + 0.02;

  gruppe.add(blitzMesh, kaempfer, kaempferRand, wolkenMesh);

  const matrix = new THREE.Matrix4();
  const farbe = new THREE.Color();
  let kampf: LaufenderKampf | null = null;
  let blitz: LaufenderBlitz | null = null;
  let wolkenAnzahl = 0;
  let kaempferAnzahl = 0;
  let blitzeAnzahl = 0;
  let bild = 0;
  let aktiv = true;

  const zeichneKampf = (jetzt: number): void => {
    if (!kampf) {
      if (kaempfer.visible) {
        kaempfer.visible = false;
        kaempferRand.visible = false;
        kaempfer.count = 0;
        kaempferRand.count = 0;
        kaempferAnzahl = 0;
      }
      return;
    }
    const t = jetzt - kampf.start;
    if (t >= GEFECHT_ERGEBNIS_MS) {
      // Ergebnis da: die Kaempfer verschwinden, der Staub klingt noch kurz nach.
      kampf = null;
      kaempfer.visible = false;
      kaempferRand.visible = false;
      kaempfer.count = 0;
      kaempferRand.count = 0;
      kaempferAnzahl = 0;
    } else {
      const {x, z, angreiferFarbe, verteidigerFarbe} = kampf.bild;
      const positionen = kaempferPositionen(t);
      for (let i = 0; i < positionen.length && i < kaempferKapazitaet; i++) {
        const p = positionen[i];
        farbe.set(p.seite === 0 ? angreiferFarbe : verteidigerFarbe);
        matrix.makeScale(FIGUR_HOEHE_M, FIGUR_HOEHE_M, FIGUR_HOEHE_M);
        matrix.setPosition(x + p.dx, FIGUR_BODEN_Y, z + p.dz);
        kaempfer.setMatrixAt(i, matrix);
        kaempfer.setColorAt(i, farbe);
        matrix.makeScale(FIGUR_HOEHE_M * FIGUR_RAND_BREITE, FIGUR_HOEHE_M * FIGUR_RAND_HOEHE, FIGUR_HOEHE_M * FIGUR_RAND_BREITE);
        matrix.setPosition(x + p.dx, FIGUR_BODEN_Y, z + p.dz);
        kaempferRand.setMatrixAt(i, matrix);
      }
      kaempferAnzahl = positionen.length;
      kaempfer.count = positionen.length;
      kaempfer.visible = true;
      kaempferRand.visible = true;
      kaempferRand.count = positionen.length;
      kaempfer.instanceMatrix.needsUpdate = true;
      if (kaempfer.instanceColor) kaempfer.instanceColor.needsUpdate = true;
      kaempferRand.instanceMatrix.needsUpdate = true;
    }
  };

  const zeichneWolken = (jetzt: number): void => {
    // Nach dem Ergebnis (kampf = null) klingt der Staub noch aus, bis start + GEFECHT_DAUER_MS.
    if (!wolkeLaeuft || !wolkeQuelle) return;
    const quelle = wolkeQuelle;
    const t = jetzt - quelle.start;
    if (t >= GEFECHT_DAUER_MS) {
      wolkeLaeuft = false;
      wolkenMesh.visible = false;
      wolkenMesh.count = 0;
      wolkenAnzahl = 0;
      return;
    }
    const entstanden = wolkenEntstanden(t);
    let k = 0;
    for (let i = 0; i < entstanden && k < MAX_WOLKEN; i++) {
      const alter = t - (GEFECHT_ANLAUF_MS + i * WOLKE_ABSTAND_MS);
      const groesse = wolkeGroesse(alter);
      if (groesse <= 0) continue;
      const lage = wolkeLage(i);
      const steig = lage.steigt * Math.min(1, alter / (WOLKE_LEBEN_MS * 0.7));
      matrix.makeScale(groesse, groesse * 0.8, groesse);
      matrix.setPosition(quelle.bild.x + lage.dx, FIGUR_BODEN_Y + 0.16 + groesse * 0.35 + steig, quelle.bild.z + lage.dz);
      wolkenMesh.setMatrixAt(k, matrix);
      k += 1;
    }
    wolkenAnzahl = k;
    wolkenMesh.count = k;
    wolkenMesh.visible = k > 0;
    wolkenMesh.instanceMatrix.needsUpdate = true;
  };

  const zeichneBlitz = (jetzt: number): void => {
    if (!blitz) {
      if (blitzMesh.visible) blitzMesh.visible = false;
      return;
    }
    const t = jetzt - blitz.start;
    if (t >= BLITZ_DAUER_MS) {
      blitz = null;
      blitzMesh.visible = false;
      blitzMaterial.opacity = 0;
      blitzeAnzahl = 0;
      return;
    }
    const f = Math.max(0, t / BLITZ_DAUER_MS);
    const radius = BLITZ_START_M + (BLITZ_ENDE_M - BLITZ_START_M) * (1 - (1 - f) * (1 - f));
    blitzMesh.position.x = blitz.x;
    blitzMesh.position.z = blitz.z;
    blitzMesh.scale.set(radius, 1, radius);
    blitzMaterial.opacity = 0.85 * (1 - f) * (1 - f);
    blitzMesh.visible = true;
  };

  let wolkeLaeuft = false;
  let wolkeQuelle: LaufenderKampf | null = null;

  const schleife = (): void => {
    if (!aktiv) return;
    bild = requestAnimationFrame(schleife);
    const jetzt = performance.now();
    zeichneKampf(jetzt);
    zeichneWolken(jetzt);
    zeichneBlitz(jetzt);
  };
  bild = requestAnimationFrame(schleife);

  return {
    gruppe,
    starte(neuesBild: GefechtBild): void {
      // Am Stadtrand (Suedseite) treffen die Gruppen aufeinander, nicht zwischen den Haeusern.
      kampf = {bild: {...neuesBild, z: neuesBild.z + GEFECHT_RAND_M}, start: performance.now()};
      wolkeQuelle = kampf;
      wolkeLaeuft = true;
    },
    blitze(x: number, z: number, farbeWert: string): void {
      blitz = {x, z, start: performance.now()};
      blitzMaterial.color.set(farbeWert);
      blitzeAnzahl = 1;
    },
    zahlen(): {aktiv: boolean; kaempfer: number; wolken: number; blitze: number} {
      return {aktiv: kampf !== null || wolkenAnzahl > 0 || blitz !== null, kaempfer: kaempferAnzahl, wolken: wolkenAnzahl, blitze: blitzeAnzahl};
    },
    entsorge(): void {
      aktiv = false;
      cancelAnimationFrame(bild);
      figurGeo.dispose();
      figurMaterial.dispose();
      randMaterial.dispose();
      wolkeGeo.dispose();
      wolkeMaterial.dispose();
      blitzGeo.dispose();
      blitzMaterial.dispose();
      gruppe.remove(blitzMesh, kaempfer, kaempferRand, wolkenMesh);
    },
  };
}
