# GTA FM – Bauplan (Ideen & Umsetzung)

Ziel: GTA FM soll wie ein kleines Open-World-Spiel wirken, ohne dass Grafik oder Sounds von Hand „gemalt“ werden müssen. Alles basiert auf Daten, prozeduraler Erzeugung, CC0-Assets und WebAudio.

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
1. Road-Graph + District-Datenmodell, Stadt daraus generieren, Kollisionen/Spawns ableiten.
2. Prozedurale Texturen/Neon + WebAudio-Motor/Reifen/Crash + Radio-Synth.
3. NPC-Verkehr + 3–5 Missionstypen + Heat/Polizei-Grundlage.
4. GTA-Ghost-Multiplayer + Checkpoint-Rennen mit Lobby-Liste/Schnellbeitritt/Auto-Rejoin.
5. Asset-Pass mit CC0-GLB-Kits, LOD/Chunks, Handy-Feinschliff, Neon-Bestenlisten.
