import assert from 'node:assert/strict';
import test from 'node:test';
import { NPCS, getNpcById } from './npcData';
import {
  NpcSim,
  findNearestNpc,
  npcLoopForBlock,
  sampleNpcLoop,
  type NpcUpdateContext,
} from './npcSim';

function makeSim(ids: string[]): NpcSim {
  return new NpcSim(ids.map((id) => getNpcById(id)!));
}

function farCtx(overrides: Partial<NpcUpdateContext> = {}): NpcUpdateContext {
  return {
    playerX: 1000,
    playerZ: 1000,
    onFoot: true,
    weaponDrawn: false,
    vehicleX: 1000,
    vehicleZ: 1000,
    vehicleSpeed: 0,
    hours: 12,
    ...overrides,
  };
}

function run(sim: NpcSim, seconds: number, ctx: NpcUpdateContext): void {
  const steps = Math.round(seconds / 0.05);
  for (let i = 0; i < steps; i += 1) sim.update(0.05, ctx);
}

test('Gehweg-Rundwege sind gültig und umlaufen den Block', () => {
  const loop = npcLoopForBlock(9, 10);
  assert.equal(loop.x0, -74);
  assert.equal(loop.x1, -9);
  assert.equal(loop.z0, 9);
  assert.equal(loop.z1, 74);
  const p = sampleNpcLoop(loop, 0, { x: 0, z: 0, tx: 0, tz: 0, s: 0 });
  assert.equal(p.x, loop.x0);
  assert.equal(p.z, loop.z0);
  const q = sampleNpcLoop(loop, loop.w, { x: 0, z: 0, tx: 0, tz: 0, s: 0 });
  assert.equal(q.x, loop.x1);
  assert.equal(q.z, loop.z0);
});

test('Nähe-Erkennung: nächster NPC in Reichweite, sonst null', () => {
  const sim = makeSim(['rico', 'mara']);
  const rico = sim.findAgent('rico')!;
  const hit = findNearestNpc(sim.agents, rico.x + 0.5, rico.z, 3);
  assert.equal(hit?.agent.def.id, 'rico');
  assert.ok(hit && hit.dist <= 3);
  assert.equal(findNearestNpc(sim.agents, rico.x, rico.z, 0.2)?.agent.def.id, 'rico');
  assert.equal(findNearestNpc(sim.agents, 500, 500, 3), null);
  // Selbstsuche ist ausgeschlossen.
  assert.equal(findNearestNpc(sim.agents, rico.x, rico.z, 300, 'rico')?.agent.def.id ?? null, 'mara');
  const nearest = sim.nearest(rico.x, rico.z, 3);
  assert.equal(nearest?.agent.def.id, 'rico');
});

test('Läufer bewegen sich am Tag auf dem Gehweg', () => {
  const sim = makeSim(['rico']);
  const rico = sim.findAgent('rico')!;
  const startX = rico.x;
  const startZ = rico.z;
  run(sim, 2, farCtx());
  assert.equal(rico.state, 'walk');
  assert.ok(Math.hypot(rico.x - startX, rico.z - startZ) > 1.5, 'NPC ist nicht gelaufen');
  assert.ok(Math.abs(rico.z - 9) < 0.05, 'NPC hat den Gehweg verlassen');
});

test('Ampel-Wartende bleiben an der Ecke stehen und laufen später weiter', () => {
  const sim = makeSim(['mara']);
  const mara = sim.findAgent('mara')!;
  assert.equal(mara.state, 'wait');
  const x = mara.x;
  const z = mara.z;
  run(sim, 1, farCtx());
  assert.equal(mara.state, 'wait');
  assert.equal(mara.x, x);
  assert.equal(mara.z, z);
  run(sim, 6, farCtx());
  assert.notEqual(mara.state, 'wait');
});

test('Spieler in der Nähe: NPC schaut kurz hin und weicht zur Seite aus', () => {
  const sim = makeSim(['rico']);
  const rico = sim.findAgent('rico')!;
  sim.update(0.05, farCtx({ playerX: rico.x + 0.8, playerZ: rico.z + 0.2 }));
  assert.ok(rico.lookTimer > 0, 'NPC schaut nicht zum Spieler');
  assert.ok(rico.lateralTarget !== 0, 'NPC weicht nicht aus');
  const sim2 = makeSim(['kai']);
  const kai = sim2.findAgent('kai')!;
  sim2.update(0.05, farCtx({ playerX: kai.x + 1.0, playerZ: kai.z }));
  assert.ok(kai.state === 'dodge' || kai.state === 'group' || kai.state === 'idle');
});

test('Gezogene Waffe erschreckt NPCs in der Nähe, danach kehren sie zurück', () => {
  const sim = makeSim(['rico']);
  const rico = sim.findAgent('rico')!;
  const ctx = farCtx({ playerX: rico.x + 2, playerZ: rico.z, weaponDrawn: true });
  sim.update(0.05, ctx);
  assert.equal(rico.state, 'scared');
  const beforeX = rico.x;
  run(sim, 1, ctx);
  assert.ok(Math.hypot(rico.x - beforeX, rico.z - 9) > 0.1, 'NPC rennt nicht weg');
  // Waffe weg und weit weg: nach Ablauf der Panik wieder normal.
  run(sim, 8, farCtx());
  assert.notEqual(rico.state, 'scared');
});

test('Rasendes Auto erschreckt NPCs, Schüsse lösen Panikwelle aus', () => {
  const sim = makeSim(['rico', 'mara']);
  const rico = sim.findAgent('rico')!;
  sim.update(0.05, farCtx({ vehicleX: rico.x + 1, vehicleZ: rico.z, vehicleSpeed: 12 }));
  assert.equal(rico.state, 'scared');

  const sim2 = makeSim(['lena', 'erwin']);
  const lena = sim2.findAgent('lena')!;
  const erwin = sim2.findAgent('erwin')!;
  const far = makeSim(['lena']);
  void far;
  sim2.panicWave(lena.x, lena.z, 30);
  assert.equal(lena.state, 'scared');
  const d = Math.hypot(erwin.x - lena.x, erwin.z - lena.z);
  if (d <= 30) assert.equal(erwin.state, 'scared');
});

test('Abends laufen Kiez-Gäste Richtung Kiez-Kneipe und bleiben dort stehen', () => {
  const sim = makeSim(['rico']);
  const rico = sim.findAgent('rico')!;
  const evening = farCtx({ hours: 21 });
  sim.update(0.05, evening);
  assert.equal(rico.state, 'toKiez');
  run(sim, 60, evening);
  assert.equal(rico.state, 'atKiez');
  assert.ok(Math.hypot(rico.x - -13, rico.z - -13) < 6, 'NPC nicht am Kiez angekommen');
  // Tagsüber geht es zurück auf den Gehweg.
  sim.update(0.05, farCtx({ hours: 10 }));
  assert.notEqual(rico.state, 'atKiez');
  assert.notEqual(rico.state, 'toKiez');
});

test('Gespräch hält NPC fest und dreht ihn zum Spieler, danach geht es weiter', () => {
  const sim = makeSim(['rico']);
  const rico = sim.findAgent('rico')!;
  assert.equal(sim.startTalking('rico'), true);
  assert.equal(rico.state, 'talk');
  const ctx = farCtx({ playerX: rico.x, playerZ: rico.z + 2 });
  run(sim, 0.5, ctx);
  assert.equal(rico.state, 'talk');
  assert.equal(rico.speed, 0);
  assert.ok(Math.abs(rico.heading) < 0.2, `Blickrichtung ${rico.heading}`);
  // Selbst mit Waffe bleibt ein redender NPC stehen.
  sim.update(0.05, farCtx({ playerX: rico.x, playerZ: rico.z + 1, weaponDrawn: true }));
  assert.equal(rico.state, 'talk');
  sim.stopTalking();
  assert.notEqual(rico.state, 'talk');
  assert.equal(sim.talkingNpcId, null);
});

test('Alle 18 NPCs starten auf gültigen Positionen: 15 in der Innenstadt, 3 in den Außenbezirken', () => {
  const sim = new NpcSim(NPCS);
  assert.equal(sim.agents.length, 18);
  const outerIds = new Set(['frieda', 'hendrik', 'vince']);
  for (const agent of sim.agents) {
    assert.ok(Number.isFinite(agent.x) && Number.isFinite(agent.z));
    if (outerIds.has(agent.def.id)) {
      assert.ok(Math.abs(agent.x) <= 800 && Math.abs(agent.z) <= 800, `${agent.def.id} in der Welt`);
      assert.ok(Math.abs(agent.x) > 600 || Math.abs(agent.z) > 600, `${agent.def.id} im Außenbezirk`);
    } else {
      assert.ok(Math.abs(agent.x) < 200 && Math.abs(agent.z) < 200, `${agent.def.id} zu weit weg`);
    }
  }
});
