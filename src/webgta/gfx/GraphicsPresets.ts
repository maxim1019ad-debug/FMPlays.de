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
  /** Schattenkarte höchstens so oft pro Sekunde neu backen (0 = jeden Frame). */
  shadowUpdateHz: number;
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
  /** Chunk-Radius in Chunk-Einheiten (160 m), unabhängig von der Sichtweite. */
  chunkRadius: number;
  /** Bildratenlimit (0 = unbegrenzt). */
  maxFps: number;
  /** Untergrenze der dynamischen Auflösungsskalierung (0.6..1.0). */
  minResolutionScale: number;
  /** Wolken-/Himmel-Detailstufe (1 = volle 4 FBM-Oktaven). */
  skyDetail: number;
  /** Echte HDRI-Umgebung laden (Low: prozeduraler Sky-Fallback). */
  hdri: boolean;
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
    shadowUpdateHz: 0,
    bloom: false,
    bloomResolutionScale: 0.5,
    bloomStrength: 0.35,
    bloomRadius: 0.4,
    bloomThreshold: 0.5,
    fogDensityScale: 1.25,
    renderDistance: 240,
    chunkViewDistance: 120,
    chunkRadius: 1,
    maxFps: 30,
    minResolutionScale: 0.6,
    skyDetail: 0.35,
    hdri: false,
    trafficDensity: 0.35,
    pedestrianDensity: 0.3,
    particleBudget: 250,
    textureSize: 512,
    anisotropy: 1,
    rainEnabled: false,
    atmosphere: false,
    summary: 'Keine Schatten, kein Bloom, 512-px-Texturen, 1 Chunk Radius, 30 FPS, wenig Verkehr – für Handys.',
  },
  medium: {
    name: 'medium',
    label: 'Medium',
    pixelRatioCap: 1.5,
    antialias: false,
    shadows: true,
    shadowMapSize: 1024,
    shadowCameraSize: 55,
    shadowUpdateHz: 20,
    bloom: true,
    bloomResolutionScale: 0.5,
    bloomStrength: 0.55,
    bloomRadius: 0.55,
    bloomThreshold: 0.45,
    fogDensityScale: 1.05,
    renderDistance: 380,
    chunkViewDistance: 180,
    chunkRadius: 2,
    maxFps: 60,
    minResolutionScale: 0.65,
    skyDetail: 0.7,
    hdri: true,
    trafficDensity: 0.65,
    pedestrianDensity: 0.6,
    particleBudget: 600,
    textureSize: 1024,
    anisotropy: 4,
    rainEnabled: true,
    atmosphere: true,
    summary: 'Schatten 1024 px, halbes Bloom, 1024-px-Texturen, mittlere Details – Standard für starke Handys und Laptops.',
  },
  high: {
    name: 'high',
    label: 'High',
    pixelRatioCap: 2,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    shadowCameraSize: 70,
    shadowUpdateHz: 30,
    bloom: true,
    bloomResolutionScale: 1,
    bloomStrength: 0.75,
    bloomRadius: 0.62,
    bloomThreshold: 0.35,
    fogDensityScale: 1,
    renderDistance: 700,
    chunkViewDistance: 260,
    chunkRadius: 2,
    maxFps: 60,
    minResolutionScale: 0.75,
    skyDetail: 1,
    hdri: true,
    trafficDensity: 1,
    pedestrianDensity: 1,
    particleBudget: 1400,
    textureSize: 2048,
    anisotropy: 8,
    rainEnabled: true,
    atmosphere: true,
    summary: 'Schatten 2048 px, volles Bloom, 2048-px-Texturen, dichte Stadt, hohe Sichtweite – für Desktop-GPUs.',
  },
};

export const GRAPHICS_PRESET_NAMES: readonly GraphicsPresetName[] = ['low', 'medium', 'high'];

export interface DeviceInfo {
  mobile: boolean;
  hardwareConcurrency: number;
  deviceMemoryGb: number;
  devicePixelRatio: number;
  reducedMotion: boolean;
  /** Kleiner Bildschirm (Handy/Tablet hochkant oder schmales Fenster). */
  smallScreen?: boolean;
}

/**
 * Leitet aus Geräte-Eigenschaften ein sinnvolles Start-Preset ab.
 * Handy/Touch: Low (kleine Bildschirme oder schwache Geräte) bzw. Medium bei starken Geräten.
 * Desktop: High, bei schwacher Hardware Medium.
 */
export function detectDefaultPreset(info: DeviceInfo): GraphicsPresetName {
  if (info.mobile) {
    if (info.smallScreen) return 'low';
    if (info.hardwareConcurrency >= 6 && info.deviceMemoryGb >= 4) return 'medium';
    return 'low';
  }
  if (info.smallScreen) return 'medium';
  if (info.hardwareConcurrency <= 4 || info.deviceMemoryGb <= 4) return 'medium';
  return 'high';
}

export function readDeviceInfo(): DeviceInfo {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return {
      mobile: false,
      hardwareConcurrency: 4,
      deviceMemoryGb: 4,
      devicePixelRatio: 1,
      reducedMotion: false,
      smallScreen: false,
    };
  }
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } };
  const ua = nav.userAgent ?? '';
  const touch = nav.maxTouchPoints > 1;
  const mobile =
    nav.userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua) ||
    (touch && /Macintosh/.test(ua)) ||
    (touch && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
  const screenMin = Math.min(
    window.screen?.width ?? window.innerWidth ?? 1280,
    window.screen?.height ?? window.innerHeight ?? 720,
  );
  const smallScreen = screenMin <= 640 || (mobile && Math.min(window.innerWidth, window.innerHeight) < 560);
  return {
    mobile,
    hardwareConcurrency: nav.hardwareConcurrency || 4,
    deviceMemoryGb: nav.deviceMemory ?? (mobile ? 4 : 8),
    devicePixelRatio: window.devicePixelRatio || 1,
    reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    smallScreen,
  };
}

export function getPreset(name: GraphicsPresetName): GraphicsPreset {
  return GRAPHICS_PRESETS[name];
}

export function isValidPresetName(value: unknown): value is GraphicsPresetName {
  return value === 'low' || value === 'medium' || value === 'high';
}
