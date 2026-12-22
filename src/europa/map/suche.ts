// Stadtsuche für die 2D-Karte von "Europa-Krone".
// Reine Rechenfunktionen (ohne DOM): Umlaute, Akzente und Aussprache-Schreibweisen
// (Malmö / Malmo / Malmoe, München / Muenchen) sollen denselben Treffer liefern.

export interface SuchStadt {
  id: string;
  name: string;
  country: string;
  pop: number;
  capital?: boolean;
}

export interface SuchTreffer<T extends SuchStadt = SuchStadt> {
  stadt: T;
  /** 0 = Name beginnt mit der Suche, 1 = Wort beginnt damit, 2 = Name enthält es, 3 = Land passt. */
  rang: number;
}

/**
 * Vereinheitlicht Text für die Suche: Kleinbuchstaben, Akzente weg (ö -> o),
 * ß -> ss, Sonderbuchstaben (ø, æ, œ, ł, đ) ausgeschrieben und ae/oe/ue zu a/o/u.
 * Unsichtbare Zeichen (z. B. Steuerzeichen in Kartennamen) fallen weg.
 */
export function normalisiereSuche(text: string): string {
  let s = String(text ?? '').toLowerCase();
  s = s.replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '');
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe');
  s = s.replace(/ł/g, 'l').replace(/đ/g, 'd');
  s = s.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
  s = s.replace(/[^a-z0-9]+/g, ' ').trim();
  return s;
}

function rangFuer(name: string, land: string, suche: string): number | null {
  if (name === suche) return 0;
  if (name.startsWith(suche)) return 0;
  if (name.split(' ').some((wort) => wort.startsWith(suche))) return 1;
  if (name.includes(suche)) return 2;
  if (land.length > 0 && land.startsWith(suche)) return 3;
  if (land.includes(suche)) return 3;
  return null;
}

/** Passende Städte zur Eingabe, beste Treffer zuerst (Name vor Land, große Städte vor kleinen). */
export function sucheStaedte<T extends SuchStadt>(
  staedte: readonly T[],
  eingabe: string,
  landNamen: Readonly<Record<string, string>> = {},
  hoechstens = 6,
): T[] {
  const suche = normalisiereSuche(eingabe);
  if (suche.length === 0 || hoechstens <= 0) return [];
  const treffer: SuchTreffer<T>[] = [];
  for (const stadt of staedte) {
    const name = normalisiereSuche(stadt.name);
    const land = normalisiereSuche(landNamen[stadt.country] ?? '');
    const rang = rangFuer(name, land, suche);
    if (rang === null) continue;
    treffer.push({stadt, rang});
  }
  treffer.sort(
    (a, b) =>
      a.rang - b.rang ||
      Number(Boolean(b.stadt.capital)) - Number(Boolean(a.stadt.capital)) ||
      (b.stadt.pop ?? 0) - (a.stadt.pop ?? 0) ||
      a.stadt.name.localeCompare(b.stadt.name),
  );
  return treffer.slice(0, hoechstens).map((t) => t.stadt);
}
