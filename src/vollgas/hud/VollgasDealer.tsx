import { VollgasAutohaus } from './VollgasAutohaus.tsx';
import type { Garage } from '../sim/garage.ts';
import type { TuningStore } from '../sim/tuning.ts';
import type { VehicleId } from '../sim/vehicles.ts';

interface VollgasDealerProps {
  money: number;
  garage: Garage;
  tuning: TuningStore;
  testDrive: { vehicleId: VehicleId; timeLeft: number } | null;
  notice: string | null;
  onClose: () => void;
  onBuy: (id: VehicleId) => void;
  onTestDrive: (id: VehicleId) => void;
  onEndTestDrive: () => void;
  onDrive: (id: VehicleId) => void;
  onOpenWorkshop: () => void;
}

/** Autohaus Kurvenwerk am Hof: derselbe Showroom wie im Menü, als Overlay über der Szene. */
export function VollgasDealer({ money, garage, tuning, testDrive, notice, onClose, onBuy, onTestDrive, onEndTestDrive, onDrive, onOpenWorkshop }: VollgasDealerProps) {
  return (
    <div
      data-testid="vollgas-dealer"
      className="vg-ui vg-scroll absolute inset-0 z-[46] overflow-y-auto"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
      }}
    >
      <div className="mx-auto w-full max-w-6xl">
        <VollgasAutohaus
          money={money}
          garage={garage}
          tuning={tuning}
          testDrive={testDrive}
          notice={notice}
          onBuy={onBuy}
          onTestDrive={onTestDrive}
          onEndTestDrive={onEndTestDrive}
          onDrive={onDrive}
          onOpenWorkshop={onOpenWorkshop}
          onClose={onClose}
        />
      </div>
    </div>
  );
}
