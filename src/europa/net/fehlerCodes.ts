// Fehlercodes des Mehrspieler-Netzes (eigene Datei, damit types.ts und
// roomClient.ts sich nicht gegenseitig importieren muessen).

export type FehlerCode =
  | 'CODE_UNGUELTIG'
  | 'CODE_BELEGT'
  | 'RAUM_NICHT_GEFUNDEN'
  | 'RAUM_VOLL'
  | 'RAUM_NICHT_OFFEN'
  | 'NAME_UNGUELTIG'
  | 'LAND_BELEGT'
  | 'LAND_UNGUELTIG'
  | 'NICHT_ANGEMELDET'
  | 'NICHT_IM_RAUM'
  | 'NICHT_HOST'
  | 'VERSION_KONFLIKT'
  | 'SPIELSTAND_UNGUELTIG'
  | 'BEFEHL_UNGUELTIG'
  | 'NETZWERK';

/** SQLSTATE-Codes aus supabase/europa.sql (RPC-Funktionen). */
export const SQL_FEHLER_ZU_CODE: Record<string, FehlerCode> = {
  EUR01: 'RAUM_NICHT_GEFUNDEN',
  EUR02: 'RAUM_VOLL',
  EUR03: 'RAUM_NICHT_OFFEN',
  EUR04: 'LAND_BELEGT',
  EUR05: 'NAME_UNGUELTIG',
  EUR06: 'CODE_UNGUELTIG',
  EUR07: 'NICHT_ANGEMELDET',
  EUR08: 'LAND_UNGUELTIG',
  EUR09: 'CODE_BELEGT',
};
