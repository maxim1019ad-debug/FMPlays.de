import { useMemo, useState } from 'react';
import { Check, ChevronDown, Lock, Wrench, X } from 'lucide-react';
import { formatMoney } from '../sim/missions.ts';
import { TEST_DRIVE_SECONDS, dealerStock, ownsVehicle, type Garage } from '../sim/garage.ts';
import { statsFor, type TuningStore } from '../sim/tuning.ts';
import {
  VEHICLES,
  VEHICLE_CLASS_ORDER,
  formatLength,
  formatTopSpeed,
  formatWeight,
  getVehicle,
  vehicleRenderUrl,
  type VehicleClass,
  type VehicleId,
} from '../sim/vehicles.ts';

interface VollgasAutohausProps {
  money: number;
  stars: number;
  garage: Garage;
  tuning: TuningStore;
  testDrive: { vehicleId: VehicleId; timeLeft: number } | null;
  notice: string | null;
  onBuy: (id: VehicleId) => void;
  onTestDrive: (id: VehicleId) => void;
  onEndTestDrive: () => void;
  onDrive: (id: VehicleId) => void;
  onOpenWorkshop?: () => void;
  onClose?: () => void;
}

type SortKey = 'preis' | 'ps' | 'name';
type Category = 'Alle' | VehicleClass;

const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: 'preis', label: 'Preis' },
  { key: 'ps', label: 'PS' },
  { key: 'name', label: 'Name' },
];

/** Autohaus Kurvenwerk: Showroom oben, Datenblock, Kategorien und Karten mit echten Auto-Renderings. */
export function VollgasAutohaus({
  money,
  stars,
  garage,
  tuning,
  testDrive,
  notice,
  onBuy,
  onTestDrive,
  onEndTestDrive,
  onDrive,
  onOpenWorkshop,
  onClose,
}: VollgasAutohausProps) {
  const [selectedId, setSelectedId] = useState<VehicleId>(garage.active);
  const [category, setCategory] = useState<Category>('Alle');
  const [sort, setSort] = useState<SortKey>('preis');
  const [onlyAffordable, setOnlyAffordable] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const stock = dealerStock();
  const selected = getVehicle(selectedId);
  const testing = testDrive?.vehicleId ?? null;

  const counts = useMemo(() => {
    const map = new Map<Category, number>([['Alle', stock.length]]);
    for (const cls of VEHICLE_CLASS_ORDER) map.set(cls, 0);
    for (const id of stock) {
      const cls = getVehicle(id).vehicleClass;
      map.set(cls, (map.get(cls) ?? 0) + 1);
    }
    return map;
  }, [stock]);

  const list = useMemo(() => {
    const ids = stock.filter((id) => {
      const v = getVehicle(id);
      if (category !== 'Alle' && v.vehicleClass !== category) return false;
      if (onlyAffordable && !ownsVehicle(garage, id) && v.price > money) return false;
      return true;
    });
    return ids.sort((a, b) => {
      const va = getVehicle(a);
      const vb = getVehicle(b);
      if (sort === 'ps') return vb.ps - va.ps;
      if (sort === 'name') return va.name.localeCompare(vb.name, 'de');
      return va.price - vb.price;
    });
  }, [stock, category, onlyAffordable, sort, garage, money]);

  const selectedOwned = ownsVehicle(garage, selected.id);
  const selectedActive = garage.active === selected.id;
  const selectedShortfall = Math.max(0, selected.price - money);
  const selectedRequiredStars = selected.requiredStars ?? 0;
  const selectedStarShort = Math.max(0, selectedRequiredStars - stars);
  const data = statsFor(tuning, selected.id);
  const zero = data.zeroTuned.toFixed(1).replace('.', ',');

  return (
    <div className="min-w-0">
      {/* Kopfzeile Autohaus */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="vg-label" style={{ color: '#c6a15b' }}>Autohaus Kurvenwerk</p>
          <h2 className="vg-display mt-1 text-[28px] leading-none sm:text-[34px]">Fahrzeuge</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span data-testid="vollgas-dealer-money" className="vg-num rounded-md border px-3 py-1.5 text-sm font-semibold" style={{ borderColor: '#2f3b34', background: '#1a211d' }}>
            {formatMoney(money)}
          </span>
          <span className="text-xs" style={{ color: '#a8ada3' }}>
            {garage.owned.length} von {stock.length} in Garage
          </span>
          {onOpenWorkshop && (
            <button type="button" onClick={onOpenWorkshop} data-testid="vollgas-dealer-workshop" className="vg-btn vg-btn-secondary min-h-[44px] px-3 text-xs">
              <Wrench className="h-[18px] w-[18px]" strokeWidth={1.75} /> Werkstatt
            </button>
          )}
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Autohaus schließen" data-testid="vollgas-dealer-close" className="grid h-11 w-11 place-items-center rounded-md border" style={{ borderColor: '#4a574f' }}>
              <X className="h-5 w-5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>

      {testDrive && (
        <div data-testid="vollgas-dealer-test-banner" className="mt-4 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm" style={{ borderColor: '#c6a15b', background: '#1a211d' }}>
          <span className="font-semibold" style={{ color: '#c6a15b' }}>Probefahrt</span>
          <span>{getVehicle(testDrive.vehicleId).name} · noch {testDrive.timeLeft.toFixed(1).replace('.', ',')} s</span>
          <button type="button" onClick={onEndTestDrive} data-testid="vollgas-dealer-end-test" className="vg-btn vg-btn-secondary ml-auto min-h-[40px] px-3 text-xs">
            Probefahrt beenden
          </button>
        </div>
      )}
      {notice && (
        <p data-testid="vollgas-dealer-notice" role="alert" className="mt-4 rounded-md border px-3 py-2 text-sm font-semibold" style={{ borderColor: '#b54b3c', background: '#1a211d', color: '#f3efe4' }}>
          {notice}
        </p>
      )}

      {/* Kategorie-Leiste mit Anzahl */}
      <div className="vg-scroll mt-5 flex gap-1.5 overflow-x-auto border-b pb-2" style={{ borderColor: '#2f3b34' }} role="tablist" aria-label="Kategorien">
        {(['Alle', ...VEHICLE_CLASS_ORDER] as Category[]).map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={category === cat}
            data-testid={`vollgas-dealer-cat-${cat}`}
            onClick={() => setCategory(cat)}
            className="vg-seg shrink-0"
          >
            {cat} <span className="vg-num ml-1 opacity-70">{counts.get(cat) ?? 0}</span>
          </button>
        ))}
      </div>

      {/* Showroom */}
      <section className="vg-card mt-5 overflow-hidden" aria-label="Showroom">
        <div className="grid gap-0 md:grid-cols-[1.35fr_1fr]">
          <div className="vg-studio relative aspect-[10/7] w-full overflow-hidden">
            <img
              src={vehicleRenderUrl(selected)}
              alt={`${selected.name} im Studio`}
              data-testid="vollgas-showroom-image"
              className="h-full w-full object-contain"
              draggable={false}
            />
          </div>
          <div className="flex flex-col p-4 sm:p-5">
            <p className="vg-label" style={{ color: '#c6a15b' }}>{selected.vehicleClass}</p>
            <h3 className="vg-display mt-1 text-[30px] leading-none sm:text-[36px]">{selected.name}</h3>
            <p className="mt-2 text-sm" style={{ color: '#a8ada3' }}>{selected.tagline}</p>

            <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t pt-4" style={{ borderColor: '#2f3b34' }}>
              <span className="vg-display vg-num text-[34px] leading-none" data-testid="vollgas-showroom-price">
                {selected.price === 0 ? 'Gratis' : formatMoney(selected.price)}
              </span>
              {selectedActive ? (
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold" style={{ color: '#f3efe4' }}>
                  <span className="h-2 w-2 rounded-full" style={{ background: '#2f6b4b' }} /> In Garage
                </span>
              ) : selectedOwned ? (
                <span className="text-sm" style={{ color: '#a8ada3' }}>Gekauft</span>
              ) : (selectedStarShort > 0 || selectedShortfall > 0) ? (
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style={{ color: '#f3b8a8' }}>
                  {selectedStarShort > 0 && (
                    <span data-testid="vollgas-dealer-selected-stars" className="inline-flex items-center gap-1.5">
                      <Lock className="h-4 w-4" strokeWidth={1.75} /> Ab {selectedRequiredStars} Sternen – du hast {stars}
                    </span>
                  )}
                  {selectedShortfall > 0 && (
                    <span className="inline-flex items-center gap-1.5" style={{ color: '#a8ada3' }}>
                      <Lock className="h-4 w-4" strokeWidth={1.75} /> Es fehlen {formatMoney(selectedShortfall)}
                    </span>
                  )}
                </span>
              ) : (
                <span className="text-xs" style={{ color: '#a8ada3' }}>
                  {selectedRequiredStars > 0 ? `Sterne erfüllt (${stars} ★)` : 'Sofort verfügbar'}
                </span>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2">
              {selectedOwned ? (
                <button
                  type="button"
                  onClick={() => (selectedActive ? onDrive(selected.id) : onDrive(selected.id))}
                  data-testid={`vollgas-dealer-drive-${selected.id}`}
                  className="vg-btn vg-btn-primary w-full"
                >
                  {selectedActive ? 'In Garage · Fahren' : 'In Garage stellen und fahren'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onBuy(selected.id)}
                  data-testid={`vollgas-dealer-buy-${selected.id}`}
                  disabled={Boolean(testDrive) || selectedStarShort > 0}
                  className="vg-btn vg-btn-primary w-full"
                >
                  {selectedStarShort > 0 ? `Ab ${selectedRequiredStars} Sternen – du hast ${stars}` : `Kaufen für ${formatMoney(selected.price)}`}
                </button>
              )}
              {!selectedOwned && (
                <button
                  type="button"
                  onClick={() => onTestDrive(selected.id)}
                  data-testid={`vollgas-dealer-test-${selected.id}`}
                  disabled={Boolean(testDrive)}
                  className="vg-btn vg-btn-secondary w-full"
                >
                  Probefahrt starten · {TEST_DRIVE_SECONDS} s
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Datenblock in fester Reihenfolge */}
        <dl className="grid grid-cols-2 border-t sm:grid-cols-4 lg:grid-cols-7" style={{ borderColor: '#2f3b34' }}>
          {[
            ['PS', String(data.tuned.ps)],
            ['0-100 km/h', `${zero} s`],
            ['Vmax', formatTopSpeed(data.tuned)],
            ['Antrieb', selected.driveLabel],
            ['Getriebe', selected.gearboxLabel],
            ['Gewicht', formatWeight(selected)],
            ['Länge', formatLength(selected)],
          ].map(([label, value]) => (
            <div key={label} className="border-b border-r px-3 py-3 sm:px-4" style={{ borderColor: '#2f3b34' }}>
              <dt className="vg-label">{label}</dt>
              <dd className="vg-num mt-1 text-base font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Filter und Sortierung */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen} className="vg-btn vg-btn-secondary px-3 text-xs">
          Filter &amp; Sortierung <ChevronDown className={`h-4 w-4 transition-transform ${filtersOpen ? 'rotate-180' : ''}`} strokeWidth={1.75} />
        </button>
        <span className="text-xs" style={{ color: '#a8ada3' }}>{list.length} Fahrzeuge</span>
      </div>
      {filtersOpen && (
        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-md border p-3" style={{ borderColor: '#2f3b34', background: '#1a211d' }}>
          <div className="flex items-center gap-2">
            <span className="vg-label">Sortierung</span>
            <div className="flex gap-1">
              {SORTS.map((s) => (
                <button key={s.key} type="button" aria-pressed={sort === s.key} onClick={() => setSort(s.key)} className="vg-seg">
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <button type="button" aria-pressed={onlyAffordable} onClick={() => setOnlyAffordable((v) => !v)} className="vg-seg">
            Nur bezahlbar
          </button>
        </div>
      )}

      {/* Fahrzeugliste */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((id) => {
          const v = getVehicle(id);
          const owned = ownsVehicle(garage, id);
          const active = garage.active === id;
          const isTesting = testing === id;
          const shortfall = Math.max(0, v.price - money);
          const requiredStars = v.requiredStars ?? 0;
          const starShort = Math.max(0, requiredStars - stars);
          const st = statsFor(tuning, id);
          const isSelected = selectedId === id;
          return (
            <article
              key={id}
              data-testid={`vollgas-dealer-car-${id}`}
              className="vg-card overflow-hidden"
              style={{ outline: isSelected ? '1px solid #c6a15b' : undefined }}
            >
              <button
                type="button"
                onClick={() => setSelectedId(id)}
                aria-label={`${v.name} im Showroom ansehen`}
                data-testid={`vollgas-dealer-select-${id}`}
                className="vg-card-btn block w-full text-left"
              >
                <div className="vg-studio aspect-[10/7] w-full overflow-hidden">
                  <img src={vehicleRenderUrl(v)} alt={v.name} className="h-full w-full object-contain" loading="lazy" draggable={false} />
                </div>
              </button>
              <div className="p-3.5 sm:p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="vg-label" style={{ color: '#c6a15b' }}>{v.vehicleClass}</p>
                    <h3 className="vg-display truncate text-[24px] leading-tight">{v.name}</h3>
                  </div>
                  <p className="vg-num shrink-0 pt-4 text-right text-lg font-semibold">{v.price === 0 ? 'Gratis' : formatMoney(v.price)}</p>
                </div>
                <div className="vg-num mt-2 grid grid-cols-3 gap-2 border-t pt-3 text-sm" style={{ borderColor: '#2f3b34' }}>
                  <span><span className="block vg-label">PS</span>{st.tuned.ps}</span>
                  <span><span className="block vg-label">0-100</span>{st.zeroTuned.toFixed(1).replace('.', ',')} s</span>
                  <span><span className="block vg-label">Vmax</span>{formatTopSpeed(st.tuned)}</span>
                </div>
                <div className="mt-3 flex items-center gap-2 text-xs">
                  {active ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold"><span className="h-2 w-2 rounded-full" style={{ background: '#2f6b4b' }} /> In Garage · Aktiv</span>
                  ) : isTesting ? (
                    <span className="font-semibold" style={{ color: '#c6a15b' }}>Probefahrt läuft</span>
                  ) : owned ? (
                    <>
                      <span className="inline-flex items-center gap-1.5" style={{ color: '#a8ada3' }}><Check className="h-4 w-4" strokeWidth={1.75} /> In Garage</span>
                      <button type="button" onClick={() => onDrive(id)} data-testid={`vollgas-dealer-drive-${id}`} className="vg-btn vg-btn-secondary ml-auto min-h-[44px] px-3 text-xs">
                        Fahren
                      </button>
                    </>
                  ) : starShort > 0 ? (
                    <>
                      <span data-testid={`vollgas-dealer-stars-${id}`} className="inline-flex min-w-0 items-center gap-1.5 font-semibold" style={{ color: '#f3b8a8' }}>
                        <Lock className="h-4 w-4 shrink-0" strokeWidth={1.75} /> <span className="min-w-0 break-words">Ab {requiredStars} Sternen – du hast {stars}</span>
                      </span>
                      <button type="button" onClick={() => setSelectedId(id)} className="vg-btn vg-btn-secondary ml-auto min-h-[44px] shrink-0 px-3 text-xs">Ansehen</button>
                    </>
                  ) : shortfall > 0 ? (
                    <>
                      <span className="inline-flex items-center gap-1.5" style={{ color: '#a8ada3' }}><Lock className="h-4 w-4" strokeWidth={1.75} /> Es fehlen {formatMoney(shortfall)}</span>
                      <button type="button" onClick={() => setSelectedId(id)} className="vg-btn vg-btn-secondary ml-auto min-h-[44px] px-3 text-xs">Ansehen</button>
                    </>
                  ) : (
                    <>
                      <span style={{ color: '#a8ada3' }}>Kaufbar</span>
                      <button type="button" onClick={() => setSelectedId(id)} className="vg-btn vg-btn-secondary ml-auto min-h-[44px] px-3 text-xs">Ansehen</button>
                    </>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <p className="mt-5 max-w-[60ch] text-xs" style={{ color: '#a8ada3' }}>
        Geld kommt aus Aufträgen und Rennen. Eine Probefahrt ist kostenlos, dauert bis zu {TEST_DRIVE_SECONDS} Sekunden und endet auch bei der Rückkehr auf den Hof.
        In der Werkstatt bekommst du Stufen und neue Lacke für das aktive Fahrzeug. Alle Preise und Werte in Euro, PS und km/h.
      </p>
    </div>
  );
}

export { VEHICLES };
