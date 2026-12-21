// Europa-Krone – Staerke-Stufen, Persoenlichkeiten, Schwierigkeitswahl und Speichern der KI-Profile.
import type {GameState, UnitType} from '../core/types';
import type {
  KIAnzeige,
  KIPersoenlichkeit,
  KIProfil,
  KIStaerke,
  KIStaerkeWahl,
} from './typen';
import {KI_PERSOENLICHKEITEN, KI_STAERKEN} from './typen';
import {hashText, mulberry32, seedZahl} from './zufall';

/** Regelwerte einer KI-Stufe (nach Anpassung durch die Persoenlichkeit). */
export interface StaerkeRegeln {
  /** Geld, das fuer Ausgaben zurueckgehalten wird. */
  moneyReserve: number;
  /** Wahrscheinlichkeit je Tick, eine Forschung zu starten. */
  forschungChance: number;
  /** Geld-Reserve ueber den Forschungskosten. */
  forschungReserve: number;
  /** Wahrscheinlichkeit je Tick fuer einen Stadtausbau. */
  stadtAusbauChance: number;
  stadtAusbauReserve: number;
  /** Zusaetzliche Mannstaerke, die beim Stadtausbau zurueckgehalten wird. */
  mannschaftsPuffer: number;
  /** Wahrscheinlichkeit je Tick fuer eine Verteidigungsstufe. */
  verteidigungChance: number;
  verteidigungReserve: number;
  verteidigungMaxStufe: number;
  /** Hoechstens so viele gleichzeitige Bauauftraege. */
  maxGleichzeitigBauten: number;
  /** Wahrscheinlichkeit je Tick fuer einen Einheitenbau. */
  einheitenChance: number;
  bevorzugteEinheiten: readonly UnitType[];
  kriegsEinheiten: readonly UnitType[];
  /** Ab diesem Verhaeltnis (eigene Kraft / Feindkraft) wird angegriffen. */
  angriffVerhaeltnis: number;
  /** Wahrscheinlichkeit je Tick, einen moeglichen Angriff auszufuehren. */
  angriffChance: number;
  /** Wahrscheinlichkeit je Tick fuer ein Buendnisangebot. */
  buendnisChance: number;
  /** Wahrscheinlichkeit, ein eingehendes Buendnisangebot anzunehmen. */
  buendnisAnnehmen: number;
  /** Wahrscheinlichkeit, ein Buendnis zu brechen, wenn es sich lohnt. */
  bruchChance: number;
  /** Wahrscheinlichkeit je Tick, einem Nachbarn den Krieg zu erklaeren. */
  kriegChance: number;
  /** Wahrscheinlichkeit, ein Friedensangebot anzunehmen. */
  friedenAnnehmen: number;
  /** Ab diesem Tick darf Krieg erklaert werden. */
  ersteKriegTick: number;
  /** Schwellen-Bonus, wenn das Ziel schon mit einem anderen Land im Krieg ist. */
  gelegenheitKriegBonus: number;
  /** Schwellen-Bonus, wenn das Ziel kaum Truppen hat. */
  gelegenheitWenigTruppenBonus: number;
  /** Friedens-Obergrenze an Einheiten je eigener Stadt (sehr hoch = keine). */
  einheitenObergrenzeProStadt: number;
}

const TECH_REIHENFOLGE: Record<KIStaerke, readonly string[]> = {
  schwach: ['agriculture', 'conscription', 'infantryDoctrine', 'logistics', 'radar', 'steel', 'statecraft', 'airDoctrine', 'totalWar', 'navalDoctrine'],
  mittel: ['agriculture', 'conscription', 'infantryDoctrine', 'logistics', 'radar', 'steel', 'statecraft', 'airDoctrine', 'totalWar', 'navalDoctrine'],
  stark: ['agriculture', 'logistics', 'statecraft', 'radar', 'steel', 'infantryDoctrine', 'conscription', 'airDoctrine', 'totalWar', 'navalDoctrine'],
};

/** Technik-Reihenfolge einer Stufe (nur lesbar, nicht veraenderbar). */
export function technikReihenfolge(staerke: KIStaerke): readonly string[] {
  return TECH_REIHENFOLGE[staerke];
}

/** Regelwerk einer Stufe ohne Persoenlichkeits-Anpassung (neue Kopie). */
export function grundRegeln(staerke: KIStaerke): StaerkeRegeln {
  if (staerke === 'schwach') {
    return {
      moneyReserve: 30,
      forschungChance: 0.02,
      forschungReserve: 350,
      stadtAusbauChance: 0.05,
      stadtAusbauReserve: 220,
      mannschaftsPuffer: 200,
      verteidigungChance: 0.05,
      verteidigungReserve: 60,
      verteidigungMaxStufe: 4,
      maxGleichzeitigBauten: 8,
      einheitenChance: 0.95,
      bevorzugteEinheiten: ['infantry'],
      kriegsEinheiten: ['infantry'],
      angriffVerhaeltnis: 0.65,
      angriffChance: 0.7,
      buendnisChance: 0.02,
      buendnisAnnehmen: 0.15,
      bruchChance: 0.02,
      kriegChance: 0.12,
      friedenAnnehmen: 0.5,
      ersteKriegTick: 35,
      gelegenheitKriegBonus: 0,
      gelegenheitWenigTruppenBonus: 0,
      einheitenObergrenzeProStadt: 1_000_000,
    };
  }
  if (staerke === 'mittel') {
    return {
      moneyReserve: 120,
      forschungChance: 0.12,
      forschungReserve: 150,
      stadtAusbauChance: 0.6,
      stadtAusbauReserve: 100,
      mannschaftsPuffer: 350,
      verteidigungChance: 0.35,
      verteidigungReserve: 100,
      verteidigungMaxStufe: 6,
      maxGleichzeitigBauten: 4,
      einheitenChance: 0.5,
      bevorzugteEinheiten: ['infantry', 'artillery', 'tank'],
      kriegsEinheiten: ['tank', 'artillery', 'infantry'],
      angriffVerhaeltnis: 1.3,
      angriffChance: 0.6,
      buendnisChance: 0.12,
      buendnisAnnehmen: 0.5,
      bruchChance: 0.05,
      kriegChance: 0.08,
      friedenAnnehmen: 0.55,
      ersteKriegTick: 45,
      gelegenheitKriegBonus: 0,
      gelegenheitWenigTruppenBonus: 0,
      einheitenObergrenzeProStadt: 8,
    };
  }
  // stark
  return {
    moneyReserve: 100,
    forschungChance: 0.7,
    forschungReserve: 60,
    stadtAusbauChance: 0.9,
    stadtAusbauReserve: 60,
    mannschaftsPuffer: 250,
    verteidigungChance: 0.65,
    verteidigungReserve: 100,
    verteidigungMaxStufe: 8,
    maxGleichzeitigBauten: 3,
    einheitenChance: 0.45,
    bevorzugteEinheiten: ['infantry', 'artillery', 'tank', 'aircraft'],
    kriegsEinheiten: ['aircraft', 'tank', 'artillery', 'infantry'],
    angriffVerhaeltnis: 1.4,
    angriffChance: 0.6,
    buendnisChance: 0.35,
    buendnisAnnehmen: 0.75,
    bruchChance: 0.25,
    kriegChance: 0.06,
    friedenAnnehmen: 0.4,
    ersteKriegTick: 45,
    gelegenheitKriegBonus: 0.25,
    gelegenheitWenigTruppenBonus: 0.2,
    einheitenObergrenzeProStadt: 6,
  };
}

function begrenze01(wert: number): number {
  return Math.max(0, Math.min(1, wert));
}

/** Passt die Regeln leicht an die Persoenlichkeit an (neue Kopie). */
export function wendePersoenlichkeitAn(basis: StaerkeRegeln, persoenlichkeit: KIPersoenlichkeit): StaerkeRegeln {
  const r: StaerkeRegeln = {...basis, bevorzugteEinheiten: [...basis.bevorzugteEinheiten], kriegsEinheiten: [...basis.kriegsEinheiten]};
  switch (persoenlichkeit) {
    case 'vorsichtig':
      r.angriffVerhaeltnis += 0.25;
      r.angriffChance *= 0.85;
      r.verteidigungChance = begrenze01(r.verteidigungChance + 0.2);
      r.buendnisChance = begrenze01(r.buendnisChance + 0.05);
      r.buendnisAnnehmen = begrenze01(r.buendnisAnnehmen + 0.15);
      r.bruchChance *= 0.4;
      r.kriegChance *= 0.7;
      r.forschungChance = begrenze01(r.forschungChance + 0.05);
      r.einheitenChance *= 0.85;
      break;
    case 'gierig':
      r.angriffVerhaeltnis -= 0.15;
      r.angriffChance = begrenze01(r.angriffChance + 0.1);
      r.stadtAusbauChance = begrenze01(r.stadtAusbauChance + 0.15);
      r.einheitenChance = begrenze01(r.einheitenChance + 0.1);
      r.buendnisChance *= 0.5;
      r.buendnisAnnehmen *= 0.7;
      r.bruchChance += 0.05;
      r.kriegChance += 0.04;
      r.forschungChance *= 0.8;
      r.moneyReserve = Math.max(0, r.moneyReserve - 20);
      break;
    case 'freundlich':
      r.buendnisChance = begrenze01(r.buendnisChance * 1.6);
      r.buendnisAnnehmen = begrenze01(r.buendnisAnnehmen + 0.25);
      r.bruchChance *= 0.1;
      r.angriffVerhaeltnis += 0.15;
      r.kriegChance *= 0.6;
      r.friedenAnnehmen = begrenze01(r.friedenAnnehmen + 0.2);
      break;
    case 'hinterhaeltig':
      r.angriffVerhaeltnis -= 0.1;
      r.bruchChance += 0.2;
      r.buendnisChance = begrenze01(r.buendnisChance + 0.1);
      r.buendnisAnnehmen = begrenze01(r.buendnisAnnehmen + 0.1);
      r.kriegChance += 0.03;
      r.verteidigungChance *= 0.8;
      break;
  }
  r.angriffVerhaeltnis = Math.max(0.6, r.angriffVerhaeltnis);
  r.verteidigungMaxStufe = Math.min(10, Math.max(1, r.verteidigungMaxStufe));
  r.angriffChance = begrenze01(r.angriffChance);
  r.einheitenChance = begrenze01(r.einheitenChance);
  r.bruchChance = begrenze01(r.bruchChance);
  r.kriegChance = begrenze01(r.kriegChance);
  r.forschungChance = begrenze01(r.forschungChance);
  r.stadtAusbauChance = begrenze01(r.stadtAusbauChance);
  r.verteidigungChance = begrenze01(r.verteidigungChance);
  return r;
}

/** Regelwerk fuer ein vollstaendiges KI-Profil. */
export function regelnFuer(profil: KIProfil): StaerkeRegeln {
  return wendePersoenlichkeitAn(grundRegeln(profil.staerke), profil.persoenlichkeit);
}

// --- Pruefung und Normalisierung ---

export function istKiStaerke(wert: unknown): wert is KIStaerke {
  return typeof wert === 'string' && (KI_STAERKEN as readonly string[]).includes(wert);
}

export function istKIPersoenlichkeit(wert: unknown): wert is KIPersoenlichkeit {
  return typeof wert === 'string' && (KI_PERSOENLICHKEITEN as readonly string[]).includes(wert);
}

/** Deterministische Standard-Persoenlichkeit je Land und Seed. */
export function standardPersoenlichkeit(landId: string, seed: number | string = 1): KIPersoenlichkeit {
  const index = hashText(`${String(seed)}|${landId}`) % KI_PERSOENLICHKEITEN.length;
  return KI_PERSOENLICHKEITEN[index];
}

/** Macht aus beliebigen Daten ein gueltiges Profil (Fallback: mittel + Standard-Persoenlichkeit). */
export function normalisiereProfil(wert: unknown, landId: string, seed: number | string = 1): KIProfil {
  const roh = typeof wert === 'object' && wert !== null ? (wert as Partial<KIProfil>) : {};
  return {
    staerke: istKiStaerke(roh.staerke) ? roh.staerke : 'mittel',
    persoenlichkeit: istKIPersoenlichkeit(roh.persoenlichkeit) ? roh.persoenlichkeit : standardPersoenlichkeit(landId, seed),
  };
}

// --- Schwierigkeit beim Spielstart ---

/** Alle Laender auf eine Stufe setzen; Persoenlichkeiten deterministisch gemischt. */
export function alleLaenderStaerke(landIds: readonly string[], staerke: KIStaerke, seed: number | string = 1): Record<string, KIProfil> {
  return erstelleKiProfile(landIds, {art: 'alle', staerke}, seed);
}

/** Alle Laender mittel. */
export function alleLaenderMittel(landIds: readonly string[], seed: number | string = 1): Record<string, KIProfil> {
  return alleLaenderStaerke(landIds, 'mittel', seed);
}

/** Zufaellig gemischte Stufen und Persoenlichkeiten (deterministisch ueber Seed). */
export function zufaelligGemischt(landIds: readonly string[], seed: number | string = 1): Record<string, KIProfil> {
  return erstelleKiProfile(landIds, {art: 'gemischt'}, seed);
}

/** Pro Land einzeln; fehlende oder ungueltige Eintraege werden auf mittel gesetzt. */
export function einzeln(profile: Record<string, KIProfil>, seed: number | string = 1, landIds?: readonly string[]): Record<string, KIProfil> {
  const ids = landIds ? [...new Set(landIds)].sort() : Object.keys(profile).sort();
  return erstelleKiProfile(ids, {art: 'einzeln', profile}, seed);
}

/** Erzeugt Profile fuer alle uebergebenen Laender nach der gewaehlten Schwierigkeit. */
export function erstelleKiProfile(landIds: readonly string[], wahl: KIStaerkeWahl, seed: number | string = 1): Record<string, KIProfil> {
  const ids = [...new Set(landIds)].sort();
  const ergebnis: Record<string, KIProfil> = {};
  if (wahl.art === 'einzeln') {
    for (const id of ids) {
      ergebnis[id] = normalisiereProfil(wahl.profile[id], id, seed);
    }
    return ergebnis;
  }
  if (wahl.art === 'alle') {
    const staerke: KIStaerke = istKiStaerke(wahl.staerke) ? wahl.staerke : 'mittel';
    for (const id of ids) {
      ergebnis[id] = {staerke, persoenlichkeit: standardPersoenlichkeit(id, seed)};
    }
    return ergebnis;
  }
  // gemischt: 30 % schwach, 45 % mittel, 25 % stark, Persoenlichkeit gleichverteilt
  const rng = mulberry32(seedZahl(seed, 'gemischt'));
  for (const id of ids) {
    const wurf = rng();
    const staerke: KIStaerke = wurf < 0.3 ? 'schwach' : wurf < 0.75 ? 'mittel' : 'stark';
    const pIndex = Math.min(KI_PERSOENLICHKEITEN.length - 1, Math.floor(rng() * KI_PERSOENLICHKEITEN.length));
    ergebnis[id] = {staerke, persoenlichkeit: KI_PERSOENLICHKEITEN[pIndex]};
  }
  return ergebnis;
}

// --- Speichern im Spielstand (serializeGame) ---

/** Setzt die KI-Profile in den Spielstand (Feld "ki"); serializeGame speichert sie dann mit. */
export function kiInSpielstandSetzen(spielstand: GameState, profile: Record<string, KIProfil>, seed: number | string = 1): Record<string, KIProfil> {
  const ids = Object.keys(spielstand.nations).sort();
  const sauber: Record<string, KIProfil> = {};
  for (const id of ids) {
    sauber[id] = normalisiereProfil(profile[id], id, seed);
  }
  spielstand.ki = {profile: sauber};
  return sauber;
}

/** Liest die KI-Profile aus dem Spielstand; null, wenn keine gespeichert sind. */
export function kiAusSpielstandLesen(spielstand: GameState): Record<string, KIProfil> | null {
  const profile = spielstand.ki?.profile;
  if (!profile || typeof profile !== 'object') return null;
  const kopie: Record<string, KIProfil> = {};
  for (const id of Object.keys(profile).sort()) {
    kopie[id] = normalisiereProfil(profile[id], id);
  }
  return kopie;
}

/** Setzt beim Spielstart die Profile fuer alle Laender nach der gewaehlten Schwierigkeit. */
export function kiProfilFuerSpielstart(
  spielstand: GameState,
  wahl: KIStaerkeWahl,
  seed: number | string = 1,
): Record<string, KIProfil> {
  const ids = Object.keys(spielstand.nations).sort();
  return kiInSpielstandSetzen(spielstand, erstelleKiProfile(ids, wahl, seed), seed);
}

/** Uebersicht fuer die Oberflaeche: Stufe und Persoenlichkeit je Land. */
export function kiStaerkenAnzeigen(
  spielstand: GameState,
  optionen: {seed?: number | string; profile?: Record<string, KIProfil>} = {},
): KIAnzeige[] {
  const seed = optionen.seed ?? 1;
  const gespeichert = spielstand.ki?.profile;
  return Object.keys(spielstand.nations)
    .sort()
    .map((landId) => {
      const nation = spielstand.nations[landId];
      const roh = optionen.profile?.[landId] ?? gespeichert?.[landId];
      const profil = normalisiereProfil(roh, landId, seed);
      const player = spielstand.players[nation.playerId];
      return {
        landId,
        name: nation.name,
        staerke: profil.staerke,
        persoenlichkeit: profil.persoenlichkeit,
        istMensch: player?.kind === 'human',
      };
    });
}
