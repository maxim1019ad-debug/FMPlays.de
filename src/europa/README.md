# Europa-Krone (Quellcode)

Spielseite unter `/europa`. Aufbau, Bausteine und Dateiregeln stehen in [`docs/europa-plan.md`](../../docs/europa-plan.md).

Kurz:

- `shared/` – Version, Werte und gemeinsame Types (nur additiv ändern).
- `world/` – Karte, Gelände, Himmel, Beschriftung (Baustein A).
- `player/`, `controls/` – Avatar, Kamera, Eingabe (Baustein B).
- `ai/`, `strategy/`, `multiplayer/` – nächste Bausteine, noch leer.
- `hud/`, `EuropaPage.tsx` – HUD, Menü, Handy-Steuerung (Baustein E).
- `game/engine.ts` – Gerüst, verbindet alles.

Stand: v0.1.
