# CHAT-HANDOFF – FMPlays

## Runde: Europa-Krone v0.2 / Portal V1.9 (27.12.2026) – Baustein C (KI-Länder und Figuren)

- **Ziel:** KI-Länder und Figuren in `src/europa/ai/`, Einbau als `EuropaModule`, Version Europa-Krone v0.1 → v0.2, Portal V1.8 → V1.9.
- **Neu in `src/europa/ai/`:** `profiles.ts` (Stufen `leicht`, `normal`, `schwer`, `profi` + feste Verteilung auf 35 Länder), `figureLogic.ts` (Gebiete, Städte/Grenz-Wegpunkte, Bewegung, Gruppen, Pausen, Fehler), `aiFigures.ts` (InstancedMeshes, 8 Draw-Calls, Animation nur in der Nähe), `aiController.ts` (`createAiController()` als `EuropaModule`), `aiController.test.ts`, aktualisierte `README.md`.
- **Geändert:** `src/europa/shared/types.ts` (`EuropaModuleContext` additiv um `scene?` und `grid?` erweitert), `src/europa/game/engine.ts` (reicht `scene`/`grid` in den Modul-Kontext, ruft `mod.dispose()` beim Aufräumen), `src/europa/EuropaPage.tsx` (übergibt `modules: [createAiController()]`), Versionen in `shared/constants.ts` (v0.2), `src/data/games.ts`, `catalog.ts` (`CHANGELOG_V19`, `MAIN_GAME` V1.9), `GamesHub.tsx`, `App.tsx`, `portalLogic.ts`, `server.ts`, `src/server/vercelApi.ts`, `index.html`, `metadata.json`, `public/sw-fmplays.js` (Cache v6), `package.json`/`package-lock.json` 9.5.0, Tests `games.test.ts` und `portalLogic.test.ts`, `README.md`, `AGENTS.md`, `CHANGELOG.md`, `src/europa/README.md`.
- **Befehle:** `npx tsc --noEmit`, `npm test`, `npm run build`.
- **Nächster Schritt:** Welt-Feinschliff (Baustein A), danach Spieler/Kamera (B), HUD/Handy (E), Strategie (D), Multiplayer (F). Der Strategie-Modus nutzt `getProfiles()`, `strategyTendencies()`, `getFiguresOf(country)` und `buildTerritories(grid)`.
- **Offen:** Keine Markennamen im sichtbaren Text. Alte Multiplayer-/Shop-Reste im Backend sind noch da, werden vom Portal aber nicht angezeigt.
