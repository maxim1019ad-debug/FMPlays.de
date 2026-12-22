// Schiffe auf dem Meer zwischen Küstenstädten für die 3D-Welt von "Europa-Krone".
// Reine Rechenfunktionen: Routen finden und Position auf der Route berechnen.

export interface Schiffsroute {
  von: {x: number; z: number};
  nach: {x: number; z: number};
  laenge: number;
  /** Meter pro Sekunde. */
  tempo: number;
  /** Startversatz (0 bis 2) für gleichmäßige Verteilung. */
  phase: number;
}

export interface SchiffPunkt {
  x: number;
  z: number;
  yaw: number;
}

function istKuestenstadt(p: {x: number; z: number}, istLand: (x: number, z: number) => boolean): boolean {
  for (let i = 0; i < 8; i++) {
    const w = (i / 8) * Math.PI * 2;
    if (!istLand(p.x + Math.cos(w) * 4.5, p.z + Math.sin(w) * 4.5)) return true;
  }
  return false;
}

/** Liegt der Großteil der Strecke auf dem Wasser? */
function streckeAufSee(
  a: {x: number; z: number},
  b: {x: number; z: number},
  istLand: (x: number, z: number) => boolean,
): boolean {
  let see = 0;
  const proben = 9;
  for (let i = 1; i < proben; i++) {
    const t = i / proben;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    if (!istLand(x, z)) see += 1;
    else if (istLand(x + 2, z) && istLand(x - 2, z) && istLand(x, z + 2) && istLand(x, z - 2)) return false;
  }
  return see >= proben - 4;
}

export interface SchiffOptionen {
  staedte: readonly {x: number; z: number; einwohner?: number}[];
  istLand: (x: number, z: number) => boolean;
  maxAnzahl?: number;
  rng: () => number;
}

/** Sucht Seerouten zwischen Küstenstädten (nur Wasser, mittlere bis weite Entfernung). */
export function findeSchiffsrouten(opt: SchiffOptionen): Schiffsroute[] {
  const {staedte, istLand, rng} = opt;
  const maxAnzahl = Math.max(0, opt.maxAnzahl ?? 18);
  if (maxAnzahl === 0) return [];
  const kuesten = staedte
    .filter((s) => istKuestenstadt(s, istLand))
    .slice()
    .sort((a, b) => (b.einwohner ?? 0) - (a.einwohner ?? 0))
    .slice(0, 80);
  const nutzung = new Map<number, number>();
  const routen: Schiffsroute[] = [];
  for (let i = 0; i < kuesten.length && routen.length < maxAnzahl; i++) {
    if ((nutzung.get(i) ?? 0) >= 2) continue;
    const a = kuesten[i];
    // Nächste passende Küstenstadt suchen (nicht immer dieselbe), etwas Zufall beim Start.
    const kandidaten: {index: number; d: number}[] = [];
    for (let j = i + 1; j < kuesten.length; j++) {
      if ((nutzung.get(j) ?? 0) >= 2) continue;
      const b = kuesten[j];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d < 18 || d > 190) continue;
      if (!streckeAufSee(a, b, istLand)) continue;
      kandidaten.push({index: j, d});
    }
    if (kandidaten.length === 0) continue;
    kandidaten.sort((x, y) => x.d - y.d);
    const wahl = kandidaten[Math.min(kandidaten.length - 1, Math.floor(rng() * Math.min(3, kandidaten.length)))];
    const b = kuesten[wahl.index];
    const laenge = Math.hypot(b.x - a.x, b.z - a.z);
    routen.push({
      von: {x: a.x, z: a.z},
      nach: {x: b.x, z: b.z},
      laenge,
      tempo: 1.0 + rng() * 1.3,
      phase: rng() * 2,
    });
    nutzung.set(i, (nutzung.get(i) ?? 0) + 1);
    nutzung.set(wahl.index, (nutzung.get(wahl.index) ?? 0) + 1);
  }
  return routen;
}

/** Position eines Schiffes auf seiner Route (Hin- und Rückweg, stetig). */
export function schiffPosition(route: Schiffsroute, zeit: number): SchiffPunkt {
  const dx = route.nach.x - route.von.x;
  const dz = route.nach.z - route.von.z;
  const laenge = Math.max(0.001, route.laenge);
  const roh = (zeit * route.tempo) / laenge + route.phase;
  const zyklus = ((roh % 2) + 2) % 2;
  const hin = zyklus <= 1;
  const s = hin ? zyklus : 2 - zyklus;
  return {
    x: route.von.x + dx * s,
    z: route.von.z + dz * s,
    yaw: Math.atan2(hin ? dx : -dx, hin ? dz : -dz),
  };
}
