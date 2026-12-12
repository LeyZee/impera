import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * What the built extension is, as one sum (audit des workflows du 06/12, point 6; recette du 04/12, L11-02): an unpacked
 * extension never updates itself, so the popup's « Nouvelle version » is the team's only warning, and it only works if
 * the number moves each time the extension does. The build test compares this sum with `version-lock.json`: a new sum
 * under the same number fails, so a change can no longer ship without one.
 *
 * The manifest's own `version` is left out (the number must not change the sum it is checked against), and a text
 * file's line ends are read as `\n`, so a checkout on Windows sums like one on Linux. Node only: never bundled.
 */

export interface BuiltFile {
  /** Its path in the built folder, with `/`. */
  readonly path: string;
  readonly content: Uint8Array;
}

const TEXT = /\.(?:js|mjs|css|html|json|svg|txt|map)$/u;
const MANIFEST = 'manifest.json';

function withoutVersion(content: Uint8Array): Uint8Array {
  const parsed: unknown = JSON.parse(new TextDecoder().decode(content));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return content;
  const kept = Object.fromEntries(
    Object.entries(parsed).filter(([key]) => key !== 'version' && key !== 'version_name'),
  );
  return new TextEncoder().encode(JSON.stringify(kept));
}

function normalised(file: BuiltFile): Uint8Array {
  const content = file.path === MANIFEST ? withoutVersion(file.content) : file.content;
  if (!TEXT.test(file.path)) return content;
  return new TextEncoder().encode(new TextDecoder().decode(content).replace(/\r\n/gu, '\n'));
}

/** The sum of a built extension: every file by its path, in path order. */
export function fingerprintOf(files: readonly BuiltFile[]): string {
  const hash = createHash('sha256');
  for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    hash.update(file.path);
    hash.update('\0');
    hash.update(normalised(file));
    hash.update('\0');
  }
  return hash.digest('hex');
}

/** Every file of a built folder, by its path inside it. */
export function builtFilesOf(dir: string): BuiltFile[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const full = join(entry.parentPath, entry.name);
      return { path: relative(dir, full).split(sep).join('/'), content: readFileSync(full) };
    });
}
