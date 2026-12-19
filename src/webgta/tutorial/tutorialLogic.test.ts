import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_TUTORIAL_SIGNALS,
  TUTORIAL_START_BONUS,
  TUTORIAL_STEPS,
  TUTORIAL_TOTAL_STEPS,
  advanceTutorial,
  createDefaultTutorialSave,
  createLegacyTutorialSave,
  currentTutorialStep,
  isTutorialActive,
  restartTutorial,
  sanitizeTutorialSave,
  skipTutorial,
  tutorialStepText,
  type TutorialSave,
  type TutorialSignals,
} from './tutorialLogic.ts';

const SIGNAL_BY_STEP: Readonly<Record<string, keyof TutorialSignals>> = {
  walk: 'walkedOnFoot',
  look: 'lookedAround',
  jump: 'jumped',
  enterCar: 'enteredVehicle',
  drive: 'droveVehicle',
  phone: 'phoneOpened',
  map: 'mapOpened',
  route: 'routeSet',
  mission: 'missionStarted',
};

test('Tutorial-Schritte decken alle geforderten Aktionen in der richtigen Reihenfolge ab', () => {
  assert.deepEqual([...TUTORIAL_STEPS], [
    'walk',
    'look',
    'jump',
    'enterCar',
    'drive',
    'phone',
    'map',
    'route',
    'mission',
  ]);
  assert.equal(TUTORIAL_TOTAL_STEPS, 9);
  assert.ok(TUTORIAL_START_BONUS > 0);
});

test('Neuer Spielstand startet Tutorial bei Schritt 0; alter Spielstand ohne Feld startet ohne Tutorial', () => {
  const fresh = createDefaultTutorialSave();
  assert.equal(fresh.completed, false);
  assert.equal(fresh.step, 0);
  assert.equal(isTutorialActive(fresh), true);
  assert.equal(currentTutorialStep(fresh), 'walk');

  // Fehlendes tutorial-Feld (alter Spielstand) → erledigt, kein Tutorial.
  const legacy = sanitizeTutorialSave(undefined, true);
  assert.equal(legacy.completed, true);
  assert.equal(legacy.skipped, false);
  assert.equal(isTutorialActive(legacy), false);
  assert.equal(currentTutorialStep(legacy), null);

  // Vorhandenes Feld wird gelesen, kaputte Werte werden bereinigt.
  const stored = sanitizeTutorialSave({ completed: false, skipped: false, step: 4, bonusGranted: true });
  assert.equal(stored.step, 4);
  assert.equal(stored.bonusGranted, true);
  const bad = sanitizeTutorialSave({ completed: 'ja', step: 999, skipped: 1, bonusGranted: 'nein' });
  assert.equal(bad.completed, true);
  assert.equal(bad.step, TUTORIAL_TOTAL_STEPS);
  assert.equal(bad.skipped, false);
  assert.equal(bad.bonusGranted, false);
});

test('Jeder Schritt verschwindet erst nach seiner Aktion und schaltet dann zum nächsten weiter', () => {
  let tutorial = createDefaultTutorialSave();
  for (let i = 0; i < TUTORIAL_STEPS.length; i += 1) {
    const step = TUTORIAL_STEPS[i]!;
    const key = SIGNAL_BY_STEP[step]!;
    assert.equal(currentTutorialStep(tutorial), step);
    // Falsches Signal (andere Aktion) zählt nicht.
    const wrongKey = step === 'walk' ? 'lookedAround' : 'walkedOnFoot';
    const wrong = advanceTutorial(tutorial, { [wrongKey]: true });
    assert.equal(wrong.advanced, false);
    assert.equal(wrong.tutorial.step, i);
    // Richtiges Signal schließt den Schritt ab.
    const result = advanceTutorial(tutorial, { [key]: true });
    assert.equal(result.advanced, true);
    assert.equal(result.tutorial.step, i + 1);
    assert.equal(result.completedNow, i === TUTORIAL_STEPS.length - 1);
    tutorial = result.tutorial;
  }
  assert.equal(tutorial.completed, true);
  assert.equal(tutorial.step, TUTORIAL_TOTAL_STEPS);
  assert.equal(isTutorialActive(tutorial), false);
  assert.equal(currentTutorialStep(tutorial), null);
  // Weitere Signale ändern nichts mehr.
  const after = advanceTutorial(tutorial, { ...EMPTY_TUTORIAL_SIGNALS, missionStarted: true });
  assert.equal(after.advanced, false);
  assert.equal(after.tutorial, tutorial);
});

test('Überspringen und Neustarten des Tutorials', () => {
  const progressed: TutorialSave = { ...createDefaultTutorialSave(), step: 3, bonusGranted: true };
  const skipped = skipTutorial(progressed);
  assert.equal(skipped.completed, true);
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.step, TUTORIAL_TOTAL_STEPS);
  assert.equal(skipped.bonusGranted, true, 'Bonus-Vermerk bleibt beim Überspringen erhalten');

  const restarted = restartTutorial(skipped);
  assert.equal(restarted.completed, false);
  assert.equal(restarted.skipped, false);
  assert.equal(restarted.step, 0);
  assert.equal(restarted.bonusGranted, true, 'Neustart zahlt den Bonus nicht doppelt');
  assert.equal(currentTutorialStep(restarted), 'walk');
});

test('Banner-Texte sind für Handy und Desktop unterschiedlich beschriftet', () => {
  for (const step of TUTORIAL_STEPS) {
    const desktop = tutorialStepText(step, false);
    const touch = tutorialStepText(step, true);
    assert.ok(desktop.length > 10 && desktop.endsWith('.'), `Desktop-Text fehlt: ${step}`);
    assert.ok(touch.length > 10 && touch.endsWith('.'), `Touch-Text fehlt: ${step}`);
    assert.notEqual(desktop, touch, `Handy- und Desktop-Text sind gleich: ${step}`);
  }
  assert.match(tutorialStepText('phone', false), /H/);
  assert.match(tutorialStepText('phone', true), /Handy-Knopf/);
  assert.match(tutorialStepText('map', false), /B/);
  assert.match(tutorialStepText('map', true), /Karte-Knopf/);
  assert.equal(createLegacyTutorialSave().completed, true);
});
