#!/usr/bin/env node
/**
 * Browser-Test Runde 2 für Web GTA: Läden, Taxi-Job „Nachtfahrt“, 25 Kiezpakete,
 * Missionen „Schattenfahrt“ und „Heisse Ware“, Erfolge/Statistik/Zielhilfe,
 * Touch/Joystick/Layout, Gesamtablauf/Regression, F6/F7/F9 und Performance.
 *
 * Aufruf:
 *   node e2e/webgta-features.mjs
 *   WEBGTA_URL=http://localhost:4173/web-gta.html node e2e/webgta-features.mjs
 *
 * Hinweise:
 * - Bilder/Modelle werden im Test abgebrochen (Software-Renderer der VM ist sonst zu langsam).
 *   Der vollständige Ladecheck ohne Blockierung ist separat in docs/WEB_GTA_TESTBERICHT_2.md notiert.
 * - Getestet wird das echte Spiel über Tastatur/Maus/Touch und die Debug-Schnittstelle
 *   window.__webgta (nur Teleport/Setup für reproduzierbare Ausgangslagen).
 * - Bekannte Fehler (ESC im Laden, „Weiter“ bei aktiver Heisse Ware, tote Statistik,
 *   nicht antippbarer Missions-Hinweis, Radio/Hupe über HUD, Tutorial über HUD) werden
 *   als eigene Checks geführt und schlagen fehl, solange sie bestehen.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.WEBGTA_URL ?? 'http://localhost:4173/web-gta.html';
const OUT_DIR = path.resolve(__dirname, process.env.WEBGTA_OUT ?? 'screenshots');
const RESULT_FILE = path.resolve(__dirname, 'results', 'features-last-run.json');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, area, ok, detail) {
  checks.push({ id, area, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 300) : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function prepareContext(ctx, { clearStorage = false } = {}) {
  await ctx.addInitScript((clear) => {
    try {
      if (clear) localStorage.clear();
      localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'low' }));
    } catch {
      // ignorieren
    }
  }, clearStorage);
  // Schwere Bild-Assets abbrechen (Software-Renderer); Logik/Modelle laufen vollständig.
  await ctx.route(/\.(webp|jpg|jpeg|png|hdr|exr)$/i, (route) => route.abort());
}

async function waitReady(page, timeout = 300000) {
  await page.waitForFunction(
    () => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true,
    null,
    { timeout },
  );
  await sleep(500);
}

async function shot(page, name) {
  try {
    await page.screenshot({ path: path.join(OUT_DIR, name) });
  } catch (error) {
    console.log(`  (Screenshot ${name} fehlgeschlagen: ${String(error).slice(0, 120)})`);
  }
}

const BLOCKED_ASSET_RE = /\.(webp|jpg|jpeg|png|hdr|exr)\b/i;
function realConsoleErrors(logs) {
  return logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture|cloudflareinsights/.test(m));
}
function realFailedRequests(logs) {
  return logs.failedRequests.filter((m) => !BLOCKED_ASSET_RE.test(m) && !/\/assets\/webgta\/[^ ]*\(net::ERR_ABORTED\)/.test(m));
}
function attachLogs(page) {
  const logs = { consoleErrors: [], pageErrors: [], failedRequests: [], httpErrors: [] };
  page.on('console', (m) => {
    if (m.type() === 'error') logs.consoleErrors.push(m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e).slice(0, 300)));
  page.on('requestfailed', (r) => logs.failedRequests.push(`${r.url()} (${r.failure()?.errorText})`));
  page.on('response', (r) => {
    if (r.status() >= 400) logs.httpErrors.push(`${r.status()} ${r.url()}`);
  });
  return logs;
}

async function waitFor(page, fn, timeoutMs = 20000, arg = null) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    last = await page.evaluate(fn, arg);
    if (last) return last;
    await sleep(250);
  }
  return last;
}

async function centerOf(page, selector) {
  for (let i = 0; i < 24; i += 1) {
    const p = await page.evaluate((s) => {
      const b = document.querySelector(s)?.getBoundingClientRect();
      if (!b || b.width === 0 || b.height === 0) return null;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height };
    }, selector);
    if (p) return p;
    await sleep(250);
  }
  return null;
}

async function tapSelector(page, selector, waitMs = 1200) {
  const p = await centerOf(page, selector);
  if (!p) throw new Error(`Element für Touch-Tap fehlt: ${selector}`);
  await page.touchscreen.tap(p.x, p.y);
  await sleep(waitMs);
  return p;
}

async function clickShopOption(page, text) {
  const ok = await page.evaluate((needle) => {
    const btn = Array.from(document.querySelectorAll('.wg-shop-btn')).find((b) => (b.textContent ?? '').includes(needle));
    if (!btn) return false;
    btn.click();
    return true;
  }, text);
  if (!ok) throw new Error(`Shop-Option fehlt: ${text}`);
  await sleep(700);
}

async function reloadAndContinue(page) {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await waitReady(page);
  const cont = await page.evaluate(() => {
    const b = document.querySelector('.wg-start-continue');
    return !!b && !b.hidden;
  });
  if (cont) await page.click('.wg-start-continue');
  else await page.click('.wg-start-new');
  await sleep(1800);
  return cont;
}

async function openPause(page) {
  const paused = await page.evaluate(() => window.__webgta.ui.isPaused);
  if (!paused) {
    await page.keyboard.press('Escape');
    await sleep(700);
  }
}
async function closePause(page) {
  const paused = await page.evaluate(() => window.__webgta.ui.isPaused);
  if (paused) {
    await page.click('.wg-pause-resume');
    await sleep(700);
  }
}

async function resetFree(page, x = -24, z = 10) {
  await page.evaluate(({ px, pz }) => {
    const w = window.__webgta;
    w.missions.cancelMission();
    w.extras.resetJob();
    if (w.vehicles.active) w.vehicles.exitVehicle();
    w.player.setOnFoot(true);
    w.player.controller.teleport(px, w.world.getGroundHeight(px, pz), pz, Math.PI);
  }, { px: x, pz: z });
  await sleep(800);
}

async function runSection(name, fn) {
  try {
    await fn();
  } catch (error) {
    check(`${name}: Abschnitt ohne Abbruch`, name, false, String(error?.stack ?? error).slice(0, 500));
  }
}

// ---------------------------------------------------------------- Desktop: Läden

async function testShops(page) {
  await runSection('Läden', async () => {
    await resetFree(page);
    const shops = [
      { id: 'workshop', x: -234, z: 200, title: 'Schrauberei Kalle', hint: 'Schrauberei Kalle' },
      { id: 'weaponShop', x: 246, z: -200, title: 'Eisen & Oel', hint: 'Eisen & Oel' },
      { id: 'foodStand', x: 300, z: 648, title: 'Küstenwurst', hint: 'Küstenwurst' },
    ];
    for (const s of shops) {
      await resetFree(page, s.x, s.z);
      const info = await page.evaluate(({ x, z }) => {
        const w = window.__webgta;
        const hint = document.querySelector('.wg-shop-hint');
        return {
          gy: w.world.getGroundHeight(x, z),
          colliders: w.world.colliders.queryCircle(x, z, 0.4).length,
          hintHidden: hint?.hidden,
          hintText: hint?.textContent ?? '',
          hintTag: hint?.tagName,
        };
      }, s);
      check(`${s.id}: begehbar (Boden, keine Kollider)`, 'Läden', info.gy >= 0 && info.colliders === 0, info);
      check(`${s.id}: Hinweis erscheint`, 'Läden', info.hintHidden === false && info.hintText.includes(s.hint), info.hintText);
      await page.keyboard.press('e');
      await sleep(900);
      const opened = await page.evaluate(() => ({
        open: window.__webgta.shops.isPanelOpen,
        title: document.querySelector('.wg-shop-panel__title')?.textContent ?? '',
        hidden: document.querySelector('.wg-shop-panel')?.hidden,
      }));
      check(`${s.id}: E öffnet Panel`, 'Läden', opened.open === true && opened.hidden === false && opened.title.includes(s.title), opened);
      await shot(page, `f2-02-shop-${s.id}.png`);
      await page.click('.wg-shop-close');
      await sleep(600);
    }

    // ESC im Laden: Panel zu, aber Pausenmenü darf nicht aufgehen (bekannter Fehler).
    await resetFree(page, 246, -200);
    await page.keyboard.press('e');
    await sleep(800);
    await page.keyboard.press('Escape');
    await sleep(700);
    const esc = await page.evaluate(() => ({
      panelOpen: window.__webgta.shops.isPanelOpen,
      paused: window.__webgta.ui.isPaused,
      pauseHidden: document.querySelector('.wg-menu--pause')?.hidden,
    }));
    check('ESC im Laden schließt nur das Panel (kein Pausenmenü)', 'Läden', esc.panelOpen === false && esc.paused === false, esc);
    await shot(page, 'f2-13-esc-laden-pause.png');
    await closePause(page);
    await page.evaluate(() => {
      const w = window.__webgta;
      if (w.shops.isPanelOpen) document.querySelector('.wg-shop-close')?.click();
    });
    await sleep(500);

    // Waffenladen
    await resetFree(page, 246, -200);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.restoreStats({ health: 100, armor: 0, stamina: 100, cash: 500 });
      w.player.combat.setWeapon?.('fists');
      w.police.wantedSystem.reset('Test');
    });
    await sleep(500);
    await page.keyboard.press('e');
    await sleep(800);
    const w0 = await page.evaluate(() => ({
      cash: window.__webgta.player.controller.cash,
      reserve: window.__webgta.player.combat.getAmmo('pistol').reserve,
      title: document.querySelector('.wg-shop-panel__title')?.textContent,
    }));
    check('Waffenladen: Startwerte (500 $, Pistole 12/24)', 'Läden', w0.cash === 500 && w0.reserve === 24, w0);
    await clickShopOption(page, 'Munition kaufen');
    const w1 = await page.evaluate(() => ({
      cash: window.__webgta.player.controller.cash,
      reserve: window.__webgta.player.combat.getAmmo('pistol').reserve,
      toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
    }));
    check('Waffenladen: Pistolen-Munition 20 $ (500→480, Reserve 24→36)', 'Läden', w1.cash === 480 && w1.reserve === 36 && w1.toasts.some((t) => t.includes('Munition gekauft')), w1);
    await clickShopOption(page, 'Vesper MK-2 kaufen');
    const w2 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        cash: w.player.controller.cash,
        weapon: w.player.combat.getCurrentWeaponId?.() ?? w.player.combat.currentWeaponId ?? null,
        smg: w.player.combat.getAmmo('smg'),
        ach: w.getAchievements().unlocked,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Waffenladen: Vesper MK-2 350 $ (480→130, SMG 30/120, Erfolg firstWeapon)', 'Läden', w2.cash === 130 && w2.smg?.magazine === 30 && w2.smg?.reserve === 120 && w2.ach.includes('firstWeapon'), w2);
    await clickShopOption(page, 'Munition kaufen');
    const w3 = await page.evaluate(() => ({
      cash: window.__webgta.player.controller.cash,
      smg: window.__webgta.player.combat.getAmmo('smg'),
    }));
    check('Waffenladen: Vesper-Munition 35 $ (130→95, Reserve 120→150)', 'Läden', w3.cash === 95 && w3.smg?.reserve === 150, w3);
    await clickShopOption(page, 'Bellwether 12 kaufen');
    const w4 = await page.evaluate(() => ({
      cash: window.__webgta.player.controller.cash,
      shotgun: window.__webgta.player.combat.getAmmo('shotgun'),
      owned: window.__webgta.save.state.weapons.owned,
      toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
    }));
    check('Waffenladen: Bellwether 600 $ bei 95 $ → Meldung, kein Abzug', 'Läden', w4.cash === 95 && !w4.owned.includes('shotgun') && w4.toasts.some((t) => /Zu wenig Geld/i.test(t)), w4);
    await shot(page, 'f2-04-waffenladen-zu-wenig-geld.png');
    await page.evaluate(() => window.__webgta.player.controller.addCash(885));
    await sleep(400);
    await clickShopOption(page, 'Bellwether 12 kaufen');
    const w5 = await page.evaluate(() => ({
      cash: window.__webgta.player.controller.cash,
      shotgun: window.__webgta.player.combat.getAmmo('shotgun'),
    }));
    check('Waffenladen: Bellwether 600 $ (980→380, 6/24)', 'Läden', w5.cash === 380 && w5.shotgun?.magazine === 6 && w5.shotgun?.reserve === 24, w5);
    await clickShopOption(page, 'Munition kaufen');
    const w6 = await page.evaluate(() => ({
      cash: window.__webgta.player.controller.cash,
      shotgun: window.__webgta.player.combat.getAmmo('shotgun'),
    }));
    check('Waffenladen: Bellwether-Munition 40 $ (380→340, Reserve 24→30)', 'Läden', w6.cash === 340 && w6.shotgun?.reserve === 30, w6);
    await page.click('.wg-shop-close');
    await sleep(600);

    // Hotdog
    await resetFree(page, 300, 648);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.restoreStats({ health: 40, armor: 0, stamina: 100, cash: 305 });
    });
    await sleep(500);
    await page.keyboard.press('e');
    await sleep(800);
    await clickShopOption(page, 'Hotdog essen');
    const f1 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        health: w.player.controller.getStats().health,
        cash: w.player.controller.cash,
        hotdogs: w.save.state.stats.hotdogs,
        ach: w.getAchievements().unlocked,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Imbiss: Hotdog 15 $ heilt 40→100, 305→290, hotdogs=1, Erfolg regular', 'Läden', f1.health === 100 && f1.cash === 290 && f1.hotdogs === 1 && f1.ach.includes('regular'), f1);
    await clickShopOption(page, 'Hotdog essen');
    const f2 = await page.evaluate(() => ({
      cash: window.__webgta.player.controller.cash,
      toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
    }));
    check('Imbiss: zweiter Hotdog → „schon satt“, kein Abzug', 'Läden', f2.cash === 290 && f2.toasts.some((t) => /schon satt/i.test(t)), f2);
    await page.click('.wg-shop-close');
    await sleep(600);

    // Werkstatt
    await resetFree(page, -234, 200);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.restoreStats({ health: 100, armor: 0, stamina: 100, cash: 1000 });
      const entry = w.vehicles.spawnVehicle('kestrel240', -234, 200, 0);
      w.vehicles.enterVehicle(entry);
      w.police.wantedSystem.reset('Test');
    });
    await sleep(900);
    await page.evaluate(() => window.__webgta.damageVehicle(93.1));
    await sleep(500);
    await page.keyboard.press('e');
    await sleep(800);
    const beforeRepair = await page.evaluate(() => ({
      cash: window.__webgta.player.controller.cash,
      hp: window.__webgta.vehicles.active?.physics.health,
      open: window.__webgta.shops.isPanelOpen,
    }));
    await clickShopOption(page, 'Reparieren');
    const r1 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        cash: w.player.controller.cash,
        hp: w.vehicles.active?.physics.health,
        repairs: w.save.state.stats.repairs,
        ach: w.getAchievements().unlocked,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Werkstatt: Reparatur bei ~7 HP kostet 143 $, Auto 100 HP, repairs=1, Erfolg mechanic', 'Läden', beforeRepair.open && r1.hp === 100 && r1.cash === beforeRepair.cash - 143 && r1.repairs === 1 && r1.ach.includes('mechanic'), { beforeRepair, r1 });
    await clickShopOption(page, 'Reparieren');
    const r2 = await page.evaluate(() => ({
      cash: window.__webgta.player.controller.cash,
      toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
    }));
    check('Werkstatt: Reparatur bei vollem Auto → „Auto ist wie neu“, kein Abzug', 'Läden', r2.cash === r1.cash && r2.toasts.some((t) => /wie neu/i.test(t)), r2);
    // Umlackieren bei Hitze 60 (3★): Hitze bleibt.
    await page.evaluate(() => {
      const w = window.__webgta;
      w.police.wantedSystem.load({ heat: 60, cooldownAt: 0 });
      w.__colorBefore = w.vehicles.active?.physics.color ?? w.vehicles.active?.rig?.bodyColor ?? null;
    });
    await sleep(500);
    await clickShopOption(page, 'Umlackieren');
    const p1 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        cash: w.player.controller.cash,
        heat: w.police.wantedSystem.heat,
        level: w.police.wantedSystem.level,
        color: w.vehicles.active?.physics.color ?? w.vehicles.active?.rig?.bodyColor ?? null,
        colorBefore: w.__colorBefore,
        ach: w.getAchievements().unlocked,
      };
    });
    check('Werkstatt: Umlackieren bei Hitze 60 kostet 100 $, Farbe neu, Hitze bleibt 60 (3★)', 'Läden', p1.cash === r1.cash - 100 && p1.heat === 60 && p1.level === 3 && p1.color !== p1.colorBefore, p1);
    // Umlackieren bei Hitze 30 (2★): ein Stern weniger.
    await page.evaluate(() => window.__webgta.police.wantedSystem.load({ heat: 30, cooldownAt: 0 }));
    await sleep(500);
    await clickShopOption(page, 'Umlackieren');
    const p2 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        cash: w.player.controller.cash,
        heat: w.police.wantedSystem.heat,
        level: w.police.wantedSystem.level,
        saveLevel: w.save.state.wanted.level,
        ach: w.getAchievements().unlocked,
      };
    });
    check('Werkstatt: Umlackieren bei Hitze 30 → 100 $, Hitze 10 (1★), Save wanted.level=1, Erfolg tuner', 'Läden', p2.cash === p1.cash - 100 && p2.heat === 10 && p2.level === 1 && p2.saveLevel === 1 && p2.ach.includes('tuner'), p2);
    await page.click('.wg-shop-close');
    await sleep(500);
    await resetFree(page);
  });
}

// ---------------------------------------------------------------- Desktop: Taxi-Job

async function testTaxi(page) {
  await runSection('Taxi-Job', async () => {
    await resetFree(page, -234, -360);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.restoreStats({ health: 100, armor: 0, stamina: 100, cash: 100 });
      w.police.wantedSystem.reset('Test');
    });
    await sleep(500);
    const hint = await page.evaluate(() => {
      const el = document.querySelector('.wg-extra-hint');
      return { hidden: el?.hidden, text: el?.textContent ?? '', tag: el?.tagName };
    });
    check('Taxistand: Hinweis erscheint', 'Taxi-Job', hint.hidden === false && hint.text.includes('Nachtfahrt'), hint);
    await page.keyboard.press('e');
    await sleep(1400);
    const t1 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        active: w.extras.job.active,
        dest: w.extras.job.currentIndex,
        vehicle: w.vehicles.active?.physics.spec.id ?? null,
        hudHidden: document.querySelector('.wg-extra-job')?.hidden,
        hudMsg: document.querySelector('.wg-extra-job__msg')?.textContent ?? '',
        timer: document.querySelector('.wg-extra-job__timer')?.textContent ?? '',
        limit: w.extras.job.timeLimitSec,
        cash: w.player.controller.cash,
      };
    });
    check('Taxi: E startet Nachtfahrt (City Cab 90, Ziel + Timer im HUD)', 'Taxi-Job', t1.active === true && t1.vehicle === 'cityCab90' && t1.hudHidden === false && /\d+ m/.test(t1.hudMsg) && /^\d+:\d\d$/.test(t1.timer) && t1.limit >= 60 && t1.limit <= 90, t1);
    await shot(page, 'f2-15-taxi-aktiv.png');
    // Ziel erreichen: Fahrzeug auf das Ziel setzen.
    await page.evaluate(() => {
      const w = window.__webgta;
      const tx = w.extras.targetX;
      const tz = w.extras.targetZ;
      w.vehicles.active.physics.reset(tx, tz, 0);
    });
    await sleep(1600);
    const t2 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        active: w.extras.job.active,
        cash: w.player.controller.cash,
        taxiJobs: w.save.state.stats.taxiJobs,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
        hudHidden: document.querySelector('.wg-extra-job')?.hidden,
      };
    });
    check('Taxi: Ziel erreicht → Belohnung 120–350 $, Toast, taxiJobs=1, HUD aus', 'Taxi-Job', t2.active === false && t2.cash >= 220 && t2.cash <= 450 && t2.taxiJobs === 1 && t2.toasts.some((t) => /Nachtfahrt geschafft/i.test(t)) && t2.hudHidden === true, t2);
    await shot(page, 'f2-16-taxi-fertig.png');
    // Zeitablauf
    await page.evaluate(() => {
      const w = window.__webgta;
      w.extras.resetJob();
      if (w.vehicles.active) w.vehicles.exitVehicle();
      w.player.setOnFoot(true);
      w.player.controller.teleport(-234, w.world.getGroundHeight(-234, -360), -360, 0);
    });
    await sleep(1200);
    await page.keyboard.press('e');
    await sleep(1300);
    const cashBeforeFail = await page.evaluate(() => window.__webgta.player.controller.cash);
    await page.evaluate(() => { window.__webgta.extras.job.timeLeftSec = 0.25; });
    await sleep(1400);
    const t3 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        active: w.extras.job.active,
        cash: w.player.controller.cash,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
        hudHidden: document.querySelector('.wg-extra-job')?.hidden,
      };
    });
    check('Taxi: Zeitablauf → Fehlschlag „Zeit abgelaufen“, kein Geld', 'Taxi-Job', t3.active === false && t3.cash === cashBeforeFail && t3.toasts.some((t) => /Zeit abgelaufen/i.test(t)), t3);
    await shot(page, 'f2-17-taxi-zeitablauf.png');
    // Wiederholbar: dritter Start
    await page.keyboard.press('e');
    await sleep(1300);
    const t4 = await page.evaluate(() => ({ active: window.__webgta.extras.job.active, vehicle: window.__webgta.vehicles.active?.physics.spec.id ?? null }));
    check('Taxi: nach Fehlschlag erneut startbar', 'Taxi-Job', t4.active === true && t4.vehicle === 'cityCab90', t4);
    // Während aktiver Mission startet Taxi nicht.
    await resetFree(page, -234, -360);
    await page.evaluate(() => window.__webgta.missions.startMission('delivery'));
    await sleep(900);
    await page.keyboard.press('e');
    await sleep(900);
    const t5 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        mission: w.missions.getDebugState().activeId,
        jobActive: w.extras.job.active,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Taxi: während aktiver Mission kein Start („Taxi-Job pausiert“)', 'Taxi-Job', t5.mission === 'delivery' && t5.jobActive === false && t5.toasts.some((t) => /pausiert/i.test(t)), t5);
    await shot(page, 'f2-18-taxi-waehrend-mission.png');
    await resetFree(page);
  });
}

// ---------------------------------------------------------------- Desktop: Kiezpakete

async function testPackages(page) {
  await runSection('Kiezpakete', async () => {
    await resetFree(page, -234, -280);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.restoreStats({ health: 100, armor: 0, stamina: 100, cash: 438 });
      w.save.updatePickups({ collected: [] });
      w.extras.syncFromSave();
    });
    await sleep(900);
    const p1 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        cash: w.player.controller.cash,
        collected: w.save.state.pickups.collected.slice(),
        counter: document.querySelector('.wg-packages')?.textContent ?? '',
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Kiezpaket 01 zu Fuß: +25 $, 1/25, Toast, Save', 'Kiezpakete', p1.cash === 463 && p1.collected.includes('kiezpaket-01') && p1.toasts.some((t) => /Kiezpaket 1\/25/.test(t)), p1);
    await shot(page, 'f2-19-kiezpaket-zu-fuss.png');
    await sleep(700);
    const p1b = await page.evaluate(() => window.__webgta.player.controller.cash);
    check('Kiezpaket 01: kein Doppel-Einsammeln beim Bleiben', 'Kiezpakete', p1b === 463, { cash: p1b });
    // Paket 02 mit Auto
    await page.evaluate(() => {
      const w = window.__webgta;
      const entry = w.vehicles.spawnVehicle('kestrel240', -246, -200, 0);
      w.vehicles.enterVehicle(entry);
    });
    await sleep(1100);
    const p2 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        cash: w.player.controller.cash,
        collected: w.save.state.pickups.collected.slice(),
        vehicle: w.vehicles.active?.physics.spec.id ?? null,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Kiezpaket 02 mit Auto: +25 $, 2/25', 'Kiezpakete', p2.cash === 488 && p2.collected.includes('kiezpaket-02') && p2.vehicle === 'kestrel240', p2);
    await shot(page, 'f2-20-kiezpaket-auto.png');
    // Neuladen: Pakete bleiben weg.
    await page.evaluate(() => window.__webgta.save.save('manual'));
    await reloadAndContinue(page);
    const p3 = await page.evaluate(() => {
      const w = window.__webgta;
      return { cash: w.player.controller.cash, collected: w.save.state.pickups.collected.slice(), toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent) };
    });
    check('Kiezpakete nach Neuladen/„Weiter“: 488 $, 2/25 erhalten', 'Kiezpakete', p3.cash === 488 && p3.collected.length === 2, p3);
    await page.evaluate(() => {
      const w = window.__webgta;
      if (w.vehicles.active) w.vehicles.exitVehicle();
      w.player.setOnFoot(true);
      w.player.controller.teleport(-234, w.world.getGroundHeight(-234, -280), -280, 0);
    });
    await sleep(1100);
    const p4 = await page.evaluate(() => window.__webgta.player.controller.cash);
    check('Kiezpaket 01 nach Neuladen erneut besucht: kein Extra-Geld', 'Kiezpakete', p4 === 488, { cash: p4 });
    await shot(page, 'f2-21-kiezpaket-nach-neuladen.png');
    // 24 Pakete per Save, Paket 25 einsammeln.
    await page.evaluate(() => {
      const w = window.__webgta;
      const ids = [];
      for (let i = 1; i <= 24; i += 1) ids.push(`kiezpaket-${String(i).padStart(2, '0')}`);
      w.save.updatePickups({ collected: ids });
      w.extras.syncFromSave();
      if (w.vehicles.active) w.vehicles.exitVehicle();
      w.player.setOnFoot(true);
      w.player.controller.teleport(280, w.world.getGroundHeight(280, 686), 686, 0);
    });
    await sleep(1300);
    const p5 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        cash: w.player.controller.cash,
        collected: w.save.state.pickups.collected.length,
        ach: w.getAchievements().unlocked,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Alle 25 Kiezpakete: letztes Paket +525 $ (25 + 500), 25/25, Erfolg packageCollector', 'Kiezpakete', p5.cash === 488 + 525 && p5.collected === 25 && p5.ach.includes('packageCollector') && p5.toasts.some((t) => /Alle 25 Kiezpakete/.test(t)), p5);
    await shot(page, 'f2-22-kiezpakete-alle-25.png');
    await sleep(900);
    const p6 = await page.evaluate(() => window.__webgta.player.controller.cash);
    check('Alle 25: kein zweiter Bonus', 'Kiezpakete', p6 === 488 + 525, { cash: p6 });
  });
}

// ---------------------------------------------------------------- Desktop: Missionen

async function testMissions(page) {
  await runSection('Schattenfahrt', async () => {
    await resetFree(page, -160, -240);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.restoreStats({ health: 100, armor: 0, stamina: 100, cash: 1000 });
      w.police.wantedSystem.reset('Test');
    });
    await sleep(500);
    await page.keyboard.press('e');
    await sleep(1500);
    const s1 = await page.evaluate(() => {
      const w = window.__webgta;
      const ct = w.missions.chaseTarget;
      return {
        active: w.missions.getDebugState().activeId,
        status: w.missions.getDebugState().statuses.shadow,
        vehicle: w.vehicles.active?.physics.spec.id ?? null,
        target: { x: ct.x, z: ct.z },
        hudHidden: document.querySelector('.wg-mission')?.hidden,
        timer: document.querySelector('.wg-mission__timer')?.textContent ?? '',
        timeLeft: w.missions.getDebugState().timeLeftSec,
      };
    });
    await sleep(1800);
    const s1b = await page.evaluate(() => {
      const ct = window.__webgta.missions.chaseTarget;
      return { x: ct.x, z: ct.z };
    });
    const moved = Math.hypot(s1b.x - s1.target.x, s1b.z - s1.target.z);
    check('Schattenfahrt: E startet, Zielauto fährt los, HUD + Timer (140 s)', 'Schattenfahrt', s1.active === 'shadow' && s1.vehicle === 'kestrel240' && s1.hudHidden === false && s1.timeLeft > 130 && s1.timeLeft <= 140 && moved > 1.5, { s1, moved: +moved.toFixed(2) });
    await shot(page, 'f2-24-schattenfahrt-aktiv.png');
    // Zu weit weg → „Ziel entwischt“ (Toleranz per Debug kurz vor Ablauf setzen).
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.teleport(300, w.world.getGroundHeight(300, 300), 300, 0);
      w.missions.chaseTarget.farSec = 5.95;
    });
    await sleep(1400);
    const s2 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        active: w.missions.getDebugState().activeId,
        status: w.missions.getDebugState().statuses.shadow,
        failed: w.save.state.missions.failed.slice(),
        cash: w.player.controller.cash,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Schattenfahrt: zu weit weg → „Ziel entwischt“, Fehlschlag, Save failed=[shadow], kein Geld', 'Schattenfahrt', s2.active === null && s2.status === 'failed' && s2.failed.includes('shadow') && s2.cash === 1000 && s2.toasts.some((t) => /Ziel entwischt/i.test(t)), s2);
    await shot(page, 'f2-25-schattenfahrt-entwischt.png');
    // E-Neustart
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.teleport(-160, w.world.getGroundHeight(-160, -240), -240, 0);
    });
    await sleep(900);
    await page.keyboard.press('e');
    await sleep(1400);
    const s3 = await page.evaluate(() => ({ active: window.__webgta.missions.getDebugState().activeId, status: window.__webgta.missions.getDebugState().statuses.shadow }));
    check('Schattenfahrt: E-Neustart nach Fehlschlag', 'Schattenfahrt', s3.active === 'shadow' && s3.status === 'active', s3);
    // Zielauto am Ziel stoppen; 20 m weg → kein Abschluss; 6 m weg → nach ~3 s Abschluss.
    await page.evaluate(() => {
      const w = window.__webgta;
      const ct = w.missions.chaseTarget;
      ct.physics.reset(ct.destX, ct.destZ, 0);
      ct.arrived = true;
      w.player.controller.teleport(ct.destX + 20, w.world.getGroundHeight(ct.destX + 20, ct.destZ), ct.destZ, 0);
    });
    await sleep(1700);
    const s4 = await page.evaluate(() => ({ active: window.__webgta.missions.getDebugState().activeId, cash: window.__webgta.player.controller.cash }));
    check('Schattenfahrt: Zielauto gestoppt, Spieler 20 m weg → noch kein Abschluss', 'Schattenfahrt', s4.active === 'shadow' && s4.cash === 1000, s4);
    await page.evaluate(() => {
      const w = window.__webgta;
      const ct = w.missions.chaseTarget;
      w.player.controller.teleport(ct.destX + 6, w.world.getGroundHeight(ct.destX + 6, ct.destZ), ct.destZ, 0);
    });
    const done = await waitFor(page, () => window.__webgta.missions.getDebugState().activeId === null && window.__webgta.missions.getDebugState().statuses.shadow === 'completed', 16000);
    const s5 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        active: w.missions.getDebugState().activeId,
        status: w.missions.getDebugState().statuses.shadow,
        cash: w.player.controller.cash,
        completed: w.save.state.missions.completed.slice(),
        missionsCompleted: w.save.state.stats.missionsCompleted,
        ach: w.getAchievements().unlocked,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Schattenfahrt: <8 m für 3 s → Erfolg +700 $, Toast, Erfolg firstJob, Save completed', 'Schattenfahrt', !!done && s5.status === 'completed' && s5.cash === 1700 && s5.completed.includes('shadow') && s5.missionsCompleted === 1 && s5.ach.includes('firstJob') && s5.toasts.some((t) => /Schattenfahrt/.test(t) && /geschafft/i.test(t)), s5);
    await shot(page, 'f2-26-schattenfahrt-fertig.png');
    // Ramme: Zielauto per Rempler zerstören.
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.teleport(-160, w.world.getGroundHeight(-160, -240), -240, 0);
    });
    await sleep(900);
    await page.keyboard.press('e');
    await sleep(1300);
    await page.evaluate(() => {
      const w = window.__webgta;
      const ct = w.missions.chaseTarget;
      ct.fixedUpdate(0.05, ct.x, ct.z, 22, true);
    });
    await sleep(1000);
    const s6 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        status: w.missions.getDebugState().statuses.shadow,
        cash: w.player.controller.cash,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Schattenfahrt: Zielauto gerammt/gestoppt → sofort Erfolg +700 $', 'Schattenfahrt', s6.status === 'completed' && s6.cash === 2400 && s6.toasts.some((t) => /Zielauto gestoppt/i.test(t)), s6);
    await shot(page, 'f2-27-schattenfahrt-gerammt.png');
    await resetFree(page);
  });

  await runSection('Heisse Ware', async () => {
    await resetFree(page, -243.5, 512);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.restoreStats({ health: 100, armor: 0, stamina: 100, cash: 2400 });
      w.police.wantedSystem.reset('Test');
    });
    await sleep(600);
    const h0 = await page.evaluate(() => {
      const el = document.querySelector('.wg-extra-hint');
      return { hidden: el?.hidden, text: el?.textContent ?? '', gy: window.__webgta.world.getGroundHeight(-243.5, 512), colliders: window.__webgta.world.colliders.queryCircle(-243.5, 512, 0.4).length };
    });
    check('Heisse Ware: Startpunkt begehbar, Hinweis erscheint', 'Heisse Ware', h0.gy >= 0 && h0.colliders === 0 && h0.hidden === false && h0.text.includes('Heisse Ware'), h0);
    await page.keyboard.press('e');
    await sleep(1400);
    const h1 = await page.evaluate(() => {
      const w = window.__webgta;
      const car = w.vehicles.vehicles.find((v) => v.id === w.missions.heistCarId);
      return {
        active: w.missions.getDebugState().activeId,
        carId: car?.id ?? null,
        carX: car?.physics.x ?? null,
        carZ: car?.physics.z ?? null,
        hp: car?.physics.health ?? null,
        hudMsg: document.querySelector('.wg-mission__msg')?.textContent ?? '',
        wanted: w.police.wantedSystem.level,
      };
    });
    check('Heisse Ware: E startet ohne Fahrzeug, Vipera RS am Start (-240,512), HP 90, HUD „besteigen“', 'Heisse Ware', h1.active === 'heist' && h1.carId?.startsWith('viperaRS') && Math.abs(h1.carX + 240) < 2 && Math.abs(h1.carZ - 512) < 2 && h1.hp === 90 && /besteigen/i.test(h1.hudMsg) && h1.wanted === 0, h1);
    await shot(page, 'f2-28-heist-start.png');
    // Falsches Auto (Kestrel) → nichts.
    await page.evaluate(() => {
      const w = window.__webgta;
      const entry = w.vehicles.spawnVehicle('kestrel240', -243, 512, 0);
      w.vehicles.enterVehicle(entry);
    });
    await sleep(900);
    const h2 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        vehicle: w.vehicles.active?.physics.spec.id ?? null,
        heistEntered: w.missions.heistEntered ?? w.missions.getDebugState().heistEntered ?? null,
        wanted: w.police.wantedSystem.level,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Heisse Ware: falsches Auto (Kestrel) löst keinen Alarm aus', 'Heisse Ware', h2.vehicle === 'kestrel240' && h2.heistEntered === false && h2.wanted === 0 && !h2.toasts.some((t) => /Alarm/i.test(t)), h2);
    await shot(page, 'f2-30-heist-falsches-auto.png');
    // Vipera einsteigen → 2 Sterne.
    await page.evaluate(() => {
      const w = window.__webgta;
      const car = w.vehicles.vehicles.find((v) => v.id === w.missions.heistCarId);
      w.vehicles.enterVehicle(car);
    });
    await sleep(1100);
    const h3 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        vehicle: w.vehicles.active?.physics.spec.id ?? null,
        heistEntered: w.missions.heistEntered ?? w.missions.getDebugState().heistEntered ?? null,
        wanted: w.police.wantedSystem.level,
        heat: w.police.wantedSystem.heat,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Heisse Ware: Vipera einsteigen → 2 Sterne, Alarm-Toast', 'Heisse Ware', h3.vehicle === 'viperaRS' && h3.heistEntered === true && h3.wanted === 2 && h3.toasts.some((t) => /Alarm/i.test(t)), h3);
    await shot(page, 'f2-31-heist-vipera-alarm.png');
    // Garage → Abschluss, Fahndung 0, +750 $.
    await page.evaluate(() => {
      const w = window.__webgta;
      w.vehicles.active.physics.reset(160, 400, 0);
    });
    await sleep(1700);
    const h4 = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        active: w.missions.getDebugState().activeId,
        status: w.missions.getDebugState().statuses.heist,
        cash: w.player.controller.cash,
        wanted: w.police.wantedSystem.level,
        completed: w.save.state.missions.completed.slice(),
        missionsCompleted: w.save.state.stats.missionsCompleted,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Heisse Ware: Garage → Erfolg +750 $, Fahndung 0, Save completed', 'Heisse Ware', h4.status === 'completed' && h4.cash === 3150 && h4.wanted === 0 && h4.completed.includes('heist') && h4.missionsCompleted === 2, h4);
    await shot(page, 'f2-32-heist-garage.png');
    // Auto zerstört → Fehlschlag + frisches Auto am Start.
    await resetFree(page, -243.5, 512);
    await page.keyboard.press('e');
    await sleep(1300);
    await page.evaluate(() => {
      const w = window.__webgta;
      const car = w.vehicles.vehicles.find((v) => v.id === w.missions.heistCarId);
      w.vehicles.enterVehicle(car);
    });
    await sleep(900);
    await page.evaluate(() => window.__webgta.damageVehicle(1000));
    await sleep(1500);
    const h5 = await page.evaluate(() => {
      const w = window.__webgta;
      const cars = w.vehicles.vehicles.filter((v) => v.physics.spec.id === 'viperaRS');
      const fresh = cars.find((v) => !v.physics.destroyed && Math.abs(v.physics.x + 240) < 3 && Math.abs(v.physics.z - 512) < 3);
      return {
        active: w.missions.getDebugState().activeId,
        status: w.missions.getDebugState().statuses.heist,
        cash: w.player.controller.cash,
        wanted: w.police.wantedSystem.level,
        freshId: fresh?.id ?? null,
        freshHp: fresh?.physics.health ?? null,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    check('Heisse Ware: Auto zerstört → Fehlschlag „Fahrzeug zerstört“, frischer Vipera am Start (HP 90)', 'Heisse Ware', h5.active === null && h5.status === 'failed' && h5.cash === 3150 && h5.freshId !== null && h5.freshHp === 90 && h5.toasts.some((t) => /Fahrzeug zerstört/i.test(t)), h5);
    await shot(page, 'f2-33-heist-zerstoert.png');
    await page.evaluate(() => {
      const w = window.__webgta;
      if (w.vehicles.active) w.vehicles.exitVehicle();
      w.player.setOnFoot(true);
      w.player.controller.teleport(-243.5, w.world.getGroundHeight(-243.5, 512), 512, 0);
    });
    await sleep(1000);
    await page.keyboard.press('e');
    await sleep(1300);
    const h6 = await page.evaluate(() => ({ active: window.__webgta.missions.getDebugState().activeId, status: window.__webgta.missions.getDebugState().statuses.heist }));
    check('Heisse Ware: E-Neustart nach Fehlschlag', 'Heisse Ware', h6.active === 'heist' && h6.status === 'active', h6);
    await resetFree(page);
  });

  // Bekannter Fehler: „Weiter“ bei aktiver Heisse Ware.
  await runSection('Heisse Ware Weiter', async () => {
    await resetFree(page, -243.5, 512);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.restoreStats({ health: 72, armor: 15, stamina: 100, cash: 3163 });
      w.police.wantedSystem.reset('Test');
    });
    await sleep(500);
    await page.keyboard.press('e');
    await sleep(1300);
    await page.evaluate(() => {
      const w = window.__webgta;
      const car = w.vehicles.vehicles.find((v) => v.id === w.missions.heistCarId);
      w.vehicles.enterVehicle(car);
    });
    await sleep(1000);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.vehicles.active.physics.reset(80, 360, 0);
      w.save.save('manual');
    });
    await sleep(700);
    const before = await page.evaluate(() => {
      const w = window.__webgta;
      return { carId: w.vehicles.active?.id ?? null, wanted: w.police.wantedSystem.level, cash: w.player.controller.cash };
    });
    await reloadAndContinue(page);
    const after = await page.evaluate(() => {
      const w = window.__webgta;
      return {
        active: w.missions.getDebugState().activeId,
        vehicle: w.vehicles.active?.physics.spec.id ?? null,
        carId: w.vehicles.active?.id ?? null,
        heistEntered: w.missions.heistEntered ?? w.missions.getDebugState().heistEntered ?? null,
        wanted: w.police.wantedSystem.level,
        hudMsg: document.querySelector('.wg-mission__msg')?.textContent ?? '',
        cash: w.player.controller.cash,
      };
    });
    check('Heisse Ware „Weiter“: Spieler sitzt im Vipera, Mission übernimmt das Fahrzeug (heistEntered=true, heistCarId=aktive ID)', 'Heisse Ware', after.active === 'heist' && after.vehicle === 'viperaRS' && after.heistEntered === true && after.heistCarId === after.carId, { before, after });
    await shot(page, 'f2-39-heist-weiter.png');
    await page.evaluate(() => {
      const w = window.__webgta;
      if (w.vehicles.active) w.vehicles.active.physics.reset(160, 400, 0);
    });
    await sleep(1600);
    const garage = await page.evaluate(() => {
      const w = window.__webgta;
      return { active: w.missions.getDebugState().activeId, status: w.missions.getDebugState().statuses.heist, cash: w.player.controller.cash };
    });
    check('Heisse Ware „Weiter“: Fahrt zur Garage schließt Mission ab (+750 $)', 'Heisse Ware', garage.status === 'completed' && garage.cash === 3913, garage);
    await shot(page, 'f2-40-heist-weiter-garage-ohne-erfolg.png');
    await resetFree(page);
  });
}

// ---------------------------------------------------------------- Desktop: Erfolge/Statistik/Zielhilfe

async function testAchievements(page) {
  await runSection('Erfolge/Statistik', async () => {
    await resetFree(page);
    await openPause(page);
    const a1 = await page.evaluate(() => {
      const w = window.__webgta;
      const items = Array.from(document.querySelectorAll('.wg-ach-item'));
      const ach = w.getAchievements();
      return {
        count: items.length,
        countText: document.querySelector('.wg-ach-count')?.textContent ?? '',
        unlocked: ach.unlocked.slice(),
        titles: items.map((i) => i.querySelector('.wg-ach-title')?.textContent ?? ''),
        stats: w.getStats(),
        pauseText: document.querySelector('.wg-menu--pause')?.textContent ?? '',
      };
    });
    check('Pausenmenü: 12 Erfolge vollständig, Zähler x/12 stimmt', 'Erfolge/Statistik', a1.count === 12 && a1.countText === `${a1.unlocked.length}/12` && a1.titles.length === 12 && a1.unlocked.length >= 7, { count: a1.count, countText: a1.countText, unlocked: a1.unlocked });
    const expected = ['firstJob', 'packageCollector', 'firstWeapon', 'tuner', 'mechanic', 'regular'];
    check('Erfolge nach Aktionen: firstJob, packageCollector, firstWeapon, tuner, mechanic, regular freigeschaltet', 'Erfolge/Statistik', expected.every((id) => a1.unlocked.includes(id)), { missing: expected.filter((id) => !a1.unlocked.includes(id)), unlocked: a1.unlocked });
    const st = a1.stats;
    check('Statistik: Missionen 2, Kiezpakete 25, Taxifahrten 1, Geld 3163 $, Fahndung 0', 'Erfolge/Statistik', st.missionsCompleted === 2 && st.packages === 25 && st.taxiJobs === 1 && st.cash === 3163 && st.wanted === 0, { missionsCompleted: st.missionsCompleted, packages: st.packages, taxiJobs: st.taxiJobs, cash: st.cash, wanted: st.wanted });
    check('Statistik: Distanz und Spielzeit werden fortgeschrieben (>0)', 'Erfolge/Statistik', st.distanceM > 0 && st.playTimeSec > 0, { distanceM: st.distanceM, playTimeSec: st.playTimeSec, pauseText: a1.pauseText.match(/Distanz[^A-Za-z]{0,20}/)?.[0] ?? null });
    await shot(page, 'f2-34-pause-erfolge.png');
    // Zielhilfe-Toggle (Einstellungen-Tab im Pausenmenü)
    await page.evaluate(() => document.querySelector('.wg-pause-tab[data-wg-tab="settings"]')?.click());
    await sleep(250);
    const aim0 = await page.evaluate(() => {
      const w = window.__webgta;
      const btn = document.querySelector('.wg-menu--pause [data-wg-aimassist]');
      return { enabled: w.player.isAimAssistEnabled, checked: btn?.getAttribute('aria-checked'), label: btn?.textContent ?? '', save: w.save.state.settings.aimAssist };
    });
    await page.click('.wg-menu--pause [data-wg-aimassist]');
    await sleep(700);
    const aim1 = await page.evaluate(() => {
      const w = window.__webgta;
      const btn = document.querySelector('.wg-menu--pause [data-wg-aimassist]');
      return { enabled: w.player.isAimAssistEnabled, checked: btn?.getAttribute('aria-checked'), label: btn?.textContent ?? '', save: w.save.state.settings.aimAssist, toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent) };
    });
    check('Zielhilfe-Toggle: An→Aus ändert Spielerwert, UI und Save', 'Erfolge/Statistik', aim0.enabled === true && aim1.enabled === false && aim1.checked === 'false' && aim1.save === false, { aim0, aim1 });
    await shot(page, 'f2-36-zielhilfe-aus.png');
    await page.evaluate(() => window.__webgta.save.save('manual'));
    await reloadAndContinue(page);
    const aim2 = await page.evaluate(() => {
      const w = window.__webgta;
      return { enabled: w.player.isAimAssistEnabled, save: w.save.state.settings.aimAssist, toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent) };
    });
    check('Zielhilfe bleibt nach Neuladen aus, kein Doppel-Toast', 'Erfolge/Statistik', aim2.enabled === false && aim2.save === false && !aim2.toasts.some((t) => /Zielhilfe/i.test(t)), aim2);
  });
}

// ---------------------------------------------------------------- Desktop: Gesamtablauf/Regression

async function testRegression(page) {
  await runSection('Regression', async () => {
    await resetFree(page, -22, 9);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.restoreStats({ health: 100, armor: 0, stamina: 100, cash: 500 });
      w.police.wantedSystem.reset('Test');
    });
    await sleep(700);
    await page.keyboard.press('f');
    await sleep(900);
    const carIn = await page.evaluate(() => ({ vehicle: window.__webgta.vehicles.active?.physics.spec.id ?? null, x: window.__webgta.vehicles.active?.physics.x ?? null }));
    await page.keyboard.down('w');
    await sleep(2600);
    await page.keyboard.up('w');
    await sleep(400);
    const carMoved = await page.evaluate(() => ({ x: window.__webgta.vehicles.active?.physics.x ?? null, z: window.__webgta.vehicles.active?.physics.z ?? null, speed: window.__webgta.vehicles.active?.physics.speed ?? null }));
    const dist = carIn.x !== null && carMoved.x !== null ? Math.hypot(carMoved.x - carIn.x, carMoved.z - 7.5) : 0;
    check('Regression: F steigt ins Startauto, W fährt los', 'Regression', carIn.vehicle === 'kestrel240' && dist > 1, { carIn, carMoved, dist: +dist.toFixed(2) });
    await page.keyboard.press('f');
    await sleep(800);
    await page.keyboard.press('2');
    await sleep(600);
    const gun0 = await page.evaluate(() => {
      const w = window.__webgta;
      return { weapon: w.player.combat.getCurrentWeaponId?.() ?? w.player.combat.currentWeaponId ?? null, ammo: w.player.combat.getAmmo('pistol'), shots: w.save.state.stats.shotsFired };
    });
    await page.mouse.click(512, 320);
    await sleep(700);
    const gun1 = await page.evaluate(() => {
      const w = window.__webgta;
      return { ammo: w.player.combat.getAmmo('pistol'), shots: w.save.state.stats.shotsFired };
    });
    check('Regression: Taste 2 → Pistole, Linksklick schießt (Munition −1, shotsFired +1)', 'Regression', gun1.ammo?.magazine === gun0.ammo.magazine - 1 && gun1.shots === gun0.shots + 1, { gun0, gun1 });
    await shot(page, 'f2-37-fahren.png');

    // Save/Weiter mit aktiver Mission delivery.
    await resetFree(page, -22, 9);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.restoreStats({ health: 72, armor: 15, stamina: 100, cash: 3163 });
      w.player.combat.setWeapon?.('smg');
      w.police.wantedSystem.load({ heat: 15, cooldownAt: 0 });
      w.missions.startMission('delivery');
    });
    await sleep(1000);
    await page.evaluate(() => {
      const w = window.__webgta;
      const entry = w.vehicles.spawnVehicle('kestrel240', -160, 240, 0);
      w.vehicles.enterVehicle(entry);
      entry.physics.health = 70;
      entry.physics.color = 3108730;
      w.save.updateMissions({ checkpointIndex: 1, timeLeftSec: 73.7, packageCondition: 100 });
      w.save.save('manual');
    });
    await sleep(700);
    const before = await page.evaluate(() => {
      const w = window.__webgta;
      const v = w.vehicles.active;
      return {
        cash: w.player.controller.cash,
        health: w.player.controller.getStats().health,
        armor: w.player.controller.getStats().armor,
        smg: w.player.combat.getAmmo('smg'),
        car: v ? { x: v.physics.x, z: v.physics.z, hp: v.physics.health, color: v.physics.color } : null,
        mission: w.missions.getDebugState().activeId,
        wanted: w.police.wantedSystem.level,
        aim: w.player.isAimAssistEnabled,
        unlocked: w.getAchievements().unlocked.length,
        packages: w.save.state.pickups.collected.length,
      };
    });
    await reloadAndContinue(page);
    const after = await page.evaluate(() => {
      const w = window.__webgta;
      const v = w.vehicles.active;
      return {
        cash: w.player.controller.cash,
        health: w.player.controller.getStats().health,
        armor: w.player.controller.getStats().armor,
        smg: w.player.combat.getAmmo('smg'),
        car: v ? { x: v.physics.x, z: v.physics.z, hp: v.physics.health, color: v.physics.color, id: v.id } : null,
        mission: w.missions.getDebugState().activeId,
        timeLeft: w.missions.getDebugState().timeLeftSec,
        wanted: w.police.wantedSystem.level,
        aim: w.player.isAimAssistEnabled,
        unlocked: w.getAchievements().unlocked.length,
        packages: w.save.state.pickups.collected.length,
        hudHidden: document.querySelector('.wg-mission')?.hidden,
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    const sameCar = before.car && after.car && Math.abs(before.car.x - after.car.x) < 0.5 && Math.abs(before.car.z - after.car.z) < 0.5 && after.car.hp === 70 && after.car.color === 3108730;
    check('Save/Weiter mit aktiver Mission: Geld, Leben, Rüstung, Munition, Auto, Fahndung, Zielhilfe, Erfolge, Pakete erhalten', 'Regression', after.cash === before.cash && after.health === before.health && after.armor === before.armor && after.smg?.reserve === before.smg?.reserve && sameCar && after.mission === 'delivery' && after.wanted === before.wanted && after.aim === before.aim && after.unlocked === before.unlocked && after.packages === before.packages, { before, after });
    check('Save/Weiter: Missions-HUD und Timer laufen weiter, keine Doppel-Toasts', 'Regression', after.hudHidden === false && after.timeLeft > 60 && after.timeLeft <= 74 && after.toasts.length === 0, { timeLeft: after.timeLeft, hudHidden: after.hudHidden, toasts: after.toasts });
    await shot(page, 'f2-38-weiter-nach-neuladen.png');
    await resetFree(page);
  });

  await runSection('F6/F7/F9/Perf', async () => {
    await resetFree(page, -24, 10);
    const t0 = await page.evaluate(() => ({ hours: window.__webgta.getState().hours, phase: window.__webgta.getState().phase }));
    await page.keyboard.down('F6');
    await sleep(3000);
    await page.keyboard.up('F6');
    await sleep(600);
    const t1 = await page.evaluate(() => ({ hours: window.__webgta.getState().hours, phase: window.__webgta.getState().phase, clock: document.querySelector('#wg-clock')?.textContent ?? '' }));
    check('F6 (halten): Tageszeit spult vor, Uhr ändert sich', 'F6/F7/F9', t1.hours !== t0.hours && t1.clock.length > 0, { t0, t1 });
    await shot(page, 'f2-48-f6-tag-nacht.png');
    const w0 = await page.evaluate(() => window.__webgta.getWeather());
    await page.keyboard.press('F7');
    await sleep(900);
    const w1 = await page.evaluate(() => window.__webgta.getWeather());
    check('F7: Wetter wechselt', 'F6/F7/F9', w1.kind !== w0.kind, { before: w0.kind, after: w1.kind, label: w1.label });
    await sleep(1000);
    await shot(page, 'f2-49-f7-wetter.png');
    const perf = {};
    for (const preset of ['low', 'medium', 'high']) {
      await page.evaluate((p) => window.__webgta.setPreset(p), preset);
      await sleep(2400);
      const snap = await page.evaluate(() => {
        const w = window.__webgta;
        const s = w.getState();
        const p = w.perf.snapshot();
        return { preset: s.preset, drawCalls: s.drawCalls, triangles: s.triangles, fps: p.fps, frameMsAvg: p.frameMsAvg, frameMsP95: p.frameMsP95, perfDrawCalls: p.drawCalls, perfTriangles: p.triangles, renderScale: p.renderScale };
      });
      perf[preset] = snap;
      const visible = await page.evaluate(() => window.__webgta.perf.isOverlayVisible());
      if (!visible) {
        await page.keyboard.press('F9');
        await sleep(800);
      }
      const ov = await page.evaluate(() => {
        const el = document.getElementById('webgta-perf-overlay');
        return { visible: window.__webgta.perf.isOverlayVisible(), text: el?.textContent ?? '' };
      });
      check(`F9-Overlay + Perf ${preset}: Draw Calls/Dreiecke > 0, Overlay sichtbar`, 'F6/F7/F9', snap.drawCalls > 0 && snap.triangles > 0 && ov.visible === true && /Calls/.test(ov.text) && /Tris/.test(ov.text), { snap, overlay: ov.text.replace(/\n/g, ' | ') });
      await shot(page, `f2-50-f9-${preset}.png`);
    }
    check('Perf-Reihenfolge Low < Medium < High (Draw Calls)', 'F6/F7/F9', perf.low.drawCalls < perf.medium.drawCalls && perf.medium.drawCalls < perf.high.drawCalls, { low: perf.low.drawCalls, medium: perf.medium.drawCalls, high: perf.high.drawCalls });
    await page.evaluate(() => window.__webgta.setPreset('low'));
    await sleep(700);
  });
}

// ---------------------------------------------------------------- Touch

async function runTouch(browser, viewport, label, fn) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await prepareContext(ctx, { clearStorage: true });
  const page = await ctx.newPage();
  const logs = attachLogs(page);
  try {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await waitReady(page);
    await page.click('.wg-start-new');
    await sleep(1800);
    await fn(page, ctx, logs);
  } catch (error) {
    check(`${label}: Abschnitt ohne Abbruch`, 'Touch', false, String(error?.stack ?? error).slice(0, 500));
  } finally {
    await ctx.close();
  }
}

async function testTouch(browser) {
  await runTouch(browser, { width: 844, height: 390 }, 'Touch 844x390', async (page, ctx) => {
    const cdp = await ctx.newCDPSession(page);
    const base = await page.evaluate(() => ({
      device: window.__webgta.ui.touchDevice,
      visible: window.__webgta.ui.isTouchVisible,
      buttons: document.querySelectorAll('.wg-ctl-btn').length,
    }));
    check('Touch 844x390: erkannt, 10 Buttons sichtbar', 'Touch', base.device === true && base.visible === true && base.buttons === 10, base);
    const layout = await page.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
      const root = document.querySelector('.wg-ctl');
      const rects = [{ id: 'stick', ...box(root.querySelector('.wg-ctl__stick')) }, ...Array.from(root.querySelectorAll('.wg-ctl-btn')).map((b) => ({ id: b.dataset.touchId, ...box(b) })), { id: 'help', ...box(document.querySelector('.wg-help-btn')) }, { id: 'pause', ...box(document.querySelector('.wg-pause-btn')) }];
      const overlaps = [];
      for (let i = 0; i < rects.length; i += 1) for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i]; const b = rects[j];
        if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) overlaps.push(`${a.id}×${b.id}`);
      }
      return { overlaps, outOfView: rects.filter((r) => r.x < 0 || r.y < 0 || r.x + r.w > innerWidth || r.y + r.h > innerHeight).map((r) => r.id) };
    });
    check('Touch 844x390: Joystick/Buttons/„?“/Pause ohne Überlappung im Bild', 'Touch', layout.overlaps.length === 0 && layout.outOfView.length === 0, layout);
    // Hilfe-Knopf „?“
    const tutBefore = await page.evaluate(() => document.querySelector('.wg-tutorial')?.hidden);
    await tapSelector(page, '.wg-help-btn', 800);
    const tutOpen = await page.evaluate(() => ({ hidden: document.querySelector('.wg-tutorial')?.hidden, text: document.querySelector('.wg-tutorial__text')?.textContent ?? '' }));
    await tapSelector(page, '.wg-tutorial__close', 700);
    const tutClosed = await page.evaluate(() => document.querySelector('.wg-tutorial')?.hidden);
    check('Touch: „?“ öffnet und schließt die Hilfe', 'Touch', tutOpen.hidden === false && tutOpen.text.length > 10 && tutClosed === true, { tutBefore, tutOpen, tutClosed });
    // Auto + Radio + Joystick
    await page.evaluate(() => { const w = window.__webgta; w.player.controller.teleport(-22, 0.16, 9, Math.PI); });
    await sleep(900);
    await tapSelector(page, '.wg-ctl-btn--action', 1600);
    const inCar = await page.evaluate(() => ({ vehicle: window.__webgta.vehicles.active?.physics.spec.id ?? null }));
    check('Touch: Ein/Aus steigt ins Startauto', 'Touch', inCar.vehicle === 'kestrel240', inCar);
    const radio0 = await page.evaluate(() => document.querySelector('.wg-audio-radio-badge')?.textContent ?? '');
    await tapSelector(page, '.wg-audio-radio-btn', 1000);
    const radio1 = await page.evaluate(() => document.querySelector('.wg-audio-radio-badge')?.textContent ?? '');
    check('Touch: Radio-Knopf schaltet Radio an (Badge ändert sich)', 'Touch', radio0 !== radio1 && /Radio ·/.test(radio1), { radio0, radio1 });
    const overlapHud = await page.evaluate(() => {
      const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
      const hit = (a, b) => a && b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      const hud = box('.wg-hud__topright'); const radio = box('.wg-audio-radio-btn'); const horn = box('.wg-audio-horn-btn');
      return { hud, radio, horn, radioHud: hit(radio, hud), hornHud: hit(horn, hud) };
    });
    check('Touch-Layout: Radio/Hupe überdecken nicht das HUD oben rechts', 'Touch', overlapHud.radioHud === false && overlapHud.hornHud === false, overlapHud);
    await shot(page, 'f2-43-touch-auto.png');
    const stick = await centerOf(page, '.wg-ctl__stick');
    const maxDist = Math.max(24, stick.w / 2 - 26 * 0.6);
    const inputNow = () => page.evaluate(() => ({ ...window.__webgta.getInput(), car: window.__webgta.vehicles.active ? { x: window.__webgta.vehicles.active.physics.x, z: window.__webgta.vehicles.active.physics.z, speed: window.__webgta.vehicles.active.physics.speed } : null, player: { x: window.__webgta.player.controller.position.x, z: window.__webgta.player.controller.position.z } }));
    const drag = async (dx, dy, hold = 1700) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: stick.x, y: stick.y, id: 1 }] });
      await sleep(80);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: stick.x + dx, y: stick.y + dy, id: 1 }] });
      await sleep(hold);
      const during = await inputNow();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(700);
      const after = await inputNow();
      return { during, after };
    };
    const half = await drag(-maxDist * 0.5, 0);
    check('Joystick halb links: joystickX≈-0.5, Lenkung≈-0.4', 'Touch', Math.abs(half.during.joystickX + 0.5) < 0.08 && Math.abs(half.during.steer + 0.4) < 0.12, { x: half.during.joystickX, steer: half.during.steer });
    const full = await drag(-maxDist, 0);
    check('Joystick voll links: joystickX≈-1, Lenkung≈-0.95', 'Touch', Math.abs(full.during.joystickX + 1) < 0.08 && Math.abs(full.during.steer + 0.95) < 0.12, { x: full.during.joystickX, steer: full.during.steer });
    check('Joystick loslassen: Mitte (joystickX/Y = 0)', 'Touch', Math.abs(full.after.joystickX) < 0.02 && Math.abs(full.after.joystickY) < 0.02, { x: full.after.joystickX, y: full.after.joystickY, steer: full.after.steer });
    const beforeUp = await inputNow();
    const up = await drag(0, -maxDist * 0.8, 1800);
    await sleep(500);
    const afterUp = await inputNow();
    const movedCar = beforeUp.car && afterUp.car ? Math.hypot(afterUp.car.x - beforeUp.car.x, afterUp.car.z - beforeUp.car.z) : 0;
    check('Joystick nach oben (Auto): dosiertes Gas, Auto fährt an', 'Touch', up.during.joystickY > 0.7 && up.during.throttle > 0.5 && movedCar > 0.5, { y: up.during.joystickY, throttle: up.during.throttle, movedCar: +movedCar.toFixed(2) });
    await tapSelector(page, '.wg-ctl-btn--action', 1500);
    await page.evaluate(() => { const w = window.__webgta; w.player.controller.teleport(-24, 0.16, 12, Math.PI); });
    await sleep(900);
    const f0 = await inputNow();
    const foot = await drag(0, -maxDist * 0.8, 1800);
    await sleep(400);
    const f1 = await inputNow();
    const movedFoot = Math.hypot(f1.player.x - f0.player.x, f1.player.z - f0.player.z);
    check('Joystick zu Fuß: 360°-Bewegung nach oben bewegt den Spieler', 'Touch', foot.during.joystickY > 0.7 && movedFoot > 0.5, { y: foot.during.joystickY, movedFoot: +movedFoot.toFixed(2) });
    // Laden-Hinweis antippen, kaufen, schließen
    await page.evaluate(() => { const w = window.__webgta; if (w.vehicles.active) w.vehicles.exitVehicle(); w.player.setOnFoot(true); w.player.controller.teleport(246, w.world.getGroundHeight(246, -200), -200, 0); });
    await sleep(1300);
    const hint = await page.evaluate(() => { const el = document.querySelector('.wg-shop-hint'); return { hidden: el?.hidden, tag: el?.tagName, text: el?.textContent ?? '' }; });
    await tapSelector(page, '.wg-shop-hint', 1000);
    const opened = await page.evaluate(() => ({ open: window.__webgta.shops.isPanelOpen, title: document.querySelector('.wg-shop-panel__title')?.textContent ?? '', cash: window.__webgta.player.controller.cash, reserve: window.__webgta.player.combat.getAmmo('pistol').reserve }));
    await tapSelector(page, '.wg-shop-btn', 900);
    const bought = await page.evaluate(() => ({ cash: window.__webgta.player.controller.cash, reserve: window.__webgta.player.combat.getAmmo('pistol').reserve }));
    await tapSelector(page, '.wg-shop-close', 800);
    const closed = await page.evaluate(() => ({ open: window.__webgta.shops.isPanelOpen, hidden: document.querySelector('.wg-shop-panel')?.hidden }));
    check('Touch: Laden-Hinweis antippen öffnet Panel, Kauf und Schließen funktionieren', 'Touch', hint.hidden === false && hint.tag === 'BUTTON' && opened.open === true && bought.cash === opened.cash - 20 && bought.reserve === opened.reserve + 12 && closed.open === false, { hint, opened, bought, closed });
    // Taxi-Hinweis antippen
    await page.evaluate(() => { const w = window.__webgta; w.extras.resetJob(); if (w.vehicles.active) w.vehicles.exitVehicle(); w.player.setOnFoot(true); w.player.controller.teleport(-234, w.world.getGroundHeight(-234, -360), -360, 0); });
    await sleep(1300);
    const taxiHint = await page.evaluate(() => { const el = document.querySelector('.wg-extra-hint'); return { hidden: el?.hidden, tag: el?.tagName, text: el?.textContent ?? '' }; });
    await tapSelector(page, '.wg-extra-hint', 1500);
    const taxi = await page.evaluate(() => ({ active: window.__webgta.extras.job.active, vehicle: window.__webgta.vehicles.active?.physics.spec.id ?? null, hudHidden: document.querySelector('.wg-extra-job')?.hidden }));
    check('Touch: Taxi-Hinweis antippen startet Nachtfahrt', 'Touch', taxiHint.hidden === false && taxiHint.tag === 'BUTTON' && taxi.active === true && taxi.vehicle === 'cityCab90' && taxi.hudHidden === false, { taxiHint, taxi });
    await shot(page, 'f2-44-touch-taxi.png');
    // Missions-Hinweis antippen (antippbarer Button .wg-mission-hint).
    await page.evaluate(() => { const w = window.__webgta; w.extras.resetJob(); if (w.vehicles.active) w.vehicles.exitVehicle(); w.player.setOnFoot(true); w.player.controller.teleport(-160, w.world.getGroundHeight(-160, -80), -80, 0); });
    await sleep(1500);
    const mHint = await page.evaluate(() => {
      const t = document.querySelector('.wg-mission-hint');
      const r = t?.getBoundingClientRect();
      return { text: t?.textContent ?? '', tag: t?.tagName ?? null, hidden: t?.hidden ?? null, pointerEvents: t ? getComputedStyle(t).pointerEvents : null, box: r && r.width > 0 ? { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height } : null };
    });
    if (mHint.box) { await page.touchscreen.tap(mHint.box.x, mHint.box.y); await sleep(900); }
    const mAfter = await page.evaluate(() => ({ active: window.__webgta.missions.getDebugState().activeId }));
    check('Touch: Missions-Hinweis antippen startet die Mission', 'Touch', mHint.tag === 'BUTTON' && mHint.hidden === false && mHint.pointerEvents !== 'none' && (mHint.box?.h ?? 0) >= 44 && mAfter.active === 'delivery', { mHint, mAfter });
    await tapSelector(page, '.wg-ctl-btn--action', 1500);
    const mAction = await page.evaluate(() => ({ active: window.__webgta.missions.getDebugState().activeId, vehicle: window.__webgta.vehicles.active?.physics.spec.id ?? null }));
    check('Touch: Ein/Aus startet Mission trotzdem (Workaround)', 'Touch', mAction.active === 'delivery', mAction);
    await shot(page, 'f2-45-touch-mission.png');
    // Tutorial überlagert Missions-/Taxi-HUD?
    await page.evaluate(() => { const w = window.__webgta; w.missions.cancelMission(); w.extras.resetJob(); if (w.vehicles.active) w.vehicles.exitVehicle(); w.player.setOnFoot(true); w.player.controller.teleport(-234, w.world.getGroundHeight(-234, -360), -360, 0); });
    await sleep(1300);
    await tapSelector(page, '.wg-extra-hint', 1300);
    const tutOverlap = await page.evaluate(() => {
      const box = (sel) => { const el = document.querySelector(sel); if (!el || el.hidden) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
      const hit = (a, b) => a && b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      const tut = box('.wg-tutorial'); const job = box('.wg-extra-job');
      return { tut, job, overlap: hit(tut, job) };
    });
    check('Touch-Layout: offenes Tutorial überlagert nicht das Taxi-/Missions-HUD', 'Touch', tutOverlap.overlap === false, tutOverlap);
    check('Touch 844x390: keine echten Konsolenfehler', 'Touch', realConsoleErrors(logs).length === 0 && logs.pageErrors.length === 0, { ce: realConsoleErrors(logs).slice(0, 3), pe: logs.pageErrors.slice(0, 3) });
  });

  await runTouch(browser, { width: 390, height: 844 }, 'Touch 390x844', async (page) => {
    const fit = await page.evaluate(() => {
      const panel = document.querySelector('.wg-menu--start .wg-menu-panel--start');
      const btn = document.querySelector('.wg-start-new')?.getBoundingClientRect();
      return { scroll: panel ? panel.scrollHeight <= panel.clientHeight + 1 : false, startVisible: !!btn && btn.y >= 0 && btn.y + btn.height <= innerHeight };
    });
    check('Touch 390x844: Startmenü passt ohne Scrollen', 'Touch', fit.scroll && fit.startVisible, fit);
    const layout = await page.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
      const root = document.querySelector('.wg-ctl');
      const rects = [{ id: 'stick', ...box(root.querySelector('.wg-ctl__stick')) }, ...Array.from(root.querySelectorAll('.wg-ctl-btn')).map((b) => ({ id: b.dataset.touchId, ...box(b) })), { id: 'help', ...box(document.querySelector('.wg-help-btn')) }, { id: 'pause', ...box(document.querySelector('.wg-pause-btn')) }];
      const overlaps = [];
      for (let i = 0; i < rects.length; i += 1) for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i]; const b = rects[j];
        if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) overlaps.push(`${a.id}×${b.id}`);
      }
      return { buttons: document.querySelectorAll('.wg-ctl-btn').length, overlaps, outOfView: rects.filter((r) => r.x < 0 || r.y < 0 || r.x + r.w > innerWidth || r.y + r.h > innerHeight).map((r) => r.id) };
    });
    check('Touch 390x844: 10 Buttons, keine Überlappung, alles im Bild', 'Touch', layout.buttons === 10 && layout.overlaps.length === 0 && layout.outOfView.length === 0, layout);
    await shot(page, 'f2-47-touch-390x844.png');
  });
}

// ---------------------------------------------------------------- Hauptablauf

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 640 } });
    await prepareContext(ctx, { clearStorage: true });
    const page = await ctx.newPage();
    const logs = attachLogs(page);
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await waitReady(page);
    const desk = await page.evaluate(() => ({ touchVisible: window.__webgta.ui.isTouchVisible, rootVisible: document.querySelector('.wg-ctl')?.getAttribute('data-visible') }));
    check('Desktop: keine Touch-Steuerung sichtbar', 'Start', desk.touchVisible === false && desk.rootVisible === 'false', desk);
    await page.click('.wg-start-new');
    await sleep(1800);
    await shot(page, 'f2-01-spielstart.png');

    await testShops(page);
    await testTaxi(page);
    await testPackages(page);
    await testMissions(page);
    await testAchievements(page);
    await testRegression(page);

    const realCe = realConsoleErrors(logs);
    const realFailed = realFailedRequests(logs);
    check('Desktop: keine echten JS-/Konsolenfehler', 'Konsole', realCe.length === 0 && logs.pageErrors.length === 0, { ce: realCe.slice(0, 5), pe: logs.pageErrors.slice(0, 5) });
    check('Desktop: keine 404er/HTTP-Fehler', 'Konsole', logs.httpErrors.length === 0, logs.httpErrors.slice(0, 5));
    check('Desktop: keine unerwarteten Netzwerkfehler (außer blockierten Bildern)', 'Konsole', realFailed.length === 0, realFailed.slice(0, 5));
    await ctx.close();

    await testTouch(browser);
  } finally {
    await browser.close();
  }

  const passed = checks.filter((c) => c.status === 'pass').length;
  const failed = checks.filter((c) => c.status === 'fail').length;
  fs.writeFileSync(RESULT_FILE, JSON.stringify({ date: new Date().toISOString(), baseUrl: BASE_URL, passed, failed, checks }, null, 2));
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen – Ergebnis: ${RESULT_FILE}`);
  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
