import type { AgencyInsights } from '@impera/contracts';
import type { JSX } from 'react';

import { MoneyDonut, type MoneyPart } from './MoneyDonut';
import { againstOf } from './MoneyParts';
import { wholeEuros } from './Objectives';
import { comparable } from './period';
import { frNumber, sellerRanking, sharesOf } from './view';

/** The members named in the ring; the others are one part. */
const NAMED = 5;
/** The team in ink and greys (Design, 23/12), from the one who sold most; only Lyah has a colour. */
const TEAM = [100, 76, 58, 44, 34] as const;
const grey = (rank: number): string =>
  `color-mix(in srgb, var(--nv-ink) ${String(TEAM[rank] ?? 28)}%, var(--nv-plate))`;

type SellerPart = Pick<MoneyPart, 'key' | 'label' | 'colour' | 'cents'> & { readonly before: number };

/** Who sold in the register, as a ring: the members, Lyah, then what is no one's. */
export function sellerParts(insights: AgencyInsights): readonly MoneyPart[] {
  const { ranked, rest } = sellerRanking(insights.sellers);
  const compared = comparable(insights);
  const sum = (list: AgencyInsights['sellers'], of: 'revenueMinor' | 'previousRevenueMinor'): number =>
    list.reduce((total, one) => total + one[of], 0);
  const sold = ranked.filter((one) => one.revenueMinor > 0);
  let rank = 0;
  const parts = sold.slice(0, NAMED).map((one): SellerPart => ({
    key: one.seller.kind === 'member' ? one.seller.memberId : one.seller.kind,
    label: one.seller.kind === 'member' ? one.seller.name : 'Lyah',
    colour: one.seller.kind === 'agent' ? 'var(--nv-mean-lyah)' : grey(rank++),
    cents: one.revenueMinor,
    before: one.previousRevenueMinor,
  }));
  const others = sold.slice(NAMED);
  if (others.length > 0)
    parts.push({
      key: 'others',
      label: others.length === 1 ? 'Un autre' : `${String(others.length)} autres`,
      colour: grey(NAMED),
      cents: sum(others, 'revenueMinor'),
      before: sum(others, 'previousRevenueMinor'),
    });
  const nobody = Math.max(0, sum(rest, 'revenueMinor'));
  if (nobody > 0)
    parts.push({
      key: 'nobody',
      label: 'Sans vendeur',
      // Opaque: a see-through grey read darker on the ring's track than on its key.
      colour: 'color-mix(in srgb, var(--nv-ink) 16%, var(--nv-void))',
      cents: nobody,
      before: sum(rest, 'previousRevenueMinor'),
    });
  const shares = sharesOf(
    parts.map((part) => part.cents),
    parts.reduce((total, part) => total + part.cents, 0),
  );
  return parts.map(({ before, ...part }, i): MoneyPart => ({
    ...part,
    share: shares[i] ?? 0,
    previousCents: compared ? before : null,
    ...(part.key === 'nobody' ? { note: 'Abonnements, tips spontanés, compte à relier' } : {}),
  }));
}

export function SellersDonut({ insights }: { insights: AgencyInsights }): JSX.Element {
  const { revenueMinor, sales } = insights.totals.current;
  return (
    <MoneyDonut
      title="Qui a vendu"
      parts={sellerParts(insights)}
      middle={{
        value: `${frNumber(sales)} ${sales > 1 ? 'ventes' : 'vente'}`,
        words: sales > 0 ? `${wholeEuros(revenueMinor / sales)} en moyenne` : '',
      }}
      against={againstOf(insights)}
    />
  );
}
