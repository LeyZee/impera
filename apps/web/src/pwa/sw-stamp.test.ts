/*
 * The build stamps /sw.js (vite.config.ts, `stampServiceWorker`): the browser announces a new worker, and the app offers
 * « Mettre à jour », only when the bytes of /sw.js change. A hand-bumped VERSION left every deployment invisible to an
 * app already open (a PWA kept on the phone, a tab kept all shift).
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'vite';
import { expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));

async function swOfBuild(release: string): Promise<string> {
  const out = mkdtempSync(join(tmpdir(), 'impera-sw-stamp-'));
  process.env['VITE_RELEASE'] = release;
  try {
    await build({ root, logLevel: 'silent', build: { outDir: out, emptyOutDir: true } });
    return readFileSync(join(out, 'sw.js'), 'utf8');
  } finally {
    rmSync(out, { recursive: true, force: true });
    delete process.env['VITE_RELEASE'];
  }
}

it('stamps the worker with the bundle: a new bundle brings a new worker, the same bundle the same one', async () => {
  const first = await swOfBuild('release-a');
  const again = await swOfBuild('release-a');
  const next = await swOfBuild('release-b');
  expect(first).toMatch(/const VERSION = 'v\d+-[0-9a-f]{12}';/);
  // The build's scripts and its one stylesheet, for the worker to copy.
  expect(first).toMatch(/const FILES = \["\/assets\/[^\]]+\.js"[^\]]*\];/);
  expect(first.match(/"\/assets\/[^"]+\.css"/g)).toHaveLength(1);
  expect(again).toBe(first);
  expect(next).not.toBe(first);
  expect(first).not.toBe(readFileSync(join(root, 'public/sw.js'), 'utf8'));
}, 180_000);
