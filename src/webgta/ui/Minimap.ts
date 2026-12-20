import type { MinimapData, MinimapRoad } from './minimapData';
import { searchRadiusForLevel } from '../police/gtaSearch';
import { BUSINESS_DEFS, BUSINESS_ORDER, businessDoor } from '../business/businessData';
import { defaultMapFilters, type JobMapMarker, type MapFilterState, type MapSearchEntry } from './mapFilters';
import { TRAIN_MAP_LINES, TRAIN_MAP_STATIONS } from '../train/trainMap';
import { industrySearchEntries } from '../industry/industryPlan';
import { countrysideSearchEntries } from '../rural/countrysidePlan';

/** Sichtkegel einer Polizeieinheit (für die Minimap). */
export interface MinimapSightCone {
  x: number;
  z: number;
  heading: number;
  halfAngle: number;
  range: number;
  kind?: string;
}

export interface MinimapOptions {
  /** Kantenlänge in CSS-Pixeln (quadratisch). */
  size?: number;
  /** Maximale Neuzeichnungen pro Sekunde (Standard 10). */
  maxFps?: number;
  onRequestData?: () => MinimapData | null;
  /** Sichtbarer Weltausschnitt in Metern (Standard 200; große Karte z. B. 1600). */
  viewSpanMeters?: number;
  /** Fester Kartenmittelpunkt (große Karte); sonst folgt die Karte dem Spieler. */
  fixedCenter?: { x: number; z: number } | null;
}

const DEFAULT_SIZE = 164;
const DEFAULT_MAX_FPS = 10;
const VIEW_SPAN_METERS = 200;
const PRERENDER_SIZE = 1600;
const CORNER_RADIUS = 14;
const PACKAGE_RANGE = 60;
const DASH_PATTERN = [6, 5];

const ROAD_STYLE: Record<string, { width: number; color: string }> = {
  ring: { width: 9.5, color: '#ffd166' },
  arterial: { width: 6.2, color: '#e6edf7' },
  collector: { width: 3.2, color: '#93a3b8' },
  rural: { width: 2.8, color: '#e2d3ad' },
  track: { width: 1.8, color: '#b09868' },
  tunnel: { width: 4.4, color: '#ffd27a' },
  mountain: { width: 2.4, color: '#f0b95c' },
};

const DISTRICT_LABEL_ALPHA = 0.62;

/** '#rrggbb' + Alpha → rgba()-String (für dezente Revierflächen). */
function hexAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = Number.parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(n)) return `rgba(255,255,255,${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * Canvas-2D-Minimap im GTA-Stil:
 * - Das Stadtbild (Distrikte, Wasser mit heller Kante, Strand, Grünflächen, Gebäude-Blöcke,
 *   Straßen mit Hierarchie, Stege, Wahrzeichen, Distriktnamen) wird EINMAL in ein
 *   Offscreen-Canvas (1600×1600, 1 px/m) vorgerendert und beim Zeichnen nur als Ausschnitt
 *   kopiert.
 * - Dynamisch sind nur Marker: Spielerpfeil/Auto mit Blickrichtung, Missionsziel (gelb),
 *   Läden (orange/violett/pink), Taxi (türkis), Pakete (grün), POIs und Fahndungsring.
 * - Zeichnet höchstens 10-mal pro Sekunde und nur bei Änderungen; keine Allokationen pro Frame.
 */
export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly minIntervalMs: number;
  private size: number;
  private dpr = 1;

  private data: MinimapData | null = null;
  private provider: (() => MinimapData | null) | null = null;
  private prerender: HTMLCanvasElement | null = null;
  private preMinX = -800;
  private preMinZ = -800;
  private preSpanX = 1600;
  private preSpanZ = 1600;

  private playerX = 0;
  private playerZ = 0;
  private playerHeading = 0;
  private inVehicle = false;

  private targetActive = false;
  private targetX = 0;
  private targetZ = 0;

  private wantedLevel = 0;
  private wantedHeat = 0;
  private wantedPursuit = false;
  private sightCones: readonly MinimapSightCone[] = [];
  private sightKey = '';
  private shops: readonly { x: number; z: number; color: string }[] = [];
  private interiors: readonly { x: number; z: number; color: string; label: string }[] = [];
  private safehouses: readonly { x: number; z: number; color: string; label: string; last: boolean }[] = [];
  private garages: readonly { x: number; z: number; color: string; label: string }[] = [];
  private waypointActive = false;
  private waypointX = 0;
  private waypointZ = 0;
  private taxiStand: { x: number; z: number; color: string } | null = null;
  private taxiTargetActive = false;
  private taxiTargetX = 0;
  private taxiTargetZ = 0;
  private packages: readonly { x: number; z: number }[] = [];
  private jobMarkers: readonly JobMapMarker[] = [];
  private jobTargetActive = false;
  private jobTargetX = 0;
  private jobTargetZ = 0;
  private jobTargetColor = '#5cffa8';
  private cityLifeMarkers: readonly { x: number; z: number; color: string; label: string }[] = [];
  private leisureMarkers: readonly { x: number; z: number; color: string; label: string }[] = [];
  private tournamentMarkers: readonly { x: number; z: number; color: string; label: string }[] = [];
  private cityLifeTargetActive = false;
  private cityLifeTargetX = 0;
  private cityLifeTargetZ = 0;
  private cityLifeTargetColor = '#ff5a5a';
  private christmasMarkers: readonly { x: number; z: number; color: string; label: string }[] = [];
  private christmasTargetActive = false;
  private christmasTargetX = 0;
  private christmasTargetZ = 0;
  private christmasTargetColor = '#ffd23f';
  private gangTerritories: readonly { x: number; z: number; radius: number; color: string }[] = [];
  private multiplayerMarkers: readonly { x: number; z: number; color: string; label: string }[] = [];
  private gangMarkers: readonly { x: number; z: number; color: string; label: string }[] = [];
  private gangTargetActive = false;
  private gangTargetX = 0;
  private gangTargetZ = 0;
  private gangTargetColor = '#ff8a3d';

  private route: readonly { x: number; z: number }[] | null = null;
  private filters: MapFilterState = defaultMapFilters();
  private colorblind = false;
  private viewSpan: number;
  private fixedCenter: { x: number; z: number } | null;

  private lastDrawMs = -Infinity;
  private dirty = true;
  private lastDistrictLabel = '';

  constructor(canvas: HTMLCanvasElement, options: MinimapOptions = {}) {
    this.canvas = canvas;
    this.size = options.size ?? DEFAULT_SIZE;
    const maxFps = Math.max(1, options.maxFps ?? DEFAULT_MAX_FPS);
    this.minIntervalMs = 1000 / maxFps;
    this.provider = options.onRequestData ?? null;
    this.viewSpan = Math.max(120, options.viewSpanMeters ?? VIEW_SPAN_METERS);
    this.fixedCenter = options.fixedCenter ?? null;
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
    if (this.data === data) return;
    this.data = data;
    this.prerender = null;
    this.dirty = true;
  }

  /** Farbenblind-Modus: Marker erhalten unterschiedliche Formen statt nur Farben (ab v8.5). */
  setColorblindMode(enabled: boolean): void {
    const next = enabled === true;
    if (this.colorblind === next) return;
    this.colorblind = next;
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

  /** Zeigt statt des Pfeils ein Fahrzeug-Symbol (wenn der Spieler im Auto sitzt). */
  setInVehicle(inVehicle: boolean): void {
    if (inVehicle === this.inVehicle) return;
    this.inVehicle = inVehicle;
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

  /** Begehbare Gebäude: Schild-Symbole mit Kurzname an der Tür. */
  setInteriors(interiors: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.interiors = interiors;
    this.dirty = true;
  }

  /** Eigene Wohnungen (Safehouses): Haus-Icon an der Tür, letzte Wohnung hervorgehoben. */
  /** Setzt Kartenausschnitt und Mittelpunkt zur Laufzeit (Pause-Karte: Ziehen/Zoomen). */
  setView(center: { x: number; z: number } | null, viewSpanMeters?: number): void {
    this.fixedCenter = center ? { x: center.x, z: center.z } : null;
    if (viewSpanMeters !== undefined) {
      this.viewSpan = Math.max(120, Math.min(2400, viewSpanMeters));
    }
    this.dirty = true;
  }

  /** Garagen (eigene/gekaufte) als orangefarbenes Garagen-Icon. */
  setGarages(garages: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.garages = garages;
    this.dirty = true;
  }

  /** Manueller Wegpunkt (Pause-Karte/Handy): Pin mit Fähnchen. */
  setWaypoint(x: number, z: number, active: boolean): void {
    this.waypointX = Number.isFinite(x) ? x : 0;
    this.waypointZ = Number.isFinite(z) ? z : 0;
    this.waypointActive = active;
    this.dirty = true;
  }

  setSafehouses(safehouses: readonly { x: number; z: number; color: string; label: string; last: boolean }[]): void {
    this.safehouses = safehouses;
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
  /** Nebenjobs, Rennen und Heist: farbige Punkte an den Startorten. */
  setJobMarkers(markers: readonly JobMapMarker[]): void {
    this.jobMarkers = markers;
    this.dirty = true;
  }

  /** Aktives Job-Ziel (eigene Farbe, nicht gelb wie Missionen). */
  setJobTarget(x: number, z: number, active: boolean, color = '#5cffa8'): void {
    if (x === this.jobTargetX && z === this.jobTargetZ && active === this.jobTargetActive && color === this.jobTargetColor) {
      return;
    }
    this.jobTargetX = x;
    this.jobTargetZ = z;
    this.jobTargetActive = active;
    this.jobTargetColor = color;
    this.dirty = true;
  }

  setPackages(packages: readonly { x: number; z: number }[]): void {
    this.packages = packages;
    this.dirty = true;
  }

  /** Stadtleben: Stunt-Rampen und Event-Orte (farbige Punkte). */
  setCityLifeMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.cityLifeMarkers = markers;
    this.dirty = true;
  }

  /** Freizeit-Orte (v7.9): Angeln, Bolzplatz, Freibad/See, Kneipe (eigene Kartenebene). */
  setLeisureMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.leisureMarkers = markers;
    this.dirty = true;
  }

  /** Turniere (v9.6): Renn-Meisterschaft, Schießstand, Angel-Turnier, Festwertung. */
  setTournamentMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.tournamentMarkers = markers;
    this.dirty = true;
  }

  /** Stadtleben: aktives Event-Ziel (am Rand geklemmt). */
  setCityLifeTarget(x: number, z: number, active: boolean, color = '#ff5a5a'): void {
    if (
      x === this.cityLifeTargetX &&
      z === this.cityLifeTargetZ &&
      active === this.cityLifeTargetActive &&
      color === this.cityLifeTargetColor
    ) {
      return;
    }
    this.cityLifeTargetX = x;
    this.cityLifeTargetZ = z;
    this.cityLifeTargetActive = active;
    this.cityLifeTargetColor = color;
    this.dirty = true;
  }

  /** Weihnachten: Markt, Geschenke, Glöckchen und markierte Orte (farbige Punkte). */
  setChristmasMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.christmasMarkers = markers;
    this.dirty = true;
  }

  /** Weihnachten: aktives Missionsziel (am Rand geklemmt). */
  setChristmasTarget(x: number, z: number, active: boolean, color = '#ffd23f'): void {
    if (
      x === this.christmasTargetX &&
      z === this.christmasTargetZ &&
      active === this.christmasTargetActive &&
      color === this.christmasTargetColor
    ) {
      return;
    }
    this.christmasTargetX = x;
    this.christmasTargetZ = z;
    this.christmasTargetActive = active;
    this.christmasTargetColor = color;
    this.dirty = true;
  }

  /** Banden & Reviere: dezente farbige Zonen (Fläche + Rand). */
  setGangTerritories(zones: readonly { x: number; z: number; radius: number; color: string }[]): void {
    this.gangTerritories = zones;
    this.dirty = true;
  }

  /** Banden & Reviere: Treffpunkt-Marker (Flaggen). */
  setGangMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.gangMarkers = markers;
    this.dirty = true;
  }

  /** Banden & Reviere: aktives Ziel (Revierkampf/Auftrag, am Rand geklemmt). */
  setGangTarget(x: number, z: number, active: boolean, color = '#ff8a3d'): void {
    if (
      x === this.gangTargetX &&
      z === this.gangTargetZ &&
      active === this.gangTargetActive &&
      color === this.gangTargetColor
    ) {
      return;
    }
    this.gangTargetX = x;
    this.gangTargetZ = z;
    this.gangTargetActive = active;
    this.gangTargetColor = color;
    this.dirty = true;
  }

  /** Multiplayer: Positionen anderer Spieler (Crew-Farbe bzw. Fahrzeugfarbe) auf der Karte. */
  setMultiplayerMarkers(markers: readonly { x: number; z: number; color: string; label: string }[]): void {
    this.multiplayerMarkers = markers;
    this.dirty = true;
  }

  /** Route (Straßen-Pfad) als deutliche Linie auf der Karte. */
  setRoute(points: readonly { x: number; z: number }[] | null): void {
    this.route = points && points.length >= 2 ? points : null;
    this.dirty = true;
  }

  /** Kartenfilter (v7.0): steuert, welche Markerarten gezeichnet werden. */
  setFilterState(filters: MapFilterState): void {
    const prev = this.filters;
    let changed = false;
    for (const key of Object.keys(prev) as (keyof MapFilterState)[]) {
      if (prev[key] !== filters[key]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.filters = { ...filters };
    this.dirty = true;
  }

  getFilterState(): MapFilterState {
    return { ...this.filters };
  }

  /** Alle durchsuchbaren Orte (Name, Position, Art) für die Kartensuche. */
  getSearchEntries(): MapSearchEntry[] {
    const out: MapSearchEntry[] = [];
    const push = (entry: MapSearchEntry): void => {
      out.push(entry);
    };
    if (this.data?.pois) {
      for (const poi of this.data.pois) {
        const isPolice = poi.kind === 'police';
        push({
          label: poi.name,
          x: poi.x,
          z: poi.z,
          category: isPolice ? 'police' : 'poi',
          icon: isPolice ? '★' : '●',
          color: this.data.colors?.poi?.[poi.kind ?? ''] ?? '#ffffff',
          sublabel: isPolice ? 'Polizei' : 'Ort',
        });
      }
    }
    for (const shop of this.shops) {
      push({ label: 'Laden', x: shop.x, z: shop.z, category: 'shops', icon: '▣', color: shop.color, sublabel: 'Laden' });
    }
    for (const id of BUSINESS_ORDER) {
      const door = businessDoor(id);
      const def = BUSINESS_DEFS[id];
      push({ label: door.name, x: door.x, z: door.z, category: 'companies', icon: '$', color: def.color, sublabel: `Firma · ${def.kindLabel}` });
    }
    for (const interior of this.interiors) {
      push({ label: interior.label, x: interior.x, z: interior.z, category: 'shops', icon: '▣', color: interior.color, sublabel: 'Gebäude' });
    }
    for (const house of this.safehouses) {
      push({ label: house.label, x: house.x, z: house.z, category: 'homes', icon: '⌂', color: house.color, sublabel: 'Wohnung' });
    }
    for (const garage of this.garages) {
      push({ label: garage.label, x: garage.x, z: garage.z, category: 'homes', icon: '⌂', color: garage.color, sublabel: 'Garage' });
    }
    for (const job of this.jobMarkers) {
      const isRace = job.label.startsWith('Rennen');
      const category = job.category ?? (isRace ? 'races' : 'jobs');
      push({
        label: job.label,
        x: job.x,
        z: job.z,
        category,
        icon: job.icon ?? (isRace ? '⚑' : '◆'),
        color: job.color,
        sublabel: job.sublabel ?? (isRace ? 'Rennen' : 'Job'),
      });
    }
    for (const entry of industrySearchEntries()) push(entry);
    for (const entry of countrysideSearchEntries()) push(entry);
    for (const marker of this.cityLifeMarkers) {
      push({ label: marker.label, x: marker.x, z: marker.z, category: 'collect', icon: '●', color: marker.color, sublabel: 'Sammeln / Event' });
    }
    for (const marker of this.leisureMarkers) {
      push({ label: marker.label, x: marker.x, z: marker.z, category: 'leisure', icon: '⚽', color: marker.color, sublabel: 'Freizeit' });
    }
    for (const marker of this.tournamentMarkers) {
      push({ label: marker.label, x: marker.x, z: marker.z, category: 'turniere', icon: '🏆', color: marker.color, sublabel: 'Turnier' });
    }
    this.packages.forEach((paket, index) => {
      push({ label: `Kiezpaket ${index + 1}`, x: paket.x, z: paket.z, category: 'collect', icon: '●', color: '#7dffb2', sublabel: 'Sammeln' });
    });
    for (const marker of this.christmasMarkers) {
      push({ label: marker.label, x: marker.x, z: marker.z, category: 'festivals', icon: '✦', color: marker.color, sublabel: 'Fest' });
    }
    for (const marker of this.gangMarkers) {
      push({ label: marker.label, x: marker.x, z: marker.z, category: 'gangs', icon: '⚔', color: marker.color, sublabel: 'Bande' });
    }
    for (const station of TRAIN_MAP_STATIONS) {
      const line = TRAIN_MAP_LINES.find((entry) => entry.id === station.lineId);
      push({
        label: `U-Bahn ${station.lineId} · ${station.name}`,
        x: station.x,
        z: station.z,
        category: 'poi',
        icon: 'U',
        color: line?.color ?? '#ffd24a',
        sublabel: `U-Bahn · ${line?.name ?? 'Linie'}`,
      });
    }
    return out;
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

  /** Sichtkegel der Polizei (Autos, Beamte, Heli) auf der Minimap. */
  setSightCones(cones: readonly MinimapSightCone[]): void {
    let key = '';
    for (let i = 0; i < cones.length; i += 1) {
      const c = cones[i]!;
      key += `${Math.round(c.x / 2)},${Math.round(c.z / 2)},${Math.round(c.heading * 10)},${Math.round(c.range)},${c.kind ?? ''};`;
    }
    if (key === this.sightKey) return;
    this.sightKey = key;
    this.sightCones = cones;
    this.dirty = true;
  }

  /** Zeichnet höchstens `maxFps`-mal pro Sekunde und nur bei Änderungen. */
  draw(nowMs: number, force = false): void {
    if (this.provider && !this.data) {
      const provided = this.provider();
      if (provided) {
        this.data = provided;
        this.prerender = null;
        this.dirty = true;
      }
    }
    if (!force && !this.dirty) return;
    if (!force && nowMs - this.lastDrawMs < this.minIntervalMs) return;
    this.lastDrawMs = nowMs;
    this.dirty = false;
    const ctx = this.ctx;
    if (!ctx) return;

    const size = this.size;
    const half = size / 2;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#0a1220';
    ctx.fillRect(0, 0, size, size);

    // Runde Ecke als Clip (wie ein echtes GTA-Minimap-Rad).
    ctx.save();
    this.roundRectPath(ctx, 0, 0, size, size, CORNER_RADIUS);
    ctx.clip();

    if (!this.data) {
      this.drawPlaceholder(ctx, size);
      ctx.restore();
      this.drawOverlay(ctx, size, null);
      ctx.restore();
      return;
    }

    const pre = this.ensurePrerender(this.data);
    const viewSpan = this.viewSpan;
    const scale = size / viewSpan;
    const centerX = this.fixedCenter ? this.fixedCenter.x : this.playerX;
    const centerZ = this.fixedCenter ? this.fixedCenter.z : this.playerZ;
    const sx = (x: number): number => half + (x - centerX) * scale;
    const sy = (z: number): number => half + (z - centerZ) * scale;

    if (pre) {
      const ppmX = pre.width / this.preSpanX;
      const ppmY = pre.height / this.preSpanZ;
      const srcW = viewSpan * ppmX;
      const srcH = viewSpan * ppmY;
      const srcX = (centerX - this.preMinX) * ppmX - srcW / 2;
      const srcY = (centerZ - this.preMinZ) * ppmY - srcH / 2;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(pre, srcX, srcY, srcW, srcH, 0, 0, size, size);
    }

    // U-Bahn-Linien und Stationen (U1 Ringlinie gelb, U2 Innenlinie cyan).
    ctx.save();
    this.roundRectPath(ctx, 0, 0, size, size, CORNER_RADIUS);
    ctx.clip();
    for (const line of TRAIN_MAP_LINES) {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx(line.points[0]!.x), sy(line.points[0]!.z));
      for (let i = 1; i < line.points.length; i += 1) {
        ctx.lineTo(sx(line.points[i]!.x), sy(line.points[i]!.z));
      }
      ctx.lineWidth = Math.max(4.4, size * 0.026);
      ctx.strokeStyle = 'rgba(4, 9, 18, 0.85)';
      ctx.stroke();
      ctx.lineWidth = Math.max(2.2, size * 0.013);
      ctx.strokeStyle = line.color;
      ctx.stroke();
    }
    for (const line of TRAIN_MAP_LINES) {
      for (const station of line.stations) {
        const stX = sx(station.x);
        const stY = sy(station.z);
        if (stX < -6 || stY < -6 || stX > size + 6 || stY > size + 6) continue;
        const r = Math.max(2.8, size * 0.012);
        ctx.beginPath();
        ctx.arc(stX, stY, r + 1.4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(4, 9, 18, 0.95)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(stX, stY, r, 0, Math.PI * 2);
        ctx.fillStyle = '#f4f8ff';
        ctx.fill();
        ctx.lineWidth = Math.max(1.4, r * 0.5);
        ctx.strokeStyle = line.color;
        ctx.stroke();
        if (scale > 0.105 && stX > 8 && stY > 8 && stX < size - 8 && stY < size - 8) {
          const label = station.name;
          ctx.font = '700 8px "Segoe UI", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = 'rgba(4, 9, 18, 0.95)';
          ctx.strokeText(label, stX, stY - r - 2);
          ctx.fillStyle = line.color;
          ctx.fillText(label, stX, stY - r - 2);
        }
      }
    }
    ctx.restore();

    // Route: dunkles Casing + helle Linie, danach Pfeilspitzen-Richtung.
    if (this.route) {
      ctx.save();
      this.roundRectPath(ctx, 0, 0, size, size, CORNER_RADIUS);
      ctx.clip();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx(this.route[0]!.x), sy(this.route[0]!.z));
      for (let i = 1; i < this.route.length; i += 1) {
        ctx.lineTo(sx(this.route[i]!.x), sy(this.route[i]!.z));
      }
      ctx.lineWidth = Math.max(5, size * 0.032);
      ctx.strokeStyle = 'rgba(3, 10, 22, 0.9)';
      ctx.stroke();
      ctx.lineWidth = Math.max(2.8, size * 0.018);
      ctx.strokeStyle = '#4be3ff';
      ctx.stroke();
      ctx.restore();
    }

    // Banden & Reviere: dezente farbige Zonen (Fläche + gestrichelter Rand).
    if (this.filters.gangs && this.gangTerritories.length > 0) {
      ctx.save();
      this.roundRectPath(ctx, 0, 0, size, size, CORNER_RADIUS);
      ctx.clip();
      for (const territory of this.gangTerritories) {
        const tx = sx(territory.x);
        const ty = sy(territory.z);
        const tr = Math.max(3, territory.radius * scale);
        if (tx + tr < 0 || ty + tr < 0 || tx - tr > size || ty - tr > size) continue;
        ctx.beginPath();
        ctx.arc(tx, ty, tr, 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(territory.color, 0.17);
        ctx.fill();
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = hexAlpha(territory.color, 0.62);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // POIs (dezent)
    if (this.data.pois) {
      const poiColors = this.data.colors?.poi;
      for (const poi of this.data.pois) {
        if (poi.kind === 'police' && !this.filters.police) continue;
        const px = sx(poi.x);
        const py = sy(poi.z);
        if (px < 4 || py < 4 || px > size - 4 || py > size - 4) continue;
        ctx.beginPath();
        ctx.arc(px, py, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = (poi.kind && poiColors?.[poi.kind]) || '#ffffff';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(4, 8, 16, 0.9)';
        ctx.stroke();
      }
    }

    // Läden (orange/violett/pink, mit hellem Kern)
    for (const shop of this.filters.shops ? this.shops : []) {
      const px = sx(shop.x);
      const py = sy(shop.z);
      if (px < 5 || py < 5 || px > size - 5 || py > size - 5) continue;
      this.drawDot(ctx, px, py, 3.8, shop.color);
      ctx.beginPath();
      ctx.arc(px, py, 1.3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fill();
    }

    // Begehbare Gebäude: kleines Schild mit Kurzname an der Tür.
    for (const interior of this.filters.shops ? this.interiors : []) {
      const px = sx(interior.x);
      const py = sy(interior.z);
      if (px < 12 || py < 8 || px > size - 12 || py > size - 8) continue;
      ctx.font = '700 8px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const textW = Math.max(14, ctx.measureText(interior.label).width + 8);
      const x0 = Math.round(px - textW / 2);
      const y0 = Math.round(py - 13);
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(x0, y0, textW, 11, 2.5);
      else ctx.rect(x0, y0, textW, 11);
      ctx.fillStyle = 'rgba(6, 10, 20, 0.9)';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = interior.color;
      ctx.stroke();
      ctx.fillStyle = '#f2f7ff';
      ctx.fillText(interior.label, px, y0 + 5.8);
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = interior.color;
      ctx.fill();
    }

    // Firmen (v7.0): kleines Kassenschild in Betriebsfarbe.
    if (this.filters.companies) {
      for (const id of BUSINESS_ORDER) {
        const door = businessDoor(id);
        const def = BUSINESS_DEFS[id];
        const px = sx(door.x);
        const py = sy(door.z);
        if (px < 9 || py < 9 || px > size - 9 || py > size - 9) continue;
        this.drawDiamond(ctx, px, py, 4.6, def.color, 'rgba(4, 12, 8, 0.95)', 1.6);
        ctx.font = '800 7px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#06140c';
        ctx.fillText('$', px, py + 0.5);
      }
    }

    // Eigene Wohnungen: Haus-Icon (Dach + Körper + Tür), letzte Wohnung größer mit hellem Rand.
    for (const house of this.filters.homes ? this.safehouses : []) {
      const px = sx(house.x);
      const py = sy(house.z);
      if (px < 12 || py < 14 || px > size - 12 || py > size - 8) continue;
      const s = house.last ? 1.25 : 1.0;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.moveTo(-8, -2);
      ctx.lineTo(0, -9);
      ctx.lineTo(8, -2);
      ctx.closePath();
      ctx.fillStyle = house.color;
      ctx.fill();
      ctx.fillStyle = house.color;
      ctx.fillRect(-6, -2, 12, 8);
      ctx.fillStyle = 'rgba(6, 10, 20, 0.95)';
      ctx.fillRect(-2, 1, 4, 5);
      ctx.lineWidth = house.last ? 2 : 1.4;
      ctx.strokeStyle = house.last ? '#ffffff' : 'rgba(4, 8, 16, 0.95)';
      ctx.beginPath();
      ctx.moveTo(-8.5, -2);
      ctx.lineTo(0, -9.5);
      ctx.lineTo(8.5, -2);
      ctx.lineTo(6.5, -2);
      ctx.lineTo(6.5, 6.5);
      ctx.lineTo(-6.5, 6.5);
      ctx.lineTo(-6.5, -2);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Garagen: kleines Garagentor-Icon (Rechteck mit Lamellen)
    for (const garage of this.filters.homes ? this.garages : []) {
      const px = sx(garage.x);
      const py = sy(garage.z);
      if (px < 12 || py < 12 || px > size - 12 || py > size - 12) continue;
      ctx.save();
      ctx.translate(px, py);
      ctx.fillStyle = garage.color;
      ctx.fillRect(-8, -7, 16, 13);
      ctx.fillStyle = 'rgba(6, 10, 20, 0.95)';
      ctx.fillRect(-5.5, -1, 11, 5.5);
      ctx.strokeStyle = garage.color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-2.5, -0.5);
      ctx.lineTo(2.5, -0.5);
      ctx.moveTo(-2.5, 1.4);
      ctx.lineTo(2.5, 1.4);
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(4, 8, 16, 0.95)';
      ctx.strokeRect(-8.8, -7.8, 17.6, 14.6);
      ctx.restore();
    }

    // Manueller Wegpunkt: cyanfarbener Pin mit Fähnchen
    if (this.waypointActive) {
      const wx = sx(this.waypointX);
      const wy = sy(this.waypointZ);
      if (wx >= 6 && wy >= 6 && wx <= size - 6 && wy <= size - 6) {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-6, -11);
        ctx.arc(0, -14, 6.2, Math.PI * 0.82, Math.PI * 0.18, false);
        ctx.closePath();
        ctx.fillStyle = '#4be3ff';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = 'rgba(4, 8, 16, 0.95)';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -14, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = '#04121c';
        ctx.fill();
        ctx.restore();
      }
    }

    // Taxistand (türkis, Raute)
    if (this.taxiStand) {
      const px = sx(this.taxiStand.x);
      const py = sy(this.taxiStand.z);
      if (px >= 6 && py >= 6 && px <= size - 6 && py <= size - 6) {
        this.drawDiamond(ctx, px, py, 4.2, this.taxiStand.color, 'rgba(4, 8, 16, 0.95)', 1.4);
      }
    }

    // Kiezpakete nur in der Nähe (60 m), grün
    const rangeSq = PACKAGE_RANGE * PACKAGE_RANGE;
    for (let i = 0; i < this.packages.length; i += 1) {
      if (!this.filters.collect) break;
      const paket = this.packages[i]!;
      const dx = paket.x - this.playerX;
      const dz = paket.z - this.playerZ;
      // In der großen Karte (weiter Ausschnitt) sind alle Pakete sichtbar.
      if (this.viewSpan <= 400 && dx * dx + dz * dz > rangeSq) continue;
      const px = sx(paket.x);
      const py = sy(paket.z);
      if (px < 4 || py < 4 || px > size - 4 || py > size - 4) continue;
      ctx.beginPath();
      ctx.arc(px, py, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = '#7dffb2';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(4, 20, 10, 0.9)';
      ctx.stroke();
    }

    // Job-Startorte (Nebenjobs, Rennen, Heist): kleine farbige Rauten
    for (const job of this.jobMarkers) {
      const race = job.label.startsWith('Rennen');
      const visible = job.category ? this.filters[job.category] !== false : race ? this.filters.races : this.filters.jobs;
      if (!visible) continue;
      const px = sx(job.x);
      const py = sy(job.z);
      if (px < 5 || py < 5 || px > size - 5 || py > size - 5) continue;
      const shape = race ? 'triangle' : job.category === 'industrie' ? 'hex' : job.category === 'umland' ? 'mountain' : 'square';
      this.drawMarker(ctx, px, py, 3.4, shape, job.color, 'rgba(4, 8, 16, 0.95)', 1.3);
    }

    // Aktives Job-Ziel (eigene Farbe, geklemmt am Rand)
    if (this.jobTargetActive) {
      const margin = 10;
      const jx = Math.max(margin, Math.min(size - margin, sx(this.jobTargetX)));
      const jy = Math.max(margin, Math.min(size - margin, sy(this.jobTargetZ)));
      this.drawMarker(ctx, jx, jy, 5.4, 'triangle', this.jobTargetColor, 'rgba(4, 16, 10, 0.92)', 2.2);
    }

    // Banden & Reviere: Treffpunkte (Flaggen) und aktives Ziel.
    for (const marker of this.filters.gangs ? this.gangMarkers : []) {
      const px = sx(marker.x);
      const py = sy(marker.z);
      if (px < 6 || py < 6 || px > size - 6 || py > size - 6) continue;
      this.drawMarker(ctx, px, py, 4.2, 'diamond', marker.color, 'rgba(8, 6, 4, 0.95)', 1.6);
    }
    if (this.gangTargetActive && this.filters.gangs) {
      const margin = 10;
      const gx = Math.max(margin, Math.min(size - margin, sx(this.gangTargetX)));
      const gy = Math.max(margin, Math.min(size - margin, sy(this.gangTargetZ)));
      this.drawMarker(ctx, gx, gy, 5.8, 'diamond', this.gangTargetColor, 'rgba(16, 8, 2, 0.92)', 2.4);
    }

    // Freizeit-Orte (v7.9): Angeln, Bolzplatz, Schwimmbad/See, Kneipe.
    for (const marker of this.filters.leisure ? this.leisureMarkers : []) {
      const px = sx(marker.x);
      const py = sy(marker.z);
      if (px < 6 || py < 6 || px > size - 6 || py > size - 6) continue;
      this.drawMarker(ctx, px, py, 4.0, 'circle', marker.color, 'rgba(10, 6, 20, 0.95)', 1.6);
    }

    // Turniere (v9.6): Renn-Meisterschaft, Schießstand, Angel-Turnier, Festwertung.
    for (const marker of this.filters.turniere ? this.tournamentMarkers : []) {
      const px = sx(marker.x);
      const py = sy(marker.z);
      if (px < 6 || py < 6 || px > size - 6 || py > size - 6) continue;
      this.drawMarker(ctx, px, py, 4.4, 'pentagon', marker.color, 'rgba(18, 12, 4, 0.95)', 1.7);
    }

    // Stadtleben: Stunt-Rampen und Event-Orte (kleine Punkte)
    for (const marker of this.filters.collect ? this.cityLifeMarkers : []) {
      const px = sx(marker.x);
      const py = sy(marker.z);
      if (px < 5 || py < 5 || px > size - 5 || py > size - 5) continue;
      this.drawMarker(ctx, px, py, 3.0, 'cross', marker.color, 'rgba(4, 8, 16, 0.95)', 1.2);
    }

    // Aktives Stadtleben-Event (am Rand geklemmt)
    if (this.cityLifeTargetActive && this.filters.collect) {
      const margin = 10;
      const ex = Math.max(margin, Math.min(size - margin, sx(this.cityLifeTargetX)));
      const ey = Math.max(margin, Math.min(size - margin, sy(this.cityLifeTargetZ)));
      this.drawMarker(ctx, ex, ey, 5.6, 'cross', this.cityLifeTargetColor, 'rgba(16, 4, 4, 0.92)', 2.2);
    }

    // Weihnachten: Markt, Geschenke & Glöckchen (kleine Punkte)
    for (const marker of this.filters.festivals ? this.christmasMarkers : []) {
      const px = sx(marker.x);
      const py = sy(marker.z);
      if (px < 5 || py < 5 || px > size - 5 || py > size - 5) continue;
      this.drawMarker(ctx, px, py, 3.0, 'star', marker.color, 'rgba(4, 8, 16, 0.95)', 1.2);
    }

    // Aktives Weihnachtsziel (am Rand geklemmt)
    if (this.christmasTargetActive && this.filters.festivals) {
      const margin = 10;
      const wx = Math.max(margin, Math.min(size - margin, sx(this.christmasTargetX)));
      const wy = Math.max(margin, Math.min(size - margin, sy(this.christmasTargetZ)));
      this.drawMarker(ctx, wx, wy, 5.8, 'star', this.christmasTargetColor, 'rgba(16, 10, 4, 0.92)', 2.2);
    }

    // Taxi-Ziel (orange, eigener Diamant)
    if (this.taxiTargetActive) {
      let tx = sx(this.taxiTargetX);
      let ty = sy(this.taxiTargetZ);
      const margin = 10;
      const clamped = tx < margin || ty < margin || tx > size - margin || ty > size - margin;
      tx = Math.max(margin, Math.min(size - margin, tx));
      ty = Math.max(margin, Math.min(size - margin, ty));
      this.drawDiamond(ctx, tx, ty, clamped ? 4.0 : 5.0, clamped ? '#ff9f43' : '#ffb347', 'rgba(20, 10, 0, 0.92)', 2);
    }

    // Missionsziel (gelb)
    if (this.targetActive) {
      let tx = sx(this.targetX);
      let ty = sy(this.targetZ);
      const margin = 10;
      const clamped = tx < margin || ty < margin || tx > size - margin || ty > size - margin;
      tx = Math.max(margin, Math.min(size - margin, tx));
      ty = Math.max(margin, Math.min(size - margin, ty));
      this.drawDiamond(ctx, tx, ty, clamped ? 4.6 : 5.8, '#ffd23f', 'rgba(20, 12, 0, 0.92)', 2.2);
    }

    // Fahndungsbereich (Ring um den Spieler)
    const playerPx = this.fixedCenter ? sx(this.playerX) : half;
    const playerPy = this.fixedCenter ? sy(this.playerZ) : half;
    if (this.wantedLevel > 0 && this.filters.police) {
      const radius = Math.max(4, searchRadiusForLevel(this.wantedLevel) * scale);
      ctx.beginPath();
      ctx.arc(playerPx, playerPy, radius, 0, Math.PI * 2);
      ctx.fillStyle = this.wantedPursuit ? 'rgba(255, 70, 90, 0.10)' : 'rgba(255, 170, 60, 0.08)';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = this.wantedPursuit ? 'rgba(255, 90, 110, 0.8)' : 'rgba(255, 180, 70, 0.7)';
      ctx.setLineDash(DASH_PATTERN);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Sichtkegel der Polizei (nur bei aktiver Fahndung)
    if (this.wantedLevel > 0 && this.filters.police && this.sightCones.length > 0) {
      ctx.save();
      for (let i = 0; i < this.sightCones.length; i += 1) {
        const cone = this.sightCones[i]!;
        const cx = sx(cone.x);
        const cy = sy(cone.z);
        const radius = Math.max(6, cone.range * scale);
        // Weltrichtung (sin h, cos h) → Kartenwinkel atan2(cos h, sin h).
        const center = Math.atan2(Math.cos(cone.heading), Math.sin(cone.heading));
        const half = Math.max(0.15, Math.min(Math.PI, cone.halfAngle));
        const isHeli = cone.kind === 'heli';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, center - half, center + half);
        ctx.closePath();
        ctx.fillStyle = isHeli ? 'rgba(170, 225, 255, 0.12)' : 'rgba(255, 70, 90, 0.14)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = isHeli ? 'rgba(190, 235, 255, 0.5)' : 'rgba(255, 110, 130, 0.5)';
        ctx.stroke();
      }
      ctx.restore();
    }

    // Multiplayer: andere Spieler als farbige Punkte mit Namen (Crew-Farbe).
    for (const marker of this.multiplayerMarkers) {
      const mx = sx(marker.x);
      const my = sy(marker.z);
      if (mx < -8 || my < -8 || mx > size + 8 || my > size + 8) continue;
      ctx.beginPath();
      ctx.arc(mx, my, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = marker.color;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = 'rgba(4, 8, 16, 0.95)';
      ctx.stroke();
      if (size >= 220 && marker.label) {
        ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(4, 8, 16, 0.95)';
        ctx.strokeText(marker.label, mx, my - 7);
        ctx.fillStyle = '#f2f7ff';
        ctx.fillText(marker.label, mx, my - 7);
      }
    }

    // Spieler: Auto-Symbol im Fahrzeug, sonst Pfeil mit Blickrichtung
    if (this.inVehicle) this.drawVehicleIcon(ctx, playerPx, playerPy);
    else this.drawPlayerArrow(ctx, playerPx, playerPy);

    ctx.restore();

    this.drawOverlay(ctx, size, this.data);
    ctx.restore();
  }

  dispose(): void {
    this.data = null;
    this.provider = null;
    this.prerender = null;
  }

  // ------------------------------------------------------------ Vorgerendertes Stadtbild

  private ensurePrerender(data: MinimapData): HTMLCanvasElement | null {
    if (this.prerender) return this.prerender;
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = PRERENDER_SIZE;
    canvas.height = PRERENDER_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const world = data.world;
    const minX = world?.minX ?? -800;
    const minZ = world?.minZ ?? -800;
    const maxX = world?.maxX ?? 800;
    const maxZ = world?.maxZ ?? 800;
    this.preMinX = minX;
    this.preMinZ = minZ;
    this.preSpanX = Math.max(1, maxX - minX);
    this.preSpanZ = Math.max(1, maxZ - minZ);
    const px = (x: number): number => ((x - minX) / this.preSpanX) * canvas.width;
    const pz = (z: number): number => ((z - minZ) / this.preSpanZ) * canvas.height;
    const sx = canvas.width / this.preSpanX;
    const sz = canvas.height / this.preSpanZ;

    // Hintergrund
    ctx.fillStyle = data.colors?.background ?? '#0a1220';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Distrikte (Flächenfarbe, danach leicht abdunkeln für klaren dunklen Look)
    for (const district of data.districts) {
      ctx.fillStyle = district.fill;
      ctx.fillRect(px(district.x0), pz(district.z0), (district.x1 - district.x0) * sx, (district.z1 - district.z0) * sz);
    }
    ctx.fillStyle = 'rgba(8, 14, 26, 0.42)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grünflächen / Parks / Plätze
    if (data.areas) {
      for (const area of data.areas) {
        const ax = px(area.x0);
        const az = pz(area.z0);
        const aw = (area.x1 - area.x0) * sx;
        const ah = (area.z1 - area.z0) * sz;
        if (area.kind === 'plaza') ctx.fillStyle = '#5b6676';
        else if (area.kind === 'forest') ctx.fillStyle = '#24482f';
        else if (area.kind === 'field') ctx.fillStyle = '#8a8a3c';
        else if (area.kind === 'meadow') ctx.fillStyle = '#3c6e3e';
        else if (area.kind === 'beach') ctx.fillStyle = '#c9b27a';
        else if (area.kind === 'water') ctx.fillStyle = '#2a7fae';
        else if (area.kind === 'mountain') ctx.fillStyle = '#4a5548';
        else ctx.fillStyle = '#2f6b40';
        ctx.fillRect(ax, az, aw, ah);
        if (area.kind === 'forest' || area.kind === 'park' || area.kind === 'beachPark') {
          // Dezente Baum-Punkte in Grünflächen
          ctx.fillStyle = 'rgba(120, 200, 130, 0.28)';
          const step = 14;
          for (let gx = ax + 7; gx < ax + aw - 4; gx += step) {
            for (let gz = az + 7; gz < az + ah - 4; gz += step) {
              ctx.beginPath();
              ctx.arc(gx, gz, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
    }

    // Wasserflächen der Landregion (Kiefernsee & Co.) als Ellipsen
    if (data.waterBodies) {
      for (const body of data.waterBodies) {
        ctx.beginPath();
        ctx.ellipse(px(body.x), pz(body.z), body.rx * sx, body.rz * sz, 0, 0, Math.PI * 2);
        ctx.fillStyle = body.color ?? '#2a7fae';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#8fe6ff';
        ctx.stroke();
      }
    }

    // Strand (Sandfarbe) + nasser Streifen
    const water = data.water;
    if (water?.beach) {
      const b = water.beach;
      ctx.fillStyle = b.color;
      ctx.fillRect(px(b.x0), pz(b.z0), (b.x1 - b.x0) * sx, (b.z1 - b.z0) * sz);
      ctx.fillStyle = 'rgba(150, 120, 70, 0.35)';
      const wetH = 8 * sz;
      ctx.fillRect(px(b.x0), pz(b.z1) - wetH, (b.x1 - b.x0) * sx, wetH);
    }

    // Wasser mit heller Kante und Wellenlinien
    if (water) {
      const wx = px(water.x0);
      const wz = pz(water.z0);
      const ww = (water.x1 - water.x0) * sx;
      const wh = (water.z1 - water.z0) * sz;
      const grad = ctx.createLinearGradient(0, wz, 0, wz + wh);
      grad.addColorStop(0, '#2a7fae');
      grad.addColorStop(0.25, '#1c628f');
      grad.addColorStop(1, '#123f63');
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wz, ww, wh);
      // Wellenlinien
      ctx.strokeStyle = 'rgba(160, 225, 255, 0.10)';
      ctx.lineWidth = 2;
      for (let i = 1; i <= 5; i += 1) {
        const y = wz + (wh * i) / 6;
        ctx.beginPath();
        ctx.moveTo(wx, y);
        for (let x = wx; x <= wx + ww; x += 40) {
          ctx.lineTo(x + 20, y - 4);
          ctx.lineTo(x + 40, y);
        }
        ctx.stroke();
      }
      // Helle Wasserlinie
      ctx.strokeStyle = '#8fe6ff';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(wx, wz);
      ctx.lineTo(wx + ww, wz);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(wx, wz + 4);
      ctx.lineTo(wx + ww, wz + 4);
      ctx.stroke();
    }

    // Stege
    if (data.piers) {
      ctx.fillStyle = '#9a8468';
      for (const pier of data.piers) {
        ctx.fillRect(px(pier.x - pier.halfWidth), pz(pier.z0), pier.halfWidth * 2 * sx, (pier.z1 - pier.z0) * sz);
      }
    }

    // Gebäude-Blöcke (dezent, nach Typ leicht unterschiedlich)
    if (data.buildings) {
      for (const b of data.buildings) {
        const kind = b.kind ?? '';
        if (kind === 'container') ctx.fillStyle = 'rgba(170, 105, 80, 0.75)';
        else if (kind.startsWith('skyscraper')) ctx.fillStyle = 'rgba(96, 140, 196, 0.85)';
        else if (kind.startsWith('house')) ctx.fillStyle = 'rgba(92, 112, 92, 0.8)';
        else if (kind.startsWith('industrial') || kind === 'tank' || kind === 'chimney' || kind === 'water-tower') {
          ctx.fillStyle = 'rgba(118, 126, 136, 0.8)';
        } else ctx.fillStyle = 'rgba(80, 104, 134, 0.82)';
        ctx.fillRect(px(b.x - b.w / 2), pz(b.z - b.d / 2), Math.max(1.5, b.w * sx), Math.max(1.5, b.d * sz));
      }
    }

    // Straßen: erst dunkles Casing, dann Hierarchie (Sammelstraßen → Hauptstraßen → Ring)
    const roads = data.roads;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const trace = (road: MinimapRoad, extra: number): void => {
      const style = ROAD_STYLE[road.style ?? road.kind ?? ''] ?? ROAD_STYLE.collector!;
      ctx.lineWidth = style.width + extra;
      ctx.save();
      if (road.style === 'tunnel') ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.moveTo(px(road.x0), pz(road.z0));
      ctx.lineTo(px(road.x1), pz(road.z1));
      ctx.stroke();
      ctx.restore();
    };
    ctx.strokeStyle = 'rgba(4, 8, 16, 0.9)';
    for (const road of roads) trace(road, 2.6);
    const order: Array<[string, string]> = [
      ['track', ROAD_STYLE.track!.color],
      ['rural', ROAD_STYLE.rural!.color],
      ['collector', ROAD_STYLE.collector!.color],
      ['arterial', ROAD_STYLE.arterial!.color],
      ['ring', ROAD_STYLE.ring!.color],
    ];
    for (const [kind, color] of order) {
      ctx.strokeStyle = color;
      for (const road of roads) {
        if (road.style || (road.kind ?? 'collector') !== kind) continue;
        trace(road, 0);
      }
    }
    // Berggebiet: Bergstraße gelb-orange, Tunnel gestrichelt hervorgehoben.
    for (const [style, color] of [
      ['mountain', ROAD_STYLE.mountain!.color],
      ['tunnel', ROAD_STYLE.tunnel!.color],
    ] as const) {
      ctx.strokeStyle = color;
      for (const road of roads) {
        if (road.style === style) trace(road, 0);
      }
    }

    // Wahrzeichen (kleine Symbole)
    if (data.landmarks) {
      for (const lm of data.landmarks) {
        const lx = px(lm.x);
        const lz = pz(lm.z);
        ctx.beginPath();
        ctx.arc(lx, lz, 4, 0, Math.PI * 2);
        ctx.fillStyle = lm.kind === 'crane' ? '#ff9a4d' : lm.kind === 'lighthouse' ? '#ff6a6a' : lm.kind === 'ferris' ? '#ff6fd0' : lm.kind === 'church' ? '#d9c8a3' : lm.kind === 'viewpoint' ? '#4be3ff' : lm.kind === 'hut' ? '#d9a066' : '#ffe08a';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(6, 10, 20, 0.9)';
        ctx.stroke();
      }
    }

    // Distriktnamen
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 30px "Segoe UI", system-ui, sans-serif';
    for (const district of data.districts) {
      const cx = px((district.x0 + district.x1) / 2);
      const cz = pz((district.z0 + district.z1) / 2);
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(4, 8, 16, 0.55)';
      ctx.strokeText(district.name.toUpperCase(), cx, cz);
      ctx.fillStyle = `rgba(234, 242, 255, ${DISTRICT_LABEL_ALPHA})`;
      ctx.fillText(district.name.toUpperCase(), cx, cz);
    }

    this.prerender = canvas;
    return canvas;
  }

  // ------------------------------------------------------------ Zeichnen (dynamisch)

  private roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.arcTo(x + w, y, x + w, y + radius, radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
    ctx.lineTo(x + radius, y + h);
    ctx.arcTo(x, y + h, x, y + h - radius, radius);
    ctx.lineTo(x, y + radius);
    ctx.arcTo(x, y, x + radius, y, radius);
    ctx.closePath();
  }

  private drawDot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(4, 8, 16, 0.95)';
    ctx.stroke();
  }

  private drawDiamond(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    half: number,
    fill: string,
    stroke: string,
    lineWidth: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x, y - half);
    ctx.lineTo(x + half, y);
    ctx.lineTo(x, y + half);
    ctx.lineTo(x - half, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }

  /**
   * Marker zeichnen: im Farbenblind-Modus nach Kategorie unterscheidbare Form
   * (Dreieck, Quadrat, Kreis, Kreuz, Stern, Raute), sonst wie bisher die Raute.
   */
  private drawMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    half: number,
    shape: 'diamond' | 'square' | 'triangle' | 'circle' | 'cross' | 'star' | 'hex' | 'pentagon' | 'mountain',
    fill: string,
    stroke: string,
    lineWidth: number,
  ): void {
    if (!this.colorblind) {
      this.drawDiamond(ctx, x, y, half, fill, stroke, lineWidth);
      return;
    }
    ctx.beginPath();
    if (shape === 'square') {
      ctx.rect(x - half, y - half, half * 2, half * 2);
    } else if (shape === 'triangle') {
      ctx.moveTo(x, y - half * 1.15);
      ctx.lineTo(x + half, y + half);
      ctx.lineTo(x - half, y + half);
      ctx.closePath();
    } else if (shape === 'circle') {
      ctx.arc(x, y, half, 0, Math.PI * 2);
    } else if (shape === 'cross') {
      const arm = half * 0.45;
      ctx.rect(x - arm, y - half, arm * 2, half * 2);
      ctx.rect(x - half, y - arm, half * 2, arm * 2);
    } else if (shape === 'star') {
      for (let i = 0; i < 10; i += 1) {
        const radius = i % 2 === 0 ? half * 1.15 : half * 0.5;
        const angle = (Math.PI / 5) * i - Math.PI / 2;
        const px = x + Math.cos(angle) * radius;
        const py = y + Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else if (shape === 'hex') {
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI / 3) * i - Math.PI / 2;
        const px = x + Math.cos(angle) * half * 1.1;
        const py = y + Math.sin(angle) * half * 1.1;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else if (shape === 'pentagon') {
      for (let i = 0; i < 5; i += 1) {
        const angle = (Math.PI * 2 / 5) * i - Math.PI / 2;
        const px = x + Math.cos(angle) * half * 1.15;
        const py = y + Math.sin(angle) * half * 1.15;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else if (shape === 'mountain') {
      // Berg-Silhouette (Umland): zwei Gipfel.
      ctx.moveTo(x - half * 1.2, y + half);
      ctx.lineTo(x - half * 0.45, y - half * 0.9);
      ctx.lineTo(x, y - half * 0.15);
      ctx.lineTo(x + half * 0.45, y - half * 1.15);
      ctx.lineTo(x + half * 1.2, y + half);
      ctx.closePath();
    } else {
      ctx.moveTo(x, y - half);
      ctx.lineTo(x + half, y);
      ctx.lineTo(x, y + half);
      ctx.lineTo(x - half, y);
      ctx.closePath();
    }
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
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

  private drawPlayerArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI - this.playerHeading);
    // Schatten
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(6.2, 6.8);
    ctx.lineTo(0, 3.2);
    ctx.lineTo(-6.2, 6.8);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fill();
    // Pfeil
    ctx.beginPath();
    ctx.moveTo(0, -9.2);
    ctx.lineTo(5.4, 5.6);
    ctx.lineTo(0, 2.4);
    ctx.lineTo(-5.4, 5.6);
    ctx.closePath();
    ctx.fillStyle = '#38d9ff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(3, 10, 22, 0.95)';
    ctx.stroke();
    // Helle Kante vorne
    ctx.beginPath();
    ctx.moveTo(0, -8.2);
    ctx.lineTo(0, 1.4);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.stroke();
    ctx.restore();
  }

  private drawVehicleIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI - this.playerHeading);
    // Schatten
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    this.roundRectPath(ctx, -4.6, -6.6, 9.2, 14.2, 3);
    ctx.fill();
    // Karosserie
    this.roundRectPath(ctx, -4.2, -7.2, 8.4, 14.4, 3);
    ctx.fillStyle = '#eaf6ff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(3, 10, 22, 0.95)';
    ctx.stroke();
    // Windschutzscheibe + Dach
    this.roundRectPath(ctx, -2.8, -4.4, 5.6, 4.2, 1.4);
    ctx.fillStyle = '#1b2c44';
    ctx.fill();
    this.roundRectPath(ctx, -2.8, 1.0, 5.6, 4.2, 1.4);
    ctx.fillStyle = '#38d9ff';
    ctx.fill();
    // Fahrtrichtung vorne (kleine Spitze)
    ctx.beginPath();
    ctx.moveTo(0, -9.4);
    ctx.lineTo(2.6, -6.6);
    ctx.lineTo(-2.6, -6.6);
    ctx.closePath();
    ctx.fillStyle = '#38d9ff';
    ctx.fill();
    ctx.restore();
  }

  private drawOverlay(ctx: CanvasRenderingContext2D, size: number, data: MinimapData | null): void {
    // Nordpfeil oben links
    const nx = 17;
    const ny = 17;
    ctx.beginPath();
    ctx.arc(nx, ny, 11, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8, 14, 26, 0.82)';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.5)';
    ctx.stroke();
    ctx.fillStyle = '#eaf2ff';
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
    ctx.beginPath();
    ctx.moveTo(nx, ny - 15.5);
    ctx.lineTo(nx - 3.4, ny - 10.5);
    ctx.lineTo(nx + 3.4, ny - 10.5);
    ctx.closePath();
    ctx.fillStyle = '#38d9ff';
    ctx.fill();

    // Distriktname unten mittig (nur wenn Daten vorhanden)
    if (data) {
      let label = '';
      for (const district of data.districts) {
        if (this.playerX >= district.x0 && this.playerX <= district.x1 && this.playerZ >= district.z0 && this.playerZ <= district.z1) {
          label = district.name;
          break;
        }
      }
      if (label !== this.lastDistrictLabel) this.lastDistrictLabel = label;
      if (label) {
        ctx.font = '700 9.5px "Segoe UI", system-ui, sans-serif';
        const textW = ctx.measureText(label).width;
        const pillW = textW + 14;
        const pillH = 16;
        const pillX = (size - pillW) / 2;
        const pillY = size - pillH - 6;
        this.roundRectPath(ctx, pillX, pillY, pillW, pillH, 8);
        ctx.fillStyle = 'rgba(6, 12, 24, 0.72)';
        ctx.fill();
        ctx.fillStyle = 'rgba(234, 242, 255, 0.92)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, size / 2, pillY + pillH / 2 + 0.5);
      }
    }

    // Dünne Rahmenlinie (rund)
    this.roundRectPath(ctx, 0.75, 0.75, size - 1.5, size - 1.5, CORNER_RADIUS - 0.75);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(140, 200, 255, 0.45)';
    ctx.stroke();
  }
}
