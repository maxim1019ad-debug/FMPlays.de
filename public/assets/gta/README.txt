CC0-3D-Modelle für GTA FM
=========================

city/            – Kenney City Kit (Commercial), https://kenney.nl/assets/city-kit-commercial
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-commercial.txt
city-industrial/ – Kenney City Kit (Industrial), https://kenney.nl/assets/city-kit-industrial
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-industrial.txt
city-suburban/   – Kenney City Kit (Suburban), https://kenney.nl/assets/city-kit-suburban
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-suburban.txt
cars/            – Zuujis Cars (5 realistische Rennwagen, je ~22.000 Dreiecke) und
                   „1990s Family Sedan“ von Mint (BMR 336i, ~19.900 Dreiecke, PBR-Texturen)
                   https://github.com/zuujis-cc0/free-game-assets-cars (CC0)
                   https://mint.gg/free-3d-models/1990s-family-sedan (CC0)
                   Lizenzen: LICENSE-zuujis-cars.txt, NOTICE-mint-1990s-family-sedan.txt
hdri/            – „Shanghai Bund“ HDRI (1k) von Poly Haven, https://polyhaven.com/a/shanghai_bund
                   Lizenz: CC0 1.0 (https://polyhaven.com/license)
                   Wird als Umgebungslicht/Reflexion geladen (Wet-Asphalt, Autolack).

Die Modelle sind unverändert aus den CC0-Paketen übernommen.
Die Stadt-Kits laden ihre Textur jeweils relativ unter Textures/colormap.png.
Die Autos haben Materialien (paint, glass, chrome, headlight, taillight, signal,
tyre, rim …) und eigene Rad-Knoten (wheel_fl, wheel_fr, wheel_rl, wheel_rr).
Der BMR 336i ist ein einzelnes PBR-Mesh (diffuse/orm/normal).

Zuordnung in der App: src/game/gtaFmModels.ts
Fehlt eine Datei, rendert GTA FM weiter mit den prozeduralen Fallback-Modellen.
