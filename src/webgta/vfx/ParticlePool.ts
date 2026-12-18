import * as THREE from 'three';

const PARTICLE_VERTEX_SHADER = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
uniform float uScale;
varying float vAlpha;
varying vec3 vColor;

void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = clamp(aSize * uScale / max(0.1, -mvPosition.z), 1.0, 512.0);
  vAlpha = aAlpha;
  vColor = aColor;
}
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
varying float vAlpha;
varying vec3 vColor;

void main() {
  vec4 tex = texture2D(uMap, gl_PointCoord);
  float alpha = tex.a * vAlpha * uOpacity;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(vColor * tex.rgb, alpha);
}
`;

export interface SpawnParams {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  r: number;
  g: number;
  b: number;
  alpha: number;
  gravity: number;
  drag: number;
}

/**
 * Fester Partikel-Pool auf Basis eines einzigen THREE.Points-Objekts (1 Draw Call).
 * Alle Zustände liegen in vorab reservierten Float32Array-Puffern; im Update wird nichts neu
 * angelegt. Kamerazugewandte weiche Sprites über gl_PointSize + prozedurale Textur.
 */
export class ParticlePool {
  readonly points: THREE.Points;
  readonly capacity: number;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly sizes: Float32Array;
  private readonly alphas: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colorAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;

  // Partikelzustände (dicht gepackt, 0..count-1).
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly sizeStart: Float32Array;
  private readonly sizeEnd: Float32Array;
  private readonly colR: Float32Array;
  private readonly colG: Float32Array;
  private readonly colB: Float32Array;
  private readonly alpha: Float32Array;
  private readonly gravity: Float32Array;
  private readonly drag: Float32Array;
  count = 0;

  constructor(
    capacity: number,
    options: {
      texture: THREE.Texture;
      additive: boolean;
      name: string;
      opacity?: number;
    },
  ) {
    this.capacity = Math.max(1, Math.floor(capacity));
    const cap = this.capacity;
    this.positions = new Float32Array(cap * 3);
    this.colors = new Float32Array(cap * 3);
    this.sizes = new Float32Array(cap);
    this.alphas = new Float32Array(cap);

    this.px = new Float32Array(cap);
    this.py = new Float32Array(cap);
    this.pz = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.vz = new Float32Array(cap);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.sizeStart = new Float32Array(cap);
    this.sizeEnd = new Float32Array(cap);
    this.colR = new Float32Array(cap);
    this.colG = new Float32Array(cap);
    this.colB = new Float32Array(cap);
    this.alpha = new Float32Array(cap);
    this.gravity = new Float32Array(cap);
    this.drag = new Float32Array(cap);

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('aColor', this.colorAttr);
    this.geometry.setAttribute('aSize', this.sizeAttr);
    this.geometry.setAttribute('aAlpha', this.alphaAttr);
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.ShaderMaterial({
      name: `WebGtaVfx_${options.name}`,
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        uMap: { value: options.texture },
        uScale: { value: 600 },
        uOpacity: { value: options.opacity ?? 1 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: false,
      toneMapped: true,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = `VfxPool_${options.name}`;
    this.points.frustumCulled = false;
    this.points.renderOrder = options.additive ? 12 : 10;
  }

  get activeCount(): number {
    return this.count;
  }

  /** Erzeugt einen Partikel. Gibt false zurück, wenn der Pool voll ist. */
  spawn(p: SpawnParams): boolean {
    if (this.count >= this.capacity) return false;
    const i = this.count;
    this.count += 1;
    this.px[i] = p.x;
    this.py[i] = p.y;
    this.pz[i] = p.z;
    this.vx[i] = p.vx;
    this.vy[i] = p.vy;
    this.vz[i] = p.vz;
    this.age[i] = 0;
    this.life[i] = Math.max(0.01, p.life);
    this.sizeStart[i] = p.sizeStart;
    this.sizeEnd[i] = p.sizeEnd;
    this.colR[i] = p.r;
    this.colG[i] = p.g;
    this.colB[i] = p.b;
    this.alpha[i] = p.alpha;
    this.gravity[i] = p.gravity;
    this.drag[i] = p.drag;
    return true;
  }

  /** Setzt die Pixelgrößen-Skalierung (Viewport-Höhe × Projektionsfaktor). */
  setProjectionScale(scale: number): void {
    this.material.uniforms.uScale!.value = scale;
  }

  update(dt: number): void {
    const step = Math.min(Math.max(dt, 0), 0.1);
    let i = 0;
    while (i < this.count) {
      const nextAge = this.age[i]! + step;
      if (nextAge >= this.life[i]!) {
        // Swap-remove mit dem letzten aktiven Partikel.
        const last = this.count - 1;
        if (i !== last) {
          this.px[i] = this.px[last]!;
          this.py[i] = this.py[last]!;
          this.pz[i] = this.pz[last]!;
          this.vx[i] = this.vx[last]!;
          this.vy[i] = this.vy[last]!;
          this.vz[i] = this.vz[last]!;
          this.age[i] = this.age[last]!;
          this.life[i] = this.life[last]!;
          this.sizeStart[i] = this.sizeStart[last]!;
          this.sizeEnd[i] = this.sizeEnd[last]!;
          this.colR[i] = this.colR[last]!;
          this.colG[i] = this.colG[last]!;
          this.colB[i] = this.colB[last]!;
          this.alpha[i] = this.alpha[last]!;
          this.gravity[i] = this.gravity[last]!;
          this.drag[i] = this.drag[last]!;
        }
        this.count = last;
        continue;
      }
      this.age[i] = nextAge;
      const drag = Math.max(0, 1 - this.drag[i]! * step);
      this.vx[i] = this.vx[i]! * drag;
      this.vy[i] = (this.vy[i]! + this.gravity[i]! * step) * drag;
      this.vz[i] = this.vz[i]! * drag;
      this.px[i] = this.px[i]! + this.vx[i]! * step;
      this.py[i] = this.py[i]! + this.vy[i]! * step;
      this.pz[i] = this.pz[i]! + this.vz[i]! * step;
      i += 1;
    }

    for (let k = 0; k < this.count; k += 1) {
      const t = this.age[k]! / this.life[k]!;
      const p3 = k * 3;
      this.positions[p3] = this.px[k]!;
      this.positions[p3 + 1] = this.py[k]!;
      this.positions[p3 + 2] = this.pz[k]!;
      this.colors[p3] = this.colR[k]!;
      this.colors[p3 + 1] = this.colG[k]!;
      this.colors[p3 + 2] = this.colB[k]!;
      this.sizes[k] = this.sizeStart[k]! + (this.sizeEnd[k]! - this.sizeStart[k]!) * t;
      // Schnelles Einblenden (erste 8 %), weiches Ausblenden.
      const fadeIn = Math.min(1, t / 0.08);
      const fadeOut = 1 - t;
      this.alphas[k] = this.alpha[k]! * fadeIn * fadeOut * fadeOut;
    }

    this.posAttr.needsUpdate = this.count > 0;
    this.colorAttr.needsUpdate = this.count > 0;
    this.sizeAttr.needsUpdate = this.count > 0;
    this.alphaAttr.needsUpdate = this.count > 0;
    this.geometry.setDrawRange(0, this.count);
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
