/**
 * Browser-Test für Nebenjobs Runde 2 (Fahrdienst, Rettungsdienst, Feuerwehr, Fischer):
 * 390x844 (Hochformat) und 844x390 (Querformat).
 * Startet die neuen Jobs über das In-Game-Handy (Missionen-App), spielt sie mit der
 * echten Spiel-Engine (debug-API jobs2: teleportTo/advance/tap/hold) durch und prüft
 * Annahme, Fahrzeug, Erfolg, Lohn, Fortschritt, Save (nebelhafen.save.v1), Handy-Liste,
 * Pausen-Statistik, Abbruch und JS-Fehler. Screenshots unter docs/webgta-jobs2-*.png.
 *
 * Aufruf:
 *   WEBGTA_URL=http://127.0.0.1:3033/web-gta.html node e2e/webgta-jobs2.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'docs');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3033/web-gta.html';
const VERSION_RE = /^v\d+\.\d+$/;
fs.mkdirSync(DOCS_DIR, { recursive: true });

const BLOCKED_RE = /\.(webp|jpg|jpeg|png|hdr|exr)(\?|$)/i;
const checks = [];
function check(id, area, ok, detail) {
  checks.push({ id, area, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 240) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const click = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    el.click();
    return true;
  }, sel);

async function newPage(browser, viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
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

async function shot(page, name, tag) {
  const file = path.join(DOCS_DIR, `webgta-jobs2-${name}-${tag}.png`);
  await page.screenshot({ path: file });
  return path.basename(file);
}

async function openPhoneMissions(page) {
  await page.evaluate(() => {
    const w = window.__webgta;
    if (w.phone.isOpen()) w.phone.close();
    w.phone.open();
  });
  await page.waitForFunction(() => document.querySelector('.wg-phone')?.hidden === false, null, { timeout: 20000 });
  await sleep(300);
  await click(page, '.wg-phone-app[data-app="missions"]');
  await sleep(350);
}

async function runViewport(browser, tag, viewport) {
  const { ctx, page, logs } = await newPage(browser, viewport);
  try {
    // Startmenü: Version sichtbar.
    const startVersion = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent ?? '');
    check(`Startmenü zeigt Version`, tag, VERSION_RE.test(startVersion.trim()), startVersion);
    await startNew(page);

    // Handy → Missionen-App: 12 Jobs inkl. 4 neue Jobs mit Startknopf und Stufe.
    await openPhoneMissions(page);
    const phoneJobs = await page.evaluate(() => {
      const text = document.querySelector('.wg-phone-missions')?.textContent ?? '';
      const content = document.querySelector('.wg-phone__content');
      return {
        cards: document.querySelectorAll('.wg-phone-job').length,
        starts: document.querySelectorAll('[data-job-start]').length,
        newStarts: document.querySelectorAll('[data-job-start^="j2-"]').length,
        text,
        startMinH: Math.min(...Array.from(document.querySelectorAll('[data-job-start]')).map((el) => Math.round(el.getBoundingClientRect().height))),
        overflowX: (content?.scrollWidth ?? 0) > (content?.clientWidth ?? 0) + 1,
      };
    });
    const expectedJobs2 = ['taxi', 'courier', 'tow', 'burglary', 'race-city', 'race-harbor', 'race-kiez', 'heist-neon', 'j2-fahrdienst', 'j2-rettung', 'j2-feuerwehr', 'j2-fischer'];
    const presentJobs2 = await page.evaluate((ids) => ids.filter((id) => !!document.querySelector(`[data-job-start="${id}"]`)), expectedJobs2);
    check(
      'Missionen-App listet alle 12 Jobs inkl. 4 neuer Jobs (plus Schichten/Mini-Spiele)',
      tag,
      phoneJobs.cards >= 12 &&
        phoneJobs.starts >= 12 &&
        phoneJobs.newStarts === 4 &&
        presentJobs2.length === 12 &&
        phoneJobs.text.includes('Fahrdienst') &&
        phoneJobs.text.includes('Rettungsdienst') &&
        phoneJobs.text.includes('Feuerwehr') &&
        phoneJobs.text.includes('Fischer-Lieferant') &&
        phoneJobs.text.includes('Stufe 1') &&
        phoneJobs.startMinH >= 44 &&
        !phoneJobs.overflowX,
      { cards: phoneJobs.cards, starts: phoneJobs.starts, newStarts: phoneJobs.newStarts, present: presentJobs2.length, startMinH: phoneJobs.startMinH, overflowX: phoneJobs.overflowX },
    );
    await page.evaluate(() => {
      const c = document.querySelector('.wg-phone__content');
      if (c) c.scrollTop = c.scrollHeight;
    });
    await sleep(200);
    await shot(page, 'phone-jobs', tag);

    // 1. Fahrdienst über das Handy starten und 3 Fahrten fahren.
    await page.evaluate(() => {
      const b = document.querySelector('[data-job-start="j2-fahrdienst"]');
      b?.scrollIntoView({ block: 'center' });
      b?.click();
    });
    await sleep(700);
    const taxiStart = await page.evaluate(() => {
      const w = window.__webgta;
      const s = w.jobs2.getState();
      const v = w.vehicles.active;
      return {
        activeId: s.activeId,
        stage: s.stage,
        special: s.special,
        jobVehicleId: s.jobVehicleId,
        spec: v?.physics.spec.id ?? null,
        phoneOpen: w.phone.isOpen(),
        panel: document.querySelector('.wg-job2-panel')?.hidden === false,
        panelText: (document.querySelector('.wg-job2-panel')?.textContent ?? '').slice(0, 160),
      };
    });
    check(
      'Fahrdienst startet über Handy-Missionen-App mit Miet-Taxi (cityCab90)',
      tag,
      taxiStart.activeId === 'fahrdienst' && taxiStart.stage === 'pickup' && taxiStart.spec === 'cityCab90' && taxiStart.phoneOpen === false && taxiStart.panel && taxiStart.panelText.includes('FAHRDIENST') && taxiStart.panelText.includes('Stufe 1'),
      taxiStart,
    );
    await shot(page, 'taxi', tag);
    const rides = [
      [-160, 80, 160, 160],
      [240, 160, 280, 320],
      [320, 400, 160, 400],
    ];
    if (taxiStart.special) rides.push([0, 320, -160, 240]);
    for (const [px, pz, dx, dz] of rides) {
      await page.evaluate(([x, z]) => window.__webgta.jobs2.teleportTo(x, z, 0), [px, pz]);
      await page.evaluate(() => window.__webgta.jobs2.advance(1.4));
      await page.evaluate(([x, z]) => window.__webgta.jobs2.teleportTo(x, z, 0), [dx, dz]);
      await page.evaluate(() => window.__webgta.jobs2.advance(0.15));
    }
    await sleep(300);
    const taxiDone = await page.evaluate(() => {
      const w = window.__webgta;
      const s = w.jobs2.getState();
      const saved = JSON.parse(localStorage.getItem('nebelhafen.save.v1') || '{}');
      return {
        activeId: s.activeId,
        status: s.statuses.fahrdienst,
        progress: s.progress.fahrdienst,
        cash: w.save.state.player.cash,
        stats: w.save.state.stats.jobsCompleted,
        savedJob: saved.jobs2?.jobs?.fahrdienst ?? null,
        savedActive: saved.jobs2?.active ?? null,
      };
    });
    check(
      'Fahrdienst-Kette (3 Fahrten) lässt sich durchspielen und zahlt Belohnung',
      tag,
      taxiDone.activeId === null && taxiDone.status === 'completed' && taxiDone.progress.completed === 1 && taxiDone.cash > 500 && taxiDone.stats === 1,
      { activeId: taxiDone.activeId, status: taxiDone.status, progress: taxiDone.progress, cash: taxiDone.cash, stats: taxiDone.stats },
    );
    check(
      'Fahrdienst-Fortschritt wird additiv unter jobs2 gespeichert (kein aktiver Job gespeichert)',
      tag,
      taxiDone.savedJob?.completed === 1 && taxiDone.savedJob?.tier === 1 && taxiDone.savedJob?.tierProgress === 1 && taxiDone.savedActive === null,
      taxiDone.savedJob,
    );

    // 2. Rettungsdienst über das Handy starten, EKG-Rhythmus tippen, ins Krankenhaus.
    await openPhoneMissions(page);
    await page.evaluate(() => {
      const b = document.querySelector('[data-job-start="j2-rettung"]');
      b?.scrollIntoView({ block: 'center' });
      b?.click();
    });
    await sleep(700);
    const retStart = await page.evaluate(() => {
      const w = window.__webgta;
      const s = w.jobs2.getState();
      return { activeId: s.activeId, stage: s.stage, spec: w.vehicles.active?.physics.spec.id ?? null, target: s.target };
    });
    check(
      'Rettungsdienst startet mit Krankenwagen (ambulance)',
      tag,
      retStart.activeId === 'rettung' && retStart.stage === 'toPatient' && retStart.spec === 'ambulance' && !!retStart.target,
      retStart,
    );
    const cpr = await page.evaluate(() => {
      const w = window.__webgta;
      const target = w.jobs2.getState().target;
      w.jobs2.teleportTo(target.x, target.z, 0);
      let g = 0;
      while (w.jobs2.getState().stage === 'toPatient' && w.jobs2.getState().activeId && g++ < 100) w.jobs2.advance(0.05);
      return { stage: w.jobs2.getState().stage };
    });
    check('Rettungsdienst erreicht EKG-Minispiel (cpr)', tag, cpr.stage === 'cpr', cpr);
    await sleep(300);
    await shot(page, 'rettung', tag);
    const retDone = await page.evaluate(() => {
      const w = window.__webgta;
      let g = 0;
      // Im Rhythmus tippen (Fenster ±0,3 s): alle 50 ms tippen trifft jeden Takt.
      while (w.jobs2.getState().stage === 'cpr' && w.jobs2.getState().activeId && g++ < 300) {
        w.jobs2.tap();
        w.jobs2.advance(0.05);
      }
      const afterCpr = w.jobs2.getState();
      if (afterCpr.stage === 'deliver') {
        const h = w.jobs2.getState().target;
        w.jobs2.teleportTo(h.x, h.z, 0);
        w.jobs2.advance(0.2);
      }
      const s = w.jobs2.getState();
      return {
        afterCprStage: afterCpr.stage,
        hits: afterCpr.cprHits,
        misses: afterCpr.cprMisses,
        activeId: s.activeId,
        status: s.statuses.rettung,
        progress: s.progress.rettung,
        cash: w.save.state.player.cash,
        stats: w.save.state.stats.jobsCompleted,
      };
    });
    check(
      'Rettungsdienst: Patient stabilisieren (4/4 Takte) und ins Krankenhaus liefern',
      tag,
      retDone.afterCprStage === 'deliver' && retDone.hits === 4 && retDone.misses === 0 && retDone.activeId === null && retDone.status === 'completed' && retDone.progress.completed === 1 && retDone.cash > taxiDone.cash && retDone.stats === 2,
      retDone,
    );

    // 3. Feuerwehr über das Handy starten, Brände löschen, Hindernis räumen, Person retten.
    await openPhoneMissions(page);
    await page.evaluate(() => {
      const b = document.querySelector('[data-job-start="j2-feuerwehr"]');
      b?.scrollIntoView({ block: 'center' });
      b?.click();
    });
    await sleep(700);
    const fireStart = await page.evaluate(() => {
      const w = window.__webgta;
      const s = w.jobs2.getState();
      return { activeId: s.activeId, stage: s.stage, fires: s.jobFireIds.length, spec: w.vehicles.active?.physics.spec.id ?? null, target: s.target };
    });
    check(
      'Feuerwehr startet mit Feuerwehrauto (firetruck) und Brandherden',
      tag,
      fireStart.activeId === 'feuerwehr' && fireStart.stage === 'drive' && fireStart.spec === 'firetruck' && fireStart.fires >= 2 && !!fireStart.target,
      fireStart,
    );
    const fireStage = await page.evaluate(() => {
      const w = window.__webgta;
      const t = w.jobs2.getState().target;
      w.jobs2.teleportTo(t.x, t.z, 0);
      let g = 0;
      while (w.jobs2.getState().stage === 'drive' && w.jobs2.getState().activeId && g++ < 80) w.jobs2.advance(0.05);
      return { stage: w.jobs2.getState().stage, spread: w.jobs2.getState().spreadCount };
    });
    check('Feuerwehr erreicht Brandstelle und löscht automatisch per Wasserwerfer', tag, fireStage.stage === 'extinguish', fireStage);
    await sleep(500);
    await shot(page, 'feuerwehr', tag);
    const fireDone = await page.evaluate(() => {
      const w = window.__webgta;
      let g = 0;
      while (w.jobs2.getState().stage === 'extinguish' && w.jobs2.getState().activeId && g++ < 400) w.jobs2.advance(0.05);
      const afterSpray = w.jobs2.getState();
      const ct = w.jobs2.getState().target;
      w.jobs2.teleportTo(ct.x, ct.z, 0);
      w.jobs2.hold(true);
      g = 0;
      while (w.jobs2.getState().stage === 'clear' && w.jobs2.getState().activeId && g++ < 120) w.jobs2.advance(0.05);
      const afterClear = w.jobs2.getState();
      const rt = w.jobs2.getState().target;
      w.jobs2.teleportTo(rt.x, rt.z, 0);
      g = 0;
      while (w.jobs2.getState().activeId && g++ < 120) w.jobs2.advance(0.05);
      w.jobs2.hold(false);
      const s = w.jobs2.getState();
      return {
        afterSprayStage: afterSpray.stage,
        spread: afterSpray.spreadCount,
        afterClearStage: afterClear.stage,
        activeId: s.activeId,
        status: s.statuses.feuerwehr,
        progress: s.progress.feuerwehr,
        firesLeft: s.jobFireIds.length,
        cash: w.save.state.player.cash,
        stats: w.save.state.stats.jobsCompleted,
      };
    });
    check(
      'Feuerwehr: Brände löschen, Hindernis räumen, Person retten und Belohnung erhalten',
      tag,
      fireDone.afterSprayStage === 'clear' && fireDone.afterClearStage === 'rescue' && fireDone.activeId === null && fireDone.status === 'completed' && fireDone.progress.completed === 1 && fireDone.firesLeft === 0 && fireDone.cash > retDone.cash && fireDone.stats === 3,
      fireDone,
    );

    // 4. Fischer-Lieferant: über das Handy starten, 3 Stellen sammeln, anliefern.
    await openPhoneMissions(page);
    await page.evaluate(() => {
      const b = document.querySelector('[data-job-start="j2-fischer"]');
      b?.scrollIntoView({ block: 'center' });
      b?.click();
    });
    await sleep(700);
    const fishStart = await page.evaluate(() => {
      const w = window.__webgta;
      const s = w.jobs2.getState();
      return { activeId: s.activeId, stage: s.stage, spec: w.vehicles.active?.physics.spec.id ?? null, smuggler: s.smuggler };
    });
    check(
      'Fischer-Lieferant startet mit Pickup (pickup90) am Kiefernsee',
      tag,
      fishStart.activeId === 'fischer' && fishStart.stage === 'collect' && fishStart.spec === 'pickup90',
      fishStart,
    );
    await shot(page, 'fischer', tag);
    const fishDone = await page.evaluate(() => {
      const w = window.__webgta;
      let rounds = 0;
      const visited = [];
      while (w.jobs2.getState().activeId && rounds++ < 20) {
        const s0 = w.jobs2.getState();
        const t = s0.target;
        if (!t) break;
        w.jobs2.teleportTo(t.x, t.z, 0);
        visited.push(`${s0.stage}:${s0.step}:${t.label}`);
        let inner = 0;
        while (w.jobs2.getState().activeId && inner++ < 200) {
          w.jobs2.advance(0.05);
          const s = w.jobs2.getState();
          if (!s.activeId || s.step !== s0.step || s.stage !== s0.stage) break;
        }
      }
      const s = w.jobs2.getState();
      return {
        rounds,
        visited,
        activeId: s.activeId,
        status: s.statuses.fischer,
        progress: s.progress.fischer,
        cash: w.save.state.player.cash,
        stats: w.save.state.stats.jobsCompleted,
      };
    });
    check(
      'Fischer: 3 Netze/Kisten sammeln und an Hofladen/Dorfkneipe liefern',
      tag,
      fishDone.rounds === 4 && fishDone.activeId === null && fishDone.status === 'completed' && fishDone.progress.completed === 1 && fishDone.cash > fireDone.cash && fishDone.stats === 4,
      { rounds: fishDone.rounds, visited: fishDone.visited, progress: fishDone.progress, cash: fishDone.cash, stats: fishDone.stats },
    );

    // Handy-Liste zeigt Fortschritt ("Erledigt") und Stufe.
    await openPhoneMissions(page);
    const phoneAfter = await page.evaluate(() => {
      const text = (document.querySelector('.wg-phone-missions')?.textContent ?? '').replace(/\s+/g, ' ');
      return { text, done: (text.match(/Erledigt \(1×\)/g) ?? []).length };
    });
    check(
      'Handy-Missionen-App zeigt die neuen Jobs als erledigt (Erfolg ×1, Stufe 1)',
      tag,
      phoneAfter.done >= 4 && phoneAfter.text.includes('Fahrdienst') && phoneAfter.text.includes('Stufe 1'),
      { done: phoneAfter.done },
    );
    await page.evaluate(() => {
      const c = document.querySelector('.wg-phone__content');
      if (c) c.scrollTop = c.scrollHeight;
    });
    await sleep(200);
    await shot(page, 'phone-after', tag);

    // 5. Fischer erneut starten und über das Handy abbrechen (Wiederholung + Abbruch).
    await page.evaluate(() => {
      const b = document.querySelector('[data-job-start="j2-fischer"]');
      b?.scrollIntoView({ block: 'center' });
      b?.click();
    });
    await sleep(700);
    const repeatStart = await page.evaluate(() => window.__webgta.jobs2.getState().activeId);
    await page.evaluate(() => window.__webgta.phone.open());
    await sleep(300);
    await click(page, '.wg-phone-app[data-app="missions"]');
    await sleep(350);
    const cancelVisible = await page.evaluate(() => !!document.querySelector('[data-action="job-cancel"]'));
    await sleep(200);
    await shot(page, 'abbruch', tag);
    await click(page, '[data-action="job-cancel"]');
    await sleep(400);
    const cancel = await page.evaluate(() => {
      const w = window.__webgta;
      const s = w.jobs2.getState();
      return { activeId: s.activeId, status: s.statuses.fischer, progress: s.progress.fischer, cash: w.save.state.player.cash, stats: w.save.state.stats.jobsCompleted };
    });
    check(
      'Fischer ist wiederholbar und lässt sich über das Handy abbrechen (kein Lohn, Fortschritt bleibt)',
      tag,
      repeatStart === 'fischer' && cancelVisible && cancel.activeId === null && cancel.status === 'completed' && cancel.progress.completed === 1 && cancel.cash === fishDone.cash && cancel.stats === 4,
      { repeatStart, cancelVisible, cancel },
    );
    await page.evaluate(() => window.__webgta.phone.close());
    await sleep(250);

    // Pausenmenü: Statistik "Jobs erledigt" + "Job-Zertifikate x/12".
    // Über den HUD-Pause-Knopf öffnen (ESC kann von einem gerade geschlossenen Handy abgefangen werden).
    await page.evaluate(() => document.querySelector('.wg-pause-btn')?.click());
    await page.waitForFunction(() => document.querySelector('.wg-menu--pause')?.hidden === false && window.__webgta.ui.isPlaying === false, null, { timeout: 10000 }).catch(() => {});
    await sleep(250);
    const pauseVersion = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent ?? '');
    await click(page, '.wg-pause-tab[data-wg-tab="stats"]');
    await sleep(500);
    const statsText = await page.evaluate(() => (document.querySelector('.wg-menu--pause')?.innerText ?? '').replace(/\s+/g, ' '));
    const careerInfo = await page.evaluate(() => ({
      items: document.querySelectorAll('.wg-menu--pause .wg-career-item').length,
      jobsCompleted: window.__webgta.save.state.stats.jobsCompleted,
      pauseHidden: document.querySelector('.wg-menu--pause')?.hidden,
    }));
    check(
      `Pausenmenü zeigt Version, Statistik-Tab und Erfolge (Jobs erledigt im Spielstand)`,
      tag,
      VERSION_RE.test(pauseVersion.trim()) && /statistik/i.test(statsText) && /erfolge/i.test(statsText) && careerInfo.items > 0 && careerInfo.jobsCompleted === 4,
      { pauseVersion, ...careerInfo, statsText: statsText.slice(0, 120) },
    );
    await shot(page, 'statistik', tag);

    const errs = {
      consoleErrors: logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m)),
      pageErrors: logs.pageErrors,
      httpErrors: logs.httpErrors.filter((m) => !BLOCKED_RE.test(m)),
    };
    check(
      'Keine JS-Fehler im Jobs-Runde-2-Test',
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
  await runViewport(browser, '390x844', { width: 390, height: 844 });
  await runViewport(browser, '844x390', { width: 844, height: 390 });
} finally {
  await browser.close();
}
const failed = checks.filter((c) => c.status === 'fail');
console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün.`);
process.exit(failed.length === 0 ? 0 : 1);
