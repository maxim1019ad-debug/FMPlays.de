# Vollgas (v0.1 bis v0.3) – Asset-Quellen und Lizenzen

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
