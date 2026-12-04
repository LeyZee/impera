/// <reference types="node" />
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/*
 * Recette L05-127: Comptes Reveal used `rv-row`, a class the review card's sheet also styles (flex, wrap). That sheet
 * loads on Aujourd'hui, so it overrode the screen's grid. Read from disk: Vitest empties an imported sheet.
 */
const read = (path: string): string =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');

/** Every class a sheet names in its selectors. */
function classesOf(sheet: string): Set<string> {
  const found = new Set<string>();
  for (const rule of sheet.matchAll(/([^{}]+)\{/gu)) {
    for (const name of (rule[1] ?? '').matchAll(/\.([a-z][\w-]*)/gu))
      if (name[1] !== undefined) found.add(name[1]);
  }
  return found;
}

describe('team.css and review.css (recette L05-127)', () => {
  it('share no class, so neither sheet reshapes the other’s rows', () => {
    const review = classesOf(read('../../review/review.css'));
    const team = [...classesOf(read('./team.css'))].filter(
      (name) => review.has(name) && !name.startsWith('nv-'),
    );
    expect(team).toEqual([]);
  });
});
