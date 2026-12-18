import type { MinimapData, MinimapRoad } from './minimapData';

export interface MinimapOptions {
  /** Kantenlänge in CSS-Pixeln (quadratisch). */
  size?: number;
  /** Maximale Neuzeichnungen pro Sekunde (Standard 8). */
  maxFps?: number;
  onRequestData?: () => MinimapData | null;
}

const DEFAULT_SIZE = 164;
const DEFAULT_MAX_FPS = 8;
const VIEW_SPAN_METERS = 200;

/**
 * Canvas-2D-Minimap: Straßenverlauf, Distrikt-Farben, Wasser, POIs, Spielerpfeil,
 * Missionsziel (gelb), Fahndungs-Sterne und Norden. Zeichnet höchstens 8-mal pro Sekunde
 * und nur, wenn sich etwas geändert hat. Ohne Weltdaten erscheint ein Platzhalter.
 */
export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly minIntervalMs: number;
  private size: number;
  private dpr = 1;

  private data: MinimapData | null = null;
  private provider: (() => MinimapData | null) | null = null;

  private playerX = 0;
  private playerZ = 0;
  private playerHeading = 0;

  private targetActive = false;
  private targetX = 0;
  private targetZ = 0;

  private wantedLevel = 0;
  private wantedHeat = 0;
  private wantedPursuit = false;
  private shops: readonly { x: number; z: number; color: string }[] = [];
  private taxiStand: { x: number; z: number; color: string } | null = null;
  private taxiTargetActive = false;
  private taxiTargetX = 0;
  private taxiTargetZ = 0;
  private packages: readonly { x: number; z: number }[] = [];

  private lastDrawMs = -Infinity;
  private dirty = true;

  constructor(canvas: HTMLCanvasElement, options: MinimapOptions = {}) {
    this.canvas = canvas;
    this.size = options.size ?? DEFAULT_SIZE;
    const maxFps = Math.max(1, options.maxFps ?? DEFAULT_MAX_FPS);
    this.minIntervalMs = 1000 / maxFps;
    this.provider = options.onRequestData ?? null;
    this.ctx = canvas.getContext('2d');
    this.resize(this.size);
  }

  resize(cssSize: number): void {
    this.size = Math.max(72, Math.round(cssSize));
    this.dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const pixels = Math.round(this.size * this.dpr);
    if (this.canvas.width !== pixels || this.canvas.height !== pixels) {
      this.canvas.width = pixels;
      this.canvas.height = pixels;
    }
    this.canvas.style.width = `${this.size}px`;
    this.canvas.style.height = `${this.size}px`;
    this.dirty = true;
  }

  getSize(): number {
    return this.size;
  }

  setData(data: MinimapData | null): void {
    this.data = data;
    this.dirty = true;
  }

  hasData(): boolean {
    return this.data !== null;
  }

  setProvider(provider: (() => MinimapData | null) | null): void {
    this.provider = provider;
    this.dirty = true;
  }

  setPlayer(x: number, z: number, heading: number): void {
    if (x === this.playerX && z === this.playerZ && heading === this.playerHeading) return;
    this.playerX = x;
    this.playerZ = z;
    this.playerHeading = heading;
    this.dirty = true;
  }

  setTarget(x: number, z: number, active: boolean): void {
    if (x === this.targetX && z === this.targetZ && active === this.targetActive) return;
    this.targetX = x;
    this.targetZ = z;
    this.targetActive = active;
    this.dirty = true;
  }

  /** Läden (Werkstatt, Waffenladen, Imbiss) als dezente Punkte in eigener Farbe. */
  setShops(shops: readonly { x: number; z: number; color: string }[]): void {
    this.shops = shops;
    this.dirty = true;
  }

  /** Taxistand (eigene Farbe) als dezenter Punkt. */
  setTaxiStand(point: { x: number; z: number; color: string } | null): void {
    this.taxiStand = point;
    this.dirty = true;
  }

  /** Aktives Taxi-Ziel (orange, nicht gelb wie Missionen). */
  setTaxiTarget(x: number, z: number, active: boolean): void {
    if (x === this.taxiTargetX && z === this.taxiTargetZ && active === this.taxiTargetActive) return;
    this.taxiTargetX = x;
    this.taxiTargetZ = z;
    this.taxiTargetActive = active;
    this.dirty = true;
  }

  /** Kiezpakete (werden nur in der Nähe von 60 m gezeichnet). */
  setPackages(packages: readonly { x: number; z: number }[]): void {
    this.packages = packages;
    this.dirty = true;
  }

  setWanted(level: number, heat: number, inPursuit: boolean): void {
    if (level === this.wantedLevel && heat === this.wantedHeat && inPursuit === this.wantedPursuit) {
      return;
    }
    this.wantedLevel = level;
    this.wantedHeat = heat;
    this.wantedPursuit = inPursuit;
    this.dirty = true;
  }

  /** Zeichnet höchstens `maxFps`-mal pro Sekunde und nur bei Änderungen. */
  draw(nowMs: number, force = false): void {
    if (this.provider && !this.data) {
      const provided = this.provider();
      if (provided) {
        this.data = provided;
        this.dirty = true;
      }
    }
    if (!force && !this.dirty) return;
    if (!force && nowMs - this.lastDrawMs < this.minIntervalMs) return;
    this.lastDrawMs = nowMs;
    this.dirty = false;
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const size = this.size;
    const half = size / 2;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(6, 10, 20, 0.92)';
    ctx.fillRect(0, 0, size, size);

    if (!this.data) {
      this.drawPlaceholder(ctx, size);
      this.drawOverlay(ctx, size);
      ctx.restore();
      return;
    }

    const scale = size / VIEW_SPAN_METERS;
    const sx = (x: number): number => half + (x - this.playerX) * scale;
    const sy = (z: number): number => half + (z - this.playerZ) * scale;

    // Distrikte
    ctx.globalAlpha = 0.62;
    for (const district of this.data.districts) {
      this.fillRect(ctx, district.x0, district.z0, district.x1, district.z1, sx, sy, size, district.fill);
    }
    ctx.globalAlpha = 1;

    // Wasser + Strand
    const water = this.data.water;
    if (water) {
      this.fillRect(ctx, water.x0, water.z0, water.x1, water.z1, sx, sy, size, water.color);
      if (water.beach) {
        this.fillRect(
          ctx,
          water.beach.x0,
          water.beach.z0,
          water.beach.x1,
          water.beach.z1,
          sx,
          sy,
          size,
          water.beach.color,
        );
      }
    }

    // Stege
    if (this.data.piers) {
      ctx.fillStyle = 'rgba(148, 120, 92, 0.85)';
      for (const pier of this.data.piers) {
        const x0 = sx(pier.x - pier.halfWidth);
        const x1 = sx(pier.x + pier.halfWidth);
        const y0 = sy(pier.z0);
        const y1 = sy(pier.z1);
        ctx.fillRect(x0, y0, Math.max(1, x1 - x0), y1 - y0);
      }
    }

    // Straßen: erst dunkles Casing, dann farbige Fahrbahn.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const roads = this.data.roads;
    ctx.beginPath();
    for (const road of roads) this.traceRoad(ctx, road, sx, sy, scale, 2);
    ctx.strokeStyle = 'rgba(2, 6, 14, 0.8)';
    ctx.stroke();

    for (const road of roads) {
      ctx.beginPath();
      this.traceRoad(ctx, road, sx, sy, scale, 0);
      ctx.strokeStyle = road.color ?? this.roadColor(road.kind);
      ctx.stroke();
    }

    // POIs
    if (this.data.pois) {
      const poiColors = this.data.colors?.poi;
      const margin = 3;
      for (const poi of this.data.pois) {
        const px = sx(poi.x);
        const py = sy(poi.z);
        if (px < margin || py < margin || px > size - margin || py > size - margin) continue;
        ctx.beginPath();
        ctx.arc(px, py, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = (poi.kind && poiColors?.[poi.kind]) || '#ffffff';
        ctx.fill();
        ctx.strokeStyle = 'rgba(4, 8, 16, 0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Läden (eigene Farbe, nicht gelb wie die Missionsziele)
    for (const shop of this.shops) {
      const px = sx(shop.x);
      const py = sy(shop.z);
      if (px < 4 || py < 4 || px > size - 4 || py > size - 4) continue;
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = shop.color;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(4, 8, 16, 0.95)';
      ctx.stroke();
    }

    // Taxistand (türkis)
    if (this.taxiStand) {
      const px = sx(this.taxiStand.x);
      const py = sy(this.taxiStand.z);
      if (px >= 5 && py >= 5 && px <= size - 5 && py <= size - 5) {
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = this.taxiStand.color;
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(4, 8, 16, 0.95)';
        ctx.stroke();
      }
    }

    // Kiezpakete nur in der Nähe (60 m), dezent grün
    for (let i = 0; i < this.packages.length; i += 1) {
      const paket = this.packages[i]!;
      const dx = paket.x - this.playerX;
      const dz = paket.z - this.playerZ;
      if (dx * dx + dz * dz > 60 * 60) continue;
      const px = sx(paket.x);
      const py = sy(paket.z);
      if (px < 3 || py < 3 || px > size - 3 || py > size - 3) continue;
      ctx.beginPath();
      ctx.arc(px, py, 2, 0, Math.PI * 2);
      ctx.fillStyle = '#7dffb2';
      ctx.fill();
    }

    // Taxi-Ziel (orange, eigener Diamant)
    if (this.taxiTargetActive) {
      let tx = sx(this.taxiTargetX);
      let ty = sy(this.taxiTargetZ);
      const margin = 9;
      const clamped = tx < margin || ty < margin || tx > size - margin || ty > size - margin;
      tx = Math.max(margin, Math.min(size - margin, tx));
      ty = Math.max(margin, Math.min(size - margin, ty));
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = clamped ? '#ff9f43' : '#ffb347';
      ctx.strokeStyle = 'rgba(20, 10, 0, 0.9)';
      ctx.lineWidth = 2;
      const s = clamped ? 3.6 : 4.6;
      ctx.fillRect(-s, -s, s * 2, s * 2);
      ctx.strokeRect(-s, -s, s * 2, s * 2);
      ctx.restore();
    }

    // Missionsziel (gelb)
    if (this.targetActive) {
      let tx = sx(this.targetX);
      let ty = sy(this.targetZ);
      const margin = 9;
      const clamped = tx < margin || ty < margin || tx > size - margin || ty > size - margin;
      tx = Math.max(margin, Math.min(size - margin, tx));
      ty = Math.max(margin, Math.min(size - margin, ty));
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffd23f';
      ctx.strokeStyle = 'rgba(20, 12, 0, 0.9)';
      ctx.lineWidth = 2;
      const s = clamped ? 4.2 : 5.2;
      ctx.fillRect(-s, -s, s * 2, s * 2);
      ctx.strokeRect(-s, -s, s * 2, s * 2);
      ctx.restore();
    }

    // Spielerpfeil
    this.drawPlayerArrow(ctx, half, half);

    this.drawOverlay(ctx, size);
    ctx.restore();
  }

  dispose(): void {
    this.data = null;
    this.provider = null;
  }

  // ------------------------------------------------------------ Zeichnen

  private fillRect(
    ctx: CanvasRenderingContext2D,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    sx: (x: number) => number,
    sy: (z: number) => number,
    size: number,
    color: string,
  ): void {
    const px0 = Math.max(0, sx(Math.min(x0, x1)));
    const py0 = Math.max(0, sy(Math.min(z0, z1)));
    const px1 = Math.min(size, sx(Math.max(x0, x1)));
    const py1 = Math.min(size, sy(Math.max(z0, z1)));
    if (px1 <= px0 || py1 <= py0) return;
    ctx.fillStyle = color;
    ctx.fillRect(px0, py0, px1 - px0, py1 - py0);
  }

  private drawPlaceholder(ctx: CanvasRenderingContext2D, size: number): void {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const step = size / 8;
    for (let i = 1; i < 8; i += 1) {
      const p = Math.round(i * step) + 0.5;
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = Math.max(5, size * 0.05);
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.12);
    ctx.lineTo(size * 0.5, size * 0.88);
    ctx.moveTo(size * 0.12, size * 0.5);
    ctx.lineTo(size * 0.88, size * 0.5);
    ctx.stroke();

    this.drawPlayerArrow(ctx, size * 0.5, size * 0.5);

    ctx.fillStyle = 'rgba(234, 242, 255, 0.75)';
    ctx.font = `600 ${Math.max(9, Math.round(size * 0.065))}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NEON BAY', size / 2, size * 0.82);
    ctx.fillStyle = 'rgba(159, 176, 200, 0.75)';
    ctx.font = `500 ${Math.max(8, Math.round(size * 0.052))}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText('Karte lädt …', size / 2, size * 0.9);
  }

  private traceRoad(
    ctx: CanvasRenderingContext2D,
    road: MinimapRoad,
    sx: (x: number) => number,
    sy: (z: number) => number,
    scale: number,
    extra: number,
  ): void {
    ctx.lineWidth = Math.max(1.4, (road.width ?? 9) * scale) + extra;
    ctx.moveTo(sx(road.x0), sy(road.z0));
    ctx.lineTo(sx(road.x1), sy(road.z1));
  }

  private roadColor(kind: string | undefined): string {
    switch (kind) {
      case 'ring':
      case 'highway':
        return 'rgba(251, 191, 36, 0.78)';
      case 'arterial':
        return 'rgba(214, 226, 245, 0.82)';
      case 'collector':
        return 'rgba(154, 163, 173, 0.8)';
      case 'bridge':
        return 'rgba(148, 197, 255, 0.85)';
      default:
        return 'rgba(200, 212, 230, 0.78)';
    }
  }

  private drawPlayerArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    const sin = Math.sin(this.playerHeading);
    const cos = Math.cos(this.playerHeading);
    const fx = sin;
    const fy = cos;
    const rx = cos;
    const ry = -sin;
    const tipX = cx + fx * 8.5;
    const tipY = cy + fy * 8.5;
    const backX = cx - fx * 5;
    const backY = cy - fy * 5;

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(backX + rx * 5, backY + ry * 5);
    ctx.lineTo(cx - fx * 1.5, cy - fy * 1.5);
    ctx.lineTo(backX - rx * 5, backY - ry * 5);
    ctx.closePath();
    ctx.fillStyle = '#38d9ff';
    ctx.strokeStyle = 'rgba(3, 10, 22, 0.95)';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
  }

  private drawOverlay(ctx: CanvasRenderingContext2D, size: number): void {
    // Norden oben links
    ctx.fillStyle = 'rgba(8, 12, 24, 0.74)';
    ctx.beginPath();
    ctx.arc(14, 14, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#eaf2ff';
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 14, 14.5);
    ctx.beginPath();
    ctx.moveTo(14, 25);
    ctx.lineTo(10, 32);
    ctx.lineTo(14, 30);
    ctx.lineTo(18, 32);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 217, 255, 0.9)';
    ctx.fill();

    // Fahndungs-Sterne oben rechts
    if (this.wantedLevel > 0) {
      const stars = '★'.repeat(this.wantedLevel);
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = this.wantedPursuit ? '#ff5d7a' : '#ffd23f';
      ctx.fillText(stars, size - 6, 5);
      const barW = 38;
      const bx = size - 6 - barW;
      const by = 20;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(bx, by, barW, 3);
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(bx, by, barW * Math.max(0, Math.min(1, this.wantedHeat)), 3);
    }

    // Rahmen
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.36)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, size - 1.5, size - 1.5);
  }
}
