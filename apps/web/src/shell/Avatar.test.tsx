// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Avatar, initialsOf } from './Avatar';

afterEach(cleanup);

describe('initialsOf', () => {
  it('takes the first letter of the first and last words', () => {
    expect(initialsOf('Tom B.', 2)).toBe('TB');
    expect(initialsOf('  inès   de la Roche ', 2)).toBe('IR');
    expect(initialsOf('Lina', 2)).toBe('L');
    expect(initialsOf('Maëlle Démo', 1)).toBe('M');
  });
  it('skips what is not a letter', () => {
    expect(initialsOf('42 Éva', 2)).toBe('É');
    expect(initialsOf('', 2)).toBe('');
  });
});

describe('Avatar', () => {
  it('gives a creator her tint, her laurels from 40 px, her initial', () => {
    const { container } = render(<Avatar kind="creator" name="Lina Test" size={40} tint={4} />);
    const svg = container.querySelector('svg');
    expect(svg?.dataset['tint']).toBe('4');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('.avatar__stem')).toHaveLength(2);
    expect(container.querySelector('.avatar__initial')?.textContent).toBe('L');
  });
  it('drops her laurels under 40 px, and reads « none » without a tint', () => {
    const { container } = render(<Avatar kind="creator" name="Lina" size={32} />);
    expect(container.querySelector('svg')?.dataset['tint']).toBe('none');
    expect(container.querySelector('.avatar__stem')).toBeNull();
  });
  it('gives the team initials and the trade at the corner, the trade alone under 32 px', () => {
    const big = render(<Avatar kind="chatter" name="Tom B." size={32} label="Tom B., chatteur" />);
    expect(big.container.querySelector('.avatar__initials')?.textContent).toBe('TB');
    expect(big.container.querySelector('.avatar__medal')).not.toBeNull();
    expect(big.getByRole('img', { name: 'Tom B., chatteur' })).toBeTruthy();
    cleanup();
    const small = render(<Avatar kind="manager" name="Nora D." size={24} />);
    expect(small.container.querySelector('.avatar__initials')).toBeNull();
    expect(small.container.querySelector('.avatar__trade')).not.toBeNull();
  });
  it('keeps its gradient ids apart from another avatar on the page', () => {
    const { container } = render(
      <>
        <Avatar kind="creator" name="A" size={48} tint={1} />
        <Avatar kind="creator" name="B" size={48} tint={2} />
      </>,
    );
    const ids = [...container.querySelectorAll('radialGradient')].map((g) => g.id);
    expect(new Set(ids).size).toBe(2);
  });
});
