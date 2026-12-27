import * as THREE from 'three';
import type { CountryCode } from '../shared/types.ts';
import type { FigureRuntime } from './figureLogic.ts';

/** Ab dieser Entfernung zum Spieler wird eine Figur nicht mehr gezeichnet. */
export const FIGURE_CULL_DISTANCE = 130;
/** Bis zu dieser Entfernung läuft die volle Animation (Beine, Arme, Wippen). */
export const FIGURE_NEAR_DISTANCE = 28;

export interface AiFigureVisualOptions {
  /** Länderfarben für Körper und Kappe. */
  colors: Record<CountryCode, string>;
}

export interface AiFigureVisual {
  group: THREE.Group;
  /** Aktualisiert alle Figuren-Instanzen für das aktuelle Bild. */
  sync(
    figures: FigureRuntime[],
    heightAt: (x: number, z: number) => number,
    playerX: number,
    playerZ: number,
    dt: number,
  ): void;
  /** Ändert die Landesfarbe einer Figur (z. B. nach einer Eroberung). */
  setFigureColor(index: number, colorHex: string): void;
  dispose(): void;
}

/**
 * Zeichnet alle KI-Figuren mit wenigen InstancedMeshes: Körper, Kopf, Arme,
 * Beine, Kappe und Schattenfleck sind je ein Draw-Call, egal wie viele Länder
 * und Figuren es gibt. Nur Figuren nahe am Spieler werden voll animiert.
 */
export function createAiFigureVisual(
  figureCount: number,
  figureCountries: CountryCode[],
  options: AiFigureVisualOptions,
): AiFigureVisual {
  const group = new THREE.Group();
  group.name = 'ai-figures';

  const count = Math.max(1, figureCount);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const shadowGeo = new THREE.CircleGeometry(0.5, 8);

  const makeLambert = (color: number) =>
    new THREE.MeshLambertMaterial({ color, fog: true });
  const suitMat = makeLambert(0xffffff);
  const capMat = makeLambert(0xffffff);
  const skinMat = makeLambert(0xf2c48d);
  const armMat = makeLambert(0x1b4a7a);
  const legMat = makeLambert(0x14283f);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  const body = new THREE.InstancedMesh(box, suitMat, count);
  const cap = new THREE.InstancedMesh(box, capMat, count);
  const head = new THREE.InstancedMesh(box, skinMat, count);
  const armLeft = new THREE.InstancedMesh(box, armMat, count);
  const armRight = new THREE.InstancedMesh(box, armMat, count);
  const legLeft = new THREE.InstancedMesh(box, legMat, count);
  const legRight = new THREE.InstancedMesh(box, legMat, count);
  const shadow = new THREE.InstancedMesh(shadowGeo, shadowMat, count);

  const meshes: THREE.InstancedMesh[] = [body, cap, head, armLeft, armRight, legLeft, legRight, shadow];
  const baseColor = new THREE.Color();
  const darkColor = new THREE.Color(0x08101c);
  for (const mesh of meshes) {
    mesh.count = figureCount;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
  }
  shadow.renderOrder = 1;

  // Farbe je Figur festlegen (Körper in Landesfarbe, Kappe dunkler).
  for (let i = 0; i < figureCount; i += 1) {
    const code = figureCountries[i] ?? '';
    baseColor.set(options.colors[code] ?? '#38bdf8');
    body.setColorAt(i, baseColor);
    cap.setColorAt(i, baseColor.clone().lerp(darkColor, 0.4));
  }
  if (body.instanceColor) body.instanceColor.needsUpdate = true;
  if (cap.instanceColor) cap.instanceColor.needsUpdate = true;

  // Hilfsmatrizen (einmal anlegen, damit pro Bild kein Müll entsteht).
  const mBase = new THREE.Matrix4();
  const mPart = new THREE.Matrix4();
  const mTmp = new THREE.Matrix4();
  const mRot = new THREE.Matrix4();
  const mScale = new THREE.Matrix4();
  const mZero = new THREE.Matrix4().makeScale(0, 0, 0);
  const shadowQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  const shadowPos = new THREE.Vector3();
  const shadowScale = new THREE.Vector3();

  const phases = new Float32Array(count);
  const visible = new Uint8Array(count);
  visible.fill(2); // unbekannter Zustand → beim ersten Bild setzen

  const cullDist2 = FIGURE_CULL_DISTANCE * FIGURE_CULL_DISTANCE;
  const nearDist2 = FIGURE_NEAR_DISTANCE * FIGURE_NEAR_DISTANCE;

  /** Setzt ein Teil relativ zur Figur: verschieben, optional um X drehen, skalieren. */
  function setPart(
    mesh: THREE.InstancedMesh,
    index: number,
    px: number,
    py: number,
    pz: number,
    rotX: number,
    sx: number,
    sy: number,
    sz: number,
  ): void {
    // mPart = Base * T(px,py,pz)
    mTmp.makeTranslation(px, py, pz);
    mPart.multiplyMatrices(mBase, mTmp);
    if (rotX !== 0) {
      mRot.makeRotationX(rotX);
      mPart.multiply(mRot);
    }
    // Arme/Beine drehen um den Drehpunkt an der Schulter/Hüfte.
    if (mesh === legLeft || mesh === legRight) {
      mTmp.makeTranslation(0, -0.3, 0);
      mPart.multiply(mTmp);
    } else if (mesh === armLeft || mesh === armRight) {
      mTmp.makeTranslation(0, -0.29, 0);
      mPart.multiply(mTmp);
    }
    mScale.makeScale(sx, sy, sz);
    mPart.multiply(mScale);
    mesh.setMatrixAt(index, mPart);
  }

  return {
    group,
    setFigureColor: (index: number, colorHex: string) => {
      if (index < 0 || index >= figureCount) return;
      baseColor.set(colorHex);
      body.setColorAt(index, baseColor);
      cap.setColorAt(index, baseColor.clone().lerp(darkColor, 0.4));
      if (body.instanceColor) body.instanceColor.needsUpdate = true;
      if (cap.instanceColor) cap.instanceColor.needsUpdate = true;
    },
    sync: (figures, heightAt, playerX, playerZ, dt) => {
      const total = Math.min(figures.length, count);
      for (let i = 0; i < total; i += 1) {
        const fig = figures[i]!;
        const dx = fig.x - playerX;
        const dz = fig.z - playerZ;
        const d2 = dx * dx + dz * dz;
        const isVisible = d2 <= cullDist2;
        if (!isVisible) {
          if (visible[i] !== 0) {
            for (const mesh of meshes) mesh.setMatrixAt(i, mZero);
            visible[i] = 0;
          }
          continue;
        }
        visible[i] = 1;

        const near = d2 <= nearDist2;
        let swing = 0;
        let bob = 0;
        if (near) {
          if (fig.moving) {
            phases[i] = (phases[i]! + dt * 9.5) % (Math.PI * 200);
            swing = Math.min(1, phases[i]! > 0.2 ? 1 : phases[i]! * 5);
          } else {
            swing = 0;
            phases[i] = 0.2;
          }
          const s = Math.sin(phases[i]!);
          swing = s * (fig.moving ? 0.72 : 0);
          bob = fig.moving ? Math.abs(Math.cos(phases[i]!)) * 0.05 : 0;
        }

        const y = heightAt(fig.x, fig.z);
        mBase.makeRotationY(fig.yaw);
        mBase.setPosition(fig.x, y, fig.z);

        // Körper und Kopf wippen leicht beim Laufen.
        setPart(body, i, 0, 0.98 + bob, 0, 0, 0.54, 0.62, 0.34);
        setPart(head, i, 0, 1.56 + bob, 0, 0, 0.46, 0.46, 0.46);
        setPart(cap, i, 0, 1.84 + bob, 0, 0, 0.5, 0.13, 0.5);

        // Beine und Arme schwingen gegenläufig.
        setPart(legLeft, i, -0.15, 0.68, 0, swing, 0.23, 0.6, 0.27);
        setPart(legRight, i, 0.15, 0.68, 0, -swing, 0.23, 0.6, 0.27);
        setPart(armLeft, i, -0.39, 1.24 + bob, 0, -swing * 0.8, 0.18, 0.58, 0.24);
        setPart(armRight, i, 0.39, 1.24 + bob, 0, swing * 0.8, 0.18, 0.58, 0.24);

        // Schattenfleck ohne Drehung, flach auf dem Boden.
        shadowPos.set(fig.x, y + 0.035, fig.z);
        shadowScale.set(0.9, 0.72, 1);
        mPart.compose(shadowPos, shadowQuat, shadowScale);
        shadow.setMatrixAt(i, mPart);
      }

      // Figuren über der aktuellen Anzahl (falls weniger) ausblenden.
      for (const mesh of meshes) {
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose: () => {
      box.dispose();
      shadowGeo.dispose();
      suitMat.dispose();
      capMat.dispose();
      skinMat.dispose();
      armMat.dispose();
      legMat.dispose();
      shadowMat.dispose();
      for (const mesh of meshes) mesh.dispose();
      group.clear();
    },
  };
}
