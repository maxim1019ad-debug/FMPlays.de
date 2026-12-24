// echte 3D-Modelle für die Grafikstufen "hoch" und "ultra" (Europa-Krone).
// Alle Dateien liegen lokal unter public/models/europa/ und werden erst geladen,
// wenn eine der beiden Stufen aktiv ist. Quellen und Lizenz: public/models/QUELLEN.md.
import type * as THREE from 'three';
import type {GrafikStufe} from './grafik';

/** Baum-Modelle in fester Reihenfolge (alle CC0, Quaternius "Ultimate Nature"). */
export const MODELL_BAUM_DATEIEN = [
  'models/europa/baum-standard.glb',
  'models/europa/baum-eiche.glb',
  'models/europa/baum-laubbaum.glb',
] as const;

/** Menschen-Modell für die Spielfigur (CC0, Quaternius "Ultimate Modular Men"). */
export const MODELL_FIGUR_DATEI = 'models/europa/spielfigur.glb';

/** Nur die hohen Stufen nutzen echte Modelle; niedrig und mittel bleiben bei den Klötzchen. */
export function nutztModelle(stufe: GrafikStufe): boolean {
  return stufe === 'hoch' || stufe === 'ultra';
}

/** Baumart (0 bis arten-1) für den i-ten Baum, gleichmäßig verteilt. */
export function baumArtFuer(index: number, arten: number): number {
  if (arten <= 0) return 0;
  return ((index % arten) + arten) % arten;
}

/** Zahl der Bäume einer Art, die in den ersten `gesamt` Bäumen stecken. */
export function anzahlFuerArt(gesamt: number, art: number, arten: number): number {
  if (arten <= 0 || art < 0 || art >= arten || gesamt <= 0) return 0;
  return Math.floor((gesamt + arten - 1 - art) / arten);
}

export interface ModellPaket {
  figur: THREE.Group;
  baeume: THREE.Group[];
}

function dateiUrl(pfad: string): string {
  // Im PC-Download-Build stecken die Modelle als Daten-URL im Skript (file:// blockiert fetch).
  const inline = (import.meta.env as Record<string, unknown> | undefined)?.VITE_MODELL_DATEN as
    | Record<string, string>
    | undefined;
  const daten = inline?.[pfad];
  if (typeof daten === 'string' && daten.length > 0) return daten;
  const basis = import.meta.env?.BASE_URL ?? '/';
  return `${basis}${pfad}`;
}

let paketVersprechen: Promise<ModellPaket> | null = null;

/** Lädt alle Modelle einmalig (GLTFLoader wird erst hier nachgeladen) und teilt sich das Ergebnis. */
export function ladeModellPaket(): Promise<ModellPaket> {
  if (paketVersprechen) return paketVersprechen;
  paketVersprechen = (async (): Promise<ModellPaket> => {
    const [{GLTFLoader}, {MeshoptDecoder}] = await Promise.all([
      import('three/examples/jsm/loaders/GLTFLoader.js'),
      import('three/examples/jsm/libs/meshopt_decoder.module.js'),
    ]);
    const lader = new GLTFLoader();
    // Die Kenney- und Quaternius-Dateien sind teils meshopt-komprimiert; der Decoder ist lokal dabei.
    lader.setMeshoptDecoder(MeshoptDecoder);
    const lade = (pfad: string): Promise<THREE.Group> =>
      new Promise((aufloesen, ablehnen) => {
        lader.load(dateiUrl(pfad), (gltf) => aufloesen(gltf.scene), undefined, (fehler) => ablehnen(fehler));
      });
    const [figur, ...baeume] = await Promise.all([
      lade(MODELL_FIGUR_DATEI),
      ...MODELL_BAUM_DATEIEN.map((pfad) => lade(pfad)),
    ]);
    return {figur, baeume};
  })();
  // Bei einem Fehler darf ein späterer Versuch neu laden.
  paketVersprechen.catch(() => {
    paketVersprechen = null;
  });
  return paketVersprechen;
}
