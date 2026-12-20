// Browser-Test Kampf-Erweiterung (v6.1): neue Waffen (Wespe P-9, Luchs K-5, Rauchgranate, Handgranate)
// im Ammu-Neon kaufen und benutzen, Nachladebalken, Drive-by aus dem Auto auf ein NPC-Fahrzeug,
// Deckung an einem Auto, Schadensindikator, Touch-Steuerung in beiden Handy-Formaten.
// Screenshots unter docs/webgta-kampf-e2e-*.png. Voraussetzungen wie in e2e/README.md.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3010/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'kampf-last-run.json');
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
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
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

async function tapButton(page, selector, waitMs = 650) {
  const p = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, selector);
  if (!p) return false;
  await page.touchscreen.tap(p.x, p.y);
  await sleep(waitMs);
  return true;
}

async function shot(page, name) {
  const file = path.join(ROOT, 'docs', `webgta-kampf-e2e-${name}.png`);
  await page.screenshot({ path: file });
  return fs.existsSync(file);
}

async function runViewport(browser, label, viewport, mobile) {
  const { ctx, page, logs } = await openPage(browser, viewport, mobile);
  const cx = Math.round(viewport.width / 2);
  const cy = Math.round(viewport.height / 2);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);

  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1500);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());
  await sleep(300);

  // Touch-Steuerung: sichtbar, alle Knöpfe mindestens 44 px, im Bildschirm.
  const touch = await page.evaluate(() => {
    const vp = { w: innerWidth, h: innerHeight };
    const btns = Array.from(document.querySelectorAll('.wg-ctl-btn')).map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.dataset.touchId, w: Math.round(r.width), h: Math.round(r.height), inside: r.left >= -1 && r.top >= -1 && r.right <= vp.w + 1 && r.bottom <= vp.h + 1 };
    });
    return {
      visible: window.__webgta.ui.isTouchVisible === true,
      rootVisible: document.querySelector('.wg-ctl')?.getAttribute('data-visible'),
      btns,
      ids: btns.map((b) => b.id),
    };
  });
  const small = touch.btns.filter((b) => b.w < 44 || b.h < 44);
  const outside = touch.btns.filter((b) => !b.inside);
  const needed = ['fire', 'aim', 'reload', 'cover', 'weapon', 'wheel', 'dodge', 'action'];
  const missing = needed.filter((id) => !touch.ids.includes(id));
  check(`${label}: Touch-Steuerung sichtbar, Knöpfe ≥ 44 px und im Bild`, touch.visible && touch.rootVisible === 'true' && small.length === 0 && outside.length === 0 && missing.length === 0, { small, outside, missing, count: touch.btns.length });

  await page.evaluate(() => window.__webgta.player.controller.addCash(7000));
  const cashBefore = await page.evaluate(() => window.__webgta.player.controller.cash);

  // Ammu-Neon betreten und neue Waffen kaufen.
  await page.evaluate(() => window.__webgta.teleportPlayer(-24, 13.2, 0));
  await sleep(700);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__webgta.interiors?.isInside === true, null, { timeout: 12000 });
  await sleep(900);
  await page.evaluate(() => window.__webgta.teleportPlayer(0, -2.5, Math.PI));
  await sleep(700);
  await page.keyboard.press('KeyE');
  await page.locator('.wg-shop-btn').first().waitFor({ state: 'visible', timeout: 6000 });
  const title = await page.locator('.wg-shop-panel__title').first().textContent();
  check(`${label}: Ladenmenü Ammu-Neon offen`, /ammu.?neon/i.test(title ?? ''), title?.trim());
  const hasAll = await page.evaluate(() => {
    const t = document.querySelector('.wg-shop-panel')?.textContent ?? '';
    return ['Wespe P-9', 'Luchs K-5', 'Rauchgranate', 'Handgranate'].every((n) => t.includes(n));
  });
  check(`${label}: neue Waffen im Laden gelistet`, hasAll);

  await clickShop(page, /Wespe P-9 kaufen/);
  await clickShop(page, /Luchs K-5 kaufen/);
  await clickShop(page, /Rauchgranate kaufen/);
  await clickShop(page, /Handgranate kaufen/);
  const afterBuy = await page.evaluate(() => ({ w: window.__webgta.weapons.state(), cash: window.__webgta.player.controller.cash }));
  check(`${label}: Wespe P-9, Luchs K-5, Rauch- und Handgranate gekauft`, ['pdw', 'carbine', 'smoke', 'grenade'].every((id) => afterBuy.w.owned.includes(id)), afterBuy.w.owned);
  check(`${label}: Kauf hat Geld gekostet`, afterBuy.cash < cashBefore, { before: cashBefore, after: afterBuy.cash });
  check(`${label}: Screenshot Laden`, await shot(page, `laden-${label}`));
  await page.locator('.wg-shop-close').first().click();
  await sleep(400);

  // Schießstand: vor den Scheiben aufstellen.
  await page.evaluate(() => window.__webgta.teleportPlayer(-5.2, 0.6, Math.PI));
  await sleep(800);

  // Wespe P-9 (PDW, automatisch).
  await page.evaluate(() => window.__webgta.weapons.equip('pdw'));
  await sleep(600);
  const pdwBefore = await page.evaluate(() => window.__webgta.weapons.state());
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await sleep(800);
  await page.mouse.up();
  await sleep(250);
  const pdwAfter = await page.evaluate(() => window.__webgta.weapons.state());
  check(`${label}: Wespe P-9 schießt automatisch (Magazin sinkt)`, pdwAfter.weaponId === 'pdw' && pdwAfter.magazine < pdwBefore.magazine, { before: pdwBefore.magazine, after: pdwAfter.magazine });

  // Nachladen: Balken sichtbar, danach Magazin voll.
  await page.keyboard.down('KeyR');
  await sleep(120);
  const reloadBar = await page.evaluate(() => {
    const el = document.querySelector('.wg-reload');
    return { active: el?.classList.contains('is-active') === true, opacity: el ? Number(getComputedStyle(el).opacity) : 0, dur: el?.style.getPropertyValue('--wg-reload-dur') ?? '' };
  });
  await page.keyboard.up('KeyR');
  await sleep(1700);
  const reloaded = await page.evaluate(() => window.__webgta.weapons.state());
  check(`${label}: Nachladebalken sichtbar und Magazin danach voll`, reloadBar.active && reloadBar.opacity > 0.2 && reloaded.magazine === reloaded.magazineSize, { reloadBar, mag: reloaded.magazine, size: reloaded.magazineSize });

  // Luchs K-5 (Karabiner, halbautomatisch) + Zielzoom.
  await page.evaluate(() => window.__webgta.weapons.equip('carbine'));
  await sleep(600);
  const carbBefore = await page.evaluate(() => window.__webgta.weapons.state());
  await page.mouse.click(cx, cy);
  await sleep(320);
  await page.mouse.click(cx, cy);
  await sleep(320);
  const carbAfter = await page.evaluate(() => window.__webgta.weapons.state());
  check(`${label}: Luchs K-5 schießt halbautomatisch (2 Schuss)`, carbAfter.weaponId === 'carbine' && carbAfter.magazine === carbBefore.magazine - 2, { before: carbBefore.magazine, after: carbAfter.magazine });
  await page.mouse.down({ button: 'right' });
  await sleep(350);
  const carbAim = await page.evaluate(() => window.__webgta.weapons.state().aiming);
  await page.mouse.up({ button: 'right' });
  await sleep(200);
  check(`${label}: Luchs K-5 zoomt beim Zielen`, carbAim === true, carbAim);
  check(`${label}: Screenshot Schießen`, await shot(page, `schiessen-${label}`));

  // Rauchgranate werfen.
  await page.evaluate(() => window.__webgta.weapons.equip('smoke'));
  await sleep(600);
  const smokeBefore = await page.evaluate(() => window.__webgta.weapons.state());
  await page.mouse.click(cx, cy);
  await sleep(2300);
  const smokeAfter = await page.evaluate(() => window.__webgta.weapons.state());
  check(`${label}: Rauchgranate wirft Rauchwolke`, smokeAfter.reserve === smokeBefore.reserve - 1 && smokeAfter.smokeZones >= 1, { before: smokeBefore.reserve, after: smokeAfter.reserve, zones: smokeAfter.smokeZones });
  check(`${label}: Screenshot Rauch`, await shot(page, `rauch-${label}`));

  // Handgranate werfen.
  await page.evaluate(() => window.__webgta.weapons.equip('grenade'));
  await sleep(600);
  const grenBefore = await page.evaluate(() => window.__webgta.weapons.state());
  await page.mouse.click(cx, cy);
  await sleep(2800);
  const grenAfter = await page.evaluate(() => window.__webgta.weapons.state());
  check(`${label}: Handgranate geworfen`, grenAfter.throwCount === grenBefore.throwCount + 1 && grenAfter.reserve === grenBefore.reserve - 1, { before: grenBefore.reserve, after: grenAfter.reserve, count: grenAfter.throwCount });

  // Drive-by: aussteigen, ins Startauto, mit der Wespe P-9 auf ein NPC-Fahrzeug schießen.
  await page.evaluate(() => window.__webgta.interiors?.forceLeave?.());
  await sleep(800);
  await page.evaluate(() => window.__webgta.teleportPlayer(-26, 7.5, Math.PI / 2));
  await sleep(700);
  await page.keyboard.press('KeyF');
  await sleep(900);
  const inCar = await page.evaluate(() => !!window.__webgta.vehicles.active);
  check(`${label}: Auto betreten`, inCar);
  if (inCar) {
    await page.evaluate(() => window.__webgta.weapons.equip('pdw'));
    await sleep(600);
    const db = await page.evaluate(() => ({ d: window.__webgta.weapons.driveBy(), ctl: document.querySelector('.wg-ctl')?.classList.contains('is-drive-by') === true, fireBtn: (() => { const el = document.querySelector('.wg-ctl-btn--fire'); const r = el?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height), visible: getComputedStyle(el).display !== 'none' } : null; })() }));
    check(`${label}: Drive-by erlaubt (Auto + Wespe P-9), Feuerknopf im Auto hervorgehoben`, db.d.inVehicle && db.d.vehicleAllowed && db.d.weaponAllowed && db.d.driveByOwned.includes('pdw') && db.ctl && db.fireBtn && db.fireBtn.w >= 44 && db.fireBtn.h >= 44 && db.fireBtn.visible, db);

    // Touch-Feuerknopf im Auto: ein Tipp feuert einen Schuss.
    const magBeforeTap = await page.evaluate(() => window.__webgta.weapons.state().magazine);
    await tapButton(page, '.wg-ctl-btn--fire', 700);
    const magAfterTap = await page.evaluate(() => window.__webgta.weapons.state().magazine);
    check(`${label}: Touch-Feuerknopf löst Drive-by-Schuss aus`, magAfterTap === magBeforeTap - 1, { before: magBeforeTap, after: magAfterTap });

    // NPC-Fahrzeug suchen, Spielerauto 14 m dahinter setzen.
    const target = await page.evaluate(() => {
      const cars = window.__webgta.trafficSystem.getCarList().filter((c) => c.active && c.x !== 0 && c.z !== 0);
      const pick = cars.find((c) => c.speed < 2) ?? cars[0];
      if (!pick) return null;
      const a = window.__webgta.vehicles.active;
      const px = pick.x - Math.sin(pick.heading) * 14;
      const pz = pick.z - Math.cos(pick.heading) * 14;
      a.physics.reset(px, pz, pick.heading);
      return { id: pick.id, health: pick.health, px, pz };
    });
    await sleep(500);
    const before = await page.evaluate((tid) => ({
      targetHealth: window.__webgta.trafficSystem.getCarList().find((c) => c.id === tid)?.health ?? null,
      mag: window.__webgta.weapons.state().magazine,
      x: window.__webgta.vehicles.active.physics.x,
      heat: window.__webgta.wanted().heat,
    }), target?.id);
    await page.mouse.move(cx, cy);
    await page.keyboard.down('KeyW');
    await page.mouse.down();
    await sleep(1300);
    const during = await page.evaluate(() => window.__webgta.weapons.state().magazine);
    await shot(page, `driveby-${label}`);
    await sleep(400);
    await page.mouse.up();
    await page.keyboard.up('KeyW');
    await sleep(300);
    const after = await page.evaluate((tid) => ({
      targetHealth: window.__webgta.trafficSystem.getCarList().find((c) => c.id === tid)?.health ?? null,
      mag: window.__webgta.weapons.state().magazine,
      x: window.__webgta.vehicles.active.physics.x,
      heat: window.__webgta.wanted().heat,
    }), target?.id);
    check(`${label}: Drive-by verbraucht eigene Munition`, after.mag < before.mag && during < before.mag, { before: before.mag, during, after: after.mag });
    check(`${label}: Drive-by trifft NPC-Fahrzeug`, target !== null && before.targetHealth !== null && after.targetHealth !== null && after.targetHealth < before.targetHealth, { target: target?.id, before: before.targetHealth, after: after.targetHealth });
    check(`${label}: Fahren während Drive-by möglich`, after.x > before.x + 1, { x0: before.x, x1: after.x });
    check(`${label}: Polizei reagiert auf Drive-by (Fahndung steigt)`, after.heat > before.heat, { before: before.heat, after: after.heat });
    check(`${label}: Screenshot Drive-by`, fs.existsSync(path.join(ROOT, 'docs', `webgta-kampf-e2e-driveby-${label}.png`)));
  }

  // Aussteigen und Deckung an einem parkenden Auto (Seite, Blick zum Auto).
  await page.keyboard.press('KeyF');
  await sleep(700);
  const onFoot = await page.evaluate(() => !window.__webgta.vehicles.active);
  const parked = await page.evaluate(() => {
    const cars = window.__webgta.vehicles.vehicles.filter((e) => !e.physics.destroyed);
    const a = cars[0];
    if (!a) return null;
    return { x: a.physics.x, z: a.physics.z, h: a.physics.heading, hw: a.physics.spec.halfWidth };
  });
  let coverOk = false;
  let coverDetail = null;
  if (parked) {
    const rx = Math.cos(parked.h), rz = -Math.sin(parked.h);
    const off = parked.hw + 1.3;
    const px = parked.x - rx * off, pz = parked.z - rz * off;
    const yaw = Math.atan2(rx, rz);
    await page.evaluate(([x, z, y]) => window.__webgta.teleportPlayer(x, z, y), [px, pz, yaw]);
    await sleep(600);
    await page.keyboard.press('KeyG');
    await sleep(500);
    coverDetail = await page.evaluate(() => ({ inCover: window.__webgta.player.controller.inCover === true, cls: document.querySelector('.wg-cover-indicator')?.className ?? '' }));
    coverOk = coverDetail.inCover && String(coverDetail.cls).includes('is-active');
  }
  check(`${label}: Deckung an Auto genommen (HUD zeigt IN DECKUNG)`, onFoot && coverOk, coverDetail);
  if (coverOk) {
    await page.evaluate(() => window.__webgta.weapons.equip('pdw'));
    await sleep(600);
    const magB = await page.evaluate(() => window.__webgta.weapons.state().magazine);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await sleep(350);
    await page.mouse.up();
    await sleep(200);
    const magA = await page.evaluate(() => window.__webgta.weapons.state().magazine);
    check(`${label}: Schießen aus der Deckung`, magA < magB, { before: magB, after: magA });
    check(`${label}: Screenshot Deckung`, await shot(page, `deckung-${label}`));
    await page.keyboard.press('KeyG');
    await sleep(300);
  }

  // Schadensindikator: Treffer von rechts.
  const dmg = await page.evaluate(() => {
    const c = window.__webgta.player.controller;
    c.applyDamage(18, 'test', { x: c.position.x + 6, y: 1, z: c.position.z + 0.01 });
    const el = document.querySelector('.wg-dmg-arrow');
    const vig = document.querySelector('.wg-vignette');
    return { visible: el?.classList.contains('is-visible') === true, transform: el?.style.transform ?? '', vignette: Number(vig?.style.opacity ?? 0) };
  });
  check(`${label}: Schadensindikator (Pfeil + Vignette) bei Treffer`, dmg.visible && /rotate/.test(dmg.transform) && dmg.vignette > 0.1, dmg);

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
