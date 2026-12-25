/// <reference types="node" />
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/* Read from disk: Vitest empties a stylesheet imported as a module, even with `?raw`. */
const shell = readFileSync(new URL('./shell.css', import.meta.url), 'utf8');
const shellTsx = readFileSync(new URL('./AppShell.tsx', import.meta.url), 'utf8');
const components = readFileSync(
  new URL('../../../../packages/design-system/src/styles/components.css', import.meta.url),
  'utf8',
);

/** The rule of one selector inside a stylesheet's text, from its brace to the next closing one. */
function ruleOf(css: string, from: number, selector: string): string {
  const start = css.indexOf(`${selector} {`, from);
  expect(start, `${selector} is missing`).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf('}', start));
}

describe('the tab bar of the phone over a scrolling page (recette design 12/11)', () => {
  // Charles, 06/12: on a phone what floats is liquid glass; on a computer the rail stays flat (Nuit pro, ADR 0179).
  it('is a glass capsule on a phone, dense enough that no word behind shows between its labels, by day as by night', () => {
    expect(shellTsx).toContain('className="nv-rail nv-glass-bar"');
    const bar = ruleOf(components, components.indexOf('@media (max-width: 820px) {'), '.nv-glass-bar');
    // The blur fades out near its edges: the colour alone must hide the words (relecture Design, 25/12).
    const density = /color-mix\(in srgb, var\(--nv-surface-raised\) (\d+)%, transparent\)/u.exec(bar);
    expect(Number(density?.[1])).toBeGreaterThanOrEqual(90);
    expect(bar).toMatch(/backdrop-filter: blur\(var\(--nv-blur-thick\)\)/u);
    expect(bar).toContain('border-radius: var(--nv-radius-full)');
  });

  it('floats above the edge of the screen, the save bar and the sheets placed over it', () => {
    const phone = shell.indexOf('/* ── Phone:');
    const rail = ruleOf(shell, phone, '  .nv-rail');
    expect(rail).toContain('position: fixed');
    expect(rail).toMatch(/bottom: calc\(var\(--nv-space-3\) \+ env\(safe-area-inset-bottom, 0px\)\)/u);
    expect(shell).toContain('--nv-above-tabbar: calc(12px + 64px + env(safe-area-inset-bottom, 0px));');
  });

  it('stays flat on a computer: the night ground and a hairline, no glass', () => {
    const computer = ruleOf(shell, shell.indexOf('@media (min-width: 821px) {'), '  .nv-rail');
    expect(computer).toContain('background: var(--nv-void)');
    expect(computer).toContain('border-right: 1px solid var(--nv-hairline)');
  });

  // Design, 10/12 and 18/12: the save bar of a sheet, flattened to a see-through plate, let the page read through.
  it('flattens a floating glass of the page onto an opaque surface on a computer, glass on a phone', () => {
    const selector = '.nv-stage .nv-glass.nv-glass--float:not(.nv-glass--thick, .nv-float)';
    const computer = ruleOf(components, components.indexOf('@media (min-width: 821px) {'), `  ${selector}`);
    expect(computer).toContain('background: var(--nv-surface-raised)');
    expect(computer).not.toContain('backdrop-filter');
    const phone = ruleOf(
      components,
      components.indexOf(`@media (max-width: 820px) {\n  ${selector}`),
      `  ${selector}`,
    );
    expect(phone).toContain('var(--nv-glass-thick)');
    expect(phone).toMatch(/backdrop-filter: blur/u);
  });
});
