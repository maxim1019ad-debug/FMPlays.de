# NOTICE – Echte Assets Runde 2 für Web GTA (FMPlays.de)

Alle Dateien in `public/assets/webgta/real2/` stehen unter **CC0 1.0 Universal (Public Domain)**.
Gesamtgröße: ca. 11 MB (1K-GLTF-Modelle von Poly Haven, Texturen als JPG).

## Modelle (Poly Haven, CC0)

| Modellordner | Quelle-URL | Autor | Lizenz | Zweck |
|---|---|---|---|---|
| `models/grass_medium_01/` | https://polyhaven.com/a/grass_medium_01 | Poly Haven | CC0 1.0 | Grasbüschel an Gehwegkanten, Parks und Strand |
| `models/flower_gazania/` | https://polyhaven.com/a/flower_gazania | Poly Haven | CC0 1.0 | Blumen in Parks und Grünstreifen |
| `models/concrete_road_barrier/` | https://polyhaven.com/a/concrete_road_barrier | Poly Haven | CC0 1.0 | Betonabsperrung an Baustellen und Autobahn |
| `models/trashbag/` | https://polyhaven.com/a/trashbag | Poly Haven | CC0 1.0 | Müllbeutel an Ecken und in Gassen |

Die Modelle wurden als 1K-GLTF mit den zugehörigen Texturen geladen. Die Binärdatei (`*.bin`) und
die Texturen liegen jeweils im Modellordner.

## Prozedurale Assets (im Code erzeugt, ebenfalls CC0)

Diese Assets liegen nicht als Datei vor, sondern werden zur Laufzeit aus Canvas-Texturen und
Geometrie gebaut (siehe `src/webgta/world/palm.ts`, `src/webgta/world/decals.ts`,
`src/webgta/vehicle/carTextures.ts`):

- Palmen (`palm-a`, `palm-b`): gebogener Stamm mit Ringeln, gefiederte Wedel mit Alpha-Textur
- Graffiti, Plakate, Straßenschilder, Schaufenster-Innentextur
- Nummernschilder, Flake-Normalmap, Reifenprofil, Autoscheinwerfer-Linse

## Hinweise

- Keine echten Marken, Logos oder Fahrzeugnamen. Alle Texte auf Schildern, Plakaten, Graffiti und
  Nummernschildern sind fiktiv.
- Fehlt eines der Modelle, läuft das Spiel mit dem prozeduralen Fallback weiter.
