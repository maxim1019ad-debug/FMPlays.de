import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import {defineConfig} from 'vite';

// Eigener Build nur fuer die PC-Download-Fassung von Subway Surfers: FM Winter.
// Ergebnis: dist-download/subway/index.html + assets/, laeuft per Doppelklick (file://)
// ohne Server. Der normale Vercel-Build (vite.config.ts) bleibt unveraendert.
const MODELL_DATEIEN = [
  'subway_surfers_characters.glb',
  'subway_surfers_train.glb',
  'free_road_barrier_low-poly_pbr.glb',
];

function ladeModelleAlsDatenUrl(): Record<string, string> {
  const rootDir = import.meta.dirname;
  const daten: Record<string, string> = {};
  for (const datei of MODELL_DATEIEN) {
    const bytes = fs.readFileSync(path.resolve(rootDir, datei));
    daten[`/${datei}`] = `data:model/gltf-binary;base64,${bytes.toString('base64')}`;
  }
  return daten;
}

export default defineConfig(() => {
  const rootDir = import.meta.dirname;
  return {
    base: './',
    publicDir: false,
    define: {
      'import.meta.env.VITE_SUBWAY_MODELL_DATEN': JSON.stringify(ladeModelleAlsDatenUrl()),
      // Im iife-Build (file://) waere import.meta.url leer; new URL(dataUrl, document.baseURI) funktioniert.
      'import.meta.url': 'document.baseURI',
    },
    build: {
      outDir: path.resolve(rootDir, 'dist-download/subway'),
      emptyOutDir: true,
      target: 'es2022',
      modulePreload: false,
      cssCodeSplit: false,
      assetsInlineLimit: 100_000_000,
      rollupOptions: {
        input: {subway: path.resolve(rootDir, 'subway-download.html')},
        output: {
          format: 'iife',
          inlineDynamicImports: true,
          entryFileNames: 'assets/subway.js',
          assetFileNames: 'assets/[name][extname]',
        },
      },
    },
    plugins: [
      tailwindcss(),
      {
        name: 'subway-download-html',
        enforce: 'post',
        transformIndexHtml(html: string): string {
          return html
            .replace(/<script type="module" crossorigin src=/g, '<script defer src=')
            .replace(/<script type="module" src=/g, '<script defer src=')
            .replace(/<link rel="modulepreload"[^>]*>\s*/g, '')
            .replace(/ crossorigin(?=[ >])/g, '');
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const outDir = path.resolve(rootDir, 'dist-download/subway');
          const alteSeite = path.join(outDir, 'subway-download.html');
          const startSeite = path.join(outDir, 'index.html');
          if (fs.existsSync(alteSeite)) fs.renameSync(alteSeite, startSeite);
        },
      },
    ],
  };
});
