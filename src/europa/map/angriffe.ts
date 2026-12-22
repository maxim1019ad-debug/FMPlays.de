// Angriffslinien für die 2D-Karte von "Europa-Krone".
// Reine Rechenfunktionen (ohne DOM): Für jede laufende Belagerung eine Linie von der
// nächstgelegenen Stadt des Angreifers zum belagerten Ziel, plus Pfeilspitze.
import {lonLatToWorld, type MapView, type Point} from '../lib/geo';

export interface LinienStadt {
  id: string;
  lon: number;
  lat: number;
  /** Aktueller Besitzer (Nation = Land-Id). */
  ownerId: string;
}

export interface LinienBelagerung {
  id: string;
  cityId: string;
  attackerId: string;
  defenderId: string;
}

export interface AngriffsLinie {
  /** Id der Belagerung. */
  id: string;
  /** Belagerte Stadt. */
  stadtId: string;
  /** Startpunkt (Weltkoordinaten): Stadt des Angreifers. */
  von: Point;
  /** Zielpunkt (Weltkoordinaten): belagerte Stadt. */
  nach: Point;
  /** Startstadt des Angreifers. */
  vonStadtId: string;
  angreiferFarbe: string;
  verteidigerFarbe: string;
}

const STANDARD_ANGREIFER = '#ff6b6b';
const STANDARD_VERTEIDIGER = '#7dd3fc';

/**
 * Baut für jede laufende Belagerung eine Linie. Start ist die nächstgelegene Stadt
 * des Angreifers (nicht das Ziel selbst). Ohne eigene Stadt des Angreifers oder ohne
 * Zielstadt wird keine Linie gezeichnet.
 */
export function baueAngriffsLinien(
  belagerungen: readonly LinienBelagerung[],
  staedte: Readonly<Record<string, LinienStadt>>,
  mapView: MapView,
  farben: Readonly<Record<string, string>>,
): AngriffsLinie[] {
  const linien: AngriffsLinie[] = [];
  if (belagerungen.length === 0) return linien;
  const orte = Object.values(staedte).map((stadt) => ({
    stadt,
    punkt: lonLatToWorld(stadt.lon, stadt.lat, mapView),
  }));
  for (const belagerung of belagerungen) {
    const ziel = orte.find((ort) => ort.stadt.id === belagerung.cityId);
    if (!ziel) continue;
    let start: (typeof orte)[number] | null = null;
    let besteDistanz = Infinity;
    for (const ort of orte) {
      if (ort.stadt.ownerId !== belagerung.attackerId) continue;
      if (ort.stadt.id === belagerung.cityId) continue;
      const dx = ort.punkt[0] - ziel.punkt[0];
      const dy = ort.punkt[1] - ziel.punkt[1];
      const distanz = dx * dx + dy * dy;
      if (distanz < besteDistanz) {
        besteDistanz = distanz;
        start = ort;
      }
    }
    if (!start) continue;
    linien.push({
      id: belagerung.id,
      stadtId: belagerung.cityId,
      vonStadtId: start.stadt.id,
      von: start.punkt,
      nach: ziel.punkt,
      angreiferFarbe: farben[belagerung.attackerId] ?? STANDARD_ANGREIFER,
      verteidigerFarbe: farben[belagerung.defenderId] ?? STANDARD_VERTEIDIGER,
    });
  }
  return linien;
}

export interface LinienPunkte {
  /** Linienanfang (Welt- oder Bildschirmpunkte, je nach Eingabe). */
  start: Point;
  /** Ende der gestrichelten Linie, kurz vor der Pfeilspitze. */
  linienEnde: Point;
  /** Drei Punkte der Pfeilspitze: Spitze zuerst, dann die beiden Flügel. */
  spitze: [Point, Point, Point];
}

/**
 * Kürzt die Strecke an beiden Enden (damit die Linie nicht im Stadtpunkt steckt)
 * und setzt eine kleine Pfeilspitze an das Ziel. null, wenn die Strecke zu kurz ist.
 */
export function linienPunkte(
  von: Point,
  nach: Point,
  startAbstand = 0,
  zielAbstand = 0,
  pfeilLaenge = 12,
  pfeilBreite = 9,
): LinienPunkte | null {
  const dx = nach[0] - von[0];
  const dy = nach[1] - von[1];
  const laenge = Math.hypot(dx, dy);
  if (laenge < 1e-6) return null;
  if (laenge < startAbstand + zielAbstand + pfeilLaenge + 1) return null;
  const ux = dx / laenge;
  const uy = dy / laenge;
  const start: Point = [von[0] + ux * startAbstand, von[1] + uy * startAbstand];
  const spitzePunkt: Point = [nach[0] - ux * zielAbstand, nach[1] - uy * zielAbstand];
  const basis: Point = [spitzePunkt[0] - ux * pfeilLaenge, spitzePunkt[1] - uy * pfeilLaenge];
  const halb = pfeilBreite / 2;
  const links: Point = [basis[0] - uy * halb, basis[1] + ux * halb];
  const rechts: Point = [basis[0] + uy * halb, basis[1] - ux * halb];
  // Die Linie endet in der Mitte der Pfeilbasis, damit keine Lücke entsteht.
  const linienEnde: Point = [basis[0] + ux * 1.5, basis[1] + uy * 1.5];
  return {start, linienEnde, spitze: [spitzePunkt, links, rechts]};
}
