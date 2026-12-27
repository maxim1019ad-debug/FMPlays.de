# Europa-Krone (Quellcode)

Spielseite unter `/europa`. Aufbau, Bausteine und Dateiregeln stehen in [`docs/europa-plan.md`](../../docs/europa-plan.md).

Kurz:

- `shared/` – Version, Werte und gemeinsame Types (nur additiv ändern).
- `world/` – Karte, Gelände, Himmel, Beschriftung (Baustein A).
- `player/`, `controls/` – Avatar, Bewegung, Kollision, Kamera, Eingabe (Baustein B, v0.6).
- `ai/` – KI-Länder und Figuren (Baustein C, fertig; v0.6 Besitzwechsel nach Eroberung).
- `strategy/` – Strategie-Modus mit Truppen, Bunkern, KI-Gegnern und Ziel (Baustein D, fertig).
- `multiplayer/` – Supabase-Räume, fremde Figuren, gemeinsamer Strategie-Modus (Baustein F, fertig v0.7).
- `hud/`, `EuropaPage.tsx` – HUD, Menü, Handy-Steuerung (Baustein E).
- `game/engine.ts` – Gerüst, verbindet alles.

Stand: v0.7.
