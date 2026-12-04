// @vitest-environment jsdom
import { CreatorIdSchema, type FanWishesBoard } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WishesView } from './WishesView';

/* An invented creator, invented envies and invented numbers (ADR 0010, rule 8 bis): never the agency's own. */
const CREATOR = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c2');
const ON: FanWishesBoard = {
  creatorId: CREATOR,
  setting: { enabled: true, windowDays: 12, fromTier: 'payer', minFans: 2 },
  fans: 5,
  whales: 1,
  wishes: [
    {
      key: 'ba noir',
      label: 'bas noirs',
      kind: 'outfit',
      fans: 3,
      whales: 1,
      spentMinor: 42_000,
      scripts: 0,
      unserved: 3,
      coverage: 'missing',
    },
    {
      key: 'robe rouge',
      label: 'robe rouge',
      kind: 'outfit',
      fans: 2,
      whales: 0,
      spentMinor: 9_000,
      scripts: 1,
      unserved: 0,
      coverage: 'covered',
    },
  ],
  ideas: ['ba noir'],
  refused: [{ label: 'latex', fans: 2 }],
};

let board: FanWishesBoard;
const writes: unknown[] = [];

beforeEach(() => {
  board = ON;
  writes.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((_input: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        writes.push(typeof init.body === 'string' ? JSON.parse(init.body) : null);
        return Promise.resolve(new Response(JSON.stringify(writes.at(-1)), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify(board), { status: 200 }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = (isOwner: boolean) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WishesView creatorId={CREATOR} creatorName="Nora" isOwner={isOwner} />
    </QueryClientProvider>,
  );

describe('WishesView', () => {
  it('says in one sentence the envie no script has, then what they ask and what is set aside', async () => {
    show(false);
    expect(await screen.findByText('3 payeurs veulent « bas noirs ». Aucun script ne l’a.')).toBeTruthy();
    expect(screen.getByText('3 fans dont 1 baleine · 420 € dépensés par eux')).toBeTruthy();
    expect(screen.getByText('1 script')).toBeTruthy();
    expect(screen.getByText('latex')).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('is off by default, and only the owner turns it on with his own numbers', async () => {
    board = {
      ...ON,
      setting: { enabled: false, windowDays: null, fromTier: null, minFans: null },
      wishes: [],
      ideas: [],
      refused: [],
      fans: 0,
      whales: 0,
    };
    show(true);
    expect(await screen.findByText('Les envies des fans sont éteintes pour Nora.')).toBeTruthy();
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.change(screen.getByLabelText('Envies notées depuis (jours)'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Fans sans script pour qu’une envie soit à tourner'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Baleines' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(writes).toEqual([{ enabled: true, windowDays: 12, fromTier: 'whale', minFans: 2 }]);
    });
  });

  it('refuses a number that does not read', async () => {
    show(true);
    fireEvent.change(await screen.findByLabelText('Envies notées depuis (jours)'), {
      target: { value: '0' },
    });
    expect(screen.getByRole('alert').textContent).toBe('Un nombre entier, à partir de 1, ou vide.');
    expect(screen.getByRole('button', { name: 'Enregistrer' }).hasAttribute('disabled')).toBe(true);
  });
});
