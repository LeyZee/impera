import type { JSX, ReactNode } from 'react';

import { Icon } from '@/shell/Icon';

/** One quiet line of the sheet that opens what it names, right under it; the screen keeps whether it is open. */
export function More({
  label,
  open,
  onToggle,
  children,
}: {
  label: ReactNode;
  open: boolean;
  onToggle: () => void;
  /** What it opens; left out when opening lengthens the list above it. */
  children?: ReactNode;
}): JSX.Element {
  return (
    <>
      <button type="button" className="fs-more" aria-expanded={open} onClick={onToggle}>
        <span className="nv-num">{label}</span>
        <Icon name="expand" />
      </button>
      {open ? children : null}
    </>
  );
}
