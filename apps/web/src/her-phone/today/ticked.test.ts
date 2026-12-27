// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { hush, usePassing } from '../store';

import { sayTicked } from './HerToday';

afterEach(hush);

it('says « C’est fait », and says so when it was not kept', async () => {
  const word = renderHook(usePassing).result;
  await act(() => sayTicked(new QueryClient(), () => Promise.resolve({ refused: 0 })));
  expect(word.current?.text).toBe('C’est fait');
  await act(() => sayTicked(new QueryClient(), () => Promise.resolve({ refused: 1 })));
  expect(word.current?.text).toBe('Pas enregistré : réessaie dans un instant');
});

it('goes back on what was done', async () => {
  const gesture = vi.fn<(on: boolean) => Promise<{ refused: number }>>(() => Promise.resolve({ refused: 0 }));
  const word = renderHook(usePassing).result;
  await act(() => sayTicked(new QueryClient(), gesture));
  word.current?.undo?.();
  expect(gesture).toHaveBeenLastCalledWith(false);
});
