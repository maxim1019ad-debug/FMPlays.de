import * as THREE from 'three';
import type { DayCycleState } from '../gfx/dayCycle';
import type { GameRenderer } from '../gfx/GameRenderer';
import { enableBloom } from '../gfx/Materials';
import type { PbrTextureSet } from '../gfx/ProceduralTextures';
import { SkyDome } from '../gfx/SkyDome';
import { boxFromCenter, type WorldBox } from '../player/collision';

interface EmissiveBinding {
  material: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
  /** Emissionsstärke bei voller Nacht (windowGlow = 1). */
  nightIntensity: number;
  /** Grundwert am Tag. */
  dayIntensity: number;
  /** true = Material ist ein Basic-Material (Neon), das direkt über die Farbe leuchtet. */
  basic?: boolean;
}

interface Lamp {
  headMaterial: THREE.MeshStandardMaterial;
  light: THREE.SpotLight;
  lightBaseIntensity: number;
}

/**
 * Engine-Vorschau für Phase 1 + 2: ein kleiner Beispielblock mit PBR-Asphalt, Gehweg,
 * Gras, vier Fassadenstilen mit Nachtfenstern, Ladenfronten, Neon-Schildern, Laternen
 * mit Spotlight und einer Reflexionskugel. Wird ab Phase 3 von der echten Welt ersetzt.
 */
export class ShowcaseScene {
  readonly root = new THREE.Group();
  /** Feste Hindernisse (Gebäude, Gehweg, Kugel-Skulptur) für Spieler- und Kamera-Kollision. */
  readonly colliders: WorldBox[] = [];
  private readonly renderer: GameRenderer;
  private readonly emissives: EmissiveBinding[] = [];
  private readonly lamps: Lamp[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private envPmrem: THREE.PMREMGenerator | null = null;
  private lastEnvHours = Number.NaN;

  constructor(renderer: GameRenderer) {
    this.renderer = renderer;
    this.root.name = 'ShowcaseScene';
    renderer.scene.add(this.root);
    this.buildGround();
    this.buildBuildings();
    this.buildStreetFurniture();
    this.buildReflectionProps();
    this.updateEnvironment(renderer.dayState, true);
    this.update(renderer.dayState);
  }

  // ------------------------------------------------------------ Bau-Helfer

  private trackGeometry<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }

  private trackMaterial<T extends THREE.Material>(material: T): T {
    this.materials.push(material);
    return material;
  }

  private makeFacadeMaterial(
    set: PbrTextureSet,
    repeatX: number,
    repeatY: number,
    options: { metalness: number; roughness?: number; nightIntensity?: number },
  ): THREE.MeshStandardMaterial {
    const maps: Array<THREE.Texture | undefined> = [set.map, set.normalMap, set.roughnessMap, set.emissiveMap];
    for (const texture of maps) {
      if (!texture) continue;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(repeatX, repeatY);
      texture.needsUpdate = true;
    }
    const material = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: set.map,
        normalMap: set.normalMap,
        roughnessMap: set.roughnessMap,
        roughness: options.roughness ?? 1,
        metalness: options.metalness,
        emissiveMap: set.emissiveMap ?? null,
        emissive: new THREE.Color(1, 1, 1),
        emissiveIntensity: 0.04,
        envMapIntensity: 0.85,
      }),
    );
    this.emissives.push({
      material,
      nightIntensity: options.nightIntensity ?? 2.6,
      dayIntensity: 0.04,
    });
    return material;
  }

  private addBox(
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    castShadow = true,
    receiveShadow = true,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(width, height, depth)), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.root.add(mesh);
    return mesh;
  }

  private addPlane(
    width: number,
    height: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    rotationX = -Math.PI / 2,
    rotationZ = 0,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.trackGeometry(new THREE.PlaneGeometry(width, height)), material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rotationX, 0, rotationZ);
    mesh.receiveShadow = true;
    this.root.add(mesh);
    return mesh;
  }

  // ------------------------------------------------------------ Boden

  private buildGround(): void {
    const textures = this.renderer.textures;

    // Asphaltstraße (erstreckt sich unter dem ganzen Block)
    const asphalt = textures.asphalt(1);
    for (const texture of [asphalt.map, asphalt.normalMap, asphalt.roughnessMap]) {
      texture.repeat.set(14, 14);
    }
    const asphaltMaterial = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: asphalt.map,
        normalMap: asphalt.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: asphalt.roughnessMap,
        roughness: 1,
        metalness: 0.04,
        envMapIntensity: 0.55,
      }),
    );
    const ground = this.addPlane(180, 180, 0, 0, 10, asphaltMaterial);
    ground.name = 'AsphaltGround';
    // Nasse Straße bei Regen: Reflektiert die HDRI-Umgebung stärker.
    this.renderer.rain.registerSurface(asphaltMaterial);

    // Gehwegplatten (Betonplatten mit Fugen) vor den Gebäuden
    const sidewalk = textures.sidewalk(2);
    for (const texture of [sidewalk.map, sidewalk.normalMap, sidewalk.roughnessMap]) {
      texture.repeat.set(16, 2.6);
    }
    const sidewalkMaterial = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: sidewalk.map,
        normalMap: sidewalk.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: sidewalk.roughnessMap,
        roughness: 1,
        metalness: 0,
        envMapIntensity: 0.6,
      }),
    );
    const sidewalkMesh = this.addBox(66, 0.16, 10.5, 0, 0.08, -6.2, sidewalkMaterial, false, true);
    sidewalkMesh.name = 'Sidewalk';
    this.colliders.push(boxFromCenter(0, 0.08, -6.2, 66, 0.16, 10.5));

    // Bordsteinkante (leicht abgesetzt, heller Beton)
    const curbMaterial = this.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xb9b5aa, roughness: 0.82, metalness: 0 }),
    );
    this.addBox(66, 0.2, 0.32, 0, 0.1, -0.95, curbMaterial, false, true);

    // Parkfläche (Gras) rechts neben dem Gehweg
    const grass = textures.grass(3);
    for (const texture of [grass.map, grass.normalMap, grass.roughnessMap]) {
      texture.repeat.set(7, 7);
    }
    const grassMaterial = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: grass.map,
        normalMap: grass.normalMap,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: grass.roughnessMap,
        roughness: 1,
        metalness: 0,
      }),
    );
    const park = this.addPlane(34, 30, 44, 0.03, 18, grassMaterial);
    park.name = 'ParkGrass';

    // Fahrbahnmarkierungen: Zebrastreifen + gestrichelte Linie + doppelte Gelblinie
    const crosswalkMaterial = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: textures.crosswalk(),
        transparent: true,
        roughness: 0.78,
        metalness: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    const crosswalk = this.addPlane(8, 5, -2, 0.02, 3.4, crosswalkMaterial);
    crosswalk.name = 'Crosswalk';

    const yellowSet = textures.laneLine('doubleYellow');
    yellowSet.repeat.set(1, 26);
    const yellowMaterial = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: yellowSet,
        transparent: true,
        roughness: 0.75,
        metalness: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    const centerLine = this.addPlane(0.5, 70, -22, 0.02, 8.2, yellowMaterial, -Math.PI / 2, Math.PI / 2);
    centerLine.name = 'CenterLineYellow';

    const dashTexture = textures.laneLine('dashedWhite');
    dashTexture.repeat.set(1, 2.2);
    const dashMaterial = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: dashTexture,
        transparent: true,
        roughness: 0.78,
        metalness: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    for (let i = 0; i < 9; i += 1) {
      if (i === 3 || i === 4) continue; // Lücke am Zebrastreifen
      const x = -44 + i * 8;
      const dash = this.addPlane(0.95, 4.2, x, 0.02, 4.4, dashMaterial, -Math.PI / 2, Math.PI / 2);
      dash.name = `LaneDash${i}`;
    }
  }

  // ------------------------------------------------------------ Gebäude

  private buildBuildings(): void {
    const textures = this.renderer.textures;

    // 1) Glasturm (Downtown) mit Neon-Dachkante und Ladenfront
    const glass = textures.facade('glass', 3);
    const glassMaterial = this.makeFacadeMaterial(glass, 2.4, 6, { metalness: 0.35, nightIntensity: 2.4 });
    this.addBox(14, 44, 14, -19, 22.16, -21, glassMaterial);
    this.colliders.push(boxFromCenter(-19, 22.16, -21, 14, 44, 14));
    const pyMaterial = this.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x121926, roughness: 0.55, metalness: 0.4 }),
    );
    this.addBox(14.4, 0.5, 14.4, -19, 44.4, -21, pyMaterial);
    this.addStorefront('mart', 11.5, 4.6, -19, 2.5, -13.94);
    this.addNeonSign('NEON BAY', '#38d9ff', 7.6, 2.3, -19, 45.0, -13.85, false);
    // Zweites Schild seitlich an der Fassade (leichter Winkel)
    this.addNeonSign('24H', '#ffb347', 2.4, 1.2, -12.9, 10.5, -13.92, true);

    // 2) Wohnhaus mit Balkonen
    const residential = textures.facade('residential', 11);
    const residentialMaterial = this.makeFacadeMaterial(residential, 2.3, 3.3, { metalness: 0.05, nightIntensity: 2.8 });
    this.addBox(13, 25, 12, 3, 12.66, -21, residentialMaterial);
    this.colliders.push(boxFromCenter(3, 12.66, -21, 13, 25, 12));
    const roofMat = this.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x3a2e28, roughness: 0.9 }));
    this.addBox(13.5, 0.5, 12.5, 3, 25.4, -21, roofMat);
    this.addStorefront('pizza', 9.5, 4.2, 3, 2.3, -14.94);
    this.addNeonSign('PIZZA 24', '#ff5b3d', 5.2, 1.6, 3, 7.4, -14.88, true);

    // 3) Hotel mit pinker Neon-Achse
    const hotel = textures.facade('hotel', 21);
    const hotelMaterial = this.makeFacadeMaterial(hotel, 1.8, 4.4, { metalness: 0.25, nightIntensity: 3 });
    this.addBox(10, 34, 11, 17, 17.16, -23, hotelMaterial);
    this.colliders.push(boxFromCenter(17, 17.16, -23, 10, 34, 11));
    this.addBox(10.5, 0.55, 11.5, 17, 34.4, -23, pyMaterial);
    this.addStorefront('cafe', 8.2, 4.2, 17, 2.3, -17.44);
    this.addNeonSign('HOTEL', '#ff3fa4', 6.8, 2.1, 17, 36.2, -17.35, false);

    // 4) Industriehalle
    const industrial = textures.facade('industrial', 31);
    const industrialMaterial = this.makeFacadeMaterial(industrial, 2.8, 1.7, { metalness: 0.3, nightIntensity: 2.2 });
    this.addBox(18, 11, 14, -39, 5.66, -21, industrialMaterial);
    this.colliders.push(boxFromCenter(-39, 5.66, -21, 18, 11, 14));
    const steelMat = this.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.5, metalness: 0.65 }),
    );
    this.addBox(18.6, 0.5, 14.6, -39, 11.4, -21, steelMat);
    this.addStorefront('arcade', 11, 4.2, -39, 2.3, -13.94);
    this.addNeonSign('ARCADE', '#b478ff', 6.2, 1.9, -39, 9.0, -13.88, true);
  }

  private addStorefront(
    variant: 'mart' | 'pizza' | 'liquor' | 'tattoo' | 'arcade' | 'cafe',
    width: number,
    height: number,
    x: number,
    y: number,
    z: number,
  ): void {
    const set = this.renderer.textures.storefront(variant);
    const material = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: set.map,
        normalMap: set.normalMap,
        roughnessMap: set.roughnessMap,
        roughness: 1,
        metalness: 0.1,
        emissiveMap: set.emissiveMap ?? null,
        emissive: new THREE.Color(1, 1, 1),
        emissiveIntensity: 0.2,
        envMapIntensity: 0.8,
      }),
    );
    this.emissives.push({ material, nightIntensity: 2.4, dayIntensity: 0.2 });
    enableBloom(this.addPlane(width, height, x, y, z, material, 0, 0));
  }

  private addNeonSign(
    text: string,
    color: string,
    width: number,
    height: number,
    x: number,
    y: number,
    z: number,
    small: boolean,
  ): void {
    const texture = this.renderer.textures.neonSign(text, color);
    const material = this.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        toneMapped: false,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    // Über die Farbe wird die Helligkeit gesteuert (Bloom greift bei Werten > 1).
    this.emissives.push({
      material,
      nightIntensity: 1.9,
      dayIntensity: small ? 0.85 : 0.95,
      basic: true,
    });
    enableBloom(this.addPlane(width, height, x, y, z, material, 0, 0));
  }

  // ------------------------------------------------------------ Laternen & Props

  private buildStreetFurniture(): void {
    const poleMaterial = this.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.42, metalness: 0.8 }),
    );
    const headGeometry = this.trackGeometry(new THREE.BoxGeometry(1.15, 0.16, 0.42));
    const poleGeometry = this.trackGeometry(new THREE.CylinderGeometry(0.09, 0.14, 7.4, 10));
    const armGeometry = this.trackGeometry(new THREE.BoxGeometry(1.5, 0.1, 0.1));

    const lampPositions = [-46, -34, -24, -10, 8, 24];
    lampPositions.forEach((x, index) => {
      const group = new THREE.Group();
      group.position.set(x, 0.16, -1.65);
      const pole = new THREE.Mesh(poleGeometry, poleMaterial);
      pole.position.y = 3.7;
      pole.castShadow = true;
      group.add(pole);
      const arm = new THREE.Mesh(armGeometry, poleMaterial);
      arm.position.set(0.7, 7.35, 0.15);
      group.add(arm);
      const headMaterial = this.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x2b2f36,
          roughness: 0.4,
          metalness: 0.6,
          emissive: new THREE.Color('#ffd29a'),
          emissiveIntensity: 0.1,
        }),
      );
      const head = enableBloom(new THREE.Mesh(headGeometry, headMaterial));
      head.position.set(1.3, 7.26, 0.15);
      group.add(head);
      this.root.add(group);

      // Nur jede zweite Laterne bekommt ein echtes Spotlight (Performance).
      const wantsLight = index % 2 === 1;
      let light: THREE.SpotLight;
      if (wantsLight) {
        light = new THREE.SpotLight(0xffc98a, 0, 26, Math.PI / 3.1, 0.65, 1.8);
        light.position.set(x + 1.3, 7.3, -1.5);
        light.target.position.set(x + 1.3, 0, -1.2);
        light.castShadow = false;
        this.root.add(light);
        this.root.add(light.target);
      } else {
        // Platzhalter ohne GPU-Kosten; Intensität bleibt 0.
        light = new THREE.SpotLight(0xffc98a, 0, 1, 0.1, 0, 2);
      }
      this.lamps.push({ headMaterial, light, lightBaseIntensity: 110 });
    });

    // Poller am Gehwegrand (InstancedMesh, einfacher Test für Instancing)
    const bollardGeometry = this.trackGeometry(new THREE.CylinderGeometry(0.11, 0.13, 0.95, 10));
    const bollardMaterial = this.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x353b44, roughness: 0.4, metalness: 0.75 }),
    );
    const bollardCount = 14;
    const bollards = new THREE.InstancedMesh(bollardGeometry, bollardMaterial, bollardCount);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < bollardCount; i += 1) {
      const x = -30 + i * 4.6;
      matrix.makeTranslation(x, 0.63, -1.25);
      bollards.setMatrixAt(i, matrix);
    }
    bollards.instanceMatrix.needsUpdate = true;
    bollards.castShadow = true;
    bollards.receiveShadow = true;
    bollards.name = 'Bollards';
    this.root.add(bollards);
  }

  private buildReflectionProps(): void {
    // Polierte Metallkugel zeigt Clearcoat-/Metallic-Reflexionen der Sky-Umgebung.
    const chrome = this.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xd7dde6, metalness: 1, roughness: 0.06, envMapIntensity: 1.15 }),
    );
    const sphere = new THREE.Mesh(this.trackGeometry(new THREE.SphereGeometry(1.05, 32, 20)), chrome);
    sphere.position.set(9.5, 1.25, -7.2);
    this.colliders.push(boxFromCenter(9.5, 1.25, -7.2, 2.1, 2.1, 2.1));
    sphere.castShadow = true;
    this.root.add(sphere);

    // Sitzbank aus Holz + Stahl (kleiner PBR-Test)
    const wood = this.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x7a4e2c, roughness: 0.62, metalness: 0.02 }),
    );
    const seat = this.addBox(2.6, 0.12, 0.62, 15, 0.72, -7.4, wood);
    seat.name = 'BenchSeat';
    const back = this.addBox(2.6, 0.55, 0.1, 15, 1.05, -7.72, wood);
    back.name = 'BenchBack';
    this.addBox(0.1, 0.55, 0.55, 13.85, 0.44, -7.4, chrome);
    this.addBox(0.1, 0.55, 0.55, 16.15, 0.44, -7.4, chrome);
  }

  /** Erzeugt aus dem Sky-Shader eine PMREM-Umgebungskarte für Reflexionen. */
  private updateEnvironment(state: DayCycleState, force: boolean): void {
    if (!force && Math.abs(state.timeHours - this.lastEnvHours) < 1.2) return;
    this.lastEnvHours = state.timeHours;
    const renderer = this.renderer.renderer;
    if (!this.envPmrem) {
      this.envPmrem = new THREE.PMREMGenerator(renderer);
    }
    const envScene = new THREE.Scene();
    const tempSky = new SkyDome();
    tempSky.update(state, 0);
    envScene.add(tempSky.mesh);
    const previousTarget = this.envRenderTarget;
    this.envRenderTarget = this.envPmrem.fromScene(envScene, 0.035);
    tempSky.dispose();
    this.renderer.scene.environment = this.envRenderTarget.texture;
    this.renderer.scene.environmentIntensity = state.nightFactor > 0.6 ? 0.45 : 0.75;
    previousTarget?.dispose();
  }

  /** Wird pro Frame oder bei Zeitänderung aufgerufen: schaltet Fenster, Laternen und Neon. */
  update(state: DayCycleState): void {
    const glow = state.windowGlow;
    const night = state.nightFactor;
    // Fenster leuchten erst in der Dämmerung/Nacht richtig auf – tagsüber bleibt Glas dunkel.
    const windowGlowAmount = glow * THREE.MathUtils.smoothstep(night, 0.18, 0.72);
    for (const binding of this.emissives) {
      const fraction = binding.basic ? glow : windowGlowAmount;
      const value = binding.dayIntensity + (binding.nightIntensity - binding.dayIntensity) * fraction;
      if (binding.basic && binding.material instanceof THREE.MeshBasicMaterial) {
        binding.material.color.setScalar(value);
      } else if (binding.material instanceof THREE.MeshStandardMaterial) {
        binding.material.emissiveIntensity = value;
      }
    }
    for (const lamp of this.lamps) {
      lamp.headMaterial.emissiveIntensity = 0.08 + night * 7.5;
      lamp.light.intensity = night * lamp.lightBaseIntensity;
    }
    this.updateEnvironment(state, false);
  }

  dispose(): void {
    this.renderer.scene.remove(this.root);
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const lamp of this.lamps) {
      if (lamp.light.parent) lamp.light.parent.remove(lamp.light);
      lamp.light.dispose();
    }
    this.envRenderTarget?.dispose();
    this.envPmrem?.dispose();
    this.envRenderTarget = null;
    this.envPmrem = null;
    this.geometries.length = 0;
    this.materials.length = 0;
    this.emissives.length = 0;
    this.lamps.length = 0;
  }
}
