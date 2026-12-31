import * as THREE from 'three';
import { DEALER } from '../sim/track.ts';

export interface DealerVisual {
  group: THREE.Group;
  /** Schwebender Pfeil über dem Eingang (nur sichtbar, wenn der Händler als Ziel gesetzt ist). */
  arrow: THREE.Mesh;
  /** Kollisionsflächen (Gebäude, Schaukasten-Autos) für world.isBlocked. */
  colliders: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  dispose(): void;
}

function makeSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 160);
    grad.addColorStop(0, '#15181d');
    grad.addColorStop(1, '#0a0c10');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 160);
    ctx.strokeStyle = '#f2b632';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 1004, 140);
    ctx.fillStyle = '#f7c64a';
    ctx.font = 'italic 900 84px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KURVENWERK', 512, 68);
    ctx.fillStyle = '#e9e2d2';
    ctx.font = '700 26px Arial, Helvetica, sans-serif';
    ctx.fillText('AUTOHAUS  ·  PROBEFAHRT  ·  GARAGE', 512, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePoolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,214,140,0.85)');
    grad.addColorStop(0.5, 'rgba(255,206,128,0.3)');
    grad.addColorStop(1, 'rgba(255,206,128,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Baut den Autohändler „Kurvenwerk“ an die Nordgerade: Schild, beleuchteter Hof, Schau-Autos. */
export function buildDealer(scene: THREE.Scene): DealerVisual {
  const group = new THREE.Group();
  group.name = 'dealer-kurvenwerk';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const colliders: DealerVisual['colliders'] = [];
  const keepGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const keepMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const { x, z, w, d } = DEALER;
  const frontZ = z - d / 2;
  const slabY = 0.03;

  // Hof: dunkler Asphalt mit hellen Parklinien.
  const courtMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x2c2e33, roughness: 0.92, metalness: 0.04 }));
  const court = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(DEALER.courtW, 0.06, DEALER.courtD)), courtMat);
  court.position.set(DEALER.courtX, slabY, DEALER.courtZ);
  court.receiveShadow = true;
  group.add(court);
  const lineMat = keepMat(new THREE.MeshBasicMaterial({ color: 0xd8d2c0 }));
  for (const dx of [-8.2, -2.8, 2.8, 8.2]) {
    const line = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(0.14, 0.02, 5.6)), lineMat);
    line.position.set(DEALER.courtX + dx, slabY + 0.045, DEALER.courtZ - 1.6);
    group.add(line);
  }

  // Schauraum: dunkler Baukörper mit Glasfront, Fascia und Schild.
  const bodyMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x23262d, roughness: 0.55, metalness: 0.25 }));
  const body = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(w, 6.2, d)), bodyMat);
  body.position.set(x, 3.1 + slabY, z);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  const roofMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.7, metalness: 0.2 }));
  const roof = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(w + 1.0, 0.4, d + 1.0)), roofMat);
  roof.position.set(x, 6.4 + slabY, z);
  roof.castShadow = true;
  group.add(roof);

  const glassMat = keepMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c2a35,
      emissive: 0xffd28a,
      emissiveIntensity: 0.55,
      roughness: 0.06,
      metalness: 0.5,
      envMapIntensity: 1.5,
    }),
  );
  const glass = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(w - 2.2, 3.9, 0.16)), glassMat);
  glass.position.set(x, 2.45 + slabY, frontZ - 0.02);
  group.add(glass);
  const mullionMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x0e1013, roughness: 0.4, metalness: 0.5 }));
  for (const dx of [-w / 2 + 1.1, -4.4, 0, 4.4, w / 2 - 1.1]) {
    const col = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(dx === -w / 2 + 1.1 || dx === w / 2 - 1.1 ? 0.55 : 0.18, 4.3, 0.36)), mullionMat);
    col.position.set(x + dx, 2.4 + slabY, frontZ - 0.08);
    group.add(col);
  }
  // Fascia-Band über der Glasfront.
  const fasciaMat = keepMat(
    new THREE.MeshStandardMaterial({ color: 0xf2b632, emissive: 0xf2b632, emissiveIntensity: 0.35, roughness: 0.5, metalness: 0.2 }),
  );
  const fascia = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(w + 0.4, 0.85, 0.5)), fasciaMat);
  fascia.position.set(x, 5.05 + slabY, frontZ - 0.12);
  group.add(fascia);
  // Schild etwas schräg über der Fascia, gut von der Straße zu lesen.
  const signTex = makeSignTexture();
  const signMat = keepMat(
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 1.35,
      roughness: 0.45,
      metalness: 0.1,
    }),
  );
  const sign = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(w * 0.82, w * 0.82 * (160 / 1024), 0.3)), signMat);
  sign.position.set(x, 5.05 + slabY + 1.07, frontZ - 0.02);
  sign.rotation.x = -0.32;
  group.add(sign);

  // Schau-Autos (einfache Formen, keine echten Vorbilder).
  const wheelMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.9 }));
  const glassCarMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x0e151d, roughness: 0.15, metalness: 0.6 }));
  const wheelGeo = keepGeo(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 12));
  const displayCars: Array<{ x: number; z: number; color: number; scale: number; long: number }> = [
    // Zwei links, eins rechts: in der Mitte bleibt die Einfahrt zum Hof frei (x um doorX).
    { x: DEALER.courtX - 10.4, z: DEALER.courtZ - 1.6, color: 0xf2c230, scale: 1.0, long: 4.3 },
    { x: DEALER.courtX - 5.6, z: DEALER.courtZ - 2.0, color: 0x8c1f1a, scale: 1.06, long: 4.5 },
    { x: DEALER.courtX + 6.4, z: DEALER.courtZ - 1.5, color: 0x3b6f95, scale: 0.96, long: 4.1 },
  ];
  const carGroup = new THREE.Group();
  for (const car of displayCars) {
    const g = new THREE.Group();
    const paint = keepMat(new THREE.MeshStandardMaterial({ color: car.color, roughness: 0.32, metalness: 0.55, envMapIntensity: 1.3 }));
    const bodyMesh = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(1.78 * car.scale, 0.56, car.long)), paint);
    bodyMesh.position.y = 0.62;
    bodyMesh.castShadow = true;
    g.add(bodyMesh);
    const hood = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(1.66 * car.scale, 0.16, car.long * 0.94)), paint);
    hood.position.set(0, 0.94, 0);
    g.add(hood);
    const cabin = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(1.5 * car.scale, 0.46, car.long * 0.46)), glassCarMat);
    cabin.position.set(0, 1.22, -0.15);
    cabin.castShadow = true;
    g.add(cabin);
    for (const wx of [-0.86 * car.scale, 0.86 * car.scale]) {
      for (const wz of [-car.long * 0.32, car.long * 0.32]) {
        const wheel = new THREE.Mesh(wheelGeo, wheelMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.33, wz);
        g.add(wheel);
      }
    }
    g.position.set(car.x, slabY + 0.03, car.z);
    g.rotation.y = 0.42;
    carGroup.add(g);
    colliders.push({ minX: car.x - 1.6, maxX: car.x + 1.6, minZ: car.z - 2.0, maxZ: car.z + 2.0 });
  }
  group.add(carGroup);

  // Beleuchteter Hof: vier Pfosten mit warmen Lampen und Lichtkegeln am Boden.
  const poleMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x181a1e, roughness: 0.5, metalness: 0.5 }));
  const bulbMat = keepMat(new THREE.MeshBasicMaterial({ color: 0xffe2a8 }));
  const poolTex = makePoolTexture();
  const poolMat = keepMat(
    new THREE.MeshBasicMaterial({
      map: poolTex,
      color: 0xffd9a0,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const poleGeo = keepGeo(new THREE.CylinderGeometry(0.07, 0.09, 4.4, 8));
  const bulbGeo = keepGeo(new THREE.SphereGeometry(0.22, 12, 10));
  const poolGeo = keepGeo(new THREE.PlaneGeometry(13, 13));
  poolGeo.rotateX(-Math.PI / 2);
  const lampSpots: Array<[number, number]> = [
    [DEALER.courtX - 12.2, DEALER.courtZ + 5.2],
    [DEALER.courtX + 12.2, DEALER.courtZ + 5.2],
    [DEALER.courtX - 12.2, DEALER.courtZ - 4.6],
    [DEALER.courtX + 12.2, DEALER.courtZ - 4.6],
  ];
  for (const [lx, lz] of lampSpots) {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(lx, 2.2 + slabY, lz);
    pole.castShadow = true;
    group.add(pole);
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(lx, 4.5 + slabY, lz);
    group.add(bulb);
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.position.set(lx, slabY + 0.07, lz);
    pool.renderOrder = 3;
    group.add(pool);
  }
  // Je ein warmes Licht pro Hofseite, damit der Hof auch am Abend wirklich leuchtet.
  for (const side of [-1, 1]) {
    const light = new THREE.PointLight(0xffc98a, 55, 26, 2);
    light.position.set(DEALER.courtX + side * 8.5, 4.2, DEALER.courtZ + 1);
    group.add(light);
  }

  // Pfeil über dem Eingang, zeigt von weitem auf den Händler.
  const arrow = new THREE.Mesh(
    keepGeo(new THREE.ConeGeometry(1.1, 2.6, 4)),
    keepMat(new THREE.MeshBasicMaterial({ color: 0xfde047 })),
  );
  arrow.rotation.x = Math.PI;
  arrow.position.set(DEALER.doorX, 10.5, DEALER.doorZ);
  arrow.visible = false;
  group.add(arrow);

  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  scene.add(group);

  return {
    group,
    arrow,
    colliders,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      signTex.dispose();
      poolTex.dispose();
      group.removeFromParent();
    },
  };
}
