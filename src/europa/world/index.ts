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
  KAMERA_ABSTAND,
  KAMERA_START_NEIGUNG,
  dreheKamera,
  folgePunkt,
  kameraPosition,
  kameraZiel,
  zoomMitRad,
  type KameraZustand,
  type Vektor3,
} from './kamera';
import {
  WASSER_FARBE,
  begrenzeAufKarte,
  landFarbe,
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
  /** True, sobald das erste Bild gezeichnet wurde. */
  istBereit(): boolean;
  /** Aktuelle Position der Figur als Längen- und Breitengrad. */
  aktuellePosition(): {lat: number; lon: number};
  /** Kamera der Laufwelt (für Städte-Schilder und Antipp-Prüfung, z. B. erstelleStaedte3d). */
  readonly kamera: THREE.Camera;
  /** Wurzel der 3D-Welt (ziele[0] = Szene), an die eigene 3D-Inhalte gehängt werden. */
  readonly ziele: THREE.Object3D[];
}

interface HindernisAngabe {
  landId: string;
  breite: number;
  tiefe: number;
  hoehe: number;
  farbe: string;
}

/** Ein paar Kästen als Hindernisse, leicht neben den Hauptstädten platziert. */
const HINDERNISSE: HindernisAngabe[] = [
  {landId: 'DE', breite: 2.6, tiefe: 2.6, hoehe: 1.3, farbe: '#9a7b57'},
  {landId: 'FR', breite: 2.2, tiefe: 3.2, hoehe: 1.5, farbe: '#8f8577'},
  {landId: 'ES', breite: 3.0, tiefe: 2.2, hoehe: 1.2, farbe: '#a3815d'},
  {landId: 'IT', breite: 2.4, tiefe: 2.4, hoehe: 1.4, farbe: '#93875f'},
  {landId: 'PL', breite: 2.8, tiefe: 2.4, hoehe: 1.3, farbe: '#8e7c6a'},
  {landId: 'AT', breite: 2.4, tiefe: 2.0, hoehe: 1.6, farbe: '#a08a70'},
  {landId: 'GB', breite: 3.0, tiefe: 2.4, hoehe: 1.2, farbe: '#8b8b93'},
  {landId: 'SE', breite: 2.2, tiefe: 2.2, hoehe: 1.5, farbe: '#989080'},
  {landId: 'UA', breite: 2.8, tiefe: 2.8, hoehe: 1.3, farbe: '#9c8468'},
  {landId: 'GR', breite: 2.4, tiefe: 2.4, hoehe: 1.2, farbe: '#a59a86'},
];

/** Abstand der Hindernisse von der Hauptstadt in Längengraden (ca. 8–9 m). */
const HINDERNIS_ABSTAND_LON = 0.7;

function istMobil(): boolean {
  if (typeof window === 'undefined') return false;
  const grob = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const klein = Math.min(window.screen?.width ?? 1280, window.screen?.height ?? 720) < 820;
  return grob || klein;
}

export function starteLaufwelt(container: HTMLElement, optionen: LaufweltOptionen): Laufwelt {
  const masse = weltMasse();
  const mobil = istMobil();

  // --- Renderer -------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({antialias: !mobil, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
  const himmelFarbe = new THREE.Color('#a9c9e8');
  const scene = new THREE.Scene();
  scene.background = himmelFarbe;
  scene.fog = new THREE.Fog(himmelFarbe, 28, 105);

  const camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 140);

  const hemisphaere = new THREE.HemisphereLight(0xdfeeff, 0x5c6a54, 2.1);
  scene.add(hemisphaere);
  const sonne = new THREE.DirectionalLight(0xfff3dd, 2.3);
  sonne.position.set(45, 85, 30);
  scene.add(sonne);

  // --- Wasser ---------------------------------------------------------------
  const wasserGeo = new THREE.PlaneGeometry(masse.breite * 4, masse.tiefe * 4);
  const wasserMat = new THREE.MeshLambertMaterial({color: new THREE.Color(WASSER_FARBE)});
  const wasser = new THREE.Mesh(wasserGeo, wasserMat);
  wasser.rotation.x = -Math.PI / 2;
  wasser.position.y = -0.08;
  scene.add(wasser);

  // --- Karte als Textur auf dem Boden --------------------------------------
  let landId = normalisiereLandId(optionen.landId);
  let farbe = pruefeFarbe(optionen.farbe, landFarbe(landId));

  const texBreite = mobil ? 1024 : 2048;
  const texHoehe = Math.round((texBreite * masse.tiefe) / masse.breite);
  const canvas = document.createElement('canvas');
  canvas.width = texBreite;
  canvas.height = texHoehe;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Zeichenfläche für die Karte fehlt.');
  zeichneKarte(ctx, texBreite, texHoehe, {landId, farbe});

  const kartenTextur = new THREE.CanvasTexture(canvas);
  kartenTextur.colorSpace = THREE.SRGBColorSpace;
  kartenTextur.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  kartenTextur.needsUpdate = true;

  const bodenGeo = new THREE.PlaneGeometry(masse.breite, masse.tiefe, 1, 1);
  const bodenMat = new THREE.MeshLambertMaterial({map: kartenTextur});
  const boden = new THREE.Mesh(bodenGeo, bodenMat);
  boden.rotation.x = -Math.PI / 2;
  scene.add(boden);

  // --- Hindernis-Kästen -----------------------------------------------------
  const kaesten: Kasten[] = [];
  const kastenGeo = new THREE.BoxGeometry(1, 1, 1);
  const kastenMaterialien: THREE.Material[] = [];
  for (let i = 0; i < HINDERNISSE.length; i++) {
    const angabe = HINDERNISSE[i];
    const stadt = startPunktFuerLand(angabe.landId);
    const lon = stadt.lon + HINDERNIS_ABSTAND_LON;
    if (lon > EUROPA_MAP.view.lonMax - 0.5) continue;
    const punkt = lonLatZuWelt(lon, stadt.lat);
    const mat = new THREE.MeshLambertMaterial({color: new THREE.Color(angabe.farbe)});
    kastenMaterialien.push(mat);
    const mesh = new THREE.Mesh(kastenGeo, mat);
    mesh.scale.set(angabe.breite, angabe.hoehe, angabe.tiefe);
    mesh.position.set(punkt.x, angabe.hoehe / 2, punkt.z);
    scene.add(mesh);
    kaesten.push({
      x: punkt.x,
      z: punkt.z,
      halbX: angabe.breite / 2,
      halbZ: angabe.tiefe / 2,
      unten: 0,
      oben: angabe.hoehe,
    });
  }

  // --- Figur ----------------------------------------------------------------
  const avatar = new Avatar(farbe);
  const start = optionen.startStadt
    ? {lat: optionen.startStadt.lat, lon: optionen.startStadt.lon}
    : startPunktFuerLand(landId);
  const startWelt = lonLatZuWelt(start.lon, start.lat);
  const koerper: Koerper = {x: startWelt.x, y: 0, z: startWelt.z, vy: 0, amBoden: true};
  scene.add(avatar.gruppe);

  // --- Kamera-Zustand -------------------------------------------------------
  const kameraZustand: KameraZustand = {yaw: 0, neigung: KAMERA_START_NEIGUNG, abstand: KAMERA_ABSTAND};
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
  };
  setzeFigurPosition();

  const sprungGeschw = sprungGeschwindigkeit();
  let bereit = false;
  let aktiv = true;
  let letzteZeit = performance.now();
  let bildId = 0;

  const neuesBild = (jetzt: number): void => {
    if (!aktiv) return;
    bildId = requestAnimationFrame(neuesBild);
    const dt = Math.min(0.05, Math.max(0, (jetzt - letzteZeit) / 1000));
    letzteZeit = jetzt;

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

    // Kamera zieht sanft hinterher.
    const ziel = kameraZiel(koerper);
    zielGeglaettet = folgePunkt(zielGeglaettet, ziel, dt, 12);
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
      for (const mat of kastenMaterialien) mat.dispose();
      kastenGeo.dispose();
      kartenTextur.dispose();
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
      farbe = pruefeFarbe(neuFarbe, landFarbe(landId));
      zeichneKarte(ctx, texBreite, texHoehe, {landId, farbe});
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
      // Blick sofort nachziehen, damit die Kamera nicht quer über die Karte fliegt.
      const cam = kameraPosition(zielGeglaettet, kameraZustand);
      camera.position.set(cam.x, cam.y, cam.z);
      camera.lookAt(zielGeglaettet.x, zielGeglaettet.y, zielGeglaettet.z);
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
