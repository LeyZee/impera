// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RailCount } from './RailCount';

interface Read {
  todos: number;
  fails: boolean;
  statements: number;
  outage: { since: string | null } | null;
  fans: Record<string, unknown[]>;
}
const read = vi.hoisted((): Read => ({ todos: 3, fails: false, statements: 0, outage: null, fans: {} }));

vi.mock('@/screens/tracking/api', () => ({
  fetchConversations: (creatorId: string) =>
    read.fails
      ? Promise.reject(new Error('GET /v1/conversations: 500'))
      : Promise.resolve({ items: read.fans[creatorId] ?? [], nextCursor: null }),
  todosAcrossQuery: {
    queryKey: ['dashboard', 'todos-across'],
    retry: false,
    queryFn: () =>
      read.fails
        ? Promise.reject(new Error('GET /v1/dashboard/todos: 500'))
        : Promise.resolve({
            items: Array.from({ length: read.todos }, (_, index) => ({ index })),
            aiOutage: read.outage,
          }),
  },
}));
vi.mock('@/creators/api', () => ({ useCreators: () => ({ data: [{ id: 'her' }, { id: 'other' }] }) }));
vi.mock('@/screens/pay/data', () => ({ useValidateCount: () => read.statements }));
vi.mock('@/reports/api', () => ({ useReports: () => ({ data: undefined }) }));

const show = (ui: JSX.Element): void => {
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
};

describe('the count of a tab of the rail (ADR 0134 § 8)', () => {
  afterEach(() => {
    cleanup();
    read.todos = 3;
    read.fails = false;
    read.statements = 0;
    read.outage = null;
    read.fans = {};
  });

  it('says how many conversations wait on Suivi, in figures and in words for a screen reader', async () => {
    show(<RailCount section="/suivi" />);
    expect((await screen.findByText('3')).getAttribute('title')).toBe('3 conversations à traiter');
    expect(screen.getByText(', 3 conversations à traiter').className).toBe('sr-only');
  });

  it('counts for a chatter the fans his own list counts, whatever the queue says (Design, 24/12)', async () => {
    const fan = (state: string) => ({
      state,
      heldBy: null,
      careSince: null,
      ageMuted: false,
      ageState: null,
      touched: false,
      lastInboundAt: '2026-12-24T10:00:00.000Z',
      lastOutboundAt: null,
    });
    read.fans = { her: [fan('idle'), fan('awaiting_approval'), fan('drafting')], other: [fan('error')] };
    show(<RailCount section="/suivi" kind="chatter" />);
    expect((await screen.findByText(', 3 fans attendent')).className).toBe('sr-only');
    cleanup();
    // No model answers: the one Lyah was writing to waits for him too.
    read.outage = { since: null };
    show(<RailCount section="/suivi" kind="chatter" />);
    expect(await screen.findByText(', 4 fans attendent')).toBeTruthy();
    cleanup();
    read.fails = true;
    show(<RailCount section="/suivi" kind="chatter" />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.querySelector('.nv-rail__count')).toBeNull();
  });

  it('writes one in the singular, and caps a long queue at « 99+ »', async () => {
    read.todos = 1;
    show(<RailCount section="/suivi" />);
    expect((await screen.findByText('1')).getAttribute('title')).toBe('1 conversation à traiter');
    cleanup();
    read.todos = 140;
    show(<RailCount section="/suivi" />);
    expect((await screen.findByText('99+')).getAttribute('title')).toBe('140 conversations à traiter');
  });

  it('shows the tab bare when nothing waits, and when the read fails: never a wrong figure', async () => {
    read.statements = 0;
    show(<RailCount section="/paie" />);
    expect(document.querySelector('.nv-rail__count')).toBeNull();
    cleanup();
    read.fails = true;
    show(<RailCount section="/suivi" />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.querySelector('.nv-rail__count')).toBeNull();
    cleanup();
    show(<RailCount section="/equipe" />);
    expect(document.querySelector('.nv-rail__count')).toBeNull();
  });

  it('marks the statements to validate on Paie with a dot, its count in words, and nothing on a tab without a queue', () => {
    read.statements = 2;
    show(<RailCount section="/paie" />);
    // One figure in the menu, the fans who wait (« ok maquette », 23/12).
    expect(screen.queryByText('2')).toBeNull();
    expect(screen.getByTitle('2 relevés à valider')).toBeTruthy();
    expect(screen.getByText(', 2 relevés à valider').className).toBe('sr-only');
    cleanup();
    show(<RailCount section="/creatrices" />);
    expect(document.body.textContent).toBe('');
  });

  it('puts a red dot on Réglages while a sales read is stopped, and none once it reads again (recette L08-D02)', async () => {
    const feed = (state: string): unknown => ({
      platform: 'reveal',
      state,
      capabilities: [],
      verifiedAt: null,
      lastReadAt: null,
      lastErrorKind: null,
      message: 'Une phrase du serveur.',
      quarantined: 0,
      webhook: null,
    });
    const answer = (state: string): void => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(new Response(JSON.stringify({ feeds: [feed(state)] }), { status: 200 }))),
      );
    };
    answer('needs_reconnect');
    show(<RailCount section="/reglages" />);
    expect((await screen.findByText(', lecture des ventes arrêtée')).className).toBe('sr-only');
    expect(document.querySelector('.nv-rail__alarm.nv-tone--bad')).not.toBeNull();
    cleanup();
    answer('connected');
    show(<RailCount section="/reglages" />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.querySelector('.nv-rail__alarm')).toBeNull();
    vi.unstubAllGlobals();
  });
});
