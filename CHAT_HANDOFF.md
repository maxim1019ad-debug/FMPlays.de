# CHAT-HANDOFF – FMPlays

## Runde: Europa-Krone v0.1 / Portal V1.8 (27.12.2026)

- **Ziel:** Europa-Krone neu von null bauen, zuerst Plan (`docs/europa-plan.md`) und lauffähiges Grundgerüst v0.1 auf `/europa`, Portal-Version V1.7 → V1.8, Eintrag in der Spieleliste.
- **Neu:** `src/europa/` mit `shared/` (Types, Werte), `world/` (Raster, Länder, Städte, Gelände, Himmel, Beschriftung), `player/` (Bewegung, Kamera, Avatar), `controls/` (Tastatur, Maus/Touch-Ziehen, Eingabe-Zustand), `hud/` (HUD, Menü, Joystick), `game/engine.ts`, `EuropaPage.tsx`. Leere Baustein-Ordner `ai/`, `strategy/`, `multiplayer/` mit README.
- **Geändert:** `src/main.tsx` (Pfad `/europa` lädt die Spielseite nach), `src/data/games.ts` (Eintrag Europa-Krone v0.1, Feld `version`), `src/components/GamesHub.tsx` (Spieleliste mit Karte), `src/data/catalog.ts` (`CHANGELOG_V18`, `MAIN_GAME` V1.8), `src/utils/portalLogic.ts` (`PORTAL_VERSION` V1.8), `src/App.tsx` (Fußzeile), `index.html`, `metadata.json`, `package.json`/`package-lock.json` 9.4.0, `server.ts` und `src/server/vercelApi.ts` (Versionsstrings), `public/sw-fmplays.js` (Cache v5), Tests in `src/data/games.test.ts`, `src/utils/portalLogic.test.ts`, neue Tests unter `src/europa/**`.
- **Befehle:** `npx tsc --noEmit`, `npm test`, `npm run build`.
- **Nächster Schritt:** Baustein C (KI-Länder und Figuren) in `src/europa/ai/`, danach Welt-Feinschliff, Spieler/Kamera, HUD/Handy, Strategie, Multiplayer. Jeder Chat erhöht die Spielversion um +0,1 und das Portal um +0,1.
- **Offen:** Keine Markennamen im sichtbaren Text. Alte Multiplayer-/Shop-Reste im Backend sind noch da, werden vom Portal aber nicht angezeigt.
