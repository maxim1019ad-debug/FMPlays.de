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
  car: 'enteredVehicle',
  mission: 'missionStarted',
};

test('Tutorial-Schritte sind der kurze Einstieg: laufen, umsehen, Auto, erste Mission', () => {
  assert.deepEqual([...TUTORIAL_STEPS], ['walk', 'look', 'car', 'mission']);
  assert.equal(TUTORIAL_TOTAL_STEPS, 4);
  assert.ok(TUTORIAL_START_BONUS > 0);
});

test('Neuer Spielstand startet Tutorial bei Schritt 0; alter ohne Feld startet ohne Tutorial und ohne aufgezwungene Hinweise', () => {
  const fresh = createDefaultTutorialSave();
  assert.equal(fresh.completed, false);
  assert.equal(fresh.step, 0);
  assert.deepEqual(fresh.hintsSeen, []);
  assert.equal(fresh.welcomeDone, false);
  assert.equal(fresh.helpSeen, false);
  assert.equal(isTutorialActive(fresh), true);
  assert.equal(currentTutorialStep(fresh), 'walk');

  // Fehlendes tutorial-Feld (alter Spielstand) → erledigt, kein Tutorial.
  const legacy = sanitizeTutorialSave(undefined, true);
  assert.equal(legacy.completed, true);
  assert.equal(legacy.skipped, false);
  assert.equal(isTutorialActive(legacy), false);
  assert.equal(currentTutorialStep(legacy), null);
  assert.equal(legacy.welcomeDone, true, 'alte Stände sehen keine Startziele');
  assert.equal(legacy.helpSeen, true, 'alte Stände starten nicht in der Grundsteuerung');
  assert.ok(legacy.hintsSeen.length > 4, 'alte Stände bekommen keine einmaligen Hinweise');

  // Vorhandenes Feld wird gelesen, kaputte Werte werden bereinigt.
  const stored = sanitizeTutorialSave({ completed: false, skipped: false, step: 2, bonusGranted: true });
  assert.equal(stored.step, 2);
  assert.equal(stored.bonusGranted, true);
  assert.deepEqual(stored.hintsSeen, []);
  assert.equal(stored.welcomeDone, false);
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
  const progressed: TutorialSave = { ...createDefaultTutorialSave(), step: 2, bonusGranted: true };
  const skipped = skipTutorial(progressed);
  assert.equal(skipped.completed, true);
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.step, TUTORIAL_TOTAL_STEPS);
  assert.equal(skipped.bonusGranted, true, 'Bonus-Vermerk bleibt beim Überspringen erhalten');
  assert.equal(skipped.welcomeDone, false, 'nach dem Überspringen kommen die Startziele');

  const restarted = restartTutorial(skipped);
  assert.equal(restarted.completed, false);
  assert.equal(restarted.skipped, false);
  assert.equal(restarted.step, 0);
  assert.equal(restarted.bonusGranted, true, 'Neustart zahlt den Bonus nicht doppelt');
  assert.equal(currentTutorialStep(restarted), 'walk');
});

test('Banner-Texte sind für Handy und Desktop unterschiedlich beschriftet und bleiben kurz', () => {
  for (const step of TUTORIAL_STEPS) {
    const desktop = tutorialStepText(step, false);
    const touch = tutorialStepText(step, true);
    assert.ok(desktop.length > 10 && desktop.endsWith('.'), `Desktop-Text fehlt: ${step}`);
    assert.ok(touch.length > 10 && touch.endsWith('.'), `Touch-Text fehlt: ${step}`);
    assert.ok(desktop.length <= 90 && touch.length <= 90, `Text zu lang: ${step}`);
    assert.notEqual(desktop, touch, `Handy- und Desktop-Text sind gleich: ${step}`);
  }
  assert.match(tutorialStepText('car', false), /F/);
  assert.match(tutorialStepText('car', true), /EIN\/AUS/);
  assert.match(tutorialStepText('mission', false), /E/);
  assert.match(tutorialStepText('mission', true), /EIN\/AUS/);
  assert.equal(createLegacyTutorialSave().completed, true);
});
