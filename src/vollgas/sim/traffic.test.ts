import { describe, expect, it } from 'vitest';
import { startPose } from './track.ts';
import {
  BOT_LENGTH,
  cycleAt,
  createTrafficNetwork,
  idmAccel,
  idmFree,
  LANE_SPEED,
  loopPosAt,
  PHASE_DURATION,
  SIGNAL_PERIOD,
  signalAt,
  TrafficSystem,
  type PlayerObstacle,
} from './traffic.ts';

const start = startPose();
const stillPlayer: PlayerObstacle = { x: start.x, z: start.z, vx: 0, vz: 0 };

describe('Spur-Netz', () => {
  const net = createTrafficNetwork();

  it('hat drei Kreuzungen, zwei Viertel-Runden und alle Loops sind geschlossen', () => {
    expect(net.junctions.length).toBe(3);
    expect(net.loops.map((l) => l.id)).toEqual(['ringF', 'ringB', 'side0', 'side1', 'side2', 'districtHafen', 'districtAltstadt']);
    for (const loop of net.loops) {
      expect(loop.length).toBeGreaterThan(100);
      // Jede Spur endet dort, wo die nächste beginnt (auch über den Loopschluss).
      for (let i = 0; i < loop.lanes.length; i += 1) {
        const a = loop.lanes[i]!;
        const b = loop.lanes[(i + 1) % loop.lanes.length]!;
        const gap = Math.hypot(a.xs[a.xs.length - 1]! - b.xs[0]!, a.zs[a.zs.length - 1]! - b.zs[0]!);
        expect(gap).toBeLessThan(0.6);
      }
    }
  });

  it('jede Nebenstraße hat Hinweg, Wende, Rückweg, Abbiege- und Einfädelkurve', () => {
    for (const j of net.junctions) {
      expect(net.lanes.has(`SO${j.index}`)).toBe(true);
      expect(net.lanes.has(`SI${j.index}`)).toBe(true);
      expect(net.lanes.has(`UT${j.index}`)).toBe(true);
      expect(net.lanes.has(`TI${j.index}`)).toBe(true);
      expect(net.lanes.has(`MI${j.index}`)).toBe(true);
      // Haltelinie liegt vor dem Zebrastreifen.
      const si = net.lanes.get(`SI${j.index}`)!;
      expect(si.stopS).toBeCloseTo(si.length, 5);
      expect(si.group).toBe('side');
      // Die Nebenstraße wird von der Ringseite bedient, auf der sie rechts liegt.
      const loop = net.loopById.get(`side${j.index}`)!;
      expect(loop.laneIds).toContain(`SO${j.index}`);
    }
    // Allee liegt links der Vorwärtsrichtung und wird daher von der Gegenrichtung bedient.
    const allee = net.junctions.find((j) => j.road.id === 'allee')!;
    expect(allee.servedDir).toBe('bwd');
  });

  it('Ring-Spuren halten Abstand zur Straßenmitte und Kreuzungen sind Lücken', () => {
    const rf = net.lanes.get('RF0')!;
    expect(rf.group).toBe('ring');
    expect(rf.stopS).toBeLessThan(rf.length);
    expect(rf.stopS).toBeGreaterThan(rf.length - 8);
    expect(LANE_SPEED.ring).toBeGreaterThan(LANE_SPEED.turn);
  });
});

describe('Ampelschaltung', () => {
  it('durchläuft Ring-Grün, Gelb, Rot, Nebenstraßen-Grün und Fußgänger-Grün', () => {
    let t = 0;
    const at = (time: number) => cycleAt(time % SIGNAL_PERIOD);
    expect(at(t).phase).toBe('ringGreen');
    expect(at(t).ring).toBe('green');
    expect(at(t).ped).toBe(false);
    t += PHASE_DURATION.ringGreen;
    expect(at(t + 0.1).phase).toBe('ringYellow');
    expect(at(t + 0.1).ring).toBe('yellow');
    t += PHASE_DURATION.ringYellow;
    expect(at(t + 0.1).phase).toBe('allRed1');
    expect(at(t + 0.1).ring).toBe('red');
    expect(at(t + 0.1).side).toBe('red');
    t += PHASE_DURATION.allRed1;
    expect(at(t + 0.1).phase).toBe('sideGreen');
    expect(at(t + 0.1).side).toBe('green');
    expect(at(t + 0.1).ring).toBe('red');
    t += PHASE_DURATION.sideGreen + PHASE_DURATION.sideYellow + PHASE_DURATION.allRed2;
    expect(at(t + 0.1).phase).toBe('pedGreen');
    expect(at(t + 0.1).ped).toBe(true);
    expect(at(t + 0.1).pedCanStart).toBe(true);
    expect(at(t + 2).pedCanStart).toBe(false);
    expect(at(t + 0.1).ring).toBe('red');
    expect(at(t + 0.1).side).toBe('red');
    // Nach einer Periode beginnt alles von vorn.
    expect(at(SIGNAL_PERIOD + 0.01).phase).toBe('ringGreen');
  });

  it('Kreuzungen schalten mit Versatz', () => {
    const net = createTrafficNetwork();
    const a = signalAt(net, 0, 3);
    const b = signalAt(net, 1, 3);
    expect(a.phase).not.toBe(b.phase);
  });
});

describe('IDM', () => {
  it('freie Fahrt: beschleunigt unter Wunschtempo, bremst darüber', () => {
    expect(idmFree(0, 12)).toBeGreaterThan(0);
    expect(idmFree(12, 12)).toBeCloseTo(0, 6);
    expect(idmFree(18, 12)).toBeLessThan(-1);
  });

  it('Vordermann: hält Abstand und bremst bei zu wenig Platz', () => {
    // Sicherheitsabstand bei 12 m/s und stehendem Vordermann in 30 m: noch sanft.
    const far = idmAccel(12, 12, 60, 0);
    const near = idmAccel(12, 12, 6, 0);
    expect(near).toBeLessThan(-2);
    expect(far).toBeGreaterThan(near);
    // Hinter einem gleich schnellen Vordermann mit großem Abstand kaum Bremsung.
    const follow = idmAccel(12, 12, 45, 12);
    expect(follow).toBeGreaterThan(-0.35);
    // Ohne Vordermann (gap = Infinity) gilt die freie Fahrt.
    expect(idmAccel(9, 12, Infinity, 0)).toBeCloseTo(idmFree(9, 12), 6);
    // Bei stillstehendem Bot direkt hinter dem Vordermann bleibt die Beschleunigung negativ.
    expect(idmAccel(0, 12, 1, 0)).toBeLessThan(0);
  });
});

interface SimStats {
  stoppedForSignal: number;
  restartedAfterSignal: number;
  minBotDistance: number;
  minPlayerDistance: number;
  redViolations: number;
}

/** Simuliert das Netz und sammelt Kennzahlen für die Prüfungen. */
function simulate(traffic: TrafficSystem, seconds: number, playerAt: (t: number) => PlayerObstacle, dt = 1 / 30, timeOffset = 0): SimStats {
  const stats: SimStats = { stoppedForSignal: 0, restartedAfterSignal: 0, minBotDistance: Infinity, minPlayerDistance: Infinity, redViolations: 0 };
  const restarts = new Map<number, { t: number; j: number; group: 'ring' | 'side' }>();
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    const t = timeOffset + i * dt;
    const player = playerAt(t);
    traffic.update(dt, t, player);
    for (const b of traffic.bots) {
      if (!Number.isFinite(b.x) || !Number.isFinite(b.z) || !Number.isFinite(b.v)) throw new Error('Bot hat ungültige Werte');
      expect(b.v).toBeLessThan(16);
      const lane = traffic.network.lanes.get(b.laneId)!;
      // An Rot hält der Bot vor der Haltelinie (Toleranz 0,6 m).
      if (lane.endJunction >= 0 && b.waiting === 'signal' && b.v < 0.05) {
        if (b.s > lane.stopS + 0.6) stats.redViolations += 1;
      }
      // Anfahren nach Rot: Bot stand an der Ampel und fährt später wieder los.
      if (b.waiting === 'signal' && b.v < 0.05 && lane.endJunction >= 0) {
        stats.stoppedForSignal += 1;
        restarts.set(b.id, { t, j: lane.endJunction, group: lane.group! });
      } else if (restarts.has(b.id)) {
        const r = restarts.get(b.id)!;
        if (b.v > 3.5) {
          const cyc = signalAt(traffic.network, r.j, t);
          const state = r.group === 'ring' ? cyc.ring : cyc.side;
          if (state === 'green' || t - r.t > 0.2) stats.restartedAfterSignal += 1;
          restarts.delete(b.id);
        }
      }
      stats.minPlayerDistance = Math.min(stats.minPlayerDistance, Math.hypot(b.x - player.x, b.z - player.z));
    }
    for (let i2 = 0; i2 < traffic.bots.length; i2 += 1) {
      for (let k = i2 + 1; k < traffic.bots.length; k += 1) {
        const a = traffic.bots[i2]!;
        const c = traffic.bots[k]!;
        stats.minBotDistance = Math.min(stats.minBotDistance, Math.hypot(a.x - c.x, a.z - c.z));
      }
    }
  }
  return stats;
}

describe('Bot-Verkehr', () => {
  it('spawnt 17 Bots in der Nähe des Spielers und in den neuen Vierteln', () => {
    const net = createTrafficNetwork();
    const traffic = new TrafficSystem(net, start);
    expect(traffic.bots.length).toBe(17);
    expect(traffic.bots.filter((b) => b.loopId === 'districtHafen').length).toBe(3);
    expect(traffic.bots.filter((b) => b.loopId === 'districtAltstadt').length).toBe(2);
    const near = traffic.bots.filter((b) => Math.hypot(b.x - start.x, b.z - start.z) < 220);
    expect(near.length).toBeGreaterThanOrEqual(8);
    for (const b of traffic.bots) {
      expect(Number.isFinite(b.x) && Number.isFinite(b.z)).toBe(true);
      expect(b.v).toBeGreaterThan(0);
    }
  });

  it('fährt ohne Kollisionen, hält an Rot und startet bei Grün wieder', () => {
    const net = createTrafficNetwork();
    const traffic = new TrafficSystem(net, start);
    const stats = simulate(traffic, 75, () => stillPlayer);
    expect(stats.redViolations).toBe(0);
    expect(stats.stoppedForSignal).toBeGreaterThan(20);
    expect(stats.restartedAfterSignal).toBeGreaterThan(0);
    // Bots überholen sich nicht: Mitte-zu-Mitte bleibt mehr als eine Wagenlänge Abstand.
    expect(stats.minBotDistance).toBeGreaterThan(BOT_LENGTH + 0.6);
    // Der Spieler steht neben der Fahrspur: Bots fahren normal an ihm vorbei.
    expect(stats.minPlayerDistance).toBeGreaterThan(2.5);
  });

  it('fährt nicht durch den Spieler: bremst und hält vor ihm an', () => {
    const net = createTrafficNetwork();
    const traffic = new TrafficSystem(net, start);
    // Einen Ring-Bot in Fahrtrichtung nehmen und den Spieler 20 m vor ihm auf die Spur stellen.
    const bot = traffic.bots.find((b) => b.loopId === 'ringF' && b.laneId.startsWith('RF'))!;
    const ahead = loopPosAt(bot.loop, bot.loopPos + 20);
    const player: PlayerObstacle = { x: ahead.x, z: ahead.z, vx: 0, vz: 0 };
    const startPos = bot.loopPos;
    const dt = 1 / 30;
    let t = 0;
    let minDist = Infinity;
    for (let i = 0; i < 30 * 12; i += 1) {
      t += dt;
      traffic.update(dt, t, player);
      minDist = Math.min(minDist, Math.hypot(bot.x - player.x, bot.z - player.z));
    }
    // Der Bot bewegt sich auf den Spieler zu (näher als 20 m), durchfährt ihn aber nicht.
    expect(minDist).toBeLessThan(11);
    expect(minDist).toBeGreaterThan(3.0);
    expect(bot.v).toBeLessThan(0.6);
    // Er hat sich vom Start wegbewegt und steht vor dem Spieler.
    const moved = (bot.loopPos - startPos + bot.loop.length) % bot.loop.length;
    expect(moved).toBeGreaterThan(6);
    expect(moved).toBeLessThan(20);
    // Steinerner Spieler auf der Spur: der Bot bleibt stehen, auch nach weiteren Sekunden.
    for (let i = 0; i < 30 * 5; i += 1) {
      t += dt;
      traffic.update(dt, t, player);
    }
    expect(bot.v).toBeLessThan(0.2);
    expect(Math.hypot(bot.x - player.x, bot.z - player.z)).toBeGreaterThan(3.0);
  });

  it('lässt eine Kreuzung nicht von einem auf Rot wartenden Bot blockiert', () => {
    const net = createTrafficNetwork();
    const traffic = new TrafficSystem(net, start);
    const dt = 1 / 30;
    const stuckSince = new Map<number, number>();
    const released = new Set<number>();
    // Spieler steht auf der Gegenfahrbahn der Runde, damit der Verkehr wie im Browser läuft.
    const parked: PlayerObstacle = { x: -95, z: 170.3, vx: 0, vz: 0 };
    for (let i = 0; i < 30 * 110; i += 1) {
      const t = i * dt;
      traffic.update(dt, t, parked);
      const tokens = traffic.tokenInfo();
      for (let j = 0; j < tokens.length; j += 1) {
        const tk = tokens[j];
        let stuck = false;
        if (tk) {
          const holder = traffic.bots[tk.botId]!;
          const lane = net.lanes.get(holder.laneId)!;
          // Halter steht noch vor der Haltelinie (auf Rot, im Stau oder vor einem Hindernis).
          if (lane.endJunction === j && lane.stopS - holder.s > 0.5 && holder.v < 0.35) stuck = true;
        }
        if (stuck) {
          const since = stuckSince.get(j) ?? t;
          stuckSince.set(j, since);
          expect(t - since).toBeLessThan(0.5);
        } else if (stuckSince.has(j)) {
          released.add(j);
          stuckSince.delete(j);
        }
      }
    }
    // Mindestens einmal wurde ein Token so freigegeben, damit andere Richtungen fahren können.
    expect(released.size).toBeGreaterThan(0);
  });

  it('setzt weit entfernte Bots wieder in die Nähe des Spielers', () => {
    const net = createTrafficNetwork();
    const traffic = new TrafficSystem(net, start);
    // Spieler weit weg von allen Bots auf der Westseite der Runde.
    const far: PlayerObstacle = { x: -212, z: 68, vx: 0, vz: 0 };
    simulate(traffic, 8, () => far);
    const near = traffic.bots.filter((b) => Math.hypot(b.x - far.x, b.z - far.z) < 260);
    expect(near.length).toBeGreaterThanOrEqual(6);
  });
});
