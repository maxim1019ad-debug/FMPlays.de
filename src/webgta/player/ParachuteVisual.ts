import * as THREE from 'three';

/**
 * Sichtbarer Fallschirm: Kuppel mit Segmenten und Leinen zum Spieler.
 * Wird nur bei offenem Schirm gezeigt und schwingt leicht im Wind.
 */
export class ParachuteVisual {
  readonly group = new THREE.Group();
  private readonly canopy: THREE.Group;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private openT = 0;
  private sway = 0;

  constructor() {
    this.group.name = 'ParachuteVisual';
    this.group.visible = false;

    this.canopy = new THREE.Group();
    this.canopy.position.y = 4.4;
    this.group.add(this.canopy);

    const canopyGeo = new THREE.SphereGeometry(2.7, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xff3fa4,
      roughness: 0.7,
      metalness: 0.05,
      side: THREE.DoubleSide,
      emissive: new THREE.Color(0xff3fa4),
      emissiveIntensity: 0.22,
    });
    this.geometries.push(canopyGeo);
    this.materials.push(canopyMat);
    const dome = new THREE.Mesh(canopyGeo, canopyMat);
    dome.scale.set(1, 0.52, 1);
    dome.position.y = -0.4;
    dome.castShadow = true;
    this.canopy.add(dome);

    // Heller Streifen auf der Kuppel (besser sichtbar am Handy).
    const stripeGeo = new THREE.TorusGeometry(1.28, 0.2, 6, 18, Math.PI);
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xfff4c9,
      roughness: 0.6,
      emissive: new THREE.Color(0xffe27a),
      emissiveIntensity: 0.5,
    });
    this.geometries.push(stripeGeo);
    this.materials.push(stripeMat);
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.rotation.x = Math.PI / 2;
    stripe.position.y = 1.0;
    stripe.scale.set(1, 1, 0.55);
    this.canopy.add(stripe);

    // Leinen vom Kuppelrand zu den Schultern.
    const anchorPts: Array<[number, number, number]> = [
      [-2.3, 0.9, 0],
      [2.3, 0.9, 0],
      [0, 0.9, -2.3],
      [0, 0.9, 2.3],
    ];
    const lineMat = new THREE.LineBasicMaterial({ color: 0xe8f2ff, transparent: true, opacity: 0.75 });
    this.materials.push(lineMat);
    for (const [ax, ay, az] of anchorPts) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(ax, ay, az),
        new THREE.Vector3(ax * 0.12, -3.7, az * 0.12),
      ]);
      this.geometries.push(geo);
      this.canopy.add(new THREE.Line(geo, lineMat));
    }
  }

  update(dt: number, deployed: boolean, x: number, y: number, z: number, yaw: number): void {
    if (!deployed) {
      if (this.group.visible) this.group.visible = false;
      this.openT = 0;
      return;
    }
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (!this.group.visible) this.group.visible = true;
    this.openT = Math.min(1, this.openT + step * 4.5);
    this.sway += step;
    const open = 0.25 + 0.75 * (1 - Math.pow(1 - this.openT, 3));
    this.group.position.set(x, y, z);
    this.group.rotation.y = yaw;
    this.group.rotation.z = Math.sin(this.sway * 1.6) * 0.08;
    this.group.rotation.x = Math.cos(this.sway * 1.2) * 0.06;
    this.canopy.scale.set(open, open * (0.85 + 0.15 * this.openT), open);
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.group.removeFromParent();
  }
}
