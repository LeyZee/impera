import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

import { withOpening } from './src/opening/page';

/**
 * Stamps the build into the copied `sw.js` (`const VERSION = '…'`): the browser offers « Mettre à jour » only when the
 * bytes of /sw.js change, and a hand-bumped VERSION left every deployment invisible to an app already open. The stamp
 * is a digest of the bundle's file names, which Vite hashes from their content: same code, same worker; new code, new
 * worker and new caches.
 */
function stampServiceWorker(): Plugin {
  let outDir = '';
  let stamp = '';
  return {
    name: 'impera-stamp-sw',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir.startsWith('/')
        ? config.build.outDir
        : join(config.root, config.build.outDir);
    },
    generateBundle(_options, bundle) {
      const names = Object.keys(bundle).sort().join('\n');
      stamp = createHash('sha256').update(names).digest('hex').slice(0, 12);
    },
    closeBundle() {
      const file = join(outDir, 'sw.js');
      const source = readFileSync(file, 'utf8');
      const stamped = source.replace(/const VERSION = '([^']*)';/, (_match, base: string) => {
        return `const VERSION = '${base}-${stamp}';`;
      });
      if (stamped === source) throw new Error('sw.js : la ligne « const VERSION = … » est introuvable.');
      writeFileSync(file, stamped);
    },
  };
}

/** The opening screen, part of the page itself: it paints before the app's stylesheet and code arrive (src/opening). */
function writeOpening(): Plugin {
  const read = (file: string): string =>
    readFileSync(fileURLToPath(new URL(`./src/opening/${file}`, import.meta.url)), 'utf8');
  return {
    name: 'impera-opening',
    transformIndexHtml: {
      order: 'post',
      handler: (page) => withOpening(page, { markup: read('opening.html'), css: read('opening.css') }),
    },
  };
}

export default defineConfig(({ mode }) => {
  // The address the dev server forwards /v1 to, from `.env.development`. It never reaches the bundle: the app always
  // calls `/v1` on its own origin, and in production the web container's nginx forwards it (nginx.conf.template).
  // Outside development (build, preview, tools that load this file) it is absent and the dev proxy is left out.
  const apiTarget = loadEnv(
    mode,
    fileURLToPath(new URL('.', import.meta.url)),
    'VITE_',
  ).VITE_API_PROXY_TARGET;
  return {
    plugins: [react(), tailwindcss(), writeOpening(), stampServiceWorker()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    // The API answers under /v1; proxied so that the session cookie stays first-party (same origin).
    server: { port: 5173, proxy: apiTarget === undefined ? undefined : { '/v1': apiTarget } },
  };
});
