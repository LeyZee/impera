import type { AgencyInsights } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  partText,
  payoutText,
  periodWords,
  refundParts,
  refundsKept,
  refundsLine,
  refundsTile,
  saleDayLabel,
  unpricedText,
  type RefundArrived,
} from './arrivals';
import { AGENCY_WEEK, LINA } from './fixture';

const plain = (text: string | null): string => (text ?? '').replace(/\u00a0|\u202f/gu, ' ');
const LIST = AGENCY_WEEK.refundsArrived;
const { from } = AGENCY_WEEK;

const read = (
  unit: AgencyInsights['span']['unit'],
  days: readonly [string, string],
  today = '2026-12-22',
): Pick<AgencyInsights, 'span' | 'from' | 'to'> => ({
  span: { unit, partial: false, end: days[1], compare: 'previous', today },
  from: days[0],
  to: days[1],
});

const dollars = (one: RefundArrived): RefundArrived => ({
  ...one,
  amountMinor: null,
  agencyMinor: null,
  creatorMinor: null,
});

describe('the refunds that arrived in the period (ADR 0092, 22/12/2026)', () => {
  it('cuts them by where their sale falls, the period’s first day in it', () => {
    expect(refundParts(LIST, from).map(({ part, sum }) => [part, sum.count, sum.cents])).toEqual([
      ['period', 2, 4_000],
      ['older', 2, 5_400],
      ['unregistered', 1, 1_200],
    ]);
    expect(refundParts(LIST, '2026-10-21')[0]?.sum.count).toBe(3);
  });

  it('keeps one creator’s, one seller’s, or both', () => {
    expect(refundsKept(LIST, LINA, 'all')).toHaveLength(3);
    expect(refundsKept(LIST, 'all', 'none')).toHaveLength(2);
    expect(refundsKept(LIST, LINA, 'agent')).toHaveLength(1);
  });

  it('names the period inside a sentence, whatever its unit', () => {
    const words = (...args: Parameters<typeof read>) => {
      const { when, of } = periodWords(read(...args));
      return [plain(when), plain(of)];
    };
    expect(words('month', ['2026-12-01', '2026-12-22'])).toEqual(['en décembre', 'de décembre']);
    expect(words('month', ['2026-10-01', '2026-10-31'])).toEqual(['en octobre', 'd’octobre']);
    expect(words('month', ['2025-08-01', '2025-08-31'])).toEqual(['en août 2025', 'd’août 2025']);
    expect(words('week', ['2026-12-21', '2026-12-22'])).toEqual(['cette semaine', 'de la semaine']);
    expect(words('week', ['2026-12-14', '2026-12-20'])).toEqual(['du 14 au 20 déc.', 'du 14 au 20 déc.']);
    expect(words('day', ['2026-12-22', '2026-12-22'])).toEqual(['aujourd’hui', 'd’aujourd’hui']);
    expect(words('day', ['2026-12-21', '2026-12-21'])).toEqual(['le 21 déc.', 'du 21 déc.']);
    expect(words('custom', ['2026-09-28', '2026-10-04'])[0]).toBe('du 28 sept. au 4 oct.');
    expect(words('custom', ['2026-10-01', '2026-10-09'])[0]).toBe('du 1er au 9 oct.');
    expect(words('rolling', ['2025-12-20', '2026-01-10'], '2026-01-10')[0]).toBe(
      'du 20 déc. 2025 au 10 janv.',
    );
  });

  it('says what the figures did with each part, in the singular too', () => {
    const month = read('month', ['2026-12-01', '2026-12-22']);
    expect(partText('older', 2, month).detail).toBe('2 remboursements, retirés du mois de la vente');
    expect(partText('older', 1, read('week', ['2026-12-14', '2026-12-20'])).detail).toBe(
      '1 remboursement, retiré du jour de la vente',
    );
    expect(partText('unregistered', 1, month)).toEqual({
      label: 'Vente plus ancienne que le registre',
      detail: '1 remboursement, compté dans aucun chiffre',
    });
  });

  it('counts what the next payout may lose, a sale out of the register included, the period’s never', () => {
    expect(plain(payoutText(LIST, from, null))).toBe(
      'Si ces 3 ventes anciennes étaient déjà dans un virement, Reveal retire ces remboursements du suivant : ' +
        'jusqu’à 26,40 € en moins pour les créatrices et 17,60 € pour l’agence. ' +
        'Les 22 € restants sont la TVA et la part de la plateforme.',
    );
    expect(plain(payoutText(LIST.slice(2, 3), from, 'Lina Test'))).toContain(
      'Si cette vente ancienne était déjà dans un virement, Reveal retire ce remboursement du suivant : ' +
        'jusqu’à 12 € en moins pour Lina Test et 8 € pour l’agence.',
    );
    expect(payoutText(LIST.slice(0, 2), from, null)).toBeNull();
    expect(payoutText(LIST.slice(2, 3).map(dollars), from, null)).toBeNull();
  });

  it('answers in one line, and never says dollars without a rate as zero euros', () => {
    expect(refundsLine({ refundsArrived: [] })).toBeNull();
    expect(plain(refundsLine({ refundsArrived: LIST }))).toBe('5, pour 106 €');
    expect(refundsLine({ refundsArrived: LIST.slice(0, 1).map(dollars) })).toBe('1 remboursement');
    expect(unpricedText(1)).toContain('dans aucun montant');
  });

  it('answers the same on a tile', () => {
    expect(refundsTile({ refundsArrived: [] })).toBeNull();
    expect(plain(refundsTile({ refundsArrived: LIST })?.value ?? null)).toBe('106 €');
    expect(refundsTile({ refundsArrived: LIST })?.words).toBe('en 5 fois');
    expect(refundsTile({ refundsArrived: LIST.slice(0, 1).map(dollars) })).toEqual({
      value: '1',
      words: 'en dollars, sans taux de change',
    });
  });

  it('gives a sale’s day its year when it is not today’s', () => {
    expect(plain(saleDayLabel('2026-11-27', '2026-12-22'))).toBe('27 nov.');
    expect(plain(saleDayLabel('2025-12-30', '2026-01-03'))).toBe('30 déc. 2025');
  });
});
