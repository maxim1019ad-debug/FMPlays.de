/**
 * Typisierte Pub/Sub-Brücke für Web GTA.
 * Listener-Fehler werden isoliert, damit ein defekter Listener nie die Simulation stoppt.
 */
export type EventHandler<Payload> = (payload: Payload) => void;

export type EventMap = Record<string, unknown>;

export class EventBus<Events extends Record<keyof Events, unknown>> {
  private readonly listeners = new Map<keyof Events, Set<EventHandler<never>>>();
  private readonly onError: (event: keyof Events, error: unknown) => void;

  constructor(onError?: (event: keyof Events, error: unknown) => void) {
    this.onError =
      onError ??
      ((event, error) => {
        console.error(`[WebGTA EventBus] Listener für "${String(event)}" warf einen Fehler:`, error);
      });
  }

  /** Registriert einen Listener und gibt die Abmelde-Funktion zurück. */
  on<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<never>);
    return () => {
      this.off(event, handler);
    };
  }

  /** Registriert einen Listener, der nach dem ersten Event automatisch entfernt wird. */
  once<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void {
    const wrapped: EventHandler<Events[K]> = (payload) => {
      this.off(event, wrapped);
      handler(payload);
    };
    return this.on(event, wrapped);
  }

  off<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(handler as EventHandler<never>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  /** Zustellung an eine Kopie der Liste – Listener dürfen sich während emit ab-/anmelden. */
  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    const snapshot = Array.from(set);
    for (const listener of snapshot) {
      // Listener könnten sich während der Zustellung abgemeldet haben.
      if (!set.has(listener)) continue;
      try {
        (listener as EventHandler<Events[K]>)(payload);
      } catch (error) {
        this.onError(event, error);
      }
    }
  }

  listenerCount<K extends keyof Events>(event: K): number {
    return this.listeners.get(event)?.size ?? 0;
  }

  clear<K extends keyof Events>(event?: K): void {
    if (event === undefined) {
      this.listeners.clear();
    } else {
      this.listeners.delete(event);
    }
  }
}
