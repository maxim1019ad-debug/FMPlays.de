// Browser-Test Polizei/Fahndung (v2.4): Heli ab 4 Sternen, Sichtkegel, Aussteigen/Jagen,
// Reifen platt schießen, Busted. Zwei Handy-Formate, Screenshots unter docs/.
// Voraussetzungen wie in e2e/README.md (playwright, chromium, laufender Dev-Server).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3030/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'polizei-last-run.json');
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, ok, detail) {
  checks.push({ id, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 240) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BLOCKED_RE = /\.(webp|jpg|jpeg|png|hdr|exr)(\?|$)/i;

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

async function runViewport(browser, label, viewport, mobile) {
  const { ctx, page, logs } = await openPage(browser, viewport, mobile);
  const shotName = `webgta-polizei-${label}.png`;
  const shotPath = path.join(ROOT, 'docs', shotName);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt v2.4`, version === 'v2.4', version);

  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1600);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());

  // 4 Sterne Fahndung auslösen (Hitze 72 = 4★ ab 65).
  await page.evaluate(() => window.__webgta.police.wantedSystem.addHeat(72, 'Browser-Test'));
  await sleep(400);
  const level = await page.evaluate(() => window.__webgta.police.getDebugState().level);
  check(`${label}: Fahndung 4 Sterne`, level === 4, { level });

  const heliOk = await page.waitForFunction(() => window.__webgta.police.getDebugState().heli === true, null, { timeout: 15000 }).then(() => true).catch(() => false);
  check(`${label}: Helikopter steigt ab 4 Sternen auf`, heliOk);

  const carsOk = await page.waitForFunction(() => window.__webgta.police.getDebugState().cars >= 1, null, { timeout: 15000 }).then(() => true).catch(() => false);
  const st1 = await page.evaluate(() => window.__webgta.police.getDebugState());
  check(`${label}: Streifenwagen rücken an`, carsOk && st1.cars >= 1, { cars: st1.cars, heli: st1.heli });

  const cones = await page.evaluate(() => {
    const list = window.__webgta.police.getSightCones();
    return { count: list.length, kinds: list.map((c) => c.kind) };
  });
  check(`${label}: Sichtkegel auf der Minimap vorhanden`, cones.count > 0 && cones.kinds.includes('heli') && cones.kinds.includes('car'), cones);

  // Heli sieht Spieler und hält die Fahndung oben (Hitze fällt nicht, steigt leicht durch Sicht).
  await page.waitForFunction(() => window.__webgta.police.getDebugState().heliSees === true, null, { timeout: 15000 }).catch(() => {});
  const before = await page.evaluate(() => window.__webgta.police.getDebugState());
  await sleep(2500);
  const after = await page.evaluate(() => window.__webgta.police.getDebugState());
  check(`${label}: Heli sieht Spieler und hält die Fahndung oben`, before.heliSees === true && after.heliSees === true && after.heat >= before.heat && after.level >= 4, { beforeHeat: before.heat, afterHeat: after.heat, level: after.level, heliSees: after.heliSees });

  // Screenshot: Blick von schräg oben auf Spieler, Heli (Suchscheinwerfer) und Streifenwagen.
  await page.evaluate(() => {
    const w = window.__webgta;
    const p = w.player.controller.position;
    const h = w.police.heli;
    w.setDebugCamera(p.x + 16, p.y + 13, p.z + 20, (p.x + h.x) / 2, p.y + 5, (p.z + h.z) / 2);
  });
  await sleep(800);
  await page.screenshot({ path: shotPath }).catch(() => {});
  check(`${label}: Screenshot gespeichert (docs/${shotName})`, fs.existsSync(shotPath), shotPath);
  await page.evaluate(() => window.__webgta.clearDebugCamera());

  // Falls der Spieler beim Warten schon verhaftet wurde: neue Jagd starten.
  const hasPursuer = await page.evaluate(() => window.__webgta.police.cars.some((c) => c.active && c.mode === 'pursue'));
  if (!hasPursuer) {
    await page.evaluate(() => {
      const w = window.__webgta;
      if (w.police.getDebugState().level < 1) w.police.wantedSystem.addHeat(72, 'Browser-Test 2');
    });
    await page.waitForFunction(() => window.__webgta.police.cars.some((c) => c.active && c.mode === 'pursue'), null, { timeout: 15000 });
    await page.waitForFunction(() => window.__webgta.police.getDebugState().heliSees === true, null, { timeout: 15000 }).catch(() => {});
  }

  // Reifen platt schießen: Schuss auf den Vorderreifen eines Streifenwagens.
  const tire = await page.evaluate(() => {
    const police = window.__webgta.police;
    const car = police.cars.find((c) => c.active && c.mode === 'pursue');
    if (!car) return { error: 'kein Streifenwagen' };
    const p = car.physics;
    const track = Math.max(0.4, p.spec.halfWidth - 0.1);
    const axle = Math.max(0.6, p.spec.wheelBase * 0.5);
    const sinH = Math.sin(p.heading);
    const cosH = Math.cos(p.heading);
    const tirePos = { x: p.x + track * cosH + axle * sinH, y: 0.46, z: p.z - track * sinH + axle * cosH };
    const origin = { x: tirePos.x, y: tirePos.y + 1.2, z: tirePos.z + 7 };
    const dx = tirePos.x - origin.x;
    const dy = tirePos.y - origin.y;
    const dz = tirePos.z - origin.z;
    const len = Math.hypot(dx, dy, dz);
    police.tryShootPoliceTires(origin, { x: dx / len, y: dy / len, z: dz / len });
    return { mask: p.tireMask, flatCount: p.flatTireCount, flatCars: police.getDebugState().flatCars };
  });
  await sleep(2500);
  const tireCar = await page.evaluate(() => {
    const car = window.__webgta.police.cars.find((c) => c.active && c.mode === 'pursue' && c.physics.tireMask !== 0);
    return car ? { mask: car.physics.tireMask, speed: Number(car.physics.speed.toFixed(1)) } : null;
  });
  check(`${label}: Reifen platt geschossen (Streifenwagen wird langsamer)`, tire.mask > 0 && tire.flatCount >= 1 && tire.flatCars >= 1 && !!tireCar, { tire, tireCar });

  // Beamte steigen aus und jagen zu Fuß.
  const officersOk = await page.waitForFunction(() => window.__webgta.police.getDebugState().officersChasing >= 1, null, { timeout: 40000 }).then(() => true).catch(() => false);
  const st2 = await page.evaluate(() => window.__webgta.police.getDebugState());
  check(`${label}: Polizist steigt aus und jagt zu Fuß`, officersOk && st2.officersChasing >= 1, { officers: st2.officersChasing, cars: st2.cars });

  // Busted: Spieler bleibt stehen, Beamter/Wagen stellt ihn (Timer läuft, dann Verhaftung).
  const bustedSeen = await page.waitForFunction(() => {
    const d = window.__webgta.police.getDebugState();
    return d.bustedTimer > 0 || d.level === 0;
  }, null, { timeout: 20000 }).then(() => true).catch(() => false);
  const bustedDone = await page.waitForFunction(() => window.__webgta.police.getDebugState().level === 0, null, { timeout: 25000 }).then(() => true).catch(() => false);
  const post = await page.evaluate(() => window.__webgta.police.getDebugState());
  check(`${label}: Zu Fuß gestellt → Busted (Fahndung weg)`, bustedSeen && bustedDone && post.level === 0 && post.heat === 0, { bustedSeen, bustedDone, post });

  const realErrors = {
    consoleErrors: logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m)),
    pageErrors: logs.pageErrors,
    httpErrors: logs.httpErrors.filter((m) => !BLOCKED_RE.test(m)),
  };
  check(`${label}: keine JS-/Seitenfehler`, realErrors.pageErrors.length === 0 && realErrors.consoleErrors.length === 0, realErrors);
  await ctx.close();
}

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  await runViewport(browser, '390x844', { width: 390, height: 844 }, true);
  await runViewport(browser, '844x390', { width: 844, height: 390 }, true);
} finally {
  await browser.close();
}
const failed = checks.filter((c) => c.status === 'fail');
fs.writeFileSync(RESULT_FILE, JSON.stringify({ at: new Date().toISOString(), checks }, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün, ${failed.length} rot`);
process.exit(failed.length > 0 ? 1 : 0);
