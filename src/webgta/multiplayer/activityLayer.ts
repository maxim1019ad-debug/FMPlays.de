import * as THREE from 'three';
import { activityTargets, type ActivityKind, type ActivitySnapshot } from './activities.ts';

/**
 * 3D-Marker für Multiplayer-Aktivitäten: leuchtende Ringe (Stadtrennen) und Pakete (Coop).
 * Nur der aktive Typ wird gezeigt; das nächste eigene Ziel ist hell, die übrigen sind blass.
 * Bewusst sehr leicht (wenige Meshes, keine Lichter, keine Partikel) für Handys.
 */
export class ActivityLayer {
  private readonly scene: THREE.Scene;
  private readonly getGroundHeight: (x: number, z: number) => number;
  private readonly group = new THREE.Group();
  private readonly ringGeo = new THREE.TorusGeometry(4.2, 0.28, 8, 28);
  private readonly ringMatActive: THREE.MeshBasicMaterial;
  private readonly ringMatIdle: THREE.MeshBasicMaterial;
  private readonly boxGeo = new THREE.BoxGeometry(1.4, 1.4, 1.4);
  private readonly boxMatActive: THREE.MeshBasicMaterial;
  private readonly boxMatIdle: THREE.MeshBasicMaterial;
  private readonly beamGeo = new THREE.CylinderGeometry(0.12, 0.12, 26, 6, 1, true);
  private readonly beamMat: THREE.MeshBasicMaterial;
  private meshes: THREE.Mesh[] = [];
  private builtKey = '';
  private time = 0;
  private disposed = false;

  constructor(scene: THREE.Scene, getGroundHeight: (x: number, z: number) => number) {
    this.scene = scene;
    this.getGroundHeight = getGroundHeight;
    this.ringMatActive = new THREE.MeshBasicMaterial({ color: 0x38d9ff, transparent: true, opacity: 0.95 });
    this.ringMatIdle = new THREE.MeshBasicMaterial({ color: 0x38d9ff, transparent: true, opacity: 0.28 });
    this.boxMatActive = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.95 });
    this.boxMatIdle = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.34 });
    this.beamMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.22, depthWrite: false });
    this.group.name = 'webgta-mp-activity';
    this.group.visible = false;
    this.scene.add(this.group);
  }

  /** Zeigt die Ziele der Aktivität; nextIndex = nächstes eigenes Ziel (-1 = keins/fertig). */
  update(dt: number, activity: ActivitySnapshot | null, nextIndex: number): void {
    if (this.disposed) return;
    if (!activity || activity.phase === 'finished') {
      this.group.visible = false;
      return;
    }
    this.time += dt;
    const key = `${activity.kind}:${activity.trackId ?? ''}:${activity.total}`;
    if (this.builtKey !== key) {
      this.rebuild(activity.kind, activity.trackId);
      this.builtKey = key;
    }
    this.group.visible = true;
    const targets = activityTargets(activity.kind, activity.trackId);
    for (let i = 0; i < this.meshes.length; i += 1) {
      const mesh = this.meshes[i]!;
      const target = targets[i];
      if (!target) {
        mesh.visible = false;
        continue;
      }
      const active = i === nextIndex && activity.phase === 'running';
      mesh.visible = activity.phase === 'running' || i <= nextIndex;
      const y = this.getGroundHeight(target.x, target.z);
      if (activity.kind === 'race') {
        mesh.material = active ? this.ringMatActive : this.ringMatIdle;
        mesh.position.set(target.x, y + 4.2 + Math.sin(this.time * 2 + i) * 0.25, target.z);
        mesh.rotation.y = this.time * (active ? 1.2 : 0.3);
      } else {
        mesh.material = active ? this.boxMatActive : this.boxMatIdle;
        mesh.position.set(target.x, y + 1.3 + Math.sin(this.time * 2.4 + i) * 0.25, target.z);
        mesh.rotation.y = this.time * (active ? 1.6 : 0.4);
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearMeshes();
    this.scene.remove(this.group);
    this.ringGeo.dispose();
    this.boxGeo.dispose();
    this.beamGeo.dispose();
    this.ringMatActive.dispose();
    this.ringMatIdle.dispose();
    this.boxMatActive.dispose();
    this.boxMatIdle.dispose();
    this.beamMat.dispose();
  }

  private rebuild(kind: ActivityKind, trackId?: ActivitySnapshot['trackId']): void {
    this.clearMeshes();
    const targets = activityTargets(kind, trackId);
    for (let i = 0; i < targets.length; i += 1) {
      let mesh: THREE.Mesh;
      if (kind === 'race') {
        mesh = new THREE.Mesh(this.ringGeo, this.ringMatIdle);
        mesh.rotation.x = 0;
      } else {
        mesh = new THREE.Mesh(this.boxGeo, this.boxMatIdle);
        // Lichtsäule über dem Paket, damit man es aus der Ferne sieht.
        const beam = new THREE.Mesh(this.beamGeo, this.beamMat);
        beam.position.y = 12;
        mesh.add(beam);
      }
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.meshes.push(mesh);
    }
  }

  private clearMeshes(): void {
    for (const mesh of this.meshes) {
      this.group.remove(mesh);
    }
    this.meshes = [];
  }
}

