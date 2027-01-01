import { useEffect, useRef } from 'react';
import { DEALER, PLAZA, TRACK_PATH, WORKSHOP } from '../sim/track.ts';
import { ALTSTADT_SQUARE, DISTRICTS, HAFEN_WATER } from '../sim/districts.ts';
import { HW_RADIUS, HW_ROADS } from '../sim/highway.ts';
import { LAKE, VILLAGE } from '../game/landscape.ts';
import { FUEL_STATIONS } from '../sim/fuel.ts';
import { CHARGING_STATIONS } from '../sim/electric.ts';
import { WORLD_RADIUS } from '../shared/constants.ts';
import { BERG_BOUNDS, BERG_LOOKOUTS, BERG_ROUTE, BERG_TUNNEL } from '../sim/berg.ts';
import { STUNTPARK_BOUNDS, STUNTPARK_ENTRANCE, STUNTPARK_RAMPS } from '../sim/stuntpark.ts';

interface VollgasMinimapProps {
  x: number;
  z: number;
  yaw: number;
  dealerTarget: boolean;
  target?: { x: number; z: number } | null;
  onToggleDealerTarget: () => void;
}

const SIZE = 124;
// Fester Kartenausschnitt über die ganze Welt (2,30 km × 2,30 km).
const BOUNDS = { minX: -1180, maxX: 1180, minZ: -1180, maxZ: 1180 };
export const MAP_SIZE_KM = (WORLD_RADIUS * 2) / 1000;

function toMap(x: number, z: number): [number, number] {
  const u = (x - BOUNDS.minX) / (BOUNDS.maxX - BOUNDS.minX);
  const v = (z - BOUNDS.minZ) / (BOUNDS.maxZ - BOUNDS.minZ);
  return [5 + u * (SIZE - 10), 5 + v * (SIZE - 10)];
}

/** Kleine Karte: Stadt, Autobahnring, See, Dorf und Umland. Klick setzt den Händler als Ziel. */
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
    ctx.fillStyle = 'rgba(24, 33, 26, 0.96)';
    ctx.beginPath();
    ctx.roundRect(0, 0, SIZE, SIZE, 8);
    ctx.fill();
    ctx.strokeStyle = '#2f3b34';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Autobahnring (zwei Richtungsfahrbahnen) und Zubringer/Rampen.
    const [cx, cy] = toMap(0, 0);
    const ringR = (HW_RADIUS / (BOUNDS.maxX - BOUNDS.minX)) * (SIZE - 10);
    ctx.strokeStyle = '#5d6a60';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#a8ada3';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#4e5a52';
    ctx.lineWidth = 2;
    for (const road of HW_ROADS) {
      ctx.beginPath();
      road.points.forEach((p, i) => {
        const [mx, my] = toMap(p.x, p.z);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.stroke();
    }

    // Waldgürtel außerhalb des Rings andeuten.
    ctx.strokeStyle = 'rgba(63, 92, 56, 0.55)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, (SIZE - 10) * 0.47, 0, Math.PI * 2);
    ctx.stroke();

    // See mit Ufer.
    {
      const [lx, lz] = toMap(LAKE.x, LAKE.z);
      const lr = (LAKE.r / (BOUNDS.maxX - BOUNDS.minX)) * (SIZE - 10);
      ctx.fillStyle = '#c9b998';
      ctx.beginPath();
      ctx.arc(lx, lz, lr + 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#35545c';
      ctx.beginPath();
      ctx.arc(lx, lz, lr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dorf als kleine Häusergruppe.
    {
      const [vx, vz] = toMap(VILLAGE.x, VILLAGE.z);
      ctx.fillStyle = '#d8c9ad';
      for (const [ox, oz] of [[-3, -1], [0, -2], [3, 0], [-2, 2], [2, 2], [0, 1]]) {
        ctx.fillRect(vx + ox - 1, vz + oz - 1, 2.2, 2.2);
      }
      ctx.fillStyle = '#8a5a44';
      for (const [ox, oz] of [[-3, -1], [3, 0], [0, 1]]) ctx.fillRect(vx + ox - 1, vz + oz - 1, 2.2, 1.1);
    }

    // Tankstellen als kleine Symbole.
    for (const st of FUEL_STATIONS) {
      const [sx, sz] = toMap(st.x, st.z);
      ctx.fillStyle = '#2b2a26';
      ctx.beginPath();
      ctx.roundRect(sx - 3.1, sz - 3.1, 6.2, 6.2, 1.4);
      ctx.fill();
      ctx.fillStyle = '#e0a83f';
      ctx.beginPath();
      ctx.roundRect(sx - 2.4, sz - 2.4, 4.8, 4.8, 1);
      ctx.fill();
      ctx.fillStyle = '#2b2015';
      ctx.font = '900 4.6px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('T', sx, sz + 0.3);
    }

    // Ladestationen als kleine grüne Symbole (v1.13).
    for (const st of CHARGING_STATIONS) {
      const [sx, sz] = toMap(st.x, st.z);
      ctx.fillStyle = '#2b2a26';
      ctx.beginPath();
      ctx.roundRect(sx - 3.1, sz - 3.1, 6.2, 6.2, 1.4);
      ctx.fill();
      ctx.fillStyle = '#8fa66c';
      ctx.beginPath();
      ctx.roundRect(sx - 2.4, sz - 2.4, 4.8, 4.8, 1);
      ctx.fill();
      ctx.fillStyle = '#1a211d';
      ctx.font = '900 4.6px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('L', sx, sz + 0.3);
    }

    // Berggebiet im Nordwesten: dunkle Fläche, Gipfelstriche, Passstrasse und Beschriftung BERG.
    {
      const [bx0, bz0] = toMap(BERG_BOUNDS.minX, BERG_BOUNDS.minZ);
      const [bx1, bz1] = toMap(BERG_BOUNDS.maxX, BERG_BOUNDS.maxZ);
      ctx.fillStyle = '#1c261f';
      ctx.beginPath();
      ctx.roundRect(bx0, bz0, bx1 - bx0, bz1 - bz0, 2);
      ctx.fill();
      ctx.strokeStyle = '#3d4a3c';
      ctx.lineWidth = 0.6;
      ctx.stroke();
      // Ein paar Gipfelstriche als Relief.
      ctx.strokeStyle = '#566350';
      ctx.lineWidth = 0.7;
      for (const [tx, tz, tw] of [[-410, -360, 13], [-350, -300, 10], [-500, -340, 9]] as const) {
        const [mx, my] = toMap(tx, tz);
        ctx.beginPath();
        ctx.moveTo(mx - tw, my + 2);
        ctx.lineTo(mx, my - 3.2);
        ctx.lineTo(mx + tw, my + 2);
        ctx.stroke();
      }
      // Passstrasse (golden) und Tunnel (elfenbein).
      ctx.strokeStyle = '#c6a15b';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      BERG_ROUTE.points.forEach((pt, i) => {
        const [mx, my] = toMap(pt.x, pt.z);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.closePath();
      ctx.stroke();
      const [tx0, tz0] = toMap(BERG_TUNNEL.x0, BERG_TUNNEL.z);
      const [tx1, tz1] = toMap(BERG_TUNNEL.x1, BERG_TUNNEL.z);
      ctx.strokeStyle = '#f3efe4';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(tx0, tz0);
      ctx.lineTo(tx1, tz1);
      ctx.stroke();
      for (const l of BERG_LOOKOUTS) {
        const [lx, lz] = toMap(l.x, l.z);
        ctx.fillStyle = '#c6a15b';
        ctx.beginPath();
        ctx.arc(lx, lz, 1.0, 0, Math.PI * 2);
        ctx.fill();
      }
      const [blx, blz] = toMap(-430, -390);
      ctx.fillStyle = '#f3efe4';
      ctx.font = '900 5.6px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BERG', blx, blz);
    }

    // Stuntpark oestlich der Stadt: dunkle Flaeche, Schanzenstriche und Beschriftung STUNT.
    {
      const [sx0, sz0] = toMap(STUNTPARK_BOUNDS.minX, STUNTPARK_BOUNDS.minZ);
      const [sx1, sz1] = toMap(STUNTPARK_BOUNDS.maxX, STUNTPARK_BOUNDS.maxZ);
      ctx.fillStyle = '#26332b';
      ctx.beginPath();
      ctx.roundRect(sx0, sz0, sx1 - sx0, sz1 - sz0, 2);
      ctx.fill();
      ctx.strokeStyle = '#c6a15b';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      const [ex0, ez0] = toMap(STUNTPARK_ENTRANCE.minX, STUNTPARK_ENTRANCE.minZ);
      const [ex1, ez1] = toMap(STUNTPARK_ENTRANCE.maxX, STUNTPARK_ENTRANCE.maxZ);
      ctx.fillStyle = '#2f3b34';
      ctx.fillRect(ex0, ez0, ex1 - ex0, ez1 - ez0);
      ctx.strokeStyle = '#c6a15b';
      ctx.lineWidth = 0.9;
      for (const r of STUNTPARK_RAMPS) {
        if (!r.inPark) continue;
        const [rx0, rz0] = toMap(r.lowX, r.lowZ);
        const [rx1, rz1] = toMap(r.lowX + r.tx * r.length, r.lowZ + r.tz * r.length);
        ctx.beginPath();
        ctx.moveTo(rx0, rz0);
        ctx.lineTo(rx1, rz1);
        ctx.stroke();
      }
      const [slx, slz] = toMap(420, -60);
      ctx.fillStyle = '#f3efe4';
      ctx.font = '900 5.6px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STUNT', slx, slz);
    }

    // Neue Viertel als eigene Fläche mit Farbe und Namen.
    for (const district of DISTRICTS) {
      const [x0, z0] = toMap(district.minX, district.minZ);
      const [x1, z1] = toMap(district.maxX, district.maxZ);
      ctx.fillStyle = '#2f3b34';
      ctx.beginPath();
      ctx.roundRect(x0, z0, x1 - x0, z1 - z0, 2);
      ctx.fill();
      ctx.strokeStyle = district.id === 'hafen' ? '#2f6b4b' : '#c6a15b';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    // Hafenwasser andeuten.
    {
      const [wx0, wz0] = toMap(HAFEN_WATER.minX, 78);
      const [wx1, wz1] = toMap(354, 180);
      ctx.fillStyle = '#101513';
      ctx.fillRect(wx0, wz0, wx1 - wx0, wz1 - wz0);
      const [sx, sz] = toMap(ALTSTADT_SQUARE.x, ALTSTADT_SQUARE.z);
      ctx.fillStyle = '#c6a15b';
      ctx.beginPath();
      ctx.arc(sx, sz, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Stadtrunde als geschlossene Linie.
    ctx.strokeStyle = '#a8ada3';
    ctx.lineWidth = 1.8;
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
    ctx.fillStyle = '#2f3b34';
    ctx.beginPath();
    ctx.arc(px, pz, 2.6, 0, Math.PI * 2);
    ctx.fill();

    // Namen der neuen Gebiete.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f3efe4';
    ctx.font = '900 6.5px Arial, sans-serif';
    ctx.fillText('AUTOBAHN', cx, cy - ringR - 7);
    ctx.fillText('STADT', cx, cy);
    const [lx, lz] = toMap(LAKE.x, LAKE.z);
    ctx.fillStyle = '#cfe0e4';
    ctx.font = '900 6px Arial, sans-serif';
    ctx.fillText('SEE', lx, lz + 10.5);
    const [vx, vz] = toMap(VILLAGE.x, VILLAGE.z);
    ctx.fillStyle = '#f3efe4';
    ctx.fillText('DORF', vx, vz - 8);

    // Ziellinie zum aktiven Ziel.
    if (target) {
      const [tx, tz] = toMap(target.x, target.z);
      const [mx, my] = toMap(x, z);
      ctx.strokeStyle = '#c6a15b';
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
    ctx.fillStyle = '#c6a15b';
    ctx.beginPath();
    ctx.roundRect(dx - 4.5, dz - 4.5, 9, 9, 2);
    ctx.fill();
    ctx.fillStyle = '#101513';
    ctx.font = '900 7px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('A', dx, dz + 0.5);

    // v1.25: Werkstatt-Symbol und Kartenlabel WERKSTATT.
    const [wx, wz] = toMap(WORKSHOP.x, WORKSHOP.z);
    ctx.fillStyle = '#2f6b4b';
    ctx.beginPath();
    ctx.roundRect(wx - 3.8, wz - 3.8, 7.6, 7.6, 1.8);
    ctx.fill();
    ctx.strokeStyle = '#c6a15b';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = '#f3efe4';
    ctx.font = '900 5.4px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('W', wx, wz + 0.3);
    ctx.strokeStyle = '#c6a15b';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(wx + 3.8, wz + 2.0);
    ctx.lineTo(wx + 6.5, wz + 5.2);
    ctx.stroke();
    // Dunkle Plakette hinter dem Label, damit WERKSTATT auch auf der kleinen Karte lesbar bleibt.
    ctx.fillStyle = 'rgba(16, 21, 19, 0.92)';
    ctx.beginPath();
    ctx.roundRect(wx + 5.8, wz + 2.0, 34, 7.6, 1.6);
    ctx.fill();
    ctx.strokeStyle = '#c6a15b';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.fillStyle = '#f3efe4';
    ctx.font = '900 5.2px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('WERKSTATT', wx + 7.4, wz + 5.9);

    // Spielerpfeil (Richtung: yaw 0 zeigt nach +z, also nach unten auf der Karte).
    const [mx, my] = toMap(x, z);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#f3efe4';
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
      aria-label="Karte mit Berg, Stuntpark, Autohändler und Werkstatt: Autohändler als Ziel setzen"
      title={dealerTarget ? 'Ziel Autohändler aufheben' : 'Ziel: Autohändler Kurvenwerk'}
      data-testid="vollgas-minimap"
      data-workshop-label="WERKSTATT"
      data-dealer-target={dealerTarget ? 'true' : 'false'}
      className="pointer-events-auto relative block rounded-lg border border-[#2f3b34] transition-colors hover:border-[#2f6b4b]"
    >
      <span
        data-testid="vollgas-map-size"
        className="absolute -top-1 left-1/2 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-[#101513]/90 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase tracking-wider text-[#c6a15b]"
      >
        {MAP_SIZE_KM.toFixed(2).replace('.', ',')} × {MAP_SIZE_KM.toFixed(2).replace('.', ',')} km
      </span>
      <canvas ref={canvasRef} width={SIZE} height={SIZE} style={{ width: SIZE, height: SIZE }} className="block" />
      <span
        className={`absolute -bottom-0.5 left-1/2 -translate-x-1/2 translate-y-full rounded-md px-1.5 py-0.5 text-[8px] font-black uppercase tracking-[0.14em] ${
          dealerTarget ? 'bg-[#2f6b4b] text-[#f3efe4]' : 'bg-[#101513]/90 text-[#a8ada3]'
        }`}
      >
        Händler
      </span>
    </button>
  );
}
