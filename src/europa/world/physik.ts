// Physik für die 3D-Laufwelt von "Europa-Krone": Rapier-Charakter-Controller.
// Stufen bis 0,30 m, Hänge bis 45 Grad, Kapsel für die Figur, feste Klötze für Plattformen,
// Häuser und Berge. Läuft auch ohne Browser (Node-Tests).
import RAPIER from '@dimforge/rapier3d-compat';
import {
  ABBREMSUNG,
  BESCHLEUNIGUNG,
  DREH_TEMPO,
  FIGUR_HOEHE,
  FIGUR_RADIUS,
  HAENGE_GRAD,
  KAPSEL_HALBHOEHE,
  LAUF_TEMPO,
  SCHWERKRAFT,
  STUFEN_HOEHE,
  beschleunigeGeschwindigkeit,
  sprungGeschwindigkeit,
  type Geschwindigkeit,
} from './bewegung';
import {PLATTFORM_HOEHE} from './plattformen';

let rapierBereit: Promise<void> | null = null;

/** Lädt die Rapier-Rechenfläche einmalig (WASM). */
export function ladeRapier(): Promise<void> {
  if (!rapierBereit) rapierBereit = RAPIER.init().then(() => undefined);
  return rapierBereit;
}

/** Senkrechter Zylinder als Hindernis (Häuser, Türme, Berge). */
export interface PhysikHindernis {
  x: number;
  z: number;
  r: number;
  h: number;
}

export interface PhysikOptionen {
  /** Feste Hindernisse (Häuser, Türme, Berge). */
  hindernisse?: readonly PhysikHindernis[];
  /** Darf die Figur an dieser Stelle stehen? (z. B. nur auf Land, nicht im Wasser.) */
  istErlaubt?: (x: number, z: number) => boolean;
  /** Startpunkt der Füße. */
  start: {x: number; y: number; z: number};
  /** Zusätzliche feste Körper für Tests (z. B. Stufen, Rampen). */
  zusaetzlicheKollider?: (welt: RAPIER.World) => void;
}

export interface PhysikSchritt {
  /** Neue Fußposition. */
  x: number;
  y: number;
  z: number;
  /** Waagerechte Geschwindigkeit (m/s). */
  vx: number;
  vz: number;
  /** Steht die Figur auf dem Boden? */
  amBoden: boolean;
  /** Zurückgelegte Strecke seit dem letzten Schritt (m). */
  strecke: number;
}

/**
 * Charakter-Physik mit Rapier: eine Kapsel läuft über die Plattformen, steigt Stufen bis 0,30 m
 * hoch, bleibt an Hängen bis 45 Grad hängen und fällt sonst im Wasser (y < -12) auf den Start zurück.
 */
export class CharakterPhysik {
  private readonly welt: RAPIER.World;
  private readonly koerper: RAPIER.RigidBody;
  private readonly kollider: RAPIER.Collider;
  private readonly steuerung: RAPIER.KinematicCharacterController;
  private readonly istErlaubt: (x: number, z: number) => boolean;
  private hindernisKoerper: RAPIER.RigidBody[] = [];
  private readonly start: {x: number; y: number; z: number};
  private fuss: {x: number; y: number; z: number};
  private geschwindigkeit: Geschwindigkeit = {x: 0, z: 0};
  private vy = 0;
  private stehend = true;
  private blickYaw = 0;

  constructor(opt: PhysikOptionen) {
    this.welt = new RAPIER.World({x: 0, y: -SCHWERKRAFT, z: 0});
    this.istErlaubt = opt.istErlaubt ?? (() => true);
    this.start = {...opt.start};
    this.fuss = {...opt.start};

    // Begehbare Fläche: dicke, feste Klötze (Oberseite bei Y = 0, mindestens 1 m hoch) als
    // vier großen Klötzen (je 540 x 500 m) über die ganze Karte. Die Landmaske (istErlaubt)
    // hält die Figur auf dem Land, so gibt es keine Dreieckskanten, an denen sie hängen bleibt.
    // (Ein einzelner riesiger Klotz verliert bei Rapier an Genauigkeit, winzige Kacheln haben
    // zu viele Fugen.)
    const dicke = Math.max(1, PLATTFORM_HOEHE);
    const boden = this.welt.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const halbX = 270;
    const halbZ = 250;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.welt.createCollider(
          RAPIER.ColliderDesc.cuboid(halbX, dicke / 2, halbZ)
            .setTranslation(sx * halbX, -dicke / 2, sz * halbZ)
            .setFriction(1),
          boden,
        );
      }
    }

    this.koerper = this.welt.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        this.fuss.x,
        this.fuss.y + this.mitteHoehe(),
        this.fuss.z,
      ),
    );
    this.kollider = this.welt.createCollider(
      RAPIER.ColliderDesc.capsule(KAPSEL_HALBHOEHE, FIGUR_RADIUS).setFriction(0),
      this.koerper,
    );

    // Charakter-Controller: Stufen bis 0,30 m, Hänge bis 45 Grad, Bodenkontakt halten.
    this.steuerung = this.welt.createCharacterController(0.02);
    this.steuerung.enableAutostep(STUFEN_HOEHE, FIGUR_RADIUS * 0.5, true);
    this.steuerung.enableSnapToGround(0.25);
    this.steuerung.setMaxSlopeClimbAngle((HAENGE_GRAD * Math.PI) / 180);
    this.steuerung.setMinSlopeSlideAngle((HAENGE_GRAD * Math.PI) / 180 - 0.02);
    this.steuerung.setApplyImpulsesToDynamicBodies(true);
    this.steuerung.setCharacterMass(80);
    this.steuerung.setSlideEnabled(true);

    if (opt.hindernisse && opt.hindernisse.length > 0) this.setzeHindernisse(opt.hindernisse);
    opt.zusaetzlicheKollider?.(this.welt);
    this.welt.step();
  }

  private mitteHoehe(): number {
    return KAPSEL_HALBHOEHE + FIGUR_RADIUS;
  }

  /** Ersetzt die festen Hindernisse (Häuser, Türme, Berge). */
  setzeHindernisse(hindernisse: readonly PhysikHindernis[]): void {
    for (const k of this.hindernisKoerper) this.welt.removeRigidBody(k);
    this.hindernisKoerper = [];
    for (const h of hindernisse) {
      if (!(h.r > 0.05) || !(h.h > 0.05)) continue;
      const halb = Math.min(20, h.h / 2);
      const k = this.welt.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(h.x, halb, h.z));
      this.welt.createCollider(RAPIER.ColliderDesc.cylinder(halb, h.r).setFriction(0.4), k);
      this.hindernisKoerper.push(k);
    }
  }

  /** Setzt die Figur an einen Punkt (Füße) und stoppt die Bewegung. */
  springeZu(x: number, y: number, z: number): void {
    this.fuss = {x, y, z};
    this.geschwindigkeit = {x: 0, z: 0};
    this.vy = 0;
    this.stehend = true;
    this.koerper.setTranslation({x, y: y + this.mitteHoehe(), z}, true);
    this.koerper.setNextKinematicTranslation({x, y: y + this.mitteHoehe(), z});
    this.welt.step();
  }

  /**
   * Ein Zeitschritt: Wunschrichtung (relativ zur Kamera, Länge 0 bis 1), Sprung ja/nein.
   * Anfahren in 0,18 s, Stopp in 0,35 s, Drehen mit 10 rad/s.
   */
  schritt(eingabe: {vor: number; rechts: number}, yaw: number, dt: number, springen: boolean): PhysikSchritt {
    const dtS = Math.min(0.05, Math.max(0, dt));
    let vor = Math.max(-1, Math.min(1, eingabe.vor));
    let rechts = Math.max(-1, Math.min(1, eingabe.rechts));
    const laenge = Math.hypot(vor, rechts);
    if (laenge > 1) {
      vor /= laenge;
      rechts /= laenge;
    }
    // Wunschgeschwindigkeit relativ zur Kamera.
    const vxZiel = (-Math.sin(yaw) * vor + Math.cos(yaw) * rechts) * LAUF_TEMPO;
    const vzZiel = (-Math.cos(yaw) * vor - Math.sin(yaw) * rechts) * LAUF_TEMPO;
    const luftFaktor = this.stehend ? 1 : 0.35;
    const neu = beschleunigeGeschwindigkeit(this.geschwindigkeit, {x: vxZiel, z: vzZiel}, dtS, luftFaktor);
    this.geschwindigkeit.x = neu.x;
    this.geschwindigkeit.z = neu.z;

    if (springen && this.stehend) {
      this.vy = sprungGeschwindigkeit();
      this.stehend = false;
    }
    this.vy -= SCHWERKRAFT * dtS;
    if (this.stehend && this.vy < 0) this.vy = -1;

    const vorX = this.fuss.x;
    const vorZ = this.fuss.z;
    const dx = neu.x * dtS;
    const dz = neu.z * dtS;
    const dy = this.vy * dtS;

    this.steuerung.computeColliderMovement(this.kollider, {x: dx, y: dy, z: dz});
    const m = this.steuerung.computedMovement();
    const amBoden = this.steuerung.computedGrounded();

    let nx = vorX + m.x;
    let nz = vorZ + m.z;
    const ny = this.fuss.y + m.y;
    // Nicht von der Fläche laufen (Küste = Wand): erst beide Achsen, dann nur x, dann nur z.
    if (!this.istErlaubt(nx, nz)) {
      if (this.istErlaubt(vorX + m.x, vorZ)) {
        nx = vorX + m.x;
        nz = vorZ;
        this.geschwindigkeit.z = 0;
      } else if (this.istErlaubt(vorX, vorZ + m.z)) {
        nx = vorX;
        nz = vorZ + m.z;
        this.geschwindigkeit.x = 0;
      } else {
        nx = vorX;
        nz = vorZ;
        this.geschwindigkeit.x = 0;
        this.geschwindigkeit.z = 0;
      }
    }
    if (amBoden && this.vy < 0) this.vy = 0;
    this.stehend = amBoden;

    // v9.0: Blickrichtung folgt der tatsächlich gelaufenen Strecke (auch wenn die Küste bremst).
    // So schaut die Figur immer dorthin, wohin sie sich bewegt – vorwärts wie rückwärts.
    const gelaufenX = nx - vorX;
    const gelaufenZ = nz - vorZ;
    if (Math.hypot(gelaufenX, gelaufenZ) > 0.0008) {
      this.blickYaw = Math.atan2(gelaufenX, gelaufenZ);
    }

    // Füße sauber auf den Boden setzen (der Controller lässt nach dem Landen einen kleinen Spalt).
    // Nur kleine Korrekturen: ein Autostep hebt die Figur an, das darf nicht zurückgezogen werden.
    let fussY = ny;
    if (amBoden) {
      const mitte = this.mitteHoehe();
      const oben = 0.14;
      const strahl = new RAPIER.Ray({x: nx, y: ny + mitte + oben, z: nz}, {x: 0, y: -1, z: 0});
      const treffer = this.welt.castRay(strahl, mitte + oben + 0.35, true, undefined, undefined, this.kollider);
      if (treffer) {
        const bodenY = ny + mitte + oben - treffer.timeOfImpact;
        const spalt = ny - bodenY;
        // Leicht im Boden (spalt < 0): hochziehen. Kleiner Spalt (bis 6 cm): herunterziehen. Sonst: Autostep heben lassen.
        if (spalt < 0 && -spalt < 0.2) fussY = bodenY;
        else if (spalt > 0 && spalt <= 0.06) fussY = bodenY;
      }
    }

    this.fuss = {x: nx, y: fussY, z: nz};
    this.koerper.setNextKinematicTranslation({x: nx, y: fussY + this.mitteHoehe(), z: nz});
    this.welt.step();

    // Sicherheitsnetz: unter dem Wasser wieder an den Start setzen.
    if (this.fuss.y < -12) this.springeZu(this.start.x, this.start.y, this.start.z);

    return {
      x: this.fuss.x,
      y: this.fuss.y,
      z: this.fuss.z,
      vx: this.geschwindigkeit.x,
      vz: this.geschwindigkeit.z,
      amBoden,
      strecke: Math.hypot(this.fuss.x - vorX, this.fuss.z - vorZ),
    };
  }

  /** Fußposition der Figur. */
  position(): {x: number; y: number; z: number} {
    return {...this.fuss};
  }

  /** Blickrichtung der Figur (Bogenmaß). */
  blick(): number {
    return this.blickYaw;
  }

  /** Waagerechte Geschwindigkeit (m/s). */
  tempo(): number {
    return Math.hypot(this.geschwindigkeit.x, this.geschwindigkeit.z);
  }

  /** Steht die Figur? */
  amBoden(): boolean {
    return this.stehend;
  }

  /** Gibt die Rapier-Welt frei. */
  entferne(): void {
    this.welt.free();
  }
}

/** Konstanten für Tests und Anzeige. */
export const PHYSIK = {
  LAUF_TEMPO,
  BESCHLEUNIGUNG,
  ABBREMSUNG,
  DREH_TEMPO,
  STUFEN_HOEHE,
  HAENGE_GRAD,
  FIGUR_HOEHE,
  FIGUR_RADIUS,
} as const;

