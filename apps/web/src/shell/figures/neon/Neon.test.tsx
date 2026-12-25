// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NeonRing, StreakBraid } from './Neon';
import { BRAID, braid, RED_STRAND, ROSE_STRAND } from './geometry';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const ends = (d: string): readonly (readonly [number, number])[] =>
  d
    .slice(1)
    .split('L')
    .map((spot) => {
      const [x = 0, y = 0] = spot.split(' ').map(Number);
      return [x, y] as const;
    });

describe('the two tubes', () => {
  it('leave from the top and cross at each quarter, so that the share reads without its figure', () => {
    const [red, rose] = [ends(RED_STRAND.d), ends(ROSE_STRAND.d)];
    expect(red[0]).toEqual([100, 22]);
    for (const quarter of [0, 32, 64, 96, 128]) expect(red[quarter]).toEqual(rose[quarter]);
    expect(red[16]).not.toEqual(rose[16]);
  });

  it('light up to the same place of the turn, whatever their lengths', () => {
    expect([RED_STRAND.reach(0), RED_STRAND.reach(1)]).toEqual([0, 1]);
    expect(RED_STRAND.reach(0.5)).toBeCloseTo(0.5, 5);
    // Between two crossings one tube bows out and the other in: not the same part of each.
    expect(RED_STRAND.reach(0.1)).toBeGreaterThan(ROSE_STRAND.reach(0.1));
  });
});

describe('NeonRing', () => {
  it('says its label, and lights nothing at nothing', () => {
    render(
      <NeonRing share={0} label="0 sur 8" glow="always">
        0
      </NeonRing>,
    );
    const ring = screen.getByRole('img', { name: '0 sur 8' });
    expect(ring.textContent).toBe('0');
    expect(ring.querySelectorAll('.neon__glass')).toHaveLength(2);
    expect(ring.querySelector('.neon__tube')).toBeNull();
  });

  it('opens the laurel only once full, whatever a share past the whole says', () => {
    const { rerender } = render(<NeonRing share={0.99} label="x" glow="full" />);
    const ring = screen.getByRole('img');
    expect(ring.querySelector('.neon-ring__laurel')).toBeNull();
    rerender(<NeonRing share={1.4} label="x" glow="full" />);
    expect(ring.querySelectorAll('.neon-ring__laurel > g')).toHaveLength(9);
    expect(ring.hasAttribute('data-full')).toBe(true);
  });

  it('side by side, shines a moment when it is fed, then for good once full', () => {
    const { rerender } = render(<NeonRing share={0.2} label="x" glow="full" />);
    const shines = (): boolean => screen.getByRole('img').hasAttribute('data-glow');
    expect(shines()).toBe(false);
    rerender(<NeonRing share={0.4} label="x" glow="full" />);
    expect(shines()).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(shines()).toBe(false);
    // What goes down is never lit up.
    rerender(<NeonRing share={0.3} label="x" glow="full" />);
    expect(shines()).toBe(false);
    rerender(<NeonRing share={1} label="x" glow="full" />);
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(shines()).toBe(true);
    rerender(<NeonRing share={1} label="x" glow="never" />);
    expect(shines()).toBe(false);
  });

  it('opens the laurel at once when it is found full, and after its tubes when it fills under her eyes', () => {
    const waits = (): boolean | undefined =>
      screen.getByRole('img').querySelector('.neon-ring__laurel')?.hasAttribute('data-handed');
    const { rerender } = render(<NeonRing share={1} label="x" glow="full" />);
    expect(waits()).toBe(false);
    rerender(<NeonRing share={0.8} label="x" glow="full" />);
    expect(waits()).toBeUndefined();
    rerender(<NeonRing share={1} label="x" glow="full" />);
    expect(waits()).toBe(true);
    // Its last leaves light after the ring stops being just fed: the wait does not change under them.
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(waits()).toBe(true);
  });

  it('surges once when it is fed, and never beside a curve that holds the light', () => {
    const { rerender } = render(<NeonRing share={0.2} label="x" glow="always" />);
    const surges = (): boolean => screen.getByRole('img').hasAttribute('data-fed');
    expect(surges()).toBe(false);
    rerender(<NeonRing share={0.4} label="x" glow="always" />);
    expect(surges()).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(surges()).toBe(false);
    rerender(<NeonRing share={0.6} label="x" glow="never" />);
    expect(surges()).toBe(false);
  });
});

describe('StreakBraid', () => {
  it('widens link after link, inside its box', () => {
    const links = braid(7).map(({ red }) => ends(red));
    const widths = links.map((spots) => (spots.at(-1)?.[0] ?? 0) - (spots[0]?.[0] ?? 0));
    expect(widths.toSorted((a, b) => a - b)).toEqual(widths);
    for (const [x, y] of [1, 7, 20].flatMap((count) => braid(count).flatMap(({ red }) => ends(red)))) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(BRAID.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(BRAID.height);
    }
    expect(braid(0)).toEqual([]);
  });

  it('lights the days won, dots the day of rest and shows which link comes next', () => {
    render(<StreakBraid label="2 jours" links={[{ lit: 1 }, 'rest', { lit: 1 }, { lit: 0 }, { lit: 0 }]} />);
    const links = [...screen.getByRole('img', { name: '2 jours' }).querySelectorAll('.neon-braid__link')];
    expect(links.map((link) => link.getAttribute('data-state'))).toEqual([null, 'rest', null, 'next', null]);
    expect(links.map((link) => link.querySelectorAll('.neon__tube').length)).toEqual([2, 0, 2, 0, 0]);
  });
});
