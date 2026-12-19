import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Steuerungstafel ist aus Start- und Pausenmenü erreichbar und nutzt Handy/Desktop-Daten', () => {
  const menus = read('src/webgta/ui/Menus.ts');
  assert.ok(menus.includes('wg-start-controls'), 'Startmenü braucht Steuerungstafel-Knopf');
  assert.ok(menus.includes('wg-pause-controls'), 'Pausenmenü braucht Steuerungstafel-Knopf');
  assert.ok(menus.includes('controlsBoardFor(touch)'), 'Tafel muss Handy-/Desktop-Inhalte umschalten');
  assert.ok(menus.includes('controlsBoardLabel(touch)'), 'Tafel muss Handy-/Desktop-Beschriftung zeigen');
  assert.match(menus, /setTouchActive\(active: boolean\)/);
  const css = read('src/webgta/ui/ui.css');
  assert.match(css, /\.wg-controls-board\s*\{/);
  assert.match(css, /\.wg-controls-board__body\s*\{/);
});

test('Einstellungen: Tutorial neu starten, HUD-Farbschema und Alles zurücksetzen mit Sicherheitsabfrage', () => {
  const menus = read('src/webgta/ui/Menus.ts');
  assert.ok(menus.includes('Tutorial neu starten'), 'Tutorial-Neustart in den Einstellungen fehlt');
  assert.ok(menus.includes('wg-pause-tutorial'), 'Tutorial-Neustart im Pausenmenü fehlt');
  assert.ok(menus.includes('data-wg-hudcolor'), 'HUD-Farbschema-Auswahl fehlt');
  assert.ok(menus.includes('Steuerungsempfindlichkeit'), 'Steuerungsempfindlichkeit fehlt');
  assert.ok(menus.includes('Kamera invertieren (Y)'), 'Kamera-Invertierung fehlt');
  assert.ok(menus.includes('Alles zurücksetzen'), 'Alles-zurücksetzen-Knopf fehlt');
  assert.ok(menus.includes('wg-reset-confirm'), 'Sicherheitsabfrage für Alles zurücksetzen fehlt');
  assert.ok(menus.includes('onResetAll'), 'Reset-Callback fehlt');
  assert.ok(menus.includes('onRestartTutorial'), 'Tutorial-Neustart-Callback fehlt');
  const gameUi = read('src/webgta/ui/GameUi.ts');
  assert.ok(gameUi.includes('data-wg-hud-theme'), 'HUD-Farbschema wird nicht auf das UI-Wurzelelement angewendet');
  assert.ok(gameUi.includes('updateTutorial'), 'GameUi braucht Tutorial-Fortschritt');
  assert.ok(gameUi.includes('skipTutorial'), 'Tutorial überspringen fehlt');
  assert.ok(gameUi.includes('restartTutorial'), 'Tutorial neu starten fehlt');
  const css = read('src/webgta/ui/ui.css');
  assert.match(css, /data-wg-hud-theme="contrast"/);
  assert.match(css, /data-wg-hud-theme="light"/);
});

test('Tutorial-Banner im HUD zeigt Fortschritt und Überspringen, Main speist die Aktionen ein', () => {
  const hud = read('src/webgta/ui/Hud.ts');
  assert.ok(hud.includes('showTutorialStep'));
  assert.ok(hud.includes('Überspringen'));
  assert.ok(hud.includes('wg-tutorial__progress'));
  const main = read('src/webgta/main.ts');
  for (const signal of [
    'walkedOnFoot',
    'lookedAround',
    'jumped',
    'enteredVehicle',
    'droveVehicle',
    'mapOpened',
    'routeSet',
    'missionStarted',
  ]) {
    assert.ok(main.includes(signal), `Tutorial-Signal fehlt in main.ts: ${signal}`);
  }
  assert.ok(main.includes('onTutorialFinished'), 'Abschluss-Hinweis (erste Schritte, Startgeld) fehlt');
  assert.ok(main.includes('FIRST_STEPS_HINT'), 'Erste-Schritte-Hinweis fehlt');
});
