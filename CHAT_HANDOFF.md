# CHAT-HANDOFF – FMPlays

> Dieser Stand wird bei jeder Chat-Übergabe aktualisiert. Ein neuer Chat liest zuerst `AGENTS.md` und diese Datei und führt die Übergabe-Regel genauso fort.

## Letzte Runde umgesetzt: Fußgänger-NPCs mit Dialogen (v1.7)
- **Neue Module** `src/webgta/npc/`: `npcData.ts` (15 Figuren mit Kleidung, Beruf, Alltag, Dialogen, 5 mit Tipps), `dialogueState.ts` (reiner Dialog-Zustand), `npcSim.ts` (Gehweg-Runden, Ampeln, Gruppen, Kiez am Abend, Schauen/Ausweichen/Erschrecken), `NpcSystem.ts` (Three-Anbindung, echte Modelle aus `public/assets/webgta/characters/pedestrians.glb`, Arme aus T-Pose abgesenkt, Lauf-/Steh-/Redegesten), `NpcDialogueUi.ts` + `npcDialogue.css` (Panel mit Porträt, 2–3 Antworten, Beenden; Touch-Knöpfe werden im Gespräch ausgeblendet).
- **Integration:** `main.ts` (E-Taste/Button, Debug `__webgta.npcs`, Panik bei Schüssen), `GameUi.setDialogueBlocking`, `SaveManager` additiv `npcs: { met, completed, gifts }` (`nebelhafen.save.v1` lädt weiter), Version `v1.7`, Doku `docs/WEB_GTA_SPIELANLEITUNG.md`.
- **Tests:** `src/webgta/npc/*.test.ts` (Daten, Dialog-Zustand, Nähe/Reaktionen, Save).
- **Screenshots:** `docs/webgta-npc-390x844-*.png`, `docs/webgta-npc-844x390-*.png`.

## Vorherige Runde: Altes Spiel entfernt + Map-Builder nur für Admin
- **Entfernt**: Das frühere Admin-Beta-Stadtspiel ist komplett aus dem Portal entfernt (React-Spiel, Daten/Logik unter `src/data`/`src/game`, Bestenliste unter `src/server`, dessen API-Routen in `server.ts` und `src/server/vercelApi.ts`, DB-Tabellenerstellung in `src/server/db.ts`, Client-Funktionen in `src/portal/apiClient.ts`, eigene Assets unter `public/assets/`, Vorschau-/Katalogdaten, Startseiten-Tile, Navigation/Routen in `App.tsx`/`GamesHub.tsx`, Meta-Texte in `index.html`/`metadata.json`, eigene Doku und Erwähnungen in Website-Doku/README/AGENTS).
- **Web GTA geschützt**: Die 4 Kenney-Colormaps, die Web GTA aus dem alten Ordner lud, liegen jetzt unter `public/assets/webgta/colormaps/`; `src/webgta/world/assets.ts` zeigt darauf. Keine 404 auf `/webgta`.
- **Map-Builder**: Zugang hängt jetzt an der bestehenden Admin-Erkennung (`authUser?.role === 'admin'`). Normale Besucher sehen keinen Builder-Tab und keine Builder-Buttons (Startseite, Silvester-Hub); `?tab=builder` fällt auf die Startseite zurück. Admin sieht weiter den Top-Nav-Tab „Builder“, die Map-Builder-Buttons auf der Startseite (und im Silvester-Hub) und kann den Builder unter `?tab=builder` öffnen. Kein neuer Login/Token erfunden.
- **Checks**: `npx tsc --noEmit` grün, `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 388/388 grün (vor Rebase auf neueren `main`), `npm run build` grün. Browser (390x844 und 844x390): Startseite normal ohne altes Spiel und ohne Builder-Zugang, Web-GTA-Banner + `/webgta` laden, Subway Surfers Lobby + Spiel starten, Admin-Ansicht zeigt Builder-Tab/Buttons/Editor-Canvas, normaler `?tab=builder`-Aufruf zeigt Startseite. Keine 404 (nur erwartetes 401 von `/api/auth/me` als Gast).

## Web GTA (läuft weiter auf `/webgta`)
- Eigenständige Seite `web-gta.html` + `src/webgta/` (eigener Vite-Entry, eigener Bundle). Code unter `src/webgta/`, Assets unter `public/assets/webgta/`.
- `vercel.json`: Rewrites `/webgta` und `/webgta/` → `/web-gta.html`; weiterhin nur eine Function (`api/index.ts`).
- Letzte Web-GTA-Features (auf `main`): Version v1.6, Story-Teleport nur zum Start, Sprint mit Ausdauer/Springen/Klettern/Ducken, A*-Navi + Story-Teleport, Wohnungen/Safehouses, Gesundheit/Rüstung/Ragdoll, Deckung/Schwimmen, Autohaus mit Innenräumen, Story-Modus, Multiplayer mit Raumcode, echte 3D-Gebäude.
- Doku: `docs/WEB_GTA_ARCHITECTURE.md`, `docs/WEB_GTA_FEATURES.md`, `docs/WEB_GTA_SPIELANLEITUNG.md`, `docs/WEB_GTA_*`.

## Wichtige Befehle
- Typecheck: `npx tsc --noEmit`
- Web-GTA-Typecheck (strict): `npx tsc -p tsconfig.webgta.json --noEmit`
- Tests: `npm test`
- Build: `npm run build`
- Dev-Server: `PORT=3031 ADMIN_SETUP_CODE=localtest-admin-123 SESSION_SECRET=localtest-secret FMPLAYS_DATA_DIR=./.devdata __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=<preview-host> npm run dev`
- Push-Ziel: `main` (Vercel deployt automatisch; nur eine Serverless Function `api/index.ts`).

## Wichtige Dateien
- Portal/Startseite: `src/App.tsx`, `src/components/GamesHub.tsx`, `src/components/TopNav.tsx`, `src/components/SilvesterHub.tsx`, `src/data/catalog.ts`
- Map-Builder: `src/components/MapBuilder.tsx`, `src/data/mapBuilder.ts` (nur Admin sieht/öffnet ihn)
- Auth/Admin/Server: `server.ts`, `src/server/vercelApi.ts`, `src/server/store.ts`, `src/server/db.ts`, `src/portal/apiClient.ts`, `src/utils/portalLogic.ts`
- Web GTA: `web-gta.html`, `src/webgta/`, `public/assets/webgta/`
- Subway Surfers: `src/components/SubwayRunnerGame.tsx`, `src/components/SubwayLobby.tsx`, `src/game/`

## Regel für den neuen Chat
Lies zuerst `AGENTS.md` und `CHAT_HANDOFF.md`. Arbeite auf Deutsch, kurz und direkt. Wenn du merkst, dass der Chat zu lang oder unwirksam wird, aktualisiere `CHAT_HANDOFF.md` und erzeuge selbstständig einen vollständigen Prompt für einen neuen Chat – inklusive der Regel, dass der neue Chat das genauso wiederholt.
