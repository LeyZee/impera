import type { FanSales, FanStanding } from '@impera/contracts';
import type { JSX } from 'react';

import { spentWords } from '../FanList';

import { lastVisitWords, offersWords, standingWords } from './words';

import { Ring } from '@/shell/figures/figures';
import type { FloatingTip } from '@/shell/figures/tip';

/** What he is worth, first: what he spent, his tier, and of the paid media offered to him how many he unlocked. */
export function Money({
  standing,
  lastOnlineAt,
  sales,
  tip,
}: {
  standing: FanStanding;
  /** When he was last seen on the platform; `null` when it does not say. */
  lastOnlineAt: string | null;
  /** `null` while it is not read, or when nothing of his money may guide who writes to him. */
  sales: FanSales | null;
  tip: FloatingTip;
}): JSX.Element {
  const says = standingWords(standing);
  const offers = sales === null ? null : offersWords(sales.offers);
  return (
    <div className="fs-money">
      <div>
        <p className="fs-money__sum nv-num" data-none={standing.spentMinor === 0 ? 'true' : undefined}>
          {standing.spentMinor === 0 ? 'Rien dépensé' : spentWords(standing.spentMinor)}
        </p>
        {says === null ? null : <p className="fs-quiet">{says}</p>}
        {lastOnlineAt === null ? null : (
          <p className="fs-quiet">{lastVisitWords(lastOnlineAt, new Date())}</p>
        )}
      </div>
      {sales === null || offers === null ? null : (
        <div
          className="fs-ring"
          tabIndex={0}
          {...tip.bind({ title: offers, compact: true }, { around: true, still: true })}
        >
          <Ring share={sales.offers.bought / sales.offers.offered} label={offers} colour="var(--nv-ink)">
            {`${String(sales.offers.bought)}/${String(sales.offers.offered)}`}
          </Ring>
          <span className="fs-quiet" aria-hidden="true">
            médias achetés
          </span>
        </div>
      )}
    </div>
  );
}
