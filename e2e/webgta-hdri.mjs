#!/usr/bin/env node
/**
 * HDRI-/Grafik-Browsertest für Web GTA (390x844 und 844x390):
 *  - lädt die echten HDRIs (Tag/Sonnenuntergang/Nacht/Regen) und prüft die Auswahl
 *    über die Debug-Schnittstelle (graphics.environment / graphics.hdri)
 *  - Niedrig nutzt kein HDRI (environment === null)
 *  - keine JS-Fehler
 *  - Screenshots: Vergleich Hoch/Niedrig (18.4 Uhr Regen) sowie Tag/Sonnenuntergang/Regen
 *    unter docs/webgta-nachher-*.png bzw. docs/webgta-hdri-*.png
 *
 * Aufruf: WEBGTA_URL=http://127.0.0.1:3022/web-gta.html node e2e/webgta-hdri.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3022/web-gta.html';
const DOCS_DIR = path.resolve(ROOT, 'docs');
fs.mkdirSync(DOCS_DIR, { recursive: true });

const checks = [];
function check(id, ok, detail) {
  checks.push({ id, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 280) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BLOCKED_RE = /\.(webp|jpg|jpeg|png)(\?|$)/i;
const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '844x390', width: 844, height: 390 },
];
const click = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    el.click();
    return true;
  }, sel);

async function readGraphics(page) {
  return page.evaluate(() => {
    const g = window.__webgta.getState().graphics;
    return { preset: g.preset, environment: g.environment, hdri: g.hdri, envIntensity: g.envIntensity, materialReflection: g.materialReflection, reflections: g.reflections };
  });
}

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  for (const vp of VIEWPORTS) {
    console.log(`\n=== Viewport ${vp.name} ===`);
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 1,
    });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'high' }));
      } catch {
        /* ignorieren */
      }
    });
    // Rasterbilder abkürzen (Software-Renderer), HDRIs aber echt laden.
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
    const hdriRequests = [];
    page.on('response', (r) => {
      if (/\.hdr(\?|$)/i.test(r.url())) hdriRequests.push({ url: r.url().split('/').pop(), status: r.status() });
    });

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true, null, { timeout: 300000 });
    await sleep(700);
    await click(page, '.wg-start-new');
    await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 60000 });
    await sleep(1200);
    await click(page, '.wg-tutorial__close');
    await sleep(3500);

    // Warten, bis die vier HDRIs geladen und gebacken sind.
    await page.waitForFunction(() => window.__webgta.getState().graphics.hdri === true, null, { timeout: 90000 }).catch(() => {});
    await page.evaluate(() => window.__webgta.setPreset('high'));
    await sleep(800);

    // 1. Tag (12.5 Uhr, klar) → day-HDRI.
    await page.evaluate(() => {
      window.__webgta.setTime(12.5);
      window.__webgta.setWeather('clear', { immediate: true });
    });
    await page.waitForFunction(() => window.__webgta.getState().graphics.environment === 'day', null, { timeout: 20000 }).catch(() => {});
    await sleep(600);
    const day = await readGraphics(page);
    check(`${vp.name}: Tag (12.5, klar) → day-HDRI`, day.environment === 'day' && day.hdri === true && day.preset === 'high', day);
    await page.screenshot({ path: path.join(DOCS_DIR, `webgta-hdri-tag-${vp.name}.png`), timeout: 60000 });

    // 2. Sonnenuntergang (17.2 Uhr, klar) → sunset-HDRI.
    await page.evaluate(() => {
      window.__webgta.setTime(17.2);
      window.__webgta.setWeather('clear', { immediate: true });
    });
    await page.waitForFunction(() => window.__webgta.getState().graphics.environment === 'sunset', null, { timeout: 20000 }).catch(() => {});
    await sleep(600);
    const sunset = await readGraphics(page);
    check(`${vp.name}: Sonnenuntergang (17.2, klar) → sunset-HDRI`, sunset.environment === 'sunset' && sunset.hdri === true, sunset);
    await page.screenshot({ path: path.join(DOCS_DIR, `webgta-hdri-sonnenuntergang-${vp.name}.png`), timeout: 60000 });

    // 3. Nacht (0.5 Uhr) → night-HDRI.
    await page.evaluate(() => {
      window.__webgta.setTime(0.5);
      window.__webgta.setWeather('clear', { immediate: true });
    });
    await page.waitForFunction(() => window.__webgta.getState().graphics.environment === 'night', null, { timeout: 20000 }).catch(() => {});
    await sleep(600);
    const night = await readGraphics(page);
    check(`${vp.name}: Nacht (0.5, klar) → night-HDRI`, night.environment === 'night' && night.hdri === true, night);

    // 4. Regen am Tag (12.5 Uhr) → overcast-HDRI.
    await page.evaluate(() => {
      window.__webgta.setTime(12.5);
      window.__webgta.setWeather('rain', { immediate: true });
    });
    await page.waitForFunction(() => window.__webgta.getState().graphics.environment === 'overcast', null, { timeout: 20000 }).catch(() => {});
    await sleep(600);
    const rain = await readGraphics(page);
    check(`${vp.name}: Regen (12.5) → overcast-HDRI`, rain.environment === 'overcast' && rain.hdri === true, rain);
    await page.screenshot({ path: path.join(DOCS_DIR, `webgta-hdri-regen-${vp.name}.png`), timeout: 60000 });

    // 5. Vergleichsszene wie im Grafiktest: 18.4 Uhr, Regen → Hoch- und Niedrig-Screenshot.
    await page.evaluate(() => {
      window.__webgta.setTime(18.4);
      window.__webgta.setWeather('rain', { immediate: true });
      window.__webgta.setPreset('high');
    });
    await page.waitForFunction(() => window.__webgta.getState().graphics.environment === 'night', null, { timeout: 20000 }).catch(() => {});
    await sleep(600);
    const high = await readGraphics(page);
    check(`${vp.name}: Hoch (18.4, Regen) → night-HDRI, volle Reflexionen`, high.environment === 'night' && high.hdri === true && high.reflections === true && high.materialReflection === 1, high);
    await page.screenshot({ path: path.join(DOCS_DIR, `webgta-nachher-hoch-${vp.name}.png`), timeout: 60000 });

    await page.evaluate(() => window.__webgta.setPreset('low'));
    await page.waitForFunction(() => window.__webgta.getState().graphics.environment === null, null, { timeout: 20000 }).catch(() => {});
    await sleep(600);
    const low = await readGraphics(page);
    check(`${vp.name}: Niedrig → kein HDRI (nur Umgebungsfarbe), schwache Reflexionen`, low.environment === null && low.hdri === false && low.materialReflection < 0.5, low);
    await page.screenshot({ path: path.join(DOCS_DIR, `webgta-nachher-niedrig-${vp.name}.png`), timeout: 60000 });

    // 6. Zurück auf Hoch: HDRIs müssen ohne Fehler wieder aktiv werden.
    await page.evaluate(() => window.__webgta.setPreset('high'));
    await page.waitForFunction(() => window.__webgta.getState().graphics.environment === 'night', null, { timeout: 20000 }).catch(() => {});
    await sleep(600);
    const back = await readGraphics(page);
    check(`${vp.name}: Hoch nach Niedrig → HDRI wieder aktiv`, back.environment === 'night' && back.hdri === true, back);

    const hdrOk = hdriRequests.filter((r) => r.status === 200).map((r) => r.url).sort();
    check(`${vp.name}: alle vier HDRI-Dateien mit HTTP 200 geladen`, ['sky_day_1k.hdr', 'sky_night_1k.hdr', 'sky_overcast_1k.hdr', 'sky_sunset_1k.hdr'].every((f) => hdrOk.includes(f)), hdrOk);

    const realErrors = {
      consoleErrors: logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m)),
      pageErrors: logs.pageErrors,
      failedRequests: logs.failed,
    };
    check(
      `${vp.name}: keine JS-Fehler`,
      realErrors.consoleErrors.length === 0 && realErrors.pageErrors.length === 0 && realErrors.failedRequests.length === 0,
      realErrors,
    );
    await ctx.close();
  }
} finally {
  await browser.close();
}

const failed = checks.filter((c) => !c.ok);
console.log(`\n=== ${checks.length - failed.length}/${checks.length} Checks grün ===`);
if (failed.length > 0) process.exit(1);
