/**
 * Karten-Daten der U-Bahn (ohne Three/DOM): Linienverläufe (gesampelt) und Stationen
 * für Minimap, große Karte, Pause-Karte und Handy-Karte.
 */
import { TRAIN_LINES, routePoint, stationPlatformPoint, type TrainLineId } from './trainRoute';

export interface TrainMapStation {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Bahnsteigposition (für Startpunkt/Marker). */
  platformX: number;
  platformZ: number;
  lineId: TrainLineId;
}

export interface TrainMapLine {
  id: TrainLineId;
  name: string;
  color: string;
  points: readonly { x: number; z: number }[];
  stations: readonly TrainMapStation[];
}

const LINE_SAMPLES = 240;

export const TRAIN_MAP_LINES: readonly TrainMapLine[] = TRAIN_LINES.map((line) => {
  const points: { x: number; z: number }[] = [];
  for (let i = 0; i <= LINE_SAMPLES; i += 1) {
    const p = routePoint(line.route, (i / LINE_SAMPLES) * line.route.length);
    points.push({ x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 });
  }
  return {
    id: line.id,
    name: line.name,
    color: line.color,
    points,
    stations: line.route.stations.map((st) => {
      const platform = stationPlatformPoint(line.id, st);
      return {
        id: `${line.id}-${st.id}`,
        name: st.name,
        x: st.x,
        z: st.z,
        platformX: platform.x,
        platformZ: platform.z,
        lineId: line.id,
      };
    }),
  };
});

export const TRAIN_MAP_STATIONS: readonly TrainMapStation[] = TRAIN_MAP_LINES.flatMap((line) => line.stations);
