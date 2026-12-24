/// <reference types="node" />
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/* Read from disk: Vitest empties a stylesheet imported as a module, even with `?raw`. */
const css = readFileSync(new URL('./shell.css', import.meta.url), 'utf8');
const goto = readFileSync(new URL('../goto/goto.css', import.meta.url), 'utf8');
const shell = readFileSync(new URL('./AppShell.tsx', import.meta.url), 'utf8');

describe('the install card on a phone (recette 11/11, SOC-14)', () => {
  it('heads the page, in its flow, instead of floating over it', () => {
    expect(css).toMatch(
      /@media \(max-width: 820px\) \{[^@]*\.nv-install\.nv-glass \{\s*position: relative;/u,
    );
    expect(shell).toMatch(
      /<main className="nv-stage"[\s\S]*<InstallNudge home=\{home\} \/>[\s\S]*<Outlet \/>[\s\S]*<\/main>/u,
    );
  });
  it('no longer reserves a floating card’s room under every page', () => {
    expect(css).not.toMatch(/\.nv-app:has\(\.nv-install\)/u);
  });
  it('takes « Aller à… » off a fill page too, so the composer never slides under the tab bar', () => {
    expect(css).toMatch(
      /\.nv-page--fill \{\s*height: calc\(100dvh[^;]*var\(--nv-tabbar-room\) - var\(--nv-goto-room, 0px\)\);/u,
    );
    expect(goto).toMatch(/:has\(\.gt-trigger\[data-place='page'\]\) \{\s*--nv-goto-room: calc\(/u);
  });
  it('gives its height back to a fill page, so the composer stays above the tab bar', () => {
    expect(css).toMatch(
      /\.nv-stage:has\(> \.nv-install\) \.nv-page--fill \{\s*height: calc\([^;]*var\(--nv-install-room, 0px\)\s*\);/u,
    );
  });
  it('takes its height off an ordinary page too, so the last lines stay above the tab bar', () => {
    expect(css).toMatch(
      /\.nv-stage:has\(> \.nv-install\) \.nv-page:not\(\.nv-page--fill\) \{\s*min-height: calc\(100% - var\(--nv-install-room, 0px\)\);/u,
    );
  });
});
