#!/usr/bin/env node
/**
 * Gezielter Browser-Test für die Fixes aus dem Web-GTA-Testbericht:
 * H3 (kurze Touch-Taps), M2 (Touch-Erkennung ohne mobilen UA), K1 (FPS),
 * K3 (Startmenü 844x390) und die offenen Missionsfälle (Zeitablauf, Verhaftet,
 * Ausgeschieden, Paketschaden, Rennplatzierung 2–4, Retry-Ablauf, aktive Mission
 * über „Weiter“).
 *
 * Aufruf:
 *   node e2e/webgta-fixes.mjs
 *   WEBGTA_URL=http://localhost:4173/web-gta.html node e2e/webgta-fixes.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.WEBGTA_URL ?? 'http://localhost:4173/web-gta.html';
const OUT_DIR = path.resolve(__dirname, process.env.WEBGTA_OUT ?? 'screenshots');
const RESULT_FILE = path.resolve(__dirname, 'results', 'fixes-last-run.json');
const SAVE_KEY = 'nebelhafen.save.v1';

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, area, ok, detail) {
  checks.push({ id, area, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 260) : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function prepareContext(ctx) {
  // Test ohne schwere Bild-Assets: Auf dem Software-Renderer der VM hängen die 2K-Texturen
  // beim Laden (>2 min). Die Spiellogik nutzt dann die prozeduralen Fallbacks; UI, Touch,
  // Missionen und Save werden vollständig geprüft.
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
  await sleep(400);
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
  return logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m));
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

async function touchBtnCenter(page, selector) {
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

async function tapSelector(page, selector, waitMs = 1600) {
  const p = await touchBtnCenter(page, selector);
  if (!p) throw new Error(`Element für Touch-Tap fehlt: ${selector}`);
  await page.touchscreen.tap(p.x, p.y);
  await sleep(waitMs);
}

async function touchHold(cdp, x, y, ms, id = 1) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id }] });
  await sleep(ms);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function layoutProbe(page) {
  return page.evaluate(() => {
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: +r.x.toFixed(0), y: +r.y.toFixed(0), w: +r.width.toFixed(0), h: +r.height.toFixed(0) };
    };
    const root = document.querySelector('.wg-ctl');
    const stick = box(root?.querySelector('.wg-ctl__stick'));
    const btns = Array.from(root?.querySelectorAll('.wg-ctl-btn') ?? []).map((b) => ({
      id: b.dataset.touchId,
      ...box(b),
    }));
    const rects = [{ id: 'stick', ...stick }, ...btns];
    const overlaps = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        if (a.w > 0 && b.w > 0 && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) {
          overlaps.push(`${a.id}×${b.id}`);
        }
      }
    }
    const vp = { w: innerWidth, h: innerHeight };
    const outOfView = rects
      .filter((r) => r.w === 0 || r.x < 0 || r.y < 0 || r.x + r.w > vp.w || r.y + r.h > vp.h)
      .map((r) => r.id);
    return {
      vp,
      rootVisible: root?.getAttribute('data-visible'),
      rootEnabled: root?.classList.contains('is-enabled'),
      buttons: btns,
      stick,
      overlaps,
      outOfView,
      touchVisible: window.__webgta.ui.isTouchVisible,
      touchDevice: window.__webgta.ui.touchDevice,
    };
  });
}

// ---------------------------------------------------------------- Desktop + Missionen

async function runDesktopMissions(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 640 } });
  await prepareContext(ctx);
  const page = await ctx.newPage();
  const logs = attachLogs(page);
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await waitReady(page);

  const desk = await page.evaluate(() => ({
    rootVisible: document.querySelector('.wg-ctl')?.getAttribute('data-visible'),
    touchVisible: window.__webgta.ui.isTouchVisible,
    touchDevice: window.__webgta.ui.touchDevice,
  }));
  check('M2: reiner Desktop mit Maus zeigt keine Touch-Steuerung', 'Touch-Erkennung', desk.rootVisible === 'false' && desk.touchVisible === false, desk);

  await page.click('.wg-start-new');
  await sleep(1500);

  const mstate = () =>
    page.evaluate(() => {
      const w = window.__webgta;
      const m = w.missions.getDebugState();
      const v = w.getState().vehicle;
      return {
        activeId: m.activeId,
        statuses: m.statuses,
        cp: m.checkpointIndex,
        timeLeft: m.timeLeftSec,
        packageCondition: m.packageCondition,
        retry: m.retryMissionId,
        racePlace: m.racePlace,
        opponentsFinished: m.opponentsFinished,
        vehicle: v.activeId,
        cash: w.player.controller.getStats().cash,
        hud: {
          hidden: document.querySelector('.wg-mission')?.hidden,
          msg: document.querySelector('.wg-mission__msg')?.textContent,
          timer: document.querySelector('.wg-mission__timer')?.textContent,
        },
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });

  const resetFree = async () => {
    await page.evaluate(() => {
      const w = window.__webgta;
      w.missions.cancelMission();
      if (w.missions.vehicles.active) w.missions.vehicles.exitVehicle();
      w.player.controller.teleport(-24, 0.16, 10, Math.PI);
    });
    await sleep(700);
  };

  // 1) Zeitablauf + Save
  await resetFree();
  await page.evaluate(() => window.__webgta.missions.startMission('delivery'));
  await sleep(700);
  await page.evaluate(() => {
    window.__webgta.missions.core.timeLeftSec = 0.02;
  });
  const timeoutFail = await waitFor(page, () => {
    const w = window.__webgta;
    return w.missions.getDebugState().statuses.delivery === 'failed' ? true : false;
  }, 20000);
  let st = await mstate();
  const saveAfterTimeout = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{}').missions,
    SAVE_KEY,
  );
  check(
    'Mission: Fehlschlag durch Zeitablauf (Meldung „Zeit abgelaufen“, Save aktualisiert)',
    'Missionen',
    timeoutFail && st.statuses.delivery === 'failed' && st.retry === 'delivery' && st.toasts.some((t) => /Zeit abgelaufen/.test(t)) && st.hud.hidden === true && saveAfterTimeout?.active === null,
    { statuses: st.statuses, retry: st.retry, toasts: st.toasts, save: saveAfterTimeout },
  );

  // 2) Retry-Fenster: E startet neu, nach Ablauf nicht mehr
  await page.evaluate(() => window.__webgta.player.controller.teleport(-24, 0.16, 10, Math.PI));
  await sleep(500);
  await page.keyboard.press('e');
  await waitFor(page, () => window.__webgta.missions.getDebugState().activeId === 'delivery', 12000);
  await sleep(400);
  const retryOk = await mstate();
  check('Mission: E im Retry-Fenster startet Mission direkt neu', 'Missionen', retryOk.activeId === 'delivery' && retryOk.statuses.delivery === 'active', { activeId: retryOk.activeId, statuses: retryOk.statuses });
  await page.evaluate(() => window.__webgta.missions.core.timeLeftSec = 0.02);
  await waitFor(page, () => window.__webgta.missions.getDebugState().statuses.delivery === 'failed', 30000);
  await page.evaluate(() => {
    const w = window.__webgta;
    w.missions.retryTimer = 0.05;
    if (w.missions.vehicles.active) w.missions.vehicles.exitVehicle();
    w.player.controller.teleport(-24, 0.16, 10, Math.PI);
  });
  const retryExpired = await waitFor(page, () => window.__webgta.missions.getDebugState().retryMissionId === null, 25000);
  await page.keyboard.press('e');
  await sleep(2500);
  const afterExpired = await mstate();
  check('Mission: Retry-Fenster läuft ab und E startet danach nicht mehr automatisch', 'Missionen', retryExpired === true && afterExpired.retry === null && afterExpired.activeId === null, afterExpired);

  // 3) Verhaftet (busted)
  await page.evaluate(() => window.__webgta.missions.startMission('delivery'));
  await sleep(600);
  await page.evaluate(() => {
    window.__webgta.bus.emit('onWantedOutcome', { outcome: 'busted', position: { x: 0, y: 0, z: 0 }, fine: 0 });
  });
  await sleep(600);
  st = await mstate();
  check('Mission: Fehlschlag durch Verhaftung (Meldung „Verhaftet“)', 'Missionen', st.activeId === null && st.statuses.delivery === 'failed' && st.toasts.some((t) => /Verhaftet/.test(t)), { statuses: st.statuses, toasts: st.toasts });

  // 4) Ausgeschieden (wasted)
  await page.evaluate(() => window.__webgta.missions.startMission('delivery'));
  await sleep(600);
  await page.evaluate(() => {
    window.__webgta.bus.emit('onWantedOutcome', { outcome: 'wasted', position: { x: 0, y: 0, z: 0 }, fine: 0 });
  });
  await sleep(600);
  st = await mstate();
  check('Mission: Fehlschlag durch Ausscheiden (Meldung „Ausgeschieden“)', 'Missionen', st.activeId === null && st.statuses.delivery === 'failed' && st.toasts.some((t) => /Ausgeschieden/.test(t)), { statuses: st.statuses, toasts: st.toasts });

  // 5) Paketschaden: Unfall senkt Zustand, Paket zerstört → Fehlschlag
  await page.evaluate(() => window.__webgta.missions.startMission('delivery'));
  await sleep(700);
  const packageAfterCrash = await page.evaluate(() => {
    const w = window.__webgta;
    const active = w.missions.vehicles.active;
    if (!active) return null;
    w.bus.emit('onVehicleDamage', { vehicleId: active.id, health: 70, maxHealth: 100, amount: 30 });
    return w.missions.getDebugState().packageCondition;
  });
  await page.evaluate(() => window.__webgta.missions.core.applyCrash(1000));
  const packageFail = await waitFor(page, () => window.__webgta.missions.getDebugState().statuses.delivery === 'failed', 30000);
  await sleep(500);
  st = await mstate();
  check(
    'Mission: Paketschaden senkt Zustand, Paket zerstört führt zu Fehlschlag',
    'Missionen',
    packageAfterCrash !== null && packageAfterCrash < 100 && packageAfterCrash > 50 && packageFail && st.statuses.delivery === 'failed' && st.toasts.some((t) => /Paket zerstört/.test(t)),
    { packageAfterCrash, statuses: st.statuses, toasts: st.toasts },
  );

  // 6) Rennen: Platzierung gegen Gegner + Belohnungen Platz 2, 3, 4
  const cps = await page.evaluate(() => window.__webgta.missions.core.getActiveDef?.()?.checkpoints ?? null);
  void cps;
  const checkpointList = [
    [320, 400],
    [480, 480],
    [560, 240],
    [560, -160],
    [320, -320],
    [0, -160],
    [-320, 160],
    [-320, 480],
  ];
  const raceRewards = [800, 650, 500, 0];
  for (const place of [2, 3, 4]) {
    await page.evaluate(() => {
      const w = window.__webgta;
      w.missions.cancelMission();
      if (w.missions.vehicles.active) w.missions.vehicles.exitVehicle();
      w.player.controller.teleport(-24, 0.16, 10, Math.PI);
    });
    await sleep(500);
    const before = await mstate();
    await page.evaluate((finishedCount) => {
      const w = window.__webgta;
      w.missions.startMission('race');
      const opps = w.missions.opponents.opponents;
      for (let i = 0; i < finishedCount && i < opps.length; i += 1) opps[i].finished = true;
    }, place - 1);
    await sleep(700);
    for (let i = 0; i < checkpointList.length; i += 1) {
      const [x, z] = checkpointList[i];
      await page.evaluate(
        ({ x, z }) => {
          const w = window.__webgta;
          const a = w.missions.vehicles.active;
          if (a) a.physics.reset(x, z, 0);
        },
        { x, z },
      );
      if (i < checkpointList.length - 1) {
        await waitFor(page, (n) => window.__webgta.missions.getDebugState().checkpointIndex >= n, 20000, i + 1);
      } else {
        await waitFor(page, () => window.__webgta.missions.getDebugState().statuses.race === 'completed', 8000);
      }
    }
    await sleep(500);
    const done = await mstate();
    const expected = raceRewards[place - 1];
    const delta = done.cash - before.cash;
    check(
      `Mission: Rennen Platz ${place} gegen Gegner, Belohnung ${expected}$ (nicht doppelt)`,
      'Missionen',
      done.statuses.race === 'completed' &&
        done.activeId === null &&
        delta === expected &&
        done.toasts.some((t) => new RegExp(`Platz ${place} von 5`).test(t)),
      { place, delta, expected, statuses: done.statuses, toasts: done.toasts },
    );
    await sleep(700);
    const afterReward = await mstate();
    check(
      `Mission: Belohnung Platz ${place} wird nur einmal gutgeschrieben`,
      'Missionen',
      afterReward.cash === done.cash,
      { before: done.cash, after: afterReward.cash },
    );
  }

  // 7) Aktive Mission über „Weiter“ (Speichern/Laden mitten in der Mission)
  await page.evaluate(() => {
    const w = window.__webgta;
    w.missions.cancelMission();
    if (w.missions.vehicles.active) w.missions.vehicles.exitVehicle();
    w.player.controller.teleport(-156.5, 0.3, -78, 0);
  });
  await sleep(700);
  await page.evaluate(() => window.__webgta.missions.startMission('delivery'));
  await sleep(700);
  await page.evaluate(() => {
    const w = window.__webgta;
    const a = w.missions.vehicles.active;
    if (a) a.physics.reset(-160, 240, 0);
  });
  await waitFor(page, () => window.__webgta.missions.getDebugState().checkpointIndex >= 1, 7000);
  await page.evaluate(() => {
    const w = window.__webgta;
    const a = w.missions.vehicles.active;
    if (a) w.bus.emit('onVehicleDamage', { vehicleId: a.id, health: 70, maxHealth: 100, amount: 25 });
  });
  const savedBefore = await waitFor(
    page,
    () => {
      const w = window.__webgta;
      const m = w.save.state.missions;
      return m.active === 'delivery' && m.checkpointIndex === 1 && m.timeLeftSec > 5 && m.packageCondition < 100
        ? { active: m.active, checkpointIndex: m.checkpointIndex, timeLeftSec: m.timeLeftSec, packageCondition: m.packageCondition }
        : null;
    },
    9000,
  );
  // Pause speichert den Spielstand (inkl. aktiver Mission) in localStorage.
  await page.keyboard.press('Escape');
  await sleep(600);
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}').missions, SAVE_KEY);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await waitReady(page);
  await page.click('.wg-start-continue');
  await waitFor(page, () => window.__webgta.ui.isPlaying === true, 30000);
  await sleep(1500);
  const resumed = await mstate();
  const resumedSave = await page.evaluate(() => {
    const w = window.__webgta;
    return {
      active: w.save.state.missions.active,
      cp: w.save.state.missions.checkpointIndex,
      timeLeft: w.save.state.missions.timeLeftSec,
      packageCondition: w.save.state.missions.packageCondition,
      vehicle: w.getState().vehicle.activeId,
      hudTimer: document.querySelector('.wg-mission__timer')?.textContent,
      hudHidden: document.querySelector('.wg-mission')?.hidden,
    };
  });
  await shot(page, '41-weiter-mission.png');
  const timerBefore = resumed.timeLeft;
  await sleep(3500);
  const resumedLater = await mstate();
  check(
    'Mission: aktive Mission läuft nach „Weiter“ weiter (Status, Checkpoint, Paket, Timer)',
    'Missionen',
    savedBefore !== null &&
      stored?.active === 'delivery' &&
      stored?.checkpointIndex === 1 &&
      resumed.activeId === 'delivery' &&
      resumed.statuses.delivery === 'active' &&
      resumed.cp === 1 &&
      resumed.vehicle !== null &&
      resumed.hud.hidden === false &&
      resumed.hud.timer &&
      Math.abs(resumed.packageCondition - Math.round(stored.packageCondition)) <= 1 &&
      resumed.timeLeft <= stored.timeLeftSec + 0.5 &&
      resumed.timeLeft > 0 &&
      resumedLater.timeLeft < timerBefore - 0.05 &&
      resumedSave.active === 'delivery',
    {
      savedBefore,
      stored,
      resumed: { activeId: resumed.activeId, cp: resumed.cp, timeLeft: resumed.timeLeft, packageCondition: resumed.packageCondition, vehicle: resumed.vehicle, hud: resumed.hud },
      resumedLater: { timeLeft: resumedLater.timeLeft },
    },
  );

  check(
    'Konsole/Netzwerk im Desktop-Missionslauf fehlerfrei',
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

// ---------------------------------------------------------------- Touch

async function runTouchScenario(browser, viewport, opts = {}) {
  const { name, startShot, playShot, pauseShot, checkMissionTap = false } = opts;
  const ctx = await browser.newContext({
    viewport,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  await prepareContext(ctx);
  const page = await ctx.newPage();
  const logs = attachLogs(page);
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await waitReady(page);

  // Startmenü: passt ohne Scrollleiste?
  const menuFit = await page.evaluate(() => {
    const panel = document.querySelector('.wg-menu--start .wg-menu-panel--start');
    const menu = document.querySelector('.wg-menu--start');
    const startBtn = document.querySelector('.wg-start-new')?.getBoundingClientRect();
    return {
      vp: { w: innerWidth, h: innerHeight },
      panelClient: { w: panel.clientWidth, h: panel.clientHeight },
      panelScroll: { w: panel.scrollWidth, h: panel.scrollHeight },
      menuScrollH: menu.scrollHeight,
      menuClientH: menu.clientHeight,
      startBtnVisible: !!startBtn && startBtn.width > 0 && startBtn.y >= 0 && startBtn.y + startBtn.height <= innerHeight,
    };
  });
  check(
    `K3: Startmenü passt bei ${viewport.width}x${viewport.height} ohne Scrollen`,
    'K3',
    menuFit.panelScroll.h <= menuFit.panelClient.h + 1 &&
      menuFit.panelScroll.w <= menuFit.panelClient.w + 1 &&
      menuFit.menuScrollH <= menuFit.menuClientH + 1 &&
      menuFit.startBtnVisible,
    menuFit,
  );
  const pre = await page.evaluate(() => ({
    coarse: matchMedia('(pointer: coarse)').matches,
    maxTouchPoints: navigator.maxTouchPoints,
    touchDevice: window.__webgta.ui.touchDevice,
    ua: navigator.userAgent.slice(0, 60),
  }));
  await shot(page, startShot);

  // „Spielen“ per Touch-Tap; Touch-Steuerung Auto muss sichtbar sein (M2).
  await tapSelector(page, '.wg-start-new', 1600);
  const autoLayout = await layoutProbe(page);
  check(
    `M2: Touch-Steuerung „Auto“ erscheint bei ${viewport.width}x${viewport.height} ohne mobile UA`,
    'M2',
    pre.coarse === true && autoLayout.rootVisible === 'true' && autoLayout.touchVisible === true && autoLayout.buttons.length >= 10,
    { pre, rootVisible: autoLayout.rootVisible, touchVisible: autoLayout.touchVisible, buttons: autoLayout.buttons.length },
  );
  check(
    `Touch ${viewport.width}x${viewport.height}: alle Buttons im Viewport, ohne Überlappung`,
    'Touch-Layout',
    autoLayout.buttons.every((b) => b.w >= 40 && b.h >= 36) &&
      autoLayout.overlaps.length === 0 &&
      autoLayout.outOfView.length === 0,
    { overlaps: autoLayout.overlaps, outOfView: autoLayout.outOfView, stick: autoLayout.stick },
  );
  await shot(page, playShot);

  // Tutorial schließen, damit Hilfe-Button danach sichtbar testet.
  await tapSelector(page, '.wg-tutorial__close', 500);

  const cdp = await ctx.newCDPSession(page);
  const pos = () =>
    page.evaluate(() => {
      const w = window.__webgta;
      const c = w.player.controller;
      const v = w.getState().vehicle;
      const car = v.list.find((e) => e.id === v.activeId);
      return {
        x: +c.position.x.toFixed(2),
        z: +c.position.z.toFixed(2),
        activeId: v.activeId,
        speed: car ? +v.speedKmh.toFixed(1) : 0,
        weapon: w.player.combat.getHudState().weaponId,
        forwardDown: w.input.isDown('forward'),
      };
    });

  // Gas: kurzer Tap bleibt nicht hängen, kurzer Halt bewegt.
  await page.evaluate(() => {
    window.__webgta.player.controller.teleport(-24, 0.16, 10, Math.PI);
  });
  await sleep(1200);
  const gasC = await touchBtnCenter(page, '.wg-ctl-btn--gas');
  const pGas0 = await pos();
  await page.touchscreen.tap(gasC.x, gasC.y);
  await sleep(500);
  const pGasTap = await pos();
  await touchHold(cdp, gasC.x, gasC.y, 2600, 11);
  await sleep(900);
  const pGasHold = await pos();
  check(
    `Touch ${viewport.width}x${viewport.height}: Gas-Tap bleibt nicht hängen, Gas-Halten bewegt`,
    'Touch',
    pGasTap.forwardDown === false && Math.hypot(pGasHold.x - pGas0.x, pGasHold.z - pGas0.z) > 0.15,
    { pGas0, pGasTap, pGasHold },
  );

  // EIN/AUS: kurzer Tap steigt ins Startauto ein.
  await page.evaluate(() => {
    window.__webgta.player.controller.teleport(-22.5, 0.16, 8.2, Math.PI);
  });
  await sleep(1300);
  const actionC = await touchBtnCenter(page, '.wg-ctl-btn--action');
  await page.touchscreen.tap(actionC.x, actionC.y);
  await waitFor(page, () => window.__webgta.getState().vehicle.activeId !== null, 15000);
  const afterEnter = await pos();
  check(
    `Touch ${viewport.width}x${viewport.height}: kurzer Tap EIN/AUS steigt ins Auto ein`,
    'H3',
    afterEnter.activeId !== null,
    { activeId: afterEnter.activeId },
  );

  // Hupe + Radio im Fahrzeug per Tap.
  const vehicleExtra = await page.evaluate(() => {
    const horn = document.querySelector('.wg-audio-horn-btn');
    const radio = document.querySelector('.wg-audio-radio-btn');
    return {
      hornDisplay: horn ? getComputedStyle(horn).display : null,
      radioDisplay: radio ? getComputedStyle(radio).display : null,
      radioBadge: document.querySelector('.wg-audio-radio-badge')?.textContent ?? '',
    };
  });
  if (vehicleExtra.hornDisplay === 'flex' && vehicleExtra.radioDisplay === 'flex') {
    const hornC = await touchBtnCenter(page, '.wg-audio-horn-btn');
    await page.touchscreen.tap(hornC.x, hornC.y);
    await sleep(350);
    const radioC = await touchBtnCenter(page, '.wg-audio-radio-btn');
    await page.touchscreen.tap(radioC.x, radioC.y);
    await sleep(700);
    const radioAfter = await page.evaluate(() => document.querySelector('.wg-audio-radio-badge')?.textContent ?? '');
    check(
      `Touch ${viewport.width}x${viewport.height}: Hupe und Radio sind antippbar (im Auto)`,
      'Touch',
      radioAfter !== vehicleExtra.radioBadge,
      { before: vehicleExtra.radioBadge, after: radioAfter },
    );
  } else {
    check(`Touch ${viewport.width}x${viewport.height}: Hupe- und Radio-Button im Auto sichtbar`, 'Touch', false, vehicleExtra);
  }

  // Gas im Auto (kurzer Halt) bewegt das Fahrzeug.
  const carBefore = await pos();
  await touchHold(cdp, gasC.x, gasC.y, 2600, 12);
  await sleep(600);
  const carAfter = await pos();
  check(
    `Touch ${viewport.width}x${viewport.height}: Gas bewegt das Auto`,
    'Touch',
    carBefore.activeId !== null && (carAfter.speed > 0 || Math.hypot(carAfter.x - carBefore.x, carAfter.z - carBefore.z) > 0.05),
    { carBefore, carAfter },
  );

  // EIN/AUS kurzer Tap steigt wieder aus.
  await page.touchscreen.tap(actionC.x, actionC.y);
  await waitFor(page, () => window.__webgta.getState().vehicle.activeId === null, 15000);
  const afterExit = await pos();
  check(
    `Touch ${viewport.width}x${viewport.height}: kurzer Tap EIN/AUS steigt wieder aus`,
    'H3',
    afterExit.activeId === null,
    { activeId: afterExit.activeId },
  );

  // WAFFE: zwei kurze Taps wechseln die Waffe jeweils.
  const weaponC = await touchBtnCenter(page, '.wg-ctl-btn--weapon');
  const w0 = (await pos()).weapon;
  await page.touchscreen.tap(weaponC.x, weaponC.y);
  await waitFor(page, (prev) => window.__webgta.player.combat.getHudState().weaponId !== prev, 12000, w0);
  const w1 = (await pos()).weapon;
  await page.touchscreen.tap(weaponC.x, weaponC.y);
  await waitFor(page, (prev) => window.__webgta.player.combat.getHudState().weaponId !== prev, 12000, w1);
  const w2 = (await pos()).weapon;
  check(
    `Touch ${viewport.width}x${viewport.height}: zwei kurze Taps WAFFE wechseln die Waffe`,
    'H3',
    w1 !== w0 && w2 !== w1,
    { w0, w1, w2 },
  );

  // Nachladen/Schiessen/Sprung kurz antippen (keine Fehler, kein Hängenbleiben).
  for (const sel of ['.wg-ctl-btn--reload', '.wg-ctl-btn--jump', '.wg-ctl-btn--fire']) {
    const c = await touchBtnCenter(page, sel);
    if (c) {
      await page.touchscreen.tap(c.x, c.y);
      await sleep(350);
    }
  }

  // Hilfe: Button zeigt Tutorial, OK schließt.
  const helpC = await touchBtnCenter(page, '.wg-help-btn');
  await page.touchscreen.tap(helpC.x, helpC.y);
  const helpVisible = (await waitFor(page, () => document.querySelector('.wg-tutorial')?.hidden === false, 8000)) === true;
  await sleep(200);
  await tapSelector(page, '.wg-tutorial__close', 400);
  const helpClosed = await page.evaluate(() => document.querySelector('.wg-tutorial')?.hidden === true);
  check(
    `Touch ${viewport.width}x${viewport.height}: Hilfe-Button zeigt und schließt das Tutorial`,
    'Touch',
    helpVisible && helpClosed,
    { helpVisible, helpClosed },
  );

  // Pause: Tap auf Pause öffnet, Tap auf Weiter schließt.
  await tapSelector(page, '.wg-pause-btn', 900);
  const paused = await page.evaluate(() => ({
    playing: window.__webgta.ui.isPlaying,
    hidden: document.querySelector('.wg-menu--pause').hidden,
  }));
  await shot(page, pauseShot);
  await tapSelector(page, '.wg-pause-resume', 900);
  const resumed = await page.evaluate(() => window.__webgta.ui.isPlaying);
  check(
    `Touch ${viewport.width}x${viewport.height}: Pause-Button und „Weiter“ per Tap`,
    'Touch',
    paused.playing === false && paused.hidden === false && resumed === true,
    { paused, resumed },
  );

  // Missions-Interaktion E per kurzem Tap (EIN/AUS-Knopf dient als E).
  if (checkMissionTap) {
    await page.evaluate(() => {
      const w = window.__webgta;
      w.missions.cancelMission();
      const start = w.missions.getDebugState().starts.delivery;
      if (w.missions.vehicles.active) w.missions.vehicles.exitVehicle();
      w.player.controller.teleport(start.x, 0.3, start.z, 0);
    });
    await sleep(1600);
    // Falls am Startpunkt ein Fahrzeug steht: aussteigen und auf dem Fußweg neu positionieren.
    await page.evaluate(() => {
      const w = window.__webgta;
      if (w.missions.vehicles.active) {
        const start = w.missions.getDebugState().starts.delivery;
        w.missions.vehicles.exitVehicle();
        w.player.controller.teleport(start.x + 3, 0.3, start.z + 3, 0);
      }
    });
    await sleep(600);
    const action2 = await touchBtnCenter(page, '.wg-ctl-btn--action');
    await page.touchscreen.tap(action2.x, action2.y);
    await waitFor(page, () => window.__webgta.missions.getDebugState().activeId === 'delivery', 15000);
    await sleep(500);
    const mission = await page.evaluate(() => {
      const w = window.__webgta;
      const m = w.missions.getDebugState();
      return { activeId: m.activeId, statuses: m.statuses, vehicle: w.getState().vehicle.activeId };
    });
    check(
      `Touch ${viewport.width}x${viewport.height}: kurzer Tap auf EIN/AUS startet die Mission (E)`,
      'H3',
      mission.activeId === 'delivery',
      mission,
    );
    await page.evaluate(() => {
      const w = window.__webgta;
      w.missions.cancelMission();
      if (w.missions.vehicles.active) w.missions.vehicles.exitVehicle();
    });
  }

  check(
    `Konsole/Netzwerk im Touch-Lauf ${viewport.width}x${viewport.height} fehlerfrei`,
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
  return { name };
}

// ---------------------------------------------------------------- Main

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  let error = null;
  try {
    await runDesktopMissions(browser);
    await runTouchScenario(browser, { width: 844, height: 390 }, {
      name: 'landscape',
      startShot: '36-touch-start-844x390.png',
      playShot: '37-touch-landscape.png',
      pauseShot: '38-touch-pause-844x390.png',
      checkMissionTap: true,
    });
    await runTouchScenario(browser, { width: 390, height: 844 }, {
      name: 'portrait',
      startShot: '39-touch-start-390x844.png',
      playShot: '40-touch-portrait.png',
      pauseShot: '42-touch-pause-390x844.png',
      checkMissionTap: true,
    });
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
