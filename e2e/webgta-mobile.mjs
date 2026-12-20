#!/usr/bin/env node
/**
 * Handy-/Touch-Test für Web GTA: 390x844 (Hochformat) und 844x390 (Querformat).
 * Prüft Startmenü, HUD, Touch-Steuerung, Läden, Taxi-Job, Mission, Pause, Toasts
 * und schreibt Screenshots nach e2e/screenshots (Präfix 50-) sowie
 * e2e/results/mobile-last-run.json.
 *
 * Aufruf:
 *   node e2e/webgta-mobile.mjs
 *   WEBGTA_URL=http://localhost:3005/web-gta.html node e2e/webgta-mobile.mjs
 *
 * Bild-Assets (.webp/.jpg/.png/.hdr) werden blockiert, damit der Software-Renderer
 * der VM schnell genug lädt. Das Layout wird dann mit prozeduralen Fallbacks bewertet.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.WEBGTA_URL ?? 'http://localhost:3005/web-gta.html';
const OUT_DIR = path.resolve(__dirname, process.env.WEBGTA_OUT ?? 'screenshots');
const RESULT_FILE = path.resolve(__dirname, 'results', 'mobile-last-run.json');
const SAVE_KEY = 'nebelhafen.save.v1';

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, area, ok, detail) {
  checks.push({ id, area, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 300) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function prepareContext(ctx) {
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'low' }));
    } catch {
      // ignorieren
    }
  });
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
function realConsoleErrors(logs) {
  return logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m));
}
function realFailedRequests(logs) {
  return logs.failedRequests.filter((m) => !BLOCKED_ASSET_RE.test(m) && !/\(net::ERR_ABORTED\)/.test(m));
}

async function centerOf(page, selector) {
  for (let i = 0; i < 24; i += 1) {
    const p = await page.evaluate((s) => {
      const b = document.querySelector(s)?.getBoundingClientRect();
      if (!b || b.width === 0 || b.height === 0) return null;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }, selector);
    if (p) return p;
    await sleep(250);
  }
  return null;
}

async function tap(page, selector, waitMs = 700) {
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el || el.getBoundingClientRect().width < 1) return;
    const r = el.getBoundingClientRect();
    if (r.top >= 0 && r.bottom <= innerHeight) return;
    let node = el.parentElement;
    while (node) {
      const cs = getComputedStyle(node);
      if (/(auto|scroll)/.test(cs.overflowY) && node.scrollHeight > node.clientHeight + 1) {
        node.scrollTop += r.top - (node.getBoundingClientRect().top + node.clientHeight / 2);
        break;
      }
      node = node.parentElement;
    }
    window.scrollTo(0, 0);
  }, selector).catch(() => {});
  const p = await centerOf(page, selector);
  if (!p) throw new Error(`Element nicht sichtbar: ${selector}`);
  await page.touchscreen.tap(p.x, p.y);
  await sleep(waitMs);
  return p;
}

/** Liest sichtbare UI-Rechtecke und findet Überlappungen. */
async function probeLayout(page, stage) {
  return page.evaluate((stageName) => {
    const vp = { w: innerWidth, h: innerHeight };
    const groups = [
      ['pause', '.wg-pause-btn'],
      ['help', '.wg-help-btn'],
      ['tutorial', '.wg-tutorial'],
      ['mission', '.wg-mission'],
      ['status', '.wg-hud__topright'],
      ['minimap', '.wg-minimap'],
      ['vehicle', '.wg-vehicle'],
      ['stick', '.wg-ctl__stick'],
      ['toast', '.wg-toast'],
      ['shopHint', '.wg-shop-hint'],
      ['shopPanel', '.wg-shop-panel'],
      ['extraHint', '.wg-extra-hint'],
      ['extraJob', '.wg-extra-job'],
      ['packages', '.wg-extra-packages'],
      ['horn', '.wg-audio-horn-btn'],
      ['radioBtn', '.wg-audio-radio-btn'],
      ['radioBadge', '.wg-audio-radio-badge'],
      ['radioOverlay', '.wg-audio-radio'],
    ];
    const rects = [];
    const add = (id, el, group) => {
      if (!el) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || el.hidden) return;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      rects.push({
        id,
        group,
        x: +r.x.toFixed(1),
        y: +r.y.toFixed(1),
        w: +r.width.toFixed(1),
        h: +r.height.toFixed(1),
        opacity: +Number(cs.opacity).toFixed(2),
      });
    };
    for (const [group, sel] of groups) {
      document.querySelectorAll(sel).forEach((el, i) => {
        add(i ? `${group}#${i}` : group, el, group);
      });
    }
    // Touch-Buttons einzeln
    document.querySelectorAll('.wg-ctl-btn').forEach((b) => add(`btn:${b.dataset.touchId}`, b, 'touchBtn'));

    const overlaps = [];
    const skip = new Set(['radioOverlay']); // kurzlebige Einblendung, informativ
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        if (skip.has(a.group) || skip.has(b.group)) continue;
        if (a.opacity === 0 || b.opacity === 0) continue;
        const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ix > 1 && iy > 1) {
          // Berührung von Toast-Liste/Elementen untereinander nicht melden, wenn gleiche Gruppe
          overlaps.push({ a: a.id, b: b.id, ix: +ix.toFixed(1), iy: +iy.toFixed(1) });
        }
      }
    }
    const outOfView = rects
      .filter((r) => r.x < -0.5 || r.y < -0.5 || r.x + r.w > vp.w + 0.5 || r.y + r.h > vp.h + 0.5)
      .map((r) => ({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h }));
    return { stage: stageName, vp, rects, overlaps, outOfView };
  }, stage);
}

async function runOrientation(browser, viewport, opts) {
  const { tag, startShot, playShot, driveShot, pauseShot, shopShot, taxiShot, missionShot } = opts;
  const ctx = await browser.newContext({
    viewport,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  await prepareContext(ctx);
  const page = await ctx.newPage();
  const logs = attachLogs(page);
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await waitReady(page);

  // ---------------- 1. Startmenü
  const startProbe = await page.evaluate(() => {
    const menu = document.querySelector('.wg-menu--start');
    const panel = menu?.querySelector('.wg-menu-panel--start');
    if (!menu || !panel) return null;
    const pr = panel.getBoundingClientRect();
    const mr = menu.getBoundingClientRect();
    const buttons = Array.from(panel.querySelectorAll('button')).map((b) => {
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      return {
        text: (b.textContent || '').trim().slice(0, 24),
        cls: b.className,
        hidden: b.hidden || cs.display === 'none' || r.width < 1 || r.height < 1,
        x: Math.round(r.x),
        y: Math.round(r.y),
        w: Math.round(r.width),
        h: Math.round(r.height),
        visible: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
      };
    });
    const visibleButtons = buttons.filter((b) => !b.hidden && b.w > 0);
    return {
      vp: { w: innerWidth, h: innerHeight },
      panel: { x: Math.round(pr.x), y: Math.round(pr.y), w: Math.round(pr.width), h: Math.round(pr.height), scrollH: panel.scrollHeight, clientH: panel.clientHeight, scrollW: panel.scrollWidth, clientW: panel.clientWidth },
      menu: { scrollH: menu.scrollHeight, clientH: menu.clientHeight, scrollW: menu.scrollWidth, clientW: menu.clientWidth, x: Math.round(mr.x) },
      doc: { scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth },
      buttons: visibleButtons,
      smallButtons: visibleButtons.filter((b) => b.h < 36 || b.w < 36).map((b) => `${b.text}(${b.w}x${b.h})`),
      offButtons: visibleButtons.filter((b) => !b.visible).map((b) => `${b.text}@${b.x},${b.y},${b.w}x${b.h}`),
      panelScrolls: panel.scrollHeight > panel.clientHeight + 1 || panel.scrollWidth > panel.clientWidth + 1,
    };
  });
  check(
    `Startmenü ${tag}: kein waagerechter Überlauf, Inhalt scrollbar`,
    'Startmenü',
    !!startProbe &&
      startProbe.panel.scrollW <= startProbe.panel.clientW + 1 &&
      startProbe.menu.scrollW <= startProbe.menu.clientW + 1 &&
      startProbe.doc.scrollW <= startProbe.doc.clientW + 1 &&
      startProbe.buttons.every((b) => b.x >= 0 && b.x + b.w <= startProbe.vp.w + 1),
    startProbe,
  );
  check(
    `Startmenü ${tag}: alle Knöpfe mindestens 36 px hoch und lesbar/antippbar`,
    'Startmenü',
    !!startProbe && startProbe.smallButtons.length === 0 && startProbe.buttons.length >= 8,
    { small: startProbe?.smallButtons, count: startProbe?.buttons.length },
  );
  await shot(page, startShot);

  // Steuerungstafel im Startmenü öffnen (seit v5.8 Overlay „Hilfe & Steuerung“) und wieder schließen
  await tap(page, '.wg-menu--start .wg-start-controls', 500);
  const helpOpen = await page.evaluate(() => {
    const board = document.querySelector('.wg-controls-board');
    const body = document.querySelector('.wg-controls-board__body');
    const box = document.querySelector('.wg-controls-board__box');
    return {
      open: !!board && !board.hidden && !!body && body.getBoundingClientRect().height > 0,
      scrollW: box?.scrollWidth ?? 0,
      clientW: box?.clientWidth ?? 0,
      vw: innerWidth,
      right: box?.getBoundingClientRect().right ?? 0,
    };
  });
  await shot(page, startShot.replace('.png', '-hilfe.png'));
  await tap(page, '.wg-controls-board__close', 400);
  check(
    `Startmenü ${tag}: Steuerungshilfe öffnet ohne waagerechten Überlauf`,
    'Startmenü',
    helpOpen.open === true && helpOpen.scrollW <= helpOpen.clientW + 1 && helpOpen.right <= helpOpen.vw + 1,
    helpOpen,
  );

  // ---------------- 2. Spielstart
  await tap(page, '.wg-start-new', 1800);
  await page.waitForFunction(() => window.__webgta.ui.isPlaying === true, null, { timeout: 20000 });
  await sleep(900);
  const loadingGone = await page.evaluate(() => document.getElementById('webgta-loading')?.hidden === true);
  check(`Ladeanzeige ${tag}: verschwindet sauber`, 'Start', loadingGone, loadingGone);
  const touchAuto = await page.evaluate(() => ({
    visible: window.__webgta.ui.isTouchVisible,
    rootVisible: document.querySelector('.wg-ctl')?.getAttribute('data-visible'),
    btnCount: document.querySelectorAll('.wg-ctl-btn').length,
  }));
  check(
    `Touch-Steuerung ${tag}: mit Touch automatisch sichtbar (10 Buttons)`,
    'Touch',
    touchAuto.visible === true && touchAuto.rootVisible === 'true' && touchAuto.btnCount >= 10,
    touchAuto,
  );

  // Tutorial offen lassen für Screenshot, dann Layout mit Tutorial prüfen
  await shot(page, playShot.replace('.png', '-tutorial.png'));
  const layoutTutorial = await probeLayout(page, 'tutorial-open');
  await tap(page, '.wg-tutorial__close', 500);
  const layoutFoot = await probeLayout(page, 'on-foot');
  check(
    `HUD ${tag} zu Fuß: keine Überlappungen, nichts außerhalb`,
    'HUD',
    layoutFoot.overlaps.length === 0 && layoutFoot.outOfView.length === 0,
    { overlaps: layoutFoot.overlaps, outOfView: layoutFoot.outOfView },
  );
  check(
    `HUD ${tag} mit Tutorial: keine Überlappungen`,
    'HUD',
    layoutTutorial.overlaps.length === 0 && layoutTutorial.outOfView.length === 0,
    { overlaps: layoutTutorial.overlaps, outOfView: layoutTutorial.outOfView },
  );

  const touchSizes = await page.evaluate(() => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { id: el.dataset.touchId, w: Math.round(r.width), h: Math.round(r.height) };
    };
    const stick = document.querySelector('.wg-ctl__stick')?.getBoundingClientRect();
    return {
      btns: Array.from(document.querySelectorAll('.wg-ctl-btn')).map(box).filter((b) => b.w > 0 && b.h > 0),
      stick: stick ? { w: Math.round(stick.width), h: Math.round(stick.height) } : null,
      topLeft: Array.from(document.querySelectorAll('.wg-pause-btn, .wg-help-btn')).map((el) => {
        const r = el.getBoundingClientRect();
        return { cls: el.className, w: Math.round(r.width), h: Math.round(r.height) };
      }),
    };
  });
  const smallTouch = touchSizes.btns.filter((b) => b.w < 44 || b.h < 44);
  check(
    `Touch ${tag}: Buttons mindestens 44 px`,
    'Touch',
    smallTouch.length === 0 && touchSizes.stick && touchSizes.stick.w >= 90,
    { small: smallTouch, stick: touchSizes.stick, topLeft: touchSizes.topLeft },
  );
  await shot(page, playShot);

  // ---------------- 2b. Bewegung zu Fuß: Sprint/Ausdauer, Ducken, Klettern-Button
  const crouchBtnSize = touchSizes.btns.find((b) => b.id === 'crouch') ?? null;
  const sprintBtnSize = touchSizes.btns.find((b) => b.id === 'nitro') ?? null;
  const crouchInDom = await page.evaluate(() => !!document.querySelector('.wg-ctl-btn--crouch'));
  check(
    `Touch ${tag}: Sprint-Button sichtbar (>= 44 px), Ducken-Aktion vorhanden`,
    'Touch',
    !!sprintBtnSize && sprintBtnSize.w >= 44 && sprintBtnSize.h >= 44 && (!!crouchBtnSize || crouchInDom),
    { sprint: sprintBtnSize, crouch: crouchBtnSize, crouchInDom },
  );
  await page.evaluate(() => {
    const w = window.__webgta;
    w.player.controller.teleport(-24, 0.3, 10, Math.PI);
    w.input.setVirtualAxes(0, 1);
    w.input.setVirtualAction('sprint', 'e2e-sprint', true);
  });
  await page.waitForFunction(() => {
    const c = window.__webgta.player.controller;
    return c.sprinting === true && c.stamina < 100;
  }, null, { timeout: 15000 }).catch(() => {});
  const sprintState = await page.evaluate(() => {
    const w = window.__webgta;
    const row = document.querySelector('.wg-bar-row--stamina');
    const r = row?.getBoundingClientRect();
    return {
      stamina: Math.round(w.player.controller.stamina),
      sprinting: w.player.controller.sprinting,
      rowVisible: !!row && !row.hidden && r.width > 0 && r.height > 0,
    };
  });
  await page.evaluate(() => {
    const w = window.__webgta;
    w.input.setVirtualAction('sprint', 'e2e-sprint', false);
    w.input.setVirtualAxes(0, 0);
  });
  check(
    `Touch ${tag}: Sprint senkt Ausdauer und zeigt die Ausdauer-Leiste`,
    'Bewegung',
    sprintState.sprinting === true && sprintState.stamina < 100 && sprintState.rowVisible === true,
    sprintState,
  );
  await page.evaluate(() => window.__webgta.input.setVirtualAction('crouch', 'e2e-crouch', true));
  await page.waitForFunction(() => window.__webgta.player.controller.crouching === true, null, { timeout: 10000 }).catch(() => {});
  const crouchState = await page.evaluate(() => {
    const c = window.__webgta.player.controller;
    return { crouching: c.crouching, stealth: Number(c.stealthFactor.toFixed(2)), height: Number(c.eyeHeight.toFixed(2)) };
  });
  await page.evaluate(() => window.__webgta.input.setVirtualAction('crouch', 'e2e-crouch', false));
  await sleep(300);
  check(
    `Touch ${tag}: Ducken-Button lässt den Spieler ducken (kleiner, leiser)`,
    'Bewegung',
    crouchState.crouching === true && crouchState.stealth < 1 && crouchState.height < 1.2,
    crouchState,
  );

  // ---------------- 3. Touch-Taps: Waffe, EIN/AUS, Radio/Hupe im Auto
  const weaponBefore = await page.evaluate(() => window.__webgta.player.combat.getHudState().weaponId);
  await tap(page, '.wg-ctl-btn--weapon', 900);
  await page.waitForFunction((prev) => window.__webgta.player.combat.getHudState().weaponId !== prev, weaponBefore, { timeout: 15000 }).catch(() => {});
  const weaponAfter = await page.evaluate(() => window.__webgta.player.combat.getHudState().weaponId);
  check(`Touch ${tag}: kurzer Tap WAFFE wechselt die Waffe`, 'Touch', weaponAfter !== weaponBefore, { before: weaponBefore, after: weaponAfter });

  await page.evaluate(() => {
    const w = window.__webgta;
    w.player.controller.teleport(-22.5, 0.3, 8.2, Math.PI);
  });
  await sleep(1200);
  const enterCenter = await centerOf(page, '.wg-ctl-btn--action');
  await page.touchscreen.tap(enterCenter.x, enterCenter.y);
  await page.waitForFunction(() => window.__webgta.getState().vehicle.activeId !== null, null, { timeout: 20000 }).catch(() => {});
  await sleep(900);
  const inCar = await page.evaluate(() => ({
    activeId: window.__webgta.getState().vehicle.activeId,
    horn: getComputedStyle(document.querySelector('.wg-audio-horn-btn')).display,
    radio: getComputedStyle(document.querySelector('.wg-audio-radio-btn')).display,
    badge: getComputedStyle(document.querySelector('.wg-audio-radio-badge')).display,
    vehicleHud: !document.querySelector('.wg-vehicle').hidden,
  }));
  check(
    `Touch ${tag}: kurzer Tap EIN/AUS steigt ein; HUPE/Radio/Radio-Badge erscheinen`,
    'Touch',
    inCar.activeId !== null && inCar.horn === 'flex' && inCar.radio === 'flex' && inCar.badge === 'block' && inCar.vehicleHud,
    inCar,
  );

  const layoutCar = await probeLayout(page, 'in-car');
  check(
    `HUD ${tag} im Auto: keine Überlappungen, Radio-Knopf im Bild`,
    'HUD',
    layoutCar.overlaps.length === 0 && layoutCar.outOfView.length === 0,
    { overlaps: layoutCar.overlaps, outOfView: layoutCar.outOfView },
  );
  const radioBtnBox = await page.evaluate(() => {
    const b = document.querySelector('.wg-audio-radio-btn')?.getBoundingClientRect();
    return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null;
  });
  check(
    `Touch ${tag}: Radio-Knopf sichtbar im Viewport`,
    'Touch',
    !!radioBtnBox && radioBtnBox.y >= 0 && radioBtnBox.y + radioBtnBox.h <= viewport.height && radioBtnBox.x + radioBtnBox.w <= viewport.width,
    radioBtnBox,
  );
  await shot(page, driveShot);

  const badgeBefore = await page.evaluate(() => document.querySelector('.wg-audio-radio-badge')?.textContent ?? '');
  await tap(page, '.wg-audio-radio-btn', 700);
  const badgeAfter = await page.evaluate(() => document.querySelector('.wg-audio-radio-badge')?.textContent ?? '');
  check(`Touch ${tag}: Radio-Knopf wechselt den Sender`, 'Touch', badgeAfter !== badgeBefore && badgeAfter.length > 0, { before: badgeBefore, after: badgeAfter });

  // Toast im Auto prüfen
  await page.evaluate(() => window.__webgta.bus.emit('onNotification', { text: 'Erfolg: Erste Fahrt – Testmeldung', tone: 'success', durationMs: 6000 }));
  await sleep(900);
  const layoutToastCar = await probeLayout(page, 'toast-in-car');
  await shot(page, driveShot.replace('.png', '-toast.png'));
  const toastOverlaps = layoutToastCar.overlaps.filter((o) => (o.a.startsWith('toast') || o.b.startsWith('toast')) && !o.a.startsWith('radioBadge') && !o.b.startsWith('radioBadge'));
  check(
    `Toast ${tag} im Auto: lesbar, verdeckt keine HUD-/Touch-Elemente`,
    'Toast',
    toastOverlaps.length === 0 && layoutToastCar.outOfView.length === 0,
    { toastOverlaps, rects: layoutToastCar.rects.filter((r) => r.group === 'toast') },
  );

  // Aussteigen (Knopf im Auto neu bestimmen, Layout kann sich ändern)
  const exitCenter = await centerOf(page, '.wg-ctl-btn--action');
  await page.touchscreen.tap(exitCenter.x, exitCenter.y);
  await page.waitForFunction(() => window.__webgta.getState().vehicle.activeId === null, null, { timeout: 20000 }).catch(() => {});
  await sleep(700);
  const exited = await page.evaluate(() => window.__webgta.getState().vehicle.activeId === null);
  check(`Touch ${tag}: kurzer Tap EIN/AUS steigt wieder aus`, 'Touch', exited, exited);

  // ---------------- 4. Laden (Werkstatt)
  // Die Werkstatt ist seit den begehbaren Gebaeuden ein Innenraum mit Theke.
  await page.evaluate(() => {
    const w = window.__webgta;
    w.player.controller.teleport(-234, 0.3, 196, 0);
    w.interiors.enter('workshop');
  });
  await page
    .waitForFunction(() => window.__webgta.interiors.isInside === true, null, { timeout: 15000 })
    .catch(() => {});
  await sleep(1200);
  const workshopInside = await page.evaluate(() => ({ inside: window.__webgta.interiors.isInside === true }));
  check(`Laden ${tag}: Werkstatt-Innenraum betretbar`, 'Läden', workshopInside.inside, workshopInside);
  const layoutShopHint = await probeLayout(page, 'shop-hint');
  await shot(page, shopShot.replace('.png', '-hinweis.png'));
  await page.evaluate(() => window.__webgta.shops.openShop('workshop'));
  await sleep(900);
  const shopPanel = await page.evaluate(() => {
    // Werkstatt nutzt ein eigenes Panel (.wg-workshop), das ebenfalls .wg-shop-panel trägt.
    const el = Array.from(document.querySelectorAll('.wg-shop-panel')).find((node) => !node.hidden);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const btns = Array.from(el.querySelectorAll('button')).map((b) => {
      const br = b.getBoundingClientRect();
      return { text: (b.textContent || '').trim().slice(0, 22), cls: b.className, w: Math.round(br.width), h: Math.round(br.height), y: Math.round(br.y), bottom: Math.round(br.bottom) };
    }).filter((b) => b.w > 0 && b.h > 0);
    return {
      x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
      top: Math.round(r.top), bottom: Math.round(r.bottom),
      scrollH: el.scrollHeight, clientH: el.clientHeight, scrollW: el.scrollWidth, clientW: el.clientWidth,
      inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
      btns,
      small: btns.filter((b) => b.h < 44).map((b) => `${b.text}(${b.w}x${b.h})`),
    };
  });
  check(
    `Laden ${tag}: Panel passt auf den Schirm, Buttons groß, schließbar`,
    'Läden',
    !!shopPanel &&
      shopPanel.inView &&
      shopPanel.small.length === 0 &&
      shopPanel.scrollH <= shopPanel.clientH + 1 &&
      shopPanel.scrollW <= shopPanel.clientW + 1,
    shopPanel,
  );
  const layoutShop = await probeLayout(page, 'shop-panel');
  check(
    `Laden ${tag}: Panel überlappt keine Touch-Knöpfe/HUD`,
    'Läden',
    layoutShop.overlaps.filter((o) => (o.a === 'shopPanel' || o.b === 'shopPanel') && !o.a.startsWith('toast') && !o.b.startsWith('toast')).length === 0,
    layoutShop.overlaps,
  );
  await shot(page, shopShot);
  if (shopPanel) {
    await tap(page, '.wg-shop-panel:not([hidden]) .wg-shop-close', 500);
    const closed = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.wg-shop-panel')).every((node) => node.hidden === true),
    );
    check(`Laden ${tag}: „Schließen“ schließt das Panel`, 'Läden', closed, closed);
  }
  await page.evaluate(() => window.__webgta.interiors.forceLeave());
  await sleep(700);

  // ---------------- 5. Taxi-Job
  await page.evaluate(() => {
    const w = window.__webgta;
    w.shops.closePanel();
    w.player.controller.teleport(-234, 0.3, -356, 0);
  });
  await page.waitForFunction(() => {
    const el = document.querySelector('.wg-extra-hint');
    return !!el && !el.hidden && el.getBoundingClientRect().height > 0 && /Nachtfahrt|Taxi/i.test(el.textContent || '');
  }, null, { timeout: 15000 }).catch(() => {});
  const taxiHint = await page.evaluate(() => {
    const el = document.querySelector('.wg-extra-hint');
    if (!el || el.hidden) return null;
    const r = el.getBoundingClientRect();
    return { text: el.textContent, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  });
  await shot(page, taxiShot.replace('.png', '-hinweis.png'));
  if (taxiHint) await tap(page, '.wg-extra-hint', 1500);
  const taxiState = await page.evaluate(() => {
    const w = window.__webgta;
    const job = w.extras.getDebugState ? w.extras.getDebugState() : null;
    const el = document.querySelector('.wg-extra-job');
    const r = el && !el.hidden ? el.getBoundingClientRect() : null;
    return {
      job: job,
      panel: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), text: el.textContent } : null,
      vehicle: w.getState().vehicle.activeId,
    };
  });
  check(
    `Taxi-Job ${tag}: Hinweis sichtbar und antippbar, Job-Panel erscheint`,
    'Extras',
    !!taxiHint && taxiHint.h >= 40 && !!taxiState.panel,
    { taxiHint, taxiState },
  );
  if (taxiState.panel) {
    const layoutTaxi = await probeLayout(page, 'taxi-job');
    await shot(page, taxiShot);
    const jobOverlaps = layoutTaxi.overlaps.filter((o) => (o.a === 'extraJob' || o.b === 'extraJob') && !/^(toast|radioBadge)/.test(o.a) && !/^(toast|radioBadge)/.test(o.b));
    check(
      `Taxi-Job ${tag}: Job-Panel überlappt nichts`,
      'Extras',
      jobOverlaps.length === 0 && layoutTaxi.outOfView.length === 0,
      { jobOverlaps, outOfView: layoutTaxi.outOfView, panel: taxiState.panel },
    );
  }
  // Job beenden: aus Missions-/Job-Zustand zurück auf freie Fahrt
  await page.evaluate(() => {
    const w = window.__webgta;
    w.missions.cancelMission();
    if (w.vehicles.active) w.vehicles.exitVehicle();
    w.extras.resetJob();
    w.player.controller.teleport(-24, 0.3, 10, Math.PI);
  });
  await sleep(900);

  // ---------------- 6. Mission per EIN/AUS-Tap starten
  await page.evaluate(() => {
    const w = window.__webgta;
    const start = w.missions.getDebugState().starts.delivery;
    w.player.controller.teleport(start.x + 2.5, 0.3, start.z + 2.5, 0);
  });
  await sleep(1500);
  // Missions-Hinweis: der E-Hinweis liegt im HUD/Extras; wenn sichtbar antippen, sonst EIN/AUS.
  const missionHint = await page.evaluate(() => {
    const cands = ['.wg-extra-hint', '.wg-shop-hint', '.wg-mission-hint'];
    for (const s of cands) {
      const el = document.querySelector(s);
      if (el && !el.hidden && /Mission|Nachtkurier|starten/i.test(el.textContent || '')) {
        const r = el.getBoundingClientRect();
        return { sel: s, text: el.textContent, h: Math.round(r.height) };
      }
    }
    return null;
  });
  const layoutMissionHint = await probeLayout(page, 'mission-hint');
  if (missionHint) await tap(page, missionHint.sel, 1500);
  else {
    const c = await centerOf(page, '.wg-ctl-btn--action');
    await page.touchscreen.tap(c.x, c.y);
    await sleep(1500);
  }
  await page.waitForFunction(() => window.__webgta.missions.getDebugState().activeId !== null, null, { timeout: 15000 }).catch(() => {});
  await sleep(700);
  const missionState = await page.evaluate(() => {
    const w = window.__webgta;
    const m = w.missions.getDebugState();
    const el = document.querySelector('.wg-mission');
    const r = el && !el.hidden ? el.getBoundingClientRect() : null;
    return { activeId: m.activeId, statuses: m.statuses, hudHidden: el?.hidden, hud: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), text: el.textContent.slice(0, 80) } : null };
  });
  const layoutMission = await probeLayout(page, 'mission-active');
  await shot(page, missionShot);
  const missionOverlaps = layoutMission.overlaps.filter((o) => o.a === 'mission' || o.b === 'mission');
  check(
    `Mission ${tag}: per Tap startbar, Missions-Panel lesbar ohne Überlappung`,
    'Mission',
    missionState.activeId !== null && missionState.hudHidden === false && missionOverlaps.length === 0 && layoutMission.outOfView.length === 0,
    { missionState, missionOverlaps, outOfView: layoutMission.outOfView },
  );
  // Mission-Start-Toast + Erfolgstext: kein doppelter Toast
  const toastTexts = await page.evaluate(() => Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent));
  const dupToasts = toastTexts.filter((t, i) => toastTexts.indexOf(t) !== i);
  check(`Erfolgs-/Start-Toasts ${tag}: keine doppelten Meldungen`, 'Toast', dupToasts.length === 0, { toastTexts });

  // Zurück in freie Fahrt
  await page.evaluate(() => {
    const w = window.__webgta;
    w.missions.cancelMission();
    if (w.missions.vehicles.active) w.missions.vehicles.exitVehicle();
    if (w.vehicles.active) w.vehicles.exitVehicle();
    w.player.controller.teleport(-24, 0.3, 10, Math.PI);
  });
  await sleep(900);

  // ---------------- 7. Pausenmenü
  await tap(page, '.wg-pause-btn', 900);
  const pauseProbe = await page.evaluate(() => {
    const menu = document.querySelector('.wg-menu--pause');
    const panel = menu?.querySelector('.wg-menu-panel--pause');
    if (!menu || !panel) return null;
    const pr = panel.getBoundingClientRect();
    const btnInfo = (b) => {
      const r = b.getBoundingClientRect();
      return { text: (b.textContent || '').trim().slice(0, 22), w: Math.round(r.width), h: Math.round(r.height), inView: r.left >= -1 && r.right <= innerWidth + 1, y: Math.round(r.y) };
    };
    const buttons = Array.from(panel.querySelectorAll('button')).filter((b) => b.offsetParent !== null).map(btnInfo);
    const tabs = Array.from(panel.querySelectorAll('[data-wg-tab]')).map((b) => ({ tab: b.dataset.wgTab, active: b.classList.contains('is-active'), h: Math.round(b.getBoundingClientRect().height) }));
    const scrollable = Array.from(panel.querySelectorAll('*')).filter((el) => {
      const cs = getComputedStyle(el);
      return (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1;
    }).map((el) => el.className || el.tagName);
    return {
      vp: { w: innerWidth, h: innerHeight },
      panel: { x: Math.round(pr.x), y: Math.round(pr.y), w: Math.round(pr.width), h: Math.round(pr.height), scrollH: panel.scrollHeight, clientH: panel.clientHeight, scrollW: panel.scrollWidth, clientW: panel.clientWidth },
      menu: { scrollW: menu.scrollWidth, clientW: menu.clientWidth, scrollH: menu.scrollHeight, clientH: menu.clientHeight },
      doc: { scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth },
      buttons,
      small: buttons.filter((b) => b.h < 40 || !b.inView).map((b) => `${b.text}(${b.w}x${b.h})`),
      tabs,
      tabsOk: tabs.length === 5 && tabs.every((t) => t.h >= 36) && tabs.some((t) => t.active),
      scrollable,
    };
  });
  check(
    `Pausenmenü ${tag}: kein waagerechter Überlauf, Inhalt scrollbar`,
    'Pause',
    !!pauseProbe &&
      pauseProbe.panel.scrollW <= pauseProbe.panel.clientW + 1 &&
      pauseProbe.menu.scrollW <= pauseProbe.menu.clientW + 1 &&
      pauseProbe.doc.scrollW <= pauseProbe.doc.clientW + 1 &&
      pauseProbe.tabsOk &&
      (pauseProbe.scrollable.length > 0 || pauseProbe.panel.scrollH > pauseProbe.panel.clientH),
    pauseProbe,
  );
  check(
    `Pausenmenü ${tag}: alle Knöpfe im Bild und antippbar`,
    'Pause',
    !!pauseProbe && pauseProbe.small.length === 0 && pauseProbe.buttons.length >= 8,
    { small: pauseProbe?.small, count: pauseProbe?.buttons.length },
  );
  await shot(page, pauseShot);

  // Einstellungen-Tab: Zielhilfe-Toggle
  await page.evaluate(() => document.querySelector('.wg-menu--pause [data-wg-tab="settings"]')?.click());
  await sleep(350);
  const aimBefore = await page.evaluate(() => document.querySelector('.wg-menu--pause [data-wg-aimassist]')?.getAttribute('aria-checked'));
  await tap(page, '.wg-menu--pause [data-wg-aimassist]', 400);
  const aimAfter = await page.evaluate(() => document.querySelector('.wg-menu--pause [data-wg-aimassist]')?.getAttribute('aria-checked'));
  check(`Pausenmenü ${tag}: Zielhilfe-Toggle schaltet um`, 'Pause', aimBefore !== aimAfter, { aimBefore, aimAfter });
  await tap(page, '.wg-menu--pause [data-wg-aimassist]', 300);

  // Statistiken-Tab: Erfolge/Statistik vorhanden und bis unten scrollbar
  await page.evaluate(() => document.querySelector('.wg-menu--pause [data-wg-tab="stats"]')?.click());
  await sleep(350);
  await page.evaluate(() => { const panel = document.querySelector('.wg-menu-panel--pause'); if (panel) panel.scrollTop = panel.scrollHeight; window.scrollTo(0, 0); });
  await sleep(150);
  const achScroll = await page.evaluate(() => {
    const panel = document.querySelector('.wg-menu-panel--pause');
    const career = panel.querySelector('[data-wg-career]');
    if (!panel || !career) return null;
    const allItems = career.querySelectorAll('.wg-career-item');
    const items = allItems.length;
    const pr = panel.getBoundingClientRect();
    const last = allItems[allItems.length - 1]?.getBoundingClientRect();
    return { lastVisible: !!last && last.bottom <= pr.bottom + 1 && last.top >= pr.top - 1, lastRight: last ? Math.round(last.right) : null, panelRight: Math.round(pr.right), items, right: Math.round(career.getBoundingClientRect().right) };
  });
  check(`Pausenmenü ${tag}: Statistiken/Erfolge vorhanden und bis zum Ende scrollbar`, 'Pause', !!achScroll && achScroll.items > 0 && achScroll.lastVisible && achScroll.lastRight <= viewport.width && achScroll.right <= viewport.width, achScroll);
  await shot(page, pauseShot.replace('.png', '-erfolge.png'));
  await page.evaluate(() => {
    const panel = document.querySelector('.wg-menu-panel--pause');
    if (panel) panel.scrollTop = 0;
  });

  // Speichern/Laden-Tab: Neustart-Dialog -> Ja -> zurück im Spiel
  await page.evaluate(() => document.querySelector('.wg-menu--pause [data-wg-tab="save"]')?.click());
  await sleep(350);
  await tap(page, '.wg-pause-restart', 400);
  await page.evaluate(() => {
    const c = document.querySelector('.wg-menu--pause .wg-confirm');
    const panel = document.querySelector('.wg-menu-panel--pause');
    if (c && panel) panel.scrollTop = panel.scrollHeight;
    window.scrollTo(0, 0);
  });
  await sleep(150);
  const confirmVisible = await page.evaluate(() => document.querySelector('.wg-menu--pause .wg-confirm')?.hidden === false);
  await shot(page, pauseShot.replace('.png', '-neustart.png'));
  const confirmProbe = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('.wg-menu--pause .wg-confirm button')).map((b) => {
      const r = b.getBoundingClientRect();
      return { text: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight };
    });
    const panel = document.querySelector('.wg-menu-panel--pause');
    return { btns, scrollW: panel.scrollWidth, clientW: panel.clientWidth };
  });
  check(
    `Pausenmenü ${tag}: Neustart-Dialog antippbar ohne Überlauf`,
    'Pause',
    confirmVisible && confirmProbe.btns.length === 2 && confirmProbe.btns.every((b) => b.h >= 36 && b.inView) && confirmProbe.scrollW <= confirmProbe.clientW + 1,
    confirmProbe,
  );
  await tap(page, '.wg-menu--pause .wg-confirm-yes', 1200);
  const afterRestart = await page.evaluate(() => ({
    playing: window.__webgta.ui.isPlaying,
    pauseHidden: document.querySelector('.wg-menu--pause')?.hidden,
    vehicle: window.__webgta.getState().vehicle.activeId,
    cash: window.__webgta.player.controller.getStats().cash,
  }));
  check(
    `Pausenmenü ${tag}: „Ja, neu starten“ führt zurück ins Spiel`,
    'Pause',
    afterRestart.playing === true && afterRestart.pauseHidden === true && afterRestart.cash === 300,
    afterRestart,
  );

  // „Weiter“: Pause öffnen und weiter
  await tap(page, '.wg-pause-btn', 700);
  await tap(page, '.wg-menu--pause .wg-pause-resume', 700);
  const resumed = await page.evaluate(() => window.__webgta.ui.isPlaying === true && document.querySelector('.wg-menu--pause')?.hidden === true);
  check(`Pausenmenü ${tag}: „Weiter“ führt zurück ins Spiel`, 'Pause', resumed, resumed);

  // ---------------- 8. Konsole / Performance (Low)
  const perfLow = await page.evaluate(() => {
    const s = window.__webgta.perf.snapshot();
    return { fps: s.fps, avgFrameMs: s.avgFrameMs, drawCalls: s.drawCalls, triangles: s.triangles, heap: s.heapUsedMB ?? s.memory?.usedJSHeapSizeMB ?? null, preset: window.__webgta.getState().preset };
  });
  const stateLow = await page.evaluate(() => {
    const st = window.__webgta.getState();
    return { preset: st.preset, drawCalls: st.drawCalls, triangles: st.triangles, fps: st.fps, textures: st.textures, chunks: st.world?.chunksLoaded ?? st.world?.chunks ?? null };
  });
  check(`Performance ${tag} (Low): Werte plausibel`, 'Performance', stateLow.drawCalls > 0 && stateLow.triangles > 0 && stateLow.triangles < 1_500_000, { perfLow, stateLow });

  check(
    `Konsole ${tag}: keine JS-/Netzwerkfehler`,
    'Fehler',
    realConsoleErrors(logs).length === 0 && logs.pageErrors.length === 0 && realFailedRequests(logs).length === 0 && logs.httpErrors.length === 0,
    { consoleErrors: realConsoleErrors(logs).slice(0, 5), pageErrors: logs.pageErrors.slice(0, 5), failed: realFailedRequests(logs).slice(0, 5), http: logs.httpErrors.slice(0, 5) },
  );

  await ctx.close();
}

async function runPresetCheck(browser) {
  // Medium/High: nur Laden/Spielen + Konsole + Performance (Low läuft in den Handy-Läufen).
  for (const preset of ['medium', 'high']) {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    await ctx.addInitScript((p) => {
      try {
        localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: p }));
      } catch {
        // ignorieren
      }
    }, preset);
    await ctx.route(/\.(webp|jpg|jpeg|png|hdr|exr)$/i, (route) => route.abort());
    const page = await ctx.newPage();
    const logs = attachLogs(page);
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.evaluate(() => localStorage.clear());
    await page.evaluate((p) => localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: p })), preset);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
    await waitReady(page, 300000);
    const startPreset = await page.evaluate(() => window.__webgta.getState().preset);
    await page.evaluate(() => document.querySelector('.wg-start-new')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await page.waitForFunction(() => window.__webgta.ui.isPlaying === true, null, { timeout: 30000 });
    await sleep(4000);
    const state = await page.evaluate(() => {
      const st = window.__webgta.getState();
      const p = window.__webgta.perf.snapshot();
      return { preset: st.preset, drawCalls: st.drawCalls, triangles: st.triangles, textures: st.textures, perf: { fps: p.fps, avgFrameMs: p.avgFrameMs, drawCalls: p.drawCalls, triangles: p.triangles } };
    });
    check(`Preset ${preset}: startet mit ${preset}, Werte plausibel`, 'Performance', startPreset === preset && state.preset === preset && state.triangles >= 0, state);
    check(
      `Preset ${preset}: keine JS-Fehler`,
      'Fehler',
      realConsoleErrors(logs).length === 0 && logs.pageErrors.length === 0,
      { consoleErrors: realConsoleErrors(logs).slice(0, 5), pageErrors: logs.pageErrors.slice(0, 5) },
    );
    await ctx.close();
  }
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  let error = null;
  try {
    await runOrientation(browser, { width: 390, height: 844 }, {
      tag: 'Hochformat 390x844',
      startShot: '50-handy-hoch-start.png',
      playShot: '51-handy-hoch-spiel.png',
      driveShot: '52-handy-hoch-auto.png',
      pauseShot: '53-handy-hoch-pause.png',
      shopShot: '54-handy-hoch-laden.png',
      taxiShot: '55-handy-hoch-taxi.png',
      missionShot: '56-handy-hoch-mission.png',
    });
    await runOrientation(browser, { width: 844, height: 390 }, {
      tag: 'Querformat 844x390',
      startShot: '60-handy-quer-start.png',
      playShot: '61-handy-quer-spiel.png',
      driveShot: '62-handy-quer-auto.png',
      pauseShot: '63-handy-quer-pause.png',
      shopShot: '64-handy-quer-laden.png',
      taxiShot: '65-handy-quer-taxi.png',
      missionShot: '66-handy-quer-mission.png',
    });
    await runPresetCheck(browser);
  } catch (e) {
    error = String(e?.stack ?? e);
    console.error('Test abgebrochen:', error);
    checks.push({ id: 'Abbruch', area: 'Harness', status: 'fail', detail: String(e?.message ?? e).slice(0, 500) });
  } finally {
    await browser.close();
  }
  const summary = {
    at: new Date().toISOString(),
    url: BASE_URL,
    checks,
    passed: checks.filter((c) => c.status === 'pass').length,
    failed: checks.filter((c) => c.status === 'fail').length,
    error,
  };
  fs.writeFileSync(RESULT_FILE, JSON.stringify(summary, null, 2));
  console.log(`\nErgebnis: ${summary.passed} bestanden, ${summary.failed} fehlgeschlagen.`);
  process.exitCode = summary.failed > 0 || error ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
