# Baustein F: Multiplayer über Supabase (v0.7)

Gehört zu Europa-Krone, siehe `docs/europa-plan.md`, Abschnitt „Baustein F“.

Was drin ist:

- `supabaseClient.ts`: Supabase-Client (URL und Publishable Key aus `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`, sonst Max' Projekt als Standard), Tabellennamen `europa_rooms` / `europa_players` und die SQL-Anleitung `SUPABASE_SETUP_SQL`.
- `roomLogic.ts`: reine Raumlogik (4-Zeichen-Code, Name säubern, max. 4 Spieler, Host-Wahl, Host-Wechsel, Ablauf alter Räume, Startländer je Platz).
- `roomService.ts`: Supabase Realtime (Presence = wer im Raum ist + Host, Broadcast = Positionen und Strategie-Nachrichten), Verbindungsstatus, Fehler, optionale Raumliste in `europa_rooms`.
- `mpStrategy.ts`: Multiplayer-Strategie (jeder Spieler besitzt sein Startland, Angriffe mit den bestehenden Kampfregeln inklusive Bunker).
- `multiplayerModule.ts`: `EuropaModule` – fremde Figuren, Positionsabgleich, Host rechnet den Strategie-Stand.
- `remoteFigures.ts`: Klötzchen-Figur in Avatar-Farbe mit Namensschild.
- `MultiplayerPanel.tsx`, `MultiplayerStatus.tsx`: Raum-UI (Name, Farbe, Raum erstellen/beitreten, Spielerliste, Status) und kurze Statusanzeige im Spiel.
- Tests: `roomLogic.test.ts`, `multiplayerStrategy.test.ts`.

Supabase-Einrichtung (falls die Tabellen fehlen, zeigt das Panel das SQL und den Hinweis):

1. Supabase-Projekt öffnen → **SQL Editor** → **New query**.
2. SQL aus `SUPABASE_SETUP_SQL` (in `supabaseClient.ts` oder im Panel unter „SQL anzeigen“) einfügen und **Run** drücken.
3. Realtime braucht keine weitere Einrichtung: öffentliche Channels (Presence/Broadcast) funktionieren mit dem Publishable Key sofort. Die Tabellen sind nur für Raumliste und Aufräumen; ohne sie läuft der Raum live weiter.
4. Bestehende Tabellen (`bike_queue`, `bike_parts`) werden nicht angefasst.
