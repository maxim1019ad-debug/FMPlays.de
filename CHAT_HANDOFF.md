# CHAT-HANDOFF – FMPlays

## Runde: Neustart V1.7 (27.12.2026)

- **Ziel:** Alle Spiele komplett löschen, Startseite/Portal behalten, Spieleliste leer zeigen („Neue Spiele kommen bald“), Version V1.6 → V1.7, direkt auf main.
- **Backup:** Git-Tag `vor-neustart-27-12-2026` und Branch `backup-vor-neustart-27-12-2026` (auf origin), Stand Commit `1b82a6e` (V1.6).
- **Gelöscht:** `src/europa`, `src/webgta`, `src/game`, `src/assets`, `src/downloads`, Spiele-Komponenten (SubwayLobby, SubwayRunnerGame, SkinsLocker, SilvesterHub, AdventCalendarModal, MapBuilder, FriendsModal, MultiplayerModal), `europa.html`, `web-gta.html`, `downloads.html`, `subway-download.html`, alle `.glb`/`.bundle` im Root, `public/assets`, `public/downloads`, `public/images`, `public/models`, `sw-europa.js`, `manifest-europa.webmanifest`, `src/server/europaKi.ts`, `src/server/webgtaTurn.ts`, `supabase/`, `desktop/`, `scripts/`, `e2e/`, `docs/`, alte tsconfig/vite-Download-Configs, `vitest.config.ts`.
- **Behalten / angepasst:** Startseite (`App.tsx`, `GamesHub.tsx` neu auf leere Spieleliste), `TopNav` (Menü nur noch Spiele/Einstellungen/Admin), Login (`AuthModal`), `PortalSettings`, `AdminDashboardModal`, PWA + Service Worker (`sw-fmplays.js`, Cache `fmplays-app-v4`), Backend (`server.ts`, `src/server/*`, Konto-/Profil-API) unverändert bis auf entfernte Spiel-Routen (`/api/ki`, TURN, `/webgta`, `/europa`, `/downloads`).
- **Version:** V1.7 in `src/utils/portalLogic.ts`, `catalog.ts`, `AdminDashboardModal`, `index.html`, `metadata.json`, `server.ts`, `vercelApi.ts`, `package.json`/`package-lock.json` `9.3.0`.
- **Befehle:** `npx tsc --noEmit`, `npm test`, `npm run build`.
- **Offen:** Keine rechtlichen Seiten (Impressum/Datenschutz) im Projekt vorhanden; Multiplayer-/Shop-/Advent-Reste im Backend und in `portalLogic.ts`/`catalog.ts`/`maps.ts` sind noch da (werden vom Portal nicht mehr angezeigt).
