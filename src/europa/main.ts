// Europa-Krone v0.3: Startbildschirm, Länderauswahl, freie Karte und spielbare Partie
// auf der Europakarte (SVG) mit Zoom, Verschieben, Antippen, Kopfzeile, Stadtpanel und KI.
// Dazu die 3D-Laufansicht: dieselbe Karte als Laufwelt mit Figur, Städten und Stadtpanel.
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
  flagEmoji,
  formatPopulation,
  getCountry,
  type EuropaCity,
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
import {TICK_SECONDS, UNIT_DEFS} from './core/balance';
import {describeUnits} from './core/combat';
import {applyCommand, createGame, stepTick} from './core/state';
import type {CityState, Command, GameState, NationState, UnitType} from './core/types';
import {echteKiAbonnieren, echteKiAn, echteKiAktiv, echteKiTick} from './ki/steuerung';
import {HUMAN_PLAYER_ID, buildGameSetup} from './game/setup';
import {loadGame, saveGame, type StorageLike} from './game/storage';
import {
  buildNationColors,
  citySummary,
  cityUpgradeOffer,
  defenseUpgradeOffer,
  formatNumber,
  unitBuildOffers,
} from './game/uiModel';
import {baueStaedteAnzeige, laufweltLandId, startStadtFuerLaufwelt} from './game/laufweltModel';
import {starteLaufwelt, type Laufwelt} from './world/index';
import {erstelleStaedte3d, type Staedte3d} from './world/staedte3d';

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

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  testId?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (testId) node.dataset.testid = testId;
  return node;
}

function browserStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const mapView = EUROPA_MAP_VIEW;
const bounds = worldBounds(mapView);
const mapData = EUROPA_MAP;
const storage = browserStorage();

// --- DOM --------------------------------------------------------------------
const startSection = $<HTMLElement>('ek-start');
const selectSection = $<HTMLElement>('ek-select');
const selectList = $<HTMLDivElement>('ek-select-list');
const mapSection = $<HTMLElement>('ek-map');
const stage = $<HTMLDivElement>('ek-stage');
const walkHost = $<HTMLDivElement>('ek-walk');
const modeBtn = $<HTMLButtonElement>('ek-mode-btn');
const worldGroup = $<SVGGElement>('ek-world');
const citiesGroup = $<SVGGElement>('ek-cities');
const topbar = $<HTMLElement>('ek-topbar');
const hintBar = $<HTMLElement>('ek-hint');
const infoBar = $<HTMLElement>('ek-info');
const cityHint = $<HTMLDivElement>('ek-city-hint');
const hud = $<HTMLDivElement>('ek-hud');
const pauseBtn = $<HTMLButtonElement>('ek-pause-btn');
const brandSub = $<HTMLSpanElement>('ek-brand-sub');
const continueBtn = $<HTMLButtonElement>('ek-continue-btn');
const saveHint = $<HTMLParagraphElement>('ek-save-hint');
const resultOverlay = $<HTMLDivElement>('ek-result');
const resultKicker = $<HTMLParagraphElement>('ek-result-kicker');
const resultTitle = $<HTMLHeadingElement>('ek-result-title');
const resultText = $<HTMLParagraphElement>('ek-result-text');

// Anzeige und Schalter fuer die echte KI in der Kopfzeile.
const echteKiBtn = document.createElement('button');
echteKiBtn.type = 'button';
echteKiBtn.className = 'ek-chip ek-chip--ki';
echteKiBtn.dataset.testid = 'ek-echte-ki-btn';
echteKiBtn.style.cursor = 'pointer';
echteKiBtn.style.font = 'inherit';
const echteKiAnzeige = (): void => {
  const an = echteKiAktiv();
  echteKiBtn.textContent = `Echte KI: ${an ? 'an' : 'aus'}`;
  echteKiBtn.setAttribute('aria-pressed', an ? 'true' : 'false');
  echteKiBtn.setAttribute('aria-label', an ? 'Echte KI ausschalten' : 'Echte KI einschalten');
};
echteKiBtn.addEventListener('click', () => echteKiAn(!echteKiAktiv()));
echteKiAbonnieren(echteKiAnzeige);
echteKiAnzeige();
hud.appendChild(echteKiBtn);

document.querySelectorAll<HTMLElement>('[data-version]').forEach((node) => {
  node.textContent = EUROPA_VERSION;
});

// --- Karte aufbauen ---------------------------------------------------------
for (const neighbor of mapData.neighbors) {
  worldGroup.appendChild(svgEl('path', {d: neighbor.path, class: 'ek-neighbor'}));
}

const countryNodes = new Map<string, SVGPathElement>();
const mapCountryColor = new Map<string, string>();
for (const country of mapData.countries) {
  const path = svgEl('path', {
    d: country.path,
    class: 'ek-country',
    fill: country.color,
    'data-country': country.id,
  });
  worldGroup.appendChild(path);
  countryNodes.set(country.id, path);
  mapCountryColor.set(country.id, country.color);
}

interface CityNode {
  city: EuropaCity;
  dot: SVGCircleElement;
  hit: SVGCircleElement;
  level: SVGTextElement;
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
  const level = svgEl('text', {class: 'ek-city-level', 'data-city': city.id, 'text-anchor': 'start'});
  citiesGroup.append(dot, level, hit);
  cityNodes.push({city, dot, hit, level});
}
const cityById = new Map(mapData.cities.map((c) => [c.id, c]));
const capitalCityByCountry = new Map<string, string>();
for (const country of mapData.countries) {
  const capital = mapData.cities.find((c) => c.country === country.id && c.capital) ?? mapData.cities.find((c) => c.country === country.id);
  if (capital) capitalCityByCountry.set(country.id, capital.id);
}

// --- Zustand ----------------------------------------------------------------
type Mode = 'start' | 'select' | 'view' | 'game';
let mode: Mode = 'start';
let state: GameState | null = null;
let savedGame: GameState | null = null;
let humanNationId: string | null = null;
let nationColors: Record<string, string> = {};
let paused = false;
let panelMessage: {text: string; ok: boolean} | null = null;
let view: ViewState = {scale: 1, tx: 0, ty: 0};
let fitScale = 1;
let viewportSize: Size = {width: window.innerWidth, height: window.innerHeight};
let insets: Insets = ZERO_INSETS;
let userZoomed = false;
let selectedCityId: string | null = null;
/** Im Ansichtsmodus: angetipptes Land; im Spiel: Ursprungsland der gewählten Stadt. */
let highlightedCountry: string | null = null;
/** 3D-Laufansicht aktiv (gilt für Spiel und freie Karte). */
let walkMode = false;
interface WalkSession {
  laufwelt: Laufwelt;
  staedte: Staedte3d;
  tapAufraeumen: () => void;
}
let walkSession: WalkSession | null = null;
const countryRingCache = new Map<string, Point[][]>();

function playerNation(): NationState | null {
  if (!state || !humanNationId) return null;
  return state.nations[humanNationId] ?? null;
}

function measureInsets(): Insets {
  // Die Hinweis-Leiste ist im Spiel und auf flachen Bildschirmen (Handy quer) ausgeblendet.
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

function zoomFactor(): number {
  return Math.min(1.25, Math.max(0.62, Math.sqrt(view.scale / Math.max(0.001, fitScale))));
}

/** Punktgröße auf dem Bildschirm (Ansichtsmodus): wächst leicht mit dem Zoom. */
function dotRadius(city: EuropaCity): number {
  return (cityRadiusPx(city.pop) + (city.capital ? 0.4 : 0)) * zoomFactor();
}

/** Punktgröße im Spiel: größere Städte (höhere Stufe) bekommen größere Punkte. */
function gameDotRadius(city: EuropaCity, cityState: CityState): number {
  return (1.9 + 0.62 * cityState.level + (city.capital ? 0.7 : 0)) * zoomFactor();
}

// --- Karte zeichnen ---------------------------------------------------------
function colorCountries(): void {
  const gameState = mode === 'game' ? state : null;
  for (const [code, node] of countryNodes) {
    if (gameState) {
      const capitalId = capitalCityByCountry.get(code);
      const owner = capitalId ? gameState.cities[capitalId]?.ownerId : null;
      node.setAttribute('fill', owner ? nationColors[owner] ?? '#33405c' : '#33405c');
      node.classList.toggle('ek-country--dead', !owner);
    } else {
      node.setAttribute('fill', mapCountryColor.get(code) ?? '#44506a');
      node.classList.remove('ek-country--dead');
    }
    node.classList.toggle('is-selected', code === highlightedCountry);
  }
}

function render(): void {
  const s = view.scale;
  worldGroup.setAttribute('transform', `matrix(${s.toFixed(5)} 0 0 ${s.toFixed(5)} ${view.tx.toFixed(2)} ${view.ty.toFixed(2)})`);
  const zoomRatio = s / Math.max(0.001, fitScale);
  const gameState = mode === 'game' ? state : null;
  const showAllLevels = Boolean(gameState) && (zoomRatio >= 1.4 || fitScale >= 9);

  for (const node of cityNodes) {
    const [wx, wy] = lonLatToWorld(node.city.lon, node.city.lat, mapView);
    const [sx, sy] = worldToScreen(view, wx, wy);
    const x = sx.toFixed(1);
    const y = sy.toFixed(1);
    const cityState = gameState ? gameState.cities[node.city.id] : undefined;

    let radius: number;
    let showLevel = false;
    if (cityState) {
      radius = gameDotRadius(node.city, cityState);
      node.dot.setAttribute('fill', nationColors[cityState.ownerId] ?? '#f8fafc');
      node.dot.classList.add('ek-city-dot--game');
      node.dot.classList.toggle('ek-city-dot--own', cityState.ownerId === humanNationId);
      node.level.textContent = String(cityState.level);
      showLevel = node.city.id === selectedCityId || showAllLevels || (cityState.ownerId === humanNationId && zoomRatio >= 0.95);
      node.level.setAttribute('x', (sx + radius + 1.5).toFixed(1));
      node.level.setAttribute('y', (sy + 3).toFixed(1));
    } else {
      radius = dotRadius(node.city);
      node.dot.removeAttribute('fill');
      node.dot.classList.remove('ek-city-dot--game', 'ek-city-dot--own');
      showLevel = false;
    }
    node.dot.classList.toggle('ek-city-dot--capital', !cityState && node.city.capital);
    if (showLevel) node.level.classList.add('is-visible');
    else node.level.classList.remove('is-visible');
    node.dot.classList.toggle('is-selected', node.city.id === selectedCityId);

    node.dot.setAttribute('cx', x);
    node.dot.setAttribute('cy', y);
    node.dot.setAttribute('r', radius.toFixed(2));
    node.hit.setAttribute('cx', x);
    node.hit.setAttribute('cy', y);
  }
  positionCityHint();
}

function positionCityHint(): void {
  if (walkMode || !selectedCityId) {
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
  const cityState = mode === 'game' ? state?.cities[city.id] : undefined;
  const r = cityState ? gameDotRadius(city, cityState) : dotRadius(city);
  const halfWidth = Math.min(130, w / 2 - 8);
  const left = Math.min(w - halfWidth, Math.max(halfWidth, sx));
  const top = Math.min(h - 12, Math.max(insets.top + 56, sy - r - 10));
  cityHint.style.left = `${left.toFixed(1)}px`;
  cityHint.style.top = `${top.toFixed(1)}px`;
  cityHint.hidden = false;
}

// --- Flaggen -----------------------------------------------------------------
function createFlag(countryCodeUpper: string): HTMLSpanElement {
  const flag = el('span', 'ek-flag');
  flag.dataset.testid = 'ek-info-flag';
  flag.setAttribute('aria-hidden', 'true');
  const code = countryCodeUpper.toLowerCase();
  const flagSrc = getFlag(code);
  if (hasFlagSvg(code) && flagSrc) {
    const img = document.createElement('img');
    img.className = 'ek-flag-img';
    img.alt = '';
    img.decoding = 'async';
    img.src = flagSrc;
    img.addEventListener('error', () => {
      flag.replaceChildren(flagEmoji(countryCodeUpper));
    });
    flag.appendChild(img);
  } else {
    flag.textContent = flagEmoji(countryCodeUpper);
  }
  return flag;
}

// --- Städte-Hinweis (Sprechblase) -------------------------------------------
function renderCityHint(city: EuropaCity | null): void {
  cityHint.replaceChildren();
  if (!city) return;
  const cityState = mode === 'game' ? state?.cities[city.id] : undefined;
  const title = el('strong', 'ek-city-hint-name', 'ek-city-hint-name');
  title.textContent = city.name;
  const sub = el('span', 'ek-city-hint-sub', 'ek-city-hint-pop');
  if (cityState) {
    const owner = state?.nations[cityState.ownerId];
    sub.textContent = `Stufe ${cityState.level}${owner ? ` · ${owner.name}` : ''}`;
  } else {
    const country = getCountry(mapData, city.country);
    sub.textContent = `${formatPopulation(city.pop)} Einwohner${country ? ` · ${country.name}` : ''}`;
  }
  cityHint.append(title, sub);
}

// --- Panel: freie Karte (Ansichtsmodus) --------------------------------------
function renderViewPanel(): void {
  infoBar.classList.remove('ek-info--game');
  infoBar.replaceChildren();
  const country = getCountry(mapData, highlightedCountry);
  if (!country) {
    const p = el('p', 'ek-info-empty', 'ek-info-empty');
    p.textContent = 'Tippe auf ein Land oder eine Stadt, um mehr zu sehen.';
    infoBar.appendChild(p);
    return;
  }
  const card = el('div', 'ek-info-card');
  const flag = createFlag(country.id);
  const text = el('div', 'ek-info-text');
  const name = el('h2', 'ek-info-name', 'ek-info-name');
  name.textContent = country.name;
  const stats = el('p', 'ek-info-stats');
  const pop = el('span', undefined, 'ek-info-pop');
  pop.textContent = `Einwohner: ${formatPopulation(country.pop)}`;
  const cityCount = el('span', undefined, 'ek-info-cities');
  cityCount.textContent = `Städte: ${mapData.cities.filter((c) => c.country === country.id).length}`;
  stats.append(pop, cityCount);
  text.append(name, stats);
  card.append(flag, text);
  infoBar.appendChild(card);
}

// --- Panel: Spiel ------------------------------------------------------------
function addStatRow(parent: HTMLElement, label: string, value: string, testId: string, className = ''): void {
  const row = el('div', `ek-panel-stat ${className}`.trim());
  const key = el('span', 'ek-panel-stat-label');
  key.textContent = label;
  const val = el('strong', 'ek-panel-stat-value', testId);
  val.textContent = value;
  row.append(key, val);
  parent.appendChild(row);
}

function describeQueue(gameState: GameState, cityId: string, nationId: string): string | null {
  const orders = gameState.builds.filter((order) => order.cityId === cityId && order.nationId === nationId);
  if (orders.length === 0) return null;
  const grouped = new Map<UnitType, {count: number; maxLeft: number}>();
  for (const order of orders) {
    const entry = grouped.get(order.unit) ?? {count: 0, maxLeft: 0};
    entry.count += 1;
    entry.maxLeft = Math.max(entry.maxLeft, order.ticksLeft);
    grouped.set(order.unit, entry);
  }
  const parts: string[] = [];
  for (const [unit, entry] of grouped) {
    parts.push(`${entry.count}× ${UNIT_DEFS[unit].name} (noch ${entry.maxLeft} ${entry.maxLeft === 1 ? 'Tag' : 'Tage'})`);
  }
  return `Im Bau: ${parts.join(', ')}`;
}

function renderGamePanel(): void {
  infoBar.classList.add('ek-info--game');
  infoBar.replaceChildren();
  const nation = playerNation();
  const gameState = state;
  if (!nation || !gameState) return;

  const city = selectedCityId ? gameState.cities[selectedCityId] : undefined;
  if (!city) {
    if (panelMessage) {
      const msg = el('p', `ek-info-empty ek-panel-msg ${panelMessage.ok ? 'is-ok' : 'is-error'}`, 'ek-panel-msg');
      msg.setAttribute('role', 'status');
      msg.textContent = panelMessage.text;
      infoBar.appendChild(msg);
    } else {
      const p = el('p', 'ek-info-empty');
      p.textContent = 'Tippe auf eine Stadt oder ein Land. Deine Städte und ihr Punkt sind gold markiert.';
      infoBar.appendChild(p);
    }
    return;
  }
  const mapCity = cityById.get(city.id);
  const owner = gameState.nations[city.ownerId];
  const isOwn = city.ownerId === humanNationId;
  const panel = el('div', 'ek-panel', 'ek-city-panel');

  // Kopfzeile: Flagge, Name, Stufe, Besitzer, Schließen
  const head = el('div', 'ek-panel-head');
  if (mapCity) head.appendChild(createFlag(mapCity.country));
  const titleWrap = el('div', 'ek-panel-title');
  const titleRow = el('div', 'ek-panel-title-row');
  const name = el('h2', 'ek-info-name', 'ek-info-name');
  name.textContent = city.name;
  const badge = el('span', 'ek-badge ek-badge--level', 'ek-city-level');
  badge.textContent = `Stufe ${city.level}`;
  titleRow.append(name, badge);
  const sub = el('p', 'ek-panel-sub', 'ek-city-owner');
  sub.textContent = isOwn ? 'Dein Land' : `Besitzer: ${owner ? owner.name : city.ownerId}${gameState.nations[city.ownerId]?.active === false ? ' (ausgeschieden)' : ''}`;
  titleWrap.append(titleRow, sub);
  head.appendChild(titleWrap);
  const close = el('button', 'ek-round-btn ek-panel-close', 'ek-panel-close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Stadt schließen');
  close.textContent = '✕';
  close.addEventListener('click', () => selectCity(null));
  head.appendChild(close);
  panel.appendChild(head);

  // Werte
  const summary = citySummary(city);
  const stats = el('div', 'ek-panel-stats');
  addStatRow(stats, 'Einkommen', `${summary.income}/Tag`, 'ek-city-income');
  addStatRow(stats, 'Verteidigung', `${city.defense} (+${summary.defenseBonusPct} %)`, 'ek-city-defense');
  addStatRow(stats, 'Truppen', describeUnits(city.units), 'ek-city-units');
  panel.appendChild(stats);

  const battle = gameState.battles.find((entry) => entry.cityId === city.id);
  if (battle) {
    const attacker = gameState.nations[battle.attackerId];
    const defender = gameState.nations[battle.defenderId];
    const note = el('p', 'ek-panel-note ek-panel-note--war', 'ek-city-battle');
    note.textContent = `Belagerung: ${attacker ? attacker.name : battle.attackerId} gegen ${defender ? defender.name : battle.defenderId}, Runde ${battle.round}`;
    panel.appendChild(note);
  }
  const mission = gameState.missions.find((entry) => entry.toCityId === city.id);
  if (mission) {
    const from = gameState.nations[mission.nationId];
    const note = el('p', 'ek-panel-note', 'ek-city-mission');
    note.textContent = `${from ? from.name : mission.nationId}: ${mission.kind === 'attack' ? 'Angriff' : 'Zug'} mit ${describeUnits(mission.units)} unterwegs (noch ${mission.ticksLeft} ${mission.ticksLeft === 1 ? 'Tag' : 'Tage'})`;
    panel.appendChild(note);
  }

  const actions = el('div', 'ek-panel-actions');
  if (!isOwn) {
    const note = el('p', 'ek-panel-note');
    note.textContent = 'Fremde Stadt: Bauen kannst du nur in deinen eigenen Städten.';
    actions.appendChild(note);
  } else {
    const queueText = describeQueue(gameState, city.id, nation.id);
    if (queueText) {
      const queue = el('p', 'ek-panel-note', 'ek-city-queue');
      queue.textContent = queueText;
      actions.appendChild(queue);
    }

    const upgrade = cityUpgradeOffer(nation, city);
    const defense = defenseUpgradeOffer(nation, city);
    const upgradeRow = el('div', 'ek-panel-upgrades');

    const upgradeBtn = el('button', 'ek-action-btn ek-action-btn--main', 'ek-btn-upgrade-city');
    upgradeBtn.type = 'button';
    upgradeBtn.textContent = upgrade.atMax
      ? 'Ausbau: Maximalstufe'
      : `Ausbauen · ${upgrade.cost} Geld + ${formatNumber(upgrade.manpowerCost)} Mann`;
    upgradeBtn.disabled = !upgrade.enabled;
    if (upgrade.reason) upgradeBtn.title = upgrade.reason;
    upgradeBtn.addEventListener('click', () => doCommand({type: 'upgradeCity', cityId: city.id}, 'Stadt ausgebaut.'));

    const defenseBtn = el('button', 'ek-action-btn', 'ek-btn-upgrade-defense');
    defenseBtn.type = 'button';
    defenseBtn.textContent = defense.atMax ? 'Verteidigung: Maximalstufe' : `Verteidigung · ${defense.cost} Geld`;
    defenseBtn.disabled = !defense.enabled;
    if (defense.reason) defenseBtn.title = defense.reason;
    defenseBtn.addEventListener('click', () => doCommand({type: 'upgradeDefense', cityId: city.id}, 'Verteidigung verstärkt.'));

    upgradeRow.append(upgradeBtn, defenseBtn);
    actions.appendChild(upgradeRow);

    // Armee: Truppen bauen
    const armyTitle = el('p', 'ek-panel-section-title');
    armyTitle.textContent = 'Truppen bauen';
    actions.appendChild(armyTitle);
    const army = el('div', 'ek-army-grid', 'ek-army');
    for (const offer of unitBuildOffers(nation, city)) {
      const btn = el('button', 'ek-unit-btn', `ek-btn-build-${offer.unit}`);
      btn.type = 'button';
      btn.disabled = !offer.enabled;
      if (offer.reason) btn.title = offer.reason;
      const unitName = el('strong', 'ek-unit-name');
      unitName.textContent = offer.name;
      const unitCostLine = el('span', 'ek-unit-cost');
      unitCostLine.textContent = `${offer.money} Geld · ${formatNumber(offer.manpower)} Mann`;
      const unitTime = el('span', 'ek-unit-time');
      unitTime.textContent = `${offer.ticks} ${offer.ticks === 1 ? 'Tag' : 'Tage'} Bauzeit${offer.missingHarbor ? ' · braucht Hafen' : ''}${offer.missingAirport ? ' · braucht Flughafen' : ''}`;
      btn.append(unitName, unitCostLine, unitTime);
      btn.addEventListener('click', () =>
        doCommand({type: 'buildUnit', cityId: city.id, unit: offer.unit, count: 1}, `${offer.name} in Auftrag gegeben.`),
      );
      army.appendChild(btn);
    }
    actions.appendChild(army);
  }
  panel.appendChild(actions);

  if (panelMessage) {
    const msg = el('p', `ek-panel-msg ${panelMessage.ok ? 'is-ok' : 'is-error'}`, 'ek-panel-msg');
    msg.setAttribute('role', 'status');
    msg.textContent = panelMessage.text;
    panel.appendChild(msg);
  }
  infoBar.appendChild(panel);
}

function renderPanel(): void {
  // Der Tick zeichnet das Panel jede Sekunde neu; die Scrollposition bleibt dabei erhalten.
  const scrollTop = infoBar.scrollTop;
  if (mode === 'game') renderGamePanel();
  else renderViewPanel();
  infoBar.scrollTop = scrollTop;
}

// --- Kopfzeile (HUD) ---------------------------------------------------------
function updateHud(): void {
  const gameState = state;
  const nation = playerNation();
  if (mode !== 'game' || !gameState || !nation || !humanNationId) return;
  $('ek-hud-money-value').textContent = formatNumber(nation.money);
  $('ek-hud-manpower-value').textContent = formatNumber(nation.manpower);
  $('ek-hud-power-value').textContent = formatNumber(nation.politicalPower);
  $('ek-hud-day-value').textContent = String(gameState.tick + 1);
  let ownCities = 0;
  for (const city of Object.values(gameState.cities)) {
    if (city.ownerId === humanNationId) ownCities += 1;
  }
  $('ek-hud-cities-value').textContent = String(ownCities);
  $<HTMLElement>('ek-paused-badge').hidden = !paused;
  pauseBtn.textContent = paused ? '▶' : '⏸';
  pauseBtn.setAttribute('aria-label', paused ? 'Spiel fortsetzen' : 'Spiel pausieren');
  pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
  brandSub.textContent = `${nation.name} · Version ${EUROPA_VERSION}`;
}

// --- Aktionen ----------------------------------------------------------------
function persistState(): boolean {
  if (!state) return false;
  const ok = saveGame(storage, state);
  savedGame = state;
  return ok;
}

function doCommand(command: Command, okText: string): void {
  if (!state) return;
  const result = applyCommand(state, HUMAN_PLAYER_ID, command);
  panelMessage = result.ok ? {text: okText, ok: true} : {text: result.reason ?? 'Das geht gerade nicht.', ok: false};
  persistState();
  updateHud();
  renderPanel();
  colorCountries();
  render();
  syncWalkStaedte();
  if (state.winnerId) updateResultOverlay();
}

function selectCity(cityId: string | null): void {
  selectedCityId = cityId;
  panelMessage = null;
  if (mode === 'game') {
    highlightedCountry = cityId ? cityById.get(cityId)?.country ?? null : null;
  }
  colorCountries();
  renderCityHint(cityId ? cityById.get(cityId) ?? null : null);
  renderPanel();
  syncWalkUi();
  render();
}

// --- 3D-Laufansicht ----------------------------------------------------------
/** Kopfzeile, Panel und Knopfbeschriftung an den Lauf-Modus anpassen. */
function syncWalkUi(): void {
  mapSection.classList.toggle('ek-map--walk', walkMode);
  walkHost.classList.toggle('ek-walk--panel', walkMode && Boolean(selectedCityId));
  modeBtn.textContent = walkMode ? 'Karte' : 'Laufen';
  modeBtn.setAttribute('aria-label', walkMode ? 'Zur Kartenansicht wechseln' : 'In der 3D-Welt laufen');
  modeBtn.setAttribute('aria-pressed', walkMode ? 'true' : 'false');
  // In der Laufansicht erscheint die untere Leiste nur mit offenem Stadtpanel.
  infoBar.hidden = walkMode && !selectedCityId;
}

/** Städte in der 3D-Welt auf den aktuellen Spielstand bringen (Besitzer, Stufe, Truppen). */
function syncWalkStaedte(): void {
  if (!walkSession) return;
  walkSession.staedte.aktualisiere(baueStaedteAnzeige(mapData.cities, mode === 'game' ? state : null, nationColors));
}

/** Antippen einer Stadt in der 3D-Welt: kurzer Tipp (kein Ziehen, kein Joystick) öffnet das Stadtpanel. */
function bindeWalkTipp(laufwelt: Laufwelt, staedte: Staedte3d): () => void {
  const toleranz = 12;
  let start: {id: number; x: number; y: number} | null = null;
  const onDown = (e: PointerEvent): void => {
    if (start) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const ziel = e.target as Element | null;
    if (ziel?.closest?.('[data-ekw]')) return;
    start = {id: e.pointerId, x: e.clientX, y: e.clientY};
  };
  const onMove = (e: PointerEvent): void => {
    if (!start || start.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > toleranz) start = null;
  };
  const onUp = (e: PointerEvent): void => {
    if (!start || start.id !== e.pointerId) return;
    const s = start;
    start = null;
    if (e.type !== 'pointerup') return;
    if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > toleranz) return;
    const rect = walkHost.getBoundingClientRect();
    const treffer = staedte.treffer(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, laufwelt.kamera);
    selectCity(treffer);
  };
  const onCancel = (e: PointerEvent): void => {
    if (start && start.id === e.pointerId) start = null;
  };
  walkHost.addEventListener('pointerdown', onDown);
  walkHost.addEventListener('pointermove', onMove);
  walkHost.addEventListener('pointerup', onUp);
  walkHost.addEventListener('pointercancel', onCancel);
  return () => {
    walkHost.removeEventListener('pointerdown', onDown);
    walkHost.removeEventListener('pointermove', onMove);
    walkHost.removeEventListener('pointerup', onUp);
    walkHost.removeEventListener('pointercancel', onCancel);
  };
}

/** Stoppt die 3D-Welt und räumt alles auf (ohne die Karte neu zu zeichnen). */
function beendeLaufwelt(): void {
  if (!walkMode && !walkSession) return;
  const session = walkSession;
  walkSession = null;
  walkMode = false;
  if (session) {
    session.tapAufraeumen();
    session.staedte.entfernen();
    session.laufwelt.stoppe();
  }
  walkHost.replaceChildren();
  walkHost.hidden = true;
  syncWalkUi();
}

/** Karte -> Laufen: Laufwelt mit Figur an der eigenen Hauptstadt (oder zuletzt gewählten Stadt) starten. */
function enterWalk(): void {
  if (walkMode || (mode !== 'game' && mode !== 'view')) return;
  const landId = laufweltLandId(mode, humanNationId, highlightedCountry);
  const farbe = mode === 'game' ? nationColors[landId] ?? '#ffd45c' : mapCountryColor.get(landId) ?? '#2f7bd6';
  const start = startStadtFuerLaufwelt(landId, mapData.cities, selectedCityId, {
    lat: (mapView.latMin + mapView.latMax) / 2,
    lon: (mapView.lonMin + mapView.lonMax) / 2,
  });
  // Panel schließen, damit Joystick und Sprungknopf am Handy frei sind.
  selectedCityId = null;
  panelMessage = null;
  highlightedCountry = null;
  renderCityHint(null);
  if (mode === 'game') colorCountries();
  renderPanel();
  walkHost.hidden = false;
  walkHost.replaceChildren();
  walkHost.classList.remove('ek-walk--panel');
  walkMode = true;
  try {
    const laufwelt = starteLaufwelt(walkHost, {landId, farbe, startStadt: start});
    const staedte = erstelleStaedte3d({
      staedte: baueStaedteAnzeige(mapData.cities, mode === 'game' ? state : null, nationColors),
      kamera: laufwelt.kamera,
      ziele: laufwelt.ziele,
    });
    walkSession = {laufwelt, staedte, tapAufraeumen: bindeWalkTipp(laufwelt, staedte)};
  } catch (error) {
    walkMode = false;
    walkSession = null;
    walkHost.replaceChildren();
    walkHost.hidden = true;
    panelMessage = {text: 'Die 3D-Ansicht konnte nicht starten. Dein Browser erlaubt vielleicht kein WebGL.', ok: false};
    syncWalkUi();
    renderPanel();
    render();
    console.error('Laufwelt konnte nicht starten:', error);
    return;
  }
  syncWalkUi();
  render();
}

/** Laufen -> Karte: 3D-Welt stoppen und die Strategiekarte wieder zeigen. */
function leaveWalk(): void {
  if (!walkMode) return;
  beendeLaufwelt();
  refreshSize(true);
}

// --- Antippen ---------------------------------------------------------------
function handleTap(sx: number, sy: number): void {
  const [wx, wy] = screenToWorld(view, sx, sy);
  const city = hitTestCity(mapData.cities, wx, wy, view, mapView);
  if (city) {
    selectCity(city.id);
    return;
  }
  const country = hitTestCountry(mapData.countries, wx, wy, countryRingCache);
  if (mode === 'game') {
    // Land antippen wählt die Hauptstadt dieses Landes (großes Ziel am Handy).
    if (country) {
      const capitalId = capitalCityByCountry.get(country.id);
      if (capitalId) selectCity(capitalId);
    } else {
      selectCity(null);
    }
    return;
  }
  selectCity(null);
  highlightedCountry = country ? country.id : null;
  colorCountries();
  renderViewPanel();
  render();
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
  if (walkMode) return;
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
  if (walkMode) return;
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const p = stagePoint(e);
  const pair = twoPointers();
  if (pair && pointers.size >= 2) {
    const other = pair[0] === prev ? pair[1] : pair[0];
    const before = pinchMetrics(prev, other);
    const after = pinchMetrics({x: p[0], y: p[1]}, other);
    pointers.set(e.pointerId, {x: p[0], y: p[1]});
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
  if (walkMode) return;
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
    if (walkMode) return;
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
  if (walkMode) return;
  e.preventDefault();
  const [sx, sy] = stagePoint(e);
  view = zoomAt(view, 1.8, sx, sy, viewportSize, bounds, insets);
  userZoomed = true;
  render();
});

document.addEventListener('gesturestart', (e) => e.preventDefault());

// --- Bildschirme wechseln ----------------------------------------------------
function hideAllSections(): void {
  startSection.hidden = true;
  selectSection.hidden = true;
  mapSection.hidden = true;
}

function updateContinueButton(): void {
  if (savedGame) {
    const nationId = savedGame.playerNation[HUMAN_PLAYER_ID];
    const nation = nationId ? savedGame.nations[nationId] : undefined;
    continueBtn.hidden = false;
    continueBtn.textContent = nation
      ? `Spiel fortsetzen (${nation.name}, Tag ${savedGame.tick + 1})`
      : 'Spiel fortsetzen';
  } else {
    continueBtn.hidden = true;
  }
}

function showStartScreen(): void {
  beendeLaufwelt();
  mode = 'start';
  hideAllSections();
  startSection.hidden = false;
  resultOverlay.hidden = true;
  paused = false;
  selectedCityId = null;
  highlightedCountry = null;
  updateContinueButton();
}

function showSelectScreen(): void {
  beendeLaufwelt();
  mode = 'select';
  hideAllSections();
  selectSection.hidden = false;
}

function startNewGame(countryId: string): void {
  const setup = buildGameSetup(countryId);
  state = createGame(setup);
  humanNationId = state.playerNation[HUMAN_PLAYER_ID] ?? null;
  if (!humanNationId) throw new Error('Spieler-Nation fehlt.');
  nationColors = buildNationColors(Object.keys(state.nations), humanNationId);
  paused = false;
  panelMessage = null;
  selectedCityId = null;
  highlightedCountry = null;
  persistState();
  enterGame();
}

function continueGame(): void {
  if (!savedGame) return;
  state = savedGame;
  humanNationId = state.playerNation[HUMAN_PLAYER_ID] ?? null;
  if (!humanNationId) {
    showStartScreen();
    return;
  }
  nationColors = buildNationColors(Object.keys(state.nations), humanNationId);
  paused = Boolean(state.winnerId);
  panelMessage = null;
  selectedCityId = null;
  highlightedCountry = null;
  enterGame();
}

function enterGame(): void {
  beendeLaufwelt();
  mode = 'game';
  hideAllSections();
  mapSection.hidden = false;
  mapSection.classList.add('ek-map--game');
  hud.hidden = false;
  userZoomed = false;
  updateHud();
  colorCountries();
  renderCityHint(null);
  updateResultOverlay();
  refreshSize(false);
  renderPanel();
  syncWalkUi();
}

function enterViewMode(): void {
  beendeLaufwelt();
  mode = 'view';
  hideAllSections();
  mapSection.hidden = false;
  mapSection.classList.remove('ek-map--game');
  hud.hidden = true;
  resultOverlay.hidden = true;
  selectedCityId = null;
  highlightedCountry = null;
  panelMessage = null;
  brandSub.textContent = `Karte · Version ${EUROPA_VERSION}`;
  userZoomed = false;
  colorCountries();
  renderCityHint(null);
  renderViewPanel();
  refreshSize(false);
  syncWalkUi();
}

function updateResultOverlay(): void {
  if (mode !== 'game' || !state || !state.winnerId) {
    resultOverlay.hidden = true;
    return;
  }
  const winner = state.nations[state.winnerId];
  const human = playerNation();
  resultKicker.textContent = 'Spiel beendet';
  if (state.winnerId === humanNationId) {
    resultTitle.textContent = 'Sieg!';
    resultText.textContent = `Dein Land ${winner ? winner.name : ''} beherrscht Europa an Tag ${state.tick + 1}.`;
  } else if (human && !human.active) {
    resultTitle.textContent = 'Ausgeschieden';
    resultText.textContent = `${winner ? winner.name : 'Ein Nachbarland'} beherrscht Europa. Dein Land ${human.name} wurde annektiert.`;
  } else {
    resultTitle.textContent = 'Niederlage';
    resultText.textContent = `${winner ? winner.name : 'Ein Nachbarland'} beherrscht Europa an Tag ${state.tick + 1}.`;
  }
  resultOverlay.hidden = false;
  paused = true;
  updateHud();
}

// --- Länderauswahl aufbauen --------------------------------------------------
for (const country of mapData.countries) {
  const btn = el('button', 'ek-country-option', `ek-country-${country.id}`);
  btn.type = 'button';
  btn.dataset.country = country.id;
  const flagWrap = el('span', 'ek-option-flag');
  flagWrap.setAttribute('aria-hidden', 'true');
  const code = country.id.toLowerCase();
  const src = getFlag(code);
  if (hasFlagSvg(code) && src) {
    const img = document.createElement('img');
    img.className = 'ek-option-flag-img';
    img.alt = '';
    img.loading = 'lazy';
    img.src = src;
    flagWrap.appendChild(img);
  } else {
    flagWrap.textContent = flagEmoji(country.id);
  }
  const textWrap = el('span', 'ek-option-text');
  const name = el('strong', 'ek-option-name');
  name.textContent = country.name;
  const count = el('small', 'ek-option-sub');
  count.textContent = `${mapData.cities.filter((c) => c.country === country.id).length} Städte`;
  textWrap.append(name, count);
  btn.append(flagWrap, textWrap);
  btn.addEventListener('click', () => startNewGame(country.id));
  selectList.appendChild(btn);
}

// --- Tick-Schleife -----------------------------------------------------------
window.setInterval(() => {
  if (mode !== 'game' || !state || paused) return;
  if (state.winnerId) return;
  stepTick(state);
  if (humanNationId) echteKiTick(state, humanNationId);
  persistState();
  updateHud();
  colorCountries();
  renderPanel();
  render();
  syncWalkStaedte();
  if (state.winnerId) updateResultOverlay();
}, TICK_SECONDS * 1000);

// --- Knöpfe ------------------------------------------------------------------
function zoomByButton(factor: number): void {
  const cx = insets.left + (viewportSize.width - insets.left - insets.right) / 2;
  const cy = insets.top + (viewportSize.height - insets.top - insets.bottom) / 2;
  view = zoomAt(view, factor, cx, cy, viewportSize, bounds, insets);
  userZoomed = true;
  render();
}

function togglePause(): void {
  if (mode !== 'game' || !state || state.winnerId) return;
  paused = !paused;
  updateHud();
}

$('ek-new-game-btn').addEventListener('click', showSelectScreen);
continueBtn.addEventListener('click', continueGame);
modeBtn.addEventListener('click', () => {
  if (walkMode) leaveWalk();
  else enterWalk();
});
$('ek-start-btn').addEventListener('click', enterViewMode);
$('ek-select-back').addEventListener('click', showStartScreen);
$('ek-back-btn').addEventListener('click', () => {
  if (mode === 'game') {
    persistState();
  }
  showStartScreen();
});
pauseBtn.addEventListener('click', togglePause);
$('ek-result-new').addEventListener('click', () => {
  resultOverlay.hidden = true;
  showSelectScreen();
});
$('ek-result-start').addEventListener('click', () => {
  resultOverlay.hidden = true;
  showStartScreen();
});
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
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'game' && state) persistState();
});
window.addEventListener('beforeunload', () => {
  if (mode === 'game' && state) persistState();
});

// --- Start -------------------------------------------------------------------
const initialLoad = loadGame(storage, HUMAN_PLAYER_ID);
if (initialLoad.status === 'ok') {
  savedGame = initialLoad.state;
} else if (initialLoad.status === 'invalid') {
  saveHint.hidden = false;
  saveHint.textContent = 'Ein alter oder beschädigter Spielstand wurde verworfen.';
}
updateContinueButton();
renderViewPanel();
refreshSize(false);
