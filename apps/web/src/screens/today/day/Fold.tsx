import type { JSX, ReactNode, Ref } from 'react';

import './her-day.css';

/** One line of « Ton équipe »: what it is, what it says without opening, and the rest on demand. */
export function Fold({
  title,
  sum,
  open,
  onOpen,
  id,
  box,
  bare = false,
  children,
}: {
  title: string;
  sum: string | null;
  open?: boolean;
  onOpen?: (open: boolean) => void;
  id?: string;
  box?: Ref<HTMLDetailsElement>;
  /** Alone in a window that names it already: nothing to fold. */
  bare?: boolean;
  children: ReactNode;
}): JSX.Element {
  if (bare) return <div className="hrd-fold__body">{children}</div>;
  return (
    <details
      ref={box}
      id={id}
      className="nv-disclosure hrd-fold"
      open={open}
      onToggle={(event) => {
        onOpen?.(event.currentTarget.open);
      }}
    >
      <summary>
        <span className="nv-disclosure__title">{title}</span>
        <span className="nv-disclosure__sum">{sum}</span>
      </summary>
      <div className="nv-disclosure__body hrd-fold__body">{children}</div>
    </details>
  );
}
