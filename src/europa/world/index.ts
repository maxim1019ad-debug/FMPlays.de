// Schnittstelle der 3D-Laufwelt von "Europa-Krone" für die Seite /europa.
// Die Seite ruft starteLaufwelt() auf und arbeitet danach nur mit dem zurückgegebenen Laufwelt-Objekt.
import * as THREE from 'three';
import {EUROPA_MAP} from '../lib/mapData';
import {Avatar} from './avatar';
import {Eingabe} from './eingabe';
import {
  FIGUR_RADIUS,
  LAUF_TEMPO,
  SCHWERKRAFT,
  schrittBewegung,
  sprungGeschwindigkeit,
  type EingabeVektor,
  type Kasten,
  type Koerper,
} from './bewegung';
import {
  KAMERA_LERP,
  KAMERA_START_NEIGUNG,
  begrenzeAbstand,
  dreheKamera,
  kameraPosition,
  kameraZiel,
  standardAbstand,
  zoomMitRad,
  type KameraZustand,
  type Vektor3,
} from './kamera';
import {
  WASSER_FARBE,
  WASSER_STRUKTUR,
  WELT_SKALA,
  begrenzeAufKarte,
  erstelleLandPruefer,
  kartenEinheitZuWelt,
  landFlaeche,
  landFarbe,
  landPaletteFarbe,
  lonLatZuWelt,
  normalisiereLandId,
  pruefeFarbe,
  startPunktFuerLand,
  weltMasse,
  weltZuLonLat,
  zeichneKarte,
} from './welt';

export interface LaufweltOptionen {
  /** Land-ID, z. B. "DE" (Groß- oder Kleinschreibung ist egal). */
  landId: string;
  /** Startpunkt (z. B. Hauptstadt); ohne Angabe wird die Hauptstadt des Landes genutzt. */
  startStadt?: {lat: number; lon: number};
  /** Farbe der Figur und des eigenen Landes (#rrggbb). */
  farbe: string;
}

export interface Laufwelt {
  /** Hält die Laufwelt an und räumt alles auf. */
  stoppe(): void;
  /** Wechselt Land und Farbe (Karte und Figur werden neu eingefärbt). */
  setzeLand(landId: string, farbe: string): void;
  /** Setzt die Figur an geografische Koordinaten. */
  springeZu(lat: number, lon: number): void;
  /** Kamera wieder hinter die Figur setzen (Fokus-Knopf). */
  fokus(): void;
  /** Aktuelle Position der Figur in der Welt (für Städte-Labels und Nah-Ring). */
  avatarPosition(): {x: number; z: number};
  /** True, sobald das erste Bild gezeichnet wurde. */
  istBereit(): boolean;
  /** Aktuelle Position der Figur als Längen- und Breitengrad. */
  aktuellePosition(): {lat: number; lon: number};
  /** Kamera der Laufwelt (für Städte-Labels und Antipp-Prüfung). */
  readonly kamera: THREE.Camera;
  /** Wurzel der 3D-Welt (ziele[0] = Szene), an die eigene 3D-Inhalte gehängt werden. */
  readonly ziele: THREE.Object3D[];
}

function istMobil(): boolean {
  if (typeof window === 'undefined') return false;
  const grob = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const klein = Math.min(window.screen?.width ?? 1280, window.screen?.height ?? 720) < 820;
  return grob || klein;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Wassertextur 128 x 128 mit heller, langsam scrollender Struktur. */
function erstelleWasserTextur(breite: number, tiefe: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = WASSER_FARBE;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = WASSER_STRUKTUR;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let reihe = 0; reihe < 5; reihe++) {
      const y0 = 14 + reihe * 26;
      ctx.beginPath();
      for (let px = 0; px <= 128; px += 8) {
        const py = y0 + Math.sin((px / 128) * Math.PI * 2 + reihe * 1.3) * 5;
        if (px === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // Kurze helle Wellenkämme.
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const cx = (i * 53 + 17) % 128;
      const cy = (i * 37 + 9) % 128;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(cx + 8, cy - 4, cx + 16, cy);
      ctx.stroke();
    }
  }
  const textur = new THREE.CanvasTexture(canvas);
  textur.wrapS = THREE.RepeatWrapping;
  textur.wrapT = THREE.RepeatWrapping;
  textur.colorSpace = THREE.SRGBColorSpace;
  // Kachel ~14 m.
  textur.repeat.set((breite * 4) / 14, (tiefe * 4) / 14);
  return textur;
}

/** Zwei Baumscheiben (2-stufige Krone) zu einer Geometrie mit Vertexfarben verbinden. */
function verschmelzeKronen(teile: {geo: THREE.BufferGeometry; farbe: THREE.Color}[]): THREE.BufferGeometry {
  const positionen: number[] = [];
  const normalen: number[] = [];
  const farben: number[] = [];
  for (const teil of teile) {
    const geo = teil.geo.index ? teil.geo.toNonIndexed() : teil.geo;
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      positionen.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (nor) normalen.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      farben.push(teil.farbe.r, teil.farbe.g, teil.farbe.b);
    }
    if (geo !== teil.geo) geo.dispose();
    teil.geo.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positionen, 3));
  if (normalen.length > 0) geo.setAttribute('normal', new THREE.Float32BufferAttribute(normalen, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(farben, 3));
  return geo;
}

interface BaumTeile {
  staemme: THREE.InstancedMesh;
  kronen: THREE.InstancedMesh;
  anzahl: number;
}

/** 900 bis 1500 Bäume, geclustert, nur auf Land und mindestens 4 m von Städten weg. */
function baueBaeume(anzahl: number, staedtePunkte: {x: number; z: number}[]): BaumTeile {
  const rng = mulberry32(20261221);
  const masse = weltMasse();
  const land = erstelleLandPruefer(1024);
  const zentren: {x: number; z: number}[] = [];
  let schutz = 0;
  while (zentren.length < 90 && schutz < 4000) {
    schutz += 1;
    const x = (rng() * 2 - 1) * masse.halbBreite * 0.94;
    const z = (rng() * 2 - 1) * masse.halbTiefe * 0.94;
    if (land(x, z)) zentren.push({x, z});
  }

  const staemme: {x: number; z: number; hoehe: number; breite: number; dreh: number}[] = [];
  // Rund um Städte ein paar Bäume ab 4,5 m Abstand, damit die Nähe nicht leer wirkt.
  for (const stadt of staedtePunkte) {
    for (let i = 0; i < 3 && staemme.length < anzahl; i++) {
      const winkel = rng() * Math.PI * 2;
      const radius = 4.6 + rng() * 4.5;
      const x = stadt.x + Math.cos(winkel) * radius;
      const z = stadt.z + Math.sin(winkel) * radius;
      if (Math.abs(x) > masse.halbBreite - 3 || Math.abs(z) > masse.halbTiefe - 3) continue;
      if (!land(x, z)) continue;
      let zuNah = false;
      for (const s of staedtePunkte) {
        if (Math.hypot(s.x - x, s.z - z) < 4) {
          zuNah = true;
          break;
        }
      }
      if (zuNah) continue;
      const hoehe = 1.8 + rng() * 1.4;
      staemme.push({x, z, hoehe, breite: hoehe * (0.9 + rng() * 0.35), dreh: rng() * Math.PI * 2});
    }
  }
  let versuche = 0;
  while (staemme.length < anzahl && versuche < anzahl * 30 && zentren.length > 0) {
    versuche += 1;
    const zentrum = zentren[Math.floor(rng() * zentren.length)];
    const winkel = rng() * Math.PI * 2;
    const radius = Math.sqrt(rng()) * 20;
    const x = Math.max(-masse.halbBreite + 3, Math.min(masse.halbBreite - 3, zentrum.x + Math.cos(winkel) * radius));
    const z = Math.max(-masse.halbTiefe + 3, Math.min(masse.halbTiefe - 3, zentrum.z + Math.sin(winkel) * radius));
    if (!land(x, z)) continue;
    let zuNah = false;
    for (const s of staedtePunkte) {
      if (Math.hypot(s.x - x, s.z - z) < 4) {
        zuNah = true;
        break;
      }
    }
    if (zuNah) continue;
    const hoehe = 1.8 + rng() * 1.4;
    staemme.push({x, z, hoehe, breite: hoehe * (0.9 + rng() * 0.35), dreh: rng() * Math.PI * 2});
  }

  // Stamm: Zylinder 0,26 hoch; Krone: zwei Kegel bis 1,0 hoch (Weltmassstab über Instanz-Skalierung).
  const stammGeo = new THREE.CylinderGeometry(0.05, 0.075, 0.26, 5);
  stammGeo.translate(0, 0.13, 0);
  const stammMat = new THREE.MeshLambertMaterial({color: 0x5c3d28});
  const untereKrone = new THREE.ConeGeometry(0.28, 0.48, 6);
  untereKrone.translate(0, 0.48, 0);
  const obereKrone = new THREE.ConeGeometry(0.2, 0.34, 6);
  obereKrone.translate(0, 0.83, 0);
  const kronenGeo = verschmelzeKronen([
    {geo: untereKrone, farbe: new THREE.Color('#2b7a30')},
    {geo: obereKrone, farbe: new THREE.Color('#3fa342')},
  ]);
  const kronenMat = new THREE.MeshLambertMaterial({vertexColors: true});

  const stammMesh = new THREE.InstancedMesh(stammGeo, stammMat, Math.max(1, staemme.length));
  const kronenMesh = new THREE.InstancedMesh(kronenGeo, kronenMat, Math.max(1, staemme.length));
  stammMesh.frustumCulled = false;
  kronenMesh.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < staemme.length; i++) {
    const b = staemme[i];
    quat.setFromAxisAngle(up, b.dreh);
    matrix.compose(new THREE.Vector3(b.x, 0, b.z), quat, new THREE.Vector3(b.breite, b.hoehe, b.breite));
    stammMesh.setMatrixAt(i, matrix);
    kronenMesh.setMatrixAt(i, matrix);
  }
  stammMesh.count = staemme.length;
  kronenMesh.count = staemme.length;
  stammMesh.instanceMatrix.needsUpdate = true;
  kronenMesh.instanceMatrix.needsUpdate = true;
  return {staemme: stammMesh, kronen: kronenMesh, anzahl: staemme.length};
}

interface LandNameTeile {
  gruppe: THREE.Group;
  entsorgen: () => void;
}

/** Große weiße Länderschrift flach im Boden (Y = 0,08 m), fett mit schwarzer Kontur. */
function baueLandnamen(): LandNameTeile {
  const gruppe = new THREE.Group();
  gruppe.name = 'landnamen';
  const materialien: THREE.Material[] = [];
  const geometrien: THREE.BufferGeometry[] = [];
  const texturen: THREE.Texture[] = [];
  const font = '900 96px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  for (const land of EUROPA_MAP.countries) {
    const flaeche = landFlaeche(land.path);
    if (!flaeche) continue;
    const bboxW = (flaeche.maxX - flaeche.minX) * WELT_SKALA;
    const bboxH = (flaeche.maxY - flaeche.minY) * WELT_SKALA;
    if (bboxW < 9 || bboxH < 9) continue;
    const text = land.name.toUpperCase();
    const mess = document.createElement('canvas');
    const mctx = mess.getContext('2d');
    if (!mctx) continue;
    mctx.font = font;
    const textBreite = Math.ceil(mctx.measureText(text).width);
    const fontPx = 96;
    const cw = Math.max(16, textBreite + 48);
    const ch = fontPx + 48;
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 16;
    ctx.strokeStyle = '#000000';
    ctx.strokeText(text, cw / 2, ch / 2 + 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, cw / 2, ch / 2 + 2);

    const textur = new THREE.CanvasTexture(canvas);
    textur.colorSpace = THREE.SRGBColorSpace;
    textur.anisotropy = 4;
    const letterH = Math.min(18, Math.max(5, Math.min(bboxW / (text.length * 0.66), bboxH * 0.5)));
    let planeH = letterH * (ch / (fontPx * 0.72));
    let planeW = planeH * (cw / ch);
    if (planeW > bboxW * 1.05) {
      const faktor = (bboxW * 1.05) / planeW;
      planeW *= faktor;
      planeH *= faktor;
    }
    const geo = new THREE.PlaneGeometry(planeW, planeH);
    const mat = new THREE.MeshBasicMaterial({
      map: textur,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    const pos = kartenEinheitZuWelt(flaeche.cx, flaeche.cy);
    mesh.position.set(pos.x, 0.08, pos.z);
    mesh.renderOrder = 1;
    gruppe.add(mesh);
    geometrien.push(geo);
    materialien.push(mat);
    texturen.push(textur);
  }
  return {
    gruppe,
    entsorgen(): void {
      for (const g of geometrien) g.dispose();
      for (const m of materialien) m.dispose();
      for (const t of texturen) t.dispose();
    },
  };
}

export function starteLaufwelt(container: HTMLElement, optionen: LaufweltOptionen): Laufwelt {
  const masse = weltMasse();
  const mobil = istMobil();

  // --- Renderer -------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({antialias: !mobil, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobil ? 1.5 : 2));
  renderer.shadowMap.enabled = false;
  const vorherTouchAction = container.style.touchAction;
  const vorherPosition = container.style.position;
  const vorherOverflow = container.style.overflow;
  if (typeof getComputedStyle === 'function' && getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
  }
  container.style.overflow = 'hidden';
  container.style.touchAction = 'none';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.outline = 'none';
  container.appendChild(renderer.domElement);

  const groesse = (): {w: number; h: number} => ({
    w: Math.max(1, container.clientWidth || window.innerWidth || 800),
    h: Math.max(1, container.clientHeight || window.innerHeight || 600),
  });
  let {w, h} = groesse();
  renderer.setSize(w, h, false);

  // --- Szene, Himmel, Nebel -------------------------------------------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7ec4f2');
  scene.fog = new THREE.Fog(0x9dd0f2, 130, 290);

  const camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 400);

  const hemisphaere = new THREE.HemisphereLight(0xd8efff, 0x5a7052, 1.1);
  scene.add(hemisphaere);
  const sonne = new THREE.DirectionalLight(0xfff6e0, 1.0);
  // Schräg von Süd-West, 45 Grad.
  sonne.position.set(-60, 80, 60);
  scene.add(sonne);

  // --- Wasser (Y = -0,35 m) mit scrollender Struktur -------------------------
  const wasserTextur = erstelleWasserTextur(masse.breite, masse.tiefe);
  const wasserGeo = new THREE.PlaneGeometry(masse.breite * 4, masse.tiefe * 4);
  const wasserMat = new THREE.MeshLambertMaterial({map: wasserTextur});
  const wasser = new THREE.Mesh(wasserGeo, wasserMat);
  wasser.rotation.x = -Math.PI / 2;
  wasser.position.y = -0.35;
  scene.add(wasser);

  // --- Karte als Textur auf dem Boden (Y = 0) -------------------------------
  let landId = normalisiereLandId(optionen.landId);
  let farbe = pruefeFarbe(optionen.farbe, landFarbe(landId));

  const texBreite = mobil ? 1024 : 2048;
  const texHoehe = Math.round((texBreite * masse.tiefe) / masse.breite);
  const canvas = document.createElement('canvas');
  canvas.width = texBreite;
  canvas.height = texHoehe;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Zeichenfläche für die Karte fehlt.');
  // Die Karte nutzt immer die kräftige Länderpalette; `farbe` ist die Figurfarbe.
  zeichneKarte(ctx, texBreite, texHoehe, {landId, farbe: landPaletteFarbe(landId), transparentesWasser: true});

  const kartenTextur = new THREE.CanvasTexture(canvas);
  kartenTextur.colorSpace = THREE.SRGBColorSpace;
  kartenTextur.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  kartenTextur.needsUpdate = true;

  const bodenGeo = new THREE.PlaneGeometry(masse.breite, masse.tiefe, 1, 1);
  const bodenMat = new THREE.MeshLambertMaterial({map: kartenTextur, transparent: true});
  const boden = new THREE.Mesh(bodenGeo, bodenMat);
  boden.rotation.x = -Math.PI / 2;
  scene.add(boden);

  // --- Länderschrift im Boden ------------------------------------------------
  const landnamen = baueLandnamen();
  scene.add(landnamen.gruppe);

  // --- Bäume (InstancedMesh) -------------------------------------------------
  const staedtePunkte = EUROPA_MAP.cities.map((c) => lonLatZuWelt(c.lon, c.lat));
  const baeume = baueBaeume(mobil ? 1000 : 1300, staedtePunkte);
  scene.add(baeume.staemme, baeume.kronen);

  // --- Figur ----------------------------------------------------------------
  const avatar = new Avatar(farbe);
  const start = optionen.startStadt
    ? {lat: optionen.startStadt.lat, lon: optionen.startStadt.lon}
    : startPunktFuerLand(landId);
  const startWelt = lonLatZuWelt(start.lon, start.lat);
  // Die Figur startet etwas südlich der Stadtmitte, damit sie nicht in den Türmen steht.
  const startZ = startWelt.z + 2.8;
  const koerper: Koerper = {x: startWelt.x, y: 0, z: startZ, vy: 0, amBoden: true};
  scene.add(avatar.gruppe);

  // Weicher Blob-Schatten unter dem Avatar (Radius 0,95 m).
  const schattenGeo = new THREE.CircleGeometry(0.95, 24);
  schattenGeo.rotateX(-Math.PI / 2);
  const schattenMat = new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false});
  const avatarSchatten = new THREE.Mesh(schattenGeo, schattenMat);
  avatarSchatten.renderOrder = 2;
  scene.add(avatarSchatten);

  // --- Hindernisse: keine zusätzlichen Kästen mehr (Gebäude stehen in staedte3d) ---
  const kaesten: Kasten[] = [];

  // --- Kamera-Zustand -------------------------------------------------------
  const kameraZustand: KameraZustand = {
    yaw: 0,
    neigung: KAMERA_START_NEIGUNG,
    abstand: standardAbstand(w, h, mobil),
  };
  let nutzerZoom = false;
  // Figur schaut anfangs dorthin, wohin die Kamera blickt.
  avatar.setzeBlick(Math.atan2(-Math.sin(kameraZustand.yaw), -Math.cos(kameraZustand.yaw)));
  let zielGeglaettet: Vektor3 = kameraZiel(koerper);

  // --- Eingabe --------------------------------------------------------------
  const eingabe = new Eingabe({
    container,
    onKameraZiehen: (dx, dy) => {
      const neu = dreheKamera(kameraZustand, dx, dy);
      kameraZustand.yaw = neu.yaw;
      kameraZustand.neigung = neu.neigung;
    },
    onRad: (deltaY) => {
      kameraZustand.abstand = zoomMitRad(kameraZustand.abstand, deltaY);
      nutzerZoom = true;
    },
  });

  // --- Größe ändern ---------------------------------------------------------
  const setzeGroesse = (): void => {
    const neu = groesse();
    w = neu.w;
    h = neu.h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!nutzerZoom) kameraZustand.abstand = standardAbstand(w, h, mobil);
  };
  setzeGroesse();
  let beobachter: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    beobachter = new ResizeObserver(setzeGroesse);
    beobachter.observe(container);
  }
  window.addEventListener('resize', setzeGroesse);

  // --- Hilfsfunktionen für außen -------------------------------------------
  const setzeFigurPosition = (): void => {
    avatar.gruppe.position.set(koerper.x, koerper.y, koerper.z);
    avatarSchatten.position.set(koerper.x, 0.085, koerper.z);
    const schattenSkala = Math.max(0.55, 1 - Math.min(0.45, koerper.y * 0.12));
    avatarSchatten.scale.set(schattenSkala, 1, schattenSkala);
  };
  setzeFigurPosition();

  const sprungGeschw = sprungGeschwindigkeit();
  let bereit = false;
  let aktiv = true;
  let letzteZeit = performance.now();
  let bildId = 0;
  let zeit = 0;

  const neuesBild = (jetzt: number): void => {
    if (!aktiv) return;
    bildId = requestAnimationFrame(neuesBild);
    const dt = Math.min(0.05, Math.max(0, (jetzt - letzteZeit) / 1000));
    letzteZeit = jetzt;
    zeit += dt;

    // Wasser langsam scrollen lassen.
    wasserTextur.offset.x = (wasserTextur.offset.x + dt * 0.012) % 1;
    wasserTextur.offset.y = (wasserTextur.offset.y + dt * 0.007) % 1;

    // Bewegung relativ zur Kamera.
    const eingabeWert: EingabeVektor = eingabe.liesBewegung();
    const springen = eingabe.willSpringen();
    const schritt = schrittBewegung(
      koerper,
      eingabeWert,
      kameraZustand.yaw,
      dt,
      springen,
      kaesten,
      LAUF_TEMPO,
      SCHWERKRAFT,
      sprungGeschw,
    );
    koerper.x = schritt.koerper.x;
    koerper.y = schritt.koerper.y;
    koerper.z = schritt.koerper.z;
    koerper.vy = schritt.koerper.vy;
    koerper.amBoden = schritt.koerper.amBoden;
    // Nicht von der Kartenfläche laufen (dahinter liegt nur Wasser).
    const begrenzt = begrenzeAufKarte(koerper.x, koerper.z, FIGUR_RADIUS + 0.2);
    koerper.x = begrenzt.x;
    koerper.z = begrenzt.z;
    setzeFigurPosition();

    // Figur: Lauf-Animation und Blickrichtung.
    avatar.aktualisiere(dt, schritt.strecke > 0.0004, koerper.amBoden, schritt.blickYaw);

    // Kamera zieht sanft hinterher (Lerp 0,12 pro Bild bei 60 FPS).
    const ziel = kameraZiel(koerper);
    const f = 1 - Math.pow(1 - KAMERA_LERP, Math.min(2.5, dt * 60));
    zielGeglaettet = {
      x: zielGeglaettet.x + (ziel.x - zielGeglaettet.x) * f,
      y: zielGeglaettet.y + (ziel.y - zielGeglaettet.y) * f,
      z: zielGeglaettet.z + (ziel.z - zielGeglaettet.z) * f,
    };
    const cam = kameraPosition(zielGeglaettet, kameraZustand);
    camera.position.set(cam.x, cam.y, cam.z);
    camera.lookAt(zielGeglaettet.x, zielGeglaettet.y, zielGeglaettet.z);

    renderer.render(scene, camera);
    if (!bereit) bereit = true;
  };
  bildId = requestAnimationFrame(neuesBild);

  const laufwelt: Laufwelt = {
    stoppe(): void {
      if (!aktiv) return;
      aktiv = false;
      cancelAnimationFrame(bildId);
      eingabe.stoppe();
      beobachter?.disconnect();
      window.removeEventListener('resize', setzeGroesse);
      avatar.entsorge();
      landnamen.entsorgen();
      for (const mesh of [baeume.staemme, baeume.kronen]) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        mesh.dispose();
      }
      schattenGeo.dispose();
      schattenMat.dispose();
      kartenTextur.dispose();
      wasserTextur.dispose();
      bodenGeo.dispose();
      bodenMat.dispose();
      wasserGeo.dispose();
      wasserMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      container.style.touchAction = vorherTouchAction;
      container.style.overflow = vorherOverflow;
      container.style.position = vorherPosition;
    },

    setzeLand(neuLandId: string, neuFarbe: string): void {
      landId = normalisiereLandId(neuLandId);
      farbe = pruefeFarbe(neuFarbe, landPaletteFarbe(landId));
      zeichneKarte(ctx, texBreite, texHoehe, {landId, farbe: landPaletteFarbe(landId), transparentesWasser: true});
      kartenTextur.needsUpdate = true;
      avatar.setzeFarbe(farbe);
    },

    springeZu(lat: number, lon: number): void {
      const punkt = lonLatZuWelt(lon, lat);
      const begrenzt = begrenzeAufKarte(punkt.x, punkt.z, FIGUR_RADIUS + 0.2);
      koerper.x = begrenzt.x;
      koerper.z = begrenzt.z;
      koerper.y = 0;
      koerper.vy = 0;
      koerper.amBoden = true;
      setzeFigurPosition();
      zielGeglaettet = kameraZiel(koerper);
      const cam = kameraPosition(zielGeglaettet, kameraZustand);
      camera.position.set(cam.x, cam.y, cam.z);
      camera.lookAt(zielGeglaettet.x, zielGeglaettet.y, zielGeglaettet.z);
    },

    fokus(): void {
      kameraZustand.yaw = 0;
      kameraZustand.neigung = KAMERA_START_NEIGUNG;
      zielGeglaettet = kameraZiel(koerper);
    },

    avatarPosition(): {x: number; z: number} {
      return {x: koerper.x, z: koerper.z};
    },

    istBereit(): boolean {
      return bereit;
    },

    aktuellePosition(): {lat: number; lon: number} {
      return weltZuLonLat(koerper.x, koerper.z);
    },

    kamera: camera,
    ziele: [scene],
  };

  return laufwelt;
}

// begrenzeAbstand bleibt als wiederverwendbarer Export der Kamera-Hilfen im Modul verfügbar.
void begrenzeAbstand;
