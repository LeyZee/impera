import type { AgencyInsights } from '@impera/contracts';
import { useState, type JSX } from 'react';

import {
  ALL,
  partText,
  payoutText,
  periodWords,
  refundCount,
  refundPart,
  refundParts,
  refundsKept,
  refundSum,
  saleDayLabel,
  sellerInline,
  sellerKeyOf,
  sellerLabel,
  unpricedText,
  type RefundPart,
} from './arrivals';
import { eurosAlike, REFUND_KIND, refundDateLabel } from './view';
import './agency.css';
import './canal.css';

import { Select, type SelectOption } from '@/shell/Select';

/** The period's sales quiet, the older ones in ink: they are what a payout may lose. */
const PART_COLOUR: Readonly<Record<RefundPart, string>> = {
  period: 'color-mix(in oklab, var(--nv-ink) 35%, transparent)',
  older: 'var(--nv-ink)',
  unregistered: 'var(--nv-ink-muted)',
};
const hatched = (part: RefundPart): '' | undefined => (part === 'unregistered' ? '' : undefined);

/**
 * The refunds that arrived in the period, by their own day (ADR 0092, amendment of 22/12/2026): their total, cut by
 * where their sale falls, what the next payout may lose, then one by one. Read only; the filters lead every figure,
 * each shown only when it has a choice to make.
 */
export function Refunds({ insights }: { insights: AgencyInsights }): JSX.Element {
  const [creatorId, setCreatorId] = useState<string>(ALL);
  const [seller, setSeller] = useState<string>(ALL);
  const list = insights.refundsArrived;
  const names = new Map(insights.creators.map((one) => [one.creatorId, one.name] as const));
  const creatorChoices: SelectOption<string>[] = [
    { value: ALL, label: 'Toutes les créatrices' },
    ...insights.creators
      .filter((one) => list.some((refund) => refund.creatorId === one.creatorId))
      .map((one) => ({ value: one.creatorId, label: one.name })),
  ];
  const sellers = new Map(list.map((one) => [sellerKeyOf(one.seller), one.seller] as const));
  const sellerChoices: SelectOption<string>[] = [
    { value: ALL, label: 'Tous les chatteurs' },
    ...[...sellers].map(([value, one]) => ({ value, label: sellerLabel(one) })),
  ];
  const several = insights.creators.length > 1;
  const kept = refundsKept(list, creatorId, seller);
  const chosenCreator = insights.creators.find((one) => one.creatorId === creatorId)?.name;
  const chosenSeller = sellers.get(seller);
  const caption = [
    `Arrivés ${periodWords(insights).when}`,
    ...(chosenCreator === undefined ? [] : [chosenCreator]),
    ...(chosenSeller === undefined ? [] : [sellerInline(chosenSeller)]),
  ].join(', ');
  const total = refundSum(kept);
  const parts = refundParts(kept, insights.from).filter(({ sum }) => sum.count > 0);
  const alone = parts.length === 1 && parts[0]?.part === 'period';
  const drawn = parts.filter(({ sum }) => sum.cents > 0);
  const partMoney = eurosAlike([total.cents, ...parts.map(({ sum }) => sum.cents)]);
  const lineMoney = eurosAlike(kept.map((one) => one.amountMinor ?? 0));
  const payout = payoutText(
    kept,
    insights.from,
    chosenCreator ?? (several ? null : (insights.creators[0]?.name ?? null)),
  );
  return (
    <div className="nv-plate ins-refunds">
      <div aria-live="polite" aria-atomic="true">
        <p className="ins-refunds__when">{caption}</p>
        {kept.length === 0 ? (
          <p className="ins-refunds__note">Aucun remboursement pour ce choix.</p>
        ) : (
          <p className="ins-refunds__total">
            {total.unpriced === total.count ? '—' : partMoney(total.cents)}
          </p>
        )}
      </div>
      {alone ? (
        <p className="ins-refunds__note">{partText('period', total.count, insights).detail}</p>
      ) : (
        <>
          {drawn.length > 1 ? (
            <div className="ins-refunds__bar">
              <div className="cnl-money__bar" aria-hidden="true">
                {drawn.map(({ part, sum }) => (
                  <span
                    key={part}
                    className="cnl-money__part"
                    data-hatched={hatched(part)}
                    style={{ '--_c': PART_COLOUR[part], flexGrow: sum.cents }}
                  />
                ))}
              </div>
            </div>
          ) : null}
          <ul className="ins-refunds__parts">
            {parts.map(({ part, sum }) => {
              const { label, detail } = partText(part, sum.count, insights);
              return (
                <li key={part} className="ins-refunds__part">
                  <span
                    className="cnl-money__dot"
                    data-hatched={hatched(part)}
                    style={{ '--_c': PART_COLOUR[part] }}
                    aria-hidden="true"
                  />
                  <span>
                    {label}
                    <small>{detail}</small>
                  </span>
                  <b className="nv-num">{sum.unpriced === sum.count ? '—' : partMoney(sum.cents)}</b>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {payout === null ? null : <p className="ins-refunds__note">{payout}</p>}
      {total.unpriced === 0 ? null : <p className="ins-refunds__note">{unpricedText(total.unpriced)}</p>}
      {creatorChoices.length > 2 || sellerChoices.length > 2 ? (
        <div className="ins-refunds__filters">
          {several && creatorChoices.length > 2 ? (
            <Select
              className="ins-refunds__select"
              ariaLabel="Créatrice"
              listWidth="options"
              search="never"
              value={creatorId}
              options={creatorChoices}
              onChange={setCreatorId}
            />
          ) : null}
          {sellerChoices.length > 2 ? (
            <Select
              className="ins-refunds__select"
              ariaLabel="Chatteur de la vente"
              listWidth="options"
              search="never"
              value={seller}
              options={sellerChoices}
              onChange={setSeller}
            />
          ) : null}
        </div>
      ) : null}
      {kept.length === 0 ? null : (
        <table className="ins-refunds__table" aria-label={`${refundCount(kept.length)}, un par un`}>
          <thead>
            <tr>
              <th scope="col">Remboursé le</th>
              {several ? <th scope="col">Créatrice</th> : null}
              <th scope="col">Type</th>
              <th scope="col" className="ins-refunds__money">
                Montant
              </th>
              <th scope="col" className="ins-refunds__seller">
                Chatteur de la vente
              </th>
              <th scope="col">Vente du</th>
            </tr>
          </thead>
          <tbody>
            {kept.map((one, i) => (
              <tr key={`${one.refundedAt}-${String(i)}`}>
                <td className="ins-refunds__date">{refundDateLabel(one.refundedAt, insights.timeZone)}</td>
                {several ? <td className="ins-refunds__who">{names.get(one.creatorId) ?? '—'}</td> : null}
                <td className="ins-refunds__kind">
                  {REFUND_KIND[one.kind]}
                  <span className="ins-refunds__phone">, {sellerInline(one.seller)}</span>
                </td>
                <td className="ins-refunds__money">
                  {one.amountMinor === null ? '—' : lineMoney(one.amountMinor)}
                </td>
                <td className="ins-refunds__seller">{sellerLabel(one.seller)}</td>
                <td className="ins-refunds__sale" data-part={refundPart(one, insights.from)}>
                  {one.saleDay === null ? (
                    <>
                      <span className="ins-refunds__phone">vente </span>hors registre
                    </>
                  ) : (
                    <>
                      <span className="ins-refunds__phone">vente du </span>
                      {saleDayLabel(one.saleDay, insights.span.today)}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
