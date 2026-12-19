/**
 * Sammlungs-Bibliothek für echte Aufnahmen (public/assets/webgta/audio/*.mp3).
 *
 * Die Dateien werden nach der ersten Nutzer-Geste per fetch geladen und mit
 * decodeAudioData in AudioBuffer umgewandelt. Schlägt ein Laden fehl (offline,
 * Testumgebung ohne Audio-Dekoder), bleibt der Puffer null und die Aufrufer
 * nutzen ihre bisherige Synthese als Fallback.
 */

export const SAMPLE_NAMES = [
  'engine_car_1',
  'engine_car_2',
  'engine_truck',
  'engine_compact_idle',
  'engine_compact_accel',
  'engine_compact_cruise',
  'engine_compact_decel',
  'engine_sport_idle',
  'engine_sport_accel',
  'engine_sport_cruise',
  'engine_sport_decel',
  'engine_muscle_idle',
  'engine_muscle_accel',
  'engine_muscle_cruise',
  'engine_muscle_decel',
  'engine_bus_idle',
  'engine_bus_accel',
  'engine_bus_cruise',
  'engine_bus_decel',
  'engine_motorcycle_idle',
  'engine_motorcycle_accel',
  'engine_motorcycle_cruise',
  'engine_motorcycle_decel',
  'engine_quad_idle',
  'engine_quad_accel',
  'engine_quad_cruise',
  'engine_quad_decel',
  'horn_car_1',
  'horn_car_2',
  'horn_truck_1',
  'tire_screech',
  'gun_pistol',
  'gun_smg',
  'gun_shotgun',
  'gun_revolver',
  'gun_rifle',
  'gun_sniper',
  'gun_pdw',
  'gun_carbine',
  'reload',
  'shell_casing',
  'hit_marker',
  'footstep_concrete',
  'footstep_grass',
  'footstep_sand',
  'footstep_asphalt',
  'footstep_water',
  'door_open',
  'door_close',
  'siren_wail',
  'siren_yelp',
  'police_radio',
  'city_day',
  'city_night',
  'sea',
  'wind',
  'rain',
  'thunder',
  'thunder_far',
  'thunder_near',
  'seagulls',
  'city_crowd',
  'park_birds',
  'lake_water',
  'car_brake',
  'elevator_ding',
  'elevator_door',
  'pickup',
  'cash',
  'mission_success',
  'mission_fail',
  'menu_music',
  'radio_neon_1',
  'radio_neon_2',
  'radio_neon_3',
  'radio_loft_1',
  'radio_loft_2',
  'radio_loft_3',
  'radio_rock_1',
  'radio_rock_2',
  'radio_rock_3',
  'traffic_pass_1',
  'traffic_pass_2',
  'construction',
  'pub_music',
  'market',
  'harbor_crane',
  'lagoon_waves',
  'subway',
  'aircraft_heli',
  'aircraft_plane',
  'voices_1',
  'voices_2',
  'voices_3',
  'voices_4',
  'laugh_1',
  'laugh_2',
  'checkout',
  'door_building_open',
  'door_building_close',
  'tool_screw',
  'tool_impact',
  'workshop_motor',
  'cafe_murmur',
  'cafe_cups',
  'bar_crowd',
  'sprint_burst',
  'jump',
  'land',
  'vault',
  'crouch',
  'weapon_draw',
  'phone_vibrate',
  'phone_ring',
  'medkit',
  'parachute_open',
  'parachute_land',
  'flat_tire',
  'music_day',
  'music_night',
  'music_kiez',
  'music_quiet',
] as const;

export type SampleName = (typeof SAMPLE_NAMES)[number];

const SAMPLE_BASE = '/assets/webgta/audio/';

interface CtxState {
  buffers: Map<SampleName, AudioBuffer>;
  pending: Map<SampleName, Promise<AudioBuffer | null>>;
}

const stateByCtx = new WeakMap<AudioContext, CtxState>();

function getState(ctx: AudioContext): CtxState {
  let state = stateByCtx.get(ctx);
  if (!state) {
    state = { buffers: new Map(), pending: new Map() };
    stateByCtx.set(ctx, state);
  }
  return state;
}

/** Nur in einer echten Browser-/Audio-Umgebung laden (nicht in Node-Tests). */
export function canLoadSamples(ctx: AudioContext | null | undefined): ctx is AudioContext {
  if (!ctx) return false;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
  return typeof ctx.decodeAudioData === 'function';
}

/** Bereits geladener Puffer oder null (Fallback = Synthese). */
export function getSample(ctx: AudioContext | null | undefined, name: SampleName): AudioBuffer | null {
  if (!ctx) return null;
  const state = stateByCtx.get(ctx);
  return state?.buffers.get(name) ?? null;
}

function loadOne(ctx: AudioContext, name: SampleName): Promise<AudioBuffer | null> {
  const state = getState(ctx);
  const existing = state.pending.get(name);
  if (existing) return existing;
  const promise = (async (): Promise<AudioBuffer | null> => {
    try {
      if (!canLoadSamples(ctx)) return null;
      const response = await fetch(`${SAMPLE_BASE}${name}.mp3`);
      if (!response.ok) return null;
      const data = await response.arrayBuffer();
      const buffer = await new Promise<AudioBuffer>((resolve, reject) => {
        try {
          const result = ctx.decodeAudioData(data, resolve, reject);
          if (result && typeof (result as Promise<AudioBuffer>).then === 'function') {
            (result as Promise<AudioBuffer>).then(resolve, reject);
          }
        } catch (error) {
          reject(error);
        }
      });
      state.buffers.set(name, buffer);
      return buffer;
    } catch {
      // Datei fehlt oder ist nicht dekodierbar: Synthese-Fallback bleibt aktiv.
      return null;
    }
  })();
  state.pending.set(name, promise);
  return promise;
}

/** Lädt die genannten Aufnahmen parallel. Fehler werden still behandelt. */
export function ensureSamples(ctx: AudioContext | null | undefined, names: readonly SampleName[]): Promise<void> {
  if (!canLoadSamples(ctx)) return Promise.resolve();
  return Promise.all(names.map((name) => loadOne(ctx, name))).then(() => undefined);
}

/** Startet das Laden ohne auf das Ergebnis zu warten (dedupliziert automatisch). */
export function preloadSamples(ctx: AudioContext | null | undefined, names: readonly SampleName[]): void {
  if (!canLoadSamples(ctx)) return;
  void ensureSamples(ctx, names);
}

/** Kurzer Helfer: spielt einen fertigen Puffer am Ziel-Bus ab und räumt danach auf. */
export function startBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  destination: AudioNode,
  options?: {
    time?: number;
    offset?: number;
    duration?: number;
    gain?: number;
    playbackRate?: number;
    loop?: boolean;
  },
): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = options?.loop === true;
  if (options?.playbackRate !== undefined) src.playbackRate.value = options.playbackRate;
  const gain = ctx.createGain();
  gain.gain.value = options?.gain ?? 1;
  src.connect(gain).connect(destination);
  const time = options?.time ?? ctx.currentTime;
  const offset = options?.offset ?? 0;
  if (options?.duration !== undefined) src.start(time, offset, options.duration);
  else src.start(time, offset);
  src.onended = () => {
    try {
      src.disconnect();
      gain.disconnect();
    } catch {
      // Nodes waren schon getrennt.
    }
  };
  return src;
}
