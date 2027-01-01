import { useState } from 'react';
import { Check, Maximize, Minimize, RotateCcw, Star } from 'lucide-react';
import { VOLLGAS_TITLE, VOLLGAS_VERSION } from '../shared/constants.ts';
import { formatMoney } from '../sim/missions.ts';
import type { Garage } from '../sim/garage.ts';
import { statsFor, tuningFor, tuningSummary, type TuningStore } from '../sim/tuning.ts';
import { conditionFor, type DamageStore } from '../sim/damage.ts';
import {
  VEHICLES,
  formatLength,
  formatTopSpeed,
  formatWeight,
  getVehicle,
  vehicleRenderUrl,
  type MoodId,
  type VehicleId,
} from '../sim/vehicles.ts';
import { VollgasAutohaus } from './VollgasAutohaus.tsx';
import { VollgasSettings } from './VollgasSettings.tsx';
import type { ControlBindings } from '../controls/input.ts';

export type VollgasMenuMode = 'start' | 'pause';
type MenuTab = 'autohaus' | 'garage' | 'fahren' | 'einstellungen';

interface VollgasMenuProps {
  mode: VollgasMenuMode;
  vehicleId: VehicleId;
  mood: MoodId;
  dynamic: boolean;
  touch: boolean;
  tiltOn: boolean;
  tiltPossible: boolean;
  fullscreen: boolean;
  fullscreenSupported: boolean;
  reduced: boolean;
  assist: boolean;
  muted: boolean;
  volume: number;
  bindings: ControlBindings;
  onVolumeChange: (volume: number) => void;
  onBindingsChange: (bindings: ControlBindings) => void;
  onSelectVehicle: (id: VehicleId) => void;
  onSelectMood: (mood: MoodId) => void;
  onToggleDynamic: () => void;
  onToggleAssist: () => void;
  onToggleReduced: () => void;
  onToggleMute: () => void;
  onToggleTilt: () => void;
  onToggleFullscreen: () => void;
  onStart: () => void;
  onReset: () => void;
  onResetSettings: () => void;
  money: number;
  stars: number;
  onOpenMissions: () => void;
  /** Fahrzeuge im Besitz (Startfahrzeug plus gekaufte). */
  owned: VehicleId[];
  garage: Garage;
  tuning: TuningStore;
  damage: DamageStore;
  testDrive: { vehicleId: VehicleId; timeLeft: number } | null;
  dealerNotice: string | null;
  onBuy: (id: VehicleId) => void;
  onTestDrive: (id: VehicleId) => void;
  onEndTestDrive: () => void;
  onDriveVehicle: (id: VehicleId) => void;
  onOpenWorkshop: () => void;
}

const MOODS: Array<{ id: MoodId; label: string }> = [
  { id: 'day', label: 'Tag' },
  { id: 'evening', label: 'Abend' },
  { id: 'night', label: 'Nacht' },
  { id: 'rain', label: 'Regen' },
];

/** Showroom-Menü: Fahrzeug groß auf hellem Studio-Boden, ruhige Flächen, harte Kanten. */
export function VollgasMenu({
  mode,
  vehicleId,
  mood,
  dynamic,
  touch,
  tiltOn,
  tiltPossible,
  fullscreen,
  fullscreenSupported,
  reduced,
  assist,
  muted,
  volume,
  bindings,
  onVolumeChange,
  onBindingsChange,
  onSelectVehicle,
  onSelectMood,
  onToggleDynamic,
  onToggleAssist,
  onToggleReduced,
  onToggleMute,
  onToggleTilt,
  onToggleFullscreen,
  onStart,
  onReset,
  onResetSettings,
  money,
  stars,
  onOpenMissions,
  owned,
  garage,
  tuning,
  damage,
  testDrive,
  dealerNotice,
  onBuy,
  onTestDrive,
  onEndTestDrive,
  onDriveVehicle,
  onOpenWorkshop,
}: VollgasMenuProps) {
  const isPause = mode === 'pause';
  const [tab, setTab] = useState<MenuTab>('fahren');
  const activeVehicle = getVehicle(vehicleId);
  const data = statsFor(tuning, vehicleId);
  const activeCar = tuningFor(tuning, vehicleId);
  const activeCondition = conditionFor(damage, vehicleId);
  const garageIds = garage.owned;
  void owned;

  return (
    <div
      data-testid="vollgas-menu"
      data-menu-mode={mode}
      className="vg-ui absolute inset-0 z-40 overflow-y-auto"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
      }}
    >
      <div className="mx-auto w-full max-w-6xl">
        {/* Kopfzeile mit Wortmarke und Tabs */}
        <header className="border-b" style={{ borderColor: '#2f3b34' }}>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pb-2">
            <div className="flex items-baseline gap-2">
              <span className="vg-display text-[28px] leading-none tracking-wide sm:text-[32px]">
                VOLL<span style={{ color: '#c6a15b' }}>GAS</span>
              </span>
              <span data-testid="vollgas-menu-version" className="vg-num text-xs font-semibold" style={{ color: '#c6a15b' }}>{VOLLGAS_VERSION}</span>
            </div>
            <div className="ml-auto flex items-center gap-4 text-sm">
              <span data-testid="vollgas-menu-money" className="vg-num font-semibold">{formatMoney(money)}</span>
              <span className="inline-flex items-center gap-1.5" style={{ color: '#a8ada3' }}>
                <Star className="h-4 w-4" strokeWidth={1.75} style={{ color: '#c6a15b' }} />
                <span className="vg-num font-semibold" style={{ color: '#f3efe4' }}>{stars}</span>
              </span>
              <button
                type="button"
                onClick={onToggleFullscreen}
                disabled={!fullscreenSupported}
                aria-label={fullscreen ? 'Vollbild beenden' : 'Vollbild'}
                className="grid h-11 w-11 place-items-center rounded-md border disabled:opacity-40"
                style={{ borderColor: '#4a574f' }}
              >
                {fullscreen ? <Minimize className="h-5 w-5" strokeWidth={1.75} /> : <Maximize className="h-5 w-5" strokeWidth={1.75} />}
              </button>
            </div>
          </div>
          <nav className="vg-scroll -mb-px flex gap-6 overflow-x-auto" aria-label="Menü">
            {([
              ['autohaus', 'Autohaus'],
              ['garage', 'Garage'],
              ['fahren', isPause ? 'Pause' : 'Fahren'],
              ['einstellungen', 'Einstellungen'],
            ] as Array<[MenuTab, string]>).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                data-testid={`vollgas-menu-tab-${id}`}
                className="vg-tab"
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </nav>
        </header>

        <div className="pt-5 sm:pt-7">
          {tab === 'autohaus' && (
            <VollgasAutohaus
              money={money}
              stars={stars}
              garage={garage}
              tuning={tuning}
              testDrive={testDrive}
              notice={dealerNotice}
              onBuy={onBuy}
              onTestDrive={onTestDrive}
              onEndTestDrive={onEndTestDrive}
              onDrive={onDriveVehicle}
              onOpenWorkshop={onOpenWorkshop}
            />
          )}

          {tab === 'garage' && (
            <div>
              <p className="vg-label" style={{ color: '#c6a15b' }}>Garage</p>
              <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
                <h2 className="vg-display text-[28px] leading-none sm:text-[34px]">Deine Fahrzeuge</h2>
                <span className="vg-num text-sm" style={{ color: '#a8ada3' }} data-testid="vollgas-menu-owned-count">{garageIds.length}/{VEHICLES.length}</span>
              </div>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {garageIds.map((id) => {
                  const v = getVehicle(id);
                  const isActive = garage.active === id;
                  const st = statsFor(tuning, id);
                  const car = tuningFor(tuning, id);
                  const condition = conditionFor(damage, id);
                  return (
                    <article key={id} data-testid={`vollgas-menu-vehicle-${id}`} className="vg-card overflow-hidden" style={{ outline: isActive ? '1px solid #c6a15b' : undefined }}>
                      <div className="vg-studio aspect-[10/7] w-full overflow-hidden">
                        <img src={vehicleRenderUrl(v)} alt={v.name} className="h-full w-full object-contain" draggable={false} />
                      </div>
                      <div className="p-4">
                        <p className="vg-label" style={{ color: '#c6a15b' }}>{v.vehicleClass}</p>
                        <h3 className="vg-display text-[24px] leading-tight">{v.name}</h3>
                        <div className="vg-num mt-2 grid grid-cols-3 gap-2 border-t pt-3 text-sm" style={{ borderColor: '#2f3b34' }}>
                          <span><span className="vg-label block">PS</span>{st.tuned.ps}</span>
                          <span><span className="vg-label block">0-100</span>{st.zeroTuned.toFixed(1).replace('.', ',')} s</span>
                          <span><span className="vg-label block">Vmax</span>{formatTopSpeed(st.tuned)}</span>
                        </div>
                        <p data-testid={`vollgas-menu-vehicle-tuning-${id}`} className="mt-2 truncate text-[11px] font-semibold" style={{ color: '#c6a15b' }}>
                          Werkstatt: {tuningSummary(car)}
                        </p>
                        <p
                          data-testid={`vollgas-menu-vehicle-damage-${id}`}
                          data-condition={condition}
                          className="mt-0.5 text-[11px] font-bold"
                          style={{ color: condition >= 80 ? '#8fa66c' : condition >= 50 ? '#c6a15b' : '#d46a5a' }}
                        >
                          Zustand: {condition} %{condition < 25 ? ' · stark beschädigt' : condition < 50 ? ' · beschädigt' : ''}
                        </p>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          {isActive ? (
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold"><span className="h-2 w-2 rounded-full" style={{ background: '#2f6b4b' }} /> In Garage</span>
                          ) : (
                            <button type="button" onClick={() => onSelectVehicle(id)} className="vg-btn vg-btn-secondary min-h-[44px] px-3 text-xs">In Garage stellen</button>
                          )}
                          <button
                            type="button"
                            data-testid={`vollgas-menu-start-${id}`}
                            onClick={() => {
                              if (!isActive) onSelectVehicle(id);
                              onDriveVehicle(id);
                            }}
                            className="vg-btn vg-btn-primary min-h-[44px] px-4 text-xs"
                          >
                            Losfahren
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
              <p className="mt-5 max-w-[60ch] text-sm" style={{ color: '#a8ada3' }}>
                Weitere Fahrzeuge stehen im Autohaus Kurvenwerk. Gekaufte Fahrzeuge bleiben hier gespeichert, Lacke und Stufen findest du in der Werkstatt.
              </p>
            </div>
          )}

          {tab === 'fahren' && (
            <div data-testid="vollgas-menu-fahren">
              <div className="vg-card overflow-hidden">
                <div className="grid md:grid-cols-[1.45fr_1fr]">
                  <div className="vg-studio aspect-[10/7] w-full overflow-hidden">
                    <img src={vehicleRenderUrl(activeVehicle)} alt={`${activeVehicle.name} im Studio`} data-testid="vollgas-menu-render" className="h-full w-full object-contain" draggable={false} />
                  </div>
                  <div className="flex flex-col p-4 sm:p-6">
                    <p className="vg-label" style={{ color: '#c6a15b' }}>{activeVehicle.vehicleClass} · {isPause ? 'Pause' : 'Bereit'}</p>
                    <h1 className="vg-display mt-1 text-[34px] leading-none sm:text-[42px]">{activeVehicle.name}</h1>
                    <p className="mt-2 max-w-[52ch] text-sm" style={{ color: '#a8ada3' }}>{activeVehicle.tagline}</p>
                    <p data-testid="vollgas-menu-tuning-state" className="mt-1 text-[11px] font-semibold" style={{ color: '#c6a15b' }}>
                      Werkstatt: {tuningSummary(activeCar)}
                    </p>
                    <p
                      data-testid="vollgas-menu-damage-state"
                      data-condition={activeCondition}
                      className="mt-0.5 text-[11px] font-bold"
                      style={{ color: activeCondition >= 80 ? '#8fa66c' : activeCondition >= 50 ? '#c6a15b' : '#d46a5a' }}
                    >
                      Zustand: {activeCondition} %{activeCondition < 100 ? ' · in der Werkstatt reparieren' : ' · Bestzustand'}
                    </p>

                    <dl className="vg-num mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-4 text-sm sm:grid-cols-3" style={{ borderColor: '#2f3b34' }}>
                      <div><dt className="vg-label">PS</dt><dd className="font-semibold">{data.tuned.ps}</dd></div>
                      <div><dt className="vg-label">0-100 km/h</dt><dd className="font-semibold">{data.zeroTuned.toFixed(1).replace('.', ',')} s</dd></div>
                      <div><dt className="vg-label">Vmax</dt><dd className="font-semibold">{formatTopSpeed(data.tuned)}</dd></div>
                      <div><dt className="vg-label">Antrieb</dt><dd className="font-semibold">{activeVehicle.driveLabel}</dd></div>
                      <div><dt className="vg-label">Getriebe</dt><dd className="font-semibold">{activeVehicle.gearboxLabel}</dd></div>
                      <div><dt className="vg-label">Gewicht</dt><dd className="font-semibold">{formatWeight(activeVehicle)}</dd></div>
                      <div><dt className="vg-label">Länge</dt><dd className="font-semibold">{formatLength(activeVehicle)}</dd></div>
                    </dl>

                    <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                      <button type="button" data-testid="vollgas-start-btn" onClick={onStart} className="vg-btn vg-btn-primary flex-1">
                        {isPause ? 'Weiterfahren' : 'Losfahren'}
                      </button>
                      <button type="button" data-testid="vollgas-menu-missions-btn" onClick={onOpenMissions} className="vg-btn vg-btn-secondary flex-1">
                        Aufträge
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 border-t p-4 sm:grid-cols-2 sm:p-5" style={{ borderColor: '#2f3b34' }}>
                  <div>
                    <p className="vg-label">Stimmung &amp; Wetter</p>
                    <div className="mt-2 grid grid-cols-4 gap-1.5" role="group" aria-label="Stimmung und Wetter">
                      {MOODS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          data-testid={`vollgas-menu-mood-${m.id}`}
                          aria-pressed={mood === m.id}
                          onClick={() => onSelectMood(m.id)}
                          className="vg-seg min-h-[44px] px-2"
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2 text-xs" style={{ color: '#a8ada3' }}>
                      {dynamic ? 'Dynamische Tageszeit ist an.' : 'Feste Stimmung. Dynamische Tageszeit in den Einstellungen.'}
                    </p>
                  </div>
                  <div>
                    <p className="vg-label">Schnellzugriff</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" onClick={onOpenWorkshop} className="vg-btn vg-btn-secondary px-4 text-xs">Werkstatt</button>
                      <button type="button" onClick={onReset} data-testid="vollgas-menu-reset" className="vg-btn vg-btn-secondary px-4 text-xs">
                        <RotateCcw className="h-4 w-4" strokeWidth={1.75} /> Am Startpunkt zurücksetzen
                      </button>
                    </div>
                    {!isPause && (
                      <p className="mt-2 text-xs" style={{ color: '#a8ada3' }}>
                        Steuerung: W fährt, S bremst, A/D lenkt{touch ? '. Am Handy erscheinen Touch-Knöpfe.' : ', Leertaste Handbremse.'}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'einstellungen' && (
            <VollgasSettings
              muted={muted}
              volume={volume}
              bindings={bindings}
              onVolumeChange={onVolumeChange}
              onBindingsChange={onBindingsChange}
              dynamic={dynamic}
              reduced={reduced}
              assist={assist}
              tiltOn={tiltOn}
              tiltPossible={tiltPossible}
              fullscreen={fullscreen}
              fullscreenSupported={fullscreenSupported}
              onToggleMute={onToggleMute}
              onToggleDynamic={onToggleDynamic}
              onToggleAssist={onToggleAssist}
              onToggleReduced={onToggleReduced}
              onToggleTilt={onToggleTilt}
              onToggleFullscreen={onToggleFullscreen}
              onReset={onResetSettings}
              onDone={() => setTab('fahren')}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export { Check, VOLLGAS_TITLE };
