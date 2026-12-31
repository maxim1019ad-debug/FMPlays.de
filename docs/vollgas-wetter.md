# Vollgas v0.8: Nacht, Licht und Regen

Reine Logik in `src/vollgas/sim/weather.ts` (getestet in `weather.test.ts`), Stimmungswerte in
`src/vollgas/game/assets.ts`, Regen in `src/vollgas/game/rain.ts`, Licht und Himmel in
`src/vollgas/game/world.ts`, Scheinwerfer in `src/vollgas/game/vehicleVisual.ts`.

## Stimmung und dynamische Tageszeit

Vier Stimmungen, im Menü und im HUD-Panel „Garage“ wählbar:

| Stimmung | Himmel | Scheinwerfer | Laternen/Fenster | Fahrbahn |
| --- | --- | --- | --- | --- |
| Tag | HDRI | aus | aus | trocken, Grip 1,0 |
| Abend | HDRI | an | an | trocken, Grip 1,0 |
| Nacht | dunkelblau mit Sternen, Mondlicht | an | an | trocken, Grip 1,0 |
| Regen | dunkel, grau-blau, enger Nebel, kein Stern | an | an | nass, Grip 0,85 |

„Dynamisch“ lässt die Tageszeit im Spiel langsam durchlaufen: ein Umlauf
Tag -> Abend -> Nacht -> Tag dauert 12 Minuten (`DYNAMIC_CYCLE_SECONDS = 720`), von Tag bis
Nacht vergehen 6 Minuten. Die Phase 0..1 teilt sich in Tag (0 bis 0,35), Abend (0,35 bis 0,5)
und Nacht (0,5 bis 1). Der Wechsel ändert Himmel, Licht, Laternen, Scheinwerfer und Verkehrslicht
weiter. Im Pausenmenü steht die Zeit. Eine feste Stimmung wählen schaltet „Dynamisch“ aus.
Regen bleibt bei „Dynamisch“ Regen.

## Nacht-Beleuchtung

- Straßenlaternen: leuchtende Lampenköpfe, Lichtkegel am Boden und weiche Kegel-Silhouetten
  (`world.ts`, Werte in `MOODS.night`/`MOODS.rain`).
- Fenster: der Wand-Shader (`worldKit.ts`) zündet je Fensterzelle zufällig warme oder seltene
  kühle Lichter, sobald `nightAmount` 1 ist (Abend, Nacht, Regen).
- Himmel: bei Nacht dunkelblaues Farbfeld mit 520 Sternen (`starField`), schwaches kühles
  Mondlicht als Sonnenersatz, niedrigere Umgebungsreflexion.
- Ampeln und Schilder leuchten (Emissionswerte und Bloom), Schaufenster sind an.
- Händler-Hof und Schauraum: Lampen, Lichtkegel und PointLights aus `dealer.ts` bleiben an;
  nachts wirken sie durch die dunkle Umgebung stärker.

## Scheinwerfer

Jedes Fahrzeug hat ein echtes SpotLight als Abblendlicht mit Lichtkegel auf der Straße, dazu
einen weichen Lichtfleck und helle Leuchtflächen vorn (`vehicleVisual.ts`). Rücklichter sind rot
und werden beim Bremsen 3,4 statt 0,4 hell. Das Motorrad hat eine einzelne Frontleuchte.
Scheinwerfer sind bei Abend, Nacht und Regen an, am Tag aus (`headlightsOn`).

## Regen

- Tropfen: ein `LineSegments`-System (`rain.ts`) mit 1150 Tropfen am PC und 420 am Handy,
  fällt um den Spieler und setzt oben neu auf. Kein neuer Download.
- Nasse Fahrbahn: Asphalt dunkler und glatter (Roughness 0,16 statt 0,52, Clearcoat 1,0,
  stärkere Umgebungsreflexion), Pfützen voller und spiegelnder, Gehweg dunkler und feuchter.
- Gischt: hinter den Reifen steigen feine Blau-Weiß-Spritzer auf (`emitParticles`).
- Kamera: leichter Schleier und ein paar Tropfen auf der Linse als HUD-Overlay
  (`vollgas-rain-overlay`).
- Geräusch: Regenrauschen aus gefiltertem WebAudio-Rauschen (kein Download), nassere Reifen
  (Road-Pegel mal 1,3). Ab und zu ein Blitz: Himmel, Laternenumfeld und Hemisphere-Licht hellen
  kurz auf, das HUD blendet weiß ein, danach folgt Donner (tiefes gefiltertes Rauschen).
- Blitze kommen nur bei Regen, mit 6 bis 14 Sekunden Abstand.

## Fahrverhalten bei Nässe

`StepOptions.wet = true` multipliziert die Haftung mit `WET_GRIP = 0,85` (`physics.ts`).
Damit sinkt die Bremskraft, der Bremsweg wird länger und die Querhaftung kleiner, sodass der
Wagen leichter ausbricht. Trocken bleibt alles wie vorher (Faktor 1,0). Gemessen im Test:
Bremsweg aus 30 m/s nass über 15 % länger, mehr Quergeschwindigkeit in der Kurve.

## Verkehr und Fußgänger

- Verkehrsautos bekommen bei Nacht und Regen helle Front- und rote Rücklichter
  (`trafficVisual.setNight`), Ampeln bleiben farbig und leuchten durch den Bloom stärker.
- Fußgänger: sichtbarer Anteil 1,0 am Tag, 0,7 am Abend, 0,35 in der Nacht, 0,45 bei Regen
  (`pedestrianVisual.setDensity`).
- Laternen und Fenster richten sich nach der Stimmung wie oben.

## Speichern

Der Schlüssel `fmplays_vollgas_v1` enthält weiter Fahrzeug und Ton, neu `mood` (vier Werte) und
`dynamic` (bool). Alte Speicherstände ohne `dynamic` starten mit `dynamic: false`; unbekannte
Werte fallen auf Abend zurück. Stimmung und Regen bleiben so nach dem Neuladen erhalten.

## Performance

Pixeldeckel bleibt bei 2 (Handy-Schonung). Regen ist ein einziger Draw-Call mit weniger Tropfen
am Handy. Schatten bleiben bei einer 1024er-Karte, Laternen und Scheinwerfer werfen keine
Schatten. Neue Effekte sind InstancedMeshes, ein Points-Feld (Sterne) und HUD-Overlays.
