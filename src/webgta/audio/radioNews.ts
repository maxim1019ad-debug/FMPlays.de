/**
 * Reine Logik für den Nachrichten- und Labersender im Autoradio (ohne DOM/Web Audio):
 * Meldungen aus Neon Bay, Wetter von heute, Auswahl ohne Wiederholung, kurze
 * Sprachansage über die Browser-Sprachausgabe (wenn vorhanden) und der
 * Fahndungs-Faktor (Radio wird bei Fahndung leiser bzw. aus).
 */

export type WeatherNewsKind = 'clear' | 'cloudy' | 'rain' | 'thunderstorm' | 'fog' | 'snow';

export type NewsTopic =
  | 'weather'
  | 'accident'
  | 'heist'
  | 'race'
  | 'construction'
  | 'police'
  | 'festival'
  | 'talk';

export interface RadioNewsItem {
  readonly id: string;
  readonly topic: NewsTopic;
  readonly headline: string;
  readonly text: string;
}

/** Wetter von heute, passend zur aktuellen Wetterlage im Spiel. */
export function weatherNewsText(kind: string | null | undefined): string {
  switch (kind) {
    case 'rain':
      return 'Über Neon Bay regnet es heute immer wieder. Auf den Straßen ist es glatt, bitte langsamer fahren und Licht an.';
    case 'thunderstorm':
      return 'Gewitter über Neon Bay. Der Wetterdienst warnt vor Starkregen und Blitzeinschlägen – bleibt nach Möglichkeit drinnen.';
    case 'snow':
      return 'In Neon Bay schneit es. Die Straßen sind rutschig, der Winterdienst streut, und auf den Bergen liegt Neuschnee.';
    case 'fog':
      return 'Dichter Nebel über der Bucht und im Hafen. Sicht unter fünfzig Metern – bitte Abstand halten und Nebelscheinwerfer an.';
    case 'cloudy':
      return 'Heute zieht es über Neon Bay zu, es bleibt aber trocken. Höchstwerte um vierzehn Grad, abends kühlt es ab.';
    case 'clear':
    default:
      return 'Heute bleibt es über Neon Bay trocken und sonnig. Zwanzig Grad, leichter Wind von See – perfektes Wetter für eine Spritztour.';
  }
}

/** Feste Meldungen; die Wetter-Meldung wird zur Laufzeit aus der Wetterlage gebaut. */
export const NEWS_ITEMS: readonly RadioNewsItem[] = [
  {
    id: 'weather',
    topic: 'weather',
    headline: 'Das Wetter in Neon Bay',
    text: 'Heute bleibt es über Neon Bay trocken und sonnig. Zwanzig Grad, leichter Wind von See.',
  },
  {
    id: 'accident-kronenallee',
    topic: 'accident',
    headline: 'Unfall auf der Kronenallee',
    text: 'Auf der Kronenallee ist es heute Morgen zu einem Unfall gekommen. Zwei Autos stießen an der Kreuzung zusammen, ein Fahrer wurde leicht verletzt. Die Polizei bittet, den Bereich weiträumig zu umfahren.',
  },
  {
    id: 'heist-altstadt',
    topic: 'heist',
    headline: 'Einbruch in der Altstadt',
    text: 'In der Altstadt haben Unbekannte über Nacht ein Juweliergeschäft ausgeraubt. Die Täter verschwanden mit der Beute in einem dunklen Fluchtwagen. Wer etwas gesehen hat, soll sich bei der Polizei melden.',
  },
  {
    id: 'race-harbor',
    topic: 'race',
    headline: 'Rennen am Hafen',
    text: 'Am Hafenkai steigt heute Abend wieder ein illegales Straßenrennen. Anwohner beschweren sich über Lärm und blockierte Zufahrten. Die Polizei kündigte Kontrollen an.',
  },
  {
    id: 'construction-palmenallee',
    topic: 'construction',
    headline: 'Baustelle auf der Palmenallee',
    text: 'Auf der Palmenallee wird weiter gebaut. Eine Spur ist gesperrt, es kann zu Stau kommen. Bitte auf die Umleitung achten.',
  },
  {
    id: 'police-zeugen',
    topic: 'police',
    headline: 'Polizei sucht Zeugen',
    text: 'Die Polizei von Neon Bay bittet um Hinweise zu mehreren Einbrüchen im Kronenviertel. Zeugen können sich rund um die Uhr an der Wache melden.',
  },
  {
    id: 'talk-kiez',
    topic: 'talk',
    headline: 'Stadtgeflüster aus dem Kiez',
    text: 'Im Kiez am Hafen wird gemunkelt, dass ein gewisser Schraube auf dem Eisenkai alles ankauft, was vier Räder hat. Wir sagen nur: Augen auf beim Autoverkauf.',
  },
  {
    id: 'talk-spaeti',
    topic: 'talk',
    headline: 'Laberstunde am Mikrofon',
    text: 'Und jetzt das Wichtigste vom Tag: Der Kaffee im Café Palmenhof ist heiß, der Hotdog am Markt ist gut, und wer nachts an der Promenade parkt, zahlt doppelt. Wir sind gleich wieder da.',
  },
];

/** Anzahl der Meldungen in einer Sendung (2–3 wechseln sich ab). */
export const TALK_SEGMENTS_PER_SHOW = 3;

/** Baut die aktuelle Meldung für einen Schritt (Wetter folgt der Wetterlage). */
export function newsItemAt(
  step: number,
  options?: { weatherKind?: string | null; festivalHeadline?: string | null },
): RadioNewsItem {
  const festivalHeadline = (options?.festivalHeadline ?? '').trim();
  // Jahreszeit-Fest (ab v9.1): eine wechselnde Zeile im Nachrichtensender, solange es steigt.
  const items: readonly RadioNewsItem[] = festivalHeadline
    ? [
        ...NEWS_ITEMS,
        {
          id: 'festival',
          topic: 'festival',
          headline: 'Fest in Neon Bay',
          text: festivalHeadline,
        },
      ]
    : NEWS_ITEMS;
  const count = items.length;
  const raw = Number.isFinite(step) ? Math.floor(step) : 0;
  const index = ((raw % count) + count) % count;
  const base = items[index]!;
  if (base.topic === 'weather') {
    return { ...base, text: weatherNewsText(options?.weatherKind ?? 'clear') };
  }
  return base;
}

/**
 * Wählt die nächste Meldung. Aufeinanderfolgende Schritte ergeben verschiedene
 * Meldungen; nach einem vollen Umlauf beginnt die Reihe wieder von vorn.
 */
export function pickNewsItem(
  step: number,
  options?: { weatherKind?: string | null; festivalHeadline?: string | null },
): RadioNewsItem {
  return newsItemAt(step, options);
}

/** Faktoren für die Radio-Lautstärke bei Fahndung: 0 Sterne 1, 1–2 Sterne leise, ab 3 aus. */
export function radioWantedFactor(level: number): number {
  const stars = Number.isFinite(level) ? Math.max(0, Math.min(5, Math.round(level))) : 0;
  if (stars <= 0) return 1;
  if (stars <= 2) return 0.35;
  return 0;
}

export interface RadioTargetInput {
  inVehicle: boolean;
  muted: boolean;
  paused: boolean;
  wantedLevel: number;
}

/** Ziel-Pegel des Autoradios (0 = aus). Aussteigen schaltet das Radio aus. */
export function radioTargetLevel(input: RadioTargetInput): number {
  if (!input.inVehicle || input.muted) return 0;
  const base = input.paused ? 0.4 : 1;
  return base * radioWantedFactor(input.wantedLevel);
}

/** Kurze gesprochene Ansage über die vorhandene Sprachausgabe (Browser), wenn verfügbar. */
export function speakRadioNews(
  text: string,
  options?: { volume?: number; rate?: number },
): boolean {
  const g = globalThis as unknown as {
    speechSynthesis?: { speak?: (u: unknown) => void; cancel?: () => void };
    SpeechSynthesisUtterance?: new (text: string) => {
      lang: string;
      rate: number;
      pitch: number;
      volume: number;
    };
  };
  const synth = g.speechSynthesis;
  const Utter = g.SpeechSynthesisUtterance;
  if (!synth || typeof synth.speak !== 'function' || typeof Utter !== 'function') return false;
  const clean = (text ?? '').trim();
  if (!clean) return false;
  try {
    synth.cancel?.();
    const utterance = new Utter(clean);
    utterance.lang = 'de-DE';
    utterance.rate = options?.rate ?? 1.05;
    utterance.pitch = 0.95;
    const volume = options?.volume ?? 0.9;
    utterance.volume = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0.9;
    synth.speak(utterance);
    return true;
  } catch {
    // Sprachausgabe ist optional; der Untertitel bleibt sichtbar.
    return false;
  }
}

/** Bricht eine laufende Ansage ab (Senderwechsel, Aussteigen, Stumm, Pause). */
export function cancelRadioSpeech(): void {
  const g = globalThis as unknown as { speechSynthesis?: { cancel?: () => void } };
  try {
    g.speechSynthesis?.cancel?.();
  } catch {
    // Keine Sprachausgabe vorhanden.
  }
}
