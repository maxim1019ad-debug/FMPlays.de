# Vollgas v1.0: Neue Viertel Hafen und Altstadt

Daten in `src/vollgas/sim/districts.ts` (testbar in `districts.test.ts`), Zufahrten und
Untergrund in `src/vollgas/sim/track.ts`, Aufbau in `src/vollgas/game/world.ts`, Läden und
Kartenanzeige in `src/vollgas/hud/VollgasMinimap.tsx`.

## Hafen (Südosten, an der Ringstraße)

- Zufahrt „Hafenzufahrt“ vom Ring bei etwa (234, 56) geradeaus bis (322, 128) an die Kaistraße.
- Straßen: Rundkurs um den Containerhof (Norden z 88, Süden z 170, Westen x 272, Osten x 322)
  plus Mittelstraße z 128. Betonfläche, flache Gehwegstreifen, weiße Markierungen.
- Wasserbecken östlich des Kais (x ab 335,5) mit bewegtem Shader: Wellen verschieben die
  Fläche, der Normalenvektor bekommt laufende Wellen, im Regen wird das Wasser dunkler und
  glatter. Die Einfahrt ist durch Geländer und Kollision gesperrt.
- Kai mit Betonplatte, Pollern (instanced), Geländer, zwei Portal-Krane mit hängenden
  Containern, vier Boote am Kai.
- 12 Containerstapel (1 bis 3 Lagen, 6 Farben) als eine InstancedMesh, jede Stapelposition mit
  Kollision und weichem Kontaktschatten.
- Drei Lagerhallen (Beton und Backstein) mit Kontaktschatten.
- Schilder „HAFEN“ an der Zufahrt und am Hof.

## Altstadt (Westen, an der Ringstraße)

- Zufahrt „Altstadtgasse“ vom Ring bei etwa (-230, -2) bis (-294, 4) in die Ostgasse.
- Drei enge Nord-Süd-Gassen (x -370, -332, -294) und drei Ost-West-Gassen (z -48, 8, 66),
  jeweils 6 m Fahrbahn und 1,2 m Rand, dazu der Torbogen am Eingang (8 m Öffnung).
- Kopfsteinpflaster mit der CC0-Textur `cobblestone_floor_08` (Diffuse, Normal, Rauheit, AO),
  UVs in Metern, damit die Steine gleich groß bleiben. Im Regen dunkler und glatter.
- Kleiner Platz (Radius 12,5 m) mit Brunnen (Becken, Säule, Schale, Wasserfläche) und
  Kollision. Häuser aus warm verputzten und Backsteinfassaden mit Satteldächern; viele
  Fachwerkhäuser mit Balken, Pfosten und Streben. Alle Häuser haben Kollision und
  Kontaktschatten.
- Laternen am Platz und in den Gassen, Schilder „ALTSTADT“ an der Zufahrt.

## Karte, Verkehr, Fußgänger, Aufträge

- Karte: neue Grenzen, Hafen blau, Altstadt warmbraun, jeweils mit Name, dazu Wasser und Platz.
- Verkehr: zwei neue geschlossene Runden im bestehenden `TrafficNetwork`
  (`districtHafen`, `districtAltstadt`), 3 Bots im Hafen, 2 in der Altstadt.
- Fußgänger: zwei neue Runden im bestehenden `PedestrianSystem` (`district-hafen-quay`,
  `district-altstadt-markt`), je 3 Figuren.
- Drei neue Aufträge (nur in den neuen Vierteln, mit freien Checkpoint-Punkten):
  `hafenrundkurs` (7 Ringe, mittel, 1.300 €), `kai-zeitrennen` (5 Ringe, mittel, 1.000 €),
  `gassen-sprint` (10 Ringe, hart, 1.900 €).

## Performance

Alles Wiederholte ist verschmolzen oder instanced: Container und Poller als InstancedMesh,
Laternen, Kräne, Boote, Geländer, Häuser, Cobble-Flächen und Kontaktschatten als je ein
verschmolzener Builder-Mesh. Pixeldeckel, Schattenkarte und Schattenart bleiben wie in v0.9.
