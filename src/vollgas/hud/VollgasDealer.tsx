import { Bike, Car, Check, Clock, KeyRound, ShoppingCart, Store, Timer, Wrench, X } from 'lucide-react';
import { formatMoney } from '../sim/missions.ts';
import { TEST_DRIVE_SECONDS, dealerStock, ownsVehicle, type Garage } from '../sim/garage.ts';
import { formatTopSpeed, getVehicle, type VehicleId } from '../sim/vehicles.ts';

interface VollgasDealerProps {
  money: number;
  garage: Garage;
  testDrive: { vehicleId: VehicleId; timeLeft: number } | null;
  notice: string | null;
  onClose: () => void;
  onBuy: (id: VehicleId) => void;
  onTestDrive: (id: VehicleId) => void;
  onEndTestDrive: () => void;
  onDrive: (id: VehicleId) => void;
  onOpenWorkshop: () => void;
}

const CLASS_STYLE: Record<string, string> = {
  Kleinwagen: 'border-emerald-300/50 bg-emerald-400/15 text-emerald-200',
  Sportwagen: 'border-amber-300/50 bg-amber-400/15 text-amber-200',
  Muscle: 'border-rose-300/50 bg-rose-400/15 text-rose-200',
  Motorrad: 'border-sky-300/50 bg-sky-400/15 text-sky-200',
  Pickup: 'border-lime-300/50 bg-lime-400/15 text-lime-200',
  SUV: 'border-teal-300/50 bg-teal-400/15 text-teal-200',
  Hypercar: 'border-fuchsia-300/50 bg-fuchsia-400/15 text-fuchsia-200',
};

/** Kauf-Menü am Autohändler „Kurvenwerk“: kaufen, Probefahrt, wechseln. */
export function VollgasDealer({ money, garage, testDrive, notice, onClose, onBuy, onTestDrive, onEndTestDrive, onDrive, onOpenWorkshop }: VollgasDealerProps) {
  const stock = dealerStock();
  const testing = testDrive?.vehicleId ?? null;

  return (
    <div
      data-testid="vollgas-dealer"
      className="absolute inset-0 z-[46] flex overflow-y-auto bg-[#05070a]/82 backdrop-blur-md"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      <section
        aria-label="Autohaus Kurvenwerk"
        className="m-auto w-full max-w-2xl rounded-3xl border border-white/12 bg-gradient-to-b from-[#15181e]/97 to-[#080a0d]/98 p-4 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-amber-200/85">
              <Store className="h-4 w-4" /> Autohaus Kurvenwerk
            </p>
            <h2 className="mt-1 font-display text-2xl font-extrabold italic leading-none tracking-tight text-white sm:text-3xl">
              Autos für jede Kurve
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenWorkshop}
              data-testid="vollgas-dealer-workshop"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300/45 bg-amber-300/10 px-3 text-xs font-extrabold text-amber-100 hover:bg-amber-300/20"
            >
              <Wrench className="h-4 w-4" /> Werkstatt
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Autohaus schließen"
              data-testid="vollgas-dealer-close"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/12 bg-white/[0.04] text-white/85 hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span
            data-testid="vollgas-dealer-money"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-300/10 px-3 py-1.5 font-mono text-sm font-black text-amber-200"
          >
            {formatMoney(money)}
          </span>
          <span className="text-[11px] font-semibold text-white/55">
            {garage.owned.length} von {stock.length} Fahrzeugen in deiner Garage
          </span>
        </div>

        {testDrive && (
          <div
            data-testid="vollgas-dealer-test-banner"
            className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-sky-300/45 bg-sky-400/10 px-3 py-2 text-xs"
          >
            <Timer className="h-4 w-4 text-sky-300" />
            <span className="font-extrabold text-sky-100">
              Probefahrt: {getVehicle(testDrive.vehicleId).name} · noch {testDrive.timeLeft.toFixed(1).replace('.', ',')} s
            </span>
            <button
              type="button"
              onClick={onEndTestDrive}
              data-testid="vollgas-dealer-end-test"
              className="ml-auto rounded-lg border border-sky-300/50 bg-sky-400/20 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-sky-100 hover:bg-sky-400/35"
            >
              Probefahrt beenden
            </button>
          </div>
        )}

        {notice && (
          <p
            data-testid="vollgas-dealer-notice"
            role="alert"
            className="mt-3 rounded-xl border border-rose-300/50 bg-rose-400/12 px-3 py-2 text-xs font-extrabold text-rose-100"
          >
            {notice}
          </p>
        )}

        <div className="mt-3 space-y-2">
          {stock.map((id) => {
            const v = getVehicle(id);
            const owned = ownsVehicle(garage, id);
            const active = garage.active === id;
            const isTesting = testing === id;
            const Icon = v.kind === 'motorcycle' ? Bike : Car;
            return (
              <article
                key={id}
                data-testid={`vollgas-dealer-car-${id}`}
                className={`rounded-2xl border p-3 ${
                  isTesting
                    ? 'border-sky-300/70 bg-sky-400/10'
                    : active
                      ? 'border-amber-300/70 bg-amber-400/10'
                      : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${owned ? 'bg-amber-300 text-[#1a1206]' : 'bg-white/10 text-white/75'}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className={`rounded-md border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${CLASS_STYLE[v.vehicleClass] ?? ''}`}>
                    {v.vehicleClass}
                  </span>
                  <h3 className="text-base font-extrabold leading-tight text-white">{v.name}</h3>
                  {active && (
                    <span className="rounded-md bg-amber-300 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#1a1206]">
                      Aktiv
                    </span>
                  )}
                  {isTesting && (
                    <span className="rounded-md bg-sky-300 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#06202c]">
                      Probefahrt
                    </span>
                  )}
                  <span className="ml-auto font-mono text-sm font-black text-amber-200">
                    {v.price === 0 ? 'Gratis' : formatMoney(v.price)}
                  </span>
                </div>

                <p className="mt-1 text-[12px] leading-snug text-white/65">{v.tagline}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] font-bold text-white/75">
                  <span data-testid={`vollgas-dealer-ps-${id}`}>{v.ps} PS</span>
                  <span data-testid={`vollgas-dealer-speed-${id}`}>{formatTopSpeed(v)}</span>
                  <span className="text-white/45">{formatMoney(v.price === 0 ? 0 : v.price)}{!owned ? ' Preis' : ' · Gekauft'}</span>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {owned ? (
                    <>
                      <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-300/40 bg-emerald-400/10 px-3 text-xs font-extrabold text-emerald-200">
                        <Check className="h-4 w-4" /> Gekauft
                      </span>
                      {!active && (
                        <button
                          type="button"
                          onClick={() => onDrive(id)}
                          data-testid={`vollgas-dealer-drive-${id}`}
                          className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-3 text-xs font-extrabold text-[#1a1206] hover:from-amber-200 hover:to-orange-300"
                        >
                          <KeyRound className="h-4 w-4" /> Fahren
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onBuy(id)}
                        data-testid={`vollgas-dealer-buy-${id}`}
                        disabled={Boolean(testDrive)}
                        className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold ${
                          testDrive
                            ? 'cursor-not-allowed border border-white/10 bg-white/[0.04] text-white/35'
                            : money >= v.price
                              ? 'bg-gradient-to-r from-amber-300 to-orange-400 text-[#1a1206] hover:from-amber-200 hover:to-orange-300'
                              : 'border border-white/15 bg-white/[0.06] text-white/70 hover:bg-white/[0.1]'
                        }`}
                      >
                        <ShoppingCart className="h-4 w-4" /> Kaufen · {formatMoney(v.price)}
                      </button>
                      <button
                        type="button"
                        onClick={() => onTestDrive(id)}
                        data-testid={`vollgas-dealer-test-${id}`}
                        disabled={Boolean(testDrive)}
                        className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold ${
                          testDrive
                            ? 'cursor-not-allowed border-white/10 bg-white/[0.03] text-white/30'
                            : 'border-white/15 bg-white/[0.05] text-white/90 hover:bg-white/[0.1]'
                        }`}
                      >
                        <Clock className="h-4 w-4 text-sky-300" /> Probefahrt · {TEST_DRIVE_SECONDS} s
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <p className="mt-3 text-[11px] leading-snug text-white/50">
          Geld kommt aus Aufträgen in der freien Fahrt. Eine Probefahrt ist kostenlos, dauert höchstens {TEST_DRIVE_SECONDS} Sekunden
          und endet auch, sobald du auf den Hof zurückfährst. Gekaufte Autos wählst du jederzeit über „Garage“ im Menü.
          In der Werkstatt tunst du das aktive Auto in Stufen und wählst einen neuen Lack.
        </p>
      </section>
    </div>
  );
}
