import * as THREE from 'three';
import { WATER_LEVEL } from '../shared/constants.ts';

export interface BuiltEnvironment {
  group: THREE.Group;
  update(dt: number): void;
  dispose(): void;
}

const CLOUD_COUNT = 12;
const CLOUDS_PER_GROUP = 4;

/** Himmel, Licht, Wolken und Wasserfläche. */
export function buildEnvironment(): BuiltEnvironment {
  const group = new THREE.Group();
  group.name = 'environment';

  // Licht: weiches Himmelslicht plus warme Sonne von Südwesten. Keine Schatten (Performance).
  const hemi = new THREE.HemisphereLight(0xd6ecff, 0x35503f, 1.15);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d0, 2.1);
  sun.position.set(-45, 70, 35);
  group.add(sun);
  const fill = new THREE.DirectionalLight(0x9fd0ff, 0.45);
  fill.position.set(40, 30, -50);
  group.add(fill);

  // Himmelskuppel mit Farbverlauf (hell am Horizont, tiefblau oben).
  const skyGeo = new THREE.SphereGeometry(230, 24, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x2264a8) },
      horizonColor: { value: new THREE.Color(0xbfe4ff) },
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
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition).y;
        float t = smoothstep(-0.04, 0.5, h);
        gl_FragColor = vec4(mix(horizonColor, topColor, t), 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.name = 'sky-dome';
  sky.frustumCulled = false;
  group.add(sky);

  // Wasserfläche unter den Landblöcken.
  const waterGeo = new THREE.PlaneGeometry(460, 460);
  const waterMat = new THREE.MeshLambertMaterial({ color: 0x1b4d7a });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_LEVEL;
  water.name = 'water';
  group.add(water);

  // Blockige Wolken aus wenigen weißen Boxen, langsam ziehend.
  const cloudGeo = new THREE.BoxGeometry(1, 1, 1);
  const cloudMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    emissive: 0x8899aa,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.92,
    fog: false,
  });
  const cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUD_COUNT * CLOUDS_PER_GROUP);
  cloudMesh.name = 'clouds';
  cloudMesh.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  let index = 0;
  for (let c = 0; c < CLOUD_COUNT; c += 1) {
    const seed = Math.sin(c * 91.7 + 3.1) * 0.5 + 0.5;
    const cx = -120 + seed * 240;
    const cz = -70 + ((c * 37) % 130);
    const cy = 34 + (c % 4) * 3.5;
    for (let part = 0; part < CLOUDS_PER_GROUP; part += 1) {
      const offsetX = (part - 1.5) * 5.2 + (c % 3) * 0.8;
      const offsetZ = ((part * 7 + c) % 3 - 1) * 2.4;
      const w = 7 + ((c + part) % 3) * 2.2;
      position.set(cx + offsetX, cy + (part === 0 ? 1.2 : 0), cz + offsetZ);
      scale.set(w, 2.2, 5 + (part % 2) * 1.5);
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
    update: (dt: number) => {
      drift = (drift + dt * 0.55) % 60;
      cloudMesh.position.x = drift;
    },
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      waterGeo.dispose();
      waterMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      cloudMesh.dispose();
    },
  };
}
