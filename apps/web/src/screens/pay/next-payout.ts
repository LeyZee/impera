import type { NextPayout } from '@impera/contracts';

import { roundAmountText } from '@/payroll/model';
import { amountText } from '@/reports/model';
import { withFirstOfMonth } from '@/scheduling/time';

/**
 * The words of « Prochain virement » (ADR 0204). Every amount, date and rule is the server's: the screen only says
 * them, always as an estimate.
 */

export type Payout = NonNullable<NextPayout['payout']>;

const DAY_MONTH = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** « 14 décembre », « 1er janvier », never cut between the two. */
export const dayMonth = (day: string): string =>
  withFirstOfMonth(DAY_MONTH.formatToParts(new Date(`${day}T00:00:00Z`))).replace(' ', '\u00a0');

/** « du 18 au 30 octobre », « du 30 novembre au 17 décembre ». */
function between(from: string, to: string): string {
  const start = dayMonth(from);
  const day = from.slice(0, 7) === to.slice(0, 7) ? (start.split('\u00a0')[0] ?? start) : start;
  return `du ${day} au ${dayMonth(to)}`;
}

/** An estimate in whole euros: cents would promise what the key does not give. */
export const about = (minor: number): string => roundAmountText(Math.round(minor / 100) * 100, 'EUR');
/** What waits under the minimum, rounded down: never « 100 € sur 100 € ». */
export const waiting = (minor: number): string => roundAmountText(Math.floor(minor / 100) * 100, 'EUR');

const salesCount = (count: number): string => (count === 1 ? '1 vente' : `${String(count)} ventes`);
const off = (minor: number): string => `−${amountText(minor, 'EUR')}`;

/** The sentence under the title: when, or why nothing leaves. */
export function payoutLead(payout: Payout): string {
  const on = `le ${dayMonth(payout.on)}`;
  if (!payout.deferred) return `De Reveal, ${on}. Estimation hors TVA`;
  if (payout.amountMinor < 0) return `Rien ${on} : les remboursements dépassent les ventes`;
  if (payout.amountMinor === 0) return `Rien ${on} : aucune vente à verser`;
  return `Rien ${on} : ${waiting(payout.amountMinor)} sur les ${about(payout.minimumMinor)} que Reveal demande`;
}

export interface PayoutLine {
  readonly key: 'sales' | 'refunded_before' | 'refund_asked' | 'refunded_after';
  readonly title: string;
  readonly detail: string;
  readonly amount: string;
}

function salesDetail(payout: Payout): string {
  const { count, from, to } = payout.sales;
  const days =
    from === null || to === null ? '' : from === to ? `, le ${dayMonth(from)}` : `, ${between(from, to)}`;
  const more = payout.complete ? '' : `. Celles d’ici au ${dayMonth(payout.salesUntil)} s’ajouteront`;
  return `${salesCount(count)}${days}${more}`;
}

/** What the amount is made of, line by line: a line that moves nothing is left out. */
export function payoutLines(payout: Payout): readonly PayoutLine[] {
  const { sales, refundedBefore: before, refundAsked: asked, refundedAfter: after } = payout;
  const lines: PayoutLine[] = [];
  if (sales.count > 0)
    lines.push({
      key: 'sales',
      title: 'Ta part des ventes validées',
      detail: salesDetail(payout),
      amount: amountText(sales.amountMinor, 'EUR'),
    });
  if (before.count > 0) {
    const one = before.count === 1;
    lines.push({
      key: 'refunded_before',
      title: one ? 'Remboursée avant le virement' : 'Remboursées avant le virement',
      detail: one
        ? '1 vente : ce fan a été remboursé, tu ne la touches pas'
        : `${salesCount(before.count)} : ces fans ont été remboursés, tu ne les touches pas`,
      amount: off(before.amountMinor),
    });
  }
  if (asked !== null && asked.count > 0) {
    const one = asked.count === 1;
    const wait = `${String(payout.holdDays)} jours`;
    lines.push({
      key: 'refund_asked',
      title: one ? 'Remboursement en cours d’étude' : 'Remboursements en cours d’étude',
      detail: one
        ? `1 vente : Reveal la retient. Si la demande est refusée, elle revient après ${wait}`
        : `${salesCount(asked.count)} : Reveal les retient. Une demande refusée revient après ${wait}`,
      amount: off(asked.amountMinor),
    });
  }
  if (after.count > 0) {
    const one = after.count === 1;
    const since =
      payout.previousOn === null
        ? one
          ? 'son virement'
          : 'leur virement'
        : `le virement du ${dayMonth(payout.previousOn)}`;
    const which = after.saleDay === null ? '1 vente' : `1 vente du ${dayMonth(after.saleDay)},`;
    lines.push({
      key: 'refunded_after',
      title: `${one ? 'Remboursée' : 'Remboursées'} après ${since}`,
      detail: one
        ? `${which} déjà versée : Reveal la reprend sur celui-ci`
        : `${salesCount(after.count)} déjà versées : Reveal les reprend sur celui-ci`,
      amount: off(after.amountMinor),
    });
  }
  return lines;
}
