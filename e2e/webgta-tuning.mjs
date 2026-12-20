// Browser-Test Tuning-Werkstatt (v6.1): Werkstatt öffnen, Tuning kaufen (Preis, Physikwerte,
// Save), Optik (Spoiler, Felgen, Unterbodenlicht, Zweifarbe), Nitro-Balken, neues Fahrzeug (Pirat GT),
// Handy-Formate 390x844 und 844x390, Screenshots unter docs/.
// Voraussetzungen wie in e2e/README.md (playwright, chromium, laufender Dev-Server).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3030/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'tuning-last-run.json');
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, ok, detail) {
  checks.push({ id, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 240) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openPage(browser, viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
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
  await sleep(500);
  return { ctx, page, logs };
}

async function runViewport(browser, label, viewport) {
  const { ctx, page, logs } = await openPage(browser, viewport);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);

  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 60000 });
  await sleep(1200);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());

  // Werkstatt öffnen: Auto an die Werkstatt stellen und Panel öffnen.
  const setup = await page.evaluate(() => {
    const g = window.__webgta;
    g.player.controller.addCash(20000);
    g.teleportPlayer(-231, 200, 0);
    const entry = g.vehicles.spawnVehicle('kestrel240', -231, 200, 0);
    g.vehicles.enterVehicle(entry);
    g.shops.openShop('workshop');
    return { cash: g.player.controller.cash, panelOpen: g.shops.isPanelOpen };
  });
  await sleep(500);
  check(`${label}: Werkstatt-Panel offen`, setup.panelOpen === true, setup);

  const ui = await page.evaluate(() => ({
    tabs: [...document.querySelectorAll('.wg-workshop__tab')].map((t) => t.textContent),
    canvas: !!document.querySelector('.wg-workshop__canvas'),
    tip: document.querySelector('.wg-workshop__tip')?.textContent ?? '',
  }));
  check(`${label}: 21 Kategorie-Reiter`, ui.tabs.length >= 21 && ui.tabs.includes('Unterbodenlicht') && ui.tabs.includes('Felgen'), ui.tabs.length);
  check(`${label}: Drehansicht-Vorschau und Kalle-Tipp sichtbar`, ui.canvas && /Kalle:/.test(ui.tip), { canvas: ui.canvas, tip: ui.tip.slice(0, 40) });
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-tuning-werkstatt-${label}.png`) });

  const clickText = async (sel, text) => {
    const ok = await page.evaluate(([s, t]) => {
      const el = [...document.querySelectorAll(s)].find((e) => e.textContent.includes(t));
      if (el) el.click();
      return !!el;
    }, [sel, text]);
    await sleep(150);
    return ok;
  };

  // Motor Stufe 3 kaufen (900 $, +25 % Antritt).
  await clickText('.wg-workshop__tab', 'Motor');
  const cashBefore = await page.evaluate(() => window.__webgta.player.controller.cash);
  await clickText('.wg-workshop__item', 'Rennmotor');
  await sleep(800);
  const engine = await page.evaluate(() => {
    const g = window.__webgta;
    const p = g.vehicles.active.physics;
    return {
      cash: g.player.controller.cash,
      engine: p.tuning.engine,
      accelMul: p.performance.accelMul,
      topSpeedMul: p.performance.topSpeedMul,
      saved: g.save.state.garage.tuning.kestrel240?.engine,
      msg: document.querySelector('.wg-workshop__msg')?.textContent ?? '',
    };
  });
  check(`${label}: Motor Stufe 3 gekauft (Geldabzug, Wirkung, Save)`, engine.cash === cashBefore - 900 && engine.engine === 3 && engine.accelMul > 1.24 && engine.saved === 3, engine);

  // Optik: GT-Flügel, Unterbodenlicht Neon Cyan, Renn-Mesh-Felgen.
  await clickText('.wg-workshop__tab', 'Spoiler');
  await clickText('.wg-workshop__item', 'GT-Flügel');
  await sleep(750);
  await clickText('.wg-workshop__tab', 'Unterbodenlicht');
  await clickText('.wg-workshop__item', 'Neon Cyan');
  await sleep(750);
  await clickText('.wg-workshop__tab', 'Felgen');
  await clickText('.wg-workshop__item', 'Renn-Mesh');
  await sleep(850);
  const optic = await page.evaluate(() => {
    const g = window.__webgta;
    const p = g.vehicles.active.physics;
    return { spoiler: p.tuning.spoiler, underglow: p.tuning.underglow, rimStyle: p.tuning.rimStyle, cash: g.player.controller.cash };
  });
  check(`${label}: Optik gekauft (Spoiler, Unterbodenlicht, Felgen)`, optic.spoiler === 'gt' && optic.underglow === 'cyan' && optic.rimStyle === 'mesh', optic);
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-tuning-optik-${label}.png`) });

  // Motor + Auspuff + Getriebe + Fahrwerk: Gesamtleistung bleibt gedeckelt (max. 1,35).
  const cap = await page.evaluate(() => {
    const g = window.__webgta;
    const p = g.vehicles.active.physics;
    g.vehicles.setTuning(g.vehicles.active, {
      ...p.tuning, exhaust: 2, gearbox: 2, suspension: 2, brakes: 2, tires: 'sport', rimSize: 2,
    });
    return { ...p.performance };
  });
  check(`${label}: Maximalwerte gedeckelt (+35 % Antritt)`, cap.accelMul <= 1.351 && cap.accelMul > 1.3 && cap.brakeMul <= 1.501 && cap.gripMul <= 1.451, cap);

  // Panel schließen, fahren und Nitro (Shift) mit Aufladebalken testen.
  await page.evaluate(() => window.__webgta.shops.closePanel());
  await page.keyboard.down('w');
  await sleep(2200);
  const drive = await page.evaluate(() => {
    const g = window.__webgta;
    return { speedKmh: g.getState().vehicle.speedKmh, nitro: g.vehicles.active.physics.nitro };
  });
  await page.keyboard.down('Shift');
  await sleep(800);
  const nitro = await page.evaluate(() => {
    const g = window.__webgta;
    return {
      active: g.vehicles.active.physics.nitroActive,
      nitro: g.vehicles.active.physics.nitro,
      speedKmh: g.getState().vehicle.speedKmh,
      bar: document.querySelector('.wg-nitro span')?.style.width ?? '',
    };
  });
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-tuning-nitro-${label}.png`) });
  await page.keyboard.up('Shift');
  await page.keyboard.up('w');
  check(`${label}: Fährt und Nitro zündet mit sinkendem Balken`, drive.speedKmh > 2 && nitro.active === true && nitro.nitro < drive.nitro && parseInt(nitro.bar, 10) < 100, { drive, nitro });

  // Neues Fahrzeug (Pirat GT) fahren.
  const newCar = await page.evaluate(() => {
    const g = window.__webgta;
    g.teleportPlayer(-205, 188, 0.4);
    const entry = g.vehicles.spawnVehicle('piratGT', -205, 188, 0.4);
    g.vehicles.enterVehicle(entry);
    return { name: g.vehicles.active.physics.spec.name, id: g.vehicles.active.physics.spec.id };
  });
  await page.keyboard.down('w');
  await sleep(1500);
  const newCarSpeed = await page.evaluate(() => window.__webgta.getState().vehicle.speedKmh);
  await page.keyboard.up('w');
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-tuning-neues-fahrzeug-${label}.png`) });
  check(`${label}: Pirat GT fährt`, newCar.id === 'piratGT' && newCarSpeed > 1, { newCar, newCarSpeed });

  const jsErrors = [...logs.pageErrors, ...logs.consoleErrors.filter((e) => !/401|WebSocket|favicon|503/i.test(e))];
  check(`${label}: keine JS-Spielefehler`, jsErrors.length === 0, jsErrors.slice(0, 3));

  await ctx.close();
}

const browser = await chromium.launch({ headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  await runViewport(browser, '390x844', { width: 390, height: 844 });
  await runViewport(browser, '844x390', { width: 844, height: 390 });
} finally {
  await browser.close();
}
const failed = checks.filter((c) => c.status === 'fail');
fs.writeFileSync(RESULT_FILE, JSON.stringify({ checks, at: new Date().toISOString() }, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün`);
process.exit(failed.length === 0 ? 0 : 1);
