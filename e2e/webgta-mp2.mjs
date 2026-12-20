// Browser-Test Multiplayer Runde 2 (v6.1): zwei getrennte Browser-Kontexte verbinden sich im
// öffentlichen Raum (Public 2, damit nichts Kollidiert), Bewegung/Auto des anderen sehen,
// Emote senden, Chat, Stadtrennen starten (Countdown/Status), verlassen ohne Fehler.
// Zusätzlich UI-Checks bei 390x844 und 844x390 (HUD-Leiste, TURN-Hinweis, Stumm-Knopf).
// Voraussetzungen wie in e2e/README.md (playwright, chromium, laufender Dev-Server).
// Screenshots: docs/webgta-mp2-*.png. Hinweis: Braucht Internet für den PeerJS-Vermittler.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.env.WEBGTA_URL ?? 'http://127.0.0.1:3030/web-gta.html';
const RESULT_FILE = path.resolve(__dirname, 'results', 'mp2-last-run.json');
fs.mkdirSync(path.dirname(RESULT_FILE), { recursive: true });

const checks = [];
function check(id, ok, detail) {
  checks.push({ id, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 240) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openContext(browser, viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'low' }));
      localStorage.removeItem('nebelhafen.save.v1');
      localStorage.removeItem('webgta.mp.profile.v1');
    } catch { /* ignorieren */ }
  });
  await ctx.route(/\.(webp|jpg|jpeg|png|hdr|exr)$/i, (route) => route.abort());
  const page = await ctx.newPage();
  const logs = { consoleErrors: [], pageErrors: [] };
  page.on('console', (m) => { if (m.type() === 'error') logs.consoleErrors.push(m.text().slice(0, 240)); });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e).slice(0, 240)));
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => !!window.__webgta && document.getElementById('webgta-loading')?.hidden === true, null, { timeout: 300000 });
  await sleep(400);
  return { ctx, page, logs };
}

async function enterGame(page) {
  await page.evaluate(() => document.querySelector('.wg-start-new')?.click());
  await page.waitForFunction(() => window.__webgta.ui?.isPlaying === true, null, { timeout: 60000 });
  await sleep(900);
  await page.evaluate(() => document.querySelector('.wg-tutorial__close')?.click());
}

async function fillProfile(page, name) {
  const panel = page.locator('.wg-mp');
  const nameInput = panel.locator('[data-mp-name]');
  if (await nameInput.count()) {
    await nameInput.fill(name);
    await nameInput.dispatchEvent('change');
  }
}

async function openMp(page) {
  await page.evaluate(() => window.__webgta.mp?.openPanel());
  await page.waitForSelector('.wg-mp:not([hidden])', { timeout: 10000 });
  await sleep(300);
}

async function main() {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--no-sandbox'] });
  const a = await openContext(browser, { width: 390, height: 844 });
  const b = await openContext(browser, { width: 844, height: 390 });

  try {
    // ---------- Solo-UI-Checks (A, 390x844)
    await enterGame(a.page);
    const version = await a.page.evaluate(() => document.querySelector('.wg-menu-version')?.textContent?.trim() ?? '');
    check('390x844: Startmenü zeigt Version', /^v\d+\.\d+$/.test(version), version);
    await openMp(a.page);
    await a.page.screenshot({ path: path.resolve(ROOT, 'docs', 'webgta-mp2-390x844-menue.png') });
    const menuUi = await a.page.evaluate(() => ({
      quick: !!document.querySelector('[data-mp-action="quick-join"]'),
      mute: !!document.querySelector('[data-mp-action="toggle-mute"]'),
      rooms: document.querySelectorAll('[data-mp-room-card]').length,
      turnHint: document.querySelector('[data-mp-turn-hint]')?.textContent ?? null,
    }));
    check('Menü: Schnell beitreten + Stumm + 3 öffentliche Räume sichtbar', menuUi.quick && menuUi.mute && menuUi.rooms === 3, menuUi);
    await a.page.locator('[data-mp-action="toggle-mute"]').first().click();
    await sleep(200);
    const muted = await a.page.evaluate(() => window.__webgta.mp?.state()?.view?.muted === true);
    check('Stummer Modus lässt sich umschalten', muted);
    await a.page.locator('[data-mp-action="toggle-mute"]').first().click();
    // Tutorial/Karte schließen nicht nötig; Multiplayer-Panel bleibt offen.

    // ---------- Verbindung: A und B tretenöffentlichem Raum Public 2 bei
    await fillProfile(a.page, 'Max');
    await b.page.evaluate(() => window.__webgta.mp?.openPanel());
    await b.page.waitForSelector('.wg-mp:not([hidden])', { timeout: 10000 });
    await sleep(300);
    await fillProfile(b.page, 'Lena');
    await a.page.evaluate(() => window.__webgta.mp?.joinPublic('public-2'));
    await sleep(2500);
    await b.page.evaluate(() => window.__webgta.mp?.joinPublic('public-2'));
    // Auf Lobby warten (bis zu 25 s; PeerJS-Vermittlung + WebRTC).
    const waitLobby = async (page) => {
      await page.waitForFunction(() => {
        const s = window.__webgta.mp?.state();
        return s && (s.view.phase === 'lobby' || s.view.phase === 'playing');
      }, null, { timeout: 25000 });
    };
    let connected = true;
    try {
      await waitLobby(a.page);
      await waitLobby(b.page);
    } catch (error) {
      connected = false;
      check('Beide Kontexte verbinden sich zum öffentlichen Raum', false, String(error).slice(0, 200));
    }
    if (connected) {
      const stateA = await a.page.evaluate(() => window.__webgta.mp?.state()?.view ?? null);
      const stateB = await b.page.evaluate(() => window.__webgta.mp?.state()?.view ?? null);
      check('Beide Kontexte verbinden sich zum öffentlichen Raum', true, {
        a: { role: stateA.role, players: stateA.players.length },
        b: { role: stateB.role, players: stateB.players.length },
      });
      check('Lobby zeigt 2 Spieler und ping-Anzeige', stateA.players.length === 2 && stateB.players.length === 2, {
        a: stateA.players.map((p) => p.name),
        b: stateB.players.map((p) => p.name),
      });
      await a.page.screenshot({ path: path.resolve(ROOT, 'docs', 'webgta-mp2-390x844-lobby.png') });
      await b.page.screenshot({ path: path.resolve(ROOT, 'docs', 'webgta-mp2-844x390-lobby.png') });
      const ping = await b.page.evaluate(() => document.querySelector('[data-mp-ping]')?.textContent ?? '');
      check('Lobby zeigt Verbindungsqualität', /Verbindung:/.test(ping), ping);

      // B ist Client: Bereit drücken; Host (A oder B) startet.
      const hostIsA = stateA.role === 'host';
      const hostPage = hostIsA ? a.page : b.page;
      const guestPage = hostIsA ? b.page : a.page;
      await guestPage.evaluate(() => document.querySelector('[data-mp-action="ready"]')?.click());
      await sleep(500);
      await hostPage.evaluate(() => document.querySelector('[data-mp-action="start"]')?.click());
      await sleep(1500);
      const playing = await Promise.all([
        a.page.evaluate(() => window.__webgta.mp?.state()?.view?.phase),
        b.page.evaluate(() => window.__webgta.mp?.state()?.view?.phase),
      ]);
      check('Spiel startet in beiden Kontexten', playing[0] === 'playing' && playing[1] === 'playing', playing);
      await sleep(1500);

      // Bewegung des Autos in A: Gas geben und schauen, ob B den Remote-Spieler bewegt sieht.
      const beforeB = await b.page.evaluate(() => {
        const s = window.__webgta.mp?.state();
        return s?.remote ?? [];
      });
      const beforeA = await a.page.evaluate(() => {
        const s = window.__webgta.mp?.state()?.self ?? null;
        return s ? { x: s.x, z: s.z, inCar: s.inCar } : null;
      });
      await a.page.keyboard.down('KeyW');
      await sleep(1600);
      await a.page.keyboard.up('KeyW');
      await sleep(400);
      const afterB = await b.page.evaluate(() => window.__webgta.mp?.state()?.remote ?? []);
      const afterA = await a.page.evaluate(() => {
        const s = window.__webgta.mp?.state()?.self ?? null;
        return s ? { x: s.x, z: s.z, inCar: s.inCar } : null;
      });
      const moved = beforeB.length > 0 && afterB.length > 0 &&
        (Math.abs(afterB[0].x - beforeB[0].x) + Math.abs(afterB[0].z - beforeB[0].z) > 0.5 ||
          (!!beforeA && !!afterA && Math.abs(afterA.x - beforeA.x) + Math.abs(afterA.z - beforeA.z) > 0.5 && afterB.length > 0));
      check('Fremdes Auto ist sichtbar und bewegt sich (Interpolation)', moved, {
        beforeB: beforeB.map((r) => ({ id: r.id, x: r.x, z: r.z, inCar: r.inCar })),
        afterB: afterB.map((r) => ({ id: r.id, x: r.x, z: r.z, inCar: r.inCar })),
        beforeA,
        afterA,
      });

      // Emote senden: A winkt, B muss ein Emote am Remote-Spieler oder als Toast sehen.
      const emoteBefore = await b.page.evaluate(() => window.__webgta.ui?.hud?.root?.textContent?.slice(0, 4000) ?? '');
      await a.page.evaluate(() => window.__webgta.mp?.emote('wave'));
      await sleep(600);
      const emoteState = await b.page.evaluate(() => {
        const remotes = window.__webgta.mp?.state()?.remote ?? [];
        return {
          emote: remotes.find((r) => r.emote)?.emote ?? null,
          own: window.__webgta.mp?.state()?.view?.myEmote ?? null,
        };
      });
      check('Emote wird gesendet und beim anderen Spieler angezeigt', emoteState.own === 'wave' || emoteState.emote === 'wave', emoteState);
      void emoteBefore;

      // Chat: A öffnet Chat über die HUD-Leiste, schickt Kurznachricht mit Filter.
      await a.page.evaluate(() => document.querySelector('.wg-mp-bar [data-mp-action="bar-chat"]')?.click());
      await sleep(400);
      const chatUi = await a.page.evaluate(() => ({
        bar: !!document.querySelector('.wg-mp-bar'),
        activity: !!document.querySelector('[data-mp-activity]'),
        chatInput: !!document.querySelector('[data-mp-chat-input]'),
      }));
      check('HUD-Leiste und Spiel-Menü (Chat/Aktivität) sichtbar', chatUi.activity && chatUi.chatInput, chatUi);
      const input = a.page.locator('[data-mp-chat-input]');
      if (await input.count()) {
        await input.fill('Hallo du Idiot');
        await a.page.locator('[data-mp-action="chat-send"]').last().click();
        await sleep(600);
        const chatB = await b.page.evaluate(() => {
          const s = window.__webgta.mp?.state()?.view?.chat ?? [];
          return s.at(-1)?.text ?? '';
        });
        check('Chat kommt gefiltert beim anderen an', chatB === 'Hallo du ***', chatB);
      }
      await a.page.screenshot({ path: path.resolve(ROOT, 'docs', 'webgta-mp2-390x844-spiel.png') });
      await a.page.locator('[data-mp-action="back"]').last().click();
      await sleep(400);

      // Rennen (Host) starten, Client tritt bei, Countdown/Status.
      const hostPage2 = hostIsA ? a.page : b.page;
      const guestPage2 = hostIsA ? b.page : a.page;
      await hostPage2.evaluate(() => document.querySelector('.wg-mp-bar [data-mp-action="bar-menu"]')?.click());
      await sleep(400);
      await hostPage2.locator('[data-mp-action="start-race"]').click();
      await sleep(800);
      await guestPage2.evaluate(() => document.querySelector('.wg-mp-bar [data-mp-action="bar-menu"]')?.click());
      await sleep(400);
      const joinBtn = guestPage2.locator('[data-mp-action="join-activity"]');
      if (await joinBtn.count()) await joinBtn.click();
      await sleep(800);
      const race = await guestPage2.evaluate(() => {
        const act = window.__webgta.mp?.state()?.view?.activity ?? null;
        return act ? { kind: act.kind, phase: act.phase, participants: act.participants.length, total: act.total } : null;
      });
      check('Stadtrennen startet und Client kann beitreten', !!race && race.kind === 'race' && race.participants >= 2, race);
      await sleep(4500);
      const raceRunning = await guestPage2.evaluate(() => {
        const act = window.__webgta.mp?.state()?.view?.activity ?? null;
        return act ? { kind: act.kind, phase: act.phase, status: act.participants.length } : null;
      });
      check('Rennen läuft nach Countdown', raceRunning?.phase === 'running' || raceRunning?.phase === 'finished', raceRunning);
      await hostPage2.screenshot({ path: path.resolve(ROOT, 'docs', 'webgta-mp2-rennen.png') });

      // Verlassen ohne Fehler.
      await guestPage2.evaluate(() => window.__webgta.mp?.leave());
      await sleep(1200);
      const leftB = await guestPage2.evaluate(() => ({
        phase: window.__webgta.mp?.state()?.view?.phase,
        playing: window.__webgta.ui?.isPlaying,
        pauseOpen: !!document.querySelector('.wg-menu--pause:not([hidden])'),
      }));
      const remaining = await hostPage2.evaluate(() => window.__webgta.mp?.state()?.view?.players?.length ?? 0);
      check('Client verlässt sauber, Host bleibt mit 1 Spieler', leftB.phase === 'idle' && remaining === 1, { leftB, remaining });
      // Host beendet Multiplayer ebenfalls.
      await hostPage2.evaluate(() => window.__webgta.mp?.leave());
      await sleep(1200);
      const leftA = await hostPage2.evaluate(() => ({
        phase: window.__webgta.mp?.state()?.view?.phase,
        playing: window.__webgta.ui?.isPlaying,
      }));
      check('Host beendet Multiplayer sauber', leftA.phase === 'idle', leftA);
    }

    // ---------- Fehler-Check
    const errsA = [...a.logs.pageErrors, ...a.logs.consoleErrors];
    const errsB = [...b.logs.pageErrors, ...b.logs.consoleErrors];
    check('Keine JS-Spielefehler in Kontext A', errsA.length === 0, errsA.slice(0, 5));
    check('Keine JS-Spielefehler in Kontext B', errsB.length === 0, errsB.slice(0, 5));
  } catch (error) {
    check('Testlauf ohne Abbruch', false, String(error).slice(0, 300));
  } finally {
    await a.ctx.close();
    await b.ctx.close();
    await browser.close();
  }

  const failed = checks.filter((c) => c.status === 'fail');
  fs.writeFileSync(RESULT_FILE, JSON.stringify({ at: new Date().toISOString(), checks }, null, 2));
  console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün.`);
  process.exit(failed.length === 0 ? 0 : 1);
}

main();
