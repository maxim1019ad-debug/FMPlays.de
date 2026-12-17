CC0-3D-Modelle für GTA FM
=========================

city/            – Kenney City Kit (Commercial), https://kenney.nl/assets/city-kit-commercial
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-commercial.txt
city-industrial/ – Kenney City Kit (Industrial), https://kenney.nl/assets/city-kit-industrial
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-industrial.txt
city-suburban/   – Kenney City Kit (Suburban), https://kenney.nl/assets/city-kit-suburban
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-suburban.txt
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
hdri/            – „Shanghai Bund“ HDRI (1k) von Poly Haven, https://polyhaven.com/a/shanghai_bund
                   Lizenz: CC0 1.0 (https://polyhaven.com/license)
                   Wird als Umgebungslicht/Reflexion geladen (Wet-Asphalt, Autolack).

Die Modelle sind unverändert aus den CC0-Paketen übernommen.
Die Stadt-Kits laden ihre Textur jeweils relativ unter Textures/colormap.png.
Die Autos haben Materialien (paint, glass, chrome, headlight, taillight, signal,
tyre, rim …) und eigene Rad-Knoten (wheel_fl, wheel_fr, wheel_rl, wheel_rr).
Der BMR 336i, der Volt E und die MX 450 sind einzelne PBR-Meshes (diffuse/orm/normal).
Alle Texturen für Straßen, Drift-Gelände, Speedway, Barrieren, Container und
Schilder werden zur Laufzeit prozedural per Canvas erzeugt – keine externen URLs.

Zuordnung in der App: src/game/gtaFmModels.ts
Fehlt eine Datei, rendert GTA FM weiter mit den prozeduralen Fallback-Modellen.
