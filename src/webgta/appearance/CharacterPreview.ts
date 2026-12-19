import * as THREE from 'three';
import { PlayerRig } from '../player/PlayerRig';
import { resolveLookColors, type WardrobeLook } from './clothingData';

/**
 * Kleine Drehansicht der Spielerfigur für Bekleidungsgeschäft & Friseur (v5.6).
 * Eigener, sehr leichter WebGL-Kontext (kleine Auflösung, kein Schatten/HDRI),
 * damit Handys flüssig bleiben. Die Figur dreht sich langsam und zeigt sofort
 * das ausgewählte Teil bzw. die Frisur.
 */
export class CharacterPreview {
  private readonly host: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer | null;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly rig: PlayerRig;
  private raf = 0;
  private lastTime = 0;
  private angle = 0.5;
  private disposed = false;

  constructor(host: HTMLElement) {
    this.host = host;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 0.78, 0.1, 30);
    this.camera.position.set(0, 1.28, 4.9);
    this.camera.lookAt(0, 1.02, 0);

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(1, window.devicePixelRatio || 1));
      renderer.setSize(190, 240, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.domElement.className = 'wg-wardrobe__canvas';
      renderer.domElement.setAttribute('aria-label', 'Figuren-Vorschau (Drehansicht)');
      host.appendChild(renderer.domElement);
    } catch {
      renderer = null;
    }
    this.renderer = renderer;

    const hemi = new THREE.HemisphereLight(0xdfefff, 0x20242c, 1.6);
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(3, 5, 4);
    const rim = new THREE.DirectionalLight(0x7fd8ff, 1.2);
    rim.position.set(-4, 3, -4);
    this.scene.add(hemi, key, rim);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(1.15, 28),
      new THREE.MeshStandardMaterial({ color: 0x1a2029, roughness: 0.55, metalness: 0.4 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.02;
    this.scene.add(floor);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.022, 6, 36),
      new THREE.MeshBasicMaterial({ color: 0xffd27a }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.035;
    this.scene.add(ring);

    this.rig = new PlayerRig();
    this.rig.root.position.set(0, 0, 0);
    this.scene.add(this.rig.root);
    this.renderFrame(0);
  }

  get available(): boolean {
    return this.renderer !== null;
  }

  /** Zeigt den Look sofort auf der Figur (auch ungespeicherte Vorschau). */
  setLook(look: WardrobeLook): void {
    if (this.disposed) return;
    this.rig.setLook(resolveLookColors(look));
    this.renderFrame(0);
  }

  start(): void {
    if (this.disposed || !this.renderer || this.raf) return;
    this.lastTime = performance.now();
    const loop = (now: number): void => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.angle += dt * 0.85;
      this.rig.root.rotation.y = this.angle;
      this.renderFrame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.rig.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
    this.host.replaceChildren();
  }

  private renderFrame(dt: number): void {
    if (!this.renderer) return;
    this.rig.update(dt || 0.016, {
      speed: 0,
      grounded: true,
      crouching: false,
      sprinting: false,
      aiming: false,
      heldWeapon: 'fists',
      vy: 0,
      lookPitch: 0,
      dead: false,
    });
    this.renderer.render(this.scene, this.camera);
  }
}
