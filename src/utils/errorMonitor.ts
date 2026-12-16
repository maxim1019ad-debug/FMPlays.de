import { getAuthToken, reportClientErrors } from '../portal/apiClient';

export interface ClientErrorEvent {
  id: number;
  type: 'window.onerror' | 'unhandledrejection';
  message: string;
  stack?: string;
  time: number;
}

export interface ClientErrorSnapshot {
  fps: number;
  errors: ClientErrorEvent[];
}

const MAX_ERRORS = 80;
let nextId = 1;
let snapshot: ClientErrorSnapshot = { fps: 0, errors: [] };
const listeners = new Set<(value: ClientErrorSnapshot) => void>();
let lastServerReportAt = 0;
let lowFpsSamples = 0;

function reportCriticalErrors(): void {
  if (!getAuthToken() || Date.now() - lastServerReportAt < 60_000) return;
  const recent = snapshot.errors.slice(-10).map(({ type, message, stack }) => ({ type, message, stack }));
  if (!recent.length && !(snapshot.fps > 0 && snapshot.fps < 20 && lowFpsSamples >= 5)) return;
  lastServerReportAt = Date.now();
  void reportClientErrors({ fps: snapshot.fps, errors: recent }).catch((error: unknown) => {
    console.warn('[FMPlays Error Watcher] Server report failed:', error);
  });
}

function publish(): void {
  const value = { fps: snapshot.fps, errors: [...snapshot.errors] };
  for (const listener of listeners) listener(value);
}

function addError(type: ClientErrorEvent['type'], message: string, stack?: string): void {
  snapshot.errors = [
    ...snapshot.errors,
    { id: nextId++, type, message: message.slice(0, 1000), stack: stack?.slice(0, 4000), time: Date.now() },
  ].slice(-MAX_ERRORS);
  publish();
  reportCriticalErrors();
}

export function getClientErrorSnapshot(): ClientErrorSnapshot {
  return { fps: snapshot.fps, errors: [...snapshot.errors] };
}

export function subscribeToClientErrors(listener: (value: ClientErrorSnapshot) => void): () => void {
  listeners.add(listener);
  listener(getClientErrorSnapshot());
  return () => listeners.delete(listener);
}

export function clearClientErrors(): void {
  snapshot.errors = [];
  publish();
}

export function startGlobalErrorMonitor(): () => void {
  const previousOnError = window.onerror;
  const onError: OnErrorEventHandler = (message, source, line, column, error) => {
    const details = error instanceof Error ? error.message : String(message);
    addError(
      'window.onerror',
      `${details}${source ? ` (${source}:${line ?? 0}:${column ?? 0})` : ''}`,
      error instanceof Error ? error.stack : undefined,
    );
    if (typeof previousOnError === 'function') {
      return previousOnError.call(window, message, source, line, column, error);
    }
    return false;
  };
  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const message = reason instanceof Error ? reason.message : String(reason ?? 'Unbekannter Promise-Fehler');
    addError('unhandledrejection', message, reason instanceof Error ? reason.stack : undefined);
  };

  window.onerror = onError;
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  let frameCount = 0;
  let lastSample = performance.now();
  let frameHandle = 0;
  const sampleFps = (time: number) => {
    frameCount++;
    const elapsed = time - lastSample;
    if (elapsed >= 1000) {
      snapshot.fps = Math.round((frameCount * 1000) / elapsed);
      lowFpsSamples = snapshot.fps > 0 && snapshot.fps < 20 ? lowFpsSamples + 1 : 0;
      frameCount = 0;
      lastSample = time;
      publish();
      reportCriticalErrors();
    }
    frameHandle = window.requestAnimationFrame(sampleFps);
  };
  frameHandle = window.requestAnimationFrame(sampleFps);

  return () => {
    if (window.onerror === onError) window.onerror = previousOnError;
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
    window.cancelAnimationFrame(frameHandle);
  };
}
