import type { MinimapData } from './minimapData';
import { Minimap } from './Minimap';
import { MapTools } from './mapTools';
import { SHOPS } from '../gameplay/shopData';
import { INTERIORS } from '../gameplay/interiorData';
import {
  MAP_DEFAULT_SPAN,
  clampMapView,
  createMapView,
  isMapTap,
  mapPixelToWorld,
  panMapView,
  zoomMapView,
  type PauseMapView,
} from './pauseMapLogic';
import type { PauseMapModel, PauseShiftJobItem } from './pauseModel';

export interface PauseMapOptions {
  root: HTMLElement;
  onWaypoint?: (x: number, z: number, label: string) => void;
  onClearWaypoint?: () => void;
}

/**
 * Große interaktive Karte im Pausenmenü (v3.2): Ziehen, Zoom (+/−, Mausrad, Pinch),
 * Tap setzt/entfernt einen Wegpunkt. Nutzt dieselbe Minimap-Zeichenlogik wie HUD/Handy.
 */
export class PauseMap {
  readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly minimap: Minimap;
  private readonly tools: MapTools;
  private readonly onWaypoint?: (x: number, z: number, label: string) => void;
  private readonly onClearWaypoint?: () => void;
  private readonly zoomLabel: HTMLSpanElement;
  private readonly shiftJobsEl: HTMLDivElement;
  private view: PauseMapView = createMapView(0, 0, MAP_DEFAULT_SPAN);
  private size = 360;
  private open = false;
  private disposed = false;
  private colorblind = false;

  private readonly pointers = new Map<number, { x: number; y: number }>();
  private downX = 0;
  private downY = 0;
  private movedPx = 0;
  private lastX = 0;
  private lastY = 0;
  private pinchDistance = 0;

  constructor(options: PauseMapOptions) {
    this.onWaypoint = options.onWaypoint;
    this.onClearWaypoint = options.onClearWaypoint;
    this.root = document.createElement('div');
    this.root.className = 'wg-pausemap';

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'wg-pausemap__canvaswrap';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'wg-pausemap__canvas';
    this.canvas.setAttribute('aria-label', 'Interaktive Stadtkarte Neon Bay');
    canvasWrap.appendChild(this.canvas);

    const controls = document.createElement('div');
    controls.className = 'wg-pausemap__controls';
    const zoomIn = this.makeButton('+', 'Hineinzoomen');
    const zoomOut = this.makeButton('−', 'Herauszoomen');
    const reset = this.makeButton('Mitte', 'Karte zentrieren');
    const clear = this.makeButton('Wegpunkt löschen', 'Wegpunkt löschen');
    this.zoomLabel = document.createElement('span');
    this.zoomLabel.className = 'wg-pausemap__zoom';
    controls.append(zoomIn, zoomOut, reset, clear, this.zoomLabel);
    zoomIn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.zoomBy(1.35);
    });
    zoomOut.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.zoomBy(1 / 1.35);
    });
    reset.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.view = createMapView(0, 0, MAP_DEFAULT_SPAN);
      this.drawNow();
    });
    clear.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.onClearWaypoint?.();
    });

    const hint = document.createElement('div');
    hint.className = 'wg-pausemap__hint';
    hint.textContent = 'Ziehen zum Verschieben · +/− oder 2 Finger zum Zoomen · Tippen setzt einen Wegpunkt';

    // Schicht-Jobs (ab v6.2): Übersicht der 5 Standorte mit Ansprechpartner und Status.
    this.shiftJobsEl = document.createElement('div');
    this.shiftJobsEl.className = 'wg-pausemap__shifts';
    this.shiftJobsEl.hidden = true;

    // canvasWrap muss Kind von root sein, bevor MapTools davor eingefügt wird (Fix nach Rebase auf v7.1).
    this.root.append(canvasWrap, controls, this.shiftJobsEl, hint);
    options.root.appendChild(this.root);

    this.minimap = new Minimap(this.canvas, {
      size: 360,
      maxFps: 20,
      viewSpanMeters: this.view.span,
      fixedCenter: { x: 0, z: 0 },
    });
    this.tools = new MapTools({
      getEntries: () => this.minimap.getSearchEntries(),
      onFiltersChange: (state) => {
        this.minimap.setFilterState(state);
        this.drawNow();
      },
      onSelect: (entry) => {
        this.view = clampMapView({ centerX: entry.x, centerZ: entry.z, span: this.view.span });
        this.drawNow();
      },
    });
    this.minimap.setFilterState(this.tools.getState());
    this.minimap.setColorblindMode(this.colorblind);
    this.root.insertBefore(this.tools.root, canvasWrap);
    this.root.insertBefore(canvasWrap, controls);
    this.minimap.setShops(SHOPS.map((def) => ({ x: def.x, z: def.z, color: def.accent })));
    this.minimap.setInteriors(
      INTERIORS.map((def) => ({ x: def.doorX, z: def.doorZ, color: def.accent, label: def.shortName })),
    );

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  private makeButton(label: string, aria: string): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wg-menu-btn wg-pausemap__btn';
    btn.textContent = label;
    btn.setAttribute('aria-label', aria);
    return btn;
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 1) {
      this.downX = event.clientX;
      this.downY = event.clientY;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      this.movedPx = 0;
    } else {
      this.pinchDistance = this.pointerDistance();
    }
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer-Capture ist optional.
    }
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const last = this.pointers.get(event.pointerId);
    if (!last) return;
    event.preventDefault();
    last.x = event.clientX;
    last.y = event.clientY;
    if (this.pointers.size >= 2) {
      const dist = this.pointerDistance();
      if (this.pinchDistance > 0 && dist > 0) {
        const anchor = this.pinchAnchor();
        this.view = zoomMapView(this.view, dist / this.pinchDistance, this.size, anchor);
        this.drawNow();
      }
      this.pinchDistance = dist;
      this.movedPx = 999;
      return;
    }
    const dx = event.clientX - this.lastX;
    const dy = event.clientY - this.lastY;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.movedPx = Math.max(this.movedPx, Math.hypot(event.clientX - this.downX, event.clientY - this.downY));
    if (this.movedPx > 4) {
      this.view = panMapView(this.view, dx, dy, this.size);
      this.drawNow();
    }
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) return;
    const wasSingle = this.pointers.size === 1;
    this.pointers.delete(event.pointerId);
    if (this.pointers.size === 1) {
      const rest = Array.from(this.pointers.values())[0]!;
      this.lastX = rest.x;
      this.lastY = rest.y;
      this.pinchDistance = 0;
      this.movedPx = 999;
      return;
    }
    this.pinchDistance = 0;
    if (!wasSingle || this.pointers.size > 0) return;
    if (!isMapTap(this.movedPx)) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    if (px < 0 || py < 0 || px > rect.width || py > rect.height) return;
    const world = mapPixelToWorld(px, py, this.size, this.view);
    this.onWaypoint?.(Math.round(world.x), Math.round(world.z), 'Wegpunkt');
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const anchor = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    const factor = event.deltaY < 0 ? 1.2 : 1 / 1.2;
    this.view = zoomMapView(this.view, factor, this.size, anchor);
    this.drawNow();
  };

  private pointerDistance(): number {
    const pts = Array.from(this.pointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
  }

  private pinchAnchor(): { x: number; y: number } {
    const pts = Array.from(this.pointers.values());
    const rect = this.canvas.getBoundingClientRect();
    if (pts.length < 2 || rect.width <= 0) return { x: this.size / 2, y: this.size / 2 };
    return {
      x: (pts[0]!.x + pts[1]!.x) / 2 - rect.left,
      y: (pts[0]!.y + pts[1]!.y) / 2 - rect.top,
    };
  }

  zoomBy(factor: number): void {
    this.view = zoomMapView(this.view, factor, this.size, undefined);
    this.drawNow();
  }

  resetView(): void {
    this.view = createMapView(0, 0, MAP_DEFAULT_SPAN);
    this.drawNow();
  }

  /** Farbenblind-Modus für die Pause-Karte (additiv ab v8.5). */
  setColorblindMode(enabled: boolean): void {
    this.colorblind = enabled === true;
    this.minimap.setColorblindMode(this.colorblind);
  }

  setMapData(data: MinimapData | null): void {
    this.minimap.setData(data);
    if (this.open) this.drawNow();
  }

  setModel(model: PauseMapModel | null): void {
    if (model) {
      this.minimap.setPlayer(model.playerX, model.playerZ, model.heading);
      this.minimap.setInVehicle(model.inVehicle);
      if (model.targetX !== null && model.targetZ !== null) {
        this.minimap.setTarget(model.targetX, model.targetZ, true);
      } else {
        this.minimap.setTarget(0, 0, false);
      }
      if (model.waypoint) this.minimap.setWaypoint(model.waypoint.x, model.waypoint.z, true);
      else this.minimap.setWaypoint(0, 0, false);
      this.minimap.setSafehouses(model.safehouses);
      this.minimap.setGarages(model.garages);
      this.minimap.setJobMarkers(model.markers);
      this.minimap.setLeisureMarkers(model.leisureMarkers ?? []);
      this.minimap.setTournamentMarkers(model.tournamentMarkers ?? []);
      this.minimap.setMultiplayerMarkers(model.multiplayerMarkers ?? []);
      this.minimap.setPackages(model.packages);
      this.renderShiftJobs(model.shifts ?? []);
    }
    if (this.open) this.drawNow();
  }

  /** Übersicht der Schicht-Jobs auf der Karte (Standort, Ansprechpartner, Schicht läuft/frei). */
  private renderShiftJobs(items: readonly PauseShiftJobItem[]): void {
    this.shiftJobsEl.textContent = '';
    if (items.length === 0) {
      this.shiftJobsEl.hidden = true;
      return;
    }
    this.shiftJobsEl.hidden = false;
    const title = document.createElement('div');
    title.className = 'wg-pausemap__shifts-title';
    title.textContent = 'Schicht-Jobs · Standorte';
    this.shiftJobsEl.appendChild(title);
    for (const item of items) {
      const row = document.createElement('div');
      row.className = `wg-pausemap__shift${item.active ? ' is-active' : ''}`;
      row.dataset.shiftJob = item.id;
      const dot = document.createElement('span');
      dot.className = 'wg-pausemap__shift-dot';
      dot.style.background = item.color;
      const body = document.createElement('span');
      body.className = 'wg-pausemap__shift-body';
      const name = document.createElement('strong');
      name.textContent = `${item.title} · ${item.locationLabel}`;
      const sub = document.createElement('span');
      sub.textContent = `${item.contactName} (${item.contactRole}) · ${item.rankLabel} · ${item.shiftCount} Schichten`;
      body.append(name, sub);
      const status = document.createElement('span');
      status.className = 'wg-pausemap__shift-status';
      status.textContent = item.active ? 'Schicht läuft' : 'Frei';
      row.append(dot, body, status);
      this.shiftJobsEl.appendChild(row);
    }
  }

  openMap(): void {
    if (this.disposed) return;
    this.open = true;
    this.minimap.setFilterState(this.tools.getState());
    this.resize();
  }

  close(): void {
    this.open = false;
    this.pointers.clear();
  }

  isOpen(): boolean {
    return this.open;
  }

  /** Passt die Canvas-Größe an den sichtbaren Container an. */
  resize(): void {
    if (typeof window === 'undefined') return;
    const wrap = this.canvas.parentElement;
    const availW = wrap && wrap.clientWidth > 0 ? wrap.clientWidth : Math.max(240, Math.min(window.innerWidth - 48, 560));
    const availH = Math.max(220, Math.min(window.innerHeight - 330, 560));
    const size = Math.round(Math.max(220, Math.min(availW, availH, 560)));
    if (size === this.size) {
      this.drawNow();
      return;
    }
    this.size = size;
    this.minimap.resize(size);
    this.view = clampMapView(this.view);
    this.drawNow();
  }

  drawNow(): void {
    if (!this.open || this.disposed) return;
    this.minimap.setView({ x: this.view.centerX, z: this.view.centerZ }, this.view.span);
    this.minimap.draw(performance.now(), true);
    this.zoomLabel.textContent = `Zoom ${Math.round((MAP_DEFAULT_SPAN / this.view.span) * 100)} %`;
  }

  getView(): PauseMapView {
    return { ...this.view };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.minimap.dispose();
    this.root.remove();
  }
}
