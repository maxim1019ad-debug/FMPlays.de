// Europa-Krone: Startbildschirm, Länderauswahl und spielbare Partie
// in der 3D-Welt von Europa mit Kopfzeile, Stadtpanel, Panels und KI.
import './styles.css';
import {registriereEuropaApp} from './pwa';
import {
  EUROPA_MAP,
  flagEmoji,
  formatPopulation,
  getCountry,
} from './lib/mapData';
import {bewegungAbbrechen, bewegungenLage, type BewegungEintrag} from './game/bewegungen';
import {rangliste as weltlageBerechnen} from './game/rangliste';
import {getFlag, hasFlagSvg} from './data/flags';
import {EUROPA_VERSION} from './version';
import {kaufeShopAngebot, shopLage} from './shop/shop';
import {MAX_BUILD_COUNT, MAX_POLITICAL_POWER, MAX_REPARATIONS_PCT, PP_COST_ASK_HELP, TICK_SECONDS, TRADE_DURATION_TICKS, TRADE_GOLD_PER_DAY, TRADE_SIGNING_GOLD, UNIT_DEFS, UNIT_TYPES, totalUnits, unitCost} from './core/balance';
import {cityIncomeMitVertrauen} from './core/economy';
import {STEUER_STUFEN, vertrauenFarbe, type SteuerStufe} from './game/vertrauen';
import {aktiveHandelsabkommen, areAllied, rufText} from './core/diplomacy';
import {describeUnits} from './core/combat';
import {applyCommand, createGame, stepTick} from './core/state';
import {
  SPIELSTUFEN,
  ladeSpielstufe,
  spielstufeAusState,
  startgeldFuerSpielstufe,
  spielstufeRegeln,
  speichereSpielstufe,
  wendeStartgeldAn,
  type Spielstufe,
} from './core/spielstufe';
import {pushEvent} from './core/types';
import type {CityState, Command, CommandResult, GameEvent, GameState, NationState, UnitCount, UnitType} from './core/types';
import {
  alleTruppen,
  SCHWIERIGKEITEN,
  buendnisAntwortBefehl,
  buendnisBefehl,
  buendnisBruchBefehl,
  diplomatieFuerLand,
  diplomatieListe,
  forschungsBefehl,
  forschungsLage,
  friedensBefehl,
  friedenAntwortBefehl,
  friedenMoeglichkeit,
  hilfeBefehl,
  handelsBefehl,
  handelAntwortBefehl,
  paktAntwortBefehl,
  paktBefehl,
  paktBruchBefehl,
  kiAnzeigeJeLand,
  kiStufeText,
  kriegBefehl,
  mengeSetzen,
  reparationsBetrag,
  schwierigkeitAnwenden,
  statusName,
  truppenBefehl,
  truppenText,
  truppenZielPruefen,
  truppenZiele,
  vorhandeneEinheiten,
  zielBeschreibung,
  type AktionMoeglichkeit,
  type Schwierigkeit,
  type TruppenZiel,
} from './actions';
import type {KIAnzeige} from './ai';
import {echteKiAbonnieren, echteKiAn, echteKiAktiv, echteKiTickInfo, echteKiZuletzt} from './ki/steuerung';
import {HUMAN_PLAYER_ID, buildGameSetup} from './game/setup';
import {clearSave, type StorageLike} from './game/storage';
import {
  hilfeGesehen,
  ladeSpielstand,
  merkeHilfeGesehen,
  neuesSpielFrage,
  speichereSpielstand,
  starteAutosave,
  weiterText,
  type LadeErgebnis,
  type SpielstandInfo,
} from './game/speicher';
import {
  dateiName,
  erstelleTeilCode,
  leseSpielstandAusCode,
  leseSpielstandDatei,
  spielstandAlsDatei,
} from './game/teilen';
import {spielendePruefen, spielendeZeilen} from './game/spielende';
import {
  buildNationColors,
  citySummary,
  cityUpgradeOffer,
  defenseUpgradeOffer,
  formatNumber,
  unitBuildOffers,
} from './game/uiModel';
import {baueStaedteAnzeige, laufweltLandId, startStadtFuerLaufwelt, truppenAnzahl} from './game/laufweltModel';
import {armeLage, bauLage, type BauauftragAnzeige} from './game/panelModel';
import {angriffAufStadt, militaerForschungsLage, militaerLage} from './game/militaer';
import {einsatzLage, einsatzPruefung, einsatzTicks} from './game/einsatz';
import {
  stadtInBildmitte,
  truppAnzahl,
  truppEinheitWaehlen,
  truppQuelleWaehlen,
  truppStartErlaubt,
  type TruppQuelle,
} from './game/truppWahl';
import {autoAngriffLage, setzeLandwegPruefer} from './game/autoAngriff';
import {angriffVorschau, kriegsstrafeLage, stadtVerteidigung} from './game/kriegslage';
import {
  MELDUNGEN_VERLAUF_ANZAHL,
  ereignisStimmung,
  erstelleVerlauf,
  hatTruppen,
  istStadtVerlust,
  keineTruppenMeldungNoetig,
  meldungsText,
  ladeNurWichtigeMeldungen,
  meldungsStufe,
  ohneTruppenText,
  speichereNurWichtigeMeldungen,
  verlaufTagText,
  wichtigeMeldungAktuell,
} from './game/meldungen';
import {
  aufgabenLage,
  belohneErfuellteAufgaben,
  merkeStadtAntippen,
  type AufgabeAnzeige,
} from './game/aufgaben';
import {VERLAUF_DIAGRAMM_TAGE, verlaufLetzteTage, type VerlaufPunkt} from './statistik/verlauf';
import {skaliereDiagramm} from './statistik/diagramm';
import {erfolgEintraege, pruefeErfolge} from './statistik/erfolge';
import {statistikLage, verlaufNachTick} from './statistik/lage';
import {
  MAX_HANDELSROUTEN,
  HANDELSROUTE_KOSTEN,
  handleRouteBauen,
  handleRouteEntfernen,
  ertragJeEndpunkt,
  routeBauenGrund,
  wirtschaftLage,
} from './wirtschaft';
import {starteLaufwelt, type Laufwelt} from './world/index';
import {
  erstelleWalkHud,
  erstelleWalkStadtPanel,
  walkInfoText,
  walkServerId,
  type WalkHud,
  type WalkMenueZiel,
  type WalkStadtAngriff,
  type WalkStadtInhalt,
  type WalkStadtPanel,
} from './world/walkHud';
import {begrenzeKartenZoom, kartenSichtGroesse} from './world/kartenansicht';
import {erstelleBewegungsEbene, type BewegungsEbene} from './world/bewegungen3d';
import {
  GRAFIK_NAMEN,
  GRAFIK_STUFEN,
  autoGrafikZiel,
  istGrafikStufe,
  istMobilGeraet,
  ladeGrafikAuto,
  ladeGrafikStufe,
  speichereGrafikAuto,
  speichereGrafikStufe,
  werteFuer,
  type GrafikStufe,
  type GrafikWerte,
} from './world/grafik';
import {besitzFuerLaender} from './world/landFarben';
import {erstelleGefechtsEbene, GEFECHT_ANLAUF_MS, GEFECHT_ERGEBNIS_MS, type GefechtsEbene} from './world/gefecht3d';
import {figurenFarbe} from './world/staedteTruppen';
import {gefechteImTick, gefechtsVorzustand, type GefechtEintrag} from './game/gefechte';
import type {TonArt} from './audio/toene';
import {LAND_TREFFER_RADIUS_MAUS, LAND_TREFFER_RADIUS_TOUCH, bodenPunktAusBildschirm} from './world/landtreffer';
import {lonLatZuWelt, type StadtAnzeige} from './world/staedteMathe';
import {hindernisseAusStaedten} from './world/staedteBau';
import {erstelleStaedte3d, type Staedte3d} from './world/staedte3d';
import {erstelleLandPruefer as erstelleWalkLandPruefer} from './world/welt';
import {starteMehrspielerUi} from './mp/ui/index.ts';
import {
  MAX_AKTIVE_EREIGNISSE,
  aktiveEreignisse,
  ereignisTitel,
  ereignisWirkungText,
  restTage,
} from './ereignisse';
import {TutorialAnzeige} from './tutorial/anzeige';
import {
  TUTORIAL_SCHRITT_GESAMT,
  fertigerStand,
  type TutorialStand,
} from './tutorial/stand';
import {
  starteTutorial,
  tutorialFortschritt,
  tutorialNeuStarten,
  tutorialSchrittText,
  tutorialStadtGetippt,
  tutorialUeberspringen,
} from './tutorial/schritte';
import {tippFuerTag, tippsAktualisieren} from './tutorial/tipps';
import {
  audioLageSetzen,
  ergebnisMusikSpielen,
  geraeuscheAnSetzen,
  geraeuscheIstAn,
  musikAnSetzen,
  musikIstAn,
  musikLaeuft,
  musikUmschalten,
  starteTon,
  tonAbonnieren,
  tonEffekteSetzen,
  tonEinstellungen,
  tonGespielteAnzahl,
  tonIstAn,
  tonMusikSetzen,
  tonSpielen,
  tonUmschalten,
  wasserAnteilSetzen,
} from './audio/index';
import {GEFECHTS_TON, neueEreignisseSeit, tonFuerBefehl, tonFuerEreignisse} from './audio/ereignisse';
import {kriegsLage} from './audio/lage';
import {
  AKTION_BESCHREIBUNG,
  AKTION_NAME,
  GEHEIMDIENST_AKTIONEN,
  berichtFuer,
  fremdeLaender,
  geheimdienstLesen,
  geheimdienstMoeglichkeit,
  rufVon,
  schadenInStadt,
  staedteVonLand,
  starteGeheimdienstAktion,
  type GeheimdienstAktion,
  type GeheimdienstZiel,
  type SabotageZiel,
} from './geheimdienst';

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

const mapData = EUROPA_MAP;
const storage = browserStorage();
// App-Installation vorbereiten: Service Worker registrieren (Fehler stoeren das Spiel nicht).
registriereEuropaApp();
// Ton laden (Einstellungen) und auf die erste Beruehrung der Seite warten.
starteTon(storage);

// --- Grafik -------------------------------------------------------------------
// v6.6: Grafik-Qualitaetsstufe im Browser-Speicher merken (Standard: Handy mittel, PC hoch).
// Die PC-Download-Fassung startet auf "hoch"; die Automatik und eine eigene Wahl bleiben wie gehabt.
const DOWNLOAD_FASSUNG = Boolean(
  (import.meta.env as Record<string, unknown> | undefined)?.VITE_DOWNLOAD_FASSUNG,
);
let grafikStufe: GrafikStufe = ladeGrafikStufe(storage, istMobilGeraet(), DOWNLOAD_FASSUNG);
// Neu: Automatik (Standard an) misst ca. 3 s die echte Bildrate und passt die Stufe
// hoechstens einmal je Sitzung an. Eine eigene Wahl in den Einstellungen schaltet sie aus.
let grafikAutoAn = ladeGrafikAuto(storage);
const GRAFIK_MESS_DAUER_MS = 3000;
let grafikAutoVerbraucht = false;
let grafikMessungErledigt = false;
let grafikMessungLaeuft = false;
let grafikAutoMessTimer: number | null = null;
let grafikMessRahmen: number | null = null;
let grafikAutoFps: number | null = null;
let grafikAutoAktion: 'runter' | 'hoch' | 'keine' | null = null;
let grafikAutoMeldungEl: HTMLDivElement | null = null;
let grafikAutoMeldungTimer: number | null = null;

function grafikWerteJetzt(): GrafikWerte {
  return werteFuer(grafikStufe, istMobilGeraet());
}

/** Grafikstufe wechseln: speichern, Laufwelt live umstellen, Schalter und Auswahlfeld nachziehen. */
function setzeGrafikStufe(stufe: GrafikStufe, quelle: 'manuell' | 'auto' | 'programm' = 'manuell'): void {
  if (!istGrafikStufe(stufe)) return;
  grafikStufe = stufe;
  speichereGrafikStufe(storage, stufe);
  if (quelle === 'manuell') {
    // Wer selbst waehlt, behaelt die Stufe: Messung stoppen, Automatik aus.
    stoppeGrafikMessung();
    if (grafikAutoAn) {
      grafikAutoAn = false;
      speichereGrafikAuto(storage, false);
    }
  }
  walkSession?.laufwelt.setzeGrafik(stufe);
  walkHud?.setzeGrafik(stufe);
  const wahl = mehrBody?.querySelector<HTMLSelectElement>('#ek-grafik-wahl');
  if (wahl && wahl.value !== stufe) wahl.value = stufe;
  const autoCheck = mehrBody?.querySelector<HTMLInputElement>('#ek-grafik-auto');
  if (autoCheck && autoCheck.checked !== grafikAutoAn) autoCheck.checked = grafikAutoAn;
}

function stoppeGrafikMessung(): void {
  if (grafikAutoMessTimer !== null) {
    window.clearTimeout(grafikAutoMessTimer);
    grafikAutoMessTimer = null;
  }
  if (grafikMessRahmen !== null) {
    cancelAnimationFrame(grafikMessRahmen);
    grafikMessRahmen = null;
  }
  grafikMessungLaeuft = false;
}

/** Plant die Leistungsmessung: kurz warten, bis die Szene (und geladene Modelle) steht. */
function planeGrafikMessung(): void {
  if (!walkSession) return;
  if (!grafikAutoAn || grafikAutoVerbraucht || grafikMessungErledigt || grafikMessungLaeuft || grafikAutoMessTimer !== null) return;
  grafikAutoMessTimer = window.setTimeout(() => {
    grafikAutoMessTimer = null;
    if (!walkSession || !grafikAutoAn || grafikAutoVerbraucht || grafikMessungErledigt) return;
    const warten = (versuche: number): void => {
      if (!walkSession || !grafikAutoAn || grafikAutoVerbraucht || grafikMessungErledigt) return;
      const lage = walkSession.laufwelt.grafikLage();
      // Solange echte Modelle noch laden, noch nicht messen (die fertige Szene zaehlt).
      if (lage.modelle === 'laedt' && versuche < 25) {
        grafikAutoMessTimer = window.setTimeout(() => warten(versuche + 1), 200);
        return;
      }
      starteGrafikMessung();
    };
    warten(0);
  }, 800);
}

/** Misst ca. 3 Sekunden die echte Bildrate ueber requestAnimationFrame. */
function starteGrafikMessung(): void {
  if (grafikMessungLaeuft || !grafikAutoAn || grafikAutoVerbraucht || grafikMessungErledigt || !walkSession) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  grafikMessungLaeuft = true;
  let start = 0;
  let bilder = 0;
  const tick = (t: number): void => {
    if (!grafikMessungLaeuft) return;
    if (document.visibilityState === 'hidden') {
      // Tab nicht sichtbar: Messung abbrechen, bei Sichtbarkeit neu versuchen.
      stoppeGrafikMessung();
      return;
    }
    if (start === 0) start = t;
    else bilder += 1;
    const dauer = t - start;
    if (dauer >= GRAFIK_MESS_DAUER_MS) {
      grafikMessungLaeuft = false;
      grafikMessRahmen = null;
      wendeGrafikAutoAn(dauer > 0 ? (bilder * 1000) / dauer : 0);
      return;
    }
    grafikMessRahmen = requestAnimationFrame(tick);
  };
  grafikMessRahmen = requestAnimationFrame(tick);
}

/** Wendet das Messergebnis an: eine Stufe runter (unter 25 fps) oder hoch (ueber 55 fps). */
function wendeGrafikAutoAn(fps: number): void {
  grafikMessungErledigt = true;
  grafikAutoFps = Math.round(fps * 10) / 10;
  grafikAutoAktion = 'keine';
  if (!grafikAutoAn || !walkSession || grafikAutoVerbraucht) return;
  const ziel = autoGrafikZiel(grafikStufe, fps);
  if (!ziel) return;
  grafikAutoVerbraucht = true;
  grafikAutoAktion = GRAFIK_STUFEN.indexOf(ziel) < GRAFIK_STUFEN.indexOf(grafikStufe) ? 'runter' : 'hoch';
  setzeGrafikStufe(ziel, 'auto');
  if (grafikAutoAktion === 'runter') zeigeGrafikAutoMeldung(ziel);
}

function versteckeGrafikAutoMeldung(): void {
  if (grafikAutoMeldungTimer !== null) {
    window.clearTimeout(grafikAutoMeldungTimer);
    grafikAutoMeldungTimer = null;
  }
  grafikAutoMeldungEl?.remove();
  grafikAutoMeldungEl = null;
}

/** Kurze, dezente Meldung nach dem automatischen Herunterstufen. */
function zeigeGrafikAutoMeldung(stufe: GrafikStufe): void {
  versteckeGrafikAutoMeldung();
  const box = el('div', 'ek-grafik-auto-meldung', 'ek-grafik-auto-meldung');
  box.setAttribute('role', 'status');
  box.setAttribute('aria-live', 'polite');
  const text = el('span', 'ek-grafik-auto-text', 'ek-grafik-auto-text');
  text.textContent = `Grafik automatisch auf ${GRAFIK_NAMEN[stufe]} gestellt (dein Gerät war zu langsam)`;
  const btn = el('button', 'ek-grafik-auto-btn', 'ek-grafik-auto-einstellungen');
  btn.type = 'button';
  btn.textContent = 'Einstellungen';
  btn.addEventListener('click', () => {
    versteckeGrafikAutoMeldung();
    openOverlay('einstellungen');
  });
  box.append(text, btn);
  document.body.appendChild(box);
  grafikAutoMeldungEl = box;
  grafikAutoMeldungTimer = window.setTimeout(versteckeGrafikAutoMeldung, 10000);
}

/** Schalter "Grafik automatisch anpassen" umstellen. */
function setzeGrafikAuto(an: boolean): void {
  grafikAutoAn = Boolean(an);
  speichereGrafikAuto(storage, grafikAutoAn);
  const autoCheck = mehrBody?.querySelector<HTMLInputElement>('#ek-grafik-auto');
  if (autoCheck && autoCheck.checked !== grafikAutoAn) autoCheck.checked = grafikAutoAn;
  if (!grafikAutoAn) {
    stoppeGrafikMessung();
    return;
  }
  if (walkSession && !grafikAutoVerbraucht) {
    grafikMessungErledigt = false;
    planeGrafikMessung();
  }
}

// Tab-Wechsel: laufende Messung abbrechen, bei Rueckkehr neu planen.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (grafikMessungLaeuft || grafikAutoMessTimer !== null) stoppeGrafikMessung();
  } else if (walkSession) {
    planeGrafikMessung();
  }
});

// --- DOM --------------------------------------------------------------------
const startSection = $<HTMLElement>('ek-start');
const startCard = $<HTMLDivElement>('ek-start-card');
const selectList = $<HTMLDivElement>('ek-select-list');
const countrySearch = $<HTMLInputElement>('ek-country-search');
const serverList = $<HTMLDivElement>('ek-server-list');
const serverPicked = $<HTMLSpanElement>('ek-server-picked');
const serverIdInput = $<HTMLInputElement>('ek-server-id');
const serverMsg = $<HTMLParagraphElement>('ek-server-msg');
const startPick = $<HTMLSpanElement>('ek-start-pick');
const startPlayBtn = $<HTMLButtonElement>('ek-start-play');
const topFlag = $<HTMLSpanElement>('ek-top-flag');
const newsBar = $<HTMLDivElement>('ek-news');
const newsText = $<HTMLSpanElement>('ek-news-text');
const bannerBox = $<HTMLDivElement>('ek-banner');
const meldungenSheet = $<HTMLDivElement>('ek-meldungen');
const meldungenBody = $<HTMLDivElement>('ek-meldungen-body');
const ereignisBtn = $<HTMLButtonElement>('ek-ereignis-btn');
const ereignisCount = $<HTMLElement>('ek-ereignis-count');
const ereignisseSheet = $<HTMLDivElement>('ek-ereignisse');
const ereignisseBody = $<HTMLDivElement>('ek-ereignisse-body');
const mehrSheet = $<HTMLDivElement>('ek-mehr');
const mehrTitle = $<HTMLHeadingElement>('ek-mehr-title');
const mehrBody = $<HTMLDivElement>('ek-mehr-body');
const mapSection = $<HTMLElement>('ek-map');
const walkHost = $<HTMLDivElement>('ek-walk');
const topbar = $<HTMLElement>('ek-topbar');
const infoBar = $<HTMLElement>('ek-info');
const hud = $<HTMLDivElement>('ek-hud');
const pauseBtn = $<HTMLButtonElement>('ek-pause-btn');
const brandSub = $<HTMLSpanElement>('ek-brand-sub');
const continueBtn = $<HTMLButtonElement>('ek-continue-btn');
const saveHint = $<HTMLParagraphElement>('ek-save-hint');
const startNeuFrage = $<HTMLDivElement>('ek-start-neu-frage');
const startNeuFrageText = $<HTMLParagraphElement>('ek-start-neu-text');
const toastBox = $<HTMLDivElement>('ek-toast');
const resultOverlay = $<HTMLDivElement>('ek-result');
const resultKicker = $<HTMLParagraphElement>('ek-result-kicker');
const resultTitle = $<HTMLHeadingElement>('ek-result-title');
const resultText = $<HTMLParagraphElement>('ek-result-text');
const resultStats = $<HTMLDListElement>('ek-result-stats');
const helpOverlay = $<HTMLDivElement>('ek-hilfe');
const helpBtn = $<HTMLButtonElement>('ek-help-btn');
const diplomacyBtn = $<HTMLButtonElement>('ek-diplomacy-btn');
const researchBtn = $<HTMLButtonElement>('ek-research-btn');
const buildBtn = $<HTMLButtonElement>('ek-build-btn');
const armyBtn = $<HTMLButtonElement>('ek-army-btn');
const tasksBtn = $<HTMLButtonElement>('ek-tasks-btn');
const statsBtn = $<HTMLButtonElement>('ek-stats-btn');
const secretBtn = $<HTMLButtonElement>('ek-secret-btn');
const geheimdienstSheet = $<HTMLDivElement>('ek-geheimdienst');
const geheimdienstBody = $<HTMLDivElement>('ek-geheimdienst-body');
const statsSheet = $<HTMLDivElement>('ek-statistik');
const statsBody = $<HTMLDivElement>('ek-statistik-body');
const weltlageBtn = $<HTMLButtonElement>('ek-weltlage-btn');
const weltlageSheet = $<HTMLDivElement>('ek-weltlage');
const weltlageBody = $<HTMLDivElement>('ek-weltlage-body');
const wirtschaftBtn = $<HTMLButtonElement>('ek-wirtschaft-btn');
const shopBtn = $<HTMLButtonElement>('ek-shop-btn');
const wirtschaftSheet = $<HTMLDivElement>('ek-wirtschaft');
const wirtschaftBody = $<HTMLDivElement>('ek-wirtschaft-body');
const shopSheet = $<HTMLDivElement>('ek-shop');
const shopBody = $<HTMLDivElement>('ek-shop-body');
const shopGeld = $<HTMLSpanElement>('ek-shop-geld');
const shopMacht = $<HTMLSpanElement>('ek-shop-macht');
const shopVersion = $<HTMLSpanElement>('ek-shop-version');
const truppSheet = $<HTMLDivElement>('ek-trupp');
const truppBody = $<HTMLDivElement>('ek-trupp-body');
const spawnSheet = $<HTMLDivElement>('ek-spawn');
const spawnBody = $<HTMLDivElement>('ek-spawn-body');
const diplomacySheet = $<HTMLDivElement>('ek-diplomatie');
const diplomacyBody = $<HTMLDivElement>('ek-diplomatie-body');
const diploMeldungen = $<HTMLDivElement>('ek-diplo-meldungen');
const handelBadge = $<HTMLDivElement>('ek-handel-badge');
const researchSheet = $<HTMLDivElement>('ek-forschung');
const researchBody = $<HTMLDivElement>('ek-forschung-body');
const bauSheet = $<HTMLDivElement>('ek-bau');
const bauBody = $<HTMLDivElement>('ek-bau-body');
const armeeSheet = $<HTMLDivElement>('ek-armee');
const armeeBody = $<HTMLDivElement>('ek-armee-body');
const aufgabenSheet = $<HTMLDivElement>('ek-aufgaben');
const aufgabenBody = $<HTMLDivElement>('ek-aufgaben-body');
const difficultyOptions = $<HTMLDivElement>('ek-difficulty-options');
const difficultyHint = $<HTMLParagraphElement>('ek-difficulty-hint');
const spielstufeOptions = $<HTMLDivElement>('ek-spielstufe-options');
const spielstufeHint = $<HTMLParagraphElement>('ek-spielstufe-hint');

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

// Kleines Zeichen "Echte KI", wenn ein Land gerade von der echten KI entschieden hat.
function echteKiZeichen(landId: string, tick: number): HTMLSpanElement | null {
  const aktion = echteKiZuletzt(landId, tick);
  if (!aktion) return null;
  const badge = el('span', 'ek-ki-badge', 'ek-ki-badge');
  badge.textContent = '✦ Echte KI';
  badge.title = aktion.begruendung
    ? `Echte KI hat entschieden: ${aktion.begruendung}`
    : 'Echte KI hat für dieses Land entschieden.';
  return badge;
}

document.querySelectorAll<HTMLElement>('[data-version]').forEach((node) => {
  node.textContent = EUROPA_VERSION;
});

/** HUD des 3D-Lauf-Modus (Menü-Knopf, Infozeile, aufklappbares Menü); v5.14 oben deklariert für den Ton-Knopf. */
let walkHud: WalkHud | null = null;

// --- Ton ----------------------------------------------------------------------
/** Symbol, Beschriftung und Titel des Ton-Knopfs zeigen den gespeicherten Zustand. */
function aktualisiereTonKnopf(): void {
  const an = tonIstAn();
  // v5.14: alle Ton-Knöpfe (Rail, Startmenü, Lauf-Menü) zeigen denselben Zustand.
  document.querySelectorAll<HTMLButtonElement>('#ek-sound-btn, [data-ek-ton]').forEach((btn) => {
    btn.setAttribute('aria-pressed', an ? 'true' : 'false');
    btn.setAttribute('aria-label', an ? 'Ton ist an (ausschalten)' : 'Ton ist aus (einschalten)');
    btn.title = an ? 'Ton an' : 'Ton aus';
    const text = btn.querySelector<HTMLElement>('.ek-start-ton-text');
    if (text) text.textContent = an ? 'Ton an' : 'Ton aus';
  });
  walkHud?.setzeTon(an);
  const status = mehrBody.querySelector<HTMLElement>('[data-testid="ek-ton-status"]');
  if (status) status.textContent = an ? 'An' : 'Aus';
  const musikCheck = mehrBody.querySelector<HTMLInputElement>('#ek-ton-musik-an');
  if (musikCheck) musikCheck.checked = musikIstAn();
  const musikStatus = mehrBody.querySelector<HTMLElement>('[data-testid="ek-ton-musik-status"]');
  if (musikStatus) musikStatus.textContent = musikIstAn() ? 'An' : 'Aus';
  const geraeuscheCheck = mehrBody.querySelector<HTMLInputElement>('#ek-ton-geraeusche-an');
  if (geraeuscheCheck) geraeuscheCheck.checked = geraeuscheIstAn();
  const geraeuscheStatus = mehrBody.querySelector<HTMLElement>('[data-testid="ek-ton-geraeusche-status"]');
  if (geraeuscheStatus) geraeuscheStatus.textContent = geraeuscheIstAn() ? 'An' : 'Aus';
  for (const id of ['ek-ton-musik', 'ek-ton-effekte']) {
    const regler = mehrBody.querySelector<HTMLInputElement>(`#${id}`);
    if (regler) regler.disabled = false;
  }
}
tonAbonnieren(aktualisiereTonKnopf);
aktualisiereTonKnopf();

// Ton-Lage: Karte ruhig, Laufen treibender, im Krieg tiefer und schneller.
let letztesSpielende: 'sieg' | 'niederlage' | null = null;
function aktualisiereAudioLage(): void {
  audioLageSetzen({
    modus: mode,
    walk: walkMode,
    krieg: mode === 'game' && kriegsLage(state, humanNationId),
    pausiert: paused || hilfeOffen,
    beendet: resultOverlay.hidden ? null : letztesSpielende,
  });
}

// Leises Klick fuer jeden Knopf: einmal pro Beruehrung, kein Doppelton.
document.addEventListener(
  'pointerdown',
  (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const ziel = e.target instanceof Element ? e.target.closest('button') : null;
    if (!ziel || (ziel as HTMLButtonElement).disabled) return;
    if (ziel.id === 'ek-sound-btn') return;
    tonSpielen('klick');
  },
  true,
);

const cityById = new Map(mapData.cities.map((c) => [c.id, c]));
const capitalCityByCountry = new Map<string, string>();
for (const country of mapData.countries) {
  const capital = mapData.cities.find((c) => c.country === country.id && c.capital) ?? mapData.cities.find((c) => c.country === country.id);
  if (capital) capitalCityByCountry.set(country.id, capital.id);
}

// --- Zustand ----------------------------------------------------------------
type Mode = 'start' | 'select' | 'game';
let mode: Mode = 'start';
let state: GameState | null = null;
let savedGame: GameState | null = null;
let savedGameInfo: SpielstandInfo | null = null;
/** Verlauf der laufenden Partie (Punkt alle 5 Spieltage) und der Verlauf aus dem Spielstand. */
let verlauf: VerlaufPunkt[] = [];
let savedVerlauf: VerlaufPunkt[] = [];
/** Einstieg (Tutorial) der laufenden Partie und aus dem gespeicherten Spielstand. */
let tutorial: TutorialStand | null = null;
let savedTutorial: TutorialStand | null = null;
/** Hilfe-Fenster offen (erster Start oder "?"-Knopf). */
let hilfeOffen = false;
let humanNationId: string | null = null;
let nationColors: Record<string, string> = {};
let paused = false;

// v4.2/v4.3/v8.1: Spieluhr fuer die stetige Bewegung der marschierenden Gruppen (1 Tag = TICK_SECONDS = 75 s).
// Sie zaehlt nur, solange das Spiel laeuft (nicht in Pause, Hilfe oder ausserhalb des Spiels).
// Die Resttage aus game/bewegungen.ts bleiben die Wahrheit; die Uhr liefert nur den Tagesanteil 0..1.
// v4.3: Die Uhr laeuft ueber den Tageswechsel hinweg weiter (kein Neustart, kein Deckel). Der Tick
// wird auf die Uhr geplant und feuert genau dann, wenn ein Tag voll ist; dort springt uhrTag weiter,
// der Tagesanteil schliesst also nahtlos an (vorher verlor jeder Tageswechsel bis 0,25 s).
const spielUhr = {gesamt: 0, letzte: performance.now()};
/** Abgeschlossene Tage laut Uhr; wird am Tick erhoeht. */
let uhrTag = 0;
let tickTimer = 0;
function tagesAnteil(): number {
  const jetzt = performance.now();
  const tag = TICK_SECONDS * 1000;
  if (mode === 'game' && state && !paused && !hilfeOffen) {
    spielUhr.gesamt += Math.max(0, jetzt - spielUhr.letzte);
  }
  spielUhr.letzte = jetzt;
  // Leicht ueber 1 kurz vor dem Tick ist erlaubt: der Fortschritt deckelt bei 1 (Gruppe wartet am Ziel).
  const anteil = spielUhr.gesamt / tag - uhrTag;
  return Math.max(0, Math.min(1.2, anteil));
}
/** Uhr an die Wanduhr anschliessen, ohne die vergangene Zeit zu zaehlen (z. B. beim Eintritt in die Laufwelt). */
function spielUhrAnschliessen(): void {
  spielUhr.letzte = performance.now();
}
let panelMessage: {text: string; ok: boolean} | null = null;
let selectedCityId: string | null = null;
/** Gewählte KI-Stärke für das nächste neue Spiel. */
let schwierigkeit: Schwierigkeit = 'mittel';
/** Gewählte Spielstufe (Leicht / Normal / Schwer) für das nächste neue Spiel; im Browser gespeichert. */
let spielstufe: Spielstufe = ladeSpielstufe(storage);
/** KI-Stufe je Land (kleine Anzeige im Spiel). */
let kiAnzeigen: Record<string, KIAnzeige> = {};
/** Aktive Zielwahl beim Truppen-Schicken (Quelle + gewählte Einheiten). */
/** v7.5: Truppenfenster per Karten-Tipp (Quelle, Art, Anzahl, Ziel). */
interface TruppWahl {
  fromCityId: string;
  unit: UnitType;
  anzahl: number;
  zielCityId: string | null;
  hinweis: string | null;
  zielWaehlen: boolean;
}
let truppWahl: TruppWahl | null = null;
let truppZielBanner: HTMLDivElement | null = null;
/** v9.0: Truppen aufstellen (Art, Menge, Stadt) – klares Fenster wie im Vorbild. */
interface SpawnWahl {
  unit: UnitType;
  anzahl: number;
  cityId: string;
  hinweis: string | null;
}
let spawnWahl: SpawnWahl | null = null;
/** v7.7: Kurze Meldung nach einer Eroberung mit zwei direkten Knoepfen. */
let erobertHinweis: HTMLDivElement | null = null;
let erobertTimer: number | null = null;
let truppenModus: {fromCityId: string; auswahl: UnitCount; gruppe?: string} | null = null;
/** v5.14: Truppenwahl und Ziel-Hinweis im Lauf-Modus (Fliese antippen). */
let walkTruppenKarte: HTMLDivElement | null = null;
let walkTruppenBanner: HTMLDivElement | null = null;
let walkTruppenZielAktiv = false;
/** Filter „Nur wichtige Meldungen“ im Verlauf (bleibt im Browser gespeichert). */
let nurWichtigeMeldungen = ladeNurWichtigeMeldungen(storage);
let walkWasserTimer: number | null = null;
/** v5.15: Truppen-Gruppen je Stadt (Name + Einheiten); bleiben, bis die Stadt keine Truppen mehr hat. */
interface TruppenGruppe {
  id: string;
  name: string;
  units: UnitCount;
}
const truppenGruppen = new Map<string, TruppenGruppe[]>();
let truppenGruppeNr = 0;
let walkGruppeNameDraft = '';
/** v5.16: Truppen auf der Karte spawnen (Einheit waehlen, Fliese auf eigenem/Buendnisland antippen). */
let walkSpawnModus: {unit: UnitType} | null = null;
let walkSpawnBanner: HTMLDivElement | null = null;
function leereTruppenGruppen(): void {
  truppenGruppen.clear();
  truppenGruppeNr = 0;
  walkGruppeNameDraft = '';
}
/** Zuletzt berechnete Ziele für die Kartmarkierung. */
let zielCache = new Map<string, TruppenZiel>();
/** Offenes schwebendes Panel (Diplomatie, Forschung, Bau, Armee, Aufgaben, Einstellungen, Chat, Rangliste). */
type OverlayArt = 'diplomatie' | 'forschung' | 'bau' | 'armee' | 'aufgaben' | 'geheimdienst' | 'statistik' | 'weltlage' | 'wirtschaft' | 'shop' | 'ereignisse' | 'meldungen' | 'einstellungen' | 'chat' | 'rangliste';
let overlay: OverlayArt | null = null;
/** Geheimdienst-Panel: gewählte Aktion und Ziele (bleiben beim Neuzeichnen erhalten). */
let geheimAktion: GeheimdienstAktion = 'ausspaehen';
let geheimLandId: string | null = null;
let geheimStadtId: string | null = null;
let geheimLandB: string | null = null;
let geheimSabotage: SabotageZiel = 'verteidigung';
let geheimMeldung: {text: string; ok: boolean} | null = null;
/** Im Aufgaben-Panel: Klappe "Weitere Ziele" offen (bleibt beim Neuzeichnen erhalten). */
let aufgabenMehrOffen = false;
/** Auf dem Startscreen gewähltes Land. */
let startLandId = 'DE';
/** Zuletzt in der Kopfzeile gezeigtes Land (für die Flagge). */
let lastTopFlagLand = '';
let diplomatieZielId: string | null = null;
/** Reparations-Regler je Land (0..75 %). */
const friedensRegler: Record<string, number> = {};
/** 3D-Laufansicht aktiv (gilt für Spiel und freie Karte). */
let walkMode = false;
/** Kleines Stadtpanel im Lauf-Modus (nur bei echtem Tipp, nicht modal, immer nur eines offen). */
let walkStadtPanel: WalkStadtPanel | null = null;
/** Stadt, die im kleinen Panel steht. */
let walkStadtId: string | null = null;
interface WalkSession {
  laufwelt: Laufwelt;
  staedte: Staedte3d;
  bewegungen: BewegungsEbene;
  gefecht: GefechtsEbene;
  tapAufraeumen: () => void;
}
let walkSession: WalkSession | null = null;
const bewegungsStaedte: Record<string, {lon: number; lat: number}> = {};
for (const stadt of mapData.cities) bewegungsStaedte[stadt.id] = {lon: stadt.lon, lat: stadt.lat};

// --- v6.5: Landwege (Truppen marschieren nur ueber Land, nie ueber Wasser) ---
const landwegCache = new Map<string, {lon: number; lat: number}[] | null>();
/** True, wenn die Auswahl nur Landeinheiten enthaelt (keine Schiffe, keine Flugzeuge). */
function nurLandeinheiten(units: UnitCount): boolean {
  for (const type of UNIT_TYPES) {
    if ((units[type] ?? 0) <= 0) continue;
    const def = UNIT_DEFS[type];
    if (def.harborToHarbor || def.needsAirport) return false;
  }
  return true;
}
/**
 * Landweg zwischen zwei Staedten (Stuetzpunkte von Start bis Ziel) oder null = kein Landweg.
 * undefined = Laufwelt noch nicht bereit (dann nicht cachen und nicht ablehnen).
 */
function landwegFuer(vonId: string, nachId: string): {lon: number; lat: number}[] | null | undefined {
  if (!walkSession) return undefined;
  const key = `${vonId}>${nachId}`;
  if (landwegCache.has(key)) return landwegCache.get(key);
  const von = bewegungsStaedte[vonId];
  const nach = bewegungsStaedte[nachId];
  if (!von || !nach) return null;
  const weg = walkSession.laufwelt.landweg(von, nach);
  landwegCache.set(key, weg);
  const rueck = `${nachId}>${vonId}`;
  if (weg && !landwegCache.has(rueck)) landwegCache.set(rueck, [...weg].reverse().map((p) => ({lon: p.lon, lat: p.lat})));
  return weg;
}
// v6.9: Auto-Angriff und KI-Laender pruefen Landwege ueber dasselbe Netz wie die Oberflaeche (v6.5).
setzeLandwegPruefer((vonId, nachId) => {
  if (!walkSession) return undefined;
  const weg = landwegFuer(vonId, nachId);
  return weg === undefined ? undefined : weg !== null;
});

// Hinweis-Leiste unten und Pfeil (Einstieg und Tipps).
const tutorialAnzeige = new TutorialAnzeige({
  map: mapSection,
  onSkip: () => {
    if (!tutorial || !state) return;
    tutorial = tutorialUeberspringen(state, tutorial);
    tutorialAktualisieren();
    persistState();
  },
});

function playerNation(): NationState | null {
  if (!state || !humanNationId) return null;
  return state.nations[humanNationId] ?? null;
}

/** Unterkante der sichtbaren runden Menue-Knoepfe (fuer Panels, die darunter beginnen muessen). */
function measureRailBottom(): void {
  let bottom = 0;
  for (const node of document.querySelectorAll<HTMLElement>('.ek-rail-btn')) {
    if (node.offsetParent === null) continue;
    const r = node.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) bottom = Math.max(bottom, r.bottom);
  }
  document.documentElement.style.setProperty('--ek-rail-bottom', `${Math.ceil(bottom)}px`);
}


// --- Truppenbewegungen --------------------------------------------------------
function bewegungsFarbe(e: BewegungEintrag, eigeneNation: string | null): string {
  if (e.eigen && eigeneNation && nationColors[eigeneNation]) return nationColors[eigeneNation];
  return nationColors[e.nationId] ?? e.farbe;
}

function aktuelleBewegungen(gameState: GameState | null): BewegungEintrag[] {
  const eintraege = gameState ? bewegungenLage(gameState, humanNationId) : [];
  for (const e of eintraege) e.farbe = bewegungsFarbe(e, humanNationId);
  return eintraege;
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

/** Zielwahl beim Truppen-Schicken: Einheiten wählen und Ziel antippen (Liste oder Karte). */
function renderTruppenZielWahl(parent: HTMLElement, gameState: GameState, nation: NationState, city: CityState): void {
  if (!truppenModus || !humanNationId) return;
  const titel = el('p', 'ek-panel-section-title');
  titel.textContent = 'Truppen schicken';
  parent.appendChild(titel);
  const hinweis = el('p', 'ek-panel-note');
  hinweis.textContent = `Von ${city.name}: Eigene Stadt = verschieben, fremde Stadt im Krieg = angreifen. Tippe ein Ziel in der Liste oder die Stadt in der 3D-Welt an.`;
  parent.appendChild(hinweis);

  const auswahlBox = el('div', 'ek-truppen-auswahl', 'ek-troops-picker');
  // Alle Einheitenarten zeigen, auch mit 0 Bestand: fehlende Arten sind ausgegraut mit Grund.
  for (const unit of UNIT_TYPES) {
    const def = UNIT_DEFS[unit];
    const anzahl = city.units[unit] ?? 0;
    const aktuell = truppenModus.auswahl[unit] ?? 0;
    let grund: string | null = null;
    if (anzahl <= 0) {
      if (def.needsAirport && !city.airport) grund = 'braucht Flughafen';
      else if (def.needsHarbor && !city.harbor) grund = 'braucht Hafen';
      else grund = 'keine vorhanden';
    }
    const row = el('div', `ek-truppen-row${anzahl <= 0 ? ' ek-truppen-row--leer' : ''}`.trim(), `ek-truppen-row-${unit}`);
    const nameBox = el('span', 'ek-truppen-namebox');
    const nameEl = el('span', 'ek-truppen-name');
    nameEl.textContent = def.name;
    nameBox.appendChild(nameEl);
    if (grund) {
      const grundEl = el('span', 'ek-truppen-grund', `ek-truppen-reason-${unit}`);
      grundEl.textContent = grund;
      nameBox.appendChild(grundEl);
      row.title = `${def.name}: ${grund}`;
    }
    const minus = el('button', 'ek-step-btn', `ek-truppen-minus-${unit}`);
    minus.type = 'button';
    minus.textContent = '−';
    minus.setAttribute('aria-label', `${def.name} weniger`);
    minus.disabled = anzahl <= 0 || aktuell <= 0;
    minus.addEventListener('click', () => {
      if (!truppenModus) return;
      truppenModus.auswahl = mengeSetzen(truppenModus.auswahl, city, unit, (truppenModus.auswahl[unit] ?? 0) - 1);
      renderPanel();
    });
    const wert = el('span', 'ek-truppen-wert', `ek-truppen-wert-${unit}`);
    wert.textContent = `${aktuell} / ${anzahl}`;
    const plus = el('button', 'ek-step-btn', `ek-truppen-plus-${unit}`);
    plus.type = 'button';
    plus.textContent = '+';
    plus.setAttribute('aria-label', `${def.name} mehr`);
    plus.disabled = anzahl <= 0 || aktuell >= anzahl;
    plus.addEventListener('click', () => {
      if (!truppenModus) return;
      truppenModus.auswahl = mengeSetzen(truppenModus.auswahl, city, unit, (truppenModus.auswahl[unit] ?? 0) + 1);
      renderPanel();
    });
    row.append(nameBox, minus, wert, plus);
    auswahlBox.appendChild(row);
  }
  parent.appendChild(auswahlBox);

  const alle = el('button', 'ek-action-btn', 'ek-truppen-all');
  alle.type = 'button';
  alle.textContent = 'Alle';
  alle.addEventListener('click', () => {
    if (!truppenModus) return;
    let neu: UnitCount = {};
    for (const eintrag of vorhandeneEinheiten(city)) {
      neu = mengeSetzen(neu, city, eintrag.unit, eintrag.anzahl);
    }
    truppenModus.auswahl = neu;
    renderPanel();
  });
  parent.appendChild(alle);

  const ziele = truppenZiele(gameState, nation.id, city.id);
  zielCache = new Map(ziele.map((ziel) => [ziel.toCityId, ziel]));
  const erreichbar = ziele.filter((ziel) => ziel.erreichbar).length;
  const zielTitel = el('p', 'ek-panel-section-title', 'ek-troops-targets-title');
  zielTitel.textContent = `Mögliche Ziele (${erreichbar})`;
  parent.appendChild(zielTitel);
  if (ziele.length === 0) {
    const leer = el('p', 'ek-panel-note');
    leer.textContent = 'Keine Ziele in Reichweite. Baue mehr Truppen oder erkläre Krieg.';
    parent.appendChild(leer);
  }
  const liste = el('div', 'ek-ziel-liste', 'ek-troops-targets');
  for (const ziel of ziele) {
    const btn = el('button', `ek-ziel-btn${ziel.art === 'attack' ? ' ek-ziel-btn--angriff' : ''}`.trim(), `ek-ziel-${ziel.toCityId}`);
    btn.type = 'button';
    btn.disabled = !ziel.erreichbar;
    if (ziel.reason) btn.title = ziel.reason;
    const name = el('span', 'ek-ziel-name');
    name.textContent = zielBeschreibung(ziel);
    const sub = el('span', 'ek-ziel-sub');
    sub.textContent = ziel.erreichbar ? ziel.ownerName : ziel.reason ?? 'Nicht erreichbar.';
    btn.append(name, sub);
    btn.addEventListener('click', () => truppenZielWaehlen(gameState, ziel.toCityId));
    liste.appendChild(btn);
  }
  parent.appendChild(liste);

  const abbrechen = el('button', 'ek-action-btn', 'ek-btn-troops-cancel');
  abbrechen.type = 'button';
  abbrechen.textContent = 'Abbrechen';
  abbrechen.addEventListener('click', () => {
    truppenModus = null;
    zielCache = new Map();
    panelMessage = null;
    renderPanel();
  });
  parent.appendChild(abbrechen);
}

/**
 * Führt Zug oder Angriff mit fester Auswahl aus. Stadtpanel-Zielwahl und
 * Militär-Front nutzen denselben Weg (Prüfung, Befehl, applyCommand).
 */
function truppenZielAusfuehren(gameState: GameState, fromCityId: string, toCityId: string, auswahl: UnitCount): {ok: boolean; text: string} {
  if (!humanNationId) return {ok: false, text: 'Das geht gerade nicht.'};
  const pruefung = truppenZielPruefen(gameState, humanNationId, fromCityId, toCityId, auswahl);
  if (!pruefung.ok || !pruefung.art) {
    const grund = pruefung.reason ?? 'Das geht gerade nicht.';
    panelMessage = {text: grund, ok: false};
    tonSpielen('fehler');
    renderPanel();
    return {ok: false, text: grund};
  }
  // v6.5: Landtruppen duerfen nur ueber Land marschieren (nicht ueber Meer, Buchten, Seen, Fjorde).
  if (nurLandeinheiten(auswahl)) {
    const weg = landwegFuer(fromCityId, toCityId);
    if (weg === null) {
      const grund = 'Kein Landweg zum Ziel.';
      panelMessage = {text: grund, ok: false};
      tonSpielen('fehler');
      renderPanel();
      return {ok: false, text: grund};
    }
  }
  const zielName = gameState.cities[toCityId]?.name ?? zielCache.get(toCityId)?.toName ?? toCityId;
  const anzahl = truppenText(auswahl);
  const tage = pruefung.ticks ?? 0;
  const tagText = `${tage} ${tage === 1 ? 'Tag' : 'Tage'}`;
  const text =
    pruefung.art === 'attack'
      ? `${anzahl} greifen ${zielName} an. Ankunft in ${tagText}.`
      : `${anzahl} nach ${zielName} geschickt. Ankunft in ${tagText}.`;
  truppenModus = null;
  zielCache = new Map();
  // v5.14: Im Lauf-Modus nach dem Fliesen-Klick nicht das große Stadtpanel aufklappen.
  if (!walkMode) selectedCityId = toCityId;
  doCommand(truppenBefehl(pruefung.art, fromCityId, toCityId, auswahl), text);
  syncWalkUi();
  return {ok: true, text};
}

/** Prüft die gewählten Truppen für ein Ziel und führt den Befehl über applyCommand aus. */
function truppenZielWaehlen(gameState: GameState, toCityId: string): void {
  if (!truppenModus || !humanNationId) return;
  truppenZielAusfuehren(gameState, truppenModus.fromCityId, toCityId, {...truppenModus.auswahl});
}

// --- v7.5: Truppen auf der Karte selbst verschicken (eigenes/verbuendetes Land antippen) ---
/** Eigene Staedte mit Weltkoordinaten als moegliche Startorte fuer einen Trupp. */
function eigeneTruppQuellen(): TruppQuelle[] {
  if (!state || !humanNationId) return [];
  const aus: TruppQuelle[] = [];
  for (const stadt of Object.values(state.cities)) {
    if (stadt.ownerId !== humanNationId) continue;
    const karte = cityById.get(stadt.id);
    if (!karte) continue;
    const w = lonLatZuWelt(karte.lon, karte.lat);
    aus.push({id: stadt.id, countryId: stadt.countryId, x: w.x, z: w.z});
  }
  return aus;
}

function schliesseTruppWahl(): void {
  truppWahl = null;
  truppSheet.hidden = true;
  truppZielBanner?.remove();
  truppZielBanner = null;
  walkSession?.bewegungen.setzeVorschau(null);
}

/** v7.7: Eroberungs-Meldung ausblenden (Timer und DOM aufraeumen). */
function versteckeErobertHinweis(): void {
  if (erobertTimer !== null) {
    window.clearTimeout(erobertTimer);
    erobertTimer = null;
  }
  erobertHinweis?.remove();
  erobertHinweis = null;
}

/** v7.7: Von der Eroberungs-Meldung aus Truppen zur neuen Stadt schicken. */
function oeffneTruppenFuerZiel(targetCityId: string): void {
  if (mode !== 'game' || !state || !humanNationId) return;
  versteckeErobertHinweis();
  const ziel = state.cities[targetCityId];
  if (!ziel || ziel.ownerId !== humanNationId) return;
  const nationId = humanNationId;
  let besteId: string | null = null;
  let besteTicks = Infinity;
  for (const stadt of Object.values(state.cities)) {
    if (stadt.ownerId !== nationId || stadt.id === targetCityId) continue;
    if (totalUnits(stadt.units) <= 0) continue;
    for (const z of truppenZiele(state, nationId, stadt.id)) {
      if (z.toCityId !== targetCityId || !z.erreichbar || z.art !== 'move') continue;
      const ticks = z.ticks ?? 0;
      if (ticks < besteTicks) {
        besteTicks = ticks;
        besteId = stadt.id;
      }
    }
  }
  if (besteId) {
    oeffneTruppWahl(besteId, targetCityId);
    return;
  }
  // Keine eigene Stadt in Reichweite: Stadtpanel oeffnen und den Grund zeigen.
  selectCity(targetCityId);
  panelMessage = {
    text: 'Keine eigene Stadt mit Truppen in Reichweite. Baue zuerst Truppen in einer Nachbarstadt.',
    ok: false,
  };
  renderPanel();
}

/** v7.7: Kurze Meldung nach eigener Eroberung: neue Stadt mit 'Truppen hinschicken' und 'Ausbauen'. */
function zeigeErobertHinweis(cityId: string): void {
  if (mode !== 'game' || !state || !humanNationId || !walkHost) return;
  const city = state.cities[cityId];
  const nation = state.nations[humanNationId];
  if (!city || !nation || city.ownerId !== humanNationId) return;
  versteckeErobertHinweis();
  const box = document.createElement('div');
  box.className = 'ekw-erobert ek-erobert-hinweis';
  box.dataset.ekUi = 'erobert';
  box.dataset.testid = 'ek-erobert-hinweis';
  box.setAttribute('role', 'status');
  const kopf = document.createElement('div');
  kopf.className = 'ekw-erobert-kopf';
  const titel = document.createElement('p');
  titel.className = 'ekw-erobert-titel';
  titel.textContent = `${city.name} ist jetzt deine Stadt.`;
  const schliessen = document.createElement('button');
  schliessen.type = 'button';
  schliessen.className = 'ekw-erobert-close';
  schliessen.dataset.testid = 'ek-erobert-close';
  schliessen.setAttribute('aria-label', 'Meldung schließen');
  schliessen.textContent = '✕';
  schliessen.addEventListener('click', versteckeErobertHinweis);
  kopf.append(titel, schliessen);
  const text = document.createElement('p');
  text.className = 'ekw-erobert-text';
  text.textContent = 'Schick Truppen hin oder baue die Stadt sofort aus.';
  const aktionen = document.createElement('div');
  aktionen.className = 'ekw-erobert-aktionen';
  const truppen = document.createElement('button');
  truppen.type = 'button';
  truppen.className = 'ekw-erobert-btn ekw-erobert-btn--haupt';
  truppen.dataset.testid = 'ek-erobert-truppen';
  truppen.textContent = 'Truppen hinschicken';
  truppen.addEventListener('click', () => oeffneTruppenFuerZiel(cityId));
  const ausbau = document.createElement('button');
  ausbau.type = 'button';
  ausbau.className = 'ekw-erobert-btn';
  ausbau.dataset.testid = 'ek-erobert-ausbau';
  ausbau.textContent = 'Ausbauen';
  const angebot = cityUpgradeOffer(nation, city);
  if (!angebot.enabled) {
    ausbau.disabled = true;
    ausbau.title = angebot.reason ?? 'Ausbau gerade nicht möglich.';
  }
  ausbau.addEventListener('click', () => {
    if (!state || !humanNationId) return;
    const jetzt = state.cities[cityId];
    const jetztNation = state.nations[humanNationId];
    if (!jetzt || !jetztNation) return;
    const o = cityUpgradeOffer(jetztNation, jetzt);
    if (!o.enabled) {
      ausbau.title = o.reason ?? 'Ausbau gerade nicht möglich.';
      tonSpielen('fehler');
      return;
    }
    versteckeErobertHinweis();
    doCommand({type: 'upgradeCity', cityId}, `${jetzt.name} ausgebaut.`);
  });
  aktionen.append(truppen, ausbau);
  box.append(kopf, text, aktionen);
  walkHost.appendChild(box);
  erobertHinweis = box;
  erobertTimer = window.setTimeout(() => {
    erobertHinweis?.remove();
    erobertHinweis = null;
    erobertTimer = null;
  }, 15000);
}

// --- v9.0: Truppen aufstellen (klares Fenster: Art, grosse Menge, +/−, Alle, grosser Knopf) ---
/** Groesste moegliche Stueckzahl fuer diese Stadt und Art (0 = gerade nicht moeglich). */
function spawnMaxFuer(cityId: string, unit: UnitType): {max: number; grund: string | null} {
  if (!state || !humanNationId) return {max: 0, grund: 'Kein Spiel.'};
  const eins = einsatzPruefung(state, humanNationId, cityId, unit, 1);
  if (!eins.ok) return {max: 0, grund: eins.reason};
  let lo = 1;
  let hi = MAX_BUILD_COUNT;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (einsatzPruefung(state, humanNationId, cityId, unit, mid).ok) lo = mid;
    else hi = mid - 1;
  }
  return {max: lo, grund: null};
}

/** Eigene Staedte fuer die Auswahl (Hauptstadt zuerst). */
function eigeneSpawnStaedte(): CityState[] {
  if (!state || !humanNationId) return [];
  const cap = state.nations[humanNationId]?.capitalCityId ?? null;
  return Object.values(state.cities)
    .filter((c) => c.ownerId === humanNationId)
    .sort((a, b) => Number(b.id === cap) - Number(a.id === cap) || a.name.localeCompare(b.name, 'de'));
}

function schliesseSpawnWahl(): void {
  if (!spawnWahl && spawnSheet.hidden) return;
  spawnWahl = null;
  spawnSheet.hidden = true;
  if (walkMode) syncWalkUi();
}

/** Oeffnet das Truppen-auftstellen-Fenster (optional mit vorgewaehlter Art). */
function oeffneSpawnWahl(unit: UnitType = 'infantry'): void {
  if (mode !== 'game' || !state || !humanNationId) return;
  const staedte = eigeneSpawnStaedte();
  if (staedte.length === 0) {
    zeigeToast('Keine eigene Stadt vorhanden.', false);
    return;
  }
  // Bevorzugt eine Stadt, in der die gewaehlte Art gerade moeglich ist.
  const stadt = staedte.find((c) => spawnMaxFuer(c.id, unit).max > 0) ?? staedte[0];
  if (truppWahl) schliesseTruppWahl();
  if (overlay) closeOverlay();
  if (landAktion) schliesseLandAktion();
  if (selectedCityId) selectCity(null);
  walkStadtPanel?.verstecke();
  spawnWahl = {unit, anzahl: 1, cityId: stadt.id, hinweis: null};
  renderSpawnWahl();
  spawnSheet.hidden = false;
  syncWalkUi();
  walkHud?.setzeOffen(false);
}

/** Zeichnet das Truppen-auftstellen-Fenster. */
function renderSpawnWahl(): void {
  if (!spawnWahl || !state || !humanNationId) {
    schliesseSpawnWahl();
    return;
  }
  const gameState = state;
  const nationId = humanNationId;
  const wahl = spawnWahl;
  const nation = gameState.nations[nationId];
  const staedte = eigeneSpawnStaedte();
  if (!nation || staedte.length === 0) {
    schliesseSpawnWahl();
    return;
  }
  if (!staedte.some((c) => c.id === wahl.cityId)) wahl.cityId = staedte[0].id;
  const stadt = gameState.cities[wahl.cityId];
  if (!stadt) {
    schliesseSpawnWahl();
    return;
  }
  spawnBody.replaceChildren();

  const kopf = el('p', 'ek-trupp-von', 'ek-spawn-vorrat');
  kopf.textContent = `Geld: ${formatNumber(Math.floor(nation.money))} · Mannstärke: ${formatNumber(Math.floor(nation.manpower))}`;
  spawnBody.appendChild(kopf);

  // Stadt, in der die Truppen entstehen.
  const stadtBox = el('div', 'ek-trupp-ziel-box');
  const stadtLabel = document.createElement('label');
  stadtLabel.className = 'ek-trupp-label';
  stadtLabel.htmlFor = 'ek-spawn-stadt';
  stadtLabel.textContent = 'Stadt';
  const stadtSelect = document.createElement('select');
  stadtSelect.className = 'ek-trupp-ziel';
  stadtSelect.id = 'ek-spawn-stadt';
  stadtSelect.dataset.testid = 'ek-spawn-stadt';
  for (const c of staedte) {
    const opt = document.createElement('option');
    opt.value = c.id;
    const cap = gameState.nations[nationId]?.capitalCityId === c.id;
    opt.textContent = `${c.name}${cap ? ' · Hauptstadt' : ''} · ${formatNumber(truppenAnzahl(c.units))} Truppen`;
    if (c.id === wahl.cityId) opt.selected = true;
    stadtSelect.appendChild(opt);
  }
  stadtSelect.addEventListener('change', () => {
    if (!spawnWahl) return;
    spawnWahl.cityId = stadtSelect.value;
    spawnWahl.hinweis = null;
    renderSpawnWahl();
  });
  stadtBox.append(stadtLabel, stadtSelect);
  spawnBody.appendChild(stadtBox);

  // Einheitenart waehlen (Art + Kosten pro Stueck).
  const artLabel = el('span', 'ek-trupp-label');
  artLabel.textContent = 'Einheitenart';
  spawnBody.appendChild(artLabel);
  const arten = el('div', 'ek-trupp-arten ek-spawn-arten', 'ek-spawn-arten');
  for (const unit of UNIT_TYPES) {
    const def = UNIT_DEFS[unit];
    const kosten = unitCost(nation.technologies, unit);
    const btn = el('button', `ek-trupp-art${wahl.unit === unit ? ' is-active' : ''}`.trim(), `ek-spawn-einheit-${unit}`);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', wahl.unit === unit ? 'true' : 'false');
    const name = el('span', 'ek-trupp-art-name');
    name.textContent = def.name;
    const zahl = el('span', 'ek-trupp-art-zahl');
    zahl.textContent = `${kosten.money} G`;
    btn.append(name, zahl);
    btn.addEventListener('click', () => {
      if (!spawnWahl) return;
      spawnWahl.unit = unit;
      spawnWahl.hinweis = null;
      const max = spawnMaxFuer(spawnWahl.cityId, unit).max;
      spawnWahl.anzahl = max > 0 ? Math.min(Math.max(1, spawnWahl.anzahl), max) : 0;
      renderSpawnWahl();
    });
    arten.appendChild(btn);
  }
  spawnBody.appendChild(arten);

  const def = UNIT_DEFS[wahl.unit];
  const maxInfo = spawnMaxFuer(wahl.cityId, wahl.unit);
  const max = maxInfo.max;
  wahl.anzahl = max > 0 ? Math.min(Math.max(1, wahl.anzahl), max) : 0;
  const kosten = unitCost(nation.technologies, wahl.unit);
  const ticks = einsatzTicks(gameState, nationId, wahl.unit);

  // Grosse Zahl: welche Art und wie viele auf einmal.
  const anzahlBox = el('div', 'ek-trupp-anzahl-box ek-spawn-anzahl-box');
  const grossBox = el('div', 'ek-spawn-gross-box');
  const gross = el('div', 'ek-spawn-gross');
  const grossZahl = el('strong', 'ek-spawn-zahl', 'ek-spawn-anzahl');
  grossZahl.textContent = String(wahl.anzahl);
  const grossArt = el('span', 'ek-spawn-art');
  grossArt.textContent = def.name;
  gross.append(grossZahl, grossArt);
  const vonZeile = el('span', 'ek-spawn-max', 'ek-spawn-max');
  vonZeile.textContent = max > 0 ? `von höchstens ${max} · ${kosten.money} Geld und ${formatNumber(kosten.manpower)} Mann je Stück` : 'gerade nicht verfügbar';
  grossBox.append(gross, vonZeile);
  anzahlBox.appendChild(grossBox);

  const zeile = el('div', 'ek-trupp-anzahl-zeile ek-spawn-zeile');
  const minus = el('button', 'ek-trupp-step ek-spawn-step', 'ek-spawn-minus');
  minus.type = 'button';
  minus.textContent = '−';
  minus.setAttribute('aria-label', 'Weniger Truppen');
  const regler = document.createElement('input');
  regler.type = 'range';
  regler.className = 'ek-trupp-regler';
  regler.id = 'ek-spawn-regler';
  regler.dataset.testid = 'ek-spawn-anzahl';
  regler.min = '1';
  regler.max = String(Math.max(1, max));
  regler.step = '1';
  regler.value = String(Math.max(1, wahl.anzahl));
  regler.disabled = max <= 0;
  regler.setAttribute('aria-label', 'Anzahl Truppen');
  const plus = el('button', 'ek-trupp-step ek-spawn-step', 'ek-spawn-plus');
  plus.type = 'button';
  plus.textContent = '+';
  plus.setAttribute('aria-label', 'Mehr Truppen');
  const alle = el('button', 'ek-spawn-alle', 'ek-spawn-alle');
  alle.type = 'button';
  alle.textContent = 'Alle';
  zeile.append(minus, regler, plus, alle);
  anzahlBox.appendChild(zeile);
  spawnBody.appendChild(anzahlBox);

  const kostenZeile = el('p', 'ek-spawn-kosten', 'ek-spawn-kosten');
  const setzeKosten = (): void => {
    if (!spawnWahl) return;
    const n = spawnWahl.anzahl;
    kostenZeile.textContent = max > 0
      ? `Kosten: ${formatNumber(kosten.money * n)} Geld · ${formatNumber(kosten.manpower * n)} Mann · fertig in ${ticks} ${ticks === 1 ? 'Tag' : 'Tagen'}`
      : 'Für diese Art fehlt gerade Geld, Mannstärke oder ein nötiger Hafen/Flughafen.';
  };
  const start = el('button', 'ek-trupp-loss ek-spawn-loss', 'ek-spawn-start');
  start.type = 'button';
  const sync = (): void => {
    if (!spawnWahl) return;
    const n = spawnWahl.anzahl;
    grossZahl.textContent = String(n);
    regler.value = String(Math.max(1, n));
    minus.disabled = n <= 1;
    plus.disabled = n >= max;
    alle.disabled = max <= 0 || n >= max;
    regler.disabled = max <= 0;
    start.disabled = !(n > 0 && max > 0);
    start.textContent = n > 0 && max > 0 ? `Aufstellen: ${n} ${def.name}` : `${def.name} aufstellen`;
    setzeKosten();
  };
  minus.addEventListener('click', () => {
    if (!spawnWahl) return;
    spawnWahl.anzahl = Math.max(1, spawnWahl.anzahl - 1);
    spawnWahl.hinweis = null;
    sync();
  });
  plus.addEventListener('click', () => {
    if (!spawnWahl) return;
    spawnWahl.anzahl = Math.min(max, spawnWahl.anzahl + 1);
    spawnWahl.hinweis = null;
    sync();
  });
  alle.addEventListener('click', () => {
    if (!spawnWahl) return;
    spawnWahl.anzahl = max;
    spawnWahl.hinweis = null;
    sync();
  });
  regler.addEventListener('input', () => {
    if (!spawnWahl) return;
    spawnWahl.anzahl = Math.max(1, Math.min(max, Math.round(regler.valueAsNumber) || 1));
    spawnWahl.hinweis = null;
    sync();
  });

  if (max <= 0 && maxInfo.grund) {
    const grund = el('p', 'ek-trupp-hinweis', 'ek-spawn-grund');
    grund.setAttribute('role', 'status');
    grund.textContent = maxInfo.grund;
    spawnBody.appendChild(grund);
  }
  if (wahl.hinweis) {
    const hinweis = el('p', 'ek-trupp-hinweis', 'ek-spawn-hinweis');
    hinweis.setAttribute('role', 'status');
    hinweis.textContent = wahl.hinweis;
    spawnBody.appendChild(hinweis);
  }

  const regel = el('p', 'ek-trupp-regel');
  regel.textContent = 'Die Truppen entstehen in der gewählten Stadt nach der Wartezeit. Kosten werden sofort abgezogen.';
  spawnBody.append(kostenZeile, regel, start);
  sync();

  start.addEventListener('click', () => {
    if (!spawnWahl || !state || !humanNationId) return;
    const w = spawnWahl;
    const ziel = state.cities[w.cityId];
    if (!ziel || w.anzahl <= 0) {
      tonSpielen('fehler');
      return;
    }
    const n = w.anzahl;
    const art = UNIT_DEFS[w.unit].name;
    const dauer = einsatzTicks(state, humanNationId, w.unit);
    const res = doCommand(
      {type: 'spawnUnit', cityId: w.cityId, unit: w.unit, count: n},
      `${n} ${art} nach ${ziel.name} entsandt – fertig in ${dauer} ${dauer === 1 ? 'Tag' : 'Tagen'}.`,
    );
    if (res.ok) {
      const text = panelMessage?.text ?? `${n} ${art} nach ${ziel.name} entsandt.`;
      schliesseSpawnWahl();
      syncWalkUi();
      zeigeWalkMeldung(text, 3400);
      zeigeToast(text, true);
    } else {
      w.hinweis = panelMessage?.text ?? 'Das geht gerade nicht.';
      renderSpawnWahl();
    }
  });
}

/** Oeffnet das Truppenfenster fuer eine eigene Startstadt (optional mit vorgewaehltem Ziel). */
function oeffneTruppWahl(fromCityId: string, zielCityId: string | null = null): void {
  if (mode !== 'game' || !state || !humanNationId) return;
  const city = state.cities[fromCityId];
  if (!city || city.ownerId !== humanNationId) return;
  const wahl = truppEinheitWaehlen(city, null);
  const zielGueltig = zielCityId && zielCityId !== fromCityId && state.cities[zielCityId] ? zielCityId : null;
  truppWahl = {
    fromCityId,
    unit: wahl.unit,
    anzahl: wahl.max > 0 ? (zielGueltig ? wahl.max : 1) : 0,
    zielCityId: zielGueltig,
    hinweis: null,
    zielWaehlen: false,
  };
  versteckeErobertHinweis();
  if (spawnWahl) schliesseSpawnWahl();
  beendeWalkTruppenModus();
  if (walkSpawnModus) beendeWalkSpawnModus();
  if (landAktion) schliesseLandAktion();
  if (selectedCityId) selectCity(null);
  walkStadtPanel?.verstecke();
  truppZielBanner?.remove();
  truppZielBanner = null;
  renderTruppWahl();
  truppSheet.hidden = false;
  syncWalkUi();
  walkHud?.setzeOffen(false);
}

/** Zielwahl ueber die Karte: Fenster zu, Banner an, naechster Tipp waehlt die Zielstadt. */
function starteTruppZielWahl(): void {
  if (!truppWahl || !state) return;
  truppWahl.zielWaehlen = true;
  truppWahl.hinweis = null;
  truppSheet.hidden = true;
  walkSession?.bewegungen.setzeVorschau(null);
  if (!truppZielBanner) {
    truppZielBanner = document.createElement('div');
    truppZielBanner.className = 'ekw-truppen-banner ek-trupp-banner';
    truppZielBanner.dataset.ekUi = 'trupp';
    truppZielBanner.dataset.testid = 'ek-trupp-ziel-banner';
    const text = document.createElement('span');
    text.className = 'ekw-truppen-banner-text';
    text.dataset.testid = 'ek-trupp-ziel-hinweis';
    text.textContent = 'Ziel auf der Karte antippen (eigene Stadt = Verstärkung, fremde Stadt im Krieg = Angriff)';
    const zurueck = document.createElement('button');
    zurueck.type = 'button';
    zurueck.className = 'ekw-truppen-banner-btn';
    zurueck.dataset.testid = 'ek-trupp-ziel-cancel';
    zurueck.textContent = 'Zurück';
    zurueck.addEventListener('click', () => {
      if (truppWahl) truppWahl.zielWaehlen = false;
      truppZielBanner?.remove();
      truppZielBanner = null;
      if (truppWahl) {
        renderTruppWahl();
        truppSheet.hidden = false;
      }
      syncWalkUi();
    });
    truppZielBanner.append(text, zurueck);
    walkHost.appendChild(truppZielBanner);
  }
  syncWalkUi();
  walkHud?.setzeOffen(false);
}

function setzeTruppZielHinweis(text: string): void {
  const elText = truppZielBanner?.querySelector<HTMLElement>('.ekw-truppen-banner-text');
  if (elText) elText.textContent = text;
}

/** Zielstadt unter dem Finger: Stadt direkt oder naechste Stadt im angetippten Land. */
type TruppZielErgebnis =
  | {stadtId: string; x: number; z: number; art: 'eigen' | 'feind' | 'neutral'}
  | {fehler: string};

/** Zielstadt unter dem Finger: Stadt direkt oder Stadt im angetippten Land nahe der Bildmitte. */
function truppZielStadtUnter(
  laufwelt: Laufwelt,
  staedte: Staedte3d,
  lx: number,
  ly: number,
  breite: number,
  hoehe: number,
  touch: boolean,
): TruppZielErgebnis | null {
  if (!state || !humanNationId) return null;
  const treffer = stadtTreffer(laufwelt, staedte, lx, ly, breite, hoehe, touch);
  if (treffer && state.cities[treffer]) {
    const feld = state.cities[treffer];
    const karte = cityById.get(treffer);
    const w = karte ? lonLatZuWelt(karte.lon, karte.lat) : {x: 0, z: 0};
    const art = feld.ownerId === humanNationId ? 'eigen' : areAllied(state, humanNationId, feld.ownerId) ? 'neutral' : 'feind';
    return {stadtId: treffer, x: w.x, z: w.z, art};
  }
  const radius = touch ? LAND_TREFFER_RADIUS_TOUCH : LAND_TREFFER_RADIUS_MAUS;
  const landId = laufwelt.landUnter(lx, ly, breite, hoehe, radius);
  if (!landId) return {fehler: 'Bitte auf eine Stadt oder ein Land mit einer Stadt antippen.'};
  const gameState = state;
  const kandidaten: {id: string; x: number; y: number}[] = [];
  for (const c of mapData.cities) {
    if (c.country !== landId || !gameState.cities[c.id]) continue;
    const p = staedte.bildschirmPunkt(c.id, breite, hoehe);
    if (p) kandidaten.push({id: c.id, x: p.x, y: p.y});
  }
  const beste = stadtInBildmitte(kandidaten, breite, hoehe);
  if (!beste) {
    const land = mapData.countries.find((l) => l.id === landId);
    const name = land?.name ?? landId;
    return {fehler: `Keine Stadt von ${name} im Bild. Bitte Karte dorthin drehen oder Stadt direkt antippen.`};
  }
  const feld = gameState.cities[beste.id];
  const karte = cityById.get(beste.id) ?? mapData.cities.find((c) => c.id === beste.id);
  const w = karte ? lonLatZuWelt(karte.lon, karte.lat) : {x: 0, z: 0};
  const art = feld.ownerId === humanNationId ? 'eigen' : areAllied(gameState, humanNationId, feld.ownerId) ? 'neutral' : 'feind';
  return {stadtId: beste.id, x: w.x, z: w.z, art};
}

/** v9.0: Vorschau-Linie Start -> Ziel mit Menge im 3D-Bild (auch bei Zielwahl per Karte). */
function truppVorschauZeigen(zielOverride?: string | null): void {
  const ebene = walkSession?.bewegungen;
  if (!ebene) return;
  const wahl = truppWahl;
  const zielId = zielOverride === undefined ? wahl?.zielCityId ?? null : zielOverride;
  if (!wahl || !state || !humanNationId || !zielId || zielId === wahl.fromCityId || wahl.anzahl <= 0) {
    ebene.setzeVorschau(null);
    return;
  }
  const from = mapData.cities.find((c) => c.id === wahl.fromCityId);
  const to = mapData.cities.find((c) => c.id === zielId);
  if (!from || !to) {
    ebene.setzeVorschau(null);
    return;
  }
  const def = UNIT_DEFS[wahl.unit];
  const land = !def.harborToHarbor && !def.needsAirport;
  const pfad = land ? landwegFuer(from.id, to.id) ?? null : null;
  ebene.setzeVorschau({
    von: {lon: from.lon, lat: from.lat},
    nach: {lon: to.lon, lat: to.lat},
    pfad,
    anzahl: wahl.anzahl,
    einheit: wahl.unit,
    farbe: nationColors[humanNationId] ?? '#ffd45c',
  });
}

/** Zeichnet das Truppenfenster (Art, Anzahl mit Regler und +/−, Alle, Ziel, Losschicken). */
function renderTruppWahl(): void {
  if (!truppWahl || !state || !humanNationId) {
    schliesseTruppWahl();
    return;
  }
  const gameState = state;
  const nationId = humanNationId;
  const wahl = truppWahl;
  const city = gameState.cities[wahl.fromCityId];
  if (!city || city.ownerId !== nationId) {
    schliesseTruppWahl();
    return;
  }
  truppBody.replaceChildren();

  const von = el('div', 'ek-trupp-von', 'ek-trupp-von');
  von.textContent = `Von ${city.name} · ${truppenAnzahl(city.units)} Truppen`;
  truppBody.appendChild(von);

  // Einheitenart (bestehende Arten, Bestand je Art).
  const arten = el('div', 'ek-trupp-arten');
  for (const unit of UNIT_TYPES) {
    const def = UNIT_DEFS[unit];
    const bestand = city.units[unit] ?? 0;
    const btn = el('button', `ek-trupp-art${wahl.unit === unit ? ' is-active' : ''}`.trim(), `ek-trupp-einheit-${unit}`);
    btn.type = 'button';
    btn.disabled = bestand <= 0;
    btn.setAttribute('aria-pressed', wahl.unit === unit ? 'true' : 'false');
    const name = el('span', 'ek-trupp-art-name');
    name.textContent = def.name;
    const zahl = el('span', 'ek-trupp-art-zahl');
    zahl.textContent = `${bestand}`;
    btn.append(name, zahl);
    btn.addEventListener('click', () => {
      const gewaehlt = truppEinheitWaehlen(city, unit);
      wahl.unit = gewaehlt.unit;
      wahl.anzahl = truppAnzahl(gewaehlt.max, wahl.anzahl > 0 ? wahl.anzahl : 1);
      wahl.hinweis = null;
      renderTruppWahl();
    });
    arten.appendChild(btn);
  }
  truppBody.appendChild(arten);

  // Anzahl: grosse Zahl (Art + Menge), −/+ und Schieberegler, "Alle", Maximum = Bestand der gewaehlten Art.
  const max = city.units[wahl.unit] ?? 0;
  wahl.anzahl = truppAnzahl(max, wahl.anzahl);
  const anzahlBox = el('div', 'ek-trupp-anzahl-box');
  const grossBox = el('div', 'ek-trupp-gross-box');
  const gross = el('div', 'ek-trupp-gross');
  const grossZahl = el('strong', 'ek-trupp-gross-zahl', 'ek-trupp-gross');
  grossZahl.textContent = String(wahl.anzahl);
  const grossArt = el('span', 'ek-trupp-gross-art');
  grossArt.textContent = `${UNIT_DEFS[wahl.unit].name} von höchstens ${max}`;
  gross.append(grossZahl, grossArt);
  grossBox.appendChild(gross);
  anzahlBox.appendChild(grossBox);
  const label = document.createElement('label');
  label.className = 'ek-trupp-label';
  label.htmlFor = 'ek-trupp-anzahl';
  label.textContent = 'Anzahl';
  const zeile = el('div', 'ek-trupp-anzahl-zeile');
  const minus = el('button', 'ek-trupp-step', 'ek-trupp-minus');
  minus.type = 'button';
  minus.textContent = '−';
  minus.setAttribute('aria-label', 'Weniger Truppen');
  minus.disabled = wahl.anzahl <= 1;
  const regler = document.createElement('input');
  regler.type = 'range';
  regler.className = 'ek-trupp-regler';
  regler.id = 'ek-trupp-anzahl';
  regler.dataset.testid = 'ek-trupp-anzahl';
  regler.min = '1';
  regler.max = String(Math.max(1, max));
  regler.step = '1';
  regler.value = String(Math.max(1, wahl.anzahl));
  regler.disabled = max <= 0;
  regler.setAttribute('aria-label', 'Anzahl Truppen');
  const plus = el('button', 'ek-trupp-step', 'ek-trupp-plus');
  plus.type = 'button';
  plus.textContent = '+';
  plus.setAttribute('aria-label', 'Mehr Truppen');
  plus.disabled = wahl.anzahl >= max;
  const alle = el('button', 'ek-trupp-alle', 'ek-trupp-alle');
  alle.type = 'button';
  alle.textContent = 'Alle';
  alle.disabled = max <= 0 || wahl.anzahl >= max;
  alle.setAttribute('aria-label', 'Alle Truppen dieser Art wählen');
  const wert = el('span', 'ek-trupp-wert', 'ek-trupp-anzahl-wert');
  wert.textContent = `${wahl.anzahl} / ${max}`;
  zeile.append(minus, regler, plus, alle, wert);
  anzahlBox.append(label, zeile);
  minus.addEventListener('click', () => {
    wahl.anzahl = truppAnzahl(max, wahl.anzahl - 1);
    wahl.hinweis = null;
    renderTruppWahl();
  });
  plus.addEventListener('click', () => {
    wahl.anzahl = truppAnzahl(max, wahl.anzahl + 1);
    wahl.hinweis = null;
    renderTruppWahl();
  });
  alle.addEventListener('click', () => {
    wahl.anzahl = truppAnzahl(max, max);
    wahl.hinweis = null;
    renderTruppWahl();
  });
  regler.addEventListener('input', () => {
    wahl.anzahl = truppAnzahl(max, regler.valueAsNumber);
    wert.textContent = `${wahl.anzahl} / ${max}`;
    grossZahl.textContent = String(wahl.anzahl);
    minus.disabled = wahl.anzahl <= 1;
    plus.disabled = wahl.anzahl >= max;
    alle.disabled = max <= 0 || wahl.anzahl >= max;
    const los = truppBody.querySelector<HTMLButtonElement>('[data-testid="ek-trupp-losschicken"]');
    if (los) {
      los.disabled = !(wahl.zielCityId && wahl.anzahl > 0);
      los.textContent = `Losschicken (${wahl.anzahl} ${UNIT_DEFS[wahl.unit].name})`;
    }
    truppVorschauZeigen();
  });
  truppBody.appendChild(anzahlBox);

  // Ziel: Dropdown mit erreichbaren Zielen oder Ziel auf der Karte antippen.
  const ziele = truppenZiele(gameState, nationId, wahl.fromCityId);
  zielCache = new Map(ziele.map((ziel) => [ziel.toCityId, ziel]));
  const zielBox = el('div', 'ek-trupp-ziel-box');
  const zielLabel = document.createElement('label');
  zielLabel.className = 'ek-trupp-label';
  zielLabel.htmlFor = 'ek-trupp-ziel';
  zielLabel.textContent = 'Ziel';
  const select = document.createElement('select');
  select.className = 'ek-trupp-ziel';
  select.id = 'ek-trupp-ziel';
  select.dataset.testid = 'ek-trupp-ziel';
  const leer = document.createElement('option');
  leer.value = '';
  leer.textContent = 'Zielstadt wählen …';
  select.appendChild(leer);
  let gefunden = false;
  for (const ziel of ziele) {
    const opt = document.createElement('option');
    opt.value = ziel.toCityId;
    opt.disabled = !ziel.erreichbar;
    const artText = ziel.art === 'attack' ? 'Angriff' : 'Verstärkung';
    opt.textContent = `${zielBeschreibung(ziel)} · ${artText}${ziel.erreichbar ? '' : ' (nicht erreichbar)'}`;
    if (wahl.zielCityId === ziel.toCityId) {
      opt.selected = true;
      gefunden = true;
    }
    select.appendChild(opt);
  }
  if (wahl.zielCityId && !gefunden) {
    const feld = gameState.cities[wahl.zielCityId];
    const extra = document.createElement('option');
    extra.value = wahl.zielCityId;
    extra.textContent = `${feld?.name ?? wahl.zielCityId} · Ziel auf Karte`;
    extra.selected = true;
    select.appendChild(extra);
  }
  select.addEventListener('change', () => {
    wahl.zielCityId = select.value || null;
    wahl.hinweis = null;
    renderTruppWahl();
  });
  const karteBtn = el('button', 'ek-trupp-karte-btn', 'ek-trupp-ziel-karte');
  karteBtn.type = 'button';
  karteBtn.textContent = 'Ziel auf Karte antippen';
  karteBtn.addEventListener('click', () => starteTruppZielWahl());
  zielBox.append(zielLabel, select, karteBtn);
  truppBody.appendChild(zielBox);

  if (wahl.hinweis) {
    const hinweis = el('p', 'ek-trupp-hinweis', 'ek-trupp-hinweis');
    hinweis.setAttribute('role', 'status');
    hinweis.textContent = wahl.hinweis;
    truppBody.appendChild(hinweis);
  }
  const regel = el('p', 'ek-trupp-regel');
  regel.textContent = 'Eigene Stadt = Verstärkung · fremde Stadt im Krieg = Angriff · Truppen laufen mit Reisedauer.';
  truppBody.appendChild(regel);

  const fuss = el('div', 'ek-trupp-fuss');
  const stadtBtn = el('button', 'ek-trupp-stadtinfo', 'ek-trupp-stadtinfo');
  stadtBtn.type = 'button';
  stadtBtn.textContent = 'Stadtinfo';
  stadtBtn.addEventListener('click', () => {
    const id = wahl.fromCityId;
    schliesseTruppWahl();
    zeigeWalkStadt(id);
    syncWalkUi();
  });
  const losschicken = el('button', 'ek-trupp-loss', 'ek-trupp-losschicken');
  losschicken.type = 'button';
  losschicken.textContent = `Losschicken (${wahl.anzahl} ${UNIT_DEFS[wahl.unit].name})`;
  losschicken.disabled = !(wahl.zielCityId && wahl.anzahl > 0);
  losschicken.addEventListener('click', () => {
    if (!truppWahl || !state || !humanNationId) return;
    const w = truppWahl;
    const zielId = w.zielCityId;
    if (!zielId || w.anzahl <= 0) {
      tonSpielen('fehler');
      return;
    }
    const auswahl = {[w.unit]: w.anzahl} as UnitCount;
    const res = truppenZielAusfuehren(state, w.fromCityId, zielId, auswahl);
    if (res.ok) {
      const text = res.text;
      schliesseTruppWahl();
      syncWalkUi();
      zeigeWalkMeldung(text, 3400);
      zeigeToast(text, true);
    } else {
      w.hinweis = res.text;
      renderTruppWahl();
    }
  });
  fuss.append(stadtBtn, losschicken);
  truppBody.appendChild(fuss);
  truppVorschauZeigen();
}

/** Karten-Tipp auf eigenes/verbuendetes Land: passende Startstadt waehlen und Fenster oeffnen. */
function truppWahlFuerTipp(trefferStadtId: string | null, landId: string | null, punkt: {x: number; z: number} | null): boolean {
  if (mode !== 'game' || !state || !humanNationId) return false;
  const nationId = humanNationId;
  let quelleLand = landId;
  let quelleStadt: string | null = null;
  if (trefferStadtId) {
    const feld = state.cities[trefferStadtId];
    if (!feld) return false;
    if (feld.ownerId === nationId) {
      quelleLand = feld.ownerId;
      quelleStadt = trefferStadtId;
    } else if (areAllied(state, nationId, feld.ownerId)) {
      quelleLand = feld.ownerId;
    } else {
      // v7.6: Fremde Stadt/Land öffnet Stadtpanel bzw. Aktionsmenü (Krieg erklären/Angreifen) – kein Fehler-Toast.
      return false;
    }
  } else if (!quellLandErlaubt(quelleLand)) {
    return false;
  }
  const ergebnis = truppQuelleWaehlen(state, nationId, quelleLand, quelleStadt, eigeneTruppQuellen(), punkt);
  if (!ergebnis.ok) {
    panelMessage = {text: ergebnis.reason, ok: false};
    zeigeWalkMeldung(ergebnis.reason, 3400);
    zeigeToast(ergebnis.reason, false);
    return false;
  }
  oeffneTruppWahl(ergebnis.fromCityId);
  return true;
}

function quellLandErlaubt(landId: string | null): boolean {
  if (!state || !humanNationId) return false;
  return truppStartErlaubt(state, humanNationId, landId);
}

// --- v5.14: Truppen per Fliesen-Klick im Lauf-Modus (wie im Vorbild) ---------
/** Eine Fliese (Kartenstelle) unter Maus/Finger mit passender Zielstadt und Farbe. */
interface WalkFliese {
  x: number;
  z: number;
  landId: string;
  stadtId: string;
  name: string;
  art: 'eigen' | 'feind' | 'neutral';
}

// --- Meldungen: Banner (wichtig), Ticker (kurz), Verlauf im Panel -----------------------
const BANNER_MS = 6000;
const BANNER_MAX = 4;
let bannerWarteschlange: {text: string; verlust: boolean; stimmung: 'gut' | 'schlecht' | null}[] = [];
let bannerTimer: number | null = null;
let bannerAktiv = false;

/** Wichtige Meldung groß oben zeigen (Warteschlange, verschwindet von selbst). */
function zeigeBanner(text: string, verlust = false, stimmung: 'gut' | 'schlecht' | null = null): void {
  if (!text) return;
  const letzter = bannerWarteschlange[bannerWarteschlange.length - 1];
  if (
    bannerAktiv &&
    bannerBox.textContent === text &&
    bannerBox.classList.contains('ek-banner--verlust') === verlust &&
    bannerBox.classList.contains('ek-banner--gut') === (stimmung === 'gut') &&
    bannerBox.classList.contains('ek-banner--schlecht') === (stimmung === 'schlecht')
  ) return;
  if (letzter && letzter.text === text && letzter.verlust === verlust && letzter.stimmung === stimmung) return;
  bannerWarteschlange.push({text, verlust, stimmung});
  while (bannerWarteschlange.length > BANNER_MAX) bannerWarteschlange.shift();
  if (!bannerAktiv) bannerNaechste();
}

function bannerNaechste(): void {
  if (bannerTimer !== null) {
    window.clearTimeout(bannerTimer);
    bannerTimer = null;
  }
  const auftrag = bannerWarteschlange.shift();
  if (!auftrag) {
    bannerAktiv = false;
    bannerBox.hidden = true;
    bannerBox.textContent = '';
    bannerBox.classList.remove('ek-banner--verlust', 'ek-banner--gut', 'ek-banner--schlecht');
    return;
  }
  bannerAktiv = true;
  bannerBox.textContent = auftrag.text;
  bannerBox.classList.toggle('ek-banner--verlust', auftrag.verlust);
  bannerBox.classList.toggle('ek-banner--gut', auftrag.stimmung === 'gut');
  bannerBox.classList.toggle('ek-banner--schlecht', auftrag.stimmung === 'schlecht');
  bannerBox.hidden = false;
  bannerTimer = window.setTimeout(() => {
    bannerTimer = null;
    bannerNaechste();
  }, BANNER_MS);
}

function bannerLeeren(): void {
  if (bannerTimer !== null) {
    window.clearTimeout(bannerTimer);
    bannerTimer = null;
  }
  bannerWarteschlange = [];
  bannerAktiv = false;
  bannerBox.hidden = true;
  bannerBox.textContent = '';
  bannerBox.classList.remove('ek-banner--verlust', 'ek-banner--gut', 'ek-banner--schlecht');
}

const TICKER_KURZ_MS = 3200;
const TICKER_MAX = 5;
let tickerWarteschlange: {text: string; ms: number; verlust: boolean; stimmung: 'gut' | 'schlecht' | null}[] = [];
let tickerTimer: number | null = null;
let tickerAktiv = false;
let tickerBasisVerlust = false;
let tickerBasisStimmung: 'gut' | 'schlecht' | null = null;

function tickerBasisText(): string {
  return newsText.textContent ?? '';
}

function tickerSetzen(text: string, verlust = false, stimmung: 'gut' | 'schlecht' | null = null): void {
  if (walkHud) walkHud.setzeTicker(text, verlust, stimmung);
}

function tickerNaechste(): void {
  if (tickerTimer !== null) {
    window.clearTimeout(tickerTimer);
    tickerTimer = null;
  }
  const auftrag = tickerWarteschlange.shift();
  if (!auftrag) {
    tickerAktiv = false;
    tickerSetzen(tickerBasisText(), tickerBasisVerlust, tickerBasisStimmung);
    return;
  }
  tickerAktiv = true;
  tickerSetzen(auftrag.text, auftrag.verlust, auftrag.stimmung);
  tickerTimer = window.setTimeout(() => {
    tickerTimer = null;
    tickerNaechste();
  }, auftrag.ms);
}

/** Kurze Meldung im Ticker (Routine oder Rückmeldung), danach wieder die normale News-Zeile. */
function zeigeTickerKurz(text: string, ms = TICKER_KURZ_MS, verlust = false, stimmung: 'gut' | 'schlecht' | null = null): void {
  if (!walkHud || !text) return;
  const letzter = tickerWarteschlange[tickerWarteschlange.length - 1];
  if (letzter && letzter.text === text && letzter.verlust === verlust && letzter.stimmung === stimmung) return;
  tickerWarteschlange.push({text, ms, verlust, stimmung});
  while (tickerWarteschlange.length > TICKER_MAX) tickerWarteschlange.shift();
  if (!tickerAktiv) tickerNaechste();
}

/** Ticker auf die normale News-Zeile stellen, wenn gerade keine kurze Meldung läuft. */
function tickerBasisAktualisieren(): void {
  if (!tickerAktiv) tickerSetzen(tickerBasisText(), tickerBasisVerlust, tickerBasisStimmung);
}

function tickerLeeren(): void {
  if (tickerTimer !== null) {
    window.clearTimeout(tickerTimer);
    tickerTimer = null;
  }
  tickerWarteschlange = [];
  tickerAktiv = false;
  tickerBasisVerlust = false;
  tickerBasisStimmung = null;
  tickerSetzen(tickerBasisText(), false, null);
}

/** Kurze Meldung im Lauf-Ticker (z. B. Truppen geschickt), danach wieder die normale News. */
function zeigeWalkMeldung(text: string, ms = 2800): void {
  zeigeTickerKurz(text, ms);
}

/** Neue Ereignisse eines Tages verteilen: Wichtiges als Banner, Routine kurz im Ticker. */
function meldeNeueEreignisse(ereignisse: readonly GameEvent[]): void {
  if (!state || !humanNationId || ereignisse.length === 0) return;
  if (walkMode) {
    const wichtige = erstelleVerlauf(ereignisse, humanNationId, {anzahl: ereignisse.length, nurWichtig: true});
    for (const eintrag of wichtige) {
      zeigeBanner(eintrag.text, Boolean(eintrag.verlust), eintrag.stimmung ?? null);
      // v7.7/v7.8: Verlust rot, gute Diplomatie gruen zusaetzlich in der Ereigniszeile.
      if (eintrag.verlust) zeigeTickerKurz(eintrag.text, 4800, true, 'schlecht');
      else if (eintrag.stimmung === 'gut' && eintrag.stufe === 'wichtig') zeigeTickerKurz(eintrag.text, 4800, false, 'gut');
    }
  }
  const routine = erstelleVerlauf(
    ereignisse.filter((event) => meldungsStufe(event, humanNationId) === 'routine'),
    humanNationId,
    {anzahl: ereignisse.length, fensterTicks: 0},
  );
  for (const eintrag of routine) zeigeTickerKurz(eintrag.text, TICKER_KURZ_MS, Boolean(eintrag.verlust), eintrag.stimmung ?? null);
}

/** Einmal warnen (wichtig), wenn die eigenen Truppen ausgehen. */
function meldeKeineTruppen(hatteTruppen: boolean): void {
  if (!state || !humanNationId) return;
  if (!keineTruppenMeldungNoetig(state, humanNationId, hatteTruppen)) return;
  const nation = state.nations[humanNationId];
  pushEvent(state, 'info', ohneTruppenText(nation.name), {actorId: humanNationId, wichtigkeit: 'hoch'});
}

/** Schließt Truppenwahl-Karte und Ziel-Hinweis und blendet die Fliesen-Markierung aus. */
function beendeWalkTruppenModus(modusLeeren = true): void {
  walkTruppenZielAktiv = false;
  walkTruppenKarte?.remove();
  walkTruppenKarte = null;
  walkTruppenBanner?.remove();
  walkTruppenBanner = null;
  walkSession?.laufwelt.versteckeFlieseMarkierung();
  if (modusLeeren) {
    truppenModus = null;
    zielCache = new Map();
    walkGruppeNameDraft = '';
  }
}

/** v5.16: Spawn-Modus beenden (Banner und Modus entfernen). */
function beendeWalkSpawnModus(): void {
  walkSpawnModus = null;
  walkSpawnBanner?.remove();
  walkSpawnBanner = null;
}

/** v5.16: Banner-Text im Spawn-Modus mit laufenden Einsaetzen aktualisieren. */
function aktualisiereWalkSpawnBanner(): void {
  if (!walkSpawnBanner || !walkSpawnModus || !state || !humanNationId) return;
  const text = walkSpawnBanner.querySelector<HTMLElement>('.ekw-truppen-banner-text');
  if (!text) return;
  const einsaetze = einsatzLage(state, humanNationId);
  const laufend =
    einsaetze.length > 0
      ? ` · unterwegs: ${einsaetze
          .slice(0, 3)
          .map((e) => `${e.name} nach ${e.cityName} (noch ${e.ticksLeft} ${e.ticksLeft === 1 ? 'Tag' : 'Tage'})`)
          .join(', ')}`
      : '';
  text.textContent = `${UNIT_DEFS[walkSpawnModus.unit].name} platzieren · Feld antippen (grün = eigen, gelb = Bündnis, rot = gesperrt)${laufend}`;
}

/** v5.16: Kurze Meldung im Spawn-Banner (z. B. Fehler). */
function setzeWalkSpawnHinweis(text: string): void {
  const elText = walkSpawnBanner?.querySelector<HTMLElement>('.ekw-truppen-banner-text');
  if (elText) elText.textContent = text;
}

/** v9.0: Einheit gewaehlt -> klares Auftstellen-Fenster mit Menge oeffnen (ersetzt den alten 1-Stueck-Spawnmodus). */
function starteWalkSpawnModus(unit: UnitType): void {
  oeffneSpawnWahl(unit);
}

/** v6.9: Stadt unter einem sichtbaren Schild (Schild hat Vorrang vor dem Boden). */
function walkStadtSchildUnter(
  laufwelt: Laufwelt,
  staedte: Staedte3d,
  lx: number,
  ly: number,
  breite: number,
  hoehe: number,
  touch = false,
): {karte: (typeof mapData.cities)[number]; feld: CityState; art: 'eigen' | 'feind' | 'neutral'} | null {
  if (!state || !humanNationId) return null;
  const stadtId = stadtTreffer(laufwelt, staedte, lx, ly, breite, hoehe, touch);
  if (!stadtId) return null;
  const karte = mapData.cities.find((c) => c.id === stadtId);
  const feld = state.cities[stadtId];
  if (!karte || !feld) return null;
  const art: 'eigen' | 'feind' | 'neutral' =
    feld.ownerId === humanNationId ? 'eigen' : areAllied(state, humanNationId, feld.ownerId) ? 'neutral' : 'feind';
  return {karte, feld, art};
}

/** v5.16: Feld (Stadt) unter Maus/Finger fuer den Spawn-Modus mit Farbe (eigen, Buendnis, gesperrt). */
function walkFeldUnter(
  laufwelt: Laufwelt,
  staedte: Staedte3d,
  lx: number,
  ly: number,
  breite: number,
  hoehe: number,
  touch: boolean,
): WalkFliese | null {
  if (mode !== 'game' || !state || !humanNationId) return null;
  // v6.9: Ein Klick auf ein Stadtschild nimmt immer die Stadt des Schildes (auch wenn der Boden darunter woanders liegt).
  const schild = walkStadtSchildUnter(laufwelt, staedte, lx, ly, breite, hoehe, touch);
  if (schild) {
    const w = lonLatZuWelt(schild.karte.lon, schild.karte.lat);
    return {
      x: w.x,
      z: w.z,
      landId: schild.karte.country,
      stadtId: schild.karte.id,
      name: schild.feld.name || schild.karte.name,
      art: schild.art,
    };
  }
  const punkt = bodenPunktAusBildschirm(lx, ly, breite, hoehe, laufwelt.kamera);
  if (!punkt) return null;
  const radius = touch ? LAND_TREFFER_RADIUS_TOUCH : LAND_TREFFER_RADIUS_MAUS;
  const landId = laufwelt.landUnter(lx, ly, breite, hoehe, radius);
  if (!landId) return null;
  const gameState = state;
  const felder = mapData.cities.filter((c) => c.country === landId && gameState.cities[c.id]);
  if (felder.length === 0) return null;
  let wahl: (typeof felder)[number] | null = null;
  let beste = Infinity;
  for (const c of felder) {
    const w = lonLatZuWelt(c.lon, c.lat);
    const d = (w.x - punkt.x) * (w.x - punkt.x) + (w.z - punkt.z) * (w.z - punkt.z);
    if (d < beste) {
      beste = d;
      wahl = c;
    }
  }
  if (!wahl) return null;
  const feld = gameState.cities[wahl.id];
  const art: 'eigen' | 'feind' | 'neutral' =
    feld.ownerId === humanNationId ? 'eigen' : areAllied(gameState, humanNationId, feld.ownerId) ? 'neutral' : 'feind';
  return {x: punkt.x, z: punkt.z, landId, stadtId: wahl.id, name: feld.name || wahl.name, art};
}

/** Zielstadt und Farbe (eigen/Feind) für eine Fliesenstelle auf der Karte. */
function walkFlieseUnter(
  laufwelt: Laufwelt,
  staedte: Staedte3d,
  lx: number,
  ly: number,
  breite: number,
  hoehe: number,
  touch: boolean,
): WalkFliese | null {
  if (mode !== 'game' || !state || !humanNationId) return null;
  // v6.9: Ein Klick auf ein Stadtschild nimmt immer die Stadt des Schildes.
  const schild = walkStadtSchildUnter(laufwelt, staedte, lx, ly, breite, hoehe, touch);
  if (schild) {
    const w = lonLatZuWelt(schild.karte.lon, schild.karte.lat);
    return {
      x: w.x,
      z: w.z,
      landId: schild.karte.country,
      stadtId: schild.karte.id,
      name: schild.feld.name || schild.karte.name,
      art: schild.art,
    };
  }
  const punkt = bodenPunktAusBildschirm(lx, ly, breite, hoehe, laufwelt.kamera);
  if (!punkt) return null;
  const radius = touch ? LAND_TREFFER_RADIUS_TOUCH : LAND_TREFFER_RADIUS_MAUS;
  const landId = laufwelt.landUnter(lx, ly, breite, hoehe, radius);
  if (!landId) return null;
  const gameState = state;
  const eigeneStaedte = mapData.cities.filter((c) => c.country === landId && gameState.cities[c.id]);
  if (eigeneStaedte.length === 0) return null;
  // Erreichbare Ziele aus der Ausgangsstadt bevorzugen, dorthin, wo die Fliese liegt.
  const erreichbar = new Map<string, boolean>();
  if (truppenModus) {
    for (const ziel of truppenZiele(gameState, humanNationId, truppenModus.fromCityId)) {
      erreichbar.set(ziel.toCityId, ziel.erreichbar);
    }
  }
  const abstand = (c: {lon: number; lat: number}): number => {
    const w = lonLatZuWelt(c.lon, c.lat);
    return (w.x - punkt.x) * (w.x - punkt.x) + (w.z - punkt.z) * (w.z - punkt.z);
  };
  let wahl: (typeof eigeneStaedte)[number] | null = null;
  let beste = Infinity;
  for (const c of eigeneStaedte) {
    if (erreichbar.get(c.id) !== true) continue;
    const d = abstand(c);
    if (d < beste) {
      beste = d;
      wahl = c;
    }
  }
  if (!wahl) {
    const quelle = truppenModus?.fromCityId ?? null;
    beste = Infinity;
    for (const c of eigeneStaedte) {
      if (quelle && c.id === quelle && eigeneStaedte.length > 1) continue;
      const d = abstand(c);
      if (d < beste) {
        beste = d;
        wahl = c;
      }
    }
  }
  if (!wahl) return null;
  const zielStadt = gameState.cities[wahl.id];
  const art: 'eigen' | 'feind' = zielStadt.ownerId === humanNationId ? 'eigen' : 'feind';
  return {x: punkt.x, z: punkt.z, landId, stadtId: wahl.id, name: zielStadt.name || wahl.name, art};
}

/** v8.1: Stadt unter dem Zeiger – in der Karte mit kleinem Punkt-Radius, damit freie Fläche das Land trifft. */
function stadtTreffer(
  laufwelt: Laufwelt,
  staedte: Staedte3d,
  lx: number,
  ly: number,
  breite: number,
  hoehe: number,
  touch = false,
): string | null {
  return laufwelt.ansichtAktiv()
    ? staedte.trefferKarte(lx, ly, breite, hoehe, laufwelt.kamera, touch)
    : staedte.treffer(lx, ly, breite, hoehe, laufwelt.kamera, touch);
}

/** Zeigt die Truppenwahl-Karte (Einheit + Menge) für eine eigene Stadt im Lauf-Modus. */
function renderWalkTruppenKarte(): void {
  const karte = walkTruppenKarte;
  if (!karte || !truppenModus || !state) return;
  const city = state.cities[truppenModus.fromCityId];
  if (!city) return;
  karte.replaceChildren();

  const kopf = el('div', 'ekw-truppen-kopf');
  const titelBox = el('div', 'ekw-truppen-titelbox');
  const titel = el('strong', 'ekw-truppen-titel');
  titel.textContent = 'Truppen schicken';
  const sub = el('span', 'ekw-truppen-sub');
  sub.textContent = `Aus ${city.name}: ${truppenText(truppenModus.auswahl) || 'keine Truppen gewählt'}`;
  titelBox.append(titel, sub);
  const zu = el('button', 'ekw-truppen-zu', 'ek-walk-truppen-close');
  zu.type = 'button';
  zu.setAttribute('aria-label', 'Truppenwahl schließen');
  zu.textContent = '✕';
  zu.addEventListener('click', () => {
    beendeWalkTruppenModus();
    syncWalkUi();
  });
  kopf.append(titelBox, zu);

  const liste = el('div', 'ekw-truppen-liste');
  for (const unit of UNIT_TYPES) {
    const def = UNIT_DEFS[unit];
    const anzahl = city.units[unit] ?? 0;
    const aktuell = truppenModus.auswahl[unit] ?? 0;
    const row = el('div', `ekw-truppen-zeile${anzahl <= 0 ? ' is-leer' : ''}`.trim(), `ek-walk-truppen-row-${unit}`);
    const name = el('span', 'ekw-truppen-name');
    name.textContent = anzahl > 0 ? `${def.name}` : `${def.name} (0)`;
    const minus = el('button', 'ekw-truppen-step', `ek-walk-truppen-minus-${unit}`);
    minus.type = 'button';
    minus.textContent = '−';
    minus.setAttribute('aria-label', `${def.name} weniger`);
    minus.disabled = aktuell <= 0;
    minus.addEventListener('click', () => {
      if (!truppenModus || !state) return;
      const stadt = state.cities[truppenModus.fromCityId];
      if (!stadt) return;
      truppenModus.auswahl = mengeSetzen(truppenModus.auswahl, stadt, unit, (truppenModus.auswahl[unit] ?? 0) - 1);
      truppenModus.gruppe = undefined;
      renderWalkTruppenKarte();
    });
    const wert = el('span', 'ekw-truppen-wert', `ek-walk-truppen-wert-${unit}`);
    wert.textContent = `${aktuell} / ${anzahl}`;
    const plus = el('button', 'ekw-truppen-step', `ek-walk-truppen-plus-${unit}`);
    plus.type = 'button';
    plus.textContent = '+';
    plus.setAttribute('aria-label', `${def.name} mehr`);
    plus.disabled = anzahl <= 0 || aktuell >= anzahl;
    plus.addEventListener('click', () => {
      if (!truppenModus || !state) return;
      const stadt = state.cities[truppenModus.fromCityId];
      if (!stadt) return;
      truppenModus.auswahl = mengeSetzen(truppenModus.auswahl, stadt, unit, (truppenModus.auswahl[unit] ?? 0) + 1);
      truppenModus.gruppe = undefined;
      renderWalkTruppenKarte();
    });
    row.append(name, minus, wert, plus);
    liste.append(row);
  }

  // v5.15: Gruppen – Truppen in benannte Gruppen aufteilen, auswaehlen und per Fliesen-Klick schicken.
  const gruppen = truppenGruppen.get(city.id) ?? [];
  const gruppenBox = el('div', 'ekw-gruppen', 'ek-walk-gruppen');
  const gruppenKopf = el('div', 'ekw-gruppen-kopf');
  const gruppenTitel = el('strong', 'ekw-gruppen-titel');
  gruppenTitel.textContent = 'Gruppen';
  gruppenKopf.append(gruppenTitel);
  if (gruppen.length > 0) {
    const anzahlPille = el('span', 'ekw-gruppen-anzahl', 'ek-walk-gruppen-anzahl');
    anzahlPille.textContent = String(gruppen.length);
    gruppenKopf.append(anzahlPille);
  }
  gruppenBox.append(gruppenKopf);
  const gruppenListe = el('div', 'ekw-gruppen-liste', 'ek-walk-gruppen-liste');
  if (gruppen.length === 0) {
    const leer = el('p', 'ekw-gruppen-leer');
    leer.textContent = 'Noch keine Gruppe. Wähle oben Truppen und erstelle daraus eine Gruppe.';
    gruppenListe.append(leer);
  }
  gruppen.forEach((gruppe, index) => {
    const aktiv = truppenModus?.gruppe === gruppe.name;
    const btn = el('button', `ekw-gruppe${aktiv ? ' is-aktiv' : ''}`, `ek-walk-gruppe-${index}`);
    btn.type = 'button';
    btn.dataset.gruppe = gruppe.id;
    btn.setAttribute('aria-pressed', aktiv ? 'true' : 'false');
    const textBox = el('span', 'ekw-gruppe-text');
    const nameEl = el('span', 'ekw-gruppe-name');
    nameEl.textContent = gruppe.name;
    const infoEl = el('span', 'ekw-gruppe-info');
    infoEl.textContent = truppenText(gruppe.units);
    textBox.append(nameEl, infoEl);
    const zahlEl = el('span', 'ekw-gruppe-zahl', `ek-walk-gruppe-wert-${index}`);
    zahlEl.textContent = String(totalUnits(gruppe.units));
    zahlEl.setAttribute('aria-label', `${totalUnits(gruppe.units)} Einheiten`);
    btn.append(textBox, zahlEl);
    btn.addEventListener('click', () => {
      if (!truppenModus || !state) return;
      const stadt = state.cities[truppenModus.fromCityId];
      if (!stadt) return;
      const neu: UnitCount = {};
      for (const unit of UNIT_TYPES) {
        const wunsch = gruppe.units[unit] ?? 0;
        if (wunsch <= 0) continue;
        const vorhanden = stadt.units[unit] ?? 0;
        const anzahl = Math.min(wunsch, vorhanden);
        if (anzahl > 0) neu[unit] = anzahl;
      }
      truppenModus.auswahl = neu;
      truppenModus.gruppe = gruppe.name;
      tonSpielen('klick');
      renderWalkTruppenKarte();
    });
    gruppenListe.append(btn);
  });
  const gruppeNeu = el('div', 'ekw-gruppe-neu');
  const gruppeInput = document.createElement('input');
  gruppeInput.className = 'ekw-gruppe-name-input';
  gruppeInput.type = 'text';
  gruppeInput.maxLength = 18;
  gruppeInput.placeholder = `Gruppe ${gruppen.length + 1}`;
  gruppeInput.value = walkGruppeNameDraft;
  gruppeInput.setAttribute('aria-label', 'Name der Gruppe');
  gruppeInput.dataset.testid = 'ek-walk-gruppe-name';
  gruppeInput.addEventListener('input', () => {
    walkGruppeNameDraft = gruppeInput.value;
  });
  const gruppeSpeichern = el('button', 'ekw-gruppe-speichern', 'ek-walk-gruppe-speichern');
  gruppeSpeichern.type = 'button';
  gruppeSpeichern.textContent = 'Gruppe erstellen';
  gruppeSpeichern.disabled = totalUnits(truppenModus.auswahl) <= 0;
  gruppeSpeichern.addEventListener('click', () => {
    if (!truppenModus || !state) return;
    const stadt = state.cities[truppenModus.fromCityId];
    if (!stadt) return;
    const units: UnitCount = {};
    for (const unit of UNIT_TYPES) {
      const anzahl = Math.min(truppenModus.auswahl[unit] ?? 0, stadt.units[unit] ?? 0);
      if (anzahl > 0) units[unit] = anzahl;
    }
    if (totalUnits(units) <= 0) {
      tonSpielen('fehler');
      return;
    }
    const liste = truppenGruppen.get(stadt.id) ?? [];
    const name = (walkGruppeNameDraft.trim() || `Gruppe ${liste.length + 1}`).slice(0, 20);
    const neu: TruppenGruppe = {id: `g${++truppenGruppeNr}`, name, units};
    liste.push(neu);
    truppenGruppen.set(stadt.id, liste);
    truppenModus.gruppe = name;
    truppenModus.auswahl = {...units};
    walkGruppeNameDraft = '';
    tonSpielen('klick');
    renderWalkTruppenKarte();
  });
  gruppeNeu.append(gruppeInput, gruppeSpeichern);
  gruppenBox.append(gruppenListe, gruppeNeu);

  const aktionen = el('div', 'ekw-truppen-aktionen');
  const alle = el('button', 'ekw-truppen-neben', 'ek-walk-truppen-all');
  alle.type = 'button';
  alle.textContent = 'Alle';
  alle.addEventListener('click', () => {
    if (!truppenModus || !state) return;
    const stadt = state.cities[truppenModus.fromCityId];
    if (!stadt) return;
    let neu: UnitCount = {};
    for (const eintrag of vorhandeneEinheiten(stadt)) neu = mengeSetzen(neu, stadt, eintrag.unit, eintrag.anzahl);
    truppenModus.auswahl = neu;
    truppenModus.gruppe = undefined;
    renderWalkTruppenKarte();
  });
  const weiter = el('button', 'ekw-truppen-haupt', 'ek-walk-truppen-ok');
  weiter.type = 'button';
  weiter.textContent = 'Ziel auf Karte wählen';
  weiter.disabled = totalUnits(truppenModus.auswahl) <= 0;
  weiter.addEventListener('click', () => starteWalkTruppenZiel());
  aktionen.append(alle, weiter);

  const hinweis = el('p', 'ekw-truppen-hinweis');
  hinweis.textContent = 'Einheit wählen, dann eine Fliese auf der Karte antippen: grün = eigenes Land, rot = Feind.';
  karte.append(kopf, liste, gruppenBox, aktionen, hinweis);
}

/** Öffnet die Truppenwahl für eine eigene Stadt (aus dem kleinen Stadtpanel). */
function oeffneWalkTruppenWahl(cityId: string): void {
  if (mode !== 'game' || !state || !humanNationId || !walkHost) return;
  const city = state.cities[cityId];
  if (!city || city.ownerId !== humanNationId) return;
  walkStadtPanel?.verstecke();
  landAktion && schliesseLandAktion();
  // Standard: alle vorhandenen Truppen sind gewählt; Max kann die Art noch ändern.
  walkGruppeNameDraft = '';
  let auswahl: UnitCount = {};
  for (const eintrag of vorhandeneEinheiten(city)) auswahl = mengeSetzen(auswahl, city, eintrag.unit, eintrag.anzahl);
  truppenModus = {fromCityId: cityId, auswahl};
  walkTruppenZielAktiv = false;
  walkTruppenBanner?.remove();
  walkTruppenBanner = null;
  if (!walkTruppenKarte) {
    walkTruppenKarte = document.createElement('div');
    walkTruppenKarte.className = 'ekw-truppen-karte';
    walkTruppenKarte.dataset.ekUi = 'walk-truppen';
    walkTruppenKarte.dataset.testid = 'ek-walk-truppen-karte';
    walkHost.appendChild(walkTruppenKarte);
  }
  renderWalkTruppenKarte();
  syncWalkUi();
  walkHud?.setzeOffen(false);
}

/** Nach der Einheitenwahl: Karte freigeben, Fliesen-Zielmodus mit Banner starten. */
function starteWalkTruppenZiel(): void {
  if (!truppenModus || !state || totalUnits(truppenModus.auswahl) <= 0) {
    tonSpielen('fehler');
    return;
  }
  walkTruppenKarte?.remove();
  walkTruppenKarte = null;
  walkTruppenZielAktiv = true;
  if (!walkTruppenBanner) {
    walkTruppenBanner = document.createElement('div');
    walkTruppenBanner.className = 'ekw-truppen-banner';
    walkTruppenBanner.dataset.ekUi = 'walk-truppen';
    walkTruppenBanner.dataset.testid = 'ek-walk-truppen-banner';
    const text = document.createElement('span');
    text.className = 'ekw-truppen-banner-text';
    text.dataset.testid = 'ek-walk-truppen-hinweis';
    const abbr = document.createElement('button');
    abbr.type = 'button';
    abbr.className = 'ekw-truppen-banner-btn';
    abbr.dataset.testid = 'ek-walk-truppen-cancel';
    abbr.textContent = 'Abbrechen';
    abbr.addEventListener('click', () => {
      beendeWalkTruppenModus();
      syncWalkUi();
    });
    walkTruppenBanner.append(text, abbr);
    walkHost.appendChild(walkTruppenBanner);
  }
  const text = walkTruppenBanner.querySelector<HTMLElement>('.ekw-truppen-banner-text');
  if (text) text.textContent = `${truppenModus.gruppe ? `${truppenModus.gruppe} · ` : ''}${truppenText(truppenModus.auswahl)} · Fliese antippen (grün = eigen, rot = Feind)`;
  syncWalkUi();
  walkHud?.setzeOffen(false);
}

/** Aktualisiert die Hinweiszeile im Ziel-Banner (z. B. bei Fehlern). */
function setzeWalkTruppenHinweis(text: string): void {
  const elText = walkTruppenBanner?.querySelector<HTMLElement>('.ekw-truppen-banner-text');
  if (elText) elText.textContent = text;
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
  const ownerKiText = isOwn ? '' : kiStufeText(kiAnzeigen[city.ownerId]);
  sub.textContent = isOwn
    ? 'Dein Land'
    : `Besitzer: ${owner ? owner.name : city.ownerId}${gameState.nations[city.ownerId]?.active === false ? ' (ausgeschieden)' : ''}${ownerKiText ? ` · ${ownerKiText}` : ''}`;
  if (!isOwn) {
    const kiZeichen = echteKiZeichen(city.ownerId, gameState.tick);
    if (kiZeichen) sub.appendChild(kiZeichen);
  }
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
  addStatRow(stats, 'Einkommen', `${cityIncomeMitVertrauen(gameState, city)}/Tag`, 'ek-city-income');
  // Vertrauen: kleiner Balken mit Zahl und Farbe (rot unter 30, gelb 30-69, gruen ab 70).
  const trustRow = el('div', 'ek-trust', 'ek-city-trust');
  const trustLabel = el('span', 'ek-panel-stat-label');
  trustLabel.textContent = 'Vertrauen';
  const trustBar = el('div', 'ek-trust-bar');
  const trustFill = el('div', `ek-trust-fill ek-trust-fill--${vertrauenFarbe(city.vertrauen)}`, 'ek-city-trust-fill');
  trustFill.style.width = `${Math.max(0, Math.min(100, city.vertrauen))}%`;
  trustBar.appendChild(trustFill);
  const trustValue = el('strong', 'ek-panel-stat-value', 'ek-city-trust-value');
  trustValue.textContent = String(city.vertrauen);
  trustRow.append(trustLabel, trustBar, trustValue);
  stats.appendChild(trustRow);
  const vert = stadtVerteidigung(gameState, city.ownerId, city.id);
  const verteidigungsBonus = vert ? vert.gesamtPct : summary.defenseBonusPct;
  addStatRow(stats, 'Verteidigung', `${city.defense} (+${verteidigungsBonus} %)`, 'ek-city-defense');
  addStatRow(stats, 'Truppen', describeUnits(city.units), 'ek-city-units');
  panel.appendChild(stats);
  if (vert) {
    // v7.6: Sichtbar, wie stark die Stadt wirklich verteidigt wird (Einheiten + Bonus inkl. Forschung/Shop).
    const vNote = el('p', 'ek-panel-note ek-panel-verteidigung', 'ek-city-verteidigung');
    vNote.textContent = `${formatNumber(vert.staerke)} Verteidigungskraft · ${describeUnits(vert.einheiten)} · Bonus +${vert.gesamtPct} % (Heimvorteil/Stufe ${vert.basisPct} %${vert.techPct > 0 ? `, Forschung/Shop +${vert.techPct} %` : ''})`;
    panel.appendChild(vNote);
  }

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

  if (humanNationId) {
    const bericht = berichtFuer(gameState, humanNationId, city.id);
    if (bericht) {
      const tage = bericht.bisTick - gameState.tick + 1;
      const note = el('p', 'ek-panel-note ek-panel-note--geheim', 'ek-city-geheim-bericht');
      note.textContent = `Ausspäh-Bericht (noch ${tage} ${tage === 1 ? 'Tag' : 'Tage'}): Truppen ${describeUnits(bericht.truppen)} · Verteidigung ${bericht.verteidigung}`;
      panel.appendChild(note);
    }
  }
  const schaden = schadenInStadt(gameState, city.id);
  if (schaden) {
    const tage = schaden.bisTick - gameState.tick + 1;
    const note = el('p', 'ek-panel-note ek-panel-note--war', 'ek-city-geheim-schaden');
    note.textContent = schaden.art === 'verteidigung'
      ? `Sabotage: Verteidigung gesenkt (noch ${tage} ${tage === 1 ? 'Tag' : 'Tage'})`
      : `Sabotage: Ein Betrieb steht still, Stufe -1 (noch ${tage} ${tage === 1 ? 'Tag' : 'Tage'})`;
    panel.appendChild(note);
  }

  const actions = el('div', 'ek-panel-actions');
  if (!isOwn) {
    const note = el('p', 'ek-panel-note');
    note.textContent = 'Fremde Stadt: Bauen kannst du nur in deinen eigenen Städten.';
    actions.appendChild(note);
  } else if (truppenModus && truppenModus.fromCityId === city.id && humanNationId) {
    renderTruppenZielWahl(actions, gameState, nation, city);
  } else {
    // Truppen verschieben oder angreifen: öffnet die Zielwahl.
    const troopBtn = el('button', 'ek-action-btn ek-action-btn--main', 'ek-btn-troops');
    troopBtn.type = 'button';
    troopBtn.textContent = 'Truppen schicken';
    const eigenerBestand = totalUnits(city.units);
    troopBtn.disabled = eigenerBestand <= 0;
    if (eigenerBestand <= 0) troopBtn.title = `Keine Truppen in ${city.name}.`;
    troopBtn.addEventListener('click', () => {
      // v7.7: Ein Weg – das neue Truppenfenster (gleiche Quelle, Ziel dort waehlbar).
      panelMessage = null;
      selectCity(null);
      oeffneTruppWahl(city.id);
    });
    actions.appendChild(troopBtn);
    if (eigenerBestand <= 0) {
      const keine = el('p', 'ek-panel-note', 'ek-troops-empty');
      keine.textContent = `Keine Truppen in ${city.name}. Baue zuerst Truppen.`;
      actions.appendChild(keine);
    }
    const queueText = describeQueue(gameState, city.id, nation.id);
    if (queueText) {
      const queue = el('p', 'ek-panel-note', 'ek-city-queue');
      queue.textContent = queueText;
      actions.appendChild(queue);
    }

    // Steuern: hoch (mehr Geld, Vertrauen -6), normal, niedrig (weniger Geld, Vertrauen +4).
    const steuerTitle = el('p', 'ek-panel-section-title');
    steuerTitle.textContent = 'Steuern';
    actions.appendChild(steuerTitle);
    const steuerRow = el('div', 'ek-steuer-row', 'ek-steuer');
    const steuerTexte: Record<SteuerStufe, {label: string; titel: string; ok: string}> = {
      hoch: {label: 'Steuern hoch', titel: 'Mehr Geld pro Tag, Vertrauen -6', ok: 'Steuern erhöht.'},
      normal: {label: 'Steuern normal', titel: 'Normale Steuern, Vertrauen wie bei normaler Stufe', ok: 'Steuern normal.'},
      niedrig: {label: 'Steuern niedrig', titel: 'Weniger Geld pro Tag, Vertrauen +4', ok: 'Steuern gesenkt.'},
    };
    for (const stufe of STEUER_STUFEN) {
      const btn = el('button', `ek-steuer-btn${city.steuer === stufe ? ' is-active' : ''}`.trim(), `ek-btn-steuer-${stufe}`);
      btn.type = 'button';
      btn.textContent = steuerTexte[stufe].label;
      btn.title = steuerTexte[stufe].titel;
      btn.setAttribute('aria-pressed', city.steuer === stufe ? 'true' : 'false');
      btn.addEventListener('click', () => doCommand({type: 'setSteuer', cityId: city.id, stufe}, steuerTexte[stufe].ok));
      steuerRow.appendChild(btn);
    }
    actions.appendChild(steuerRow);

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
      const unitRole = el('span', 'ek-unit-role');
      unitRole.textContent = UNIT_DEFS[offer.unit].description;
      btn.append(unitName, unitCostLine, unitTime, unitRole);
      btn.addEventListener('click', () =>
        doCommand({type: 'buildUnit', cityId: city.id, unit: offer.unit, count: 1}, `${offer.name} in Auftrag gegeben.`),
      );
      army.appendChild(btn);
      if (!offer.enabled && offer.reason) {
        const grund = el('p', 'ek-build-reason', `ek-btn-build-${offer.unit}-reason`);
        grund.textContent = offer.reason;
        army.appendChild(grund);
      }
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
  renderGamePanel();
  infoBar.scrollTop = scrollTop;
  tutorialPfeilAktualisieren();
}

// --- Einstieg (Tutorial) und Tipps -------------------------------------------
/** Bringt Einstieg und Tipps auf den aktuellen Spielstand und zeichnet die Leiste. */
function tutorialAktualisieren(): void {
  const s = state;
  if (mode !== 'game' || !s || !humanNationId || !tutorial) {
    tutorialAnzeige.zeige(null);
    tutorialAnzeige.setzePfeil(null);
    return;
  }
  tutorial = tutorialFortschritt(s, humanNationId, tutorial);
  const tag = s.tick + 1;
  tutorial = tippsAktualisieren(tutorial, tag);
  if (!tutorial.fertig) {
    tutorialAnzeige.zeige({
      art: 'schritt',
      nummer: tutorial.schritt + 1,
      gesamt: TUTORIAL_SCHRITT_GESAMT,
      text: tutorialSchrittText(s, humanNationId, tutorial),
    });
  } else {
    const tipp = tippFuerTag(tutorial, tag);
    if (tipp) tutorialAnzeige.zeige({art: 'tipp', text: tipp});
    else tutorialAnzeige.zeige(null);
  }
  tutorialPfeilAktualisieren();
}

/** Pfeil neu setzen (nur waehrend eines offenen Einstiegs). */
function tutorialPfeilAktualisieren(): void {
  if (mode !== 'game' || !state || !humanNationId || !tutorial || tutorial.fertig) {
    tutorialAnzeige.setzePfeil(null);
    return;
  }
  // Zielknopf im Panel ins Sichtfeld holen, falls er unten oder oben abgeschnitten ist.
  let zielTestId: string | null = null;
  if (tutorial.schritt === 1 && selectedCityId === tutorial.quelleStadtId) {
    zielTestId = tutorial.plan === 'truppen' ? 'ek-btn-build-infantry' : 'ek-btn-upgrade-city';
  } else if (tutorial.schritt === 3 && truppenModus && truppenModus.fromCityId === tutorial.quelleStadtId) {
    const gewaehlt = Object.values(truppenModus.auswahl).reduce((summe, anzahl) => summe + (anzahl ?? 0), 0);
    zielTestId = gewaehlt <= 0 ? 'ek-truppen-all' : `ek-ziel-${tutorial.zielStadtId}`;
  }
  if (zielTestId) {
    const knopf = infoBar.querySelector<HTMLElement>(`[data-testid="${zielTestId}"]`);
    if (knopf) {
      const br = knopf.getBoundingClientRect();
      const ir = infoBar.getBoundingClientRect();
      if (br.bottom > ir.bottom - 4) infoBar.scrollTop += br.bottom - ir.bottom + 8;
      else if (br.top < ir.top + 4) infoBar.scrollTop -= ir.top - br.top + 8;
    }
  }
  tutorialAnzeige.setzePfeil(tutorialPfeilZiel());
}

/** Punkt im Kartenbereich fuer den aktuellen Schritt: Stadt auf der Karte oder Knopf im Panel. */
function tutorialPfeilZiel(): {x: number; y: number} | null {
  if (!tutorial || tutorial.fertig) return null;
  const stadtZiel = (stadtId: string | null): {x: number; y: number} | null => {
    if (!stadtId || !walkSession) return null;
    const rect = walkHost.getBoundingClientRect();
    const mapRect = mapSection.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const punkt = walkSession.staedte.bildschirmPunkt(stadtId, rect.width, rect.height);
    if (!punkt) return null;
    const x = rect.left - mapRect.left + punkt.x;
    const y = rect.top - mapRect.top + punkt.y;
    if (x < 0 || y < 0 || x > mapRect.width || y > mapRect.height) return null;
    return {x, y};
  };
  const elementZiel = (testId: string): {x: number; y: number} | null => {
    const node = mapSection.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    if (!node) return null;
    const r = node.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    // Liegt der Knopf im scrollbaren Panel, muss er dort auch sichtbar sein.
    if (infoBar.contains(node)) {
      const ir = infoBar.getBoundingClientRect();
      if (r.bottom < ir.top + 2 || r.top > ir.bottom - 2) return null;
    }
    const mapRect = mapSection.getBoundingClientRect();
    const x = r.left - mapRect.left + r.width / 2;
    const y = r.top - mapRect.top + r.height / 2;
    if (x < 0 || y < 0 || x > mapRect.width || y > mapRect.height) return null;
    return {x, y};
  };
  const quelle = tutorial.quelleStadtId;
  const zielStadt = tutorial.zielStadtId;
  switch (tutorial.schritt) {
    case 0:
      return stadtZiel(quelle);
    case 1:
      if (selectedCityId !== quelle) return stadtZiel(quelle);
      if (tutorial.plan === 'truppen') {
        return elementZiel('ek-btn-build-infantry') ?? stadtZiel(quelle);
      }
      return elementZiel('ek-btn-upgrade-city') ?? stadtZiel(quelle);
    case 2:
      if (overlay === 'diplomatie') {
        if (diplomatieZielId === tutorial.zielNationId) return elementZiel('ek-diplo-declare-war');
        if (diplomatieZielId === null) return elementZiel(`ek-diplo-${tutorial.zielNationId}`) ?? elementZiel('ek-diplomacy-btn');
      }
      return elementZiel('ek-diplomacy-btn');
    case 3:
      if (truppenModus && truppenModus.fromCityId === quelle) {
        const gewaehlt = Object.values(truppenModus.auswahl).reduce((summe, anzahl) => summe + (anzahl ?? 0), 0);
        if (gewaehlt <= 0) {
          return elementZiel('ek-truppen-all') ?? elementZiel(`ek-ziel-${zielStadt}`) ?? stadtZiel(zielStadt);
        }
        return elementZiel(`ek-ziel-${zielStadt}`) ?? stadtZiel(zielStadt);
      }
      if (selectedCityId === quelle) return elementZiel('ek-btn-troops') ?? stadtZiel(quelle);
      return stadtZiel(quelle);
    case 4:
      return stadtZiel(zielStadt);
    default:
      return null;
  }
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
  if (lastTopFlagLand !== nation.id) {
    lastTopFlagLand = nation.id;
    topFlag.replaceChildren(createFlag(nation.id));
    brandSub.textContent = nation.name;
    brandSub.title = `${nation.name} · Version ${EUROPA_VERSION}`;
  }
  updateNews();
  updateEreignisKnopf();
  renderDiploMeldungen();
  updateHandelBadge();
  syncWalkHudInfo();
  const topbarBottom = Math.ceil(topbar.getBoundingClientRect().bottom);
  document.documentElement.style.setProperty('--ek-topbar-h', `${topbarBottom}px`);
  document.documentElement.style.setProperty('--ek-tools-bottom', `${topbarBottom}px`);
  measureRailBottom();
}

/** v9.0: Handels-Badge: zeigt laufende Handelsabkommen mit Gold pro Tag und Resttagen. */
function updateHandelBadge(): void {
  if (mode !== 'game' || !state || !humanNationId) {
    handelBadge.hidden = true;
    handelBadge.textContent = '';
    return;
  }
  const deals = aktiveHandelsabkommen(state, humanNationId);
  if (deals.length === 0) {
    handelBadge.hidden = true;
    handelBadge.textContent = '';
    return;
  }
  handelBadge.textContent = deals
    .map((d) => `Handelsweg mit ${d.name}: +${d.goldPerDay} Gold/Tag · noch ${d.restTage} ${d.restTage === 1 ? 'Tag' : 'Tage'}`)
    .join(' · ');
  handelBadge.hidden = false;
}

/** v7.8: Eingehende Angebote (Buendnis, Frieden, Handel) als Meldung mit Annehmen/Ablehnen. */
function renderDiploMeldungen(): void {
  if (mode !== 'game' || !state || !humanNationId) {
    diploMeldungen.hidden = true;
    diploMeldungen.replaceChildren();
    return;
  }
  const gameState = state;
  const eigeneId = humanNationId;
  interface OffeneMeldung {
    typ: 'peace' | 'alliance' | 'trade';
    fromId: string;
    fromName: string;
    boxId: string;
    textId: string;
    acceptId: string;
    rejectId: string;
    titel: string;
    detail: string;
    accept: Command;
    reject: Command;
    okAccept: string;
    okReject: string;
  }
  const angebote: OffeneMeldung[] = [];
  // v8.0: Abgelaufen heißt wirklich weg (rest <= 0), und der Zähler zeigt nie "0 Tage".
  const nochGueltig = (expiresTick: number): boolean => expiresTick - gameState.tick >= 1;
  const restText = (expiresTick: number): string => {
    const rest = Math.max(1, expiresTick - gameState.tick);
    return `Noch ${rest} ${rest === 1 ? 'Tag' : 'Tage'} gültig`;
  };
  for (const key of Object.keys(gameState.relations).sort()) {
    const relation = gameState.relations[key];
    for (const offer of relation.peaceOffers) {
      if (offer.toNationId !== eigeneId) continue;
      const from = gameState.nations[offer.fromNationId];
      if (!from || !from.active || !nochGueltig(offer.expiresTick)) continue;
      angebote.push({
        typ: 'peace',
        fromId: offer.fromNationId,
        fromName: from.name,
        boxId: `ek-diplo-meldung-${offer.fromNationId}`,
        textId: `ek-diplo-meldung-text-${offer.fromNationId}`,
        acceptId: `ek-meldung-peace-accept-${offer.fromNationId}`,
        rejectId: `ek-meldung-peace-reject-${offer.fromNationId}`,
        titel: `Friedensangebot von ${from.name}`,
        detail: `${offer.reparationsPct} % Reparationen · ${restText(offer.expiresTick)}`,
        accept: friedenAntwortBefehl(offer.fromNationId, true),
        reject: friedenAntwortBefehl(offer.fromNationId, false),
        okAccept: `Frieden mit ${from.name} geschlossen.`,
        okReject: `Friedensangebot von ${from.name} abgelehnt.`,
      });
    }
    const allianceOffer = relation.allianceOffer;
    if (allianceOffer && allianceOffer.toNationId === eigeneId && allianceOffer.fromNationId !== eigeneId) {
      const from = gameState.nations[allianceOffer.fromNationId];
      if (from && from.active && nochGueltig(allianceOffer.expiresTick)) {
        angebote.push({
          typ: 'alliance',
          fromId: allianceOffer.fromNationId,
          fromName: from.name,
          boxId: `ek-diplo-meldung-alliance-${allianceOffer.fromNationId}`,
          textId: `ek-diplo-meldung-alliance-text-${allianceOffer.fromNationId}`,
          acceptId: `ek-meldung-alliance-accept-${allianceOffer.fromNationId}`,
          rejectId: `ek-meldung-alliance-reject-${allianceOffer.fromNationId}`,
          titel: `Bündnisangebot von ${from.name}`,
          detail: `${restText(allianceOffer.expiresTick)} · schützt dich und hilft im Krieg`,
          accept: buendnisAntwortBefehl(allianceOffer.fromNationId, true),
          reject: buendnisAntwortBefehl(allianceOffer.fromNationId, false),
          okAccept: `Bündnis mit ${from.name} geschlossen.`,
          okReject: `Bündnisangebot von ${from.name} abgelehnt.`,
        });
      }
    }
    const tradeOffer = relation.tradeOffer;
    if (tradeOffer && tradeOffer.toNationId === eigeneId && tradeOffer.fromNationId !== eigeneId) {
      const from = gameState.nations[tradeOffer.fromNationId];
      if (from && from.active && nochGueltig(tradeOffer.expiresTick)) {
        angebote.push({
          typ: 'trade',
          fromId: tradeOffer.fromNationId,
          fromName: from.name,
          boxId: `ek-diplo-meldung-trade-${tradeOffer.fromNationId}`,
          textId: `ek-diplo-meldung-trade-text-${tradeOffer.fromNationId}`,
          acceptId: `ek-meldung-trade-accept-${tradeOffer.fromNationId}`,
          rejectId: `ek-meldung-trade-reject-${tradeOffer.fromNationId}`,
          titel: `Handelsabkommen: +${TRADE_SIGNING_GOLD} Gold sofort + ${tradeOffer.goldPerDay} Gold pro Tag für ${TRADE_DURATION_TICKS} Tage`,
          detail: `Angebot von ${from.name} · Handelsweg von ${from.name} zu dir · ${restText(tradeOffer.expiresTick)}`,
          accept: handelAntwortBefehl(tradeOffer.fromNationId, true),
          reject: handelAntwortBefehl(tradeOffer.fromNationId, false),
          okAccept: `Handelsabkommen mit ${from.name} geschlossen: +${TRADE_SIGNING_GOLD} Gold sofort, +${tradeOffer.goldPerDay} Gold pro Tag für ${TRADE_DURATION_TICKS} Tage.`,
          okReject: `Handelsangebot von ${from.name} abgelehnt.`,
        });
      }
    }
  }
  if (angebote.length === 0) {
    diploMeldungen.hidden = true;
    diploMeldungen.replaceChildren();
    return;
  }
  diploMeldungen.hidden = false;
  diploMeldungen.replaceChildren();
  // v8.0: Immer nur ein Angebot gleichzeitig zeigen (keine Stapel über der Karte).
  for (const angebot of angebote.slice(0, 1)) {
    const box = el('div', `ek-diplo-meldung ek-diplo-meldung--${angebot.typ}`, angebot.boxId);
    box.dataset.typ = angebot.typ;
    const text = el('p', 'ek-diplo-meldung-text', angebot.textId);
    text.textContent = `${angebot.titel} · ${angebot.detail}`;
    const reihe = el('div', 'ek-diplo-meldung-actions');
    const accept = el('button', 'ek-sheet-btn ek-sheet-btn--primary', angebot.acceptId);
    accept.type = 'button';
    accept.textContent = 'Annehmen';
    accept.addEventListener('click', () => doCommand(angebot.accept, angebot.okAccept));
    const reject = el('button', 'ek-sheet-btn', angebot.rejectId);
    reject.type = 'button';
    reject.textContent = 'Ablehnen';
    reject.addEventListener('click', () => doCommand(angebot.reject, angebot.okReject));
    reihe.append(accept, reject);
    box.append(text, reihe);
    diploMeldungen.appendChild(box);
  }
}

/** Kleiner Knopf in der News-Leiste: Anzahl der aktiven Folgen (eigene hervorgehoben). */
function updateEreignisKnopf(): void {
  if (!state) return;
  const aktive = aktiveEreignisse(state);
  const eigene = humanNationId ? aktive.filter((eintrag) => eintrag.nationId === humanNationId).length : 0;
  ereignisCount.textContent = String(aktive.length);
  ereignisBtn.classList.toggle('has-activity', eigene > 0);
  ereignisBtn.setAttribute('aria-label', `Aktive Folgen anzeigen (${aktive.length})`);
}

/** News-Leiste: aktuelle wichtige Meldung (heute oder gestern); sonst ein ruhiger Standardtext. */
function updateNews(): void {
  const s = state;
  let text = 'Willkommen in Europa!';
  let wichtig = false;
  let verlust = false;
  if (s && humanNationId) {
    const meldung = wichtigeMeldungAktuell(s.events, s.tick, humanNationId);
    if (meldung) {
      text = meldungsText(meldung, humanNationId);
      wichtig = true;
      verlust = istStadtVerlust(meldung, humanNationId);
      newsBar.classList.toggle('is-gut', ereignisStimmung(meldung, humanNationId) === 'gut');
      newsBar.classList.toggle('is-schlecht', ereignisStimmung(meldung, humanNationId) === 'schlecht');
      tickerBasisStimmung = ereignisStimmung(meldung, humanNationId);
    } else {
      text = `Tag ${s.tick + 1}: ${s.nations[humanNationId]?.name ?? 'Dein Land'} baut am Reich.`;
      newsBar.classList.remove('is-gut', 'is-schlecht');
      tickerBasisStimmung = null;
    }
  }
  newsBar.classList.toggle('is-hoch', wichtig);
  newsBar.classList.toggle('is-verlust', verlust);
  if (newsText.textContent !== text) newsText.textContent = text;
  tickerBasisVerlust = verlust;
  // News-Ticker im Lauf-HUD (v4.0) zeigt dieselbe Meldung, solange keine kurze Meldung läuft.
  tickerBasisAktualisieren();
}

// --- Aktionen ----------------------------------------------------------------
function persistState(): boolean {
  if (!state) return false;
  const now = new Date();
  const ok = speichereSpielstand(storage, state, HUMAN_PLAYER_ID, now, verlauf, tutorial);
  savedGame = state;
  const nationId = state.playerNation[HUMAN_PLAYER_ID];
  const nation = nationId ? state.nations[nationId] : undefined;
  if (nationId && nation) {
    savedGameInfo = {nationId, landName: nation.name, tag: state.tick + 1, gespeichertAm: now.toISOString()};
  }
  return ok;
}

/** Haengt an jedem 5. Spieltag einen Verlaufspunkt an (Tag, Staedte, Geld, Truppen). */
function verlaufAktualisieren(): void {
  if (!state || !humanNationId) return;
  verlauf = verlaufNachTick(verlauf, state, humanNationId);
}

/** Schreibt neu erfuellte Erfolge einmal als Ereignis gut (Meldung in der Ereignisliste). */
function erfolgePruefen(): void {
  if (!state || !humanNationId) return;
  pruefeErfolge(state, humanNationId);
}

/** Nach Kämpfen: Truppen-Zielwahl aus einer verlorenen Stadt schließen. */
function aktualisiereNachKampf(): void {
  if (truppenModus && state && humanNationId) {
    const quelle = state.cities[truppenModus.fromCityId];
    if (!quelle || quelle.ownerId !== humanNationId) {
      truppenModus = null;
      zielCache = new Map();
    }
  }
}

function doCommand(command: Command, okText: string): CommandResult {
  if (!state) return {ok: false, reason: 'Kein Spiel aktiv.'};
  const geldVorher = humanNationId ? state.nations[humanNationId]?.money ?? 0 : 0;
  const result = applyCommand(state, HUMAN_PLAYER_ID, command);
  if (result.ok && humanNationId) {
    belohneErfuellteAufgaben(state, humanNationId);
    erfolgePruefen();
  }
  const geldNachher = humanNationId ? state.nations[humanNationId]?.money ?? 0 : 0;
  tutorialAktualisieren();
  panelMessage = result.ok ? {text: okText, ok: true} : {text: result.reason ?? 'Das geht gerade nicht.', ok: false};
  aktualisiereNachKampf();
  if (result.ok) {
    const ton = tonFuerBefehl(command);
    if (ton) tonSpielen(ton);
    if (geldNachher > geldVorher) tonSpielen('muenzen');
  } else {
    tonSpielen('fehler');
  }
  aktualisiereAudioLage();
  persistState();
  updateHud();
  renderPanel();
  syncWalkStaedte();
  renderOverlay();
  if (spielendePruefen(state, humanNationId)) updateResultOverlay();
  return result;
}

function selectCity(cityId: string | null): void {
  if (truppenModus && cityId !== truppenModus.fromCityId) {
    truppenModus = null;
    zielCache = new Map();
  }
  const vorherigeStadt = selectedCityId;
  selectedCityId = cityId;
  if (cityId && cityId !== vorherigeStadt) tonSpielen('stadt');
  if (mode === 'game' && state && humanNationId && cityId) {
    if (merkeStadtAntippen(state, humanNationId, cityId)) {
      belohneErfuellteAufgaben(state, humanNationId);
      persistState();
      updateHud();
      if (overlay) renderOverlay();
    }
    if (tutorial) {
      const neu = tutorialStadtGetippt(state, humanNationId, tutorial, cityId);
      if (neu !== tutorial) {
        tutorial = neu;
        tutorialAktualisieren();
        persistState();
      }
    }
  }
  panelMessage = null;
  renderPanel();
  syncWalkUi();
}


/** Kopfzeile, Panel und Knopfbeschriftung an den Lauf-Modus anpassen. */
function syncWalkUi(): void {
  mapSection.classList.toggle('ek-map--walk', walkMode);
  // Joystick und HUD schweigen, solange ein Panel, Menü oder eine Hilfe offen ist.
  const panelOffen = walkMode && (Boolean(selectedCityId) || overlay !== null || landAktion !== null || hilfeOffen || Boolean(truppWahl?.zielWaehlen) || Boolean(spawnWahl));
  walkHost.classList.toggle('ek-walk--panel', panelOffen);
  // In der Laufansicht erscheint die untere Leiste nur mit offenem Stadtpanel.
  infoBar.hidden = walkMode && !selectedCityId;
  if (walkHud && !panelOffen) walkHud.setzeOffen(false);
  syncWalkHudInfo();
}

/** Kurze Infozeile im Lauf-HUD aktualisieren (Land, Tag, Geld). */
function syncWalkHudInfo(): void {
  if (!walkHud || !walkMode) return;
  tickerBasisAktualisieren();
  if (mode === 'game' && state && humanNationId) {
    const nation = state.nations[humanNationId];
    const stufe = spielstufeRegeln(spielstufeAusState(state)).label;
    walkHud.setzeInfo(walkInfoText({land: nation?.name ?? '', tag: state.tick + 1, geld: nation?.money ?? 0, stufe}));
    // v7.2: Obere Leiste wie im Vorbild (Flagge, Land, Geld, Mannstärke, Macht-Säule, Datum) + XP/Server-ID.
    const eigeneStaedte = Object.values(state.cities).filter((stadt) => stadt.ownerId === humanNationId).length;
    walkHud.setzeDaten({
      land: nation?.name ?? '',
      flagge: humanNationId,
      tag: state.tick + 1,
      geld: nation?.money ?? 0,
      mannstaerke: nation?.manpower ?? 0,
      macht: nation?.politicalPower ?? 0,
      machtMax: MAX_POLITICAL_POWER,
      xp: eigeneStaedte * 100 + (state.tick + 1) * 10,
      serverId: walkServerId(humanNationId),
      stufe,
    });
  }
}

/** Kartenansicht "Karte" an- oder ausschalten (ganze Karte von oben, ohne Figur, feste Kamera). */
function setzeKartenmodus(an: boolean): void {
  const session = walkSession;
  if (!session) return;
  session.laufwelt.setzeAnsicht(an);
      if (an) {
    beendeWalkTruppenModus();
    if (walkSpawnModus) beendeWalkSpawnModus();
    if (truppWahl) schliesseTruppWahl();
    if (spawnWahl) schliesseSpawnWahl();
  }
  // v4.1/v5.16: In der Karte marschieren keine Figuren, dort wandern Markierungen mit Schild (Art + Anzahl).
  session.bewegungen.gruppe.visible = true;
  session.gefecht.gruppe.visible = !an;
  walkHost.classList.toggle('ek-walk--karte', an);
  walkHud?.setzeKartenModus(an);
  walkHud?.setzeOffen(false);
  walkStadtPanel?.verstecke();
  if (an) {
    if (landAktion) schliesseLandAktion();
    if (selectedCityId) selectCity(null);
  }
}

/** Kurze Inhalte für das kleine Stadtpanel (Name, Land/Stufe, Einwohner, Truppen). */
/**
 * v4.2: Knopf "Angreifen" im Stadt-Panel (nur im Laufmodus, nur fremde Stadt).
 * Zeigt vorher die eigene Truppenstaerke und die der Stadt (gleiche Rechnung wie die Militaer-Front).
 */
function walkStadtAngriff(id: string): WalkStadtAngriff | null {
  if (mode !== 'game' || !state || !humanNationId) return null;
  const stadt = state.cities[id];
  if (!stadt || stadt.ownerId === humanNationId) return null;
  const ergebnis = angriffAufStadt(state, humanNationId, id);
  if (!ergebnis.ok) {
    return {zeile: 'Angriff gerade nicht möglich', text: 'Angreifen', enabled: false, grund: ergebnis.grund};
  }
  const a = ergebnis.angriff;
  const zahl = (n: number): string => Math.round(n).toLocaleString('de-DE');
  const tage = a.ticks === null ? '' : ` · ${a.ticks} ${a.ticks === 1 ? 'Tag' : 'Tage'}`;
  return {
    zeile: `Meine Stärke ${zahl(a.meineStaerke)} · Stadt ${zahl(a.gegnerStaerke)} · ${a.verhaeltnisText}${tage}`,
    text: 'Angreifen',
    enabled: true,
    grund: null,
  };
}

/** Kurze Inhalte für das kleine Stadtpanel (Name, Land/Stufe, Einwohner, Truppen, ggf. Angreifen). */
function walkStadtInhalt(id: string, mitAngriff = true): WalkStadtInhalt {
  const stadt = cityById.get(id);
  const gameCity = mode === 'game' && state ? state.cities[id] : undefined;
  const land = getCountry(mapData, stadt?.country ?? '')?.name ?? '';
  const zeilen: string[] = [];
  const stufe = gameCity?.level;
  zeilen.push(stufe !== undefined ? `${land} · Stufe ${stufe}` : land);
  const einwohner = gameCity && gameCity.population > 0 ? gameCity.population : stadt?.pop ?? 0;
  zeilen.push(`Einwohner: ${Math.round(einwohner).toLocaleString('de-DE')}`);
  if (mode === 'game' && state) {
    zeilen.push(gameCity ? `Truppen: ${truppenAnzahl(gameCity.units)}` : 'Nicht im Spiel');
    if (gameCity && humanNationId) {
      const vert = stadtVerteidigung(state, humanNationId, gameCity.id);
      if (vert) zeilen.push(`Verteidigung: ${formatNumber(vert.staerke)} · +${vert.gesamtPct} % Bonus`);
    }
  } else {
    zeilen.push(stadt?.capital ? 'Hauptstadt' : 'Stadt');
  }
  const eigeneStadt = Boolean(mode === 'game' && state && humanNationId && gameCity && gameCity.ownerId === humanNationId);
  const eigeneTruppen = eigeneStadt && gameCity ? totalUnits(gameCity.units) : 0;
  return {
    name: gameCity?.name || stadt?.name || 'Stadt',
    zeilen,
    farbe: gameCity ? nationColors[gameCity.ownerId] ?? null : null,
    angriff: mitAngriff ? walkStadtAngriff(id) : null,
    truppen: eigeneStadt && mitAngriff
      ? {
          text: 'Truppen',
          enabled: eigeneTruppen > 0,
          grund: eigeneTruppen > 0 ? null : `Keine Truppen in ${gameCity?.name ?? stadt?.name ?? 'der Stadt'}.`,
        }
      : null,
  };
}

/** Kleines Stadtpanel an der Stadt zeigen (in der Kartenansicht wird vorher dorthin geschoben). */
function zeigeWalkStadt(id: string): void {
  const session = walkSession;
  if (!session || !walkStadtPanel) return;
  const stadt = cityById.get(id);
  if (!stadt) return;
  walkStadtId = id;
  const inKarte = session.laufwelt.ansichtAktiv();
  if (inKarte) session.laufwelt.springeZu(stadt.lat, stadt.lon);
  const versuch = (): boolean => {
    const rect = walkHost.getBoundingClientRect();
    const punkt = session.staedte.bildschirmPunkt(id, rect.width, rect.height);
    if (!punkt || !walkStadtPanel) return false;
    // v4.2: "Angreifen" nur im Laufmodus; in der Karte oeffnet der Tipp auf fremdes Land das Aktionsmenue.
    walkStadtPanel.zeige(walkStadtInhalt(id, !inKarte), punkt, {w: rect.width, h: rect.height});
    return true;
  };
  if (!versuch()) requestAnimationFrame(() => versuch());
}

/** Menü und Seitenknöpfe im Lauf-HUD: Eintrag ausführen. */
function walkMenueAktion(ziel: WalkMenueZiel): void {
  if (truppWahl) schliesseTruppWahl();
  if (truppenModus || walkTruppenKarte || walkTruppenBanner) beendeWalkTruppenModus();
  if (walkSpawnModus) beendeWalkSpawnModus();
  if (ziel === 'truppen') {
    // v9.0: grosser HUD-Knopf "Truppen" oeffnet direkt das Truppen-auftstellen-Fenster.
    if (mode === 'game' && state) oeffneSpawnWahl();
    return;
  }
  if (spawnWahl) schliesseSpawnWahl();
  if (ziel === 'karte' || ziel === 'globus') {
    // Umschalten zwischen Laufen und Kartenansicht "Karte" (ganze Karte von oben).
    const session = walkSession;
    if (session) setzeKartenmodus(!session.laufwelt.ansichtAktiv());
    return;
  }
  if (ziel === 'shop') {
    // v7.4: echter Shop statt Attrappe.
    if (mode === 'game' && state) {
      if (overlay === 'shop') closeOverlay();
      else openOverlay('shop');
    }
    return;
  }
  if (ziel === 'pause') {
    togglePause();
    return;
  }
  if (ziel === 'meldungen') {
    if (mode === 'game' && state) openOverlay('meldungen');
    return;
  }
  if (ziel === 'folgen') {
    if (mode === 'game' && state) openOverlay('ereignisse');
    return;
  }
  if (ziel === 'stadt') {
    const cap = state && humanNationId ? state.nations[humanNationId]?.capitalCityId ?? null : null;
    if (cap) zeigeWalkStadt(cap);
    return;
  }
  if (ziel === 'armee' || ziel === 'wirtschaft' || ziel === 'weltlage' || ziel === 'diplomatie' || ziel === 'einstellungen') {
    openOverlay(ziel);
    return;
  }
  // v7.2: Neue runde Knöpfe aus dem Vorbild, wo eine echte Funktion vorhanden ist.
  if (ziel === 'pokal') {
    openOverlay('statistik');
    return;
  }
  if (ziel === 'parlament') {
    openOverlay('diplomatie');
    return;
  }
  if (ziel === 'technik') {
    openOverlay('forschung');
    return;
  }
  if (ziel === 'support') {
    if (mode === 'game') hilfeOeffnen();
    return;
  }
}

/** Bewegungen in der 3D-Welt aktualisieren (marschierende Figurengruppen, v4.1). */
function syncWalkBewegungen(): void {
  if (!walkSession) return;
  const eintraege = aktuelleBewegungen(mode === 'game' ? state : null);
  // v6.5: Landwege fuer laufende Landtruppen (Schiffe/Flugzeuge bleiben auf der Luftlinie).
  const wege: Record<string, {lon: number; lat: number}[] | null> = {};
  for (const e of eintraege) {
    const key = `${e.vonCityId}>${e.zielCityId}`;
    if (key in wege) continue;
    const land = e.einheiten.length > 0 && e.einheiten.every((einheit) => {
      const def = UNIT_DEFS[einheit.unit];
      return !def.harborToHarbor && !def.needsAirport;
    });
    wege[key] = land ? (landwegFuer(e.vonCityId, e.zielCityId) ?? null) : null;
  }
  walkSession.bewegungen.aktualisiere(eintraege, bewegungsStaedte, wege);
}

/** v9.0: Länder, mit denen der Spieler verbündet ist (für den grünen Rand auf der Karte). */
function verbundeneLaenderJetzt(): string[] {
  if (mode !== 'game' || !state || !humanNationId) return [];
  const ich = humanNationId;
  const spiel = state;
  return mapData.countries.map((land) => land.id).filter((id) => areAllied(spiel, ich, id));
}

/** Städte in der 3D-Welt auf den aktuellen Spielstand bringen (Besitzer, Stufe, Truppen). */
function landBesitzJetzt(): Record<string, {farbe: string; erobert: boolean; besitzer: string | null}> | null {
  if (mode !== 'game' || !state) return null;
  const staedte = Object.values(state.cities).map((stadt) => ({
    countryId: stadt.countryId,
    ownerId: stadt.ownerId,
    istHauptstadt: Boolean(cityById.get(stadt.id)?.capital),
  }));
  return besitzFuerLaender(
    mapData.countries.map((land) => land.id),
    staedte,
    nationColors,
  );
}

function syncWalkStaedte(): void {
  if (!walkSession) return;
  const daten = baueStaedteAnzeige(mapData.cities, mode === 'game' ? state : null, nationColors);
  walkSession.staedte.aktualisiere(daten);
  walkSession.laufwelt.setzeHindernisse(hindernisseAusStaedten(daten, (s) => lonLatZuWelt(s.lon, s.lat)));
  // v5.16: Erobertes Land nimmt die Farbe des Eroberers an (mit Muster und Rand).
  walkSession.laufwelt.setzeLandFarben(landBesitzJetzt());
  // v9.0: Verbündete Länder bekommen einen grünen Rand auf der Karte.
  walkSession.laufwelt.setzeVerbuendete(verbundeneLaenderJetzt());
  syncWalkBewegungen();
}

/** Antippen einer Plattform oder Stadt in der 3D-Welt: kurzer Tipp (kein Ziehen, kein Joystick).
 *  Stadt -> Stadtpanel, eigene Plattform -> eigene Stadt, fremde Plattform -> kleines Aktionsmenü. */
function bindeWalkTipp(laufwelt: Laufwelt, staedte: Staedte3d): () => void {
  let start: {id: number; x: number; y: number; touch: boolean; menueOffen: boolean; stadtOffen: boolean; kleinOffen: boolean} | null = null;
  // Echter Tipp: mit der Maus unter 10 px Bewegung, mit dem Finger unter 18 px (zittert leicht).
  const toleranz = (touch: boolean): number => (touch ? 18 : 10);
  // Nach dem Loslassen schickt der Browser gleich einen Klick an denselben Punkt. Weil dort
  // gerade das neue Stadtpanel oder Länder-Menü erscheint, würde der Klick den Knopf treffen,
  // der nun unter dem Finger liegt (z. B. „Krieg erklären“). Diesen einen Klick schlucken.
  const klickSchlucken = (e: MouseEvent): void => {
    const ziel = e.target;
    if (ziel instanceof Element && ziel.closest('.ek-land-aktion, .ekw-stadt')) {
      e.stopPropagation();
      e.preventDefault();
    }
  };
  const klickBaldSchlucken = (): void => {
    window.addEventListener('click', klickSchlucken, true);
    window.setTimeout(() => window.removeEventListener('click', klickSchlucken, true), 400);
  };
  // v5.14: Truppen-Zielmodus aktiv? (dann zeigt die Fliese unter Maus/Finger grün oder rot)
  const zielModusAktiv = (): boolean =>
    mode === 'game' && Boolean(truppenModus) && Boolean(state) && Boolean(humanNationId) && !overlay && !selectedCityId && !landAktion && !hilfeOffen && !walkTruppenKarte;
  // v5.16: Spawn-Modus aktiv? (Feld auf eigenem/Buendnisland farbig zeigen)
  const spawnModusAktiv = (): boolean =>
    mode === 'game' && Boolean(walkSpawnModus) && Boolean(state) && Boolean(humanNationId) && !overlay && !selectedCityId && !landAktion && !hilfeOffen && !walkTruppenKarte;
  const feldUnter = (
    lx: number,
    ly: number,
    breite: number,
    hoehe: number,
    touch: boolean,
  ): WalkFliese | null =>
    spawnModusAktiv() && walkSpawnModus
      ? walkFeldUnter(laufwelt, staedte, lx, ly, breite, hoehe, touch)
      : walkFlieseUnter(laufwelt, staedte, lx, ly, breite, hoehe, touch);
  const onDown = (e: PointerEvent): void => {
    if (start) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const ziel = e.target as Element | null;
    if (ziel?.closest?.('[data-ekw], button, [data-ek-ui], .ek-rail, .ek-topbar, .ek-info, .ek-sheet, .ek-land-aktion')) return;
    // v9.0: Bei der Zielwahl zeigt schon das Aufsetzen des Fingers die Vorschau-Linie.
    if (truppWahl?.zielWaehlen && state && humanNationId && !overlay && !landAktion && !hilfeOffen) {
      const rect = walkHost.getBoundingClientRect();
      const f = truppZielStadtUnter(laufwelt, staedte, e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, e.pointerType !== 'mouse');
      if (f && !('fehler' in f)) truppVorschauZeigen(f.stadtId);
    }
    start = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      touch: e.pointerType !== 'mouse',
      menueOffen: Boolean(landAktion),
      stadtOffen: Boolean(selectedCityId),
      kleinOffen: Boolean(walkStadtPanel?.istOffen()),
    };
    // Beim Tippen/Drücken sofort die Fliese unter dem Finger anzeigen.
    if (zielModusAktiv() || spawnModusAktiv()) {
      const rect = walkHost.getBoundingClientRect();
      const f = feldUnter(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, e.pointerType !== 'mouse');
      if (f) laufwelt.zeigeFlieseMarkierung(f.x, f.z, f.art);
    }
  };
  // Maus: Fliese unter dem Zeiger hervorheben (eigen grün, Feind rot, Bündnis gelb).
  const onHover = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    const ziel = e.target as Element | null;
    if (ziel?.closest?.('[data-ekw], button, [data-ek-ui], .ek-rail, .ek-topbar, .ek-info, .ek-sheet, .ek-land-aktion')) return;
    const rect = walkHost.getBoundingClientRect();
    if (truppWahl?.zielWaehlen && state && humanNationId && !overlay && !landAktion && !hilfeOffen) {
      const zf = truppZielStadtUnter(laufwelt, staedte, e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, false);
      if (zf && !('fehler' in zf)) truppVorschauZeigen(zf.stadtId);
      else truppVorschauZeigen(null);
      return;
    }
    if (!zielModusAktiv() && !spawnModusAktiv()) return;
    const f = feldUnter(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, false);
    if (f) laufwelt.zeigeFlieseMarkierung(f.x, f.z, f.art);
    else laufwelt.versteckeFlieseMarkierung();
  };
  const onLeave = (): void => {
    if (zielModusAktiv() || spawnModusAktiv()) laufwelt.versteckeFlieseMarkierung();
    if (truppWahl?.zielWaehlen) truppVorschauZeigen(null);
  };
  const onMove = (e: PointerEvent): void => {
    if (!start || start.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > toleranz(start.touch)) start = null;
  };
  const onUp = (e: PointerEvent): void => {
    if (!start || start.id !== e.pointerId) return;
    const s = start;
    start = null;
    if (e.type !== 'pointerup') return;
    if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > toleranz(s.touch)) return;
    const rect = walkHost.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    // v7.5: Ziel fuer das Truppenfenster auf der Karte antippen.
    if (truppWahl?.zielWaehlen && state && humanNationId && !overlay && !landAktion && !hilfeOffen) {
      const f = truppZielStadtUnter(laufwelt, staedte, lx, ly, rect.width, rect.height, s.touch);
      if (!f || 'fehler' in f) {
        tonSpielen('fehler');
        truppVorschauZeigen(null);
        setzeTruppZielHinweis(!f ? 'Bitte auf eine Stadt auf der Karte tippen.' : f.fehler);
        return;
      }
      truppWahl.zielCityId = f.stadtId;
      truppWahl.zielWaehlen = false;
      truppWahl.hinweis = null;
      truppZielBanner?.remove();
      truppZielBanner = null;
      laufwelt.zeigeFlieseMarkierung(f.x, f.z, f.art, 1.1);
      renderTruppWahl();
      truppSheet.hidden = false;
      syncWalkUi();
      tonSpielen('klick');
      return;
    }
    // v5.14: Aktive Truppen-Zielwahl: Klick schickt die Truppen genau auf die Fliese darunter.
    if (zielModusAktiv() && truppenModus && state) {
      const modus = truppenModus;
      const gruppeName = modus.gruppe;
      const f = walkFlieseUnter(laufwelt, staedte, lx, ly, rect.width, rect.height, s.touch);
      if (!f) {
        tonSpielen('fehler');
        if (walkTruppenBanner) setzeWalkTruppenHinweis('Bitte auf eine Fliese auf dem Land tippen.');
        return;
      }
      const res = truppenZielAusfuehren(state, modus.fromCityId, f.stadtId, {...modus.auswahl});
      if (res.ok) {
        beendeWalkTruppenModus(false);
        laufwelt.zeigeFlieseMarkierung(f.x, f.z, f.art, 1.1);
        syncWalkUi();
        zeigeWalkMeldung(gruppeName ? `${gruppeName}: ${res.text}` : res.text, 3000);
      } else {
        laufwelt.zeigeFlieseMarkierung(f.x, f.z, f.art, 1.4);
        if (walkTruppenBanner) setzeWalkTruppenHinweis(res.text);
        // v6.5: Grund auch im Ticker zeigen (z. B. "Kein Landweg zum Ziel.").
        zeigeWalkMeldung(res.text, 3000);
      }
      return;
    }
    // v5.16: Spawn-Modus: Klick setzt die gewaehlte Truppe auf das Feld (nur eigenes Land oder Buendnis).
    if (spawnModusAktiv() && walkSpawnModus && state && humanNationId) {
      const modus = walkSpawnModus;
      const f = walkFeldUnter(laufwelt, staedte, lx, ly, rect.width, rect.height, s.touch);
      if (!f) {
        tonSpielen('fehler');
        setzeWalkSpawnHinweis('Bitte auf ein Feld auf dem Land tippen.');
        return;
      }
      if (f.art === 'feind') {
        tonSpielen('fehler');
        laufwelt.zeigeFlieseMarkierung(f.x, f.z, f.art, 1.4);
        setzeWalkSpawnHinweis(`${f.name}: Nur eigenes Land oder Bündnispartner erlaubt.`);
        return;
      }
      const ticks = einsatzTicks(state, humanNationId, modus.unit);
      const res = doCommand(
        {type: 'spawnUnit', cityId: f.stadtId, unit: modus.unit, count: 1},
        `1 ${UNIT_DEFS[modus.unit].name} nach ${f.name} entsandt – fertig in ${ticks} ${ticks === 1 ? 'Tag' : 'Tagen'}.`,
      );
      if (res.ok) {
        laufwelt.zeigeFlieseMarkierung(f.x, f.z, f.art, 1.1);
        aktualisiereWalkSpawnBanner();
        syncWalkUi();
        zeigeWalkMeldung(panelMessage?.text ?? `1 ${UNIT_DEFS[modus.unit].name} nach ${f.name} entsandt.`, 3000);
      } else {
        laufwelt.zeigeFlieseMarkierung(f.x, f.z, f.art, 1.4);
        setzeWalkSpawnHinweis(panelMessage?.text ?? 'Das geht gerade nicht.');
      }
      return;
    }
    // Offenes Panel: dieser Tipp daneben schließt nur und wird geschluckt (kein Sofort-Angriff).
    if (s.menueOffen) {
      schliesseLandAktion();
      return;
    }
    if (s.stadtOffen) {
      selectCity(null);
      return;
    }
    if (s.kleinOffen) {
      walkStadtPanel?.verstecke();
      return;
    }
    // Stadt nur im Trefferbereich (Maus 44 px; in der Karte Maus 16 px, Finger 48 px; sonst gilt das Land).
    const treffer = stadtTreffer(laufwelt, staedte, lx, ly, rect.width, rect.height, s.touch);
    if (treffer) {
      const stadtKarte = cityById.get(treffer);
      const stadtPunkt = stadtKarte ? lonLatZuWelt(stadtKarte.lon, stadtKarte.lat) : null;
      if (truppWahlFuerTipp(treffer, stadtKarte?.country ?? null, stadtPunkt ? {x: stadtPunkt.x, z: stadtPunkt.z} : null)) {
        klickBaldSchlucken();
        return;
      }
      zeigeWalkStadt(treffer);
      klickBaldSchlucken();
      return;
    }
    // Länder-Plattform antippen; am Handy großzügig um den Finger herum.
    const landId = laufwelt.landUnter(lx, ly, rect.width, rect.height, s.touch ? LAND_TREFFER_RADIUS_TOUCH : LAND_TREFFER_RADIUS_MAUS);
    if (landId) {
      const punkt = bodenPunktAusBildschirm(lx, ly, rect.width, rect.height, laufwelt.kamera);
      if (truppWahlFuerTipp(null, landId, punkt ? {x: punkt.x, z: punkt.z} : null)) {
        klickBaldSchlucken();
        return;
      }
      waehleLandPlattform(landId);
      klickBaldSchlucken();
    }
  };
  const onCancel = (e: PointerEvent): void => {
    if (start && start.id === e.pointerId) start = null;
  };
  walkHost.addEventListener('pointerdown', onDown);
  walkHost.addEventListener('pointermove', onMove);
  walkHost.addEventListener('pointermove', onHover);
  walkHost.addEventListener('pointerup', onUp);
  walkHost.addEventListener('pointercancel', onCancel);
  walkHost.addEventListener('pointerleave', onLeave);
  return () => {
    walkHost.removeEventListener('pointerdown', onDown);
    walkHost.removeEventListener('pointermove', onMove);
    walkHost.removeEventListener('pointermove', onHover);
    walkHost.removeEventListener('pointerup', onUp);
    walkHost.removeEventListener('pointercancel', onCancel);
    walkHost.removeEventListener('pointerleave', onLeave);
  };
}

/** Kartenansicht "Karte": Ziehen mit einem Finger, Zoomen mit zwei Fingern (nur Pan und Zoom). */
function bindeKartenBedienung(laufwelt: Laufwelt): () => void {
  const zeiger = new Map<number, {x: number; y: number}>();
  let zug: {mx: number; mz: number; px: number; py: number} | null = null;
  let griff = 0;
  const abstand = (): number => {
    const p = [...zeiger.values()];
    return p.length >= 2 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0;
  };
  const onDown = (e: PointerEvent): void => {
    if (!laufwelt.ansichtAktiv()) return;
    const ziel = e.target as Element | null;
    if (ziel?.closest?.('button, a, [data-ek-ui], .ekw-stadt, .ekw-hud')) return;
    zeiger.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (zeiger.size === 1) {
      const mitte = laufwelt.kartenMitte();
      zug = {mx: mitte.x, mz: mitte.z, px: e.clientX, py: e.clientY};
    } else if (zeiger.size === 2) {
      griff = abstand();
      zug = null;
    }
  };
  const onMove = (e: PointerEvent): void => {
    if (!laufwelt.ansichtAktiv() || !zeiger.has(e.pointerId)) return;
    zeiger.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (zeiger.size >= 2) {
      const jetzt = abstand();
      if (griff > 0 && jetzt > 0) laufwelt.setzeKartenZoom(begrenzeKartenZoom(laufwelt.kartenZoom() * (jetzt / griff)));
      griff = jetzt;
      return;
    }
    if (zeiger.size === 1 && zug) {
      const rect = walkHost.getBoundingClientRect();
      const sicht = kartenSichtGroesse(rect.width, rect.height, laufwelt.kamera.position.y);
      const mpp = sicht.tiefe / Math.max(1, rect.height);
      laufwelt.setzeKartenMitte(zug.mx - (e.clientX - zug.px) * mpp, zug.mz - (e.clientY - zug.py) * mpp);
    }
  };
  const onUp = (e: PointerEvent): void => {
    zeiger.delete(e.pointerId);
    if (zeiger.size < 2) griff = 0;
    if (zeiger.size === 0) zug = null;
  };
  walkHost.addEventListener('pointerdown', onDown);
  walkHost.addEventListener('pointermove', onMove);
  walkHost.addEventListener('pointerup', onUp);
  walkHost.addEventListener('pointercancel', onUp);
  return () => {
    walkHost.removeEventListener('pointerdown', onDown);
    walkHost.removeEventListener('pointermove', onMove);
    walkHost.removeEventListener('pointerup', onUp);
    walkHost.removeEventListener('pointercancel', onUp);
  };
}

// --- Land-Aktionsmenü in der 3D-Welt -----------------------------------------
interface LandAktion {
  landId: string;
  meldung: {text: string; ok: boolean} | null;
}
let landAktion: LandAktion | null = null;
const landAktionBox = $<HTMLDivElement>('ek-land-aktion');
const landAktionTitel = $<HTMLHeadingElement>('ek-land-aktion-title');
const landAktionBody = $<HTMLDivElement>('ek-land-aktion-body');

/** Kleines Aktionsmenü für ein fremdes Land schließen. */
function schliesseLandAktion(): void {
  if (!landAktion) return;
  landAktion = null;
  landAktionBox.hidden = true;
  landAktionBody.replaceChildren();
  if (walkMode) syncWalkUi();
}

/** Plattform antippen: eigenes Land öffnet die eigene Stadt, fremdes Land das Aktionsmenü. */
function waehleLandPlattform(landId: string): void {
  if (!state || !humanNationId) return;
  if (landId === humanNationId) {
    const cap = state.nations[humanNationId]?.capitalCityId ?? capitalCityByCountry.get(landId) ?? null;
    // Eigenes Land: nur das kleine Stadtpanel (nicht modal) zeigen.
    if (cap) zeigeWalkStadt(cap);
    return;
  }
  oeffneLandAktion(landId);
}

/** Aktionsmenü für ein fremdes Land öffnen (nur im laufenden Spiel). */
function oeffneLandAktion(landId: string): void {
  if (mode !== 'game' || !state || !humanNationId) return;
  if (!getCountry(mapData, landId)) return;
  landAktion = {landId, meldung: null};
  renderLandAktion();
  landAktionBox.hidden = false;
  if (walkMode) syncWalkUi();
}

/** Nächster eigener Angriff auf ein Land: eigene Stadt mit Truppen, die eine Stadt dort erreichen. */
function angriffAufLand(
  gameState: GameState,
  nationId: string,
  landId: string,
): {fromCityId: string; toCityId: string; auswahl: UnitCount; ticks: number} | {grund: string} {
  let bester: {fromCityId: string; toCityId: string; auswahl: UnitCount; ticks: number} | null = null;
  let keineTruppen = true;
  let grund = '';
  for (const stadt of Object.values(gameState.cities)) {
    if (stadt.ownerId !== nationId) continue;
    const auswahl = alleTruppen(stadt);
    if (totalUnits(auswahl) <= 0) continue;
    keineTruppen = false;
    for (const ziel of truppenZiele(gameState, nationId, stadt.id)) {
      if (ziel.ownerId !== landId || ziel.art !== 'attack') continue;
      if (ziel.erreichbar) {
        if (!bester || (ziel.ticks ?? 0) < bester.ticks) {
          bester = {fromCityId: stadt.id, toCityId: ziel.toCityId, auswahl, ticks: ziel.ticks ?? 0};
        }
      } else if (!grund && ziel.reason) {
        grund = ziel.reason;
      }
    }
  }
  if (bester) return bester;
  if (keineTruppen) return {grund: 'Keine eigenen Truppen vorhanden.'};
  return {grund: grund || 'Keine eigenen Truppen in Reichweite.'};
}

/** Zeichnet das Aktionsmenü mit dem, was das Spiel schon kann (Diplomatie, Geheimdienst, Militär). */
function renderLandAktion(): void {
  const aktion = landAktion;
  const gameState = state;
  const eigeneId = humanNationId;
  if (!aktion || !gameState || !eigeneId) return;
  const landId = aktion.landId;
  const info = diplomatieFuerLand(gameState, eigeneId, landId);
  landAktionBody.replaceChildren();
  landAktionTitel.replaceChildren();
  landAktionTitel.append(createFlag(landId), document.createTextNode(info.name));

  const status = el('p', 'ek-sheet-note ek-land-status', 'ek-land-status');
  status.textContent = info.ausgeschieden
    ? 'Ausgeschieden'
    : `${statusName(info.status)} · Vertrauen ${info.trust} · Politik-Macht ${formatNumber(Math.floor(playerNation()?.politicalPower ?? 0))}`;
  landAktionBody.appendChild(status);

  /** Führt einen Diplomatie-Befehl aus und zeigt das Ergebnis im Menü. */
  const befehl = (command: Command, okText: string): void => {
    doCommand(command, okText);
    if (!landAktion) return;
    landAktion.meldung = panelMessage ? {...panelMessage} : null;
    renderLandAktion();
  };
  const option = (
    id: string,
    text: string,
    moeglich: AktionMoeglichkeit,
    handler: () => void,
    klasse = 'ek-sheet-btn',
  ): void => {
    const btn = el('button', klasse, `ek-land-${id}`);
    btn.type = 'button';
    btn.textContent = text;
    btn.disabled = !moeglich.enabled;
    if (moeglich.reason) btn.title = moeglich.reason;
    btn.addEventListener('click', handler);
    landAktionBody.appendChild(btn);
    if (!moeglich.enabled && moeglich.reason) {
      const grund = el('p', 'ek-sheet-reason', `ek-land-${id}-reason`);
      grund.textContent = moeglich.reason;
      landAktionBody.appendChild(grund);
    }
  };

  option(
    'krieg',
    'Krieg erklären (30 Macht)',
    info.krieg,
    () => befehl(kriegBefehl(landId), `Krieg gegen ${info.name} erklärt.`),
    info.krieg.enabled ? 'ek-sheet-btn ek-sheet-btn--primary' : 'ek-sheet-btn',
  );
  const strafe = kriegsstrafeLage(gameState, eigeneId, landId);
  const strafeNote = el('p', 'ek-sheet-note ek-land-kriegsstrafe', 'ek-land-kriegsstrafe');
  strafeNote.textContent = strafe.text;
  landAktionBody.appendChild(strafeNote);

  // v7.6: Angreifen direkt und klar im Aktionsmenue; ohne Krieg gesperrt mit Grund und Angriffschance.
  const angriff = angriffAufLand(gameState, eigeneId, landId);
  const imKrieg = info.status === 'war';
  const vorschau = angriffVorschau(gameState, eigeneId, landId);
  let angriffInfo: string | null = null;
  if ('grund' in angriff) {
    let grund = angriff.grund;
    if (!imKrieg && !grund.includes('Krieg')) grund = `Kein Krieg mit ${info.name}. Zuerst Krieg erklären.`;
    option('angriff', 'Angreifen', {enabled: false, reason: grund}, () => {});
    if (vorschau) {
      angriffInfo = `Möglicher Angriff nach Kriegserklärung: ${vorschau.fromName} gegen ${vorschau.toName} · Verhältnis ${vorschau.verhaeltnisText} (${formatNumber(vorschau.meineStaerke)} gegen ${formatNumber(vorschau.gegnerStaerke)} inkl. Verteidigungs-Bonus).`;
    }
  } else {
    const vonName = gameState.cities[angriff.fromCityId]?.name ?? 'eigener Stadt';
    const nachName = gameState.cities[angriff.toCityId]?.name ?? 'Zielstadt';
    option(
      'angriff',
      `Angreifen: ${nachName} von ${vonName} (${angriff.ticks} ${angriff.ticks === 1 ? 'Tag' : 'Tage'})`,
      {enabled: true, reason: null},
      () => {
        truppenModus = {fromCityId: angriff.fromCityId, auswahl: {...angriff.auswahl}};
        schliesseLandAktion();
        selectCity(angriff.fromCityId);
      },
      'ek-sheet-btn ek-sheet-btn--primary',
    );
    const stadtAngriff = angriffAufStadt(gameState, eigeneId, angriff.toCityId);
    if (stadtAngriff.ok) {
      const a = stadtAngriff.angriff;
      angriffInfo = `Angriff: ${vonName} gegen ${nachName} · Verhältnis ${a.verhaeltnisText} (${formatNumber(a.meineStaerke)} gegen ${formatNumber(a.gegnerStaerke)} inkl. Verteidigungs-Bonus).`;
    } else if (vorschau) {
      angriffInfo = `Möglicher Angriff: ${vorschau.fromName} gegen ${vorschau.toName} · Verhältnis ${vorschau.verhaeltnisText} (${formatNumber(vorschau.meineStaerke)} gegen ${formatNumber(vorschau.gegnerStaerke)} inkl. Verteidigungs-Bonus).`;
    }
  }
  if (angriffInfo) {
    const angriffNote = el('p', 'ek-sheet-note ek-land-angriff-info', 'ek-land-angriff-info');
    angriffNote.textContent = angriffInfo;
    landAktionBody.appendChild(angriffNote);
  }

  const pct = Math.max(0, Math.min(MAX_REPARATIONS_PCT, Math.round(friedensRegler[landId] ?? 0)));
  option('frieden', `Frieden anbieten (${pct} %, 10 Macht)`, friedenMoeglichkeit(gameState, eigeneId, landId, pct), () =>
    befehl(friedensBefehl(landId, pct), `Frieden angeboten: ${pct} % Reparationen.`),
  );
  option('pakt', 'Nichtangriffspakt anbieten (10 Macht)', info.pakt, () =>
    befehl(paktBefehl(landId), `Nichtangriffspakt mit ${info.name} angeboten.`),
  );
  option('buendnis', 'Bündnis anbieten (15 Macht)', info.buendnis, () =>
    befehl(buendnisBefehl(landId), `Bündnis mit ${info.name} angeboten.`),
  );

  // Ausspähen: dieselbe Geheimdienst-Aktion wie im Geheimdienst-Panel, Ziel = Hauptstadt des Landes.
  const spaehStadtId = capitalCityByCountry.get(landId) ?? staedteVonLand(gameState, landId)[0]?.id ?? null;
  const spaehZiel: GeheimdienstZiel = {nationId: landId, cityId: spaehStadtId ?? undefined};
  const spaehMoeglich = spaehStadtId
    ? geheimdienstMoeglichkeit(gameState, eigeneId, 'ausspaehen', spaehZiel)
    : {enabled: false, reason: 'Keine Stadt zum Ausspähen vorhanden.', kostenGeld: 0, kostenMacht: 0, tage: 0};
  option(
    'ausspaehen',
    `Ausspähen (${spaehMoeglich.kostenGeld} Geld, ${spaehMoeglich.kostenMacht} Macht)`,
    spaehMoeglich,
    () => {
      if (!spaehStadtId || !landAktion) return;
      const ergebnis = starteGeheimdienstAktion(gameState, eigeneId, 'ausspaehen', spaehZiel);
      geheimAktion = 'ausspaehen';
      geheimLandId = landId;
      geheimStadtId = spaehStadtId;
      geheimMeldung = null;
      landAktion.meldung = ergebnis.ok
        ? {text: `Ausspähen gestartet. Bericht in ${spaehMoeglich.tage} ${spaehMoeglich.tage === 1 ? 'Tag' : 'Tagen'}.`, ok: true}
        : {text: ergebnis.reason ?? 'Das geht gerade nicht.', ok: false};
      if (ergebnis.ok) {
        persistState();
        updateHud();
        renderPanel();
        syncWalkStaedte();
      }
      renderLandAktion();
    },
  );

  const mehr = el('button', 'ek-sheet-btn ek-sheet-btn--ghost', 'ek-land-mehr');
  mehr.type = 'button';
  mehr.textContent = 'Ganze Diplomatie öffnen';
  mehr.addEventListener('click', () => {
    schliesseLandAktion();
    openOverlay('diplomatie');
    diplomatieZielId = landId;
    renderDiplomatie();
  });
  landAktionBody.appendChild(mehr);

  if (aktion.meldung) {
    const msg = el('p', `ek-panel-msg ${aktion.meldung.ok ? 'is-ok' : 'is-error'}`, 'ek-land-meldung');
    msg.setAttribute('role', 'status');
    msg.textContent = aktion.meldung.text;
    landAktionBody.appendChild(msg);
  }
}

/** Stoppt die 3D-Welt und räumt alles auf (ohne die Karte neu zu zeichnen). */
function beendeLaufwelt(): void {
  bannerLeeren();
  tickerLeeren();
  if (truppWahl) schliesseTruppWahl();
  if (!walkMode && !walkSession) return;
  const session = walkSession;
  walkSession = null;
  walkMode = false;
  spawnWahl = null;
  spawnSheet.hidden = true;
  beendeWalkTruppenModus();
  beendeWalkSpawnModus();
  versteckeErobertHinweis();
  stoppeGrafikMessung();
  versteckeGrafikAutoMeldung();
  if (walkWasserTimer !== null) {
    window.clearInterval(walkWasserTimer);
    walkWasserTimer = null;
  }
  schliesseLandAktion();
  walkHud?.entfernen();
  walkHud = null;
  walkStadtPanel?.entfernen();
  walkStadtPanel = null;
  walkStadtId = null;
  if (session) {
    session.tapAufraeumen();
    session.staedte.entfernen();
    session.bewegungen.entsorge();
    session.gefecht.entsorge();
    session.laufwelt.stoppe();
  }
  walkHost.replaceChildren();
  walkHost.hidden = true;
  syncWalkUi();
  aktualisiereAudioLage();
}

// --- 3D-Laufansicht ----------------------------------------------------------
/** Karte -> Laufen: Laufwelt mit Figur an der eigenen Hauptstadt (oder zuletzt gewählten Stadt) starten. */
async function enterWalk(): Promise<void> {
  if (walkMode || mode !== 'game') return;
  const landId = laufweltLandId(mode, humanNationId, null);
  const farbe = nationColors[landId] ?? '#ffd45c';
  const start = startStadtFuerLaufwelt(landId, mapData.cities, selectedCityId, {lat: 50, lon: 10});
  // Panel schließen, damit Joystick und Sprungknopf am Handy frei sind.
  closeOverlay();
  schliesseLandAktion();
  beendeWalkSpawnModus();
  truppenModus = null;
  zielCache = new Map();
  selectedCityId = null;
  panelMessage = null;
  renderPanel();
  walkHost.hidden = false;
  walkHost.replaceChildren();
  walkHost.classList.remove('ek-walk--panel');
  walkMode = true;
  aktualisiereAudioLage();
  try {
    // v4.4: Tagesanteil fuer den leichten Tageslauf des Lichts.
    const laufwelt = await starteLaufwelt(walkHost, {
      landId,
      farbe,
      startStadt: start,
      tagesAnteil: () => (state ? tagesAnteil() : 0.25),
      grafik: grafikStufe,
    });
    if (!walkMode) {
      // Während des Ladens wieder verlassen: Laufwelt sofort aufräumen.
      laufwelt.stoppe();
      return;
    }
    const stadtDaten = baueStaedteAnzeige(mapData.cities, state, nationColors);
    laufwelt.setzeHindernisse([]);
    const staedte = erstelleStaedte3d({
      staedte: stadtDaten,
      kamera: laufwelt.kamera,
      ziele: laufwelt.ziele,
      container: walkHost,
      avatarPosition: () => laufwelt.avatarPosition(),
      kartenAktiv: () => laufwelt.ansichtAktiv(),
      kartenZoom: () => laufwelt.kartenZoom(),
      groesse: () => {
        const r = walkHost.getBoundingClientRect();
        return {w: Math.max(1, r.width), h: Math.max(1, r.height)};
      },
      // v5.11: Truppenplatten nur auf Land (keine hellen Rechtecke im Meer).
      istLand: erstelleWalkLandPruefer(768),
      // v6.6: Grafikstufe steuert Haeuser-Abstand, Schildzahl, Schildabstand und Figuren-Abstand.
      hausLod: () => grafikWerteJetzt().hausLod,
      labelAbstand: () => grafikWerteJetzt().labelAbstand,
      maxLabelsLauf: () => grafikWerteJetzt().labelsLauf,
      maxLabelsKarte: () => grafikWerteJetzt().labelsKarte,
      figurNahM: () => grafikWerteJetzt().figurNah,
      // v7.2: Stadtovale, Schilder, Sterne und Flaggen sitzen auf terrainY.
      hoeheBei: (x, z) => Math.max(0, laufwelt.bodenHoehe(x, z)),
    });
    // v9.0: Haeuser sind echte Hindernisse – die Figur bleibt nicht mehr in Gebaeuden stecken.
    laufwelt.setzeHindernisse(hindernisseAusStaedten(stadtDaten, (s) => lonLatZuWelt(s.lon, s.lat)));
    // v4.2: stetige Bewegung (Spieluhr) und LOD ueber die Kamera (ab 40 m nur Farbklecks-Band).
    spielUhrAnschliessen();
    const bewegungen = erstelleBewegungsEbene({
      kamera: laufwelt.kamera,
      tagesAnteil,
      karteAktiv: () => laufwelt.ansichtAktiv(),
      groesse: () => {
        const r = walkHost.getBoundingClientRect();
        return {w: Math.max(1, r.width), h: Math.max(1, r.height)};
      },
      // v6.6: Grafikstufe steuert Zahl der Bewegungsschilder, Bewegungen und Figuren-Abstand.
      maxSchilder: () => grafikWerteJetzt().bewegungsSchilder,
      maxBewegungen: () => grafikWerteJetzt().bewegungen,
      figurNahM: () => grafikWerteJetzt().figurNah,
    });
    laufwelt.ziele[0]?.add(bewegungen.gruppe);
    // v4.3: Gefecht (Figuren, Staubwolken, Aufblitzen) auf demselben Brett.
    const gefecht = erstelleGefechtsEbene();
    laufwelt.ziele[0]?.add(gefecht.gruppe);
    const tippAufraeumen = bindeWalkTipp(laufwelt, staedte);
    const kartenAufraeumen = bindeKartenBedienung(laufwelt);
    walkSession = {
      laufwelt,
      staedte,
      bewegungen,
      gefecht,
      tapAufraeumen: () => {
        tippAufraeumen();
        kartenAufraeumen();
      },
    };
    // Kleines Stadtpanel im Lauf-Modus: Details öffnet die große Stadtkarte (selectCity).
    walkStadtPanel = erstelleWalkStadtPanel({
      container: walkHost,
      onDetails: () => {
        const id = walkStadtId;
        walkStadtPanel?.verstecke();
        if (id) selectCity(id);
      },
      // v4.2: Knopf "Angreifen" nutzt den vorhandenen Weg (truppenZielAusfuehren -> truppenBefehl).
      onAngriff: () => {
        const id = walkStadtId;
        if (!id || mode !== 'game' || !state || !humanNationId) return;
        const ergebnis = angriffAufStadt(state, humanNationId, id);
        if (!ergebnis.ok) {
          tonSpielen('fehler');
          zeigeWalkStadt(id);
          return;
        }
        truppenZielAusfuehren(state, ergebnis.angriff.fromCityId, id, {...ergebnis.angriff.angriffsTruppen});
        zeigeWalkStadt(id);
      },
      // v5.14: Eigene Truppen aus dem kleinen Stadtpanel per Fliesen-Klick losschicken.
      onTruppen: () => {
        const id = walkStadtId;
        if (!id) return;
        walkStadtPanel?.verstecke();
        // v7.7: auch vom kleinen Stadtpanel direkt ins neue Truppenfenster.
        oeffneTruppWahl(id);
      },
      onSchliessen: () => walkStadtPanel?.verstecke(),
    });
    // Lauf-HUD (v4.0): obere Pille, News-Ticker, links 3 und rechts 2 runde Seitenknöpfe,
    // Sprungknopf (eingabe.ts) und Menü-Knopf oben rechts = höchstens 7 Knöpfe sichtbar.
    walkHud = erstelleWalkHud({
      container: walkHost,
      spielAktiv: true,
      schulterAn: laufwelt.schulterAktiv(),
      onZiel: walkMenueAktion,
      onSchulter: (an) => laufwelt.setzeSchulter(an),
      tonAn: tonIstAn(),
      onTon: () => {
        const an = tonUmschalten();
        if (an) tonSpielen('klick');
        return an;
      },
      grafik: grafikStufe,
      onGrafik: () => {
        const index = GRAFIK_STUFEN.indexOf(grafikStufe);
        const neu = GRAFIK_STUFEN[(index + 1) % GRAFIK_STUFEN.length];
        setzeGrafikStufe(neu);
        tonSpielen('klick');
        return neu;
      },
    });
    // v5.14: Meerrauschen an den Anteil Meer im Kamerablick anpassen.
    if (walkWasserTimer !== null) window.clearInterval(walkWasserTimer);
    walkWasserTimer = window.setInterval(() => {
      if (walkSession) wasserAnteilSetzen(walkSession.laufwelt.meerImBlick());
    }, 450);
    // Kleine Prüf-Schnittstelle für den Browser-Test (Position, Kamera, Treffer, Figur, Karte, Statistik).
    (window as unknown as Record<string, unknown>).__ekLaufwelt = {
      avatar: () => laufwelt.avatarPosition(),
      position: () => laufwelt.aktuellePosition(),
      kamera: laufwelt.kamera,
      szene: laufwelt.ziele[0],
      figurImBild: () => laufwelt.figurImBild(),
      meerImBlick: () => laufwelt.meerImBlick(),
      ticker: () => walkHud?.el.querySelector('.ekw-ticker')?.textContent ?? '',
      banner: () => (bannerBox.hidden ? '' : (bannerBox.textContent ?? '')),
      meldungenUi: () => ({
        nurWichtig: nurWichtigeMeldungen,
        banner: bannerBox.hidden ? '' : (bannerBox.textContent ?? ''),
        verlauf:
          state && humanNationId
            ? erstelleVerlauf(state.events, humanNationId, {nurWichtig: nurWichtigeMeldungen, anzahl: MELDUNGEN_VERLAUF_ANZAHL})
                .slice()
                .reverse()
                .map((eintrag) => ({
                  text: eintrag.text,
                  tag: verlaufTagText(eintrag),
                  stufe: eintrag.stufe,
                  anzahl: eintrag.anzahl,
                  verlust: Boolean(eintrag.verlust),
                  stimmung: eintrag.stimmung ?? null,
                }))
            : [],
      }),
      truppenWahl: () => ({
        karte: Boolean(walkTruppenKarte),
        banner: Boolean(walkTruppenBanner),
        ziel: walkTruppenZielAktiv,
        modus: truppenModus ? {from: truppenModus.fromCityId, units: {...truppenModus.auswahl}, gruppe: truppenModus.gruppe ?? null} : null,
        gruppen: truppenModus
          ? (truppenGruppen.get(truppenModus.fromCityId) ?? []).map((g) => ({id: g.id, name: g.name, anzahl: totalUnits(g.units), units: {...g.units}}))
          : [],
      }),
      figurLage: () => laufwelt.figurLage(),
      // v5.16: Spawn-Modus und laufende Einsaetze fuer den Browser-Test.
      spawn: () => ({
        aktiv: walkSpawnModus !== null,
        unit: walkSpawnModus?.unit ?? null,
        banner: Boolean(walkSpawnBanner),
        einsaetze: state && humanNationId ? einsatzLage(state, humanNationId) : [],
      }),
      autoAngriff: () => (state && humanNationId ? autoAngriffLage(state, humanNationId) : []),
      marschZahlen: () => walkSession?.bewegungen.zahlen() ?? [],
      // v9.0: Weg-Linien, Pfeile, Zielringe und Vorschau-Linie (fuer den Browser-Test).
      wege: () => walkSession?.bewegungen.wegeLage() ?? null,
      spawnWahl: () => ({
        offen: Boolean(spawnWahl) && !spawnSheet.hidden,
        unit: spawnWahl?.unit ?? null,
        anzahl: spawnWahl?.anzahl ?? 0,
        stadt: spawnWahl?.cityId ?? null,
        max: spawnWahl ? spawnMaxFuer(spawnWahl.cityId, spawnWahl.unit).max : 0,
      }),
      landFarben: () => walkSession?.laufwelt.landFarben() ?? [],
      verbuendete: () => walkSession?.laufwelt.verbuendete() ?? [],
      bewegungsMarker: () => {
        const o = walkSession?.laufwelt.ziele[0]?.getObjectByName('bewegungsMarker') as {isInstancedMesh?: boolean; count?: number} | undefined;
        return o && o.isInstancedMesh && typeof o.count === 'number' ? o.count : 0;
      },
      // v6.5: Landweg zwischen zwei Staedten (Stuetzpunkte lon/lat oder null) fuer den Browser-Test.
      landweg: (vonId: string, nachId: string) => landwegFuer(vonId, nachId) ?? null,
      schulter: (an?: boolean) => {
        if (typeof an === 'boolean') laufwelt.setzeSchulter(an);
        return laufwelt.schulterAktiv();
      },
      landUnter: (x: number, y: number, radius = 0) => {
        const rect = walkHost.getBoundingClientRect();
        return laufwelt.landUnter(x - rect.left, y - rect.top, rect.width, rect.height, radius);
      },
      springeZu: (lat: number, lon: number) => laufwelt.springeZu(lat, lon),
      ansicht: (an?: boolean) => {
        if (typeof an === 'boolean') setzeKartenmodus(an);
        return laufwelt.ansichtAktiv();
      },
      kartenZoom: (z?: number) => {
        if (typeof z === 'number') laufwelt.setzeKartenZoom(z);
        return laufwelt.kartenZoom();
      },
      kartenMitte: () => laufwelt.kartenMitte(),
      setzeKartenMitte: (x: number, z: number) => laufwelt.setzeKartenMitte(x, z),
      statistik: () => laufwelt.statistik(),
      // v6.6: Grafikstufe und messbare Grafikwerte fuer den Browser-Test.
      grafik: () => laufwelt.grafikLage(),
      setzeGrafik: (stufe: GrafikStufe) => {
        setzeGrafikStufe(stufe, 'programm');
        return laufwelt.grafikLage();
      },
      autoGrafik: () => ({
        an: grafikAutoAn,
        verbraucht: grafikAutoVerbraucht,
        gemessen: grafikMessungErledigt,
        laeuft: grafikMessungLaeuft,
        fps: grafikAutoFps,
        aktion: grafikAutoAktion,
      }),
      // v4.4: Licht, Himmel, Nebel und Wolken (fuer Browser-Test und Doku).
      licht: () => laufwelt.lichtLage(),
      schilder: () => staedte.sichtbareSchilder(),
      treffer: (x: number, y: number) => {
        const rect = walkHost.getBoundingClientRect();
        return staedte.treffer(x - rect.left, y - rect.top, rect.width, rect.height, laufwelt.kamera);
      },
      stadtPunkt: (id: string) => {
        const rect = walkHost.getBoundingClientRect();
        return staedte.bildschirmPunkt(id, rect.width, rect.height);
      },
      panel: () => (walkStadtPanel?.istOffen() ? {offen: true, stadt: walkStadtId, text: walkStadtPanel.el.textContent ?? ''} : {offen: false, stadt: null, text: ''}),
      // v4.1/v5.5: Armeen und Baustellen (Figuren, Gerueste, Haeuser im LOD).
      armeen: () => {
        const zahl = (name: string): number => {
          const o = laufwelt.ziele[0]?.getObjectByName(name) as {isInstancedMesh?: boolean; count?: number} | undefined;
          return o && o.isInstancedMesh && typeof o.count === 'number' ? o.count : 0;
        };
        const sichtbar = (name: string): boolean => laufwelt.ziele[0]?.getObjectByName(name)?.visible ?? false;
        const bewegung = laufwelt.ziele[0]?.getObjectByName('bewegungsFiguren');
        return {
          stadtFiguren: zahl('truppenFiguren'),
          stadtFigurenSichtbar: sichtbar('truppenFiguren'),
          stadtFigurenRand: zahl('truppenFigurenRand'),
          stadtBand: zahl('truppenBand'),
          stadtBandSichtbar: sichtbar('truppenBand'),
          bewegungFiguren: zahl('bewegungsFiguren'),
          bewegungFigurenSichtbar: bewegung?.visible ?? false,
          bewegungFigurenRand: zahl('bewegungsFigurenRand'),
          bewegungKlecks: zahl('bewegungsKlecks'),
          bewegungKlecksSichtbar: sichtbar('bewegungsKlecks'),
          bewegungen: bewegungen.anzahl(),
          bewegungGezeichnet: bewegungen.figuren(),
          bewegungArten: {
            infantry: zahl('bewegungsFiguren'),
            tank: zahl('bewegungsFiguren-tank'),
            artillery: zahl('bewegungsFiguren-artillery'),
            aircraft: zahl('bewegungsFiguren-aircraft'),
            battleship: zahl('bewegungsFiguren-battleship'),
          },
          tagesAnteil: tagesAnteil(),
          gerueste: zahl('baustellenGeruest'),
          hausKoerper: zahl('stadtHausKoerper'),
          hausDaecher: zahl('stadtHausDaecher'),
        };
      },
      // v4.3: Gefecht (Kaempfer, Staubwolken, Aufblitzen) und Ton-Lage fuer den Browser-Test.
      gefecht: () => ({
        ...(walkSession?.gefecht.zahlen() ?? {aktiv: false, kaempfer: 0, wolken: 0, blitze: 0}),
        tagesAnteil: tagesAnteil(),
        tag: state?.tick ?? -1,
        uhrTag,
      }),
      ton: {
        spiele: (art: TonArt) => tonSpielen(art),
        umschalten: () => tonUmschalten(),
        musikUmschalten,
        musikAn: (an: boolean) => musikAnSetzen(an),
        geraeuscheAn: (an: boolean) => geraeuscheAnSetzen(an),
        effekte: (wert: number) => tonEffekteSetzen(wert),
        musik: (wert: number) => tonMusikSetzen(wert),
        lage: () => ({...tonEinstellungen(), an: tonIstAn(), musikAn: musikIstAn(), geraeuscheAn: geraeuscheIstAn()}),
        gespielt: () => tonGespielteAnzahl(),
        musikAktiv: () => musikLaeuft(),
      },
      // Pruef-Schnittstelle: Spieltage vorstellen (nur fuer den Browser-Test, z. B. Tag 200).
      spieleTicks: (n: number) => {
        if (mode !== 'game' || !state || !(n > 0)) return state ? state.tick : -1;
        for (let i = 0; i < n; i++) {
          const hatteTruppen = Boolean(humanNationId && hatTruppen(state, humanNationId));
          const letztesVorher = state.events[state.events.length - 1];
          stepTick(state);
          if (humanNationId) {
            echteKiTickInfo(state, humanNationId);
            meldeKeineTruppen(hatteTruppen);
          }
          meldeNeueEreignisse(neueEreignisseSeit(state.events, letztesVorher));
        }
        persistState();
        updateHud();
        renderPanel();
        syncWalkStaedte();
        return state.tick;
      },
    };
    syncWalkBewegungen();
  } catch (error) {
    walkMode = false;
    walkSession = null;
    walkHost.replaceChildren();
    walkHost.hidden = true;
    panelMessage = {text: 'Die 3D-Ansicht konnte nicht starten. Dein Browser erlaubt vielleicht kein WebGL.', ok: false};
    syncWalkUi();
    renderPanel();
    aktualisiereAudioLage();
    console.error('Laufwelt konnte nicht starten:', error);
    return;
  }
  syncWalkStaedte();
  syncWalkUi();
  aktualisiereAudioLage();
  tutorialAktualisieren();
  // Bildrate messen und die Grafikstufe einmalig anpassen (nur wenn Automatik an und nichts selbst gewaehlt).
  planeGrafikMessung();
}

// --- Bildschirme wechseln ----------------------------------------------------
function hideAllSections(): void {
  startSection.hidden = true;
  mapSection.hidden = true;
}

function startNeuFrageSchliessen(): void {
  startNeuFrage.hidden = true;
  startNeuFrageText.textContent = '';
}

function updateContinueButton(): void {
  if (savedGame) {
    const info: SpielstandInfo | null = savedGameInfo;
    continueBtn.hidden = false;
    continueBtn.replaceChildren();
    const main = el('span', 'ek-continue-main');
    main.textContent = 'Weiterspielen';
    const sub = el('span', 'ek-continue-sub');
    sub.textContent = info ? weiterText(info) : `Tag ${savedGame.tick + 1}`;
    continueBtn.append(main, sub);
  } else {
    continueBtn.hidden = true;
  }
}

function showStartScreen(): void {
  beendeLaufwelt();
  if (state) persistState();
  mode = 'start';
  closeOverlay();
  truppenModus = null;
  zielCache = new Map();
  selectedCityId = null;
  leereTruppenGruppen();
  paused = false;
  resultOverlay.hidden = true;
  letztesSpielende = null;
  hilfeSchliessen();

  mapSection.hidden = true;
  hud.hidden = true;
  newsBar.hidden = true;
  topFlag.replaceChildren();
  lastTopFlagLand = '';
  diploMeldungen.hidden = true;
  diploMeldungen.replaceChildren();
  brandSub.textContent = 'Europa-Krone';
  brandSub.title = `Version ${EUROPA_VERSION}`;
  startNeuFrageSchliessen();
  updateContinueButton();
  syncWalkUi();
  aktualisiereAudioLage();
  tutorialAktualisieren();
  startSection.hidden = false;
  startSection.scrollTop = 0;
}

function startNewGame(countryId: string): void {
  const setup = buildGameSetup(countryId);
  state = createGame(setup);
  state.spielstufe = spielstufe;
  schwierigkeitAnwenden(state, schwierigkeit, 1);
  kiAnzeigen = kiAnzeigeJeLand(state);
  humanNationId = state.playerNation[HUMAN_PLAYER_ID] ?? null;
  if (!humanNationId) throw new Error('Spieler-Nation fehlt.');
  wendeStartgeldAn(state, humanNationId, spielstufe);
  nationColors = buildNationColors(Object.keys(state.nations), humanNationId);
  verlauf = [];
  paused = false;
  letztesSpielende = null;
  panelMessage = null;
  truppenModus = null;
  zielCache = new Map();
  selectedCityId = null;
  leereTruppenGruppen();
  tutorial = starteTutorial(state, humanNationId);
  persistState();
  enterGame();
}

function continueGame(): void {
  if (!savedGame) return;
  state = savedGame;
  state.spielstufe = spielstufeAusState(state);
  humanNationId = state.playerNation[HUMAN_PLAYER_ID] ?? null;
  if (!humanNationId) {
    showStartScreen();
    return;
  }
  nationColors = buildNationColors(Object.keys(state.nations), humanNationId);
  kiAnzeigen = kiAnzeigeJeLand(state);
  verlauf = savedVerlauf.slice();
  // Alte Spielstaende ohne Einstieg gelten als fertig (kein Einstieg mehr).
  tutorial = savedTutorial ?? fertigerStand(state.tick);
  // Bereits erfuellte Aufgaben aus dem geladenen Stand nachbuchen (nur einmal, steht im Ereignis).
  belohneErfuellteAufgaben(state, humanNationId);
  // Neue Erfolge aus einem alten Spielstand einmal gutschreiben (bereits erreichte stehen im Ereignis).
  pruefeErfolge(state, humanNationId);
  paused = Boolean(spielendePruefen(state, humanNationId));
  panelMessage = null;
  truppenModus = null;
  zielCache = new Map();
  selectedCityId = null;
  leereTruppenGruppen();
  enterGame();
}

function enterGame(): void {
  beendeLaufwelt();
  closeOverlay();
  truppenModus = null;
  zielCache = new Map();
  mode = 'game';
  hideAllSections();
  mapSection.hidden = false;
  mapSection.classList.add('ek-map--game');
  hud.hidden = false;
  newsBar.hidden = false;
  startSection.hidden = true;
  updateHud();
  updateResultOverlay();
  renderPanel();
  syncWalkUi();
  aktualisiereAudioLage();
  tutorialAktualisieren();
  vielleichtErsteHilfeZeigen();
  void enterWalk();
}

// --- Hilfe-Fenster -----------------------------------------------------------
function hilfeOeffnen(): void {
  if (mode !== 'game') return;
  hilfeOffen = true;
  helpOverlay.hidden = false;
  helpBtn.setAttribute('aria-expanded', 'true');
  merkeHilfeGesehen(storage);
  aktualisiereAudioLage();
  if (walkMode) syncWalkUi();
}

function hilfeSchliessen(): void {
  hilfeOffen = false;
  helpOverlay.hidden = true;
  helpBtn.setAttribute('aria-expanded', 'false');
  aktualisiereAudioLage();
  if (walkMode) syncWalkUi();
}

/** Beim allerersten Spiel einmal automatisch zeigen; danach nur noch über "?". */
function vielleichtErsteHilfeZeigen(): void {
  if (mode !== 'game' || !state || !resultOverlay.hidden) return;
  if (hilfeGesehen(storage)) return;
  hilfeOeffnen();
}

function updateResultOverlay(): void {
  const ende = mode === 'game' && state ? spielendePruefen(state, humanNationId) : null;
  if (!ende) {
    if (resultOverlay.hidden && letztesSpielende === null) return;
    resultOverlay.hidden = true;
    letztesSpielende = null;
    aktualisiereAudioLage();
    return;
  }
  resultKicker.textContent = 'Spiel beendet';
  resultTitle.textContent = ende.titel;
  resultText.textContent = ende.text;
  resultStats.replaceChildren();
  for (const zeile of spielendeZeilen(ende)) {
    const wrap = el('div', 'ek-result-stat');
    const key = el('dt', 'ek-result-stat-label');
    key.textContent = zeile.label;
    const val = el('dd', 'ek-result-stat-value');
    val.textContent = zeile.wert;
    wrap.append(key, val);
    resultStats.appendChild(wrap);
  }
  hilfeSchliessen();
  resultOverlay.hidden = false;
  paused = true;
  updateHud();
  // Eigene kurze Musik bei Sieg und Niederlage statt der Hintergrundmusik.
  if (letztesSpielende !== ende.art) {
    letztesSpielende = ende.art;
    ergebnisMusikSpielen(ende.art);
  }
  aktualisiereAudioLage();
}

// --- Startscreen: Länderkarten, Suche, Serverliste ---------------------------
interface ServerEintrag {
  id: string;
  alter: string;
  spieler: number;
}

const SERVER_LISTE: ServerEintrag[] = [
  {id: 'EU-1042', alter: '12 Min', spieler: 3},
  {id: 'EU-2087', alter: '34 Min', spieler: 7},
  {id: 'EU-3155', alter: '1 Std', spieler: 11},
  {id: 'EU-4210', alter: '2 Std', spieler: 5},
];

function zeigeServerMeldung(text: string, ok: boolean): void {
  serverMsg.hidden = text.length === 0;
  serverMsg.textContent = text;
  serverMsg.classList.toggle('is-ok', ok);
}

/** v7.3: Kurze Info je Land für die Auswahl (Städte und Startgeld der aktuellen Spielstufe). */
function landInfoText(id: string): string {
  const anzahl = mapData.cities.filter((c) => c.country === id).length;
  const geld = startgeldFuerSpielstufe(spielstufe);
  return `${anzahl} ${anzahl === 1 ? 'Stadt' : 'Städte'} · ${geld.toLocaleString('de-DE')} Geld`;
}

/** v7.3: Auswahl-Zeile, Server-Kopf und alle Länderkarten auf die aktuelle Spielstufe bringen. */
function aktualisiereLaenderInfo(): void {
  for (const node of selectList.querySelectorAll<HTMLElement>('.ek-country-card')) {
    const id = node.dataset.country ?? '';
    const info = node.querySelector<HTMLElement>('.ek-country-info');
    if (info) info.textContent = landInfoText(id);
  }
  const land = getCountry(mapData, startLandId);
  startPick.textContent = `${land?.name ?? startLandId} · ${landInfoText(startLandId)}`;
  serverPicked.textContent = `Land: ${land?.name ?? startLandId}`;
}

function waehleStartLand(id: string): void {
  startLandId = id;
  for (const node of selectList.querySelectorAll<HTMLElement>('.ek-country-card')) {
    const aktiv = node.dataset.country === id;
    node.classList.toggle('is-active', aktiv);
    node.setAttribute('aria-pressed', aktiv ? 'true' : 'false');
  }
  aktualisiereLaenderInfo();
}

for (const country of mapData.countries) {
  const btn = el('button', 'ek-country-card', `ek-country-${country.id}`);
  btn.type = 'button';
  btn.dataset.country = country.id;
  btn.dataset.search = `${country.name} ${country.id}`.toLowerCase();
  btn.setAttribute('aria-pressed', 'false');
  const flagWrap = el('span', 'ek-option-flag');
  flagWrap.setAttribute('aria-hidden', 'true');
  const code = country.id.toLowerCase();
  const src = getFlag(code);
  if (hasFlagSvg(code) && src) {
    const img = document.createElement('img');
    img.className = 'ek-option-flag-img';
    img.alt = '';
    img.loading = 'lazy';
    img.width = 48;
    img.height = 30;
    img.src = src;
    flagWrap.appendChild(img);
  } else {
    flagWrap.textContent = flagEmoji(country.id);
  }
  const textWrap = el('span', 'ek-option-text');
  const name = el('strong', 'ek-option-name');
  name.textContent = country.name;
  // v7.3: kurze Info (Städte, Startgeld) direkt auf der Länderkarte.
  const info = el('span', 'ek-country-info');
  info.dataset.countryInfo = country.id;
  info.textContent = landInfoText(country.id);
  textWrap.append(name, info);
  btn.append(flagWrap, textWrap);
  btn.addEventListener('click', () => waehleStartLand(country.id));
  selectList.appendChild(btn);
}
waehleStartLand('DE');

function befuelleServerListe(): void {
  serverList.replaceChildren();
  for (const eintrag of SERVER_LISTE) {
    const row = el('div', 'ek-server-row', `ek-server-${eintrag.id}`);
    const idEl = el('span', 'ek-server-id');
    idEl.textContent = eintrag.id;
    const meta = el('span', 'ek-server-meta');
    meta.textContent = `vor ${eintrag.alter}`;
    const spieler = el('span', 'ek-server-players');
    const punkt = el('span', 'ek-server-green');
    punkt.setAttribute('aria-hidden', 'true');
    spieler.append(punkt, document.createTextNode(`${eintrag.spieler}/14`));
    const joinBtn = el('button', 'ek-server-beitreten');
    joinBtn.type = 'button';
    joinBtn.textContent = 'Beitreten';
    joinBtn.addEventListener('click', () => {
      zeigeServerMeldung('', true);
      starteNeuesSpielMitFrage();
    });
    row.append(idEl, meta, spieler, joinBtn);
    serverList.appendChild(row);
  }
}

countrySearch.addEventListener('input', () => {
  const suche = countrySearch.value.trim().toLowerCase();
  for (const node of selectList.querySelectorAll<HTMLElement>('.ek-country-card')) {
    node.hidden = suche.length > 0 && !(node.dataset.search ?? '').includes(suche);
  }
});

$('ek-server-create').addEventListener('click', () => {
  zeigeServerMeldung('', true);
  starteNeuesSpielMitFrage();
});

$('ek-server-join-btn').addEventListener('click', () => {
  const eingabe = serverIdInput.value.trim().toUpperCase();
  if (!/^[A-Z]{2}-\d{3,5}$/.test(eingabe)) {
    zeigeServerMeldung('Bitte eine Server-ID wie EU-1042 eingeben.', false);
    return;
  }
  zeigeServerMeldung('', true);
  starteNeuesSpielMitFrage();
});

for (const tabBtn of document.querySelectorAll<HTMLButtonElement>('.ek-start-tab')) {
  tabBtn.addEventListener('click', () => {
    const tab = tabBtn.dataset.tab ?? 'laender';
    startCard.dataset.tab = tab;
    for (const anderer of document.querySelectorAll<HTMLButtonElement>('.ek-start-tab')) {
      const aktiv = anderer === tabBtn;
      anderer.classList.toggle('is-active', aktiv);
      anderer.setAttribute('aria-selected', aktiv ? 'true' : 'false');
    }
  });
}

// --- Tick-Schleife -----------------------------------------------------------
/**
 * v4.3: Plant den naechsten Tick so, dass er feuert, wenn die Spieluhr den Tag voll hat (1 Tag = TICK_SECONDS = 75 s).
 * So bleibt der Tageswechsel auch dann genau, wenn ein Tick etwas Rechenzeit braucht.
 */
function planeNaechstenTick(): void {
  if (tickTimer) {
    window.clearTimeout(tickTimer);
    tickTimer = 0;
  }
  if (mode !== 'game' || !state || paused || hilfeOffen) return;
  const tag = TICK_SECONDS * 1000;
  tagesAnteil();
  const bisTag = tag - (spielUhr.gesamt - uhrTag * tag);
  tickTimer = window.setTimeout(tickLauf, Math.max(1, bisTag));
}

/**
 * v4.3: Gefecht zeigen (1 bis 2 s): Gruppen treffen aufeinander, Staubwolken, Schild blinkt.
 * Danach wie bisher: Farbe/Flagge der Stadt uebernehmen; eine eroberte Stadt blitzt kurz auf.
 * Die Toene kommen aus denselben Ereignissen: Angriff sofort, Treffer beim Aufprall, Ergebnis danach.
 */
function zeigeGefechte(gefechte: readonly GefechtEintrag[], ereignisse: readonly GameEvent[]): void {
  const session = walkSession;
  if (!session) return;
  // Toene, die das Gefecht selbst bringt, nicht doppelt aus den Ereignissen spielen.
  const gefechtsToene = new Set<TonArt>(gefechte.flatMap((g) => g.toene.map((t) => GEFECHTS_TON[t])));
  for (const ton of tonFuerEreignisse(ereignisse, humanNationId)) {
    if (!gefechtsToene.has(ton)) tonSpielen(ton);
  }
  if (gefechte.some((g) => g.toene.includes('angriff'))) tonSpielen(GEFECHTS_TON.angriff);
  const ergebnis = (): void => {
    if (walkSession !== session) return;
    syncWalkStaedte();
    const ergebnisToene = new Set<TonArt>();
    for (const g of gefechte) {
      const stadt = g.erobert ? cityById.get(g.cityId) : undefined;
      if (stadt) {
        const p = lonLatZuWelt(stadt.lon, stadt.lat);
        session.gefecht.blitze(p.x, p.z, figurenFarbe(nationColors[g.besitzerNachher] ?? '#ffffff'));
      }
      for (const t of g.toene) if (t === 'eroberung' || t === 'verlust') ergebnisToene.add(GEFECHTS_TON[t]);
    }
    for (const ton of ergebnisToene) tonSpielen(ton);
    // v7.7: Nach eigener Eroberung kurz die neue Stadt mit zwei Knoepfen zeigen.
    for (const g of gefechte) {
      if (g.erobert && g.besitzerNachher === humanNationId) zeigeErobertHinweis(g.cityId);
    }
  };
  const kampf = gefechte.find((g) => g.kampf);
  const stadt = kampf ? cityById.get(kampf.cityId) : undefined;
  if (!kampf || !stadt) {
    // Kein Gegenwehr-Gefecht (Stadt faellt sofort): Ergebnis und Aufblitzen gleich zeigen.
    ergebnis();
    for (const g of gefechte) {
      if (g.erobert && g.besitzerNachher === humanNationId) zeigeErobertHinweis(g.cityId);
    }
    return;
  }
  const p = lonLatZuWelt(stadt.lon, stadt.lat);
  session.gefecht.starte({
    x: p.x,
    z: p.z,
    angreiferFarbe: figurenFarbe(nationColors[kampf.angreiferId] ?? '#d0d0d0'),
    verteidigerFarbe: figurenFarbe(nationColors[kampf.verteidigerId] ?? '#d0d0d0'),
  });
  session.staedte.blinkeStadt(kampf.cityId, GEFECHT_ERGEBNIS_MS);
  if (gefechte.some((g) => g.toene.includes('treffer'))) {
    window.setTimeout(() => {
      if (walkSession === session) tonSpielen(GEFECHTS_TON.treffer);
    }, GEFECHT_ANLAUF_MS);
  }
  window.setTimeout(ergebnis, GEFECHT_ERGEBNIS_MS);
}

function tickLauf(): void {
  tickTimer = 0;
  if (mode !== 'game' || !state || paused || hilfeOffen) return;
  if (spielendePruefen(state, humanNationId)) {
    tagesAnteil();
    updateResultOverlay();
    planeNaechstenTick();
    return;
  }
  // v4.3: Tageswechsel – die Uhr laeuft weiter, uhrTag springt weiter, der Tagesanteil schliesst nahtlos an.
  tagesAnteil();
  uhrTag += 1;
  const tickVorher = state.tick;
  const letztesEreignisVorher = state.events[state.events.length - 1];
  const geldVorher = humanNationId ? state.nations[humanNationId]?.money ?? 0 : 0;
  const gefechtsVorher = gefechtsVorzustand(state, humanNationId);
  const hatteTruppen = Boolean(humanNationId && hatTruppen(state, humanNationId));
  stepTick(state);
  if (humanNationId) {
    belohneErfuellteAufgaben(state, humanNationId);
    erfolgePruefen();
    verlaufAktualisieren();
    echteKiTickInfo(state, humanNationId);
    meldeKeineTruppen(hatteTruppen);
  }
  tutorialAktualisieren();
  const geldNachher = humanNationId ? state.nations[humanNationId]?.money ?? 0 : 0;
  if (geldNachher > geldVorher) tonSpielen('muenzen');
  // Auch bei voller Ereignisliste (alte Eintraege fallen vorne heraus) nur die neuen Ereignisse ansehen.
  const neueEreignisse = neueEreignisseSeit(state.events, letztesEreignisVorher);
  meldeNeueEreignisse(neueEreignisse);
  const gefechte = gefechteImTick(state, humanNationId, gefechtsVorher, neueEreignisse);
  const gefechtGezeigt = walkSession !== null && gefechte.length > 0;
  if (gefechtGezeigt) {
    zeigeGefechte(gefechte, neueEreignisse);
  } else {
    for (const ton of tonFuerEreignisse(neueEreignisse, humanNationId)) tonSpielen(ton);
    if (state.tick !== tickVorher) tonSpielen('tag');
  }
  aktualisiereAudioLage();
  aktualisiereNachKampf();
  tutorialAktualisieren();
  persistState();
  updateHud();
  renderPanel();
  // v4.3: Beim gezeigten Gefecht wechseln Farbe und Flagge erst nach dem Aufeinandertreffen (zeigeGefechte).
  if (!gefechtGezeigt) syncWalkStaedte();
  if (overlay) renderOverlay();
  if (walkSpawnModus) aktualisiereWalkSpawnBanner();
  if (spielendePruefen(state, humanNationId)) updateResultOverlay();
  planeNaechstenTick();
}

// Wachhund: plant den Tick nach Pause, Hilfe oder Moduswechsel neu und haelt die Uhr in Pausen an.
window.setInterval(() => {
  if (mode === 'game' && state && !paused && !hilfeOffen) {
    if (!tickTimer) planeNaechstenTick();
  } else {
    tagesAnteil();
  }
}, 500);

// Automatisch alle 30 Sekunden speichern (zusaetzlich beim Tick, beim Verlassen und im Hintergrund).
starteAutosave(() => {
  if (mode === 'game' && state && !paused && !hilfeOffen) persistState();
});

// --- Schwierigkeit und schwebende Panels (Diplomatie, Forschung) -------------
function renderSpielstufe(): void {
  if (!spielstufeOptions) return;
  spielstufeOptions.replaceChildren();
  for (const id of SPIELSTUFEN) {
    const regeln = spielstufeRegeln(id);
    const btn = el('button', 'ek-diff-btn', `ek-spielstufe-${id}`);
    btn.type = 'button';
    btn.textContent = regeln.label;
    btn.title = regeln.beschreibung;
    btn.setAttribute('aria-label', `${regeln.label}: ${regeln.beschreibung}`);
    const active = spielstufe === id;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.addEventListener('click', () => {
      spielstufe = id;
      speichereSpielstufe(storage, id);
      renderSpielstufe();
      aktualisiereLaenderInfo();
    });
    spielstufeOptions.appendChild(btn);
  }
  if (spielstufeHint) spielstufeHint.textContent = spielstufeRegeln(spielstufe).beschreibung;
}

function renderSchwierigkeit(): void {
  difficultyOptions.replaceChildren();
  for (const option of SCHWIERIGKEITEN) {
    const btn = el('button', 'ek-diff-btn', `ek-diff-${option.id}`);
    btn.type = 'button';
    btn.textContent = option.label;
    const active = schwierigkeit === option.id;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.addEventListener('click', () => {
      schwierigkeit = option.id;
      renderSchwierigkeit();
    });
    difficultyOptions.appendChild(btn);
  }
  const current = SCHWIERIGKEITEN.find((option) => option.id === schwierigkeit);
  difficultyHint.textContent = current ? current.beschreibung : '';
}

function openOverlay(art: OverlayArt): void {
  if (mode !== 'game' || !state) return;
  if (walkSpawnModus) beendeWalkSpawnModus();
  if (truppWahl) schliesseTruppWahl();
  if (spawnWahl) {
    spawnWahl = null;
    spawnSheet.hidden = true;
  }
  overlay = art;
  if (art === 'diplomatie') diplomatieZielId = null;
  diplomacySheet.hidden = art !== 'diplomatie';
  researchSheet.hidden = art !== 'forschung';
  bauSheet.hidden = art !== 'bau';
  armeeSheet.hidden = art !== 'armee';
  aufgabenSheet.hidden = art !== 'aufgaben';
  geheimdienstSheet.hidden = art !== 'geheimdienst';
  statsSheet.hidden = art !== 'statistik';
  weltlageSheet.hidden = art !== 'weltlage';
  weltlageBtn.setAttribute('aria-expanded', art === 'weltlage' ? 'true' : 'false');
  wirtschaftSheet.hidden = art !== 'wirtschaft';
      shopSheet.hidden = art !== 'shop';
    shopBtn.setAttribute('aria-expanded', art === 'shop' ? 'true' : 'false');
  ereignisseSheet.hidden = art !== 'ereignisse';
  meldungenSheet.hidden = art !== 'meldungen';
  mehrSheet.hidden = art !== 'einstellungen' && art !== 'chat' && art !== 'rangliste';
  diplomacyBtn.setAttribute('aria-expanded', art === 'diplomatie' ? 'true' : 'false');
  researchBtn.setAttribute('aria-expanded', art === 'forschung' ? 'true' : 'false');
  buildBtn.setAttribute('aria-expanded', art === 'bau' ? 'true' : 'false');
  armyBtn.setAttribute('aria-expanded', art === 'armee' ? 'true' : 'false');
  tasksBtn.setAttribute('aria-expanded', art === 'aufgaben' ? 'true' : 'false');
  statsBtn.setAttribute('aria-expanded', art === 'statistik' ? 'true' : 'false');
  wirtschaftBtn.setAttribute('aria-expanded', art === 'wirtschaft' ? 'true' : 'false');
  ereignisBtn.setAttribute('aria-expanded', art === 'ereignisse' ? 'true' : 'false');
  secretBtn.setAttribute('aria-expanded', art === 'geheimdienst' ? 'true' : 'false');
  if (art === 'geheimdienst') {
    geheimMeldung = null;
    geheimdienstBody.scrollTop = 0;
  } else if (art === 'diplomatie') diplomacyBody.scrollTop = 0;
  else if (art === 'forschung') researchBody.scrollTop = 0;
  else if (art === 'bau') bauBody.scrollTop = 0;
  else if (art === 'armee') armeeBody.scrollTop = 0;
  else if (art === 'aufgaben') aufgabenBody.scrollTop = 0;
  else if (art === 'statistik') statsBody.scrollTop = 0;
  else if (art === 'weltlage') weltlageBody.scrollTop = 0;
  else if (art === 'wirtschaft') wirtschaftBody.scrollTop = 0;
  else if (art === 'shop') shopBody.scrollTop = 0;
  else if (art === 'ereignisse') ereignisseBody.scrollTop = 0;
  else if (art === 'meldungen') meldungenBody.scrollTop = 0;
  else mehrBody.scrollTop = 0;
  if (art === 'einstellungen') {
    // Einmal aufbauen; der Tick zeichnet die Einstellungen nicht neu, damit der Regler ruhig bleibt.
    renderMehr('einstellungen');
  } else {
    renderOverlay();
  }
  tutorialPfeilAktualisieren();
  if (walkMode) syncWalkUi();
}

function closeOverlay(): void {
  overlay = null;
  diplomacySheet.hidden = true;
  researchSheet.hidden = true;
  bauSheet.hidden = true;
  armeeSheet.hidden = true;
  aufgabenSheet.hidden = true;
  geheimdienstSheet.hidden = true;
  statsSheet.hidden = true;
  weltlageSheet.hidden = true;
  weltlageBtn.setAttribute('aria-expanded', 'false');
  wirtschaftSheet.hidden = true;
  shopSheet.hidden = true;
  shopBtn.setAttribute('aria-expanded', 'false');
  ereignisseSheet.hidden = true;
  meldungenSheet.hidden = true;
  mehrSheet.hidden = true;
  secretBtn.setAttribute('aria-expanded', 'false');
  diplomacyBtn.setAttribute('aria-expanded', 'false');
  researchBtn.setAttribute('aria-expanded', 'false');
  buildBtn.setAttribute('aria-expanded', 'false');
  armyBtn.setAttribute('aria-expanded', 'false');
  tasksBtn.setAttribute('aria-expanded', 'false');
  statsBtn.setAttribute('aria-expanded', 'false');
  wirtschaftBtn.setAttribute('aria-expanded', 'false');
  ereignisBtn.setAttribute('aria-expanded', 'false');
  document.getElementById('ek-settings-btn')?.classList.remove('is-active');
  document.getElementById('ek-chat-btn')?.classList.remove('is-active');
  document.getElementById('ek-ranking-btn')?.classList.remove('is-active');
  tutorialPfeilAktualisieren();
  if (walkMode) syncWalkUi();
}

function renderOverlay(): void {
  if (overlay === 'diplomatie') {
    const scroll = diplomacyBody.scrollTop;
    renderDiplomatie();
    diplomacyBody.scrollTop = scroll;
  } else if (overlay === 'forschung') {
    const scroll = researchBody.scrollTop;
    renderForschung();
    researchBody.scrollTop = scroll;
  } else if (overlay === 'bau') {
    const scroll = bauBody.scrollTop;
    renderBau();
    bauBody.scrollTop = scroll;
  } else if (overlay === 'armee') {
    const scroll = armeeBody.scrollTop;
    renderArmee();
    armeeBody.scrollTop = scroll;
  } else if (overlay === 'aufgaben') {
    const scroll = aufgabenBody.scrollTop;
    renderAufgaben();
    aufgabenBody.scrollTop = scroll;
  } else if (overlay === 'geheimdienst') {
    const scroll = geheimdienstBody.scrollTop;
    renderGeheimdienst();
    geheimdienstBody.scrollTop = scroll;
  } else if (overlay === 'statistik') {
    const scroll = statsBody.scrollTop;
    renderStatistik();
    statsBody.scrollTop = scroll;
  } else if (overlay === 'weltlage') {
    const scroll = weltlageBody.scrollTop;
    renderWeltlage();
    weltlageBody.scrollTop = scroll;
  } else if (overlay === 'wirtschaft') {
    const scroll = wirtschaftBody.scrollTop;
    renderWirtschaft();
    wirtschaftBody.scrollTop = scroll;
  } else if (overlay === 'shop') {
    const scroll = shopBody.scrollTop;
    renderShop();
    shopBody.scrollTop = scroll;
  } else if (overlay === 'ereignisse') {
    const scroll = ereignisseBody.scrollTop;
    renderEreignisse();
    ereignisseBody.scrollTop = scroll;
  } else if (overlay === 'meldungen') {
    renderMeldungen();
  } else if (overlay === 'chat' || overlay === 'rangliste') {
    // Einstellungen bleiben stehen, damit der Lautstaerke-Regler beim Ziehen nicht neu aufgebaut wird.
    renderMehr(overlay);
  }
  tutorialPfeilAktualisieren();
}

let toastTimer: number | null = null;
/** Kurze Meldung oben mittig (z. B. Code kopiert, Stand geladen); verschwindet von selbst. */
function zeigeToast(text: string, ok: boolean): void {
  toastBox.textContent = text;
  toastBox.classList.toggle('is-ok', ok);
  toastBox.classList.toggle('is-error', !ok);
  toastBox.hidden = false;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastBox.hidden = true;
    toastTimer = null;
  }, 3600);
}

/** Textfeld fuer den Code bleibt klein und waechst nur bis zu einer festen Hoehe mit. */
function feldHoeheAnpassen(feld: HTMLTextAreaElement): void {
  feld.style.height = 'auto';
  const hoehe = Math.min(Math.max(feld.scrollHeight, 44), 110);
  feld.style.height = `${hoehe}px`;
}

/** Kopiert Text in die Zwischenablage; wenn das nicht erlaubt ist, ueber das Textfeld. */
async function kopiereText(text: string, feld: HTMLTextAreaElement): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Weiter mit dem Auswahl-Weg.
  }
  try {
    feld.focus();
    feld.select();
    feld.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

/** Uebernimmt einen geladenen Stand (Code oder Datei) und speichert ihn auf dem Geraet. */
function spielstandUebernehmen(geladen: Extract<LadeErgebnis, {status: 'ok'}>, text: string): void {
  savedGame = geladen.state;
  savedGameInfo = geladen.info;
  savedVerlauf = geladen.verlauf;
  savedTutorial = geladen.tutorial;
  continueGame();
  persistState();
  zeigeToast(text, true);
}

/** Neues Spiel: loescht den Spielstand auf dem Geraet und zeigt die Laenderauswahl. */
function setzeAllesZurueck(): void {
  beendeLaufwelt();
  clearSave(storage);
  state = null;
  humanNationId = null;
  nationColors = {};
  verlauf = [];
  tutorial = null;
  savedGame = null;
  savedGameInfo = null;
  savedVerlauf = [];
  savedTutorial = null;
  saveHint.hidden = true;
  saveHint.textContent = '';
  panelMessage = null;
  showStartScreen();
  document.getElementById('ek-tab-laender')?.click();
  zeigeToast('Neues Spiel: Wähle ein Land.', true);
}

/** Panels rechts: Einstellungen, Chat (Spielbericht) und Rangliste. */
function renderMehr(art: 'einstellungen' | 'chat' | 'rangliste'): void {
  const scroll = mehrBody.scrollTop;
  mehrBody.replaceChildren();
  if (art === 'einstellungen') {
    mehrTitle.textContent = 'Einstellungen';

    // v7.9: Ton und Grafik sauber in zwei Abschnitten; Musik ist standardmaessig aus.
    const tonWerte = tonEinstellungen();
    const tonSection = el('section', 'ek-mehr-section', 'ek-mehr-ton');
    const tonTitel = el('h3', 'ek-mehr-section-title', 'ek-mehr-ton-titel');
    tonTitel.textContent = 'Ton';
    const tonHinweis = el('p', 'ek-sheet-note');
    tonHinweis.textContent =
      'Musik ist standardmäßig aus und startet erst nach dem Einschalten und einem Klick. Bei pausiertem Spiel oder im Hintergrund bleibt alles still. Der Ton-Knopf oben schaltet alles an oder aus.';
    const tonWrap = el('div', 'ek-ton-wrap');

    const musikSchalterZeile = el('div', 'ek-mehr-row');
    const musikSchalterLabel = el('label', 'ek-ton-schalter');
    musikSchalterLabel.setAttribute('for', 'ek-ton-musik-an');
    const musikSchalterText = el('span');
    musikSchalterText.textContent = 'Musik an/aus';
    const musikSchalter = el('input', 'ek-ton-check', 'ek-ton-musik-an');
    musikSchalter.type = 'checkbox';
    musikSchalter.id = 'ek-ton-musik-an';
    musikSchalter.checked = tonWerte.musikAn;
    musikSchalter.setAttribute('aria-label', 'Musik an/aus');
    const musikStatus = el('span', 'ek-ton-status', 'ek-ton-musik-status');
    musikStatus.textContent = tonWerte.musikAn ? 'An' : 'Aus';
    musikSchalter.addEventListener('change', () => {
      const an = musikAnSetzen(musikSchalter.checked);
      musikStatus.textContent = an ? 'An' : 'Aus';
      if (an) tonSpielen('klick');
    });
    musikSchalterLabel.append(musikSchalterText, musikSchalter);
    musikSchalterZeile.append(musikSchalterLabel, musikStatus);

    const musikReglerLabel = el('label', 'ek-ton-regler-label');
    musikReglerLabel.setAttribute('for', 'ek-ton-musik');
    musikReglerLabel.textContent = `Musik-Lautstärke: ${tonWerte.musik} %`;
    const musikRegler = el('input', 'ek-ton-regler', 'ek-ton-musik');
    musikRegler.type = 'range';
    musikRegler.id = 'ek-ton-musik';
    musikRegler.min = '0';
    musikRegler.max = '100';
    musikRegler.step = '1';
    musikRegler.value = String(tonWerte.musik);
    musikRegler.disabled = false;
    musikRegler.setAttribute('aria-label', 'Musik-Lautstärke');
    musikRegler.addEventListener('input', () => {
      const wert = tonMusikSetzen(Number(musikRegler.value));
      musikReglerLabel.textContent = `Musik-Lautstärke: ${wert} %`;
    });
    const musikBlock = el('div', 'ek-ton-regler-block');
    musikBlock.append(musikReglerLabel, musikRegler);

    const geraeuscheSchalterZeile = el('div', 'ek-mehr-row');
    const geraeuscheSchalterLabel = el('label', 'ek-ton-schalter');
    geraeuscheSchalterLabel.setAttribute('for', 'ek-ton-geraeusche-an');
    const geraeuscheSchalterText = el('span');
    geraeuscheSchalterText.textContent = 'Geräusche an/aus';
    const geraeuscheSchalter = el('input', 'ek-ton-check', 'ek-ton-geraeusche-an');
    geraeuscheSchalter.type = 'checkbox';
    geraeuscheSchalter.id = 'ek-ton-geraeusche-an';
    geraeuscheSchalter.checked = tonWerte.geraeuscheAn;
    geraeuscheSchalter.setAttribute('aria-label', 'Geräusche an/aus');
    const geraeuscheStatus = el('span', 'ek-ton-status', 'ek-ton-geraeusche-status');
    geraeuscheStatus.textContent = tonWerte.geraeuscheAn ? 'An' : 'Aus';
    geraeuscheSchalter.addEventListener('change', () => {
      const an = geraeuscheAnSetzen(geraeuscheSchalter.checked);
      geraeuscheStatus.textContent = an ? 'An' : 'Aus';
      if (an) tonSpielen('klick');
    });
    geraeuscheSchalterLabel.append(geraeuscheSchalterText, geraeuscheSchalter);
    geraeuscheSchalterZeile.append(geraeuscheSchalterLabel, geraeuscheStatus);

    const effektReglerLabel = el('label', 'ek-ton-regler-label');
    effektReglerLabel.setAttribute('for', 'ek-ton-effekte');
    effektReglerLabel.textContent = `Geräusche-Lautstärke: ${tonWerte.effekte} %`;
    const effektRegler = el('input', 'ek-ton-regler', 'ek-ton-effekte');
    effektRegler.type = 'range';
    effektRegler.id = 'ek-ton-effekte';
    effektRegler.min = '0';
    effektRegler.max = '100';
    effektRegler.step = '1';
    effektRegler.value = String(tonWerte.effekte);
    effektRegler.disabled = false;
    effektRegler.setAttribute('aria-label', 'Geräusche-Lautstärke');
    effektRegler.addEventListener('input', () => {
      const wert = tonEffekteSetzen(Number(effektRegler.value));
      effektReglerLabel.textContent = `Geräusche-Lautstärke: ${wert} %`;
    });
    effektRegler.addEventListener('change', () => {
      // Hoerprobe erst beim Loslassen, damit beim Ziehen nichts mehrfach klingt.
      tonSpielen('klick');
    });
    const effektBlock = el('div', 'ek-ton-regler-block');
    effektBlock.append(effektReglerLabel, effektRegler);
    tonWrap.append(musikSchalterZeile, musikBlock, geraeuscheSchalterZeile, effektBlock);
    tonSection.append(tonTitel, tonHinweis, tonWrap);

    // v6.6: Grafik-Qualitaet (niedrig, mittel, hoch, ultra), im Browser-Speicher gemerkt.
    const grafikZeile = el('div', 'ek-mehr-row');
    const grafikLabel = el('label', 'ek-mehr-label');
    grafikLabel.setAttribute('for', 'ek-grafik-wahl');
    grafikLabel.textContent = 'Grafik';
    const grafikWahl = el('select', 'ek-grafik-wahl', 'ek-grafik-wahl');
    grafikWahl.id = 'ek-grafik-wahl';
    grafikWahl.setAttribute('aria-label', 'Grafik-Qualität');
    for (const stufe of GRAFIK_STUFEN) {
      const option = document.createElement('option');
      option.value = stufe;
      option.textContent = GRAFIK_NAMEN[stufe];
      grafikWahl.appendChild(option);
    }
    grafikWahl.value = grafikStufe;
    grafikWahl.addEventListener('change', () => {
      if (!istGrafikStufe(grafikWahl.value)) return;
      setzeGrafikStufe(grafikWahl.value, 'manuell');
      tonSpielen('klick');
    });
    grafikZeile.append(grafikLabel, grafikWahl);
    const grafikAutoZeile = el('div', 'ek-mehr-row');
    const grafikAutoLabel = el('label', 'ek-ton-schalter', 'ek-grafik-auto-label');
    grafikAutoLabel.setAttribute('for', 'ek-grafik-auto');
    const grafikAutoText = el('span');
    grafikAutoText.textContent = 'Grafik automatisch anpassen';
    const grafikAutoCheck = el('input', 'ek-ton-check', 'ek-grafik-auto');
    grafikAutoCheck.type = 'checkbox';
    grafikAutoCheck.id = 'ek-grafik-auto';
    grafikAutoCheck.checked = grafikAutoAn;
    grafikAutoCheck.setAttribute('aria-label', 'Grafik automatisch anpassen');
    grafikAutoCheck.addEventListener('change', () => {
      setzeGrafikAuto(grafikAutoCheck.checked);
      tonSpielen('klick');
    });
    grafikAutoLabel.append(grafikAutoText, grafikAutoCheck);
    grafikAutoZeile.append(grafikAutoLabel);
    const grafikHinweis = el('p', 'ek-sheet-note', 'ek-grafik-hinweis');
    grafikHinweis.textContent =
      'Niedrig: schnell auf schwachen Geräten (keine Schatten, weniger Bäume, kürzere Sicht). Mittel: Standard. Hoch: mehr Bäume und Schilder, feineres Wasser. Ultra: alles an, mit Spiegelung, Dunst, Wolken und voller Sichtweite. Mit "Grafik automatisch anpassen" wird im Laufmodus etwa 3 Sekunden die Bildrate gemessen und die Stufe bei Bedarf einmal angepasst; eine eigene Wahl schaltet die Automatik aus.';
    const grafikSection = el('section', 'ek-mehr-section', 'ek-mehr-grafik');
    const grafikTitel = el('h3', 'ek-mehr-section-title', 'ek-mehr-grafik-titel');
    grafikTitel.textContent = 'Grafik';
    grafikSection.append(grafikTitel, grafikZeile, grafikAutoZeile, grafikHinweis);

    const zeile = el('div', 'ek-mehr-row');
    const label = el('span', 'ek-mehr-label');
    label.textContent = 'KI-Gegner';
    zeile.append(label, echteKiBtn);
    const hinweis = el('p', 'ek-sheet-note');
    hinweis.textContent = 'Die KI spielt alle anderen Länder. Mit "an" fragen die 3 bis 4 heißesten Länder (Krieg oder Stadtverlust) höchstens alle 10 Sekunden eine echte KI. Klappt das nicht, spielt der Regel-Bot.';
    const startBtn = el('button', 'ek-sheet-btn', 'ek-mehr-start');
    startBtn.type = 'button';
    startBtn.textContent = 'Zum Start';
    startBtn.addEventListener('click', showStartScreen);
    const tutorialZeile = el('div', 'ek-mehr-row');
    const tutorialLabel = el('span', 'ek-mehr-label');
    tutorialLabel.textContent = 'Einstieg';
    const tutorialBtn = el('button', 'ek-sheet-btn', 'ek-tutorial-neu');
    tutorialBtn.type = 'button';
    tutorialBtn.textContent = 'Nochmal zeigen';
    tutorialBtn.addEventListener('click', () => {
      if (!state || !humanNationId) return;
      tutorial = tutorialNeuStarten(state, humanNationId, tutorial);
      tutorialAktualisieren();
      persistState();
      closeOverlay();
    });
    tutorialZeile.append(tutorialLabel, tutorialBtn);
    // Spielstand teilen: Code, Datei und neues Spiel (alles bleibt auf dem Geraet).
    const teilBlock = el('div', 'ek-teil-block', 'ek-teil-block');
    const teilTitel = el('h3', 'ek-teil-titel', 'ek-teil-titel');
    teilTitel.textContent = 'Spielstand teilen';
    const teilStatus = el('p', 'ek-teil-status', 'ek-teil-status');
    teilStatus.setAttribute('role', 'status');
    teilStatus.textContent = 'Alles bleibt auf diesem Gerät. Kein Server, kein Netz.';
    const setzeTeilStatus = (text: string, ok: boolean | null = null): void => {
      teilStatus.textContent = text;
      teilStatus.classList.toggle('is-ok', ok === true);
      teilStatus.classList.toggle('is-error', ok === false);
    };

    const codeKopierenBtn = el('button', 'ek-sheet-btn', 'ek-teil-code-kopieren');
    codeKopierenBtn.type = 'button';
    codeKopierenBtn.textContent = 'Spielstand als Code kopieren';
    const codeFeld = el('textarea', 'ek-teil-feld', 'ek-teil-code-feld');
    codeFeld.rows = 2;
    codeFeld.placeholder = 'Code hier einfügen (beginnt mit EK1-)';
    codeFeld.setAttribute('aria-label', 'Spielstand-Code');
    codeFeld.spellcheck = false;
    codeFeld.autocomplete = 'off';
    codeFeld.addEventListener('input', () => feldHoeheAnpassen(codeFeld));
    codeKopierenBtn.addEventListener('click', async () => {
      if (!state) return;
      const code = erstelleTeilCode(spielstandAlsDatei(state, HUMAN_PLAYER_ID, new Date(), verlauf, tutorial));
      codeFeld.value = code;
      feldHoeheAnpassen(codeFeld);
      const kopiert = await kopiereText(code, codeFeld);
      if (kopiert) setzeTeilStatus(`Code kopiert (${code.length} Zeichen). Füge ihn auf dem anderen Gerät ein.`, true);
      else setzeTeilStatus(`Kopieren war nicht erlaubt. Der Code steht im Textfeld (${code.length} Zeichen): markiere ihn und kopiere ihn von Hand.`, false);
    });
    const codeEinfuegenBtn = el('button', 'ek-sheet-btn ek-sheet-btn--primary', 'ek-teil-code-einfuegen');
    codeEinfuegenBtn.type = 'button';
    codeEinfuegenBtn.textContent = 'Code einfuegen';
    codeEinfuegenBtn.addEventListener('click', () => {
      const ergebnis = leseSpielstandAusCode(codeFeld.value, HUMAN_PLAYER_ID);
      if (ergebnis.status !== 'ok') {
        const meldung = ergebnis.status === 'invalid' ? ergebnis.reason : 'Es wurde kein Code eingegeben.';
        setzeTeilStatus(meldung, false);
        zeigeToast(meldung, false);
        return;
      }
      spielstandUebernehmen(ergebnis, 'Spielstand aus dem Code geladen.');
    });

    const dateiSpeichernBtn = el('button', 'ek-sheet-btn', 'ek-teil-datei-speichern');
    dateiSpeichernBtn.type = 'button';
    dateiSpeichernBtn.textContent = 'Spielstand speichern (.json)';
    dateiSpeichernBtn.addEventListener('click', () => {
      if (!state) return;
      const jetzt = new Date();
      const inhalt = spielstandAlsDatei(state, HUMAN_PLAYER_ID, jetzt, verlauf, tutorial);
      const name = dateiName(jetzt);
      const url = URL.createObjectURL(new Blob([inhalt], {type: 'application/json'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setzeTeilStatus(`Datei "${name}" gespeichert.`, true);
    });

    const dateiLadenBtn = el('button', 'ek-sheet-btn', 'ek-teil-datei-laden');
    dateiLadenBtn.type = 'button';
    dateiLadenBtn.textContent = 'Spielstand laden (.json)';
    const dateiInput = el('input', 'ek-teil-datei-input', 'ek-teil-datei-input');
    dateiInput.type = 'file';
    dateiInput.accept = '.json,application/json';
    dateiInput.tabIndex = -1;
    dateiInput.setAttribute('aria-hidden', 'true');
    dateiLadenBtn.addEventListener('click', () => dateiInput.click());
    dateiInput.addEventListener('change', async () => {
      const datei = dateiInput.files?.[0];
      dateiInput.value = '';
      if (!datei) return;
      if (datei.size > 5_000_000) {
        setzeTeilStatus('Die Datei ist zu groß für einen Spielstand.', false);
        return;
      }
      let text: string;
      try {
        text = await datei.text();
      } catch {
        setzeTeilStatus('Die Datei konnte nicht gelesen werden.', false);
        return;
      }
      const ergebnis = leseSpielstandDatei(text, HUMAN_PLAYER_ID);
      if (ergebnis.status !== 'ok') {
        const meldung = ergebnis.status === 'invalid' ? ergebnis.reason : 'Die Datei enthält keinen Spielstand.';
        setzeTeilStatus(meldung, false);
        zeigeToast(meldung, false);
        return;
      }
      spielstandUebernehmen(ergebnis, 'Spielstand aus der Datei geladen.');
    });

    const neuBtn = el('button', 'ek-sheet-btn ek-teil-neu', 'ek-teil-neu');
    neuBtn.type = 'button';
    neuBtn.textContent = 'Neues Spiel';
    const neuFrage = el('div', 'ek-teil-frage', 'ek-teil-neu-frage');
    neuFrage.hidden = true;
    const neuFrageText = el('p', 'ek-teil-frage-text');
    neuFrageText.textContent = 'Wirklich neu starten? Dein Spielstand auf diesem Gerät wird gelöscht. Danach wählst du ein Land.';
    const neuAktionen = el('div', 'ek-teil-frage-actions');
    const neuJa = el('button', 'ek-sheet-btn ek-teil-neu', 'ek-teil-neu-ja');
    neuJa.type = 'button';
    neuJa.textContent = 'Ja, neu starten';
    const neuNein = el('button', 'ek-sheet-btn', 'ek-teil-neu-nein');
    neuNein.type = 'button';
    neuNein.textContent = 'Abbrechen';
    neuBtn.addEventListener('click', () => {
      neuBtn.hidden = true;
      neuFrage.hidden = false;
      neuNein.focus();
    });
    neuNein.addEventListener('click', () => {
      neuFrage.hidden = true;
      neuBtn.hidden = false;
      neuBtn.focus();
    });
    neuJa.addEventListener('click', () => setzeAllesZurueck());
    neuAktionen.append(neuJa, neuNein);
    neuFrage.append(neuFrageText, neuAktionen);

    teilBlock.append(teilTitel, codeKopierenBtn, codeFeld, codeEinfuegenBtn, dateiSpeichernBtn, dateiLadenBtn, dateiInput, teilStatus, neuBtn, neuFrage);
    const version = el('p', 'ek-sheet-note');
    version.textContent = `Europa-Krone · Version ${EUROPA_VERSION}`;
    mehrBody.append(tonSection, grafikSection, zeile, hinweis, teilBlock, tutorialZeile, startBtn, version);
  } else if (art === 'chat') {
    mehrTitle.textContent = 'Chat';
    const gameState = state;
    const verlauf = gameState
      ? erstelleVerlauf(gameState.events, humanNationId, {nurWichtig: false, anzahl: MELDUNGEN_VERLAUF_ANZAHL})
      : [];
    if (verlauf.length === 0) {
      const leer = el('p', 'ek-sheet-note');
      leer.textContent = 'Noch keine Meldungen im Spiel.';
      mehrBody.appendChild(leer);
    } else {
      const liste = el('div', 'ek-meldungen-liste ek-meldungen-liste--chat', 'ek-meldungen-chat');
      for (const eintrag of [...verlauf].reverse()) {
        const stimmungKlasse = eintrag.stimmung === 'gut' ? ' ek-meldung--gut' : eintrag.stimmung === 'schlecht' ? ' ek-meldung--schlecht' : '';
        const row = el('div', `ek-meldung ek-meldung--${eintrag.stufe}${eintrag.verlust ? ' ek-meldung--verlust' : ''}${stimmungKlasse}`);
        if (eintrag.verlust) row.dataset.verlust = 'true';
        if (eintrag.stimmung) row.dataset.stimmung = eintrag.stimmung;
        const tag = el('span', 'ek-meldung-tag');
        tag.textContent = verlaufTagText(eintrag);
        const text = el('span', 'ek-meldung-text');
        text.textContent = eintrag.text;
        row.append(tag, text);
        liste.appendChild(row);
      }
      mehrBody.appendChild(liste);
    }
    const hinweis = el('p', 'ek-sheet-note ek-sheet-note--wichtig');
    hinweis.textContent = 'Im Einzelspieler ist das der Spielbericht. Mit Freunden schreibst du im Raum.';
    mehrBody.appendChild(hinweis);
  } else {
    mehrTitle.textContent = 'Rangliste';
    const gameState = state;
    if (!gameState) {
      const leer = el('p', 'ek-sheet-note');
      leer.textContent = 'Keine Rangliste vorhanden.';
      mehrBody.appendChild(leer);
    } else {
      const zeilen = Object.values(gameState.nations)
        .filter((n) => n.active)
        .map((n) => {
          let staedte = 0;
          for (const city of Object.values(gameState.cities)) if (city.ownerId === n.id) staedte += 1;
          return {id: n.id, name: n.name, staedte, macht: n.politicalPower};
        })
        .sort((a, b) => b.staedte - a.staedte || b.macht - a.macht);
      zeilen.slice(0, 12).forEach((eintrag, index) => {
        const p = el('p', 'ek-sheet-note', `ek-rank-${index + 1}`);
        p.textContent = `${index + 1}. ${eintrag.name}${eintrag.id === humanNationId ? ' (Du)' : ''} · ${eintrag.staedte} Städte · Macht ${formatNumber(eintrag.macht)}`;
        mehrBody.appendChild(p);
      });
    }
  }
  mehrBody.scrollTop = scroll;
}

/** Kleines Auswahlfeld im Geheimdienst-Panel (mindestens 46 px hoch). */
function geheimSelect(
  parent: HTMLElement,
  label: string,
  testId: string,
  options: {value: string; text: string}[],
  value: string | null,
  onChange: (value: string) => void,
): void {
  if (options.length === 0) return;
  const wrap = el('label', 'ek-geheim-feld');
  const titel = el('span', 'ek-geheim-label');
  titel.textContent = label;
  const select = el('select', 'ek-geheim-select', testId);
  for (const option of options) {
    const o = el('option');
    o.value = option.value;
    o.textContent = option.text;
    if (option.value === value) o.selected = true;
    select.appendChild(o);
  }
  select.addEventListener('change', () => {
    onChange(select.value);
    geheimMeldung = null;
    renderOverlay();
  });
  wrap.append(titel, select);
  parent.appendChild(wrap);
}

/** Panel "Geheimdienst": Aktion wählen, Ziel wählen, starten; laufende Aufträge und Berichte. */
function renderGeheimdienst(): void {
  geheimdienstBody.replaceChildren();
  const gameState = state;
  const nation = playerNation();
  if (!gameState || !nation || !humanNationId) return;
  const ruf = rufVon(gameState, nation.id);
  const kopf = el('p', 'ek-sheet-note', 'ek-geheim-kopf');
  kopf.textContent = `Geld: ${formatNumber(Math.floor(nation.money))} · Politik-Macht: ${formatNumber(Math.floor(nation.politicalPower))} · Ruf: ${ruf === null ? '–' : `${ruf}/100`}`;
  geheimdienstBody.appendChild(kopf);

  const aktionen = el('div', 'ek-geheim-aktionen', 'ek-geheim-aktionen');
  for (const aktion of GEHEIMDIENST_AKTIONEN) {
    const btn = el('button', `ek-sheet-btn ek-geheim-aktion${aktion === geheimAktion ? ' is-active' : ''}`.trim(), `ek-geheim-aktion-${aktion}`);
    btn.type = 'button';
    btn.textContent = AKTION_NAME[aktion];
    btn.setAttribute('aria-pressed', aktion === geheimAktion ? 'true' : 'false');
    btn.addEventListener('click', () => {
      geheimAktion = aktion;
      geheimMeldung = null;
      renderOverlay();
    });
    aktionen.appendChild(btn);
  }
  geheimdienstBody.appendChild(aktionen);

  const beschreibung = el('p', 'ek-sheet-note');
  beschreibung.textContent = AKTION_BESCHREIBUNG[geheimAktion];
  geheimdienstBody.appendChild(beschreibung);

  const laender = fremdeLaender(gameState, nation.id);
  if (!geheimLandId || !laender.some((land) => land.id === geheimLandId)) {
    geheimLandId = laender[0]?.id ?? null;
    geheimStadtId = null;
  }
  const landOptionen = laender.map((land) => ({value: land.id, text: land.name}));
  const zielOptionen = geheimLandId ? staedteVonLand(gameState, geheimLandId).map((c) => ({value: c.id, text: c.name})) : [];
  if (!geheimStadtId || !zielOptionen.some((option) => option.value === geheimStadtId)) {
    geheimStadtId = zielOptionen[0]?.value ?? null;
  }

  const felder = el('div', 'ek-geheim-felder');
  if (geheimAktion === 'aufhetzen') {
    geheimSelect(felder, 'Land A', 'ek-geheim-land', landOptionen, geheimLandId, (value) => {
      geheimLandId = value;
    });
    const bOptionen = laender.filter((land) => land.id !== geheimLandId).map((land) => ({value: land.id, text: land.name}));
    if (!geheimLandB || !bOptionen.some((option) => option.value === geheimLandB)) {
      geheimLandB = bOptionen[0]?.value ?? null;
    }
    geheimSelect(felder, 'Land B', 'ek-geheim-land-b', bOptionen, geheimLandB, (value) => {
      geheimLandB = value;
    });
  } else {
    geheimSelect(felder, 'Ziel-Land', 'ek-geheim-land', landOptionen, geheimLandId, (value) => {
      geheimLandId = value;
      geheimStadtId = null;
    });
    geheimSelect(felder, 'Ziel-Stadt', 'ek-geheim-stadt', zielOptionen, geheimStadtId, (value) => {
      geheimStadtId = value;
    });
    if (geheimAktion === 'sabotage') {
      geheimSelect(
        felder,
        'Was sabotieren?',
        'ek-geheim-sabotage',
        [
          {value: 'verteidigung', text: 'Verteidigung senken'},
          {value: 'betrieb', text: 'Betrieb zerstören (Stufe -1)'},
        ],
        geheimSabotage,
        (value) => {
          geheimSabotage = value === 'betrieb' ? 'betrieb' : 'verteidigung';
        },
      );
    }
  }
  geheimdienstBody.appendChild(felder);

  const ziel: GeheimdienstZiel = {
    nationId: geheimLandId ?? '',
    ...(geheimAktion === 'aufhetzen' ? {nationB: geheimLandB ?? undefined} : {cityId: geheimStadtId ?? undefined}),
    ...(geheimAktion === 'sabotage' ? {sabotageZiel: geheimSabotage} : {}),
  };
  const moeglichkeit = geheimdienstMoeglichkeit(gameState, nation.id, geheimAktion, ziel);
  const kosten = el('p', 'ek-sheet-note', 'ek-geheim-kosten');
  kosten.textContent = `Kosten: ${moeglichkeit.kostenGeld} Geld · ${moeglichkeit.kostenMacht} Macht · Ergebnis nach ${moeglichkeit.tage} ${moeglichkeit.tage === 1 ? 'Tag' : 'Tagen'}`;
  geheimdienstBody.appendChild(kosten);

  const startBtn = el('button', 'ek-sheet-btn ek-sheet-btn--primary', 'ek-geheim-start');
  startBtn.type = 'button';
  startBtn.textContent = `${AKTION_NAME[geheimAktion]} starten`;
  startBtn.disabled = !moeglichkeit.enabled;
  if (moeglichkeit.reason) startBtn.title = moeglichkeit.reason;
  startBtn.addEventListener('click', () => {
    const ergebnis = starteGeheimdienstAktion(gameState, nation.id, geheimAktion, ziel);
    if (ergebnis.ok) {
      geheimMeldung = {text: `${AKTION_NAME[geheimAktion]} gestartet. Ergebnis in ${moeglichkeit.tage} ${moeglichkeit.tage === 1 ? 'Tag' : 'Tagen'}.`, ok: true};
      persistState();
      updateHud();
    } else {
      geheimMeldung = {text: ergebnis.reason ?? 'Das geht gerade nicht.', ok: false};
    }
    renderOverlay();
    renderPanel();
  });
  geheimdienstBody.appendChild(startBtn);
  if (!moeglichkeit.enabled && moeglichkeit.reason) {
    const grund = el('p', 'ek-sheet-reason', 'ek-geheim-grund');
    grund.textContent = moeglichkeit.reason;
    geheimdienstBody.appendChild(grund);
  }
  if (geheimMeldung) {
    const meldung = el('p', `ek-sheet-note ${geheimMeldung.ok ? 'ek-sheet-note--wichtig' : 'ek-sheet-reason'}`, 'ek-geheim-meldung');
    meldung.setAttribute('role', 'status');
    meldung.textContent = geheimMeldung.text;
    geheimdienstBody.appendChild(meldung);
  }

  const gd = geheimdienstLesen(gameState);
  const auftraege = gd.auftraege.filter((auftrag) => auftrag.nationId === nation.id);
  const auftragTitel = el('p', 'ek-geheim-abschnitt', 'ek-geheim-auftraege-titel');
  auftragTitel.textContent = `Laufende Aufträge (${auftraege.length})`;
  geheimdienstBody.appendChild(auftragTitel);
  if (auftraege.length === 0) {
    const leer = el('p', 'ek-sheet-note');
    leer.textContent = 'Kein Auftrag läuft.';
    geheimdienstBody.appendChild(leer);
  } else {
    for (const auftrag of auftraege) {
      const eintrag = el('p', 'ek-geheim-eintrag', `ek-geheim-auftrag-${auftrag.id}`);
      const zielName = auftrag.aktion === 'aufhetzen'
        ? `${gameState.nations[auftrag.zielNationId]?.name ?? auftrag.zielNationId} und ${auftrag.zielNationB ? gameState.nations[auftrag.zielNationB]?.name ?? auftrag.zielNationB : '?'}`
        : gameState.cities[auftrag.zielStadtId ?? '']?.name ?? gameState.nations[auftrag.zielNationId]?.name ?? auftrag.zielNationId;
      eintrag.textContent = `${AKTION_NAME[auftrag.aktion]} → ${zielName} (noch ${auftrag.ticksLeft} ${auftrag.ticksLeft === 1 ? 'Tag' : 'Tage'})`;
      geheimdienstBody.appendChild(eintrag);
    }
  }

  const berichte = gd.berichte.filter((bericht) => bericht.nationId === nation.id && bericht.bisTick >= gameState.tick);
  const berichtTitel = el('p', 'ek-geheim-abschnitt', 'ek-geheim-berichte-titel');
  berichtTitel.textContent = `Aufklärungsberichte (${berichte.length})`;
  geheimdienstBody.appendChild(berichtTitel);
  if (berichte.length === 0) {
    const leer = el('p', 'ek-sheet-note');
    leer.textContent = 'Noch keine Berichte. Mit Ausspähen siehst du Truppen und Verteidigung einer fremden Stadt.';
    geheimdienstBody.appendChild(leer);
  } else {
    for (const bericht of berichte) {
      const eintrag = el('p', 'ek-geheim-eintrag', `ek-geheim-bericht-${bericht.stadtId}`);
      const tage = bericht.bisTick - gameState.tick + 1;
      eintrag.textContent = `${bericht.stadtName} (${bericht.besitzerName}): Truppen ${describeUnits(bericht.truppen)} · Verteidigung ${bericht.verteidigung} · noch ${tage} ${tage === 1 ? 'Tag' : 'Tage'} sichtbar`;
      geheimdienstBody.appendChild(eintrag);
    }
  }
}

/** Knopf im Panel mit Machbarkeit; wenn gesperrt, steht der Grund darunter. */
function sheetAction(
  parent: HTMLElement,
  label: string,
  testId: string,
  moeglichkeit: AktionMoeglichkeit,
  primary: boolean,
  onClick: () => void,
): void {
  const btn = el('button', `ek-sheet-btn${primary ? ' ek-sheet-btn--primary' : ''}`, testId);
  btn.type = 'button';
  btn.textContent = label;
  btn.disabled = !moeglichkeit.enabled;
  if (moeglichkeit.reason) btn.title = moeglichkeit.reason;
  btn.addEventListener('click', onClick);
  parent.appendChild(btn);
  if (!moeglichkeit.enabled && moeglichkeit.reason) {
    const reason = el('p', 'ek-sheet-reason', `${testId}-reason`);
    reason.textContent = moeglichkeit.reason;
    parent.appendChild(reason);
  }
}

function renderDiplomatie(): void {
  diplomacyBody.replaceChildren();
  const gameState = state;
  const nation = playerNation();
  if (!gameState || !nation || !humanNationId) return;
  if (diplomatieZielId) {
    renderDiplomatieDetail(gameState, nation, diplomatieZielId);
  } else {
    renderDiplomatieListe(gameState, nation);
  }
  tutorialPfeilAktualisieren();
}

/** v7.8: Statuswort fuer die Liste (Frieden mit Waffenruhe, sonst neutral). */
function diploStatusLabel(status: 'peace' | 'pact' | 'allied' | 'war', waffenruheBisTick = 0, ausgeschieden = false): string {
  if (ausgeschieden) return 'Aus';
  if (status === 'peace') return waffenruheBisTick > 0 ? 'Frieden' : 'neutral';
  return statusName(status);
}

function renderDiplomatieListe(gameState: GameState, nation: NationState): void {
  const ruf = el('p', 'ek-sheet-note ek-diplo-ruf', 'ek-diplo-ruf');
  ruf.textContent = rufText(nation.reputation);
  diplomacyBody.appendChild(ruf);
  const kopf = el('p', 'ek-sheet-note', 'ek-diplo-hint');
  kopf.textContent = `Politik-Macht: ${formatNumber(nation.politicalPower)}. Wähle ein Land für Krieg, Frieden, Bündnis, Pakt oder Handelsabkommen.`;
  diplomacyBody.appendChild(kopf);
  if (!humanNationId) return;
  for (const eintrag of diplomatieListe(gameState, humanNationId)) {
    const row = el('button', 'ek-diplo-row', `ek-diplo-${eintrag.landId}`);
    row.type = 'button';
    row.disabled = eintrag.ausgeschieden;
    const dot = el('span', 'ek-diplo-dot');
    dot.style.background = nationColors[eintrag.landId] ?? eintrag.color;
    const text = el('span', 'ek-diplo-text');
    const name = el('strong', 'ek-diplo-name');
    name.textContent = eintrag.name;
    const meta = el('span', 'ek-diplo-meta');
    const kiText = kiStufeText(kiAnzeigen[eintrag.landId]);
    const statusLabel = diploStatusLabel(eintrag.status, eintrag.waffenruheBisTick, eintrag.ausgeschieden);
    meta.textContent = eintrag.ausgeschieden
      ? 'Ausgeschieden'
      : `${statusLabel} · Vertrauen ${eintrag.trust}${eintrag.waffenruheBisTick > 0 ? ` · Waffenruhe noch ${Math.max(0, eintrag.waffenruheBisTick - gameState.tick)} Tage` : ''}${kiText ? ` · ${kiText}` : ''}`;
    text.append(name, meta);
    const kiZeichen = echteKiZeichen(eintrag.landId, gameState.tick);
    if (kiZeichen) text.appendChild(kiZeichen);
    const badge = el('span', `ek-status ek-status--${eintrag.status}`, `ek-diplo-status-${eintrag.landId}`);
    badge.textContent = statusLabel;
    row.append(dot, text, badge);
    row.addEventListener('click', () => {
      diplomatieZielId = eintrag.landId;
      renderDiplomatie();
      diplomacyBody.scrollTop = 0;
    });
    diplomacyBody.appendChild(row);
  }
}

function renderDiplomatieDetail(gameState: GameState, nation: NationState, zielId: string): void {
  if (!humanNationId) return;
  const eigeneNationId: string = humanNationId;
  const info = diplomatieFuerLand(gameState, eigeneNationId, zielId);
  const ruf = el('p', 'ek-sheet-note ek-diplo-ruf', 'ek-diplo-detail-ruf');
  ruf.textContent = rufText(nation.reputation);
  diplomacyBody.appendChild(ruf);

  const back = el('button', 'ek-sheet-btn ek-sheet-btn--ghost', 'ek-diplo-back');
  back.type = 'button';
  back.textContent = '← Alle Länder';
  back.addEventListener('click', () => {
    diplomatieZielId = null;
    renderDiplomatie();
    diplomacyBody.scrollTop = 0;
  });
  diplomacyBody.appendChild(back);

  const head = el('div', 'ek-diplo-detail-head');
  const dot = el('span', 'ek-diplo-dot');
  dot.style.background = nationColors[zielId] ?? info.color;
  const headText = el('div', 'ek-diplo-text');
  const name = el('h3', 'ek-diplo-detail-name', 'ek-diplo-detail-name');
  name.textContent = info.name;
  const meta = el('p', 'ek-sheet-note', 'ek-diplo-detail-meta');
  const kiText = kiStufeText(kiAnzeigen[zielId]);
  const detailStatus = diploStatusLabel(info.status, info.waffenruheBisTick, info.ausgeschieden);
  meta.textContent = info.ausgeschieden
    ? 'Ausgeschieden'
    : `${detailStatus} · Vertrauen ${info.trust}${kiText ? ` · ${kiText}` : ''}`;
  headText.append(name, meta);
  const kiZeichen = echteKiZeichen(zielId, gameState.tick);
  if (kiZeichen) headText.appendChild(kiZeichen);
  const badge = el('span', `ek-status ek-status--${info.status}`, 'ek-diplo-detail-status');
  badge.textContent = detailStatus;
  head.append(dot, headText, badge);
  diplomacyBody.appendChild(head);
  if (info.waffenruheBisTick > 0) {
    const rest = Math.max(0, info.waffenruheBisTick - gameState.tick);
    const truce = el('p', 'ek-sheet-note ek-sheet-note--wichtig', 'ek-diplo-truce');
    truce.textContent = `Waffenruhe mit ${info.name}: kein Angriff und keine Kriegserklärung, noch ${rest} ${rest === 1 ? 'Tag' : 'Tage'} (bis Tag ${info.waffenruheBisTick + 1}).`;
    diplomacyBody.appendChild(truce);
  }

  // Krieg
  const kriegTitel = el('p', 'ek-panel-section-title');
  kriegTitel.textContent = 'Krieg';
  diplomacyBody.appendChild(kriegTitel);
  sheetAction(diplomacyBody, 'Krieg erklären (30 Macht)', 'ek-diplo-declare-war', info.krieg, false, () =>
    doCommand(kriegBefehl(zielId), `Krieg gegen ${info.name} erklärt.`),
  );

  // Frieden
  const friedenTitel = el('p', 'ek-panel-section-title');
  friedenTitel.textContent = 'Frieden';
  diplomacyBody.appendChild(friedenTitel);
  if (info.frieden.eingehendesAngebot) {
    const angebot = info.frieden.eingehendesAngebot;
    const note = el('p', 'ek-sheet-note ek-sheet-note--wichtig', 'ek-diplo-peace-incoming');
    const betrag = reparationsBetrag(gameState, zielId, angebot.reparationsPct);
    note.textContent = `${info.name} bietet Frieden an: ${angebot.reparationsPct} % Reparationen (${formatNumber(betrag)} Geld von ${info.name}).`;
    diplomacyBody.appendChild(note);
    const antwort = el('div', 'ek-btn-reihe');
    sheetAction(antwort, 'Frieden annehmen', 'ek-diplo-peace-accept', info.frieden.annehmen, true, () =>
      doCommand(friedenAntwortBefehl(zielId, true), `Frieden mit ${info.name} geschlossen.`),
    );
    sheetAction(antwort, 'Ablehnen', 'ek-diplo-peace-reject', info.frieden.ablehnen, false, () =>
      doCommand(friedenAntwortBefehl(zielId, false), `Friedensangebot von ${info.name} abgelehnt.`),
    );
    diplomacyBody.appendChild(antwort);
  }
  if (info.frieden.eigenesAngebot) {
    const eigen = el('p', 'ek-sheet-note', 'ek-diplo-peace-outgoing');
    eigen.textContent = `Dein Friedensangebot läuft: ${info.frieden.eigenesAngebot.reparationsPct} % Reparationen (bis Tick ${info.frieden.eigenesAngebot.expiresTick}).`;
    diplomacyBody.appendChild(eigen);
  }
  if (info.frieden.keinFriedenBisTick > 0) {
    const sperre = el('p', 'ek-sheet-note ek-sheet-note--wichtig', 'ek-diplo-peace-blocked');
    const rest = Math.max(0, info.frieden.keinFriedenBisTick - gameState.tick);
    sperre.textContent = `Nach dem Bündnisbruch: kein Friedensangebot möglich, noch ${rest} ${rest === 1 ? 'Tag' : 'Tage'}.`;
    diplomacyBody.appendChild(sperre);
  }

  const reglerWrap = el('div', 'ek-regler-wrap');
  const pctStart = Math.max(0, Math.min(MAX_REPARATIONS_PCT, Math.round(friedensRegler[zielId] ?? 0)));
  const reglerLabel = el('label', 'ek-regler-label');
  reglerLabel.setAttribute('for', 'ek-frieden-regler');
  reglerLabel.textContent = `Reparationen: ${pctStart} % (${formatNumber(reparationsBetrag(gameState, eigeneNationId, pctStart))} Geld)`;
  const regler = el('input', 'ek-regler', 'ek-diplo-reparations');
  regler.type = 'range';
  regler.id = 'ek-frieden-regler';
  regler.min = '0';
  regler.max = String(MAX_REPARATIONS_PCT);
  regler.step = '1';
  regler.value = String(pctStart);
  regler.disabled = !info.frieden.imKrieg;
  regler.setAttribute('aria-label', 'Reparationen in Prozent');
  reglerWrap.append(reglerLabel, regler);
  diplomacyBody.appendChild(reglerWrap);

  const angebotBtn = el('button', 'ek-sheet-btn', 'ek-diplo-peace-offer');
  angebotBtn.type = 'button';
  angebotBtn.textContent = `Frieden anbieten (${pctStart} %, 10 Macht)`;
  const angebotGrund = el('p', 'ek-sheet-reason', 'ek-diplo-peace-offer-reason');
  const syncAngebot = (): void => {
    const pct = Math.max(0, Math.min(MAX_REPARATIONS_PCT, Number(regler.value) || 0));
    friedensRegler[zielId] = pct;
    reglerLabel.textContent = `Reparationen: ${pct} % (${formatNumber(reparationsBetrag(gameState, eigeneNationId, pct))} Geld)`;
    angebotBtn.textContent = `Frieden anbieten (${pct} %, 10 Macht)`;
    const moeglich = friedenMoeglichkeit(gameState, eigeneNationId, zielId, pct);
    angebotBtn.disabled = !moeglich.enabled;
    angebotBtn.title = moeglich.reason ?? '';
    angebotGrund.textContent = moeglich.enabled ? '' : moeglich.reason ?? '';
    angebotGrund.hidden = moeglich.enabled;
  };
  regler.addEventListener('input', syncAngebot);
  angebotBtn.addEventListener('click', () => {
    const pct = friedensRegler[zielId] ?? 0;
    const moeglich = friedenMoeglichkeit(gameState, eigeneNationId, zielId, pct);
    if (!moeglich.enabled) return;
    doCommand(friedensBefehl(zielId, pct), `Frieden angeboten: ${pct} % Reparationen.`);
  });
  diplomacyBody.append(angebotBtn, angebotGrund);
  syncAngebot();

  // Nichtangriffspakt
  const paktTitel = el('p', 'ek-panel-section-title');
  paktTitel.textContent = 'Nichtangriffspakt';
  diplomacyBody.appendChild(paktTitel);
  if (info.pakt.aktiv) {
    const aktiv = el('p', 'ek-sheet-note ek-sheet-note--wichtig', 'ek-diplo-pact-active');
    const rest = info.pakt.aktivBisTick !== null ? Math.max(0, info.pakt.aktivBisTick - gameState.tick) : 0;
    aktiv.textContent = `Nichtangriffspakt aktiv${info.pakt.aktivBisTick !== null ? ` (noch ${rest} ${rest === 1 ? 'Tag' : 'Tage'})` : ''}: kein Krieg zwischen euch.`;
    diplomacyBody.appendChild(aktiv);
  }
  if (info.pakt.angebotVomGegenueber) {
    const antwort = el('div', 'ek-btn-reihe');
    sheetAction(antwort, 'Pakt annehmen', 'ek-diplo-pact-accept', info.pakt.annehmen, true, () =>
      doCommand(paktAntwortBefehl(zielId, true), `Nichtangriffspakt mit ${info.name} geschlossen.`),
    );
    sheetAction(antwort, 'Pakt ablehnen', 'ek-diplo-pact-reject', info.pakt.ablehnen, false, () =>
      doCommand(paktAntwortBefehl(zielId, false), `Paktangebot von ${info.name} abgelehnt.`),
    );
    diplomacyBody.appendChild(antwort);
  }
  if (info.pakt.angebotVonMir && info.pakt.angebotLaeuftBisTick !== null) {
    const eigen = el('p', 'ek-sheet-note', 'ek-diplo-pact-outgoing');
    eigen.textContent = `Dein Paktangebot läuft bis Tick ${info.pakt.angebotLaeuftBisTick}.`;
    diplomacyBody.appendChild(eigen);
  }
  sheetAction(diplomacyBody, 'Nichtangriffspakt anbieten (10 Macht)', 'ek-diplo-pact-offer', info.pakt, false, () =>
    doCommand(paktBefehl(zielId), `Nichtangriffspakt mit ${info.name} angeboten.`),
  );
  if (info.pakt.aktiv) {
    sheetAction(diplomacyBody, 'Pakt brechen (25 Macht)', 'ek-diplo-pact-break', info.pakt.brechen, false, () =>
      doCommand(paktBruchBefehl(zielId), `Nichtangriffspakt mit ${info.name} gebrochen.`),
    );
  }

  // Bündnis
  const buendnisTitel = el('p', 'ek-panel-section-title');
  buendnisTitel.textContent = 'Bündnis';
  diplomacyBody.appendChild(buendnisTitel);
  if (info.buendnis.angebotVomGegenueber) {
    const antwort = el('div', 'ek-btn-reihe');
    sheetAction(antwort, 'Bündnis annehmen', 'ek-diplo-alliance-accept', info.buendnis.annehmen, true, () =>
      doCommand(buendnisAntwortBefehl(zielId, true), `Bündnis mit ${info.name} geschlossen.`),
    );
    sheetAction(antwort, 'Bündnis ablehnen', 'ek-diplo-alliance-reject', info.buendnis.ablehnen, false, () =>
      doCommand(buendnisAntwortBefehl(zielId, false), `Bündnisangebot von ${info.name} abgelehnt.`),
    );
    diplomacyBody.appendChild(antwort);
  }
  if (info.buendnis.angebotVonMir && info.buendnis.angebotLaeuftBisTick !== null) {
    const eigen = el('p', 'ek-sheet-note', 'ek-diplo-alliance-outgoing');
    eigen.textContent = `Dein Bündnisangebot läuft bis Tick ${info.buendnis.angebotLaeuftBisTick}.`;
    diplomacyBody.appendChild(eigen);
  }
  sheetAction(diplomacyBody, 'Bündnis anbieten (15 Macht)', 'ek-diplo-alliance-offer', info.buendnis, false, () =>
    doCommand(buendnisBefehl(zielId), `Bündnis mit ${info.name} angeboten.`),
  );
  if (info.status === 'allied') {
    const aktiv = el('p', 'ek-sheet-note ek-sheet-note--wichtig', 'ek-diplo-alliance-active');
    aktiv.textContent = `Bündnis aktiv: ${info.name} greift dich nicht an und greift im Krieg deine Feinde mit an. Kündigen beendet das Bündnis sofort.`;
    diplomacyBody.appendChild(aktiv);
    if (info.buendnis.hilftBisTick > 0) {
      const hilft = el('p', 'ek-sheet-note ek-sheet-note--wichtig', 'ek-diplo-help-active');
      hilft.textContent = `${info.name} hilft im Krieg (bis Tick ${info.buendnis.hilftBisTick}).`;
      diplomacyBody.appendChild(hilft);
    }
    sheetAction(diplomacyBody, `Um Hilfe bitten (${PP_COST_ASK_HELP} Macht)`, 'ek-diplo-ask-help', info.buendnis.hilfe, true, () =>
      doCommand(hilfeBefehl(zielId), `${info.name} um Hilfe gebeten.`),
    );
    sheetAction(diplomacyBody, 'Bündnis kündigen (50 Macht)', 'ek-diplo-alliance-break', info.buendnis.bricht, false, () =>
      doCommand(buendnisBruchBefehl(zielId), `Bündnis mit ${info.name} gekündigt.`),
    );
  }

  // v7.8: Handelsabkommen
  const handelTitel = el('p', 'ek-panel-section-title');
  handelTitel.textContent = 'Handelsabkommen';
  diplomacyBody.appendChild(handelTitel);
  if (info.handel.aktiv && info.handel.laeuftBisTick !== null) {
    const rest = Math.max(0, info.handel.laeuftBisTick - gameState.tick);
    const aktiv = el('p', 'ek-sheet-note ek-sheet-note--wichtig', 'ek-diplo-trade-active');
    aktiv.textContent = `Handelsabkommen aktiv: +${info.handel.goldProTag} Gold pro Tag auf dein Einkommen, noch ${rest} ${rest === 1 ? 'Tag' : 'Tage'} (bis Tag ${info.handel.laeuftBisTick + 1}). Das Gold kommt jeden Tag automatisch dazu.`;
    diplomacyBody.appendChild(aktiv);
  }
  if (info.handel.angebotVomGegenueber) {
    const antwort = el('div', 'ek-btn-reihe');
          sheetAction(antwort, 'Handel annehmen', 'ek-diplo-trade-accept', info.handel.annehmen, true, () =>
      doCommand(handelAntwortBefehl(zielId, true), `Handelsabkommen mit ${info.name} geschlossen: +${TRADE_SIGNING_GOLD} Gold sofort, +${TRADE_GOLD_PER_DAY} Gold pro Tag für ${TRADE_DURATION_TICKS} Tage.`),
    );
    sheetAction(antwort, 'Handel ablehnen', 'ek-diplo-trade-reject', info.handel.ablehnen, false, () =>
      doCommand(handelAntwortBefehl(zielId, false), `Handelsangebot von ${info.name} abgelehnt.`),
    );
    diplomacyBody.appendChild(antwort);
  }
  if (info.handel.angebotVonMir && info.handel.angebotLaeuftBisTick !== null) {
    const eigen = el('p', 'ek-sheet-note', 'ek-diplo-trade-outgoing');
    eigen.textContent = `Dein Handelsangebot läuft bis Tag ${info.handel.angebotLaeuftBisTick + 1}.`;
    diplomacyBody.appendChild(eigen);
  }
  sheetAction(diplomacyBody, `Handelsabkommen anbieten (+${TRADE_SIGNING_GOLD} Gold sofort, +${info.handel.goldProTag} Gold/Tag für ${TRADE_DURATION_TICKS} Tage)`, 'ek-diplo-trade-offer', info.handel, false, () =>
    doCommand(handelsBefehl(zielId), `Handelsabkommen mit ${info.name} angeboten.`),
  );
}

function renderForschung(): void {
  researchBody.replaceChildren();
  const gameState = state;
  const nation = playerNation();
  if (!gameState || !nation) return;
  const lage = forschungsLage(gameState, nation.id);
  const kopf = el('p', 'ek-sheet-note', 'ek-research-hint');
  kopf.textContent = `Geld: ${formatNumber(nation.money)}. Es läuft immer nur eine Forschung.`;
  researchBody.appendChild(kopf);

  if (lage.laufend) {
    const box = el('div', 'ek-tech-card ek-tech-card--aktiv', 'ek-research-current');
    const head = el('div', 'ek-tech-head');
    const name = el('strong', 'ek-tech-name');
    name.textContent = `Läuft: ${lage.laufend.name}`;
    const rest = el('span', 'ek-tech-status', 'ek-research-remaining');
    rest.textContent = `noch ${lage.laufend.ticksLeft} ${lage.laufend.ticksLeft === 1 ? 'Tag' : 'Tage'}`;
    head.append(name, rest);
    const bar = el('div', 'ek-progress');
    const fill = el('div', 'ek-progress-bar');
    fill.style.width = `${lage.laufend.prozent}%`;
    bar.appendChild(fill);
    const desc = el('p', 'ek-tech-desc');
    desc.textContent = `${lage.laufend.beschreibung} · ${lage.laufend.prozent} %`;
    box.append(head, bar, desc);
    researchBody.appendChild(box);
  } else {
    const idle = el('p', 'ek-sheet-note', 'ek-research-idle');
    idle.textContent = 'Keine Forschung aktiv. Starte unten eine Technik.';
    researchBody.appendChild(idle);
  }

  if (lage.erforscht.length > 0) {
    const done = el('p', 'ek-sheet-note', 'ek-research-done');
    done.textContent = `Erforscht: ${lage.erforscht.join(', ')}`;
    researchBody.appendChild(done);
  }

  const liste = el('div', 'ek-tech-liste', 'ek-research-list');
  for (const tech of lage.techniken) {
    const card = el(
      'div',
      `ek-tech-card${tech.erforscht ? ' ek-tech-card--done' : ''}${tech.laeuft ? ' ek-tech-card--aktiv' : ''}`.trim(),
      `ek-tech-${tech.techId}`,
    );
    const head = el('div', 'ek-tech-head');
    const name = el('strong', 'ek-tech-name');
    name.textContent = tech.name;
    const status = el('span', 'ek-tech-status');
    status.textContent = tech.erforscht ? 'Erforscht' : tech.laeuft ? 'Läuft' : `${tech.ticks} Tage`;
    head.append(name, status);
    const desc = el('p', 'ek-tech-desc');
    desc.textContent = tech.description;
    const cost = el('p', 'ek-tech-cost');
    cost.textContent = `${tech.cost} Geld`;
    card.append(head, desc, cost);
    if (!tech.erforscht && !tech.laeuft) {
      const btn = el('button', 'ek-sheet-btn ek-sheet-btn--primary ek-tech-btn', `ek-research-start-${tech.techId}`);
      btn.type = 'button';
      btn.textContent = 'Forschung starten';
      btn.disabled = !tech.enabled;
      if (tech.reason) btn.title = tech.reason;
      btn.addEventListener('click', () => doCommand(forschungsBefehl(tech.techId), `Forschung ${tech.name} gestartet.`));
      card.appendChild(btn);
      if (!tech.enabled && tech.reason) {
        const reason = el('p', 'ek-sheet-reason');
        reason.textContent = tech.reason;
        card.appendChild(reason);
      }
    }
    liste.appendChild(card);
  }
  researchBody.appendChild(liste);
}

// --- Panels: Bau, Armee, Aufgaben --------------------------------------------
function appendFortschritt(parent: HTMLElement, prozent: number): void {
  const bar = el('div', 'ek-progress');
  const fill = el('div', 'ek-progress-bar');
  fill.style.width = `${Math.max(0, Math.min(100, prozent))}%`;
  bar.appendChild(fill);
  parent.appendChild(bar);
}

/** Laufende Baustelle / Rekrutierung einer Stadt mit Restzeit und Balken. */
function appendAuftraege(parent: HTMLElement, auftraege: BauauftragAnzeige[], testIdPrefix: string): void {
  for (const auftrag of auftraege) {
    const box = el('div', 'ek-auftrag', `${testIdPrefix}-${auftrag.unit}`);
    const head = el('div', 'ek-auftrag-head');
    const name = el('span', 'ek-auftrag-name');
    name.textContent = `${auftrag.anzahl}× ${auftrag.name}`;
    const rest = el('span', 'ek-auftrag-rest');
    rest.textContent = `noch ${auftrag.ticksLeft} ${auftrag.ticksLeft === 1 ? 'Tag' : 'Tage'}`;
    head.append(name, rest);
    box.appendChild(head);
    appendFortschritt(box, auftrag.prozent);
    parent.appendChild(box);
  }
}

function renderBau(): void {
  bauBody.replaceChildren();
  const gameState = state;
  const nation = playerNation();
  if (!gameState || !nation || !humanNationId) return;

  const lage = bauLage(gameState, nation.id);
  const kopf = el('p', 'ek-sheet-note', 'ek-bau-hint');
  kopf.textContent = `Geld: ${formatNumber(nation.money)} · Mannstärke: ${formatNumber(nation.manpower)}. Ausbau wirkt sofort, Truppen haben Bauzeit.`;
  bauBody.appendChild(kopf);

  if (lage.staedte.length === 0) {
    const leer = el('p', 'ek-sheet-note ek-sheet-note--wichtig', 'ek-bau-empty');
    leer.textContent = 'Keine eigene Stadt vorhanden. Du kannst gerade nichts bauen.';
    bauBody.appendChild(leer);
    return;
  }

  for (const stadt of lage.staedte) {
    const card = el('div', `ek-panel-card${stadt.upgrade.atMax ? ' ek-panel-card--done' : ''}`, `ek-bau-city-${stadt.cityId}`);
    const head = el('div', 'ek-panel-card-head');
    const name = el('strong', 'ek-panel-card-title');
    name.textContent = stadt.name;
    const badge = el('span', 'ek-panel-card-badge');
    badge.textContent = `Stufe ${stadt.level}${stadt.isCapital ? ' · Hauptstadt' : ''}`;
    head.append(name, badge);
    card.appendChild(head);

    const kosten = el('p', 'ek-build-cost', `ek-bau-cost-${stadt.cityId}`);
    kosten.textContent = stadt.upgrade.atMax
      ? `Ausbaustufe ${stadt.level} ist das Maximum.`
      : `Ausbau auf Stufe ${stadt.level + 1}: ${stadt.upgrade.cost} Geld + ${formatNumber(stadt.upgrade.manpowerCost)} Mann · sofort fertig`;
    card.appendChild(kosten);

    const upgradeBtn = el('button', 'ek-sheet-btn ek-sheet-btn--primary', `ek-bau-upgrade-${stadt.cityId}`);
    upgradeBtn.type = 'button';
    upgradeBtn.textContent = stadt.upgrade.atMax ? 'Maximalstufe erreicht' : 'Stadt ausbauen';
    upgradeBtn.disabled = !stadt.upgrade.enabled;
    if (stadt.upgrade.reason) upgradeBtn.title = stadt.upgrade.reason;
    upgradeBtn.addEventListener('click', () =>
      doCommand({type: 'upgradeCity', cityId: stadt.cityId}, `${stadt.name} ausgebaut.`),
    );
    card.appendChild(upgradeBtn);
    if (!stadt.upgrade.enabled && stadt.upgrade.reason) {
      const grund = el('p', 'ek-build-reason', `ek-bau-upgrade-${stadt.cityId}-reason`);
      grund.textContent = stadt.upgrade.reason;
      card.appendChild(grund);
    }

    const baustelle = el('p', 'ek-panel-section-title');
    baustelle.textContent = stadt.auftraege.length > 0 ? 'Laufende Baustelle' : 'Baustelle';
    card.appendChild(baustelle);
    if (stadt.auftraege.length === 0) {
      const leer = el('p', 'ek-sheet-note', `ek-bau-idle-${stadt.cityId}`);
      leer.textContent = 'Keine laufende Baustelle.';
      card.appendChild(leer);
    } else {
      appendAuftraege(card, stadt.auftraege, `ek-bau-order-${stadt.cityId}`);
    }
    bauBody.appendChild(card);
  }
}

function renderArmee(): void {
  armeeBody.replaceChildren();
  const gameState = state;
  const nation = playerNation();
  if (!gameState || !nation || !humanNationId) return;

  const lage = militaerLage(gameState, nation.id);
  const kopf = el('p', 'ek-sheet-note', 'ek-armee-hint');
  kopf.textContent = `Militär: ${formatNumber(lage.gesamtzahl)} ${lage.gesamtzahl === 1 ? 'Einheit' : 'Einheiten'} · Geld: ${formatNumber(nation.money)} · Mannstärke: ${formatNumber(nation.manpower)}`;
  armeeBody.appendChild(kopf);

  if (panelMessage) {
    const msg = el('p', `ek-sheet-note ${panelMessage.ok ? 'ek-sheet-note--wichtig' : 'ek-sheet-reason'}`, 'ek-militaer-msg');
    msg.setAttribute('role', 'status');
    msg.textContent = panelMessage.text;
    armeeBody.appendChild(msg);
  }

  // v5.16: Technologie-Upgrades (militaerische Forschung, gleiche Regeln wie Forschungs-Panel)
  const techLage = militaerForschungsLage(gameState, nation.id);
  const techTitel = el('h3', 'ek-stats-section-title', 'ek-militaer-tech-titel');
  techTitel.textContent = 'Technologie-Upgrades';
  armeeBody.appendChild(techTitel);
  const techHinweis = el('p', 'ek-sheet-note', 'ek-militaer-tech-hinweis');
  techHinweis.textContent = 'Militärforschung kostet Geld und wirkt dauerhaft im Kampf. Es läuft immer nur eine Forschung.';
  armeeBody.appendChild(techHinweis);
  if (techLage.laufend) {
    const box = el('div', 'ek-auftrag ek-militaer-forschung-laufend', 'ek-militaer-forschung-laufend');
    const head = el('div', 'ek-auftrag-head');
    const name = el('span', 'ek-auftrag-name');
    name.textContent = `Läuft: ${techLage.laufend.name}`;
    const rest = el('span', 'ek-auftrag-rest', 'ek-militaer-forschung-rest');
    rest.textContent = `noch ${techLage.laufend.ticksLeft} ${techLage.laufend.ticksLeft === 1 ? 'Tag' : 'Tage'}`;
    head.append(name, rest);
    box.appendChild(head);
    appendFortschritt(box, techLage.laufend.prozent);
    armeeBody.appendChild(box);
  }
  const techListe = el('div', 'ek-militaer-techs', 'ek-militaer-techs');
  for (const tech of techLage.techniken) {
    const card = el(
      'div',
      `ek-panel-card ek-militaer-tech${tech.erforscht ? ' ek-militaer-tech--fertig' : ''}`.trim(),
      `ek-militaer-tech-${tech.techId}`,
    );
    const head = el('div', 'ek-panel-card-head');
    const name = el('strong', 'ek-panel-card-title');
    name.textContent = tech.name;
    const badge = el('span', 'ek-panel-card-badge', `ek-militaer-tech-status-${tech.techId}`);
    badge.textContent = tech.erforscht ? 'Erforscht' : tech.laeuft ? 'Läuft' : `${tech.ticks} Tage`;
    head.append(name, badge);
    card.appendChild(head);
    const desc = el('p', 'ek-militaer-tech-desc');
    desc.textContent = `${tech.description} · ${tech.cost} Geld`;
    card.appendChild(desc);
    if (!tech.erforscht && !tech.laeuft) {
      const btn = el('button', 'ek-sheet-btn ek-sheet-btn--primary', `ek-militaer-forschung-${tech.techId}`);
      btn.type = 'button';
      btn.textContent = 'Erforschen';
      btn.disabled = !tech.enabled;
      if (tech.reason) btn.title = tech.reason;
      btn.addEventListener('click', () => doCommand(forschungsBefehl(tech.techId), `${tech.name} wird erforscht.`));
      card.appendChild(btn);
      if (!tech.enabled && tech.reason) {
        const grund = el('p', 'ek-sheet-reason');
        grund.textContent = tech.reason;
        card.appendChild(grund);
      }
    }
    techListe.appendChild(card);
  }
  armeeBody.appendChild(techListe);

  // 1. Einheiten: Gesamtzahl, Art und Zahl je Stadt
  const einheitenTitel = el('h3', 'ek-stats-section-title', 'ek-militaer-einheiten-titel');
  einheitenTitel.textContent = `Einheiten (${formatNumber(lage.gesamtzahl)})`;
  armeeBody.appendChild(einheitenTitel);
  const arten = el('div', 'ek-militaer-arten', 'ek-militaer-arten');
  for (const art of lage.arten) {
    const box = el('div', 'ek-militaer-art', `ek-militaer-art-${art.unit}`);
    const name = el('span', 'ek-militaer-art-name');
    name.textContent = art.name;
    const zahl = el('strong', 'ek-militaer-art-count');
    zahl.textContent = formatNumber(art.anzahl);
    box.append(name, zahl);
    arten.appendChild(box);
  }
  armeeBody.appendChild(arten);

  if (lage.staedte.length === 0) {
    const leer = el('p', 'ek-sheet-note ek-sheet-note--wichtig', 'ek-armee-empty');
    leer.textContent = 'Keine eigene Stadt vorhanden. Du kannst keine Truppen bauen.';
    armeeBody.appendChild(leer);
    return;
  }

  const stadtTitel = el('p', 'ek-panel-section-title', 'ek-militaer-staedte-titel');
  stadtTitel.textContent = 'Einheiten je Stadt';
  armeeBody.appendChild(stadtTitel);
  for (const stadt of lage.staedte) {
    const card = el('div', 'ek-panel-card', `ek-militaer-city-${stadt.cityId}`);
    const head = el('div', 'ek-panel-card-head');
    const name = el('strong', 'ek-panel-card-title');
    name.textContent = stadt.name;
    const badge = el('span', 'ek-panel-card-badge', `ek-militaer-total-${stadt.cityId}`);
    badge.textContent = `${formatNumber(stadt.gesamt)} ${stadt.gesamt === 1 ? 'Einheit' : 'Einheiten'}${stadt.isCapital ? ' · Hauptstadt' : ''}`;
    head.append(name, badge);
    card.appendChild(head);
    const liste = el('div', 'ek-army-list', `ek-militaer-units-${stadt.cityId}`);
    for (const einheit of stadt.einheiten) {
      const row = el('span', `ek-army-chip${einheit.anzahl > 0 ? '' : ' ek-militaer-chip--leer'}`.trim(), `ek-militaer-unit-${stadt.cityId}-${einheit.unit}`);
      const typ = el('span', 'ek-army-chip-name');
      typ.textContent = einheit.name;
      const zahl = el('strong', 'ek-army-chip-count');
      zahl.textContent = formatNumber(einheit.anzahl);
      row.append(typ, zahl);
      liste.appendChild(row);
    }
    card.appendChild(liste);
    armeeBody.appendChild(card);
  }

  // v9.0: Truppen aufstellen – klares Fenster mit Art, grosser Menge, +/−, Alle und grossem Knopf.
  const spawnTitel = el('h3', 'ek-stats-section-title', 'ek-militaer-spawn-titel');
  spawnTitel.textContent = 'Truppen aufstellen';
  armeeBody.appendChild(spawnTitel);
  const spawnHinweis = el('p', 'ek-sheet-note', 'ek-militaer-spawn-hinweis');
  spawnHinweis.textContent = 'Art und Menge wählen (große Zahl, +/−, Alle), Stadt prüfen und mit einem Klick auf "Aufstellen" losschicken. Die Truppen entstehen in der Stadt nach der Wartezeit.';
  armeeBody.appendChild(spawnHinweis);
  const spawnGross = el('button', 'ek-sheet-btn ek-sheet-btn--primary ek-spawn-gross-btn', 'ek-militaer-spawn-gross');
  spawnGross.type = 'button';
  spawnGross.textContent = 'Truppen aufstellen (Art + Menge wählen)';
  spawnGross.addEventListener('click', () => oeffneSpawnWahl('infantry'));
  armeeBody.appendChild(spawnGross);
  const spawnGrid = el('div', 'ek-build-grid ek-militaer-spawn-grid', 'ek-militaer-spawn-grid');
  for (const unit of UNIT_TYPES) {
    const def = UNIT_DEFS[unit];
    const kosten = unitCost(nation.technologies, unit);
    const ticks = einsatzTicks(gameState, nation.id, unit);
    const btn = el('button', 'ek-build-btn', `ek-militaer-spawn-${unit}`);
    btn.type = 'button';
    const unitName = el('strong', 'ek-unit-name');
    unitName.textContent = def.name;
    const geld = el('span', 'ek-unit-cost');
    geld.textContent = `${kosten.money} Geld · ${formatNumber(kosten.manpower)} Mann`;
    const zeit = el('span', 'ek-unit-time');
    zeit.textContent = `${ticks} ${ticks === 1 ? 'Tag' : 'Tage'} Wartezeit`;
    btn.append(unitName, geld, zeit);
    btn.addEventListener('click', () => starteWalkSpawnModus(unit));
    spawnGrid.appendChild(btn);
  }
  armeeBody.appendChild(spawnGrid);
  const einsaetze = einsatzLage(gameState, nation.id);
  if (einsaetze.length > 0) {
    const einsatzTitel = el('p', 'ek-panel-section-title', 'ek-militaer-einsaetze-titel');
    einsatzTitel.textContent = `Einsätze (${einsaetze.length})`;
    armeeBody.appendChild(einsatzTitel);
    for (const e of einsaetze) {
      const box = el('div', 'ek-auftrag', `ek-militaer-einsatz-${e.id}`);
      const head = el('div', 'ek-auftrag-head');
      const nm = el('span', 'ek-auftrag-name');
      nm.textContent = `${e.name} → ${e.cityName}`;
      const rest = el('span', 'ek-auftrag-rest', `ek-militaer-einsatz-rest-${e.id}`);
      rest.textContent = `noch ${e.ticksLeft} ${e.ticksLeft === 1 ? 'Tag' : 'Tage'}`;
      head.append(nm, rest);
      box.appendChild(head);
      appendFortschritt(box, e.prozent);
      armeeBody.appendChild(box);
    }
  }

  // v5.16: Auto-Angriff (Regel-KI) je Trupp oder Gruppe
  const autoTitel = el('h3', 'ek-stats-section-title', 'ek-militaer-auto-titel');
  autoTitel.textContent = 'Auto-Angriff';
  armeeBody.appendChild(autoTitel);
  const autoHinweis = el('p', 'ek-sheet-note', 'ek-militaer-auto-hinweis');
  autoHinweis.textContent = 'Eingeschaltet übernimmt eine Regel-KI: Sie bündelt alle Truppen und Gruppen einer Stadt zu einem Angriff mit klarer Übermacht (mindestens 1,3-fach), lässt eine kleine Verteidigung in der Stadt, schiebt nach einem Sieg automatisch den nächsten Angriff nach und marschiert mit Landeinheiten nur über Landwege (nie über See).';
  armeeBody.appendChild(autoHinweis);
  const autoLage = autoAngriffLage(gameState, nation.id);
  const autoByKey = new Map(autoLage.map((a) => [`${a.cityId}|${a.name}`, a]));
  const autoBox = el('div', 'ek-militaer-auto', 'ek-militaer-auto');
  for (const stadt of lage.staedte) {
    const eintraege: {name: string; units: UnitCount; testId: string}[] = [];
    if (stadt.gesamt > 0) {
      eintraege.push({name: 'Trupp', units: {...gameState.cities[stadt.cityId].units}, testId: `${stadt.cityId}-trupp`});
    }
    for (const gruppe of truppenGruppen.get(stadt.cityId) ?? []) {
      eintraege.push({name: gruppe.name, units: {...gruppe.units}, testId: `${stadt.cityId}-gruppe-${gruppe.id}`});
    }
    // Laufende Auto-Angriffe bleiben sichtbar und abschaltbar, auch wenn der Trupp schon unterwegs ist.
    for (const order of autoLage.filter((a) => a.cityId === stadt.cityId)) {
      if (!eintraege.some((e) => e.name === order.name)) {
        eintraege.push({name: order.name, units: {...order.units}, testId: `${stadt.cityId}-auftrag-${order.id}`});
      }
    }
    for (const eintrag of eintraege) {
      const order = autoByKey.get(`${stadt.cityId}|${eintrag.name}`);
      const an = Boolean(order);
      const row = el('div', `ek-auto-row${an ? ' ek-auto-row--an' : ''}`.trim(), `ek-militaer-auto-${eintrag.testId}`);
      const info = el('div', 'ek-auto-info');
      const nm = el('strong', 'ek-auto-name');
      nm.textContent = `${eintrag.name} · ${stadt.name}`;
      const sub = el('span', 'ek-auto-sub');
      sub.textContent = order
        ? order.ziel
          ? `Ziel: ${order.ziel.toName} · Verhältnis ${order.ziel.verhaeltnisText} · ${order.ziel.ticks} ${order.ziel.ticks === 1 ? 'Tag' : 'Tage'} · ${truppenText(order.units)}`
          : `Bereit · ${order.grund ?? 'kein Ziel'}`
        : truppenText(eintrag.units);
      info.append(nm, sub);
      const btn = el('button', `ek-sheet-btn ek-auto-toggle${an ? ' ek-auto-toggle--an' : ''}`.trim(), `ek-militaer-auto-schalter-${eintrag.testId}`);
      btn.type = 'button';
      btn.textContent = an ? 'Aus' : 'An';
      btn.setAttribute('aria-pressed', an ? 'true' : 'false');
      btn.setAttribute('aria-label', `Auto-Angriff ${eintrag.name} in ${stadt.name} ${an ? 'ausschalten' : 'einschalten'}`);
      btn.addEventListener('click', () => {
        if (!state || !humanNationId) return;
        const stadtJetzt = state.cities[stadt.cityId];
        const einheiten = eintrag.name === 'Trupp' ? {...(stadtJetzt?.units ?? eintrag.units)} : {...eintrag.units};
        doCommand(
          {type: 'setAutoAngriff', cityId: stadt.cityId, name: eintrag.name, units: an ? {} : einheiten, an: !an},
          `Auto-Angriff ${eintrag.name} in ${stadt.name} ${an ? 'aus' : 'an'}.`,
        );
      });
      row.append(info, btn);
      autoBox.appendChild(row);
    }
  }
  if (autoBox.childElementCount === 0) {
    const leer = el('p', 'ek-sheet-note', 'ek-militaer-auto-leer');
    leer.textContent = 'Noch keine Truppen für den Auto-Angriff. Baue oder spawne zuerst Truppen.';
    armeeBody.appendChild(leer);
  } else {
    armeeBody.appendChild(autoBox);
  }

  // 2. Front: bis zu 5 angreifbare Ziele im Krieg
  const frontTitel = el('h3', 'ek-stats-section-title', 'ek-militaer-front-titel');
  frontTitel.textContent = 'Front';
  armeeBody.appendChild(frontTitel);
  if (lage.front.length === 0) {
    const leer = el('p', 'ek-sheet-note', 'ek-militaer-front-leer');
    leer.textContent = 'Keine angreifbaren Städte. Du brauchst Krieg mit einem Nachbarland und Truppen in einer eigenen Stadt an der Front.';
    armeeBody.appendChild(leer);
  } else {
    const frontListe = el('div', 'ek-militaer-front', 'ek-militaer-front');
    for (const ziel of lage.front) {
      const row = el('div', 'ek-militaer-front-row', `ek-militaer-front-${ziel.toCityId}`);
      const head = el('div', 'ek-panel-card-head');
      const name = el('strong', 'ek-panel-card-title');
      name.textContent = ziel.toName;
      const besitzer = el('span', 'ek-panel-card-badge');
      besitzer.textContent = ziel.ownerName;
      head.append(name, besitzer);
      const meta = el('p', 'ek-militaer-front-meta');
      meta.textContent = `Von ${ziel.fromName} · Verteidigung ${ziel.verteidigung} · Meine Stärke ${formatNumber(ziel.meineStaerke)} · Verhältnis ${ziel.verhaeltnisText}`;
      const btn = el('button', 'ek-sheet-btn ek-militaer-angriff', `ek-front-angriff-${ziel.toCityId}`);
      btn.type = 'button';
      btn.textContent = 'Angreifen';
      btn.addEventListener('click', () => {
        if (!state || !humanNationId) return;
        truppenZielAusfuehren(state, ziel.fromCityId, ziel.toCityId, {...ziel.angriffsTruppen});
      });
      row.append(head, meta, btn);
      frontListe.appendChild(row);
    }
    armeeBody.appendChild(frontListe);
  }

  // 2b. Bewegungen: eigene und fremde Truppen unterwegs, eigene zuerst, nur eigene zurueckholbar
  const bewegungenTitel = el('h3', 'ek-stats-section-title', 'ek-militaer-bewegungen-titel');
  bewegungenTitel.textContent = 'Bewegungen';
  armeeBody.appendChild(bewegungenTitel);
  const bewegungen = aktuelleBewegungen(gameState);
  if (bewegungen.length === 0) {
    const leer = el('p', 'ek-sheet-note', 'ek-militaer-bewegungen-leer');
    leer.textContent = 'Keine Truppen unterwegs.';
    armeeBody.appendChild(leer);
  } else {
    const liste = el('div', 'ek-bewegungen-liste', 'ek-militaer-bewegungen');
    for (const b of bewegungen) {
      const row = el('div', `ek-bewegung${b.eigen ? ' ek-bewegung--own' : ''}`, `ek-bewegung-${b.missionId}`);
      const punkt = el('span', 'ek-bewegung-dot');
      punkt.style.background = b.farbe;
      const text = el('span', 'ek-bewegung-text');
      text.textContent = b.text;
      row.append(punkt, text);
      if (b.abbrechbar) {
        const btn = el('button', 'ek-sheet-btn ek-bewegung-zurueck', `ek-bewegung-zurueck-${b.missionId}`);
        btn.type = 'button';
        btn.textContent = 'Zurückholen';
        btn.addEventListener('click', () => bewegungZurueckholen(b.missionId));
        row.appendChild(btn);
      }
      liste.appendChild(row);
    }
    armeeBody.appendChild(liste);
  }

  // 3. Baustellen: laufende Rekrutierungen mit Resttagen
  const baustellenTitel = el('h3', 'ek-stats-section-title', 'ek-militaer-baustellen-titel');
  baustellenTitel.textContent = 'Baustellen';
  armeeBody.appendChild(baustellenTitel);
  if (lage.baustellen.length === 0) {
    const leer = el('p', 'ek-sheet-note', 'ek-militaer-baustellen-leer');
    leer.textContent = 'Keine laufenden Baustellen.';
    armeeBody.appendChild(leer);
  } else {
    for (const b of lage.baustellen) {
      const box = el('div', 'ek-auftrag', `ek-militaer-baustelle-${b.cityId}-${b.unit}`);
      const head = el('div', 'ek-auftrag-head');
      const name = el('span', 'ek-auftrag-name');
      name.textContent = `${b.anzahl}× ${b.name} · ${b.cityName}`;
      const rest = el('span', 'ek-auftrag-rest');
      rest.textContent = `noch ${b.ticksLeft} ${b.ticksLeft === 1 ? 'Tag' : 'Tage'}`;
      head.append(name, rest);
      box.appendChild(head);
      appendFortschritt(box, b.prozent);
      armeeBody.appendChild(box);
    }
  }

  // 4. Rekrutierung: Truppen bauen (wie bisher, Regeln unverändert)
  const armee = armeLage(gameState, nation.id);
  const bauenTitel = el('h3', 'ek-stats-section-title', 'ek-militaer-bauen-titel');
  bauenTitel.textContent = 'Truppen bauen';
  armeeBody.appendChild(bauenTitel);
  for (const stadt of armee.staedte) {
    const card = el('div', 'ek-panel-card', `ek-armee-city-${stadt.cityId}`);
    const head = el('div', 'ek-panel-card-head');
    const name = el('strong', 'ek-panel-card-title');
    name.textContent = stadt.name;
    const badge = el('span', 'ek-panel-card-badge');
    badge.textContent = stadt.isCapital ? 'Hauptstadt' : 'Stadt';
    head.append(name, badge);
    card.appendChild(head);
    const grid = el('div', 'ek-build-grid', `ek-armee-offers-${stadt.cityId}`);
    for (const offer of stadt.offers) {
      const cell = el('div', 'ek-build-cell');
      const btn = el('button', 'ek-build-btn', `ek-army-build-${stadt.cityId}-${offer.unit}`);
      btn.type = 'button';
      btn.disabled = !offer.enabled;
      if (offer.reason) btn.title = offer.reason;
      const unitName = el('strong', 'ek-unit-name');
      unitName.textContent = offer.name;
      const kosten = el('span', 'ek-unit-cost');
      kosten.textContent = `${offer.money} Geld · ${formatNumber(offer.manpower)} Mann`;
      const zeit = el('span', 'ek-unit-time');
      zeit.textContent = `${offer.ticks} ${offer.ticks === 1 ? 'Tag' : 'Tage'} Bauzeit`;
      const rolle = el('span', 'ek-unit-role');
      rolle.textContent = UNIT_DEFS[offer.unit].description;
      btn.append(unitName, kosten, zeit, rolle);
      btn.addEventListener('click', () =>
        doCommand({type: 'buildUnit', cityId: stadt.cityId, unit: offer.unit, count: 1}, `${offer.name} in ${stadt.name} in Auftrag gegeben.`),
      );
      cell.appendChild(btn);
      if (!offer.enabled && offer.reason) {
        const grund = el('p', 'ek-build-reason', `ek-army-build-${stadt.cityId}-${offer.unit}-reason`);
        grund.textContent = offer.reason;
        cell.appendChild(grund);
      }
      grid.appendChild(cell);
    }
    card.appendChild(grid);
    armeeBody.appendChild(card);
  }
}

/** Eigene Bewegung abbrechen: Truppen zurueck in die Startstadt, Eintrag entfernen. */
function bewegungZurueckholen(missionId: string): void {
  if (!state || !humanNationId) return;
  const result = bewegungAbbrechen(state, humanNationId, missionId);
  panelMessage = result.ok
    ? {text: 'Truppen werden in die Startstadt zurückgeholt.', ok: true}
    : {text: result.reason ?? 'Das geht gerade nicht.', ok: false};
  if (result.ok) {
    tonSpielen('klick');
  } else {
    tonSpielen('fehler');
  }
  aktualisiereNachKampf();
  persistState();
  updateHud();
  renderPanel();
  syncWalkStaedte();
  renderOverlay();
}

function aufgabeZeile(aufgabe: AufgabeAnzeige): HTMLElement {
  const row = el('div', `ek-task${aufgabe.erfuellt ? ' ek-task--done' : ''}`, `ek-aufgabe-${aufgabe.id}`);
  const check = el('span', 'ek-task-check', `ek-aufgabe-check-${aufgabe.id}`);
  check.textContent = aufgabe.erfuellt ? '✓' : '○';
  check.setAttribute('aria-label', aufgabe.erfuellt ? 'Erfüllt' : 'Offen');
  const body = el('div', 'ek-task-body');
  const head = el('div', 'ek-task-head');
  const titel = el('strong', 'ek-task-title');
  titel.textContent = aufgabe.titel;
  const fortschritt = el('span', 'ek-task-progress', `ek-aufgabe-progress-${aufgabe.id}`);
  fortschritt.textContent = aufgabe.erfuellt ? `Erfüllt · ${aufgabe.fortschrittText}` : aufgabe.fortschrittText;
  head.append(titel, fortschritt);
  const desc = el('p', 'ek-task-desc');
  desc.textContent = aufgabe.beschreibung;
  const belohnung = el('p', `ek-task-reward${aufgabe.belohnt ? ' ek-task-reward--done' : ''}`, `ek-aufgabe-reward-${aufgabe.id}`);
  belohnung.textContent = aufgabe.belohnt
    ? `Belohnung erhalten: ${aufgabe.belohnungText}`
    : `Belohnung: ${aufgabe.belohnungText}`;
  body.append(head, desc, belohnung);
  row.append(check, body);
  return row;
}

function renderAufgaben(): void {
  aufgabenBody.replaceChildren();
  const gameState = state;
  const nation = playerNation();
  if (!gameState || !nation || !humanNationId) return;
  const lage = aufgabenLage(gameState, nation.id);
  const starter = lage.length > 0 && lage[0].starter;
  const kopf = el('p', 'ek-sheet-note', 'ek-aufgaben-hint');
  kopf.textContent = starter
    ? 'Erste Schritte: Tippe auf eine eigene Stadt und folge den drei Zielen. Danach geht es mit der normalen Aufgabenliste weiter.'
    : 'Diese Ziele ergeben sich aus deinem Spielstand. Erfüllte Ziele geben eine kleine Belohnung und stehen im Spielbericht.';
  aufgabenBody.appendChild(kopf);
  // Aktuelle (offene) Ziele oben, danach erledigte; nur die ersten 3 direkt sichtbar.
  const sortiert = [...lage.filter((aufgabe) => !aufgabe.erfuellt), ...lage.filter((aufgabe) => aufgabe.erfuellt)];
  const oben = sortiert.slice(0, 3);
  const rest = sortiert.slice(3);
  for (const aufgabe of oben) aufgabenBody.appendChild(aufgabeZeile(aufgabe));
  if (rest.length > 0) {
    const details = el('details', 'ek-task-more', 'ek-aufgaben-more');
    details.open = aufgabenMehrOffen;
    details.addEventListener('toggle', () => {
      aufgabenMehrOffen = details.open;
    });
    const summary = el('summary', 'ek-task-more-summary', 'ek-aufgaben-more-summary');
    const erledigt = rest.filter((aufgabe) => aufgabe.erfuellt).length;
    summary.textContent = `Weitere Ziele (${rest.length}${erledigt > 0 ? `, davon ${erledigt} erledigt` : ''})`;
    details.appendChild(summary);
    for (const aufgabe of rest) details.appendChild(aufgabeZeile(aufgabe));
    aufgabenBody.appendChild(details);
  }
}

// --- Statistik: Kennzahlen, Verlauf-Diagramm, Erfolge -----------------------
function zeichneDiagramm(
  host: HTMLElement,
  titel: string,
  punkte: readonly VerlaufPunkt[],
  letzterTag: number,
  wert: (punkt: VerlaufPunkt) => number,
  breite: number,
  testId: string,
): void {
  const box = el('div', 'ek-chart');
  box.dataset.testid = testId;
  const head = el('div', 'ek-chart-head');
  const name = el('span', 'ek-chart-title');
  name.textContent = titel;
  const aktuell = punkte.length > 0 ? formatNumber(wert(punkte[punkte.length - 1])) : '–';
  const wertEl = el('strong', 'ek-chart-value');
  wertEl.textContent = aktuell;
  head.append(name, wertEl);
  box.appendChild(head);
  if (punkte.length === 0) {
    const leer = el('p', 'ek-chart-empty');
    leer.textContent = 'Noch keine Daten. Alle 5 Tage wird ein Punkt gespeichert.';
    box.appendChild(leer);
    host.appendChild(box);
    return;
  }
  const hoehe = 128;
  const tagMin = Math.max(1, letzterTag - VERLAUF_DIAGRAMM_TAGE + 1);
  const tagMax = Math.max(1, letzterTag);
  const skala = skaliereDiagramm(
    punkte.map((punkt) => ({tag: punkt.tag, wert: wert(punkt)})),
    {breite, hoehe, randX: 10, randY: 16, tagMin, tagMax},
  );
  const svg = svgEl('svg', {
    class: 'ek-chart-svg',
    viewBox: `0 0 ${skala.breite} ${skala.hoehe}`,
    role: 'img',
    'aria-label': `${titel} der letzten ${VERLAUF_DIAGRAMM_TAGE} Tage`,
  });
  for (const y of [skala.oben, skala.unten]) {
    svg.appendChild(
      svgEl('line', {
        class: 'ek-chart-grid',
        x1: '10',
        x2: String(skala.breite - 10),
        y1: String(y),
        y2: String(y),
      }),
    );
  }
  svg.appendChild(svgEl('path', {class: 'ek-chart-area', d: skala.flaeche}));
  svg.appendChild(svgEl('path', {class: 'ek-chart-line', d: skala.pfad}));
  for (const punkt of skala.punkte) {
    const dot = svgEl('circle', {class: 'ek-chart-dot', cx: String(punkt.x), cy: String(punkt.y), r: '2.6'});
    const tip = svgEl('title');
    tip.textContent = `Tag ${punkt.tag}: ${formatNumber(punkt.wert)}`;
    dot.appendChild(tip);
    svg.appendChild(dot);
  }
  const maxLabel = svgEl('text', {class: 'ek-chart-label', x: '12', y: '11'});
  maxLabel.textContent = formatNumber(skala.max);
  const minLabel = svgEl('text', {class: 'ek-chart-label', x: '12', y: String(hoehe - 4)});
  minLabel.textContent = formatNumber(skala.min);
  svg.append(maxLabel, minLabel);
  box.appendChild(svg);
  const achse = el('div', 'ek-chart-axis');
  const start = el('span');
  start.textContent = `Tag ${tagMin}`;
  const ende = el('span');
  ende.textContent = `Tag ${tagMax}`;
  achse.append(start, ende);
  box.appendChild(achse);
  host.appendChild(box);
}

/** Zahl mit einer Nachkommastelle in deutscher Schreibweise, z. B. 0,7. */
function formatVerhaeltnis(wert: number): string {
  const gerundet = Math.round(wert * 10) / 10;
  return gerundet.toLocaleString('de-DE', {minimumFractionDigits: 1, maximumFractionDigits: 1});
}

/** Panel "Weltlage": Rangliste (erste 10 plus eigene Nation), Kriege und Warnungen. */
function renderWeltlage(): void {
  weltlageBody.replaceChildren();
  const gameState = state;
  if (!gameState || !humanNationId) return;
  const lage = weltlageBerechnen(gameState, humanNationId);

  const kopf = el('p', 'ek-sheet-note ek-weltlage-kopf', 'ek-weltlage-kopf');
  kopf.textContent = `Tag ${gameState.tick + 1}: ${lage.eintraege.length} Nationen. Wert aus Städten, Truppen und Einkommen.`;
  weltlageBody.appendChild(kopf);

  const rangTitel = el('h3', 'ek-weltlage-titel', 'ek-weltlage-rangliste-titel');
  rangTitel.textContent = 'Rangliste';
  weltlageBody.appendChild(rangTitel);
  const liste = el('div', 'ek-weltlage-liste', 'ek-weltlage-liste');
  for (const eintrag of lage.sichtbar) {
    const own = eintrag.nationId === humanNationId;
    const row = el('div', `ek-weltlage-row${own ? ' is-own' : ''}`.trim(), `ek-weltlage-${eintrag.nationId}`);
    const platz = el('span', 'ek-weltlage-platz');
    platz.textContent = `${eintrag.platz}.`;
    const flag = createFlag(eintrag.nationId);
    const text = el('div', 'ek-weltlage-text');
    const name = el('strong', 'ek-weltlage-name');
    name.textContent = own ? `${eintrag.name} (Du)` : eintrag.name;
    const meta = el('span', 'ek-weltlage-meta');
    const teile = [
      `${formatNumber(eintrag.staedte)} ${eintrag.staedte === 1 ? 'Stadt' : 'Städte'}`,
      `${formatNumber(eintrag.truppen)} Truppen`,
      `+${formatNumber(eintrag.einkommen)}/Tag`,
      `Macht ${formatNumber(eintrag.macht)}`,
    ];
    if (eintrag.buendnispartner.length > 0) teile.push(`Bündnis: ${eintrag.buendnispartner.join(', ')}`);
    if (eintrag.imKrieg) teile.push('Im Krieg');
    meta.textContent = teile.join(' · ');
    text.append(name, meta);
    const ratio = el('span', 'ek-weltlage-ratio', `ek-weltlage-ratio-${eintrag.nationId}`);
    if (own) ratio.textContent = 'Deine Nation';
    else if (eintrag.verhaeltnis === null) ratio.textContent = '–';
    else ratio.textContent = `${formatVerhaeltnis(eintrag.verhaeltnis)}x so stark`;
    row.append(platz, flag, text, ratio);
    liste.appendChild(row);
  }
  weltlageBody.appendChild(liste);

  const kriegTitel = el('h3', 'ek-weltlage-titel', 'ek-weltlage-kriege-titel');
  kriegTitel.textContent = 'Kriege';
  weltlageBody.appendChild(kriegTitel);
  if (lage.kriege.length === 0) {
    const leer = el('p', 'ek-sheet-note', 'ek-weltlage-kriege-leer');
    leer.textContent = 'Keine Kriege.';
    weltlageBody.appendChild(leer);
  } else {
    const kriegListe = el('div', 'ek-weltlage-kriege', 'ek-weltlage-kriege-liste');
    lage.kriege.forEach((krieg, index) => {
      const row = el('div', `ek-weltlage-krieg${krieg.eigene ? ' is-own' : ''}`.trim(), `ek-weltlage-krieg-${index + 1}`);
      row.textContent = `${krieg.aName} gegen ${krieg.bName}`;
      kriegListe.appendChild(row);
    });
    weltlageBody.appendChild(kriegListe);
  }

  const warnTitel = el('h3', 'ek-weltlage-titel', 'ek-weltlage-warnungen-titel');
  warnTitel.textContent = 'Warnungen';
  weltlageBody.appendChild(warnTitel);
  if (lage.warnungen.length === 0) {
    const leer = el('p', 'ek-sheet-note', 'ek-weltlage-warnungen-leer');
    leer.textContent = 'Keine Warnungen. Die Lage ist ruhig.';
    weltlageBody.appendChild(leer);
  } else {
    const warnListe = el('div', 'ek-weltlage-warnungen', 'ek-weltlage-warnungen-liste');
    for (const warnung of lage.warnungen) {
      const row = el('div', 'ek-weltlage-warnung', `ek-weltlage-warnung-${warnung.nationId}`);
      row.textContent = warnung.text;
      warnListe.appendChild(row);
    }
    weltlageBody.appendChild(warnListe);
  }
}

function renderStatistik(): void {
  statsBody.replaceChildren();
  const gameState = state;
  const nation = playerNation();
  if (!gameState || !nation || !humanNationId) return;
  const lage = statistikLage(gameState, nation.id);
  if (!lage) return;

  const kopf = el('p', 'ek-sheet-note', 'ek-stats-hint');
  kopf.textContent = `Tag ${lage.tag}: ${nation.name} im Überblick.`;
  statsBody.appendChild(kopf);

  // Kennzahlen
  const grid = el('div', 'ek-stats-grid', 'ek-stats-grid');
  const karte = (label: string, wert: string, extra: string | undefined, testId: string): void => {
    const box = el('div', 'ek-stats-card', testId);
    const labelEl = el('span', 'ek-stats-label');
    labelEl.textContent = label;
    const wertEl = el('strong', 'ek-stats-value');
    wertEl.textContent = wert;
    box.append(labelEl, wertEl);
    if (extra) {
      const extraEl = el('span', 'ek-stats-sub');
      extraEl.textContent = extra;
      box.appendChild(extraEl);
    }
    grid.appendChild(box);
  };
  karte('Eigene Städte', formatNumber(lage.staedte), undefined, 'ek-stats-staedte');
  karte('Geld', formatNumber(lage.geld), undefined, 'ek-stats-geld');
  karte('Einnahmen pro Tag', `+${formatNumber(lage.einnahmenProTag)}`, undefined, 'ek-stats-einnahmen');
  karte('Macht', formatNumber(lage.macht), undefined, 'ek-stats-macht');
  if (lage.ruf !== null) karte('Ruf', `${lage.ruf}/100`, 'Ø Vertrauen der anderen Länder', 'ek-stats-ruf');
  karte(
    'Kriege',
    String(lage.kriege.length),
    lage.kriege.length > 0 ? lage.kriege.map((gegner) => gegner.name).join(', ') : 'Frieden',
    'ek-stats-kriege',
  );
  karte('Städte erobert', String(lage.erobert), undefined, 'ek-stats-erobert');
  karte('Städte verloren', String(lage.verloren), undefined, 'ek-stats-verloren');
  karte('Truppen gesamt', formatNumber(lage.truppen), undefined, 'ek-stats-truppen');
  karte('Tag', String(lage.tag), undefined, 'ek-stats-tag');
  statsBody.appendChild(grid);

  // Truppen je Art
  const artTitel = el('h3', 'ek-stats-section-title');
  artTitel.textContent = 'Truppen je Art';
  statsBody.appendChild(artTitel);
  const artListe = el('div', 'ek-stats-units', 'ek-stats-einheiten');
  for (const art of UNIT_TYPES) {
    const row = el('div', 'ek-stats-unit');
    row.dataset.art = art;
    const name = el('span', 'ek-stats-unit-name');
    name.textContent = UNIT_DEFS[art].name;
    const wert = el('strong', 'ek-stats-unit-wert');
    wert.textContent = formatNumber(lage.truppenJeArt[art]);
    row.append(name, wert);
    artListe.appendChild(row);
  }
  statsBody.appendChild(artListe);

  // Verlauf: Linien für Städte und Geld über die letzten 30 Tage
  const chartTitel = el('h3', 'ek-stats-section-title');
  chartTitel.textContent = `Verlauf (letzte ${VERLAUF_DIAGRAMM_TAGE} Tage)`;
  statsBody.appendChild(chartTitel);
  const chartWrap = el('div', 'ek-stats-charts', 'ek-stats-charts');
  statsBody.appendChild(chartWrap);
  const punkte = verlaufLetzteTage(verlauf, lage.tag, VERLAUF_DIAGRAMM_TAGE);
  const breite = Math.max(200, Math.round((statsBody.clientWidth || 320) - 24));
  zeichneDiagramm(chartWrap, 'Städte', punkte, lage.tag, (punkt) => punkt.staedte, breite, 'ek-chart-staedte');
  zeichneDiagramm(chartWrap, 'Geld', punkte, lage.tag, (punkt) => punkt.geld, breite, 'ek-chart-geld');

  // Erfolge
  const erfolge = erfolgEintraege(gameState, nation.id);
  const erreichtAnzahl = erfolge.filter((erfolg) => erfolg.erreicht).length;
  const erfolgTitel = el('h3', 'ek-stats-section-title', 'ek-stats-erfolge-titel');
  erfolgTitel.textContent = `Erfolge (${erreichtAnzahl}/${erfolge.length})`;
  statsBody.appendChild(erfolgTitel);
  const liste = el('ul', 'ek-erfolge-liste', 'ek-erfolge-liste');
  for (const erfolg of erfolge) {
    const item = el('li', `ek-erfolg${erfolg.erreicht ? ' ek-erfolg--erreicht' : ''}`, `ek-erfolg-${erfolg.id}`);
    item.dataset.erreicht = erfolg.erreicht ? 'true' : 'false';
    const icon = el('span', 'ek-erfolg-icon');
    icon.textContent = erfolg.erreicht ? '✓' : '○';
    icon.setAttribute('aria-hidden', 'true');
    const text = el('div', 'ek-erfolg-text');
    const titelEl = el('strong', 'ek-erfolg-titel');
    titelEl.textContent = erfolg.titel;
    const beschreibung = el('span', 'ek-erfolg-beschr');
    beschreibung.textContent = erfolg.beschreibung;
    text.append(titelEl, beschreibung);
    const fortschritt = el('span', 'ek-erfolg-fortschritt');
    fortschritt.textContent = erfolg.erreicht ? 'Erreicht' : erfolg.fortschrittText;
    item.append(icon, text, fortschritt);
    liste.appendChild(item);
  }
  statsBody.appendChild(liste);
}

// --- Meldungsverlauf im Panel (letzte 20 Meldungen, mit Filter) ----------------
function renderMeldungen(): void {
  const gameState = state;
  const alterScroll = meldungenBody.querySelector<HTMLElement>('.ek-meldungen-liste')?.scrollTop ?? 0;
  meldungenBody.replaceChildren();
  if (!gameState) return;

  // Filter-Schalter "Nur wichtige Meldungen": Auswahl bleibt im Browser gespeichert.
  const filterZeile = el('div', 'ek-meldungen-filter', 'ek-meldungen-filter');
  const filterLabel = el('label', 'ek-ton-schalter', 'ek-meldungen-filter-label');
  const filterText = el('span');
  filterText.textContent = 'Nur wichtige Meldungen';
  const filterCheck = el('input', 'ek-ton-check', 'ek-meldungen-nur-wichtig');
  filterCheck.type = 'checkbox';
  filterCheck.checked = nurWichtigeMeldungen;
  filterCheck.setAttribute('aria-label', 'Nur wichtige Meldungen anzeigen');
  filterCheck.addEventListener('change', () => {
    nurWichtigeMeldungen = filterCheck.checked;
    speichereNurWichtigeMeldungen(storage, nurWichtigeMeldungen);
    renderMeldungen();
  });
  filterLabel.append(filterText, filterCheck);
  filterZeile.appendChild(filterLabel);
  meldungenBody.appendChild(filterZeile);

  const hinweis = el('p', 'ek-sheet-note ek-meldungen-hinweis', 'ek-meldungen-hinweis');
  hinweis.textContent = nurWichtigeMeldungen
    ? 'Nur wichtige Meldungen: Angriffe auf deine Städte, eroberte oder verlorene Städte, fertige Forschung, keine Truppen mehr.'
    : `Die letzten ${MELDUNGEN_VERLAUF_ANZAHL} Meldungen für dein Land, neueste zuerst. Gleiche Meldungen sind zusammengefasst.`;
  meldungenBody.appendChild(hinweis);

  const verlauf = erstelleVerlauf(gameState.events, humanNationId, {
    nurWichtig: nurWichtigeMeldungen,
    anzahl: MELDUNGEN_VERLAUF_ANZAHL,
  });
  if (verlauf.length === 0) {
    const leer = el('p', 'ek-sheet-note', 'ek-meldungen-leer');
    leer.textContent = nurWichtigeMeldungen ? 'Noch keine wichtigen Meldungen.' : 'Noch keine Meldungen im Spiel.';
    meldungenBody.appendChild(leer);
    return;
  }
  const liste = el('div', 'ek-meldungen-liste', 'ek-meldungen-liste');
  for (const eintrag of [...verlauf].reverse()) {
    const stimmungKlasse = eintrag.stimmung === 'gut' ? ' ek-meldung--gut' : eintrag.stimmung === 'schlecht' ? ' ek-meldung--schlecht' : '';
    const row = el('div', `ek-meldung ek-meldung--${eintrag.stufe}${eintrag.verlust ? ' ek-meldung--verlust' : ''}${stimmungKlasse}`, 'ek-meldung');
    row.dataset.stufe = eintrag.stufe;
    row.dataset.stimmung = eintrag.stimmung ?? '';
    if (eintrag.verlust) row.dataset.verlust = 'true';
    const tag = el('span', 'ek-meldung-tag');
    tag.textContent = verlaufTagText(eintrag);
    const text = el('span', 'ek-meldung-text');
    text.textContent = eintrag.text;
    row.append(tag, text);
    liste.appendChild(row);
  }
  meldungenBody.appendChild(liste);
  liste.scrollTop = alterScroll;
}

// --- Aktive Folgen: Zufallsereignisse fuer Spieler und KI --------------------
function renderEreignisse(): void {
  ereignisseBody.replaceChildren();
  const gameState = state;
  if (!gameState) return;
  const aktiv = aktiveEreignisse(gameState);
  const kopf = el('p', 'ek-sheet-note', 'ek-ereignisse-hint');
  kopf.textContent =
    aktiv.length === 0
      ? 'Gerade laufen keine besonderen Folgen.'
      : `${aktiv.length} von ${MAX_AKTIVE_EREIGNISSE} Folgen aktiv. Sie treffen dein Land und die KI gleich.`;
  ereignisseBody.appendChild(kopf);
  if (aktiv.length > 0) {
    const titel = el('h3', 'ek-stats-section-title');
    titel.textContent = 'Laufende Folgen';
    ereignisseBody.appendChild(titel);
    const liste = el('div', 'ek-ereignis-liste', 'ek-ereignis-liste');
    const sortiert = [...aktiv].sort((a, b) => {
      const eigen = Number(b.nationId === humanNationId) - Number(a.nationId === humanNationId);
      if (eigen !== 0) return eigen;
      return a.endTick - b.endTick || a.id.localeCompare(b.id);
    });
    for (const eintrag of sortiert) {
      const nation = gameState.nations[eintrag.nationId];
      const eigen = eintrag.nationId === humanNationId;
      const row = el('div', `ek-ereignis-row${eigen ? ' ek-ereignis-row--own' : ''}`, `ek-ereignis-row-${eintrag.id}`);
      const name = el('strong', 'ek-ereignis-titel');
      name.textContent = `${ereignisTitel(eintrag.art)} · ${nation ? nation.name : eintrag.nationId}${eigen ? ' (Du)' : ''}`;
      const wirkung = el('span', 'ek-ereignis-wirkung');
      wirkung.textContent = ereignisWirkungText(gameState, eintrag);
      const rest = el('span', 'ek-ereignis-rest');
      const tage = restTage(gameState, eintrag);
      rest.textContent = `Noch ${tage} ${tage === 1 ? 'Tag' : 'Tage'}`;
      row.append(name, wirkung, rest);
      liste.appendChild(row);
    }
    ereignisseBody.appendChild(liste);
  }
  const meldungen = gameState.events
    .filter((event) => event.type === 'ereignis')
    .slice(-12)
    .reverse();
  if (meldungen.length > 0) {
    const titel = el('h3', 'ek-stats-section-title');
    titel.textContent = 'Letzte Folgen';
    ereignisseBody.appendChild(titel);
    const meldungsListe = el('div', 'ek-ereignis-liste', 'ek-ereignis-meldungen');
    for (const meldung of meldungen) {
      const p = el('p', 'ek-ereignis-meldung');
      p.textContent = meldung.text;
      meldungsListe.appendChild(p);
    }
    ereignisseBody.appendChild(meldungsListe);
  }
}

// --- Shop (v7.4): dunkles Gold-Panel mit Kaufkarten ---------------------------
/** Kauft ein Shop-Angebot und zeigt die Meldung sofort in der Ereigniszeile. */
function kaufeShop(angebotId: string): void {
  if (!state || !humanNationId) return;
  const result = kaufeShopAngebot(state, humanNationId, angebotId);
  panelMessage = {text: result.ok ? result.text ?? 'Gekauft.' : result.reason ?? 'Das geht gerade nicht.', ok: result.ok};
      if (result.ok) {
    tonSpielen('kauf');
    belohneErfuellteAufgaben(state, humanNationId);
    erfolgePruefen();
  } else {
    tonSpielen('fehler');
  }
  aktualisiereAudioLage();
  persistState();
  updateHud();
  renderPanel();
  renderOverlay();
}

function renderShop(): void {
  shopBody.replaceChildren();
  const gameState = state;
  const nation = playerNation();
  if (!gameState || !nation) return;
  const lage = shopLage(gameState, nation.id);
  shopGeld.textContent = `${formatNumber(nation.money)} Gold`;
  shopMacht.textContent = `${formatNumber(nation.politicalPower)} / ${formatNumber(lage.machtMax)}`;
  shopVersion.textContent = `Version ${EUROPA_VERSION}`;
  for (const karte of lage.karten) {
    const card = el('article', `ek-shop-karte${karte.ausgebaut ? ' is-max' : ''}`, `ek-shop-karte-${karte.id}`);
    const head = el('div', 'ek-shop-karte-head');
    const name = el('h3', 'ek-shop-karte-name');
    name.textContent = karte.name;
    const stufe = el('span', 'ek-shop-karte-stufe');
    stufe.textContent = karte.einmalig
      ? (karte.stufe > 0 ? 'Gekauft' : 'Einmalig')
      : `Stufe ${karte.stufe}/${karte.maxStufe}`;
    head.append(name, stufe);
    const wirkung = el('p', 'ek-shop-karte-wirkung');
    wirkung.textContent = karte.wirkung;
    const beschreibung = el('p', 'ek-shop-karte-text');
    beschreibung.textContent = karte.beschreibung;
    card.append(head, wirkung, beschreibung);
    const btn = el('button', 'ek-shop-kauf', `ek-shop-kauf-${karte.id}`);
    btn.type = 'button';
    if (karte.ausgebaut) {
      btn.disabled = true;
      btn.textContent = karte.einmalig ? 'Schon gekauft' : 'Maximal ausgebaut';
    } else if (karte.machtVoll) {
      btn.disabled = true;
      btn.textContent = 'Politische Macht ist voll';
    } else if (!karte.genugGeld) {
      btn.disabled = true;
      btn.textContent = `zu wenig Gold · ${formatNumber(karte.preis ?? 0)} Gold`;
    } else {
      btn.textContent = `Kaufen · ${formatNumber(karte.preis ?? 0)} Gold`;
      btn.addEventListener('click', () => kaufeShop(karte.id));
    }
    if (karte.grund) btn.title = karte.grund;
    card.appendChild(btn);
    shopBody.appendChild(card);
  }
}

// --- Wirtschaft: Handelsrouten, Häfen, Werte je Land ------------------------
let wirtschaftVon = '';
let wirtschaftNach = '';
let wirtschaftMsg: {text: string; ok: boolean} | null = null;

function renderWirtschaft(): void {
  wirtschaftBody.replaceChildren();
  const gameState = state;
  const nation = playerNation();
  if (!gameState || !nation || !humanNationId) return;
  const lage = wirtschaftLage(gameState, nation.id);

  const kopf = el('p', 'ek-sheet-note', 'ek-wirtschaft-hint');
  kopf.textContent = `Einnahmen: +${formatNumber(lage.einkommenProTag)} Geld/Tag · Routen: ${lage.routenAnzahl}/${lage.maxRouten} · Hafen: +${formatNumber(lage.hafenGesamt)} Geld/Tag`;
  wirtschaftBody.appendChild(kopf);

  // Handelsrouten: bauen und entfernen
  const routenTitel = el('h3', 'ek-stats-section-title');
  routenTitel.textContent = 'Handelsrouten';
  wirtschaftBody.appendChild(routenTitel);
  const routenHinweis = el('p', 'ek-wirtschaft-note');
  routenHinweis.textContent = `Route zwischen zwei eigenen Städten auf eigenem Land (Straße) oder Küste (beide mit Hafen). Kostet ${HANDELSROUTE_KOSTEN} Geld, bringt ${ertragJeEndpunkt(false)} Geld/Tag je Endpunkt. Krieg oder Feinde auf dem Weg halbieren den Ertrag.`;
  wirtschaftBody.appendChild(routenHinweis);

  const routenListe = el('div', 'ek-wirtschaft-liste', 'ek-wirtschaft-routen');
  if (lage.routen.length === 0) {
    const leer = el('p', 'ek-wirtschaft-note', 'ek-wirtschaft-routen-leer');
    leer.textContent = 'Noch keine Handelsroute. Wähle unten zwei eigene Städte.';
    routenListe.appendChild(leer);
  }
  for (const route of lage.routen) {
    const row = el('div', 'ek-wirtschaft-route', `ek-wirtschaft-route-${route.id}`);
    const text = el('div', 'ek-wirtschaft-route-text');
    const name = el('strong', 'ek-wirtschaft-route-name');
    name.textContent = `${route.fromName} – ${route.toName}`;
    const meta = el('span', `ek-wirtschaft-route-meta${route.halbiert ? ' is-warn' : ''}`);
    meta.textContent = route.halbiert
      ? `+${route.ertragProTag} Geld/Tag · halbiert (${route.grund ?? 'gestört'})`
      : `+${route.ertragProTag} Geld/Tag · frei`;
    text.append(name, meta);
    const removeBtn = el('button', 'ek-sheet-btn ek-wirtschaft-remove', `ek-wirtschaft-remove-${route.id}`);
    removeBtn.type = 'button';
    removeBtn.textContent = 'Entfernen';
    removeBtn.addEventListener('click', () => {
      const result = handleRouteEntfernen(gameState, nation.id, route.id);
      wirtschaftMsg = {text: result.ok ? 'Route entfernt.' : result.reason ?? 'Das geht gerade nicht.', ok: result.ok};
      if (result.ok) tonSpielen('klick');
      persistState();
      updateHud();
      renderPanel();
      renderOverlay();
    });
    row.append(text, removeBtn);
    routenListe.appendChild(row);
  }
  wirtschaftBody.appendChild(routenListe);

  // v7.8: Laufende Handelsabkommen mit anderen Laendern
  const handelsTitel = el('h3', 'ek-stats-section-title');
  handelsTitel.textContent = 'Handelsabkommen';
  wirtschaftBody.appendChild(handelsTitel);
  const handelListe = el('div', 'ek-wirtschaft-liste', 'ek-wirtschaft-handelsabkommen');
  const handelAktiv = aktiveHandelsabkommen(gameState, nation.id);
  if (handelAktiv.length === 0) {
    const leer = el('p', 'ek-wirtschaft-note', 'ek-wirtschaft-handel-leer');
    leer.textContent = 'Kein Handelsabkommen aktiv. Schließe in der Diplomatie ein Abkommen für +Gold pro Tag.';
    handelListe.appendChild(leer);
  } else {
    const handelSumme = handelAktiv.reduce((summe, eintrag) => summe + eintrag.goldPerDay, 0);
    kopf.textContent += ` · Handelsabkommen: +${formatNumber(handelSumme)} Gold/Tag`;
    for (const eintrag of handelAktiv) {
      const row = el('div', 'ek-wirtschaft-route ek-wirtschaft-handel', `ek-wirtschaft-handel-${eintrag.partnerId}`);
      const text = el('div', 'ek-wirtschaft-route-text');
      const name = el('strong', 'ek-wirtschaft-route-name');
      name.textContent = `Handelsabkommen mit ${eintrag.name}`;
      const meta = el('span', 'ek-wirtschaft-route-meta');
      meta.textContent = `+${eintrag.goldPerDay} Gold/Tag · noch ${eintrag.restTage} ${eintrag.restTage === 1 ? 'Tag' : 'Tage'}`;
      text.append(name, meta);
      row.appendChild(text);
      handelListe.appendChild(row);
    }
  }
  wirtschaftBody.appendChild(handelListe);

  const staedteIds = lage.auswahlStaedte.map((stadt) => stadt.cityId);
  if (lage.auswahlStaedte.length < 2) {
    const wenig = el('p', 'ek-wirtschaft-note', 'ek-wirtschaft-zu-wenig');
    wenig.textContent = 'Für eine Route brauchst du mindestens zwei eigene Städte.';
    wirtschaftBody.appendChild(wenig);
  } else {
    if (!staedteIds.includes(wirtschaftVon)) wirtschaftVon = staedteIds[0];
    if (!staedteIds.includes(wirtschaftNach) || wirtschaftNach === wirtschaftVon) {
      wirtschaftNach = staedteIds.find((id) => id !== wirtschaftVon) ?? staedteIds[1];
    }
    const bauenBox = el('div', 'ek-wirtschaft-bauen', 'ek-wirtschaft-bauen');
    const vonLabel = el('label', 'ek-wirtschaft-label');
    vonLabel.textContent = 'Von';
    const vonSelect = el('select', 'ek-wirtschaft-select', 'ek-wirtschaft-von');
    vonSelect.setAttribute('aria-label', 'Startstadt der Route');
    for (const stadt of lage.auswahlStaedte) {
      const option = document.createElement('option');
      option.value = stadt.cityId;
      option.textContent = stadt.name;
      if (stadt.cityId === wirtschaftVon) option.selected = true;
      vonSelect.appendChild(option);
    }
    vonSelect.addEventListener('change', () => {
      wirtschaftVon = vonSelect.value;
      renderWirtschaft();
    });
    const nachLabel = el('label', 'ek-wirtschaft-label');
    nachLabel.textContent = 'Nach';
    const nachSelect = el('select', 'ek-wirtschaft-select', 'ek-wirtschaft-nach');
    nachSelect.setAttribute('aria-label', 'Zielstadt der Route');
    for (const stadt of lage.auswahlStaedte) {
      const option = document.createElement('option');
      option.value = stadt.cityId;
      option.textContent = stadt.name;
      if (stadt.cityId === wirtschaftNach) option.selected = true;
      nachSelect.appendChild(option);
    }
    nachSelect.addEventListener('change', () => {
      wirtschaftNach = nachSelect.value;
      renderWirtschaft();
    });
    const grund = routeBauenGrund(gameState, nation.id, wirtschaftVon, wirtschaftNach);
    const bauenBtn = el('button', 'ek-sheet-btn ek-sheet-btn--primary ek-wirtschaft-build', 'ek-wirtschaft-bauen-btn');
    bauenBtn.type = 'button';
    bauenBtn.textContent = `Route bauen · ${HANDELSROUTE_KOSTEN} Geld`;
    bauenBtn.disabled = grund !== null;
    if (grund) bauenBtn.title = grund;
    bauenBtn.addEventListener('click', () => {
      const result = handleRouteBauen(gameState, nation.id, wirtschaftVon, wirtschaftNach);
      wirtschaftMsg = {text: result.ok ? 'Handelsroute gebaut.' : result.reason ?? 'Das geht gerade nicht.', ok: result.ok};
      if (result.ok) tonSpielen('muenzen');
      else tonSpielen('fehler');
      persistState();
      updateHud();
      renderPanel();
      renderOverlay();
    });
    bauenBox.append(vonLabel, vonSelect, nachLabel, nachSelect, bauenBtn);
    if (grund) {
      const grundEl = el('p', 'ek-wirtschaft-reason', 'ek-wirtschaft-bauen-reason');
      grundEl.textContent = grund;
      bauenBox.appendChild(grundEl);
    }
    wirtschaftBody.appendChild(bauenBox);
  }
  if (wirtschaftMsg) {
    const msg = el('p', `ek-panel-msg ${wirtschaftMsg.ok ? 'is-ok' : 'is-error'}`, 'ek-wirtschaft-msg');
    msg.setAttribute('role', 'status');
    msg.textContent = wirtschaftMsg.text;
    wirtschaftBody.appendChild(msg);
  }

  // Hafen-Einnahmen mit kleiner Stadtauswahl
  const hafenTitel = el('h3', 'ek-stats-section-title');
  hafenTitel.textContent = `Häfen (+${formatNumber(lage.hafenGesamt)} Geld/Tag)`;
  wirtschaftBody.appendChild(hafenTitel);
  if (lage.hafenStaedte.length === 0) {
    const leer = el('p', 'ek-wirtschaft-note', 'ek-wirtschaft-hafen-leer');
    leer.textContent = 'Keine eigene Hafenstadt. Nur Küstenstädte bringen Hafengeld.';
    wirtschaftBody.appendChild(leer);
  } else {
    const hafenListe = el('div', 'ek-wirtschaft-hafen-liste', 'ek-wirtschaft-hafen');
    for (const stadt of lage.hafenStaedte) {
      const chip = el('span', 'ek-wirtschaft-hafen-chip', `ek-wirtschaft-hafen-${stadt.cityId}`);
      chip.textContent = `${stadt.name} +${formatNumber(stadt.hafenEinkommenProTag)}/Tag`;
      hafenListe.appendChild(chip);
    }
    wirtschaftBody.appendChild(hafenListe);
  }

  // Eigene Städte: Einwohner, Betriebe, Einkommen
  const stadtTitel = el('h3', 'ek-stats-section-title');
  stadtTitel.textContent = 'Eigene Städte';
  wirtschaftBody.appendChild(stadtTitel);
  const stadtListe = el('div', 'ek-wirtschaft-liste', 'ek-wirtschaft-staedte');
  for (const stadt of lage.staedte) {
    const row = el('div', `ek-wirtschaft-row${stadt.gedaempft ? ' is-warn' : ''}`.trim(), `ek-wirtschaft-stadt-${stadt.cityId}`);
    const name = el('strong', 'ek-wirtschaft-row-name');
    name.textContent = stadt.name;
    const meta = el('span', 'ek-wirtschaft-row-meta');
    const teile = [
      `${formatPopulation(stadt.population)} Einwohner`,
      `${formatNumber(stadt.betriebe)} Betriebe`,
      `+${formatNumber(stadt.einkommenProTag)}/Tag`,
    ];
    if (stadt.harbor) teile.push('Hafen');
    if (stadt.gedaempft) teile.push(`Eroberung: halb, noch ${stadt.restTage} ${stadt.restTage === 1 ? 'Tag' : 'Tage'}`);
    meta.textContent = teile.join(' · ');
    row.append(name, meta);
    stadtListe.appendChild(row);
  }
  wirtschaftBody.appendChild(stadtListe);

  // Werte je Land
  const landTitel = el('h3', 'ek-stats-section-title');
  landTitel.textContent = 'Werte je Land';
  wirtschaftBody.appendChild(landTitel);
  const landListe = el('div', 'ek-wirtschaft-liste', 'ek-wirtschaft-laender');
  for (const land of lage.laender) {
    const row = el('div', `ek-wirtschaft-row${land.isHuman ? ' is-own' : ''}`.trim(), `ek-wirtschaft-land-${land.nationId}`);
    const name = el('strong', 'ek-wirtschaft-row-name');
    name.textContent = land.isHuman ? `${land.name} (Du)` : land.name;
    const meta = el('span', 'ek-wirtschaft-row-meta');
    meta.textContent = `${formatPopulation(land.population)} Einwohner · ${formatNumber(land.betriebe)} Betriebe · ${formatNumber(land.staedte)} Städte · +${formatNumber(land.einkommenProTag)}/Tag`;
    row.append(name, meta);
    landListe.appendChild(row);
  }
  wirtschaftBody.appendChild(landListe);
}

$('ek-wirtschaft-close').addEventListener('click', closeOverlay);
ereignisBtn.addEventListener('click', () => {
  if (overlay === 'ereignisse') closeOverlay();
  else openOverlay('ereignisse');
});
$('ek-ereignisse-close').addEventListener('click', closeOverlay);
$('ek-meldungen-close').addEventListener('click', closeOverlay);

// --- Knöpfe ------------------------------------------------------------------
function togglePause(): void {
  if (mode !== 'game' || !state || state.winnerId) return;
  paused = !paused;
  aktualisiereAudioLage();
  updateHud();
}

// „Spiel starten“ im Startmenü: mit vorhandenem Spielstand einmal nachfragen, ob er überschrieben werden darf.
function starteNeuesSpielMitFrage(): void {
  const info =
    savedGameInfo ?? (savedGame ? {nationId: '', landName: '', tag: savedGame.tick + 1, gespeichertAm: null} : null);
  const frage = neuesSpielFrage(info);
  if (!frage) {
    startNewGame(startLandId);
    return;
  }
  startNeuFrageText.textContent = frage;
  startNeuFrage.hidden = false;
  $<HTMLButtonElement>('ek-start-neu-nein').focus();
}
startPlayBtn.addEventListener('click', starteNeuesSpielMitFrage);
$('ek-start-neu-ja').addEventListener('click', () => {
  startNeuFrageSchliessen();
  startNewGame(startLandId);
});
$('ek-start-neu-nein').addEventListener('click', () => {
  startNeuFrageSchliessen();
  startPlayBtn.focus();
});
continueBtn.addEventListener('click', continueGame);
diplomacyBtn.addEventListener('click', () => {
  if (overlay === 'diplomatie') closeOverlay();
  else openOverlay('diplomatie');
});
researchBtn.addEventListener('click', () => {
  if (overlay === 'forschung') closeOverlay();
  else openOverlay('forschung');
});
secretBtn.addEventListener('click', () => {
  if (overlay === 'geheimdienst') closeOverlay();
  else openOverlay('geheimdienst');
});
$('ek-geheimdienst-close').addEventListener('click', closeOverlay);
$('ek-diplomatie-close').addEventListener('click', closeOverlay);
$('ek-forschung-close').addEventListener('click', closeOverlay);
$('ek-bau-close').addEventListener('click', closeOverlay);
$('ek-armee-close').addEventListener('click', closeOverlay);
$('ek-aufgaben-close').addEventListener('click', closeOverlay);
$('ek-mehr-close').addEventListener('click', closeOverlay);
$('ek-shop-close').addEventListener('click', closeOverlay);
$('ek-trupp-close').addEventListener('click', () => {
  schliesseTruppWahl();
  syncWalkUi();
});
truppSheet.addEventListener('click', (e) => {
  if (e.target === truppSheet) {
    schliesseTruppWahl();
    syncWalkUi();
  }
});
$('ek-spawn-close').addEventListener('click', () => schliesseSpawnWahl());
spawnSheet.addEventListener('click', (e) => {
  if (e.target === spawnSheet) schliesseSpawnWahl();
});

// Rechte Rail: Einstellungen, Chat, Rangliste, Fokus, Ton.
function oeffneMehrPanel(art: 'einstellungen' | 'chat' | 'rangliste', btnId: string): void {
  if (overlay === art) {
    closeOverlay();
    return;
  }
  if (mode !== 'game' || !state) return;
  for (const id of ['ek-settings-btn', 'ek-chat-btn', 'ek-ranking-btn']) {
    document.getElementById(id)?.classList.toggle('is-active', id === btnId);
  }
  openOverlay(art);
}
$('ek-settings-btn').addEventListener('click', () => oeffneMehrPanel('einstellungen', 'ek-settings-btn'));
$('ek-chat-btn').addEventListener('click', () => oeffneMehrPanel('chat', 'ek-chat-btn'));
$('ek-ranking-btn').addEventListener('click', () => oeffneMehrPanel('rangliste', 'ek-ranking-btn'));

// Linke Rail: Bau, Armee, Aufgaben und Statistik öffnen ihre eigenen Panels.
function oeffneRailPanel(art: 'bau' | 'armee' | 'aufgaben' | 'statistik' | 'weltlage' | 'wirtschaft'): void {
  if (overlay === art) closeOverlay();
  else openOverlay(art);
}
buildBtn.addEventListener('click', () => oeffneRailPanel('bau'));
armyBtn.addEventListener('click', () => oeffneRailPanel('armee'));
tasksBtn.addEventListener('click', () => oeffneRailPanel('aufgaben'));
statsBtn.addEventListener('click', () => oeffneRailPanel('statistik'));
wirtschaftBtn.addEventListener('click', () => oeffneRailPanel('wirtschaft'));
shopBtn.addEventListener('click', () => {
  if (mode !== 'game' || !state) return;
  if (overlay === 'shop') closeOverlay();
  else openOverlay('shop');
});
weltlageBtn.addEventListener('click', () => oeffneRailPanel('weltlage'));
$('ek-weltlage-close').addEventListener('click', closeOverlay);
$('ek-wirtschaft-close').addEventListener('click', closeOverlay);

// Fokus: Kamera hinter den Avatar setzen (v9.0: auch aus der Kartenansicht – wechselt dorthin zurück).
$('ek-focus-btn').addEventListener('click', () => {
  const session = walkSession;
  if (!session) return;
  if (session.laufwelt.ansichtAktiv()) setzeKartenmodus(false);
  session.laufwelt.fokus();
});

// Ton-Knopf: schaltet Ton an/aus, speichert den Zustand; beim Einschalten gibt es ein leises Klick.
$('ek-sound-btn').addEventListener('click', () => {
  const an = tonUmschalten();
  if (an) tonSpielen('klick');
});
// v5.14: Ton-Knopf schon im Startmenü (merkt sich die Wahl, Ton startet erst nach Klick).
$('ek-start-ton').addEventListener('click', () => {
  const an = tonUmschalten();
  if (an) tonSpielen('klick');
});
$('ek-back-btn').addEventListener('click', () => {
  if (mode === 'game') {
    persistState();
  }
  showStartScreen();
});
pauseBtn.addEventListener('click', togglePause);
$('ek-result-new').addEventListener('click', () => {
  resultOverlay.hidden = true;
  // "Nochmal": neues Spiel mit demselben Land.
  const land = humanNationId ?? startLandId;
  startNewGame(land);
});
$('ek-result-start').addEventListener('click', () => {
  resultOverlay.hidden = true;
  showStartScreen();
});
helpBtn.addEventListener('click', () => {
  if (hilfeOffen) hilfeSchliessen();
  else hilfeOeffnen();
});
$('ek-help-close').addEventListener('click', hilfeSchliessen);
$('ek-help-ok').addEventListener('click', hilfeSchliessen);
helpOverlay.addEventListener('click', (e) => {
  if (e.target === helpOverlay) hilfeSchliessen();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && hilfeOffen) hilfeSchliessen();
  if (e.key === 'Escape' && spawnWahl) schliesseSpawnWahl();
  if (e.key === 'Escape' && truppWahl) {
    if (truppWahl.zielWaehlen) {
      truppWahl.zielWaehlen = false;
      truppZielBanner?.remove();
      truppZielBanner = null;
      renderTruppWahl();
      truppSheet.hidden = false;
    } else {
      schliesseTruppWahl();
    }
    syncWalkUi();
  }
});
$('ek-land-aktion-close').addEventListener('click', schliesseLandAktion);
// Panels schließen per Tippen daneben: Aktionsmenü, schwebende Panels (nicht die Leisten-Knöpfe).
document.addEventListener(
  'pointerdown',
  (e) => {
    const ziel = e.target as Element | null;
    if (landAktion && !ziel?.closest?.('.ek-land-card')) schliesseLandAktion();
    if (walkHud && walkHud.istOffen() && !ziel?.closest?.('.ekw-hud')) walkHud.setzeOffen(false);
    if (
      overlay &&
      !ziel?.closest?.('.ek-sheet:not([hidden]) .ek-sheet-card') &&
      !ziel?.closest?.('.ek-shop-card') &&
      !ziel?.closest?.('.ek-rail') &&
      !ziel?.closest?.('.ek-topbar') &&
      !ziel?.closest?.('.ek-land-card') &&
      !ziel?.closest?.('#ek-diplo-meldungen')
    ) {
      closeOverlay();
    }
  },
  true,
);
window.addEventListener('resize', () => {
  if (mapSection.hidden) return;
  tutorialAnzeige.aktualisiereHoehe();
  if (mode === 'game') updateHud();
  // Diagramm im Statistik-Panel an die neue Breite anpassen.
  if (overlay === 'statistik') renderOverlay();
});
window.addEventListener('orientationchange', () => {
  if (mapSection.hidden) return;
  window.setTimeout(() => {
    tutorialAnzeige.aktualisiereHoehe();
    if (mode === 'game') updateHud();
    if (overlay === 'statistik') renderOverlay();
  }, 120);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'game' && state) persistState();
});
starteMehrspielerUi();
window.addEventListener('beforeunload', () => {
  if (mode === 'game' && state) persistState();
});
window.addEventListener('pagehide', () => {
  if (mode === 'game' && state) persistState();
});

// --- Start -------------------------------------------------------------------
const initialLoad = ladeSpielstand(storage, HUMAN_PLAYER_ID);
if (initialLoad.status === 'ok') {
  savedGame = initialLoad.state;
  savedGameInfo = initialLoad.info;
  savedVerlauf = initialLoad.verlauf;
  savedTutorial = initialLoad.tutorial;
} else if (initialLoad.status === 'invalid') {
  savedGame = null;
  savedGameInfo = null;
  savedVerlauf = [];
  savedTutorial = null;
  saveHint.hidden = false;
  saveHint.textContent = initialLoad.hinweis;
}
// Standard (Normal) beim ersten Start gleich im Browser ablegen.
speichereSpielstufe(storage, spielstufe);
renderSpielstufe();
renderSchwierigkeit();
befuelleServerListe();
showStartScreen();
