import * as THREE from 'three';
import type { EuropeGrid } from './grid.ts';

export interface BuiltLabels {
  group: THREE.Group;
  dispose(): void;
}

interface LabelOptions {
  fontPx: number;
  color: string;
  stroke: string;
  weight: number;
  worldHeight: number;
  uppercase?: boolean;
}

const FONT_STACK = '"Bricolage Grotesque", "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';

/** Erzeugt einen scharfen Text-Sprite mit dunkler Kontur, damit er überall lesbar ist. */
function createLabelSprite(text: string, options: LabelOptions): THREE.Sprite {
  const displayText = options.uppercase ? text.toUpperCase() : text;
  const font = `${options.weight} ${options.fontPx}px ${FONT_STACK}`;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;

  ctx.font = font;
  const textWidth = Math.ceil(ctx.measureText(displayText).width);
  const padX = Math.round(options.fontPx * 0.6);
  const padY = Math.round(options.fontPx * 0.4);
  canvas.width = Math.max(4, textWidth + padX * 2);
  canvas.height = options.fontPx + padY * 2;

  // Nach dem Größenändern ist der Kontext zurückgesetzt.
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, options.fontPx * 0.16);
  ctx.strokeStyle = options.stroke;
  ctx.strokeText(displayText, canvas.width / 2, canvas.height / 2 + 1);
  ctx.fillStyle = options.color;
  ctx.fillText(displayText, canvas.width / 2, canvas.height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set((canvas.width / canvas.height) * options.worldHeight, options.worldHeight, 1);
  sprite.renderOrder = 20;
  return sprite;
}

/** Beschriftungen für alle Länder und Städte. */
export function buildLabels(grid: EuropeGrid): BuiltLabels {
  const group = new THREE.Group();
  group.name = 'labels';
  const textures: THREE.Texture[] = [];
  const materials: THREE.SpriteMaterial[] = [];

  const track = (sprite: THREE.Sprite) => {
    const mat = sprite.material as THREE.SpriteMaterial;
    materials.push(mat);
    if (mat.map) textures.push(mat.map);
    group.add(sprite);
  };

  // Länder: große weiße Namen über dem Landesmittelpunkt.
  for (const country of Object.values(grid.countries)) {
    const anchor = grid.labelAnchor(country.code);
    if (!anchor) continue;
    const sprite = createLabelSprite(country.name, {
      fontPx: 72,
      color: '#ffffff',
      stroke: '#08101c',
      weight: 800,
      worldHeight: 1.3,
    });
    sprite.position.set(anchor.x, country.height + 2.5, anchor.z);
    track(sprite);
  }

  // Städte: kleinere warmgelbe Namen direkt über der Stadt.
  for (const city of grid.cities) {
    const p = grid.lonLatToWorld(city.lon, city.lat);
    const top = grid.heightAt(p.x, p.z);
    const capital = city.kind === 'capital';
    const sprite = createLabelSprite(city.name, {
      fontPx: 56,
      color: capital ? '#fff3c4' : '#ffe08a',
      stroke: '#0b1524',
      weight: capital ? 800 : 700,
      worldHeight: 0.66,
    });
    sprite.position.set(p.x, top + (capital ? 1.15 : 1.05), p.z);
    sprite.renderOrder = 21;
    track(sprite);
  }

  return {
    group,
    dispose: () => {
      for (const texture of textures) texture.dispose();
      for (const material of materials) material.dispose();
      group.clear();
    },
  };
}
