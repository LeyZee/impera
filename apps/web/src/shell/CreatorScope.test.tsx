// @vitest-environment jsdom
import { CreatorIdSchema } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CreatorScope, isScoped, scopesCreators } from './CreatorScope';

import { scopeTo } from '@/agent/scope';

const LEA = {
  id: CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000c1'),
  displayName: 'Léa',
  timezone: 'Europe/Paris',
};
const ANA = {
  id: CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000c2'),
  displayName: 'Ana',
  timezone: 'Europe/Paris',
};

const at = vi.hoisted(() => {
  const search: Record<string, unknown> = {};
  const creators: unknown[] = [];
  return { pathname: '/', search, creators, grave: 0, navigate: vi.fn() };
});

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => at.navigate,
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: { pathname: at.pathname, search: at.search } }),
}));
vi.mock('@/creators/api', () => ({ useCreators: () => ({ data: at.creators }) }));
vi.mock('@/screens/tracking/api', () => ({
  todosAcrossQuery: {
    queryKey: ['dashboard', 'todos-across'],
    retry: false,
    queryFn: () =>
      Promise.resolve({
        items: [],
        creators: [{ creatorId: '0192f3a0-0000-7000-8000-0000000000c2', grave: at.grave }],
      }),
  },
}));

const show = (ui: JSX.Element): void => {
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
};
const field = (): HTMLElement => screen.getByRole('combobox', { name: 'Créatrice' });

describe('the creator selector (ADR 0134 § 3)', () => {
  afterEach(() => {
    cleanup();
    act(() => {
      scopeTo(null);
    });
    localStorage.clear();
    at.pathname = '/';
    at.search = {};
    at.creators = [];
    at.grave = 0;
    at.navigate.mockReset();
  });

  it('is the owner’s and an active manager’s, nobody else’s', () => {
    expect(scopesCreators({ role: 'owner', teamScope: 'owner' })).toBe(true);
    expect(scopesCreators({ role: 'operator', teamScope: 'agency' })).toBe(true);
    expect(scopesCreators({ role: 'operator', teamScope: 'self' })).toBe(false);
    expect(scopesCreators({ role: 'creator', teamScope: 'self' })).toBe(false);
  });

  it('applies to the Dashboard, Suivi’s conversations, Fans and Créatrices, never to « À répondre »', () => {
    expect(
      ['/', '/suivi/conversations', '/suivi/fans', '/creatrices', '/lyah/a-relire'].every(isScoped),
    ).toBe(true);
    // « À répondre » gathers every creator (écran des fans, 27/11).
    expect(isScoped('/suivi')).toBe(false);
    expect(isScoped('/paie')).toBe(false);
  });

  it('opens on « Toutes », lists every creator, and keeps the one chosen', () => {
    at.creators = [LEA, ANA];
    show(<CreatorScope place="rail" />);
    expect(field().textContent).toContain('Toutes');
    fireEvent.click(field());
    // Her face comes first, hidden from a screen reader: the names alone are read.
    expect(
      screen.getAllByRole('option').map((option) => option.querySelector('.nv-select__label')?.textContent),
    ).toEqual(['Toutes', 'Léa', 'Ana']);
    fireEvent.click(screen.getByRole('option', { name: 'Ana' }));
    expect(field().textContent).toContain('Ana');
    expect(localStorage.getItem('impera.creator-scope')).toBe(ANA.id);
    // The Dashboard reads the choice itself: its address is left alone.
    expect(at.navigate).not.toHaveBeenCalled();
  });

  it('says another creator’s urgencies beside her name', async () => {
    at.creators = [LEA, ANA];
    at.grave = 2;
    show(<CreatorScope place="rail" />);
    fireEvent.click(field());
    expect(await screen.findByRole('option', { name: 'Ana 2 urgences' })).toBeTruthy();
  });

  it('opens her sheet on Créatrices, on the tab open, and the list for « Toutes »', () => {
    at.creators = [LEA, ANA];
    at.pathname = '/creatrices';
    at.search = { onglet: 'semaine', creatrice: LEA.id };
    act(() => {
      scopeTo(LEA.id);
    });
    show(<CreatorScope place="rail" />);
    fireEvent.click(field());
    fireEvent.click(screen.getByRole('option', { name: 'Ana' }));
    expect(at.navigate).toHaveBeenLastCalledWith({
      to: '/creatrices',
      search: { onglet: 'semaine', creatrice: ANA.id },
    });
    fireEvent.click(field());
    fireEvent.click(screen.getByRole('option', { name: 'Toutes' }));
    expect(at.navigate).toHaveBeenLastCalledWith({ to: '/creatrices', search: { onglet: 'semaine' } });
  });

  it('closes the conversation open on Suivi: another creator’s would stay on screen', () => {
    at.creators = [LEA, ANA];
    at.pathname = '/suivi/conversations';
    show(<CreatorScope place="rail" />);
    fireEvent.click(field());
    fireEvent.click(screen.getByRole('option', { name: 'Léa' }));
    expect(at.navigate).toHaveBeenLastCalledWith({ to: '/suivi/conversations', search: {}, replace: true });
  });

  // L07-01, L07-02: only where the choice changes the screen, on a computer as on a phone; the menu keeps its room.
  it('shows nowhere the choice does not act, and keeps the menu’s room', () => {
    at.creators = [LEA, ANA];
    at.pathname = '/equipe/planning';
    show(
      <>
        <CreatorScope place="rail" />
        <CreatorScope place="page" />
      </>,
    );
    const kept = document.querySelectorAll('.nv-scope');
    expect(kept).toHaveLength(1);
    expect(kept[0]?.hasAttribute('data-idle')).toBe(true);
    expect(screen.queryByRole('combobox', { name: 'Créatrice' })).toBeNull();
  });

  // L07-03: on Créatrices the address is the choice, even opened by a link.
  it('says the creator whose sheet the address opens', () => {
    at.creators = [LEA, ANA];
    at.pathname = '/creatrices';
    at.search = { creatrice: ANA.id };
    show(<CreatorScope place="rail" />);
    expect(field().textContent).toContain('Ana');
  });

  it('names the creator the Dashboard’s address shows, and « Toutes » leads back to the agency (recette L05-019)', () => {
    at.creators = [LEA, ANA];
    at.search = { creatrice: ANA.id, semaine: 'x' };
    show(<CreatorScope place="rail" />);
    expect(field().textContent).toContain('Ana');
    fireEvent.click(field());
    fireEvent.click(screen.getByRole('option', { name: 'Toutes' }));
    expect(at.navigate).toHaveBeenCalledWith({ to: '/', search: { semaine: 'x' }, replace: true });
  });

  it('names on Diffusion › Liens the creator the page shows, the first one on « Toutes » (recette L05-030)', () => {
    at.creators = [LEA, ANA];
    at.pathname = '/publications/liens';
    show(<CreatorScope place="rail" />);
    expect(field().textContent).toContain('Léa');
  });

  it('names on Lyah › À relire the creator its address names, else the first, and leaves the address on a choice', () => {
    at.creators = [LEA, ANA];
    at.pathname = '/lyah/a-relire';
    show(<CreatorScope place="rail" />);
    expect(field().textContent).toContain('Léa');
    cleanup();
    at.search = { creatrice: ANA.id };
    show(<CreatorScope place="rail" />);
    expect(field().textContent).toContain('Ana');
    fireEvent.click(field());
    fireEvent.click(screen.getByRole('option', { name: 'Léa' }));
    expect(at.navigate).toHaveBeenCalledWith({ to: '/lyah/a-relire', search: {}, replace: true });
  });

  it('counts a creator no longer listed as « Toutes », and shows nothing before any creator', () => {
    at.creators = [LEA];
    act(() => {
      scopeTo(ANA.id);
    });
    show(<CreatorScope place="rail" />);
    expect(field().textContent).toContain('Toutes');
    cleanup();
    at.creators = [];
    show(<CreatorScope place="rail" />);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('heads the page on a phone only where the choice changes the screen', () => {
    at.creators = [LEA, ANA];
    at.pathname = '/paie';
    show(<CreatorScope place="page" />);
    expect(screen.queryByRole('combobox')).toBeNull();
    cleanup();
    at.pathname = '/suivi/fans';
    show(<CreatorScope place="page" />);
    expect(field()).toBeTruthy();
  });
});
