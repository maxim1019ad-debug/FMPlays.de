// Browser-Test Banden & Reviere (v6.1): Straßengang im Revier sehen, angreifen,
// Revier übernehmen (4 Mitglieder + 10 s Haltezeit), Einnahmen/Statistik, Handy-App
// „Reviere“, Bandenauftrag starten + abschließen + abbrechen, Story/Jobs/Polizei intakt.
// Zwei Handy-Formate (390x844 und 844x390), Screenshots unter docs/.
// Voraussetzungen wie in e2e/README.md (Playwright, Chromium, Dev-Server).
// In der Freebuff-VM nicht lokal ausführbar (Chromium-Systemlibs fehlen); der Ablauf
// wurde im Cloud-Browser mit derselben Debug-Schnittstelle `window.__webgta.gangs` geprüft.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3031/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'gangs-last-run.json');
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
  const logs = { consoleErrors: [], pageErrors: [] };
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text().slice(0, 240);
    if (/net::ERR_FAILED|net::ERR_ABORTED|GLTFLoader: Couldn't load texture/.test(t)) return;
    logs.consoleErrors.push(t);
  });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e).slice(0, 240)));
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true, null, { timeout: 300000 });
  await sleep(600);
  return { ctx, page, logs };
}

async function gangState(page) {
  return page.evaluate(() => window.__webgta.gangs.getState());
}

async function runViewport(browser, label, viewport, mobile) {
  const { ctx, page, logs } = await openPage(browser, viewport, mobile);
  const shot = (name) => path.join(ROOT, 'docs', `webgta-gangs-${name}-${label}.png`);

  const version = await page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
  check(`${label}: Startmenü zeigt Version`, /^v\d+\.\d+$/.test(version), version);
  const hasHook = await page.evaluate(() => typeof window.__webgta.gangs?.getState === 'function' && typeof window.__webgta.gangs?.damageMember === 'function');
  check(`${label}: Debug-Schnittstelle window.__webgta.gangs vorhanden`, hasHook === true);

  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 30000 });
  await sleep(1600);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());
  await sleep(300);

  // 1) Präsenz: Bande im Stammrevier (Kronenjungs am Kronenmarkt).
  await page.evaluate(() => window.__webgta.teleportPlayer(-50, -668, 0));
  let members = [];
  for (let i = 0; i < 60; i += 1) {
    await sleep(400);
    members = (await gangState(page)).members.filter((m) => m.gangId === 'kronen' && m.alive);
    if (members.length >= 2) break;
  }
  const base = await gangState(page);
  const gangIds = new Set(base.territories.map((t) => t.gangId));
  check(`${label}: 3 Banden mit je eigenem Revier`, base.territories.length === 3 && gangIds.size === 3 && base.territories.every((t) => t.owner === 'gang') && base.retaliationEnabled === true && base.maxMembers === 16, { territories: base.territories.map((t) => `${t.id}:${t.gangId}`), maxMembers: base.maxMembers });
  check(`${label}: Kronenjungs-Patrouille im Kronenmarkt sichtbar`, members.length >= 1 && members.every((m) => m.territoryId === 'kronenmarkt'), members.map((m) => m.id));
  check(`${label}: Bandenauto im Revier unterwegs/geparkt`, base.cars.some((c) => c.gangId === 'kronen' && c.territoryId === 'kronenmarkt'), base.cars.map((c) => c.id));
  await page.screenshot({ path: shot('revier') });

  // 2) Angriff/Provokation: Mitglied im eigenen Revier angreifen -> Angriff läuft.
  const firstTarget = members[0].id;
  const hit = await page.evaluate((id) => window.__webgta.gangs.damageMember(id, 500), firstTarget);
  await sleep(700);
  let st = await gangState(page);
  check(`${label}: Angriff startet Revierkampf (1/4 besiegt)`, hit === true && st.assault?.territoryId === 'kronenmarkt' && st.assault?.phase === 'assault' && st.assault?.defeated >= 1, st.assault);
  check(`${label}: Respekt der Kronenjungs sinkt nach Angriff`, st.respect.kronen <= -10, st.respect);

  // Restliche Angreifer in einem Tick ausschalten (echte TargetRegistry, kein Gegenfeuer).
  for (let round = 0; round < 6; round += 1) {
    const ids = (await gangState(page)).members.filter((m) => m.kind === 'assault' && m.alive).map((m) => m.id);
    if (ids.length === 0) break;
    await page.evaluate((list) => { for (const id of list) window.__webgta.gangs.damageMember(id, 500); }, ids);
    await sleep(500);
  }
  await page.evaluate(() => window.__webgta.teleportPlayer(-50, -668, 0));
  await sleep(500);
  await page.waitForFunction(() => {
    const el = document.querySelector('.wg-gangs-panel');
    return el && !el.hidden && /REVIERKAMPF/.test(el.innerText ?? '');
  }, null, { timeout: 20000 }).catch(() => {});
  st = await gangState(page);
  const panelText = await page.evaluate(() => document.querySelector('.wg-gangs-panel')?.innerText ?? '');
  const panelVisible = await page.evaluate(() => !document.querySelector('.wg-gangs-panel')?.hidden);
  check(`${label}: Haltephase nach 4 besiegen Mitgliedern`, st.assault !== null && st.assault.defeated === st.assault.required && ['holding', 'captured'].includes(st.assault.phase), st.assault);
  check(`${label}: Revierkampf-Panel sichtbar`, panelVisible && /REVIERKAMPF/.test(panelText), panelText.replace(/\s+/g, ' ').slice(0, 90));
  if (st.assault && st.assault.phase === 'holding') await page.screenshot({ path: shot('revierkampf') });

  // 3) Übernahme: 10 s Haltezeit im Revier -> Revier gehört der Crew.
  const cashBeforeCapture = await page.evaluate(() => window.__webgta.player.controller.cash);
  await page.waitForFunction(() => {
    const s = window.__webgta.gangs.getState();
    return s.territories.find((t) => t.id === 'kronenmarkt')?.owner === 'player';
  }, null, { timeout: 180000 });
  await sleep(500);
  st = await gangState(page);
  const cashAfterCapture = await page.evaluate(() => window.__webgta.player.controller.cash);
  const savedAfterCapture = await page.evaluate(() => JSON.parse(localStorage.getItem('nebelhafen.save.v1') ?? '{}').gangs ?? null);
  check(`${label}: Revier gehört der Crew (owner player)`, st.territories.find((t) => t.id === 'kronenmarkt')?.owner === 'player' && st.captures === 1, { captures: st.captures, owner: st.territories.find((t) => t.id === 'kronenmarkt')?.owner });
  check(`${label}: Übernahme-Belohnung 200 $`, cashAfterCapture - cashBeforeCapture === 200, { delta: cashAfterCapture - cashBeforeCapture });
  check(`${label}: Ruf umgeschaltet (Kronen feindlich, andere neutral)`, st.stances.kronen === 'hostile' && st.stances.neon === 'neutral' && st.stances.linden === 'neutral' && st.respect.kronen === -65, { respect: st.respect, stances: st.stances });
  check(`${label}: Save enthält Revier + Respekt (additiv unter gangs)`, savedAfterCapture?.territories?.kronenmarkt?.owner === 'player' && savedAfterCapture?.respect?.kronen === -65 && savedAfterCapture?.captures === 1, { respect: savedAfterCapture?.respect, captures: savedAfterCapture?.captures });

  // 4) Einnahmen: ein voller Takt (90 $), gedeckelt, in Statistik + Save.
  const income = await page.evaluate(() => {
    const before = window.__webgta.player.controller.cash;
    const ok = window.__webgta.gangs.forceIncome();
    const s = window.__webgta.gangs.getState();
    const tx = window.__webgta.save.phone.transactions.slice(-3).map((t) => ({ label: t.label, amount: t.amount }));
    return { ok, before, after: window.__webgta.player.controller.cash, incomeTotal: s.incomeTotal, tx, savedIncome: JSON.parse(localStorage.getItem('nebelhafen.save.v1') ?? '{}').gangs?.incomeTotal };
  });
  check(`${label}: Revier-Einnahme 90 $ ausgezahlt`, income.ok === true && income.after - income.before === 90 && income.incomeTotal === 90, income);
  check(`${label}: Einnahme in Bank-Statistik + Save`, income.tx.some((t) => /Revier-Einnahmen/.test(t.label) && t.amount === 90) && income.savedIncome === 90, income.tx);

  // 5) Handy-App „Reviere“: 3 Banden, Respekt, Stimmung, eigene Reviere.
  await page.evaluate(() => window.__webgta.phone.open());
  await sleep(500);
  const apps = await page.evaluate(() => [...document.querySelectorAll('.wg-phone-app')].map((b) => b.dataset.app));
  await page.evaluate(() => document.querySelector('.wg-phone-app[data-app="gangs"]')?.click());
  await sleep(600);
  const phoneView = await page.evaluate(() => ({
    title: document.querySelector('.wg-phone__app-title')?.textContent ?? '',
    cards: document.querySelectorAll('.wg-phone-gang').length,
    text: document.querySelector('.wg-phone-gangs')?.innerText ?? '',
  }));
  check(`${label}: Handy-App „Reviere“ vorhanden`, apps.includes('gangs') && phoneView.title === 'Reviere', { apps, title: phoneView.title });
  check(`${label}: Reviere-Ansicht zeigt 3 Banden, Respekt und Crew-Revier`, phoneView.cards === 3 && /Kronenjungs/.test(phoneView.text) && /Feindlich/.test(phoneView.text) && /Kronenmarkt: Deine Crew/.test(phoneView.text) && /Einnahmen gesamt: \$90/.test(phoneView.text), { cards: phoneView.cards });
  await page.screenshot({ path: shot('handy') });

  // 6) Bandenauftrag über das Handy starten (Vorratslieferung), Panel/Navi-Ziel prüfen.
  const offerClick = await page.evaluate(() => {
    const btn = document.querySelector('[data-gang-offer="kronen-delivery"]');
    btn?.click();
    return !!btn && !btn.disabled;
  });
  await sleep(600);
  st = await gangState(page);
  const phoneContractText = await page.evaluate(() => document.querySelector('.wg-phone-gangs__contract')?.innerText?.replace(/\n+/g, ' | ') ?? '');
  check(`${label}: Auftrag „Vorratslieferung“ per Handy gestartet`, offerClick && st.activeContract?.id === 'kronen-delivery' && st.activeContract?.stage === 0 && st.activeContract?.target?.label?.includes('Abholung'), st.activeContract);
  check(`${label}: Handy zeigt laufenden Auftrag mit Abbrechen-Knopf`, /LAUFENDER AUFTRAG/.test(phoneContractText) && /Auftrag abbrechen/.test(phoneContractText), phoneContractText.slice(0, 100));
  await page.evaluate(() => document.querySelector('.wg-phone__x')?.click());
  await page.waitForFunction(() => {
    const el = document.querySelector('.wg-gangs-panel');
    return el && !el.hidden && /AUFTRAG · VORRATSLIEFERUNG/.test(el.innerText ?? '');
  }, null, { timeout: 20000 }).catch(() => {});
  const contractPanel = await page.evaluate(() => ({ hidden: document.querySelector('.wg-gangs-panel')?.hidden, text: document.querySelector('.wg-gangs-panel')?.innerText?.replace(/\n+/g, ' | ') ?? '' }));
  check(`${label}: Auftrags-Panel mit Ziel sichtbar`, contractPanel.hidden === false && /AUFTRAG · VORRATSLIEFERUNG/.test(contractPanel.text), contractPanel.text.slice(0, 90));

  // 7) Auftrag abschließen: Kiste am Kronenmarkt abholen, mit Auto zum Hafenkai liefern.
  await page.evaluate(() => window.__webgta.teleportPlayer(-41, -678, 0));
  await page.waitForFunction(() => (window.__webgta.gangs.getState().activeContract?.stage ?? 0) >= 1, null, { timeout: 30000 });
  const cashBeforeDelivery = await page.evaluate(() => window.__webgta.player.controller.cash);
  await page.evaluate(() => {
    const gta = window.__webgta;
    const entry = gta.vehicles.spawnVehicle('kestrel240', -240, 560, 0);
    gta.vehicles.enterVehicle(entry);
    gta.player.setOnFoot(false);
  });
  await page.waitForFunction(() => window.__webgta.gangs.getState().activeContract === null, null, { timeout: 30000 });
  await sleep(400);
  st = await gangState(page);
  const cashAfterDelivery = await page.evaluate(() => window.__webgta.player.controller.cash);
  const savedAfterDelivery = await page.evaluate(() => JSON.parse(localStorage.getItem('nebelhafen.save.v1') ?? '{}').gangs ?? null);
  check(`${label}: Lieferung abgeschlossen (+260 $)`, cashAfterDelivery - cashBeforeDelivery === 260 && st.contractsDone === 1, { delta: cashAfterDelivery - cashBeforeDelivery, contractsDone: st.contractsDone });
  check(`${label}: Auftrag erhöht Respekt der Kronenjungs (+10)`, st.respect.kronen === -55 && savedAfterDelivery?.contractsDone === 1, { respect: st.respect, savedDone: savedAfterDelivery?.contractsDone });

  // 8) Auftrag abbrechen: Bandenrennen starten und über das Handy abbrechen.
  await page.evaluate(() => window.__webgta.vehicles.exitVehicle());
  await page.evaluate(() => window.__webgta.phone.open());
  await sleep(500);
  await page.evaluate(() => document.querySelector('.wg-phone-app[data-app="gangs"]')?.click());
  await sleep(500);
  await page.evaluate(() => document.querySelector('[data-gang-offer="neon-race"]')?.click());
  await sleep(600);
  const raceActive = await page.evaluate(() => window.__webgta.gangs.getState().activeContract?.id ?? null);
  await page.evaluate(() => document.querySelector('[data-gang-cancel]')?.click());
  await page.waitForFunction(() => document.querySelector('.wg-gangs-panel')?.hidden === true, null, { timeout: 15000 }).catch(() => {});
  await sleep(200);
  const afterCancel = await page.evaluate(() => ({ active: window.__webgta.gangs.getState().activeContract, panelHidden: document.querySelector('.wg-gangs-panel')?.hidden }));
  check(`${label}: Auftrag „Bandenrennen“ gestartet und per Handy abgebrochen`, raceActive === 'neon-race' && afterCancel.active === null && afterCancel.panelHidden === true, { raceActive, afterCancel });

  // 9) Missionen-App (Story) und Jobs bleiben intakt.
  await page.evaluate(() => document.querySelector('.wg-phone__back')?.click());
  await sleep(500);
  await page.evaluate(() => document.querySelector('.wg-phone-app[data-app="missions"]')?.click());
  await sleep(600);
  const missions = await page.evaluate(() => ({
    title: document.querySelector('.wg-phone__app-title')?.textContent ?? '',
    body: document.querySelector('.wg-phone__content')?.innerText ?? '',
    jobs: [...document.querySelectorAll('[data-job-start]')].map((b) => b.dataset.jobStart),
  }));
  check(`${label}: Story-Kapitel 1–8 in Missionen-App sichtbar`, missions.title === 'Missionen' && /Kapitel 1/.test(missions.body) && /Kapitel 8/.test(missions.body), missions.body.slice(0, 80));
  check(`${label}: Nebenjobs weiter in der Missionen-App`, missions.jobs.length >= 12 && missions.jobs.includes('taxi') && missions.jobs.includes('j2-fahrdienst'), missions.jobs);
  await page.evaluate(() => document.querySelector('.wg-phone__x')?.click());
  await sleep(400);

  const jobTest = await page.evaluate(() => {
    const gta = window.__webgta;
    gta.teleportPlayer(60, -60, 0);
    const started = gta.jobs2.start('fahrdienst');
    const activeId = gta.jobs2.getState?.()?.activeId ?? gta.jobs2.getState?.()?.active ?? null;
    const cancelled = gta.jobs2.cancel();
    const afterId = gta.jobs2.getState?.()?.activeId ?? gta.jobs2.getState?.()?.active ?? null;
    return { started, activeId, cancelled, afterId };
  });
  check(`${label}: Nebenjob (Fahrdienst) startet und bricht ab`, jobTest.started === true && jobTest.activeId === 'fahrdienst' && jobTest.cancelled === true && jobTest.afterId === null, jobTest);

  // 10) Polizei reagiert sinnvoll: ein Schuss -> Fahndung steigt, aber keine 5 Sterne.
  await page.evaluate(() => {
    const gta = window.__webgta;
    gta.teleportPlayer(0, -160, 0);
    gta.bus.emit('onWeaponFire', {
      weaponId: 'pistol',
      ammoInMagazine: 5,
      origin: { x: 0, y: 1.5, z: -160 },
      direction: { x: 0, y: 0, z: -1 },
      hit: true,
    });
  });
  await sleep(1200);
  const police = await page.evaluate(() => {
    const dbg = window.__webgta.police.getDebugState?.() ?? {};
    return { heat: window.__webgta.wanted?.().heat ?? dbg.heat ?? 0, level: dbg.level ?? 0 };
  });
  check(`${label}: Polizei reagiert auf Schuss (Fahndung > 0, < 5 Sterne)`, police.heat > 0 && police.level <= 2, police);

  const story = await page.evaluate(() => ({
    chapterIndex: window.__webgta.save.state.story.chapterIndex,
    hasEndings: Array.isArray(window.__webgta.save.state.story.endingsSeen),
    landStarted: window.__webgta.save.state.landStory?.started ?? true,
  }));
  check(`${label}: Storystand unangetastet (Kapitel 1, Enden-Liste vorhanden)`, story.chapterIndex === 0 && story.hasEndings === true, story);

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
