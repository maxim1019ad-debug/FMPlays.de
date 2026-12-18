import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import { SAVE_KEY, SaveManager, createDefaultSave, type StorageLike } from '../save/SaveManager.ts';
import { PlayerController } from './PlayerController.ts';
import { PLAYER_TUNING } from './playerConfig.ts';
import {
  RagdollMotion,
  applyArmorFirst,
  bustedFineFor,
  canDeployParachute,
  fallDamageFor,
  regenerateHealth,
  updateOxygen,
  useMedkit,
  wastedCashLoss,
} from './Survival.ts';

const IDLE = { moveX: 0, moveZ: 0, sprint: false, jumpPressed: false, crouchHeld: false, aimHeld: false };

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function makeController(overrides: Partial<ConstructorParameters<typeof PlayerController>[0]> = {}): PlayerController {
  return new PlayerController({
    bus: null,
    colliders: [],
    spawn: { x: 0, y: 0, z: 0, yaw: 0 },
    ...overrides,
  });
}

test('HP/Ruestung: Ruestung faengt Schaden zuerst ab, Rest trifft Leben', () => {
  const first = applyArmorFirst(100, 30, 50);
  assert.equal(first.armor, 0);
  assert.equal(first.health, 80);
  assert.equal(first.armorLost, 30);
  assert.equal(first.healthLost, 20);
  // Ohne Ruestung geht alles aufs Leben, Leben faellt nicht unter 0.
  const second = applyArmorFirst(10, 0, 99);
  assert.equal(second.health, 0);
  assert.equal(second.healthLost, 10);
  // Ungueltiger Schaden aendert nichts.
  assert.deepEqual(applyArmorFirst(50, 20, Number.NaN), { health: 50, armor: 20, healthLost: 0, armorLost: 0 });
});

test('Regeneration: langsam, erst nach Ruhezeit und nur bis zum Teil-Limit', () => {
  const cfg = { cap: PLAYER_TUNING.regenCap, rate: PLAYER_TUNING.regenRate, delay: PLAYER_TUNING.regenDelay };
  assert.equal(regenerateHealth(30, 0.5, 0.05, cfg), 30, 'vor der Ruhezeit heilt nichts');
  let hp = 30;
  for (let i = 0; i < 240; i += 1) hp = regenerateHealth(hp, 10, 0.05, cfg);
  assert.ok(Math.abs(hp - PLAYER_TUNING.regenCap) < 0.001, `Regeneration stoppt am Teil-Limit (hp=${hp})`);
  assert.equal(regenerateHealth(80, 100, 0.05, cfg), 80, 'oberhalb des Limits heilt nichts von allein');
});

test('Medkits: Inventar zaehlt, heilt nur bei Bedarf und ist begrenzt', () => {
  const heal = useMedkit(30, 2, 100, PLAYER_TUNING.medkitHeal);
  assert.equal(heal.used, true);
  assert.equal(heal.health, 30 + PLAYER_TUNING.medkitHeal);
  assert.equal(heal.medkits, 1);
  // Bei vollem Leben wird kein Medkit verbraucht.
  const full = useMedkit(100, 2, 100, PLAYER_TUNING.medkitHeal);
  assert.equal(full.used, false);
  assert.equal(full.medkits, 2);
  // Ohne Medkits kein Heilen.
  assert.equal(useMedkit(20, 0, 100, PLAYER_TUNING.medkitHeal).used, false);

  const controller = makeController();
  assert.equal(controller.addMedkit(1), true);
  assert.equal(controller.medkits, 1);
  controller.health = 20;
  assert.equal(controller.useMedkit(), true);
  assert.equal(controller.health, 20 + PLAYER_TUNING.medkitHeal);
  assert.equal(controller.medkits, 0);
  // Inventar-Grenze.
  for (let i = 0; i < 20; i += 1) controller.addMedkit(1);
  assert.equal(controller.medkits, PLAYER_TUNING.maxMedkits);
  assert.equal(controller.addMedkit(1), false);
});

test('Sturzschaden und Sauerstoff: Fallhoehe und Ertrinken', () => {
  assert.equal(fallDamageFor(3, PLAYER_TUNING.fallSafeHeight, PLAYER_TUNING.fallDamagePerMeter, 120), 0);
  const dmg = fallDamageFor(10, PLAYER_TUNING.fallSafeHeight, PLAYER_TUNING.fallDamagePerMeter, 120);
  assert.ok(dmg > 0 && dmg <= 120);
  assert.equal(fallDamageFor(999, PLAYER_TUNING.fallSafeHeight, PLAYER_TUNING.fallDamagePerMeter, 120), 120);

  const cfg = {
    max: PLAYER_TUNING.maxOxygen,
    drain: PLAYER_TUNING.oxygenDrain,
    regen: PLAYER_TUNING.oxygenRegen,
    drownRate: PLAYER_TUNING.drownDamagePerSec,
  };
  let ox = 100;
  for (let i = 0; i < 20; i += 1) ox = updateOxygen(ox, true, 0.5, cfg).oxygen;
  assert.ok(ox < 100, 'Sauerstoff sinkt unter Wasser');
  assert.equal(updateOxygen(10, true, 2, cfg).damage, 0, 'solange Luft da ist, kein Schaden');
  assert.ok(updateOxygen(0, true, 0.5, cfg).damage > 0, 'ohne Sauerstoff entsteht Schaden');
  assert.equal(updateOxygen(40, false, 1, cfg).oxygen > 40, true, 'an der Luft fuellt sich Sauerstoff auf');
  // Controller-Schwimmen/Tauchen (Sauerstoff, Ertrinken) testet water.test.ts.
});

test('Fallschirm: Mindesthoehe, langsamer Sinkflug, Lenken und sichere Landung', () => {
  const low = canDeployParachute({
    grounded: false,
    dead: false,
    deployed: false,
    heightAboveGround: 3,
    vy: -5,
    minHeight: PLAYER_TUNING.parachuteMinHeight,
    maxVy: PLAYER_TUNING.parachuteDeployMaxVy,
  });
  assert.equal(low, false, 'unter Mindesthoehe nicht oeffnen');
  const ok = canDeployParachute({
    grounded: false,
    dead: false,
    deployed: false,
    heightAboveGround: 30,
    vy: -6,
    minHeight: PLAYER_TUNING.parachuteMinHeight,
    maxVy: PLAYER_TUNING.parachuteDeployMaxVy,
  });
  assert.equal(ok, true);
  assert.equal(
    canDeployParachute({
      grounded: true,
      dead: false,
      deployed: false,
      heightAboveGround: 30,
      vy: -6,
      minHeight: PLAYER_TUNING.parachuteMinHeight,
      maxVy: PLAYER_TUNING.parachuteDeployMaxVy,
    }),
    false,
    'am Boden nicht oeffnen',
  );

  const controller = makeController({ groundHeight: () => 0 });
  controller.launchAirborne(0, 30, 0, 0);
  for (let i = 0; i < 10; i += 1) controller.update(0.05, IDLE, 0);
  assert.equal(controller.grounded, false);
  // Zu spaet (schon fast am Boden) nicht mehr oeffnen? Hier ist genug Hoehe da.
  assert.equal(controller.tryDeployParachute(0), true);
  assert.equal(controller.parachuteDeployed, true);

  // Sinkflug ist langsam (max. etwa Fallschirm-Sinkgeschwindigkeit).
  let maxSink = 0;
  const steer = { ...IDLE, moveZ: 1 };
  for (let i = 0; i < 200 && !controller.grounded; i += 1) {
    controller.update(0.05, steer, 0);
    maxSink = Math.max(maxSink, -controller.velocity.y);
  }
  assert.ok(maxSink <= PLAYER_TUNING.parachuteDescentSpeed + 0.6, `Sinkflug bleibt langsam (${maxSink})`);
  assert.equal(controller.grounded, true, 'Spieler landet');
  assert.equal(controller.parachuteDeployed, false, 'Schirm schliesst bei der Landung');
  assert.equal(controller.health, PLAYER_TUNING.maxHealth, 'Landung mit Schirm ist sicher');
  assert.ok(controller.position.z > 1, 'Spieler kann mit dem Schirm lenken');

  // Ohne Schirm aus grosser Hoehe: Sturzschaden (aus 9 m, nicht toedlich).
  const faller = makeController({ groundHeight: () => 0 });
  faller.launchAirborne(0, 9, 0, 0);
  for (let i = 0; i < 120 && !faller.grounded && !faller.dead; i += 1) faller.update(0.05, IDLE, 0);
  assert.equal(faller.grounded, true);
  assert.ok(faller.health < PLAYER_TUNING.maxHealth, 'harter Sturz verursacht Schaden');
  assert.ok(faller.health > 0, 'Sturz aus 9 m ist nicht toedlich');
  // Unter Mindesthoehe laesst sich der Schirm nicht oeffnen.
  const jumper = makeController({ groundHeight: () => 0 });
  jumper.launchAirborne(0, 3, 0, 0);
  jumper.update(0.05, IDLE, 0);
  assert.equal(jumper.tryDeployParachute(0), false);
});

test('Wasted: Tod zeigt Wasted, Geldverlust und Respawn im Krankenhaus', () => {
  assert.equal(wastedCashLoss(500, 0.1), 50);
  assert.equal(wastedCashLoss(0, 0.1), 0);
  assert.equal(wastedCashLoss(-10, 0.1), 0);

  const bus = new EventBus<WebGtaEvents>();
  const outcomes: WebGtaEvents['onWantedOutcome'][] = [];
  const respawns: WebGtaEvents['onPlayerRespawn'][] = [];
  bus.on('onWantedOutcome', (event) => outcomes.push(event));
  bus.on('onPlayerRespawn', (event) => respawns.push(event));
  const controller = makeController({
    bus,
    respawnSpot: (reason) => (reason === 'hospital' ? { x: 12, y: 0, z: -7 } : null),
  });
  controller.cash = 500;
  controller.applyDamage(500, 'test');
  assert.equal(controller.dead, true);
  assert.equal(controller.health, 0);
  assert.equal(controller.cash, 450, '10 % Bargeld gehen verloren');
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0]!.outcome, 'wasted');
  assert.equal(outcomes[0]!.fine, 50);

  // Respawn-Timer laeuft ab → Krankenhaus.
  for (let i = 0; i < 80; i += 1) controller.update(0.05, IDLE, 0);
  assert.equal(controller.dead, false);
  assert.equal(controller.health, 100);
  assert.equal(controller.position.x, 12);
  assert.equal(controller.position.z, -7);
  assert.equal(respawns.length, 1);
  assert.equal(respawns[0]!.reason, 'hospital');
});

test('Busted: Strafe und Spielstand zaehlt Busted/Wasted', () => {
  assert.equal(bustedFineFor(0), 100);
  assert.equal(bustedFineFor(3), 300);
  assert.equal(bustedFineFor(5), 500);

  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, browserTimer: false });
  const bus = new EventBus<WebGtaEvents>();
  const off = save.attachToBus(bus);
  bus.emit('onWantedOutcome', { outcome: 'busted', position: { x: 0, y: 0, z: 0 }, fine: 200 });
  bus.emit('onWantedOutcome', { outcome: 'wasted', position: { x: 0, y: 0, z: 0 }, fine: 50 });
  assert.equal(save.state.stats.bustedCount, 1);
  assert.equal(save.state.stats.wastedCount, 1);
  off();
});

test('Ragdoll: taumelt, faellt auf den Boden und steht wieder auf', () => {
  const rag = new RagdollMotion();
  assert.equal(rag.active, false);
  assert.equal(rag.snapshot.weight, 0);
  rag.trigger(1, 1, 0);
  assert.equal(rag.active, true);
  assert.equal(rag.tumbling, true);
  let minY = Infinity;
  let maxWeight = 0;
  for (let i = 0; i < 20; i += 1) {
    rag.update(0.05);
    const snap = rag.snapshot;
    minY = Math.min(minY, snap.offsetY);
    maxWeight = Math.max(maxWeight, snap.weight);
    assert.equal(snap.weight >= 0 && snap.weight <= 1, true);
  }
  assert.ok(minY >= 0.1, 'Koerper faellt nicht durch den Boden');
  assert.ok(maxWeight > 0.9);
  // Nach genuegend Zeit ist der Taumel vorbei und der Koerper steht wieder gerade.
  for (let i = 0; i < 60; i += 1) rag.update(0.05);
  assert.equal(rag.active, false);
  assert.equal(rag.tumbling, false);
  assert.equal(rag.snapshot.offsetY, 0);
  assert.equal(rag.snapshot.weight, 0);
});

test('Spielstand: nebelhafen.save.v1 laedt weiter, medkits additiv und begrenzt', () => {
  const storage = new MemoryStorage();
  storage.setItem(
    SAVE_KEY,
    JSON.stringify({
      version: 1,
      player: { x: 10, y: 0, z: -5, heading: 1, health: 80, armor: 20, cash: 1234, stamina: 70 },
      weapons: { active: 'pistol', owned: ['fists', 'pistol'], slots: {} },
      wanted: { level: 0, heat: 0, inPursuit: false },
    }),
  );
  const old = new SaveManager({ storage, browserTimer: false });
  assert.equal(old.status, 'ok');
  assert.equal(old.state.player.medkits, 0, 'alte Spielstaende haben 0 Medkits');
  assert.equal(old.state.player.cash, 1234);

  const fresh = createDefaultSave(1000);
  assert.equal(fresh.player.medkits, 0);
  fresh.player.medkits = 3;
  storage.setItem(SAVE_KEY, JSON.stringify(fresh));
  const loaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.state.player.medkits, 3);

  loaded.updatePlayer({ medkits: 99 });
  assert.equal(loaded.state.player.medkits, 9, 'Medkit-Anzahl wird begrenzt');
  loaded.save('manual');
  const raw = JSON.parse(storage.getItem(SAVE_KEY) ?? '{}') as { player?: { medkits?: number } };
  assert.equal(raw.player?.medkits, 9);
});
