// Europa-Krone – Hinweis-Leiste fuer Einstieg und Tipps (unten, ueber der Karte
// und unter den Panels). Dazu ein kleiner Pfeil, der auf das Ziel zeigt.
// Reine Anzeige: kein Ton, keine Spielregeln.
import './tutorial.css';

export type TutorialHinweis =
  | {art: 'schritt'; nummer: number; gesamt: number; text: string}
  | {art: 'tipp'; text: string}
  | null;

export interface TutorialPunkt {
  x: number;
  y: number;
}

export interface TutorialAnzeigeOptionen {
  /** Kartenbereich (#ek-map); darin werden Leiste und Pfeil absolut platziert. */
  map: HTMLElement;
  onSkip: () => void;
}

export class TutorialAnzeige {
  private readonly map: HTMLElement;
  private readonly bar: HTMLDivElement;
  private readonly zaehler: HTMLSpanElement;
  private readonly text: HTMLSpanElement;
  private readonly skip: HTMLButtonElement;
  private readonly pfeil: HTMLDivElement;
  private sichtbar = false;

  constructor(optionen: TutorialAnzeigeOptionen) {
    this.map = optionen.map;

    this.bar = document.createElement('div');
    this.bar.className = 'ek-tutorial';
    this.bar.dataset.testid = 'ek-tutorial';
    this.bar.hidden = true;
    this.bar.setAttribute('role', 'status');
    this.bar.setAttribute('aria-live', 'polite');

    const info = document.createElement('div');
    info.className = 'ek-tut-info';
    this.zaehler = document.createElement('span');
    this.zaehler.className = 'ek-tut-zaehler';
    this.zaehler.dataset.testid = 'ek-tutorial-zaehler';
    this.text = document.createElement('span');
    this.text.className = 'ek-tut-text';
    this.text.dataset.testid = 'ek-tutorial-text';
    info.append(this.zaehler, this.text);

    this.skip = document.createElement('button');
    this.skip.type = 'button';
    this.skip.className = 'ek-tut-skip';
    this.skip.dataset.testid = 'ek-tutorial-skip';
    this.skip.textContent = 'Überspringen';
    this.skip.addEventListener('click', () => optionen.onSkip());

    this.bar.append(info, this.skip);

    this.pfeil = document.createElement('div');
    this.pfeil.className = 'ek-tut-pfeil';
    this.pfeil.dataset.testid = 'ek-tut-pfeil';
    this.pfeil.hidden = true;
    this.pfeil.setAttribute('aria-hidden', 'true');
    this.pfeil.innerHTML =
      '<svg viewBox="0 0 44 44" aria-hidden="true"><path d="M22 4 L38 30 H28 V40 H16 V30 H6 Z"/></svg>';

    this.map.append(this.bar, this.pfeil);
  }

  /** Zeigt einen Schritt, einen Tipp oder blendet die Leiste aus (null). */
  zeige(hinweis: TutorialHinweis): void {
    if (!hinweis) {
      if (this.sichtbar) this.bar.hidden = true;
      this.sichtbar = false;
      this.setzeHoehe(0);
      return;
    }
    if (hinweis.art === 'schritt') {
      this.zaehler.textContent = `Schritt ${hinweis.nummer}/${hinweis.gesamt}`;
      this.text.textContent = hinweis.text;
      this.skip.hidden = false;
    } else {
      this.zaehler.textContent = 'Tipp';
      this.text.textContent = hinweis.text;
      this.skip.hidden = true;
    }
    this.bar.hidden = false;
    this.sichtbar = true;
    // Hoehe erst nach dem Einblenden messen, damit das Stadtpanel darueber Platz bekommt.
    this.setzeHoehe(this.bar.offsetHeight);
  }

  /** Hoehe neu messen (z. B. nach Drehen des Geraets). */
  aktualisiereHoehe(): void {
    if (!this.sichtbar) return;
    this.setzeHoehe(this.bar.offsetHeight);
  }

  /** Setzt den Pfeil auf einen Punkt im Kartenbereich oder blendet ihn aus (null). */
  setzePfeil(punkt: TutorialPunkt | null): void {
    if (!punkt) {
      if (!this.pfeil.hidden) this.pfeil.hidden = true;
      return;
    }
    this.pfeil.style.left = `${Math.round(punkt.x)}px`;
    this.pfeil.style.top = `${Math.round(punkt.y - 10)}px`;
    this.pfeil.hidden = false;
  }

  private setzeHoehe(hoehe: number): void {
    this.map.classList.toggle('ek-map--tut', this.sichtbar);
    this.map.style.setProperty('--ek-tut-h', `${Math.max(0, Math.round(hoehe))}px`);
  }
}
