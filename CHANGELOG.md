# Changelog – FMPlays / Europa-Krone

## Europa-Krone v8.1 – Längere Spieltage und klarere Binnengrenzen
- Spieltakt: Ein Spieltag dauert jetzt 75 Sekunden statt 20 Sekunden (`TICK_SECONDS`). Gold-Einnahmen, Bauzeiten, Truppenwegen, Diplomatie-Fristen und die Datumsanzeige rechnen weiter in Tagen und bleiben im selben Verhältnis.
- Binnengrenzen: Grenzlinien zwischen Ländern sind kräftiger (Laufmodus 1,6 m statt 0,9 m, Karte 4,8 m statt 2,4 m). Nur Binnengrenzen bekommen die dunkle Linie, die Küste bleibt weiter ohne schwarze Zacken.
- Klick auf freie Landfläche: In der Kartenansicht trifft ein Klick jetzt nur noch den kleinen Stadtpunkt (8 px statt 44 px, keine großen Schildflächen). Freie Fläche öffnet wieder das Land-Menü; Stadt-Klicks öffnen weiter das Stadtpanel.
- Zielwahl für Truppen: „Ziel auf Karte antippen“ nutzt in der Karte denselben kleinen Stadtpunkt und wählt auf freier Fläche die nächste Stadt im angetippten Land.
- Version v8.1 in Anzeige, `package.json`, `package-lock.json` und hier.

## Europa-Krone v8.0 – Wasser begehbar, Angebote sauber, Küste ohne Zacken
- Laufen: Die Figur darf über Wasser laufen (steht knapp über der Wasserfläche). Nur der äußere Kartenrand blockt noch.
- Diplomatie: immer nur ein Angebot gleichzeitig sichtbar; abgelaufene Angebote verschwinden sofort; der Tag-Zähler zeigt nie „0 Tage“.
- Grafik-Hinweis am Handy: bricht lesbar über die ganze Breite um, keine schmale Spalte, kein Überlauf ab 360 px.
- Küste: schwarze Linie nur noch an Grenzen zwischen Ländern; der Übergang Land/Wasser ist sauber, keine schwarzen Zacken.
- Version v8.0 in Anzeige, `package.json` und hier.
