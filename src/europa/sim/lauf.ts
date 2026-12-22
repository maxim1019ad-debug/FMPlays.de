// Europa-Krone – Automatik-Spieler: laesst den Test-Spieler als Deutschland spielen,
// misst Geld, Staedte, Truppen, Kriege, Eroberungen und Leerlauf-Tage.
// Reine Logik: kein DOM, kein Netzwerk, fester Zufall ueber Seed.
import type {GameState} from '../core/types';
import {createGame, stepTick} from '../core/state';
import {totalUnits} from '../core/balance';
import {buildGameSetup} from '../game/setup';
import {schwierigkeitAnwenden, type Schwierigkeit} from '../actions/spielstart';
import {alleKiZuege} from '../ai';
import {mulberry32, seedZahl} from '../ai/zufall';
import {truppenAnzahl} from '../game/spielende';
import {spieleTestSpielerZug, type SpielerZugErgebnis} from './testSpieler';

export const SIM_STANDARD_TAGE = 100;
export const SIM_STANDARD_LAND = 'DE';
export const SIM_STANDARD_SCHWIERIGKEIT: Schwierigkeit = 'mittel';
/** Feste Seeds der drei Durchlaeufe. */
export const SIM_SEEDS = [11, 22, 33] as const;
/** Tage, an denen Geld, Staedte und Truppen notiert werden. */
export const SIM_MESSTAGE = [10, 25, 50, 75, 100] as const;

export interface SimOptionen {
  seed: number | string;
  tage?: number;
  landId?: string;
  schwierigkeit?: Schwierigkeit;
  /** Frieden erlauben (Standard true); false = Test-Spieler kaempft jeden Krieg zu Ende. */
  friedenErlaubt?: boolean;
}

export interface TagesWert {
  geld: number;
  staedte: number;
  truppen: number;
}

export interface SimErgebnis {
  seed: string;
  landId: string;
  landName: string;
  schwierigkeit: Schwierigkeit;
  tage: number;
  /** Werte an den Messtagen (Schluessel = Tag). */
  verlauf: Record<number, TagesWert>;
  endGeld: number;
  endStaedte: number;
  endTruppen: number;
  /** Sieger am Ende oder null, wenn das Spiel noch laeuft. */
  gewinnerId: string | null;
  gewinnerName: string | null;
  spielerAusgeschiedenTag: number | null;
  /** Vom Test-Spieler erklaerte Kriege. */
  kriegeErklaert: number;
  /** Alle Kriegserklaerungen im Spiel (Spieler + KI). */
  kriegeGesamt: number;
  /** Friedensschluesse im Spiel. */
  friedenGesamt: number;
  friedensAngeboteSpieler: number;
  friedensAnnahmenSpieler: number;
  /** Aktive Kriege des Spielers am Ende. */
  kriegeAktuell: number;
  angriffeSpieler: number;
  verlegungenSpieler: number;
  eroberungenSpieler: number;
  eroberungenKi: number;
  /** Städte, die der Spieler an die KI verloren hat. */
  verlusteSpieler: number;
  /** Kriege, die die KI gegen den Spieler erklärt hat. */
  kriegeGegenSpieler: number;
  /** Tage ohne ein einziges neues Ereignis. */
  leerlaufTage: number;
  laengsteLeerlaufSerie: number;
  leerlaufTageListe: number[];
  dauerMs: number;
}

function zaehleStaedte(state: GameState, nationId: string): number {
  let count = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) count += 1;
  }
  return count;
}

/** Ein Durchlauf: der Test-Spieler fuehrt Deutschland, alle anderen Laender die KI. */
export function simuliereDurchlauf(optionen: SimOptionen): SimErgebnis {
  const start = performance.now();
  const tage = optionen.tage ?? SIM_STANDARD_TAGE;
  const landId = optionen.landId ?? SIM_STANDARD_LAND;
  const schwierigkeit = optionen.schwierigkeit ?? SIM_STANDARD_SCHWIERIGKEIT;
  const seed = String(optionen.seed);
  const rng = mulberry32(seedZahl(seed, 'testspieler', landId));

  const state = createGame(buildGameSetup(landId));
  schwierigkeitAnwenden(state, schwierigkeit, seed);
  const nation = state.nations[landId];

  const verlauf: Record<number, TagesWert> = {};
  const leerlaufTageListe: number[] = [];
  let laengsteSerie = 0;
  let serie = 0;
  let eroberungenSpieler = 0;
  let eroberungenKi = 0;
  let verlusteSpieler = 0;
  let kriegeGegenSpieler = 0;
  let kriegeErklaert = 0;
  let kriegeGesamt = 0;
  let friedenGesamt = 0;
  let friedensAngeboteSpieler = 0;
  let friedensAnnahmenSpieler = 0;
  let angriffeSpieler = 0;
  let verlegungenSpieler = 0;
  let spielerAusgeschiedenTag: number | null = null;

  for (let tag = 1; tag <= tage; tag++) {
    if (state.winnerId) break;

    // 1) Zug des Test-Spielers (nur solange Deutschland dabei ist).
    if (nation.active) {
      const zug: SpielerZugErgebnis = spieleTestSpielerZug(state, landId, rng, {
        friedenErlaubt: optionen.friedenErlaubt,
      });
      kriegeErklaert += zug.kriegeErklaert;
      friedensAngeboteSpieler += zug.friedenAngebote;
      friedensAnnahmenSpieler += zug.friedenAngenommen;
      angriffeSpieler += zug.angriffe;
      verlegungenSpieler += zug.verlegungen;
    }

    // 2) Spieltag: Regeln, Wirtschaft, Kampf, KI-Kernregeln.
    stepTick(state);

    // 3) Regel-Bot der KI-Laender (wie im echten Spiel; Deutschland bleibt aussen vor).
    if (!state.winnerId && state.nations[landId]?.active) {
      alleKiZuege(state, landId, {seed});
    }

    // 4) Ereignisse dieses Tages auszaehlen.
    let neueEreignisse = 0;
    for (const event of state.events) {
      if (event.tick !== tag) continue;
      neueEreignisse += 1;
      if (event.type === 'capture') {
        if (event.actorId === landId) eroberungenSpieler += 1;
        else eroberungenKi += 1;
        if (event.targetId === landId) verlusteSpieler += 1;
      } else if (event.type === 'war' && event.text.includes('erklärt')) {
        kriegeGesamt += 1;
        if (event.targetId === landId) kriegeGegenSpieler += 1;
      } else if (event.type === 'peace' && event.text.includes('schließen Frieden')) {
        friedenGesamt += 1;
      }
    }
    if (neueEreignisse === 0) {
      leerlaufTageListe.push(tag);
      serie += 1;
      if (serie > laengsteSerie) laengsteSerie = serie;
    } else {
      serie = 0;
    }

    if (nation && !nation.active && spielerAusgeschiedenTag === null) {
      spielerAusgeschiedenTag = tag;
    }

    if ((SIM_MESSTAGE as readonly number[]).includes(tag)) {
      verlauf[tag] = {
        geld: nation.active ? nation.money : 0,
        staedte: zaehleStaedte(state, landId),
        truppen: nation.active ? truppenAnzahl(state, landId) : 0,
      };
    }
  }

  const winner = state.winnerId ? state.nations[state.winnerId] : null;
  const dauerMs = performance.now() - start;
  return {
    seed,
    landId,
    landName: nation.name,
    schwierigkeit,
    tage,
    verlauf,
    endGeld: nation.active ? nation.money : 0,
    endStaedte: zaehleStaedte(state, landId),
    endTruppen: nation.active ? truppenAnzahl(state, landId) : 0,
    gewinnerId: state.winnerId,
    gewinnerName: winner ? winner.name : null,
    spielerAusgeschiedenTag,
    kriegeErklaert,
    kriegeGesamt,
    friedenGesamt,
    friedensAngeboteSpieler,
    friedensAnnahmenSpieler,
    kriegeAktuell: kriegeAktuellFuerSpieler(state, landId),
    angriffeSpieler,
    verlegungenSpieler,
    eroberungenSpieler,
    eroberungenKi,
    verlusteSpieler,
    kriegeGegenSpieler,
    leerlaufTage: leerlaufTageListe.length,
    laengsteLeerlaufSerie: laengsteSerie,
    leerlaufTageListe,
    dauerMs,
  };
}

function kriegeAktuellFuerSpieler(state: GameState, nationId: string): number {
  let count = 0;
  for (const relation of Object.values(state.relations)) {
    if (relation.status !== 'war') continue;
    if (relation.a !== nationId && relation.b !== nationId) continue;
    const other = relation.a === nationId ? relation.b : relation.a;
    if (state.nations[other]?.active) count += 1;
  }
  return count;
}

/** Drei Durchlaeufe mit den festen Seeds (Standard: 11, 22, 33). */
export function simuliereDreiDurchlaeufe(
  optionen: Omit<SimOptionen, 'seed'> & {seeds?: readonly (number | string)[]} = {},
): SimErgebnis[] {
  const seeds = optionen.seeds ?? SIM_SEEDS;
  return seeds.map((seed) => simuliereDurchlauf({...optionen, seed}));
}

/** Kurze Kennzahl ueber die Truppen aller eigenen Staedte (nur Hilfsfunktion fuer Tests). */
export function truppenInStaedten(state: GameState, nationId: string): number {
  let sum = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) sum += totalUnits(city.units);
  }
  return sum;
}
