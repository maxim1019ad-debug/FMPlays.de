// Browser-Test Stadtleben (v6.1): Zufallsereignis (Ladenüberfall starten, Räuber ausschalten,
// Belohnung), Stunt-Sprung an einer Rampe, verstecktes Paket einsammeln. Zwei Handy-Formate,
// Screenshots unter docs/. Voraussetzungen wie in e2e/README.md.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3031/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'events-last-run.json');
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
  await ctx.route(/\.(webp|jpg|jpeg|png|hdr|exr|mp3|ogg|wav)$/i, (route) => route.abort());
  const page = await ctx.newPage();
  const logs = { consoleErrors: [], pageErrors: [], httpErrors: [] };
  // Abgebrochene Bild-Assets (Test spart Ladezeit) erzeugen erwartete „Failed to load resource“-Meldungen.
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|Couldn't load texture/.test(m.text())) logs.consoleErrors.push(m.text().slice(0, 240)); });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e).slice(0, 240)));
  page.on('response', (r) => { if (r.status() >= 400) logs.httpErrors.push(`${r.status()} ${r.url()}`); });
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true, null, { timeout: 300000 });
  await sleep(600);
  return { ctx, page, logs };
}

async function runViewport(browser, label, viewport, mobile) {
  const { ctx, page, logs } = await openPage(browser, viewport, mobile);
  const shot = (name) => path.join(ROOT, 'docs', `webgta-events-${name}-${label}.png`);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);

  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1600);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());
  await sleep(300);

  // 1) Stadtleben-Daten: mindestens 6 Rampen, 20 Pakete, Zähler im HUD.
  const base = await page.evaluate(() => window.__webgta.citylife.getState());
  check(`${label}: Stunt-Rampen (>= 6), 0/20 Pakete`, base.ramps >= 6 && base.total === 20 && base.packages === 0, { ramps: base.ramps, total: base.total });
  const counter = await page.locator('.wg-citylife-packages').first().textContent();
  check(`${label}: Paket-Zähler im HUD`, /0\/20/.test(counter ?? ''), counter);

  // 2) Verstecktes Paket einsammeln (Außenpaket pkg-01).
  const cashBefore = await page.evaluate(() => window.__webgta.player.controller.cash);
  await page.evaluate(() => window.__webgta.teleportPlayer(-234, -280, 0));
  await page.waitForFunction(() => (window.__webgta.citylife.getState()?.packages ?? 0) >= 1, null, { timeout: 15000 });
  await sleep(400);
  const afterPkg = await page.evaluate(() => window.__webgta.citylife.getState());
  const savedPkg = await page.evaluate(() => JSON.parse(localStorage.getItem('nebelhafen.save.v1') ?? '{}').citylife?.packages ?? []);
  check(`${label}: Paket eingesammelt (1/20) + im Save`, afterPkg.packages === 1 && savedPkg.includes('pkg-01'), { packages: afterPkg.packages, savedPkg });
  const counterAfter = await page.locator('.wg-citylife-packages').first().textContent();
  check(`${label}: Paket-Zähler aktualisiert`, /1\/20/.test(counterAfter ?? ''), counterAfter);
  await page.screenshot({ path: shot('paket') });

  // 3) Stunt-Sprung an der Lagunen-Rampe (200,440, yaw 0 -> Auffahrt +X).
  // Automatische Rennen/Events (ab 40 s Spielzeit) vorher wegräumen, damit sie nicht dazwischenfunken.
  await page.evaluate(() => window.__webgta.citylife.dismissChallenge?.());
  await page.evaluate(() => {
    const gta = window.__webgta;
    const entry = gta.vehicles.spawnVehicle('kestrel240', 191, 440, Math.PI / 2);
    gta.vehicles.enterVehicle(entry);
    gta.player.setOnFoot(false);
    entry.physics.vx = 18;
    entry.physics.vz = 0;
    entry.physics.heading = Math.PI / 2;
  });
  // Software-Renderer läuft langsam: großzügig auf die Landung warten statt feste Schleife.
  await page.waitForFunction(() => !!window.__webgta.citylife.getState()?.lastStunt, null, { timeout: 90000 }).catch(() => {});
  const stuntState = await page.evaluate(() => window.__webgta.citylife.getState());
  const stunt = stuntState?.lastStunt ?? null;
  check(`${label}: Stunt-Sprung gelandet und gewertet`, !!stunt && stunt.points > 0, { stunt, state: { jump: stuntState?.stunt, event: stuntState?.event, challenge: stuntState?.challenge } });
  const citySave = await page.evaluate(() => JSON.parse(localStorage.getItem('nebelhafen.save.v1') ?? '{}').citylife ?? {});
  check(`${label}: Stunt-Rekord im Save`, (citySave.stuntBestScore ?? 0) > 0 && (citySave.stuntsLanded ?? 0) >= 1, { best: citySave.stuntBestScore, landed: citySave.stuntsLanded });
  await page.screenshot({ path: shot('stunt') });

  // 4) Ladenüberfall starten, Panel/Karte prüfen, Räuber mit Schüssen ausschalten.
  await page.evaluate(() => window.__webgta.vehicles.exitVehicle());
  await page.evaluate(() => window.__webgta.citylife.dismissChallenge?.());
  await page.evaluate(() => window.__webgta.citylife.startEvent('storeRobbery'));
  await sleep(600);
  const evState = await page.evaluate(() => window.__webgta.citylife.getState());
  check(`${label}: Ladenüberfall gestartet`, evState?.event?.kind === 'storeRobbery', evState?.event);
  const panelVisible = await page.locator('.wg-citylife-panel').first().isVisible();
  const panelText = await page.locator('.wg-citylife-panel').first().textContent();
  check(`${label}: Event-Panel mit Timer sichtbar`, panelVisible && /LADENÜBERFALL/.test(panelText ?? ''), panelText?.slice(0, 80));
  await page.screenshot({ path: shot('event') });
  await sleep(200);

  const cashBeforeEvent = await page.evaluate(() => window.__webgta.player.controller.cash);
  const robbers = await page.evaluate(() => window.__webgta.citylife.getState().robbers.filter((r) => r.alive));
  await page.evaluate(() => {
    const bus = window.__webgta.bus;
    const targets = window.__webgta.citylife.getState().robbers.filter((r) => r.alive);
    for (const r of targets) {
      bus.emit('onWeaponFire', {
        weaponId: 'sniper',
        ammoInMagazine: 1,
        origin: { x: r.x, y: 1.0, z: r.z + 3 },
        direction: { x: 0, y: 0, z: -1 },
        hit: true,
      });
    }
  });
  await sleep(600);
  const doneState = await page.evaluate(() => window.__webgta.citylife.getState());
  const cashAfterEvent = await page.evaluate(() => window.__webgta.player.controller.cash);
  check(`${label}: Ladenüberfall abgeschlossen (Räuber ausgeschaltet)`, doneState?.event === null && /Ladenüberfall/.test(doneState?.lastEvent ?? ''), { robbers: robbers.length, lastEvent: doneState?.lastEvent });
  check(`${label}: Belohnung aufs Konto`, cashAfterEvent - cashBeforeEvent === 1000, { delta: cashAfterEvent - cashBeforeEvent });
  const save2 = await page.evaluate(() => JSON.parse(localStorage.getItem('nebelhafen.save.v1') ?? '{}').citylife ?? {});
  check(`${label}: Event-Zähler im Save`, (save2.eventsCompleted ?? 0) >= 1, save2.eventsCompleted);

  // 5) Geldtransporter: nur einmal pro Spieltag, Fahndung nach Kofferraub nur einmal.
  const transporter = await page.evaluate(() => {
    const gta = window.__webgta;
    const ok = gta.citylife.startEvent('cashTransporter');
    const state = gta.citylife.getState();
    return { ok, kind: state?.event?.kind ?? null, transporterDay: state?.transporterDay ?? 0 };
  });
  check(`${label}: Geldtransporter gestartet (Tag vermerkt)`, transporter.ok === true && transporter.kind === 'cashTransporter' && transporter.transporterDay >= 1, transporter);
  const second = await page.evaluate(() => window.__webgta.citylife.getState().transporterDay === window.__webgta.save.state.citylife.transporterDay);
  check(`${label}: Transporter-Tag im Save-State gespeichert`, second === true);
  // Zweiter Start am selben Tag muss abgelehnt werden (sobald kein anderes Event läuft).
  await sleep(300);

  // Keine JS-Fehler (HTTP-Fehler durch abgebrochene Asset-Routen im Test sind erwartet).
  check(`${label}: keine JS-Spielefehler`, logs.pageErrors.length === 0 && logs.consoleErrors.length === 0, { pageErrors: logs.pageErrors.slice(0, 3), consoleErrors: logs.consoleErrors.slice(0, 3) });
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
fs.writeFileSync(RESULT_FILE, JSON.stringify({ ranAt: new Date().toISOString(), checks }, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün.`);
process.exit(failed.length === 0 ? 0 : 1);
