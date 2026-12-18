/**
 * Kleine, DOM-freie Performance-Messung für Web GTA.
 * Erfasst Frame-Zeit (gleitender Mittelwert, p95, max), FPS, Renderer-Statistik
 * (Draw Calls, Dreiecke, Geometrien, Texturen) und JS-Speicher (falls verfügbar).
 * Optionales Overlay nur per Debug-Taste (F9) – nicht im normalen HUD.
 */

export interface RendererStatsLike {
  calls: number;
  triangles: number;
  points?: number;
  lines?: number;
}

export interface MemoryInfoLike {
  geometries: number;
  textures: number;
}

export interface PerfSnapshot {
  fps: number;
  frameMsAvg: number;
  frameMsP95: number;
  frameMsMax: number;
  frames: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  /** Genutzter JS-Heap in MB (Chrome, performance.memory), sonst null. */
  usedJsHeapMb: number | null;
  jsHeapLimitMb: number | null;
  /** Aktuelle Render-Auflösung relativ zur vollen Pixelauflösung (0.6..1). */
  renderScale: number;
  pixelRatio: number;
  viewport: { width: number; height: number };
}

const DEFAULT_WINDOW = 120;

/** Einfache Statistik über ein Array von Frame-Zeiten (ms). Reine Funktion, testbar. */
export function summarizeFrameTimes(samples: readonly number[]): {
  avg: number;
  p95: number;
  max: number;
  fps: number;
} {
  const n = samples.length;
  if (n === 0) return { avg: 0, p95: 0, max: 0, fps: 0 };
  const sorted = Array.from(samples).sort((a, b) => a - b);
  const sum = sorted.reduce((acc, value) => acc + value, 0);
  const avg = sum / n;
  const p95Index = Math.min(n - 1, Math.max(0, Math.ceil(n * 0.95) - 1));
  const p95 = sorted[p95Index]!;
  const max = sorted[n - 1]!;
  const fps = avg > 0 ? 1000 / avg : 0;
  return { avg, p95, max, fps };
}

export class PerfMeter {
  private readonly windowSize: number;
  private readonly samples: number[] = [];
  private cursor = 0;
  private lastTimeMs = 0;
  private frames = 0;
  private stats: RendererStatsLike = { calls: 0, triangles: 0 };
  private memory: MemoryInfoLike = { geometries: 0, textures: 0 };
  private renderScale = 1;
  private pixelRatio = 1;
  private viewport = { width: 0, height: 0 };
  private overlay: HTMLDivElement | null = null;
  private overlayAccumulator = 0;

  constructor(windowSize = DEFAULT_WINDOW) {
    this.windowSize = Math.max(5, Math.floor(windowSize));
  }

  reset(): void {
    this.samples.length = 0;
    this.cursor = 0;
    this.lastTimeMs = 0;
    this.frames = 0;
  }

  /** Jeden Frame aufrufen (nach dem Zeichnen) mit performance.now() und optionalen Renderer-Werten. */
  sample(
    nowMs: number,
    stats?: RendererStatsLike,
    memory?: MemoryInfoLike | null,
    extra?: { renderScale?: number; pixelRatio?: number; width?: number; height?: number },
  ): void {
    if (this.lastTimeMs > 0) {
      const delta = nowMs - this.lastTimeMs;
      // Sehr lange Frames (Tab-Wechsel, Standby) verfälschen die Statistik nicht.
      // Bis 5 s werden mitgezählt, damit auch langsame Software-Renderer messbar bleiben.
      if (delta > 0 && delta < 5000) {
        if (this.samples.length < this.windowSize) this.samples.push(delta);
        else {
          this.samples[this.cursor] = delta;
          this.cursor = (this.cursor + 1) % this.windowSize;
        }
        this.frames += 1;
      }
      this.lastTimeMs = nowMs;
    } else {
      this.lastTimeMs = nowMs;
    }
    if (stats) {
      this.stats = {
        calls: stats.calls ?? 0,
        triangles: stats.triangles ?? 0,
        points: stats.points ?? 0,
        lines: stats.lines ?? 0,
      };
    }
    if (memory) this.memory = { geometries: memory.geometries ?? 0, textures: memory.textures ?? 0 };
    if (extra) {
      if (extra.renderScale !== undefined) this.renderScale = extra.renderScale;
      if (extra.pixelRatio !== undefined) this.pixelRatio = extra.pixelRatio;
      if (extra.width !== undefined && extra.height !== undefined) {
        this.viewport = { width: extra.width, height: extra.height };
      }
    }
  }

  snapshot(): PerfSnapshot {
    const summary = summarizeFrameTimes(this.samples);
    const memory = (performance as Performance & { memory?: { usedJSHeapSize?: number; jsHeapSizeLimit?: number } })
      .memory;
    const used = typeof memory?.usedJSHeapSize === 'number' ? memory.usedJSHeapSize / (1024 * 1024) : null;
    const limit = typeof memory?.jsHeapSizeLimit === 'number' ? memory.jsHeapSizeLimit / (1024 * 1024) : null;
    return {
      fps: Math.round(summary.fps * 10) / 10,
      frameMsAvg: Math.round(summary.avg * 100) / 100,
      frameMsP95: Math.round(summary.p95 * 100) / 100,
      frameMsMax: Math.round(summary.max * 100) / 100,
      frames: this.frames,
      drawCalls: this.stats.calls,
      triangles: this.stats.triangles,
      geometries: this.memory.geometries,
      textures: this.memory.textures,
      usedJsHeapMb: used === null ? null : Math.round(used * 10) / 10,
      jsHeapLimitMb: limit === null ? null : Math.round(limit * 10) / 10,
      renderScale: Math.round(this.renderScale * 100) / 100,
      pixelRatio: Math.round(this.pixelRatio * 100) / 100,
      viewport: { ...this.viewport },
    };
  }

  /** Overlay ein-/ausschalten (nur Debug). */
  toggleOverlay(): boolean {
    if (this.overlay) {
      this.overlay.remove();
      this.overlay = null;
      return false;
    }
    if (typeof document === 'undefined') return false;
    const el = document.createElement('div');
    el.id = 'webgta-perf-overlay';
    el.style.cssText = [
      'position:fixed',
      'top:8px',
      'left:8px',
      'z-index:99999',
      'padding:6px 9px',
      'border-radius:6px',
      'background:rgba(5,8,16,0.82)',
      'color:#9ff0c8',
      'font:11px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
      'white-space:pre',
      'pointer-events:none',
      'border:1px solid rgba(120,220,180,0.35)',
    ].join(';');
    document.body.appendChild(el);
    this.overlay = el;
    this.overlayAccumulator = 999;
    return true;
  }

  get overlayVisible(): boolean {
    return this.overlay !== null;
  }

  /** Overlay höchstens 4×/s aktualisieren. */
  updateOverlay(dtSeconds: number): void {
    if (!this.overlay) return;
    this.overlayAccumulator += dtSeconds;
    if (this.overlayAccumulator < 0.25) return;
    this.overlayAccumulator = 0;
    const s = this.snapshot();
    const tris = s.triangles >= 1_000_000 ? `${(s.triangles / 1_000_000).toFixed(2)}M` : `${Math.round(s.triangles / 1000)}k`;
    const heap = s.usedJsHeapMb === null ? 'n/a' : `${s.usedJsHeapMb.toFixed(1)} MB`;
    this.overlay.textContent = [
      `FPS ${s.fps.toFixed(0)}  avg ${s.frameMsAvg.toFixed(1)} ms  p95 ${s.frameMsP95.toFixed(1)} ms`,
      `Calls ${s.drawCalls}  Tris ${tris}  Geo ${s.geometries}  Tex ${s.textures}`,
      `Scale ${s.renderScale.toFixed(2)}  DPR ${s.pixelRatio.toFixed(2)}  Heap ${heap}`,
    ].join('\n');
  }

  dispose(): void {
    this.overlay?.remove();
    this.overlay = null;
    this.samples.length = 0;
  }
}
