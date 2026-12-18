# Web GTA – Performance-Optimierung (Presets, LOD, Messung)

Stand: Dezember 2026 · Datei: `docs/WEB_GTA_PERFORMANCE.md`

## Ziel

Web GTA soll auf Handys (Freebuff-App / Handy-Browser) flüssig laufen, ohne die Optik auf High zu zerstören.
Vorher: ca. 5 Mio. Dreiecke laut Nutzer-Messung, im eigenen Software-Renderer sogar 14–35 Mio. Dreiecke je nach Ort (siehe unten), ~10 FPS laut Nutzer auf High.

## Messmethode

- Umgebung: Freebuff-Vorschau, Chromium 1024×659, DPR 1, **Software-GL** (keine echte GPU / kein echtes Handy).
- Kamera: Third-Person-Kamera am Spieler, Yaw je Ort fest; 36 Update-Schritte zum Streamen der Chunks, 500 Fixed-Steps für Verkehr/Polizei, danach ein Frame mit `GameRenderer.render()`.
- „Vorher“: unveränderter Stand von `HEAD` (Git-Archiv in `.baseline/`, nur mit `renderer.info.reset()`/`autoReset=false` und Debug-Expose instrumentiert, nicht committed), frisch je Preset geladen, damit die Chunks mit dem jeweiligen Preset gebaut werden.
- „Nachher“: aktueller Stand, gleiche Prozedur, Preset-Wechsel inkl. Chunk-Neubau.
- Werte: `renderer.info.render.triangles` / `.calls` inkl. Post-Pipeline (bei High/Medium zusätzlich ein Schatten-Update-Frame, weil Schatten mit 30 bzw. 20 Hz neu gebacken werden; „steady“ = Frame ohne Schatten-Neubau). Volle Verkehrsdichte = Preset-Dichte, Verkehr wird vor der Messung auf dem festen Schritt hochsimuliert (Autos/Pedestrian-Zahlen schwanken je nach Ort und Moment).
- **Wichtig:** FPS aus Software-GL sind nicht aussagekräftig für echte Geräte. Die Dreiecks- und Draw-Call-Zahlen sind es sehr wohl.

Orte: Innenstadt (−80, −80), Wohnviertel (140, −120), Strand (360, 655), Hafen (−320, 650), Autobahn (560, 0).

Hinweis: Die Messungen fanden vor dem Rebase mit den Parallel-Chats (Missions-/Verkehrs-Balance, Radio) statt. Welt-, Renderer- und Preset-Zahlen bleiben davon unberührt; die Anzahl der Verkehrsfahrzeuge kann nach dem Rebase minimal anders ausfallen.

## Ergebnis Vorher → Nachher

### High (Desktop, Schatten 2048 px, Bloom voll, HDRI, Texturen 2048)

| Ort | Dreiecke vorher | Dreiecke nachher (mit Schatten) | Draw Calls vorher | Draw Calls nachher (mit Schatten / steady) | Chunks |
|---|---:|---:|---:|---:|---:|
| Innenstadt | 27.461.760 | **1.051.838** (−96 %) | 1.193 | **713 / 574** | 21 |
| Wohnviertel | 34.989.426 | **906.507** (−97 %) | 1.359 | **752 / 600** | 21 |
| Strand | 14.283.163 | **531.829** (−96 %) | 807 | **495 / 388** | 13 |
| Hafen | 14.509.905 | **321.580** (−98 %) | 967 | **545 / 477** | 13 |
| Autobahn | 31.905.010 | **1.023.933** (−97 %) | 824 | **642 / 498** | 18 |

Startkamera (erste Messung nach Instrumentierung, vor der Optimierung): 17.008.696 Szenen-Dreiecke, 23.887.349 Renderer-Dreiecke / 878 Calls inkl. Schatten und Bloom. Größte posten: Gras 11,77 Mio., Hydranten 1,71 Mio., Blumen 0,86 Mio., echte Bäume 0,64 Mio., Straßenlaternen 0,49 Mio.

### Medium (Schatten 1024 px @ 20 Hz, halbes Bloom, Texturen 1024, kein AA)

| Ort | Dreiecke vorher | Dreiecke nachher (mit Schatten) | Draw Calls vorher | Draw Calls nachher (mit Schatten / steady) | Chunks |
|---|---:|---:|---:|---:|---:|
| Innenstadt | 27.165.426 | **761.365** (−97 %) | 1.287 | **586 / 468** | 21 |
| Wohnviertel | 33.493.945 | **701.385** (−98 %) | 1.412 | **644 / 539** | 21 |
| Strand | 14.080.129 | **440.818** (−97 %) | 562 | **404 / 302** | 13 |
| Hafen | 14.287.253 | **209.684** (−99 %) | 408 | **293 / 226** | 13 |
| Autobahn | 30.217.356 | **957.335** (−97 %) | 750 | **542 / 407** | 18 |

### Low (keine Schatten, kein Bloom, Texturen 512, 30 FPS, 1 Chunk Radius)

| Ort | Dreiecke vorher | Dreiecke nachher | Draw Calls vorher | Draw Calls nachher | Chunks |
|---|---:|---:|---:|---:|---:|
| Innenstadt | 3.192.355 | **171.860** (−95 %) | 754 | **269** | 5 |
| Wohnviertel | 4.103.455 | **184.012** (−96 %) | 808 | **347** | 5 |
| Strand | 1.000.452 | **66.320** (−93 %) | 105 | **96** | 4 |
| Hafen | 767.120 | **45.888** (−94 %) | 85 | **83** | 4 |
| Autobahn | 4.321.094 | **120.728** (−97 %) | 206 | **176** | 5 |

Ziele: High unter 1,5 Mio. Dreiecke → **erreicht** (max. 1,05 Mio. inkl. Schatten und vollem Verkehr). Medium spürbar weniger → **erreicht** (ca. 0,21–0,96 Mio.). Low auf Mittelklasse-Handy → 46k–184k Dreiecke, 512-px-Texturen, keine Schatten/Bloom, 30 FPS, Auflösung bis 0,6 skalierbar.

Draw Calls: Die Zahlen liegen bei vollem Verkehr über dem angepeilten ~400. Der Grund ist sichtbar: Die Welt selbst braucht pro Chunk nur noch wenige Dutzend Calls (Gebäude, Vegetation und Schilder sind gebündelt/instanced), aber jedes nahe NPC-Auto in `traffic/carVisuals.ts` ist eine Gruppe aus ~13 Einzelmeshes (52 Autos ≈ 600+ Calls). `traffic/*` gehört zum parallelen Missions-/Verkehrs-Chat und wurde hier nicht angefasst. Ohne diese Traffic-Nähe bzw. mit wenig Verkehr liegt High in der Stadt bei ca. 250–400 Calls (z. B. Wohnviertel steady 600 mit 52 Autos; World-Anteil ~70–170 Calls). Offener Punkt für den Traffic-Chat: nahe NPC-Autos je Fahrzeugart als InstancedMesh bündeln (analog zum bereits vorhandenen Fern-LOD).

## FPS (nur Software-GL-Referenz, nicht Geräte-FPS)

- High vorher (volle Stadt): ca. 0,2 FPS / > 5 s pro Frame im Software-Renderer; Nutzer-Messung auf High: ca. 10 FPS.
- High nachher am Start (Software-GL, 1024×659): 1,1 FPS, 925 ms/Frame bei 760k Dreiecken / 739 Calls.
- Low nachher im laufenden Spiel (Software-GL, Handy-Emulation, nach Dynamic-Resolution auf 0,6): 3,1 FPS, 318 ms/Frame, 93k Dreiecke / 297 Calls.
- Echte Handy-/Desktop-FPS wurden **nicht** gemessen (keine echte GPU verfügbar). Auf echter Hardware sollen High/Medium 60 FPS und Low 30 FPS liefern; die dynamische Auflösung (0,6–1,0) fängt langsame Geräte ab.

## Was optimiert wurde

1. **Messung:** `src/webgta/core/PerfMeter.ts` (Ringpuffer für Frame-Zeiten, FPS, Avg/p95/Max, `renderer.info`, `performance.memory`, Render-Scale, Pixel-Ratio, Viewport). Debug-Zugriff `window.__webgta.perf` (`snapshot()`, `reset()`, `toggleOverlay()`, `isOverlayVisible()`). Overlay nur per **F9**, nicht im normalen HUD. `renderer.info.autoReset = false`, Reset am Anfang von `GameRenderer.render()` – damit zählen Schatten-, Bloom- und Output-Pass mit. Tests in `core/PerfMeter.test.ts`.
2. **Presets & Geräteerkennung:** `detectDefaultPreset`/`readDeviceInfo` (Touch, kleiner Bildschirm, Kerne, RAM). Ohne gespeichertes Preset: Handy mit kleinem Schirm → Low, starkes großes Touch-Gerät → Medium, Desktop → High (schwache Desktops → Medium). Manuelles Preset im Menü gewinnt und wird in `webgta.settings.v1` **und** im Save (`settings.preset`) gespeichert; Auto-Erkennung schreibt ihr Ergebnis beim ersten Start ebenfalls fest, damit der SaveManager es nicht mit „medium“ überschreibt.
3. **Renderer:** Pixel-Ratio je Preset begrenzt (Low 1,0 / Medium 1,5 / High 2,0), dynamische Auflösung 0,6–1,0 über ein Frame-Zeit-Fenster, Schatten-Update-Drossel (High 30 Hz, Medium 20 Hz, Low aus), Schattenmap 512/1024/2048, Antialiasing nur High, Bloom Low aus / Medium halb / High voll, HDRI auf Low aus (prozeduraler PMREM-Fallback), Wolken-Detail `uDetail` im Sky-Shader (Low 0,35 / Medium 0,7 / High 1,0), FPS-Limit im `GameLoop` (Low 30, sonst 60), Tab-Wechsel pausiert Loop und setzt Schatten zurück (`visibilitychange`).
4. **Welt / Chunks:** Neue `world/assetLods.ts` – schwere Poly-Haven-Modelle (Gras, Blumen, Hydrant, Barrier, Boulder, Bäume, Büsche, Lampen, Mülltonnen, Müllbeutel) bekommen leichte LOD-Ersetzungen. Laternen/Mülleimer als prozedurale Low-Poly-Geometrie. Weit entfernte Chunks (`lod: 'far'`) nutzen Vegetations-LODs und lassen Mikro-Props, Decals, Pflasterdetails, Pfützen und Lampenglow weg; Low nutzt Vegetations-LODs sogar im Nahbereich und spart Pflanzkübel. Gras-/Blumenanzahl je Qualitätsstufe (7/4/2 bzw. 6/3/0). Leuchtschilder, Graffiti, Poster und Straßenschilder werden je Material und Chunk als **InstancedMesh** gebündelt; nur noch ein Straßenschild pro Kreuzung und ein Name pro Chunk. Markierungen/Details als Merged Meshes. Chunk-Radius explizit je Preset (1/2/2), Preset-Wechsel baut geladene Chunks synchron neu.
5. **Fahrzeuge (LOD-Fix):** `VehicleRig.setLod(far)` blendet jetzt auch Licht-Overlays, Blaulicht, Dachschild, Detailgruppe, Spotlicht und Schattenwurf aus. Neu: `VehicleManager.updateLodOnly()` – auch **zu Fuß** werden die geparkten Showcase-Autos per LOD aktualisiert (vorher blieben sie dauerhaft auf Nah-Detail mit ~1.600 sichtbaren Meshes, das war ein großer Draw-Call-Fresser). Bei Fahrzeugen weit (> 62 m) weg bleiben nur Karosserie/Räder.
6. **Speicher/Leaks:** `disposeChunk` gibt weiterhin alle Chunk-Ressourcen frei; neue instanzierte Schilder/Decals sowie gebündelte Meshes werden mit entsorgt; `AssetLibrary.dispose` gibt auch Texturen frei; doppelte Anisotropie-Zuweisung behoben. Geprüft mit 40 Teleport-/Chunkwechseln über 4 Runden (10 Orte, High): Geometrien pendeln zwischen 390 und 502, Texturen steigen im ersten Durchlauf von 130 auf 148 (Shader-/Asset-Caches) und bleiben dann konstant auf 148; keine steigende Tendenz, Verkehr max. 13 Autos / 21 Peds, Polizei 1 Fahrzeug, 0 Wracks im Test. (Das entspricht mehreren Minuten Fahrt mit ständigem Chunk-Laden/Entladen.)

## Preset-Übersicht

| Einstellung | Low | Medium | High |
|---|---|---|---|
| Chunk-Radius | 1 | 2 | 2 |
| FPS-Limit | 30 | 60 | 60 |
| Pixel-Ratio-Cap | 1,0 | 1,5 | 2,0 |
| Min. Render-Scale | 0,6 | 0,65 | 0,75 |
| Antialiasing | aus | aus | an |
| Schatten | aus | 1024 px @ 20 Hz | 2048 px @ 30 Hz |
| Bloom | aus | halb (0,5) | voll (1,0) |
| HDRI | nein (prozedural) | ja | ja |
| Himmel-Detail | 0,35 | 0,7 | 1,0 |
| Texturen | 512 | 1024 | 2048 |
| Verkehr / Peds | 0,35 / 0,3 | 0,65 / 0,6 | 1,0 / 1,0 |
| Partikel-Budget | 250 | 600 | 1400 |
| Regen / Atmosphäre | aus | an | an |

## Verifikation im Browser

- Frischer Desktop-Start ohne Speicherstand → **High**, in `webgta.settings.v1` gespeichert, 60 FPS Limit.
- Handy-Emulation (390×844, Touch, `pointer: coarse`) ohne Speicherstand → **Low**, 30 FPS Limit, gespeichert.
- Manuelles Preset im Pausenmenü: Low → High → Medium → Low getestet; jeweils Chunks neu gebaut (21 → 5), Schatten an/aus, FPS-Limit 60 ↔ 30, aktive Menü-Buttons und Speicherstand aktualisiert, keine Konsolenfehler. Reload mit gespeichertem Low auf Desktop startet Low (manuell gewinnt).
- F9-Overlay ein/aus getestet.
- Alle Presets/Orte ohne Konsolenfehler gemessen; Chunk-Wechsel/Leak-Test ohne Fehler.

## Checks

- `npx tsc -p tsconfig.webgta.json --noEmit` → grün
- `npm test` → 186/186 grün (177 Bestand + 3 neue Perf-/Preset-Tests + 6 Tests der Parallel-Chats nach dem Rebase)
- `npm run build` → grün

## Offene Punkte

- Echte FPS auf Handy/Desktop-GPU stehen aus (nur Software-GL verfügbar).
- Draw Calls bei voller Verkehrsdichte: nahe NPC-Autos in `traffic/carVisuals.ts` sind noch nicht gebündelt (fremder Bereich, siehe oben).
- Antialiasing wird beim Renderer-Start festgelegt; ein Wechsel Low → High zur Laufzeit schaltet MSAA nicht nachträglich ein (Preset-Wechsel wirkt sonst vollständig).
- HDRI/Texturgröße werden beim Laden bzw. Preset-Wechsel neu angewandt; ein Wechsel der Texturgröße zur Laufzeit lädt keine neuen Real-Texturen nach.
