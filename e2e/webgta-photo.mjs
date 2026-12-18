#!/usr/bin/env node
/**
 * Handy-/Touch-Test für Fotomodus und Geheimcodes in Web GTA.
 * Prüft 390x844 (Hochformat) und 844x390 (Querformat):
 *  - Kamera-Knopf im HUD (sichtbar, >=44 px, frei, antippbar)
 *  - Fotomodus: HUD/Touch/Fadenkreuz aus, Hinweis lesbar, „Beenden“ antippbar
 *  - Ein-Finger-Wischen dreht die Kamera, Zwei-Finger-Pinch zoomt
 *  - „Beenden“ schließt, HUD und Joystick sind zurück, Spiel läuft weiter
 *  - kein Konflikt mit laufender Mission (Timer steht) und Pause
 * Am PC (1280x720): Geheimcode tippen, P in REPARATUR öffnet keine Pause,
 * F10/ESC-Fotomodus.
 *
 * Screenshots: e2e/screenshots/pm-*.png, Ergebnis: e2e/results/photo-last-run.json.
 * Bild-Assets (.webp/.jpg/.png/.hdr/.exr) werden blockiert, damit der
 * Software-Renderer (SwiftShader, ~2 fps) der VM schnell genug lädt.
 *
 * Aufruf:
 *   node e2e/webgta-photo.mjs
 *   WEBGTA_URL=http://localhost:3005/web-gta.html node e2e/webgta-photo.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.WEBGTA_URL ?? 'http://localhost:3005/web-gta.html';
const OUT_DIR = path.resolve(__dirname, process.env.WEBGTA_OUT ?? 'screenshots');
const RESULT_FILE = path.resolve(__dirname, 'results', 'photo-last-run.json');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, area, ok, detail) {
  checks.push({ id, area, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 320) : ''}`);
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
  // Vite optimiert Abhaengigkeiten beim ersten Laden nach Code-Aenderungen neu und laedt
  // die Seite dann neu; abgebrochene Modul-Requests (ERR_ABORTED) sind dabei normal.
  return logs.failedRequests.filter(
    (m) => !BLOCKED_ASSET_RE.test(m) && !/\/assets\/webgta\/[^ ]*\(net::ERR_ABORTED\)/.test(m) && !/\(net::ERR_ABORTED\)$/.test(m),
  );
}

async function centerOf(page, selector) {
  for (let i = 0; i < 24; i += 1) {
    const p = await page.evaluate((s) => {
      const el = document.querySelector(s);
      const b = el?.getBoundingClientRect();
      if (!b || b.width === 0 || b.height === 0) return null;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }, selector);
    if (p) return p;
    await sleep(250);
  }
  return null;
}

async function tap(page, selector, waitMs = 700) {
  const p = await centerOf(page, selector);
  if (!p) throw new Error(`Element nicht sichtbar: ${selector}`);
  await page.touchscreen.tap(p.x, p.y);
  await sleep(waitMs);
  return p;
}

async function touchDrag(cdp, x0, y0, x1, y1, steps = 8, id = 1) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id }] });
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, id }],
    });
    await sleep(30);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function touchPinch(cdp, cx, cy, fromGap, toGap, steps = 8) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: cx - fromGap / 2, y: cy, id: 1 },
      { x: cx + fromGap / 2, y: cy, id: 2 },
    ],
  });
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const gap = fromGap + (toGap - fromGap) * t;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: cx - gap / 2, y: cy, id: 1 },
        { x: cx + gap / 2, y: cy, id: 2 },
      ],
    });
    await sleep(30);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** HUD-Rechtecke inkl. Kamera-Knopf, Überlappungen und Trefferpunkt prüfen. */
async function probeHudLayout(page, stage) {
  return page.evaluate((stageName) => {
    const vp = { w: innerWidth, h: innerHeight };
    const groups = [
      ['pause', '.wg-pause-btn'],
      ['help', '.wg-help-btn'],
      ['photoBtn', '.wg-photo-btn'],
      ['tutorial', '.wg-tutorial'],
      ['mission', '.wg-mission'],
      ['status', '.wg-hud__topright'],
      ['minimap', '.wg-minimap'],
      ['vehicle', '.wg-vehicle'],
      ['stick', '.wg-ctl__stick'],
      ['extraHint', '.wg-extra-hint'],
      ['extraJob', '.wg-extra-job'],
      ['packages', '.wg-extra-packages'],
      ['horn', '.wg-audio-horn-btn'],
      ['radioBtn', '.wg-audio-radio-btn'],
      ['radioBadge', '.wg-audio-radio-badge'],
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
      document.querySelectorAll(sel).forEach((el, i) => add(i ? `${group}#${i}` : group, el, group));
    }
    document.querySelectorAll('.wg-ctl-btn').forEach((b) => add(`btn:${b.dataset.touchId}`, b, 'touchBtn'));

    const overlaps = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        if (a.opacity === 0 || b.opacity === 0) continue;
        const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ix > 1 && iy > 1) overlaps.push({ a: a.id, b: b.id, ix: +ix.toFixed(1), iy: +iy.toFixed(1) });
      }
    }
    const outOfView = rects
      .filter((r) => r.x < -0.5 || r.y < -0.5 || r.x + r.w > vp.w + 0.5 || r.y + r.h > vp.h + 0.5)
      .map((r) => ({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h }));

    const photoEl = document.querySelector('.wg-photo-btn');
    let photoHit = null;
    if (photoEl) {
      const b = photoEl.getBoundingClientRect();
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      photoHit = {
        tag: hit?.tagName ?? null,
        cls: hit?.className ?? null,
        isPhoto: !!hit && (hit === photoEl || photoEl.contains(hit)),
        x: +cx.toFixed(1),
        y: +cy.toFixed(1),
      };
    }
    return { stage: stageName, vp, rects, overlaps, outOfView, photoHit };
  }, stage);
}

async function probePhotoUi(page) {
  return page.evaluate(() => {
    const w = window.__webgta;
    const hint = document.querySelector('.wg-photo-hint');
    const exit = document.querySelector('.wg-photo-exit');
    const hintText = hint?.querySelector('span');
    const vis = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        display: cs.display,
        visibility: cs.visibility,
        hidden: !!el.hidden,
        x: +r.x.toFixed(1),
        y: +r.y.toFixed(1),
        w: +r.width.toFixed(1),
        h: +r.height.toFixed(1),
        fontSize: cs.fontSize,
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        text: (el.textContent || '').trim(),
      };
    };
    let exitHit = null;
    if (exit) {
      const b = exit.getBoundingClientRect();
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      exitHit = { tag: hit?.tagName ?? null, cls: hit?.className ?? null, isExit: !!hit && (hit === exit || exit.contains(hit)) };
    }
    return {
      active: w.photoMode.isActive(),
      appClass: document.getElementById('webgta-app')?.classList.contains('wg-photo-mode') === true,
      uiRootDisplay: getComputedStyle(document.querySelector('.wg-ui-root')).display,
      hudVisibleAttr: document.querySelector('.wg-hud')?.getAttribute('data-visible'),
      hudDisplay: getComputedStyle(document.querySelector('.wg-hud')).display,
      touchDisplay: getComputedStyle(document.querySelector('.wg-ctl')).display,
      touchVisibleAttr: document.querySelector('.wg-ctl')?.getAttribute('data-visible'),
      crosshairDisplay: getComputedStyle(document.querySelector('.wg-crosshair')).display,
      hint: vis(hint),
      hintText: vis(hintText),
      exit: vis(exit),
      exitHit,
      vp: { w: innerWidth, h: innerHeight },
    };
  });
}

async function cameraState(page) {
  return page.evaluate(() => {
    const w = window.__webgta;
    const cam = w.renderer.camera;
    const p = w.player.controller.position;
    const focusY = p.y + 1.4;
    const dist = Math.hypot(cam.position.x - p.x, cam.position.y - focusY, cam.position.z - p.z);
    return {
      pos: [cam.position.x, cam.position.y, cam.position.z],
      quat: [cam.quaternion.x, cam.quaternion.y, cam.quaternion.z, cam.quaternion.w],
      fov: cam.fov,
      dist: +dist.toFixed(3),
      player: [p.x, p.y, p.z],
    };
  });
}

function vecDiff(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

async function runOrientation(browser, viewport, opts) {
  const { tag, prefix } = opts;
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await prepareContext(ctx);
  const page = await ctx.newPage();
  const logs = attachLogs(page);
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await waitReady(page);

  await tap(page, '.wg-start-new', 1600);
  await page.waitForFunction(() => window.__webgta.ui.isPlaying === true, null, { timeout: 30000 });
  await sleep(700);
  // Tutorial schließen, damit das Layout frei ist.
  const tutClose = await centerOf(page, '.wg-tutorial__close');
  if (tutClose) {
    await page.touchscreen.tap(tutClose.x, tutClose.y);
    await sleep(400);
  }
  await shot(page, `pm-${prefix}-hud.png`);

  // ---------------- 1. Kamera-Knopf im HUD
  const layout = await probeHudLayout(page, 'hud');
  const photoRect = layout.rects.find((r) => r.group === 'photoBtn');
  const photoOverlaps = layout.overlaps.filter((o) => o.a === 'photoBtn' || o.b === 'photoBtn');
  check(
    `Kamera-Knopf ${tag}: sichtbar, >=44 px, frei, antippbar`,
    'Fotomodus',
    !!photoRect &&
      photoRect.w >= 44 &&
      photoRect.h >= 44 &&
      layout.photoHit?.isPhoto === true &&
      photoOverlaps.length === 0 &&
      layout.outOfView.every((r) => r.id !== 'photoBtn'),
    { photoRect, photoHit: layout.photoHit, photoOverlaps },
  );
  const otherOverlaps = layout.overlaps.filter((o) => o.a !== 'photoBtn' && o.b !== 'photoBtn');
  check(
    `HUD ${tag}: keine Überlappung der HUD-/Touch-Elemente`,
    'Layout',
    otherOverlaps.length === 0 && layout.outOfView.length === 0,
    { otherOverlaps, outOfView: layout.outOfView },
  );

  // ---------------- 2. Fotomodus starten
  await tap(page, '.wg-photo-btn', 800);
  const ui = await probePhotoUi(page);
  const hintInView =
    !!ui.hint &&
    ui.hint.display !== 'none' &&
    ui.hint.visibility !== 'hidden' &&
    !ui.hint.hidden &&
    ui.hint.x >= 0 &&
    ui.hint.y >= 0 &&
    ui.hint.x + ui.hint.w <= ui.vp.w + 0.5 &&
    ui.hint.y + ui.hint.h <= ui.vp.h + 0.5;
  const hintReadable =
    !!ui.hintText &&
    parseFloat(ui.hintText.fontSize) >= 11 &&
    ui.hintText.w > 40 &&
    ui.hintText.h > 8 &&
    ui.hintText.text.length >= 10 &&
    /drehen/i.test(ui.hintText.text) &&
    /Finger|zoomen/i.test(ui.hintText.text);
  check(
    `Fotomodus ${tag}: startet per Tap, HUD/Touch/Fadenkreuz aus, Hinweis lesbar`,
    'Fotomodus',
    ui.active === true &&
      ui.appClass === true &&
      ui.uiRootDisplay === 'none' &&
      ui.hudDisplay === 'none' &&
      ui.touchDisplay === 'none' &&
      ui.crosshairDisplay === 'none' &&
      hintInView &&
      hintReadable,
    {
      active: ui.active,
      uiRootDisplay: ui.uiRootDisplay,
      hudDisplay: ui.hudDisplay,
      touchDisplay: ui.touchDisplay,
      crosshairDisplay: ui.crosshairDisplay,
      hint: ui.hint,
      hintText: ui.hintText,
    },
  );
  check(
    `Fotomodus ${tag}: „Beenden“ sichtbar, >=44 px hoch und antippbar`,
    'Fotomodus',
    !!ui.exit &&
      ui.exit.display !== 'none' &&
      !ui.exit.hidden &&
      ui.exit.h >= 44 &&
      ui.exit.x >= 0 &&
      ui.exit.x + ui.exit.w <= ui.vp.w + 0.5 &&
      ui.exit.y >= 0 &&
      ui.exit.y + ui.exit.h <= ui.vp.h + 0.5 &&
      ui.exitHit?.isExit === true,
    { exit: ui.exit, exitHit: ui.exitHit },
  );
  await shot(page, `pm-${prefix}-photo.png`);

  const cdp = await ctx.newCDPSession(page);

  // ---------------- 3. Ein-Finger-Wischen dreht die Kamera
  const cam0 = await cameraState(page);
  const cx = viewport.width / 2;
  const cy = viewport.height / 2;
  await touchDrag(cdp, cx - 60, cy, cx + 80, cy + 20, 10, 1);
  await sleep(1400);
  const cam1 = await cameraState(page);
  const rotChanged = vecDiff(cam0.pos, cam1.pos) > 0.15 || Math.abs(cam1.quat[1] - cam0.quat[1]) > 0.02;
  check(
    `Fotomodus ${tag}: Ein-Finger-Wischen dreht die Kamera`,
    'Gesten',
    rotChanged,
    { before: cam0.pos.map((v) => +v.toFixed(2)), after: cam1.pos.map((v) => +v.toFixed(2)), dist: +vecDiff(cam0.pos, cam1.pos).toFixed(3) },
  );

  // ---------------- 4. Pinch zoomt (erst heraus, dann hinein)
  const pinchInBefore = await cameraState(page);
  await touchPinch(cdp, cx, cy, 240, 60, 10);
  await sleep(1400);
  const pinchInAfter = await cameraState(page);
  const zoomedOut = pinchInAfter.dist > pinchInBefore.dist * 1.08;
  await shot(page, `pm-${prefix}-pinch-out.png`);
  await touchPinch(cdp, cx, cy, 60, 240, 10);
  await sleep(1400);
  const pinchOutAfter = await cameraState(page);
  const zoomedIn = pinchOutAfter.dist < pinchInAfter.dist * 0.92;
  check(
    `Fotomodus ${tag}: Zwei-Finger-Pinch zoomt (raus und rein)`,
    'Gesten',
    zoomedOut && zoomedIn,
    {
      distances: [pinchInBefore.dist, pinchInAfter.dist, pinchOutAfter.dist],
      zoomedOut,
      zoomedIn,
    },
  );

  // ---------------- 5. Pause-Konflikt: Foto-Taste im Pausenmenü blockiert
  const pauseBlocked = await page.evaluate(() => {
    const w = window.__webgta;
    w.photoMode.exit();
    document.querySelector('.wg-pause-btn')?.click();
    const paused = !w.ui.isPlaying && w.ui.menus.isPauseOpen();
    // Während Pause darf der Fotomodus nicht starten (auch nicht über den Knopf).
    const btn = document.querySelector('.wg-photo-btn');
    btn?.click();
    const activeDuringPause = w.photoMode.isActive();
    return { paused, activeDuringPause };
  });
  await sleep(600);
  check(
    `Fotomodus ${tag}: startet nicht aus der Pause`,
    'Pause',
    pauseBlocked.paused === true && pauseBlocked.activeDuringPause === false,
    pauseBlocked,
  );
  // Pause wieder schließen („Weiter“).
  const resumeBtn = await centerOf(page, '.wg-pause-resume');
  if (resumeBtn) {
    await page.touchscreen.tap(resumeBtn.x, resumeBtn.y);
    await sleep(700);
  }
  const afterResume = await page.evaluate(() => ({
    playing: window.__webgta.ui.isPlaying,
    pauseHidden: document.querySelector('.wg-menu--pause')?.hidden,
    photoActive: window.__webgta.photoMode.isActive(),
  }));
  check(
    `Fotomodus ${tag}: nach „Weiter“ spielbereit, Fotomodus weiter aus`,
    'Pause',
    afterResume.playing === true && afterResume.pauseHidden === true && afterResume.photoActive === false,
    afterResume,
  );

  // ---------------- 6. Mission + Timer steht im Fotomodus
  await page.evaluate(() => {
    const w = window.__webgta;
    w.missions.cancelMission();
    if (w.missions.vehicles.active) w.missions.vehicles.exitVehicle();
    if (w.vehicles.active) w.vehicles.exitVehicle();
    w.player.controller.teleport(-24, 0.3, 10, Math.PI);
    w.missions.startMission('delivery');
  });
  await sleep(1200);
  const missionStart = await page.evaluate(() => {
    const m = window.__webgta.missions.getDebugState();
    return { activeId: m.activeId, timeLeft: m.timeLeftSec };
  });
  await tap(page, '.wg-photo-btn', 800);
  const timerA = await page.evaluate(() => window.__webgta.missions.getDebugState());
  await sleep(2600);
  const timerB = await page.evaluate(() => {
    const w = window.__webgta;
    const m = w.missions.getDebugState();
    const el = document.querySelector('.wg-mission');
    return {
      timeLeft: m.timeLeftSec,
      activeId: m.activeId,
      missionHudRects: el ? el.getClientRects().length : -1,
      hudDisplay: getComputedStyle(document.querySelector('.wg-ui-root')).display,
    };
  });
  await shot(page, `pm-${prefix}-photo-mission.png`);
  const timerStood = missionStart.activeId === 'delivery' && Math.abs(timerB.timeLeft - timerA.timeLeftSec) <= 0.05;
  check(
    `Fotomodus ${tag}: Missions-Timer steht im Fotomodus`,
    'Mission',
    timerStood && timerB.missionHudRects === 0,
    { missionStart, timerA: timerA.timeLeftSec, timerB },
  );

  // ---------------- 7. „Beenden“ (Touch) schließt, HUD + Joystick zurück
  const camBeforeExit = await cameraState(page);
  await tap(page, '.wg-photo-exit', 900);
  const afterExit = await probePhotoUi(page);
  const timerC = await page.evaluate(() => {
    const m = window.__webgta.missions.getDebugState();
    return { activeId: m.activeId, timeLeft: m.timeLeftSec };
  });
  await sleep(2600);
  const timerD = await page.evaluate(() => {
    const m = window.__webgta.missions.getDebugState();
    return { activeId: m.activeId, timeLeft: m.timeLeftSec };
  });
  check(
    `Fotomodus ${tag}: „Beenden“ schließt, HUD/Fotos wieder da, Spiel läuft`,
    'Fotomodus',
    afterExit.active === false &&
      afterExit.appClass === false &&
      afterExit.hudVisibleAttr === 'true' &&
      afterExit.hudDisplay !== 'none' &&
      afterExit.touchVisibleAttr === 'true' &&
      afterExit.touchDisplay !== 'none' &&
      afterExit.hint?.hidden === true &&
      !afterExit.active,
    {
      active: afterExit.active,
      appClass: afterExit.appClass,
      hudVisibleAttr: afterExit.hudVisibleAttr,
      hudDisplay: afterExit.hudDisplay,
      touchVisibleAttr: afterExit.touchVisibleAttr,
      touchDisplay: afterExit.touchDisplay,
      hintHidden: afterExit.hint?.hidden,
    },
  );
  check(
    `Fotomodus ${tag}: Missions-Timer läuft nach „Beenden“ weiter`,
    'Mission',
    timerC.activeId === 'delivery' && timerD.timeLeft < timerC.timeLeft - 0.05,
    { before: timerC.timeLeft, after: timerD.timeLeft },
  );
  await shot(page, `pm-${prefix}-after-exit.png`);

  // Mission beenden für den Joystick-Test.
  await page.evaluate(() => {
    const w = window.__webgta;
    w.missions.cancelMission();
    if (w.missions.vehicles.active) w.missions.vehicles.exitVehicle();
    if (w.vehicles.active) w.vehicles.exitVehicle();
    w.player.controller.teleport(-24, 0.3, 10, Math.PI);
  });
  await sleep(900);

  // Joystick: Finger nach oben halten bewegt den Spieler.
  const stick = await centerOf(page, '.wg-ctl__stick');
  const p0 = await page.evaluate(() => {
    const p = window.__webgta.player.controller.position;
    return [p.x, p.z];
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: stick.x, y: stick.y - 30, id: 7 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: stick.x, y: stick.y - 42, id: 7 }] });
  await sleep(2600);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(600);
  const p1 = await page.evaluate(() => {
    const p = window.__webgta.player.controller.position;
    const axes = window.__webgta.input.getVirtualAxes();
    return { pos: [p.x, p.z], axes: { x: axes.x, y: axes.y } };
  });
  const moved = Math.hypot(p1.pos[0] - p0[0], p1.pos[1] - p0[1]);
  check(
    `Touch ${tag}: Joystick bewegt den Spieler nach dem Fotomodus`,
    'Steuerung',
    moved > 0.2 && p1.axes.x === 0 && p1.axes.y === 0,
    { moved: +moved.toFixed(3), axesAfter: p1.axes },
  );

  // ---------------- 8. Geheimcodes am Handy: lösen nicht versehentlich aus
  const cheatState = await page.evaluate(() => ({ last: window.__webgta.cheats.last(), list: window.__webgta.cheats.list }));
  check(
    `Geheimcodes ${tag}: per Touch nicht ausgelöst`,
    'Geheimcodes',
    cheatState.last === null && cheatState.list.length === 7,
    cheatState,
  );

  check(
    `Konsole ${tag}: keine JS-/Netzwerkfehler`,
    'Fehler',
    realConsoleErrors(logs).length === 0 &&
      logs.pageErrors.length === 0 &&
      realFailedRequests(logs).length === 0 &&
      logs.httpErrors.length === 0,
    {
      consoleErrors: realConsoleErrors(logs).slice(0, 5),
      pageErrors: logs.pageErrors.slice(0, 5),
      failed: realFailedRequests(logs).slice(0, 5),
      http: logs.httpErrors.slice(0, 5),
    },
  );
  await ctx.close();
}

async function runDesktop(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await prepareContext(ctx);
  const page = await ctx.newPage();
  const logs = attachLogs(page);
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await waitReady(page);
  await page.click('.wg-start-new');
  await page.waitForFunction(() => window.__webgta.ui.isPlaying === true, null, { timeout: 30000 });
  await sleep(1000);
  // Tutorial schließen.
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());
  await sleep(300);

  const layout = await probeHudLayout(page, 'desktop');
  const photoRect = layout.rects.find((r) => r.group === 'photoBtn');
  const photoOverlaps = layout.overlaps.filter((o) => o.a === 'photoBtn' || o.b === 'photoBtn');
  const otherOverlaps = layout.overlaps.filter((o) => o.a !== 'photoBtn' && o.b !== 'photoBtn');
  check(
    'Kamera-Knopf PC: sichtbar, frei, antippbar',
    'Fotomodus',
    !!photoRect && layout.photoHit?.isPhoto === true && photoOverlaps.length === 0 && otherOverlaps.length === 0,
    { photoRect, photoOverlaps, otherOverlaps },
  );

  // ---------------- Geheimcode GELD tippen
  const cashBefore = await page.evaluate(() => window.__webgta.player.controller.getStats().cash);
  await page.keyboard.type('geld', { delay: 120 });
  await sleep(500);
  const afterGeld = await page.evaluate(() => ({
    last: window.__webgta.cheats.last(),
    cash: window.__webgta.player.controller.getStats().cash,
  }));
  check(
    'Geheimcode PC: „geld“ tippen gibt +1000 $',
    'Geheimcodes',
    afterGeld.last === 'GELD' && afterGeld.cash === cashBefore + 1000,
    { cashBefore, afterGeld },
  );

  // ---------------- REPARATUR: P ist Codeteil und öffnet keine Pause
  await sleep(3200); // Zeitfenster ablaufen lassen
  await page.keyboard.press('r');
  await page.keyboard.press('e');
  await page.keyboard.press('p');
  await sleep(400);
  const midReparatur = await page.evaluate(() => ({
    playing: window.__webgta.ui.isPlaying,
    pauseOpen: window.__webgta.ui.menus.isPauseOpen(),
  }));
  await page.keyboard.type('aratur', { delay: 120 });
  await sleep(500);
  const afterReparatur = await page.evaluate(() => ({
    last: window.__webgta.cheats.last(),
    playing: window.__webgta.ui.isPlaying,
    pauseOpen: window.__webgta.ui.menus.isPauseOpen(),
    toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
  }));
  check(
    'Geheimcode PC: P in REPARATUR öffnet keine Pause, Code löst aus',
    'Geheimcodes',
    midReparatur.playing === true &&
      midReparatur.pauseOpen === false &&
      afterReparatur.last === 'REPARATUR' &&
      afterReparatur.playing === true &&
      afterReparatur.pauseOpen === false,
    { midReparatur, afterReparatur },
  );

  // ---------------- P außerhalb eines Codes öffnet Pause weiterhin
  await sleep(3200);
  await page.keyboard.press('p');
  await sleep(500);
  const paused = await page.evaluate(() => ({
    playing: window.__webgta.ui.isPlaying,
    pauseOpen: window.__webgta.ui.menus.isPauseOpen(),
  }));
  check('Pause PC: P öffnet weiterhin die Pause', 'Pause', paused.playing === false && paused.pauseOpen === true, paused);
  await page.click('.wg-pause-resume');
  await sleep(600);

  // ---------------- F10 / ESC Fotomodus am PC
  const cam0 = await cameraState(page);
  await page.keyboard.press('F10');
  await sleep(700);
  const f10Open = await probePhotoUi(page);
  const hintText = f10Open.hintText?.text ?? '';
  const f10Cam = await cameraState(page);
  // Maus ziehen dreht die Kamera.
  await page.mouse.move(640, 360);
  await page.mouse.down();
  await page.mouse.move(760, 380, { steps: 8 });
  await page.mouse.up();
  await sleep(1200);
  const dragCam = await cameraState(page);
  // Mausrad zoomt.
  await page.mouse.wheel(0, 400);
  await sleep(1200);
  const wheelCam = await cameraState(page);
  check(
    'Fotomodus PC: F10 startet, Mausziehen dreht, Rad zoomt',
    'Fotomodus',
    f10Open.active === true &&
      f10Open.uiRootDisplay === 'none' &&
      f10Open.hint?.display !== 'none' &&
      f10Open.hint?.hidden === false &&
      /ESC|F10/.test(hintText) &&
      (vecDiff(cam0.pos, dragCam.pos) > 0.1 || Math.abs(dragCam.quat[1] - f10Cam.quat[1]) > 0.02) &&
      dragCam.dist !== wheelCam.dist,
    {
      active: f10Open.active,
      hintText,
      dragDelta: +vecDiff(cam0.pos, dragCam.pos).toFixed(3),
      dists: [dragCam.dist, wheelCam.dist],
    },
  );
  await shot(page, 'pm-desktop-photo.png');
  await page.keyboard.press('Escape');
  await sleep(700);
  const escExit = await page.evaluate(() => ({
    active: window.__webgta.photoMode.isActive(),
    playing: window.__webgta.ui.isPlaying,
    pauseOpen: window.__webgta.ui.menus.isPauseOpen(),
    hudVisible: document.querySelector('.wg-hud')?.getAttribute('data-visible'),
  }));
  check(
    'Fotomodus PC: ESC beendet nur den Fotomodus (keine Pause)',
    'Fotomodus',
    escExit.active === false && escExit.playing === true && escExit.pauseOpen === false && escExit.hudVisible === 'true',
    escExit,
  );
  await page.keyboard.press('F10');
  await sleep(600);
  const f10Again = await page.evaluate(() => window.__webgta.photoMode.isActive());
  await page.keyboard.press('F10');
  await sleep(600);
  const f10Closed = await page.evaluate(() => ({
    active: window.__webgta.photoMode.isActive(),
    playing: window.__webgta.ui.isPlaying,
    pauseOpen: window.__webgta.ui.menus.isPauseOpen(),
  }));
  check(
    'Fotomodus PC: F10 toggelt (öffnen und schließen)',
    'Fotomodus',
    f10Again === true && f10Closed.active === false && f10Closed.playing === true && f10Closed.pauseOpen === false,
    { f10Again, f10Closed },
  );

  check(
    'Konsole PC: keine JS-/Netzwerkfehler',
    'Fehler',
    realConsoleErrors(logs).length === 0 &&
      logs.pageErrors.length === 0 &&
      realFailedRequests(logs).length === 0 &&
      logs.httpErrors.length === 0,
    {
      consoleErrors: realConsoleErrors(logs).slice(0, 5),
      pageErrors: logs.pageErrors.slice(0, 5),
      failed: realFailedRequests(logs).slice(0, 5),
      http: logs.httpErrors.slice(0, 5),
    },
  );
  await ctx.close();
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  let error = null;
  try {
    await runOrientation(browser, { width: 390, height: 844 }, { tag: 'Hochformat 390x844', prefix: 'hoch' });
    await runOrientation(browser, { width: 844, height: 390 }, { tag: 'Querformat 844x390', prefix: 'quer' });
    await runDesktop(browser);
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
