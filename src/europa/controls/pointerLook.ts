import type { InputState } from './inputState.ts';

/**
 * Kamera-Ziehen mit Maus oder Finger auf dem Canvas. Ein Zeiger zur Zeit.
 * Der Joystick ist ein eigenes DOM-Element und stört sich nicht damit.
 */
export function attachPointerLook(target: HTMLElement, input: InputState): () => void {
  let activeId: number | null = null;
  let lastX = 0;
  let lastY = 0;

  const handleDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (activeId !== null) return;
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
    if (event.pointerId !== activeId) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    // Am Handy etwas empfindlicher, weil der Finger weniger Pixelweg hat.
    const gain = event.pointerType === 'touch' ? 1.35 : 1;
    input.addLook(dx * gain, dy * gain);
  };

  const handleEnd = (event: PointerEvent) => {
    if (event.pointerId !== activeId) return;
    activeId = null;
    try {
      target.releasePointerCapture(event.pointerId);
    } catch {
      // Schon freigegeben.
    }
  };

  target.addEventListener('pointerdown', handleDown);
  target.addEventListener('pointermove', handleMove);
  target.addEventListener('pointerup', handleEnd);
  target.addEventListener('pointercancel', handleEnd);
  target.addEventListener('lostpointercapture', handleEnd);

  return () => {
    target.removeEventListener('pointerdown', handleDown);
    target.removeEventListener('pointermove', handleMove);
    target.removeEventListener('pointerup', handleEnd);
    target.removeEventListener('pointercancel', handleEnd);
    target.removeEventListener('lostpointercapture', handleEnd);
  };
}
