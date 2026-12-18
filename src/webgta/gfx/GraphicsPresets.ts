/** Grafik-Presets: ein Ort für alle Performance-/Qualitäts-Schalter. */

export type GraphicsPresetName = 'low' | 'medium' | 'high';

export interface GraphicsPreset {
  name: GraphicsPresetName;
  label: string;
  /** Maximales Pixelverhältnis (devicePixelRatio wird darauf begrenzt). */
  pixelRatioCap: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  shadowCameraSize: number;
  bloom: boolean;
  bloomResolutionScale: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  /** Multiplikator auf die Nebeldichte aus dem Tag-/Nacht-Zyklus. */
  fogDensityScale: number;
  renderDistance: number;
  /** Sichtbare Chunk-Radius in Metern (Welt ab Phase 3). */
  chunkViewDistance: number;
  trafficDensity: number;
  pedestrianDensity: number;
  particleBudget: number;
  /** Texturkantenlänge in Pixeln für prozedurale PBR-Texturen. */
  textureSize: number;
  anisotropy: number;
  rainEnabled: boolean;
  /** Vögel, Flugzeugblinker, Neon-Wasserreflexionen (Low: aus). */
  atmosphere: boolean;
  summary: string;
}

export const GRAPHICS_PRESETS: Readonly<Record<GraphicsPresetName, GraphicsPreset>> = {
  low: {
    name: 'low',
    label: 'Low',
    pixelRatioCap: 1,
    antialias: false,
    shadows: false,
    shadowMapSize: 512,
    shadowCameraSize: 40,
    bloom: false,
    bloomResolutionScale: 0.5,
    bloomStrength: 0.35,
    bloomRadius: 0.4,
    bloomThreshold: 0.5,
    fogDensityScale: 1.25,
    renderDistance: 260,
    chunkViewDistance: 110,
    trafficDensity: 0.35,
    pedestrianDensity: 0.3,
    particleBudget: 250,
    textureSize: 512,
    anisotropy: 1,
    rainEnabled: false,
    atmosphere: false,
    summary: 'Keine Schatten, kein Bloom, 512-px-Texturen, keine Atmosphaeten-Effekte, dünner Verkehr – für schwache Handys.',
  },
  medium: {
    name: 'medium',
    label: 'Medium',
    pixelRatioCap: 1.5,
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    shadowCameraSize: 55,
    bloom: true,
    bloomResolutionScale: 0.5,
    bloomStrength: 0.55,
    bloomRadius: 0.55,
    bloomThreshold: 0.45,
    fogDensityScale: 1.05,
    renderDistance: 420,
    chunkViewDistance: 170,
    trafficDensity: 0.65,
    pedestrianDensity: 0.6,
    particleBudget: 600,
    textureSize: 512,
    anisotropy: 4,
    rainEnabled: true,
    atmosphere: true,
    summary: 'Schatten 1024 px, leichtes Bloom, 512-px-Texturen, Vögel und Neon-Reflexionen – Standard für Handys und Laptops.',
  },
  high: {
    name: 'high',
    label: 'High',
    pixelRatioCap: 2,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    shadowCameraSize: 70,
    bloom: true,
    bloomResolutionScale: 1,
    bloomStrength: 0.75,
    bloomRadius: 0.62,
    bloomThreshold: 0.35,
    fogDensityScale: 1,
    renderDistance: 700,
    chunkViewDistance: 260,
    trafficDensity: 1,
    pedestrianDensity: 1,
    particleBudget: 1400,
    textureSize: 512,
    anisotropy: 8,
    rainEnabled: true,
    atmosphere: true,
    summary: 'Schatten 2048 px, volles Bloom, dichte Stadt, hohe Sichtweite, alle Atmosphaeten-Effekte – für Desktop-GPUs.',
  },
};

export const GRAPHICS_PRESET_NAMES: readonly GraphicsPresetName[] = ['low', 'medium', 'high'];

export interface DeviceInfo {
  mobile: boolean;
  hardwareConcurrency: number;
  deviceMemoryGb: number;
  devicePixelRatio: number;
  reducedMotion: boolean;
}

/** Leitet aus Geräte-Eigenschaften ein sinnvolles Start-Preset ab. */
export function detectDefaultPreset(info: DeviceInfo): GraphicsPresetName {
  if (info.mobile) {
    // Moderne Handys schaffen Medium; ältere oder schwache Geräte starten auf Low.
    if (info.hardwareConcurrency >= 6 && info.deviceMemoryGb >= 4) return 'medium';
    return 'low';
  }
  if (info.hardwareConcurrency <= 4 || info.deviceMemoryGb <= 4) return 'medium';
  return 'high';
}

export function readDeviceInfo(): DeviceInfo {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return { mobile: false, hardwareConcurrency: 4, deviceMemoryGb: 4, devicePixelRatio: 1, reducedMotion: false };
  }
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } };
  const ua = nav.userAgent ?? '';
  const mobile =
    nav.userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua) ||
    (nav.maxTouchPoints > 1 && /Macintosh/.test(ua));
  return {
    mobile,
    hardwareConcurrency: nav.hardwareConcurrency || 4,
    deviceMemoryGb: nav.deviceMemory ?? (mobile ? 4 : 8),
    devicePixelRatio: window.devicePixelRatio || 1,
    reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  };
}

export function getPreset(name: GraphicsPresetName): GraphicsPreset {
  return GRAPHICS_PRESETS[name];
}

export function isValidPresetName(value: unknown): value is GraphicsPresetName {
  return value === 'low' || value === 'medium' || value === 'high';
}
