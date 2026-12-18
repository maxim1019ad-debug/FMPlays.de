export interface GameLoopOptions {
  /** Fester Physikschritt in Sekunden (Standard 1/60). */
  fixedStep?: number;
  /** Maximaler Delta-Wert eines Frames in Sekunden (Standard 0,1 s). */
  maxFrameDelta?: number;
  /** Maximale Anzahl fester Schritte pro Frame (Standard 5). */
  maxFixedSteps?: number;
  /** Zeitfaktor für Slow-Motion (0 = Pause, 1 = normal). */
  timeScale?: number;
  /** Bildratenlimit (0 = unbegrenzt, z. B. 30 auf Low). */
  maxFps?: number;
  /** Austauschbare Zeitquelle (Standard performance.now). */
  now?: () => number;
  /** rAF-Ersatz für Tests. */
  requestFrame?: (callback: (timestampMs: number) => void) => number;
  cancelFrame?: (handle: number) => void;
}

export interface GameLoopCallbacks {
  /** Simulation mit festem dt. */
  fixedUpdate?(dt: number): void;
  /** Variable Aktualisierung (Kamera, Animation, HUD) mit gerendertem dt und alpha. */
  update?(dt: number, alpha: number): void;
  /** Zeichnen. */
  render?(alpha: number): void;
}

export const DEFAULT_FIXED_STEP = 1 / 60;
export const DEFAULT_MAX_FRAME_DELTA = 0.1;
export const DEFAULT_MAX_FIXED_STEPS = 5;

/**
 * Deterministic-Fixed-Timestep-Schleife mit Delta-Clamping, Zeitlupe und FPS-Messung.
 * `advance(seconds)` ist synchron und ohne DOM nutzbar (Tests, Replays).
 */
export class GameLoop {
  readonly fixedStep: number;
  readonly maxFrameDelta: number;
  readonly maxFixedSteps: number;

  private callbacks: GameLoopCallbacks = {};
  private readonly now: () => number;
  private readonly requestFrame: (callback: (timestampMs: number) => void) => number;
  private readonly cancelFrame: (handle: number) => void;

  private running = false;
  private paused = false;
  private frameHandle: number | null = null;
  private lastTimeMs = 0;
  private accumulator = 0;
  private _timeScale: number;
  private _simTime = 0;
  private _frameCount = 0;
  private _fps = 0;
  private _frameTimeMs = 0;
  private _maxFps = 0;
  private lastRenderTimestampMs = Number.NEGATIVE_INFINITY;

  constructor(options: GameLoopOptions = {}) {
    this.fixedStep = options.fixedStep ?? DEFAULT_FIXED_STEP;
    this.maxFrameDelta = options.maxFrameDelta ?? DEFAULT_MAX_FRAME_DELTA;
    this.maxFixedSteps = Math.max(1, Math.floor(options.maxFixedSteps ?? DEFAULT_MAX_FIXED_STEPS));
    this._timeScale = options.timeScale ?? 1;
    this._maxFps = Math.max(0, options.maxFps ?? 0);
    this.now = options.now ?? (() => performance.now());
    this.requestFrame =
      options.requestFrame ??
      ((callback) => {
        if (typeof requestAnimationFrame === 'function') {
          return requestAnimationFrame(callback);
        }
        return setTimeout(() => callback(this.now()), 16) as unknown as number;
      });
    this.cancelFrame =
      options.cancelFrame ??
      ((handle) => {
        if (typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(handle);
        } else {
          clearTimeout(handle);
        }
      });
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get timeScale(): number {
    return this._timeScale;
  }

  set timeScale(value: number) {
    this._timeScale = Number.isFinite(value) ? Math.max(0, value) : 1;
  }

  /** Simulationszeit in Sekunden (skaliert mit timeScale). */
  get simTime(): number {
    return this._simTime;
  }

  get frameCount(): number {
    return this._frameCount;
  }

  /** Geglättete Bildrate in Frames pro Sekunde. */
  get fps(): number {
    return this._fps;
  }

  /** Geglättete Frame-Dauer in Millisekunden. */
  get frameTimeMs(): number {
    return this._frameTimeMs;
  }

  /** Bildratenlimit in Frames pro Sekunde (0 = unbegrenzt). */
  get maxFps(): number {
    return this._maxFps;
  }

  set maxFps(value: number) {
    this._maxFps = Number.isFinite(value) ? Math.max(0, Math.min(240, value)) : 0;
    this.lastRenderTimestampMs = Number.NEGATIVE_INFINITY;
  }

  setCallbacks(callbacks: GameLoopCallbacks): void {
    this.callbacks = callbacks;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.accumulator = 0;
    this.lastTimeMs = this.now();
    this.lastRenderTimestampMs = Number.NEGATIVE_INFINITY;
    const tick = (timestampMs: number) => {
      if (!this.running) return;
      this.frameHandle = this.requestFrame(tick);
      this.tick(timestampMs);
    };
    this.frameHandle = this.requestFrame(tick);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.frameHandle !== null) {
      this.cancelFrame(this.frameHandle);
      this.frameHandle = null;
    }
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.lastTimeMs = this.now();
    this.lastRenderTimestampMs = Number.NEGATIVE_INFINITY;
    this.accumulator = 0;
  }

  /** Nach einem Tab-Wechsel: Uhr zurücksetzen, damit kein Riesenschritt entsteht. */
  resetClock(): void {
    this.lastTimeMs = this.now();
    this.lastRenderTimestampMs = Number.NEGATIVE_INFINITY;
    this.accumulator = 0;
  }

  /**
   * Ein Frame: begrenzt die reale Delta-Zeit, skaliert mit timeScale und führt
   * so viele feste Schritte wie nötig (maximal maxFixedSteps) plus update/render aus.
   */
  advance(realDeltaSeconds: number): void {
    if (this.paused) {
      return;
    }
    const rawReal = Number.isFinite(realDeltaSeconds) ? Math.max(realDeltaSeconds, 0) : 0;
    const clampedReal = Math.min(rawReal, this.maxFrameDelta);
    const scaledDelta = clampedReal * this._timeScale;

    // FPS aus dem ungeklemmten Delta messen (nur die Simulation wird geklemmt).
    if (rawReal > 0) {
      this._frameTimeMs = this._frameTimeMs === 0 ? rawReal * 1000 : this._frameTimeMs * 0.9 + rawReal * 1000 * 0.1;
      const instantFps = 1 / rawReal;
      this._fps = this._fps === 0 ? instantFps : this._fps * 0.9 + instantFps * 0.1;
    }

    this.accumulator += scaledDelta;
    let steps = 0;
    while (this.accumulator >= this.fixedStep && steps < this.maxFixedSteps) {
      this.callbacks.fixedUpdate?.(this.fixedStep);
      this.accumulator -= this.fixedStep;
      this._simTime += this.fixedStep;
      steps += 1;
    }
    // Spirale verhindern: überschüssige Zeit verwerfen, statt sie aufzustauen.
    if (this.accumulator >= this.fixedStep) {
      this.accumulator = this.accumulator % this.fixedStep;
    }

    const alpha = this.accumulator / this.fixedStep;
    this.callbacks.update?.(scaledDelta, alpha);
    this.callbacks.render?.(alpha);
    this._frameCount += 1;
  }

  private tick(timestampMs: number): void {
    // Bildratenlimit: Frames überspringen, solange das Intervall nicht erreicht ist.
    // lastTimeMs bleibt stehen, damit die Delta-Zeit beim nächsten Frame korrekt ist.
    if (this._maxFps > 0) {
      const interval = 1000 / this._maxFps;
      if (timestampMs - this.lastRenderTimestampMs < interval - 0.75) return;
    }
    this.lastRenderTimestampMs = timestampMs;
    const rawDelta = (timestampMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = timestampMs;
    if (!Number.isFinite(rawDelta) || rawDelta < 0) {
      this.accumulator = 0;
      return;
    }
    this.advance(rawDelta);
  }
}
