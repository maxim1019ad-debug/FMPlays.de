import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANIMAL_PRESETS,
  CAT_DEFS,
  DOG_DEFS,
  DOG_LEASH_LENGTH,
  EMPTY_THREATS,
  GULL_DEFS,
  PIGEON_DEFS,
  PIGEON_FLOCKS,
  RAT_DEFS,
  SEDATE_SECONDS,
  animalLimit,
  animalPresetFor,
  animalTotals,
  buildThreatCars,
  createBirdState,
  createDogState,
  createFlockState,
  createSmallAnimalState,
  flockMemberAnchor,
  isSedatingWeapon,
  raySedationIndex,
  stepDog,
  stepFlock,
  stepFlockMember,
  stepGroundBird,
  stepSmallAnimal,
  type AnimalThreats,
  type SedateTarget,
} from './animalPlan.ts';

function run<T>(steps: number, dt: number, fn: (i: number) => T): void {
  void dt;
  for (let i = 0; i < steps; i += 1) fn(i);
}

test('Tierdaten: Arten, Schwärme und Orte sind vollständig und liegen in der Stadt', () => {
  const totals = animalTotals();
  assert.ok(totals.pigeons >= 50, 'genug Tauben');
  assert.ok(totals.gulls >= 20, 'genug Möwen');
  assert.ok(totals.dogs >= 6, 'Hunde mit Besitzer');
  assert.ok(totals.cats >= 10, 'Katzen in Gassen');
  assert.ok(totals.rats >= 15, 'Ratten in dunklen Ecken/Hafen');
  assert.equal(totals.flocks, PIGEON_FLOCKS.length);
  assert.ok(PIGEON_FLOCKS.length >= 4, 'mehrere Taubenschwärme auf Plätzen');

  // Eindeutige IDs über alle Arten.
  const ids = new Set<string>();
  for (const list of [PIGEON_DEFS, GULL_DEFS, CAT_DEFS, RAT_DEFS, DOG_DEFS]) {
    for (const item of list) {
      assert.ok(!ids.has(item.id), `ID doppelt: ${item.id}`);
      ids.add(item.id);
    }
  }

  // Alle Tiere innerhalb der Stadt, nicht im Wasser (z <= 705).
  for (const b of [...PIGEON_DEFS, ...GULL_DEFS]) {
    assert.ok(Math.abs(b.x) <= 800 && b.z <= 705 && b.z >= -800, `${b.id} in der Stadt`);
  }
  for (const a of [...CAT_DEFS, ...RAT_DEFS]) {
    assert.ok(Math.abs(a.x) <= 800 && a.z <= 705 && a.z >= -800, `${a.id} in der Stadt`);
  }
  // Möwen an Strand und Hafen, Ratten am Hafen/dunkle Ecken.
  assert.ok(GULL_DEFS.some((g) => g.zone === 'beach') && GULL_DEFS.some((g) => g.zone === 'harbor'));
  assert.ok(RAT_DEFS.filter((r) => r.zone === 'harbor').length >= 6);
  assert.ok(RAT_DEFS.some((r) => r.zone === 'alley'));
  // Taubenschwärme auf Plätzen.
  for (const flock of PIGEON_FLOCKS) {
    assert.ok(flock.memberCount >= 6);
    const members = PIGEON_DEFS.filter((p) => p.flockId === flock.id);
    assert.equal(members.length, flock.memberCount, `${flock.id}: alle Mitglieder vorhanden`);
  }
  // Hunde mit Besitzer an der Leine: Routen mit mindestens 3 Punkten.
  for (const dog of DOG_DEFS) {
    assert.equal(dog.zone, 'sidewalk');
    assert.ok(dog.points.length >= 3, `${dog.id}: Route`);
  }
});

test('Grafikstufen: Niedrig weniger Tiere, Hoch mehr; harte Obergrenzen eingehalten', () => {
  const totals = animalTotals();
  const names = ['low', 'medium', 'high', 'ultra'] as const;
  let prevTotal = 0;
  let prevView = 0;
  for (const name of names) {
    const p = ANIMAL_PRESETS[name];
    const sum = p.maxPigeons + p.maxGulls + p.maxDogs + p.maxCats + p.maxRats;
    assert.ok(sum > prevTotal, `${name}: mehr Tiere als vorher`);
    assert.ok(p.viewDistance > prevView, `${name}: weitere Sicht`);
    prevTotal = sum;
    prevView = p.viewDistance;
    assert.ok(p.maxPigeons <= totals.pigeons && p.maxGulls <= totals.gulls);
    assert.ok(p.maxDogs <= totals.dogs && p.maxCats <= totals.cats && p.maxRats <= totals.rats);
    assert.equal(animalLimit(p, 'pigeon'), p.maxPigeons);
  }
  assert.equal(ANIMAL_PRESETS.low.detail, false);
  assert.equal(ANIMAL_PRESETS.high.detail, true);
  assert.equal(animalPresetFor('unbekannt'), ANIMAL_PRESETS.medium);
});

test('Taube pickt am Boden und fliegt bei Spielernähe auf, landet danach wieder', () => {
  const def = PIGEON_DEFS.find((p) => !p.flockId)!;
  let state = createBirdState(def);
  run(120, 0.05, () => {
    state = stepGroundBird(state, def, 0.05, EMPTY_THREATS);
  });
  assert.equal(state.mode, 'ground');
  assert.equal(state.y, 0);
  assert.ok(Math.hypot(state.x - def.x, state.z - def.z) <= def.radius + 0.01, 'bleibt am Platz');

  // Spieler kommt nah: Taube fliegt auf.
  const nearPlayer: AnimalThreats = { playerX: state.x + 1.5, playerZ: state.z, playerOnFoot: true, cars: [], panic: [] };
  state = stepGroundBird(state, def, 0.05, nearPlayer);
  assert.equal(state.mode, 'fly');
  assert.equal(state.didFly, true);
  assert.equal(state.scared, true);
  const awayStart = Math.hypot(state.x - nearPlayer.playerX, state.z - nearPlayer.playerZ);
  run(30, 0.05, () => {
    state = stepGroundBird(state, def, 0.05, nearPlayer);
  });
  assert.ok(state.y > 2, 'gewinnt Höhe');
  const awayEnd = Math.hypot(state.x - nearPlayer.playerX, state.z - nearPlayer.playerZ);
  assert.ok(awayEnd > awayStart, 'fliegt vom Spieler weg');

  // Nach der Fluchtzeit kommt sie zurück und landet.
  run(220, 0.05, () => {
    state = stepGroundBird(state, def, 0.05, EMPTY_THREATS);
  });
  assert.equal(state.mode, 'ground');
  assert.equal(state.y, 0);
  assert.ok(Math.hypot(state.x - def.x, state.z - def.z) <= def.radius + 0.02, 'wieder am Platz');
});

test('Möwe erschrickt vor schnellem Auto und Panikwelle, nicht vor langsamem Auto', () => {
  const def = GULL_DEFS.find((g) => g.zone === 'beach')!;
  let calm = createBirdState(def);
  const slowCar: AnimalThreats = { playerX: 9999, playerZ: 9999, playerOnFoot: false, cars: [{ x: def.x + 2, z: def.z, speed: 2 }], panic: [] };
  calm = stepGroundBird(calm, def, 0.05, slowCar);
  assert.equal(calm.mode, 'ground', 'langsames Auto schreckt nicht');

  let fast = createBirdState(def);
  const fastCar: AnimalThreats = { playerX: 9999, playerZ: 9999, playerOnFoot: false, cars: [{ x: def.x + 3, z: def.z, speed: 12 }], panic: [] };
  fast = stepGroundBird(fast, def, 0.05, fastCar);
  assert.equal(fast.mode, 'fly');
  assert.equal(fast.didFly, true);

  // Schuss/Panikwelle in Reichweite.
  let panic = createBirdState(GULL_DEFS.find((g) => g.zone === 'harbor')!);
  const harborDef = GULL_DEFS.find((g) => g.zone === 'harbor')!;
  const wave: AnimalThreats = { playerX: 9999, playerZ: 9999, playerOnFoot: false, cars: [], panic: [{ x: harborDef.x + 4, z: harborDef.z, radius: 20, strength: 1 }] };
  panic = stepGroundBird(panic, harborDef, 0.05, wave);
  assert.equal(panic.mode, 'fly');

  // buildThreatCars filtert nur schnelle, aktive Autos.
  const cars = buildThreatCars(
    [
      { x: 0, z: 0, speed: 12, active: true, state: 'drive' },
      { x: 0, z: 0, speed: 2, active: true, state: 'drive' },
      { x: 0, z: 0, speed: 20, active: false, state: 'drive' },
      { x: 0, z: 0, speed: 9, active: true, state: 'wreck' },
    ],
    { x: 5, z: 5, speed: -11 },
  );
  assert.equal(cars.length, 2);
});

test('Taubenschwarm bewegt sich gemeinsam und fliegt gemeinsam auf', () => {
  const flock = PIGEON_FLOCKS[0]!;
  const members = PIGEON_DEFS.filter((p) => p.flockId === flock.id);
  let flockState = createFlockState(flock);
  const memberStates = members.map((m) => createBirdState(m));

  const start = { cx: flockState.cx, cz: flockState.cz };
  run(60, 0.05, (i) => {
    flockState = stepFlock(flockState, flock, 0.05, EMPTY_THREATS);
    for (let k = 0; k < members.length; k += 1) memberStates[k] = stepFlockMember(memberStates[k]!, members[k]!, flockState, 0.05);
    void i;
  });
  assert.ok(Math.hypot(flockState.cx - start.cx, flockState.cz - start.cz) > 0.2, 'Schwarm wandert');
  // Boden: alle Mitglieder eng um das Schwarmzentrum (gemeinsam unterwegs).
  for (let k = 0; k < members.length; k += 1) {
    const s = memberStates[k]!;
    const anchor = flockMemberAnchor(flockState, members[k]!);
    assert.ok(Math.hypot(s.x - anchor.x, s.z - anchor.z) <= 0.45, 'Mitglied bleibt beim Schwarm');
    assert.ok(Math.hypot(s.x - flockState.cx, s.z - flockState.cz) <= flock.spread + 1, 'im Schwarmbereich');
    assert.equal(s.mode, 'ground');
  }

  // Bedrohung: ganzer Schwarm fliegt gemeinsam in dieselbe Richtung.
  const threat: AnimalThreats = { playerX: flockState.cx + 2, playerZ: flockState.cz, playerOnFoot: true, cars: [], panic: [] };
  flockState = stepFlock(flockState, flock, 0.05, threat);
  assert.equal(flockState.fleeing, true);
  assert.equal(flockState.didFlee, true);
  assert.ok(flockState.ux < -0.5, 'flieht vom Spieler weg');
  const before = { cx: flockState.cx, cz: flockState.cz };
  for (let k = 0; k < members.length; k += 1) memberStates[k] = stepFlockMember(memberStates[k]!, members[k]!, flockState, 0.05);
  let airborne = 0;
  run(20, 0.05, () => {
    flockState = stepFlock(flockState, flock, 0.05, EMPTY_THREATS);
    for (let k = 0; k < members.length; k += 1) memberStates[k] = stepFlockMember(memberStates[k]!, members[k]!, flockState, 0.05);
  });
  for (let k = 0; k < members.length; k += 1) {
    const s = memberStates[k]!;
    assert.equal(s.mode, 'fly', 'alle Mitglieder fliegen');
    assert.ok(s.scared && s.y > 2, 'alle gewinnen Höhe');
    assert.ok(Math.abs(Math.atan2(s.ux, s.uz) - Math.atan2(flockState.ux, flockState.uz)) < 1e-6);
    if (s.mode === 'fly') airborne += 1;
  }
  assert.equal(airborne, members.length, 'Schwarm fliegt geschlossen');
  assert.ok(Math.hypot(flockState.cx - before.cx, flockState.cz - before.cz) > 3, 'Schwarmzentrum fliegt weg');

  // Nach der Fluchtzeit landet der Schwarm wieder.
  run(200, 0.05, () => {
    flockState = stepFlock(flockState, flock, 0.05, EMPTY_THREATS);
    for (let k = 0; k < members.length; k += 1) memberStates[k] = stepFlockMember(memberStates[k]!, members[k]!, flockState, 0.05);
  });
  assert.equal(flockState.fleeing, false);
  for (const s of memberStates) {
    assert.equal(s.mode, 'ground');
    assert.equal(s.y, 0);
  }
});

test('Katze und Ratte laufen bei Spielernähe weg und kommen zurück', () => {
  for (const def of [CAT_DEFS[0]!, RAT_DEFS[0]!]) {
    let state = createSmallAnimalState(def);
    run(40, 0.05, () => {
      state = stepSmallAnimal(state, def, 0.05, EMPTY_THREATS);
    });
    assert.equal(state.mode, 'roam');
    assert.ok(Math.hypot(state.x - def.x, state.z - def.z) <= def.roamRadius + 1.2);

    const threat: AnimalThreats = { playerX: state.x + 1, playerZ: state.z, playerOnFoot: true, cars: [], panic: [] };
    state = stepSmallAnimal(state, def, 0.05, threat);
    assert.equal(state.mode, 'flee');
    assert.equal(state.didFlee, true);
    const startDist = Math.hypot(state.x - threat.playerX, state.z - threat.playerZ);
    run(20, 0.05, () => {
      state = stepSmallAnimal(state, def, 0.05, threat);
    });
    const endDist = Math.hypot(state.x - threat.playerX, state.z - threat.playerZ);
    assert.ok(endDist > startDist + 2, `${def.id}: läuft weg`);
    assert.ok(Math.hypot(state.x - def.x, state.z - def.z) <= def.fleeDistance + 1, 'nicht unendlich weit');

    // Wird nicht verfolgt: beruhigt sich und kehrt zurück.
    run(320, 0.05, () => {
      state = stepSmallAnimal(state, def, 0.05, EMPTY_THREATS);
    });
    assert.equal(state.mode, 'roam');
    assert.ok(Math.hypot(state.x - def.x, state.z - def.z) <= def.roamRadius + 1.2, 'wieder am Platz');
  }
});

test('Hund mit Besitzer an der Leine: bleibt in Leinenlänge, erschrickt, wartet betäubt', () => {
  const def = DOG_DEFS[0]!;
  let state = createDogState(def);
  run(200, 0.05, (i) => {
    const threats: AnimalThreats = i === 80 ? { playerX: state.dogX + 1, playerZ: state.dogZ, playerOnFoot: true, cars: [], panic: [] } : EMPTY_THREATS;
    state = stepDog(state, def, 0.05, threats);
    const leash = Math.hypot(state.dogX - state.ownerX, state.dogZ - state.ownerZ);
    assert.ok(leash > 0.2 && leash <= DOG_LEASH_LENGTH, `Leine bleibt gespannt (${leash.toFixed(2)} m)`);
  });
  assert.ok(state.dist > 5, 'Besitzer und Hund laufen die Route');
  assert.ok(state.scaredTimer >= 0);
  // Der Spieler nahe am Hund erschreckt ihn (didStartle einmalig).
  const startled = stepDog({ ...state, scaredTimer: 0, dist: 0, ownerX: def.points[0]!.x, ownerZ: def.points[0]!.z, dogX: def.points[0]!.x, dogZ: def.points[0]!.z }, def, 0.05, {
    playerX: def.points[0]!.x + 1,
    playerZ: def.points[0]!.z,
    playerOnFoot: true,
    cars: [],
    panic: [],
  });
  assert.equal(startled.didStartle, true);
  assert.ok(startled.scaredTimer > 0);

  // Betäubt: Hund liegt still, Besitzer wartet, nach Ablauf geht es weiter.
  let sedated: ReturnType<typeof createDogState> = { ...startled, sedatedTimer: 0.4 };
  const ownerX = sedated.ownerX;
  const dogX = sedated.dogX;
  run(3, 0.05, () => {
    sedated = stepDog(sedated, def, 0.05, EMPTY_THREATS);
  });
  assert.ok(sedated.sedatedTimer > 0);
  assert.equal(sedated.ownerX, ownerX, 'Besitzer wartet');
  assert.equal(sedated.dogX, dogX, 'Hund bleibt liegen');
  run(10, 0.05, () => {
    sedated = stepDog(sedated, def, 0.05, EMPTY_THREATS);
  });
  assert.equal(sedated.sedatedTimer, 0);
  assert.notEqual(sedated.ownerX, ownerX, 'geht danach weiter');
});

test('Betäubung: nur Schusswaffen, nur das nächste Tier im Strahl, nie tödlich', () => {
  assert.equal(isSedatingWeapon('pistol'), true);
  assert.equal(isSedatingWeapon('rifle'), true);
  assert.equal(isSedatingWeapon('fists'), false);
  assert.equal(isSedatingWeapon('bat'), false);

  const origin = { x: 0, y: 0.3, z: 0 };
  const dir = { x: 1, y: 0, z: 0 };
  const targets: SedateTarget[] = [
    { x: 4, y: 0.2, z: 3, radius: 0.4, active: true, sedated: false }, // daneben
    { x: 12, y: 0.2, z: 0.1, radius: 0.4, active: true, sedated: false }, // dahinter
    { x: 6, y: 0.2, z: 0, radius: 0.4, active: true, sedated: false }, // näher
    { x: 3, y: 0.2, z: 0, radius: 0.4, active: false, sedated: false }, // nicht aktiv
    { x: 2, y: 0.2, z: 0, radius: 0.4, active: true, sedated: true }, // schon betäubt
  ];
  const hit = raySedationIndex(origin, dir, targets);
  assert.equal(hit, 2, 'nächstes aktives, nicht betäubtes Tier im Strahl');

  // Daneben: kein Treffer.
  assert.equal(raySedationIndex(origin, { x: 1, y: 0, z: 0 }, [targets[0]!]), -1);
  // Zu weit weg.
  assert.equal(raySedationIndex(origin, dir, [{ x: 80, y: 0.2, z: 0, radius: 0.4, active: true, sedated: false }]), -1);

  // Betäubtes Tier bleibt erhalten und wacht nach SEDATE_SECONDS wieder auf (kein Blut, kein Entfernen).
  assert.ok(SEDATE_SECONDS >= 5 && SEDATE_SECONDS <= 15);
  const def = PIGEON_DEFS.find((p) => !p.flockId)!;
  let state = { ...createBirdState(def), sedatedTimer: SEDATE_SECONDS };
  let fell = false;
  run(40, 0.05, () => {
    const next = stepGroundBird(state, def, 0.05, EMPTY_THREATS);
    if (next.mode === 'ground' && next.y === 0 && !next.scared) fell = true;
    state = next;
  });
  assert.ok(fell, 'betäubt am Boden');
  assert.ok(state.sedatedTimer > 0);
  run(240, 0.05, () => {
    state = stepGroundBird(state, def, 0.05, EMPTY_THREATS);
  });
  assert.equal(state.sedatedTimer, 0, 'wacht wieder auf');
  assert.equal(state.mode, 'ground');
});
