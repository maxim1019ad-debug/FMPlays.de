#!/usr/bin/env node
/**
 * Browser-Test für das große Werkstatt-Panel auf dem Handy (390x844 hoch und 844x390 quer).
 * Öffnet die Werkstatt per E am Laden-Standort (Position über die Debug-Schnittstelle gesetzt),
 * prüft Überlauf, Knopfgrößen (>= 44 px), Kategorien und einen echten Lack-Kauf inkl. Speichern.
 *
 * Aufruf:
 *   node e2e/webgta-werkstatt.mjs
 *   WEBGTA_URL=http://localhost:3021/web-gta.html node e2e/webgta-werkstatt.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.WEBGTA_URL ?? 'http://localhost:3021/web-gta.html';
const OUT_DIR = path.resolve(__dirname, 'screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.resolve(__dirname, 'results'), { recursive: true });

const results = [];
function check(id, ok, detail) {
  results.push({ id, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 260) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runViewport(browser, name, viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'low' }));
    } catch {
      // ignorieren
    }
  });
  // Bilder blockieren: Software-Renderer der VM lädt sonst zu langsam.
  await ctx.route(/\.(webp|jpg|jpeg|png|hdr|exr)$/i, (route) => route.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push(m.text().slice(0, 240));
  });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 240)));

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(
    () => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true,
    null,
    { timeout: 180000 },
  );
  await sleep(600);

  await page.click('.wg-start-new');
  await sleep(1200);

  // Am Laden-Standort der Werkstatt stehen (Position der Debug-Schnittstelle setzen) und E drücken.
  await page.evaluate(() => {
    const shops = window.__webgta.shops;
    shops.playerX = () => -234;
    shops.playerZ = () => 200;
  });
  await sleep(700);
  await page.keyboard.press('e');
  await sleep(900);

  const open = await page.evaluate(() => {
    const el = document.querySelector('.wg-workshop');
    return !!el && el.hidden === false;
  });
  check(`${name}: Werkstatt öffnet per E`, open);

  // Jede Kategorie durchklicken und den ersten Screenshot (Lack) festhalten.
  const probe = await page.evaluate(() => {
    const panel = document.querySelector('.wg-workshop');
    const body = panel.querySelector('.wg-workshop__body');
    const tabs = panel.querySelector('.wg-workshop__tabs');
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const buttons = Array.from(panel.querySelectorAll('button')).map((b) => ({
      cls: b.className,
      w: Math.round(b.getBoundingClientRect().width),
      h: Math.round(b.getBoundingClientRect().height),
    }));
    return {
      vp: { w: innerWidth, h: innerHeight },
      panel: rect(panel),
      body: { ...rect(body), scrollH: body.scrollHeight, clientH: body.clientHeight },
      tabs: { ...rect(tabs), scrollW: tabs.scrollWidth, clientW: tabs.clientWidth },
      doc: { scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth },
      smallButtons: buttons.filter((b) => b.h < 44 || b.w < 44).map((b) => `${String(b.cls).slice(0, 30)}(${b.w}x${b.h})`),
      paintItems: panel.querySelectorAll('.wg-workshop__item').length,
    };
  });
  const inView = probe.panel.x >= 0 && probe.panel.y >= 0 && probe.panel.x + probe.panel.w <= probe.vp.w + 1 && probe.panel.y + probe.panel.h <= probe.vp.h + 1;
  check(`${name}: Panel passt in den Bildschirm`, inView && probe.doc.scrollW <= probe.doc.clientW + 1, { panel: probe.panel, vp: probe.vp, doc: probe.doc });
  check(`${name}: alle Knöpfe >= 44 px`, probe.smallButtons.length === 0, probe.smallButtons);
  check(`${name}: Lack-Liste hat 22 Töne + 3 Lackarten`, probe.paintItems === 25, probe.paintItems);
  await page.screenshot({ path: path.join(OUT_DIR, `werkstatt-${name}-lack.png`) });

  // Durch alle Kategorien tippen und prüfen, dass Inhalt da ist.
  const categoryCounts = [];
  for (const label of ['Reparatur', 'Motor', 'Turbo/Nitro', 'Reifen & Felgen', 'Bremsen', 'Scheiben', 'Spoiler', 'Hupe', 'Fahrzeuge']) {
    const ok = await page.evaluate((text) => {
      const tab = Array.from(document.querySelectorAll('.wg-workshop__tab')).find((t) => t.textContent.trim() === text);
      if (!tab) return 0;
      tab.click();
      return document.querySelectorAll('.wg-workshop__item').length;
    }, label);
    categoryCounts.push({ label, items: ok });
    await sleep(150);
  }
  check(`${name}: alle Kategorien haben Einträge`, categoryCounts.every((c) => c.items > 0), categoryCounts);
  await page.screenshot({ path: path.join(OUT_DIR, `werkstatt-${name}-fahrzeuge.png`) });

  // Zurück zu Lack und einen Ton kaufen (Glanzlack 100 $).
  await page.evaluate(() => {
    const tab = Array.from(document.querySelectorAll('.wg-workshop__tab')).find((t) => t.textContent.trim() === 'Lack');
    tab.click();
  });
  await sleep(300);
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('nebelhafen.save.v1') || '{}')?.player?.cash ?? null);
  const clicked = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('.wg-workshop__item'));
    const target = items.find((b) => !b.classList.contains('is-disabled') && !b.classList.contains('is-current') && /paint:/.test(b.textContent || '') === false && b.textContent.includes('$'));
    // Erste Farbe (nicht Lackart): Farbton-Buttons erkennt man am Farbfeld.
    const colorItem = items.find((b) => b.querySelector('.wg-workshop__swatch') && !b.classList.contains('is-current') && !b.classList.contains('is-disabled'));
    const pick = colorItem || target;
    if (!pick) return null;
    const label = pick.textContent;
    pick.click();
    return label;
  });
  await sleep(900);
  const after = await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('nebelhafen.save.v1') || '{}');
    return { cash: save?.player?.cash ?? null, tuning: save?.garage?.tuning?.kestrel240 ?? null };
  });
  check(`${name}: Lack-Kauf zieht 100 $ und speichert Tuning`, clicked !== null && before !== null && after.cash === before - 100 && after.tuning?.color !== null && after.tuning?.color !== undefined, { before, after, clicked: String(clicked).slice(0, 80) });
  await page.screenshot({ path: path.join(OUT_DIR, `werkstatt-${name}-nach-kauf.png`) });

  // Schließen-Knopf.
  await page.click('.wg-workshop__close');
  await sleep(400);
  const closed = await page.evaluate(() => document.querySelector('.wg-workshop').hidden === true);
  check(`${name}: Schließen-Knopf schließt das Panel`, closed);
  check(`${name}: keine Konsolenfehler`, errors.length === 0, errors.slice(0, 4));

  await ctx.close();
}

const browser = await chromium.launch();
try {
  await runViewport(browser, 'hoch-390x844', { width: 390, height: 844 });
  await runViewport(browser, 'quer-844x390', { width: 844, height: 390 });
} finally {
  await browser.close();
}
const failed = results.filter((r) => r.status === 'fail');
console.log(`\n${results.length - failed.length}/${results.length} Prüfungen bestanden.`);
fs.writeFileSync(path.join(__dirname, 'results', 'werkstatt-last-run.json'), JSON.stringify(results, null, 2));
process.exit(failed.length === 0 ? 0 : 1);
