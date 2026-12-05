import type { AgencyInsights } from '@impera/contracts';
import { useId, useState, type JSX, type ReactNode } from 'react';

import { CountUp } from '../parts';

import { Delta } from './AgencyInsights';
import { figuresOf, type Figure, type Verdict } from './overview';
import type { Pace } from './owner';
import { euros, frNumber } from './view';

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

const formatEuros = (cents: number): string => euros(Math.round(cents));
const formatCount = (count: number): string => frNumber(Math.round(count));

/** One figure: its label (its key's colour when it is a part of the split), its value, its change, its curve. */
function FigureTile({ figure, pace }: { figure: Figure; pace: Pace | null }): JSX.Element {
  const value = figure.cents ?? figure.count ?? 0;
  const tone = value >= figure.previous ? 'up' : 'down';
  return (
    <div className="nv-plate ovw-fig" data-figure={figure.key}>
      <span className="ovw-fig__label">
        {figure.part === null ? null : <span className="nv-key" data-part={figure.part} aria-hidden="true" />}
        {figure.label}
      </span>
      <CountUp
        className="ovw-fig__value"
        value={value}
        format={figure.cents === null ? formatCount : formatEuros}
      />
      <span className="ovw-fig__sub">
        <Delta current={value} previous={figure.previous} />
        <span>{figure.sub}</span>
      </span>
      {figure.key === 'revenue' && pace !== null ? (
        <Meter
          percent={pace.fill}
          {...(pace.mark === null ? {} : { mark: pace.mark })}
          label={`${String(pace.fill)} % de l’objectif atteint`}
        />
      ) : null}
      {figure.spark === null ? null : (
        <span className="ovw-fig__spark">
          <Spark values={figure.spark} tone={tone} />
        </span>
      )}
    </div>
  );
}

/** The four figures at the top, one line of four on a computer, two by two on a phone. */
export function Figures({ insights, pace }: { insights: AgencyInsights; pace: Pace | null }): JSX.Element {
  return (
    <div className="ovw-figs" role="group" aria-label="Les chiffres de la période">
      {figuresOf(insights, pace).map((figure) => (
        <FigureTile key={figure.key} figure={figure} pace={pace} />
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
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  link?: ReactNode;
  /** Its place in the page's grid (`grid-area`). */
  area: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="nv-plate ovw-card" style={{ gridArea: area }}>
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
    <div className="ovw-period" data-open={open || summary === null ? 'true' : 'false'}>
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
