import * as THREE from 'three';
import { AIRPORT } from './airportPlan';

/**
 * 3D-Aufbau des Regionalflughafens "Neon Bay Regional" (Südosten, östlich der Stadt).
 * Alles solide aus Code-Geometrie gebaut (keine fremden Assets, kein KI-Look):
 * Bahn 09/27 mit Markierungen und Befeuerung, Rollweg, Vorfeld, Tower, Hangar,
 * Terminal, Parkplatz, Windsack, Schilder und ein stehendes Verkehrsflugzeug als Deko.
 * Niedrige Grafik spart Befeuerung, Laternen und Deko-Details.
 */

function makeLabel(text: string, width: number, height: number, color: string, bg: string): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(3, height * 0.05);
    ctx.strokeRect(4, 4, width - 8, height - 8);
    ctx.fillStyle = color;
    ctx.font = `800 ${Math.round(height * 0.52)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, height / 2 + height * 0.03);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.scale.set(width / height, 1, 1);
  return mesh;
}

export class AirportWorld {
  readonly root = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly runwayLights: THREE.MeshStandardMaterial[] = [];
  private readonly windsock = new THREE.Group();
  private readonly beaconMat: THREE.MeshStandardMaterial;
  private elapsed = 0;

  constructor(lowQuality: boolean) {
    void lowQuality;
    this.root.name = 'AirportNeonBayRegional';
    const mat = (color: number, roughness = 0.85, metalness = 0.05, emissive = 0x000000, emissiveIntensity = 0): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity });
      this.materials.push(m);
      return m;
    };
    const geo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const plane = (w: number, d: number, x: number, y: number, z: number, material: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo(new THREE.PlaneGeometry(w, d)), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    };
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, d)), material);
      mesh.position.set(x, y, z);
      this.root.add(mesh);
      return mesh;
    };

    const asphalt = mat(0x2b2f35, 0.92);
    const apronMat = mat(0x8a8f94, 0.9);
    const concrete = mat(0xb9bec2, 0.9);
    const grass = mat(0x5d6d48, 1);
    const white = mat(0xf2f3ef, 0.7);
    const yellow = mat(0xf0c232, 0.7);
    const wall = mat(0xd7dde3, 0.8);
    const darkGlass = mat(0x17324a, 0.2, 0.5, 0x0e2a44, 0.5);
    const metal = mat(0x7d8790, 0.5, 0.55);
    const roofMat = mat(0x4a525c, 0.75, 0.25);
    const darkMetal = mat(0x2a3038, 0.6, 0.4);

    // Grundfläche des Flughafens (eine große Platte, verhindert Lücken zur Stadt).
    plane(
      AIRPORT.maxX - AIRPORT.minX,
      AIRPORT.maxZ - AIRPORT.minZ,
      (AIRPORT.minX + AIRPORT.maxX) / 2,
      0.03,
      (AIRPORT.minZ + AIRPORT.maxZ) / 2,
      grass,
    );

    // Zufahrt von der Ringautobahn (z = 560) nach Osten.
    const road = AIRPORT.accessRoad;
    plane(road.x1 - road.x0, road.halfWidth * 2, (road.x0 + road.x1) / 2, road.y, road.z, asphalt);
    for (let x = road.x0 + 4; x < road.x1 - 4; x += 14) {
      plane(6, 0.35, x, road.y + 0.012, road.z, white);
    }

    // Landebahn 09/27 mit Mittelstreifen, Schwellen und Nummern.
    const r = AIRPORT.runway;
    const rcx = (r.x0 + r.x1) / 2;
    const rcz = (r.z0 + r.z1) / 2;
    plane(r.x1 - r.x0, r.z1 - r.z0, rcx, r.y, rcz, asphalt);
    plane(r.x1 - r.x0 - 4, 0.5, rcx, r.y + 0.012, r.z0 + 0.8, white);
    plane(r.x1 - r.x0 - 4, 0.5, rcx, r.y + 0.012, r.z1 - 0.8, white);
    for (let x = r.x0 + 14; x < r.x1 - 12; x += 22) {
      plane(11, 0.8, x, r.y + 0.012, rcz, white);
    }
    for (let i = 0; i < 6; i += 1) {
      const z = r.z0 + 3 + i * 3.1;
      plane(8, 1.5, r.x0 + 8, r.y + 0.012, z, white);
      plane(8, 1.5, r.x1 - 8, r.y + 0.012, z, white);
    }
    const num09 = makeLabel('09', 256, 128, '#f2f3ef', 'rgba(0,0,0,0)');
    this.trackTexture(num09);
    num09.position.set(r.x0 + 22, r.y + 0.02, rcz);
    num09.rotation.x = -Math.PI / 2;
    num09.rotation.z = -Math.PI / 2;
    this.root.add(num09);
    const num27 = makeLabel('27', 256, 128, '#f2f3ef', 'rgba(0,0,0,0)');
    this.trackTexture(num27);
    num27.position.set(r.x1 - 22, r.y + 0.02, rcz);
    num27.rotation.x = -Math.PI / 2;
    num27.rotation.z = Math.PI / 2;
    this.root.add(num27);

    // Befeuerung der Bahn (Randfeuer weiß, Schwelle grün, Ende rot) – auf Niedrig sparsamer.
    const lightStep = lowQuality ? 46 : 22;
    const whiteLight = mat(0xffffff, 0.4, 0, 0xfff2c8, 1.4);
    const greenLight = mat(0x39d353, 0.4, 0, 0x39d353, 1.6);
    const redLight = mat(0xff4040, 0.4, 0, 0xff4040, 1.6);
    if (lowQuality) {
      this.runwayLights.push(whiteLight);
    } else {
      this.runwayLights.push(whiteLight, greenLight, redLight);
    }
    for (let x = r.x0 + 6; x <= r.x1 - 6; x += lightStep) {
      for (const z of [r.z0 - 0.8, r.z1 + 0.8]) {
        box(0.7, 0.35, 0.7, x, 0.32, z, whiteLight);
      }
    }
    for (let i = 0; i < 4; i += 1) {
      const z = r.z0 + 2 + i * 5.2;
      box(0.6, 0.3, 0.6, r.x0 - 1.0, 0.3, z, greenLight);
      box(0.6, 0.3, 0.6, r.x1 + 1.0, 0.3, z, redLight);
    }

    // Rollweg, Vorfeld und Verbindungen.
    const t = AIRPORT.taxiway;
    plane(t.x1 - t.x0, t.z1 - t.z0, (t.x0 + t.x1) / 2, t.y, (t.z0 + t.z1) / 2, asphalt);
    plane(t.x1 - t.x0 - 2, 0.4, (t.x0 + t.x1) / 2, t.y + 0.012, (t.z0 + t.z1) / 2, yellow);
    plane(12, r.z0 - t.z1, 1000, t.y, (t.z1 + r.z0) / 2, asphalt);
    plane(12, r.z0 - t.z1, 1100, t.y, (t.z1 + r.z0) / 2, asphalt);
    plane(12, t.z0 - 612, 1040, t.y, (t.z0 + 612) / 2, asphalt);
    const a = AIRPORT.apron;
    plane(a.x1 - a.x0, a.z1 - a.z0, (a.x0 + a.x1) / 2, a.y, (a.z0 + a.z1) / 2, apronMat);
    // Abstellpositionen auf dem Vorfeld.
    for (let i = 0; i < 4; i += 1) {
      plane(0.35, 26, a.x0 + 30 + i * 62, a.y + 0.012, a.z0 + 18, yellow);
    }

    // Parkplatz zwischen Zufahrt und Terminal.
    const p = AIRPORT.parking;
    plane(p.x1 - p.x0, p.z1 - p.z0, (p.x0 + p.x1) / 2, 0.07, (p.z0 + p.z1) / 2, apronMat);
    for (let i = 0; i < 10; i += 1) {
      plane(0.25, 16, p.x0 + 8 + i * 9.2, 0.082, p.z0 + 10, white);
    }
    plane(p.x1 - p.x0 - 6, 0.3, (p.x0 + p.x1) / 2, 0.082, p.z1 - 5, white);

    // Terminal (Südfront mit Fensterband, Eingang und Vordach).
    const tm = AIRPORT.terminal;
    const tw = tm.x1 - tm.x0;
    const td = tm.z1 - tm.z0;
    const tcx = (tm.x0 + tm.x1) / 2;
    const tcz = (tm.z0 + tm.z1) / 2;
    box(tw, tm.height, td, tcx, tm.height / 2, tcz, wall);
    box(tw + 2, 0.5, td + 2, tcx, tm.height + 0.25, tcz, roofMat);
    // Fensterband an der Südseite (rechts und links vom Eingang).
    box(tw * 0.36, 2.6, 0.18, tcx - tw * 0.28, 3.6, tm.z1 + 0.05, darkGlass);
    box(tw * 0.36, 2.6, 0.18, tcx + tw * 0.28, 3.6, tm.z1 + 0.05, darkGlass);
    // Eingang + Vordach.
    box(3.0, 2.8, 0.22, tm.doorX, 1.4, tm.z1 + 0.06, darkGlass);
    box(10, 0.3, 4.6, tm.doorX, 4.4, tm.z1 + 2.0, roofMat);
    box(0.3, 4.4, 0.3, tm.doorX - 4.6, 2.2, tm.z1 + 4.2, metal);
    box(0.3, 4.4, 0.3, tm.doorX + 4.6, 2.2, tm.z1 + 4.2, metal);
    // Name am Dach.
    const sign = makeLabel('NEON BAY REGIONAL', 1024, 128, '#eaf6ff', 'rgba(10, 22, 36, 0.95)');
    this.trackTexture(sign);
    sign.position.set(tcx, tm.height + 1.3, tm.z1 + 0.12);
    sign.scale.set(26, 2.4, 1);
    this.root.add(sign);
    // Kontrollraum auf dem Dach.
    box(12, 3.2, 8, tcx + 10, tm.height + 2.1, tcz - 4, roofMat);
    box(11, 1.3, 0.15, tcx + 10, tm.height + 2.3, tcz + 0.05, darkGlass);

    // Tower.
    const tower = AIRPORT.tower;
    const shaft = new THREE.Mesh(geo(new THREE.CylinderGeometry(2.2, 3.0, 26, 14)), concrete);
    shaft.position.set(tower.x, 13, tower.z);
    this.root.add(shaft);
    const cab = new THREE.Mesh(geo(new THREE.CylinderGeometry(tower.radius, tower.radius * 0.86, 4.2, 16)), darkGlass);
    cab.position.set(tower.x, 28.2, tower.z);
    this.root.add(cab);
    box(tower.radius * 2.1, 0.5, tower.radius * 2.1, tower.x, 30.5, tower.z, roofMat);
    const spire = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.12, 0.12, 4.5, 6)), metal);
    spire.position.set(tower.x, 33, tower.z);
    this.root.add(spire);
    this.beaconMat = mat(0xff3b3b, 0.4, 0, 0xff3b3b, 1.8);
    const beacon = new THREE.Mesh(geo(new THREE.SphereGeometry(0.5, 10, 8)), this.beaconMat);
    beacon.position.set(tower.x, tower.height, tower.z);
    this.root.add(beacon);

    // Hangar mit offenem Tor nach Süden.
    const h = AIRPORT.hangar;
    const hw = h.x1 - h.x0;
    const hd = h.z1 - h.z0;
    const hcx = (h.x0 + h.x1) / 2;
    const hcz = (h.z0 + h.z1) / 2;
    box(hw, h.height, hd, hcx, h.height / 2, hcz, metal);
    // Tonnendach aus halbem Zylinder.
    const halfPipe = new THREE.Mesh(geo(new THREE.CylinderGeometry(hd / 2, hd / 2, hw, 14, 1, false, 0, Math.PI)), roofMat);
    halfPipe.rotation.z = Math.PI / 2;
    halfPipe.rotation.y = Math.PI / 2;
    halfPipe.position.set(hcx, h.height, hcz);
    this.root.add(halfPipe);
    box(38, 7.2, 0.25, h.doorX, 3.6, h.z1 + 0.06, darkMetal);
    box(3, 0.25, 3, hcx - 30, h.height - 0.5, hcz, metal);
    const hangarSign = makeLabel('HANGAR', 512, 128, '#ffd23f', 'rgba(20, 24, 30, 0.95)');
    this.trackTexture(hangarSign);
    hangarSign.position.set(h.doorX, h.height - 1.1, h.z1 + 0.22);
    hangarSign.scale.set(9, 2.2, 1);
    this.root.add(hangarSign);

    // Windsack (Pole + Windbeutel), dreht sich im Wind.
    const pole = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.09, 0.11, 7, 6)), white);
    pole.position.set(0, 3.5, 0);
    this.windsock.add(pole);
    const sockMat = mat(0xff7a1a, 0.8);
    const sock = new THREE.Mesh(geo(new THREE.ConeGeometry(0.55, 2.8, 8, 1, true)), sockMat);
    sock.rotation.z = -Math.PI / 2;
    sock.position.set(1.5, 6.2, 0);
    const sockMat2 = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.8, side: THREE.DoubleSide });
    this.materials.push(sockMat2);
    const sock2 = new THREE.Mesh(geo(new THREE.ConeGeometry(0.34, 1.0, 8, 1, true)), sockMat2);
    sock2.rotation.z = -Math.PI / 2;
    sock2.position.set(3.35, 6.2, 0);
    this.windsock.add(sock, sock2);
    this.windsock.position.set(AIRPORT.windSock.x, 0, AIRPORT.windSock.z);
    this.root.add(this.windsock);

    // Schilder an der Zufahrt/Rollweg.
    const gateSign = makeLabel('FLUGHAFEN NEON BAY REGIONAL  →', 1024, 128, '#ffe27a', 'rgba(14, 20, 30, 0.95)');
    this.trackTexture(gateSign);
    gateSign.position.set(812, 4.2, 551.5);
    gateSign.scale.set(13, 2.0, 1);
    this.root.add(gateSign);
    box(0.3, 4.0, 0.3, 806.8, 2, 551.4, darkMetal);
    box(0.3, 4.0, 0.3, 817.2, 2, 551.4, darkMetal);
    const taxiSign = makeLabel('A  →  09/27', 512, 128, '#ffd23f', 'rgba(20, 22, 26, 0.95)');
    this.trackTexture(taxiSign);
    taxiSign.position.set(940, 2.2, 634);
    taxiSign.scale.set(6, 1.5, 1);
    this.root.add(taxiSign);
    box(0.2, 2, 0.2, 937.1, 1, 634.1, darkMetal);
    box(0.2, 2, 0.2, 942.9, 1, 634.1, darkMetal);

    // Stehendes Verkehrsflugzeug als Deko auf dem Vorfeld (nur mittlere/hohe Grafik).
    if (!lowQuality) this.buildStaticAirliner(box, geo, plane, mat);

    // Kleine Fahrzeuge auf dem Parkplatz (Deko aus Code).
    if (!lowQuality) {
      this.buildParkedCar(box, mat, p.x0 + 17, p.z0 + 10, 0x2f6fb0);
      this.buildParkedCar(box, mat, p.x0 + 35, p.z0 + 10, 0xd9d9d9);
      this.buildParkedCar(box, mat, p.x0 + 72, p.z0 + 10, 0xb8443a);
    }
  }

  private trackTexture(mesh: THREE.Mesh): void {
    const material = mesh.material as THREE.MeshBasicMaterial;
    if (material.map) this.textures.push(material.map);
    this.materials.push(material);
  }

  private buildStaticAirliner(
    box: (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) => THREE.Mesh,
    geo: <T extends THREE.BufferGeometry>(g: T) => T,
    plane: (w: number, d: number, x: number, y: number, z: number, material: THREE.Material) => THREE.Mesh,
    mat: (color: number, roughness?: number, metalness?: number, emissive?: number, emissiveIntensity?: number) => THREE.MeshStandardMaterial,
  ): void {
    const group = new THREE.Group();
    group.position.set(1140, 0.08, 598);
    group.rotation.y = -Math.PI / 2;
    const body = mat(0xf1f4f6, 0.45, 0.25);
    const stripe = mat(0x1f5fa8, 0.45, 0.25);
    const dark = mat(0x1a2028, 0.4, 0.4);
    const fuselage = new THREE.Mesh(geo(new THREE.CylinderGeometry(2.1, 2.1, 30, 14)), body);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.position.set(0, 3.6, 0);
    group.add(fuselage);
    const nose = new THREE.Mesh(geo(new THREE.SphereGeometry(2.1, 14, 10)), body);
    nose.scale.set(1, 1, 2.0);
    nose.position.set(0, 3.6, 16.0);
    group.add(nose);
    const tailCone = new THREE.Mesh(geo(new THREE.ConeGeometry(2.0, 8, 12)), body);
    tailCone.rotation.x = Math.PI / 2;
    tailCone.position.set(0, 3.9, -19.5);
    group.add(tailCone);
    const stripeMesh = new THREE.Mesh(geo(new THREE.CylinderGeometry(2.16, 2.16, 1.4, 14)), stripe);
    stripeMesh.rotation.x = Math.PI / 2;
    stripeMesh.position.set(0, 3.6, 2.0);
    group.add(stripeMesh);
    // Tragflächen + Triebwerke.
    const wing = new THREE.Mesh(geo(new THREE.BoxGeometry(36, 0.55, 5.6)), body);
    wing.position.set(0, 3.0, 1.5);
    group.add(wing);
    for (const side of [-1, 1]) {
      const engine = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.05, 1.05, 4.6, 12)), dark);
      engine.rotation.x = Math.PI / 2;
      engine.position.set(side * 8.5, 1.9, 2.6);
      group.add(engine);
      const gear = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 10)), dark);
      gear.rotation.z = Math.PI / 2;
      gear.position.set(side * 4.2, 0.55, 2.2);
      group.add(gear);
    }
    const fin = new THREE.Mesh(geo(new THREE.BoxGeometry(0.55, 7.2, 4.2)), stripe);
    fin.position.set(0, 7.2, -17.2);
    group.add(fin);
    const stabilizer = new THREE.Mesh(geo(new THREE.BoxGeometry(13, 0.4, 3.0)), body);
    stabilizer.position.set(0, 4.8, -20.0);
    group.add(stabilizer);
    const noseGear = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.5, 0.5, 0.4, 10)), dark);
    noseGear.rotation.z = Math.PI / 2;
    noseGear.position.set(0, 0.55, 12.5);
    group.add(noseGear);
    this.root.add(group);
    void box;
    void plane;
  }

  private buildParkedCar(
    box: (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) => THREE.Mesh,
    mat: (color: number, roughness?: number, metalness?: number, emissive?: number, emissiveIntensity?: number) => THREE.MeshStandardMaterial,
    x: number,
    z: number,
    color: number,
  ): void {
    const body = mat(color, 0.45, 0.3);
    const glass = mat(0x1b2c3c, 0.2, 0.5);
    const tire = mat(0x15171a, 0.95);
    box(1.9, 0.7, 4.3, x, 0.65, z, body);
    box(1.7, 0.55, 2.2, x, 1.22, z - 0.15, glass);
    for (const sx of [-0.95, 0.95]) {
      for (const sz of [-1.35, 1.35]) {
        box(0.25, 0.6, 0.6, x + sx, 0.35, z + sz, tire);
      }
    }
  }

  /** Animiert Windsack und Flughafen-Befeuerung (nachts stärker). */
  update(dt: number, nightGlow: number): void {
    this.elapsed += Math.max(0, Math.min(dt, 0.1));
    this.windsock.rotation.y = 0.9 + Math.sin(this.elapsed * 0.6) * 0.35;
    const glow = 0.7 + nightGlow * 1.3;
    for (const m of this.runwayLights) m.emissiveIntensity = glow;
    this.beaconMat.emissiveIntensity = 0.6 + 1.8 * (0.5 + 0.5 * Math.sin(this.elapsed * 3.2));
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
    this.root.removeFromParent();
    this.root.clear();
  }
}
