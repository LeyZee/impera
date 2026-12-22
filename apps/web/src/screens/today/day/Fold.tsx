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
  children,
}: {
  title: string;
  sum: string | null;
  open?: boolean;
  onOpen?: (open: boolean) => void;
  id?: string;
  box?: Ref<HTMLDetailsElement>;
  children: ReactNode;
}): JSX.Element {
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
        {sum === null ? null : <span className="nv-disclosure__sum">{sum}</span>}
      </summary>
      <div className="nv-disclosure__body hrd-fold__body">{children}</div>
    </details>
  );
}
