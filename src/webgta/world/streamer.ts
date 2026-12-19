/**
 * Chunk-Streamer: lädt Zellen rund um den Fokus und entlädt sie wieder.
 * Reine Buchhaltung ohne Three – Bauen/Entsorgen erledigen die Callbacks.
 */

export interface ChunkStreamerOptions<T> {
  /** Wird aufgerufen, wenn ein Chunk geladen werden soll. */
  build(cx: number, cz: number): T;
  /** Wird beim Entladen eines Chunks aufgerufen (muss alles freigeben). */
  dispose(chunk: T): void;
  /** Optionaler Key eines Chunks (Standard: "cx,cz"). */
  keyOf?: (cx: number, cz: number) => string;
}

export interface StreamerStats {
  loaded: number;
  buildQueue: number;
  lastBuilt: number;
  lastUnloaded: number;
}

export class ChunkStreamer<T> {
  private readonly options: ChunkStreamerOptions<T>;
  private readonly chunks = new Map<string, { cx: number; cz: number; chunk: T }>();
  private readonly keyOf: (cx: number, cz: number) => string;
  private queue: { cx: number; cz: number }[] = [];
  private queueDirty = true;
  private radius = -1;
  private focusCx = -1;
  private focusCz = -1;
  private maxIndex = 0;
  private priorityX = 0;
  private priorityZ = 0;
  private disposed = false;
  private lastBuilt = 0;
  private lastUnloaded = 0;

  constructor(options: ChunkStreamerOptions<T>) {
    this.options = options;
    this.keyOf = options.keyOf ?? ((cx, cz) => `${cx},${cz}`);
  }

  get loadedCount(): number {
    return this.chunks.size;
  }

  get loadedKeys(): string[] {
    return Array.from(this.chunks.keys());
  }

  has(cx: number, cz: number): boolean {
    return this.chunks.has(this.keyOf(cx, cz));
  }

  get(cx: number, cz: number): T | undefined {
    return this.chunks.get(this.keyOf(cx, cz))?.chunk;
  }

  values(): T[] {
    return Array.from(this.chunks.values(), (entry) => entry.chunk);
  }

  /** Iteriert ohne Array-Allokation über alle geladenen Chunks (für Per-Frame-Updates). */
  forEach(visit: (chunk: T, cx: number, cz: number) => void): void {
    for (const entry of this.chunks.values()) visit(entry.chunk, entry.cx, entry.cz);
  }

  stats(): StreamerStats {
    return {
      loaded: this.chunks.size,
      buildQueue: this.queue.length,
      lastBuilt: this.lastBuilt,
      lastUnloaded: this.lastUnloaded,
    };
  }

  /**
   * Aktualisiert die geladenen Chunks. `maxIndex` ist der höchste gültige Chunk-Index
   * (z. B. 9 bei 10×10 Chunks). `buildBudget` begrenzt neu gebaute Chunks in diesem Aufruf.
   */
  update(
    focusX: number,
    focusZ: number,
    radiusChunks: number,
    maxIndex: number,
    buildBudget = 1,
    priorityX = focusX,
    priorityZ = focusZ,
  ): void {
    if (this.disposed) return;
    const radius = Math.max(0, Math.min(6, Math.round(radiusChunks)));
    const chunkSize = 160;
    const half = ((maxIndex + 1) * chunkSize) / 2;
    const focusCx = Math.max(0, Math.min(maxIndex, Math.floor((focusX + half) / chunkSize)));
    const focusCz = Math.max(0, Math.min(maxIndex, Math.floor((focusZ + half) / chunkSize)));
    // Radius 1 lädt das komplette 3×3-Quadrat inklusive der vier diagonalen Chunks (√2 ≈ 1.414).
    const limit = radius === 1 ? Math.SQRT2 + 0.05 : radius + 0.35;

    // 1) Entladen, was außerhalb des Radius liegt.
    let unloaded = 0;
    for (const [key, entry] of this.chunks) {
      const dx = entry.cx - focusCx;
      const dz = entry.cz - focusCz;
      if (dx * dx + dz * dz > limit * limit) {
        this.safeDispose(entry.chunk);
        this.chunks.delete(key);
        unloaded += 1;
      }
    }

    // 2) Fehlende Chunks im Radius sammeln (nur neu sortieren, wenn sich Fokus/Radius ändert).
    if (this.queueDirty || radius !== this.radius || focusCx !== this.focusCx || focusCz !== this.focusCz || maxIndex !== this.maxIndex) {
      this.radius = radius;
      this.focusCx = focusCx;
      this.focusCz = focusCz;
      this.maxIndex = maxIndex;
      this.priorityX = priorityX;
      this.priorityZ = priorityZ;
      const wanted: { cx: number; cz: number; dist: number }[] = [];
      for (let cx = Math.max(0, focusCx - radius); cx <= Math.min(maxIndex, focusCx + radius); cx += 1) {
        for (let cz = Math.max(0, focusCz - radius); cz <= Math.min(maxIndex, focusCz + radius); cz += 1) {
          if (Math.hypot(cx - focusCx, cz - focusCz) > limit) continue;
          if (this.chunks.has(this.keyOf(cx, cz))) continue;
          const centerX = (cx + 0.5) * chunkSize - half;
          const centerZ = (cz + 0.5) * chunkSize - half;
          const dist = Math.hypot(centerX - priorityX, centerZ - priorityZ);
          wanted.push({ cx, cz, dist });
        }
      }
      wanted.sort((a, b) => a.dist - b.dist);
      this.queue = wanted;
      this.queueDirty = false;
    }

    // 3) Warteschlange abarbeiten (begrenzt pro Aufruf).
    const budget = Math.max(1, Math.floor(buildBudget));
    let built = 0;
    while (this.queue.length > 0 && built < budget) {
      const next = this.queue.shift()!;
      const key = this.keyOf(next.cx, next.cz);
      if (this.chunks.has(key)) continue;
      const chunk = this.options.build(next.cx, next.cz);
      this.chunks.set(key, { cx: next.cx, cz: next.cz, chunk });
      built += 1;
    }
    this.lastBuilt = built;
    this.lastUnloaded = unloaded;
  }

  /** Baut alle noch wartenden Chunks sofort (z. B. beim Start für die erste Ansicht). */
  flush(): void {
    if (this.disposed) return;
    this.update(
      this.focusCx * 160 - this.maxIndex * 80 + 80,
      this.focusCz * 160 - this.maxIndex * 80 + 80,
      this.radius,
      this.maxIndex,
      Math.max(1, this.queue.length),
      this.priorityX,
      this.priorityZ,
    );
  }

  private safeDispose(chunk: T): void {
    try {
      this.options.dispose(chunk);
    } catch (error) {
      console.error('[WebGTA] Chunk-Entladen fehlgeschlagen:', error);
    }
  }

  /** Entlädt alle Chunks und leert die Warteschlange. */
  disposeAll(): void {
    for (const entry of this.chunks.values()) this.safeDispose(entry.chunk);
    this.chunks.clear();
    this.queue = [];
    this.queueDirty = true;
  }

  /** Markiert die Warteschlange als veraltet (z. B. nach Qualitätswechsel). */
  invalidate(): void {
    this.queueDirty = true;
  }

  dispose(): void {
    this.disposeAll();
    this.disposed = true;
  }
}
