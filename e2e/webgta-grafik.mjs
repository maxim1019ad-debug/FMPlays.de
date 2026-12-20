#!/usr/bin/env node
/**
 * Grafikstufen-Browsertest für Web GTA: 390x844 (Hochformat) und 844x390 (Querformat).
 * Prüft:
 *  - Start- und Pausenmenü zeigen Niedrig/Mittel/Hoch/Ultra (Buttons >= 44 px, keine Überlappung)
 *  - jede Stufe schaltet die richtigen Werte (Schatten, Bloom, SSAO, Reflexionen, Kontaktschatten …)
 *  - Speichern/Laden der Stufe (Ultra über Klick im Pausenmenü, danach Neuladen)
 *  - alter Spielstand (nebelhafen.save.v1, Version 1) lädt weiter
 *  - keine JS-Fehler, Touch-Knöpfe überlappen nicht
 *  - Screenshots aller vier Stufen nach docs/webgta-grafik-<stufe>-<viewport>.png
 *
 * Aufruf:
 *   WEBGTA_URL=http://127.0.0.1:3022/web-gta.html node e2e/webgta-grafik.mjs
 * Bild-Assets (.webp/.jpg/.png/.hdr/.exr) werden wie in den anderen Tests abgebrochen,
 * damit der Software-Renderer der VM schnell genug arbeitet.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3022/web-gta.html';
const DOCS_DIR = path.resolve(ROOT, 'docs');
const RESULT_FILE = path.resolve(__dirname, 'results', 'grafik-last-run.json');
fs.mkdirSync(DOCS_DIR, { recursive: true });
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, area, ok, detail) {
  checks.push({ id, area, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 300) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BLOCKED_RE = /\.(webp|jpg|jpeg|png|hdr|exr)(\?|$)/i;
const LEVELS = [
  ['low', 'niedrig'],
  ['medium', 'mittel'],
  ['high', 'hoch'],
  ['ultra', 'ultra'],
];
const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844, touch: true },
  { name: '844x390', width: 844, height: 390, touch: true },
];

const click = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    el.click();
    return true;
  }, sel);

async function openPage(browser, viewport) {
  const ctx = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: viewport.touch,
    isMobile: viewport.touch,
    deviceScaleFactor: 1,
  });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'low' }));
    } catch {
      /* ignorieren */
    }
  });
  await ctx.route(BLOCKED_RE, (route) => route.abort());
  const page = await ctx.newPage();
  const logs = { consoleErrors: [], pageErrors: [], failed: [] };
  page.on('console', (m) => {
    if (m.type() === 'error') logs.consoleErrors.push(m.text().slice(0, 240));
  });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (!BLOCKED_RE.test(r.url())) logs.failed.push(`${r.url()} (${r.failure()?.errorText})`);
  });
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(
    () => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true,
    null,
    { timeout: 300000 },
  );
  await sleep(800);
  return { ctx, page, logs };
}

function realErrors(logs) {
  return {
    consoleErrors: logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m)),
    pageErrors: logs.pageErrors,
    failedRequests: logs.failed,
  };
}

async function probeMenuButtons(page, menu) {
  return page.evaluate((menuSel) => {
    const root = document.querySelector(menuSel);
    if (!root || root.hidden) return { open: false };
    const vw = innerWidth;
    const vh = innerHeight;
    const presets = Array.from(root.querySelectorAll('[data-wg-preset]')).map((b) => {
      const r = b.getBoundingClientRect();
      return {
        id: b.dataset.wgPreset,
        label: b.textContent.trim(),
        active: b.classList.contains('is-active'),
        x: Math.round(r.left),
        y: Math.round(r.top),
        w: Math.round(r.width),
        h: Math.round(r.height),
        inside: r.left >= -1 && r.top >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1,
      };
    });
    const overlaps = [];
    const all = Array.from(root.querySelectorAll('.wg-preset-btn')).map((b) => ({ id: b.dataset.wgPreset, r: b.getBoundingClientRect() }));
    for (let i = 0; i < all.length; i += 1) {
      for (let j = i + 1; j < all.length; j += 1) {
        const a = all[i].r;
        const b = all[j].r;
        if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) {
          overlaps.push([all[i].id, all[j].id]);
        }
      }
    }
    return { open: true, presets, overlaps, scrollW: root.scrollWidth, clientW: root.clientWidth };
  }, menu);
}

async function probeTouchLayout(page) {
  return page.evaluate(() => {
    const overlaps = (a, b) =>
      !!a && !!b && a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2;
    const rects = [];
    for (const el of document.querySelectorAll(
      '.wg-ctl-btn, .wg-ctl__stick, .wg-icon-btn, .wg-map-btn, .wg-navi__teleport, .wg-mission-hint, .wg-extra-hint, .wg-shop-hint, .wg-interior-hint, .wg-story-btn',
    )) {
      const cs = getComputedStyle(el);
      if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      rects.push({
        id: (el.dataset.touchId || String(el.className)).slice(0, 30),
        r,
        small: r.width < 44 || r.height < 44,
      });
    }
    const pairs = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        // Der Joystick (100+ px) darf den inneren Stick-Knopf enthalten – nur echte Geschwister prüfen.
        if (overlaps(rects[i].r, rects[j].r)) pairs.push([rects[i].id, rects[j].id]);
      }
    }
    return {
      count: rects.length,
      small: rects.filter((r) => r.small).map((r) => r.id),
      overlaps: pairs,
    };
  });
}

async function runViewport(browser, viewport) {
  const tag = viewport.name;
  const { ctx, page, logs } = await openPage(browser, viewport);

  // 1. Startmenü: vier Stufen, >= 44 px, kein Überlappen.
  const startMenu = await probeMenuButtons(page, '.wg-menu--start');
  check(
    `${tag}: Startmenü zeigt 4 Grafikstufen (Niedrig/Mittel/Hoch/Ultra)`,
    'Menü',
    startMenu.open &&
      startMenu.presets.map((p) => p.id).join(',') === 'low,medium,high,ultra' &&
      startMenu.presets.map((p) => p.label).join(',') === 'Niedrig,Mittel,Hoch,Ultra',
    startMenu.presets,
  );
  check(
    `${tag}: Startmenü Grafik-Buttons >= 44 px, im Bild, ohne Überlappung`,
    'Layout',
    startMenu.open &&
      startMenu.presets.every((p) => p.w >= 44 && p.h >= 44 && p.inside) &&
      startMenu.overlaps.length === 0,
    startMenu.presets.filter((p) => p.w < 44 || p.h < 44 || !p.inside),
  );
  const startVersion = await page.evaluate(() => document.querySelector('.wg-menu--start .wg-menu-version')?.textContent?.trim());
  check(`${tag}: Startmenü zeigt Version`, 'Version', /^v\d+\.\d+$/.test(startVersion), startVersion);

  // 2. Spiel starten, Tutorial schließen.
  await click(page, '.wg-start-new');
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 60000 });
  await sleep(1400);
  await click(page, '.wg-tutorial__close');
  // Toasts abwarten, damit der Vergleich frei von Hinweis-Bannern ist.
  await sleep(4200);

  // Feste Szene für den Vergleich: Abenddämmerung mit Regen (nasse Straßen, Neon, Wolken).
  await page.evaluate(() => {
    const w = window.__webgta;
    w.setTime(18.4);
    w.setWeather('rain', { immediate: true });
  });
  await sleep(1500);

  // 3. Jede Stufe schaltet die richtigen Werte und liefert ein Screenshot.
  const states = {};
  for (const [level, slug] of LEVELS) {
    await page.evaluate((p) => window.__webgta.setPreset(p), level);
    await sleep(1300);
    const state = await page.evaluate(() => {
      const s = window.__webgta.getState();
      return { preset: s.preset, label: s.presetLabel, graphics: s.graphics, weather: s.weather };
    });
    states[level] = state;
    const shot = path.join(DOCS_DIR, `webgta-grafik-${slug}-${tag}.png`);
    await page.screenshot({ path: shot, timeout: 60000 });
    const okFile = fs.existsSync(shot) && fs.statSync(shot).size > 5000;
    check(`${tag}: Screenshot ${slug} geschrieben (${path.basename(shot)})`, 'Screenshot', okFile);
  }

  const low = states.low.graphics;
  const medium = states.medium.graphics;
  const high = states.high.graphics;
  const ultra = states.ultra.graphics;
  check(
    `${tag}: Niedrig schaltet alles Teure aus`,
    'Stufe',
    states.low.preset === 'low' &&
      low.shadows === false &&
      low.bloom === false &&
      low.ssao === false &&
      low.colorGrading === false &&
      low.reflections === false &&
      low.contactShadows === false &&
      low.antialias === false &&
      low.renderDistance <= 240,
    low,
  );
  check(
    `${tag}: Mittel = Schatten + Bloom + Farbfilter, ohne SSAO/Reflexionen`,
    'Stufe',
    states.medium.preset === 'medium' &&
      medium.shadows === true &&
      medium.bloom === true &&
      medium.ssao === false &&
      medium.colorGrading === true &&
      medium.reflections === false &&
      medium.contactShadows === false,
    medium,
  );
  check(
    `${tag}: Hoch = Schatten 2048, Bloom, SSAO, Grading, Reflexionen, Kontaktschatten, MSAA`,
    'Stufe',
    states.high.preset === 'high' &&
      high.shadows === true &&
      high.shadowMapSize === 2048 &&
      high.bloom === true &&
      high.ssao === true &&
      high.colorGrading === true &&
      high.vignette > 0 &&
      high.filmGrain > 0 &&
      high.reflections === true &&
      high.contactShadows === true &&
      high.antialias === true &&
      high.fogDensity !== low.fogDensity &&
      high.renderDistance > medium.renderDistance,
    high,
  );
  check(
    `${tag}: Ultra = Schatten 4096, SSAO voll, weite Sicht, mehr Nebel`,
    'Stufe',
    states.ultra.preset === 'ultra' &&
      ultra.shadows === true &&
      ultra.shadowMapSize === 4096 &&
      ultra.bloom === true &&
      ultra.ssao === true &&
      ultra.colorGrading === true &&
      ultra.reflections === true &&
      ultra.contactShadows === true &&
      ultra.renderDistance > high.renderDistance &&
      ultra.fogDensity > high.fogDensity,
    ultra,
  );
  check(
    `${tag}: Labels Niedrig/Mittel/Hoch/Ultra`,
    'Stufe',
    states.low.label === 'Niedrig' && states.medium.label === 'Mittel' && states.high.label === 'Hoch' && states.ultra.label === 'Ultra',
    Object.fromEntries(LEVELS.map(([l]) => [l, states[l].label])),
  );

  // 4. Touch-Layout im Spiel (Niedrig = schnellste Szene): keine Überlappung, >= 44 px.
  await page.evaluate(() => window.__webgta.setPreset('low'));
  await sleep(900);
  const touch = await probeTouchLayout(page);
  check(
    `${tag}: Touch-Knöpfe überlappen nicht und sind >= 44 px`,
    'Layout',
    touch.count >= 8 && touch.overlaps.length === 0 && touch.small.length === 0,
    { count: touch.count, overlaps: touch.overlaps, small: touch.small },
  );

  // 5. Pausenmenü: vier Stufen, >= 44 px, Ultra per Klick wählen → gespeichert.
  await page.evaluate(() => document.querySelector('.wg-pause-btn')?.click());
  await sleep(500);
  // Andere Pausen-Tabs sind ausgeblendet (Rechtecke 0) – für die Grafikstufen erst „Einstellungen“ öffnen.
  await page.evaluate(() => document.querySelector('.wg-menu--pause .wg-pause-tab[data-wg-tab="settings"]')?.click());
  await sleep(300);
  const pauseMenu = await probeMenuButtons(page, '.wg-menu--pause');
  const pauseVersion = await page.evaluate(() => document.querySelector('.wg-menu--pause .wg-menu-version')?.textContent?.trim());
  check(
    `${tag}: Pausenmenü zeigt 4 Grafikstufen und Version`,
    'Menü',
    pauseMenu.open &&
      pauseMenu.presets.map((p) => p.id).join(',') === 'low,medium,high,ultra' &&
      pauseMenu.presets.find((p) => p.id === 'low')?.active === true &&
      pauseVersion === startVersion,
    { version: pauseVersion, presets: pauseMenu.presets },
  );
  check(
    `${tag}: Pausenmenü Grafik-Buttons >= 44 px, im Bild, ohne Überlappung`,
    'Layout',
    pauseMenu.presets.every((p) => p.w >= 44 && p.h >= 44 && p.inside) && pauseMenu.overlaps.length === 0,
    pauseMenu.presets.filter((p) => p.w < 44 || p.h < 44 || !p.inside),
  );
  await click(page, '.wg-menu--pause [data-wg-preset="ultra"]');
  await sleep(1200);
  const afterClick = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('nebelhafen.save.v1') ?? '{}');
    return {
      preset: window.__webgta.getState().preset,
      savedPreset: raw?.settings?.preset,
      ultraActive: document.querySelector('.wg-menu--pause [data-wg-preset="ultra"]')?.classList.contains('is-active') === true,
    };
  });
  check(
    `${tag}: Klick auf Ultra im Pausenmenü schaltet um und speichert`,
    'Speichern',
    afterClick.preset === 'ultra' && afterClick.savedPreset === 'ultra' && afterClick.ultraActive,
    afterClick,
  );

  // 6. Neuladen: gespeicherte Stufe bleibt erhalten (ohne Legacy-Preset).
  await page.evaluate(() => {
    try {
      localStorage.removeItem('webgta.settings.v1');
    } catch {
      /* ignorieren */
    }
  });
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(
    () => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true,
    null,
    { timeout: 300000 },
  );
  await sleep(700);
  const reloaded = await page.evaluate(() => ({
    preset: window.__webgta.getState().preset,
    activeStart: document.querySelector('.wg-menu--start [data-wg-preset].is-active')?.getAttribute('data-wg-preset'),
    continueVisible: document.querySelector('.wg-start-continue')?.hidden === false,
  }));
  // Wait: Beim Start ist das erkannte Preset aktiv (aus dem Spielstand wird erst bei „Weiter“ geladen).
  // Deshalb „Weiter“ testen: der Spielstand muss Ultra laden.
  await click(page, '.wg-start-continue');
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 60000 });
  await sleep(1400);
  const afterContinue = await page.evaluate(() => ({
    preset: window.__webgta.getState().preset,
    graphics: window.__webgta.getState().graphics,
    settingsPreset: window.__webgta.save.state.settings.preset,
  }));
  check(
    `${tag}: „Weiter“ lädt Ultra aus dem Spielstand`,
    'Speichern',
    afterContinue.preset === 'ultra' && afterContinue.settingsPreset === 'ultra' && afterContinue.graphics.shadowMapSize === 4096,
    { afterContinue, reloaded },
  );

  const errs = realErrors(logs);
  check(
    `${tag}: keine JS-Fehler`,
    'Fehler',
    errs.pageErrors.length === 0 && errs.consoleErrors.length === 0 && errs.failedRequests.length === 0,
    errs,
  );
  await ctx.close();

  // 7. Alter Spielstand (nebelhafen.save.v1 / Version 1, Preset high) lädt weiter.
  // Frischer Browser-Kontext, damit der pagehide-Speicher des vortigen Laufs den alten Stand nicht überschreibt.
  const oldCtx = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: viewport.touch,
    isMobile: viewport.touch,
    deviceScaleFactor: 1,
  });
  await oldCtx.addInitScript(() => {
    try {
      localStorage.setItem(
        'nebelhafen.save.v1',
        JSON.stringify({ version: 1, savedAt: 1000, player: { x: 5, y: 0, z: 7, cash: 777 }, settings: { preset: 'high', volume: 0.4 } }),
      );
      localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'high' }));
    } catch {
      /* ignorieren */
    }
  });
  await oldCtx.route(BLOCKED_RE, (route) => route.abort());
  const oldPage = await oldCtx.newPage();
  const oldLogs = { consoleErrors: [], pageErrors: [], failed: [] };
  oldPage.on('console', (m) => {
    if (m.type() === 'error') oldLogs.consoleErrors.push(m.text().slice(0, 240));
  });
  oldPage.on('pageerror', (e) => oldLogs.pageErrors.push(String(e).slice(0, 240)));
  await oldPage.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await oldPage.waitForFunction(
    () => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true,
    null,
    { timeout: 300000 },
  );
  await sleep(700);
  await click(oldPage, '.wg-start-continue');
  await oldPage.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 60000 });
  await sleep(1300);
  const migrated = await oldPage.evaluate(() => ({
    preset: window.__webgta.getState().preset,
    cash: window.__webgta.save.state.player.cash,
    volume: window.__webgta.save.state.settings.volume,
    version: window.__webgta.save.state.version,
  }));
  const oldErrs = realErrors(oldLogs);
  check(
    `${tag}: alter Spielstand v1 lädt weiter, Preset Hoch bleibt erhalten`,
    'Migration',
    migrated.preset === 'high' && migrated.cash === 777 && migrated.version === 2 && migrated.volume === 0.4 &&
      oldErrs.pageErrors.length === 0 && oldErrs.consoleErrors.length === 0,
    { migrated, oldErrs },
  );
  await oldCtx.close();
}

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const only = process.env.WEBGTA_VP;
  for (const viewport of VIEWPORTS.filter((v) => !only || v.name === only)) {
    console.log(`\n=== Viewport ${viewport.name} ===`);
    await runViewport(browser, viewport);
  }
} finally {
  await browser.close();
}

const failed = checks.filter((c) => c.status === 'fail');
fs.writeFileSync(RESULT_FILE, JSON.stringify({ when: new Date().toISOString(), checks }, null, 2));
console.log(`\n=== ${checks.length - failed.length}/${checks.length} Checks grün ===`);
if (failed.length > 0) {
  for (const f of failed) console.log(`FAIL: [${f.area}] ${f.id} – ${JSON.stringify(f.detail).slice(0, 500)}`);
  process.exit(1);
}
