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

## v1.1: Licht, Fassaden und Auftrags-Sperren

- **Hafenlicht:** Abend-Sonne etwas schwächer, Bloom erst ab höherer Schwelle (1,06 statt 0,9),
  Wasser deutlich matter und dunkler (Rauheit 0,3, Klarlack 0,3, Umgebung 0,55). Die
  Wasserfläche spiegelt die Sonne als schmalen Streifen statt als weiße Wand. Tag und Regen
  bekommen eigene Wasserfarben und Spiegelwerte.
- **Altstadt-Fassaden:** Jedes Haus hat jetzt echte Fensterrahmen (zwei Pfosten, Sturz),
  vorstehende Sohlbänke, teils Fensterläden und Blumenkästen. Haustüren haben Holzrahmen,
  Füllungen, Klinke und zwei Steinstufen. Dazu Traufen mit Rinne und Fallrohr, Hängeschilder,
  Markisen, Wandlaternen, Sitzgruppen mit Tisch und Stühlen sowie Wäscheleinen über den Gassen.
  Drei Putz-/Backstein-Paletten je Gasse, zwei bis drei Geschosse und leicht versetzte
  Fassaden brechen die Reihen auf. Rinnsteine und Bordsteine an den Gassenrändern geben Tiefe.
- **Türen im Shader:** Die Fassaden-Shader bekommen ein Attribut `aDoor`, damit unter der Tür
  kein Erdgeschossfenster mehr herausragt.
- **Aufträge:** `kai-zeitrennen` ist leicht und ab 0 ★ frei, `hafenrundkurs` ab 1 ★,
  `gassen-sprint` ab 2 ★. Gesperrte Aufträge bleiben ausgegraut mit „ab X ★“ im Menü sichtbar.
  Die Sternezeile nennt die nächste Freischaltung mit Namen; der Start ist auch im Code gesperrt.
- **Leuchtfleck:** Weicheres Scheinwerferlicht, matteres Brunnen-Gestein und dunkleres
  Brunnenwasser der Altstadt; Bloom im Abendlicht erst über 1,06. Der helle Fleck vor dem
  Brunnen ist weg.

## v1.2: Grafik-Pass 3, Altstadt und HUD

- **Echte Altstadt-Fenster:** Die Altstadtwände haben im Shader keine gemalten Fenster mehr
  (`aPlain`), stattdessen stehen Fenster als Geometrie in der Wand: dunkle, matte Holzrahmen
  (Pfosten, Sturz), Sohlbänke, ein Fensterkreuz aus echten Sprossen. Das Glas sitzt 2–4 cm
  hinter der Rahmenfront und ist dunkelblau-grau, leicht spiegelnd (Rauheit 0,19, Metallanteil
  0,35, Umgebungskarte 1,15), kein Vollweiß. Dazu kommen Vorhänge, flache und halb geöffnete
  Klappläden, Blumenkästen. Nur rund 20 % der Fenster leuchten nachts warm (eigenes Mesh,
  das bei Tag aus ist).
- **Seitenwände:** Jede freie Seitenfassade (Ecken, Gassen, Platz) bekommt dieselben echten
  Fenster, Sohlbänke, Traufe und ein Fallrohr sowie eine dunklere, verwitterte Materialvariante.
- **Dächer und Putz:** Die Dächer nutzen die CC0-Dachziegeltextur `roof_tiles_14` (Poly Haven)
  mit sichtbaren Ziegelreihen; sechs muted Terrakotta-/Grautöne variieren die Dächer. Der
  Wand-Shader der Altstadt zeichnet Schmutzränder unten, Putzablösung mit Backstein darunter
  (Textur `brick_wall_001`) und eine rauere Oberfläche an abgeplatzten Stellen.
- **HUD am Handy:** Die Kopfzeile ist auf schmalen Displays kompakter (kleinere Knöpfe,
  gekürzte Fahrzeugzeile). Die Tempoanzeige sitzt mobil unter der Kopfzeile
  (`top: 5,75rem`), Entwicklungsdaten darunter, Auftrags-/Ziel-Panels weiter unten rechts.
  Auf 360 px und 390 px überlappt nichts mehr.
- **Version:** `VOLLGAS_VERSION = 'v1.2'`, sichtbar im Menü, im HUD und in der Spieleliste.

## Performance

Alles Wiederholte ist verschmolzen oder instanced: Container und Poller als InstancedMesh,
Laternen, Kräne, Boote, Geländer, Häuser, Cobble-Flächen und Kontaktschatten als je ein
verschmolzener Builder-Mesh. Pixeldeckel, Schattenkarte und Schattenart bleiben wie in v0.9.
