import * as THREE from 'three';

/**
 * Baustein F (v0.7): Fremde Spieler als Klötzchen-Figur mit Namen über dem Kopf.
 * Gleiche Blockoptik wie der eigene Avatar, aber in der gewählten Avatar-Farbe.
 */

export interface RemoteFigure {
  group: THREE.Group;
  setPosition(x: number, y: number, z: number): void;
  setYaw(yaw: number): void;
  update(dt: number, moving: boolean, sprint: boolean): void;
  setName(name: string, borderColor: string): void;
  dispose(): void;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function part(
  parent: THREE.Object3D,
  geometry: THREE.BoxGeometry,
  material: THREE.Material,
  size: [number, number, number],
  pos: [number, number, number],
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(size[0], size[1], size[2]);
  mesh.position.set(pos[0], pos[1], pos[2]);
  parent.add(mesh);
  return mesh;
}

export function createRemoteFigure(colorHex: string, name: string): RemoteFigure {
  const group = new THREE.Group();
  group.name = 'remote-player';
  const rig = new THREE.Group();
  group.add(rig);

  const geos: THREE.BoxGeometry[] = [];
  const mats: THREE.MeshLambertMaterial[] = [];
  const geo = () => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    geos.push(g);
    return g;
  };
  const mat = (color: number | string) => {
    const m = new THREE.MeshLambertMaterial({ color });
    mats.push(m);
    return m;
  };

  const skin = mat(0xf2c48d);
  const suit = mat(colorHex);
  const suitDark = mat(colorHex);
  const white = mat(0xe6f6ff);
  const trousers = mat(0x18304d);
  const dark = mat(0x0b1524);
  suitDark.color.copy(new THREE.Color(colorHex).multiplyScalar(0.68));

  const legLeft = new THREE.Group();
  legLeft.position.set(-0.17, 0.72, 0);
  const legRight = new THREE.Group();
  legRight.position.set(0.17, 0.72, 0);
  part(legLeft, geo(), trousers, [0.26, 0.66, 0.3], [0, -0.33, 0]);
  part(legRight, geo(), trousers, [0.26, 0.66, 0.3], [0, -0.33, 0]);
  part(legLeft, geo(), dark, [0.28, 0.14, 0.42], [0, -0.62, 0.06]);
  part(legRight, geo(), dark, [0.28, 0.14, 0.42], [0, -0.62, 0.06]);
  rig.add(legLeft, legRight);

  part(rig, geo(), suit, [0.62, 0.68, 0.36], [0, 1.04, 0]);
  part(rig, geo(), white, [0.64, 0.1, 0.38], [0, 1.2, 0]);

  const armLeft = new THREE.Group();
  armLeft.position.set(-0.44, 1.34, 0);
  const armRight = new THREE.Group();
  armRight.position.set(0.44, 1.34, 0);
  part(armLeft, geo(), suitDark, [0.2, 0.62, 0.26], [0, -0.3, 0]);
  part(armRight, geo(), suitDark, [0.2, 0.62, 0.26], [0, -0.3, 0]);
  part(armLeft, geo(), skin, [0.18, 0.16, 0.24], [0, -0.66, 0]);
  part(armRight, geo(), skin, [0.18, 0.16, 0.24], [0, -0.66, 0]);
  rig.add(armLeft, armRight);

  part(rig, geo(), skin, [0.5, 0.5, 0.5], [0, 1.65, 0]);
  part(rig, geo(), dark, [0.09, 0.09, 0.04], [-0.11, 1.69, 0.255]);
  part(rig, geo(), dark, [0.09, 0.09, 0.04], [0.11, 1.69, 0.255]);
  part(rig, geo(), suitDark, [0.54, 0.14, 0.54], [0, 1.9, -0.01]);

  const shadowGeo = new THREE.CircleGeometry(0.55, 12);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  // Namensschild über dem Kopf.
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 256;
  labelCanvas.height = 72;
  const labelCtx = labelCanvas.getContext('2d');
  const labelTexture = new THREE.CanvasTexture(labelCanvas);
  labelTexture.colorSpace = THREE.SRGBColorSpace;
  labelTexture.minFilter = THREE.LinearFilter;
  labelTexture.magFilter = THREE.LinearFilter;
  const label = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: labelTexture, transparent: true, depthTest: false, depthWrite: false, fog: false }),
  );
  label.position.set(0, 2.75, 0);
  label.scale.set(2.7, 0.76, 1);
  label.renderOrder = 40;
  group.add(label);

  let lastLabelKey = '';
  function drawLabel(text: string, borderColor: string): void {
    const key = `${text}|${borderColor}`;
    if (key === lastLabelKey || !labelCtx) return;
    lastLabelKey = key;
    const w = labelCanvas.width;
    const h = labelCanvas.height;
    labelCtx.clearRect(0, 0, w, h);
    roundRect(labelCtx, 8, 10, w - 16, h - 20, 24);
    labelCtx.fillStyle = 'rgba(8,16,28,0.9)';
    labelCtx.fill();
    labelCtx.lineWidth = 6;
    labelCtx.strokeStyle = borderColor;
    labelCtx.stroke();
    labelCtx.font = '800 34px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    labelCtx.textAlign = 'center';
    labelCtx.textBaseline = 'middle';
    labelCtx.fillStyle = '#f8fafc';
    const shown = text.length > 12 ? `${text.slice(0, 11)}…` : text;
    labelCtx.fillText(shown, w / 2, h / 2 + 1);
    labelTexture.needsUpdate = true;
  }
  drawLabel(name, colorHex);

  let phase = 0;
  let swing = 0;

  return {
    group,
    setPosition: (x, y, z) => {
      group.position.set(x, y, z);
    },
    setYaw: (yaw) => {
      group.rotation.y = yaw;
    },
    update: (dt, moving, sprint) => {
      if (moving) {
        phase += dt * (sprint ? 15.5 : 10.5);
        swing = Math.min(1, swing + dt * 8);
      } else {
        swing = Math.max(0, swing - dt * 8);
      }
      const s = Math.sin(phase);
      const legAmp = sprint ? 1.0 : 0.75;
      const armAmp = sprint ? 0.95 : 0.62;
      legLeft.rotation.x = s * legAmp * swing;
      legRight.rotation.x = -s * legAmp * swing;
      armLeft.rotation.x = -s * armAmp * swing;
      armRight.rotation.x = s * armAmp * swing;
      rig.position.y = Math.abs(Math.cos(phase)) * (sprint ? 0.1 : 0.06) * swing;
    },
    setName: (nextName, borderColor) => drawLabel(nextName, borderColor),
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      labelTexture.dispose();
      (label.material as THREE.SpriteMaterial).dispose();
      group.clear();
    },
  };
}
