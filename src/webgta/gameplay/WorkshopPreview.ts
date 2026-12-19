import * as THREE from 'three';
import { VehicleRig } from '../vehicle/VehicleRig';
import { defaultTuning, type VehicleTuning } from '../vehicle/tuning';
import type { VehicleSpec } from '../vehicle/vehicleData';

/**
 * Kleine Drehansicht für das Werkstatt-Panel (v3.9).
 * Eigener, sehr leichter WebGL-Kontext (kleine Auflösung, kein Schatten/HDRI),
 * damit Handys flüssig bleiben. Zeigt das Fahrzeug mit dem aktuellen Tuning
 * (Lack, Felgen, Spoiler, Unterbodenlicht usw.) und dreht es langsam.
 */
export class WorkshopPreview {
  private readonly host: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer | null;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private rig: VehicleRig | null = null;
  private currentKey = '';
  private raf = 0;
  private lastTime = 0;
  private angle = 0.6;
  private disposed = false;

  constructor(host: HTMLElement) {
    this.host = host;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1.9, 0.1, 120);
    this.camera.position.set(5.4, 2.6, 6.2);
    this.camera.lookAt(0, 0.7, 0);
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(1, window.devicePixelRatio || 1));
      renderer.setSize(240, 126, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.domElement.className = 'wg-workshop__canvas';
      renderer.domElement.setAttribute('aria-label', 'Fahrzeug-Vorschau (Drehansicht)');
      host.appendChild(renderer.domElement);
    } catch {
      renderer = null;
    }
    this.renderer = renderer;

    // Einfache Beleuchtung ohne teure Umgebungskarte.
    const hemi = new THREE.HemisphereLight(0xdfefff, 0x20242c, 1.5);
    const key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.position.set(4, 7, 5);
    const rim = new THREE.DirectionalLight(0x7fd8ff, 1.4);
    rim.position.set(-5, 3, -5);
    this.scene.add(hemi, key, rim);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(4.2, 28),
      new THREE.MeshStandardMaterial({ color: 0x1a2029, roughness: 0.55, metalness: 0.4 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.01;
    this.scene.add(floor);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.04, 6, 40),
      new THREE.MeshBasicMaterial({ color: 0xff8a3d }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.03;
    this.scene.add(ring);
  }

  get available(): boolean {
    return this.renderer !== null;
  }

  /** Zeigt das Fahrzeug mit dem Tuning; baut nur neu, wenn sich etwas ändert. */
  setVehicle(spec: VehicleSpec | null, tuning: VehicleTuning | null): void {
    if (this.disposed || !this.renderer) return;
    const clean = tuning ?? defaultTuning();
    const key = spec ? `${spec.id}|${JSON.stringify(clean)}` : 'none';
    if (key === this.currentKey) return;
    this.currentKey = key;
    if (this.rig) {
      this.rig.root.removeFromParent();
      this.rig.dispose();
      this.rig = null;
    }
    if (!spec) return;
    const rig = new VehicleRig(spec);
    rig.setLod(false);
    rig.applyTuning(clean);
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.y = this.angle;
    rig.updateVisual(0.016, {
      vLong: 0,
      speed: 0,
      steer: 0,
      accel: 0,
      braking: false,
      handbrake: false,
      nitroActive: false,
      indicator: 0,
      healthFrac: 1,
      lightbarOn: false,
      engineOn: true,
    });
    this.scene.add(rig.root);
    this.rig = rig;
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
      this.angle += dt * 0.75;
      if (this.rig) this.rig.root.rotation.y = this.angle;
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
    if (this.rig) {
      this.rig.root.removeFromParent();
      this.rig.dispose();
      this.rig = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
    this.host.replaceChildren();
  }

  private renderFrame(dt: number): void {
    if (!this.renderer || !this.rig) return;
    this.rig.updateVisual(dt || 0.016, {
      vLong: 0,
      speed: 0,
      steer: 0,
      accel: 0,
      braking: false,
      handbrake: false,
      nitroActive: false,
      indicator: 0,
      healthFrac: 1,
      lightbarOn: false,
      engineOn: true,
    });
    this.renderer.render(this.scene, this.camera);
  }
}
