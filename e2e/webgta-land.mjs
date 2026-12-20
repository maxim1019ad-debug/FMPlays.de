// Browser-Test Landregion Kiefernbrunn (v6.1):
// - Fahrt vom Stadtring über die Landstraße ins Dorf (echtes Fahren mit W)
// - Dorfplatz, Klippenküste, Aussichtspunkt, Hofladen betreten (neuer Innenraum)
// - Hofkiste einsammeln (Geld + Spielstand), große Karte zeigt das Land
// - keine JS-Fehler, Screenshots in docs/ (390x844 und 844x390)
// Voraussetzungen wie in e2e/README.md (playwright, chromium, laufender Dev-Server).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3030/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'land-last-run.json');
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

async function placePlayer(page, x, z, yaw = 0) {
  await page.evaluate(({ x, z, yaw }) => {
    const w = window.__webgta;
    const y = w.world.getGroundHeight(x, z) + 0.05;
    w.player.controller.teleport(x, y, z, yaw);
    w.player.camera.yaw = yaw;
    w.player.camera.pitch = -0.06;
  }, { x, z, yaw });
  await sleep(1400);
}

async function runViewport(browser, label, viewport, mobile) {
  const { ctx, page, logs } = await openPage(browser, viewport, mobile);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);
  await startGame(page);

  // ---------------- Karte: neue Gebiete in Minimap-Daten ----------------
  const mapData = await page.evaluate(() => {
    const m = window.__webgta.world.minimap;
    return {
      minX: m.world.minX,
      roadsRural: m.roads.filter((r) => r.kind === 'rural').length,
      roadsTrack: m.roads.filter((r) => r.kind === 'track').length,
      villageBuildings: m.buildings.filter((b) => String(b.kind).startsWith('rural-')).length,
      fields: m.areas.filter((a) => a.kind === 'field').length,
      beach: m.areas.filter((a) => a.kind === 'beach').length,
      lake: (m.waterBodies ?? []).length,
      landDistrict: m.districts.some((d) => d.id === 'land'),
      ruralLandmarks: m.landmarks.filter((l) => ['church', 'observation'].includes(l.kind)).length,
    };
  });
  check(
    `${label}: Karte enthält Landregion (Straßen, Dorf, Felder, See, Küste)`,
    mapData.minX === -1500 && mapData.roadsRural >= 5 && mapData.roadsTrack >= 3 && mapData.villageBuildings >= 6 &&
      mapData.fields >= 3 && mapData.beach >= 1 && mapData.lake >= 1 && mapData.landDistrict && mapData.ruralLandmarks >= 1,
    mapData,
  );

  const ruralInit = await page.evaluate(() => window.__webgta.rural.getDebugState());
  check(
    `${label}: Landregion geladen (Kisten, Bäume, Fußgänger, Tiere, Fahrzeuge)`,
    ruralInit.preset === 'low' && ruralInit.crates === 5 && ruralInit.treesFar > 40 &&
      ruralInit.peds >= 4 && ruralInit.animals >= 6 && ruralInit.vehicles >= 3,
    ruralInit,
  );

  // ---------------- Fahrt: Stadtring → Landstraße → Dorf ----------------
  const drive = await page.evaluate(() => {
    const w = window.__webgta;
    const entry = w.vehicles.spawnVehicle('kestrel240', -770, -558, -Math.PI / 2);
    const ok = w.vehicles.enterVehicle(entry);
    const v = w.vehicles.active;
    return { ok, x: v ? Math.round(v.physics.x) : null, z: v ? Math.round(v.physics.z) : null };
  });
  await sleep(500);
  await page.keyboard.down('w');
  await sleep(25000);
  await page.keyboard.up('w');
  await sleep(400);
  const driveEnd = await page.evaluate(() => {
    const w = window.__webgta;
    const v = w.vehicles.active;
    return v ? { x: Math.round(v.physics.x), z: Math.round(v.physics.z), speed: Math.round(Math.hypot(v.physics.vx ?? 0, v.physics.vz ?? 0)) } : null;
  });
  check(
    `${label}: Fahrt vom Stadtring auf die Landstraße Richtung Dorf`,
    drive.ok === true && !!driveEnd && driveEnd.x < -812 && driveEnd.x > -1130 && Math.abs(driveEnd.z + 558) < 14,
    { start: drive, end: driveEnd },
  );
  await screenshot(page, `webgta-land-landstrasse-${label}.png`);
  await page.evaluate(() => window.__webgta.vehicles.exitVehicle());
  await page.waitForFunction(() => window.__webgta.vehicles.active === null, null, { timeout: 8000 }).catch(() => {});
  await sleep(600);

  // ---------------- Dorfplatz mit Blick auf Gebäude ----------------
  await placePlayer(page, -1120, -500, Math.PI);
  await screenshot(page, `webgta-land-dorf-${label}.png`);
  const village = await page.evaluate(() => {
    const w = window.__webgta;
    const p = w.player.controller.position;
    return { x: Math.round(p.x), z: Math.round(p.z), y: +p.y.toFixed(2) };
  });
  check(`${label}: Spieler steht im Dorf auf festem Boden`, Math.hypot(village.x + 1120, village.z + 500) < 12 && village.y > -0.5, village);

  // ---------------- Hofkiste einsammeln ----------------
  const cashBefore = await page.evaluate(() => window.__webgta.player.controller.cash);
  await placePlayer(page, -1110, -458, 0);
  await sleep(900);
  const crate = await page.evaluate(() => {
    const w = window.__webgta;
    return { cash: w.player.controller.cash, discovered: [...w.save.state.rural.discovered] };
  });
  check(
    `${label}: Hofkiste am Dorfplatz gibt Geld und wird im Spielstand gespeichert`,
    crate.cash >= cashBefore + 60 && crate.discovered.includes('kiste-brunnen'),
    { cashBefore, ...crate },
  );

  // ---------------- Hofladen betreten (neuer Innenraum) ----------------
  const entered = await page.evaluate(() => window.__webgta.interiors.enter('landBarn'));
  await page.waitForFunction(() => window.__webgta.interiors.isInside === true, null, { timeout: 15000 }).catch(() => {});
  await sleep(900);
  const inside = await page.evaluate(() => ({
    inside: window.__webgta.interiors.isInside === true,
    id: window.__webgta.interiors.insideId,
    nearNpc: window.__webgta.interiors.nearDoor === null,
  }));
  check(`${label}: Hofladen & Scheune betretbar`, entered === true && inside.inside && inside.id === 'landBarn', inside);
  await screenshot(page, `webgta-land-hofladen-${label}.png`);
  await page.evaluate(() => window.__webgta.interiors.forceLeave());
  await sleep(600);

  // ---------------- Klippenküste ----------------
  await placePlayer(page, -1330, 600, 0.08);
  await screenshot(page, `webgta-land-kueste-${label}.png`);
  const coast = await page.evaluate(() => window.__webgta.player.controller.position);
  check(`${label}: Klippenküste erreichbar (Gelände, kein Absturz)`, coast.x < -1200 && coast.z > 580 && coast.y > -1, { x: Math.round(coast.x), z: Math.round(coast.z), y: +coast.y.toFixed(2) });

  // ---------------- Aussichtspunkt auf dem Hügel ----------------
  await placePlayer(page, -1128, -742, Math.PI);
  const hillY = await page.evaluate(() => window.__webgta.player.controller.position.y);
  check(`${label}: Aussichtspunkt liegt auf dem Hügel`, hillY > 6, { hillY: +hillY.toFixed(2) });
  await screenshot(page, `webgta-land-aussicht-${label}.png`);

  // ---------------- Große Karte ----------------
  await page.evaluate(() => window.__webgta.ui.hud.openBigMap());
  await sleep(700);
  const bigMap = await page.evaluate(() => {
    const el = document.querySelector('.wg-bigmap');
    const title = document.querySelector('.wg-bigmap__title')?.textContent ?? '';
    return { visible: !!el && el.offsetParent !== null, title };
  });
  check(`${label}: Pause-Karte zeigt Neon Bay & Kiefernbrunn`, bigMap.visible && /KIEFERNBRUNN/.test(bigMap.title), bigMap);
  await screenshot(page, `webgta-land-karte-${label}.png`);
  await page.evaluate(() => window.__webgta.ui.hud.closeBigMap());
  await sleep(300);

  // ---------------- JS-Fehler ----------------
  const realErrors = {
    pageErrors: logs.pageErrors.filter((m) => !/WebSocket/.test(m)),
    consoleErrors: logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture|WebSocket|\[vite\]/.test(m)),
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
