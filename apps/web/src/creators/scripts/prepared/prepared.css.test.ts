/// <reference types="node" />
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./prepared.css', import.meta.url), 'utf8');

/** Each rule naming the picker's box, a selector and its declarations. */
const rules = [...css.matchAll(/([^{}]*(?:\.se-pick__check|\.se-pick \.nv-check)[^{}]*)\{([^{}]*)\}/gu)];

describe('« Choisir des médias » (recette du 24/12)', () => {
  it('leaves the box to the mouse and the finger, the whole picture ticking it', () => {
    expect(rules.length).toBeGreaterThan(0);
    for (const [, selector, declarations] of rules)
      expect(declarations, selector).not.toMatch(/pointer-events:\s*none/u);
    expect(css).toMatch(/\.se-pick__check:not\(:disabled\)::before \{[^}]*width: 100cqi/u);
  });

  it('keeps the count and « Ajouter » in sight while the pictures scroll', () => {
    expect(css).toMatch(/\.se-dialog__foot \{[^}]*position: sticky/u);
  });
});
