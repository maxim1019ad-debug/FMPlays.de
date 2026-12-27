# FMPlays – Regeln für Coding-Agents

## Antworten
- Deutsch, kurz und direkt.
- Nur das umsetzen, was gefragt ist; bestehende Features (Login, Neon-DB, Profile, Admin, Einstellungen) nicht kaputt machen.
- Stand V1.9: Europa-Krone v0.2 ist das erste neue Spiel (Seite `/europa`, Eintrag in `src/data/games.ts`). Baustein C (KI-Länder und Figuren) ist fertig, der Bauplan steht in `docs/europa-plan.md`.

## Rahmenbedingungen
- Vercel Hobby: nur **eine** Serverless Function (`api/index.ts`). Keine zusätzlichen Functions/WebSockets.
- Dev-Server: `server.ts`; Vercel-API: `src/server/vercelApi.ts`.
- Persistente Geräte-Anmeldung läuft über HttpOnly-Cookie `fmplays_token` (30 Tage, gleitend) und `/api/auth/me`.
- Hinweis: Teile der Multiplayer-/Raum-API liegen noch als Backend in `server.ts` und `src/server/`.

## Automatische Chat-Übergabe (Pflicht)
Wenn der Chat zu lang oder unwirksam wird – z. B. viele Runden, wiederholte Fehlversuche, widersprüchliche Zwischenstände oder der Kontext droht verloren zu gehen – **nicht einfach weiterlaufen**, sondern selbstständig einen fertigen Prompt für einen neuen Chat erzeugen.

Ablauf:
1. `CHAT_HANDOFF.md` mit dem aktuellen Stand aktualisieren:
   - Ziel / aktuelle Nutzeranfrage
   - was in dieser Runde bereits erledigt und gepusht wurde (Commits, Dateien, Verhalten)
   - was gerade in Arbeit ist und was noch offen ist
   - wichtige Befehle (`npx tsc --noEmit`, `node --import tsx --test "src/**/*.test.ts"`, `npm run build`)
   - Rahmenbedingungen und Fallstricke
2. Dem Nutzer einen **kompletten, kopierbaren Prompt für einen neuen Chat** geben. Dieser Prompt enthält:
   - die Bitte, zuerst `AGENTS.md` und `CHAT_HANDOFF.md` zu lesen und dort weiterzumachen
   - den aktuellen Stand und die nächsten Schritte
   - die ausdrückliche Regel, dass der neue Chat bei zu langem/unwirksamem Chat genauso wieder einen neuen Übergabe-Prompt erzeugt
3. Der neue Chat liest zuerst `AGENTS.md` und `CHAT_HANDOFF.md` und führt die Regel fort.

Der Nutzer kann die Übergabe jederzeit auch direkt verlangen („Mach eine Chat-Übergabe“ / „Neuer Chat Prompt“).

## Arbeitsweise
- Erst lesen und verstehen, dann ändern. Projektregeln in AGENTS.md und README gelten.
- Nur das ändern, was verlangt ist. Keine ungefragten Umbauten, keine Extra-Features.
- Klein und gezielt ändern, jeden Schritt prüfen.
- Test, Build und relevante Befehle laufen lassen und das Ergebnis ansehen, bevor „fertig“ gesagt wird.
- Kurz und ehrlich berichten: was gemacht, was geprüft, was offen. Fehler nennen, auch ungefragt.
- Bei Unsicherheit nachlesen oder fragen statt raten. Annahmen klar dazusagen.
- Keine Markennamen im sichtbaren Text.
- Version bei jeder fertigen Änderung um 0,1 hochziehen, wie im Projekt üblich.
