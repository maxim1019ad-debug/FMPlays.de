import * as THREE from 'three';

const MAX_TRACERS = 96;

/** Leuchtspur-Pool: ein LineSegments-Objekt (1 Draw Call), feste Kapazität. */
export class TracerPool {
  readonly object: THREE.LineSegments;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.LineBasicMaterial;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly fromX = new Float32Array(MAX_TRACERS);
  private readonly fromY = new Float32Array(MAX_TRACERS);
  private readonly fromZ = new Float32Array(MAX_TRACERS);
  private readonly toX = new Float32Array(MAX_TRACERS);
  private readonly toY = new Float32Array(MAX_TRACERS);
  private readonly toZ = new Float32Array(MAX_TRACERS);
  private readonly age = new Float32Array(MAX_TRACERS);
  private readonly life = new Float32Array(MAX_TRACERS);
  private readonly baseR = new Float32Array(MAX_TRACERS);
  private readonly baseG = new Float32Array(MAX_TRACERS);
  private readonly baseB = new Float32Array(MAX_TRACERS);
  private count = 0;

  constructor() {
    this.positions = new Float32Array(MAX_TRACERS * 6);
    this.colors = new Float32Array(MAX_TRACERS * 6);
    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);
    this.geometry.setDrawRange(0, 0);
    this.material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
    });
    this.object = new THREE.LineSegments(this.geometry, this.material);
    this.object.name = 'VfxTracers';
    this.object.frustumCulled = false;
    this.object.renderOrder = 11;
  }

  get activeCount(): number {
    return this.count;
  }

  spawn(
    fx: number, fy: number, fz: number,
    tx: number, ty: number, tz: number,
    life = 0.085,
    r = 2.8, g = 2.2, b = 1.1,
  ): void {
    if (this.count >= MAX_TRACERS) return;
    const i = this.count;
    this.count += 1;
    this.fromX[i] = fx;
    this.fromY[i] = fy;
    this.fromZ[i] = fz;
    this.toX[i] = tx;
    this.toY[i] = ty;
    this.toZ[i] = tz;
    this.age[i] = 0;
    this.life[i] = life;
    this.baseR[i] = r;
    this.baseG[i] = g;
    this.baseB[i] = b;
  }

  update(dt: number): void {
    const step = Math.min(Math.max(dt, 0), 0.1);
    let i = 0;
    while (i < this.count) {
      this.age[i] = this.age[i]! + step;
      if (this.age[i]! >= this.life[i]!) {
        const last = this.count - 1;
        if (i !== last) {
          this.fromX[i] = this.fromX[last]!;
          this.fromY[i] = this.fromY[last]!;
          this.fromZ[i] = this.fromZ[last]!;
          this.toX[i] = this.toX[last]!;
          this.toY[i] = this.toY[last]!;
          this.toZ[i] = this.toZ[last]!;
          this.age[i] = this.age[last]!;
          this.life[i] = this.life[last]!;
          this.baseR[i] = this.baseR[last]!;
          this.baseG[i] = this.baseG[last]!;
          this.baseB[i] = this.baseB[last]!;
        }
        this.count = last;
        continue;
      }
      i += 1;
    }
    for (let k = 0; k < this.count; k += 1) {
      const t = this.age[k]! / this.life[k]!;
      const fade = 1 - t;
      // Die Spur wandert leicht in Schussrichtung (Kopf nach vorn, Schweif bleibt).
      const p6 = k * 6;
      const headT = Math.min(1, 0.55 + t * 0.9);
      const tailT = Math.min(1, t * 1.4);
      this.positions[p6] = this.fromX[k]! + (this.toX[k]! - this.fromX[k]!) * headT;
      this.positions[p6 + 1] = this.fromY[k]! + (this.toY[k]! - this.fromY[k]!) * headT;
      this.positions[p6 + 2] = this.fromZ[k]! + (this.toZ[k]! - this.fromZ[k]!) * headT;
      this.positions[p6 + 3] = this.fromX[k]! + (this.toX[k]! - this.fromX[k]!) * tailT;
      this.positions[p6 + 4] = this.fromY[k]! + (this.toY[k]! - this.fromY[k]!) * tailT;
      this.positions[p6 + 5] = this.fromZ[k]! + (this.toZ[k]! - this.fromZ[k]!) * tailT;
      const cr = this.baseR[k]! * fade;
      const cg = this.baseG[k]! * fade;
      const cb = this.baseB[k]! * fade;
      this.colors[p6] = cr;
      this.colors[p6 + 1] = cg;
      this.colors[p6 + 2] = cb;
      this.colors[p6 + 3] = cr;
      this.colors[p6 + 4] = cg;
      this.colors[p6 + 5] = cb;
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.geometry.setDrawRange(0, this.count * 2);
  }

  clear(): void {
    this.count = 0;
    this.geometry.setDrawRange(0, 0);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

const MAX_SHOCKWAVES = 4;
const SHOCKWAVE_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const SHOCKWAVE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float ring = smoothstep(0.62, 0.78, d) * (1.0 - smoothstep(0.86, 1.0, d));
  float inner = smoothstep(0.0, 0.9, d) * 0.12;
  float alpha = (ring + inner) * uOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor * (1.0 + ring * 1.6), alpha);
}
`;

interface ShockwaveState {
  active: boolean;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
}

/** Schockwellen-Ring-Pool (kamerazugewandte additive Ringe), feste Anzahl. */
export class ShockwavePool {
  readonly group: THREE.Group;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly meshes: THREE.Mesh[] = [];
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly states: ShockwaveState[] = [];

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'VfxShockwaves';
    this.geometry = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < MAX_SHOCKWAVES; i += 1) {
      const material = new THREE.ShaderMaterial({
        vertexShader: SHOCKWAVE_VERTEX_SHADER,
        fragmentShader: SHOCKWAVE_FRAGMENT_SHADER,
        uniforms: {
          uColor: { value: new THREE.Color(1.4, 1.0, 0.6) },
          uOpacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: true,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 13;
      this.group.add(mesh);
      this.meshes.push(mesh);
      this.materials.push(material);
      this.states.push({ active: false, age: 0, life: 1, startScale: 1, endScale: 10 });
    }
  }

  spawn(x: number, y: number, z: number, endScale: number, life: number, r = 1.4, g = 1.0, b = 0.6): void {
    let slot = this.states.findIndex((state) => !state.active);
    if (slot < 0) slot = 0;
    const state = this.states[slot]!;
    state.active = true;
    state.age = 0;
    state.life = Math.max(0.05, life);
    state.startScale = endScale * 0.18;
    state.endScale = endScale;
    const mesh = this.meshes[slot]!;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(state.startScale);
    mesh.visible = true;
    (this.materials[slot]!.uniforms.uColor!.value as THREE.Color).setRGB(r, g, b);
  }

  update(dt: number, camera: THREE.Camera): void {
    const step = Math.min(Math.max(dt, 0), 0.1);
    for (let i = 0; i < MAX_SHOCKWAVES; i += 1) {
      const state = this.states[i]!;
      if (!state.active) continue;
      state.age += step;
      if (state.age >= state.life) {
        state.active = false;
        this.meshes[i]!.visible = false;
        continue;
      }
      const t = state.age / state.life;
      const eased = 1 - (1 - t) * (1 - t) * (1 - t);
      const scale = state.startScale + (state.endScale - state.startScale) * eased;
      const mesh = this.meshes[i]!;
      mesh.scale.setScalar(scale);
      mesh.quaternion.copy(camera.quaternion);
      this.materials[i]!.uniforms.uOpacity!.value = (1 - t) * (1 - t) * 0.95;
    }
  }

  clear(): void {
    for (let i = 0; i < MAX_SHOCKWAVES; i += 1) {
      this.states[i]!.active = false;
      this.meshes[i]!.visible = false;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    for (const material of this.materials) material.dispose();
  }
}

const MAX_SHELLS = 48;

/** Hülsen-Pool: kleine Messingzylinder, die beim Schuss herausfliegen und kurz aufprallen. */
export class ShellPool {
  readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.CylinderGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly px = new Float32Array(MAX_SHELLS);
  private readonly py = new Float32Array(MAX_SHELLS);
  private readonly pz = new Float32Array(MAX_SHELLS);
  private readonly vx = new Float32Array(MAX_SHELLS);
  private readonly vy = new Float32Array(MAX_SHELLS);
  private readonly vz = new Float32Array(MAX_SHELLS);
  private readonly rx = new Float32Array(MAX_SHELLS);
  private readonly ry = new Float32Array(MAX_SHELLS);
  private readonly rz = new Float32Array(MAX_SHELLS);
  private readonly wx = new Float32Array(MAX_SHELLS);
  private readonly wy = new Float32Array(MAX_SHELLS);
  private readonly wz = new Float32Array(MAX_SHELLS);
  private readonly age = new Float32Array(MAX_SHELLS);
  private readonly life = new Float32Array(MAX_SHELLS);
  private count = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3(1, 1, 1);

  constructor() {
    this.geometry = new THREE.CylinderGeometry(0.012, 0.012, 0.045, 5);
    this.material = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.85, roughness: 0.35 });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, MAX_SHELLS);
    this.mesh.name = 'VfxShells';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.matrix.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_SHELLS; i += 1) this.mesh.setMatrixAt(i, this.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    if (this.count >= MAX_SHELLS) return;
    const i = this.count;
    this.count += 1;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.rx[i] = Math.random() * Math.PI;
    this.ry[i] = Math.random() * Math.PI;
    this.rz[i] = Math.random() * Math.PI;
    this.wx[i] = (Math.random() - 0.5) * 22;
    this.wy[i] = (Math.random() - 0.5) * 18;
    this.wz[i] = (Math.random() - 0.5) * 22;
    this.age[i] = 0;
    this.life[i] = 1.6 + Math.random() * 0.5;
  }

  update(dt: number): void {
    const step = Math.min(Math.max(dt, 0), 0.1);
    let i = 0;
    while (i < this.count) {
      this.age[i] = this.age[i]! + step;
      if (this.age[i]! >= this.life[i]!) {
        const last = this.count - 1;
        if (i !== last) {
          this.px[i] = this.px[last]!;
          this.py[i] = this.py[last]!;
          this.pz[i] = this.pz[last]!;
          this.vx[i] = this.vx[last]!;
          this.vy[i] = this.vy[last]!;
          this.vz[i] = this.vz[last]!;
          this.rx[i] = this.rx[last]!;
          this.ry[i] = this.ry[last]!;
          this.rz[i] = this.rz[last]!;
          this.wx[i] = this.wx[last]!;
          this.wy[i] = this.wy[last]!;
          this.wz[i] = this.wz[last]!;
          this.age[i] = this.age[last]!;
          this.life[i] = this.life[last]!;
        }
        this.count = last;
        continue;
      }
      this.vy[i] = this.vy[i]! - 9.8 * step;
      this.px[i] = this.px[i]! + this.vx[i]! * step;
      this.py[i] = this.py[i]! + this.vy[i]! * step;
      this.pz[i] = this.pz[i]! + this.vz[i]! * step;
      if (this.py[i]! < 0.02) {
        this.py[i] = 0.02;
        this.vy[i] = -this.vy[i]! * 0.32;
        this.vx[i] = this.vx[i]! * 0.55;
        this.vz[i] = this.vz[i]! * 0.55;
        this.wx[i] = this.wx[i]! * 0.5;
        this.wy[i] = this.wy[i]! * 0.5;
        this.wz[i] = this.wz[i]! * 0.5;
      }
      this.rx[i] = this.rx[i]! + this.wx[i]! * step;
      this.ry[i] = this.ry[i]! + this.wy[i]! * step;
      this.rz[i] = this.rz[i]! + this.wz[i]! * step;
      i += 1;
    }
    for (let k = 0; k < MAX_SHELLS; k += 1) {
      if (k < this.count) {
        this.pos.set(this.px[k]!, this.py[k]!, this.pz[k]!);
        this.euler.set(this.rx[k]!, this.ry[k]!, this.rz[k]!);
        this.quat.setFromEuler(this.euler);
        this.matrix.compose(this.pos, this.quat, this.scale);
      } else {
        this.matrix.makeScale(0, 0, 0);
      }
      this.mesh.setMatrixAt(k, this.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.count = 0;
    this.matrix.makeScale(0, 0, 0);
    for (let k = 0; k < MAX_SHELLS; k += 1) this.mesh.setMatrixAt(k, this.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}

const MAX_BULLET_HOLES = 64;

/** Einschussloch-Pool: dunkle Kreise an Wänden, verschwinden nach einiger Zeit. */
export class BulletHolePool {
  readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.CircleGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly px = new Float32Array(MAX_BULLET_HOLES);
  private readonly py = new Float32Array(MAX_BULLET_HOLES);
  private readonly pz = new Float32Array(MAX_BULLET_HOLES);
  private readonly nx = new Float32Array(MAX_BULLET_HOLES);
  private readonly ny = new Float32Array(MAX_BULLET_HOLES);
  private readonly nz = new Float32Array(MAX_BULLET_HOLES);
  private readonly age = new Float32Array(MAX_BULLET_HOLES);
  private readonly life = new Float32Array(MAX_BULLET_HOLES);
  private next = 0;
  private active = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly zAxis = new THREE.Vector3(0, 0, 1);
  private readonly scale = new THREE.Vector3(1, 1, 1);

  constructor() {
    this.geometry = new THREE.CircleGeometry(0.055, 8);
    this.material = new THREE.MeshBasicMaterial({
      color: 0x0a0a0c,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, MAX_BULLET_HOLES);
    this.mesh.name = 'VfxBulletHoles';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.matrix.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_BULLET_HOLES; i += 1) this.mesh.setMatrixAt(i, this.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  spawn(x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
    const len = Math.hypot(nx, ny, nz) || 1;
    const i = this.next;
    this.next = (this.next + 1) % MAX_BULLET_HOLES;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.nx[i] = nx / len;
    this.ny[i] = ny / len;
    this.nz[i] = nz / len;
    this.age[i] = 0;
    this.life[i] = 14;
    this.active = Math.min(MAX_BULLET_HOLES, this.active + 1);
  }

  update(dt: number): void {
    if (this.active === 0) return;
    const step = Math.min(Math.max(dt, 0), 0.1);
    let any = false;
    for (let i = 0; i < MAX_BULLET_HOLES; i += 1) {
      if (this.life[i]! <= 0) continue;
      this.age[i] = this.age[i]! + step;
      if (this.age[i]! >= this.life[i]!) {
        this.life[i] = 0;
        this.matrix.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.matrix);
        continue;
      }
      any = true;
      const remain = this.life[i]! - this.age[i]!;
      const fade = Math.min(1, remain / 1.2);
      this.scale.setScalar(fade);
      this.normal.set(this.nx[i]!, this.ny[i]!, this.nz[i]!);
      this.pos.set(this.px[i]!, this.py[i]!, this.pz[i]!).addScaledVector(this.normal, 0.012);
      this.quat.setFromUnitVectors(this.zAxis, this.normal);
      this.matrix.compose(this.pos, this.quat, this.scale);
      this.mesh.setMatrixAt(i, this.matrix);
    }
    if (!any) this.active = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.active = 0;
    this.next = 0;
    this.matrix.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_BULLET_HOLES; i += 1) this.mesh.setMatrixAt(i, this.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}
