/**
 * Tutorial beim ersten Start (ab v5.8): reine Zustandslogik ohne DOM/Three.
 * Jeder Schritt ist ein kleines Banner mit einem Satz und verschwindet,
 * sobald die jeweilige Aktion erledigt ist. Alte Spielstände (ohne tutorial-Feld)
 * starten mit completed=true und sehen kein Tutorial.
 */

export const TUTORIAL_STEPS = [
  'walk',
  'look',
  'jump',
  'enterCar',
  'drive',
  'phone',
  'map',
  'route',
  'mission',
] as const;

export type TutorialStepId = (typeof TUTORIAL_STEPS)[number];
export const TUTORIAL_TOTAL_STEPS = TUTORIAL_STEPS.length;
export const TUTORIAL_SAVE_VERSION = 1;
/** Startbonus, der einmalig nach dem Tutorial (auch nach Überspringen) gutgeschrieben wird. */
export const TUTORIAL_START_BONUS = 200;

export interface TutorialSave {
  version: number;
  completed: boolean;
  skipped: boolean;
  step: number;
  /** Startbonus bereits gutgeschrieben (verhindert doppelte Auszahlung bei Neustart). */
  bonusGranted: boolean;
}

export interface TutorialSignals {
  walkedOnFoot: boolean;
  lookedAround: boolean;
  jumped: boolean;
  enteredVehicle: boolean;
  droveVehicle: boolean;
  phoneOpened: boolean;
  mapOpened: boolean;
  routeSet: boolean;
  missionStarted: boolean;
}

export const EMPTY_TUTORIAL_SIGNALS: Readonly<TutorialSignals> = {
  walkedOnFoot: false,
  lookedAround: false,
  jumped: false,
  enteredVehicle: false,
  droveVehicle: false,
  phoneOpened: false,
  mapOpened: false,
  routeSet: false,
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
  };
}

/** Alter Spielstand ohne tutorial-Feld: Tutorial gilt als erledigt. */
export function createLegacyTutorialSave(): TutorialSave {
  return {
    version: TUTORIAL_SAVE_VERSION,
    completed: true,
    skipped: false,
    step: TUTORIAL_TOTAL_STEPS,
    bonusGranted: true,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeTutorialSave(raw: unknown, legacy = false): TutorialSave {
  if (!isRecord(raw)) return legacy ? createLegacyTutorialSave() : createDefaultTutorialSave();
  const completed = typeof raw.completed === 'boolean' ? raw.completed : legacy;
  const rawStep = typeof raw.step === 'number' && Number.isFinite(raw.step) ? Math.floor(raw.step) : 0;
  const step = completed ? TUTORIAL_TOTAL_STEPS : Math.max(0, Math.min(TUTORIAL_TOTAL_STEPS, rawStep));
  return {
    version: TUTORIAL_SAVE_VERSION,
    completed: completed || step >= TUTORIAL_TOTAL_STEPS,
    skipped: raw.skipped === true,
    step: completed || step >= TUTORIAL_TOTAL_STEPS ? TUTORIAL_TOTAL_STEPS : step,
    bonusGranted: raw.bonusGranted === true,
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
  jump: 'Springe mit der Leertaste.',
  enterCar: 'Steig ins Auto: Geh zum Kestrel 240 und drücke F.',
  drive: 'Fahr los: Gib mit W Gas.',
  phone: 'Öffne dein Handy mit H oder dem Handy-Knopf oben links.',
  map: 'Öffne die Karte mit B oder dem Karte-Knopf oben links.',
  route: 'Setze eine Route: Öffne Pause (ESC) → Karte und tippe auf ein Ziel.',
  mission: 'Hol dir deinen ersten Auftrag: Starte eine Mission an einem gelben Marker mit E oder über Handy → Missionen.',
};

const TOUCH_TEXTS: Readonly<Record<TutorialStepId, string>> = {
  walk: 'Laufe ein Stück los: Ziehe den linken Joystick nach vorn.',
  look: 'Sieh dich um: Wische über die rechte Bildschirmhälfte.',
  jump: 'Springe mit dem Knopf „Sprung“.',
  enterCar: 'Steig ins Auto: Geh zum Kestrel 240 und tippe EIN/AUS.',
  drive: 'Fahr los: Halte den Gas-Knopf gedrückt.',
  phone: 'Öffne dein Handy mit dem Handy-Knopf oben links.',
  map: 'Öffne die Karte mit dem Karte-Knopf oben links.',
  route: 'Setze eine Route: Öffne Pause → Karte oder Handy → Karte und tippe auf ein Ziel.',
  mission: 'Hol dir deinen ersten Auftrag: Starte eine Mission an einem gelben Marker mit EIN/AUS oder über Handy → Missionen.',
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
    case 'jump':
      return signals.jumped === true;
    case 'enterCar':
      return signals.enteredVehicle === true;
    case 'drive':
      return signals.droveVehicle === true;
    case 'phone':
      return signals.phoneOpened === true;
    case 'map':
      return signals.mapOpened === true;
    case 'route':
      return signals.routeSet === true;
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

/** Tutorial neu starten: Schritt 0, Bonus-Vermerk bleibt erhalten. */
export function restartTutorial(tutorial: TutorialSave): TutorialSave {
  return {
    version: TUTORIAL_SAVE_VERSION,
    completed: false,
    skipped: false,
    step: 0,
    bonusGranted: tutorial.bonusGranted === true,
  };
}

/** Tutorial überspringen: gilt als erledigt, kein weiteres Banner. */
export function skipTutorial(tutorial: TutorialSave): TutorialSave {
  return {
    version: TUTORIAL_SAVE_VERSION,
    completed: true,
    skipped: true,
    step: TUTORIAL_TOTAL_STEPS,
    bonusGranted: tutorial.bonusGranted === true,
  };
}
