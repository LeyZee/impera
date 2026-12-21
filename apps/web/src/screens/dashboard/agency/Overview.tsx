import type { AgencyInsights } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX, type ReactNode } from 'react';

import { CountUp } from '../parts';

import { Delta } from './AgencyInsights';
import type { Pace } from './owner';
import { figuresOf, type Figure, type Unread, type Verdict } from './verdict';
import { eurosAlike, frNumber } from './view';

import { Meter, Spark } from '@/shell/figures/figures';

/*
 * The pieces of the owner's Dashboard as the maquette validated on 04/12/2026 (Nuit pro, lot 2): the verdict in the
 * title, four figures, and the cards of the grid. Each card is a plate with its title, its quiet line and, at its
 * right, where it leads.
 */

const DOT: Readonly<Record<Verdict['tone'], string>> = {
  up: ' nv-tone--ok',
  down: ' nv-tone--warn',
  flat: '',
};

/** The page's title: the answer, its dot first (green on its way, amber short, grey with nothing to compare). */
export function VerdictTitle({ verdict }: { verdict: Verdict }): JSX.Element {
  return (
    <span className="ovw-verdict">
      <span className={`nv-dot${DOT[verdict.tone]}`} aria-hidden="true" />
      <span>{verdict.text}</span>
    </span>
  );
}

/** A series is never green (Design 05/12): the revenue in ink, each part in its key's colour. */
const SPARK: Readonly<Record<Figure['key'], string>> = {
  revenue: 'var(--nv-data-1)',
  agency: 'var(--nv-mean-agency)',
  creator: 'var(--nv-mean-creator)',
  sales: 'var(--nv-data-1)',
};

const formatCount = (count: number): string => frNumber(Math.round(count));

/**
 * One figure: its label (its key's colour when it is a part of the split), its value, its change, its curve. Sales not
 * counted take the curve's place on the revenue (audit UX P1): the figure says less than the platform, and why.
 */
function FigureTile({
  figure,
  amount,
  unread,
  onOpen,
}: {
  figure: Figure;
  /** Writes its euros as the tiles beside it do. */
  amount: (cents: number) => string;
  unread: Unread | null;
  onOpen?: () => void;
}): JSX.Element {
  const value = figure.cents ?? figure.count ?? 0;
  const tone = value >= figure.previous ? 'up' : 'down';
  return (
    <div
      className={onOpen === undefined ? 'nv-plate ovw-fig' : 'nv-plate ovw-fig ovw-fig--opens'}
      data-figure={figure.key}
    >
      {/* The whole tile opens the money's detail: one button laid over it, under the tile's own link (the sales the
          revenue does not count), so that no control sits inside another (Design 10/12: only a card that leads
          somewhere answers the pointer). */}
      {onOpen === undefined ? null : (
        <button
          type="button"
          className="ovw-fig__open"
          aria-label={`${figure.label} : ouvrir le détail de l’argent`}
          onClick={onOpen}
        />
      )}
      <span className="ovw-fig__label">
        {figure.part === null ? null : <span className="nv-key" data-part={figure.part} aria-hidden="true" />}
        {figure.label}
      </span>
      <CountUp
        className="ovw-fig__value"
        value={value}
        format={figure.cents === null ? formatCount : (cents) => amount(Math.round(cents))}
      />
      <span className="ovw-fig__sub">
        <Delta current={value} previous={figure.previous} />
        <span>{figure.sub}</span>
      </span>
      {figure.meter === null ? null : (
        <span className="ovw-fig__meter">
          <Meter
            percent={figure.meter.percent}
            {...(figure.meter.mark === null ? {} : { mark: figure.meter.mark })}
            {...(figure.meter.colour === null ? {} : { colour: figure.meter.colour })}
            label={figure.meter.label}
          />
          {figure.meter.caption === null ? null : (
            <span className="ovw-fig__caption" aria-hidden="true">
              {figure.meter.caption}
            </span>
          )}
        </span>
      )}
      {unread === null ? null : (
        <Link to="/reglages/ventes" className="ovw-fig__unread" data-tone={unread.tone}>
          <span className={`nv-dot nv-tone--${unread.tone}`} aria-hidden="true" />
          <span>{unread.text}</span>
        </Link>
      )}
      {figure.spark === null || unread !== null ? null : (
        <span className="ovw-fig__spark">
          <Spark values={figure.spark} tone={tone} colour={SPARK[figure.key]} />
        </span>
      )}
    </div>
  );
}

/** The four figures at the top, one line of four on a computer, two by two on a phone. */
export function Figures({
  insights,
  pace,
  unread,
  onOpen,
}: {
  insights: AgencyInsights;
  pace: Pace | null;
  /** Opens « Le détail de l'argent » under the figures: each tile leads there (Charles 10/12, cards that answer a hover). */
  onOpen?: () => void;
  /** Sales the revenue does not count yet, the owner's to mend; null when all is counted or for anyone else. */
  unread: Unread | null;
}): JSX.Element {
  const figures = figuresOf(insights, pace);
  const amount = eurosAlike(figures.flatMap((figure) => (figure.cents === null ? [] : [figure.cents])));
  return (
    <div className="ovw-figs" role="group" aria-label="Les chiffres de la période">
      {figures.map((figure) => (
        <FigureTile
          key={figure.key}
          figure={figure}
          amount={amount}
          unread={figure.key === 'revenue' ? unread : null}
          {...(onOpen === undefined ? {} : { onOpen })}
        />
      ))}
    </div>
  );
}

/** A card of the grid: a plate, its title and quiet line, what it leads to at its right, then its body. */
export function Card({
  title,
  sub,
  link,
  area,
  id,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  link?: ReactNode;
  /** Its place in the page's grid (`grid-area`). */
  area: string;
  id?: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="nv-plate ovw-card" id={id} data-area={area} style={{ gridArea: area }}>
      <header className="ovw-card__head">
        <div className="ovw-card__title">
          <h2 className="nv-h3 ovw-card__h">{title}</h2>
          {sub === undefined ? null : <p className="ovw-card__sub">{sub}</p>}
        </div>
        {link}
      </header>
      {children}
    </section>
  );
}

/**
 * The period's controls: on a computer, the bar itself; on a phone, one row that says what is read and opens the bar
 * (Design, maquette du 04/12: one folded row of controls, the answer stays at the top).
 */
export function PeriodControls({
  summary,
  children,
}: {
  summary: string | null;
  children: ReactNode;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="ovw-period" data-period-folds data-open={open || summary === null ? 'true' : 'false'}>
      {summary === null ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--soft ovw-period__toggle"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <span className="ovw-period__summary">{summary}</span>
          <span className="ovw-period__word">{open ? 'Fermer' : 'Changer'}</span>
        </button>
      )}
      <div className="ovw-period__bar" id={id}>
        {children}
      </div>
    </div>
  );
}
