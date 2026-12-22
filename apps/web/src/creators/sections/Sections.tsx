import { useCallback, useEffect, useRef, useState, type JSX, type ReactNode } from 'react';

import './sections.css';

export interface SectionItem {
  readonly id: string;
  readonly label: string;
  /** Shorter, for a chip on a phone. */
  readonly short: string;
}

/**
 * A long tab of her sheet, one section at a time (audit des dashboards, 21/12: Lyah ran over six screens, Compte over
 * twelve on a phone). On a computer the sections are listed beside the one shown; on a phone, chips under the tabs that
 * scroll sideways. Every section stays mounted, the others hidden: what is being typed in one is never lost.
 */
export function Sections({
  items,
  label,
  current,
  unsaved = NONE,
  onPick,
  children,
}: {
  items: readonly SectionItem[];
  label: string;
  current: string;
  /** The sections that hold changes not saved: a hidden one says so in the list. */
  unsaved?: readonly string[];
  onPick: (id: string) => void;
  children: ReactNode;
}): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    // The chip of the section shown stays visible in its row (phone); on a computer the list shows them all. The row is
    // moved alone, never the page.
    const row = list.current;
    const chip = row?.querySelector<HTMLElement>('[aria-current]');
    if (row === null || chip === null || chip === undefined) return;
    const box = row.getBoundingClientRect();
    const one = chip.getBoundingClientRect();
    if (one.left < box.left || one.right > box.right)
      row.scrollLeft += one.left - box.left - (box.width - one.width) / 2;
  }, [current]);

  return (
    <div className="sx-tab" ref={root}>
      <nav className="sx-nav" aria-label={label}>
        <p className="sx-nav__title" aria-hidden="true">
          {label}
        </p>
        <ul className="sx-nav__list" ref={list}>
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="sx-nav__item"
                aria-label={unsaved.includes(item.id) ? `${item.label}, pas enregistré` : item.label}
                aria-current={item.id === current ? 'true' : undefined}
                onClick={() => {
                  onPick(item.id);
                  // Picked from far down a section: the next one is read from its top.
                  const top = root.current;
                  if (top !== null && top.getBoundingClientRect().top < 0)
                    top.scrollIntoView({ block: 'start' });
                }}
              >
                <span className="sx-nav__long" aria-hidden="true">
                  {item.label}
                </span>
                <span className="sx-nav__short" aria-hidden="true">
                  {item.short}
                </span>
                {unsaved.includes(item.id) ? <span className="sx-nav__unsaved" aria-hidden="true" /> : null}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="sx-body">{children}</div>
    </div>
  );
}

const NONE: readonly string[] = [];

/**
 * The section on screen: the one the address names (`#part`) when it is one of the tab's, else the first. A later
 * address naming another moves to it; a pick stays in the page.
 */
export function useSection(
  items: readonly SectionItem[],
  aimed = '',
): readonly [string, (id: string) => void] {
  const known = items.some((item) => item.id === aimed);
  const [picked, setPicked] = useState<{ readonly id: string; readonly aimed: string } | null>(null);
  const pick = useCallback(
    (id: string): void => {
      setPicked({ id, aimed });
    },
    [aimed],
  );
  const current =
    picked !== null && picked.aimed === aimed && items.some((item) => item.id === picked.id)
      ? picked.id
      : known
        ? aimed
        : (items[0]?.id ?? '');
  return [current, pick];
}
