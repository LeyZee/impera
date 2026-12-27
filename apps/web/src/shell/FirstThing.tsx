import { useState, type JSX, type ReactNode } from 'react';

import { Icon } from './Icon';
import { WaitText } from './WaitLine';
import '@/inbox/inbox.css';

/** One thing that waits on the reader, and how it is settled. */
export interface Thing {
  readonly key: string;
  readonly title: string;
  readonly detail: string | null;
  readonly urgent: boolean;
  /** Its hour is past: it stays in sight, its detail in amber. Never as loud as an urgency. */
  readonly late?: boolean;
  /** It lapses without an answer: it folds like the rest, but the fold's head never says « rien ne presse ». */
  readonly due?: boolean;
  /** The words of its button when it is the first. */
  readonly gesture: string;
  /** The link or the button around what it is given; null when it is settled elsewhere than in Impera. */
  readonly wrap: ((className: string, children: ReactNode) => JSX.Element) | null;
  /** Settled here by a tick: its button when it is the first, a round to tick before its line after. */
  readonly tick?: () => void;
}

/** « 2 autres, rien ne presse », « 2 autres, dont 1 à répondre à temps »: `due`, those that lapse. */
export function restWords(count: number, due = 0): string {
  const head = count === 1 ? 'Une autre' : `${String(count)} autres`;
  if (due === 0) return `${head}, rien ne presse`;
  return count === 1 ? `${head}, à répondre à temps` : `${head}, dont ${String(due)} à répondre à temps`;
}

/**
 * « À toi » wherever a page asks something of its reader (« une chose à faire en grand », Charles, 23/12): the first
 * thing in large with its one gesture, every other urgent one in sight, the rest folded behind their count. The same
 * drawing as the owner's Dashboard (`inbox/Inbox`), without its « Plus tard ».
 */
export function FirstThing({
  things,
  empty,
  emptyAct,
  quiet = false,
  title = 'À toi',
  aside,
  children,
}: {
  /** The urgent first. */
  things: readonly Thing[];
  /** What the card says when nothing waits. */
  empty: string;
  /** What the reader may still do then. */
  emptyAct?: ReactNode;
  /** Something louder stands above: the first gesture gives up the page's one neon button. */
  quiet?: boolean;
  title?: string;
  /** At the title's right: her days in a row. */
  aside?: ReactNode;
  /** A read that failed, said above the first thing. */
  children?: ReactNode;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [lead, ...others] = things;
  const pressing = (one: Thing): boolean => one.urgent || one.late === true;
  const urgent = others.filter(pressing);
  const rest = others.filter((one) => !pressing(one));
  const act = `nv-btn ${quiet ? 'nv-btn--soft' : 'nv-btn--neon'} inb__lead-act`;
  return (
    <section className="nv-plate inb" aria-labelledby="first-title">
      <header className="inb__head">
        <h2 className="nv-h3" id="first-title">
          {title}
        </h2>
        {lead?.urgent === true ? (
          <span className="inb__when" data-level="urgent">
            Urgent
          </span>
        ) : null}
        {aside}
      </header>
      {children}
      <div className="inb__lead">
        {lead === undefined ? (
          <div className="inb__lead-row">
            <div className="inb__lead-words">
              <p className="inb__lead-title">{empty}</p>
            </div>
            {emptyAct}
          </div>
        ) : (
          <div className="inb__lead-row">
            <div className="inb__lead-words">
              <p className="inb__lead-title nv-num">{lead.title}</p>
              {lead.detail === null ? null : (
                <p className="inb__lead-detail nv-num" data-late={lead.late === true || undefined}>
                  {lead.detail}
                </p>
              )}
            </div>
            {lead.tick !== undefined ? (
              <button
                type="button"
                className={act}
                aria-label={`${lead.gesture} : ${lead.title}`}
                onClick={lead.tick}
              >
                <Icon name="done" />
                {lead.gesture}
              </button>
            ) : lead.wrap === null ? null : (
              lead.wrap(
                act,
                <>
                  {lead.gesture}
                  <Icon name="next" />
                </>,
              )
            )}
          </div>
        )}
      </div>
      {urgent.length === 0 ? null : <Rows things={urgent} />}
      {rest.length === 0 ? null : (
        <div className="inb__fold" data-open={open}>
          <button
            type="button"
            className="inb__more"
            aria-expanded={open}
            onClick={() => {
              setOpen((was) => !was);
            }}
          >
            <span className="nv-num">
              {open ? 'Replier' : restWords(rest.length, rest.filter((one) => one.due === true).length)}
            </span>
            <Icon name="expand" />
          </button>
          {open ? <Rows things={rest} /> : null}
        </div>
      )}
    </section>
  );
}

function Rows({ things }: { things: readonly Thing[] }): JSX.Element {
  return (
    <ul className="wl-list">
      {things.map((one) => {
        const text = <WaitText title={one.title} detail={one.detail} urgent={one.urgent} late={one.late} />;
        return (
          <li key={one.key} className={one.tick === undefined ? undefined : 'wl-ticked'}>
            {one.tick === undefined ? null : (
              <button type="button" className="wl-tick" aria-label={`Cocher ${one.title}`} onClick={one.tick}>
                <Icon name="done" />
              </button>
            )}
            {one.wrap === null ? (
              <div className="wl-row">{text}</div>
            ) : (
              one.wrap(
                'wl-row',
                <>
                  {text}
                  <Icon name="next" className="wl-go" />
                </>,
              )
            )}
          </li>
        );
      })}
    </ul>
  );
}
