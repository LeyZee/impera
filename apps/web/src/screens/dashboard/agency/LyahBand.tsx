import { CreatorIdSchema } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';

import { missingThing, type LyahBand as Band, type Missing } from './lyah-band';

import { SetupLink } from '@/setup/SetupCard';
import { Icon } from '@/shell/Icon';

/** More things than this and the card says how many are left, in Lyah's own space. */
const SHOWN = 4;

/**
 * Lyah beside « À toi » (« Le canal », 23/12): her name in her violet, what she does or lacks in one sentence, then
 * each thing she waits for on a line that opens where it is given. The owner's alone, as her night is.
 */
export function LyahBand({ band }: { band: Band }): JSX.Element {
  const shown = band.missing.slice(0, SHOWN);
  const left = band.missing.length - shown.length;
  return (
    <section className="nv-plate cnl-lyah" aria-labelledby="cnl-lyah-name">
      <h2 className="nv-h3 cnl-lyah__name" id="cnl-lyah-name">
        <span className="cnl-lyah__sign">Lyah</span>
      </h2>
      <p className="cnl-lyah__title">{band.title}</p>
      {band.detail === null ? null : <p className="cnl-lyah__detail">{band.detail}</p>}
      <ul className="cnl-rows">
        {shown.map((one) => (
          <li key={`${one.what}-${one.creatorId}`}>
            <MissingLink missing={one} className="cnl-row">
              <i className="cnl-lyah__hole" aria-hidden="true" />
              <span className="cnl-row__text">{missingThing(one)}</span>
              <Icon name="next" />
            </MissingLink>
          </li>
        ))}
        {band.missing.length > 0 && left === 0 ? null : (
          <li>
            <Link to="/lyah" className="cnl-row cnl-lyah__open">
              <span className="cnl-row__text">
                {left > 0 ? `${String(left)} ${left > 1 ? 'autres' : 'autre'}, chez Lyah` : 'Ouvrir Lyah'}
              </span>
              <Icon name="next" />
            </Link>
          </li>
        )}
      </ul>
    </section>
  );
}

/** Where a thing she waits for is given: the creator's sheet, or the extension that holds the session. */
export function MissingLink({
  missing,
  className,
  label,
  children,
}: {
  missing: Pick<Missing, 'creatorId' | 'what'>;
  className: string;
  label?: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <SetupLink
      target={
        missing.what === 'session'
          ? { kind: 'page', to: '/aide/extension' }
          : { kind: 'sheet', sheet: missing.what, creatorId: CreatorIdSchema.parse(missing.creatorId) }
      }
      className={className}
      {...(label === undefined ? {} : { label })}
    >
      {children}
    </SetupLink>
  );
}
