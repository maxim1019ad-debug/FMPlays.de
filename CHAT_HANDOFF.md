# CHAT-HANDOFF – FMPlays

> Dieser Stand wird bei jeder Chat-Übergabe aktualisiert. Ein neuer Chat liest zuerst `AGENTS.md` und diese Datei und führt die Übergabe-Regel genauso fort.

## Letzte Runde umgesetzt: Luft- und Wasserfahrzeuge (v2.8)
- **Neue Module** `src/webgta/airwater/`: `airwaterData.ts` (Specs, Spawns, Helipads, Piste, Rennen, NPC-Daten), `boatPhysics.ts` (Auftrieb, Wellen, Neigung, Gischt/Kielwasser, Ufer-/Stegkollision), `flightPhysics.ts` (`PlanePhysics` Abheben ab `liftOffSpeed`, Strömungsabriss, Landung Boden/Wasser, `HeliPhysics` Kollektiv/Rotor/Höhe halten/Trimmung/Rotor-Schatten), `raceLogic.ts` (Boots- & Luftrennen, Bestzeiten), `AirWaterAudio.ts` (Web Audio aus vorhandenen CC0-Samples), `AirWaterRigs.ts` (Code-Modelle für Speedboat, Segelboot, Jetski, Propellerflugzeug, Wasserflugzeug, Helikopter, Piste/Helipads/Bojen, Renn-Ringe, NPC-Boote/-Flugzeug, LOD), `AirWaterSystem.ts` + `airwater.css` (HUD mit Höhenanzeige, Touch-Knöpfe, Ein-/Aussteigen, Kamera), `airwater.test.ts` (12 Tests).
- **Fahrzeuge:** Speedboat/Segelboot/Jetski an Hafenstegen (-228/-66/-400, z≈752) und Lagune (Speedboat, Jetski); Helikopter an Helipads Flughafen (88,-656) und Lagune (280,650); Propellerflugzeug auf neuer Nordpiste (x -120..120, z -690..-668, y 0,05) bei (-104,-679); Wasserflugzeug im Hafenbecken (-300,758). Einsteigen mit F (Steg/schwimmend/Piste/Helipad), Aussteigen ins Wasser/auf Steg, Absprung in der Luft nutzt bestehenden Fallschirm (`launchAirborne`, K). Rennen starten automatisch am ersten Checkpoint, Belohnung 600 $ (Boot) / 900 $ (Luft) über `addCash` + Save.
- **Modelle:** sauber aus Code gebaut (Three.js PBR, `AirWaterRigs.ts`), weil CC0-Quellen (Poly Pizza, Kenney) aus der Sandbox HTTP 403 lieferten; keine neuen Asset-Dateien, Downloadgröße bleibt klein. Wiederverwendete Klänge: `aircraft_heli.mp3`, `aircraft_plane.mp3`, `engine_car_2.mp3`, `wind.mp3`. Quellen in `public/assets/webgta/NOTICE.md`.
- **Integration:** `main.ts` (AirWaterSystem nach `ui` erzeugt, `onEnterVehicle` prüft zuerst Boote/Fluggeräte, `fixedUpdate`, Update-Zweig für aktive Luft-/Wasserfahrzeuge mit eigener Kamera/HUD, Fokus/Navi/Statistik, `leaveVehicle`, Debug `window.__webgta.airwater`, `dispose`), `save/SaveManager.ts` (additiv `airwater`: `boatRaceWins`, `airRaceWins`, `boatRaceBestSec`, `airRaceBestSec`, `completed`, `updateAirwater`, alte Saves kompatibel), `ui/content.ts` (Version `v2.8`, Tutorials/Steuerungshilfe Boote/Heli/Flugzeuge; auf v2.7 des Jobs-Chats aufgesetzt).
- **Tests:** `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 536/536 grün, `npm run build` grün; Browser-Test `e2e/webgta-airwater.mjs` 34/34 grün (390x844 & 844x390: Version v2.8, Boot am Steg einsteigen + fahren + Bootsrennen starten, Heli am Helipad abheben + vorwärts fliegen + Höhenanzeige, keine JS-Fehler). Screenshots `docs/webgta-airwater-boot-390x844.png`, `-heli-390x844.png`, `-boot-844x390.png`, `-heli-844x390.png`. `e2e/webgta-grafik.mjs`/`webgta-polizei.mjs`/`webgta-fahrzeuge.mjs`/`webgta-jobs.mjs` auf v2.8 angepasst.
- **Offen:** echte Handy-FPS nicht gemessen; Browser-Test lief mit Software-Renderer (Headless); Kapern fremder NPC-Boote nicht vorgesehen (nur die eigenen Boote/Fluggeräte am Steg/Helipad); Platform/Shop-Verkauf von Booten/Flugzeugen noch nicht im Autohaus; Wasserflugzeug-Landung auf Lagune nicht im Browser getestet (nur Unit-Test); Kollisionsboxen für Fußgänger/Autos mit Booten nicht ergänzt.

## Letzte Runde umgesetzt: Grafik-Runde 2 – HDRI, Reflexionen, Materialien (v2.5)
- **Neue HDRIs (Poly Haven, CC0, 1k, gesamt ca. 5,5 MB):** `public/assets/webgta/hdri/sky_sunset_1k.hdr` (venice_sunset) und `sky_overcast_1k.hdr` (kloppenheim_05_puresky); dazu weiter `sky_day_1k.hdr` und `sky_night_1k.hdr`. In `public/assets/webgta/NOTICE.md` dokumentiert.
- **Umgebungsauswahl:** neu `src/webgta/gfx/environmentSelect.ts` (rein, getestet: `selectEnvironment({nightFactor, sunAltitude, gloom, hdri})` → `day|sunset|night|overcast|null`; Nacht → night, Regen/Bewölkt (gloom ≥ 0,45) → overcast, tiefe Sonne → sunset, sonst day; Low (`hdri:false`) → null = 1×1-Umgebungsfarbe). `Environment.ts` lädt vier PMREM-Karten, Fallback Sky-Bake je Karte, `setPreset()` schaltet HDRI zur Laufzeit an/aus, `scene.environmentIntensity` aus `envIntensity` (1 / 0,9 / 1,05 / 1,15).
- **Reflexionen:** neues Preset-Feld `materialReflection` (0,45 / 0,75 / 1,0 / 1,2) + `godRays` (Hoch/Ultra). `WorldMaterials.setReflectionScale()` skaliert envMapIntensity (Fahrbahn, Fassaden, Fenster, Schaufenster, Pfützen, Wasser), `CarVisuals.setReflectionScale()` skaliert NPC-Autolack/Glas. Nasse Schaufenster spiegeln stärker.
- **Wasser/Schaum:** 512-px-Wassernormalmap mit mehr Wellenzügen, leichte Wellen-Dynamik in `updateWater`, zweiter breiterer Schaum-Saum (`foamWide` / `BayFoamWide`), bessere Schaumtextur (512×128).
- **Himmel:** leichte God-Rays bei tief stehender Sonne (`SkyDome.setGodRays`, nur Hoch/Ultra).
- **Neue Textur:** `public/assets/webgta/real/textures/Asphalt031/` (ambientCG Asphalt031, CC0, 2K-WebP) als Fahrbahnbelag, Fallback Asphalt012; in `realAssets.ts` und `NOTICE.md`/`real/NOTICE.md` ergänzt.
- **Version:** `WEBGTA_VERSION = 'v2.5'` (`ui/content.ts`, main hatte v2.4 durch den Polizei-Chat), Start-/Pausenmenü zeigen v2.5; `e2e/webgta-grafik.mjs` und `e2e/webgta-polizei.mjs` erwarten v2.5.
- **Tests:** `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm run build` grün, `npm test` grün (neu: `gfx/environmentSelect.test.ts`, `gfx/Materials.test.ts`). Browser: `e2e/webgta-hdri.mjs` 18/18 grün (390x844 & 844x390, alle vier HDRIs HTTP 200, Tag/Sonnenuntergang/Nacht/Regen, Niedrig ohne HDRI, keine JS-Fehler), `e2e/webgta-grafik.mjs` 38/38 grün. Screenshots `docs/webgta-vorher-{hoch,niedrig}-*.png`, `docs/webgta-nachher-{hoch,niedrig}-*.png`, `docs/webgta-hdri-{tag,sonnenuntergang,regen}-*.png`.
- **Offen:** echte Handy-FPS/Messung auf Gerät; Browser-Screenshots liefen mit Software-Renderer und ohne Raster-Texturen (WebP/PNG im Test abgekürzt, HDRIs echt geladen).


## Letzte Runde umgesetzt: Polizei-Ausbau (v2.4, auf main)
- **Neue Module** `src/webgta/police/`: `evade.ts` (Sichtkegel, Flucht-Plan, Heli hält Fahndung), `onFoot.ts` (Aussteigen, Sprint, Schießen, Ecken-Ausweichen, Busted-Timer), `PoliceHeli.ts` (Code-Modell mit Rotor, Kufen, Suchscheinwerfer), `improvements.test.ts`; `src/webgta/vehicle/tires.ts` (Plattfuß: Reifen-Treffer, Tempo/Antrieb/Seitenzug).
- **Polizei** (`police/PoliceSystem.ts`): Beamte steigen aus Streifenwagen aus und jagen zu Fuß (sprinten kurz, weichen Ecken aus), schießen ab 2 Sternen, sind tötbar (Ragdoll + Waffen-Drop mit Munition), Busted unverändert über Timer. Heli ab 4 Sternen hält die Fahndung oben, bis der Spieler untertaucht (Gebäude/Deckung/Auto wechseln). Sichtkontakt erhöht Hitze langsam (0,55/s), schnelle Flucht ohne Heli kühlt 2,2× schneller. Sichtkegel auf der Minimap. Reifen platt schießen bei Polizei- und Spielerautos (Fahrphysik: langsamer, Seitenzug, Qualm/Funken, plattes Rad sichtbar).
- **UI/Version**: `WEBGTA_VERSION = 'v2.4'` (Start/Pause), `Minimap.setSightCones`, `Hud/GameUi.setPoliceSight`; Doku `docs/WEB_GTA_SPIELANLEITUNG.md` Abschnitt Polizei/Fahndung.
- **Screenshots**: `docs/webgta-polizei-390x844.png`, `docs/webgta-polizei-844x390.png`; Browser-Test `e2e/webgta-polizei.mjs` (Cloud-Browser geprüft: v2.4, 4★, Heli, Kegel, Reifen platt, Beamte zu Fuß, Busted).
- **Checks**: `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 495/495 grün, `npm run build` grün.
- **Offen**: Traffic-NPC-Autos (nicht Polizei/Spielerautos) bekommen keine platten Reifen; Heli nur Code-Modell (kein GLB-Asset); echte Handy-FPS nicht gemessen.


## Letzte Runde umgesetzt: In-Game-Handy (ab v2.3)
- **Neue Module** `src/webgta/phone/`: `phoneState.ts` (reiner Zustand: 7 Apps, Nachrichten-Skripte, Kontakte, Badge, Wegpunkt, Auto-Rufen-Planung, Transaktionen, Sanitize), `PhoneUi.ts` + `phone.css` (Smartphone-Panel, Homescreen + Apps Karte/Missionen/Nachrichten/Auto rufen/Kontakte/Einstellungen/Bank, ESC/Zurück, 390x844 & 844x390), `phoneState.test.ts`.
- **Integration:** `main.ts` (H-Taste zu Fuß + HUD-Knopf „Handy“ mit Badge, Wegpunkt als Navi-Ziel, Auto rufen zur nächsten Straßenkreuzung mit 2,4 s Wartezeit, Missionen/Story-Modell, Teleport „Zum Start“ nutzt Story-Ziel), `GameUi.ts`/`Hud.ts`/`ui.css` (Handy-Overlay, Eingaben/Touch gesperrt, Top-Left-Knöpfe umbrechen auf Handy), `events.ts` (`onCashTransaction`), `SaveManager.ts` (additiv `phone`, `updatePhone`, SAVE_VERSION bleibt 2), Geldbuchungen in Shops/Autohaus/Interiors/MissionSystem/Extras + Strafen über `onWantedOutcome`.
- **Version:** `WEBGTA_VERSION = 'v2.3'` (main hatte bereits v2.3 durch den Grafik-Chat; neue Version bleibt die höchste). Doku `docs/WEB_GTA_SPIELANLEITUNG.md` (Handy-Abschnitt, Taste H; im Auto bleibt H Hupe).
- **Tests:** `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` grün, `npm run build` grün, `e2e/webgta-phone.mjs` 48/48 grün (390x844 und 844x390, Screenshots `docs/webgta-handy-*.png`).
- **Offen:** kein eigener Test für echtes Mobilgerät; Auto rufen nur zu Fuß/in der Nähe getestet; Handy-Taste H im Auto bewusst Hupe gelassen (Handy-Knopf nutzen).

## Vorherige Runde umgesetzt: Fußgänger-NPCs mit Dialogen (v1.7)
- **Neue Module** `src/webgta/npc/`: `npcData.ts` (15 Figuren mit Kleidung, Beruf, Alltag, Dialogen, 5 mit Tipps), `dialogueState.ts` (reiner Dialog-Zustand), `npcSim.ts` (Gehweg-Runden, Ampeln, Gruppen, Kiez am Abend, Schauen/Ausweichen/Erschrecken), `NpcSystem.ts` (Three-Anbindung, echte Modelle aus `public/assets/webgta/characters/pedestrians.glb`, Arme aus T-Pose abgesenkt, Lauf-/Steh-/Redegesten), `NpcDialogueUi.ts` + `npcDialogue.css` (Panel mit Porträt, 2–3 Antworten, Beenden; Touch-Knöpfe werden im Gespräch ausgeblendet).
- **Integration:** `main.ts` (E-Taste/Button, Debug `__webgta.npcs`, Panik bei Schüssen), `GameUi.setDialogueBlocking`, `SaveManager` additiv `npcs: { met, completed, gifts }` (`nebelhafen.save.v1` lädt weiter), Version `v1.7`, Doku `docs/WEB_GTA_SPIELANLEITUNG.md`.
- **Tests:** `src/webgta/npc/*.test.ts` (Daten, Dialog-Zustand, Nähe/Reaktionen, Save).
- **Screenshots:** `docs/webgta-npc-390x844-*.png`, `docs/webgta-npc-844x390-*.png`.
## Tages-Volltest Web GTA (auf main mit v1.9 gemergt)
- **Bugs gefixt**:
  1. **Hochformat-Mission per Tap nicht startbar** (seit Navi-Commit): `.wg-navi` (z32) lag über `.wg-mission-hint` (z30, in `#webgta-app`). Fix in `ui.css`: `@media (max-width: 720px) and (orientation: portrait)` schiebt `.wg-mission-hint, .wg-shop-hint, .wg-extra-hint` über den Navi+Minimap-Stapel (`bottom: calc(max(16px, env(safe-area-inset-bottom)) + 140px + 124px + 6px + 96px + 12px)`). In 844x390 und Desktop war der Hinweis frei.
  2. **Tutorial-Schließen zu klein**: `.wg-tutorial__close` war 37x23 px (< 44 px Touch-Ziel) → `min-width:44px; min-height:44px` in `ui.css`.
  3. **Medkit-Taste M wirkungslos zu Fuß**: `GameAudio.onKeyDown` (Capture, `stopImmediatePropagation`) fing `KeyM` überall als Master-Mute ab. Fix: `KeyM` nur im Fahrzeug abfangen (Ton stumm), zu Fuß an `InputManager` (Medkit) durchlassen (`src/webgta/audio/GameAudio.ts`).
- **Version**: `WEBGTA_VERSION` blieb beim Rebase auf dem neueren Stand `v1.9` (nicht auf v1.7 zurückgesetzt).
- **Tests**: neu `src/webgta/ui/mobileLayout.test.ts` (Version passt zu v1.x, Portrait-Regel gegen Navi-Überlappung, Hinweise >= 44 px); neu `e2e/webgta-daily.mjs` (Tages-Volltest 390x844, 844x390, Desktop; 48 Checks: Start/Menüs/Version/Pause/Speichern/Neustart, Freies Spiel inkl. Sprint, Springen, Ducken-Umschalten, Deckung rein/raus, Schwimmen/Tauchen, Medkit aufsammeln+heilen per M, Wasted, Busted, Fallschirm, Navi/Route/Karte B, Mission per Tap starten + abschließen inkl. Belohnung, Läden mit Tür/Theke/Verlassen, Autohaus kaufen/verkaufen 60 %/letztes Auto gesperrt, Wohnung kaufen/betreten/schlafen/Waffenschrank/verlassen, Story 3 Kapitel + 2 Entscheidungen + Ende „Kronzeuge“ + Galerie, Layout >= 44 px/keine Überlappung/kein Querscrollen, keine JS-Fehler/404). Blockiert Bildassets, Software-Renderer-tauglich.
- **MP mit zwei Tabs** (Headless, `--disable-features=WebRtcHideLocalIpsWithMdns`): Host-Lobby zeigt sofort 1/4, Beitritt → 2/4, Bereit/Start, beide im Auto, Chip „MP 2/4“, Verlassen → Toast + Einzelspieler-Pause, Host wieder 1/4. Fremde Autos nicht visuell gemessen.
- **Ergebnis nach Rebase auf main (v1.9)**: `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 444/444 grün, `npm run build` grün, `e2e/webgta-daily.mjs` 48/48 grün.
- **Ehrlich offen**: echtes Handy + echte FPS; Taxi, Kiezpakete, Klettern/Vaulten, Deckung blind/gezielt feuern und Story-Teleport ins Auto bei Fahr-Missionen nicht im Daily-Skript; Story-Missionen im Test per Bus-Event abgeschlossen (echter Abschluss bei Nachtkurier per Fahrzeug-Teleport an Checkpoints geprüft).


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
