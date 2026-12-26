// Europa-Krone – Shop (v7.4): kaufbare Ausbauten fuer Gold.
// Die Kaeufe aendern den bestehenden Spielstand direkt: Geld runter, Wirkung steckt
// in nation.technologies (wie Forschungen) bzw. politicalPower. Keine neuen Felder.
import {MAX_POLITICAL_POWER} from '../core/balance';
import {pushEvent} from '../core/types';
import type {GameState, NationState} from '../core/types';

export interface ShopAngebot {
  id: string;
  name: string;
  /** Kurze Wirkung als Schlagzeile (z. B. "+12 % Gold pro Tag"). */
  wirkung: string;
  /** Wirkung als kurzer Satz. */
  beschreibung: string;
  /** Eintrag, der in nation.technologies landet (liefert den Effekt ueber TECH_BY_ID). */
  techId: string;
  /** Preis je Stufe (Stufe 1, 2, ...). Laenge = Hoechststufe. */
  preise: readonly number[];
  /** Einmaliger Sofort-Kauf (nur eine Stufe). */
  einmalig?: boolean;
  /** Sofort gutgeschriebene politische Macht (nur bei einmaligen Kaeufen). */
  macht?: number;
}

export const SHOP_ANGEBOTE: readonly ShopAngebot[] = [
  {
    id: 'wirtschaft',
    name: 'Wirtschafts-Ausbau',
    wirkung: '+12 % Gold pro Tag',
    beschreibung: 'Deine Städte bringen dauerhaft 12 % mehr Gold pro Tag.',
    techId: 'shopWirtschaft',
    preise: [800, 1300, 2100, 3400, 5400],
  },
  {
    id: 'angriff',
    name: 'Stärkere Truppen',
    wirkung: '+10 % Angriff',
    beschreibung: 'Alle deine Truppen greifen dauerhaft 10 % stärker an.',
    techId: 'shopAngriff',
    preise: [750, 1200, 1900, 3100, 5000],
  },
  {
    id: 'rekrutierung',
    name: 'Schnellere Rekrutierung',
    wirkung: '+25 % Bautempo',
    beschreibung: 'Neue Einheiten werden dauerhaft 25 % schneller fertig.',
    techId: 'shopRekrutierung',
    preise: [800, 1300, 2100],
  },
  {
    id: 'verteidigung',
    name: 'Mehr Verteidigung',
    wirkung: '+15 % Verteidigung',
    beschreibung: 'Alle deine Städte halten dauerhaft 15 % mehr Angriffe aus.',
    techId: 'shopVerteidigung',
    preise: [750, 1200, 1900],
  },
  {
    id: 'macht',
    name: 'Gold gegen Macht',
    wirkung: 'Sofort +50 Politische Macht',
    beschreibung: 'Einmalig: tausche Gold sofort in 50 Politische Macht.',
    techId: 'shopGoldMacht',
    preise: [700],
    einmalig: true,
    macht: 50,
  },
];

export const SHOP_BY_ID: Record<string, ShopAngebot> = Object.fromEntries(
  SHOP_ANGEBOTE.map((angebot) => [angebot.id, angebot]),
);

export interface ShopKarte {
  id: string;
  name: string;
  wirkung: string;
  beschreibung: string;
  stufe: number;
  maxStufe: number;
  einmalig: boolean;
  preis: number | null;
  genugGeld: boolean;
  ausgebaut: boolean;
  machtVoll: boolean;
  grund: string | null;
}

export interface ShopLage {
  karten: ShopKarte[];
  machtMax: number;
}

export interface ShopKaufErgebnis {
  ok: boolean;
  reason?: string;
  text?: string;
  preis?: number;
}

/** Bereits gekaufte Stufen eines Angebots (Einmalkauf: 0 oder 1). */
export function shopStufe(nation: Pick<NationState, 'technologies'>, angebot: ShopAngebot): number {
  if (angebot.einmalig) {
    return nation.technologies.includes(angebot.techId) ? 1 : 0;
  }
  return nation.technologies.filter((id) => id === angebot.techId).length;
}

/** Aktuelle Preise und Kauffaehigkeit fuer das Shop-Panel. */
export function shopLage(state: GameState, nationId: string): ShopLage {
  const nation = state.nations[nationId];
  const karten: ShopKarte[] = SHOP_ANGEBOTE.map((angebot) => {
    const stufe = nation ? shopStufe(nation, angebot) : 0;
    const maxStufe = angebot.preise.length;
    const ausgebaut = stufe >= maxStufe;
    const preis = ausgebaut ? null : angebot.preise[stufe];
    const machtVoll = Boolean(angebot.macht && nation && nation.politicalPower >= MAX_POLITICAL_POWER);
    const genugGeld = preis !== null && Boolean(nation) && nation!.money >= preis;
    let grund: string | null = null;
    if (!nation) grund = 'Kein Spiel aktiv.';
    else if (ausgebaut) grund = angebot.einmalig ? 'Schon gekauft.' : 'Maximal ausgebaut.';
    else if (machtVoll) grund = 'Politische Macht ist schon voll.';
    else if (!genugGeld) grund = 'zu wenig Gold';
    return {
      id: angebot.id,
      name: angebot.name,
      wirkung: angebot.wirkung,
      beschreibung: angebot.beschreibung,
      stufe,
      maxStufe,
      einmalig: Boolean(angebot.einmalig),
      preis,
      genugGeld,
      ausgebaut,
      machtVoll,
      grund,
    };
  });
  return {karten, machtMax: MAX_POLITICAL_POWER};
}

/** Kauft ein Angebot: zieht Gold ab, traegt die Wirkung ein und meldet den Kauf. */
export function kaufeShopAngebot(state: GameState, nationId: string, angebotId: string): ShopKaufErgebnis {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist nicht aktiv.'};
  }
  const angebot = SHOP_BY_ID[angebotId];
  if (!angebot) {
    return {ok: false, reason: 'Unbekanntes Shop-Angebot.'};
  }
  const stufe = shopStufe(nation, angebot);
  if (stufe >= angebot.preise.length) {
    return {ok: false, reason: angebot.einmalig ? 'Schon gekauft.' : 'Maximal ausgebaut.'};
  }
  const preis = angebot.preise[stufe];
  if (nation.money < preis) {
    return {ok: false, reason: `Zu wenig Gold (${preis} Gold nötig).`};
  }
  if (angebot.macht && nation.politicalPower >= MAX_POLITICAL_POWER) {
    return {ok: false, reason: 'Politische Macht ist schon voll.'};
  }
  nation.money -= preis;
  nation.technologies.push(angebot.techId);
  if (angebot.macht) {
    nation.politicalPower = Math.min(MAX_POLITICAL_POWER, nation.politicalPower + angebot.macht);
  }
  const neu = stufe + 1;
  const text = angebot.einmalig
    ? `Shop: ${angebot.name} gekauft (${angebot.wirkung}).`
    : `Shop: ${angebot.name} Stufe ${neu} gekauft (${angebot.wirkung}).`;
  pushEvent(state, 'economy', text, {actorId: nationId});
  return {ok: true, text, preis};
}
