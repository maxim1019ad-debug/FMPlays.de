# CHAT-HANDOFF – FMPlays

> Dieser Stand wird bei jeder Chat-Übergabe aktualisiert. Ein neuer Chat liest zuerst `AGENTS.md` und diese Datei und führt die Übergabe-Regel genauso fort.

## Aktueller Auftrag
1. GTA FM realistisch ausbauen (abgeschlossen in v1.5): GTA-5-artige Stadt-Map mit Drift-Gelände und Rennstrecke, BMR 336i (BMW-E36-Klasse) und Volt E (Tesla-Stil) als 3D-Modelle, realistische Fahrphysik/Kamera, Motorsounds/Atmosphäre, Grafik-Toggle Low/Normal/High.
2. GTA FM bleibt vorerst nur für Admins betretbar (Admin-Gate unverändert).
3. Vercel Hobby: weiterhin nur eine gebündelte Serverless Function (`api/index.ts`).
4. Nichts Bestehendes kaputt machen: Login, Neon-DB, Profile, Admin, V1.3, V1.4, Hill Climb.

## Diese Runde umgesetzt (v1.5)
- **Map / Süd-Zone**
  - `src/data/gtaFm.ts`: `GTA_BLOCK_BOUNDS.maxZ` 124 → 196; horizontale Südachse z=132 (`GTA_ROAD_Z = [0, 80, 132]`); vertikale Straßen enden bei z=127.8.
  - `GTA_SOUTH_ZONE` (z 142..196), `GTA_CONNECTORS` (Zufahrten Drift x −46..−34, Speedway x 59..69), `GTA_DRIFT_YARD` (x −70..−10, z 148..190) mit Beton-Inseln, `GTA_SPEEDWAY` „Neon Bay Speedway“ (Ring x 7.8..120.2, z 143.8..192.2, Infield als Kollider), `GTA_BARRIERS` (Reifenwälle, Leitplanken, Inseln), 3 neue Gebäude (`industrial-warehouse-west`, `industrial-depot-south`, `speedway-paddock`).
  - `GTA_TRACK_GATES`: 4 Tore (Start/Ziel 64,148 → K1 116,168 → K2 64,188 → K3 12,168) mit Fahrtrichtung; `stepGtaTrackLap`, `formatGtaLapTime`, Bestzeit in `localStorage` (`fmplays_gta_fm_best_lap_v15`).
- **Fahrzeuge**
  - `GTA_VEHICLES`: `bmr336i` (BMR 336i, BMW-E36-Klasse, RWD, Drift) und `tesla` (Volt E, Tesla-Stil · Elektro, AWD, sofortiges Drehmoment, Rekuperation); Auswahl im Desktop-Panel und Mobile-Menü, gespeichert in `fmplays_gta_fm_vehicle_v15`.
  - Modell: bestehendes `cars/bmr-336i.glb` + neues CC0 `public/assets/gta/cars/white-electric-car.glb` (mint.gg „White Electric Car“, Hinweis in `NOTICE-mint-white-electric-car.txt`), Zuordnung in `src/game/gtaFmModels.ts`.
- **Physik & Kamera**
  - `src/game/gtaFmPhysics.ts`: `GTA_BMR336I_CONFIG`, `GTA_TESLA_CONFIG` (Top-Speed, Grip, Handbremse, Rekuperation, `topEndPowerDrop`, `engineBraking`); `GTA_TEST_CAR_CONFIG` bleibt Alias auf BMR.
  - `getDriveCameraRig(mode, speedKmh, slip)` mit `chase` (Verfolger), `far` (Weit), `hood` (Motorhaube); Taste `C`, Button im Panel.
  - Dynamische Karosserie-Neigung, Karosserie-Bounce, Bremslicht; Kollisionen mit Gebäuden, Barrieren, Infield und Kartengrenzen.
- **Sounds (`src/game/gtaFmAudio.ts`, WebAudio-Synthese, keine Audiodateien)**
  - Profil `inline6` (BMR: drehzahlabhängiger Sechszylinder, Gang-Pops/Fehlzündungen) und `electric` (Volt E: E-Motor-Surren, Rekuperations-Brummen).
  - Reifenquietschen beim Driften, Bremsen-Quietschen, Crash, Stadt-Atmosphäre; Mute & Lautstärke-Regler bleiben.
- **Grafik / UI**
  - Grafik-Toggle Low/Normal/High bleibt (`gta-fm-quality-*`); neue Texturen (`createCheckeredTexture`, `createStripeTexture`, `createTireWallTexture`, `createContainerTexture`, `createDriftPadTexture`) in `src/game/gtaFmSceneTextures.ts`.
  - `GtaFmGame.tsx`: Süd-Zone-Rendering (Asphalt, Zufahrten, Drift-Pad, Speedway, Infield, Markierungen, Startlinie, Gantry „NEON BAY SPEEDWAY“, Barrieren, Container, 8 Flutlichter), Skyline-Ausschluss Süd-Zone, Fahrzeug-Swap, Lap-Timer-HUD, erweiterte Minimap (mapRange 300).
  - `src/data/catalog.ts`: GTA-FM-Eintrag und Changelog V1.4 um v1.5-Features ergänzt.
- **Tests**
  - `src/game/gtaFm.test.ts`: Süd-Zone/Barrieren/Zufahrten, Fahrzeugkatalog, Speedway-Rundenlogik inkl. Bestzeit.
  - `src/game/gtaFmPhysics.test.ts`: Tesla vs. E36 (Anzug, Top-Speed, Grip/Drift), Kamera-Rigs.

## Verifikation
- `npx tsc --noEmit` grün.
- `node --import tsx --test "src/**/*.test.ts"` → 73/73 grün.
- `npm run build` grün (Vite-Bundle gebaut, keine neuen Functions).
- Browser-Check im Dev-Server (Preview, als lokaler Admin regisitriert): GTA FM startet; zu Fuß zum BMR 336i gelaufen, eingestiegen, gefahren (HUD: Fahrzeugname, km/h, Gang, Runde/Best); auf Volt E gewechselt (weißes E-Auto-Modell lädt, HUD „VOLT E · TESLA-STIL · ELEKTRO / AWD · E-Motor“); Kamera-Button/Taste C schaltet auf „Weit“; keine 404/GLB-Fehler, keine externen URLs in GTA-Quellen. Hinweis: Dev-Server brauchte `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` für den Preview-Host; 401-Meldungen kamen nur vor dem Login.
- Nicht geprüft: echte Runde auf dem Speedway im Browser (nur Logik-Tests), Sound-Ausgabe hörbar (nur Synthese-Code/Tests), Handy-Ansicht.

## Nächste Schritte / Offen
1. GTA FM: Motorräder/Motocross (eigenes Fahrzeugprofil + Modell), Rennen/Missionen (Checkpoint-Rennen, Lieferung), NPC-Verkehr, Polizei/Heat.
2. GTA-Multiplayer als Ghost-Multiplayer über die bestehenden HTTP-Räume (`docs/GTA_PLAN.md`).
3. Browser-Check auf dem Handy (Touch-Steuerung, Mobile-Menü mit Fahrzeug-/Kamera-Auswahl) und echte Speedway-Runde.
4. Admin-Beta-Gate erst öffnen, wenn alles sauber läuft.

## Wichtige Befehle
- Typecheck: `npx tsc --noEmit`
- Tests: `node --import tsx --test "src/**/*.test.ts"`
- Build: `npm run build`
- Dev-Server: `PORT=3002 ADMIN_SETUP_CODE=... SESSION_SECRET=... FMPLAYS_DATA_DIR=/tmp/fmplays-dev npm run dev`
- Push-Ziel: `main` (Vercel deployt automatisch; nur eine Serverless Function `api/index.ts`).

## Wichtige Dateien
- GTA: `src/components/GtaFmGame.tsx`, `src/data/gtaFm.ts`, `src/game/gtaFmPhysics.ts`, `src/game/gtaFmAudio.ts`, `src/game/gtaFmModels.ts`, `src/game/gtaFmSceneTextures.ts`, `public/assets/gta/`, `docs/GTA_PLAN.md`
- Tests GTA: `src/game/gtaFm.test.ts`, `src/game/gtaFmPhysics.test.ts`
- Katalog: `src/data/catalog.ts`
- Auth/Portal (unverändert): `server.ts`, `src/server/vercelApi.ts`, `src/server/store.ts`, `src/portal/apiClient.ts`, `src/App.tsx`

## Regel für den neuen Chat
Lies zuerst `AGENTS.md` und `CHAT_HANDOFF.md`. Arbeite auf Deutsch, kurz und direkt. Wenn du merkst, dass der Chat zu lang oder unwirksam wird, aktualisiere `CHAT_HANDOFF.md` und erzeuge selbstständig einen vollständigen Prompt für einen neuen Chat – inklusive der Regel, dass der neue Chat das genauso wiederholt.
