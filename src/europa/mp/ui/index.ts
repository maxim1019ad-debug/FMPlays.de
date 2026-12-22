// Mehrspieler-Oberflaeche fuer "Europa-Krone" (Mehrspieler v0.6).
// Bringt den Knopf "Mit Freunden spielen" auf den Startbildschirm und zeigt
// Formular (Name, Land, Raum anlegen/beitreten), Lobby und Raum mit Karte.
// Alles liegt als eigene Ebene ueber der Seite; main.ts ruft nur starteMehrspielerUi().

import './ui.css';
import { EUROPA_MAP, EUROPA_MAP_VIEW, flagEmoji } from '../../lib/mapData.ts';
import { lonLatToWorld, worldBounds } from '../../lib/geo.ts';
import { EUROPA_VERSION } from '../../version.ts';
import type { Command, GameState, NationState, UnitCount } from '../../core/types.ts';
import { describeUnits } from '../../core/combat.ts';
import {
  MAX_REPARATIONS_PCT,
  PP_COST_DECLARE_WAR,
  PP_COST_OFFER_ALLIANCE,
  PP_COST_OFFER_PEACE,
  totalUnits,
} from '../../core/balance.ts';
import { reparationsBetrag, statusName } from '../../actions/diplomatie.ts';
import {
  buildNationColors,
  citySummary,
  cityUpgradeOffer,
  defenseUpgradeOffer,
  formatNumber,
  unitBuildOffers,
} from '../../game/uiModel.ts';
import {
  alleEinheitenWaehlen,
  angriffQuellen,
  angriffZielLage,
  auswahlAendern,
  diplomatieRaumListe,
  forschungRaumLage,
  friedensAngebotPruefen,
  forschungsStartBefehl,
  raumBefehle,
  truppenAuftragPruefen,
  truppenWahlLage,
  type RaumTruppenWahl,
  type RaumTruppenZiel,
} from './raumModel.ts';
import type { EuropaSupabaseClient } from '../../net/types.ts';
import {
  mpFehlerText,
  mpLandFlag,
  mpLandName,
  mpStatusText,
  mpVerbindungText,
  type MpSpeicher,
} from './helfer.ts';
import { erstelleEchtenClient, leseMpKonfig } from './client.ts';
import { erstelleMpSteuerung, type MpAnsicht, type MpSteuerung, type MpZustand } from './steuerung.ts';
import { raumcodeAusLink } from '../../net/raumcode.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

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

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function button(text: string, className: string, testId?: string): HTMLButtonElement {
  const btn = el('button', className, testId);
  btn.type = 'button';
  btn.textContent = text;
  return btn;
}

function karteBasis(): MpSpeicher | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

async function kopiereText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback unten.
  }
  try {
    const feld = document.createElement('textarea');
    feld.value = text;
    feld.setAttribute('readonly', '');
    feld.style.position = 'fixed';
    feld.style.opacity = '0';
    document.body.appendChild(feld);
    feld.select();
    const ok = document.execCommand('copy');
    feld.remove();
    return ok;
  } catch {
    return false;
  }
}

// --- Karten-Konstanten -------------------------------------------------------

const mapView = EUROPA_MAP_VIEW;
const mapBounds = worldBounds(mapView);
const mapW = mapBounds.maxX - mapBounds.minX;
const mapH = mapBounds.maxY - mapBounds.minY;
const mapPad = mapH * 0.02;
const cityRadius = mapH * 0.0095;
const cityHitRadius = mapH * 0.024;

const capitalCityByCountry = new Map<string, string>();
for (const country of EUROPA_MAP.countries) {
  const capital =
    EUROPA_MAP.cities.find((c) => c.country === country.id && c.capital) ??
    EUROPA_MAP.cities.find((c) => c.country === country.id);
  if (capital) capitalCityByCountry.set(country.id, capital.id);
}
const sortierteLaender = EUROPA_MAP.countries.slice().sort((a, b) => a.name.localeCompare(b.name, 'de'));

// --- UI-Zustand --------------------------------------------------------------

interface FormularRefs {
  nameInput: HTMLInputElement;
  landSelect: HTMLSelectElement;
  codeInput: HTMLInputElement;
  anlegenBtn: HTMLButtonElement;
  beitretenBtn: HTMLButtonElement;
  fehler: HTMLElement;
  hinweis: HTMLElement;
}

interface RaumRefs {
  leaveBtn: HTMLButtonElement;
  codeEl: HTMLElement;
  dayEl: HTMLElement;
  connEl: HTMLElement;
  msgEl: HTMLElement;
  reconnectBtn: HTMLButtonElement;
  countryNodes: Map<string, SVGPathElement>;
  cityNodes: Map<string, { dot: SVGCircleElement }>;
  tabBar: HTMLElement;
  panel: HTMLElement;
}

type PanelTab = 'stadt' | 'diplomatie' | 'forschung';

type TruppenModus = {
  /** Eigene Ausgangsstadt; null, wenn erst noch eine Quelle gewaehlt werden muss. */
  fromCityId: string | null;
  auswahl: UnitCount;
  /** Gesetzt beim Angriff auf eine fremde Stadt (Ziel zuerst gewaehlt). */
  zielCityId: string | null;
};

let root: HTMLElement | null = null;
let steuerung!: MpSteuerung;
let screenKey = '';
let formularRefs: FormularRefs | null = null;
let raumRefs: RaumRefs | null = null;
let lobbySig = '';
let selectedCityId: string | null = null;
let panelTab: PanelTab = 'stadt';
let truppenModus: TruppenModus | null = null;
let diplomatieZielId: string | null = null;
const friedensRegler: Record<string, number> = {};
let panelMeldung: { text: string; ok: boolean } | null = null;
let panelSig = '';
let farbenKey = '';
let farben: Record<string, string> = {};

// --- Formular ----------------------------------------------------------------

function baueFormular(z: MpZustand): void {
  if (!root) return;
  const screen = el('section', 'ek-mp-screen', 'ek-mp-formular');
  screen.setAttribute('aria-labelledby', 'ek-mp-form-title');

  const card = el('div', 'ek-mp-card');
  const kicker = el('p', 'ek-mp-kicker');
  kicker.textContent = 'Mehrspieler';
  const title = el('h2', 'ek-mp-title');
  title.id = 'ek-mp-form-title';
  title.textContent = 'Mit Freunden spielen';
  const lead = el('p', 'ek-mp-lead');
  lead.textContent = 'Lege einen Raum an oder tritt mit einem Code bei. Bis zu 14 Spieler, die übrigen Länder spielen die KI.';

  const nameFeld = el('label', 'ek-mp-field');
  const nameLabel = el('span', 'ek-mp-label');
  nameLabel.textContent = 'Dein Name';
  const nameInput = el('input', 'ek-mp-input', 'ek-mp-name');
  nameInput.type = 'text';
  nameInput.maxLength = 24;
  nameInput.autocomplete = 'off';
  nameInput.placeholder = 'z. B. Max';
  nameInput.addEventListener('input', () => steuerung.nameSetzen(nameInput.value));
  nameFeld.append(nameLabel, nameInput);

  const landFeld = el('label', 'ek-mp-field');
  const landLabel = el('span', 'ek-mp-label');
  landLabel.textContent = 'Dein Land';
  const landSelect = el('select', 'ek-mp-input', 'ek-mp-land');
  for (const country of sortierteLaender) {
    const option = document.createElement('option');
    option.value = country.id.toLowerCase();
    option.textContent = `${flagEmoji(country.id)} ${country.name}`;
    landSelect.appendChild(option);
  }
  landSelect.addEventListener('change', () => steuerung.landSetzen(landSelect.value));
  landFeld.append(landLabel, landSelect);

  const anlegenBtn = button('Raum anlegen', 'ek-mp-btn ek-mp-btn--primary', 'ek-mp-create');
  anlegenBtn.addEventListener('click', () => void steuerung.raumAnlegen());

  const trenner = el('p', 'ek-mp-or');
  trenner.textContent = 'oder mit Code beitreten';

  const codeFeld = el('label', 'ek-mp-field');
  const codeLabel = el('span', 'ek-mp-label');
  codeLabel.textContent = 'Raumcode';
  const codeInput = el('input', 'ek-mp-input ek-mp-input--code', 'ek-mp-code');
  codeInput.type = 'text';
  codeInput.maxLength = 24;
  codeInput.autocomplete = 'off';
  codeInput.autocapitalize = 'characters';
  codeInput.spellcheck = false;
  codeInput.placeholder = 'z. B. ABC234';
  codeInput.addEventListener('input', () => steuerung.raumcodeEingabeSetzen(codeInput.value));
  codeFeld.append(codeLabel, codeInput);

  const beitretenBtn = button('Raum beitreten', 'ek-mp-btn ek-mp-btn--ghost', 'ek-mp-join');
  beitretenBtn.addEventListener('click', () => void steuerung.raumBeitreten());

  const hinweis = el('p', 'ek-mp-hinweis', 'ek-mp-form-hinweis');
  hinweis.setAttribute('role', 'status');
  const fehler = el('p', 'ek-mp-fehler', 'ek-mp-form-fehler');
  fehler.setAttribute('role', 'alert');

  const backBtn = button('Zurück zum Start', 'ek-mp-btn ek-mp-btn--ghost', 'ek-mp-back');
  backBtn.addEventListener('click', () => void steuerung.schliessen());

  const foot = el('p', 'ek-mp-foot', 'ek-mp-form-foot');
  foot.textContent = `Version ${EUROPA_VERSION}`;

  card.append(kicker, title, lead, nameFeld, landFeld, anlegenBtn, trenner, codeFeld, beitretenBtn, hinweis, fehler, backBtn, foot);
  screen.appendChild(card);
  root.replaceChildren(screen);

  nameInput.value = z.name;
  landSelect.value = z.land;
  codeInput.value = z.raumcodeEingabe;
  formularRefs = { nameInput, landSelect, codeInput, anlegenBtn, beitretenBtn, fehler, hinweis };
  raumRefs = null;
  panelSig = '';
}

function renderFormular(z: MpZustand): void {
  if (screenKey !== 'formular') {
    baueFormular(z);
    screenKey = 'formular';
  }
  const refs = formularRefs;
  if (!refs) return;
  const aktiv = document.activeElement;
  if (refs.nameInput.value !== z.name && aktiv !== refs.nameInput) refs.nameInput.value = z.name;
  if (refs.landSelect.value !== z.land && aktiv !== refs.landSelect) refs.landSelect.value = z.land;
  if (refs.codeInput.value !== z.raumcodeEingabe && aktiv !== refs.codeInput) refs.codeInput.value = z.raumcodeEingabe;
  refs.anlegenBtn.disabled = z.beschaeftigt;
  refs.beitretenBtn.disabled = z.beschaeftigt;
  refs.anlegenBtn.textContent = z.beschaeftigt ? 'Bitte warten …' : 'Raum anlegen';
  refs.hinweis.textContent = z.hinweis ?? '';
  refs.hinweis.hidden = !z.hinweis;
  refs.fehler.textContent = z.fehler ?? '';
  refs.fehler.hidden = !z.fehler;
}

// --- Lobby -------------------------------------------------------------------

function spielerZeile(spieler: MpZustand['spieler'][number]): HTMLLIElement {
  const li = el('li', 'ek-mp-player', `ek-mp-player-${spieler.id}`);
  const flag = el('span', 'ek-mp-player-flag', 'ek-mp-player-flag');
  flag.setAttribute('aria-hidden', 'true');
  flag.textContent = mpLandFlag(spieler.landId);
  const text = el('span', 'ek-mp-player-text');
  const name = el('strong', 'ek-mp-player-name', 'ek-mp-player-name');
  name.textContent = spieler.istIch ? `${spieler.name} (Du)` : spieler.name;
  const sub = el('span', 'ek-mp-player-sub', 'ek-mp-player-land');
  sub.textContent = spieler.landId ? mpLandName(spieler.landId) : 'Ohne Land';
  text.append(name, sub);
  li.append(flag, text);
  if (spieler.istHost) {
    const badge = el('span', 'ek-mp-badge ek-mp-badge--host', 'ek-mp-player-host');
    badge.textContent = 'Host';
    li.appendChild(badge);
  }
  if (!spieler.verbunden) {
    const off = el('span', 'ek-mp-badge ek-mp-badge--offline');
    off.textContent = 'offline';
    li.appendChild(off);
  }
  return li;
}

function renderLobby(z: MpZustand): void {
  if (!root) return;
  const code = z.code ?? '';
  const sig = JSON.stringify([
    code,
    z.link,
    z.status,
    z.binHost,
    z.beschaeftigt,
    z.fehler,
    z.hinweis,
    z.ichId,
    z.spieler,
  ]);
  if (screenKey === 'lobby' && sig === lobbySig) return;
  lobbySig = sig;
  formularRefs = null;

  const screen = el('section', 'ek-mp-screen', 'ek-mp-lobby');
  screen.setAttribute('aria-labelledby', 'ek-mp-lobby-title');
  const card = el('div', 'ek-mp-card');

  const kicker = el('p', 'ek-mp-kicker');
  kicker.textContent = 'Lobby';
  const title = el('h2', 'ek-mp-title', 'ek-mp-lobby-title');
  title.textContent = `Raum ${code}`;

  const statusRow = el('div', 'ek-mp-status-row');
  const statusChip = el('span', 'ek-mp-badge ek-mp-status', 'ek-mp-status');
  statusChip.textContent = mpStatusText(z.status);
  statusChip.classList.toggle('is-laeuft', z.status === 'laeuft');
  statusRow.appendChild(statusChip);

  const codeBox = el('div', 'ek-mp-code-box');
  const codeLabel = el('span', 'ek-mp-label');
  codeLabel.textContent = 'Raumcode';
  const codeValue = el('strong', 'ek-mp-code-value', 'ek-mp-room-code');
  codeValue.textContent = code;
  const copyCodeBtn = button('Code kopieren', 'ek-mp-btn ek-mp-btn--primary', 'ek-mp-copy-code');
  copyCodeBtn.addEventListener('click', () => {
    void kopiereText(code).then((ok) => {
      steuerung.hinweisSetzen(ok ? 'Code kopiert.' : 'Kopieren ging nicht. Bitte den Code abschreiben.');
    });
  });
  codeBox.append(codeLabel, codeValue, copyCodeBtn);

  if (z.link) {
    const linkBox = el('div', 'ek-mp-link-box');
    const linkLabel = el('span', 'ek-mp-label');
    linkLabel.textContent = 'Link zum Raum';
    const linkText = el('code', 'ek-mp-link-text', 'ek-mp-room-link');
    linkText.textContent = z.link;
    const copyLinkBtn = button('Link kopieren', 'ek-mp-btn ek-mp-btn--ghost', 'ek-mp-copy-link');
    copyLinkBtn.addEventListener('click', () => {
      void kopiereText(z.link ?? '').then((ok) => {
        steuerung.hinweisSetzen(ok ? 'Link kopiert.' : 'Kopieren ging nicht. Bitte den Link abschreiben.');
      });
    });
    linkBox.append(linkLabel, linkText, copyLinkBtn);
    card.append(kicker, title, statusRow, codeBox, linkBox);
  } else {
    card.append(kicker, title, statusRow, codeBox);
  }

  const rollenHinweis = el('p', 'ek-mp-lead');
  rollenHinweis.textContent = z.binHost
    ? 'Du bist der Host. Gib Code oder Link weiter. Du kannst das Spiel starten, sobald alle da sind.'
    : 'Warte auf den Host. Sobald er das Spiel startet, geht es automatisch los.';

  const listTitle = el('h3', 'ek-mp-section-title');
  listTitle.textContent = `Spieler (${z.spieler.length})`;
  const list = el('ul', 'ek-mp-players', 'ek-mp-players');
  if (z.spieler.length === 0) {
    const leer = el('li', 'ek-mp-empty');
    leer.textContent = 'Noch keine Spieler.';
    list.appendChild(leer);
  } else {
    for (const spieler of z.spieler) list.appendChild(spielerZeile(spieler));
  }

  card.append(rollenHinweis, listTitle, list);

  if (z.binHost) {
    const startBtn = button(
      z.status === 'laeuft' ? 'Spiel läuft' : z.beschaeftigt ? 'Bitte warten …' : 'Spiel starten',
      'ek-mp-btn ek-mp-btn--primary',
      'ek-mp-start',
    );
    startBtn.disabled = z.beschaeftigt || z.status === 'laeuft';
    startBtn.addEventListener('click', () => void steuerung.spielStarten());
    card.appendChild(startBtn);
  }

  const fehler = el('p', 'ek-mp-fehler', 'ek-mp-lobby-fehler');
  fehler.setAttribute('role', 'alert');
  fehler.textContent = z.fehler ?? '';
  fehler.hidden = !z.fehler;
  const hinweis = el('p', 'ek-mp-hinweis', 'ek-mp-lobby-hinweis');
  hinweis.setAttribute('role', 'status');
  hinweis.textContent = z.hinweis ?? '';
  hinweis.hidden = !z.hinweis;

  const leaveBtn = button('Raum verlassen', 'ek-mp-btn ek-mp-btn--ghost', 'ek-mp-leave');
  leaveBtn.addEventListener('click', () => void steuerung.verlassen());

  const foot = el('p', 'ek-mp-foot');
  foot.textContent = `Version ${EUROPA_VERSION}`;

  card.append(fehler, hinweis, leaveBtn, foot);
  screen.appendChild(card);
  root.replaceChildren(screen);
  screenKey = 'lobby';
  raumRefs = null;
}

// --- Raum --------------------------------------------------------------------

function baueRaum(z: MpZustand): void {
  if (!root) return;
  const screen = el('section', 'ek-mp-room', 'ek-mp-room');
  screen.setAttribute('aria-label', `Raum ${z.code ?? ''}`);

  const bar = el('header', 'ek-mp-room-bar');
  const leaveBtn = button('←', 'ek-mp-icon-btn', 'ek-mp-room-leave');
  leaveBtn.setAttribute('aria-label', 'Raum verlassen');
  leaveBtn.addEventListener('click', () => void steuerung.verlassen());
  const titleWrap = el('div', 'ek-mp-room-title');
  const codeEl = el('strong', 'ek-mp-room-code', 'ek-mp-room-code');
  codeEl.textContent = z.code ?? '';
  const dayEl = el('span', 'ek-mp-room-day', 'ek-mp-room-day');
  dayEl.textContent = 'Tag 1';
  titleWrap.append(codeEl, dayEl);
  const connEl = el('span', 'ek-mp-chip', 'ek-mp-conn');
  connEl.textContent = 'Verbunden';
  bar.append(leaveBtn, titleWrap, connEl);

  const sub = el('div', 'ek-mp-room-sub');
  const msgEl = el('span', 'ek-mp-room-msg', 'ek-mp-room-msg');
  msgEl.setAttribute('role', 'status');
  const reconnectBtn = button('Neu verbinden', 'ek-mp-mini-btn', 'ek-mp-reconnect');
  reconnectBtn.addEventListener('click', () => void steuerung.reconnect());
  sub.append(msgEl, reconnectBtn);

  const mapWrap = el('div', 'ek-mp-map-wrap');
  const svg = svgEl('svg', {
    class: 'ek-mp-svg',
    viewBox: `${(-mapPad).toFixed(2)} ${(-mapPad).toFixed(2)} ${(mapW + mapPad * 2).toFixed(2)} ${(mapH + mapPad * 2).toFixed(2)}`,
    role: 'img',
    'aria-label': 'Karte von Europa',
  });
  for (const neighbor of EUROPA_MAP.neighbors) {
    svg.appendChild(svgEl('path', { d: neighbor.path, class: 'ek-mp-neighbor' }));
  }
  const countryNodes = new Map<string, SVGPathElement>();
  for (const country of EUROPA_MAP.countries) {
    const path = svgEl('path', { d: country.path, class: 'ek-mp-country', 'data-country': country.id });
    svg.appendChild(path);
    countryNodes.set(country.id, path);
  }
  const cityNodes = new Map<string, { dot: SVGCircleElement }>();
  for (const city of EUROPA_MAP.cities) {
    const [wx, wy] = lonLatToWorld(city.lon, city.lat, mapView);
    const r = city.capital ? cityRadius * 1.35 : cityRadius;
    const dot = svgEl('circle', {
      cx: wx.toFixed(2),
      cy: wy.toFixed(2),
      r: r.toFixed(2),
      class: city.capital ? 'ek-mp-city ek-mp-city--capital' : 'ek-mp-city',
      'data-city': city.id,
    });
    const hit = svgEl('circle', {
      cx: wx.toFixed(2),
      cy: wy.toFixed(2),
      r: cityHitRadius.toFixed(2),
      class: 'ek-mp-city-hit',
      'data-city': city.id,
    });
    const cityEl = svgEl('g', { class: 'ek-mp-city-group' });
    cityEl.append(dot, hit);
    svg.appendChild(cityEl);
    cityNodes.set(city.id, { dot });
  }
  svg.addEventListener('click', (event) => {
    const target = event.target as Element | null;
    const hit = target?.closest?.('[data-city]');
    const cityId = hit?.getAttribute('data-city') ?? null;
    if (!cityId) return;
    selectedCityId = cityId;
    panelTab = 'stadt';
    if (!truppenModus || truppenModus.fromCityId !== cityId) truppenModus = null;
    panelMeldung = null;
    panelSig = '';
    renderRaum(steuerung.zustand());
  });
  mapWrap.appendChild(svg);

  const tabBar = el('div', 'ek-mp-tabs', 'ek-mp-tabs');
  tabBar.setAttribute('role', 'tablist');
  tabBar.setAttribute('aria-label', 'Bereiche im Raum');
  const tabDefs: Array<{ tab: PanelTab; label: string; testId: string }> = [
    { tab: 'stadt', label: 'Stadt', testId: 'ek-mp-tab-stadt' },
    { tab: 'diplomatie', label: 'Diplomatie', testId: 'ek-mp-tab-diplomatie' },
    { tab: 'forschung', label: 'Forschung', testId: 'ek-mp-tab-forschung' },
  ];
  for (const def of tabDefs) {
    const tabBtn = button(def.label, 'ek-mp-tab', def.testId);
    tabBtn.setAttribute('role', 'tab');
    tabBtn.dataset.tab = def.tab;
    tabBtn.addEventListener('click', () => {
      if (panelTab === def.tab) return;
      panelTab = def.tab;
      panelMeldung = null;
      panelSig = '';
      renderRaumPanel(steuerung.zustand());
      raumRefs?.panel.scrollTo({ top: 0 });
    });
    tabBar.appendChild(tabBtn);
  }
  // tabBar steht zwischen Karte und Panel, damit sie beim Scrollen sichtbar bleibt.
  const panel = el('div', 'ek-mp-panel', 'ek-mp-panel');
  const foot = el('p', 'ek-mp-foot ek-mp-foot--room');
  foot.textContent = `Version ${EUROPA_VERSION}`;

  screen.append(bar, sub, mapWrap, tabBar, panel, foot);
  root.replaceChildren(screen);

  raumRefs = { leaveBtn, codeEl, dayEl, connEl, msgEl, reconnectBtn, countryNodes, cityNodes, tabBar, panel };
  formularRefs = null;
  lobbySig = '';
  selectedCityId = null;
  panelTab = 'stadt';
  truppenModus = null;
  diplomatieZielId = null;
  for (const key of Object.keys(friedensRegler)) delete friedensRegler[key];
  panelMeldung = null;
  panelSig = '';
  farbenKey = '';
  farben = {};
}

function karteAktualisieren(z: MpZustand): void {
  const refs = raumRefs;
  if (!refs) return;
  const state = z.stand?.spielstand ?? null;
  const mein = (z.meinLand || '').toUpperCase();
  if (state) {
    const key = `${z.stand?.version ?? 0}:${mein}:${Object.keys(state.nations).length}`;
    if (key !== farbenKey) {
      farbenKey = key;
      farben = buildNationColors(Object.keys(state.nations), mein || 'DE');
    }
  }
  for (const [countryId, node] of refs.countryNodes) {
    let fill = '#26344f';
    if (state) {
      const cap = capitalCityByCountry.get(countryId);
      const owner = cap ? state.cities[cap]?.ownerId : null;
      if (owner) fill = farben[owner] ?? '#33405c';
    }
    node.setAttribute('fill', fill);
  }
  for (const [cityId, node] of refs.cityNodes) {
    const cs = state?.cities[cityId];
    node.dot.setAttribute('fill', cs ? farben[cs.ownerId] ?? '#f8fafc' : '#f8fafc');
    node.dot.classList.toggle('is-selected', cityId === selectedCityId);
    node.dot.classList.toggle('is-own', Boolean(cs && mein && cs.ownerId === mein));
  }
}

async function sendeBefehl(command: Command, erfolgText = 'Befehl gesendet.'): Promise<boolean> {
  const ok = await steuerung.befehlSenden(command);
  panelMeldung = ok
    ? { text: erfolgText, ok: true }
    : { text: steuerung.zustand().fehler ?? 'Befehl konnte nicht gesendet werden.', ok: false };
  panelSig = '';
  renderRaumPanel(steuerung.zustand());
  return ok;
}

function aktualisierePanel(): void {
  panelSig = '';
  renderRaumPanel(steuerung.zustand());
}

/** Ausgegrauter Knopf mit Grund als sichtbarem Text (wie im Einzelspieler). */
function baueAktion(
  parent: HTMLElement,
  text: string,
  testId: string,
  enabled: boolean,
  reason: string | null,
  onClick: () => void,
  primary = false,
): HTMLButtonElement {
  const btn = button(
    text,
    `ek-mp-btn ek-mp-btn--small ${primary ? 'ek-mp-btn--primary' : 'ek-mp-btn--ghost'}`,
    testId,
  );
  btn.disabled = !enabled;
  if (!enabled && reason) btn.title = reason;
  btn.addEventListener('click', () => {
    if (!enabled) return;
    onClick();
  });
  parent.appendChild(btn);
  if (!enabled && reason) {
    const grund = el('p', 'ek-mp-reason', `${testId}-reason`);
    grund.textContent = reason;
    parent.appendChild(grund);
  }
  return btn;
}

function baueEinheitenWahl(parent: HTMLElement, state: GameState, fromCityId: string): void {
  if (!truppenModus) return;
  const city = state.cities[fromCityId];
  if (!city) return;
  const lage = truppenWahlLage(state, city.ownerId, fromCityId, truppenModus.auswahl);
  if (!lage) return;
  if (lage.einheiten.length === 0) {
    const leer = el('p', 'ek-mp-empty', 'ek-mp-troops-empty');
    leer.textContent = `Keine Truppen in ${city.name}. Baue zuerst Truppen.`;
    parent.appendChild(leer);
    return;
  }
  const box = el('div', 'ek-mp-troop-picker', 'ek-mp-troop-picker');
  for (const eintrag of lage.einheiten) {
    const row = el('div', 'ek-mp-troop-row', `ek-mp-troop-row-${eintrag.unit}`);
    const nameEl = el('span', 'ek-mp-troop-name');
    nameEl.textContent = eintrag.name;
    const aktuell = truppenModus.auswahl[eintrag.unit] ?? 0;
    const minus = button('−', 'ek-mp-step-btn', `ek-mp-troop-minus-${eintrag.unit}`);
    minus.setAttribute('aria-label', `${eintrag.name} weniger`);
    minus.disabled = aktuell <= 0;
    minus.addEventListener('click', () => {
      if (!truppenModus) return;
      truppenModus.auswahl = auswahlAendern(state, fromCityId, truppenModus.auswahl, eintrag.unit, -1);
      aktualisierePanel();
    });
    const wert = el('span', 'ek-mp-troop-count', `ek-mp-troop-count-${eintrag.unit}`);
    wert.textContent = `${aktuell} / ${eintrag.anzahl}`;
    const plus = button('+', 'ek-mp-step-btn', `ek-mp-troop-plus-${eintrag.unit}`);
    plus.setAttribute('aria-label', `${eintrag.name} mehr`);
    plus.disabled = aktuell >= eintrag.anzahl;
    plus.addEventListener('click', () => {
      if (!truppenModus) return;
      truppenModus.auswahl = auswahlAendern(state, fromCityId, truppenModus.auswahl, eintrag.unit, 1);
      aktualisierePanel();
    });
    row.append(nameEl, minus, wert, plus);
    box.appendChild(row);
  }
  parent.appendChild(box);
  const alle = button('Alle', 'ek-mp-btn ek-mp-btn--ghost ek-mp-btn--small', 'ek-mp-troop-all');
  alle.disabled = lage.gesamt >= lage.einheiten.reduce((sum, e) => sum + e.anzahl, 0);
  alle.addEventListener('click', () => {
    if (!truppenModus) return;
    truppenModus.auswahl = alleEinheitenWaehlen(state, fromCityId);
    aktualisierePanel();
  });
  parent.appendChild(alle);
  const info = el('p', 'ek-mp-note', 'ek-mp-troop-selected');
  info.textContent = lage.gesamt > 0 ? `Ausgewählt: ${describeUnits(lage.auswahl)}` : 'Noch keine Einheiten gewählt.';
  parent.appendChild(info);
}

async function sendeTruppenAuftrag(
  state: GameState,
  nationId: string,
  fromCityId: string,
  toCityId: string,
): Promise<void> {
  if (!truppenModus) return;
  const auswahl = { ...truppenModus.auswahl };
  const pruefung = truppenAuftragPruefen(state, nationId, fromCityId, toCityId, auswahl);
  if (!pruefung.ok || !pruefung.command) {
    panelMeldung = { text: pruefung.reason ?? 'Das geht gerade nicht.', ok: false };
    aktualisierePanel();
    return;
  }
  const zielName = state.cities[toCityId]?.name ?? toCityId;
  const anzahl = describeUnits(auswahl);
  const tage = pruefung.ticks ?? 0;
  const tagText = `${tage} ${tage === 1 ? 'Tag' : 'Tage'}`;
  const text = pruefung.command.type === 'attackCity'
    ? `${anzahl} greifen ${zielName} an. Ankunft in ${tagText}.`
    : `${anzahl} nach ${zielName} geschickt. Ankunft in ${tagText}.`;
  const ok = await sendeBefehl(pruefung.command, text);
  if (ok) {
    truppenModus = null;
    aktualisierePanel();
  }
}

function baueZielZeile(
  parent: HTMLElement,
  state: GameState,
  nationId: string,
  fromCityId: string,
  ziel: RaumTruppenZiel,
): void {
  const tagText = ziel.ticks !== null ? ` · ${ziel.ticks} ${ziel.ticks === 1 ? 'Tag' : 'Tage'}` : '';
  const label = ziel.art === 'attack' ? 'Angreifen' : 'Truppen schicken';
  const wrap = el('div', 'ek-mp-target');
  baueAktion(
    wrap,
    `${label} · ${ziel.toName}${tagText}`,
    `ek-mp-target-${ziel.toCityId}`,
    ziel.erreichbar,
    ziel.reason,
    () => void sendeTruppenAuftrag(state, nationId, fromCityId, ziel.toCityId),
    ziel.art === 'attack',
  );
  if (ziel.erreichbar) {
    const sub = el('p', 'ek-mp-note');
    sub.textContent = `Ziel: ${ziel.ownerName}`;
    wrap.appendChild(sub);
  }
  parent.appendChild(wrap);
}

function renderTruppenVonStadt(parent: HTMLElement, state: GameState, nation: NationState, city: GameState['cities'][string]): void {
  if (!truppenModus) return;
  const lage: RaumTruppenWahl | null = truppenWahlLage(state, nation.id, city.id, truppenModus.auswahl);
  if (!lage) return;
  const titel = el('p', 'ek-mp-section-title');
  titel.textContent = `Truppen von ${city.name}`;
  parent.appendChild(titel);
  const hinweis = el('p', 'ek-mp-note');
  hinweis.textContent = 'Eigene Stadt als Ziel = Truppen schicken. Fremde Stadt im Krieg = Angreifen. Wähle Einheiten und dann ein Ziel.';
  parent.appendChild(hinweis);

  baueEinheitenWahl(parent, state, city.id);

  const erreichbar = lage.ziele.filter((ziel) => ziel.erreichbar).length;
  const zielTitel = el('p', 'ek-mp-section-title', 'ek-mp-targets-title');
  zielTitel.textContent = `Ziele (${erreichbar})`;
  parent.appendChild(zielTitel);
  if (lage.ziele.length === 0) {
    const leer = el('p', 'ek-mp-empty');
    leer.textContent = 'Keine Ziele in Reichweite. Erkläre Krieg oder baue mehr Truppen.';
    parent.appendChild(leer);
  }
  for (const ziel of lage.ziele) baueZielZeile(parent, state, nation.id, city.id, ziel);

  const abbrechen = button('Abbrechen', 'ek-mp-btn ek-mp-btn--ghost ek-mp-btn--small', 'ek-mp-troops-cancel');
  abbrechen.addEventListener('click', () => {
    truppenModus = null;
    panelMeldung = null;
    aktualisierePanel();
  });
  parent.appendChild(abbrechen);
}

function renderAngriffZiel(parent: HTMLElement, state: GameState, nation: NationState, zielCity: GameState['cities'][string]): void {
  if (truppenModus && truppenModus.zielCityId === zielCity.id) {
    const titel = el('p', 'ek-mp-section-title');
    titel.textContent = `Angriff auf ${zielCity.name}`;
    parent.appendChild(titel);
    if (!truppenModus.fromCityId) {
      const hinweis = el('p', 'ek-mp-note');
      hinweis.textContent = 'Wähle eine eigene Stadt mit Truppen als Ausgangspunkt.';
      parent.appendChild(hinweis);
      const quellen = angriffQuellen(state, nation.id, zielCity.id);
      if (quellen.length === 0) {
        const leer = el('p', 'ek-mp-empty', 'ek-mp-attack-empty');
        leer.textContent = 'Keine eigenen Städte mit Truppen.';
        parent.appendChild(leer);
      }
      for (const quelle of quellen) {
        const btn = button(`${quelle.fromName} · ${quelle.gesamt} Truppen`, 'ek-mp-btn ek-mp-btn--ghost ek-mp-btn--small', `ek-mp-attack-from-${quelle.fromCityId}`);
        btn.addEventListener('click', () => {
          if (!truppenModus) return;
          truppenModus.fromCityId = quelle.fromCityId;
          truppenModus.auswahl = {};
          aktualisierePanel();
        });
        parent.appendChild(btn);
      }
      const abbrechen = button('Abbrechen', 'ek-mp-btn ek-mp-btn--ghost ek-mp-btn--small', 'ek-mp-attack-cancel');
      abbrechen.addEventListener('click', () => {
        truppenModus = null;
        panelMeldung = null;
        aktualisierePanel();
      });
      parent.appendChild(abbrechen);
      return;
    }
    const quelle = state.cities[truppenModus.fromCityId];
    if (!quelle) {
      truppenModus = null;
      return;
    }
    const hinweis = el('p', 'ek-mp-note');
    hinweis.textContent = `Von ${quelle.name}: Einheiten wählen und angreifen.`;
    parent.appendChild(hinweis);
    baueEinheitenWahl(parent, state, quelle.id);
    const pruefung = truppenAuftragPruefen(state, nation.id, quelle.id, zielCity.id, truppenModus.auswahl);
    baueAktion(
      parent,
      'Angreifen',
      'ek-mp-attack-confirm',
      pruefung.ok,
      pruefung.reason,
      () => void sendeTruppenAuftrag(state, nation.id, quelle.id, zielCity.id),
      true,
    );
    const andere = button('Andere Stadt', 'ek-mp-btn ek-mp-btn--ghost ek-mp-btn--small', 'ek-mp-attack-other');
    andere.addEventListener('click', () => {
      if (!truppenModus) return;
      truppenModus.fromCityId = null;
      truppenModus.auswahl = {};
      aktualisierePanel();
    });
    parent.appendChild(andere);
    const abbrechen = button('Abbrechen', 'ek-mp-btn ek-mp-btn--ghost ek-mp-btn--small', 'ek-mp-attack-cancel');
    abbrechen.addEventListener('click', () => {
      truppenModus = null;
      panelMeldung = null;
      aktualisierePanel();
    });
    parent.appendChild(abbrechen);
    return;
  }

  const lage = angriffZielLage(state, nation.id, zielCity.id);
  const wrap = el('div', 'ek-mp-target ek-mp-target--attack');
  const titel = el('p', 'ek-mp-section-title');
  titel.textContent = 'Angreifen';
  wrap.appendChild(titel);
  baueAktion(
    wrap,
    `Angreifen · ${zielCity.name}`,
    'ek-mp-attack-target',
    lage.enabled,
    lage.reason,
    () => {
      truppenModus = { fromCityId: null, auswahl: {}, zielCityId: zielCity.id };
      panelMeldung = null;
      aktualisierePanel();
    },
    true,
  );
  parent.appendChild(wrap);
}

function baueStadtPanel(panel: HTMLElement, state: GameState, z: MpZustand, cityId: string): void {
  const city = state.cities[cityId];
  if (!city) return;
  const mein = (z.meinLand || '').toUpperCase();
  const isOwn = city.ownerId === mein;
  const owner = state.nations[city.ownerId];
  const nation = state.nations[mein];

  const wrapper = el('div', 'ek-mp-city-panel');

  const head = el('div', 'ek-mp-panel-head');
  const titleWrap = el('div', 'ek-mp-panel-title');
  const name = el('h3', 'ek-mp-panel-name', 'ek-mp-city-name');
  name.textContent = city.name;
  const sub = el('p', 'ek-mp-panel-sub', 'ek-mp-city-owner');
  sub.textContent = isOwn ? 'Dein Land' : `Besitzer: ${owner ? owner.name : city.ownerId}`;
  titleWrap.append(name, sub);
  const close = button('✕', 'ek-mp-icon-btn ek-mp-icon-btn--small', 'ek-mp-city-close');
  close.setAttribute('aria-label', 'Stadt schließen');
  close.addEventListener('click', () => {
    selectedCityId = null;
    truppenModus = null;
    panelMeldung = null;
    panelSig = '';
    renderRaum(steuerung.zustand());
  });
  head.append(titleWrap, close);
  wrapper.appendChild(head);

  const summary = citySummary(city);
  const stats = el('p', 'ek-mp-stats', 'ek-mp-city-stats');
  stats.textContent = `Stufe ${city.level} · Einkommen ${summary.income}/Tag · Verteidigung ${city.defense} (+${summary.defenseBonusPct} %) · Truppen: ${describeUnits(city.units)}`;
  wrapper.appendChild(stats);

  if (!isOwn) {
    if (nation) renderAngriffZiel(wrapper, state, nation, city);
    const note = el('p', 'ek-mp-empty');
    note.textContent = 'Fremde Stadt: Bauen kannst du nur in deinen eigenen Städten.';
    wrapper.appendChild(note);
  } else if (nation) {
    if (truppenModus && truppenModus.fromCityId === city.id && !truppenModus.zielCityId) {
      renderTruppenVonStadt(wrapper, state, nation, city);
    } else {
      if (truppenModus && truppenModus.fromCityId === city.id) truppenModus = null;
      const actions = el('div', 'ek-mp-actions');
      const upgrade = cityUpgradeOffer(nation, city);
      const upgradeBtn = button(
        upgrade.atMax ? 'Ausbau: Maximalstufe' : `Ausbauen · ${upgrade.cost} Geld`,
        'ek-mp-btn ek-mp-btn--primary ek-mp-btn--small',
        'ek-mp-upgrade-city',
      );
      upgradeBtn.disabled = !upgrade.enabled;
      if (upgrade.reason) upgradeBtn.title = upgrade.reason;
      upgradeBtn.addEventListener('click', () => void sendeBefehl({ type: 'upgradeCity', cityId: city.id }));

      const defense = defenseUpgradeOffer(nation, city);
      const defenseBtn = button(
        defense.atMax ? 'Verteidigung: Maximalstufe' : `Verteidigung · ${defense.cost} Geld`,
        'ek-mp-btn ek-mp-btn--ghost ek-mp-btn--small',
        'ek-mp-upgrade-defense',
      );
      defenseBtn.disabled = !defense.enabled;
      if (defense.reason) defenseBtn.title = defense.reason;
      defenseBtn.addEventListener('click', () => void sendeBefehl({ type: 'upgradeDefense', cityId: city.id }));

      actions.append(upgradeBtn, defenseBtn);
      wrapper.appendChild(actions);

      const bestand = totalUnits(city.units);
      const troopWrap = el('div', 'ek-mp-troop-start');
      baueAktion(
        troopWrap,
        'Truppen schicken',
        'ek-mp-troops',
        bestand > 0,
        bestand > 0 ? null : `Keine Truppen in ${city.name}. Baue zuerst Truppen.`,
        () => {
          truppenModus = { fromCityId: city.id, auswahl: {}, zielCityId: null };
          panelMeldung = null;
          aktualisierePanel();
        },
        true,
      );
      wrapper.appendChild(troopWrap);

      const armyTitle = el('p', 'ek-mp-section-title');
      armyTitle.textContent = 'Truppen bauen';
      wrapper.appendChild(armyTitle);
      const army = el('div', 'ek-mp-army', 'ek-mp-army');
      for (const offer of unitBuildOffers(nation, city)) {
        const btn = el('button', 'ek-mp-unit-btn', `ek-mp-build-${offer.unit}`);
        btn.type = 'button';
        btn.disabled = !offer.enabled;
        if (offer.reason) btn.title = offer.reason;
        const unitName = el('strong', 'ek-mp-unit-name');
        unitName.textContent = offer.name;
        const unitCost = el('span', 'ek-mp-unit-cost');
        unitCost.textContent = `${offer.money} Geld · ${formatNumber(offer.manpower)} Mann · ${offer.ticks} ${offer.ticks === 1 ? 'Tag' : 'Tage'}`;
        btn.append(unitName, unitCost);
        btn.addEventListener('click', () =>
          void sendeBefehl({ type: 'buildUnit', cityId: city.id, unit: offer.unit, count: 1 }),
        );
        army.appendChild(btn);
      }
      wrapper.appendChild(army);
    }
  }

  panel.appendChild(wrapper);
}

function renderDiplomatiePanel(panel: HTMLElement, state: GameState, z: MpZustand): void {
  const mein = (z.meinLand || '').toUpperCase();
  const nation = state.nations[mein];
  if (!nation) {
    const p = el('p', 'ek-mp-empty');
    p.textContent = 'Dein Land ist nicht aktiv.';
    panel.appendChild(p);
    return;
  }
  const liste = diplomatieRaumListe(state, mein, friedensRegler);
  if (!diplomatieZielId) {
    const kopf = el('p', 'ek-mp-note', 'ek-mp-diplo-hint');
    kopf.textContent = `Politik-Macht: ${formatNumber(nation.politicalPower)}. Wähle ein Land für Krieg, Frieden oder Bündnis.`;
    panel.appendChild(kopf);
    for (const eintrag of liste) {
      const row = el('button', 'ek-mp-diplo-row', `ek-mp-diplo-${eintrag.landId}`);
      row.type = 'button';
      row.disabled = eintrag.ausgeschieden;
      const flag = el('span', 'ek-mp-diplo-flag');
      flag.setAttribute('aria-hidden', 'true');
      flag.textContent = mpLandFlag(eintrag.landId);
      const text = el('span', 'ek-mp-diplo-text');
      const name = el('strong', 'ek-mp-diplo-name');
      name.textContent = eintrag.name;
      const meta = el('span', 'ek-mp-diplo-meta');
      meta.textContent = eintrag.ausgeschieden
        ? 'Ausgeschieden'
        : `${statusName(eintrag.status)} · Vertrauen ${eintrag.trust}${eintrag.frieden.eingehendesAngebot || eintrag.buendnis.angebotVomGegenueber ? ' · Angebot offen' : ''}`;
      text.append(name, meta);
      const badge = el('span', `ek-mp-status ek-mp-status--${eintrag.status}`, `ek-mp-diplo-status-${eintrag.landId}`);
      badge.textContent = eintrag.ausgeschieden ? 'Aus' : statusName(eintrag.status);
      row.append(flag, text, badge);
      row.addEventListener('click', () => {
        if (eintrag.ausgeschieden) return;
        diplomatieZielId = eintrag.landId;
        panelMeldung = null;
        panelSig = '';
        renderRaumPanel(steuerung.zustand());
        raumRefs?.panel.scrollTo({ top: 0 });
      });
      panel.appendChild(row);
    }
    return;
  }

  const eintrag = liste.find((l) => l.landId === diplomatieZielId);
  if (!eintrag) {
    diplomatieZielId = null;
    renderDiplomatiePanel(panel, state, z);
    return;
  }
  const zielId = eintrag.landId;
  const back = button('← Alle Länder', 'ek-mp-btn ek-mp-btn--ghost ek-mp-btn--small', 'ek-mp-diplo-back');
  back.addEventListener('click', () => {
    diplomatieZielId = null;
    panelMeldung = null;
    panelSig = '';
    renderRaumPanel(steuerung.zustand());
    raumRefs?.panel.scrollTo({ top: 0 });
  });
  panel.appendChild(back);

  const detail = el('div', 'ek-mp-diplo-detail');
  const head = el('div', 'ek-mp-panel-head');
  const flag = el('span', 'ek-mp-diplo-flag');
  flag.setAttribute('aria-hidden', 'true');
  flag.textContent = mpLandFlag(zielId);
  const headText = el('div', 'ek-mp-panel-title');
  const name = el('h3', 'ek-mp-panel-name', 'ek-mp-diplo-detail-name');
  name.textContent = eintrag.name;
  const meta = el('p', 'ek-mp-panel-sub', 'ek-mp-diplo-detail-meta');
  meta.textContent = eintrag.ausgeschieden
    ? 'Ausgeschieden'
    : `${statusName(eintrag.status)} · Vertrauen ${eintrag.trust} · Macht ${formatNumber(nation.politicalPower)}`;
  headText.append(name, meta);
  head.append(flag, headText);
  detail.appendChild(head);

  // Krieg
  const kriegTitel = el('p', 'ek-mp-section-title');
  kriegTitel.textContent = 'Krieg';
  detail.appendChild(kriegTitel);
  baueAktion(
    detail,
    `Krieg erklären (${PP_COST_DECLARE_WAR} Macht)`,
    'ek-mp-declare-war',
    eintrag.krieg.enabled,
    eintrag.krieg.reason,
    () => void sendeBefehl(raumBefehle.krieg(zielId), `Krieg gegen ${eintrag.name} erklärt.`),
  );

  // Frieden
  const friedenTitel = el('p', 'ek-mp-section-title');
  friedenTitel.textContent = 'Frieden';
  detail.appendChild(friedenTitel);
  if (eintrag.frieden.eingehendesAngebot) {
    const angebot = eintrag.frieden.eingehendesAngebot;
    const note = el('p', 'ek-mp-note ek-mp-note--wichtig', 'ek-mp-peace-incoming');
    const betrag = reparationsBetrag(state, zielId, angebot.reparationsPct);
    note.textContent = `${eintrag.name} bietet Frieden an: ${angebot.reparationsPct} % Reparationen (${formatNumber(betrag)} Geld).`;
    detail.appendChild(note);
    const antwort = el('div', 'ek-mp-actions');
    baueAktion(
      antwort,
      'Frieden annehmen',
      'ek-mp-peace-accept',
      eintrag.frieden.annehmen.enabled,
      eintrag.frieden.annehmen.reason,
      () => void sendeBefehl(raumBefehle.friedenAntwort(zielId, true), `Frieden mit ${eintrag.name} geschlossen.`),
      true,
    );
    baueAktion(
      antwort,
      'Ablehnen',
      'ek-mp-peace-reject',
      eintrag.frieden.ablehnen.enabled,
      eintrag.frieden.ablehnen.reason,
      () => void sendeBefehl(raumBefehle.friedenAntwort(zielId, false), `Friedensangebot von ${eintrag.name} abgelehnt.`),
    );
    detail.appendChild(antwort);
  }
  if (eintrag.frieden.eigenesAngebot) {
    const eigen = el('p', 'ek-mp-note', 'ek-mp-peace-outgoing');
    eigen.textContent = `Dein Friedensangebot läuft: ${eintrag.frieden.eigenesAngebot.reparationsPct} % Reparationen (bis Tick ${eintrag.frieden.eigenesAngebot.expiresTick}).`;
    detail.appendChild(eigen);
  }

  const pctStart = eintrag.reparationsPct;
  const reglerWrap = el('div', 'ek-mp-regler-wrap');
  const reglerLabel = el('label', 'ek-mp-regler-label');
  reglerLabel.setAttribute('for', 'ek-mp-frieden-regler');
  reglerLabel.textContent = `Reparationen: ${pctStart} % (${formatNumber(eintrag.reparationsSumme)} Geld)`;
  const regler = el('input', 'ek-mp-regler', 'ek-mp-reparations');
  regler.type = 'range';
  regler.id = 'ek-mp-frieden-regler';
  regler.min = '0';
  regler.max = String(MAX_REPARATIONS_PCT);
  regler.step = '1';
  regler.value = String(pctStart);
  regler.disabled = !eintrag.frieden.imKrieg;
  regler.setAttribute('aria-label', 'Reparationen in Prozent');
  reglerWrap.append(reglerLabel, regler);
  detail.appendChild(reglerWrap);

  const angebotBtn = el('button', 'ek-mp-btn ek-mp-btn--small ek-mp-btn--ghost', 'ek-mp-peace-offer');
  angebotBtn.type = 'button';
  const angebotGrund = el('p', 'ek-mp-reason', 'ek-mp-peace-offer-reason');
  const syncAngebot = (): void => {
    const pct = Math.max(0, Math.min(MAX_REPARATIONS_PCT, Number(regler.value) || 0));
    friedensRegler[zielId] = pct;
    const lage = friedensAngebotPruefen(state, mein, zielId, pct);
    reglerLabel.textContent = `Reparationen: ${pct} % (${formatNumber(lage.betrag)} Geld)`;
    angebotBtn.textContent = `Frieden anbieten (${pct} %, ${PP_COST_OFFER_PEACE} Macht)`;
    angebotBtn.disabled = !lage.enabled;
    angebotBtn.title = lage.reason ?? '';
    angebotGrund.textContent = lage.enabled ? '' : lage.reason ?? '';
    angebotGrund.hidden = lage.enabled;
  };
  regler.addEventListener('input', syncAngebot);
  angebotBtn.addEventListener('click', () => {
    const pct = Math.max(0, Math.min(MAX_REPARATIONS_PCT, Number(regler.value) || 0));
    const lage = friedensAngebotPruefen(state, mein, zielId, pct);
    if (!lage.enabled || !lage.command) return;
    void sendeBefehl(lage.command, `Frieden angeboten: ${pct} % Reparationen.`);
  });
  detail.append(angebotBtn, angebotGrund);
  syncAngebot();

  // Bündnis
  const buendnisTitel = el('p', 'ek-mp-section-title');
  buendnisTitel.textContent = 'Bündnis';
  detail.appendChild(buendnisTitel);
  if (eintrag.buendnis.angebotVomGegenueber) {
    const antwort = el('div', 'ek-mp-actions');
    baueAktion(
      antwort,
      'Bündnis annehmen',
      'ek-mp-alliance-accept',
      eintrag.buendnis.annehmen.enabled,
      eintrag.buendnis.annehmen.reason,
      () => void sendeBefehl(raumBefehle.buendnisAntwort(zielId, true), `Bündnis mit ${eintrag.name} geschlossen.`),
      true,
    );
    baueAktion(
      antwort,
      'Bündnis ablehnen',
      'ek-mp-alliance-reject',
      eintrag.buendnis.ablehnen.enabled,
      eintrag.buendnis.ablehnen.reason,
      () => void sendeBefehl(raumBefehle.buendnisAntwort(zielId, false), `Bündnisangebot von ${eintrag.name} abgelehnt.`),
    );
    detail.appendChild(antwort);
  }
  if (eintrag.buendnis.angebotVonMir && eintrag.buendnis.angebotLaeuftBisTick !== null) {
    const laeuft = el('p', 'ek-mp-note', 'ek-mp-alliance-outgoing');
    laeuft.textContent = `Dein Bündnisangebot läuft bis Tick ${eintrag.buendnis.angebotLaeuftBisTick}.`;
    detail.appendChild(laeuft);
  }
  baueAktion(
    detail,
    `Bündnis anbieten (${PP_COST_OFFER_ALLIANCE} Macht)`,
    'ek-mp-alliance-offer',
    eintrag.buendnis.enabled,
    eintrag.buendnis.reason,
    () => void sendeBefehl(raumBefehle.buendnis(zielId), `Bündnis mit ${eintrag.name} angeboten.`),
  );
  panel.appendChild(detail);
}

function renderForschungPanel(panel: HTMLElement, state: GameState, z: MpZustand): void {
  const mein = (z.meinLand || '').toUpperCase();
  const nation = state.nations[mein];
  if (!nation) {
    const p = el('p', 'ek-mp-empty');
    p.textContent = 'Dein Land ist nicht aktiv.';
    panel.appendChild(p);
    return;
  }
  const lage = forschungRaumLage(state, mein);
  const kopf = el('p', 'ek-mp-note', 'ek-mp-research-hint');
  kopf.textContent = `Geld: ${formatNumber(nation.money)}. Es läuft immer nur eine Forschung.`;
  panel.appendChild(kopf);

  if (lage.laufend) {
    const box = el('div', 'ek-mp-tech-card ek-mp-tech-card--aktiv', 'ek-mp-research-current');
    const head = el('div', 'ek-mp-tech-head');
    const name = el('strong', 'ek-mp-tech-name');
    name.textContent = `Läuft: ${lage.laufend.name}`;
    const rest = el('span', 'ek-mp-tech-status', 'ek-mp-research-remaining');
    rest.textContent = `noch ${lage.laufend.ticksLeft} ${lage.laufend.ticksLeft === 1 ? 'Tag' : 'Tage'}`;
    head.append(name, rest);
    const bar = el('div', 'ek-mp-progress');
    const fill = el('div', 'ek-mp-progress-bar');
    fill.style.width = `${lage.laufend.prozent}%`;
    bar.appendChild(fill);
    const desc = el('p', 'ek-mp-tech-desc');
    desc.textContent = `${lage.laufend.beschreibung} · ${lage.laufend.prozent} %`;
    box.append(head, bar, desc);
    panel.appendChild(box);
  } else {
    const idle = el('p', 'ek-mp-note', 'ek-mp-research-idle');
    idle.textContent = 'Keine Forschung aktiv. Starte unten eine Technik.';
    panel.appendChild(idle);
  }
  if (lage.erforscht.length > 0) {
    const done = el('p', 'ek-mp-note', 'ek-mp-research-done');
    done.textContent = `Erforscht: ${lage.erforscht.join(', ')}`;
    panel.appendChild(done);
  }

  const liste = el('div', 'ek-mp-tech-liste', 'ek-mp-research-list');
  for (const tech of lage.techniken) {
    const card = el(
      'div',
      `ek-mp-tech-card${tech.erforscht ? ' ek-mp-tech-card--done' : ''}${tech.laeuft ? ' ek-mp-tech-card--aktiv' : ''}`.trim(),
      `ek-mp-tech-${tech.techId}`,
    );
    const head = el('div', 'ek-mp-tech-head');
    const name = el('strong', 'ek-mp-tech-name');
    name.textContent = tech.name;
    const status = el('span', 'ek-mp-tech-status');
    status.textContent = tech.erforscht ? 'Erforscht' : tech.laeuft ? 'Läuft' : `${tech.ticks} Tage`;
    head.append(name, status);
    const desc = el('p', 'ek-mp-tech-desc');
    desc.textContent = tech.description;
    const cost = el('p', 'ek-mp-tech-cost');
    cost.textContent = `${tech.cost} Geld`;
    card.append(head, desc, cost);
    if (!tech.erforscht && !tech.laeuft) {
      baueAktion(
        card,
        'Forschung starten',
        `ek-mp-research-start-${tech.techId}`,
        tech.enabled,
        tech.reason,
        () => void sendeBefehl(forschungsStartBefehl(tech.techId), `Forschung ${tech.name} gestartet.`),
        true,
      );
    }
    liste.appendChild(card);
  }
  panel.appendChild(liste);
}

function haengeMeldungenAn(parent: HTMLElement, z: MpZustand): void {
  if (panelMeldung) {
    const msg = el('p', `ek-mp-msg ${panelMeldung.ok ? 'is-ok' : 'is-error'}`, 'ek-mp-panel-msg');
    msg.setAttribute('role', 'status');
    msg.textContent = panelMeldung.text;
    parent.appendChild(msg);
  }
  if (z.fehler) {
    const msg = el('p', 'ek-mp-msg is-error', 'ek-mp-panel-fehler');
    msg.setAttribute('role', 'alert');
    msg.textContent = z.fehler;
    parent.appendChild(msg);
  }
}

function renderRaumPanel(z: MpZustand): void {
  const refs = raumRefs;
  if (!refs) return;
  const state = z.stand?.spielstand ?? null;
  for (const tabBtn of Array.from(refs.tabBar.querySelectorAll<HTMLButtonElement>('button'))) {
    const aktiv = tabBtn.dataset.tab === panelTab;
    tabBtn.classList.toggle('is-active', aktiv);
    tabBtn.setAttribute('aria-selected', aktiv ? 'true' : 'false');
  }
  const sig = JSON.stringify([
    panelTab,
    selectedCityId,
    truppenModus,
    diplomatieZielId,
    friedensRegler,
    z.stand?.version ?? null,
    z.stand?.tick ?? null,
    z.meinLand,
    z.fehler,
    panelMeldung,
  ]);
  if (sig === panelSig) return;
  panelSig = sig;
  refs.panel.replaceChildren();

  const letztesEreignis = state && state.events.length > 0 ? state.events[state.events.length - 1]?.text : null;
  if (letztesEreignis) {
    const ticker = el('p', 'ek-mp-event', 'ek-mp-event');
    ticker.textContent = letztesEreignis;
    refs.panel.appendChild(ticker);
  }

  if (!state) {
    const p = el('p', 'ek-mp-empty', 'ek-mp-panel-empty');
    p.textContent = 'Warte auf den ersten Spielstand. Das dauert nur einen Moment.';
    refs.panel.appendChild(p);
    haengeMeldungenAn(refs.panel, z);
    return;
  }

  if (panelTab === 'diplomatie') {
    renderDiplomatiePanel(refs.panel, state, z);
    haengeMeldungenAn(refs.panel, z);
    return;
  }
  if (panelTab === 'forschung') {
    renderForschungPanel(refs.panel, state, z);
    haengeMeldungenAn(refs.panel, z);
    return;
  }

  if (!selectedCityId || !state.cities[selectedCityId]) {
    const p = el('p', 'ek-mp-empty', 'ek-mp-panel-hint');
    p.textContent = 'Tippe auf eine Stadt. Dein Land und deine Städte sind gold markiert.';
    refs.panel.appendChild(p);
    haengeMeldungenAn(refs.panel, z);
    return;
  }

  baueStadtPanel(refs.panel, state, z, selectedCityId);
  haengeMeldungenAn(refs.panel, z);
}

function renderRaum(z: MpZustand): void {
  if (!root) return;
  const key = `raum:${z.code ?? ''}`;
  if (screenKey !== key) {
    baueRaum(z);
    screenKey = key;
  }
  const refs = raumRefs;
  if (!refs) return;
  const state = z.stand?.spielstand ?? null;

  refs.codeEl.textContent = z.code ?? '';
  refs.dayEl.textContent = state ? `Tag ${state.tick + 1}` : 'Wartet';
  refs.connEl.textContent = mpVerbindungText(z.verbindung);
  refs.connEl.classList.toggle('is-online', z.verbindung === 'online');
  refs.connEl.classList.toggle('is-offline', z.verbindung === 'offline');
  refs.reconnectBtn.disabled = z.beschaeftigt;
  refs.reconnectBtn.hidden = z.verbindung === 'online' && !z.fehler;

  if (z.fehler) refs.msgEl.textContent = z.fehler;
  else if (z.hinweis) refs.msgEl.textContent = z.hinweis;
  else if (z.verbindung === 'offline') refs.msgEl.textContent = 'Verbindung weg. Wir verbinden uns neu, sobald das Netz da ist.';
  else if (z.verbindung === 'verbinde') refs.msgEl.textContent = 'Verbindung wird hergestellt …';
  else refs.msgEl.textContent = '';
  refs.msgEl.classList.toggle('is-error', Boolean(z.fehler) || z.verbindung === 'offline');

  karteAktualisieren(z);
  renderRaumPanel(z);
}

// --- Hauptablauf -------------------------------------------------------------

function render(): void {
  if (!root) return;
  const z = steuerung.zustand();
  if (z.ansicht === 'aus') {
    root.hidden = true;
    root.replaceChildren();
    screenKey = '';
    formularRefs = null;
    raumRefs = null;
    lobbySig = '';
    panelSig = '';
    return;
  }
  root.hidden = false;
  const ansicht: MpAnsicht = z.ansicht;
  if (ansicht === 'formular') renderFormular(z);
  else if (ansicht === 'lobby') renderLobby(z);
  else renderRaum(z);
}

/** Baut den Mehrspieler-Knopf und die Overlay-Ebene auf. Einmal nach dem Laden aufrufen. */
export function starteMehrspielerUi(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (document.getElementById('ek-mp')) return;

  const env = import.meta.env as unknown as Record<string, string | undefined>;
  const konfig = leseMpKonfig(env);
  let client: EuropaSupabaseClient | null = null;
  let konfigMeldung = konfig.meldung;
  if (konfig.bereit) {
    try {
      client = erstelleEchtenClient(konfig.url, konfig.anonKey);
    } catch (fehler) {
      console.error('Mehrspieler-Client konnte nicht starten:', fehler);
      client = null;
      konfigMeldung = 'Mehrspieler konnte nicht gestartet werden. Bitte Seite neu laden.';
    }
  }

  function setzeHash(code: string | null): void {
    const basis = `${window.location.pathname}${window.location.search}`;
    const ziel = code ? `${basis}#/raum/${code}` : basis;
    const jetzt = `${basis}${window.location.hash}`;
    if (jetzt !== ziel) {
      try {
        window.history.replaceState(null, '', ziel);
      } catch {
        // Adresse laesst sich nicht aendern: egal, der Raum laeuft trotzdem.
      }
    }
  }

  steuerung = erstelleMpSteuerung({
    client,
    konfigMeldung,
    speicher: karteBasis(),
    basisUrl: () => window.location.href,
    onRaumcode: (code) => setzeHash(code),
  });

  root = el('div', 'ek-mp', 'ek-mp');
  root.id = 'ek-mp';
  root.hidden = true;
  document.body.appendChild(root);

  const karte = document.querySelector<HTMLElement>('.ek-start-card');
  if (karte && !document.getElementById('ek-mp-open-btn')) {
    const openBtn = button('Mit Freunden spielen', 'ek-btn ek-btn--primary ek-mp-start-btn', 'ek-mp-open-btn');
    openBtn.id = 'ek-mp-open-btn';
    if (!konfig.bereit || !client) {
      openBtn.disabled = true;
      openBtn.setAttribute('aria-disabled', 'true');
      const note = el('p', 'ek-save-hint ek-mp-start-note', 'ek-mp-konfig-hinweis');
      note.setAttribute('role', 'status');
      note.textContent = konfigMeldung ?? 'Mehrspieler ist gerade nicht verfügbar.';
      const anchor = karte.querySelector('.ek-start-foot');
      if (anchor && anchor.parentNode === karte) {
        karte.insertBefore(openBtn, anchor);
        karte.insertBefore(note, anchor);
      } else {
        karte.append(openBtn, note);
      }
    } else {
      openBtn.addEventListener('click', () => steuerung.formularOeffnen());
      const anchor = karte.querySelector('.ek-start-foot');
      if (anchor && anchor.parentNode === karte) karte.insertBefore(openBtn, anchor);
      else karte.appendChild(openBtn);
    }
  }

  steuerung.aufZustand(() => render());
  window.addEventListener('hashchange', () => {
    const code = raumcodeAusLink(window.location.hash);
    if (code) void steuerung.oeffneRaumLink(window.location.hash);
  });
  void steuerung.starteMitHash(window.location.hash);
}
