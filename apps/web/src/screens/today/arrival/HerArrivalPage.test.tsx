// @vitest-environment jsdom
import {
  CreateContentDropBodySchema,
  CreatorIdSchema,
  NewToAgencyMessageBodySchema,
  type ContentDrop,
  type HerArrivalMessage,
  type ToAgencyMessage,
} from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { HerArrivalPage } from './HerArrivalPage';
import { depositOf } from './model';

/* Invented texts only. */
const FIRST: HerArrivalMessage = {
  id: '0192f3a0-0000-7000-8000-000000000001',
  slot: 'welcome_1',
  text: 'Bienvenue %NAME%',
  media: 'video',
  mediaSeconds: 12,
  delaySeconds: 60,
  read: false,
  inPlace: true,
  since: '2026-12-20T10:00:00.000Z',
};
const SECOND: HerArrivalMessage = {
  ...FIRST,
  id: '0192f3a0-0000-7000-8000-000000000002',
  slot: 'welcome_2',
  text: 'Tu es encore là ?',
  media: 'voice',
  mediaSeconds: 9,
  inPlace: false,
};

const NORA = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000a1');
const NOW = '2026-12-24T10:00:00.000Z';

/** The drop as the server holds it once its file is received. */
const dropOf = (
  body: z.infer<typeof CreateContentDropBodySchema>,
  more: Partial<ContentDrop> = {},
): ContentDrop => ({
  id: body.id,
  category: body.category,
  correctedFrom: null,
  sentence: body.sentence,
  state: 'received',
  blockedReason: null,
  requestId: null,
  files: body.files.map((file, position) => ({
    ...file,
    position,
    kind: 'audio',
    state: 'received',
    refusal: null,
    slotKey: null,
    redo: null,
  })),
  scriptNumber: null,
  exportedAt: null,
  createdAt: NOW,
  ...more,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(first: readonly HerArrivalMessage[]): { url: string; body: unknown }[] {
  let messages = first;
  const sent: { url: string; body: unknown }[] = [];
  const drops: ContentDrop[] = [];
  const mine: ToAgencyMessage[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: { method?: string; body?: string }) => {
      if (init?.method === 'POST') {
        const body = z.unknown().parse(JSON.parse(init.body ?? 'null'));
        sent.push({ url, body });
        if (url.endsWith('/read')) messages = messages.map((one) => ({ ...one, read: true }));
        if (url.endsWith('/creator-space/messages')) {
          const { id, kind, body: words } = NewToAgencyMessageBodySchema.parse(body);
          mine.unshift({
            id,
            kind,
            body: words,
            creatorId: NORA,
            createdAt: NOW,
            answer: null,
            answeredAt: null,
          });
        }
        if (url.endsWith('/drops')) {
          const drop = dropOf(CreateContentDropBodySchema.parse(body));
          drops.unshift(drop);
          return Promise.resolve(Response.json(drop, { status: 201 }));
        }
      }
      if (url.endsWith('/content'))
        return Promise.resolve(Response.json({ requests: [], drops, redone: [] }));
      if (url.endsWith('/creator-space/messages')) return Promise.resolve(Response.json({ messages: mine }));
      return Promise.resolve(Response.json({ messages }));
    }),
  );
  const root = createRootRoute({ component: Outlet });
  const routeTree = root.addChildren([
    createRoute({ getParentRoute: () => root, path: '/', component: HerArrivalPage }),
    createRoute({ getParentRoute: () => root, path: '/aujourdhui', component: () => null }),
    createRoute({ getParentRoute: () => root, path: '/contenu', component: () => null }),
  ]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider
        router={createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/'] }) })}
      />
    </QueryClientProvider>,
  );
  return sent;
}

describe('« Tes premiers messages »', () => {
  it('shows each message as he reads it, and the way back', async () => {
    show([FIRST, SECOND]);
    expect(await screen.findByText('Bienvenue [son prénom]')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Aujourd’hui' }).getAttribute('href')).toBe('/aujourdhui');
    expect(screen.getByText(/Il manque ton vocal, environ 9\s?secondes/u)).toBeDefined();
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
  });

  it('never asks for a vocal that is in place, only offers to change it', async () => {
    show([{ ...SECOND, inPlace: true }]);
    expect(await screen.findByText(/Avec ton vocal, 9\s?secondes/u)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Changer mon vocal' })).toBeDefined();
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(0);
  });

  it('takes the vocal an iPhone keeps in its files, without leaving the page, and says where it is', async () => {
    const sent = show([FIRST, SECOND]);
    fireEvent.click(await screen.findByRole('button', { name: 'Déposer mon vocal' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Ton vocal de bienvenue' }));
    expect(dialog.getByText(/Tu es encore là/u)).toBeDefined();
    expect(dialog.getByRole('button', { name: 'Choisir mon vocal' })).toBeDefined();
    const picker = document.querySelector<HTMLInputElement>('input[type=file]');
    if (picker === null) throw new Error('no picker');
    expect(picker.accept.split(',')).toEqual(['audio/*', '.m4a', '.mp3', '.aac']);
    // Nothing to send while nothing is chosen.
    expect(dialog.queryByRole('button', { name: 'Déposer' })).toBeNull();
    fireEvent.change(picker, { target: { files: [new File(['x'], 'photo.jpg', { type: 'image/jpeg' })] } });
    expect(await dialog.findByText('Ce n’est pas un vocal.')).toBeDefined();
    const drop = dialog.getByRole<HTMLButtonElement>('button', { name: 'Déposer' });
    expect(drop.disabled).toBe(true);
    // A Dictaphone recording: an MP4 container, branded M4A, given no type by some browsers.
    const head = new TextEncoder().encode('\0\0\0\u001cftypM4A ');
    fireEvent.change(picker, { target: { files: [new File([head], 'Nouvel enregistrement.m4a')] } });
    await waitFor(() => {
      expect(drop.disabled).toBe(false);
    });
    fireEvent.click(drop);
    const told = await screen.findByText('Vocal déposé, l’agence le met en place');
    expect(screen.queryByRole('dialog')).toBeNull();
    // Its button is gone: the keyboard is on what became of the vocal.
    expect(document.activeElement).toBe(told);
    expect(screen.queryByRole('button', { name: 'Déposer mon vocal' })).toBeNull();
    expect(sent).toMatchObject([
      {
        url: '/v1/creator-space/drops',
        body: {
          category: 'mass_dm',
          sentence: 'Mon vocal pour le deuxième message de bienvenue',
          files: [{ mime: 'audio/x-m4a' }],
        },
      },
    ]);
  });

  it('says what became of her vocal, and forgets one sent before the text changed', () => {
    const body = CreateContentDropBodySchema.parse({
      id: '0192f3a0-0000-4000-8000-0000000000d1',
      category: 'mass_dm',
      sentence: 'Mon vocal pour le deuxième message de bienvenue',
      requestId: null,
      files: [{ id: '0192f3a0-0000-4000-8000-0000000000f1', mime: 'audio/mp4', bytes: 10 }],
    });
    const at = (more: Partial<ContentDrop>) => depositOf(SECOND, [dropOf(body, more)], new Map())?.state;
    expect(at({})).toBe('there');
    expect(at({ state: 'blocked', blockedReason: 'Trop long' })).toBe('refused');
    expect(at({ state: 'withdrawn' })).toBeUndefined();
    expect(at({ createdAt: '2026-12-19T10:00:00.000Z' })).toBeUndefined();
    const waiting = dropOf(body).files.map((file) => ({ ...file, state: 'awaiting' as const }));
    expect(at({ state: 'uploading', files: waiting })).toBe('cut');
    const live = { sent: 1, total: 10, rate: null, phase: 'sending' } as const;
    const sends = new Map(waiting.map((file) => [file.id, live]));
    expect(depositOf(SECOND, [dropOf(body, { state: 'uploading', files: waiting })], sends)?.state).toBe(
      'sending',
    );
  });

  it('says she reread the versions she sees, once', async () => {
    const sent = show([FIRST, SECOND]);
    fireEvent.click(await screen.findByRole('button', { name: 'J’ai tout relu' }));
    // The button is gone: the keyboard is on what replaced it.
    const told = await screen.findByText('Tu les as relus.');
    expect(document.activeElement).toBe(told);
    expect(sent).toEqual([{ url: '/v1/creator-space/arrival/read', body: { ids: [FIRST.id, SECOND.id] } }]);
  });

  it('sends her own words to the agency, naming the message', async () => {
    const sent = show([SECOND]);
    fireEvent.click(await screen.findByRole('button', { name: 'Je dirais autrement' }));
    fireEvent.change(screen.getByLabelText('Ta version'), { target: { value: ' Alors, timide ? ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    // Her words stay under the message, to know what she sent.
    expect(await screen.findByText('Alors, timide ?')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Je dirais autrement' })).toBeNull();
    expect(sent).toMatchObject([
      {
        url: '/v1/creator-space/messages',
        body: { kind: 'idea', body: 'Deuxième message, je dirais plutôt : Alors, timide ?' },
      },
    ]);
  });

  it('says so when there is nothing to reread', async () => {
    show([]);
    expect(await screen.findByText('Rien à relire')).toBeDefined();
  });
});
