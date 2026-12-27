// @vitest-environment jsdom
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HoldOpening } from './HoldOpening';
import { withOpening } from './page';
import { settleOpening } from './screen';

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const opening = { markup: read('./opening.html'), css: read('./opening.css') };
const screenOf = (): HTMLElement | null => document.getElementById('opening');

describe('the page the app is served in', () => {
  const page = withOpening(
    '<html><head><script type="module" src="/a.js"></script><link rel="stylesheet" crossorigin href="/a.css"><link rel="icon" href="/i.svg"></head><body>\n<div id="root"></div></body></html>',
    opening,
  );

  it('shows the opening screen before the app’s stylesheet, which would hold back the first paint', () => {
    const [head = '', body = ''] = page.split('<body>');
    expect(head).not.toContain('stylesheet');
    expect(head).toContain('/i.svg');
    expect(body.indexOf('id="opening"')).toBeGreaterThan(-1);
    expect(body.indexOf('id="opening"')).toBeLessThan(body.indexOf('/a.css'));
    expect(body.indexOf('/a.css')).toBeLessThan(body.indexOf('id="root"'));
  });

  it('asks for nothing: no script, no file, and « Réessayer » reloads the address she opened', () => {
    const screen = page.slice(page.indexOf('<div class="opening"'), page.indexOf('<link rel="stylesheet"'));
    expect(screen).not.toMatch(/<script|<img|src=|@import|https?:\/\/(?!www\.w3\.org)/u);
    expect(screen).toContain('<a href="">Réessayer</a>');
  });

  it('draws nothing before its last element has arrived, so that the light starts once', () => {
    const page = new DOMParser().parseFromString(opening.markup, 'text/html');
    expect(page.querySelector('.opening')?.lastElementChild?.className).toBe('opening__late');
    expect(opening.css).toContain('.opening:not(:has(.opening__late)) > *');
  });

  it('refuses a page it cannot write into', () => {
    expect(() => withOpening('<html></html>', opening)).toThrow(/body/u);
  });
});

describe('the colours it repeats', () => {
  const tokens = read('../../../../packages/design-system/src/styles/tokens.css');
  /** The value of a custom property in the first or the second theme of a sheet, spelled one way. */
  const valueOf = (css: string, name: string, theme: 'night' | 'day'): string | undefined => {
    const from = theme === 'night' ? 0 : css.search(/\[data-theme='light'\][^{]*\{/u);
    return new RegExp(`${name}:\\s*([^;]+);`, 'u').exec(css.slice(from))?.[1]?.trim();
  };

  it.each([
    ['void', 'night'],
    ['void', 'day'],
    ['ink', 'night'],
    ['ink', 'day'],
    ['ink-muted', 'night'],
    ['ink-muted', 'day'],
    ['neon', 'night'],
    ['neon', 'day'],
    ['neon-ink', 'night'],
    ['neon-solid', 'night'],
  ] as const)('%s is the design system’s, %s', (name, theme) => {
    const own = valueOf(opening.css, `--${name}`, theme);
    expect(own).toBeDefined();
    expect(own).toBe(valueOf(tokens, `--nv-${name}`, theme));
  });
});

describe('the opening screen, from the app', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.insertAdjacentHTML('afterbegin', '<div id="opening"></div>');
  });
  afterEach(async () => {
    cleanup();
    await Promise.resolve();
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('stays while the app has nothing to show, then fades and leaves the page', async () => {
    const { unmount } = render(<HoldOpening />);
    settleOpening();
    expect(screenOf()?.dataset['ready']).toBeUndefined();
    await act(async () => {
      unmount();
      await Promise.resolve();
    });
    expect(screenOf()?.dataset['ready']).toBe('');
    vi.advanceTimersByTime(300);
    expect(screenOf()).toBeNull();
  });

  it('is the same screen from one step of the opening to the next: never faded, never started over', async () => {
    const before = screenOf();
    const { rerender } = render(<HoldOpening key="session" />);
    await act(async () => {
      rerender(<HoldOpening key="codes" />);
      await Promise.resolve();
    });
    vi.advanceTimersByTime(300);
    expect(screenOf()).toBe(before);
    expect(screenOf()?.dataset['ready']).toBeUndefined();
  });

  it('comes back for a step after the sign-in', async () => {
    settleOpening();
    vi.advanceTimersByTime(300);
    expect(screenOf()).toBeNull();
    const { unmount } = render(<HoldOpening />);
    expect(screenOf()?.dataset['ready']).toBeUndefined();
    expect(screenOf()).not.toBeNull();
    await act(async () => {
      unmount();
      await Promise.resolve();
    });
  });
});
