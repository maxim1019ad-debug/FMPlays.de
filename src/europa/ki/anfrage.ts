// Europa-Krone – Anfrage an die echte KI ueber den eigenen Server /api/ki.
// Der Browser schickt nur die kurze Lage als JSON. Der Server baut den Prompt,
// fragt die Anbieter mit seinen Schluesseln und gibt nur die gepruefte Aktion zurueck.
// Fehlt der Server oder faellt er aus, kommt null zurueck und der Regel-Bot uebernimmt.
import {parseAktion} from './aktion';
import type {Aktion, Lagebericht} from './typen';

/** Server-Endpunkt der echten KI. */
export const ECHTE_KI_ENDPUNKT = '/api/ki';
/** Zeitlimit fuer die Server-Anfrage in Millisekunden (Server: 3 Anbieter x 4 s). */
export const ECHTE_KI_TIMEOUT_MS = 15_000;
/** Pause nach einer 429-Antwort des Servers, damit die Bremse nicht dauernd anschlaegt. */
export const ECHTE_KI_PAUSE_NACH_429_MS = 60_000;

export interface AnfrageOptionen {
  /** Fuer Tests: eigene fetch-Funktion. Standard ist window.fetch/globalThis.fetch. */
  fetch?: typeof fetch;
  /** Zeitlimit fuer die Server-Anfrage; Standard 15000 ms. */
  timeoutMs?: number;
  /** Fuer Tests: eigene Uhr in Millisekunden. */
  jetzt?: () => number;
}

const aktiveController = new Set<AbortController>();
let abbruchStand = 0;
let pauseBis = 0;
let serverHinweisGezeigt = false;
let drosselHinweisBis = 0;

/** Setzt Zustand, Pause und Hinweis-Zeiger zurueck (nur fuer Tests). */
export function echteKiAnbieterZuruecksetzen(): void {
  abbruchStand += 1;
  for (const controller of aktiveController) controller.abort();
  aktiveController.clear();
  pauseBis = 0;
  drosselHinweisBis = 0;
  serverHinweisGezeigt = false;
}

/** Bricht alle laufenden Anfragen ab (z. B. wenn der Schalter auf aus geht). */
export function brichAlleKiAnfragenAb(): void {
  abbruchStand += 1;
  for (const controller of aktiveController) controller.abort();
  aktiveController.clear();
}

function meldeServerFehlt(): void {
  if (serverHinweisGezeigt) return;
  serverHinweisGezeigt = true;
  try {
    console.warn('[Europa-Krone] KI-Server /api/ki fehlt oder antwortet nicht. Der Regel-Bot uebernimmt.');
  } catch {
    // Konsole darf nie stoeren.
  }
}

function meldeDrossel(jetzt: number): void {
  if (jetzt < drosselHinweisBis) return;
  drosselHinweisBis = jetzt + ECHTE_KI_PAUSE_NACH_429_MS;
  try {
    console.warn('[Europa-Krone] KI-Server drosselt (429). Der Regel-Bot uebernimmt vorerst.');
  } catch {
    // Konsole darf nie stoeren.
  }
}

function leseJsonAntwort(text: string): Record<string, unknown> | null {
  try {
    const daten: unknown = JSON.parse(text);
    if (!daten || typeof daten !== 'object' || Array.isArray(daten)) return null;
    return daten as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Fragt die echte KI ueber /api/ki. Schickt nur die Lage als JSON.
 * Liefert die gepruefte Aktion oder null bei jedem Fehler (Server fehlt, 429,
 * Zeitlimit, kaputte Antwort). Der Tick wartet nie darauf.
 */
export async function frageEchteKi(
  lage: Lagebericht,
  optionen: AnfrageOptionen = {},
): Promise<Aktion | null> {
  const fetchImpl =
    optionen.fetch ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  if (!fetchImpl) return null;
  const jetzt = optionen.jetzt ?? (() => Date.now());
  if (jetzt() < pauseBis) return null;
  const timeoutMs = optionen.timeoutMs ?? ECHTE_KI_TIMEOUT_MS;

  const controller = new AbortController();
  aktiveController.add(controller);
  const vorher = abbruchStand;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let zeitAb = false;
  try {
    const zeitlimit = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        zeitAb = true;
        controller.abort();
        resolve(null);
      }, timeoutMs);
    });
    const anfrage = (async () => {
      let antwort: Response;
      try {
        antwort = await fetchImpl(ECHTE_KI_ENDPUNKT, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({lage}),
          signal: controller.signal,
        });
      } catch {
        return null;
      }
      if (abbruchStand !== vorher) return null;
      const status = typeof antwort.status === 'number' ? antwort.status : 0;
      if (status === 429) {
        try {
          pauseBis = jetzt() + ECHTE_KI_PAUSE_NACH_429_MS;
          meldeDrossel(jetzt());
        } catch {
          // Ignorieren.
        }
        return null;
      }
      const art = antwort.headers?.get?.('content-type') ?? '';
      if (!art.toLowerCase().includes('application/json')) {
        // Lokal ohne Server liefert Vite eine HTML-Seite oder 404/405: kein KI-Server.
        meldeServerFehlt();
        return null;
      }
      let text: string;
      try {
        text = await antwort.text();
      } catch {
        return null;
      }
      if (abbruchStand !== vorher) return null;
      const daten = leseJsonAntwort(text);
      if (!daten) return null;
      if (status === 404 || status === 405 || status === 501) {
        meldeServerFehlt();
        return null;
      }
      if (!antwort.ok || daten.ok !== true) return null;
      if (!daten.aktion || typeof daten.aktion !== 'object') return null;
      return parseAktion(JSON.stringify(daten.aktion));
    })();
    const ergebnis = await Promise.race([anfrage, zeitlimit]);
    // Abbruch durch Schalter aus: sofort aufhoeren, kein Fehler-Hinweis.
    if (abbruchStand !== vorher || zeitAb) return null;
    return ergebnis;
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    aktiveController.delete(controller);
  }
}
