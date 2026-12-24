import type { JSX, ReactNode } from 'react';

import { OpenReveal } from '@/shell/OpenReveal';

/**
 * « Il attend ta réponse. »: nobody else will answer this fan, why in one sentence, then the one gesture left. One box
 * for every such fan of the reader (Design, 24/12).
 */
export function AwaitsYou({
  canAnswer,
  children,
}: {
  /** A reader who decides nothing reads the box without its button. */
  canAnswer: boolean;
  /** Why it is up to a person, in one sentence. */
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="tr-hand">
      <p>
        <b className="tr-hand__lead">Il attend ta réponse.</b> {children}
      </p>
      {canAnswer ? <OpenReveal lit label="Répondre dans Reveal" /> : null}
    </div>
  );
}
