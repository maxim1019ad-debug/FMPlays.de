// Europa-Krone – Zufallsereignisse: Planung, Start, Dauer, Ende, Wirkung und Spielstand.
// Deterministisch (kein Math.random), trifft Spieler und KI nach denselben Regeln.
import type {CityState, GameState} from '../core/types';
import {nextId, pushEvent} from '../core/types';
import {MIN_DEFENSE_LEVEL, TECH_BY_ID, TECHS} from '../core/balance';
import {countNationCities, nationWarCount} from '../core/economy';
import {erobereStadt} from '../game/eroberung';
import {mulberry32, seedZahl} from '../ai/zufall';
import type {AktivesEreignis, EreignisArt, EreignisStand} from './typen';
import {EREIGNIS_ARTEN} from './typen';
import {
  AUFSTAND_MAX_VERTRAUEN,
  AUFSTAND_RUECKGABE_SCHWELLE,
  AUFSTAND_VERTEIDIGUNG_MINUS,
  DUERRE_EINKOMMEN_PCT,
  EREIGNIS_DEFINITIONEN,
  FLUCHT_BEVOELKERUNG_PCT,
  FLUCHT_FAKTOR_PCT,
  GOLDFUND_MAX,
  GOLDFUND_MIN,
  GRIFFWELLE_FAKTOR_PCT,
  HANDELSTAG_MAX,
  HANDELSTAG_PRO_ROUTE,
  HUNGERSNOT_EINKOMMEN_PCT,
  HUNGERSNOT_MAX_GELD,
  MAX_ABSTAND_TAGE,
  MAX_AKTIVE_EREIGNISSE,
  MIN_ABSTAND_TAGE,
  PARADE_MACHT_PRO_TAG,
  TECHNIK_RABATT_PCT,
  UNWETTER_HAFEN_PCT,
  ereignisTitel,
} from './definitionen';
import {aufstandKandidaten, istNordland, istSuedland, istWinter, vertrauenZwischen} from './region';

export interface StartOptionen {
  /** Stadt fuer Aufstand oder Erdbeben. */
  cityId?: string;
  /** Technik fuer Technikdurchbruch (sonst wuerfelt der Zufall eine offene Technik). */
  techId?: string;
  /** Fester Wurf 0..1 fuer den Aufstand (Stadt zurueck, wenn kleiner als die Schwelle). */
  wurf?: number;
  /** Zufallsgenerator; Standard ist ein fester Generator aus Spielstand und Tag. */
  rng?: () => number;
}

export interface EreignisWahl {
  art: EreignisArt;
  nationId: string;
  cityId?: string;
}

/** Stabiler Zufall aus Spielstand, Tag und Zweck (deterministisch). */
function standardRng(state: GameState, zweck: string): () => number {
  const stand = state.ereignisse;
  return mulberry32(seedZahl('ereignis', state.tick, stand?.zaehler ?? 0, state.nextId, zweck));
}

/** Ein frischer Stand: keine laufenden Folgen, naechstes Ereignis in 8 Tagen. */
export function leererEreignisStand(tick = 0): EreignisStand {
  return {aktiv: [], naechsterTick: tick + MIN_ABSTAND_TAGE, letzteArt: null, zaehler: 0};
}

/** Stellt sicher, dass der Spielstand einen brauchbaren Ereignisstand hat (alte Staende: leer). */
export function ensureEreignisse(state: GameState): EreignisStand {
  if (!state.ereignisse || typeof state.ereignisse !== 'object' || Array.isArray(state.ereignisse)) {
    state.ereignisse = leererEreignisStand(state.tick);
  }
  const stand = state.ereignisse;
  if (!Array.isArray(stand.aktiv)) stand.aktiv = [];
  if (typeof stand.naechsterTick !== 'number' || !Number.isFinite(stand.naechsterTick)) {
    stand.naechsterTick = state.tick + MIN_ABSTAND_TAGE;
  }
  if (stand.letzteArt !== null && !EREIGNIS_ARTEN.includes(stand.letzteArt)) stand.letzteArt = null;
  if (typeof stand.zaehler !== 'number' || !Number.isFinite(stand.zaehler) || stand.zaehler < 0) stand.zaehler = 0;
  stand.zaehler = Math.floor(stand.zaehler);
  stand.naechsterTick = Math.floor(stand.naechsterTick);
  return stand;
}

/** Bereinigt den Ereignisstand beim Laden: alte Staende ohne Feld starten mit leerer Liste. */
export function sanitizeEreignisse(state: GameState): EreignisStand {
  const roh = (state as {ereignisse?: unknown}).ereignisse;
  const stand = leererEreignisStand(state.tick);
  if (typeof roh === 'object' && roh !== null && !Array.isArray(roh)) {
    const r = roh as Partial<EreignisStand>;
    if (typeof r.naechsterTick === 'number' && Number.isFinite(r.naechsterTick) && r.naechsterTick >= 0) {
      stand.naechsterTick = Math.floor(r.naechsterTick);
    }
    if (typeof r.letzteArt === 'string' && EREIGNIS_ARTEN.includes(r.letzteArt as EreignisArt)) {
      stand.letzteArt = r.letzteArt as EreignisArt;
    }
    if (typeof r.zaehler === 'number' && Number.isFinite(r.zaehler) && r.zaehler >= 0) {
      stand.zaehler = Math.floor(r.zaehler);
    }
    if (Array.isArray(r.aktiv)) {
      for (const eintragRoh of r.aktiv) {
        if (stand.aktiv.length >= MAX_AKTIVE_EREIGNISSE) break;
        const e = eintragRoh as Partial<AktivesEreignis> | null;
        if (!e || typeof e !== 'object') continue;
        if (typeof e.art !== 'string' || !EREIGNIS_ARTEN.includes(e.art as EreignisArt)) continue;
        if (typeof e.nationId !== 'string' || !state.nations[e.nationId]) continue;
        if (typeof e.id !== 'string' || e.id.length === 0) continue;
        const startTick = typeof e.startTick === 'number' && Number.isFinite(e.startTick) ? Math.floor(e.startTick) : state.tick;
        const endTick = typeof e.endTick === 'number' && Number.isFinite(e.endTick) ? Math.floor(e.endTick) : startTick;
        if (endTick < state.tick) continue;
        if (EREIGNIS_DEFINITIONEN[e.art as EreignisArt].sofort) continue;
        const sauber: AktivesEreignis = {id: e.id, art: e.art as EreignisArt, nationId: e.nationId, startTick, endTick};
        if (typeof e.cityId === 'string' && state.cities[e.cityId]) sauber.cityId = e.cityId;
        if (typeof e.techId === 'string' && TECH_BY_ID[e.techId]) sauber.techId = e.techId;
        if (typeof e.wurf === 'number' && Number.isFinite(e.wurf)) sauber.wurf = Math.min(1, Math.max(0, e.wurf));
        stand.aktiv.push(sauber);
      }
    }
  }
  state.ereignisse = stand;
  return stand;
}

/** Laufende Folgen, die heute noch wirken. */
export function aktiveEreignisse(state: GameState): AktivesEreignis[] {
  const stand = ensureEreignisse(state);
  return stand.aktiv.filter((eintrag) => eintrag.endTick >= state.tick);
}

/** Restlaufzeit in Tagen (mindestens 0). */
export function restTage(state: GameState, eintrag: AktivesEreignis): number {
  return Math.max(0, eintrag.endTick - state.tick + 1);
}

/** Kurzer Wirkungstext fuer die Anzeige (mit Stadt oder Technik, wenn passend). */
export function ereignisWirkungText(state: GameState, eintrag: AktivesEreignis): string {
  const def = EREIGNIS_DEFINITIONEN[eintrag.art];
  if (eintrag.art === 'technikdurchbruch' && eintrag.techId) {
    const tech = TECH_BY_ID[eintrag.techId];
    if (tech) return `${tech.name} kostet ${TECHNIK_RABATT_PCT} % weniger`;
  }
  if (eintrag.art === 'aufstand' && eintrag.cityId) {
    const city = state.cities[eintrag.cityId];
    if (city) return `${city.name}: ${def.wirkung}`;
  }
  return def.wirkung;
}

function offeneTechnologien(technologies: readonly string[]): string[] {
  return TECHS.filter((tech) => !technologies.includes(tech.id)).map((tech) => tech.id);
}

function hatHafenstadt(state: GameState, nationId: string): boolean {
  return Object.values(state.cities).some((city) => city.ownerId === nationId && city.harbor);
}

/** Erfuellt diese Nation (und ggf. Stadt) gerade die Bedingung fuer ein Ereignis? */
export function bedingungErfuellt(state: GameState, art: EreignisArt, nationId: string, cityId?: string): boolean {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return false;
  const hatStaedte = countNationCities(state, nationId) > 0;
  switch (art) {
    case 'grippewelle':
    case 'goldfund':
    case 'fluechtlingsstrom':
    case 'militaerparade':
      return hatStaedte;
    case 'duerre':
      return hatStaedte && istSuedland(nation.countryId);
    case 'wintersturm':
      return hatStaedte && (istNordland(nation.countryId) || istWinter(state.tick));
    case 'aufstand':
      return aufstandKandidaten(state, nationId).some((city) => cityId === undefined || city.id === cityId);
    case 'guterHandelstag':
      return (state.wirtschaft?.routes ?? []).some((route) => route.nationId === nationId);
    case 'erdbeben':
      return Object.values(state.cities).some(
        (city) => city.ownerId === nationId && city.level > 1 && (cityId === undefined || city.id === cityId),
      );
    case 'technikdurchbruch':
      return offeneTechnologien(nation.technologies).length > 0;
    case 'unwetter':
      return hatHafenstadt(state, nationId);
    case 'hungersnot':
      return nationWarCount(state, nationId) > 0 && nation.money < HUNGERSNOT_MAX_GELD;
    default:
      return false;
  }
}

/** Waehlt ein Ereignis und ein passendes Land (fair ueber alle aktiven Nationen). */
export function waehleEreignis(state: GameState, rng: () => number): EreignisWahl | null {
  const stand = ensureEreignisse(state);
  const kandidaten: EreignisWahl[] = [];
  const nationen = Object.values(state.nations)
    .filter((nation) => nation.active)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const nation of nationen) {
    for (const art of EREIGNIS_ARTEN) {
      if (art === stand.letzteArt) continue;
      if (!bedingungErfuellt(state, art, nation.id)) continue;
      if (art === 'aufstand') {
        for (const city of aufstandKandidaten(state, nation.id)) {
          kandidaten.push({art, nationId: nation.id, cityId: city.id});
        }
      } else if (art === 'erdbeben') {
        const staedte = Object.values(state.cities)
          .filter((city) => city.ownerId === nation.id && city.level > 1)
          .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        for (const city of staedte) kandidaten.push({art, nationId: nation.id, cityId: city.id});
      } else {
        kandidaten.push({art, nationId: nation.id});
      }
    }
  }
  if (kandidaten.length === 0) return null;
  const index = Math.min(kandidaten.length - 1, Math.floor(rng() * kandidaten.length));
  return kandidaten[index];
}

/**
 * Startet ein Ereignis fuer eine Nation und wendet die Wirkung an.
 * Liefert den Eintrag (bei einmaligen Ereignissen nicht in der Liste der laufenden Folgen).
 */
export function starteEreignis(
  state: GameState,
  art: EreignisArt,
  nationId: string,
  optionen: StartOptionen = {},
): AktivesEreignis | null {
  const stand = ensureEreignisse(state);
  const nation = state.nations[nationId];
  const def = EREIGNIS_DEFINITIONEN[art];
  if (!nation || !nation.active || !def) return null;
  if (!def.sofort && stand.aktiv.length >= MAX_AKTIVE_EREIGNISSE) return null;
  const rng = optionen.rng ?? standardRng(state, `start-${art}`);

  let city: CityState | undefined;
  let techId: string | undefined;
  if (art === 'aufstand') {
    const kandidaten = aufstandKandidaten(state, nationId);
    city = optionen.cityId ? kandidaten.find((eintrag) => eintrag.id === optionen.cityId) : kandidaten[0];
    if (!city) return null;
  } else if (art === 'erdbeben') {
    const kandidaten = Object.values(state.cities)
      .filter((eintrag) => eintrag.ownerId === nationId && eintrag.level > 1)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (kandidaten.length === 0) return null;
    if (optionen.cityId) {
      city = kandidaten.find((eintrag) => eintrag.id === optionen.cityId);
    } else {
      city = kandidaten[Math.min(kandidaten.length - 1, Math.floor(rng() * kandidaten.length))];
    }
    if (!city) return null;
  }
  if (!bedingungErfuellt(state, art, nationId, city?.id)) return null;

  let text = '';
  let betrag: number | undefined;
  let wurf: number | undefined;
  switch (art) {
    case 'grippewelle':
      text = `Grippewelle in ${nation.name}: Truppen wachsen ${def.dauer} Tage ${100 - GRIFFWELLE_FAKTOR_PCT} % langsamer.`;
      break;
    case 'duerre':
      text = `Große Dürre in ${nation.name}: Betriebe bringen ${def.dauer} Tage ${DUERRE_EINKOMMEN_PCT} % weniger ein.`;
      break;
    case 'wintersturm':
      text = `Wintersturm in ${nation.name}: Züge und Angriffe dauern ${def.dauer} Tage 1 Tag länger.`;
      break;
    case 'aufstand': {
      if (!city) return null;
      city.defense = Math.max(MIN_DEFENSE_LEVEL, city.defense - AUFSTAND_VERTEIDIGUNG_MINUS);
      wurf = optionen.wurf ?? rng();
      text = `Aufstand in ${city.name} (${nation.name}): Verteidigung sinkt auf ${city.defense}, die Stadt wackelt (${def.dauer} Tage).`;
      break;
    }
    case 'goldfund':
      betrag = GOLDFUND_MIN + Math.floor(rng() * (GOLDFUND_MAX - GOLDFUND_MIN + 1));
      nation.money += betrag;
      text = `Goldfund in ${nation.name}: +${betrag} Geld.`;
      break;
    case 'guterHandelstag': {
      const routen = (state.wirtschaft?.routes ?? []).filter((route) => route.nationId === nationId).length;
      if (routen <= 0) return null;
      betrag = Math.min(HANDELSTAG_MAX, HANDELSTAG_PRO_ROUTE * routen);
      nation.money += betrag;
      text = `Guter Handelstag in ${nation.name}: Handelsrouten bringen +${betrag} Geld.`;
      break;
    }
    case 'erdbeben': {
      if (!city) return null;
      city.level = Math.max(1, city.level - 1);
      text = `Erdbeben in ${city.name} (${nation.name}): Stadtstufe sinkt auf ${city.level}.`;
      break;
    }
    case 'fluechtlingsstrom': {
      for (const eigene of Object.values(state.cities)) {
        if (eigene.ownerId !== nationId) continue;
        eigene.population = Math.max(0, Math.floor((eigene.population * (100 - FLUCHT_BEVOELKERUNG_PCT)) / 100));
      }
      text = `Flüchtlingsstrom in ${nation.name}: ${FLUCHT_BEVOELKERUNG_PCT} % weniger Einwohner, ${def.dauer} Tage ${FLUCHT_FAKTOR_PCT - 100} % mehr Truppen.`;
      break;
    }
    case 'technikdurchbruch': {
      const offen = offeneTechnologien(nation.technologies);
      if (offen.length === 0) return null;
      if (optionen.techId) {
        if (!offen.includes(optionen.techId)) return null;
        techId = optionen.techId;
      } else {
        techId = offen[Math.min(offen.length - 1, Math.floor(rng() * offen.length))];
      }
      const tech = TECH_BY_ID[techId];
      text = `Technikdurchbruch in ${nation.name}: ${tech.name} kostet ${def.dauer} Tage ${TECHNIK_RABATT_PCT} % weniger.`;
      break;
    }
    case 'unwetter':
      text = `Unwetter auf See in ${nation.name}: Häfen bringen ${def.dauer} Tage ${UNWETTER_HAFEN_PCT} % weniger ein.`;
      break;
    case 'militaerparade':
      text = `Militärparade in ${nation.name}: ${def.dauer} Tage +${PARADE_MACHT_PRO_TAG} Macht pro Tag.`;
      break;
    case 'hungersnot':
      text = `Hungersnot in ${nation.name}: Erträge sinken ${def.dauer} Tage um ${HUNGERSNOT_EINKOMMEN_PCT} %.`;
      break;
    default:
      return null;
  }

  stand.zaehler += 1;
  stand.letzteArt = art;
  const id = nextId(state, 'ereignis');
  pushEvent(state, 'ereignis', text, {actorId: nationId, ...(city ? {cityId: city.id} : {})});

  const eintrag: AktivesEreignis = {
    id,
    art,
    nationId,
    startTick: state.tick,
    endTick: state.tick + Math.max(0, def.dauer - 1),
  };
  if (city) eintrag.cityId = city.id;
  if (techId) eintrag.techId = techId;
  if (wurf !== undefined) eintrag.wurf = wurf;
  if (!def.sofort) stand.aktiv.push(eintrag);
  return eintrag;
}

/** Beendet eine Folge: Aufstand kann die Stadt zurueckgeben, dann kurze Meldung. */
function beendeEreignis(state: GameState, eintrag: AktivesEreignis): void {
  if (
    eintrag.art === 'aufstand' &&
    eintrag.cityId &&
    eintrag.wurf !== undefined &&
    eintrag.wurf < AUFSTAND_RUECKGABE_SCHWELLE
  ) {
    const city = state.cities[eintrag.cityId];
    if (city && city.ownerId === eintrag.nationId && city.countryId !== city.ownerId) {
      const ursprung = state.nations[city.countryId];
      const besitzer = state.nations[city.ownerId];
      const belagert = state.battles.some((battle) => battle.cityId === city.id);
      if (
        ursprung &&
        ursprung.active &&
        besitzer &&
        besitzer.active &&
        !belagert &&
        countNationCities(state, besitzer.id) > 1 &&
        vertrauenZwischen(state, besitzer.id, ursprung.id) < AUFSTAND_MAX_VERTRAUEN
      ) {
        erobereStadt(state, city.id, ursprung.id, {...city.units}, besitzer.id);
        pushEvent(state, 'ereignis', `${city.name} kehrt nach dem Aufstand zu ${ursprung.name} zurück.`, {
          actorId: ursprung.id,
          targetId: besitzer.id,
          cityId: city.id,
        });
      }
    }
  }
  const nation = state.nations[eintrag.nationId];
  if (nation) {
    pushEvent(state, 'ereignis', `${nation.name}: ${ereignisTitel(eintrag.art)} ist vorbei.`, {
      actorId: nation.id,
      ...(eintrag.cityId ? {cityId: eintrag.cityId} : {}),
    });
  }
}

/** Ein Spieltag: abgelaufene Folgen beenden, bei Faelligkeit ein neues Ereignis starten. */
export function schrittEreignisse(state: GameState): void {
  const stand = ensureEreignisse(state);
  const weiter: AktivesEreignis[] = [];
  for (const eintrag of stand.aktiv) {
    if (eintrag.endTick < state.tick) beendeEreignis(state, eintrag);
    else weiter.push(eintrag);
  }
  stand.aktiv = weiter;

  if (state.tick < stand.naechsterTick || stand.aktiv.length >= MAX_AKTIVE_EREIGNISSE) return;
  const rng = standardRng(state, 'plan');
  let gestartet: AktivesEreignis | null = null;
  for (let versuch = 0; versuch < 3 && !gestartet; versuch++) {
    const wahl = waehleEreignis(state, rng);
    if (!wahl) break;
    gestartet = starteEreignis(state, wahl.art, wahl.nationId, {cityId: wahl.cityId, rng});
  }
  if (gestartet) {
    stand.naechsterTick =
      state.tick + MIN_ABSTAND_TAGE + Math.floor(rng() * (MAX_ABSTAND_TAGE - MIN_ABSTAND_TAGE + 1));
  } else {
    // Nichts passendes gefunden: in zwei Tagen noch einmal versuchen.
    stand.naechsterTick = state.tick + 2;
  }
}
