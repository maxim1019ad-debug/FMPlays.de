import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { WEBGTA_VERSION } from './content.ts';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Spielversion ist mindestens v1.7 im Format vX.Y', () => {
  assert.match(WEBGTA_VERSION, /^v\d+\.\d+$/);
  const [major, minor] = WEBGTA_VERSION.slice(1).split('.').map(Number);
  assert.ok(major > 1 || (major === 1 && minor >= 7), `Version zu alt: ${WEBGTA_VERSION}`);
});

test('Hochformat: Nähe-Hinweise stehen über Navi-Panel und Minimap (kein Tap-Abfangen)', () => {
  const css = read('src/webgta/ui/ui.css');
  const start = css.lastIndexOf('@media (max-width: 720px) and (orientation: portrait)');
  assert.ok(start >= 0, 'Portrait-Medienabfrage fehlt');
  const block = css.slice(start, css.indexOf('}', css.indexOf('}', start) + 1) + 1);
  for (const sel of ['.wg-mission-hint', '.wg-shop-hint', '.wg-extra-hint']) {
    assert.ok(block.includes(sel), `${sel} fehlt im Portrait-Block`);
  }
  // Touch-Stapel unten links: 16 + 140 (Joystick-Freiraum) + 124 (Minimap) + 6 (Abstand) + 96 (Navi) + 12.
  assert.match(block, /bottom:\s*calc\(max\(16px, env\(safe-area-inset-bottom\)\) \+ 140px \+ 124px \+ 6px \+ 96px \+ 12px\)/);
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

test('Nähe-Hinweise sind mindestens 44 px hoch', () => {
  const uiCss = read('src/webgta/ui/ui.css');
  const missionsCss = read('src/webgta/missions/missions.css');
  assert.match(uiCss, /\.wg-shop-hint,\s*\.wg-extra-hint\s*\{\s*min-height:\s*44px;/);
  assert.match(missionsCss, /\.wg-mission-hint\s*\{[^}]*min-height:\s*44px;/);
});
