import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/* The panel's stylesheet, checked on what the DOM tests cannot see (« ok maquette » de Charles le 24/12). */
const css = readFileSync(new URL('./sidepanel.css', import.meta.url), 'utf8');
const view = ['./view.ts', './sheet.ts', './ask-view.ts']
  .map((file) => readFileSync(new URL(file, import.meta.url), 'utf8'))
  .join('\n');

/** The declarations of the first rule whose selector ends with `selector`. */
function rule(selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf('}', start));
}

describe('the copilot panel stylesheet', () => {
  it('keeps « Ensuite » in view and holds the gesture at the foot; who he is and his sheet scroll', () => {
    expect(rule('.cp-next')).toContain('flex: none');
    expect(rule('.cp-scroll')).toContain('overflow-y: auto');
    expect(rule('.cp-act')).toMatch(/position: sticky;[^}]*bottom: 0;/u);
    // Behind it his sheet goes on: it must hide it.
    expect(rule('.cp-act')).toContain('background: var(--nv-void)');
    // Too low a window, or too long a draft: neither may hide who he is.
    expect(css).toMatch(/@container cp \(max-height: 540px\) \{\s*\.cp-act \{\s*position: static;/u);
    expect(css).toMatch(/\.cp-bubbles,\n\.cp-draft__area \{\s*max-height: 40cqh;/u);
  });

  it('gives his desire in ink: no colour of alarm nor of sale on it', () => {
    expect(rule('.cp-heat__fill')).toContain('background: var(--nv-ink)');
    expect(rule('.cp-heat__mark')).toContain('background: var(--nv-ink)');
  });

  it('leaves the neon to the design system’s one button', () => {
    expect(css).not.toContain('--nv-neon');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/iu);
  });

  it('styles nothing the panel does not draw', () => {
    const drawn = new Set(css.match(/(?<=\.)cp-[a-z_-]+/gu) ?? []);
    expect([...drawn].filter((name) => !view.includes(name))).toEqual([]);
  });
});
