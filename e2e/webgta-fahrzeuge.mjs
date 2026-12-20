// Browser-Test neue Fahrzeuge (v6.1): Version, U-Bahn-Strecke & -Fahrt, Touch-Knopf AKTION,
// zwei Handy-Formate (390x844 und 844x390), Screenshots unter docs/.
// Voraussetzungen wie in e2e/README.md (playwright, chromium, laufender Dev-Server).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3030/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'fahrzeuge-last-run.json');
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
  const shotName = `webgta-fahrzeuge-${label}.png`;
  const shotPath = path.join(ROOT, 'docs', shotName);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);

  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 60000 });
  await sleep(1200);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());

  // U-Bahn: Strecke, 4 Stationen, Start an Station mit offenen Türen.
  const t0 = await page.evaluate(() => window.__webgta.getState().train);
  check(`${label}: U-Bahn-Strecke ~4700 m mit 4 Stationen`, !!t0 && t0.routeLength > 4500 && t0.routeLength < 4900 && t0.stations?.length === 4, t0 && { routeLength: t0.routeLength, stations: t0.stations.map((s) => s.name) });
  check(`${label}: U-Bahn startet an Station mit offenen Türen`, !!t0 && t0.doorsOpen === true && t0.speed === 0 && t0.stationName === 'Nordbahnhof', t0 && { doorsOpen: t0.doorsOpen, station: t0.stationName });

  // Auf Abfahrt warten und prüfen, dass der Zug losfährt.
  await sleep(9000);
  const t1 = await page.evaluate(() => window.__webgta.getState().train);
  check(`${label}: U-Bahn fährt nach Haltezeit los`, Math.abs(t1.s - t0.s) > 1 || t1.speed > 0.5, { s0: t0.s, s1: t1.s, speed: t1.speed });

  // Touch-Knopf AKTION vorhanden, alle Knöpfe im Bild und mindestens 44 px.
  const touch = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('.wg-ctl-btn'));
    const rects = btns.map((b) => {
      const r = b.getBoundingClientRect();
      return { id: b.dataset.touchId, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
    });
    const root = document.querySelector('.wg-ctl');
    const visible = root ? getComputedStyle(root).display !== 'none' : false;
    return { count: btns.length, visible, rects, hasAction: btns.some((b) => b.dataset.touchId === 'vehicleAction') };
  });
  const inView = touch.rects.every((r) => r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5);
  const bigEnough = touch.rects.every((r) => r.w >= 44 && r.h >= 44);
  check(`${label}: Touch-Knopf AKTION vorhanden und sichtbar`, touch.hasAction && touch.visible, { count: touch.count, visible: touch.visible });
  check(`${label}: alle Touch-Knöpfe im Bild und ≥ 44 px`, inView && bigEnough, { inView, bigEnough });

  // Screenshot der U-Bahn mit Debug-Kamera (Zug in Fahrt).
  await page.evaluate(() => {
    const t = window.__webgta.getState().train;
    const h = t.carHeading;
    const sx = Math.cos(h), sz = -Math.sin(h);
    const fx = Math.sin(h), fz = Math.cos(h);
    const px = t.carX - fx * 24 + sx * 13;
    const pz = t.carZ - fz * 24 + sz * 13;
    window.__webgta.setDebugCamera(px, 9, pz, t.carX + fx * 4, 1.8, t.carZ + fz * 4);
  });
  await sleep(900);
  await page.screenshot({ path: shotPath });
  check(`${label}: Screenshot ${shotName}`, fs.existsSync(shotPath) && fs.statSync(shotPath).size > 10000, fs.existsSync(shotPath) ? fs.statSync(shotPath).size : 0);

  check(`${label}: keine Seitenfehler`, logs.pageErrors.length === 0 && logs.consoleErrors.length === 0, { pageErrors: logs.pageErrors.slice(0, 3), consoleErrors: logs.consoleErrors.slice(0, 3) });
  await ctx.close();
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  await runViewport(browser, '390x844', { width: 390, height: 844 });
  await runViewport(browser, '844x390', { width: 844, height: 390 });
} finally {
  await browser.close();
}
const failed = checks.filter((c) => c.status === 'fail');
fs.writeFileSync(RESULT_FILE, JSON.stringify({ at: new Date().toISOString(), checks }, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün.`);
process.exit(failed.length === 0 ? 0 : 1);
