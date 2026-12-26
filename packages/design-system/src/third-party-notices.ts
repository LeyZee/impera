import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/**
 * The notices the libraries and fonts ask for, written beside what ships them (ADR 0214): `licences.txt`, in the CRM's
 * files and in the extension's folder. The list is read from the bundle itself, so a new dependency joins it alone.
 */
export const NOTICES_FILE = 'licences.txt';

/** The licence of what is copied by hand, which no bundle can name: the extension's icons are drawn after Lucide. */
export const LUCIDE_NOTICE = {
  name: 'Lucide',
  text: readFileSync(new URL('../licences/lucide.txt', import.meta.url), 'utf8').trim(),
};

interface Notice {
  readonly name: string;
  readonly text: string;
}

/** What the plugin reads of a bundle: Vite's own types stay in the apps. */
type Output =
  | { readonly type: 'chunk'; readonly moduleIds: readonly string[] }
  | { readonly type: 'asset'; readonly originalFileNames: readonly string[] };

interface Emitter {
  emitFile(file: { type: 'asset'; fileName: string; source: string }): unknown;
}

/** The folder of the package a bundled file comes from; null for our own code and for a bundler's virtual module. */
export function packageDirOf(file: string): string | null {
  const path = file.replaceAll('\\', '/').replace(/^\0/, '');
  const at = path.lastIndexOf('/node_modules/');
  if (at === -1) return null;
  const root = path.slice(0, at + '/node_modules/'.length);
  const name = /^(@[^/]+\/[^/]+|[^/@][^/]*)/.exec(path.slice(root.length))?.[0];
  return name === undefined || name.startsWith('.') ? null : root + name;
}

/** One package's notice. The file is public: it names no version. Without a licence file, the name and the licence stay. */
function noticeOf(dir: string): Notice {
  const manifest: unknown = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const field = (key: string): string => {
    const value: unknown =
      typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, key) : undefined;
    return typeof value === 'string' ? value : '';
  };
  const file = readdirSync(dir).find((name) => /^(licen[cs]e|copying)/i.test(name));
  return {
    name: `${field('name')} (${field('license')})`,
    text: file === undefined ? '' : readFileSync(join(dir, file), 'utf8').trim(),
  };
}

export function noticesText(notices: readonly Notice[]): string {
  const rule = '-'.repeat(80);
  // The server names no charset for a text file: the mark at the start says UTF-8, or the accents break.
  return [
    '\uFEFFImpera contient les bibliothèques et les polices ci-dessous. Chacune garde sa licence.',
    ...[...notices]
      .sort((a, b) => a.name.localeCompare(b.name, 'en'))
      .map(({ name, text }) => [rule, name, ...(text === '' ? [] : ['', text])].join('\n')),
    '',
  ].join('\n\n');
}

interface NoticesPlugin {
  readonly name: string;
  readonly apply: 'build';
  readonly generateBundle: {
    readonly order: 'post';
    handler(this: Emitter, options: unknown, bundle: Readonly<Record<string, Output>>): void;
  };
}

interface Options {
  /** The app's own file (`import.meta.url`), from which `packages` are resolved. */
  readonly from: string;
  /** Packages whose code ends in the output without the bundler naming them, such as Tailwind's stylesheet. */
  readonly packages?: readonly string[];
  readonly copied?: readonly Notice[];
}

/**
 * The Vite plugin. The extension is built in several passes that share one folder: call this once and give the same
 * plugin to every pass, so that the last one writes what they all contain.
 */
export function thirdPartyNotices({ from, packages = [], copied = [] }: Options): NoticesPlugin {
  const resolve = createRequire(from).resolve;
  const dirs = new Set(packages.map((name) => dirname(resolve(`${name}/package.json`))));
  return {
    name: 'impera-third-party-notices',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        for (const output of Object.values(bundle))
          for (const file of output.type === 'chunk' ? output.moduleIds : output.originalFileNames) {
            const dir = packageDirOf(file);
            if (dir !== null && existsSync(join(dir, 'package.json'))) dirs.add(dir);
          }
        const byName = new Map(
          [...[...dirs].map(noticeOf), ...copied].map((notice) => [notice.name, notice]),
        );
        this.emitFile({ type: 'asset', fileName: NOTICES_FILE, source: noticesText([...byName.values()]) });
      },
    },
  };
}
