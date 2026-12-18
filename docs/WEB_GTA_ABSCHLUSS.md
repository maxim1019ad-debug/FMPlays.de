# Web GTA – Abschlussbericht

Stand: 18. Dezember 2026 · Für Max · Nur was im Repo und in den Dokus steht.

## Was ist Web GTA?

Web GTA ist ein kostenloses Open-World-Spiel im Browser. Es heißt **Neon Bay** und läuft auf
[fmplays.de/webgta](https://fmplays.de/webgta) (Datei `web-gta.html`, Code in `src/webgta/`).
Du brauchst keinen Download und keinen Account. Es läuft auf PC und Handy.

Die Stadt hat vier Viertel: **Neon Heights**, **Palmenhain**, **Eisenkai** und **Lagunenbucht**.
Es gibt Tag und Nacht (20 Minuten pro Tag) und manchmal Regen.

## Was kann man machen?

- **5 Missionen:** Küstenjagd, Schmutzige Fracht, Nachtkurier, Schattenfahrt, Heisse Ware.
  Start an gelben Markern mit **E**.
- **3 Läden:** Schrauberei Kalle (Werkstatt), Eisen & Oel (Waffenladen), Kuestenwurst (Imbiss).
- **Taxi-Job „Nachtfahrt“:** am Taxistand Neon Heights, 7 Ziele, 60–90 Sekunden Zeit.
- **25 Kiezpakete:** in der ganzen Stadt versteckt, je 25 $, alle zusammen +500 $.
- **12 Erfolge** und eine Statistik im Pausenmenü.
- **Polizei und Fahndung:** 5 Sterne, Hitze 0–100, Verhaftung mit Geldstrafe, Abkühlung nach
  6 Sekunden ohne Sicht.
- **Radio mit 3 Sendern:** Neonwelle 98.6 (Synthwave), Hafenloft 87.9 (Lo-Fi),
  Stahl & Strom 104.5 (Rock).
- **Wetter und Tag/Nacht:** klar, bewölkt, Regen mit nassen Straßen.
- **Fotomodus (F10):** Kamera um Spieler oder Auto drehen und zoomen, das Spiel pausiert.
- **Geheimcodes:** `GELD`, `STERNE`, `REGEN`, `SONNE`, `ZEIT`, `REPARATUR`, `NITRO`.
- **Touch-Steuerung:** analoger Joystick links (360° zu Fuß, Lenkung + Gas/Bremse im Auto),
  Knöpfe rechts, dazu HUPE und RADIO im Auto.
- **Grafik-Presets Low / Medium / High** mit Auto-Erkennung, manuell umschaltbar und gespeichert.

## Steuerung (kurz)

**PC zu Fuß:** WASD laufen, Shift sprinten, Leertaste springen, C/Strg ducken, Maus Kamera,
E reden/Mission/Laden, F ein-/aussteigen, Q oder 1–4 Waffe, linke Maus schießen, rechte Maus
zielen, R nachladen, H Hilfe, F10 Fotomodus, ESC/P Pause.

**PC im Auto:** W/S Gas/Bremse, A/D lenken, Leertaste Handbremse, Shift/N Nitro, H Hupe,
R Radio-Sender, M Radio stumm, F aussteigen.

**Handy:** Joystick links, Wischen für die Kamera, Knöpfe rechts (Gas, Bremse, Handbremse,
Nitro/Sprint, Sprung, EIN/AUS, Waffe, Feuer, Nachladen, Zielen), im Auto HUPE und RADIO,
oben links Pause, „?“ und der Kamera-Knopf.

## Wichtigste Fixes der letzten Runde

- **wallBox-Höhenfehler:** Gebäude, Schilder, Dachaufbauten und Krane stehen wieder auf dem
  Boden (`9f6e4c2`).
- **Low lädt 3×3 Chunks** (inklusive Diagonalen) statt 5, die Low-Stadt ist komplett (`9f6e4c2`).
- **Neue Stadt und neue Minimap:** mehr Details in allen vier Vierteln, vorgerendertes
  Stadtbild mit dynamischen Markern, Auto-Symbol, Fahndungsring und Nordpfeil (`5992ea0`).
- **Fahndungs-Hitze, Missions-Fehlliste, Pausen-UI und Radio-Overlay** sauber behandelt
  (`c301842`).
- **ESC im Laden** schließt nur das Laden-Panel, nicht zusätzlich die Pause (`7c65156`).
- **Missions-Hinweis** ist am Handy antippbar (`7c65156`).
- **Statistik:** Distanz und Spielzeit werden live erfasst und gespeichert (`7c65156`).
- **Radio-Overlay** ist in Menüs ausgeblendet (`7c65156`).
- **Touch-Taps** und Touch-Erkennung repariert (`af69e73`).
- **Kamera-Optionen** im Start- und Pausenmenü: Kamera-Empfindlichkeit und Kamera im Auto
  (`6f59f9b`).

## Aktuelle Zahlen (Stand 18.12.2026, `main` @ `2915add`)

- `npx tsc -p tsconfig.webgta.json --noEmit` → grün (Exit 0).
- `npm run build` → grün (Exit 0, Vite).
- `npm test` → **296 Tests, 296 bestanden, 0 fehlgeschlagen**.
- `public/assets/webgta/` → **53 MB** (54.242.199 Bytes).
- `dist/` → **103 MB** (106.796.713 Bytes).
- **Dreiecke / Draw Calls** (aus `docs/WEB_GTA_PERFORMANCE.md`, Runde 3, Innenstadt,
  Software-Renderer):
  - High: steady **434 Draw Calls / 404.618 Dreiecke** (mit Schatten 534 / 707.491).
  - Low: **212 Draw Calls / 140.426 Dreiecke**.
  - Ziele ~320 (High) / ~110 (Low) Draw Calls sind noch nicht erreicht.
  - Browser-Check in der Architektur-Doku: 450 Calls / 822.095 Dreiecke (High mit
    Post-Processing).
- Hinweis: Der ältere Release-Check nennt noch 261 Tests, 112,9 MiB `dist/` und 62,8 MB
  Assets. Die Zahlen oben sind der aktuelle Stand.

## Ehrliche offene Punkte

- **Echte Handy-FPS wurden nicht gemessen.** Alle Messungen liefen im Software-Renderer der
  VM (ca. 1–3 fps). Die Ziele High/Medium 60 FPS und Low 30 FPS sind auf echter Hardware
  noch zu bestätigen.
- **Kein echtes Handy getestet.** Handy-Layout und Touch wurden nur emuliert im Browser
  geprüft.
- **Keine große Karte im Pausenmenü.** Die Minimap unten links ist die einzige Karte.
- **Testberichte 3 und Smoketest fehlen auf `main`.** `docs/WEB_GTA_TESTBERICHT_3.md`,
  `docs/WEB_GTA_SMOKETEST.md` und `docs/WEB_GTA_NACHKONTROLLE.md` liegen (Stand jetzt) nicht
  auf `origin/main`. Der letzte vollständige Browser-Bericht auf `main` ist
  `docs/WEB_GTA_TESTBERICHT_2.md` (Stand `5417ddd`).
- Draw-Call-Ziele in der Innenstadt nicht erreicht (siehe oben).
- Antialiasing wird beim Start festgelegt; Low → High zur Laufzeit schaltet MSAA nicht nach.
  Texturgröße wird beim Preset-Wechsel nicht neu geladen.
- Audio und Vibration sind im Headless-Browser nicht prüfbar.
- `e2e/results/` ist nicht in `.gitignore`.

## Doku-Links

- [Spielanleitung](WEB_GTA_SPIELANLEITUNG.md)
- [Features](WEB_GTA_FEATURES.md)
- [Architektur](WEB_GTA_ARCHITECTURE.md)
- [Projektbericht](WEB_GTA_PROJEKTBERICHT.md)
- [Release-Check](WEB_GTA_RELEASE_CHECK.md)
- [Performance](WEB_GTA_PERFORMANCE.md)
- [Geheimcodes](WEB_GTA_GEHEIMCODES.md)
- [Testbericht 1](WEB_GTA_TESTBERICHT.md)
- [Testbericht 2](WEB_GTA_TESTBERICHT_2.md)
- [README](../README.md)

## Startseite und Meta-Tags (nur geprüft, nicht geändert)

- `src/components/GamesHub.tsx`: Banner `data-testid="webgta-banner"` mit Link
  `href="/webgta"`, Knopf `data-testid="webgta-play-btn"` mit Text **„Jetzt spielen“** und Bild
  `/images/webgta-card.jpg`.
- `web-gta.html`: `lang="de"`, Titel „Web GTA – Neon Bay | FMPlays.de“, Description, Canonical
  `https://fmplays.de/webgta`, Open Graph (`og:type`, `og:site_name`, `og:locale`, `og:url`,
  `og:title`, `og:description`, `og:image`, `og:image:width/height/alt`), Twitter Card.

## Fazit

**Auslieferbar: Ja.** Typecheck, Build und alle 296 Tests sind grün. Es gibt keine bekannten
Blocker. Offen bleiben die ehrlichen Punkte oben, vor allem echte Handy-FPS und ein echter
Handy-Test.
