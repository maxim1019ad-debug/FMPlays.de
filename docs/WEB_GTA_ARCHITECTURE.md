# Web GTA – Architektur & Datenfluss

Eigenständiges Open-World-Browsergame im GTA-Stil auf **`/webgta`** (Datei `web-gta.html`).
100 % client-side, kein Backend, keine zusätzlichen Serverless Functions.
Das bestehende FMPlays-Portal (Startseite, Subway Runner, Auth, Admin, GTA FM v1.7) bleibt unverändert.

## Entscheidung: eigene Seite statt Ersetzen

| Option | Ergebnis |
| --- | --- |
| GTA FM v1.7 ersetzen | Verworfen – laufendes Admin-Feature mit Bestenliste, Verkehr, Kurierfahrt ginge verloren. |
| Neues Spiel in `App.tsx` einhängen | Verworfen – der Portal-Bundle (React, Auth, Subway) würde mitgeladen. |
| **Eigene Multi-Page-Route `/webgta`** | **Gewählt** – eigener Vite-Entry (`web-gta.html` + `src/webgta/main.ts`), eigener schlanker Bundle, Vercel-Rewrite `/webgta` → `/web-gta.html` vor dem SPA-Catch-all. |

`vite.config.ts` baut beide Seiten (`index.html` und `web-gta.html`) nach `dist/`.
`vercel.json` hat zwei neue Rewrites (`/webgta`, `/webgta/`), die API- und Catch-all-Regeln bleiben gleich.
Es gibt weiterhin nur **eine** Serverless Function (`api/index.ts`).

## Ordnerstruktur (Zielbild aller Phasen)

```
web-gta.html                       Einstiegspunkt /webgta (Canvas + HUD-Overlay + Ladefehler)
tsconfig.webgta.json               Strict-Mode-Typecheck nur für src/webgta
docs/WEB_GTA_ARCHITECTURE.md       Diese Datei (Architektur & Datenfluss)
src/webgta/
  main.ts                          Bootstrap: Renderer, Loop, Showcase, HUD-Verdrahtung
  styles.css                       Komplettes HUD-/Overlay-CSS (kein UI-Framework)
  core/                            Phase 2
    EventBus.ts                    Typisierte Pub/Sub-Brücke (on/once/off/emit)
    events.ts                      WebGtaEvents – zentrale Event-Verträge
    GameLoop.ts                    Fixed-Timestep (1/60 s) + Delta-Clamping + Zeitlupe
    InputManager.ts                Tastatur, Maus, Pointer-Lock, Rad → Action-Map
    AudioEngine.ts                 Web Audio: Motor, Reifen, Sirene, Schüsse, UI, Ambience
  gfx/                             Phase 2
    noise.ts                       Deterministisches Rauschen (PRNG, Value-Noise, FBM)
    dayCycle.ts                    Reine Funktion Uhrzeit → Licht, Nebel, Himmel, Nachtfaktor
    GraphicsPresets.ts             Low / Medium / High + Geräteerkennung
    ProceduralTextures.ts          Canvas-PBR-Generator (Asphalt, Gehweg, Fassade, Gras, Neon)
    SkyDome.ts                     Prozeduraler Sky-Shader (Verlauf, Sonne, Mond, Wolken, Sterne)
    PostProcessing.ts              EffectComposer + UnrealBloomPass + OutputPass
    GameRenderer.ts                WebGL2-Renderer, Licht, Schatten, Nebel, Preset-Umschaltung
  demo/                            Phase 2 (nur Engine-Vorschau, wird ab Phase 3 von der Welt ersetzt)
    ShowcaseScene.ts               Beispielblock mit PBR-Materialien, Laternen, Neon
    ShowcaseControls.ts            Orbit-Kamera (Maus/Touch), Zoom
  world/                           Phase 3: Chunk-Stadt, Distrikte, Straßen, Ampfen, Props, Kollision
  player/                          Phase 3: On-Foot-Controller, Rig, Third-Person-Kamera
  vehicles/                        Phase 4: Arcade-Sim, Fahrzeug-Rigs, Drift, Schaden, Explosion
  ai/                              Phase 4: Waypoint-Graph, Verkehr, Fußgänger, Staggered Updates
  combat/                          Phase 5: Waffen, Ballistik, Schaden, Pickups
  wanted/                          Phase 5: Fahndung 0–5, Polizei-KI, Busted/Wasted
  missions/                        Phase 5: datengetriebene Missionen (JSON), Checkpoint-Marker
  vfx/                             Phase 3–5: Object-Pool-Partikel (Rauch, Funken, Skids, Regen)
  ui/                              Phase 5: HUD, Minimap (Canvas), Waffenrad, Menüs
  save/                            Phase 5: LocalStorage (Geld, Waffen, Garage, Missionen, Settings)
  data/                            Phase 3–5: missions.json, Stadt- und Fahrzeugdaten
```

## Schichten & Datenfluss

```
           ┌──────────────────────────── Eingabe ────────────────────────────┐
           │  InputManager (Keyboard, Maus, Pointer-Lock, Rad, Touch-UI)    │
           └───────────────┬─────────────────────────────────────────────────┘
                           │ Action-Zustände (isDown / wasPressed / Maus-Delta)
                           ▼
   ┌─────────────────── GameLoop (rAF) ───────────────────┐
   │  feste Schritte 1/60 s        variable Render-Schritte │
   └───────┬───────────────────────────────┬───────────────┘
           │ fixedUpdate(dt)               │ update(dt, alpha) / render()
           ▼                               ▼
 ┌───────────────────┐          ┌──────────────────────────────┐
 │ Simulation        │          │ Darstellung                  │
 │ Player, Vehicles, │          │ GameRenderer + PostProcessor │
 │ AI, Combat,       │          │ SkyDome, Partikel-Pools      │
 │ Wanted, Missions  │          │ (liest nur Weltzustand)      │
 └─────────┬─────────┘          └──────────────▲───────────────┘
           │ Events                            │ Zustand pro Frame
           ▼                                   │
 ┌───────────────────┐     Abos      ┌────────┴──────────────┐
 │ EventBus          │──────────────▶│ HUD, Minimap, Audio,  │
 │ (typisiert)       │◀──────────────│ Save (LocalStorage)   │
 └───────────────────┘   Befehle     └───────────────────────┘
```

### Regeln

1. **Simulation ist deterministisch pro Fixed-Step.** Kein Rendering-Code in `fixedUpdate`.
2. **EventBus transportiert nur Fakten** (`onVehicleEnter`, `onWantedChange`, `onMissionUpdate`,
   `onWeaponFire`, `onDamage`, `onTimeChange` …). Direkte Kopplung zwischen Systemen läuft über
   schmale Interfaces, nicht über den Bus.
3. **Audio & HUD hören zu**, sie schreiben nie in die Simulation zurück (Ausnahme: explizite
   UI-Befehle wie „Mission starten“).
4. **Object Pools** für alles Kurzlebige (Kugeln, Partikel, Funken, Skids, Hülsen, Verkehr).
5. **Presets** steuern Pixelverhältnis, Schatten, Bloom, Nebel, Sichtweite, Verkehrsdichte und
   Texturgröße. Low schaltet Schatten/Bloom ab, High aktiviert volles Bloom.
6. **Alles Besitzt eine `dispose()`-Methode** (Geometrien, Materialien, Texturen, Shader, Nodes,
   Event-Listener, Audio-Voice-Nodes), damit Preset-Wechsel und Seitenwechsel keine Leaks erzeugen.
7. **LocalStorage-Schlüssel** bekommen das Präfix `webgta.` (Phase 5: `webgta.save.v1`,
   `webgta.settings.v1`).

## Phase-2-Module im Detail

### `core/EventBus.ts` + `core/events.ts`
- `EventBus<WebGtaEvents>` mit `on`, `once`, `off`, `emit`, `clear`, `listenerCount`.
- Listener-Fehler werden isoliert geloggt und brechen den Rest der Zustellung nicht ab.
- `WebGtaEvents` enthält die Pflicht-Events der Spezifikation plus Erweiterungen für spätere Phasen.

### `core/GameLoop.ts`
- Fester Physikschritt (`1/60 s`), Akkumulator, maximal 5 Schritte pro Frame (Rest wird verworfen,
  kein „Spiral of Death“).
- Delta-Clamping: ein Frame zählt höchstens `0.1 s` (Tab-Wechsel, Standby).
- `timeScale` für Slow-Motion (Busted/Wasted in Phase 5), `alpha` für Interpolation.
- FPS als geglätteter exponentieller Mittelwert; `advance(seconds)` ist synchron und ohne DOM testbar.

### `core/InputManager.ts`
- Aktionskarte (`forward`, `backward`, `left`, `right`, `sprint`, `jump`, `crouch`, `interact`,
  `enterVehicle`, `handbrake`, `reload`, `fire`, `aim`, `horn`, `weapon1..4`, `nextWeapon`, `pause`).
- `isDown(action)`, `wasPressed(action)` (nur im laufenden Frame), `consumeMouseDelta()`,
  `consumeWheel()`, `endFrame()` am Ende jedes Render-Frames.
- Pointer-Lock auf Anfrage; ohne Lock dreht die Kamera nur bei gedrückter rechter Maustaste.
- `blur` / `visibilitychange` / `disable()` setzen alle Tasten zurück (keine „klebenden“ Tasten).

### `core/AudioEngine.ts`
- Reine Web-Audio-Synthese, keine Audiodateien: Rauschpuffer (2 s) + Oszillatoren + Filter + Hüllkurven.
- `unlock()` wird durch eine Nutzer-Geste aufgerufen (Autoplay-Regel der Browser).
- Stimmen: `createEngineVoice()` (Drehzahl/Last), `createTireVoice()` (Quietschen),
  `createSirenVoice()` (Wail/Yelp mit Nähe, Stereo-Pan und Doppler-ähnlicher Tonhöhe).
- Einmal-Effekte: Schüsse (Pistole/SMG/Schrotflinte), Explosion, Einschlag, Treffer,
  UI-Klick, Pickup, Fahndungs-Alarm.
- Ambience: Wind- und Regenbett mit steuerbarer Lautstärke.
- `dispose()` stoppt alle Quellen und schließt den `AudioContext`.

### `gfx/dayCycle.ts`
- Reine Funktion `evaluateDayCycle(hours)` → `DayCycleState` (Sonnen-/Mondrichtung, Lichtfarben,
  Himmel-Farben, Nebelfarbe/-dichte, Nachtfaktor, Fenster-Glow, Sterne, Belichtung, Phase).
- Paletten: Nacht, Morgengrauen, Morgen, Mittag, Golden Hour, Dämmerung, Neon-Nacht.
- `advanceTime(hours, dtSeconds)` mit Standard-Tag = 1200 s (20 Minuten).

### `gfx/ProceduralTextures.ts`
- `TextureLibrary` erzeugt und cacht `CanvasTexture`-Sets (`map`, `normalMap`, `roughnessMap`,
  optional `emissiveMap`): Asphalt (Körnung, Risse, Ölflecken), Gehwegplatten mit Fugen,
  Fassaden (Fenster, Balkone, Ladenfronten, Neon, Emissive-Fenster für die Nacht), Gras.
- Normal-Maps entstehen aus Höhenkarten per Sobel-Filter; Roughness-Maps unterscheiden Glas,
  Metall, Beton, Öl.
- Markierungen: Zebrastreifen und Fahrbahnlinien als Alpha-Texturen.
- Alle Texturen laufen über `texture.dispose()` der Bibliothek.

### `gfx/SkyDome.ts`, `gfx/PostProcessing.ts`, `gfx/GameRenderer.ts`
- Sky-Dome: prozeduraler Shader mit Zenit/Horizont-Verlauf, Sonnenscheibe + Glow, Mond mit Hof,
  ziehenden FBM-Wolken und Sternen bei Nacht; folgt der Kamera, kein Tiefenschreiben.
- Post: `RenderPass → UnrealBloomPass → OutputPass` (ACESFilmic über `OutputPass`, sRGB-Ausgabe).
  Low rendert direkt ohne Composer. Bloom wird über HDR-Emissive (Intensität > 1) gespeist.
- Licht: `HemisphereLight` + `DirectionalLight` (Sonne am Tag, Mond in der Nacht) mit
  `PCFSoftShadowMap`, Shadow-Kamera folgt dem Fokuspunkt mit texel-snapped Zentrum.
- Nebel: `FogExp2`, Farbe und Dichte kommen aus `DayCycleState`.
- `applyPreset()` tauscht Pixelverhältnis, Schattenauflösung, Bloom und Nebeldichte zur Laufzeit.

## Performance-Leitlinien (ab Phase 3)

- `InstancedMesh` für Laternen, Bäume, Ampeln, Bänke, Hydranten, Mülltonnen.
- Frustum Culling pro Chunk; Sichtweite je Preset.
- Staggered AI: Verkehr und Fußgänger werden in Gruppen über Frames verteilt aktualisiert.
- Partikel, Kugeln, Funken, Skids als vorab erzeugte Pools (keine Allokation im Frame).
- Texturgrößen: Low 256–512 px, Medium 512 px, High 512–1024 px; Anisotropie nach Preset.
- Mobile: PixRatio auf ≤ 1,5 (Medium) bzw. 1,0 (Low) begrenzt, Antialias nur Medium/High.

## Integration, Namen & finale Steuerung

- **Stadt:** Neon Bay mit den Distrikten Neon Heights, Palmenhain, Eisenkai und Lagunenbucht.
- **Startauto:** Kestrel 240 (fiktiv, keine echten Marken). NPC-Vans werden beim Kavern als eigener
  Van (`neonVan`, `kenney/van.glb`) statt als SUV aufgebaut; die Lackfarbe des NPC-Autos wird übernommen.
- **Waffen:** Fäuste, Kestrel 9 (Pistole), Vesper MK-2 (SMG), Bellwether 12 (Schrotflinte).
- **Radiosender:** Neonwelle 98.6, Hafenloft 87.9, Stahl & Strom 104.5.
- **Missionen:** Küstenjagd (Rennen), Schmutzige Fracht (Flucht), Nachtkurier (Lieferung), Schattenfahrt (Verfolgung), Heisse Ware (Autoklau).
- **Startwerte:** Geld 500 $, Leben 100, Rüstung 0, Kestrel 9 mit 12 im Magazin + 24 Reserve.
- **Steuerung (Desktop):** WASD laufen/lenken, Maus Kamera, F ein-/aussteigen, E Interaktion /
  Mission starten, Q oder 1–4 Waffe wechseln, Linksklick schießen, Rechtsklick zielen,
  R nachladen (zu Fuß) bzw. Radiosender weiter (im Auto), H Hilfe (zu Fuß) bzw. Hupe (im Auto),
  M Radio stumm (im Auto), Shift/N Nitro (im Auto) bzw. Sprint (zu Fuß), Leertaste Sprung bzw.
  Handbremse, C/Strg ducken, ESC/P Pause.
- **Steuerung (Touch):** Joystick links, Wischen für Kamera, Buttons rechts; im Auto erscheint
  zusätzlich der Hupe-Button `HUPE` oberhalb der Buttons. Die dauerhafte Radio-Anzeige zeigt
  Sender oder „Radio aus“.
- **Speicherstand:** `SaveManager` speichert Spielerposition/-werte, Waffen inkl. Munition,
  Fahndung (Hitze 0..1 normalisiert, Wiederherstellung über `police.wantedAdapter`),
  Missionen (offen/erledigt), Fahrzeugzustand, Uhrzeit, Preset und Lautstärke. Fehlende Felder
  werden mit Startwerten gefüllt. Der LocalStorage-Schlüssel `nebelhafen.save.v1` bleibt aus
  Kompatibilitätsgründen bestehen.
- **Kamera:** Weicher 0,4-s-Übergang zwischen Fuß- und Fahrzeugkamera beim Ein-/Aussteigen.

## Deployment

- `npm run build` = `tsc --noEmit` + `tsc -p tsconfig.webgta.json --noEmit` + `vite build`.
- `dist/` enthält `index.html` (FMPlays-Portal) und `web-gta.html` (Web GTA) + Assets.
- Vercel-Rewrites: `/api/(.*)` → `/api`, `/webgta`/`/webgta/` → `/web-gta.html`, danach SPA-Fallback.
- Vercel-Headers: `/assets/webgta/(.*)` langfristig cachebar (`max-age=31536000, immutable`), `/images/(.*)` 7 Tage, `/web-gta.html` sowie `/webgta`/`/webgta/` kurz (`max-age=0, must-revalidate`). Kompression macht Vercel automatisch.
- `server.ts` leitet `/webgta` und `/webgta/` auch lokal (Dev und Prod) auf `web-gta.html` um.
- SEO: `web-gta.html` hat Titel, Description, Canonical, Open Graph und Twitter Card; `public/robots.txt` und `public/sitemap.xml` verweisen auf `/webgta`.
- Startseite: prominenter Web-GTA-Banner ganz oben in `GamesHub.tsx` (Button „Jetzt spielen“ → `/webgta`), Vorschaubild `public/images/webgta-card.jpg`.
- Ladeanzeige: schlankes Vorab-CSS in `web-gta.html`, damit die Ladeanzeige vor dem Spiel-JS sichtbar ist; `src/webgta/main.ts` blendet sie beim Start aus.
- Keine Function, keine Edge-Route, keine Environment-Variablen für Web GTA.
