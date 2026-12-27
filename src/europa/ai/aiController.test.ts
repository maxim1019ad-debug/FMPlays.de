import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { CountryCode } from '../shared/types.ts';
import { createEuropeGrid, type EuropeGrid } from '../world/grid.ts';
import { createAiController } from './aiController.ts';
import {
  buildTerritories,
  createCountryFigures,
  createRng,
  stepFigure,
  type FigureRuntime,
  type TerritoryMap,
} from './figureLogic.ts';
import {
  AI_DIFFICULTIES,
  createCountryProfiles,
  difficultyPreset,
  strategyTendencies,
  type AiCountryBehaviorProfile,
} from './profiles.ts';

const grid = createEuropeGrid();
const codes = Object.keys(grid.countries);

test('Jedes Land bekommt ein Profil, alle vier Stufen sind vertreten', () => {
  const profiles = createCountryProfiles(codes);
  assert.equal(Object.keys(profiles).length, codes.length);

  const seen = new Set<string>();
  for (const code of codes) {
    const profile = profiles[code]!;
    assert.equal(profile.country, code);
    assert.ok(['leicht', 'normal', 'schwer', 'profi'].includes(profile.difficulty));
    seen.add(profile.difficulty);
    for (const value of [profile.aggression, profile.caution, profile.expansion]) {
      assert.ok(value >= 0 && value <= 1, `${code}: Wert außerhalb 0..1`);
    }
    assert.ok(profile.speed > 0.5, `${code}: zu langsam`);
    assert.ok(profile.figureCount >= 2 && profile.figureCount <= 4);
  }
  assert.deepEqual([...seen].sort(), [...AI_DIFFICULTIES].sort());
  // Gleicher Aufruf = gleiches Profil (stabil, nicht zufällig).
  assert.deepEqual(createCountryProfiles(codes), profiles);
});

test('Profile sind von leicht bis profi klar gestaffelt', () => {
  const leicht = difficultyPreset('leicht');
  const normal = difficultyPreset('normal');
  const schwer = difficultyPreset('schwer');
  const profi = difficultyPreset('profi');
  assert.ok(leicht.speed < normal.speed && normal.speed < schwer.speed && schwer.speed < profi.speed);
  assert.ok(leicht.aggression < profi.aggression);
  assert.ok(leicht.caution > profi.caution);
  assert.ok(leicht.expansion < profi.expansion);
  assert.ok(leicht.errorChance > profi.errorChance, 'leichte Gegner machen mehr Fehler');
  assert.ok(leicht.pauseChance > profi.pauseChance, 'leichte Gegner machen mehr Pausen');
  assert.ok(leicht.decisionMinSec > profi.decisionMinSec, 'leichte Gegner entscheiden langsamer');

  const tendencies = strategyTendencies({
    country: 'G',
    difficulty: 'profi',
    label: 'Profi',
    aggression: 0.9,
    caution: 0.2,
    expansion: 0.9,
    speed: 3.2,
    decisionMinSec: 1,
    decisionMaxSec: 2,
    pauseChance: 0.1,
    pauseMinSec: 0.3,
    pauseMaxSec: 0.8,
    errorChance: 0.05,
    reactionSec: 0.2,
    figureCount: 4,
  });
  assert.ok(tendencies.attack > tendencies.defend);
  assert.ok(tendencies.pace > 0);
});

test('Alle Wegpunkte und Startfiguren liegen auf eigenem Land', () => {
  const territories = buildTerritories(grid);
  for (const code of codes) {
    const territory = territories[code]!;
    assert.ok(territory.waypoints.length > 0, `${code}: keine Wegpunkte`);
    for (const wp of territory.waypoints) {
      assert.equal(grid.countryAt(wp.x, wp.z)?.code, code, `${code}: Wegpunkt außerhalb des Landes`);
      assert.equal(grid.isLandAt(wp.x, wp.z), true);
    }
    // Jedes Land hat Städte-Wegpunkte.
    assert.ok(territory.waypoints.some((w) => w.kind === 'city'), `${code}: keine Stadt`);
  }
  // Deutschland hat Grenzpunkte zu Nachbarländern.
  assert.ok(territories['G']!.waypoints.some((w) => w.kind === 'border'));
});

test('Figuren laufen nur auf eigenem Land, nie durchs Wasser', () => {
  const profiles = createCountryProfiles(codes);
  const territories = buildTerritories(grid);
  const rng = createRng(7);
  const all: FigureRuntime[] = [];
  for (const code of codes) {
    all.push(...createCountryFigures(territories[code]!, profiles[code]!, rng, grid));
  }
  assert.ok(all.length >= codes.length * 2);
  assert.ok(all.length <= codes.length * 4);

  const byId = new Map(all.map((f) => [f.id, f]));
  const rngs = new Map(all.map((f, i) => [f.id, createRng(100 + i)]));
  const start = new Map(all.map((f) => [f.id, { x: f.x, z: f.z }]));
  let movedCount = 0;

  for (let frame = 0; frame < 700; frame += 1) {
    for (const fig of all) {
      stepFigure(fig, 0.05, {
        grid,
        territory: territories[fig.country]!,
        profile: profiles[fig.country]!,
        rng: rngs.get(fig.id)!,
        leader: fig.leaderId ? byId.get(fig.leaderId) ?? null : null,
      });
    }
    // Zwischendurch prüfen, dass keine Figur im Wasser oder fremden Land steht.
    if (frame % 25 === 24) {
      for (const fig of all) {
        assert.equal(grid.countryAt(fig.x, fig.z)?.code, fig.country, `${fig.id} hat sein Land verlassen`);
      }
    }
  }
  for (const fig of all) {
    const s = start.get(fig.id)!;
    if (Math.hypot(fig.x - s.x, fig.z - s.z) > 0.5) movedCount += 1;
  }
  assert.ok(movedCount > all.length * 0.6, 'die meisten Figuren sollen losgelaufen sein');
});

test('An der Grenze und am Wasser machen Figuren Halt', () => {
  const profiles = createCountryProfiles(codes);
  const territories = buildTerritories(grid);
  const germany = territories['G']!;
  const profile = profiles['G']!;
  const rng = createRng(3);
  const fig: FigureRuntime = {
    id: 'G-test',
    country: 'G',
    difficulty: profile.difficulty,
    x: 0,
    z: 0,
    yaw: 0,
    targetX: 0,
    targetZ: 0,
    speed: 2.5,
    state: 'walk',
    timer: 0,
    reactionTimer: 0,
    stuckTimer: 0,
    moving: false,
    component: germany.mainComponent,
    leaderId: null,
    offsetX: 0,
    offsetZ: 0,
    wandering: true,
  };
  // Start auf einer deutschen Zelle, Ziel mitten ins Meer.
  const startCell = germany.cellsByComponent[germany.mainComponent]!.find(
    (p) => grid.countryAt(p.x, p.z)?.code === 'G',
  )!;
  fig.x = startCell.x;
  fig.z = startCell.z;
  // Nicht auf den Nachbarn: Ziel auf einer Meereszelle.
  let sea = { x: 0, z: 0 };
  outer: for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      if (grid.cellAt(col, row).code === null) {
        sea = grid.colRowToWorld(col, row);
        break outer;
      }
    }
  }
  fig.targetX = sea.x;
  fig.targetZ = sea.z;

  for (let i = 0; i < 200; i += 1) {
    stepFigure(fig, 0.05, { grid, territory: germany, profile, rng, leader: null });
    assert.equal(grid.countryAt(fig.x, fig.z)?.code, 'G');
  }
});

test('Figuren wirken menschlich: sie machen Pausen und wechseln Ziele', () => {
  const profiles = createCountryProfiles(codes);
  const territories = buildTerritories(grid);
  // Ein leichtes Land mit hoher Pausen- und Fehlerchance.
  const code = codes.find((c) => profiles[c]!.difficulty === 'leicht') as CountryCode;
  const profile: AiCountryBehaviorProfile = profiles[code]!;
  const rng = createRng(11);
  const figs = createCountryFigures(territories[code]!, profile, rng, grid);
  const rngs = new Map(figs.map((f, i) => [f.id, createRng(500 + i)]));
  const byId = new Map(figs.map((f) => [f.id, f]));
  let pauses = 0;
  let targetChanges = 0;
  const lastTarget = new Map(figs.map((f) => [f.id, { x: f.targetX, z: f.targetZ }]));

  for (let frame = 0; frame < 1200; frame += 1) {
    for (const fig of figs) {
      stepFigure(fig, 0.05, {
        grid,
        territory: territories[code]!,
        profile,
        rng: rngs.get(fig.id)!,
        leader: fig.leaderId ? byId.get(fig.leaderId) ?? null : null,
      });
      if (fig.state === 'pause') pauses += 1;
      const prev = lastTarget.get(fig.id)!;
      if (Math.hypot(prev.x - fig.targetX, prev.z - fig.targetZ) > 0.5) {
        targetChanges += 1;
        lastTarget.set(fig.id, { x: fig.targetX, z: fig.targetZ });
      }
    }
  }
  assert.ok(pauses > 0, 'Figuren sollen Pausen machen');
  assert.ok(targetChanges > 0, 'Figuren sollen ihre Ziele wechseln');
});

test('Controller hängt Figuren in die Szene und räumt sauber auf', () => {
  const controller = createAiController({ seed: 42 });
  const scene = new THREE.Scene();
  assert.equal(controller.getFigureCount(), 0);

  const ctx = {
    dt: 0.016,
    elapsedSec: 0,
    mode: 'walk' as const,
    input: { forward: 0, right: 0 },
    player: { x: 0, y: 1, z: 0, yaw: 0, moving: false },
    camera: { yaw: 0, pitch: 0.3, distance: 13 },
    scene,
    grid: grid as EuropeGrid,
  };
  controller.update(ctx);

  assert.ok(controller.group, 'Gruppe soll in der Szene hängen');
  assert.equal(scene.children.includes(controller.group!), true);
  assert.ok(controller.getFigureCount() >= codes.length * 2);
  assert.equal(controller.getFigureCount(), controller.getFigures().length);
  assert.equal(controller.getProfiles()['G']?.country, 'G');
  assert.ok(controller.getProfile('G'));
  assert.equal(controller.getProfile('XX'), null);

  // 2 Sekunden simulieren: alles bleibt auf eigenem Land.
  for (let i = 0; i < 120; i += 1) {
    controller.update({ ...ctx, elapsedSec: i * 0.016 });
  }
  const figures = controller.getFigures();
  for (const fig of figures) {
    assert.equal(grid.countryAt(fig.x, fig.z)?.code, fig.country, `${fig.id} außerhalb des Landes`);
    assert.ok(Number.isFinite(fig.yaw) && Number.isFinite(fig.targetX) && Number.isFinite(fig.targetZ));
  }
  // Jedes Land hat sichtbare Figuren.
  const countriesWithFigures = new Set(figures.map((f) => f.country));
  assert.equal(countriesWithFigures.size, codes.length);

  controller.dispose();
  assert.equal(controller.group, null);
  assert.equal(scene.children.length, 0);
  // update nach dispose darf nichts kaputt machen.
  controller.update(ctx);
  assert.equal(controller.getFigureCount(), 0);
});

test('Territorien bleiben klein genug für flüssige Bildraten', () => {
  const territories: TerritoryMap = buildTerritories(grid);
  let totalWaypoints = 0;
  for (const code of codes) totalWaypoints += territories[code]!.waypoints.length;
  // 35 Länder: wenige Wegpunkte je Land, wenige Figuren je Land.
  assert.ok(totalWaypoints < 1500, `zu viele Wegpunkte: ${totalWaypoints}`);
  assert.ok(codes.length >= 35);
});

test('Nach einer Eroberung wechselt die Figur den Besitz und bleibt auf neuem Land', () => {
  // Polen gehört nach der Eroberung zu Deutschland (G).
  const owners: Record<CountryCode, CountryCode> = {};
  for (const code of codes) owners[code] = code;
  const controller = createAiController({ seed: 7, ownership: () => owners });
  const scene = new THREE.Scene();
  const ctx = {
    dt: 0.05,
    elapsedSec: 0,
    mode: 'walk' as const,
    input: { forward: 0, right: 0 },
    player: { x: 0, y: 1, z: 0, yaw: 0, moving: false },
    camera: { yaw: 0, pitch: 0.3, distance: 13 },
    scene,
    grid: grid as EuropeGrid,
  };
  controller.update(ctx);
  assert.ok(controller.getFiguresOf('P').length > 0, 'Polen hat eigene Figuren');

  owners['P'] = 'G';
  for (let i = 0; i < 60; i += 1) controller.update({ ...ctx, elapsedSec: i * 0.05 });

  const polandFigures = controller.getFiguresOf('P');
  assert.equal(polandFigures.length, 0, 'keine Figur steht mehr auf altem Besitz');
  assert.ok(controller.getFiguresOf('G').length > 0);
  for (const fig of controller.getFigures()) {
    const land = grid.countryAt(fig.x, fig.z)?.code;
    assert.ok(land, `${fig.id} steht nicht im Wasser`);
    assert.equal(owners[land], fig.country, `${fig.id} läuft nur im Besitz seines Besitzers`);
  }
  controller.dispose();
});

test('KI-Figuren spawnen versetzt und halten beim Laufen Abstand (v0.7)', () => {
  const controller = createAiController({ seed: 42 });
  const scene = new THREE.Scene();
  const ctx = {
    dt: 0.05,
    elapsedSec: 0,
    mode: 'walk' as const,
    input: { forward: 0, right: 0 },
    player: { x: 0, y: 1, z: 0, yaw: 0, moving: false },
    camera: { yaw: 0, pitch: 0.3, distance: 13 },
    scene,
    grid: grid as EuropeGrid,
  };
  controller.update(ctx);

  const minGap = (figures: Array<{ id: string; x: number; z: number; country: string }>, onlySameCountry: boolean): number => {
    let best = Infinity;
    for (let i = 0; i < figures.length; i += 1) {
      for (let j = i + 1; j < figures.length; j += 1) {
        const a = figures[i]!;
        const b = figures[j]!;
        if (onlySameCountry && a.country !== b.country) continue;
        best = Math.min(best, Math.hypot(a.x - b.x, a.z - b.z));
      }
    }
    return best;
  };

  // Direkt nach dem Spawn steht keine Figur auf einer anderen.
  const spawned = controller.getFigures();
  assert.ok(minGap(spawned, true) >= 0.7, `Figuren spawnen zu dicht: ${minGap(spawned, true).toFixed(2)}`);
  assert.ok(minGap(spawned, false) >= 0.35, `Figuren unterschiedlicher Länder spawnen aufeinander: ${minGap(spawned, false).toFixed(2)}`);

  // Nach einigen Sekunden Laufen bleiben die Figuren auseinander, ohne ihr Land zu verlassen.
  for (let i = 0; i < 120; i += 1) controller.update({ ...ctx, elapsedSec: i * 0.05 });
  const moved = controller.getFigures();
  assert.ok(minGap(moved, false) >= 0.45, `Figuren überlappen beim Laufen: ${minGap(moved, false).toFixed(2)}`);
  for (const fig of moved) {
    assert.equal(grid.countryAt(fig.x, fig.z)?.code, fig.country, `${fig.id} bleibt auf eigenem Land`);
  }
  controller.dispose();
});
