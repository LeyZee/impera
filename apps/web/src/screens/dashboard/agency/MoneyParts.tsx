import type { AgencyInsights } from '@impera/contracts';
import type { JSX } from 'react';

import { MoneyDonut, type MoneyPart } from './MoneyDonut';
import { wholeEuros } from './Objectives';
import { goesParts } from './owner';
import { comparable } from './period';
import { versusName } from './quay-money';
import { frNumber, OTHER_KINDS_NOTE, ringSlices, sharesOf } from './view';

/** « par rapport à novembre à la même date », « par rapport au 22 déc. ». */
export const againstOf = (insights: AgencyInsights): string => {
  const name = versusName(insights);
  return `par rapport ${name.startsWith('le ') ? `au ${name.slice(3)}` : `à ${name}`}`;
};

/** Where the money comes from: the sales' kinds in their fixed order and colours, those with a sale. */
export function fromParts(insights: Pick<AgencyInsights, 'kinds'>, compared: boolean): MoneyPart[] {
  const slices = ringSlices(insights.kinds).filter((slice) => slice.cents > 0);
  const shares = sharesOf(
    slices.map((slice) => slice.cents),
    slices.reduce((sum, slice) => sum + slice.cents, 0),
  );
  return slices.map((slice, i) => ({
    key: slice.key,
    label: slice.label,
    cents: slice.cents,
    share: shares[i] ?? 0,
    colour: slice.colour,
    previousCents: compared ? slice.previousCents : null,
    ...(slice.key === 'other' ? { note: OTHER_KINDS_NOTE } : {}),
  }));
}

/** The same as a ring; how many sales, at rest. */
export function MoneyFrom({ insights }: { insights: AgencyInsights }): JSX.Element {
  const parts = fromParts(insights, comparable(insights));
  if (parts.length === 0) return <p className="ins-empty">Aucune vente sur la période.</p>;
  const { revenueMinor, sales } = insights.totals.current;
  return (
    <MoneyDonut
      title="D’où vient l’argent"
      parts={parts}
      middle={{
        value: `${frNumber(sales)} ${sales > 1 ? 'ventes' : 'vente'}`,
        words: sales > 0 ? `${wholeEuros(revenueMinor / sales)} en moyenne` : '',
      }}
      against={againstOf(insights)}
    />
  );
}

/**
 * Where it goes: the agency, the creators, the platform and the VAT; what the agency keeps, at rest. On one creator's
 * page (`her`), what she keeps.
 */
export function MoneyGoes({
  insights,
  several,
  her,
}: {
  insights: AgencyInsights;
  several: boolean;
  /** Her name, on her own page. */
  her?: string;
}): JSX.Element {
  const { agencyMinor, creatorMinor } = insights.totals.current;
  return (
    <MoneyDonut
      title="Où va l’argent"
      parts={goesParts(insights, several, comparable(insights))}
      middle={
        her === undefined
          ? { value: wholeEuros(agencyMinor), words: 'pour l’agence' }
          : { value: wholeEuros(creatorMinor), words: `pour ${her}` }
      }
      against={againstOf(insights)}
    />
  );
}
