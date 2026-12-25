/// <reference types="node" />
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/* Read from disk: Vitest empties an imported sheet. */
const css = readFileSync(new URL('./workshop.css', import.meta.url), 'utf8');

describe('the fields of a stage, no control of the system (ADM-16)', () => {
  it('hides the browser’s arrows of « Durée »', () => {
    expect(css).toMatch(
      /\.stw-seconds::-webkit-inner-spin-button,\s*\.stw-seconds::-webkit-outer-spin-button \{[^}]*-webkit-appearance: none;/u,
    );
    expect(css).toMatch(/\.stw-seconds \{[^}]*appearance: textfield;/u);
  });
});
