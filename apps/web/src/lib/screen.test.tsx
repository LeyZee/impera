import { describe, expect, it } from 'vitest';

import { lazyScreen, screen, ScreenFileError } from './screen';

describe('a screen loaded on demand', () => {
  it('keeps a missing file as its own error, so that no page is reloaded for the person', async () => {
    const Page = lazyScreen(
      () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/a.js')),
      'default',
    );
    await Page.preload?.();
    expect(() => {
      Page({});
    }).toThrow(ScreenFileError);
  });

  it('fetches every screen a route chooses between', async () => {
    const fetched: string[] = [];
    const Choice: (() => null) & { preload?: () => Promise<unknown> } = screen(
      () => null,
      ['one', 'two'].map((name) => ({
        preload: () => {
          fetched.push(name);
          return Promise.resolve();
        },
      })),
    );
    await Choice.preload?.();
    expect(fetched).toEqual(['one', 'two']);
  });
});
