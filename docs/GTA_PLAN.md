# GTA FM – Bauplan (Ideen & Umsetzung)

Ziel: GTA FM soll wie ein kleines Open-World-Spiel wirken, ohne dass Grafik oder Sounds von Hand „gemalt“ werden müssen. Alles basiert auf Daten, prozeduraler Erzeugung, CC0-Assets und WebAudio.

## Stand v1.7 – Ausbau Etappe 2 (umgesetzt)
- **Speedway-Tribüne** im Infield Süd (x 64..92, z 176..183): 4 PBR-Betonstufen mit Holzbänken, Stahlstützen, Wellblechdach und gemaltem Schild „NEON BAY SPEEDWAY · TRIBÜNE · KURVE 4“; eigene Betonfläche `speedway-fan-zone`.
- **Paddock**: 4 Team-Zelte hinter der Boxenmauer (gedeckte Stofffarben, Stahlgestänge, Rück-/Seitenwände, Werkbänke, Werkzeugkisten, Team-Banner), zwei zusätzliche Reifenstapel neben den Zelten sowie ein **Race-Control-Turm** aus Beton, Glasaufsatz und Wellblechdach am Paddock-Ende (x 92.8, z 163) mit Schild.
- **Promenade & Parks**: 10 Bogenlampen entlang der Waterfront-Promenade, je eine Parklaterne in den sechs Stadtparks, zusätzliche Blumen/Büsche an den Rasenkanten.
- Bestehende Infield-Bepflanzung (Baum, Busch) und ein Reifenstapel wurden aus der Tribünenfläche verschoben.

## Stand v1.7 – Umgebungs-Upgrade (umgesetzt)
- **Echte CC0-GLB-Umgebung statt KI-Klötze**: `src/data/gtaFmAssets.ts` und `src/data/gtaFmEnvironment.ts` listen alle lokalen Assets; `src/game/gtaFmModels.ts` lädt zusätzlich Kenney City Kit Roads (`roads/`: Straßenlaternen, Leitkegel, Bauabsperrung, Bauzaun, Schilder, Ampel, Container, Strommast) und Kenney Nature Kit (`nature/`: Palmen, Laubbäume, Kiefern, Büsche, Gras, Blumen, Holzzäune, Schilder, Steine) und färbt Laub/Holz auf gedeckte Naturtöne. Stadt-Gebäude nutzen GLB-Modelle für alle `GTA_BUILDINGS` (inkl. Industriehalle, Depot, Paddock); die alten Skyline-Boxen sind entfernt.
- **Dichte & Kulissen**: ~45 zusätzliche GLB-Kulissen-Gebäude außerhalb von `GTA_BLOCK_BOUNDS` (Süd-Reihe, Ost-/Westrand, gegenüber der Bucht), Laternen, Straßenbäume, Park-Grün, Büsche, Blumen, Zäune, Schilder, Kegel, Barrieren, Bauzäune, Mülldeponie-Container, Strommasten und gelbe Poller. Dichte nach Grafikstufe: Low = nur `all`, Normal = `all`+`normal`, High = alles. Reifenstapel an Drift-Gelände, Boxengasse und Grünstreifen als ein `InstancedMesh` aus Torus-Reifen.
- **Echte PBR-Texturen** (`src/game/gtaFmPbr.ts`, Poly Haven CC0 als WebP): Asphalt (`asphalt`), Gehweg (`sidewalk`), Beton (`concrete`), Gras (`grass`), Backstein (`brick`), Fassade (`facade`), Wellblech (`corrugated`). Flächen-Geometrien kacheln ihre UVs in Weltmetern (5 m Asphalt/Gras, 2,4 m Gehweg, 3,4 m Beton); Normal- und Roughness-Maps sind aktiv, Canvas-Texturen bleiben Fallback.
- **Atmosphäre**: Natürlicher Sonnenuntergang statt Neon/Nacht. Poly-Haven-HDRI `industrial_sunset_02_puresky_1k.hdr` als Umgebungslicht/Reflexion, Sky-Shader mit blauem Zenit, warmem Horizont und Sonnenscheibe über der Bucht im Nordwesten, `FogExp2` in warmem Dunst (0,0052/0,0045/0,0038 je Stufe), weiche PCFSoft-Schatten der Sonne (folgt dem Fokuspunkt), kühles Fülllicht. Regen, Pfützen, Neonstreifen, Unterboden-Glow, Flutlicht-Kegel, Radio-Beacon-Glow und Rooftop-Boxen sind entfernt; Schilder, Ladenfronten, Markisen und Reklametafeln sind gemalt (kein `toneMapped:false`-Neon).
- **Barrieren/Speedway**: Leitplanken als verzinkte Doppelholm-Konstruktion mit Pfosten, Reifenwälle als echte Torus-Reifen, Beton-Inseln mit PBR-Beton, Container als `RoundedBoxGeometry` mit Wellblech-PBR, Gantry mit gemaltem Schild, Checkpoint-Tore in gedecktem Amber/Petrol. Wasser animiert über Roughness statt Emissive.
- **Grafikprofile**: `rain` heißt jetzt `atmosphereParticles` (Low aus, Normal/High an); `environmentIntensity` 0,28/0,4/0,5; Bloom im High-Profil nur noch dezent (Stärke 0,24, Schwelle 0,9). Low/Normal/High bleiben umschaltbar.
- **Tests/Doku**: neuer Test `src/game/gtaFmEnvironment.test.ts` prüft GLB-/Textur-Vollständigkeit und Größenbudget, Kulissen außerhalb der Stadt, Props nicht auf Fahrspuren/Speedway/Drift/Parkbuchten und Boden-Patches; `gtaFm.test.ts` auf `atmosphereParticles` angepasst; `public/assets/gta/README.txt` und `NOTICE-polyhaven.txt` aktualisiert.

## Stand v1.7 (umgesetzt)
- **NPC-Verkehr „Südring + Innenringe“** (v1.7, erweitert): Südring (z = 80/132, x = -80/80) plus zwei Innenringe auf den Straßen x = 0 und z = 0 (Blöcke x = -80..0 bzw. 0..80, z = 0..80), jeweils im und gegen den Uhrzeigersinn im Rechtsverkehr; 6/9/12 Autos je nach Grafikstufe (Low/Normal/High), GLB-Modelle der bestehenden CC0-Autos mit Lackfarbe, prozeduraler Fallback. Reine Logik in `src/game/gtaTraffic.ts` (`createGtaTrafficCars`, `stepGtaTraffic`, `getGtaTrafficColliders`): Autos bremsen vor Kurven, vor anderen Autos und vor dem Spieler (zu Fuß oder im Fahrzeug), Spurwechsel gibt es nicht. Verkehrsautos sind für das Spielerfahrzeug harte Kollider (Auffahrschutz); zu Fuß sind sie Ghost (kein Blockieren). Auf der Minimap erscheinen die Autos als farbige Punkte.
- **Parkbuchten an x = 0 und z = 0** (v1.7, erweitert): `GTA_PARKING_BAYS` in `src/data/gtaFm.ts` (2,6 m tief in den Gehweg vertieft, 6 m lang, vollständig hinter dem Fahrbahnrand bei 4,2 m) mit Helfern `getGtaParkingBayRect`, `getGtaParkingBayCenter`, `isInGtaParkingBay`; Bodenhöhe 0,02 m. Die 9 parkenden Autos (`car-1`..`car-9`) stehen in Buchten, der Gratis-BMR 336i (`GTA_TEST_VEHICLE_SPAWN = (-16, 5.5)`) auf dem Parkstreifen vor der FM Garage. In `GtaFmGame.tsx` werden Gehwege an den Buchten unterbrochen, Asphaltflächen, Bordsteine und weiße Markierungen ergänzt.
- **Kurierfahrt / Liefermission** (v1.7): am Kontakt-HQ annehmen (Taste E/Button) → 3 Stopps in Reihenfolge: Hafen-Promenade (0,-28) → East Mall (80,100) → Speedway-Einfahrt (64,136), Radius 7 m, Zeitlimit 150 s. HUD (Desktop unter der Orts-Karte, Handy-Banner oben) mit Stopp, Timer, Distanz und Bestzeit; Toast bei Start/Stopp; 3D-Zielmarker (Lichtsäule, Ringe, Schild mit Stoppnamen) und pulsierende Raute auf der Minimap; Ergebnis-Overlay bei Erfolg (Lieferzeit, Bestzeit, „Neue Bestzeit!“) und Fehlschlag (Zeit abgelaufen, Stopps geschafft); Bestzeit lokal in `fmplays_gta_fm_delivery_v17`; Sounds `playDeliveryStop/Complete/Failed`. Logik in `src/data/gtaFm.ts` (`GTA_DELIVERY_STOPS`, `startGtaDelivery`, `stepGtaDelivery`, `getGtaDeliveryStop`, `formatGtaDeliveryTime`, Storage-Helfer), Tests in `src/game/gtaFm.test.ts`.

## Stand v1.6 (umgesetzt)
- **Motorrad/Motocross „MX 450“** (v1.6): eigenes Fahrzeugprofil (`kind: 'bike'`, RWD, Einzylinder-Soundprofil `single`, 118 kg, 42 m/s, Radstand 1.48, Grip 9.6, Handbremse 1.9), CC0-Modell `cars/green-motocross-bike.glb` (mint.gg, ~19.600 Dreiecke, PBR, targetWidth 0.92), Bike-Kamera-Rigs (Chase näher, Helm-Cam), Schräglage beim Fahren; Auswahl im Panel/Mobile-Menü.
- **Checkpoint-Rennen „Neon Bay Speedway“** (v1.6): 2 Runden, 8 Tore (`[1,2,3,0,1,2,3,0]`), Startaufstellung (54, 148, yaw π/2), 3 s Countdown mit Eingabesperre, Renn-HUD (Runde, Checkpoint, Zeit, Bestzeit), 3D-Tore mit Lichtsäulen und Labels (nächstes Tor gelb pulsierend), Ergebnis-Overlay (Gesamtzeit, Beste Runde, Top-5), Taste `R` + Buttons „Rennen“/„Neustarten“; Logik in `src/data/gtaFm.ts` (`stepGtaRace`, `startGtaRace`, `getGtaRaceCheckpointGate`), Tests in `gtaFm.test.ts`.
- **Bestenliste** (v1.6): Neon-Tabelle `gta_fm_race_times` (`account_ref`, `username`, `track_id`, `vehicle_id`, `total_ms`, `best_lap_ms`, `created_at`), API `/api/gta-fm/leaderboard` (GET/POST, Admin-only, Plausibilitätsprüfung `isPlausibleGtaRaceResult`, Top 10), Dev-In-Memory-Fallback in `server.ts`, Client-Fallback + Merge mit localStorage (`fmplays_gta_fm_leaderboard_v16`), Modal im Spiel (`gta-fm-leaderboard-modal`).
- **Stadt + Süd-Zone** (v1.5): Straßenraster x = [−80, 0, 80], z = [0, 80, 132]; Süd-Zone (z 142..196) mit Industriehalle/Depot, Drift-Gelände (x −70..−10, z 148..190, Reifenwälle, Beton-Inseln) und Neon Bay Speedway (Ring 104 × 40 m, Infield-Kollider, Leitplanken, Flutlichter, Gantry).
- **Fahrzeuge** (v1.5): BMR 336i (BMW-E36-Klasse, RWD, driftfreudig, `cars/bmr-336i.glb`) und Volt E (Tesla-Stil, AWD, sofortiges Drehmoment, Rekuperation, CC0 `cars/white-electric-car.glb`). Auswahl im Panel/Mobile-Menü, gespeichert in `fmplays_gta_fm_vehicle_v15`.
- **Physik/Kamera**: eigene Configs in `gtaFmPhysics.ts`; Kamera-Modi `chase`/`far`/`hood` (Taste C) über `getDriveCameraRig`.
- **Lap-Timer** (v1.5): 4 Tore in Reihenfolge (Start/Ziel → K1 → K2 → K3), Rundenzeit + Bestzeit (`fmplays_gta_fm_best_lap_v15`).
- **Sound**: WebAudio-Profile `inline6` (Sechszylinder, Pops/Fehlzündungen), `electric` (Surren, Rekuperation) und `single` (Einzylinder, Pops), Reifenquietschen, Bremsen, Crash, Renn-Beeps/Checkpoint/Finish, Stadt-Atmosphäre, Mute/Volume.
- **Grafik**: Low/Normal/High bleibt; prozedurale Texturen für Startlinie, Streifen, Reifenwälle, Container, Drift-Pad.

## 1. Stadt data-driven
- Stadt als Datenmodell statt fester Geometrie: `districts` (z. B. Downtown, Hafen, Hügel), `roadNodes`, `roadEdges` mit Spuren, Tempolimit, Gehwegen und Zonen.
- Gebäude als Prefab-Kits: wenige Grundformen (Turm, Block, Halle, Tankstelle, Lagerhaus) werden mit Parametern (Höhe, Breite, Farbe, Dachtyp, Schild) instanziert.
- Kollisionen und Spawn-Punkte kommen aus denselben Daten (wie bisher `GtaFmGame`-Spots), damit Straßen, Fahrzeuge, Missionen und Multiplayer dieselbe Karte nutzen.
- Erweiterbar ohne Code: neue Map = neue JSON-Datei mit Districts/Edges/Prefabs.

## 2. Assets (CC0, kein Selbermalen)
- CC0-Pakete nutzen: Kenney (City Kit, Car Kit, Audio), Quaternius (Low-Poly-Städte/Autos), Poly Haven (HDRI/Texturen, CC0).
- Nur `.glb` nach `public/assets/gta/` legen, vorher optimieren: Dreiecke reduzieren, Draco/meshopt, Texturen als KTX2/WebP, ein Material pro Kit.
- Fallbacks: Wenn ein Asset fehlt, rendert das Spiel weiter mit den vorhandenen Primitiv-Prefabs (Box/Zylinder mit Materialfarbe).
- Einheitliche Skala (1 Einheit = 1 m), Pivot am Boden, klare Namenskonvention.

## 3. Texturen & Look prozedural
- Canvas-Texturen zur Laufzeit: Asphalt mit Rauschen/Kratzern, Fassaden mit Fenster-Raster, Bürgersteig-Fliesen, Dächer, Werbeplakate.
- Neon-Schilder: Canvas-Text + Emissive-Material + Bloom (im High-Profil), flackern leicht.
- Tageszeit/Wetter über Lichtfarbe, Nebel und Skybox-Farbe; Nacht = Neon + Straßenlaternen.
- Bestehende Qualitätsprofile (`low` bis `ultra`) steuern Schatten, Partikel,Bloom und Sichtweite.

## 4. Sounds über WebAudio (keine Dateien nötig)
- Motor: Oszillator-Sägezahn + Tiefpass + Gain, Pitch/Lautstärke aus Drehzahl; pro Fahrzeugklasse anderer Klang.
- Reifen: gefiltertes Rauschen bei Drift/Bremsen; Crash: kurzer Noise-Burst + Tiefton; Hupe: zwei Oszillatoren.
- Umgebung: Stadtrauschen, Schritte, Tür/Funk, Missions-Jingle als kurze Synth-Sequenzen.
- Radio: 2–3 Pattern-basierte Synth-Sender (Lo-Fi, Electro, Rock-Riff) mit Umschalt-Taste; optional später CC0-Musik unter `public/audio/`.
- Lautstärke-Regler + Mute; AudioContext erst nach erster Nutzer-Interaktion starten (Mobile-Policy).

## 5. Gameplay-Bausteine
- Missionen als JSON: Checkpoint-Rennen, Lieferung, „Überlebe X Sekunden“, Taxi/Verfolgung.
- Verkehr: NPC-Autos folgen Road-Graph-Spuren mit Abstandstempomat, Stopp an Ampeln/Kreuzungen; Low-Spec reduziert Anzahl.
- Fahndung/Heat: Stufe 0–5, Polizei nutzt denselben Road-Graph; Strafe/Reset bei Festnahme.
- Waffen/Interaktionen später; zuerst Fahren, Missionen, Radio, Stadtgefühl.

## 6. GTA-Multiplayer (über bestehende HTTP-Räume)
- Kein WebSocket auf Vercel Hobby (nur eine Function): HTTP-Polling wie im Subway-Multiplayer, aber mit niedrigerer Frequenz (z. B. 5–8 Hz) und kompakten Positionen.
- Zuerst **Ghost-Multiplayer**: anderen Spielern als halbtransparente Autos folgen, keine Kollisionen nötig.
- Checkpoint-Rennen: gemeinsamer Seed/Strecke, Startzeit vom Host, Fortschritt = nächster Checkpoint; Ergebnisse über bestehendes Room-System.
- Lobby-Browser, Schnellbeitritt und Auto-Rejoin aus `multiplayerClient.ts` / `MultiplayerModal.tsx` wiederverwenden.
- Später: Team-Modi, Cops & Robbers, Bestenlisten in Neon.

## 7. Performance auf Handy
- Stadt in Chunks (z. B. 100 m) laden/entladen, LOD für Gebäude und Autos.
- InstancedMesh für Laternen, Bäume, Fenster, Reifen; Draw-Calls klein halten.
- Bestehende Touch-Steuerung (`gtaTouchControls.ts`) und kompaktes Handy-HUD weiterverwenden.
- Ziel: 30 fps auf Mid-Range-Handys im Low/Medium-Profil, 60 fps auf Desktop.

## 8. Reihenfolge (Roadmap)
1. ~~Road-Graph + District-Datenmodell, Stadt daraus generieren, Kollisionen/Spawns ableiten.~~ (v1.5: Stadt + Süd-Zone)
2. ~~Prozedurale Texturen/Neon + WebAudio-Motor/Reifen/Crash + Radio-Synth.~~ (v1.5)
3. ~~Motorräder/Motocross + Checkpoint-Rennen mit Bestenliste.~~ (v1.6: MX 450, Speedway-Rennen, `/api/gta-fm/leaderboard` + Neon-Tabelle `gta_fm_race_times`)
4. ~~NPC-Verkehr + Lieferung (Kurierfahrt).~~ (v1.7: Südring-Verkehr + Innenringe auf x = 0 / z = 0 mit Parkbuchten, Kurierfahrt am Kontakt-HQ) → offen: Verfolgungsmission, Heat/Polizei-Grundlage, Ampel-/Kreuzungslogik für den Verkehr.
5. GTA-Ghost-Multiplayer + Checkpoint-Rennen mit Lobby-Liste/Schnellbeitritt/Auto-Rejoin.
6. Asset-Pass mit CC0-GLB-Kits, LOD/Chunks, Handy-Feinschliff.
