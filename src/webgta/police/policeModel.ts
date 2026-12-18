import * as THREE from 'three';

/**
 * Leichtes, gepooltes Modell-Baukasten der Polizei:
 * - Beamte zu Fuss (einfache Low-Poly-Figur aus geteilten Geometrien/Materialien)
 * - Strassensperren mit rot-weißer Absperrplanke
 * Alles wird einmal erzeugt und von allen Einheiten geteilt; dispose() räumt alles ab.
 */
export class PoliceModelKit {
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  private readonly torsoGeo: THREE.BufferGeometry;
  private readonly vestGeo: THREE.BufferGeometry;
  private readonly headGeo: THREE.BufferGeometry;
  private readonly capGeo: THREE.BufferGeometry;
  private readonly legGeo: THREE.BufferGeometry;
  private readonly armGeo: THREE.BufferGeometry;
  private readonly plankGeo: THREE.BufferGeometry;
  private readonly postGeo: THREE.BufferGeometry;

  private readonly navyMat: THREE.Material;
  private readonly darkMat: THREE.Material;
  private readonly skinMat: THREE.Material;
  private readonly plankMat: THREE.Material;

  constructor() {
    this.torsoGeo = this.trackGeo(new THREE.BoxGeometry(0.5, 0.62, 0.28));
    this.vestGeo = this.trackGeo(new THREE.BoxGeometry(0.54, 0.36, 0.32));
    this.headGeo = this.trackGeo(new THREE.SphereGeometry(0.14, 10, 7));
    this.capGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 0.11, 0.34));
    this.legGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.74, 0.2));
    this.armGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.56, 0.16));
    this.plankGeo = this.trackGeo(new THREE.BoxGeometry(5, 0.3, 0.12));
    this.postGeo = this.trackGeo(new THREE.BoxGeometry(0.12, 1.05, 0.12));

    this.navyMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1b2c55, roughness: 0.75, metalness: 0.05 }));
    this.darkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.8, metalness: 0.05 }));
    this.skinMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xc99a76, roughness: 0.85, metalness: 0 }));
    const stripeTex = this.makeStripeTexture();
    this.plankMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.7, metalness: 0.05, emissive: 0x220000, emissiveIntensity: 0.25 }),
    );
  }

  private trackGeo<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }

  private trackMat<T extends THREE.Material>(material: T): T {
    this.materials.push(material);
    return material;
  }

  private makeStripeTexture(): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#f1efe6';
      ctx.fillRect(0, 0, 64, 16);
      ctx.fillStyle = '#c8202a';
      for (let x = -16; x < 80; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, 16);
        ctx.lineTo(x + 8, 16);
        ctx.lineTo(x + 16, 0);
        ctx.lineTo(x + 8, 0);
        ctx.closePath();
        ctx.fill();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.repeat.set(5, 1);
    this.textures.push(texture);
    return texture;
  }

  /** Erzeugt eine kompakte Polizei-Figur zu Fuss. */
  createOfficer(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'PoliceOfficer';
    const torso = new THREE.Mesh(this.torsoGeo, this.navyMat);
    torso.position.y = 1.16;
    const vest = new THREE.Mesh(this.vestGeo, this.darkMat);
    vest.position.y = 1.2;
    const head = new THREE.Mesh(this.headGeo, this.skinMat);
    head.position.y = 1.62;
    const cap = new THREE.Mesh(this.capGeo, this.darkMat);
    cap.position.y = 1.78;
    const legL = new THREE.Mesh(this.legGeo, this.darkMat);
    legL.position.set(0.14, 0.37, 0);
    const legR = new THREE.Mesh(this.legGeo, this.darkMat);
    legR.position.set(-0.14, 0.37, 0);
    const armL = new THREE.Mesh(this.armGeo, this.navyMat);
    armL.position.set(0.33, 1.15, 0.05);
    const armR = new THREE.Mesh(this.armGeo, this.navyMat);
    armR.position.set(-0.33, 1.15, 0.05);
    group.add(torso, vest, head, cap, legL, legR, armL, armR);
    group.visible = false;
    return group;
  }

  /** Erzeugt eine Absperrung quer zur Fahrbahn. */
  createBarrier(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'PoliceBarrier';
    const plankTop = new THREE.Mesh(this.plankGeo, this.plankMat);
    plankTop.position.y = 0.88;
    const plankLow = new THREE.Mesh(this.plankGeo, this.plankMat);
    plankLow.position.y = 0.48;
    const postL = new THREE.Mesh(this.postGeo, this.darkMat);
    postL.position.set(-2.2, 0.52, 0);
    const postR = new THREE.Mesh(this.postGeo, this.darkMat);
    postR.position.set(2.2, 0.52, 0);
    group.add(plankTop, plankLow, postL, postR);
    group.visible = false;
    return group;
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
  }
}
