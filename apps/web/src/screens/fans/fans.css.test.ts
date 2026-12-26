/// <reference types="node" />
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/*
 * Recette 24/12: her list of fans has no avatar. Left to the brick's three columns, the wait (« attend, 1 j ») was
 * written over who answers him. Read from disk: Vitest empties a stylesheet imported as a module.
 */
const css = readFileSync(new URL('./fans.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
const body = (selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].find((match) => match[1]?.trim() === selector)?.[2] ?? '';

describe('the rows of her list of fans', () => {
  it('are two columns: his name shrinks, the wait keeps its place', () => {
    expect(body('.fa-list > li > *')).toContain('grid-template-columns: minmax(0, 1fr) auto');
  });

  it('say who answers him whole, on a second line when the list is narrow', () => {
    expect(body('.fa-list .fa-who')).toContain('white-space: normal');
  });
});
