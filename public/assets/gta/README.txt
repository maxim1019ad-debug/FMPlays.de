CC0-3D-Modelle, PBR-Texturen und HDRI für GTA FM
================================================

city/            – Kenney City Kit (Commercial), https://kenney.nl/assets/city-kit-commercial
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-commercial.txt
city-industrial/ – Kenney City Kit (Industrial), https://kenney.nl/assets/city-kit-industrial
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-industrial.txt
city-suburban/   – Kenney City Kit (Suburban), https://kenney.nl/assets/city-kit-suburban
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-suburban.txt
roads/           – Kenney City Kit (Roads): Straßenlaternen (Einzel-/Doppelarm),
                   Leitkegel, Bauabsperrung, Bauzaun, Schilder, Ampel, Mülldeponie-Container,
                   Strommast + Textures/colormap.png. Lizenz: CC0 1.0,
                   siehe LICENSE-kenney-roads.txt / https://kenney.nl/assets/city-kit-roads
nature/          – Kenney Nature Kit: Palmen, Laubbäume, Kiefern, Büsche, Gras, Blumen,
                   Holzzäune, Schilder, Steine. Lizenz: CC0 1.0,
                   siehe LICENSE-kenney-nature.txt / https://kenney.nl/assets/nature-kit
                   (Farben werden zur Laufzeit auf gedeckte Naturtöne umgestellt.)
tex/             – Poly Haven PBR-Textursätze als WebP (Farbe 1024 px, Normal/Roughness 512 px):
                   asphalt, sidewalk, concrete, grass, facade, brick, corrugated.
                   Lizenz: CC0 1.0, siehe NOTICE-polyhaven.txt
hdri/            – „Industrial Sunset 02 (Pure Sky)“ HDRI (1k) von Poly Haven.
                   Lizenz: CC0 1.0, siehe NOTICE-polyhaven.txt
cars/            – Zuujis Cars (5 realistische Rennwagen, je ~22.000 Dreiecke),
                   „1990s Family Sedan“ von Mint (BMR 336i, ~19.900 Dreiecke, PBR-Texturen),
                   „White Electric Car“ von Mint (Volt E / Tesla-Stil, ~18.800 Dreiecke,
                   PBR-Texturen) und „Green Motocross Bike“ von Mint (MX 450 / Motocross,
                   ~19.600 Dreiecke, PBR-Texturen)
                   https://github.com/zuujis-cc0/free-game-assets-cars (CC0)
                   https://mint.gg/free-3d-models/1990s-family-sedan (CC0)
                   https://mint.gg/free-3d-models/white-electric-car (CC0)
                   https://mint.gg/free-3d-models/green-motocross-bike (CC0)
                   Lizenzen: LICENSE-zuujis-cars.txt, NOTICE-mint-1990s-family-sedan.txt,
                   NOTICE-mint-white-electric-car.txt, NOTICE-mint-green-motocross-bike.txt

Die Modelle sind unverändert aus den CC0-Paketen übernommen; die Kenney-Roads- und
Gebäude-Modelle laden ihre Textur relativ unter Textures/colormap.png.
Die Autos haben Materialien (paint, glass, chrome, headlight, taillight, signal,
tyre, rim …) und eigene Rad-Knoten (wheel_fl, wheel_fr, wheel_rl, wheel_rr).
Der BMR 336i, der Volt E und die MX 450 sind einzelne PBR-Meshes (diffuse/orm/normal).
Schilder, Markisen, Ladenfronten, Labels und die Sky-Fallback-Textur werden weiterhin
prozedural per Canvas erzeugt; Boden, Straßen, Gehwege, Beton, Wände und Container
nutzen die PBR-Texturen aus tex/ (Fallback: Canvas-Textur).
Alle Dateien liegen lokal im Repo – keine externen URLs, keine CORS-Abhängigkeit.

Zuordnung in der App: src/data/gtaFmAssets.ts, src/data/gtaFmEnvironment.ts,
src/game/gtaFmModels.ts und src/game/gtaFmPbr.ts.
Fehlt eine Datei, rendert GTA FM weiter mit den prozeduralen Fallback-Modellen.
