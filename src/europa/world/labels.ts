import * as THREE from 'three';
import { SPAWN_COL, SPAWN_ROW } from '../shared/constants.ts';
import type { Vec3 } from '../shared/types.ts';
import type { EuropeGrid } from './grid.ts';
import {
  buildLabelSpecs,
  computeLabelLayout,
  isCompactViewport,
  LABEL_FONT_PX,
  LABEL_WEIGHT,
  labelCanvasSize,
  type LabelKind,
  type LabelSpec,
  type LayoutObstacle,
  type ProjectedPoint,
} from './labelLayout.ts';

export interface BuiltLabels {
  group: THREE.Group;
  dispose(): void;
}

interface SpriteStyle {
  fontPx: number;
  weight: number;
  color: string;
  stroke: string;
  renderOrder: number;
}

const FONT_STACK = '"Bricolage Grotesque", "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';

function styleFor(kind: LabelKind): SpriteStyle {
  if (kind === 'country') {
    return {
      fontPx: LABEL_FONT_PX.country,
      weight: LABEL_WEIGHT.country,
      color: '#ffffff',
      stroke: '#08101c',
      renderOrder: 20,
    };
  }
  if (kind === 'capital') {
    return {
      fontPx: LABEL_FONT_PX.capital,
      weight: LABEL_WEIGHT.capital,
      color: '#fff3c4',
      stroke: '#0b1524',
      renderOrder: 21,
    };
  }
  return {
    fontPx: LABEL_FONT_PX.city,
    weight: LABEL_WEIGHT.city,
    color: '#ffe08a',
    stroke: '#0b1524',
    renderOrder: 21,
  };
}

/** Erzeugt einen scharfen Text-Sprite mit dunkler Kontur, damit er überall lesbar ist. */
function createLabelSprite(
  text: string,
  style: SpriteStyle,
  measuredWidth: number,
): { sprite: THREE.Sprite; texture: THREE.Texture; material: THREE.SpriteMaterial } {
  const font = `${style.weight} ${style.fontPx}px ${FONT_STACK}`;
  const size = labelCanvasSize(measuredWidth, style.fontPx);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  canvas.width = size.width;
  canvas.height = size.height;

  // Nach dem Größenändern ist der Kontext zurückgesetzt.
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, style.fontPx * 0.16);
  ctx.strokeStyle = style.stroke;
  ctx.strokeText(text, canvas.width / 2, canvas.height / 2 + 1);
  ctx.fillStyle = style.color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);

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
  sprite.renderOrder = style.renderOrder;
  // Immer in der Renderliste lassen, damit die Platzierung jedes Bild laufen kann.
  sprite.frustumCulled = false;
  return { sprite, texture, material };
}

interface LabelEntry {
  spec: LabelSpec;
  sprite: THREE.Sprite;
  base: THREE.Vector3;
}

export interface BuildLabelsOptions {
  /** Wird beim ersten Bild mit dem Renderer aufgerufen (für Schatten der Welt). */
  onRenderer?: (renderer: THREE.WebGLRenderer) => void;
}

/** Beschriftungen für alle Länder und Städte, kollisionsfrei im Bildschirm ausgelegt. */
export function buildLabels(grid: EuropeGrid, options: BuildLabelsOptions = {}): BuiltLabels {
  let rendererSeen = false;
  const group = new THREE.Group();
  group.name = 'labels';
  const textures: THREE.Texture[] = [];
  const materials: THREE.SpriteMaterial[] = [];

  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d')!;
  const measureWidth = (text: string, fontPx: number, weight: number): number => {
    measureCtx.font = `${weight} ${fontPx}px ${FONT_STACK}`;
    return measureCtx.measureText(text).width;
  };

  const spawn = grid.colRowToWorld(SPAWN_COL, SPAWN_ROW);
  const spawnHeight = grid.heightAt(spawn.x, spawn.z);
  const specs = buildLabelSpecs(grid, measureWidth, spawn);

  const entries: LabelEntry[] = specs.map((spec) => {
    const style = styleFor(spec.kind);
    const measured = measureWidth(spec.text, style.fontPx, style.weight);
    const { sprite, texture, material } = createLabelSprite(spec.text, style, measured);
    textures.push(texture);
    materials.push(material);
    const base = new THREE.Vector3(spec.position.x, spec.position.y, spec.position.z);
    sprite.position.copy(base);
    group.add(sprite);
    return { spec, sprite, base };
  });

  const tempSize = new THREE.Vector2();
  const tempVec = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  let lastFrame = -1;

  const projectWith = (
    camera: THREE.PerspectiveCamera,
    viewportWidth: number,
    viewportHeight: number,
    position: Vec3,
  ): ProjectedPoint => {
    tempVec.set(position.x, position.y, position.z).applyMatrix4(camera.matrixWorldInverse);
    const depth = -tempVec.z;
    if (depth <= 0.1) return { x: 0, y: 0, depth };
    tempVec.applyMatrix4(camera.projectionMatrix);
    return {
      x: ((tempVec.x + 1) / 2) * viewportWidth,
      y: ((1 - tempVec.y) / 2) * viewportHeight,
      depth,
    };
  };

  const applyLayout = (renderer: THREE.WebGLRenderer, camera: THREE.Camera): void => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const size = renderer.getSize(tempSize);
    const viewportWidth = size.x;
    const viewportHeight = size.y;
    if (viewportWidth < 1 || viewportHeight < 1) return;

    camera.updateMatrixWorld();
    const project = (position: Vec3) =>
      projectWith(camera, viewportWidth, viewportHeight, position);

    const obstacles: LayoutObstacle[] = [];
    const avatar = project({ x: spawn.x, y: spawnHeight + 1, z: spawn.z });
    if (
      avatar.depth > 0.1 &&
      avatar.x >= 0 &&
      avatar.x <= viewportWidth &&
      avatar.y >= 0 &&
      avatar.y <= viewportHeight
    ) {
      const compact = isCompactViewport(viewportWidth, viewportHeight);
      obstacles.push({
        x: avatar.x,
        y: avatar.y,
        halfWidth: compact ? 20 : 28,
        halfHeight: compact ? 42 : 58,
      });
    }

    const placements = computeLabelLayout(
      specs,
      { width: viewportWidth, height: viewportHeight },
      project,
      obstacles,
    );

    const worldPerPixelAtDepthOne =
      (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5)) / viewportHeight;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);

    for (const entry of entries) {
      const placement = placements.get(entry.spec.id);
      const sprite = entry.sprite;
      if (!placement || !placement.visible || placement.width <= 0 || placement.height <= 0) {
        // Ausblenden über Skalierung 0, damit der Sprite in der Renderliste bleibt.
        sprite.scale.set(0, 0, 0);
        sprite.position.copy(entry.base);
        sprite.updateMatrixWorld(true);
        continue;
      }

      const worldPerPixel = placement.depth * worldPerPixelAtDepthOne;
      const dxPx = placement.cx - placement.baseX;
      const dyPx = placement.cy - placement.baseY;
      sprite.position
        .copy(entry.base)
        .addScaledVector(right, dxPx * worldPerPixel)
        .addScaledVector(up, -dyPx * worldPerPixel);
      sprite.scale.set(placement.width * worldPerPixel, placement.height * worldPerPixel, 1);
      sprite.updateMatrixWorld(true);
    }
  };

  const handleBeforeRender = (
    renderer: THREE.WebGLRenderer,
    _scene: THREE.Scene,
    camera: THREE.Camera,
  ): void => {
    if (!rendererSeen) {
      rendererSeen = true;
      options.onRenderer?.(renderer);
    }
    const frame = renderer.info.render.frame;
    if (frame === lastFrame) return;
    lastFrame = frame;
    applyLayout(renderer, camera);
  };
  for (const entry of entries) {
    entry.sprite.onBeforeRender = handleBeforeRender;
  }

  return {
    group,
    dispose: () => {
      for (const entry of entries) entry.sprite.onBeforeRender = () => {};
      for (const texture of textures) texture.dispose();
      for (const material of materials) material.dispose();
      group.clear();
    },
  };
}
