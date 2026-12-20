// Browser-Test Militärfahrzeuge (v6.1): Militaria-Bunker, Panzer kaufen/fahren/schießen,
// Jeeps, Falke AH fliegen + Rakete, Fahndung bis 5 Sterne mit SWAT/Heli. Zwei Handy-Formate,
// Screenshots unter docs/. Voraussetzungen wie in e2e/README.md.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3031/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'militaer-last-run.json');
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
  const shot = (name) => path.join(ROOT, 'docs', `webgta-militaer-${name}-${label}.png`);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);

  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1400);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());
  await sleep(300);

  // 1) Stützpunkt: Hinweis bei Annäherung, Laden öffnen, 4 Angebote.
  await page.evaluate(() => {
    const g = window.__webgta;
    g.player.controller.addCash(70000);
    g.teleportPlayer(268, -711, 0);
  });
  await page.waitForFunction(() => document.querySelector('.wg-mil-hint')?.hidden === false, null, { timeout: 15000 });
  const hint = await page.locator('.wg-mil-hint').textContent();
  check(`${label}: Hinweis am Militaria-Bunker`, /Militaria-Bunker/.test(hint ?? ''), hint);
  await page.keyboard.press('e');
  await page.waitForFunction(() => window.__webgta.military.getState()?.shopOpen === true, null, { timeout: 10000 });
  const offers = await page.locator('.wg-mil-offer').count();
  const warn = await page.locator('.wg-mil-panel__warn').textContent();
  check(`${label}: Laden mit 4 Angeboten und Fahndungs-Hinweis`, offers === 4 && /Fahndung/.test(warn ?? ''), { offers, warn: warn?.slice(0, 60) });
  await page.screenshot({ path: shot('shop') });

  // 2) Panzer nur mit Bestätigung kaufen.
  const cashBefore = await page.evaluate(() => window.__webgta.player.controller.cash);
  await page.click('button[data-mil-action="buy:rhino"]');
  await page.waitForSelector('button[data-mil-action="buy:rhino:confirm"]');
  await page.screenshot({ path: shot('bestaetigung') });
  const cashMid = await page.evaluate(() => window.__webgta.player.controller.cash);
  check(`${label}: Kauf fragt erst nach (kein Geldabzug)`, cashMid === cashBefore, { cashBefore, cashMid });
  await page.click('button[data-mil-action="buy:rhino:confirm"]');
  await page.waitForFunction(() => window.__webgta.military.getState().ground.some((g) => g.specId === 'rhino'), null, { timeout: 15000 });
  const bought = await page.evaluate(() => ({
    cash: window.__webgta.player.controller.cash,
    owned: window.__webgta.save.state.garage.owned,
    ground: window.__webgta.military.getState().ground,
    save: window.__webgta.save.state.military,
  }));
  check(`${label}: Rhino gekauft (45.000 $), in Garage + Save`, cashBefore - bought.cash === 45000 && bought.owned.includes('rhino') && bought.save.purchases >= 1, { cash: bought.cash, owned: bought.owned });
  await page.click('.wg-mil-panel__close');
  await sleep(400);

  // 3) Einsteigen, fahren, Kanone abfeuern: Nachladen, Munition, Fahndung, Explosion.
  const tank = bought.ground[0];
  await page.evaluate(({ x, z }) => window.__webgta.teleportPlayer(x, z + 3, 0), { x: tank.x, z: tank.z });
  await sleep(400);
  await page.keyboard.press('f');
  await page.waitForFunction(() => window.__webgta.military.getState().ground.some((g) => g.active), null, { timeout: 15000 });
  const hud = await page.locator('.wg-mil').first().innerText();
  check(`${label}: Panzer-HUD mit Munition`, /Rhino KPz/.test(hud) && /24\/24/.test(hud), hud.slice(0, 80));
  await page.keyboard.down('w');
  await sleep(1600);
  await page.keyboard.up('w');
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.mouse.down();
  await sleep(120);
  await page.mouse.up();
  await page.waitForFunction(() => window.__webgta.military.getState().ground[0]?.reloading === true, null, { timeout: 15000 });
  const fired = await page.evaluate(() => { const s = window.__webgta.military.getState(); return { g: s.ground[0], heat: s.wantedHeat, level: s.wantedLevel, saved: s.saved }; });
  check(`${label}: Panzer fährt und schießt (Nachladen, Fahndung, Explosion)`, fired.g.speed > 0.05 && fired.g.reloading && fired.heat >= 20 && fired.level >= 1 && fired.saved.explosions >= 1, { speed: fired.g.speed, heat: fired.heat, level: fired.level });
  await page.screenshot({ path: shot('panzer') });

  // 4) Polizeireaktion bis 5 Sterne: SWAT und Polizeihubschrauber.
  await page.evaluate(() => { const p = window.__webgta.police; p.wantedSystem.adapter.load({ heat: 95, cooldownAt: p.time + 30 }); });
  await page.waitForFunction(() => { const d = window.__webgta.police.getDebugState(); return d.level === 5 && d.inPursuit && d.swat && d.heli; }, null, { timeout: 30000 });
  const police = await page.evaluate(() => window.__webgta.police.getDebugState());
  check(`${label}: 5 Sterne – SWAT und Polizeihubschrauber reagieren`, police.level === 5 && police.swat && police.heli, { level: police.level, swat: police.swat, swatCrew: police.swatCrew, heli: police.heli });

  // 5) Jeeps (Wolf) kaufen und MG abfeuern (nur einmal pro Format).
  if (label === '390x844') {
    await page.evaluate(() => {
      const g = window.__webgta;
      g.vehicles.exitVehicle();
      g.player.setOnFoot(true);
      g.military.buy('wolf', 'buy');
      g.teleportPlayer(268, -711, 0);
      g.military.openShop();
    });
    await sleep(400);
    await page.click('button[data-mil-action="buy:wolf"]');
    await page.waitForSelector('button[data-mil-action="buy:wolf:confirm"]');
    await page.click('button[data-mil-action="buy:wolf:confirm"]');
    await page.waitForFunction(() => window.__webgta.military.getState().ground.some((g) => g.specId === 'wolf'), null, { timeout: 15000 });
    await page.click('.wg-mil-panel__close');
    const wolf = await page.evaluate(() => window.__webgta.military.getState().ground.find((g) => g.specId === 'wolf'));
    await page.evaluate(({ x, z }) => window.__webgta.teleportPlayer(x, z + 3, 0), { x: wolf.x, z: wolf.z });
    await sleep(400);
    await page.keyboard.press('f');
    await page.waitForFunction(() => window.__webgta.military.getState().ground.some((g) => g.specId === 'wolf' && g.active), null, { timeout: 15000 });
    // Wolf ist aktiv: MG per Linksklick.
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.down();
    await sleep(120);
    await page.mouse.up();
    await page.waitForFunction(() => { const g = window.__webgta.military.getState().ground.find((x) => x.specId === 'wolf'); return g && g.ammo < 150; }, null, { timeout: 15000 });
    const wolfFired = await page.evaluate(() => window.__webgta.military.getState().ground.find((g) => g.specId === 'wolf'));
    check(`${label}: Wolf 4x4 fährt mit Dach-MG (Munition sinkt)`, wolfFired.ammo < 150 && wolfFired.ammoMax === 150, { ammo: wolfFired.ammo });
    await page.screenshot({ path: shot('jeep') });
    await page.evaluate(() => { const g = window.__webgta; g.vehicles.exitVehicle(); g.player.setOnFoot(true); });
    await sleep(300);
  }

  // 6) Falke AH: kaufen, einsteigen, starten, fliegen, Rakete abfeuern.
  await page.evaluate(() => {
    const g = window.__webgta;
    g.player.controller.addCash(70000);
    g.military.buy('falkeAH', 'buy');
    g.military.enterHeli();
  });
  await page.waitForFunction(() => window.__webgta.military.getState().heliActive === true, null, { timeout: 15000 });
  await page.keyboard.down('Space');
  await page.waitForFunction(() => window.__webgta.military.getState().heli.grounded === false, null, { timeout: 30000 });
  await page.keyboard.down('w');
  await sleep(1800);
  await page.keyboard.up('w');
  await page.keyboard.up('Space');
  await sleep(400);
  const air = await page.evaluate(() => window.__webgta.military.getState().heli);
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.mouse.down();
  await sleep(120);
  await page.mouse.up();
  await page.waitForFunction(() => window.__webgta.military.getState().heli.rockets < 12, null, { timeout: 15000 });
  const heliFired = await page.evaluate(() => { const s = window.__webgta.military.getState(); return { heli: s.heli, heat: s.wantedHeat, saved: s.saved }; });
  check(`${label}: Falke AH steigt auf, fliegt und feuert Rakete`, air.altitude > 0.6 && heliFired.heli.rockets === 11 && heliFired.heli.rocketsReloading && heliFired.heat >= 20 && heliFired.saved.explosions >= 2, { alt: air.altitude, speed: air.speed, rockets: heliFired.heli.rockets, heat: heliFired.heat });
  const heliHud = await page.locator('.wg-mil').first().innerText();
  check(`${label}: Hubschrauber-HUD (Raketen, Bord-MG, Täuschkörper)`, /Falke AH/.test(heliHud) && /Raketen/.test(heliHud) && /Bord-MG/.test(heliHud) && /Täuschkörper/.test(heliHud), heliHud.slice(0, 90));
  await page.screenshot({ path: shot('hubschrauber') });

  // 7) Keine JS-Spielefehler.
  check(`${label}: keine JS-Fehler`, logs.pageErrors.length === 0 && logs.consoleErrors.length === 0, { pageErrors: logs.pageErrors, consoleErrors: logs.consoleErrors });

  await ctx.close();
  return logs;
}

const browser = await chromium.launch({ headless: true });
try {
  await runViewport(browser, '390x844', { width: 390, height: 844 }, true);
  await runViewport(browser, '844x390', { width: 844, height: 390 }, true);
} finally {
  await browser.close();
}
const failed = checks.filter((c) => c.status === 'fail');
fs.writeFileSync(RESULT_FILE, JSON.stringify({ at: new Date().toISOString(), failed: failed.length, checks }, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} Checks bestanden.`);
process.exit(failed.length > 0 ? 1 : 0);
