import * as THREE from 'three';

/**
 * Einfacher Polizeihelikopter (komplett aus Code gebaut – es gibt kein Heli-Asset im Projekt).
 * - kreist über dem Spieler (bzw. über dem letzten bekannten Punkt) und folgt ihm zügig
 * - Suchscheinwerfer (SpotLight + Lichtkegel) zeigt auf den Spieler
 * - Rotorblätter, Heckrotor, Positionslichter (blinken)
 * Die Fahndungslogik (Sicht, „hält die Fahndung oben“) steckt in PoliceSystem/evade.ts.
 */
const DOWN = new THREE.Vector3(0, -1, 0);

export class PoliceHeli {
  readonly root = new THREE.Group();
  /** Aktuelle Position (Weltkoordinaten). */
  x = 0;
  y = 40;
  z = 0;
  yaw = 0;
  active = false;
  private orbitAngle = 0;

  private readonly rotor = new THREE.Group();
  private readonly tailRotor = new THREE.Group();
  private readonly spot: THREE.SpotLight;
  private readonly spotTarget = new THREE.Object3D();
  private readonly cone: THREE.Mesh;
  private readonly coneMat: THREE.MeshBasicMaterial;
  private readonly navRed: THREE.MeshStandardMaterial;
  private readonly navBlue: THREE.MeshStandardMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly dir = new THREE.Vector3();
  private flicker = 0;

  constructor(scene: THREE.Scene) {
    this.root.name = 'PoliceHeli';
    this.root.visible = false;
    this.root.position.set(this.x, this.y, this.z);

    const bodyMat = this.mat(new THREE.MeshStandardMaterial({ color: 0x1b2c55, roughness: 0.5, metalness: 0.35 }));
    const darkMat = this.mat(new THREE.MeshStandardMaterial({ color: 0x10141b, roughness: 0.65, metalness: 0.3 }));
    const glassMat = this.mat(new THREE.MeshStandardMaterial({ color: 0x0b1a2e, roughness: 0.15, metalness: 0.6 }));
    const whiteMat = this.mat(new THREE.MeshStandardMaterial({ color: 0xe8eef7, roughness: 0.6, metalness: 0.1 }));
    this.navRed = this.mat(new THREE.MeshStandardMaterial({ color: 0xff3040, emissive: 0xff2030, emissiveIntensity: 2.2 }));
    this.navBlue = this.mat(new THREE.MeshStandardMaterial({ color: 0x2f7bff, emissive: 0x2060ff, emissiveIntensity: 2.2 }));

    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh => {
      this.geometries.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      this.root.add(mesh);
      return mesh;
    };

    // Rumpf + Nase + Cockpit + weißer Streifen
    add(new THREE.BoxGeometry(1.8, 1.5, 4.2), bodyMat, 0, 0, 0);
    add(new THREE.BoxGeometry(1.45, 1.05, 1.3), bodyMat, 0, -0.12, 2.55);
    add(new THREE.BoxGeometry(1.3, 0.5, 0.9), glassMat, 0, 0.52, 2.0);
    add(new THREE.BoxGeometry(1.84, 0.22, 3.4), whiteMat, 0, 0.1, -0.2);
    // Heckausleger + Leitwerk
    add(new THREE.BoxGeometry(0.5, 0.5, 4.4), bodyMat, 0, 0.28, -4.1);
    add(new THREE.BoxGeometry(0.12, 1.15, 0.85), bodyMat, 0, 0.95, -6.1);
    add(new THREE.BoxGeometry(2.0, 0.1, 0.5), bodyMat, 0, 0.34, -5.5);
    // Kufen + Streben
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.12, 0.12, 4.6), darkMat, side * 0.95, -1.18, 0.2);
      add(new THREE.BoxGeometry(0.1, 0.75, 0.1), darkMat, side * 0.95, -0.82, 1.5);
      add(new THREE.BoxGeometry(0.1, 0.75, 0.1), darkMat, side * 0.95, -0.82, -1.0);
    }
    // Suchscheinwerfer-Gehäuse unter der Nase
    add(new THREE.BoxGeometry(0.55, 0.32, 0.42), darkMat, 0, -0.82, 1.95);

    // Hauptrotor
    this.rotor.position.set(0, 1.12, 0);
    const mastGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.55, 8);
    this.geometries.push(mastGeo);
    const mast = new THREE.Mesh(mastGeo, darkMat);
    mast.position.y = -0.25;
    this.rotor.add(mast);
    for (let i = 0; i < 4; i += 1) {
      const blade = new THREE.BoxGeometry(8.2, 0.06, 0.28);
      this.geometries.push(blade);
      const mesh = new THREE.Mesh(blade, darkMat);
      mesh.rotation.y = (i * Math.PI) / 4;
      this.rotor.add(mesh);
    }
    this.root.add(this.rotor);

    // Heckrotor
    this.tailRotor.position.set(0.34, 0.95, -6.35);
    for (let i = 0; i < 2; i += 1) {
      const blade = new THREE.BoxGeometry(0.06, 1.5, 0.16);
      this.geometries.push(blade);
      const mesh = new THREE.Mesh(blade, darkMat);
      mesh.rotation.x = i * (Math.PI / 2);
      this.tailRotor.add(mesh);
    }
    this.root.add(this.tailRotor);

    // Positionslichter
    const navGeo = new THREE.SphereGeometry(0.11, 8, 6);
    this.geometries.push(navGeo);
    const red = new THREE.Mesh(navGeo, this.navRed);
    red.position.set(0.96, 0.1, 0.4);
    this.root.add(red);
    const blue = new THREE.Mesh(navGeo, this.navBlue);
    blue.position.set(-0.96, 0.1, 0.4);
    this.root.add(blue);

    // Suchscheinwerfer: SpotLight + sichtbarer Kegel
    this.spot = new THREE.SpotLight(0xdff2ff, 0, 95, 0.34, 0.55, 1.1);
    this.spot.visible = false;
    this.spotTarget.position.set(this.x, 0, this.z);
    scene.add(this.spot, this.spotTarget);
    this.spot.target = this.spotTarget;

    const coneGeo = new THREE.ConeGeometry(0.5, 1, 20, 1, true);
    coneGeo.translate(0, -0.5, 0);
    this.geometries.push(coneGeo);
    this.coneMat = this.mat(
      new THREE.MeshBasicMaterial({
        color: 0xcfe8ff,
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.cone = new THREE.Mesh(coneGeo, this.coneMat);
    this.cone.visible = false;
    this.cone.frustumCulled = false;
    this.cone.renderOrder = 3;
    scene.add(this.cone);

    scene.add(this.root);
  }

  private mat<T extends THREE.Material>(material: T): T {
    this.materials.push(material);
    return material;
  }

  /** Schaltet den Heli sichtbar/unsichtbar und setzt ihn an eine Startposition. */
  setActive(active: boolean, x = this.x, y = this.y, z = this.z): void {
    this.active = active;
    this.root.visible = active;
    this.spot.visible = active;
    this.cone.visible = active;
    this.spot.intensity = active ? 160 : 0;
    if (active) {
      this.x = x;
      this.y = y;
      this.z = z;
      this.root.position.set(x, y, z);
    }
  }

  /**
   * Pro Frame: kreist über (targetX, targetZ) in Höhe targetY + 26 und richtet den Scheinwerfer darauf.
   * `landing` (optional): Der Heli landet an dieser Stelle (Absetzen von Beamten) und bleibt
   * dort, bis `landing` wieder null ist. Liefert die aktuelle Position.
   */
  update(
    dt: number,
    targetX: number,
    targetY: number,
    targetZ: number,
    landing: { x: number; y: number; z: number } | null = null,
  ): { x: number; y: number; z: number } {
    const step = Math.min(Math.max(dt, 0), 0.1);
    if (this.active && step > 0) {
      let desiredX: number;
      let desiredY: number;
      let desiredZ: number;
      if (landing) {
        desiredX = landing.x;
        desiredY = landing.y + 2.3;
        desiredZ = landing.z;
      } else {
        this.orbitAngle += step * 0.55;
        const radius = 14;
        desiredX = targetX + Math.cos(this.orbitAngle) * radius;
        desiredZ = targetZ + Math.sin(this.orbitAngle) * radius;
        desiredY = Math.max(targetY, 0) + 26;
      }
      const k = 1 - Math.exp(-step * (landing ? 2.8 : 3.4));
      this.x += (desiredX - this.x) * k;
      this.z += (desiredZ - this.z) * k;
      this.y += (desiredY - this.y) * (1 - Math.exp(-step * (landing ? 2.6 : 2.2)));
      const targetYaw = Math.atan2(targetX - this.x, targetZ - this.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, step * 3);
      this.root.position.set(this.x, this.y, this.z);
      this.root.rotation.y = this.yaw;
      this.rotor.rotation.y += step * 34;
      this.tailRotor.rotation.x += step * 46;

      // Suchscheinwerfer auf das Ziel richten.
      const sx = this.x;
      const sy = this.y - 0.9;
      const sz = this.z;
      this.spot.position.set(sx, sy, sz);
      this.spotTarget.position.set(targetX, targetY, targetZ);
      this.dir.set(targetX - sx, targetY - sy, targetZ - sz);
      const len = Math.max(1, this.dir.length());
      this.dir.divideScalar(len);
      this.cone.position.set(sx, sy, sz);
      this.cone.quaternion.setFromUnitVectors(DOWN, this.dir);
      const spread = Math.max(3.2, len * 0.2);
      this.cone.scale.set(spread, len, spread);
      // Positionslichter blinken versetzt.
      this.flicker += step;
      const blink = Math.sin(this.flicker * 7) > 0;
      this.navRed.emissiveIntensity = blink ? 2.4 : 0.25;
      this.navBlue.emissiveIntensity = blink ? 0.25 : 2.4;
    }
    return { x: this.x, y: this.y, z: this.z };
  }

  dispose(): void {
    this.root.removeFromParent();
    this.spot.removeFromParent();
    this.spotTarget.removeFromParent();
    this.cone.removeFromParent();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
  }
}
