// Baumstandorte für die 3D-Laufwelt von "Europa-Krone".
// Reine Rechenfunktionen (ohne DOM): rund um Städte, an Küsten und in losen Gruppen,
// immer auf Land und mit mindestens 4 m Abstand zu Städten.

/** v5.7: kleinere, lockerere Bäume (dichte Welt, Städte bleiben sichtbar): Handy 600, PC 900. */
export const BAEUME_MOBIL = 600;
export const BAEUME_PC = 900;

/** Bäume je Stadt im Ring um die Stadt (4,6 bis 9,4 m Abstand). */
export const BAEUME_JE_STADT = 3;
/** Anteil der Bäume, der bevorzugt an der Küste stehen soll. */
export const KUESTEN_ANTEIL = 0.2;

export interface BaumStandort {
  x: number;
  z: number;
  hoehe: number;
  breite: number;
  dreh: number;
}

export interface BaumOptionen {
  anzahl: number;
  staedte: {x: number; z: number}[];
  istLand: (x: number, z: number) => boolean;
  halbBreite: number;
  halbTiefe: number;
  rng: () => number;
}

/** Verteilt die Bäume deterministisch (fester Zufallsgenerator von außen). */
export function verteileBaeume(opt: BaumOptionen): BaumStandort[] {
  const {anzahl, staedte, istLand, halbBreite, halbTiefe, rng} = opt;
  const ziel = Math.max(0, Math.floor(anzahl));
  const baeume: BaumStandort[] = [];

  const naheStadt = (x: number, z: number): boolean => {
    for (const s of staedte) {
      if (Math.hypot(s.x - x, s.z - z) < 2.4) return true;
    }
    return false;
  };
  const platzFrei = (x: number, z: number): boolean => {
    if (Math.abs(x) > halbBreite - 3 || Math.abs(z) > halbTiefe - 3) return false;
    if (!istLand(x, z)) return false;
    return !naheStadt(x, z);
  };
  const setze = (x: number, z: number): void => {
    const hoehe = 0.9 + rng() * 0.6;
    baeume.push({x, z, hoehe, breite: hoehe * (0.95 + rng() * 0.35), dreh: rng() * Math.PI * 2});
  };

  // 1. Rund um Städte: je Stadt bis zu 2 Bäume im Ring.
  for (const stadt of staedte) {
    let gesetzt = 0;
    for (let versuch = 0; versuch < 8 && gesetzt < BAEUME_JE_STADT && baeume.length < ziel; versuch++) {
      const winkel = rng() * Math.PI * 2;
      const radius = 2.8 + rng() * 2.8;
      const x = stadt.x + Math.cos(winkel) * radius;
      const z = stadt.z + Math.sin(winkel) * radius;
      if (!platzFrei(x, z)) continue;
      setze(x, z);
      gesetzt += 1;
    }
  }

  // 2. An der Küste: Landpunkte, bei denen ein Nachbarpunkt (4 m) im Wasser liegt.
  const kuestenZiel = Math.min(Math.floor(ziel * KUESTEN_ANTEIL), Math.max(0, ziel - baeume.length));
  let kuesten = 0;
  for (let versuch = 0; versuch < kuestenZiel * 80 && kuesten < kuestenZiel && baeume.length < ziel; versuch++) {
    const x = (rng() * 2 - 1) * halbBreite * 0.94;
    const z = (rng() * 2 - 1) * halbTiefe * 0.94;
    if (!platzFrei(x, z)) continue;
    const r = 2.5;
    if (istLand(x + r, z) && istLand(x - r, z) && istLand(x, z + r) && istLand(x, z - r)) continue;
    setze(x, z);
    kuesten += 1;
  }

  // 3. Lose Gruppen im Landesinneren.
  const zentren: {x: number; z: number}[] = [];
  for (let schutz = 0; zentren.length < 90 && schutz < 4000; schutz++) {
    const x = (rng() * 2 - 1) * halbBreite * 0.94;
    const z = (rng() * 2 - 1) * halbTiefe * 0.94;
    if (istLand(x, z)) zentren.push({x, z});
  }
  let versuche = 0;
  while (baeume.length < ziel && versuche < ziel * 40 && zentren.length > 0) {
    versuche += 1;
    const zentrum = zentren[Math.floor(rng() * zentren.length)];
    const winkel = rng() * Math.PI * 2;
    const radius = Math.sqrt(rng()) * 10;
    const x = zentrum.x + Math.cos(winkel) * radius;
    const z = zentrum.z + Math.sin(winkel) * radius;
    if (!platzFrei(x, z)) continue;
    setze(x, z);
  }

  // 4. Rest frei auf Land verteilen (kleine Inseln, Ecken).
  versuche = 0;
  while (baeume.length < ziel && versuche < ziel * 60) {
    versuche += 1;
    const x = (rng() * 2 - 1) * halbBreite * 0.94;
    const z = (rng() * 2 - 1) * halbTiefe * 0.94;
    if (!platzFrei(x, z)) continue;
    setze(x, z);
  }

  return baeume;
}
