import assert from 'node:assert/strict';
import { SAVE_KEY, SaveManager } from '../save/SaveManager.ts';
import { INTERIOR_BY_ID } from '../gameplay/interiorData.ts';
import test from 'node:test';
import {
  BOWLING_FRAMES,
  BOWLING_NPC_NAME,
  BowlingGame,
  DARTS_MAX_TURNS,
  DARTS_START,
  DartsGame,
  MINIGAME_DEFS,
  MINIGAME_ORDER,
  applyDartsThrow,
  calculateBowlingScore,
  countMinigamePlays,
  createDefaultMinigamesSave,
  formatMinigameRecord,
  isMiniGameId,
  minigamesPhoneList,
  sanitizeMinigamesSave,
  scoreDart,
  settleMinigameRound,
  simulateBowlingThrow,
  type MinigameRoundInput,
  type MinigamesSave,
} from './minigamesData.ts';
import {
  BILLIARDS_SHOT_SECONDS,
  BILLIARDS_TABLE,
  aimCue,
  allBallsStopped,
  createBilliardsState,
  stepBilliards,
  type BilliardsState,
} from './billiardsPhysics.ts';
import { ARCADE_DURATION_SEC, ArcadeGame, addArcadeHighscore } from './arcadeGame.ts';

/* ------------------------------------------------------------------ Defs */

test('Mini-Spiele: 4 Spiele mit eindeutigen Titeln, Orten, Einsätzen und Deckeln', () => {
  assert.deepEqual(MINIGAME_ORDER, ['bowling', 'darts', 'billiards', 'arcade']);
  const titles = new Set<string>();
  const venues = new Set<string>();
  for (const id of MINIGAME_ORDER) {
    const def = MINIGAME_DEFS[id];
    assert.equal(def.id, id);
    assert.ok(def.title.length >= 4 && def.venue.length >= 4);
    assert.ok(def.rules.length >= 3, `${id}: Regeln`);
    assert.ok(def.controlsPc.length > 5 && def.controlsTouch.length > 5);
    assert.deepEqual([...def.stakeOptions], [0, 20, 50, 100]);
    assert.ok(def.dailyProfitCap > 0 && def.maxPayout > 0);
    assert.ok(def.maxPayout >= 100, 'größter Einsatz muss auszahlbar sein');
    titles.add(def.title);
    venues.add(def.venue);
  }
  assert.equal(titles.size, 4);
  assert.equal(venues.size, 4);
  assert.equal(MINIGAME_DEFS.darts.interior, 'harborBar');
  assert.equal(MINIGAME_DEFS.bowling.higherIsBetter, true);
  assert.equal(MINIGAME_DEFS.darts.higherIsBetter, false);
  assert.equal(isMiniGameId('bowling'), true);
  assert.equal(isMiniGameId('kino'), false);
  assert.equal(isMiniGameId(null), false);
});

/* ------------------------------------------------------------------ Bowling */

test('Bowling-Wertung: Strike, Spare, Open und Bonuswürfe im letzten Frame', () => {
  // 3 Frames: Strike + 3,4 + Spare mit Bonus 7 → 10+3+4 + 7 + 17 = 41
  assert.equal(calculateBowlingScore([[10], [3, 4], [5, 5, 7]]), 41);
  // 3 Frames nur Strikes: 30 + 30 + 30 = 90
  assert.equal(calculateBowlingScore([[10], [10], [10, 10, 10]]), 90);
  // Offene Frames: 7+3 ist ein Spare! → 10 + 4 + 8 + 5 = 27? Nein: [[7,3],[4,4],[2,3]]: Frame 1 = 7+3=10+4=14, Frame 2 = 8, Frame 3 = 5 → 27
  assert.equal(calculateBowlingScore([[7, 3], [4, 4], [2, 3]]), 27);
  // Klassisch offen ohne Strike/Spare
  assert.equal(calculateBowlingScore([[2, 3], [4, 4], [1, 2]]), 16);
  // Unvollständiger Strike ohne Bonus zählt noch nicht
  assert.equal(calculateBowlingScore([[10], [10], []]), 0);
  // Vollständiges Spiel mit 3 Frames: Strike, Spare, Open
  assert.equal(calculateBowlingScore([[10], [6, 4], [3, 2]]), 20 + 13 + 5);
});

test('Bowling-Wurf: schlechter Wurf knockt kaum, perfekter Wurf mit rng=0 ist Strike', () => {
  assert.equal(simulateBowlingThrow({ aim: 1, power: 0, spin: 0 }, 10, () => 0.99), 0);
  assert.equal(simulateBowlingThrow({ aim: 0, power: 0.8, spin: 0 }, 10, () => 0), 10);
  const mid = simulateBowlingThrow({ aim: 0.2, power: 0.8, spin: 0 }, 10, () => 0.5);
  assert.ok(mid >= 0 && mid <= 10);
  assert.equal(simulateBowlingThrow({ aim: 0, power: 0.8, spin: 0 }, 0, () => 0), 0);
  // Zweiter Wurf kann nie mehr Pins treffen als stehen
  for (let i = 0; i < 20; i += 1) {
    const k = simulateBowlingThrow({ aim: 0.05, power: 0.9, spin: 0 }, 4, () => 0.99);
    assert.ok(k >= 0 && k <= 4);
  }
});

test('BowlingGame: kompletter Ablauf Spieler → NPC → nächster Frame → finished mit Sieger', () => {
  const game = new BowlingGame(1234);
  assert.equal(game.phase, 'player');
  assert.equal(game.frameIndex, 0);
  assert.equal(game.standingPins, 10);
  assert.equal(BOWLING_NPC_NAME, 'Lena');
  let npcFrames = 0;
  let guard = 0;
  const phaseNow = (): string => game.phase;
  while (phaseNow() !== 'finished' && guard < 40) {
    guard += 1;
    if (phaseNow() === 'player') {
      const res = game.throwBall({ aim: 0.03, power: 0.8, spin: 0.02 });
      assert.ok(res.knocked >= 0 && res.knocked <= res.pinsBefore);
      if (res.frameComplete && res.phase === 'npc') {
        assert.equal(phaseNow(), 'npc');
      }
    } else if (phaseNow() === 'npc') {
      const frameBefore: number = game.frameIndex;
      const npc = game.playNpcFrame();
      npcFrames += 1;
      assert.ok(npc.rolls.length >= 1 && npc.rolls.length <= 3, 'NPC-Frame hat 1–3 Würfe');
      if (phaseNow() !== 'finished') {
        assert.equal(game.frameIndex, frameBefore + 1);
        assert.equal(phaseNow(), 'player');
      }
    }
  }
  assert.equal(game.phase, 'finished');
  assert.equal(npcFrames, BOWLING_FRAMES);
  assert.equal(game.frameIndex, BOWLING_FRAMES - 1);
  assert.ok(game.playerRolls.length >= BOWLING_FRAMES);
  assert.ok(game.npcRolls.length >= BOWLING_FRAMES);
  assert.ok(game.playerScore >= 0 && game.npcScore >= 0);
  assert.ok(game.winner === 'player' || game.winner === 'npc' || game.winner === 'draw');
  assert.equal(game.frameScores.player.length, BOWLING_FRAMES);
  assert.equal(game.frameScores.npc.length, BOWLING_FRAMES);
  // Nach Spielende kein weiterer Wurf möglich
  assert.equal(game.throwBall({ aim: 0, power: 0.8, spin: 0 }).knocked, 0);
  assert.deepEqual(game.playNpcFrame().rolls, []);
});

/* ------------------------------------------------------------------ Darts */

test('Darts-Wertung: Single, Doppel, Triple, Bull und Daneben', () => {
  assert.deepEqual(scoreDart(0, 0.8), { score: 20, ring: 'single', segment: 20, label: 'S20' });
  assert.deepEqual(scoreDart(0, 0.95), { score: 40, ring: 'double', segment: 20, label: 'D20' });
  assert.deepEqual(scoreDart(0, 0.59), { score: 60, ring: 'triple', segment: 20, label: 'T20' });
  assert.equal(scoreDart(0.01, -0.01).score, 50);
  assert.equal(scoreDart(0.01, -0.01).ring, 'innerBull');
  assert.equal(scoreDart(0.05, 0).score, 25);
  assert.equal(scoreDart(0.05, 0).ring, 'outerBull');
  assert.equal(scoreDart(0, 1.2).score, 0);
  assert.equal(scoreDart(0, 1.2).ring, 'miss');
  // Rechts von der 20 liegt die 1 (Uhrzeigersinn)
  const one = scoreDart(Math.sin((18 * Math.PI) / 180) * 0.8, Math.cos((18 * Math.PI) / 180) * 0.8);
  assert.equal(one.segment, 1);
  assert.equal(one.score, 1);
  // Gegenüber der 20 liegt die 3
  const three = scoreDart(0, -0.8);
  assert.equal(three.segment, 3);
  assert.equal(three.score, 3);
  // D5 rechts unten (Index 19 = 5, Winkel 342°)
  const five = scoreDart(Math.sin((342 * Math.PI) / 180) * 0.95, Math.cos((342 * Math.PI) / 180) * 0.95);
  assert.equal(five.label, 'D5');
  assert.equal(five.score, 10);
});

test('Darts: 301 herunterwerfen mit Checkout und Bust', () => {
  assert.equal(DARTS_START, 301);
  const ok = applyDartsThrow(32, 32, 32);
  assert.deepEqual(ok, { remaining: 0, bust: false, checkout: true });
  const bustHigh = applyDartsThrow(20, 20, 25);
  assert.deepEqual(bustHigh, { remaining: 20, bust: true, checkout: false });
  const bustOne = applyDartsThrow(2, 2, 1);
  assert.deepEqual(bustOne, { remaining: 2, bust: true, checkout: false });
  const normal = applyDartsThrow(301, 301, 60);
  assert.deepEqual(normal, { remaining: 241, bust: false, checkout: false });
});

test('DartsGame: Bust setzt Rest zurück, NPC-Aufnahme, Checkout mit Dart-Zählung', () => {
  const game = new DartsGame(7);
  const t20 = { x: 0, y: 0.59 };
  // Aufnahme 1: dreimal T20 → 121
  game.throwDart(t20.x, t20.y);
  game.throwDart(t20.x, t20.y);
  const third = game.throwDart(t20.x, t20.y);
  assert.equal(third.turnEnded, true);
  assert.equal(game.phase, 'npc');
  assert.equal(game.playerRemaining, 121);
  const npcHits = game.playNpcTurn();
  assert.ok(npcHits.length >= 1 && npcHits.length <= 3);
  assert.equal(game.turn, 1);
  assert.equal(game.phase, 'player');
  // Aufnahme 2: T20 (61), T20 → Rest 1 = Bust → zurück auf 121
  game.throwDart(t20.x, t20.y);
  assert.equal(game.playerRemaining, 61);
  const bust = game.throwDart(t20.x, t20.y);
  assert.equal(bust.bust, true);
  assert.equal(game.playerRemaining, 121);
  assert.equal(game.phase, 'npc');
  game.playNpcTurn();
  assert.equal(game.phase === 'player' || game.phase === 'finished', true);
});

test('DartsGame: Checkout mit genau 0 beendet das Spiel und merkt die Dart-Anzahl', () => {
  const game = new DartsGame(99);
  const t20 = { x: 0, y: 0.59 };
  const t19 = { x: Math.sin((198 * Math.PI) / 180) * 0.59, y: Math.cos((198 * Math.PI) / 180) * 0.59 };
  const d2 = { x: Math.sin((144 * Math.PI) / 180) * 0.95, y: Math.cos((144 * Math.PI) / 180) * 0.95 };
  // Aufnahme 1: 180 → 121
  game.throwDart(t20.x, t20.y);
  game.throwDart(t20.x, t20.y);
  game.throwDart(t20.x, t20.y);
  game.playNpcTurn();
  if (game.phase === 'player') {
    // Aufnahme 2: T20 (61) → T19 (4) → D2 (0)
    game.throwDart(t20.x, t20.y);
    game.throwDart(t19.x, t19.y);
    const out = game.throwDart(d2.x, d2.y);
    assert.equal(out.checkout, true);
    assert.equal(game.phase, 'finished');
    assert.equal(game.winner, 'player');
    assert.equal(game.playerRemaining, 0);
    assert.equal(game.playerCheckoutDarts, 6);
  }
  // Ohne Checkout (nur Daneben-Würfe): nach DARTS_MAX_TURNS endet das Spiel
  const idle = new DartsGame(5);
  let guard = 0;
  while (idle.phase !== 'finished' && guard < 60) {
    guard += 1;
    if (idle.phase === 'player') {
      idle.throwDart(0, 5);
      idle.throwDart(0, 5);
      idle.throwDart(0, 5);
    } else {
      idle.playNpcTurn();
    }
  }
  assert.equal(idle.phase, 'finished');
  assert.equal(idle.turn, DARTS_MAX_TURNS);
  assert.ok(idle.winner === 'player' || idle.winner === 'npc' || idle.winner === 'draw');
  assert.equal(idle.playerCheckoutDarts, null);
});

/* ------------------------------------------------------------------ Billard */

test('Billard: Aufbau mit Cue + 6 Kugeln, keine Überlappung', () => {
  assert.equal(BILLIARDS_TABLE.width, 2.0);
  assert.ok(BILLIARDS_SHOT_SECONDS >= 60 && BILLIARDS_SHOT_SECONDS <= 90);
  const state = createBilliardsState(1);
  assert.equal(state.balls.length, 7);
  const cue = state.balls.find((b) => b.id === 'cue')!;
  assert.ok(cue && !cue.pocketed);
  assert.equal(state.shotActive, false);
  for (let i = 0; i < state.balls.length; i += 1) {
    const a = state.balls[i]!;
    assert.ok(a.x >= a.radius && a.x <= BILLIARDS_TABLE.width - a.radius, `${a.id} im Tisch (x)`);
    assert.ok(a.y >= a.radius && a.y <= BILLIARDS_TABLE.height - a.radius, `${a.id} im Tisch (y)`);
    for (let j = i + 1; j < state.balls.length; j += 1) {
      const b = state.balls[j]!;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(dist >= a.radius + b.radius - 1e-6, `${a.id}/${b.id} überlappen (${dist.toFixed(4)})`);
    }
  }
  assert.deepEqual(allBallsStopped(state), true);
  assert.equal(aimCue(state, 0, 0.5), true);
  assert.equal(state.shotActive, true);
  assert.equal(aimCue(state, 1, 0.5), false, 'während des Stoßes nicht erneut zielen');
});

test('Billard: Kugel-Kugel-Stoß überträgt Impuls, Bande spiegelt', () => {
  const r = BILLIARDS_TABLE.ballRadius;
  const state: BilliardsState = {
    balls: [
      { id: 'cue', x: 0.5, y: 0.5, vx: 2.5, vy: 0, radius: r, color: '#fff', pocketed: false },
      { id: '1', x: 0.62, y: 0.5, vx: 0, vy: 0, radius: r, color: '#fc0', pocketed: false },
    ],
    shotActive: true,
    pocketedCount: 0,
    scratchCount: 0,
    score: 0,
  };
  for (let i = 0; i < 30; i += 1) stepBilliards(state, 1 / 60);
  const cue = state.balls[0]!;
  const obj = state.balls[1]!;
  assert.ok(obj.vx > 0.2, 'Objektkugel bekommt Impuls');
  assert.ok(cue.vx < obj.vx, 'Cue verliert Geschwindigkeit');
  assert.ok(obj.x > 0.62, 'Objektkugel läuft nach rechts');

  // Bande: Kugel nahe linker Bande nach links
  const wall: BilliardsState = {
    balls: [{ id: 'cue', x: 0.2, y: 0.25, vx: -2, vy: 0, radius: r, color: '#fff', pocketed: false }],
    shotActive: true,
    pocketedCount: 0,
    scratchCount: 0,
    score: 0,
  };
  let bounced = false;
  for (let i = 0; i < 60 && !bounced; i += 1) {
    stepBilliards(wall, 1 / 60);
    if (wall.balls[0]!.vx > 0) bounced = true;
  }
  assert.equal(bounced, true, 'Bande spiegelt die Kugel');
  assert.ok(wall.balls[0]!.x >= r - 1e-6);
});

test('Billard: Tasche, Cue-Scratch und Schussende', () => {
  const r = BILLIARDS_TABLE.ballRadius;
  // Objektkugel in der Nähe der linken oberen Tasche (0,0) → eingelocht, +10
  const pocket: BilliardsState = {
    balls: [
      { id: 'cue', x: 1.0, y: 0.8, vx: 0, vy: 0, radius: r, color: '#fff', pocketed: false },
      { id: '3', x: 0.09, y: 0.09, vx: -0.4, vy: -0.4, radius: r, color: '#f00', pocketed: false },
    ],
    shotActive: true,
    pocketedCount: 0,
    scratchCount: 0,
    score: 0,
  };
  let pocketEvents: string[] = [];
  for (let i = 0; i < 30 && pocketEvents.length === 0; i += 1) {
    pocketEvents = pocketEvents.concat(stepBilliards(pocket, 1 / 60).pocketed);
  }
  assert.deepEqual(pocketEvents, ['3']);
  assert.equal(pocket.balls[1]!.pocketed, true);
  assert.equal(pocket.pocketedCount, 1);
  assert.equal(pocket.score, 10);

  // Cue-Scratch: weiße Kugel in der Tasche → Abzug, zurück auf Startpunkt
  const scratch: BilliardsState = {
    balls: [{ id: 'cue', x: 0.08, y: 0.08, vx: -0.3, vy: -0.3, radius: r, color: '#fff', pocketed: false }],
    shotActive: true,
    pocketedCount: 0,
    scratchCount: 0,
    score: 20,
  };
  let sawScratch = false;
  for (let i = 0; i < 30; i += 1) {
    const ev = stepBilliards(scratch, 1 / 60);
    if (ev.scratch) sawScratch = true;
    if (sawScratch) break;
  }
  assert.equal(sawScratch, true);
  assert.equal(scratch.scratchCount, 1);
  assert.equal(scratch.score, 15);
  const cue = scratch.balls[0]!;
  assert.equal(cue.pocketed, false, 'Cue kommt zurück');
  assert.ok(cue.x > 0.3 && cue.y > 0.6, 'Cue steht wieder am Startpunkt');

  // Kompletter Stoß mit echtem Tisch endet (stopped) und erlaubt neuen Stoß
  const state = createBilliardsState(3);
  assert.equal(aimCue(state, Math.PI, 0.5), true);
  let stopped = false;
  let guard = 0;
  while (!stopped && guard < 60 * 30) {
    guard += 1;
    const ev = stepBilliards(state, 1 / 60);
    if (ev.stopped) stopped = true;
  }
  assert.equal(stopped, true, 'Stoß kommt zur Ruhe');
  assert.equal(state.shotActive, false);
  assert.equal(allBallsStopped(state), true);
  assert.equal(aimCue(state, 0, 0.4), true, 'neuer Stoß möglich');
});

/* ------------------------------------------------------------------ Arcade */

test('Arcade: Highscore-Liste absteigend, max 5 Einträge', () => {
  assert.deepEqual(addArcadeHighscore([500, 300], 400), [500, 400, 300]);
  assert.deepEqual(addArcadeHighscore([], 120), [120]);
  assert.deepEqual(addArcadeHighscore([900, 800, 700, 600, 500], 650), [900, 800, 700, 650, 600]);
  assert.deepEqual(addArcadeHighscore([100], -5), [100, 0]);
});

test('Arcade: 60 Sekunden, Schuss-Cooldown, Treffer erhöhen den Score', () => {
  const game = new ArcadeGame(42);
  assert.equal(ARCADE_DURATION_SEC, 60);
  game.update(0.05, { move: 0, fire: true });
  assert.equal(game.state.shots, 1);
  assert.equal(game.state.bullets.length, 1);
  game.update(0.1, { move: 0, fire: true });
  assert.equal(game.state.shots, 1, 'Abklingzeit verhindert Dauerfeuer');
  game.update(0.1, { move: 0, fire: true });
  assert.equal(game.state.shots, 1);
  game.update(0.1, { move: 0, fire: true });
  assert.equal(game.state.shots, 2);

  // Auto-Zielen: Schiff unter nächsten Gegner steuern und feuern
  const hunter = new ArcadeGame(7);
  let guard = 0;
  while (!hunter.state.finished && guard < 60 * 65) {
    guard += 1;
    const s = hunter.state;
    let targetX: number | null = null;
    let bestY = -Infinity;
    for (const enemy of s.enemies) {
      if (enemy.y < 80 && enemy.y > bestY) {
        bestY = enemy.y;
        targetX = enemy.x;
      }
    }
    const dx = targetX === null ? 0 : targetX - s.shipX;
    const move = Math.abs(dx) < 1.5 ? 0 : Math.sign(dx);
    hunter.update(1 / 60, { move, fire: true });
  }
  const end = hunter.state;
  assert.equal(end.finished, true);
  assert.equal(end.timeLeft, 0);
  assert.ok(end.hits >= 1, 'mindestens ein Gegner getroffen');
  assert.ok(end.score > 0, 'Score steigt bei Treffern');
  // Nach Ablauf keine Änderung mehr
  const before = hunter.state;
  hunter.update(1, { move: 1, fire: true });
  assert.equal(hunter.state.timeLeft, 0);
  assert.equal(hunter.state.shots, before.shots);
  hunter.restart();
  assert.equal(hunter.state.finished, false);
  assert.equal(hunter.state.score, 0);
  assert.equal(hunter.state.timeLeft, ARCADE_DURATION_SEC);
});

/* ------------------------------------------------------------------ Einsatz / Gewinn / Deckel */

function settle(
  save: MinigamesSave,
  game: MinigameRoundInput['game'],
  stake: number,
  outcome: MinigameRoundInput['outcome'],
  score: number,
  day = 1,
) {
  return settleMinigameRound(save, { game, stake, outcome, score, day });
}

test('Wirtschaft: Sieg, Niederlage, Unentschieden und Gratis-Spiel', () => {
  let save = createDefaultMinigamesSave();
  // Sieg mit 50 $ Einsatz → +50 netto, 100 brutto
  let r = settle(save, 'bowling', 50, 'win', 120);
  save = r.save;
  assert.equal(r.settlement.profitRaw, 50);
  assert.equal(r.settlement.net, 50);
  assert.equal(r.settlement.gross, 100);
  assert.equal(r.settlement.newRecord, true);
  assert.equal(save.records.bowling, 120);
  assert.equal(save.plays.bowling, 1);
  assert.equal(save.wins.bowling, 1);
  assert.equal(save.totalNet, 50);
  assert.equal(save.daily.profit.bowling, 50);

  // Niederlage: −50, kein Tagesgewinn-Abzug
  r = settle(save, 'bowling', 50, 'loss', 80);
  save = r.save;
  assert.equal(r.settlement.net, -50);
  assert.equal(r.settlement.gross, 0);
  assert.equal(save.plays.bowling, 2);
  assert.equal(save.wins.bowling, 1);
  assert.equal(save.totalNet, 0);
  assert.equal(save.daily.profit.bowling, 50);
  assert.equal(save.records.bowling, 120, 'Rekord bleibt bei schlechterem Ergebnis');

  // Unentschieden: Einsatz zurück, netto 0
  r = settle(save, 'bowling', 50, 'draw', 100);
  save = r.save;
  assert.equal(r.settlement.net, 0);
  assert.equal(r.settlement.gross, 50);

  // Gratis-Spiel: kein Geld, aber Rekord/Plays/Wins
  r = settle(save, 'bowling', 0, 'win', 150);
  save = r.save;
  assert.equal(r.settlement.net, 0);
  assert.equal(r.settlement.gross, 0);
  assert.equal(save.plays.bowling, 4);
  assert.equal(save.wins.bowling, 2);
  assert.equal(save.records.bowling, 150);

  // Unbekannter Einsatz wird wie Gratis-Spiel behandelt
  r = settle(save, 'bowling', 999, 'win', 10);
  assert.equal(r.settlement.stake, 0);
  assert.equal(r.settlement.net, 0);
});

test('Wirtschaft: Tagesdeckel und Maximal-Auszahlung begrenzen Gewinne', () => {
  let save = createDefaultMinigamesSave();
  // Bowling: 300 $ Tagesdeckel, 6 Siege à 50 $ = 300 $
  for (let i = 0; i < 6; i += 1) {
    const r = settle(save, 'bowling', 50, 'win', 100 + i);
    save = r.save;
    assert.equal(r.settlement.net, 50);
    assert.equal(r.settlement.dailyCapReached, false);
  }
  assert.equal(save.daily.profit.bowling, 300);
  // 7. Sieg: gedeckelt → netto 0, brutto = Einsatz
  const capped = settle(save, 'bowling', 50, 'win', 200);
  save = capped.save;
  assert.equal(capped.settlement.dailyCapReached, true);
  assert.equal(capped.settlement.profitCapped, 0);
  assert.equal(capped.settlement.net, 0);
  assert.equal(capped.settlement.gross, 50);
  assert.equal(save.records.bowling, 200, 'Rekord zählt trotz Deckel');
  // Verlust am Deckel bleibt voll
  const loss = settle(save, 'bowling', 50, 'loss', 10);
  save = loss.save;
  assert.equal(loss.settlement.net, -50);
  // Anderes Spiel hat eigenen Deckel
  const darts = settle(save, 'darts', 50, 'win', 14);
  assert.equal(darts.settlement.net, 50);
  assert.equal(darts.settlement.dailyCapReached, false);
  // Tageswechsel setzt den Tagesgewinn zurück
  const nextDay = settle(darts.save, 'bowling', 50, 'win', 210, 2);
  assert.equal(nextDay.settlement.net, 50);
  assert.equal(nextDay.settlement.dailyCapReached, false);
  assert.equal(nextDay.save.daily.day, 2);
  assert.equal(nextDay.save.daily.profit.bowling, 50);
  assert.equal(nextDay.save.daily.profit.darts, 0);

  // Arcade: maxPayout 150 → Einsatz 100, Sieg → brutto 150, netto 50
  const arcade = settle(createDefaultMinigamesSave(), 'arcade', 100, 'win', 400);
  assert.equal(arcade.settlement.profitRaw, 50);
  assert.equal(arcade.settlement.net, 50);
  assert.equal(arcade.settlement.gross, 150);
  // Billard: maxPayout 200 → Einsatz 100, Sieg → +100
  const billiards = settle(createDefaultMinigamesSave(), 'billiards', 100, 'win', 6);
  assert.equal(billiards.settlement.net, 100);
  assert.equal(billiards.settlement.gross, 200);
});

test('Rekorde: Bowling/Billard/Arcade höher, Darts niedriger, Arcade-Top-5', () => {
  let save = createDefaultMinigamesSave();
  // Darts: 0 = noch kein Rekord, erster Checkout zählt, danach nur schneller
  let r = settle(save, 'darts', 20, 'loss', 0);
  save = r.save;
  assert.equal(save.records.darts, 0);
  assert.equal(r.settlement.newRecord, false);
  r = settle(save, 'darts', 20, 'win', 14);
  save = r.save;
  assert.equal(save.records.darts, 14);
  assert.equal(r.settlement.newRecord, true);
  r = settle(save, 'darts', 20, 'win', 18);
  save = r.save;
  assert.equal(save.records.darts, 14);
  assert.equal(r.settlement.newRecord, false);
  r = settle(save, 'darts', 20, 'win', 12);
  save = r.save;
  assert.equal(save.records.darts, 12);
  assert.equal(r.settlement.newRecord, true);

  // Billard: höhere Kugelzahl
  r = settle(save, 'billiards', 0, 'win', 4);
  save = r.save;
  assert.equal(save.records.billiards, 4);
  r = settle(save, 'billiards', 0, 'win', 3);
  save = r.save;
  assert.equal(save.records.billiards, 4);
  assert.equal(r.settlement.newRecord, false);

  // Arcade: Highscore-Liste Top 5 absteigend
  for (const score of [100, 500, 300, 200, 400, 600]) {
    r = settle(save, 'arcade', 0, 'win', score);
    save = r.save;
  }
  assert.deepEqual(save.arcadeHighscores, [600, 500, 400, 300, 200]);
  assert.equal(save.records.arcade, 600);

  // Eingaben werden nicht mutiert
  const frozen = createDefaultMinigamesSave();
  const snapshot = JSON.stringify(frozen);
  settle(frozen, 'bowling', 50, 'win', 100);
  assert.equal(JSON.stringify(frozen), snapshot);
  assert.equal(countMinigamePlays(save), save.plays.darts + save.plays.billiards + save.plays.arcade);
  assert.equal(formatMinigameRecord('darts', 0), '—');
  assert.equal(formatMinigameRecord('darts', 14), '14 Darts');
  assert.equal(formatMinigameRecord('bowling', 142), '142 Punkte');
  assert.equal(formatMinigameRecord('billiards', 1), '1 Kugel');
  assert.equal(formatMinigameRecord('arcade', 1200), '1200 Pkt.');
});

/* ------------------------------------------------------------------ Save / Handy */

test('Save: sanitizeMinigamesSave füllt alte/defekte Stände auf und bereinigt Werte', () => {
  const empty = sanitizeMinigamesSave(null);
  assert.deepEqual(empty, createDefaultMinigamesSave());
  assert.equal(countMinigamePlays(null), 0);

  const partial = sanitizeMinigamesSave({
    records: { bowling: 142, darts: -5, billiards: 'x' },
    plays: { bowling: 3, arcade: 2 },
    wins: { bowling: 9, arcade: 1 },
    totalNet: 123.7,
    daily: { day: 4, profit: { bowling: 120, darts: -50, arcade: 99999 } },
    arcadeHighscores: [50, 500, 100, 400, 300, 200, 'kaputt', -20],
  });
  assert.equal(partial.records.bowling, 142);
  assert.equal(partial.records.darts, 0);
  assert.equal(partial.records.billiards, 0);
  assert.equal(partial.plays.bowling, 3);
  assert.equal(partial.plays.arcade, 2);
  assert.equal(partial.wins.bowling, 3, 'wins <= plays');
  assert.equal(partial.wins.arcade, 1);
  assert.equal(partial.totalNet, 124);
  assert.equal(partial.daily.day, 4);
  assert.equal(partial.daily.profit.bowling, 120);
  assert.equal(partial.daily.profit.darts, 0);
  assert.equal(partial.daily.profit.arcade, 200, 'Tagesgewinn am Deckel gekappt');
  assert.deepEqual(partial.arcadeHighscores, [500, 400, 300, 200, 100]);

  const broken = sanitizeMinigamesSave({
    records: { bowling: Number.NaN, arcade: 1e20 },
    daily: { day: Number.NaN, profit: null },
    arcadeHighscores: 'nope',
  });
  assert.equal(broken.records.bowling, 0);
  assert.ok(broken.records.arcade <= 1e9);
  assert.equal(broken.daily.day, 0);
  assert.deepEqual(broken.arcadeHighscores, []);
});

test('Handy-Liste: 4 Mini-Spiele mit Rekordtext und Türkoordinaten', () => {
  const save = createDefaultMinigamesSave();
  const phone = minigamesPhoneList(save);
  assert.equal(phone.length, 4);
  assert.deepEqual(phone.map((entry) => entry.id), [...MINIGAME_ORDER]);
  for (const entry of phone) {
    assert.ok(entry.title.length > 2 && entry.venue.length > 2 && entry.tagline.length > 5);
    assert.ok(entry.recordLabel.length > 2);
    assert.ok(Number.isFinite(entry.x) && Number.isFinite(entry.z));
  }
  const after = settle(save, 'arcade', 20, 'win', 850).save;
  const afterPhone = minigamesPhoneList(after);
  const arcade = afterPhone.find((entry) => entry.id === 'arcade')!;
  assert.equal(arcade.recordText, '850 Pkt.');
  assert.equal(arcade.plays, 1);
  assert.equal(arcade.wins, 1);
  assert.equal(afterPhone.find((entry) => entry.id === 'darts')!.recordText, '—');
  assert.equal(minigamesPhoneList(null).length, 4);
});

test('Save-Migration: alter Stand ohne minigames lädt mit Standardwerten, Rekorde bleiben erhalten', () => {
  class MemoryStorage {
    map = new Map<string, string>();
    getItem(key: string) { return this.map.get(key) ?? null; }
    setItem(key: string, value: string) { this.map.set(key, value); }
    removeItem(key: string) { this.map.delete(key); }
  }
  const storage = new MemoryStorage();
  const first = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  first.resetProgress();
  first.updatePlayer({ cash: 777 });
  assert.equal(first.save('manual'), true);
  // Altstand simulieren: minigames-Feld entfernen.
  const raw = JSON.parse(storage.getItem(SAVE_KEY) ?? '{}');
  delete raw.minigames;
  storage.setItem(SAVE_KEY, JSON.stringify(raw));
  const second = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  const loaded = second.reload();
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.state.player.cash, 777);
  assert.deepEqual(loaded.state.minigames, createDefaultMinigamesSave());
  // Rekord über die neue Save-Methode schreiben und neu laden.
  const { save: next, settlement } = settleMinigameRound(loaded.state.minigames, { game: 'bowling', stake: 50, outcome: 'win', score: 142, day: 2 });
  assert.equal(settlement.net, 50);
  second.updateMinigames(next);
  second.updatePlayer({ cash: loaded.state.player.cash + settlement.net });
  assert.equal(second.save('manual'), true);
  const third = new SaveManager({ storage, now: () => 3000, browserTimer: false });
  const again = third.reload();
  assert.equal(again.status, 'ok');
  assert.equal(again.state.minigames.records.bowling, 142);
  assert.equal(again.state.minigames.plays.bowling, 1);
  assert.equal(again.state.minigames.daily.profit.bowling, 50);
  assert.equal(again.state.player.cash, 827);
});

test('Orte: die 4 Mini-Spiel-Innenräume sind als begehbare Gebäude mit Mini-Spiel-Verknüpfung definiert', () => {
  for (const id of MINIGAME_ORDER) {
    const def = MINIGAME_DEFS[id];
    const interior = INTERIOR_BY_ID[def.interior];
    assert.ok(interior, `${id}: Innenraum ${def.interior} fehlt`);
    if (id === 'darts') {
      // Darts hängt als Dartscheibe in der bestehenden Kneipe „Zum Rostigen Anker“.
      assert.equal(def.interior, 'harborBar');
      assert.ok(interior.width >= 11 && interior.depth >= 11, `${id}: Raum zu klein`);
    } else {
      assert.equal(interior.minigame, id, `${id}: Theke öffnet das Mini-Spiel`);
      assert.ok(interior.name.length > 3 && interior.width >= 12 && interior.depth >= 11, `${id}: Raum zu klein`);
    }
  }
  const taxi = minigamesPhoneList(createDefaultMinigamesSave());
  for (const item of taxi) {
    assert.ok(Math.abs(item.x) < 1000 && Math.abs(item.z) < 1000, `${item.id}: Türkoordinaten fehlen`);
  }
});
