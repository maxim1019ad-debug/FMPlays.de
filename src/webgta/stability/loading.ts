/**
 * Ladezustand mit echtem Fortschritt (v9.10): Welt, Texturen, Figuren, Systeme.
 * Reine Logik ohne DOM, damit Meldungen, Zeitüberschreitung und Fehlerhinweise testbar sind.
 */

export type LoadingStepId = 'engine' | 'textures' | 'figures' | 'world' | 'systems';

export interface LoadingStepDef {
  id: LoadingStepId;
  label: string;
  doneLabel: string;
  weight: number;
}

export const LOADING_STEPS: readonly LoadingStepDef[] = [
  { id: 'engine', label: 'Grafik wird gestartet', doneLabel: 'Grafik gestartet', weight: 10 },
  { id: 'textures', label: 'Texturen werden geladen', doneLabel: 'Texturen geladen', weight: 25 },
  { id: 'figures', label: 'Figuren und Fahrzeuge werden geladen', doneLabel: 'Figuren und Fahrzeuge geladen', weight: 20 },
  { id: 'world', label: 'Welt wird aufgebaut', doneLabel: 'Welt aufgebaut', weight: 30 },
  { id: 'systems', label: 'Systeme werden vorbereitet', doneLabel: 'Systeme bereit', weight: 15 },
];

/** Ab dieser Wartezeit erscheint ein ehrlicher Hinweis, dass es länger dauert. */
export const LOADING_SLOW_MS = 12000;
/** Ab dieser Wartezeit kommt der zweite Hinweis mit dem Knopf „Erneut versuchen“. */
export const LOADING_VERY_SLOW_MS = 30000;
/** Eine einzelne Datei darf so lange brauchen, dann geht das Spiel ohne sie weiter. */
export const ASSET_TIMEOUT_MS = 20000;

export const LOADING_RETRY_LABEL = 'Erneut versuchen';

/**
 * Wartet höchstens `ms` auf ein Versprechen. Danach wird abgelehnt, damit das Laden
 * nicht an einer hängenden Datei stecken bleibt. Späte Ergebnisse werden ignoriert.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  if (!(ms > 0)) return promise;
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`Zeitüberschreitung: ${label}`));
    }, ms);
    const handle = timer as unknown as { unref?: () => void };
    if (typeof handle?.unref === 'function') handle.unref();
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export type LoadingFailureKind = 'texture' | 'model' | 'file';

export interface LoadingFailure {
  name: string;
  kind: LoadingFailureKind;
}

export interface LoadingStepView {
  id: LoadingStepId;
  label: string;
  state: 'pending' | 'active' | 'done';
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export class LoadingTracker {
  private readonly progress: Record<LoadingStepId, number> = {
    engine: 0,
    textures: 0,
    figures: 0,
    world: 0,
    systems: 0,
  };
  private activeStep: LoadingStepId = 'engine';
  private readonly failures: LoadingFailure[] = [];
  readonly startedAt: number;

  constructor(startedAt: number = Date.now()) {
    this.startedAt = startedAt;
  }

  /** Setzt den Fortschritt (0..1) eines Schritts und macht ihn zum aktiven Schritt. */
  setStep(id: LoadingStepId, fraction: number): void {
    this.progress[id] = clamp01(fraction);
    this.activeStep = id;
  }

  completeStep(id: LoadingStepId): void {
    this.progress[id] = 1;
    this.activeStep = id;
  }

  /** Datei, Textur oder Modell konnte nicht geladen werden – das Spiel läuft mit Ersatz weiter. */
  reportFailure(name: string, kind: LoadingFailureKind = 'file'): void {
    const clean = String(name || 'Datei').slice(0, 160);
    if (this.failures.some((entry) => entry.name === clean && entry.kind === kind)) return;
    this.failures.push({ name: clean, kind });
  }

  get failedCount(): number {
    return this.failures.length;
  }

  get failedAssets(): readonly LoadingFailure[] {
    return this.failures;
  }

  get percent(): number {
    let sum = 0;
    let total = 0;
    for (const step of LOADING_STEPS) {
      sum += this.progress[step.id] * step.weight;
      total += step.weight;
    }
    if (total <= 0) return 0;
    const raw = Math.round((sum / total) * 100);
    if (this.isComplete) return 100;
    // Solange noch etwas fehlt, nie 100 % anzeigen.
    return Math.max(0, Math.min(99, raw));
  }

  get isComplete(): boolean {
    return LOADING_STEPS.every((step) => this.progress[step.id] >= 1);
  }

  get currentStep(): LoadingStepDef {
    return LOADING_STEPS.find((step) => step.id === this.activeStep) ?? LOADING_STEPS[0]!;
  }

  stepState(id: LoadingStepId): 'pending' | 'active' | 'done' {
    if (this.progress[id] >= 1) return 'done';
    if (id === this.activeStep) return 'active';
    return 'pending';
  }

  steps(): LoadingStepView[] {
    return LOADING_STEPS.map((step) => ({
      id: step.id,
      label: this.progress[step.id] >= 1 ? step.doneLabel : step.label,
      state: this.stepState(step.id),
    }));
  }

  /** Hauptmeldung im Ladebildschirm (einfaches Deutsch, ohne Fachbegriffe). */
  message(_elapsedMs: number = Date.now() - this.startedAt): string {
    const failureText = loadingFailureMessage(this.failures.length);
    if (this.isComplete) return 'Fertig – das Spiel startet.';
    const base = `${this.currentStep.label} … ${this.percent} %`;
    if (this.failures.length > 0) return `${base} · ${failureText}`;
    return base;
  }

  slowMessage(elapsedMs: number = Date.now() - this.startedAt): string | null {
    return loadingSlowMessage(elapsedMs);
  }

  failureNotice(): string | null {
    return this.failures.length > 0 ? loadingFailureMessage(this.failures.length) : null;
  }
}

/** Ehrlicher Hinweis, wenn das Laden länger dauert. */
export function loadingSlowMessage(elapsedMs: number): string | null {
  if (!Number.isFinite(elapsedMs) || elapsedMs < LOADING_SLOW_MS) return null;
  if (elapsedMs >= LOADING_VERY_SLOW_MS) {
    return 'Es dauert noch etwas. Du kannst weiter warten oder „Erneut versuchen“ tippen. Das Spiel geht dabei nicht kaputt.';
  }
  return 'Das dauert gerade etwas länger als sonst. Auf einem schwachen Handy oder langsamen Netz kann das eine Minute dauern. Bitte warte kurz.';
}

export function loadingFailureMessage(count: number): string {
  if (count <= 0) return '';
  const files = count === 1 ? '1 Datei konnte' : `${count} Dateien konnten`;
  return `${files} nicht geladen werden. Das Spiel läuft mit einfachen Ersatz-Modellen weiter.`;
}

/** Kurze technische Info zu einem Startfehler (max. 160 Zeichen, für die Fehlermeldung). */
export function shortErrorDetail(error: unknown): string {
  let raw = '';
  if (error instanceof Error) raw = `${error.name || 'Error'}: ${error.message || ''}`;
  else raw = String(error ?? 'Unbekannter Fehler');
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Unbekannter Fehler';
  return clean.length > 160 ? `${clean.slice(0, 157)}…` : clean;
}

/** Hinweis auf den Fehlerspeicher im Gerät. */
export const CRASH_LOG_HINT =
  'Mehr steht im Fehlerspeicher (localStorage „webgta.crashlog.v1“, im Handy unter „Fehlerprotokoll“).';

/** Startfehler mit kurzer technischer Info und Hinweis auf den Fehlerspeicher. */
export function startErrorDetailMessage(error: unknown, lead: string): string {
  return `${lead} Technischer Hinweis: ${shortErrorDetail(error)}. ${CRASH_LOG_HINT}`;
}

/** Fehlertext für den Start, wenn die Engine oder der Renderer nicht hochkommt. */
export function bootErrorMessage(error: unknown): string {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  if (/out of memory|allocation|memory|speicher|heap/i.test(text)) {
    return 'Deinem Gerät geht der Speicher aus. Schließe andere Tabs und versuche es noch einmal.';
  }
  if (/webgl|context|gpu|shader|renderer/i.test(text)) {
    return 'Dein Browser kann die 3D-Grafik gerade nicht starten. Nimm einen aktuellen Browser oder versuche es noch einmal.';
  }
  return startErrorDetailMessage(error, 'Das Spiel konnte nicht gestartet werden.');
}
