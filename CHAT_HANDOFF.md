# CHAT-HANDOFF – FMPlays

## Runde: Europa-Krone v0.5 / Portal V2.2 (27.12.2026) – Bunker und Schutz

- **Ziel:** Baustein D erweitert: Bunker und Schutz in `src/europa/strategy/`, Version Europa-Krone v0.4 → v0.5, Portal V2.1 → V2.2.
- **Neu:** `strategy/bunkers.ts` (Bunkertabelle je Land mit Stufe und Schutz, Schweiz Stufe 5 / 60 %). `strategyState.ts`: `resolveCombat` mit optionalen Bunker-Truppen und Schutz, `storeInBunker`/`takeFromBunker`, KI bunkert nach `strategyTendencies` (vorsichtige rein, aggressive raus) und rechnet Bunkertruppen in Angriffe ein. `strategyMode.ts`: Bunker-Symbol mit Stufe und Bunker-Truppen silbern am Land, Snapshot mit Bunkerwerten, Modul-Methoden `storeInBunker`/`takeFromBunker`. `strategyHud.tsx`: Zeile „Bunker: Stufe · Schutz %“, Knöpfe „In Bunker“/„Aus Bunker“ (min. 44 px), Panel scrollbar, Bunker-Truppen silbern.
- **Verdrahtung:** `shared/types.ts` (additiv `bunkerTroops?`), `shared/constants.ts` (v0.5), Version in `games.ts`, `catalog.ts` (`CHANGELOG_V22`, `MAIN_GAME` V2.2), `GamesHub.tsx`, `App.tsx`, `portalLogic.ts`, `server.ts`, `src/server/vercelApi.ts`, `index.html`, `metadata.json`, Tests `games.test.ts`/`portalLogic.test.ts`, `CHANGELOG.md`, `README`.
- **Nicht umgebaut:** `world/`, `ai/` (nur gelesen und importiert).
- **Befehle:** `npx tsc --noEmit`, `npm test` (92 grün), `npm run build`.
- **Browser-Check:** Desktop 1024×659 und Handy 360×640. Land auswählen, „In Bunker“ (14 → 7 normal + 7 Bunker, silbern am Badge), „Aus Bunker“ (zurück auf 16), Schweiz als Ziel zeigt „Bunker: 5 · Schutz 60 %“, Angriff mit 18 Truppen erobert die Schweiz (16 übrig), KI greift an („Niederlande erobert dein Deutschland“). Am Handy alle Knöpfe mind. 44 px, Panel innerhalb 360 px, kein seitlicher Überlauf. Konsole nur Manifest-403/401 des Vorschau-Servers.
- **Screenshots:** `evidence/europa-v05-menu-desktop.png`, `europa-v05-strategy-desktop.png`, `europa-v05-selected-desktop.png`, `europa-v05-bunker-in-desktop.png`, `europa-v05-target-desktop.png`, `europa-v05-conquered-desktop.png`, `europa-v05-strategy-360.png`.
- **Offen:** Schweiz im Browser nur mit wenigen normalen Truppen angegriffen (Bunker-Truppen der Schweiz waren leer); Kampf mit gefülltem Bunker und KI-Bunkern ist per Unit-Test geprüft. KI-Städte/Figuren unverändert. Nächster Baustein: Multiplayer (F).
