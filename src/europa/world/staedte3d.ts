// Städte in der 3D-Laufwelt von "Europa-Krone": weiße Stadt-Punkte mit dunklem Rand
// (Hauptstädte mit Goldring), 3D-Gebäude und Türme, weiche Blob-Schatten unter Türmen,
// dunkle runde HTML-Labels über den Städten und eine testbare Antipp-Prüfung.
import * as THREE from 'three';
import {EUROPA_MAP} from '../lib/mapData';
import {lonLatZuWelt, punktAufBildschirm, staedteTreffer, type StadtAnzeige} from './staedteMathe';

export type {StadtAnzeige} from './staedteMathe';

export interface Staedte3d {
  aktualisiere(daten: StadtAnzeige[]): void;
  treffer(x: number, y: number, breite: number, hoehe: number, kamera: THREE.Camera): string | null;
  entfernen(): void;
}

const FARBE_STADT = 0xf5f7fa;
const FARBE_RAND = 0x14181f;
const FARBE_GOLD = 0xf2c94c;
const FARBE_DACH = 0x39424e;
const FARBE_SCHATTEN = 0x000000;
const FARBE_GLOW = 0xffd700;
const GEBAEUDE_FARBEN = ['#dce2e8', '#9aa5b1', '#c9d1d9'];
const DACH_HOEHE = 0.16;
const LABEL_ABSTAND = 85;
const LABEL_MAX = 16;

const LABEL_STIL = `
.ekw-labels { position: absolute; inset: 0; pointer-events: none; z-index: 4; overflow: hidden; user-select: none; -webkit-user-select: none; }
.ekw-label { position: absolute; left: 0; top: 0; display: inline-flex; align-items: center; gap: 4px; background: rgba(16, 20, 26, 0.88); border: 1.5px solid rgba(255, 255, 255, 0.28); border-radius: 999px; padding: 2px 10px; font: 700 12px/1.4 'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif; color: #ffffff; white-space: nowrap; will-change: transform; }
.ekw-label-krone { color: #f2c94c; font-size: 11px; line-height: 1; }
.ekw-label[hidden] { display: none; }
`;

interface Gebaeude {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  farbe: string;
}

interface Dach {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

interface TurmSchatten {
  x: number;
  z: number;
  r: number;
}

interface LabelEintrag {
  el: HTMLDivElement;
  nameEl: HTMLSpanElement;
  kroneEl: HTMLSpanElement | null;
  capital: boolean;
  anchorHoehe: number;
  pos: {x: number; z: number};
}

interface Layout {
  discMatrizen: THREE.Matrix4[];
  discRadien: {capital: boolean}[];
  ringMatrizen: THREE.Matrix4[];
  goldMatrizen: THREE.Matrix4[];
  gebaeude: Gebaeude[];
  daecher: Dach[];
  schatten: TurmSchatten[];
  staedte: StadtAnzeige[];
  labels: LabelEintrag[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const kartenStadtIndex = new Map(EUROPA_MAP.cities.map((c) => [c.id, c]));

/** Signatur aller sichtbaren Stadtmerkmale; aendert sie sich, wird die 3D-Anzeige neu gebaut. */
function stadtSignatur(daten: readonly StadtAnzeige[]): string {
  return daten
    .map((s) => `${s.id}|${s.name}|${s.farbe ?? ''}|${s.capital ? 1 : 0}|${s.stufe ?? ''}|${s.truppen ?? ''}|${s.einwohner}`)
    .join(',');
}

function flaecheSkalierung(radius: number, y: number): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(0, y, 0), new THREE.Quaternion(), new THREE.Vector3(radius, 1, radius));
  return m;
}

function matrixSetzen(m: THREE.Matrix4, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Matrix4 {
  m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
  return m;
}

function erstelleLayout(daten: StadtAnzeige[], container: HTMLElement): Layout {
  const discMatrizen: THREE.Matrix4[] = [];
  const discRadien: {capital: boolean}[] = [];
  const ringMatrizen: THREE.Matrix4[] = [];
  const goldMatrizen: THREE.Matrix4[] = [];
  const gebaeude: Gebaeude[] = [];
  const daecher: Dach[] = [];
  const schatten: TurmSchatten[] = [];
  const labels: LabelEintrag[] = [];
  const layer = document.createElement('div');
  layer.className = 'ekw-labels';
  layer.dataset.ekwLabels = '1';
  container.appendChild(layer);

  for (const stadt of daten) {
    const pos = lonLatZuWelt(stadt.lon, stadt.lat);
    const kartenStadt = kartenStadtIndex.get(stadt.id);
    // Aktuelle Hauptstadt des Besitzers (im Spiel) bzw. Karten-Hauptstadt (freie Karte).
    const capital = stadt.capital ?? kartenStadt?.capital ?? false;
    const gross = capital || stadt.einwohner >= 1_000_000;
    const radius = capital ? 1.6 : 1.2;

    discMatrizen.push(matrixSetzen(new THREE.Matrix4(), pos.x, 0.08, pos.z, radius, 1, radius));
    discRadien.push({capital});
    // Dunkler Randring; bei Hauptstädten innen, Goldring außen.
    ringMatrizen.push(matrixSetzen(new THREE.Matrix4(), pos.x, 0.05, pos.z, capital ? 1.95 : 1.45, 1, capital ? 1.95 : 1.45));
    if (capital) {
      goldMatrizen.push(matrixSetzen(new THREE.Matrix4(), pos.x, 0.06, pos.z, 2.2, 1, 2.2));
    }

    const rng = mulberry32(hashText(stadt.id + '|' + stadt.name));
    let maxTurmHoehe = 0;

    if (gross) {
      const turmAnzahl = rng() > 0.45 ? 2 : 1;
      for (let t = 0; t < turmAnzahl; t++) {
        const winkel = rng() * Math.PI * 2;
        const abstand = t === 0 ? 0.35 : 1.0;
        const tx = pos.x + Math.cos(winkel) * abstand;
        const tz = pos.z + Math.sin(winkel) * abstand;
        const hoehe = 6 + rng() * 4;
        maxTurmHoehe = Math.max(maxTurmHoehe, hoehe);
        gebaeude.push({
          x: tx,
          y: hoehe / 2,
          z: tz,
          w: 0.8,
          h: hoehe,
          d: 0.8,
          farbe: rng() > 0.5 ? '#dce2e8' : '#9aa5b1',
        });
        daecher.push({x: tx, y: hoehe + DACH_HOEHE / 2, z: tz, w: 0.92, h: DACH_HOEHE + 0.06, d: 0.92});
        // Weicher Blob-Schatten (Sonne von Süd-West, Schatten fällt nach Nord-Ost).
        schatten.push({x: tx + 0.55, z: tz - 0.4, r: 1.15});
      }
    }

    const anzahl = gross ? 5 + Math.floor(rng() * 6) : 2 + Math.floor(rng() * 3);
    const basisAbstand = gross ? 2.5 : 1.95;
    for (let i = 0; i < anzahl; i++) {
      const winkel = (i / anzahl) * Math.PI * 2 + rng() * 0.9;
      const abstand = basisAbstand + rng() * 1.3;
      const bx = pos.x + Math.cos(winkel) * abstand;
      const bz = pos.z + Math.sin(winkel) * abstand;
      const w = 0.7 + rng() * 0.55;
      const d = 0.7 + rng() * 0.55;
      const h = gross ? 1.4 + rng() * 2.0 : 1.2 + rng() * 1.0;
      gebaeude.push({
        x: bx,
        y: h / 2,
        z: bz,
        w,
        h,
        d,
        farbe: GEBAEUDE_FARBEN[Math.floor(rng() * GEBAEUDE_FARBEN.length)] ?? GEBAEUDE_FARBEN[0],
      });
      daecher.push({x: bx, y: h + DACH_HOEHE / 2, z: bz, w: w * 1.08, h: DACH_HOEHE, d: d * 1.08});
    }

    // HTML-Label (dunkle Pill-Box), Hauptstädte mit kleinem goldenen Kronen-Icon.
    const el = document.createElement('div');
    el.className = 'ekw-label';
    el.hidden = true;
    // Label-Rahmen in Besitzerfarbe, damit ein Besitzerwechsel sofort sichtbar ist.
    if (stadt.farbe) el.style.borderColor = stadt.farbe;
    let kroneEl: HTMLSpanElement | null = null;
    if (capital) {
      kroneEl = document.createElement('span');
      kroneEl.className = 'ekw-label-krone';
      kroneEl.textContent = '\u265B';
      kroneEl.setAttribute('aria-hidden', 'true');
      el.appendChild(kroneEl);
    }
    const nameEl = document.createElement('span');
    nameEl.className = 'ekw-label-name';
    nameEl.textContent = stadt.name;
    el.appendChild(nameEl);
    layer.appendChild(el);

    labels.push({
      el,
      nameEl,
      kroneEl,
      capital,
      anchorHoehe: maxTurmHoehe > 0 ? maxTurmHoehe + 0.7 : 2.8,
      pos: {x: pos.x, z: pos.z},
    });
  }

  return {discMatrizen, discRadien, ringMatrizen, goldMatrizen, gebaeude, daecher, schatten, staedte: daten, labels};
}

/**
 * Erstellt Stadt-Punkte, Gebäude, Türme, Schatten und HTML-Labels.
 * Die 3D-Gruppe wird an `ziele[0]` gehängt (falls vorhanden).
 */
export function erstelleStaedte3d(daten: {
  staedte: StadtAnzeige[];
  kamera: THREE.Camera;
  ziele: THREE.Object3D[];
  container?: HTMLElement;
  avatarPosition?: () => {x: number; z: number} | null;
}): Staedte3d {
  const gruppe = new THREE.Group();
  gruppe.name = 'staedte3d';
  const ziel = daten.ziele.length > 0 ? daten.ziele[0] : null;
  ziel?.add(gruppe);
  const container = daten.container ?? document.body;

  if (typeof document !== 'undefined' && !document.getElementById('ekw-label-stil')) {
    const stil = document.createElement('style');
    stil.id = 'ekw-label-stil';
    stil.textContent = LABEL_STIL;
    document.head.appendChild(stil);
  }

  // Materialien und Grundgeometrien einmal anlegen.
  const discGeo = new THREE.CylinderGeometry(1, 1, 0.16, 24);
  const discMat = new THREE.MeshLambertMaterial({color: FARBE_STADT});
  const ringGeo = new THREE.RingGeometry(0.82, 1, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({color: FARBE_RAND, side: THREE.DoubleSide});
  const goldMat = new THREE.MeshBasicMaterial({color: FARBE_GOLD, side: THREE.DoubleSide});
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const bodyMat = new THREE.MeshLambertMaterial({color: 0xffffff});
  const roofMat = new THREE.MeshLambertMaterial({color: FARBE_DACH});
  const shadowGeo = new THREE.CircleGeometry(1, 20);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({color: FARBE_SCHATTEN, transparent: true, opacity: 0.28, depthWrite: false});
  const glowGeo = new THREE.RingGeometry(1, 1.12, 36);
  glowGeo.rotateX(-Math.PI / 2);
  const glowMat = new THREE.MeshBasicMaterial({color: FARBE_GLOW, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false});
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.visible = false;
  glow.renderOrder = 2;
  gruppe.add(glow);

  let layout: Layout | null = null;
  let signatur = '';
  let labelLayer: HTMLElement | null = null;
  let aktiv = true;
  let labelBild = 0;
  const farbeTemp = new THREE.Color();

  function bauteileEntfernen(): void {
    for (const kind of [...gruppe.children]) {
      if (kind === glow) continue;
      gruppe.remove(kind);
      const inst = kind as THREE.InstancedMesh;
      if (inst.isInstancedMesh) inst.dispose();
      else if ((kind as THREE.Mesh).isMesh) (kind as THREE.Mesh).geometry.dispose();
    }
    labelLayer?.remove();
    labelLayer = null;
    layout = null;
    signatur = '';
  }

  function aufbauen(neueDaten: StadtAnzeige[]): void {
    bauteileEntfernen();
    layout = erstelleLayout(neueDaten, container);
    labelLayer = container.querySelector<HTMLElement>('.ekw-labels');
    const matrix = new THREE.Matrix4();

    // Weiße Stadt-Punkte (flache Zylinder).
    const discs = new THREE.InstancedMesh(discGeo, discMat, layout.discMatrizen.length);
    discs.frustumCulled = false;
    for (let i = 0; i < layout.discMatrizen.length; i++) discs.setMatrixAt(i, layout.discMatrizen[i]);
    // Stadt-Punkt in Besitzerfarbe; ohne Besitzer (freie Karte) neutrales Weiß.
    for (let i = 0; i < layout.staedte.length; i++) {
      discs.setColorAt(i, farbeTemp.set(layout.staedte[i]?.farbe ?? '#f5f7fa'));
    }
    discs.instanceMatrix.needsUpdate = true;
    if (discs.instanceColor) discs.instanceColor.needsUpdate = true;
    gruppe.add(discs);

    const rings = new THREE.InstancedMesh(ringGeo, ringMat, layout.ringMatrizen.length);
    rings.frustumCulled = false;
    for (let i = 0; i < layout.ringMatrizen.length; i++) rings.setMatrixAt(i, layout.ringMatrizen[i]);
    rings.instanceMatrix.needsUpdate = true;
    rings.renderOrder = -1;
    gruppe.add(rings);

    if (layout.goldMatrizen.length > 0) {
      const gold = new THREE.InstancedMesh(ringGeo, goldMat, layout.goldMatrizen.length);
      gold.frustumCulled = false;
      for (let i = 0; i < layout.goldMatrizen.length; i++) gold.setMatrixAt(i, layout.goldMatrizen[i]);
      gold.instanceMatrix.needsUpdate = true;
      gold.renderOrder = -1;
      gruppe.add(gold);
    }

    // Gebäude und Türme: ein InstancedMesh für Körper, eines für dunkle Dächer.
    const bodies = new THREE.InstancedMesh(boxGeo, bodyMat, layout.gebaeude.length);
    bodies.frustumCulled = false;
    for (let i = 0; i < layout.gebaeude.length; i++) {
      const g = layout.gebaeude[i];
      matrixSetzen(matrix, g.x, g.y, g.z, g.w, g.h, g.d);
      bodies.setMatrixAt(i, matrix);
      farbeTemp.set(g.farbe);
      bodies.setColorAt(i, farbeTemp);
    }
    bodies.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    gruppe.add(bodies);

    const roofs = new THREE.InstancedMesh(boxGeo, roofMat, layout.daecher.length);
    roofs.frustumCulled = false;
    for (let i = 0; i < layout.daecher.length; i++) {
      const d = layout.daecher[i];
      matrixSetzen(matrix, d.x, d.y, d.z, d.w, d.h, d.d);
      roofs.setMatrixAt(i, matrix);
    }
    roofs.instanceMatrix.needsUpdate = true;
    gruppe.add(roofs);

    if (layout.schatten.length > 0) {
      const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, layout.schatten.length);
      shadows.frustumCulled = false;
      shadows.renderOrder = 1;
      for (let i = 0; i < layout.schatten.length; i++) {
        const s = layout.schatten[i];
        matrixSetzen(matrix, s.x, 0.17, s.z, s.r, 1, s.r);
        shadows.setMatrixAt(i, matrix);
      }
      shadows.instanceMatrix.needsUpdate = true;
      gruppe.add(shadows);
    }

    signatur = stadtSignatur(neueDaten);
  }

  function beschriftungAktualisieren(): void {
    if (!layout) return;
    const breiteFenster = Math.max(1, window.innerWidth || 800);
    const hoeheFenster = Math.max(1, window.innerHeight || 600);
    const rect = container === document.body
      ? {left: 0, top: 0, width: breiteFenster, height: hoeheFenster}
      : container.getBoundingClientRect();
    const breite = rect.width || breiteFenster;
    const hoehe = rect.height || hoeheFenster;
    daten.kamera.updateMatrixWorld();
    const kandidaten: {index: number; x: number; y: number; abstand: number}[] = [];
    for (let i = 0; i < layout.labels.length; i++) {
      const eintrag = layout.labels[i];
      const p = punktAufBildschirm(
        {x: eintrag.pos.x, y: eintrag.anchorHoehe, z: eintrag.pos.z},
        daten.kamera,
        breite,
        hoehe,
      );
      if (!p.sichtbar || p.abstand > LABEL_ABSTAND) continue;
      if (p.x < 24 || p.x > breite - 24 || p.y < 44 || p.y > hoehe - 12) continue;
      kandidaten.push({index: i, x: p.x, y: p.y, abstand: p.abstand});
    }
    kandidaten.sort((a, b) => a.abstand - b.abstand);
    const sichtbar = new Set<number>();
    for (let i = 0; i < Math.min(LABEL_MAX, kandidaten.length); i++) sichtbar.add(kandidaten[i].index);
    for (let i = 0; i < layout.labels.length; i++) {
      const eintrag = layout.labels[i];
      if (!sichtbar.has(i)) {
        if (!eintrag.el.hidden) eintrag.el.hidden = true;
        continue;
      }
      const k = kandidaten.find((eintrag2) => eintrag2.index === i);
      if (!k) continue;
      if (eintrag.el.hidden) eintrag.el.hidden = false;
      eintrag.el.style.transform = `translate(${Math.round(k.x - rect.left)}px, ${Math.round(k.y - rect.top)}px) translate(-50%, -100%)`;
    }

    // Bodenring leuchtet gold, wenn der Avatar näher als 4 m an einer Stadt steht.
    const avatar = daten.avatarPosition?.();
    if (avatar) {
      let bester: {pos: {x: number; z: number}; radius: number; dist: number} | null = null;
      for (const stadt of layout.staedte) {
        const pos = lonLatZuWelt(stadt.lon, stadt.lat);
        const kartenStadt = kartenStadtIndex.get(stadt.id);
        const capital = stadt.capital ?? kartenStadt?.capital ?? false;
        const dist = Math.hypot(pos.x - avatar.x, pos.z - avatar.z);
        if (dist <= 4 && (!bester || dist < bester.dist)) {
          bester = {pos, radius: capital ? 2.55 : 2.1, dist};
        }
      }
      if (bester) {
        glow.position.set(bester.pos.x, 0.09, bester.pos.z);
        glow.scale.set(bester.radius, 1, bester.radius);
        glow.visible = true;
      } else {
        glow.visible = false;
      }
    } else {
      glow.visible = false;
    }
  }

  function schleife(): void {
    if (!aktiv) return;
    labelBild = requestAnimationFrame(schleife);
    try {
      beschriftungAktualisieren();
    } catch {
      // Einzelne fehlerhafte Frames dürfen die Schleife nicht beenden.
    }
  }

  function aktualisiere(neueDaten: StadtAnzeige[]): void {
    const liste = Array.isArray(neueDaten) ? neueDaten : [];
    // Neu aufbauen, sobald sich Besitzerfarbe, Hauptstadt, Stufe, Truppen oder Name aendern.
    const neu = stadtSignatur(liste);
    if (!layout || neu !== signatur) {
      aufbauen(liste);
    } else {
      layout.staedte = liste;
    }
  }

  function entfernen(): void {
    aktiv = false;
    cancelAnimationFrame(labelBild);
    gruppe.removeFromParent();
    bauteileEntfernen();
    for (const geo of [discGeo, ringGeo, boxGeo, shadowGeo, glowGeo]) geo.dispose();
    for (const mat of [discMat, ringMat, goldMat, bodyMat, roofMat, shadowMat, glowMat]) mat.dispose();
  }

  aktualisiere(daten.staedte);
  labelBild = requestAnimationFrame(schleife);

  return {
    aktualisiere,
    treffer(x: number, y: number, breite: number, hoehe: number, kamera: THREE.Camera): string | null {
      return staedteTreffer(layout?.staedte ?? [], x, y, breite, hoehe, kamera);
    },
    entfernen,
  };
}

// Hilfsfunktion für Tests/Erweiterungen: Anzahl der Hauptstädte im Layout.
export function istHauptstadtStadt(stadt: StadtAnzeige): boolean {
  return kartenStadtIndex.get(stadt.id)?.capital ?? false;
}

// Wird in flaecheSkalierung nicht exportiert genutzt; hält den Baum schlank.
void flaecheSkalierung;
