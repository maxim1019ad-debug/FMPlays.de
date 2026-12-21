// Eingabe für die 3D-Laufwelt von "Europa-Krone": Tastatur, Joystick, Sprungknopf, Kamera-Ziehen.
// Die reinen Rechenfunktionen stehen oben und sind ohne Browser testbar.

/** Joystick-Radius in Pixeln (Ring 110 x 110). */
export const JOYSTICK_RADIUS = 55;
/** Totzone des Joysticks (Anteil des Radius). */
export const JOYSTICK_TOTZONE = 0.12;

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

export interface EingabeOptionen {
  /** Container, in dem die Figur läuft (Canvas + Bedienelemente). */
  container: HTMLElement;
  /** Zeigt Joystick und Sprungknopf immer an (z. B. für Tests). */
  immerTouchBedienung?: boolean;
  onKameraZiehen?: (dx: number, dy: number) => void;
  onRad?: (deltaY: number) => void;
}

const STIL = `
.ekw-touch { position: absolute; inset: 0; pointer-events: none; z-index: 5; user-select: none; -webkit-user-select: none; }
.ekw-joystick { position: absolute; left: max(18px, env(safe-area-inset-left)); bottom: max(22px, env(safe-area-inset-bottom)); width: 110px; height: 110px; border-radius: 50%; background: rgba(0, 0, 0, 0.34); border: 2px solid rgba(255, 255, 255, 0.38); pointer-events: auto; touch-action: none; }
.ekw-joystick-knopf { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; background: rgba(255, 255, 255, 0.78); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3); pointer-events: none; will-change: transform; }
.ekw-sprung { position: absolute; right: max(20px, env(safe-area-inset-right)); bottom: max(34px, env(safe-area-inset-bottom)); width: 74px; height: 74px; border-radius: 50%; background: rgba(14, 17, 22, 0.84); border: 2.5px solid rgba(255, 255, 255, 0.45); color: #ffffff; font: 700 30px/1 system-ui, sans-serif; pointer-events: auto; touch-action: none; display: flex; align-items: center; justify-content: center; padding: 0; transition: transform 0.08s ease; }
.ekw-sprung:active, .ekw-sprung.is-active { transform: scale(0.92); }
.ekw-touch[hidden] { display: none; }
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
  private sprungAngefordert = false;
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

    this.joystick = document.createElement('div');
    this.joystick.className = 'ekw-joystick';
    this.joystick.dataset.ekw = 'joystick';
    this.joystick.setAttribute('aria-label', 'Joystick zum Laufen');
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
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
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
    this.overlay.hidden = !zeigt;
  }

  stoppe(): void {
    this.container.removeEventListener('pointerdown', this.onPointerDown);
    this.container.removeEventListener('pointermove', this.onPointerMove);
    this.container.removeEventListener('pointerup', this.onPointerUp);
    this.container.removeEventListener('pointercancel', this.onPointerUp);
    this.container.removeEventListener('contextmenu', this.onContextMenu);
    this.container.removeEventListener('wheel', this.onWheel);
    this.container.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.overlay.remove();
    this.tasten.clear();
    this.kameraPointer.clear();
  }

  private onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private onTouchMove = (e: TouchEvent): void => {
    e.preventDefault();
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
    this.setzeJoystick(0, 0, null);
    this.kameraPointer.clear();
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && !this.touchSichtbar) this.zeigeTouchBedienung(true);
    const ziel = e.target as Element | null;
    const rolle = ziel?.closest?.('[data-ekw]')?.getAttribute('data-ekw');

    if (rolle === 'joystick') {
      e.preventDefault();
      this.joystickPointer = e.pointerId;
      const rect = this.joystick.getBoundingClientRect();
      // Knopf springt dorthin, wo der Finger aufgelegt hat, wenn innerhalb des Joysticks.
      const relX = e.clientX - (rect.left + rect.width / 2);
      const relY = e.clientY - (rect.top + rect.height / 2);
      const maxR = rect.width / 2;
      const abstand = Math.hypot(relX, relY);
      if (abstand > maxR * 0.9) {
        this.joystickMitte = {x: e.clientX, y: e.clientY};
      } else {
        this.joystickMitte = {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
      }
      this.fangePointer(e);
      this.setzeJoystick(e.clientX - this.joystickMitte.x, e.clientY - this.joystickMitte.y, this.joystickPointer);
      return;
    }

    if (rolle === 'sprung') {
      e.preventDefault();
      this.sprungAngefordert = true;
      this.sprungKnopf.classList.add('is-active');
      this.fangePointer(e);
      return;
    }

    if (e.pointerType === 'mouse') {
      if (e.button !== 2) return;
    }
    // Freie Fläche: Kamera drehen (Finger oder rechte Maustaste).
    e.preventDefault();
    this.fangePointer(e);
    this.kameraPointer.set(e.pointerId, {x: e.clientX, y: e.clientY});
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId === this.joystickPointer) {
      e.preventDefault();
      this.setzeJoystick(e.clientX - this.joystickMitte.x, e.clientY - this.joystickMitte.y, e.pointerId);
      return;
    }
    const vorher = this.kameraPointer.get(e.pointerId);
    if (!vorher) return;
    e.preventDefault();
    const dx = e.clientX - vorher.x;
    const dy = e.clientY - vorher.y;
    this.kameraPointer.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (dx !== 0 || dy !== 0) this.onKameraZiehen?.(dx, dy);
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.sprungKnopf.classList.remove('is-active');
    if (e.pointerId === this.joystickPointer) {
      this.setzeJoystick(0, 0, null);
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

  private setzeJoystick(dx: number, dy: number, pointerId: number | null): void {
    this.joystickPointer = pointerId;
    if (pointerId === null) {
      this.joystickWert = {x: 0, y: 0, laenge: 0};
      this.knopf.style.transform = 'translate(0px, 0px)';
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
  return grob || 'ontouchstart' in window;
}
