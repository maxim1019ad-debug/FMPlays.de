# Baustein F: Multiplayer über Supabase (noch leer)

Gehört zu Europa-Krone, siehe `docs/europa-plan.md`, Abschnitt „Baustein F“.

Aufgabe: Räume über Supabase, Spielerstände regelmäßig abgleichen, fremde Spieler als Avatare anzeigen. Wegen Vercel Hobby keine eigenen WebSockets und keine zusätzlichen Serverless Functions. Schlüssel nur über `VITE_SUPABASE_*`.

Gemeinsame Types: `GameMode` (`multiplayer`), `PlayerState`, `EuropaModule` aus `../shared/types.ts`.

Nur Dateien in diesem Ordner anlegen und ändern.
