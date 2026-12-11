// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LYAH_GROUPS } from './LyahTab';
import { SectionNav } from './SectionNav';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function page(): void {
  render(
    <>
      <SectionNav groups={LYAH_GROUPS} label="Dans cet onglet" />
      {LYAH_GROUPS.map((group) => (
        <section key={group.id} id={group.id}>
          <h2 tabIndex={-1}>{group.label}</h2>
        </section>
      ))}
    </>,
  );
}

describe('Créatrices › Lyah, « Dans cet onglet » (audit des onglets, 10/12)', () => {
  it('lists the seven groups in the order of a conversation, the first one current', () => {
    page();
    const nav = screen.getByRole('navigation', { name: 'Dans cet onglet' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'Quand elle répond',
      'Vers la vente',
      'Relances',
      'Comment elle écrit',
      'Selon le fan',
      'Ses limites',
      'Pour les chatteurs',
    ]);
    expect(links[0]?.getAttribute('aria-current')).toBe('location');
    expect(links.filter((link) => link.hasAttribute('aria-current'))).toHaveLength(1);
  });

  it('goes to a group in the page, its title focused, without touching the address', () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    page();
    const before = window.location.hash;
    fireEvent.click(screen.getByRole('link', { name: 'Ses limites' }));
    expect(window.location.hash).toBe(before);
    expect(scrolled).toHaveBeenCalled();
    expect(document.activeElement?.textContent).toBe('Ses limites');
    expect(screen.getByRole('link', { name: 'Ses limites' }).getAttribute('aria-current')).toBe('location');
    expect(screen.getByRole('link', { name: 'Quand elle répond' }).hasAttribute('aria-current')).toBe(false);
  });

  it('makes the group in view the current one as the page scrolls', () => {
    let notify: (entries: readonly { target: Element; isIntersecting: boolean }[]) => void = () => undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof notify) {
          notify = callback;
        }
        observe = (): undefined => undefined;
        disconnect = (): undefined => undefined;
      },
    );
    page();
    const relances = document.getElementById('lyah-relances');
    if (relances === null) throw new Error('the group is in the page');
    act(() => {
      notify([{ target: relances, isIntersecting: true }]);
    });
    expect(screen.getByRole('link', { name: 'Relances' }).getAttribute('aria-current')).toBe('location');
  });
});
