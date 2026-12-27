# CHAT-HANDOFF – FMPlays

## Runde: Europa-Krone v0.4 / Portal V2.1 (27.12.2026) – Baustein D (Strategie-Modus)

- **Ziel:** Strategie-Modus in `src/europa/strategy/` bauen, Version Europa-Krone v0.3 → v0.4, Portal V2.0 → V2.1.
- **Neu:** `strategy/strategyState.ts` (Regeln, Kampf, Sammeln, KI mit `strategyTendencies`, Zeit/Sieg/Niederlage), `strategy/strategyMode.ts` (EuropaModule, Karte von oben, Auswahl, Kamera/Pinch/Zoom, Truppen-Badges, Besitzfarben, Grenzen), `strategy/strategyHud.tsx` (Overlay), `strategy/strategyState.test.ts`, `strategy/README.md`.
- **Verdrahtung:** `game/engine.ts` (`setMode`/`getMode`, Strategie-Kamera, `viewCamera`/`canvas` im Modul-Kontext, Nebel aus), `shared/types.ts` (additiv `viewCamera`, `canvas`), `hud/GameHud.tsx` (Knopf „Karte/Laufen“ + Taste K), `hud/GameMenu.tsx` (Texte), `EuropaPage.tsx` (Modul, Umschalten, Strategie-HUD, Joystick nur beim Laufen).
- **Nicht umgebaut:** `world/`, `ai/` (nur gelesen und importiert).
- **Version:** `constants.ts` v0.4, `games.ts` v0.4, `catalog.ts` (`CHANGELOG_V21`, `MAIN_GAME` V2.1), `GamesHub.tsx`, `App.tsx`, `portalLogic.ts` (V2.1), `server.ts`, `src/server/vercelApi.ts`, `index.html`, `metadata.json`, Tests `games.test.ts`/`portalLogic.test.ts`, `CHANGELOG.md`.
- **Befehle:** `npx tsc --noEmit`, `npm test` (86 grün), `npm run build`.
- **Browser-Check:** Desktop 1280×720 und Handy 360×640. Umschalten per Knopf und Taste K, Länder antippen, Angriff und Eroberung, Sammeln, KI greift Spieler an („Österreich erobert dein Deutschland“), Niederlage-Fenster nach Zeitablauf, Zoom +/− und Ziehen. Keine App-Fehler in der Konsole (nur Manifest-403/HMR-WebSocket des Vorschau-Servers).
- **Screenshots:** `evidence/europa-v04-walk-desktop.png`, `europa-v04-strategy-desktop.png`, `europa-v04-strategy-selected-desktop.png`, `europa-v04-strategy-target-desktop.png`, `europa-v04-strategy-conquered-desktop.png`, `europa-v04-strategy-zoomed-desktop.png`, `europa-v04-walk-360.png`, `europa-v04-strategy-360.png`, `europa-v04-strategy-target-360.png`, `europa-v04-strategy-sent-360.png`, `europa-v04-strategy-zoomed-360.png`, `europa-v04-defeat-360.png`.
- **Offen:** Sieg-Pfad im Browser nicht bis zum Ende durchgespielt (nur per Unit-Test geprüft); KI-Figuren bleiben auf ihren ursprünglichen Ländern, auch wenn der Besitz wechselt (ohne Umbau von `ai/`). Nächster Baustein: Multiplayer (F).
