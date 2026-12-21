// Europa-Krone – Ton im Browser: verbindet Ton-Baustein, Einstellungen und Knopf.
// Die Seite spielt erst nach der ersten Beruehrung Toene ab (Browser-Regel). Der Ton,
// der zu dieser ersten Beruehrung gehoert, wird kurz gemerkt und nach dem Entsperren gespielt.
import type {StorageLike} from '../game/storage';
import {
  ladeTonEinstellungen,
  normalisiereLautstaerke,
  speichereTonEinstellungen,
  type TonEinstellungen,
} from './einstellungen';
import {TonBaustein, type AudioKontextLike, type TonArt} from './toene';

/** So lange (ms) darf ein Ton auf das Entsperren des Audio-Kontexts warten. */
const WARTEZEIT_MS = 600;

let storageRef: StorageLike | null = null;
let baustein: TonBaustein | null = null;
let gestartet = false;
let warteschlange: {art: TonArt; zeit: number} | null = null;
const abonnenten = new Set<() => void>();

function erzeugeBrowserKontext(): AudioKontextLike | null {
  if (typeof window === 'undefined') return null;
  const fenster = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  const Ctor = fenster.AudioContext ?? fenster.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor() as unknown as AudioKontextLike;
  } catch {
    return null;
  }
}

function bausteinHolen(): TonBaustein {
  if (!baustein) {
    baustein = new TonBaustein({kontext: erzeugeBrowserKontext});
    const einstellungen = ladeTonEinstellungen(storageRef);
    baustein.setzeAn(einstellungen.an);
    baustein.setzeLautstaerke(einstellungen.lautstaerke);
  }
  return baustein;
}

/** Weckt den Audio-Kontext nach einer Beruehrung und spielt einen kurzen Warteton ab. */
function entsperren(): void {
  const b = bausteinHolen();
  const ctx = b.kontextHolen();
  if (!ctx || ctx.state === 'running') return;
  try {
    const laeuft = ctx.resume?.();
    if (laeuft && typeof laeuft.then === 'function') {
      laeuft
        .then(() => {
          if (ctx.state !== 'running') return;
          const offen = warteschlange;
          warteschlange = null;
          if (offen && Date.now() - offen.zeit <= WARTEZEIT_MS) b.spielen(offen.art);
        })
        .catch(() => {
          // Entsperren abgelehnt: dann bleibt es bis zur naechsten Beruehrung still.
        });
    }
  } catch {
    // Manche Browser werfen ohne Beruehrung: einfach still bleiben.
  }
}

/** Einmal beim Laden aufrufen: laedt die Einstellungen und horcht auf die erste Beruehrung. */
export function starteTon(storage: StorageLike | null): void {
  storageRef = storage;
  if (gestartet) {
    bausteinHolen();
    return;
  }
  gestartet = true;
  bausteinHolen();
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', entsperren, {capture: true, passive: true});
    window.addEventListener('touchstart', entsperren, {capture: true, passive: true});
    window.addEventListener('keydown', entsperren, {capture: true});
  }
}

/**
 * Spielt einen Ton. Ist der Audio-Kontext noch gesperrt (erste Beruehrung), wird der Ton
 * kurz gemerkt und direkt nach dem Entsperren gespielt.
 */
export function tonSpielen(art: TonArt): boolean {
  const b = bausteinHolen();
  if (!b.istAn() || b.holeLautstaerke() <= 0) return false;
  if (b.spielen(art)) return true;
  const ctx = b.kontextHolen();
  if (ctx && ctx.state !== 'running') {
    warteschlange = {art, zeit: Date.now()};
    entsperren();
  }
  return false;
}

export function tonIstAn(): boolean {
  return bausteinHolen().istAn();
}

export function tonLautstaerke(): number {
  return bausteinHolen().holeLautstaerke();
}

export function tonEinstellungen(): TonEinstellungen {
  const b = bausteinHolen();
  return {an: b.istAn(), lautstaerke: b.holeLautstaerke()};
}

function melden(): void {
  for (const cb of abonnenten) {
    try {
      cb();
    } catch {
      // Ein kaputter Zuhoerer darf die anderen nicht stoeren.
    }
  }
}

function speichern(): void {
  const b = bausteinHolen();
  speichereTonEinstellungen(storageRef, {an: b.istAn(), lautstaerke: b.holeLautstaerke()});
  melden();
}

/** Schaltet Ton an oder aus, speichert den Zustand und liefert den neuen Zustand. */
export function tonUmschalten(): boolean {
  const b = bausteinHolen();
  const an = !b.istAn();
  b.setzeAn(an);
  speichern();
  if (an) entsperren();
  return an;
}

/** Setzt die Lautstaerke (0..100), speichert sie und liefert den gerundeten Wert. */
export function tonLautstaerkeSetzen(wert: number): number {
  const b = bausteinHolen();
  const neu = normalisiereLautstaerke(wert);
  b.setzeLautstaerke(neu);
  speichern();
  return neu;
}

/** Meldet Aenderungen an Ton an/aus und Lautstaerke (fuer Knopf und Regler). */
export function tonAbonnieren(cb: () => void): () => void {
  abonnenten.add(cb);
  return () => {
    abonnenten.delete(cb);
  };
}
