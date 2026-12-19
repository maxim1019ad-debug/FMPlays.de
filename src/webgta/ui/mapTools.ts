import {
  MAP_FILTER_DEFS,
  filterIcon,
  filterLabel,
  loadMapFilters,
  saveMapFilters,
  searchMapEntries,
  type MapFilterId,
  type MapFilterState,
  type MapSearchEntry,
} from './mapFilters';

export interface MapToolsOptions {
  variant?: 'full' | 'compact';
  /** Liefert alle durchsuchbaren Orte (aus Minimap, Missionen, Firmen …). */
  getEntries(): MapSearchEntry[];
  onFiltersChange(state: MapFilterState): void;
  onSelect(entry: MapSearchEntry): void;
}

/**
 * Gemeinsame Karten-Werkzeuge für große Karte, Pause-Karte und Handy-Karte:
 * Filter-Schalter (gespeichert), Suche nach Namen und Legende mit Symbolen.
 * Alle Knöpfe sind mindestens 44 px groß.
 */
export class MapTools {
  readonly root: HTMLDivElement;
  private readonly options: MapToolsOptions;
  private readonly input: HTMLInputElement;
  private readonly results: HTMLDivElement;
  private readonly chips = new Map<MapFilterId, HTMLButtonElement>();
  private state: MapFilterState;
  private readonly legendBody: HTMLDivElement;
  private legendBuilt = false;

  constructor(options: MapToolsOptions) {
    this.options = options;
    this.state = loadMapFilters();
    this.root = document.createElement('div');
    this.root.className = `wg-maptools${options.variant === 'compact' ? ' wg-maptools--compact' : ''}`;

    // Suche
    const searchWrap = document.createElement('div');
    searchWrap.className = 'wg-maptools__search';
    this.input = document.createElement('input');
    this.input.type = 'search';
    this.input.className = 'wg-maptools__input';
    this.input.placeholder = 'Ort suchen (Name) …';
    this.input.setAttribute('aria-label', 'Karte durchsuchen');
    this.input.autocomplete = 'off';
    this.results = document.createElement('div');
    this.results.className = 'wg-maptools__results';
    this.results.hidden = true;
    this.input.addEventListener('input', () => this.renderResults());
    this.input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        this.input.value = '';
        this.renderResults();
      }
      event.stopPropagation();
    });
    searchWrap.append(this.input, this.results);

    // Filter-Schalter
    const filtersEl = document.createElement('div');
    filtersEl.className = 'wg-maptools__filters';
    filtersEl.setAttribute('role', 'group');
    filtersEl.setAttribute('aria-label', 'Kartenfilter');
    for (const def of MAP_FILTER_DEFS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-maptools__filter';
      btn.dataset.mapFilter = def.id;
      btn.style.setProperty('--filter-color', def.color);
      btn.setAttribute('aria-pressed', String(this.state[def.id]));
      const icon = document.createElement('span');
      icon.className = 'wg-maptools__filter-icon';
      icon.textContent = def.icon;
      const label = document.createElement('span');
      label.className = 'wg-maptools__filter-label';
      label.textContent = def.label;
      btn.append(icon, label);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.state = { ...this.state, [def.id]: !this.state[def.id] };
        saveMapFilters(this.state);
        this.syncChips();
        this.options.onFiltersChange({ ...this.state });
      });
      this.chips.set(def.id, btn);
      filtersEl.appendChild(btn);
    }

    // Legende
    const legend = document.createElement('details');
    legend.className = 'wg-maptools__legend';
    const summary = document.createElement('summary');
    summary.className = 'wg-maptools__legend-toggle';
    summary.textContent = 'Legende';
    this.legendBody = document.createElement('div');
    this.legendBody.className = 'wg-maptools__legend-body';
    legend.append(summary, this.legendBody);
    legend.addEventListener('toggle', () => {
      if (legend.open && !this.legendBuilt) this.buildLegend();
    });

    this.root.append(searchWrap, filtersEl, legend);
    this.syncChips();
  }

  getState(): MapFilterState {
    return { ...this.state };
  }

  private syncChips(): void {
    for (const def of MAP_FILTER_DEFS) {
      const btn = this.chips.get(def.id);
      if (!btn) continue;
      const on = this.state[def.id];
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }

  private buildLegend(): void {
    this.legendBuilt = true;
    this.legendBody.replaceChildren();
    const addRow = (icon: string, color: string, label: string): void => {
      const row = document.createElement('div');
      row.className = 'wg-maptools__legend-row';
      const sym = document.createElement('span');
      sym.className = 'wg-maptools__legend-symbol';
      sym.style.color = color;
      sym.textContent = icon;
      const text = document.createElement('span');
      text.textContent = label;
      row.append(sym, text);
      this.legendBody.appendChild(row);
    };
    for (const def of MAP_FILTER_DEFS) {
      addRow(def.icon, def.color, `${def.label} (Filter oben)`);
    }
    addRow('★', '#ffd23f', 'Mission / Story-Ziel');
    addRow('⚑', '#4be3ff', 'Wegpunkt');
    addRow('▲', '#ffffff', 'Spieler (Pfeil = zu Fuß, Auto = im Fahrzeug)');
    addRow('━', '#4be3ff', 'Route');
    addRow('┅', '#ffd27a', 'Tunnel (gestrichelt) · Bergstraße (orange)');
  }

  private renderResults(): void {
    const query = this.input.value;
    const entries = query.trim() ? searchMapEntries(this.options.getEntries(), query) : [];
    this.results.replaceChildren();
    if (!query.trim()) {
      this.results.hidden = true;
      return;
    }
    this.results.hidden = false;
    if (entries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'wg-maptools__empty';
      empty.textContent = 'Kein Ort gefunden.';
      this.results.appendChild(empty);
      return;
    }
    for (const entry of entries) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-maptools__result';
      btn.dataset.searchLabel = entry.label;
      const icon = document.createElement('span');
      icon.className = 'wg-maptools__result-icon';
      icon.textContent = entry.icon || filterIcon(entry.category);
      if (entry.color) icon.style.color = entry.color;
      const body = document.createElement('span');
      body.className = 'wg-maptools__result-body';
      const title = document.createElement('strong');
      title.textContent = entry.label;
      const sub = document.createElement('span');
      sub.textContent = entry.sublabel ?? filterLabel(entry.category);
      body.append(title, sub);
      btn.append(icon, body);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.options.onSelect(entry);
        this.input.value = '';
        this.results.hidden = true;
      });
      this.results.appendChild(btn);
    }
  }

  /** Ergebnisliste schließen (z. B. wenn die Karte geschlossen wird). */
  clearSearch(): void {
    this.input.value = '';
    this.results.hidden = true;
  }
}
