# Vollgas (v0.1 bis v1.3) – Asset-Quellen und Lizenzen

Alle Dateien liegen im Repo unter `public/vollgas/` und werden von dort geladen.
Nichts wird zur Laufzeit von fremden Servern geholt. Alle Assets sind **CC0 1.0
(Public Domain)**. Es gibt keine KI-generierten Bilder und keine echten Marken.

## 1. HDRI-Himmel (Poly Haven, CC0)

Aus der Poly Haven API (`https://api.polyhaven.com/files/<name>`) als 2K-`.hdr` geladen.

| Datei im Repo | Poly Haven Asset | Download-URL | Lizenz |
| --- | --- | --- | --- |
| `hdri/day.hdr` | `kloppenheim_06_puresky` | <https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/kloppenheim_06_puresky_2k.hdr> | CC0 |
| `hdri/evening.hdr` | `belfast_sunset_puresky` | <https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/belfast_sunset_puresky_2k.hdr> | CC0 |

Die HDRIs sind Hintergrund **und** Umgebungskarte (PMREM) für Reflexionen auf
Autolack, Chrom, Glas, nassem Asphalt und Pfützen. Die Sonnenrichtung für das
Licht wurde aus den hellsten Pixeln der HDRIs ausgelesen.

## 2. PBR-Texturen (Poly Haven, CC0, 1K JPG)

Jeweils Diffuse (`_diff`), Normal (`_nor`, OpenGL), Roughness (`_rough`) und
Ambient Occlusion (`_ao`). Download-Muster:
`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/<name>/<name>_<map>_1k.jpg`
(bei `brick_wall_001` heißt die Diffuse-Datei `brick_wall_001_diffuse_1k.jpg`).

| Präfix im Repo | Poly Haven Asset | Seite | Lizenz | Verwendung |
| --- | --- | --- | --- | --- |
| `textures/asphalt_*` | `asphalt_02` | <https://polyhaven.com/a/asphalt_02> | CC0 | nasse Fahrbahn, Markierungen |
| `textures/concrete_*` | `concrete_floor_02` | <https://polyhaven.com/a/concrete_floor_02> | CC0 | Gehwege, Bordsteine, Betonfassaden |
| `textures/sand_*` | `coast_sand_01` | <https://polyhaven.com/a/coast_sand_01> | CC0 | Sandstreifen am Stadtrand, Sandhügel |
| `textures/grass_*` | `aerial_grass_rock` | <https://polyhaven.com/a/aerial_grass_rock> | CC0 | Wiesen, Hügel in der Ferne |
| `textures/plaster_*` | `painted_plaster_wall` | <https://polyhaven.com/a/painted_plaster_wall> | CC0 | Fassaden von Häusern und Blöcken |
| `textures/brick_*` | `brick_wall_001` | <https://polyhaven.com/a/brick_wall_001> | CC0 | Ziegelfassaden, Dächer |
| `textures/cobble_*` | `cobblestone_floor_08` | <https://polyhaven.com/a/cobblestone_floor_08> | CC0 | Kopfsteinpflaster der Altstadt (v1.0) |
| `textures/roof_*` | `roof_tiles_14` | <https://polyhaven.com/a/roof_tiles_14> | CC0 | Dachziegel der Altstadtdächer (v1.2) |
| `textures/damage_*` | `damaged_plaster` | <https://polyhaven.com/a/damaged_plaster> | CC0 | Putz-/Backsteinmaske der Altstadtwände (v1.3) |

## 3. Fahrzeugmodelle (Grab3D, CC0)

Alle drei Modelle sind echte `.glb`-Dateien mit 2K-PBR-Texturen (Base Color,
Normal, Metallic/Roughness), ohne Login heruntergeladen von grab3d.com.
Laut `LICENSE.txt` des Anbieters (liegt als `models/LICENSE-grab3d.txt` bei)
stehen sie unter **CC0 1.0**, Herkunft: „procedural (no AI-generated geometry
or textures, AI-assisted code)“, also mit Blender-Skripten gebaut, keine
generativen KI-Modelle oder -Texturen. Die Fahrzeuge sind generische Designs
ohne Marken, Logos oder Schriftzüge.

| Datei im Repo | Modell | Download-URL | Lizenz | Dreiecke |
| --- | --- | --- | --- | --- |
| `models/rally.glb` | Rally Car (Rally-Hatchback) | <https://grab3d.com/dl/rally-car/rally-car.glb> | CC0 1.0 | 19.726 |
| `models/coupe90.glb` | 1990s Sports Car (Sport-Coupé) | <https://grab3d.com/dl/1990s-sports-car/1990s-sports-car.glb> | CC0 1.0 | 16.983 |
| `models/motorcycle.glb` | Motorcycle (Café-Racer) | <https://grab3d.com/dl/motorcycle/motorcycle.glb> | CC0 1.0 | 25.644 |

Modellseiten: <https://grab3d.com/models/vehicles/rally-car>,
<https://grab3d.com/models/vehicles/1990s-sports-car>,
<https://grab3d.com/models/vehicles/motorcycle>.

Im Spiel aufgewertet (v0.2): Klarlack-Schicht (`MeshPhysicalMaterial` mit
Clearcoat, metalness 0.6, roughness 0.35, Flocken-Normalmap, Reflexionen aus
der Environment-Map), Glas und Chrom getrennt behandelt, drehende Räder,
gelenkte Vorderräder, Bremslichter (leuchten beim Bremsen stärker), ein
Scheinwerfer-Spot mit Fake-Lichtkegel auf der Straße, Kontaktschatten unter dem
Fahrzeug und ein selbst gebauter Fahrer aus Grundkörpern auf dem Motorrad.
Die Modelle selbst sind weiterhin die schlichten CC0-GLB von Grab3D.

## 3b. Fußgänger-Figuren (Kenney Mini Characters, CC0)

Sechs animierte Figuren (GLB, je ca. 250 KB, 690–880 Dreiecke, 7 Knochen,
Clips `walk` und `idle`) aus dem freien Paket **Mini Characters** von Kenney,
Lizenz **CC0 1.0** (<https://kenney.nl/assets/mini-characters>). Die Modelle
wurden ohne Login über eine Spiegelseite (flockbay.com, `api.flockbay.com`) im
GLB-Format geladen. Dazu gehört die gemeinsame Farbtextur des Pakets,
`Textures/colormap.png` (512 × 512, 8,7 KB, SHA-256
`0d4947d34ff32acf4a359c7f22ca784e057e7e72f622170a9a77b6fc88fdb70e`, identisch
mit der Datei im offiziellen Paket-ZIP); die GLBs verweisen per relativem Pfad
darauf, deshalb liegt sie unter `models/peds/Textures/colormap.png`.

| Datei im Repo | Figur | Lizenz |
| --- | --- | --- |
| `models/peds/character-female-a.glb` | weiblich, Variante A | CC0 1.0 |
| `models/peds/character-female-b.glb` | weiblich, Variante B | CC0 1.0 |
| `models/peds/character-female-c.glb` | weiblich, Variante C | CC0 1.0 |
| `models/peds/character-male-a.glb` | männlich, Variante A | CC0 1.0 |
| `models/peds/character-male-b.glb` | männlich, Variante B | CC0 1.0 |
| `models/peds/character-male-d.glb` | männlich, Variante D | CC0 1.0 |
| `models/peds/Textures/colormap.png` | gemeinsame Farbtextur | CC0 1.0 |
| `models/peds/LICENSE-kenney.txt` | Lizenzhinweis | CC0 1.0 |

Im Spiel: Jedes GLB hat zwei Mesh-Teile mit demselben Material; die werden beim
Laden zu **einem** SkinnedMesh verschmolzen (1 Draw-Call pro Figur). Keine
echten Schatten, nur ein weicher Schattenfleck (ein InstancedMesh für alle
Figuren). Figuren außerhalb von 130 m um den Spieler werden ausgeblendet und
nicht animiert. Die Figuren sind generische Designs ohne Marken und Logos.

## 3c. Motorsound und Fahrgeräusche (CC0, v0.4)

Alle Aufnahmen liegen als MP3 unter `public/vollgas/audio/` (19 Dateien, zusammen
rund 0,47 MB) und werden nur von dort geladen. Quellen, Original-URLs und Lizenzen
stehen vollständig in `public/vollgas/audio/credits.md`.

| Quelle (Original) | Download-URL | Lizenz | Datei im Repo |
| --- | --- | --- | --- |
| `idle_elantra.mp3` (Freesound 874840, Vorschau) | <https://cdn.freesound.org/previews/874/874840_16682330-hq.mp3> | CC0 1.0 | `engine-idle.mp3` (3,2 s Schleife ab 6,0 s) |
| `dyno_frs.mp3` (Freesound 183654, Vorschau) | <https://cdn.freesound.org/previews/183/183654_89652-hq.mp3> | CC0 1.0 | `engine-mid.mp3` (3,0 s ab 5,0 s) |
| `r4_race_honda.mp3` (Freesound 33192, Vorschau) | <https://cdn.freesound.org/previews/33/33192_21830-hq.mp3> | CC0 1.0 | `engine-high.mp3` (3,0 s ab 10,5 s) |
| `accel_gears_1_2.mp3` (Freesound 152660, Vorschau) | <https://cdn.freesound.org/previews/152/152660_2475830-hq.mp3> | CC0 1.0 | `shift.mp3` (0,3 s Gangwechsel-Schnipsel) |
| `moto_harley_idle.mp3` (Freesound 767538, Vorschau) | <https://cdn.freesound.org/previews/767/767538_16565644-hq.mp3> | CC0 1.0 | `moto-idle.mp3` (3,0 s ab 0,8 s) |
| `moto_harley_revs.mp3` (Freesound 502690, Vorschau) | <https://cdn.freesound.org/previews/502/502690_10898992-hq.mp3> | CC0 1.0 | `moto-mid.mp3` (3,0 s ab 81,0 s), `moto-high.mp3` (3,0 s ab 133,0 s) |
| `backfire_car_usc.wav` (Internet Archive) | <https://archive.org/download/SSE_Library_MOTORS/COMBUSTION/MOTRComb-BACKFIRE_Car%20backfires%3B%20reverberant_CS_USC.wav> | CC0 1.0 | `backfire-car-1..3.mp3` (je 0,8 s) |
| `backfire_motorbike.mp3` (Freesound 667592, Vorschau) | <https://cdn.freesound.org/previews/667/667592_2792951-hq.mp3> | CC0 1.0 | `backfire-moto-1..3.mp3` (je 0,8 s) |
| `tire_squeal_bigsoundbank.mp3` (BigSoundBank 0500) | <https://bigsoundbank.com/UPLOAD/mp3/0500.mp3> | CC0 1.0 | `tire-squeal.mp3` (3,4 s, 4 überblendete Bursts) |
| `drift_distant.mp3` (Freesound 752837, Vorschau) | <https://cdn.freesound.org/previews/752/752837_16236894-hq.mp3> | CC0 1.0 | `drift-squeal.mp3` (3,0 s ab 2,0 s) |
| `tire_peel_off.mp3` (Freesound 271337, Vorschau) | <https://cdn.freesound.org/previews/271/271337_2196252-hq.mp3> | CC0 1.0 | `tire-peel.mp3` (2,4 s) |
| `asphalt_highway.mp3` (Freesound 817389, Vorschau) | <https://cdn.freesound.org/previews/817/817389_14749645-hq.mp3> | CC0 1.0 | `road-loop.mp3` (3,5 s ab 0,5 s) |
| `wind_car_window.mp3` (Freesound 439242, Vorschau) | <https://cdn.freesound.org/previews/439/439242_6456158-hq.mp3> | CC0 1.0 | `wind-loop.mp3` (3,5 s ab 30,0 s, stereo) |
| `city_far_traffic.mp3` (Freesound 685790, Vorschau) | <https://cdn.freesound.org/previews/685/685790_1661766-hq.mp3> | CC0 1.0 | `city-loop.mp3` (4,0 s ab 150,0 s, stereo) |

Nur zum Vergleich angehört, **nicht** im Repo: `rally_interior_ccby.mp3`
(Freesound 193679, **CC BY 3.0** mit Namensnennung) und `car_on_road_peugeot107.wav`
(BigSoundBank 1286, CC0). Der Hall (0,12 Anteil) ist ein selbst erzeugter Impuls
aus abklingendem Rauschen, keine fremde Datei.

Bearbeitung: mit ffmpeg geschnitten, Schleifen aus ruhigen Abschnitten mit 40 ms
Equal-Power an den Rändern, auf etwa -18 dBFS RMS normalisiert, Motor-Schleifen mono.
Schnittpunkte und Schleifendrehzahlen stehen als Konstanten in
`src/vollgas/game/audio.ts`.

## 3d. Fahrphysik (v0.5)

Keine neuen Assets. Die Fahrwerte (Pacejka-lite, Radlasten, Federung, Lenkung, Getriebe, Kamera,
Messwerte) stehen in `docs/vollgas-fahrwerk.md`. Die Kanaldeckel sind ein kleines prozedurales
InstancedMesh in `world.ts` (dunkle Scheiben) an den Stellen aus `MANHOLES` in `track.ts`.

## 3e. Aufträge (v0.6)

Keine neuen Dateien. Schanze und Duell-Gegner sind einfache Three.js-Boxen und -Zylinder im Code
(`engine.ts`), die Ringe sind Torus-Geometrien, der Pfeil ist ein Kegel. Checkpoint-, Erfolgs- und
Fehlschlag-Ton entstehen per WebAudio in `audio.ts` (`blip`, `chime`), ohne Aufnahme.
Werte, Belohnungen und Speicherformat stehen in `docs/vollgas-auftraege.md`.

## 3f. Autohändler (v0.7)

Keine neuen Dateien. Schauraum, Schild (Canvas-Textur), Hof, Lichtkegel und Schau-Autos sind
Three.js-Geometrien in `dealer.ts`. Die drei neuen Fahrzeuge (Floh 1.2, Bison V8, Pfeil GT) nutzen
die vorhandenen GLB-Modelle mit anderer Lackfarbe und Skalierung. Motorsound nutzt weiter die
vorhandenen Aufnahmen, je Klasse mit eigenem Pitch und Filter (siehe `docs/vollgas-autohandel.md`).

## 3g. Nacht, Licht und Regen (v0.8)

Keine neuen Dateien. Nacht und Regen nutzen die vorhandenen Abend-HDRIs nur als Reflexionskarte;
der Himmel ist ein dunkles Farbfeld mit selbst erzeugten Sternen (Punktefeld). Regen ist ein
`LineSegments`-System, Regenrauschen und Donner sind WebAudio-Rauschen, Fenster, Laternen,
Ampeln und Scheinwerfer nutzen vorhandene Materialien und Lichter. Siehe `docs/vollgas-wetter.md`.

## 3h. Werkstatt und neue Autos (v0.9)

Keine neuen Dateien. Die sechs neuen Fahrzeuge nutzen die vorhandenen GLB-Modelle
(`rally.glb`, `coupe90.glb`, `motorcycle.glb`) mit eigener Skalierung, Lackfarbe und zusätzlichen
Karosserieteilen aus Three.js-Grundkörpern (Pritsche, Dachkorb, Lufthutze, Heckflügel,
Frontverkleidung). Die Werkstatt ist reine Logik und HUD. Siehe `docs/vollgas-werkstatt.md`.

## 3i. Hafen und Altstadt (v1.0)

Neu ist nur das Kopfsteinpflaster `public/vollgas/textures/cobble_{diff,nor,rough,ao}.jpg` von
Poly Haven (`cobblestone_floor_08`, CC0 1.0), geladen von
`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/cobblestone_floor_08/`. Beton
(`concrete_floor_02`) und Backstein (`brick_wall_001`) sind dieselben CC0-Texturen wie bisher.
Container, Kräne, Boote, Poller, Geländer, Schilder, Fachwerkbalken und Kontaktschatten sind
im Code aus Grundkörpern und Canvas-Texturen gebaut, keine fremden Dateien. Details in
`docs/vollgas-viertel.md`.

## 3j. Altstadt-Fenster, Dächer und HUD (v1.2)

Neu ist nur das Dachziegel-Set `public/vollgas/textures/roof_{diff,nor,rough,ao}.jpg` von
Poly Haven (`roof_tiles_14`, CC0 1.0), geladen von
`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/roof_tiles_14/`. Die Verwitterung der
Altstadtwände (Schmutzrand unten, Putzablösung mit durchscheinendem Backstein) nutzt im
Wand-Shader die vorhandene CC0-Backsteintextur `brick_wall_001`. Fenster, Sprossen, Läden,
Vorhänge, Sohlbänke, Fallrohre und Maueranker sind Three.js-Geometrie im Code, keine fremden
Dateien und keine KI-Bilder. Details in `docs/vollgas-viertel.md`.

## 3k. Feinerer Putz und Glas (v1.3)

Neu ist das CC0-Set `public/vollgas/textures/damage_{diff,nor,rough,ao}.jpg` von Poly Haven
(`damaged_plaster`, CC0 1.0), geladen von
`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/damaged_plaster/`. Die Diffuse-Karte
liefert die weiche Putz-/Backsteinmaske, Rough und AO steuern Glanz und Risse. Die
altstadt-Fenster, Sohlbänke, Läden und das 2-Dreiecke-LOD-Fenster sind weiterhin reine
Three.js-Geometrie/Shader, keine KI-Bilder und keine fremden Dateien. Details in
`docs/vollgas-viertel.md`.

## 4. Selbst erzeugt (keine fremden Dateien)

- Strecke, Gehwege, Fahrbahnmarkierungen, Pfützen, Laternen, Gebäude, Fenster,
  Dächer, Türen, Bäume, Hügel: komplett im Code aus Three.js-Geometrie gebaut.
- Rauch- und Staubpartikel, Funken, Pfützen-Alphamaske, Laternen-Pool und
  weicher Lichtkegel (Shader mit Randausblendung), Laub der Bäume,
  Schilder-Atlas mit acht erfundenen Läden (CAFÉ, BÄCKEREI, MARKT, BLUMEN,
  KIOSK, PIZZA, BUCHLADEN, FRISEUR), Flocken-Normalmap für den Autolack und
  Kontaktschatten: alles Canvas- oder DataTexture zur Laufzeit, keine fremden
  Dateien.
- Fenster sind kein eigenes Mesh: ein Raster im Wand-Shader (`onBeforeCompile`
  auf das Wandmaterial) zeichnet Rahmen, Glas und abends per Hash beleuchtete
  Fenster (warm/kalt, Helligkeit, Jalousien). Alle Häuser einer Wandart sind
  zu einem Mesh verschmolzen.
- Laternen, Bäume, Büsche, Bänke, Mülleimer, Leitplanken, Markierungen,
  Zebrastreifen, Hügel und Gebäudeteile sind verschmolzene oder instanzierte
  Meshes (wenige Draw-Calls).
- Motorensound, Reifenquietschen, Wind und Umgebung: WebAudio-Synthese zur
  Laufzeit, keine Musik- oder Sounddateien.
- Bot-Autos (v0.3): zwei eigene, sehr niedrige Prozedur-Geometrien (Limousine
  ca. 80, Van ca. 120 Dreiecke) als zwei InstancedMeshes mit Farbe pro Instanz,
  Blinker als ein InstancedMesh, Ampelmasten und Gehäuse verschmolzen (ein
  Mesh), 27 Lampen als ein InstancedMesh mit Farbwechsel nur bei Phasenwechsel.
  Keine echten Lichter pro Bot, keine Markennamen.

## 5. Nicht verwendet

- Keine KI-generierten Bilder oder Modelle (Mint, 3dassets, Innerscene und
  ähnliche Seiten mit KI-Modellen wurden bewusst nicht genutzt).
- Keine echten Automarken, Logos oder Texturen mit Schriftzügen.
- Keine Hotlinks: alle Dateien liegen lokal unter `public/vollgas/`.

## v1.4: Gegner-Autos

Die drei Gegner nutzen vorhandene Fahrzeugmodelle (`coupe90`, `pfeil`, `sturm`) als Klone mit eigenen Lackfarben (Rot, Blau, Gelb). Keine neuen Modelle, keine Markennamen.
