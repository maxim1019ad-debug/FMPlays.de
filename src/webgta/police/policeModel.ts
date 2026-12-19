import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Leichtes, gepooltes Modell-Baukasten der Polizei:
 * - Beamte zu Fuss (Low-Poly-Figur, je Material zu einem Mesh gebündelt: 3 statt 8 Draw Calls)
 * - Strassensperren mit rot-weißer Absperrplanke (2 statt 4 Draw Calls)
 * Alles wird einmal erzeugt und von allen Einheiten geteilt; dispose() räumt alles ab.
 */
function mergeOr(...parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  if (!merged) return parts[0]!;
  for (const part of parts) part.dispose();
  return merged;
}

export class PoliceModelKit {
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  private readonly officerNavyGeo: THREE.BufferGeometry;
  private readonly officerDarkGeo: THREE.BufferGeometry;
  private readonly headGeo: THREE.BufferGeometry;
  private readonly plankGeo: THREE.BufferGeometry;
  private readonly postGeo: THREE.BufferGeometry;

  private readonly navyMat: THREE.Material;
  private readonly darkMat: THREE.Material;
  private readonly skinMat: THREE.Material;
  private readonly plankMat: THREE.Material;

  // Ausrüstung für schwer bewaffnete Beamte und SWAT (Helm, Schild, Weste, Langwaffe).
  private readonly helmetGeo: THREE.BufferGeometry;
  private readonly shieldGeo: THREE.BufferGeometry;
  private readonly vestGearGeo: THREE.BufferGeometry;
  private readonly longGunGeo: THREE.BufferGeometry;
  private readonly gearDarkMat: THREE.Material;
  private readonly shieldMat: THREE.Material;

  // Reifenstachel-Leiste (Strassensperre).
  private readonly spikeBaseGeo: THREE.BufferGeometry;
  private readonly spikeTeethGeo: THREE.BufferGeometry;
  private readonly spikeBaseMat: THREE.Material;
  private readonly spikeTeethMat: THREE.Material;

  // Verkehrskegel für Straßensperren.
  private readonly coneGeo: THREE.BufferGeometry;
  private readonly coneMat: THREE.Material;

  constructor() {
    // Figur je Material verschmelzen (Positionen sind bereits eingebaut).
    const torso = new THREE.BoxGeometry(0.5, 0.62, 0.28).translate(0, 1.16, 0);
    const armL = new THREE.BoxGeometry(0.14, 0.56, 0.16).translate(0.33, 1.15, 0.05);
    const armR = new THREE.BoxGeometry(0.14, 0.56, 0.16).translate(-0.33, 1.15, 0.05);
    this.officerNavyGeo = this.trackGeo(mergeOr(torso, armL, armR));

    const vest = new THREE.BoxGeometry(0.54, 0.36, 0.32).translate(0, 1.2, 0);
    const cap = new THREE.BoxGeometry(0.32, 0.11, 0.34).translate(0, 1.78, 0);
    const legL = new THREE.BoxGeometry(0.18, 0.74, 0.2).translate(0.14, 0.37, 0);
    const legR = new THREE.BoxGeometry(0.18, 0.74, 0.2).translate(-0.14, 0.37, 0);
    this.officerDarkGeo = this.trackGeo(mergeOr(vest, cap, legL, legR));

    this.headGeo = this.trackGeo(new THREE.SphereGeometry(0.14, 10, 7).translate(0, 1.62, 0));

    const plankTop = new THREE.BoxGeometry(5, 0.3, 0.12).translate(0, 0.88, 0);
    const plankLow = new THREE.BoxGeometry(5, 0.3, 0.12).translate(0, 0.48, 0);
    this.plankGeo = this.trackGeo(mergeOr(plankTop, plankLow));
    const postL = new THREE.BoxGeometry(0.12, 1.05, 0.12).translate(-2.2, 0.52, 0);
    const postR = new THREE.BoxGeometry(0.12, 1.05, 0.12).translate(2.2, 0.52, 0);
    this.postGeo = this.trackGeo(mergeOr(postL, postR));

    this.navyMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1b2c55, roughness: 0.75, metalness: 0.05 }));
    this.darkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.8, metalness: 0.05 }));
    this.skinMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xc99a76, roughness: 0.85, metalness: 0 }));

    // Ausrüstung: Helm, ballistisches Schild, Weste, Langwaffe (Schrotflinte/SMG).
    this.helmetGeo = this.trackGeo(
      mergeOr(
        new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62).translate(0, 1.66, 0),
        new THREE.BoxGeometry(0.26, 0.09, 0.06).translate(0, 1.68, 0.17),
      ),
    );
    this.shieldGeo = this.trackGeo(new THREE.BoxGeometry(0.72, 1.05, 0.06).translate(0.26, 1.2, 0.34));
    this.vestGearGeo = this.trackGeo(
      mergeOr(
        new THREE.BoxGeometry(0.6, 0.46, 0.36).translate(0, 1.2, 0),
        new THREE.BoxGeometry(0.44, 0.14, 0.1).translate(0, 1.1, 0.22),
      ),
    );
    this.longGunGeo = this.trackGeo(
      mergeOr(
        new THREE.BoxGeometry(0.08, 0.1, 0.74).translate(0.3, 1.18, 0.36),
        new THREE.BoxGeometry(0.12, 0.2, 0.12).translate(0.3, 1.08, 0.04),
        new THREE.BoxGeometry(0.18, 0.06, 0.38).translate(0.3, 1.16, 0.62),
      ),
    );
    this.spikeBaseGeo = this.trackGeo(new THREE.BoxGeometry(8.4, 0.07, 0.42));
    const toothParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 14; i += 1) {
      const tooth = new THREE.ConeGeometry(0.055, 0.22, 5).translate(-3.9 + i * 0.6, 0.15, (i % 2 === 0 ? 0.1 : -0.1));
      toothParts.push(tooth);
    }
    this.spikeTeethGeo = this.trackGeo(mergeOr(...toothParts));
    this.spikeBaseMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.7, metalness: 0.35 }));
    this.spikeTeethMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd8dee8, roughness: 0.35, metalness: 0.7, emissive: 0x222831, emissiveIntensity: 0.4 }),
    );
    // Verkehrskegel: Kegel + Sockel, eine Reihe quer vor der Absperrung.
    const coneParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i += 1) {
      const cx = -3.1 + i * 1.24;
      coneParts.push(new THREE.ConeGeometry(0.16, 0.44, 10).translate(cx, 0.24, 0.42));
      coneParts.push(new THREE.BoxGeometry(0.36, 0.05, 0.36).translate(cx, 0.025, 0.42));
    }
    this.coneGeo = this.trackGeo(mergeOr(...coneParts));
    this.coneMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.6, metalness: 0.05 }));
    this.gearDarkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x0e1116, roughness: 0.62, metalness: 0.18 }));
    this.shieldMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x24303f, roughness: 0.4, metalness: 0.35, transparent: true, opacity: 0.88 }),
    );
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
    group.add(
      new THREE.Mesh(this.officerNavyGeo, this.navyMat),
      new THREE.Mesh(this.officerDarkGeo, this.darkMat),
      new THREE.Mesh(this.headGeo, this.skinMat),
    );
    group.visible = false;
    return group;
  }

  /** Zusatzausrüstung (Helm, Schild, Weste, Langwaffe) fuer einen Beamten; standardmaessig unsichtbar. */
  createOfficerGear(): {
    group: THREE.Group;
    helmet: THREE.Mesh;
    shield: THREE.Mesh;
    vest: THREE.Mesh;
    gun: THREE.Mesh;
  } {
    const group = new THREE.Group();
    group.name = 'PoliceGear';
    const helmet = new THREE.Mesh(this.helmetGeo, this.gearDarkMat);
    const shield = new THREE.Mesh(this.shieldGeo, this.shieldMat);
    const vest = new THREE.Mesh(this.vestGearGeo, this.gearDarkMat);
    const gun = new THREE.Mesh(this.longGunGeo, this.gearDarkMat);
    helmet.visible = false;
    shield.visible = false;
    vest.visible = false;
    gun.visible = false;
    group.add(helmet, shield, vest, gun);
    return { group, helmet, shield, vest, gun };
  }

  /** Waffen-Drop eines ausgeschalteten Beamten (kleine Pistole als Kiste). */
  createWeaponDrop(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'PoliceWeaponDrop';
    const gun = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.42, 0.12, 0.16)), this.darkMat);
    gun.position.y = 0.08;
    const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.12, 0.2, 0.14)), this.navyMat);
    grip.position.set(-0.14, 0.14, 0);
    grip.rotation.z = 0.25;
    group.add(gun, grip);
    group.visible = false;
    return group;
  }

  /** Erzeugt eine Reifenstachel-Leiste quer zur Fahrbahn. */
  createSpikeStrip(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'PoliceSpikeStrip';
    group.add(new THREE.Mesh(this.spikeBaseGeo, this.spikeBaseMat), new THREE.Mesh(this.spikeTeethGeo, this.spikeTeethMat));
    group.visible = false;
    return group;
  }

  /** Erzeugt eine Absperrung quer zur Fahrbahn (Planke, Pfosten und Kegel davor). */
  createBarrier(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'PoliceBarrier';
    group.add(
      new THREE.Mesh(this.plankGeo, this.plankMat),
      new THREE.Mesh(this.postGeo, this.darkMat),
      new THREE.Mesh(this.coneGeo, this.coneMat),
    );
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
