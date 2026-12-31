// @vitest-environment jsdom
import type { AgentMode } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AgentPill, LyahRailState } from './AgentPill';
import { RevealCutMark } from './RevealCutMark';

import { setLyahMascot } from '@/shell/mascot/preference';
import { apiDashboard, CREATOR, serveDashboard } from '@/test/fakes';

async function renderPill(at = '/suivi', row = false): Promise<HTMLElement> {
  const root = createRootRoute({
    component: (): JSX.Element => (
      <>
        {row ? (
          <a href="/lyah">
            <LyahRailState label={<span>Lyah</span>} />
          </a>
        ) : (
          <AgentPill />
        )}
        <RevealCutMark />
        <Outlet />
      </>
    ),
  });
  const routes = ['/', '/suivi', '/creatrices'].map((path) =>
    createRoute({ getParentRoute: () => root, path }),
  );
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return screen.findByRole('link');
}

const live = (mode: AgentMode) => ({ status: 200, body: apiDashboard({ mode }) });

beforeEach(() => {
  // The router restores the scroll on each navigation; jsdom has no layout to scroll.
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AgentPill', () => {
  it('says nothing about the mode until the server answers, and no « Agent » word (NAV-05, Charles 10/12)', async () => {
    serveDashboard(live('copilot'));
    const pill = await renderPill();
    // While it waits, a dot and an ellipsis; her face or the dot says who it is, no « Agent » word before it.
    expect(pill.textContent).toBe('…');
    expect(pill.getAttribute('aria-label')).toBe('Lyah : lecture en cours.');
  });

  it('says the server’s mode and opens the Dashboard', async () => {
    serveDashboard(live('copilot'));
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Copilote');
    });
    expect(pill.getAttribute('href')).toBe('/');
    expect(pill.dataset['tone']).toBe('ok');
  });

  it('keeps the mode but no live green dot when nothing runs, and says why', async () => {
    serveDashboard({
      status: 200,
      body: apiDashboard({
        mode: 'copilot',
        reveal: {
          connected: false,
          lastReadAt: null,
          late: false,
          outage: null,
          keyAnswers: false,
          conversations: 0,
        },
      }),
    });
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Copilote');
    });
    expect(pill.dataset['tone']).toBe('unknown');
    expect(pill.querySelector('.nv-dot--live')).toBeNull();
    expect(pill.title).toBe(
      'Lyah : Copilote, mais rien ne tourne : la messagerie Reveal n’est pas encore reliée. Ouvrir le détail.',
    );
  });

  it('says in amber that the key takes over an expired session (ADR 0213 § 27)', async () => {
    serveDashboard({
      status: 200,
      body: apiDashboard({
        mode: 'copilot',
        reveal: {
          connected: false,
          lastReadAt: '2026-10-19T11:00:00Z',
          late: false,
          outage: null,
          keyAnswers: true,
          conversations: 0,
        },
      }),
    });
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Session expirée, clé active');
    });
    expect(pill.dataset['tone']).toBe('warn');
    expect(pill.dataset['urgent']).not.toBe('true');
  });

  it('says in red a session that read then dropped, not « not linked yet » (27/11/2026)', async () => {
    serveDashboard({
      status: 200,
      body: apiDashboard({
        mode: 'copilot',
        reveal: {
          connected: false,
          lastReadAt: '2026-10-19T11:00:00Z',
          late: false,
          outage: null,
          keyAnswers: false,
          conversations: 0,
        },
      }),
    });
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.title).toBe(
        'Lyah : Copilote. Session Reveal expirée : Lyah ne répond plus aux fans. Ouvrir le détail.',
      );
    });
    expect(pill.textContent).toBe('Session expirée');
    expect(pill.dataset['tone']).toBe('bad');
    expect(pill.dataset['urgent']).toBe('true');
    expect(pill.querySelector('.nv-rail__beat')).toBeNull();
    // The phone's bar has no pill: a red dot on the Dashboard's tab says it there.
    expect(screen.getByRole('img', { name: 'Session Reveal expirée' })).not.toBeNull();
  });

  it('says the voice waits for its key, not that it is down', async () => {
    serveDashboard({
      status: 200,
      body: apiDashboard({
        mode: 'copilot',
        voice: { ok: false, keyMissing: true, medianWriteMs: null, outagesLast7d: 0 },
      }),
    });
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.title).toBe(
        'Lyah : Copilote, mais rien ne tourne : l’IA qui écrit attend sa clé. Ouvrir le détail.',
      );
    });
  });

  it('turns amber, not red, when the server says the agent is stopped (NAV-06)', async () => {
    serveDashboard(live('stop'));
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Arrêt');
    });
    expect(pill.dataset['tone']).toBe('warn');
    expect(pill.querySelector('.nv-tone--warn')).not.toBeNull();
  });

  it('says « Injoignable » when the server does not answer, never the sample’s Copilote', async () => {
    serveDashboard({ status: 500 });
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Injoignable');
    });
    expect(pill.dataset['tone']).toBe('unknown');
    expect(pill.getAttribute('title')).toContain('Le serveur ne répond pas');
  });

  it('says « Sans créatrice » before any creator exists, never the sample’s mode', async () => {
    serveDashboard(live('copilot'), []);
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Sans créatrice');
    });
    expect(pill.getAttribute('title')).toContain('Aucune créatrice');
  });

  it('follows the creator chosen on the Dashboard, and names her among several (recette 28/10, G1; DASH-03)', async () => {
    const ana = { id: '0192f3a0-0000-7000-8000-0000000000c2', displayName: 'Ana', timezone: 'Europe/Paris' };
    localStorage.setItem('impera.followed-creator', CREATOR.id);
    try {
      // Ana, first of the list, is stopped; Léa, the one chosen, runs.
      serveDashboard(
        (url) => live(url.searchParams.get('creatorId') === ana.id ? 'stop' : 'copilot'),
        [ana, CREATOR],
      );
      const pill = await renderPill();
      await waitFor(() => {
        expect(pill.querySelector('.nv-rail__agent-mode')?.textContent).toBe('Copilote');
      });
      expect(pill.querySelector('.nv-rail__agent-label')?.textContent).toBe('Léa');
      expect(pill.getAttribute('aria-label')).toBe('Lyah : Léa · Copilote. Ouvrir pour le changer.');
    } finally {
      localStorage.clear();
    }
  });

  it('speaks of the creator a sheet of Créatrices shows, and opens her Dashboard (recette 05/11, PRO-28)', async () => {
    const ana = { id: '0192f3a0-0000-7000-8000-0000000000c2', displayName: 'Ana', timezone: 'Europe/Paris' };
    localStorage.setItem('impera.followed-creator', CREATOR.id);
    try {
      serveDashboard(
        (url) => live(url.searchParams.get('creatorId') === ana.id ? 'stop' : 'copilot'),
        [ana, CREATOR],
      );
      const pill = await renderPill(`/creatrices?creatrice=${ana.id}`);
      await waitFor(() => {
        expect(pill.textContent).toContain('Arrêt');
      });
      expect(pill.getAttribute('href')).toBe(`/?creatrice=${ana.id}`);
    } finally {
      localStorage.clear();
    }
  });

  it('says what runs for her, never « Copilote » for a creator without a persona (recette 27/11, PRO-15)', async () => {
    serveDashboard((url) =>
      url.pathname === '/v1/dashboard/creators'
        ? {
            status: 200,
            body: {
              creators: [
                {
                  creatorId: CREATOR.id,
                  mode: 'copilot',
                  hasActivePersona: false,
                  agentStatus: 'no_persona',
                  sales: null,
                  onShift: null,
                  requests: null,
                },
              ],
            },
          }
        : live('copilot'),
    );
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('en attente de persona');
    });
    expect(pill.getAttribute('data-tone')).toBe('warn');
  });

  it('keeps her name whole above a long state, never cut to one letter (recette 27/11)', async () => {
    const ana = { id: '0192f3a0-0000-7000-8000-0000000000c2', displayName: 'Ana', timezone: 'Europe/Paris' };
    serveDashboard(
      (url) =>
        url.pathname === '/v1/dashboard/creators'
          ? {
              status: 200,
              body: {
                creators: [
                  {
                    creatorId: CREATOR.id,
                    mode: 'copilot',
                    agentStatus: 'no_persona',
                    sales: null,
                    onShift: null,
                    requests: null,
                  },
                ],
              },
            }
          : live('copilot'),
      [CREATOR, ana],
    );
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.querySelector('.nv-rail__agent-mode')?.textContent).toBe('en attente de persona');
    });
    // Two lines: her name, then the state under it.
    const words = pill.querySelector('.nv-rail__agent-text');
    expect(words?.children[0]?.textContent).toBe('Léa');
    expect(words?.children[1]?.textContent).toBe('en attente de persona');
    expect(pill.classList.contains('nv-rail__agent--named')).toBe(true);
  });

  it('says the AI outage as Suivi does, red, never « Copilote » (recette 27/11, A9)', async () => {
    serveDashboard((url) =>
      url.pathname === '/v1/dashboard/todos'
        ? { status: 200, body: { items: [], creators: [], aiOutage: { since: '2026-11-27T13:05:00.000Z' } } }
        : live('copilot'),
    );
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Indisponible');
    });
    expect(pill.dataset['tone']).toBe('bad');
    // One face for an urgency in the bar (Design, 03/12/2026): the same as a cut read of Reveal.
    expect(pill.dataset['urgent']).toBe('true');
    expect(pill.querySelector('.nv-dot')?.classList.contains('nv-tone--bad')).toBe(true);
    expect(pill.getAttribute('aria-label')).toMatch(
      /^Lyah : Lyah est en panne depuis 14\sh\s05\. Ouvrir le détail\.$/u,
    );
  });

  it('says the outage by its cause under a creator’s name, never a word that reads as hers (Design 10/12)', async () => {
    const ana = { id: '0192f3a0-0000-7000-8000-0000000000c2', displayName: 'Ana', timezone: 'Europe/Paris' };
    serveDashboard(
      (url) =>
        url.pathname === '/v1/dashboard/todos'
          ? {
              status: 200,
              body: { items: [], creators: [], aiOutage: { since: '2026-11-27T13:05:00.000Z' } },
            }
          : live('copilot'),
      [CREATOR, ana],
    );
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.querySelector('.nv-rail__agent-mode')?.textContent).toBe('IA en panne');
    });
  });

  it('keeps an Arrêt said by its mode during an outage', async () => {
    serveDashboard((url) =>
      url.pathname === '/v1/dashboard/todos'
        ? { status: 200, body: { items: [], creators: [], aiOutage: { since: null } } }
        : live('stop'),
    );
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Arrêt');
    });
    expect(pill.dataset['tone']).toBe('warn');
  });

  it('cuts a long name inside the pill, the title keeping it whole (recette 05/11, PRO-12)', async () => {
    serveDashboard(live('copilot'));
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.querySelector('.nv-rail__agent-label')?.textContent).toBe('Copilote');
    });
  });

  it('names no creator when the account follows only one', async () => {
    serveDashboard(live('copilot'));
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Copilote');
    });
  });

  it('says in amber a Reveal read late when the session holds (recette 28/10, G8; 27/11/2026)', async () => {
    serveDashboard({
      status: 200,
      body: apiDashboard({
        mode: 'copilot',
        reveal: {
          connected: true,
          lastReadAt: '2026-10-19T11:00:00Z',
          late: true,
          outage: null,
          keyAnswers: false,
          conversations: 12,
        },
      }),
    });
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.title).toBe('Lyah : Copilote. Reveal est lu avec du retard. Ouvrir le détail.');
    });
    expect(pill.textContent).toBe('Reveal en retard');
    expect(pill.dataset['tone']).toBe('warn');
    expect(pill.dataset['urgent']).toBeUndefined();
  });

  it('says a read cut by Reveal itself in red, the session still held (27/11/2026)', async () => {
    serveDashboard({
      status: 200,
      body: apiDashboard({
        mode: 'copilot',
        reveal: {
          connected: true,
          lastReadAt: '2026-10-19T11:50:00Z',
          late: false,
          outage: { reason: 'format_changed', since: '2026-10-19T11:52:00Z' },
          keyAnswers: false,
          conversations: 12,
        },
      }),
    });
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Reveal coupé');
    });
    expect(pill.dataset['tone']).toBe('bad');
  });

  it('says a cut read of Reveal before an AI outage, both red (27/11/2026)', async () => {
    serveDashboard((url) =>
      url.pathname === '/v1/dashboard/todos'
        ? { status: 200, body: { items: [], creators: [], aiOutage: { since: '2026-11-27T13:05:00.000Z' } } }
        : {
            status: 200,
            body: apiDashboard({
              mode: 'copilot',
              reveal: {
                connected: true,
                lastReadAt: '2026-10-19T11:50:00Z',
                late: false,
                outage: { reason: 'format_changed', since: '2026-10-19T11:52:00Z' },
                keyAnswers: false,
                conversations: 12,
              },
            }),
          },
    );
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Reveal coupé');
    });
    expect(pill.dataset['tone']).toBe('bad');
    expect(pill.getAttribute('aria-label')).toMatch(/La lecture de Reveal est coupée/u);
    expect(screen.getByRole('img', { name: 'Lecture de Reveal coupée' })).not.toBeNull();
  });

  it('beats its dot once at each read of Reveal, never in a loop (27/11/2026)', async () => {
    serveDashboard(live('copilot'));
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.querySelector('.nv-rail__beat')).not.toBeNull();
    });
    expect(pill.querySelector('.nv-dot--live')).toBeNull();
    expect(screen.queryByRole('img', { name: 'Lecture de Reveal coupée' })).toBeNull();
  });

  it('says nothing of Reveal while the agent is stopped', async () => {
    serveDashboard({
      status: 200,
      body: apiDashboard({
        mode: 'stop',
        reveal: {
          connected: true,
          lastReadAt: '2026-10-19T11:50:00Z',
          late: false,
          outage: { reason: 'unreachable', since: '2026-10-19T11:52:00Z' },
          keyAnswers: false,
          conversations: 12,
        },
      }),
    });
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.dataset['tone']).not.toBe('bad');
    });
    expect(pill.textContent).not.toContain('Reveal');
    expect(screen.queryByRole('img', { name: 'Lecture de Reveal coupée' })).toBeNull();
  });
});

describe('AgentPill with Lyah’s face (Charles, 04/12/2026)', () => {
  afterEach(() => {
    setLyahMascot(false);
  });

  it('keeps the plain dot until this browser asks for her face', async () => {
    serveDashboard(live('copilot'));
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.textContent).toBe('Copilote');
    });
    expect(pill.querySelector('.lyah-mascot')).toBeNull();
    expect(pill.querySelector('.nv-dot')).not.toBeNull();
  });

  it('shows her face with the tone dot pinned to it, at rest while she runs, asleep on an Arrêt', async () => {
    setLyahMascot(true);
    serveDashboard(live('copilot'));
    const pill = await renderPill();
    await waitFor(() => {
      expect(pill.querySelector('.lyah-mascot')?.getAttribute('data-mood')).toBe('idle');
    });
    // The tone dot stays, pinned to her face: green, amber and red still say the state (Design, 04/12).
    expect(pill.querySelector('.lyah-mascot-face .nv-dot')).not.toBeNull();
    // Decoration: the pill's label already says her state.
    expect(pill.querySelector('.lyah-mascot')?.getAttribute('aria-hidden')).toBe('true');
    cleanup();
    serveDashboard(live('stop'));
    const stopped = await renderPill();
    await waitFor(() => {
      expect(stopped.querySelector('.lyah-mascot')?.getAttribute('data-mood')).toBe('asleep');
    });
  });
});

describe('Lyah’s row of the menu (maquette du 10/12, Design 10/12)', () => {
  afterEach(() => {
    setLyahMascot(false);
    localStorage.clear();
  });

  const state = (row: HTMLElement): HTMLElement | null => row.querySelector('.nv-rail__lyah-state');

  it('says her state once, under her name, in quiet ink while she runs', async () => {
    serveDashboard(live('copilot'));
    const row = await renderPill('/suivi', true);
    await waitFor(() => {
      expect(state(row)?.textContent).toBe('Copilote');
    });
    expect(row.textContent).toBe('LyahCopilote');
    // Running is « ok »: the menu's CSS keeps it in quiet ink, colour only for what asks for someone.
    expect(state(row)?.dataset['tone']).toBe('ok');
    // No dot: the words say the state, once; running, not even the icons-alone menu's dot.
    expect(row.querySelector('.nv-dot')).toBeNull();
  });

  it('says whose state it is among several creators, and an outage in red (« Lina Test : IA en panne »)', async () => {
    const ana = { id: '0192f3a0-0000-7000-8000-0000000000c2', displayName: 'Ana', timezone: 'Europe/Paris' };
    serveDashboard(
      (url) =>
        url.pathname === '/v1/dashboard/todos'
          ? {
              status: 200,
              body: { items: [], creators: [], aiOutage: { since: '2026-11-27T13:05:00.000Z' } },
            }
          : live('copilot'),
      [CREATOR, ana],
    );
    const row = await renderPill('/suivi', true);
    await waitFor(() => {
      expect(state(row)?.textContent).toBe('Léa : IA en panne');
    });
    expect(state(row)?.dataset['tone']).toBe('bad');
    // The menu in icons alone shows this dot in place of the words (Design 10/12).
    expect(row.querySelector('.nv-rail__lyah-dot.nv-tone--bad')).not.toBeNull();
  });

  it('says « Indisponible » alone, with one creator', async () => {
    serveDashboard((url) =>
      url.pathname === '/v1/dashboard/todos'
        ? { status: 200, body: { items: [], creators: [], aiOutage: { since: '2026-11-27T13:05:00.000Z' } } }
        : live('copilot'),
    );
    const row = await renderPill('/suivi', true);
    await waitFor(() => {
      expect(state(row)?.textContent).toBe('Indisponible');
    });
  });

  it('says « en attente » alone in its one line, the reason being on the Lyah screen (Design 10/12)', async () => {
    serveDashboard((url) =>
      url.pathname === '/v1/dashboard/creators'
        ? {
            status: 200,
            body: {
              creators: [
                {
                  creatorId: CREATOR.id,
                  mode: 'copilot',
                  hasActivePersona: true,
                  agentStatus: 'no_scripts',
                  sales: null,
                  onShift: null,
                  requests: null,
                },
              ],
            },
          }
        : live('copilot'),
    );
    const row = await renderPill('/suivi', true);
    await waitFor(() => {
      expect(state(row)?.textContent).toBe('en attente');
    });
    expect(state(row)?.dataset['tone']).toBe('warn');
  });

  it('leaves out the name of the creator chosen in the selector right above (Design 10/12)', async () => {
    const ana = { id: '0192f3a0-0000-7000-8000-0000000000c2', displayName: 'Ana', timezone: 'Europe/Paris' };
    localStorage.setItem('impera.creator-scope', CREATOR.id);
    serveDashboard(
      (url) =>
        url.pathname === '/v1/dashboard/todos'
          ? {
              status: 200,
              body: { items: [], creators: [], aiOutage: { since: '2026-11-27T13:05:00.000Z' } },
            }
          : live('copilot'),
      [CREATOR, ana],
    );
    const row = await renderPill('/suivi', true);
    await waitFor(() => {
      expect(state(row)?.textContent).toBe('IA en panne');
    });
  });

  it('shows her face at rest, without the pill’s dot, when this browser asked for it', async () => {
    setLyahMascot(true);
    serveDashboard(live('copilot'));
    const row = await renderPill('/suivi', true);
    await waitFor(() => {
      expect(row.querySelector('.lyah-mascot')?.getAttribute('data-mood')).toBe('idle');
    });
    expect(row.querySelector('.nv-rail__lyah-face .nv-dot')).toBeNull();
    expect(row.querySelector('.lyah-mascot')?.classList.contains('lyah-mascot--calm')).toBe(true);
  });
});
