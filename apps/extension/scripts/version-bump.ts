/**
 * `pnpm --filter @impera/extension version:bump` (audit des workflows du 06/12, point 6): builds the extension as the
 * build test does, and when it differs from `version-lock.json`, moves the number up by one (the last part) unless it
 * was already raised by hand, then writes the lock. Run it whenever the build test says the extension changed.
 * Run by Node's own type stripping (Node 22.18 and after): no compiler, no import outside Node, wxt and this folder.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'wxt';
import { z } from 'zod';

import { builtFilesOf, fingerprintOf } from '../src/lib/fingerprint.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PACKAGE = join(ROOT, 'package.json');
const LOCK = join(ROOT, 'version-lock.json');

function parts(version: string): number[] {
  return version.split('.').map(Number);
}

function newer(a: string, b: string): boolean {
  const left = parts(a);
  const right = parts(b);
  for (let i = 0; i < 3; i += 1) {
    if ((left[i] ?? 0) !== (right[i] ?? 0)) return (left[i] ?? 0) > (right[i] ?? 0);
  }
  return false;
}

// The test builds without a CRM's address: the sum is of that build, whatever this shell carries.
delete process.env['EXTENSION_CRM_ORIGIN'];
delete process.env['WEB_ORIGIN'];
process.env['NODE_ENV'] = 'production';

const out = mkdtempSync(join(tmpdir(), 'impera-extension-'));
try {
  await build({
    root: ROOT,
    outDir: out,
    logger: { ...console, success: console.log, fatal: console.error, level: 0 },
  });
  const fingerprint = fingerprintOf(builtFilesOf(join(out, 'chrome-mv3')));
  const pkgText = readFileSync(PACKAGE, 'utf8');
  const pkg = z.object({ version: z.string() }).parse(JSON.parse(pkgText));
  const lock = z
    .object({ version: z.string(), fingerprint: z.string() })
    .parse(JSON.parse(readFileSync(LOCK, 'utf8')));

  if (lock.fingerprint === fingerprint && lock.version === pkg.version) {
    console.log(`L'extension n'a pas changé : ${pkg.version}.`);
  } else {
    let version = pkg.version;
    if (!newer(version, lock.version)) {
      const [major = 0, minor = 0, patch = 0] = parts(lock.version);
      version = `${String(major)}.${String(minor)}.${String(patch + 1)}`;
      writeFileSync(PACKAGE, pkgText.replace(`"version": "${pkg.version}"`, `"version": "${version}"`));
    }
    writeFileSync(LOCK, `${JSON.stringify({ version, fingerprint }, null, 2)}\n`);
    console.log(`L'extension passe en ${version}.`);
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
