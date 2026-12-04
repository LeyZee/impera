// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { LyahMascot } from './LyahMascot';
import type { LyahMood } from './mood';

afterEach(cleanup);

const MOODS: readonly LyahMood[] = ['idle', 'writing', 'thinking', 'asleep', 'needs_you', 'happy'];

describe('LyahMascot', () => {
  it('draws every mood, which the CSS animates by its name', () => {
    for (const mood of MOODS) {
      const { container } = render(<LyahMascot mood={mood} />);
      expect(container.querySelector('svg')?.getAttribute('data-mood')).toBe(mood);
      cleanup();
    }
  });

  it('is decoration unless given a label', () => {
    const { container, rerender } = render(<LyahMascot mood="idle" />);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    rerender(<LyahMascot mood="idle" label="Lyah au repos" />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label')).toBe('Lyah au repos');
  });

  it('never shares a gradient with another mascot on the page', () => {
    const { container } = render(
      <>
        <LyahMascot mood="idle" />
        <LyahMascot mood="happy" />
      </>,
    );
    const ids = [...container.querySelectorAll('[id]')].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-zA-Z0-9]+$/u);
    // Every url(#…) points to a gradient of its own svg.
    for (const svg of container.querySelectorAll('svg')) {
      const own = new Set([...svg.querySelectorAll('[id]')].map((node) => node.id));
      for (const node of svg.querySelectorAll('[fill^="url(#"], [stroke^="url(#"], [filter^="url(#"]')) {
        const ref = /url\(#([^)]+)\)/u.exec(
          node.getAttribute('fill') ?? node.getAttribute('stroke') ?? node.getAttribute('filter') ?? '',
        )?.[1];
        expect(own.has(ref ?? '')).toBe(true);
      }
    }
  });

  it('smiles now and then at rest, and dims her laurel asleep', () => {
    const { container, rerender } = render(<LyahMascot mood="idle" />);
    expect(container.querySelector('.lyah-mascot__eyes-happy')).not.toBeNull();
    expect(container.querySelector('.lyah-mascot__smile')).not.toBeNull();
    rerender(<LyahMascot mood="asleep" />);
    expect(container.querySelector('.lyah-mascot__eyes-happy')).toBeNull();
    expect(container.querySelector('.lyah-mascot__laurel')?.getAttribute('opacity')).toBe('.38');
  });
});
