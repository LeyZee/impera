// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FirstWelcome, askedAddress, welcomeRoleOf, type WelcomeRole } from './FirstWelcome';

/** Invented accounts only. */
const base: Me = {
  id: 'u-1',
  email: 'theo@example.test',
  name: 'Théo Test',
  role: 'operator',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  team: { role: 'chatter', status: 'active' },
  teamScope: 'self',
  preferences: { sounds: true },
  viewAs: null,
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('null', { status: 404 }))),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function show(user: Me, role: WelcomeRole, asked: string | null = null): ReturnType<typeof vi.fn> {
  const onGo = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FirstWelcome user={user} role={role} asked={asked} onGo={onGo} />
    </QueryClientProvider>,
  );
  return onGo;
}

describe('the welcome of a first sign-in (recette 27/11, P1)', () => {
  it('greets the chatter by his first name and starts with the extension', () => {
    const onGo = show(base, 'chatter');
    expect(screen.getByRole('heading', { name: 'Bienvenue, Théo' })).toBeTruthy();
    expect(screen.getByText('Installe l’extension Impera')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Commencer par l’extension' }));
    expect(onGo).toHaveBeenCalledWith('/aide/extension');
  });

  it('says the next shift, never « premier », an account having maybe worked already (recette L05-171)', async () => {
    const next = {
      id: '0199f2a0-0000-7000-8000-0000000000f1',
      creatorId: '0199f2a0-0000-7000-8000-0000000000c1',
      platformAccountId: '0199f2a0-0000-7000-8000-0000000000a1',
      memberId: '0199f2a0-0000-7000-8000-0000000000e1',
      startsAt: '2026-10-28T23:00:00Z',
      endsAt: '2026-10-29T05:00:00Z',
      templateId: null,
      stoppedAt: null,
      checkedInAt: null,
      creatorName: 'Lina Test',
      platform: 'reveal',
      handle: 'lina',
      accessStartsAt: '2026-10-28T22:45:00Z',
      accessEndsAt: '2026-10-29T05:15:00Z',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify({ current: null, next, ended: null }), { status: 200 })),
      ),
    );
    show(base, 'chatter');
    expect(await screen.findByText(/^Ton prochain shift/u)).toBeTruthy();
    expect(screen.queryByText(/Ton premier shift/u)).toBeNull();
  });

  it('gives the model her three settings, and opens her day', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
    );
    const onGo = show({ ...base, name: 'Nora', role: 'creator', team: null }, 'creator');
    expect(screen.getByText('Active les notifications')).toBeTruthy();
    expect(screen.getByText('Connexion avec Face ID')).toBeTruthy();
    // Impera on her home screen before the notifications: on an iPhone they only arrive there (MOD-03, 27/11).
    const steps = [...document.querySelectorAll('.fw__step b')].map((step) => step.textContent);
    expect(steps).toEqual([
      'Connexion avec Face ID',
      'Mets Impera sur ton écran d’accueil',
      'Active les notifications',
    ]);
    // Face ID is in Moi › Sécurité, the notifications in Préférences: « dans Moi » says both (L04-13).
    expect(screen.getByText('Ce qui n’est pas fait t’attendra dans Moi.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voir ma journée' }));
    expect(onGo).toHaveBeenCalledWith('/aujourdhui');
  });

  it('speaks of a computer’s own key and window at the computer, never of Face ID (L04-13)', () => {
    show({ ...base, name: 'Nora', role: 'creator', team: null }, 'creator');
    const steps = [...document.querySelectorAll('.fw__step b')].map((step) => step.textContent);
    expect(steps).toEqual([
      'Connexion avec une clé d’accès',
      'Installe Impera sur ton ordinateur',
      'Active les notifications',
    ]);
    expect(screen.queryByText(/Face ID/u)).toBeNull();
  });

  it('tells the manager where to look and what stays the owner’s', () => {
    const onGo = show({ ...base, name: 'Inès', team: { role: 'manager', status: 'active' } }, 'manager');
    expect(screen.getByText('Le propriétaire')).toBeTruthy();
    expect(screen.getByText('Primes, prix, paie')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le Dashboard' }));
    expect(onGo).toHaveBeenCalledWith('/');
  });

  it('welcomes a model, a chatter and a manager, never the owner', () => {
    expect(welcomeRoleOf({ ...base, role: 'owner' })).toBeNull();
    expect(welcomeRoleOf({ ...base, role: 'creator', team: null })).toBe('creator');
    expect(welcomeRoleOf(base)).toBe('chatter');
    expect(welcomeRoleOf({ ...base, team: { role: 'manager', status: 'active' }, teamScope: 'agency' })).toBe(
      'manager',
    );
  });

  it('gives a manager on leave the welcome of his menu, the chatter’s (fragility D-2)', () => {
    expect(welcomeRoleOf({ ...base, team: { role: 'manager', status: 'active' }, teamScope: 'self' })).toBe(
      'chatter',
    );
  });

  it('gives an agency account without a team record the chatter’s welcome (Charles, 04/12/2026)', () => {
    expect(welcomeRoleOf({ ...base, team: null })).toBe('chatter');
  });

  it('resumes the address she opened, a notification’s link, once welcomed (recette L08-B08)', () => {
    expect(askedAddress({ pathname: '/', search: '', hash: '' })).toBeNull();
    const link = '/contenu?demande=0192f3a0-0000-7000-8000-0000000000d1';
    expect(
      askedAddress({
        pathname: '/contenu',
        search: '?demande=0192f3a0-0000-7000-8000-0000000000d1',
        hash: '',
      }),
    ).toBe(link);
    const onGo = show({ ...base, name: 'Nora', role: 'creator', team: null }, 'creator', link);
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(onGo).toHaveBeenCalledWith(link);
    cleanup();
    const manager = show(
      { ...base, team: { role: 'manager', status: 'active' } },
      'manager',
      '/creatrices?vue=a-copier',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(manager).toHaveBeenCalledWith('/creatrices?vue=a-copier');
    cleanup();
    const chatter = show(base, 'chatter', '/suivi');
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(chatter).toHaveBeenCalledWith('/suivi');
  });

  it('calls with one big button, the step it repeats kept soft (L03-02)', () => {
    show(base, 'chatter');
    expect(screen.getByRole('button', { name: 'Commencer par l’extension' }).className).toContain(
      'nv-btn--neon',
    );
    expect(screen.getByRole('button', { name: 'Installer' }).className).not.toContain('nv-btn--neon');
  });

  it('welcomes no member who is not at work: his Aujourd’hui says why (L03-29)', () => {
    expect(welcomeRoleOf({ ...base, team: { role: 'chatter', status: 'suspended' } })).toBeNull();
    expect(welcomeRoleOf({ ...base, team: { role: 'chatter', status: 'left' } })).toBeNull();
    expect(welcomeRoleOf({ ...base, team: { role: 'chatter', status: 'on_leave' } })).toBe('chatter');
  });
});
