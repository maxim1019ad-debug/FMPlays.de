/**
 * Browser-Test für das In-Game-Handy (Web GTA v2.1): 390x844 (Hochformat) und 844x390 (Querformat).
 * Screenshots landen unter docs/webgta-handy-<viewport>-<name>.png.
 *
 * Aufruf:
 *   WEBGTA_URL=http://127.0.0.1:3033/web-gta.html node e2e/webgta-phone.mjs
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

const checks = [];
function check(id, area, ok, detail) {
  checks.push({ id, area, status: ok ? 'pass' : 'fail', detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${id}${detail !== undefined ? ' – ' + JSON.stringify(detail).slice(0, 240) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BLOCKED_RE = /\.(webp|jpg|jpeg|png|hdr|exr)(\?|$)/i;

const click = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    el.click();
    return true;
  }, sel);


async function openPhoneApp(page, appId) {
  await page.evaluate((id) => {
    if (document.querySelector('.wg-phone')?.hidden !== false) window.__webgta.phone.open();
    if (document.querySelector('.wg-phone')?.hidden !== false) return;
    for (let i = 0; i < 8; i += 1) {
      const btn = document.querySelector(`.wg-phone-app[data-app="${id}"]`);
      if (btn) { btn.click(); return; }
      const dots = Array.from(document.querySelectorAll('.wg-phone__dot'));
      if (dots.length < 2) return;
      const active = dots.findIndex((d) => d.classList.contains('is-active'));
      dots[(active + 1) % dots.length]?.click();
    }
  }, appId);
  await sleep(350);
}
async function newPage(browser, viewport, touch) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('webgta.settings.v1', JSON.stringify({ preset: 'low' }));
    } catch {
      /* ignorieren */
    }
  });
  await ctx.route(/\.(webp|jpg|jpeg|png|hdr|exr)$/i, (route) => route.abort());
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
  const file = path.join(DOCS_DIR, `webgta-handy-${tag}-${name}.png`);
  await page.screenshot({ path: file });
  return path.basename(file);
}

async function runViewport(browser, tag, viewport, touch) {
  const { ctx, page, logs } = await newPage(browser, viewport, touch);
  try {
    await startNew(page);

    // 1. HUD-Handy-Knopf (>= 44 px) und Badge für die Begrüßung.
    const hudBtn = await page.evaluate(() => {
      const el = document.querySelector('.wg-phone-btn');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), badge: document.querySelector('.wg-phone-btn__badge')?.textContent ?? '', hidden: document.querySelector('.wg-phone-btn__badge')?.hidden === true };
    });
    await page.waitForFunction(() => (window.__webgta.save.state.phone.messages?.length ?? 0) >= 1, null, { timeout: 10000 }).catch(() => {});
    const badge = await page.evaluate(() => ({
      messages: window.__webgta.save.state.phone.messages.length,
      unread: window.__webgta.save.state.phone.messages.filter((m) => !m.read).length,
      badgeText: document.querySelector('.wg-phone-btn__badge')?.textContent ?? '',
      badgeHidden: document.querySelector('.wg-phone-btn__badge')?.hidden === true,
    }));
    check('HUD-Handy-Knopf ist mindestens 44 px groß', tag, !!hudBtn && hudBtn.w >= 44 && hudBtn.h >= 44, hudBtn);
    check('Begrüßung kommt an und zeigt Badge am Handy-Symbol', tag, badge.messages >= 1 && badge.unread >= 1 && badge.badgeHidden === false && badge.badgeText === String(badge.unread), badge);

    // 2. Handy per Taste H öffnen (zu Fuß).
    await page.keyboard.press('KeyH');
    await page.waitForFunction(() => document.querySelector('.wg-phone')?.hidden === false, null, { timeout: 8000 }).catch(() => {});
    const opened = await page.evaluate(() => {
      const root = document.querySelector('.wg-phone');
      const device = document.querySelector('.wg-phone__device')?.getBoundingClientRect();
      const apps = Array.from(document.querySelectorAll('.wg-phone-app')).map((el) => ({ id: el.dataset.app, h: Math.round(el.getBoundingClientRect().height) }));
      return {
        open: root && root.hidden === false,
        apps,
        device: device ? { x: Math.round(device.x), y: Math.round(device.y), w: Math.round(device.width), h: Math.round(device.height) } : null,
        vw: innerWidth,
        vh: innerHeight,
        scrollW: document.documentElement.scrollWidth,
        inputEnabled: window.__webgta.input.isEnabled,
      };
    });
    check('Taste H öffnet das Handy im Spiel', tag, opened.open && opened.inputEnabled === false, { open: opened.open, inputEnabled: opened.inputEnabled });
    check('Homescreen zeigt alle 7 Apps', tag, opened.apps.length === 7 && opened.apps.map((a) => a.id).join(',') === 'map,missions,messages,car,contacts,settings,bank', opened.apps);
    check(
      'Handy passt ins Hoch-/Querformat ohne Überlauf',
      tag,
      !!opened.device && opened.device.x >= 0 && opened.device.y >= 0 && opened.device.x + opened.device.w <= opened.vw + 1 && opened.device.y + opened.device.h <= opened.vh + 1 && opened.scrollW <= opened.vw,
      opened.device,
    );
    await shot(page, tag, 'home');

    // 3. Nachrichten: Thread öffnen, Badge leeren, Antwort mit vorgegebener Antwort.
    await click(page, '.wg-phone-app[data-app="messages"]');
    await sleep(250);
    const msgList = await page.evaluate(() => ({
      threads: document.querySelectorAll('.wg-phone-row--thread').length,
      badge: document.querySelector('.wg-phone-row__badge')?.textContent ?? '',
    }));
    check('Nachrichten-App listet Thread mit Ungelesen-Badge', tag, msgList.threads >= 1 && Number(msgList.badge) >= 1, msgList);
    await click(page, '.wg-phone-row--thread');
    await sleep(250);
    const thread = await page.evaluate(() => ({
      bubbles: document.querySelectorAll('.wg-phone-bubble').length,
      replies: Array.from(document.querySelectorAll('.wg-phone-reply')).map((b) => b.textContent),
      unreadAfterOpen: window.__webgta.save.state.phone.messages.filter((m) => !m.read && m.from !== 'player').length,
      hudBadgeHidden: document.querySelector('.wg-phone-btn__badge')?.hidden === true,
    }));
    check('Thread öffnen markiert als gelesen, zwei Antworten verfügbar', tag, thread.bubbles >= 1 && thread.replies.length === 2 && thread.unreadAfterOpen === 0 && thread.hudBadgeHidden === true, thread);
    await click(page, '.wg-phone-reply');
    await sleep(250);
    const replied = await page.evaluate(() => {
      const msgs = window.__webgta.save.state.phone.messages;
      return { count: msgs.length, playerMsgs: msgs.filter((m) => m.from === 'player').length, answered: msgs.some((m) => m.answeredReplyId === 'r1'), bubbles: document.querySelectorAll('.wg-phone-bubble').length };
    });
    check('Vorgegebene Antwort wird gesendet und gespeichert', tag, replied.answered && replied.playerMsgs === 1 && replied.bubbles >= 2, replied);
    await shot(page, tag, 'messages');
    await click(page, '.wg-phone__back');
    await sleep(150);

    // 4. Karte: Ziel antippen setzt Wegpunkt + Route, löschen entfernt ihn.
    await click(page, '.wg-phone__back');
    await sleep(150);
    await click(page, '.wg-phone-app[data-app="map"]');
    await sleep(500);
    const mapProbe = await page.evaluate(() => {
      const canvas = document.querySelector('.wg-phone-map__canvas');
      const map = document.querySelector('.wg-phone-map')?.getBoundingClientRect();
      const markers = document.querySelectorAll('.wg-phone-marker').length;
      return { canvasW: canvas?.width ?? 0, mapW: Math.round(map?.width ?? 0), markers };
    });
    check('Karte zeichnet Canvas mit Markern (Missionen, Wohnungen, Läden)', tag, mapProbe.canvasW > 0 && mapProbe.markers >= 8, mapProbe);
    const targetRow = '.wg-phone-mapapp .wg-phone-row';
    await click(page, targetRow);
    await sleep(200);
    const wpSet = await page.evaluate(() => {
      const wp = window.__webgta.save.state.phone.waypoint;
      const target = window.__webgta.navigation.resolveTarget();
      return { wp, targetId: target?.id ?? null, targetLabel: target?.label ?? null };
    });
    const routeOk = await page
      .waitForFunction(
        () => {
          const st = window.__webgta.navigation.getState();
          return st?.target?.id?.startsWith('phone-waypoint') && (st.route?.points?.length ?? 0) >= 2;
        },
        null,
        { timeout: 12000 },
      )
      .then(() => true)
      .catch(() => false);
    const routeProbe = await page.evaluate(() => {
      const st = window.__webgta.navigation.getState();
      return { targetId: st?.target?.id ?? null, points: st?.route?.points?.length ?? 0, label: st?.state?.label ?? null };
    });
    check('Ziel antippen setzt Wegpunkt und Navi-Route erscheint', tag, !!wpSet.wp && wpSet.targetId?.startsWith('phone-waypoint') && routeOk, { wpSet, routeProbe });
    await sleep(300);
    await shot(page, tag, 'map');
    await click(page, '[data-action="clear-waypoint"]');
    await sleep(200);
    const wpCleared = await page.evaluate(() => ({ wp: window.__webgta.save.state.phone.waypoint, targetId: window.__webgta.navigation.resolveTarget()?.id ?? null }));
    check('Wegpunkt löschen entfernt Wegpunkt und Route', tag, wpCleared.wp === null && wpCleared.targetId !== 'phone-waypoint', wpCleared);
    await click(page, '.wg-phone__back');
    await sleep(150);

    // 5. Auto rufen: Garagenauto kommt nach kurzer Wartezeit an die nächste Straße.
    await click(page, '.wg-phone-app[data-app="car"]');
    await sleep(250);
    await click(page, '[data-action="call-car"]');
    await sleep(300);
    const carPending = await page.evaluate(() => ({
      disabled: document.querySelector('[data-action="call-car"]')?.disabled === true,
      status: document.querySelector('.wg-phone-note--status')?.textContent ?? '',
    }));
    check('Auto rufen zeigt Wartezeit/Status', tag, carPending.disabled && carPending.status.includes('gerufen'), carPending);
    const carArrived = await page
      .waitForFunction(
        () => {
          const s = document.querySelector('.wg-phone-note--status')?.textContent ?? '';
          return s.includes('steht an der nächsten Straße');
        },
        null,
        { timeout: 12000 },
      )
      .then(() => true)
      .catch(() => false);
    const carProbe = await page.evaluate(() => {
      const w = window.__webgta;
      const c = w.player.controller;
      const pos = w.player.controller.position;
      const vehicles = w.vehicles.vehicles
        .filter((v) => v.physics.spec.id === 'kestrel240')
        .map((v) => ({ x: Math.round(v.physics.x), z: Math.round(v.physics.z), d: Math.round(Math.hypot(v.physics.x - pos.x, v.physics.z - pos.z)) }));
      return { owned: w.save.state.garage.owned, vehicles, status: document.querySelector('.wg-phone-note--status')?.textContent ?? '' };
    });
    check('Gerufenes Auto steht nach Wartezeit an der nächsten Straße', tag, carArrived && carProbe.vehicles.length >= 1 && carProbe.vehicles.some((v) => v.d < 90), carProbe);
    await shot(page, tag, 'car');
    await click(page, '.wg-phone__back');
    await sleep(150);

    // 6. Kontakte: gesprochener NPC erscheint mit Kurzinfo.
    await page.evaluate(() => {
      const w = window.__webgta;
      w.save.markNpcMet('lena');
      w.save.markNpcGift('rico');
    });
    await sleep(900);
    await click(page, '.wg-phone-app[data-app="contacts"]');
    await sleep(400);
    const contacts = await page.evaluate(() => {
      const names = Array.from(document.querySelectorAll('.wg-phone-contact .wg-phone-row__title')).map((e) => e.textContent);
      const lena = Array.from(document.querySelectorAll('.wg-phone-contact')).find((e) => e.textContent.includes('Lena'));
      return { names, lenaRole: lena?.querySelector('.wg-phone-row__role')?.textContent ?? '', lenaInfo: lena?.querySelector('.wg-phone-row__sub')?.textContent ?? '', giftMsg: window.__webgta.save.state.phone.messages.some((m) => m.id === 'm:tip:rico'), badge: !document.querySelector('.wg-phone-btn__badge')?.hidden === true };
    });
    check('Kontakte zeigen gesprochene NPCs mit Rolle und Tipp', tag, contacts.names.some((n) => n.includes('Lena')) && contacts.lenaRole.length > 0 && contacts.lenaInfo.includes('Tipp'), contacts);
    check('NPC-Tipp kommt als Nachricht an', tag, contacts.giftMsg, { giftMsg: contacts.giftMsg });
    await click(page, '.wg-phone__back');
    await sleep(150);

    // 7. Einstellungen wirken direkt auf das bestehende Save.
    await click(page, '.wg-phone-app[data-app="settings"]');
    await sleep(250);
    const settingsBefore = await page.evaluate(() => ({ ...window.__webgta.save.state.settings }));
    await click(page, '.wg-phone-seg__btn[data-crouch="toggle"]');
    await sleep(200);
    await click(page, '.wg-phone-seg__btn[data-look="high"]');
    await sleep(200);
    await click(page, '.wg-phone-toggle[data-aimassist]');
    await sleep(200);
    const settingsAfter = await page.evaluate(() => {
      const s = window.__webgta.save.state.settings;
      return { crouchMode: s.crouchMode, lookSensitivity: s.lookSensitivity, aimAssist: s.aimAssist, slider: !!document.querySelector('.wg-phone-slider') };
    });
    check(
      'Handy-Einstellungen ändern Ducken, Kamera und Zielhilfe',
      tag,
      settingsAfter.crouchMode === 'toggle' && settingsAfter.lookSensitivity === 'high' && settingsAfter.aimAssist === !settingsBefore.aimAssist && settingsAfter.slider,
      { before: { crouch: settingsBefore.crouchMode, look: settingsBefore.lookSensitivity, aim: settingsBefore.aimAssist }, after: settingsAfter },
    );
    await click(page, '.wg-phone__back');
    await sleep(150);

    // 8. Bank: Konto + Transaktionen (Kauf, Verkauf, Strafe).
    await page.evaluate(() => {
      const bus = window.__webgta.bus;
      bus.emit('onCashTransaction', { label: 'Autohaus: Verkauf', amount: 600, kind: 'sale' });
      bus.emit('onCashTransaction', { label: 'Imbiss: Hotdog', amount: -15, kind: 'purchase' });
      bus.emit('onCashTransaction', { label: 'Strafe: Verhaftung', amount: -100, kind: 'fine' });
    });
    await sleep(250);
    await openPhoneApp(page, 'bank');
    const bank = await page.evaluate(() => ({
      cash: document.querySelector('.wg-phone-bank__cash')?.textContent ?? '',
      rows: Array.from(document.querySelectorAll('.wg-phone-tx')).map((e) => e.textContent),
      saved: window.__webgta.save.state.phone.transactions.length,
    }));
    check('Bank zeigt Geldstand und letzte Transaktionen', tag, bank.cash.startsWith('$') && bank.rows.length === 3 && bank.rows.some((r) => r.includes('Autohaus: Verkauf')) && bank.rows.some((r) => r.includes('Strafe: Verhaftung')) && bank.saved >= 3, bank);
    await shot(page, tag, 'bank');
    await click(page, '.wg-phone__back');
    await sleep(150);

    // 9. Missionen/Story-App + „Zum Start“ bei laufender Story.
    await openPhoneApp(page, 'missions');
    const missionsApp = await page.evaluate(() => ({
      rows: document.querySelectorAll('.wg-phone-missions .wg-phone-row').length,
      text: document.querySelector('.wg-phone-missions')?.textContent ?? '',
    }));
    check('Missionen-App zeigt alle 5 Missionen und Story-Karte', tag, missionsApp.rows === 5 && missionsApp.text.includes('Story') && missionsApp.text.includes('Aktuelle Mission'), { rows: missionsApp.rows });
    await click(page, '.wg-phone__back');
    await sleep(150);
    await click(page, '.wg-phone__back');
    await sleep(150);
    await page.evaluate(() => {
      const w = window.__webgta;
      w.story.syncFromSave();
      w.story.continueStory();
    });
    await sleep(1000);
    // Cutscene-Karte überspringen, damit die Story aktiv bleibt (Dialog-Beat).
    const skipBtn = await page.evaluate(() => !!document.querySelector('.wg-story--card [data-wg-story-action="skip"]'));
    if (skipBtn) {
      await click(page, '.wg-story--card [data-wg-story-action="skip"]');
      await sleep(800);
    }
    await page.evaluate(() => {
      const w = window.__webgta;
      if (!w.phone.isOpen()) {
        if (w.input.isEnabled) w.phone.open();
        else w.phone.ui().openPhone();
      }
    });
    await sleep(500);
    const storyProbe = await page.evaluate(() => {
      const storyOpen = document.querySelector('.wg-phone')?.hidden === false;
      let teleportBtn = null;
      if (storyOpen) {
        document.querySelector('.wg-phone-app[data-app="missions"]')?.click();
      }
      return { storyOpen, active: window.__webgta.story.isStoryActive() };
    });
    await sleep(400);
    const teleportBtn = await page.evaluate(() => {
      const btn = document.querySelector('[data-action="teleport-start"]');
      return { exists: !!btn, label: btn?.textContent ?? '' };
    });
    check('Story läuft: Missionen-App zeigt „Zum Start“', tag, storyProbe.active && teleportBtn.exists && teleportBtn.label === 'Zum Start', { storyProbe, teleportBtn });
    // Story-UI ausblenden, damit die Screenshots nicht von der Cutscene verdeckt sind.
    await page.evaluate(() => {
      const w = window.__webgta;
      w.story.cancelCamera?.();
      for (const el of document.querySelectorAll('.wg-story, .wg-story-root, .wg-story--dialogue, .wg-story--card, .wg-story--mission')) {
        if (el instanceof HTMLElement && !el.classList.contains('wg-story-gallery')) el.style.display = 'none';
      }
    });
    await shot(page, tag, 'story');

    // 10. ESC schließt das Handy (nicht die Pause).
    await page.keyboard.press('Escape');
    await sleep(300);
    const closed = await page.evaluate(() => ({
      phoneHidden: document.querySelector('.wg-phone')?.hidden === true,
      playing: window.__webgta.ui.isPlaying,
      paused: window.__webgta.ui.isPaused,
      inputEnabled: window.__webgta.input.isEnabled,
    }));
    check('ESC schließt das Handy und kehrt ins Spiel zurück', tag, closed.phoneHidden && closed.playing && closed.paused === false && closed.inputEnabled === true, closed);

    // 11. Handy-Knopf (Touch) öffnet erneut; Zurück im Panel + Schließen.
    await click(page, '.wg-phone-btn');
    await sleep(300);
    const reopened = await page.evaluate(() => ({ open: document.querySelector('.wg-phone')?.hidden === false, backSize: (() => { document.querySelector('.wg-phone-app[data-app="settings"]')?.click(); const b = document.querySelector('.wg-phone__back')?.getBoundingClientRect(); return b ? { w: Math.round(b.width), h: Math.round(b.height) } : null; })() }));
    check('Handy-Knopf öffnet erneut; Zurück-Knopf ist mindestens 44 px', tag, reopened.open && !!reopened.backSize && reopened.backSize.w >= 44 && reopened.backSize.h >= 44, reopened);
    await click(page, '.wg-phone__back');
    await sleep(150);
    await click(page, '.wg-phone__close-btn');
    await sleep(250);
    const closedByBtn = await page.evaluate(() => document.querySelector('.wg-phone')?.hidden === true && window.__webgta.ui.isPlaying);
    check('Schließen-Knopf schließt das Handy', tag, closedByBtn, closedByBtn);

    // 12. Save enthält Handy-Daten additiv.
    const saved = await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('nebelhafen.save.v1') || '{}');
      return { version: raw.version, hasPhone: !!raw.phone, messages: raw.phone?.messages?.length ?? 0, contacts: raw.phone?.contacts?.length ?? 0, tx: raw.phone?.transactions?.length ?? 0 };
    });
    check('Spielstand (nebelhafen.save.v1) enthält Handy-Daten', tag, saved.version === 2 && saved.hasPhone && saved.messages >= 2 && saved.contacts >= 1 && saved.tx >= 3, saved);

    const errs = {
      consoleErrors: logs.consoleErrors.filter((m) => !/Failed to load resource|Couldn't load texture/.test(m)),
      pageErrors: logs.pageErrors,
      httpErrors: logs.httpErrors.filter((m) => !BLOCKED_RE.test(m)),
    };
    check('Keine JS-Fehler oder echten 404 im Handy-Test', tag, errs.consoleErrors.length === 0 && errs.pageErrors.length === 0 && errs.httpErrors.length === 0, errs);
  } finally {
    await ctx.close();
  }
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    await runViewport(browser, '390x844', { width: 390, height: 844 }, true);
    await runViewport(browser, '844x390', { width: 844, height: 390 }, true);
  } finally {
    await browser.close();
  }
  const failed = checks.filter((c) => c.status !== 'pass');
  console.log(`\n${checks.length - failed.length}/${checks.length} Checks grün.`);
  if (failed.length > 0) {
    console.log('Fehlgeschlagen:', failed.map((c) => c.id).join(' | '));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
