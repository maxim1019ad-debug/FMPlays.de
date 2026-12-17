# CHAT-HANDOFF – FMPlays

> Dieser Stand wird bei jeder Chat-Übergabe aktualisiert. Ein neuer Chat liest zuerst `AGENTS.md` und diese Datei und führt die Übergabe-Regel genauso fort.

## Aktueller Auftrag
1. GTA FM realistisch ausbauen: v1.5 = Stadt-Map mit Drift-Gelände & Speedway, BMR 336i + Volt E; v1.6 = Motorrad/Motocross „MX 450“ + Checkpoint-Rennen mit Bestenliste; v1.7 = NPC-Verkehr auf dem Südring + Kurierfahrt (Liefermission) (abgeschlossen).
2. GTA FM bleibt vorerst nur für Admins betretbar (Admin-Gate unverändert).
3. Vercel Hobby: weiterhin nur eine gebündelte Serverless Function (`api/index.ts`).
4. Nichts Bestehendes kaputt machen: Login, Neon-DB, Profile, Admin, V1.3, V1.4, Hill Climb.

## Diese Runde umgesetzt (v1.7)
- **Version**: `GTA_FM_VERSION = 'v1.7'` in `src/data/gtaFm.ts`.
- **NPC-Verkehr** (`src/game/gtaTraffic.ts`, neu; Test `src/game/gtaTraffic.test.ts`, neu)
  - Zwei Ringe auf freien Straßen (Rechtsverkehr, Spur 2 m neben der Mitte): `south-ring-cw` [(-78,82),(78,82),(78,130),(-78,130)] und `south-ring-ccw` [(82,78),(-82,78),(-82,134),(82,134)]. Die Straßen x=0 und z=0 bleiben außen vor, weil dort parkende Autos die Spuren blockieren.
  - 8 feste Seeds (abwechselnd cw/ccw); im Spiel 4 (Low) / 6 (Normal) / 8 (High) Autos; GLB-Modelle der bestehenden CC0-Autos (`car-2`, `car-3`, `car-4`, `car-5`, `car-7`, `car-9`) mit Lackfarbe, prozeduraler Fallback.
  - `stepGtaTraffic(cars, dt, obstacles)`: reine Logik; bremst vor Kurven (Corner-Speed 5,2 m/s), vor anderen Autos (Sichtkegel) und vor dem Spieler (Radius 1,3 im Auto / 0,5 zu Fuß); `getGtaTrafficColliders` liefert AABBs für die Spielerfahrzeug-Physik (harte Kollider, Auffahrschutz). Zu Fuß sind Verkehrsautos Ghost (kein Blockieren). Kein Spurwechsel.
  - Im Spiel (`GtaFmGame.tsx`): Verkehrsautos synchron bewegt, auf der Minimap farbige Punkte.
- **Kurierfahrt / Liefermission** (`src/data/gtaFm.ts`, `GtaFmGame.tsx`, `gtaFmAudio.ts`, Test in `src/game/gtaFm.test.ts`)
  - `GTA_DELIVERY_MISSION_ID = 'first-contact'`, `GTA_DELIVERY_TIME_LIMIT_SEC = 150`, `GTA_DELIVERY_STORAGE_KEY = 'fmplays_gta_fm_delivery_v17'`, `GTA_DELIVERY_STOPS`: Hafen-Promenade (0,-28, blau) → East Mall (80,100, pink) → Speedway-Einfahrt (64,136, gelb), Radius 7.
  - Logik: `createGtaDeliveryState`, `startGtaDelivery`, `getGtaDeliveryStop`, `stepGtaDelivery` (Timer, Stopps in Reihenfolge, `finished` mit `totalTime`, `failed` bei 0 s), `formatGtaDeliveryTime`, `load/saveStoredGtaDeliveryBestMs`.
  - Mission am Kontakt-HQ: `GTA_SPOTS` mission-board umbenannt („Kurierfahrt annehmen“, Dialog mit 3 Stopps/150 s). Interaktion startet die Mission (wenn nicht aktiv) und zeigt eine Anleitung; bei laufender Fahrt einen Hinweis mit nächstem Stopp/Restzeit. `progress.activeMissionId` wird beim Start auf `'first-contact'` gesetzt und bei Ende/Fehlschlag auf `null`.
  - HUD: Desktop-Panel `gta-fm-delivery-hud` unter der Orts-Karte (Stopp X/3, nächster Stopp, Timer, Distanz in m, Bestzeit), Handy-Banner `gta-fm-delivery-hud-compact` oben (weicht dem Renn-HUD aus: `top-28` wenn Rennen läuft, sonst `top-14`), Toast `gta-fm-delivery-toast` (2,2 s), Ergebnis-Overlay `gta-fm-delivery-result` (Erfolg: Lieferzeit, Bestzeit, „Neue Bestzeit!“; Fehlschlag: „Zeit abgelaufen“, Tipp + Stopps; Buttons „Nochmal liefern“/„Schließen“). Unterbrochener Zustand nach Reload: Hinweis „Kurierfahrt unterbrochen – am Kontakt-HQ neu starten.“
  - 3D: `deliveryMarker` (Lichtsäule, 2 Ringe, Schild mit Stoppname, „Kurierfahrt · Stopp X/3“) am aktiven Stopp, auf Minimap pulsierende Raute.
  - Sounds (`gtaFmAudio.ts`): `playDeliveryStop`, `playDeliveryComplete`, `playDeliveryFailed`.
- **Doku/UI**: `src/data/catalog.ts` (Beschreibung, Roadmap-Ziel und Highlights um Verkehr & Kurierfahrt erweitert).

## Verifikation
- `npx tsc --noEmit` grün.
- `node --import tsx --test "src/**/*.test.ts"` → 82/82 grün (77 alte + 4 Verkehrstests + 1 Kurierfahrt-Test).
- `npm run build` grün (nur eine Function, Vite-Bundle gebaut).
- Browser-Check (Preview, Low-Spec, Admin `gtatestadmin`): GTA FM v1.7 geladen; NPC-Autos auf Minimap als farbige Punkte auf dem Südring sichtbar; am Kontakt-HQ „Kurierfahrt annehmen“ geklickt → Dialog „Kurierfahrt gestartet! … Hafen-Promenade → East Mall → Speedway-Einfahrt … 150 Sekunden“, HUD „KURIERFAHRT · Stopp 1/3 · Hafen-Promenade · 02:28.65 · 25 m · Best --:--.--“; zu Fuß zum Hafen gelaufen → 3D-Lichtmarker + Schild „Hafen-Promenade · KURIERFAHRT · STOPP 1/3“ sichtbar; Stopp ausgelöst → HUD „Stopp 2/3 · East Mall · 02:11.55 · 146 m“, Minimap-Raute umgezogen; Konsole ohne App-Fehler (nur Vite-HMR-WebSocket-Timeout + WebGL-ReadPixels-Warnungen).
- Nicht geprüft: Ergebnis-Overlay im Browser (Erfolg/Fehlschlag nur per Logik-Tests), kompletter 2-Stopp-Restlauf, Verkehrsauto aus der Nähe im 3D (nur Minimap + Logik-Tests), hörbarer Sound, Handy-Ansicht, echte Neon-DB.

## Nächste Schritte / Offen
1. GTA FM: Verfolgungsmission, Heat/Polizei-Grundlage (Fahndungsstufe, Polizei nutzt Verkehrslogik), mehr Verkehrsstraßen (x = 0 / z = 0 sind durch parkende Autos blockiert – ggf. Parkbuchten/Spuren anpassen).
2. GTA-Multiplayer als Ghost-Multiplayer über die bestehenden HTTP-Räume (`docs/GTA_PLAN.md`).
3. Browser-Check auf dem Handy (Touch-Steuerung, Mobile-Menü) und komplette Kurierfahrt/2-Runden-Rennen im Browser (prüft Overlays + POST aus dem Client).
4. Admin-Beta-Gate erst öffnen, wenn alles sauber läuft.

## Wichtige Befehle
- Typecheck: `npx tsc --noEmit`
- Tests: `node --import tsx --test "src/**/*.test.ts"`
- Build: `npm run build`
- Dev-Server: `PORT=3004 ADMIN_SETUP_CODE=localtest-admin-123 SESSION_SECRET=localtest-secret FMPLAYS_DATA_DIR=/tmp/fmplays-dev-gta __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=imzntqs84o-3004.agent37.app npm run dev`
- Push-Ziel: `main` (Vercel deployt automatisch; nur eine Serverless Function `api/index.ts`).

## Wichtige Dateien
- GTA: `src/components/GtaFmGame.tsx`, `src/data/gtaFm.ts`, `src/game/gtaTraffic.ts`, `src/game/gtaFmPhysics.ts`, `src/game/gtaFmAudio.ts`, `src/game/gtaFmModels.ts`, `src/game/gtaFmSceneTextures.ts`, `public/assets/gta/`, `docs/GTA_PLAN.md`
- GTA-Bestenliste: `src/server/gtaLeaderboard.ts`, `server.ts` (Dev-Routen), `src/server/vercelApi.ts`, `src/portal/apiClient.ts`
- Tests GTA: `src/game/gtaFm.test.ts`, `src/game/gtaFmPhysics.test.ts`, `src/game/gtaTraffic.test.ts`, `src/server/gtaLeaderboard.test.ts`
- Katalog: `src/data/catalog.ts`
- Auth/Portal (unverändert): `server.ts`, `src/server/vercelApi.ts`, `src/server/store.ts`, `src/portal/apiClient.ts`, `src/App.tsx`

## Regel für den neuen Chat
Lies zuerst `AGENTS.md` und `CHAT_HANDOFF.md`. Arbeite auf Deutsch, kurz und direkt. Wenn du merkst, dass der Chat zu lang oder unwirksam wird, aktualisiere `CHAT_HANDOFF.md` und erzeuge selbstständig einen vollständigen Prompt für einen neuen Chat – inklusive der Regel, dass der neue Chat das genauso wiederholt.
