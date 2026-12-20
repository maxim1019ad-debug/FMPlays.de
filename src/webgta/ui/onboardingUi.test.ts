import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Hilfe ist über ? erreichbar, hat kurze Themen und Startziele', () => {
  const menus = read('src/webgta/ui/Menus.ts');
  assert.ok(menus.includes('wg-start-controls'), 'Startmenü braucht Hilfe-Knopf');
  assert.ok(menus.includes('wg-pause-controls'), 'Pausenmenü braucht Hilfe-Knopf');
  assert.ok(menus.includes('HELP_TOPICS'), 'Hilfe muss die kurzen Themen nutzen');
  assert.ok(menus.includes('wg-help-topic'), 'Themen-Chips fehlen');
  assert.ok(menus.includes('onHelpOpened'), 'Erstes Öffnen der Hilfe wird nicht vermerkt');
  assert.ok(menus.includes('isFirstHelpOpen'), 'Erstes Öffnen zeigt die Grundsteuerung');
  assert.ok(menus.includes('wg-start-goals'), 'Offener Startbildschirm mit Startzielen fehlt');
  assert.ok(menus.includes('START_GOAL_CARDS'), 'Startziele werden nicht aus den Daten gerendert');
  assert.ok(menus.includes('data-wg-goal'), 'Startziel-Karten fehlen');
  assert.ok(menus.includes('data-wg-hints'), 'Einstellungs-Schalter für Hinweise fehlt');
  const css = read('src/webgta/ui/ui.css');
  for (const sel of ['.wg-controls-board__topics', '.wg-help-topic', '.wg-start-goals', '.wg-start-goal', '.wg-tutorial--hint']) {
    assert.ok(css.includes(sel), `CSS fehlt: ${sel}`);
  }
});

test('Einstellungen: Tutorial neu starten, Hinweise, HUD-Farbschema und Alles zurücksetzen mit Sicherheitsabfrage', () => {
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
  assert.ok(menus.includes('onHintsEnabled'), 'Hinweise-Schalter-Callback fehlt');
  assert.ok(menus.includes('Hinweise'), 'Hinweise-Feld in den Einstellungen fehlt');
  const gameUi = read('src/webgta/ui/GameUi.ts');
  assert.ok(gameUi.includes('data-wg-hud-theme'), 'HUD-Farbschema wird nicht auf das UI-Wurzelelement angewendet');
  assert.ok(gameUi.includes('updateTutorial'), 'GameUi braucht Tutorial-Fortschritt');
  assert.ok(gameUi.includes('skipTutorial'), 'Tutorial überspringen fehlt');
  assert.ok(gameUi.includes('restartTutorial'), 'Tutorial neu starten fehlt');
  assert.ok(gameUi.includes('changeHintsEnabled'), 'Hinweise-Schalter fehlt in GameUi');
  assert.ok(gameUi.includes('showHint'), 'Einmalige Hinweise fehlen in GameUi');
  assert.ok(gameUi.includes('maybeShowStartGoals'), 'Startziele nach dem Einstieg fehlen');
  const css = read('src/webgta/ui/ui.css');
  assert.ok(css.includes('data-wg-hud-theme="contrast"'));
  assert.ok(css.includes('data-wg-hud-theme="light"'));
});

test('Tutorial-Banner im HUD: ein Hinweis gleichzeitig, Fortschritt, Überspringen, Startziel-Hinweis in main', () => {
  const hud = read('src/webgta/ui/Hud.ts');
  assert.ok(hud.includes('showTutorialStep'));
  assert.ok(hud.includes('showHint'));
  assert.ok(hud.includes('Überspringen'));
  assert.ok(hud.includes('wg-tutorial__progress'));
  const main = read('src/webgta/main.ts');
  for (const signal of ['walkedOnFoot', 'lookedAround', 'enteredVehicle', 'missionStarted']) {
    assert.ok(main.includes(signal), `Tutorial-Signal fehlt in main.ts: ${signal}`);
  }
  assert.ok(main.includes('currentTutorialStep'), 'main.ts nutzt die neuen Tutorial-Schritte nicht');
  assert.ok(main.includes('onTutorialFinished'), 'Abschluss-Hinweis fehlt');
  assert.ok(main.includes('FIRST_STEPS_HINT'), 'Erste-Schritte-Hinweis fehlt');
  assert.ok(main.includes('onStartGoal'), 'Startziel-Aktion fehlt in main.ts');
  for (const hint of ['weaponShop', 'fence', 'auction', 'job', 'map', 'phone', 'prison']) {
    assert.ok(main.includes(`'${hint}'`), `Hinweis-Auslöser fehlt in main.ts: ${hint}`);
  }
  for (const hint of ['touchDrive', 'touchAim', 'firstFight', 'firstEnter']) {
    assert.ok(main.includes(`'${hint}'`), `Handy-Hinweis fehlt in main.ts: ${hint}`);
  }
});

test('Startziele und Handy-Hinweise sind für Hoch- und Querformat gestaltet', () => {
  const css = read('src/webgta/ui/ui.css');
  const marker = '/* ------------------------------------------------------------- v9.5: Onboarding, Hilfe-Themen, Startziele */';
  const start = css.indexOf(marker);
  assert.ok(start >= 0, 'v9.5-Onboarding-CSS fehlt');
  const block = css.slice(start);
  // Hochformat: Karten untereinander.
  const portraitIdx = block.indexOf('@media (max-width: 720px) and (orientation: portrait)');
  assert.ok(portraitIdx >= 0, 'Hochformat-Regel fehlt');
  const portrait = block.slice(portraitIdx, portraitIdx + 900);
  assert.ok(portrait.includes('.wg-start-goals__cards'));
  assert.ok(portrait.includes('grid-template-columns: minmax(0, 1fr)'));
  assert.ok(portrait.includes('.wg-controls-board__box'));
  // Querformat: drei Karten nebeneinander, kompakt.
  const landscapeIdx = block.indexOf('@media (max-height: 460px)');
  assert.ok(landscapeIdx >= 0, 'Querformat-Regel fehlt');
  const landscape = block.slice(landscapeIdx, landscapeIdx + 1400);
  assert.ok(landscape.includes('.wg-start-goal'));
  assert.ok(landscape.includes('min-height: 84px'));
  assert.ok(landscape.includes('.wg-help-topic'));
  assert.ok(landscape.includes('.wg-tutorial--hint'));
  // Schmale Handys: Hinweis bleibt in der Breite.
  const narrowIdx = block.indexOf('@media (max-width: 420px)');
  assert.ok(narrowIdx >= 0, 'Schmal-Regel fehlt');
  assert.ok(block.slice(narrowIdx, narrowIdx + 500).includes('.wg-tutorial--hint'));
});
