// Europa-Krone – Anzeige-Werte der Wirtschaft je Land, Stadt, Hafen und Route (ohne DOM).
import type {CityState, GameState} from '../core/types';
import {cityIncomeMitVertrauen, nationIncome} from '../core/economy';
import {steuerErtragFaktor, vertrauenFaktor} from '../game/vertrauen';
import {
  HAFEN_EINKOMMEN,
  HANDELSROUTE_ERTRAG_JE_ENDPUNKT,
  MAX_HANDELSROUTEN,
  betriebeJeStadt,
  daempfungRestTage,
  einwohnerJeNation,
  betriebeJeNation,
  ensureWirtschaft,
  findeRoutePfad,
  handelsrouteErtrag,
  routeStoergrund,
  routenAnzahl,
  stadtIstGedaempft,
} from './wirtschaft';

export interface LandWirtschaft {
  nationId: string;
  name: string;
  isHuman: boolean;
  population: number;
  betriebe: number;
  staedte: number;
  einkommenProTag: number;
}

export interface StadtWirtschaft {
  cityId: string;
  name: string;
  population: number;
  betriebe: number;
  einkommenProTag: number;
  /** Anteil des Hafens am Tages-Einkommen (0 ohne Hafen). */
  hafenEinkommenProTag: number;
  harbor: boolean;
  gedaempft: boolean;
  restTage: number;
}

export interface RoutenAnzeige {
  id: string;
  fromName: string;
  toName: string;
  ertragProTag: number;
  halbiert: boolean;
  grund: string | null;
  eigeneStrasse: boolean;
}

export interface WirtschaftLage {
  einkommenProTag: number;
  routen: RoutenAnzeige[];
  routenAnzahl: number;
  maxRouten: number;
  staedte: StadtWirtschaft[];
  hafenStaedte: StadtWirtschaft[];
  hafenGesamt: number;
  laender: LandWirtschaft[];
  auswahlStaedte: {cityId: string; name: string}[];
}

/** Alle Werte fuer das Wirtschafts-Panel einer Nation. */
export function wirtschaftLage(state: GameState, nationId: string): WirtschaftLage {
  const nation = state.nations[nationId];
  if (!nation) {
    return {
      einkommenProTag: 0,
      routen: [],
      routenAnzahl: 0,
      maxRouten: MAX_HANDELSROUTEN,
      staedte: [],
      hafenStaedte: [],
      hafenGesamt: 0,
      laender: [],
      auswahlStaedte: [],
    };
  }
  const stand = ensureWirtschaft(state);

  const eigene = Object.values(state.cities)
    .filter((city) => city.ownerId === nationId)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));

  const hafenAnteil = (city: CityState): number => {
    if (!city.harbor) return 0;
    const roh = Math.floor(HAFEN_EINKOMMEN * vertrauenFaktor(city.vertrauen) * steuerErtragFaktor(city.steuer));
    return stadtIstGedaempft(state, city) ? Math.floor(roh / 2) : roh;
  };
  const staedte: StadtWirtschaft[] = eigene.map((city) => ({
    cityId: city.id,
    name: city.name,
    population: city.population,
    betriebe: betriebeJeStadt(city),
    einkommenProTag: cityIncomeMitVertrauen(state, city),
    hafenEinkommenProTag: hafenAnteil(city),
    harbor: city.harbor,
    gedaempft: stadtIstGedaempft(state, city),
    restTage: daempfungRestTage(state, city),
  }));
  const hafenStaedte = staedte.filter((stadt) => stadt.harbor);

  const routen: RoutenAnzeige[] = stand.routes
    .filter((route) => route.nationId === nationId)
    .map((route) => {
      const from = state.cities[route.fromCityId];
      const to = state.cities[route.toCityId];
      const pfad = findeRoutePfad(state, nationId, route.fromCityId, route.toCityId);
      return {
        id: route.id,
        fromName: from ? from.name : route.fromCityId,
        toName: to ? to.name : route.toCityId,
        ertragProTag: handelsrouteErtrag(state, route),
        halbiert: routeStoergrund(state, route) !== null,
        grund: routeStoergrund(state, route),
        eigeneStrasse: pfad !== null,
      };
    });

  const laender: LandWirtschaft[] = Object.values(state.nations)
    .filter((entry) => entry.active)
    .map((entry) => {
      let staedteAnzahl = 0;
      for (const city of Object.values(state.cities)) {
        if (city.ownerId === entry.id) staedteAnzahl += 1;
      }
      const player = state.players[entry.playerId];
      return {
        nationId: entry.id,
        name: entry.name,
        isHuman: Boolean(player && player.kind === 'human'),
        population: einwohnerJeNation(state, entry.id),
        betriebe: betriebeJeNation(state, entry.id),
        staedte: staedteAnzahl,
        einkommenProTag: nationIncome(state, entry.id),
      };
    })
    .sort((a, b) => b.einkommenProTag - a.einkommenProTag || a.name.localeCompare(b.name, 'de'));

  const sichtbareStaedte = neueStaedteFuerAnzeige(eigene);
  return {
    einkommenProTag: nationIncome(state, nationId),
    routen,
    routenAnzahl: routenAnzahl(state, nationId),
    maxRouten: MAX_HANDELSROUTEN,
    staedte,
    hafenStaedte,
    hafenGesamt: hafenStaedte.reduce((sum, stadt) => sum + stadt.hafenEinkommenProTag, 0),
    laender,
    auswahlStaedte: sichtbareStaedte,
  };
}

function neueStaedteFuerAnzeige(eigene: CityState[]): {cityId: string; name: string}[] {
  return eigene.map((city) => ({cityId: city.id, name: city.name}));
}

/** Ertrag einer Route je Endpunkt (fuer Anzeige). */
export function ertragJeEndpunkt(halbiert: boolean): number {
  return halbiert ? Math.floor(HANDELSROUTE_ERTRAG_JE_ENDPUNKT / 2) : HANDELSROUTE_ERTRAG_JE_ENDPUNKT;
}
