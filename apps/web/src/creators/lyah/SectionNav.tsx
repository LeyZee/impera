import { useEffect, useRef, useState, type JSX } from 'react';

export interface NavGroup {
  readonly id: string;
  readonly label: string;
  /** Shorter, for a chip on a phone. */
  readonly short: string;
}

/**
 * « Dans cet onglet » (maquette validée le 10/12): on a computer, the groups of the tab listed beside it, kept in view
 * while the page scrolls; on a phone, chips under the tabs that scroll sideways. Anchors in the page, never a third
 * level of tabs. The group in view is the current one (`aria-current`), and its chip is brought into view.
 */
export function SectionNav({ groups, label }: { groups: readonly NavGroup[]; label: string }): JSX.Element {
  const [current, setCurrent] = useState<string | null>(groups[0]?.id ?? null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') return;
    const seen = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) seen.set(entry.target.id, entry.isIntersecting);
        // The first group of the page that shows, in the order of the page.
        const first = groups.find((group) => seen.get(group.id) === true);
        if (first !== undefined) setCurrent(first.id);
      },
      // The band under the header: a group counts once its title reaches the upper part of the screen.
      { rootMargin: '-15% 0px -60% 0px' },
    );
    for (const group of groups) {
      const element = document.getElementById(group.id);
      if (element !== null) observer.observe(element);
    }
    return () => {
      observer.disconnect();
    };
  }, [groups]);

  useEffect(() => {
    // The chip of the group in view stays visible in its row (phone); on a computer the list already shows them all.
    const chip = listRef.current?.querySelector<HTMLElement>('[aria-current="location"]');
    if (chip !== null && chip !== undefined && typeof chip.scrollIntoView === 'function')
      chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [current]);

  return (
    <nav className="ly-nav" aria-label={label}>
      <p className="ly-nav__title">{label}</p>
      <ul className="ly-nav__list" ref={listRef}>
        {groups.map((group) => (
          <li key={group.id}>
            <a
              className="ly-nav__item"
              href={`#${group.id}`}
              aria-label={group.label}
              aria-current={group.id === current ? 'location' : undefined}
              onClick={(event) => {
                // In the page, never in the address: Compte keeps the fragment for its cards.
                event.preventDefault();
                const target = document.getElementById(group.id);
                target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                target?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
                setCurrent(group.id);
              }}
            >
              <span className="ly-nav__long" aria-hidden="true">
                {group.label}
              </span>
              <span className="ly-nav__short" aria-hidden="true">
                {group.short}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
