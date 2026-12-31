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

function boxFaces(b: Builder, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: V3): void {
  const uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const q = (a: V3, c: V3, d: V3, e: V3) => b.quad(a, c, d, e, uv, color);
  // vorn (+z)
  q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  // hinten (-z)
  q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
  // rechts (+x)
  q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
  // links (-x)
  q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  // oben
  q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
  // unten
  q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
}

/** Sehr einfaches Auto aus wenigen Quadern (ca. 80 Dreiecke). Lokal: +z ist vorn. */
function buildBotCarGeometry(variant: BotVariant): THREE.BufferGeometry {
  const b = new Builder();
  const paint: V3 = [1, 1, 1];
  const glass: V3 = [0.03, 0.038, 0.05];
  const rubber: V3 = [0.018, 0.018, 0.022];
  const headlight: V3 = [0.46, 0.42, 0.34];
  const taillight: V3 = [0.4, 0.028, 0.024];
  const uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const quad = (a: V3, c: V3, d: V3, e: V3, color: V3) => b.quad(a, c, d, e, uv, color);

  if (variant === 1) {
    // Van: länger und höher, kantig.
    const hw = 0.97;
    const hl = 2.5;
    const y0 = 0.34;
    const y1 = 2.02;
    boxFaces(b, -hw, hw, y0, y1, -hl, hl, paint);
    // Windschutzscheibe (schräg) und Seitenfenster vorn
    quad([-hw + 0.1, 1.28, hl + 0.005], [hw - 0.1, 1.28, hl + 0.005], [hw - 0.16, 1.9, hl - 0.22], [-hw + 0.16, 1.9, hl - 0.22], glass);
    for (const s of [-1, 1]) {
      quad([s * (hw + 0.006), 1.2, 2.25], [s * (hw + 0.006), 1.2, 0.9], [s * (hw + 0.006), 1.86, 0.9], [s * (hw + 0.006), 1.86, 2.25], glass);
      quad([s * (hw + 0.006), 1.3, 0.7], [s * (hw + 0.006), 1.3, -0.9], [s * (hw + 0.006), 1.8, -0.9], [s * (hw + 0.006), 1.8, 0.7], glass);
    }
    // Heckfenster
    quad([hw - 0.2, 1.3, -hl - 0.006], [-hw + 0.2, 1.3, -hl - 0.006], [-hw + 0.2, 1.85, -hl - 0.006], [hw - 0.2, 1.85, -hl - 0.006], glass);
    // Räder
    for (const sx of [-1, 1]) {
      for (const sz of [-1.52, 1.6]) {
        boxFaces(b, sx * (hw - 0.2), sx * (hw + 0.03), 0.14, 0.76, sz - 0.38, sz + 0.38, rubber);
      }
    }
    // Lichter
    for (const s of [-1, 1]) {
      quad([s * 0.48, 0.78, hl + 0.005], [s * 0.82, 0.78, hl + 0.005], [s * 0.82, 0.94, hl + 0.005], [s * 0.48, 0.94, hl + 0.005], headlight);
      quad([s * 0.82, 0.72, -hl - 0.005], [s * 0.48, 0.72, -hl - 0.005], [s * 0.48, 0.96, -hl - 0.005], [s * 0.82, 0.96, -hl - 0.005], taillight);
    }
  } else {
    // Limousine / Kompakter: Karosserie + schräge Kabine.
    const hw = 0.9;
    const hl = 2.15;
    const y0 = 0.28;
    const y1 = 0.94;
    boxFaces(b, -hw, hw, y0, y1, -hl, hl, paint);
    // Kabine (Trapez)
    const cw0 = hw - 0.1;
    const cw1 = hw - 0.2;
    const cy0 = y1;
    const cy1 = y1 + 0.5;
    const zb = 0.92;
    const zt = 0.3;
    const zrb = -1.35;
    const zrt = -0.95;
    quad([-cw1, cy1, zt], [cw1, cy1, zt], [cw1, cy1, zrt], [-cw1, cy1, zrt], paint);
    quad([-cw0, cy0, zb], [cw0, cy0, zb], [cw1, cy1, zt], [-cw1, cy1, zt], glass); // Frontscheibe
    quad([cw0, cy0, zrb], [-cw0, cy0, zrb], [-cw1, cy1, zrt], [cw1, cy1, zrt], glass); // Heckscheibe
    quad([cw0, cy0, zrb], [cw0, cy0, zb], [cw1, cy1, zt], [cw1, cy1, zrt], glass); // rechts
    quad([-cw0, cy0, zb], [-cw0, cy0, zrb], [-cw1, cy1, zrt], [-cw1, cy1, zt], glass); // links
    // Räder
    for (const sx of [-1, 1]) {
      for (const sz of [-1.32, 1.34]) {
        boxFaces(b, sx * (hw - 0.2), sx * (hw + 0.03), 0.12, 0.64, sz - 0.34, sz + 0.34, rubber);
      }
    }
    // Lichter
    for (const s of [-1, 1]) {
      quad([s * 0.42, 0.66, hl + 0.005], [s * 0.76, 0.66, hl + 0.005], [s * 0.76, 0.8, hl + 0.005], [s * 0.42, 0.8, hl + 0.005], headlight);
      quad([s * 0.76, 0.62, -hl - 0.005], [s * 0.42, 0.62, -hl - 0.005], [s * 0.42, 0.8, -hl - 0.005], [s * 0.76, 0.8, -hl - 0.005], taillight);
    }
  }
  return b.build();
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

export function createTrafficVisuals(scene: THREE.Scene, network: TrafficNetwork, traffic: TrafficSystem): TrafficVisuals {
  const group = new THREE.Group();
  group.name = 'traffic';
  scene.add(group);
  const disposables: Array<{ dispose(): void }> = [];

  // ---------- Bot-Autos (instanziert) ----------
  const carMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.18,
    envMapIntensity: 0.35,
  });
  disposables.push(carMaterial);
  const carMeshes: Array<{ mesh: THREE.InstancedMesh; bots: number[] }> = [];
  for (const variant of [0, 1] as BotVariant[]) {
    const geo = buildBotCarGeometry(variant);
    disposables.push(geo);
    const botIndices = traffic.bots.filter((b) => b.variant === variant).map((b) => b.id);
    const mesh = new THREE.InstancedMesh(geo, carMaterial, Math.max(1, botIndices.length));
    mesh.name = `bot-cars-${variant}`;
    mesh.count = botIndices.length;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    const c = new THREE.Color();
    botIndices.forEach((botId, i) => {
      // Etwas dunkler als der reine Farbwert, damit weißer Lack in der Abendsonne nicht ausblüht.
      c.setHex(traffic.bots[botId]!.color).multiplyScalar(0.68);
      mesh.setColorAt(i, c);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
    carMeshes.push({ mesh, bots: botIndices });
  }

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
    // Autos
    for (const { mesh, bots } of carMeshes) {
      for (let i = 0; i < bots.length; i += 1) {
        const bot = traffic.bots[bots[i]!]!;
        const far = Math.hypot(bot.x - playerX, bot.z - playerZ) > 320;
        tmpP.set(bot.x, 0.015, bot.z);
        tmpQ.setFromAxisAngle(up, bot.yaw);
        tmpS.copy(far ? zeroS : oneS);
        tmpM.compose(tmpP, tmpQ, tmpS);
        mesh.setMatrixAt(i, tmpM);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    // Auto-Lichter: an der Front warmweiß, hinten rot; nur nachts/bei Regen.
    for (let b = 0; b < traffic.bots.length; b += 1) {
      const bot = traffic.bots[b]!;
      const far = Math.hypot(bot.x - playerX, bot.z - playerZ) > 260;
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
      const far = Math.hypot(bot.x - playerX, bot.z - playerZ) > 320;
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
      for (const { mesh } of carMeshes) mesh.dispose();
    },
  };
}
