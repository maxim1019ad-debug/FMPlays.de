import { useEffect, useState } from 'react';
import { Download, Gamepad2, MonitorDown, Play, Snowflake } from 'lucide-react';
import groessen from '../data/downloadGroessen.json';
import desktopPakete from '../data/desktopPakete.json';
import { gelisteteDownloads } from '../data/games';
import { PORTAL_VERSION } from '../utils/portalLogic';

interface Groesse {
  bytes: number;
  text: string;
}

const GROESSEN = groessen as unknown as Record<string, Groesse>;
const PC_PAKETE = desktopPakete as unknown as Record<'installer' | 'portable', Groesse & {file: string}>;

export function DownloadSeite() {
  const spiele = gelisteteDownloads(import.meta.env as unknown as Record<string, string | undefined>);
  const pcDateien = [PC_PAKETE.installer?.file, PC_PAKETE.portable?.file].filter((f): f is string => Boolean(f));
  const [pcDa, setpcDa] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let aktiv = true;
    for (const datei of pcDateien) {
      fetch(`/downloads/${datei}`, {method: 'HEAD'})
        .then((r) => {
          if (aktiv) setpcDa((alt) => ({...alt, [datei]: r.ok}));
        })
        .catch(() => {});
    }
    return () => {
      aktiv = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const installerDa = Boolean(PC_PAKETE.installer && pcDa[PC_PAKETE.installer.file]);
  const portableDa = Boolean(PC_PAKETE.portable && pcDa[PC_PAKETE.portable.file]);
  const pcHaupt = installerDa ? PC_PAKETE.installer : portableDa ? PC_PAKETE.portable : null;

  return (
    <div className="min-h-screen bg-[#08101c] text-white">
      <header className="sticky top-0 z-40 border-b border-sky-400/20 bg-[#0b1524]/95">
        <div className="mx-auto flex h-14 max-w-[1100px] items-center justify-between gap-3 px-4 sm:px-6">
          <a href="/" className="flex items-center gap-2 text-left no-underline" aria-label="FMPlays Startseite">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-300/60 bg-gradient-to-br from-sky-400 to-cyan-200 text-[#08101c] shadow-sm">
              <Snowflake className="h-4 w-4 stroke-[2.4]" />
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight text-white">FMPlays.de</span>
          </a>
          <nav aria-label="Seitennavigation" className="flex items-center gap-1 text-xs font-bold">
            <a href="/" className="rounded-lg px-3 py-2 text-slate-300 no-underline transition-colors hover:bg-[#132238] hover:text-white">
              Spiele
            </a>
            <a
              href="/downloads"
              aria-current="page"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-3 py-2 text-[#08101c] no-underline"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1100px] px-4 py-8 sm:px-6 sm:py-10">
        <section className="mb-8 max-w-2xl">
          <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-sky-300">FMPlays als App</p>
          <h1 className="font-display mb-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Spiele herunterladen
          </h1>
          <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
            Am einfachsten installierst du FMPlays einmal als App – dann sind alle Spiele an einem Ort, und neue Spiele
            kommen automatisch dazu. Wenn du lieber einzelne Spiele als Ordner willst, findest du die ZIP-Dateien weiter
            unten.
          </p>
        </section>

        <section
          aria-label="FMPlays als App installieren"
          data-testid="downloads-app-block"
          className="mb-10 rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-5 shadow-xl sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-white">FMPlays als App</h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-300">
                Einmal installieren, App-Symbol „FMPlays“ auf dem Gerät – und alle Spiele direkt starten.
              </p>
            </div>
            <a
              href="/"
              data-testid="downloads-app-oeffnen"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-5 py-2.5 text-sm font-extrabold text-[#08101c] no-underline shadow-lg shadow-sky-500/20 transition-transform hover:scale-[1.02] active:scale-[0.99]"
            >
              <Play className="h-4 w-4 fill-current" />
              Portal öffnen
            </a>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-sky-400/20 bg-[#08101c]/70 p-4">
              <p className="mb-1 text-xs font-extrabold uppercase tracking-wide text-sky-300">PC</p>
              <p className="text-sm leading-relaxed text-slate-200">
                Chrome oder Edge öffnen, dann oben in der Adressleiste auf das{' '}
                <strong className="font-bold text-white">Installationssymbol</strong> klicken und „Installieren“ wählen.
              </p>
              <p className="mt-1.5 text-xs text-slate-400">
                Alternativ: Browser-Menü → „App installieren“ (bzw. „Diese Seite als App installieren“).
              </p>
            </div>
            <div className="rounded-xl border border-sky-400/20 bg-[#08101c]/70 p-4">
              <p className="mb-1 text-xs font-extrabold uppercase tracking-wide text-sky-300">Handy</p>
              <p className="text-sm leading-relaxed text-slate-200">
                <strong className="font-bold text-white">Android:</strong> im Browser-Menü „Installieren“ bzw. „App
                installieren“ wählen.
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                <strong className="font-bold text-white">iPhone:</strong> Teilen → Zum Startbildschirm.
              </p>
            </div>
          </div>
        </section>

        {pcHaupt && (
        <section
          aria-label="FMPlays für den PC"
          data-testid="downloads-pc-block"
          className="mb-10 rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-5 shadow-xl sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-white">
                FMPlays für den PC (alle Spiele, offline)
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-300">
                Das ganze Portal als Windows-Programm mit Menü und allen Spielen. Einmal installieren oder als Ordner
                starten – die Spiele laufen offline, ohne Browser und ohne Internet.
              </p>
            </div>
            <a
              href={`/downloads/${pcHaupt.file}`}
              download
              data-testid="downloads-pc-installer"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-5 py-3 text-sm font-extrabold text-[#08101c] no-underline shadow-lg shadow-sky-500/20 transition-transform hover:scale-[1.02] active:scale-[0.99]"
            >
              <Download className="h-4 w-4" />
              Für Windows herunterladen
            </a>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {installerDa && PC_PAKETE.installer && (
              <div className="rounded-xl border border-sky-400/20 bg-[#08101c]/70 p-4">
                <p className="mb-1 text-xs font-extrabold uppercase tracking-wide text-sky-300">Installer</p>
                <p className="text-sm leading-relaxed text-slate-200">
                  <strong className="font-bold text-white">{PC_PAKETE.installer.file}</strong> ·{' '}
                  <span data-testid="downloads-pc-installer-groesse">{PC_PAKETE.installer.text}</span>
                </p>
                <p className="mt-1.5 text-xs text-slate-400">Doppelklicken, installieren und FMPlays über das Startmenü öffnen.</p>
              </div>
            )}
            {portableDa && PC_PAKETE.portable && (
              <div className="rounded-xl border border-sky-400/20 bg-[#08101c]/70 p-4">
                <p className="mb-1 text-xs font-extrabold uppercase tracking-wide text-sky-300">Tragbarer Ordner (ZIP)</p>
                <p className="text-sm leading-relaxed text-slate-200">
                  <strong className="font-bold text-white">{PC_PAKETE.portable.file}</strong> ·{' '}
                  <span data-testid="downloads-pc-portable-groesse">{PC_PAKETE.portable.text}</span>
                </p>
                <p className="mt-1.5 text-xs text-slate-400">
                  Entpacken und die Datei <strong className="font-bold text-slate-200">FMPlays.exe</strong> doppelklicken.
                </p>
              </div>
            )}
          </div>
        </section>
        )}

        <section className="mb-6 max-w-2xl">
          <h2 className="font-display text-2xl font-extrabold tracking-tight text-white">
            Oder als einzelne Spiele herunterladen
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300 sm:text-base">
            Jedes Spiel von FMPlays.de gibt es auch als eigenen Ordner für den PC. ZIP herunterladen, entpacken und dann im
            Ordner die <strong className="font-bold text-white">Startdatei doppelklicken</strong> (Windows:{' '}
            <strong className="font-bold text-white">Spiel starten.bat</strong>, Mac:{' '}
            <strong className="font-bold text-white">Spiel starten.command</strong>). Das Spiel startet im Browser – ohne
            Installation und ohne Server.
          </p>
        </section>

        {spiele.length === 0 ? (
          <p className="rounded-2xl border border-sky-400/20 bg-[#0d1726] p-6 text-sm text-slate-300">
            Gerade ist kein Spiel zum Herunterladen verfügbar.
          </p>
        ) : (
          <div className="grid gap-5 md:grid-cols-2" data-testid="download-liste">
            {spiele.map((spiel) => {
              const zip = spiel.download!.zipFile;
              const groesse = GROESSEN[zip];
              return (
                <article
                  key={spiel.id}
                  data-testid={`download-karte-${spiel.id}`}
                  className="flex flex-col rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-5 shadow-xl sm:p-6"
                >
                  <div className="mb-3 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-sky-400/30 bg-[#08101c] px-2 py-0.5 text-[10px] font-bold text-sky-200">
                      <Gamepad2 className="h-3.5 w-3.5" />
                      Browserspiel
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/30 bg-emerald-950/40 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                      <MonitorDown className="h-3.5 w-3.5" />
                      Offline spielbar
                    </span>
                  </div>
                  <h2 className="font-display mb-2 text-2xl font-extrabold tracking-tight text-white">{spiel.name}</h2>
                  <p className="mb-5 flex-1 text-sm leading-relaxed text-slate-300">{spiel.tagline}</p>

                  <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                    <a
                      href={`/downloads/${zip}`}
                      download
                      data-testid={`download-${spiel.id}`}
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-5 py-3 text-sm font-extrabold text-[#08101c] no-underline shadow-lg shadow-sky-500/20 transition-transform hover:scale-[1.02] active:scale-[0.99]"
                    >
                      <Download className="h-4 w-4" />
                      Herunterladen
                    </a>
                    <a
                      href={spiel.playPath}
                      data-testid={`play-${spiel.id}`}
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-sky-400/35 bg-[#122033] px-5 py-3 text-sm font-extrabold text-sky-100 no-underline transition-colors hover:bg-[#192d47]"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Im Browser spielen
                    </a>
                  </div>
                  <p className="mt-3 text-xs text-slate-400" data-testid={`size-${spiel.id}`}>
                    ZIP-Datei, {groesse ? groesse.text : 'ca. wenige MB'}, für Windows, macOS und Linux
                  </p>
                </article>
              );
            })}
          </div>
        )}

        <p className="mt-8 text-center text-xs text-slate-500">
          <a href="/" className="text-slate-400 no-underline hover:underline">
            FMPlays.de
          </a>{' '}
          · Version {PORTAL_VERSION}
        </p>
      </main>
    </div>
  );
}
