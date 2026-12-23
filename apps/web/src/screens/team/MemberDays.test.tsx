// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Days } from './MemberFigures';

afterEach(cleanup);

/* Invented amounts. */
const DAYS = [
  { day: '2026-10-18', minor: 0 },
  { day: '2026-10-19', minor: 4_000 },
  { day: '2026-10-20', minor: 8_000 },
];

describe('what he declared by day, under the keyboard', () => {
  it('is one stop on the last day, the arrows going from day to day', () => {
    render(<Days days={DAYS} />);
    const bars = screen.getAllByRole('button');
    expect(bars.map((bar) => bar.tabIndex)).toEqual([-1, -1, 0]);
    const last = bars[2];
    if (last === undefined) throw new Error('no bar');
    last.focus();
    fireEvent.keyDown(last, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(bars[1]);
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/19 : 40/u);
    fireEvent.keyDown(document.activeElement ?? last, { key: 'Home' });
    expect(document.activeElement?.getAttribute('aria-label')).toContain('Rien de déclaré');
  });
});
