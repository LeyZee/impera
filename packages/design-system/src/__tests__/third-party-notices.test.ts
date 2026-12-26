import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { LUCIDE_NOTICE, noticesText, packageDirOf, thirdPartyNotices } from '../third-party-notices';

const geist = dirname(createRequire(import.meta.url).resolve('@fontsource-variable/geist/package.json'));

/** What one pass of the build writes, for a plugin and the modules it bundled. */
function passOf(plugin: ReturnType<typeof thirdPartyNotices>, moduleIds: readonly string[]): string {
  const written: string[] = [];
  plugin.generateBundle.handler.call(
    { emitFile: ({ source }) => written.push(source) },
    {},
    { 'main.js': { type: 'chunk', moduleIds } },
  );
  return written.join('');
}

describe('third-party notices', () => {
  it('finds the package of a bundled file, through pnpm and with a scope', () => {
    expect(packageDirOf('/r/node_modules/.pnpm/zod@4/node_modules/zod/v4/core.js')).toBe(
      '/r/node_modules/.pnpm/zod@4/node_modules/zod',
    );
    expect(packageDirOf('/r/node_modules/@scope/lib/index.js')).toBe('/r/node_modules/@scope/lib');
    expect(packageDirOf('C:\\r\\node_modules\\clsx\\index.js')).toBe('C:/r/node_modules/clsx');
  });

  it('leaves our own code out', () => {
    expect(packageDirOf('/r/apps/web/src/main.tsx')).toBeNull();
    expect(packageDirOf('/r/node_modules/.vite/deps/x.js')).toBeNull();
  });

  it('writes the whole licence of a bundled font, without its version', () => {
    const text = passOf(thirdPartyNotices({ from: import.meta.url }), [join(geist, 'index.css')]);
    expect(text.startsWith('\uFEFFImpera')).toBe(true);
    expect(text).toContain('@fontsource-variable/geist (OFL-1.1)');
    expect(text).toContain('SIL OPEN FONT LICENSE');
  });

  it('keeps what an earlier pass of the same build contained', () => {
    const plugin = thirdPartyNotices({ from: import.meta.url, copied: [LUCIDE_NOTICE] });
    passOf(plugin, [join(geist, 'index.css')]);
    const last = passOf(plugin, ['/r/apps/extension/src/background.ts']);
    expect(last).toContain('@fontsource-variable/geist');
    expect(last).toContain('Lucide');
  });

  it('sorts the notices and stays readable without a licence file', () => {
    const text = noticesText([
      { name: 'b (MIT)', text: 'B' },
      { name: 'a (MIT)', text: '' },
    ]);
    expect(text.indexOf('a (MIT)')).toBeLessThan(text.indexOf('b (MIT)'));
  });
});
