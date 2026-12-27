import { agoWords, type FanSales, type FanStanding } from '@impera/contracts';
import { useState, type JSX, type ReactNode } from 'react';

import { MediaType } from '../MediaType';
import { euros } from '../flags-model';

import { More } from './More';
import {
  missedWords,
  offersWords,
  onDay,
  prefersWords,
  pricesWords,
  purchaseLine,
  purchaseWords,
  usualTimeWords,
} from './words';

import { Ring } from '@/shell/figures/figures';
import type { FloatingTip } from '@/shell/figures/tip';

/** Fewer purchases draw nothing the list does not already say. */
const BARS_FROM = 3;
const BARS_MAX = 12;

/**
 * « Ses ventes »: his last purchases as small bars, facing them what he unlocked of the paid media offered to him, his
 * desire, then in one line each what helps sell to him tonight, and every purchase behind a fold. Only what the server
 * gives is said: it keeps back what could be chance.
 */
export function Sales({
  sales,
  standing,
  desire,
  tip,
}: {
  sales: FanSales;
  standing: FanStanding | null;
  /** His desire, on its own line; null when he has no score yet. */
  desire: ReactNode;
  tip: FloatingTip;
}): JSX.Element | null {
  const [open, setOpen] = useState(false);
  const last = sales.latest[0];
  const offers = offersWords(sales.offers);
  if (last === undefined && sales.missed === null && offers === null && desire === null) return null;
  const now = new Date();
  const bars = sales.latest.slice(0, BARS_MAX).reverse();
  const top = Math.max(1, ...bars.map((bar) => bar.amountMinor));
  // The platform's register can say when before it says what: his standing then keeps the date alone.
  const lastAt = last?.at ?? standing?.lastPurchaseAt ?? null;
  return (
    <section className="fs-part" aria-labelledby="fs-sales">
      <div className="fs-sales">
        <div>
          <h3 className="nv-h3 fs-title" id="fs-sales">
            Ses ventes
          </h3>
          {bars.length < BARS_FROM || sales.prices === null ? null : (
            <>
              <div className="fs-bars">
                {bars.map((bar, index) => {
                  const says = purchaseLine(bar);
                  return (
                    <span
                      key={`${bar.at}-${String(index)}`}
                      className="fs-bar"
                      role="img"
                      aria-label={says}
                      tabIndex={0}
                      style={{ '--_v': `${String((bar.amountMinor / top) * 100)}%` }}
                      {...tip.bind({ title: says, compact: true }, { around: true, still: true })}
                    />
                  );
                })}
              </div>
              <p className="fs-quiet nv-num">{pricesWords(sales.prices)}</p>
            </>
          )}
        </div>
        {offers === null ? null : (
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
      {desire}
      <dl className="fs-lines">
        {lastAt === null ? null : (
          <Line label="Dernier achat">
            {last === undefined
              ? agoWords(lastAt, now)
              : `${euros(last.amountMinor)}, ${agoWords(lastAt, now)}`}
          </Line>
        )}
        {sales.prefers === null ? null : (
          <Line label="Achète surtout">
            <MediaType kind={sales.prefers.media}>{prefersWords(sales.prefers)}</MediaType>
          </Line>
        )}
        {sales.usualTime === null ? null : <Line label="Quand">{usualTimeWords(sales.usualTime)}</Line>}
        {sales.missed === null ? null : (
          <Line label="Pas acheté">
            <MediaType kind={sales.missed.media}>{missedWords(sales.missed)}</MediaType>
          </Line>
        )}
      </dl>
      {sales.count < 2 ? null : (
        <More
          label={open ? 'Voir moins' : `Voir ses ${String(sales.count)} achats`}
          open={open}
          onToggle={() => {
            setOpen(!open);
          }}
        >
          <dl className="fs-lines">
            {sales.byType.map((one) => (
              <Line key={one.type} label={purchaseWords(one.type)}>
                {euros(one.amountMinor)}
              </Line>
            ))}
          </dl>
          <ul className="fs-list fs-history">
            {sales.latest.map((one, index) => (
              <li key={`${one.at}-${String(index)}`}>
                <span>
                  {purchaseWords(one.type)}
                  <small className="nv-num">{onDay(one.at)}</small>
                </span>
                <b className="nv-num">{euros(one.amountMinor)}</b>
              </li>
            ))}
          </ul>
          {sales.count > sales.latest.length ? (
            <p className="fs-quiet">{`Les ${String(sales.latest.length)} derniers`}</p>
          ) : null}
        </More>
      )}
    </section>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div className="fs-line">
      <dt>{label}</dt>
      <dd className="nv-num">{children}</dd>
    </div>
  );
}
