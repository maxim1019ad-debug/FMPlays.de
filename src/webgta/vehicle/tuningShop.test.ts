import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, SAVE_KEY, type StorageLike } from '../save/SaveManager.ts';
import {
  EXHAUST_STAGES,
  GEARBOX_STAGES,
  MAX_TOTAL_ACCEL_MUL,
  MAX_TOTAL_BRAKE_MUL,
  MAX_TOTAL_GRIP_MUL,
  MAX_TOTAL_STEER_MUL,
  MAX_TOTAL_TOP_SPEED_KMH,
  SPOILERS,
  SUSPENSION_STAGES,
  UNDERGLOWS,
  VEHICLE_OFFERS,
  computePerformance,
  defaultTuning,
  describeTuning,
} from './tuning.ts';
import { IDLE_INPUT, VehiclePhysics } from './VehiclePhysics.ts';
import { getVehicleSpec } from './vehicleData.ts';
import { evaluateWorkshopAction, getWorkshopActions, type WorkshopContext } from '../gameplay/workshopData.ts';
import { TRAFFIC_CAR_KINDS, TRAFFIC_CAR_SPECS, TRAFFIC_CAR_WEIGHTS } from '../traffic/trafficTypes.ts';
import { profileForTrafficKind } from './vehicleClasses.ts';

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

function ctx(overrides: Partial<WorkshopContext> = {}): WorkshopContext {
  return {
    cash: 5000,
    vehicle: {
      specId: 'kestrel240',
      name: 'Kestrel 240',
      health: 100,
      maxHealth: 100,
      color: 0x2f6f7a,
      tuning: defaultTuning(),
    },
    ownedVehicles: ['kestrel240'],
    currentSpecId: 'kestrel240',
    wantedHeat: 0,
    ...overrides,
  };
}

test('Leistungstuning v3.9: Auspuff, Getriebe und Fahrwerk wirken und sind gedeckelt', () => {
  const spec = getVehicleSpec('kestrel240');
  const stock = computePerformance(defaultTuning(), spec.maxSpeed);
  assert.equal(stock.shiftTimeMul, 1);
  assert.equal(stock.bodyRollMul, 1);

  // Auspuff: drei Stufen, steigende Preise, mehr Antritt und Spitze.
  assert.equal(EXHAUST_STAGES.length, 3);
  assert.ok(EXHAUST_STAGES[1]!.price > 0 && EXHAUST_STAGES[2]!.price > EXHAUST_STAGES[1]!.price);
  const exhaust2 = computePerformance({ ...defaultTuning(), exhaust: 2 }, spec.maxSpeed);
  assert.ok(exhaust2.accelMul > stock.accelMul);
  assert.ok(exhaust2.topSpeedMul > stock.topSpeedMul);

  // Getriebe: kürzere Schaltpausen und mehr Antritt.
  assert.equal(GEARBOX_STAGES.length, 3);
  assert.ok(GEARBOX_STAGES[2]!.shiftTimeMul < GEARBOX_STAGES[1]!.shiftTimeMul);
  const gear2 = computePerformance({ ...defaultTuning(), gearbox: 2 }, spec.maxSpeed);
  assert.ok(gear2.shiftTimeMul < 0.6);
  assert.ok(gear2.accelMul > 1.04);

  // Fahrwerk: Bremsen, Lenkung, Grip und weniger Wanken.
  assert.equal(SUSPENSION_STAGES.length, 3);
  const susp2 = computePerformance({ ...defaultTuning(), suspension: 2 }, spec.maxSpeed);
  assert.ok(susp2.brakeMul > stock.brakeMul);
  assert.ok(susp2.steerMul > stock.steerMul);
  assert.ok(susp2.gripMul > stock.gripMul);
  assert.ok(susp2.bodyRollMul < 0.7);

  // Maximalwerte: alles auf Maximalstufe bleibt unter den Deckeln (+25–35 % Leistung).
  const maxed = computePerformance(
    {
      ...defaultTuning(),
      engine: 3,
      exhaust: 2,
      gearbox: 2,
      suspension: 2,
      brakes: 2,
      tires: 'sport',
      rimSize: 2,
    },
    spec.maxSpeed,
  );
  assert.ok(maxed.accelMul <= MAX_TOTAL_ACCEL_MUL + 1e-9);
  assert.ok(maxed.accelMul >= 1.25 && maxed.accelMul <= 1.35);
  assert.ok(maxed.gripMul <= MAX_TOTAL_GRIP_MUL + 1e-9);
  assert.ok(maxed.brakeMul <= MAX_TOTAL_BRAKE_MUL + 1e-9);
  assert.ok(maxed.steerMul <= MAX_TOTAL_STEER_MUL + 1e-9);
  const realTopSeries = spec.maxSpeed * 1.16;
  const realTopMaxed = spec.maxSpeed * 1.16 * maxed.topSpeedMul;
  assert.ok(realTopMaxed - realTopSeries <= MAX_TOTAL_TOP_SPEED_KMH / 3.6 + 0.05);
});

test('Physik v3.9: Getriebe verkürzt Schaltpausen, Fahrwerk bremst kürzer', () => {
  const spec = getVehicleSpec('kestrel240');
  const run = (tuning: ReturnType<typeof defaultTuning>, seconds: number) => {
    const p = new VehiclePhysics(spec);
    p.performance = computePerformance(tuning, spec.maxSpeed);
    p.reset(0, 0, 0);
    let top = 0;
    for (let i = 0; i < seconds * 60; i += 1) {
      p.step(1 / 60, { ...IDLE_INPUT, throttle: 1 }, []);
      top = Math.max(top, p.speed);
    }
    return { top, speed: p.speed };
  };
  const stock3 = run(defaultTuning(), 3);
  const tuned3 = run({ ...defaultTuning(), gearbox: 2, exhaust: 2 }, 3);
  assert.ok(tuned3.speed > stock3.speed * 1.03, `Getriebe/Auspuff: ${tuned3.speed} vs ${stock3.speed}`);

  const brakeDist = (tuning: ReturnType<typeof defaultTuning>) => {
    const p = new VehiclePhysics(spec);
    p.performance = computePerformance(tuning, spec.maxSpeed);
    p.reset(0, 0, 0);
    p.vz = 25;
    let dist = 0;
    for (let i = 0; i < 600; i += 1) {
      p.step(1 / 60, { ...IDLE_INPUT, brake: 1 }, []);
      dist += p.speed / 60;
      if (p.speed < 0.5) break;
    }
    return dist;
  };
  const stockBrake = brakeDist(defaultTuning());
  const suspBrake = brakeDist({ ...defaultTuning(), suspension: 2, brakes: 2 });
  assert.ok(suspBrake < stockBrake * 0.82, `Bremsweg: ${suspBrake} vs ${stockBrake}`);
});

test('Nitro: Boost beschleunigt, Vorrat leert sich, Cooldown sperrt kurz', () => {
  const spec = getVehicleSpec('viperaRS');
  const p = new VehiclePhysics(spec);
  p.performance = computePerformance({ ...defaultTuning(), turbo: 2 }, spec.maxSpeed);
  p.reset(0, 0, 0);
  // Erst normal beschleunigen, dann Nitro zünden.
  for (let i = 0; i < 120; i += 1) p.step(1 / 60, { ...IDLE_INPUT, throttle: 1 }, []);
  const before = p.speed;
  let activeFrames = 0;
  for (let i = 0; i < 60; i += 1) {
    p.step(1 / 60, { ...IDLE_INPUT, throttle: 1, nitro: true }, []);
    if (p.nitroActive) activeFrames += 1;
  }
  assert.ok(activeFrames > 30, `Nitro aktiv in ${activeFrames} Frames`);
  assert.ok(p.speed > before + 3, `Nitro-Schub: ${p.speed} vs ${before}`);
  assert.ok(p.nitro < 1, 'Nitro-Vorrat muss sinken');

  // Vorrat leer saugen, dann weiter Nitro drücken → Cooldown verhindert sofortiges Wiederzünden.
  p.nitro = 0.03;
  for (let i = 0; i < 120; i += 1) {
    p.step(1 / 60, { ...IDLE_INPUT, throttle: 1, nitro: true }, []);
    if (!p.nitroActive) break;
  }
  assert.equal(p.nitroActive, false);
  assert.ok(p.nitro <= 0.02);
  p.step(1 / 60, { ...IDLE_INPUT, throttle: 1, nitro: true }, []);
  assert.equal(p.nitroActive, false, 'Cooldown muss Nitro kurz sperren');

  // Rollen ohne Nitro lädt wieder auf.
  const low = p.nitro;
  for (let i = 0; i < 120; i += 1) p.step(1 / 60, { ...IDLE_INPUT, throttle: 0.4 }, []);
  assert.ok(p.nitro > low, 'Nitro lädt sich wieder auf');
});

test('Werkstatt v3.9: neue Kategorien, Preise und Grenzen', () => {
  assert.equal(SPOILERS.length, 3);
  assert.equal(UNDERGLOWS.length, 7);
  const base = ctx();
  const ids = (category: Parameters<typeof getWorkshopActions>[0]) =>
    getWorkshopActions(category, base).map((a) => a.id);
  assert.deepEqual(ids('exhaust'), ['exhaust:0', 'exhaust:1', 'exhaust:2']);
  assert.deepEqual(ids('gearbox'), ['gearbox:0', 'gearbox:1', 'gearbox:2']);
  assert.deepEqual(ids('suspension'), ['suspension:0', 'suspension:1', 'suspension:2']);
  assert.ok(ids('rims').includes('rimStyle:mesh') && ids('rims').includes('rimSize:2'));
  assert.ok(ids('spoiler').includes('spoiler:gt'));
  assert.ok(ids('skirts').includes('skirts:sport'));
  assert.ok(ids('scoop').includes('scoop:roof') && ids('scoop').includes('scoop:hood'));
  assert.ok(ids('underglow').includes('underglow:cyan'));
  assert.ok(ids('exhaustTip').includes('exhaustTip:quad'));
  assert.ok(ids('decals').includes('decal:stripes'));
  assert.ok(ids('interior').includes('interior:race'));
  // Zweifarben-Lack im Lack-Reiter.
  assert.ok(ids('paint').includes('accent:off'));
  assert.ok(ids('paint').filter((id) => id.startsWith('accent:') && id !== 'accent:off').length >= 16);

  // Kauf zieht Geld ab und setzt das Tuning; Rückschritt und zu wenig Geld werden abgelehnt.
  const exhaust2 = evaluateWorkshopAction('exhaust', 'exhaust:2', base);
  assert.ok(exhaust2.ok);
  if (exhaust2.ok) {
    assert.equal(exhaust2.effect.cashDelta, -520);
    assert.equal(exhaust2.effect.tuning?.exhaust, 2);
  }
  const exhaust1 = evaluateWorkshopAction('exhaust', 'exhaust:1', ctx({
    vehicle: { ...base.vehicle!, tuning: { ...defaultTuning(), exhaust: 2 } },
  }));
  assert.equal(exhaust1.ok, false);
  const poor = ctx({ cash: 10 });
  assert.equal(evaluateWorkshopAction('gearbox', 'gearbox:1', poor).ok, false);

  for (const [category, id, cost] of [
    ['spoiler', 'spoiler:gt', -380],
    ['skirts', 'skirts:sport', -220],
    ['scoop', 'scoop:roof', -190],
    ['underglow', 'underglow:pink', -170],
    ['exhaustTip', 'exhaustTip:quad', -280],
    ['decals', 'decal:stripes', -150],
    ['interior', 'interior:race', -300],
    ['rims', 'rimStyle:mesh', -320],
    ['rims', 'rimSize:2', -320],
    ['suspension', 'suspension:2', -600],
  ] as const) {
    const res = evaluateWorkshopAction(category, id, base);
    assert.ok(res.ok, `${category}/${id}`);
    if (res.ok) assert.equal(res.effect.cashDelta, cost, `${category}/${id}`);
  }

  // Zweitfarbe setzen und entfernen.
  const accent = evaluateWorkshopAction('paint', `accent:${0xd7263d}`, base);
  assert.ok(accent.ok);
  if (accent.ok) assert.equal(accent.effect.tuning?.accentColor, 0xd7263d);
  const withAccent = ctx({
    vehicle: { ...base.vehicle!, tuning: { ...defaultTuning(), accentColor: 0xd7263d } },
  });
  const off = evaluateWorkshopAction('paint', 'accent:off', withAccent);
  assert.ok(off.ok);
  if (off.ok) assert.equal(off.effect.tuning?.accentColor, null);
});

test('Optik-Speicherung: neues Tuning überlebt Speichern/Laden, alte Saves bekommen Serie', () => {
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.updatePlayer({ cash: 9000 });
  save.addOwnedVehicle('piratGT');
  const tuning = {
    ...defaultTuning(),
    spoiler: 'gt' as const,
    skirts: 'sport' as const,
    scoop: 'hood' as const,
    underglow: 'cyan' as const,
    exhaustTip: 'quad' as const,
    decal: 'stripes' as const,
    accentColor: 0xd7263d,
    rimStyle: 'mesh' as const,
    rimSize: 2,
    exhaust: 2,
    gearbox: 1,
    suspension: 2,
    interior: 'race' as const,
  };
  save.setVehicleTuning('piratGT', tuning);
  assert.equal(save.save('manual'), true);

  const loaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(loaded.status, 'ok');
  assert.ok(loaded.state.garage.owned.includes('piratGT'));
  assert.deepEqual(loaded.state.garage.tuning.piratGT, tuning);

  // Altes Save ohne die neuen Felder: Standardwerte, nichts bricht.
  const raw = JSON.parse(storage.getItem(SAVE_KEY)!) as Record<string, unknown>;
  const garage = raw.garage as { tuning: Record<string, unknown> };
  garage.tuning.kestrel240 = { engine: 2, color: 0x123456 };
  storage.setItem(SAVE_KEY, JSON.stringify(raw));
  const old = new SaveManager({ storage, now: () => 3000, browserTimer: false });
  assert.equal(old.status, 'ok');
  const migrated = old.state.garage.tuning.kestrel240!;
  assert.equal(migrated.engine, 2);
  assert.equal(migrated.spoiler, 'none');
  assert.equal(migrated.underglow, 'off');
  assert.equal(migrated.rimStyle, 'stock');
  assert.equal(migrated.accentColor, null);
  assert.equal(migrated.interior, 'stock');
  // describeTuning nennt die neuen Teile.
  const text = describeTuning(tuning);
  assert.match(text, /GT-Flügel/);
  assert.match(text, /Unterbodenlicht|Neon/);
  assert.match(text, /Carbon|Rennstreifen/);
});

test('Neue Fahrzeuge v3.9: kaufbar, im Verkehr, mit Profil und gültiger Beschreibung', () => {
  const newIds = ['piratGT', 'ranger250', 'kurier300', 'cityliner', 'hornet750'];
  for (const id of newIds) {
    const spec = getVehicleSpec(id);
    assert.equal(spec.glb, '', `${id} soll reine Code-Geometrie sein`);
    assert.ok(spec.maxSpeed > 10 && spec.mass > 100, `${id} Werte`);
    const offer = VEHICLE_OFFERS.find((o) => o.specId === id);
    assert.ok(offer && offer.price > 0, `${id} fehlt im Autohaus`);
    assert.ok(profileForTrafficKind(id === 'hornet750' ? 'delivery' : 'coupe').id.length > 0);
  }
  assert.equal(getVehicleSpec('hornet750').category, 'bike');
  assert.equal(getVehicleSpec('cityliner').category, 'bus');
  assert.equal(getVehicleSpec('kurier300').classId, 'van');
  assert.equal(profileForTrafficKind('coupe').id, 'sport');
  assert.equal(profileForTrafficKind('minibus').id, 'bus');
  assert.equal(profileForTrafficKind('delivery').id, 'van');

  // Verkehr: neue Arten vorhanden, Gewichte passen zur Artenliste und summieren auf 1.
  for (const kind of ['coupe', 'minibus', 'delivery'] as const) {
    assert.ok(TRAFFIC_CAR_KINDS.includes(kind), `${kind} fehlt im Verkehr`);
    assert.ok(TRAFFIC_CAR_SPECS[kind].colors.length >= 3);
  }
  assert.equal(TRAFFIC_CAR_WEIGHTS.length, TRAFFIC_CAR_KINDS.length);
  const sum = TRAFFIC_CAR_WEIGHTS.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 0.001, `Summe ${sum}`);
  assert.ok(TRAFFIC_CAR_KINDS.length >= 16);
});

test('Fahrverhalten neuer Fahrzeuge: alle fahren los und bremsen', () => {
  for (const id of ['piratGT', 'ranger250', 'kurier300', 'cityliner', 'hornet750']) {
    const spec = getVehicleSpec(id);
    const p = new VehiclePhysics(spec);
    p.reset(0, 0, 0);
    for (let i = 0; i < 120; i += 1) p.step(1 / 60, { ...IDLE_INPUT, throttle: 1 }, []);
    assert.ok(p.speed > 5, `${id} fährt nicht: ${p.speed}`);
    const speedBefore = p.speed;
    for (let i = 0; i < 120; i += 1) p.step(1 / 60, { ...IDLE_INPUT, brake: 1 }, []);
    assert.ok(p.speed < speedBefore * 0.6, `${id} bremst nicht: ${p.speed}`);
  }
});
