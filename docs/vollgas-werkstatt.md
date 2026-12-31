# Vollgas v0.9: Werkstatt und mehr Autos

Reine Logik in `src/vollgas/sim/tuning.ts` (getestet in `tuning.test.ts`), Fahrzeugdaten in
`src/vollgas/sim/vehicles.ts`, Aufbau-Kits in `src/vollgas/game/vehicleVisual.ts`, Werkstatt-Menü
in `src/vollgas/hud/VollgasWerkstatt.tsx`.

## 12 Fahrzeuge im Autohaus

Die sechs neuen Fahrzeuge stehen im selben Händler „Kurvenwerk“ (Liste scrollt). Alle Namen sind
frei erfunden, die Karosserien kommen aus dem vorhandenen Baukasten (vorhandene GLB-Modelle mit
eigener Skalierung, Lackfarbe und zusätzlichen Anbauteilen in `vehicleVisual.ts`).

| id | Name | Klasse | PS | 0 bis 100 | Höchstgeschw. | Bremsweg 100 | Gewicht | Preis | Aufbau |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| keks | Keks 1.0 | Kleinwagen | 105 | 8,18 s | 190 km/h | 36,7 m | 1.020 kg | 12.000 € | kleiner Hatchback, Frontantrieb |
| lore | Lore 4x4 | Pickup | 210 | 6,55 s | 195 km/h | 37,1 m | 1.950 kg | 18.000 € | lange Pritsche, Heckklappe, Überrollbügel, Allrad |
| brocken | Brocken 4x4 | SUV | 300 | 5,38 s | 220 km/h | 36,2 m | 2.250 kg | 26.000 € | Dachreling, Dachkorb, Frontschutzbügel, hoch und schwer |
| vulkan | Vulkan 427 | Muscle | 520 | 4,87 s | 290 km/h | 35,7 m | 1.680 kg | 34.000 € | Lufthutze, Ducktail-Flügel, Heckantrieb |
| sturm | Sturm 900 | Motorrad | 150 | 3,52 s | 285 km/h | 32,3 m | 235 kg | 22.000 € | große Frontverkleidung, Scheibe, Seitenkoffer |
| blitz | Blitz 1200 | Hypercar | 1100 | 3,13 s | 380 km/h | 29,3 m | 1.420 kg | 60.000 € | riesiger Heckflügel, Dachhutze, Splitter, Schweller |

Werte aus `estimateZeroToHundred` und `estimateBrakingDistance` (echte Physik, Vollgas bzw.
Vollbremsung auf trockener Straße). Jede Klasse hat einen eigenen Sound (Pitch 0,8 bis 1,24).
Pickup, SUV und Hypercar sind neue Klassen in `VehicleClass` / `CLASS_SOUND`.

## Werkstatt

Knopf „Werkstatt“ im Kauf-Menü des Händlers und im HUD-Panel „Garage“ (dort für das aktive Auto).
Die Werkstatt öffnet für das aktive Fahrzeug und pausiert das Spiel.

| Kategorie | Stufe 1 | Stufe 2 | Stufe 3 | Wirkung je Stufe |
| --- | --- | --- | --- | --- |
| Motor | 2.500 € | 5.000 € | 9.000 € | Drehmoment +14 %, PS +12 %, Beschleunigungswert +10 %, Drehzahlgrenze +250 |
| Reifen | 1.800 € | 3.600 € | 6.500 € | Reibwert mu +7 %, Grip +7 % |
| Getriebe | 2.200 € | 4.400 € | 7.800 € | Höchstgeschwindigkeit +6 % |
| Bremsen | 1.500 € | 3.000 € | 5.500 € | Bremskraft-Faktor +12 % |
| Lack | 1.200 € pro Wahl | | | Farbe aus 8 Farben, nur Optik |

- Jede Stufe kostet einmal; die Kosten steigen mit jeder Stufe. Bei zu wenig Geld erscheint
  „Nicht genug Geld. Es fehlen X €.“, abgezogen wird nichts. Stufe 3 ist das Maximum.
- `applyTuning` erzeugt eine Kopie des Fahrzeugs mit geänderten Physikwerten: `torquePeak`,
  `tire.mu`, `maxSpeed` und der Bremskraft-Faktor `brakeBoost`, den `physics.ts` in
  `brakeMax = mu * load.total * brakeBoost` liest. `tire.mu` wirkt auf Längs- und Querhaftung
  (Grip, Bremsweg, Drift). Die Nässe aus v0.8 multipliziert weiterhin mit 0,85, auch mit
  Reifen-Tuning.
- Beispiel Gipfel RS mit allen Stufen 3: 0 bis 100 4,43 s auf 3,18 s, Höchstgeschwindigkeit
  248 auf 293 km/h, Bremsweg 34,3 auf 26,7 m, PS 130 auf 182.
- Die Werkstatt zeigt PS, 0 bis 100, Höchstgeschwindigkeit und Bremsweg jeweils als Serie und
  Jetzt, dazu Stufen als drei Punkte, Kosten und Lackpalette. Garage und Menü zeigen die
  getunten Werte des jeweiligen Autos.

## Speichern

Eigener Schlüssel `fmplays_vollgas_tuning_v1`:

```json
{ "v": 1, "cars": { "rally": { "engine": 2, "tires": 1, "gearbox": 0, "brakes": 0, "paint": 1179038 } } }
```

Jedes Auto hat seinen eigenen Stand. Unbekannte Fahrzeug-IDs werden verworfen, Stufen auf 0 bis 3
begrenzt, kaputte Daten ergeben leere Stände. Der Lack ist eine Hex-Zahl aus der Palette oder
`null` für die Serienfarbe. Das aktive Fahrzeug wird beim Start mit seinem Tuning-Stand geladen
(`tunedSpecFor` in `engine.ts`), die Lackfarbe setzt `vehicleVisual.setPaint` direkt am Modell.
