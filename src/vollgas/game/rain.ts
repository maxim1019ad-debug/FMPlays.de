import * as THREE from 'three';

export interface RainSystem {
  /** Schaltet den Regen an oder aus (Szene bleibt, Unsichtbarkeit spart Zeichenarbeit). */
  setEnabled(on: boolean): void;
  /** Anzahl sichtbarer Tropfen (am Handy weniger). */
  setCount(count: number): void;
  /** Bewegt die Tropfen relativ zum Spieler und lässt sie neu aufsetzen. */
  update(dt: number, playerX: number, playerZ: number): void;
  isEnabled(): boolean;
  activeCount(): number;
  dispose(): void;
}

const AREA = 26;
const TOP = 19;

/**
 * Regen: sparsame, kurze Streifen aus einem LineSegments-Draw-Call.
 * Jeder Tropfen fällt mit eigenem Tempo senkrecht nach unten und taucht oben wieder auf.
 */
export function createRain(scene: THREE.Scene, maxDrops: number): RainSystem {
  const max = Math.max(1, Math.floor(maxDrops));
  const positions = new Float32Array(max * 6);
  const drops = Array.from({ length: max }, () => ({
    ox: (Math.random() * 2 - 1) * AREA,
    oz: (Math.random() * 2 - 1) * AREA,
    y: Math.random() * TOP,
    speed: 24 + Math.random() * 12,
    len: 0.55 + Math.random() * 0.55,
  }));
  let enabled = false;
  let active = max;

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setDrawRange(0, 0);

  const mat = new THREE.LineBasicMaterial({
    color: 0xbdd4ee,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    fog: true,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.name = 'rain';
  lines.frustumCulled = false;
  lines.visible = false;
  scene.add(lines);

  const writePositions = (playerX: number, playerZ: number) => {
    const wind = 1.6;
    for (let i = 0; i < active; i += 1) {
      const d = drops[i]!;
      const x = playerX + d.ox;
      const z = playerZ + d.oz;
      const o = i * 6;
      positions[o] = x;
      positions[o + 1] = d.y;
      positions[o + 2] = z;
      positions[o + 3] = x - wind * 0.02;
      positions[o + 4] = d.y + d.len;
      positions[o + 5] = z;
    }
    geo.setDrawRange(0, active * 2);
    posAttr.needsUpdate = true;
  };

  return {
    setEnabled(on: boolean) {
      enabled = on;
      lines.visible = on;
      if (on) writePositions(lines.position.x, lines.position.z);
    },
    setCount(count: number) {
      active = Math.min(max, Math.max(0, Math.floor(count)));
      if (enabled) writePositions(lines.position.x, lines.position.z);
    },
    update(dt: number, playerX: number, playerZ: number) {
      if (!enabled) return;
      lines.position.set(playerX, 0, playerZ);
      const step = Math.min(0.1, Math.max(0, dt));
      const windFall = 2.2;
      for (let i = 0; i < active; i += 1) {
        const d = drops[i]!;
        d.y -= d.speed * step;
        d.ox -= windFall * step;
        if (d.y < 0) {
          d.y = TOP - Math.random() * 2;
          d.ox = (Math.random() * 2 - 1) * AREA;
          d.oz = (Math.random() * 2 - 1) * AREA;
        }
        if (d.ox < -AREA) d.ox += AREA * 2;
      }
      writePositions(playerX, playerZ);
    },
    isEnabled: () => enabled,
    activeCount: () => (enabled ? active : 0),
    dispose() {
      geo.dispose();
      mat.dispose();
      lines.removeFromParent();
    },
  };
}
