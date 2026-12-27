/*
 * src/styles.ts fixes the order of the app's one stylesheet. A sheet a screen imports and the list forgets would be
 * placed by the bundler instead, after or before others according to how screens are loaded.
 */
import { expect, it } from 'vitest';

import styles from './styles.ts?raw';

const sources = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}', '!./styles.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** `./a/b.tsx` importing `../c.css` or `@/c.css` names a sheet from `src/`. */
function sheetOf(file: string, specifier: string): string {
  if (specifier.startsWith('@/')) return `./${specifier.slice(2)}`;
  return `./${new URL(specifier, new URL(file, 'file:///src/')).pathname.slice('/src/'.length)}`;
}

it('lists every stylesheet the app imports', () => {
  const listed = new Set([...styles.matchAll(/^import '(\.\/[^']+\.css)';$/gm)].map((match) => match[1]));
  const imported = Object.entries(sources).flatMap(([file, source]) =>
    [...source.matchAll(/^import '([^']+\.css)';$/gm)].map((match) => sheetOf(file, match[1] ?? '')),
  );
  expect(imported.length).toBeGreaterThan(100);
  expect([...new Set(imported)].filter((sheet) => !listed.has(sheet))).toEqual([]);
});
