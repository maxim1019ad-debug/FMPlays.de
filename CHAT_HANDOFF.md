# CHAT-HANDOFF – FMPlays

> Dieser Stand wird bei jeder Chat-Übergabe aktualisiert. Ein neuer Chat liest zuerst `AGENTS.md` und diese Datei und führt die Übergabe-Regel genauso fort.

## Letzte Runde umgesetzt: Korrektur Story-Teleport (nur zum Start) + Version v1.6
- **Teleport**: Setzt den Spieler jetzt IMMER an den **Start** der aktuellen Mission bzw. des Story-Beats (`NavTarget.start`), nie an Ziel/Checkpoint. Fahr-Missionen (Rennen, Flucht, Kurier, Verfolgung, Heisse Ware) → passendes Fahrzeug am Missionsstart; Fuß-/Kapitelziele → zu Fuß am Start. `planTeleport` nutzt `target.start` (Fallback Ziel), Start-Blickrichtung aus Mission. `MissionSystem.getNavigationTarget` liefert zu jedem Ziel den passenden `start`; `storyTargets.getStoryBeatTarget` ebenso (Mission yaw). Navi (Route, Marker, „Ziel … dann …“) bleibt unverändert zum Ziel führend.
- **Texte**: HUD-Knopf „Zum Start [T]“ bzw. „Zum Missionsstart [T]“, Story-Missionsfenster „Zum Missionsstart“, Hinweis „Zum Start teleportiert: …“. Doku `docs/WEB_GTA_SPIELANLEITUNG.md` angepasst.
- **Version**: `WEBGTA_VERSION = 'v1.6'` in `ui/content.ts`, sichtbar im Startmenü („NEON BAY v1.6“) und Pausenmenü („Pause v1.6“).
- **Checks**: `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 433/433 grün (angepasste `nav/teleportPlan.test.ts` für Fuß-, Fahrzeug- und Kapitelstart), `npm run build` grün. Browser 390x844: Startmenü/Pause zeigen v1.6; Kapitelstart-Teleport landet zu Fuß am Kurierstand (-159,-77); bei Nachtkurier zeigt der Knopf „Zum Missionsstart [T]“ (44 px), Teleport setzt den Kestrel an den Missionsstart (-155,-77), Checkpoint-Index bleibt 0, Navi zeigt weiter „Ziel: 325 m …“. Screenshot `docs/webgta-navi-390-teleport-start.png`.

## Runde davor umgesetzt: Web-GTA Navi (A*-Route) + Story-Teleport
- **Neu** (`src/webgta/nav/`): `navTypes.ts`, `routePlan.ts` (A* über den Straßengraphen, Routenlinie, Entfernung, Fahrt-/Gehzeit, nächste Abbiegung), `teleportPlan.ts` (Teleport-Planung zu Fuß/Fahrzeug), `NaviMarker.ts` (schwebender 3D-Marker mit Entfernungsschild), `NaviSystem.ts` (Route/HUD-Zustand/Marker), `routePlan.test.ts`, `teleportPlan.test.ts`. Dazu `src/webgta/story/storyTargets.ts` (Kapitelanker + Missionsstart-Ziele) und `src/webgta/ui/BigMap.ts` (große Karte, ganze Stadt, Route).
- **Navi**: echte Straßenroute als türkise Linie auf Minimap + großer Karte, 3D-Marker „ZIEL · 320 m“, Navi-Panel (Entfernung, „dann links/rechts“, Fahrt-/Gehzeit-Schätzung). Gilt für aktive Missionen, Story-Beats und freies Spiel (`MissionSystem.getNavigationTarget`, `StoryDirector.getNavigationTarget`). Große Karte per HUD-Knopf „Karte“ oder Taste **B** (ESC/B schließt).
- **Teleport (nur Story-Modus)**: Knopf „Zum Ziel teleportieren“ im Navi-Panel (>= 44 px) und im Story-Missionsfenster, PC-Taste **T**; kurze helle Überblendung, kein Schaden, Kamera ausgerichtet. Fußziele: Spieler am Ziel; Fahrziele: passendes Fahrzeug (Vipera RS / Kestrel) direkt am Ziel, Spieler sitzt drin; Heisse Ware nutzt den bestehenden Vipera RS; Schattenfahrt zielt auf den Zielwagen. Kapitel-/Beat-Ziele und Free Roam funktionieren ebenfalls.
- **Geändert**: `Minimap.ts` (`setRoute`, `viewSpanMeters`, `fixedCenter`), `Hud.ts` (Navi-Panel, Teleport-Knopf, Karte-Knopf, Überblendung), `GameUi.ts` (Durchreichungen, Taste B, ESC schließt Karte), `MissionSystem.ts` (`getNavigationTarget`), `StoryDirector.ts`/`StoryUi.ts` (Teleport-Callback + Knopf), `main.ts` (NaviSystem, Teleport-Ausführung, Taste T, `__webgta.navigation`), `ui.css`, `StoryUi.css`, `docs/WEB_GTA_SPIELANLEITUNG.md` (Navi/Teleport/Karte, Taste B/T).
- **Checks**: `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 420/420 grün, `npm run build` grün. Browser-Check 390x844 und 844x390: Navi-Panel + Route (Minimap + große Karte) + 3D-Marker („ZIEL · 40 m“), Story-Teleport zu Fuß (Kapitelanker: x -159, z -77, 4 m vom Ziel), Fahr-Teleport bei „Nachtkurier“ (Kestrel am Checkpoint, Mission lief weiter zum nächsten Checkpoint), Teleport-Knopf 204x44 px, Touch-Knöpfe nicht überlagert, kein horizontales Scrollen. Screenshots `docs/webgta-navi-*.png`. Nicht im Browser geprüft: Teleport bei allen 5 Missionen im echten Spielverlauf (nur Nachtkurier live, Rest per Logik/Screenshots), hörbarer Sound, echtes Handy.

## Runde davor umgesetzt: Web-GTA-Story-Modus (3 Kapitel, 2 Entscheidungen, 3 Enden)
- **Neue Dateien** (`src/webgta/story/`): `storyTypes.ts`, `storyData.ts`, `storyState.ts` (Reducer, `resolveEnding`, `sanitizeStoryState`, `migrateStorySave`), `StoryDirector.ts`, `cutscene.ts` (`CutsceneCamera`), `ui/StoryUi.ts` + `ui/StoryUi.css`.
- **Inhalt** (`storyData.ts`): Kapitel 1 „Ankunft in Neon Bay“ – Nachtkurier (Mara); Kapitel 2 „Offene Rechnungen“ – Schattenfahrt, Heisse Ware, Entscheidung bei Kalle (decken/verpfeifen); Kapitel 3 „Letzte Runde“ – Kuestenjagd, Schmutzige Fracht, finale Entscheidung (aussage/krone/flucht).Enden: `kronzeuge` (verpfeifen+aussage), `neon-koenig` (decken+krone), `nachtfalter` (alle übrigen, auffangend). Je Kapitel 2–3 Kamerabewegungen, Kapitelkarten 2,6–3,0 s, Radio-Beats.
- **Director**: genau ein aktiver Beat, einziges `finishScene()`; „Weiter“ und „Überspringen“ laufen darüber; Missionen über `MissionSystem.startMission` + `onMissionUpdate`; Free Roam per „Später (Free Roam)“/Pill; nach 2 Fehlversuchen „Mission überspringen“; speichert nur an Beat-Grenzen (`save.updateStory` + `save.save('story')`).
- **Save**: `SAVE_VERSION = 2`; `migrateSave` migriert v1→v2 und erhält unbekannte Felder (inkl. garage/tuning/carView); `sanitizeSave` behält unbekannte Felder; bereits erledigte Missionen werden als erledigte Beats übernommen; `GameSave.story`.
- **Menüs**: Start- und Pausenmenü haben „Story fortsetzen“ und „Enden-Galerie“; `GameUi` verdrahtet beides, `main.ts` bindet `StoryDirector` ein (Update, Cutscene-Kamera nach Kamera-Blend, Reset/Restore-Sync, Debug-Handle `__webgta.story`).
- **Tests**: `storyState.test.ts`, `storyData.test.ts`, `storyDirector.test.ts`, `saveMigration.test.ts`; Stand nach Rebase auf Multiplayer-Commit `7c09c8d`: `tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 381/381 grün, `npm run build` grün; Menü-Konflikt in `Menus.ts` mit beiden Bereichen (Story + Multiplayer) gelöst.
- **Browser-Check** (Preview-Browser, Software-GL ~1,6 fps, nur Story-UI/Layout geprüft): 390x844 und 844x390 – Startmenü (Buttons 44 px, kein horizontales Scrollen), „Story fortsetzen“, Kapitelkarte→Dialog/Radio, Missions-Panel, Free-Roam-Pill, 2 Fehlversuche→„Mission überspringen“, beide Entscheidungen, Ende „Kronzeuge“, Enden-Galerie, „Story neu spielen“; Konsole ohne App-Fehler. Screenshots: `docs/webgta-story-*.png`.
- **Nicht im Browser geprüft**: echte Missionen im Story-Durchlauf (Start per Knopf + Fahren; im Browser wurde der Abschluss per Bus-Event simuliert), Cutscene-Kamera-Bildwirkung im Detail, Touch-Bedienung auf echtem Handy, echte FPS/Performance.

## Runde davor: Autohaus "Autohaus Neon Bay" + begehbare Gebäude
- **Neu**: `src/webgta/gameplay/interiorData.ts` (reine Daten/Logik: 8 Gebäude, `InteriorSession`,
  Autohaus-Kauf/Verkauf mit 60 %, `AUTOHAUS_DISPLAY`), `Interiors.ts` (Türen in der Stadt, Schilder
  auf der Minimap, Innenräume als eigene Three.js-Szene bei Bedarf, Überblendung, E/Buttons,
  Innenraum-Kollision, Tür-/Schritt-Sounds, Theke öffnet Panels), `Autohaus.ts` (Ausstellung mit
  6 echten CC0-Autos + Preisschildern, Panel, `removeOwnedVehicle`), `interiors.css`, `interiors.test.ts`.
- **Geändert**: `main.ts` (Innenmodus: Stadt wird nicht gerendert/simuliert, Spieler-Kollision/Boden
  aus dem Raum, kein Auto drinnen, UI-Pose an der Tür, Debug `__webgta.interiors/autohaus`),
  `Shops.ts` (`doorMode`, `openShop`, `setInteriorMode`; Panels öffnen an der Theke), `SaveManager.ts`
  (`removeOwnedVehicle`: letztes Auto bleibt, Tuning wird entfernt), `Minimap.ts` (`setInteriors` +
  Schild-Symbole), `GameAudio.ts` (`isInterior`: harte Schritte, keine Stadt-Ambience/Radio-Nähe),
  `GameRenderer.ts` (`renderInterior`). Doku: `WEB_GTA_ARCHITECTURE.md`, `WEB_GTA_FEATURES.md`,
  `WEB_GTA_SPIELANLEITUNG.md`; Screenshots `docs/webgta-autohaus-*.png`, `docs/webgta-innenraum-844.png`.
- **Gebäude**: Schrauberei Kalle (-234, 200), Eisen & Oel (246, -196), Kuestenwurst (300, 648),
  Autohaus Neon Bay (-150.4, -280; Ausstellung auf dem Parkplatz x=-136, z=-296..-256), Lobby
  (-169.5, -200), Café Palmenhof (168.8, -180), Kneipe Zum Rostigen Anker (-200, 648), 24/7 Späti
  (40, -86.2). Keine Probefahrt (bewusst weggelassen). Keine neuen Binärdateien (0 MB).
- **Checks** (nach Rebase auf `origin/main` e2537c3 inkl. Story/Multiplayer):
  `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm run build` grün, `npm test` 388/388 grün. Browser (Cloud-Browser, Dev-Server 3029, 390x844 und 844x390):
  Autohaus betreten per E + per großem Button, Theke öffnet Panel, Vipera gekauft (Geld −4000,
  Garage + Vipera, gespeichert), verkauft (+2400), letztes Auto gesperrt, Verlassen per Button und
  per Tür, Werkstatt/Waffenladen/Imbiss-Panel an der Theke offen + ESC schließt, Kneipe/Lobby/Café/
  24/7 betreten/verlassen, F drinnen ohne Auto, „Weiter“ stellt Geld/Garage wieder her, Truhen-
  Positionen aller Türen kollisionsfrei. Nicht prüfbar: hörbarer Sound (headless), echte Handys,
  echte FPS (VM-Software-GL ~2–14 fps).
- **Hinweis**: Alte E2E-Skripte (`e2e/webgta-features.mjs`, `webgta-mobile.mjs`), die am Laden-Marker
  direkt das Panel erwarten, sind veraltet: E an der Tür betritt jetzt zuerst den Laden, das Panel
  öffnet an der Theke.

## Aktueller Auftrag (neu, Stand dieser Runde)
**Web GTA** – neues, eigenständiges Open-World-Browsergame im GTA-Stil auf **`/webgta`** (Phase 1 + 2 abgeschlossen, Phasen 3–5 offen bis „weiter“).
- Eigenständige Seite `web-gta.html` + `src/webgta/` (eigener Vite-Entry, eigener schlanker Bundle). GTA FM v1.7 bleibt unverändert.
- `vercel.json`: Rewrites `/webgta` und `/webgta/` → `/web-gta.html` vor dem SPA-Catch-all; weiterhin nur eine Function (`api/index.ts`).
- `vite.config.ts`: Multi-Page-Input `main` (index.html) + `web-gta` (web-gta.html).
- `package.json`: `cannon-es` als Dependency (für Physik-Props ab Phase 3/4), Scripts `typecheck:webgta`; `build` = `tsc --noEmit && tsc -p tsconfig.webgta.json --noEmit && vite build`.
- `tsconfig.webgta.json`: Strict-Mode nur für `src/webgta` (Root-tsconfig bleibt für Altcode locker).
- Doku: `docs/WEB_GTA_ARCHITECTURE.md` (Ordnerstruktur, Datenfluss, Moduldetails, Performance-Regeln).

### Phase 1 + 2 umgesetzt (`src/webgta/`)
- `main.ts` + `styles.css`: Bootstrap, Ladeoverlay, WebGL2-Fehleranzeige, HUD (FPS, Preset Low/Medium/High, Uhrzeit-Slider, Auto-Zyklus, Audio-Test), Debug-Handle `window.__webgta` (`getState`, `setTime`, `setPreset`).
- `core/EventBus.ts`, `core/events.ts`: typisiert `WebGtaEvents` (onVehicleEnter, onWantedChange, onMissionUpdate, onWeaponFire, onDamage, onTimeChange + Erweiterungen).
- `core/GameLoop.ts`: Fixed-Step 1/60 s, Delta-Clamp 0,1 s, max. 5 Schritte, `timeScale` (Slow-Mo), FPS/Frame-Ms.
- `core/InputManager.ts`: Aktionskarte (WASD, Shift, Space, C, E, F, R, 1–4, Q, H, Maus, Pointer-Lock, Rad), `wasPressed`, `endFrame`, Reset bei Blur.
- `core/AudioEngine.ts`: Web-Audio-Synthese (Motor-Voice nach RPM/Last, Reifen-Voice, Sirene Wail/Yelp mit Pan + Doppler-ähnlich, Schüsse, Explosion, Impact, UI, Pickup, Hurt, Wanted-Alarm, Wind/Regen-Ambience, Compressor).
- `gfx/noise.ts`, `gfx/dayCycle.ts`: Rausch-/Farbhelfer + Tag-/Nacht-Zyklus (Nacht, Morgengrauen, Morgen, Mittag, Golden Hour, Dämmerung; Tag = 1200 s; Nebel/Hemi/Key-Licht/Fenster-Glow/Exposure).
- `gfx/GraphicsPresets.ts`: Low (keine Schatten/Bloom, 256-px-Texturen) / Medium / High (2048-Schatten, volles Bloom) + Geräteerkennung.
- `gfx/ProceduralTextures.ts`: `TextureLibrary` mit Asphalt, Gehweg, Gras, 4 Fassadenstilen (Nachtfenster-Emissive, Balkone, Neon), 6 Ladenfronten, Neon-Schildern, Zebrastreifen, Fahrbahnlinien; Sobel-Normal-Maps; `dispose()`.
- `gfx/SkyDome.ts`: Shader mit Verlauf, Sonne, Mond, Sternen, FBM-Wolken, ACES/Colorspace-Chunks.
- `gfx/PostProcessing.ts`: RenderPass → UnrealBloomPass → OutputPass.
- `gfx/GameRenderer.ts`: WebGL2, ACESFilmic, PCFSoftShadowMap, Schattenkamera mit Texel-Snapping, FogExp2, Preset-Wechsel zur Laufzeit.
- `demo/ShowcaseScene.ts`, `demo/ShowcaseControls.ts`: Beispielblock (Asphalt, Gehweg, Gras, 4 Gebäude, Ladenfronten, Neon, Laternen mit Spotlight, Poller-InstancedMesh, PMREM-Sky-Umgebung) + Orbit-Kamera (Maus/Touch). Wird ab Phase 3 durch die echte Welt ersetzt.
- Tests (21 neu): `core/EventBus.test.ts`, `core/GameLoop.test.ts`, `core/inputBindings.test.ts`, `gfx/dayCycle.test.ts`, `gfx/graphicsPresets.test.ts`.
- Verifikation: `npx tsc --noEmit` grün, `tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 111/111 grün, `npm run build` grün (dist/web-gta.html + eigener web-gta-Bundle). Browser-Check (Preview High): Golden Hour, Nacht (Fenster, Neon, Laternen, Bloom), Morgen auf Low (ohne Schatten/Bloom) gerendert, keine Konsolenfehler; FPS ~10 im Headless-Software-GL der VM (nicht aussagekräftig für echte Geräte). Nicht geprüft: echte Handys, Hörbarkeit der Audio-Synthese, Preset-Wechsel High→Medium→High im Detail.

### Nächste Schritte Web GTA
1. Phase 3: Welt-Generator (Chunk-Stadt, 4 Distrikte, Straßennetz, Ampeln, Brücken, InstancedMesh-Props, zerstörbare Props), Player-Controller + Third-Person-Kamera.
2. Phase 4: Fahrzeuge (Arcade-Sim, realistische Rigs, Drift, Rauch/Explosion) + Verkehrs-/Fußgänger-KI (Staggered Updates).
3. Phase 5: Waffen/Kampf, Wanted/Polizei, Missionen (JSON), Minimap, HUD, LocalStorage-Save.
4. Danach Gesamt-Browser-Check auf Handy + Desktop.

### Letzte Runde: Echte 3D-Gebäude-Modelle statt prozeduraler Fassaden
- **Assets** (`public/assets/webgta/buildings/*.glb`, 31 Modelle, 34 MB): realistische Gebäude-Modelle von Mint (mint.gg), CC0 1.0, ohne Login geladen (Rohdownload ~75 MB, Texturen auf 1024/512 px JPEG verkleinert; JSON-Chunk mit Leerzeichen-Padding, sonst scheitert `JSON.parse` im GLTFLoader). Lizenz-/Quellentabelle in `public/assets/webgta/NOTICE.md`.
- **Zuordnung** (`src/webgta/world/buildingModels.ts`): `REAL_BUILDING_MODELS` mappt alle Stadtplan-Typen (`skyscraper-a..c`, `commercial-a..h`, `house-a..l`, `industrial-a..f`, `water-tower`, `container`) auf `bld-<typ>`; nur `chimney` und `tank` bleiben prozedural (`PROCEDURAL_BUILDING_KEYS`) – dafür gab es kein realistisch genuges CC0-Modell (Poly Haven hat nur modulare Fassaden, Mint/Grab3D nur Spielzeug-Optik).
- **LOD/Instancing**: `assets.ts` lädt die Modelle als `bld-…`; `assetLods.ts` (`applyBuildingLods`) erzeugt je Modell eine 12-Dreiecke-Kasten-LOD `bld-…-lod` mit Durchschnittsfarbe der Diffuse-Textur. `chunkBuilder.ts` instanziert volle Modelle und LODs parallel je Chunk (`buildingFull`/`buildingLod`, Kollisionsbox bleibt `BuildingSpec`), `world.ts` (`updateBuildingLods`/`setChunkLod`) zeigt volle Modelle nur in Fokusnähe (Chunk-Abstand ≤ 1,15), sonst die LOD – auch nach Chunk-Wechsel. Kai-Container nutzen das echte Container-Modell (eingefärbt). Wahrzeichen-Schriftzüge bleiben über `addBuildingNameSign`, prozedurale Wahrzeichen/Riesenrad/Kran unverändert.
- **Stadtplan**: `BEACH_MODELS` = Villen/Strandhaus/Mid-Century (`house-h..l`, `commercial-a/b`), „Polizei Hafenwache“ nutzt `commercial-f` (Polizeistation).
- **Tests**: neu `src/webgta/world/buildingModels.test.ts` (4 Tests: Abdeckung aller Stadtplan-Typen, gültige GLBs + Größenbudget, Asset-/LOD-Schlüssel, LOD-Vorlage). Stand: `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 300/300 grün, `npm run build` grün. Browser (High + Low, Dev-Server 3025): 0 fehlgeschlagene Assets, echte Modelle in Fokusnähe, LODs in Fern-Chunks, Low 9 Chunks / 21 volle + 22 LOD-Instanzen / ~311k Dreiecke / 131 Draw Calls. Screenshots: `docs/webgta-gebaeude-downtown.png`, `docs/webgta-gebaeude-palmenhain.png`, `docs/webgta-gebaeude-low.png`, `docs/webgta-gebaeude-spawn.png`.
- **Gesamtgröße** `public/assets/webgta` 86 MB (vorher 53 MB), `public/assets` ~104 MB (Ziel ≤ 150 MB).

## Frühere Aufträge (GTA FM, abgeschlossen)
1. GTA FM realistisch ausbauen: v1.5 = Stadt-Map mit Drift-Gelände & Speedway, BMR 336i + Volt E; v1.6 = Motorrad/Motocross „MX 450“ + Checkpoint-Rennen mit Bestenliste; v1.7 = NPC-Verkehr auf dem Südring + Kurierfahrt (Liefermission) (abgeschlossen).
2. GTA FM bleibt vorerst nur für Admins betretbar (Admin-Gate unverändert).
3. Vercel Hobby: weiterhin nur eine gebündelte Serverless Function (`api/index.ts`).
4. Nichts Bestehendes kaputt machen: Login, Neon-DB, Profile, Admin, V1.3, V1.4, Hill Climb.

## Letzte Runde umgesetzt: Ausbau Etappe 2 (Tribüne, Paddock, Promenade, Parks)
- **Speedway-Tribüne** (`GtaFmGame.tsx`, `gtaFmEnvironment.ts`): 4 PBR-Betonstufen mit Holzbänken, Stahlstützen, Wellblechdach (PBR `corrugated`), Schutzwand und gemaltem Schild „NEON BAY SPEEDWAY · TRIBÜNE · KURVE 4“ im Infield Süd (x 64..92, z 176..183); neue Betonfläche `speedway-fan-zone` in `GTA_ENV_GROUND_PATCHES`.
- **Paddock**: 4 Team-Zelte (Stofffarben Teal/Ocker/Ziegelrot/Grau/Beige, Stahlgestänge, Rück-/Seitenwände, Werkbänke, Werkzeugkisten, Team-Banner „TEAM 01..04“) auf dem Infield hinter der Boxenmauer (x 46/57/68/79, z 166.8); zwei neue Reifenstapel bei (40.6, 166.6) und (89.2, 166.6); **Race-Control-Turm** bei (92.8, 163) aus Beton, PBR-Glasaufsatz, Wellblechdach und Schild „RACE CONTROL“.
- **Promenade/Parks**: 10 Bogenlampen auf der Waterfront-Promenade (z = −37.0), je eine Parklaterne pro Stadtpark, 21 zusätzliche Blumen/Büsche an den Parkrändern.
- **Verschoben**: Baum (93, 181.5 → 99, 181.2), Busch (90, 183 → 96, 183) und Reifenstapel (83, 178.4 → 56, 179) weichen der Tribüne.
- **Tests**: `gtaFmEnvironment.test.ts` prüft weiterhin alle Platzierungen (keine Props auf Straßen/Speedway/Drift/Parkbuchten) und die Patches; `tsc`, 90/90 Tests und `npm run build` grün. Browser-Check (High): Tribüne aus Südansicht (Stufen, Bänke, Stützen, Dach, Schild) gesichtet; Paddock-Zelte/Steuerungsturm nur logisch/Code geprüft, nicht aus der Nähe im Browser.

## Runde davor umgesetzt: Umgebungs-Upgrade (CC0-GLB, PBR, Sonnenuntergang)
- **Assets lokal** (`public/assets/gta/`): Poly Haven PBR-Sets `tex/{asphalt,sidewalk,concrete,grass,facade,brick,corrugated}_{color,normal,rough}.webp` (Farbe 1024 px, Normal/Rough 512 px, zusammen ~1,7 MB), HDRI `hdri/industrial_sunset_02_puresky_1k.hdr` (1,05 MB, altes `shanghai_bund_1k.hdr` entfernt), Kenney City Kit Roads `roads/` (12 GLBs + `Textures/colormap.png`, 220 KB) und Kenney Nature Kit `nature/` (19 GLBs, 268 KB). Lizenzen: `NOTICE-polyhaven.txt`, `LICENSE-kenney-roads.txt`, `LICENSE-kenney-nature.txt`, `README.txt`.
- **Daten** (`src/data/gtaFmAssets.ts`, `src/data/gtaFmEnvironment.ts`): `GTA_BUILDING_MODEL_FILES` (inkl. `industrial-warehouse-west`, `industrial-depot-south`, `speedway-paddock`), `GTA_SCENERY_BUILDING_FILES`, `GTA_ENV_PROP_MODEL_FILES`, `GTA_PBR_TEXTURE_SETS`, `GTA_HDRI_FILE`; `GTA_ENV_BUILDINGS` (~45 Kulissen außerhalb `GTA_BLOCK_BOUNDS`), `GTA_ENV_GROUND_PATCHES` (Infield-/Median-/Verge-Gras, Paddock-Apron, 6 Stadtpark-Rasen), `GTA_ENV_LAMPS`, `GTA_ENV_GREENERY`, `GTA_ENV_PROPS`, `GTA_ENV_TIRE_STACKS` (Drift-Stapel außerhalb der Fahrfläche), `GTA_ENV_BOLLARDS` (`bollard`-Einträge in `GTA_ENV_PROPS` haben kein GLB und werden in `GtaFmGame` als Zylinder gebaut).
- **Modelle/PBR** (`src/game/gtaFmModels.ts`, `src/game/gtaFmPbr.ts`): `GtaModelLibrary.loadAll()` lädt Gebäude-, Kulissen-, Umgebungs- und Auto-GLBs; `createSceneryBuilding`, `createEnvProp` (Zielmaße, Schatten, Naturfarben statt Kenney-Türkis), `GtaPbrLibrary.apply` setzt Color/Normal/Roughness-Maps (geteilte Texturen bei Repeat 1; Flächen mit Weltkachel-UVs).
- **Szene** (`GtaFmGame.tsx`): Gras-Grundfläche + Pflaster-Stadtblöcke + Promenade; Straßen/Buchten/Drift/Speedway/Zufahrten mit PBR-Asphalt; Gehwege/Bordsteine mit PBR-Sidewalk/Beton; Süd-Zone heller Beton + Boden-Patches; Gebäude nur noch GLB-Fallback aus Beton, PBR-Sockel, gemalte Ladenfronten/Markisen/Schilder (natürliche Akzentfarben); Reklametafeln gemalt; Sky-Shader Sonnenuntergang + Sonnenscheibe Nordwest, HDRI, warme Sonne mit Schatten (folgt Fokuspunkt), kühles Fülllicht, `FogExp2`; Barrieren (Torus-Reifen-InstancedMesh, Doppelholm-Leitplanken, Betonblöcke), Container mit Wellblech-PBR, Flutlights ohne Lichtkegel, Funkmast als Stahlgittermast; alte Skyline-Boxen, Pfützen, Regen, Rooftop-Boxen, Neonstreifen, Unterboden-Glow, Planter-Fairy-Lights und Radio-Beacon-Glow entfernt; Parkautomaten-Farben auf gedeckte Töne umgestellt; `profile.rain` → `profile.atmosphereParticles`.
- **Profil** (`src/data/gtaFm.ts`): `atmosphereParticles` (Low false, Normal/High true), `environmentIntensity` 0,28/0,4/0,5, High-Bloom 0,24.
- **Tests/Doku**: neu `src/game/gtaFmEnvironment.test.ts` (6 Tests: GLB-Mapping, lokale Dateien, Textur-/HDRI-Budget, Kulissen außerhalb der Stadt, Props nicht auf Fahrspuren/Speedway/Drift/Parkbuchten, Boden-Patches); `gtaFm.test.ts` angepasst; `catalog.ts`, `docs/GTA_PLAN.md`, `public/assets/gta/README.txt`, `NOTICE-polyhaven.txt` aktualisiert.

## Runde davor umgesetzt: Verkehr auf x = 0 und z = 0 (v1.7-Erweiterung)
- **Parkbuchten** (`src/data/gtaFm.ts`): `GTA_PARKING_BAY_DEPTH = 2.6`, `GTA_PARKING_BAYS` (12 Buchten an x = 0 / z = 0, in den Gehweg vertieft, komplett hinter dem Fahrbahnrand bei 4,2 m), `getGtaParkingBayRect`, `getGtaParkingBayCenter`, `isInGtaParkingBay`; `getGtaGroundHeight` liefert in Buchten 0,02 m. Alle 9 parkenden Autos (`car-1`..`car-9`, via `parkedCarProp`) stehen in Buchten; der Gratis-BMR (`GTA_TEST_VEHICLE_SPAWN`) steht in der Bucht `park-z0s-w16` bei (-16, 5.5) auf dem Parkstreifen vor der FM Garage.
- **NPC-Verkehr** (`src/game/gtaTraffic.ts`): `GTA_TRAFFIC_ROUTES` hat jetzt 6 Ringe: Südring cw/ccw + `inner-east-cw/ccw` und `inner-west-cw/ccw` auf x = 0 und z = 0 (Spurmitte 2 m neben der Straßenmitte). 12 Seeds (erst ein Auto je Ring, dann ein zweites), im Spiel 6 (Low) / 9 (Normal) / 12 (High) Autos; so ist jeder Ring auf jeder Grafikstufe befahren. Kein Spurwechsel, Bremslogik unverändert.
- **3D** (`GtaFmGame.tsx`): Gehwege werden an den Buchten unterbrochen; Buchten bekommen Asphaltfläche auf Straßenniveau, äußeren Bordstein und weiße Randlinien.
- **Tests**: `gtaTraffic.test.ts` prüft 6 Ringe, Befahrung von x = 0 und z = 0, freie Spuren (inkl. aller Parkbuchten/Buchtenlage) und fahrende Autos (gefahrene Strecke statt Netto-Abstand); `gtaFm.test.ts` prüft Parkbuchten, Nicht-Überlappung und dass alle Autos in Buchten stehen.

## Vorherige Runde umgesetzt (v1.7)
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
- Umgebungs-Upgrade: `npx tsc --noEmit` grün, `node --import tsx --test "src/**/*.test.ts"` → 90/90 grün (84 alte + 6 neue Umgebungs-Tests), `npm run build` grün (weiterhin eine Function `api/index.ts`). Browser-Check (Preview, High, Admin `gtatestadmin`, Dev-Server Port 3005): GTA FM geladen, alle 128 `/assets/gta/`-Requests erfolgreich (21 PBR-Texturen, 1 HDRI, 24 Roads, 19 Nature, 27 City-GLBs, 9 Autos; keine 404/CORS-Fehler); Stadt-Spawn zeigt GLB-Gebäude, gemalte Ladenfronten/Schilder, PBR-Asphalt/Gehweg, Poller, Kegel, Bäume in gedecktem Grün, weiche Schatten, Sonnenuntergangsdunst; zusätzlich mit temporärem Spawn an der Speedway geprüft (PBR-Asphalt, Leitplanke mit Pfosten, Gras-Infield, Kulissen-Gebäude, Schatten) und danach `GTA_SPAWN` wieder auf (-13, 8.6, π) zurückgesetzt. Nicht im Browser geprüft: Low-/Normal-Stufe nach dem Umbau, komplette Runde über Drift/Speedway, Handy-Ansicht, Screenshots der Container/Tore im Detail.
- Vorherige Runde: `npx tsc --noEmit` grün.
- `node --import tsx --test "src/**/*.test.ts"` → 84/84 grün (82 alte + 2 neue Parkbuchten-/Spurtests).
- `npm run build` grün (nur eine Function, Vite-Bundle gebaut).
- Browser-Check dieser Runde (Preview, High, Admin `gtatestadmin`, Dev-Server Port 3005): GTA FM v1.7 geladen (2 Canvas, keine App-Fehler in der Konsole; nur 401 vor Login, HMR-WebSocket-Fehler und 503er Dev-API-Fallbacks); Minimap zeigt farbige Verkehrspunkte auch auf x = 0 / z = 0; in 3D fährt ein pinkes NPC-Auto auf der Straße z = 0 an der Parkbucht vorbei, in der der grüne BMR 336i steht. Nicht im Browser geprüft: alle 12 Buchten im Detail (nur eine Kameraposition bei Spawn), Kurven/Kreuzungen der Innenringe, Low-/Normal-Stufe.
- Browser-Check vorherige Runde (Preview, Low-Spec, Admin `gtatestadmin`): GTA FM v1.7 geladen; NPC-Autos auf Minimap als farbige Punkte auf dem Südring sichtbar; am Kontakt-HQ „Kurierfahrt annehmen“ geklickt → Dialog „Kurierfahrt gestartet! … Hafen-Promenade → East Mall → Speedway-Einfahrt … 150 Sekunden“, HUD „KURIERFAHRT · Stopp 1/3 · Hafen-Promenade · 02:28.65 · 25 m · Best --:--.--“; zu Fuß zum Hafen gelaufen → 3D-Lichtmarker + Schild „Hafen-Promenade · KURIERFAHRT · STOPP 1/3“ sichtbar; Stopp ausgelöst → HUD „Stopp 2/3 · East Mall · 02:11.55 · 146 m“, Minimap-Raute umgezogen; Konsole ohne App-Fehler (nur Vite-HMR-WebSocket-Timeout + WebGL-ReadPixels-Warnungen).
- Nicht geprüft: Ergebnis-Overlay im Browser (Erfolg/Fehlschlag nur per Logik-Tests), kompletter 2-Stopp-Restlauf, Verkehrsauto aus der Nähe im 3D (nur Minimap + Logik-Tests), hörbarer Sound, Handy-Ansicht, echte Neon-DB.

## Nächste Schritte / Offen
1. GTA FM: Verfolgungsmission, Heat/Polizei-Grundlage (Fahndungsstufe, Polizei nutzt Verkehrslogik), Ampel-/Kreuzungslogik für den Verkehr (Kreuzungen auf x = 0 / z = 0 haben noch keine Vorfahrtregel).
2. GTA-Multiplayer als Ghost-Multiplayer über die bestehenden HTTP-Räume (`docs/GTA_PLAN.md`).
3. Browser-Check auf dem Handy (Touch-Steuerung, Mobile-Menü) und komplette Kurierfahrt/2-Runden-Rennen im Browser (prüft Overlays + POST aus dem Client).
4. Admin-Beta-Gate erst öffnen, wenn alles sauber läuft.

## Wichtige Befehle
- Typecheck: `npx tsc --noEmit`
- Web-GTA-Typecheck (strict): `npx tsc -p tsconfig.webgta.json --noEmit`
- Tests: `node --import tsx --test "src/**/*.test.ts"`
- Build: `npm run build`
- Dev-Server: `PORT=3004 ADMIN_SETUP_CODE=localtest-admin-123 SESSION_SECRET=localtest-secret FMPLAYS_DATA_DIR=/tmp/fmplays-dev-gta __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=imzntqs84o-3004.agent37.app npm run dev`
- Push-Ziel: `main` (Vercel deployt automatisch; nur eine Serverless Function `api/index.ts`).

## Wichtige Dateien
- GTA: `src/components/GtaFmGame.tsx`, `src/data/gtaFm.ts`, `src/data/gtaFmAssets.ts`, `src/data/gtaFmEnvironment.ts`, `src/game/gtaTraffic.ts`, `src/game/gtaFmPhysics.ts`, `src/game/gtaFmAudio.ts`, `src/game/gtaFmModels.ts`, `src/game/gtaFmPbr.ts`, `src/game/gtaFmSceneTextures.ts`, `public/assets/gta/`, `docs/GTA_PLAN.md`
- GTA-Bestenliste: `src/server/gtaLeaderboard.ts`, `server.ts` (Dev-Routen), `src/server/vercelApi.ts`, `src/portal/apiClient.ts`
- Tests GTA: `src/game/gtaFm.test.ts`, `src/game/gtaFmPhysics.test.ts`, `src/game/gtaTraffic.test.ts`, `src/game/gtaFmEnvironment.test.ts`, `src/server/gtaLeaderboard.test.ts`
- Katalog: `src/data/catalog.ts`
- Auth/Portal (unverändert): `server.ts`, `src/server/vercelApi.ts`, `src/server/store.ts`, `src/portal/apiClient.ts`, `src/App.tsx`

## Regel für den neuen Chat
Lies zuerst `AGENTS.md` und `CHAT_HANDOFF.md`. Arbeite auf Deutsch, kurz und direkt. Wenn du merkst, dass der Chat zu lang oder unwirksam wird, aktualisiere `CHAT_HANDOFF.md` und erzeuge selbstständig einen vollständigen Prompt für einen neuen Chat – inklusive der Regel, dass der neue Chat das genauso wiederholt.
