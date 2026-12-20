/**
 * Erholung nach Störungen (v9.10): langer Hintergrund-Aufenthalt und Netzabbruch im
 * Mehrspieler. Reine Logik mit klaren Meldungen in einfachem Deutsch.
 */

/** Ab dieser Dauer im Hintergrund gilt der Tab als „zu lange weg“. */
export const LONG_BACKGROUND_MS = 45000;

export interface BackgroundReturn {
  /** true = der Tab war lange im Hintergrund, das Spiel sollte sanft nachziehen. */
  long: boolean;
  message: string | null;
}

function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return 'fast eine Minute';
  return minutes === 1 ? 'etwa eine Minute' : `etwa ${minutes} Minuten`;
}

/** Bewertet die Zeit, die der Tab im Hintergrund war. */
export function backgroundReturn(hiddenMs: number): BackgroundReturn {
  const safe = Number.isFinite(hiddenMs) ? Math.max(0, hiddenMs) : 0;
  if (safe < LONG_BACKGROUND_MS) return { long: false, message: null };
  return {
    long: true,
    message: `Du warst ${formatDuration(safe)} im Hintergrund. Das Spiel läuft jetzt an der letzten Stelle weiter.`,
  };
}

export const NETWORK_OFFLINE_MESSAGE =
  'Die Internetverbindung ist weg. Das Spiel läuft im Einzelspieler weiter. Das Mehrspieler-Spiel wartet, bis du wieder online bist.';
export const NETWORK_BACK_MESSAGE = 'Du bist wieder online. Die Verbindung wird wiederhergestellt.';
export const NETWORK_RETRY_LABEL = 'Erneut verbinden';
export const NETWORK_STILL_OFFLINE_MESSAGE =
  'Du bist noch nicht wieder online. Prüfe dein WLAN oder deine mobilen Daten und tippe dann auf „Erneut verbinden“.';
export const NETWORK_FAILED_MESSAGE =
  'Die Verbindung ist abgebrochen. Tippe auf „Erneut verbinden“, um es noch einmal zu versuchen. Dein Spiel läuft weiter.';

export type NetworkStatus = 'online' | 'offline' | 'retrying' | 'failed';

/** Beobachtet die Verbindung im Mehrspieler und zählt Fehlversuche. */
export class NetworkWatch {
  private online: boolean;
  private failures = 0;
  status: NetworkStatus = 'online';
  /** Zeitpunkt, seit dem der Tab offline ist (0 = nicht offline). */
  offlineSince = 0;

  constructor(initiallyOnline = true) {
    this.online = initiallyOnline;
    this.status = initiallyOnline ? 'online' : 'offline';
  }

  get isOnline(): boolean {
    return this.online;
  }

  get failureCount(): number {
    return this.failures;
  }

  /**
   * Meldet den Browser-Zustand (online/offline). Gibt zurück, ob sich der Zustand
   * geändert hat und ob die Verbindung gerade zurückgekommen ist.
   */
  setOnline(online: boolean, now: number = Date.now()): { changed: boolean; recovered: boolean } {
    const next = online === true;
    const changed = next !== this.online;
    const recovered = changed && next;
    this.online = next;
    if (!next) {
      if (this.offlineSince === 0) this.offlineSince = now;
      this.status = 'offline';
    } else {
      this.offlineSince = 0;
      if (changed || this.status === 'retrying') {
        this.status = 'online';
        this.failures = 0;
      }
    }
    return { changed, recovered };
  }

  /** „Erneut verbinden“ getippt: zeigt an, ob überhaupt Netz da ist. */
  requestRetry(now: number = Date.now()): { canTry: boolean; message: string } {
    if (!this.online) {
      this.status = 'offline';
      return { canTry: false, message: NETWORK_STILL_OFFLINE_MESSAGE };
    }
    this.status = 'retrying';
    this.offlineSince = now;
    return { canTry: true, message: 'Verbindung wird wiederhergestellt …' };
  }

  /** Ergebnis eines Verbindungsversuchs. Nach 3 Fehlversuchen gilt sie als abgebrochen. */
  noteAttempt(success: boolean): NetworkStatus {
    if (success) {
      this.failures = 0;
      this.online = true;
      this.offlineSince = 0;
      this.status = 'online';
      return this.status;
    }
    this.failures += 1;
    this.status = this.online && this.failures < 3 ? 'retrying' : 'failed';
    return this.status;
  }

  message(): string | null {
    if (this.status === 'offline') return NETWORK_OFFLINE_MESSAGE;
    if (this.status === 'failed') return NETWORK_FAILED_MESSAGE;
    return null;
  }

  showRetryButton(): boolean {
    return this.status === 'offline' || this.status === 'retrying' || this.status === 'failed';
  }
}
