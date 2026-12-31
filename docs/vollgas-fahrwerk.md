# Vollgas v0.5: Fahrphysik und Fahrwerk (Werte zum Justieren)

Alles steht in `src/vollgas/sim/physics.ts`, `src/vollgas/sim/tires.ts` und `src/vollgas/sim/vehicles.ts`.
Die Physik rechnet nur für das eigene Fahrzeug. Verkehr und Fußgänger bleiben kinematisch wie in v0.3.

## Reifen (Pacejka-lite)

Formel: `F = D * sin(C * atan(B*s - E*(B*s - atan(B*s))))`, `D = mu * Radlast`.
Ungerade Funktion (Rutschen nach links ergibt Kraft nach links), nie negativ, sättigt unter D.

| Größe | Wert | Ort |
| --- | --- | --- |
| mu (Start) | 1,35 (Gipfel RS, Café 650), 1,38 (Keil 90) | `spec.tire.mu` |
| B quer | 12 bis 14 (Vorgabe 10 bis 15) | `spec.tire.bLat` |
| B längs | 15 bis 17 (Vorgabe 12 bis 18) | `spec.tire.bLong` |
| C quer | 1,45 bis 1,52 (Vorgabe 1,3 bis 1,9) | `spec.tire.cLat` |
| C längs | 1,55 bis 1,65 (Vorgabe 1,3 bis 1,9) | `spec.tire.cLong` |
| E | 1,0 | `spec.tire.e` |

Pro Achse (vorn/hinten) gibt es eine eigene Längskraft (Antrieb und Bremse, begrenzt durch die
Reibungsellipse `sqrt(D² - Fy²)`) und eine eigene Querkraft aus dem Schräglaufwinkel.
Längsschlupf = Anforderung / (D * B * C), damit die Kurve linear ansteigt und an der Haftgrenze sättigt.

## Radlast und Lastverlagerung

`axleLoads(masse, frontWeight, cgHeight, wheelBase, aLong)`:
`Radlast_vorn = m*g*frontWeight - m*aLong*cgHeight/Radstand`, hinten der Rest.
Beschleunigen (aLong > 0) entlastet vorn, Bremsen belastet vorn. Keine Achse fällt unter 12 % des Gewichts.

| Fahrzeug | Masse | Anteil vorn | Schwerpunkthöhe | Spurbreite | Radstand |
| --- | --- | --- | --- | --- | --- |
| Gipfel RS | 1220 kg | 0,58 | 0,52 m | 1,54 m | 2,52 m |
| Keil 90 | 1180 kg | 0,53 | 0,48 m | 1,50 m | 2,54 m |
| Café 650 | 220 kg (mit Fahrer) | 0,48 | 0,62 m | 0,70 m | 1,42 m |

## Feste Schrittweite

- `FIXED_STEP = 1/60 s`, `advanceVehicle` sammelt die Frame-Zeit im Akkumulator `state.accumulator`.
- Höchstens 6 Schritte pro Bild (0,1 s), danach wird nicht nachgeholt. Gezeichnet wird einmal pro Frame.
- 30 und 120 fps ergeben (gleiche Fahrzeit) fast dieselbe Position und Geschwindigkeit.

## Antrieb, Getriebe, Bremsen

- Drehmomentkurve `torqueFactor(rpmNorm)`: 0,62 bei Leerlauf, 1,0 bei 62 % Drehzahl, 0,72 bei Rothzahl.
- Spitzendrehmoment: Gipfel RS 320 Nm (Allrad 50/50), Keil 90 300 Nm (Heck 88 %), Café 650 85 Nm (Heck).
- Gangübersetzung fest je Gang: `Gesamtübersetzung = Rothzahl * (2*pi*R/60) / Gangoberkante`,
  Gangoberkante = `maxSpeed * (Gang / Gänge)^1,1`. An der Oberkante liegt die Rothzahl an.
- Automatik mit Hysterese (`shiftGear`): hoch bei 101 % der Oberkante, runter bei 93 % der Unterkante.
  Beim Schalten: Zugkraftunterbrechung 0,12 s (in/aus R 0,2 s), `state.shiftTimer`.
- Rückwärtsgang nur bei Stillstand (Bremsen im Stand), Höchstgeschwindigkeit `reverseSpeed`.
- Traktionsregelung: Antrieb nie über 95 % der Haftung.
- Luftwiderstand so gewählt, dass volle Leistung im höchsten Gang genau `maxSpeed` ergibt.
- Bremsen: Pedal fordert 1,5 * Haftgrenze an, die Reifen begrenzen auf mu * Radlast (Vorderachse 62 bis 85 %).

## Lenkung

- Maximaler Lenkwinkel 0,5 rad (`MAX_STEER`), zusätzlich sinkt der Lenkwinkel mit dem Tempo:
  `steerLimit` = min(Grundwert * Tempo-Faktor, Radstand * 0,55 * mu * g / v²).
  Bei 200 km/h sind das nur noch etwa 0,006 bis 0,009 rad (unter 0,6 Grad).
- Aufbau 3,2 bis 3,9 rad/s, Rücklauf 4,6 bis 5,6 rad/s, Gegenlenken geht direkt.
- Unter 3 m/s lenkt das Fahrzeug kinematisch (Parken), darüber über die Reifenkräfte.

## Federung und Aufbau

`SUSPENSION = { travel: 0.12, damping: 0.6, antiRoll: 0.6, omegaRoll: 11, omegaPitch: 10 }`
- Karosserie wankt (Feder-Dämpfer, halb-implizit) und nickt beim Bremsen/Beschleunigen.
- Maximaler Wankwinkel Auto: `atan(0,12 / (Spur/2)) * (1 - 0,6 * 0,5)` ≈ 6 Grad.
- Motorschräglage: `atan(Querbeschleunigung / (g * 1,15))`, gedeckelt bei `maxLean` (0,62 rad).
- Motorrad: Wheelie bis 0,42 rad Nickwinkel, Bremsnicken bis 0,11 rad.

## Ruck bei Bordstein, Zebrastreifen, Kanaldeckel

- `roadRumbleAt(x, z, junctions)` in `track.ts` erkennt Zebrastreifen (Runde und Nebenstraßen) und Kanaldeckel (`MANHOLES`, auch in `world.ts` als dunkle Scheiben sichtbar). Bordstein = Wechsel von `surfaceAt` auf `kerb`.
- Bei Tempo > 2,5 m/s: `state.bump` (klingt mit exp(-7 t) ab), kurzer Kamera-Trauma-Stoß (0,09 bis 0,14),
  leises Rollen aus der Asphalt-Schleife gedrosselt auf 320 bis 580 Hz bei Pegel 0,15 * Stärke.
  Keine Bremsung, nur ein kurzer Hupfer.

## Kamera

- Sichtfeld Verfolger 60 bis 75 Grad mit dem Tempo (`chaseCameraPose`), Motorhaube 62 bis 74, Cockpit 65 bis 75.
- Beim Beschleunigen zieht die Verfolgerkamera bis 1,0 m nach hinten (gedämpft, `accelSmooth`).
- Wackeln: Trauma², 15-Hz-Summe aus Sinuswellen; ab 120 km/h leichtes Grundwackeln (bis Trauma 0,2 bei 280 km/h).

## Messwerte (Sim, 1/60 s, Vollgas/Volllast)

| Messung | Gipfel RS | Keil 90 | Café 650 |
| --- | --- | --- | --- |
| 0 auf 100 km/h | 4,42 s | 4,73 s | 3,75 s |
| Höchstgeschwindigkeit (60 s) | 247 km/h (Soll 248) | 280 km/h (Soll 284) | 212 km/h (Soll 220) |
| Bremsung 100 auf 0 (Stand) | etwa 33 m | etwa 32 m | etwa 33 m |
| Kurve voller Lenkeinschlag bei 20 m/s | Radius 93 m, 0,65 g, Wanken 5,6 Grad | Radius 101 m, 0,65 g, Wanken 5,5 Grad | Radius 222 m, Schräglage 26 Grad |

## Tests

`src/vollgas/sim/fahrwerk.test.ts` prüft Pacejka-Kurve (steigt, sättigt, nie negativ), Lastverlagerung,
Lenkwinkel bei Tempo (auch 200 km/h), Drehzahl je Gang, Drehmomentkurve, Schalt-Hysterese und
Zugkraftunterbrechung, feste 1/60 s bei 30 gegen 120 fps, Bremsweg, Drift, Offroad, Wheelie,
Schräglage, Ruck und die Ruck-Stellen.
