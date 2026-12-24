/// <reference types="node" />
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

// Read from disk: Vitest empties a stylesheet imported as a module, even with `?raw`.
const css = readFileSync(new URL('./playground.css', import.meta.url), 'utf8');

/** The body of the first `@media (max-width: <px>px)` block, braces balanced. */
function mediaBlock(maxWidth: number): string {
  const start = css.indexOf(`@media (max-width: ${String(maxWidth)}px)`);
  if (start === -1) return '';
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  return '';
}

/** The declarations of one rule inside a block. */
function rule(block: string, selector: string): string {
  const at = block.indexOf(`${selector} {`);
  if (at === -1) return '';
  return block.slice(block.indexOf('{', at) + 1, block.indexOf('}', at));
}

describe('playground layout on a phone (390 px)', () => {
  it('puts « Pourquoi » under the conversation, in its one column', () => {
    const phone = mediaBlock(820);
    expect(rule(phone, '.pg-side')).toContain('display: contents');
    expect(rule(phone, '.pg-main')).toContain('order: 1');
    expect(rule(phone, '.pg-why')).toContain('order: 2');
  });

  it('names the persona in the header, the bar that names it being hidden (M13)', () => {
    // Wider, the bar says it: the header does not repeat it.
    expect(css).toMatch(/\.pg-top__persona,\s*\.pg-top__btn svg \{\s*display: none;/u);
    const phone = mediaBlock(820);
    expect(phone).toMatch(/\.pg-setup,\s*\.pg-bar \{\s*display: none;/u);
    expect(rule(phone, '.pg-top__t .pg-top__persona')).toContain('display: block');
  });
});
