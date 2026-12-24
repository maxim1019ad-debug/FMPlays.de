import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const rootDir = import.meta.dirname;
  return {
    // NEXT_PUBLIC_* wird wie VITE_* zur Build-Zeit in den Client eingebettet
    // (z. B. NEXT_PUBLIC_WEBGTA_ADMIN_ONLY für den Web-GTA-Vorabzugang).
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." still resolve in production builds on Vercel.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          for (const entry of fs.readdirSync(rootDir)) {
            if (entry.toLowerCase().endsWith('.glb') || entry.toLowerCase().endsWith('.gltf')) {
              fs.copyFileSync(
                path.resolve(rootDir, entry),
                path.resolve(distDir, entry),
              );
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    build: {
      target: 'es2022',
      rollupOptions: {
        input: {
          // FMPlays-Portal (bestehend) + eigenständige Web-GTA-Seite (/webgta) + Europa-Krone (/europa).
          main: path.resolve(rootDir, 'index.html'),
          'web-gta': path.resolve(rootDir, 'web-gta.html'),
          europa: path.resolve(rootDir, 'europa.html'),
          downloads: path.resolve(rootDir, 'downloads.html'),
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
