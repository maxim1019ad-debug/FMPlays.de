# Vollgas v1.24 – kurzer Handoff

Stand: 01.01.2027. Version v1.24 in `src/vollgas/shared/constants.ts`, `src/data/games.ts`,
`src/data/games.test.ts`, `CREDITS.md`, `CHAT_HANDOFF.md` und diesem Handoff.

## Was neu ist

- **Sterne und Ruf:** `totalStars` aus der besten Wertung je Auftrag. `sim/reputation.ts` liefert vier Stufen:
  Anfänger (0 ★), Kurvenjäger (8 ★), Passfahrer (24 ★), Vollgas-Legende (48 ★). Das Auftrags-Menü zeigt
  Name, Sterne und Fortschrittsleiste. Nur echte Sterne zählen, nichts aus Geld oder Challenges.
- **Autos per Sternen:** 12 ★ für Sturm 900, Pfeil GT, Brocken 4x4, Hochsitz S; 24 ★ für Marschall XL,
  Vulkan GT; 40 ★ für Blitz 1200. `buyVehicle(garage, money, id, stars = 0)` prüft erst Geld, dann Sterne
  (`not-enough-stars`, `missingStars`). Alte Garagen bleiben erhalten. Händler zeigt „Ab X Sternen – du hast Y“.
- **Tages-Challenge:** `sim/challenges.ts`, Speicher `fmplays_vollgas_challenge_v1` in localStorage. Pro Tag
  deterministisch eine aus vier Challenges: Passkurier unter 90 s (700 €), drei saubere Landungen (500 €),
  Rennen ohne Wandkontakt (650 €), Schanzensprung sauber (450 €). Bonusgeld, Serie steigt, reißt nach einem
  Tag Pause. Saubere Landungen kommen über `onCleanLanding` aus der Engine, Wandkorrekturen über
  `FinishPayload.wallCorrections`.
- **Bestenliste:** `hud/VollgasBestenliste.tsx`, alle 21 Aufträge mit Bestwert, Sternen und Bestplatz,
  sortierbar nach Sterne/Zeit/Punkte/Name, scrollbar, 390/360 px ohne Überlauf.

## Browser-Nachweise

Echter Dev-Server, Playwright, Tastatur-Injektion, kein DEV-Erfolgs-Hook. Testbasis: 35 ★ (ein gespeicherter
3★-Bestwert von Schanzensprung wurde für die Messung auf 2★ gesenkt, Garage unverändert) und Challenge-Serie
4 Tage (`lastDoneDate` 31.12.2026).

- Schanzensprung real gefahren: 60,6 m, 3 ★, 7,87 s → HUD 35 → 36 ★, +1.500 €.
- Challenge „Schanzensprung sauber“: Erledigt, +450 € Bonus (Geld 37.645 → 39.595 €), Serie 4 → 5 Tage,
  localStorage `{lastDoneDate:"2027-01-01",streak:5}`.
- Händler: Blitz 1200 „Ab 40 Sternen – du hast 36“, Kaufknopf deaktiviert. Sturm 900 mit 36 ★ für 22.000 €
  gekauft → Geld 17.595 €, Garage `[rally, keks, summ, pfeil, sturm]`.
- Bestenliste: 21 Zeilen; 390×844 `scrollWidth 390`, Liste 330/330, 0 Überläufe; 360×780 `scrollWidth 360`,
  Liste 300/300, 0 Überläufe. Auftrags-Menü 360×780 ebenfalls 360/360.

Screenshots in `docs/screenshots/`: `vollgas-v124-ruf-challenge.png`, `vollgas-v124-challenge-erfolg.png`,
`vollgas-v124-challenge-serie.png`, `vollgas-v124-handel-gesperrt.png`, `vollgas-v124-kauf.png`,
`vollgas-v124-bestenliste.png`, `vollgas-v124-handy-390.png`, `vollgas-v124-handy-360.png`,
`vollgas-v124-handy-menu.png`.

## Offen

- Passkurier unter 90 s, drei saubere Landungen, Rennen ohne Wandkontakt und das Reißen der Serie nach einem
  Tag Pause sind per Unit-Test abgedeckt, nicht im Browser (heute war Schanzensprung dran).
- Schauraum-Sternsperre ist eingebaut, im Browser aber über Autohaus-Liste und Detail geprüft.
- Handy nur per CDP emuliert, kein physisches Gerät. Software-WebGL im Preview.

## Checks

- `npx tsc --noEmit` grün
- `npx vitest run` 244/244 (25 Dateien)
- `npm test` 130/130
- `npm run build` grün (bekannte Chunk-Warnung >500 kB), `VollgasPage-Czy7dzsZ.js` 634,57 kB

## Live

Commit `e2b1e52` auf main. `https://fm-plays-de.vercel.app/vollgas` lädt `assets/main-uLDT2yEy.js` →
`assets/VollgasPage-Czy7dzsZ.js` (HTTP 200, 634.579 Bytes, v1.24 2×, v1.23 0×, `__vollgasDebug` 0×).
Browser live: Titel „Vollgas v1.24 – FMPlays“, HUD `v1.24`, Auftrags-Menü mit Ruf „Anfänger 0 ★“,
Challenge „Schanzensprung sauber“ und Bestenliste-Knopf, kein v1.23 im Seitentext.
