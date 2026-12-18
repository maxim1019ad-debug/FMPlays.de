# FMPlays.de

FMPlays.de ist ein Web-Portal mit kleinen Browser-Spielen, Accounts, Admin-Bereich und
Multiplayer. Dieses Repo enthält das Portal (React/Vite), den Dev-Server (`server.ts`), die
Vercel-API (`api/index.ts` → `src/server/vercelApi.ts`) und die Spiele.

## Web GTA

**Web GTA** ist ein eigenständiges Open-World-Browserspiel im GTA-Stil auf **`/webgta`**
(`web-gta.html`, Code unter `src/webgta/`). Es läuft komplett im Browser (Three.js/WebGL2,
Web Audio, LocalStorage) – ohne Backend und ohne zusätzliche Serverless Function.

- **Spielseite:** `/webgta` (lokal über `server.ts` oder Vite)
- **Stadt:** Neon Bay mit vier Distrikten (Neon Heights, Palmenhain, Eisenkai, Lagunenbucht)
- **Features:** Tag/Nacht und Wetter, realistische Grafik, Autos mit Physik, Spieler zu Fuß mit
  Waffen und Zielhilfe, Verkehr, Polizei/Fahndung, 5 Missionen, 3 Läden, Taxi-Job „Nachtfahrt“,
  25 Kiezpakete, 12 Erfolge, Radio mit 3 Sendern, Touch-Steuerung mit analogem Joystick,
  Grafik-Presets (Low/Medium/High mit Auto-Erkennung), Speichern im Browser.
- **Steuerung (PC):** WASD laufen/lenken, Shift Sprint/Nitro, Leertaste Sprung/Handbremse,
  C/Strg ducken, Maus Kamera, E Interaktion/Mission/Laden, F ein-/aussteigen, Q/1–4 Waffe,
  Links-/Rechtsklick schießen/zielen, R nachladen bzw. Radiosender, H Hilfe bzw. Hupe,
  M Radio stumm, ESC/P Pause.
- **Steuerung (Handy):** Joystick links (analog), Buttons rechts (Gas, Bremse, Handbremse,
  Nitro/Sprint, Sprung, EIN/AUS, Waffe, Feuer, Nachladen, Zielen), im Auto zusätzlich HUPE und
  RADIO, oben links Pause und „?“.
- **Doku:**
  - [Spielanleitung](docs/WEB_GTA_SPIELANLEITUNG.md)
  - [Features und offene Grenzen](docs/WEB_GTA_FEATURES.md)
  - [Architektur](docs/WEB_GTA_ARCHITECTURE.md)
  - [Performance](docs/WEB_GTA_PERFORMANCE.md)
  - [Testbericht](docs/WEB_GTA_TESTBERICHT.md)
  - [Projektbericht](docs/WEB_GTA_PROJEKTBERICHT.md)
  - [E2E-Tests](e2e/README.md)

## Entwicklung

```bash
npm ci                 # Abhängigkeiten aus dem Lockfile installieren
npm run dev            # Dev-Server (server.ts, Port 3000 bzw. PORT)
npm run build          # tsc --noEmit + Web-GTA-Typecheck + vite build
npm test               # Node-Test-Runner (src/**/*.test.ts)
npm run typecheck:webgta   # strenger Typecheck nur für src/webgta
```

Voraussetzungen: Node.js (Version aus der Umgebung), npm. Für die E2E-Tests siehe
`e2e/README.md` (Playwright wird nicht in `package.json` gespeichert).

## Struktur (Auszug)

- `src/webgta/` – Web GTA (eigener Vite-Entry `web-gta.html`)
- `src/components/`, `src/game/`, `src/data/` – Portal, Subway Runner, GTA FM
- `src/server/` – API-Logik, Datenbank, Vercel-Router
- `server.ts` – lokaler Dev-/Prod-Server (Express + WebSocket für lokale Räume)
- `api/index.ts` – einzige Vercel-Serverless-Function
- `docs/` – Architektur, Performance, Test- und Projektberichte
- `e2e/` – Playwright-Skripte, Screenshots, Ergebnisse

## Regeln für dieses Repo

- Vercel Hobby: nur **eine** Serverless Function (`api/index.ts`), keine zusätzlichen Functions
  oder WebSockets in Produktion.
- Bestehende Features (Login, Neon-DB, Profile, Admin, V1.4, GTA FM) nicht kaputt machen.
- Web GTA hat keinen eigenen Server; Spielstand und Einstellungen liegen im LocalStorage
  (`nebelhafen.save.v1`, `webgta.settings.v1`, `webgta.weather.v1`).
