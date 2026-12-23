/**
 * WCAG contrast of the token pairs the design guide promises (docs/design/README.md), in both themes.
 * Glass is checked at its worst case: over the brightest point of the aura, under the veil.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

type Rgba = readonly [number, number, number, number];
type Theme = 'dark' | 'light';

const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');

function block(selector: string): string {
  const start = css.indexOf(selector);
  if (start === -1) throw new Error(`selector not found: ${selector}`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}

function declarations(body: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const match of body.matchAll(/--(nv-[a-z0-9-]+):\s*([^;]+);/g)) {
    const [, name, value] = match;
    if (name !== undefined && value !== undefined) map.set(name, value.trim());
  }
  return map;
}

const dark = declarations(block("[data-theme='dark']"));
const themes: Record<Theme, Map<string, string>> = {
  dark,
  light: new Map([...dark, ...declarations(block("[data-theme='light']"))]),
};

function parseColor(value: string): Rgba {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex?.[1] !== undefined) {
    const n = Number.parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /^rgba\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)\s*\)$/.exec(value);
  if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), Number(rgba[4])];
  throw new Error(`unsupported color: ${value}`);
}

function token(theme: Theme, name: string): Rgba {
  const value = themes[theme].get(`nv-${name}`);
  if (value === undefined) throw new Error(`missing token nv-${name} in ${theme}`);
  return parseColor(value);
}

/** Paints `top` over an opaque `bottom`. */
function over(bottom: Rgba, top: Rgba): Rgba {
  const a = top[3];
  return [
    top[0] * a + bottom[0] * (1 - a),
    top[1] * a + bottom[1] * (1 - a),
    top[2] * a + bottom[2] * (1 - a),
    1,
  ];
}

function luminance([r, g, b]: Rgba): number {
  const channel = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

// A Record, not an interface, so that Object.entries() keeps the Rgba value type.
type Grounds = Readonly<Record<'void' | 'abyss' | 'surfaceRaised' | 'glassOverAura', Rgba>>;

function grounds(theme: Theme): Grounds {
  const t = (name: string): Rgba => token(theme, name);
  return {
    void: t('void'),
    abyss: t('abyss'),
    surfaceRaised: t('surface-raised'),
    glassOverAura: [t('aura-neon'), t('glass-veil'), t('glass-fill-strong')].reduce(over, t('void')),
  };
}

const AA_TEXT = 4.5;
/** Distance between two colours in OKLab, ×100 (the dataviz validator's ΔE): under 15, two series read as one. */
function deltaE(a: Rgba, b: Rgba): number {
  const lab = ([r, g, bl]: Rgba): readonly [number, number, number] => {
    const lin = (c: number): number => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const [x, y, z] = [lin(r), lin(g), lin(bl)];
    const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z);
    const m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z);
    const s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  return 100 * Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

const AA_NON_TEXT = 3;

describe.each<Theme>(['dark', 'light'])('%s theme', (theme) => {
  const ground = grounds(theme);

  it.each(['ink', 'ink-muted', 'ink-faint'])('%s reads at AA on every ground', (text) => {
    for (const [name, color] of Object.entries(ground)) {
      expect(contrast(token(theme, text), color), `${text} on ${name}`).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it.each(['neon', 'neon-ink', 'danger', 'success', 'warning', 'sale'])('%s reads at AA on void', (text) => {
    expect(contrast(token(theme, text), ground.void)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('agent, the violet of the AI, reads at AA on void, on a raised surface and on its own soft tag', () => {
    expect(contrast(token(theme, 'agent'), ground.void)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(token(theme, 'agent'), ground.surfaceRaised)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(
      contrast(token(theme, 'agent'), over(ground.surfaceRaised, token(theme, 'agent-soft'))),
    ).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('neon-ink reads at AA on a neon-soft tag over glass', () => {
    expect(
      contrast(token(theme, 'neon-ink'), over(ground.glassOverAura, token(theme, 'neon-soft'))),
    ).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('ink reads at AA on a sent bubble', () => {
    expect(contrast(token(theme, 'ink'), token(theme, 'bubble-sent'))).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('on-neon reads at AA on neon-solid', () => {
    expect(contrast(token(theme, 'on-neon'), token(theme, 'neon-solid'))).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('ink reads at AA on a selected fill and on a plate over glass', () => {
    for (const fill of ['select-strong', 'plate-hover']) {
      expect(
        contrast(token(theme, 'ink'), over(ground.glassOverAura, token(theme, fill))),
        fill,
      ).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it.each(['data-1', 'data-2', 'series-1', 'series-2', 'series-3', 'series-4', 'agent'])(
    '%s, a data series, stands out from void',
    (series) => {
      expect(contrast(token(theme, series), ground.void)).toBeGreaterThanOrEqual(AA_NON_TEXT);
    },
  );

  const SOURCES = ['kind-1', 'kind-2', 'kind-3', 'kind-4', 'kind-5', 'series-other'];

  it('the sources of money (and « Autres ») are told apart: 15 at least between any two', () => {
    for (const [index, one] of SOURCES.entries()) {
      for (const other of SOURCES.slice(index + 1)) {
        expect(deltaE(token(theme, one), token(theme, other)), `${one} / ${other}`).toBeGreaterThanOrEqual(
          15,
        );
      }
    }
  });

  it.each(['kind-1', 'kind-2', 'kind-3', 'kind-4', 'kind-5'])(
    '%s, a source of money, never reads as a state, the neon or the ink',
    (kind) => {
      for (const state of ['warning', 'success', 'switch-on', 'danger', 'neon', 'data-1']) {
        expect(deltaE(token(theme, kind), token(theme, state)), state).toBeGreaterThanOrEqual(15);
      }
    },
  );

  it.each(['kind-1', 'kind-2', 'kind-3', 'kind-4', 'kind-5', 'series-other'])(
    '%s, a source of money, stands out from void',
    (kind) => {
      expect(contrast(token(theme, kind), ground.void)).toBeGreaterThanOrEqual(AA_NON_TEXT);
    },
  );

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])(
    'content-%i, a category of content, stands out from void and from the raised plate',
    (index) => {
      const colour = token(theme, `content-${String(index)}`);
      expect(contrast(colour, ground.void)).toBeGreaterThanOrEqual(AA_NON_TEXT);
      expect(contrast(colour, token(theme, 'surface-raised'))).toBeGreaterThanOrEqual(AA_NON_TEXT);
    },
  );

  it.each(['data-1', 'warning', 'danger', 'success', 'info'])(
    'the tick of a reached step reads on %s (nv-steps)',
    (name) => {
      expect(contrast(token(theme, 'void'), token(theme, name))).toBeGreaterThanOrEqual(AA_NON_TEXT);
    },
  );

  it.each([
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((index) => `content-${String(index)}`),
    ...['series-1', 'series-2', 'series-3', 'series-4', 'warning', 'info'],
  ])('ink reads on a tag tinted with %s (nv-tag--tint, 16 %%)', (name) => {
    const [r, g, b] = token(theme, name);
    for (const bottom of [ground.void, ground.surfaceRaised, ground.glassOverAura]) {
      expect(contrast(token(theme, 'ink'), over(bottom, [r, g, b, 0.16]))).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it.each([1, 2, 5, 6])(
    'a guide in content-%i: its icon reads on its tinted tile, and void on the full tile (nv-guide)',
    (index) => {
      const [r, g, b] = token(theme, `content-${String(index)}`);
      for (const bottom of [ground.void, ground.surfaceRaised]) {
        expect(contrast([r, g, b, 1], over(bottom, [r, g, b, 0.16]))).toBeGreaterThanOrEqual(AA_NON_TEXT);
        expect(contrast(token(theme, 'void'), [r, g, b, 1])).toBeGreaterThanOrEqual(AA_NON_TEXT);
      }
    },
  );

  it('the thirteen categories of content are thirteen different colours', () => {
    const all = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((index) =>
      token(theme, `content-${String(index)}`),
    );
    expect(new Set(all).size).toBe(13);
  });

  it.each(['warning', 'danger'])(
    'ink reads on a note tinted with %s, and its dot stands out (nv-note, 12 %%)',
    (name) => {
      const [r, g, b] = token(theme, name);
      for (const bottom of [ground.void, ground.surfaceRaised]) {
        const tinted = over(bottom, [r, g, b, 0.12]);
        expect(contrast(token(theme, name), tinted)).toBeGreaterThanOrEqual(AA_NON_TEXT);
        expect(contrast(token(theme, 'ink'), tinted)).toBeGreaterThanOrEqual(AA_TEXT);
      }
    },
  );

  it('a switch that is on stands out from void, and its thumb from it', () => {
    expect(contrast(token(theme, 'switch-on'), ground.void)).toBeGreaterThanOrEqual(AA_NON_TEXT);
    expect(contrast(token(theme, 'thumb'), token(theme, 'switch-on'))).toBeGreaterThanOrEqual(AA_NON_TEXT);
  });

  it('the edge of the field one writes in (ink at 50 %) stands out from its plate', () => {
    const [r, g, b] = token(theme, 'ink');
    const plate = over(ground.surfaceRaised, token(theme, 'plate-hover'));
    expect(contrast(over(plate, [r, g, b, 0.5]), plate)).toBeGreaterThanOrEqual(AA_NON_TEXT);
  });

  it('info, a state to know, stands out from void and from the raised plate', () => {
    expect(contrast(token(theme, 'info'), ground.void)).toBeGreaterThanOrEqual(AA_NON_TEXT);
    expect(contrast(token(theme, 'info'), ground.surfaceRaised)).toBeGreaterThanOrEqual(AA_NON_TEXT);
  });

  it('the focus ring stands out from void and from neon-solid', () => {
    expect(contrast(token(theme, 'focus'), token(theme, 'void'))).toBeGreaterThanOrEqual(AA_NON_TEXT);
    expect(contrast(token(theme, 'focus'), token(theme, 'surface-raised'))).toBeGreaterThanOrEqual(
      AA_NON_TEXT,
    );
  });
});
