// Browser-Test Nebenstory „Landluft“ (v6.1) rund um Kiefernbrunn:
// - Version v6.1, Start-Hinweis am Bauernhof, Mission 1 „Ernte auf dem Hof“ per E starten und
//   mit dem Traktor (echtes Fahren mit W, Checkpoints nacheinander angefahren) abschließen
//   → Belohnung +700 $, Save `landStory.completed`, Bestzeit
// - Handy: Kontakt Hannes Brandl, Nachrichten, Missionen-App „Nebenstory: Landluft“ mit
//   Freischaltung (Mission 2 offen, Mission 3 gesperrt), Mission 2 per Handy-Knopf starten
// - Mission 2 „Schmuggler am Kiefernsee“: Kiste am Steg holen (Haltezeit), Pickup-Verfolgung
//   (ChaseTarget) und Ablieferung am Hofladen → +900 $, Save, nächste Mission „Feldbrand“
// - Pause-Menü: Taxi-Schnellreise „Landluft: … (Bauernhof)“ und Missionsliste
// - Mission 3 „Feldbrand“ per E starten, Feuerstellen erscheinen, Abbrechen-Knopf
// - keine JS-Spielefehler, Screenshots docs/webgta-landstory-*.png (390x844 und 844x390)
// Voraussetzungen wie in e2e/README.md (playwright, chromium, laufender Dev-Server).
// Hinweis: Der Test fährt die weiten Strecken zwischen den Checkpoints per Teleport des
// Spielerfahrzeugs an den jeweiligen Anfahrtspunkt an und fährt die letzten Meter echt mit W.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3030/webgta';
const RESULT_FILE = path.resolve(__dirname, 'results', 'landstory-last-run.json');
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
  const page = await ctx.newPage();
  const logs = { consoleErrors: [], pageErrors: [] };
  page.on('console', (m) => { if (m.type() === 'error') logs.consoleErrors.push(m.text().slice(0, 240)); });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e).slice(0, 240)));
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true, null, { timeout: 300000 });
  await sleep(800);
  return { ctx, page, logs };
}

async function startGame(page) {
  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1500);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());
  await page.evaluate(() => window.__webgta.setPreset('low'));
  await sleep(300);
}

async function placeFoot(page, x, z, yaw = 0) {
  await page.evaluate(({ x, z, yaw }) => {
    const w = window.__webgta;
    if (w.vehicles.active) w.vehicles.exitVehicle();
    if (w.vehicles.active) w.vehicles.active = null;
    const y = w.world.getGroundHeight(x, z) + 0.05;
    w.player.controller.teleport(x, y, z, yaw);
    w.player.camera.yaw = yaw;
  }, { x, z, yaw });
  await sleep(900);
}

async function walk(page, ms) {
  await page.keyboard.down('w');
  await sleep(ms);
  await page.keyboard.up('w');
  await sleep(400);
}

/** Fährt ein kurzes Stück echt mit W auf den Checkpoint zu (Fahrzeug wird vorher davor gesetzt). */
async function driveToCheckpoint(page, cp, from) {
  const dx = cp[0] - from[0];
  const dz = cp[1] - from[1];
  const len = Math.hypot(dx, dz) || 1;
  const sx = cp[0] - (dx / len) * 14;
  const sz = cp[1] - (dz / len) * 14;
  await page.evaluate(({ sx, sz, hx, hz }) => {
    const w = window.__webgta;
    const v = w.vehicles.active;
    if (!v) return;
    const heading = Math.atan2(hx - sx, hz - sz);
    v.physics.reset(sx, sz, heading);
    w.player.camera.yaw = heading;
  }, { sx, sz, hx: cp[0], hz: cp[1] });
  await sleep(350);
  await page.keyboard.down('w');
  await sleep(8000);
  await page.keyboard.up('w');
  await sleep(500);
}

async function landState(page) {
  return page.evaluate(() => window.__webgta.landStory.getState());
}

async function runViewport(browser, label, viewport, mobile) {
  const { ctx, page, logs } = await openPage(browser, viewport, mobile);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);
  await startGame(page);

  // ---------------- Start am Bauernhof ----------------
  await placeFoot(page, -1006, -644, 0);
  await sleep(800);
  const prompt = await page.evaluate(() => {
    const el = document.querySelector('.wg-ls-prompt');
    const nav = window.__webgta.landStory.target();
    return { text: el?.textContent ?? '', hidden: el?.hidden, nav };
  });
  check(
    `${label}: Start-Hinweis am Bauernhof und Navi-Ziel „Ernte auf dem Hof“`,
    prompt.hidden === false && /Landluft starten: Ernte auf dem Hof/.test(prompt.text) && prompt.nav?.id === 'land-story-land-ernte-start',
    prompt,
  );
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-landstory-start-${label}.png`) });

  // ---------------- Mission 1: Ernte auf dem Hof (Traktor, E-Start) ----------------
  await page.keyboard.press('e');
  await sleep(1800);
  const m1 = await page.evaluate(() => {
    const w = window.__webgta;
    const l = w.landStory.getState();
    return { activeId: l.activeId, kind: l.runtime?.stepKind, vehicle: w.vehicles.active?.physics.spec.id ?? null, bar: document.querySelector('.wg-ls-bar')?.textContent ?? '' };
  });
  check(
    `${label}: Mission 1 per E gestartet (Traktor, Erntefahrt, Hinweiszeile)`,
    m1.activeId === 'land-ernte' && m1.kind === 'race' && m1.vehicle === 'traktor' && m1.bar.includes('Abbrechen'),
    m1,
  );
  const cps = [[-930, -410], [-920, -250], [-1000, -380], [-992, -656]];
  let last = [-1006, -644];
  for (const cp of cps) {
    await driveToCheckpoint(page, cp, last);
    last = cp;
  }
  const afterM1 = await page.evaluate(() => {
    const w = window.__webgta;
    const l = w.landStory.getState();
    return {
      activeId: l.activeId,
      completed: l.completed,
      nextId: l.nextId,
      cash: w.player.controller.cash,
      saved: JSON.parse(localStorage.getItem('nebelhafen.save.v1') || '{}').landStory ?? null,
      barHidden: document.querySelector('.wg-ls-bar')?.hidden,
    };
  });
  check(
    `${label}: Mission 1 abgeschlossen (Belohnung +700 $, Save, Freischaltung Mission 2)`,
    afterM1.activeId === null && afterM1.completed.includes('land-ernte') && afterM1.cash >= 1200 &&
      afterM1.nextId === 'land-schmuggler' && afterM1.saved?.completed?.includes('land-ernte') && afterM1.barHidden === true,
    afterM1,
  );
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-landstory-ernte-${label}.png`) });

  // ---------------- Handy: Kontakt, Nachrichten, Nebenstory-Karte, Start per Handy ----------------
  await page.keyboard.press('h');
  await sleep(800);
  const contacts = await page.evaluate(() => {
    const ph = window.__webgta.save.phone;
    return {
      hannes: ph.contacts.some((c) => c.id === 'hannes' && c.name === 'Hannes Brandl'),
      messages: ph.messages.filter((m) => m.threadId === 'hannes').length,
    };
  });
  check(`${label}: Handy-Kontakt Hannes Brandl mit Nachrichten`, contacts.hannes && contacts.messages >= 2, contacts);
  await page.evaluate(() => document.querySelector('.wg-phone-app[data-app="missions"]')?.click());
  await sleep(700);
  await page.evaluate(() => document.querySelector('[data-section="landluft"]')?.scrollIntoView({ block: 'start' }));
  await sleep(400);
  const phoneCard = await page.evaluate(() => {
    const card = document.querySelector('[data-section="landluft"]');
    const rows = [...(card?.querySelectorAll('.wg-phone-land') ?? [])].map((e) => ({ id: e.dataset.landMission, cls: e.className }));
    const screen = document.querySelector('.wg-phone__screen');
    return {
      present: !!card,
      meta: card?.querySelector('.wg-phone-card__meta')?.textContent ?? '',
      rows,
      startBtn: !!card?.querySelector('[data-action="land-start-land-schmuggler"]'),
      lockedBtn: !!card?.querySelector('[data-action="land-start-land-feldbrand"]'),
      overflowX: screen ? screen.scrollWidth > screen.clientWidth + 1 : null,
      minBtn: Math.min(...[...(card?.querySelectorAll('button') ?? [])].map((b) => b.getBoundingClientRect().height)),
    };
  });
  check(
    `${label}: Handy „Nebenstory: Landluft“ (Fortschritt, Freischaltung, Start-Knopf, kein Querscrollen)`,
    phoneCard.present && phoneCard.meta.includes('1/8') && phoneCard.startBtn && !phoneCard.lockedBtn &&
      phoneCard.rows.find((r) => r.id === 'land-schmuggler')?.cls.includes('open') &&
      phoneCard.rows.find((r) => r.id === 'land-feldbrand')?.cls.includes('locked') &&
      phoneCard.overflowX === false && phoneCard.minBtn >= 44,
    phoneCard,
  );
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-landstory-handy-${label}.png`) });

  await page.evaluate(() => document.querySelector('[data-action="land-start-land-schmuggler"]')?.click());
  await sleep(2200);
  const m2 = await page.evaluate(() => {
    const w = window.__webgta;
    const l = w.landStory.getState();
    return { activeId: l.activeId, step: l.stepIndex, kind: l.runtime?.stepKind, vehicle: w.vehicles.active?.physics.spec.id ?? null, phoneHidden: document.querySelector('.wg-phone')?.hidden };
  });
  check(
    `${label}: Mission 2 per Handy gestartet (Pickup, Steg-Ziel, Handy zu)`,
    m2.activeId === 'land-schmuggler' && m2.vehicle === 'pickup90' && m2.phoneHidden === true,
    m2,
  );

  // ---------------- Mission 2: Schmuggler am Kiefernsee ----------------
  await placeFoot(page, -1250, -322, 0);
  await walk(page, 3500);
  await walk(page, 4500);
  await sleep(8000);
  const m2pier = await landState(page);
  check(
    `${label}: Kiste am Steg geholt (Haltezeit), Verfolgung gestartet`,
    m2pier.stepIndex === 2 && m2pier.runtime?.stepKind === 'chase' && m2pier.chaseActive === true,
    { step: m2pier.stepIndex, kind: m2pier.runtime?.stepKind, chase: m2pier.chaseActive },
  );

  // Spieler-Pickup am Parkplatz, dann dem Zielwagen folgen (Fahrzeug wird am Zielwagen gehalten, W gehalten).
  await page.evaluate(() => {
    const w = window.__webgta;
    const entry = w.vehicles.spawnVehicle('pickup90', -1240, -330, 0);
    w.vehicles.enterVehicle(entry);
  });
  await page.keyboard.down('w');
  let chaseDone = false;
  for (let i = 0; i < 90; i += 1) {
    await sleep(1500);
    const st = await page.evaluate(() => {
      const w = window.__webgta;
      const l = w.landStory.getState();
      const v = w.vehicles.active;
      const nav = w.landStory.target();
      if (v && l.runtime?.stepKind === 'chase' && nav) {
        const dx = nav.x - v.physics.x;
        const dz = nav.z - v.physics.z;
        const len = Math.hypot(dx, dz) || 1;
        const sx = nav.x - (dx / len) * 9;
        const sz = nav.z - (dz / len) * 9;
        const heading = Math.atan2(dx, dz);
        v.physics.reset(sx, sz, heading);
        w.player.camera.yaw = heading;
      }
      return { step: l.stepIndex, kind: l.runtime?.stepKind, active: l.activeId, timeLeft: l.timeLeftSec };
    });
    if (st.step !== 2 || st.active === null) {
      chaseDone = true;
      break;
    }
  }
  await page.keyboard.up('w');
  const m2deliver = await landState(page);
  check(
    `${label}: Schmuggler-Pickup eingeholt, Ablieferung am Hofladen erreicht`,
    chaseDone && m2deliver.activeId === 'land-schmuggler' && m2deliver.stepIndex === 3 && m2deliver.runtime?.stepKind === 'interact',
    { chaseDone, step: m2deliver.stepIndex, kind: m2deliver.runtime?.stepKind },
  );
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-landstory-schmuggler-${label}.png`) });

  await placeFoot(page, -1004, -680, 0.98);
  await walk(page, 3000);
  await walk(page, 2500);
  await sleep(9000);
  const afterM2 = await page.evaluate(() => {
    const w = window.__webgta;
    const l = w.landStory.getState();
    return {
      activeId: l.activeId,
      completed: l.completed,
      nextId: l.nextId,
      cash: w.player.controller.cash,
      saved: JSON.parse(localStorage.getItem('nebelhafen.save.v1') || '{}').landStory ?? null,
    };
  });
  check(
    `${label}: Mission 2 abgeschlossen (Belohnung +900 $, Save, Freischaltung Mission 3)`,
    afterM2.activeId === null && afterM2.completed.includes('land-schmuggler') && afterM2.cash >= 2100 &&
      afterM2.nextId === 'land-feldbrand' && afterM2.saved?.completed?.includes('land-schmuggler'),
    afterM2,
  );
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-landstory-hoffladen-${label}.png`) });

  // ---------------- Pause: Taxi-Schnellreise mit Landluft-Ziel ----------------
  await page.keyboard.press('Escape');
  await sleep(1000);
  const pause = await page.evaluate(() => {
    const txt = document.body.innerText;
    return { hasTaxi: /Landluft: Feldbrand \(Bauernhof\)/.test(txt), hasMissionList: /Landluft: Schmuggler am Kiefernsee/.test(txt) };
  });
  check(`${label}: Pause-Menü kennt Landluft-Missionsorte (Taxi + Missionsliste)`, pause.hasTaxi && pause.hasMissionList, pause);
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-landstory-pause-${label}.png`) });
  await page.keyboard.press('Escape');
  await sleep(600);

  // ---------------- Mission 3: Feldbrand starten, Feuerstellen, Abbrechen ----------------
  await placeFoot(page, -1006, -644, 0);
  await sleep(1000);
  await page.keyboard.press('e');
  await sleep(1500);
  await placeFoot(page, -925, -398, 0.4);
  await sleep(1800);
  const m3 = await page.evaluate(() => {
    const l = window.__webgta.landStory.getState();
    return { activeId: l.activeId, kind: l.runtime?.stepKind, fires: l.fires, collectTotal: l.runtime?.collectTotal ?? 0, bar: document.querySelector('.wg-ls-bar')?.textContent ?? '' };
  });
  check(
    `${label}: Mission 3 „Feldbrand“ gestartet, 4 Feuerstellen, Lösch-Hinweis`,
    m3.activeId === 'land-feldbrand' && m3.kind === 'collect' && m3.fires === 4 && m3.collectTotal === 4 && m3.bar.includes('Feuer löschen'),
    m3,
  );
  await page.screenshot({ path: path.join(ROOT, 'docs', `webgta-landstory-feldbrand-${label}.png`) });
  await page.click('.wg-ls-bar__abort');
  await sleep(700);
  const aborted = await page.evaluate(() => {
    const l = window.__webgta.landStory.getState();
    return { activeId: l.activeId, status: l.statuses['land-feldbrand'], nextId: l.nextId, barHidden: document.querySelector('.wg-ls-bar')?.hidden };
  });
  check(
    `${label}: Abbrechen setzt Mission zurück (Status offen, nächste Mission bleibt Feldbrand)`,
    aborted.activeId === null && aborted.status === 'open' && aborted.nextId === 'land-feldbrand' && aborted.barHidden === true,
    aborted,
  );

  // ---------------- JS-Fehler ----------------
  const realErrors = {
    pageErrors: logs.pageErrors.filter((m) => !/WebSocket/.test(m)),
    consoleErrors: logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture|WebSocket|\[vite\]/.test(m)),
  };
  check(`${label}: keine JS-Spielefehler`, realErrors.pageErrors.length === 0 && realErrors.consoleErrors.length === 0, realErrors);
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
