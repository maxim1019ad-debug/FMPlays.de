# Vollgas v1.23 – Kurzer Handoff (01.01.2027)

## Stand

- Version **v1.23** in `src/vollgas/shared/constants.ts`, `src/data/games.ts`, `src/data/games.test.ts`, `CREDITS.md`, `CHAT_HANDOFF.md` und diesem Handoff.
- Stuntpark-Optik überarbeitet: alle statischen Boxen (Fläche, Schanzen, Landerampen, Container, Masten, Tribüne) je Material in `InstancedMesh` gesammelt; Schilder als ein Textur-Atlas mit einem Mesh; Flutlicht mit Nah-LOD (4 Masten, Lampen, Bodenglow) und Fern-LOD (ein Instanzmodell); Tribüne mit Nah-LOD (4 Stufen) und Fern-LOD (ein Block); Reifenstapel und Zuschauerbänder nur in kurzer Sichtweite; Schatten nur im Nahbereich. `createStuntParkVisual` liefert jetzt `update(playerX, playerZ)`, aufgerufen aus `world.update`.
- Passkurier im Browser zu Ende gefahren (Erfolg + Neustart ohne Reload + Zeitablauf-Fehlschlag).
- Touch-Steuerung im Stuntpark bei 390×844 und 360×780 mit echten CDP-Touch-Events geprüft (kein Tastatur-Regler in diesen Läufen).
- Overlay-Kopf bei Kurieraufträgen heißt jetzt „KURIER“ statt „Kurierhatz“.

## Messwerte Stuntpark (1280×720, Software-WebGL im Cloud-Preview)

| Blick | Vorher v1.22 | Nachher v1.23 | Stadt-Vergleich |
|---|---|---|---|
| Park-Mitte (`spawn=270,-52,1.5708`) | 330 Draw Calls / 320.606 Dreiecke | **217 / 320.452** | 243 / 433.579 (`spawn=-327,4,0`) |
| Container-Blick mit Stadtkulisse (`spawn=392,-34,-1.5708`) | 460 / 415.290 | **339 / 414.974** | — |

FPS im Cloud-Preview schwanken stark je Lauf und Blick (Messwerte 3–70 fps); die stabilen Vergleichswerte sind Draw Calls und Dreiecke. Der Park selbst besteht nach dem Umbau nur noch aus etwa 19 Draw Calls plus 6 Schatten-Durchgängen.

## Browser-Nachweise

- **Passkurier:** Erfolg in 81,0 s, 2 ★, Restzeit 79,0 s, +395 €, Bestwert in localStorage (`stars:2, time:80.998, medal:'silber'`). Overlay „KURIER · GESCHAFFT / Passkurier / Alle Lieferpunkte erreicht in 81,0 s“. „Nochmal versuchen“ ohne Reload: Mission läuft wieder, `timeLeft 159,37`, `cpIndex 0`, Spieler am Start. Fehlschlag real per Zeitablauf: „KURIER · NICHT GESCHAFFT / Passkurier / Zeit abgelaufen / 160,0 s / Restzeit 0,00 s / 0 €“, Bestwert bleibt erhalten. Fahrhilfe: Tastatur-Injektion mit Wegpunkt-Regler entlang der Passstrasse, kein DEV-Erfolgs-Hook.
- **Touch 390×844 (CDP, `maxTouchPoints=5`, `pointer: coarse`):** Gas per Touch → 12,2 m/s; Gas + Links per Multitouch → yaw 1,57 → 1,74; Schanzensprung nur mit Touch-Gas → Flughöhe max. 9,33 m, Erfolg 60,6 m, 3 ★, +1.500 €, Overlay 390×844, `innerWidth/scrollWidth = 390/390`.
- **Touch 360×780 (CDP):** Gas per Touch → 10,55 m/s; Links per Touch beim Rollen → yaw 1,57 → 1,92; Schanzensprung nur mit Touch-Gas → Flughöhe max. 9,35 m, Erfolg 60,6 m, 3 ★, +1.500 €, Overlay 360×780, `innerWidth/scrollWidth = 360/360`, Touch-Tasten vollständig im Viewport.
- **Screenshots (selbst angesehen):** `docs/screenshots/vollgas-v123-stuntpark.png`, `-passkurier-erfolg.png`, `-touch-390.png`, `-touch-360.png`.

## Checks

- `npx tsc --noEmit` grün
- `npx vitest run` 230/230 grün
- `npm test` 130/130 grün
- `npm run build` grün

## Live-Check (fm-plays-de.vercel.app/vollgas, Commit e86837e)

- HTML lädt `assets/main-D_lkBixM.js` → `assets/VollgasPage-DuZnPCut.js` (HTTP 200, 618.248 Bytes, v1.23 2×, v1.22 0×, v1.21 0×, `__vollgasDebug` 0×, Passkurier/Stuntpark enthalten).
- Browser auf der Live-Seite: Titel „Vollgas v1.23 – FMPlays“, HUD `vollgas-version` = „v1.23“, Aufträge-Knopf vorhanden, kein DEV-Debug-Hook, kein v1.22 im Seitentext.

## Offen / Hinweise

- Passkurier wurde mit externem Tastatur-Wegpunktregler gefahren (echte KeyboardEvents, kein Erfolgs-Hook), nicht freihändig.
- Touch nur per CDP emuliert, kein physisches Handy; die 360er-Fahrt nutzte Gas und Links nacheinander per Touch (das Auto rollte beim Lenken weiter), die 390er-Fahrt Gas + Links gleichzeitig als Multitouch.
- Software-Renderer-FPS im Cloud-Preview sind nicht belastbar; auf echter GPU nicht gemessen.
- Keine fremden Marken in Code oder UI ergänzt.
