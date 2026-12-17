# FMPlays – Regeln für Coding-Agents

## Antworten
- Deutsch, kurz und direkt.
- Nur das umsetzen, was gefragt ist; bestehende Features (Login, Neon-DB, Profile, Admin, V1.4, GTA Admin-Beta) nicht kaputt machen.

## Rahmenbedingungen
- Vercel Hobby: nur **eine** Serverless Function (`api/index.ts`). Keine zusätzlichen Functions/WebSockets.
- Dev-Server: `server.ts`; Vercel-API: `src/server/vercelApi.ts`.
- Persistente Geräte-Anmeldung läuft über HttpOnly-Cookie `fmplays_token` (30 Tage, gleitend) und `/api/auth/me`.
- Multiplayer läuft über HTTP-Polling (`src/game/multiplayerClient.ts`, `src/utils/multiplayerProtocol.ts`), nicht über WebSockets.

## Automatische Chat-Übergabe (Pflicht)
Wenn der Chat zu lang oder unwirksam wird – z. B. viele Runden, wiederholte Fehlversuche, widersprüchliche Zwischenstände oder der Kontext droht verloren zu gehen – **nicht einfach weiterlaufen**, sondern selbstständig einen fertigen Prompt für einen neuen Chat erzeugen.

Ablauf:
1. `CHAT_HANDOFF.md` mit dem aktuellen Stand aktualisieren:
   - Ziel / aktuelle Nutzeranfrage
   - was in dieser Runde bereits erledigt und gepusht wurde (Commits, Dateien, Verhalten)
   - was gerade in Arbeit ist und was noch offen ist
   - wichtige Befehle (`npx tsc --noEmit`, `node --import tsx --test "src/**/*.test.ts"`, `npm run build`)
   - Rahmenbedingungen und Fallstricke
2. Dem Nutzer einen **kompletten, kopierbaren Prompt für einen neuen Chat** geben. Dieser Prompt enthält:
   - die Bitte, zuerst `AGENTS.md` und `CHAT_HANDOFF.md` zu lesen und dort weiterzumachen
   - den aktuellen Stand und die nächsten Schritte
   - die ausdrückliche Regel, dass der neue Chat bei zu langem/unwirksamem Chat genauso wieder einen neuen Übergabe-Prompt erzeugt
3. Der neue Chat liest zuerst `AGENTS.md` und `CHAT_HANDOFF.md` und führt die Regel fort.

Der Nutzer kann die Übergabe jederzeit auch direkt verlangen („Mach eine Chat-Übergabe“ / „Neuer Chat Prompt“).
