// Flaggen-Helfer für "Europa-Krone".
// Die SVG-Dateien liegen unter ./flags/<iso2>.svg (Quelle: flag-icons, MIT-Lizenz,
// 6 komplexe Flaggen vereinfacht, siehe NOTICE.md). getFlag liefert die SVG-URL
// (in Vite gebündelt) oder ein Emoji als Fallback.

type GlobFn = (
  pattern: string,
  options: { eager: true; query: string; import: string },
) => Record<string, string>;

const meta = import.meta as ImportMeta & { glob?: GlobFn };

const FLAG_URLS: Record<string, string> =
  typeof meta.glob === 'function'
    ? meta.glob('./flags/*.svg', { eager: true, query: '?url', import: 'default' })
    : {};

/** ISO-2-Code prüfen (zwei Buchstaben a-z). */
export function isValidIso2(iso2: string): boolean {
  return /^[a-z]{2}$/.test(iso2);
}

/** Emoji-Flagge aus dem ISO-2-Code (Fallback, z. B. für xk eingeschränkt). */
export function getFlagEmoji(iso2: string): string {
  const code = iso2.toLowerCase();
  if (!/^[a-z]{2}$/.test(code)) return '';
  return String.fromCodePoint(
    ...code.split('').map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 97),
  );
}

/**
 * Liefert die URL der SVG-Flagge, wenn sie gebündelt ist,
 * sonst ein Emoji (Fallback) und bei ungültigem Code einen leeren Text.
 */
export function getFlag(iso2: string): string {
  const code = iso2.toLowerCase();
  const url = FLAG_URLS[`./flags/${code}.svg`];
  if (url) return url;
  return getFlagEmoji(code);
}

/** Prüft, ob eine SVG-Flagge gebündelt ist. */
export function hasFlagSvg(iso2: string): boolean {
  return Boolean(FLAG_URLS[`./flags/${iso2.toLowerCase()}.svg`]);
}
