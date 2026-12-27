// Regeln für den Installations-Streifen der FMPlays-App (ohne Browser-Abhängigkeit, testbar).
export const INSTALL_WEG_KEY = 'fmplays.app.install-hinweis-weg';
export const INSTALLIERT_KEY = 'fmplays.app.installiert';

export type InstallPlattform = 'ios' | 'android' | 'pc' | 'unbekannt';

export function erkenneInstallPlattform(userAgent: string, maxTouchPoints = 0): InstallPlattform {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua) || (/macintosh/.test(ua) && maxTouchPoints > 1)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/windows|macintosh|linux|cros/.test(ua) && !/mobile/.test(ua)) return 'pc';
  return 'unbekannt';
}

/** Chromium-Browser (Chrome, Edge, Opera, Samsung) können den Installationsdialog zeigen. */
export function istChromiumBrowser(userAgent: string): boolean {
  return /chrome|chromium|edg\/|opr\/|samsungbrowser/i.test(userAgent) && !/firefox/i.test(userAgent);
}

export function istAppModus(standaloneMatch: boolean, navigatorStandalone?: boolean): boolean {
  return standaloneMatch || navigatorStandalone === true;
}

export interface InstallStreifenLage {
  plattform: InstallPlattform;
  appModus: boolean;
  weggeklickt: boolean;
  installiert: boolean;
  promptBereit: boolean;
  chromium: boolean;
}

/** Streifen nur zeigen, wenn die App weder installiert noch weggeklickt ist und Installation möglich ist. */
export function sollInstallStreifenZeigen(lage: InstallStreifenLage): boolean {
  if (lage.appModus || lage.weggeklickt || lage.installiert) return false;
  if (lage.promptBereit) return true;
  if (lage.plattform === 'ios') return true;
  return lage.chromium;
}

export function installUntertitel(plattform: InstallPlattform): string {
  if (plattform === 'ios') return 'Teilen → Zum Startbildschirm';
  if (plattform === 'android') return 'Antippen, installieren und vom Startbildschirm starten.';
  return 'Einmal installieren, FMPlays immer griffbereit.';
}

export function installHinweisText(plattform: InstallPlattform): string {
  if (plattform === 'ios') return 'Tippe unten auf Teilen und dann auf „Zum Startbildschirm“.';
  if (plattform === 'android') return 'Öffne das Browser-Menü und wähle „Installieren“ oder „Zum Startbildschirm hinzufügen“.';
  return 'Klicke das Installationssymbol in der Adressleiste oder öffne das Browser-Menü → „App installieren“.';
}
