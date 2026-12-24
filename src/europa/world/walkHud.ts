// HUD für den 3D-Lauf-Modus von "Europa-Krone" (v4.0): höchstens 7 Knöpfe sichtbar.
// Links 3 runde Seitenknöpfe (Stadt, Militär, Wirtschaft), rechts 2 (Weltlage, Diplomatie),
// dazu der Sprungknopf (eingabe.ts) und der Menü-Knopf oben rechts. Dazu oben eine Pille
// (44 bis 52 px hoch) und unten ein News-Ticker (28 bis 34 px hoch).
// Alles andere (Folgen, Einstellungen, Pause, Karte / Zu Fuss, Schulterblick)
// liegt im aufklappbaren Menü.
import {GRAFIK_NAMEN, type GrafikStufe} from './grafik';

/** Höchstzahl sichtbarer Knöpfe im Lauf-HUD: 5 Seitenknöpfe + Sprung + Menü. */
export const WALK_HUD_KNOPFBAR = 7;
/** Höchstzahl der HUD-Elemente im Lauf-Modus (Joystick, Wischfläche, Pille, Ticker, Knöpfe). */
export const WALK_HUD_ELEMENTE = 7;

export type WalkMenueZiel =
  | 'stadt'
  | 'armee'
  | 'wirtschaft'
  | 'weltlage'
  | 'diplomatie'
  | 'meldungen'
  | 'folgen'
  | 'einstellungen'
  | 'pause'
  | 'karte';

export interface WalkHudOptionen {
  container: HTMLElement;
  /** Läuft ein Spiel? Dann gibt es die Seitenknöpfe, "Pause" und "Folgen". */
  spielAktiv: boolean;
  schulterAn: boolean;
  onZiel: (ziel: WalkMenueZiel) => void;
  onSchulter: (an: boolean) => void;
  /** v5.14: aktueller Ton-Zustand und Umschalter (im Menü). */
  tonAn?: boolean;
  onTon?: () => boolean;
  /** v6.6: aktuelle Grafikstufe und Weiterschalter (im Menü). */
  grafik?: GrafikStufe;
  onGrafik?: () => GrafikStufe;
}

export interface WalkHud {
  el: HTMLDivElement;
  setzeInfo(text: string): void;
  setzeTicker(text: string): void;
  setzeOffen(offen: boolean): void;
  istOffen(): boolean;
  setzeSchulter(an: boolean): void;
  /** v5.14: Beschriftung des Ton-Schalters im Menü aktualisieren. */
  setzeTon(an: boolean): void;
  /** v6.6: Beschriftung des Grafik-Schalters im Menü aktualisieren. */
  setzeGrafik(stufe: GrafikStufe): void;
  /** Kartenansicht an/aus: Menü-Eintrag wechselt zwischen "Karte" und "Zu Fuss". */
  setzeKartenModus(an: boolean): void;
  entfernen(): void;
}

/** Kurze Infozeile für die obere Pille (einzeilig, ohne Fachbegriffe). */
export function walkInfoText(opt: {land: string; tag?: number; geld?: number; stufe?: string}): string {
  const land = (opt.land || 'Europa').trim();
  const tag = opt.tag ?? 1;
  const geld = Math.round(opt.geld ?? 0);
  const geldText = geld.toLocaleString('de-DE');
  const stufe = (opt.stufe ?? '').trim();
  if (stufe) return `${land} · Tag ${tag} · ${stufe} · ${geldText} Geld`;
  return `${land} · Tag ${tag} · ${geldText} Geld`;
}

interface KnopfEintrag {
  ziel: WalkMenueZiel;
  text: string;
  titel: string;
  testId: string;
  nurSpiel?: boolean;
}

/** v5.13: klare Symbole für die Seitenknöpfe (einheitlicher Strich-Stil, wie die Rail-Knöpfe). */
const SEITEN_ICONS: Record<string, string> = {
  stadt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V9l5-3 5 3v4h6v7M4 20h16M8 12h2M8 16h2M16 16h2"/></svg>',
  armee: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.2-2.8 7.6-7 9-4.2-1.4-7-4.8-7-9V6z M9 11.5l2 2 4-4"/></svg>',
  wirtschaft: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19h16M7 16V9M12 16V5M17 16v-5M4 19l5-5 4 2 6-7"/></svg>',
  weltlage: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.5 2.4 3.8 5 3.8 8s-1.3 5.6-3.8 8c-2.5-2.4-3.8-5-3.8-8S9.5 6.4 12 4z"/></svg>',
  diplomatie: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h11v7H8l-4 3z M13 10h7v7h-3l-2 2v-2h-2"/></svg>',
};

/** Linke Seitenknöpfe (immer sichtbar im Spiel). */
const LINKE_KNOEPFE: readonly KnopfEintrag[] = [
  {ziel: 'stadt', text: 'Stadt', titel: 'Stadt öffnen', testId: 'ek-walk-stadt', nurSpiel: true},
  {ziel: 'armee', text: 'Militär', titel: 'Militär öffnen', testId: 'ek-walk-armee', nurSpiel: true},
  {ziel: 'wirtschaft', text: 'Wirtschaft', titel: 'Wirtschaft öffnen', testId: 'ek-walk-wirtschaft', nurSpiel: true},
];

/** Rechte Seitenknöpfe (über dem Sprungknopf). */
const RECHTE_KNOEPFE: readonly KnopfEintrag[] = [
  {ziel: 'weltlage', text: 'Weltlage', titel: 'Weltlage öffnen', testId: 'ek-walk-weltlage'},
  {ziel: 'diplomatie', text: 'Diplomatie', titel: 'Diplomatie öffnen', testId: 'ek-walk-diplomatie'},
];

interface MenueEintrag {
  ziel: WalkMenueZiel;
  text: string;
  testId: string;
  nurSpiel?: boolean;
}

const MENUE_EINTRAEGE: readonly MenueEintrag[] = [
  {ziel: 'meldungen', text: 'Meldungen', testId: 'ek-walk-meldungen', nurSpiel: true},
  {ziel: 'folgen', text: 'Folgen', testId: 'ek-walk-folgen', nurSpiel: true},
  {ziel: 'einstellungen', text: 'Einstellungen', testId: 'ek-walk-einstellungen', nurSpiel: true},
  {ziel: 'pause', text: 'Pause', testId: 'ek-walk-pause', nurSpiel: true},
  {ziel: 'karte', text: 'Karte', testId: 'ek-walk-karte'},
];

/** Baut das Lauf-HUD in den Container (wird mit walkHost.replaceChildren() wieder entfernt). */
export function erstelleWalkHud(opt: WalkHudOptionen): WalkHud {
  const el = document.createElement('div');
  el.className = 'ekw-hud';
  el.dataset.ekUi = 'walk-hud';
  el.dataset.testid = 'ek-walk-hud';

  // Obere Pille: kurze Info (44 bis 52 px hoch, Text 15 px).
  const info = document.createElement('div');
  info.className = 'ekw-pille';
  info.dataset.testid = 'ek-walk-info';
  info.setAttribute('role', 'status');

  // Ein Menü-Knopf oben rechts (44 bis 48 px).
  const knopf = document.createElement('button');
  knopf.type = 'button';
  knopf.className = 'ekw-menue-btn';
  knopf.dataset.testid = 'ek-walk-menu-btn';
  knopf.setAttribute('aria-label', 'Menü öffnen');
  knopf.setAttribute('aria-expanded', 'false');
  knopf.setAttribute('aria-controls', 'ekw-menue');
  knopf.textContent = '☰';

  const menue = document.createElement('div');
  menue.id = 'ekw-menue';
  menue.className = 'ekw-menue';
  menue.dataset.testid = 'ek-walk-menu';
  menue.hidden = true;
  menue.setAttribute('role', 'menu');

  for (const e of MENUE_EINTRAEGE) {
    if (e.nurSpiel && !opt.spielAktiv) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ekw-menue-item';
    b.dataset.testid = e.testId;
    b.setAttribute('role', 'menuitem');
    b.textContent = e.text;
    b.addEventListener('click', () => {
      setzeOffen(false);
      opt.onZiel(e.ziel);
    });
    menue.appendChild(b);
  }
  // Schulterblick-Schalter (am Handy abschaltbar).
  const schulterBtn = document.createElement('button');
  schulterBtn.type = 'button';
  schulterBtn.className = 'ekw-menue-item ekw-menue-schalter';
  schulterBtn.dataset.testid = 'ek-walk-schulter';
  schulterBtn.setAttribute('role', 'menuitemcheckbox');
  const schulterText = (an: boolean): string => `Schulterblick: ${an ? 'An' : 'Aus'}`;
  schulterBtn.textContent = schulterText(opt.schulterAn);
  schulterBtn.setAttribute('aria-checked', opt.schulterAn ? 'true' : 'false');
  menue.appendChild(schulterBtn);

  // v5.14: Ton an/aus direkt im Lauf-Menü (merkt sich die Wahl, startet erst nach Berührung).
  const tonBtn = document.createElement('button');
  tonBtn.type = 'button';
  tonBtn.className = 'ekw-menue-item ekw-menue-schalter';
  tonBtn.dataset.testid = 'ek-walk-ton';
  tonBtn.setAttribute('role', 'menuitemcheckbox');
  const tonText = (an: boolean): string => `Ton: ${an ? 'An' : 'Aus'}`;
  const startTonAn = opt.tonAn ?? true;
  tonBtn.textContent = tonText(startTonAn);
  tonBtn.setAttribute('aria-checked', startTonAn ? 'true' : 'false');
  tonBtn.addEventListener('click', () => {
    const an = opt.onTon ? opt.onTon() : !(tonBtn.getAttribute('aria-checked') === 'true');
    setzeTon(an);
  });
  menue.appendChild(tonBtn);

  // v6.6: Grafikstufe direkt im Lauf-Menü weiterschalten (niedrig -> mittel -> hoch -> ultra).
  const grafikBtn = document.createElement('button');
  grafikBtn.type = 'button';
  grafikBtn.className = 'ekw-menue-item ekw-menue-schalter';
  grafikBtn.dataset.testid = 'ek-walk-grafik';
  grafikBtn.setAttribute('role', 'menuitem');
  const grafikText = (stufe: GrafikStufe): string => `Grafik: ${GRAFIK_NAMEN[stufe]}`;
  const startGrafik: GrafikStufe = opt.grafik ?? 'mittel';
  grafikBtn.textContent = grafikText(startGrafik);
  grafikBtn.addEventListener('click', () => {
    const neu = opt.onGrafik?.();
    if (neu) setzeGrafik(neu);
  });
  menue.appendChild(grafikBtn);

  // v5.13: Seitenknopf = Symbol oben, kurzer Text unten (gleicher Stil wie Pille und Menüknopf).
  const setzeSeitenInhalt = (b: HTMLButtonElement, e: KnopfEintrag): void => {
    b.innerHTML = `<span class="ekw-seite-ico" aria-hidden="true">${SEITEN_ICONS[e.ziel] ?? ''}</span><span class="ekw-seite-text"></span>`;
    const textEl = b.querySelector<HTMLElement>('.ekw-seite-text');
    if (textEl) textEl.textContent = e.text;
  };
  // Reihenfolge im DOM: erst links (unten beginnend), damit die CSS-Abstände stimmen.
  const linksBox = document.createElement('div');
  linksBox.className = 'ekw-seiten ekw-seiten--links';
  const rechtsBox = document.createElement('div');
  rechtsBox.className = 'ekw-seiten ekw-seiten--rechts';
  el.append(info, linksBox, rechtsBox, knopf, menue);
  for (const e of [...LINKE_KNOEPFE].reverse()) {
    if (e.nurSpiel && !opt.spielAktiv) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ekw-seite';
    b.dataset.testid = e.testId;
    b.dataset.ekwSeite = e.ziel;
    b.setAttribute('aria-label', e.titel);
    b.title = e.titel;
    setzeSeitenInhalt(b, e);
    b.addEventListener('click', () => opt.onZiel(e.ziel));
    linksBox.appendChild(b);
  }
  for (const e of [...RECHTE_KNOEPFE].reverse()) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ekw-seite';
    b.dataset.testid = e.testId;
    b.dataset.ekwSeite = e.ziel;
    b.setAttribute('aria-label', e.titel);
    b.title = e.titel;
    setzeSeitenInhalt(b, e);
    b.addEventListener('click', () => opt.onZiel(e.ziel));
    rechtsBox.appendChild(b);
  }

  // News-Ticker unten (28 bis 34 px hoch).
  const ticker = document.createElement('div');
  ticker.className = 'ekw-ticker';
  ticker.dataset.testid = 'ek-walk-ticker';
  ticker.setAttribute('role', 'status');
  const tickerText = document.createElement('span');
  tickerText.className = 'ekw-ticker-text';
  ticker.appendChild(tickerText);
  el.appendChild(ticker);

  let menueOffen = false;
  let kartenModus = false;
  const karteBtn = menue.querySelector<HTMLButtonElement>('[data-testid="ek-walk-karte"]');
  const setzeOffen = (offen: boolean): void => {
    menueOffen = offen;
    menue.hidden = !offen;
    knopf.setAttribute('aria-expanded', offen ? 'true' : 'false');
    knopf.setAttribute('aria-label', offen ? 'Menü schließen' : 'Menü öffnen');
    knopf.textContent = offen ? '✕' : '☰';
  };
  const setzeSchulter = (an: boolean): void => {
    schulterBtn.textContent = schulterText(an);
    schulterBtn.setAttribute('aria-checked', an ? 'true' : 'false');
  };
  const setzeTon = (an: boolean): void => {
    tonBtn.textContent = tonText(an);
    tonBtn.setAttribute('aria-checked', an ? 'true' : 'false');
  };
  const setzeGrafik = (stufe: GrafikStufe): void => {
    grafikBtn.textContent = grafikText(stufe);
  };
  const setzeKartenModus = (an: boolean): void => {
    kartenModus = Boolean(an);
    if (karteBtn) karteBtn.textContent = kartenModus ? 'Zu Fuss' : 'Karte';
    el.classList.toggle('ekw-hud--karte', kartenModus);
  };
  knopf.addEventListener('click', () => setzeOffen(!menueOffen));
  schulterBtn.addEventListener('click', () => {
    const an = schulterBtn.getAttribute('aria-checked') !== 'true';
    setzeSchulter(an);
    opt.onSchulter(an);
  });

  opt.container.appendChild(el);

  return {
    el,
    setzeInfo(text: string): void {
      if (info.textContent !== text) info.textContent = text;
    },
    setzeTicker(text: string): void {
      if (tickerText.textContent !== text) tickerText.textContent = text;
    },
    setzeOffen,
    istOffen(): boolean {
      return menueOffen;
    },
    setzeSchulter,
    setzeTon,
    setzeGrafik,
    setzeKartenModus,
    entfernen(): void {
      el.remove();
    },
  };
}

// --- Kleines Stadtpanel im Lauf-Modus ----------------------------------------
// Nur bei echtem Tipp, 240 x etwa 150 px, nicht modal, kein Schleier, immer nur eines offen,
// 8 bis 12 px über dem weißen Punkt (sonst darunter). Ein Tipp daneben schließt es.

export const WALK_STADT_BREITE = 240;
export const WALK_STADT_ABSTAND_PX = 10;

/** Knopf "Angreifen" im Stadt-Panel (v4.2, nur im Laufmodus bei fremder Stadt). */
export interface WalkStadtAngriff {
  /** Kurze Zeile mit beiden Truppenstaerken, z. B. "Meine Stärke 420 · Stadt 180 · 1,5x". */
  zeile: string;
  /** Beschriftung des Knopfes. */
  text: string;
  enabled: boolean;
  /** Grund, warum der Angriff gerade nicht geht (null = geht). */
  grund: string | null;
}

export interface WalkStadtInhalt {
  name: string;
  /** Kurze Zeilen unter dem Namen (Land/Stufe, Einkommen, Truppen ...). */
  zeilen: string[];
  /** Farbe des Besitzers (#rrggbb) oder null. */
  farbe: string | null;
  /** Angriff auf eine fremde Stadt (nur im Laufmodus gesetzt). */
  angriff?: WalkStadtAngriff | null;
  /** v5.14: Knopf "Truppen" für die eigene Stadt (öffnet die Truppenwahl). */
  truppen?: {text: string; enabled: boolean; grund: string | null} | null;
}

export interface WalkStadtPanel {
  el: HTMLDivElement;
  zeige(inhalt: WalkStadtInhalt, anker: {x: number; y: number}, flaeche: {w: number; h: number}): void;
  verstecke(): void;
  istOffen(): boolean;
  entfernen(): void;
}

/** Position des kleinen Stadtpanels: 10 px über dem Punkt, sonst darunter, immer im Bild. */
export function walkStadtPanelPosition(
  anker: {x: number; y: number},
  groesse: {w: number; h: number},
  flaeche: {w: number; h: number},
): {x: number; y: number} {
  const rand = 8;
  const x = Math.max(rand, Math.min(flaeche.w - groesse.w - rand, anker.x - groesse.w / 2));
  let y = anker.y - WALK_STADT_ABSTAND_PX - groesse.h;
  if (y < 64) y = anker.y + WALK_STADT_ABSTAND_PX;
  // Immer im sichtbaren Bereich halten (unter der Pille, ueber dem Ticker).
  y = Math.max(64, Math.min(flaeche.h - groesse.h - 70, y));
  return {x: Math.round(x), y: Math.round(y)};
}

export function erstelleWalkStadtPanel(opt: {
  container: HTMLElement;
  onDetails: () => void;
  onAngriff?: () => void;
  onTruppen?: () => void;
  onSchliessen: () => void;
}): WalkStadtPanel {
  const el = document.createElement('div');
  el.className = 'ekw-stadt';
  el.dataset.ekUi = 'walk-stadt';
  el.dataset.testid = 'ek-walk-stadt';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Stadt');

  const kopf = document.createElement('div');
  kopf.className = 'ekw-stadt-kopf';
  const nameEl = document.createElement('strong');
  nameEl.className = 'ekw-stadt-name';
  nameEl.dataset.testid = 'ek-walk-stadt-name';
  const zu = document.createElement('button');
  zu.type = 'button';
  zu.className = 'ekw-stadt-zu';
  zu.dataset.testid = 'ek-walk-stadt-zu';
  zu.setAttribute('aria-label', 'Stadtpanel schließen');
  zu.textContent = '✕';
  zu.addEventListener('click', () => opt.onSchliessen());
  kopf.append(nameEl, zu);

  const text = document.createElement('div');
  text.className = 'ekw-stadt-text';
  const details = document.createElement('button');
  details.type = 'button';
  details.className = 'ekw-stadt-details';
  details.dataset.testid = 'ek-walk-stadt-details';
  details.textContent = 'Details öffnen';
  details.addEventListener('click', () => opt.onDetails());

  // v4.2: Kraefte-Zeile und Knopf "Angreifen" (nur bei fremder Stadt im Laufmodus sichtbar).
  const angriffBox = document.createElement('div');
  angriffBox.className = 'ekw-stadt-angriff-box';
  angriffBox.hidden = true;
  const angriffZeile = document.createElement('div');
  angriffZeile.className = 'ekw-stadt-zeile ekw-stadt-kraefte';
  angriffZeile.dataset.testid = 'ek-walk-stadt-kraefte';
  const angriffBtn = document.createElement('button');
  angriffBtn.type = 'button';
  angriffBtn.className = 'ekw-stadt-angriff';
  angriffBtn.dataset.testid = 'ek-walk-stadt-angriff';
  angriffBtn.textContent = 'Angreifen';
  angriffBtn.addEventListener('click', () => opt.onAngriff?.());
  const angriffGrund = document.createElement('div');
  angriffGrund.className = 'ekw-stadt-grund';
  angriffGrund.hidden = true;
  angriffBox.append(angriffZeile, angriffBtn, angriffGrund);

  // v5.14: Eigene Truppen direkt aus der Stadt auf eine Fliese schicken.
  const truppenBox = document.createElement('div');
  truppenBox.className = 'ekw-stadt-truppen-box';
  truppenBox.hidden = true;
  const truppenBtn = document.createElement('button');
  truppenBtn.type = 'button';
  truppenBtn.className = 'ekw-stadt-truppen';
  truppenBtn.dataset.testid = 'ek-walk-stadt-truppen';
  truppenBtn.textContent = 'Truppen';
  truppenBtn.addEventListener('click', () => opt.onTruppen?.());
  const truppenGrund = document.createElement('div');
  truppenGrund.className = 'ekw-stadt-grund';
  truppenGrund.hidden = true;
  truppenBox.append(truppenBtn, truppenGrund);

  el.append(kopf, text, angriffBox, truppenBox, details);
  opt.container.appendChild(el);

  let offen = false;
  let groesse = {w: WALK_STADT_BREITE, h: 150};

  return {
    el,
    zeige(inhalt: WalkStadtInhalt, anker: {x: number; y: number}, flaeche: {w: number; h: number}): void {
      nameEl.textContent = inhalt.name;
      el.style.borderColor = inhalt.farbe ?? 'rgba(255, 255, 255, 0.24)';
      text.replaceChildren();
      for (const z of inhalt.zeilen) {
        const p = document.createElement('div');
        p.className = 'ekw-stadt-zeile';
        p.textContent = z;
        text.appendChild(p);
      }
      const angriff = inhalt.angriff ?? null;
      angriffBox.hidden = !angriff;
      if (angriff) {
        angriffZeile.textContent = angriff.zeile;
        angriffBtn.textContent = angriff.text;
        angriffBtn.disabled = !angriff.enabled;
        angriffBtn.setAttribute('aria-disabled', angriff.enabled ? 'false' : 'true');
        angriffGrund.hidden = !angriff.grund;
        angriffGrund.textContent = angriff.grund ?? '';
      }
      const truppen = inhalt.truppen ?? null;
      truppenBox.hidden = !truppen;
      if (truppen) {
        truppenBtn.textContent = truppen.text;
        truppenBtn.disabled = !truppen.enabled;
        truppenBtn.setAttribute('aria-disabled', truppen.enabled ? 'false' : 'true');
        truppenGrund.hidden = !truppen.grund;
        truppenGrund.textContent = truppen.grund ?? '';
      }
      el.hidden = false;
      offen = true;
      groesse = {w: el.offsetWidth || WALK_STADT_BREITE, h: el.offsetHeight || 150};
      const pos = walkStadtPanelPosition(anker, groesse, flaeche);
      el.style.left = `${pos.x}px`;
      el.style.top = `${pos.y}px`;
    },
    verstecke(): void {
      if (!offen && el.hidden) return;
      offen = false;
      el.hidden = true;
    },
    istOffen(): boolean {
      return offen;
    },
    entfernen(): void {
      offen = false;
      el.remove();
    },
  };
}
