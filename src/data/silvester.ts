/**
 * Silvester-Event V1.3: Countdown, Geschenk-Fenster und Belohnungen.
 * Rein datenbasiert & ohne DOM, damit es auch in Node-Tests und Server-Handlern läuft.
 */

export const SILVESTER_GIFT_UNLOCK_MS = new Date(2026, 11, 31, 0, 0, 0).getTime();

export interface SilvesterRewardSpec {
  coins: number;
  fmCoins: number;
  hoverboards: number;
  keys: number;
  unlockSkinId: string;
  unlockBoardId: string;
  badgeLabel: string;
}

export const SILVESTER_GIFT_REWARDS: SilvesterRewardSpec = {
  coins: 1500,
  fmCoins: 350,
  hoverboards: 5,
  keys: 3,
  unlockSkinId: 'silvester-koenig',
  unlockBoardId: 'feuerwerk-board',
  badgeLabel: 'Silvester 2026/27',
};

export interface SilvesterCountdown {
  expired: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function countdownTo(targetMs: number, nowMs: number): SilvesterCountdown {
  const diff = targetMs - nowMs;
  if (diff <= 0) return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  const totalSec = Math.floor(diff / 1000);
  return {
    expired: false,
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    minutes: Math.floor((totalSec % 3600) / 60),
    seconds: totalSec % 60,
  };
}

export interface SilvesterStatus {
  /** true ab 31.12.2026 00:00 Uhr: Geschenk kann abgeholt werden */
  unlocked: boolean;
  /** Countdown bis zum Freischalten des Geschenks (0, wenn bereits offen) */
  giftUnlockCountdown: SilvesterCountdown;
  /** Countdown bis Jahreswechsel (31.12. 23:59:59 lokal) */
  newYearCountdown: SilvesterCountdown;
  /** Feuerwerk-/Konfetti-Hauptfenster: 30.12. 18:00 bis 02.01. 12:00 */
  partyWindowActive: boolean;
  /** Erweiterte Festtags-Stimmung (28.12. bis 06.01.) */
  festiveSeason: boolean;
}

export function getSilvesterStatus(nowMs: number = Date.now()): SilvesterStatus {
  const now = new Date(nowMs);
  // Ziel bleibt der Jahreswechsel 2026/27; danach bleibt der Countdown abgelaufen.
  const newYearTarget = new Date(2026, 11, 31, 23, 59, 59, 0).getTime();
  const partyStart = new Date(2026, 11, 30, 18, 0, 0).getTime();
  const partyEnd = new Date(2027, 0, 2, 12, 0, 0).getTime();
  const seasonStart = new Date(2026, 11, 28, 0, 0, 0).getTime();
  const seasonEnd = new Date(2027, 0, 6, 23, 59, 59).getTime();

  return {
    unlocked: nowMs >= SILVESTER_GIFT_UNLOCK_MS,
    giftUnlockCountdown: countdownTo(SILVESTER_GIFT_UNLOCK_MS, nowMs),
    newYearCountdown: countdownTo(newYearTarget, nowMs),
    partyWindowActive: nowMs >= partyStart && nowMs <= partyEnd,
    festiveSeason: nowMs >= seasonStart && nowMs <= seasonEnd,
  };
}

export function formatSilvesterCountdown(cd: SilvesterCountdown): string {
  if (cd.expired) return '00:00:00';
  const hh = String(cd.days * 24 + cd.hours).padStart(2, '0');
  return `${hh}:${String(cd.minutes).padStart(2, '0')}:${String(cd.seconds).padStart(2, '0')}`;
}
