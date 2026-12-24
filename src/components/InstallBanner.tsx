import { useEffect, useMemo, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import {
  INSTALL_WEG_KEY,
  INSTALLIERT_KEY,
  erkenneInstallPlattform,
  installHinweisText,
  installUntertitel,
  istAppModus,
  istChromiumBrowser,
  sollInstallStreifenZeigen,
} from '../pwa/install';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function leseSchluessel(schluessel: string): boolean {
  try {
    return window.localStorage.getItem(schluessel) === '1';
  } catch {
    return false;
  }
}

function schreibeSchluessel(schluessel: string): void {
  try {
    window.localStorage.setItem(schluessel, '1');
  } catch {
    // Speicher nicht verfügbar: Streifen bleibt für diese Sitzung verborgen.
  }
}

/** Dezenter, wegklickbarer Streifen „FMPlays als App installieren“ auf der Startseite. */
export function InstallBanner() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const plattform = useMemo(
    () => erkenneInstallPlattform(ua, typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0),
    [ua],
  );
  const chromium = useMemo(() => istChromiumBrowser(ua), [ua]);
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [weggeklickt, setWeggeklickt] = useState(() => typeof window !== 'undefined' && leseSchluessel(INSTALL_WEG_KEY));
  const [installiert, setInstalliert] = useState(() => typeof window !== 'undefined' && leseSchluessel(INSTALLIERT_KEY));
  const [appModus, setAppModus] = useState(
    () =>
      typeof window !== 'undefined' &&
      istAppModus(
        window.matchMedia('(display-mode: standalone)').matches,
        (navigator as Navigator & { standalone?: boolean }).standalone,
      ),
  );
  const [hinweisOffen, setHinweisOffen] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      schreibeSchluessel(INSTALLIERT_KEY);
      setInstalliert(true);
      setPrompt(null);
    };
    const modusAbfrage = window.matchMedia('(display-mode: standalone)');
    const onModus = () => setAppModus(modusAbfrage.matches);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    modusAbfrage.addEventListener?.('change', onModus);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      modusAbfrage.removeEventListener?.('change', onModus);
    };
  }, []);

  const sichtbar = sollInstallStreifenZeigen({
    plattform,
    appModus,
    weggeklickt,
    installiert,
    promptBereit: prompt !== null,
    chromium,
  });
  if (!sichtbar) return null;

  const handleInstallieren = async () => {
    if (prompt) {
      try {
        await prompt.prompt();
        const wahl = await prompt.userChoice;
        setPrompt(null);
        if (wahl.outcome === 'accepted') {
          schreibeSchluessel(INSTALLIERT_KEY);
          setInstalliert(true);
        }
        return;
      } catch {
        setPrompt(null);
      }
    }
    setHinweisOffen(true);
  };

  const handleWeg = () => {
    schreibeSchluessel(INSTALL_WEG_KEY);
    setWeggeklickt(true);
  };

  return (
    <section
      aria-label="FMPlays als App installieren"
      data-testid="install-streifen"
      className="rounded-xl border border-sky-400/25 bg-gradient-to-r from-[#0e2038] via-[#0b1628] to-[#08101c] px-3.5 py-2.5 shadow-lg sm:px-4"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-300/50 bg-gradient-to-br from-sky-400 to-cyan-200 text-[#08101c]">
          {plattform === 'ios' ? <Share className="h-4 w-4" /> : <Download className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-extrabold text-white sm:text-sm">FMPlays als App installieren</p>
          <p className="text-[11px] leading-snug text-slate-300 sm:text-xs" data-testid="install-untertitel">
            {installUntertitel(plattform)}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleInstallieren()}
            data-testid="install-knopf"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-sky-400 px-3.5 py-1.5 text-xs font-extrabold text-[#08101c] transition-colors hover:bg-sky-300"
          >
            <Download className="h-3.5 w-3.5" />
            Installieren
          </button>
          <button
            type="button"
            onClick={handleWeg}
            aria-label="Installations-Hinweis schließen"
            data-testid="install-schliessen"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-[#132238] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      {hinweisOffen && (
        <p className="mt-2 rounded-lg border border-sky-400/20 bg-[#08101c] px-3 py-2 text-[11px] leading-snug text-sky-100" data-testid="install-hinweis">
          {installHinweisText(plattform)}
        </p>
      )}
    </section>
  );
}
