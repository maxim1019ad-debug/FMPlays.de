/**
 * GTA FM – Fahrzeug- und Kamera-Physik (Basis für Autos, Motorräder, Rennen & Sounds).
 *
 * Reine, deterministische 2D-Fahrzeugphysik in der X/Z-Ebene mit vertikaler
 * Gravitation und Bodenkontakt. Kein Three.js, kein DOM – dadurch im Spiel und
 * in Tests identisch nutzbar.
 *
 * Aufbau:
 *  - Längsdynamik: Motor, Bremsen, Rückwärtsgang, Luftwiderstand, Rollwiderstand
 *  - Querdynamik: gelenkte Vorderachse (Fahrradmodell), Reibung/Bodenhaftung,
 *    Handbremse für Drifts, seitlicher Schlupf
 *  - Gravitation & Bodenhaftung: Fahrzeug fällt, landet, fährt über Bordsteine
 *  - Kollisionen: zwei Kreis-Probes (vorne/hinten) gegen AABBs mit Impuls,
 *    Reibung und Drehmoment; Karten-Grenzen
 *  - Fester Zeitschritt (Substeps) für Stabilität bei schwankender Framerate
 */

export interface PhysicsCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export interface PhysicsBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PhysicsWorld {
  colliders: readonly PhysicsCollider[];
  bounds: PhysicsBounds;
  groundHeightAt: (x: number, z: number) => number;
}

export interface VehicleConfig {
  /** Fahrzeugmasse in kg (nur für spätere Kräfte-/Sound-Skalierung relevant). */
  mass: number;
  engineAcceleration: number;
  reverseAcceleration: number;
  brakeDeceleration: number;
  handbrakeDeceleration: number;
  maxForwardSpeed: number;
  maxReverseSpeed: number;
  dragCoefficient: number;
  rollingResistance: number;
  wheelbase: number;
  maxSteeringAngle: number;
  steeringRate: number;
  steeringReturnRate: number;
  /** Maximale Querbeschleunigung in m/s² (Grip-Limit der Reifen). */
  maxLateralAccel: number;
  /** Exponentielle Dämpfungsrate der Quergeschwindigkeit (1/s). */
  lateralGrip: number;
  handbrakeLateralGrip: number;
  yawResponse: number;
  restitution: number;
  collisionFriction: number;
  gravity: number;
  maxStepHeight: number;
  collisionRadius: number;
  /** Probes entlang der Fahrzeuglängsachse (Meter, vorne positiv). */
  collisionOffsets: [number, number];
  yawInertia: number;
  fixedStep: number;
  /** Leistungsabfall zum Top-Speed (0..1). Standard 0.4; Elektroautos ziehen fast flach durch. */
  topEndPowerDrop?: number;
  /** Motorbremse / Rekuperation in m/s², wenn Gas und Bremse losgelassen sind. */
  engineBraking?: number;
}

export interface VehicleInput {
  /** Gas 0..1 */
  throttle: number;
  /** Bremse / Rückwärts 0..1 */
  brake: number;
  /** Lenkung -1..+1 (positiv = links, dreht den Gierwinkel positiv) */
  steer: number;
  handbrake: boolean;
}

export interface VehicleState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  /** Gierrate in rad/s. */
  yawRate: number;
  /** Aktueller Radeinschlag in rad (geglättet). */
  steer: number;
  onGround: boolean;
  /** Vorwärtsgeschwindigkeit in m/s (negativ = rückwärts). */
  speedForward: number;
  /** Seitlicher Schlupf 0..1 (für Drift-Effekte/Sounds/Grip-Anzeige). */
  slip: number;
  gear: 'D' | 'R' | 'N';
  /** Stärkster Aufprall im letzten Step in m/s (für Sounds/Events). */
  lastImpactSpeed: number;
  /** true, wenn im letzten Step ein Aufprall mit Wand/Kollider passierte. */
  collided: boolean;
  /** true, wenn im letzten Step ein Rad den Boden berührte (Landung). */
  landed: boolean;
  /** Laufender Radwinkel für Visuals. */
  wheelSpin: number;
}

export interface ChaseCameraPose {
  x: number;
  y: number;
  z: number;
}

/**
 * BMR 336i (BMW-E36-Klasse): hecklastiger Sauger mit Drift-Grip.
 * Etwas trägeres Ansprechverhalten, dafür bricht das Heck mit der Handbremse willig aus.
 */
export const GTA_BMR336I_CONFIG: VehicleConfig = {
  mass: 1280,
  engineAcceleration: 11.4,
  reverseAcceleration: 4.8,
  brakeDeceleration: 16.5,
  handbrakeDeceleration: 8.5,
  maxForwardSpeed: 50,
  maxReverseSpeed: 9,
  dragCoefficient: 0.0034,
  rollingResistance: 0.8,
  wheelbase: 2.65,
  maxSteeringAngle: 0.56,
  steeringRate: 3.2,
  steeringReturnRate: 4.6,
  maxLateralAccel: 8.6,
  lateralGrip: 8.2,
  handbrakeLateralGrip: 1.6,
  yawResponse: 11,
  restitution: 0.16,
  collisionFriction: 0.24,
  gravity: 9.81,
  maxStepHeight: 0.25,
  collisionRadius: 0.95,
  collisionOffsets: [-1.2, 1.2],
  yawInertia: 1.1,
  fixedStep: 1 / 120,
  topEndPowerDrop: 0.35,
  engineBraking: 0.15,
};

/** Bestehendes Testfahrzeug = BMR 336i (Alias, damit alte Tests/Aufrufer stabil bleiben). */
export const GTA_TEST_CAR_CONFIG: VehicleConfig = GTA_BMR336I_CONFIG;

/**
 * Volt E (Tesla-Stil): schwerer Elektro-Allradler mit sofortigem Drehmoment.
 * Hoher Anzug ab 0 km/h, flaches Drehmomentband, viel Quergrip und Rekuperation.
 */
export const GTA_TESLA_CONFIG: VehicleConfig = {
  mass: 2120,
  engineAcceleration: 16.8,
  reverseAcceleration: 5.8,
  brakeDeceleration: 18,
  handbrakeDeceleration: 9.5,
  maxForwardSpeed: 58,
  maxReverseSpeed: 9,
  dragCoefficient: 0.003,
  rollingResistance: 0.45,
  wheelbase: 2.9,
  maxSteeringAngle: 0.5,
  steeringRate: 3.4,
  steeringReturnRate: 5,
  maxLateralAccel: 10.6,
  lateralGrip: 10.2,
  handbrakeLateralGrip: 3.3,
  yawResponse: 10.6,
  restitution: 0.13,
  collisionFriction: 0.28,
  gravity: 9.81,
  maxStepHeight: 0.25,
  collisionRadius: 0.97,
  collisionOffsets: [-1.35, 1.35],
  yawInertia: 1.15,
  fixedStep: 1 / 120,
  topEndPowerDrop: 0.14,
  engineBraking: 2.2,
};

/**
 * MX 450 (Motocross / Dirt Bike): leichte Einzylinder-Maschine mit kurzer Übersetzung.
 * Sehr handlich und drehfreudig, starkes Drehmoment unten, niedriger Top-Speed und
 * ein Heck, das mit der Handbremse (Fußbremse) willig ausbricht.
 */
export const GTA_MOTOCROSS_CONFIG: VehicleConfig = {
  mass: 118,
  engineAcceleration: 14.2,
  reverseAcceleration: 4.2,
  brakeDeceleration: 17.5,
  handbrakeDeceleration: 7.5,
  maxForwardSpeed: 42,
  maxReverseSpeed: 6,
  dragCoefficient: 0.0042,
  rollingResistance: 0.9,
  wheelbase: 1.48,
  maxSteeringAngle: 0.62,
  steeringRate: 4.4,
  steeringReturnRate: 6.2,
  maxLateralAccel: 11.8,
  lateralGrip: 9.6,
  handbrakeLateralGrip: 1.9,
  yawResponse: 14,
  restitution: 0.12,
  collisionFriction: 0.22,
  gravity: 9.81,
  maxStepHeight: 0.34,
  collisionRadius: 0.5,
  collisionOffsets: [-0.65, 0.65],
  yawInertia: 1.6,
  fixedStep: 1 / 120,
  topEndPowerDrop: 0.55,
  engineBraking: 0.9,
};

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export function createVehicleState(
  x: number,
  z: number,
  yaw: number,
  groundY = 0,
): VehicleState {
  return {
    x,
    y: groundY,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    yawRate: 0,
    steer: 0,
    onGround: true,
    speedForward: 0,
    slip: 0,
    gear: 'N',
    lastImpactSpeed: 0,
    collided: false,
    landed: false,
    wheelSpin: 0,
  };
}

export function normalizeVehicleInput(input: Partial<VehicleInput> | null | undefined): VehicleInput {
  return {
    throttle: clamp(finiteOr(Number(input?.throttle ?? 0), 0), 0, 1),
    brake: clamp(finiteOr(Number(input?.brake ?? 0), 0), 0, 1),
    steer: clamp(finiteOr(Number(input?.steer ?? 0), 0), -1, 1),
    handbrake: Boolean(input?.handbrake),
  };
}

/** Weltgeschwindigkeit in Längs-/Querrichtung des Fahrzeugs. */
export function getLocalVelocity(
  state: Pick<VehicleState, 'vx' | 'vz' | 'yaw'>,
): { forward: number; lateral: number } {
  const sin = Math.sin(state.yaw);
  const cos = Math.cos(state.yaw);
  return {
    forward: state.vx * sin + state.vz * cos,
    lateral: state.vx * cos - state.vz * sin,
  };
}

export function getVehicleSpeedKmh(state: Pick<VehicleState, 'vx' | 'vz'>): number {
  return Math.hypot(state.vx, state.vz) * 3.6;
}

/** Achsenparalleles bounding box eines Fahrzeugs (für On-Foot-Kollisionen). */
export function buildVehicleAabb(
  id: string,
  state: Pick<VehicleState, 'x' | 'z' | 'yaw'>,
  config: VehicleConfig = GTA_TEST_CAR_CONFIG,
): PhysicsCollider {
  const halfLength = Math.abs(config.collisionOffsets[1]) + config.collisionRadius;
  const halfWidth = config.collisionRadius;
  const sin = Math.abs(Math.sin(state.yaw));
  const cos = Math.abs(Math.cos(state.yaw));
  const extentX = sin * halfLength + cos * halfWidth;
  const extentZ = cos * halfLength + sin * halfWidth;
  return {
    id,
    minX: state.x - extentX,
    maxX: state.x + extentX,
    minZ: state.z - extentZ,
    maxZ: state.z + extentZ,
    height: 1.6,
  };
}

interface CollisionResult {
  hit: boolean;
  impactSpeed: number;
}

function resolveVehicleCollisions(
  state: VehicleState,
  config: VehicleConfig,
  world: PhysicsWorld,
): CollisionResult {
  const radius = config.collisionRadius;
  let hit = false;
  let impactSpeed = 0;
  const cosYaw = Math.cos(state.yaw);
  const sinYaw = Math.sin(state.yaw);

  for (let iteration = 0; iteration < 2; iteration++) {
    for (let probeIndex = 0; probeIndex < config.collisionOffsets.length; probeIndex++) {
      const offset = config.collisionOffsets[probeIndex];
      for (const collider of world.colliders) {
        // Kollider, die klar unter/über dem Fahrzeug liegen, ignorieren.
        if (collider.height < state.y - 0.02) continue;
        const px = state.x + sinYaw * offset;
        const pz = state.z + cosYaw * offset;
        if (
          px + radius < collider.minX ||
          px - radius > collider.maxX ||
          pz + radius < collider.minZ ||
          pz - radius > collider.maxZ
        ) {
          continue;
        }

        const closestX = clamp(px, collider.minX, collider.maxX);
        const closestZ = clamp(pz, collider.minZ, collider.maxZ);
        let nx = px - closestX;
        let nz = pz - closestZ;
        let distance = Math.hypot(nx, nz);
        let penetration: number;

        if (distance > 1e-6) {
          nx /= distance;
          nz /= distance;
          penetration = radius - distance;
        } else {
          // Probenmittelpunkt steckt im AABB: über die nächste Kante herausschieben.
          const toLeft = px - collider.minX;
          const toRight = collider.maxX - px;
          const toBack = pz - collider.minZ;
          const toFront = collider.maxZ - pz;
          const minEdge = Math.min(toLeft, toRight, toBack, toFront);
          if (minEdge === toLeft) {
            nx = -1;
            nz = 0;
            penetration = toLeft + radius;
          } else if (minEdge === toRight) {
            nx = 1;
            nz = 0;
            penetration = toRight + radius;
          } else if (minEdge === toBack) {
            nx = 0;
            nz = -1;
            penetration = toBack + radius;
          } else {
            nx = 0;
            nz = 1;
            penetration = toFront + radius;
          }
          distance = 0;
        }
        void distance;

        // Position korrigieren (Probe liegt um `offset` entlang der Längsachse).
        state.x += nx * penetration;
        state.z += nz * penetration;

        // Relativgeschwindigkeit am Kontaktpunkt inkl. Rotation.
        const rx = sinYaw * offset;
        const rz = cosYaw * offset;
        const vpx = state.vx + state.yawRate * rz;
        const vpz = state.vz - state.yawRate * rx;
        const vn = vpx * nx + vpz * nz;
        hit = true;

        if (vn < 0) {
          const speedIn = -vn;
          impactSpeed = Math.max(impactSpeed, speedIn);
          const jn = -(1 + config.restitution) * vn;
          state.vx += jn * nx;
          state.vz += jn * nz;

          // Tangentiale Reibung an der Wand.
          const vtx = vpx - vn * nx;
          const vtz = vpz - vn * nz;
          state.vx -= vtx * config.collisionFriction;
          state.vz -= vtz * config.collisionFriction;

          // Drehmoment aus außermittigem Aufprall.
          const torqueImpulse = (rz * nx - rx * nz) * jn;
          state.yawRate = clamp(
            state.yawRate + torqueImpulse * config.yawInertia,
            -6,
            6,
          );
        }
      }
    }
  }

  // Karten-Grenzen: Fahrzeug samt Probes bleibt im Block.
  const margin = radius;
  if (state.x < world.bounds.minX + margin) {
    state.x = world.bounds.minX + margin;
    if (state.vx < 0) {
      impactSpeed = Math.max(impactSpeed, -state.vx);
      state.vx = -state.vx * config.restitution;
      hit = true;
    }
  } else if (state.x > world.bounds.maxX - margin) {
    state.x = world.bounds.maxX - margin;
    if (state.vx > 0) {
      impactSpeed = Math.max(impactSpeed, state.vx);
      state.vx = -state.vx * config.restitution;
      hit = true;
    }
  }
  if (state.z < world.bounds.minZ + margin) {
    state.z = world.bounds.minZ + margin;
    if (state.vz < 0) {
      impactSpeed = Math.max(impactSpeed, -state.vz);
      state.vz = -state.vz * config.restitution;
      hit = true;
    }
  } else if (state.z > world.bounds.maxZ - margin) {
    state.z = world.bounds.maxZ - margin;
    if (state.vz > 0) {
      impactSpeed = Math.max(impactSpeed, state.vz);
      state.vz = -state.vz * config.restitution;
      hit = true;
    }
  }

  return { hit, impactSpeed };
}

function stepVehicleSub(
  state: VehicleState,
  input: VehicleInput,
  dt: number,
  config: VehicleConfig,
  world: PhysicsWorld,
): void {
  // --- 1) Lenkung mit geschwindigkeitsabhängigem maximalen Einschlag ---
  const sinOld = Math.sin(state.yaw);
  const cosOld = Math.cos(state.yaw);
  let forwardSpeed = state.vx * sinOld + state.vz * cosOld;
  let lateralSpeed = state.vx * cosOld - state.vz * sinOld;
  const speedAbs = Math.abs(forwardSpeed);

  const steerLimit = config.maxSteeringAngle * (0.42 + 0.58 / (1 + speedAbs * 0.085));
  const steerTarget = input.steer * steerLimit;
  const isTurningIn = Math.abs(steerTarget) > Math.abs(state.steer) && signMatches(steerTarget, state.steer);
  const steerRate = isTurningIn ? config.steeringRate : config.steeringReturnRate;
  state.steer = moveToward(state.steer, steerTarget, steerRate * dt);

  // --- 2) Längsdynamik: Antrieb, Bremse, Rückwärtsgang ---
  let longitudinalAccel = 0;
  const canDrive = state.onGround && !input.handbrake;
  if (canDrive) {
    if (input.brake > 0 && forwardSpeed > 0.6) {
      // Bremsen hat Vorrang vor Gas.
      longitudinalAccel -= config.brakeDeceleration * input.brake;
    } else {
      if (input.throttle > 0) {
                if (forwardSpeed < -0.6) {
            longitudinalAccel += config.brakeDeceleration * input.throttle;
          } else {
            const drop = config.topEndPowerDrop ?? 0.4;
            const powerDrop = 1 - drop * clamp(forwardSpeed / config.maxForwardSpeed, 0, 1);
            longitudinalAccel += config.engineAcceleration * input.throttle * powerDrop;
          }
      }
      if (input.brake > 0) {
        if (forwardSpeed > 0.6) {
          longitudinalAccel -= config.brakeDeceleration * input.brake;
        } else if (forwardSpeed > -config.maxReverseSpeed) {
          longitudinalAccel -= config.reverseAcceleration * input.brake;
        }
      }
    }
  }

  const previousForward = forwardSpeed;
  forwardSpeed += longitudinalAccel * dt;

  // Bremsen darf die Fahrtrichtung nicht umkehren, sondern nur bis 0 abbremsen.
  if (
    input.brake > 0 &&
    input.throttle === 0 &&
    previousForward > 0 &&
    forwardSpeed < 0
  ) {
    forwardSpeed = 0;
  }

  // Luftwiderstand (quadratisch) + Rollwiderstand (nur mit Bodenkontakt).
  const dragAccel = config.dragCoefficient * forwardSpeed * Math.abs(forwardSpeed);
  forwardSpeed -= dragAccel * dt;
  if (state.onGround) {
    const rolling = config.rollingResistance * dt;
    if (Math.abs(forwardSpeed) <= rolling && input.throttle === 0 && input.brake === 0) {
      forwardSpeed = 0;
    } else if (Math.abs(forwardSpeed) > rolling) {
      forwardSpeed -= Math.sign(forwardSpeed) * rolling;
      // Standbremse bei bergauf/bergab nicht rückwärts rollen (flache Welt).
    } else {
      forwardSpeed = 0;
    }
  }

  // Motorbremse / Rekuperation (Elektroauto verlangsamt beim Segeln deutlich).
  if (
    state.onGround &&
    (config.engineBraking ?? 0) > 0 &&
    input.throttle === 0 &&
    input.brake === 0 &&
    !input.handbrake
  ) {
    forwardSpeed = moveToward(forwardSpeed, 0, (config.engineBraking ?? 0) * dt);
  }

  // Handbremse blockiert Hinterräder und bremst stark.
  if (input.handbrake && state.onGround) {
    const handbrake = config.handbrakeDeceleration * dt;
    forwardSpeed = moveToward(forwardSpeed, 0, handbrake);
  }

  forwardSpeed = clamp(forwardSpeed, -config.maxReverseSpeed, config.maxForwardSpeed);

  // --- 3) Querdynamik: Bodenhaftung / Drift ---
  const gripRate = state.onGround
    ? input.handbrake
      ? config.handbrakeLateralGrip
      : config.lateralGrip
    : 0.12;
  lateralSpeed *= Math.exp(-gripRate * dt);
  if (Math.abs(lateralSpeed) < 0.002) lateralSpeed = 0;

  // --- 4) Gierdynamik (Fahrradmodell mit Querbeschleunigungs-Limit) ---
  // Wichtig: Die Geschwindigkeit bleibt in Weltrichtung stehen, während sich das
  // Fahrzeug dreht. Dadurch entsteht in den nächsten Substeps Querschlupf, den
  // die Reifen über `lateralGrip` abbauen (Bodenhaftung).
  let yawRateTarget = 0;
  if (state.onGround && speedAbs > 0.12) {
    yawRateTarget = (forwardSpeed / config.wheelbase) * Math.tan(state.steer);
    const maxYawRate =
      (config.maxLateralAccel * (input.handbrake ? 1.22 : 1)) / Math.max(speedAbs, 1.2);
    yawRateTarget = clamp(yawRateTarget, -maxYawRate, maxYawRate);
  }
  const response = state.onGround ? config.yawResponse : 2.2;
  state.yawRate += (yawRateTarget - state.yawRate) * (1 - Math.exp(-response * dt));
  if (Math.abs(state.yawRate) < 1e-5) state.yawRate = 0;

  // --- 5) Weltgeschwindigkeit aktualisieren, Gierwinkel & Position integrieren ---
  state.vx = sinOld * forwardSpeed + cosOld * lateralSpeed;
  state.vz = cosOld * forwardSpeed - sinOld * lateralSpeed;
  state.yaw += state.yawRate * dt;
  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // --- 6) Gravitation & Bodenkontakt ---
  state.landed = false;
  const groundY = world.groundHeightAt(state.x, state.z);
  if (state.onGround) {
    if (groundY > state.y) {
      // Bordstein hoch: nur wenn niedrig genug, sonst blockiert die Kante.
      if (groundY - state.y <= config.maxStepHeight) {
        state.y = groundY;
        state.vy = 0;
      } else {
        // Rückwärts aus der Kante schieben (bleibt auf altem Niveau).
        state.x -= state.vx * dt;
        state.z -= state.vz * dt;
        state.vx = 0;
        state.vz = 0;
      }
    } else if (state.y - groundY > 0.04) {
      // Bordstein runter: Fahrzeug verliert den Bodenkontakt und fällt.
      state.onGround = false;
      state.vy = 0;
    } else {
      state.y = groundY;
      state.vy = 0;
    }
  }
  if (!state.onGround) {
    state.vy -= config.gravity * dt;
    state.y += state.vy * dt;
    const landingGround = world.groundHeightAt(state.x, state.z);
    if (state.y <= landingGround) {
      const landingSpeed = -state.vy;
      state.y = landingGround;
      state.vy = 0;
      state.onGround = true;
      state.landed = true;
      if (landingSpeed > 3) {
        // Aufprall dämpft minimal die Geschwindigkeit.
        const factor = clamp(1 - landingSpeed * 0.006, 0.85, 1);
        state.vx *= factor;
        state.vz *= factor;
      }
    }
  }

  // --- 7) Kollisionen mit Gebäuden, Autos und Kartenrändern ---
  const collision = resolveVehicleCollisions(state, config, world);
  state.collided = collision.hit;
  state.lastImpactSpeed = collision.impactSpeed;

  // --- 8) Abgeleitete Werte für HUD/Visuals/Sounds ---
  const local = getLocalVelocity(state);
  state.speedForward = local.forward;
  state.slip = clamp(Math.abs(local.lateral) / 9, 0, 1);
  state.gear = forwardSpeed > 0.4 ? 'D' : forwardSpeed < -0.4 ? 'R' : 'N';
  state.wheelSpin += (state.speedForward / 0.35) * dt;
  state.yaw = normalizeAngle(state.yaw);
}

function signMatches(a: number, b: number): boolean {
  return Math.sign(a) === Math.sign(b) || b === 0;
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Ein Physik-Step mit festen Substeps. `dt` ist die Frame-Zeit in Sekunden.
 * Größere Zeitsprünge werden in mehrere 1/120-s-Steps zerlegt (stabil & deterministisch).
 */
export function stepVehicle(
  state: VehicleState,
  input: Partial<VehicleInput> | null | undefined,
  dt: number,
  config: VehicleConfig = GTA_TEST_CAR_CONFIG,
  world: PhysicsWorld,
): VehicleState {
  const safeDt = clamp(finiteOr(dt, 0), 0, 0.1);
  const next: VehicleState = { ...state };
  if (safeDt === 0) {
    next.lastImpactSpeed = 0;
    next.collided = false;
    next.landed = false;
    return next;
  }
  const normalizedInput = normalizeVehicleInput(input);
  const stepSize = Math.max(1 / 240, config.fixedStep);
  const substeps = Math.max(1, Math.ceil(safeDt / stepSize));
  const subDt = safeDt / substeps;
  let maxImpact = 0;
  let anyCollision = false;
  let anyLanding = false;
  for (let i = 0; i < substeps; i++) {
    stepVehicleSub(next, normalizedInput, subDt, config, world);
    maxImpact = Math.max(maxImpact, next.lastImpactSpeed);
    anyCollision = anyCollision || next.collided;
    anyLanding = anyLanding || next.landed;
  }
  next.lastImpactSpeed = maxImpact;
  next.collided = anyCollision;
  next.landed = anyLanding;
  return next;
}

/** Fester Physik-Step ohne Substeps (für Tests mit exakten Zeitschritten). */
export function stepVehicleFixed(
  state: VehicleState,
  input: Partial<VehicleInput> | null | undefined,
  dt: number,
  config: VehicleConfig = GTA_TEST_CAR_CONFIG,
  world: PhysicsWorld,
): VehicleState {
  const next: VehicleState = { ...state };
  stepVehicleSub(next, normalizeVehicleInput(input), clamp(dt, 0, 0.1), config, world);
  return next;
}

/** Exponentieller Glättungsfaktor, framerate-unabhängig. */
export function dampingFactor(dt: number, rate: number): number {
  return 1 - Math.exp(-Math.max(0, rate) * clamp(finiteOr(dt, 0), 0, 0.1));
}

/**
 * Sauberer Chase-Cam-Follow: glättet die Kameraposition zur Wunschposition und
 * hält sie über dem Boden.
 */
export function smoothChaseCamera(
  current: ChaseCameraPose,
  desired: ChaseCameraPose,
  dt: number,
  options: { damping?: number; minHeight?: number } = {},
): ChaseCameraPose {
  const damping = options.damping ?? 9;
  const minHeight = options.minHeight ?? 1.15;
  const t = dampingFactor(dt, damping);
  return {
    x: current.x + (desired.x - current.x) * t,
    y: Math.max(minHeight, current.y + (desired.y - current.y) * t),
    z: current.z + (desired.z - current.z) * t,
  };
}

/** Kürzeste Winkeldifferenz zwischen zwei Winkeln in rad. */
export function shortestAngleDelta(from: number, to: number): number {
  return normalizeAngle(to - from);
}

export type VehicleCameraMode = 'chase' | 'far' | 'hood';
export type DriveCameraVehicleKind = 'car' | 'bike';

export interface DriveCameraRig {
  /** Abstand hinter dem Fahrzeug (0 bei Hauben-Kamera). */
  distance: number;
  /** Basis-Neigung (rad) für die Verfolgerkamera. */
  pitch: number;
  /** Basis-Sichtfeld in Grad (wächst mit Tempo). */
  fov: number;
  /** Glättungsrate der Kameraposition. */
  damping: number;
  /** Wie schnell die Kamera dem Gierwinkel folgt. */
  yawResponse: number;
  /** Vorwärtsversatz der Kamera (Hauben-Kamera). */
  forwardOffset: number;
  /** Kamerahöhe über dem Fahrzeug (Hauben-Kamera / Look-Ziel). */
  height: number;
  /** Fahrzeug-Mesh ausblenden (Hauben-Kamera). */
  hideVehicle: boolean;
}

/**
 * Kamera-Rig pro Ansicht: Verfolger zieht bei Tempo und Drift dynamisch zurück,
 * die weite Ansicht bleibt weiter weg, die Hauben-Kamera sitzt fest am Fahrzeug.
 */
export function getDriveCameraRig(
  mode: VehicleCameraMode,
  speedKmh: number,
  slip: number,
  vehicleKind: DriveCameraVehicleKind = 'car',
): DriveCameraRig {
  const speedNorm = clamp(Number.isFinite(speedKmh) ? speedKmh / 200 : 0, 0, 1);
  const slipClamped = clamp(Number.isFinite(slip) ? slip : 0, 0, 1);
  if (vehicleKind === 'bike') {
    // Motorrad: näher dran, flacherer Blickwinkel; die Hauben-Kamera wird zum Helm-Blick.
    if (mode === 'hood') {
      return {
        distance: 0,
        pitch: 0,
        fov: 68 + speedNorm * 12,
        damping: 28,
        yawResponse: 22,
        forwardOffset: 0.28,
        height: 1.52,
        hideVehicle: true,
      };
    }
    if (mode === 'far') {
      return {
        distance: 11.6 + speedNorm * 2.4 + slipClamped * 1.2,
        pitch: 0.4 + speedNorm * 0.03,
        fov: 64 + speedNorm * 7,
        damping: 7.5,
        yawResponse: 3.4,
        forwardOffset: 0,
        height: 1.5,
        hideVehicle: false,
      };
    }
    return {
      distance: 7.0 + speedNorm * 2.0 + slipClamped * 1.4,
      pitch: 0.27 + speedNorm * 0.03,
      fov: 64 + speedNorm * 8,
      damping: 10.5,
      yawResponse: 5.2,
      forwardOffset: 0,
      height: 1.45,
      hideVehicle: false,
    };
  }
  if (mode === 'hood') {
    return {
      distance: 0,
      pitch: 0,
      fov: 66 + speedNorm * 12,
      damping: 26,
      yawResponse: 20,
      forwardOffset: 0.92,
      height: 1.2,
      hideVehicle: true,
    };
  }
  if (mode === 'far') {
    return {
      distance: 12.8 + speedNorm * 2.6 + slipClamped * 1.4,
      pitch: 0.42 + speedNorm * 0.03,
      fov: 62 + speedNorm * 7,
      damping: 7,
      yawResponse: 3,
      forwardOffset: 0,
      height: 1.4,
      hideVehicle: false,
    };
  }
  return {
    distance: 8.8 + speedNorm * 2.2 + slipClamped * 1.6,
    pitch: 0.3 + speedNorm * 0.03,
    fov: 60 + speedNorm * 8,
    damping: 9.5,
    yawResponse: 4.4,
    forwardOffset: 0,
    height: 1.35,
    hideVehicle: false,
  };
}
