import './player.css';

/**
 * Touch-Steuerung für Handys: virtueller Joystick (links), Blick-Drag (rechts) und
 * Aktionsknöpfe (Feuer, Zielen, Springen, Nachladen, Ducken, Waffe wechseln).
 * Wird erst beim ersten Touch sichtbar und stört Maus/Tastatur nicht.
 */
export class TouchControls {
  moveX = 0;
  moveY = 0;
  lookDx = 0;
  lookDy = 0;
  fireHeld = false;
  firePressed = false;
  aimHeld = false;
  jumpPressed = false;
  reloadPressed = false;
  crouchHeld = false;
  swapPressed = false;

  readonly root: HTMLDivElement;
  private readonly stick: HTMLDivElement;
  private readonly stickKnob: HTMLDivElement;
  private readonly lookZone: HTMLDivElement;
  private readonly fireButton: HTMLButtonElement;
  private stickPointer = -1;
  private stickCenterX = 0;
  private stickCenterY = 0;
  private lookPointer = -1;
  private lookLastX = 0;
  private lookLastY = 0;
  private visible = false;
  private readonly stickRadius = 46;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'wg-touch';
    this.root.setAttribute('aria-hidden', 'true');

    this.lookZone = document.createElement('div');
    this.lookZone.className = 'wg-touch-look';
    this.root.appendChild(this.lookZone);

    this.stick = document.createElement('div');
    this.stick.className = 'wg-touch-stick';
    this.stickKnob = document.createElement('div');
    this.stickKnob.className = 'wg-touch-knob';
    this.stick.appendChild(this.stickKnob);
    this.root.appendChild(this.stick);

    const buttons = document.createElement('div');
    buttons.className = 'wg-touch-buttons';
    this.root.appendChild(buttons);

    this.fireButton = this.makeButton(buttons, 'wg-touch-fire', 'FEUER');
    this.makeButton(buttons, 'wg-touch-aim', 'ZIEL');
    this.makeButton(buttons, 'wg-touch-jump', 'SPRUNG');
    this.makeButton(buttons, 'wg-touch-reload', 'NACHLADEN');
    this.makeButton(buttons, 'wg-touch-crouch', 'DUCKEN');
    this.makeButton(buttons, 'wg-touch-swap', 'WECHSEL');

    parent.appendChild(this.root);

    this.stick.addEventListener('pointerdown', this.onStickDown);
    this.stick.addEventListener('pointermove', this.onStickMove);
    this.stick.addEventListener('pointerup', this.onStickUp);
    this.stick.addEventListener('pointercancel', this.onStickUp);
    this.lookZone.addEventListener('pointerdown', this.onLookDown);
    this.lookZone.addEventListener('pointermove', this.onLookMove);
    this.lookZone.addEventListener('pointerup', this.onLookUp);
    this.lookZone.addEventListener('pointercancel', this.onLookUp);

    this.wireHold(this.fireButton, (down) => {
      this.fireHeld = down;
      if (down) this.firePressed = true;
    });
    // Die übrigen Knöpfe werden über ihre Klassen zugeordnet.
    buttons.addEventListener('pointerdown', this.onButtonDown);
    buttons.addEventListener('pointerup', this.onButtonUp);
    buttons.addEventListener('pointercancel', this.onButtonUp);
    buttons.addEventListener('contextmenu', this.preventDefault);

    window.addEventListener('touchstart', this.show, { once: true, passive: true });
  }

  get isVisible(): boolean {
    return this.visible;
  }

  private readonly show = (): void => {
    if (this.visible) return;
    this.visible = true;
    this.root.classList.add('is-visible');
  };

  /** Manuell einblenden (z. B. für Tests oder erzwungene Touch-Bedienung). */
  showNow(): void {
    this.show();
  }

  private readonly preventDefault = (event: Event): void => {
    event.preventDefault();
  };

  private makeButton(parent: HTMLElement, className: string, label: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `wg-touch-btn ${className}`;
    button.textContent = label;
    button.tabIndex = -1;
    parent.appendChild(button);
    return button;
  }

  private wireHold(button: HTMLButtonElement, setter: (down: boolean) => void): void {
    const down = (event: PointerEvent): void => {
      event.preventDefault();
      button.setPointerCapture?.(event.pointerId);
      setter(true);
    };
    const up = (event: PointerEvent): void => {
      event.preventDefault();
      setter(false);
    };
    button.addEventListener('pointerdown', down);
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
    button.addEventListener('lostpointercapture', up);
  }

  private readonly onButtonDown = (event: PointerEvent): void => {
    const target = event.target as HTMLElement | null;
    const button = target?.closest('button.wg-touch-btn');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    if (button === this.fireButton) return;
    if (button.classList.contains('wg-touch-aim')) this.aimHeld = true;
    else if (button.classList.contains('wg-touch-crouch')) this.crouchHeld = true;
    else if (button.classList.contains('wg-touch-jump')) this.jumpPressed = true;
    else if (button.classList.contains('wg-touch-reload')) this.reloadPressed = true;
    else if (button.classList.contains('wg-touch-swap')) this.swapPressed = true;
  };

  private readonly onButtonUp = (event: PointerEvent): void => {
    const target = event.target as HTMLElement | null;
    const button = target?.closest('button.wg-touch-btn');
    if (!button) return;
    if (button.classList.contains('wg-touch-aim')) this.aimHeld = false;
    else if (button.classList.contains('wg-touch-crouch')) this.crouchHeld = false;
  };

  private readonly onStickDown = (event: PointerEvent): void => {
    if (this.stickPointer !== -1) return;
    event.preventDefault();
    this.stickPointer = event.pointerId;
    this.stick.setPointerCapture?.(event.pointerId);
    const rect = this.stick.getBoundingClientRect();
    this.stickCenterX = rect.left + rect.width / 2;
    this.stickCenterY = rect.top + rect.height / 2;
    this.stick.classList.add('is-active');
    this.updateStick(event.clientX, event.clientY);
  };

  private readonly onStickMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.stickPointer) return;
    event.preventDefault();
    this.updateStick(event.clientX, event.clientY);
  };

  private readonly onStickUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.stickPointer) return;
    event.preventDefault();
    this.stickPointer = -1;
    this.moveX = 0;
    this.moveY = 0;
    this.stickKnob.style.transform = 'translate(0px, 0px)';
    this.stick.classList.remove('is-active');
  };

  private updateStick(clientX: number, clientY: number): void {
    let dx = clientX - this.stickCenterX;
    let dy = clientY - this.stickCenterY;
    const len = Math.hypot(dx, dy);
    if (len > this.stickRadius) {
      dx = (dx / len) * this.stickRadius;
      dy = (dy / len) * this.stickRadius;
    }
    this.stickKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    this.moveX = dx / this.stickRadius;
    this.moveY = -dy / this.stickRadius;
  }

  private readonly onLookDown = (event: PointerEvent): void => {
    if (this.lookPointer !== -1) return;
    event.preventDefault();
    this.lookPointer = event.pointerId;
    this.lookZone.setPointerCapture?.(event.pointerId);
    this.lookLastX = event.clientX;
    this.lookLastY = event.clientY;
  };

  private readonly onLookMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.lookPointer) return;
    event.preventDefault();
    const dx = event.clientX - this.lookLastX;
    const dy = event.clientY - this.lookLastY;
    this.lookLastX = event.clientX;
    this.lookLastY = event.clientY;
    // Handy-Blick etwas empfindlicher als Maus.
    this.lookDx += dx * 1.35;
    this.lookDy += dy * 1.35;
  };

  private readonly onLookUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.lookPointer) return;
    this.lookPointer = -1;
  };

  /** Einmalige Tastendrücke und Blick-Deltas zurücksetzen (Ende des Frames). */
  endFrame(): void {
    this.firePressed = false;
    this.jumpPressed = false;
    this.reloadPressed = false;
    this.swapPressed = false;
    this.lookDx = 0;
    this.lookDy = 0;
  }

  reset(): void {
    this.moveX = 0;
    this.moveY = 0;
    this.lookDx = 0;
    this.lookDy = 0;
    this.fireHeld = false;
    this.firePressed = false;
    this.aimHeld = false;
    this.jumpPressed = false;
    this.reloadPressed = false;
    this.crouchHeld = false;
    this.swapPressed = false;
    this.stickPointer = -1;
    this.lookPointer = -1;
    this.stickKnob.style.transform = 'translate(0px, 0px)';
  }

  dispose(): void {
    window.removeEventListener('touchstart', this.show);
    this.stick.removeEventListener('pointerdown', this.onStickDown);
    this.stick.removeEventListener('pointermove', this.onStickMove);
    this.stick.removeEventListener('pointerup', this.onStickUp);
    this.stick.removeEventListener('pointercancel', this.onStickUp);
    this.lookZone.removeEventListener('pointerdown', this.onLookDown);
    this.lookZone.removeEventListener('pointermove', this.onLookMove);
    this.lookZone.removeEventListener('pointerup', this.onLookUp);
    this.lookZone.removeEventListener('pointercancel', this.onLookUp);
    this.root.remove();
  }
}
