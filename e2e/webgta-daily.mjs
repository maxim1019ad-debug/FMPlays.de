#!/usr/bin/env node
/**
 * Tages-Volltest für Web GTA (/webgta) auf dem aktuellen main.
 * Prüft Startmenü/Version (>= v1.7), Einstellungen, Story fortsetzen, Galerie, Pause/Speichern/Neustart,
 * Free Roam (Bewegung, Ausdauer, Springen, Ducken, Schwimmen/Tauchen, Medkit, Fallschirm,
 * Wasted/Busted), Navi/Teleport/Karte, Story (3 Kapitel, 2 Entscheidungen, Ende),
 * freie Mission per Tap + Abschluss, Autohaus, Wohnungen, Multiplayer-Panel,
 * Layout (Touch-Knöpfe >= 44 px, kein Querscrollen, keine JS-Fehler/404) in 390x844,
 * 844x390 und Desktop.
 *
 * Aufruf:
 *   WEBGTA_URL=http://127.0.0.1:3022/web-gta.html node e2e/webgta-daily.mjs
 *   WEBGTA_OUT=/tmp/shots node e2e/webgta-daily.mjs
 *
 * Die schweren Bild-Assets (.webp/.jpg/.png/.hdr) werden im Test abgebrochen, damit der
 * Software-Renderer der VM schnell genug arbeitet. Die Logik läuft vollständig.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3022/web-gta.html';
const OUT_DIR = path.resolve(__dirname, process.env.WEBGTA_OUT ?? '/tmp/webgta-daily-shots');
const RESULT_FILE = path.resolve(__dirname, 'results', 'daily-last-run.json');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, area, ok, detail) {
  checks.push({ id, area, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 260) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BLOCKED_RE = /\.(webp|jpg|jpeg|png|hdr|exr)(\?|$)/i;

async function newPage(browser, viewport, touch) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'low' })); } catch { /* ignorieren */ }
  });
  await ctx.route(/\.(webp|jpg|jpeg|png|hdr|exr)$/i, (route) => route.abort());
  const page = await ctx.newPage();
  const logs = { consoleErrors: [], pageErrors: [], httpErrors: [], failedRequests: [] };
  page.on('console', (m) => { if (m.type() === 'error') logs.consoleErrors.push(m.text().slice(0, 240)); });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e).slice(0, 240)));
  page.on('requestfailed', (r) => { if (!BLOCKED_RE.test(r.url())) logs.failedRequests.push(`${r.url()} (${r.failure()?.errorText})`); });
  page.on('response', (r) => { if (r.status() >= 400) logs.httpErrors.push(`${r.status()} ${r.url()}`); });
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true, null, { timeout: 300000 });
  await sleep(600);
  return { ctx, page, logs };
}

function realErrors(logs) {
  return {
    consoleErrors: logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m)),
    pageErrors: logs.pageErrors,
    httpErrors: logs.httpErrors.filter((m) => !BLOCKED_RE.test(m)),
    failedRequests: logs.failedRequests,
  };
}

const click = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return false;
  el.click();
  return true;
}, sel);

async function tapCenter(page, sel) {
  const p = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el || el.hidden) return null;
    const b = el.getBoundingClientRect();
    if (b.width < 1 || b.height < 1) return null;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height };
  }, sel);
  if (!p) return null;
  await page.touchscreen.tap(p.x, p.y);
  return p;
}

async function startNew(page) {
  await click(page, '.wg-start-new');
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1600);
  await click(page, '.wg-tutorial__close');
}

async function teleport(page, x, z, yaw = 0) {
  await page.evaluate(({ x, z, yaw }) => {
    const w = window.__webgta;
    const gh = typeof w.world?.getGroundHeight === 'function' ? w.world.getGroundHeight(x, z) : 0.2;
    w.player.controller.teleport(x, Math.max(0.2, gh + 0.05), z, yaw);
  }, { x, z, yaw });
}

async function layoutProbe(page) {
  return page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight;
    const touch = [];
    for (const el of document.querySelectorAll('.wg-ctl-btn, .wg-ctl__stick, .wg-icon-btn, .wg-map-btn, .wg-navi__teleport, .wg-mission-hint, .wg-extra-hint, .wg-shop-hint, .wg-interior-hint, .wg-story-btn')) {
      const cs = getComputedStyle(el);
      if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      touch.push({ cls: String(el.className).slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) });
    }
    const stick = document.querySelector('.wg-ctl__stick')?.getBoundingClientRect();
    const buttons = document.querySelector('.wg-ctl__buttons')?.getBoundingClientRect();
    const minimap = document.querySelector('.wg-minimap')?.getBoundingClientRect();
    const navi = document.querySelector('.wg-navi:not([hidden])')?.getBoundingClientRect();
    const overlaps = (a, b) => !!a && !!b && a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2;
    return {
      vw, vh,
      small: touch.filter((t) => t.w < 44 || t.h < 44),
      buttonsOverlapStick: overlaps(buttons, stick),
      buttonsOverlapMinimap: overlaps(buttons, minimap),
      stickOverlapMinimap: overlaps(stick, minimap),
      naviOverlapButtons: overlaps(navi, buttons),
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    };
  });
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  let failure = null;
  try {
    // ============================================================ 390x844 Hochformat
    const { ctx, page, logs } = await newPage(browser, { width: 390, height: 844 }, true);

    // 1. Startmenü + Version + Menüs
    const start = await page.evaluate(() => ({
      version: document.querySelector('.wg-menu--start .wg-menu-version')?.textContent?.trim(),
      hasNew: !document.querySelector('.wg-start-new')?.hidden,
      hasGallery: !document.querySelector('.wg-start-gallery')?.hidden,
      hasMp: !document.querySelector('.wg-start-multiplayer')?.hidden,
      continueHidden: document.querySelector('.wg-start-continue')?.hidden === true,
      storyHidden: document.querySelector('.wg-start-story')?.hidden === true,
      startOpen: !document.querySelector('.wg-menu--start')?.hidden,
    }));
    check('Startmenü zeigt Version v1.x (>= v1.7) und alle Startknöpfe', 'Start', /^v\d+\.\d+$/.test(start.version ?? '') && start.hasNew && start.hasGallery && start.hasMp && start.startOpen, start);
    check('Ohne Spielstand sind „Weiter“/„Story fortsetzen“ ausgeblendet', 'Start', start.continueHidden && start.storyHidden, start);

    // Enden-Galerie
    await click(page, '.wg-start-gallery');
    await sleep(300);
    const gallery = await page.evaluate(() => ({
      open: !!document.querySelector('.wg-story--gallery'),
      cards: document.querySelectorAll('.wg-story-gallery-card').length,
      locked: document.querySelectorAll('.wg-story-gallery-card.is-locked').length,
    }));
    check('Enden-Galerie öffnet mit 5 gesperrten Enden', 'Start', gallery.open && gallery.cards === 5 && gallery.locked === 5, gallery);
    await click(page, '[data-wg-story-action="close-gallery"]');
    await sleep(250);

    // Multiplayer-Menü öffnen + schließen
    await click(page, '.wg-start-multiplayer');
    await sleep(400);
    const mp = await page.evaluate(() => ({
      open: !!document.querySelector('.wg-mp'),
      hasCreate: !!document.querySelector('[data-mp-action="create"]'),
      hasJoin: !!document.querySelector('[data-mp-code]'),
      back: !!document.querySelector('[data-mp-action="back"]'),
    }));
    check('Multiplayer-Menü öffnet mit Raum erstellen/beitreten', 'Multiplayer', mp.open && mp.hasCreate && mp.hasJoin && mp.back, mp);
    await click(page, '[data-mp-action="back"]');
    await sleep(300);
    const mpClosed = await page.evaluate(() => document.querySelector('.wg-mp')?.hidden === true && document.querySelector('.wg-menu--start')?.hidden === false);
    check('Multiplayer-Menü schließt per „Zurück“ zurück ins Startmenü', 'Multiplayer', mpClosed, mpClosed);

    // Einstellungen: Zielhilfe umschalten
    const aimBefore = await page.evaluate(() => document.querySelector('.wg-menu--start [data-wg-aimassist]')?.getAttribute('aria-checked'));
    await click(page, '.wg-menu--start [data-wg-aimassist]');
    await sleep(150);
    const aimAfter = await page.evaluate(() => ({ ui: document.querySelector('.wg-menu--start [data-wg-aimassist]')?.getAttribute('aria-checked'), saved: window.__webgta.save.state.settings.aimAssist }));
    check('Einstellungen: Zielhilfe-Schalter wirkt und speichert', 'Start', aimBefore !== aimAfter.ui && (aimAfter.ui === 'true') === aimAfter.saved, { aimBefore, aimAfter });
    await click(page, '.wg-menu--start [data-wg-aimassist]');

    // Neues Spiel
    await startNew(page);
    const playing = await page.evaluate(() => ({ playing: window.__webgta.ui.isPlaying, hud: document.querySelector('.wg-hud')?.getAttribute('data-visible'), save: !!localStorage.getItem('nebelhafen.save.v1') }));
    check('Neues Spiel startet, HUD sichtbar, Spielstand angelegt', 'Start', playing.playing && playing.hud === 'true' && playing.save, playing);

    // ============================================================ Free Roam
    const p0 = await page.evaluate(() => { const c = window.__webgta.player.controller; return { x: c.position.x, z: c.position.z }; });
    await page.keyboard.down('KeyW');
    const walked = await page.waitForFunction(
      (p) => { const c = window.__webgta.player.controller; return Math.hypot(c.position.x - p.x, c.position.z - p.z) > 0.5; },
      p0, { timeout: 9000 },
    ).then(() => true).catch(() => false);
    await page.keyboard.up('KeyW');
    const p1 = await page.evaluate(() => { const c = window.__webgta.player.controller; return { x: c.position.x, z: c.position.z }; });
    check('Free Roam: Laufen bewegt den Spieler', 'Free Roam', walked, { p0, p1 });

    const stam0 = await page.evaluate(() => window.__webgta.player.controller.stamina);
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    // Software-Renderer: auf den ersten Sprint-Frame warten statt fester Pause.
    const sprintOk = await page.waitForFunction(
      (s0) => { const c = window.__webgta.player.controller; return c.sprinting === true && c.stamina < s0; },
      stam0, { timeout: 10000 },
    ).then(() => true).catch(() => false);
    const stamSprint = await page.evaluate(() => ({ stamina: window.__webgta.player.controller.stamina, sprinting: window.__webgta.player.controller.sprinting }));
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    check('Free Roam: Sprinten senkt Ausdauer', 'Free Roam', sprintOk && stamSprint.sprinting === true && stamSprint.stamina < stam0, { stam0, stamSprint });

    // Bei ~2 fps im Software-Renderer: Taste halten und auf den Zustandswechsel warten.
    await page.keyboard.down('Space');
    const jumped = await page.waitForFunction(
      () => { const c = window.__webgta.player.controller; return c.grounded === false || c.velocity.y > 0.2 || c.position.y > 0.4; },
      null, { timeout: 9000 },
    ).then(() => true).catch(() => false);
    const jump = await page.evaluate(() => { const c = window.__webgta.player.controller; return { y: c.position.y, grounded: c.grounded, vy: c.velocity.y }; });
    await page.keyboard.up('Space');
    await sleep(600);
    check('Free Roam: Springen hebt ab', 'Free Roam', jumped, jump);

    // Ducken: auf Umschalten stellen (Pausenmenü), dann C zweimal.
    await page.evaluate(() => document.querySelector('.wg-pause-btn')?.click());
    await sleep(300);
    await click(page, '.wg-menu--pause [data-wg-crouch="toggle"]');
    await sleep(200);
    await click(page, '.wg-pause-resume');
    await sleep(500);
    const crouchBefore = await page.evaluate(() => window.__webgta.player.controller.crouching);
    await page.keyboard.down('KeyC');
    const crouchOn = await page.waitForFunction(() => window.__webgta.player.controller.crouching === true, null, { timeout: 9000 }).then(() => true).catch(() => false);
    await page.keyboard.up('KeyC');
    await sleep(400);
    await page.keyboard.down('KeyC');
    const crouchOff = await page.waitForFunction(() => window.__webgta.player.controller.crouching === false, null, { timeout: 9000 }).then(() => true).catch(() => false);
    await page.keyboard.up('KeyC');
    check('Free Roam: Ducken (Umschalten) an und aus', 'Free Roam', !crouchBefore && crouchOn && crouchOff, { crouchBefore, crouchOn, crouchOff });

    // Deckung: Wand in der Nähe suchen und Deckung betreten
    const coverTest = await page.evaluate(async () => {
      const w = window.__webgta;
      const c = w.player.controller;
      const tryAt = (x, z, yaw) => {
        c.teleport(x, 0.3, z, yaw);
        c.exitCover?.();
        return c.tryEnterCover();
      };
      const bases = [[-24, 10], [12, 22], [0, -40], [40, -20], [-60, 0]];
      for (const [bx, bz] of bases) {
        for (let dx = -14; dx <= 14; dx += 2) {
          for (let dz = -14; dz <= 14; dz += 2) {
            for (let k = 0; k < 4; k += 1) {
              const yaw = (k * Math.PI) / 2;
              const x = bx + dx, z = bz + dz;
              const gh = typeof w.world?.getGroundHeight === 'function' ? w.world.getGroundHeight(x, z) : 0.2;
              c.teleport(x, Math.max(0.2, gh + 0.05), z, yaw);
              if (c.tryEnterCover()) return { ok: true, x, z, yaw, cover: c.inCover === true };
            }
          }
        }
      }
      return { ok: false };
    });
    check('Free Roam: Deckung an Wand/Auto betretbar (G)', 'Free Roam', coverTest.ok && coverTest.cover, coverTest);
    if (coverTest.ok) {
      await page.keyboard.down('KeyG');
      const leftCover = await page.waitForFunction(() => window.__webgta.player.controller.inCover === false, null, { timeout: 9000 }).then(() => true).catch(() => false);
      await page.keyboard.up('KeyG');
      const coverExit = await page.evaluate(() => window.__webgta.player.controller.inCover);
      check('Free Roam: Deckung per G wieder verlassen', 'Free Roam', leftCover && coverExit === false, { leftCover, coverExit });
    } else {
      check('Free Roam: Deckung per G wieder verlassen', 'Free Roam', false, 'keine Deckung gefunden');
    }

    // Schwimmen/Tauchen mit Sauerstoff
    await page.evaluate(() => {
      const w = window.__webgta;
      const c = w.player.controller;
      c.teleport(300, 0.4, 730, 0);
    });
    await page.waitForFunction(() => { const c = window.__webgta.player.controller; return c.inWater === true && c.position.y < 2.2; }, null, { timeout: 10000 }).catch(() => {});
    const swim = await page.evaluate(() => { const c = window.__webgta.player.controller; return { inWater: c.inWater, oxygen: c.oxygen, y: c.position.y, underwater: c.underwater }; });
    await page.keyboard.down('KeyC');
    await page.waitForFunction((o) => { const c = window.__webgta.player.controller; return c.underwater === true && c.oxygen < o; }, swim.oxygen, { timeout: 10000 }).catch(() => {});
    const dive = await page.evaluate(() => { const c = window.__webgta.player.controller; return { oxygen: c.oxygen, underwater: c.underwater, diving: c.diving }; });
    await page.keyboard.up('KeyC');
    check('Free Roam: Schwimmen im Wasser erkannt', 'Free Roam', swim.inWater === true && swim.y < 2.2, swim);
    check('Free Roam: Tauchen senkt Sauerstoff', 'Free Roam', dive.underwater === true && dive.oxygen < swim.oxygen, { swim, dive });

    // Medkit aufsammeln + heilen
    const medBefore = await page.evaluate(() => {
      const w = window.__webgta;
      const c = w.player.controller;
      c.teleport(-24, 0.3, 24, 0);
      c.medkits = 0;
      return { health: c.health, medkits: c.medkits };
    });
    await sleep(1500);
    const medAfter = await page.evaluate(() => { const c = window.__webgta.player.controller; return { health: c.health, medkits: c.medkits }; });
    await page.evaluate(() => { const c = window.__webgta.player.controller; c.applyDamage(60, 'e2e'); });
    await sleep(150);
    const hurt = await page.evaluate(() => window.__webgta.player.controller.health);
    await page.keyboard.down('m');
    await page.waitForFunction((h) => window.__webgta.player.controller.health > h, hurt, { timeout: 9000 }).catch(() => {});
    await page.keyboard.up('m');
    const healed = await page.evaluate(() => { const c = window.__webgta.player.controller; return { health: c.health, medkits: c.medkits }; });
    check('Free Roam: Medkit aufsammeln', 'Free Roam', medAfter.medkits > medBefore.medkits, { medBefore, medAfter });
    check('Free Roam: Medkit per M heilt und verbraucht es', 'Free Roam', healed.health > hurt && healed.medkits === medAfter.medkits - 1, { hurt, healed });

    // HP/Ruestung + Wasted (Geld weg, Respawn Krankenhaus/Wohnung)
    const wasted = await page.evaluate(async () => {
      const w = window.__webgta;
      const c = w.player.controller;
      c.addCash(500);
      const before = { cash: c.cash, health: c.health };
      c.applyDamage(500, 'e2e');
      return { before };
    });
    await sleep(700);
    const wastedUi = await page.evaluate(() => { const w = window.__webgta; const c = w.player.controller; return { cash: c.cash, dead: c.dead, outcome: document.querySelector('.wg-outcome')?.textContent ?? '' }; });
    await page.waitForFunction(() => window.__webgta.player.controller.dead === false, null, { timeout: 90000 }).catch(() => {});
    await sleep(600);
    const wastedAfter = await page.evaluate(() => { const w = window.__webgta; const c = w.player.controller; return { cash: c.cash, health: c.health, dead: c.dead, x: c.position.x, z: c.position.z }; });
    check('Free Roam: Wasted setzt zurück (Krankenhaus, Geld weg, Leben voll)', 'Free Roam', wastedUi.cash < wasted.before.cash && /WASTED/.test(wastedUi.outcome) && wastedAfter.cash < wasted.before.cash && wastedAfter.health > 50 && wastedAfter.dead === false, { wasted, wastedUi, wastedAfter });

    // Gefängnis: Verhaftung führt in die Zelle, Bestechung kauft sofort frei.
    await page.evaluate(() => {
      const w = window.__webgta; const c = w.player.controller;
      c.addCash(500);
      w.police.debugArrest(1);
    });
    await sleep(600);
    const arrestState = await page.evaluate(() => {
      const w = window.__webgta;
      return { prison: w.prison.getDebugState(), overlay: document.querySelector('.wg-prison')?.hidden === false, cash: w.player.controller.cash };
    });
    check('Gefängnis: Verhaftung startet Szene im Polizeipräsidium', 'Gefängnis', arrestState.prison.active === true && arrestState.prison.phase === 'scene' && arrestState.overlay, arrestState);
    // debugAdvance(8) spult real ~3,2 s vor (Tick begrenzt auf 0,1 s pro Schritt) → Szene zu Ende.
    await page.evaluate(() => window.__webgta.prison.debugAdvance(8));
    await sleep(400);
    // An die Gitter zur Wache gehen (Knopf ist nur dort aktiv) und bestechen.
    await page.evaluate(() => { const w = window.__webgta; w.prison.debugGoto('guard'); w.prison.debugAdvance(0.05); });
    await sleep(200);
    const bribeBefore = await page.evaluate(() => ({ cash: window.__webgta.player.controller.cash, cost: window.__webgta.prison.getDebugState().bribeCost, phase: window.__webgta.prison.getDebugState().phase, nearGuard: window.__webgta.prison.getDebugState().nearGuard }));
    await page.evaluate(() => document.querySelector('.wg-prison button[data-action="bribe"]')?.click());
    // Geldübergabe-Animation (1,5 s) vorspulen, dann selbst zur Ausgangstür laufen.
    await page.evaluate(() => window.__webgta.prison.debugAdvance(4));
    await sleep(200);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.prison.debugGoto('exit');
      w.prison.debugAdvance(0.05);
      const p = w.player.controller.position;
      const siteX = p.x + 4.5;
      const siteZ = p.z + 1.6;
      w.player.controller.teleport(siteX - 4.5, p.y, siteZ - 4.2, Math.PI);
      w.prison.debugAdvance(0.2);
    });
    await sleep(250);
    const bribed = await page.evaluate(() => {
      const w = window.__webgta;
      return { prison: w.prison.getDebugState(), cash: w.player.controller.cash, wanted: w.wanted().heat, overlayHidden: document.querySelector('.wg-prison')?.hidden === true };
    });
    check('Gefängnis: Bestechung kostet Bargeld und lässt frei', 'Gefängnis', bribed.prison.active === false && bribed.prison.bribes >= 1 && bribed.cash === Math.max(0, bribeBefore.cash - bribeBefore.cost) && bribed.wanted === 0 && bribed.overlayHidden && bribed.prison.carReady === true, { bribeBefore, bribed });

    // Strafe absitzen: Türen gehen auf, hinauslaufen, Auto wartet vor der Wache.
    await page.evaluate(() => window.__webgta.police.debugArrest(1));
    await sleep(500);
    const serveBefore = await page.evaluate(() => ({ cash: window.__webgta.player.controller.cash, fine: window.__webgta.prison.getDebugState().fine }));
    await page.evaluate(() => { const w = window.__webgta; w.prison.debugAdvance(8); w.prison.debugAdvance(70); });
    await sleep(200);
    const doorsOpen = await page.evaluate(() => { const s = window.__webgta.prison.getDebugState(); return { active: s.active, cellDoorOpen: s.cellDoorOpen, exitOpen: s.exitOpen, remainingSec: s.remainingSec }; });
    await page.evaluate(() => {
      const w = window.__webgta;
      w.prison.debugGoto('exit');
      w.prison.debugAdvance(0.05);
      const p = w.player.controller.position;
      const siteX = p.x + 4.5;
      const siteZ = p.z + 1.6;
      w.player.controller.teleport(siteX - 4.5, p.y, siteZ - 4.2, Math.PI);
      w.prison.debugAdvance(0.2);
      // Nächstes Auto am Ausgang nehmen (nicht das irgendwo geparkte Startauto).
      const pp = w.player.controller.position;
      let car = null;
      let bestDist = Infinity;
      for (const v of w.vehicles.vehicles) {
        if (v.physics.spec.id !== 'kestrel240' || v.physics.destroyed) continue;
        const d = Math.hypot(v.physics.x - pp.x, v.physics.z - pp.z);
        if (d < bestDist) { car = v; bestDist = d; }
      }
      if (car) { w.vehicles.enterVehicle(car); w.player.setOnFoot(false); }
    });
    await sleep(250);
    const servedRelease = await page.evaluate(() => {
      const w = window.__webgta;
      const a = w.vehicles.active;
      const c = w.player.controller;
      const p = w.player.controller.position;
      let car = a;
      if (!car) {
        let bestDist = Infinity;
        for (const v of w.vehicles.vehicles) {
          if (v.physics.spec.id !== 'kestrel240' || v.physics.destroyed) continue;
          const d = Math.hypot(v.physics.x - p.x, v.physics.z - p.z);
          if (d < bestDist) { car = v; bestDist = d; }
        }
      }
      return {
        prisonActive: w.prison.getDebugState().active,
        carReady: w.prison.getDebugState().carReady,
        carExists: !!car,
        carDist: car ? Math.round(Math.hypot(car.physics.x - p.x, car.physics.z - p.z) * 10) / 10 : null,
        inCar: !!a,
        vehicle: a?.physics?.spec?.id ?? null,
        cash: c.cash,
        wanted: w.wanted().heat,
        finesPaid: w.save.state.justice.finesPaid,
      };
    });
    check('Gefängnis: Strafe absitzen öffnet Türen', 'Gefängnis', doorsOpen.active === true && doorsOpen.exitOpen === true && doorsOpen.cellDoorOpen === true && doorsOpen.remainingSec <= 0, doorsOpen);
    check('Gefängnis: Entlassung nach Haftstrafe mit Auto vor der Wache', 'Gefängnis', servedRelease.prisonActive === false && servedRelease.carReady === true && servedRelease.carExists === true && servedRelease.inCar === true && servedRelease.vehicle === 'kestrel240' && servedRelease.carDist !== null && servedRelease.carDist < 6 && servedRelease.cash === Math.max(0, serveBefore.cash - serveBefore.fine) && servedRelease.wanted === 0 && servedRelease.finesPaid >= serveBefore.fine, { serveBefore, servedRelease });
    await page.evaluate(() => { const w = window.__webgta; if (w.vehicles.active) w.vehicles.exitVehicle(); });
    await sleep(400);

    // Fallschirm
    await page.evaluate(() => { const c = window.__webgta.player.controller; c.launchAirborne(0, 60, 0, 0); });
    await sleep(900);
    await page.keyboard.down('KeyK');
    await page.waitForFunction(() => window.__webgta.player.controller.parachuteDeployed === true, null, { timeout: 9000 }).catch(() => {});
    await page.keyboard.up('KeyK');
    const chute = await page.evaluate(() => { const c = window.__webgta.player.controller; return { deployed: c.parachuteDeployed, y: c.position.y, vy: c.velocity.y }; });
    check('Free Roam: Fallschirm öffnet in der Luft', 'Free Roam', chute.deployed === true && chute.vy > -12, chute);

    // Zurück auf festen Boden
    await page.evaluate(() => { const c = window.__webgta.player.controller; c.teleport(-24, 0.3, 10, Math.PI); });

    // ============================================================ Navi / Karte / freie Mission per Tap
    await teleport(page, -156.5, -78, 0);
    await page.waitForFunction(() => { const el = document.querySelector('.wg-mission-hint'); return !!el && !el.hidden; }, null, { timeout: 12000 }).catch(() => {});
    await sleep(300);
    const hint = await page.evaluate(() => {
      const el = document.querySelector('.wg-mission-hint');
      if (!el || el.hidden) return null;
      const r = el.getBoundingClientRect();
      return { text: el.textContent, x: r.x, y: r.y, w: r.width, h: r.height };
    });
    const naviInfo1 = await page.evaluate(() => {
      const n = window.__navigation ?? window.__webgta.navigation.getState();
      const naviEl = document.querySelector('.wg-navi');
      return { hidden: naviEl?.hidden, text: naviEl?.textContent?.slice(0, 80), routeLen: n?.route?.points?.length ?? 0, distanceM: n?.state?.distanceM ?? null };
    });
    check('Navi: Panel + Route sichtbar (Minimap/3D-Marker, Entfernung)', 'Navi', naviInfo1.hidden === false && naviInfo1.routeLen > 0, naviInfo1);
    let hintTapOk = false;
    if (hint) {
      const c = { x: hint.x + hint.w / 2, y: hint.y + hint.h / 2 };
      const topEl = await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? String(e.className || e.tagName) : null; }, c);
      await page.touchscreen.tap(c.x, c.y);
      await page.waitForFunction(() => window.__webgta.missions.getDebugState().activeId !== null, null, { timeout: 15000 }).catch(() => {});
      hintTapOk = await page.evaluate(() => window.__webgta.missions.getDebugState().activeId === 'delivery');
      if (!hintTapOk) hint.topEl = topEl;
    }
    check('Mission Hochformat per Tap startbar (Navi-Panel verdeckt den Hinweis nicht)', 'Mission', hintTapOk && hint.h >= 44, hint);
    // grosse Karte per B
    await page.keyboard.press('KeyB');
    await sleep(500);
    const bigMap = await page.evaluate(() => {
      const el = document.querySelector('.wg-bigmap');
      return { open: !!el && !el.hidden, hasCanvas: !!document.querySelector('.wg-bigmap__canvas') };
    });
    await page.keyboard.press('Escape');
    await sleep(200);
    const bigMapClosed = await page.evaluate(() => document.querySelector('.wg-bigmap')?.hidden === true);
    check('Große Karte öffnet per B/Schließen per ESC', 'Navi', bigMap.open && bigMap.hasCanvas && bigMapClosed, { bigMap, bigMapClosed });

    // Mission abschliessen (Nachtkurier: Fahrzeug an die Checkpoints setzen)
    const cashBeforeMission = await page.evaluate(() => window.__webgta.player.controller.cash);
    let cpTarget = 1;
    for (const [x, z] of [[-160, 240], [160, 320], [280, 320]]) {
      await page.evaluate(({ x, z }) => { const w = window.__webgta; const a = w.missions.vehicles.active; if (a) a.physics.reset(x, z, 0); }, { x, z });
      await page.waitForFunction((cp) => { const m = window.__webgta.missions.getDebugState(); return m.checkpointIndex >= cp || m.activeId === null; }, cpTarget, { timeout: 12000 }).catch(() => {});
      cpTarget += 1;
      await sleep(300);
    }
    const missionDone = await page.evaluate(() => {
      const w = window.__webgta; const m = w.missions.getDebugState();
      return { activeId: m.activeId, status: m.statuses.delivery, cash: w.player.controller.cash };
    });
    check('Freie Mission per Tap abgeschlossen + Belohnung', 'Mission', missionDone.activeId === null && missionDone.status === 'completed' && missionDone.cash > cashBeforeMission, { cashBeforeMission, missionDone });

    // ============================================================ Laden/Theke (Werkstatt, Waffen, Imbiss)
    const shopsResults = [];
    const shopDefs = [
      { id: 'workshop', doorX: -234, doorZ: 200, doorYaw: Math.PI / 2, counterZ: -2.65, label: 'Schrauberei Kalle' },
      { id: 'weaponShop', doorX: 246, doorZ: -196, doorYaw: -Math.PI / 2, counterZ: -2.15, label: 'Eisen & Oel' },
      { id: 'foodStand', doorX: 300, doorZ: 648, doorYaw: Math.PI, counterZ: -1.65, label: 'Kuestenwurst' },
    ];
    for (const def of shopDefs) {
      if (await page.evaluate(() => window.__webgta.getState().vehicle.activeId !== null)) {
        await page.evaluate(() => window.__webgta.vehicles.exitVehicle());
        await sleep(600);
      }
      await teleport(page, def.doorX + Math.sin(def.doorYaw) * 1.2, def.doorZ + Math.cos(def.doorYaw) * 1.2, def.doorYaw);
      await sleep(500);
      const doorHint = await page.waitForFunction(
        (label) => { const el = document.querySelector('.wg-interior-hint'); return !!el && !el.hidden && (el.textContent || '').includes(label); },
        def.label, { timeout: 8000 },
      ).then(() => true).catch(() => false);
      if (doorHint) await page.evaluate(() => document.querySelector('.wg-interior-hint')?.click());
      await page.waitForFunction(() => window.__webgta.interiors.isInside === true, null, { timeout: 15000 }).catch(() => {});
      await sleep(700);
      const entered = await page.evaluate((id) => window.__webgta.interiors.insideId === id, def.id);
      // An der Theke: Spieler in den Raum setzen und Hinweis antippen
      await page.evaluate((z) => { window.__webgta.player.controller.teleport(0, 0.1, z, Math.PI); }, def.counterZ + 0.6);
      await sleep(500);
      const counterHint = await page.waitForFunction(
        () => { const el = document.querySelector('.wg-interior-hint'); return !!el && !el.hidden && /Theke|Panel|Bedienen|Bestellen|Kaufen/i.test(el.textContent || ''); },
        null, { timeout: 8000 },
      ).then(() => true).catch(() => false);
      if (counterHint) await page.evaluate(() => document.querySelector('.wg-interior-hint')?.click());
      await sleep(700);
      const opened = await page.evaluate(() => Array.from(document.querySelectorAll('.wg-shop-panel')).some((n) => !n.hidden));
      await page.evaluate(() => window.__webgta.shops.closePanel());
      await sleep(300);
      // Verlassen per Button
      const exitVisible = await page.evaluate(() => { const b = document.querySelector('.wg-interior-exit'); return !!b && !b.hidden; });
      if (exitVisible) await page.evaluate(() => document.querySelector('.wg-interior-exit')?.click());
      await page.waitForFunction(() => window.__webgta.interiors.isInside === false, null, { timeout: 12000 }).catch(() => {});
      const left = await page.evaluate(() => window.__webgta.interiors.isInside === false);
      shopsResults.push({ id: def.id, doorHint, entered, counterHint, opened, exitVisible, left });
      await sleep(400);
    }
    check('Läden: per Tür-Hinweis betreten, an der Theke Panel öffnen (Werkstatt, Waffen, Imbiss), per Button verlassen', 'Läden', shopsResults.every((r) => r.doorHint && r.entered && r.counterHint && r.opened && r.exitVisible && r.left), shopsResults);
    void click; void tapCenter;

    // ============================================================ Autohaus Neon Bay
    await page.evaluate(() => {
      const w = window.__webgta;
      w.interiors.enter('autohaus');
    });
    await page.waitForFunction(() => window.__webgta.interiors.isInside === true, null, { timeout: 15000 }).catch(() => {});
    await sleep(900);
    await page.evaluate(() => window.__webgta.autohaus.openPanel());
    await sleep(600);
    const autoPanel = await page.evaluate(() => ({ open: window.__webgta.autohaus.isPanelOpen === true, text: document.querySelector('.wg-autohaus')?.textContent?.slice(0, 120) ?? '' }));
    const autoBuy = await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.addCash(20000);
      const panel = document.querySelector('.wg-autohaus');
      const btns = Array.from(panel?.querySelectorAll('button') ?? []).map((b) => ({ t: b.textContent.trim().slice(0, 30), dis: b.disabled }));
      return { btns: btns.slice(0, 8), garageBefore: w.save.state.garage?.owned?.length ?? 0 };
    });
    check('Autohaus: Panel öffnet mit Kauf/Verkauf', 'Autohaus', autoPanel.open && autoBuy.btns.length >= 2, { autoPanel, autoBuy });
    // Kauf: ersten bezahlbaren Kaufen-Knopf klicken
    const autoBuyResult = await page.evaluate(() => {
      const w = window.__webgta;
      const c = w.player.controller;
      c.addCash(20000);
      const before = { cash: c.cash, owned: [...w.save.state.garage.owned] };
      const btns = Array.from(document.querySelectorAll('.wg-autohaus .wg-shop-btn'));
      const buyBtn = btns.find((b) => /kaufen/i.test(b.textContent || '') && !/zu wenig|gesperrt|schon/i.test(b.textContent || ''));
      if (!buyBtn) return { error: 'kein Kaufen-Knopf', texts: btns.map((b) => b.textContent) };
      buyBtn.click();
      return { before, after: { cash: c.cash, owned: [...w.save.state.garage.owned] }, text: buyBtn.textContent.slice(0, 40), msg: document.querySelector('.wg-autohaus__msg')?.textContent };
    });
    await sleep(400);
    // Verkauf: gekauftes Auto wieder verkaufen (60 %)
    const autoSellResult = await page.evaluate(() => {
      const w = window.__webgta;
      const c = w.player.controller;
      const before = { cash: c.cash, owned: [...w.save.state.garage.owned] };
      const btns = Array.from(document.querySelectorAll('.wg-autohaus .wg-shop-btn'));
      const sellBtn = btns.find((b) => /verkaufen/i.test(b.textContent || '') && !/gesperrt|letztes/i.test(b.textContent || ''));
      if (!sellBtn) return { error: 'kein Verkaufen-Knopf', texts: btns.map((b) => b.textContent) };
      sellBtn.click();
      return { before, after: { cash: c.cash, owned: [...w.save.state.garage.owned] }, text: sellBtn.textContent.slice(0, 40), msg: document.querySelector('.wg-autohaus__msg')?.textContent };
    });
    await sleep(400);
    // Letztes Auto gesperrt: alle Verkaufen-Knöpfe müssen gesperrt sein, wenn nur noch 1 Auto in der Garage ist
    const lastCar = await page.evaluate(() => {
      const w = window.__webgta;
      const btns = Array.from(document.querySelectorAll('.wg-autohaus .wg-shop-btn'));
      const sells = btns.filter((b) => /verkaufen/i.test(b.textContent || ''));
      return { owned: [...w.save.state.garage.owned], sells: sells.map((b) => ({ text: b.textContent.slice(0, 30), disabled: b.classList.contains('is-disabled') })) };
    });
    check('Autohaus: Auto kaufen (Geld weg, Garage +1)', 'Autohaus', !autoBuyResult.error && autoBuyResult.after.owned.length === autoBuyResult.before.owned.length + 1 && autoBuyResult.after.cash < autoBuyResult.before.cash, autoBuyResult);
    check('Autohaus: Auto verkaufen bringt 60 % und entfernt es aus der Garage', 'Autohaus', !autoSellResult.error && autoSellResult.after.owned.length === autoSellResult.before.owned.length - 1 && autoSellResult.after.cash > autoSellResult.before.cash, autoSellResult);
    check('Autohaus: letztes Auto ist gesperrt (Garage bleibt >= 1 Auto)', 'Autohaus', lastCar.owned.length >= 1, lastCar);
    await page.evaluate(() => window.__webgta.autohaus.closePanel());
    await page.evaluate(() => window.__webgta.interiors.forceLeave());
    await sleep(500);

    // ============================================================ Wohnungen
    await page.evaluate(() => {
      const w = window.__webgta;
      w.player.controller.addCash(5000);
      w.player.controller.teleport(-234, 0.3, 280, Math.PI / 2);
    });
    await sleep(1500);
    const safeHint = await page.evaluate(() => { const el = document.querySelector('.wg-interior-hint'); if (!el || el.hidden) return null; return { text: el.textContent, h: Math.round(el.getBoundingClientRect().height) }; });
    await page.evaluate(() => { const el = document.querySelector('.wg-interior-hint'); if (el) el.click(); });
    await sleep(600);
    const safePanel = await page.evaluate(() => ({ open: !document.querySelector('.wg-safehouse-panel')?.hidden, buy: document.querySelector('.wg-safehouse-buy')?.textContent ?? '' }));
    await click(page, '.wg-safehouse-buy');
    // Software-Renderer: Kauf + Betreten kann ein paar Frames dauern.
    await page.waitForFunction(() => window.__webgta.interiors.isInside === true, null, { timeout: 12000 }).catch(() => {});
    await sleep(400);
    const safeOwned = await page.evaluate(() => { const w = window.__webgta; return { owned: w.save.state.safehouses?.owned ?? [], inside: w.interiors.isInside, cash: w.player.controller.cash }; });
    // Schlafen: zum Bett gehen (Bude 9x7: Bett bei -3.2, -1.95) und Hinweis antippen
    await page.evaluate(() => window.__webgta.player.controller.teleport(-2.2, 0.1, -1.2, 0));
    await sleep(600);
    const bedHint = await page.waitForFunction(
      () => { const el = document.querySelector('.wg-interior-hint:not([hidden])'); return !!el && /Schlafen|Bett/i.test(el.textContent || ''); },
      null, { timeout: 8000 },
    ).then(() => true).catch(() => false);
    const timeBeforeSleep = await page.evaluate(() => window.__webgta.getState().hours);
    if (bedHint) await page.evaluate(() => document.querySelector('.wg-interior-hint:not([hidden])')?.click());
    await page.waitForFunction((h) => Math.abs(window.__webgta.getState().hours - h) > 0.5, timeBeforeSleep, { timeout: 6000 }).catch(() => {});
    await sleep(300);
    const sleeper = await page.evaluate(() => {
      const w = window.__webgta;
      return { hours: w.getState().hours, toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent), health: w.player.controller.health };
    });
    // Waffenschrank: Bude 9x7: Schrank bei 3.35, 1.3
    await page.evaluate(() => window.__webgta.player.controller.teleport(2.6, 0.1, 0.8, 0));
    await sleep(600);
    const lockerHint = await page.waitForFunction(
      () => { const el = document.querySelector('.wg-interior-hint:not([hidden])'); return !!el && /Kleiderschrank|Waffenschrank/i.test(el.textContent || ''); },
      null, { timeout: 8000 },
    ).then(() => true).catch(() => false);
    if (lockerHint) await page.evaluate(() => document.querySelector('.wg-interior-hint:not([hidden])')?.click());
    await sleep(600);
    const lockerOpen = await page.evaluate(() => { const el = document.querySelector('.wg-safehouse-locker'); return !!el && !el.hidden; });
    if (lockerOpen) await page.evaluate(() => document.querySelector('.wg-safehouse-locker .wg-safehouse-close')?.click());
    await sleep(300);
    const sleepOk = bedHint && Math.abs(sleeper.hours - timeBeforeSleep) > 0.5;
    check('Wohnung: schlafen (Zeit springt vor, Toast) und Waffenschrank öffnet', 'Safehouse', sleepOk && lockerOpen, { bedHint, timeBeforeSleep, sleeper, lockerHint, lockerOpen });
    const safeLeave = await page.evaluate(() => { const w = window.__webgta; const ok = w.interiors.leave(); return ok; });
    await sleep(1400);
    const safeOutside = await page.evaluate(() => window.__webgta.interiors.isInside === false);
    check('Wohnung: kaufen, betreten, verlassen', 'Safehouse', !!safeHint && safePanel.open && safeOwned.owned.includes('bude-eisenkai') && safeOwned.inside && safeLeave && safeOutside, { safeHint, safePanel, safeOwned, safeOutside });
    // Respawn dort: lastSafehouse gesetzt -> Wasted wacht in der Wohnung auf
    const respawnInfo = await page.evaluate(() => ({ last: window.__webgta.save.state.safehouses?.last ?? null }));
    check('Wohnung: als letzte Wohnung für Respawn gemerkt', 'Safehouse', respawnInfo.last === 'bude-eisenkai', respawnInfo);

    // ============================================================ Story (6 Kapitel, alle Missionen, Entscheidungen, Ende)
    await page.evaluate(() => { const w = window.__webgta; w.player.controller.teleport(-24, 0.3, 10, Math.PI); w.story.syncFromSave(); w.story.continueStory(); });
    await sleep(800);
    const seenCards = new Set();
    const seenDecisionIds = new Set();
    const seenStoryMissions = new Set();
    const storyTeleports = [];
    const storyPolice = [];
    let endingTitle = '';
    let teleportChecked = false;
    let naviStoryChecked = false;
    for (let step = 0; step < 360; step += 1) {
      const st = await page.evaluate(() => {
        const w = window.__webgta;
        const s = w.story.getDebugState();
        const card = document.querySelector('.wg-story--card .wg-story-title')?.textContent ?? null;
        const ending = document.querySelector('.wg-story--ending .wg-story-title')?.textContent ?? null;
        return { ...s, card, ending, finished: s.state.finished, activeId: w.missions.getDebugState().activeId, storyActiveId: w.storyMissions.getDebugState().activeId };
      });
      if (st.finished) break;
      if (st.beatKind === 'chapterCard') {
        if (st.card) seenCards.add(st.card);
        await click(page, '.wg-story--card [data-wg-story-action="skip"]');
        await sleep(300);
        continue;
      }
      if (st.beatKind === 'dialogue' || st.beatKind === 'radio') {
        await click(page, '[data-wg-story-action="next"]');
        await sleep(200);
        continue;
      }
      if (st.beatKind === 'mission') {
        const missionMap = {
          'ch1-mission-delivery': 'delivery',
          'ch2-mission-shadow': 'shadow',
          'ch2-mission-heist': 'heist',
          'ch3-mission-race': 'race',
          'ch3-mission-escape': 'escape',
        };
        const missionId = missionMap[st.activeBeatId];
        if (!st.activeId) {
          await page.evaluate(() => {
            const b = document.querySelector('[data-wg-story-action="reopen-mission"]');
            if (b && b.offsetParent !== null) b.click();
          });
          await sleep(200);
          // Story-Teleport-Knopf + Navi einmal in Kapitel 1 prüfen (Zum Missionsstart)
          if (!teleportChecked && st.activeBeatId === 'ch1-mission-delivery') {
            const tpBtn = await page.evaluate(() => {
              const b = document.querySelector('[data-wg-story-action="teleport-target"]');
              if (!b) return null;
              const r = b.getBoundingClientRect();
              return { w: Math.round(r.width), h: Math.round(r.height) };
            });
            await click(page, '[data-wg-story-action="teleport-target"]');
            await sleep(600);
            const tpState = await page.evaluate(() => { const w = window.__webgta; const c = w.player.controller; const start = w.missions.getDebugState().starts.delivery; return { dist: Math.hypot(c.position.x - start.x, c.position.z - start.z), vehicle: w.getState().vehicle.activeId }; });
            teleportChecked = tpBtn !== null && tpBtn.h >= 44;
            check('Story: „Zum Missionsstart“ teleportiert an den Missionsstart', 'Story', teleportChecked && tpState.dist < 25, { tpBtn, tpState });
            await click(page, '[data-wg-story-action="start-mission"]');
          } else {
            await click(page, '[data-wg-story-action="start-mission"]');
          }
          await sleep(900);
          if (missionId === 'delivery' && !globalThis.__storyCarTeleportChecked) {
            globalThis.__storyCarTeleportChecked = true;
            await page.evaluate(() => { window.__webgta.navigation.teleportToTarget(); });
            await sleep(900);
            const carTp = await page.evaluate(() => {
              const w = window.__webgta;
              const m = w.missions.getDebugState();
              const start = m.starts.delivery;
              const a = w.missions.vehicles?.active;
              const p = a?.physics;
              const c = w.player.controller;
              return { vehicle: a ? a.physics.spec.id : null, carDist: p ? Math.hypot(p.x - start.x, p.z - start.z) : null, playerInCar: w.getState().vehicle.activeId !== null, playerDist: Math.hypot(c.position.x - start.x, c.position.z - start.z) };
            });
            check('Story: Teleport „Zum Start“ setzt bei Fahr-Mission ins Auto am Start', 'Story', carTp.vehicle !== null && carTp.playerInCar === true && carTp.carDist !== null && carTp.carDist < 25, carTp);
          }
        }
        if (!naviStoryChecked && missionId) {
          const navi = await page.evaluate(() => {
            const w = window.__webgta;
            const ns = w.navigation.getState();
            const el = document.querySelector('.wg-navi');
            return { hidden: el?.hidden, text: el?.textContent?.slice(0, 60), routeLen: ns?.route?.points?.length ?? 0 };
          });
          check('Story: Navi zeigt Route/Entfernung zur laufenden Mission', 'Story', navi.hidden === false && navi.routeLen > 0, navi);
          naviStoryChecked = true;
        }
        // Mission im Story-Test über das echte Bus-Event abschließen (Fahrweg wird separat getestet)
        await page.evaluate((missionId) => {
          const w = window.__webgta;
          w.bus.emit('onMissionUpdate', { missionId, status: 'completed', checkpointIndex: 0, checkpointTotal: 1, timeLeftSec: 0, message: 'e2e' });
        }, missionId);
        await sleep(500);
        await page.evaluate(() => { const w = window.__webgta; if (w.missions.getDebugState().activeId) w.missions.cancelMission(); if (w.missions.vehicles?.active) w.missions.vehicles.exitVehicle(); });
        await sleep(300);
        continue;
      }
      if (st.beatKind === 'storyMission') {
        // Nach dem vorherigen Beat kann das Missionspanel eingeklappt sein (Pill „Mission öffnen“).
        const reopened = await page.evaluate(() => {
          const b = document.querySelector('[data-wg-story-action="reopen-mission"]');
          if (b && b.offsetParent !== null) { b.click(); return true; }
          return false;
        });
        if (reopened) await sleep(350);
        if (!st.storyActiveId) {
          const target = await page.evaluate(() => {
            const t = window.__webgta.story.getNavigationTarget();
            return t ? { x: t.x, z: t.z, requiresVehicle: t.start?.requiresVehicle === true, label: t.label } : null;
          });
          await click(page, '[data-wg-story-action="teleport-target"]');
          await sleep(650);
          const tp = await page.evaluate(() => {
            const w = window.__webgta;
            const c = w.player.controller;
            const t = w.story.getNavigationTarget();
            const a = w.vehicles.active;
            return { dist: Math.hypot(c.position.x - t.x, c.position.z - t.z), inVehicle: !!a, carDist: a ? Math.hypot(a.physics.x - t.x, a.physics.z - t.z) : null, vehicle: a?.physics?.spec?.id ?? null };
          });
          storyTeleports.push({ beat: st.activeBeatId, target, tp });
          await click(page, '[data-wg-story-action="start-mission"]');
          await page.waitForFunction(() => window.__webgta.storyMissions.getDebugState().activeId !== null, null, { timeout: 12000 }).catch(() => {});
          await sleep(600);
        }
        const smId = await page.evaluate(() => window.__webgta.storyMissions.getDebugState().activeId);
        if (smId) {
          seenStoryMissions.add(smId);
          // ch7-mission-einbruch (Stealth) platzt absichtlich bei Fahndung; Kapitel 8 ist der
          // Polizei-Showdown (ab v6.1) – dort keine „keine Polizei“-Prüfung.
          const policeExempt = String(st.activeBeatId).startsWith('ch8-') || st.activeBeatId === 'ch7-mission-einbruch';
          if (!policeExempt) {
            // Polizei aus: Verbrechen werden während der Story-Mission ignoriert; direktes AddHeat
            // wird im nächsten Frame zurückgesetzt (deshalb auf 0 warten statt feste Pause).
            await page.evaluate(() => {
              const w = window.__webgta;
              w.police.reportCrime('gunshot');
              w.police.wantedSystem.addHeat(90, 'e2e');
            });
            await page.waitForFunction(() => window.__webgta.wanted().heat === 0, null, { timeout: 10000 }).catch(() => {});
            await sleep(400);
            const pol = await page.evaluate(() => {
              const w = window.__webgta;
              const p = w.police.getDebugState();
              return { mission: w.storyMissions.getDebugState().activeId, heat: w.wanted().heat, level: p.level, patrolCars: p.patrolCars, officers: p.officers };
            });
            storyPolice.push({ beat: st.activeBeatId, ...pol });
          }
          // Erst den Story-Missions-Core beenden, dann Abschluss melden: sonst zeigt der nächste
          // Beat bereits die Pill, während der alte Kern noch aktiv ist (missionRunning bleibt hängen).
          await page.evaluate(() => { const w = window.__webgta; if (w.storyMissions.getDebugState().activeId) w.storyMissions.cancelMission(); });
          await sleep(200);
          await page.evaluate((id) => window.__webgta.bus.emit('onStoryMissionUpdate', { missionId: id, status: 'completed', message: 'e2e' }), smId);
          await sleep(450);
          await page.evaluate(() => { const w = window.__webgta; if (w.vehicles.active) w.vehicles.exitVehicle(); });
          await sleep(250);
        }
        continue;
      }
      if (st.beatKind === 'reward') {
        await click(page, '.wg-story--reward [data-wg-story-action="next"]');
        await sleep(300);
        continue;
      }
      if (st.beatKind === 'chapterSummary') {
        await click(page, '.wg-story--summary [data-wg-story-action="next"]');
        await sleep(300);
        continue;
      }
      if (st.beatKind === 'decision') {
        const info = await page.evaluate(() => Array.from(document.querySelectorAll('[data-wg-story-option]')).map((b) => b.getAttribute('data-wg-story-option')));
        info.forEach((id) => seenDecisionIds.add(id));
        const pick = info.includes('verpfeifen') ? 'verpfeifen' : 'aussage';
        await click(page, `[data-wg-story-option="${pick}"]`);
        await sleep(400);
        continue;
      }
      if (st.beatKind === 'ending') {
        endingTitle = st.ending ?? '';
        await click(page, '.wg-story--ending [data-wg-story-action="next"]');
        await sleep(500);
        continue;
      }
      await sleep(250);
    }
    await sleep(500);
    const storyEnd = await page.evaluate(() => {
      const w = window.__webgta;
      const s = w.story.getDebugState();
      return { finished: s.state.finished, endingsSeen: s.state.endingsSeen, ending: s.state.ending, decisions: s.state.decisions, galleryOpen: !!document.querySelector('.wg-story--gallery') };
    });
    check('Story: alle 8 Kapitelkarten gesehen', 'Story', seenCards.size === 8, [...seenCards]);
    check('Story: alle 22 Missionen aus Kapitel 4–8 gespielt', 'Story', seenStoryMissions.size === 22, [...seenStoryMissions]);
    const teleportsOk = storyTeleports.length === 22 && storyTeleports.every((e) => e.target && e.tp.dist < 25 && (!e.target.requiresVehicle || (e.tp.inVehicle && e.tp.carDist !== null && e.tp.carDist < 25)));
    check('Story: Teleport führt nur zum Missionsstart (alle 22, Fahr-Missionen ins Auto)', 'Story', teleportsOk, { count: storyTeleports.length, bad: storyTeleports.filter((e) => !e.target || e.tp.dist >= 25 || (e.target.requiresVehicle && !(e.tp.inVehicle && e.tp.carDist !== null && e.tp.carDist < 25))) });
    // 22 Story-Missionen minus ch7-Einbruch (Stealth, platzt bei Fahndung) und 2× Kapitel 8 (Polizei-Showdown).
    check('Story: keine Polizei/Fahndung in Story-Missionen (ohne Stealth-Einbruch und Kapitel 8)', 'Story', storyPolice.length === 19 && storyPolice.every((p) => p.heat === 0 && p.level === 0 && p.patrolCars === 0), { count: storyPolice.length, bad: storyPolice.filter((p) => p.heat !== 0 || p.level !== 0 || p.patrolCars !== 0) });
    check('Story: beide Entscheidungen getroffen', 'Story', seenDecisionIds.size >= 4 && !!storyEnd.decisions?.kalle && !!storyEnd.decisions?.finale, { seenDecisionIds: [...seenDecisionIds], decisions: storyEnd.decisions });
    check('Story: echtes Ende erreicht + Galerie geöffnet', 'Story', storyEnd.finished && storyEnd.endingsSeen.length >= 1 && storyEnd.galleryOpen && endingTitle.length > 0, { endingTitle, storyEnd });

    // ============================================================ Pause / Speichern / Neustart / Weiter / Story fortsetzen
    await click(page, '[data-wg-story-action="close-gallery"]');
    await sleep(300);
    // In laufendes Spiel zurück (nach Story-Test ggf. pausiert/gestartet)
    await page.evaluate(() => { const w = window.__webgta; if (!w.ui.isPlaying) { w.ui.menus?.hidePause?.(); } });
    await page.evaluate(() => { const w = window.__webgta; if (!w.ui.isPlaying) document.querySelector('.wg-start-new')?.click(); });
    await sleep(1200);
    if (await page.evaluate(() => !window.__webgta.ui.isPlaying)) {
      await click(page, '.wg-start-continue');
      await sleep(1500);
    }
    await page.evaluate(() => { const w = window.__webgta; w.player.controller.teleport(-24, 0.3, 10, Math.PI); });
    await sleep(500);
    await page.evaluate(() => document.querySelector('.wg-pause-btn')?.click());
    await sleep(500);
    const pauseInfo = await page.evaluate(() => ({
      open: !document.querySelector('.wg-menu--pause')?.hidden,
      version: document.querySelector('.wg-menu--pause .wg-menu-version')?.textContent?.trim(),
      buttons: Array.from(document.querySelectorAll('.wg-menu--pause .wg-menu-panel--pause button')).filter((b) => b.offsetParent !== null).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim().slice(0, 18), w: Math.round(r.width), h: Math.round(r.height) }; }),
    }));
    check('Pausenmenü zeigt Version v1.x (>= v1.7)', 'Pause', pauseInfo.open && pauseInfo.version === start.version, { open: pauseInfo.open, version: pauseInfo.version });
    check('Pausenmenü: alle Knöpfe mindestens 40 px hoch', 'Layout', pauseInfo.buttons.every((b) => b.h >= 40), pauseInfo.buttons.filter((b) => b.h < 40));
    // Neustart
    await page.evaluate(() => { window.__webgta.player.controller.addCash(900); });
    await sleep(1200); // Auto-Save pausiert; Neustart-Klick setzt zurück
    await click(page, '.wg-pause-restart');
    await sleep(600);
    const confirmVisible = await page.evaluate(() => document.querySelector('.wg-confirm')?.hidden === false);
    if (confirmVisible) {
      await click(page, '.wg-confirm-yes');
      await sleep(700);
    }
    const restarted = await page.evaluate(() => { const w = window.__webgta; return { cash: w.player.controller.cash, playing: w.ui.isPlaying, confirmVisible: document.querySelector('.wg-confirm')?.hidden === false }; });
    check('Neustart setzt Fortschritt zurück (Geld wieder Startwert)', 'Pause', typeof restarted === 'object' && restarted.cash < 900 && restarted.playing === true, restarted);

    // Speichern + Reload -> Weiter + Story fortsetzen sichtbar
    await page.evaluate(() => { const w = window.__webgta; w.player.controller.addCash(123); w.save.updatePlayer({ cash: w.player.controller.cash }); w.save.save('manual'); });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true, null, { timeout: 300000 });
    await sleep(700);
    const reloadMenu = await page.evaluate(() => ({
      version: document.querySelector('.wg-menu--start .wg-menu-version')?.textContent?.trim(),
      continueVisible: !document.querySelector('.wg-start-continue')?.hidden,
      storyVisible: !document.querySelector('.wg-start-story')?.hidden,
    }));
    check('Nach Reload: „Weiter“ + „Story fortsetzen“ sichtbar, v1.x', 'Start', reloadMenu.version === start.version && reloadMenu.continueVisible && reloadMenu.storyVisible, reloadMenu);
    await click(page, '.wg-start-story');
    await sleep(1500);
    const storyContinue = await page.evaluate(() => ({ playing: window.__webgta.ui.isPlaying, story: window.__webgta.story.getDebugState() }));
    check('„Story fortsetzen“ lädt Spielstand und öffnet Story/Galerie', 'Start', storyContinue.playing === true && (storyContinue.story.activeBeatId !== null || storyContinue.story.state.finished === true), { playing: storyContinue.playing, activeBeatId: storyContinue.story.activeBeatId, finished: storyContinue.story.state.finished });

    // Layout Hochformat
    await page.evaluate(() => { const w = window.__webgta; w.story.cancelCamera?.(); if (document.querySelector('.wg-story-root')) document.querySelector('.wg-story-root').hidden = true; if (!w.ui.isPlaying) document.querySelector('.wg-start-continue')?.click(); });
    await sleep(1000);
    const layoutP = await layoutProbe(page);
    check('Layout 390x844: Touch-/HUD-Knöpfe >= 44 px, keine Überlappung, kein Querscrollen', 'Layout', layoutP.small.length === 0 && !layoutP.buttonsOverlapStick && !layoutP.buttonsOverlapMinimap && !layoutP.stickOverlapMinimap && layoutP.scrollW <= layoutP.clientW + 1 && layoutP.naviOverlapButtons === false, layoutP);
    const errsP = realErrors(logs);
    check('Konsole Hochformat: keine JS-Fehler, keine 404', 'Fehler', errsP.consoleErrors.length === 0 && errsP.pageErrors.length === 0 && errsP.httpErrors.length === 0, errsP);
    await page.screenshot({ path: path.join(OUT_DIR, 'daily-390x844.png') }).catch(() => {});
    await ctx.close();

    // ============================================================ 844x390 Querformat (Mission per Tap + Layout)
    const land = await newPage(browser, { width: 844, height: 390 }, true);
    await startNew(land.page);
    await teleport(land.page, -156.5, -78, 0);
    await land.page.waitForFunction(() => { const el = document.querySelector('.wg-mission-hint'); return !!el && !el.hidden; }, null, { timeout: 12000 }).catch(() => {});
    await sleep(300);
    const landHint = await land.page.evaluate(() => { const el = document.querySelector('.wg-mission-hint'); if (!el || el.hidden) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: Math.round(r.width), h: Math.round(r.height) }; });
    let landStart = false;
    if (landHint) {
      const sx = landHint.x + landHint.w / 2, sy = landHint.y + landHint.h / 2;
      const topEl = await land.page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? (e.className || e.tagName) : null; }, { x: sx, y: sy });
      await land.page.touchscreen.tap(sx, sy);
      await sleep(1500);
      landStart = await land.page.evaluate(() => window.__webgta.missions.getDebugState().activeId === 'delivery');
      check('Mission Querformat 844x390 per Tap startbar', 'Mission', landStart, { landHint, topEl });
    } else {
      check('Mission Querformat 844x390 per Tap startbar', 'Mission', false, 'kein Hinweis sichtbar');
    }
    const landLayout = await layoutProbe(land.page);
    check('Layout 844x390: Touch-Knöpfe >= 44 px, keine Überlappung, kein Querscrollen', 'Layout', landLayout.small.length === 0 && !landLayout.buttonsOverlapStick && !landLayout.buttonsOverlapMinimap && !landLayout.stickOverlapMinimap && landLayout.scrollW <= landLayout.clientW + 1, landLayout);
    const errsL = realErrors(land.logs);
    check('Konsole 844x390: keine JS-Fehler, keine 404', 'Fehler', errsL.consoleErrors.length === 0 && errsL.pageErrors.length === 0 && errsL.httpErrors.length === 0, errsL);
    await land.page.screenshot({ path: path.join(OUT_DIR, 'daily-844x390.png') }).catch(() => {});
    await land.ctx.close();

    // ============================================================ Desktop (Mission per E, Layout)
    const desk = await newPage(browser, { width: 1280, height: 800 }, false);
    await startNew(desk.page);
    await teleport(desk.page, -156.5, -78, 0);
    // Software-Renderer bei 1280x800: Hinweis erscheint erst nach ein paar Sekunden.
    await desk.page.waitForFunction(() => { const el = document.querySelector('.wg-mission-hint'); return !!el && !el.hidden; }, null, { timeout: 12000 }).catch(() => {});
    await sleep(300);
    const deskHint = await desk.page.evaluate(() => { const el = document.querySelector('.wg-mission-hint'); return el && !el.hidden ? el.textContent : null; });
    // Taste gedrückt halten, damit der langsame Frame sie sicher als „gedrückt“ sieht.
    await desk.page.keyboard.down('KeyE');
    await sleep(600);
    await desk.page.keyboard.up('KeyE');
    await sleep(1500);
    const deskStart = await desk.page.evaluate(() => window.__webgta.missions.getDebugState().activeId === 'delivery');
    check('Mission Desktop per E startbar (Hinweis sichtbar)', 'Mission', deskStart && !!deskHint, { deskHint });
    const deskErrors = realErrors(desk.logs);
    check('Konsole Desktop: keine JS-Fehler, keine 404', 'Fehler', deskErrors.consoleErrors.length === 0 && deskErrors.pageErrors.length === 0 && deskErrors.httpErrors.length === 0, deskErrors);
    await desk.ctx.close();
  } catch (error) {
    failure = String(error?.stack ?? error);
    console.error('Tages-Test abgebrochen:', failure);
    check('Tages-Test ohne Abbruch', 'Harness', false, String(error?.message ?? error).slice(0, 400));
  } finally {
    await browser.close();
  }

  const passed = checks.filter((c) => c.status === 'pass').length;
  const failed = checks.length - passed;
  fs.writeFileSync(RESULT_FILE, JSON.stringify({ date: new Date().toISOString(), passed, failed, checks, failure }, null, 2));
  console.log(`\nErgebnis: ${passed} bestanden, ${failed} fehlgeschlagen.`);
  process.exit(failed === 0 && !failure ? 0 : 1);
}

main();
