// Einfache Landesfarben für die Flaggenflächen auf den Stadt-Schildern.
// Keine Netzwerkaufrufe, keine externen Dateien: Streifen werden direkt auf die Textur gezeichnet.
import {COUNTRIES} from '../data/countries';

/** Streifenfarben je Land (ISO-2 klein). Einfache Näherung der Nationalfarben. */
export const FLAGGEN_FARBEN: Readonly<Record<string, readonly string[]>> = {
  pt: ['#006600', '#ff0000'],
  es: ['#aa151b', '#f1bf00', '#aa151b'],
  ad: ['#10069f', '#fedd00', '#d50032'],
  fr: ['#0055a4', '#ffffff', '#ef4135'],
  mc: ['#ce1126', '#ffffff'],
  it: ['#009246', '#ffffff', '#ce2b37'],
  sm: ['#ffffff', '#5eb6e4'],
  va: ['#ffe000', '#ffffff'],
  ch: ['#d52b1e', '#ffffff', '#d52b1e'],
  at: ['#ed2939', '#ffffff', '#ed2939'],
  li: ['#002b7f', '#ce1126'],
  de: ['#000000', '#dd0000', '#ffce00'],
  nl: ['#ae1c28', '#ffffff', '#21468b'],
  be: ['#000000', '#fae042', '#ed2939'],
  lu: ['#ed2939', '#ffffff', '#00a1de'],
  gb: ['#012169', '#ffffff', '#c8102e'],
  ie: ['#169b62', '#ffffff', '#ff883e'],
  is: ['#02529c', '#ffffff', '#dc1e35'],
  no: ['#ba0c2f', '#ffffff', '#00205b'],
  se: ['#006aa7', '#fecc00'],
  fi: ['#ffffff', '#003580'],
  dk: ['#c60c30', '#ffffff'],
  ee: ['#0072ce', '#000000', '#ffffff'],
  lv: ['#9e3039', '#ffffff', '#9e3039'],
  lt: ['#fdb913', '#006a44', '#c1272d'],
  pl: ['#ffffff', '#dc143c'],
  cz: ['#ffffff', '#d7141a', '#11457e'],
  sk: ['#ffffff', '#0b4ea2', '#ee1c25'],
  hu: ['#ce2939', '#ffffff', '#477050'],
  si: ['#ffffff', '#005da4', '#ed1c24'],
  hr: ['#ff0000', '#ffffff', '#171796'],
  ba: ['#002f6c', '#fecb00'],
  rs: ['#c6363c', '#0c4076', '#ffffff'],
  me: ['#c40308', '#d4af3a'],
  xk: ['#244aa5', '#d0a650'],
  al: ['#e41e20', '#000000'],
  mk: ['#d20000', '#ffe600'],
  gr: ['#0d5eaf', '#ffffff'],
  bg: ['#ffffff', '#00966e', '#d62612'],
  ro: ['#002b7f', '#fcd116', '#ce1126'],
  md: ['#0046ae', '#ffd200', '#cc092f'],
  ua: ['#0057b7', '#ffd700'],
  by: ['#c8313e', '#4aa657'],
  tr: ['#e30a17', '#ffffff'],
  cy: ['#ffffff', '#d57800'],
  mt: ['#ffffff', '#de2336'],
  ru: ['#ffffff', '#0039a6', '#d52b1e'],
};

const LAND_FARBE = new Map(COUNTRIES.map((c) => [c.iso2, c.color]));

/** Farben für ein Land; unbekannte Länder bekommen die Landfarbe oder Grau. */
export function flaggenFarben(landId: string): readonly string[] {
  const code = (landId ?? '').toLowerCase();
  const farben = FLAGGEN_FARBEN[code];
  if (farben && farben.length > 0) return farben;
  const landFarbe = LAND_FARBE.get(code);
  return landFarbe ? [landFarbe] : ['#8a97a8'];
}

/** Zeichnet die Flagge als einfache farbige Fläche (waagerechte Streifen) in ein Rechteck. */
export function zeichneFlagge(
  ctx: CanvasRenderingContext2D,
  landId: string,
  x: number,
  y: number,
  breite: number,
  hoehe: number,
): void {
  const farben = flaggenFarben(landId);
  const streifen = hoehe / farben.length;
  for (let i = 0; i < farben.length; i++) {
    ctx.fillStyle = farben[i];
    ctx.fillRect(x, y + i * streifen, breite, streifen + 0.5);
  }
}
