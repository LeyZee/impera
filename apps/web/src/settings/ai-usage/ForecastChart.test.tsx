// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ForecastChart } from './ForecastChart';

afterEach(cleanup);

/** Invented spend: three days past, two to come. */
function draw(): HTMLElement {
  render(
    <ForecastChart
      past={[
        { day: '2026-12-01', spent: 1.2 },
        { day: '2026-12-02', spent: 0.8 },
        { day: '2026-12-03', spent: 1.5 },
      ]}
      future={['2026-12-04', '2026-12-05']}
      perDay={{ low: 0.8, realistic: 1.1, high: 1.6 }}
      capEur={5}
      format={(eur) => `${eur.toFixed(2)} €`}
      lines={[]}
    />,
  );
  const chart = document.querySelector<HTMLElement>('.cia-curve');
  if (chart === null) throw new Error('no chart');
  return chart;
}

describe('ForecastChart', () => {
  it('reads a day under a finger’s tap and keeps it once the finger lifts', () => {
    const chart = draw();
    fireEvent.pointerDown(chart, { pointerType: 'touch', clientX: 50 });
    expect(chart.classList.contains('is-hovering')).toBe(true);
    fireEvent.pointerLeave(chart, { pointerType: 'touch' });
    expect(chart.classList.contains('is-hovering')).toBe(true);
  });

  it('puts the reading out when the mouse leaves', () => {
    const chart = draw();
    fireEvent.pointerMove(chart, { pointerType: 'mouse', clientX: 50 });
    expect(chart.classList.contains('is-hovering')).toBe(true);
    fireEvent.pointerLeave(chart, { pointerType: 'mouse' });
    expect(chart.classList.contains('is-hovering')).toBe(false);
  });
});
