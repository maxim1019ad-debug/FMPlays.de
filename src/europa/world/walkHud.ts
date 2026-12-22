// HUD für den 3D-Lauf-Modus von "Europa-Krone" (v3.9): höchstens 5 Elemente.
// 1. Joystick (erscheint am Daumen, in eingabe.ts), 2. Wischfläche (ganzer Bildschirm, eingabe.ts),
// 3. Sprungknopf (eingabe.ts), 4. Menü-Knopf oben rechts, 5. kurze Infozeile oben links.
// Alles andere (Stadt, Militär, Wirtschaft, Weltlage, Diplomatie, Folgen, Einstellungen, Karte)
// liegt im aufklappbaren Menü.

/** Anzahl der HUD-Elemente im Lauf-Modus (Joystick, Wischfläche, Sprung, Menü-Knopf, Infozeile). */
export const WALK_HUD_ELEMENTE = 5;

export type WalkMenueZiel =
  | 'stadt'
  | 'armee'
  | 'wirtschaft'
  | 'weltlage'
  | 'diplomatie'
  | 'folgen'
  | 'einstellungen'
  | 'karte'
  | 'pause';

export interface WalkHudOptionen {
  container: HTMLElement;
  /** Läuft ein Spiel? Dann gibt es "Stadt" und "Pause". */
  spielAktiv: boolean;
  schulterAn: boolean;
  onZiel: (ziel: WalkMenueZiel) => void;
  onSchulter: (an: boolean) => void;
}

export interface WalkHud {
  el: HTMLDivElement;
  setzeInfo(text: string): void;
  setzeOffen(offen: boolean): void;
  istOffen(): boolean;
  setzeSchulter(an: boolean): void;
  entferne(): void;
}

/** Kurze Infozeile für den Lauf-Modus (einzeilig, ohne Fachbegriffe). */
export function walkInfoText(opt: {spiel: boolean; land: string; tag?: number; geld?: number}): string {
  const land = (opt.land || 'Europa').trim();
  if (!opt.spiel) return `Freie Karte · ${land}`;
  const tag = opt.tag ?? 1;
  const geld = Math.round(opt.geld ?? 0);
  const geldText = geld.toLocaleString('de-DE');
  return `${land} · Tag ${tag} · ${geldText} Geld`;
}

interface MenueEintrag {
  ziel: WalkMenueZiel;
  text: string;
  testId: string;
  nurSpiel?: boolean;
}

const MENUE_EINTRAEGE: readonly MenueEintrag[] = [
  {ziel: 'stadt', text: 'Stadt', testId: 'ek-walk-stadt', nurSpiel: true},
  {ziel: 'armee', text: 'Militär', testId: 'ek-walk-armee'},
  {ziel: 'wirtschaft', text: 'Wirtschaft', testId: 'ek-walk-wirtschaft'},
  {ziel: 'weltlage', text: 'Weltlage', testId: 'ek-walk-weltlage'},
  {ziel: 'diplomatie', text: 'Diplomatie', testId: 'ek-walk-diplomatie'},
  {ziel: 'folgen', text: 'Folgen', testId: 'ek-walk-folgen'},
  {ziel: 'einstellungen', text: 'Einstellungen', testId: 'ek-walk-einstellungen'},
  {ziel: 'pause', text: 'Pause', testId: 'ek-walk-pause', nurSpiel: true},
  {ziel: 'karte', text: 'Zur Karte', testId: 'ek-walk-karte'},
];

/** Baut das Lauf-HUD in den Container (wird mit walkHost.replaceChildren() wieder entfernt). */
export function erstelleWalkHud(opt: WalkHudOptionen): WalkHud {
  const el = document.createElement('div');
  el.className = 'ekw-hud';
  el.dataset.ekUi = 'walk-hud';
  el.dataset.testid = 'ek-walk-hud';

  // 5. Kurze Infozeile oben links.
  const info = document.createElement('div');
  info.className = 'ekw-info';
  info.dataset.testid = 'ek-walk-info';
  info.setAttribute('role', 'status');

  // 4. Ein Menü-Knopf oben rechts (mindestens 48 x 48 px).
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

  const eintraege: HTMLButtonElement[] = [];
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
    eintraege.push(b);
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

  let menueOffen = false;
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
  knopf.addEventListener('click', () => setzeOffen(!menueOffen));
  schulterBtn.addEventListener('click', () => {
    const an = schulterBtn.getAttribute('aria-checked') !== 'true';
    setzeSchulter(an);
    opt.onSchulter(an);
  });

  el.append(info, knopf, menue);
  opt.container.appendChild(el);

  return {
    el,
    setzeInfo(text: string): void {
      if (info.textContent !== text) info.textContent = text;
    },
    setzeOffen,
    istOffen(): boolean {
      return menueOffen;
    },
    setzeSchulter,
    entferne(): void {
      el.remove();
    },
  };
}
