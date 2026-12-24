import fs from 'node:fs';
import path from 'node:path';
import {defineConfig} from 'vite';

// Eigener Build nur fuer die PC-Download-Fassung von Europa-Krone.
// Ergebnis: dist-download/index.html + assets/, laeuft per Doppelklick (file://)
// ohne Server. Der normale Vercel-Build (vite.config.ts) bleibt unveraendert.
const MODELL_DATEIEN = [
  'models/europa/baum-standard.glb',
  'models/europa/baum-eiche.glb',
  'models/europa/baum-laubbaum.glb',
  'models/europa/spielfigur.glb',
];

function ladeModelleAlsDatenUrl(): Record<string, string> {
  const rootDir = import.meta.dirname;
  const daten: Record<string, string> = {};
  for (const pfad of MODELL_DATEIEN) {
    const bytes = fs.readFileSync(path.resolve(rootDir, 'public', pfad));
    daten[pfad] = `data:model/gltf-binary;base64,${bytes.toString('base64')}`;
  }
  return daten;
}

export default defineConfig(() => {
  const rootDir = import.meta.dirname;
  return {
    base: './',
    publicDir: false,
    define: {
      // Im Download-Build stecken die Modelle als Daten-URL im Skript,
      // weil Browser fetch()/XHR auf file:// blockieren.
      'import.meta.env.VITE_MODELL_DATEN': JSON.stringify(ladeModelleAlsDatenUrl()),
      'import.meta.env.VITE_DOWNLOAD_FASSUNG': JSON.stringify('1'),
    },
    build: {
      outDir: path.resolve(rootDir, 'dist-download'),
      emptyOutDir: true,
      target: 'es2022',
      modulePreload: false,
      cssCodeSplit: false,
      assetsInlineLimit: 100_000_000,
      rollupOptions: {
        input: {index: path.resolve(rootDir, 'europa.html')},
        output: {
          format: 'iife',
          inlineDynamicImports: true,
          entryFileNames: 'assets/europa.js',
          assetFileNames: 'assets/[name][extname]',
        },
      },
    },
    plugins: [
      {
        name: 'europa-download-html',
        enforce: 'post',
        transformIndexHtml(html: string): string {
          return html
            .replace(/<script type="module" crossorigin src=/g, '<script defer src=')
            .replace(/<script type="module" src=/g, '<script defer src=')
            .replace(/<link rel="modulepreload"[^>]*>\s*/g, '')
            .replace(/ crossorigin(?=[ >])/g, '')
            .replace(/href="\/manifest-europa\.webmanifest"/g, 'href="./manifest-europa.webmanifest"')
            .replace(/href="\/icons\//g, 'href="./icons/')
            .replace(/href="\/download"/g, 'href="https://fmplays.de/downloads"')
            .replace(/href="\/"/g, 'href="https://fmplays.de/"');
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const outDir = path.resolve(rootDir, 'dist-download');
          const alteSeite = path.join(outDir, 'europa.html');
          const startSeite = path.join(outDir, 'index.html');
          if (fs.existsSync(alteSeite)) fs.renameSync(alteSeite, startSeite);
          // Icons, Manifest, Service Worker und Modelle fuer den Offline-Ordner bereitstellen.
          // (Modelle stecken zusaetzlich als Daten-URL im Skript, damit sie auf file:// laden.)
          const publicDir = path.resolve(rootDir, 'public');
          const kopien: Array<[string, string]> = [
            ['manifest-europa.webmanifest', 'manifest-europa.webmanifest'],
            ['sw-europa.js', 'sw-europa.js'],
            ['models/QUELLEN.md', 'models/QUELLEN.md'],
          ];
          for (const datei of fs.readdirSync(path.join(publicDir, 'icons'))) {
            if (datei.startsWith('europa-')) kopien.push([`icons/${datei}`, `icons/${datei}`]);
          }
          for (const datei of fs.readdirSync(path.join(publicDir, 'models', 'europa'))) {
            kopien.push([`models/europa/${datei}`, `models/europa/${datei}`]);
          }
          for (const [von, nach] of kopien) {
            const ziel = path.join(outDir, nach);
            fs.mkdirSync(path.dirname(ziel), {recursive: true});
            fs.copyFileSync(path.join(publicDir, von), ziel);
          }
        },
      },
    ],
  };
});
