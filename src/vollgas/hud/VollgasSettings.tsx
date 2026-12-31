import { useState } from 'react';
import { VOLLGAS_VERSION } from '../shared/constants.ts';

export type SettingsTab = 'fahren' | 'audio' | 'steuerung' | 'barrierefreiheit' | 'ueber';

interface VollgasSettingsProps {
  muted: boolean;
  dynamic: boolean;
  reduced: boolean;
  tiltOn: boolean;
  tiltPossible: boolean;
  fullscreen: boolean;
  fullscreenSupported: boolean;
  onToggleMute: () => void;
  onToggleDynamic: () => void;
  onToggleReduced: () => void;
  onToggleTilt: () => void;
  onToggleFullscreen: () => void;
  onReset: () => void;
  onDone: () => void;
}

const TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: 'fahren', label: 'Fahren' },
  { id: 'audio', label: 'Audio' },
  { id: 'steuerung', label: 'Steuerung' },
  { id: 'barrierefreiheit', label: 'Barrierefreiheit' },
  { id: 'ueber', label: 'Über / Credits' },
];

interface SwitchRowProps {
  testId: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}

function SwitchRow({ testId, label, hint, checked, disabled, onChange }: SwitchRowProps) {
  return (
    <div className="vg-row">
      <div className="min-w-0">
        <p className="text-[15px] font-semibold leading-tight">{label}</p>
        <p className="mt-1 max-w-[60ch] text-[13px]" style={{ color: '#a8ada3' }}>{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        data-testid={testId}
        onClick={onChange}
        className="vg-toggle"
      />
    </div>
  );
}

/** Einstellungen als Zeilen mit echten Schaltern. Jede Änderung wirkt sofort und wird automatisch gespeichert. */
export function VollgasSettings({
  muted,
  dynamic,
  reduced,
  tiltOn,
  tiltPossible,
  fullscreen,
  fullscreenSupported,
  onToggleMute,
  onToggleDynamic,
  onToggleReduced,
  onToggleTilt,
  onToggleFullscreen,
  onReset,
  onDone,
}: VollgasSettingsProps) {
  const [tab, setTab] = useState<SettingsTab>('fahren');

  return (
    <div data-testid="vollgas-settings" className="min-w-0">
      <p className="vg-label" style={{ color: '#c6a15b' }}>Einstellungen</p>
      <h2 className="vg-display mt-1 text-[28px] leading-none sm:text-[34px]">Alles so, wie du fährst</h2>

      <div className="vg-scroll mt-4 flex gap-5 overflow-x-auto border-b" style={{ borderColor: '#2f3b34' }} role="tablist" aria-label="Einstellungen">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} data-testid={`vollgas-settings-tab-${t.id}`} className="vg-tab" onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="max-w-3xl">
        {tab === 'fahren' && (
          <div>
            <SwitchRow
              testId="vollgas-setting-dynamic"
              label="Dynamische Tageszeit"
              hint="Die Tageszeit läuft langsam weiter und wechselt zwischen Tag, Abend und Nacht. Aus heißt: feste Stimmung."
              checked={dynamic}
              onChange={onToggleDynamic}
            />
            <p className="mt-3 max-w-[60ch] text-[13px]" style={{ color: '#a8ada3' }}>
              Stimmung und Wetter wechselst du im Reiter Fahren über die vier Felder Tag, Abend, Nacht und Regen. Eine feste Auswahl schaltet die dynamische Tageszeit aus.
            </p>
          </div>
        )}

        {tab === 'audio' && (
          <div>
            <SwitchRow
              testId="vollgas-setting-sound"
              label="Ton"
              hint="Motorsound, Reifen, Umgebung und Rennen. Wirkt sofort und bleibt gespeichert."
              checked={!muted}
              onChange={onToggleMute}
            />
          </div>
        )}

        {tab === 'steuerung' && (
          <div>
            <SwitchRow
              testId="vollgas-setting-tilt"
              label="Bewegungssensor"
              hint={tiltPossible ? 'Lenken durch Neigen des Geräts. Der Browser fragt beim Einschalten nach der Erlaubnis.' : 'Auf diesem Gerät nicht verfügbar. Der Schalter ist deshalb gesperrt.'}
              checked={tiltOn}
              disabled={!tiltPossible}
              onChange={onToggleTilt}
            />
            <SwitchRow
              testId="vollgas-setting-fullscreen"
              label="Vollbild"
              hint={fullscreenSupported ? 'Das Spiel füllt den ganzen Bildschirm. Mit Escape geht es zurück.' : 'Vollbild wird in diesem Browser nicht unterstützt.'}
              checked={fullscreen}
              disabled={!fullscreenSupported}
              onChange={onToggleFullscreen}
            />
            <p className="mt-3 max-w-[60ch] text-[13px]" style={{ color: '#a8ada3' }}>
              Tastatur am PC: W fährt, S bremst, A und D lenken, Leertaste zieht die Handbremse, R setzt am Startpunkt zurück, C wechselt die Kamera.
            </p>
          </div>
        )}

        {tab === 'barrierefreiheit' && (
          <div>
            <SwitchRow
              testId="vollgas-setting-reduced"
              label="Ruhige Fahrt"
              hint="Blendet die weißen Tempolinien bei hoher Geschwindigkeit aus. Gut bei Bewegungsempfindlichkeit."
              checked={reduced}
              onChange={onToggleReduced}
            />
          </div>
        )}

        {tab === 'ueber' && (
          <div className="space-y-4 py-4 text-sm" data-testid="vollgas-credits">
            <div>
              <p className="vg-label" style={{ color: '#c6a15b' }}>Version</p>
              <p className="vg-display mt-1 text-2xl">VOLLGAS {VOLLGAS_VERSION}</p>
            </div>
            <div>
              <p className="vg-label" style={{ color: '#c6a15b' }}>Fahrzeugmodelle</p>
              <p className="mt-1 max-w-[60ch]" style={{ color: '#a8ada3' }}>
                14 Pkw und zwei Motorräder von vinish.dev (https://vinish.dev/free-3d-models/), Lizenz CC BY 4.0. Für das Spiel bearbeitet:
                Texturen auf 1024 Pixel verkleinert, WebP, Meshopt-Kompression, zweite Sparstufe mit 512 Pixel und weniger Dreiecken.
                Namen im Spiel sind erfunden, die Modelle tragen keine Markenlogos.
              </p>
              <p className="mt-2 max-w-[60ch]" style={{ color: '#a8ada3' }}>
                Pickup und Van: „Fiat Toro“ von FreshCanidae1571 über pedrosoandre/carros und „Mercedes Vito“ von solid3DDD über Open3DWorld, beide CC BY 4.0,
                bearbeitet wie oben. Die Fahrzeugnamen im Spiel lauten Lore Pickup und Kasten 9.
              </p>
            </div>
            <div>
              <p className="vg-label" style={{ color: '#c6a15b' }}>Stadt, Texturen, Ton</p>
              <p className="mt-1 max-w-[60ch]" style={{ color: '#a8ada3' }}>
                Straßen- und Fassadentexturen von Poly Haven (CC0), Himmel als HDRI, Motoren- und Umgebungston lizenzfrei aufgenommen.
                Die vollständige Liste steht in der Datei CREDITS.md im Projekt.
              </p>
            </div>
            <div>
              <p className="vg-label" style={{ color: '#c6a15b' }}>Schriften</p>
              <p className="mt-1 max-w-[60ch]" style={{ color: '#a8ada3' }}>
                Barlow und Barlow Condensed (SIL Open Font License 1.1). Wenn keine Verbindung besteht, nutzt das Spiel die Systemschrift.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="mt-6 flex items-center justify-between gap-3 border-t pt-4" style={{ borderColor: '#2f3b34' }}>
        <button type="button" data-testid="vollgas-settings-reset" onClick={onReset} className="vg-btn vg-btn-text">
          Zurücksetzen
        </button>
        <button type="button" data-testid="vollgas-settings-done" onClick={onDone} className="vg-btn vg-btn-primary">
          Fertig
        </button>
      </div>
    </div>
  );
}
