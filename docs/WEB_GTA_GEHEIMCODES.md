# Web GTA – Geheimcodes

Diese Liste ist nur für Neugierige und Entwickler gedacht. Im Startmenü steht sie nicht.

## So funktioniert es

- Die Codes werden **im laufenden Spiel** mit der Tastatur getippt (kein Eingabefeld öffnen).
- Zwischen zwei Buchstaben dürfen höchstens **3 Sekunden** liegen.
- Groß/Klein ist egal (`geld` = `GELD`).
- Umlaute zählen wie Ersatzschreibweise: `Ä` = `AE`, `Ö` = `OE`, `Ü` = `UE`.
- In Pause, Menüs, Fotomodus und in Eingabefeldern lösen Codes **nicht** aus.
- Codes werden **nicht gespeichert**. Nur ihre Wirkung bleibt (Geld, Wetter, Uhrzeit usw.).
- Jeder Code bestätigt sich mit einem kurzen Ton und einem Toast `Geheimcode aktiv: …`.

## Liste

| Code | Wirkung |
| --- | --- |
| `GELD` | +1000 $ (Kasse und HUD werden aktualisiert) |
| `STERNE` | Fahndung sofort auf 0 (Hitze, Sterne, Verfolgung; korrekt über Events) |
| `REGEN` | Wetter auf Regen (sofort sichtbar, nasse Straßen) |
| `SONNE` | Wetter auf klar |
| `ZEIT` | Uhrzeit +6 Stunden |
| `REPARATUR` | Aktives Auto (oder Startauto) auf 100 % HP und Motor an, Nitro voll |
| `NITRO` | Nitro des aktuellen Autos (oder Startautos) auf 100 % |

Hinweis: Ein Panzermodell gibt es in Web GTA nicht. Deshalb ersetzt `REPARATUR` den früher
angedachten Code `PANZER`; `NITRO` deckt den zweiten Wunsch (Nitro voll) ab.

## Debug

`window.__webgta.cheats.list` liefert alle Code-Wörter, `window.__webgta.cheats.last()` den
zuletzt ausgelösten Code. Der Fotomodus ist unter `window.__webgta.photoMode`
(`enter()`, `exit()`, `isActive()`) erreichbar.
