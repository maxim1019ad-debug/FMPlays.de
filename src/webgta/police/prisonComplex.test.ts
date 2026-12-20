import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAMERAS,
  CELL_SPAWN,
  FUSE_BOX,
  GRATE_POS,
  GRATE_STEPS,
  GUARD_DEFS,
  HIDING_SPOTS,
  LADDER_SHED,
  LADDER_WALL,
  LAUNDRY_CART,
  ROOM_LABELS,
  TOOL_BOARD,
  VISITOR_BOOTH,
  VISITOR_EXIT,
  VISITOR_HATCH,
  cameraAngle,
  camerasActiveAt,
  createComplexPrison,
  debugFreezeGuards,
  debugSkipScene,
  debugTeleport,
  getContext,
  guardSeesPlayer,
  isWalkableAt,
  lineOfSight,
  restoreComplex,
  serializeComplex,
  shiftInfo,
  stepComplex,
  vanPresent,
  visitorExitWatched,
  type ComplexEvent,
  type ComplexState,
} from './prisonComplex.ts';
import { SAVE_KEY, SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

function quiet(level = 2): ComplexState {
  let s = createComplexPrison(level, 28, 300);
  s = debugSkipScene(s);
  s = debugFreezeGuards(s);
  s = { ...s, cellDoors: [true, false, false, false, false, false], x: 20, z: 14.8 };
  return s;
}

function run(
  state: ComplexState,
  cmd: Parameters<typeof stepComplex>[1],
  seconds: number,
  opts: { stopOnCaught?: boolean } = {},
): { state: ComplexState; events: ComplexEvent[] } {
  let s = state;
  const events: ComplexEvent[] = [];
  let left = seconds;
  while (left > 1e-9) {
    const step = Math.min(0.1, left);
    const result = stepComplex(s, cmd, step);
    s = result.state;
    events.push(...result.events);
    left -= step;
    if (!s.active) break;
    if (opts.stopOnCaught && result.events.some((e) => e.type === 'caught')) break;
  }
  return { state: s, events };
}

function interact(state: ComplexState, action: string | 'auto' = 'auto', cash?: number): { state: ComplexState; events: ComplexEvent[] } {
  const result = stepComplex(state, { interact: true, action, cash }, 0.05);
  return { state: result.state, events: result.events };
}

// ------------------------------------------------------------------ Aufbau

test('Gefängnis-Ausbau: alle Räume, Wärter, Kameras und Verstecke sind vorhanden und begehbar', () => {
  const labels = ROOM_LABELS.map((r) => r.label);
  for (const name of ['Zellen', 'Zellengang', 'Hof', 'Kantine', 'Werkstatt', 'Wäscherei', 'Besucherraum', 'Krankenstation']) {
    assert.ok(labels.includes(name), `Raum fehlt: ${name}`);
  }
  assert.ok(GUARD_DEFS.length >= 5);
  for (const def of GUARD_DEFS) assert.ok(def.route.length >= 4, 'feste Runde je Wärter');
  assert.ok(CAMERAS.length >= 5);
  const spotIds = HIDING_SPOTS.map((s) => s.id);
  for (const id of ['bunk-0', 'locker-corridor', 'locker-workshop', 'laundry-cart']) {
    assert.ok(spotIds.includes(id), `Versteck fehlt: ${id}`);
  }
  const state = { ...quiet(), cellDoors: [true, true, true, true, true, true] };
  for (const def of GUARD_DEFS) {
    for (const [x, z] of def.route) assert.ok(isWalkableAt(state, x, z), `${def.id} Route außerhalb: ${x}/${z}`);
  }
  for (const cam of CAMERAS) assert.ok(isWalkableAt(state, cam.x, cam.z), `Kamera außerhalb: ${cam.id}`);
  for (const spot of HIDING_SPOTS) assert.ok(isWalkableAt(state, spot.x, spot.z), `Versteck außerhalb: ${spot.id}`);
  assert.ok(isWalkableAt(state, LADDER_SHED.x, LADDER_SHED.z));
  assert.ok(isWalkableAt(state, TOOL_BOARD.x, TOOL_BOARD.z));
  assert.ok(isWalkableAt(state, FUSE_BOX.x, FUSE_BOX.z));
  assert.ok(isWalkableAt(state, VISITOR_BOOTH.x, VISITOR_BOOTH.z));
});

// ------------------------------------------------------------------ Sichtlinie

test('Sichtlinie: Wände und geschlossene Zellentür blockieren, offene Tür gibt Sicht frei', () => {
  const base = quiet();
  const closed: ComplexState = { ...base, cellDoors: [false, false, false, false, false, false], x: 5.4, z: 7.5 };
  assert.equal(lineOfSight(closed, 5.4, 10.5, 5.4, 7.5), false, 'geschlossene Zellentür blockiert');
  const open: ComplexState = { ...closed, cellDoors: [true, false, false, false, false, false] };
  assert.equal(lineOfSight(open, 5.4, 10.5, 5.4, 7.5), true, 'offene Zellentür gibt Sicht frei');
  // Wand zwischen Flur und Hof (nicht begehbarer Bereich zwischen den Räumen)
  assert.equal(lineOfSight(open, 30, 14.8, 30, 20), false, 'Wand blockiert Sicht');

  // Wärter im Zellengang schaut nach Norden in die offene Zelle
  const guardState = { ...open, x: 5.4, z: 7.5 };
  const guard = { ...guardState.guards[0]!, x: 5.4, z: 10.5, face: -Math.PI / 2, mode: 'patrol' as const, awareness: 0 };
  assert.equal(guardSeesPlayer(guardState, guard), true, 'im Sichtkegel mit freier Sicht');
  const away = { ...guard, face: Math.PI / 2 };
  assert.equal(guardSeesPlayer(guardState, away), false, 'mit dem Rücken zum Spieler');
  const far = { ...guard, x: 27, z: 10.5 };
  assert.equal(guardSeesPlayer(guardState, far), false, 'außerhalb der Reichweite');
});

// ------------------------------------------------------------------ Verstecken / Geräusche

test('Verstecken in Schrank und Zelle: unentdeckt sicher, beim Gesehen-Werden verraten', () => {
  let state = quiet();
  state = debugTeleport(state, 21.8, 12.0);
  state = {
    ...state,
    guards: state.guards.map((g) => (g.id === 'g1' ? { ...g, x: 20, z: 11.2, face: Math.PI, mode: 'patrol', awareness: 0 } : g)),
  };
  // Wärter schaut nach Westen, Spieler ist östlich → sieht nicht
  const safe = interact(state, 'hide:locker-corridor');
  assert.equal(safe.state.hiddenSpot, 'locker-corridor');
  assert.equal(safe.state.guards[0]!.sawHide, false);
  // Wärter und Kameras sehen den Versteckten nicht
  assert.equal(guardSeesPlayer(safe.state, { ...safe.state.guards[0]!, face: 0 }), false);
  // Verlassen und erneut verstecken, diesmal direkt vor dem Wärter
  const left = interact(safe.state, 'leave-hide');
  assert.equal(left.state.hiddenSpot, null);
  const seen = { ...left.state, guards: left.state.guards.map((g) => (g.id === 'g1' ? { ...g, face: 0, awareness: 0 } : g)) };
  const risky = interact(seen, 'hide:locker-corridor');
  assert.equal(risky.state.hiddenSpot, 'locker-corridor');
  assert.equal(risky.state.guards[0]!.sawHide, true, 'Wärter hat das Verstecken gesehen');
  assert.equal(risky.state.guards[0]!.mode, 'investigate');
  // Wärter geht zum Schrank und zieht den Spieler heraus
  const caught = run(risky.state, {}, 5, { stopOnCaught: true });
  const ev = caught.events.find((e) => e.type === 'caught');
  assert.ok(ev && ev.type === 'caught' && ev.reason === 'hide_discovered');
  assert.equal(caught.state.hiddenSpot, null, 'nach dem Erwischtwerden zurück in der Zelle');
  assert.ok(caught.state.failedAttempts === 1);
});

test('Geräusche: Rennen lockt Wärter an, Schleichen bleibt leise', () => {
  const base = quiet();
  const setup = (): ComplexState => {
    let s = debugTeleport(base, 8.0, 11.9);
    s = {
      ...s,
      elapsed: 0.2,
      guards: s.guards.map((g) => (g.id === 'g1' ? { ...g, x: 10.5, z: 11.2, face: 0, mode: 'patrol', awareness: 0, wp: 1 } : g)),
    };
    return s;
  };
  const noisy = run(setup(), { mx: 1, my: 0, crouch: false }, 0.25);
  assert.ok(noisy.events.some((e) => e.type === 'noise' && e.kind === 'schritte'), 'Rennen macht Geräusche');
  assert.equal(noisy.state.guards.find((g) => g.id === 'g1')!.mode, 'investigate', 'Wärter wird aufmerksam');

  const quietRun = run(setup(), { mx: 1, my: 0, crouch: true }, 0.25);
  assert.equal(quietRun.events.some((e) => e.type === 'noise'), false, 'Schleichen ist lautlos');
  assert.equal(quietRun.state.guards.find((g) => g.id === 'g1')!.mode, 'patrol');
});

test('Kameras: Sichtkegel löst Alarm aus, Verstecken bricht die Erkennung, Sicherungskasten schaltet ab', () => {
  let state = quiet();
  // Werkstattkamera am unteren Rand schaut nach Norden; direkt in den Kegel stellen
  state = debugTeleport(state, 48, 27);
  state = { ...state, elapsed: 0.05, camerasDisabledUntil: 0, cameraMeter: 0 };
  const result = run(state, {}, 1.2);
  assert.ok(result.events.some((e) => e.type === 'camerasAlarm'), 'Kameraalarm nach Sichtzeit');
  assert.ok(result.state.cameraMeter < 0.2, 'Zähler nach Alarm zurückgesetzt');

  // Versteckt: Kamera sieht nichts
  const hidden: ComplexState = { ...state, hiddenSpot: 'locker-workshop', x: 41, z: 18.5 };
  const hiddenRun = run(hidden, {}, 1.5);
  assert.equal(hiddenRun.state.cameraMeter, 0);

  // Sicherungskasten braucht Werkzeug und schaltet die Kameras ab
  let fuseState = debugTeleport(quiet(), FUSE_BOX.x, FUSE_BOX.z + 0.4);
  const withoutTool = interact(fuseState, 'fuse');
  assert.equal(camerasActiveAt(withoutTool.state), true, 'ohne Werkzeug bleibt der Kasten zu');
  fuseState = { ...fuseState, hasTool: true };
  const withTool = interact(fuseState, 'fuse');
  assert.equal(camerasActiveAt(withTool.state), false, 'mit Werkzeug sind die Kameras aus');
  assert.ok(withTool.events.some((e) => e.type === 'camerasOff'));
  assert.ok(withTool.state.camerasDisabledUntil > withTool.state.elapsed);
  // Sichtkegel zeichnet sich über die echte Kameraposition
  assert.ok(Math.abs(cameraAngle(CAMERAS[0]!, 3) - CAMERAS[0]!.baseAngle) <= CAMERAS[0]!.sweep + 1e-9);
});

// ------------------------------------------------------------------ Weg 1: Wäscherei

test('Weg 1 Wäscherei: im Wäschekorb verstecken und mit dem Lieferwagen entkommen; ohne Versteck erwischt', () => {
  let state = quiet();
  // Vor dem Lieferwagen: Versteck im Wäschekorb
  state = debugTeleport(state, LAUNDRY_CART.x, LAUNDRY_CART.z - 0.9);
  assert.equal(vanPresent(state.elapsed), false);
  const hidden = interact(state, 'hide:laundry-cart');
  assert.equal(hidden.state.hiddenSpot, 'laundry-cart');
  // Warten, bis der Lieferwagen an der Rampe steht (kein Zeitlimit, nur ein Takt)
  let s = hidden.state;
  let guard = 0;
  while (!vanPresent(s.elapsed) && guard < 500) {
    s = run(s, {}, 0.1).state;
    guard += 1;
  }
  assert.equal(vanPresent(s.elapsed), true);
  assert.ok(getContext(s).actions.some((a) => a.id === 'board-van'));
  const boarded = interact(s, 'board-van');
  const ev = boarded.events.find((e) => e.type === 'escaped');
  assert.ok(ev && ev.type === 'escaped' && ev.route === 'laundry');
  assert.equal(boarded.state.outcome?.kind, 'escaped');

  // Fehlerfall: offen an die Rampe laufen und einsteigen wollen
  let risky = debugTeleport(quiet(), 74.0, 25.0);
  risky = run(risky, {}, 0.1).state;
  let t = 0;
  while (!vanPresent(risky.elapsed) && t < 500) {
    risky = run(risky, {}, 0.1).state;
    t += 1;
  }
  const before = risky.remainingSec;
  const caught = interact(risky, 'van-board');
  const cev = caught.events.find((e) => e.type === 'caught');
  assert.ok(cev && cev.type === 'caught' && cev.reason === 'van_spotted');
  assert.ok(caught.state.remainingSec > before, 'längere Strafe');
  assert.equal(caught.state.privileges, 1, 'weniger Privilegien');
  assert.equal(caught.state.x, CELL_SPAWN.x);
  assert.equal(caught.state.z, CELL_SPAWN.z);
});

// ------------------------------------------------------------------ Weg 2: Hof

test('Weg 2 Hof: Leiter holen, an die Mauer stellen, beim Schichtwechsel selbst hochklettern', () => {
  let state = quiet();
  // Ohne Schichtwechsel kein Klettern
  state = debugTeleport(state, 27, 36.0);
  const noLadder = interact(state);
  assert.ok(noLadder.state.status.includes('zu hoch'));

  // Leiter im Schuppen holen
  state = debugTeleport(state, LADDER_SHED.x, LADDER_SHED.z - 0.5);
  const ladder = interact(state, 'take-ladder');
  assert.equal(ladder.state.hasLadder, true);

  // zur Mauer bringen und aufstellen
  state = debugTeleport(ladder.state, LADDER_WALL.x, LADDER_WALL.z - 0.9);
  const placed = interact(state, 'place-ladder');
  assert.equal(placed.state.ladderPlaced, true);
  assert.equal(placed.state.hasLadder, false);

  // Außerhalb des Schichtwechsels: Hinweis, kein automatischer Aufstieg
  assert.equal(shiftInfo(placed.state.elapsed).active, false);
  const early = interact(placed.state);
  assert.equal(early.state.climbing, false);
  assert.ok(early.state.status.includes('Schichtwechsel'));

  // Bis zum Schichtwechsel warten (Takt, kein Fehlschlag)
  let s = placed.state;
  let guard = 0;
  while (!shiftInfo(s.elapsed).active && guard < 500) {
    s = run(s, {}, 0.1).state;
    guard += 1;
  }
  assert.equal(shiftInfo(s.elapsed).active, true);
  const started = interact(s, 'climb-ladder');
  assert.equal(started.state.climbing, true);
  // selbst nach oben bewegen (Joystick/W nach oben)
  const climbing = run(started.state, { my: -1 }, 1.0);
  const ev = climbing.events.find((e) => e.type === 'escaped');
  assert.ok(ev && ev.type === 'escaped' && ev.route === 'yard');
});

test('Weg 2 Hof: Fehlerfall – auf der Mauer erwischt, wenn der Wachturm wieder hinsieht', () => {
  let state = quiet();
  state = { ...state, ladderPlaced: true, elapsed: 31.1, x: LADDER_WALL.x, z: LADDER_WALL.z - 0.5 };
  // nur der Wachturm ist aktiv, Bodenwärter eingefroren
  state = {
    ...state,
    guards: state.guards.map((g) =>
      g.id === 'tower' ? { ...g, mode: 'tower' as const, awareness: 0 } : { ...g, mode: 'frozen' as const, awareness: 0 },
    ),
  };
  const started = interact(state, 'climb-ladder');
  assert.equal(started.state.climbing, true);
  // oben auf der Leiter stehen bleiben, bis der Schichtwechsel endet und der Turm dreht
  let s = started.state;
  let events: ComplexEvent[] = [];
  for (let i = 0; i < 220 && !events.some((e) => e.type === 'caught'); i += 1) {
    const r = run(s, {}, 0.1);
    s = r.state;
    events.push(...r.events);
  }
  const caught = events.find((e) => e.type === 'caught');
  assert.ok(caught && caught.type === 'caught' && caught.reason === 'tower_caught');
  assert.equal(s.climbing, false);
  assert.ok(s.failedAttempts === 1);
  assert.ok(s.privileges === 1);
});

// ------------------------------------------------------------------ Weg 3: Werkstatt

test('Weg 3 Werkstatt: Werkzeug holen, Gitter in drei Schritten lösen, durch den Kanal hinaus', () => {
  let state = quiet();
  // Ohne Werkzeug geht das Gitter nicht auf
  state = debugTeleport(state, GRATE_POS.x - 0.6, GRATE_POS.z - 1.0);
  const noTool = interact(state);
  assert.equal(noTool.state.grateProgress, 0);
  assert.ok(noTool.state.status.includes('Werkzeug'));

  // Werkzeug vom Brett
  state = debugTeleport(state, TOOL_BOARD.x, TOOL_BOARD.z + 0.8);
  const tool = interact(state, 'take-tool');
  assert.equal(tool.state.hasTool, true);

  // Gitter in drei Aktionen lösen (jede Aktion = kurze Arbeit, macht Geräusche)
  state = debugTeleport(tool.state, GRATE_POS.x - 0.6, GRATE_POS.z - 1.0);
  let s = state;
  let noiseSeen = false;
  for (let i = 0; i < GRATE_STEPS; i += 1) {
    const work = interact(s);
    assert.equal(work.state.workKind, 'grate');
    const done = run({ ...work.state, elapsed: work.state.elapsed }, {}, 1.4);
    assert.ok(done.events.some((e) => e.type === 'noise' && e.kind === 'gitter'));
    noiseSeen = true;
    s = done.state;
    assert.equal(s.grateProgress, i + 1);
  }
  assert.equal(noiseSeen, true);
  assert.equal(s.grateOpen, true);

  // selbst in den Kanal laufen (nach unten / Süden)
  s = debugTeleport(s, 54.0, 30.2);
  const walk = run(s, { my: 1 }, 3.0);
  const ev = walk.events.find((e) => e.type === 'escaped');
  assert.ok(ev && ev.type === 'escaped' && ev.route === 'workshop');
});

test('Weg 3 Werkstatt: Fehlerfall – laute Arbeit am Gitter lockt einen Wärter an', () => {
  const base = quiet();
  let state = debugTeleport(base, GRATE_POS.x - 0.6, GRATE_POS.z - 1.0);
  state = {
    ...state,
    hasTool: true,
    elapsed: 0.3,
    guards: state.guards.map((g) => (g.id === 'g2' ? { ...g, x: 50, z: 25.5, face: -Math.PI / 2, mode: 'patrol', awareness: 0, wp: 3 } : g)),
  };
  const work = interact(state);
  const done = run(work.state, {}, 1.4);
  assert.ok(done.events.some((e) => e.type === 'noise'));
  const g2 = done.state.guards.find((g) => g.id === 'g2')!;
  assert.equal(g2.mode, 'investigate', 'Wärter kommt zum Gitter');
});

// ------------------------------------------------------------------ Weg 4: Besucherraum

test('Weg 4 Besucherraum: Papiere beim Hehler anfordern, abholen und unbeobachtet hinausgehen', () => {
  let state = quiet();
  state = { ...state, cash: 1000 };
  state = debugTeleport(state, VISITOR_BOOTH.x, VISITOR_BOOTH.z + 0.8);
  const ordered = interact(state, 'order-docs', 1000);
  assert.equal(ordered.state.documents, 'ordered');
  assert.equal(ordered.state.cash, 800);
  assert.ok(ordered.events.some((e) => e.type === 'cash' && e.amount === -200));

  // Papiere sind noch nicht da
  const tooEarly = interact(debugTeleport(ordered.state, VISITOR_HATCH.x, VISITOR_HATCH.z + 0.6), 'auto');
  assert.equal(tooEarly.state.documents, 'ordered');

  // warten, bis der Kontakt die Papiere bringt (kein Fehlschlag)
  let s = ordered.state;
  let guard = 0;
  while (s.documents === 'ordered' && guard < 300) {
    const r = run(s, {}, 0.1);
    if (r.events.some((e) => e.type === 'documentsReady')) assert.ok(true);
    s = r.state;
    guard += 1;
  }
  assert.equal(s.documents, 'ready');

  // am Ausgabefenster abholen
  s = debugTeleport(s, VISITOR_HATCH.x, VISITOR_HATCH.z + 0.6);
  const taken = interact(s, 'take-docs');
  assert.equal(taken.state.documents, 'holding');

  // zum Ausgang (Kamera im Rücken, Wärter eingefroren) → Ausbruch
  s = debugTeleport(taken.state, VISITOR_EXIT.x, VISITOR_EXIT.z - 0.3);
  assert.equal(visitorExitWatched(s), false);
  const out = interact(s, 'visitor-exit');
  const ev = out.events.find((e) => e.type === 'escaped');
  assert.ok(ev && ev.type === 'escaped' && ev.route === 'visitor');
});

test('Weg 4 Besucherraum: Fehlerfälle – gefälschte Papiere aufgedeckt, zu wenig Geld, gesperrter Besuch', () => {
  // Papiere werden vom Wärter geprüft → erwischt
  let state = quiet();
  state = {
    ...state,
    documents: 'holding',
    guards: state.guards.map((g) => (g.id === 'g2' ? { ...g, x: 45.5, z: 40.5, face: Math.PI / 2, mode: 'patrol', awareness: 0, wp: 5 } : g)),
  };
  state = debugTeleport(state, VISITOR_EXIT.x, VISITOR_EXIT.z - 0.3);
  const watched = interact(state, 'visitor-exit');
  const ev = watched.events.find((e) => e.type === 'caught');
  assert.ok(ev && ev.type === 'caught' && ev.reason === 'papers_flagged');
  assert.equal(watched.state.privileges, 1);
  assert.equal(watched.state.documents, 'none');

  // zu wenig Geld
  let poor = debugTeleport(quiet(), VISITOR_BOOTH.x, VISITOR_BOOTH.z + 0.8);
  poor = { ...poor, cash: 50 };
  const denied = interact(poor, 'order-docs', 50);
  assert.equal(denied.state.documents, 'none');
  assert.ok(denied.state.status.includes('nicht genug'));

  // Privilegien 0: kein Besuchskontakt mehr
  let strict = debugTeleport(quiet(), VISITOR_BOOTH.x, VISITOR_BOOTH.z + 0.8);
  strict = { ...strict, cash: 1000, privileges: 0 };
  const blocked = interact(strict, 'order-docs', 1000);
  assert.equal(blocked.state.documents, 'none');
  assert.ok(blocked.state.status.includes('keinen Besuchskontakt'));
  assert.equal(getContext(strict).actions.some((a) => a.id === 'order-docs'), false);
});

// ------------------------------------------------------------------ Strafe

test('Strafe: Scheitern verlängert die Haft und senkt Privilegien, Timer öffnet die Hauptpforte', () => {
  let state = quiet(3);
  const startRemaining = state.remainingSec;
  // direkter Fehlschlag über den Wärter
  state = debugTeleport(state, 20, 14.8);
  state = { ...state, guards: state.guards.map((g) => (g.id === 'g1' ? { ...g, x: 20.5, z: 14.8, face: Math.PI, mode: 'patrol', awareness: 0 } : g)) };
  const hit = run(state, {}, 0.2, { stopOnCaught: true });
  const ev = hit.events.find((e) => e.type === 'caught');
  assert.ok(ev && ev.type === 'caught');
  assert.equal(hit.state.privileges, 2 - 1);
  assert.equal(hit.state.failedAttempts, 1);
  assert.equal(hit.state.sentenceSec > startRemaining, true);
  assert.ok(hit.state.remainingSec > 0);
  assert.equal(hit.state.x, CELL_SPAWN.x, 'zurück in der Zelle');

  // Strafe absitzen: Timer läuft ab, Hauptpforte öffnet, Spieler geht selbst hinaus
  let served = quiet(1);
  served = { ...served, remainingSec: 0.3, gateOpen: false };
  const ticked = run(served, {}, 0.5);
  assert.ok(ticked.events.some((e) => e.type === 'releasedServed'));
  assert.equal(ticked.state.gateOpen, true);
  assert.equal(ticked.state.cellDoors[0], true);
  const exit = debugTeleport(ticked.state, 4.2, 14.8);
  const done = interact(exit, 'serve-gate');
  assert.ok(done.events.some((e) => e.type === 'served'));
  assert.equal(done.state.outcome?.kind, 'served');
});

// ------------------------------------------------------------------ Save

test('Save: alter Stand bleibt lesbar, neuer Gefängnis-Zustand (inkl. Ausbau) wird gespeichert und wiederhergestellt', () => {
  // Alter Stand ohne neue Felder
  const legacy = sanitizeSave({ version: 3, justice: { arrests: 1, escapes: 0, prison: { active: true, level: 2, phase: 'cell', remainingSec: 20, fine: 300, sentenceSec: 28, escapeMethod: 'vent', escapeProgressSec: 2 } } });
  assert.equal(legacy.justice.failedEscapes, 0);
  assert.deepEqual(legacy.justice.escapeRoutes, { laundry: 0, yard: 0, workshop: 0, visitor: 0 });
  assert.equal(legacy.justice.prison?.escapeMethod, 'vent');
  assert.equal(legacy.justice.prison?.complex, undefined);

  // Neuer Stand mit Ausbau
  let state = quiet(2);
  state = { ...state, hasTool: true, grateProgress: 2, documents: 'ordered', documentsLeft: 4, privileges: 1, failedAttempts: 1, elapsed: 12.5 };
  state = debugTeleport(state, 46, 22);
  const complex = serializeComplex(state);
  const storage = new MemoryStorage();
  const mgr = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  mgr.updateJustice({
    escapes: 2,
    failedEscapes: 1,
    escapeRoutes: { laundry: 1, yard: 0, workshop: 1, visitor: 0 },
    prison: {
      active: true,
      level: 2,
      phase: 'cell',
      remainingSec: 25,
      fine: 300,
      sentenceSec: 28,
      escapeMethod: null,
      escapeProgressSec: 0,
      complex,
    },
  });
  assert.equal(mgr.save('manual'), true);
  const loaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.state.justice.escapeRoutes.workshop, 1);
  assert.equal(loaded.state.justice.failedEscapes, 1);
  const savedComplex = loaded.state.justice.prison?.complex;
  assert.ok(savedComplex);
  assert.equal(savedComplex.hasTool, true);
  assert.equal(savedComplex.grateProgress, 2);
  assert.equal(savedComplex.documents, 'ordered');
  assert.equal(savedComplex.privileges, 1);

  // Wiederherstellen in der Szene
  const fresh = createComplexPrison(2, 28, 300);
  const restored = restoreComplex(fresh, savedComplex);
  assert.equal(restored.phase, 'cell');
  assert.equal(restored.x, 46);
  assert.equal(restored.z, 22);
  assert.equal(restored.hasTool, true);
  assert.equal(restored.privileges, 1);
  // Timer/Strafe aus dem gespeicherten Gefängnis bleiben erhalten
  assert.equal(loaded.state.justice.prison?.remainingSec, 25);
  assert.ok(storage.getItem(SAVE_KEY) !== null);
});
