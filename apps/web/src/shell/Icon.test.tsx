// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Icon } from './Icon';
import { ICONS } from './icons';

describe('Icon (Nuit pro, ADR 0179)', () => {
  it('draws on the grid with one stroke, hidden from readers when decorative', () => {
    const { container } = render(<Icon name="next" />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('16');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.classList.contains('nv-icon')).toBe(true);
  });

  it('becomes a named image when it carries the meaning alone', () => {
    const { getByRole } = render(<Icon name="locked" size={20} label="Réglé par le code" />);
    expect(getByRole('img', { name: 'Réglé par le code' }).getAttribute('width')).toBe('20');
  });

  it('gives each meaning its own glyph: one icon never says two things', () => {
    const glyphs = Object.values(ICONS);
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });
});
