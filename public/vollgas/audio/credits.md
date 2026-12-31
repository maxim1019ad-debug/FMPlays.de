# Vollgas v0.4: Audio-Credits und Lizenzen

Alle Aufnahmen in diesem Ordner sind Ausschnitte (Schleifen und kurze Schnipsel) aus
freien Quellen. Sie liegen lokal unter `public/vollgas/audio/` und werden im Spiel
nicht von fremden Servern geladen. Es gibt keine Markennamen im Spieltext.

## Verwendete Quellen

| Datei hier | Quelle (Aufnahme) | Original-URL | Lizenz |
| --- | --- | --- | --- |
| `engine-idle.mp3` | `idle_elantra.mp3` (Freesound 874840, Vorschau) | <https://cdn.freesound.org/previews/874/874840_16682330-hq.mp3> | CC0 1.0 |
| `engine-mid.mp3` | `dyno_frs.mp3` (Freesound 183654, Vorschau) | <https://cdn.freesound.org/previews/183/183654_89652-hq.mp3> | CC0 1.0 |
| `engine-high.mp3` | `r4_race_honda.mp3` (Freesound 33192, Vorschau) | <https://cdn.freesound.org/previews/33/33192_21830-hq.mp3> | CC0 1.0 |
| `shift.mp3` | `accel_gears_1_2.mp3` (Freesound 152660, Vorschau) | <https://cdn.freesound.org/previews/152/152660_2475830-hq.mp3> | CC0 1.0 |
| `moto-idle.mp3` | `moto_harley_idle.mp3` (Freesound 767538, Vorschau) | <https://cdn.freesound.org/previews/767/767538_16565644-hq.mp3> | CC0 1.0 |
| `moto-mid.mp3`, `moto-high.mp3` | `moto_harley_revs.mp3` (Freesound 502690, Vorschau) | <https://cdn.freesound.org/previews/502/502690_10898992-hq.mp3> | CC0 1.0 |
| `backfire-car-1.mp3`, `backfire-car-2.mp3`, `backfire-car-3.mp3` | `backfire_car_usc.wav` (Internet Archive, SSE Library MOTORS) | <https://archive.org/download/SSE_Library_MOTORS/COMBUSTION/MOTRComb-BACKFIRE_Car%20backfires%3B%20reverberant_CS_USC.wav> | CC0 1.0 |
| `backfire-moto-1.mp3`, `backfire-moto-2.mp3`, `backfire-moto-3.mp3` | `backfire_motorbike.mp3` (Freesound 667592, Vorschau) | <https://cdn.freesound.org/previews/667/667592_2792951-hq.mp3> | CC0 1.0 |
| `tire-squeal.mp3` | `tire_squeal_bigsoundbank.mp3` (BigSoundBank 0500) | <https://bigsoundbank.com/UPLOAD/mp3/0500.mp3> | CC0 1.0 |
| `drift-squeal.mp3` | `drift_distant.mp3` (Freesound 752837, Vorschau) | <https://cdn.freesound.org/previews/752/752837_16236894-hq.mp3> | CC0 1.0 |
| `tire-peel.mp3` | `tire_peel_off.mp3` (Freesound 271337, Vorschau) | <https://cdn.freesound.org/previews/271/271337_2196252-hq.mp3> | CC0 1.0 |
| `road-loop.mp3` | `asphalt_highway.mp3` (Freesound 817389, Vorschau) | <https://cdn.freesound.org/previews/817/817389_14749645-hq.mp3> | CC0 1.0 |
| `wind-loop.mp3` | `wind_car_window.mp3` (Freesound 439242, Vorschau) | <https://cdn.freesound.org/previews/439/439242_6456158-hq.mp3> | CC0 1.0 |
| `city-loop.mp3` | `city_far_traffic.mp3` (Freesound 685790, Vorschau) | <https://cdn.freesound.org/previews/685/685790_1661766-hq.mp3> | CC0 1.0 |

Alle genannten Quellen stehen unter **CC0 1.0 (Public Domain)**.

## Nur zum Vergleich gehört, nicht eingebaut

- `rally_interior_ccby.mp3` (Freesound 193679, Vorschau): Rally-Motor innen, **CC BY 3.0 mit
  Namensnennung** (Urheber laut Freesound-Seite: der Uploader der Aufnahme 193679).
  Diese Datei liegt **nicht** im Spiel und wird nicht ausgeliefert.
- `car_on_road_peugeot107.wav` (BigSoundBank 1286, CC0 1.0): Innenraum-Referenz, nicht
  eingebaut.

## Bearbeitung

Alle Dateien wurden mit ffmpeg geschnitten: Schleifen aus ruhigen Abschnitten (3,0 bis
4,0 s, 40 ms Equal-Power an den Rändern, auf etwa -18 dBFS RMS normalisiert, Motor-Schleifen
mono), Knall-Schnipsel (0,8 s) und Schalt-Schnipsel (0,3 s). Die Zuordnung der Schnittpunkte
steht als Konstante `AUDIO_LOOP` in `src/vollgas/game/audio.ts`.
