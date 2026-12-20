// Browser-Test Waffen & Ausrüstung (v6.1): Ammu-Neon betreten, kaufen (Waffen, Rüstung, Upgrade,
// Munition), im Schießstand mit zwei neuen Waffen schießen, Waffenrad. Zwei Handy-Formate,
// Screenshots unter docs/. Voraussetzungen wie in e2e/README.md.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3031/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'waffen-last-run.json');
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

async function clickShop(page, pattern) {
  const btn = page.locator('.wg-shop-btn', { hasText: pattern }).first();
  await btn.waitFor({ state: 'attached', timeout: 5000 });
  await btn.evaluate((el) => el.click());
  await sleep(450);
}

async function runViewport(browser, label, viewport, mobile) {
  const { ctx, page, logs } = await openPage(browser, viewport, mobile);
  const shopShot = path.join(ROOT, 'docs', `webgta-waffen-laden-${label}.png`);
  const rangeShot = path.join(ROOT, 'docs', `webgta-waffen-schiessstand-${label}.png`);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);

  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1600);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());
  await sleep(300);

  // Geld für den Einkauf.
  await page.evaluate(() => {
    window.__webgta.player.controller.addCash(5000);
  });

  // Ammu-Neon betreten: vor die Tür laufen/teleportieren und E drücken.
  await page.evaluate(() => window.__webgta.teleportPlayer(-24, 13.2, 0));
  await sleep(700);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__webgta.interiors?.isInside === true, null, { timeout: 12000 });
  await sleep(900);
  check(`${label}: Ammu-Neon betreten`, await page.evaluate(() => window.__webgta.interiors?.isInside === true));

  // Zur Theke gehen und Laden öffnen.
  await page.evaluate(() => window.__webgta.teleportPlayer(0, -2.5, Math.PI));
  await sleep(700);
  await page.keyboard.press('KeyE');
  await page.locator('.wg-shop-btn').first().waitFor({ state: 'visible', timeout: 6000 });
  const title = await page.locator('.wg-shop-panel__title').first().textContent();
  check(`${label}: Ladenmenü Ammu-Neon offen`, /ammu.?neon/i.test(title ?? ''), title?.trim());

  // Kaufen: zwei neue Waffen, Rüstung, Upgrade, Munition.
  await clickShop(page, /Blackwood \.44 kaufen/);
  await clickShop(page, /Falke AR kaufen/);
  await clickShop(page, /Schutzweste kaufen/);
  await clickShop(page, /Helm kaufen/);
  await clickShop(page, /Visier für Falke AR/);
  await clickShop(page, /Munition kaufen/);

  const afterBuy = await page.evaluate(() => window.__webgta.weapons.state());
  check(`${label}: Revolver + Sturmgewehr gekauft`, afterBuy.owned.includes('revolver') && afterBuy.owned.includes('rifle'), afterBuy.owned);
  check(`${label}: Schutzweste + Helm gekauft`, afterBuy.equipment.includes('vest') && afterBuy.equipment.includes('helmet'), afterBuy.equipment);
  check(`${label}: Visier-Upgrade am Sturmgewehr`, (afterBuy.upgrades?.rifle ?? []).includes('scope'), afterBuy.upgrades);
  check(`${label}: Schildanzeige (Rüstung) aktiv`, afterBuy.armor > 0, afterBuy.armor);
  check(`${label}: Munition für Sturmgewehr nachgekauft (Reserve 120)`, afterBuy.reserve === 120, { reserve: afterBuy.reserve });

  await sleep(400);
  await page.screenshot({ path: shopShot });
  check(`${label}: Screenshot Laden`, fs.existsSync(shopShot), shopShot);

  await page.locator('.wg-shop-close').first().click();
  await sleep(400);

  // Waffenrad öffnen/schließen (Debug).
  const wheelOpen = await page.evaluate(() => {
    window.__webgta.weapons.openWheel();
    const open = window.__webgta.weapons.state().wheelOpen;
    window.__webgta.weapons.closeWheel();
    return open;
  });
  check(`${label}: Waffenrad öffnet`, wheelOpen === true);

  // Schießstand: vor den Scheiben aufstellen und mit zwei neuen Waffen schießen.
  await page.evaluate(() => window.__webgta.teleportPlayer(-5.2, 0.6, Math.PI));
  await sleep(800);
  const cx = Math.round(viewport.width / 2);
  const cy = Math.round(viewport.height / 2);

  // Sturmgewehr (automatisch): Maus halten.
  await page.evaluate(() => window.__webgta.weapons.equip('rifle'));
  await sleep(500);
  const rifleBefore = await page.evaluate(() => window.__webgta.weapons.state());
  if (rifleBefore.weaponId !== 'rifle') {
    await page.evaluate(() => window.__webgta.weapons.equip('rifle'));
    await sleep(400);
  }
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await sleep(1100);
  await page.mouse.up();
  await sleep(300);
  const rifleAfter = await page.evaluate(() => window.__webgta.weapons.state());
  check(`${label}: Sturmgewehr schießt (Magazin sinkt)`, rifleAfter.weaponId === 'rifle' && rifleAfter.magazine < rifleBefore.magazine, { before: rifleBefore.magazine, after: rifleAfter.magazine });
  await page.screenshot({ path: rangeShot });
  check(`${label}: Screenshot Schießstand`, fs.existsSync(rangeShot), rangeShot);

  // Revolver: zwei einzelne Schüsse.
  await page.evaluate(() => window.__webgta.weapons.equip('revolver'));
  await sleep(600);
  const revBefore = await page.evaluate(() => window.__webgta.weapons.state());
  await page.mouse.click(cx, cy);
  await sleep(650);
  await page.mouse.click(cx, cy);
  await sleep(400);
  const revAfter = await page.evaluate(() => window.__webgta.weapons.state());
  check(`${label}: Revolver schießt (Magazin sinkt)`, revAfter.weaponId === 'revolver' && revAfter.magazine < revBefore.magazine, { before: revBefore.magazine, after: revAfter.magazine });

  // Wurfwaffe (Handgranate) werfen.
  await page.evaluate(() => window.__webgta.weapons.give('grenade', 2));
  await sleep(600);
  await page.mouse.click(cx, cy);
  await sleep(400);
  const throwState = await page.evaluate(() => window.__webgta.weapons.state());
  check(`${label}: Handgranate geworfen`, throwState.weaponId === 'grenade' && throwState.throwCount >= 0 && throwState.reserve < 2, { reserve: throwState.reserve, throwCount: throwState.throwCount });

  check(`${label}: keine JS-Fehler`, logs.consoleErrors.length === 0 && logs.pageErrors.length === 0, { consoleErrors: logs.consoleErrors, pageErrors: logs.pageErrors });
  check(`${label}: keine HTTP-Fehler`, logs.httpErrors.length === 0, logs.httpErrors);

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
fs.writeFileSync(RESULT_FILE, JSON.stringify({ checks, failed: failed.length }, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün.`);
process.exit(failed.length === 0 ? 0 : 1);
