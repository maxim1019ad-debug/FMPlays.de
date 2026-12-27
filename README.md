# FMPlays.de

FMPlays.de ist ein Web-Portal (React/Vite) mit Accounts, Admin-Bereich und Einstellungen.
Dieses Repo enthält das Portal, den Dev-Server (`server.ts`) und die Vercel-API
(`api/index.ts` → `src/server/vercelApi.ts`).

## Stand V1.9

- Erstes neues Spiel: **Europa-Krone v0.2** unter `/europa` (Code in `src/europa/`, Plan in `docs/europa-plan.md`).
- KI-Länder und Figuren (Baustein C): Jedes der 35 Länder hat ein Profil von leicht bis profi und sichtbare Figuren, die auf eigenem Land unterwegs sind.
- Spieleliste auf der Startseite kommt aus `src/data/games.ts` und zeigt Europa-Krone mit Version v0.2.
- Login, Konto, Einstellungen, Admin-Bereich und PWA-Installation bleiben.
- Alte Spiele sind entfernt; Backup vor dem Neustart: Git-Tag `vor-neustart-27-12-2026` (Branch `backup-vor-neustart-27-12-2026`).

## Befehle

- `npm run dev` – Dev-Server
- `npm run build` – Typecheck + Vite-Build
- `npm test` – Tests (`node --import tsx --test "src/**/*.test.ts"`)
- `npx tsc --noEmit` – Typecheck

## Regeln

Siehe `AGENTS.md`.
