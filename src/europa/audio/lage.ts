// Europa-Krone – reine Ton-Lage: welches Musikstueck laeuft und wie klingt Krieg.
// Ohne DOM und ohne Web Audio, damit die Zuordnung testbar ist.
import type {GameState} from '../core/types';

/** Musikstueck: Karte/Planen ruhig, Laufen/3D treibender, Sieg/Niederlage kurz. */
export type MusikStueck = 'karte' | 'lauf' | 'sieg' | 'niederlage';
/** Hintergrundstuecke (laufen in Schleife). */
export type HintergrundStueck = 'karte' | 'lauf';
export type MusikLage = 'frieden' | 'krieg';
export type SpielModus = 'start' | 'select' | 'view' | 'game';

/** Im Krieg: etwas schneller (Faktor auf das Tempo) und tiefer (Faktor auf die Tonhoehe). */
export const KRIEG_TEMPO_FAKTOR = 1.15;
export const KRIEG_TONHOEHE_FAKTOR = 0.88;

/**
 * Krieg, wenn das Spieler-Land mit irgendeinem anderen Land im Krieg ist.
 * Ohne Spielstand oder ohne Spieler-Land gilt Frieden.
 */
export function kriegsLage(state: GameState | null, humanNationId: string | null): boolean {
  if (!state || !humanNationId) return false;
  for (const relation of Object.values(state.relations ?? {})) {
    if (relation.status !== 'war') continue;
    if (relation.a === humanNationId || relation.b === humanNationId) return true;
  }
  return false;
}

/** Karte/Planen (auch Start und Ansicht) ruhig, Laufen/3D treibender. */
export function musikStueckFuer(_modus: SpielModus, walkMode: boolean): HintergrundStueck {
  return walkMode ? 'lauf' : 'karte';
}

/** Lage aus der Kriegspruefung. */
export function musikLage(krieg: boolean): MusikLage {
  return krieg ? 'krieg' : 'frieden';
}

/** Tempo-Faktor gegenueber dem Ruhetempo des Stuecks. */
export function tempoFaktor(lage: MusikLage): number {
  return lage === 'krieg' ? KRIEG_TEMPO_FAKTOR : 1;
}

/** Tonhoehe-Faktor gegenueber der Ruhelage (tiefer im Krieg). */
export function tonhoeheFaktor(lage: MusikLage): number {
  return lage === 'krieg' ? KRIEG_TONHOEHE_FAKTOR : 1;
}

/** Wirksames Tempo (Schlaege pro Minute) fuer Stueck und Lage. */
export function wirksamesTempo(stueck: HintergrundStueck, basisBpm: number, lage: MusikLage): number {
  // Nur Hintergrundstuecke laufen in Schleife; der Parameter bleibt fuer Tests lesbar.
  void stueck;
  return basisBpm * tempoFaktor(lage);
}
