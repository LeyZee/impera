import type { JSX, ReactNode } from 'react';

/**
 * One line of a record that opens where it stands: what it is, its answer in a few words on the right, the rest once
 * asked for. Several in a `.folds` card read as one list, with the lines that open another page.
 */
export function Fold({
  title,
  sum,
  id,
  children,
}: {
  title: string;
  /** The answer without opening it (« 2 sur 8 », « aucune »). */
  sum?: ReactNode;
  /** Where a link elsewhere on the page leads: whoever follows it opens the line (`openFoldOf`). */
  id?: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <details className="nv-disclosure nv-disclosure--flush">
      <summary>
        <span className="nv-disclosure__title">{title}</span>
        <span className="nv-disclosure__sum">{sum}</span>
      </summary>
      <section
        className="nv-disclosure__body"
        aria-label={title}
        id={id}
        tabIndex={id === undefined ? undefined : -1}
      >
        {children}
      </section>
    </details>
  );
}

/** Opens the line an element is folded in, if any: a block that stays closed cannot be scrolled to. */
export function openFoldOf(element: HTMLElement | null): void {
  const fold = element?.closest('details');
  if (fold !== null && fold !== undefined) fold.open = true;
}
