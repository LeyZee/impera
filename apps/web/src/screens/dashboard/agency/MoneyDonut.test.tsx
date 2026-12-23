// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { MoneyDonut, type MoneyPart } from './MoneyDonut';

afterEach(cleanup);

/* Invented amounts (CLAUDE.md § 8 bis). */
const part = (key: string, label: string, over: Partial<MoneyPart> = {}): MoneyPart => ({
  key,
  label,
  cents: 5_000,
  share: 50,
  colour: 'red',
  previousCents: 4_000,
  ...over,
});

const show = (parts: readonly MoneyPart[]): void => {
  render(
    <MoneyDonut
      title="D’où vient l’argent"
      parts={parts}
      middle={{ value: '12 ventes', words: '8 € en moyenne' }}
      against="par rapport à novembre"
    />,
  );
};

describe('MoneyDonut (« des donuts avec des beaux hovers », 23/12)', () => {
  it('says every part without a hand, and the whole in the middle', () => {
    show([part('a', 'Tips'), part('b', 'PPV'), part('c', 'Rien', { cents: 0, share: 0 })]);
    expect(screen.getByRole('img', { name: 'D’où vient l’argent : Tips 50 %, PPV 50 %' })).toBeTruthy();
    expect(screen.getByText('12 ventes')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByText('par rapport à novembre')).toBeNull();
  });

  it('gives the middle to the part read, with how it moved, and gives it back', () => {
    show([part('a', 'Tips'), part('b', 'PPV')]);
    const row = screen.getByRole('button', { name: /Tips/u });
    fireEvent.focus(row);
    expect(screen.queryByText('12 ventes')).toBeNull();
    expect(screen.getByText(/^\+25/u)).toBeTruthy();
    expect(screen.getByText('par rapport à novembre')).toBeTruthy();
    fireEvent.blur(row);
    expect(screen.getByText('12 ventes')).toBeTruthy();
  });

  it('says what a part holds in place of the comparison, and no change when none is compared', () => {
    show([part('a', 'Autres', { note: 'Boudoir et le reste.', previousCents: null }), part('b', 'PPV')]);
    fireEvent.focus(screen.getByRole('button', { name: /Autres/u }));
    expect(screen.getByText('Boudoir et le reste.')).toBeTruthy();
    expect(screen.queryByText(/^\+/u)).toBeNull();
  });
});
