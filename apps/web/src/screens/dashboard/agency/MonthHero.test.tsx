// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { MonthHero } from './MonthHero';
import { AGENCY_WEEK } from './fixture';

afterEach(cleanup);

/* Invented week (fixture, CLAUDE.md § 8 bis). */
describe('MonthHero: the day read says itself in the one floating tip (« un seul survol », 11/12)', () => {
  it('opens the tip with the cumul and the day under the arrows, and closes it on Escape', () => {
    render(
      <MonthHero
        insights={AGENCY_WEEK}
        shown="revenue"
        onShow={() => undefined}
        daySaid={false}
        unread={null}
      />,
    );
    const plot = screen.getByRole('img', { name: /Chiffre d’affaires cumulé/u });
    expect(document.querySelector('.nv-tip.is-on')).toBeNull();
    fireEvent.keyDown(plot, { key: 'Home' });
    const tip = document.querySelector('.nv-tip.is-on');
    expect(tip?.textContent).toContain('dont ce jour');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('.nv-tip.is-on')).toBeNull();
  });
});
