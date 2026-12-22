// Europa-Krone – Datenmodell des Einstiegs (Tutorial) und der spaeteren Tipps.
// Reine Daten ohne DOM. Wird additiv im Spielstand gespeichert; alte Spielstaende
// ohne dieses Feld gelten als fertig (kein Einstieg mehr).

export type TutorialPlan = 'ausbau' | 'truppen';

export interface TutorialStand {
  /** 0..5; 5 = Einstieg fertig. */
  schritt: number;
  fertig: boolean;
  /** Spieltag (tick), an dem der Einstieg (zuletzt) begonnen hat. */
  startTick: number;
  /** Anzahl Ereignisse im Spielstand beim Start (damit alte Ereignisse nicht zaehlen). */
  startEventIndex: number;
  quelleStadtId: string | null;
  zielStadtId: string | null;
  zielNationId: string | null;
  plan: TutorialPlan | null;
  /** Eigene Stadt, die der Spieler in Schritt 1 angetippt hat. */
  getippteStadtId: string | null;
  /** Bereits gezeigte Tipps (max. 12, keine Wiederholung). */
  tippIds: string[];
  /** Spieltag (1-basiert), ab dem der naechste Tipp erscheint. */
  naechsterTippTag: number;
  aktuellerTippId: string | null;
  tippBisTag: number;
}

export const TUTORIAL_SCHRITT_GESAMT = 5;

/** Leerer Stand fuer eine neue Partie (noch kein Ziel gewaehlt). */
export function neuerStand(tick: number, eventIndex: number): TutorialStand {
  return {
    schritt: 0,
    fertig: false,
    startTick: tick,
    startEventIndex: eventIndex,
    quelleStadtId: null,
    zielStadtId: null,
    zielNationId: null,
    plan: null,
    getippteStadtId: null,
    tippIds: [],
    naechsterTippTag: 0,
    aktuellerTippId: null,
    tippBisTag: 0,
  };
}

/** Stand fuer alte Spielstaende und nach dem Ueberspringen: kein Einstieg mehr. */
export function fertigerStand(tick: number): TutorialStand {
  return {
    schritt: TUTORIAL_SCHRITT_GESAMT,
    fertig: true,
    startTick: tick,
    startEventIndex: 0,
    quelleStadtId: null,
    zielStadtId: null,
    zielNationId: null,
    plan: null,
    getippteStadtId: null,
    tippIds: [],
    naechsterTippTag: tick + 1 + 3,
    aktuellerTippId: null,
    tippBisTag: 0,
  };
}

function zahlOder(wert: unknown, ersatz: number): number {
  return typeof wert === 'number' && Number.isFinite(wert) ? wert : ersatz;
}

function textOderNull(wert: unknown): string | null {
  return typeof wert === 'string' && wert.length > 0 ? wert : null;
}

/**
 * Macht aus einem gespeicherten Wert einen gueltigen Stand.
 * Fehlt das Feld (alter Spielstand) oder ist es kaputt, gilt der Einstieg als fertig.
 */
export function normalisiereStand(raw: unknown, tick: number): TutorialStand {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fertigerStand(tick);
  const r = raw as Partial<TutorialStand>;
  if (typeof r.fertig !== 'boolean' || typeof r.schritt !== 'number' || !Number.isFinite(r.schritt)) {
    return fertigerStand(tick);
  }
  const schritt = Math.max(0, Math.min(TUTORIAL_SCHRITT_GESAMT, Math.floor(r.schritt)));
  const tippIds = Array.isArray(r.tippIds)
    ? [...new Set(r.tippIds.filter((id): id is string => typeof id === 'string'))]
    : [];
  const plan = r.plan === 'ausbau' || r.plan === 'truppen' ? r.plan : null;
  const startTick = Math.max(0, Math.floor(zahlOder(r.startTick, tick)));
  return {
    schritt,
    fertig: r.fertig || schritt >= TUTORIAL_SCHRITT_GESAMT,
    startTick,
    startEventIndex: Math.max(0, Math.floor(zahlOder(r.startEventIndex, 0))),
    quelleStadtId: textOderNull(r.quelleStadtId),
    zielStadtId: textOderNull(r.zielStadtId),
    zielNationId: textOderNull(r.zielNationId),
    plan,
    getippteStadtId: textOderNull(r.getippteStadtId),
    tippIds,
    naechsterTippTag: Math.max(0, Math.floor(zahlOder(r.naechsterTippTag, tick + 4))),
    aktuellerTippId: textOderNull(r.aktuellerTippId),
    tippBisTag: Math.max(0, Math.floor(zahlOder(r.tippBisTag, 0))),
  };
}
