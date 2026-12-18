import type { Aabb, ColliderBox, ColliderKind } from './types';

/**
 * Einfache Kollisionswelt: nur dicke, achsenparallele Kästen (AABB), keine Dreiecks-Kollision.
 * Die Kästen liegen in einem groben Spatial-Hash (Zellen 32 m), damit Fahrzeuge, Spieler, Polizei
 * und Props schnell nur die Umgebung abfragen.
 */
export class ColliderWorld {
  private readonly cellSize: number;
  private readonly boxes = new Map<string, ColliderBox>();
  private readonly cells = new Map<number, Set<string>>();
  private nextId = 1;

  constructor(cellSize = 32) {
    this.cellSize = Math.max(8, cellSize);
  }

  get size(): number {
    return this.boxes.size;
  }

  /** Fügt einen Kasten hinzu. Ohne id wird eine eindeutige id erzeugt und zurückgegeben. */
  add(
    box: Aabb,
    kind: ColliderKind,
    owner: string,
    options: { id?: string; active?: boolean } = {},
  ): string {
    const id = options.id ?? `col-${this.nextId++}`;
    if (this.boxes.has(id)) this.remove(id);
    const entry: ColliderBox = {
      id,
      kind,
      owner,
      active: options.active ?? true,
      minX: Math.min(box.minX, box.maxX),
      maxX: Math.max(box.minX, box.maxX),
      minY: Math.min(box.minY, box.maxY),
      maxY: Math.max(box.minY, box.maxY),
      minZ: Math.min(box.minZ, box.maxZ),
      maxZ: Math.max(box.minZ, box.maxZ),
    };
    this.boxes.set(id, entry);
    this.indexBox(entry);
    return id;
  }

  get(id: string): ColliderBox | undefined {
    return this.boxes.get(id);
  }

  remove(id: string): boolean {
    const box = this.boxes.get(id);
    if (!box) return false;
    this.unindexBox(box);
    this.boxes.delete(id);
    return true;
  }

  /** Entfernt alle Kästen eines Chunks (beim Entladen). */
  removeByOwner(owner: string): number {
    let removed = 0;
    for (const box of Array.from(this.boxes.values())) {
      if (box.owner === owner) {
        this.remove(box.id);
        removed += 1;
      }
    }
    return removed;
  }

  /** (De-)Aktiviert einen Kasten, z. B. wenn ein Prop umgefallen ist. */
  setActive(id: string, active: boolean): void {
    const box = this.boxes.get(id);
    if (!box || box.active === active) return;
    if (active) {
      box.active = true;
      this.indexBox(box);
    } else {
      this.unindexBox(box);
      box.active = false;
    }
  }

  /** Alle aktiven Kästen, die die Fläche [x0..x1] × [z0..z1] berühren. */
  queryAABB(x0: number, z0: number, x1: number, z1: number, kind?: ColliderKind): ColliderBox[] {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minZ = Math.min(z0, z1);
    const maxZ = Math.max(z0, z1);
    const result: ColliderBox[] = [];
    const seen = new Set<string>();
    this.forEachCell(minX, minZ, maxX, maxZ, (cell) => {
      for (const id of cell) {
        if (seen.has(id)) continue;
        const box = this.boxes.get(id);
        if (!box || !box.active) continue;
        if (kind && box.kind !== kind) continue;
        if (box.maxX < minX || box.minX > maxX || box.maxZ < minZ || box.minZ > maxZ) continue;
        seen.add(id);
        result.push(box);
      }
    });
    return result;
  }

  /** Alle aktiven Kästen, die eine Kugel im XZ-Bereich berühren. */
  queryCircle(x: number, z: number, radius: number, kind?: ColliderKind): ColliderBox[] {
    return this.queryAABB(x - radius, z - radius, x + radius, z + radius, kind);
  }

  /** Erster aktiver Kasten, der den Punkt enthält (optional nur bis Höhe maxY). */
  queryPoint(x: number, y: number, z: number, kind?: ColliderKind): ColliderBox | null {
    const candidates = this.queryAABB(x, z, x, z, kind);
    for (const box of candidates) {
      if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ && y >= box.minY && y <= box.maxY) {
        return box;
      }
    }
    return null;
  }

  /**
   * Löst eine Kreisbewegung gegen die Kästen auf (einfache Push-Out-Auflösung).
   * Gibt die korrigierte Position und angetroffene Kästen zurück.
   */
  resolveCircle(x: number, z: number, radius: number, feetY = 0, height = 1.8): {
    x: number;
    z: number;
    hits: ColliderBox[];
  } {
    let px = x;
    let pz = z;
    const hits: ColliderBox[] = [];
    for (let pass = 0; pass < 2; pass += 1) {
      const boxes = this.queryCircle(px, pz, radius + 0.05);
      let moved = false;
      for (const box of boxes) {
        if (box.maxY < feetY + 0.25 || box.minY > feetY + height) continue;
        const closestX = Math.max(box.minX, Math.min(px, box.maxX));
        const closestZ = Math.max(box.minZ, Math.min(pz, box.maxZ));
        let dx = px - closestX;
        let dz = pz - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq >= radius * radius) continue;
        if (!hits.includes(box)) hits.push(box);
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        } else {
          // Mittelpunkt liegt im Kasten → zur nächstgelegenen Kante schieben.
          const left = px - box.minX;
          const right = box.maxX - px;
          const top = pz - box.minZ;
          const bottom = box.maxZ - pz;
          const min = Math.min(left, right, top, bottom);
          if (min === left) px = box.minX - radius;
          else if (min === right) px = box.maxX + radius;
          else if (min === top) pz = box.minZ - radius;
          else pz = box.maxZ + radius;
        }
        moved = true;
      }
      if (!moved) break;
    }
    return { x: px, z: pz, hits };
  }

  clear(): void {
    this.boxes.clear();
    this.cells.clear();
  }

  private cellKey(cx: number, cz: number): number {
    return (cx + 2048) * 4096 + (cz + 2048);
  }

  private forEachCell(
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    visit: (cell: Set<string>) => void,
  ): void {
    const cx0 = Math.floor(minX / this.cellSize);
    const cx1 = Math.floor(maxX / this.cellSize);
    const cz0 = Math.floor(minZ / this.cellSize);
    const cz1 = Math.floor(maxZ / this.cellSize);
    for (let cx = cx0; cx <= cx1; cx += 1) {
      for (let cz = cz0; cz <= cz1; cz += 1) {
        const cell = this.cells.get(this.cellKey(cx, cz));
        if (cell) visit(cell);
      }
    }
  }

  private indexBox(box: ColliderBox): void {
    const cx0 = Math.floor(box.minX / this.cellSize);
    const cx1 = Math.floor(box.maxX / this.cellSize);
    const cz0 = Math.floor(box.minZ / this.cellSize);
    const cz1 = Math.floor(box.maxZ / this.cellSize);
    for (let cx = cx0; cx <= cx1; cx += 1) {
      for (let cz = cz0; cz <= cz1; cz += 1) {
        const key = this.cellKey(cx, cz);
        let cell = this.cells.get(key);
        if (!cell) {
          cell = new Set();
          this.cells.set(key, cell);
        }
        cell.add(box.id);
      }
    }
  }

  private unindexBox(box: ColliderBox): void {
    const cx0 = Math.floor(box.minX / this.cellSize);
    const cx1 = Math.floor(box.maxX / this.cellSize);
    const cz0 = Math.floor(box.minZ / this.cellSize);
    const cz1 = Math.floor(box.maxZ / this.cellSize);
    for (let cx = cx0; cx <= cx1; cx += 1) {
      for (let cz = cz0; cz <= cz1; cz += 1) {
        const key = this.cellKey(cx, cz);
        const cell = this.cells.get(key);
        if (!cell) continue;
        cell.delete(box.id);
        if (cell.size === 0) this.cells.delete(key);
      }
    }
  }
}
