# Web GTA – Sicht-Nachkontrolle vor Auslieferung

**Stand:** 18.12.2026  
**Geprüfter Stand:** `main` nach `git pull --rebase` = `2e0921d` (enthält `9f6e4c2` Fix-Runde, `5992ea0` Stadt/Minimap, `2915add`/`2e0921d` Doku).  
**Build:** `npm run build` → exit 0 (beide Typechecks + Vite-Build). `npm test` wurde nicht erneut ausgeführt, da `src/webgta/` unverändert blieb (296 Tests laut Aufgabe grün).  
**Umgebung:** Produktions-Build (`vite preview`, eigener Port 3013) im Cloud-Browser (Chromium, Software-Renderer) über die signierte Vorschau-Domain `pv-…freebuff.site/web-gta.html`. **Bilder wurden nicht blockiert** (65/65 Assets geladen, `assetsFailed: []`).  
**Geändert:** nur dieses Dokument und `e2e/screenshots/nk-*.png`. Keine Code-Fixes, `src/webgta/` nicht angefasst.

## Ergebnis nach Prüfpunkten

### 1. Gebäude, Dächer, Antennen, Werbetafeln, Krane – OK (eine kleine Code-Auffälligkeit)

- **Hoch (Tag):** Alle geprüften Gebäude stehen auf dem Boden (Boulevard, Innenstadt, Nordtor). Keine halb versunkenen Wände. Dachaufbauten, Antennen, Dachkränen und Werbetafeln sitzen auf den Dächern. Stadtbild wirkt stimmig. Screenshots `nk-high-tag.png`, `nk-high-tag`-Überblick `nk-overview-tag.png`.
- **Riesenrad Strand:** Steht auf dem Sand/Promenade, Speichen/Gondeln hängen am Rad, keine losen Teile. Screenshot `nk-strand-riesenrad.png`.
- **Hafenkräne:** Drei Portal-Kräne stehen am Kai, Ausleger zeigt über das Wasser, Container hängt an den Seilen. Kein sichtbarer Schwebezustand. Screenshot `nk-hafen.png`.
- **Klein (nicht blockierend, keine Korrektur):** `src/webgta/world/buildings.ts`, `addLandmarks` (ca. Z. 969) ruft `addHarborCrane(b, lm.x, lm.z, lm.yaw)` auf. Der 4. Parameter ist aber `baseY`, nicht der Gierwinkel. Dadurch steht `crane-kai-mitte` (yaw −0,12) ca. 0,28 m und `crane-kai-west` (yaw 0,08) ca. 0,08 m tiefer als der Kai (0,16 m); `crane-eisenkai` (yaw 0,16) passt. In `nk-hafen.png` optisch unauffällig, da die Beine im Kai enden.

### 2. NEON-BAY-Schild an der Einfahrt – OK

- Schild komplett mit dunkler Rückwand und Neonrahmen (pink/cyan), Text „NEON BAY“ gut lesbar, an Stahlportal befestigt an der Nordeinfahrt `(0, −572)`.
- Bei Tag klar lesbar; bei Nacht leuchtet es, ist aber nicht überstrahlt (Rand und Schrift bleiben getrennt).
- Screenshots `nk-neon-bay-schild-tag.png`, `nk-neon-bay-schild-nacht.png`.

### 3. Low-Preset und High-Preset – OK

- **Low Innenstadt:** 9 Chunks = 3×3 inkl. Diagonalen (`4,5 4,4 5,5 5,4 3,5 3,4 4,6 5,6 3,6`), `radiusChunks: 1`, 205 Draw Calls, 126.395 Dreiecke, 194 Meshes. Die Innenstadt ist eine volle, zusammenhängende Stadt (Hochhäuser, Läden, Bäume, Autos, Laternen, Straßen), keine leere grüne Fläche. Screenshot `nk-low-innenstadt.png`.
- **High:** 21 Chunks, 318–338 Draw Calls, 275.053–282.209 Dreiecke, 424 Meshes, 112 Texturen. Stadtbild stimmig (Tag und Nacht). Screenshots `nk-high-tag.png`, `nk-high-nacht.png`.
- **Nebenbefund (nicht Teil der Sichtprüfung):** Am Nordtor `(0, −523)` lud High 18 Chunks mit ca. 695k Dreiecken (Tag) bzw. 1,01 Mio. (Nacht, 403 Calls), im Startbereich 21 Chunks mit ca. 281k. Auf dem Software-Renderer nicht als FPS bewertbar; auf echter Hardware nicht geprüft.

### 4. Lichtinseln, Laternenkegel, Regen – OK

- **Nacht (High und Low):** Laternenkegel und Lichtinseln sind sichtbar, aber dezent (begrenzte helle Flächen an Laternen und Schaufenstern). Keine großen weißen Kleckse. Dachfenster/Neon leuchten, ohne auszubrennen. Screenshot `nk-high-nacht.png`, `nk-neon-bay-schild-nacht.png`.
- **Regen (Low, Nacht):** `weather.kind: rain`, `rain: 1`, `wetness: 1`, `cloudiness: 0.96`. Regenstreifen sind erkennbar, die Szene bleibt klar und nicht ausgewaschen. Screenshot `nk-low-nacht-regen.png`.
- Hinweis: Die Lichtinseln geben der Fahrbahn bei Nacht einen kräftigen türkisen Ton; hell, aber kein weißer Klecks (Geschmackssache, kein Fehler).

### 5. Startmenü 1024×640 – OK

- Panel `758×426` sichtbar, `scrollHeight = clientHeight = 426`, `scrollWidth = clientWidth = 758`, Seite `1024×640` ohne Scrollen. „Spielen“-Knopf vollständig im Bild (`x=149, y=187, 359×40`). Screenshot `nk-start-1024x640.png`.

### 6. Minimap – OK

- Neues Stadtbild ist sichtbar: Wasser, Sandstrand, Park-/Grünflächen, Straßen/Boardwalk, Blockstruktur, Distriktname (z. B. „Eisenkai“), farbige Marker, Spielerpfeil und Nordpfeil „N“.
- **390×844:** Minimap `164×164` bei `x=10, y=670`, vollständig im Viewport, nicht abgeschnitten. Screenshot `nk-minimap-390x844.png`.
- **844×390:** Minimap `164×164` bei `x=10, y=216`, vollständig im Viewport, nicht abgeschnitten. Screenshot `nk-minimap-844x390.png`.
- Strandansicht mit Wasser/Sand/Boardwalk in der Minimap: `nk-minimap-strand-844x390.png`.

### 7. Konsole, Netzwerk, kurze Spielbarkeit – OK

- **Frischer Reload mit allen Assets:** Laden in 18,2 s, 65/65 Assets, **0 Konsolenfehler, 0 Page-Errors, 0 HTTP-Fehler ≥ 400, 0 fehlgeschlagene Requests**.
- **Spielbarkeit (1024×640, echtes Tastatur-Event):**
  - Starten über „Spielen“ → `isPlaying: true`.
  - Laufen (W 2,5 s): 1,24 m bewegt.
  - `F` am Startauto: eingestiegen in `kestrel240_0` (Kestrel 240).
  - Fahren (W 3 s): 18,9 km/h, Auto bewegt (Software-Renderer mit niedriger Bildrate).
  - `ESC`: Pause öffnet (`isPlaying: false`, Pausenmenü sichtbar); „Weiter“ setzt fort (`isPlaying: true`, Menü zu).
  - Keine Fehler während des Ablaufs.

## Grenzen der Prüfung

- Cloud-Browser lief auf Software-Renderer (niedrige FPS); FPS-Zahlen sind keine Aussage über echte Hardware.
- Die Minimap-Prüfung in 390×844 und 844×390 lief im Desktop-Kontext (keine Touch-Knöpfe); Touch-Steuerung und Handy-Startmenü wurden in dieser Runde nicht neu geprüft.
- High-Preset am Nordtor mit erhöhter Dreieckszahl (siehe Punkt 3) wurde nicht auf echter Hardware gemessen.

## Fazit

**Auslieferbar: Ja.** Die gemeldeten Blocker/Hoch-Fehler (Gebäude im Boden, schwebende Teile, fehlende Schild-Rückwand, Low nur 5 Chunks, grelle Lichtkleckse, überstrahltes Schild, ausgewaschener Regen, scrollendes Startmenü) sind auf `main` (`2e0921d`) im Produktions-Build nicht mehr sichtbar. Die Minimap ist auf den Handy-Größen vollständig sichtbar, Konsole und Netzwerk sind sauber, die Kern-Spielbarkeit funktioniert. Offen ist nur die optisch unauffällige `baseY`/`yaw`-Vertauschung beim Hafenkran (Punkt 1, Klein) – kein Auslieferungsblocker.

## Screenshots

| Datei | Inhalt |
|---|---|
| `e2e/screenshots/nk-start-1024x640.png` | Startmenü 1024×640 ohne Scrollen |
| `e2e/screenshots/nk-high-tag.png` | High, Tag, Startbereich |
| `e2e/screenshots/nk-high-nacht.png` | High, Nacht, Lichtinseln |
| `e2e/screenshots/nk-overview-tag.png` | High, Tag, Überblick Innenstadt/Dächer |
| `e2e/screenshots/nk-low-innenstadt.png` | Low, Tag, Innenstadt (9 Chunks) |
| `e2e/screenshots/nk-low-nacht-regen.png` | Low, Nacht, Regen |
| `e2e/screenshots/nk-neon-bay-schild-tag.png` | NEON-BAY-Schild, Tag |
| `e2e/screenshots/nk-neon-bay-schild-nacht.png` | NEON-BAY-Schild, Nacht |
| `e2e/screenshots/nk-strand-riesenrad.png` | Strand mit Riesenrad |
| `e2e/screenshots/nk-hafen.png` | Hafen mit Kränen |
| `e2e/screenshots/nk-minimap-390x844.png` | Minimap 390×844 |
| `e2e/screenshots/nk-minimap-844x390.png` | Minimap 844×390 |
| `e2e/screenshots/nk-minimap-strand-844x390.png` | Minimap am Strand 844×390 |
