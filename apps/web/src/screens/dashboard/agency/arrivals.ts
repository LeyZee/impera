import type { AgencyInsights, DashboardSalesSeller } from '@impera/contracts';

import type { TileWords } from './owner';
import { monthLabel, shortDate, spanText } from './period';
import { euros, SELLER_NAME } from './view';

/** The refunds that arrived in the period, by their own day (ADR 0092, amendment of 22/12/2026). */
export type RefundArrived = AgencyInsights['refundsArrived'][number];

/** Where a refund's sale falls: in the period read, before it, or before the register's first line. */
export type RefundPart = 'period' | 'older' | 'unregistered';

/** Every value of a filter. */
export const ALL = 'all';

export function refundPart(refund: Pick<RefundArrived, 'saleDay'>, from: string): RefundPart {
  if (refund.saleDay === null) return 'unregistered';
  return refund.saleDay >= from ? 'period' : 'older';
}

/** A seller's key in the filter: a member by id, the others by kind. */
export const sellerKeyOf = (seller: DashboardSalesSeller): string =>
  seller.kind === 'member' ? `member:${seller.memberId}` : seller.kind;

/** A seller as « Qui a vendu » names him. */
export const sellerLabel = (seller: DashboardSalesSeller): string =>
  seller.kind === 'member' ? seller.name : SELLER_NAME[seller.kind];

/** The same inside a sentence: « Lyah » and a member keep their capital, « sans chatteur » loses it. */
export const sellerInline = (seller: DashboardSalesSeller): string =>
  seller.kind === 'unlinked' || seller.kind === 'none'
    ? SELLER_NAME[seller.kind].toLocaleLowerCase('fr')
    : sellerLabel(seller);

/** The refunds a filter keeps: one creator or all, one seller or all. */
export const refundsKept = (
  list: readonly RefundArrived[],
  creatorId: string,
  seller: string,
): RefundArrived[] =>
  list.filter(
    (one) =>
      (creatorId === ALL || one.creatorId === creatorId) &&
      (seller === ALL || sellerKeyOf(one.seller) === seller),
  );

/** What some refunds add up to; those in dollars without a rate are counted apart, in no amount. */
export interface RefundSum {
  readonly count: number;
  readonly cents: number;
  readonly agencyCents: number;
  readonly creatorCents: number;
  readonly unpriced: number;
}

export function refundSum(list: readonly RefundArrived[]): RefundSum {
  const sum = { count: list.length, cents: 0, agencyCents: 0, creatorCents: 0, unpriced: 0 };
  for (const one of list) {
    if (one.amountMinor === null) sum.unpriced += 1;
    sum.cents += one.amountMinor ?? 0;
    sum.agencyCents += one.agencyMinor ?? 0;
    sum.creatorCents += one.creatorMinor ?? 0;
  }
  return sum;
}

/** The refunds by where their sale falls, in the order they are read. */
export const refundParts = (
  list: readonly RefundArrived[],
  from: string,
): readonly { readonly part: RefundPart; readonly sum: RefundSum }[] =>
  (['period', 'older', 'unregistered'] as const).map((part) => ({
    part,
    sum: refundSum(list.filter((one) => refundPart(one, from) === part)),
  }));

type Read = Pick<AgencyInsights, 'span' | 'from' | 'to'>;

/**
 * The period said twice inside a sentence: when the refunds arrived (« en décembre », « cette semaine », « du 9 au
 * 15 nov. ») and whose sales they are (« de décembre », « de la semaine », « du 9 au 15 nov. »).
 */
export function periodWords({ span, from, to }: Read): { readonly when: string; readonly of: string } {
  const thisYear = span.today.slice(0, 4);
  if (span.unit === 'month') {
    const [month = '', year = ''] = monthLabel(from).toLocaleLowerCase('fr').split(' ');
    const name = year === thisYear ? month : `${month} ${year}`;
    return { when: `en ${name}`, of: /^[aeiou]/u.test(name) ? `d’${name}` : `de ${name}` };
  }
  if (span.unit === 'week' && to === span.today) return { when: 'cette semaine', of: 'de la semaine' };
  if (from === to) {
    if (from === span.today) return { when: 'aujourd’hui', of: 'd’aujourd’hui' };
    const day = spanText(from, to, span.today);
    return { when: `le ${day}`, of: `du ${day}` };
  }
  const end = to.slice(0, 4) === thisYear ? shortDate(to) : `${shortDate(to)} ${to.slice(0, 4)}`;
  const start =
    from.slice(0, 7) === to.slice(0, 7)
      ? shortDate(from).replace(/ .*$/u, '')
      : from.slice(0, 4) === to.slice(0, 4)
        ? shortDate(from)
        : `${shortDate(from)} ${from.slice(0, 4)}`;
  const days = `du ${start} au ${end}`;
  return { when: days, of: days };
}

/** « 27 nov. », its year when it is not today's. */
export const saleDayLabel = (day: string, today: string): string => spanText(day, day, today);

/** « 2 remboursements ». */
export const refundCount = (n: number): string =>
  `${String(n)} ${n === 1 ? 'remboursement' : 'remboursements'}`;

/** A part's name and what the figures already did with it. */
export function partText(
  part: RefundPart,
  count: number,
  insights: Read,
): { readonly label: string; readonly detail: string } {
  const s = count === 1 ? '' : 's';
  const n = refundCount(count);
  switch (part) {
    case 'period':
      return { label: `Ventes ${periodWords(insights).of}`, detail: `${n}, déjà retiré${s} de tes chiffres` };
    case 'older':
      return {
        label: 'Ventes plus anciennes',
        detail: `${n}, retiré${s} du ${insights.span.unit === 'month' ? 'mois' : 'jour'} de la vente`,
      };
    case 'unregistered':
      return {
        label: count === 1 ? 'Vente plus ancienne que le registre' : 'Ventes plus anciennes que le registre',
        detail: `${n}, compté${s} dans aucun chiffre`,
      };
  }
}

/**
 * What the next payout may lose to the refunds of older sales, both parts read on the refund's own line, so a sale out
 * of the register counts too. « Jusqu'à »: the payouts' dates are not known here. Null without one that has an amount.
 */
export function payoutText(
  list: readonly RefundArrived[],
  from: string,
  creator: string | null,
): string | null {
  const older = list.filter((one) => one.amountMinor !== null && refundPart(one, from) !== 'period');
  if (older.length === 0) return null;
  const sum = refundSum(older);
  const rest = sum.cents - sum.agencyCents - sum.creatorCents;
  const head =
    older.length === 1
      ? 'Si cette vente ancienne était déjà dans un virement, Reveal retire ce remboursement du suivant'
      : `Si ces ${String(older.length)} ventes anciennes étaient déjà dans un virement, Reveal retire ces remboursements du suivant`;
  const parts = `jusqu’à ${euros(sum.creatorCents)} en moins pour ${creator ?? 'les créatrices'} et ${euros(sum.agencyCents)} pour l’agence.`;
  if (rest <= 0) return `${head}\u00a0: ${parts}`;
  // « Les 1,50 € » is not French: under two euros, « le reste ».
  const left = rest < 200 ? 'Le reste est' : `Les ${euros(rest)} restants sont`;
  return `${head}\u00a0: ${parts} ${left} la TVA et la part de la plateforme.`;
}

/** The refunds whose dollars have no rate: in no amount above, said rather than hidden. */
export const unpricedText = (n: number): string =>
  n === 1
    ? 'Un remboursement en dollars n’est dans aucun montant : son taux de change n’est pas connu.'
    : `${String(n)} remboursements en dollars ne sont dans aucun montant : leur taux de change n’est pas connu.`;

/** « 4, pour 94 € », the folded line; null when none arrived. */
export function refundsLine(insights: Pick<AgencyInsights, 'refundsArrived'>): string | null {
  const { count, cents, unpriced } = refundSum(insights.refundsArrived);
  if (count === 0) return null;
  return unpriced === count ? refundCount(count) : `${String(count)}, pour ${euros(cents)}`;
}

/** The same on a tile: the amount in large, how many under it; without a rate, the count alone. */
export function refundsTile(insights: Pick<AgencyInsights, 'refundsArrived'>): TileWords | null {
  const { count, cents, unpriced } = refundSum(insights.refundsArrived);
  if (count === 0) return null;
  if (unpriced === count) return { value: String(count), words: 'en dollars, sans taux de change' };
  return { value: euros(cents), words: count === 1 ? 'un seul' : `en ${String(count)} fois` };
}
