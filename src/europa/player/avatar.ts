import * as THREE from 'three';

export interface Avatar {
  group: THREE.Group;
  /** Animation pro Bild: moving steuert Lauf- oder Standpose. */
  update(dt: number, moving: boolean): void;
  dispose(): void;
}

function part(
  parent: THREE.Object3D,
  geometry: THREE.BoxGeometry,
  material: THREE.Material,
  size: [number, number, number],
  pos: [number, number, number],
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(size[0], size[1], size[2]);
  mesh.position.set(pos[0], pos[1], pos[2]);
  parent.add(mesh);
  return mesh;
}

/**
 * Blockiger Spieler-Avatar mit goldener Krone, Himmelblau und dunklem Umhang.
 * Schaut in Richtung +Z, wenn rotation.y = 0 ist.
 */
export function createAvatar(): Avatar {
  const group = new THREE.Group();
  group.name = 'player-avatar';
  const rig = new THREE.Group();
  rig.name = 'rig';
  group.add(rig);

  const geos: THREE.BoxGeometry[] = [];
  const mats: THREE.MeshLambertMaterial[] = [];
  const geo = () => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    geos.push(g);
    return g;
  };
  const mat = (color: number) => {
    const m = new THREE.MeshLambertMaterial({ color });
    mats.push(m);
    return m;
  };

  const skin = mat(0xf2c48d);
  const suit = mat(0x38bdf8);
  const suitDark = mat(0x1b7fb8);
  const white = mat(0xe6f6ff);
  const trousers = mat(0x18304d);
  const gold = mat(0xfacc15);
  const dark = mat(0x0b1524);

  // Beine (Drehpunkt an der Hüfte).
  const legLeft = new THREE.Group();
  legLeft.position.set(-0.17, 0.72, 0);
  const legRight = new THREE.Group();
  legRight.position.set(0.17, 0.72, 0);
  part(legLeft, geo(), trousers, [0.26, 0.66, 0.3], [0, -0.33, 0]);
  part(legRight, geo(), trousers, [0.26, 0.66, 0.3], [0, -0.33, 0]);
  // Schuhe
  part(legLeft, geo(), dark, [0.28, 0.14, 0.42], [0, -0.62, 0.06]);
  part(legRight, geo(), dark, [0.28, 0.14, 0.42], [0, -0.62, 0.06]);
  rig.add(legLeft, legRight);

  // Rumpf
  part(rig, geo(), suit, [0.62, 0.68, 0.36], [0, 1.04, 0]);
  part(rig, geo(), white, [0.64, 0.1, 0.38], [0, 1.2, 0]);
  part(rig, geo(), suitDark, [0.2, 0.2, 0.06], [0, 1.14, 0.2]);

  // Arme (Drehpunkt an der Schulter).
  const armLeft = new THREE.Group();
  armLeft.position.set(-0.44, 1.34, 0);
  const armRight = new THREE.Group();
  armRight.position.set(0.44, 1.34, 0);
  part(armLeft, geo(), suitDark, [0.2, 0.62, 0.26], [0, -0.3, 0]);
  part(armRight, geo(), suitDark, [0.2, 0.62, 0.26], [0, -0.3, 0]);
  part(armLeft, geo(), skin, [0.18, 0.16, 0.24], [0, -0.66, 0]);
  part(armRight, geo(), skin, [0.18, 0.16, 0.24], [0, -0.66, 0]);
  rig.add(armLeft, armRight);

  // Kopf mit Augen und Haaren
  part(rig, geo(), skin, [0.5, 0.5, 0.5], [0, 1.65, 0]);
  part(rig, geo(), dark, [0.09, 0.09, 0.04], [-0.11, 1.69, 0.255]);
  part(rig, geo(), dark, [0.09, 0.09, 0.04], [0.11, 1.69, 0.255]);
  part(rig, geo(), trousers, [0.54, 0.14, 0.54], [0, 1.9, -0.01]);

  // Goldene Krone
  part(rig, geo(), gold, [0.44, 0.1, 0.44], [0, 2.02, 0]);
  part(rig, geo(), gold, [0.1, 0.16, 0.1], [-0.17, 2.12, -0.17]);
  part(rig, geo(), gold, [0.1, 0.16, 0.1], [0.17, 2.12, -0.17]);
  part(rig, geo(), gold, [0.1, 0.16, 0.1], [-0.17, 2.12, 0.17]);
  part(rig, geo(), gold, [0.1, 0.16, 0.1], [0.17, 2.12, 0.17]);
  part(rig, geo(), mat(0x38bdf8), [0.1, 0.08, 0.1], [0, 2.14, 0]);

  // Weicher Schattenfleck unter dem Spieler.
  const shadowGeo = new THREE.CircleGeometry(0.55, 16);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  let phase = 0;
  let idleTime = 0;
  let swing = 0;

  return {
    group,
    update: (dt: number, moving: boolean) => {
      idleTime += dt;
      if (moving) {
        phase += dt * 10.5;
        swing = Math.min(1, swing + dt * 8);
      } else {
        swing = Math.max(0, swing - dt * 8);
      }
      const s = Math.sin(phase);
      legLeft.rotation.x = s * 0.75 * swing;
      legRight.rotation.x = -s * 0.75 * swing;
      armLeft.rotation.x = -s * 0.62 * swing;
      armRight.rotation.x = s * 0.62 * swing;
      rig.position.y = Math.abs(Math.cos(phase)) * 0.06 * swing + Math.sin(idleTime * 2.2) * 0.015 * (1 - swing);
    },
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      group.clear();
    },
  };
}
