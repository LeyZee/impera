// @vitest-environment jsdom
import { REAUTHENTICATION_ERROR_CODE } from '@impera/contracts';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HerInstagramCard } from './HerInstagramCard';
import { InstagramCard } from './InstagramCard';

// No router here: only what the address aims at.
let hash = '';
vi.mock('@tanstack/react-router', () => ({
  useLocation: ({ select }: { select: (location: { hash: string }) => string }) => select({ hash }),
}));

interface Call {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

/* Invented values: they open nothing anywhere. */
const APP_ID = '123456789';
const SECRET = 'secret-invente-pour-le-test';
const CREATOR = {
  id: '0190a0b0-0000-7000-8000-000000000001',
  displayName: 'Camille',
  timezone: 'Europe/Paris',
};
const REDIRECT = 'https://exemple.test/retour-instagram';
const app = (state: string) => ({
  state,
  appId: state === 'configured' ? APP_ID : null,
  redirectUri: REDIRECT,
});
const NOT_CONNECTED = {
  ready: true,
  state: 'not_connected',
  username: null,
  connectedAt: null,
  expiresAt: null,
  lastReadAt: null,
  readingAlert: false,
};
const CONNECTED = {
  ...NOT_CONNECTED,
  state: 'connected',
  username: 'compte.exemple',
  connectedAt: '2026-11-02T13:05:00.000Z',
};
const CONSENT = 'https://www.instagram.com/oauth/authorize?client_id=123456789';

function serve(answer: (call: Call) => Response): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      const call = { method: init?.method ?? 'GET', path: new URL(input, 'http://localhost').pathname, body };
      calls.push(call);
      return Promise.resolve(answer(call));
    }),
  );
  return calls;
}

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

const owner =
  (state: string, account: unknown) =>
  ({ path, method }: Call): Response => {
    if (path === '/v1/creators') return json({ creators: [CREATOR] });
    if (path === '/v1/settings/instagram') return json(app(state));
    if (path === '/v1/settings/instagram/app') return json(app('configured'));
    if (path.endsWith('/connect')) return json({ url: CONSENT });
    return json(method === 'DELETE' ? NOT_CONNECTED : account);
  };

function stubLocation(): ReturnType<typeof vi.fn> {
  const assign = vi.fn();
  vi.stubGlobal('location', { assign, reload: vi.fn(), search: '' });
  return assign;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Réglages › Plateformes, Instagram read only (INS-01)', () => {
  it('asks the Meta application once, and never shows the secret again', async () => {
    let saved = false;
    const calls = serve((call) => {
      if (call.method === 'PUT') saved = true;
      return owner(saved ? 'configured' : 'not_configured', NOT_CONNECTED)(call);
    });
    render(<InstagramCard />);
    const id = await screen.findByLabelText<HTMLInputElement>('Identifiant de l’application');
    const secret = screen.getByLabelText<HTMLInputElement>('Secret de l’application');
    expect(secret.type).toBe('text');
    expect(screen.getByText(REDIRECT)).toBeDefined();
    fireEvent.change(id, { target: { value: APP_ID } });
    fireEvent.change(secret, { target: { value: SECRET } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('button', { name: 'Connecter avec Instagram' })).toBeDefined();
    expect(calls).toContainEqual({
      method: 'PUT',
      path: '/v1/settings/instagram/app',
      body: { appId: APP_ID, secret: SECRET },
    });
    expect(screen.queryByLabelText('Secret de l’application')).toBeNull();
    expect(document.body.innerHTML).not.toContain(SECRET);
  });

  it('is on screen for whoever followed « Brancher Instagram » (recette 25/12)', async () => {
    const shown: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      shown.push(this.id);
    };
    serve(owner('configured', NOT_CONNECTED));
    render(<InstagramCard />);
    await screen.findByRole('button', { name: 'Connecter avec Instagram' });
    expect(shown).toEqual([]);
    cleanup();

    hash = 'instagram';
    serve(owner('configured', NOT_CONNECTED));
    render(<InstagramCard />);
    await screen.findByRole('button', { name: 'Connecter avec Instagram' });
    // The button is drawn before the page moves.
    await waitFor(() => {
      expect(shown).toContain('instagram');
    });
    hash = '';
  });

  it('opens Instagram in one click', async () => {
    const assign = stubLocation();
    const calls = serve(owner('configured', NOT_CONNECTED));
    render(<InstagramCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter avec Instagram' }));
    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith(CONSENT);
    });
    expect(calls.at(-1)?.path).toBe(`/v1/settings/instagram/creators/${CREATOR.id}/connect`);
  });

  it('asks the password and the code when the sign-in is old', async () => {
    serve((call) =>
      call.path.endsWith('/connect')
        ? json(
            { error: { code: REAUTHENTICATION_ERROR_CODE, message: 'x', details: {}, requestId: 'r' } },
            403,
          )
        : owner('configured', NOT_CONNECTED)(call),
    );
    render(<InstagramCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter avec Instagram' }));
    expect(await screen.findByLabelText('Mot de passe')).toBeDefined();
  });

  it('shows the connected account and disconnects it after a confirmation', async () => {
    const calls = serve(owner('configured', CONNECTED));
    render(<InstagramCard />);
    expect(await screen.findByText(/@compte\.exemple · première lecture dans l’heure/u)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Changer' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Débrancher : Camille' }));
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Débrancher' }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === 'DELETE')).toBe(true);
    });
  });

  it('offers to connect again when the access expired', async () => {
    serve(owner('configured', { ...CONNECTED, state: 'expired' }));
    render(<InstagramCard />);
    expect(await screen.findByText('Un accès a expiré : rebranche le compte.')).toBeDefined();
    expect(screen.queryByText(/Lu tout seul/u)).toBeNull();
    expect(screen.getByRole('button', { name: 'Rebrancher : Camille' })).toBeDefined();
  });
});

describe('Moi › Profil, her Instagram account (INS-01)', () => {
  it('never leaves for an address that is not Instagram’s', async () => {
    const assign = stubLocation();
    serve((call) =>
      json(call.path.endsWith('/connect') ? { url: 'https://exemple.test/ailleurs' } : NOT_CONNECTED),
    );
    render(<HerInstagramCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter avec Instagram' }));
    expect(await screen.findByText(/adresse inattendue/u)).toBeDefined();
    expect(assign).not.toHaveBeenCalled();
  });

  it('lets her open Instagram herself', async () => {
    const assign = stubLocation();
    const calls = serve((call) => json(call.path.endsWith('/connect') ? { url: CONSENT } : NOT_CONNECTED));
    render(<HerInstagramCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter avec Instagram' }));
    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith(CONSENT);
    });
    expect(calls.at(-1)?.path).toBe('/v1/creator-space/instagram/connect');
  });

  it('shows no button while the agency has not prepared Instagram', async () => {
    serve(() => json({ ...NOT_CONNECTED, ready: false }));
    render(<HerInstagramCard />);
    expect(await screen.findByText('Ton agence prépare le branchement.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Connecter avec Instagram' })).toBeNull();
  });

  it('says why the server refused', async () => {
    serve((call) =>
      call.path.endsWith('/connect')
        ? json(
            {
              error: {
                code: 'instagram_unprocessable',
                message: 'L’agence n’a pas encore préparé Instagram.',
                details: { kind: 'not_configured' },
                requestId: 'r',
              },
            },
            422,
          )
        : json(NOT_CONNECTED),
    );
    render(<HerInstagramCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Connecter avec Instagram' }));
    expect(await screen.findByText('L’agence n’a pas encore préparé Instagram.')).toBeDefined();
  });
});
