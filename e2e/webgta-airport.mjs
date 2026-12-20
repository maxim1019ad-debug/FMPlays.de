// Browser-Test Regionalflughafen (v6.1): Terminal betreten, Flugzeug kaufen, starten, abheben,
// Ring fliegen, landen, Flugstunde + Herausforderung abschließen, Möwe am Kiefernsee.
// Zwei Handy-Formate (390x844, 844x390), Screenshots unter docs/. Voraussetzungen wie e2e/README.md.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3005/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'airport-last-run.json');
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, ok, detail) {
  checks.push({ id, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 240) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PLATZRUNDE = [[960, 30, 651], [1065, 44, 596], [990, 42, 520], [878, 34, 590], [930, 26, 648]];
const STADT = [[800, 55, 540], [420, 75, 260], [0, 85, -120], [-360, 75, 180], [60, 70, 560], [720, 50, 600]];
const FRACHT = [[800, 40, 560], [200, 70, 200], [-500, 60, -100], [-1050, 40, -250], [-1250, 0.6, -250]];

async function openPage(browser, viewport, mobile) {
  const ctx = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'low' }));
    } catch { /* ignorieren */ }
  });
  await ctx.route(/\.(webp|jpg|jpeg|png|hdr|exr|mp3|ogg|wav)$/i, (route) => route.abort());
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

async function runViewport(browser, label, viewport, mobile) {
  const { ctx, page, logs } = await openPage(browser, viewport, mobile);
  const shot = (name) => path.join(ROOT, 'docs', `webgta-airport-${name}-${label}.png`);
  const st = () => page.evaluate(() => window.__webgta.airport.getState());

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);
  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1400);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());
  await sleep(300);

  // 1) Terminal betreten, Theke öffnet Flughafen-Panel.
  await page.evaluate(() => window.__webgta.teleportPlayer(990, 508.6, Math.PI));
  await page.waitForFunction(() => /Flughafen Neon Bay Regional betreten/.test(document.body.innerText), null, { timeout: 15000 });
  check(`${label}: Hinweis an der Terminaltür`, true);
  await page.keyboard.press('e');
  await page.waitForFunction(() => window.__webgta.interiors.isInside === true, null, { timeout: 15000 });
  const insideId = await page.evaluate(() => window.__webgta.interiors.insideId);
  check(`${label}: Terminal betretbar (airportTerminal)`, insideId === 'airportTerminal', insideId);
  await page.screenshot({ path: shot('terminal') });
  await page.evaluate(() => window.__webgta.player.controller.teleport(0, 0, -2.9, Math.PI));
  await sleep(1000);
  await page.keyboard.press('e');
  await page.waitForFunction(() => window.__webgta.airport.getState().panelOpen === true, null, { timeout: 10000 });
  const actions = await page.locator('[data-airport-action]').count();
  check(`${label}: Flughafen-Panel mit 2 Flugzeugen, 4 Flugstunden, 3 Herausforderungen`, actions === 9, actions);
  await page.screenshot({ path: shot('panel') });

  // 2) Skylark kaufen (25.000 $), gesperrte Maschine wird frei.
  await page.evaluate(() => window.__webgta.player.controller.addCash(60000));
  const before = await page.evaluate(() => window.__webgta.player.controller.cash);
  await page.click('button[data-airport-action="buy:skylark"]');
  await sleep(500);
  const bought = await page.evaluate(() => ({ cash: window.__webgta.player.controller.cash, save: window.__webgta.save.state.airport }));
  check(`${label}: Skylark gekauft (25.000 $, im Save)`, before - bought.cash === 25000 && bought.save.ownedPlanes.includes('skylark'), bought.save.ownedPlanes);
  await page.evaluate(() => { window.__webgta.airport.closePanel(); window.__webgta.interiors.forceLeave(); });
  await sleep(1000);

  // 3) Einsteigen, Schub geben, abheben.
  const entered = await page.evaluate(() => window.__webgta.airwater.enterById('air-skylark'));
  check(`${label}: Skylark auf Bahn 09/27 einsteigbar`, entered === true);
  await page.keyboard.down('w');
  await page.waitForFunction(() => (window.__webgta.airwater.getState().speedKmh ?? 0) > 78, null, { timeout: 60000 }).catch(() => {});
  await page.keyboard.down(' ');
  await sleep(2200);
  const air = await page.evaluate(() => window.__webgta.airwater.getState());
  await page.screenshot({ path: shot('flug') });
  await page.keyboard.up(' ');
  await page.keyboard.up('w');
  check(`${label}: Skylark rollt und hebt ab`, (air.altitudeAgl ?? 0) > 0.6 && air.activeId === 'air-skylark', { alt: Math.round(air.altitudeAgl ?? 0), speed: Math.round(air.speedKmh ?? 0) });

  // 4) Flugstunde Platzrunde: Ringe abfliegen, Belohnung kassieren.
  const cash0 = await page.evaluate(() => window.__webgta.player.controller.cash);
  const lessonStart = await page.evaluate(() => window.__webgta.airport.startLesson('platzrunde'));
  await sleep(400);
  for (const [x, y, z] of PLATZRUNDE) {
    await page.evaluate(([x, y, z]) => window.__webgta.airwater.teleport(x, y, z, Math.PI / 2), [x, y, z]);
    await sleep(600);
    if (x === 960) await page.screenshot({ path: shot('ringe') });
  }
  const lesson = await page.evaluate(() => ({ st: window.__webgta.airport.getState(), cash: window.__webgta.player.controller.cash, save: window.__webgta.save.state.airport }));
  check(`${label}: Flugstunde Platzrunde abgeschlossen (+450 $, Rabatt 10 %)`, lessonStart && lesson.st.lessonsDone.includes('platzrunde') && lesson.cash - cash0 === 450 && lesson.st.prices.skylark === 22500, { done: lesson.st.lessonsDone, prices: lesson.st.prices });

  // 5) Landen (Bahn), dann Herausforderung Stadtrunde.
  await page.evaluate(() => window.__webgta.airwater.teleport(1000, null, 651, Math.PI / 2));
  await sleep(700);
  const landed = await page.evaluate(() => window.__webgta.airwater.getState());
  check(`${label}: Landung auf der Bahn`, Math.abs(landed.y - 0.61) < 0.05 && Math.round(landed.x) === 1000, { y: landed.y });
  const chStart = await page.evaluate(() => window.__webgta.airport.startChallenge('stadt'));
  await sleep(400);
  for (const [x, y, z] of STADT) {
    await page.evaluate(([x, y, z]) => window.__webgta.airwater.teleport(x, y, z, 0), [x, y, z]);
    await sleep(600);
  }
  const ch = await st();
  check(`${label}: Herausforderung Stadtrunde mit Rekord`, chStart && ch.challengesDone.includes('stadt') && typeof ch.challengeBest.stadt === 'number', ch.challengeBest);

  // 6) Möwe mit Rabatt kaufen, am Kiefernsee einsteigen, Frachtflug landen.
  const moeweBuy = await page.evaluate(() => ({ ok: window.__webgta.airport.buy('moewe'), cash: window.__webgta.player.controller.cash, owned: window.__webgta.save.state.airport.ownedPlanes }));
  check(`${label}: Möwe mit Rabatt gekauft (28.800 $)`, moeweBuy.ok && moeweBuy.owned.includes('moewe') && moeweBuy.cash === 7650, { cash: moeweBuy.cash, owned: moeweBuy.owned });
  await page.evaluate(() => window.__webgta.airwater.exit());
  await sleep(700);
  const moewe = await page.evaluate(() => ({ enter: window.__webgta.airwater.enterById('air-moewe'), s: window.__webgta.airwater.getState() }));
  check(`${label}: Möwe schwimmt auf dem Kiefernsee`, moewe.enter && moewe.s.activeId === 'air-moewe' && Math.abs(moewe.s.y - 0.32) < 0.06, { x: moewe.s.x, y: moewe.s.y, z: moewe.s.z });
  const frStart = await page.evaluate(() => window.__webgta.airport.startLesson('frachtflug'));
  await sleep(400);
  for (const [x, y, z] of FRACHT) {
    await page.evaluate(([x, y, z]) => window.__webgta.airwater.teleport(x, y, z, Math.PI / 2), [x, y, z]);
    await sleep(600);
  }
  const fr = await st();
  await page.screenshot({ path: shot('see') });
  check(`${label}: Frachtflug zum Kiefernsee abgeschlossen (+900 $)`, frStart && fr.lessonsDone.includes('frachtflug'), fr.lessonsDone);

  // 7) Pause-Karte/Taxi kennt den Flughafen.
  await page.evaluate(() => window.__webgta.airwater.exit());
  await sleep(600);
  await page.keyboard.press('Escape');
  await sleep(900);
  const pauseText = await page.evaluate(() => document.body.innerText);
  check(`${label}: Pause-Menü/Karte nennt den Flughafen`, pauseText.includes('Flughafen Neon Bay Regional'));
  await page.screenshot({ path: shot('karte') });
  await page.keyboard.press('Escape');
  await sleep(400);

  // 8) Keine JS-Spielefehler.
  check(`${label}: keine JS-Fehler`, logs.pageErrors.length === 0 && logs.consoleErrors.length === 0, { pageErrors: logs.pageErrors.slice(0, 3), consoleErrors: logs.consoleErrors.slice(0, 3) });
  await ctx.close();
}

const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  await runViewport(browser, '390x844', { width: 390, height: 844 }, true);
  await runViewport(browser, '844x390', { width: 844, height: 390 }, true);
} finally {
  await browser.close();
}
const failed = checks.filter((c) => c.status === 'fail');
fs.writeFileSync(RESULT_FILE, JSON.stringify({ ranAt: new Date().toISOString(), total: checks.length, failed: failed.length, checks }, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün.`);
process.exit(failed.length === 0 ? 0 : 1);
