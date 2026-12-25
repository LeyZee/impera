import { Link, useCanGoBack, useRouter, type LinkProps } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';

import { SwipeLine } from './SwipeLine';
import type { HerTab } from './pages';

import { Icon } from '@/shell/Icon';
import type { IconName } from '@/shell/icons';

/*
 * The pieces her phone's screens are made of (maquette du 24/12): a page's head, a group of rows, a row that opens
 * something. One finger, one line, one thing.
 */

/** The head of one of her pages: its name in large, what it offers at the right. */
export function HerHead({ title, action }: { title: string; action?: ReactNode }): JSX.Element {
  return (
    <header className="hp-head">
      <h1>{title}</h1>
      {action}
    </header>
  );
}

/** The head of a page opened over another: the way back, then its name. `to`: where back leads when she came by a link. */
export function HerBackHead({
  title,
  to,
  onBack,
}: {
  title: ReactNode;
  to: HerTab;
  /** What the arrow does on a page that opens one over its own list; else it goes back where she was. */
  onBack?: (() => void) | undefined;
}): JSX.Element {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  return (
    <header className="hp-head hp-head--back">
      <button
        type="button"
        className="hp-round"
        aria-label="Retour"
        onClick={() => {
          if (onBack !== undefined) onBack();
          else if (canGoBack) router.history.back();
          else void router.navigate({ to });
        }}
      >
        <Icon name="back" size={20} />
      </button>
      <h1>{title}</h1>
    </header>
  );
}

export function Rows({ label, children }: { label?: string; children: ReactNode }): JSX.Element {
  return (
    <ul className="hp-rows" aria-label={label}>
      {children}
    </ul>
  );
}

/** What a row does when touched; none: it only says something. */
type Gesture =
  | { readonly link: LinkProps; readonly onOpen?: never }
  | { readonly onOpen: () => void; readonly link?: never }
  | { readonly link?: never; readonly onOpen?: never };

/** One row: its mark, its words, what it holds at the right, and the arrow when it opens something. */
export function Row({
  icon,
  mark,
  title,
  detail,
  warn = false,
  end,
  beside,
  done = false,
  onPushed,
  link,
  onOpen,
}: {
  icon?: IconName;
  /** A drawing of its own in place of the icon (a category's, a face). */
  mark?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  /** The detail asks something of her: in amber. */
  warn?: boolean;
  end?: ReactNode;
  /** A button of its own at the row's end, outside what the row opens. */
  beside?: ReactNode;
  /** Done already: said quieter. */
  done?: boolean;
  /** Pushed to the right: ticked. */
  onPushed?: (() => void) | undefined;
} & Gesture): JSX.Element {
  const opens = link !== undefined || onOpen !== undefined;
  const inside = (
    <>
      {mark ??
        (icon === undefined ? null : (
          <span className="hp-mark" aria-hidden="true">
            <Icon name={icon} size={20} />
          </span>
        ))}
      <span className="hp-row__words">
        <span className="hp-row__title">{title}</span>
        {detail === undefined || detail === null ? null : (
          <span className="hp-row__detail" data-warn={warn || undefined}>
            {detail}
          </span>
        )}
      </span>
      {end === undefined || end === null ? null : <span className="hp-row__end nv-num">{end}</span>}
      {opens && beside === undefined ? <Icon name="next" className="hp-row__go" /> : null}
    </>
  );
  const line = (
    <>
      {link !== undefined ? (
        <Link {...link} className="hp-row__open">
          {inside}
        </Link>
      ) : onOpen !== undefined ? (
        <button type="button" className="hp-row__open" onClick={onOpen}>
          {inside}
        </button>
      ) : (
        <span className="hp-row__open hp-row__open--still">{inside}</span>
      )}
      {beside === undefined ? null : <span className="hp-row__beside">{beside}</span>}
    </>
  );
  return (
    <li className="hp-row" data-done={done || undefined}>
      {onPushed === undefined ? line : <SwipeLine onDone={onPushed}>{line}</SwipeLine>}
    </li>
  );
}
