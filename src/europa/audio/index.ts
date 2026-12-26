// Europa-Krone – Ton im Browser: verbindet Effekt-Baustein, Hintergrundmusik, Kulisse
// und Einstellungen. Die Seite spielt erst nach der ersten Beruehrung Toene ab
// (Browser-Regel). Musik ist standardmaessig aus und startet erst nach dem Einschalten.
// Bei Tab-Wechsel oder pausiertem Spiel bleibt alles still.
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
/** Spiel ist pausiert (Pause-Knopf oder Spielende). */
let spielPausiert = false;
/** Tab ist im Hintergrund (document.hidden). */
let tabVersteckt = false;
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

function istRuhig(): boolean {
  return spielPausiert || tabVersteckt;
}

function effekteAktiv(): boolean {
  return einstellungen.an && einstellungen.geraeuscheAn && einstellungen.effekte > 0;
}

function musikAktiv(): boolean {
  return einstellungen.an && einstellungen.musikAn && einstellungen.musik > 0;
}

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
  }
  baustein.setzeAn(einstellungen.an && einstellungen.geraeuscheAn);
  baustein.setzeLautstaerke(einstellungen.effekte);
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
    if (istRuhig()) return;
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
  const laeuft = Boolean(ctx && ctx.state === 'running' && !istRuhig());
  if (beendet) {
    m.stoppe();
    k.setzeAn(false, 0);
    return;
  }
  m.setzeLage(lage);
  m.setzeStueck(walk ? 'lauf' : 'karte');
  m.setzeLautstaerke(kanalPegel(einstellungen, 'musik'));
  if (musikAktiv() && laeuft) m.starte();
  else m.stoppe();
  const kulissePegel = kanalPegel(einstellungen, 'effekte') * (0.3 + 0.7 * wasserAnteil);
  k.setzeAn(laeuft && walk && einstellungen.an && einstellungen.geraeuscheAn && kulissePegel > 0, kulissePegel);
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
    if (wartendesJingle && !istRuhig() && pegel > 0) {
      spieleJingle(ctx, wartendesJingle, pegel);
      wartendesJingle = null;
    }
    const offen = warteschlange;
    warteschlange = null;
    if (offen && Date.now() - offen.zeit <= WARTEZEIT_MS && !istRuhig() && effekteAktiv()) b.spielen(offen.art);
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

/** Pause/Hintergrund anwenden: still bleiben und Kontext anhalten; sonst fortsetzen. */
function pauseAnwenden(): void {
  const ctx = kontext();
  if (istRuhig()) {
    try {
      musikHolen().stoppe();
    } catch {
      // Ignorieren: Musik bleibt dann einfach stehen.
    }
    try {
      kulisseHolen().setzeAn(false, 0);
    } catch {
      // Ignorieren.
    }
    if (ctx && ctx.state === 'running') {
      try {
        const p = ctx.suspend?.();
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      } catch {
        // Suspend nicht moeglich: Musik ist bereits gestoppt.
      }
    }
    return;
  }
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
          if (istRuhig()) return;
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

/** Tab-Wechsel: im Hintergrund pausieren, beim Zurueckkommen fortsetzen. */
function sichtbarkeitGeaendert(): void {
  if (typeof document === 'undefined') return;
  tabVersteckt = Boolean(document.hidden);
  pauseAnwenden();
}

/** Einmal beim Laden aufrufen: laedt die Einstellungen und horcht auf die erste Beruehrung. */
export function starteTon(storage: StorageLike | null): void {
  storageRef = storage;
  einstellungen = ladeTonEinstellungen(storage);
  bausteinHolen();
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
    tabVersteckt = Boolean(document.hidden);
    document.addEventListener('visibilitychange', sichtbarkeitGeaendert);
  }
}

/**
 * Spielt einen Effekt-Ton. Ist der Audio-Kontext noch gesperrt (erste Beruehrung), wird
 * der Ton kurz gemerkt und direkt nach dem Entsperren gespielt. Bei Pause oder im
 * Hintergrund bleibt es still.
 */
export function tonSpielen(art: TonArt): boolean {
  if (istRuhig() || !effekteAktiv()) return false;
  const b = bausteinHolen();
  if (!b.istAn() || b.holeLautstaerke() <= 0) return false;
  if (b.spielen(art)) return true;
  const ctx = b.kontextHolen();
  if (ctx && ctx.state !== 'running' && !istRuhig()) {
    warteschlange = {art, zeit: Date.now()};
    entsperren();
  }
  return false;
}

/** Musik-Lage, Modus (Karte/Laufen), Pause und Spielende setzen. */
export function audioLageSetzen(neu: {
  modus?: SpielModus;
  walk?: boolean;
  krieg?: boolean;
  pausiert?: boolean;
  beendet?: 'sieg' | 'niederlage' | null;
}): void {
  const ruhigVorher = istRuhig();
  if (neu.modus !== undefined) modus = neu.modus;
  if (neu.walk !== undefined) walk = neu.walk;
  if (neu.krieg !== undefined) lage = neu.krieg ? 'krieg' : 'frieden';
  if (neu.pausiert !== undefined) spielPausiert = Boolean(neu.pausiert);
  if (neu.beendet !== undefined) {
    beendet = neu.beendet;
    if (!beendet) wartendesJingle = null;
  }
  // modus wird derzeit nur mitgefuehrt; Karte/Ansicht/Spiel nutzen dasselbe ruhige Stueck.
  void modus;
  if (istRuhig() !== ruhigVorher) pauseAnwenden();
  else musikSynchronisieren();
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
  if (!musikAktiv() || pegel <= 0) return;
  const ctx = baustein?.kontextHolen() ?? null;
  if (ctx && ctx.state === 'running' && !istRuhig()) {
    spieleJingle(ctx, art, pegel);
  } else if (!istRuhig()) {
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

export function musikIstAn(): boolean {
  return einstellungen.musikAn;
}

export function geraeuscheIstAn(): boolean {
  return einstellungen.geraeuscheAn;
}

/** Bisher gestartete Geraeusche (fuer Tests und Browser-Pruefung). */
export function tonGespielteAnzahl(): number {
  return baustein ? baustein.gespielteAnzahl() : 0;
}

/** Laeuft die Hintergrundmusik gerade? */
export function musikLaeuft(): boolean {
  return musik ? musik.istAktiv() : false;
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
  einstellungen = {...einstellungen, an: !einstellungen.an};
  bausteinHolen().setzeAn(einstellungen.an && einstellungen.geraeuscheAn);
  speichern();
  if (einstellungen.an && !istRuhig()) entsperren();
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

/** Setzt die Geraeusche-Lautstaerke (0..100), speichert sie und liefert den gerundeten Wert. */
export function tonEffekteSetzen(wert: number): number {
  const neu = normalisiereEffekte(wert);
  einstellungen = {...einstellungen, effekte: neu};
  bausteinHolen().setzeLautstaerke(neu);
  speichern();
  musikSynchronisieren();
  return neu;
}

/** Schaltet die Musik an oder aus (Standard aus), speichert und startet sie ggf. nach Klick. */
export function musikAnSetzen(an: boolean): boolean {
  einstellungen = {...einstellungen, musikAn: Boolean(an)};
  speichern();
  if (einstellungen.musikAn && einstellungen.an && !istRuhig()) entsperren();
  musikSynchronisieren();
  return einstellungen.musikAn;
}

export function musikUmschalten(): boolean {
  return musikAnSetzen(!einstellungen.musikAn);
}

/** Schaltet die Geraeusche an oder aus (Standard an), speichert den Zustand. */
export function geraeuscheAnSetzen(an: boolean): boolean {
  einstellungen = {...einstellungen, geraeuscheAn: Boolean(an)};
  bausteinHolen().setzeAn(einstellungen.an && einstellungen.geraeuscheAn);
  speichern();
  musikSynchronisieren();
  return einstellungen.geraeuscheAn;
}

export function geraeuscheUmschalten(): boolean {
  return geraeuscheAnSetzen(!einstellungen.geraeuscheAn);
}

/** Meldet Aenderungen an Ton, Musik und Geraeuschen (fuer Knoepfe und Regler). */
export function tonAbonnieren(cb: () => void): () => void {
  abonnenten.add(cb);
  return () => {
    abonnenten.delete(cb);
  };
}
