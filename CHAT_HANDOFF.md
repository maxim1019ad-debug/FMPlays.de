# CHAT-HANDOFF – FMPlays

> Dieser Stand wird bei jeder Chat-Übergabe aktualisiert. Ein neuer Chat liest zuerst `AGENTS.md` und diese Datei und führt die Übergabe-Regel genauso fort.

## Aktueller Auftrag
1. GTA FM realistisch ausbauen: v1.5 = Stadt-Map mit Drift-Gelände & Speedway, BMR 336i + Volt E; v1.6 = Motorrad/Motocross „MX 450“ als eigenes Fahrzeugprofil mit 3D-Modell sowie Checkpoint-Rennen auf dem Speedway mit Bestenliste (abgeschlossen).
2. GTA FM bleibt vorerst nur für Admins betretbar (Admin-Gate unverändert).
3. Vercel Hobby: weiterhin nur eine gebündelte Serverless Function (`api/index.ts`).
4. Nichts Bestehendes kaputt machen: Login, Neon-DB, Profile, Admin, V1.3, V1.4, Hill Climb.

## Diese Runde umgesetzt (v1.6)
- **Motorrad/Motocross „MX 450“**
  - `src/data/gtaFm.ts`: `GtaVehicleId` + `normalizeGtaVehicleId` um `'motocross'` erweitert; `GtaVehicleSpec.kind: 'car' | 'bike'`; Soundprofil `'single'`; Eintrag `motocross` (MX 450 · Motocross · Dirt Bike, RWD, Einzylinder, 118 kg, `modelKey: 'player-motocross'`). Version `GTA_FM_VERSION = 'v1.6'`, Fahrzeug-Speicher-Key bleibt `fmplays_gta_fm_vehicle_v15`.
  - Modell: CC0 `public/assets/gta/cars/green-motocross-bike.glb` (mint.gg „Green Motocross Bike“, ~19.600 Dreiecke, PBR; Hinweis `NOTICE-mint-green-motocross-bike.txt`, README ergänzt); Zuordnung in `src/game/gtaFmModels.ts` (`player-motocross`, targetWidth 0.92).
  - `src/game/gtaFmPhysics.ts`: `GTA_MOTOCROSS_CONFIG` (118 kg, 14.2 m/s², 42 m/s, Lenkwinkel 0.62, Radstand 1.48, Grip 9.6, Handbremse 1.9, Kollisionsradius 0.5, Offsets ±0.65); `getDriveCameraRig(..., vehicleKind)` mit Bike-Rigs (Chase näher, Helm-Cam 0.28/1.52). Im Spiel: Bike-Schräglage (`rollLimit 0.3`, `rollScale 0.011`).
  - `src/game/gtaFmAudio.ts`: Profil `single` (Einzylinder-Thumper, kurze Gänge [0,22,45,70,95], Idle 1500, Redline 9500, Pops/Fehlzündungen).
- **Checkpoint-Rennen „Speedway“**
  - `src/data/gtaFm.ts`: `GTA_RACE_TRACK_ID='speedway'`, `GTA_RACE_LAPS=2`, `GTA_RACE_COUNTDOWN_SEC=3`, `GTA_RACE_START_GRID` (54, 148, yaw π/2), `GTA_RACE_CHECKPOINTS = [1,2,3,0,1,2,3,0]` (8 Tore: K1 → K2 → K3 → Start/Ziel je Runde), Plausibilitätsgrenzen (`GTA_RACE_MIN_TOTAL_MS=10_000`, `..._MAX_TOTAL_MS=900_000`, `..._MIN_LAP_MS=4_000`), `GtaRaceState`, `createGtaRaceState`, `startGtaRace`, `getGtaRaceCheckpointGate`, `stepGtaRace` (Countdown-Ticks 0..3, Tor-Durchfahrt mit `forwardAlong >= 1.5` & Radius 7, Rundenzeit/Bestzeit, `phase='finished'` nach letztem Tor).
  - `src/components/GtaFmGame.tsx`: Taste `R` + Buttons „Rennen“/„Neustarten“ (Desktop-Panel + Mobile-Menü), Teleport auf Startaufstellung, Countdown-Overlay (`gta-fm-race-countdown`), GO-Flash, Renn-HUD (`gta-fm-race-hud`, `gta-fm-race-time`) mit Runde/Checkpoint/Best, 3D-Checkpoint-Tore (Lichtsäulen + Labels K1/K2/K3/ZIEL, nächstes Tor gelb pulsierend), Minimap zeigt nächstes Tor, Renn-Sounds (`playRaceBeep`, `playRaceCheckpoint`, `playRaceFinish`), Ergebnis-Overlay (`gta-fm-race-result`: Gesamtzeit, Beste Runde, Server-Status, Top-5, Nochmal/Bestenliste), Bestenlisten-Modal (`gta-fm-leaderboard-modal`, `-list`, `-close`). Eingabe während des Countdowns gesperrt, Fahrzeug steht still; Aussteigen/Fahrzeugwechsel setzt das Rennen zurück.
- **Bestenliste (Server + lokaler Fallback)**
  - `src/server/db.ts`: Neon-Tabelle `gta_fm_race_times` + Index `gta_fm_race_times_track_idx`.
  - `src/server/gtaLeaderboard.ts` (neu): `parseGtaRaceSubmission`, `listGtaLeaderboard`, `insertGtaRaceTime`.
  - `src/server/vercelApi.ts`: `/api/gta-fm/leaderboard` (GET/POST, Admin-only) in `API_ROUTES`; ohne DB: GET `{entries:[], persistent:false}`, POST 503.
  - `server.ts`: Dev-Routen GET/POST `/api/gta-fm/leaderboard` mit `requireGtaAdmin` + In-Memory-Fallback (`persistent:false`).
  - `src/portal/apiClient.ts`: `fetchGtaFmLeaderboard`, `submitGtaFmRaceTime`.
  - Lokal: `fmplays_gta_fm_leaderboard_v16` (Top 10); Client fällt bei Serverfehler auf localStorage zurück und merged Server- + lokale Einträge (`normalizeGtaLeaderboardEntries`, `sortGtaLeaderboardEntries`, `isPlausibleGtaRaceResult`).
- **Wichtiger Bugfix**: `src/game/gtaFmModels.ts` – `MeshPhysicalMaterial.copy(material)` wirft in three 0.187 bei Standard-Materialquellen (`clearcoatNormalScale` etc. undefined). Dadurch brach der Modell-Ladevorgang nach `createCarFor('car-1')` ab und Spielerfahrzeuge fielen auf das prozedurale Fallback-Auto zurück. Behoben: `THREE.MeshStandardMaterial.prototype.copy.call(physical, material)`; nun laden BMR 336i, Volt E und MX 450 als GLB.
- **Doku/UI**: `src/data/catalog.ts` (GTA-FM-Beschreibung, Highlights, Roadmap-Ziel, Changelog-Zeile mit MX 450, Checkpoint-Rennen & Bestenliste), `public/assets/gta/README.txt`.
- **Tests**: `src/game/gtaFm.test.ts` (Katalog 3 Fahrzeuge + Motocross-Asserts, Race-Test, Leaderboard-Test), `src/game/gtaFmPhysics.test.ts` (Motocross-Physik), `src/server/gtaLeaderboard.test.ts` (Parser/Plausibilität).

## Verifikation
- `npx tsc --noEmit` grün.
- `node --import tsx --test "src/**/*.test.ts"` → 77/77 grün.
- `npm run build` grün (Vite-Bundle gebaut, keine neuen Functions).
- Dev-API per curl geprüft: Login als `gtatestadmin`; `GET /api/gta-fm/leaderboard` → `{entries:[], persistent:false}`; `POST` speichert Eintrag (`persistent:false`, In-Memory); manipuliert `totalMs:500` → 400 „Rennzeit ist nicht plausibel.“; ohne Login → 401.
- Browser-Check (Preview, Low-Spec, als lokaler Admin): MX 450 als GLB auf der Straße (Label „MX 450 · MOTOCROSS · DIRT BIKE“), eingestiegen, HUD „MX 450 · MOTOCROSS · DIRT BIKE / RWD · Einzylinder · 118 kg“, Rennen-Button aktiv → Klick teleportiert auf die Startaufstellung, Countdown-Overlay „BEREIT MACHEN 3 · Speedway · 2 Runden · 8 Checkpoints“, Renn-HUD „Runde 1/2 · Checkpoint 1/8 · 00:05.55“, ZIEL-Tor mit Lichtsäulen sichtbar, Gasgeben beschleunigt (23 km/h, Gang D), Bestenlisten-Modal zeigt Server-Eintrag „gtatestadmin · MX 450 · 00:48.50 · Best 00:23.10“; keine App-Fehler in der Konsole (nur Vite-HMR-WebSocket-Proxy-Fehler).
- Nicht geprüft: kompletter Renn-Durchlauf im Browser bis zum Ergebnis-Overlay (im Headless-Browser nur ~1–5 fps, 2 Runden nicht fahrbar; Rennergebnis/Submit nur per Logik-Tests + API-curl), Sound hörbar, Handy-Ansicht, echte Neon-DB (Tabelle wird erst beim Deploy/erster Nutzung angelegt).

## Nächste Schritte / Offen
1. GTA FM: NPC-Verkehr, weitere Missionen (Lieferung), Polizei/Heat.
2. GTA-Multiplayer als Ghost-Multiplayer über die bestehenden HTTP-Räume (`docs/GTA_PLAN.md`).
3. Browser-Check auf dem Handy (Touch-Steuerung, Mobile-Menü inkl. Rennen/Bestenliste) und echte gefahrene 2-Runden-Zeit auf dem Speedway (prüft Ergebnis-Overlay + POST aus dem Client).
4. Admin-Beta-Gate erst öffnen, wenn alles sauber läuft.

## Wichtige Befehle
- Typecheck: `npx tsc --noEmit`
- Tests: `node --import tsx --test "src/**/*.test.ts"`
- Build: `npm run build`
- Dev-Server: `PORT=3002 ADMIN_SETUP_CODE=... SESSION_SECRET=... FMPLAYS_DATA_DIR=/tmp/fmplays-dev npm run dev`
- Push-Ziel: `main` (Vercel deployt automatisch; nur eine Serverless Function `api/index.ts`).

## Wichtige Dateien
- GTA: `src/components/GtaFmGame.tsx`, `src/data/gtaFm.ts`, `src/game/gtaFmPhysics.ts`, `src/game/gtaFmAudio.ts`, `src/game/gtaFmModels.ts`, `src/game/gtaFmSceneTextures.ts`, `public/assets/gta/`, `docs/GTA_PLAN.md`
- GTA-Bestenliste: `src/server/gtaLeaderboard.ts`, `server.ts` (Dev-Routen), `src/server/vercelApi.ts`, `src/portal/apiClient.ts`
- Tests GTA: `src/game/gtaFm.test.ts`, `src/game/gtaFmPhysics.test.ts`, `src/server/gtaLeaderboard.test.ts`
- Katalog: `src/data/catalog.ts`
- Auth/Portal (unverändert): `server.ts`, `src/server/vercelApi.ts`, `src/server/store.ts`, `src/portal/apiClient.ts`, `src/App.tsx`

## Regel für den neuen Chat
Lies zuerst `AGENTS.md` und `CHAT_HANDOFF.md`. Arbeite auf Deutsch, kurz und direkt. Wenn du merkst, dass der Chat zu lang oder unwirksam wird, aktualisiere `CHAT_HANDOFF.md` und erzeuge selbstständig einen vollständigen Prompt für einen neuen Chat – inklusive der Regel, dass der neue Chat das genauso wiederholt.
