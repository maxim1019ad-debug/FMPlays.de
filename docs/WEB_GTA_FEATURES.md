# Web GTA – Was ist drin?

Stand: 18. Dezember 2026 · Spielseite: `/webgta` (Datei `web-gta.html`)

## Spielwelt

- **Neon Bay** mit vier Distrikten: Neon Heights, Palmenhain, Eisenkai, Lagunenbucht.
- 160-m-Chunks mit Streaming, Straßennetz, Ringautobahn, Ampeln, Gehwegen, Promenade, Hafenpier,
  Strand, Stunt-Rampen.
- Gebäude, Läden, Palmen, Laternen, Bänke, Hydranten, Mülltonnen, Schilder, Graffiti, Plakate.
- Zerstörbare Props (z. B. Laternen umfahren).
- Tag-/Nacht-Zyklus (20 Minuten pro Tag) mit Sonnenuntergang, Nachtlichtern, Fenster-Glow, Sternen.
- Wetter: klar, bewölkt, Regen mit nassen Straßen und Automatik.
- HDRI-Umgebung, Schatten, Bloom, Nebel, Regen-Partikel, VFX-Pools.

## Fahrzeuge

- Fiktive Fahrzeuge (u. a. Kestrel 240 als Startauto, City Cab 90, Vipera RS, Terra Hauler,
  Neon Van, Polizeiautos) mit CC0-Modellen und prozeduralen Rigs.
- Arcade-Fahrphysik: Gas, Bremse, Rückwärts, Lenkung, Handbremse, Drift, Nitro, Schaden,
  Zerstörung.
- Ein- und Aussteigen mit F, NPC-Autos kavern (F), Lackfarbe übernehmen.
- Fahrkamera mit Kollisionsschutz, dynamischem FOV und sanfter Ausrichtung.
- Motor-, Reifen- und Crash-Sound, Rauch, Funken, Skids, Explosionen.

## Spieler, Kampf und Kamera

- Steuerung zu Fuß: Laufen, Sprint mit Ausdauer, Sprung, Ducken.
- Third-Person-Kamera mit Maus/Pointer-Lock, Wischgeste am Handy, Kollisionsschutz.
- Waffen: Fäuste, Kestrel 9 (Pistole), Vesper MK-2 (SMG), Bellwether 12 (Schrotflinte).
- Zielen, Schießen, Nachladen, Munitions-Pickups, Trefferfeedback.
- **Zielhilfe** (sanft, Touch stärker als Maus, kein Vollauto-Aim), im Pausenmenü an/aus.

## Verkehr und Polizei

- NPC-Autos auf dem Spurgraph mit Ampeln, Abstand und Ausweichen; Fußgänger mit Panikreaktion.
- Verkehrsdichte je Grafik-Preset, gebündelte InstancedMeshes.
- Fahndung mit 5 Sternen (Hitze 0..100), Polizeiautos, Beamte zu Fuß, Absperrungen, Sirene.
- Abkühlung nach 6 s ohne Sicht; Verhaftung mit Geldstrafe und halber Munitionsreserve;
  Ausscheiden mit Respawn ohne Geldstrafe.

## Missionen (5)

| Mission | Art | Start | Belohnung |
| --- | --- | --- | --- |
| Küstenjagd | Rennen gegen 4 Gegner, 8 Checkpoints | Parkplatz Lagunenbucht | 800 / 650 / 500 $ (Platz 1–3) |
| Schmutzige Fracht | Flucht mit 3 Sternen zum Tarnort | Hafenkai Eisenkai | 650 $ |
| Nachtkurier | Lieferung mit Paketzustand | Kurierstand Neon Heights | 300–500 $ |
| Schattenfahrt | Verfolgung eines Vans | Amselgasse Neon Heights | 700 $ |
| Heisse Ware | Autoklau mit 2 Sternen Fahndung | Parkbucht Hafenkai Eisenkai | 750 $ |

- Start per E an gelben Markern, automatischer Fahrzeug-Spawn, HUD mit Timer und Checkpoints.
- Fehlschlag mit Grund, Schnell-Neustart per E, Belohnung und Fortschritt im Save.

## Läden (Geld ausgeben)

- **Schrauberei Kalle** (Eisenkai): Reparatur 50–150 $, Umlackieren 100 $ (unter 50 Hitze −1 Stern).
- **Eisen & Oel** (Palmenhain): Munition 20/35/40 $, Vesper MK-2 350 $, Bellwether 12 600 $.
- **Kuestenwurst** (Lagunenbucht): Hotdog 15 $ (Leben auf 100 %).
- Marker in 3D und auf der Minimap, Nähe-Hinweis, touch-taugliches Panel.

## Nebenjobs und Sammeln

- **Taxi „Nachtfahrt“** am Taxistand Neon Heights mit City Cab 90: 7 Ziele, 60–90 s, Grundgeld +
  Zeitbonus + Trinkgeld + Bonus für unfallfreie Fahrt.
- **25 Kiezpakete** in allen Distrikten: je 25 $, alle zusammen +500 $, auf der Minimap in der Nähe
  sichtbar.

## Erfolge und Statistik

- **12 Erfolge** mit Toast beim Freischalten und Liste im Pausenmenü.
- Statistik im Pausenmenü: Missionen, Pakete, Taxifahrten, Geld, Sterne, Distanz, Spielzeit.

## HUD, Menüs, Touch, Save

- HUD: Leben, Rüstung, Geld, Waffe/Munition, Fahndungssterne, Fahrzeugtempo/Gang/Nitro,
  Missionsanzeige, Tutorial, Toasts, Pause- und „?“-Hilfe-Button.
- Minimap mit Straßen, Distrikten, POIs, Missionsmarkern, Läden, Taxi-Ziel und Paketen.
- Startmenü: Spielen, Weiter, Grafik, Lautstärke, Touch-Steuerung, Zielhilfe, Steuerungs-Hilfe.
- Pausenmenü: Weiter, Neustart (mit Bestätigung), Einstellungen (inkl. Lenk-Empfindlichkeit
  Niedrig/Normal/Hoch, Joystick Analog/Digital, Vibration An/Aus), Statistik, Erfolge, Hilfe.
- Touch-Steuerung: analoger Joystick links (360° zu Fuß, Lenkung + Gas/Bremse im Auto), Buttons
  rechts (Gas, Bremse, Handbremse, Nitro/Sprint, Sprung, EIN/AUS, Waffe, Feuer, Nachladen, Zielen),
  im Auto zusätzlich HUPE und RADIO, oben links Pause und „?“.
- Speichern in LocalStorage (`nebelhafen.save.v1`, inkl. Wetter), Autosave alle 30 s, „Weiter“ im Startmenü.
- Vibrationsfeedback bei starkem Crash, Verhaftung und Missionserfolg (nur auf Geräten mit
  `navigator.vibrate`, Standard an auf Touch, aus auf Desktop).

## Audio

- Komplett per Web Audio erzeugt: Motor, Reifen, Hupe, Sirene, Schüsse, Explosionen, UI, Ambience.
- Radio mit 3 Sendern: Neonwelle 98.6 (Synthwave), Hafenloft 87.9 (Lo-Fi), Stahl & Strom 104.5
  (Rock). R schaltet weiter, M schaltet stumm; leise in Autonähe hörbar; Menü-Musik.

## Grafik-Presets und Performance

- Low / Medium / High mit Auto-Erkennung, manuell umschaltbar, gespeichert.
- Dynamische Auflösung, Schatten-Drossel, LODs, Instancing, Textur- und Decal-Atlas,
  Chunk-Batching, Partikel-Pools.
- F9 zeigt ein Performance-Overlay (nur Debug).

## Website und Betrieb

- Eigene Route `/webgta` mit eigenem Bundle, SEO-Metadaten, Open Graph, Ladeanzeige.
- Banner auf der FMPlays-Startseite, Vorschaubild, robots.txt/sitemap.xml.
- Vercel: eine Serverless Function (`api/index.ts`), Rewrites und Cache-Header; kein Backend für
  das Spiel selbst.

## Offen / bekannte Grenzen

- **Echte Handy-FPS nicht gemessen**: Alle Messungen liefen im Software-Renderer der VM. Echte
  Geräte-FPS (Ziel: High/Medium 60, Low 30) stehen noch aus.
- **Vibration, Scheibenwischer und NPC-Bremslichter sind bewusst einfach gehalten**: Vibration nur
  auf Geräten mit `navigator.vibrate`; Scheibenwischer nur zwei Arme am aktiven Auto; NPC-Bremslichter
  als zusätzliches Emissive-Overlay im Instancing. Das orange „Glow-Band“ im Nachtbild der Innenstadt
  ist der beabsichtigte Neon-Werbestreifen über der Ladenfront im Sign-Atlas/Bloom, kein Fehler.
- **Geld ausgeben** geht über die drei Läden (Reparatur, Lack, Munition, Waffen, Hotdog); weitere
  Ausgaben (Immobilien, Kleidung, Tuning-Teile) gibt es nicht.
- **Draw-Call-Ziele** in der Innenstadt (High ~320 / Low ~110) sind noch nicht erreicht.
- **Antialiasing** wird beim Start festgelegt; Low → High zur Laufzeit schaltet MSAA nicht nach.
- **Texturgröße** wird beim Preset-Wechsel zur Laufzeit nicht neu geladen.
- **Audio-Hörbarkeit** ist im Headless-Browser nicht prüfbar; echte Handys wurden nur emuliert
  getestet.
- **Browser-Testbericht** (`docs/WEB_GTA_TESTBERICHT.md`) ist älter als die letzten Runden; ein
  vollständiger neuer Browser-Durchlauf auf dem aktuellen Stand steht aus. Zwei parallele Chats
  ergänzen aktuell Tests, Screenshots und einen zweiten Testbericht.
