import type { JSX, ReactNode } from 'react';

import './state-word.css';

/** How much a state asks of whoever reads it: nothing, something to do, something urgent. */
export type StateTone = 'quiet' | 'warn' | 'danger';

/**
 * Where a thing stands, in a word (« Accepté », « Suspendu », « À vérifier »): never a pill. Grey asks nothing, amber
 * something to do, red is kept for what is urgent; the word says it, the colour only finds it.
 */
export function StateWord({ tone, children }: { tone: StateTone; children: ReactNode }): JSX.Element {
  return (
    <span className="state-word" data-tone={tone}>
      {children}
    </span>
  );
}
