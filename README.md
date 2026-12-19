# FMPlays.de

FMPlays.de ist ein Web-Portal mit kleinen Browser-Spielen, Accounts, Admin-Bereich und
Multiplayer. Dieses Repo enthält das Portal (React/Vite), den Dev-Server (`server.ts`), die
Vercel-API (`api/index.ts` → `src/server/vercelApi.ts`) und die Spiele.

## Web GTA

**Web GTA** ist ein eigenständiges Open-World-Browserspiel im GTA-Stil auf **`/webgta`**
(`web-gta.html`, Code unter `src/webgta/`). Es läuft komplett im Browser (Three.js/WebGL2,
Web Audio, LocalStorage) – ohne Backend und ohne zusätzliche Serverless Function.

- **Spielseite:** `/webgta` (lokal über `server.ts` oder Vite)
- **Vorab-Zugang:** Standardmäßig ist `/webgta` nur für Admins (`role === 'admin'`) spielbar;
  alle anderen sehen eine Sperrseite mit Login-Knopf, Three.js und Assets werden nicht geladen.
  Für alle öffnen: Umgebungsvariable `NEXT_PUBLIC_WEBGTA_ADMIN_ONLY=false` setzen und neu
  deployen (Build-Zeit, auf Vercel unter Settings → Environment Variables).
- **Stadt:** Neon Bay mit vier Distrikten (Neon Heights, Palmenhain, Eisenkai, Lagunenbucht)
- **Features:** Tag/Nacht und Wetter, realistische Grafik, Autos mit Physik, Spieler zu Fuß mit
  Waffen und Zielhilfe, Verkehr, Polizei/Fahndung, 5 Missionen, 3 Läden, Taxi-Job „Nachtfahrt“,
  25 Kiezpakete, 12 Erfolge, Radio mit 3 Sendern, Touch-Steuerung mit analogem Joystick,
  Fotomodus (F10 oder Kamera-Knopf im HUD), 7 Geheimcodes, Grafik-Presets (Low/Medium/High mit
  Auto-Erkennung), Speichern im Browser.
- **Fotomodus und Geheimcodes:** Der Fotomodus pausiert das Spiel und orbitet kollisionssicher um
  Spieler oder Auto (PC: Maus ziehen/Rad, ESC/F10 beendet; Touch: 1 Finger drehen, 2 Finger
  zoomen, „Beenden“). Geheimcodes wie `GELD`, `STERNE`, `REGEN`, `SONNE`, `ZEIT`, `REPARATUR`,
  `NITRO` werden im laufenden Spiel getippt; Liste und Regeln in
  [docs/WEB_GTA_GEHEIMCODES.md](docs/WEB_GTA_GEHEIMCODES.md).
- **Steuerung (PC):** WASD laufen/lenken, Shift Sprint/Nitro, Leertaste Sprung/Handbremse,
  C/Strg ducken, Maus Kamera, E Interaktion/Mission/Laden, F ein-/aussteigen, Q/1–4 Waffe,
  Links-/Rechtsklick schießen/zielen, R nachladen bzw. Radiosender, H Hilfe bzw. Hupe,
  M Radio stumm, F10 Fotomodus, ESC/P Pause.
- **Steuerung (Handy):** Joystick links (analog), Buttons rechts (Gas, Bremse, Handbremse,
  Nitro/Sprint, Sprung, EIN/AUS, Waffe, Feuer, Nachladen, Zielen), im Auto zusätzlich HUPE und
  RADIO, oben links Pause, „?“ und der Kamera-Knopf für den Fotomodus.
- **Doku:**
  - [Spielanleitung](docs/WEB_GTA_SPIELANLEITUNG.md)
  - [Features und offene Grenzen](docs/WEB_GTA_FEATURES.md)
  - [Geheimcodes](docs/WEB_GTA_GEHEIMCODES.md)
  - [Architektur](docs/WEB_GTA_ARCHITECTURE.md)
  - [Performance](docs/WEB_GTA_PERFORMANCE.md)
  - [Testbericht 1](docs/WEB_GTA_TESTBERICHT.md)
  - [Testbericht 2](docs/WEB_GTA_TESTBERICHT_2.md)
  - [Release-Check](docs/WEB_GTA_RELEASE_CHECK.md)
  - [Projektbericht](docs/WEB_GTA_PROJEKTBERICHT.md)
  - [E2E-Tests](e2e/README.md)

## Entwicklung

```bash
npm ci                 # Abhängigkeiten aus dem Lockfile installieren
npm run dev            # Dev-Server (server.ts, Port 3000 bzw. PORT)
npm run build          # tsc --noEmit + Web-GTA-Typecheck + vite build
npm test               # Node-Test-Runner (src/**/*.test.ts), aktuell 296 Tests grün
npm run typecheck:webgta   # strenger Typecheck nur für src/webgta
```

Voraussetzungen: Node.js (Version aus der Umgebung), npm. Für die E2E-Tests siehe
`e2e/README.md` (Playwright wird nicht in `package.json` gespeichert).

## Struktur (Auszug)

- `src/webgta/` – Web GTA (eigener Vite-Entry `web-gta.html`)
- `src/components/`, `src/game/`, `src/data/` – Portal, Subway Runner, Map-Builder
- `src/server/` – API-Logik, Datenbank, Vercel-Router
- `server.ts` – lokaler Dev-/Prod-Server (Express + WebSocket für lokale Räume)
- `api/index.ts` – einzige Vercel-Serverless-Function
- `docs/` – Architektur, Performance, Test- und Projektberichte
- `e2e/` – Playwright-Skripte, Screenshots, Ergebnisse

## Regeln für dieses Repo

- Vercel Hobby: nur **eine** Serverless Function (`api/index.ts`), keine zusätzlichen Functions
  oder WebSockets in Produktion.
- Bestehende Features (Login, Neon-DB, Profile, Admin, V1.4, Web GTA) nicht kaputt machen.
- Web GTA hat keinen eigenen Server; Spielstand und Einstellungen liegen im LocalStorage
  (`nebelhafen.save.v1`, `webgta.settings.v1`; der alte Wetter-Schlüssel `webgta.weather.v1` wird
  beim Laden einmalig übernommen und entfernt).
