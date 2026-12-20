// Browser-Test Polizei/Justiz/Notdienste (v6.1):
// - Gefängnis-Ablauf: Verhaftung, Szene, Zelle, Ausbruch (Lüftungsschacht), Strafe absitzen mit Geldstrafe
// - Notruf-App (110/112), Feuerwehr löst Brand, Spieler fährt Feuerwehrauto und bekommt Belohnung
// - SWAT ab 5 Sternen, kein JS-Fehler, Screenshots in docs/ (390x844 und 844x390)
// Voraussetzungen wie in e2e/README.md (playwright, chromium, laufender Dev-Server).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3030/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'notdienste-last-run.json');
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, ok, detail) {
  checks.push({ id, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 240) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Seit v5.3 hat das Handy mehrere Startseiten; App über die Seiten-Punkte suchen und öffnen. */
async function openPhoneApp(page, appId) {
  for (let i = 0; i < 8; i += 1) {
    const btn = await page.$(`.wg-phone-app[data-app="${appId}"]`);
    if (btn) {
      await btn.click();
      await sleep(350);
      return true;
    }
    const dot = await page.$(`.wg-phone__dot[data-page="${i + 1}"]`);
    if (!dot) break;
    await dot.click();
    await sleep(250);
  }
  return false;
}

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

async function screenshot(page, name) {
  const file = path.join(ROOT, 'docs', name);
  await page.screenshot({ path: file });
  return path.relative(ROOT, file);
}

async function startGame(page) {
  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1600);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());
  await sleep(300);
}

async function runViewport(browser, label, viewport, mobile) {
  const { ctx, page, logs } = await openPage(browser, viewport, mobile);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);
  await startGame(page);

  // ---------------- Gefängnis: Verhaftung → Szene → Zelle → Ausbruch ----------------
  const cashBefore = await page.evaluate(() => window.__webgta.player.controller.cash);
  await page.evaluate(() => window.__webgta.police.debugArrest(2));
  await sleep(500);
  const p1 = await page.evaluate(() => window.__webgta.prison.getDebugState());
  const overlayVisible = await page.evaluate(() => {
    const el = document.querySelector('.wg-prison');
    return !!el && el.hidden === false;
  });
  check(`${label}: Verhaftung startet Gefängnis-Szene`, p1.active === true && p1.phase === 'scene' && overlayVisible, p1);
  const weaponsOut = await page.evaluate(() => {
    const c = window.__webgta.player.combat;
    return { active: c.weaponId, pistol: c.getAmmo('pistol') };
  });
  check(`${label}: Ausrüstung konfisziert (Fäuste, Munition 0)`, weaponsOut.active === 'fists' && weaponsOut.pistol.magazine === 0 && weaponsOut.pistol.reserve === 0, weaponsOut);
  const stationDist = await page.evaluate(() => {
    const p = window.__webgta.player.controller.position;
    return Math.min(Math.hypot(p.x + 120, p.z + 120), Math.hypot(p.x + 280, p.z - 200));
  });
  // Seit v4.9 steht das begehbare Gefängnisgebäude neben dem Präsidium; bis ~60 m Entfernung sind normal.
  check(`${label}: Spieler ins Polizeipräsidium/Gefängnis teleportiert`, stationDist < 80, { stationDist: Math.round(stationDist) });
  await screenshot(page, `webgta-notdienste-gefaengnis-szene-${label}.png`);

  // Szene abspielen → Zelle (debugAdvance(8) spult real ~3,2 s vor).
  await page.evaluate(() => window.__webgta.prison.debugAdvance(8));
  await sleep(400);
  const p2 = await page.evaluate(() => window.__webgta.prison.getDebugState());
  const buttonsVisible = await page.evaluate(() => {
    const vent = document.querySelector('.wg-prison button[data-action="vent"]');
    const bribe = document.querySelector('.wg-prison button[data-action="bribe"]');
    return !!vent && !!bribe && vent.offsetParent !== null && bribe.offsetParent !== null;
  });
  check(`${label}: Zelle mit Timer und Ausbruch-Knöpfen`, p2.active === true && p2.phase === 'cell' && p2.remainingSec > 0 && buttonsVisible, { phase: p2.phase, remaining: p2.remainingSec, buttonsVisible });
  await screenshot(page, `webgta-notdienste-gefaengnis-${label}.png`);

  // Ausbruch über den Lüftungsschacht: erst hin gehen, öffnen, hineinkriechen, mit W kriechen,
  // dann im Flur selbst zur Ausgangstür laufen, öffnen und hinausgehen.
  await page.evaluate(() => { const w = window.__webgta; w.prison.debugGoto('vent'); w.prison.debugAdvance(0.05); });
  await sleep(200);
  await page.click('.wg-prison button[data-action="vent"]');
  await sleep(250);
  const ventOpened = await page.evaluate(() => window.__webgta.prison.getDebugState());
  check(`${label}: Lüftungsschacht geöffnet`, ventOpened.ventOpen === true && ventOpened.escapeMethod === null && ventOpened.nearVent === true, { ventOpen: ventOpened.ventOpen, nearVent: ventOpened.nearVent });
  await page.evaluate(() => window.__webgta.prison.debugAdvance(4));
  await page.click('.wg-prison button[data-action="vent"]');
  await sleep(250);
  const escaping = await page.evaluate(() => window.__webgta.prison.getDebugState());
  check(`${label}: Lüftungsschacht-Ausbruch gestartet`, escaping.active === true && escaping.escapeMethod === 'vent', { method: escaping.escapeMethod, stage: escaping.stage });
  await page.keyboard.down('KeyW');
  await page.evaluate(() => window.__webgta.prison.debugAdvance(20));
  await page.keyboard.up('KeyW');
  await sleep(200);
  const emerged = await page.evaluate(() => window.__webgta.prison.getDebugState());
  check(`${label}: Im Flur angekommen und selbst laufbar`, emerged.active === true && emerged.stage === 'corridor' && emerged.inCorridor === true && emerged.usedVent === true, { stage: emerged.stage, active: emerged.active, usedVent: emerged.usedVent });
  await page.evaluate(() => { const w = window.__webgta; w.prison.debugGoto('exit'); w.prison.debugAdvance(0.05); });
  await sleep(200);
  await page.click('.wg-prison button[data-action="door"]');
  await sleep(200);
  const doorOpened = await page.evaluate(() => window.__webgta.prison.getDebugState());
  check(`${label}: Ausgangstür selbst geöffnet`, doorOpened.exitOpen === true && doorOpened.nearExit === true, { exitOpen: doorOpened.exitOpen, nearExit: doorOpened.nearExit });
  await page.evaluate(() => {
    const w = window.__webgta;
    const p = w.player.controller.position;
    const siteX = p.x + 4.5;
    const siteZ = p.z + 1.6;
    w.player.controller.teleport(siteX - 4.5, p.y, siteZ - 4.2, Math.PI);
    w.prison.debugAdvance(0.2);
  });
  await sleep(300);
  const escaped = await page.evaluate(() => ({ prison: window.__webgta.prison.getDebugState(), wanted: window.__webgta.wanted() }));
  check(`${label}: Ausgebrochen, frei und ohne Fahndung`, escaped.prison.active === false && escaped.prison.escapes >= 1 && escaped.wanted.heat === 0 && escaped.prison.carReady === true, escaped);

  // Strafe absitzen → Türen öffnen, hinauslaufen, Geldstrafe bezahlt, Auto wartet.
  await page.evaluate(() => window.__webgta.police.debugArrest(1));
  await sleep(400);
  await page.evaluate(() => window.__webgta.prison.debugAdvance(8));
  const cashInCell = await page.evaluate(() => window.__webgta.player.controller.cash);
  await page.evaluate(() => window.__webgta.prison.debugAdvance(70));
  await sleep(200);
  const servedDoors = await page.evaluate(() => window.__webgta.prison.getDebugState());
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
  await sleep(300);
  const served = await page.evaluate(() => ({
    prison: window.__webgta.prison.getDebugState(),
    cash: window.__webgta.player.controller.cash,
    wanted: window.__webgta.wanted(),
    stats: window.__webgta.save.state.stats.bustedCount,
    finesPaid: window.__webgta.save.state.justice.finesPaid,
  }));
  check(`${label}: Strafe verbüßt öffnet Zellentür und Ausgang`, servedDoors.active === true && servedDoors.cellDoorOpen === true && servedDoors.exitOpen === true, { cellDoorOpen: servedDoors.cellDoorOpen, exitOpen: servedDoors.exitOpen });
  check(
    `${label}: Strafe verbüßt – frei, Geldstrafe bezahlt, keine Fahndung, Auto da`,
    served.prison.active === false && served.prison.carReady === true && served.cash === Math.max(0, cashInCell - 150) && served.wanted.heat === 0 && served.finesPaid >= 150,
    { cashInCell, cash: served.cash, finesPaid: served.finesPaid, wanted: served.wanted.heat, carReady: served.prison.carReady },
  );
  void cashBefore;

  // ---------------- Notruf-App + Feuerwehr ----------------
  await sleep(1200);
  const phoneOpen = await page.evaluate(() => window.__webgta.phone.open());
  await sleep(500);
  const appFound = await openPhoneApp(page, 'notruf');
  check(`${label}: Handy zeigt App „Notruf“`, appFound);
  await sleep(300);
  const callButtons = await page.evaluate(() => Array.from(document.querySelectorAll('.wg-phone-notruf-btn')).map((b) => b.dataset.call));
  check(`${label}: Notruf-App bietet 110/112 (Polizei, Feuerwehr, Krankenwagen)`, callButtons.includes('police') && callButtons.includes('fire') && callButtons.includes('ambulance'), callButtons);
  await screenshot(page, `webgta-notdienste-notruf-${label}.png`);
  const fireBtn = await page.$('.wg-phone-notruf-btn[data-call="fire"]');
  if (fireBtn) await fireBtn.click();
  await page.evaluate(() => window.__webgta.phone.close());
  await sleep(900);
  const fireState = await page.evaluate(() => window.__webgta.getState().emergency);
  check(
    `${label}: Feuerwehr rückt mit Feuerwehrauto an`,
    fireState.activeFires >= 1 && fireState.units.some((u) => u.kind === 'firetruck'),
    { fires: fireState.activeFires, units: fireState.units },
  );

  // Spieler fährt das Feuerwehrauto selbst zum Brand und löscht → Belohnung
  const drove = await page.evaluate(() => {
    const w = window.__webgta;
    const em = w.getState().emergency;
    const fire = em.fires.find((f) => f.active);
    const truck = w.vehicles.vehicles.find((v) => v.physics.spec.id === 'firetruck');
    if (!fire || !truck) return { ok: false };
    truck.physics.reset(fire.x, fire.z + 7, Math.PI);
    const entered = w.vehicles.enterVehicle(truck);
    return { ok: entered, fire, cash: w.player.controller.cash };
  });
  check(`${label}: Spieler kann Feuerwehrauto fahren`, drove.ok === true, drove);
  await screenshot(page, `webgta-notdienste-feuerwehr-${label}.png`);
  // Seit v4.9 steigen die Feuerwehrleute erst am Brandort aus (onScene).
  const crewOk = await page.waitForFunction(
    () => {
      const em = window.__webgta.getState().emergency;
      return em.units.some((u) => u.kind === 'firetruck' && u.crewSpawned === true)
        && em.responders.some((r) => r.kind === 'firefighter');
    },
    null,
    { timeout: 60000 },
  ).then(() => true).catch(() => false);
  const crewState = await page.evaluate(() => { const em = window.__webgta.getState().emergency; return { units: em.units, responders: em.responders }; });
  check(`${label}: Feuerwehrleute steigen am Brandort aus`, crewOk, { units: crewState.units, responders: crewState.responders });
  const rewarded = await page.waitForFunction(
    () => {
      const em = window.__webgta.getState().emergency;
      const wantedJob = em.calls.find((c) => c.service === 'fire');
      return !!wantedJob && wantedJob.rewarded === true && em.lastReward > 0;
    },
    null,
    { timeout: 150000 },
  ).then(() => true).catch(() => false);
  const afterFire = await page.evaluate(() => ({ em: window.__webgta.getState().emergency, cash: window.__webgta.player.controller.cash, jobs: window.__webgta.save.state.justice.emergencyJobs }));
  check(
    `${label}: Brand gelöscht und Belohnung erhalten`,
    rewarded && afterFire.em.activeFires === 0 && afterFire.em.lastReward > 0 && afterFire.jobs >= 1,
    { rewarded, firesLeft: afterFire.em.activeFires, lastReward: afterFire.em.lastReward, jobs: afterFire.jobs },
  );

  // ---------------- Krankenwagen-Einsatz ----------------
  // Notrufzentrale hat 6 s Cooldown zwischen Einsätzen – im Test geduldig erneut anrufen.
  const amb = await page.waitForFunction(
    () => {
      const w = window.__webgta;
      const now = performance.now();
      if (!w.__nextAmbTry || now >= w.__nextAmbTry) {
        w.__nextAmbTry = now + 700;
        const r = w.emergency.call('ambulance');
        if (r.ok) return r;
      }
      return false;
    },
    null,
    { timeout: 90000 },
  ).then((h) => h.jsonValue()).catch(() => ({ ok: false, reason: 'timeout' }));
  await sleep(900);
  const ambState = await page.evaluate(() => window.__webgta.getState().emergency);
  // Krankenwagen startet an der Rettungswache Neon Medical (−280/−280); Sanitäter kommen erst am Einsatzort raus.
  check(
    `${label}: Krankenwagen rückt an`,
    amb.ok === true && ambState.units.some((u) => u.kind === 'ambulance'),
    { ok: amb.ok, units: ambState.units },
  );

  // ---------------- SWAT ab 5 Sternen ----------------
  await page.evaluate(() => {
    const w = window.__webgta;
    w.police.wantedSystem.addHeat(90, 'Browser-Test');
  });
  const swatOk = await page.waitForFunction(() => window.__webgta.police.getDebugState().swat === true, null, { timeout: 20000 }).then(() => true).catch(() => false);
  const pdbg = await page.evaluate(() => window.__webgta.police.getDebugState());
  check(`${label}: SWAT-Van rückt ab 5 Sternen an`, swatOk && pdbg.level === 5 && pdbg.swatCrew >= 1, { swat: pdbg.swat, crew: pdbg.swatCrew, level: pdbg.level });
  await sleep(1500);
  await screenshot(page, `webgta-notdienste-swat-${label}.png`);

  // Abgebrochene Bild-Assets (Test spart Ladezeit) erzeugen erwartete "Failed to load resource"-Meldungen.
  const realErrors = {
    pageErrors: logs.pageErrors,
    consoleErrors: logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m)),
  };
  check(`${label}: keine JS-Fehler`, realErrors.pageErrors.length === 0 && realErrors.consoleErrors.length === 0, realErrors);
  await ctx.close();
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  await runViewport(browser, '390x844', { width: 390, height: 844 }, true);
  await runViewport(browser, '844x390', { width: 844, height: 390 }, true);
} finally {
  await browser.close();
}
const failed = checks.filter((c) => c.status === 'fail');
fs.writeFileSync(RESULT_FILE, JSON.stringify({ at: new Date().toISOString(), checks }, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün.`);
process.exit(failed.length === 0 ? 0 : 1);
