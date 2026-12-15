export interface AdventMissionSpec {
  id: string;
  label: string;
  metric:
    | 'classic-coins'
    | 'no-coin-seconds'
    | 'roof-rolls'
    | 'ice-rail-hits'
    | 'hoverboard-uses'
    | 'speed-rush-distance'
    | 'mystery-boxes'
    | 'total-distance';
  target: number;
}

export interface AdventRewardSpec {
  coins?: number;
  fmCoins?: number;
  hoverboards?: number;
  keys?: number;
  unlockBoardId?: string;
  unlockSkinId?: string;
  badgeLabel?: string;
}

export interface AdventDayChapter {
  day: number;
  city: string;
  title: string;
  storyParagraphs: string[];
  mission: AdventMissionSpec;
  reward: AdventRewardSpec;
}

export const CHRISTMAS_EVE_TARGET_MS = new Date(2026, 11, 24, 18, 0, 0).getTime();

export interface CountdownParts {
  expired: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export function getChristmasCountdown(nowMs: number = Date.now()): CountdownParts {
  const diff = CHRISTMAS_EVE_TARGET_MS - nowMs;
  if (diff <= 0) {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { expired: false, days, hours, minutes, seconds };
}

/**
 * Determines which Advent calendar days (1..24) are currently unlocked by date.
 * In December 2026, days 1..currentDay are open; from Dec 24 onward all 24 are open.
 */
export function getUnlockedAdventMaxDay(now: Date = new Date()): number {
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed (11 = December)
  const day = now.getDate();
  if (year > 2026) return 24;
  if (year === 2026 && month === 11) {
    return Math.min(24, Math.max(1, day));
  }
  if (year === 2026 && month < 11) {
    return 0;
  }
  return 24;
}

export interface PromoCodeReward {
  code: string;
  title: string;
  description: string;
  coins: number;
  fmCoins: number;
  hoverboards: number;
  keys: number;
}

export const FROST_VAULT_CODES: Record<string, PromoCodeReward> = {
  FROST26: {
    code: 'FROST26',
    title: 'Frost-Tresor Kristallpaket',
    description: 'Seltene FM Münzen & Hoverboards direkt aus dem Tresor!',
    coins: 350,
    fmCoins: 65,
    hoverboards: 3,
    keys: 2,
  },
  FMWINTER: {
    code: 'FMWINTER',
    title: 'Winter Wonderland Vorrat',
    description: 'Extra Spiel-Münzen & Rettungs-Schlüssel für die kalten Gleise.',
    coins: 500,
    fmCoins: 40,
    hoverboards: 2,
    keys: 3,
  },
  SANTA11: {
    code: 'SANTA11',
    title: 'Santas Geheime Lieferung',
    description: 'Seltener Livestream-Drop vom Nordpol-Express!',
    coins: 250,
    fmCoins: 85,
    hoverboards: 4,
    keys: 1,
  },
};

export const ADVENT_CHAPTERS: AdventDayChapter[] = [
  {
    day: 1,
    city: 'Berlin',
    title: 'Alarm am Alexanderplatz',
    storyParagraphs: [
      'Der erste Dezemberfrost legt sich über die Berliner Stadtbahn, als dein Funkgerät plötzlich laut aufkreischt. „FM-Runner, komm sofort zum Fernsehturm!“, ruft Elf-Technikerin Nova atemlos durch das Rauschen.',
      'Der berüchtigte Shadow-Grinch hat den goldenen Nordpol-Express mit seiner Frost-Drohne gehackt und direkt aus dem Depot gestohlen. „Fangt mich doch, ihr Frost-Amateure!“, spottet der Shadow-Grinch über den gehackten Bahnkanal, während blaue Funken auf den Gleisen glitzern.',
      '„Wenn wir ihn nicht rechtzeitig einholen, fallen alle Geschenke aus!“, warnt Nova. Du schnürst deine Sneaker fester und springst auf die verschneiten Schienen.',
    ],
    mission: { id: 'm1', label: 'Sammle 40 Spiel-Münzen in einem Lauf', metric: 'classic-coins', target: 40 },
    reward: { coins: 200, hoverboards: 2 },
  },
  {
    day: 2,
    city: 'Berlin',
    title: 'Spuren auf dem Zugdach',
    storyParagraphs: [
      'Auf dem Viadukt hinter dem Brandenburger Tor entdeckst du die ersten abgekoppelten Waggons des Weihnachtsexpress. Nova scannt die Dächer über dein Visier: „FM-Runner, der Shadow-Grinch hat eine Störantenne auf den Waggons versteckt!“',
      'Plötzlich dröhnt eine verzerrte Lache aus den Lautsprechern: „Auf den Gleisen schnappt dich mein Eisnebel, kleiner Runner!“ „Dann bleibe ich eben oben auf den Zügen!“, antwortest du entschlossen.',
      'Mit einem kräftigen Satz stürmst du über die Rampe aufs Zugdach und rollst blitzschnell unter dem Tief-Signal hindurch.',
    ],
    mission: { id: 'm2', label: 'Rolle 3x auf einem Zugdach', metric: 'roof-rolls', target: 3 },
    reward: { coins: 250, keys: 1 },
  },
  {
    day: 3,
    city: 'Berlin',
    title: 'Falle ohne Münzen',
    storyParagraphs: [
      '„Achtung, Falle voraus!“, funkt Nova, während grelle rote Alarmlichter im Berliner Tunnel aufleuchten. Der Shadow-Grinch hat manipulierte Lock-Münzen auf den Schienen verteilt, die beim kleinsten Kontakt sofort seinen Eis-Tracker auslösen.',
      '„Mal sehen, ob FM-Runner der goldenen Versuchung widerstehen kann!“, höhnt der Shadow-Grinch aus dem Kontrollwagen. „Kein Problem, ich weiche jeder einzelnen Münze aus“, meldest du ruhig zurück.',
      'Mit messerscharfen Spurwechseln hältst du deine Linie sauber und lässt seine Falle komplett ins Leere laufen.',
    ],
    mission: { id: 'm3', label: 'Überlebe 25s im No-Coin-Modus', metric: 'no-coin-seconds', target: 25 },
    reward: { coins: 250, fmCoins: 15 },
  },
  {
    day: 4,
    city: 'Berlin → Paris',
    title: 'Sprung über die Eis-Schienen',
    storyParagraphs: [
      'Kurz vor dem Berliner Stadtrand überzieht der Shadow-Grinch die Gleise mit spiegelglattem Turbo-Eis. „Damit rutschst du direkt aus der Kurve, FM-Runner!“, prahlt er siegessicher über Funk.',
      'Doch sobald deine Sohlen die leuchtende Eis-Schiene berühren, verwandelst du das Eis in einen blitzschnellen Vorwärts-Boost! „Genial gemacht!“, jubelt Nova über das Headset.',
      'Mit sprühenden Eisfunken jagst du dem roten Schlusslicht des Weihnachtsexpress in Richtung Frankreich hinterher.',
    ],
    mission: { id: 'm4', label: 'Nutze 2x eine Eis-Schiene', metric: 'ice-rail-hits', target: 2 },
    reward: { coins: 300, hoverboards: 2 },
  },
  {
    day: 5,
    city: 'Paris',
    title: 'Lichter über dem Eiffelturm',
    storyParagraphs: [
      'Am Abend erreichst du die Pariser Metro-Viadukte, während der Eiffelturm golden durch den Winternebel strahlt. Nova ortet ein wichtiges Brems-Relais, das direkt zwischen zwei Schnellzügen feststeckt.',
      '„Aktiviere dein Hoverboard, damit du beim Einsammeln vollen Crash-Schutz hast!“, rät dir Nova. Vom Dach eines Zuges schwenkt der Shadow-Grinch höhnisch sein Zuckerstangen-Zepter: „Paris gehört heute Nacht mir!“',
      '„Noch lange nicht!“, rufst du zurück, schwingst dich auf dein leuchtendes Board und gleitest funkelnd über die Gleise.',
    ],
    mission: { id: 'm5', label: 'Aktiviere 2x dein Hoverboard', metric: 'hoverboard-uses', target: 2 },
    reward: { coins: 300, fmCoins: 20 },
  },
  {
    day: 6,
    city: 'Paris',
    title: 'Nikolaus-Überraschung in der Metro',
    storyParagraphs: [
      'Zum Nikolaustag hat Nova heimlich glitzernde Mystery-Geschenkboxen entlang der Pariser Strecke abgeworfen. „Schnapp sie dir im Vorbeilaufen, denn mit etwas Glück funkeln darin seltene FM Münzen!“, zwinkert sie über Funk.',
      'Der Shadow-Grinch knurrt verärgert in sein Mikrofon: „Wer braucht schon Nikolaus-Geschenke auf einer Rennstrecke?!“ „Jeder echte Runner!“, entgegnest du grinsend und weichst einer Schranke aus.',
      'Schon schnappst du dir die nächste leuchtende Box auf dem Nebengleis und fühlst die frische Energie im Anzug.',
    ],
    mission: { id: 'm6', label: 'Sammle 2 Mystery-Geschenkboxen', metric: 'mystery-boxes', target: 2 },
    reward: { coins: 400, fmCoins: 35, keys: 2 },
  },
  {
    day: 7,
    city: 'Paris',
    title: 'Hochgeschwindigkeit an der Seine',
    storyParagraphs: [
      'Der gestohlene Weihnachtsexpress beschleunigt auf volle Stufe, als die Brücken über der Seine unter dir vorbeidonnern. „Er will uns abschütteln, also schalte jetzt auf Speed-Rush!“, drängt Nova über den Kopfhörer.',
      '„Bereit für volles Risiko!“, rufst du, während der Fahrtwind auf weit über hundert Stundenkilometer anzieht. Der Shadow-Grinch staunt im Rückspiegel: „Wie hält der FM-Runner bei diesem Tempo überhaupt die Spur?“',
      'Jeder Reflex sitzt perfekt, während du haarscharf zwischen zwei entgegenkommenden Güterzügen hindurchpfeifst.',
    ],
    mission: { id: 'm7', label: 'Laufe 350m im Speed-Rush-Modus', metric: 'speed-rush-distance', target: 350 },
    reward: { coins: 350, hoverboards: 3 },
  },
  {
    day: 8,
    city: 'London',
    title: 'Nebel um Big Ben',
    storyParagraphs: [
      'Durch den Ärmelkanal-Tunnel gelangst du ins winterliche London, wo das London Eye langsam durch den Frost dreht. Nova warnt sofort: „Achtung FM-Runner, der Grinch hat vor dem Big Ben wieder Lock-Münzen ausgelegt!“',
      '„Eine einzige falsche Bewegung und mein Sensor fängt dich ein!“, spottet der Shadow-Grinch aus dem dichten Nebel. „Dann schau genau zu, wie sauber man hier durchkommt“, antwortest du kühl.',
      'Konzentriert tänzelst du Sekunde um Sekunde an jeder goldenen Münze vorbei und hältst dein Radar sauber.',
    ],
    mission: { id: 'm8', label: 'Überlebe 35s im No-Coin-Modus', metric: 'no-coin-seconds', target: 35 },
    reward: { coins: 350, fmCoins: 20 },
  },
  {
    day: 9,
    city: 'London',
    title: 'Dachjagd über der Themse',
    storyParagraphs: [
      'Ein endloser Doppelzug versperrt alle drei Gleise auf dem Viadukt kurz vor der Themse-Brücke. Nova markiert eine steile Rampe auf deinem Visier: „Hoch aufs Dach und duck dich unter den Stahlträgern weg!“',
      '„Oben weht ein eisiger Wind, FM-Runner!“, ruft der Shadow-Grinch vom vorderen Waggon herunter. „Genau mein Wetter!“, rufst du zurück und sprintest über die verschneite Rampe nach oben.',
      'Mit fünf perfekten Rollen hintereinander fegst du unter jedem tiefen Träger hindurch und gewinnst Meter um Meter.',
    ],
    mission: { id: 'm9', label: 'Rolle 5x auf Zugdächern', metric: 'roof-rolls', target: 5 },
    reward: { coins: 400, keys: 2 },
  },
  {
    day: 10,
    city: 'London → München',
    title: 'Kurs Richtung Alpen',
    storyParagraphs: [
      'Aus den abgefangenen Funkdaten entschlüsselt Nova das nächste Reiseziel des Zuges. „Er fährt nach Süden Richtung München, um dort den ganzen Alpenschnnee in seinen Eis-Kessel zu laden!“, ruft Nova alarmiert.',
      '„Niemand verdirbt mir meinen ewigen Winter!“, grollt der Shadow-Grinch über die Leitung. „Wir brauchen mehr Spiel-Münzen für deine Power-Up-Upgrades, bevor wir die Alpen erreichen“, erinnert dich Nova.',
      'Du aktivierst deinen Münz-Spürsinn und sammelst auf der langen Süd-Etappe jedes einzelne Goldstück ein.',
    ],
    mission: { id: 'm10', label: 'Sammle 90 Spiel-Münzen in einem Lauf', metric: 'classic-coins', target: 90 },
    reward: { coins: 450, fmCoins: 25 },
  },
  {
    day: 11,
    city: 'München',
    title: 'Glocken der Frauenkirche',
    storyParagraphs: [
      'Über den Zwillingstürmen der Frauenkirche läuten helle Winterglocken, als du die Münchner Gleise erreichst. „Schau nach rechts zum Olympiaturm, direkt davor glitzern drei blaue Eis-Schienen!“, funkt Nova begeistert.',
      'Der Shadow-Grinch versucht vergeblich, die Weichen vor dir zu verstellen: „Bleib endlich stehen, FM-Runner!“ „Keine Chance bei diesem Grip!“, rufst du und ziehst genau auf die vereiste Spur.',
      'Jeder Rutsch-Boost katapultiert dich mit blauen Eisfunken direkt an seinen Barrieren vorbei.',
    ],
    mission: { id: 'm11', label: 'Nutze 3x eine Eis-Schiene', metric: 'ice-rail-hits', target: 3 },
    reward: { coins: 400, hoverboards: 3 },
  },
  {
    day: 12,
    city: 'München',
    title: 'Halbzeit-Duell im Schneetreiben',
    storyParagraphs: [
      'Halbzeit der großen Verfolgungsjagd durch Europa! Der Shadow-Grinch tritt auf die letzte Plattform des Weihnachtsexpress und aktiviert ein grelles Störfeld: „Hier endet deine Reise, FM-Runner!“',
      '„Nicht solange unser Hoverboard steht!“, rufst du entschlossen in den Sturm. Nova schaltet die Board-Energie frei: „Zünde die Schockwelle genau beim Aufprall!“',
      'Blaues Licht zerreißt den Schneesturm, während du mit aktiviertem Board unaufhaltsam weiterjagst.',
    ],
    mission: { id: 'm12', label: 'Aktiviere 3x dein Hoverboard', metric: 'hoverboard-uses', target: 3 },
    reward: { coins: 500, fmCoins: 45, keys: 2 },
  },
  {
    day: 13,
    city: 'Barcelona',
    title: 'Sandstrand & Mittelmeer-Sonne',
    storyParagraphs: [
      'Unglaublich, der Express ist über die Pyrenäen bis ans Mittelmeer nach Barcelona gerast! Rechts neben den Gleisen glitzert das türkisfarbene Meer am goldenen Sandstrand, während Palmen im Meereswind rauschen.',
      'Nova lacht verblüfft durch den Funk: „Der Shadow-Grinch wollte wohl selbst etwas Sonne tanken!“ „Hey, selbst ein Bösewicht braucht mal Vitamin D, aber meine Mystery-Kisten lasse ich euch nicht!“, knurrt der Grinch.',
      '„Zu spät, die nächste Box gehört schon mir!“, rufst du und hechtest unter den Palmen hindurch.',
    ],
    mission: { id: 'm13', label: 'Sammle 3 Mystery-Geschenkboxen', metric: 'mystery-boxes', target: 3 },
    reward: { coins: 450, fmCoins: 25 },
  },
  {
    day: 14,
    city: 'Barcelona',
    title: 'Sagrada Família im Gegenlicht',
    storyParagraphs: [
      'Vor der gigantischen Kulisse der Sagrada Família legt der Shadow-Grinch ein dichtes Münz-Minenfeld entlang der Strandpromenade. „Mal sehen, wie lange du unter Palmen ohne eine einzige Münze durchhältst!“, spottet er.',
      '„Bleib ruhig und atme gleichmäßig, FM-Runner“, erinnert dich Nova über das Headset. „Ich sehe jede Lücke schon drei Züge voraus“, antwortest du fokussiert.',
      'Mit perfektem Timing tänzelst du 45 Sekunden lang an jedem goldenen Glanz vorbei bis ans Hafenende.',
    ],
    mission: { id: 'm14', label: 'Überlebe 45s im No-Coin-Modus', metric: 'no-coin-seconds', target: 45 },
    reward: { coins: 500, fmCoins: 35 },
  },
  {
    day: 15,
    city: 'Barcelona → Nordpol',
    title: 'Sprung durch das Frost-Portal',
    storyParagraphs: [
      'Plötzlich reißt der Shadow-Grinch hinter Barcelona ein blau leuchtendes Frost-Portal auf, um direkt an den Polarkreis abzukürzen. „Lebt wohl, ihr Sonnenanbeter!“, lacht er und taucht mit der Lokomotive in den Eiswirbel ein.',
      '„Häng dich sofort in seinen Windschatten, bevor sich das Tor schließt!“, brüllt Nova alarmiert. „Ich gebe vollen Speed-Rush!“, rufst du und zündest den Turbo.',
      'Mit maximaler Geschwindigkeit donnerst du über die Schienen und springst im allerletzten Moment hinter dem Express durchs Portal.',
    ],
    mission: { id: 'm15', label: 'Laufe 600m im Speed-Rush-Modus', metric: 'speed-rush-distance', target: 600 },
    reward: { coins: 550, hoverboards: 4 },
  },
  {
    day: 16,
    city: 'Winter Wonderland',
    title: 'Ankunft am Nordpol-Express',
    storyParagraphs: [
      'Auf der anderen Seite empfängt dich das funkelnde Winter Wonderland mit Tannenbäumen, Zuckerstangen-Schranken und smaragdgrünen Nordlichtern am Nachthimmel. „Wir sind direkt hinter der Hauptlokomotive!“, jubelt Nova auf deinem Display.',
      'Der Shadow-Grinch schaut verblüfft vom Kohlewaggon zurück: „Unmöglich, wie seid ihr durch mein Portal gekommen?!“ „Mit gutem Timing und jeder Menge Münzen für unser Brems-Modul!“, antwortest du stolz.',
      'Sofort gehst du auf Jagd nach den nächsten Spiel-Münzen zwischen den geschmückten Weihnachtszügen.',
    ],
    mission: { id: 'm16', label: 'Sammle 120 Spiel-Münzen in einem Lauf', metric: 'classic-coins', target: 120 },
    reward: { coins: 600, fmCoins: 30 },
  },
  {
    day: 17,
    city: 'Winter Wonderland',
    title: 'Slalom über den Weihnachtszügen',
    storyParagraphs: [
      'Die Lichterketten der Weihnachtsexpress-Waggons funkeln heller, als der Grinch das Tempo in der Polar-Nacht erhöht. Überall hängen tiefstehende Werkstattsignale direkt über den schneebedeckten Zugdächern.',
      '„Pass auf die niedrigen Schilder auf, FM-Runner!“, ruft Nova rechtzeitig. „Diesmal erwische ich dich mit meinen Signalbrücken!“, tönt der Shadow-Grinch durch den Sturm.',
      'Mit sechs blitzsauberen Rollen direkt auf den Zugdächern bleibst du dem Saboteur dicht auf den Fersen.',
    ],
    mission: { id: 'm17', label: 'Rolle 6x auf Zugdächern', metric: 'roof-rolls', target: 6 },
    reward: { coins: 550, keys: 3 },
  },
  {
    day: 18,
    city: 'Winter Wonderland',
    title: 'Eis-Schienen unter der Aurora',
    storyParagraphs: [
      'Ein gewaltiges Polarlicht färbt den Himmel violett und grün, während eine ganze Serie glitzernder Eis-Schienen vor dir auftaucht. „Nutze jede einzelne davon für den Schlussspurt!“, feuert Nova dich an.',
      'Der Shadow-Grinch schüttelt fassungslos den Kopf: „Wie kann jemand auf blankem Polareis noch stabil lenken?!“ „Übung auf jeder Strecke zwischen Berlin und dem Nordpol!“, rufst du lachend zurück.',
      'Blaue Funken sprühen unter deinen Sohlen, als du den Abstand zum Führerstand endgültig halbierst.',
    ],
    mission: { id: 'm18', label: 'Nutze 4x eine Eis-Schiene', metric: 'ice-rail-hits', target: 4 },
    reward: { coins: 600, fmCoins: 45 },
  },
  {
    day: 19,
    city: 'Winter Wonderland',
    title: 'Der geheime Schneemann-Hinterhalt',
    storyParagraphs: [
      'Zwischen hohen Tannen und Zuckerstangen baut der Grinch eine ganze Festung aus Eisblöcken und grimmigen Schneemännern auf. „Kein Runner kommt an meiner Wintergarde vorbei!“, verkündet er triumphierend.',
      '„Keine Sorge, das Hoverboard regelt das!“, grinst Nova auf deinem Funkkanal. Du schwingst dich auf dein Board und steuerst direkt auf das schmale Gleis zu.',
      'Die Schockwelle fegt den Weg sauber frei und katapultiert dich mitten durch seinen Hinterhalt.',
    ],
    mission: { id: 'm19', label: 'Aktiviere 4x dein Hoverboard', metric: 'hoverboard-uses', target: 4 },
    reward: { coins: 650, hoverboards: 4 },
  },
  {
    day: 20,
    city: 'Winter Wonderland',
    title: 'Schatzsuche im Schneesturm',
    storyParagraphs: [
      'Ein plötzlicher Polar-Schneesturm zieht über die Gleise, doch die goldenen Schleifen der Mystery-Geschenke leuchten weit durch das Schneetreiben. „Jede Box enthält einen Teil des Entschlüsselungs-Codes für den Hauptwaggon!“, erklärt Nova eifrig.',
      '„Im Schneesturm siehst du nicht einmal deine eigenen Sneaker!“, brüllt der Shadow-Grinch gegen den Wind. „Brauche ich nicht, solange die Geschenke leuchten!“, rufst du zurück.',
      'Zielsicher greifst du vier Mystery-Boxen aus dem Sturm und lädst den Code auf Novas Konsole.',
    ],
    mission: { id: 'm20', label: 'Sammle 4 Mystery-Geschenkboxen', metric: 'mystery-boxes', target: 4 },
    reward: { coins: 700, fmCoins: 50 },
  },
  {
    day: 21,
    city: 'Winter Wonderland',
    title: 'Laser-Präzision ohne Münzen',
    storyParagraphs: [
      '„Der Grinch hat die letzte Sicherheitssperre aktiviert!“, warnt Nova mit ernster Stimme. „Ein einziger Funke einer Münze löst jetzt die Notverriegelung am Nordpol-Express aus!“',
      '„Fünfundfünfzig Sekunden perfekte Ruhe — das schaffst du niemals, FM-Runner!“, zischt der Shadow-Grinch. „Beobachte mich genau“, flüsterst du und schaltest alle Ablenkungen ab.',
      'Fast eine ganze Minute lang fliegst du ohne einen einzigen Fehler an jeder Verlockung vorbei.',
    ],
    mission: { id: 'm21', label: 'Überlebe 55s im No-Coin-Modus', metric: 'no-coin-seconds', target: 55 },
    reward: { coins: 750, fmCoins: 55 },
  },
  {
    day: 22,
    city: 'Winter Wonderland',
    title: 'Vollgas vor der Zielgeraden',
    storyParagraphs: [
      'Nur noch zwei Tage bis Heiligabend und die letzte Weiche vor dem Nordpol-Bahnhof kommt in Sicht! Der Shadow-Grinch wirft alle Reserven in den Kessel, sodass der gesamte Schneebahndamm erzittert.',
      '„Alles auf Speed-Rush, jetzt oder nie!“, ruft Nova mit bebender Stimme. „Jetzt hole ich ihn mir!“, rufst du und gehst in den tiefen Sprint.',
      'Wie ein Komet rast du 850 Meter durch das Funkenmeer direkt auf den letzten Waggon zu.',
    ],
    mission: { id: 'm22', label: 'Laufe 850m im Speed-Rush-Modus', metric: 'speed-rush-distance', target: 850 },
    reward: { coins: 800, keys: 3, hoverboards: 3 },
  },
  {
    day: 23,
    city: 'Winter Wonderland',
    title: 'Showdown auf der Lokomotive',
    storyParagraphs: [
      'Kurz vor dem Nordpol-Bahnhof steht der Shadow-Grinch ohne weiteren Ausweg direkt auf der goldenen Lokomotive. „Na gut, FM-Runner, zeig mir auf der langen Schluss-Etappe, dass du den Express wirklich verdient hast!“, ruft er.',
      'Nova aktiviert die Übertragung für das ganze Portal: „Alle am Nordpol schauen jetzt zu!“ „Dann geben wir ihnen ein unvergessliches Finale!“, antwortest du voller Energie.',
      'Mit unermüdlicher Ausdauer knackst du die Marke von tausendzweihundert Metern und bringst die Lokomotive sicher zum Stehen.',
    ],
    mission: { id: 'm23', label: 'Erreiche 1.200m Gesamtdistanz in Runs', metric: 'total-distance', target: 1200 },
    reward: { coins: 900, fmCoins: 75 },
  },
  {
    day: 24,
    city: 'Nordpol-Express',
    title: 'Heiligabend — Der Express kehrt heim!',
    storyParagraphs: [
      'Der goldene Weihnachtsexpress rollt pünktlich um 18:00 Uhr unter strahlenden Nordlichtern zurück in den Nordpol-Bahnhof! Alle Geschenke glänzen unversehrt in den festlich beleuchteten Waggons.',
      'Elf-Technikerin Nova fällt dir jubelnd um den Hals: „Wir haben es geschafft, FM-Runner!“ Selbst der Shadow-Grinch muss schmunzeln, als er eine Tasse heißen Kakao bekommt: „Okay, dieses Rennen war wirklich legendär.“',
      'Frohe Weihnachten in FM Plays V1.2 und viel Spaß mit dem großen Heiligabend-Mega-Geschenk!',
    ],
    mission: { id: 'm24', label: 'Sammle 150 Spiel-Münzen für die große Bescherung', metric: 'classic-coins', target: 150 },
    reward: { coins: 1500, fmCoins: 150, hoverboards: 5, keys: 5, badgeLabel: 'Retter des Weihnachtsexpress' },
  },
];
