import * as THREE from 'three';
import { KERB_WIDTH, ROAD_HALF_WIDTH } from '../shared/constants.ts';
import { pointAtDistance } from '../sim/track.ts';
import {
  BOT_HALF,
  RING_LANE,
  SIDE_STOP_ALONG,
  signalAt,
  sidePoint,
  trackPoint,
  type BotVariant,
  type SignalGroup,
  type TrafficNetwork,
  type TrafficSystem,
} from '../sim/traffic.ts';
import { Builder, yawQuat, type V3 } from './worldKit.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * Günstige Darstellung für Verkehr und Ampeln:
 * - Bot-Autos als zwei InstancedMeshes (Limousine und Van), eine Geometrie pro Typ
 * - Blinker als ein InstancedMesh
 * - Ampelmasten verschmolzen (ein Mesh), Lampen als ein InstancedMesh mit Farben
 */

export interface TrafficVisuals {
  update(time: number, playerX: number, playerZ: number): void;
  /** Nachts/Regen: Autos fahren mit hellem Front- und rotem Rücklicht. */
  setNight(on: boolean): void;
  /** Rennen: Stadtverkehr und Ampeln ausblenden (Straße gesperrt). */
  setHidden(on: boolean): void;
  dispose(): void;
}

interface SignalHead {
  junction: number;
  group: SignalGroup;
  housing: { x: number; z: number };
  facingYaw: number;
}

const LAMP_OFF_RED: V3 = [0.09, 0.015, 0.012];
const LAMP_OFF_YELLOW: V3 = [0.08, 0.055, 0.012];
const LAMP_OFF_GREEN: V3 = [0.012, 0.075, 0.03];
const LAMP_ON_RED: V3 = [1.0, 0.12, 0.06];
const LAMP_ON_YELLOW: V3 = [1.0, 0.72, 0.08];
const LAMP_ON_GREEN: V3 = [0.16, 1.0, 0.42];

export async function createTrafficVisuals(scene: THREE.Scene, network: TrafficNetwork, traffic: TrafficSystem): Promise<TrafficVisuals> {
  const group = new THREE.Group();
  group.name = 'traffic';
  scene.add(group);
  const disposables: Array<{ dispose(): void }> = [];

  // ---------- Bot-Autos: echte LOD-Modelle (ca. 11.000-15.000 Dreiecke), zu 5 Materialgruppen verschmolzen ----------
  // Jedes Modell wird beim Laden in Kategorien (Lack, Glas, Licht, Metall, Dunkel) getrennt.
  // Dadurch braucht ein Auto nur 5 Draw-Calls statt 50+ Materialgruppen. Gezeichnet werden nur die
  // naechsten Fahrzeuge (am Handy weniger), der Rest bleibt unsichtbar.
  const TRAFFIC_MODELS = ['hot-hatchback', 'retro-city-car', 'luxury-suv'] as const;
  const MUTED_PAINT = [0x8a8d88, 0xd8d6cf, 0x1c1f1e, 0x24384a, 0x2c3f33, 0x6e7072];
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  interface TrafficGeo {
    buckets: Array<{ category: number; geo: THREE.BufferGeometry }>;
    tris: number;
  }
  const loadTrafficModel = async (url: string): Promise<TrafficGeo> => {
    const gltf = await loader.loadAsync(url);
    gltf.scene.updateMatrixWorld(true);
    const acc = new Map<number, { p: number[]; n: number[] }>();
    const v = new THREE.Vector3();
    const nv = new THREE.Vector3();
    const nm = new THREE.Matrix3();
    let tris = 0;
    gltf.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const geo = mesh.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position');
      const nor = geo.getAttribute('normal');
      const col = geo.getAttribute('color');
      if (!pos || !nor) return;
      const idx = geo.index;
      const count = idx ? idx.count : pos.count;
      nm.getNormalMatrix(mesh.matrixWorld);
      let bucket = acc.get(4);
      for (let i = 0; i < count; i += 3) {
        const order = [0, 1, 2].map((k) => (idx ? idx.getX(i + k) : i + k));
        // Kategorie aus der gespeicherten COLOR_0-Kennung ableiten.
        let cat = 4;
        if (col) {
          const vi = order[0]!;
          const r = col.getX(vi);
          const g = col.getY(vi);
          const b = col.getZ(vi);
          if (r > 0.9 && g > 0.9 && b > 0.9) cat = 0;
          else if (r > 0.7 && g > 0.7) cat = 2;
          else if (r > 0.35 && r < 0.6) cat = 3;
          else if (r < 0.04) cat = 1;
          else cat = 4;
        }
        bucket = acc.get(cat);
        if (!bucket) {
          bucket = { p: [], n: [] };
          acc.set(cat, bucket);
        }
        for (const vi of order) {
          v.fromBufferAttribute(pos, vi).applyMatrix4(mesh.matrixWorld);
          nv.fromBufferAttribute(nor, vi).applyMatrix3(nm).normalize();
          bucket.p.push(v.x, v.y, v.z);
          bucket.n.push(nv.x, nv.y, nv.z);
        }
        tris += 1;
      }
    });
    const buckets: TrafficGeo['buckets'] = [];
    for (const [category, data] of acc) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(data.p, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.n, 3));
      buckets.push({ category, geo });
    }
    // Szene und Quellgeometrien freigeben (wir behalten nur die verschmolzenen Gruppen).
    gltf.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) mesh.geometry.dispose();
    });
    return { buckets, tris };
  };
  const trafficModels = await Promise.all(
    TRAFFIC_MODELS.map((name) => loadTrafficModel(`/vollgas/models/${name}-traffic.glb`)),
  );
  for (const m of trafficModels) for (const b of m.buckets) disposables.push(b.geo);
  const sharedTrafficMats: Record<number, THREE.MeshStandardMaterial> = {
    1: new THREE.MeshStandardMaterial({ color: 0x0e1418, roughness: 0.18, metalness: 0.55, envMapIntensity: 0.6 }),
    2: new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.35, metalness: 0.05, envMapIntensity: 0.4 }),
    3: new THREE.MeshStandardMaterial({ color: 0x777b76, roughness: 0.4, metalness: 0.65, envMapIntensity: 0.5 }),
    4: new THREE.MeshStandardMaterial({ color: 0x1a1f1d, roughness: 0.85, metalness: 0.05, envMapIntensity: 0.2 }),
  };
  for (const m of Object.values(sharedTrafficMats)) disposables.push(m);
  const coarsePointer = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const maxVisibleTraffic = coarsePointer ? 6 : 9;
  const botsRoot = new THREE.Group();
  botsRoot.name = 'bot-cars';
  group.add(botsRoot);
  interface BotVisual {
    root: THREE.Group;
    paint: THREE.MeshStandardMaterial;
  }
  const botVisuals: BotVisual[] = traffic.bots.map((bot) => {
    // Variante 1 (gross) faehrt als SUV, die uebrigen wechseln zwischen Kompaktwagen und Kleinwagen.
    const modelIdx = bot.variant === 1 ? 2 : bot.id % 2 === 0 ? 0 : 1;
    const model = trafficModels[modelIdx]!;
    const root = new THREE.Group();
    root.name = `bot-${bot.id}`;
    const paint = new THREE.MeshStandardMaterial({
      color: MUTED_PAINT[bot.id % MUTED_PAINT.length]!,
      roughness: 0.52,
      metalness: 0.28,
      envMapIntensity: 0.45,
    });
    disposables.push(paint);
    for (const bucket of model.buckets) {
      const mesh = new THREE.Mesh(bucket.geo, bucket.category === 0 ? paint : sharedTrafficMats[bucket.category]!);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = true;
      root.add(mesh);
    }
    root.visible = false;
    botsRoot.add(root);
    return { root, paint };
  });
  const tmpDist: Array<{ id: number; d: number }> = [];
  const visibleBots = new Set<number>();

  // ---------- Auto-Lichter bei Nacht/Regen: je Bot zwei helle Front- und zwei rote Rücklichter ----------
  const botLightGeo = new THREE.PlaneGeometry(0.26, 0.13);
  disposables.push(botLightGeo);
  const botLightMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false });
  disposables.push(botLightMat);
  const botLightMesh = new THREE.InstancedMesh(botLightGeo, botLightMat, Math.max(1, traffic.bots.length * 4));
  botLightMesh.name = 'bot-lights';
  botLightMesh.frustumCulled = false;
  botLightMesh.count = traffic.bots.length * 4;
  botLightMesh.visible = false;
  {
    const c = new THREE.Color();
    for (let b = 0; b < traffic.bots.length; b += 1) {
      for (let k = 0; k < 4; k += 1) {
        if (k < 2) c.setRGB(1.0, 0.93, 0.76);
        else c.setRGB(1.0, 0.1, 0.06);
        botLightMesh.setColorAt(b * 4 + k, c);
      }
    }
    if (botLightMesh.instanceColor) botLightMesh.instanceColor.needsUpdate = true;
  }
  group.add(botLightMesh);
  let nightLights = false;

  // ---------- Blinker (ein InstancedMesh) ----------
  const blinkerGeo = new THREE.BoxGeometry(0.15, 0.12, 0.07);
  disposables.push(blinkerGeo);
  const blinkerMat = new THREE.MeshBasicMaterial({ color: 0xffa62e, toneMapped: false });
  disposables.push(blinkerMat);
  const blinkerMesh = new THREE.InstancedMesh(blinkerGeo, blinkerMat, Math.max(1, traffic.bots.length * 2));
  blinkerMesh.name = 'bot-blinkers';
  blinkerMesh.frustumCulled = false;
  blinkerMesh.count = traffic.bots.length * 2;
  blinkerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(blinkerMesh);

  // ---------- Ampeln: Masten + Gehäuse (verschmolzen) ----------
  const bSignal = new Builder();
  const poleColor: V3 = [0.035, 0.04, 0.046];
  const housingColor: V3 = [0.018, 0.02, 0.024];
  const housingW = 0.44;
  const housingH = 1.14;
  const housingY = 4.12;
  const heads: SignalHead[] = [];

  const addHead = (junction: number, groupName: SignalGroup, travel: { x: number; z: number }, pole: { x: number; z: number }, housing: { x: number; z: number }) => {
    const facingYaw = Math.atan2(-travel.x, -travel.z);
    // Pfosten
    bSignal.addBox(0.14, 4.7, 0.14, pole.x, 2.35, pole.z, 0, poleColor);
    // Arm zum Gehäuse
    const dx = housing.x - pole.x;
    const dz = housing.z - pole.z;
    const len = Math.hypot(dx, dz);
    if (len > 0.2) {
      bSignal.addBox(0.08, 0.08, len, (pole.x + housing.x) / 2, 4.64, (pole.z + housing.z) / 2, Math.atan2(dx, dz), poleColor);
    }
    // Gehäuse
    bSignal.addBox(housingW, housingH, 0.26, housing.x, housingY, housing.z, facingYaw, housingColor);
    heads.push({ junction, group: groupName, housing, facingYaw });
  };

  for (const j of network.junctions) {
    // Ring in Vorwärtsrichtung: Pfosten rechts am Gehweg, Gehäuse über der Fahrspur.
    {
      const s = j.s - j.half - 1.5;
      const p = pointAtDistance(s);
      addHead(
        j.index,
        'ring',
        { x: p.tx, z: p.tz },
        trackPoint(s, ROAD_HALF_WIDTH + KERB_WIDTH - 0.7),
        trackPoint(s, RING_LANE + 0.4),
      );
    }
    // Ring in Gegenrichtung.
    {
      const s = j.s + j.half + 1.5;
      const p = pointAtDistance(s);
      addHead(
        j.index,
        'ring',
        { x: -p.tx, z: -p.tz },
        trackPoint(s, -(ROAD_HALF_WIDTH + KERB_WIDTH - 0.7)),
        trackPoint(s, -(RING_LANE + 0.4)),
      );
    }
    // Nebenstraße (Rückweg zur Kreuzung).
    {
      const road = j.road;
      const along = SIDE_STOP_ALONG + 1.0;
      addHead(
        j.index,
        'side',
        { x: -road.dx, z: -road.dz },
        sidePoint(road, along, -(road.halfWidth + road.sidewalk * 0.4)),
        sidePoint(road, along, -(road.halfWidth / 2 + 0.3)),
      );
    }
  }
  const signalGeo = bSignal.build();
  disposables.push(signalGeo);
  const signalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.15, envMapIntensity: 0.25 });
  disposables.push(signalMat);
  const signalMesh = new THREE.Mesh(signalGeo, signalMat);
  signalMesh.name = 'signal-masts';
  signalMesh.castShadow = false;
  signalMesh.receiveShadow = false;
  group.add(signalMesh);

  // Lampen (rot/gelb/grün pro Gehäuse) als ein InstancedMesh.
  const lampGeo = new THREE.BoxGeometry(0.24, 0.24, 0.06);
  disposables.push(lampGeo);
  const lampMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  disposables.push(lampMat);
  const lampMesh = new THREE.InstancedMesh(lampGeo, lampMat, heads.length * 3);
  lampMesh.name = 'signal-lamps';
  lampMesh.frustumCulled = false;
  group.add(lampMesh);
  const lampOffsets = [0.35, 0, -0.35];
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const off = new THREE.Color(0, 0, 0);
    for (let h = 0; h < heads.length; h += 1) {
      const head = heads[h]!;
      const fx = Math.sin(head.facingYaw);
      const fz = Math.cos(head.facingYaw);
      for (let k = 0; k < 3; k += 1) {
        const idx = h * 3 + k;
        m.compose(new THREE.Vector3(head.housing.x + fx * 0.145, housingY + lampOffsets[k]!, head.housing.z + fz * 0.145), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), head.facingYaw), one);
        lampMesh.setMatrixAt(idx, m);
        lampMesh.setColorAt(idx, off);
      }
    }
    lampMesh.instanceMatrix.needsUpdate = true;
    if (lampMesh.instanceColor) lampMesh.instanceColor.needsUpdate = true;
  }

  // ---------- Update ----------
  const tmpM = new THREE.Matrix4();
  const tmpP = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const tmpS = new THREE.Vector3();
  const zeroS = new THREE.Vector3(0.0001, 0.0001, 0.0001);
  const oneS = new THREE.Vector3(1, 1, 1);
  const tmpC = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  let lastSignalKey = '';

  const update = (time: number, playerX: number, playerZ: number): void => {
    // Autos: nur die naechsten Fahrzeuge zeigen (LOD-Modelle, begrenzte Anzahl).
    tmpDist.length = 0;
    for (const bot of traffic.bots) {
      tmpDist.push({ id: bot.id, d: Math.hypot(bot.x - playerX, bot.z - playerZ) });
    }
    tmpDist.sort((a, b) => a.d - b.d);
    visibleBots.clear();
    for (let i = 0; i < tmpDist.length && i < maxVisibleTraffic; i += 1) {
      const entry = tmpDist[i]!;
      if (entry.d > 170) break;
      visibleBots.add(entry.id);
    }
    for (const bot of traffic.bots) {
      const vis = botVisuals[bot.id]!;
      const show = visibleBots.has(bot.id);
      vis.root.visible = show;
      if (!show) continue;
      vis.root.position.set(bot.x, 0.015, bot.z);
      vis.root.rotation.y = bot.yaw;
    }

    // Auto-Lichter: an der Front warmweiß, hinten rot; nur nachts/bei Regen.
    for (let b = 0; b < traffic.bots.length; b += 1) {
      const bot = traffic.bots[b]!;
      const far = !visibleBots.has(bot.id);
      const sin = Math.sin(bot.yaw);
      const cos = Math.cos(bot.yaw);
      for (let k = 0; k < 4; k += 1) {
        const idx = b * 4 + k;
        if (!nightLights || far) {
          tmpM.compose(tmpP.set(0, -10, 0), tmpQ.identity(), zeroS);
        } else {
          const front = k < 2;
          const localX = (k % 2 === 0 ? -1 : 1) * 0.62;
          const localZ = front ? BOT_HALF + 0.03 : -BOT_HALF - 0.03;
          const wx = bot.x + localX * cos + localZ * sin;
          const wz = bot.z - localX * sin + localZ * cos;
          tmpM.compose(
            tmpP.set(wx, 0.8, wz),
            tmpQ.setFromAxisAngle(up, bot.yaw + (front ? 0 : Math.PI)),
            oneS,
          );
        }
        botLightMesh.setMatrixAt(idx, tmpM);
      }
    }
    botLightMesh.instanceMatrix.needsUpdate = true;

    // Blinker: blinkt im Takt, solange der Bot abbiegen will.
    for (let b = 0; b < traffic.bots.length; b += 1) {
      const bot = traffic.bots[b]!;
      const on = bot.blinker !== 0 && Math.floor(time * 2.7 + bot.id * 0.31) % 2 === 0;
      const far = !visibleBots.has(bot.id);
      const sin = Math.sin(bot.yaw);
      const cos = Math.cos(bot.yaw);
      for (let k = 0; k < 2; k += 1) {
        const idx = b * 2 + k;
        if (!on || far) {
          tmpM.compose(tmpP.set(0, -10, 0), tmpQ.identity(), zeroS);
        } else {
          const side = bot.blinker;
          const localX = side * 0.82;
          const localZ = k === 0 ? BOT_HALF - 0.28 : -BOT_HALF + 0.26;
          const wx = bot.x + localX * cos + localZ * sin;
          const wz = bot.z - localX * sin + localZ * cos;
          tmpM.compose(tmpP.set(wx, 0.74, wz), tmpQ.setFromAxisAngle(up, bot.yaw), oneS);
        }
        blinkerMesh.setMatrixAt(idx, tmpM);
      }
    }
    blinkerMesh.instanceMatrix.needsUpdate = true;

    // Ampelfarben nur neu setzen, wenn sich etwas ändert.
    let key = '';
    for (const head of heads) {
      const cyc = signalAt(network, head.junction, time);
      key += head.group === 'ring' ? cyc.ring[0] : cyc.side[0];
    }
    if (key !== lastSignalKey) {
      lastSignalKey = key;
      for (let h = 0; h < heads.length; h += 1) {
        const head = heads[h]!;
        const cyc = signalAt(network, head.junction, time);
        const state = head.group === 'ring' ? cyc.ring : cyc.side;
        const colors: V3[] = [
          state === 'red' ? LAMP_ON_RED : LAMP_OFF_RED,
          state === 'yellow' ? LAMP_ON_YELLOW : LAMP_OFF_YELLOW,
          state === 'green' ? LAMP_ON_GREEN : LAMP_OFF_GREEN,
        ];
        for (let k = 0; k < 3; k += 1) {
          tmpC.setRGB(colors[k]![0], colors[k]![1], colors[k]![2]);
          lampMesh.setColorAt(h * 3 + k, tmpC);
        }
      }
      if (lampMesh.instanceColor) lampMesh.instanceColor.needsUpdate = true;
    }
  };

  return {
    update,
    setNight: (on: boolean) => {
      nightLights = on;
      botLightMesh.visible = on;
    },
    setHidden: (on: boolean) => {
      group.visible = !on;
    },
    dispose: () => {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
      lampMesh.dispose();
      blinkerMesh.dispose();
      botLightMesh.dispose();
      for (const v of botVisuals) v.root.removeFromParent();
    },
  };
}
