// Weltlage: Rangliste aller Nationen, laufende Kriege und Warnungen (reine Logik, ohne DOM).
// Alle Werte kommen aus dem aktuellen Spielstand; es gelten keine neuen Regeln.
import type {GameState} from '../core/types';
import {nationIncome} from '../core/economy';
import {staedteAnzahl, truppenAnzahl} from './spielende';

export interface RanglisteEintrag {
  nationId: string;
  name: string;
  color: string;
  staedte: number;
  truppen: number;
  /** Einkommen je Tag. */
  einkommen: number;
  /** Politische Macht. */
  macht: number;
  /** Namen der Bündnispartner. */
  buendnispartner: string[];
  imKrieg: boolean;
  /** Ids der Nationen, mit denen Krieg besteht. */
  kriegsGegner: string[];
  /** Einfacher Vergleichswert: Staedte * 10 + Truppen / 200 + Einkommen. */
  wert: number;
  /** Platz 1 = stärkste Nation. */
  platz: number;
  /** Vergleich zur eigenen Nation (eigene = 1), null ohne eigene Nation oder bei Wert 0. */
  verhaeltnis: number | null;
}

export interface WeltlageKrieg {
  aId: string;
  aName: string;
  bId: string;
  bName: string;
  /** true = die eigene Nation ist beteiligt. */
  eigene: boolean;
}

export interface WeltlageWarnung {
  art: 'angriff' | 'krieg' | 'truppen';
  nationId: string;
  text: string;
}

export interface Weltlage {
  eigeneNationId: string;
  /** Alle Nationen, absteigend nach Wert, bei Gleichstand nach Name. */
  eintraege: RanglisteEintrag[];
  /** Erste 10 plus die eigene Nation (immer enthalten). */
  sichtbar: RanglisteEintrag[];
  eigene: RanglisteEintrag | null;
  kriege: WeltlageKrieg[];
  warnungen: WeltlageWarnung[];
}

/** Einfacher Vergleichswert einer Nation. */
export function rangWert(staedte: number, truppen: number, einkommen: number): number {
  return staedte * 10 + truppen / 200 + einkommen;
}

function kriegsGegnerIds(state: GameState, nationId: string): string[] {
  const gegner: string[] = [];
  for (const relation of Object.values(state.relations)) {
    if (relation.status !== 'war') continue;
    const other = relation.a === nationId ? relation.b : relation.b === nationId ? relation.a : null;
    if (!other) continue;
    const nation = state.nations[other];
    if (!nation || !nation.active) continue;
    gegner.push(other);
  }
  return gegner.sort();
}

function buendnispartnerNamen(state: GameState, nationId: string): string[] {
  const namen: string[] = [];
  for (const relation of Object.values(state.relations)) {
    if (relation.status !== 'allied') continue;
    const other = relation.a === nationId ? relation.b : relation.b === nationId ? relation.a : null;
    if (!other) continue;
    const nation = state.nations[other];
    if (!nation || !nation.active) continue;
    namen.push(nation.name);
  }
  return namen.sort((a, b) => a.localeCompare(b, 'de'));
}

/** Länder, die eine Stadt grenzen an eine eigene Stadt haben. */
function nachbarNationen(state: GameState, nationId: string): string[] {
  const eigeneStaedte = Object.values(state.cities).filter((city) => city.ownerId === nationId);
  const ids = new Set<string>();
  for (const city of eigeneStaedte) {
    for (const neighborId of city.neighbors) {
      const neighbor = state.cities[neighborId];
      if (!neighbor || neighbor.ownerId === nationId) continue;
      const nation = state.nations[neighbor.ownerId];
      if (nation && nation.active) ids.add(nation.id);
    }
  }
  return [...ids].sort();
}

function hatAngriffGestartet(state: GameState, angreiferId: string, verteidigerId: string): boolean {
  return state.battles.some((battle) => battle.attackerId === angreiferId && battle.defenderId === verteidigerId);
}

/**
 * Berechnet die Weltlage: Rangliste je Nation, laufende Kriege und bis zu 3 Warnungen.
 * Die eigene Nation ist in der Rangliste immer enthalten (auch ohne eigene Städte).
 */
export function rangliste(state: GameState, eigeneNationId: string): Weltlage {
  const ids = new Set<string>();
  for (const nation of Object.values(state.nations)) {
    if (nation.active) ids.add(nation.id);
  }
  if (state.nations[eigeneNationId]) ids.add(eigeneNationId);

  const eintraege: RanglisteEintrag[] = [];
  for (const nationId of ids) {
    const nation = state.nations[nationId];
    if (!nation) continue;
    const staedte = staedteAnzahl(state, nationId);
    const truppen = truppenAnzahl(state, nationId);
    const einkommen = nationIncome(state, nationId);
    const kriegsGegner = kriegsGegnerIds(state, nationId);
    eintraege.push({
      nationId,
      name: nation.name,
      color: nation.color,
      staedte,
      truppen,
      einkommen,
      macht: Math.floor(nation.politicalPower),
      buendnispartner: buendnispartnerNamen(state, nationId),
      imKrieg: kriegsGegner.length > 0,
      kriegsGegner,
      wert: rangWert(staedte, truppen, einkommen),
      platz: 0,
      verhaeltnis: null,
    });
  }

  eintraege.sort((a, b) => {
    if (b.wert !== a.wert) return b.wert - a.wert;
    return a.name.localeCompare(b.name, 'de');
  });
  const eigene = eintraege.find((eintrag) => eintrag.nationId === eigeneNationId) ?? null;
  eintraege.forEach((eintrag, index) => {
    eintrag.platz = index + 1;
    if (eigene && eigene.wert > 0) eintrag.verhaeltnis = eintrag.wert / eigene.wert;
  });

  // Erste 10 plus die eigene Nation, die eigene nie doppelt.
  const sichtbar = eintraege.filter((eintrag, index) => index < 10 || eintrag.nationId === eigeneNationId);

  // Kriege: Paare aus dem Spielstand, eigene zuerst, sonst nach Namen.
  const kriege: WeltlageKrieg[] = [];
  for (const relation of Object.values(state.relations)) {
    if (relation.status !== 'war') continue;
    const a = state.nations[relation.a];
    const b = state.nations[relation.b];
    if (!a || !b) continue;
    if (!ids.has(a.id) || !ids.has(b.id)) continue;
    kriege.push({
      aId: a.id,
      aName: a.name,
      bId: b.id,
      bName: b.name,
      eigene: a.id === eigeneNationId || b.id === eigeneNationId,
    });
  }
  kriege.sort((x, y) => {
    if (x.eigene !== y.eigene) return x.eigene ? -1 : 1;
    const xn = `${x.aName} ${x.bName}`;
    const yn = `${y.aName} ${y.bName}`;
    return xn.localeCompare(yn, 'de');
  });

  // Warnungen: nur aus dem Stand berechnet, höchstens 3.
  const warnungen: WeltlageWarnung[] = [];
  const eigeneTruppen = eigene ? eigene.truppen : 0;
  if (eigene) {
    const gegner = eintraege.filter((eintrag) => eigene.kriegsGegner.includes(eintrag.nationId));
    for (const g of gegner) {
      if (warnungen.length >= 3) break;
      if (hatAngriffGestartet(state, g.nationId, eigeneNationId)) {
        warnungen.push({art: 'angriff', nationId: g.nationId, text: `${g.name} hat dich angegriffen.`});
      } else {
        warnungen.push({art: 'krieg', nationId: g.nationId, text: `${g.name} ist im Krieg mit dir.`});
      }
    }
    const nachbarn = nachbarNationen(state, eigeneNationId)
      .map((id) => eintraege.find((eintrag) => eintrag.nationId === id))
      .filter((eintrag): eintrag is RanglisteEintrag => Boolean(eintrag))
      .filter((eintrag) => eintrag.truppen >= 2 * eigeneTruppen && (eigeneTruppen > 0 || eintrag.truppen > 0))
      .sort((a, b) => b.truppen - a.truppen || a.name.localeCompare(b.name, 'de'));
    for (const n of nachbarn) {
      if (warnungen.length >= 3) break;
      if (warnungen.some((w) => w.nationId === n.nationId)) continue;
      if (eigeneTruppen <= 0) {
        warnungen.push({art: 'truppen', nationId: n.nationId, text: `Nachbar ${n.name} hat Truppen, du hast keine.`});
      } else {
        const faktor = Math.max(2, Math.floor(n.truppen / eigeneTruppen));
        warnungen.push({art: 'truppen', nationId: n.nationId, text: `Nachbar ${n.name} hat ${faktor}x deine Truppen.`});
      }
    }
  }

  return {eigeneNationId, eintraege, sichtbar, eigene, kriege, warnungen: warnungen.slice(0, 3)};
}
