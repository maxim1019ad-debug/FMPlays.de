import assert from 'node:assert/strict';
import test from 'node:test';
import { detectDeviceProfile } from './device';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID_PHONE_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const ANDROID_TABLET_UA =
  'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const IPAD_UA =
  'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const WINDOWS_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const MAC_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

test('detects phones and sets landscape/portrait correctly', () => {
  const landscape = detectDeviceProfile({
    userAgent: IPHONE_UA,
    maxTouchPoints: 5,
    coarsePointer: true,
    viewportWidth: 844,
    viewportHeight: 390,
  });
  assert.equal(landscape.kind, 'phone');
  assert.equal(landscape.isMobile, true);
  assert.equal(landscape.isPhone, true);
  assert.equal(landscape.isIOS, true);
  assert.equal(landscape.isLandscape, true);
  assert.equal(landscape.showTouchControlsByDefault, true);
  assert.equal(landscape.isTouchCapable, true);

  const portrait = detectDeviceProfile({
    userAgent: ANDROID_PHONE_UA,
    maxTouchPoints: 5,
    coarsePointer: true,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(portrait.kind, 'phone');
  assert.equal(portrait.isAndroid, true);
  assert.equal(portrait.isLandscape, false);
  assert.equal(portrait.showTouchControlsByDefault, true);
});

test('detects iPads and Android tablets, including iPadOS desktop mode', () => {
  const ipad = detectDeviceProfile({
    userAgent: IPAD_UA,
    maxTouchPoints: 5,
    coarsePointer: true,
    viewportWidth: 1024,
    viewportHeight: 768,
  });
  assert.equal(ipad.kind, 'tablet');
  assert.equal(ipad.isTablet, true);
  assert.equal(ipad.isMobile, true);
  assert.equal(ipad.isIOS, true);

  const ipadDesktop = detectDeviceProfile({
    userAgent: MAC_UA,
    platform: 'MacIntel',
    maxTouchPoints: 5,
    coarsePointer: false,
    viewportWidth: 1180,
    viewportHeight: 820,
  });
  assert.equal(ipadDesktop.kind, 'tablet');
  assert.equal(ipadDesktop.isIOS, true);

  const androidTablet = detectDeviceProfile({
    userAgent: ANDROID_TABLET_UA,
    maxTouchPoints: 5,
    coarsePointer: true,
    viewportWidth: 1280,
    viewportHeight: 800,
  });
  assert.equal(androidTablet.kind, 'tablet');
  assert.equal(androidTablet.isAndroid, true);
});

test('desktop stays desktop, also with a touch display', () => {
  const desktop = detectDeviceProfile({
    userAgent: WINDOWS_UA,
    maxTouchPoints: 0,
    coarsePointer: false,
    viewportWidth: 1920,
    viewportHeight: 1080,
  });
  assert.equal(desktop.kind, 'desktop');
  assert.equal(desktop.isMobile, false);
  assert.equal(desktop.isTouchCapable, false);
  assert.equal(desktop.showTouchControlsByDefault, false);

  const touchLaptop = detectDeviceProfile({
    userAgent: WINDOWS_UA,
    platform: 'Win32',
    maxTouchPoints: 10,
    coarsePointer: false,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(touchLaptop.kind, 'desktop');
  assert.equal(touchLaptop.isMobile, false);
  assert.equal(touchLaptop.isTouchCapable, true);
  assert.equal(touchLaptop.showTouchControlsByDefault, false);

  const mac = detectDeviceProfile({
    userAgent: MAC_UA,
    platform: 'MacIntel',
    maxTouchPoints: 0,
    coarsePointer: false,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(mac.kind, 'desktop');
});

test('detects phones in desktop-site mode by touch and small screen size', () => {
  const desktopUa =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  const phoneDesktopMode = detectDeviceProfile({
    userAgent: desktopUa,
    platform: 'Linux x86_64',
    maxTouchPoints: 5,
    coarsePointer: true,
    viewportWidth: 980,
    viewportHeight: 441,
    screenWidth: 800,
    screenHeight: 360,
  });
  assert.equal(phoneDesktopMode.kind, 'phone');
  assert.equal(phoneDesktopMode.isMobile, true);
  assert.equal(phoneDesktopMode.showTouchControlsByDefault, true);

  const phoneFinePointer = detectDeviceProfile({
    userAgent: desktopUa,
    platform: 'Linux x86_64',
    maxTouchPoints: 5,
    coarsePointer: false,
    viewportWidth: 667,
    viewportHeight: 375,
    screenWidth: 667,
    screenHeight: 375,
  });
  assert.equal(phoneFinePointer.kind, 'phone');

  const androidTabletDesktopMode = detectDeviceProfile({
    userAgent: desktopUa,
    platform: 'Linux x86_64',
    maxTouchPoints: 5,
    coarsePointer: true,
    viewportWidth: 1280,
    viewportHeight: 800,
    screenWidth: 1280,
    screenHeight: 800,
  });
  assert.equal(androidTabletDesktopMode.kind, 'tablet');

  const touchLaptop = detectDeviceProfile({
    userAgent: WINDOWS_UA,
    platform: 'Win32',
    maxTouchPoints: 10,
    coarsePointer: false,
    viewportWidth: 1366,
    viewportHeight: 768,
    screenWidth: 1920,
    screenHeight: 1080,
  });
  assert.equal(touchLaptop.kind, 'desktop');
});

test('falls back to touch + coarse pointer when the user agent is empty', () => {
  const phoneFallback = detectDeviceProfile({
    userAgent: '',
    maxTouchPoints: 5,
    coarsePointer: true,
    viewportWidth: 844,
    viewportHeight: 390,
  });
  assert.equal(phoneFallback.kind, 'phone');

  const tabletFallback = detectDeviceProfile({
    userAgent: '',
    maxTouchPoints: 5,
    coarsePointer: true,
    viewportWidth: 1024,
    viewportHeight: 768,
  });
  assert.equal(tabletFallback.kind, 'tablet');

  const desktopFallback = detectDeviceProfile({
    userAgent: '',
    maxTouchPoints: 0,
    coarsePointer: false,
    viewportWidth: 1280,
    viewportHeight: 720,
  });
  assert.equal(desktopFallback.kind, 'desktop');
});
