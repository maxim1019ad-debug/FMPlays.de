import * as THREE from 'three';

export interface ParticleSystem {
  points: THREE.Points;
  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    color: [number, number, number],
    alpha: number,
    gravity?: number,
  ): void;
  update(dt: number): void;
  dispose(): void;
}

/** Partikelwolken für Reifenrauch, Staub und Funken (je ein Points-Draw-Call). */
export function createParticles(max = 180, options: { additive?: boolean } = {}): ParticleSystem {
  const positions = new Float32Array(max * 3);
  const sizes = new Float32Array(max);
  const alphas = new Float32Array(max);
  const colors = new Float32Array(max * 3);

  const data = Array.from({ length: max }, () => ({
    active: false,
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    life: 0, maxLife: 1,
    size: 1, alpha: 0,
    r: 1, g: 1, b: 1,
    drag: 1.4, rise: 0.5, grow: 2.2, gravity: 0,
  }));
  let cursor = 0;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.42)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uPixelRatio: { value: 1 },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      varying float vAlpha;
      varying vec3 vColor;
      uniform float uPixelRatio;
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio * (520.0 / max(0.5, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        float mask = texture2D(uMap, gl_PointCoord).a;
        if (mask * vAlpha < 0.004) discard;
        gl_FragColor = vec4(vColor, mask * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = options.additive ? 'sparks' : 'particles';
  points.frustumCulled = false;
  points.renderOrder = options.additive ? 6 : 5;

  const emit: ParticleSystem['emit'] = (x, y, z, vx, vy, vz, size, life, color, alpha, gravity = 0) => {
    const p = data[cursor]!;
    cursor = (cursor + 1) % max;
    p.active = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = life; p.maxLife = life;
    p.size = size; p.alpha = alpha;
    p.r = color[0]; p.g = color[1]; p.b = color[2];
    p.gravity = gravity;
    p.grow = options.additive ? 0.4 : 2.2;
    p.rise = options.additive ? 0 : 0.5;
  };

  const update = (dt: number) => {
    for (let i = 0; i < max; i += 1) {
      const p = data[i]!;
      const o = i * 3;
      if (p.active) {
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          alphas[i] = 0;
          sizes[i] = 0;
          positions[o] = 0; positions[o + 1] = -50; positions[o + 2] = 0;
          continue;
        }
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vz *= damp;
        p.vy += (p.rise + p.gravity) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const t = 1 - p.life / p.maxLife;
        positions[o] = p.x; positions[o + 1] = Math.max(0.04, p.y); positions[o + 2] = p.z;
        sizes[i] = p.size * (1 + t * p.grow);
        alphas[i] = p.alpha * (1 - t) * (1 - t) * Math.min(1, t * 8 + 0.25);
        colors[o] = p.r; colors[o + 1] = p.g; colors[o + 2] = p.b;
      } else {
        alphas[i] = 0;
        sizes[i] = 0;
      }
    }
    geometry.attributes.position!.needsUpdate = true;
    geometry.attributes.aSize!.needsUpdate = true;
    geometry.attributes.aAlpha!.needsUpdate = true;
    geometry.attributes.aColor!.needsUpdate = true;
  };

  // Startwerte: alle Partikel aus.
  for (let i = 0; i < max; i += 1) positions[i * 3 + 1] = -50;
  update(0);

  return {
    points,
    emit,
    update,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      map.dispose();
      points.removeFromParent();
    },
  };
}
