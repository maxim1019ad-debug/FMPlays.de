import * as THREE from 'three';

interface OrbitState {
  target: THREE.Vector3;
  azimuth: number;
  polar: number;
  distance: number;
}

/**
 * Orbit-Kamera für die Engine-Vorschau: Ziehen mit Maus oder Finger dreht,
 * Mausrad oder Pinch zoomt. Läuft unabhängig von Pointer-Lock (HUD bleibt bedienbar).
 */
export class ShowcaseControls {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly element: HTMLElement;
  private state: OrbitState;
  private readonly targetState: OrbitState;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private lastPinchDistance = 0;
  private disposed = false;

  constructor(camera: THREE.PerspectiveCamera, element: HTMLElement) {
    this.camera = camera;
    this.element = element;
    this.state = { target: new THREE.Vector3(0, 9, -8), azimuth: 0.52, polar: 1.14, distance: 62 };
    this.targetState = {
      target: this.state.target.clone(),
      azimuth: this.state.azimuth,
      polar: this.state.polar,
      distance: this.state.distance,
    };
    element.addEventListener('pointerdown', this.handlePointerDown);
    element.addEventListener('pointermove', this.handlePointerMove);
    element.addEventListener('pointerup', this.handlePointerUp);
    element.addEventListener('pointercancel', this.handlePointerUp);
    element.addEventListener('wheel', this.handleWheel, { passive: false });
    element.addEventListener('contextmenu', this.handleContextMenu);
    this.apply();
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.element.setPointerCapture?.(event.pointerId);
    if (this.pointers.size === 2) {
      this.lastPinchDistance = this.currentPinchDistance();
    }
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) return;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (this.pointers.size === 1) {
      this.targetState.azimuth -= dx * 0.0055;
      this.targetState.polar = THREE.MathUtils.clamp(this.targetState.polar - dy * 0.0045, 0.22, 1.5);
    } else if (this.pointers.size === 2) {
      const distance = this.currentPinchDistance();
      if (this.lastPinchDistance > 0 && distance > 0) {
        this.targetState.distance = THREE.MathUtils.clamp(
          this.targetState.distance * (this.lastPinchDistance / distance),
          14,
          120,
        );
      }
      this.lastPinchDistance = distance;
    }
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    this.pointers.delete(event.pointerId);
    if (this.element.hasPointerCapture?.(event.pointerId)) {
      this.element.releasePointerCapture(event.pointerId);
    }
    if (this.pointers.size < 2) this.lastPinchDistance = 0;
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.targetState.distance = THREE.MathUtils.clamp(
      this.targetState.distance * (1 + Math.sign(event.deltaY) * 0.08),
      14,
      120,
    );
  };

  private readonly handleContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private currentPinchDistance(): number {
    const points = Array.from(this.pointers.values());
    if (points.length < 2) return 0;
    const a = points[0]!;
    const b = points[1]!;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  update(dt: number): void {
    if (this.disposed) return;
    const smoothing = 1 - Math.exp(-Math.min(dt, 0.1) * 8);
    this.state.azimuth += (this.targetState.azimuth - this.state.azimuth) * smoothing;
    this.state.polar += (this.targetState.polar - this.state.polar) * smoothing;
    this.state.distance += (this.targetState.distance - this.state.distance) * smoothing;
    this.apply();
  }

  private apply(): void {
    const { target, azimuth, polar, distance } = this.state;
    const sinPolar = Math.sin(polar);
    this.camera.position.set(
      target.x + distance * sinPolar * Math.sin(azimuth),
      target.y + distance * Math.cos(polar),
      target.z + distance * sinPolar * Math.cos(azimuth),
    );
    this.camera.lookAt(target);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.element.removeEventListener('pointerdown', this.handlePointerDown);
    this.element.removeEventListener('pointermove', this.handlePointerMove);
    this.element.removeEventListener('pointerup', this.handlePointerUp);
    this.element.removeEventListener('pointercancel', this.handlePointerUp);
    this.element.removeEventListener('wheel', this.handleWheel);
    this.element.removeEventListener('contextmenu', this.handleContextMenu);
    this.pointers.clear();
  }
}
