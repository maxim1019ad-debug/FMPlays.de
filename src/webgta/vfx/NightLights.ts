import * as THREE from 'three';

/**
 * Leichte, gepoolte Lichtkegel am Boden für Fahrzeuge (Spieler, Verkehr, Polizei).
 * Kein einziges zusätzliches dynamisches Licht: zwei InstancedMesh mit additiven
 * Boden-Quads (Scheinwerferkegel + Blaulicht-Reflexion). Kostet 2 Draw Calls.
 * Die eigentlichen Lampen (Emissive/Bloom/SpotLight) bleiben in den Fahrzeug-Rigs.
 */

const MAX_BEAMS = 26;
const MAX_LIGHTBARS = 8;

function createBeamTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const u = (x + 0.5) / w - 0.5; // quer
        const v = (y + 0.5) / h; // 0 = nah am Auto, 1 = fern
        const spread = 0.12 + v * 0.46;
        const across = Math.exp(-Math.pow(u / spread, 2) * 2.2);
        const along = Math.pow(1 - v, 1.15) * Math.min(1, v * 9 + 0.35);
        const hot = Math.exp(-Math.pow(u / (spread * 0.45), 2)) * Math.pow(1 - v, 3.2) * 0.7;
        const a = Math.max(0, Math.min(1, (across * along + hot) * 0.9));
        const i = (y * w + x) * 4;
        image.data[i] = 255;
        image.data[i + 1] = 255;
        image.data[i + 2] = 255;
        image.data[i + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = (x + 0.5) / size - 0.5;
        const dy = (y + 0.5) / size - 0.5;
        const r = Math.hypot(dx, dy) * 2;
        const a = Math.max(0, Math.min(1, Math.pow(Math.max(0, 1 - r), 1.8) * (0.35 + 0.65 * Math.exp(-r * r * 3.5))));
        const i = (y * size + x) * 4;
        image.data[i] = 255;
        image.data[i + 1] = 255;
        image.data[i + 2] = 255;
        image.data[i + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class NightLights {
  readonly root = new THREE.Group();

  private readonly beamGeo: THREE.PlaneGeometry;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly beamMesh: THREE.InstancedMesh;
  private readonly beamTexture: THREE.CanvasTexture;

  private readonly glowGeo: THREE.PlaneGeometry;
  private readonly glowMat: THREE.MeshBasicMaterial;
  private readonly glowMesh: THREE.InstancedMesh;
  private readonly glowTexture: THREE.CanvasTexture;

  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  private beamCount = 0;
  private glowCount = 0;
  private elapsed = 0;
  private nightFactor = 0;
  private disposed = false;

  constructor() {
    this.root.name = 'NightLights';

    this.beamTexture = createBeamTexture();
    this.beamGeo = new THREE.PlaneGeometry(1, 1);
    this.beamGeo.rotateX(-Math.PI / 2);
    // Textur-V = Fahrtrichtung: Plane-UV v=0 liegt nach rotateX bei +Z? Wir drehen per Matrix.
    this.beamMat = new THREE.MeshBasicMaterial({
      map: this.beamTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: true,
      side: THREE.DoubleSide,
    });
    this.beamMesh = new THREE.InstancedMesh(this.beamGeo, this.beamMat, MAX_BEAMS);
    this.beamMesh.name = 'HeadlightBeams';
    this.beamMesh.frustumCulled = false;
    this.beamMesh.renderOrder = 3;
    this.beamMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.beamMesh.count = 0;
    this.root.add(this.beamMesh);

    this.glowTexture = createGlowTexture();
    this.glowGeo = new THREE.PlaneGeometry(1, 1);
    this.glowGeo.rotateX(-Math.PI / 2);
    this.glowMat = new THREE.MeshBasicMaterial({
      map: this.glowTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: true,
      side: THREE.DoubleSide,
    });
    this.glowMesh = new THREE.InstancedMesh(this.glowGeo, this.glowMat, MAX_LIGHTBARS);
    this.glowMesh.name = 'LightbarGroundGlow';
    this.glowMesh.frustumCulled = false;
    this.glowMesh.renderOrder = 4;
    this.glowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.glowMesh.count = 0;
    this.root.add(this.glowMesh);
  }

  setEnabled(enabled: boolean): void {
    this.root.visible = enabled;
  }

  /** Start einer Frame-Sammlung: setzt die Instanzzähler zurück. */
  begin(): void {
    this.beamCount = 0;
    this.glowCount = 0;
  }

  /**
   * Scheinwerferkegel am Boden vor einem Fahrzeug.
   * @param x/z Position des Autos, heading Fahrtrichtung
   * @param strength 0..1 (0 = aus)
   */
  addHeadlightBeam(x: number, z: number, heading: number, strength: number): void {
    if (this.beamCount >= MAX_BEAMS) return;
    const s = Math.min(Math.max(strength, 0), 1);
    if (s <= 0.01) return;
    // Immer etwas sichtbar, nachts/bei Regen deutlich stärker.
    const brightness = (0.12 + this.nightFactor * 0.5) * s;
    const length = 10.5 + this.nightFactor * 2.5;
    const width = 3.4;
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    const ahead = length * 0.52;
    this.dummy.position.set(x + sinH * ahead, 0.04, z + cosH * ahead);
    this.dummy.rotation.set(0, heading, 0);
    this.dummy.scale.set(width, 1, length);
    this.dummy.updateMatrix();
    const i = this.beamCount;
    this.beamMesh.setMatrixAt(i, this.dummy.matrix);
    // Warmweiß, in der Dämmerung etwas kühler.
    this.color.setRGB(brightness * 1.0, brightness * 0.88, brightness * 0.68);
    this.beamMesh.setColorAt(i, this.color);
    this.beamCount += 1;
  }

  /**
   * Blaulicht-Reflexion am Boden (abwechselnd rot/blau).
   * `phaseOffset` versetzt das Blinken pro Fahrzeug leicht.
   */
  addLightbarGlow(x: number, z: number, heading: number, phaseOffset = 0): void {
    if (this.glowCount >= MAX_LIGHTBARS) return;
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    const blink = Math.sin(this.elapsed * 7.5 + phaseOffset);
    const red = blink > 0 ? 1 : 0.12;
    const blue = blink <= 0 ? 1 : 0.12;
    const brightness = (0.22 + this.nightFactor * 0.7) * 1.15;
    // Leicht hinter/über dem Dachzentrum auf dem Boden, in zwei Hälften versetzt.
    this.dummy.position.set(x - cosH * 0.25, 0.05, z + sinH * 0.25);
    this.dummy.rotation.set(0, heading, 0);
    this.dummy.scale.set(5.2, 1, 6.2);
    this.dummy.updateMatrix();
    const i = this.glowCount;
    this.glowMesh.setMatrixAt(i, this.dummy.matrix);
    const r = (red * 1.0 + blue * 0.08) * brightness;
    const g = (red * 0.1 + blue * 0.12) * brightness;
    const b = (red * 0.08 + blue * 1.0) * brightness;
    this.color.setRGB(r, g, b);
    this.glowMesh.setColorAt(i, this.color);
    this.glowCount += 1;
  }

  /** Schließt die Frame-Sammlung ab und lädt die Puffer hoch. */
  end(dt: number, elapsedSeconds: number, nightFactor: number): void {
    if (this.disposed) return;
    this.elapsed = elapsedSeconds;
    this.nightFactor = Math.min(Math.max(nightFactor, 0), 1);
    void dt;
    this.beamMesh.count = this.beamCount;
    this.glowMesh.count = this.glowCount;
    if (this.beamCount > 0) {
      this.beamMesh.instanceMatrix.needsUpdate = true;
      if (this.beamMesh.instanceColor) this.beamMesh.instanceColor.needsUpdate = true;
    }
    if (this.glowCount > 0) {
      this.glowMesh.instanceMatrix.needsUpdate = true;
      if (this.glowMesh.instanceColor) this.glowMesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.beamMesh.dispose();
    this.glowMesh.dispose();
    this.beamGeo.dispose();
    this.glowGeo.dispose();
    this.beamMat.dispose();
    this.glowMat.dispose();
    this.beamTexture.dispose();
    this.glowTexture.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}

