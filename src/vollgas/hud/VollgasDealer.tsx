import { useState } from 'react';
import { VollgasAutohaus } from './VollgasAutohaus.tsx';
import { VollgasShowroom } from './VollgasShowroom.tsx';
import type { Garage } from '../sim/garage.ts';
import type { TuningStore } from '../sim/tuning.ts';
import type { VehicleId } from '../sim/vehicles.ts';

interface VollgasDealerProps {
  money: number;
  stars: number;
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
export function VollgasDealer({ money, stars, garage, tuning, testDrive, notice, onClose, onBuy, onTestDrive, onEndTestDrive, onDrive, onOpenWorkshop }: VollgasDealerProps) {
  // Standard ist der begehbare Schauraum; die Liste bleibt als Umschalter erhalten.
  const [showList, setShowList] = useState(false);
  if (!showList) {
    return (
      <div data-testid="vollgas-dealer" className="vg-ui absolute inset-0 z-[46]">
        <VollgasShowroom
          money={money}
          stars={stars}
          garage={garage}
          testDrive={testDrive}
          notice={notice}
          onBuy={onBuy}
          onTestDrive={onTestDrive}
          onDrive={onDrive}
          onShowList={() => setShowList(true)}
          onClose={onClose}
        />
      </div>
    );
  }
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
        <button type="button" onClick={() => setShowList(false)} data-testid="vollgas-showroom-back" className="mb-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-white/15 px-3 text-xs font-bold text-white/90">← Zurück in den Schauraum</button>
        <VollgasAutohaus
          money={money}
          stars={stars}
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
