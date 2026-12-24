// Registriert den Service Worker für Europa-Krone, damit die Seite als App installierbar ist
// und nach dem ersten Laden ohne Netz startet. Schlägt die Registrierung fehl, läuft das Spiel normal weiter.
export function registriereEuropaApp(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const sichererKontext =
    location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!sichererKontext) return;
  const start = (): void => {
    navigator.serviceWorker.register('/sw-europa.js', {scope: '/europa'}).catch((fehler) => {
      console.warn('Europa-Krone: Service Worker nicht registriert', fehler);
    });
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, {once: true});
}
