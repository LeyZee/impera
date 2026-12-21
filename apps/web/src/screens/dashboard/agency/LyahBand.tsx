import { CreatorIdSchema } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import type { LyahBand as Band } from './lyah-band';

import { SetupLink } from '@/setup/SetupCard';

/**
 * Lyah across the page (« Le canal »): her name in her violet, what she does or lacks in one sentence, and the gesture
 * that unblocks her. The owner's alone, as her night is.
 */
export function LyahBand({ band }: { band: Band }): JSX.Element {
  const { action } = band;
  return (
    <section className="nv-plate cnl-lyah" aria-labelledby="cnl-lyah-name">
      <h2 className="nv-h3 cnl-lyah__name" id="cnl-lyah-name">
        <span className="cnl-lyah__sign">Lyah</span>
      </h2>
      <div className="cnl-lyah__text">
        <p className="cnl-lyah__title">{band.title}</p>
        {band.detail === null ? null : <p className="cnl-lyah__detail">{band.detail}</p>}
      </div>
      <div className="cnl-lyah__acts">
        <Link to="/lyah" className="nv-btn nv-btn--soft cnl-lyah__open">
          Ouvrir Lyah
        </Link>
        {action === null ? null : (
          <SetupLink
            target={
              action.what === 'session'
                ? { kind: 'page', to: '/aide/extension' }
                : {
                    kind: 'sheet',
                    sheet: action.what,
                    creatorId: CreatorIdSchema.parse(action.creatorId),
                  }
            }
            className="nv-btn nv-btn--neon cnl-lyah__act"
          >
            {action.label}
          </SetupLink>
        )}
      </div>
    </section>
  );
}
