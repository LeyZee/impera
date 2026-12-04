// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMomentary } from './useMomentary';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useMomentary', () => {
  it('is not news at the first value, nor at null', () => {
    const { result, rerender } = renderHook<boolean, { key: number | null }>(
      ({ key }) => useMomentary(key, 1000),
      {
        initialProps: { key: null },
      },
    );
    expect(result.current).toBe(false);
    rerender({ key: 3 });
    expect(result.current).toBe(false);
  });

  it('is true for a while after a new value, then false again', () => {
    const { result, rerender } = renderHook<boolean, { key: number | null }>(
      ({ key }) => useMomentary(key, 1000),
      {
        initialProps: { key: 3 },
      },
    );
    rerender({ key: 4 });
    expect(result.current).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(false);
    rerender({ key: 4 });
    expect(result.current).toBe(false);
  });
});
