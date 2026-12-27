import * as THREE from 'three';
import { CELL_SIZE, GRID_COLS, GRID_ROWS, WATER_LEVEL, WORLD_HALF_DEPTH, WORLD_HALF_WIDTH } from '../shared/constants.ts';
import type { EuropeGrid } from './grid.ts';
import type { QualitySettings } from './quality.ts';

export interface BuiltEnvironment {
  group: THREE.Group;
  /** Wird beim ersten Bild mit dem Renderer aufgerufen, um Schatten zu erlauben. */
  attachRenderer(renderer: THREE.WebGLRenderer): void;
  update(dt: number, elapsedSec: number): void;
  dispose(): void;
}

const SUN_DIRECTION = new THREE.Vector3(-0.52, 0.62, 0.4).normalize();
const SKY_TOP = 0x2f7ec4;
const SKY_HORIZON = 0xd3e9f7;
const FOG_COLOR = 0xc4e0f2;
const FOG_NEAR = 58;
const FOG_FAR = 165;

/** Baut Himmel, Sonne, Wolken, Licht und Wasser passend zur Qualitätsstufe. */
export function buildEnvironment(quality: QualitySettings, grid: EuropeGrid): BuiltEnvironment {
  const group = new THREE.Group();
  group.name = 'environment';

  // Licht: weiches Himmelslicht, warme Sonne schräg von Südwesten, kühle Gegenfüllung.
  const hemi = new THREE.HemisphereLight(0xdcecff, 0x46523f, 1.25);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.2);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(140);
  sun.castShadow = quality.shadows;
  if (quality.shadows) {
    sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    const cam = sun.shadow.camera;
    cam.left = -WORLD_HALF_WIDTH - 4;
    cam.right = WORLD_HALF_WIDTH + 4;
    cam.top = WORLD_HALF_DEPTH + 4;
    cam.bottom = -WORLD_HALF_DEPTH - 4;
    cam.near = 20;
    cam.far = 320;
    cam.updateProjectionMatrix();
    sun.shadow.bias = -0.0012;
    sun.shadow.normalBias = 0.03;
  }
  group.add(sun);
  group.add(sun.target);
  const fill = new THREE.DirectionalLight(0xa8d4ff, 0.5);
  fill.position.set(60, 40, -70);
  group.add(fill);

  // Himmelskuppel mit Verlauf und weichem Sonnenschein.
  const skyGeo = new THREE.SphereGeometry(260, 28, 14);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(SKY_TOP) },
      horizonColor: { value: new THREE.Color(SKY_HORIZON) },
      sunDirection: { value: SUN_DIRECTION.clone() },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDirection;
      varying vec3 vWorldPosition;
      void main() {
        vec3 dir = normalize(vWorldPosition);
        float h = clamp(dir.y, 0.0, 1.0);
        float t = pow(smoothstep(0.0, 0.72, h), 0.8);
        vec3 col = mix(horizonColor, topColor, t);
        float glow = pow(max(dot(dir, normalize(sunDirection)), 0.0), 12.0);
        col += vec3(1.0, 0.86, 0.6) * glow * 0.32;
        float halo = pow(max(dot(dir, normalize(sunDirection)), 0.0), 220.0);
        col += vec3(1.0, 0.93, 0.75) * halo * 0.9;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.name = 'sky-dome';
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  group.add(sky);

  // Sonne als helle Scheibe mit weichem Hof.
  const sunPos = SUN_DIRECTION.clone().multiplyScalar(230);
  const sunGeo = new THREE.SphereGeometry(7.5, 16, 12);
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false });
  const sunDisc = new THREE.Mesh(sunGeo, sunMat);
  sunDisc.position.copy(sunPos);
  sunDisc.renderOrder = -9;
  group.add(sunDisc);

  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const glowCtx = glowCanvas.getContext('2d');
  if (glowCtx) {
    const gradient = glowCtx.createRadialGradient(64, 64, 4, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,246,214,0.95)');
    gradient.addColorStop(0.35, 'rgba(255,232,170,0.35)');
    gradient.addColorStop(1, 'rgba(255,232,170,0)');
    glowCtx.fillStyle = gradient;
    glowCtx.fillRect(0, 0, 128, 128);
  }
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Sprite(glowMat);
  glow.position.copy(sunPos);
  glow.scale.set(66, 66, 1);
  glow.renderOrder = -8;
  group.add(glow);

  // Wasser: eine große Fläche mit Wellen, Tiefenfarbe und Sonnenglanz.
  const depthData = grid.waterDepthCells();
  const depthBytes = new Uint8Array(GRID_COLS * GRID_ROWS * 4);
  for (let i = 0; i < depthData.length; i += 1) {
    const value = Math.min(1, Math.max(0, (depthData[i]! - 1) / 6));
    const byte = Math.round(value * 255);
    depthBytes[i * 4] = byte;
    depthBytes[i * 4 + 1] = byte;
    depthBytes[i * 4 + 2] = byte;
    depthBytes[i * 4 + 3] = 255;
  }
  const depthTex = new THREE.DataTexture(depthBytes, GRID_COLS, GRID_ROWS, THREE.RGBAFormat);
  depthTex.magFilter = THREE.LinearFilter;
  depthTex.minFilter = THREE.LinearFilter;
  depthTex.wrapS = THREE.ClampToEdgeWrapping;
  depthTex.wrapT = THREE.ClampToEdgeWrapping;
  depthTex.needsUpdate = true;

  const waterGeo = new THREE.PlaneGeometry(640, 640, 1, 1);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWaves: { value: quality.waterWaves ? 1 : 0 },
      uDepthMap: { value: depthTex },
      uWorldSize: { value: new THREE.Vector2(GRID_COLS * CELL_SIZE, GRID_ROWS * CELL_SIZE) },
      uSunDir: { value: SUN_DIRECTION.clone() },
      uShallow: { value: new THREE.Color(0x6fcfc4) },
      uDeep: { value: new THREE.Color(0x1b527f) },
      uSky: { value: new THREE.Color(0xd3e9f7) },
      uFogColor: { value: new THREE.Color(FOG_COLOR) },
      uFogNear: { value: FOG_NEAR },
      uFogFar: { value: FOG_FAR },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWaves;
      uniform sampler2D uDepthMap;
      uniform vec2 uWorldSize;
      uniform vec3 uSunDir;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSky;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec3 vWorld;
      void main() {
        vec2 uv = (vWorld.xz + uWorldSize * 0.5) / uWorldSize;
        float depth = 1.0;
        if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
          depth = texture2D(uDepthMap, uv).r;
        }
        float t = uTime * uWaves;
        float dist = distance(cameraPosition, vWorld);
        float near = 1.0 - smoothstep(18.0, 95.0, dist);
        float waveAmt = uWaves * (0.22 + 0.78 * near);
        vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 0.8, depth));
        float ripple = sin(vWorld.x * 0.55 + vWorld.z * 0.4 + t * 1.4) * 0.5 + sin(vWorld.x * 0.3 - vWorld.z * 0.6 - t * 1.05) * 0.5;
        col *= 1.0 + ripple * 0.035 * waveAmt;
        vec3 n = normalize(vec3(
          (sin(vWorld.x * 0.65 + t * 1.35) * 0.07 + sin(vWorld.z * 0.9 - t * 1.05) * 0.05) * waveAmt,
          1.0,
          (cos(vWorld.z * 0.75 + t * 1.2) * 0.055 + cos(vWorld.x * 0.55 - t * 0.9) * 0.045) * waveAmt
        ));
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);
        col = mix(col, uSky, fresnel * 0.32);
        vec3 reflected = reflect(-normalize(uSunDir), n);
        float spec = pow(max(dot(reflected, viewDir), 0.0), 70.0);
        col += vec3(1.0, 0.94, 0.8) * spec * 0.6 * waveAmt;
        // Dünner Schaumstreifen ganz nah an der Küste.
        float foam = smoothstep(0.12, 0.0, depth) * (0.55 + 0.45 * sin(t * 2.2 + vWorld.x * 2.0 + vWorld.z * 1.7));
        col = mix(col, vec3(0.93, 0.98, 0.98), clamp(foam, 0.0, 1.0) * 0.32);
        float fogFactor = smoothstep(uFogNear, uFogFar, dist);
        col = mix(col, uFogColor, fogFactor);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_LEVEL;
  water.name = 'water';
  group.add(water);

  // Blockige Wolken aus weichen weißen Quadern, langsam ziehend.
  const CLOUDS_PER_GROUP = 4;
  const cloudGeo = new THREE.BoxGeometry(1, 1, 1);
  const cloudMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    emissive: 0x9fb3c8,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.9,
    fog: false,
  });
  const totalCloudBlocks = quality.clouds * CLOUDS_PER_GROUP;
  const cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, totalCloudBlocks);
  cloudMesh.name = 'clouds';
  cloudMesh.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  let index = 0;
  for (let c = 0; c < quality.clouds; c += 1) {
    const seed = Math.sin(c * 91.7 + 3.1) * 0.5 + 0.5;
    const seed2 = Math.sin(c * 23.3 + 8.4) * 0.5 + 0.5;
    const cx = -150 + seed * 300;
    const cz = -110 + seed2 * 200;
    const cy = 24 + ((c * 7) % 5) * 2.6;
    for (let part = 0; part < CLOUDS_PER_GROUP; part += 1) {
      const offsetX = (part - 1.5) * 5.4 + (c % 3) * 0.9;
      const offsetZ = ((part * 7 + c) % 3 - 1) * 2.6;
      const w = 7 + ((c + part) % 3) * 2.4;
      position.set(cx + offsetX, cy + (part === 0 ? 1.4 : 0), cz + offsetZ);
      scale.set(w, 2.3, 5 + (part % 2) * 1.6);
      matrix.compose(position, quaternion, scale);
      cloudMesh.setMatrixAt(index, matrix);
      index += 1;
    }
  }
  cloudMesh.instanceMatrix.needsUpdate = true;
  group.add(cloudMesh);

  let drift = 0;
  return {
    group,
    attachRenderer: (renderer) => {
      if (!renderer.shadowMap.enabled) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }
    },
    update: (dt: number, elapsedSec: number) => {
      drift = (drift + dt * 0.6) % 90;
      cloudMesh.position.x = drift - 45;
      waterMat.uniforms.uTime!.value = elapsedSec;
    },
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      sunGeo.dispose();
      sunMat.dispose();
      glowTex.dispose();
      glowMat.dispose();
      depthTex.dispose();
      waterGeo.dispose();
      waterMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      cloudMesh.dispose();
    },
  };
}
