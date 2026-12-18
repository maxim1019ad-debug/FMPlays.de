import type { InputAction, InputManager } from '../core/InputManager';
import { normalizeStick } from '../core/analogInput';
import { isLookTouchZone } from '../render/cameraLogic';
import { TOUCH_BUTTON_LABELS } from './content';

export interface TouchControlsOptions {
  root: HTMLElement;
  input: InputManager;
  /** Canvas für Wischgesten (Kamera drehen). */
  canvas: HTMLCanvasElement;
}

interface TouchButtonDef {
  id: string;
  label: string;
  actions: readonly InputAction[];
  className: string;
  ariaLabel: string;
}

const TOUCH_BUTTONS: readonly TouchButtonDef[] = [
  { id: 'gas', label: TOUCH_BUTTON_LABELS.gas, actions: ['forward'], className: 'wg-ctl-btn--gas', ariaLabel: 'Gas' },
  { id: 'brake', label: TOUCH_BUTTON_LABELS.brake, actions: ['backward'], className: 'wg-ctl-btn--brake', ariaLabel: 'Bremse / Rückwärts' },
  { id: 'handbrake', label: TOUCH_BUTTON_LABELS.handbrake, actions: ['handbrake'], className: 'wg-ctl-btn--handbrake', ariaLabel: 'Handbremse' },
  { id: 'nitro', label: TOUCH_BUTTON_LABELS.nitro, actions: ['nitro', 'sprint'], className: 'wg-ctl-btn--nitro', ariaLabel: 'Sprint zu Fuß / Nitro im Auto' },
  { id: 'jump', label: TOUCH_BUTTON_LABELS.jump, actions: ['jump'], className: 'wg-ctl-btn--jump', ariaLabel: 'Sprung' },
  { id: 'action', label: TOUCH_BUTTON_LABELS.action, actions: ['enterVehicle', 'interact'], className: 'wg-ctl-btn--action', ariaLabel: 'Einsteigen / Interagieren' },
  { id: 'weapon', label: TOUCH_BUTTON_LABELS.weapon, actions: ['nextWeapon'], className: 'wg-ctl-btn--weapon', ariaLabel: 'Waffe wechseln' },
  { id: 'fire', label: TOUCH_BUTTON_LABELS.fire, actions: ['fire'], className: 'wg-ctl-btn--fire', ariaLabel: 'Schießen' },
  { id: 'reload', label: TOUCH_BUTTON_LABELS.reload, actions: ['reload'], className: 'wg-ctl-btn--reload', ariaLabel: 'Nachladen' },
  { id: 'aim', label: TOUCH_BUTTON_LABELS.aim, actions: ['aim'], className: 'wg-ctl-btn--aim', ariaLabel: 'Zielen' },
  { id: 'crouch', label: TOUCH_BUTTON_LABELS.crouch, actions: ['crouch'], className: 'wg-ctl-btn--crouch', ariaLabel: 'Ducken / Schleichen' },
  { id: 'view', label: TOUCH_BUTTON_LABELS.view, actions: ['cameraView'], className: 'wg-ctl-btn--view', ariaLabel: 'Ansicht innen / außen wechseln' },
  { id: 'dive', label: TOUCH_BUTTON_LABELS.dive, actions: ['crouch'], className: 'wg-ctl-btn--dive', ariaLabel: 'Tauchen / Ducken' },
  { id: 'cover', label: TOUCH_BUTTON_LABELS.cover, actions: ['cover'], className: 'wg-ctl-btn--cover', ariaLabel: 'Deckung' },
  { id: 'heal', label: TOUCH_BUTTON_LABELS.heal, actions: ['heal'], className: 'wg-ctl-btn--heal', ariaLabel: 'Medkit benutzen' },
  { id: 'parachute', label: TOUCH_BUTTON_LABELS.parachute, actions: ['parachute'], className: 'wg-ctl-btn--parachute', ariaLabel: 'Fallschirm öffnen' },
  { id: 'vehicleAction', label: TOUCH_BUTTON_LABELS.vehicleAction, actions: ['vehicleAction'], className: 'wg-ctl-btn--vehicle-action', ariaLabel: 'Sonderfunktion: Gabel, Mulde, Türen, Auflieger' },
  { id: 'wheel', label: TOUCH_BUTTON_LABELS.wheel, actions: ['weaponWheel'], className: 'wg-ctl-btn--wheel', ariaLabel: 'Waffenrad öffnen' },
  { id: 'dodge', label: TOUCH_BUTTON_LABELS.dodge, actions: ['dodge'], className: 'wg-ctl-btn--dodge', ariaLabel: 'Ausweichen' },
  { id: 'light', label: TOUCH_BUTTON_LABELS.light, actions: ['flashlight'], className: 'wg-ctl-btn--light', ariaLabel: 'Taschenlampe an/aus' },
];

const LOOK_SENSITIVITY_MULTIPLIER = 2.2;

/**
 * Virtuelle Touch-Steuerung: Joystick links (Laufen/Lenken), Buttons rechts
 * (Gas, Bremse, Handbremse, Nitro, Sprung, Einstieg/Interaktion, Waffe, Feuer,
 * Nachladen, Zielen) und Wischgeste auf der Szene für die Kamera.
 * Alles läuft über Pointer Events und den InputManager (virtuelle Aktionen).
 */
export class TouchControls {
  readonly root: HTMLDivElement;

  private readonly input: InputManager;
  private readonly canvas: HTMLCanvasElement;

  private readonly stickEl: HTMLDivElement;
  private readonly knobEl: HTMLDivElement;
  private readonly knobRadius = 26;

  private visible = false;
  private enabled = false;
  private disposed = false;

  // Joystick
  private stickPointerId: number | null = null;
  private stickCenterX = 0;
  private stickCenterY = 0;
  private stickMaxDistance = 44;
  private stickX = 0;
  private stickY = 0;

  // Buttons: Pointer-ID → Aktion(en) + Element + Quellen-ID
  private readonly buttonPointers = new Map<
    number,
    { el: HTMLButtonElement; actions: readonly InputAction[]; sourceId: string }
  >();

  // Kamera-Wischgeste
  private readonly lookPointers = new Map<number, { x: number; y: number }>();

  constructor(options: TouchControlsOptions) {
    this.input = options.input;
    this.canvas = options.canvas;
    this.root = document.createElement('div');
    this.root.className = 'wg-ctl';
    this.root.setAttribute('data-visible', 'false');
    this.root.setAttribute('aria-label', 'Touch-Steuerung');
    options.root.appendChild(this.root);

    // Joystick
    this.stickEl = document.createElement('div');
    this.stickEl.className = 'wg-ctl__stick';
    this.stickEl.setAttribute('aria-label', 'Joystick');
    this.root.appendChild(this.stickEl);
    this.knobEl = document.createElement('div');
    this.knobEl.className = 'wg-ctl__knob';
    this.stickEl.appendChild(this.knobEl);

    this.stickEl.addEventListener('pointerdown', this.handleStickDown);
    this.stickEl.addEventListener('pointermove', this.handleStickMove);
    this.stickEl.addEventListener('pointerup', this.handleStickUp);
    this.stickEl.addEventListener('pointercancel', this.handleStickUp);
    this.stickEl.addEventListener('lostpointercapture', this.handleStickUp);
    this.stickEl.addEventListener('contextmenu', preventDefault);

    // Buttons
    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'wg-ctl__buttons';
    this.root.appendChild(buttonsEl);
    for (const def of TOUCH_BUTTONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `wg-ctl-btn ${def.className}`;
      btn.dataset.touchId = def.id;
      btn.setAttribute('aria-label', def.ariaLabel);
      btn.textContent = def.label;
      btn.addEventListener('pointerdown', (event) => this.handleButtonDown(event, btn, def.actions));
      btn.addEventListener('pointerup', this.handleButtonUp);
      btn.addEventListener('pointercancel', this.handleButtonUp);
      btn.addEventListener('lostpointercapture', this.handleButtonUp);
      btn.addEventListener('contextmenu', preventDefault);
      buttonsEl.appendChild(btn);
    }

    // Kamera-Wischgeste auf der Szene
    this.canvas.addEventListener('pointerdown', this.handleCanvasDown);
    this.canvas.addEventListener('pointermove', this.handleCanvasMove);
    this.canvas.addEventListener('pointerup', this.handleCanvasUp);
    this.canvas.addEventListener('pointercancel', this.handleCanvasUp);
    this.canvas.addEventListener('lostpointercapture', this.handleCanvasUp);
  }

  /** Sichtbarkeit (nur Touch-Gerät oder Einstellung). */
  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.root.setAttribute('data-visible', visible ? 'true' : 'false');
    if (!visible) this.releaseAll();
  }

  /** Aktiv nur während des Spielens (nicht im Menü). */
  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.root.classList.toggle('is-enabled', enabled);
    if (!enabled) this.releaseAll();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseAll();
    this.canvas.removeEventListener('pointerdown', this.handleCanvasDown);
    this.canvas.removeEventListener('pointermove', this.handleCanvasMove);
    this.canvas.removeEventListener('pointerup', this.handleCanvasUp);
    this.canvas.removeEventListener('pointercancel', this.handleCanvasUp);
    this.canvas.removeEventListener('lostpointercapture', this.handleCanvasUp);
    this.root.remove();
  }

  // ------------------------------------------------------------ Joystick

  private handleStickDown = (event: PointerEvent): void => {
    if (!this.enabled || this.stickPointerId !== null) return;
    event.preventDefault();
    event.stopPropagation();
    this.stickPointerId = event.pointerId;
    const rect = this.stickEl.getBoundingClientRect();
    this.stickCenterX = rect.left + rect.width / 2;
    this.stickCenterY = rect.top + rect.height / 2;
    this.stickMaxDistance = Math.max(24, rect.width / 2 - this.knobRadius * 0.6);
    this.stickEl.classList.add('is-active');
    try {
      this.stickEl.setPointerCapture(event.pointerId);
    } catch {
      // Pointer-Capture ist optional.
    }
    this.updateStick(event.clientX, event.clientY);
  };

  private handleStickMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.stickPointerId) return;
    event.preventDefault();
    this.updateStick(event.clientX, event.clientY);
  };

  private handleStickUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.stickPointerId) return;
    this.resetStick();
  };

  private updateStick(clientX: number, clientY: number): void {
    const dx = clientX - this.stickCenterX;
    const dy = clientY - this.stickCenterY;
    const max = this.stickMaxDistance;
    // Analoger Vektor: x rechts (+), y vorwärts (+); Knopf folgt der Auslenkung.
    const vec = normalizeStick(dx, dy, max);
    this.stickX = vec.x;
    this.stickY = vec.y;
    this.knobEl.style.transform = `translate(${(vec.x * max).toFixed(1)}px, ${(-vec.y * max).toFixed(1)}px)`;
    this.input.setVirtualAxes(vec.x, vec.y);
  }

  private resetStick(): void {
    this.stickPointerId = null;
    this.stickEl.classList.remove('is-active');
    this.stickX = 0;
    this.stickY = 0;
    this.knobEl.style.transform = 'translate(0px, 0px)';
    this.input.setVirtualAxes(0, 0);
  }

  // ------------------------------------------------------------ Buttons

  private handleButtonDown(event: PointerEvent, el: HTMLButtonElement, actions: readonly InputAction[]): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.enabled) return;
    if (this.buttonPointers.has(event.pointerId)) return;
    const sourceId = `touch-${el.dataset.touchId ?? 'btn'}-${event.pointerId}`;
    this.buttonPointers.set(event.pointerId, { el, actions, sourceId });
    el.classList.add('is-active');
    for (const action of actions) this.input.setVirtualAction(action, sourceId, true);
    try {
      el.setPointerCapture(event.pointerId);
    } catch {
      // Optional.
    }
  }

  private handleButtonUp = (event: PointerEvent): void => {
    const entry = this.buttonPointers.get(event.pointerId);
    if (!entry) return;
    this.buttonPointers.delete(event.pointerId);
    for (const action of entry.actions) this.input.setVirtualAction(action, entry.sourceId, false);
    // Nur optisch zurücksetzen, wenn kein anderer Finger mehr auf dem Button ist.
    let stillHeld = false;
    for (const other of this.buttonPointers.values()) {
      if (other.el === entry.el) {
        stillHeld = true;
        break;
      }
    }
    if (!stillHeld) entry.el.classList.remove('is-active');
  };

  // ------------------------------------------------------------ Kamera-Wischen

  private handleCanvasDown = (event: PointerEvent): void => {
    if (!this.enabled || event.pointerType !== 'touch') return;
    // Kamera-Wischen nur auf der rechten Bildschirmhälfte (links liegt der Joystick).
    const viewportWidth = this.canvas.clientWidth || window.innerWidth;
    if (!isLookTouchZone(event.clientX, viewportWidth)) return;
    event.preventDefault();
    this.lookPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Optional.
    }
  };

  private handleCanvasMove = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') return;
    const last = this.lookPointers.get(event.pointerId);
    if (!last) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    last.x = event.clientX;
    last.y = event.clientY;
    if (!this.enabled) return;
    if (dx !== 0 || dy !== 0) {
      this.input.addVirtualLook(dx * LOOK_SENSITIVITY_MULTIPLIER, dy * LOOK_SENSITIVITY_MULTIPLIER);
    }
  };

  private handleCanvasUp = (event: PointerEvent): void => {
    this.lookPointers.delete(event.pointerId);
  };

  // ------------------------------------------------------------ Aufräumen

  private releaseAll(): void {
    if (this.stickPointerId !== null || this.stickX !== 0 || this.stickY !== 0) {
      this.resetStick();
    }
    for (const [pointerId, entry] of this.buttonPointers) {
      for (const action of entry.actions) this.input.setVirtualAction(action, entry.sourceId, false);
      entry.el.classList.remove('is-active');
      this.buttonPointers.delete(pointerId);
    }
    this.lookPointers.clear();
  }
}

function preventDefault(event: Event): void {
  event.preventDefault();
}
