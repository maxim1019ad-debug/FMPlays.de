/**
 * Browser-Test für das Freizeitangebot (Mini-Spiele, ab v4.4): Neon Bowl (Bowling),
 * Darts in der Kneipe „Zum Rostigen Anker“, Billiardclub Alte Münze und Pixel-Palast (Arcade).
 * Prüft bei 390x844 (Hochformat) und 844x390 (Querformat): Betreten der Orte, Overlay mit
 * Regeln/Einsätzen, eine echte Bowling-Runde per Knopf-Klick, Darts/Billard/Arcade über die
 * Debug-API, Einsatz/Abbruch/Erstattung, Konto und Save (nebelhafen.save.v1), Rekord nach
 * Neuladen, Handy-Liste, Pause-Karte/Taxi-Ziele und JS-Fehler.
 * Screenshots unter docs/webgta-freizeit-*.png.
 *
 * Aufruf:
 *   WEBGTA_URL=http://127.0.0.1:3000/web-gta.html node e2e/webgta-freizeit.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'docs');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3000/web-gta.html';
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
    if (m.type() === 'error' && !/GLTFLoader|Failed to load resource/.test(m.text())) logs.consoleErrors.push(m.text().slice(0, 240));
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
  const file = path.join(DOCS_DIR, `webgta-freizeit-${name}-${tag}.png`);
  await page.screenshot({ path: file });
  return path.basename(file);
}

async function enterRoom(page, id) {
  const ok = await page.evaluate((roomId) => window.__webgta.interiors.enter(roomId), id);
  await page.waitForFunction(
    (roomId) => window.__webgta.interiors.isInside === true && window.__webgta.interiors.insideId === roomId,
    id,
    { timeout: 10000 },
  ).catch(() => {});
  await sleep(500);
  const inside = await page.evaluate(() => ({ inside: window.__webgta.interiors.isInside, id: window.__webgta.interiors.insideId }));
  return { ok, ...inside };
}

const store = (page) =>
  page.evaluate(() => {
    try {
      return JSON.parse(localStorage.getItem('nebelhafen.save.v1') || '{}');
    } catch {
      return {};
    }
  });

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

async function runViewport(browser, tag, viewport) {
  const { ctx, page, logs } = await newPage(browser, viewport);
  try {
    // 1. Startmenü: Version.
    const startVersion = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent ?? '');
    check(`Startmenü zeigt Version`, tag, VERSION_RE.test(startVersion.trim()), startVersion);
    await startNew(page);

    // 2. Pause öffnen: Karte/Taxi-Ziele und Pausen-Missionen enthalten die Mini-Spiele.
    await sleep(300);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await page.keyboard.press('Escape');
      await sleep(500);
      const open = await page.evaluate(() => document.querySelector('.wg-menu--pause')?.hidden === false);
      if (open) break;
    }
    await page.waitForFunction(() => document.querySelector('.wg-menu--pause')?.hidden === false, null, { timeout: 8000 });
    await sleep(400);
    const pauseInfo = await page.evaluate(() => {
      const taxis = [...document.querySelectorAll('.wg-taxi-item')].map((b) => ({
        id: b.dataset.taxi ?? '',
        label: b.querySelector('strong')?.textContent ?? b.textContent ?? '',
      }));
      const missionTexts = [...document.querySelectorAll('.wg-pause-mission')].map((m) => m.innerText.replace(/\s+/g, ' '));
      return { taxis, missionTexts, pauseText: document.querySelector('.wg-menu--pause')?.innerText.replace(/\s+/g, ' ').slice(0, 200) ?? '' };
    });
    const pauseShot = await shot(page, 'pause-tafel', tag);
    check(
      'Pause-Karte: 4 Taxi-Ziele für Freizeit',
      tag,
      ['minigame-bowling', 'minigame-darts', 'minigame-billiards', 'minigame-arcade'].every((id) => pauseInfo.taxis.some((t) => t.id === id && /Freizeit:/.test(t.label))),
      pauseInfo.taxis.filter((t) => t.id.startsWith('minigame-')),
    );
    check(
      'Pausen-Missionen: 4 Freizeit-Einträge',
      tag,
      pauseInfo.missionTexts.filter((t) => t.startsWith('Freizeit:')).length === 4,
      pauseInfo.missionTexts.filter((t) => t.startsWith('Freizeit:')),
    );
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await page.keyboard.press('Escape');
      await sleep(500);
      const closed = await page.evaluate(() => document.querySelector('.wg-menu--pause')?.hidden === true);
      if (closed) break;
    }
    await page.waitForFunction(() => document.querySelector('.wg-menu--pause')?.hidden === true, null, { timeout: 8000 });
    await sleep(350);

    // 3. Ort betreten: Neon Bowl.
    const entered = await page.evaluate(() => {
      const w = window.__webgta;
      const ok = w.interiors.enter('neonBowl');
      return { ok, inside: w.interiors.isInside, id: w.interiors.insideId };
    });
    await page.waitForFunction(() => window.__webgta.interiors.isInside === true && window.__webgta.interiors.insideId === 'neonBowl', null, { timeout: 10000 }).catch(() => {});
    await sleep(500);
    const insideNow = await page.evaluate(() => ({ inside: window.__webgta.interiors.isInside, id: window.__webgta.interiors.insideId }));
    check('Neon Bowl betreten (Innenraum)', tag, entered.ok === true && insideNow.inside === true && insideNow.id === 'neonBowl', insideNow);
    const interiorShot = await shot(page, 'neon-bowl-innen', tag);

    // 4. Mini-Spiel öffnen: Overlay mit Regeln, Rekord, Einsätzen.
    const opened = await page.evaluate(() => window.__webgta.minigames.open('bowling'));
    await page.waitForFunction(() => document.querySelector('.wg-mg')?.dataset.wgMgPhase === 'intro', null, { timeout: 8000 });
    await sleep(300);
    const intro = await page.evaluate(() => ({
      title: document.querySelector('.wg-mg-title')?.textContent ?? '',
      rules: document.querySelectorAll('.wg-mg-rules li').length,
      stakes: [...document.querySelectorAll('.wg-mg-stake')].map((b) => b.dataset.stake),
      text: document.querySelector('.wg-mg')?.innerText.replace(/\s+/g, ' ').slice(0, 900) ?? '',
    }));
    check(
      'Bowling-Intro: Regeln, Rekord und Einsätze 0/20/50/100',
      tag,
      opened === true && intro.title === 'Neon Bowl' && intro.rules >= 4 && intro.stakes.join(',') === '0,20,50,100' && /Einsatz|Einsätze/.test(intro.text),
      intro,
    );

    // 5. Einsatz 50 $ wählen und Runde per echtem Knopf-Klick starten.
    const cashBefore = await page.evaluate(() => window.__webgta.player.controller.cash);
    await click(page, '.wg-mg-stake[data-stake="50"]');
    await sleep(150);
    await click(page, '.wg-mg-start');
    await page.waitForFunction(() => document.querySelector('.wg-mg')?.dataset.wgMgPhase === 'playing', null, { timeout: 8000 });
    await sleep(400);
    const afterStart = await page.evaluate(() => ({ cash: window.__webgta.player.controller.cash, state: window.__webgta.minigames.getState() }));
    check('Einsatz 50 $ wird vom Konto abgezogen', tag, afterStart.cash === cashBefore - 50 && afterStart.state.stake === 50, { cash: afterStart.cash, stake: afterStart.state.stake });

    // 6. Bowling komplett durchspielen: 3 Frames, pro Frame bis zu 2 Würfe, echter Klick auf WURF.
    let bowled = { throws: 0 };
    const playShot = await shot(page, 'bowling-spiel', tag);
    for (let i = 0; i < 10; i += 1) {
      const phase = await page.evaluate(() => document.querySelector('.wg-mg')?.dataset.wgMgPhase);
      if (phase !== 'playing') break;
      const clicked = await click(page, '.wg-mg-action');
      if (!clicked) break;
      bowled.throws += 1;
      await sleep(900);
      // Wurf-Animation abwarten; falls das Overlay noch würfelt, Simulation beschleunigen.
      await page.evaluate(() => {
        const w = window.__webgta;
        if (w.minigames.getState().phase === 'playing') w.minigames.advance(4.5);
      });
      await sleep(250);
    }
    await page.waitForFunction(() => document.querySelector('.wg-mg')?.dataset.wgMgPhase === 'result', null, { timeout: 30000 }).catch(() => {});
    const bowlResult = await page.evaluate(() => {
      const w = window.__webgta;
      const state = w.minigames.getState();
      const netText = document.querySelector('.wg-mg-net')?.textContent ?? '';
      const net = Number(netText.replace(/[^0-9-]/g, ''));
      return {
        phase: document.querySelector('.wg-mg')?.dataset.wgMgPhase,
        state,
        netText,
        net,
        cash: w.player.controller.cash,
        again: !!document.querySelector('.wg-mg-again'),
        resultText: document.querySelector('.wg-mg-panel--result')?.innerText.replace(/\s+/g, ' ').slice(0, 240) ?? '',
        save: { records: w.save.state.minigames.records, plays: w.save.state.minigames.plays, daily: w.save.state.minigames.daily },
      };
    });
    const bowlShot = await shot(page, 'bowling-ergebnis', tag);
    check('Bowling: Runde endet im Ergebnis mit „Nochmal spielen“', tag, bowlResult.phase === 'result' && bowled.throws >= 3 && bowlResult.again, { throws: bowled.throws, result: bowlResult.resultText });
    check(
      'Bowling: Konto = vorher + Gewinn/Verlust',
      tag,
      Number.isFinite(bowlResult.net) && bowlResult.cash === cashBefore + bowlResult.net,
      { net: bowlResult.net, netText: bowlResult.netText, cash: bowlResult.cash },
    );
    check(
      'Bowling: Rekord, Einsatz und Tagesgewinn im Save',
      tag,
      bowlResult.save.records.bowling > 0 &&
        bowlResult.save.plays.bowling === 1 &&
        bowlResult.save.daily.profit.bowling === Math.max(0, bowlResult.net) &&
        bowlResult.state.record === bowlResult.save.records.bowling,
      bowlResult.save,
    );
    const saved = await store(page);
    check(
      'localStorage nebelhafen.save.v1 enthält minigames',
      tag,
      saved?.player?.cash === bowlResult.cash && saved?.minigames?.records?.bowling === bowlResult.save.records.bowling,
      { cash: saved?.player?.cash, bowlingRecord: saved?.minigames?.records?.bowling },
    );

    // 7. „Nochmal spielen“ startet direkt eine neue Runde mit gleichem Einsatz; Abbrechen erstattet.
    await click(page, '.wg-mg-again');
    await page.waitForFunction(() => document.querySelector('.wg-mg')?.dataset.wgMgPhase === 'playing', null, { timeout: 8000 });
    await sleep(350);
    const duringAbort = await page.evaluate(() => ({ cash: window.__webgta.player.controller.cash, stake: window.__webgta.minigames.getState().stake }));
    await click(page, '.wg-mg-close');
    await sleep(400);
    const afterAbort = await page.evaluate(() => {
      const w = window.__webgta;
      return { cash: w.player.controller.cash, open: w.minigames.getState().open, inside: w.interiors.isInside, id: w.interiors.insideId, plays: w.save.state.minigames.plays.bowling };
    });
    check(
      'Nochmal spielen + Abbruch: Einsatz erstattet, Overlay zu, zurück im Raum',
      tag,
      duringAbort.cash === bowlResult.cash - 50 && afterAbort.cash === bowlResult.cash && afterAbort.open === false && afterAbort.inside === true && afterAbort.id === 'neonBowl' && afterAbort.plays === 1,
      { duringAbort, afterAbort },
    );

    // 8. Darts in der Kneipe „Zum Rostigen Anker“: betreten, Runde gewinnen.
    const darts = await (async () => {
      await page.evaluate(() => window.__webgta.interiors.forceLeave());
      await sleep(500);
      const enteredDarts = await enterRoom(page, 'harborBar');
      const cash0 = await page.evaluate(() => window.__webgta.player.controller.cash);
      const started = await page.evaluate(() => window.__webgta.minigames.start('darts', 20));
      await sleep(400);
      const playing = await page.evaluate(() => ({
        phase: document.querySelector('.wg-mg')?.dataset.wgMgPhase,
        cash: window.__webgta.player.controller.cash,
        title: document.querySelector('.wg-mg-play-title')?.textContent ?? '',
        hasCanvas: !!document.querySelector('.wg-mg-canvas'),
        hasAction: !!document.querySelector('.wg-mg-action'),
      }));
      const playShotDarts = await shot(page, 'darts-spiel', tag);
      const finished = await page.evaluate(() => window.__webgta.minigames.finish('win', 7));
      await sleep(400);
      const result = await page.evaluate(() => ({
        phase: document.querySelector('.wg-mg')?.dataset.wgMgPhase,
        netText: document.querySelector('.wg-mg-net')?.textContent ?? '',
        cash: window.__webgta.player.controller.cash,
        plays: window.__webgta.save.state.minigames.plays.darts,
        record: window.__webgta.save.state.minigames.records.darts,
        list: window.__webgta.minigames.list().find((g) => g.id === 'darts'),
      }));
      const resultShot = await shot(page, 'darts-ergebnis', tag);
      await page.evaluate(() => window.__webgta.minigames.close());
      await sleep(250);
      return { enteredDarts, cash0, started, playing, finished, result, playShotDarts, resultShot };
    })();
    check('Darts: Kneipe betreten und Runde starten', tag, darts.enteredDarts.inside === true && darts.enteredDarts.id === 'harborBar' && darts.started === true && darts.playing.phase === 'playing' && darts.playing.hasCanvas && darts.playing.hasAction, darts.playing);
    check(
      'Darts: Sieg zahlt Einsatz zurück (+20 $ netto) und speichert Rekord',
      tag,
      darts.finished === true && darts.result.phase === 'result' && darts.result.cash === darts.cash0 + 20 && darts.result.plays === 1 && darts.result.record > 0 && /\+/.test(darts.result.netText),
      { net: darts.result.netText, cash0: darts.cash0, cash: darts.result.cash, record: darts.result.record },
    );

    // 9. Billard im Billiardclub Alte Münze: betreten, Stoß, Runde beenden.
    const bill = await (async () => {
      await page.evaluate(() => window.__webgta.interiors.forceLeave());
      await sleep(500);
      const enteredBill = await enterRoom(page, 'billiardClub');
      const started = await page.evaluate(() => window.__webgta.minigames.start('billiards', 0));
      await sleep(350);
      const before = await page.evaluate(() => window.__webgta.minigames.getState());
      const acted = await page.evaluate(() => window.__webgta.minigames.action());
      await sleep(600);
      const playShotBill = await shot(page, 'billard-spiel', tag);
      await page.evaluate(() => window.__webgta.minigames.advance(1.5));
      const finished = await page.evaluate(() => window.__webgta.minigames.finish('win', 4));
      await sleep(400);
      const result = await page.evaluate(() => ({
        phase: document.querySelector('.wg-mg')?.dataset.wgMgPhase,
        plays: window.__webgta.save.state.minigames.plays.billiards,
        record: window.__webgta.save.state.minigames.records.billiards,
        netText: document.querySelector('.wg-mg-net')?.textContent ?? '',
      }));
      await page.evaluate(() => window.__webgta.minigames.close());
      await sleep(250);
      return { enteredBill, started, before, acted, finished, result, playShotBill };
    })();
    check('Billard: Club betreten, Stoß ausführen, Runde abschließen', tag, bill.enteredBill.inside === true && bill.enteredBill.id === 'billiardClub' && bill.started === true && bill.before.phase === 'playing' && bill.before.timeLeft > 60 && bill.acted === true && bill.result.phase === 'result' && bill.result.plays === 1, { before: bill.before, result: bill.result });

    // 10. Arcade im Pixel-Palast: 60 s Ufo-Jagd, Highscore Top 5.
    const arc = await (async () => {
      await page.evaluate(() => window.__webgta.interiors.forceLeave());
      await sleep(500);
      const enteredArc = await enterRoom(page, 'arcadeHall');
      const started = await page.evaluate(() => window.__webgta.minigames.start('arcade', 0));
      await sleep(350);
      const before = await page.evaluate(() => window.__webgta.minigames.getState());
      const fired = await page.evaluate(() => window.__webgta.minigames.action());
      await sleep(500);
      const playShotArc = await shot(page, 'arcade-spiel', tag);
      await page.evaluate(() => window.__webgta.minigames.advance(2));
      const finished = await page.evaluate(() => window.__webgta.minigames.finish('win', 120));
      await sleep(400);
      const result = await page.evaluate(() => ({
        phase: document.querySelector('.wg-mg')?.dataset.wgMgPhase,
        plays: window.__webgta.save.state.minigames.plays.arcade,
        highscores: window.__webgta.save.state.minigames.arcadeHighscores.slice(0, 5),
      }));
      // Nochmal spielen startet sofort; danach neu öffnen zeigt die Highscore-Liste im Intro.
      await click(page, '.wg-mg-again');
      await page.waitForFunction(() => document.querySelector('.wg-mg')?.dataset.wgMgPhase === 'playing', null, { timeout: 8000 });
      await sleep(250);
      const againCash = await page.evaluate(() => window.__webgta.player.controller.cash);
      await page.evaluate(() => { window.__webgta.minigames.close(); window.__webgta.minigames.open('arcade'); });
      await page.waitForFunction(() => document.querySelector('.wg-mg')?.dataset.wgMgPhase === 'intro', null, { timeout: 8000 });
      await sleep(300);
      const hsList = await page.evaluate(() => document.querySelectorAll('.wg-mg-hs-list li').length);
      const arcadeIntroShot = await shot(page, 'arcade-highscore', tag);
      const arcadeAgain = { againCash, playsAfterAgain: await page.evaluate(() => window.__webgta.save.state.minigames.plays.arcade) };
      await page.evaluate(() => window.__webgta.minigames.close());
      await sleep(250);
      return { enteredArc, started, before, fired, finished, result, hsList, arcadeIntroShot, arcadeAgain };
    })();
    check('Arcade: Spielhalle betreten, 60-s-Runde, Highscore gespeichert', tag, arc.enteredArc.inside === true && arc.enteredArc.id === 'arcadeHall' && arc.started === true && arc.before.phase === 'playing' && arc.before.timeLeft > 55 && arc.fired === true && arc.result.phase === 'result' && arc.result.plays === 1 && arc.result.highscores.length >= 1, { before: arc.before, result: arc.result });
    check('Arcade: Intro zeigt Highscore-Liste (Top 5)', tag, arc.hsList >= 1 && arc.hsList <= 5 && arc.arcadeAgain.playsAfterAgain === 1, { hsList: arc.hsList, again: arc.arcadeAgain });
    await page.evaluate(() => window.__webgta.interiors.forceLeave());
    await sleep(500);

    // 11. Handy → Missionen: Mini-Spiele mit Rekord und Wegpunkt-Knopf.
    await openPhoneMissions(page);
    const phone = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.wg-phone-minigame')].map((r) => ({
        id: r.dataset.minigame,
        text: r.innerText.replace(/\s+/g, ' '),
        waypoint: !!r.querySelector('[data-action^="minigame-waypoint-"]'),
      }));
      return { rows, section: document.querySelector('[data-section="minigames"] .wg-phone-section-title')?.textContent ?? '' };
    });
    const phoneShot = await shot(page, 'handy-minigames', tag);
    const bowlRow = phone.rows.find((r) => r.id === 'bowling');
    const dartsRow = phone.rows.find((r) => r.id === 'darts');
    check(
      'Handy-Missionen: 4 Mini-Spiele mit Rekord und Wegpunkt',
      tag,
      phone.rows.length === 4 && phone.rows.every((r) => r.waypoint) && /Neon Bowl/.test(bowlRow?.text ?? '') && /\d+ Punkte/.test(bowlRow?.text ?? '') && /1× gespielt/.test(bowlRow?.text ?? '') && /Dart & Anker/.test(dartsRow?.text ?? '') && /1× gespielt/.test(dartsRow?.text ?? ''),
      { rows: phone.rows.map((r) => r.text) },
    );
    await click(page, '[data-action="minigame-waypoint-bowling"]');
    await sleep(450);
    const wp = await page.evaluate(() => ({ phoneOpen: window.__webgta.phone.isOpen(), waypoint: window.__webgta.save.state.phone.waypoint }));
    check('Handy: Wegpunkt zum Mini-Spiel öffnet Karte/Handy zu', tag, wp.phoneOpen === false && !!wp.waypoint && Math.abs(wp.waypoint.x - 0) >= 0, wp);

    // 12. Neuladen: Rekorde, Highscores und Konto bleiben erhalten.
    await sleep(700);
    console.log(`INFO  [${tag}] Neuladen …`);
    // Erst zu about:blank (gibt den alten WebGL-Kontext frei), dann die Seite neu laden.
    await page.goto('about:blank');
    await sleep(400);
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => !!window.__webgta, null, { timeout: 300000 });
    await page.waitForFunction(() => document.getElementById('webgta-loading')?.hidden === true, null, { timeout: 300000 });
    await sleep(900);
    const contVisible = await page.evaluate(() => {
      const b = document.querySelector('.wg-start-continue');
      return !!b && !b.hidden;
    });
    await click(page, '.wg-start-continue');
    await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
    await sleep(1200);
    await click(page, '.wg-tutorial__close');
    await sleep(400);
    const reloaded = await page.evaluate(() => {
      const w = window.__webgta;
      const mg = w.save.state.minigames;
      return {
        contVisible: true,
        cash: w.player.controller.cash,
        records: mg.records,
        plays: mg.plays,
        highscores: mg.arcadeHighscores.length,
        list: w.minigames.list().map((g) => ({ id: g.id, recordText: g.recordText, plays: g.plays })),
      };
    });
    check(
      'Nach Neuladen: Rekorde, Einsätze und Highscores erhalten',
      tag,
      contVisible &&
        reloaded.cash === bowlResult.cash + 20 &&
        reloaded.records.bowling === bowlResult.save.records.bowling &&
        reloaded.records.darts > 0 &&
        reloaded.plays.bowling === 1 &&
        reloaded.plays.darts === 1 &&
        reloaded.plays.arcade === 1 &&
        reloaded.highscores >= 1,
      reloaded,
    );
    check('Nach Neuladen: Handy-Liste zeigt Rekord weiter', tag, reloaded.list.find((g) => g.id === 'bowling')?.plays === 1 && reloaded.list.find((g) => g.id === 'darts')?.recordText !== '–', reloaded.list);

    check('Keine JS-Spielefehler', tag, logs.pageErrors.length === 0 && logs.consoleErrors.length === 0, { pageErrors: logs.pageErrors, consoleErrors: logs.consoleErrors });
    return { tag, shots: [pauseShot, interiorShot, playShot, bowlShot, darts.playShotDarts, darts.resultShot, bill.playShotBill, arc.playShotArc, arc.arcadeIntroShot, phoneShot] };
  } finally {
    await ctx.close();
  }
}

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const r1 = await runViewport(browser, '390x844', { width: 390, height: 844 });
  const r2 = await runViewport(browser, '844x390', { width: 844, height: 390 });
  console.log('Screenshots:', JSON.stringify([...r1.shots, ...r2.shots]));
} finally {
  await browser.close();
}
const failed = checks.filter((c) => c.status === 'fail');
console.log(`\nErgebnis: ${checks.length - failed.length}/${checks.length} Prüfungen bestanden.`);
if (failed.length > 0) {
  console.error('Fehlgeschlagen:', JSON.stringify(failed, null, 2));
  process.exit(1);
}
