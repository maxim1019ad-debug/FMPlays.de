import { blockBounds, roadWidthAt } from '../world/cityPlan';
import { NPC_KIEZ_TREFF, isNpcEvening, type NpcDef } from './npcData';

/**
 * Reine Fußgänger-NPC-Simulation (ohne Three/DOM, testbar):
 * - 15 benannte Figuren laufen auf Gehweg-Rundwegen, stehen in Gruppen, warten an Ampeln
 *   und laufen abends Richtung Kiez-Kneipe.
 * - Sie reagieren auf den Spieler: kurz anschauen, zur Seite ausweichen, erschrecken
 *   bei gezogener Waffe oder rasendem Auto, Panik bei Schüssen.
 */

export type NpcState = 'walk' | 'wait' | 'idle' | 'group' | 'toKiez' | 'atKiez' | 'dodge' | 'scared' | 'talk';

export interface NpcLoop {
  bx: number;
  bz: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  w: number;
  d: number;
  perimeter: number;
}

export interface NpcPoint {
  x: number;
  z: number;
  tx: number;
  tz: number;
  s: number;
}

/** Gehweg-Rundweg um einen 80-m-Block (gleiche Geometrie wie die Fußgänger-Menge). */
export function npcLoopForBlock(bx: number, bz: number): NpcLoop {
  const b = blockBounds(bx, bz);
  const x0 = b.x0 + roadWidthAt(b.x0) * 0.5 + 2.0;
  const x1 = b.x1 - roadWidthAt(b.x1) * 0.5 - 2.0;
  const z0 = b.z0 + roadWidthAt(b.z0) * 0.5 + 2.0;
  const z1 = b.z1 - roadWidthAt(b.z1) * 0.5 - 2.0;
  const w = Math.max(4, x1 - x0);
  const d = Math.max(4, z1 - z0);
  return { bx, bz, x0, x1, z0, z1, w, d, perimeter: 2 * (w + d) };
}

/** Bogenlänge s der Ecke (0 = NW, 1 = NO, 2 = SO, 3 = SW). */
export function cornerS(loop: NpcLoop, corner: 0 | 1 | 2 | 3): number {
  if (corner === 0) return 0;
  if (corner === 1) return loop.w;
  if (corner === 2) return loop.w + loop.d;
  return loop.w * 2 + loop.d;
}

/** Punkt auf dem Rundweg an Bogenlänge s (0..perimeter), gegen den Uhrzeigersinn. */
export function sampleNpcLoop(loop: NpcLoop, sIn: number, out: NpcPoint): NpcPoint {
  const per = loop.perimeter;
  let s = sIn % per;
  if (s < 0) s += per;
  if (s < loop.w) {
    out.x = loop.x0 + s;
    out.z = loop.z0;
    out.tx = 1;
    out.tz = 0;
  } else if (s < loop.w + loop.d) {
    const t = s - loop.w;
    out.x = loop.x1;
    out.z = loop.z0 + t;
    out.tx = 0;
    out.tz = 1;
  } else if (s < loop.w * 2 + loop.d) {
    const t = s - loop.w - loop.d;
    out.x = loop.x1 - t;
    out.z = loop.z1;
    out.tx = -1;
    out.tz = 0;
  } else {
    const t = s - loop.w * 2 - loop.d;
    out.x = loop.x0;
    out.z = loop.z1 - t;
    out.tx = 0;
    out.tz = -1;
  }
  out.s = s;
  return out;
}

/** Nächste Bogenlänge auf dem Rundweg zu (x, z). */
export function nearestSOnLoop(loop: NpcLoop, x: number, z: number): number {
  const cx = Math.max(loop.x0, Math.min(loop.x1, x));
  const cz = Math.max(loop.z0, Math.min(loop.z1, z));
  const d0 = (cx - x) ** 2 + (loop.z0 - z) ** 2;
  const d1 = (loop.x1 - x) ** 2 + (cz - z) ** 2;
  const d2 = (cx - x) ** 2 + (loop.z1 - z) ** 2;
  const d3 = (loop.x0 - x) ** 2 + (cz - z) ** 2;
  const min = Math.min(d0, d1, d2, d3);
  if (min === d0) return cx - loop.x0;
  if (min === d1) return loop.w + (cz - loop.z0);
  if (min === d2) return loop.w + loop.d + (loop.x1 - cx);
  return loop.w * 2 + loop.d + (loop.z1 - cz);
}

export interface NpcAgent {
  def: NpcDef;
  loop: NpcLoop;
  x: number;
  z: number;
  heading: number;
  s: number;
  dir: 1 | -1;
  speed: number;
  baseSpeed: number;
  phase: number;
  lateral: number;
  lateralTarget: number;
  state: NpcState;
  stateTimer: number;
  waitTimer: number;
  lookTimer: number;
  lookHeading: number;
  homeX: number;
  homeZ: number;
  homeHeading: number;
  dodgeX: number;
  dodgeZ: number;
  fleeX: number;
  fleeZ: number;
  kiezX: number;
  kiezZ: number;
  cornerCooldown: number;
  /** Gruppenunterhaltung: true, solange die Figur gerade gestikuliert/spricht. */
  chatter: boolean;
  chatterTimer: number;
  hash: number;
}

export interface NpcUpdateContext {
  playerX: number;
  playerZ: number;
  onFoot: boolean;
  /** Spieler hat eine Waffe gezogen (nicht Fäuste). */
  weaponDrawn: boolean;
  vehicleX: number;
  vehicleZ: number;
  vehicleSpeed: number;
  hours: number;
}

export interface NpcNearest {
  agent: NpcAgent;
  dist: number;
}

const LOOK_RANGE = 6;
const DODGE_RANGE = 1.35;
const WEAPON_SCARE_RANGE = 9;
const CAR_SCARE_RANGE = 11;
const CAR_SCARE_SPEED = 6;

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 1000;
}

function lerpAngle(from: number, to: number, t: number): number {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * t;
}

function clampToLoop(loop: NpcLoop, x: number, z: number): { x: number; z: number } {
  return {
    x: Math.max(loop.x0 - 1.2, Math.min(loop.x1 + 1.2, x)),
    z: Math.max(loop.z0 - 1.2, Math.min(loop.z1 + 1.2, z)),
  };
}

/** Nächster NPC in Reichweite (oder null). Reine Funktion für Nähe-Erkennung und Tests. */
export function findNearestNpc(
  agents: readonly NpcAgent[],
  x: number,
  z: number,
  maxDist: number,
  excludeId?: string,
): NpcNearest | null {
  let best: NpcNearest | null = null;
  let bestSq = maxDist * maxDist;
  for (const agent of agents) {
    if (excludeId && agent.def.id === excludeId) continue;
    const dx = agent.x - x;
    const dz = agent.z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestSq) {
      bestSq = dSq;
      best = { agent, dist: Math.sqrt(dSq) };
    }
  }
  return best;
}

export class NpcSim {
  readonly agents: NpcAgent[] = [];
  private readonly point: NpcPoint = { x: 0, z: 0, tx: 0, tz: 0, s: 0 };
  private talkingId: string | null = null;
  private groupCounters = new Map<string, number>();

  constructor(defs: readonly NpcDef[]) {
    for (const def of defs) this.agents.push(this.createAgent(def));
  }

  private createAgent(def: NpcDef): NpcAgent {
    const loop = npcLoopForBlock(def.block[0], def.block[1]);
    const hash = hashId(def.id);
    const cs = cornerS(loop, def.corner);
    sampleNpcLoop(loop, cs, this.point);
    let homeX = this.point.x;
    let homeZ = this.point.z;
    let homeHeading = Math.atan2(-this.point.tx, -this.point.tz);

    // Gruppen stehen an derselben Ecke leicht versetzt und schauen sich an.
    let groupIndex = 0;
    if (def.group) {
      groupIndex = this.groupCounters.get(def.group) ?? 0;
      this.groupCounters.set(def.group, groupIndex + 1);
    }
    if (def.mode === 'group') {
      const offsets = [
        { x: 0, z: 0 },
        { x: 1.2, z: 0.5 },
        { x: -0.6, z: 1.1 },
      ];
      const off = offsets[groupIndex % offsets.length]!;
      const clamped = clampToLoop(loop, this.point.x + off.x, this.point.z + off.z);
      homeX = clamped.x;
      homeZ = clamped.z;
      // Blick zur Gruppenmitte (Ecke).
      homeHeading = Math.atan2(this.point.x - homeX, this.point.z - homeZ);
    } else if (def.mode === 'idle') {
      const inward = 0.7;
      const clamped = clampToLoop(loop, this.point.x - this.point.tx * inward, this.point.z - this.point.tz * inward);
      homeX = clamped.x;
      homeZ = clamped.z;
      homeHeading = Math.atan2(this.point.tx, this.point.tz);
    }

    const agent: NpcAgent = {
      def,
      loop,
      x: homeX,
      z: homeZ,
      heading: homeHeading,
      s: def.mode === 'walk' ? ((def.startProgress % 1) + 1) % 1 * loop.perimeter : cs,
      dir: 1,
      speed: 0,
      baseSpeed: def.speed,
      phase: hash * 0.01,
      lateral: 0,
      lateralTarget: 0,
      state: def.mode === 'walk' ? 'walk' : def.mode === 'crossing' ? 'wait' : def.mode,
      stateTimer: 0,
      waitTimer: 2 + (hash % 30) * 0.1,
      lookTimer: 0,
      lookHeading: homeHeading,
      homeX,
      homeZ,
      homeHeading,
      dodgeX: homeX,
      dodgeZ: homeZ,
      fleeX: 0,
      fleeZ: 0,
      kiezX: NPC_KIEZ_TREFF.x + ((hash % 7) - 3) * 0.6,
      kiezZ: NPC_KIEZ_TREFF.z + ((hash % 5) - 2) * 0.6,
      cornerCooldown: 0,
      chatter: false,
      chatterTimer: 1.5 + (hash % 40) * 0.1,
      hash,
    };

    if (agent.state === 'walk') this.placeOnLoop(agent);
    return agent;
  }

  private placeOnLoop(agent: NpcAgent): void {
    sampleNpcLoop(agent.loop, agent.s, this.point);
    const rx = -this.point.tz;
    const rz = this.point.tx;
    agent.x = this.point.x + rx * agent.lateral;
    agent.z = this.point.z + rz * agent.lateral;
  }

  get talkingNpcId(): string | null {
    return this.talkingId;
  }

  findAgent(id: string): NpcAgent | null {
    for (const agent of this.agents) {
      if (agent.def.id === id) return agent;
    }
    return null;
  }

  nearest(x: number, z: number, maxDist: number): NpcNearest | null {
    return findNearestNpc(this.agents, x, z, maxDist);
  }

  /** Gespräch starten: Figur bleibt stehen und dreht sich zum Spieler. */
  startTalking(id: string): boolean {
    const agent = this.findAgent(id);
    if (!agent) return false;
    this.talkingId = id;
    agent.state = 'talk';
    agent.speed = 0;
    agent.lateralTarget = 0;
    return true;
  }

  /** Gespräch beenden: Figur macht dort weiter, wo sie war. */
  stopTalking(): void {
    const id = this.talkingId;
    this.talkingId = null;
    if (!id) return;
    const agent = this.findAgent(id);
    if (!agent || agent.state !== 'talk') return;
    this.returnHome(agent);
  }

  /** Panikwelle (Schüsse, Explosionen, Sirenen): Figuren im Radius rennen weg. */
  panicWave(x: number, z: number, radius: number): void {
    const rSq = radius * radius;
    for (const agent of this.agents) {
      if (agent.state === 'talk') continue;
      const dx = agent.x - x;
      const dz = agent.z - z;
      if (dx * dx + dz * dz > rSq) continue;
      this.startScared(agent, x, z, 4 + (agent.hash % 20) * 0.1);
    }
  }

  private startScared(agent: NpcAgent, threatX: number, threatZ: number, duration: number): void {
    if (agent.state === 'talk') return;
    let dx = agent.x - threatX;
    let dz = agent.z - threatZ;
    let len = Math.hypot(dx, dz);
    if (len < 0.05) {
      const a = (agent.hash % 360) * (Math.PI / 180);
      dx = Math.cos(a);
      dz = Math.sin(a);
      len = 1;
    }
    agent.fleeX = dx / len;
    agent.fleeZ = dz / len;
    agent.state = 'scared';
    agent.stateTimer = duration;
    agent.speed = 4.2;
    agent.lateralTarget = 0;
  }

  private returnHome(agent: NpcAgent): void {
    const mode = agent.def.mode;
    if (mode === 'walk' || mode === 'crossing') {
      agent.s = nearestSOnLoop(agent.loop, agent.x, agent.z);
      agent.lateral = Math.max(-1.2, Math.min(1.2, agent.lateral));
      agent.state = 'walk';
      agent.speed = agent.baseSpeed;
      this.placeOnLoop(agent);
    } else {
      agent.state = mode;
      agent.speed = 0;
      agent.dodgeX = agent.homeX;
      agent.dodgeZ = agent.homeZ;
    }
  }

  update(dt: number, ctx: NpcUpdateContext): void {
    const step = Math.min(0.05, Math.max(0.0001, dt));
    const evening = isNpcEvening(ctx.hours);
    for (const agent of this.agents) {
      agent.phase += step * 2.2;
      if (agent.cornerCooldown > 0) agent.cornerCooldown -= step;
      if (agent.lookTimer > 0) agent.lookTimer -= step;

      const dxp = agent.x - ctx.playerX;
      const dzp = agent.z - ctx.playerZ;
      const distPlayerSq = dxp * dxp + dzp * dzp;

      if (agent.state === 'talk') {
        agent.speed = 0;
        const face = Math.atan2(ctx.playerX - agent.x, ctx.playerZ - agent.z);
        agent.heading = lerpAngle(agent.heading, face, 1 - Math.exp(-step * 10));
        // Leichtes Nicken beim Reden.
        agent.chatter = Math.sin(agent.phase * 2.2) > -0.2;
        continue;
      }

      // Bedrohung: gezogene Waffe oder rasendes Auto.
      if (agent.state !== 'scared') {
        if (ctx.weaponDrawn && distPlayerSq < WEAPON_SCARE_RANGE * WEAPON_SCARE_RANGE) {
          this.startScared(agent, ctx.playerX, ctx.playerZ, 4 + (agent.hash % 15) * 0.12);
        } else {
          const dxv = agent.x - ctx.vehicleX;
          const dzv = agent.z - ctx.vehicleZ;
          if (ctx.vehicleSpeed > CAR_SCARE_SPEED && dxv * dxv + dzv * dzv < CAR_SCARE_RANGE * CAR_SCARE_RANGE) {
            this.startScared(agent, ctx.vehicleX, ctx.vehicleZ, 4 + (agent.hash % 18) * 0.1);
          }
        }
      }

      // Kurz hinschauen und ausweichen.
      if (agent.state !== 'scared' && distPlayerSq < LOOK_RANGE * LOOK_RANGE) {
        agent.lookTimer = 1.1;
        agent.lookHeading = Math.atan2(ctx.playerX - agent.x, ctx.playerZ - agent.z);
        if (ctx.onFoot && distPlayerSq < DODGE_RANGE * DODGE_RANGE) {
          this.dodge(agent, dxp, dzp);
        }
      }

      // Abends Richtung Kiez/Kneipe.
      if (agent.def.eveningTarget === 'kiez') {
        if (evening && (agent.state === 'walk' || agent.state === 'wait' || agent.state === 'idle' || agent.state === 'group')) {
          agent.state = 'toKiez';
          agent.speed = agent.baseSpeed * 1.12;
          agent.lateralTarget = 0;
        } else if (!evening && (agent.state === 'toKiez' || agent.state === 'atKiez')) {
          this.returnHome(agent);
        }
      }

      switch (agent.state) {
        case 'walk':
          this.updateWalk(agent, step);
          break;
        case 'wait':
          this.updateWait(agent, step);
          break;
        case 'toKiez':
          this.updateToKiez(agent, step);
          break;
        case 'atKiez':
          this.updateChatter(agent, step);
          agent.heading = lerpAngle(agent.heading, agent.homeHeading, 1 - Math.exp(-step * 4));
          break;
        case 'idle':
        case 'group':
          this.updateIdle(agent, step);
          break;
        case 'dodge':
          this.updateDodge(agent, step);
          break;
        case 'scared':
          this.updateScared(agent, step, evening);
          break;
      }
    }
  }

  private updateWalk(agent: NpcAgent, step: number): void {
    const loop = agent.loop;
    const before = agent.s;
    agent.s += agent.dir * agent.baseSpeed * step;
    if (agent.s >= loop.perimeter) agent.s -= loop.perimeter;
    else if (agent.s < 0) agent.s += loop.perimeter;

    // An der Ecke (Ampel) warten.
    if (agent.def.waitsAtLights || agent.def.mode === 'crossing') {
      for (const c of [0, 1, 2, 3] as const) {
        const cs = cornerS(loop, c);
        const crossed = before <= cs && agent.s >= cs;
        if (crossed && agent.waitTimer <= 0 && agent.cornerCooldown <= 0) {
          agent.s = cs;
          agent.state = 'wait';
          agent.waitTimer = 2.5 + (agent.hash % 20) * 0.15;
          agent.speed = 0;
          break;
        }
      }
      if (agent.state !== 'walk') return;
    }

    const dl = agent.lateralTarget - agent.lateral;
    const lstep = 1.8 * step;
    agent.lateral += Math.abs(dl) <= lstep ? dl : Math.sign(dl) * lstep;
    agent.lateral = Math.max(-1.25, Math.min(1.25, agent.lateral));
    sampleNpcLoop(loop, agent.s, this.point);
    const rx = -this.point.tz;
    const rz = this.point.tx;
    agent.x = this.point.x + rx * agent.lateral;
    agent.z = this.point.z + rz * agent.lateral;
    agent.speed = agent.baseSpeed;
    const walkHeading = Math.atan2(this.point.tx * agent.dir, this.point.tz * agent.dir);
    const want = agent.lookTimer > 0 ? agent.lookHeading : walkHeading;
    agent.heading = lerpAngle(agent.heading, want, 1 - Math.exp(-step * 9));
    agent.chatter = false;
  }

  private updateWait(agent: NpcAgent, step: number): void {
    agent.speed = 0;
    agent.waitTimer -= step;
    sampleNpcLoop(agent.loop, agent.s, this.point);
    const lookHeading = Math.atan2(this.point.tx, this.point.tz);
    const want = agent.lookTimer > 0 ? agent.lookHeading : lookHeading;
    agent.heading = lerpAngle(agent.heading, want, 1 - Math.exp(-step * 6));
    if (agent.lookTimer <= 0) agent.chatter = false;
    if (agent.waitTimer <= 0) {
      agent.waitTimer = 0;
      agent.cornerCooldown = 2.5;
      agent.state = 'walk';
    }
  }

  private updateToKiez(agent: NpcAgent, step: number): void {
    const dx = agent.kiezX - agent.x;
    const dz = agent.kiezZ - agent.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.6) {
      agent.state = 'atKiez';
      agent.speed = 0;
      agent.chatterTimer = 1 + (agent.hash % 20) * 0.1;
      return;
    }
    const travel = Math.min(dist, agent.baseSpeed * 1.12 * step);
    agent.x += (dx / dist) * travel;
    agent.z += (dz / dist) * travel;
    agent.heading = lerpAngle(agent.heading, Math.atan2(dx, dz), 1 - Math.exp(-step * 8));
    agent.speed = agent.baseSpeed * 1.12;
    agent.chatter = false;
  }

  private updateChatter(agent: NpcAgent, step: number): void {
    agent.chatterTimer -= step;
    if (agent.chatterTimer <= 0) {
      agent.chatter = !agent.chatter;
      agent.chatterTimer = agent.chatter ? 2.2 + (agent.hash % 15) * 0.12 : 1.4 + (agent.hash % 25) * 0.12;
    }
  }

  private updateIdle(agent: NpcAgent, step: number): void {
    agent.speed = 0;
    const dx = agent.homeX - agent.x;
    const dz = agent.homeZ - agent.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.05) {
      const travel = Math.min(dist, 1.4 * step);
      agent.x += (dx / dist) * travel;
      agent.z += (dz / dist) * travel;
    }
    const want = agent.lookTimer > 0 ? agent.lookHeading : agent.homeHeading;
    agent.heading = lerpAngle(agent.heading, want, 1 - Math.exp(-step * 6));
    if (agent.def.mode === 'group' || agent.def.mode === 'idle') {
      this.updateChatter(agent, step);
      if (agent.lookTimer > 0) agent.chatter = false;
    } else {
      agent.chatter = false;
    }
  }

  private updateDodge(agent: NpcAgent, step: number): void {
    agent.stateTimer -= step;
    const dx = agent.dodgeX - agent.x;
    const dz = agent.dodgeZ - agent.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.03 && agent.stateTimer > 0) {
      const travel = Math.min(dist, 4.2 * step);
      agent.x += (dx / dist) * travel;
      agent.z += (dz / dist) * travel;
    }
    agent.heading = lerpAngle(agent.heading, agent.lookHeading, 1 - Math.exp(-step * 10));
    agent.speed = 2.4;
    if (agent.stateTimer <= 0) {
      agent.chatter = false;
      agent.state = agent.def.mode === 'walk' || agent.def.mode === 'crossing' ? 'walk' : agent.def.mode;
      agent.speed = 0;
    }
  }

  private updateScared(agent: NpcAgent, step: number, evening: boolean): void {
    agent.x += agent.fleeX * 4.2 * step;
    agent.z += agent.fleeZ * 4.2 * step;
    agent.heading = lerpAngle(agent.heading, Math.atan2(agent.fleeX, agent.fleeZ), 1 - Math.exp(-step * 12));
    agent.speed = 4.2;
    agent.stateTimer -= step;
    agent.chatter = false;
    if (agent.stateTimer <= 0) {
      if (agent.def.eveningTarget === 'kiez' && evening) {
        agent.state = 'toKiez';
        return;
      }
      this.returnHome(agent);
    }
  }

  private dodge(agent: NpcAgent, dxp: number, dzp: number): void {
    let len = Math.hypot(dxp, dzp);
    let ax = -dxp;
    let az = -dzp;
    if (len < 0.05) {
      ax = 1;
      az = 0;
      len = 1;
    }
    ax /= len;
    az /= len;
    if (agent.state === 'walk' || agent.state === 'wait') {
      // Seitlich auf dem Gehweg ausweichen (entgegen der Spielerposition).
      sampleNpcLoop(agent.loop, agent.s, this.point);
      const rx = -this.point.tz;
      const rz = this.point.tx;
      const side = dxp * rx + dzp * rz;
      const sign = side >= 0 ? -1 : 1;
      agent.lateralTarget = Math.max(-1.25, Math.min(1.25, agent.lateral + sign * 1.1));
      return;
    }
    if (agent.state === 'idle' || agent.state === 'group') {
      agent.dodgeX = agent.homeX + ax * 1.1;
      agent.dodgeZ = agent.homeZ + az * 1.1;
      agent.state = 'dodge';
      agent.stateTimer = 0.8;
    }
  }

  getDebugState(): { talkingId: string | null; agents: Array<{ id: string; name: string; state: NpcState; x: number; z: number }> } {
    return {
      talkingId: this.talkingId,
      agents: this.agents.map((agent) => ({
        id: agent.def.id,
        name: agent.def.name,
        state: agent.state,
        x: Math.round(agent.x * 100) / 100,
        z: Math.round(agent.z * 100) / 100,
      })),
    };
  }
}

