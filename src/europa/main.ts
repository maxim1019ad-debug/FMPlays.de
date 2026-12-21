// Europa-Krone v0.1: Startbildschirm und Europakarte (SVG) mit Zoom, Verschieben und Antippen.
import './styles.css';
import {
  CITY_HIT_RADIUS_PX,
  cityRadiusPx,
  hitTestCity,
  hitTestCountry,
  lonLatToWorld,
  worldBounds,
  type Point,
} from './lib/geo';
import {
  EUROPA_MAP,
  EUROPA_MAP_VIEW,
  citiesOfCountry,
  flagEmoji,
  formatPopulation,
  getCountry,
  type EuropaCity,
  type EuropaCountry,
} from './lib/mapData';
import {
  ZERO_INSETS,
  clampView,
  fitView,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type Insets,
  type Size,
  type ViewState,
} from './lib/view';
import {getFlag, hasFlagSvg} from './data/flags';
import {EUROPA_VERSION} from './version';

const SVG_NS = 'http://www.w3.org/2000/svg';

function $<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Element fehlt: #${id}`);
  return el as unknown as T;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
}

const mapView = EUROPA_MAP_VIEW;
const bounds = worldBounds(mapView);
const mapData = EUROPA_MAP;

const startSection = $<HTMLElement>('ek-start');
const mapSection = $<HTMLElement>('ek-map');
const stage = $<HTMLDivElement>('ek-stage');
const worldGroup = $<SVGGElement>('ek-world');
const citiesGroup = $<SVGGElement>('ek-cities');
const topbar = $<HTMLElement>('ek-topbar');
const hintBar = $<HTMLElement>('ek-hint');
const infoBar = $<HTMLElement>('ek-info');
const cityHint = $<HTMLDivElement>('ek-city-hint');

$('ek-start-version').textContent = EUROPA_VERSION;
document.querySelectorAll<HTMLElement>('[data-version]').forEach((el) => {
  el.textContent = EUROPA_VERSION;
});

// --- Karte aufbauen ---------------------------------------------------------
for (const neighbor of mapData.neighbors) {
  worldGroup.appendChild(svgEl('path', {d: neighbor.path, class: 'ek-neighbor'}));
}

const countryNodes = new Map<string, SVGPathElement>();
for (const country of mapData.countries) {
  const path = svgEl('path', {
    d: country.path,
    class: 'ek-country',
    fill: country.color,
    'data-country': country.id,
  });
  worldGroup.appendChild(path);
  countryNodes.set(country.id, path);
}

interface CityNode {
  city: EuropaCity;
  dot: SVGCircleElement;
  hit: SVGCircleElement;
}

const cityNodes: CityNode[] = [];
for (const city of mapData.cities) {
  const dot = svgEl('circle', {
    class: city.capital ? 'ek-city-dot ek-city-dot--capital' : 'ek-city-dot',
    'data-city': city.id,
    r: cityRadiusPx(city.pop).toFixed(2),
  });
  const hit = svgEl('circle', {
    class: 'ek-city-hit',
    'data-city': city.id,
    r: String(CITY_HIT_RADIUS_PX),
  });
  citiesGroup.appendChild(dot);
  citiesGroup.appendChild(hit);
  cityNodes.push({city, dot, hit});
}
const cityById = new Map(mapData.cities.map((c) => [c.id, c]));

// --- Zustand ----------------------------------------------------------------
let view: ViewState = {scale: 1, tx: 0, ty: 0};
let fitScale = 1;
let viewportSize: Size = {width: window.innerWidth, height: window.innerHeight};
let insets: Insets = ZERO_INSETS;
let userZoomed = false;
let selectedCityId: string | null = null;
const countryRingCache = new Map<string, Point[][]>();

function measureInsets(): Insets {
  // Auf sehr flachen Bildschirmen (Handy quer) ist die Hinweis-Leiste ausgeblendet.
  const hintShown = getComputedStyle(hintBar).display !== 'none';
  const topEdge = hintShown ? hintBar.getBoundingClientRect().bottom : topbar.getBoundingClientRect().bottom;
  const top = Math.ceil(topEdge) + 4;
  const bottom = Math.max(0, Math.ceil(viewportSize.height - infoBar.getBoundingClientRect().top)) + 6;
  return {top: Math.max(0, top), right: 8, bottom, left: 8};
}

function refreshSize(keepPosition: boolean): void {
  viewportSize = {width: stage.clientWidth || window.innerWidth, height: stage.clientHeight || window.innerHeight};
  insets = measureInsets();
  if (keepPosition && userZoomed) {
    view = clampView(view, viewportSize, bounds, insets);
  } else {
    view = fitView(viewportSize, bounds, insets);
    userZoomed = false;
  }
  fitScale = fitView(viewportSize, bounds, insets).scale;
  render();
}

function render(): void {
  const s = view.scale;
  worldGroup.setAttribute('transform', `matrix(${s.toFixed(5)} 0 0 ${s.toFixed(5)} ${view.tx.toFixed(2)} ${view.ty.toFixed(2)})`);
  for (const node of cityNodes) {
    const [wx, wy] = lonLatToWorld(node.city.lon, node.city.lat, mapView);
    const [sx, sy] = worldToScreen(view, wx, wy);
    const x = sx.toFixed(1);
    const y = sy.toFixed(1);
    node.dot.setAttribute('cx', x);
    node.dot.setAttribute('cy', y);
    node.dot.setAttribute('r', dotRadius(node.city).toFixed(2));
    node.hit.setAttribute('cx', x);
    node.hit.setAttribute('cy', y);
    node.dot.classList.toggle('is-selected', node.city.id === selectedCityId);
  }
  positionCityHint();
}

/** Punktgröße auf dem Bildschirm: wächst leicht mit dem Zoom, bleibt am Handy aber klein genug. */
function dotRadius(city: EuropaCity): number {
  const zoomFactor = Math.min(1.1, Math.max(0.62, Math.sqrt(view.scale / Math.max(0.001, fitScale))));
  return (cityRadiusPx(city.pop) + (city.capital ? 0.4 : 0)) * zoomFactor;
}

function positionCityHint(): void {
  if (!selectedCityId) {
    cityHint.hidden = true;
    return;
  }
  const city = cityById.get(selectedCityId);
  if (!city) {
    cityHint.hidden = true;
    return;
  }
  const [wx, wy] = lonLatToWorld(city.lon, city.lat, mapView);
  const [sx, sy] = worldToScreen(view, wx, wy);
  const w = viewportSize.width;
  const h = viewportSize.height;
  if (sx < -4 || sx > w + 4 || sy < -4 || sy > h + 4) {
    cityHint.hidden = true;
    return;
  }
  const r = dotRadius(city);
  const halfWidth = Math.min(120, w / 2 - 8);
  const left = Math.min(w - halfWidth, Math.max(halfWidth, sx));
  const top = Math.min(h - 12, Math.max(insets.top + 56, sy - r - 10));
  cityHint.style.left = `${left.toFixed(1)}px`;
  cityHint.style.top = `${top.toFixed(1)}px`;
  cityHint.hidden = false;
}

// --- Infos anzeigen ---------------------------------------------------------
function renderCountryInfo(country: EuropaCountry | null): void {
  infoBar.replaceChildren();
  if (!country) {
    const p = document.createElement('p');
    p.className = 'ek-info-empty';
    p.dataset.testid = 'ek-info-empty';
    p.textContent = 'Tippe auf ein Land oder eine Stadt, um mehr zu sehen.';
    infoBar.appendChild(p);
    return;
  }
  const card = document.createElement('div');
  card.className = 'ek-info-card';

  const flag = document.createElement('span');
  flag.className = 'ek-flag';
  flag.dataset.testid = 'ek-info-flag';
  flag.setAttribute('aria-hidden', 'true');
  // SVG-Flagge, wenn gebündelt; sonst Emoji (z. B. wenn das Laden fehlschlägt).
  const flagSrc = getFlag(country.id);
  if (hasFlagSvg(country.id) && flagSrc) {
    const img = document.createElement('img');
    img.className = 'ek-flag-img';
    img.alt = '';
    img.decoding = 'async';
    img.src = flagSrc;
    img.addEventListener('error', () => {
      flag.replaceChildren(flagEmoji(country.id));
    });
    flag.appendChild(img);
  } else {
    flag.textContent = flagEmoji(country.id);
  }

  const text = document.createElement('div');
  text.className = 'ek-info-text';

  const name = document.createElement('h2');
  name.className = 'ek-info-name';
  name.dataset.testid = 'ek-info-name';
  name.textContent = country.name;

  const stats = document.createElement('p');
  stats.className = 'ek-info-stats';
  const pop = document.createElement('span');
  pop.dataset.testid = 'ek-info-pop';
  pop.textContent = `Einwohner: ${formatPopulation(country.pop)}`;
  const cityCount = document.createElement('span');
  cityCount.dataset.testid = 'ek-info-cities';
  const count = citiesOfCountry(mapData, country.id).length;
  cityCount.textContent = `Städte: ${count}`;
  stats.append(pop, cityCount);
  text.append(name, stats);
  card.append(flag, text);
  infoBar.appendChild(card);
}

function renderCityHint(city: EuropaCity | null): void {
  cityHint.replaceChildren();
  if (!city) return;
  const country = getCountry(mapData, city.country);
  const title = document.createElement('strong');
  title.className = 'ek-city-hint-name';
  title.dataset.testid = 'ek-city-hint-name';
  title.textContent = city.name;
  const sub = document.createElement('span');
  sub.className = 'ek-city-hint-sub';
  sub.dataset.testid = 'ek-city-hint-pop';
  sub.textContent = `${formatPopulation(city.pop)} Einwohner${country ? ` · ${country.name}` : ''}`;
  cityHint.append(title, sub);
}

function selectCountry(id: string | null): void {
  for (const [code, node] of countryNodes) {
    node.classList.toggle('is-selected', code === id);
  }
  renderCountryInfo(getCountry(mapData, id) ?? null);
}

function selectCity(city: EuropaCity | null): void {
  selectedCityId = city ? city.id : null;
  renderCityHint(city);
  selectCountry(city ? city.country : null);
  render();
}

// --- Antippen ---------------------------------------------------------------
function handleTap(sx: number, sy: number): void {
  const [wx, wy] = screenToWorld(view, sx, sy);
  const city = hitTestCity(mapData.cities, wx, wy, view, mapView);
  if (city) {
    selectCity(city);
    return;
  }
  const country = hitTestCountry(mapData.countries, wx, wy, countryRingCache);
  if (country) {
    selectCity(null);
    selectCountry(country.id);
  } else {
    selectCity(null);
    selectCountry(null);
  }
}

// --- Gesten: Ziehen, Pinch-Zoom, Mausrad ------------------------------------
interface PointerInfo {
  x: number;
  y: number;
}

const pointers = new Map<number, PointerInfo>();
let moveDistance = 0;
const TAP_TOLERANCE_PX = 9;

function stagePoint(e: {clientX: number; clientY: number}): Point {
  const rect = stage.getBoundingClientRect();
  return [e.clientX - rect.left, e.clientY - rect.top];
}

function twoPointers(): [PointerInfo, PointerInfo] | null {
  if (pointers.size < 2) return null;
  const list = [...pointers.values()];
  return [list[0], list[1]];
}

function pinchMetrics(a: PointerInfo, b: PointerInfo): {dist: number; mid: Point} {
  return {
    dist: Math.hypot(a.x - b.x, a.y - b.y),
    mid: [(a.x + b.x) / 2, (a.y + b.y) / 2],
  };
}

stage.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const p = stagePoint(e);
  try {
    stage.setPointerCapture(e.pointerId);
  } catch {
    // Manche Browser (oder synthetische Events) erlauben kein Pointer-Capture; Ziehen klappt trotzdem.
  }
  pointers.set(e.pointerId, {x: p[0], y: p[1]});
  if (pointers.size === 1) {
    moveDistance = 0;
  } else if (pointers.size === 2) {
    moveDistance = Infinity; // Pinch ist kein Tippen
  }
});

stage.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const p = stagePoint(e);
  const pair = twoPointers();
  if (pair && pointers.size >= 2) {
    const other = pair[0] === prev ? pair[1] : pair[0];
    const before = pinchMetrics(prev, other);
    const after = pinchMetrics({x: p[0], y: p[1]}, other);
    pointers.set(e.pointerId, {x: p[0], y: p[1]});
    // Erst verschieben (Mittelpunkt), dann zoomen (Abstand).
    view = panBy(view, after.mid[0] - before.mid[0], after.mid[1] - before.mid[1], viewportSize, bounds, insets);
    if (before.dist > 0 && after.dist > 0) {
      view = zoomAt(view, after.dist / before.dist, after.mid[0], after.mid[1], viewportSize, bounds, insets);
    }
    userZoomed = true;
    render();
    return;
  }
  const dx = p[0] - prev.x;
  const dy = p[1] - prev.y;
  pointers.set(e.pointerId, {x: p[0], y: p[1]});
  if (pointers.size === 1) {
    moveDistance += Math.hypot(dx, dy);
    if (moveDistance > TAP_TOLERANCE_PX) {
      view = panBy(view, dx, dy, viewportSize, bounds, insets);
      userZoomed = true;
      render();
    }
  }
});

function endPointer(e: PointerEvent, allowTap: boolean): void {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  if (allowTap && e.type === 'pointerup' && pointers.size === 0 && moveDistance <= TAP_TOLERANCE_PX) {
    const [sx, sy] = stagePoint(e);
    handleTap(sx, sy);
  }
  if (pointers.size === 0) moveDistance = 0;
}

stage.addEventListener('pointerup', (e) => endPointer(e, true));
stage.addEventListener('pointercancel', (e) => endPointer(e, false));

stage.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const [sx, sy] = stagePoint(e);
    const delta = Math.max(-120, Math.min(120, e.deltaY));
    const factor = Math.exp(-delta * 0.0018);
    view = zoomAt(view, factor, sx, sy, viewportSize, bounds, insets);
    userZoomed = true;
    render();
  },
  {passive: false},
);

stage.addEventListener('dblclick', (e) => {
  e.preventDefault();
  const [sx, sy] = stagePoint(e);
  view = zoomAt(view, 1.8, sx, sy, viewportSize, bounds, insets);
  userZoomed = true;
  render();
});

// Tastatur: nur auf dem fokussierten SVG, falls vorhanden (Barrierefreiheit für Zoom-Knöpfe reicht).
// Pinch-Zoom im Browser verhindern, damit die Seite nicht selbst zoomt.
document.addEventListener('gesturestart', (e) => e.preventDefault());

// --- Buttons -----------------------------------------------------------------
function zoomByButton(factor: number): void {
  const cx = insets.left + (viewportSize.width - insets.left - insets.right) / 2;
  const cy = insets.top + (viewportSize.height - insets.top - insets.bottom) / 2;
  view = zoomAt(view, factor, cx, cy, viewportSize, bounds, insets);
  userZoomed = true;
  render();
}

function showMap(): void {
  startSection.hidden = true;
  mapSection.hidden = false;
  userZoomed = false;
  refreshSize(false);
}

function showStart(): void {
  mapSection.hidden = true;
  startSection.hidden = false;
  selectCity(null);
  selectCountry(null);
}

$('ek-start-btn').addEventListener('click', showMap);
$('ek-back-btn').addEventListener('click', showStart);
$('ek-zoom-in').addEventListener('click', () => zoomByButton(1.45));
$('ek-zoom-out').addEventListener('click', () => zoomByButton(1 / 1.45));
$('ek-zoom-reset').addEventListener('click', () => {
  userZoomed = false;
  view = fitView(viewportSize, bounds, insets);
  render();
});

window.addEventListener('resize', () => {
  if (mapSection.hidden) return;
  refreshSize(true);
});
window.addEventListener('orientationchange', () => {
  if (mapSection.hidden) return;
  window.setTimeout(() => refreshSize(true), 120);
});

// Startzustand
renderCountryInfo(null);
refreshSize(false);
