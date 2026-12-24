import type { JSX } from 'react';

import { useMyFigures } from '@/payroll/api';
import { roundAmountText } from '@/payroll/model';
import { figuresCurrency, moneySlices } from '@/payroll/my-figures';
import { MoneyDonut } from '@/screens/dashboard/agency/MoneyDonut';
import '@/screens/dashboard/agency/canal.css';
import { Card } from '@/screens/dashboard/agency/Overview';
import { sharesOf } from '@/screens/dashboard/agency/view';

/** What he sold this fortnight, by kind, in net; one sentence until a sale of his is read. */
export function SoldCard(): JSX.Element | null {
  const figures = useMyFigures().data;
  if (figures === undefined) return null;
  const currency = figuresCurrency(figures);
  const slices = moneySlices(figures, currency).filter((slice) => slice.cents > 0);
  const total = slices.reduce((sum, slice) => sum + slice.cents, 0);
  const sales = slices.reduce((sum, slice) => sum + slice.sales, 0);
  const { untyped } = figures.kinds;
  const shares = sharesOf(
    slices.map((slice) => slice.cents),
    total,
  );
  return (
    <Card title="Ce que tu as vendu">
      {slices.length === 0 ? (
        <p className="ins-empty">Tes ventes s’affichent ici dès qu’elles sont relevées.</p>
      ) : (
        <MoneyDonut
          title="Ce que tu as vendu"
          parts={slices.map((slice, index) => ({
            key: slice.key,
            label: slice.label,
            colour: slice.colour,
            cents: slice.cents,
            share: shares[index] ?? 0,
            previousCents: null,
            note: `${String(slice.sales)} ${slice.sales > 1 ? 'ventes' : 'vente'}`,
          }))}
          middle={{
            value: roundAmountText(total, currency),
            words: `net, ${String(sales)} ${sales > 1 ? 'ventes' : 'vente'}`,
          }}
          against=""
          format={(cents) => roundAmountText(cents, currency)}
          rest={
            untyped === 0
              ? ''
              : untyped === 1
                ? 'Une vente attend encore son type.'
                : `${String(untyped)} ventes attendent encore leur type.`
          }
        />
      )}
    </Card>
  );
}
