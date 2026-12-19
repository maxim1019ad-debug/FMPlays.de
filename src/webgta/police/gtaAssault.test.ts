import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ROADBLOCK_BREAK_SPEED,
  computeStealth,
  roadblockImpact,
  roadblocksForLevel,
} from './response.ts';
import { pickAheadLaneSpawn } from './policeAI.ts';
import {
  SWAT_BOUND_SECONDS,
  pickSwatCoverCar,
  swatAdvancing,
  swatCoverPoint,
} from './tactics.ts';
import {
  HELI_DEPLOY_OFFICERS,
  HELI_LAND_MAX_SPEED,
  createHeliAssaultState,
  stepHeliAssault,
  type HeliAssaultInput,
} from './heliAssault.ts';
import { WantedSystem } from './wanted.ts';
import type { RoadGraph } from '../world/roadGraph.ts';

// ------------------------------------------------------------ Straßensperren

function makeGraph(lanes: Array<{ x0: number; z0: number; x1: number; z1: number; dx: number; dz: number }>): RoadGraph {
  const edges = lanes.map((lane, i) => ({
    id: `e${i}`,
    from: 'a',
    to: 'b',
    lanes: [{ waypoints: [{ x: lane.x0, z: lane.z0 }, { x: lane.x1, z: lane.z1 }], dir: { x: lane.dx, z: lane.dz } }],
  }));
  return { edges, nodes: [], nodeById: new Map(), edgeById: new Map() } as unknown as RoadGraph;
}

function seededRandom(seed = 12345): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

test('Straßensperren: ab 3 Sternen, bevorzugt auf der Fluchtroute vor dem Spieler', () => {
  assert.equal(roadblocksForLevel(2), 0);
  assert.ok(roadblocksForLevel(3) >= 1);
  assert.ok(roadblocksForLevel(5) >= roadblocksForLevel(3));

  const graph = makeGraph([
    // hinter dem Spieler
    { x0: 0, z0: -60, x1: 0, z1: -100, dx: 0, dz: -1 },
    // vor dem Spieler
    { x0: 0, z0: 60, x1: 0, z1: 100, dx: 0, dz: 1 },
    // seitlich
    { x0: 70, z0: 0, x1: 90, z1: 0, dx: 1, dz: 0 },
  ]);
  // Spieler bei (0,0), Fahrtrichtung +Z.
  const spawn = pickAheadLaneSpawn(graph, 0, 0, 0, 1, 40, 130, seededRandom());
  assert.ok(spawn, 'Sperre gefunden');
  assert.ok(spawn!.z > 30, `vor dem Spieler (z=${spawn!.z.toFixed(1)})`);
  assert.ok(Math.abs(spawn!.x) < 5, `auf der Fluchtroute (x=${spawn!.x.toFixed(1)})`);

  // Nur eine Straße hinter dem Spieler: Fallback liefert trotzdem einen Punkt im Band.
  const behindOnly = makeGraph([{ x0: 0, z0: -60, x1: 0, z1: -100, dx: 0, dz: -1 }]);
  const fallback = pickAheadLaneSpawn(behindOnly, 0, 0, 0, 1, 40, 130, seededRandom(7));
  assert.ok(fallback, 'Fallback liefert Punkt');
  assert.ok(fallback!.z < 0);
});

test('Straßensperre durchbrechen: schnell = Sperre bricht, Auto nimmt Schaden; langsam = abprallen', () => {
  const slow = roadblockImpact(2);
  assert.equal(slow.breaks, false);
  assert.ok(slow.playerDamage > 0 && slow.playerDamage < 10);

  const fast = roadblockImpact(22);
  assert.equal(fast.breaks, true);
  assert.ok(fast.playerDamage >= 25, `Auto nimmt Schaden (${fast.playerDamage})`);
  assert.ok(fast.carDamage > slow.carDamage, 'Polizeiauto nimmt mehr Schaden');

  const faster = roadblockImpact(35);
  assert.ok(faster.breaks, 'auch sehr schnelles Durchbrechen klappt');
  assert.ok(faster.playerDamage > fast.playerDamage);
  assert.ok(faster.carDamage > fast.carDamage);
  assert.equal(roadblockImpact(ROADBLOCK_BREAK_SPEED).breaks, true);
  assert.equal(roadblockImpact(ROADBLOCK_BREAK_SPEED - 0.01).breaks, false);
  assert.equal(roadblockImpact(Number.NaN).breaks, false);
});

// ------------------------------------------------------------ SWAT

test('SWAT: Deckungspunkt liegt hinter dem Auto (vom Spieler abgewandt)', () => {
  // Spieler bei (0,20), Auto bei (0,8): Deckung auf der Seite z < 8.
  const cover = swatCoverPoint(0, 0, 0, 20, 0, 8);
  assert.ok(cover.z < 8 - 2, `Deckung hinter dem Auto (z=${cover.z.toFixed(2)})`);
  assert.ok(Math.abs(cover.x) < 0.01);

  // Auto seitlich: Deckung auf der vom Spieler abgewandten Seite.
  const side = swatCoverPoint(0, 0, -10, 0, 5, 0);
  assert.ok(side.x > 5, `Deckung rechts vom Auto (x=${side.x.toFixed(2)})`);
});

test('SWAT: rückt in Gruppen vor (Deckung und Vorstoß wechseln sich ab)', () => {
  // Phase 0: gerade Indizes rücken vor, ungerade geben Deckung.
  assert.equal(swatAdvancing(0, 0), true);
  assert.equal(swatAdvancing(1, 0), false);
  assert.equal(swatAdvancing(2, 0), true);
  // Nächste Phase: Rollen tauschen.
  assert.equal(swatAdvancing(0, SWAT_BOUND_SECONDS + 0.1), false);
  assert.equal(swatAdvancing(1, SWAT_BOUND_SECONDS + 0.1), true);
  // Nach zwei Phasen wieder wie am Anfang.
  assert.equal(swatAdvancing(0, SWAT_BOUND_SECONDS * 2), true);
  // Die Gruppe ist nie komplett in Deckung: je Phase rückt die Hälfte vor.
  const advancing = [0, 1, 2, 3].filter((i) => swatAdvancing(i, 9)).length;
  assert.equal(advancing, 2);
});

test('SWAT: wählt ein Auto zwischen Beamten und Spieler als Deckung', () => {
  const cars = [
    { x: 0, z: 8 }, // zwischen Beamten (0,0) und Spieler (0,20)
    { x: 40, z: 0 }, // zu weit weg
  ];
  const picked = pickSwatCoverCar(0, 0, 0, 20, cars, 18);
  assert.equal(picked, 0);
  // Kein Auto in Reichweite → keine Deckung.
  assert.equal(pickSwatCoverCar(0, 0, 0, 20, [{ x: 40, z: 0 }], 18), -1);
});

// ------------------------------------------------------------ Heli-Absetzen

const heliBase: HeliAssaultInput = {
  level: 4,
  playerInVehicle: true,
  playerSpeed: 0,
  vehicleAlive: true,
  hidden: false,
  crewAvailable: 4,
  nearPlayer: true,
};

test('Heli: landet bei stehendem Auto, setzt zwei Beamte ab und startet wieder', () => {
  let state = createHeliAssaultState();
  // Stehendes Auto, 4 Sterne → Landung beginnt.
  let step = stepHeliAssault(state, heliBase, 0.1);
  state = step.state;
  assert.equal(state.phase, 'landing');
  assert.equal(step.landing, true);
  assert.equal(step.deploy, false);

  // Landung läuft, dann genau einmal Absetzen.
  let deployed = 0;
  for (let i = 0; i < 60 && state.phase !== 'landed' && state.phase !== 'takeoff'; i += 1) {
    step = stepHeliAssault(state, heliBase, 0.1);
    state = step.state;
    if (step.deploy) deployed += 1;
  }
  assert.equal(deployed, 1, 'genau einmal abgesetzt');
  assert.equal(state.deployments, 1);
  assert.equal(HELI_DEPLOY_OFFICERS, 2);

  // Nach kurzer Standzeit startet der Heli wieder (takeoff → orbit).
  for (let i = 0; i < 60 && state.phase !== 'orbit'; i += 1) {
    step = stepHeliAssault(state, heliBase, 0.1);
    state = step.state;
    assert.equal(step.deploy, false, 'kein zweites Absetzen');
  }
  assert.equal(state.phase, 'orbit');
  assert.ok(state.cooldown > 0, 'Abklingzeit läuft');

  // Direkt danach keine neue Landung.
  step = stepHeliAssault(state, heliBase, 0.1);
  assert.equal(step.state.phase, 'orbit');

  // Nach Ablauf der Abklingzeit wieder bereit.
  for (let i = 0; i < 250; i += 1) {
    step = stepHeliAssault(state, { ...heliBase, crewAvailable: 0 }, 0.1);
    state = step.state;
  }
  step = stepHeliAssault(state, heliBase, 0.1);
  assert.equal(step.state.phase, 'landing');
});

test('Heli: kein Absetzen bei Fahrt, zu Fuß, untergetaucht oder unter 4 Sternen', () => {
  const noDrop: Array<[string, Partial<HeliAssaultInput>]> = [
    ['fährt', { playerSpeed: HELI_LAND_MAX_SPEED + 1 }],
    ['zu Fuß', { playerInVehicle: false }],
    ['untergetaucht', { hidden: true }],
    ['3 Sterne', { level: 3 }],
    ['keine freien Beamten', { crewAvailable: 0 }],
    ['Auto kaputt', { vehicleAlive: false }],
    ['Heli weit weg', { nearPlayer: false }],
  ];
  for (const [label, patch] of noDrop) {
    const input = { ...heliBase, ...patch };
    let state = createHeliAssaultState();
    let deployed = false;
    for (let i = 0; i < 80; i += 1) {
      const step = stepHeliAssault(state, input, 0.1);
      state = step.state;
      if (step.deploy) deployed = true;
    }
    assert.equal(deployed, false, `${label}: nichts abgesetzt`);
    assert.equal(state.phase, 'orbit', `${label}: bleibt im Orbit`);
  }

  // Fährt der Spieler während der Landung los, bricht der Heli ab.
  let state = createHeliAssaultState();
  let step = stepHeliAssault(state, heliBase, 0.1);
  state = step.state;
  assert.equal(state.phase, 'landing');
  step = stepHeliAssault(state, { ...heliBase, playerSpeed: 25 }, 0.1);
  state = step.state;
  assert.equal(state.phase, 'takeoff');
  assert.equal(step.deploy, false);
  assert.equal(state.deployments, 0);
});

// ------------------------------------------------------------ Fahndung: Verstecken & Warten

test('Verstecken: Gebäude und Tunnel machen unsichtbar, Warten im Blickfeld kühlt nicht ab', () => {
  const base = {
    crouching: false,
    inCover: false,
    inBuilding: false,
    onRoof: false,
    night: 0,
    darkSpot: false,
    disguiseSec: 0,
    vehicleSwitchSec: 0,
    inVehicle: false,
  };
  const tunnel = computeStealth({ ...base, inTunnel: true });
  assert.equal(tunnel.hiddenFromGround, true);
  assert.equal(tunnel.heliMultiplier, 0);
  assert.ok(tunnel.reasons.includes('Tunnel'));

  const building = computeStealth({ ...base, inBuilding: true });
  assert.equal(building.hiddenFromGround, true);

  // Warten im Sichtfeld: Hitze bleibt oben (kein Abbau, keine Eskalation durch bloßes Warten).
  const seen = new WantedSystem();
  seen.addHeat(60, 'Tat');
  for (let i = 0; i < 300; i += 1) seen.update(0.1, true, 'Sicht');
  assert.ok(seen.heat >= 60, `Hitze sinkt nicht im Blickfeld (${seen.heat})`);
  assert.equal(seen.level, 3);

  // Verstecken (Gebäude/Tunnel): Hitze sinkt erst nach der Ruhezeit.
  const hidden = new WantedSystem();
  hidden.addHeat(60, 'Tat');
  const hiddenPlan = { holdCooldown: false, coolRateMul: 1 };
  for (let i = 0; i < 300; i += 1) hidden.update(0.1, false, 'Versteckt', hiddenPlan);
  assert.ok(hidden.heat < 30, `Verstecken baut Fahndung ab (${hidden.heat.toFixed(1)})`);
});
