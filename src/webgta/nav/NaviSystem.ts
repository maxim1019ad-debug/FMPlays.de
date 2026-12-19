import type * as THREE from 'three';
import type { World } from '../world';
import { NaviMarker } from './NaviMarker';
import type { NavRoute, NavTarget, NaviHudState, RoutePoint } from './navTypes';
import { getNextInstruction } from './routePlan';
import { planRouteWithTransit } from '../train/transitPlan';

export interface NaviSystemOptions {
  scene: import('three').Scene;
  world: World;
  /** HUD-Zustand hat sich geändert (null = kein Ziel). */
  onState: (state: NaviHudState | null) => void;
  /** Neue Route für Minimap/große Karte (null = keine Route). */
  onRoute: (points: readonly RoutePoint[] | null) => void;
  /** Optionale Linie (z. B. aktive Rennstrecke), die die Route auf der Karte ersetzt. */
  getRouteOverride?: () => readonly RoutePoint[] | null;
  /** Im Fahrzeug: U-Bahn nur nehmen, wenn sie klar schneller ist als das Auto. */
  isInVehicle?: () => boolean;
}

export interface NaviPose {
  x: number;
  z: number;
  heading: number;
}

const RECOMPUTE_DISTANCE = 8;
const ROUTE_TARGET_DRIFT = 4;

/**
 * Navigations-System: berechnet bei Bedarf eine Straßenroute (A*), zeigt den
 * schwebenden 3D-Marker am Ziel, liefert HUD-Zustand (Entfernung, Fahrtzeit,
 * nächste Abbiegung) und die Route für Minimap und große Karte.
 * Funktioniert für Story-, freie und Missionsziele gleichermaßen.
 */
export class NaviSystem {
  private readonly world: World;
  private readonly onState: NaviSystemOptions['onState'];
  private readonly onRoute: NaviSystemOptions['onRoute'];
  private readonly getRouteOverride: NaviSystemOptions['getRouteOverride'];
  private readonly isInVehicle: NaviSystemOptions['isInVehicle'];
  private readonly marker: NaviMarker;

  private target: NavTarget | null = null;
  private route: NavRoute | null = null;
  private routeFromX = Number.NaN;
  private routeFromZ = Number.NaN;
  private routeTargetId = '';
  private routeTargetX = Number.NaN;
  private routeTargetZ = Number.NaN;
  private lastStateKey = '';
  private lastRouteKey = '';
  private elapsed = 0;
  private disposed = false;

  constructor(options: NaviSystemOptions) {
    this.world = options.world;
    this.onState = options.onState;
    this.onRoute = options.onRoute;
    this.getRouteOverride = options.getRouteOverride;
    this.isInVehicle = options.isInVehicle;
    this.marker = new NaviMarker(options.scene);
  }

  /** Setzt das aktuelle Navi-Ziel (jeden Frame aufrufbar; günstiger Vergleich). */
  setTarget(target: NavTarget | null): void {
    this.target = target;
  }

  getTarget(): NavTarget | null {
    return this.target;
  }

  getRoute(): NavRoute | null {
    return this.route;
  }

  getDebugState(): { target: NavTarget | null; route: NavRoute | null; state: NaviHudState | null } {
    return { target: this.target, route: this.route, state: this.lastState };
  }

  private lastState: NaviHudState | null = null;

  update(dt: number, pose: NaviPose, camera: THREE.Camera): void {
    if (this.disposed) return;
    this.elapsed += Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    const target = this.target;
    if (!target) {
      if (this.lastState !== null) this.emitState(null);
      if (this.lastRouteKey !== '') this.emitRoute(null);
      this.route = null;
      this.routeTargetId = '';
      this.marker.hide();
      return;
    }

    const targetKey = `${target.id}|${Math.round(target.x)}|${Math.round(target.z)}|${target.label}`;
    const needsRoute =
      this.route === null ||
      targetKey !== this.routeTargetId ||
      Math.abs(target.x - this.routeTargetX) > ROUTE_TARGET_DRIFT ||
      Math.abs(target.z - this.routeTargetZ) > ROUTE_TARGET_DRIFT ||
      Math.hypot(pose.x - this.routeFromX, pose.z - this.routeFromZ) > RECOMPUTE_DISTANCE;

    if (needsRoute) {
      this.route = planRouteWithTransit(
        { x: pose.x, z: pose.z },
        { x: target.x, z: target.z },
        this.world.graph,
        { inVehicle: this.isInVehicle?.() === true },
      ).route;
      this.routeFromX = pose.x;
      this.routeFromZ = pose.z;
      this.routeTargetId = targetKey;
      this.routeTargetX = target.x;
      this.routeTargetZ = target.z;
      const route = this.route;
      const override = this.getRouteOverride?.() ?? null;
      const emitted = override && override.length >= 2 ? override : route.points;
      const overrideKey = override && override.length >= 2
        ? `o${override.length}:${Math.round(override[0]!.x)},${Math.round(override[0]!.z)}`
        : 'n';
      const routeKey = `${targetKey}|${route.points.length}|${Math.round(route.distanceM)}|${Math.round(route.durationSec)}|${overrideKey}`;
      if (routeKey !== this.lastRouteKey) {
        this.lastRouteKey = routeKey;
        this.onRoute(emitted);
      }
    }

    const route = this.route!;
    const straightM = Math.hypot(target.x - pose.x, target.z - pose.z);
    const instruction = getNextInstruction(route.points, pose.x, pose.z, pose.heading);
    const state: NaviHudState = {
      label: target.label,
      distanceM: route.distanceM,
      straightM,
      durationSec: route.durationSec,
      walkSec: route.walkSec,
      instruction,
      requiresVehicle: target.requiresVehicle,
      kind: target.kind,
      hasMissionStart: Boolean(target.missionId),
    };
    const stateKey = [
      targetKey,
      Math.round(state.distanceM),
      Math.round(state.durationSec / 5),
      instruction.direction,
      Math.round(instruction.distanceM / 10),
      target.requiresVehicle ? 1 : 0,
      target.missionId ? 1 : 0,
    ].join('|');
    if (stateKey !== this.lastStateKey) {
      this.lastStateKey = stateKey;
      this.emitState(state);
    } else {
      this.lastState = state;
    }

    // 3D-Marker am Ziel (auf dem Boden des Ziels).
    const groundY = this.world.getGroundHeight(target.x, target.z);
    this.marker.show(target.x, groundY, target.z);
    this.marker.update(this.elapsed, state.distanceM, camera);
  }

  private emitState(state: NaviHudState | null): void {
    this.lastState = state;
    this.onState(state);
  }

  private emitRoute(points: readonly RoutePoint[] | null): void {
    if (!points) this.lastRouteKey = '';
    this.onRoute(points);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.marker.dispose();
    this.emitRoute(null);
  }
}
