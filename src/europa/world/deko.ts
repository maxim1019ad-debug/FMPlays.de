// Deko der 3D-Welt von "Europa-Krone" (v4.0): kleine Häuser auf dem Land (nicht im Wasser,
// nicht in Städten) und weiche dunkle Schattenkreise. Reine Rechenfunktionen (ohne DOM).

/** Anzahl der Deko-Häuser: Handy 220, PC 360 (Spec 150 bis 400). */
export const DEKO_HAEUSER_MOBIL = 220;
export const DEKO_HAEUSER_PC = 360;
/** Mindestabstand zu einer Stadt (Meter, zusätzlich zum Stadtradius). */
export const HAUS_ABSTAND_STADT = 7;

export interface DecoHausStandort {
  x: number;
  z: number;
  /** Drehung um die Hochachse (Bogenmaß). */
  yaw: number;
  w: number;
  h: number;
  d: number;
  /** Farbe des Körpers und des Dachs. */
  farbe: string;
  dachFarbe: string;
}

export interface DecoHausOptionen {
  anzahl: number;
  /** Städte mit Radius (Meter), in deren Nähe keine Häuser stehen. */
  staedte: readonly {x: number; z: number; r: number}[];
  istLand: (x: number, z: number) => boolean;
  halbBreite: number;
  halbTiefe: number;
  rng: () => number;
}

const KOERPER_FARBEN = ['#e9e2d4', '#dcd3c0', '#efe9de', '#d9dde2', '#e4d6c2'];
const DACH_FARBEN = ['#8a4a3a', '#7a4233', '#964f3b', '#4a5563', '#5a6472'];

/**
 * Verteilt Deko-Häuser auf dem Land: bevorzugt an der Küste und in losen Gruppen,
 * mit Mindestabstand zu Städten und nie im Wasser.
 */
export function verteileDecoHaeuser(opt: DecoHausOptionen): DecoHausStandort[] {
  const {anzahl, staedte, istLand, halbBreite, halbTiefe, rng} = opt;
  const ziel = Math.max(0, Math.floor(anzahl));
  const haeuser: DecoHausStandort[] = [];
  const platzFrei = (x: number, z: number): boolean => {
    if (Math.abs(x) > halbBreite - 4 || Math.abs(z) > halbTiefe - 4) return false;
    if (!istLand(x, z)) return false;
    for (const s of staedte) {
      if (Math.hypot(s.x - x, s.z - z) < s.r + HAUS_ABSTAND_STADT) return false;
    }
    // Nicht zu dicht an einem schon gesetzten Haus (mindestens 3 m).
    for (let i = haeuser.length - 1; i >= 0 && i >= haeuser.length - 60; i--) {
      const h = haeuser[i];
      if (Math.hypot(h.x - x, h.z - z) < 3) return false;
    }
    return true;
  };
  const setze = (x: number, z: number): void => {
    const b = 0.9 + rng() * 0.7;
    const d = 0.9 + rng() * 0.6;
    haeuser.push({
      x,
      z,
      yaw: rng() * Math.PI * 2,
      w: b,
      h: 0.8 + rng() * 0.7,
      d,
      farbe: KOERPER_FARBEN[Math.floor(rng() * KOERPER_FARBEN.length)],
      dachFarbe: DACH_FARBEN[Math.floor(rng() * DACH_FARBEN.length)],
    });
  };

  // 1. An der Küste (jedes dritte Haus).
  const kuestenZiel = Math.floor(ziel * 0.35);
  let kuesten = 0;
  for (let versuch = 0; versuch < kuestenZiel * 90 && kuesten < kuestenZiel && haeuser.length < ziel; versuch++) {
    const x = (rng() * 2 - 1) * halbBreite * 0.94;
    const z = (rng() * 2 - 1) * halbTiefe * 0.94;
    if (!platzFrei(x, z)) continue;
    const r = 3.5;
    if (istLand(x + r, z) && istLand(x - r, z) && istLand(x, z + r) && istLand(x, z - r)) continue;
    setze(x, z);
    kuesten += 1;
  }

  // 2. Lose Gruppen im Landesinneren.
  const zentren: {x: number; z: number}[] = [];
  for (let schutz = 0; zentren.length < 70 && schutz < 4000; schutz++) {
    const x = (rng() * 2 - 1) * halbBreite * 0.94;
    const z = (rng() * 2 - 1) * halbTiefe * 0.94;
    if (istLand(x, z)) zentren.push({x, z});
  }
  let versuche = 0;
  while (haeuser.length < ziel && versuche < ziel * 50 && zentren.length > 0) {
    versuche += 1;
    const zentrum = zentren[Math.floor(rng() * zentren.length)];
    const winkel = rng() * Math.PI * 2;
    const radius = Math.sqrt(rng()) * 16;
    const x = zentrum.x + Math.cos(winkel) * radius;
    const z = zentrum.z + Math.sin(winkel) * radius;
    if (!platzFrei(x, z)) continue;
    setze(x, z);
  }

  // 3. Rest frei auf dem Land verteilen.
  versuche = 0;
  while (haeuser.length < ziel && versuche < ziel * 70) {
    versuche += 1;
    const x = (rng() * 2 - 1) * halbBreite * 0.94;
    const z = (rng() * 2 - 1) * halbTiefe * 0.94;
    if (!platzFrei(x, z)) continue;
    setze(x, z);
  }

  return haeuser;
}

/** Anzahl der Schattenkreise für Bäume und Häuser (ein Zeichenaufruf). */
export function schattenAnzahl(baeume: number, haeuser: number): number {
  return Math.max(0, Math.floor(baeume)) + Math.max(0, Math.floor(haeuser));
}
