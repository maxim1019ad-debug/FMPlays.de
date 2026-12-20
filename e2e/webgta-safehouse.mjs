// Browser-Test Garagen, Safehouses und Pausenmenü (v6.1):
// - Garage kaufen, Fahrzeug am Tor einlagern, in der Garage heraus holen und verkaufen
// - Safehouse: im Bett bis 8:00 schlafen (Schwarzblende, Auto-Save), Outfit im Kleiderschrank wechseln
// - Pausenmenü: Tabs, Karte mit Zoom, Wegpunkt per Tap, Taxi-Schnellreise, Statistiken, Speichern/Laden
// - keine JS-Fehler, Screenshots in docs/ (390x844 und 844x390)
// Voraussetzungen wie in e2e/README.md (playwright, chromium, laufender Dev-Server).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3030/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'safehouse-last-run.json');
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, ok, detail) {
  checks.push({ id, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 240) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openPage(browser, viewport, mobile) {
  const ctx = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'low' }));
    } catch { /* ignorieren */ }
  });
  await ctx.route(/\.(webp|jpg|jpeg|png|hdr|exr)$/i, (route) => route.abort());
  const page = await ctx.newPage();
  const logs = { consoleErrors: [], pageErrors: [], httpErrors: [] };
  page.on('console', (m) => { if (m.type() === 'error') logs.consoleErrors.push(m.text().slice(0, 240)); });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e).slice(0, 240)));
  page.on('response', (r) => { if (r.status() >= 400) logs.httpErrors.push(`${r.status()} ${r.url()}`); });
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true, null, { timeout: 300000 });
  await sleep(600);
  return { ctx, page, logs };
}

async function screenshot(page, name) {
  const file = path.join(ROOT, 'docs', name);
  await page.screenshot({ path: file });
  return path.relative(ROOT, file);
}

async function startGame(page) {
  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1600);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());
  await sleep(300);
}

async function runViewport(browser, label, viewport, mobile) {
  const { ctx, page, logs } = await openPage(browser, viewport, mobile);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);
  await startGame(page);

  // ============================================================ Garagen
  await page.evaluate(() => {
    const w = window.__webgta;
    w.player.controller.addCash(20000);
    w.player.controller.teleport(-234, 0.3, 400, Math.PI / 2);
  });
  await sleep(1200);
  const garageHint = await page.evaluate(() => {
    const el = document.querySelector('.wg-interior-hint');
    return !!el && !el.hidden ? el.textContent : null;
  });
  check(`${label}: Garagen-Hinweis an der Hafengarage`, !!garageHint && /Hafengarage|Garage/.test(garageHint), garageHint);
  await page.evaluate(() => document.querySelector('.wg-interior-hint')?.click());
  await sleep(500);
  const purchase = await page.evaluate(() => ({
    open: !document.querySelector('.wg-safehouse-panel')?.hidden,
    buy: document.querySelector('.wg-safehouse-buy')?.textContent ?? '',
    disabled: document.querySelector('.wg-safehouse-buy')?.disabled === true,
    cash: Math.round(window.__webgta.player.controller.cash),
  }));
  check(`${label}: Garagen-Kaufpanel öffnet`, purchase.open && !purchase.disabled && /Kaufen/.test(purchase.buy), purchase);
  await page.evaluate(() => document.querySelector('.wg-safehouse-buy')?.click());
  await sleep(1200);
  const bought = await page.evaluate(() => {
    const w = window.__webgta;
    return {
      owned: w.garages.owned(),
      inside: w.interiors.isInside,
      panel: !document.querySelector('.wg-garage-panel')?.hidden,
      cash: Math.round(w.player.controller.cash),
    };
  });
  check(
    `${label}: Garage gekauft (−900 $), betreten, Verwaltung sichtbar`,
    bought.owned.includes('hafen-garage') && bought.inside === true && bought.panel === true && bought.cash === purchase.cash - 900,
    bought,
  );
  await screenshot(page, `webgta-safehouse-garage-${label}.png`);

  // Auto am Tor einlagern
  await page.evaluate(() => {
    const w = window.__webgta;
    w.interiors.forceLeave();
    if (w.vehicles.active) w.vehicles.exitVehicle();
    w.player.controller.teleport(-229.2, 0.2, 400, 0);
  });
  await sleep(600);
  await page.evaluate(() => {
    const w = window.__webgta;
    const entry = w.vehicles.spawnVehicle('kestrel240', -229.2, 400, Math.PI / 2);
    w.vehicles.enterVehicle(entry);
  });
  await sleep(900);
  const storeHint = await page.waitForFunction(
    () => { const el = document.querySelector('.wg-interior-hint'); return !!el && !el.hidden && /einlagern/i.test(el.textContent || ''); },
    null,
    { timeout: 8000 },
  ).then(() => true).catch(() => false);
  const storeHintText = await page.evaluate(() => {
    const el = document.querySelector('.wg-interior-hint');
    return el && !el.hidden ? el.textContent : null;
  });
  check(`${label}: Fahrzeug am Garagentor einlagern-Hinweis`, storeHint, storeHintText);
  if (storeHint) await page.evaluate(() => document.querySelector('.wg-interior-hint')?.click());
  await sleep(900);
  const stored = await page.evaluate(() => {
    const w = window.__webgta;
    const list = w.garages.stored('hafen-garage');
    return { list, active: !!w.vehicles.active, plate: list[0]?.plate ?? null };
  });
  check(
    `${label}: Fahrzeug eingelagert (Kennzeichen, Zustand, aus dem Verkehr)`,
    stored.list.length === 1 && stored.list[0].specId === 'kestrel240' && /^NB-[A-Z]{2} \d{3}$/.test(stored.plate ?? '') && stored.list[0].health > 0 && stored.active === false,
    { length: stored.list.length, plate: stored.plate, active: stored.active },
  );

  // Herausholen in der Garage
  await page.evaluate(() => window.__webgta.interiors.enterGarage('hafen-garage'));
  await sleep(1400);
  const takeBtn = await page.waitForSelector('.wg-garage-take', { timeout: 8000 }).catch(() => null);
  check(`${label}: Eingelagertes Auto in der Garage mit Herausholen-Knopf`, !!takeBtn);
  if (takeBtn) await takeBtn.click();
  await sleep(2200);
  const retrieved = await page.evaluate(() => {
    const w = window.__webgta;
    const a = w.vehicles.active;
    return {
      stored: w.garages.stored('hafen-garage').length,
      active: !!a,
      inside: w.interiors.isInside,
      x: a ? Math.round(a.physics.x) : null,
      z: a ? Math.round(a.physics.z) : null,
    };
  });
  check(
    `${label}: Herausholen spawnt Auto am Tor`,
    retrieved.stored === 0 && retrieved.active === true && retrieved.inside === false && Math.abs((retrieved.x ?? 999) + 229) < 12 && Math.abs((retrieved.z ?? 999) - 400) < 12,
    retrieved,
  );

  // Verkaufen zum halben Preis: das herausgeholte Auto am Tor erneut einlagern, dann verkaufen.
  const hintAgain = await page.waitForFunction(
    () => { const el = document.querySelector('.wg-interior-hint'); return !!el && !el.hidden && /einlagern/i.test(el.textContent || ''); },
    null,
    { timeout: 8000 },
  ).then(() => true).catch(() => false);
  if (hintAgain) await page.evaluate(() => document.querySelector('.wg-interior-hint')?.click());
  await sleep(800);
  await page.evaluate(() => window.__webgta.interiors.enterGarage('hafen-garage'));
  await sleep(900);
  const cashBeforeSell = await page.evaluate(() => Math.round(window.__webgta.player.controller.cash));
  const sellBtn = await page.$('.wg-garage-sell');
  if (sellBtn) await sellBtn.click();
  await sleep(600);
  const sold = await page.evaluate(() => {
    const w = window.__webgta;
    return { stored: w.garages.stored('hafen-garage').length, cash: Math.round(w.player.controller.cash), inside: w.interiors.isInside };
  });
  check(
    `${label}: Verkaufen entfernt Auto und zahlt Geld aus`,
    !!sellBtn && sold.stored === 0 && sold.cash > cashBeforeSell && sold.inside === true,
    { cashBeforeSell, sold },
  );
  await page.evaluate(() => window.__webgta.interiors.forceLeave());
  await sleep(1200);

  // ============================================================ Safehouse: Kaufen, Schlafen, Outfit
  await page.evaluate(() => {
    const w = window.__webgta;
    w.player.controller.teleport(-234, 0.3, 280, Math.PI / 2);
  });
  await sleep(1200);
  await page.evaluate(() => document.querySelector('.wg-interior-hint')?.click());
  await sleep(500);
  await page.evaluate(() => document.querySelector('.wg-safehouse-buy')?.click());
  await sleep(1400);
  const safe = await page.evaluate(() => {
    const w = window.__webgta;
    return { owned: w.save.state.safehouses.owned, inside: w.interiors.isInside, insideId: w.interiors.insideId };
  });
  check(`${label}: Wohnung Bude am Eisenkai gekauft und betreten`, safe.owned.includes('bude-eisenkai') && safe.inside === true, safe);

  // Schlafen bis 8:00 Uhr
  await page.evaluate(() => window.__webgta.setTime(23));
  await sleep(500);
  await page.evaluate(() => window.__webgta.player.controller.teleport(-2.2, 0.1, -1.2, 0));
  await sleep(700);
  const bedHint = await page.waitForFunction(
    () => { const el = document.querySelector('.wg-interior-hint'); return !!el && !el.hidden && /Schlafen|Bett/i.test(el.textContent || ''); },
    null,
    { timeout: 8000 },
  ).then(() => true).catch(() => false);
  const sleepBefore = await page.evaluate(() => ({
    hours: window.__webgta.getState().hours,
    savedAt: window.__webgta.save.state.savedAt,
    health: window.__webgta.player.controller.health,
  }));
  if (bedHint) await page.evaluate(() => document.querySelector('.wg-interior-hint')?.click());
  await sleep(400);
  const fadeVisible = await page.evaluate(() => {
    const el = document.querySelector('.wg-interior-fade');
    return !!el && !el.hidden;
  });
  await sleep(2600);
  const slept = await page.evaluate(() => {
    const w = window.__webgta;
    return {
      hours: w.getState().hours,
      day: w.getState().day,
      time: w.save.state.time,
      savedAt: w.save.state.savedAt,
      health: w.player.controller.health,
      maxHealth: w.player.controller.maxHealth,
      toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
    };
  });
  check(
    `${label}: Im Bett bis 8:00 geschlafen (Schwarzblende, Tag +1, Auto-Save)`,
    bedHint && fadeVisible && Math.abs(slept.hours - 8) < 0.05 && Math.abs(slept.time.hours - 8) < 0.05 && slept.day === 2 && slept.time.day === 2 && slept.savedAt > sleepBefore.savedAt && slept.health === slept.maxHealth,
    { bedHint, fadeVisible, sleepBefore, slept },
  );

  // Kleiderschrank: Outfit wechseln
  await page.evaluate(() => window.__webgta.player.controller.teleport(2.6, 0.1, 0.8, 0));
  await sleep(700);
  const lockerHint = await page.waitForFunction(
    () => { const el = document.querySelector('.wg-interior-hint'); return !!el && !el.hidden && /Waffenschrank|Kleiderschrank/i.test(el.textContent || ''); },
    null,
    { timeout: 8000 },
  ).then(() => true).catch(() => false);
  if (lockerHint) await page.evaluate(() => document.querySelector('.wg-interior-hint')?.click());
  await sleep(600);
  const outfitButtons = await page.evaluate(() => Array.from(document.querySelectorAll('.wg-safehouse-outfit')).map((b) => b.dataset.outfit));
  const neonBtn = await page.$('.wg-safehouse-outfit[data-outfit="neon"]');
  if (neonBtn) await neonBtn.click();
  await sleep(400);
  const outfit = await page.evaluate(() => {
    const w = window.__webgta;
    return {
      save: w.save.state.appearance.outfit,
      current: w.outfits.current(),
      rig: w.player.rig.outfit?.id ?? null,
      activeBtn: document.querySelector('.wg-safehouse-outfit.is-active')?.dataset.outfit ?? null,
    };
  });
  check(
    `${label}: Kleiderschrank zeigt 6 Outfits, Wechsel auf Neon sichtbar an der Figur`,
    lockerHint && outfitButtons.length === 6 && outfitButtons.includes('neon') && outfit.save === 'neon' && outfit.current === 'neon' && outfit.rig === 'neon' && outfit.activeBtn === 'neon',
    { lockerHint, count: outfitButtons.length, outfit },
  );
  await screenshot(page, `webgta-safehouse-outfits-${label}.png`);
  await page.evaluate(() => document.querySelector('.wg-safehouse-locker .wg-safehouse-close')?.click());
  await sleep(300);
  await page.evaluate(() => window.__webgta.interiors.leave());
  await sleep(1400);
  const outside = await page.evaluate(() => window.__webgta.interiors.isInside === false);
  check(`${label}: Wohnung verlassen`, outside);

  // ============================================================ Pausenmenü mit Tabs & Karte
  // Für die Taxi-Reise etwas abseits der Wohnung stehen, damit die Fahrt sichtbar Strecke macht.
  await page.evaluate(() => window.__webgta.teleportPlayer(-234, 400, 0));
  await sleep(600);
  await page.evaluate(() => document.querySelector('.wg-pause-btn')?.click());
  await sleep(900);
  const pause = await page.evaluate(() => ({
    open: !document.querySelector('.wg-menu--pause')?.hidden,
    tabs: Array.from(document.querySelectorAll('[data-wg-tab]')).map((b) => b.dataset.wgTab),
    mapVisible: !!document.querySelector('.wg-pausemap__canvas') && document.querySelector('.wg-pausemap__canvas').getBoundingClientRect().width > 100,
    active: document.querySelector('[data-wg-tab].is-active')?.dataset.wgTab ?? null,
    taxi: Array.from(document.querySelectorAll('.wg-taxi-item')).map((b) => b.textContent),
    taxiIds: Array.from(document.querySelectorAll('.wg-taxi-item')).map((b) => b.dataset.taxi),
  }));
  check(
    `${label}: Pausenmenü mit 5 Tabs, Karte sichtbar, Taxi-Ziele`,
    pause.open && pause.tabs.join(',') === 'karte,missionen,stats,settings,save' && pause.active === 'karte' && pause.mapVisible && pause.taxi.length >= 4 && pause.taxiIds.includes('safe-bude-eisenkai') && pause.taxiIds.includes('garage-hafen-garage') && pause.taxiIds.includes('poi-ammuNeon') && pause.taxiIds.includes('poi-autohaus'),
    { open: pause.open, tabs: pause.tabs, active: pause.active, mapVisible: pause.mapVisible, taxiCount: pause.taxi.length, taxiIds: pause.taxiIds },
  );

  // Zoom +/−
  const zoomBefore = await page.evaluate(() => document.querySelector('.wg-pausemap__zoom')?.textContent ?? '');
  await page.evaluate(() => document.querySelectorAll('.wg-pausemap__btn')[0]?.click());
  await sleep(250);
  const zoomIn = await page.evaluate(() => document.querySelector('.wg-pausemap__zoom')?.textContent ?? '');
  await page.evaluate(() => document.querySelectorAll('.wg-pausemap__btn')[1]?.click());
  await page.evaluate(() => document.querySelectorAll('.wg-pausemap__btn')[1]?.click());
  await sleep(250);
  const zoomOut = await page.evaluate(() => document.querySelector('.wg-pausemap__zoom')?.textContent ?? '');
  check(`${label}: Karten-Zoom +/− ändert den Maßstab`, zoomBefore.includes('100') && zoomIn.includes('135') && zoomOut.includes('74'), { zoomBefore, zoomIn, zoomOut });

  // Wegpunkt per Tap auf die Karte
  const canvasBox = await page.evaluate(() => {
    const r = document.querySelector('.wg-pausemap__canvas').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(canvasBox.x, canvasBox.y);
  await sleep(400);
  const wp = await page.evaluate(() => window.__webgta.save.state.phone.waypoint);
  check(`${label}: Tippen auf die Karte setzt Wegpunkt`, !!wp && Number.isFinite(wp.x) && Number.isFinite(wp.z), wp);
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('.wg-pausemap__btn')).find((b) => /Wegpunkt/.test(b.textContent || ''));
    btn?.click();
  });
  await sleep(400);
  const wpCleared = await page.evaluate(() => window.__webgta.save.state.phone.waypoint);
  check(`${label}: Wegpunkt löschen entfernt ihn`, wpCleared === null, wpCleared);
  await screenshot(page, `webgta-safehouse-pause-${label}.png`);

  // Taxi-Schnellreise
  const beforeTaxi = await page.evaluate(() => {
    const w = window.__webgta;
    const p = w.player.controller.position;
    return { cash: w.player.controller.cash, x: p.x, z: p.z };
  });
  await page.evaluate(() => document.querySelector('.wg-taxi-item[data-taxi="safe-bude-eisenkai"]')?.click());
  await sleep(2400);
  const afterTaxi = await page.evaluate(() => {
    const w = window.__webgta;
    const p = w.player.controller.position;
    return {
      cash: w.player.controller.cash,
      x: p.x,
      z: p.z,
      pauseOpen: !document.querySelector('.wg-menu--pause')?.hidden,
      playing: w.ui?.isPlaying === true,
      inside: w.interiors.isInside,
    };
  });
  const moved = Math.hypot(afterTaxi.x - beforeTaxi.x, afterTaxi.z - beforeTaxi.z);
  check(
    `${label}: Taxi-Schnellreise kostet Geld, reist und setzt das Spiel fort`,
    afterTaxi.cash < beforeTaxi.cash && beforeTaxi.cash - afterTaxi.cash <= 90 && moved > 5 && afterTaxi.pauseOpen === false && afterTaxi.playing && afterTaxi.inside === false,
    { beforeTaxi: { ...beforeTaxi, cash: Math.round(beforeTaxi.cash) }, afterTaxi: { ...afterTaxi, cash: Math.round(afterTaxi.cash) }, moved: Math.round(moved) },
  );

  // Tabs Missionen, Statistiken, Einstellungen, Speichern/Laden
  await page.evaluate(() => document.querySelector('.wg-pause-btn')?.click());
  await sleep(600);
  await page.evaluate(() => document.querySelector('[data-wg-tab="missionen"]')?.click());
  await sleep(300);
  const missions = await page.evaluate(() => ({
    visible: !document.querySelector('[data-wg-panel="missionen"]')?.hidden,
    count: document.querySelectorAll('.wg-pause-mission').length,
  }));
  check(`${label}: Tab Missionen listet Story, Missionen und Jobs`, missions.visible && missions.count >= 6, missions);

  await page.evaluate(() => document.querySelector('[data-wg-tab="stats"]')?.click());
  await sleep(300);
  const stats = await page.evaluate(() => ({
    visible: !document.querySelector('[data-wg-panel="stats"]')?.hidden,
    labels: Array.from(document.querySelectorAll('.wg-stats-grid dt')).map((el) => el.textContent),
  }));
  const wantedLabels = ['Spielzeit', 'Distanz zu Fuß', 'Distanz Auto', 'Verdientes Geld', 'Missionen', 'Rennen', 'Jobs', 'Fahndungen entkommen', 'Verhaftungen', 'Fahrzeuge', 'Kiezpakete'];
  check(`${label}: Tab Statistiken zeigt alle neuen Zähler`, stats.visible && wantedLabels.every((l) => stats.labels.includes(l)), { visible: stats.visible, labels: stats.labels });

  await page.evaluate(() => document.querySelector('[data-wg-tab="settings"]')?.click());
  await sleep(300);
  const settings = await page.evaluate(() => {
    const panel = document.querySelector('[data-wg-panel="settings"]');
    return { visible: !panel?.hidden, hasSliders: (panel?.querySelectorAll('input[type="range"]').length ?? 0) >= 3, hasPresets: (panel?.querySelectorAll('.wg-preset-btn').length ?? 0) >= 4 };
  });
  check(`${label}: Tab Einstellungen bündelt Grafik, Lautstärke, Touch`, settings.visible && settings.hasSliders && settings.hasPresets, settings);

  await page.evaluate(() => document.querySelector('[data-wg-tab="save"]')?.click());
  await sleep(300);
  const saveTab = await page.evaluate(() => {
    const panel = document.querySelector('[data-wg-panel="save"]');
    return {
      visible: !panel?.hidden,
      info: panel?.querySelector('.wg-save-info')?.textContent ?? '',
      hasSave: !!panel?.querySelector('.wg-save-now'),
      hasLoad: !!panel?.querySelector('.wg-load-last'),
      hasRestart: !!panel?.querySelector('.wg-pause-restart'),
    };
  });
  await page.evaluate(() => document.querySelector('.wg-save-now')?.click());
  await sleep(400);
  const saveMsg = await page.evaluate(() => document.querySelector('.wg-save-msg')?.textContent ?? '');
  check(
    `${label}: Tab Speichern/Laden mit Info, Speichern, Laden, Neustart`,
    saveTab.visible && /Letzter Spielstand/.test(saveTab.info) && saveTab.hasSave && saveTab.hasLoad && saveTab.hasRestart && /gespeichert/i.test(saveMsg),
    { ...saveTab, saveMsg },
  );
  await page.evaluate(() => document.querySelector('.wg-load-last')?.click());
  await sleep(1200);
  const loaded = await page.evaluate(() => {
    const w = window.__webgta;
    return {
      playing: w.ui?.isPlaying === true,
      pauseOpen: !document.querySelector('.wg-menu--pause')?.hidden,
      owned: w.garages.owned(),
      outfit: w.outfits.current(),
    };
  });
  check(`${label}: Letzten Spielstand laden setzt Spiel fort (Garage & Outfit bleiben)`, loaded.playing && loaded.pauseOpen === false && loaded.owned.includes('hafen-garage') && loaded.outfit === 'neon', loaded);

  // Abgebrochene Bild-Assets (Test spart Ladezeit) erzeugen erwartete "Failed to load resource"-Meldungen.
  const realErrors = {
    pageErrors: logs.pageErrors,
    consoleErrors: logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m)),
  };
  check(`${label}: keine JS-Fehler`, realErrors.pageErrors.length === 0 && realErrors.consoleErrors.length === 0, realErrors);
  await ctx.close();
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  await runViewport(browser, '390x844', { width: 390, height: 844 }, true);
  await runViewport(browser, '844x390', { width: 844, height: 390 }, true);
} finally {
  await browser.close();
}
const failed = checks.filter((c) => c.status === 'fail');
fs.writeFileSync(RESULT_FILE, JSON.stringify({ at: new Date().toISOString(), checks }, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün.`);
process.exit(failed.length === 0 ? 0 : 1);
