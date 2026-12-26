import { useId, type JSX, type ReactNode } from 'react';

import './answer.css';

import { cn } from '@/lib/utils';
import { useLit } from '@/shell/figures/figures';
import { useFloatingTip } from '@/shell/figures/tip';

/*
 * How a screen opens (« ok maquette », Charles 23/12): its answer once, large, in ink; beside it what it is made of, or
 * the one thing to do. The same card on every screen that answers with a figure, so the eye always starts there.
 */
export function Answer({
  label,
  value,
  children,
  action,
  beside,
  role,
  name,
  stale = false,
}: {
  /** What the figure is (« À verser à l'équipe »); left out where the answer is a sentence that says it. */
  label?: ReactNode;
  /** The answer: a figure with its unit, or a few words. */
  value: ReactNode;
  /** One line under it, only when it changes what to do. */
  children?: ReactNode;
  /** The one gesture the answer asks for. */
  action?: ReactNode;
  /** What the figure is made of: a `Shares`, most often. */
  beside?: ReactNode;
  /** `status` where the figure moves while the screen is open. */
  role?: 'status';
  /** The card's name for a screen reader, where the page is moved through by its regions. */
  name?: string;
  /** The figure is an old one, the last that could be worked out: in a fainter ink. */
  stale?: boolean;
}): JSX.Element {
  return (
    <section className="nv-plate answer" aria-label={name} data-stale={stale ? 'true' : undefined}>
      <div className="answer__say" role={role}>
        {label === undefined ? null : <p className="answer__label">{label}</p>}
        <p className="answer__value nv-num">{value}</p>
        {children === undefined || children === null ? null : <p className="answer__text">{children}</p>}
      </div>
      {beside === undefined || beside === null ? null : <div className="answer__beside">{beside}</div>}
      {action === undefined || action === null ? null : <div className="answer__action">{action}</div>}
    </section>
  );
}

export interface Share {
  readonly key: string;
  readonly label: string;
  /** Whatever adds up to the whole: fans, hours, reports, cents. */
  readonly value: number;
  /** A CSS colour, a meaning token most often (`var(--nv-mean-lyah)`). */
  readonly colour: string;
  /** What its tip adds under the figure. */
  readonly note?: string;
}

/**
 * A whole cut into its parts on one bar, its legend under it: the part under the hand, or its word focused, comes
 * forward and the others step back. A part at nothing leaves both. The words carry the figures, never the colour alone.
 */
export function Shares({
  label,
  parts,
  format = String,
  told = format,
  legend = true,
}: {
  /** What the bar shows, for a screen reader. */
  label: string;
  parts: readonly Share[];
  format?: (value: number) => string;
  /** The same in its tip, read alone: with its unit (« 10 fans »). */
  told?: (value: number) => string;
  /** Off where one legend serves several bars. */
  legend?: boolean;
}): JSX.Element {
  const { lit, setLit, row } = useLit();
  const tip = useFloatingTip();
  const id = useId();
  const shown = parts.filter((part) => part.value > 0);
  const whole = shown.reduce((sum, part) => sum + part.value, 0);
  const said = shown.map((part) => `${part.label} ${format(part.value)}`).join(', ');
  return (
    <div className={cn('shares', lit !== null && 'is-lit')}>
      <div className="shares__bar" role="img" data-readout="" aria-label={`${label} : ${said}`}>
        {shown.map((part, index) => {
          // Over the bar, never on the legend under it.
          const tipped = tip.bind(
            { title: part.label, text: [told(part.value), part.note].filter(Boolean).join(' · ') },
            { above: true },
          );
          return (
            <span
              key={part.key}
              className={cn('shares__part', lit === index && 'is-on')}
              style={{ '--_c': part.colour, flexGrow: whole === 0 ? 0 : part.value / whole }}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') setLit(index);
              }}
              onPointerMove={tipped.onPointerMove}
              onPointerDown={tipped.onPointerDown}
              onPointerLeave={(event) => {
                tipped.onPointerLeave(event);
                if (event.pointerType === 'mouse') setLit(null);
              }}
            />
          );
        })}
      </div>
      {legend ? (
        <ul className="shares__legend">
          {shown.map((part, index) => (
            <li key={part.key}>
              <button
                type="button"
                id={`${id}-${part.key}`}
                className={cn('shares__word', lit === index && 'is-on')}
                {...row(index)}
              >
                <i className="shares__key" style={{ '--_c': part.colour }} aria-hidden="true" />
                {part.label} <b className="nv-num">{format(part.value)}</b>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {tip.element}
    </div>
  );
}
