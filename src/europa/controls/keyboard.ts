import type { InputState } from './inputState.ts';

const BLOCK_DEFAULT_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

/**
 * Tastatur an den Eingabe-Zustand hängen. Escape wird gesondert gemeldet.
 * Gibt eine Abmelde-Funktion zurück.
 */
export function attachKeyboard(input: InputState, onEscape: () => void): () => void {
  const handleDown = (event: KeyboardEvent) => {
    if (event.code === 'Escape') {
      onEscape();
      return;
    }
    if (BLOCK_DEFAULT_CODES.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    input.setKey(event.code, true);
  };
  const handleUp = (event: KeyboardEvent) => {
    input.setKey(event.code, false);
  };
  const handleBlur = () => {
    input.reset();
  };
  window.addEventListener('keydown', handleDown);
  window.addEventListener('keyup', handleUp);
  window.addEventListener('blur', handleBlur);
  return () => {
    window.removeEventListener('keydown', handleDown);
    window.removeEventListener('keyup', handleUp);
    window.removeEventListener('blur', handleBlur);
  };
}
