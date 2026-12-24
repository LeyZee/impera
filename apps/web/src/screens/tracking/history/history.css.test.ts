import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./history.css', import.meta.url), 'utf8');

describe('Messages › Alertes, sa feuille', () => {
  it('lets the two filters shrink, and gives them the finger’s 44px on a phone', () => {
    expect(css).toMatch(/\.hi-filters \.hi-select \{\s*min-width: 0;/u);
    expect(css).toMatch(
      /@media \(max-width: 640px\) \{\s*\.hi-filters \.nv-select__field \{\s*height: 44px;\s*min-height: 44px;/u,
    );
  });

  it('gives the list up to 440px on a computer, and the alert beside it the rest', () => {
    expect(css).toMatch(
      /@media \(min-width: 900px\) \{\s*\.tr-layout\.hi-layout \{\s*grid-template-columns: minmax\(320px, 440px\) minmax\(360px, 1fr\);/u,
    );
  });

  it('says who and « déjà vue » in the muted ink, never the faint one', () => {
    expect(css).toMatch(/\.hi-detail__who,\s*\.hi-detail__seen \{\s*color: var\(--nv-ink-muted\);/u);
    expect(css).not.toContain('--nv-ink-faint');
  });
});
