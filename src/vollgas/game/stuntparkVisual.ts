import * as THREE from 'three';
import type { VollgasAssets } from './assets.ts';
import {
  STUNTPARK_BOUNDS,
  STUNTPARK_CONTAINER,
  STUNTPARK_ENTRANCE,
  STUNTPARK_LANDINGS,
  STUNTPARK_RAMPS,
  type StuntRamp,
} from '../sim/stuntpark.ts';

/**
 * Vollgas v1.22: Stuntpark sichtbar machen.
 * Asphaltflaeche, drei Schanzen mit Streifen, doppelte Landung, Containerstapel,
 * Flutlicht, Reifenstapel, Zuschauerbaender, Warnschilder – Palette Gruenschwarz/Elfenbein/Gold.
 */

interface InstBox {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  yaw: number;
  color?: number;
}

function makeTextTexture(lines: string[], opts: { bg?: string; fg?: string; accent?: string } = {}): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);
  ctx.fillStyle = opts.bg ?? '#16211a';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = opts.accent ?? '#c6a15b';
  ctx.lineWidth = 16;
  ctx.strokeRect(10, 10, 492, 236);
  ctx.fillStyle = opts.fg ?? '#f3efe4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const n = Math.max(1, lines.length);
  lines.forEach((line, i) => {
    const size = i === 0 ? (n > 1 ? 88 : 104) : 54;
    ctx.font = `900 ${size}px Arial, Helvetica, sans-serif`;
    const y = n === 1 ? 132 : 88 + i * 84;
    ctx.fillText(line, 256, y);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,238,196,0.9)');
    g.addColorStop(0.35, 'rgba(220,190,132,0.35)');
    g.addColorStop(1, 'rgba(220,190,132,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

export function createStuntParkVisual(parent: THREE.Group, _assets: VollgasAssets): { dispose(): void } {
  const group = new THREE.Group();
  group.name = 'stuntpark';
  parent.add(group);
  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(v: T): T => {
    disposables.push(v);
    return v;
  };

  const matAsphalt = keep(new THREE.MeshStandardMaterial({ color: 0x252b27, roughness: 0.92, metalness: 0.04, envMapIntensity: 0.35 }));
  const matConcrete = keep(new THREE.MeshStandardMaterial({ color: 0x6f7168, roughness: 0.9, metalness: 0.06, envMapIntensity: 0.3 }));
  const matDark = keep(new THREE.MeshStandardMaterial({ color: 0x141b16, roughness: 0.75, metalness: 0.25, envMapIntensity: 0.4 }));
  const matGold = keep(new THREE.MeshStandardMaterial({ color: 0xc6a15b, roughness: 0.55, metalness: 0.25, envMapIntensity: 0.5, emissive: 0x2a2114, emissiveIntensity: 0.25 }));
  const matIvory = keep(new THREE.MeshStandardMaterial({ color: 0xf3efe4, roughness: 0.7, metalness: 0.05, envMapIntensity: 0.35 }));
  const matGreen = keep(new THREE.MeshStandardMaterial({ color: 0x2f6b4b, roughness: 0.7, metalness: 0.1, envMapIntensity: 0.35 }));
  const matTire = keep(new THREE.MeshStandardMaterial({ color: 0x141614, roughness: 0.95, metalness: 0.0 }));
  const matLamp = keep(new THREE.MeshStandardMaterial({ color: 0xfff0c4, emissive: 0xffdca0, emissiveIntensity: 2.1, roughness: 0.4 }));
  const matSteel = keep(new THREE.MeshStandardMaterial({ color: 0x3a443d, roughness: 0.55, metalness: 0.6, envMapIntensity: 0.5 }));
  const matContainerA = keep(new THREE.MeshStandardMaterial({ color: 0x263a2d, roughness: 0.78, metalness: 0.25, envMapIntensity: 0.35 }));
  const matContainerB = keep(new THREE.MeshStandardMaterial({ color: 0x8f8567, roughness: 0.8, metalness: 0.2, envMapIntensity: 0.3 }));

  const addBox = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, yaw = 0, name = 'stunt-box'): THREE.Mesh => {
    const geo = keep(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    mesh.name = name;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  const addSign = (lines: string[], w: number, h: number, x: number, y: number, z: number, yaw: number): THREE.Mesh => {
    const tex = keep(makeTextTexture(lines));
    const mat = keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0.05, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.22, side: THREE.DoubleSide }));
    const geo = keep(new THREE.BoxGeometry(w, h, 0.09));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    mesh.name = 'stunt-sign';
    group.add(mesh);
    return mesh;
  };

  // ---------- Flaeche: Parkplatz und Zufahrt ----------
  {
    const cx = (STUNTPARK_BOUNDS.minX + STUNTPARK_BOUNDS.maxX) / 2;
    const cz = (STUNTPARK_BOUNDS.minZ + STUNTPARK_BOUNDS.maxZ) / 2;
    const w = STUNTPARK_BOUNDS.maxX - STUNTPARK_BOUNDS.minX;
    const d = STUNTPARK_BOUNDS.maxZ - STUNTPARK_BOUNDS.minZ;
    addBox(w, 0.16, d, matAsphalt, cx, -0.06, cz, 0, 'stunt-pad');
    const ex = (STUNTPARK_ENTRANCE.minX + STUNTPARK_ENTRANCE.maxX) / 2;
    const ez = (STUNTPARK_ENTRANCE.minZ + STUNTPARK_ENTRANCE.maxZ) / 2;
    addBox(STUNTPARK_ENTRANCE.maxX - STUNTPARK_ENTRANCE.minX, 0.14, STUNTPARK_ENTRANCE.maxZ - STUNTPARK_ENTRANCE.minZ, matAsphalt, ex, -0.07, ez, 0, 'stunt-entrance');
    // Betonkante rund um die Flaeche (nord, sued, ost).
    addBox(w + 2.0, 0.12, 1.8, matConcrete, cx, -0.01, STUNTPARK_BOUNDS.minZ - 0.4, 0, 'stunt-kerb');
    addBox(w + 2.0, 0.12, 1.8, matConcrete, cx, -0.01, STUNTPARK_BOUNDS.maxZ + 0.4, 0, 'stunt-kerb');
    addBox(1.8, 0.12, d + 2.0, matConcrete, STUNTPARK_BOUNDS.maxX + 0.4, -0.01, cz, 0, 'stunt-kerb');
    // Zufahrt: breite Schwelle und Randstreifen.
    addBox(1.4, 0.07, 33, matGold, STUNTPARK_ENTRANCE.minX + 2, 0.015, ez, 0, 'stunt-entry-gate');
    addBox(70, 0.05, 0.8, matConcrete, ex, -0.02, STUNTPARK_ENTRANCE.minZ, 0, 'stunt-entry-kerb');
    addBox(70, 0.05, 0.8, matConcrete, ex, -0.02, STUNTPARK_ENTRANCE.maxZ, 0, 'stunt-entry-kerb');
  }

  // ---------- Streifenmarkierung, Startlinien, Landefelder ----------
  const stripeItems: InstBox[] = [];
  const addStripe = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, color: number): void => {
    stripeItems.push({ x, y, z, sx, sy, sz, yaw, color });
  };
  {
    // Fahrspurtrenner (gestrichelt) zwischen den drei Bahnen.
    for (const zLine of [-87, -52, -17]) {
      for (let x = 268; x < 476; x += 6) {
        addStripe(x, 0.035, zLine, 3.0, 0.025, 0.16, 0, 0xf3efe4);
      }
    }
    // Startlinien und Zielmarken je Bahn.
    for (const zLane of [-104, -70, -34]) {
      addStripe(266, 0.04, zLane, 0.65, 0.03, 18, 0, 0xc6a15b);
      addStripe(262.5, 0.04, zLane, 0.22, 0.03, 18, 0, 0xf3efe4);
    }
    // Diagonale Warnschraffur am Rand.
    for (let x = 268, i = 0; x < 476; x += 4.2, i += 1) {
      const col = i % 2 === 0 ? 0xc6a15b : 0x141b16;
      addStripe(x, 0.04, STUNTPARK_BOUNDS.minZ + 2.6, 2.3, 0.03, 0.55, 0.55, col);
      addStripe(x + 1.4, 0.04, STUNTPARK_BOUNDS.maxZ - 2.6, 2.3, 0.03, 0.55, -0.55, col);
    }
    // Doppelte Landung: Zielstreifen an beiden Landerampen.
    for (const l of STUNTPARK_LANDINGS) {
      for (let i = 0; i < 5; i += 1) {
        const col = i % 2 === 0 ? 0xf3efe4 : 0xc6a15b;
        addStripe(l.x + 1.2 + i * 1.8, 0.02, l.z, 0.55, 0.02, l.width - 1.2, 0, col);
      }
    }
    // Zielfeld hinter der grossen Schanze (Weitenmessung).
    for (let d = 0; d < 4; d += 1) {
      addStripe(372 + d * 6, 0.04, -34, 0.35, 0.03, 11, 0, d % 2 === 0 ? 0xc6a15b : 0xf3efe4);
    }
  }
  {
    const geo = keep(new THREE.BoxGeometry(1, 1, 1));
    const mat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0.02, vertexColors: false }));
    const mesh = new THREE.InstancedMesh(geo, mat, stripeItems.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    stripeItems.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col.setHex(it.color ?? 0xffffff));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true;
    mesh.name = 'stunt-stripes';
    group.add(mesh);
  }

  // ---------- Schanzen ----------
  const buildRamp = (r: StuntRamp): void => {
    const g = new THREE.Group();
    g.name = `stunt-ramp-${r.id}`;
    g.position.set(r.lowX, 0, r.lowZ);
    g.rotation.y = r.yaw;
    const hyp = Math.hypot(r.length, r.height);
    const angle = Math.atan2(r.height, r.length);
    const deckMat = r.inPark ? matDark : matGreen;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(r.width, 0.24, hyp), deckMat);
    deck.position.set(0, r.height / 2 + 0.02, (Math.cos(angle) * r.length) / 2);
    deck.rotation.x = -angle;
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);
    // Seitliche Goldholme.
    for (const sx of [-r.width / 2 + 0.12, r.width / 2 - 0.12]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, hyp), matGold);
      rail.position.set(sx, r.height / 2 + 0.16, (Math.cos(angle) * r.length) / 2);
      rail.rotation.x = -angle;
      g.add(rail);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.22, r.height, 0.28), matSteel);
      back.position.set(sx, r.height / 2, Math.cos(angle) * r.length * 0.98);
      g.add(back);
    }
    // Querstreifen auf der Fahrbahn.
    const bands = 6;
    for (let i = 0; i < bands; i += 1) {
      const t = 0.12 + (0.76 * i) / (bands - 1);
      const band = new THREE.Mesh(new THREE.BoxGeometry(r.width * 0.82, 0.05, 0.6), i % 2 === 0 ? matIvory : matGold);
      band.position.set(0, r.height * t + 0.15, t * Math.cos(angle) * r.length);
      band.rotation.x = -angle;
      g.add(band);
    }
    // Rueckwand mit Warnstreifen.
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(r.width, r.height, 0.32), matGreen);
    backWall.position.set(0, r.height / 2, Math.cos(angle) * r.length + 0.05);
    backWall.castShadow = true;
    g.add(backWall);
    const warning = new THREE.Mesh(new THREE.BoxGeometry(r.width * 0.86, 0.38, 0.06), matGold);
    warning.position.set(0, r.height * 0.62, Math.cos(angle) * r.length + 0.23);
    g.add(warning);
    group.add(g);
    // Schild an der Einfahrt (seitlich neben der Schanze).
    const signZ = r.z + r.width / 2 + 1.4;
    const signX = r.lowX - 2.4;
    addBox(0.14, 2.0, 0.14, matSteel, signX, 1.0, signZ);
    addSign(['ACHTUNG', r.label.toUpperCase()], 2.9, 1.35, signX, 2.15, signZ, -Math.PI / 2);
    void angle;
  };
  for (const r of STUNTPARK_RAMPS) {
    if (r.id === 'old') continue;
    buildRamp(r);
  }

  // ---------- Doppelte Landung (zwei abfallende Rampen) ----------
  for (const [idx, l] of STUNTPARK_LANDINGS.entries()) {
    const g = new THREE.Group();
    g.name = `stunt-landing-${idx + 1}`;
    g.position.set(l.x, 0, l.z);
    g.rotation.y = Math.PI / 2;
    const hyp = Math.hypot(l.length, l.height);
    const angle = Math.atan2(l.height, l.length);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(l.width, 0.22, hyp), matDark);
    deck.position.set(0, l.height / 2, (Math.cos(angle) * l.length) / 2);
    deck.rotation.x = angle;
    deck.receiveShadow = true;
    g.add(deck);
    for (const sx of [-l.width / 2 + 0.1, l.width / 2 - 0.1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, hyp), matGold);
      rail.position.set(sx, l.height / 2 + 0.12, (Math.cos(angle) * l.length) / 2);
      rail.rotation.x = angle;
      g.add(rail);
    }
    const bands = 5;
    for (let i = 0; i < bands; i += 1) {
      const t = (i + 0.5) / bands;
      const band = new THREE.Mesh(new THREE.BoxGeometry(l.width * 0.84, 0.05, 0.55), i % 2 === 0 ? matIvory : matGold);
      band.position.set(0, l.height * (1 - t) + 0.14, t * Math.cos(angle) * l.length);
      band.rotation.x = angle;
      g.add(band);
    }
    group.add(g);
    const signX = l.x - 0.5;
    const signZ = l.z + l.width / 2 + 1.8;
    addBox(0.14, 1.9, 0.14, matSteel, signX, 0.95, signZ);
    addSign(['LANDEZONE', String(idx + 1)], 2.6, 1.2, signX, 2.0, signZ, -Math.PI / 2);
  }

  // ---------- Containerstapel ----------
  {
    const c = STUNTPARK_CONTAINER;
    const addContainer = (y: number, mat: THREE.Material): void => {
      addBox(2.6, 2.59, 6.3, mat, c.x, y, c.z, 0, 'stunt-container');
      // Wellblech-Rippen an beiden Laengsseiten.
      for (let i = -5; i <= 5; i += 1) {
        addBox(0.12, 2.3, 0.16, matSteel, c.x - 1.33, y, c.z + i * 0.52, 0, 'stunt-container-rib');
        addBox(0.12, 2.3, 0.16, matSteel, c.x + 1.33, y, c.z + i * 0.52, 0, 'stunt-container-rib');
      }
      // Goldene Eckrahmen und Tuerstangen.
      addBox(2.72, 0.16, 6.42, matGold, c.x, y - 1.25, c.z, 0, 'stunt-container-rail');
      addBox(2.72, 0.16, 6.42, matGold, c.x, y + 1.25, c.z, 0, 'stunt-container-rail');
      for (const dz of [-2.2, -1.1, 0, 1.1, 2.2]) {
        addBox(0.1, 2.2, 0.1, matSteel, c.x + 1.38, y, c.z + dz, 0, 'stunt-container-bar');
      }
    };
    addContainer(1.32, matContainerA);
    addContainer(3.94, matContainerB);
    // Warnschild vor dem Stapel.
    addBox(0.14, 2.2, 0.14, matSteel, 352, 1.1, -27.0);
    addSign(['ACHTUNG', 'CONTAINER'], 2.8, 1.3, 352, 2.3, -27.0, -Math.PI / 2);
  }

  // ---------- Flutlicht, Reifenstapel, Zuschauerbaender ----------
  {
    const glowTex = keep(makeGlowTexture());
    const glowMat = keep(new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffe6b0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: true }));
    const glowGeo = keep(new THREE.CircleGeometry(14, 24));
    for (const [x, z] of [[278, -124], [474, -124], [278, 4], [474, 4]] as const) {
      addBox(0.38, 11.5, 0.38, matSteel, x, 5.75, z, 0, 'stunt-flood-pole');
      const head = addBox(2.6, 0.5, 1.2, matDark, x, 11.4, z, 0, 'stunt-flood-head');
      head.castShadow = false;
      for (const dx of [-0.7, 0, 0.7]) {
        addBox(0.55, 0.14, 0.95, matLamp, x + dx, 11.1, z, 0, 'stunt-flood-lamp').castShadow = false;
      }
      const glow = new THREE.Mesh(glowGeo, glowMat);
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(x + (x < 370 ? 6 : -6), 0.05, z + (z < -60 ? 6 : -6));
      glow.name = 'stunt-flood-glow';
      group.add(glow);
    }
    // Reifenstapel (instanziert).
    const tirePositions: Array<{ x: number; z: number; n: number }> = [
      { x: 296, z: -116, n: 3 }, { x: 344, z: -116, n: 3 }, { x: 402, z: -116, n: 2 }, { x: 460, z: -116, n: 3 },
      { x: 300, z: -90, n: 2 }, { x: 352, z: -84, n: 3 }, { x: 410, z: -86, n: 2 }, { x: 458, z: -80, n: 2 },
      { x: 300, z: -55, n: 3 }, { x: 350, z: -52, n: 2 }, { x: 402, z: -53, n: 3 }, { x: 456, z: -50, n: 3 },
      { x: 304, z: -20, n: 2 }, { x: 398, z: -18, n: 2 }, { x: 450, z: -18, n: 3 },
    ];
    const tireGeo = keep(new THREE.CylinderGeometry(0.62, 0.62, 0.34, 12));
    const total = tirePositions.reduce((sum, p) => sum + p.n, 0);
    const tires = new THREE.InstancedMesh(tireGeo, matTire, total);
    const dummy = new THREE.Object3D();
    let ti = 0;
    for (const p of tirePositions) {
      for (let k = 0; k < p.n; k += 1) {
        dummy.position.set(p.x + (k % 2 === 0 ? 0 : 0.18), 0.17 + k * 0.34, p.z + (k % 2 === 0 ? 0 : 0.12));
        dummy.rotation.set(0, k * 0.7, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tires.setMatrixAt(ti, dummy.matrix);
        ti += 1;
      }
    }
    tires.instanceMatrix.needsUpdate = true;
    tires.receiveShadow = true;
    tires.name = 'stunt-tires';
    group.add(tires);

    // Zuschauerbaender: Pfosten + goldene/elfenbeinfarbene Banner entlang der Raender.
    const railItems: InstBox[] = [];
    const addPost = (x: number, z: number): void => {
      railItems.push({ x, y: 0.62, z, sx: 0.14, sy: 1.24, sz: 0.14, yaw: 0, color: 0x2f3b34 });
    };
    const addRail = (x: number, z: number, len: number, alongX: boolean, color: number): void => {
      railItems.push({ x, y: 1.05, z, sx: alongX ? len : 0.1, sy: 0.42, sz: alongX ? 0.1 : len, yaw: 0, color });
      railItems.push({ x, y: 0.58, z, sx: alongX ? len : 0.08, sy: 0.12, sz: alongX ? 0.08 : len, yaw: 0, color: 0x8f8567 });
    };
    for (let x = 268; x <= 472; x += 8) {
      addPost(x, STUNTPARK_BOUNDS.minZ + 4.2);
      addPost(x, STUNTPARK_BOUNDS.maxZ - 4.2);
    }
    for (let x = 268; x < 472; x += 8) {
      const col = Math.round((x - 268) / 8) % 2 === 0 ? 0x2f6b4b : 0xc6a15b;
      addRail(x + 4, STUNTPARK_BOUNDS.minZ + 4.2, 7.5, true, col);
      addRail(x + 4, STUNTPARK_BOUNDS.maxZ - 4.2, 7.5, true, col === 0x2f6b4b ? 0xf3efe4 : 0x2f6b4b);
    }
    // Absperrung vor dem Containerstapel (seitlich).
    for (const z of [-41, -27]) {
      for (let x = 346; x <= 376; x += 6) addPost(x, z);
      addRail(361, z, 30, true, 0xc6a15b);
    }
    const rgeo = keep(new THREE.BoxGeometry(1, 1, 1));
    const rmat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.05 }));
    const rails = new THREE.InstancedMesh(rgeo, rmat, railItems.length);
    const dummy2 = new THREE.Object3D();
    const color = new THREE.Color();
    railItems.forEach((it, i) => {
      dummy2.position.set(it.x, it.y, it.z);
      dummy2.rotation.set(0, it.yaw, 0);
      dummy2.scale.set(it.sx, it.sy, it.sz);
      dummy2.updateMatrix();
      rails.setMatrixAt(i, dummy2.matrix);
      rails.setColorAt(i, color.setHex(it.color ?? 0xffffff));
    });
    rails.instanceMatrix.needsUpdate = true;
    if (rails.instanceColor) rails.instanceColor.needsUpdate = true;
    rails.receiveShadow = true;
    rails.name = 'stunt-barriers';
    group.add(rails);

    // Tribuenen-Stufen an der Nordkante.
    for (let step = 0; step < 4; step += 1) {
      addBox(34, 0.42 + step * 0.42, 1.9, step % 2 === 0 ? matGreen : matDark, 372, 0.21 + step * 0.42, STUNTPARK_BOUNDS.minZ + 6.8 + step * 1.7, 0, 'stunt-stand');
    }
  }

  // ---------- Beschilderung: grosses Eingangsschild ----------
  {
    const ex = (STUNTPARK_ENTRANCE.minX + STUNTPARK_ENTRANCE.maxX) / 2;
    const ez = (STUNTPARK_ENTRANCE.minZ + STUNTPARK_ENTRANCE.maxZ) / 2;
    const signX = STUNTPARK_ENTRANCE.minX + 2;
    for (const dz of [-13, 13]) addBox(0.3, 5.6, 0.3, matSteel, signX, 2.8, ez + dz, 0, 'stunt-gate-post');
    addBox(0.22, 0.3, 29, matSteel, signX, 5.1, ez, 0, 'stunt-gate-beam');
    addSign(['STUNT PARK', 'SCHANZEN · LUFT · LANDUNG'], 11.5, 3.4, signX - 0.1, 4.0, ez, -Math.PI / 2);
    addSign(['STUNT PARK'], 3.2, 1.5, 268, 2.8, -14, -Math.PI / 2);
    addBox(0.14, 2.3, 0.14, matSteel, 268.3, 1.1, -14);
  }

  return {
    dispose: () => {
      for (const item of disposables) item.dispose();
      group.removeFromParent();
    },
  };
}
