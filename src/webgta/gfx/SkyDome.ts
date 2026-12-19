import * as THREE from 'three';
import type { DayCycleState } from './dayCycle';

const SKY_VERTEX_SHADER = /* glsl */ `
varying vec3 vDirection;

void main() {
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uSunColor;
uniform vec3 uMoonColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uFogColor;
uniform vec3 uCloudTop;
uniform vec3 uCloudBottom;
uniform vec3 uCityGlow;
uniform float uNight;
uniform float uTime;
uniform float uSunDisc;
uniform float uStarVisibility;
uniform float uCloudCoverage;
uniform float uWind;
uniform float uDetail;
uniform float uRays;
uniform float uFlash;

varying vec3 vDirection;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float cloudFbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.52;
  mat2 rotation = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    value += amplitude * valueNoise(p);
    p = rotation * p * 2.07 + vec2(13.7, 7.3);
    amplitude *= 0.5;
  }
  return value;
}

float cloudFbm2(vec2 p) {
  float value = 0.55 * valueNoise(p);
  p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.07 + vec2(13.7, 7.3);
  value += 0.28 * valueNoise(p);
  return value;
}

void main() {
  vec3 dir = normalize(vDirection);
  float h = dir.y;

  // Verlauf Himmel → Horizont
  float gradient = pow(clamp(h, 0.0, 1.0), 0.52);
  vec3 color = mix(uHorizon, uZenith, gradient);

  // Unter dem Horizont weich in die Nebelfarbe übergehen (kein harter Übergang zur Szene)
  float below = smoothstep(0.03, -0.14, h);
  color = mix(color, uFogColor, below);

  // Sonne: Scheibe + Hof + weicher Linsenglanz + warmes Horizontleuchten
  vec3 sunDirNorm = normalize(uSunDir);
  float sunDot = max(dot(dir, sunDirNorm), 0.0);
  float sunDisc = smoothstep(0.99945, 0.99982, sunDot) * uSunDisc;
  float sunHalo = pow(sunDot, 240.0) * 1.25 + pow(sunDot, 22.0) * 0.34;
  float horizonMask = 1.0 - smoothstep(0.0, 0.5, abs(h));
  // Breiter, weicher Glanz (Linsenglanz-Anmutung, ohne extra Post-Pass)
  float lensGlow = pow(sunDot, 6.0) * 0.26 + pow(sunDot, 2.5) * 0.08;
  float sunGlow = sunHalo * uSunDisc + (pow(sunDot, 5.0) * horizonMask * 0.42 + lensGlow * horizonMask) * uSunDisc;
  color += uSunColor * (sunDisc * 7.5 + sunGlow) * (1.0 - uNight * 0.82);

  // Sonnenuntergang: breites, warmes Glühen am Horizont rund um die Sonne.
  float lowSunAmt = smoothstep(0.5, 0.02, abs(sunDirNorm.y)) * (1.0 - uNight * 0.65);
  float sunsetGlow = pow(sunDot, 3.0) * (1.0 - smoothstep(0.0, 0.55, abs(h)));
  float sunsetBand = exp(-abs(h - 0.06) * 5.2) * (0.3 + 0.7 * pow(sunDot, 1.6));
  color += uSunColor * (sunsetGlow * 0.5 + sunsetBand * 0.34) * lowSunAmt;

  // Leichte God-Rays bei tief stehender Sonne (nur Hoch/Ultra, sehr günstig: 1 Winkelprobe).
  if (uRays > 0.01) {
    float lowSun = smoothstep(0.5, 0.02, abs(sunDirNorm.y)) * (1.0 - uNight);
    vec3 tangent = normalize(cross(sunDirNorm, vec3(0.0, 1.0, 0.001)));
    vec3 bitan = cross(sunDirNorm, tangent);
    vec2 rayUv = vec2(dot(dir, tangent), dot(dir, bitan));
    float rayAngle = atan(rayUv.y, rayUv.x);
    float rayRadius = length(rayUv);
    float rayNoise =
      0.5 + 0.5 * sin(rayAngle * 9.0 + uTime * 0.14) * sin(rayAngle * 5.0 - uTime * 0.09 + 1.7);
    float rayStreaks = pow(rayNoise, 3.0);
    float rayFalloff =
      pow(sunDot, 5.0) * smoothstep(0.01, 0.32, rayRadius) * (1.0 - smoothstep(0.3, 0.8, rayRadius));
    color += uSunColor * rayStreaks * rayFalloff * lowSun * uRays * 0.55;
  }

  // Mond: Scheibe + kühler Hof mit leichtem Ring
  float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
  float moonDisc = smoothstep(0.99935, 0.99972, moonDot);
  float moonHalo = pow(moonDot, 70.0) * 0.36 + pow(moonDot, 14.0) * 0.1;
  float moonRing = smoothstep(0.9990, 0.99935, moonDot) * (1.0 - moonDisc) * 0.12;
  color += uMoonColor * (moonDisc * 1.25 + moonHalo + moonRing) * uNight * smoothstep(-0.05, 0.08, h);

  // Sterne (nur nachts, hoch am Himmel): feine Sterne + wenige helle Sterne
  if (uNight > 0.01 && h > 0.0) {
    vec3 starPos = dir * 210.0;
    vec3 cell = floor(starPos);
    float starHash = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float dotDist = length(fract(starPos) - 0.5);
    float star = step(0.9972, starHash) * (1.0 - smoothstep(0.06, 0.2, dotDist));
    float twinkle = 0.62 + 0.38 * sin(uTime * 2.1 + starHash * 140.0);
    float brightness = smoothstep(0.02, 0.22, h);
    color += vec3(0.80, 0.87, 1.0) * star * twinkle * brightness * uNight * uStarVisibility * 1.35;
    if (uDetail > 0.6) {
      // Feines, dünneres Sternenfeld für mehr Tiefe (runde Punkte, keine grossen Blöcke).
      vec3 finePos = dir * 330.0;
      vec3 fineCell = floor(finePos);
      float fineHash = fract(sin(dot(fineCell, vec3(31.71, 12.13, 77.37))) * 24634.6345);
      float fineDist = length(fract(finePos) - 0.5);
      float fineStar = step(0.9976, fineHash) * (1.0 - smoothstep(0.05, 0.17, fineDist));
      float fineTwinkle = 0.55 + 0.45 * sin(uTime * 1.7 + fineHash * 120.0);
      vec3 tint = mix(vec3(0.78, 0.86, 1.0), vec3(1.0, 0.88, 0.72), fract(fineHash * 37.0));
      color += tint * fineStar * fineTwinkle * brightness * uNight * uStarVisibility * 1.1;
    }
  }

  // Ziehende Wolken: weicher Cumulus mit Sonnenbeleuchtung, Silberrand + hohe Zirrus-Schicht
  vec2 cloudUv = dir.xz / (max(h, 0.0) + 0.24) * 1.55;
  cloudUv += vec2(uTime * 0.013, uTime * 0.0055) * uWind;
  float cloudNoise = cloudFbm(cloudUv);
  float fakeLight = 0.5;
  if (uDetail < 0.99) {
    // Handy/Medium: günstigere Wolkenberechnung mit zwei statt vier Oktaven.
    float simpleCloud = valueNoise(cloudUv) * 0.62 + valueNoise(cloudUv * 2.07 + vec2(13.7, 7.3)) * 0.31;
    cloudNoise = mix(simpleCloud, cloudNoise, clamp((uDetail - 0.35) / 0.64, 0.0, 1.0));
  }
  if (uDetail > 0.55) {
    // Feine Wolkenkanten (Erosion) + zweite Probe in Sonnenrichtung für die helle Seite.
    cloudNoise += (valueNoise(cloudUv * 5.3 + vec2(2.7, 9.1)) - 0.5) * 0.1;
    vec2 sunUv = normalize(sunDirNorm.xz + vec2(0.0001)) * 0.22;
    float litSample = cloudFbm(cloudUv + sunUv);
    fakeLight = clamp((cloudNoise - litSample) * 2.6 + 0.42, 0.0, 1.0);
  }
  float threshold = mix(0.72, 0.44, clamp((uCloudCoverage - 0.3) / 0.3, 0.0, 1.0));
  float cloud = smoothstep(threshold, threshold + 0.19, cloudNoise);
  float cloudSoft = smoothstep(threshold - 0.07, threshold + 0.38, cloudNoise);
  float cloudFade = smoothstep(0.0, 0.16, h) * (1.0 - smoothstep(0.85, 1.0, h) * 0.35);
  float cloudShade = mix(smoothstep(threshold, threshold + 0.42, cloudNoise), fakeLight, uDetail > 0.55 ? 0.55 : 0.0);
  vec3 cloudColor = mix(uCloudBottom, uCloudTop, cloudShade);
  // Tief stehende Sonne: Wolkenunterseiten rot/orange, Kanten goldener.
  float lowSun = smoothstep(0.42, 0.06, abs(sunDirNorm.y)) * (1.0 - uNight * 0.85);
  cloudColor = mix(cloudColor, cloudColor * uSunColor * 1.45 + uSunColor * 0.12, lowSun * 0.55 * (1.0 - cloudShade * 0.5));
  float silver = pow(sunDot, 9.0) * (1.0 - cloudShade) * 1.15 + pow(sunDot, 3.0) * cloudSoft * 0.16;
  cloudColor += uSunColor * silver * (1.0 - uNight * 0.75);
  cloudColor += uMoonColor * pow(moonDot, 10.0) * 0.2 * uNight;
  vec3 colorBeforeClouds = color;
  color = mix(color, cloudColor, cloud * cloudFade * 0.95);
  // Dünne hohe Cirrus-Schleier (nur High, günstig: eine Rauschprobe)
  if (uDetail > 0.8) {
    vec2 cirrusUv = cloudUv * 0.55 + vec2(uTime * 0.006, uTime * 0.002) * uWind;
    float cirrus = smoothstep(0.56, 0.86, valueNoise(cirrusUv) * 0.7 + valueNoise(cirrusUv * 2.3 + 5.1) * 0.3);
    vec3 cirrusColor = mix(uCloudTop, uCloudBottom, 0.35) + uSunColor * pow(sunDot, 4.0) * 0.35 * (1.0 - uNight * 0.8);
    color = mix(color, mix(colorBeforeClouds, cirrusColor, 0.55), cirrus * cloudFade * 0.34);
  }

  // Neon-Nacht: warmer/rosa Lichtschein der Stadt am Horizont
  float horizonBand = pow(1.0 - clamp(abs(h), 0.0, 1.0), 7.0);
  color += uCityGlow * horizonBand * uNight * 0.32;

  // Gewitter-Blitz: kurzer, kühler Aufheller über den ganzen Himmel (auch nachts).
  if (uFlash > 0.001) {
    float cloudBoost = 0.35 + 0.65 * clamp(cloud * cloudFade + 0.25, 0.0, 1.0);
    color += vec3(0.72, 0.8, 1.0) * uFlash * cloudBoost * (0.35 + 0.5 * clamp(h + 0.2, 0.0, 1.0));
  }

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Prozeduraler Sky-Dome: Farbverlauf, Sonne, Mond, Sterne und ziehende Wolken.
 * Die Kugel folgt der Kamera und schreibt keinen Tiefenwert.
 */
export class SkyDome {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  private readonly geometry: THREE.SphereGeometry;

  constructor() {
    this.geometry = new THREE.SphereGeometry(1, 48, 24);
    this.material = new THREE.ShaderMaterial({
      name: 'WebGtaSky',
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
        uSunColor: { value: new THREE.Color(1, 1, 1) },
        uMoonColor: { value: new THREE.Color(0.62, 0.7, 1) },
        uZenith: { value: new THREE.Color(0.1, 0.25, 0.6) },
        uHorizon: { value: new THREE.Color(0.5, 0.7, 0.9) },
        uFogColor: { value: new THREE.Color(0.5, 0.6, 0.7) },
        uCloudTop: { value: new THREE.Color(0.8, 0.85, 0.95) },
        uCloudBottom: { value: new THREE.Color(0.45, 0.5, 0.62) },
        uCityGlow: { value: new THREE.Color(0.55, 0.22, 0.38) },
        uNight: { value: 0 },
        uTime: { value: 0 },
        uSunDisc: { value: 1 },
        uStarVisibility: { value: 0 },
        uCloudCoverage: { value: 0.45 },
        uWind: { value: 1 },
        uDetail: { value: 1 },
        uRays: { value: 0 },
        uFlash: { value: 0 },
      },
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'SkyDome';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.matrixAutoUpdate = true;
  }

  /** Setzt alle Uniforms aus dem Tag-/Nacht-Zustand (Wind skaliert den Wolkenzug). */
  update(state: DayCycleState, elapsedSeconds: number, wind = 1): void {
    const u = this.material.uniforms;
    (u.uSunDir!.value as THREE.Vector3).set(state.sunDirection.r, state.sunDirection.g, state.sunDirection.b);
    (u.uMoonDir!.value as THREE.Vector3).set(state.moonDirection.r, state.moonDirection.g, state.moonDirection.b);
    (u.uSunColor!.value as THREE.Color).setRGB(state.sunColor.r, state.sunColor.g, state.sunColor.b);
    (u.uMoonColor!.value as THREE.Color).setRGB(state.moonColor.r, state.moonColor.g, state.moonColor.b);
    (u.uZenith!.value as THREE.Color).setRGB(state.skyZenith.r, state.skyZenith.g, state.skyZenith.b);
    (u.uHorizon!.value as THREE.Color).setRGB(state.skyHorizon.r, state.skyHorizon.g, state.skyHorizon.b);
    (u.uFogColor!.value as THREE.Color).setRGB(state.fogColor.r, state.fogColor.g, state.fogColor.b);
    (u.uCloudTop!.value as THREE.Color).setRGB(state.cloudTop.r, state.cloudTop.g, state.cloudTop.b);
    (u.uCloudBottom!.value as THREE.Color).setRGB(state.cloudBottom.r, state.cloudBottom.g, state.cloudBottom.b);
    u.uNight!.value = state.nightFactor;
    u.uTime!.value = elapsedSeconds;
    u.uSunDisc!.value = state.sunDiscIntensity;
    u.uStarVisibility!.value = state.starVisibility;
    u.uCloudCoverage!.value = state.cloudCoverage;
    u.uWind!.value = 0.45 + Math.min(Math.max(wind, 0), 1) * 1.8;
  }

  /** Gewitter-Blitzstärke 0..1 (kurzer Aufheller im Fragment-Shader). */
  setFlash(flash: number): void {
    this.material.uniforms.uFlash!.value = Math.max(0, Math.min(1, flash));
  }

  /** Detailstufe der Wolken (1 = vier FBM-Oktaven, <1 = günstigere Variante). */
  setDetail(detail: number): void {
    this.material.uniforms.uDetail!.value = Math.max(0, Math.min(1, detail));
  }

  /** Leichte God-Rays am Sonnenuntergang ein-/ausschalten (Hoch/Ultra). */
  setGodRays(enabled: boolean): void {
    this.material.uniforms.uRays!.value = enabled ? 1 : 0;
  }

  /** Kugel mittig auf die Kamera setzen, damit der Himmel nie abgeschnitten wird. */
  followCamera(camera: THREE.Camera): void {
    this.mesh.position.copy(camera.position);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
