// @vitest-environment jsdom
import { AgencyRedirectLinkSchema, REAUTHENTICATION_ERROR_CODE } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { LinksSection } from './LinksSection';

import { choose } from '@/test/select';

// The one router link of the section (to Réglages) as a plain anchor: the section is rendered without a router.
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, className, children }: { to: string; className?: string; children: ReactNode }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

/* An invented creator and invented links: no real person, no real address. */
const CREATOR = '0192f3a0-0000-7000-8000-0000000000c1';
const STORY = {
  id: '0192f3a0-0000-7000-8000-0000000000e1',
  name: 'Story du jour',
  url: 'https://liens.example.test/nora/story',
  destination: '',
  placement: 'story_daily',
  usageNote: 'À coller dans ta story du jour',
  enabled: true,
  attached: false,
};
const OLD = {
  id: '0192f3a0-0000-7000-8000-0000000000e2',
  name: 'Ancien lien',
  url: 'https://liens.example.test/nora/ancien',
  destination: 'mon Reveal',
  placement: null,
  usageNote: '',
  enabled: true,
  attached: false,
};

const NOW = new Date('2026-11-26T15:20:00Z');
const hour = (linkId: string, hoursAgo: number, clicks: number, robots = 0) => ({
  linkId,
  hour: new Date(Date.parse('2026-11-26T15:00:00Z') - hoursAgo * 3_600_000).toISOString(),
  pageviews: clicks * 2,
  clicks,
  robots,
  closed: hoursAgo > 0,
});

interface Write {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

function serve(
  links: unknown[],
  answer: (write: Write) => Response = () => new Response('{}'),
  hours: unknown[] = [],
): Write[] {
  const writes: Write[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const path = new URL(input, 'http://localhost').pathname;
      if (init?.method === undefined || init.method === 'GET')
        return Promise.resolve(new Response(JSON.stringify(path.endsWith('/hours') ? { hours } : { links })));
      const body: unknown = JSON.parse(typeof init.body === 'string' ? init.body : 'null');
      const write = { method: init.method, path, body };
      writes.push(write);
      return Promise.resolve(answer(write));
    }),
  );
  return writes;
}

function renderSection(canEdit = true): void {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LinksSection creatorId={CREATOR} creatorName="Nora" canEdit={canEdit} now={NOW} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Créatrices › Liens (INS-03, ADR 0121 § 1)', () => {
  it('lists her links, says « à renseigner » for one without a place, and offers no way to remove one', async () => {
    serve([STORY, OLD]);
    renderSection();
    const list = await screen.findByRole('list', { name: 'Liens de redirection' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    // Neither is counted yet: by name. The place is not said twice when the link already bears its name.
    expect(rows.map((row) => row.querySelector('.lk-row__words')?.textContent)).toEqual([
      'Ancien lienEndroit à renseigner',
      'Story du jour',
    ]);
    expect(screen.queryByRole('button', { name: /Retirer|Supprimer/u })).toBeNull();
  });

  it('answers with the clicks of the day against the day before, then ranks her links by them', async () => {
    const canal = { ...STORY, id: OLD.id, name: 'Canal', placement: 'telegram_channel', attached: true };
    serve([{ ...STORY, attached: true }, canal], undefined, [
      hour(STORY.id, 30, 4),
      hour(STORY.id, 2, 3, 1),
      hour(canal.id, 1, 5),
    ]);
    renderSection();
    expect(await screen.findByText(/sur la veille/u)).toBeDefined();
    expect(screen.getByText('+100 %')).toBeDefined();
    expect(screen.getByRole('group', { name: /^Clics heure par heure sur 24 h/u })).toBeDefined();
    const rows = within(screen.getByRole('list', { name: 'Liens de redirection' })).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'CanalCanal Telegram5 clics',
      'Story du jour3 clics',
    ]);
  });

  it('shows no clicks while none of her links is counted', async () => {
    serve([STORY]);
    renderSection();
    await screen.findByRole('list', { name: 'Liens de redirection' });
    expect(screen.queryByText('Clics sur 24 h')).toBeNull();
  });

  it('switches a link off from its own dialog, with the rest of it unchanged', async () => {
    const writes = serve([STORY], () => new Response(JSON.stringify({ ...STORY, enabled: false })));
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: /^Ouvrir .*Story du jour/u }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Allumé' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    const { id, ...rest } = AgencyRedirectLinkSchema.omit({ attached: true }).parse(STORY);
    expect(writes[0]).toEqual({
      method: 'PUT',
      path: `/v1/creators/${CREATOR}/redirect-links/${id}`,
      body: { ...rest, enabled: false },
    });
  });

  it('adds a link from the dialog, trimmed, once its lines pass', async () => {
    const writes = serve(
      [],
      (write) =>
        new Response(
          JSON.stringify({
            ...z.record(z.string(), z.unknown()).parse(write.body),
            id: STORY.id,
            attached: false,
          }),
        ),
    );
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: /Ajouter un lien/u }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Nom'), { target: { value: ' Story du jour ' } });
    fireEvent.change(within(dialog).getByLabelText('Adresse'), {
      target: { value: 'http://liens.example.test/nora' },
    });
    fireEvent.change(within(dialog).getByLabelText('Phrase d’usage'), {
      target: { value: 'Va sur liens.example.test/nora' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(
      within(dialog).getByText('Une adresse complète qui commence par https://, sans espace.'),
    ).toBeDefined();
    expect(
      within(dialog).getByText('Dis-le en mots, sans adresse : elle copie le lien avec le bouton.'),
    ).toBeDefined();
    expect(writes).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText('Adresse'), {
      target: { value: ' https://liens.example.test/nora ' },
    });
    fireEvent.change(within(dialog).getByLabelText('Phrase d’usage'), {
      target: { value: 'À coller dans ta story du jour' },
    });
    choose(within(dialog).getByRole('combobox', { name: 'Où il est posé' }), /Story du jour/u);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(writes[0]).toEqual({
      method: 'POST',
      path: `/v1/creators/${CREATOR}/redirect-links`,
      body: {
        name: 'Story du jour',
        url: 'https://liens.example.test/nora',
        destination: '',
        placement: 'story_daily',
        usageNote: 'À coller dans ta story du jour',
        enabled: true,
      },
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('shows the server’s refusal in the dialog and keeps it open', async () => {
    serve(
      [STORY],
      () =>
        new Response(
          JSON.stringify({
            error: { code: 'redirect_link_name_conflict', message: 'x', details: {}, requestId: 'r1' },
          }),
          { status: 409 },
        ),
    );
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: /^Ouvrir .*Story du jour/u }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(await within(dialog).findByText('Un autre lien porte déjà ce nom.')).toBeDefined();
  });

  it('lets a manager read her links, with nothing to press', async () => {
    serve([STORY, OLD]);
    renderSection(false);
    const list = await screen.findByRole('list', { name: 'Liens de redirection' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Seul le propriétaire ajoute ou modifie un lien.')).toBeDefined();
  });

  it('asks the password and the code outside the dialog’s own form when saving needs it (PRO1-01)', async () => {
    serve(
      [STORY],
      () =>
        new Response(
          JSON.stringify({
            error: { code: REAUTHENTICATION_ERROR_CODE, message: 'x', details: {}, requestId: 'r1' },
          }),
          { status: 403 },
        ),
    );
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: /^Ouvrir .*Story du jour/u }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await within(dialog).findByText('Pour changer un de ses liens, confirme ton mot de passe et ton code.');
    // A form inside a form is dropped by the browser: the prompt's own form must stand on its own.
    const promptForm = within(dialog).getByLabelText('Mot de passe').closest('form');
    expect(promptForm).not.toBeNull();
    expect(promptForm?.parentElement?.closest('form') ?? null).toBeNull();
  });
});

/* Invented links of an invented account: opaque references, an address that leads nowhere. */
const FOUND = [
  {
    ref: 'ref-1',
    name: 'Story à la une',
    url: 'https://liens.example.test/a',
    placement: 'story_highlight',
    knownAs: null,
  },
  {
    ref: 'ref-2',
    name: 'Lien d’une autre',
    url: 'https://liens.example.test/b',
    placement: null,
    knownAs: null,
  },
  { ref: 'ref-3', name: 'Story du jour', url: STORY.url, placement: 'story_daily', knownAs: STORY.id },
];

describe('« Détecter ses liens » (INS-02)', () => {
  const detectPath = `/v1/creators/${CREATOR}/redirect-links/detect`;

  it('lists what the service has that she does not, and adds one only through the dialog, prefilled', async () => {
    const writes = serve([STORY], (write) =>
      write.path === detectPath
        ? new Response(JSON.stringify({ proposals: FOUND }))
        : new Response(
            JSON.stringify({ ...z.record(z.string(), z.unknown()).parse(write.body), id: OLD.id }),
          ),
    );
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Détecter ses liens' }));
    const found = await screen.findByRole('list', { name: 'Liens trouvés dans le service' });
    expect(within(found).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('2 liens trouvés')).toBeDefined();
    expect(screen.getByText(/n’ajoute que ceux de Nora/u)).toBeDefined();
    expect(screen.getByText('1 autre est déjà dans ses liens.')).toBeDefined();
    // Reading wrote nothing: one call, the detection itself, with no body.
    expect(writes).toEqual([{ method: 'POST', path: detectPath, body: null }]);

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter le lien « Story à la une »' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText<HTMLInputElement>('Nom').value).toBe('Story à la une');
    expect(within(dialog).getByLabelText<HTMLInputElement>('Adresse').value).toBe(
      'https://liens.example.test/a',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(writes).toHaveLength(2);
    });
    // Saved as any new link, by the route that asks the owner: nothing of the service's reference goes with it.
    expect(writes[1]).toEqual({
      method: 'POST',
      path: `/v1/creators/${CREATOR}/redirect-links`,
      body: {
        name: 'Story à la une',
        url: 'https://liens.example.test/a',
        destination: '',
        placement: 'story_highlight',
        usageNote: '',
        enabled: true,
      },
    });
  });

  it('says so when the account has nothing she lacks', async () => {
    serve([STORY], () => new Response(JSON.stringify({ proposals: [FOUND[2]] })));
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Détecter ses liens' }));
    expect(await screen.findByText('Rien de nouveau')).toBeDefined();
    expect(screen.queryByRole('list', { name: 'Liens trouvés dans le service' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByText('Rien de nouveau')).toBeNull();
  });

  it('sends the owner to Réglages when no key is kept, in the server’s own words', async () => {
    serve(
      [STORY],
      () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'link_service_unprocessable',
              message: 'Aucune clé du service de liens n’est enregistrée. Colle-la dans Réglages.',
              details: { kind: 'not_connected' },
              requestId: 'r1',
            },
          }),
          { status: 422 },
        ),
    );
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Détecter ses liens' }));
    expect(await screen.findByText(/Aucune clé du service de liens/u)).toBeDefined();
    expect(screen.getByRole('link', { name: 'Ouvrir Réglages › Plateformes' }).getAttribute('href')).toBe(
      '/reglages/ventes',
    );
  });

  it('is not offered when this installation has no link service, and says so plainly if asked (PRO1-14)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        const path = new URL(input, 'http://localhost').pathname;
        if (path === '/v1/settings/link-service')
          return Promise.resolve(new Response(JSON.stringify({ state: 'off', connectedAt: null })));
        return Promise.resolve(new Response(JSON.stringify({ links: [STORY] })));
      }),
    );
    renderSection();
    expect(await screen.findByRole('button', { name: /Ajouter un lien/u })).toBeDefined();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Détecter ses liens' })).toBeNull();
    });
  });

  it('says plainly that the service is not installed when the server answers so (PRO1-14)', async () => {
    serve(
      [STORY],
      () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'link_service_unprocessable',
              message: 'x',
              details: { kind: 'off' },
              requestId: 'r1',
            },
          }),
          { status: 422 },
        ),
    );
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Détecter ses liens' }));
    expect(
      await screen.findByText('Le service de liens n’est pas encore installé : ajoute ses liens à la main.'),
    ).toBeDefined();
  });

  it('is not offered to a manager', async () => {
    serve([STORY]);
    renderSection(false);
    await screen.findByRole('list', { name: 'Liens de redirection' });
    expect(screen.queryByRole('button', { name: 'Détecter ses liens' })).toBeNull();
  });

  it('lets the owner have a link counted, and offers it to no manager', async () => {
    const writes = serve([STORY], () => new Response(JSON.stringify({ ...STORY, attached: true })));
    renderSection();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Compter les clics du lien « Story du jour »' }),
    );
    await waitFor(() => {
      expect(writes).toEqual([
        { method: 'POST', path: `/v1/creators/${CREATOR}/redirect-links/${STORY.id}/attach`, body: null },
      ]);
    });
    cleanup();
    serve([{ ...STORY, attached: true }, OLD]);
    renderSection(false);
    await screen.findByText('0 clic');
    expect(screen.queryByRole('button', { name: /^Compter/u })).toBeNull();
  });

  it('says why a link could not be linked, in the words of the screen', async () => {
    serve(
      [STORY],
      () =>
        new Response(
          JSON.stringify({
            error: { code: 'redirect_link_unmatched_conflict', message: 'x', details: {}, requestId: 'r2' },
          }),
          {
            status: 409,
          },
        ),
    );
    renderSection();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Compter les clics du lien « Story du jour »' }),
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Aucun lien du service de redirection n’a cette adresse.',
    );
  });
});
