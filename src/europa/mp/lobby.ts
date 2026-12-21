// Kleine Lobby-Helfer fuer "Europa-Krone" (ohne UI):
// Raum ueber den Code suchen, Raumstatus setzen, Spielerliste fuer die Anzeige bauen.

import { netzFehlerAusDb } from '../net/roomClient.ts';
import { raumcodeNormalisieren } from '../net/raumcode.ts';
import type {
  EuropaSupabaseClient,
  RaumStatus,
  Spieler,
} from '../net/types.ts';
import type { SpielerInfo } from './typen.ts';

export interface LobbyRaumInfo {
  id: string;
  code: string;
  hostSpielerId: string | null;
  status: RaumStatus;
  spielerzahl: number;
}

/** Sucht einen Raum nur ueber den Code (Vorschau vor dem Beitritt). */
export async function lobbyRaumFinden(
  client: EuropaSupabaseClient,
  code: string,
): Promise<LobbyRaumInfo | null> {
  const sauber = raumcodeNormalisieren(code);
  if (!sauber) return null;
  const antwort = await client.rpc('europa_raum_finden', { p_code: sauber });
  if (antwort.error) throw netzFehlerAusDb(antwort.error);
  const roh = antwort.data;
  const zeile = Array.isArray(roh) ? roh[0] : roh;
  if (!zeile || typeof zeile !== 'object') return null;
  const z = zeile as Record<string, unknown>;
  if (!z.id || !z.code) return null;
  const status: RaumStatus = z.status === 'laeuft' || z.status === 'beendet' ? z.status : 'wartend';
  return {
    id: String(z.id),
    code: String(z.code),
    hostSpielerId: (z.host_spieler_id as string | null | undefined) ?? null,
    status,
    spielerzahl: Number(z.spielerzahl ?? 0),
  };
}

/** Setzt den Raumstatus (nur Host; die Datenbank prueft das zusaetzlich). */
export async function lobbyStatusSetzen(
  client: EuropaSupabaseClient,
  raumId: string,
  status: RaumStatus,
): Promise<void> {
  const antwort = await client
    .from('europa_rooms')
    .update({ status, aktualisiert_am: new Date().toISOString() })
    .eq('id', raumId);
  if (antwort.error) throw netzFehlerAusDb(antwort.error);
}

/** Baut die Anzeige-Liste der Menschen im Raum. */
export function spielerInfosBauen(
  liste: readonly Spieler[],
  ichId: string | null,
  hostId: string | null,
): SpielerInfo[] {
  return liste.map((p) => ({
    id: p.id,
    name: p.name,
    landId: p.landId,
    istKi: p.istKi,
    verbunden: p.verbunden,
    istHost: hostId !== null && p.id === hostId,
    istIch: ichId !== null && p.id === ichId,
  }));
}
