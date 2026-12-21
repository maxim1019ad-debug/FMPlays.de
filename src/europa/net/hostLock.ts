// Reine Logik fuer die Host-Rolle von "Europa-Krone".
// Kein Netzwerk, keine Uhr von innen: "jetzt" und Zeiten kommen immer als
// Parameter (Millisekunden seit 1970), damit alles deterministisch testbar ist.
//
// Regeln:
// - Der Host ist der eingetragene Host-Spieler im Raum.
// - Meldet sich der Host 15 Sekunden nicht (letzter_kontakt), ist er stumm.
// - Dann uebernimmt der am laengsten dabei seiende, verbundene Mensch, der
//   nicht KI ist und selbst ein Lebenszeichen hat (Reihenfolge: beigetretenAm
//   aufsteigend, bei Gleichstand id aufsteigend).
// - Es gibt nie zwei Hosts: uebernehmen darf nur dieser eine Kandidat, und der
//   Wechsel in der Datenbank ist an die alte Host-ID gekoppelt (CAS) plus
//   Trigger (15-Sekunden-Regel).

export const HOST_TIMEOUT_MS = 15_000;
export const HOST_HERZSCHLAG_MS = 3_000;

export interface HostSpielerSicht {
  id: string;
  verbunden: boolean;
  istKi?: boolean;
  /** ms seit 1970 */
  beigetretenAm: number;
  /** ms seit 1970 */
  letzterKontakt: number;
  name?: string;
}

/** Hat dieser Spieler innerhalb der Frist ein Lebenszeichen gegeben? */
export function spielerLebt(letzterKontakt: number, jetzt: number, timeoutMs: number = HOST_TIMEOUT_MS): boolean {
  if (!Number.isFinite(letzterKontakt) || !Number.isFinite(jetzt)) return false;
  return jetzt - letzterKontakt <= timeoutMs;
}

/** Ist der Host stumm (15 s ohne Lebenszeichen)? */
export function hostUeberfaellig(hostLetzterKontakt: number | null | undefined, jetzt: number, timeoutMs: number = HOST_TIMEOUT_MS): boolean {
  if (hostLetzterKontakt === null || hostLetzterKontakt === undefined) return true;
  return !spielerLebt(hostLetzterKontakt, jetzt, timeoutMs);
}

/** Verbundene, lebende Menschen im Raum, am laengsten dabei zuerst. */
export function uebernahmeReihenfolge(
  spieler: readonly HostSpielerSicht[],
  jetzt: number,
  timeoutMs: number = HOST_TIMEOUT_MS,
): HostSpielerSicht[] {
  return spieler
    .filter((p) => p.verbunden && !p.istKi && spielerLebt(p.letzterKontakt, jetzt, timeoutMs))
    .slice()
    .sort((a, b) => a.beigetretenAm - b.beigetretenAm || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Wer soll neuer Host werden? (ohne den bisherigen Host; null = niemand) */
export function naechsterHost(
  spieler: readonly HostSpielerSicht[],
  bisherigerHostId: string | null,
  jetzt: number,
  timeoutMs: number = HOST_TIMEOUT_MS,
): string | null {
  const kandidaten = uebernahmeReihenfolge(spieler, jetzt, timeoutMs).filter((p) => p.id !== bisherigerHostId);
  return kandidaten[0]?.id ?? null;
}

export type UebernahmeGrund =
  | 'ich_bin_host'
  | 'host_aktiv'
  | 'uebernehmen'
  | 'nicht_berechtigt'
  | 'niemand_verfuegbar';

export interface UebernahmePruefung {
  uebernehmen: boolean;
  grund: UebernahmeGrund;
  naechsterHostId: string | null;
  bisherigerHostId: string | null;
}

export interface HostUebernahmeEingabe {
  spieler: readonly HostSpielerSicht[];
  aktuellerHostId: string | null;
  ichId: string;
  jetzt: number;
  timeoutMs?: number;
}

/**
 * Entscheidet, ob "ich" den Host uebernehmen soll.
 * - Bin ich schon Host: nein.
 * - Lebt der aktuelle Host: nein.
 * - Sonst: ja, aber nur wenn ich der erste Kandidat der Reihenfolge bin.
 */
export function hostUebernahmePruefen(eingabe: HostUebernahmeEingabe): UebernahmePruefung {
  const { spieler, aktuellerHostId, ichId, jetzt } = eingabe;
  const timeoutMs = eingabe.timeoutMs ?? HOST_TIMEOUT_MS;

  if (aktuellerHostId !== null && aktuellerHostId === ichId) {
    return { uebernehmen: false, grund: 'ich_bin_host', naechsterHostId: ichId, bisherigerHostId: aktuellerHostId };
  }

  const host = aktuellerHostId !== null ? spieler.find((p) => p.id === aktuellerHostId) : undefined;
  if (host && !host.istKi && spielerLebt(host.letzterKontakt, jetzt, timeoutMs)) {
    return { uebernehmen: false, grund: 'host_aktiv', naechsterHostId: aktuellerHostId, bisherigerHostId: aktuellerHostId };
  }

  const kandidat = naechsterHost(spieler, aktuellerHostId, jetzt, timeoutMs);
  if (kandidat === null) {
    return { uebernehmen: false, grund: 'niemand_verfuegbar', naechsterHostId: null, bisherigerHostId: aktuellerHostId };
  }
  if (kandidat !== ichId) {
    return { uebernehmen: false, grund: 'nicht_berechtigt', naechsterHostId: kandidat, bisherigerHostId: aktuellerHostId };
  }
  return { uebernehmen: true, grund: 'uebernehmen', naechsterHostId: ichId, bisherigerHostId: aktuellerHostId };
}

/**
 * Doppel-Host-Schutz: Der Wechsel in der Datenbank darf nur ausgefuehrt werden,
 * wenn der gelesene Host noch der erwartete ist (CAS) und ich der Kandidat bin.
 */
export function hostAnspruchErlaubt(eingabe: {
  erwarteterHostId: string | null;
  gelesenerHostId: string | null;
  ichId: string;
  naechsterHostId: string | null;
}): boolean {
  if (eingabe.naechsterHostId === null) return false;
  if (eingabe.ichId !== eingabe.naechsterHostId) return false;
  if (eingabe.erwarteterHostId === eingabe.ichId) return false;
  return eingabe.erwarteterHostId === eingabe.gelesenerHostId;
}

/** Ist wieder ein Host-Herzschlag faellig? */
export function hostHerzschlagFaellig(
  letzterHerzschlag: number,
  jetzt: number,
  intervallMs: number = HOST_HERZSCHLAG_MS,
): boolean {
  if (!Number.isFinite(letzterHerzschlag)) return true;
  return jetzt - letzterHerzschlag >= intervallMs;
}

/**
 * Prueft, ob ein Host-Anspruch (z. B. aus einem Realtime-Broadcast) gueltig ist.
 * Ein Anspruch gilt nur, solange der bisherige Host stumm ist und der Anspruch
 * nicht aelter als die Frist ist.
 */
export function hostAnspruchGueltig(eingabe: {
  bisherigerHostId: string | null;
  bisherigerHostLetzterKontakt: number | null;
  anspruchstellerId: string;
  anspruchGestelltAm: number;
  jetzt: number;
  timeoutMs?: number;
}): boolean {
  const timeoutMs = eingabe.timeoutMs ?? HOST_TIMEOUT_MS;
  if (eingabe.anspruchstellerId === eingabe.bisherigerHostId) return false;
  if (!hostUeberfaellig(eingabe.bisherigerHostLetzterKontakt, eingabe.jetzt, timeoutMs)) return false;
  return eingabe.jetzt - eingabe.anspruchGestelltAm <= timeoutMs;
}
