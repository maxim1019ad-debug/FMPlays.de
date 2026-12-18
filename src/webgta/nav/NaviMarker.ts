import * as THREE from 'three';
import { enableBloom } from '../gfx/Materials';
import { formatDistance } from './routePlan';

/**
 * Schwebender 3D-Marker am Navigationsziel: Lichtsäule, Pfeilspitze und
 * Entfernungs-Schild („ZIEL · 320 m“) als Sprite. Teilt wenige Materialien,
 * aktualisiert den Text nur bei geänderter Entfernung (keine Frame-Allokation).
 */
export class NaviMarker {
  private readonly group = new THREE.Group();
  private readonly beam: THREE.Mesh;
  private readonly arrow: THREE.Mesh;
  private readonly sprite: THREE.Sprite;
  private readonly beamGeometry: THREE.CylinderGeometry;
  private readonly arrowGeometry: THREE.ConeGeometry;
  private readonly beamMaterial: THREE.MeshBasicMaterial;
  private readonly arrowMaterial: THREE.MeshBasicMaterial;
  private readonly spriteMaterial: THREE.SpriteMaterial;
  private texture: THREE.CanvasTexture | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private lastMeters = -1;
  private visible = false;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.group.name = 'NaviMarker';
    this.group.visible = false;

    this.beamGeometry = new THREE.CylinderGeometry(0.12, 0.22, 5.2, 8, 1, true);
    this.beamGeometry.translate(0, 2.6, 0);
    this.beamMaterial = new THREE.MeshBasicMaterial({
      toneMapped: false,
      fog: false,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.beamMaterial.color.setRGB(0.35, 1.9, 2.6);
    this.beam = new THREE.Mesh(this.beamGeometry, this.beamMaterial);
    enableBloom(this.beam);

    this.arrowGeometry = new THREE.ConeGeometry(0.85, 1.5, 4);
    this.arrowGeometry.rotateX(Math.PI);
    this.arrowMaterial = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    this.arrowMaterial.color.setRGB(2.2, 1.7, 0.35);
    this.arrow = new THREE.Mesh(this.arrowGeometry, this.arrowMaterial);
    this.arrow.position.y = 4.6;
    enableBloom(this.arrow);

    this.spriteMaterial = new THREE.SpriteMaterial({
      toneMapped: false,
      fog: false,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.sprite = new THREE.Sprite(this.spriteMaterial);
    this.sprite.position.y = 6.2;
    this.sprite.renderOrder = 20;

    this.group.add(this.beam, this.arrow, this.sprite);
    scene.add(this.group);
  }

  show(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z);
    if (!this.visible) {
      this.visible = true;
      this.group.visible = true;
    }
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.group.visible = false;
  }

  /** Animiert Puls/Höhe und hält das Entfernungs-Schild aktuell. */
  update(elapsedSec: number, meters: number, camera: THREE.Camera): void {
    if (!this.visible || this.disposed) return;
    const wave = Math.sin(elapsedSec * 3.2);
    this.arrow.position.y = 4.6 + wave * 0.28;
    this.arrow.rotation.y = elapsedSec * 1.4;
    const rounded = Math.max(0, Math.round(meters));
    if (rounded !== this.lastMeters) {
      this.lastMeters = rounded;
      this.drawLabel(rounded);
    }
    // Schild wirkt aus jeder Entfernung gleich lesbar (konstante Winkelgröße, begrenzt).
    const dist = camera.position.distanceTo(this.group.position);
    const worldH = Math.max(1.3, Math.min(9, dist * 0.05));
    this.sprite.scale.set(worldH * 4.4, worldH, 1);
  }

  private drawLabel(meters: number): void {
    if (typeof document === 'undefined') return;
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.width = 512;
      this.canvas.height = 116;
    }
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 512, 116);
    const label = `ZIEL · ${formatDistance(meters)}`;
    ctx.font = '800 46px "Segoe UI", system-ui, sans-serif';
    const textW = Math.min(480, ctx.measureText(label).width + 56);
    const x0 = (512 - textW) / 2;
    // Hintergrund-Pille
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x0, 14, textW, 88, 26);
    else ctx.rect(x0, 14, textW, 88);
    ctx.fillStyle = 'rgba(7, 14, 28, 0.9)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffd23f';
    ctx.stroke();
    ctx.fillStyle = '#fff7d6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 60);

    if (!this.texture) {
      this.texture = new THREE.CanvasTexture(this.canvas);
      this.texture.colorSpace = THREE.SRGBColorSpace;
      this.spriteMaterial.map = this.texture;
      this.spriteMaterial.needsUpdate = true;
    } else {
      this.texture.needsUpdate = true;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.removeFromParent();
    this.beamGeometry.dispose();
    this.arrowGeometry.dispose();
    this.beamMaterial.dispose();
    this.arrowMaterial.dispose();
    this.texture?.dispose();
    this.spriteMaterial.dispose();
  }
}
