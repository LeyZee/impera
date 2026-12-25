import type { ContentRequestId, CustomOrderId, DropCategory } from '@impera/contracts';
import { useSyncExternalStore } from 'react';

/*
 * What her phone shows over any of her pages: the « + » sheet, and the word that passes at the foot of the screen. Kept
 * outside the pages, which open them from where she is: she never leaves her page to drop something.
 */

/** What the sheet opens on: its list, one request read first, a fan's paid order, or straight on the choice of files. */
export type DropAsk =
  | { readonly kind: 'list' }
  | { readonly kind: 'brief'; readonly request: ContentRequestId }
  | { readonly kind: 'cannot'; readonly request: ContentRequestId }
  | { readonly kind: 'order'; readonly order: CustomOrderId }
  | { readonly kind: 'drop'; readonly category: DropCategory; readonly request: ContentRequestId | null };

/** A word that passes: « C'est fait », with the way back when there is one. */
export interface Passing {
  readonly at: number;
  readonly text: string;
  readonly undo: (() => void) | null;
}

interface Kept<T> {
  readonly read: () => T;
  readonly write: (next: T) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

function keep<T>(first: T): Kept<T> {
  let value = first;
  const listeners = new Set<() => void>();
  return {
    read: () => value,
    write: (next) => {
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** A window of hers opened from any page: writing to the agency, an absence, what she no longer does. */
export type HerSheet = 'agency' | 'absence' | 'limits';

const sheet = keep<HerSheet | null>(null);
export const openSheet = (next: HerSheet): void => {
  sheet.write(next);
};
export const closeSheet = (): void => {
  sheet.write(null);
};
export const useHerSheet = (): HerSheet | null =>
  useSyncExternalStore(sheet.subscribe, sheet.read, () => null);

const ask = keep<DropAsk | null>(null);
const passing = keep<Passing | null>(null);

export const openDrop = (next: DropAsk): void => {
  ask.write(next);
};
export const closeDrop = (): void => {
  ask.write(null);
};
export const useDropAsk = (): DropAsk | null => useSyncExternalStore(ask.subscribe, ask.read, () => null);

export const say = (text: string, undo: (() => void) | null = null): void => {
  passing.write({ at: Date.now(), text, undo });
};
export const hush = (): void => {
  passing.write(null);
};
export const usePassing = (): Passing | null =>
  useSyncExternalStore(passing.subscribe, passing.read, () => null);
