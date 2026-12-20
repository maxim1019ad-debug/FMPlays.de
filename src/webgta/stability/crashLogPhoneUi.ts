import {
  CrashLog,
  readCrashLogFromBrowser,
  type CrashEntry,
} from './crashGuard';

/**
 * Handy-App „Fehlerprotokoll“ (v9.10): zeigt abgefangene Fehler in einfachem Deutsch
 * und den technischen Text darunter, damit Max nachsehen kann, was passiert ist.
 */

function formatTime(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return '';
  try {
    return new Date(at).toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function renderEntry(entry: CrashEntry): HTMLElement {
  const card = document.createElement('div');
  card.className = 'wg-crashlog-entry';

  const head = document.createElement('div');
  head.className = 'wg-crashlog-head';
  const time = document.createElement('span');
  time.className = 'wg-crashlog-time';
  time.textContent = formatTime(entry.at);
  const where = document.createElement('span');
  where.className = 'wg-crashlog-where';
  where.textContent = entry.where;
  head.append(time, where);

  const message = document.createElement('p');
  message.className = 'wg-crashlog-message';
  message.textContent = entry.message;

  card.append(head, message);

  if (entry.detail) {
    const detail = document.createElement('details');
    detail.className = 'wg-crashlog-detail';
    const summary = document.createElement('summary');
    summary.textContent = 'Technischer Text';
    const code = document.createElement('pre');
    code.className = 'wg-crashlog-code';
    code.textContent = entry.detail;
    detail.append(summary, code);
    card.append(detail);
  }
  return card;
}

export function renderCrashLogPhoneApp(entries: readonly CrashEntry[] = readCrashLogFromBrowser()): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'wg-crashlog';

  const intro = document.createElement('p');
  intro.className = 'wg-crashlog-intro';
  intro.textContent =
    'Hier stehen Fehler, die das Spiel abgefangen hat. Oben steht die Meldung in einfachem Deutsch, darunter der technische Text für Max.';
  wrap.append(intro);

  if (entries.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'wg-phone-empty';
    empty.textContent = 'Alles gut – es wurde noch kein Fehler gemeldet.';
    wrap.append(empty);
    return wrap;
  }

  const list = document.createElement('div');
  list.className = 'wg-crashlog-list';
  for (const entry of entries.slice(0, 20)) list.append(renderEntry(entry));
  wrap.append(list);

  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'wg-phone-btn wg-crashlog-clear';
  clear.textContent = 'Protokoll leeren';
  clear.addEventListener('click', () => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) new CrashLog(window.localStorage).clear();
    } catch {
      // Protokoll leeren ist optional.
    }
    wrap.replaceWith(renderCrashLogPhoneApp([]));
  });
  wrap.append(clear);
  return wrap;
}
