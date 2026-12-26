import type { CreatorId, TeamQuestion } from '@impera/contracts';
import type { JSX } from 'react';

import { tellUsed } from '../api';

import { COPIED_WORDS, useCopy } from './CopyWords';

import { Icon } from '@/shell/Icon';

/** Copies what she said to her fans, and tells the server it served. Never offered for what is for the team. */
export function CopyHerAnswer({
  creatorId,
  question,
  shown,
  short = false,
}: {
  creatorId: CreatorId;
  question: TeamQuestion;
  /** Her words on screen, selected where the browser refuses to copy. */
  shown: { readonly current: HTMLElement | null };
  /** Beside other words on one line: « Copier », the whole of it for a screen reader. */
  short?: boolean;
}): JSX.Element {
  const { state, copy } = useCopy(question.answer ?? '', shown);
  return (
    <button
      type="button"
      className="nv-btn nv-btn--soft nv-btn--sm"
      aria-live="polite"
      aria-label={short && state === 'idle' ? 'Copier sa réponse' : undefined}
      onClick={() => {
        void copy();
        void tellUsed(creatorId, question.id);
      }}
    >
      <Icon name={state === 'copied' ? 'ok' : 'copy'} />
      {state === 'idle' ? (short ? 'Copier' : 'Copier sa réponse') : COPIED_WORDS[state]}
    </button>
  );
}
