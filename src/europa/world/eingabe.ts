// Eingabe für die 3D-Laufwelt von "Europa-Krone": Tastatur, Handy-Joystick (Daumen links unten),
// Sprungknopf und Kamera-Ziehen (Touch rechts, Maus rechts). Mehrere Finger gleichzeitig
// werden über Pointer-IDs getrennt: ein Daumen joystickt links unten, der andere dreht rechts.
// Die reinen Rechenfunktionen stehen oben und sind ohne Browser testbar.

/** Joystick-Radius in Pixeln (Ring 120 x 120, Auslenkung bis 60 px). */
export const JOYSTICK_RADIUS = 60;
/** Totzone des Joysticks (Anteil des Radius). */
export const JOYSTICK_TOTZONE = 0.12;
/** Anteil der Bildschirmbreite links, in dem der Joystick startet (linke Daumenseite). */
export const JOYSTICK_ZONE_BREITE = 0.45;
/** Anteil der Bildschirmhöhe, ab dem der Joystick startet (unteres Daumenfeld). */
export const JOYSTICK_ZONE_OBEN = 0.42;
/** Sichtbare Größe des Sprungknopfs (Spec v4.0: 64 bis 72 px). */
export const SPRUNG_GROESSE = 68;
/** Trefferzone des Sprungknopfs: 68 px + 2 x 20 px = 108 px (Spec: 88 bis 130 px). */
export const SPRUNG_TREFFERZONE = 108;

export interface JoystickWert {
  /** -1 links bis +1 rechts. */
  x: number;
  /** -1 unten bis +1 oben (vorwärts). */
  y: number;
  /** Länge des Vektors (0 bis 1). */
  laenge: number;
}

/** Rechnet die Fingerposition relativ zum Joystick-Mittelpunkt in einen Vektor um. */
export function joystickVektor(dx: number, dy: number, radius = JOYSTICK_RADIUS, totzone = JOYSTICK_TOTZONE): JoystickWert {
  if (!(radius > 0)) return {x: 0, y: 0, laenge: 0};
  let x = dx / radius;
  // Bildschirm-y zeigt nach unten, vorwärts ist oben.
  let y = -dy / radius;
  const laenge = Math.hypot(x, y);
  if (laenge < totzone) return {x: 0, y: 0, laenge: 0};
  if (laenge > 1) {
    x /= laenge;
    y /= laenge;
    return {x, y, laenge: 1};
  }
  // Außerhalb der Totzone neu skalieren, damit der Joystick weich anläuft.
  const skala = (laenge - totzone) / (1 - totzone) / laenge;
  return {x: x * skala, y: y * skala, laenge: Math.min(1, (laenge - totzone) / (1 - totzone))};
}

/** Winkel des Joystick-Vektors in Grad (0 = oben/vorwärts, 90 = rechts). */
export function joystickWinkelGrad(wert: JoystickWert): number {
  if (wert.laenge === 0) return 0;
  return (Math.atan2(wert.x, wert.y) * 180) / Math.PI;
}

/** Startet ein Touch links unten den Joystick? (x/y in Pixeln relativ zum Spielfeld.) */
export function istJoystickZone(x: number, y: number, breite: number, hoehe: number): boolean {
  if (!(breite > 0) || !(hoehe > 0)) return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  return x >= 0 && x <= breite * JOYSTICK_ZONE_BREITE && y >= hoehe * JOYSTICK_ZONE_OBEN && y <= hoehe;
}

/**
 * v6.9: Bewegung fuer das Kamera-Drehen. Mit Zeiger-Sperre (Pointer Lock) liefert der Browser
 * die relative Mausbewegung (movementX/Y), ohne Sperre den Unterschied der Zeigerposition.
 */
export function kameraZugDelta(
  gesperrt: boolean,
  relativ: {x: number; y: number},
  absolut: {x: number; y: number},
): {dx: number; dy: number} {
  if (gesperrt) {
    return {
      dx: Number.isFinite(relativ.x) ? relativ.x : 0,
      dy: Number.isFinite(relativ.y) ? relativ.y : 0,
    };
  }
  return {dx: absolut.x, dy: absolut.y};
}

export interface EingabeOptionen {
  /** Container, in dem die Figur läuft (Canvas + Bedienelemente). */
  container: HTMLElement;
  /** Zeigt Sprungknopf und Touch-Bedienung immer an (z. B. für Tests). */
  immerTouchBedienung?: boolean;
  onKameraZiehen?: (dx: number, dy: number) => void;
  onRad?: (deltaY: number) => void;
}

const STIL = `
.ekw-touch { position: absolute; inset: 0; pointer-events: none; z-index: 5; user-select: none; -webkit-user-select: none; touch-action: none; }
.ekw-joystick { position: absolute; left: 0; top: 0; width: 120px; height: 120px; margin: -60px 0 0 -60px; border-radius: 50%; background: radial-gradient(circle, rgba(255, 255, 255, 0.10) 0%, rgba(0, 0, 0, 0.16) 70%, rgba(0, 0, 0, 0.22) 100%); border: 2px solid rgba(255, 255, 255, 0.34); opacity: 0; transition: opacity 0.12s ease; pointer-events: none; will-change: transform; }
.ekw-joystick.is-active { opacity: 1; }
.ekw-joystick-knopf { position: absolute; left: 50%; top: 50%; width: 48px; height: 48px; margin: -24px 0 0 -24px; border-radius: 50%; background: rgba(255, 255, 255, 0.62); border: 2px solid rgba(255, 255, 255, 0.55); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3); pointer-events: none; will-change: transform; }
.ekw-sprung { position: absolute; right: max(14px, env(safe-area-inset-right)); bottom: max(16px, calc(12px + env(safe-area-inset-bottom))); width: 68px; height: 68px; border-radius: 50%; background: rgba(23, 61, 43, 0.86); border: 2px solid rgba(226, 193, 120, 0.8); color: #fff8e8; font: 700 26px/1 system-ui, sans-serif; pointer-events: auto; touch-action: none; display: flex; align-items: center; justify-content: center; padding: 0; transition: transform 0.08s ease; -webkit-tap-highlight-color: transparent; box-shadow: 0 4px 14px rgba(10, 30, 20, 0.25); }
.ekw-sprung::after { content: ''; position: absolute; inset: -20px; border-radius: 50%; }
.ekw-sprung:active, .ekw-sprung.is-active { transform: scale(0.92); background: rgba(31, 77, 54, 0.95); }
.ekw-touch[hidden] { display: none; }
@media (orientation: landscape) { .ekw-sprung { width: 64px; height: 64px; } .ekw-sprung::after { inset: -12px; } }
`;

/** Tastatur- und Touch-Eingabe. Mehrere Finger gleichzeitig werden über Pointer-IDs getrennt. */
export class Eingabe {
  private readonly container: HTMLElement;
  private readonly overlay: HTMLDivElement;
  private readonly joystick: HTMLDivElement;
  private readonly knopf: HTMLDivElement;
  private readonly sprungKnopf: HTMLDivElement;
  private readonly tasten = new Set<string>();
  private joystickWert: JoystickWert = {x: 0, y: 0, laenge: 0};
  private joystickPointer: number | null = null;
  private joystickMitte = {x: 0, y: 0};
  private kameraPointer = new Map<number, {x: number; y: number}>();
  /** v6.9: Maus-Zeiger, der gerade die Kamera dreht (fuer die Zeiger-Sperre). */
  private mausPointer: number | null = null;
  /** v6.9: Zeiger ist beim Kamera-Drehen gesperrt (Pointer Lock aktiv). */
  private mausGesperrt = false;
  /** v6.9: Zeiger-Sperre wurde angefragt, der Browser hat noch nicht geantwortet. */
  private mausLockAusstehend = false;
  /** v6.9: Sperre abgelehnt -> naechste Mausbewegung setzt den Bezugspunkt neu (kein Sprung). */
  private mausBasisFehlt = false;
  private sprungAngefordert = false;
  private gesperrt = false;
  private touchSichtbar: boolean;
  private onKameraZiehen?: (dx: number, dy: number) => void;
  private onRad?: (deltaY: number) => void;

  constructor(opt: EingabeOptionen) {
    this.container = opt.container;
    this.onKameraZiehen = opt.onKameraZiehen;
    this.onRad = opt.onRad;

    if (!document.getElementById('ekw-stil')) {
      const stil = document.createElement('style');
      stil.id = 'ekw-stil';
      stil.textContent = STIL;
      document.head.appendChild(stil);
    }

    this.overlay = document.createElement('div');
    this.overlay.className = 'ekw-touch';
    this.overlay.dataset.ekw = 'touch';

    // Unsichtbarer Joystick: erscheint erst, wo der Daumen links unten aufsetzt.
    this.joystick = document.createElement('div');
    this.joystick.className = 'ekw-joystick';
    this.joystick.dataset.ekw = 'joystick';
    this.joystick.setAttribute('aria-hidden', 'true');
    this.knopf = document.createElement('div');
    this.knopf.className = 'ekw-joystick-knopf';
    this.joystick.appendChild(this.knopf);

    this.sprungKnopf = document.createElement('div');
    this.sprungKnopf.className = 'ekw-sprung';
    this.sprungKnopf.dataset.ekw = 'sprung';
    this.sprungKnopf.setAttribute('role', 'button');
    this.sprungKnopf.setAttribute('aria-label', 'Springen');
    this.sprungKnopf.textContent = '\u25B2';

    this.overlay.append(this.joystick, this.sprungKnopf);
    this.container.appendChild(this.overlay);

    this.touchSichtbar = Boolean(opt.immerTouchBedienung) || istTouchGeraet();
    this.overlay.hidden = !this.touchSichtbar;

    this.container.addEventListener('pointerdown', this.onPointerDown);
    this.container.addEventListener('pointermove', this.onPointerMove);
    this.container.addEventListener('pointerup', this.onPointerUp);
    this.container.addEventListener('pointercancel', this.onPointerUp);
    this.container.addEventListener('contextmenu', this.onContextMenu);
    this.container.addEventListener('wheel', this.onWheel, {passive: false});
    // Scrollen und Zoom-Gesten auf dem Spielfeld verhindern (v. a. iOS).
    this.container.addEventListener('touchmove', this.onTouchMove, {passive: false});
    this.container.addEventListener('touchstart', this.onTouchStart, {passive: false});
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    // v5.15: Kamera-Ziehen ohne Pointer-Capture: Loslassen auch ausserhalb des Spielfelds erkennen
    // und bei verstecktem Tab alle Eingaben loesen (kein haengender Joystick, kein Weiterlaufen).
    window.addEventListener('pointerup', this.onFensterPointerUp);
    window.addEventListener('pointercancel', this.onFensterPointerUp);
    document.addEventListener('visibilitychange', this.onSichtbarkeit);
    // v6.9: Zeiger-Sperre beim Drehen mit der rechten Maustaste (Zustand und Loslassen beobachten).
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
    document.addEventListener('mouseup', this.onMausUp);
  }

  /** Aktuelle Laufrichtung: Tastatur und Joystick zusammengefasst. */
  liesBewegung(): {vor: number; rechts: number} {
    let vor = 0;
    let rechts = 0;
    if (this.tasten.has('KeyW') || this.tasten.has('ArrowUp')) vor += 1;
    if (this.tasten.has('KeyS') || this.tasten.has('ArrowDown')) vor -= 1;
    if (this.tasten.has('KeyD') || this.tasten.has('ArrowRight')) rechts += 1;
    if (this.tasten.has('KeyA') || this.tasten.has('ArrowLeft')) rechts -= 1;
    vor += this.joystickWert.y;
    rechts += this.joystickWert.x;
    const laenge = Math.hypot(vor, rechts);
    if (laenge > 1) {
      vor /= laenge;
      rechts /= laenge;
    }
    return {vor, rechts};
  }

  /** Einmal true nach Leertaste oder Sprungknopf; wird beim Abfragen zurückgesetzt. */
  willSpringen(): boolean {
    if (!this.sprungAngefordert) return false;
    this.sprungAngefordert = false;
    return true;
  }

  zeigeTouchBedienung(zeigt: boolean): void {
    this.touchSichtbar = zeigt;
    this.overlay.hidden = !zeigt || this.gesperrt;
  }

  /** Sperrt die Lauf-Eingabe (z. B. in der Kartenansicht): kein Joystick, kein Ziehen, kein Sprung. */
  sperre(an: boolean): void {
    this.gesperrt = Boolean(an);
    this.overlay.hidden = !this.touchSichtbar || this.gesperrt;
    if (this.gesperrt) {
      this.tasten.clear();
      this.beendeJoystick();
      this.beendeMausSperre();
      this.kameraPointer.clear();
      this.sprungAngefordert = false;
    }
  }

  istGesperrt(): boolean {
    return this.gesperrt;
  }

  stoppe(): void {
    this.container.removeEventListener('pointerdown', this.onPointerDown);
    this.container.removeEventListener('pointermove', this.onPointerMove);
    this.container.removeEventListener('pointerup', this.onPointerUp);
    this.container.removeEventListener('pointercancel', this.onPointerUp);
    this.container.removeEventListener('contextmenu', this.onContextMenu);
    this.container.removeEventListener('wheel', this.onWheel);
    this.container.removeEventListener('touchmove', this.onTouchMove);
    this.container.removeEventListener('touchstart', this.onTouchStart);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('pointerup', this.onFensterPointerUp);
    window.removeEventListener('pointercancel', this.onFensterPointerUp);
    document.removeEventListener('visibilitychange', this.onSichtbarkeit);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    document.removeEventListener('mouseup', this.onMausUp);
    this.beendeMausSperre();
    this.overlay.remove();
    this.tasten.clear();
    this.kameraPointer.clear();
  }

  private onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  /** HUD-Knöpfe und Menü brauchen den normalen Touch (Klick, Scrollen im Menü). */
  private istHudZiel(e: Event): boolean {
    const ziel = e.target as Element | null;
    return Boolean(ziel?.closest?.('button, a, .ekw-hud, .ekw-menue, [data-ek-ui]'));
  }

  private onTouchMove = (e: TouchEvent): void => {
    // Kein Scrollen, kein Gummiband, kein Zoomen auf dem Spielfeld (nicht im Menü).
    if (this.overlay.hidden || this.istHudZiel(e)) return;
    if (e.cancelable) e.preventDefault();
  };

  private onTouchStart = (e: TouchEvent): void => {
    // Mehrere Finger gleichzeitig erlauben, aber die Seite selbst nicht scrollen lassen.
    // Auf HUD-Knöpfen nicht blockieren: sonst kommt kein Klick an (Menü-Knopf am Handy).
    if (this.overlay.hidden || this.istHudZiel(e)) return;
    if (e.cancelable) e.preventDefault();
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.onRad?.(e.deltaY);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const ziel = e.target as HTMLElement | null;
    const tag = ziel?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || ziel?.isContentEditable) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) this.sprungAngefordert = true;
      return;
    }
    if (e.code.startsWith('Arrow')) e.preventDefault();
    if (BEWEGUNGS_TASTEN.has(e.code)) this.tasten.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.tasten.delete(e.code);
  };

  private onBlur = (): void => {
    this.tasten.clear();
    this.beendeJoystick();
    this.beendeMausSperre();
    this.kameraPointer.clear();
    this.sprungAngefordert = false;
  };

  /** v5.15: Pointer-Capture nur noch fuer Joystick und Sprungknopf, nicht fuer das Kamera-Ziehen. */
  private onFensterPointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.joystickPointer) this.beendeJoystick();
    if (e.pointerId === this.mausPointer) {
      this.beendeMausSperre();
      return;
    }
    this.kameraPointer.delete(e.pointerId);
  };

  private onSichtbarkeit = (): void => {
    if (!document.hidden) return;
    this.tasten.clear();
    this.beendeJoystick();
    this.beendeMausSperre();
    this.kameraPointer.clear();
    this.sprungAngefordert = false;
  };

  // --- v6.9: Zeiger-Sperre beim Kamera-Drehen -------------------------------
  /** Sperrt den Mauszeiger im Spielfeld, solange die rechte Maustaste gedrueckt bleibt. */
  private fordereMausSperre(): void {
    if (this.mausGesperrt) return;
    const el = this.container as HTMLElement & {requestPointerLock?: () => Promise<void> | void};
    if (typeof el.requestPointerLock !== 'function') return;
    this.mausLockAusstehend = true;
    try {
      const ergebnis = el.requestPointerLock();
      if (ergebnis && typeof (ergebnis as Promise<void>).catch === 'function') {
        // Browser verweigert die Sperre: Drehen mit Positionsunterschied funktioniert weiter.
        (ergebnis as Promise<void>).catch(() => this.mausSperreFehlgeschlagen());
      }
    } catch {
      // Manche Browser werfen ohne Benutzeraktion; dann eben ohne Sperre.
      this.mausSperreFehlgeschlagen();
    }
  }

  /** Die Zeiger-Sperre kam nicht zustande (abgelehnt): ohne Sperre weiterdrehen, ohne Sprung. */
  private mausSperreFehlgeschlagen(): void {
    if (this.mausGesperrt) return;
    this.mausLockAusstehend = false;
    this.mausBasisFehlt = this.mausPointer !== null;
  }

  private onPointerLockError = (): void => {
    this.mausSperreFehlgeschlagen();
  };

  /** Beendet die Zeiger-Sperre (Maustaste los, Tab weg, Eingabe gesperrt). */
  private beendeMausSperre(): void {
    if (this.mausPointer !== null) {
      this.kameraPointer.delete(this.mausPointer);
      this.mausPointer = null;
    }
    this.mausGesperrt = false;
    this.mausLockAusstehend = false;
    this.mausBasisFehlt = false;
    if (document.pointerLockElement === this.container) {
      try {
        document.exitPointerLock();
      } catch {
        // Nichts weiter zu tun.
      }
    }
  }

  private onPointerLockChange = (): void => {
    const gesperrt = document.pointerLockElement === this.container;
    if (gesperrt) {
      this.mausGesperrt = true;
      this.mausLockAusstehend = false;
      this.mausBasisFehlt = false;
      return;
    }
    this.mausLockAusstehend = false;
    // Sperre endete (z. B. mit Esc): Drehen sauber beenden, kein haengender Zeiger.
    if (!this.mausGesperrt) return;
    this.mausGesperrt = false;
    if (this.mausPointer !== null) {
      this.kameraPointer.delete(this.mausPointer);
      this.mausPointer = null;
    }
  };

  /** Rechte Maustaste losgelassen, waehrend der Zeiger gesperrt ist: Sperre beenden. */
  private onMausUp = (e: MouseEvent): void => {
    if (e.button === 2 && this.mausPointer !== null) this.beendeMausSperre();
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.gesperrt) return;
    const ziel = e.target as Element | null;
    // Knöpfe, Panels und Leisten bedienen sich selbst; dort startet kein Joystick und kein Ziehen.
    if (ziel?.closest?.('button, a, input, textarea, select, label, .ek-rail, .ek-topbar, .ek-info, .ek-sheet, .ek-land-aktion, .ekw-hud, .ekw-menue, [data-ek-ui]')) return;

    if (e.pointerType === 'touch' && !this.touchSichtbar) this.zeigeTouchBedienung(true);
    const rolle = ziel?.closest?.('[data-ekw]')?.getAttribute('data-ekw');

    if (rolle === 'sprung') {
      e.preventDefault();
      this.sprungAngefordert = true;
      this.sprungKnopf.classList.add('is-active');
      this.fangePointer(e);
      return;
    }

    if (e.pointerType === 'mouse') {
      // Maus am PC: rechte Taste zieht die Kamera, linke Taste bleibt fürs Antippen frei.
      // v5.15: Kein setPointerCapture fuer das Kamera-Ziehen.
      // v6.9: Dafuer Zeiger-Sperre, damit der Mauszeiger beim Drehen nicht am Bildschirmrand haengt.
      if (e.button !== 2) return;
      e.preventDefault();
      this.mausPointer = e.pointerId;
      this.mausBasisFehlt = false;
      this.kameraPointer.set(e.pointerId, {x: e.clientX, y: e.clientY});
      this.fordereMausSperre();
      return;
    }

    // Touch/Pen: links unten startet der Joystick genau dort, wo der Daumen aufsetzt.
    if (this.joystickPointer === null) {
      const rect = this.container.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      if (istJoystickZone(lx, ly, rect.width, rect.height)) {
        e.preventDefault();
        this.joystickPointer = e.pointerId;
        this.joystickMitte = {x: e.clientX, y: e.clientY};
        this.joystick.style.left = `${lx.toFixed(1)}px`;
        this.joystick.style.top = `${ly.toFixed(1)}px`;
        this.joystick.classList.add('is-active');
        this.fangePointer(e);
        this.setzeJoystick(0, 0, this.joystickPointer);
        return;
      }
    }

    // Freie Fläche rechts (oder oben): Kamera drehen (v5.15 ohne Pointer-Capture).
    e.preventDefault();
    this.kameraPointer.set(e.pointerId, {x: e.clientX, y: e.clientY});
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId === this.joystickPointer) {
      e.preventDefault();
      this.setzeJoystick(e.clientX - this.joystickMitte.x, e.clientY - this.joystickMitte.y, e.pointerId);
      return;
    }
    if (e.pointerType === 'mouse' && this.mausPointer === e.pointerId && !this.mausGesperrt) {
      if (this.mausLockAusstehend) {
        // v6.9: Beim Umschalten in die Zeiger-Sperre springt der Zeiger im Browser (z. B. auf -8/-121).
        // Diesen Sprung nicht als Drehung werten; die Sperre kommt gleich per pointerlockchange.
        e.preventDefault();
        return;
      }
      if (this.mausBasisFehlt) {
        this.mausBasisFehlt = false;
        this.kameraPointer.set(e.pointerId, {x: e.clientX, y: e.clientY});
        return;
      }
    }
    const vorher = this.kameraPointer.get(e.pointerId);
    if (!vorher) return;
    e.preventDefault();
    const gesperrt = e.pointerType === 'mouse' && this.mausGesperrt && this.mausPointer === e.pointerId;
    const {dx, dy} = kameraZugDelta(
      gesperrt,
      {x: e.movementX ?? 0, y: e.movementY ?? 0},
      {x: e.clientX - vorher.x, y: e.clientY - vorher.y},
    );
    if (!gesperrt) this.kameraPointer.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (dx !== 0 || dy !== 0) this.onKameraZiehen?.(dx, dy);
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.sprungKnopf.classList.remove('is-active');
    if (e.pointerId === this.joystickPointer) {
      this.beendeJoystick();
      return;
    }
    if (e.pointerId === this.mausPointer) {
      this.beendeMausSperre();
      return;
    }
    this.kameraPointer.delete(e.pointerId);
  };

  private fangePointer(e: PointerEvent): void {
    try {
      this.container.setPointerCapture(e.pointerId);
    } catch {
      // Manche Browser erlauben kein Capture; Ziehen funktioniert trotzdem.
    }
  }

  private beendeJoystick(): void {
    this.joystickPointer = null;
    this.joystickWert = {x: 0, y: 0, laenge: 0};
    this.knopf.style.transform = 'translate(0px, 0px)';
    this.joystick.classList.remove('is-active');
  }

  private setzeJoystick(dx: number, dy: number, pointerId: number | null): void {
    this.joystickPointer = pointerId;
    if (pointerId === null) {
      this.beendeJoystick();
      return;
    }
    this.joystickWert = joystickVektor(dx, dy, JOYSTICK_RADIUS, JOYSTICK_TOTZONE);
    const r = Math.min(JOYSTICK_RADIUS, Math.hypot(dx, dy));
    const winkel = Math.atan2(dy, dx);
    const kx = Math.cos(winkel) * r;
    const ky = Math.sin(winkel) * r;
    this.knopf.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
  }
}

const BEWEGUNGS_TASTEN = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

function istTouchGeraet(): boolean {
  if (typeof window === 'undefined') return false;
  const grob = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return grob || 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
}
