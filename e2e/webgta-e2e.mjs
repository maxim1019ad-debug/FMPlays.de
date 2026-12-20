#!/usr/bin/env node
/**
 * Web GTA – End-to-End-Test im echten Browser (Playwright/Chromium).
 *
 * Voraussetzungen:
 *   npm i --no-save playwright      (oder: npm i -D playwright)
 *   npx playwright install chromium
 *   Vite-Dev- oder Preview-Server läuft (Standard: http://localhost:3005/web-gta.html)
 *
 * Aufruf:
 *   node e2e/webgta-e2e.mjs
 *   WEBGTA_URL=http://localhost:4173/web-gta.html node e2e/webgta-e2e.mjs
 *   WEBGTA_SKIP_LEAK=1 node e2e/webgta-e2e.mjs     (überspringt den 60-s-Fahrtest)
 *
 * Ausgabe:
 *   e2e/screenshots/*.png      Screenshots an den wichtigen Stellen
 *   e2e/results/last-run.json  Alle Checks mit Status, Messwerten und Fehlern
 *   Exit-Code 1, wenn mindestens ein Check fehlschlägt (die bekannten Fehler aus
 *   docs/WEB_GTA_TESTBERICHT.md schlagen bewusst fehl, bis sie behoben sind).
 *
 * Hinweis: Im Headless-Browser der Freebuff-VM rendert WebGL per Software (SwiftShader).
 * Die reale Bildrate liegt dort bei ca. 2 fps; deshalb werden Bewegungen über Zustände
 * (statt fester Wartezeiten) geprüft und Wartezeiten großzügig gewählt.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.WEBGTA_URL ?? 'http://localhost:3005/web-gta.html';
const OUT_DIR = path.resolve(__dirname, process.env.WEBGTA_OUT ?? 'screenshots');
const RESULT_FILE = path.resolve(__dirname, 'results', 'last-run.json');
const SKIP_LEAK = process.env.WEBGTA_SKIP_LEAK === '1';
const LEAK_SECONDS = Number(process.env.WEBGTA_LEAK_SECONDS ?? 60);
const SAVE_KEY = 'nebelhafen.save.v1';

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, area, ok, detail) {
  checks.push({ id, area, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${id}${detail ? ' – ' + String(detail).slice(0, 180) : ''}`);
}
function info(id, area, detail) {
  checks.push({ id, area, status: 'info', detail });
  console.log(`INFO  [${area}] ${id}${detail ? ' – ' + String(detail).slice(0, 180) : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitReady(page, timeout = 120000) {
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

const stateOf = (page, fn) => page.evaluate(fn);

// ---------------------------------------------------------------- Desktop

async function runDesktop(browser) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 640 } });
  const page = await context.newPage();
  const logs = attachLogs(page);

  // 1. Laden
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  const t0 = Date.now();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitReady(page);
  const loadMs = Date.now() - t0;
  const load = await stateOf(page, () => {
    const canvas = document.getElementById('webgta-canvas');
    const r = canvas.getBoundingClientRect();
    return {
      title: document.title,
      loadingHidden: document.getElementById('webgta-loading').hidden,
      errorHidden: document.getElementById('webgta-error').hidden,
      startVisible: !document.querySelector('.wg-menu--start').hidden,
      canvas: { w: Math.round(r.width), h: Math.round(r.height), cw: canvas.width, ch: canvas.height },
      vp: { w: innerWidth, h: innerHeight },
      preset: window.__webgta.getState().preset,
      assets: window.__webgta.getState().world.assetsLoaded + '/' + window.__webgta.getState().world.assetsTotal,
      assetsLoaded: window.__webgta.getState().world.assetsLoaded,
      assetsFailed: window.__webgta.getState().world.assetsFailed,
    };
  });
  check('load: Seite öffnet ohne Fehler', 'Laden', load.loadingHidden && load.errorHidden && load.startVisible, load);
  check('load: Canvas füllt den Viewport', 'Laden', load.canvas.w === load.vp.w && load.canvas.h === load.vp.h && load.canvas.w > 300, `${load.canvas.w}x${load.canvas.h}`);
  info('load: Ladezeit (Software-GL der VM)', 'Laden', `${loadMs} ms, Preset ${load.preset}`);
  await shot(page, '01-startmenue.png');

  // 2. Start
  await page.click('.wg-start-new');
  await page.waitForFunction(() => window.__webgta.ui.isPlaying === true, null, { timeout: 15000 });
  await sleep(800);
  const start = await stateOf(page, () => {
    const w = window.__webgta;
    const c = w.player.controller;
    const s = w.getState();
    const mini = document.querySelector('.wg-minimap__canvas');
    const mr = mini?.getBoundingClientRect();
    return {
      player: { x: +c.position.x.toFixed(1), y: +c.position.y.toFixed(1), z: +c.position.z.toFixed(1) },
      car: s.vehicle.list[0],
      hud: {
        visible: document.querySelector('.wg-hud')?.getAttribute('data-visible'),
        cash: document.querySelector('.wg-cash')?.textContent,
        weapon: document.querySelector('.wg-weapon__name')?.textContent,
        tutorial: !document.querySelector('.wg-tutorial').hidden,
        tutorialText: document.querySelector('.wg-tutorial__text')?.textContent?.slice(0, 60),
        minimap: mr ? `${Math.round(mr.width)}x${Math.round(mr.height)}` : null,
        wantedStars: document.querySelectorAll('.wg-wanted__stars .is-active').length,
      },
      startHidden: document.querySelector('.wg-menu--start').hidden,
    };
  });
  check('start: Spieler steht neben dem Startauto', 'Start', Math.hypot(start.player.x - start.car.x, start.player.z - start.car.z) < 5 && start.player.z < 20, start.player);
  check('start: HUD (Geld, Leben, Waffe, Minimap, Tutorial) sichtbar', 'Start', start.hud.visible === 'true' && start.hud.cash === '$300' && !!start.hud.weapon && start.hud.tutorial && !!start.hud.minimap, start.hud);
  await shot(page, '02-nach-spielen.png');

  // 3. Bewegung zu Fuß
  const pos = () => stateOf(page, () => {
    const c = window.__webgta.player.controller;
    return { x: +c.position.x.toFixed(2), y: +c.position.y.toFixed(2), z: +c.position.z.toFixed(2), sprinting: c.sprinting, stamina: Math.round(c.stamina), grounded: c.grounded };
  });
  const p0 = await pos();
  await page.keyboard.down('s'); await sleep(1600); await page.keyboard.up('s');
  const pS = await pos();
  await page.keyboard.down('a'); await sleep(1200); await page.keyboard.up('a');
  const pA = await pos();
  await page.keyboard.down('d'); await sleep(1200); await page.keyboard.up('d');
  const pD = await pos();
  check('movement: WASD bewegt den Spieler', Math.hypot(pS.x - p0.x, pS.z - p0.z) > 0.4 && Math.abs(pA.x - pS.x) > 0.15 && Math.abs(pD.x - pA.x) > 0.15, { p0, pS, pA, pD });
  await page.keyboard.down('Shift'); await page.keyboard.down('w'); await sleep(1800);
  const pSprint = await pos();
  await page.keyboard.up('w'); await page.keyboard.up('Shift');
  check('movement: Sprint (Shift) aktiviert Sprint und verbraucht Ausdauer', pSprint.sprinting && pSprint.stamina < 100, pSprint);
  await shot(page, '03-sprint.png');
  await sleep(400);
  await page.keyboard.press('Space');
  let maxY = 0;
  for (let i = 0; i < 12; i += 1) { await sleep(150); maxY = Math.max(maxY, (await pos()).y); }
  check('movement: Sprung hebt den Spieler an', maxY > 0.25, `max y=${maxY}`);

  // Wandkollision: große Box nahe dem Start suchen und frontal hineinlaufen
  await page.evaluate(() => { const w = window.__webgta; w.player.controller.teleport(-24, 0.16, 10, Math.PI); });
  await sleep(1600);
  const wall = await page.evaluate(() => {
    const c = window.__webgta.player.controller;
    const cols = c.colliders ?? [];
    let best = null; let bd = 1e9;
    for (const b of cols) {
      const wd = b.maxX - b.minX; const dd = b.maxZ - b.minZ;
      if (wd < 4 || dd < 4 || wd > 60 || dd > 60) continue;
      const d = Math.hypot((b.minX + b.maxX) / 2 - c.position.x, (b.minZ + b.maxZ) / 2 - c.position.z);
      if (d < 60 && d < bd) { bd = d; best = b; }
    }
    return best ? { maxX: best.maxX, midZ: (best.minZ + best.maxZ) / 2 } : null;
  });
  if (wall) {
    await page.evaluate(({ x, z }) => {
      const w = window.__webgta; w.player.controller.teleport(x, 0.16, z, -Math.PI / 2);
      w.player.camera.yaw = -Math.PI / 2; w.player.camera.pitch = -0.1;
    }, { x: wall.maxX + 1.6, z: wall.midZ });
    await sleep(1400);
    await page.keyboard.down('w'); await sleep(3000); await page.keyboard.up('w');
    const pw = await stateOf(page, () => { const c = window.__webgta.player.controller; return { x: +c.position.x.toFixed(2), z: +c.position.z.toFixed(2) }; });
    const gap = pw.x - wall.maxX;
    check('movement: Kollision mit Wand/Bauwerk stoppt den Spieler', gap >= 0.25 && gap <= 0.5, `Abstand zur Box=${gap.toFixed(2)} m`);
  } else {
    info('movement: Wandkollision', 'Bewegung', 'Keine passende Kollisionsbox in Reichweite gefunden.');
  }

  // 4. Fahrzeug
  await page.evaluate(() => { const w = window.__webgta; w.player.controller.teleport(-22.5, 0.16, 8.2, Math.PI); });
  await sleep(1500);
  await page.keyboard.press('f');
  await page.waitForFunction(() => window.__webgta.getState().vehicle.activeId !== null, null, { timeout: 10000 }).catch(() => {});
  const inCar = await stateOf(page, () => {
    const w = window.__webgta; const v = w.getState().vehicle;
    return { activeId: v.activeId, onFoot: v.onFoot, rigVisible: w.player.rig.root.visible, hudVehicle: !document.querySelector('.wg-vehicle').hidden };
  });
  check('vehicle: F steigt ins Startauto ein', inCar.activeId === 'kestrel240_0' && inCar.onFoot === false && inCar.rigVisible === false && inCar.hudVehicle, inCar);
  await shot(page, '05-im-auto.png');

  const vstate = () => stateOf(page, () => {
    const s = window.__webgta.getState();
    const car = s.vehicle.list.find((e) => e.id === s.vehicle.activeId);
    const cam = window.__webgta.player.camera.camera;
    return {
      activeId: s.vehicle.activeId, speed: +s.vehicle.speedKmh.toFixed(1), gear: s.vehicle.gear,
      nitro: +s.vehicle.nitro.toFixed(2), drifting: s.vehicle.drifting, health: Math.round(s.vehicle.health),
      x: car ? car.x : null, z: car ? car.z : null,
      cam: { x: +cam.position.x.toFixed(2), y: +cam.position.y.toFixed(2), z: +cam.position.z.toFixed(2), rx: +cam.rotation.x.toFixed(3), ry: +cam.rotation.y.toFixed(3) },
      radio: document.querySelector('.wg-audio-radio')?.textContent ?? '',
      hudSpeed: document.querySelector('.wg-vehicle__speed b')?.textContent ?? '',
    };
  });
  const v0 = await vstate();
  await page.keyboard.down('w'); await sleep(3500);
  const vW = await vstate();
  check('vehicle: W fährt vorwärts, HUD zeigt Tempo/Gang', vW.speed > 5 && vW.hudSpeed !== '' && Math.hypot(vW.x - v0.x, vW.z - v0.z) > 0.5, { speed: vW.speed, x: vW.x, z: vW.z });
  await shot(page, '06-fahren.png');
  await page.keyboard.down('Shift'); await sleep(2500);
  const vN = await vstate();
  await page.keyboard.up('Shift'); await page.keyboard.up('w');
  check('vehicle: Nitro (Shift) beschleunigt und verbraucht Nitro', vN.nitro < 0.99 && vN.speed >= vW.speed, { speedBefore: vW.speed, speedNitro: vN.speed, nitro: vN.nitro });

  // Handbremse + Lenken (kurz, ohne Screenshot dazwischen)
  await page.keyboard.down('w'); await sleep(2500);
  await page.keyboard.down('Space'); await page.keyboard.down('d'); await sleep(1000);
  const vDrift = await vstate();
  await page.keyboard.up('Space'); await page.keyboard.up('d'); await page.keyboard.up('w');
  check('vehicle: Handbremse + Lenken löst Drift aus', vDrift.drifting === true, { drifting: vDrift.drifting, speed: vDrift.speed });

  // Maus-Kamera (Rechte Maustaste + Ziehen)
  await sleep(400);
  const camBefore = (await vstate()).cam;
  await page.mouse.move(512, 320); await page.mouse.down({ button: 'right' }); await page.mouse.move(720, 320, { steps: 12 }); await sleep(400); await page.mouse.up({ button: 'right' }); await sleep(500);
  const camAfter = (await vstate()).cam;
  check('vehicle: Kamera dreht mit Maus (Rechtsklick-Ziehen)', Math.abs(camAfter.ry - camBefore.ry) > 0.05 || Math.abs(camAfter.rx - camBefore.rx) > 0.05, { camBefore, camAfter });
  await shot(page, '10-kamera-maus.png');

  // Radio R/M und Hupe H
  await page.keyboard.press('r'); await sleep(350);
  const r1 = (await vstate()).radio;
  await page.keyboard.press('r'); await sleep(350);
  const r2 = (await vstate()).radio;
  await page.keyboard.press('m'); await sleep(350);
  const r3 = (await vstate()).radio;
  check('vehicle: R wechselt Radiosender, M schaltet stumm', r1.includes('Radio ·') && r2.includes('Radio ·') && r1 !== r2 && r3.includes('stumm'), { r1, r2, r3 });
  await shot(page, '09-radio.png');
  await page.keyboard.down('h'); await sleep(500); await page.keyboard.up('h');

  // Aussteigen
  await page.keyboard.press('f'); await sleep(1500);
  const outCar = await stateOf(page, () => {
    const w = window.__webgta; const v = w.getState().vehicle; const c = w.player.controller;
    return { activeId: v.activeId, onFoot: v.onFoot, rigVisible: w.player.rig.root.visible, hudVehicleHidden: document.querySelector('.wg-vehicle').hidden, player: { x: +c.position.x.toFixed(1), z: +c.position.z.toFixed(1) } };
  });
  check('vehicle: F steigt aus (Spieler wieder zu Fuß neben dem Auto)', outCar.activeId === null && outCar.onFoot === true && outCar.rigVisible && outCar.hudVehicleHidden, outCar);

  // 5. Kampf
  const combat = () => stateOf(page, () => {
    const w = window.__webgta; const h = w.player.combat.getHudState();
    return { weapon: h.weaponId, mag: h.magazine, reserve: h.reserve, reloading: h.reloading, hudWeapon: document.querySelector('.wg-weapon__name')?.textContent, hudAmmo: document.querySelector('.wg-weapon__ammo')?.textContent, wanted: w.police.getDebugState(), stars: document.querySelectorAll('.wg-wanted__stars .is-active').length };
  });
  await page.evaluate(() => { window.__webgta.player.controller.teleport(-24, 0.16, 10, Math.PI); });
  await sleep(800);
  const w1 = await (async () => { await page.keyboard.press('1'); await sleep(450); return combat(); })();
  const w2 = await (async () => { await page.keyboard.press('2'); await sleep(450); return combat(); })();
  const w3 = await (async () => { await page.keyboard.press('3'); await sleep(450); return combat(); })();
  const wq = await (async () => { await page.keyboard.press('q'); await sleep(450); return combat(); })();
  const w4 = await (async () => { await page.keyboard.press('4'); await sleep(450); return combat(); })();
  await page.keyboard.press('2'); await sleep(500);
  check('combat: Waffenwechsel 1–4 und Q', w1.weapon === 'fists' && w2.weapon === 'pistol' && w3.weapon === 'smg' && wq.weapon === 'shotgun' && w4.weapon === 'fists' && w2.hudWeapon === 'Pistole', { w1: w1.weapon, w2: w2.weapon, w3: w3.weapon, wq: wq.weapon, w4: w4.weapon });

  await page.evaluate(() => { const w = window.__webgta; const c = w.player.controller; const cam = w.player.camera; cam.yaw = Math.PI + 0.6; cam.pitch = -0.05; c.teleport(-24, 0.16, 10, Math.PI); });
  await sleep(500);
  const cBefore = await combat();
  await page.mouse.move(512, 320); await page.mouse.down(); await sleep(200); await page.mouse.up(); await sleep(900);
  const cAfter = await combat();
  check('combat: Linksklick schießt, Munition zählt runter, HUD folgt', cAfter.mag === cBefore.mag - 1 && cAfter.hudAmmo.startsWith(String(cAfter.mag)), { before: cBefore.mag, after: cAfter.mag, hud: cAfter.hudAmmo });
  await page.keyboard.press('r'); await sleep(400);
  const reloadStart = await combat();
  await page.waitForFunction(() => window.__webgta.player.combat.getHudState().reloading === false, null, { timeout: 30000 }).catch(() => {});
  const reloadEnd = await combat();
  check('combat: R lädt nach (Magazin voll, Reserve sinkt)', reloadStart.reloading === true && reloadEnd.mag === 12 && reloadEnd.reserve < cBefore.reserve, { started: reloadStart.reloading, end: { mag: reloadEnd.mag, reserve: reloadEnd.reserve } });

  // Treffer auf Fußgänger über das Zielregister
  await page.evaluate(() => {
    const w = window.__webgta; const c = w.player.controller; const arr = w.player.targets.targets ?? [];
    let best = null; let bd = 1e9;
    for (const x of arr) {
      if (!x.alive || !String(x.id).startsWith('npc-ped')) continue;
      const d = Math.hypot(x.center.x - c.position.x, x.center.z - c.position.z);
      if (d < 90 && d < bd) { bd = d; best = x; }
    }
    if (best) { c.teleport(best.center.x, 0, best.center.z + 5, Math.PI); window.__e2ePed = best.id; }
  });
  await sleep(1500);
  let pedHit = false; let pedDetail = null;
  for (let attempt = 0; attempt < 3 && !pedHit; attempt += 1) {
    await page.evaluate(() => {
      const w = window.__webgta; const p = w.player; const c = p.controller; const cam = p.camera;
      const t = p.targets.get(window.__e2ePed);
      if (!t) return;
      const dx = t.center.x - c.position.x; const dz = t.center.z - c.position.z;
      cam.yaw = Math.atan2(dx, dz); cam.pitch = Math.atan2(t.center.y - (c.position.y + 1.62), Math.hypot(dx, dz));
    });
    await page.mouse.down(); await sleep(150); await page.mouse.up(); await sleep(1500);
    pedDetail = await stateOf(page, () => {
      const w = window.__webgta; const tr = w.getState().traffic;
      return { pedsDown: tr.pedsDown, wanted: w.police.getDebugState(), stars: document.querySelectorAll('.wg-wanted__stars .is-active').length };
    });
    pedHit = pedDetail.pedsDown > 0 || pedDetail.wanted.level > 0;
  }
  check('combat: Treffer auf Fußgänger (Zielregister) löst Fahndung aus', pedHit, pedDetail);
  await shot(page, '15-schuss-ped.png');

  // Fahndung kühlt ab (weit weg von der Polizei)
  await page.evaluate(() => { window.__webgta.player.controller.teleport(-24, 0.16, 10, Math.PI); });
  const heatStart = (await combat()).wanted;
  let cooled = null;
  if (heatStart.level > 0) {
    for (let i = 0; i < 40; i += 1) {
      await sleep(2000);
      cooled = (await combat());
      if (cooled.wanted.level === 0) break;
    }
  }
  if (heatStart.level > 0) {
    check('combat: Fahndung kühlt ab (Sterne verschwinden)', cooled && cooled.wanted.level === 0 && cooled.stars === 0, { start: heatStart.level, end: cooled?.wanted.level, heat: cooled?.wanted.heat });
  } else {
    info('combat: Fahndung abkühlen', 'Kampf', 'Kein Fahndungslevel aktiv (Treffer verfehlt) – nicht geprüft.');
  }

  // 6. Verkehr, Fußgänger, Presets
  await sleep(2500);
  const traf = await stateOf(page, () => {
    const w = window.__webgta; const s = w.getState(); const c = w.player.controller;
    const cols = c.colliders ?? [];
    const inside = (x, z) => cols.some((b) => x > b.minX + 0.3 && x < b.maxX - 0.3 && z > b.minZ + 0.3 && z < b.maxZ - 0.3);
    const arr = w.player.targets.targets ?? [];
    const cars = arr.filter((x) => String(x.id).startsWith('npc-car:') && x.alive && Math.hypot(x.center.x - c.position.x, x.center.z - c.position.z) < 70);
    const peds = arr.filter((x) => String(x.id).startsWith('npc-ped:') && x.alive && Math.hypot(x.center.x - c.position.x, x.center.z - c.position.z) < 70);
    const ts = w.trafficSystem;
    const carsAll = ts.cars.cars.filter((x) => x.active);
    return {
      preset: s.preset, trafficPreset: s.traffic.preset, maxCars: s.traffic.maxCars, maxPeds: s.traffic.maxPeds,
      cars: s.traffic.cars, peds: s.traffic.pedsWalking + s.traffic.pedsFleeing,
      activePools: { cars: carsAll.length, peds: ts.pedestrians.peds.filter((x) => x.active).length },
      carsInBox: cars.filter((x) => inside(x.center.x, x.center.z)).map((x) => x.id),
      pedsInBox: peds.filter((x) => inside(x.center.x, x.center.z)).map((x) => x.id),
      checked: { cars: cars.length, peds: peds.length },
      stoppedAtSignal: carsAll.filter((x) => x.state === 'drive' && x.conn === null && x.speed < 0.6 && x.lane && x.laneLen - x.laneS < 14).length,
    };
  });
  check('traffic: Autos und Fußgänger sind aktiv', traf.cars > 0 && traf.peds > 0, { cars: traf.cars, peds: traf.peds, preset: traf.preset });
  check('traffic: keine NPC-Autos/Fußgänger in Gebäude-Kollisionsboxen (Umkreis 70 m)', traf.carsInBox.length === 0 && traf.pedsInBox.length === 0, { checked: traf.checked, carsInBox: traf.carsInBox, pedsInBox: traf.pedsInBox });
  info('traffic: Haltende Autos an Ampeln (Momentaufnahme)', 'Verkehr', `${traf.stoppedAtSignal} an signalisierten Haltelinien`);
  await shot(page, '11-verkehr.png');

  // Pause + Preset Low + Lautstärke
  await page.keyboard.press('Escape'); await sleep(800);
  const pause = await stateOf(page, () => ({ playing: window.__webgta.ui.isPlaying, pauseHidden: document.querySelector('.wg-menu--pause').hidden }));
  check('menu: ESC öffnet die Pause', pause.playing === false && pause.pauseHidden === false, pause);
  await shot(page, '12-pause.png');
  await page.click('.wg-menu--pause [data-wg-tab="settings"]'); await sleep(300);
  await page.click('.wg-menu--pause [data-wg-preset="low"]'); await sleep(2000);
  const low = await stateOf(page, () => {
    const s = window.__webgta.getState();
    return { preset: s.preset, maxCars: s.traffic.maxCars, maxPeds: s.traffic.maxPeds, cars: s.traffic.cars, peds: s.traffic.pedsWalking + s.traffic.pedsFleeing, settings: JSON.parse(localStorage.getItem('nebelhafen.save.v1') ?? '{}').settings };
  });
  check('preset: Umschalten auf Low ändert Verkehrsdichte und Einstellung', low.preset === 'low' && low.maxCars < traf.maxCars && low.maxPeds < traf.maxPeds && low.settings?.preset === 'low', low);
  await page.evaluate(() => { const s = document.querySelector('.wg-menu--pause .wg-vol-slider'); s.value = '40'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(400);
  const vol = await stateOf(page, () => ({ volume: window.__webgta.save.state.settings.volume, label: document.querySelector('.wg-menu--pause .wg-vol-value')?.textContent }));
  check('menu: Lautstärke-Regler ändert Einstellung', vol.volume === 0.4 && vol.label === '40 %', vol);
  await shot(page, '13-low-pause.png');
  await page.keyboard.press('Escape'); await sleep(600);
  const resumed = await stateOf(page, () => ({ playing: window.__webgta.ui.isPlaying, pauseHidden: document.querySelector('.wg-menu--pause').hidden }));
  check('menu: ESC schließt die Pause', resumed.playing === true && resumed.pauseHidden === true, resumed);

  // Save: Pause schreibt localStorage
  await page.keyboard.press('Escape'); await sleep(700);
  const saved = await stateOf(page, () => {
    const raw = localStorage.getItem('nebelhafen.save.v1');
    let parsed = null; try { parsed = JSON.parse(raw); } catch { /* ignore */ }
    return { key: 'nebelhafen.save.v1', exists: typeof raw === 'string', bytes: raw?.length ?? 0, version: parsed?.version, keys: parsed ? Object.keys(parsed) : [] };
  });
  check('save: Pause schreibt Spielstand in localStorage (nebelhafen.save.v1)', saved.exists && typeof saved.version === 'number' && saved.version >= 1 && saved.keys.includes('player') && saved.keys.includes('settings'), saved);
  await page.keyboard.press('Escape'); await sleep(500);

  // Save-Roundtrip: Position + Einstellungen + Anzeige
  await page.evaluate(() => { window.__webgta.player.controller.teleport(12, 0.16, 22, Math.PI); });
  await sleep(1200);
  await page.keyboard.press('Escape'); await sleep(800);
  await page.keyboard.press('Escape'); await sleep(300);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitReady(page);
  const menu2 = await stateOf(page, () => ({
    continueHidden: document.querySelector('.wg-start-continue').hidden,
    preset: window.__webgta.getState().preset,
    volLabel: document.querySelector('.wg-menu--start .wg-vol-value')?.textContent,
    startPreset: document.querySelector('.wg-menu--start [data-wg-preset].is-active')?.getAttribute('data-wg-preset'),
  }));
  check('save: nach Neuladen erscheint „Weiter" mit gespeicherten Einstellungen', menu2.continueHidden === false && menu2.preset === 'low' && menu2.volLabel === '40 %' && menu2.startPreset === 'low', menu2);
  await shot(page, '14-weiter-menue.png');
  await page.click('.wg-start-continue'); await sleep(2000);
  const cont1 = await stateOf(page, () => {
    const w = window.__webgta; const c = w.player.controller;
    return { playing: w.ui.isPlaying, x: +c.position.x.toFixed(1), z: +c.position.z.toFixed(1), preset: w.getState().preset, volume: w.save.state.settings.volume, tutorial: !document.querySelector('.wg-tutorial').hidden };
  });
  check('save: „Weiter" setzt Position, Preset, Lautstärke und Tutorial', cont1.playing && Math.abs(cont1.x - 12) < 1 && Math.abs(cont1.z - 22) < 1 && cont1.preset === 'low' && cont1.volume === 0.4 && cont1.tutorial, cont1);

  // Save-Inhalt in localStorage ändern und „Weiter" erneut prüfen (H2: auf neuem main behoben)
  // Wichtig: zuerst pausieren, denn beim pagehide speichert die Seite automatisch und
  // würde die Änderung sonst wieder überschreiben.
  await page.keyboard.press('Escape'); await sleep(700);
  if (await page.evaluate(() => document.querySelector('.wg-menu--pause')?.hidden !== false)) {
    await page.evaluate(() => document.querySelector('.wg-pause-btn')?.click());
    await sleep(600);
  }
  await page.waitForFunction(() => document.querySelector('.wg-menu--pause')?.hidden === false, null, { timeout: 10000 });
  const pausedForEdit = await stateOf(page, () => ({ playing: window.__webgta.ui.isPlaying, pauseHidden: document.querySelector('.wg-menu--pause').hidden }));
  check('save: Pause vor Spielstand-Bearbeitung aktiv (kein Autosave beim Neuladen)', pausedForEdit.playing === false && pausedForEdit.pauseHidden === false, pausedForEdit);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('nebelhafen.save.v1'));
    s.player.x = 12; s.player.z = 22; s.player.health = 61; s.player.armor = 17; s.player.cash = 1234;
    s.weapons.active = 'smg'; s.weapons.owned = ['fists', 'pistol', 'smg']; s.weapons.slots.smg = { magazine: 7, reserve: 50 };
    s.wanted = { level: 2, heat: 0.3, inPursuit: true };
    s.time = { hours: 9.5, day: 2 };
    s.vehicle = { id: null, name: null, health: 0, x: 0, y: 0, z: 0, heading: 0 };
    localStorage.setItem('nebelhafen.save.v1', JSON.stringify(s));
  });
  await sleep(200);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitReady(page);
  await page.click('.wg-start-continue');
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  // Sofort pausieren: verhindert, dass die Polizei den Spieler mit 2 Sternen während der Prüfung festnimmt (Gefängnis-Dialog blockiert sonst den Neustart-Knopf).
  await page.evaluate(() => document.querySelector('.wg-pause-btn')?.click());
  await page.waitForFunction(() => document.querySelector('.wg-menu--pause')?.hidden === false, null, { timeout: 10000 });
  await sleep(500);
  const cont2 = await stateOf(page, () => {
    const w = window.__webgta; const c = w.player.controller;
    return {
      actual: { stats: c.getStats(), weapon: w.player.combat.getHudState(), wantedLevel: w.police.getDebugState().level, hours: +w.getState().hours.toFixed(1), player: [+c.position.x.toFixed(1), +c.position.z.toFixed(1)] },
      hud: { cash: document.querySelector('.wg-cash')?.textContent, health: document.querySelector('.wg-bar--health .wg-bar-value')?.textContent, weapon: document.querySelector('.wg-weapon__name')?.textContent, ammo: document.querySelector('.wg-weapon__ammo')?.textContent, stars: document.querySelectorAll('.wg-wanted__stars .is-active').length },
    };
  });
  await shot(page, '22-weiter-abgleich.png');
  check(
    'save: „Weiter" stellt auch die Simulation wieder her (Leben, Rüstung, Geld, Waffe, Munition, Fahndung)',
    'Save',
    cont2.actual.stats.cash === 1234 && cont2.actual.stats.health === 61 && cont2.actual.stats.armor === 17 && cont2.actual.weapon.weaponId === 'smg' && cont2.actual.weapon.magazine === 7 && cont2.actual.weapon.reserve === 50 && cont2.actual.wantedLevel === 2 && Math.abs(cont2.actual.player[0] - 12) < 1 && Math.abs(cont2.actual.player[1] - 22) < 1,
    cont2,
  );
  checks[checks.length - 1].expected = 'Simulation übernimmt gespeicherte Werte (Geld 1234, Leben 61, Rüstung 17, SMG 7/50, 2 Sterne)';
  checks[checks.length - 1].actual = cont2;

  // 7. Neustart + frisches Spiel: HUD vs. echte Simulation (H1/M1: auf neuem main behoben)
  await page.evaluate(() => { if (document.querySelector('.wg-menu--pause')?.hidden !== false) document.querySelector('.wg-pause-btn')?.click(); }); await sleep(400);
  await page.evaluate(() => document.querySelector('.wg-pause-tab[data-wg-tab="save"]')?.click()); await sleep(250);
  await page.click('.wg-pause-restart'); await sleep(300);
  await page.click('.wg-confirm-yes'); await sleep(1800);
  const fresh = await stateOf(page, () => {
    const w = window.__webgta; const c = w.player.controller;
    return {
      playing: w.ui.isPlaying, player: { x: +c.position.x.toFixed(1), z: +c.position.z.toFixed(1) }, hours: +w.getState().hours.toFixed(2),
      combatWeapon: w.player.combat.getHudState().weaponId, combatMag: w.player.combat.getHudState().magazine, combatReserve: w.player.combat.getHudState().reserve, armor: c.getStats().armor, hudWeapon: document.querySelector('.wg-weapon__name')?.textContent, hudArmor: document.querySelector('.wg-bar-row--armor .wg-bar-value')?.textContent,
      hudCash: document.querySelector('.wg-cash')?.textContent, hudWeaponAmmo: document.querySelector('.wg-weapon__ammo')?.textContent,
      saveWeapon: JSON.parse(localStorage.getItem('nebelhafen.save.v1') ?? '{}').weapons?.active,
    };
  });
  check('restart: Neustart setzt Position, Zeit und HUD zurück', fresh.playing && Math.abs(fresh.player.x + 24) < 1.5 && Math.abs(fresh.player.z - 10) < 1.5 && fresh.hudCash === '$300' && fresh.hours < 18, fresh);
  check(
    'restart: HUD-Waffe entspricht der echten Waffe im Kampfsystem (Kestrel 9 / Pistole 12/24)',
    'Neustart',
    fresh.hudWeapon === 'Kestrel 9' && fresh.combatWeapon === 'pistol' && fresh.combatMag === 12 && fresh.combatReserve === 24 && fresh.armor === 0 && fresh.hudArmor === '0',
    { hudWeapon: fresh.hudWeapon, combatWeapon: fresh.combatWeapon, combatMag: fresh.combatMag, combatReserve: fresh.combatReserve, armor: fresh.armor, hudArmor: fresh.hudArmor, saveWeapon: fresh.saveWeapon },
  );
  // Erster Schuss im frischen Spiel
  await page.mouse.move(512, 320); await page.mouse.down(); await sleep(200); await page.mouse.up(); await sleep(1200);
  const firstShot = await stateOf(page, () => {
    const w = window.__webgta;
    return { mag: w.player.combat.getHudState().magazine, weapon: w.player.combat.getHudState().weaponId, hudWeapon: document.querySelector('.wg-weapon__name')?.textContent, hudAmmo: document.querySelector('.wg-weapon__ammo')?.textContent, wantedHeat: w.police.getDebugState().heat };
  });
  checks[checks.length - 2].firstShot = firstShot;
  await shot(page, '26-frisch-schuss.png');

  // Neustart aus dem Fahrzeug (H1: auf neuem main behoben)
  await page.evaluate(() => { const w = window.__webgta; w.player.controller.teleport(-22.5, 0.16, 8.2, Math.PI); });
  await sleep(1400);
  await page.keyboard.press('f'); await sleep(1300);
  await page.keyboard.down('w'); await sleep(2000); await page.keyboard.up('w');
  await page.keyboard.press('Escape'); await sleep(700);
  await page.evaluate(() => document.querySelector('.wg-pause-tab[data-wg-tab="save"]')?.click()); await sleep(250);
  await page.click('.wg-pause-restart'); await sleep(300);
  await page.click('.wg-confirm-yes'); await sleep(1600);
  const restartCar = await stateOf(page, () => {
    const w = window.__webgta; const s = w.getState();
    return { activeId: s.vehicle.activeId, onFoot: s.vehicle.onFoot, rigVisible: w.player.rig.root.visible, hudVehicleHidden: document.querySelector('.wg-vehicle').hidden, playerTeleport: [+w.player.controller.position.x.toFixed(1), +w.player.controller.position.z.toFixed(1)], toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent) };
  });
  await shot(page, '27-neustart-im-auto.png');
  check(
    'restart: Neustart aus einem Fahrzeug heraus setzt Fahrzeug/Spieler zurück (zu Fuß am Start)',
    'Neustart',
    restartCar.activeId === null && restartCar.onFoot === true && restartCar.rigVisible === true && restartCar.hudVehicleHidden === true,
    restartCar,
  );
  await page.keyboard.press('f'); await sleep(1200); // wieder aussteigen, falls noch im Auto

  // 8. Performance + Speicher/Chunks
  const perf = await page.evaluate(async () => {
    const w = window.__webgta;
    const raf = () => new Promise((r) => requestAnimationFrame((t) => r(t)));
    let frames = 0; const t0 = performance.now(); const end = t0 + 10000;
    while (performance.now() < end) { await raf(); frames += 1; }
    const dt = (performance.now() - t0) / 1000;
    const s = w.getState();
    return { realFps: +(frames / dt).toFixed(2), sec: +dt.toFixed(1), reportedFps: +s.fps.toFixed(1), preset: s.preset, drawCalls: s.drawCalls, triangles: s.triangles, chunks: s.world.chunksLoaded, worldMemory: s.world.memory };
  });
  info('performance: echte rAF-Bildrate über 10 s (Software-Renderer der VM)', 'Performance', perf);
  check(
    'performance: FPS-Anzeige des Spiels zeigt die echte Bildrate (nicht gedeckelt bei 10)',
    'Performance',
    perf.reportedFps < 10 || perf.realFps >= 9.5,
    { realFps: perf.realFps, reportedFps: perf.reportedFps },
  );

  if (!SKIP_LEAK) {
    const snap = () => stateOf(page, () => {
      const w = window.__webgta; const s = w.getState(); const mem = performance.memory;
      return { chunks: s.world.chunksLoaded, geos: s.world.memory.geometries, tex: s.world.memory.textures, targets: w.player.targets.count, poolCars: w.trafficSystem.cars.cars.length, poolPeds: w.trafficSystem.pedestrians.peds.length, vehicles: s.vehicle.vehicles, heapMB: mem ? +(mem.usedJSHeapSize / 1048576).toFixed(1) : null };
    });
    const beforeLeak = await snap();
    await page.evaluate(() => { const w = window.__webgta; w.player.controller.teleport(-22.5, 0.16, 8.2, Math.PI); });
    await sleep(1400);
    await page.keyboard.press('f'); await sleep(1400);
    await page.keyboard.down('w'); await page.keyboard.down('a');
    await sleep(LEAK_SECONDS * 1000);
    await page.keyboard.up('w'); await page.keyboard.up('a');
    await sleep(1000);
    const afterLeak = await snap();
    await shot(page, '28-nach-60s-fahrt.png');
    check(
      'performance: kein Speicher-/Chunk-Leak nach Fahrt (Chunks konstant, Heap/Pools stabil)',
      'Performance',
      Math.abs(afterLeak.chunks - beforeLeak.chunks) <= 2 && afterLeak.poolCars === beforeLeak.poolCars && afterLeak.poolPeds === beforeLeak.poolPeds && (beforeLeak.heapMB === null || afterLeak.heapMB - beforeLeak.heapMB < 30),
      { before: beforeLeak, after: afterLeak, seconds: LEAK_SECONDS },
    );
  } else {
    info('performance: 60-s-Fahrtest', 'Performance', 'Übersprungen (WEBGTA_SKIP_LEAK=1).');
  }

  // 9. Missionen (auf neuem main vorhanden: Nachtkurier, Küstenjagd, Schmutzige Fracht)
  const missions = await page.evaluate(() => ({ hasModule: !!window.__webgta.missions, debugKeys: Object.keys(window.__webgta).filter((k) => /mission/i.test(k)) }));
  check('missions: Missionsmodul vorhanden (window.__webgta.missions)', 'Missionen', missions.hasModule === true, missions);
  if (missions.hasModule) {
    const mstate = () => stateOf(page, () => {
      const w = window.__webgta; const m = w.missions.getDebugState(); const v = w.getState().vehicle;
      return {
        activeId: m.activeId, statuses: m.statuses, cp: m.checkpointIndex, timeLeft: m.timeLeftSec, retry: m.retryMissionId,
        vehicle: v.activeId, cash: w.player.controller.getStats().cash,
        hud: { missionHidden: document.querySelector('.wg-mission')?.hidden, title: document.querySelector('.wg-mission__title')?.textContent, msg: document.querySelector('.wg-mission__msg')?.textContent, timer: document.querySelector('.wg-mission__timer')?.textContent },
        toasts: Array.from(document.querySelectorAll('.wg-toast')).map((t) => t.textContent),
      };
    });
    const tpCar = async (x, z, minCp) => {
      await page.evaluate(({ x, z }) => { const w = window.__webgta; const a = w.missions.vehicles.active; if (a) a.physics.reset(x, z, 0); }, { x, z });
      if (minCp !== undefined) {
        await page.waitForFunction((n) => (window.__webgta.missions.getDebugState().checkpointIndex ?? 0) >= n, minCp, { timeout: 30000 }).catch(() => {});
      } else {
        await page.waitForFunction(() => window.__webgta.missions.getDebugState().activeId === null, null, { timeout: 30000 }).catch(() => {});
      }
      await sleep(300);
    };
    await page.evaluate(() => { const w = window.__webgta; w.missions.cancelMission(); const a = w.missions.vehicles.active; if (a) w.missions.vehicles.exitVehicle(); w.player.controller.teleport(-156.5, 0.3, -78, 0); });
    await page.waitForFunction(() => {
      const el = document.querySelector('.wg-mission-hint');
      return !!el && !el.hidden && /E: „Nachtkurier“ starten/.test(el.textContent ?? '');
    }, null, { timeout: 20000 }).catch(() => {});
    const nearDelivery = await mstate();
    const missionHint = await page.evaluate(() => {
      const el = document.querySelector('.wg-mission-hint');
      return { hidden: el?.hidden ?? true, text: el?.textContent ?? '' };
    });
    check('missions: Startmarker zeigt Hinweis „E: Nachtkurier starten“', 'Missionen', !missionHint.hidden && /E: „Nachtkurier“ starten/.test(missionHint.text), missionHint);
    const cashBefore = nearDelivery.cash;
    await page.keyboard.press('e');
    await page.waitForFunction(() => window.__webgta.missions.getDebugState().activeId === 'delivery', null, { timeout: 20000 }).catch(() => {});
    await sleep(400);
    const delStart = await mstate();
    check('missions: E startet „Nachtkurier“ (Fahrzeug da, HUD + Timer sichtbar)', 'Missionen', delStart.activeId === 'delivery' && delStart.vehicle !== null && delStart.hud.missionHidden === false && delStart.timeLeft > 0 && /Paket ausliefern/.test(delStart.hud.msg ?? ''), delStart);
    await shot(page, '32-mission-gestartet.png');
    // Ziele per Debug-Teleport des aktiven Missionsfahrzeugs anfahren (Checkpoint-Logik läuft normal).
    await tpCar(-160, 240, 1); const cp1 = await mstate();
    check('missions: Checkpoint 1/3 (Eisenkai) zählt und zeigt Fortschritt', 'Missionen', cp1.cp >= 1 && cp1.activeId === 'delivery' && /Checkpoint 1\/3/.test(cp1.hud.msg ?? ''), cp1.hud);
    await tpCar(160, 320, 2); const cp2 = await mstate();
    check('missions: Checkpoint 2/3 (Lagunenallee) zählt', 'Missionen', cp2.cp >= 2 && cp2.activeId === 'delivery' && /Checkpoint 2\/3|Ziel: Grand Lagoon Hotel/.test(cp2.hud.msg ?? ''), cp2.hud);
    await page.screenshot({ path: path.resolve(__dirname, 'screenshots', '32-mission-checkpoint.png') });
    await tpCar(280, 320); const delDone = await mstate();
    const reward = delDone.cash - cashBefore;
    check('missions: Ziel erreicht → Mission abgeschlossen, Belohnung gutgeschrieben, Save aktualisiert', 'Missionen', delDone.activeId === null && delDone.statuses.delivery === 'completed' && reward >= 300 && reward <= 600 && delDone.hud.missionHidden === true && delDone.toasts.some((t) => /Mission geschafft: Nachtkurier/.test(t)), { reward, cashBefore, cashAfter: delDone.cash, toasts: delDone.toasts });
    await page.screenshot({ path: path.resolve(__dirname, 'screenshots', '33-mission-fertig.png') });
    // Rennen starten und per Fahrzeugzerstörung scheitern lassen, dann Schnell-Neustart per E.
    await page.evaluate(() => { const w = window.__webgta; const a = w.missions.vehicles.active; if (a) w.missions.vehicles.exitVehicle(); w.player.controller.teleport(220, 0.3, 462, 0); });
    await sleep(1800);
    await page.keyboard.press('e');
    await page.waitForFunction(() => window.__webgta.missions.getDebugState().activeId === 'race', null, { timeout: 20000 }).catch(() => {});
    await sleep(400);
    const raceStart = await mstate();
    check('missions: E startet „Küstenjagd“ (Rennen, 8 Checkpoints, Timer)', 'Missionen', raceStart.activeId === 'race' && raceStart.vehicle !== null && raceStart.hud.missionHidden === false && /8 Checkpoints/.test(raceStart.hud.msg ?? ''), raceStart.hud);
    await page.evaluate(() => { const w = window.__webgta; const a = w.missions.vehicles.active; if (a) a.physics.applyDamage(500); });
    await page.waitForFunction(() => {
      const m = window.__webgta.missions.getDebugState();
      const toast = Array.from(document.querySelectorAll('.wg-toast')).some((t) => /Mission fehlgeschlagen: Fahrzeug zerstört/.test(t.textContent ?? ''));
      return m.activeId === null && m.statuses.race === 'failed' && toast;
    }, null, { timeout: 30000 }).catch(() => {});
    const raceFail = await mstate();
    check('missions: Fehlschlag „Fahrzeug zerstört“ zeigt Meldung und Retry-Hinweis', 'Missionen', raceFail.activeId === null && raceFail.statuses.race === 'failed' && raceFail.retry === 'race' && raceFail.toasts.some((t) => /Mission fehlgeschlagen: Fahrzeug zerstört/.test(t)), { statuses: raceFail.statuses, retry: raceFail.retry, toasts: raceFail.toasts });
    await page.screenshot({ path: path.resolve(__dirname, 'screenshots', '35-mission-fehlgeschlagen.png') });
    await page.keyboard.press('e');
    await page.waitForFunction(() => {
      const m = window.__webgta.missions.getDebugState();
      return m.activeId === 'race' && m.statuses.race === 'active';
    }, null, { timeout: 20000 }).catch(() => {});
    await sleep(400);
    const raceRetry = await mstate();
    check('missions: E im Retry-Fenster startet die Mission direkt neu', 'Missionen', raceRetry.activeId === 'race' && raceRetry.statuses.race === 'active' && raceRetry.timeLeft > 0, { activeId: raceRetry.activeId, timeLeft: raceRetry.timeLeft });
    await page.evaluate(() => { const w = window.__webgta; w.missions.cancelMission(); const a = w.missions.vehicles.active; if (a) w.missions.vehicles.exitVehicle(); });
    await sleep(500);
  }
  check('assets: alle Welt-Assets geladen, keine fehlgeschlagen', 'Assets', load.assetsLoaded > 0 && (load.assetsFailed?.length ?? 0) === 0, { assets: load.assets, failed: load.assetsFailed });

  const errors = {
    consoleErrors: logs.consoleErrors.slice(0, 10),
    pageErrors: logs.pageErrors.slice(0, 10),
    failedRequests: [...new Set(logs.failedRequests)].filter((u) => !/net::ERR_ABORTED/.test(u)).slice(0, 10),
    httpErrors: [...new Set(logs.httpErrors)].slice(0, 10),
  };
  check('console: keine Konsolenfehler/Seitenfehler im Desktop-Durchlauf', 'Laden', errors.consoleErrors.length === 0 && errors.pageErrors.length === 0, errors);
  check('network: keine fehlgeschlagenen Anfragen / 4xx-5xx im Desktop-Durchlauf', 'Assets', errors.failedRequests.length === 0 && errors.httpErrors.length === 0, { failed: errors.failedRequests, http: errors.httpErrors });

  await context.close();
  return { loadMs, errors };
}

// ---------------------------------------------------------------- Touch

function layoutProbe(page) {
  return page.evaluate(() => {
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: +r.x.toFixed(0), y: +r.y.toFixed(0), w: +r.width.toFixed(0), h: +r.height.toFixed(0) }; };
    const root = document.querySelector('.wg-ctl');
    const stick = box(root?.querySelector('.wg-ctl__stick'));
    const btns = Array.from(root?.querySelectorAll('.wg-ctl-btn') ?? []).map((b) => ({ id: b.dataset.touchId, ...box(b) })).filter((b) => b.w > 0 && b.h > 0);
    const rects = [{ id: 'stick', ...stick }, ...btns];
    const overlaps = [];
    for (let i = 0; i < rects.length; i += 1) for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i]; const b = rects[j];
      if (a.w > 0 && b.w > 0 && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) overlaps.push(`${a.id}×${b.id}`);
    }
    const vp = { w: innerWidth, h: innerHeight };
    const outOfView = rects.filter((r) => r.w === 0 || r.x < 0 || r.y < 0 || r.x + r.w > vp.w || r.y + r.h > vp.h).map((r) => r.id);
    const mini = box(document.querySelector('.wg-minimap__canvas'));
    const miniOverlap = mini && stick.w > 0 && mini.x < stick.x + stick.w && mini.x + mini.w > stick.x && mini.y < stick.y + stick.h && mini.y + mini.h > stick.y;
    return { vp, rootVisible: root?.getAttribute('data-visible'), rootEnabled: root?.classList.contains('is-enabled'), stick, buttons: btns, overlaps, outOfView, minimap: mini, miniOverlap, touchVisible: window.__webgta.ui.isTouchVisible, hudTouch: document.querySelector('.wg-hud')?.classList.contains('wg-hud--touch') };
  });
}

async function runTouch(browser) {
  const logs = { consoleErrors: [], pageErrors: [] };
  // A) Auto-Erkennung im Touch-Kontext (pointer: coarse, maxTouchPoints > 0, Desktop-UA der VM)
  {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => logs.pageErrors.push(String(e).slice(0, 300)));
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitReady(page);
    const auto = await page.evaluate(() => ({ coarse: matchMedia('(pointer: coarse)').matches, maxTouchPoints: navigator.maxTouchPoints, touchDeviceFlag: window.__webgta.ui.touchDevice, ua: navigator.userAgent.slice(0, 40) }));
    // Startmenü ist im Querformat seit v7.1 (3 Slots + Transfer) scrollbar: Knopf per Klick auslösen.
    await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
    await page.waitForFunction(() => window.__webgta.ui.isPlaying === true, null, { timeout: 30000 }).catch(() => {});
    await sleep(1500);
    const playingAuto = await page.evaluate(() => ({ rootVisible: document.querySelector('.wg-ctl')?.getAttribute('data-visible'), touchVisible: window.__webgta.ui.isTouchVisible }));
    check('touch: „Auto" zeigt die Touch-Steuerung auf Touch-Geräten ohne mobile User-Agent-Kennung', 'Touch', auto.touchDeviceFlag === true && playingAuto.rootVisible === 'true', { ...auto, playingAuto });
    await ctx.close();
  }

  // B) Touch-Steuerung im Handy-Viewport (Modus „An" über das Startmenü)
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const l = attachLogs(page);
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitReady(page);
  const cdp = await ctx.newCDPSession(page);
  const tap = async (sel) => {
    const r = await page.evaluate((s) => {
      const el = document.querySelector(s);
      const b = el.getBoundingClientRect();
      if (b.y < 0 || b.y + b.height > innerHeight) {
        let node = el.parentElement;
        while (node) {
          const cs = getComputedStyle(node);
          if (/(auto|scroll)/.test(cs.overflowY) && node.scrollHeight > node.clientHeight + 1) {
            node.scrollTop += b.y - (node.getBoundingClientRect().top + node.clientHeight / 2);
            break;
          }
          node = node.parentElement;
        }
        window.scrollTo(0, 0);
      }
      const nb = el.getBoundingClientRect();
      return { x: nb.x + nb.width / 2, y: nb.y + nb.height / 2 };
    }, sel);
    await page.touchscreen.tap(r.x, r.y);
  };
  const btn = (sel) => page.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, sel);
  const holdTouch = async (x, y, ms, id = 1) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id }] });
    await sleep(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const pos = () => page.evaluate(() => {
    const w = window.__webgta; const c = w.player.controller; const v = w.getState().vehicle;
    const car = v.list.find((e) => e.id === v.activeId);
    return { x: +c.position.x.toFixed(2), z: +c.position.z.toFixed(2), activeId: v.activeId, speed: car ? +v.speedKmh.toFixed(1) : 0, weapon: w.player.combat.getHudState().weaponId };
  });

  await tap('.wg-menu--start [data-wg-touch="on"]'); await sleep(400);
  await shot(page, '16-touch-start-844x390.png');
  await tap('.wg-start-new'); await sleep(1600);
  const land = await layoutProbe(page);
  check('touch 844x390: Joystick + 10 Buttons sichtbar, im Viewport, ohne Überlappung', land.rootVisible === 'true' && land.rootEnabled === true && land.buttons.length === 10 && land.buttons.every((b) => b.w >= 40 && b.h >= 36) && land.stick.w >= 80 && land.overlaps.length === 0 && land.outOfView.length === 0 && land.miniOverlap === false, { overlaps: land.overlaps, outOfView: land.outOfView, stick: land.stick, buttonMin: land.buttons.map((b) => `${b.w}x${b.h}`).sort()[0], miniOverlap: land.miniOverlap });
  await shot(page, '17-touch-landscape.png');

  const walk = await btn('.wg-ctl-btn--nitro');
  const p0 = await pos();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: walk.x, y: walk.y, id: 1 }] });
  await sleep(400);
  const gasActive = await page.evaluate(() => document.querySelector('.wg-ctl-btn--nitro')?.classList.contains('is-active'));
  await sleep(2800);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const p1 = await pos();
  check('touch: Sprint-Button (gehalten) bewegt den Spieler zu Fuß', gasActive === true && Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.3, { gasActive, p0, p1 });
  await shot(page, '18-touch-gas.png');

  const stick = land.stick;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: stick.x + stick.w / 2, y: stick.y + stick.h / 2, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: stick.x + stick.w / 2, y: stick.y + stick.h / 2 - 35, id: 2 }] });
  await sleep(1800);
  const stickInfo = await page.evaluate(() => ({ active: document.querySelector('.wg-ctl__stick')?.classList.contains('is-active'), knob: document.querySelector('.wg-ctl__knob')?.style.transform }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const p2 = await pos();
  check('touch: Joystick (nach oben ziehen) bewegt den Spieler', stickInfo.active === true && Math.hypot(p2.x - p1.x, p2.z - p1.z) > 0.2, { stickInfo, p1, p2 });

  // EIN/AUS: kurzer Tap vs. Halten (bekannter Fehler H3)
  await page.evaluate(() => { window.__webgta.player.controller.teleport(-22.5, 0.16, 8.2, Math.PI); });
  await sleep(1500);
  const action = await btn('.wg-ctl-btn--action');
  const beforeTap = await pos();
  await page.touchscreen.tap(action.x, action.y); await sleep(1500);
  const afterTap = await pos();
  check('touch: kurzer Tap auf EIN/AUS steigt ins Auto ein', 'Touch', afterTap.activeId !== null, { before: beforeTap.activeId, afterTap: afterTap.activeId, hint: 'Kurzer Tap ging verloren; 900 ms Halten funktioniert (siehe naechster Check).' });
  await holdTouch(action.x, action.y, 900, 3); await sleep(1200);
  const afterHold = await pos();
  check('touch: Halten (900 ms) auf EIN/AUS steigt ins Auto ein', afterHold.activeId !== null, { activeId: afterHold.activeId });
  if (afterHold.activeId !== null) {
    // Gas im Auto (Gas-Knopf erscheint erst im Fahrzeug-Kontext)
    const gas = await btn('.wg-ctl-btn--gas');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gas.x, y: gas.y, id: 4 }] });
    await sleep(3000);
    const gasCarActive = await page.evaluate(() => document.querySelector('.wg-ctl-btn--gas')?.classList.contains('is-active'));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const driven = await pos();
    check('touch: Gas-Button bewegt das Auto', gasCarActive === true && (driven.speed > 0 || driven.activeId !== null), { gasCarActive, ...driven });
    const actionCar = await btn('.wg-ctl-btn--action');
    await holdTouch(actionCar.x, actionCar.y, 900, 5); await sleep(1200);
  }
  // Waffe: kurzer Tap vs. Halten
  const weaponBtn = await btn('.wg-ctl-btn--weapon');
  const wBefore = (await pos()).weapon;
  await page.touchscreen.tap(weaponBtn.x, weaponBtn.y); await sleep(1200);
  const wAfterTap = (await pos()).weapon;
  check('touch: kurzer Tap auf WAFFE wechselt die Waffe', wAfterTap !== wBefore, { before: wBefore, afterTap: wAfterTap });
  await holdTouch(weaponBtn.x, weaponBtn.y, 900, 6); await sleep(1200);
  const wAfterHold = (await pos()).weapon;
  check('touch: Halten (900 ms) auf WAFFE wechselt die Waffe', wAfterHold !== wAfterTap, { before: wAfterTap, afterHold: wAfterHold });

  // Pause antippen
  await tap('.wg-pause-btn'); await sleep(900);
  const pause = await page.evaluate(() => ({ playing: window.__webgta.ui.isPlaying, hidden: document.querySelector('.wg-menu--pause').hidden }));
  check('touch: Pause-Button öffnet das Pausenmenü', pause.playing === false && pause.hidden === false, pause);
  await shot(page, '19-touch-pause-landscape.png');
  await tap('.wg-pause-resume'); await sleep(800);
  const resumed = await page.evaluate(() => window.__webgta.ui.isPlaying);
  check('touch: „Weiter" im Pausenmenü ist antippbar', resumed === true, resumed);

  // Hochformat 390x844
  await page.setViewportSize({ width: 390, height: 844 }); await sleep(1300);
  const port = await layoutProbe(page);
  check('touch 390x844: Joystick + Buttons sichtbar, im Viewport, ohne Überlappung', port.rootVisible === 'true' && port.buttons.length === 10 && port.buttons.every((b) => b.w >= 44 && b.h >= 40) && port.stick.w >= 90 && port.overlaps.length === 0 && port.outOfView.length === 0 && port.miniOverlap === false, { overlaps: port.overlaps, outOfView: port.outOfView, stick: port.stick, buttonMin: port.buttons.map((b) => `${b.w}x${b.h}`).sort()[0], miniOverlap: port.miniOverlap });
  await shot(page, '20-touch-portrait.png');
  const walkP = await btn('.wg-ctl-btn--nitro');
  const pP0 = await pos();
  await holdTouch(walkP.x, walkP.y, 2500, 7); await sleep(400);
  const pP1 = await pos();
  check('touch 390x844: Sprint-Button bewegt den Spieler', Math.hypot(pP1.x - pP0.x, pP1.z - pP0.z) > 0.2 || pP1.speed > 0, { pP0, pP1 });
  await tap('.wg-pause-btn'); await sleep(900);
  const pauseP = await page.evaluate(() => ({ playing: window.__webgta.ui.isPlaying, hidden: document.querySelector('.wg-menu--pause').hidden }));
  check('touch 390x844: Pause ist antippbar', pauseP.playing === false && pauseP.hidden === false, pauseP);
  await shot(page, '21-touch-pause-portrait.png');

  check('touch: keine Konsolenfehler/Seitenfehler im Touch-Durchlauf', 'Touch', l.consoleErrors.length === 0 && l.pageErrors.length === 0 && logs.pageErrors.length === 0 && logs.consoleErrors.length === 0, { consoleErrors: l.consoleErrors.slice(0, 5), pageErrors: [...l.pageErrors, ...logs.pageErrors].slice(0, 5) });
  await ctx.close();
}

// ---------------------------------------------------------------- Main

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const startedAt = new Date().toISOString();
  let desktop = null;
  let error = null;
  try {
    desktop = await runDesktop(browser);
    await runTouch(browser);
  } catch (e) {
    error = String(e?.stack ?? e);
    console.error('E2E abgebrochen:', error);
    checks.push({ id: 'e2e: Durchlauf abgebrochen', area: 'Harness', status: 'fail', detail: String(e?.message ?? e).slice(0, 500) });
  } finally {
    await browser.close();
  }
  const summary = {
    startedAt,
    url: BASE_URL,
    checks,
    passed: checks.filter((c) => c.status === 'pass').length,
    failed: checks.filter((c) => c.status === 'fail').length,
    info: checks.filter((c) => c.status === 'info').length,
    loadMs: desktop?.loadMs ?? null,
    error,
  };
  fs.writeFileSync(RESULT_FILE, JSON.stringify(summary, null, 2));
  console.log(`\nErgebnis: ${summary.passed} bestanden, ${summary.failed} fehlgeschlagen, ${summary.info} Hinweise.`);
  console.log(`Details: ${path.relative(process.cwd(), RESULT_FILE)}`);
  process.exitCode = summary.failed > 0 || error ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
