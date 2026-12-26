// HUD für den 3D-Lauf-Modus von "Europa-Krone" (v7.2, Vorbild-Optik):
// Oben eine Leiste mit Flagge + Landesname, Geld, Mannstärke, Politischer Macht (Säule) und Datum.
// Links 4 runde Knöpfe mit Beschriftung (Shop, Globus, Pokal, Zahnrad), dazu XP und Server-ID.
// Rechts 3 runde Knöpfe (Parlament, Support, Technik). Dazu der Sprungknopf (eingabe.ts)
// und der Menü-Knopf oben rechts. Unten ein News-Ticker (28 bis 34 px hoch).
// Die alten Bereiche (Stadt, Militär, Wirtschaft, Weltlage, Diplomatie, Folgen,
// Einstellungen, Pause, Karte / Zu Fuss, Schulterblick) liegen im aufklappbaren Menü.
import {GRAFIK_NAMEN, type GrafikStufe} from './grafik';
import {getFlag, getFlagEmoji, hasFlagSvg} from '../data/flags';

/** Höchstzahl sichtbarer Knöpfe im Lauf-HUD: 7 Seitenknöpfe + Sprung + Menü. */
export const WALK_HUD_KNOPFBAR = 8;
/** Höchstzahl der HUD-Elemente im Lauf-Modus (Joystick, Wischfläche, Leiste, Ticker, Knöpfe). */
export const WALK_HUD_ELEMENTE = 8;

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
  | 'karte'
  | 'shop'
  | 'globus'
  | 'pokal'
  | 'parlament'
  | 'support'
  | 'technik';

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

/** v7.2: Werte der oberen Leiste (alles reine Anzeige). */
export interface WalkHudDaten {
  land: string;
  /** ISO-2-Code der eigenen Flagge. */
  flagge?: string;
  tag: number;
  geld: number;
  mannstaerke: number;
  macht: number;
  machtMax?: number;
  xp?: number;
  serverId?: string;
  stufe?: string;
}

export interface WalkHud {
  el: HTMLDivElement;
  setzeInfo(text: string): void;
  /** v7.2: Obere Leiste mit Flagge, Land, Geld, Mannstärke, Macht-Säule und Datum füllen. */
  setzeDaten(daten: WalkHudDaten): void;
  /** v7.2: Kurzes Panel für Attrappen-Knöpfe (Name + "Kommt bald"). */
  zeigeBald(titel: string): void;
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

/** v7.2: Datum zum Spieltag (Tag 1 = 01.01.2027, danach ein Tag je Tick) als TT.MM.JJJJ. */
export function walkDatumText(tag: number): string {
  const tage = Math.max(1, Math.floor(Number.isFinite(tag) ? tag : 1));
  const d = new Date(Date.UTC(2027, 0, 1) + (tage - 1) * 86_400_000);
  const zwei = (n: number): string => String(n).padStart(2, '0');
  return `${zwei(d.getUTCDate())}.${zwei(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

/** v7.2: Kleine, feste Server-ID aus dem Land (reine Anzeige, z. B. "EU-2043"). */
export function walkServerId(land: string): string {
  const code = (land || 'EU').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) || 'EU';
  let h = 0;
  for (const c of code) h = (h * 31 + c.charCodeAt(0)) % 9000;
  return `EU-${1000 + h}`;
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
  shop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 12H6.2z M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  globus: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.5 2.4 3.8 5 3.8 8s-1.3 5.6-3.8 8c-2.5-2.4-3.8-5-3.8-8S9.5 6.4 12 4z"/></svg>',
  pokal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v3a5 5 0 0 1-10 0z M7 5H4a3 3 0 0 0 3 4 M17 5h3a3 3 0 0 1-3 4 M12 12v5 M8 20h8 M9 17h6v3H9z"/></svg>',
  zahnrad: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></svg>',
  einstellungen: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></svg>',
  parlament: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l9-5 9 5z M5 10v8M9.5 10v8M14.5 10v8M19 10v8 M3 20h18"/></svg>',
  support: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13a7 7 0 0 1 14 0v2a2 2 0 0 1-2 2h-1v-5h3 M5 13v2a2 2 0 0 0 2 2h1v-5H5 M12 21h1a3 3 0 0 0 3-3"/></svg>',
  technik: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3L5 14h6l-1 7 8-11h-6z"/></svg>',
};

/** Linke Seitenknöpfe (immer sichtbar): Shop, Globus (Weltkarte), Pokal, Zahnrad (Einstellungen). */
const LINKE_KNOEPFE: readonly KnopfEintrag[] = [
  {ziel: 'shop', text: 'Shop', titel: 'Shop öffnen', testId: 'ek-walk-shop'},
  {ziel: 'globus', text: 'Globus', titel: 'Weltkarte öffnen', testId: 'ek-walk-globus'},
  {ziel: 'pokal', text: 'Pokal', titel: 'Erfolge und Statistik öffnen', testId: 'ek-walk-pokal'},
  {ziel: 'einstellungen', text: 'Zahnrad', titel: 'Einstellungen öffnen', testId: 'ek-walk-einstellungen'},
];

/** Rechte Seitenknöpfe (über dem Sprungknopf): Parlament, Support, Technik (Blitz). */
const RECHTE_KNOEPFE: readonly KnopfEintrag[] = [
  {ziel: 'parlament', text: 'Parlament', titel: 'Parlament (Diplomatie) öffnen', testId: 'ek-walk-parlament'},
  {ziel: 'support', text: 'Support', titel: 'Support und Hilfe öffnen', testId: 'ek-walk-support'},
  {ziel: 'technik', text: 'Technik', titel: 'Technik (Forschung) öffnen', testId: 'ek-walk-technik'},
];

interface MenueEintrag {
  ziel: WalkMenueZiel;
  text: string;
  testId: string;
  nurSpiel?: boolean;
}

const MENUE_EINTRAEGE: readonly MenueEintrag[] = [
  {ziel: 'stadt', text: 'Stadt', testId: 'ek-walk-stadt', nurSpiel: true},
  {ziel: 'armee', text: 'Militär', testId: 'ek-walk-armee', nurSpiel: true},
  {ziel: 'wirtschaft', text: 'Wirtschaft', testId: 'ek-walk-wirtschaft', nurSpiel: true},
  {ziel: 'weltlage', text: 'Weltlage', testId: 'ek-walk-weltlage', nurSpiel: true},
  {ziel: 'diplomatie', text: 'Diplomatie', testId: 'ek-walk-diplomatie', nurSpiel: true},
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

  // Obere Leiste (v7.2): Flagge + Land, Geld, Mannstärke, Politische Macht (Säule), Datum.
  const info = document.createElement('div');
  info.className = 'ekw-pille';
  info.dataset.testid = 'ek-walk-info';
  info.setAttribute('role', 'status');
  const topLand = document.createElement('span');
  topLand.className = 'ekw-top-land';
  const flagEl = document.createElement('span');
  flagEl.className = 'ekw-flag';
  flagEl.setAttribute('aria-hidden', 'true');
  const nameEl = document.createElement('span');
  nameEl.className = 'ekw-top-name';
  nameEl.dataset.testid = 'ek-walk-land';
  nameEl.textContent = 'Europa';
  topLand.append(flagEl, nameEl);
  const werteBox = document.createElement('span');
  werteBox.className = 'ekw-top-werte';
  const baueWert = (cls: string, label: string, testId: string): {box: HTMLSpanElement; wert: HTMLElement; spalte: HTMLSpanElement} => {
    const box = document.createElement('span');
    box.className = `ekw-top-wert ${cls}`;
    const spalte = document.createElement('span');
    spalte.className = 'ekw-top-spalte';
    const wert = document.createElement('b');
    wert.dataset.testid = testId;
    wert.textContent = '0';
    const klein = document.createElement('i');
    klein.textContent = label;
    spalte.append(wert, klein);
    box.appendChild(spalte);
    return {box, wert, spalte};
  };
  const geldWert = baueWert('ekw-top--geld', 'Geld', 'ek-walk-geld');
  const mannWert = baueWert('ekw-top--mann', 'Mann', 'ek-walk-mann');
  const machtWert = baueWert('ekw-top--macht', 'Macht', 'ek-walk-macht');
  // Politische Macht als kleine Säule (Füllstand von unten).
  const saeule = document.createElement('span');
  saeule.className = 'ekw-saeule';
  saeule.setAttribute('aria-hidden', 'true');
  const saeuleFuell = document.createElement('span');
  saeuleFuell.className = 'ekw-saeule-fuell';
  saeule.appendChild(saeuleFuell);
  machtWert.box.insertBefore(saeule, machtWert.spalte);
  const datumWert = baueWert('ekw-top--datum', 'Datum', 'ek-walk-datum');
  werteBox.append(geldWert.box, mannWert.box, machtWert.box, datumWert.box);
  info.append(topLand, werteBox);
  const setzeFlagge = (code: string): void => {
    const iso = (code || '').toLowerCase();
    if (!/^[a-z]{2}$/.test(iso)) {
      flagEl.replaceChildren();
      return;
    }
    if (hasFlagSvg(iso)) {
      const img = document.createElement('img');
      img.className = 'ekw-flag-img';
      img.alt = '';
      img.decoding = 'async';
      img.src = getFlag(iso);
      img.addEventListener('error', () => {
        flagEl.textContent = getFlagEmoji(iso);
      });
      flagEl.replaceChildren(img);
    } else {
      flagEl.textContent = getFlagEmoji(iso);
    }
  };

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

  // v7.2: XP-Anzeige und Server-ID klein neben den linken Knöpfen (oben im Stapel).
  const meta = document.createElement('div');
  meta.className = 'ekw-meta';
  meta.dataset.testid = 'ek-walk-meta';
  const xpEl = document.createElement('span');
  xpEl.className = 'ekw-meta-xp';
  xpEl.dataset.testid = 'ek-walk-xp';
  xpEl.textContent = 'XP 0';
  const serverEl = document.createElement('span');
  serverEl.className = 'ekw-meta-server';
  serverEl.dataset.testid = 'ek-walk-server';
  serverEl.textContent = 'Server EU-1000';
  meta.append(xpEl, serverEl);
  linksBox.appendChild(meta);

  // v7.2: Kurzes Panel für Attrappen-Knöpfe (Name + "Kommt bald").
  const bald = document.createElement('div');
  bald.className = 'ekw-bald';
  bald.dataset.testid = 'ek-walk-bald';
  bald.setAttribute('role', 'status');
  bald.hidden = true;
  const baldTitel = document.createElement('strong');
  baldTitel.className = 'ekw-bald-titel';
  const baldText = document.createElement('span');
  baldText.className = 'ekw-bald-text';
  baldText.textContent = 'Kommt bald';
  const baldZu = document.createElement('button');
  baldZu.type = 'button';
  baldZu.className = 'ekw-bald-zu';
  baldZu.setAttribute('aria-label', 'Hinweis schließen');
  baldZu.textContent = '✕';
  bald.append(baldTitel, baldText, baldZu);

  // News-Ticker unten (28 bis 34 px hoch).
  const ticker = document.createElement('div');
  ticker.className = 'ekw-ticker';
  ticker.dataset.testid = 'ek-walk-ticker';
  ticker.setAttribute('role', 'status');
  const tickerText = document.createElement('span');
  tickerText.className = 'ekw-ticker-text';
  ticker.appendChild(tickerText);
  el.appendChild(ticker);
  el.appendChild(bald);

  let baldTimer: number | null = null;
  const versteckeBald = (): void => {
    bald.hidden = true;
    if (baldTimer !== null) {
      window.clearTimeout(baldTimer);
      baldTimer = null;
    }
  };
  const zeigeBald = (titel: string): void => {
    if (baldTimer !== null) window.clearTimeout(baldTimer);
    baldTitel.textContent = titel;
    bald.hidden = false;
    baldTimer = window.setTimeout(() => {
      bald.hidden = true;
      baldTimer = null;
    }, 2600);
  };
  baldZu.addEventListener('click', versteckeBald);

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
      // v7.2: Die alte Textzeile steckt jetzt als lesbare Beschreibung an der Leiste.
      if (info.title !== text) info.title = text;
      if (info.getAttribute('aria-label') !== text) info.setAttribute('aria-label', text);
    },
    setzeDaten(daten: WalkHudDaten): void {
      const zahl = (n: number): string => Math.round(Number.isFinite(n) ? n : 0).toLocaleString('de-DE');
      nameEl.textContent = (daten.land || 'Europa').trim() || 'Europa';
      setzeFlagge(daten.flagge ?? '');
      geldWert.wert.textContent = zahl(daten.geld);
      mannWert.wert.textContent = zahl(daten.mannstaerke);
      machtWert.wert.textContent = zahl(daten.macht);
      const max = Math.max(1, daten.machtMax ?? 100);
      const anteil = Math.max(0, Math.min(1, (daten.macht ?? 0) / max));
      saeuleFuell.style.height = `${Math.round(anteil * 100)}%`;
      datumWert.wert.textContent = walkDatumText(daten.tag);
      xpEl.textContent = `XP ${Math.max(0, Math.round(daten.xp ?? 0)).toLocaleString('de-DE')}`;
      serverEl.textContent = `Server ${daten.serverId ?? 'EU-1000'}`;
      const text = walkInfoText({land: daten.land, tag: daten.tag, geld: daten.geld, stufe: daten.stufe});
      info.title = text;
      info.setAttribute('aria-label', text);
      geldWert.box.title = `Geld: ${zahl(daten.geld)}`;
      mannWert.box.title = `Mannstärke: ${zahl(daten.mannstaerke)}`;
      machtWert.box.title = `Politische Macht: ${zahl(daten.macht)} von ${zahl(max)}`;
      datumWert.box.title = `Datum: ${walkDatumText(daten.tag)} (Tag ${Math.max(1, Math.round(daten.tag))})`;
    },
    zeigeBald,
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
      if (baldTimer !== null) window.clearTimeout(baldTimer);
      baldTimer = null;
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
