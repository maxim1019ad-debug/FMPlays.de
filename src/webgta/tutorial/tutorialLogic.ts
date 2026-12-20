/**
 * Tutorial beim ersten Start (ab v5.8, neu ab v9.5): reine Zustandslogik ohne DOM/Three.
 * Kurzer Einstieg in vier Schritten: laufen, umsehen, Auto stehlen/einsteigen,
 * erste Mission. Immer nur ein Hinweis; jeder Schritt verschwindet, sobald die
 * Aktion erledigt ist. Alte Spielstände (ohne tutorial-Feld) starten mit
 * completed=true, allen Hinweisen als gesehen und ohne Startziele.
 */

import { ALL_HINT_IDS, isHintId, type HintId } from './onboardingData';

export const TUTORIAL_STEPS = ['walk', 'look', 'car', 'mission'] as const;

export type TutorialStepId = (typeof TUTORIAL_STEPS)[number];
export const TUTORIAL_TOTAL_STEPS = TUTORIAL_STEPS.length;
export const TUTORIAL_SAVE_VERSION = 2;
/** Startbonus, der einmalig nach dem Tutorial (auch nach Überspringen) gutgeschrieben wird. */
export const TUTORIAL_START_BONUS = 200;

export interface TutorialSave {
  version: number;
  completed: boolean;
  skipped: boolean;
  step: number;
  /** Startbonus bereits gutgeschrieben (verhindert doppelte Auszahlung bei Neustart). */
  bonusGranted: boolean;
  /** Einmalige Situations-Hinweise, die schon gezeigt wurden (ab v9.5). */
  hintsSeen: string[];
  /** Offener Startbildschirm mit den drei Startzielen gesehen/geschlossen (ab v9.5). */
  welcomeDone: boolean;
  /** Hilfe (?) mindestens einmal geöffnet – danach startet sie in der Themenauswahl (ab v9.5). */
  helpSeen: boolean;
}

export interface TutorialSignals {
  walkedOnFoot: boolean;
  lookedAround: boolean;
  enteredVehicle: boolean;
  missionStarted: boolean;
}

export const EMPTY_TUTORIAL_SIGNALS: Readonly<TutorialSignals> = {
  walkedOnFoot: false,
  lookedAround: false,
  enteredVehicle: false,
  missionStarted: false,
};

/** Neuer Spielstand: Tutorial ist offen, beginnt bei Schritt 0. */
export function createDefaultTutorialSave(): TutorialSave {
  return {
    version: TUTORIAL_SAVE_VERSION,
    completed: false,
    skipped: false,
    step: 0,
    bonusGranted: false,
    hintsSeen: [],
    welcomeDone: false,
    helpSeen: false,
  };
}

/** Alter Spielstand ohne tutorial-Feld: Tutorial erledigt, alle Hinweise gesehen, nichts wird aufgezwungen. */
export function createLegacyTutorialSave(): TutorialSave {
  return {
    version: TUTORIAL_SAVE_VERSION,
    completed: true,
    skipped: false,
    step: TUTORIAL_TOTAL_STEPS,
    bonusGranted: true,
    hintsSeen: [...ALL_HINT_IDS],
    welcomeDone: true,
    helpSeen: true,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanHintsSeen(raw: unknown, legacyLike: boolean): string[] {
  if (!Array.isArray(raw)) return legacyLike ? [...ALL_HINT_IDS] : [];
  const seen: string[] = [];
  for (const item of raw) {
    if (isHintId(item) && !seen.includes(item)) seen.push(item);
  }
  return seen;
}

export function sanitizeTutorialSave(raw: unknown, legacy = false): TutorialSave {
  if (!isRecord(raw)) return legacy ? createLegacyTutorialSave() : createDefaultTutorialSave();
  const completedFlag = typeof raw.completed === 'boolean' ? raw.completed : legacy;
  const rawStep = typeof raw.step === 'number' && Number.isFinite(raw.step) ? Math.floor(raw.step) : 0;
  const boundedStep = Math.max(0, Math.min(TUTORIAL_TOTAL_STEPS, rawStep));
  const completed = completedFlag || boundedStep >= TUTORIAL_TOTAL_STEPS;
  // Frühere Stände (v5.8–v9.4) kennen hintsSeen/welcomeDone/helpSeen nicht:
  // wer das Tutorial schon erledigt hat, bekommt keine neuen Hinweise oder Startziele aufgezwungen.
  const legacyLike = legacy || (completed && raw.hintsSeen === undefined);
  return {
    version: TUTORIAL_SAVE_VERSION,
    completed,
    skipped: raw.skipped === true,
    step: completed ? TUTORIAL_TOTAL_STEPS : boundedStep,
    bonusGranted: raw.bonusGranted === true,
    hintsSeen: cleanHintsSeen(raw.hintsSeen, legacyLike),
    welcomeDone: typeof raw.welcomeDone === 'boolean' ? raw.welcomeDone : legacyLike,
    helpSeen: typeof raw.helpSeen === 'boolean' ? raw.helpSeen : legacyLike,
  };
}

export function isTutorialActive(tutorial: TutorialSave): boolean {
  return !tutorial.completed && tutorial.step < TUTORIAL_TOTAL_STEPS;
}

export function currentTutorialStep(tutorial: TutorialSave): TutorialStepId | null {
  if (!isTutorialActive(tutorial)) return null;
  return TUTORIAL_STEPS[tutorial.step] ?? null;
}

const DESKTOP_TEXTS: Readonly<Record<TutorialStepId, string>> = {
  walk: 'Laufe ein Stück geradeaus: Drücke W, A, S oder D.',
  look: 'Sieh dich um: Bewege die Maus.',
  car: 'Steig in ein Auto: Geh zum Kestrel 240 und drücke F.',
  mission: 'Ab zur ersten Mission: Folge dem gelben Marker und drücke E.',
};

const TOUCH_TEXTS: Readonly<Record<TutorialStepId, string>> = {
  walk: 'Laufe ein Stück los: Ziehe den linken Joystick nach vorn.',
  look: 'Sieh dich um: Wische über die rechte Bildschirmhälfte.',
  car: 'Steig ins Auto: Geh zum Kestrel 240 und tippe EIN/AUS.',
  mission: 'Ab zur ersten Mission: Folge dem gelben Marker und tippe EIN/AUS.',
};

/** Banner-Satz für einen Tutorial-Schritt (Handy und Desktop unterschiedlich beschriftet). */
export function tutorialStepText(step: TutorialStepId, touch: boolean): string {
  return (touch ? TOUCH_TEXTS : DESKTOP_TEXTS)[step];
}

/** Banner-Satz anhand des Schritt-Index (für Tests/Anzeige). */
export function tutorialStepTextAt(index: number, touch: boolean): string {
  const step = TUTORIAL_STEPS[Math.max(0, Math.min(TUTORIAL_TOTAL_STEPS - 1, Math.floor(index)))];
  return step ? tutorialStepText(step, touch) : '';
}

export interface TutorialAdvanceResult {
  tutorial: TutorialSave;
  /** true, wenn der Schritt in diesem Aufruf abgeschlossen wurde. */
  advanced: boolean;
  /** true, wenn das Tutorial gerade mit diesem Aufruf komplett wurde. */
  completedNow: boolean;
}

function stepDone(step: TutorialStepId, signals: Partial<TutorialSignals>): boolean {
  switch (step) {
    case 'walk':
      return signals.walkedOnFoot === true;
    case 'look':
      return signals.lookedAround === true;
    case 'car':
      return signals.enteredVehicle === true;
    case 'mission':
      return signals.missionStarted === true;
    default:
      return false;
  }
}

/** Prüft die Signale für den aktuellen Schritt und schaltet bei Erfolg weiter. */
export function advanceTutorial(tutorial: TutorialSave, signals: Partial<TutorialSignals>): TutorialAdvanceResult {
  if (!isTutorialActive(tutorial)) {
    return { tutorial, advanced: false, completedNow: false };
  }
  const step = currentTutorialStep(tutorial);
  if (!step || !stepDone(step, signals)) {
    return { tutorial, advanced: false, completedNow: false };
  }
  const nextStep = tutorial.step + 1;
  const completedNow = nextStep >= TUTORIAL_TOTAL_STEPS;
  return {
    tutorial: {
      ...tutorial,
      version: TUTORIAL_SAVE_VERSION,
      step: completedNow ? TUTORIAL_TOTAL_STEPS : nextStep,
      completed: completedNow,
    },
    advanced: true,
    completedNow,
  };
}

/** Tutorial neu starten: Schritt 0; Hinweise/Startziele bleiben wie sie sind. */
export function restartTutorial(tutorial: TutorialSave): TutorialSave {
  return {
    version: TUTORIAL_SAVE_VERSION,
    completed: false,
    skipped: false,
    step: 0,
    bonusGranted: tutorial.bonusGranted === true,
    hintsSeen: [...tutorial.hintsSeen],
    welcomeDone: false,
    helpSeen: tutorial.helpSeen === true,
  };
}

/** Tutorial überspringen: gilt als erledigt, kein weiteres Banner; Startziele kommen danach. */
export function skipTutorial(tutorial: TutorialSave): TutorialSave {
  return {
    version: TUTORIAL_SAVE_VERSION,
    completed: true,
    skipped: true,
    step: TUTORIAL_TOTAL_STEPS,
    bonusGranted: tutorial.bonusGranted === true,
    hintsSeen: [...tutorial.hintsSeen],
    welcomeDone: false,
    helpSeen: tutorial.helpSeen === true,
  };
}

/* ------------------------------------------------------------------ Einmalige Hinweise & Onboarding */

export function isHintSeen(tutorial: TutorialSave, id: HintId): boolean {
  return tutorial.hintsSeen.includes(id);
}

/** Einmaligen Hinweis als gesehen vermerken (idempotent). */
export function markHintSeen(tutorial: TutorialSave, id: HintId): TutorialSave {
  if (!isHintId(id) || tutorial.hintsSeen.includes(id)) return tutorial;
  return { ...tutorial, hintsSeen: [...tutorial.hintsSeen, id] };
}

/** Darf der Hinweis jetzt gezeigt werden? Einmalig, abschaltbar, erst nach dem Einstieg. */
export function shouldShowHint(tutorial: TutorialSave, id: HintId, hintsEnabled: boolean): boolean {
  return hintsEnabled === true && tutorial.completed && !isHintSeen(tutorial, id);
}

export function markWelcomeDone(tutorial: TutorialSave): TutorialSave {
  if (tutorial.welcomeDone) return tutorial;
  return { ...tutorial, welcomeDone: true };
}

export function markHelpSeen(tutorial: TutorialSave): TutorialSave {
  if (tutorial.helpSeen) return tutorial;
  return { ...tutorial, helpSeen: true };
}
