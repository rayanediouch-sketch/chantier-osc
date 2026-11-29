import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, statSync, copyFileSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Injecte dans sw.js la liste de TOUS les fichiers construits : l'application entière est disponible hors connexion. */
function serviceWorker(): Plugin {
  return {
    name: 'sw-precache', apply: 'build',
    closeBundle() {
      // Lecture des bons : moteur et langue française copiés depuis node_modules, servis par l'application elle-même.
      mkdirSync('dist/ocr', { recursive: true });
      for (const [from, to] of [
        ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
        ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
        ['@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz', 'fra.traineddata.gz'],
        ['tesseract.js-core/LICENSE', 'LICENCE-tesseract.txt'],
      ]) copyFileSync(join('node_modules', from), join('dist/ocr', to));
      const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
      const files = walk('dist').map((f) => relative('dist', f).replace(/\\/g, '/')).filter((f) => f !== 'sw.js').sort();
      const hash = createHash('sha256');
      files.forEach((f) => hash.update(f).update(readFileSync(join('dist', f))));
      const sw = readFileSync('dist/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(['./', ...files.map((f) => `./${f}`)]));
      writeFileSync('dist/sw.js', sw);
    },
  };
}

/** Politique de sécurité ajoutée à la version publiée : le navigateur bloque tout envoi vers un autre serveur. */
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' blob: data:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'none'";
const csp = (): Plugin => ({ name: 'csp', apply: 'build', transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }] });

export default defineConfig({
  base: './', // fonctionne à la racine comme dans un sous-dossier (GitHub Pages)
  plugins: [react(), tailwindcss(), csp(), serviceWorker()],
  build: { chunkSizeWarningLimit: 700 },
  test: { include: ['tests/**/*.test.ts'] },
} as any);
