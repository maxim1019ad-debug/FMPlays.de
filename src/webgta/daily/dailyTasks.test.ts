import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DAILY_ALL_BONUS,
  DAILY_TASK_COUNT,
  DAILY_TASK_DEFS,
  FULL_ELIGIBILITY,
  MAX_EFFORT_BUDGET,
  STREAK_BONUS_STEP,
  WEEKLY_GOAL_DAYS,
  WEEKLY_REWARD,
  WEEK_LENGTH_DAYS,
  activeDailyDiscount,
  createDefaultDailyTasksSave,
  dailyDiscountPct,
  dailyTaskViews,
  dailyWeeklyView,
  drawDailyTasks,
  markDailyFlag,
  recordDailyEvent,
  sanitizeDailyTasksSave,
  streakBonusFor,
  syncDailyTasks,
  type DailyEligibility,
  type DailyEvent,
  type DailyTasksSave,
} from './dailyTasks.ts';
import { SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { discountedShopPrice, getShopOptions, type ShopContext } from '../gameplay/shopData.ts';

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

const NO_PROGRESS: DailyEligibility = {
  heistReady: false,
  rod: false,
  motorcycle: false,
  multiplayer: false,
};

function cashTotal(events: DailyEvent[]): number {
  return events.reduce((sum, ev) => (ev.type === 'cash' ? sum + ev.amount : sum), 0);
}

function completeTask(save: DailyTasksSave, taskId: string, day: number): { save: DailyTasksSave; events: DailyEvent[] } {
  const task = save.tasks.find((t) => t.id === taskId);
  assert.ok(task, `Aufgabe ${taskId} ist nicht gezogen`);
  const def = DAILY_TASK_DEFS[task.id];
  const res = recordDailyEvent(save, { day, kind: def.event, amount: def.target });
  assert.equal(res.changed, true);
  return { save: res.save, events: res.events };
}

function completeAll(save: DailyTasksSave, day: number): { save: DailyTasksSave; events: DailyEvent[] } {
  let next = save;
  const events: DailyEvent[] = [];
  for (const task of save.tasks) {
    if (next.tasks.find((t) => t.id === task.id)?.done) continue;
    const res = completeTask(next, task.id, day);
    next = res.save;
    events.push(...res.events);
  }
  return { save: next, events };
}

function startDay(day: number, eligibility: DailyEligibility = FULL_ELIGIBILITY, prev?: DailyTasksSave): DailyTasksSave {
  return syncDailyTasks(prev ?? createDefaultDailyTasksSave(), { day, eligibility }).save;
}

/* ------------------------------------------------------------------ Auswahl */

test('Auswahl: drei verschiedene Aufgaben, deterministisch je Spieltag, fair nach Fortschritt', () => {
  for (let day = 1; day <= 60; day += 1) {
    const a = drawDailyTasks(day, FULL_ELIGIBILITY);
    const b = drawDailyTasks(day, FULL_ELIGIBILITY);
    assert.deepEqual(a, b, 'gleicher Spieltag = gleiche Aufgaben');
    assert.equal(a.length, DAILY_TASK_COUNT);
    assert.equal(new Set(a).size, DAILY_TASK_COUNT);
  }
  // Ohne Fortschritt: keine Heist-, Angel-, Motorrad- oder Multiplayer-Aufgabe.
  for (let day = 1; day <= 60; day += 1) {
    const picked = drawDailyTasks(day, NO_PROGRESS);
    assert.equal(picked.length, DAILY_TASK_COUNT);
    for (const id of picked) {
      assert.notEqual(id, 'heist-clean');
      assert.notEqual(id, 'fish2');
      assert.notEqual(id, 'bike-2km');
      assert.notEqual(id, 'friend-favor');
    }
  }
  // Einzelne Fortschritte schalten nur die passende Aufgabe frei.
  const onlyHeist: DailyEligibility = { ...NO_PROGRESS, heistReady: true };
  for (let day = 1; day <= 80; day += 1) {
    const picked = drawDailyTasks(day, onlyHeist);
    assert.equal(picked.includes('fish2'), false);
    assert.equal(picked.includes('bike-2km'), false);
    assert.equal(picked.includes('friend-favor'), false);
  }
});

test('Auswahl: keine zwei langen Aufgaben, Aufwand im Budget, alle Aufgaben erscheinen über Tage', () => {
  const seen = new Set<string>();
  for (let day = 1; day <= 200; day += 1) {
    const picked = drawDailyTasks(day, FULL_ELIGIBILITY);
    assert.equal(picked.length, DAILY_TASK_COUNT);
    const effort = picked.reduce((sum, id) => sum + DAILY_TASK_DEFS[id].effort, 0);
    assert.ok(effort <= MAX_EFFORT_BUDGET, `Spieltag ${day}: Aufwand ${effort}`);
    const longTasks = picked.filter((id) => DAILY_TASK_DEFS[id].conflictGroup === 'long');
    assert.ok(longTasks.length <= 1, `Spieltag ${day}: zwei lange Aufgaben`);
    for (const id of picked) seen.add(id);
  }
  for (const id of Object.keys(DAILY_TASK_DEFS)) assert.ok(seen.has(id), `Aufgabe ${id} wurde nie gezogen`);
});

/* ------------------------------------------------------------------ Fortschritt & Belohnung */

test('Fortschritt: zählt nur am aktuellen Spieltag, Belohnung genau einmal', () => {
  let save = startDay(1);
  const taskId = save.tasks[0]!.id;
  const def = DAILY_TASK_DEFS[taskId];
  // Ereignis für falschen Tag zählt nicht.
  const stale = recordDailyEvent(save, { day: 2, kind: def.event, amount: 1 });
  assert.equal(stale.changed, false);
  if (def.target > 1) {
    const part = recordDailyEvent(save, { day: 1, kind: def.event, amount: 1 });
    save = part.save;
    assert.equal(save.tasks[0]!.progress, 1);
    assert.equal(save.tasks[0]!.done, false);
    assert.equal(cashTotal(part.events), 0);
  }
  const done = recordDailyEvent(save, { day: 1, kind: def.event, amount: def.target });
  save = done.save;
  assert.equal(save.tasks[0]!.done, true);
  assert.equal(save.totalTasksCompleted, 1);
  const reward = def.reward;
  if (reward.kind === 'cash') {
    assert.equal(cashTotal(done.events), reward.amount);
  } else if (reward.kind === 'achievement') {
    assert.ok(done.events.some((ev) => ev.type === 'achievement' && ev.id === reward.id));
  } else {
    assert.equal(save.discount?.pct, reward.pct);
    assert.equal(activeDailyDiscount(save, 1)?.pct, reward.pct);
  }
  // Nochmal dasselbe Ereignis: keine zweite Belohnung, kein Fortschritt über Ziel.
  const again = recordDailyEvent(save, { day: 1, kind: def.event, amount: 5 });
  assert.equal(again.changed, false);
  assert.equal(cashTotal(again.events), 0);
  assert.equal(again.save.tasks[0]!.progress, def.target);
});

test('Belohnung: Vergünstigung läuft nach 2 Spieltagen ab, Erfolg wird gemeldet', () => {
  // Spieltag mit bike-2km und friend-favor suchen (beide nur mit Fortschritt).
  let save: DailyTasksSave | null = null;
  let day = 0;
  for (let d = 1; d <= 200; d += 1) {
    const s = startDay(d, FULL_ELIGIBILITY);
    if (s.tasks.some((t) => t.id === 'bike-2km') && s.tasks.some((t) => t.id === 'friend-favor')) {
      save = s;
      day = d;
      break;
    }
  }
  assert.ok(save, 'Kombination bike-2km + friend-favor sollte vorkommen');
  let events: DailyEvent[] = [];
  let next = save!;
  for (const task of [...next.tasks]) {
    const res = completeTask(next, task.id, day);
    next = res.save;
    events = events.concat(res.events);
  }
  assert.ok(events.some((ev) => ev.type === 'achievement'));
  assert.ok(events.some((ev) => ev.type === 'discount'));
  assert.equal(activeDailyDiscount(next, day)?.pct, 20);
  assert.equal(dailyDiscountPct(next, day), 20);
  // Später Spieltag: Rabatt abgelaufen.
  assert.equal(activeDailyDiscount(next, day + 1)?.pct, 20);
  assert.equal(activeDailyDiscount(next, day + 2), null);
  // Sync entfernt den abgelaufenen Rabatt.
  const later = syncDailyTasks(next, { day: day + 2, eligibility: FULL_ELIGIBILITY }).save;
  assert.equal(later.discount, null);
});

/* ------------------------------------------------------------------ Serie / alle drei */

test('Serie: Abschluss aller drei gibt Zusatzbonus, wächst an Folgetagen und bricht bei verpasstem Tag', () => {
  let save = startDay(1);
  // Nur eine Aufgabe erledigt: noch kein Tagesbonus.
  const one = completeTask(save, save.tasks[0]!.id, 1);
  assert.equal(one.events.some((ev) => ev.type === 'dayComplete'), false);
  save = one.save;
  // Alle drei: 300 $ + Serienbonus Tag 1.
  const rest = completeAll(save, 1);
  save = rest.save;
  const day1 = rest.events.find((ev) => ev.type === 'dayComplete');
  assert.ok(day1 && day1.type === 'dayComplete');
  assert.equal(day1.bonusCash, DAILY_ALL_BONUS);
  assert.equal(day1.streak, 1);
  assert.equal(day1.streakCash, STREAK_BONUS_STEP);
  const cash1 = rest.events.filter((ev) => ev.type === 'cash');
  assert.ok(cash1.some((ev) => ev.type === 'cash' && ev.amount === DAILY_ALL_BONUS && ev.label === 'Alle Tagesaufgaben erledigt'));
  assert.ok(cash1.some((ev) => ev.type === 'cash' && ev.amount === STREAK_BONUS_STEP && ev.label === 'Serienbonus (1 Tage)'));
  let taskCash = 0;
  for (const ev of rest.events) {
    if (ev.type !== 'taskDone') continue;
    const reward = DAILY_TASK_DEFS[ev.taskId].reward;
    if (reward.kind === 'cash') taskCash += reward.amount;
  }
  assert.equal(cashTotal(rest.events), taskCash + DAILY_ALL_BONUS + STREAK_BONUS_STEP);
  assert.equal(save.streak, 1);
  assert.equal(save.bestStreak, 1);

  // Tag 2 direkt danach komplett: Serie 2, höherer Bonus.
  let day2 = syncDailyTasks(save, { day: 2, eligibility: FULL_ELIGIBILITY }).save;
  assert.equal(day2.streak, 1);
  const done2 = completeAll(day2, 2);
  day2 = done2.save;
  const ev2 = done2.events.find((ev) => ev.type === 'dayComplete');
  assert.ok(ev2 && ev2.type === 'dayComplete');
  assert.equal(ev2.streak, 2);
  assert.equal(ev2.streakCash, STREAK_BONUS_STEP * 2);
  assert.equal(day2.bestStreak, 2);
  assert.ok(streakBonusFor(2) > streakBonusFor(1));

  // Tag 3 nur halb erledigt, Tag 4 neu: Serie zurück auf 0.
  let day3 = syncDailyTasks(day2, { day: 3, eligibility: FULL_ELIGIBILITY }).save;
  day3 = completeTask(day3, day3.tasks[0]!.id, 3).save;
  const day4 = syncDailyTasks(day3, { day: 4, eligibility: FULL_ELIGIBILITY }).save;
  assert.equal(day4.streak, 0);
  assert.equal(day4.bestStreak, 2);
  // Neuer Abschluss startet wieder bei 1.
  const done4 = completeAll(day4, 4);
  const ev4 = done4.events.find((ev) => ev.type === 'dayComplete');
  assert.ok(ev4 && ev4.type === 'dayComplete');
  assert.equal(ev4.streak, 1);
});

/* ------------------------------------------------------------------ Wochenziel */

test('Wochenziel: 3 komplette Spieltage in 7 Spieltagen geben die große Belohnung genau einmal', () => {
  let save = startDay(1);
  const weeklyEvents: DailyEvent[] = [];
  for (let day = 1; day <= WEEKLY_GOAL_DAYS; day += 1) {
    if (day > 1) save = syncDailyTasks(save, { day, eligibility: FULL_ELIGIBILITY }).save;
    const done = completeAll(save, day);
    save = done.save;
    weeklyEvents.push(...done.events.filter((ev) => ev.type === 'weekly' || (ev.type === 'cash' && ev.label === 'Wochenziel erreicht')));
  }
  const weekly = weeklyEvents.filter((ev) => ev.type === 'weekly');
  assert.equal(weekly.length, 1);
  assert.equal(weekly[0]!.type === 'weekly' && weekly[0]!.cash, WEEKLY_REWARD);
  assert.equal(save.weekly.completedDays, WEEKLY_GOAL_DAYS);
  assert.equal(save.weekly.claimed, true);
  // Tag 4 komplett: keine zweite Wochenbelohnung.
  save = syncDailyTasks(save, { day: 4, eligibility: FULL_ELIGIBILITY }).save;
  const done4 = completeAll(save, 4);
  assert.equal(done4.events.some((ev) => ev.type === 'weekly'), false);
  save = done4.save;
  assert.equal(save.weekly.completedDays, 4);
  const view = dailyWeeklyView(save, 4);
  assert.equal(view.goalDays, WEEKLY_GOAL_DAYS);
  assert.equal(view.claimed, true);
  assert.equal(view.daysLeft, 4);

  // Nach 7 Tagen: neues Wochenfenster, Zähler und Anspruch zurück.
  const nextWeek = syncDailyTasks(save, { day: 8, eligibility: FULL_ELIGIBILITY }).save;
  assert.equal(nextWeek.weekly.startDay, 8);
  assert.equal(nextWeek.weekly.completedDays, 0);
  assert.equal(nextWeek.weekly.claimed, false);
  // Auch ein großer Sprung dreht das Fenster sauber weiter.
  const far = syncDailyTasks(save, { day: 29, eligibility: FULL_ELIGIBILITY }).save;
  assert.ok(far.weekly.startDay > 8 && far.weekly.startDay <= 29);
  assert.equal(far.weekly.claimed, false);
  assert.equal(far.weekly.completedDays, 0);
});

/* ------------------------------------------------------------------ Anti-Uhrzeitmanipulation / Save */

test('Uhrzeitmanipulation: zurückgedrehter Spieltag ändert nichts, großer Sprung setzt Serie zurück', () => {
  let save = startDay(10);
  const done = completeAll(save, 10);
  save = done.save;
  assert.equal(save.streak, 1);
  // Uhr zurück auf Tag 5: Aufgaben, Serie und Belohnungen bleiben unverändert.
  const back = syncDailyTasks(save, { day: 5, eligibility: FULL_ELIGIBILITY });
  assert.equal(back.changed, false);
  assert.equal(back.save.day, 10);
  assert.equal(back.save.streak, 1);
  assert.deepEqual(back.save.tasks, save.tasks);
  // Ereignis mit manipuliertem Tag 5 zählt nicht.
  const fake = recordDailyEvent(back.save, { day: 5, kind: 'tow', amount: 3 });
  assert.equal(fake.changed, false);
  // Vorwärtssprung über einen verpassten Tag: Serie 0, neue Aufgaben, kein Bonus.
  const jump = syncDailyTasks(back.save, { day: 12, eligibility: FULL_ELIGIBILITY });
  assert.equal(jump.changed, true);
  assert.equal(jump.save.day, 12);
  assert.equal(jump.save.streak, 0);
  assert.equal(jump.events.length, 0);
  assert.equal(jump.save.tasks.every((t) => t.progress === 0 && !t.done), true);
});

test('Save: alte Stände ohne dailyTasks bleiben lesbar, kaputte Werte werden bereinigt, Speichern/Laden erhält Stand', () => {
  const old = sanitizeSave({ version: 3, time: { hours: 12, day: 3 } });
  assert.deepEqual(old.dailyTasks, createDefaultDailyTasksSave());

  const dirty = sanitizeDailyTasksSave({
    day: 5,
    lastSeenDay: 9,
    tasks: [
      { id: 'tow3', progress: 999, done: false },
      { id: 'tow3', progress: 1 },
      { id: 'gibt-es-nicht', progress: 2 },
      { id: 'fish2', progress: -4 },
      { id: 'race-win', progress: 1 },
      { id: 'job1', progress: 1 },
    ],
    streak: -3,
    bestStreak: 12,
    weekly: { startDay: 1, completedDays: 99, claimed: 'ja' },
    discount: { pct: 999, untilDay: 8 },
    flags: { heistTableKnown: 'ja' },
  });
  assert.equal(dirty.day, 9, 'letzter gesehener Tag läuft vorwärts');
  assert.equal(dirty.tasks.length, DAILY_TASK_COUNT);
  assert.deepEqual(dirty.tasks.map((t) => t.id), ['tow3', 'fish2', 'race-win']);
  assert.equal(dirty.tasks[0]!.progress, DAILY_TASK_DEFS.tow3.target);
  assert.equal(dirty.tasks[0]!.done, true);
  assert.equal(dirty.streak, 0);
  assert.equal(dirty.bestStreak, 12);
  assert.equal(dirty.weekly.completedDays, WEEK_LENGTH_DAYS);
  assert.equal(dirty.weekly.claimed, false);
  assert.equal(dirty.discount?.pct, 50);
  assert.equal(dirty.flags.heistTableKnown, false);

  // Speichern/Laden über SaveManager.
  const storage = new MemoryStorage();
  const first = new SaveManager({ storage, browserTimer: false });
  const synced = startDay(2);
  const done = completeAll(synced, 2).save;
  first.updateDailyTasks(done);
  first.save('manual');
  const second = new SaveManager({ storage, browserTimer: false });
  assert.equal(second.status, 'ok');
  assert.equal(second.state.dailyTasks.day, 2);
  assert.equal(second.state.dailyTasks.streak, 1);
  assert.equal(second.state.dailyTasks.tasks.every((t) => t.done), true);
  assert.deepEqual(second.state.dailyTasks, sanitizeDailyTasksSave(done));
});

test('Flags: Planungstisch und Multiplayer werden einmal gesetzt und bleiben erhalten', () => {
  const base = createDefaultDailyTasksSave();
  assert.equal(base.flags.heistTableKnown, false);
  const a = markDailyFlag(base, 'heistTableKnown');
  assert.equal(a.changed, true);
  assert.equal(a.save.flags.heistTableKnown, true);
  assert.equal(a.save.flags.playedMultiplayer, false);
  const b = markDailyFlag(a.save, 'heistTableKnown');
  assert.equal(b.changed, false);
  const c = markDailyFlag(b.save, 'playedMultiplayer');
  assert.equal(c.changed, true);
  assert.equal(c.save.flags.playedMultiplayer, true);
  assert.equal(sanitizeDailyTasksSave(c.save).flags.playedMultiplayer, true);
  // Ansicht liefert Balken und Belohnungstexte.
  const views = dailyTaskViews(startDay(1));
  assert.equal(views.length, DAILY_TASK_COUNT);
  for (const view of views) {
    assert.ok(view.title.length > 0);
    assert.ok(view.rewardLabel.length > 0);
    assert.ok(view.fraction >= 0 && view.fraction <= 1);
  }
});

test('Vergünstigung: Rabatt senkt Ladenpreise und Texte, ohne rabatt bleibt alles gleich', () => {
  assert.equal(discountedShopPrice(100, 0), 100);
  assert.equal(discountedShopPrice(100, 20), 80);
  assert.equal(discountedShopPrice(15, 15), 13);
  assert.equal(discountedShopPrice(0, 20), 0);
  const ctx: ShopContext = {
    cash: 500,
    health: 50,
    maxHealth: 100,
    vehicle: null,
    wantedHeat: 0,
    weaponId: 'fists',
    owned: ['fists', 'pistol'],
    ammo: {
      fists: { magazine: 0, reserve: 0 },
      pistol: { magazine: 12, reserve: 24 },
      smg: { magazine: 0, reserve: 0 },
      shotgun: { magazine: 0, reserve: 0 },
      knife: { magazine: 0, reserve: 0 },
      bat: { magazine: 0, reserve: 0 },
      revolver: { magazine: 0, reserve: 0 },
      rifle: { magazine: 0, reserve: 0 },
      sniper: { magazine: 0, reserve: 0 },
      molotov: { magazine: 0, reserve: 0 },
      grenade: { magazine: 0, reserve: 0 },
      flashbang: { magazine: 0, reserve: 0 },
      smoke: { magazine: 0, reserve: 0 },
      pdw: { magazine: 0, reserve: 0 },
      micro: { magazine: 0, reserve: 0 },
      carbine: { magazine: 0, reserve: 0 },
      lmg: { magazine: 0, reserve: 0 },
      flare: { magazine: 0, reserve: 0 },
    } as unknown as ShopContext['ammo'],
  };
  const full = getShopOptions('weaponShop', ctx);
  const sale = getShopOptions('weaponShop', { ...ctx, discountPct: 20 });
  const buy = full.find((o) => o.enabled && o.price > 0);
  assert.ok(buy);
  const saleBuy = sale.find((o) => o.id === buy.id);
  assert.ok(saleBuy);
  assert.ok(saleBuy.price < buy.price);
  assert.ok(saleBuy.detail.includes(`(${saleBuy.price} $)`));
});
