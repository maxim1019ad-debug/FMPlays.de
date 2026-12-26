// Landfarben auf der Karte nach Besitz (v5.16): reine Rechenfunktionen ohne DOM und Three.js.
// Erobertes Land nimmt die Farbe des Eroberers an und wird als erobert markiert
// (sichtbares Muster und heller Rand auf dem Brett). Ohne Besitzer bleibt die Kartenfarbe.
import {landPaletteFarbe, normalisiereLandId, pruefeFarbe} from './welt';
import {getLandNeighbors} from '../data/adjacency';

export interface LandStadtBesitz {
  /** Urspruengliches Land der Stadt (Karten-ID, z. B. "FR"). */
  countryId: string;
  /** Aktueller Besitzer (Nationen-ID, z. B. "DE"). */
  ownerId: string;
  /** Ist die Stadt die urspruengliche Hauptstadt des Landes? */
  istHauptstadt?: boolean;
}

export interface LandBesitz {
  id: string;
  /** Aktueller Besitzer oder null (keine Stadt / kein Spielstand). */
  besitzer: string | null;
  /** Anzeigefarbe auf dem Brett (#rrggbb), leicht aufgehellt. */
  farbe: string;
  /** true = gehoert nicht mehr dem urspruenglichen Land (Erobererfarbe mit Rand/Muster). */
  erobert: boolean;
}

/** Hellt eine Farbe leicht auf (Farbton bleibt), damit die Karte freundlich und lesbar bleibt. */
export function kartenFarbe(farbe: string, anteil = 0.16): string {
  const hex = pruefeFarbe(farbe, '#2f7bd6');
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const m = (c: number): number => Math.round(c + (255 - c) * anteil);
  return '#' + [m(r), m(g), m(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/**
 * Besitzer und Anzeigefarbe je Land:
 * - Massgeblich ist die urspruengliche Hauptstadt des Landes (ihr Besitzer faerbt das Land).
 * - Ohne Hauptstadt entscheidet die Mehrheit der Staedte (Gleichstand: alphabetisch).
 * - Gehoert das Land einem anderen Land, ist es erobert (Farbe des Eroberers, Muster an).
 * - Ohne Spielstand oder ohne Farbe bleibt die Kartenfarbe (landPaletteFarbe).
 */
export function besitzFuerLaender(
  landIds: readonly string[],
  staedte: readonly LandStadtBesitz[],
  nationColors: Readonly<Record<string, string>>,
): Record<string, LandBesitz> {
  const proLand = new Map<string, LandStadtBesitz[]>();
  for (const stadt of staedte) {
    const id = normalisiereLandId(stadt.countryId);
    if (!id) continue;
    const liste = proLand.get(id);
    if (liste) liste.push(stadt);
    else proLand.set(id, [stadt]);
  }
  const aus: Record<string, LandBesitz> = {};
  for (const rohId of landIds) {
    const id = normalisiereLandId(rohId);
    const original = landPaletteFarbe(id);
    const liste = proLand.get(id) ?? [];
    if (liste.length === 0) {
      aus[id] = {id, besitzer: null, farbe: original, erobert: false};
      continue;
    }
    const hauptstadt = liste.find((s) => s.istHauptstadt);
    let besitzer: string;
    if (hauptstadt) {
      besitzer = hauptstadt.ownerId;
    } else {
      const zaehler = new Map<string, number>();
      for (const s of liste) zaehler.set(s.ownerId, (zaehler.get(s.ownerId) ?? 0) + 1);
      besitzer = [...zaehler.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    }
    const besitzerId = normalisiereLandId(besitzer);
    const nationFarbe = nationColors[besitzer] ?? nationColors[besitzerId] ?? nationColors[besitzerId.toLowerCase()] ?? null;
    if (!nationFarbe) {
      aus[id] = {id, besitzer: besitzerId || null, farbe: original, erobert: false};
      continue;
    }
    aus[id] = {id, besitzer: besitzerId, farbe: kartenFarbe(nationFarbe), erobert: besitzerId !== id};
  }
  return aus;
}

/**
 * v7.5: Laender, die ein gleichfarbiges Nachbarland haben (gleicher Besitzer).
 * Fuer sie zeichnet das Brett eine helle, gestrichelte Trennlinie, damit die Grenze
 * zwischen gleichfarbigen Gebieten klar sichtbar bleibt.
 */
export function gleichfarbigeNachbarn(
  besitz: Readonly<Record<string, {besitzer?: string | null}>>,
): string[] {
  const treffer = new Set<string>();
  const ids = Object.keys(besitz);
  for (const id of ids) {
    const eigen = besitz[id]?.besitzer;
    if (!eigen) continue;
    for (const nachbar of getLandNeighbors(id.toLowerCase())) {
      const nachbarId = nachbar.toUpperCase();
      const anderer = besitz[nachbarId] ?? besitz[nachbar];
      if (anderer && anderer.besitzer === eigen) {
        treffer.add(id);
        treffer.add(nachbarId);
      }
    }
  }
  return [...treffer].sort();
}
