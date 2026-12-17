# CHAT-HANDOFF – FMPlays

> Dieser Stand wird bei jeder Chat-Übergabe aktualisiert. Ein neuer Chat liest zuerst `AGENTS.md` und diese Datei und führt die Übergabe-Regel genauso fort.

## Aktueller Auftrag
1. App/Gerät soll die Anmeldung dauerhaft erkennen: Wer auf dem Gerät angemeldet war, bleibt angemeldet (auch nach Reload/App-Neustart).
2. Multiplayer generell in jedem Game überarbeiten (erster Schritt: Subway Surfers; GTA-Multiplayer später).
3. GTA-Ausbau: Ideen/Konzept für Stadt, Maps, Sounds und Assets, da Grafik/Sounds nicht „gemalt“ werden können.
4. Automatische Chat-Übergabe dauerhaft im Projekt einführen (diese Datei + `AGENTS.md`).

## Diese Runde umgesetzt
- **Persistente Anmeldung**
  - `server.ts`: HttpOnly-Cookie `fmplays_token` (30 Tage, `SameSite=Lax`, `Secure` in Produktion), Setzen bei Register/Login, Lesen als Fallback neben Bearer-Token, Löschen + Session-Widerruf bei Logout, Cookie-Erneuerung bei `/api/auth/me`.
  - `src/server/vercelApi.ts`: Cookie-Laufzeit auf 30 Tage, `/api/auth/me` erneuert das Cookie.
  - `src/server/store.ts`: Session-TTL 30 Tage + gleitende Verlängerung bei Nutzung.
  - `src/portal/apiClient.ts`: `fetch` sendet explizit `credentials: 'same-origin'`.
  - `src/App.tsx`: Start ruft `fetchCurrentAccount()` auf und stellt die Geräte-Sitzung über `/api/auth/me` wieder her.
- **Multiplayer (Subway Surfers, erster Schritt)**
  - `GET /api/rooms` liefert zusätzlich `streamerName`, `prizeLabel`, `aliveCount`.
  - `src/utils/multiplayerProtocol.ts`: `OpenRoomSummary`, `normalizeOpenRooms`, `selectBestOpenRoom`, `StoredRoomMembership`, `normalizeStoredRoomMembership`.
  - `src/game/multiplayerClient.ts`: offene Lobbys laden (`fetchOpenRooms`), Mitgliedschaft in `localStorage` (`fmplays-mp-room-v1`) speichern, nach Reload automatisch per `playerId` wieder beitreten (`onRestored`), Reconnect bei `online`/`visibilitychange`, Aufräumen bei Leave/Kick/404.
  - `src/components/MultiplayerModal.tsx`: Bereich „Offene Lobbys“ mit Auto-Refresh (5 s), manuellem Aktualisieren, Streamer-/Status-Badges und „Schnell beitreten“.
  - `src/App.tsx`: `onListOpenRooms` und `onRestored` angebunden (Auto-Rejoin führt zurück in Lobby bzw. laufendes Spiel).
  - Neuer Test `src/utils/multiplayerLobby.test.ts`.
- **Dokumente**
  - `AGENTS.md`: Projektregeln inkl. automatischer Chat-Übergabe.
  - `CHAT_HANDOFF.md`: dieser Prompt/Stand.
  - `docs/GTA_PLAN.md`: GTA-Konzept (data-driven Stadt, CC0-GLB-Assets, prozedurale Texturen, WebAudio, Checkpoint-Rennen, Ghost-Multiplayer, LOD/Chunks).

## Verifikation
- `npx tsc --noEmit` grün.
- `node --import tsx --test "src/**/*.test.ts"` → 68/68 grün.
- Cookie-Flow am Dev-Server per HTTP geprüft: Register setzt Cookie, `/api/auth/me` mit Cookie 200, Logout löscht Cookie und widerruft Session.
- UI im Browser (Lobby-Liste, Schnellbeitritt, Auto-Rejoin) noch nicht visuell geprüft – beim nächsten Chat bei Bedarf im Preview testen.

## Nächste Schritte / Offen
1. Multiplayer-Muster auf weitere Games übertragen (z. B. GTA FM, künftige Spiele): gleiche Bausteine `fetchOpenRooms`, Schnellbeitritt, gespeicherte Mitgliedschaft, Reconnect.
2. GTA-Multiplayer nach `docs/GTA_PLAN.md`: zuerst Road-Graph/Stadt data-driven, dann Checkpoint-Rennen als Ghost-Multiplayer über die bestehenden HTTP-Räume.
3. GTA-Assets/Sounds schrittweise einbauen (CC0-GLB + prozedurale Canvas-Texturen + WebAudio-Synth).
4. Bei neuen UI-Änderungen Browser-Preview mit Handy- und Desktop-Ansicht prüfen.

## Wichtige Befehle
- Typecheck: `npx tsc --noEmit`
- Tests: `node --import tsx --test "src/**/*.test.ts"`
- Build: `npm run build`
- Dev-Server: `PORT=3002 ADMIN_SETUP_CODE=... SESSION_SECRET=... FMPLAYS_DATA_DIR=/tmp/fmplays-dev npm run dev`
- Push-Ziel: `main` (Vercel deployt automatisch; nur eine Serverless Function `api/index.ts`).

## Wichtige Dateien
- Auth: `server.ts`, `src/server/vercelApi.ts`, `src/server/store.ts`, `src/portal/apiClient.ts`, `src/App.tsx`
- Multiplayer: `src/game/multiplayerClient.ts`, `src/components/MultiplayerModal.tsx`, `src/utils/multiplayerProtocol.ts`, `src/server/roomService.ts`
- GTA: `src/components/GtaFmGame.tsx`, `docs/GTA_PLAN.md`

## Regel für den neuen Chat
Lies zuerst `AGENTS.md` und `CHAT_HANDOFF.md`. Arbeite auf Deutsch, kurz und direkt. Wenn du merkst, dass der Chat zu lang oder unwirksam wird, aktualisiere `CHAT_HANDOFF.md` und erzeuge selbstständig einen vollständigen Prompt für einen neuen Chat – inklusive der Regel, dass der neue Chat das genauso wiederholt.
