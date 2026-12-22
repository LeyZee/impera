import type { AgencyInsights } from '@impera/contracts';

import { wholeEuros } from './Objectives';
import { againstWords, spanWord } from './quay-money';
import { frNumber, moneyShares, percentText } from './view';

/**
 * One figure of the strip: what it is, how much, and what it is measured against. In whole euros, all of them (Design,
 * 22/12): the cents are in « Le détail de l’argent ».
 */
export interface FigureTile {
  readonly label: string;
  readonly value: string;
  readonly note: string;
}

/** The creators' part, the agency's and the sales of a period; `creators` names the first (« Sa part »). */
export function shareTiles(insights: AgencyInsights, creators: string): FigureTile[] {
  const { current } = insights.totals;
  const shares = moneyShares(current).ofNet;
  const ofNet = (share: number): string =>
    current.netMinor > 0 ? `${percentText(share)} du net` : 'aucun net sur la période';
  const kept = current.sales - current.refunds;
  return [
    { label: creators, value: wholeEuros(current.creatorMinor), note: ofNet(shares.creator) },
    { label: 'Part de l’agence', value: wholeEuros(current.agencyMinor), note: ofNet(shares.agency) },
    {
      label: 'Ventes',
      value: frNumber(current.sales),
      note:
        kept > 0
          ? `${frNumber(Math.round(current.revenueMinor / kept / 100))}\u00a0€ en moyenne`
          : 'aucune sur la période',
    },
  ];
}

/** The revenue, against the period before when there is one to compare with. */
export function revenueTile(insights: AgencyInsights): FigureTile {
  return {
    label: 'Chiffre d’affaires',
    value: wholeEuros(insights.totals.current.revenueMinor),
    note: againstWords(insights) ?? spanWord(insights),
  };
}
