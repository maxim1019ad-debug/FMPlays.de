// Europa-Krone – Gefechte eines Spieltags (v4.3): reine Rechen-Helfer, ohne DOM.
// Kein Kampfsystem: liest nur das Ergebnis von stepTick (core/state.ts) und beschreibt,
// wo in diesem Tick gekaempft wurde, wer beteiligt war und welche Toene dazu gehoeren.
import type {GameEvent, GameState} from '../core/types';
import type {GefechtTon} from '../audio/ereignisse';

/** Stand vor dem Tick: Besitzer aller Staedte, eigene Staedte und eigene Angriffe, die ankommen. */
export interface GefechtsVorzustand {
  besitzer: Record<string, string>;
  eigeneStaedte: string[];
  eigeneAngriffe: {id: string; fromCityId: string; toCityId: string}[];
  /** Eigene Schlachten, die vor diesem Tick schon liefen (mehrere Runden). */
  eigeneSchlachten: string[];
}

/** Ein Gefecht (oder eine Eroberung ohne Gegenwehr) an einer Stadt in diesem Tick. */
export interface GefechtEintrag {
  cityId: string;
  /** 'eigen' = eigene Truppen greifen an; 'fremd' = unsere Stadt wird angegriffen. */
  seite: 'eigen' | 'fremd';
  angreiferId: string;
  verteidigerId: string;
  /** true = in diesem Tick wurde gekaempft (Schlacht begonnen oder eine Runde geschlagen). */
  kampf: boolean;
  /** true = die Stadt hat in diesem Tick den Besitzer gewechselt. */
  erobert: boolean;
  besitzerNachher: string;
  /** true = die Schlacht laeuft nach diesem Tick weiter (weitere Runden). */
  schlachtLaeuft: boolean;
  /** Toene fuer dieses Gefecht: Angriff, Treffer, Eroberung, Verlust. */
  toene: GefechtTon[];
}

/** Merkt sich vor dem Tick, wem welche Stadt gehoert und welche eigenen Angriffe gerade ankommen. */
export function gefechtsVorzustand(state: GameState, humanNationId: string | null): GefechtsVorzustand {
  const besitzer: Record<string, string> = {};
  const eigeneStaedte: string[] = [];
  const eigeneAngriffe: {id: string; fromCityId: string; toCityId: string}[] = [];
  const eigeneSchlachten: string[] = [];
  for (const city of Object.values(state.cities)) {
    besitzer[city.id] = city.ownerId;
    if (humanNationId && city.ownerId === humanNationId) eigeneStaedte.push(city.id);
  }
  if (humanNationId) {
    for (const battle of state.battles) {
      if (battle.attackerId === humanNationId && battle.defenderId !== humanNationId) eigeneSchlachten.push(battle.cityId);
    }
  }
  if (humanNationId) {
    for (const mission of state.missions) {
      if (mission.nationId === humanNationId && mission.kind === 'attack' && mission.ticksLeft <= 1) {
        eigeneAngriffe.push({id: mission.id, fromCityId: mission.fromCityId, toCityId: mission.toCityId});
      }
    }
  }
  return {besitzer, eigeneStaedte, eigeneAngriffe, eigeneSchlachten};
}

/** true, wenn in den neuen Ereignissen eine Schlachtrunde an dieser Stadt geschlagen wurde. */
function rundeImStadt(ereignisse: readonly GameEvent[], cityId: string): boolean {
  return ereignisse.some((e) => e.type === 'combat' && e.cityId === cityId && e.text.startsWith('Schlacht um '));
}

/**
 * Wertet die Gefechte eines Ticks aus (nach stepTick): eigene Angriffe, die angekommen sind,
 * und fremde Angriffe auf eigene Staedte (Schlacht begonnen, Runde geschlagen oder Stadt verloren).
 */
export function gefechteImTick(
  state: GameState,
  humanNationId: string | null,
  vorher: GefechtsVorzustand,
  ereignisse: readonly GameEvent[] = [],
): GefechtEintrag[] {
  const ergebnis: GefechtEintrag[] = [];
  if (!humanNationId) return ergebnis;
  const gesehen = new Set<string>();

  // 1) Eigene Angriffe, die in diesem Tick ankamen, und eigene Schlachten, die weiterlaufen.
  const eigene: {cityId: string; ankunft: boolean}[] = [
    ...vorher.eigeneAngriffe.map((a) => ({cityId: a.toCityId, ankunft: true})),
    ...vorher.eigeneSchlachten.map((cityId) => ({cityId, ankunft: false})),
  ];
  for (const {cityId, ankunft} of eigene) {
    const city = state.cities[cityId];
    if (!city || gesehen.has(city.id)) continue;
    const verteidigerId = vorher.besitzer[city.id] ?? city.ownerId;
    if (verteidigerId === humanNationId) continue; // inzwischen eigene Stadt: kein Gefecht
    const erobert = city.ownerId === humanNationId;
    const laeuft = state.battles.some((b) => b.cityId === city.id && b.attackerId === humanNationId);
    const runde = rundeImStadt(ereignisse, city.id);
    const kampf = ankunft ? laeuft || runde : runde || laeuft || erobert;
    if (!ankunft && !kampf) continue;
    const toene: GefechtTon[] = [];
    if (ankunft) toene.push('angriff');
    if (kampf) toene.push('treffer');
    // Ergebnis-Ton erst, wenn die Schlacht entschieden ist (nicht bei weiterlaufenden Runden).
    if (!laeuft) toene.push(erobert ? 'eroberung' : 'verlust');
    gesehen.add(city.id);
    ergebnis.push({
      cityId: city.id,
      seite: 'eigen',
      angreiferId: humanNationId,
      verteidigerId,
      kampf,
      erobert,
      besitzerNachher: city.ownerId,
      schlachtLaeuft: laeuft,
      toene,
    });
  }

  // 2) Fremde Angriffe auf eigene Staedte.
  for (const cityId of vorher.eigeneStaedte) {
    if (gesehen.has(cityId)) continue;
    const city = state.cities[cityId];
    if (!city) continue;
    const verloren = city.ownerId !== humanNationId;
    const schlacht = state.battles.find((b) => b.cityId === cityId && b.defenderId === humanNationId) ?? null;
    const runde = rundeImStadt(ereignisse, cityId);
    if (!schlacht && !runde && !verloren) continue;
    const angreiferId = schlacht?.attackerId ?? (verloren ? city.ownerId : '');
    if (!angreiferId) continue;
    const ankunft = verloren || runde || (schlacht !== null && schlacht.startTick === state.tick);
    const toene: GefechtTon[] = [];
    if (ankunft) toene.push('angriff');
    if (runde) toene.push('treffer');
    if (verloren) toene.push('verlust');
    if (toene.length === 0) continue;
    gesehen.add(cityId);
    ergebnis.push({
      cityId,
      seite: 'fremd',
      angreiferId,
      verteidigerId: humanNationId,
      kampf: runde || verloren,
      erobert: verloren,
      besitzerNachher: city.ownerId,
      schlachtLaeuft: schlacht !== null && !verloren,
      toene,
    });
  }
  return ergebnis;
}
