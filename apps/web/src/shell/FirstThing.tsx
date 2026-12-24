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
  /** The words of its button when it is the first. */
  readonly gesture: string;
  /** The link or the button around what it is given; null when it is settled elsewhere than in Impera. */
  readonly wrap: ((className: string, children: ReactNode) => JSX.Element) | null;
}

/** « 2 autres, rien ne presse ». */
export const restWords = (count: number): string =>
  count === 1 ? 'Une autre, rien ne presse' : `${String(count)} autres, rien ne presse`;

/**
 * « À toi » wherever a page asks something of its reader (« une chose à faire en grand », Charles, 23/12): the first
 * thing in large with its one gesture, every other urgent one in sight, the rest folded behind their count. The same
 * drawing as the owner's Dashboard (`inbox/Inbox`), without its « Plus tard ».
 */
export function FirstThing({
  things,
  empty,
  title = 'À toi',
  quiet = false,
}: {
  /** The urgent first. */
  things: readonly Thing[];
  /** What the card says when nothing waits. */
  empty: string;
  /** Its own words where the page is not about the reader's own day (« À régler d’abord »). */
  title?: string;
  /** The page's one plain button is elsewhere: this one steps back. */
  quiet?: boolean;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [lead, ...others] = things;
  const urgent = others.filter((one) => one.urgent);
  const rest = others.filter((one) => !one.urgent);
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
      </header>
      <div className="inb__lead">
        {lead === undefined ? (
          <p className="inb__lead-title">{empty}</p>
        ) : (
          <div className="inb__lead-row">
            <div className="inb__lead-words">
              <p className="inb__lead-title nv-num">{lead.title}</p>
              {lead.detail === null ? null : <p className="inb__lead-detail nv-num">{lead.detail}</p>}
            </div>
            {lead.wrap === null
              ? null
              : lead.wrap(
                  `nv-btn ${quiet ? 'nv-btn--soft' : 'nv-btn--neon'} inb__lead-act`,
                  <>
                    {lead.gesture}
                    <Icon name="next" />
                  </>,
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
            <span className="nv-num">{open ? 'Replier' : restWords(rest.length)}</span>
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
        const text = <WaitText title={one.title} detail={one.detail} urgent={one.urgent} />;
        return (
          <li key={one.key}>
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
