/// <reference types="node" />
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/* Read from disk: Vitest empties a stylesheet imported as a module, even with `?raw`. */
const css = readFileSync(new URL('./shell.css', import.meta.url), 'utf8');

describe('the quiet hours on a phone (Design, 24/12)', () => {
  it('lets « De 22 h à 8 h » hold on one line, « le lendemain » alone going under', () => {
    expect(css).toMatch(/\.nv-notif__hours \{\s*display: flex;\s*flex-wrap: wrap;/u);
    expect(css).not.toContain('nv-notif__end');
  });
});
