// Europa-Krone – ordnet Spielbefehle und Spielereignisse einem Ton zu (ohne DOM).
import type {Command, GameEvent} from '../core/types';
import type {TonArt} from './toene';

/** Ton fuer einen erfolgreich ausgefuehrten Spielerbefehl (null = nur der Knopf-Klick). */
export function tonFuerBefehl(command: Command): TonArt | null {
  switch (command.type) {
    case 'moveUnits':
      return 'truppen';
    case 'attackCity':
      return 'angriff';
    case 'declareWar':
      return 'krieg';
    case 'upgradeCity':
    case 'upgradeDefense':
      return 'kauf';
    case 'offerAlliance':
    case 'offerPeace':
      return 'frieden';
    case 'offerTrade':
      return 'angebot';
    case 'respondAlliance':
    case 'respondPeace':
    case 'respondTrade':
      return command.accept ? 'frieden' : null;
    default:
      return null;
  }
}

/** Ton fuer ein einzelnes Ereignis aus dem Spielstand, gesehen aus Sicht des Spielers. */
export function tonFuerEreignis(event: GameEvent, humanNationId: string | null): TonArt | null {
  if (!humanNationId) return null;
  const beteiligt = event.actorId === humanNationId || event.targetId === humanNationId;
  // v7.9: Eingehende Angebote (Buendnis, Frieden, Handelsabkommen) klingen mit zwei Toenen.
  if (beteiligt && event.actorId !== humanNationId && event.targetId === humanNationId && /bietet .+ an/i.test(event.text)) {
    return 'angebot';
  }
  switch (event.type) {
    case 'war':
      return beteiligt ? 'krieg' : null;
    case 'alliance':
      return beteiligt && event.text.includes('schließen ein Bündnis') ? 'frieden' : null;
    // Friedens- und Buendnisannahmen klingen; Angebote oben als "angebot", Ablehnungen bleiben still.
    case 'peace':
      return beteiligt && event.text.includes('schließen Frieden') ? 'frieden' : null;
    case 'economy':
      if (!beteiligt) return null;
      if (event.text.includes('schließen ein Handelsabkommen')) return 'frieden';
      return null;
    case 'research':
      // Start ("startet die Forschung") bleibt still, fertig ("hat ... erforscht.") klingt.
      return event.actorId === humanNationId && event.text.endsWith(' erforscht.') ? 'forschung' : null;
    case 'build':
      if (event.actorId !== humanNationId) return null;
      // Fertige Rekrutierung, Ausbau oder Verteidigung klingen; ein neuer Auftrag nicht.
      return event.text.endsWith(' fertig.') || event.text.endsWith(' aus.') || event.text.includes('verstärkt die Verteidigung')
        ? 'baustelle'
        : null;
    case 'movement':
      if (event.actorId !== humanNationId) return null;
      return event.text.includes(' greift ') || event.text.includes('greift ') ? 'angriff' : 'truppen';
    case 'combat':
      return beteiligt && event.text.includes('beginnt die Schlacht') ? 'angriff' : null;
    // Eroberung: Glocke fuer den Eroberer, Verlust-Ton fuer den Verteidiger (v4.3); Annexion klingt nach Frieden.
    case 'capture':
      if (event.actorId === humanNationId) return 'glocke';
      return event.targetId === humanNationId ? 'verlust' : null;
    case 'annex':
      return beteiligt ? 'frieden' : null;
    default:
      return null;
  }
}

/** Schritt eines Gefechts (v4.3): Angriff, Treffer, Eroberung, Verlust. */
export type GefechtTon = 'angriff' | 'treffer' | 'eroberung' | 'verlust';

/** Welcher vorhandene Ton klingt zu welchem Gefechtsschritt? (Eroberung = Glocke.) */
export const GEFECHTS_TON: Record<GefechtTon, TonArt> = {
  angriff: 'angriff',
  treffer: 'treffer',
  eroberung: 'glocke',
  verlust: 'verlust',
};

/**
 * Alle Ereignisse, die nach dem gemerkten letzten Ereignis dazugekommen sind.
 * Funktioniert auch dann, wenn die Ereignisliste voll ist und alte Eintraege vorne herausfallen.
 */
export function neueEreignisseSeit(events: readonly GameEvent[], letztesVorher: GameEvent | undefined): GameEvent[] {
  if (!letztesVorher) return [...events];
  let index = -1;
  for (let i = events.length - 1; i >= 0; i -= 1) {
    if (events[i] === letztesVorher) {
      index = i;
      break;
    }
  }
  return index >= 0 ? events.slice(index + 1) : [];
}

/**
 * Toene fuer eine Gruppe neuer Ereignisse (z. B. aus einem Tagesschritt).
 * Gleiche Toene werden zusammengefasst, damit mehrere Ereignisse nicht doppelt klingen.
 */
export function tonFuerEreignisse(events: readonly GameEvent[], humanNationId: string | null): TonArt[] {
  const result: TonArt[] = [];
  // Annexion: Die letzte Eroberung und die Annexion derselben Nation ergeben nur einen Ton (Frieden).
  const annexPaare = new Set<string>();
  for (const event of events) {
    if (event.type === 'annex') annexPaare.add(`${event.actorId ?? ''}|${event.targetId ?? ''}`);
  }
  for (const event of events) {
    if (event.type === 'capture' && annexPaare.has(`${event.actorId ?? ''}|${event.targetId ?? ''}`)) continue;
    const ton = tonFuerEreignis(event, humanNationId);
    if (ton && !result.includes(ton)) result.push(ton);
  }
  return result;
}
