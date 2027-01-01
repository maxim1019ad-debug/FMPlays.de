import * as THREE from 'three';
import { WORKSHOP } from '../sim/track.ts';

export interface WorkshopVisual {
  group: THREE.Group;
  /** Kollisionsflächen (Halle, Hebebühne, Reifenstapel) für world.isBlocked. */
  colliders: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  dispose(): void;
}

function makeSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 180;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 180);
    grad.addColorStop(0, '#163125');
    grad.addColorStop(1, '#0a1711');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 180);
    ctx.strokeStyle = '#f2b632';
    ctx.lineWidth = 7;
    ctx.strokeRect(10, 10, 1004, 160);
    ctx.fillStyle = '#f7c64a';
    ctx.font = 'italic 900 94px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WERKSTATT', 512, 76);
    ctx.fillStyle = '#e9e2d2';
    ctx.font = '700 26px Arial, Helvetica, sans-serif';
    ctx.fillText('MOTOR  ·  REIFEN  ·  FAHRWERK  ·  LACK', 512, 146);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFasciaTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2b632';
    ctx.fillRect(0, 0, 1024, 96);
    ctx.fillStyle = '#1a1206';
    ctx.font = 'italic 900 54px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KURVENWERK WERKSTATT', 512, 50);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Baut die Werkstatt „Kurvenwerk“ (v1.25): Halle mit Rolltor, Hebebühne, Reifenstapeln und Schild. */
export function buildWorkshop(scene: THREE.Scene): WorkshopVisual {
  const group = new THREE.Group();
  group.name = 'werkstatt-kurvenwerk';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const colliders: WorkshopVisual['colliders'] = [];
  const keepGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const keepMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const keepTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const { x, z, w, d } = WORKSHOP;
  const frontZ = z - d / 2;
  const slabY = 0.035;

  // Hof und Zufahrt: heller Beton, damit die Einfahrt von der Straße klar zu erkennen ist.
  const courtMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.94, metalness: 0.03 }));
  const court = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(WORKSHOP.courtW, 0.07, WORKSHOP.courtD)), courtMat);
  court.position.set(WORKSHOP.courtX, slabY, WORKSHOP.courtZ);
  court.receiveShadow = true;
  group.add(court);
  // Zufahrtsstreifen von der Straße bis zum Rolltor.
  const drive = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(8.6, 0.075, 3.4)), courtMat);
  drive.position.set(WORKSHOP.doorX, slabY + 0.005, WORKSHOP.courtZ - WORKSHOP.courtD / 2 - 1.0);
  drive.receiveShadow = true;
  group.add(drive);

  const lineMat = keepMat(new THREE.MeshBasicMaterial({ color: 0xe8c35a }));
  // Parkbegrenzungen vor dem Rolltor.
  for (const dx of [-3.9, 3.9]) {
    const line = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(0.16, 0.02, 6.2)), lineMat);
    line.position.set(WORKSHOP.doorX + dx, slabY + 0.055, 188.7);
    group.add(line);
  }
  // Pfeil auf der Zufahrt: zeigt zur Werkstatt (nach Norden / +z).
  const arrowMat = keepMat(new THREE.MeshBasicMaterial({ color: 0xf2b632 }));
  const arrowShaft = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(0.34, 0.02, 1.7)), arrowMat);
  arrowShaft.position.set(WORKSHOP.doorX, slabY + 0.06, 185.5);
  group.add(arrowShaft);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(0.28, 0.02, 1.05)), arrowMat);
    wing.position.set(WORKSHOP.doorX + side * 0.38, slabY + 0.06, 186.15);
    wing.rotation.y = side * 0.72;
    group.add(wing);
  }
  // Schwarz-gelbe Warnschwelle direkt vor dem Rolltor.
  for (let i = 0; i < 10; i += 1) {
    const stripe = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(0.78, 0.025, 0.34)), i % 2 === 0 ? arrowMat : keepMat(new THREE.MeshBasicMaterial({ color: 0x14171a })));
    stripe.position.set(WORKSHOP.doorX - 3.51 + i * 0.78, slabY + 0.06, 191.7);
    group.add(stripe);
  }

  // Halle: dunkelgrüner Baukörper mit elfenbeinerner Fascia.
  const bodyMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x213b2e, roughness: 0.62, metalness: 0.18 }));
  const body = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(w, 6.6, d)), bodyMat);
  body.position.set(x, 3.3 + slabY, z);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  const roofMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x121a16, roughness: 0.75, metalness: 0.15 }));
  const roof = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(w + 1.0, 0.4, d + 1.0)), roofMat);
  roof.position.set(x, 6.8 + slabY, z);
  roof.castShadow = true;
  group.add(roof);
  // Sockelstreifen aus Beton.
  const plinthMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x8d928d, roughness: 0.9 }));
  const plinth = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(w + 0.16, 0.55, d + 0.16)), plinthMat);
  plinth.position.set(x, 0.275 + slabY, z);
  group.add(plinth);

  // Rolltor: dunkler Rahmen, Lamellen, seitliche Führungsschienen.
  const frameMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x0e1210, roughness: 0.45, metalness: 0.5 }));
  const doorW = 7.5;
  const doorH = 4.35;
  const doorZ = frontZ - 0.12;
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(0.34, doorH + 0.5, 0.36)), frameMat);
    rail.position.set(x + side * (doorW / 2 + 0.17), (doorH + 0.5) / 2 + slabY, doorZ);
    group.add(rail);
  }
  const lintel = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(doorW + 0.9, 0.42, 0.5)), frameMat);
  lintel.position.set(x, doorH + 0.55 + slabY, doorZ);
  group.add(lintel);
  const slatMats = [
    keepMat(new THREE.MeshStandardMaterial({ color: 0x4a5a51, roughness: 0.5, metalness: 0.35 })),
    keepMat(new THREE.MeshStandardMaterial({ color: 0x34423b, roughness: 0.55, metalness: 0.35 })),
  ];
  const slatCount = 10;
  for (let i = 0; i < slatCount; i += 1) {
    const slat = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(doorW, doorH / slatCount - 0.035, 0.16)), slatMats[i % 2]!);
    slat.position.set(x, slabY + 0.22 + (i + 0.5) * (doorH / slatCount), doorZ);
    group.add(slat);
  }
  // Kleine Fenster neben dem Rolltor.
  const windowMat = keepMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c2a35,
      emissive: 0xffd28a,
      emissiveIntensity: 0.6,
      roughness: 0.08,
      metalness: 0.45,
    }),
  );
  for (const side of [-1, 1]) {
    const win = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(2.4, 1.25, 0.16)), windowMat);
    win.position.set(x + side * 6.9, 2.45 + slabY, frontZ - 0.08);
    group.add(win);
    for (const bx of [-1.22, 0, 1.22]) {
      const bar = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(0.1, 1.4, 0.24)), frameMat);
      bar.position.set(x + side * 6.9 + bx, 2.45 + slabY, frontZ - 0.12);
      group.add(bar);
    }
  }

  // Fascia-Band über dem Tor mit Schrift.
  const fasciaTex = keepTex(makeFasciaTexture());
  const fasciaMat = keepMat(
    new THREE.MeshStandardMaterial({ map: fasciaTex, emissive: 0xffffff, emissiveMap: fasciaTex, emissiveIntensity: 0.55, roughness: 0.5, metalness: 0.15 }),
  );
  const fascia = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(w + 0.4, 0.8, 0.5)), fasciaMat);
  fascia.position.set(x, 5.55 + slabY, frontZ - 0.14);
  group.add(fascia);

  // Großes Schild „WERKSTATT“ auf dem Dach, von der Straße gut lesbar.
  const signTex = keepTex(makeSignTexture());
  const signMat = keepMat(
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 1.25,
      roughness: 0.45,
      metalness: 0.1,
    }),
  );
  const sign = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(13.4, 2.36, 0.28)), signMat);
  sign.position.set(x, 8.35 + slabY, frontZ + 0.55);
  sign.rotation.x = -0.14;
  sign.castShadow = true;
  group.add(sign);
  for (const side of [-1, 1]) {
    const support = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(0.22, 1.5, 0.22)), frameMat);
    support.position.set(x + side * 5.1, 7.15 + slabY, frontZ + 0.35);
    group.add(support);
  }
  // Zwei kleine Warnleuchten am Dachrand.
  const beaconMat = keepMat(new THREE.MeshBasicMaterial({ color: 0xffb347 }));
  for (const side of [-1, 1]) {
    const beacon = new THREE.Mesh(keepGeo(new THREE.SphereGeometry(0.16, 10, 8)), beaconMat);
    beacon.position.set(x + side * 9.2, 7.1 + slabY, frontZ - 0.1);
    group.add(beacon);
  }

  // Warme Hof- und Torlampen.
  const bulbMat = keepMat(new THREE.MeshBasicMaterial({ color: 0xffe2a8 }));
  const bulbGeo = keepGeo(new THREE.SphereGeometry(0.16, 10, 8));
  for (const lx of [x - 5.1, x + 5.1]) {
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(lx, 4.9 + slabY, frontZ - 0.45);
    group.add(bulb);
  }
  for (const side of [-1, 1]) {
    const light = new THREE.PointLight(0xffc98a, 42, 20, 2);
    light.position.set(x + side * 4.6, 4.6, 189.5);
    group.add(light);
  }

  // Hebebühne auf der rechten Hofseite: zwei Säulen, Querträger, Plattform mit Auto.
  const liftX = 12.7;
  const liftZ = 187.8;
  const steelMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x242a2d, roughness: 0.42, metalness: 0.65 }));
  const liftAccent = keepMat(new THREE.MeshStandardMaterial({ color: 0xf2b632, roughness: 0.45, metalness: 0.35 }));
  const postGeo = keepGeo(new THREE.BoxGeometry(0.38, 3.3, 0.5));
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, steelMat);
    post.position.set(liftX + side * 1.15, 1.65 + slabY, liftZ);
    post.castShadow = true;
    group.add(post);
    const foot = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(0.7, 0.18, 0.8)), liftAccent);
    foot.position.set(liftX + side * 1.15, 0.09 + slabY, liftZ);
    group.add(foot);
  }
  const beam = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(2.75, 0.32, 0.45)), steelMat);
  beam.position.set(liftX, 3.35 + slabY, liftZ);
  beam.castShadow = true;
  group.add(beam);
  const platform = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(2.35, 0.2, 4.7)), steelMat);
  platform.position.set(liftX, 1.02 + slabY, liftZ);
  platform.castShadow = true;
  group.add(platform);
  for (const side of [-1, 1]) {
    const ramp = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(0.28, 0.12, 1.15)), liftAccent);
    ramp.position.set(liftX + side * 0.8, 0.92 + slabY, liftZ - 2.85);
    ramp.rotation.x = 0.16;
    group.add(ramp);
  }
  // Einfaches Auto auf der Bühne (keine echten Vorbilder).
  const carPaint = keepMat(new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.32, metalness: 0.55, envMapIntensity: 1.2 }));
  const carGlass = keepMat(new THREE.MeshStandardMaterial({ color: 0x0e151d, roughness: 0.15, metalness: 0.6 }));
  const carWheel = keepMat(new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.9 }));
  const liftCar = new THREE.Group();
  const carBody = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(1.72, 0.5, 3.9)), carPaint);
  carBody.position.y = 1.57;
  carBody.castShadow = true;
  liftCar.add(carBody);
  const carCabin = new THREE.Mesh(keepGeo(new THREE.BoxGeometry(1.46, 0.42, 1.8)), carGlass);
  carCabin.position.set(0, 1.98, -0.15);
  liftCar.add(carCabin);
  const wheelGeo = keepGeo(new THREE.CylinderGeometry(0.31, 0.31, 0.22, 12));
  for (const wx of [-0.82, 0.82]) {
    for (const wz of [-1.22, 1.25]) {
      const wheel = new THREE.Mesh(wheelGeo, carWheel);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 1.42, wz);
      liftCar.add(wheel);
    }
  }
  liftCar.position.set(liftX, slabY, liftZ);
  liftCar.rotation.y = 0.1;
  group.add(liftCar);
  colliders.push({ minX: liftX - 1.75, maxX: liftX + 1.75, minZ: liftZ - 3.35, maxZ: liftZ + 2.65 });

  // Reifenstapel auf der linken Hofseite.
  const rubberMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x131517, roughness: 0.92 }));
  const treadMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x2b2e31, roughness: 0.85 }));
  const tireGeo = keepGeo(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 14));
  const hubGeo = keepGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 10));
  const stacks: Array<[number, number, number]> = [
    [-3.2, 185.6, 3],
    [-3.2, 187.0, 4],
    [-3.2, 188.4, 2],
  ];
  for (const [sx, sz, count] of stacks) {
    for (let i = 0; i < count; i += 1) {
      const tire = new THREE.Mesh(tireGeo, i % 2 === 0 ? rubberMat : treadMat);
      tire.position.set(sx, 0.19 + i * 0.3, sz);
      tire.rotation.y = i * 0.37;
      tire.castShadow = true;
      group.add(tire);
      const hub = new THREE.Mesh(hubGeo, rubberMat);
      hub.position.set(sx, 0.19 + i * 0.3, sz);
      group.add(hub);
    }
    colliders.push({ minX: sx - 0.6, maxX: sx + 0.6, minZ: sz - 0.6, maxZ: sz + 0.6 });
  }
  // Ölfässer neben der Halle.
  const barrelMat = keepMat(new THREE.MeshStandardMaterial({ color: 0x7a2d1e, roughness: 0.55, metalness: 0.45 }));
  const barrelGeo = keepGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.92, 12));
  for (const [bx, bz] of [[-3.6, 191.3], [-2.75, 191.55]]) {
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.position.set(bx, 0.5 + slabY, bz);
    barrel.castShadow = true;
    group.add(barrel);
  }

  // Kollision der Halle: solide, damit man nicht durch Wände oder Rolltor fährt.
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });

  scene.add(group);

  return {
    group,
    colliders,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      group.removeFromParent();
    },
  };
}
