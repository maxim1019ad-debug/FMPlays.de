/** Admin-only flag: true unless the value is explicitly turned off. */
function parseAdminOnlyFlag(raw: string | undefined): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return !(v === 'false' || v === '0' || v === 'off' || v === 'no');
}

/** Art eines Eintrags: nur echte Spiele bekommen eine Download-Karte. */
export type PortalGameArt = 'game' | 'app';

/** Welches Download-Bauwerk erzeugt das ZIP? */
export type DownloadBuild = 'europa' | 'subway';

export interface PortalGameDownload {
  /** Dateiname unter public/downloads/ */
  zipFile: string;
  /** Ordnername nach dem Entpacken */
  folder: string;
  /** Bauwerk im Download-Skript */
  build: DownloadBuild;
}

export interface PortalGameEntry {
  id: string;
  name: string;
  /** Kurzbeschreibung für die Spieleliste. */
  tagline: string;
  /** Sichtbare Spielversion, z. B. "v0.1". */
  version: string;
  /** Seite auf dem Portal, auf der das Spiel im Browser läuft. */
  playPath: string;
  /** Kurze Art-Angabe für die Karte, z. B. "3D-Weltkarte" oder "Fahrspiel · 3D". */
  genre?: string;
  art: PortalGameArt;
  /** Schalter, der das Spiel für alle öffnet; fehlt er, ist es öffentlich. */
  adminOnlyEnv?: string;
  download: PortalGameDownload | null;
}

/**
 * Zentrale Spieleliste des Portals. Neue Spiele werden hier einmal eingetragen
 * und erscheinen dann automatisch auf der Startseite.
 */
export const PORTAL_GAMES: PortalGameEntry[] = [
  {
    id: 'europa-krone',
    name: 'Europa-Krone',
    tagline:
      'Lauf als dein Avatar über die blockige Karte von Europa und wechsle in den Strategie-Modus: Truppen sammeln, in Bunker stecken, Nachbarländer angreifen und in 3 Minuten 10 Länder erobern.',
    version: 'v0.6',
    playPath: '/europa',
    genre: '3D-Weltkarte',
    art: 'game',
    download: null,
  },
  {
    id: 'vollgas',
    name: 'Vollgas',
    tagline:
      'Mehrspieler v1.34: Späte Beitritte mitten im Rennen schauen zu und fahren danach mit, bei Verbindungsverlust wird der Rennstand nach dem Wiederverbinden abgeglichen (bereit, Rennen läuft, Runde), der Platz landet als race_place in der Datenbank, und die Fahndung aus der freien Fahrt ist im Rennen ausgesetzt und im HUD ausgeblendet, danach gilt sie wieder wie vorher. Mehrspieler v1.33: In Räumen mit Code können Freunde jetzt echte Rennen fahren: Die Spielleitung wählt eine von drei Strecken und 1 bis 3 Runden, alle drücken Bereit, ein gemeinsamer Countdown 3-2-1-Start läuft, Live-Platzierungen und Rundenzähler begleiten das Rennen, und am Ende gibt es eine Ergebnisliste mit Zeiten, Abständen, Nochmal und Zurück zur freien Fahrt; die eigene Rennzeit landet in Supabase. Mehrspieler v1.32: Räume mit Code werden wirklich in Supabase gespeichert, alte Räume werden aufgeräumt, und volle, doppelte oder unbekannte Raumcodes melden klar ihren Fehler. In Räumen mit Code fahren Freunde zusammen, sehen sich als Auto mit Namen und verbinden sich bei Netzproblemen ruhig neu. Fahr 15 echte Pkw und zwei Motorräder durch eine lebendige Stadt mit Tag, Abend, Nacht und Regen. Hafen, Altstadt, Stadtstrecke und Passstrasse, vier Rennen gegen KI-Gegner mit Countdown, Platzierung, Preisgeld und Bestzeit. Neuer Showroom mit Autohaus Kurvenwerk, Garage, Werkstatt, Einstellungen und 21 Aufträgen. In v1.12 stehen 13 Leute an Tankstelle, Dorf, Altstadt, Hafen, Autohaus und Werkstatt zum Reden bereit. In v1.13 kommen zwei Elektroautos mit Akku, Rekuperation und drei Ladestationen dazu. In v1.14 sind Tankstellen und Landschaft spürbar schlanker, Nagelbänder machen Reifen für einige Sekunden platt und Verfolger fahren nicht durch Wände. In v1.15 ragt kein Auto mehr halb in Hafen-Container, Bäume zeigen in der Nähe eine echte 3D-Krone mit drei Detailstufen, der Schauraum bietet alle 17 Fahrzeuge, und Stunt-Sprünge zählen wieder Punkte, Rekord und Geld. In v1.16 fährt sich Vollgas endlich rund: Lenkwinkel sinkt sanft mit Tempo, die abschaltbare Lenkhilfe bremst vor engen Kurven und hält den Wagen von Wänden fern, Altstadt-Kurven und Autobahn-Anschlüsse sind breiter, Drift-Platz und Drift-Mission mit weichem Rand sowie faire KI-Gegner sind drin. In v1.17 sind Motorsound, Reifen, Wind, Aufprall und Polizeisirene aufeinander abgestimmt: die Sirene schwillt beim Näherkommen hörbar an, Aufprall hat einen eigenen Rumms, und das Gamepad bedient auch die Kamera. In v1.18 braucht die Lenkhilfe höchstens zwei Kollisionsabfragen pro Bild, und aus Fahndungsstufe 5 entkommt man mit über 150 km/h auf gerader Strecke Stufe für Stufe. In v1.19 sind alle drei Rennen mit Tastatur fair gewinnbar: die Hafenrunde hat weitere 90-Grad-Kurven mit Bremsweg vor Start/Ziel, die Lenkhilfe bremst vor Kurven weniger stark, und die KI fährt enge Ecken realistisch langsam. In v1.20 ist das Stadtrennen mit einer Runde und starken Gegnern in 90–120 s ein echter Kampf, die mittlere KI fährt wieder auf altem Tempo, und zwei neue Aufträge warten: die Fluchtfahrt (Fahndung Stufe 3 aufbauen, dann in 60 s ohne Bust auf Stufe 0) und die Kurierhatz (vier Lieferpunkte in 100 s, Lohn nach Restzeit). In v1.21 kommt die Bergstrecke im Nordwesten dazu: Passstrasse mit neun Serpentinen, Tunnel, zwei Aussichtspunkten, Felswaenden und Nadelwald, echte Steigung in der Physik, Bergrennen Passjagd mit 2.500 € Preisgeld und das Karten-Label BERG. In v1.22 entsteht ein Stuntpark oestlich der Stadt mit drei grossen Schanzen, doppelter Landung, Containerstapel, echter Flugphase und drei Stunt-Auftraegen (Schanzensprung, Luftshow, Container-Rampe); dazu kommt der leichte Berg-Kurierauftrag Passkurier. In v1.23 wird der Stuntpark schlanker: Bauteile je Material instanziert, Schilder als ein Atlas, Flutlicht und Tribuene mit LOD, Kleinteile nur in kurzer Sichtweite und Schatten nur nah; Passkurier ist im Browser durchgefahren, und die Touch-Steuerung ist am Handy geprueft. In v1.24 waechst dein Ruf mit jedem echten Stern: vier Ruf-Level vom Anfaenger bis zur Vollgas-Legende, die teuersten sieben Fahrzeuge im Autohaus brauchen zusaetzlich Sterne, eine Tages-Challenge mit Serie zahlt Bonusgeld, und die Bestenliste zeigt alle 21 Auftraege mit Sternen, Bestzeit und Bestplatz. In v1.25 bekommt die Werkstatt ein eigenes Gebaeude an der Stadtgrenze nahe Kurvenwerk mit Hebebuehne, Rolltor, Reifenstapeln und Schild WERKSTATT: Motor (3 Stufen, +8/+16/+25 % Tempo und Beschleunigung), Reifen (3 Stufen, mehr Grip und kuerzerer Bremsweg), Fahrwerk (3 Stufen, weniger Wanken und stabiler bei hohem Tempo) und 8 Lackfarben wirken direkt in der Fahrphysik, kosten echtes Geld und bleiben pro Auto gespeichert. Am PC und am Handy. In v1.26 bekommt dein Auto einen echten Zustand von 100 bis 0 %: Wandaufprall, Kontakt mit Verkehr und Polizei sowie harte Landungen kosten je nach Aufprallgeschwindigkeit Zustand (unter 15 km/h keinen), ab unter 80 % sinken Leistung und Lenkung, unter 50 % deutlich, unter 25 % qualmt es stark aus dem Heck, und unter 10 % stottert der Motor und geht bei zu viel Gas aus (das Auto rollt aus). Der Zustandsbalken sitzt im HUD neben dem Tank, die Garage zeigt den Prozentwert pro Auto, und die Werkstatt repariert für 40 € pro fehlendem Prozentpunkt zurück auf 100 %. In v1.27 kommen drei Meisterschaften dazu: Stadt-Liga (ab 0 Sternen), Hafen-Liga (ab 8 Sternen) und Berg-Liga (ab 24 Sternen), jede mit drei Rennen auf ihrer Strecke. Pro Rennen gibt es 10, 7, 5 oder 3 Punkte (danach 1), die Gesamtwertung gegen drei KI-Fahrer steht als Tabelle im Auftrags-Menü, und nach dem dritten Rennen winken Meistertitel, Pokal, Preisgeld (8.000 / 12.000 / 20.000 €) und ein Eintrag in der Bestenliste. Rennen, Punkte und Titel bleiben in localStorage erhalten. In v1.28 stört keine Polizei mehr Meisterschafts- und Auftragsrennen: Streifen, Verfolger, Sperren und Hubschrauber pausieren während des Rennens, der Fahndungsstand bleibt erhalten, und danach geht alles normal weiter. Der Qualm bei 0 % Zustand bleibt dicht am Heck, kürzer und dünner, sodass die Straße sichtbar bleibt. In v1.29 kommt die vierte Meisterschaft auf dem Autobahnring: die Autobahn-Liga ab 40 Sternen mit drei Rennen (Ostring-Sprint, Anschlusshatz, Ring-Finale), drei neuen KI-Fahrern mit 130–150 km/h, sauberer Spurführung und 30.000 € Meisterprämie. Im Rennen bleibt der Autobahn-Verkehr ruhig auf der rechten Spur. In v1.30 schaltet die Gangautomatik frueher hoch und haengt nicht mehr bei 136 km/h am Drehzahlbegrenzer, sodass auch voll getunte Fahrzeuge ohne manuelles Schalten bis in den hoechsten Gang beschleunigen.',
    version: 'v1.34',
    playPath: '/vollgas',
    genre: 'Fahrspiel · 3D',
    art: 'game',
    download: null,
  },
];

export type GameEnv = Record<string, string | undefined>;

/** Öffentlich spielbar und mit Download-Bauwerk ausgestattet? */
export function istOeffentlichSpielbar(game: PortalGameEntry, env: GameEnv): boolean {
  if (game.art !== 'game') return false;
  if (!game.download) return false;
  if (game.adminOnlyEnv && parseAdminOnlyFlag(env?.[game.adminOnlyEnv])) return false;
  return true;
}

/** Alle Spiele, die gerade öffentlich spielbar sind und ein ZIP haben. */
export function gelisteteDownloads(env: GameEnv): PortalGameEntry[] {
  return PORTAL_GAMES.filter((game) => istOeffentlichSpielbar(game, env));
}
