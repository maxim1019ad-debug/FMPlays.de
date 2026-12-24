# Quellen der 3D-Modelle (Europa-Krone)

Alle Modelle hier sind **CC0 1.0** (Gemeinfreiheit, keine Namensnennung nötig).
Sie liegen im Projekt unter `public/models/europa/` und werden nur auf den
Grafikstufen **hoch** und **ultra** geladen.

## Bäume (Pack: „Nature Kit“, Kenney)

Die Bäume sind bewusst leichte Low-Poly-Modelle (114 bis 402 Dreiecke je Baum),
damit 1500 bis 2200 Bäume im Browser flüssig bleiben. Heruntergeladen wurde die
GLB-Fassung von der Verdagris-Spiegelseite (dort mit Quellenangabe Kenney und
CC0-1.0); Urheber ist Kenney.

| Datei | Modell | Dreiecke | Quelle (Download) | Original-Pack | Lizenz |
| --- | --- | ---: | --- | --- | --- |
| `europa/baum-standard.glb` | Tree Default | 114 | https://3d.verdagris.com/assets/tree-default (Datei: https://3d.verdagris.com/assets/tree-default/model.glb) | https://kenney.nl/assets/nature-kit | CC0 1.0 |
| `europa/baum-eiche.glb` | Tree Oak | 196 | https://3d.verdagris.com/assets/tree-oak (Datei: https://3d.verdagris.com/assets/tree-oak/model.glb) | https://kenney.nl/assets/nature-kit | CC0 1.0 |
| `europa/baum-laubbaum.glb` | Tree Detailed | 402 | https://3d.verdagris.com/assets/tree-detailed (Datei: https://3d.verdagris.com/assets/tree-detailed/model.glb) | https://kenney.nl/assets/nature-kit | CC0 1.0 |

Hinweis: Die Verdagris-GLBs sind meshopt-komprimiert. Der Decoder ist als
Three.js-Modul lokal im Projekt eingebunden (`meshopt_decoder.module.js`), es
wird nichts von fremden Webseiten nachgeladen.

Für das Spiel wurden die Blatt-/Rindenfarben der Materialien an die Weltfarben
angepasst (Grün/Braun) und die Modelle auf Höhe 1 normalisiert.

## Spielfigur (Pack: „Ultimate Modular Characters“, Quaternius)

| Datei | Modell | Dreiecke | Größe | Quelle (Download) | Original-Pack | Lizenz |
| --- | --- | ---: | ---: | --- | --- | --- |
| `europa/spielfigur.glb` | Casual Character | 6.206 | 767 KB | https://screenrove.com/assets/casual-character-modular-men-quaternius (Datei: https://screenrove.com/assets/files/quaternius-modular-men/casual-character-modular-men-quaternius.glb) | https://quaternius.com/packs/ultimatemodularcharacters.html | CC0 1.0 |

Die Spielfigur wurde für das Spiel auf dieselbe Größe wie die Klötzchen-Figur
gebracht, um 180° gedreht (Blick nach vorn) und über die vorhandenen
Skelett-Knochen beim Laufen bewegt; das Oberteil trägt die Landesfarbe.

## Lizenztext

CC0 1.0 Universal (Public Domain Dedication): https://creativecommons.org/publicdomain/zero/1.0/
