// Landesflaggen für die 3D-Welt von "Europa-Krone" (v5.0): Flaggenmasten, Flaggentuch
// und die Flaggen in den Stadt-Schildern. Alles wird direkt auf Canvas gezeichnet,
// ohne Netzwerkaufrufe und ohne externe Dateien.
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
  ch: ['#d52b1e', '#ffffff'],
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

/** Länder mit senkrechten Streifen (sonst waagerecht). */
const SENKRECHT = new Set(['fr', 'it', 'ie', 'be', 'ro', 'md', 'ad', 'mc', 'sm', 'mt', 'va']);

/** Farben für ein Land; unbekannte Länder bekommen die Landfarbe oder Grau. */
export function flaggenFarben(landId: string): readonly string[] {
  const code = (landId ?? '').toLowerCase();
  const farben = FLAGGEN_FARBEN[code];
  if (farben && farben.length > 0) return farben;
  const landFarbe = LAND_FARBE.get(code);
  return landFarbe ? [landFarbe] : ['#8a97a8'];
}

function rechteck(ctx: CanvasRenderingContext2D, farbe: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = farbe;
  ctx.fillRect(x, y, w, h);
}

/** Nordische Kreuzflagge (Schweden, Norwegen, Dänemark, Finnland, Island). */
function nordischesKreuz(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  grund: string,
  aussen: string | null,
  innen: string,
): void {
  rechteck(ctx, grund, x, y, w, h);
  const cx = x + w * 0.36;
  const cy = y + h / 2;
  const breit = h * 0.24;
  if (aussen) {
    rechteck(ctx, aussen, cx - breit * 0.8, y, breit * 1.6, h);
    rechteck(ctx, aussen, x, cy - breit * 0.8, w, breit * 1.6);
  }
  rechteck(ctx, innen, cx - breit * 0.42, y, breit * 0.84, h);
  rechteck(ctx, innen, x, cy - breit * 0.42, w, breit * 0.84);
}

/** Zeichnet die Flagge eines Landes in ein Rechteck (mit Beschnitt auf das Rechteck). */
export function zeichneFlagge(
  ctx: CanvasRenderingContext2D,
  landId: string,
  x: number,
  y: number,
  breite: number,
  hoehe: number,
): void {
  const code = (landId ?? '').toLowerCase();
  const farben = flaggenFarben(code);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, breite, hoehe);
  ctx.clip();

  switch (code) {
    case 'se':
      nordischesKreuz(ctx, x, y, breite, hoehe, '#006aa7', null, '#fecc00');
      break;
    case 'no':
      nordischesKreuz(ctx, x, y, breite, hoehe, '#ba0c2f', '#ffffff', '#00205b');
      break;
    case 'dk':
      nordischesKreuz(ctx, x, y, breite, hoehe, '#c60c30', null, '#ffffff');
      break;
    case 'fi':
      nordischesKreuz(ctx, x, y, breite, hoehe, '#ffffff', null, '#003580');
      break;
    case 'is':
      nordischesKreuz(ctx, x, y, breite, hoehe, '#02529c', '#ffffff', '#dc1e35');
      break;
    case 'ch': {
      rechteck(ctx, '#d52b1e', x, y, breite, hoehe);
      const d = Math.min(breite, hoehe) * 0.62;
      const s = Math.min(breite, hoehe) * 0.2;
      rechteck(ctx, '#ffffff', x + (breite - s) / 2, y + (hoehe - d) / 2, s, d);
      rechteck(ctx, '#ffffff', x + (breite - d) / 2, y + (hoehe - s) / 2, d, s);
      break;
    }
    case 'gb': {
      rechteck(ctx, '#012169', x, y, breite, hoehe);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, hoehe * 0.2);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + breite, y + hoehe);
      ctx.moveTo(x + breite, y);
      ctx.lineTo(x, y + hoehe);
      ctx.stroke();
      ctx.strokeStyle = '#c8102e';
      ctx.lineWidth = Math.max(1, hoehe * 0.09);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + breite, y + hoehe);
      ctx.moveTo(x + breite, y);
      ctx.lineTo(x, y + hoehe);
      ctx.stroke();
      rechteck(ctx, '#ffffff', x + breite / 2 - hoehe * 0.15, y, hoehe * 0.3, hoehe);
      rechteck(ctx, '#ffffff', x, y + hoehe / 2 - hoehe * 0.15, breite, hoehe * 0.3);
      rechteck(ctx, '#c8102e', x + breite / 2 - hoehe * 0.085, y, hoehe * 0.17, hoehe);
      rechteck(ctx, '#c8102e', x, y + hoehe / 2 - hoehe * 0.085, breite, hoehe * 0.17);
      break;
    }
    case 'gr': {
      const streifen = 9;
      for (let i = 0; i < streifen; i++) {
        rechteck(ctx, i % 2 === 0 ? '#0d5eaf' : '#ffffff', x, y + (i * hoehe) / streifen, breite, hoehe / streifen + 0.5);
      }
      const k = hoehe * 5 / 9;
      rechteck(ctx, '#0d5eaf', x, y, k, k);
      rechteck(ctx, '#ffffff', x + k * 0.41, y, k * 0.18, k);
      rechteck(ctx, '#ffffff', x, y + k * 0.41, k, k * 0.18);
      break;
    }
    case 'tr': {
      rechteck(ctx, '#e30a17', x, y, breite, hoehe);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + breite * 0.4, y + hoehe / 2, hoehe * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e30a17';
      ctx.beginPath();
      ctx.arc(x + breite * 0.45, y + hoehe / 2, hoehe * 0.21, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + breite * 0.61, y + hoehe / 2, hoehe * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'pt':
      rechteck(ctx, '#006600', x, y, breite * 0.4, hoehe);
      rechteck(ctx, '#ff0000', x + breite * 0.4, y, breite * 0.6, hoehe);
      ctx.fillStyle = '#ffe14d';
      ctx.beginPath();
      ctx.arc(x + breite * 0.4, y + hoehe / 2, hoehe * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + breite * 0.4, y + hoehe / 2, hoehe * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'es':
      rechteck(ctx, '#aa151b', x, y, breite, hoehe * 0.25);
      rechteck(ctx, '#f1bf00', x, y + hoehe * 0.25, breite, hoehe * 0.5);
      rechteck(ctx, '#aa151b', x, y + hoehe * 0.75, breite, hoehe * 0.25);
      break;
    case 'ba': {
      rechteck(ctx, '#002f6c', x, y, breite, hoehe);
      ctx.fillStyle = '#fecb00';
      ctx.beginPath();
      ctx.moveTo(x + breite * 0.58, y);
      ctx.lineTo(x + breite, y);
      ctx.lineTo(x + breite, y + hoehe);
      ctx.lineTo(x + breite * 0.22, y + hoehe);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'al':
      rechteck(ctx, '#e41e20', x, y, breite, hoehe);
      ctx.fillStyle = '#111111';
      ctx.beginPath();
      ctx.arc(x + breite / 2, y + hoehe / 2, hoehe * 0.18, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'mk':
      rechteck(ctx, '#d20000', x, y, breite, hoehe);
      ctx.strokeStyle = '#ffe600';
      ctx.lineWidth = Math.max(1, hoehe * 0.11);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.moveTo(x + breite / 2, y + hoehe / 2);
        ctx.lineTo(x + breite / 2 + Math.cos(a) * breite, y + hoehe / 2 + Math.sin(a) * breite);
      }
      ctx.stroke();
      ctx.fillStyle = '#ffe600';
      ctx.beginPath();
      ctx.arc(x + breite / 2, y + hoehe / 2, hoehe * 0.19, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'by':
      rechteck(ctx, '#c8313e', x, y, breite, hoehe * 0.68);
      rechteck(ctx, '#4aa657', x, y + hoehe * 0.68, breite, hoehe * 0.32);
      rechteck(ctx, '#ffffff', x, y, breite * 0.1, hoehe);
      break;
    case 'cz': {
      rechteck(ctx, '#ffffff', x, y, breite, hoehe * 0.5);
      rechteck(ctx, '#d7141a', x, y + hoehe * 0.5, breite, hoehe * 0.5);
      ctx.fillStyle = '#11457e';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + breite * 0.45, y + hoehe / 2);
      ctx.lineTo(x, y + hoehe);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'xk': {
      rechteck(ctx, '#244aa5', x, y, breite, hoehe);
      ctx.fillStyle = '#d0a650';
      ctx.beginPath();
      ctx.ellipse(x + breite / 2, y + hoehe / 2, breite * 0.2, hoehe * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default: {
      if (SENKRECHT.has(code)) {
        const w = breite / farben.length;
        for (let i = 0; i < farben.length; i++) rechteck(ctx, farben[i], x + i * w, y, w + 0.5, hoehe);
      } else {
        const h = hoehe / farben.length;
        for (let i = 0; i < farben.length; i++) rechteck(ctx, farben[i], x, y + i * h, breite, h + 0.5);
      }
      // Kleine Embleme für bekannte Streifenflaggen.
      if (code === 'sm' || code === 'sk' || code === 'hr' || code === 'rs' || code === 'si' || code === 'cy' || code === 'li') {
        ctx.fillStyle = code === 'sm' ? '#c9b25a' : code === 'li' ? '#ffd200' : '#f4d35e';
        const r = Math.min(breite, hoehe) * 0.1;
        ctx.beginPath();
        ctx.arc(x + breite / 2, y + hoehe / 2, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}
