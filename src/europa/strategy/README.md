# Baustein D: Strategie-Modus (Europa-Krone v0.5)

Gehört zu Europa-Krone, siehe `docs/europa-plan.md`, Abschnitt „Baustein D“.

## Dateien

- `bunkers.ts`: Bunkertabelle je Land (`BUNKER_TABLE`) mit Stufe und Schutz, leicht änderbar an einer Stelle. Schweiz Stufe 5 / 60 %, Schweden, Finnland, Norwegen, Österreich und Albanien viel Schutz, große flache Länder wenig.
- `strategyState.ts`: reine Spielregeln ohne Three.js/DOM. Nachbarländer aus dem Raster (`buildAdjacency`), Startaufstellung (`createInitialStrategyState`), Kampf (`resolveCombat`, `orderMove` inklusive Bunker-Truppen), Ein- und Ausbunkern (`storeInBunker`, `takeFromBunker`), Sammeln (`gatherTroops`), KI-Entscheidungen (`runAiDecision`) mit Profilen und `strategyTendencies` aus `src/europa/ai/profiles.ts`, Zeit/Verstärkung/Ende (`tickStrategy`, `updateStatus`) und Führungsanzeige (`findLeader`).
- `strategyMode.ts`: `createStrategyModule()` als `EuropaModule` mit `id: 'strategy'`. Baut die Kartenebene von oben (Besitzfarben, Grenzen, Auswahlrahmen, Truppen-Badges), steuert die Kamera (Ziehen, Mausrad, zwei Finger, +/−) und wählt Länder per Tippen aus. Gibt einen `StrategySnapshot` an das HUD.
- `strategyHud.tsx`: React-Overlay für den Strategie-Modus (Ziel, Zeit, Führender, Länderinfo, Sammeln, Truppen schicken/angreifen, Sieg/Niederlage, Nochmal).
- `strategyState.test.ts`: Unit-Tests für Nachbarn, Kampf, Eroberung, Sammeln, KI-Verhalten (leicht selten, profi aggressiv, Vorpreschen), Verstärkung, Zeitlimit, Sieg/Niederlage und Führung.

## Bedienung

- Umschalten: Knopf „Karte“ oben rechts oder Taste `K`.
- Eigenes Land (gold) antippen, dann ein Nachbarland antippen.
- Bunker: jedes Land hat eine Stufe und Schutz in Prozent. „In Bunker“ steckt die Hälfte der normalen Truppen hinein, „Aus Bunker“ holt alle zurück. Bunker-Truppen greifen nicht mit an, verteidigen aber nach den normalen Truppen mit Schutzbonus (jede Bunker-Truppe zählt 1 + Schutz).
- „Truppen hier sammeln“ zieht die Hälfte aus eigenen Nachbarländern ab.
- Menge mit −/+ wählen und „Angreifen“ (Feindland) oder „Verschieben“ (eigenes Land) drücken.
- Ziel: 10 Länder in 3 Minuten erobern. Bei 0 Ländern oder Zeitablauf ohne Ziel: Niederlage.

## Einbau

`EuropaPage.tsx` legt `createStrategyModule()` neben `createAiController()` an und übergibt beide an `createEuropaEngine`. Die Engine liefert `viewCamera` und `canvas` im `EuropaModuleContext` und schaltet mit `setMode('walk' | 'strategy')` um. `world/` und `ai/` wurden nicht umgebaut.
