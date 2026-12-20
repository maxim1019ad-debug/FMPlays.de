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

Draw Calls: Die Zahlen lagen bei vollem Verkehr vor der Fahrzeug-Bündelung (Runde 2, siehe unten) in der Stadt bei ca. 635 (High steady) bzw. 369 (Low). Der Grund war sichtbar: Jedes nahe NPC-Auto in `traffic/carVisuals.ts` war eine Gruppe aus ~13 Einzelmeshes, dazu kamen viele Einzelmeshes pro Fahrzeug-Rig (Polizei, geparkte GLB-Autos) und Polizei-Beamte/Sperren. Die Welt selbst braucht pro Chunk wenige Dutzend Calls, aber über 21 geladene Chunks summieren sich Schilder/Decals/Gebäude (Innenstadt High ~225 Calls).

## Runde 2: Fahrzeug-Bündelung (NPC- und Polizeiautos)

Umgesetzt in dieser Runde:

1. **NPC-Autos (`traffic/carVisuals.ts`):** Nah-LOD ist jetzt ebenfalls instanced – je Fahrzeugart gibt es gebündelte InstancedMeshes für Lack (Karosserie+Dach, `instanceColor` für Farbe und Ruß), Glas, dunkle Anbauteile (Stoßstangen), Räder (4 Instanzen je Auto, Drehung über die Instanzmatrix), Scheinwerfer, Rücklichter und (nur Taxi) Dachschild. Keine Gruppen-Pools mehr; pro Fahrzeugart höchstens 6–7 Nah-Calls + 1 Fern-Call (statt 13 Einzelmeshes pro Auto). Das Fern-LOD bleibt ein einziges zusammengeführtes Low-Mesh je Art und wirft **keinen** Schatten mehr (`castShadow = false`). Pro Frame keine Allokationen.
2. **Fahrzeug-Rigs (`vehicle/VehicleRig.ts`):** Prozedurale Meshes werden je Material verschmolzen: Karosserie (1), dunkler Unterbau/Stoßstangen (1), Details (5 statt ~30: dunkler Trim, Chrom, Innenraum, Kennzeichen, Lack-Spiegel/Spoiler), Leuchten-Overlays (7 statt 16), Räder 3 Meshes statt 8 (Reifen+Schultern, Felge+Lippe+Speichen+Kappe, Nabe). Damit haben auch alle 12 gepoolten Polizei-Rigs (`precinct9`) deutlich weniger Meshes; Blaulicht, Dachschild, Bremslicht, Blinker, Schaden, Kavern und LOD bleiben unverändert. Bei GLB-Templates werden Karosserie, Scheiben und einfarbige Details (ohne Textur/Emission) zu je einem Mesh verschmolzen (vertex-colors); aus ~34 GLB-Meshes werden ~10 sichtbare Meshes, Räder bleiben als eigene Dreh-/Lenkknoten erhalten.
3. **Polizei (`police/policeModel.ts`):** Beamte zu Fuß sind 3 Meshes statt 8 (Uniform, dunkle Teile, Kopf), Absperrungen 2 statt 4 (Planken, Pfosten).
4. **Fußgänger/Partikel:** Fußgänger waren bereits auf 6 InstancedMeshes gebündelt, Partikel auf ein `THREE.Points` – kein Handlungsbedarf.

### Messung Runde 2 (gleiche Prozedur, Software-GL)

Kamera: Third-Person hinter dem Spieler (Yaw 0, 5,6 m Abstand), 36 `world.update`-Schritte zum Streamen, Verkehr/Polizei auf festem Schritt hochsimuliert (bis mindestens 6/4/2 nahe Autos für High/Medium/Low oder max. 6000 Schritte), ein Frame mit Schatten-Update und ein steady-Frame. „Nah“ = innerhalb `carFarLod` (82/60/42 m). `n/m` = nahe/aktive Autos.

#### High (Schatten 2048 px, Bloom voll)

| Ort | Draw Calls vorher (mit Schatten / steady) | Draw Calls nachher (mit Schatten / steady) | Dreiecke vorher (mit Schatten / steady) | Dreiecke nachher (mit Schatten / steady) | Autos nah/gesamt |
|---|---:|---:|---:|---:|---:|
| Innenstadt | 935 / 635 | **646 / 460** (−31 % / −28 %) | 659.484 / 343.959 | **654.646 / 346.609** | 6/52 |
| Wohnviertel | 529 / 376 | **478 / 380** | 348.555 / 280.471 | **335.895 / 275.299** | 6/52 |
| Strand | 149 / 71 | **143 / 71** | 261.616 / 64.344 | **247.504 / 57.720** | 0/36 |
| Hafen | 97 / 61 | **91 / 61** | 94.128 / 38.152 | **80.376 / 31.888** | 0/51 |
| Autobahn | 675 / 486 | **614 / 472** | 1.141.420 / 648.784 | **1.128.760 / 643.312** | 6/52 |

#### Medium (Schatten 1024 px @ 20 Hz, halbes Bloom)

| Ort | Draw Calls vorher (mit Schatten / steady) | Draw Calls nachher (mit Schatten / steady) | Dreiecke vorher (mit Schatten / steady) | Dreiecke nachher (mit Schatten / steady) | Autos nah/gesamt |
|---|---:|---:|---:|---:|---:|
| Innenstadt | 761 / 561 | **524 / 393** (−31 % / −30 %) | 624.605 / 273.428 | **615.615 / 270.390** | 4/34 |
| Wohnviertel | 457 / 328 | **400 / 321** | 467.424 / 350.860 | **454.128 / 344.992** | 4/34 |
| Strand | 142 / 70 | **136 / 70** | 235.756 / 63.978 | **221.404 / 57.114** | 0/26 |
| Hafen | 95 / 60 | **89 / 60** | 92.488 / 37.984 | **77.992 / 30.976** | 0/20 |
| Autobahn | 586 / 419 | **514 / 393** | 1.053.428 / 616.236 | **1.039.412 / 609.708** | 4/31 |

#### Low (keine Schatten, kein Bloom)

| Ort | Draw Calls vorher | Draw Calls nachher | Dreiecke vorher | Dreiecke nachher | Autos nah/gesamt |
|---|---:|---:|---:|---:|---:|
| Innenstadt | 369 | **209** (−43 %) | 120.926 | **115.860** | 2/15 |
| Wohnviertel | 126 | **124** | 64.904 | **58.052** | 2/16 |
| Strand | 45 | **44** | 42.376 | **35.176** | 0/12 |
| Hafen | 38 | **36** | 35.608 | **28.312** | 0/8 |
| Autobahn | 166 | **165** | 121.606 | **114.730** | 2/15 |

Geometrie-Anzahl sinkt ebenfalls (High Innenstadt 529 → 366, Low Innenstadt 443 → 276), weil die Einzelmeshes und pro Farbe/getrennte Templates wegfallen. Bei Orten mit 0 nahen Autos (Strand/Hafen) kommen die kleinen Unterschiede nur aus dem Fern-LOD (kein Schatten) und der Fahrzeug-Rig-Bündelung.

**Ziele-Check:** Die Fahrzeug- und Polizei-Bündelung spart in der Stadt mit vollem Verkehr 25–43 % Draw Calls (High/Medium/Low) und ca. 160–290 Calls je nach Preset, aber die Ziele „unter ~250 (High) / unter ~120 (Low) in der Stadt“ sind in dieser Kameraperspektive **nicht vollständig erreicht**. Der verbleibende Hauptposten ist die Welt selbst: Innenstadt High steady ~225 Calls (v. a. Leuchtschilder, Decals, Schilder und Gebäude-Merges je Chunk – Schilder allein ~60–136 Calls inkl. Bloom-Durchgang). Nächster sinnvoller Schritt wäre eine chunkübergreifende Instancing-/Atlas-Bündelung für Schilder/Decals/Gebäudeteile in `world/*`.

**Leak-Check (40 Chunkwechsel, 10 Orte × 4 Runden, High):** Geometrien 260 und Texturen 127 bleiben über alle 4 Runden exakt konstant; Verkehr/Polizei-Pools wachsen nicht.

**Verifikation Runde 2:** `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 209/209 grün nach dem Rebase (186 Bestand + 22 Tests der Parallel-Chats + neuer Test `traffic/carVisuals.test.ts` für Instancing, Farben je Instanz, Rad-Drehung, Schatten-LOD und konstante Objektliste), `npm run build` grün. Browser (High, Tag/Nacht, Nahaufnahme, Schaden, frisch gekapertes Auto): Aussehen erhalten, keine Konsolenfehler aus dem Spiel; Fahrzeug-Klau per F (NPC-Truck → Terra Hauler mit übernommener Lackfarbe) funktioniert; Preset-Umschaltung High/Medium/Low im Messlauf ohne Fehler.

## Runde 3: Welt-Bündelung (Schilder, Decals, Vegetation, Grundflächen)

Umgesetzt in dieser Runde (`src/webgta/world/*`, keine Änderungen an `ui/*`, `core/InputManager`, `player/*`, `render/camera.ts`, `vfx/*`):

1. **Texturatlas + ein Mesh je Chunk für Leuchtschilder und Neon (`world/atlasBatch.ts`, `world/materials.ts`, `world/chunkBuilder.ts`):** Alle 11 Leuchtschild-Motive werden in einen 1024×1024-Atlas gebacken (2 Spalten × 6 Reihen à 512×160 px); Neonflächen nutzen eine weiße Atlas-Zelle und ihre Vertex-Farben. Vorher: ein `InstancedMesh` je Schild-Marke plus ein Neon-Mesh je Chunk. Jetzt: **ein** `Mesh` (`signs_<chunk>`) mit `signAtlas`-Material auf dem Bloom-Layer. Schilder bleiben transparent, leuchten weiter im Bloom, Neonfarben bleiben erhalten.
2. **Decal-Atlas (`world/materials.ts`, `world/chunkBuilder.ts`):** Graffiti (4), Plakate (3) und Straßenschilder (8) liegen in einem 2048×1024-Atlas. Vorher: je Material ein `InstancedMesh` (bis zu 8 Batches je Chunk); jetzt **ein** `Mesh` (`decals_<chunk>`) je Chunk.
3. **Vegetation je Chunk statt je 80-m-Kachel:** `vegetationBatches` ist jetzt nach Modell (nicht mehr Kachel × Modell) gebündelt – bis zu 4× weniger `InstancedMesh`-Aufrufe je Chunk. Baum-LOD (`tree-lod`, `world/assetLods.ts`) ist ein einziger Part mit Vertex-Farben (Stamm + Krone) statt zwei Parts.
4. **Grundfläche eingemerged:** Die 160-m-Grundfläche (`base`) nutzt jetzt dasselbe Material wie der Boden-Sammler des Distrikts (Beton/Gras/Sand) und wird dort eingemerged – ein Draw Call (`base`) weniger je Chunk; Farbtönung angepasst (Beton-Tint 0xffffff bzw. 0xf6edd9).
5. **Aufräumen:** Nicht mehr benötigte Materialien (`materials.neon`, `materials.signs`, `graffitiMaterials`, `posterMaterials`, `streetSignMaterials`) entfernt; alle neuen Atlas-Geometrien laufen über `chunk.merged` und werden beim Chunk-Entladen freigegeben. Keine Allokationen pro Frame (Ampel-Update unverändert).

### Messung Runde 3

Gleiche Software-GL-Umgebung wie Runde 2 (Chromium 1024×640, SwiftShader). Kamera: Spieler an den Ort teleportiert, `camera.initialized = false` (Pivot springt sofort), Yaw 0, Pitch −0,18; 60 `world.update`-Schritte zum Streamen, Schatten-Update-Frame und steady-Frame mit `GameRenderer.render()`. Kein Vor-Simulieren von Verkehr/Polizei (Unterschiede zu Runde 2 dadurch ±15 Calls). „Vorher“ = `HEAD` 9fe0996 im Git-Worktree, gleiche Prozedur.

#### High (Schatten 2048 px, Bloom voll)

| Ort | Draw Calls vorher (mit Schatten / steady) | Draw Calls nachher (mit Schatten / steady) | Dreiecke vorher (mit Schatten / steady) | Dreiecke nachher (mit Schatten / steady) |
|---|---:|---:|---:|---:|
| Innenstadt | 565 / 465 | **534 / 434** | 644.287 / 371.447 | 707.491 / 404.618 |
| Wohnviertel | 435 / 381 | **359 / 306** | 405.802 / 278.739 | 412.318 / 285.247 |
| Strand | 94 / 88 | 95 / 89 | 61.336 / 53.416 | 191.037 / 183.117 |
| Hafen | 85 / 79 | 85 / 79 | 39.116 / 31.196 | 39.150 / 31.230 |
| Autobahn | 483 / 477 | **341 / 335** | 649.516 / 641.596 | 932.824 / 924.904 |

#### Medium (Schatten 1024 px @ 20 Hz, halbes Bloom)

| Ort | Draw Calls vorher (mit Schatten / steady) | Draw Calls nachher (mit Schatten / steady) | Dreiecke vorher (mit Schatten / steady) | Dreiecke nachher (mit Schatten / steady) |
|---|---:|---:|---:|---:|
| Innenstadt | 518 / 433 | **496 / 411** | 758.248 / 446.848 | 866.976 / 475.500 |
| Wohnviertel | 419 / 375 | **360 / 309** | 687.287 / 636.571 | 943.757 / 712.477 |
| Strand | 93 / 87 | 94 / 88 | 61.162 / 53.242 | 190.863 / 182.943 |
| Hafen | 84 / 78 | 84 / 78 | 38.948 / 31.028 | 38.982 / 31.062 |
| Autobahn | 416 / 402 | **313 / 307** | 619.792 / 607.760 | 920.316 / 912.396 |

#### Low (keine Schatten, kein Bloom)

| Ort | Draw Calls vorher | Draw Calls nachher | Dreiecke vorher | Dreiecke nachher |
|---|---:|---:|---:|---:|
| Innenstadt | 217 | **212** | 138.874 | 140.426 |
| Wohnviertel | 130 | 131 | 57.544 | 66.292 |
| Strand | 61 | 60 | 31.340 | 43.254 |
| Hafen | 55 | 54 | 28.352 | 28.370 |
| Autobahn | 165 | **134** | 113.414 | 136.106 |

**Welt-Anteil (Draw-Call-Probe über `renderBufferDirect`, nur Meshes unter `world.root`):**

| Ort/Preset | Welt-Calls vorher | Welt-Calls nachher | Gesamt-Calls vorher → nachher |
|---|---:|---:|---:|
| High Innenstadt | 236 | **205** (−13 %) | 470 → 439 |
| High Wohnviertel | 286 | **211** (−26 %) | 382 → 307 |
| Low Innenstadt | 63 | **58** (−8 %) | 220 → 214 |
| Low Wohnviertel | 78 | **65** (−17 %) | 130 → 116 |

Innenstadt High vorher aufgeschlüsselt (Welt): Gebäude 67, Vegetation 27, echte Props 22, zerstörbare Props 21, Schilder 16, Decals 13, Beton 10, Straßen 9, Gehwege 9, Markierungen 7, Straßendetails 5, Ampeln 5, Pfützen 5, Lichtkegel 5, Grundflächen (`base`) 9 (über 9 sichtbare Chunks). Nachher: Gebäude 51, Schilder+Neon 32 (davon 2 Bloom-Durchgänge), echte Props 22, zerstörbare Props 21, Vegetation 11 (vorher 27), Beton 10, Straßen 9, Gehwege 9, Markierungen 7, Decals 5 (vorher 13), `base` 0 (eingemerged).

**Bewertung:** Die Bündelung spart in Wohnviertel/Autobahn 20–30 % Draw Calls und ~40 % der Welt-Calls im Wohnviertel. In der Innenstadt bleibt der Gewinn klein, weil (a) die Kamera dort sehr viele Nicht-Welt-Objekte sieht (geparkte Showcase-Fahrzeuge mit Einzel-GLBs, Verkehr, Polizei, VFX: ~230 Calls High, ~155 Calls Low) und (b) pro sichtbarem Chunk weiterhin ~6–7 verschiedene Fassaden-/Detailmaterialien nötig sind. Der Innenstadt-Gesamtwert liegt mit 434 (High steady) bzw. 212 (Low) **über** den Zielen 320/110. Das Zusammenführen der Schilder je Chunk hat die Culling-Granularität vergröbert (ein Chunk-Mesh statt kleiner Instanz-Bounding-Spheres); in der Summe bleibt es durch Decals/Neon/Grundfläche trotzdem ein Netto-Gewinn. Vegetation je Chunk spart in Wohnviertel/Autobahn viele Calls, erhöht aber die gerenderten Dreiecke in Strand/Autobahn (weil die Instanz-Bounding-Sphere jetzt den ganzen Chunk umfasst; Max. High 0,93 Mio., weiter unter dem 1,1-Mio.-Ziel).

**Leak-Check (40 Chunkwechsel, 4 Runden × 10 Orte, High):** Geometrien konstant 218, Texturen konstant 127 über alle 4 Runden – kein Wachstum.

**FPS Software-GL (nicht aussagekräftig, nur Trend):** High 1,3 → 1,7 FPS (764 → 605 ms/Frame), Medium 2,4 → 1,6 FPS, Low 2,5 → 2,0 FPS (starke Streuung durch Software-Renderer und dynamische Auflösung 0,6–0,76).

**Verifikation Runde 3:** `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 212/212 grün (neu: `world/atlasBatch.test.ts` mit 3 Tests für Atlas-UV, Quad-Bündelung und Baum-LOD), `npm run build` grün. Browser (High, Tag/Nacht, Innenstadt, Wohnviertel, Strand, Hafen; Vergleich vorher/nachher): keine verschwundenen Objekte, gleiche Fassaden/Gehwege/Palmen/Stranddetails, Schilder/Neon und Schatten unverändert; Preset-Wechsel High → Medium → Low → High zur Laufzeit ohne Fehler (Chunks 21 ↔ 5). Einzige Konsolenmeldung ist die bekannte GLTF-Fallback-Warnung zu `Textures/colormap.png`.

**Nächster sinnvoller Schritt für die Ziele:** Die Zielwerte 320/110 sind mit Welt-Bündelung allein nicht erreichbar, solange ~230 (High) / ~155 (Low) Calls aus Fahrzeugen/Showcase/Effekten kommen. Für die Welt selbst bleibt nur eine chunkübergreifende Bündelung je Material (z. B. ein `BatchedMesh` pro Material über alle geladenen Chunks) mit Trade-off bei Culling und Chunk-Entladen, oder weniger Fassaden-Varianten je Chunk.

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
- `npm test` → 209/209 grün nach dem Rebase (186 Bestand + 22 Parallel-Chat-Tests + neuer Test `traffic/carVisuals.test.ts` für die Fahrzeug-Bündelung)
- `npm run build` → grün

## Offene Punkte

- Echte FPS auf Handy/Desktop-GPU stehen aus (nur Software-GL verfügbar).
- Draw Calls in der Stadt: Fahrzeuge sind gebündelt (Runde 2), die Welt selbst weiter verdichtet (Runde 3: Schilder+Neon-Atlas, Decal-Atlas, Vegetation je Chunk, Grundfläche eingemerged). Innenstadt High steady 434 / Low 212 (Welt-Anteil 205 / 58); die Zielwerte ~320 (High) / ~110 (Low) sind noch nicht erreicht, weil der Großteil der Calls aus Nicht-Welt-Objekten (Showcase-Fahrzeuge, Verkehr, VFX) und den vielen Fassadenmaterialien je Chunk kommt (siehe Runde 3).
- GLB-Räder bestehen weiter aus 4 eigenen Drehmeshes je Auto (Reifen/Rim/Hubcap/Trim) und Details mit Textur/Emission bleiben eigene Meshes.
- Antialiasing wird beim Renderer-Start festgelegt; ein Wechsel Low → High zur Laufzeit schaltet MSAA nicht nachträglich ein (Preset-Wechsel wirkt sonst vollständig).
- HDRI/Texturgröße werden beim Laden bzw. Preset-Wechsel neu angewandt; ein Wechsel der Texturgröße zur Laufzeit lädt keine neuen Real-Texturen nach.

## Runde 4 (v3.7, auf main v3.6): Ladezeit, GC-Druck, Auto-Empfehlung

Ziel dieser Runde: **Start spürbar schneller**, weniger Ruckler/GC-Druck beim Fahren, ein automatischer
Grafik-Vorschlag beim ersten Start und sauberes Verhalten bei WebGL-Kontextverlust – ohne sichtbare
Grafikänderung auf Hoch/Ultra.

### Messmethode (Cloud-Browser, gleiche Prozedur vorher/nachher)

- Freebuff-Cloud-Browser, Viewport 390×844, Dev-Server auf warmem Cache, Preset per `webgta.settings.v1`
  gesetzt, Speicherstand gelöscht, Seite neu geladen. Geladen = `#webgta-hud[data-ready="true"]`.
  Danach „Neues Spiel“ starten, Tutorial schließen, 3,5 s stehen lassen, 1 s messen („Stehen“), dann
  6 s `W` halten („Fahrt“). In der Cloud-VM läuft ein SwiftShader-ähnlicher Renderer (0,5–3 FPS);
  **FPS sind dort nur ein Trend, Ladezeit/Calls/Dreiecke sind aussagekräftig**.
- „Vorher“ = Commit `5f0d351` (v3.4), „Nachher“ = v3.7; jeweils Dateien für die Messung auf den alten
  Stand zurückgesetzt und danach wiederhergestellt, gleicher Server, gleiches Browser-Tab.
- Ladezeit = Zeit bis das Startmenü bereit ist (Netzwerk der VM + Parsen + Weltaufbau).

### Ergebnis: Ladezeit bis spielbereit

| Preset | Vorher v3.4 | Nachher v3.7 | Änderung |
|---|---:|---:|---:|
| Niedrig | 17,56 s | **8,39 s** | **−52 %** |
| Mittel | 19,64 s | **11,96 s** | **−39 %** |
| Hoch | 21,58 s | **14,68 s** | **−32 %** |
| Ultra | 22,99 s | **14,60 s** | **−36 %** |

Interne Lade-Timings nachher (`getState().loadTimings`): Niedrig `assetsMs 3,8 s` (Texturen 2,5 s /
Modelle 3,5 s, parallel), Mittel `assetsMs 5,1 s` (Texturen 2,9 s / Modelle 4,4 s), Hoch `assetsMs 6,7 s`
(Texturen 3,0 s / Modelle 4,5 s). Vorher: Texturen und Modelle liefen nacheinander, Modelle einzeln
mit Konkurrenz 8, und ~4,8 MB ungenutzte GLBs wurden mitgeladen.

### Ergebnis: Draw Calls / Dreiecke / FPS (Cloud-Browser)

| Preset | Stehen v3.4 (Calls / Tris) | Stehen v3.7 (Calls / Tris) | Fahrt v3.4 (Calls / Tris / FPS) | Fahrt v3.7 (Calls / Tris / FPS) |
|---|---|---|---|---|
| Niedrig | 263 / 204.256 | 262 / 203.622 | 231 / 200.605 / 2,5 | 231 / 200.605 / 2,6 |
| Mittel | 706 / 901.203 | 706 / 901.203 | 845 / 2.327.823 / 1,3 | 841 / 2.324.367 / 1,4 |
| Hoch | 639–1.696 / 1,51–3,74 Mio.* | 1.620–1.694 / 1,90–3,74 Mio.* | 788 / 3.383.544 / 1,0 | 1.695 / 3.757.194 / 0,7 |
| Ultra | 1.670 / 1,99 Mio. | 1.832 / 3,89 Mio.* | 1.835 / 3,89 Mio. / 0,5 | (gleiche Größenordnung) |

\* **Wichtig:** Auf Hoch/Ultra schwanken die Zahlen im Cloud-Browser stark von Lauf zu Lauf (z. B. v3.4
zweimal gemessen: 639 Calls / 1,51 Mio. und 1.696 Calls / 3,74 Mio.). Ursache sind u. a. Anzahl
naher Fahrzeuge/Personen, Schatten-Neubau-Frame und Kamerablick. Deshalb ist dort **kein Rückgang und
kein Anstieg** belegbar; Niedrig/Mittel sind dagegen reproduzierbar praktisch identisch (nur Preset-
unabhängige Verbesserungen, keine Grafikänderung). Die Render-Last auf Hoch/Ultra wurde in dieser
Runde nicht verändert (Ultra bleibt voll).

### Was umgesetzt wurde

1. **Assets schneller laden (`world/realAssets.ts`, `world/world.ts`, `gfx/Environment.ts`):**
   Texturen und Modelle werden parallel geladen (`Promise.all`) statt nacheinander; Bilder über
   `fetch` + `createImageBitmap` mit direktem `resizeWidth/resizeHeight` (Dekodieren/Verkleinern
   außerhalb des Main-Threads, Canvas-Fallback bleibt); Modell-Konkurrenz 8 → 12; HDRI gestaffelt
   (zuerst `sunset`, dann die übrigen 3 parallel). Fortschritt zählt alle 112 Assets zusammen.
2. **Kein Doppelladen toter Assets (`world/assets.ts`):** Die alten Kenney-Gebäude unter
   `city/commercial`, `city/suburban`, `city/industrial` (zusammen ~3,6 MB) und die nicht mehr
   genutzten `real/models/street_lamp_01` + `metal_trash_can` (~1,2 MB) werden nicht mehr geladen.
   Gebäude kommen seit v2.x ausschließlich aus `bld-*` bzw. prozedural, Laternen/Mülltonnen aus
   `props.ts`. Die Dateien bleiben unverändert im Repo (siehe `public/assets/webgta/NOTICE.md`).
3. **Ladebildschirm:** klare Schritte mit Prozent und Zähler – „Texturen und 3D-Modelle werden geladen …
   X % (a/b)“, danach „Welt wird aufgebaut …“ (mit rAF-Pause, damit der Text vor dem Block-Bau
   gezeichnet wird). Timings für Messungen unter `getState().loadTimings`.
4. **Weniger Allokationen / GC pro Frame:** `ChunkStreamer.forEach` (keine `Array.from`-Kopien mehr in
   `update()`), Distanzvergleich ohne `Math.hypot`, LOD-Bewertung der Gebäude nur noch beim Wechsel des
   Fokus-Chunks (vorher jeden Frame über alle Chunks), Early-Return in `setWindowGlow` bei gleichem Wert.
5. **Automatischer Grafik-Vorschlag (`gfx/GraphicsPresets.ts`, `main.ts`, `ui/Menus.ts`):**
   `readRendererString(gl)` + `detectPresetFromGpu(info, renderer)` – Software-Renderer und schwache
   Handy-GPUs (z. B. Mali-4xx, Adreno 1–4xx, PowerVR, alte Intel-HD) bekommen **Niedrig**,
   Handys sonst **Mittel**, Desktops **Hoch** (schwache Desktops Mittel); **Ultra nie automatisch**.
   Der Vorschlag erscheint einmal als Hinweis im Startmenü („Automatische Grafik-Empfehlung für dein
   Gerät: … du kannst die Stufe jederzeit umstellen.“), wird wie bisher gespeichert und verschwindet
   nach manueller Wahl. Debug: `getState().presetAuto {auto, suggested, gpu}`.
6. **WebGL-Kontextverlust (`main.ts`):** `webglcontextlost` (preventDefault, Schleife anhalten, Hinweis)
   und `webglcontextrestored` (Neustart-Seite) mit sauberem Cleanup; keine Endlosschleife/Fehlerlawine.
7. **Touch-Layout Querformat (`ui/ui.css`):** „AKTION“ lag bei 844×390 auf derselben Rasterzelle wie
   „LICHT“ (Überlappung 56×44 px). Jetzt Reihe 5: RAD (1), AUSW (2), LICHT (3), AKTION (4) – alle
   Knöpfe ≥ 44 px, keine Überlappung (Test in `ui/mobileLayout.test.ts`).
8. **Version:** `v3.7` (`ui/content.ts`, main war v3.6), e2e-Versionschecks angepasst.

### Screenshots (Hoch/Ultra vorher – nachher)

- `docs/webgta-perf-high-vorher.png` / `docs/webgta-perf-high-nachher.png` (gleiche Szene, gleiche
  Kamera, gleiches Preset: keine sichtbare Änderung an Beleuchtung, Details, Texturen, Vegetation).
- `docs/webgta-perf-ultra-vorher.png` (während der Fahrt) / `docs/webgta-perf-ultra-nachher.png`
  (zu Fuß nach Neustart): Ultra rendert weiterhin mit vollem Detail (Schatten 4096, SSAO, Bloom).

### Neue Tests

- `gfx/graphicsPresets.test.ts`: Software-Renderer → Niedrig, schwache Handy-GPU → Niedrig, starkes
  Handy → Mittel, Desktop → Hoch, nie Ultra, fehlende Kennung → Geräte-Standard.
- `world/streamer.test.ts`: lädt im Radius, `forEach` iteriert ohne Array-Kopie, entlädt außerhalb.
- `ui/mobileLayout.test.ts`: Rasterzellen der Touch-Knöpfe im Querformat (keine Überlappung), Hinweis
  zur Grafik-Empfehlung vorhanden/gestaltet.

### Checks

- `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npm test` 651/651 grün (nach Rebase auf main v3.6: 630 + Parallel-Chats + 4 neue), `npm run build` grün.
- Browser (Cloud, 390×844 & 844×390, Touch-Emulation): Neustart ohne Speicherstand → Empfehlung
  „Mittel“ (GPU „ANGLE (AMD, AMD Radeon(TM) Graphics …)“), Start, Fahren, Handy auf/zu, Werkstatt
  betreten/verlassen, Pause, Neustart bestätigt, kein Querscrollen, 26 Touch-Knöpfe alle ≥ 44 px,
  keine Überlappung, keine JS-Fehler.

### Offene Punkte dieser Runde

- Echte Handy-FPS weiterhin nicht messbar (nur Cloud-/Software-Renderer); Bitmap-Resize bringt auf
  echten Geräten vor allem beim ersten Laden und bei der GPU-Speichernutzung.
- Hoch/Ultra-Renderlast wurde bewusst nicht angefasst (keine sichtbare Grafikänderung); weitere
  Draw-Call-Senkungen wären nur über sichtbare Detailreduktion oder aufwendiges Atlas-Umbauen möglich.
- Die entfernten alten GLBs sind noch im Repo (könnten später ganz gelöscht werden, spart nur
  Repo-Größe, keine Ladezeit mehr).

## Runde 5 (v7.2, auf main v7.1): Start auf dem Handy, Code-Splitting, Assets staffeln, Low entschlacken

Ziel dieser Runde: Web GTA soll auf dem Handy schnell starten und flüssig laufen. Harte Zielmarke:
**Niedrig unter 10 s bis spielbar und dauerhaft über 30 FPS in der Stadt auf einem mittleren Handy.**

### Messmethode (gleich für Vorher/Nachher)

- Freebuff-Cloud-Browser (ANGLE, Intel Arc), Viewport 390×844, DPR 1, Produktions-Build (`vite build`),
  `vite preview`, Cache warm. Preset per `webgta.settings.v1` gesetzt, Seite neu geladen.
- **Ladezeit bis spielbar** = Zeit bis `#webgta-hud[data-ready="true"]` (gleiche Definition wie Runde 4).
- **Dateien/MB** = `performance.getEntriesByType('resource')` (Anzahl bzw. `transferSize`).
- **Draw Calls / Dreiecke** = `getState().drawCalls/.triangles` nach „Spielen“ + `teleportPlayer` an den Ort,
  2,5 s warten, 6 Proben à 320 ms (Min = Frame ohne Schatten-Neubau/steady, Max = mit Schatten).
- **Vorher v6.9** = unveränderter main-Stand `20bb1bc`, gleiche Prozedur, gleicher Browser.
- FPS im Cloud-Renderer sind **kein Gerätewert** (keine echte Handy-GPU verfügbar), nur ein Trend.
- Zusatz-Debug: `window.__webgta.sceneStats()` (Meshes/Dreiecke je Szenen-Gruppe),
  `getState().world.deferredAssets`, `window.__webgtaDeferredTimings`.

### Ergebnis: Ladezeit bis spielbar

| Stufe | Doku v3.7 (alt) | Vorher v6.9 | Nachher v7.2 | Änderung |
|---|---:|---:|---:|---:|
| Niedrig | 8,39 s | 8,56 s | **5,14–6,26 s** | **−27 bis −40 %** |
| Mittel | 11,96 s | 11,29 s | **6,87–8,29 s** | **−27 bis −39 %** |
| Hoch | 14,68 s | 15,83 s | **13,33–15,05 s** | **−5 bis −16 %** |
| Ultra | 14,60 s | 13,01 s | **12,66–15,35 s** | **im Rauschen, kein belastbarer Gewinn** |

Spanne = mehrere Läufe im selben Cloud-Browser (Netz-/Cache-Effekte ±1–2 s; auf Hoch/Ultra mit 2K-Texturen
und allen Gebäude-GLBs unverändert stark schwankend). Die letzte Messung nach dem Rebase auf main v7.1
(mit Kartenfilter/Slots): Niedrig 6,26 s, Mittel 8,29 s, Hoch 15,05 s, Ultra 15,35 s – gleiche Größenordnung. Welt-Ladezeiten (`loadTimings`, Niedrig):
Texturen 2,5 → 1,9 s, Modelle 2,8 → 2,2 s, assetsMs 3,4 → 2,7 s, buildMs 0,2–0,3 s.

### Ergebnis: Bundle, Dateien und Netzlast

| Kennzahl | Vorher v6.9 | Nachher v7.2 |
|---|---:|---:|
| Haupt-Bundle `main-*.js` | 2.903,76 kB (gzip 849,19 kB) | **2.630,94 kB (gzip 777,35 kB)** auf v6.9-Basis (−273 kB / −72 kB gzip); nach Rebase auf main v7.1 (Kartenfilter/Slots): 2.666,22 kB (gzip 786,92 kB) |
| Eigene JS-Blöcke (selten gebraucht) | – | Interiors 123,5 kB (33,9 gz), Christmas 56,3 (16,6), MiniGame 44,5 (13,6), Race 30,9 (9,1), Business 15,9 (4,5), Collections 10,1 (3,9) = 281 kB (84,5 gz) + eigene CSS-Blöcke |
| Ressourcen-Dateien bis spielbar (Niedrig) | 177–181 | 191–197 (mehr, kleinere Dateien) |
| Netzlast bis spielbar (Niedrig, `transferSize` Summe) | ~53,8–60 MB | **~18,6 MB** (512-px-Texturen, 6 ferne Gebäude-GLBs verzögert) |
| Netzlast Mittel | ~54–60 MB | ~36,8 MB (1K-Texturen) |
| Netzlast Hoch/Ultra | ~60–80 MB | ~60–66 MB (2K-Texturen unverändert) |
| Echte Texturen auf der Platte | 24 MB (2K) | 24 MB (2K) + 7,1 MB (1K) + 1,5 MB (512) |

Verzögerte Systeme (Code-Splitting): Die JS-Blöcke werden während des Welt-Ladens heruntergeladen,
aufgebaut werden die Systeme erst nach „spielbar“ – gemessen `collections` 377 ms, `interiors` 401 ms,
`business` 457 ms, `christmas` 467 ms, `races` 468 ms, `minigames` 468 ms (Niedrig, alle parallel).
Verzögerte Gebäude (Niedrig): 6 GLBs, 6/6 nachgeladen, 1 Chunk-Neubau (einmalig, ohne Fehler).

### Ergebnis: Draw Calls / Dreiecke in der Stadt (Cloud-Browser, 390×844)

Niedrig (Steady-Werte; Vorher 6 Proben, Nachher 6 Proben):

| Ort | Draw Calls vorher | Draw Calls nachher | Dreiecke vorher | Dreiecke nachher |
|---|---:|---:|---:|---:|
| Innenstadt (−80, −80) | 387 | **156–163** (−58 %) | 431.846 | **141.869–144.187** (−67 %) |
| Wohnviertel (140, −120) | 144–175 | **117–120** (−27 %) | 451.920–472.207 | **195.287–196.904** (−57 %) |
| Strand (360, 655) | 79–82 | **70–72** (−10 %) | 61.438–62.375 | **61.778–62.633** (±0 %) |

Mittel (Min = ohne Schatten-Neubau, Max = Schatten-Frame):

| Ort | Draw Calls vorher | Draw Calls nachher | Dreiecke vorher | Dreiecke nachher |
|---|---:|---:|---:|---:|
| Innenstadt | 603–703 | **244–341** | 1,69–2,92 Mio. | **0,33–1,39 Mio.** |
| Wohnviertel | 321–458 | **194–280** | 2,19–3,18 Mio. | **0,71–1,71 Mio.** |
| Strand | 120–130 | **110–111** | ~0,74 Mio. | ~0,74 Mio. |

Hoch/Ultra (nur Nachher gemessen, gleiche Kamera; Werte schwanken stark mit Schatten-Frame und Verkehr):
Hoch Innenstadt 376–547 Calls / 0,73–3,29 Mio. Dreiecke, Ultra 560–766 Calls / 3,07–4,96 Mio. Dreiecke.
Vorher-Referenz aus Runde 4 (andere Kamera): Hoch 1.620–1.694 Calls / 1,9–3,74 Mio., Ultra 1.832 / 3,89 Mio.

Niedrig-Grafikzustand geprüft (`getState().graphics`): `shadows:false`, `bloom:false`, `ssao:false`,
`postAntialias:false`, `colorGrading:false`, `vignette:0`, `filmGrain:0`, `reflections:false`,
`contactShadows:false`, `hdri:false`, `renderDistance:240`, `pixelRatio:0,9` – alle teuren Effekte sind aus,
es gibt keine Post-Pipeline.

### Was umgesetzt wurde

1. **Texturen kleiner und gestaffelt (`world/realAssets.ts`, `world/world.ts`, neue Dateien unter
   `public/assets/webgta/real/textures-512/` und `textures-1k/`):** Vorberechnete 512- und 1K-WebP-Varianten
   aller 15 PBR-Textursets (inkl. Emissive der Fassaden). Niedrig lädt 512 px (~1,5 MB statt 24 MB 2K-Download
   mit anschließendem Herunterskalieren), Mittel 1K (~7,1 MB), Hoch/Ultra 2K wie bisher. Fehlt eine Variante,
   fällt der Loader auf das 2K-Original zurück.
2. **Code-Splitting für selten gebrauchte Systeme (`main.ts`):** `Interiors` (Möbel, Schießstand, alle Räume),
   `RaceSystem`, `CollectionsSystem`, `BusinessSystem`, `ChristmasSystem`, `MiniGameSystem` sind eigene
   JS/CSS-Blöcke. Sie werden während des Welt-Ladens vorgeladen und erst nach „spielbar“ aufgebaut
   (0,3–0,5 s, danach `syncFromSave`, Marker- und Handy-Refresh). Alle Zugriffe sind optional (`?.`),
   `__webgta.interiors` ist jetzt ein Getter.
3. **Gebäude-Modelle gestaffelt (`world/assets.ts` `loadKeys`, `world/world.ts`):** Vor „spielbar“ werden
   alle Nicht-Gebäude-Assets plus die Gebäude-Modelle der Start-Chunks (Blockpläne um Stream-Fokus und
   Spielerposition) geladen. Übrige Gebäude (auf Niedrig 6 GLBs, ~6 MB) folgen im Hintergrund;
   Chunks, die ohne Modell gebaut wurden, werden danach einmal neu gebaut.
4. **Niedrig entschlackt (`world/chunkBuilder.ts` `setChunkBuildingLod`, `world/world.ts`):** Volle
   Gebäude-Modelle nur im Fokus-Chunk, Nachbar-Chunks nutzen die leichte Kasten-LOD (vorher volle Modelle
   bis 98k Dreiecke pro Gebäude). Rural- und Outskirts-Terrain (~84k Dreiecke) werden erst gezeichnet, wenn
   der Spieler in ihre Nähe kommt (Westen/Osten).
5. **Sammelobjekte in Spielernähe (`collections/CollectionsSystem.ts`):** Welt-Fundstücke sind nur im
   Umkreis von 120 m (Niedrig/Handy) bzw. 240 m sichtbar und werden alle 0,25 s aktualisiert.
6. **Version:** `v7.2` (`ui/content.ts`, Tests `save/tutorialSettings.test.ts`, `gameplay/furniture.test.ts`; main war beim Rebase v7.1).
   Die e2e-Skripte wurden in dieser Runde nicht angefasst (Parallel-Chat).

### Zielmarke im Check

- **Niedrig unter 10 s bis spielbar:** im Cloud-Browser **erreicht** (5,1–6,3 s, vorher 8,56 s; Doku v3.7: 8,39 s).
  Auf einem echten mittleren Handy mit Mobilfunknetz **nicht gemessen** – die Netzlast ist auf ~18,6 MB
  (plus 6 nachgeladene Gebäude-GLBs) gefallen, das sollte helfen, ist aber nicht belegt.
- **Dauerhaft über 30 FPS in der Stadt auf einem mittleren Handy:** **nicht belegt.** Im Cloud-Renderer
  stieg der Trend auf Niedrig von 3,1–5,3 auf 4,2–13 FPS (Software-/VM-GPU, kein Gerätewert). Was auf einem
  Handy noch im Weg stehen kann: ~120–160 Draw Calls und ~140–200k Dreiecke in der Stadt (davon volle
  Gebäude-Modelle im Fokus-Chunk bis ~250k, GLB-Autos mit ~35k je Fahrzeug), 2,6 MB Haupt-JS (777 kB gzip)
  und die Main-Thread-Arbeit der vielen Systeme. Max muss die FPS am Handy messen.

### Checks

- `npx tsc -p tsconfig.webgta.json --noEmit` grün, `npx tsc --noEmit` grün
- `npm test` 990/990 grün, `npm run build` grün (nur bestehende Chunk-Warnung; Haupt-Bundle jetzt 2,63 MB)
- Rebase auf main v7.1: Dabei aufgefallen und mitbehoben – `ui/PauseMap.ts` (aus v7.0 Kartenfilter) hängte
  `canvasWrap` nicht mehr an, `insertBefore` warf beim Start einen Fehler. Jetzt `root.append(canvasWrap, controls, …)`.
- Browser (Cloud, 390×844, Produktions-Build): alle 4 Presets laden ohne JS-Fehler, Version `v7.2`,
  verzögerte Systeme rechtzeitig da (`interiors/races/collections/business/christmas/minigames`), `interiors.enter('neonBowl')`
  funktioniert im laufenden Spiel, verzögerte Gebäude 6/6 nachgeladen.

## Runde 5 (v8.4, auf main v8.3): Figuren- und Fahrzeug-Optik mit Detailstufen

Ziel: Fußgänger und (prozedurale) NPC-Autos deutlich besser aussehen lassen, ohne auf Niedrig teurer zu
werden und ohne zusätzliche Draw Calls. Geändert: `traffic/pedestrianVisuals.ts`,
`traffic/carVisuals.ts`, neu `traffic/carShapes.ts`, `vehicle/carTextures.ts` (Nummernschild-Atlas),
`traffic/TrafficSystem.ts` (Detailstufe je Preset). Keine Audio-, Freizeit-, Passanten-Logik-, Heist-,
Startmenü- oder e2e-Dateien geändert.

### Was besser aussieht

**Fußgänger** (weiter 7 InstancedMeshes, gleiches Instancing-System):
- Echte Körperform statt Kasten: elliptischer Torso (Taille/Schultern), Arme mit Ellbogen und Hand,
  Beine mit Knie und Schuh, Kopf als Kugel mit Kinn und Hals.
- Kopf mit selbst gezeichneter Textur (Augen, Brauen, Nase, Mund, Ohren, Haare oben/hinten/seitlich);
  die Hautfarbe kommt je Person über `instanceColor` (10 Hauttöne in `PED_LOOKS`), Haare werden
  dadurch automatisch hellbraun bis dunkelbraun eingefärbt.
- Kleidung mit Mustern über Vertex-Farben × Instanzfarbe: Längsstreifen, Saum, Kragen, Ärmelbändchen,
  dunkle Schuhe. Drei Körperbau-Varianten (schmal/normal/kräftig) plus die bestehenden Größen
  (`look.height` 0,93–1,05, Kinder 0,62).
- Gehanimation unverändert (Schwung gegenphasig), Kopf nickt leicht; nur aktive Instanzen werden
  gezeichnet (`mesh.count` statt immer 110).

**Autos** (weiter dieselben InstancedMesh-Plätze je Art, gleiche Draw Calls):
- Sechs Karosserieformen aus extrudierten Seitenprofilen mit Fase: Limousine/Kombi, Kleinwagen,
  SUV, Sportwagen/Coupé/Muscle, Van/Bus, LKW/Pickup (plus Traktor, Motorrad, Quad als Sonderformen).
- Klare Sicken entlang der Flanken und Haube, Radlauf-Blenden, lackiertes Dach mit A-/B-/C-Säulen,
  Glasform für Windschutz-, Heck- und Seitenfenster, Spiegel, Stoßstangen, Kühlergrill mit
  Chromleisten, Türgriffe und Fensterzierleisten in Chrom, Auspuff, Nummernschild vorn/hinten
  (Atlas-Textur auf dem Detail-Mesh).
- Scheinwerfer und Rückleuchten leuchten (Emissive), Bremslicht-Overlay wie zuvor.
- Räder mit Reifen, Felge, Nabe und fünf Speichen (Vertex-Farben in einem Mesh, weiter gedreht über
  die Instanzmatrix).
- Innenraum angedeutet: Armaturenbrett, Sitze mit Kopfstützen, Rückbank, Lenkrad, Fahrer-Silhouette
  hinter der Scheibe (durch das transparente Glas sichtbar).
- Varianten-Extras bleiben: Taxischild, Kombi-Dachreling, Camper-Dachbox, Heckspoiler, GT-Flügel,
  Pickup-Ladefläche/Überrollbügel/Reserverad, Muscle-Hutze, Bus-Fenstersäulen.

**Materialien:**
- Lack: `MeshPhysicalMaterial` mit Klarlack (clearcoat 1) und Umgebungsreflexion – auf Mittel/Hoch/Ultra
  mit HDRI-Reflexion (`materialReflection` 0,75/1,0/1,3), auf Niedrig matt (metalness 0, clearcoat 0,
  envMapIntensity 0, also einfacher Lack ohne Reflexion).
- Glas: transparent (opacity 0,42, depthWrite aus) auf Mittel/Hoch/Ultra, auf Niedrig opak (kein Blending).
- Gummi/Trim: matt (roughness 0,92, metalness 0,03); Felgen/Chrom: höhere Metalness bzw. Vertex-Farbe
  Silber; Details (Chrom, Schild, Fahrer) mit `vertexColors` + Atlas-Textur.
- Figuren: Stoff matt (roughness 0,86), Haut leicht glänzend (roughness 0,62); auf Niedrig ohne
  Umgebungsreflexion.

**LOD/Stufen:**
- Niedrig: Autos = bisherige Kastenform (unverändert 24 Dreiecke Fern-LOD, gleiche Nah-Geometrie wie
  vorher), Figuren = bisherige Kastenform (12 Dreiecke je Teil). Kein zusätzlicher Aufwand.
- Mittel/Hoch/Ultra: detaillierte Formen; fern weiterhin ein zusammengeführtes Low-Mesh je Art
  (24 Dreiecke, kein Schatten-Draw-Call). Umgeschaltet wird in `TrafficSystem.applyPresetVisuals()`
  über `setDetail(preset !== 'low')`.
- Die sechs echten CC0-Grab3D-GLBs (Limousine, Taxi, SUV, Sportwagen, Van, LKW) werden wie bisher
  über `applyRealModels()` eingesetzt (unverändert); die detaillierten Formen gelten für die übrigen
  20 Fahrzeugarten und als Fallback vor dem GLB-Laden.

**Quellen:** Nur selbst erzeugte Geometrie (Three.js-Primitive/Extrude) und selbst gezeichnete
Canvas-Texturen (Gesicht, Nummernschild-Atlas). Keine externen Assets hinzugefügt; die vorhandenen
CC0-GLBs von Grab3D bleiben unverändert.

### Messung vorher/nachher

Methode: `node --import tsx scripts/measure-traffic-optics.ts` (ohne Renderer; zählt sichtbare
Mesh-Typen = Draw Calls und `Dreiecke × Instanzen`, Szenario: je Fahrzeugart 1 nahes Auto bei
Fahrer-Fokus, 26 Arten, plus 24 Fußgänger im Blickfeld; ohne GLB-Ersetzung, also alle 26 Arten
prozedural). Werte sind deterministisch.

| Messgröße | Vorher (v8.3) | Nachher Niedrig (v8.4) | Nachher Hoch (v8.4) |
|---|---:|---:|---:|
| Autos: Draw Calls (26 Arten nah) | 183 | **183** | **183** |
| Autos: Dreiecke (26 Arten nah) | 8.952 | **8.952** | 43.864 (+39,0k) |
| Auto: Dreiecke je nahem Sedan | 324 | **324** | 1.892 |
| Auto: Dreiecke fern (je Art) | 24 | **24** | **24** |
| Fußgänger: Draw Calls (24 Peds) | 7 | **6** | **6** |
| Fußgänger: Dreiecke (24 Peds) | 9.240 (immer 110 Instanzen je Mesh) | **1.728** (−81 %) | 14.880 |
| Fußgänger: Dreiecke je Person | 84 (Kasten) | **72** | 620 |

Einordnung:
- **Niedrig wird nicht teurer:** Autos identisch (Draw Calls 183 → 183, Dreiecke 8.952 → 8.952),
  Fußgänger günstiger (9.240 → 1.728 Dreiecke bei 24 Peds, ein Draw Call weniger, weil das leere
  Zubehör-Mesh ausgeblendet wird). Die günstigsten 6 GLB-Arten sind unverändert.
- **Hoch/Ultra** zahlt für die Details: ein nahes Auto ~1.892 statt 324 Dreiecke (26 Arten nah
  43,9k statt 9,0k), Figuren 620 statt 84 Dreiecke je Person (bei 110 Peds max. ~68k). Draw Calls
  bleiben exakt gleich; kein neues Mesh, keine neuen Materialien je Art.
- Echte FPS auf Handy/Desktop wurden **nicht** gemessen (keine GPU und kein Browser-Test in dieser
  Runde möglich, siehe unten).

### Was nicht geprüft werden konnte

- **Optik im Browser:** Der Cloud-Browser konnte die Vorschau in dieser Runde nicht öffnen
  (Anmeldung/Netzwerkzugriff blockiert); es gab keinen Screenshot. Geometrie, Materialattribute und
  Dreieckszahlen wurden per Node-Skript geprüft (`scripts/measure-traffic-optics.ts`,
  Bounding-Boxen/Attribute aller 26 Arten und beider Detailstufen), nicht mit Augen im Spiel.
- Echte FPS auf Geräten und das Zusammenspiel mit HDRI/Post-Pipeline (Bloom, SSAO) im laufenden
  Renderer.
- Die GLB-Modelle (6 Arten) selbst – sie wurden nicht verändert.
