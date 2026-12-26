// @vitest-environment jsdom
import type { CreatorEarnings, Currency } from '@impera/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import { HerMonthLine } from './HerMonthLine';

/* Invented amounts (ADR 0010). */
const total = (currency: Currency, creatorMinor: number): CreatorEarnings['totals'][number] => ({
  currency,
  sales: 1,
  refunds: 0,
  grossInclVatMinor: 0,
  grossExclVatMinor: 0,
  netMinor: 0,
  agencyMinor: 0,
  creatorMinor,
  shareOfNetBp: null,
  agencyShareOfNetBp: null,
  shareOfPaidBp: null,
});
const month: CreatorEarnings = {
  period: 'month',
  from: '2026-12-01',
  to: '2026-12-31',
  estimated: true,
  latest: true,
  since: '2026-09-01',
  totals: [total('EUR', 58_100), total('USD', 1_200)],
  days: [],
  lines: [],
  linesOmitted: 0,
  refundsWithoutSale: 0,
};

vi.mock('@/screens/sales/api', () => ({ useCreatorEarnings: () => ({ data: month }) }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

afterEach(cleanup);

it('says what she sold in another currency beside her month in one line (recette 25/12)', () => {
  render(<HerMonthLine now={new Date('2026-12-23T08:30:00Z')} />);
  const words = screen.getByRole('link').textContent.replace(/[\u00a0\u202f]/gu, ' ');
  expect(words).toBe('Ta part de décembre12 $ ce mois-ci581 €');
});
