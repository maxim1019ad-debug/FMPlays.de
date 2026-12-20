import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BILLIARDS_WIN_POTS,
  BilliardsRound,
  DART_WIN_SCORE,
  DartRound,
  FISH_SPECIES,
  FishingRound,
  FOOTBALL_DURATION,
  FOOTBALL_HALF_DEPTH,
  FOOTBALL_NPC_COUNT,
  FootballMatch,
  LEISURE_PLACES,
  LEISURE_POOL,
  addCaughtFish,
  createDefaultLeisureSave,
  fishCollection,
  fishInventoryValue,
  footballResult,
  isLeisureWaterAt,
  leisurePhoneModel,
  pickFishSpecies,
  rollFishCatch,
  sanitizeLeisureSave,
  sellFish,
  settleBilliardsRound,
  settleDartRound,
  springboardJump,
  stepLeisureSwim,
  createSwimState,
  timeSlotForHour,
  totalFishWeight,
  weatherGroupFor,
  type FishCatch,
} from './leisureData.ts';
import { sanitizeSave, SAVE_VERSION } from '../save/SaveManager.ts';

function seqRng(values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length] ?? 0.5;
}

const sampleFish = (over: Partial<FishCatch> = {}): FishCatch => ({
  species: 'barsch',
  name: 'Barsch',
  kg: 1.25,
  cm: 48.2,
  price: 15,
  hour: 9,
  weather: 'clear',
  ...over,
});

test('Angeln: Auswerfen, Biss erkennen und im richtigen Moment ziehen fängt einen Fisch', () => {
  const round = new FishingRound();
  assert.equal(round.cast(9, 'clear', seqRng([0.5])), true);
  assert.equal(round.phase, 'waiting');
  // Vor dem Biss ziehen = zu früh.
  const tooEarly = round.reel(seqRng([0.5]));
  assert.equal(tooEarly.result, 'tooEarly');

  // Neu auswerfen und in kleinen Schritten bis zum Biss ticken.
  round.cast(9, 'clear', seqRng([0.5]));
  const wait = round.waitTime;
  assert.ok(wait >= 1.6 && wait <= 4.8);
  assert.equal(round.tick(0.25), 'none');
  assert.equal(round.phase, 'waiting');
  // Biss beginnt (Rute zuckt + Ton im System).
  let ev: 'none' | 'bite' | 'escaped' = 'none';
  for (let i = 0; i < 30 && ev === 'none'; i += 1) ev = round.tick(0.25);
  assert.equal(ev, 'bite');
  assert.equal(round.phase, 'bite');
  assert.ok(round.biteLeft > 0);
  // Im Biss-Fenster ziehen → Fang mit Größe/Gewicht/Preis.
  const caught = round.reel(seqRng([0.1, 0.8, 0.5]));
  assert.equal(caught.result, 'caught');
  assert.ok(caught.fish);
  assert.equal(round.phase, 'caught');
  assert.ok(caught.fish!.kg > 0);
  assert.ok(caught.fish!.cm > 0);
  assert.ok(caught.fish!.price >= 3);
});

test('Angeln: Biss-Fenster verpasst → Fisch entwischt', () => {
  const round = new FishingRound();
  round.cast(12, 'clear', seqRng([0.2]));
  let bit = false;
  for (let i = 0; i < 30 && !bit; i += 1) bit = round.tick(0.25) === 'bite';
  assert.equal(bit, true);
  let escaped = false;
  for (let i = 0; i < 10 && !escaped; i += 1) escaped = round.tick(0.25) === 'escaped';
  assert.equal(escaped, true);
  assert.equal(round.phase, 'missed');
  const late = round.reel();
  assert.equal(late.result, 'missed');
  assert.equal(late.fish, undefined);
});

test('Angeln: Fischarten passen zu Tageszeit und Wetter', () => {
  assert.equal(timeSlotForHour(6), 'morgen');
  assert.equal(timeSlotForHour(12), 'tag');
  assert.equal(timeSlotForHour(19), 'abend');
  assert.equal(timeSlotForHour(23), 'nacht');
  assert.equal(timeSlotForHour(2), 'nacht');
  assert.equal(weatherGroupFor('rain'), 'regen');
  assert.equal(weatherGroupFor('snow'), 'schnee');
  assert.equal(weatherGroupFor('clear'), 'sonne');

  // Mittag bei trockenem Wetter: nur Tag-/Alles-Fische.
  for (let i = 0; i < 40; i += 1) {
    const def = pickFishSpecies(12, 'clear', seqRng([i / 40]));
    assert.ok(def.time === 'any' || def.time.includes('tag'), `${def.name} passt nicht zum Tag`);
    assert.ok(def.weather === 'any' || def.weather.includes('sonne'), `${def.name} passt nicht zur Sonne`);
  }
  // Regen in der Nacht: Wels ist möglich (nur nachts bei Regen).
  let welsFound = false;
  for (let i = 0; i < 80; i += 1) {
    if (pickFishSpecies(1, 'rain', seqRng([i / 80])).id === 'wels') {
      welsFound = true;
      break;
    }
  }
  assert.equal(welsFound, true);
});

test('Fischsammlung: Fang hinzufügen, Größe/Gewicht anzeigen und verkaufen', () => {
  let save = createDefaultLeisureSave();
  const first = addCaughtFish(save, sampleFish(), 1000, 'f1');
  save = first.save;
  const second = addCaughtFish(save, sampleFish({ species: 'hecht', name: 'Hecht', kg: 3.4, cm: 88.5, price: 45 }), 2000, 'f2');
  save = second.save;
  assert.equal(save.fishCaught, 2);
  assert.equal(save.fish.length, 2);
  assert.equal(save.fish[0]!.id, 'f1');
  assert.equal(save.fish[0]!.kg, 1.25);
  assert.equal(save.fish[0]!.cm, 48.2);
  assert.equal(totalFishWeight(save), 4.65);

  const collection = fishCollection(save);
  const barsch = collection.find((entry) => entry.id === 'barsch')!;
  const hecht = collection.find((entry) => entry.id === 'hecht')!;
  assert.equal(barsch.count, 1);
  assert.equal(barsch.bestKg, 1.25);
  assert.equal(hecht.count, 1);
  assert.equal(hecht.bestCm, 88.5);
  assert.equal(fishInventoryValue(save), 60);

  // Handy-Modell enthält Sammlung mit Größe/Gewicht.
  const phone = leisurePhoneModel(save);
  assert.equal(phone.fishCount, 2);
  assert.equal(phone.recent[0]!.id, 'f2');
  assert.equal(phone.recent[0]!.kg, 3.4);

  // Imbiss zahlt vollen Preis, Hehler 10 % mehr.
  const imbiss = sellFish(save, 'all', 1);
  assert.equal(imbiss.sold, 2);
  assert.equal(imbiss.earned, 60);
  assert.equal(imbiss.save.fish.length, 0);
  assert.equal(imbiss.save.fishSold, 2);
  assert.equal(imbiss.save.fishEarned, 60);

  const hehler = sellFish(save, ['f2'], 1.1);
  assert.equal(hehler.sold, 1);
  assert.equal(hehler.earned, Math.round(45 * 1.1));
  assert.equal(hehler.save.fish.length, 1);
});

test('Bolzplatz: drei Gegner, Ballphysik, Tor zählen und Zeit-Spiel mit Belohnung', () => {
  const match = new FootballMatch(3);
  assert.equal(match.npcs.length, FOOTBALL_NPC_COUNT);
  match.start();
  assert.equal(match.running, true);
  assert.equal(match.goals, 0);
  assert.equal(match.timeLeft, FOOTBALL_DURATION);

  // Ball nahe vors Tor legen und Richtung Tor kicken.
  match.ballX = 0;
  match.ballZ = -FOOTBALL_HALF_DEPTH + 1.5;
  match.ballVx = 0;
  match.ballVz = 0;
  const kicked = match.kick(0, -FOOTBALL_HALF_DEPTH + 2.2, 0, -1, 18);
  assert.equal(kicked, true);
  for (let i = 0; i < 20; i += 1) match.step(1 / 60);
  assert.equal(match.goals, 1);
  // Nach dem Tor liegt der Ball wieder im Feld.
  assert.ok(match.ballZ > -FOOTBALL_HALF_DEPTH);

  // Weit weg vom Ball kann nicht gekickt werden.
  match.ballX = 0;
  match.ballZ = 3;
  assert.equal(match.kick(9, 5, 0, -1), false);

  // Zeit läuft ab → Ergebnis mit Belohnung.
  match.timeLeft = 0.02;
  const result = match.step(0.05);
  assert.ok(result);
  assert.equal(match.finished, true);
  assert.equal(result!.goals, 1);
  assert.equal(result!.reward, 15);
  assert.equal(result!.won, false);

  const win = footballResult(5);
  assert.equal(win.won, true);
  assert.equal(win.reward, 5 * 15 + 60);
  assert.equal(footballResult(0).reward, 0);
});

test('Schwimmen: Ausdauer, Sauerstoff, Untertauchen und kein sofortiges Ertrinken', () => {
  let state = createSwimState(100);
  // Schwimmen verbraucht Ausdauer, Sprinten mehr.
  const normal = stepLeisureSwim(state, { moving: true, sprint: false, underwater: false }, 1);
  const sprint = stepLeisureSwim(state, { moving: true, sprint: true, underwater: false }, 1);
  assert.ok(normal.stamina < 100);
  assert.ok(sprint.stamina < normal.stamina);
  // Ausruhen füllt Ausdauer wieder auf.
  const rested = stepLeisureSwim(normal, { moving: false, sprint: false, underwater: false }, 1);
  assert.ok(rested.stamina > normal.stamina);

  // Untertauchen: Sauerstoff sinkt, Oberfläche füllt auf.
  const dived = stepLeisureSwim(state, { moving: false, sprint: false, underwater: true }, 2);
  assert.ok(dived.oxygen < 100);
  const surfaced = stepLeisureSwim(dived, { moving: false, sprint: false, underwater: false }, 1);
  assert.ok(surfaced.oxygen > dived.oxygen);

  // Sauerstoff leer → Gnadenzeit, kein sofortiger Schaden.
  state = createSwimState(100);
  let totalDamage = 0;
  // 14 s unter Wasser: Sauerstoff (100/9 ≈ 11,1 s) ist leer, die 4-s-Gnadenzeit läuft noch.
  for (let i = 0; i < 14 * 4; i += 1) {
    const res = stepLeisureSwim(state, { moving: false, sprint: false, underwater: true }, 0.25);
    totalDamage += res.damage;
    state = { stamina: res.stamina, oxygen: res.oxygen, health: res.health, emptyOxygenSec: res.emptyOxygenSec };
  }
  assert.equal(state.oxygen, 0);
  assert.equal(totalDamage, 0, 'kein sofortiges Ertrinken');
  assert.equal(state.health, 100);
  // Danach beginnt langsamer Schaden, der Spieler hat noch genug Zeit aufzutauchen.
  for (let i = 0; i < 6 * 4; i += 1) {
    const res = stepLeisureSwim(state, { moving: false, sprint: false, underwater: true }, 0.25);
    totalDamage += res.damage;
    state = { stamina: res.stamina, oxygen: res.oxygen, health: res.health, emptyOxygenSec: res.emptyOxygenSec };
  }
  assert.ok(totalDamage > 0);
  assert.ok(state.health > 70, 'langsamer Schaden statt sofortigem Ertrinken');

  // Schwimmflächen: Freibad und See.
  assert.equal(isLeisureWaterAt((LEISURE_POOL.x0 + LEISURE_POOL.x1) / 2, (LEISURE_POOL.z0 + LEISURE_POOL.z1) / 2), true);
  assert.equal(isLeisureWaterAt(-1250, -250), true);
  assert.equal(isLeisureWaterAt(0, 0), false);
  // Steg am See ist kein Wasser.
  assert.equal(isLeisureWaterAt(-1250, -300), false);

  // Sprung vom Sprungbrett: bessere Qualität = höher und weiter.
  const low = springboardJump(0.1);
  const high = springboardJump(0.95);
  assert.ok(high.peakY > low.peakY);
  assert.ok(high.distance > low.distance);
});

test('Dart-Runde: drei Würfe, Wertung und Einsatz-Auszahlung', () => {
  const round = new DartRound();
  // Drei Bullseyes (Mitte) = 50 + 50 + 50.
  const first = round.throwAt(0, 0);
  assert.equal(first.hit.score, 50);
  assert.equal(round.throws, 1);
  const second = round.throwAt(0.01, 0.01);
  assert.equal(second.total, 100);
  round.throwAt(0, -0.02);
  assert.equal(round.done, true);
  assert.equal(round.total, 150);
  assert.equal(round.remainingDarts, 0);
  // Vierter Wurf zählt nicht.
  const extra = round.throwAt(0, 0);
  assert.equal(extra.hit.score, 0);
  assert.equal(round.throws, 3);
  assert.equal(round.total, 150);

  const winStake = settleDartRound(round.total, 25);
  assert.equal(winStake.won, true);
  assert.equal(winStake.net, 25);
  const loseStake = settleDartRound(DART_WIN_SCORE - 10, 10);
  assert.equal(loseStake.won, false);
  assert.equal(loseStake.net, -10);
  const free = settleDartRound(round.total, 0);
  assert.equal(free.won, true);
  assert.equal(free.net, 0);

  // Billard: eine Runde mit drei Stößen, Tasche treffen.
  const table = new BilliardsRound();
  assert.equal(table.shootAt(0.9, 0.8).potted, true);
  assert.equal(table.shootAt(0.9, -0.85).potted, true);
  assert.equal(table.shootAt(0, 0).potted, false);
  assert.equal(table.done, true);
  assert.equal(table.pots, 2);
  assert.equal(settleBilliardsRound(table.pots, 10).won, table.pots >= BILLIARDS_WIN_POTS);
  assert.equal(settleBilliardsRound(1, 25).net, -25);
});

test('Freizeit-Spielstand: Standard, Sanitize und Speichern/Laden im SaveManager', () => {
  const def = createDefaultLeisureSave();
  assert.equal(def.rodOwned, false);
  assert.deepEqual(def.fish, []);

  // Alter Spielstand ohne leisure bekommt Standardwerte, SAVE_VERSION bleibt 3.
  assert.equal(SAVE_VERSION, 3);
  const legacy = sanitizeSave({ version: 3, player: { cash: 123 } });
  assert.equal(legacy.leisure.rodOwned, false);
  assert.deepEqual(legacy.leisure.fish, []);

  const rounded = sanitizeLeisureSave({
    rodOwned: true,
    fish: [
      { id: 'a', species: 'aal', kg: 1.234, cm: 70.55, price: 27, hour: 22, weather: 'rain', at: 5 },
      { id: 'a', species: 'barsch', kg: 1, cm: 30, price: 9 },
      { id: '', species: 'barsch' },
    ],
    fishCaught: 99,
    fishSold: 500,
    dartBest: 999,
    footballBest: 7,
    garbage: 'x',
  });
  assert.equal(rounded.rodOwned, true);
  assert.equal(rounded.fish.length, 1);
  assert.equal(rounded.fish[0]!.species, 'aal');
  assert.equal(rounded.fish[0]!.kg, 1.23);
  assert.equal(rounded.fish[0]!.cm, 70.6);
  assert.equal(rounded.fishSold, 99, 'Verkäufe nie größer als Fänge');
  assert.equal(rounded.dartBest, 180, 'Dart-Bestwert gedeckelt');
  assert.equal(rounded.footballBest, 7);

  const kept = sanitizeSave({ version: 3, leisure: rounded });
  assert.equal(kept.leisure.rodOwned, true);
  assert.equal(kept.leisure.fish[0]!.name, 'Aal');
  assert.equal(kept.leisure.fish[0]!.weather, 'rain');
  assert.ok(FISH_SPECIES.aal);
});

test('Freizeit-Orte: Marker in allen Kategorien vorhanden', () => {
  const ids = LEISURE_PLACES.map((place) => place.id);
  assert.deepEqual(ids, ['fishing', 'imbiss', 'lake', 'football', 'pool', 'pub']);
  for (const place of LEISURE_PLACES) {
    assert.ok(Number.isFinite(place.markerX) && Number.isFinite(place.markerZ));
    assert.ok(place.interactRadius > 0);
    assert.ok(place.color.startsWith('#'));
  }
  const phone = leisurePhoneModel(createDefaultLeisureSave());
  assert.equal(phone.places.length, LEISURE_PLACES.length);
  assert.equal(rollFishCatch(FISH_SPECIES.barsch, 12, 'clear', seqRng([0.5, 0.5])).price >= 3, true);
});
