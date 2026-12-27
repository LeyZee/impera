// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InstagramReturnPage } from './InstagramReturnPage';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

const USER = { role: 'owner' } satisfies Pick<Me, 'role'>;
const CONNECTED = {
  ready: true,
  state: 'connected',
  username: 'compte.exemple',
  connectedAt: '2026-11-02T13:05:00.000Z',
  expiresAt: null,
  lastReadAt: null,
  readingAlert: false,
};

function arrive(search: string): ReturnType<typeof vi.fn> {
  vi.stubGlobal('location', { search, pathname: '/retour-instagram', reload: vi.fn() });
  const fetched = vi.fn(() => Promise.resolve(new Response(JSON.stringify(CONNECTED))));
  vi.stubGlobal('fetch', fetched);
  render(
    <StrictMode>
      <InstagramReturnPage user={USER} />
    </StrictMode>,
  );
  return fetched;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  navigate.mockReset();
});

describe('the address Instagram sends back to (INS-01)', () => {
  it('hands the code once to the server, then returns to the card', async () => {
    const fetched = arrive('?code=code-invente&state=etat-invente-assez-long');
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith({ to: '/reglages/ventes', replace: true });
    });
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('does not say she refused when Instagram failed for another reason', async () => {
    arrive('?error=server_error');
    expect(await screen.findByText(/Instagram n’a pas terminé la connexion/u)).toBeDefined();
  });

  it('says nothing was connected when she refused', async () => {
    const fetched = arrive('?error=access_denied');
    expect(await screen.findByRole('alert')).toBeDefined();
    expect(screen.getByRole('heading', { name: /Tu as refusé l’accès/u })).toBeDefined();
    expect(fetched).not.toHaveBeenCalled();
  });
});
