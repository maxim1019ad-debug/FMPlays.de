/**
 * Browser-Test für Nebenjobs, Rennen und Heist "Neon-Bank" (Web GTA v4.4):
 * 390x844 (Hochformat) und 844x390 (Querformat).
 * Startet Taxi-Job und Rennen über das In-Game-Handy, spielt sie über die echte
 * Spielschleife durch und prüft Belohnung, Bank-Umsatz, Bestzeit, Heist-Start,
 * Abbruch, Speicherung und JS-Fehler. Screenshots unter docs/webgta-jobs-*.png.
 *
 * Aufruf:
 *   WEBGTA_URL=http://127.0.0.1:3033/web-gta.html node e2e/webgta-jobs.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'docs');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3033/web-gta.html';
fs.mkdirSync(DOCS_DIR, { recursive: true });

const BLOCKED_RE = /\.(webp|jpg|jpeg|png|hdr|exr)(\?|$)/i;
const checks = [];
function check(id, area, ok, detail) {
  checks.push({ id, area, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 240) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TAXI_RIDES = [
  { p: [-160, 80], d: [160, 160] },
  { p: [240, 160], d: [280, 320] },
  { p: [320, 400], d: [160, 400] },
  { p: [0, 320], d: [-160, 240] },
  { p: [-320, 320], d: [-240, 80] },
];
const RACE_CITY = [
  [160, 320],
  [320, 320],
  [320, 160],
  [320, 0],
  [160, 0],
  [0, 0],
  [0, 160],
  [0, 320],
];

const click = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    el.click();
    return true;
  }, sel);

async function newPage(browser, viewport, touch) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'low' }));
    } catch {
      /* ignorieren */
    }
  });
  await ctx.route(BLOCKED_RE, (route) => route.abort());
  const page = await ctx.newPage();
  const logs = { consoleErrors: [], pageErrors: [], httpErrors: [] };
  page.on('console', (m) => {
    if (m.type() === 'error') logs.consoleErrors.push(m.text().slice(0, 240));
  });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e).slice(0, 240)));
  page.on('response', (r) => {
    if (r.status() >= 400) logs.httpErrors.push(`${r.status()} ${r.url()}`);
  });
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true, null, {
    timeout: 300000,
  });
  await sleep(600);
  return { ctx, page, logs };
}

async function startNew(page) {
  await click(page, '.wg-start-new');
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1600);
  await click(page, '.wg-tutorial__close');
  await sleep(400);
}

async function shot(page, tag, name) {
  const file = path.join(DOCS_DIR, `webgta-jobs-${tag}-${name}.png`);
  await page.screenshot({ path: file });
  return path.basename(file);
}

async function openPhoneMissions(page) {
  await page.evaluate(() => {
    const w = window.__webgta;
    if (w.phone.isOpen()) w.phone.close();
    w.phone.open();
  });
  await page.waitForFunction(() => document.querySelector('.wg-phone')?.hidden === false, null, { timeout: 8000 });
  await sleep(300);
  await click(page, '.wg-phone-app[data-app="missions"]');
  await sleep(350);
}

async function runViewport(browser, tag, viewport, touch) {
  const { ctx, page, logs } = await newPage(browser, viewport, touch);
  try {
    // Startmenü: Version v4.4 sichtbar.
    const startVersion = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent ?? '');
    check('Startmenü zeigt Version v4.4', tag, startVersion === 'v4.4', startVersion);
    await startNew(page);

    // Handy → Missionen-App: alle 8 Jobs + Startknöpfe.
    await openPhoneMissions(page);
    const phoneJobs = await page.evaluate(() => ({
      cards: document.querySelectorAll('.wg-phone-job').length,
      starts: document.querySelectorAll('[data-job-start]').length,
      text: document.querySelector('.wg-phone-missions')?.textContent ?? '',
      startMinH: Math.min(...Array.from(document.querySelectorAll('[data-job-start]')).map((el) => Math.round(el.getBoundingClientRect().height))),
    }));
    check(
      'Missionen-App listet alle 12 Nebenjobs/Rennen/Heist mit Startknopf',
      tag,
      phoneJobs.cards === 12 &&
        phoneJobs.starts === 12 &&
        phoneJobs.text.includes('Nachtfahrt-Kette') &&
        phoneJobs.text.includes('Stadtkurs') &&
        phoneJobs.text.includes('Neon-Bank') &&
        phoneJobs.text.includes('Fahrdienst') &&
        phoneJobs.text.includes('Rettungsdienst') &&
        phoneJobs.text.includes('Feuerwehr') &&
        phoneJobs.text.includes('Fischer-Lieferant') &&
        phoneJobs.startMinH >= 44,
      { cards: phoneJobs.cards, starts: phoneJobs.starts, startMinH: phoneJobs.startMinH },
    );
    await page.evaluate(() => {
      const c = document.querySelector('.wg-phone__content');
      if (c) c.scrollTop = c.scrollHeight;
    });
    await sleep(200);
    await shot(page, tag, 'phone-missions');

    // 1. Taxi-Job über das Handy starten.
    const started = await page.evaluate(() => {
      document.querySelector('[data-job-start="taxi"]')?.click();
      return true;
    });
    await sleep(700);
    const taxiStart = await page.evaluate(() => {
      const w = window.__webgta;
      const jobs = w.jobs.getDebugState();
      const v = w.vehicles.active;
      return {
        activeId: jobs.activeId,
        stage: jobs.stage,
        jobVehicleId: jobs.jobVehicleId,
        spec: v?.physics.spec.id ?? null,
        phoneOpen: w.phone.isOpen(),
        panel: document.querySelector('.wg-job-panel')?.hidden === false,
      };
    });
    check(
      'Taxi-Job startet über Handy-Missionen-App im City Cab',
      tag,
      started && taxiStart.activeId === 'taxi' && taxiStart.stage === 'pickup' && taxiStart.spec === 'cityCab90' && taxiStart.phoneOpen === false && taxiStart.panel,
      taxiStart,
    );
    await sleep(400);
    await shot(page, tag, 'taxi-start');

    // 5 Fahrten: anhalten am Fahrgast (1,2 s), dann zum Ziel.
    for (const ride of TAXI_RIDES) {
      await page.evaluate(([x, z]) => {
        const v = window.__webgta.vehicles.active;
        v.physics.reset(x, z, 0);
      }, ride.p);
      await sleep(1700);
      await page.evaluate(([x, z]) => {
        const v = window.__webgta.vehicles.active;
        v.physics.reset(x, z, 0);
      }, ride.d);
      await sleep(450);
    }
    const taxiDone = await page.evaluate(() => {
      const w = window.__webgta;
      const jobs = w.jobs.getDebugState();
      return {
        activeId: jobs.activeId,
        status: jobs.statuses.taxi,
        completed: jobs.completedCounts.taxi,
        cash: w.save.state.player.cash,
        tx: w.save.phone.transactions.map((t) => `${t.label}:${t.amount}`),
        saved: JSON.parse(localStorage.getItem('nebelhafen.save.v1') || '{}').jobs,
      };
    });
    check(
      'Taxi-Kette (5 Fahrten) lässt sich durchspielen und zahlt Belohnung',
      tag,
      taxiDone.activeId === null && taxiDone.status === 'completed' && taxiDone.completed === 1 && taxiDone.cash > 500 && taxiDone.tx.some((t) => t.startsWith('Job: Nachtfahrt-Kette:')),
      { status: taxiDone.status, completed: taxiDone.completed, cash: taxiDone.cash, tx: taxiDone.tx.slice(0, 3) },
    );
    check(
      'Taxi-Fortschritt wird additiv im Spielstand gespeichert',
      tag,
      taxiDone.saved?.completed?.taxi === 1 && taxiDone.saved?.active === null,
      taxiDone.saved,
    );

    // Bank-App zeigt den Job-Umsatz.
    await page.evaluate(() => {
      const w = window.__webgta;
      w.phone.open();
    });
    await sleep(300);
    await click(page, '.wg-phone-app[data-app="bank"]');
    await sleep(350);
    const bank = await page.evaluate(() => ({
      text: document.querySelector('.wg-phone-bank')?.textContent ?? '',
      cash: window.__webgta.save.state.player.cash,
    }));
    check(
      'Bank-App im Handy zeigt Job-Belohnung als Umsatz',
      tag,
      bank.text.includes('Job: Nachtfahrt-Kette') && bank.text.includes('$') && bank.cash > 500,
      { cash: bank.cash },
    );
    await shot(page, tag, 'bank');
    await page.keyboard.press('Escape');
    await sleep(300);

    // 2. Rennen (Stadtkurs) über das Handy starten und durchfahren.
    await openPhoneMissions(page);
    await page.evaluate(() => document.querySelector('[data-job-start="race-city"]')?.click());
    await sleep(700);
    const raceStart = await page.evaluate(() => {
      const w = window.__webgta;
      const jobs = w.jobs.getDebugState();
      return {
        activeId: jobs.activeId,
        stage: jobs.stage,
        countdown: jobs.raceCountdown,
        spec: w.vehicles.active?.physics.spec.id ?? null,
        panel: document.querySelector('.wg-job-panel')?.textContent ?? '',
      };
    });
    check(
      'Stadtrennen startet mit Startampel und Rennwagen',
      tag,
      raceStart.activeId === 'race-city' && raceStart.stage === 'countdown' && raceStart.countdown > 0 && raceStart.spec === 'viperaRS' && raceStart.panel.includes('Startampel'),
      raceStart,
    );
    await shot(page, tag, 'race-ampel');
    await sleep(3400);
    const raceRunning = await page.evaluate(() => window.__webgta.jobs.getDebugState());
    check('Startampel schaltet auf Grün (Rennen läuft)', tag, raceRunning.stage === 'running', { stage: raceRunning.stage });
    for (const [x, z] of RACE_CITY) {
      await page.evaluate(([cx, cz]) => {
        const v = window.__webgta.vehicles.active;
        v.physics.reset(cx, cz, 0);
      }, [x, z]);
      await sleep(380);
    }
    const raceDone = await page.evaluate(() => {
      const w = window.__webgta;
      const jobs = w.jobs.getDebugState();
      return {
        activeId: jobs.activeId,
        status: jobs.statuses['race-city'],
        completed: jobs.completedCounts['race-city'],
        best: jobs.bestTimes['race-city'],
        cash: w.save.state.player.cash,
        savedBest: JSON.parse(localStorage.getItem('nebelhafen.save.v1') || '{}').jobs?.bestTimes?.['race-city'] ?? null,
      };
    });
    check(
      'Stadtrennen beendet mit Platzierung, Bestzeit und Belohnung',
      tag,
      raceDone.activeId === null && raceDone.status === 'completed' && raceDone.completed === 1 && typeof raceDone.best === 'number' && raceDone.best > 0 && raceDone.cash > bank.cash,
      { status: raceDone.status, best: raceDone.best, cash: raceDone.cash },
    );
    check(
      'Rennen-Bestzeit wird im Spielstand gespeichert',
      tag,
      typeof raceDone.savedBest === 'number' && raceDone.savedBest > 0,
      raceDone.savedBest,
    );

    // 3. Heist "Neon-Bank" starten (Vorbereitung) und über das Handy abbrechen.
    await openPhoneMissions(page);
    await page.evaluate(() => {
      const c = document.querySelector('.wg-phone__content');
      if (c) c.scrollTop = c.scrollHeight;
      document.querySelector('[data-job-start="heist-neon"]')?.click();
    });
    await sleep(800);
    const heistStart = await page.evaluate(() => {
      const w = window.__webgta;
      const jobs = w.jobs.getDebugState();
      return {
        activeId: jobs.activeId,
        stage: jobs.stage,
        heistCarId: jobs.heistCarId,
        panel: document.querySelector('.wg-job-panel')?.textContent ?? '',
      };
    });
    check(
      'Heist Neon-Bank startet mit Fluchtauto und Vorbereitungs-Ziel',
      tag,
      heistStart.activeId === 'heist-neon' && heistStart.stage === 'getaway' && !!heistStart.heistCarId && heistStart.panel.includes('Fluchtauto'),
      heistStart,
    );
    await sleep(300);
    await shot(page, tag, 'heist-start');
    await page.evaluate(() => window.__webgta.phone.open());
    await sleep(300);
    await click(page, '.wg-phone-app[data-app="missions"]');
    await sleep(350);
    const cancelVisible = await page.evaluate(() => !!document.querySelector('[data-action="job-cancel"]'));
    await shot(page, tag, 'heist-cancel');
    await click(page, '[data-action="job-cancel"]');
    await sleep(350);
    const cancelled = await page.evaluate(() => {
      const w = window.__webgta;
      const jobs = w.jobs.getDebugState();
      return { activeId: jobs.activeId, savedActive: w.save.state.jobs.active };
    });
    check('Heist lässt sich über das Handy abbrechen', tag, cancelVisible && cancelled.activeId === null && cancelled.savedActive === null, cancelled);
    await page.keyboard.press('Escape');
    await sleep(250);

    // Pausenmenü zeigt Version v4.4.
    await page.keyboard.press('Escape');
    await sleep(400);
    const pauseVersion = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent ?? '');
    check('Pausenmenü zeigt Version v4.4', tag, pauseVersion === 'v4.4', pauseVersion);

    const errs = {
      consoleErrors: logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m)),
      pageErrors: logs.pageErrors,
      httpErrors: logs.httpErrors.filter((m) => !BLOCKED_RE.test(m)),
    };
    check(
      'Keine JS-Fehler im Job-/Rennen-/Heist-Test',
      tag,
      errs.consoleErrors.length === 0 && errs.pageErrors.length === 0 && errs.httpErrors.length === 0,
      errs,
    );
  } finally {
    await ctx.close();
  }
}

const browser = await chromium.launch({ headless: true });
try {
  await runViewport(browser, '390x844', { width: 390, height: 844 }, true);
  await runViewport(browser, '844x390', { width: 844, height: 390 }, true);
} finally {
  await browser.close();
}
const failed = checks.filter((c) => c.status === 'fail');
console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün.`);
process.exit(failed.length === 0 ? 0 : 1);
