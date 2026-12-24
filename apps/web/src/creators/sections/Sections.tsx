import { useCallback, useRef, useState, type JSX, type ReactNode } from 'react';

import './sections.css';

import { Icon } from '@/shell/Icon';

export interface SectionItem {
  readonly id: string;
  readonly label: string;
  /** Under its name: where it stands, or what is in it; nothing while it is not read. */
  readonly state?: string | undefined;
  /** What it says asks for something: amber. */
  readonly warn?: boolean;
}

/**
 * A long tab of her sheet, one section at a time (audit des dashboards, 21/12: Lyah ran over six screens, Compte over
 * twelve on a phone). On a computer the sections are listed beside the one shown; on a phone the list comes first and a
 * section opens over it, « Retour » at its head (« ok maquette », 23/12). Each line says where its section stands.
 * Every section stays mounted, the others hidden: what is being typed in one is never lost.
 */
export function Sections({
  items,
  label,
  section: { current, opened, pick, back },
  unsaved = NONE,
  children,
}: {
  items: readonly SectionItem[];
  label: string;
  /** Which one shows: `useSection`. */
  section: SectionOnScreen;
  /** The sections that hold changes not saved: a hidden one says so in the list. */
  unsaved?: readonly string[];
  children: ReactNode;
}): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  return (
    <div className="sx-tab" ref={root} data-opened={opened || undefined}>
      <nav className="sx-nav" aria-label={label}>
        <ul className="sx-nav__list">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="sx-nav__item"
                aria-label={[item.label, item.state, unsaved.includes(item.id) ? 'pas enregistré' : undefined]
                  .filter((words) => words !== undefined)
                  .join(', ')}
                aria-current={item.id === current ? 'true' : undefined}
                onClick={() => {
                  pick(item.id);
                  // Picked from far down a section: the next one is read from its top.
                  const top = root.current;
                  if (top !== null && top.getBoundingClientRect().top < 0)
                    top.scrollIntoView({ block: 'start' });
                }}
              >
                <span className="sx-nav__words" aria-hidden="true">
                  <span className="sx-nav__label">{item.label}</span>
                  {item.state === undefined ? null : (
                    <span className="sx-nav__state nv-num" data-warn={item.warn === true ? true : undefined}>
                      {item.state}
                    </span>
                  )}
                </span>
                {unsaved.includes(item.id) ? <span className="sx-nav__unsaved" aria-hidden="true" /> : null}
                <Icon name="next" className="sx-nav__go" />
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="sx-body">
        <button type="button" className="nv-btn nv-btn--plain nv-btn--sm sx-back" onClick={back}>
          <Icon name="back" />
          Retour
        </button>
        {children}
      </div>
    </div>
  );
}

const NONE: readonly string[] = [];

export interface SectionOnScreen {
  readonly current: string;
  /** One was asked for: a phone shows it in the list's place. */
  readonly opened: boolean;
  readonly pick: (id: string) => void;
  /** Back to the list, on a phone. */
  readonly back: () => void;
}

/**
 * The section on screen: the one the address names (`#part`) when it is one of the tab's, else the first. A later
 * address naming another moves to it; a pick stays in the page.
 */
export function useSection(items: readonly SectionItem[], aimed = ''): SectionOnScreen {
  const known = items.some((item) => item.id === aimed);
  const [picked, setPicked] = useState<{ readonly id: string | null; readonly aimed: string } | null>(null);
  const pick = useCallback(
    (id: string): void => {
      setPicked({ id, aimed });
    },
    [aimed],
  );
  const back = useCallback((): void => {
    setPicked({ id: null, aimed });
  }, [aimed]);
  const mine = picked !== null && picked.aimed === aimed ? picked : null;
  const chosen = items.find((item) => item.id === mine?.id)?.id;
  return {
    current: chosen ?? (known ? aimed : (items[0]?.id ?? '')),
    opened: chosen !== undefined || (known && mine === null),
    pick,
    back,
  };
}
