// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { TotalCurve } from './OwnerMoney';
import { AGENCY_WEEK } from './fixture';

afterEach(cleanup);

/* Invented week (fixture, CLAUDE.md § 8 bis). */
describe('TotalCurve: the day read says itself in the one floating tip (« un seul survol », 11/12)', () => {
  it('opens the tip with the cumul and the day under the arrows, and closes it on Escape', () => {
    render(<TotalCurve insights={AGENCY_WEEK} pace={null} monthDays={null} />);
    const plot = screen.getByRole('img', { name: /Chiffre d’affaires cumulé/u });
    expect(document.querySelector('.nv-tip.is-on')).toBeNull();
    fireEvent.keyDown(plot, { key: 'Home' });
    const tip = document.querySelector('.nv-tip.is-on');
    expect(tip?.textContent).toContain('Cumul');
    expect(tip?.textContent).toContain('Ce jour-là');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('.nv-tip.is-on')).toBeNull();
  });
});
