// Browser-Test Luft- & Wasserfahrzeuge (v6.1): Boot und Helikopter einsteigen, starten, bewegen,
// HUD/Höhenanzeige, Rennen starten, keine JS-Fehler. Zwei Handy-Formate, Screenshots unter docs/.
// Voraussetzungen wie in e2e/README.md (playwright, chromium, laufender Dev-Server).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3005/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'airwater-last-run.json');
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
  page.on('console', (m) => { if (m.type() === 'error') logs.consoleErrors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e).slice(0, 300)));
  page.on('response', (r) => { if (r.status() >= 400) logs.httpErrors.push(`${r.status()} ${r.url()}`); });
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true, null, { timeout: 300000 });
  await sleep(600);
  return { ctx, page, logs };
}

const awState = (page) => page.evaluate(() => window.__webgta.airwater.getState());

async function runViewport(browser, label, viewport, mobile) {
  const { ctx, page, logs } = await openPage(browser, viewport, mobile);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);

  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1500);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());

  // 1) Fahrzeuge und NPC-Verkehr sind angelegt.
  const initial = await awState(page);
  check(`${label}: Boote und Fluggeräte angelegt`, initial.entries.length >= 9, initial.entries.map((e) => e.id));
  check(`${label}: NPC-Boote auf Niedrig-Grafik sparsam vorhanden`, initial.npcBoats >= 1 && initial.npcBoats <= 3, initial.npcBoats);
  const boatSpawn = initial.entries.find((e) => e.id === 'boot-speedboat-hafen');
  check(`${label}: Motorboot liegt im Wasser am Hafensteg`, !!boatSpawn && boatSpawn.type === 'boat' && boatSpawn.z > 700, boatSpawn);

  // 2) Boot in der Nähe (Steg) einsteigen, Gas geben, bewegen.
  const enteredBoat = await page.evaluate(() => window.__webgta.airwater.enterNear(-228, 752));
  await sleep(400);
  let st = await awState(page);
  check(`${label}: Boot am Steg betretbar`, enteredBoat && st.activeId === 'boot-speedboat-hafen', { enteredBoat, activeId: st.activeId });
  const hudVisible = await page.evaluate(() => {
    const hud = document.querySelector('.wg-aw');
    return hud ? { hidden: hud.hidden, title: hud.querySelector('.wg-aw__title')?.textContent ?? '' } : null;
  });
  check(`${label}: Boot-HUD sichtbar`, !!hudVisible && hudVisible.hidden === false, hudVisible);

  const boatBefore = await awState(page);
  await page.keyboard.down('w');
  await sleep(3500);
  const boatMid = await awState(page);
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-airwater-boot-${label}.png`) });
  await page.keyboard.up('w');
  const boatMoved = Math.hypot(boatMid.x - boatBefore.x, boatMid.z - boatBefore.z);
  check(`${label}: Boot startet und fährt (Speedboat)`, boatMid.activeId === 'boot-speedboat-hafen' && boatMid.speedKmh > 5 && boatMoved > 0.4, {
    speedKmh: Math.round(boatMid.speedKmh),
    moved: Number(boatMoved.toFixed(2)),
  });

  // 3) Bootsrennen startet und lässt sich wieder verlassen.
  const raceStarted = await page.evaluate(() => window.__webgta.airwater.startRace('boat'));
  await sleep(500);
  st = await awState(page);
  check(`${label}: Bootsrennen startet`, raceStarted && st.raceId === 'boat', { raceId: st.raceId, status: st.raceStatus });
  const boatExit = await page.evaluate(() => window.__webgta.airwater.exit());
  await sleep(300);
  st = await awState(page);
  check(`${label}: Aus Boot aussteigen`, boatExit && st.activeId === null && st.raceStatus === null, { activeId: st.activeId, raceId: st.raceId });

  // 4) Helikopter am Flughafen-Helipad: Rotor/Kollektiv hoch, abheben, vorwärts fliegen.
  const enteredHeli = await page.evaluate(() => window.__webgta.airwater.enterById('air-heli-airport'));
  await sleep(400);
  st = await awState(page);
  check(`${label}: Helikopter am Helipad betretbar`, enteredHeli && st.activeId === 'air-heli-airport', { enteredHeli, activeId: st.activeId });
  await page.keyboard.down('Space');
  await sleep(3200);
  const heliUp = await awState(page);
  const hudHeli = await page.evaluate(() => {
    const alt = document.querySelector('.wg-aw__alt');
    const speed = document.querySelector('.wg-aw__speed');
    return { altHidden: alt ? alt.hidden : null, altText: document.querySelector('.wg-aw__alt-value')?.textContent ?? '', speed: speed?.textContent ?? '' };
  });
  check(`${label}: Helikopter hebt mit Kollektiv ab`, heliUp.activeId === 'air-heli-airport' && heliUp.altitudeAgl > 0.3, {
    altitudeAgl: Number(heliUp.altitudeAgl.toFixed(2)),
  });
  check(`${label}: Höhenanzeige im HUD sichtbar`, hudHeli.altHidden === false && /m/.test(hudHeli.altText), hudHeli);
  await page.keyboard.up('Space');
  const heliBefore = await awState(page);
  await page.keyboard.down('w');
  await sleep(2500);
  const heliMove = await awState(page);
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-airwater-heli-${label}.png`) });
  await page.keyboard.up('w');
  const heliMoved = Math.hypot(heliMove.x - heliBefore.x, heliMove.z - heliBefore.z);
  check(`${label}: Helikopter fliegt vorwärts`, heliMove.activeId === 'air-heli-airport' && (heliMove.speedKmh > 2 || heliMoved > 0.3), {
    speedKmh: Math.round(heliMove.speedKmh),
    moved: Number(heliMoved.toFixed(2)),
    altitudeAgl: Number(heliMove.altitudeAgl.toFixed(2)),
  });
  const heliExit = await page.evaluate(() => window.__webgta.airwater.exit());
  await sleep(300);
  st = await awState(page);
  check(`${label}: Aus Helikopter aussteigen`, heliExit && st.activeId === null, { activeId: st.activeId });

  // 5) Keine JS-/Netzwerkfehler.
  const realConsoleErrors = logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m));
  check(`${label}: keine JS-Fehler in der Konsole`, realConsoleErrors.length === 0, realConsoleErrors.slice(0, 3));
  check(`${label}: keine unbehandelten Seitenfehler`, logs.pageErrors.length === 0, logs.pageErrors.slice(0, 3));
  check(`${label}: keine HTTP-Fehler >= 400`, logs.httpErrors.length === 0, logs.httpErrors.slice(0, 3));

  await ctx.close();
}

const browser = await chromium.launch({ headless: true });
try {
  await runViewport(browser, '390x844', { width: 390, height: 844 }, true);
  await runViewport(browser, '844x390', { width: 844, height: 390 }, true);
} finally {
  await browser.close();
}

const failed = checks.filter((c) => c.status === 'fail');
fs.writeFileSync(RESULT_FILE, JSON.stringify({ finishedAt: new Date().toISOString(), checks }, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün.`);
if (failed.length > 0) process.exit(1);
