// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { SalesPanel } from './Sales';
import type { Sales } from './model';

import { useFloatingTip } from '@/shell/figures/tip';

/** Invented figures: a creator's week, Lyah and the chatters. */
const SALES: Sales = {
  agent: 420,
  chatters: 180,
  agentBefore: 300,
  series: {
    labels: ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'],
    agent: [40, 60, 50, 70, 80, 60, 60],
    chatters: [20, 30, 20, 30, 40, 20, 20],
  },
  levers: [
    {
      id: 'first-offer-bought',
      label: 'Première offre achetée',
      current: 31,
      previous: 34,
      tip: ['Première offre achetée', 'La part des fans qui achètent la première offre.'],
    },
  ],
  funnel: { counts: [], before: [] },
};

function Harness(): JSX.Element {
  const tip = useFloatingTip();
  return (
    <>
      <SalesPanel period="week" sales={SALES} tip={tip} />
      {tip.element}
    </>
  );
}

afterEach(cleanup);

const chart = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>('.db-chart');
  if (found === null) throw new Error('no chart');
  return found;
};

describe('SalesPanel', () => {
  it('reads a day under a finger’s tap, and keeps it once the finger lifts', () => {
    render(<Harness />);
    expect(document.querySelector('.nv-chart__tip')).toBeNull();
    fireEvent.pointerDown(chart(), { pointerType: 'touch', clientX: 10 });
    expect(document.querySelector('.nv-chart__tip')).not.toBeNull();
    fireEvent.pointerLeave(chart(), { pointerType: 'touch' });
    expect(document.querySelector('.nv-chart__tip')).not.toBeNull();
  });

  it('puts the reading out when the mouse leaves', () => {
    render(<Harness />);
    fireEvent.pointerMove(chart(), { pointerType: 'mouse', clientX: 10 });
    expect(document.querySelector('.nv-chart__tip')).not.toBeNull();
    fireEvent.pointerLeave(chart(), { pointerType: 'mouse' });
    expect(document.querySelector('.nv-chart__tip')).toBeNull();
  });

  it('draws Lyah in her violet, never the neon of an action, and names her', () => {
    render(<Harness />);
    expect(chart().style.getPropertyValue('--_c')).toBe('var(--nv-agent)');
    expect(screen.getAllByText(/^Lyah/u, { selector: '.nv-legend__item' }).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Agent/u)).toBeNull();
  });

  it('gives a lever its figure before instead of a curve it does not have', () => {
    render(<Harness />);
    const lever = document.querySelector('.db-lever');
    expect(lever?.querySelector('svg')).toBeNull();
    expect(lever?.textContent).toContain('avant : 34 %');
  });
  it('lets go of a finger’s reading at a touch outside the chart, and at Escape', () => {
    render(<Harness />);
    fireEvent.pointerDown(chart(), { pointerType: 'touch', clientX: 10 });
    fireEvent.pointerDown(document.body, { pointerType: 'touch' });
    expect(document.querySelector('.nv-chart__tip')).toBeNull();
    fireEvent.pointerDown(chart(), { pointerType: 'touch', clientX: 10 });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('.nv-chart__tip')).toBeNull();
  });

  it('is read at the keyboard: the arrows, Home and End move between the days', () => {
    render(<Harness />);
    const label = (): string | null | undefined =>
      document.querySelector('.nv-chart__tip .nv-chart__tip-l')?.textContent;
    fireEvent.focus(chart());
    const last = label();
    expect(last).toBeTruthy();
    fireEvent.keyDown(chart(), { key: 'Home' });
    const first = label();
    expect(first).not.toBe(last);
    fireEvent.keyDown(chart(), { key: 'ArrowRight' });
    expect(label()).not.toBe(first);
    fireEvent.keyDown(chart(), { key: 'End' });
    expect(label()).toBe(last);
  });

  it('draws the chatters in the team’s grey, so that Lyah stands out', () => {
    render(<Harness />);
    const key = screen.getByText(/^Chatteurs/u, { selector: '.nv-legend__item' }).querySelector('i');
    expect(key?.style.getPropertyValue('--_c')).toBe('var(--nv-mean-team)');
  });
});
