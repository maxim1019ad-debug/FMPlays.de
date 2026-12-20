import type { MinimapData } from './minimapData';
import { Minimap } from './Minimap';
import { MapTools } from './mapTools';

export interface BigMapOptions {
  root: HTMLElement;
  onClose?: () => void;
}

/**
 * Große Karte (Overlay): zeigt die ganze Stadt (1600 m) mit Route, Ziel,
 * Spielerposition und Läden. Nutzt dieselbe Minimap-Zeichenlogik wie das HUD.
 * Geöffnet wird sie über den Karten-Knopf im HUD oder die Taste B.
 */
export class BigMap {
  private readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly minimap: Minimap;
  private readonly tools: MapTools;
  private readonly onClose?: () => void;
  private open = false;
  private disposed = false;

  constructor(options: BigMapOptions) {
    this.onClose = options.onClose;
    this.root = document.createElement('div');
    this.root.className = 'wg-bigmap';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'false');
    this.root.setAttribute('aria-label', 'Große Karte');

    const box = document.createElement('div');
    box.className = 'wg-bigmap__box';
    const head = document.createElement('div');
    head.className = 'wg-bigmap__head';
    const title = document.createElement('strong');
    title.className = 'wg-bigmap__title';
    title.textContent = 'KARTE · NEON BAY & KIEFERNBRUNN';
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'wg-bigmap__close wg-bigmap__reset';
    reset.setAttribute('aria-label', 'Ganze Karte zeigen');
    reset.textContent = 'Ganz';
    reset.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.resetView();
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'wg-bigmap__close';
    close.setAttribute('aria-label', 'Karte schließen');
    close.textContent = 'Schließen';
    close.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    });
    const headActions = document.createElement('div');
    headActions.className = 'wg-bigmap__head-actions';
    headActions.append(reset, close);
    head.append(title, headActions);

    const mapWrap = document.createElement('div');
    mapWrap.className = 'wg-bigmap__map';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'wg-bigmap__canvas';
    this.canvas.setAttribute('aria-label', 'Stadtkarte mit Route');
    mapWrap.appendChild(this.canvas);

    box.append(head, mapWrap);
    this.root.appendChild(box);
    this.root.addEventListener('click', (event) => {
      if (event.target === this.root) this.close();
    });
    options.root.appendChild(this.root);

    this.minimap = new Minimap(this.canvas, {
      size: 360,
      maxFps: 10,
      viewSpanMeters: 2360,
      fixedCenter: { x: -350, z: 0 },
    });
    this.tools = new MapTools({
      getEntries: () => this.minimap.getSearchEntries(),
      onFiltersChange: (state) => this.minimap.setFilterState(state),
      onSelect: (entry) => this.focusEntry(entry.x, entry.z),
    });
    this.minimap.setFilterState(this.tools.getState());
    box.insertBefore(this.tools.root, mapWrap);
    this.resize();
  }

  /** Farbenblind-Modus für die große Karte weiterreichen (ab v8.5). */
  setColorblindMode(enabled: boolean): void {
    this.minimap.setColorblindMode(enabled);
  }

  /** Zentriert die Karte auf einen Suchtreffer. */
  private focusEntry(x: number, z: number): void {
    this.minimap.setView({ x, z }, 900);
  }

  private resetView(): void {
    this.minimap.setView({ x: -350, z: 0 }, 2360);
  }

  isOpen(): boolean {
    return this.open;
  }

  openMap(): void {
    if (this.disposed || this.open) return;
    this.open = true;
    this.root.hidden = false;
    this.minimap.setFilterState(this.tools.getState());
    this.resize();
  }

  close(): void {
    if (this.disposed || !this.open) return;
    this.open = false;
    this.root.hidden = true;
    this.onClose?.();
  }

  toggle(): void {
    if (this.open) this.close();
    else this.openMap();
  }

  private resize(): void {
    if (typeof window === 'undefined') return;
    const maxW = Math.max(220, window.innerWidth - 32);
    const maxH = Math.max(220, window.innerHeight - 260);
    const size = Math.round(Math.max(220, Math.min(maxW, maxH, 760)));
    this.minimap.resize(size);
  }

  setData(data: MinimapData | null): void {
    this.minimap.setData(data);
  }

  setPlayer(x: number, z: number, heading: number, inVehicle: boolean): void {
    this.minimap.setPlayer(x, z, heading);
    this.minimap.setInVehicle(inVehicle);
  }

  setTarget(x: number, z: number, active: boolean): void {
    this.minimap.setTarget(x, z, active);
  }

  /** Fahndung mit Suchradius-Ring (ab v4.8). */
  setWanted(level: number, heat: number, inPursuit: boolean): void {
    this.minimap.setWanted(level, heat, inPursuit);
  }

  setRoute(points: readonly { x: number; z: number }[] | null): void {
    this.minimap.setRoute(points);
  }

  setJobMarkers(markers: readonly import('./mapFilters').JobMapMarker[]): void {
    this.minimap.setJobMarkers(markers);
  }

  setJobTarget(x: number, z: number, active: boolean, color = '#5cffa8'): void {
    this.minimap.setJobTarget(x, z, active, color);
  }

  setCityLifeMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setCityLifeMarkers(markers);
  }

  setLeisureMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setLeisureMarkers(markers);
  }

  setTournamentMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setTournamentMarkers(markers);
  }

  setCityLifeTarget(x: number, z: number, active: boolean, color = '#ff5a5a'): void {
    this.minimap.setCityLifeTarget(x, z, active, color);
  }

  /** Weihnachten: Markt/Aufgaben-Marker und aktives Ziel (ab v3.6). */
  setChristmasMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setChristmasMarkers(markers);
  }

  setChristmasTarget(x: number, z: number, active: boolean, color = '#ffd23f'): void {
    this.minimap.setChristmasTarget(x, z, active, color);
  }

  /** Banden & Reviere (ab v4.5): Zonen, Treffpunkte und aktives Ziel. */
  setGangTerritories(zones: readonly { x: number; z: number; radius: number; color: string }[]): void {
    this.minimap.setGangTerritories(zones);
  }

  setGangMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setGangMarkers(markers);
  }

  setMultiplayerMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.minimap.setMultiplayerMarkers(markers);
  }

  setGangTarget(x: number, z: number, active: boolean, color = '#ff8a3d'): void {
    this.minimap.setGangTarget(x, z, active, color);
  }

  /** Zeichnet die Karte (nur wenn offen). */
  update(nowMs: number): void {
    if (!this.open || this.disposed) return;
    this.minimap.draw(nowMs);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.minimap.dispose();
    this.root.remove();
  }
}
