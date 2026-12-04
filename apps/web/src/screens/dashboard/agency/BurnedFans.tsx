import type { AgencyBurnedFans } from '@impera/contracts';
import type { JSX } from 'react';

import { burnDetail, burnRate, burnRows, unsetNames } from './burned';
import './burned.css';

/**
 * « Fans brûlés » opened (ADR 0186): the AI and the team on the same rule, then each chatter the planning names. A
 * statistic to watch, never a sanction; what is not set yet or not measurable is said, never guessed.
 */
export function BurnedFansCard({ burned }: { burned: AgencyBurnedFans }): JSX.Element {
  const rows = burnRows(burned);
  const unset = unsetNames(burned);
  const silenceDays = [
    ...new Set(burned.creators.flatMap((one) => (one.state === 'counted' ? [one.silenceDays] : []))),
  ];
  const unattributed = burned.creators.reduce(
    (sum, one) => sum + (one.state === 'counted' ? one.unattributed : 0),
    0,
  );
  return (
    <div className="nv-plate own-burn">
      <ul className="own-burn__rows">
        {rows.map((row) => {
          const rate = burnRate(row.tally);
          return (
            <li key={row.key} className="own-burn__row" data-chatter={row.chatter ? '' : undefined}>
              <span className="own-burn__who">{row.label}</span>
              <span className="own-burn__rate">{rate === null ? '—' : `${String(rate)} %`}</span>
              {/* One scale for every line, 0 to 100 %: the eye compares the AI, the team and each chatter. */}
              <span className="ins-rank__bar own-burn__bar" aria-hidden="true">
                <span
                  style={{
                    '--_w': `${String(rate === null || rate === 0 ? 0 : Math.max(2, Math.min(100, rate)))}%`,
                  }}
                />
              </span>
              <span className="own-burn__detail">
                {row.tally.held === 0 ? 'aucun fan acquis suivi sur la période' : burnDetail(row.tally)}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="own-burn__note">
        « L’a dit » : il s’est plaint (bot, IA, arnaque…) ou a demandé un remboursement. « En silence » : plus
        un mot depuis{' '}
        {silenceDays.length === 1 ? `${String(silenceDays[0])} jours` : 'le nombre de jours réglé'} malgré nos
        messages. Le chatteur est déduit du planning (seul en poste à ce moment-là).
        {unattributed > 0
          ? ` ${String(unattributed)} perdu${unattributed > 1 ? 's' : ''} sans message de notre part autour : compté${unattributed > 1 ? 's' : ''} pour personne.`
          : ''}
      </p>
      {unset.length === 0 ? null : (
        <p className="own-burn__note" role="note">
          Pas encore compté pour {unset.join(', ')} : le propriétaire saisit la règle dans Créatrices › Compte
          › Fans brûlés.
        </p>
      )}
    </div>
  );
}
