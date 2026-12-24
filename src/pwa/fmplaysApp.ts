// Registriert den Service Worker der FMPlays-App (Portal unter /).
// Schlägt die Registrierung fehl, läuft das Portal normal weiter.
export function registriereFmplaysApp(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (!import.meta.env.PROD) return;
  if (!('serviceWorker' in navigator)) return;
  const sichererKontext =
    location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!sichererKontext) return;
  const start = (): void => {
    navigator.serviceWorker.register('/sw-fmplays.js', { scope: '/' }).catch((fehler) => {
      console.warn('FMPlays: Service Worker nicht registriert', fehler);
    });
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, {once: true});
}
