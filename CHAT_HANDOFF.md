# CHAT-HANDOFF – FMPlays

## Runde: Europa-Krone v0.3 / Portal V2.0 (27.12.2026) – Baustein E (HUD, Menü, Handy)

- **Ziel:** HUD und Handy in `src/europa/hud/` und `src/europa/EuropaPage.tsx` fertig machen, Version Europa-Krone v0.2 → v0.3, Portal V1.9 → V2.0.
- **Geändert:** `hud/GameHud.tsx` (Kopfzeile mit Land/Stadt, Version, Vollbild- und Menü-Knopf, Desktop-Hinweis blendet nach 6 s aus), `hud/GameMenu.tsx` (Start- und Pausenmenü getrennt, neuer Text zu KI-Ländern + Ziel Strategie/Multiplayer, Vollbild-Knopf), `hud/TouchControls.tsx` (Safe-Areas links/rechts/unten), `EuropaPage.tsx` (Pausenmodus, Vollbild über die Seite, HUD nur bei geschlossenem Menü).
- **Nur für die Version angefasst:** `src/europa/shared/constants.ts` (v0.3), `src/data/games.ts`, `src/data/catalog.ts` (`CHANGELOG_V20`, `MAIN_GAME` V2.0), `src/components/GamesHub.tsx`, `src/App.tsx`, `src/utils/portalLogic.ts` (`PORTAL_VERSION` V2.0), `server.ts`, `src/server/vercelApi.ts`, `index.html`, `metadata.json`, Tests `games.test.ts` und `portalLogic.test.ts`.
- **Nicht angefasst:** `world/`, `ai/`, `player/`, `controls/`, `strategy/`, `shared/types.ts`.
- **Befehle:** `npx tsc --noEmit`, `npm test` (64 grün), `npm run build`.
- **Browser-Check:** Desktop 1024 px, Handy 360×640 px (Touch emuliert). Kein seitlicher Überlauf, Knöpfe ≥ 44 px, HUD und Menü überdecken sich nicht, Joystick bewegt den Spieler, Vollbild an/aus funktioniert auf beiden Größen. Build- und Konsolenfehler nur die 403-Meldung zum Manifest im Vite-Dev-Server.
- **Screenshots:** `evidence/europa-v03-start-desktop.png`, `europa-v03-hud-desktop.png`, `europa-v03-fullscreen.png`, `europa-v03-start-360.png`, `europa-v03-hud-360.png`, `europa-v03-pause-360.png`, `europa-v03-fullscreen-360.png`.
- **Offen:** Kein iPhone-Safari-Test (dort gibt es kein Seiten-Vollbild, der Knopf wird dann ausgeblendet). Nächste Bausteine: Welt-Feinschliff (A), Spieler/Kamera (B), Strategie (D), Multiplayer (F).
