/** Grafik-Presets: ein Ort für alle Performance-/Qualitäts-Schalter. */

export type GraphicsPresetName = 'low' | 'medium' | 'high' | 'ultra';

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
  /** Umgebungsverdeckung (SSAO) in der Post-Pipeline. */
  ssao: boolean;
  /** Stärke der Umgebungsverdeckung 0..1. */
  ssaoIntensity: number;
  /** Farbfilter / Color Grading (Neon-Bay-Look) in der Post-Pipeline. */
  colorGrading: boolean;
  /** Vignette-Stärke 0..1 (0 = aus). */
  vignette: number;
  /** Filmkörnung 0..1 (0 = aus). */
  filmGrain: number;
  /** Multiplikator auf die Nebeldichte aus dem Tag-/Nacht-Zyklus. */
  fogDensityScale: number;
  renderDistance: number;
  /** Sichtbare Chunk-Radius in Metern (Welt ab Phase 3). */
  chunkViewDistance: number;
  /** Chunk-Radius in Chunk-Einheiten (160 m), unabhängig von der Sichtweite. */
  chunkRadius: number;
  /** Detailstufe der gebackenen Chunks (0 = leicht, 1 = mittel, 2 = voll). */
  detailLevel: number;
  /** Bildratenlimit (0 = unbegrenzt). */
  maxFps: number;
  /** Untergrenze der dynamischen Auflösungsskalierung (0.6..1.0). */
  minResolutionScale: number;
  /** Wolken-/Himmel-Detailstufe (1 = volle 4 FBM-Oktaven). */
  skyDetail: number;
  /** Echte HDRI-Umgebung laden (Low: einfache Environment-Farbe statt HDRI). */
  hdri: boolean;
  /** Multiplikator auf die Umgebungsreflexion (scene.environmentIntensity, HDRI). */
  envIntensity: number;
  /** Multiplikator auf envMapIntensity der Welt-/Fahrzeugmaterialien (Lack, Glas, nass). */
  materialReflection: number;
  /** Leichte God-Rays / Sonnenstrahlen am tief stehenden Sonnenuntergang (nur Hoch/Ultra). */
  godRays: boolean;
  trafficDensity: number;
  pedestrianDensity: number;
  particleBudget: number;
  /** Texturkantenlänge in Pixeln für prozedurale PBR-Texturen. */
  textureSize: number;
  anisotropy: number;
  rainEnabled: boolean;
  /** Vögel, Flugzeugblinker, Neon-Wasserreflexionen (Low: aus). */
  atmosphere: boolean;
  /** Spiegelungen auf nassem Asphalt bei Regen (Neon-Streifen, 1 InstancedMesh). */
  reflections: boolean;
  /** Kontaktschatten unter Fahrzeugen (1 InstancedMesh). */
  contactShadows: boolean;
  summary: string;
}

export const GRAPHICS_PRESETS: Readonly<Record<GraphicsPresetName, GraphicsPreset>> = {
  low: {
    name: 'low',
    label: 'Niedrig',
    pixelRatioCap: 0.9,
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
    ssao: false,
    ssaoIntensity: 0,
    colorGrading: false,
    vignette: 0,
    filmGrain: 0,
    fogDensityScale: 1.2,
    renderDistance: 240,
    chunkViewDistance: 120,
    chunkRadius: 1,
    detailLevel: 0,
    maxFps: 30,
    minResolutionScale: 0.6,
    skyDetail: 0.35,
    hdri: false,
    envIntensity: 1,
    materialReflection: 0.45,
    godRays: false,
    trafficDensity: 0.35,
    pedestrianDensity: 0.3,
    particleBudget: 220,
    textureSize: 512,
    anisotropy: 1,
    rainEnabled: false,
    atmosphere: false,
    reflections: false,
    contactShadows: false,
    summary: 'Alles Teure aus: keine Schatten, kein Bloom, kein SSAO, keine HDRI (nur Umgebungsfarbe), 512-px-Texturen, wenig Verkehr, 30 FPS – für mittlere Handys.',
  },
  medium: {
    name: 'medium',
    label: 'Mittel',
    pixelRatioCap: 1.5,
    antialias: false,
    shadows: true,
    shadowMapSize: 1024,
    shadowCameraSize: 55,
    shadowUpdateHz: 20,
    bloom: true,
    bloomResolutionScale: 0.5,
    bloomStrength: 0.38,
    bloomRadius: 0.45,
    bloomThreshold: 0.55,
    ssao: false,
    ssaoIntensity: 0,
    colorGrading: true,
    vignette: 0.16,
    filmGrain: 0.012,
    fogDensityScale: 1.05,
    renderDistance: 380,
    chunkViewDistance: 180,
    chunkRadius: 2,
    detailLevel: 1,
    maxFps: 60,
    minResolutionScale: 0.65,
    skyDetail: 0.7,
    hdri: true,
    envIntensity: 0.9,
    materialReflection: 0.75,
    godRays: false,
    trafficDensity: 0.65,
    pedestrianDensity: 0.6,
    particleBudget: 600,
    textureSize: 1024,
    anisotropy: 4,
    rainEnabled: true,
    atmosphere: true,
    reflections: false,
    contactShadows: false,
    summary: 'Guter Kompromiss: Schatten 1024 px, halbes Bloom, leichte Farbfilter, HDRI (1k) mit sanften Reflexionen, 1024-px-Texturen, mittlere Details – Standard am Handy.',
  },
  high: {
    name: 'high',
    label: 'Hoch',
    pixelRatioCap: 2,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    shadowCameraSize: 70,
    shadowUpdateHz: 30,
    bloom: true,
    bloomResolutionScale: 1,
    bloomStrength: 0.5,
    bloomRadius: 0.5,
    bloomThreshold: 0.55,
    ssao: true,
    ssaoIntensity: 0.75,
    colorGrading: true,
    vignette: 0.24,
    filmGrain: 0.022,
    fogDensityScale: 1.02,
    renderDistance: 700,
    chunkViewDistance: 260,
    chunkRadius: 2,
    detailLevel: 2,
    maxFps: 60,
    minResolutionScale: 0.75,
    skyDetail: 1,
    hdri: true,
    envIntensity: 1.05,
    materialReflection: 1,
    godRays: true,
    trafficDensity: 1,
    pedestrianDensity: 1,
    particleBudget: 1400,
    textureSize: 2048,
    anisotropy: 8,
    rainEnabled: true,
    atmosphere: true,
    reflections: true,
    contactShadows: true,
    summary: 'Schatten 2048 px, volles Bloom, SSAO, Color Grading, Vignette, Filmkorn, nasse Straßen-Reflexionen, Kontaktschatten, dichte Stadt – für PC-GPUs.',
  },
  ultra: {
    name: 'ultra',
    label: 'Ultra',
    pixelRatioCap: 2,
    antialias: true,
    shadows: true,
    shadowMapSize: 4096,
    shadowCameraSize: 85,
    shadowUpdateHz: 60,
    bloom: true,
    bloomResolutionScale: 1,
    bloomStrength: 0.58,
    bloomRadius: 0.55,
    bloomThreshold: 0.52,
    ssao: true,
    ssaoIntensity: 1,
    colorGrading: true,
    vignette: 0.3,
    filmGrain: 0.03,
    fogDensityScale: 1.12,
    renderDistance: 950,
    chunkViewDistance: 340,
    chunkRadius: 3,
    detailLevel: 2,
    maxFps: 60,
    minResolutionScale: 0.85,
    skyDetail: 1,
    hdri: true,
    envIntensity: 1.15,
    materialReflection: 1.2,
    godRays: true,
    trafficDensity: 1.25,
    pedestrianDensity: 1.25,
    particleBudget: 2400,
    textureSize: 2048,
    anisotropy: 16,
    rainEnabled: true,
    atmosphere: true,
    reflections: true,
    contactShadows: true,
    summary: 'Maximale Grafik: Schatten 4096 px, SSAO volle Stärke, kräftiges Bloom, dichter Nebel, mehr Verkehr, weite Sicht, 16× Texturfilter – nur für starke PCs.',
  },
};

export const GRAPHICS_PRESET_NAMES: readonly GraphicsPresetName[] = ['low', 'medium', 'high', 'ultra'];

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
 * Handy: Standard Mittel, schwache Geräte (wenig Kerne/RAM) Niedrig.
 * Desktop: Standard Hoch, schwache Hardware Mittel. Ultra wird nie automatisch gewählt.
 */
export function detectDefaultPreset(info: DeviceInfo): GraphicsPresetName {
  if (info.mobile) {
    if (info.hardwareConcurrency <= 4 || info.deviceMemoryGb <= 3) return 'low';
    return 'medium';
  }
  if (info.hardwareConcurrency <= 4 || info.deviceMemoryGb <= 4) return 'medium';
  return 'high';
}

/** Software-Renderer und sehr schwache GPUs (nur Vorschlag beim ersten Start, nie Ultra). */
const SOFTWARE_RENDERER_RE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;
const WEAK_MOBILE_GPU_RE = /mali-[4t]|mali-400|adreno \(?[tm]?[1-4]\d\d|powervr|intel hd graphics [23]/i;

/**
 * Verbessert den Start-Vorschlag mit der WebGL-GPU-Kennung (z. B. Software-Renderer → Niedrig).
 * Reine Funktion, testbar. Max kann die Stufe im Menü jederzeit umstellen; die Wahl wird gespeichert.
 */
export function detectPresetFromGpu(info: DeviceInfo, rendererString: string | null | undefined): GraphicsPresetName {
  const base = detectDefaultPreset(info);
  if (!rendererString) return base;
  if (SOFTWARE_RENDERER_RE.test(rendererString)) return 'low';
  if (info.mobile && WEAK_MOBILE_GPU_RE.test(rendererString)) return 'low';
  return base;
}

/** Liest die GPU-Kennung aus einem WebGL-Kontext (leer, wenn der Browser sie verbirgt). */
export function readRendererString(gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined): string | null {
  if (!gl) return null;
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const raw = ext ? gl.getParameter((ext as { UNMASKED_RENDERER_WEBGL: number }).UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return typeof raw === 'string' && raw.length > 0 ? raw : null;
  } catch {
    return null;
  }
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
  return value === 'low' || value === 'medium' || value === 'high' || value === 'ultra';
}
