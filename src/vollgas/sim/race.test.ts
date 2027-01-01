import { describe, expect, it } from 'vitest';
import {
  PLAYER_GRID_SLOT,
  RACE_PRIZE_SHARE,
  RaceSession,
  projectOnRoute,
  raceGrid,
  racePrize,
  raceStartPose,
  RACE_ROUTES,
  routePoseAt,
  starsForRacePlace,
} from './race.ts';
import { applyMissionResult, emptyProgress, getMission, parseProgress, serializeProgress } from './missions.ts';
import { highwayRaceBlocked } from './highway.ts';
import { applySteeringAssist, createAssistCache } from './assist.ts';
import { createVehicleState, makeInput } from './physics.ts';
import { getVehicle } from './vehicles.ts';

function runSession(routeId: 'altstadt' | 'hafen' | 'stadt' | 'berg', level: 'leicht' | 'mittel' | 'hart', playerSpeed: number, maxSeconds = 240) {
  const def = getMission(routeId === 'altstadt' ? 'rennen-altstadt' : routeId === 'hafen' ? 'rennen-hafen' : routeId === 'berg' ? 'passjagd' : 'rennen-stadt')!;
  const route = RACE_ROUTES[routeId];
  const session = new RaceSession();
  session.start({ routeId, laps: def.laps ?? 2, level });
  const grid = raceGrid(route);
  const player = { ...grid[PLAYER_GRID_SLOT]!, speed: 0 };
  let playerS = grid[PLAYER_GRID_SLOT]!.s;
  let started = false;
  const dt = 1 / 60;
  for (let step = 0; step < maxSeconds * 60; step += 1) {
    const before = session.phase;
    if (started && playerSpeed > 0) {
      playerS += playerSpeed * dt;
    }
    const pose = routePoseAt(route, playerS, grid[PLAYER_GRID_SLOT]!.lateral);
    player.x = pose.x;
    player.z = pose.z;
    player.yaw = pose.yaw;
    const event = session.update(dt, player);
    if (event === 'start') started = true;
    if (before === 'countdown' && session.phase === 'countdown') {
      // Während des Countdowns bleibt alles stehen.
      expect(session.racers.every((r) => r.speed === 0)).toBe(true);
    }
  }
  return session;
}

describe('Rennstrecken und Startaufstellung', () => {
  it('hat fünf Strecken mit Länge, Ecken und Startplätzen', () => {
    for (const id of ['altstadt', 'hafen', 'stadt', 'berg', 'autobahn'] as const) {
      const route = RACE_ROUTES[id];
      expect(route.points.length).toBeGreaterThanOrEqual(12);
      expect(route.length).toBeGreaterThan(200);
      expect(route.cornerSpeed.length).toBe(route.points.length);
      expect(route.cornerSpeed.every((v) => v >= 6.5 && v <= 50)).toBe(true);
      const grid = raceGrid(route);
      expect(grid).toHaveLength(4);
      // Alle vier Startplätze sind verschieden und mindestens 2,4 m auseinander.
      for (let i = 0; i < 4; i += 1) {
        for (let j = i + 1; j < 4; j += 1) {
          expect(Math.hypot(grid[i]!.x - grid[j]!.x, grid[i]!.z - grid[j]!.z)).toBeGreaterThan(2.4);
        }
      }
      const start = raceStartPose(id);
      expect(start.x).toBeCloseTo(grid[PLAYER_GRID_SLOT]!.x, 5);
      expect(start.z).toBeCloseTo(grid[PLAYER_GRID_SLOT]!.z, 5);
    }
  });

  it('drei Rennen: Altstadt 2, Hafen 3, Stadt 1 Runde', () => {
    expect(getMission('rennen-altstadt')!.laps).toBe(2);
    expect(getMission('rennen-hafen')!.laps).toBe(3);
    expect(getMission('rennen-stadt')!.laps).toBe(1);
    for (const id of ['rennen-altstadt', 'rennen-hafen', 'rennen-stadt', 'passjagd']) {
      expect(getMission(id)!.type).toBe('rennen');
    }
  });

  it('Autobahn v1.29: Ringstrecke auf der Außenfahrbahn, Start ohne Kontakt, KI 130–150 km/h mit Bremsen an den Anschlüssen', () => {
    const route = RACE_ROUTES.autobahn;
    expect(route.length).toBeGreaterThan(4700);
    expect(route.length).toBeLessThan(4900);
    const cs = route.cornerSpeed;
    expect(Math.max(...cs)).toBe(50);
    expect(Math.min(...cs)).toBeGreaterThanOrEqual(34);
    expect(Math.min(...cs)).toBeLessThanOrEqual(35);
    // Rennlinie liegt auf Spur 1 der Außenfahrbahn (nicht auf dem Standstreifen, nicht auf der Gegenrichtung).
    for (const p of route.points) {
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(766);
      expect(Math.hypot(p.x, p.z)).toBeLessThan(768);
    }
    // Start/Ziel an der Ostseite, Fahrtrichtung Ring (Norden, +z).
    const start = routePoseAt(route, 0, 0);
    expect(start.x).toBeGreaterThan(766);
    expect(Math.abs(start.z)).toBeLessThan(0.5);
    expect(Math.abs(start.yaw)).toBeLessThan(0.05);
    // Startaufstellung: genug Abstand für einen kontaktfreien Start.
    const grid = raceGrid(route);
    for (let i = 0; i < 4; i += 1) {
      for (let j = i + 1; j < 4; j += 1) {
        expect(Math.hypot(grid[i]!.x - grid[j]!.x, grid[i]!.z - grid[j]!.z)).toBeGreaterThan(3.3);
      }
    }
    const session = new RaceSession();
    session.start({ routeId: 'autobahn', laps: 1, level: 'mittel' });
    expect(session.racers.map((r) => Math.round(r.style.vmax * 3.6))).toEqual([150, 145, 140]);
    const p0 = grid[PLAYER_GRID_SLOT]!;
    const player = { x: p0.x, z: p0.z, yaw: p0.yaw, speed: 0 };
    const top = [0, 0, 0];
    const low = [Infinity, Infinity, Infinity];
    let maxLat = 0;
    let started = false;
    let elapsed = 0;
    for (let step = 0; step < 220 * 60; step += 1) {
      const ev = session.update(1 / 60, player, (bx, bz) => highwayRaceBlocked(bx, bz));
      if (ev === 'start') started = true;
      if (started) elapsed = session.elapsed;
      if (started && elapsed > 12) {
        session.racers.forEach((r, i) => {
          top[i] = Math.max(top[i]!, r.speed * 3.6);
          low[i] = Math.min(low[i]!, r.speed * 3.6);
          maxLat = Math.max(maxLat, Math.abs(r.lateral));
        });
      }
      if (session.racers.every((r) => r.finished)) break;
    }
    expect(session.racers.every((r) => r.finished)).toBe(true);
    for (const r of session.racers) {
      expect(r.finishTime!).toBeGreaterThan(105);
      expect(r.finishTime!).toBeLessThan(170);
    }
    for (let i = 0; i < 3; i += 1) {
      // Spitze 130–150 km/h, an den Anschlüssen wird spürbar gebremst.
      expect(top[i]!).toBeGreaterThanOrEqual(130);
      expect(top[i]!).toBeLessThanOrEqual(150.5);
      expect(low[i]!).toBeLessThan(120);
    }
    // Sauber in der Spur, kein Ausbruch über die Leitplanken.
    expect(maxLat).toBeLessThan(2.1);
    expect(session.wallCorrections).toBeLessThan(session.racers.length * 3);
    for (const r of session.racers) {
      expect(highwayRaceBlocked(r.x, r.z)).toBe(false);
    }
  });

  it('Passjagd: Bergstrecke, 1 Runde, 2.500 € und mittlere KI 9–11 m/s, in Kehren deutlich langsamer', () => {
    const def = getMission('passjagd')!;
    expect(def.raceTrack).toBe('berg');
    expect(def.laps).toBe(1);
    expect(def.reward).toBe(2500);
    expect(def.raceLevel).toBe('mittel');
    const route = RACE_ROUTES.berg;
    expect(route.length).toBeGreaterThan(1500);
    expect(route.grade!.some((g) => g > 0.1) && route.grade!.some((g) => g < -0.1)).toBe(true);
    // Mittlere Gegner: auf Geraden 9–11 m/s, in engen Kehren klar darunter.
    const session = new RaceSession();
    session.start({ routeId: 'berg', laps: 1, level: 'mittel' });
    expect(session.racers.map((r) => r.style.vmax)).toEqual([10.8, 10.3, 9.8]);
    expect(Math.min(...session.racers.map((r) => r.style.vmax))).toBeGreaterThanOrEqual(9);
    expect(Math.max(...session.racers.map((r) => r.style.vmax))).toBeLessThanOrEqual(11);
    expect(Math.min(...route.cornerSpeed)).toBeLessThan(8);
    // Ein zügiger Spieler (12 m/s, ohne Gasannahme) gewinnt die Passjagd.
    const won = runSession('berg', 'mittel', 12, 300);
    expect(won.phase).toBe('finished');
    expect(won.result!.place).toBe(1);
    expect(won.result!.timeUsed).toBeLessThan(240);
    // Auch mit stehendem Spieler fahren alle drei Gegner ihre Runde zu Ende.
    const field = runSession('berg', 'mittel', 0, 300);
    expect(field.racers.every((r) => r.finished)).toBe(true);
    for (const r of field.racers) {
      expect(r.finishTime!).toBeGreaterThan(150);
      expect(r.finishTime!).toBeLessThan(280);
    }
  });
});

describe('Preisgeld, Platzierung und Sterne', () => {
  it('zahlt 1. Platz voll, 2./3. weniger, 4. Trostgeld', () => {
    expect(RACE_PRIZE_SHARE).toEqual([1, 0.6, 0.35, 0.15]);
    expect(racePrize(1000, 1)).toBe(1000);
    expect(racePrize(1000, 2)).toBe(600);
    expect(racePrize(1000, 3)).toBe(350);
    expect(racePrize(1000, 4)).toBe(150);
    expect(racePrize(1000, 1, true)).toBe(2000);
    expect(racePrize(1000, 4, true)).toBe(300);
    expect(racePrize(1000, 9)).toBe(150);
  });

  it('Sterne nach Platz: 1. = 3, 2. = 2, 3. = 1, 4. = 0', () => {
    expect([1, 2, 3, 4].map(starsForRacePlace)).toEqual([3, 2, 1, 0]);
  });

  it('Auftragsergebnis: Geld nach Platz, Bestzeit und bester Platz werden gespeichert', () => {
    const def = getMission('rennen-altstadt')!;
    const win = applyMissionResult(emptyProgress(), def, { missionId: def.id, success: true, stars: 3, place: 1, timeUsed: 42.5 });
    expect(win.reward).toBe(def.reward);
    expect(win.stars).toBe(3);
    expect(win.record).toBe(true);
    expect(win.progress.best[def.id]!.place).toBe(1);
    expect(win.progress.best[def.id]!.time).toBe(42.5);

    // Später: schlechterer Platz, aber schnellere Zeit -> Geld nach Platz, Bestzeit verbessert, Platz bleibt 1.
    const second = applyMissionResult(win.progress, def, { missionId: def.id, success: true, stars: 2, place: 2, timeUsed: 40.1 });
    expect(second.reward).toBe(Math.round(def.reward * 0.6));
    expect(second.progress.best[def.id]!.place).toBe(1);
    expect(second.progress.best[def.id]!.time).toBe(40.1);
    expect(second.record).toBe(true);
    expect(second.progress.money).toBe(win.reward + second.reward);

    // Letzter Platz: Trostgeld, Bestzeit bleibt, bester Platz bleibt.
    const fourth = applyMissionResult(second.progress, def, { missionId: def.id, success: true, stars: 0, place: 4, timeUsed: 55 });
    expect(fourth.reward).toBe(Math.round(def.reward * 0.15));
    expect(fourth.stars).toBe(0);
    expect(fourth.progress.best[def.id]!.place).toBe(1);
    expect(fourth.progress.best[def.id]!.time).toBe(40.1);
    expect(fourth.progress.money).toBe(second.progress.money + fourth.reward);

    // Neuer bester Platz verbessert den Eintrag.
    const p4 = { money: 0, best: { [def.id]: { stars: 0, runs: 1, place: 4, time: 60 } } };
    const better = applyMissionResult(p4, def, { missionId: def.id, success: true, stars: 2, place: 2, timeUsed: 50 });
    expect(better.progress.best[def.id]!.place).toBe(2);
    expect(better.record).toBe(true);
    expect(better.progress.best[def.id]!.time).toBe(50);
  });

  it('bester Platz bleibt in localStorage erhalten', () => {
    const def = getMission('rennen-hafen')!;
    const res = applyMissionResult(emptyProgress(), def, { missionId: def.id, success: true, stars: 2, place: 2, timeUsed: 61.2 });
    const loaded = parseProgress(serializeProgress(res.progress));
    expect(loaded.best[def.id]!.place).toBe(2);
    expect(loaded.best[def.id]!.time).toBe(61.2);
    expect(loaded.money).toBe(Math.round(def.reward * 0.6));
  });
});

describe('Rennen mit Countdown, Gegnern und Zielwertung', () => {
  it('Countdown 3-2-1-Start: vor dem Start steht alles, danach fahren die Gegner', () => {
    const session = new RaceSession();
    session.start({ routeId: 'altstadt', laps: 2, level: 'leicht' });
    const grid = raceGrid(RACE_ROUTES.altstadt);
    const player = { ...grid[PLAYER_GRID_SLOT]!, speed: 0 };
    expect(session.phase).toBe('countdown');
    expect(session.countdown).toBe(3);
    let startEvents = 0;
    for (let i = 0; i < 60; i += 1) {
      if (session.update(1 / 60, player) === 'start') startEvents += 1;
      expect(session.racers.every((r) => r.speed === 0)).toBe(true);
    }
    expect(session.phase).toBe('countdown');
    expect(session.countdown).toBeGreaterThan(1.9);
    for (let i = 0; i < 150; i += 1) {
      if (session.update(1 / 60, player) === 'start') startEvents += 1;
    }
    expect(startEvents).toBe(1);
    expect(session.phase).toBe('running');
    for (let i = 0; i < 180; i += 1) session.update(1 / 60, player);
    // Gegner sind losgefahren und lenken unterschiedlich.
    for (const r of session.racers) {
      expect(Math.hypot(r.x - grid[r.index]!.x, r.z - grid[r.index]!.z)).toBeGreaterThan(5);
      expect(r.speed).toBeGreaterThan(3);
      expect(Math.abs(r.lateral)).toBeLessThan(RACE_ROUTES.altstadt.maxLat + 2);
    }
  });

  it('schneller Spieler gewinnt, langsamer Spieler wird Letzter mit Trostgeld', () => {
    const fast = runSession('altstadt', 'leicht', 32);
    expect(fast.phase).toBe('finished');
    expect(fast.playerFinished).toBe(true);
    const fastRes = fast.result!;
    expect(fastRes.place).toBe(1);
    expect(fastRes.stars).toBe(3);
    // v1.27: Zielreihenfolge für die Meisterschaftstabelle (Gegner 0..2, Spieler 3).
    expect([...fastRes.order].sort()).toEqual([0, 1, 2, 3]);
    expect(fastRes.order[0]).toBe(3);
    const def = getMission('rennen-altstadt')!;
    expect(applyMissionResult(emptyProgress(), def, { missionId: def.id, success: true, stars: fastRes.stars, place: fastRes.place, timeUsed: fastRes.timeUsed }).reward).toBe(def.reward);

    const slow = runSession('hafen', 'mittel', 7, 260);
    expect(slow.phase).toBe('finished');
    const slowRes = slow.result!;
    expect(slowRes.place).toBe(4);
    expect(slowRes.stars).toBe(0);
    const hafen = getMission('rennen-hafen')!;
    const applied = applyMissionResult(emptyProgress(), hafen, { missionId: hafen.id, success: true, stars: slowRes.stars, place: slowRes.place, timeUsed: slowRes.timeUsed });
    expect(applied.reward).toBe(Math.round(hafen.reward * 0.15));
    // Alle drei Gegner sind vor dem Spieler ins Ziel gefahren.
    expect(slow.racers.every((r) => r.finished)).toBe(true);
  });

  it('Gegner fahren Runden auf der Strecke, keine Schienen: harte Gegner sind schneller als leichte', () => {
    const soft = runSession('altstadt', 'leicht', 0, 180);
    const hard = runSession('altstadt', 'hart', 0, 180);
    const bestSoft = Math.min(...soft.racers.map((r) => r.finishTime ?? Infinity));
    const bestHard = Math.min(...hard.racers.map((r) => r.finishTime ?? Infinity));
    expect(Number.isFinite(bestSoft)).toBe(true);
    expect(Number.isFinite(bestHard)).toBe(true);
    expect(bestHard).toBeLessThan(bestSoft);
    for (const r of soft.racers) {
      expect(r.finished).toBe(true);
      expect(r.lap).toBe(2);
      const proj = projectOnRoute(RACE_ROUTES.altstadt, r.x, r.z);
      expect(Math.abs(proj.lateral)).toBeLessThan(RACE_ROUTES.altstadt.maxLat + 2.0);
    }
  });

  it('Gegner werden an der Wandgeometrie gebremst und bleiben auf der Strecke', () => {
    const route = RACE_ROUTES.altstadt;
    const session = new RaceSession();
    session.start({ routeId: 'altstadt', laps: 2, level: 'hart' });
    const grid = raceGrid(route);
    const player = { ...grid[PLAYER_GRID_SLOT]!, speed: 0 };
    const isBlocked = (x: number, z: number) => Math.abs(projectOnRoute(route, x, z).lateral) > 1.5;
    let started = false;
    let maxLat = 0;
    for (let i = 0; i < 60 * 80; i += 1) {
      const ev = session.update(1 / 60, player, isBlocked);
      if (ev === 'start') started = true;
      for (const r of session.racers) {
        const lat = Math.abs(projectOnRoute(route, r.x, r.z).lateral);
        if (lat > maxLat) maxLat = lat;
      }
    }
    expect(started).toBe(true);
    expect(session.wallCorrections).toBeGreaterThan(0);
    expect(maxLat).toBeLessThan(1.7);
  });

  it('v1.30: Autobahn-Bremshilfe deckelt die Geraden nicht auf 136 km/h, bremst aber vor der Anschlussstelle', () => {
    const route = RACE_ROUTES.autobahn;
    const spec = getVehicle('rally');
    const assistAt = (s: number, speed: number) => {
      const pose = routePoseAt(route, s, 0);
      const state = createVehicleState({ x: pose.x, z: pose.z, yaw: pose.yaw });
      state.speed = speed;
      state.vx = Math.sin(pose.yaw) * speed;
      state.vz = Math.cos(pose.yaw) * speed;
      return applySteeringAssist(makeInput({ throttle: 1 }), state, spec, { route, isBlocked: () => false, cache: createAssistCache() }, 1 / 60);
    };
    // Gerade: 41 m/s (rund 148 km/h) duerfen ohne Bremsen und ohne Gaswegnehmen fahren.
    const straight = assistAt(20, 41);
    expect(straight.throttle).toBe(1);
    expect(straight.brake).toBe(0);
    // Vor der Ost-Anschlussstelle (ab 329 m) bremst die Hilfe rechtzeitig herunter.
    const zone = assistAt(300, 42);
    expect(zone.brake).toBeGreaterThan(0);
  });
});

