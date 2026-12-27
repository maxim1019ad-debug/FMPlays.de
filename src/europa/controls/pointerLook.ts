import type { InputState } from './inputState.ts';

export interface PointerLookOptions {
  /** Nur im Lauf-Modus und ohne Menü aktiv. Fehlt sie, ist der Blick immer aktiv. */
  enabled?: () => boolean;
}

/**
 * Kamera-Blick wie gewünscht:
 * - Desktop: rechte Maustaste halten, der Mauszeiger wird festgehalten (Pointer-Lock).
 * - Handy: auf der rechten Bildschirmhälfte wischen.
 * Der Joystick links ist ein eigenes DOM-Element und stört sich nicht damit.
 */
export function attachPointerLook(target: HTMLElement, input: InputState, options: PointerLookOptions = {}): () => void {
  const isEnabled = () => (options.enabled ? options.enabled() : true);
  let activeId: number | null = null;
  let lastX = 0;
  let lastY = 0;
  let rightDown = false;

  const isLocked = () => document.pointerLockElement === target;

  const handleContextMenu = (event: MouseEvent) => {
    event.preventDefault();
  };

  const handleDown = (event: PointerEvent) => {
    if (!isEnabled()) return;
    if (event.pointerType === 'mouse') {
      if (event.button !== 2) return;
      // Rechte Maustaste: Mauszeiger festhalten und schauen.
      event.preventDefault();
      rightDown = true;
      lastX = event.clientX;
      lastY = event.clientY;
      try {
        const result = target.requestPointerLock() as unknown as Promise<void> | undefined;
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch {
        // Ohne Pointer-Lock läuft der Blick per Ziehen mit der rechten Taste weiter.
      }
      return;
    }
    // Finger: nur die rechte Bildschirmhälfte dreht die Kamera.
    if (activeId !== null) return;
    const rect = target.getBoundingClientRect();
    if (event.clientX < rect.left + rect.width * 0.5) return;
    activeId = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      // Manche Browser erlauben kein Capture für synthetische Ereignisse.
    }
    event.preventDefault();
  };

  const handleMove = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') {
      if (!isEnabled()) return;
      if (isLocked()) {
        input.addLook(event.movementX || 0, event.movementY || 0);
        return;
      }
      if (!rightDown) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      input.addLook(dx, dy);
      return;
    }
    if (event.pointerId !== activeId) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    // Am Handy etwas empfindlicher, weil der Finger weniger Pixelweg hat.
    const gain = 1.35;
    input.addLook(dx * gain, dy * gain);
  };

  const handleUp = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') {
      if (event.button !== 2) return;
      rightDown = false;
      if (isLocked()) {
        try {
          document.exitPointerLock();
        } catch {
          // Schon freigegeben.
        }
      }
      return;
    }
    if (event.pointerId !== activeId) return;
    activeId = null;
    try {
      target.releasePointerCapture(event.pointerId);
    } catch {
      // Schon freigegeben.
    }
  };

  const handleLockChange = () => {
    if (!isLocked()) rightDown = false;
  };

  target.addEventListener('contextmenu', handleContextMenu);
  target.addEventListener('pointerdown', handleDown);
  target.addEventListener('pointermove', handleMove);
  target.addEventListener('pointerup', handleUp);
  target.addEventListener('pointercancel', handleUp);
  target.addEventListener('lostpointercapture', handleUp);
  document.addEventListener('pointerlockchange', handleLockChange);

  return () => {
    if (isLocked()) {
      try {
        document.exitPointerLock();
      } catch {
        // Schon freigegeben.
      }
    }
    target.removeEventListener('contextmenu', handleContextMenu);
    target.removeEventListener('pointerdown', handleDown);
    target.removeEventListener('pointermove', handleMove);
    target.removeEventListener('pointerup', handleUp);
    target.removeEventListener('pointercancel', handleUp);
    target.removeEventListener('lostpointercapture', handleUp);
    document.removeEventListener('pointerlockchange', handleLockChange);
  };
}
