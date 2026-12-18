import * as THREE from 'three';

/**
 * Feste Object-Pools für alle Fahrzeug-Effekte. Im Loop wird nichts neu erzeugt:
 * - Skidmarks als InstancedMesh (Ringpuffer)
 * - Reifenqualm, Funken, Auspuffflammen, Schadensrauch als Sprite-Pools
 * - Explosion mit Blitz-Sprites und Shockwave-Ring
 * - Trümmer als InstancedMesh mit einfacher Ballistik
 */

type SpriteKind = 'smoke' | 'spark' | 'flame' | 'flash';

interface SpriteParticle {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  sizeStart: number;
  sizeEnd: number;
  opacityStart: number;
  drag: number;
  gravity: number;
}

interface RingParticle {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  sizeStart: number;
  sizeEnd: number;
}

interface DebrisParticle {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  rvx: number;
  rvy: number;
  rvz: number;
  scale: number;
}

function makeSoftTexture(size: number, inner: string, outer: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(0.55, outer);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeSkidTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 32, 0);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(0.25, 'rgba(0,0,0,0.85)');
    gradient.addColorStop(0.75, 'rgba(0,0,0,0.85)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 32, 64);
    const fade = ctx.createLinearGradient(0, 0, 0, 64);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(0.2, 'rgba(0,0,0,1)');
    fade.addColorStop(0.8, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 32, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  return texture;
}

function makeRingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(64, 64, 30, 64, 64, 62);
    gradient.addColorStop(0, 'rgba(255,220,160,0)');
    gradient.addColorStop(0.72, 'rgba(255,200,120,0.15)');
    gradient.addColorStop(0.88, 'rgba(255,235,200,0.95)');
    gradient.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class VehicleEffects {
  readonly root = new THREE.Group();

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  private readonly skidMesh: THREE.InstancedMesh;
  private readonly skidCapacity: number;
  private skidCursor = 0;
  private readonly skidDummy = new THREE.Object3D();

  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly debrisCapacity: number;
  private readonly debris: DebrisParticle[] = [];
  private readonly debrisDummy = new THREE.Object3D();

  private readonly sprites: Record<SpriteKind, SpriteParticle[]> = {
    smoke: [],
    spark: [],
    flame: [],
    flash: [],
  };
  private readonly spriteCursor: Record<SpriteKind, number> = { smoke: 0, spark: 0, flame: 0, flash: 0 };

  private readonly rings: RingParticle[] = [];
  private ringCursor = 0;

  private readonly smokeTint = new THREE.Color(0.72, 0.72, 0.74);
  private readonly damageTint = new THREE.Color(0.16, 0.16, 0.17);
  private readonly time = 0;

  constructor(scene: THREE.Scene, budget = 600) {
    this.root.name = 'VehicleEffects';
    scene.add(this.root);
    const scale = Math.max(0.45, Math.min(1.4, budget / 600));

    // ------------------------------------------------------------ Skidmarks
    this.skidCapacity = Math.round(220 * scale);
    const skidTexture = makeSkidTexture();
    this.textures.push(skidTexture);
    const skidGeometry = new THREE.PlaneGeometry(1, 1);
    skidGeometry.rotateX(-Math.PI / 2);
    this.geometries.push(skidGeometry);
    const skidMaterial = new THREE.MeshBasicMaterial({
      map: skidTexture,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      color: 0x000000,
    });
    skidMaterial.toneMapped = false;
    this.materials.push(skidMaterial);
    this.skidMesh = new THREE.InstancedMesh(skidGeometry, skidMaterial, this.skidCapacity);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.renderOrder = 1;
    this.skidDummy.scale.set(0, 0, 0);
    this.skidDummy.updateMatrix();
    for (let i = 0; i < this.skidCapacity; i += 1) {
      this.skidMesh.setMatrixAt(i, this.skidDummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.root.add(this.skidMesh);

    // ------------------------------------------------------------ Sprite-Pools
    const soft = makeSoftTexture(64, 'rgba(255,255,255,1)', 'rgba(255,255,255,0.45)');
    const glow = makeSoftTexture(64, 'rgba(255,255,255,1)', 'rgba(255,255,255,0.25)');
    this.textures.push(soft, glow);

    this.createSpritePool('smoke', Math.round(56 * scale), soft, THREE.NormalBlending, 0.3);
    this.createSpritePool('spark', Math.round(46 * scale), glow, THREE.AdditiveBlending, 0.35);
    this.createSpritePool('flame', Math.round(26 * scale), glow, THREE.AdditiveBlending, 0.35);
    this.createSpritePool('flash', 4, glow, THREE.AdditiveBlending, 0.35);

    // ------------------------------------------------------------ Shockwave-Ringe
    const ringTexture = makeRingTexture();
    this.textures.push(ringTexture);
    const ringGeometry = new THREE.PlaneGeometry(1, 1);
    ringGeometry.rotateX(-Math.PI / 2);
    this.geometries.push(ringGeometry);
    for (let i = 0; i < 3; i += 1) {
      const material = new THREE.MeshBasicMaterial({
        map: ringTexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      material.toneMapped = false;
      this.materials.push(material);
      const mesh = new THREE.Mesh(ringGeometry, material);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.root.add(mesh);
      this.rings.push({ mesh, material, active: false, life: 0, maxLife: 0, sizeStart: 1, sizeEnd: 1 });
    }

    // ------------------------------------------------------------ Trümmer
    this.debrisCapacity = Math.round(40 * scale);
    const debrisGeometry = new THREE.BoxGeometry(0.22, 0.14, 0.26);
    this.geometries.push(debrisGeometry);
    const debrisMaterial = new THREE.MeshStandardMaterial({ color: 0x25272b, roughness: 0.7, metalness: 0.45 });
    this.materials.push(debrisMaterial);
    this.debrisMesh = new THREE.InstancedMesh(debrisGeometry, debrisMaterial, this.debrisCapacity);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.castShadow = false;
    this.debrisDummy.scale.set(0, 0, 0);
    this.debrisDummy.updateMatrix();
    for (let i = 0; i < this.debrisCapacity; i += 1) {
      this.debrisMesh.setMatrixAt(i, this.debrisDummy.matrix);
      this.debris.push({
        active: false,
        life: 0,
        maxLife: 0,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        rvx: 0,
        rvy: 0,
        rvz: 0,
        scale: 1,
      });
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    this.root.add(this.debrisMesh);
  }

  private createSpritePool(
    kind: SpriteKind,
    count: number,
    texture: THREE.Texture,
    blending: THREE.Blending,
    depthTestOffset: number,
  ): void {
    for (let i = 0; i < count; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending,
        fog: kind === 'smoke',
      });
      material.toneMapped = false;
      this.materials.push(material);
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      sprite.renderOrder = kind === 'smoke' ? 2 : 3;
      this.root.add(sprite);
      this.sprites[kind].push({
        sprite,
        material,
        active: false,
        life: 0,
        maxLife: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        sizeStart: 1,
        sizeEnd: 1,
        opacityStart: 1,
        drag: 0,
        gravity: 0,
      });
    }
    void depthTestOffset;
  }

  private spawnSprite(
    kind: SpriteKind,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    sizeStart: number,
    sizeEnd: number,
    opacity: number,
    color: THREE.Color,
    drag: number,
    gravity: number,
  ): void {
    const pool = this.sprites[kind];
    if (pool.length === 0) return;
    const index = this.spriteCursor[kind] % pool.length;
    this.spriteCursor[kind] = (index + 1) % pool.length;
    const p = pool[index]!;
    p.active = true;
    p.life = life;
    p.maxLife = life;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.sizeStart = sizeStart;
    p.sizeEnd = sizeEnd;
    p.opacityStart = opacity;
    p.drag = drag;
    p.gravity = gravity;
    p.material.color.copy(color);
    p.material.opacity = opacity;
    p.sprite.position.set(x, y, z);
    p.sprite.scale.setScalar(sizeStart);
    p.sprite.visible = true;
  }

  /** Ein einzelner Skidmark-Abschnitt (Position in Welt, Länge in Fahrtrichtung). */
  dropSkid(x: number, z: number, heading: number, width: number, length: number): void {
    const dummy = this.skidDummy;
    dummy.position.set(x, 0.025, z);
    dummy.rotation.set(0, heading, 0);
    dummy.scale.set(width, 1, length);
    dummy.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidCursor, dummy.matrix);
    this.skidCursor = (this.skidCursor + 1) % this.skidCapacity;
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  spawnTireSmoke(x: number, y: number, z: number, intensity: number): void {
    const c = this.smokeTint;
    const spread = 0.5 + intensity * 0.9;
    this.spawnSprite(
      'smoke',
      x + (Math.random() - 0.5) * 0.3,
      y,
      z + (Math.random() - 0.5) * 0.3,
      (Math.random() - 0.5) * spread,
      0.7 + Math.random() * 0.9,
      (Math.random() - 0.5) * spread,
      0.75 + Math.random() * 0.5,
      0.3,
      1.3 + intensity * 0.9,
      0.28 * (0.5 + intensity * 0.5),
      c,
      1.6,
      -0.1,
    );
  }

  spawnDamageSmoke(x: number, y: number, z: number, heavy: boolean): void {
    this.spawnSprite(
      'smoke',
      x + (Math.random() - 0.5) * 0.2,
      y,
      z + (Math.random() - 0.5) * 0.2,
      (Math.random() - 0.5) * 0.4,
      1.1 + Math.random() * 0.7,
      (Math.random() - 0.5) * 0.4,
      heavy ? 1.3 : 1.0,
      0.25,
      heavy ? 2.2 : 1.5,
      heavy ? 0.55 : 0.36,
      this.damageTint,
      0.8,
      -0.15,
    );
  }

  spawnCollisionSparks(x: number, y: number, z: number, strength: number): void {
    const count = Math.round(4 + Math.min(10, strength * 0.9));
    const hot = new THREE.Color(1, 0.72, 0.25);
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = 2.5 + Math.random() * 4.5;
      this.spawnSprite(
        'spark',
        x,
        y + Math.random() * 0.4,
        z,
        Math.cos(a) * s,
        1.2 + Math.random() * 3.2,
        Math.sin(a) * s,
        0.22 + Math.random() * 0.25,
        0.12,
        0.02,
        0.95,
        hot,
        0.8,
        9.5,
      );
    }
  }

  spawnExhaustFlame(x: number, y: number, z: number, dirX: number, dirZ: number, nitro: boolean): void {
    const color = nitro ? new THREE.Color(0.55, 0.72, 1) : new THREE.Color(1, 0.55, 0.16);
    this.spawnSprite(
      'flame',
      x,
      y,
      z,
      dirX * (2.5 + Math.random() * 2) + (Math.random() - 0.5) * 0.6,
      0.3 + Math.random() * 0.4,
      dirZ * (2.5 + Math.random() * 2) + (Math.random() - 0.5) * 0.6,
      0.12 + Math.random() * 0.08,
      nitro ? 0.42 : 0.3,
      0.08,
      0.9,
      color,
      2.5,
      0,
    );
  }

  /** Explosion: Blitz, Feuerbälle, Rauchwolke, Shockwave-Ring(e) und Trümmer. */
  spawnExplosion(x: number, y: number, z: number): void {
    const hot = new THREE.Color(1, 0.85, 0.5);
    const fire = new THREE.Color(1, 0.45, 0.12);
    const dark = new THREE.Color(0.18, 0.17, 0.17);
    this.spawnSprite('flash', x, y + 1.0, z, 0, 0, 0, 0.28, 2.5, 11, 1, hot, 0, 0);
    for (let i = 0; i < 10; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = 1.5 + Math.random() * 5;
      this.spawnSprite(
        'flame',
        x + (Math.random() - 0.5) * 1.4,
        y + 0.5 + Math.random() * 1.4,
        z + (Math.random() - 0.5) * 1.4,
        Math.cos(a) * s,
        2 + Math.random() * 4.5,
        Math.sin(a) * s,
        0.55 + Math.random() * 0.5,
        1.2,
        3.8,
        0.95,
        i % 2 === 0 ? fire : hot,
        1.4,
        -1.2,
      );
    }
    for (let i = 0; i < 12; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 3.5;
      this.spawnSprite(
        'smoke',
        x + (Math.random() - 0.5) * 2,
        y + 0.8 + Math.random() * 1.8,
        z + (Math.random() - 0.5) * 2,
        Math.cos(a) * s,
        1.5 + Math.random() * 2.5,
        Math.sin(a) * s,
        1.8 + Math.random() * 1.4,
        1.5,
        5.5 + Math.random() * 2.5,
        0.62,
        dark,
        0.9,
        -0.35,
      );
    }
    this.spawnRing(x, y + 0.1, z, 1.5, 22, 0.55);
    this.spawnRing(x, y + 0.14, z, 0.8, 13, 0.75);
    this.spawnDebris(x, y + 0.6, z, 22);
  }

  private spawnRing(x: number, y: number, z: number, sizeStart: number, sizeEnd: number, life: number): void {
    if (this.rings.length === 0) return;
    const ring = this.rings[this.ringCursor % this.rings.length]!;
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    ring.active = true;
    ring.life = life;
    ring.maxLife = life;
    ring.sizeStart = sizeStart;
    ring.sizeEnd = sizeEnd;
    ring.mesh.position.set(x, y, z);
    ring.mesh.scale.setScalar(sizeStart);
    ring.mesh.rotation.set(0, Math.random() * Math.PI, 0);
    ring.material.opacity = 0.95;
    ring.mesh.visible = true;
  }

  private spawnDebris(x: number, y: number, z: number, count: number): void {
    const pieces = Math.min(count, this.debris.length);
    for (let n = 0; n < pieces; n += 1) {
      const d = this.debris[n]!;
      const a = Math.random() * Math.PI * 2;
      const s = 2.5 + Math.random() * 7;
      d.active = true;
      d.life = 2.6 + Math.random() * 1.6;
      d.maxLife = d.life;
      d.x = x + (Math.random() - 0.5) * 1.2;
      d.y = y + Math.random() * 0.8;
      d.z = z + (Math.random() - 0.5) * 1.2;
      d.vx = Math.cos(a) * s;
      d.vy = 3 + Math.random() * 7;
      d.vz = Math.sin(a) * s;
      d.rx = Math.random() * 6;
      d.ry = Math.random() * 6;
      d.rz = Math.random() * 6;
      d.rvx = (Math.random() - 0.5) * 12;
      d.rvy = (Math.random() - 0.5) * 12;
      d.rvz = (Math.random() - 0.5) * 12;
      d.scale = 0.6 + Math.random() * 1.1;
    }
  }

  update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);

    // Sprites
    const kinds: SpriteKind[] = ['smoke', 'spark', 'flame', 'flash'];
    for (const kind of kinds) {
      const pool = this.sprites[kind];
      for (let i = 0; i < pool.length; i += 1) {
        const p = pool[i]!;
        if (!p.active) continue;
        p.life -= safeDt;
        if (p.life <= 0) {
          p.active = false;
          p.sprite.visible = false;
          continue;
        }
        const t = 1 - p.life / p.maxLife;
        const damp = Math.exp(-p.drag * safeDt);
        p.vx *= damp;
        p.vy = p.vy * damp - p.gravity * safeDt;
        p.vz *= damp;
        p.sprite.position.x += p.vx * safeDt;
        p.sprite.position.y += p.vy * safeDt;
        p.sprite.position.z += p.vz * safeDt;
        if (p.sprite.position.y < 0.05) {
          p.sprite.position.y = 0.05;
          p.vy = 0;
        }
        const size = p.sizeStart + (p.sizeEnd - p.sizeStart) * t;
        p.sprite.scale.setScalar(size);
        const fadeOut = kind === 'smoke' ? 1 - t * t : 1 - t;
        p.material.opacity = p.opacityStart * Math.max(0, fadeOut);
      }
    }

    // Shockwave-Ringe
    for (const ring of this.rings) {
      if (!ring.active) continue;
      ring.life -= safeDt;
      if (ring.life <= 0) {
        ring.active = false;
        ring.mesh.visible = false;
        continue;
      }
      const t = 1 - ring.life / ring.maxLife;
      const eased = 1 - (1 - t) * (1 - t);
      const size = ring.sizeStart + (ring.sizeEnd - ring.sizeStart) * eased;
      ring.mesh.scale.setScalar(size);
      ring.material.opacity = (1 - t) * 0.95;
    }

    // Trümmer
    let debrisDirty = false;
    const dummy = this.debrisDummy;
    for (let i = 0; i < this.debris.length; i += 1) {
      const d = this.debris[i]!;
      if (!d.active) continue;
      debrisDirty = true;
      d.life -= safeDt;
      if (d.life <= 0) {
        d.active = false;
        dummy.position.set(0, -10, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      d.vy -= 14 * safeDt;
      d.x += d.vx * safeDt;
      d.y += d.vy * safeDt;
      d.z += d.vz * safeDt;
      if (d.y < 0.12) {
        d.y = 0.12;
        d.vy = Math.abs(d.vy) * 0.32;
        d.vx *= 0.68;
        d.vz *= 0.68;
        d.rvx *= 0.6;
        d.rvy *= 0.6;
        d.rvz *= 0.6;
      }
      d.rx += d.rvx * safeDt;
      d.ry += d.rvy * safeDt;
      d.rz += d.rvz * safeDt;
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(d.rx, d.ry, d.rz);
      const fade = Math.min(1, d.life / 0.5);
      dummy.scale.setScalar(d.scale * fade);
      dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, dummy.matrix);
    }
    if (debrisDirty) this.debrisMesh.instanceMatrix.needsUpdate = true;

    void this.time;
  }

  dispose(): void {
    for (const sprite of [...this.sprites.smoke, ...this.sprites.spark, ...this.sprites.flame, ...this.sprites.flash]) {
      this.root.remove(sprite.sprite);
    }
    for (const ring of this.rings) this.root.remove(ring.mesh);
    this.root.remove(this.skidMesh);
    this.root.remove(this.debrisMesh);
    this.skidMesh.dispose();
    this.debrisMesh.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    this.root.removeFromParent();
  }
}
