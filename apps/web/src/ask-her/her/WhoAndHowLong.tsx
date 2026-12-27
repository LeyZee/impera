import type { QuestionAudience, QuestionLasts } from '@impera/contracts';
import type { JSX } from 'react';

import { Choice } from '../Choice';
import { AUDIENCE_WORDS, LASTS_WORDS } from '../words';

/** Who may know it, and how long it holds: the same two choices wherever she speaks of herself. */
export function WhoAndHowLong({
  audience,
  lasts,
  onAudience,
  onLasts,
}: {
  audience: QuestionAudience;
  lasts: QuestionLasts;
  onAudience: (audience: QuestionAudience) => void;
  onLasts: (lasts: QuestionLasts) => void;
}): JSX.Element {
  return (
    <>
      <div>
        <Choice
          label="Qui peut le savoir"
          options={[
            ['fans', AUDIENCE_WORDS.fans],
            ['team', AUDIENCE_WORDS.team],
          ]}
          value={audience}
          onChange={onAudience}
        />
        <p className="ah-muted ah-under" aria-live="polite">
          {audience === 'team'
            ? 'Ton équipe le sait pour ne pas se tromper, mais n’en parle à personne.'
            : 'Ils l’entendront comme tu l’écris. Garde pour toi ce qui te ferait reconnaître.'}
        </p>
      </div>
      <Choice
        label="C’est vrai"
        options={[
          ['always', LASTS_WORDS.always],
          ['week', LASTS_WORDS.week],
        ]}
        value={lasts}
        onChange={onLasts}
      />
    </>
  );
}
