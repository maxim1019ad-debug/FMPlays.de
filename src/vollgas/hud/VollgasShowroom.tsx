import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { formatMoney } from '../sim/missions.ts';
import { TEST_DRIVE_SECONDS, dealerStock, ownsVehicle, type Garage } from '../sim/garage.ts';
import { estimateZeroToHundred } from '../sim/tuning.ts';
import { VEHICLES, formatTopSpeed, getVehicle, vehicleModelUrl, type VehicleId } from '../sim/vehicles.ts';

interface VollgasShowroomProps {
  money: number;
  stars: number;
  garage: Garage;
  testDrive: { vehicleId: VehicleId; timeLeft: number } | null;
  notice: string | null;
  onBuy: (id: VehicleId) => void;
  onTestDrive: (id: VehicleId) => void;
  onDrive: (id: VehicleId) => void;
  onShowList: () => void;
  onClose: () => void;
}

interface DisplayCar {
  id: VehicleId;
  x: number;
  z: number;
  yaw: number;
}

/** v1.15: Alle Fahrzeuge aus dem Sortiment stehen im begehbaren Raum. */
const DISPLAY: DisplayCar[] = (() => {
  const out: DisplayCar[] = [];
  const perRow = 6;
  const spacing = 4.0;
  const rowZ = [4.8, -0.6, -6.0];
  for (let row = 0; row * perRow < VEHICLES.length; row += 1) {
    const slice = VEHICLES.slice(row * perRow, (row + 1) * perRow);
    const startX = -((slice.length - 1) * spacing) / 2;
    slice.forEach((spec, col) => {
      out.push({
        id: spec.id,
        x: startX + col * spacing,
        z: rowZ[row] ?? -6.0,
        yaw: (col % 2 === 0 ? 0.16 : -0.16),
      });
    });
  }
  return out;
})();

type MoveState = { fwd: boolean; back: boolean; left: boolean; right: boolean };
const TOUCH: MoveState = { fwd: false, back: false, left: false, right: false };

/** Begehbarer Schauraum: laufen mit WASD/Pfeilen oder Touch-Knöpfen, Maus/Finger zieht den Blick. */
export function VollgasShowroom({ money, stars, garage, testDrive, notice, onBuy, onTestDrive, onDrive, onShowList, onClose }: VollgasShowroomProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [nearId, setNearId] = useState<VehicleId | null>(null);
  const [pickedId, setPickedId] = useState<VehicleId | null>(null);
  const [loadedCount, setLoadedCount] = useState(0);
  const pickedRef = useRef<VehicleId | null>(null);
  pickedRef.current = pickedId;
  const stateRef = useRef({ money, garage, testDrive, nearId });
  stateRef.current = { money, garage, testDrive, nearId };
  const cbRef = useRef({ onBuy, onTestDrive, onDrive, onClose });
  cbRef.current = { onBuy, onTestDrive, onDrive, onClose };

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0f12);
    const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 80);
    const eye = 1.62;
    let px = 0;
    let pz = 8.4;
    let yaw = 0; // Kamera schaut standardmaessig nach -Z in den Raum
    let pitch = -0.04;
    camera.rotation.order = 'YXZ';

    // Raum: Boden, Rückwand, Seitenwände, Lichtleisten.
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x2b2e31, roughness: 0.35, metalness: 0.2 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x24282b, roughness: 0.8 });
    const accentMat = new THREE.MeshBasicMaterial({ color: 0xf2b632 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 18), floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const back = new THREE.Mesh(new THREE.BoxGeometry(26, 6.2, 0.3), wallMat);
    back.position.set(0, 3.1, -9);
    scene.add(back);
    for (const sx of [-13, 13]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.2, 18), wallMat);
      wall.position.set(sx, 3.1, 0);
      scene.add(wall);
    }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(20, 0.08, 0.06), accentMat);
    stripe.position.set(0, 3.2, -8.82);
    scene.add(stripe);
    for (const lx of [-7, 0, 7]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.08, 0.5), new THREE.MeshBasicMaterial({ color: 0xfff1d6 }));
      lamp.position.set(lx, 5.4, 0);
      scene.add(lamp);
      const light = new THREE.PointLight(0xffe4bd, 130, 24, 1.8);
      light.position.set(lx, 5.0, 0);
      scene.add(light);
    }
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x33383d, 1.15));
    const padMat = new THREE.MeshBasicMaterial({ color: 0x3a3f42 });
    for (const d of DISPLAY) {
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 5.2), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.rotation.z = d.yaw;
      pad.position.set(d.x, 0.01, d.z);
      scene.add(pad);
    }

    let disposed = false;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    for (const d of DISPLAY) {
      const spec = getVehicle(d.id);
      loader
        .loadAsync(vehicleModelUrl(spec, true))
        .then((gltf) => {
          if (disposed) return;
          const root = new THREE.Group();
          if (spec.modelRotY) gltf.scene.rotation.y = spec.modelRotY;
          root.add(gltf.scene);
          root.position.set(d.x, 0.02, d.z);
          root.rotation.y = d.yaw;
          root.name = `showroom-car-${d.id}`;
          root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = true; } });
          scene.add(root);
          setLoadedCount((n) => n + 1);
        })
        .catch((err) => console.warn('[Vollgas] Schauraum-Modell fehlte:', d.id, err));
    }

    const keys = new Set<string>();
    const kd = (e: KeyboardEvent) => {
      if (e.code === 'Escape') { cbRef.current.onClose(); return; }
      if (e.code.startsWith('Arrow') || ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) { e.preventDefault(); keys.add(e.code); }
    };
    const ku = (e: KeyboardEvent) => keys.delete(e.code);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);

    // Blick ziehen mit Maus oder Finger.
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      yaw -= (e.clientX - lastX) * 0.0045;
      pitch = Math.max(-0.7, Math.min(0.55, pitch - (e.clientY - lastY) * 0.0035));
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const up = (e: PointerEvent) => { dragging = false; try { canvas.releasePointerCapture(e.pointerId); } catch { /* egal */ } };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);

    const resize = () => {
      const w = wrap.clientWidth || window.innerWidth;
      const h = wrap.clientHeight || window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    let last = performance.now();
    let nearTick = 0;
    const frame = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.2, (now - last) / 1000);
      last = now;
      const fwd = keys.has('KeyW') || keys.has('ArrowUp') || TOUCH.fwd ? 1 : 0;
      const back = keys.has('KeyS') || keys.has('ArrowDown') || TOUCH.back ? 1 : 0;
      const strafe = (keys.has('KeyD') || keys.has('ArrowRight') || TOUCH.right ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') || TOUCH.left ? 1 : 0);
      const speed = 3.3 * dt;
      // Blickrichtung der Kamera (Three.js schaut bei Rotation 0 nach -Z).
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      let nx = px + (fx * (fwd - back) + rx * strafe) * speed;
      let nz = pz + (fz * (fwd - back) + rz * strafe) * speed;
      nx = Math.max(-11.8, Math.min(11.8, nx));
      nz = Math.max(-7.8, Math.min(8.6, nz));
      for (const d of DISPLAY) {
        const dx = nx - d.x;
        const dz = nz - d.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.0) {
          const push = (2.0 - dist) / Math.max(0.001, dist);
          nx += dx * push;
          nz += dz * push;
        }
      }
      if ((Math.abs(nx - px) > 0.0005 || Math.abs(nz - pz) > 0.0005) && pickedRef.current) {
        pickedRef.current = null;
        setPickedId(null);
      }
      px = nx;
      pz = nz;
      camera.position.set(px, eye, pz);
      camera.rotation.set(pitch, yaw, 0);
      renderer.render(scene, camera);
      nearTick += dt;
      if (nearTick > 0.12) {
        nearTick = 0;
        let best: VehicleId | null = null;
        let bestD = 3.5;
        for (const d of DISPLAY) {
          const dist = Math.hypot(px - d.x, pz - d.z);
          if (dist < bestD) { bestD = dist; best = d.id; }
        }
        if (best !== stateRef.current.nearId) setNearId(best);
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('resize', resize);
      renderer.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) mat?.dispose();
        }
      });
    };
  }, []);

  const nearCar = nearId ? getVehicle(nearId) : null;
  const shownCar = pickedId ? getVehicle(pickedId) : nearCar;
  const nearOwned = shownCar ? ownsVehicle(garage, shownCar.id) : false;
  const nearActive = shownCar ? garage.active === shownCar.id : false;
  const nearShort = shownCar ? Math.max(0, shownCar.price - money) : 0;
  const nearRequiredStars = shownCar?.requiredStars ?? 0;
  const nearStarShort = Math.max(0, nearRequiredStars - stars);
  const stock = dealerStock();

  return (
    <div ref={wrapRef} data-testid="vollgas-showroom" className="relative h-full min-h-[100dvh] w-full overflow-hidden bg-[#0c0f12] text-white">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" aria-label="Begehbarer Schauraum" />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:p-4" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <div className="pointer-events-auto rounded-lg border border-white/10 bg-black/65 px-3 py-2 backdrop-blur">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">Autohaus Kurvenwerk</p>
          <p className="text-sm font-semibold">Schauraum · {loadedCount}/{DISPLAY.length} Fahrzeuge geladen</p>
          <p className="mt-0.5 text-xs text-white/65">Laufen: WASD / Pfeile / Knöpfe · Umsehen: ziehen · Nähe zeigt Preis</p>
        </div>
        <div className="pointer-events-auto flex items-center gap-1.5">
          <span data-testid="vollgas-showroom-money" className="rounded-md border border-white/15 bg-black/65 px-2.5 py-1.5 text-xs font-semibold backdrop-blur">{formatMoney(money)}</span>
          <button type="button" onClick={onShowList} data-testid="vollgas-showroom-list" className="min-h-[40px] rounded-md border border-white/20 bg-black/65 px-3 text-xs font-bold backdrop-blur">Liste</button>
          <button type="button" onClick={onClose} aria-label="Autohaus verlassen" data-testid="vollgas-showroom-close" className="min-h-[40px] min-w-[40px] rounded-md border border-white/20 bg-black/65 px-3 text-lg leading-none backdrop-blur">×</button>
        </div>
      </div>

      {notice && <p role="alert" data-testid="vollgas-showroom-notice" className="absolute left-1/2 top-20 z-10 -translate-x-1/2 rounded-md border border-rose-400/50 bg-rose-950/85 px-3 py-2 text-center text-sm">{notice}</p>}

      {testDrive && (
        <div data-testid="vollgas-showroom-test-banner" className="absolute left-1/2 top-28 z-10 flex -translate-x-1/2 items-center gap-2 rounded-md border border-amber-300/60 bg-black/75 px-3 py-2 text-xs">
          <span>Probefahrt: {getVehicle(testDrive.vehicleId).name} · noch {testDrive.timeLeft.toFixed(1).replace('.', ',')} s</span>
        </div>
      )}

      {/* v1.15: alle Autos anklickbar – Name, Preis und Werte erscheinen sofort. */}
      <div data-testid="vollgas-showroom-picks" className="absolute inset-x-3 top-28 z-20 mx-auto flex max-w-4xl gap-1.5 overflow-x-auto pb-1 sm:top-[5.5rem]">
        {DISPLAY.map((d) => {
          const spec = getVehicle(d.id);
          const active = shownCar?.id === d.id;
          return (
            <button
              key={d.id}
              type="button"
              data-testid={`vollgas-showroom-pick-${d.id}`}
              onClick={() => { pickedRef.current = d.id; setPickedId(d.id); }}
              className={`min-h-[34px] shrink-0 rounded-full border px-2.5 text-[11px] font-bold backdrop-blur transition-colors ${active ? 'border-amber-300 bg-amber-300/25 text-amber-100' : 'border-white/15 bg-black/60 text-white/75 hover:border-amber-300/50'}`}
            >
              {spec.name}
            </button>
          );
        })}
      </div>

      {/* Touch-Bewegungsknöpfe am Handy */}
      <div className="absolute bottom-3 left-3 grid grid-cols-3 gap-1.5 sm:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {([
          ['left', '◀', 'links', 'col-start-1 row-start-2'],
          ['fwd', '▲', 'vor', 'col-start-2 row-start-1'],
          ['right', '▶', 'rechts', 'col-start-3 row-start-2'],
          ['back', '▼', 'zurück', 'col-start-2 row-start-2'],
        ] as const).map(([key, label, aria, cls]) => (
          <button
            key={key}
            type="button"
            aria-label={aria}
            data-testid={`vollgas-showroom-${key}`}
            className={`${cls} h-14 w-14 rounded-full border border-white/25 bg-black/60 text-lg font-bold active:bg-amber-400/40`}
            onPointerDown={(e) => { e.preventDefault(); TOUCH[key] = true; e.currentTarget.setAttribute('data-pressed', '1'); }}
            onPointerUp={(e) => { TOUCH[key] = false; e.currentTarget.removeAttribute('data-pressed'); }}
            onPointerLeave={(e) => { TOUCH[key] = false; e.currentTarget.removeAttribute('data-pressed'); }}
            onPointerCancel={(e) => { TOUCH[key] = false; e.currentTarget.removeAttribute('data-pressed'); }}
          >{label}</button>
        ))}
      </div>

      {/* Preis und Kaufen, sobald man nah am Auto steht */}
      {shownCar ? (
        <div data-testid="vollgas-showroom-near" className="absolute inset-x-2 bottom-3 z-10 mx-auto max-w-md rounded-xl border border-amber-300/50 bg-black/80 p-3 backdrop-blur sm:inset-x-auto sm:right-4 sm:bottom-4 sm:left-auto">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">{shownCar.vehicleClass}</p>
              <p className="text-lg font-extrabold leading-tight" data-testid="vollgas-showroom-car-name">{shownCar.name}</p>
              <p data-testid="vollgas-showroom-car-values" className="text-xs text-white/70">{shownCar.ps} PS · {formatTopSpeed(shownCar)} · {shownCar.driveLabel} · {shownCar.gearboxLabel}</p>
              <p className="text-[11px] text-white/55">0–100 km/h: {estimateZeroToHundred(shownCar).toFixed(1).replace('.', ',')} s</p>
            </div>
            <p className="font-display text-2xl font-extrabold text-amber-200" data-testid="vollgas-showroom-price">{shownCar.price === 0 ? 'Gratis' : formatMoney(shownCar.price)}</p>
          </div>
          {nearOwned ? (
            <button type="button" data-testid="vollgas-showroom-drive" onClick={() => onDrive(shownCar.id)} className="vg-btn vg-btn-primary mt-2.5 min-h-[46px] w-full text-sm">
              {nearActive ? 'In Garage · Fahren' : 'In Garage stellen und fahren'}
            </button>
          ) : (
            <>
              {nearRequiredStars > 0 && (
                <p
                  data-testid="vollgas-showroom-stars"
                  className="mt-2 rounded-md border px-2 py-1.5 text-[11px] font-bold"
                  style={nearStarShort > 0 ? { borderColor: '#b54b3c', background: '#1a211d', color: '#f3b8a8' } : { borderColor: '#2f6b4b', background: '#1a211d', color: '#9fd3b4' }}
                >
                  {nearStarShort > 0
                    ? `Gesperrt: ab ${nearRequiredStars} Sternen – du hast ${stars}`
                    : `Sterne: ab ${nearRequiredStars} – erfüllt (${stars} ★)`}
                </p>
              )}
              <button type="button" data-testid="vollgas-showroom-buy" disabled={nearShort > 0 || nearStarShort > 0} onClick={() => onBuy(shownCar.id)} className="vg-btn vg-btn-primary mt-2.5 min-h-[46px] w-full text-sm disabled:opacity-45">
                {nearStarShort > 0
                  ? `Ab ${nearRequiredStars} Sternen – du hast ${stars}`
                  : nearShort > 0
                    ? `Es fehlen ${formatMoney(nearShort)}`
                    : `Kaufen · ${formatMoney(shownCar.price)}`}
              </button>
              {nearShort === 0 && (
                <button type="button" data-testid="vollgas-showroom-test" onClick={() => onTestDrive(shownCar.id)} className="vg-btn vg-btn-secondary mt-1.5 min-h-[42px] w-full text-xs">
                  Probefahrt ({TEST_DRIVE_SECONDS} s) starten
                </button>
              )}
            </>
          )}
        </div>
      ) : (
        <div data-testid="vollgas-showroom-hint" className="pointer-events-none absolute bottom-4 left-1/2 z-10 hidden -translate-x-1/2 rounded-full border border-white/15 bg-black/60 px-4 py-1.5 text-xs text-white/75 backdrop-blur sm:block">
          Geh zu einem Auto, um Preis, Kaufen und Probefahrt zu sehen. · {stock.length} Fahrzeuge im Sortiment
        </div>
      )}
    </div>
  );
}
