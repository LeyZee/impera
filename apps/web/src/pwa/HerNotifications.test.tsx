// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { NotificationsPage } from './NotificationsPage';
import { pushState, readServerKey, type PushState } from './push';

vi.mock('./push', () => ({
  PUSH_KEY_URL: '/v1/notifications/push-key',
  pushState: vi.fn(),
  readServerKey: vi.fn(),
  turnOnPush: vi.fn(),
  turnOffPush: vi.fn(),
}));
vi.mock('@/scheduling/time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/scheduling/time')>()),
  readerZone: () => 'Europe/Paris',
}));

const V1 = '/v1/notifications';
const MORNING = '/v1/creator-space/morning/settings';
const HERS = '/v1/creator-space/questions';

interface Call {
  readonly url: string;
  readonly body: unknown;
}

/** The server keeps what is written; `refused` answers its writes with a 503. Returns the writes. */
function serve({
  choices = {},
  moments = [1080],
  inbox = [],
  refused = '',
}: { choices?: object; moments?: number[]; inbox?: unknown[]; refused?: string } = {}): Call[] {
  const kept = new Map<string, object>([
    [`${V1}/preferences`, { quietHours: { startMinute: 1320, endMinute: 480 }, dailyCap: 6 }],
    [`${V1}/kinds`, { agency_request: true, week_to_validate: true, earnings: true, lives: true }],
    [
      `${V1}/choices`,
      {
        sales: 'first',
        bigSaleMinor: null,
        discreet: false,
        camReminderMinutes: null,
        pausedUntil: null,
        ...choices,
      },
    ],
    [`${V1}/inbox`, { items: inbox }],
    [MORNING, { enabled: true, hour: 9, nextAt: '2026-12-24T08:00:00.000Z' }],
    [HERS, { toAnswer: [], known: [], closed: [], moments, served: 0 }],
  ]);
  const writes: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method !== 'PUT')
        return Promise.resolve(
          kept.has(url) ? Response.json(kept.get(url)) : new Response(null, { status: 404 }),
        );
      const body = z
        .record(z.string(), z.unknown())
        .parse(JSON.parse(typeof init.body === 'string' ? init.body : '{}'));
      writes.push({ url, body });
      if (url === refused) return Promise.resolve(new Response(null, { status: 503 }));
      if (url === `${V1}/inbox/seen`) return Promise.resolve(new Response(null, { status: 204 }));
      if (url === `${HERS}/moments`) {
        kept.set(HERS, { ...kept.get(HERS), ...body });
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url === `${V1}/pause`) {
        kept.set(`${V1}/choices`, { ...kept.get(`${V1}/choices`), pausedUntil: body['until'] });
        return Promise.resolve(Response.json(kept.get(`${V1}/choices`)));
      }
      kept.set(url, { ...kept.get(url), ...body });
      return Promise.resolve(Response.json(kept.get(url)));
    }),
  );
  return writes;
}

async function show(
  device: PushState = 'on',
  view: 'Reçues' | 'Ce qui sonne' = 'Ce qui sonne',
): Promise<void> {
  vi.mocked(pushState).mockResolvedValue(device);
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/', component: () => <NotificationsPage creator /> }),
      createRoute({ getParentRoute: () => root, path: '/aide/installer', component: () => null }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole('radio', { name: view }));
}

const written = (writes: readonly Call[], url: string): unknown[] =>
  writes.filter((one) => one.url === url).map((one) => one.body);

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-23T17:42:00Z'));
  vi.mocked(readServerKey).mockResolvedValue(new Uint8Array(new ArrayBuffer(65)));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('Notifications, the creator’s: what came', () => {
  it('opens on her list, says the words of each line, and tells the server she has read it', async () => {
    const clearAppBadge = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clearAppBadge });
    const writes = serve({
      inbox: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          reason: 'creator_morning',
          title: 'Hier, 33 € pour toi',
          body: '16 € de plus qu’un mardi moyen',
          url: '/',
          quiet: false,
          grouped: false,
          at: '2026-12-23T08:00:00.000Z',
        },
      ],
    });
    await show('on', 'Reçues');
    expect(await screen.findByText('16 € de plus qu’un mardi moyen')).toBeTruthy();
    expect(written(writes, `${V1}/inbox/seen`)).toHaveLength(1);
    expect(clearAppBadge).toHaveBeenCalledOnce();
    Reflect.deleteProperty(navigator, 'clearAppBadge');
    // Her phone's menu has no bell to do it: the dot of Aujourd'hui goes because her page was opened.
    expect(localStorage.getItem('impera.notifications.seen')).toBe(String(Date.now()));
  });

  it.each([
    ['off', 'Active tes notifications', 'Activer'],
    ['denied', 'Cet appareil bloque Impera', 'C’est fait, vérifier'],
  ] as const)('puts a device that receives nothing first (%s)', async (state, title, gesture) => {
    serve();
    await show(state, 'Reçues');
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
    expect(screen.getByRole('button', { name: gesture })).toBeTruthy();
  });

  it('sends an iPhone in Safari to the guide, and says nothing of a device that receives', async () => {
    serve();
    await show('needs_install', 'Reçues');
    const link = await screen.findByRole('link', { name: 'Voir comment faire' });
    expect(link.getAttribute('href')).toBe('/aide/installer');
    cleanup();
    await show('on', 'Reçues');
    await screen.findByText('Rien cette semaine');
    expect(screen.queryByText('Active tes notifications')).toBeNull();
  });

  it('says a blocked device is still blocked, once she comes back from its settings', async () => {
    serve();
    await show('denied', 'Reçues');
    fireEvent.click(await screen.findByRole('button', { name: 'C’est fait, vérifier' }));
    expect(await screen.findByText('Toujours bloqué par les réglages de cet appareil.')).toBeTruthy();
  });
});

describe('Notifications, the creator’s: what rings', () => {
  it('pauses for an hour or until her next morning, says until when, and resumes', async () => {
    const writes = serve();
    await show();
    fireEvent.click(await screen.findByRole('button', { name: /^Jusqu’à demain,\s9\sh$/u }));
    expect(await screen.findByRole('heading', { name: /^En pause jusqu’à demain,\s9\sh$/u })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }));
    const hour = await screen.findByRole('button', { name: '1 heure' });
    await waitFor(() => {
      expect(hour).toHaveProperty('disabled', false);
    });
    fireEvent.click(hour);
    expect(await screen.findByRole('heading', { name: /^En pause jusqu’à 19\sh\s42$/u })).toBeTruthy();
    expect(written(writes, `${V1}/pause`)).toEqual([
      { until: '2026-12-24T08:00:00.000Z' },
      { until: null },
      { until: '2026-12-23T18:42:00.000Z' },
    ]);
  });

  it('forgets a pause that is over', async () => {
    serve({ choices: { pausedUntil: '2026-12-23T17:00:00.000Z' } });
    await show();
    expect(await screen.findByRole('heading', { name: 'Faire une pause' })).toBeTruthy();
  });

  it('keeps which of her sales ring, and the amount only with the first of the day', async () => {
    const writes = serve();
    await show();
    expect(await screen.findByRole('radio', { name: /^La première du jour/u, checked: true })).toBeTruthy();
    const amount = screen.getByLabelText('Une grosse vente, dès, en euros');
    fireEvent.change(amount, { target: { value: 'beaucoup' } });
    fireEvent.blur(amount);
    expect(screen.getByRole('alert').textContent).toBe('Écris un montant, comme 40 ou 40,50.');
    fireEvent.change(amount, { target: { value: '12,50' } });
    fireEvent.blur(amount);
    await waitFor(() => {
      expect(written(writes, `${V1}/choices`)).toEqual([
        { sales: 'first', bigSaleMinor: 1250, discreet: false, camReminderMinutes: null },
      ]);
    });
    fireEvent.click(screen.getByRole('radio', { name: /^Aucune/u }));
    await waitFor(() => {
      expect(screen.queryByLabelText('Une grosse vente, dès, en euros')).toBeNull();
    });
    await waitFor(() => {
      expect(written(writes, `${V1}/choices`).at(-1)).toEqual({
        sales: 'none',
        bigSaleMinor: 1250,
        discreet: false,
        camReminderMinutes: null,
      });
    });
  });

  it('hides amounts from the locked screen with one switch, and puts it back when it is refused', async () => {
    const writes = serve({ refused: `${V1}/choices` });
    await show();
    const discreet = await screen.findByRole('switch', { name: 'Notifications discrètes' });
    fireEvent.click(discreet);
    expect((await screen.findAllByRole('alert'))[0]?.textContent).toBe(
      'Pas enregistré. Réessaie dans un instant.',
    );
    expect(screen.getByRole('switch', { name: 'Notifications discrètes' })).toHaveProperty('checked', false);
    expect(written(writes, `${V1}/choices`)).toEqual([
      { sales: 'first', bigSaleMinor: null, discreet: true, camReminderMinutes: null },
    ]);
  });

  it('turns her morning off, which stays in Aujourd’hui', async () => {
    const writes = serve();
    await show();
    fireEvent.click(await screen.findByRole('switch', { name: 'Ton matin' }));
    expect(await screen.findByText('Éteint, tu retrouves tout dans Aujourd’hui')).toBeTruthy();
    await waitFor(() => {
      expect(written(writes, MORNING)).toEqual([{ enabled: false, hour: 9 }]);
    });
  });

  it('changes the hour of her moment, turns it off, and gives it back', async () => {
    const writes = serve();
    await show();
    fireEvent.click(await screen.findByRole('combobox', { name: /^Heure de ton moment/u }));
    fireEvent.click(await screen.findByRole('option', { name: /^20\sh$/u }));
    const turn = await screen.findByRole('switch', { name: 'Ton moment' });
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: /^Heure de ton moment/u }).textContent).toMatch(/20\sh/u);
    });
    fireEvent.click(turn);
    await waitFor(() => {
      expect(screen.queryByRole('combobox', { name: /^Heure de ton moment/u })).toBeNull();
    });
    fireEvent.click(screen.getByRole('switch', { name: 'Ton moment' }));
    await waitFor(() => {
      expect(written(writes, `${HERS}/moments`)).toEqual([
        { moments: [1200] },
        { moments: [] },
        { moments: [1200] },
      ]);
    });
  });

  it('leaves several moments to the page where she chose them', async () => {
    const writes = serve({ moments: [540, 840, 1080] });
    await show();
    const link = await screen.findByRole('link', { name: /^9\sh, 14\sh et 18\sh$/u });
    expect(link.getAttribute('href')).toBe('/aujourdhui/ce-que-ton-equipe-sait');
    expect(screen.getByRole('heading', { name: 'Tes moments' })).toBeTruthy();
    expect(screen.getByText('Tout ce qu’on te demande, à ces heures-là')).toBeTruthy();
    // Off, then on again: her three hours come back, not the first one offered.
    fireEvent.click(screen.getByRole('switch', { name: 'Ton moment' }));
    expect(await screen.findByRole('heading', { name: 'Tes deux moments' })).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Ton moment' }));
    await screen.findByRole('heading', { name: 'Tes moments' });
    expect(written(writes, `${HERS}/moments`)).toEqual([{ moments: [] }, { moments: [540, 840, 1080] }]);
  });

  it('turns off what rings at once, her reminder with it, and leaves her other sorts as they are', async () => {
    const writes = serve();
    await show();
    fireEvent.click(await screen.findByRole('switch', { name: 'Tout de suite' }));
    await waitFor(() => {
      expect(written(writes, `${V1}/kinds`)).toEqual([
        { agency_request: false, week_to_validate: true, earnings: true, lives: true },
      ]);
    });
    await waitFor(() => {
      expect(screen.queryByText('Ton rappel avant un rendez-vous')).toBeNull();
    });
  });

  it('chooses how long before an appointment her phone rings, or leaves it to her team', async () => {
    const writes = serve();
    await show();
    expect(await screen.findByText('Réglé par ton équipe')).toBeTruthy();
    fireEvent.click(screen.getByRole('combobox', { name: /^Combien de temps avant/u }));
    fireEvent.click(await screen.findByRole('option', { name: /^30\smin$/u }));
    await waitFor(() => {
      expect(written(writes, `${V1}/choices`)).toMatchObject([{ camReminderMinutes: 30 }]);
    });
    expect(await screen.findByText('Le temps de te préparer, même la nuit')).toBeTruthy();
  });

  it('saves her silence at each choice, and never offers an empty one', async () => {
    const writes = serve();
    await show();
    fireEvent.click(await screen.findByRole('combobox', { name: /^Début du silence/u }));
    expect(screen.queryByRole('option', { name: /^8\sh$/u })).toBeNull();
    fireEvent.click(await screen.findByRole('option', { name: /^23\sh$/u }));
    await waitFor(() => {
      expect(written(writes, `${V1}/preferences`)).toEqual([
        { quietHours: { startMinute: 1380, endMinute: 480 }, dailyCap: 6 },
      ]);
    });
    fireEvent.click(screen.getByRole('switch', { name: 'Silence' }));
    expect(await screen.findByText('Tout sonne à toute heure')).toBeTruthy();
    expect(screen.queryByText(/shift/u)).toBeNull();
  });
});
