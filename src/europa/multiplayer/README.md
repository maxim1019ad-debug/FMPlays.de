# Baustein F: Multiplayer (v0.8)

Mehrspieler für Europa-Krone, komplett clientseitig über Supabase Realtime:

- `roomLogic.ts`: reine Raumlogik (Code, Plätze, Host, Aufräumen).
- `roomService.ts`: Supabase Realtime (Presence, Broadcast `pos`/`claims`) und Tabellen `europa_rooms`/`europa_players`.
- `supabaseClient.ts`: Zugang, Fehlererkennung und komplettes Setup-SQL.
- `mpSync.ts`: reine Hilfsfunktionen für Positionen, Besitz/Bunker und Rückfallmeldungen.
- `multiplayerModule.ts` + `remoteFigures.ts`: fremde Spieler als Figuren mit Namen in der Lauf-Sicht.
- `MultiplayerPanel.tsx` + `MultiplayerStatus.tsx`: Raum erstellen/beitreten, Mitgliederliste mit Ländern/Bunkern, Status im Spiel.

Ohne Supabase-Tabellen läuft der Raum live weiter (mit Hinweis) und der Einzelspieler bleibt spielbar.
SQL für Max: `docs/europa-multiplayer-sql.md`.
