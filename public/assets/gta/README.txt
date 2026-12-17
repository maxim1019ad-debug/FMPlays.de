CC0-3D-Modelle für GTA FM
=========================

city/            – Kenney City Kit (Commercial), https://kenney.nl/assets/city-kit-commercial
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-commercial.txt
city-industrial/ – Kenney City Kit (Industrial), https://kenney.nl/assets/city-kit-industrial
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-industrial.txt
city-suburban/   – Kenney City Kit (Suburban), https://kenney.nl/assets/city-kit-suburban
                   Lizenz: CC0 1.0, siehe NOTICE-city-kit-suburban.txt
cars/            – Zuujis Cars (6 realistische Rennwagen, je ~22.000 Dreiecke),
                   https://github.com/zuujis-cc0/free-game-assets-cars
                   Lizenz: CC0 1.0, siehe LICENSE-zuujis-cars.txt

Die Modelle sind unverändert aus den CC0-Paketen übernommen.
Die Stadt-Kits laden ihre Textur jeweils relativ unter Textures/colormap.png.
Die Autos haben Materialien (paint, glass, chrome, headlight, taillight, signal,
tyre, rim …) und eigene Rad-Knoten (wheel_fl, wheel_fr, wheel_rl, wheel_rr).

Zuordnung in der App: src/game/gtaFmModels.ts
Fehlt eine Datei, rendert GTA FM weiter mit den prozeduralen Fallback-Modellen.
