/// <reference types="node" />
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/* Read from disk: Vitest empties a stylesheet imported as a module, even with `?raw`. */
const css = readFileSync(new URL('./shell.css', import.meta.url), 'utf8');

describe('the tab bar of the phone over a scrolling page (recette design 12/11)', () => {
  // Nuit pro: a flat bar, opaque, a hairline above it (ADR 0179).
  it('is opaque, so no word behind shows between its labels, by day as by night', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 820px) {'));
    expect(phone).toMatch(/border-top: 1px solid var\(--nv-hairline\);\s+background: var\(--nv-void\);/u);
  });
});
