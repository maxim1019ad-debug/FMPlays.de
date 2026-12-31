/**
 * Vollgas v1.11: Polizei-Darstellung als LOD-Instanzmodelle (5 Drawcalls für alle Autos),
 * Hubschrauber mit rotierendem Rotor und Scheinwerferkegel, Straßensperren/Nagelbänder.
 */
import * as THREE from 'three';
import type { PoliceCar, PoliceSystem } from '../sim/police.ts';

export interface PoliceVisuals {
  update(dt: number, playerX?: number, playerZ?: number): void;
  setHidden(on: boolean): void;
  debug(): { cars: number; helicopter: boolean; blockades: number };
  dispose(): void;
}

function makeStripeTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d9d4c4';
  g.fillRect(0, 0, 256, 32);
  for (let i = 0; i < 16; i += 1) {
    g.fillStyle = i % 2 === 0 ? '#b23a2c' : '#e7e1cf';
    g.beginPath();
    g.moveTo(i * 16, 0);
    g.lineTo(i * 16 + 16, 0);
    g.lineTo(i * 16 + 28, 32);
    g.lineTo(i * 16 + 12, 32);
    g.closePath();
    g.fill();
  }
  g.fillStyle = '#c9a23a';
  for (let i = 0; i < 16; i += 1) {
    g.beginPath();
    g.moveTo(i * 16 + 5, 12);
    g.lineTo(i * 16 + 10, 2);
    g.lineTo(i * 16 + 13, 12);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPoliceVisuals(scene: THREE.Scene, system: PoliceSystem): PoliceVisuals {
  const group = new THREE.Group();
  group.name = 'polizei';
  scene.add(group);
  const disposables: Array<{ dispose(): void }> = [];

  const unit = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(unit);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.28, envMapIntensity: 0.65 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, metalness: 0.25, envMapIntensity: 0.55 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false });
  disposables.push(bodyMat, trimMat, lampMat, blobMat);

  const maxCars = system.cars.length;
  const bodies = new THREE.InstancedMesh(unit, bodyMat, maxCars);
  const trims = new THREE.InstancedMesh(unit, trimMat, maxCars * 10);
  const blueLamps = new THREE.InstancedMesh(unit, lampMat, maxCars);
  const redLamps = new THREE.InstancedMesh(unit, lampMat, maxCars);
  const blobGeo = new THREE.CircleGeometry(1, 16);
  blobGeo.rotateX(-Math.PI / 2);
  disposables.push(blobGeo);
  const blobs = new THREE.InstancedMesh(blobGeo, blobMat, maxCars);
  bodies.name = 'polizei-karosserie';
  trims.name = 'polizei-details';
  blueLamps.name = 'polizei-blau';
  redLamps.name = 'polizei-rot';
  blobs.name = 'polizei-schatten';
  for (const mesh of [bodies, trims, blueLamps, redLamps, blobs]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  bodies.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxCars * 3), 3);
  trims.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxCars * 10 * 3), 3);
  blueLamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxCars * 3), 3);
  redLamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxCars * 3), 3);

  const obj = new THREE.Object3D();
  const color = new THREE.Color();
  const bodyCol = new THREE.Color(0xe9e7df);
  const trimColors = [
    0x26343b, // Scheiben
    0x1f3f7a, // Seitenstreifen links
    0x1f3f7a, // Seitenstreifen rechts
    0x1b1d1e, // Rad hinten links
    0x1b1d1e,
    0x1b1d1e,
    0x1b1d1e,
    0x2a2e32, // Stoßstange vorn
    0x2a2e32, // Stoßstange hinten
    0x16181a, // Lichtbalken
  ];
  const darkDefs: Array<[number, number, number, number, number, number]> = [
    [0, 1.16, -0.12, 1.6, 0.56, 2.1],
    [-0.94, 0.66, 0, 0.06, 0.36, 3.0],
    [0.94, 0.66, 0, 0.06, 0.36, 3.0],
    [-0.86, 0.34, 1.35, 0.28, 0.62, 0.68],
    [0.86, 0.34, 1.35, 0.28, 0.62, 0.68],
    [-0.86, 0.34, -1.35, 0.28, 0.62, 0.68],
    [0.86, 0.34, -1.35, 0.28, 0.62, 0.68],
    [0, 0.55, 2.08, 1.88, 0.22, 0.28],
    [0, 0.55, -2.08, 1.88, 0.22, 0.28],
    [0, 1.5, -0.15, 1.35, 0.12, 0.42],
  ];

  // ---------- Hubschrauber (nur bei Stufe 5 sichtbar) ----------
  const heliGroup = new THREE.Group();
  heliGroup.name = 'polizei-hubschrauber';
  heliGroup.visible = false;
  const heliBodyMat = new THREE.MeshStandardMaterial({ color: 0xe4e2dc, roughness: 0.45, metalness: 0.3, envMapIntensity: 0.6 });
  const heliDarkMat = new THREE.MeshStandardMaterial({ color: 0x223247, roughness: 0.5, metalness: 0.3, envMapIntensity: 0.5 });
  const heliGlassMat = new THREE.MeshStandardMaterial({ color: 0x24343d, roughness: 0.2, metalness: 0.4, envMapIntensity: 0.9 });
  disposables.push(heliBodyMat, heliDarkMat, heliGlassMat);
  const addHeliMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    disposables.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = false;
    heliGroup.add(m);
    return m;
  };
  const hull = addHeliMesh(new THREE.SphereGeometry(1, 12, 9), heliBodyMat, 0, 0, 0);
  hull.scale.set(1.45, 0.95, 2.3);
  const stripe = addHeliMesh(new THREE.BoxGeometry(2.5, 0.34, 3.1), heliDarkMat, 0, -0.05, 0);
  stripe.scale.set(1.02, 1, 1);
  addHeliMesh(new THREE.BoxGeometry(0.42, 0.42, 6.2), heliBodyMat, 0, 0.18, -4.4);
  addHeliMesh(new THREE.BoxGeometry(0.16, 1.5, 0.7), heliDarkMat, 0, 0.75, -7.2);
  addHeliMesh(new THREE.BoxGeometry(1.3, 0.55, 0.16), heliGlassMat, 0, 0.12, 1.9);
  addHeliMesh(new THREE.BoxGeometry(0.22, 0.12, 4.0), heliDarkMat, -1.15, -0.95, 0.2);
  addHeliMesh(new THREE.BoxGeometry(0.22, 0.12, 4.0), heliDarkMat, 1.15, -0.95, 0.2);
  addHeliMesh(new THREE.BoxGeometry(0.14, 0.55, 0.16), heliDarkMat, -1.15, -0.68, 0.9);
  addHeliMesh(new THREE.BoxGeometry(0.14, 0.55, 0.16), heliDarkMat, 1.15, -0.68, 0.9);
  const searchHousing = addHeliMesh(new THREE.CylinderGeometry(0.42, 0.5, 0.5, 10), heliDarkMat, 0, -1.0, 1.3);
  searchHousing.rotation.x = 0.35;
  // Rotorblätter drehen sich um die Hochachse.
  const rotor = addHeliMesh(new THREE.BoxGeometry(13.5, 0.09, 0.55), heliDarkMat, 0, 1.35, 0);
  addHeliMesh(new THREE.CylinderGeometry(0.28, 0.28, 0.55, 8), heliDarkMat, 0, 1.15, 0);
  const tailRotor = addHeliMesh(new THREE.BoxGeometry(0.1, 2.1, 0.34), heliDarkMat, 0.34, 0.75, -7.3);
  heliGroup.add(rotor, tailRotor);
  group.add(heliGroup);

  const lightConeGeo = new THREE.ConeGeometry(1, 1, 24, 1, true);
  lightConeGeo.translate(0, -0.5, 0);
  const lightConeMat = new THREE.MeshBasicMaterial({
    color: 0xfff0b0,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const spotGeo = new THREE.CircleGeometry(1, 24);
  spotGeo.rotateX(-Math.PI / 2);
  const spotMat = new THREE.MeshBasicMaterial({
    color: 0xffe9a0,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  disposables.push(lightConeGeo, lightConeMat, spotGeo, spotMat);
  const lightCone = new THREE.Mesh(lightConeGeo, lightConeMat);
  lightCone.visible = false;
  lightCone.frustumCulled = false;
  const spot = new THREE.Mesh(spotGeo, spotMat);
  spot.visible = false;
  group.add(lightCone, spot);

  // ---------- Nagelbänder ----------
  const stripeTex = makeStripeTexture();
  disposables.push(stripeTex);
  const spikeMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.8, metalness: 0.1, envMapIntensity: 0.4 });
  const spikeDarkMat = new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.85 });
  disposables.push(spikeMat, spikeDarkMat);
  const spikeGroups: THREE.Group[] = [];
  for (let i = 0; i < system.blockMax; i += 1) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 5.9), spikeDarkMat);
    base.position.y = 0.05;
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 5.6), spikeMat);
    top.position.y = 0.14;
    base.castShadow = false;
    top.castShadow = false;
    g.add(base, top);
    g.visible = false;
    spikeGroups.push(g);
    group.add(g);
  }

  const down = new THREE.Vector3(0, -1, 0);
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  let clock = 0;

  const place = (
    mesh: THREE.InstancedMesh,
    idx: number,
    cx: number,
    cz: number,
    yaw: number,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number,
  ): void => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    obj.position.set(cx + lx * c + lz * s, ly, cz - lx * s + lz * c);
    obj.rotation.set(0, yaw, 0);
    obj.scale.set(sx, sy, sz);
    obj.updateMatrix();
    mesh.setMatrixAt(idx, obj.matrix);
  };

  return {
    update(dt: number, playerX = 0, playerZ = 0) {
      clock += dt;
      for (let i = 0; i < system.cars.length; i += 1) {
        const car: PoliceCar = system.cars[i]!;
        const active = car.mode !== 'idle';
        if (!active) {
          obj.position.set(0, -200, 0);
          obj.rotation.set(0, 0, 0);
          obj.scale.set(0.001, 0.001, 0.001);
          obj.updateMatrix();
          bodies.setMatrixAt(i, obj.matrix);
          blueLamps.setMatrixAt(i, obj.matrix);
          redLamps.setMatrixAt(i, obj.matrix);
          blobs.setMatrixAt(i, obj.matrix);
          for (let k = 0; k < 10; k += 1) trims.setMatrixAt(i * 10 + k, obj.matrix);
          continue;
        }
        place(bodies, i, car.x, car.z, car.yaw, 0, 0.64, 0, 1.86, 0.62, 4.35);
        bodies.setColorAt(i, bodyCol);
        for (let k = 0; k < darkDefs.length; k += 1) {
          const d = darkDefs[k]!;
          place(trims, i * 10 + k, car.x, car.z, car.yaw, d[0], d[1], d[2], d[3], d[4], d[5]);
          color.setHex(trimColors[k]!);
          trims.setColorAt(i * 10 + k, color);
        }
        // Blinklicht: Verfolger/Sperren abwechselnd blau und rot, Streifen dezent.
        const chasing = car.mode === 'chase' || car.mode === 'blockade';
        const phase = Math.sin(clock * 13 + car.id * 1.7);
        const blueOn = chasing ? phase > -0.1 : false;
        const redOn = chasing ? phase <= 0.1 : false;
        place(blueLamps, i, car.x, car.z, car.yaw, -0.36, 1.6, -0.15, 0.5, 0.15, 0.34);
        place(redLamps, i, car.x, car.z, car.yaw, 0.36, 1.6, -0.15, 0.5, 0.15, 0.34);
        color.setRGB(blueOn ? 0.3 : 0.05, blueOn ? 0.55 : 0.07, blueOn ? 1.0 : 0.13);
        blueLamps.setColorAt(i, color);
        color.setRGB(redOn ? 1.0 : 0.12, redOn ? 0.25 : 0.03, redOn ? 0.18 : 0.03);
        redLamps.setColorAt(i, color);
        // Schatten nur in der Nähe (Blob-Schatten).
        const near = Math.hypot(car.x - playerX, car.z - playerZ) < 55;
        place(blobs, i, car.x, car.z, car.yaw, 0, 0.065, 0, near ? 1.25 : 0.001, 1, near ? 2.45 : 0.001);
      }
      bodies.instanceMatrix.needsUpdate = true;
      trims.instanceMatrix.needsUpdate = true;
      blueLamps.instanceMatrix.needsUpdate = true;
      redLamps.instanceMatrix.needsUpdate = true;
      blobs.instanceMatrix.needsUpdate = true;
      for (const mesh of [bodies, trims, blueLamps, redLamps]) {
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }

      // Hubschrauber.
      const h = system.heli;
      heliGroup.visible = h.active;
      lightCone.visible = h.active;
      spot.visible = h.active;
      if (h.active) {
        heliGroup.position.set(h.x, h.y, h.z);
        const tilt = Math.sin(clock * 0.9) * 0.04;
        heliGroup.rotation.set(tilt, Math.atan2(playerX - h.x, playerZ - h.z), 0);
        rotor.rotation.y = h.rotor;
        tailRotor.rotation.x = h.rotor * 1.7;
        // Kegel vom Hubschrauber zum Lichtpunkt am Boden.
        const tx = h.lightX;
        const tz = h.lightZ;
        const ty = 0.08;
        dir.set(tx - h.x, ty - h.y, tz - h.z);
        const len = dir.length();
        dir.normalize();
        lightCone.position.set(h.x, h.y - 1.0, h.z);
        quat.setFromUnitVectors(down, dir);
        lightCone.quaternion.copy(quat);
        const spread = Math.max(5, len * 0.2 + 3);
        lightCone.scale.set(spread, len, spread);
        lightConeMat.opacity = 0.09 + 0.03 * Math.sin(clock * 5);
        spot.position.set(tx, 0.085, tz);
        const spotR = 9.5 + Math.sin(clock * 3.1) * 0.6;
        spot.scale.set(spotR, 1, spotR);
        spotMat.opacity = 0.26 + 0.05 * Math.sin(clock * 5.3);
        void mid;
      }

      // Nagelbänder.
      for (let i = 0; i < spikeGroups.length; i += 1) {
        const s = system.spikes[i];
        const g = spikeGroups[i]!;
        if (!s) {
          g.visible = false;
          continue;
        }
        g.visible = true;
        g.position.set(s.x, 0.02, s.z);
        g.rotation.y = s.yaw;
        g.scale.y = s.used ? 0.45 : 1;
      }
    },
    setHidden(on: boolean) {
      group.visible = !on;
    },
    debug() {
      return {
        cars: system.cars.filter((c) => c.mode !== 'idle').length,
        helicopter: system.heli.active,
        blockades: system.cars.filter((c) => c.mode === 'blockade').length,
      };
    },
    dispose() {
      for (const d of disposables) d.dispose();
      scene.remove(group);
    },
  };
}
