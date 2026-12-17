/**
 * Geräteerkennung für die App (Handy/Tablet vs. Desktop).
 *
 * Reine Logik ohne DOM-Zugriff, damit sie überall und in Tests gleich
 * funktioniert. `readDeviceSnapshot` liest die Browser-Werte ein.
 */

export type DeviceKind = 'phone' | 'tablet' | 'desktop';

export interface DeviceSnapshot {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  coarsePointer: boolean;
  viewportWidth: number;
  viewportHeight: number;
  /** Bildschirmgröße in CSS-Pixeln (bleibt auch im Desktop-Modus klein). */
  screenWidth: number;
  screenHeight: number;
}

export interface DeviceProfile {
  kind: DeviceKind;
  /** true für Handy und Tablet. */
  isMobile: boolean;
  isPhone: boolean;
  isTablet: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  /** true, wenn das Gerät Touch-Eingabe unterstützt (auch Touch-Laptops). */
  isTouchCapable: boolean;
  /** true, wenn der Viewport breiter als hoch ist. */
  isLandscape: boolean;
  /** Touch-Steuerung standardmäßig einblenden (Handy/Tablet). */
  showTouchControlsByDefault: boolean;
}

const PHONE_UA_RE = /iPhone|iPod|Windows Phone|BlackBerry|Opera Mini|IEMobile/i;
const TABLET_UA_RE = /iPad|Tablet|PlayBook|Silk|Kindle/i;

function positiveDimension(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

export function detectDeviceProfile(snapshot: Partial<DeviceSnapshot> = {}): DeviceProfile {
  const userAgent = typeof snapshot.userAgent === 'string' ? snapshot.userAgent : '';
  const platform = typeof snapshot.platform === 'string' ? snapshot.platform : '';
  const maxTouchPoints =
    typeof snapshot.maxTouchPoints === 'number' && Number.isFinite(snapshot.maxTouchPoints)
      ? Math.max(0, snapshot.maxTouchPoints)
      : 0;
  const coarsePointer = Boolean(snapshot.coarsePointer);
  const viewportWidth = positiveDimension(snapshot.viewportWidth, 1280);
  const viewportHeight = positiveDimension(snapshot.viewportHeight, 720);
  const screenWidth = positiveDimension(snapshot.screenWidth, viewportWidth);
  const screenHeight = positiveDimension(snapshot.screenHeight, viewportHeight);
  const shortestSide = Math.min(viewportWidth, viewportHeight);
  const shortestScreenSide = Math.min(screenWidth, screenHeight);

  const isAndroid = /Android/i.test(userAgent);
  // iPadOS meldet sich im Desktop-Modus wie ein Mac – Touch-Punkte verraten es.
  const isIPadOSDesktopUa =
    /Macintosh/i.test(userAgent) &&
    /Mac/i.test(platform) &&
    maxTouchPoints > 1;

  const uaPhone =
    PHONE_UA_RE.test(userAgent) || (isAndroid && /Mobile/i.test(userAgent));
  const uaTablet =
    /\biPad\b/i.test(userAgent) ||
    TABLET_UA_RE.test(userAgent) ||
    (isAndroid && !/Mobile/i.test(userAgent)) ||
    isIPadOSDesktopUa;

  // Viele Handys senden im „Desktop-Website“-Modus einen Desktop-User-Agent.
  // Dann entscheiden Touch-Unterstützung und die kleine Bildschirmgröße.
  const hasTouch = maxTouchPoints > 0 || coarsePointer;
  const touchPrimary = maxTouchPoints > 0 && coarsePointer;
  const phoneSizedScreen =
    shortestScreenSide <= 600 || (hasTouch && shortestSide <= 480);
  const smallTouchScreen =
    hasTouch &&
    (touchPrimary || shortestScreenSide <= 600) &&
    shortestScreenSide <= 1024 &&
    shortestSide <= 1024;

  let kind: DeviceKind = 'desktop';
  if (uaPhone) {
    kind = 'phone';
  } else if (uaTablet) {
    kind = 'tablet';
  } else if (phoneSizedScreen && hasTouch) {
    // Handy mit Desktop-User-Agent: kleine Bildschirmseite + Touch.
    kind = 'phone';
  } else if (smallTouchScreen) {
    // Tablet mit Desktop-User-Agent (z. B. Android-Tablet im Desktop-Modus).
    kind = shortestScreenSide <= 700 ? 'phone' : 'tablet';
  }

  const isMobile = kind !== 'desktop';
  return {
    kind,
    isMobile,
    isPhone: kind === 'phone',
    isTablet: kind === 'tablet',
    isIOS: /iPhone|iPad|iPod/i.test(userAgent) || isIPadOSDesktopUa,
    isAndroid,
    isTouchCapable: maxTouchPoints > 0 || coarsePointer || isMobile,
    isLandscape: viewportWidth >= viewportHeight,
    showTouchControlsByDefault: isMobile,
  };
}

export function readDeviceSnapshot(): DeviceSnapshot {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  let coarsePointer = false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    } catch {
      coarsePointer = false;
    }
  }
  const screenWidth =
    typeof window !== 'undefined' && window.screen && window.screen.width > 0
      ? window.screen.width
      : undefined;
  const screenHeight =
    typeof window !== 'undefined' && window.screen && window.screen.height > 0
      ? window.screen.height
      : undefined;
  return {
    userAgent: nav?.userAgent ?? '',
    platform: nav?.platform ?? '',
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
    coarsePointer,
    viewportWidth: typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280,
    viewportHeight: typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 720,
    screenWidth: screenWidth ?? 1280,
    screenHeight: screenHeight ?? 720,
  };
}

export function detectCurrentDevice(): DeviceProfile {
  return detectDeviceProfile(readDeviceSnapshot());
}
