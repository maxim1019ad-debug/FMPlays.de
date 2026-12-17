import { useEffect, useState } from 'react';
import { detectCurrentDevice, type DeviceProfile } from './device';

function isSameProfile(a: DeviceProfile, b: DeviceProfile): boolean {
  return (
    a.kind === b.kind &&
    a.isMobile === b.isMobile &&
    a.isLandscape === b.isLandscape &&
    a.isTouchCapable === b.isTouchCapable
  );
}

/**
 * Liefert das aktuelle Geräteprofil und aktualisiert es bei Größen- oder
 * Ausrichtungswechsel (z. B. Handy quer/hochkant).
 */
export function useDeviceProfile(): DeviceProfile {
  const [profile, setProfile] = useState<DeviceProfile>(() => detectCurrentDevice());

  useEffect(() => {
    const update = () => {
      const next = detectCurrentDevice();
      setProfile((prev) => (isSameProfile(prev, next) ? prev : next));
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    const coarseQuery =
      typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    coarseQuery?.addEventListener('change', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      coarseQuery?.removeEventListener('change', update);
    };
  }, []);

  return profile;
}
