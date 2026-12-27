# Baustein C: KI-Länder und Figuren (Europa-Krone v0.2)

Gehört zu Europa-Krone, siehe `docs/europa-plan.md`, Abschnitt „Baustein C“.

## Dateien

- `profiles.ts`: Schwierigkeitsstufen `leicht`, `normal`, `schwer`, `profi` (`DIFFICULTY_PRESETS`) und die feste Profilverteilung auf alle 35 Länder (`createCountryProfiles`, `createCountryProfile`, `strategyTendencies`).
- `figureLogic.ts`: reine Logik ohne Three.js. Liest aus der Karte zusammenhängende Gebiete, Städte, Grenz- und Innenpunkte (`buildTerritories`), legt Figuren an (`createCountryFigures`) und bewegt sie (`stepFigure`). Figuren bleiben auf eigenem Land, machen an Grenzen und Zielen Pause, folgen ihrer Leitfigur und bauen absichtlich kleine Fehler ein.
- `aiFigures.ts`: 3D-Darstellung als InstancedMeshes (Körper, Kopf, Arme, Beine, Kappe, Schatten = 8 Draw-Calls für alle Figuren). Volle Animation nur bis 28 Einheiten Abstand zum Spieler, ausgeblendet ab 130.
- `aiController.ts`: `createAiController()` → `EuropaModule` mit `id: 'ai-controller'`. Wird in `EuropaPage.tsx` als `modules: [createAiController()]` an `createEuropaEngine` übergeben. Die Engine reicht `scene` und `grid` im `EuropaModuleContext` durch.
- `aiController.test.ts`: Profile, Zielwahl, eigenes Land, Grenzen, Pausen, Controller-Lebenszyklus.

## Für Baustein D (Strategie)

- `controller.getProfiles()` liefert alle `AiCountryBehaviorProfile` (inkl. `aggression`, `caution`, `expansion`, `speed`, `figureCount`).
- `strategyTendencies(profile)` gibt `{ attack, defend, expand, pace }` von 0 bis 1.
- `controller.getFigures()` / `controller.getFiguresOf(country)` liefern `AiFigureState[]` für `MatchState.figures`.
- `territory.mainComponent`, Grenzpunkte und Städte je Land kommen aus `buildTerritories(grid)`.
