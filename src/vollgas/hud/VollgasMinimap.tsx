import { useEffect, useRef } from 'react';
import { DEALER, PLAZA, TRACK_PATH } from '../sim/track.ts';
import { ALTSTADT_SQUARE, DISTRICTS, HAFEN_WATER } from '../sim/districts.ts';

interface VollgasMinimapProps {
  x: number;
  z: number;
  yaw: number;
  dealerTarget: boolean;
  target?: { x: number; z: number } | null;
  onToggleDealerTarget: () => void;
}

const SIZE = 112;
// Fester Kartenausschnitt um Runde und neue Viertel (Weltkoordinaten).
const BOUNDS = { minX: -405, maxX: 410, minZ: -245, maxZ: 250 };

function toMap(x: number, z: number): [number, number] {
  const u = (x - BOUNDS.minX) / (BOUNDS.maxX - BOUNDS.minX);
  const v = (z - BOUNDS.minZ) / (BOUNDS.maxZ - BOUNDS.minZ);
  return [6 + u * (SIZE - 12), 6 + v * (SIZE - 12)];
}

/** Kleine Karte: Runde, Platz, Händler-Symbol, Spielerpfeil und Ziellinie. Klick setzt den Händler als Ziel. */
export function VollgasMinimap({ x, z, yaw, dealerTarget, target, onToggleDealerTarget }: VollgasMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    if (canvas.width !== SIZE * dpr) {
      canvas.width = SIZE * dpr;
      canvas.height = SIZE * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = 'rgba(6, 9, 13, 0.62)';
    ctx.beginPath();
    ctx.roundRect(0, 0, SIZE, SIZE, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Neue Viertel als eigene Flächen mit Farbe und Namen.
    for (const district of DISTRICTS) {
      const [x0, z0] = toMap(district.minX, district.minZ);
      const [x1, z1] = toMap(district.maxX, district.maxZ);
      ctx.fillStyle = district.id === 'hafen' ? 'rgba(47, 127, 158, 0.5)' : 'rgba(184, 116, 58, 0.5)';
      ctx.beginPath();
      ctx.roundRect(x0, z0, x1 - x0, z1 - z0, 2);
      ctx.fill();
      ctx.strokeStyle = district.id === 'hafen' ? 'rgba(125, 211, 252, 0.7)' : 'rgba(253, 186, 116, 0.7)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = '900 6px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(district.name.toUpperCase(), (x0 + x1) / 2, (z0 + z1) / 2);
    }
    // Hafenwasser und Altstadt-Platz andeuten.
    {
      const [wx0, wz0] = toMap(HAFEN_WATER.minX, 78);
      const [wx1, wz1] = toMap(354, 180);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.fillRect(wx0, wz0, wx1 - wx0, wz1 - wz0);
      const [sx, sz] = toMap(ALTSTADT_SQUARE.x, ALTSTADT_SQUARE.z);
      ctx.fillStyle = 'rgba(255, 237, 213, 0.75)';
      ctx.beginPath();
      ctx.arc(sx, sz, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Runde als geschlossene Linie.
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    const pts = TRACK_PATH.points;
    for (let i = 0; i < pts.length; i += 3) {
      const [mx, my] = toMap(pts[i]!.x, pts[i]!.z);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.stroke();

    // Platz.
    const [px, pz] = toMap(PLAZA.x, PLAZA.z);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.beginPath();
    ctx.arc(px, pz, 3.4, 0, Math.PI * 2);
    ctx.fill();

    // Ziellinie zum aktiven Ziel.
    if (target) {
      const [tx, tz] = toMap(target.x, target.z);
      const [mx, my] = toMap(x, z);
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(tx, tz);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Händler-Symbol (Gold, mit kleinem A für Autohaus).
    const [dx, dz] = toMap(DEALER.courtX, DEALER.courtZ);
    ctx.fillStyle = dealerTarget ? '#fde047' : '#f59e0b';
    ctx.beginPath();
    ctx.roundRect(dx - 5.5, dz - 5.5, 11, 11, 2.5);
    ctx.fill();
    ctx.fillStyle = '#1a1206';
    ctx.font = '900 8px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('A', dx, dz + 0.5);

    // Spielerpfeil (Richtung: yaw 0 zeigt nach +z, also nach unten auf der Karte).
    const [mx, my] = toMap(x, z);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 5.5);
    ctx.lineTo(-3.6, -4);
    ctx.lineTo(0, -2);
    ctx.lineTo(3.6, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [x, z, yaw, dealerTarget, target]);

  return (
    <button
      type="button"
      onClick={onToggleDealerTarget}
      aria-label="Karte: Autohändler als Ziel setzen"
      title={dealerTarget ? 'Ziel Autohändler aufheben' : 'Ziel: Autohändler Kurvenwerk'}
      data-testid="vollgas-minimap"
      data-dealer-target={dealerTarget ? 'true' : 'false'}
      className="pointer-events-auto relative block rounded-2xl border border-white/10 shadow-[0_10px_30px_rgba(0,0,0,0.4)] transition-colors hover:border-amber-300/50"
    >
      <canvas ref={canvasRef} width={SIZE} height={SIZE} style={{ width: SIZE, height: SIZE }} className="block" />
      <span className={`absolute -bottom-0.5 left-1/2 -translate-x-1/2 translate-y-full rounded-md px-1.5 py-0.5 text-[8px] font-black uppercase tracking-[0.14em] ${
        dealerTarget ? 'bg-amber-300 text-[#1a1206]' : 'bg-black/60 text-white/60'
      }`}>
        Händler
      </span>
    </button>
  );
}
