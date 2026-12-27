# FMPlays.de

FMPlays.de ist ein Web-Portal (React/Vite) mit Accounts, Admin-Bereich und Einstellungen.
Dieses Repo enthält das Portal, den Dev-Server (`server.ts`) und die Vercel-API
(`api/index.ts` → `src/server/vercelApi.ts`).

## Stand V1.7 (Neustart)

- Alte Spiele, Downloads und Spiel-Links sind komplett entfernt.
- Die Startseite zeigt eine leere Spieleliste mit „Neue Spiele kommen bald“.
- Login, Konto, Einstellungen, Admin-Bereich und PWA-Installation bleiben.
- Backup vor dem Neustart: Git-Tag `vor-neustart-27-12-2026` (Branch `backup-vor-neustart-27-12-2026`).

## Befehle

- `npm run dev` – Dev-Server
- `npm run build` – Typecheck + Vite-Build
- `npm test` – Tests (`node --import tsx --test "src/**/*.test.ts"`)
- `npx tsc --noEmit` – Typecheck

## Regeln

Siehe `AGENTS.md`.
