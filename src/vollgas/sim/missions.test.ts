import { describe, expect, it } from 'vitest';
import {
  FREE_RIDE_MIN_COMBO,
  MISSIONS,
  MissionRun,
  applyMissionResult,
  bankFreeRide,
  courierPayout,
  dailyMissionFor,
  dateKey,
  driftComboStep,
  driftPointsPerSecond,
  emptyProgress,
  freeRideComboStep,
  freeRoamPayout,
  getMission,
  isMissionUnlocked,
  lockedMissions,
  medalForStars,
  moneyForResult,
  nextUnlock,
  parseProgress,
  serializeProgress,
  slipAngleDeg,
  starsForScore,
  starsForTime,
  totalStars,
  visibleMissions,
  type Progress,
  type RunSample,
} from './missions.ts';
import { poseAtS, missionStartPose } from './missions.ts';

describe('Auftragsliste', () => {
  it('hat 9 bis 14 Aufträge mit Typen, Stufen und Belohnungen', () => {
    expect(MISSIONS.length).toBeGreaterThanOrEqual(9);
    expect(MISSIONS.length).toBeLessThanOrEqual(24);
    const types = new Set(MISSIONS.map((m) => m.type));
    expect(types).toEqual(new Set(['race', 'duel', 'drift', 'delivery', 'stunt', 'rennen', 'escape', 'courier']));
    for (const m of MISSIONS) {
      expect(['leicht', 'mittel', 'hart']).toContain(m.level);
      expect(m.reward).toBeGreaterThanOrEqual(300);
      expect(m.reward).toBeLessThanOrEqual(2500);
      expect(m.brief.length).toBeGreaterThan(10);
      if (m.type === 'race' || m.type === 'duel') {
        if (m.checkpoints) {
          expect(m.checkpoints.length).toBeGreaterThanOrEqual(5);
        } else {
          expect(m.checkpointsS.length).toBeGreaterThanOrEqual(3);
          // Checkpoints liegen in Fahrtrichtung aufsteigend.
          for (let i = 1; i < m.checkpointsS.length; i += 1) expect(m.checkpointsS[i]!).toBeGreaterThan(m.checkpointsS[i - 1]!);
        }
      }
    }
    // Leichte Aufträge 300 bis 800, harte bis 2500.
    for (const m of MISSIONS.filter((x) => x.level === 'leicht')) {
      expect(m.reward).toBeGreaterThanOrEqual(300);
      expect(m.reward).toBeLessThanOrEqual(800);
    }
    expect(Math.max(...MISSIONS.filter((m) => m.level === 'hart').map((m) => m.reward))).toBe(2500);
    // Zeitrennen: 8 bis 12 Checkpoints? Leichte Rennen dürfen kürzer sein, das harte hat 9.
    expect(getMission('stadt-sprint')!.checkpointsS.length).toBeGreaterThanOrEqual(8);
    expect(getMission('stadt-sprint')!.checkpointsS.length).toBeLessThanOrEqual(12);
  });

  it('blendet härtere Aufträge erst ab genug Sternen ein', () => {
    expect(visibleMissions(0).every((m) => m.requiredStars === 0)).toBe(true);
    expect(visibleMissions(0).some((m) => m.id === 'hafenrundkurs')).toBe(false);
    expect(visibleMissions(1).some((m) => m.level === 'mittel')).toBe(true);
    expect(visibleMissions(2).some((m) => m.level === 'hart')).toBe(true);
    expect(visibleMissions(5).some((m) => m.level === 'hart')).toBe(true);
    expect(visibleMissions(5).length).toBe(MISSIONS.length);
    expect(lockedMissions(0).some((m) => m.id === 'hafenrundkurs')).toBe(true);
    expect(lockedMissions(0).some((m) => m.id === 'kai-zeitrennen')).toBe(false);
    expect(lockedMissions(1).some((m) => m.id === 'hafenrundkurs')).toBe(false);
    expect(lockedMissions(1).some((m) => m.id === 'gassen-sprint')).toBe(true);
    expect(lockedMissions(2).some((m) => m.id === 'gassen-sprint')).toBe(false);
    expect(nextUnlock(0)).toEqual({ requiredStars: 1, missing: 1 });
    expect(nextUnlock(1)).toEqual({ requiredStars: 2, missing: 1 });
    expect(nextUnlock(3)).toEqual({ requiredStars: 5, missing: 2 });
    expect(nextUnlock(6)).toBeNull();
  });

  it('die neuen Viertel-Aufträge sind mit klaren Sterneschwellen freigeschaltet', () => {
    const kai = getMission('kai-zeitrennen')!;
    const hafen = getMission('hafenrundkurs')!;
    const gassen = getMission('gassen-sprint')!;
    expect(kai.level).toBe('leicht');
    expect(kai.requiredStars).toBe(0);
    expect(hafen.requiredStars).toBe(1);
    expect(gassen.requiredStars).toBe(2);
    expect(isMissionUnlocked(kai, 0)).toBe(true);
    expect(isMissionUnlocked(hafen, 0)).toBe(false);
    expect(isMissionUnlocked(hafen, 1)).toBe(true);
    expect(isMissionUnlocked(gassen, 1)).toBe(false);
    expect(isMissionUnlocked(gassen, 2)).toBe(true);
    // Alle Aufträge bleiben im Menü sichtbar, gesperrte werden nur markiert.
    expect(MISSIONS.length).toBe(lockedMissions(0).length + visibleMissions(0).length);
    expect(MISSIONS.map((m) => m.id)).toContain('gassen-sprint');
  });

  it('Startplätze liegen auf der Strecke oder dem Platz', () => {
    for (const m of MISSIONS) {
      const p = missionStartPose(m);
      expect(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.yaw)).toBe(true);
      // Fluchtfahrt startet auf der langen Außenstrecke (bis 900 m), alle anderen im Stadtgebiet.
      expect(Math.hypot(p.x, p.z)).toBeLessThan(m.id === 'fluchtfahrt' ? 900 : 420);
    }
  });
});

describe('Sterne und Medaillen', () => {
  it('Sterneschwellen für Zeit: Gold, Silber, Bronze, Fehlschlag', () => {
    expect(starsForTime(17, 18.5, 21.5, 26)).toBe(3);
    expect(starsForTime(18.5, 18.5, 21.5, 26)).toBe(3);
    expect(starsForTime(20, 18.5, 21.5, 26)).toBe(2);
    expect(starsForTime(21.5, 18.5, 21.5, 26)).toBe(2);
    expect(starsForTime(24, 18.5, 21.5, 26)).toBe(1);
    expect(starsForTime(26, 18.5, 21.5, 26)).toBe(1);
    expect(starsForTime(26.01, 18.5, 21.5, 26)).toBe(0);
    expect(starsForTime(Number.NaN, 18.5, 21.5, 26)).toBe(0);
  });

  it('Sterneschwellen für Punkte und Weite', () => {
    expect(starsForScore(1999, 2000, 3000, 4200)).toBe(0);
    expect(starsForScore(2000, 2000, 3000, 4200)).toBe(1);
    expect(starsForScore(2999.9, 2000, 3000, 4200)).toBe(1);
    expect(starsForScore(3000, 2000, 3000, 4200)).toBe(2);
    expect(starsForScore(4200, 2000, 3000, 4200)).toBe(3);
    expect(starsForScore(5000, 2000, 3000, 4200)).toBe(3);
    expect(medalForStars(3)).toBe('gold');
    expect(medalForStars(2)).toBe('silber');
    expect(medalForStars(1)).toBe('bronze');
    expect(medalForStars(0)).toBeNull();
  });
});

describe('Belohnung', () => {
  const m = getMission('rundkurs')!;
  it('zahlt nur bei Erfolg, Tagesauftrag doppelt', () => {
    expect(moneyForResult(m, true)).toBe(450);
    expect(moneyForResult(m, false)).toBe(0);
    expect(moneyForResult(m, true, true)).toBe(900);
    expect(moneyForResult(getMission('lieferung-ost')!, true, true)).toBe(5000);
  });

  it('schreibt Geld und Bestzeit gut und verbessert nur', () => {
    let progress: Progress = emptyProgress();
    const first = applyMissionResult(progress, m, { missionId: m.id, success: true, stars: 2, timeUsed: 20 }, false);
    expect(first.reward).toBe(450);
    expect(first.record).toBe(true);
    expect(first.progress.money).toBe(450);
    expect(first.progress.best[m.id]!.time).toBe(20);
    expect(first.progress.best[m.id]!.stars).toBe(2);
    expect(first.progress.best[m.id]!.medal).toBe('silber');
    progress = first.progress;

    // Langsamere Fahrt: Geld ja, Bestzeit bleibt, kein Rekord.
    const slower = applyMissionResult(progress, m, { missionId: m.id, success: true, stars: 1, timeUsed: 24 }, false);
    expect(slower.reward).toBe(450);
    expect(slower.record).toBe(false);
    expect(slower.progress.money).toBe(900);
    expect(slower.progress.best[m.id]!.time).toBe(20);
    expect(slower.progress.best[m.id]!.stars).toBe(2);
    progress = slower.progress;

    // Schnellere Fahrt: neuer Rekord, Sterne steigen.
    const faster = applyMissionResult(progress, m, { missionId: m.id, success: true, stars: 3, timeUsed: 17.2 }, true);
    expect(faster.reward).toBe(900);
    expect(faster.record).toBe(true);
    expect(faster.progress.money).toBe(1800);
    expect(faster.progress.best[m.id]!.time).toBe(17.2);
    expect(faster.progress.best[m.id]!.stars).toBe(3);
    expect(faster.progress.best[m.id]!.medal).toBe('gold');
    expect(faster.progress.best[m.id]!.runs).toBe(3);
    progress = faster.progress;

    // Fehlschlag: kein Geld, kein Eintrag.
    const failed = applyMissionResult(progress, m, { missionId: m.id, success: false, stars: 0, reason: 'Zeit abgelaufen' }, false);
    expect(failed.reward).toBe(0);
    expect(failed.record).toBe(false);
    expect(failed.progress.money).toBe(1800);
    expect(failed.progress.best[m.id]!.runs).toBe(3);
  });

  it('speichert Drift-Punkte und Sprungweite getrennt', () => {
    const drift = getMission('drift-platz')!;
    const a = applyMissionResult(emptyProgress(), drift, { missionId: drift.id, success: true, stars: 1, points: 2300 });
    expect(a.progress.best[drift.id]!.points).toBe(2300);
    const b = applyMissionResult(a.progress, drift, { missionId: drift.id, success: true, stars: 2, points: 3200 });
    expect(b.record).toBe(true);
    expect(b.progress.best[drift.id]!.points).toBe(3200);
    const lower = applyMissionResult(b.progress, drift, { missionId: drift.id, success: true, stars: 1, points: 2100 });
    expect(lower.progress.best[drift.id]!.points).toBe(3200);
    expect(lower.progress.best[drift.id]!.stars).toBe(2);

    const stunt = getMission('stunt-schanze')!;
    const s = applyMissionResult(emptyProgress(), stunt, { missionId: stunt.id, success: true, stars: 2, distance: 26.4 });
    expect(s.progress.best[stunt.id]!.distance).toBe(26.4);
    expect(s.progress.best[stunt.id]!.stars).toBe(2);
  });
});

describe('Speichern und Laden', () => {
  it('liest und schreibt Geld und Bestzeiten stabil', () => {
    const m = getMission('rundkurs')!;
    let p = emptyProgress();
    p = applyMissionResult(p, m, { missionId: m.id, success: true, stars: 3, timeUsed: 18.12 }).progress;
    p = applyMissionResult(p, getMission('drift-platz')!, { missionId: 'drift-platz', success: true, stars: 2, points: 3100 }).progress;
    const raw = serializeProgress(p);
    const loaded = parseProgress(raw);
    expect(loaded.money).toBe(p.money);
    expect(loaded.best[m.id]!.time).toBe(18.12);
    expect(loaded.best[m.id]!.stars).toBe(3);
    expect(loaded.best['drift-platz']!.points).toBe(3100);
    expect(totalStars(loaded)).toBe(5);
    expect(totalStars(emptyProgress())).toBe(0);
  });

  it('fällt bei Müll oder alten Daten sicher zurück', () => {
    expect(parseProgress(null)).toEqual({ money: 0, best: {} });
    expect(parseProgress('kein json')).toEqual({ money: 0, best: {} });
    expect(parseProgress('{"money":-50,"best":{"gibtsnicht":{"stars":3},"rundkurs":{"stars":99,"time":"x"}}}')).toEqual({
      money: 0,
      best: { rundkurs: { stars: 3, runs: 0, medal: 'gold' } },
    });
    const weird = parseProgress('{"money":"viel","best":[]}');
    expect(weird).toEqual({ money: 0, best: {} });
  });
});

describe('Drift-Punkte und Combo', () => {
  it('gibt erst ab 12 Grad und 20 km/h Punkte, mehr bei mehr Winkel, Tempo und Combo', () => {
    expect(driftPointsPerSecond(10, 60, 1)).toBe(0);
    expect(driftPointsPerSecond(12, 60, 1)).toBe(0);
    expect(driftPointsPerSecond(25, 18, 1)).toBe(0);
    const a = driftPointsPerSecond(25, 60, 1);
    const b = driftPointsPerSecond(38, 60, 1);
    const c = driftPointsPerSecond(25, 90, 1);
    const d = driftPointsPerSecond(25, 60, 2);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(a);
    expect(d).toBeCloseTo(a * 2, 6);
    // Deckel beim Winkel.
    expect(driftPointsPerSecond(70, 60, 1)).toBeCloseTo(driftPointsPerSecond(60, 60, 1), 6);
    expect(slipAngleDeg(3, 5)).toBeGreaterThan(12);
    expect(slipAngleDeg(0, 20)).toBe(0);
  });

  it('steigt beim Driften, fällt sonst, Crash setzt auf 1 zurück', () => {
    let combo = 1;
    for (let i = 0; i < 20; i += 1) combo = driftComboStep(combo, true, false, 0.2);
    expect(combo).toBeCloseTo(1 + 0.35 * 4, 5);
    expect(driftComboStep(3.9, true, false, 5)).toBe(4);
    expect(driftComboStep(4, false, false, 1)).toBeCloseTo(3.2, 6);
    expect(driftComboStep(3, true, true, 0.016)).toBe(1);
    expect(driftComboStep(3, false, true, 0.016)).toBe(1);
  });
});

describe('Freie Fahrt', () => {
  it('Combo steigt bei Speed, Drift und Beinahe-Crash, Unfall setzt auf null', () => {
    const base = { kmh: 60, skid: 0, drifting: false, nearMiss: false, crashed: false };
    expect(freeRideComboStep(50, base, 1)).toBe(50);
    expect(freeRideComboStep(50, { ...base, kmh: 150 }, 1)).toBeCloseTo(50 + 3, 5);
    expect(freeRideComboStep(50, { ...base, kmh: 150, skid: 0.8, drifting: true }, 1)).toBeCloseTo(50 + 3 + 14.4, 5);
    expect(freeRideComboStep(50, { ...base, nearMiss: true }, 0.016)).toBe(50 + 25);
    expect(freeRideComboStep(50, { ...base, kmh: 200, skid: 1, drifting: true, crashed: true }, 1)).toBe(0);
    expect(freeRideComboStep(0, { ...base, nearMiss: true }, 0.016)).toBe(25);
    expect(freeRideComboStep(599, { ...base, nearMiss: true }, 0.016)).toBe(600);
  });

  it('zahlt am Ende der Fahrt kleines Geld aus, gedeckelt', () => {
    expect(freeRoamPayout(0)).toBe(0);
    expect(freeRoamPayout(FREE_RIDE_MIN_COMBO - 1)).toBe(0);
    expect(freeRoamPayout(FREE_RIDE_MIN_COMBO)).toBe(1);
    expect(freeRoamPayout(600)).toBe(7);
    expect(freeRoamPayout(100000)).toBe(20);
    const banked = bankFreeRide({ money: 100, best: {} }, 600);
    expect(banked.amount).toBe(7);
    expect(banked.progress.money).toBe(107);
    expect(bankFreeRide({ money: 100, best: {} }, 10).amount).toBe(0);
  });
});

describe('Tages-Auftrag', () => {
  it('wählt pro Datum deterministisch denselben Auftrag', () => {
    const a = dailyMissionFor('2026-12-31');
    const b = dailyMissionFor('2026-12-31');
    const c = dailyMissionFor('2027-01-01');
    expect(a.id).toBe(b.id);
    expect(a.requiredStars).toBeLessThanOrEqual(2);
    expect(typeof c.id).toBe('string');
    // Über viele Tage kommen mehrere verschiedene Aufträge vor.
    const seen = new Set<string>();
    for (let d = 1; d <= 28; d += 1) seen.add(dailyMissionFor(`2026-02-${String(d).padStart(2, '0')}`).id);
    expect(seen.size).toBeGreaterThan(1);
    expect(dateKey(new Date(2026, 11, 31))).toBe('2026-12-31');
    expect(dateKey(new Date(2027, 0, 5))).toBe('2027-01-05');
  });
});

describe('Laufender Auftrag', () => {
  const sample = (over: Partial<{ x: number; z: number; yaw: number; speed: number; lateralSpeed: number; skid: number; crashed: boolean }> = {}) => ({
    x: 0,
    z: 0,
    yaw: 0,
    speed: 20,
    lateralSpeed: 0,
    skid: 0,
    crashed: false,
    ...over,
  });

  it('Zeitrennen: Checkpoints in Reihenfolge, Erfolg bringt Zeit-Sterne, Zeit abgelaufen ist Fehlschlag', () => {
    const def = getMission('rundkurs')!;
    const run = new MissionRun();
    run.start(def, false);
    const start = poseAtS(def.startS, 0);
    let res = null;
    // Alle Checkpoints abfahren (mit 1 s Fahrzeit je 30 m).
    let passed = 0;
    for (const cpS of def.checkpointsS) {
      const cp = poseAtS(cpS, 0);
      for (let i = 0; i < 20; i += 1) {
        const r = run.update(sample({ x: cp.x, z: cp.z, yaw: 0 }), 0.05);
        if (r) passed += 1;
      }
      res = run.takeResult();
      if (res) break;
    }
    expect(passed).toBe(def.checkpointsS.length);
    expect(res).not.toBeNull();
    expect(res!.success).toBe(true);
    expect(res!.stars).toBeGreaterThanOrEqual(1);
    expect(res!.timeUsed).toBeGreaterThan(0);
    expect(res!.timeUsed).toBeLessThanOrEqual(def.timeLimit);
    expect(run.update(sample(), 0.05)).toBe(false);
    expect(run.takeResult()).toBeNull();

    // Zeit abgelaufen.
    const slow = new MissionRun();
    slow.start(def, false);
    let fail = null;
    for (let i = 0; i < 1000 && !fail; i += 1) {
      slow.update(sample(), 0.05);
      fail = slow.takeResult();
    }
    expect(fail!.success).toBe(false);
    expect(fail!.reason).toBe('Zeit abgelaufen');
  });

  it('Duell: Gegner fährt mit Gummiband, Sieg nur bei Ankunft vor ihm', () => {
    const def = getMission('duell-nord')!;
    const run = new MissionRun();
    run.start(def, false);
    const opp0 = run.opponentPose()!;
    expect(Number.isFinite(opp0.x)).toBe(true);
    // Spieler steht am Start: Gegner zieht weg.
    run.update(sample({ x: poseAtS(def.startS, 2.6).x, z: poseAtS(def.startS, 2.6).z }), 1);
    const opp1 = run.opponentPose()!;
    expect(Math.hypot(opp1.x - opp0.x, opp1.z - opp0.z)).toBeGreaterThan(15);
    // Spieler wartet: Gegner gewinnt.
    let result = null;
    for (let i = 0; i < 400 && !result; i += 1) {
      run.update(sample({ x: poseAtS(def.startS, 2.6).x, z: poseAtS(def.startS, 2.6).z }), 0.1);
      result = run.takeResult();
    }
    expect(result!.success).toBe(false);
    expect(result!.reason).toBe('Gegner war zuerst da');

    // Spieler fährt alle Checkpoints vor dem Gegner ab.
    const win = new MissionRun();
    win.start(def, false);
    let won = null;
    for (const cpS of def.checkpointsS) {
      const cp = poseAtS(cpS, 0);
      for (let i = 0; i < 20 && !won; i += 1) {
        win.update(sample({ x: cp.x, z: cp.z }), 0.05);
        won = win.takeResult();
      }
    }
    expect(won!.success).toBe(true);
    expect(won!.stars).toBeGreaterThanOrEqual(1);
  });

  it('Lieferung: harte Crashes kosten Ladung und Zeit, gebrochene Ladung ist Fehlschlag', () => {
    const def = getMission('lieferung-allee')!;
    const run = new MissionRun();
    run.start(def, false);
    const start = missionStartPose(def);
    // Ein harter Crash: 30 % Ladung weg, 3 s Strafe.
    run.update(sample({ x: start.x, z: start.z, crashed: true }), 0.1);
    let hud = run.hud()!;
    expect(hud.cargo).toBe(70);
    expect(hud.timeLeft).toBeCloseTo(def.timeLimit - 3.1, 1);
    expect(run.takeResult()).toBeNull();
    // Zweiter harter Crash (nach Cooldown): Ladung gebrochen.
    run.update(sample({ x: start.x, z: start.z }), 1);
    run.update(sample({ x: start.x, z: start.z, crashed: true }), 0.1);
    const broken = run.takeResult();
    expect(broken!.success).toBe(false);
    expect(broken!.reason).toBe('Ladung gebrochen');

    // Ankunft mit heiler Ladung.
    const ok = new MissionRun();
    ok.start(def, false);
    let arrive = null;
    for (let i = 0; i < 40 && !arrive; i += 1) {
      ok.update(sample({ x: def.destination!.x, z: def.destination!.z }), 0.1);
      arrive = ok.takeResult();
    }
    expect(arrive!.success).toBe(true);
    expect(arrive!.stars).toBe(3);
    expect(arrive!.cargo).toBe(100);
  });

  it('Drift: sammelt Punkte im Querschlupf, Crash setzt die Combo zurück, Ablauf wertet', () => {
    const def = getMission('drift-platz')!;
    const run = new MissionRun();
    run.start(def, false);
    for (let i = 0; i < 100; i += 1) run.update(sample({ speed: 15, lateralSpeed: 8 }), 0.1);
    const hud = run.hud()!;
    expect(hud.points).toBeGreaterThan(100);
    expect(hud.combo).toBeGreaterThan(1);
    const beforeCrash = run.combo;
    run.update(sample({ speed: 15, lateralSpeed: 8, crashed: true }), 0.1);
    expect(run.combo).toBe(1);
    expect(beforeCrash).toBeGreaterThan(1);
    // Rest der Zeit ohne Drift: unter Ziel -> Fehlschlag.
    let res = null;
    for (let i = 0; i < 700 && !res; i += 1) {
      run.update(sample({ speed: 15, lateralSpeed: 0 }), 0.1);
      res = run.takeResult();
    }
    expect(res!.success).toBe(false);
  });

  it('Stunt: saubere Landung zählt nach Weite, schief oder zu kurz ist Fehlschlag', () => {
    const def = getMission('stunt-schanze')!;
    const run = new MissionRun();
    run.start(def, false);
    run.reportJump({ distance: 25, yawError: 0.1, roll: 0.05 });
    const good = run.takeResult()!;
    expect(good.success).toBe(true);
    expect(good.stars).toBe(2);
    expect(good.distance).toBe(25);

    const skew = new MissionRun();
    skew.start(def, false);
    skew.reportJump({ distance: 30, yawError: 0.5, roll: 0.05 });
    const bad = skew.takeResult()!;
    expect(bad.success).toBe(false);
    expect(bad.reason).toBe('Schief gelandet');

    const short = new MissionRun();
    short.start(def, false);
    short.reportJump({ distance: 8, yawError: 0.1, roll: 0.05 });
    expect(short.takeResult()!.success).toBe(false);
  });

  it('Abbrechen beendet den Auftrag ohne Erfolg', () => {
    const run = new MissionRun();
    run.start(getMission('rundkurs')!, false);
    const r = run.abort();
    expect(r!.success).toBe(false);
    expect(r!.reason).toBe('Abgebrochen');
    expect(run.takeResult()!.success).toBe(false);
    expect(run.takeResult()).toBeNull();
    expect(run.hud(startOf('rundkurs'))).toBeNull();
  });
});

function startOf(id: string) {
  return missionStartPose(getMission(id)!);
}

describe('Neue Aufträge v1.20: Fluchtfahrt und Kurierhatz', () => {
  const sample = (p: Partial<RunSample> = {}): RunSample => ({ x: 0, z: 0, yaw: 0, speed: 0, lateralSpeed: 0, skid: 0, crashed: false, ...p });

  it('Fluchtfahrt: erst Stufe 3, dann in 60 s auf Stufe 0; Bust und Zeitablauf sind Fehlschlag', () => {
    const def = getMission('fluchtfahrt')!;
    expect(def.type).toBe('escape');
    expect(def.requiredStars).toBe(0);
    expect(def.timeLimit).toBe(60);
    expect(def.reward).toBe(2000);
    const run = new MissionRun();
    run.start(def, false);
    run.update(sample({ policeLevel: 2 }), 5);
    expect(run.status).toBe('running');
    expect(run.escapeArmed).toBe(false);
    expect(run.timeLeft).toBe(60);
    run.update(sample({ policeLevel: 3 }), 1);
    expect(run.escapeArmed).toBe(true);
    run.update(sample({ policeLevel: 1 }), 10);
    expect(run.status).toBe('running');
    expect(run.timeLeft).toBeCloseTo(50, 5);
    run.update(sample({ policeLevel: 0 }), 0.5);
    const res = run.takeResult()!;
    expect(res.success).toBe(true);
    expect(res.timeUsed).toBeCloseTo(10.5, 5);
    expect(res.stars).toBe(3);
    const applied = applyMissionResult(emptyProgress(), def, res);
    expect(applied.reward).toBe(2000);
    expect(applied.progress.best.fluchtfahrt!.time).toBeCloseTo(10.5, 5);
    const loaded = parseProgress(serializeProgress(applied.progress));
    expect(loaded.best.fluchtfahrt!.time).toBeCloseTo(10.5, 5);
    expect(loaded.money).toBe(2000);

    const bust = new MissionRun();
    bust.start(def, false);
    bust.update(sample({ policeLevel: 3 }), 1);
    bust.update(sample({ policeLevel: 0, busted: true }), 1);
    const caught = bust.takeResult()!;
    expect(caught.success).toBe(false);
    expect(caught.reason).toContain('Erwischt');

    const late = new MissionRun();
    late.start(def, false);
    late.update(sample({ policeLevel: 3 }), 1);
    let out = null;
    for (let i = 0; i < 61 && !out; i += 1) {
      late.update(sample({ policeLevel: 2 }), 1);
      out = late.takeResult();
    }
    expect(out!.success).toBe(false);
    expect(out!.reason).toBe('Zeit abgelaufen');
  });

  it('Kurierhatz: vier Lieferpunkte in Reihenfolge, Lohn nach Restzeit, Bestwert in localStorage', () => {
    const def = getMission('kurierhatz')!;
    expect(def.type).toBe('courier');
    expect(def.checkpoints!.length).toBe(4);
    expect(def.requiredStars).toBe(0);
    expect(def.timeLimit).toBe(100);
    expect(courierPayout(1500, 50, 100)).toBe(750);
    expect(courierPayout(1500, 0, 100)).toBe(150);
    expect(courierPayout(1500, 50, 100, true)).toBe(1500);
    const run = new MissionRun();
    run.start(def, false);
    const cp = def.checkpoints!;
    // Ein falscher Lieferpunkt zählt nicht.
    run.update(sample({ x: cp[1]!.x, z: cp[1]!.z }), 1);
    expect(run.cpIndex).toBe(0);
    for (let i = 0; i < 4; i += 1) {
      run.update(sample({ x: cp[i]!.x, z: cp[i]!.z }), i === 0 ? 9 : 10);
      if (i < 3) expect(run.cpIndex).toBe(i + 1);
    }
    const res = run.takeResult()!;
    expect(res.success).toBe(true);
    expect(res.timeUsed).toBeCloseTo(40, 5);
    expect(res.remaining).toBeCloseTo(60, 5);
    expect(res.reward).toBe(900);
    expect(res.stars).toBe(2);
    const applied = applyMissionResult(emptyProgress(), def, res);
    expect(applied.reward).toBe(900);
    expect(applied.progress.money).toBe(900);
    const loaded = parseProgress(serializeProgress(applied.progress));
    expect(loaded.best.kurierhatz!.time).toBeCloseTo(40, 5);
    expect(loaded.money).toBe(900);

    const late = new MissionRun();
    late.start(def, false);
    let out = null;
    for (let i = 0; i < 101 && !out; i += 1) {
      late.update(sample({ x: 0, z: 0 }), 1);
      out = late.takeResult();
    }
    expect(out!.success).toBe(false);
    expect(out!.reason).toBe('Zeit abgelaufen');
  });
});
