import { vi } from 'vitest';

const answer =
  (narrow: boolean) =>
  (query: string): Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'> => ({
    matches: narrow || !query.includes('max-width'),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });

/** What `matchMedia` answers on a computer, a reduced motion asked: jsdom has none. */
export const computer = answer(false);
/** The same on a phone, installed or not: every width query holds. */
export const phone = answer(true);
