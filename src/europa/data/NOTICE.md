# Flaggen – Herkunft und Lizenz

Die SVG-Flaggen in `flags/` (4:3, `<iso2>.svg`) stammen aus dem Paket **flag-icons**
(https://github.com/lipis/flag-icons) von Panayiotis Lipiridis, Lizenz **MIT**
(Siehe `flags/LICENSE-flag-icons.txt`). Die Nationalflaggen selbst sind gemeinfrei
(Public Domain) bzw. amtliche Hoheitszeichen.

## Vereinfachte Flaggen

Folgende 6 Flaggen waren in der Originalquelle sehr gross (30–180 KB) und wurden
für das Spiel als eigene, stark vereinfachte SVG neu gezeichnet (gleiche Farben und
Grundaufbau, Wappen/Emblem stark reduziert):

- `rs.svg` (Serbien)
- `es.svg` (Spanien)
- `me.svg` (Montenegro)
- `va.svg` (Vatikanstadt)
- `hr.svg` (Kroatien)
- `ad.svg` (Andorra)

Die übrigen Flaggen wurden nur mit `svgo` verkleinert (Geometrie leicht gerundet,
ohne sichtbaren Qualitätsverlust).

## Hinweis Kosovo

`xk` ist der inoffizielle, aber verbreitete ISO-Code für Kosovo (offiziell kein
ISO-3166-Code). Die Flagge `xk.svg` kommt ebenfalls aus flag-icons.

## Grösse

Budget: unter 15 KB pro Flagge (Ausnahme: keine), insgesamt unter 1 MB.
