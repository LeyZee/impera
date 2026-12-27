import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./tracking.css', import.meta.url), 'utf8');

describe('the reader and the draft never put words over each other (recette 11/11)', () => {
  it('lets the mode go under a long state rather than under « Reprendre la main »', () => {
    expect(css).toMatch(/\.tr-reader__state \{[^}]*flex-wrap: wrap;/u);
  });

  it('cuts a long state inside its pill on a phone rather than under « Reprendre la main »', () => {
    expect(css).toMatch(/\.tr-reader__state > \.nv-status \{\s*min-width: 0;\s*max-width: 100%;/u);
    expect(css).toMatch(/\.tr-reader__state-label \{[^}]*text-overflow: ellipsis;/u);
  });
});
