import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { WEBGTA_VERSION } from './content.ts';
import { TOUCH_BUTTONS, touchButtonsForContext } from './TouchControls.ts';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Spielversion ist mindestens v1.7 im Format vX.Y', () => {
  assert.match(WEBGTA_VERSION, /^v\d+\.\d+$/);
  const [major, minor] = WEBGTA_VERSION.slice(1).split('.').map(Number);
  assert.ok(major > 1 || (major === 1 && minor >= 7), `Version zu alt: ${WEBGTA_VERSION}`);
});

test('Hochformat: Nähe-Hinweise stehen über Navi-Panel und Minimap (kein Tap-Abfangen)', () => {
  const css = read('src/webgta/ui/ui.css');
  const heads = [...css.matchAll(/@media \(max-width: 720px\) and \(orientation: portrait\) \{/g)].map((m) => m.index ?? -1);
  const start = [...heads].reverse().find((i) => css.slice(i, i + 2500).includes('.wg-mission-hint')) ?? -1;
  assert.ok(start >= 0, 'Portrait-Medienabfrage mit Nähe-Hinweisen fehlt');
  const block = css.slice(start, start + 1500);
  for (const sel of ['.wg-mission-hint', '.wg-shop-hint', '.wg-extra-hint']) {
    assert.ok(block.includes(sel), `${sel} fehlt im Portrait-Block`);
  }
  // Touch-Stapel unten links: 12 + 120 (Joystick-Freiraum) + 104 (kleinere Minimap) + 6 + 96 (Navi) + 12.
  assert.match(block, /bottom:\s*calc\(max\(12px, env\(safe-area-inset-bottom\)\) \+ 120px \+ 104px \+ 6px \+ 96px \+ 12px\)/);
  // Hochformat: Missions-Banner unter der oberen Leiste (v7.3: Kopfzeile + Sammlungs-Zähler frei), volle Breite, kompakt.
  assert.match(block, /\.wg-hud__topcenter\s*\{[^}]*top:\s*calc\(max\(10px, env\(safe-area-inset-top\)\) \+ 168px\)/);
  assert.match(block, /\.wg-hud__topcenter\s*\{[^}]*width:\s*calc\(100vw - 20px\)/);
});

test('Grafikstufen: vier Stufen im Menü, Buttons mindestens 44 px, Ultra wählbar', () => {
  const menus = read('src/webgta/ui/Menus.ts');
  for (const label of ['Niedrig', 'Mittel', 'Hoch', 'Ultra']) {
    assert.ok(menus.includes(`'${label}'`), `Grafikstufe ${label} fehlt im Menü`);
  }
  assert.match(menus, /\['ultra', 'Ultra'\]/);
  assert.match(menus, /value === 'ultra'/, 'Ultra-Klick muss angenommen werden');
  // start- und Pausenmenü nutzen beide settingsHtml() → beide haben die vier Stufen.
  const settingsUses = menus.match(/\$\{settingsHtml\(\)\}/g) ?? [];
  assert.ok(settingsUses.length >= 2, 'Grafikstufen müssen im Start- und Pausenmenü stehen');
  const uiCss = read('src/webgta/ui/ui.css');
  // Die Preset-Buttons liegen in .wg-menu-row und erben min-height/min-width 44px.
  assert.match(uiCss, /\.wg-menu-row \.wg-menu-btn\s*\{[^}]*min-height:\s*44px;[^}]*min-width:\s*44px;/);
  assert.match(uiCss, /\.wg-preset-btn\.is-active/);
  const html = read('web-gta.html');
  for (const preset of ['low', 'medium', 'high', 'ultra']) {
    assert.ok(html.includes(`data-preset="${preset}"`), `Engine-Vorschau-Button ${preset} fehlt`);
  }
});

test('Touch-Knöpfe sind kontextabhängig (Auto vs. zu Fuß), mindestens 44 px, ohne festes Überlapp-Raster', () => {
  // Im Auto: Gas, Bremse, Handbremse, Nitro, Aussteigen, Waffe, Feuer, Sonderfunktion, Rad, Licht.
  const vehicle = touchButtonsForContext('vehicle');
  for (const id of ['gas', 'brake', 'handbrake', 'nitro', 'action', 'fire', 'vehicleAction']) {
    assert.ok(vehicle.includes(id), `Auto-Kontext braucht ${id}`);
  }
  for (const id of ['jump', 'crouch', 'dive', 'cover', 'parachute', 'aim', 'reload']) {
    assert.ok(!vehicle.includes(id), `Auto-Kontext darf ${id} nicht zeigen`);
  }
  // Zu Fuß: Sprint (nitro-id), Sprung, Deckung, Aktion.
  const foot = touchButtonsForContext('foot');
  for (const id of ['nitro', 'jump', 'cover', 'action']) assert.ok(foot.includes(id), `Fuß-Kontext braucht ${id}`);
  for (const id of ['gas', 'brake', 'handbrake', 'dive', 'parachute', 'crouch', 'vehicleAction']) {
    assert.ok(!foot.includes(id), `Fuß-Kontext darf ${id} nicht zeigen`);
  }
  assert.ok(touchButtonsForContext('water').includes('dive'), 'Wasser-Kontext zeigt TAUCHEN');
  assert.ok(touchButtonsForContext('air').includes('parachute'), 'Luft-Kontext zeigt SCHIRM');
  assert.ok(touchButtonsForContext('prison').includes('action'), 'Gefängnis-Kontext zeigt AKTION');
  assert.ok(foot.length < TOUCH_BUTTONS.length, 'zu Fuß werden weniger Knöpfe gezeigt als insgesamt definiert');

  const uiCss = read('src/webgta/ui/ui.css');
  // Mindestgröße 44 px bleibt.
  assert.match(uiCss, /\.wg-ctl-btn\s*\{\s*min-width:\s*44px;\s*min-height:\s*44px;/);
  assert.match(uiCss, /grid-template-columns:\s*repeat\(4, 48px\);\s*grid-auto-rows:\s*48px;/);
  // Keine festen grid-row/grid-column-Zellen mehr (ausgeblendete Knöpfe hinterlassen keine Lücken).
  assert.ok(!/\.wg-ctl-btn--(wheel|dodge|light|action|jump|brake)\s*\{[^}]*grid-row/.test(uiCss));
});

test('HUD: nur ein Missions-Banner gleichzeitig (Warteschlange, kompakt) und kleineres Touch-Minimap', () => {
  const hud = read('src/webgta/ui/Hud.ts');
  assert.ok(hud.includes('bannerQueue'), 'Missions-Warteschlange fehlt');
  assert.ok(hud.includes('showNextBanner'), 'nächstes Banner wird nicht nachgerückt');
  assert.match(hud, /this\.minimap\.resize\(active \? 104 : 164\)/, 'Touch-Minimap muss kleiner sein');
  const uiCss = read('src/webgta/ui/ui.css');
  assert.match(uiCss, /\.wg-hud--touch \.wg-hud__bottomleft\s*\{[^}]*112px/);
  assert.ok(read('src/webgta/police/prison.css').includes('.wg-in-prison .wg-hud'), 'Im Gefängnis muss das normale HUD ausgeblendet sein');
});

test('Grafik-Empfehlung: Hinweis im Startmenü vorhanden und gestaltet', () => {
  assert.ok(read('src/webgta/ui/Menus.ts').includes('wg-preset-auto-note'));
  assert.match(read('src/webgta/ui/ui.css'), /\.wg-preset-auto-note\s*\{[^}]*font-size:/);
});

test('Nähe-Hinweise sind mindestens 44 px hoch', () => {
  const uiCss = read('src/webgta/ui/ui.css');
  const missionsCss = read('src/webgta/missions/missions.css');
  assert.match(uiCss, /\.wg-shop-hint,\s*\.wg-extra-hint\s*\{\s*min-height:\s*44px;/);
  assert.match(missionsCss, /\.wg-mission-hint\s*\{[^}]*min-height:\s*44px;/);
});
