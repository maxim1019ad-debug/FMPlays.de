/**
 * Einstieg für /webgta: prüft zuerst den Admin-Vorabzugang.
 * main.ts (Three.js, 3D-Welt) wird erst per dynamischem Import geladen, wenn der Zugang erlaubt ist.
 * Nicht-Admins und Ausgeloggte bekommen nur die Sperrseite – keine Three.js- und Asset-Downloads.
 */
import {
  evaluateWebgtaAccess,
  fetchWebgtaAccount,
  readWebgtaAdminOnlyFlag,
} from './access/adminAccess';
import { GAME_SUBTITLE, GAME_TITLE, WEBGTA_VERSION } from './ui/content';

function setAccessState(state: 'loading' | 'allowed' | 'denied'): void {
  document.documentElement.dataset.webgtaAccess = state;
}

function showAccessScreen(loggedIn: boolean): void {
  setAccessState('denied');
  const loading = document.getElementById('webgta-loading');
  const access = document.getElementById('webgta-access');
  if (loading) loading.hidden = true;
  if (!access) return;

  const setText = (id: string, text: string): void => {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  };

  setText('webgta-access-title', GAME_TITLE);
  setText('webgta-access-sub', GAME_SUBTITLE);
  setText('webgta-access-badge', 'Bald verfügbar');
  setText('webgta-access-text', 'Vorab-Zugang für Admins – Web GTA wird bald für alle geöffnet.');
  setText('webgta-access-version', `Version ${WEBGTA_VERSION}`);

  const denied = document.getElementById('webgta-access-denied');
  if (denied) denied.hidden = !loggedIn;
  if (loggedIn) {
    setText('webgta-access-denied', 'Kein Zugang – dieses Konto ist kein Admin-Konto.');
  }

  const login = document.getElementById('webgta-access-login');
  if (login) {
    login.textContent = loggedIn ? 'Mit anderem Konto anmelden' : 'Anmelden';
    login.setAttribute('href', '/?login=1');
  }

  access.hidden = false;
}

function showBootError(message: string): void {
  const loading = document.getElementById('webgta-loading');
  const error = document.getElementById('webgta-error');
  const text = document.getElementById('webgta-error-text');
  if (loading) loading.hidden = true;
  if (text) text.textContent = message;
  if (error) error.hidden = false;
}

async function startGame(): Promise<void> {
  setAccessState('allowed');
  const access = document.getElementById('webgta-access');
  if (access) access.hidden = true;
  try {
    await import('./main.ts');
  } catch (error) {
    console.error('[WebGTA] Start fehlgeschlagen:', error);
    showBootError('Das Spiel konnte nicht geladen werden. Bitte lade die Seite neu.');
  }
}

async function resolveAccess(): Promise<void> {
  const adminOnly = readWebgtaAdminOnlyFlag();
  if (!adminOnly) {
    await startGame();
    return;
  }
  setAccessState('loading');
  const loadingText = document.getElementById('webgta-loading-text');
  if (loadingText) loadingText.textContent = 'Zugang wird geprüft …';
  const account = await fetchWebgtaAccount();
  const decision = evaluateWebgtaAccess(adminOnly, account);
  if (decision.allowed) {
    await startGame();
    return;
  }
  showAccessScreen(decision.loggedIn);
}

void resolveAccess();
