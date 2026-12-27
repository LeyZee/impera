// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FansSheet } from './FansSheet';

/* The conversation beside the list has its own tests, Lyah's switch included: here, only what the list does after it. */
vi.mock('@/screens/tracking/Reader', () => ({
  Reader: ({
    conversationId,
    onTurned,
    undoing,
    creatorLink,
    holderName,
  }: {
    conversationId: string;
    onTurned?: (to: 'off' | 'on', called: string) => void;
    undoing?: ReactNode;
    creatorLink?: ReactNode;
    holderName?: string | null;
  }) => (
    <section aria-label="Conversation" data-holder={holderName}>
      {creatorLink}
      {undoing}
      <button type="button" onClick={() => onTurned?.('off', `Prénom ${conversationId.slice(-2)}`)}>
        coupée
      </button>
      <button type="button" onClick={() => onTurned?.('on', `Prénom ${conversationId.slice(-2)}`)}>
        rendue
      </button>
    </section>
  ),
}));

/* An invented creator and invented fans: no real person. */
const LEA = '0192f3a0-0000-7000-8000-0000000000c1';
const TOM_CONVERSATION = '0192f3a0-0000-7000-8000-0000000000d1';
const NICO_CONVERSATION = '0192f3a0-0000-7000-8000-0000000000d2';
const MATHIS_CONVERSATION = '0192f3a0-0000-7000-8000-0000000000d3';
const MINUTE = 60_000;
const ago = (minutes: number): string => new Date(Date.now() - minutes * MINUTE).toISOString();

const fan = (n: number, displayName: string, patch: Record<string, unknown> = {}) => ({
  fanId: `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`,
  displayName,
  firstSeenAt: ago(30 * 24 * 60),
  lastMessageAt: ago(60),
  lastPaidAt: null,
  paidPeriod: { eurMinor: 0, usdMinor: 0 },
  paidEver: { eurMinor: 0, usdMinor: 0 },
  holder: 'agent',
  holderName: null,
  conversationId: null,
  unanswered: false,
  waitingSince: null,
  lastPurchase: null,
  hold: null,
  scripts: { played: 0, bought: 0 },
  touched: false,
  states: [],
  ...patch,
});

const PAGE = {
  items: [
    fan(1, 'nico.r', {
      holder: 'human',
      holderName: 'Hugo',
      conversationId: NICO_CONVERSATION,
      unanswered: true,
      waitingSince: ago(22),
      hold: { by: 'member', since: ago(80), away: true },
      paidEver: { eurMinor: 12_000, usdMinor: 0 },
    }),
    fan(2, 'tom_bzh', {
      conversationId: TOM_CONVERSATION,
      paidEver: { eurMinor: 4500, usdMinor: 0 },
      lastPurchase: { at: ago(2 * 24 * 60), amountMinor: 2500, currency: 'EUR' },
      scripts: { played: 2, bought: 1 },
      touched: false,
    }),
    fan(3, 'mathis', {
      holder: 'human',
      conversationId: MATHIS_CONVERSATION,
      hold: { by: 'code', since: ago(120), away: false },
      states: ['age_disputed'],
    }),
  ],
  nextCursor: null,
  total: 3,
  sharedFansKnown: false,
  counts: { unanswered: 1, noAi: 2, ageCheck: 3, touched: 0 },
};

interface Call {
  readonly url: string;
  readonly method: string;
}

/** The bodies of the POSTs, by URL, for the tests that read them. */
let bodies: { readonly url: string; readonly body: unknown }[] = [];

function serve(page: unknown = PAGE): Call[] {
  const calls: Call[] = [];
  bodies = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET' });
      if (typeof init?.body === 'string') {
        const body: unknown = JSON.parse(init.body);
        bodies.push({ url, body });
      }
      if (url.startsWith('/v1/fans?')) return Promise.resolve(new Response(JSON.stringify(page)));
      if (init?.method === 'POST') return Promise.resolve(new Response(null, { status: 204 }));
      return Promise.resolve(new Response('{}', { status: 404 }));
    }),
  );
  return calls;
}

function renderSheet(): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <FansSheet creatorId={LEA} creatorName="Léa" />
    </QueryClientProvider>,
  );
}

const lineOf = async (name: string): Promise<HTMLElement> => {
  const button = await screen.findByRole('button', { name: `${name} : ouvrir sa conversation` });
  const line = button.closest('li');
  if (line === null) throw new Error(`no line for ${name}`);
  return line;
};

/** His conversation open beside the list, where Lyah's switch on him is, at the foot of his sheet. */
const openedOn = async (name: string): Promise<HTMLElement> => {
  fireEvent.click(await screen.findByRole('button', { name: `${name} : ouvrir sa conversation` }));
  return screen.getByRole('region', { name: 'Conversation' });
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Créatrices › Fans (écran des fans, maquette du 27/11)', () => {
  it('says first who waits with nobody to answer him, then each fan with what he spent', async () => {
    const calls = serve();
    renderSheet();
    const nico = await lineOf('nico.r');
    // Who waits first, by default.
    expect(calls[0]?.url).toContain('sort=waiting');
    expect(nico.parentElement?.firstElementChild).toBe(nico);
    expect(within(nico).getByText('Hugo a la main, mais n’est plus en poste')).toBeDefined();
    expect(nico.querySelector('.fa-wait')?.getAttribute('data-tone')).toBe('bad');
    expect(nico.querySelector('.fa-wait')?.textContent).toBe('attend, 22\u00a0min');
    const tom = await lineOf('tom_bzh');
    expect(within(tom).getByText('Lyah répond')).toBeDefined();
    expect(within(tom).getByText(/^45,00/u)).toBeDefined();
    expect(within(tom).getByText('Répondu')).toBeDefined();
    expect(within(await lineOf('mathis')).getByText('Âge contesté')).toBeDefined();
  });

  it('keeps the other filters behind « Autres filtres », and asks the server for the one chosen', async () => {
    const calls = serve();
    renderSheet();
    await lineOf('tom_bzh');
    fireEvent.click(screen.getByLabelText('Autres filtres'));
    fireEvent.click(await screen.findByRole('option', { name: /^Ont décroché/u }));
    await waitFor(() => {
      expect(calls.some((call) => call.url.includes('filter=lapsed'))).toBe(true);
    });
    expect(screen.getByLabelText('Autres filtres')).toBeDefined();
  });

  it('reads the list again after a cut, and « Annuler » gives him back', async () => {
    const calls = serve();
    renderSheet();
    const tom = await openedOn('tom_bzh');
    expect(tom.textContent).toContain('1 script acheté sur 2');
    const reads = calls.length;
    fireEvent.click(within(tom).getByRole('button', { name: 'coupée' }));
    expect(await screen.findByText('Lyah coupée sur Prénom d1.')).toBeDefined();
    // The list beside is read again: his line follows.
    await waitFor(() => {
      expect(calls.slice(reads).some(({ url }) => url.startsWith('/v1/fans?'))).toBe(true);
    });
    fireEvent.click(screen.getByRole('button', { name: /^Annuler/u }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        url: `/v1/conversations/${TOM_CONVERSATION}/release?creatorId=${LEA}`,
        method: 'POST',
      });
    });
    expect(screen.queryByText('Lyah coupée sur Prénom d1.')).toBeNull();
  });

  it('keeps each cut’s « Annuler »: a second cut never takes the first one’s away (L08-C04)', async () => {
    const LUC_CONVERSATION = '0192f3a0-0000-7000-8000-0000000000d4';
    serve({
      ...PAGE,
      items: [...PAGE.items, fan(4, 'luc', { conversationId: LUC_CONVERSATION })],
      total: 4,
    });
    renderSheet();
    fireEvent.click(within(await openedOn('tom_bzh')).getByRole('button', { name: 'coupée' }));
    await screen.findByText('Lyah coupée sur Prénom d1.');
    fireEvent.click(within(await openedOn('luc')).getByRole('button', { name: 'coupée' }));
    await screen.findByText('Lyah coupée sur Prénom d4.');
    // Both islands stay, each with its own « Annuler ».
    expect(screen.getByText('Lyah coupée sur Prénom d1.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler la coupure sur Prénom d1' }));
    await waitFor(() => {
      expect(bodies).toContainEqual({
        url: `/v1/conversations/${TOM_CONVERSATION}/release?creatorId=${LEA}`,
        body: {},
      });
    });
    await waitFor(() => {
      expect(screen.queryByText('Lyah coupée sur Prénom d1.')).toBeNull();
    });
    expect(screen.getByRole('button', { name: 'Annuler la coupure sur Prénom d4' })).toBeDefined();
  });

  it('names who holds him, and has nothing to undo once he is given back', async () => {
    serve();
    renderSheet();
    const nico = await openedOn('nico.r');
    expect(nico.dataset['holder']).toBe('Hugo');
    fireEvent.click(within(nico).getByRole('button', { name: 'coupée' }));
    await screen.findByText('Lyah coupée sur Prénom d2.');
    fireEvent.click(within(nico).getByRole('button', { name: 'rendue' }));
    await waitFor(() => {
      expect(screen.queryByText(/^Lyah coupée sur/u)).toBeNull();
    });
  });
});
