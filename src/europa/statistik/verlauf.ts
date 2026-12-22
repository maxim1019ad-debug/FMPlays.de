// Europa-Krone – Verlauf der Partie (reine Logik, ohne DOM).
// Alle 5 Spieltage wird ein Punkt (Tag, Staedte, Geld, Truppen) festgehalten.
// Der Verlauf liegt additiv im Spielstand; hoechstens 200 Punkte, alte fliegen raus.

export interface VerlaufPunkt {
  /** Spieltag, 1-basiert (tick + 1). */
  tag: number;
  staedte: number;
  geld: number;
  truppen: number;
}

/** So viele Spieltage liegen zwischen zwei Verlaufspunkten. */
export const VERLAUF_ABSTAND_TAGE = 5;
/** So viele Punkte bleiben hoechstens im Verlauf (die neuesten). */
export const VERLAUF_MAX_PUNKTE = 200;
/** So viele Tage zeigt das Diagramm. */
export const VERLAUF_DIAGRAMM_TAGE = 30;

/** Ist an diesem Spieltag ein neuer Verlaufspunkt faellig? (Tag 5, 10, 15, ...) */
export function verlaufPunktFaellig(tag: number): boolean {
  return Number.isInteger(tag) && tag > 0 && tag % VERLAUF_ABSTAND_TAGE === 0;
}

/** Erzeugt einen sauberen Verlaufspunkt aus rohen Zahlen. */
export function verlaufPunkt(tag: number, staedte: number, geld: number, truppen: number): VerlaufPunkt {
  return {
    tag: Math.max(1, Math.round(tag)),
    staedte: Math.max(0, Math.floor(staedte)),
    geld: Math.round(geld),
    truppen: Math.max(0, Math.floor(truppen)),
  };
}

/**
 * Fuegt einen Punkt hinzu. Ein Punkt mit demselben Tag wird ersetzt,
 * die Punkte bleiben nach Tag sortiert und hoechstens 200 bleiben erhalten.
 */
export function fuegeVerlaufspunktHinzu(verlauf: readonly VerlaufPunkt[], punkt: VerlaufPunkt): VerlaufPunkt[] {
  const kopie = verlauf.filter((eintrag) => eintrag.tag !== punkt.tag).map((eintrag) => ({...eintrag}));
  kopie.push({...punkt});
  kopie.sort((a, b) => a.tag - b.tag);
  return kopie.slice(-VERLAUF_MAX_PUNKTE);
}

/** Punkte der letzten Tage bis einschliesslich `letzterTag` (Standard: 30 Tage). */
export function verlaufLetzteTage(
  verlauf: readonly VerlaufPunkt[],
  letzterTag: number,
  tage: number = VERLAUF_DIAGRAMM_TAGE,
): VerlaufPunkt[] {
  const fenster = Math.max(1, Math.floor(tage));
  const grenze = letzterTag - fenster + 1;
  return verlauf
    .filter((punkt) => punkt.tag >= grenze && punkt.tag <= letzterTag)
    .slice()
    .sort((a, b) => a.tag - b.tag);
}

function zahlOderNull(wert: unknown): number | null {
  return typeof wert === 'number' && Number.isFinite(wert) ? wert : null;
}

/**
 * Bereinigt einen rohen Verlauf aus dem Spielstand.
 * Alte Staende ohne Verlauf oder mit kaputten Eintraegen starten mit leeren bzw. sauberen Punkten.
 */
export function sanitizeVerlauf(roh: unknown): VerlaufPunkt[] {
  if (!Array.isArray(roh)) return [];
  const nachTag = new Map<number, VerlaufPunkt>();
  for (const eintrag of roh) {
    if (!eintrag || typeof eintrag !== 'object' || Array.isArray(eintrag)) continue;
    const record = eintrag as Record<string, unknown>;
    const tag = zahlOderNull(record.tag);
    const staedte = zahlOderNull(record.staedte);
    const geld = zahlOderNull(record.geld);
    const truppen = zahlOderNull(record.truppen);
    if (tag === null || staedte === null || geld === null || truppen === null) continue;
    const sauber = verlaufPunkt(tag, staedte, geld, truppen);
    if (!Number.isFinite(sauber.tag)) continue;
    nachTag.set(sauber.tag, sauber);
  }
  return [...nachTag.values()].sort((a, b) => a.tag - b.tag).slice(-VERLAUF_MAX_PUNKTE);
}
