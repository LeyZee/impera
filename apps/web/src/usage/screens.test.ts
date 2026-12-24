// @vitest-environment jsdom
import { COUNTED_SCREENS, type Me } from '@impera/contracts';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { countedScreen, readUsage, screenName } from './screens';

import { createAppRouter } from '@/router';

const owner: Me = {
  id: 'u1',
  email: 'proprio@example.test',
  name: 'Nora',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  preferences: { sounds: true },
  viewAs: null,
  role: 'owner',
  team: null,
  teamScope: 'owner',
};

/** Addresses the owner can reach that are no screen of his, each with why. */
const NOT_HIS: Readonly<Record<string, string>> = {
  '/vitrine': 'the design system’s showcase, in development only',
  '/agenda/commandes': 'a creator’s screen',
  '/retour-instagram': 'the address Instagram sends back to, which returns at once',
};

const bare = (path: string): string => (path === '/' ? path : path.replace(/\/+$/u, ''));

describe('the screens counted (ADR 0201)', () => {
  beforeEach(() => {
    vi.stubGlobal('scrollTo', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('are the ones the router opens to the owner, no more and no less', async () => {
    const context = { user: owner, onSignOut: () => undefined };
    const reached: string[] = [];
    for (const path of Object.keys(createAppRouter(context).routesByPath)) {
      const address = path.replaceAll(/\$\w+/gu, '01a1b1e4-e32c-710b-9f7b-bf6216754750');
      const router = createAppRouter(context, createMemoryHistory({ initialEntries: [address] }));
      await router.load();
      const landed = bare(router.state.matches.at(-1)?.fullPath ?? '');
      // An old address or a section's own leads to another screen, counted under its own name.
      if (landed === bare(path) && NOT_HIS[landed] === undefined) reached.push(landed);
    }
    expect(reached.toSorted()).toEqual([...COUNTED_SCREENS].toSorted());
  });

  it('are named as the menu names them, none « introuvable »', () => {
    expect(screenName('/equipe/rapports')).toBe('Rapports · Équipe');
    expect(screenName('/suivi')).toBe('À répondre · Messages');
    expect(screenName('/equipe/membres/$memberId/dossier')).toBe('Dossier · Équipe');
    const names = COUNTED_SCREENS.map(screenName);
    expect(names.filter((name) => name.includes('introuvable'))).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });

  it('never takes an address for a pattern', () => {
    expect(countedScreen('/reglages/')).toBe('/reglages');
    expect(countedScreen('/')).toBe('/');
    expect(countedScreen('/equipe/membres/01a1b1e4-e32c-710b-9f7b-bf6216754750/dossier')).toBeNull();
    expect(countedScreen('/moi/compte')).toBeNull();
  });
});

describe('readUsage', () => {
  it('says what was never opened, and how long before that means something', () => {
    const usage = {
      enabled: true,
      today: '2026-12-26',
      since: '2026-12-22',
      screens: [{ screen: '/' as const, opens: 3 }],
    };
    expect(readUsage(usage).daysLeft).toBe(10);
    expect(readUsage(usage).never).toHaveLength(COUNTED_SCREENS.length - 1);
    expect(readUsage({ ...usage, today: '2027-01-20' }).daysLeft).toBe(0);
  });
});
