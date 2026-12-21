import * as THREE from 'three';
import type { WeaponId } from '../core/events';
import { outfitById, type OutfitDef } from './outfits';
import type { ResolvedLook } from '../appearance/clothingData';

export interface RigAnimState {
  /** Horizontale Geschwindigkeit in m/s. */
  speed: number;
  grounded: boolean;
  crouching: boolean;
  sprinting: boolean;
  aiming: boolean;
  heldWeapon: WeaponId;
  /** Waffen mit Tarnfarbe (nur Optik, ab v9.12). */
  camoWeapons?: readonly WeaponId[];
  /** Vertikale Geschwindigkeit (für Sprungpose). */
  vy: number;
  /** Kamerablick nach oben/unten in Radiant. */
  lookPitch: number;
  dead: boolean;
  /** Nachladen läuft (Waffe senkt sich, linke Hand greift zum Magazin). */
  reloading?: boolean;
  /** Fortschritt 0..1 des Nachladens. */
  reloadProgress?: number;
  /** Schuss wird gerade abgegeben (Arme heben die Waffe auch im Laufen). */
  firing?: boolean;
  /** In Deckung (anlehnen, seitlich schlittern). */
  inCover?: boolean;
  /** -1..1 seitliches Anlehnen in Deckung. */
  coverLean?: number;
  /** Blind ueber die Deckung feuern (Waffe bleibt tiefer). */
  blindFire?: boolean;
  /** Schwimmt/Taucht (liegende Haltung). */
  swimming?: boolean;
  /** Unter Wasser (Kopf unter der Oberflaeche). */
  underwater?: boolean;
  /** Ragdoll-Gewicht 0..1 (Taumeln/Sturz). */
  ragdoll?: number;
  /** Zeit fuer die Taumel-Animation (Sekunden). */
  ragdollTime?: number;
  /** 0..1 Fortschritt der Aufstehen-Animation. */
  getUp?: number;
  /** Fallschirm offen (Arme hoch, Beine angezogen). */
  parachute?: boolean;
  /** Kletter-/Vault-Bewegung läuft (Hocke, Hand aufsetzen). */
  vaulting?: boolean;
  /** Fortschritt 0..1 der Kletterbewegung. */
  vaultProgress?: number;
}

/**
 * Artikuliertes 3D-Rig zu Fuss aus einfachen Meshes (Kopf, Torso, Arme, Beine, Füße)
 * mit rein prozeduralen Animationen: Atmen, Laufen, Sprinten, Springen, Ducken, Zielen,
 * Schuss-Rückstoß, Treffer-Zucken und Sturz. Fiktive, einfache Kleidung.
 */
export class PlayerRig {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly hips = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly forearmL = new THREE.Group();
  private readonly forearmR = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly shinL = new THREE.Group();
  private readonly shinR = new THREE.Group();
  private readonly weaponMount = new THREE.Group();
  private readonly muzzlePoint = new THREE.Object3D();
  private readonly weaponModels: Record<Exclude<WeaponId, 'fists'>, THREE.Group>;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  /** Wechselbare Kleidungs-Materialien (Outfits, v3.2; Kleiderschrank, v5.6). */
  private readonly outfitMats: {
    top: THREE.MeshStandardMaterial;
    topDark: THREE.MeshStandardMaterial;
    pants: THREE.MeshStandardMaterial;
    cap: THREE.MeshStandardMaterial;
    shoes: THREE.MeshStandardMaterial;
    sole: THREE.MeshStandardMaterial;
    hair: THREE.MeshStandardMaterial;
    sleeve: THREE.MeshStandardMaterial;
    jacket: THREE.MeshStandardMaterial;
  };
  private readonly capMesh: THREE.Mesh;
  private readonly brimMesh: THREE.Mesh;
  private readonly jacketShell: THREE.Mesh;
  private readonly hairBack: THREE.Mesh;
  private readonly hairTop: THREE.Mesh;
  private readonly hairLong: THREE.Mesh;
  private readonly hairBun: THREE.Mesh;
  private readonly hairMohawk: THREE.Mesh;
  private currentOutfit: OutfitDef = outfitById('klassik');

  private phase = 0;
  private breathe = 0;
  private fireKick = 0;
  private hitFlinch = 0;
  private deadBlend = 0;
  private crouchBlend = 0;
  private aimBlend = 0;
  private sprintBlend = 0;
  private reloadBlend = 0;
  private coverBlend = 0;
  private coverLeanBlend = 0;
  private blindBlend = 0;
  private swimBlend = 0;
  private vaultBlend = 0;
  private lastHeldWeapon: WeaponId = 'fists';
  private lastCamo = false;
  private readonly gunMetal: THREE.MeshStandardMaterial;
  private readonly gunGrip: THREE.MeshStandardMaterial;
  private readonly gunAccent: THREE.MeshStandardMaterial;

  constructor() {
    this.root.name = 'PlayerRig';
    this.root.add(this.body);
    this.body.add(this.hips);
    this.hips.position.set(0, 0.92, 0);

    const skin = this.material(0xc98f66, 0.72);
    const hoodie = this.material(0x1f6f78, 0.82);
    const hoodieDark = this.material(0x164f57, 0.85);
    const pants = this.material(0x232a36, 0.88);
    const shoe = this.material(0xd9d4c7, 0.6);
    const sole = this.material(0x2a2d33, 0.7);
    const hair = this.material(0x1b1a1c, 0.85);
    const cap = this.material(0xc4553f, 0.8);
    const sleeve = this.material(0x1f6f78, 0.82);
    const jacket = this.material(0x1b1c22, 0.8);
    const gunMetal = this.material(0x2b3038, 0.42, 0.75);
    const gunGrip = this.material(0x30251d, 0.7);
    const gunAccent = this.material(0xb64a3a, 0.5, 0.3);
    this.gunMetal = gunMetal;
    this.gunGrip = gunGrip;
    this.gunAccent = gunAccent;
    const bladeMat = this.material(0xc9d2da, 0.25, 0.85);
    const woodMat = this.material(0x9a6a3a, 0.72, 0.05);
    const glassMat = this.material(0x3f7a4a, 0.25, 0.1);
    const flashMat = this.material(0xbfc4cc, 0.35, 0.7);
    const smokeMat = this.material(0x8a94a0, 0.55, 0.4);
    this.outfitMats = { top: hoodie, topDark: hoodieDark, pants, cap, shoes: shoe, sole, hair, sleeve, jacket };

    // Torso (Hoodie) + Schatten
    const torsoMesh = this.mesh(new THREE.BoxGeometry(0.46, 0.52, 0.26), hoodie);
    torsoMesh.position.set(0, 0.3, 0);
    this.torso.add(torsoMesh);
    const chestMesh = this.mesh(new THREE.BoxGeometry(0.36, 0.2, 0.03), hoodieDark);
    chestMesh.position.set(0, 0.36, 0.14);
    this.torso.add(chestMesh);
    const pocketMesh = this.mesh(new THREE.BoxGeometry(0.3, 0.14, 0.03), hoodieDark);
    pocketMesh.position.set(0, 0.12, 0.14);
    this.torso.add(pocketMesh);
    this.hips.add(this.torso);
    this.torso.position.set(0, 0.02, 0);

    // Hüfte
    const pelvisMesh = this.mesh(new THREE.BoxGeometry(0.4, 0.2, 0.24), pants);
    pelvisMesh.position.set(0, 0.02, 0);
    this.hips.add(pelvisMesh);

    // Kopf + Kapuze + Gesicht
    this.head.position.set(0, 0.62, 0);
    const neck = this.mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 8), skin);
    neck.position.set(0, -0.03, 0);
    this.head.add(neck);
    const skull = this.mesh(new THREE.BoxGeometry(0.24, 0.25, 0.24), skin);
    skull.position.set(0, 0.13, 0.01);
    this.head.add(skull);
    const capMesh = this.mesh(new THREE.BoxGeometry(0.27, 0.09, 0.27), cap);
    capMesh.position.set(0, 0.27, 0);
    this.head.add(capMesh);
    this.capMesh = capMesh;
    const brim = this.mesh(new THREE.BoxGeometry(0.25, 0.03, 0.16), cap);
    brim.position.set(0, 0.235, 0.19);
    this.head.add(brim);
    this.brimMesh = brim;
    const backHair = this.mesh(new THREE.BoxGeometry(0.25, 0.16, 0.08), hair);
    backHair.position.set(0, 0.12, -0.11);
    this.head.add(backHair);
    this.hairBack = backHair;
    const hairTop = this.mesh(new THREE.BoxGeometry(0.255, 0.075, 0.255), hair);
    hairTop.position.set(0, 0.268, 0);
    this.head.add(hairTop);
    this.hairTop = hairTop;
    const hairLong = this.mesh(new THREE.BoxGeometry(0.235, 0.34, 0.09), hair);
    hairLong.position.set(0, -0.01, -0.125);
    this.head.add(hairLong);
    this.hairLong = hairLong;
    const hairBun = this.mesh(new THREE.SphereGeometry(0.075, 10, 8), hair);
    hairBun.position.set(0, 0.27, -0.16);
    this.head.add(hairBun);
    this.hairBun = hairBun;
    const hairMohawk = this.mesh(new THREE.BoxGeometry(0.07, 0.12, 0.28), hair);
    hairMohawk.position.set(0, 0.33, 0);
    this.head.add(hairMohawk);
    this.hairMohawk = hairMohawk;
    const hood = this.mesh(new THREE.BoxGeometry(0.42, 0.16, 0.16), hoodieDark);
    hood.position.set(0, -0.07, -0.12);
    this.head.add(hood);
    this.torso.add(this.head);

    // Jacke (v5.6): etwas größere Schale über dem Torso, nur mit angezogener Jacke sichtbar.
    const jacketShell = this.mesh(new THREE.BoxGeometry(0.51, 0.56, 0.31), jacket);
    jacketShell.position.set(0, 0.3, 0);
    jacketShell.visible = false;
    this.torso.add(jacketShell);
    this.jacketShell = jacketShell;

    // Arme (Schulter → Oberarm → Ellbogen → Unterarm → Hand)
    this.buildArm(this.armL, this.forearmL, -0.29, 0.48, sleeve, skin);
    this.buildArm(this.armR, this.forearmR, 0.29, 0.48, sleeve, skin);
    this.torso.add(this.armL);
    this.torso.add(this.armR);

    // Waffe in der rechten Hand
    this.forearmR.add(this.weaponMount);
    this.weaponMount.position.set(0, -0.3, 0.04);
    this.weaponMount.visible = false;
    this.weaponModels = {
      pistol: this.buildPistol(gunMetal, gunGrip),
      smg: this.buildSmg(gunMetal, gunGrip, gunAccent),
      shotgun: this.buildShotgun(gunMetal, gunGrip, gunAccent),
      knife: this.buildKnife(bladeMat, gunGrip),
      bat: this.buildBat(woodMat, gunGrip),
      revolver: this.buildRevolver(gunMetal, gunGrip),
      rifle: this.buildRifle(gunMetal, gunGrip, gunAccent),
      sniper: this.buildSniper(gunMetal, gunGrip, gunAccent),
      molotov: this.buildMolotov(glassMat, gunAccent),
      grenade: this.buildGrenade(gunMetal),
      flashbang: this.buildFlashbang(flashMat),
      smoke: this.buildSmokeCan(smokeMat),
      pdw: this.buildPdw(gunMetal, gunGrip, gunAccent),
      carbine: this.buildCarbine(gunMetal, gunGrip, gunAccent),
      magnum: this.buildMagnum(gunMetal, gunGrip),
      mp: this.buildMp(gunMetal, gunGrip, gunAccent),
      doublebarrel: this.buildDoubleBarrel(gunMetal, gunGrip),
      marksman: this.buildMarksman(gunMetal, gunGrip, gunAccent),
    };
    for (const key of Object.keys(this.weaponModels) as Array<Exclude<WeaponId, 'fists'>>) {
      const model = this.weaponModels[key];
      model.visible = false;
      this.weaponMount.add(model);
    }
    this.muzzlePoint.position.set(0, 0.06, 0.5);
    this.weaponMount.add(this.muzzlePoint);

    // Beine (Hüfte → Oberschenkel → Knie → Unterschenkel → Fuß)
    this.buildLeg(this.legL, this.shinL, -0.12, 0, pants, shoe, sole);
    this.buildLeg(this.legR, this.shinR, 0.12, 0, pants, shoe, sole);
    this.hips.add(this.legL);
    this.hips.add(this.legR);
  }

  private material(color: number, roughness: number, metalness = 0): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    this.materials.push(mat);
    return mat;
  }

  /** Setzt ein Outfit (Hoodie/Jacke, Hose, Kappe) – sichtbar in Außen- und Innenansicht. */
  setOutfit(outfit: OutfitDef): void {
    this.currentOutfit = outfit;
    this.outfitMats.top.color.setHex(outfit.top);
    this.outfitMats.topDark.color.setHex(outfit.topDark);
    this.outfitMats.pants.color.setHex(outfit.pants);
    this.outfitMats.cap.color.setHex(outfit.cap);
  }

  /** Aktuell getragenes Outfit. */
  get outfit(): OutfitDef {
    return this.currentOutfit;
  }

  /**
   * Setzt den vollständigen Look aus dem Kleiderschrank (v5.6): Oberteil, Hose, Schuhe,
   * Jacke, Hut und Frisur. Wird auch in der Dreh-Vorschau verwendet.
   */
  setLook(look: ResolvedLook): void {
    this.outfitMats.top.color.setHex(look.top);
    this.outfitMats.topDark.color.setHex(look.topDark);
    this.outfitMats.pants.color.setHex(look.pants);
    this.outfitMats.shoes.color.setHex(look.shoes);
    this.outfitMats.sole.color.setHex(look.sole);
    this.outfitMats.hair.color.setHex(look.hairColor);
    this.outfitMats.sleeve.color.setHex(look.jacket ?? look.top);
    this.outfitMats.jacket.color.setHex(look.jacket ?? look.top);
    this.outfitMats.cap.color.setHex(look.hat ?? look.top);

    // Jacke: Schale und Ärmel in Jackenfarbe, sonst Oberteilfarbe.
    this.jacketShell.visible = look.jacket !== null;

    // Hut: Kappe, Wollmütze, Bucket-Hut oder keiner.
    const hatStyle = look.hatStyle;
    this.capMesh.visible = hatStyle !== null;
    this.brimMesh.visible = hatStyle !== null;
    if (hatStyle === 'beanie') {
      this.capMesh.scale.set(0.98, 1.55, 0.98);
      this.capMesh.position.set(0, 0.3, 0);
      this.brimMesh.scale.set(0.82, 1, 0.55);
      this.brimMesh.position.set(0, 0.225, 0.09);
    } else if (hatStyle === 'bucket') {
      this.capMesh.scale.set(1.04, 1.15, 1.04);
      this.capMesh.position.set(0, 0.275, 0);
      this.brimMesh.scale.set(1.22, 0.9, 1.35);
      this.brimMesh.position.set(0, 0.225, 0.02);
    } else {
      this.capMesh.scale.set(1, 1, 1);
      this.capMesh.position.set(0, 0.27, 0);
      this.brimMesh.scale.set(1, 1, 1);
      this.brimMesh.position.set(0, 0.235, 0.19);
    }

    // Frisur: kurze, seitliche, Dutt-, lange, Irokesen- oder Glatze-Form.
    const style = look.hairStyle;
    this.hairBack.visible = style !== 'bald' && style !== 'mohawk' && style !== 'bun';
    this.hairBack.scale.set(1, style === 'long' ? 1.6 : 1, 1);
    this.hairBack.position.set(0, style === 'long' ? 0.07 : 0.12, -0.11);
    this.hairTop.visible = style !== 'bald' && style !== 'mohawk';
    this.hairTop.scale.set(1, style === 'side' ? 1.5 : 1, 1);
    this.hairTop.position.set(0, style === 'side' ? 0.29 : 0.268, style === 'side' ? 0.03 : 0);
    this.hairLong.visible = style === 'long';
    this.hairBun.visible = style === 'bun';
    this.hairMohawk.visible = style === 'mohawk';
  }

  private mesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    this.geometries.push(geometry);
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private buildArm(
    shoulder: THREE.Group,
    forearm: THREE.Group,
    x: number,
    y: number,
    cloth: THREE.Material,
    skin: THREE.Material,
  ): void {
    shoulder.position.set(x, y, 0);
    const upper = this.mesh(new THREE.BoxGeometry(0.13, 0.32, 0.14), cloth);
    upper.position.set(0, -0.15, 0);
    shoulder.add(upper);
    forearm.position.set(0, -0.3, 0);
    const lower = this.mesh(new THREE.BoxGeometry(0.115, 0.3, 0.12), cloth);
    lower.position.set(0, -0.13, 0);
    forearm.add(lower);
    const hand = this.mesh(new THREE.BoxGeometry(0.105, 0.12, 0.11), skin);
    hand.position.set(0, -0.31, 0);
    forearm.add(hand);
    shoulder.add(forearm);
  }

  private buildLeg(
    leg: THREE.Group,
    shin: THREE.Group,
    x: number,
    y: number,
    cloth: THREE.Material,
    shoe: THREE.Material,
    sole: THREE.Material,
  ): void {
    leg.position.set(x, y, 0);
    const thigh = this.mesh(new THREE.BoxGeometry(0.17, 0.46, 0.19), cloth);
    thigh.position.set(0, -0.22, 0);
    leg.add(thigh);
    shin.position.set(0, -0.44, 0);
    const calf = this.mesh(new THREE.BoxGeometry(0.145, 0.44, 0.16), cloth);
    calf.position.set(0, -0.2, 0);
    shin.add(calf);
    const foot = this.mesh(new THREE.BoxGeometry(0.16, 0.1, 0.3), shoe);
    foot.position.set(0, -0.43, 0.06);
    shin.add(foot);
    const soleMesh = this.mesh(new THREE.BoxGeometry(0.17, 0.035, 0.32), sole);
    soleMesh.position.set(0, -0.495, 0.06);
    shin.add(soleMesh);
    leg.add(shin);
  }

  private buildPistol(metal: THREE.Material, grip: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponPistol';
    const slide = this.mesh(new THREE.BoxGeometry(0.07, 0.09, 0.28), metal);
    slide.position.set(0, 0.06, 0.16);
    group.add(slide);
    const handle = this.mesh(new THREE.BoxGeometry(0.06, 0.16, 0.09), grip);
    handle.position.set(0, -0.04, 0.04);
    handle.rotation.x = -0.18;
    group.add(handle);
    return group;
  }

  private buildSmg(metal: THREE.Material, grip: THREE.Material, accent: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponSmg';
    const body = this.mesh(new THREE.BoxGeometry(0.09, 0.13, 0.5), metal);
    body.position.set(0, 0.05, 0.18);
    group.add(body);
    const barrel = this.mesh(new THREE.BoxGeometry(0.05, 0.05, 0.24), metal);
    barrel.position.set(0, 0.06, 0.52);
    group.add(barrel);
    const mag = this.mesh(new THREE.BoxGeometry(0.055, 0.22, 0.08), accent);
    mag.position.set(0, -0.1, 0.1);
    mag.rotation.x = 0.12;
    group.add(mag);
    const gripMesh = this.mesh(new THREE.BoxGeometry(0.06, 0.15, 0.08), grip);
    gripMesh.position.set(0, -0.07, -0.02);
    group.add(gripMesh);
    const stock = this.mesh(new THREE.BoxGeometry(0.05, 0.09, 0.2), metal);
    stock.position.set(0, 0.04, -0.16);
    group.add(stock);
    return group;
  }

  private buildShotgun(metal: THREE.Material, grip: THREE.Material, accent: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponShotgun';
    const barrel = this.mesh(new THREE.BoxGeometry(0.075, 0.075, 0.72), metal);
    barrel.position.set(0, 0.07, 0.4);
    group.add(barrel);
    const tube = this.mesh(new THREE.BoxGeometry(0.06, 0.06, 0.56), metal);
    tube.position.set(0, 0.0, 0.34);
    group.add(tube);
    const pump = this.mesh(new THREE.BoxGeometry(0.095, 0.1, 0.2), accent);
    pump.position.set(0, 0.0, 0.36);
    group.add(pump);
    const stock = this.mesh(new THREE.BoxGeometry(0.085, 0.13, 0.3), grip);
    stock.position.set(0, 0.02, -0.12);
    group.add(stock);
    return group;
  }

  private buildKnife(blade: THREE.Material, grip: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponKnife';
    const bladeMesh = this.mesh(new THREE.BoxGeometry(0.022, 0.06, 0.3), blade);
    bladeMesh.position.set(0, 0.07, 0.24);
    group.add(bladeMesh);
    const guard = this.mesh(new THREE.BoxGeometry(0.09, 0.03, 0.04), grip);
    guard.position.set(0, 0.07, 0.08);
    group.add(guard);
    const handle = this.mesh(new THREE.BoxGeometry(0.05, 0.07, 0.16), grip);
    handle.position.set(0, 0.05, 0);
    group.add(handle);
    return group;
  }

  private buildBat(wood: THREE.Material, grip: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponBat';
    const barrel = this.mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.72, 8), wood);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.07, 0.34);
    group.add(barrel);
    const handle = this.mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8), grip);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0.07, -0.1);
    group.add(handle);
    return group;
  }

  private buildRevolver(metal: THREE.Material, grip: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponRevolver';
    const barrel = this.mesh(new THREE.BoxGeometry(0.05, 0.06, 0.34), metal);
    barrel.position.set(0, 0.07, 0.2);
    group.add(barrel);
    const drum = this.mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.11, 8), metal);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0, 0.05, 0.08);
    group.add(drum);
    const handle = this.mesh(new THREE.BoxGeometry(0.055, 0.17, 0.09), grip);
    handle.position.set(0, -0.05, -0.01);
    handle.rotation.x = -0.22;
    group.add(handle);
    return group;
  }

  private buildRifle(metal: THREE.Material, grip: THREE.Material, accent: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponRifle';
    const body = this.mesh(new THREE.BoxGeometry(0.085, 0.13, 0.56), metal);
    body.position.set(0, 0.05, 0.2);
    group.add(body);
    const barrel = this.mesh(new THREE.BoxGeometry(0.045, 0.045, 0.34), metal);
    barrel.position.set(0, 0.07, 0.62);
    group.add(barrel);
    const mag = this.mesh(new THREE.BoxGeometry(0.05, 0.22, 0.09), accent);
    mag.position.set(0, -0.11, 0.18);
    mag.rotation.x = 0.2;
    group.add(mag);
    const stock = this.mesh(new THREE.BoxGeometry(0.06, 0.12, 0.26), grip);
    stock.position.set(0, 0.03, -0.18);
    group.add(stock);
    return group;
  }

  private buildSniper(metal: THREE.Material, grip: THREE.Material, accent: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponSniper';
    const body = this.mesh(new THREE.BoxGeometry(0.08, 0.12, 0.6), metal);
    body.position.set(0, 0.05, 0.2);
    group.add(body);
    const barrel = this.mesh(new THREE.BoxGeometry(0.04, 0.04, 0.72), metal);
    barrel.position.set(0, 0.07, 0.82);
    group.add(barrel);
    const scope = this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 10), accent);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.19, 0.22);
    group.add(scope);
    const stock = this.mesh(new THREE.BoxGeometry(0.06, 0.14, 0.3), grip);
    stock.position.set(0, 0.0, -0.22);
    group.add(stock);
    return group;
  }

  private buildMolotov(glass: THREE.Material, cloth: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponMolotov';
    const bottle = this.mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.26, 9), glass);
    bottle.position.set(0, 0.07, 0.12);
    group.add(bottle);
    const rag = this.mesh(new THREE.BoxGeometry(0.05, 0.11, 0.05), cloth);
    rag.position.set(0, 0.25, 0.12);
    group.add(rag);
    return group;
  }

  private buildGrenade(metal: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponGrenade';
    const body = this.mesh(new THREE.SphereGeometry(0.085, 10, 8), metal);
    body.position.set(0, 0.08, 0.1);
    group.add(body);
    const cap = this.mesh(new THREE.BoxGeometry(0.05, 0.07, 0.05), metal);
    cap.position.set(0, 0.18, 0.1);
    group.add(cap);
    return group;
  }

  private buildSmokeCan(mat: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    const can = this.mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.21, 10), mat);
    group.add(can);
    const band = this.mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.035, 10), mat);
    band.position.y = 0.04;
    group.add(band);
    return group;
  }

  private buildPdw(metal: THREE.Material, grip: THREE.Material, accent: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    const body = this.mesh(new THREE.BoxGeometry(0.07, 0.1, 0.36), metal);
    body.position.set(0, 0.02, 0.08);
    group.add(body);
    const barrel = this.mesh(new THREE.BoxGeometry(0.035, 0.035, 0.14), accent);
    barrel.position.set(0, 0.04, 0.31);
    group.add(barrel);
    const handle = this.mesh(new THREE.BoxGeometry(0.055, 0.17, 0.06), grip);
    handle.position.set(0, -0.1, -0.02);
    handle.rotation.x = -0.18;
    group.add(handle);
    const mag = this.mesh(new THREE.BoxGeometry(0.045, 0.2, 0.055), accent);
    mag.position.set(0, -0.13, 0.12);
    group.add(mag);
    const stock = this.mesh(new THREE.BoxGeometry(0.04, 0.05, 0.12), grip);
    stock.position.set(0, 0.01, -0.12);
    group.add(stock);
    return group;
  }

  private buildCarbine(metal: THREE.Material, grip: THREE.Material, accent: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    const body = this.mesh(new THREE.BoxGeometry(0.06, 0.085, 0.5), metal);
    body.position.set(0, 0.02, 0.1);
    group.add(body);
    const barrel = this.mesh(new THREE.BoxGeometry(0.03, 0.03, 0.26), accent);
    barrel.position.set(0, 0.035, 0.46);
    group.add(barrel);
    const scope = this.mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 8), accent);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.1, 0.12);
    group.add(scope);
    const handle = this.mesh(new THREE.BoxGeometry(0.055, 0.16, 0.06), grip);
    handle.position.set(0, -0.09, -0.04);
    handle.rotation.x = -0.2;
    group.add(handle);
    const mag = this.mesh(new THREE.BoxGeometry(0.045, 0.15, 0.06), metal);
    mag.position.set(0, -0.09, 0.12);
    group.add(mag);
    const stock = this.mesh(new THREE.BoxGeometry(0.045, 0.1, 0.2), grip);
    stock.position.set(0, -0.01, -0.24);
    group.add(stock);
    return group;
  }

  private buildMagnum(metal: THREE.Material, grip: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponMagnum';
    const slide = this.mesh(new THREE.BoxGeometry(0.06, 0.085, 0.32), metal);
    slide.position.set(0, 0.055, 0.16);
    group.add(slide);
    const sight = this.mesh(new THREE.BoxGeometry(0.018, 0.028, 0.03), metal);
    sight.position.set(0, 0.11, 0.29);
    group.add(sight);
    const handle = this.mesh(new THREE.BoxGeometry(0.06, 0.18, 0.1), grip);
    handle.position.set(0, -0.06, -0.02);
    handle.rotation.x = -0.24;
    group.add(handle);
    return group;
  }

  private buildMp(metal: THREE.Material, grip: THREE.Material, accent: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponMp';
    const body = this.mesh(new THREE.BoxGeometry(0.075, 0.1, 0.42), metal);
    body.position.set(0, 0.03, 0.12);
    group.add(body);
    const barrel = this.mesh(new THREE.BoxGeometry(0.03, 0.03, 0.16), accent);
    barrel.position.set(0, 0.05, 0.4);
    group.add(barrel);
    const handle = this.mesh(new THREE.BoxGeometry(0.055, 0.17, 0.06), grip);
    handle.position.set(0, -0.1, 0);
    handle.rotation.x = -0.18;
    group.add(handle);
    const mag = this.mesh(new THREE.BoxGeometry(0.045, 0.24, 0.06), metal);
    mag.position.set(0, -0.13, 0.12);
    mag.rotation.x = 0.08;
    group.add(mag);
    const stock = this.mesh(new THREE.BoxGeometry(0.045, 0.1, 0.24), grip);
    stock.position.set(0, 0.0, -0.2);
    group.add(stock);
    return group;
  }

  private buildDoubleBarrel(metal: THREE.Material, grip: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponDoubleBarrel';
    const barrelA = this.mesh(new THREE.BoxGeometry(0.05, 0.06, 0.6), metal);
    barrelA.position.set(-0.03, 0.07, 0.34);
    group.add(barrelA);
    const barrelB = this.mesh(new THREE.BoxGeometry(0.05, 0.06, 0.6), metal);
    barrelB.position.set(0.03, 0.07, 0.34);
    group.add(barrelB);
    const stock = this.mesh(new THREE.BoxGeometry(0.085, 0.12, 0.32), grip);
    stock.position.set(0, 0.0, -0.14);
    stock.rotation.x = 0.14;
    group.add(stock);
    return group;
  }

  private buildMarksman(metal: THREE.Material, grip: THREE.Material, accent: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponMarksman';
    const body = this.mesh(new THREE.BoxGeometry(0.08, 0.11, 0.66), metal);
    body.position.set(0, 0.05, 0.22);
    group.add(body);
    const barrel = this.mesh(new THREE.BoxGeometry(0.04, 0.04, 0.6), metal);
    barrel.position.set(0, 0.07, 0.82);
    group.add(barrel);
    const scope = this.mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.28, 9), accent);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.17, 0.24);
    group.add(scope);
    const mag = this.mesh(new THREE.BoxGeometry(0.05, 0.16, 0.08), accent);
    mag.position.set(0, -0.08, 0.22);
    group.add(mag);
    const stock = this.mesh(new THREE.BoxGeometry(0.06, 0.14, 0.34), grip);
    stock.position.set(0, 0.0, -0.26);
    group.add(stock);
    return group;
  }

  private buildFlashbang(metal: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.name = 'WeaponFlashbang';
    const can = this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 9), metal);
    can.position.set(0, 0.07, 0.1);
    can.rotation.x = Math.PI / 2.4;
    group.add(can);
    return group;
  }

  getMuzzleWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    return this.muzzlePoint.getWorldPosition(out);
  }

  /** Kurzer Rückstoß-Impuls für die Arme (bei jedem Schuss). */
  kickFire(amount = 1): void {
    this.fireKick = Math.min(1.4, this.fireKick + amount);
  }

  /** Kurzes Zusammenzucken bei erhaltenem Schaden. */
  flinch(amount = 1): void {
    this.hitFlinch = Math.min(1.5, this.hitFlinch + amount);
  }

  update(dt: number, state: RigAnimState): void {
    const step = Math.min(Math.max(dt, 0), 0.05);
    this.phase += step * (state.sprinting ? 11.5 : 8.2) * Math.min(1.6, state.speed / 4.2);
    this.breathe += step * 1.8;
    this.fireKick = Math.max(0, this.fireKick - step * 7.5);
    this.hitFlinch = Math.max(0, this.hitFlinch - step * 5.5);
    this.crouchBlend += ((state.crouching ? 1 : 0) - this.crouchBlend) * Math.min(1, step * 12);
    this.aimBlend += ((state.aiming ? 1 : 0) - this.aimBlend) * Math.min(1, step * 12);
    this.sprintBlend += ((state.sprinting ? 1 : 0) - this.sprintBlend) * Math.min(1, step * 10);
    this.reloadBlend += ((state.reloading ? 1 : 0) - this.reloadBlend) * Math.min(1, step * 11);
    this.vaultBlend += ((state.vaulting ? 1 : 0) - this.vaultBlend) * Math.min(1, step * 16);
    this.deadBlend += ((state.dead ? 1 : 0) - this.deadBlend) * Math.min(1, step * 5);
    const cover = state.inCover ? 1 : 0;
    this.coverBlend += (cover - this.coverBlend) * Math.min(1, step * 12);
    const leanTarget = state.inCover ? Math.max(-1, Math.min(1, state.coverLean ?? 0)) : 0;
    this.coverLeanBlend += (leanTarget - this.coverLeanBlend) * Math.min(1, step * 12);
    this.blindBlend += ((state.blindFire ? 1 : 0) - this.blindBlend) * Math.min(1, step * 14);
    this.swimBlend += ((state.swimming ? 1 : 0) - this.swimBlend) * Math.min(1, step * 8);

    const moveAmount = state.grounded ? Math.min(1, state.speed / 4.2) : 0;
    const swing = Math.sin(this.phase) * moveAmount;
    const swingOpp = Math.sin(this.phase + Math.PI) * moveAmount;
    const vault = this.vaultBlend;
    const vaultWave = Math.sin(Math.min(1, Math.max(0, state.vaultProgress ?? 0)) * Math.PI);
    // Beim Klettern geht der Körper in die Hocke und neigt sich über das Hindernis.
    const crouch = Math.max(this.crouchBlend, vault * (0.55 + 0.35 * vaultWave));
    const aim = this.aimBlend;
    const sprint = this.sprintBlend;
    const breath = Math.sin(this.breathe) * 0.012;

    // Körperhaltung: Ducken senkt die Hüfte, Sturz kippt den Körper nach vorn.
    // Deckung: seitliches Anlehnen (Rig sichtbar schraeg), Schwimmen: flache Haltung.
    const lean = this.coverLeanBlend * this.coverBlend;
    this.body.position.y = -0.42 * crouch - 0.02 * Math.abs(swing) * (1 - crouch) - 0.1 * this.swimBlend;
    this.body.rotation.x =
      0.045 * sprint -
      0.16 * crouch +
      0.06 * aim +
      1.42 * this.deadBlend +
      0.22 * this.blindBlend * this.coverBlend +
      0.95 * this.swimBlend +
      0.42 * vault;
    this.body.rotation.z =
      Math.sin(this.phase * 0.5) * 0.025 * moveAmount +
      Math.sin(this.breathe * 0.9) * 0.01 +
      lean * 0.34;
    this.body.position.x = -lean * 0.2;
    this.body.position.z = 0.18 * this.deadBlend;

    // Hüfte/Rumpf
    this.hips.rotation.y = swing * 0.12 * (1 - aim * 0.7);
    this.torso.rotation.x = breath + 0.12 * aim * (state.crouching ? 0.5 : 1);
    this.torso.rotation.y =
      -swing * 0.16 * (1 - aim * 0.8) +
      (1 - aim) * (state.grounded ? 0 : 0.1) -
      lean * 0.3;
    this.torso.rotation.z = -this.hitFlinch * 0.22 * Math.sin(this.breathe * 12) - this.hitFlinch * 0.12;

    // Kopf folgt der Blickhöhe
    this.head.rotation.x = THREE.MathUtils.clamp(state.lookPitch * 0.55, -0.5, 0.5) * (1 - this.deadBlend);
    this.head.rotation.y = -this.torso.rotation.y * 0.7;

    // Beine
    const legAmp = (state.sprinting ? 0.95 : 0.66) * moveAmount;
    let legLX = swing * legAmp;
    let legRX = swingOpp * legAmp;
    let shinLX = Math.max(0, -swing) * legAmp * 0.9;
    let shinRX = Math.max(0, swing) * legAmp * 0.9;
    if (!state.grounded) {
      const rising = state.vy > 0;
      legLX = rising ? -0.55 : 0.3;
      legRX = rising ? 0.35 : -0.25;
      shinLX = rising ? 0.9 : 0.5;
      shinRX = rising ? 0.5 : 0.95;
    }
    // Ducken beugt die Knie.
    legLX += -0.95 * crouch;
    legRX += -0.95 * crouch;
    shinLX += 1.75 * crouch;
    shinRX += 1.75 * crouch;
    if (this.deadBlend > 0.01) {
      legLX = THREE.MathUtils.lerp(legLX, -0.2, this.deadBlend);
      legRX = THREE.MathUtils.lerp(legRX, 0.15, this.deadBlend);
    }
    this.legL.rotation.x = legLX;
    this.legR.rotation.x = legRX;
    this.shinL.rotation.x = shinLX;
    this.shinR.rotation.x = shinRX;
    this.legL.rotation.z = 0.04;
    this.legR.rotation.z = -0.04;

    // Arme: Laufen schwingt, Zielen hebt beide Arme nach vorn, Faust bleibt unten.
    const hasGun = state.heldWeapon !== 'fists';
    const armAmp = (state.sprinting ? 0.8 : 0.55) * moveAmount;
    const idleArm = -0.06 + breath;
    let armRX = -swing * armAmp * (1 - aim * 0.9) + idleArm;
    let armLX = -swingOpp * armAmp * (1 - aim * 0.9) + idleArm;
    let foreRX = -0.18 - Math.max(0, swing) * 0.35 * moveAmount * (1 - aim);
    let foreLX = -0.18 - Math.max(0, -swing) * 0.35 * moveAmount * (1 - aim);

    const reload = this.reloadBlend;
    const reloadWave = Math.sin(Math.min(1, Math.max(0, state.reloadProgress ?? 0)) * Math.PI);
    if (hasGun) {
      const aimArmR = -1.38 - state.lookPitch * 0.85;
      const aimArmL = -1.22 - state.lookPitch * 0.8;
      // Schießen im Laufen hebt die Waffe ebenfalls in Anschlag (etwas schwächer als Zielen).
      const firePose = state.firing ? Math.min(1, this.fireKick * 1.8 + 0.35) * 0.65 : 0;
      const raise = Math.max(aim, firePose);
      armRX = THREE.MathUtils.lerp(armRX, aimArmR, raise);
      armLX = THREE.MathUtils.lerp(armLX, aimArmL, raise);
      foreRX = THREE.MathUtils.lerp(foreRX, -0.16, raise);
      foreLX = THREE.MathUtils.lerp(foreLX, -0.55, raise);
      // Beim Sprinten Waffe deutlich tiefer halten.
      armRX += 0.55 * sprint * (1 - raise);
      foreRX -= 0.55 * sprint * (1 - raise);
      // Nachladen: Waffe kippt nach unten, linke Hand fährt zum Magazin.
      armRX += 0.42 * reload;
      foreRX -= 0.35 * reload;
      armLX = THREE.MathUtils.lerp(armLX, -0.95, reload * 0.8);
      foreLX = THREE.MathUtils.lerp(foreLX, -1.05 - reloadWave * 0.25, reload * 0.8);
    } else {
      // Faustschlag: rechter Arm fährt kurz nach vorn.
      armRX = THREE.MathUtils.lerp(armRX, -1.5, this.fireKick * 0.9);
      foreRX = THREE.MathUtils.lerp(foreRX, -0.1, this.fireKick);
    }
    // Blind aus der Deckung: Waffe bleibt tiefer und wird seitlich ueber die Deckung gehalten.
    const blind = this.blindBlend * this.coverBlend;
    armRX = THREE.MathUtils.lerp(armRX, -0.92 - state.lookPitch * 0.25, blind * 0.75);
    foreRX = THREE.MathUtils.lerp(foreRX, -0.22, blind * 0.75);
    this.armR.rotation.z = -0.08 - (hasGun ? aim * 0.28 : 0) - blind * 0.22;
    // Rückstoß kickt den rechten Arm nach oben.
    armRX += this.fireKick * 0.32 * (hasGun ? 1 : 0.4);
    foreRX += this.fireKick * 0.12;

    // Klettern: linke Hand setzt auf dem Hindernis auf, rechter Arm balanciert nach hinten.
    if (vault > 0.001) {
      armLX = THREE.MathUtils.lerp(armLX, -1.05 - 0.25 * vaultWave, vault);
      foreLX = THREE.MathUtils.lerp(foreLX, -0.25, vault);
      armRX = THREE.MathUtils.lerp(armRX, 0.55, vault);
      foreRX = THREE.MathUtils.lerp(foreRX, -0.35, vault);
    }

    // Treffer-Zucken
    armLX += this.hitFlinch * 0.25;
    armRX -= this.hitFlinch * 0.15;

    this.armL.rotation.x = armLX;
    this.armR.rotation.x = armRX;
    this.armL.rotation.z = 0.08 + aim * 0.22 + blind * 0.2 + vault * 0.28;
    if (blind <= 0.01) this.armR.rotation.z = -0.08 - (hasGun ? aim * 0.28 : 0) - vault * 0.12;
    this.armL.rotation.y = aim * 0.32;
    this.armR.rotation.y = -aim * 0.18;
    this.forearmL.rotation.x = foreLX;
    this.forearmR.rotation.x = foreRX;

    // Fallschirm: beide Arme hoch ueber den Kopf, Beine leicht angewinkelt.
    if (state.parachute) {
      this.armL.rotation.x = -2.55;
      this.armR.rotation.x = -2.55;
      this.armL.rotation.z = 0.42;
      this.armR.rotation.z = -0.42;
      this.armL.rotation.y = 0;
      this.armR.rotation.y = 0;
      this.forearmL.rotation.x = -0.12;
      this.forearmR.rotation.x = -0.12;
      this.legL.rotation.x = -0.32;
      this.legR.rotation.x = 0.22;
      this.shinL.rotation.x = 0.55;
      this.shinR.rotation.x = 0.45;
      this.body.rotation.x += 0.12;
    }

    // Ragdoll-artiges Taumeln und Aufstehen (ueberblendet die normale Haltung).
    const rag = THREE.MathUtils.clamp(state.ragdoll ?? 0, 0, 1);
    if (rag > 0.001) {
      const rt = state.ragdollTime ?? 0;
      const wob = Math.sin(rt * 9.1);
      const wob2 = Math.cos(rt * 7.3);
      this.body.rotation.x = THREE.MathUtils.lerp(this.body.rotation.x, 0.4 + wob * 0.8, rag);
      this.body.rotation.z = THREE.MathUtils.lerp(this.body.rotation.z, wob2 * 0.95, rag);
      this.body.position.y = THREE.MathUtils.lerp(this.body.position.y, -0.2, rag);
      this.torso.rotation.x = THREE.MathUtils.lerp(this.torso.rotation.x, wob * 0.4, rag);
      this.torso.rotation.z = THREE.MathUtils.lerp(this.torso.rotation.z, wob2 * 0.35, rag);
      this.head.rotation.x = THREE.MathUtils.lerp(this.head.rotation.x, Math.sin(rt * 11) * 0.45, rag);
      this.armL.rotation.x = THREE.MathUtils.lerp(this.armL.rotation.x, -0.4 + Math.sin(rt * 12) * 1.2, rag);
      this.armR.rotation.x = THREE.MathUtils.lerp(this.armR.rotation.x, -0.4 - Math.sin(rt * 10.5) * 1.15, rag);
      this.armL.rotation.z = THREE.MathUtils.lerp(this.armL.rotation.z, 0.85 + wob * 0.3, rag);
      this.armR.rotation.z = THREE.MathUtils.lerp(this.armR.rotation.z, -0.85 - wob2 * 0.3, rag);
      this.forearmL.rotation.x = THREE.MathUtils.lerp(this.forearmL.rotation.x, -0.5 + wob2 * 0.5, rag);
      this.forearmR.rotation.x = THREE.MathUtils.lerp(this.forearmR.rotation.x, -0.5 + wob * 0.5, rag);
      this.legL.rotation.x = THREE.MathUtils.lerp(this.legL.rotation.x, 0.25 + wob * 0.9, rag);
      this.legR.rotation.x = THREE.MathUtils.lerp(this.legR.rotation.x, 0.25 - wob * 0.9, rag);
      this.shinL.rotation.x = THREE.MathUtils.lerp(this.shinL.rotation.x, 0.35 + Math.max(0, wob2) * 0.8, rag);
      this.shinR.rotation.x = THREE.MathUtils.lerp(this.shinR.rotation.x, 0.35 + Math.max(0, -wob2) * 0.8, rag);
    }
    // Aufstehen: aus der geduckten Haltung wieder aufrichten.
    const getUp = THREE.MathUtils.clamp(state.getUp ?? 1, 0, 1);
    if (getUp < 1) {
      this.body.position.y -= 0.5 * (1 - getUp);
      this.body.rotation.x += 0.55 * (1 - getUp);
      this.legL.rotation.x -= 0.8 * (1 - getUp);
      this.legR.rotation.x -= 0.8 * (1 - getUp);
      this.shinL.rotation.x += 1.5 * (1 - getUp);
      this.shinR.rotation.x += 1.5 * (1 - getUp);
    }

    // Waffe neigt sich beim Sprinten und Nachladen sichtbar.
    this.weaponMount.rotation.x = 0.32 * sprint * (1 - aim) + 0.55 * reload;
    this.weaponMount.rotation.z = -0.18 * reload;

    // Wählbare Waffe sichtbar schalten und Tarnfarbe (nur Optik) färben.
    const camo = state.camoWeapons?.includes(state.heldWeapon) === true;
    if (state.heldWeapon !== this.lastHeldWeapon || camo !== this.lastCamo) {
      this.lastHeldWeapon = state.heldWeapon;
      this.lastCamo = camo;
      for (const key of Object.keys(this.weaponModels) as Array<Exclude<WeaponId, 'fists'>>) {
        this.weaponModels[key].visible = state.heldWeapon === key;
      }
      this.weaponMount.visible = state.heldWeapon !== 'fists';
      this.gunMetal.color.setHex(camo ? 0x3b4a35 : 0x2b3038);
      this.gunGrip.color.setHex(camo ? 0x2a3324 : 0x30251d);
      this.gunAccent.color.setHex(camo ? 0x6f7d3a : 0xb64a3a);
    }
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.root.removeFromParent();
  }
}
