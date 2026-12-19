# Web GTA – Architektur, Steuerung & Betrieb

Stand: 18. Dezember 2026 · Route `/webgta` (Datei `web-gta.html`) · Code unter `src/webgta/`

Web GTA ist ein eigenständiges Open-World-Browserspiel im GTA-Stil. Es läuft komplett im Browser
(Three.js/WebGL2, Web Audio, LocalStorage), ohne Backend und ohne eigene Serverless Function.
Das FMPlays-Portal (Startseite, Subway Runner, Auth, Admin) bleibt unverändert.

## 1. Ziel des Spiels

Spieler landen in **Neon Bay** (vier Distrikte: Neon Heights, Palmenhain, Eisenkai, Lagunenbucht)
und können frei spielen: zu Fuß und mit Fahrzeugen durch die Stadt, Waffen und Kampf, Verkehr und
Polizei mit Fahndung, fünf Missionen, drei Läden, Taxi-Job „Nachtfahrt“, 25 Kiezpakete, 12 Erfolge,
Radio mit drei Sendern, Tag-/Nacht-Zyklus und Wetter. Fortschritt wird lokal gespeichert.

## 2. Entscheidung: eigene Seite statt Ersetzen

| Option | Ergebnis |
| --- | --- |
| Eigenständiges Spiel neben dem Portal | Gewählt – das bestehende FMPlays-Portal bleibt unverändert. |
| Neues Spiel in `App.tsx` einhängen | Verworfen – der Portal-Bundle (React, Auth, Subway) würde mitgeladen. |
| **Eigene Multi-Page-Route `/webgta`** | **Gewählt** – eigener Vite-Entry (`web-gta.html` + `src/webgta/main.ts`), eigener Bundle, Vercel-Rewrite `/webgta` → `/web-gta.html` vor dem SPA-Catch-all. |

`vite.config.ts` baut beide Seiten (`index.html` und `web-gta.html`) nach `dist/`.
`vercel.json` hat zwei Rewrites (`/webgta`, `/webgta/`), die API- und Catch-all-Regeln bleiben gleich.
Es gibt weiterhin nur **eine** Serverless Function (`api/index.ts`).

## 3. Ordnerstruktur

```
web-gta.html                       Einstiegspunkt /webgta (Canvas, Ladeanzeige, WebGL-Fehler, Vorab-CSS)
tsconfig.webgta.json               Strenger Typecheck nur für src/webgta (strict, noUnused*, noEmit)
docs/WEB_GTA_ARCHITECTURE.md       Diese Datei (Architektur, Steuerung, Save, Betrieb)
docs/WEB_GTA_SPIELANLEITUNG.md     Spieler-Anleitung (einfaches Deutsch)
docs/WEB_GTA_FEATURES.md           Feature-Liste „Was ist drin“ + offene Grenzen
docs/WEB_GTA_PERFORMANCE.md        Messungen, Presets, LOD, Draw-Call-Runden
docs/WEB_GTA_TESTBERICHT.md        Browser-Testbericht Runde 1 (End-to-End, Fehlerliste, Messwerte)
docs/WEB_GTA_TESTBERICHT_2.md      Browser-Testbericht Runde 2 (Stand 5417ddd)
docs/WEB_GTA_GEHEIMCODES.md        Geheimcode-Liste und Debug-Hinweise
docs/WEB_GTA_RELEASE_CHECK.md      Release-Check (Stand 1ca15f2, Checks, Bundle, offene Punkte)
docs/WEB_GTA_PROJEKTBERICHT.md     Chronologischer Projektbericht mit Commit-Hashes
e2e/README.md, e2e/webgta-*.mjs    Playwright-Testskripte + Screenshots
src/webgta/
  main.ts                          Bootstrap: Renderer, Welt, Module, Loop, UI, Debug-Handle window.__webgta
  styles.css                       Globale Styles/Lade-Overlay
  core/                            EventBus, events, GameLoop, InputManager, AudioEngine, PerfMeter, analogInput,
                                   haptics (Vibration)
  gfx/                             GameRenderer, GraphicsPresets, PostProcessing, SkyDome, dayCycle, weather,
                                   Environment, Materials, ProceduralTextures, noise
  vfx/                             VfxSystem, ParticlePool, DebrisPool, MeshPools, RainSystem, NightLights,
                                   Atmosphere, textures
  world/                           World, cityPlan, chunkBuilder, buildings, props, palm, roadGraph, colliders,
                                   decals, materials, assets, realAssets, assetLods, atlasBatch, minimapData
                                   (vorgerendertes Stadtbild + world.minimap), streamer, geo, types
  vehicle/                         VehicleManager, VehiclePhysics, VehicleRig, VehicleShowcase, VehicleAssets,
                                   VehicleEffects, vehicleData, carTextures, drivingInput
  render/                          camera.ts (Third-Person-Orbitkamera mit Federung/Kollisionsschutz)
  player/                          PlayerModule, PlayerController, PlayerRig, ThirdPersonCamera, CombatSystem,
                                   ProjectilePool, targets, aimAssist, AmmoPickups, collision, playerConfig,
                                   PlayerHud, TouchControls (Spieler-Overlay), player.css
  traffic/                         TrafficSystem, trafficSim, trafficTypes, laneNav, carVisuals, pedestrianSim,
                                   pedestrianVisuals
  police/                          PoliceSystem, policeAI, policeModel, wanted
  ui/                              GameUi, Hud, Minimap, Menus, TouchControls, content, minimapData, ui.css
  fun/                             photoMode (+ CSS, Tests), cheatCodes (Geheimcode-Erkennung + Tests)
  save/                            SaveManager
  audio/                           GameAudio (Koordinator), RadioAudio, HornAudio, SfxAudio, VehicleAudio,
                                   AmbientAudio
  missions/                        MissionSystem, MissionCore, MissionMarkers, RaceOpponents, ChaseTarget,
                                   navigation, types
  gameplay/                        Shops + shopData, Extras + extrasData, Achievements + achievementsData, CSS,
                                   Interiors + interiorData + interiors.css (begehbare Gebäude),
                                   Autohaus + Autohaus.ts (Ausstellung, Kaufen/Verkaufen)
  demo/                            ShowcaseScene, ShowcaseControls (Engine-Vorschau aus Phase 2, von der Welt abgelöst)
```

## 4. Module und Schnittstellen (je Ordner)

### `core/`
- **EventBus.ts / events.ts**: typisierte Pub/Sub-Brücke (`on`, `once`, `off`, `emit`, `clear`).
  `WebGtaEvents` enthält u. a. `onVehicleEnter/Exit`, `onWantedChange`, `onWantedOutcome`,
  `onMissionUpdate`, `onWeaponFire`, `onDamage`, `onTimeChange`, `onPlayerStatsChange`,
  `onPlayerRespawn`, `onPickup`, `onNotification`, `onPresetChange`.
- **GameLoop.ts**: Fixed-Step 1/60 s, max. 5 Schritte pro Frame, Delta-Clamp 0,1 s, `timeScale`,
  FPS-Limit je Preset (Low 30, sonst 60), Pause bei Tab-Wechsel.
- **InputManager.ts**: Tastatur/Maus/Pointer-Lock/Rad → Action-Map (`DEFAULT_BINDINGS`), virtuelle
  Aktionen für Touch (`setVirtualAction` puffert kurze Taps bis `endFrame()`), analoge Achsen
  (`setVirtualAxes`), `isTouchCapable()` erkennt Touch auch ohne mobilen User-Agent.
- **AudioEngine.ts**: Web-Audio-Synthese (Motor, Reifen, Sirene, Schüsse, UI, Ambience, Busse für
  Master/Radio/SFX), `unlock()` nach Nutzer-Geste.
- **PerfMeter.ts**: Frame-Zeiten-Ringpuffer, FPS/Avg/p95/Max, `renderer.info`, Render-Scale;
  Debug-Overlay nur per **F9** (`window.__webgta.perf`).
- **analogInput.ts**: Normalisierung des analogen Joysticks (Totzone, 360°-Vektor).
- **haptics.ts**: `Haptics` (Vibration bei `crash`, `busted`, `success`; Schalter, Mindestabstand
  und Schutz vor Dauerfeuer; nutzt `navigator.vibrate`, sonst wirkungslos). In `GameUi` an die
  Events `onDamage`, `onWantedOutcome` und `onMissionUpdate` gebunden und über die Einstellung
  `vibration` schaltbar.

### `gfx/`
- **GameRenderer.ts**: WebGL2-Renderer, Licht, Schatten, Nebel, Post-Pipeline, `applyPreset()`.
- **GraphicsPresets.ts**: Low/Medium/High (`GRAPHICS_PRESETS`) + Geräteerkennung
  (`readDeviceInfo`, `detectDefaultPreset`).
- **PostProcessing.ts**: RenderPass → UnrealBloomPass → OutputPass (Low ohne Composer).
- **SkyDome.ts / dayCycle.ts**: prozeduraler Himmel (Sonne, Mond, Wolken, Sterne) und reine
  Tag-/Nacht-Funktion `evaluateDayCycle(hours)` (Tag = 1200 s).
- **weather.ts**: `WeatherSystem` (klar/bewölkt/Regen, weiche Übergänge, Nässe, Wind, Automatik),
  `applyWeatherToDayState()`.
- **Environment.ts / environmentSelect.ts**: HDRI-Umgebung mit vier Poly-Haven-CC0-Karten (1k:
  Tag, Sonnenuntergang, Nacht, Regen/Bewölkt, zusammen ca. 5,5 MB, PMREM). `environmentSelect.ts`
  ist die reine, getestete Auswahl (`selectEnvironment`, `environmentIntensity`,
  `environmentSwitchDip`, `lowEnvironmentColor`): Niedrig → kein HDRI (1×1-Umgebungsfarbe),
  Nacht → night, Regen/starke Bewölkung (gloom ≥ 0.45) → overcast, tiefe Sonne → sunset, sonst day.
  Fehlt eine Datei, backt `EnvironmentMap` den Sky-Dome als Fallback. `setPreset()` schaltet HDRI
  zur Laufzeit an/aus und skaliert `scene.environmentIntensity` (`envIntensity` 1 / 0,9 / 1,05 / 1,15).
- **Materials.ts / ProceduralTextures.ts / noise.ts**: PBR-Materialien (Autolack mit Klarlack,
  Glas, Emissive/Bloom-Layer), Canvas-Texturen (Asphalt, Gehweg, Fassaden, Gras, Neon),
  deterministisches Rauschen.
- **SkyDome.ts**: zusätzlich `setGodRays(enabled)` für leichte Sonnenstrahlen bei tief stehender
  Sonne (nur Hoch/Ultra); Wolken, Sonne, Mond und Sterne wie bisher.

### `vfx/`
- **VfxSystem.ts**: Fassade für Partikel, Rauch, Funken, Explosionen, Mündungsfeuer, Tracer, Skids.
- **ParticlePool.ts / DebrisPool.ts / MeshPools.ts**: vorab erzeugte Pools (keine Allokation im Frame).
- **RainSystem.ts / NightLights.ts / Atmosphere.ts**: Regen, Nachtlichter, Vögel/Flugzeugblinker etc.

### `world/`
- **World** (`world.ts`, Exporte in `index.ts`): `World.create(...)`, `update(dt, elapsed, focusX, focusZ)`,
  `setPreset()`, `dispose()`, `colliders`, `graph`, `minimap`, `props`, `getGroundHeight()`, `ram()`.
- **cityPlan.ts**: Daten der Stadt (Distrikte, Straßen, Blöcke, POIs, Rampen, Promenade, Wasser).
- **chunkBuilder.ts / streamer.ts / atlasBatch.ts / assetLods.ts**: 160-m-Chunks, Streaming nach
  Preset-Radius, Texturatlas für Schilder/Decals, LODs für Vegetation/Props.
- **roadGraph.ts**: Knoten, Kanten, Spuren, Ampelschaltung (`getSignalPhase`).
- **colliders.ts**: AABB-Kollision (`queryAABB`, `queryCircle`, `resolveCircle`).
- **props.ts**: zerstörbare Props (`DestructiblePropSystem`, `ram`).
- **buildings.ts / palm.ts / decals.ts / materials.ts / assets.ts / realAssets.ts / geo.ts**:
  Gebäude, Palmen, Decals, Materialien, CC0-Assets. Seit `5992ea0` zusätzlich Wahrzeichen
  (Leuchtturm, Rettungstürme, drei Kräne, Riesenrad), Hotel-Balkone, Rohrleitungen, Container,
  höhere Türme mit Neon, Parkwege/Blumen/Bänke, Abbiegepfeile, Busspur, Zebrastreifen, Schilder,
  Leitplanken, Pfützen und Billboards; Low nutzt günstige Palmen und leichtere Vegetation.
- **minimapData.ts**: baut einmalig `MinimapData` (Weltgrenzen, Distrikte, Straßen mit Hierarchie,
  Wasser/Strand, Stege, Gebäude-Blöcke, Grünflächen, Wahrzeichen, POIs, Farben) aus `cityPlan.ts`.
  `getMinimapData()` cached das Ergebnis; `World.minimap` liefert es an die UI.

### `vehicle/`
- **VehicleManager.ts**: aktives Fahrzeug, Ein-/Aussteigen, Spawn, Kavern, LOD (`updateLodOnly`),
  `getDrivingInputState()`, `damageActive()`, `setLookSensitivity()` und `setCarCameraDistance()`
  für die Fahrkamera.
- **VehiclePhysics.ts**: Arcade-Fahrphysik (Gas, Bremse, Lenkung, Grip, Drift, Handbremse, Nitro,
  Schaden, Zerstörung).
- **VehicleRig.ts / VehicleAssets.ts / carTextures.ts**: prozedurale und GLB-Fahrzeugmodelle,
  gebündelte Meshes, LOD, Licht-Overlays.
- **VehicleShowcase.ts**: geparkte Fahrzeuge der Stadt.
- **VehicleEffects.ts**: Rauch, Funken, Skids, Explosion.
- **vehicleData.ts**: `VEHICLE_SPECS` (u. a. Kestrel 240, City Cab 90, Vipera RS, Terra Hauler, Polizei).
- **drivingInput.ts**: Tastatur/Joystick → Lenkung, Gas, Bremse.

### `render/`
- **camera.ts**: `ThirdPersonCamera` (kritisch gedämpfte Federn, Kollisionsschutz per AABB/Mesh,
  dynamischer FOV bei Sprint/Nitro, Auto-Ausrichtung beim Fahren). `setLookSensitivityScale()`
  skaliert die Blickgeschwindigkeit (0,6/1/1,5), `setDriveDistanceScale()` den Fahrkamera-Abstand
  (0,8/1/1,3); die Kollision bleibt aktiv. Wird von Fahrzeug-Showcase und
  `player/ThirdPersonCamera`-Tests genutzt.

### `player/`
- **PlayerModule.ts**: Fassade für Spieler, Kamera, Kampf, HUD, Zielhilfe (`setAimAssistEnabled`),
  Kamera-Empfindlichkeit (`setLookSensitivity`).
- **PlayerController.ts**: Bewegung zu Fuß (WASD, Sprint mit Ausdauer, Sprung, Ducken), Leben,
  Rüstung, Geld, Respawn (`hospital`/`police`/`mission`).
- **PlayerRig.ts**: Spielermodell.
- **ThirdPersonCamera.ts**: Kamera zu Fuß, sanfte Zielhilfe für Touch (`assistToward`).
- **CombatSystem.ts / ProjectilePool.ts / targets.ts / aimAssist.ts**: Waffen (Fäuste, Kestrel 9,
  Vesper MK-2, Bellwether 12), Munition, Nachladen, Zielhilfe (`computeAimAssist`, Touch stärker als
  Maus, kein Vollauto-Aim), Zielregister.
- **AmmoPickups.ts**: Munitions-Pickups mit Respawn.
- **collision.ts / playerConfig.ts**: Kollisionshelfer, Startwerte/Waffenkonfiguration.
- **PlayerHud.ts**: leichtes Spieler-HUD (Leben, Panzer, Ausdauer, Geld, Waffe, Fadenkreuz).
  Die sichtbare Touch-Steuerung im Spiel ist `ui/TouchControls.ts`; die alte,
  ungenutzte `player/TouchControls.ts` wurde entfernt.

### `traffic/`
- **TrafficSystem.ts**: NPC-Autos auf dem Spurgraph, Fußgänger, Panik, Kavern
  (`hijackNearestVehicle`), Schaden, Zeugen, `setPreset()`, `dispose()`.
- **trafficSim.ts / laneNav.ts / trafficTypes.ts**: Fahrlogik, Spurwechsel-Navigation, Presets
  (`TRAFFIC_PRESETS`), Fahrzeugarten.
- **carVisuals.ts**: gebündelte InstancedMeshes für NPC-Autos (Nah-LOD + Fern-LOD), inklusive
  zusätzlichem `brake`-Overlay, das nur bei bremsenden Autos sichtbar ist.
- **pedestrianSim.ts / pedestrianVisuals.ts**: Fußgänger-Simulation und Instanced-Darstellung.

### `police/`
- **PoliceSystem.ts**: Fahndung, Polizeiautos/-beamte, Absperrungen, Sirene, Verhaftung
  (`triggerBusted`), `loadWanted()`, `setPreset()`, `dispose()`.
- **wanted.ts**: `WantedSystem` (Hitze 0..100, Sterne 0..5, Abkühlung, Adapter für Save/HUD).
- **policeAI.ts**: Routen, Spawnpunkte, Lenkung.
- **policeModel.ts**: gebündelte Polizeimodelle (Beamte, Absperrungen).

### `ui/`
- **GameUi.ts**: Fassade für HUD, Minimap, Menüs, Touch-Steuerung, Start/Pause/Neustart/Weiter,
  Preset-/Lautstärke-/Touch-/Zielhilfe-/Lenk-/Kamera-/Joystick-/Vibrationseinstellungen (inkl.
  Callbacks `onLookSensitivity`, `onCarCameraDistance`), Haptics, Speichern.
- **Minimap.ts**: zeichnet höchstens 10-mal pro Sekunde (Standard `maxFps` 10) nur bei Änderungen.
  Das Stadtbild (Distrikte, Wasser mit heller Kante, Strand, Parks, Gebäude, Straßen-Hierarchie,
  Stege, Wahrzeichen, Distriktnamen) wird einmal in ein Offscreen-Canvas (1600×1600) vorgerendert
  und als Ausschnitt (200 m) kopiert. Dynamisch sind Marker: Missionsziel (gelb), Läden
  (orange/violett/pink), Taxistand (türkis), Taxiziel (orange), Kiezpakete (grün, bis 60 m), POIs,
  Fahndungsring, Nordpfeil, Spielerpfeil bzw. Auto-Symbol im Fahrzeug. Ohne Daten erscheint ein
  Platzhalter („Karte lädt …“).
- **Hud.ts**: HUD (Leben, Rüstung, Geld, Waffe/Munition, Fahndungssterne, Fahrzeugtempo/Nitro,
  Missionsanzeige, Tutorial, Toasts, Pause- und „?“-Hilfe-Button).
- **Menus.ts**: Start- und Pausenmenü (Spielen/Weiter, Neustart mit Bestätigung, Einstellungen
  inkl. Lenk-Empfindlichkeit, Kamera-Empfindlichkeit, Kamera im Auto, Joystick-Modus und
  Vibration, Statistik, Erfolge, aufklappbare Steuerungs-Hilfe). Eine große Karte im Pausenmenü
  gibt es nicht.
- **TouchControls.ts**: sichtbare Touch-Steuerung: analoger Joystick links, Buttons rechts (Gas,
  Bremse, Handbremse, Nitro/Sprint, Sprung, EIN/AUS, Waffe, Feuer, Nachladen, Zielen), Wischgeste
  für Kamera.
- **content.ts**: zentrale Texte (Tutorials, `CONTROL_HELP`, Toasts, Button-Labels).
- **minimapData.ts / ui.css**: Datenvertrag für die Minimap (`MinimapData`, `MinimapDataProvider`),
  komplettes UI-CSS.

**Minimap-Datenfluss:** `world/minimapData.ts` → `World.minimap` → `main.ts` ruft
`ui.setMinimapData(world.minimap)` auf → `GameUi` → `Hud.setMinimapData` → `Minimap.setData`.
Alternativ kann die UI einen Provider setzen (`ui.setMinimapProvider(() => world?.minimap ?? null)`),
solange die Welt lädt. Die Minimap baut daraus einmal das vorgerenderte Stadtbild und zeichnet pro
Tick nur die dynamischen Marker. `Hud` versorgt sie mit Spielerposition, Fahrzeugstatus, Ziel,
Läden, Taxi, Paketen und Fahndung.

### `save/`
- **SaveManager.ts**: LocalStorage-Spielstand (`nebelhafen.save.v1`), Validierung/Sanitizing,
  Abschnitts-API (`updatePlayer`, `updateWeapons`, `updateWanted`, `updateVehicle`, `updateTime`,
  `updateWeather`, `updateMissions`, `updatePickups`, `updateStats`, `updateSettings`, `setAchievement`),
  `attachToBus(bus)`, Autosave (30 s), `resetProgress()` (behält Einstellungen). Ein alter
  Wetter-Schlüssel `webgta.weather.v1` wird beim Laden einmalig übernommen und danach entfernt.
  Faktoren: `lookSensitivityFactor()` (Niedrig 0,6 / Normal 1 / Hoch 1,5) und
  `carCameraDistanceFactor()` (Nah 0,8 / Mittel 1 / Weit 1,3).

### `audio/`
- **GameAudio.ts**: Koordinator für Hupe, Radio, Ambience, Zusatz-Effekte; Tasten im Auto:
  H = Hupe, R = Sender weiter, M = stumm; Touch-Buttons `HUPE` und `RADIO` im Fahrzeug; dauerhafte
  Radio-Anzeige.
- **RadioAudio.ts**: 3 fiktive Sender per Web-Audio-Sequencer (Neonwelle 98.6 Synthwave,
  Hafenloft 87.9 Lo-Fi, Stahl & Strom 104.5 Rock), Crossfade, Menü-Musik.
- **HornAudio.ts / SfxAudio.ts / VehicleAudio.ts / AmbientAudio.ts**: Hupe, Effekte, Motor/Reifen,
  Stadt-Ambience.

### `missions/`
- **MissionSystem.ts**: Marker, Start per E, Fahrzeug-Spawn, HUD/Timer, Checkpoints, Belohnung,
  Fehlschlag, Schnell-Neustart, Save-Sync.
- **MissionCore.ts**: reine Missions-Zustandsmaschine (ohne Three/DOM).
- **MissionMarkers.ts / RaceOpponents.ts / ChaseTarget.ts / navigation.ts**: 3D-Marker, Renngegner,
  Zielwagen (Schattenfahrt), Routenberechnung.
- **types.ts**: `MISSION_DEFS` (5 Missionen), Belohnungen, Zeiten, Startpunkte, Checkpoints.

### `gameplay/`
- **Shops.ts / shopData.ts**: drei Läden (Schrauberei Kalle, Eisen & Oel, Kuestenwurst). Seit den
  begehbaren Gebäuden öffnen sich die Panels an der Theke im Innenraum (`openShop(shopId)`,
  `setInteriorMode`); die reine Kauf-Logik bleibt unverändert.
- **Interiors.ts / interiorData.ts**: begehbare Gebäude (8 Stück: Schrauberei Kalle, Eisen & Oel,
  Kuestenwurst, Autohaus Neon Bay, Neon Heights Tower Lobby, Café Palmenhof, Kneipe Zum Rostigen
  Anker, 24/7 Späti). Türen mit Schild in der Stadt + Schild-Symbole auf der Minimap, Betreten mit
  E oder großem Button am Handy, Überblendung, eigener Innenraum als kleine Three.js-Szene (Boden,
  Wände, Decke, Licht, Fenster zur Straße, Theke, Möbel, NPC; Stadt wird drinnen nicht gerendert und
  nicht simuliert), Laufen zu Fuß mit Innenraum-Kollision, Verlassen per Button oder Tür, Tür- und
  Schrittsound (echte Aufnahmen), Theke öffnet Ladenpanel oder Autohaus. Drinnen ist kein Auto fahrbar.
- **Autohaus.ts**: "Autohaus Neon Bay" (Inhaber Herr Brandt) an der Skyline-Allee in Neon Heights.
  Davor 6 echte CC0-Autos mit Preisschildern. Panel an der Theke: Kaufen (Auto landet in der Garage
  im Spielstand), Verkaufen zu 60 % des Kaufpreises, das letzte Auto darf nicht verkauft werden.
  Keine Probefahrt (bewusst weggelassen).
- **Extras.ts / extrasData.ts**: Taxi-Job „Nachtfahrt“ am Taxistand Neon Heights (City Cab 90) und
  25 Kiezpakete (automatisch einsammeln), reine Logik `TaxiJob`, `KiezpaketeState`.
- **Achievements.ts / achievementsData.ts**: 12 Erfolge, Ableitung aus Save-Werten + Events,
  Toast beim Freischalten, Statistik fürs Pausenmenü.

### `fun/`
- **photoMode.ts**: `PhotoMode` (ohne DOM, in Tests nutzbar). Schnittstelle: `enter()`, `exit()`,
  `update()`, `rotate(dx, dy, sensitivity?)`, `zoom(delta)`, `zoomByFactor(factor)`, `active`;
  Konstanten `PHOTO_MIN_DISTANCE` (2,2), `PHOTO_MAX_DISTANCE` (16), `PHOTO_MIN_PITCH` (−0,25),
  `PHOTO_MAX_PITCH` (1,2), `PHOTO_MIN_ABOVE_GROUND` (0,4), `PHOTO_BASE_FOV` (55). Optionen:
  `camera`, `getFocus` (Spieler oder aktives Auto), `getBoxes` (Kollisionsschutz per `rayBoxes`),
  `getGroundHeight`, `onStateChange`. Speichert Position, Ausrichtung und FOV und stellt sie beim
  Beenden wieder her. In `main.ts` integriert: pausiert Simulation und Rendering-Zeitschritt,
  schaltet HUD/Touch aus, merkt den Audio-Stummzustand und stellt ihn wieder her, beendet ESC
  ohne Pause zu öffnen, schluckt P, blendet `fun/photoMode.css` (`wg-photo-mode`, Hinweis
  `.wg-photo-hint` mit „Beenden“-Knopf). Maus/Pointer: Ziehen dreht, Rad zoomt, zwei Finger
  zoomen (Pinch); Pfeiltasten drehen, +/− zoomen.
- **cheatCodes.ts**: reine Erkennung ohne DOM/Three. `CHEAT_DEFS` (7 Codes: `GELD`, `STERNE`,
  `REGEN`, `SONNE`, `ZEIT`, `REPARATUR`, `NITRO`), `CheatDetector` (`feed(key, nowMs)`,
  `isLeadingToCheat(rawKey, nowMs)`, `reset()`, `current`), `normalizeCheatKey`, `CHEAT_WINDOW_MS`
  (3000 ms), `CHEAT_MAX_BUFFER` (24), Typen `CheatId`/`CheatDef`. Groß/Klein egal, Umlaute
  `Ä/Ö/Ü/ß` → `AE/OE/UE/SS`. Die Wirkung liegt in `main.ts` (`applyCheat`): Geld +1000 $, Fahndung
  über den Wanted-Adapter auf 0, Wetter sofort Regen/Sonne inkl. Save, Zeit +6 h, Fahrzeug
  reparieren bzw. Nitro füllen (aktives Auto, sonst Startauto). Toast „Geheimcode aktiv: …“ + Ton.
  Gesperrt in Pause, Menü, Fotomodus und Eingabefeldern (`isBlocked`); `P` als Teil von
  `REPARATUR` wird vor der Pause abgefangen (`isLeadingToCheat`), `cheatDetector.reset()` bei
  Fotomodus-Wechsel. Tasten werden per Capture-Listener auf `keydown` ausgewertet.
- **photoMode.test.ts / cheats.test.ts**: Unit-Tests für Fotomodus (Aktivieren/Zurückstellen,
  Grenzen, Wand-/Bodenschutz) und Geheimcodes (Erkennung, Zeitfenster, Groß/Klein, Umlaute,
  `P`-Sonderfall, Sperre in Pause/Menü/Fotomodus).

### `demo/`
- **ShowcaseScene.ts / ShowcaseControls.ts**: Engine-Vorschau aus Phase 2 (Beispielblock,
  Orbit-Kamera). Wird von der echten Welt abgelöst und nur noch für Vorschau/Tests gehalten.

## 5. Schichten & Datenfluss

```
InputManager (Tastatur, Maus, Touch-Buttons, Joystick)
        │ Action-Zustände / Achsen
        ▼
GameLoop (rAF): fixedUpdate 1/60 s  ──►  Simulation (Player, Vehicles, Traffic, Police, Missions, Shops, Extras)
        │ update(dt) / render()                │ Events
        ▼                                      ▼
GameRenderer + Post + VFX  ◄── Weltzustand ── EventBus ──► HUD, Minimap, Audio, Save, Achievements
```

Regeln:
1. Simulation läuft im Fixed-Step; kein Rendering-Code in `fixedUpdate`.
2. Der EventBus transportiert Fakten; HUD/Audio/Save hören zu und schreiben nicht in die Simulation.
3. Kurzlebige Objekte (Kugeln, Partikel, Funken, Skids, Hülsen) laufen über Pools.
4. Presets steuern Pixelverhältnis, Schatten, Bloom, Nebel, Sichtweite, Verkehrsdichte, Texturgröße.
5. Alles besitzt `dispose()` (Geometrien, Materialien, Texturen, Listener, Audio-Nodes).
6. Eingabe-Priorität für **E**: Mission > Laden > Taxi-Job.

## 6. Steuerung (final)

### Zu Fuß (Desktop)
| Aktion | Taste |
| --- | --- |
| Laufen | W A S D (oder Pfeiltasten) |
| Sprint | Shift |
| Sprung | Leertaste |
| Ducken | C / Strg |
| Kamera | Maus (Doppelklick sperrt den Zeiger; sonst rechte Maustaste halten) |
| Interagieren / Mission starten / Laden öffnen | E |
| Fahrzeug ein-/aussteigen | F |
| Waffe ziehen / wechseln | Q oder 1–4 |
| Schießen / Zielen | Linke / Rechte Maustaste |
| Nachladen | R |
| Hilfe / Tutorial | H |
| Fotomodus | F10 oder Kamera-Knopf im HUD (📷, oben links) |
| Pause | ESC / P |

**Fotomodus (Desktop):** Ziehen mit linker Maustaste dreht, Mausrad zoomt (auch +/− und
Pfeiltasten), `ESC` oder `F10` beendet. Spiel ist pausiert, HUD/Touch/Audio aus; Kamera orbitet
um Spieler oder aktives Auto mit Wand- und Bodenschutz. **Am Handy:** Kamera-Knopf oben links,
ein Finger dreht, zwei Finger zoomen (Pinch), Knopf „Beenden“.

**Geheimcodes (Desktop):** im laufenden Spiel tippen (3-s-Fenster, Groß/Klein egal, Umlaute als
AE/OE/UE); gesperrt in Pause, Menü, Fotomodus und Eingabefeldern. Liste und Wirkung siehe
`docs/WEB_GTA_GEHEIMCODES.md`.

### Im Fahrzeug (Desktop)
| Aktion | Taste |
| --- | --- |
| Gas / Bremse (rückwärts) | W / S |
| Lenken | A / D |
| Handbremse | Leertaste |
| Nitro | Shift / N |
| Ein-/Aussteigen | F |
| Hupe | H |
| Radio-Sender weiter (aus → 1 → 2 → 3 → aus) | R |
| Radio stumm / an | M |
| Pause | ESC / P |

### Touch (Handy)
- **Joystick links (analog)**: zu Fuß 360°-Laufen, im Auto Lenkung plus Gas/Bremse je nach
  Auslenkung.
- **Szene wischen**: Kamera drehen.
- **Buttons rechts**: Gas, Bremse, Handbremse, Nitro/Sprint, Sprung, EIN/AUS (Einsteigen,
  Interagieren, Mission/Laden/Taxi), Waffe, Feuer, Nachladen, Zielen.
- **Im Auto zusätzlich**: Buttons `HUPE` und `RADIO` rechts oben.
- **Oben links**: Pause-Button, `?`-Hilfe-Button und Kamera-Knopf für den Fotomodus.
- Touch-Steuerung ist in den Einstellungen auf `Auto` / `An` / `Aus` stellbar; `Auto` erkennt
  Touch-Geräte auch über groben Zeiger/Touchpunkte, nicht nur über den User-Agent.

## 7. Spielinhalte (Kurzreferenz)

- **Startwerte**: 500 $, Leben 100, Rüstung 0, Kestrel 9 mit 12/24 Schuss, Start zu Fuß neben dem
  Kestrel 240.
- **Missionen** (`MISSION_ORDER`): Küstenjagd (Rennen, Start Parkplatz Lagunenbucht, 8 Checkpoints,
  200 s, Preisgeld 800/650/500 $), Schmutzige Fracht (Flucht, Start Hafenkai Eisenkai, 3 Sterne,
  Tarnort Aurora Park, 180 s, 650 $), Nachtkurier (Lieferung, Start Kurierstand Neon Heights,
  3 Checkpoints, 75 s, 300–500 $ je Paketzustand), Schattenfahrt (Verfolgung, Start Amselgasse,
  140 s, 700 $), Heisse Ware (Autoklau Vipera RS, Start Parkbucht Eisenkai, 2 Sterne, Tiefgarage
  Lagunenbucht, 120 s, 750 $). Start per E am gelben Marker; zu Fuß wird ein passendes Fahrzeug
  gespawnt und bestiegen.
- **Begehbare Gebäude** (Tür mit E betreten, am Handy großer "Betreten"-Button; drinnen zu Fuß,
  "Verlassen"-Button oder Tür mit E; Theke mit E/Button öffnet das Ladenpanel bzw. Autohaus):
  Schrauberei Kalle, Eisen & Oel, Kuestenwurst, Autohaus Neon Bay, Neon Heights Tower (Lobby),
  Café Palmenhof, Kneipe Zum Rostigen Anker (Hafen), 24/7 Späti Palmenhain.
- **Autohaus Neon Bay** (Herr Brandt, Skyline-Allee/Neon Heights): 6 Ausstellungsautos mit
  Preisschildern; Kaufen (Garage im Spielstand) und Verkaufen (60 % des Kaufpreises, letztes Auto
  bleibt). Keine Probefahrt.
- **Läden** (Panel an der Theke im Laden, Pfeiltasten/Enter oder Klick):
  - Schrauberei Kalle (Eisenkai): Reparieren 50–150 $ (je Schaden), Umlackieren 100 $ (unter 50
    Hitze einen Stern weniger).
  - Eisen & Oel (Palmenhain): Munition 20/35/40 $ (Pistole/SMG/Schrotflinte), Vesper MK-2 350 $,
    Bellwether 12 600 $.
  - Kuestenwurst (Lagunenbucht): Hotdog 15 $ (Leben auf 100 %).
- **Taxi „Nachtfahrt“**: Taxistand Neon Heights, City Cab 90, E startet die Fahrt zu einem von
  7 Zielen (60–90 s Zeitlimit). Belohnung: 120–200 $ Grundgeld + bis 50 $ Zeitbonus + bis 40 $
  Trinkgeld + 25 $ für unfallfreie Fahrt. Abbruch bei Zeitablauf, zerstörtem/verlassenem Taxi,
  Verhaftung oder Ausscheiden.
- **Kiezpakete**: 25 feste Pakete (7 Neon Heights, 6 Palmenhain, 7 Eisenkai, 5 Lagunenbucht),
  automatisch einsammeln (1,8 m zu Fuß / 3 m im Auto), je 25 $, alle zusammen +500 $.
- **Erfolge**: 12 (Erster Job, Stadtbekannt, Paketsammler, Taxi-Tycoon, Sauberer Fahrer,
  Fahndung entkommen, Erste Waffe, Tuner, Schrauber, Stammgast, Kalter Krieger, Geldregen),
  sichtbar im Pausenmenü mit Statistik.
- **Fahndung**: Hitze 0..100, Sterne ab 10/25/45/65/85. Ohne Polizeisicht kühlt es nach 6 s Ruhe
  mit 2,0 Hitze/s ab. Verhaftung nach 2,5 s in Polizeinähe: Geldstrafe `max(100, Sterne × 100) $`,
  halbe Waffen-Reserve weg, Teleport zur Polizeiwache, Fahndung 0. Ausscheiden (Leben 0): Respawn
  am Krankenhaus/Startpunkt, keine Geldstrafe, Fahndung 0.
- **Radio**: Neonwelle 98.6 (Synthwave), Hafenloft 87.9 (Lo-Fi), Stahl & Strom 104.5 (Rock);
  R schaltet weiter, M stumm; zu Fuß in Autonähe leise hörbar.
- **Wetter**: klar/bewölkt/Regen mit Automatik, weiche Übergänge, nasse Straßen, Scheibenwischer
  am aktiven Auto; im Spielstand (`weather: { kind, auto }`) gespeichert.

## 8. Save-Format und LocalStorage-Schlüssel

| Schlüssel | Inhalt |
| --- | --- |
| `nebelhafen.save.v1` | Kompletter Spielstand (Version 1, JSON). Name aus Kompatibilitätsgründen beibehalten. |
| `webgta.settings.v1` | Legacy-/Spiegel-Einstellungen `{ preset }` (Abwärtskompatibilität, wird mitgeschrieben). |
| `webgta.weather.v1` | Nur noch Alt-Schlüssel: wird beim Laden einmalig in den Spielstand übernommen und entfernt. |

`GameSave` (Version 1):
- `version`, `savedAt`
- `player`: `x, y, z, heading, health, armor, cash, stamina`
- `weapons`: `active`, `owned[]`, `slots.{fists,pistol,smg,shotgun}.{magazine,reserve}`
- `wanted`: `level` (0..5), `heat` (0..1 normalisiert), `inPursuit`
- `vehicle`: `id, name, health, x, y, z, heading, color`
- `time`: `hours, day`
- `missions`: `completed[], failed[], active, checkpointIndex, timeLeftSec, packageCondition`,
  für Schattenfahrt `shadowTargetX/shadowTargetZ/shadowTargetHeading/shadowTargetArrived`
- `weather`: `kind` (`clear`/`cloudy`/`rain`), `auto` (bool)
- `pickups`: `collected[]` (Kiezpaket-IDs `kiezpaket-01`..`kiezpaket-25`)
- `stats`: `playTimeSec, distanceM, shotsFired, missionsCompleted, bustedCount, wastedCount,
  taxiJobs, repairs, repaints, hotdogs, kills`
- `settings`: `preset` (`low`/`medium`/`high`), `volume` (0..1), `touchControls`
  (`auto`/`on`/`off`), `aimAssist` (bool, Standard `true`), `steeringSensitivity`
  (`low`/`normal`/`high`, Standard `normal`), `joystickMode` (`analog`/`digital`, Standard `analog`),
  `lookSensitivity` (`low`/`normal`/`high`, Standard `normal`, Faktor 0,6/1/1,5),
  `carCameraDistance` (`near`/`medium`/`far`, Standard `medium`, Faktor 0,8/1/1,3),
  `vibration` (bool, Standard per Option `defaultSettings`: an auf Touch, aus auf Desktop)
- `achievements`: `{ [id]: true }`

Debug: `window.__webgta.getState().settings` liefert `lookSensitivity` und `carCameraDistance`.
Unbekannte Werte werden beim Laden verworfen und auf die Standardwerte gesetzt.
Im Pausen-/Startmenü stehen beide Optionen unter Einstellungen direkt unter der
Lenk-Empfindlichkeit; die Kamera übernimmt sie sofort.

Verhalten: Fehlende Felder werden mit Startwerten gefüllt (`sanitizeSave`), defekte oder falsche
Versionen werden zurückgesetzt (Status `corrupt`/`version`). Gespeichert wird beim Pausieren, alle
30 s (Autosave), beim Verlassen/Neuladen (`pagehide`) und bei Missions-/Fahndungsereignissen.
Im Startmenü erscheint bei vorhandenem Spielstand „Weiter“. „Neustart“ setzt den Fortschritt zurück,
behält aber die Einstellungen.

## 9. Presets und Performance

- **Presets**: Low / Medium / High / Ultra (`gfx/GraphicsPresets.ts`). Auto-Empfehlung beim ersten
  Start (Handy mit kleinem Schirm → Low, starkes großes Touch-Gerät → Medium, Desktop → High,
  schwacher Desktop → Medium). Seit v3.5 zusätzlich `readRendererString(gl)` +
  `detectPresetFromGpu(info, renderer)`: Software-Renderer und schwache Handy-GPUs (Mali-4xx,
  Adreno 1–4xx, PowerVR, alte Intel HD) → Low, nie Ultra. Der Hinweis im Startmenü
  (`.wg-preset-auto-note`) verschwindet nach manueller Wahl; `getState().presetAuto` liefert
  `{auto, suggested, gpu}`. Manuelles Preset gewinnt und wird in `webgta.settings.v1` und im Save
  gespeichert.
- **Lade-Pipeline (v3.5)**: Texturen und Modelle laden parallel (`Promise.all`), Bilder über
  `fetch` + `createImageBitmap` mit `resizeWidth/resizeHeight` (Canvas-Fallback), Modell-Konkurrenz
  12, HDRI gestaffelt (`sunset` zuerst). Ungenutzte Kenney-Gebäude (`city/*`) und
  `real-lamp`/`real-trashcan` werden nicht mehr geladen. Ladefortschritt in zwei Schritten
  („Texturen und 3D-Modelle … X % (a/b)“, „Welt wird aufgebaut …“), Timings unter
  `getState().loadTimings {assetsMs, texturesMs, modelsMs, buildMs, totalMs}`. `ChunkStreamer.forEach`
  und LOD-Bewertung nur bei Fokus-Chunk-Wechsel sparen Allokationen pro Frame.
- **Kontextverlust (v3.5)**: `webglcontextlost`/`webglcontextrestored` in `main.ts` – Schleife
  stoppen, Hinweis zeigen, nach Wiederherstellung neu laden.
- **Werte** (Auszug): Chunk-Radius 1/2/2, FPS-Limit 30/60/60, Pixel-Ratio-Cap 1,0/1,5/2,0,
  Schatten aus/1024 px @ 20 Hz/2048 px @ 30 Hz, Bloom aus/halb/voll, HDRI nein/ja/ja,
  Texturen 512/1024/2048, Verkehr 0,35/0,65/1,0, Partikel 250/600/1400, Regen aus/an/an.
- **Grafik-Runde 2 (v2.5)**: `envIntensity` 1 / 0,9 / 1,05 / 1,15 und `materialReflection`
  0,45 / 0,75 / 1,0 / 1,2 skalieren die Umgebungsreflexion je Stufe (`WorldMaterials.
  setReflectionScale`, `CarVisuals.setReflectionScale`: Autolack, Glas, Schaufenster, Pfützen,
  Wasser). God-Rays nur Hoch/Ultra. Wasser: 512-px-Normalmap mit mehr Wellenzügen, leichte
  Wellen-Dynamik in `updateWater`, zweiter breiterer Schaum-Saum (`foamWide`, `BayFoamWide`).
  Fahrbahn nutzt die neue ambientCG-Textur `Asphalt031` (Fallback `Asphalt012`).
  Debug: `getState().graphics` meldet `environment` (day/sunset/night/overcast/null), `hdri`,
  `envIntensity`, `materialReflection`. E2E: `e2e/webgta-hdri.mjs` (HDRI-Auswahl + Screenshots).
- **Dynamische Auflösung** 0,6–1,0 (Low/Medium/High mit unterschiedlicher Untergrenze).
- **Bündelung**: Welt über Texturatlas + Chunk-Batches (Schilder/Neon, Decals, Vegetation,
  Grundfläche), NPC- und Polizeiautos als InstancedMeshes, Fahrzeug-Rigs materialweise verschmolzen,
  Fußgänger instanced, Partikel als Points.
- **Messung**: `core/PerfMeter.ts`, Debug `window.__webgta.perf`, Overlay per F9. `GameRenderer`
  setzt `renderer.info.autoReset = false` und ruft `info.reset()` am Frame-Start, damit High mit
  Post-Processing echte Werte liefert (Browser-Check: 450 Calls / 822.095 Dreiecke, identisch in
  `getState` und `perf`). Details und Messreihen in `docs/WEB_GTA_PERFORMANCE.md`.

## 10. Build, Deploy und lokale Entwicklung

- **Befehle**:
  - `npm run dev` – Dev-Server (`tsx server.ts`, Port 3000 bzw. `PORT`).
  - `npm run build` – `tsc --noEmit` + `tsc -p tsconfig.webgta.json --noEmit` + `vite build`.
  - `npm test` – `node --import tsx --test "src/**/*.test.ts"`.
  - `npm run typecheck:webgta` – `tsc -p tsconfig.webgta.json --noEmit`.
- **Lokal**: `server.ts` leitet `/webgta` und `/webgta/` auf `web-gta.html` um (wie auf Vercel).
- **Vercel**: `vercel.json` mit `framework: vite`, `buildCommand: npm run build`,
  `outputDirectory: dist`. Rewrites: `/api/(.*)` → `/api`, `/webgta` und `/webgta/` →
  `/web-gta.html`, danach SPA-Catch-all auf `/index.html` (API, Models, Assets, `src/`, GLB/GLTF
  ausgenommen). Weiterhin nur **eine** Function (`api/index.ts`).
- **Cache-Header**: `/assets/webgta/(.*)` → `public, max-age=31536000, immutable`;
  `/images/(.*)` → 7 Tage; `/web-gta.html`, `/webgta`, `/webgta/` → `max-age=0, must-revalidate`.
- **SEO/Startseite**: `web-gta.html` mit Titel, Description, Canonical, Open Graph, Twitter Card;
  `public/robots.txt` und `public/sitemap.xml` verweisen auf `/webgta`; Banner auf der Startseite
  (`GamesHub.tsx`) und Vorschaubild `public/images/webgta-card.jpg`; schlankes Vorab-CSS für die
  Ladeanzeige in `web-gta.html`.
- Keine Function, keine Edge-Route, keine Environment-Variablen für Web GTA.

## 11. Tests und E2E

- **Unit-/Logiktests**: `npm test` (Node-Test-Runner mit `tsx`), aktuell **388 Tests** grün
  (Stand 18.12.2026, `npm test`; inkl. `gameplay/interiors.test.ts`: Betreten/Verlassen, Autohaus
  Kaufen/Verkaufen/letztes Auto, Speichern der Garage). Abgedeckt u. a. EventBus,
  GameLoop, Input-Bindings/Touch-Puffer, Tag-/Nacht-Zyklus, Wetter, Presets, Welt/Ampeln/Props/
  Atlas, Fahrphysik, Fahrzeugeingabe (inkl. Lenk-Empfindlichkeit/Joystick-Modus), Spieler/Kamera/
  Zielhilfe, Verkehrsvisuals, Polizei/Fahndung, Missionen (alle 5), Save (inkl. Einstellungen,
  Kameraeinstellungen und Wetter), Haptik, Audio/Radio, Läden, Extras (Taxi/Pakete), Erfolge,
  Fotomodus und Geheimcodes.
- **Strict-Typecheck**: `npx tsc -p tsconfig.webgta.json --noEmit` (nur `src/webgta`, strict,
  `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`).
- **E2E**: `e2e/webgta-e2e.mjs` (Playwright, Desktop + Touch 844×390/390×844 + Missionen),
  `e2e/webgta-fixes.mjs`, `e2e/webgta-mobile.mjs` (Handy-Layout 50–66),
  `e2e/webgta-features.mjs` (Läden, Taxi, Pakete, Missionen, Erfolge, Save, Touch, Performance) und
  `e2e/webgta-photo.mjs` (Fotomodus Desktop/Hoch/Quer, Pinch, Mission); Anleitung in
  `e2e/README.md`. Screenshots unter `e2e/screenshots/`,
  Ergebnisse unter `e2e/results/last-run.json`. Der Test nutzt `window.__webgta` nur lesend bzw.
  für reproduzierbare Ausgangslagen (Teleport). Im Headless-Software-Renderer der VM läuft das Spiel
  mit ca. 2 fps; echte Geräte-FPS sind damit nicht messbar.

## 12. Bekannte offene Punkte

- Echte Handy-/Desktop-FPS wurden nicht gemessen (nur Software-GL); Ziele High/Medium 60 FPS,
  Low 30 FPS sind auf echter Hardware noch zu bestätigen.
- Draw-Call-Ziele in der Innenstadt (High ~320 / Low ~110) sind noch nicht erreicht; Hauptposten
  sind Nicht-Welt-Objekte (Showcase-Fahrzeuge, Verkehr, VFX) und Fassadenmaterialien je Chunk.
- Große Auslieferungsgröße: laut `docs/WEB_GTA_RELEASE_CHECK.md` ca. 112,9 MiB roh / 87,3 MiB gzip
  in `dist/`, davon ca. 62,8 MB `public/assets/webgta/` inkl. ca. 10 MB nicht referenzierter
  Dateien (alte JPG-Texturen, ungenutzte Fahrzeug-/Baum-Modelle).
- Antialiasing wird beim Renderer-Start festgelegt; ein Wechsel Low → High zur Laufzeit schaltet
  MSAA nicht nachträglich ein. Texturgröße wird beim Preset-Wechsel nicht neu geladen.
- Vibration, Scheibenwischer und NPC-Bremslichter sind einfach gehalten (siehe Features). Das
  orange „Glow-Band“ im Nachtbild der Innenstadt ist der beabsichtigte Neon-Werbestreifen über der
  Ladenfront (`world/buildings.ts`) im Sign-Atlas/Bloom und kein Fehler.
- Fotomodus am Handy/Touch wurde in `0f08b5c` mit `e2e/webgta-photo.mjs` im Cloud-Browser mit
  Touch-Emulation geprüft; echte Handys fehlen. Der Grafik-Pass `84f5a05` ist noch nicht im
  Browserbericht; die E2E-Skripte brauchen Playwright/Chromium und laufen in der VM nicht. `docs/WEB_GTA_TESTBERICHT_2.md`
  beschreibt den Stand `5417ddd`; dort offen: M1 (ESC im Laden öffnet zusätzlich Pause), M2
  (Missions-Hinweis auf Touch nicht antippbar), K1 (Statistik Distanz/Spielzeit 0), K2 (Radio-
  Overlay im Pausenmenü), K3 (Schattenfahrt-Start auf Bordsteinkanten). Ein vollständiger neuer
  Browser-Durchlauf auf dem aktuellen Stand steht aus.
- `e2e/README.md` beschreibt nur `webgta-e2e.mjs`; die drei neueren Skripte (`webgta-fixes.mjs`,
  `webgta-mobile.mjs`, `webgta-features.mjs`) fehlen dort. `e2e/results/` ist nicht in `.gitignore`.
- Audio ist im Headless-Browser nicht hörbar prüfbar; echte Handys wurden nur emuliert getestet.
- Parallele Chats arbeiten aktuell an `e2e/` + `docs/WEB_GTA_TESTBERICHT_3.md` (Gesamt-Browsertest)
  und an `world/*`, `gfx/*`, `vfx/*`, `main.ts` (Blocker beheben). `docs/WEB_GTA_TESTBERICHT_2.md`
  beschreibt den älteren Stand; neue Browser-/E2E-Ergebnisse können sich noch ändern. Ein neuer
  Browser-Bericht auf dem aktuellen Stand steht aus.
