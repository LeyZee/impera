import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./fan-card.css', import.meta.url), 'utf8');

describe('the fan card’s rows (recette du 21/11)', () => {
  it('lets a line of « Autres » fill its row everywhere, so that « Retirer » ends on the edge', () => {
    expect(css).toMatch(/\.tr-card__value\.tr-card__other \{[^}]*flex: 1;/u);
  });

  it('hides « Corriger » only where a pointer can bring it back, never « Ajouter »', () => {
    const touch = css.slice(0, css.indexOf('@media (hover: hover)'));
    expect(touch).not.toMatch(/visibility: hidden|opacity: 0/u);
    expect(css).toMatch(/\.tr-card__unknown > \.tr-card__field, [^{]*\{\s*opacity: 1;/u);
  });
});
