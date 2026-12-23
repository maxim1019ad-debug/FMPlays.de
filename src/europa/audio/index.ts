// Europa-Krone – Ton im Browser: verbindet Effekt-Baustein, Hintergrundmusik, Kulisse
// und Einstellungen. Die Seite spielt erst nach der ersten Beruehrung Toene ab
// (Browser-Regel). Bei Tab-Wechsel pausiert alles und laeuft beim Zurueckkommen weiter.
import type {StorageLike} from '../game/storage';
import {
  kanalPegel,
  ladeTonEinstellungen,
  normalisiereEffekte,
  normalisiereMusik,
  speichereTonEinstellungen,
  standardTonEinstellungen,
  type TonEinstellungen,
} from './einstellungen';
import {KulisseBaustein, type KulisseKontextLike} from './kulisse';
import type {MusikLage, MusikStueck, SpielModus} from './lage';
import {MusikBaustein, spieleJingle} from './musik';
import {TonBaustein, type AudioKontextLike, type TonArt} from './toene';

/** So lange (ms) darf ein Ton auf das Entsperren des Audio-Kontexts warten. */
const WARTEZEIT_MS = 600;
/** Abstand des Musik-Takts in Millisekunden (plant Noten kurz im Voraus). */
const TAKT_MS = 120;

let storageRef: StorageLike | null = null;
let baustein: TonBaustein | null = null;
let musik: MusikBaustein | null = null;
let kulisse: KulisseBaustein | null = null;
let einstellungen: TonEinstellungen = standardTonEinstellungen();
let gestartet = false;
let entsperrt = false;
let pausiert = false;
let taktUhr: ReturnType<typeof setInterval> | null = null;
let warteschlange: {art: TonArt; zeit: number} | null = null;
let wartendesJingle: 'sieg' | 'niederlage' | null = null;
let modus: SpielModus = 'start';
let walk = false;
let lage: MusikLage = 'frieden';
let beendet: MusikStueck | null = null;
/** v5.14: Anteil Meer im Blick (0..1) – steuert, wie stark das Meerrauschen klingt. */
let wasserAnteil = 0.4;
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

function kontext(): AudioKontextLike | null {
  return baustein ? baustein.kontextHolen() : null;
}

function bausteinHolen(): TonBaustein {
  if (!baustein) {
    baustein = new TonBaustein({kontext: erzeugeBrowserKontext});
    baustein.setzeAn(einstellungen.an);
    baustein.setzeLautstaerke(einstellungen.effekte);
  }
  return baustein;
}

function musikHolen(): MusikBaustein {
  if (!musik) musik = new MusikBaustein({kontext});
  return musik;
}

function kulisseHolen(): KulisseBaustein {
  if (!kulisse) kulisse = new KulisseBaustein({kontext: () => kontext() as KulisseKontextLike | null});
  return kulisse;
}

function starteTakt(): void {
  if (taktUhr !== null) return;
  if (typeof setInterval !== 'function') return;
  taktUhr = setInterval(() => {
    if (pausiert) return;
    try {
      musikHolen().tick();
    } catch {
      // Ein Taktfehler darf das Spiel nicht stoeren.
    }
  }, TAKT_MS);
  // Im Hintergrund (Node-Tests) soll der Takt den Prozess nicht offen halten.
  const uhr = taktUhr as unknown as {unref?: () => void};
  if (uhr && typeof uhr.unref === 'function') uhr.unref();
}

/** Bringt Musik und Kulisse auf den aktuellen Stand (Lage, Stueck, Lautstaerke, Pause). */
function musikSynchronisieren(): void {
  const m = musikHolen();
  const k = kulisseHolen();
  const ctx = kontext();
  const laeuft = Boolean(ctx && ctx.state === 'running' && !pausiert);
  if (beendet) {
    m.stoppe();
    k.setzeAn(false, 0);
    return;
  }
  m.setzeLage(lage);
  m.setzeStueck(walk ? 'lauf' : 'karte');
  m.setzeLautstaerke(kanalPegel(einstellungen, 'musik'));
  if (einstellungen.an && einstellungen.musik > 0 && laeuft) m.starte();
  else m.stoppe();
  const kulissePegel = kanalPegel(einstellungen, 'effekte') * (0.3 + 0.7 * wasserAnteil);
  k.setzeAn(laeuft && walk && kulissePegel > 0, kulissePegel);
}

/** Weckt den Audio-Kontext nach einer Beruehrung, startet Musik und spielt einen Warteton. */
function entsperren(): void {
  const b = bausteinHolen();
  const ctx = b.kontextHolen();
  if (!ctx) return;
  const fertig = (): void => {
    if (ctx.state !== 'running') return;
    entsperrt = true;
    starteTakt();
    musikSynchronisieren();
    const pegel = kanalPegel(einstellungen, 'musik');
    if (wartendesJingle && !pausiert && pegel > 0) {
      spieleJingle(ctx, wartendesJingle, pegel);
      wartendesJingle = null;
    }
    const offen = warteschlange;
    warteschlange = null;
    if (offen && Date.now() - offen.zeit <= WARTEZEIT_MS && !pausiert) b.spielen(offen.art);
  };
  if (ctx.state === 'running') {
    fertig();
    return;
  }
  try {
    const laeuft = ctx.resume?.();
    if (laeuft && typeof laeuft.then === 'function') {
      laeuft.then(fertig).catch(() => {
        // Entsperren abgelehnt: dann bleibt es bis zur naechsten Beruehrung still.
      });
    }
  } catch {
    // Manche Browser werfen ohne Beruehrung: einfach still bleiben.
  }
}

/** Tab-Wechsel: im Hintergrund pausieren, beim Zurueckkommen fortsetzen. */
function sichtbarkeitGeaendert(): void {
  if (typeof document === 'undefined') return;
  const ctx = kontext();
  if (document.hidden) {
    pausiert = true;
    try {
      const p = ctx?.suspend?.();
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    } catch {
      // Suspend nicht moeglich: Musik bleibt dann eben leiser im Hintergrund.
    }
    return;
  }
  pausiert = false;
  if (!ctx) return;
  if (ctx.state === 'running') {
    entsperrt = true;
    starteTakt();
    musikSynchronisieren();
    return;
  }
  if (!entsperrt) return;
  try {
    const laeuft = ctx.resume?.();
    if (laeuft && typeof laeuft.then === 'function') {
      laeuft
        .then(() => {
          if (pausiert) return;
          entsperrt = true;
          starteTakt();
          musikSynchronisieren();
        })
        .catch(() => undefined);
    }
  } catch {
    // Weiter still, bis zur naechsten Beruehrung.
  }
}

/** Einmal beim Laden aufrufen: laedt die Einstellungen und horcht auf die erste Beruehrung. */
export function starteTon(storage: StorageLike | null): void {
  storageRef = storage;
  einstellungen = ladeTonEinstellungen(storage);
  const b = bausteinHolen();
  b.setzeAn(einstellungen.an);
  b.setzeLautstaerke(einstellungen.effekte);
  if (gestartet) {
    musikSynchronisieren();
    return;
  }
  gestartet = true;
  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', entsperren, {capture: true, passive: true});
    window.addEventListener('touchstart', entsperren, {capture: true, passive: true});
    window.addEventListener('keydown', entsperren, {capture: true});
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', sichtbarkeitGeaendert);
  }
}

/**
 * Spielt einen Effekt-Ton. Ist der Audio-Kontext noch gesperrt (erste Beruehrung), wird
 * der Ton kurz gemerkt und direkt nach dem Entsperren gespielt.
 */
export function tonSpielen(art: TonArt): boolean {
  const b = bausteinHolen();
  if (!b.istAn() || b.holeLautstaerke() <= 0) return false;
  if (b.spielen(art)) return true;
  const ctx = b.kontextHolen();
  if (ctx && ctx.state !== 'running' && !pausiert) {
    warteschlange = {art, zeit: Date.now()};
    entsperren();
  }
  return false;
}

/** Musik-Lage, Modus (Karte/Laufen) und Spielende setzen. */
export function audioLageSetzen(neu: {
  modus?: SpielModus;
  walk?: boolean;
  krieg?: boolean;
  beendet?: 'sieg' | 'niederlage' | null;
}): void {
  if (neu.modus !== undefined) modus = neu.modus;
  if (neu.walk !== undefined) walk = neu.walk;
  if (neu.krieg !== undefined) lage = neu.krieg ? 'krieg' : 'frieden';
  if (neu.beendet !== undefined) {
    beendet = neu.beendet;
    if (!beendet) wartendesJingle = null;
  }
  // modus wird derzeit nur mitgefuehrt; Karte/Ansicht/Spiel nutzen dasselbe ruhige Stueck.
  void modus;
  musikSynchronisieren();
}

/** v5.14: Anteil Meer im Kamerablick (0..1) setzen; das Meerrauschen wird dann lauter oder leiser. */
export function wasserAnteilSetzen(anteil: number): void {
  if (!Number.isFinite(anteil)) return;
  const sauber = Math.max(0, Math.min(1, anteil));
  if (Math.abs(sauber - wasserAnteil) < 0.03) return;
  wasserAnteil = sauber;
  musikSynchronisieren();
}

/** Kurze Sieg- oder Niederlage-Musik statt der Hintergrundmusik. */
export function ergebnisMusikSpielen(art: 'sieg' | 'niederlage'): void {
  beendet = art;
  musikHolen().stoppe();
  kulisseHolen().setzeAn(false, 0);
  const pegel = kanalPegel(einstellungen, 'musik');
  if (!einstellungen.an || pegel <= 0) return;
  const ctx = baustein?.kontextHolen() ?? null;
  if (ctx && ctx.state === 'running' && !pausiert) {
    spieleJingle(ctx, art, pegel);
  } else {
    wartendesJingle = art;
    entsperren();
  }
}

export function tonIstAn(): boolean {
  return einstellungen.an;
}

export function tonEinstellungen(): TonEinstellungen {
  return {...einstellungen};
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
  speichereTonEinstellungen(storageRef, einstellungen);
  melden();
}

/** Schaltet alles an oder aus, speichert den Zustand und liefert den neuen Zustand. */
export function tonUmschalten(): boolean {
  const b = bausteinHolen();
  einstellungen = {...einstellungen, an: !einstellungen.an};
  b.setzeAn(einstellungen.an);
  speichern();
  if (einstellungen.an) entsperren();
  musikSynchronisieren();
  return einstellungen.an;
}

/** Setzt die Musik-Lautstaerke (0..100), speichert sie und liefert den gerundeten Wert. */
export function tonMusikSetzen(wert: number): number {
  const neu = normalisiereMusik(wert);
  einstellungen = {...einstellungen, musik: neu};
  speichern();
  musikSynchronisieren();
  return neu;
}

/** Setzt die Effekt-Lautstaerke (0..100), speichert sie und liefert den gerundeten Wert. */
export function tonEffekteSetzen(wert: number): number {
  const neu = normalisiereEffekte(wert);
  einstellungen = {...einstellungen, effekte: neu};
  bausteinHolen().setzeLautstaerke(neu);
  speichern();
  musikSynchronisieren();
  return neu;
}

/** Meldet Aenderungen an Ton an/aus, Musik und Effekten (fuer Knoepfe und Regler). */
export function tonAbonnieren(cb: () => void): () => void {
  abonnenten.add(cb);
  return () => {
    abonnenten.delete(cb);
  };
}
