// @vitest-environment jsdom
import {
  FAN_CARD_FIELDS,
  FanIdSchema,
  RetractFanCardOtherBodySchema,
  SetFanCardFieldBodySchema,
  UserIdSchema,
  type FanCardEntry,
  type FanCardOther,
  type FanCardValue,
  type FanCardView,
  type FanFlagsView,
  type FanPlatformNoteView,
} from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FanCard } from './FanCard';

/* An invented fan and creator (ADR 0010). */
const id = (n: number): string => `0199f2a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const creatorId = id(1);
const fanId = FanIdSchema.parse(id(2));

const value = (items: string[], patch: Partial<FanCardValue> = {}): FanCardValue => ({
  items,
  source: 'declared',
  observedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
  notedBy: null,
  notedByName: null,
  sourceMessageId: null,
  sourceQuote: null,
  ...patch,
});

function card(entries: Partial<Record<FanCardEntry['field'], Omit<FanCardEntry, 'field'>>>): FanCardView {
  return {
    fanId,
    fields: FAN_CARD_FIELDS.map((spec) => ({
      field: spec.field,
      current: null,
      toCheck: [],
      ...entries[spec.field],
    })),
    others: [],
  };
}

let view: FanCardView;
let flagsView: FanFlagsView;
let written: FanPlatformNoteView['canvas'];
let puts: { path: string; body: unknown }[];
/** A field whose value the server refuses. */
let refused: string | null;
let answer: { status: number; body: unknown } | null;

beforeEach(() => {
  flagsView = { fanId, flags: {}, mayConfirmDisputedAge: false };
  puts = [];
  written = [];
  answer = null;
  refused = null;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      if (init?.method === 'POST' && input.includes('/card/others/retract')) {
        const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
        puts.push({ path: input, body });
        if (answer !== null)
          return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status }));
        const { factId } = RetractFanCardOtherBodySchema.parse(body);
        view = { ...view, others: view.others.filter((other) => other.factId !== factId) };
      }
      if (init?.method === 'PUT') {
        const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
        puts.push({ path: input, body });
        const parsed = SetFanCardFieldBodySchema.parse(body);
        const field = input.split('/card/')[1]?.split('?')[0];
        if (field === refused)
          return Promise.resolve(
            new Response(
              JSON.stringify({
                error: { code: 'fan_card_value_unprocessable', message: 'x', requestId: 'r' },
              }),
              { status: 422 },
            ),
          );
        view = {
          ...view,
          fields: view.fields.map((entry) =>
            entry.field === field
              ? {
                  field: entry.field,
                  current: 'clear' in parsed ? null : value(parsed.items, { source: 'noted' }),
                  toCheck: [],
                }
              : entry,
          ),
        };
      }
      if (input.includes('/platform-note'))
        return Promise.resolve(new Response(JSON.stringify({ fanId, canvas: written, others: [] })));
      if (input.includes('/flags'))
        return Promise.resolve(new Response(JSON.stringify(flagsView), { status: 200 }));
      return Promise.resolve(new Response(JSON.stringify(view), { status: 200 }));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderCard(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })): void {
  render(
    <QueryClientProvider client={client}>
      <FanCard creatorId={creatorId} fanId={fanId} fanName="fan_17" bar={document.body} />
    </QueryClientProvider>,
  );
}

/** A line of his sheet by its label, once read. */
const line = async (label: string, name = 'Corriger'): Promise<HTMLElement> => {
  await screen.findByRole('button', { name });
  const row = screen.getByText(label, { selector: 'dt' }).closest<HTMLElement>('.nv-fan__row');
  if (row === null) throw new Error('No row');
  return row;
};
const click = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const fill = (label: string, text: string): void => {
  fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value: text } });
};
const labels = (): (string | null)[] => screen.queryAllByRole('term').map((term) => term.textContent);

describe('his sheet in « Messages » (Charles, 25/12)', () => {
  it('says who he is, then his lines in order, a guess as a guess; the sources wait in « Toute sa fiche »', async () => {
    view = card({
      first_name: { current: value(['Karim']), toCheck: [] },
      location: { current: value(['Metz']), toCheck: [] },
      hobbies: { current: value(['la moto', 'la pêche'], { source: 'inferred' }), toCheck: [] },
      job: { current: value(['cuisinier']), toCheck: [] },
      limits: { current: value(['les vocaux']), toCheck: [] },
      payday: {
        current: value(['début du mois'], { source: 'inferred', sourceQuote: 'je suis payé le 1er' }),
        toCheck: [],
      },
    });
    renderCard();
    expect(await screen.findByRole('heading', { name: 'Karim' })).toBeTruthy();
    expect(screen.getByText('Metz')).toBeTruthy();
    const hobbies = await line('Passions');
    expect(within(hobbies).getByText('Deviné')).toBeTruthy();
    expect(within(await line('Métier')).queryByText(/Dit par lui/u)).toBeNull();
    // His limits read: what to ask him comes last.
    await screen.findByText('sa situation et son âge');
    expect(labels()).toEqual(['Il ne veut pas', 'Métier', 'Passions', 'À lui demander']);

    click('Toute sa fiche');
    expect(within(await line('Métier')).getByText('Dit par lui, il y a 3 jours')).toBeTruthy();
    // A guess shows his words it rests on, as his words.
    expect(within(await line('A de l’argent')).getByText('je suis payé le 1er').tagName).toBe('Q');
    expect(within(await line('Pseudo')).getByText('fan_17')).toBeTruthy();
    click('Voir moins');
    expect(labels()).not.toContain('Pseudo');
  });

  it('says he is an adult when a human confirmed his age and the card gives none (IA-12)', async () => {
    view = card({});
    flagsView = { fanId, flags: { ageConfirmedAt: '2026-10-23T10:00:00.000Z' }, mayConfirmDisputedAge: true };
    renderCard();
    expect(await screen.findByText('Majeur')).toBeTruthy();
  });

  it('hides what is intimate while his age is in doubt, but not what he does not want, and leaves the word to the alert', async () => {
    view = card({
      first_name: { current: value(['Théo']), toCheck: [] },
      location: { current: value(['Nantes']), toCheck: [] },
      limits: { current: value(['les surnoms']), toCheck: [] },
      desires: { current: value(['les tenues rouges']), toCheck: [] },
    });
    flagsView = {
      fanId,
      flags: { ageDisputed: { since: '2026-12-24T10:00:00.000Z', by: 'human' } },
      mayConfirmDisputedAge: true,
    };
    renderCard();
    expect(await screen.findByText('Nantes')).toBeTruthy();
    expect(screen.queryByText(/contesté/u)).toBeNull();
    expect(labels()).toEqual(['Il ne veut pas']);
    click('Toute sa fiche');
    expect(await screen.findByText('Masqué tant que son âge n’est pas vérifié.')).toBeTruthy();
    expect(screen.queryByText(/tenues rouges/iu)).toBeNull();
    click('Corriger');
    click('Tout remplir');
    expect(screen.getByRole('textbox', { name: 'Il ne veut pas' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Fantasmes' })).toBeNull();
  });

  it('asks nothing of a fan to spare', async () => {
    view = card({});
    flagsView = { fanId, flags: { fragile: true }, mayConfirmDisputedAge: false };
    renderCard();
    await screen.findByRole('button', { name: 'Noter ce qu’il t’a dit' });
    await act(() => Promise.resolve());
    expect(screen.queryByText('À lui demander')).toBeNull();
  });

  it('says his last visit on the platform, and asks nothing of a fan blocked there', async () => {
    view = card({});
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FanCard
          creatorId={creatorId}
          fanId={fanId}
          fanName="fan_17"
          seen="Passé sur Reveal il y a 3 j"
          blocked
          bar={document.body}
        />
      </QueryClientProvider>,
    );
    await screen.findByRole('button', { name: 'Noter ce qu’il t’a dit' });
    await act(() => Promise.resolve());
    expect(screen.getByText('Passé sur Reveal il y a 3 j')).toBeTruthy();
    expect(screen.queryByText('À lui demander')).toBeNull();
  });

  it('notes what a fan nobody knows said: what to ask first, the rest behind one line', async () => {
    view = card({});
    renderCard();
    expect(await screen.findByText('Prénom pas encore connu')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'fan_17' })).toBeTruthy();
    // Nothing more to read.
    expect(screen.queryByRole('button', { name: 'Toute sa fiche' })).toBeNull();
    click('Noter ce qu’il t’a dit');
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Prénom' }));
    fill('Prénom', ' Marc ');
    click('Tout remplir');
    fill('Tenues', 'lingerie noire, cosplay');
    click('Coquin');
    click('Enregistrer');
    expect(await screen.findByRole('heading', { name: 'Marc' })).toBeTruthy();
    // Only what changed, a field at a time.
    expect(puts).toEqual([
      { path: `/v1/fans/${fanId}/card/first_name?creatorId=${creatorId}`, body: { items: ['Marc'] } },
      {
        path: `/v1/fans/${fanId}/card/outfits?creatorId=${creatorId}`,
        body: { items: ['lingerie noire', 'cosplay'] },
      },
      { path: `/v1/fans/${fanId}/card/intensity?creatorId=${creatorId}`, body: { items: ['naughty'] } },
    ]);
  });

  it('says why a value is refused, keeps it in its field, and never writes twice what was written', async () => {
    view = card({ first_name: { current: value(['Marc']), toCheck: [] } });
    renderCard();
    await screen.findByRole('button', { name: 'Corriger' });
    click('Corriger');
    fill('Métier', 'cuisinier');
    fill('Ville', '12 rue des Lilas');
    refused = 'location';
    click('Enregistrer');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'La fiche ne garde ni adresse, ni numéro, ni e‑mail, ni compte ailleurs : rien n’a été écrit.',
    );
    expect(screen.getByRole('textbox', { name: 'Ville' })).toHaveProperty('value', '12 rue des Lilas');
    refused = null;
    fill('Ville', 'Metz');
    click('Enregistrer');
    expect(await screen.findByText('Metz')).toBeTruthy();
    expect(puts.map(({ body }) => body)).toEqual([
      { items: ['12 rue des Lilas'] },
      { items: ['cuisinier'] },
      { items: ['Metz'] },
    ]);
  });

  it('asks once more before taking away what he does not want', async () => {
    view = card({
      first_name: { current: value(['Marc']), toCheck: [] },
      limits: { current: value(['les vocaux', 'les appels']), toCheck: [] },
    });
    renderCard();
    await screen.findByRole('button', { name: 'Corriger' });
    click('Corriger');
    // The first thing of the form.
    const field = screen.getByRole('textbox', { name: 'Il ne veut pas' });
    expect(document.activeElement).toBe(field);
    fill('Il ne veut pas', '');
    click('Enregistrer');
    const ask = screen.getByRole('alertdialog');
    expect(puts).toEqual([]);
    fireEvent.click(within(ask).getByRole('button', { name: 'Le remettre' }));
    expect(field).toHaveProperty('value', 'les vocaux, les appels');
    fill('Il ne veut pas', '');
    fireEvent.keyDown(field, { key: 'Enter' });
    click('Oui, effacer');
    await screen.findByRole('button', { name: 'Corriger' });
    expect(puts.map(({ body }) => body)).toEqual([{ clear: true }]);
  });

  describe('what the AI read otherwise', () => {
    beforeEach(() => {
      view = card({
        first_name: { current: value(['Marc']), toCheck: [] },
        job: {
          current: value(['infirmier'], { source: 'noted' }),
          toCheck: [value(['aide-soignant'], { source: 'inferred' })],
        },
      });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('is said under its line, and undone it leaves no trace', async () => {
      renderCard();
      const job = await line('Métier');
      expect(within(job).getByText('Lyah a lu « Aide-soignant »')).toBeTruthy();
      vi.useFakeTimers();
      click(/^Remplacer/u);
      expect(within(job).getByText('Aide-soignant')).toBeTruthy();
      expect(within(job).getByText('Remplacé')).toBeTruthy();
      expect(document.activeElement).toBe(within(job).getByRole('button', { name: 'Annuler : Métier' }));
      click('Annuler : Métier');
      expect(within(job).getByText('Infirmier')).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(20_000);
      });
      expect(puts).toEqual([]);
    });

    it('is written once the way back has gone, or at once when the screen is left', async () => {
      renderCard();
      await line('Métier');
      vi.useFakeTimers();
      click('Garder Infirmier');
      expect(puts).toEqual([]);
      await act(() => vi.advanceTimersByTimeAsync(8_000));
      expect(puts.map(({ body }) => body)).toEqual([{ items: ['infirmier'] }]);
      cleanup();
      view = {
        ...view,
        fields: view.fields.map((entry) =>
          entry.field === 'job' ? { ...entry, toCheck: [value(['serveur'])] } : entry,
        ),
      };
      vi.useRealTimers();
      renderCard();
      await line('Métier');
      click(/^Remplacer/u);
      cleanup();
      expect(puts.at(-1)?.body).toEqual({ items: ['serveur'] });
    });
  });

  describe('what does not fit a field (trou béant 17)', () => {
    const note: FanCardOther = {
      factId: id(9),
      key: 'note_1',
      value: 'Ne jamais parler de sa femme',
      source: 'inferred',
      observedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      notedBy: null,
      notedByName: null,
    };
    const open = async (): Promise<HTMLElement> => {
      renderCard();
      fireEvent.click(await screen.findByRole('button', { name: 'Toute sa fiche' }));
      return screen.getByRole('listitem');
    };

    it('leaves a note of the team to « Notes »', async () => {
      view = {
        ...card({}),
        others: [{ ...note, source: 'noted', notedBy: UserIdSchema.parse(id(7)), notedByName: 'Léa' }],
      };
      renderCard();
      expect(await screen.findByRole('button', { name: 'Noter ce qu’il t’a dit' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Toute sa fiche' })).toBeNull();
    });

    it('« Retirer » takes a line off in two steps', async () => {
      view = { ...card({}), others: [note] };
      const row = await open();
      fireEvent.click(within(row).getByRole('button', { name: 'Retirer' }));
      // The first click only asks: « Garder » leaves it as it was.
      expect(puts).toEqual([]);
      fireEvent.click(within(row).getByRole('button', { name: 'Garder' }));
      fireEvent.click(within(row).getByRole('button', { name: 'Retirer' }));
      fireEvent.click(within(row).getByRole('button', { name: 'Oui, retirer' }));
      await waitFor(() => {
        expect(screen.queryByText('Ne jamais parler de sa femme')).toBeNull();
      });
      expect(puts).toEqual([
        {
          path: `/v1/fans/${fanId}/card/others/retract?creatorId=${creatorId}`,
          body: { factId: note.factId },
        },
      ]);
    });

    it('says why a line was not retracted, and keeps it', async () => {
      view = { ...card({}), others: [note] };
      answer = {
        status: 404,
        body: { error: { code: 'fan_card_other_not_found', message: 'x', details: {}, requestId: 'r' } },
      };
      const row = await open();
      expect(within(row).queryByText(/Noté par/u)).toBeNull();
      fireEvent.click(within(row).getByRole('button', { name: 'Retirer' }));
      fireEvent.click(within(row).getByRole('button', { name: 'Oui, retirer' }));
      expect((await within(row).findByRole('alert')).textContent).toBe(
        'Cette ligne n’est déjà plus sur sa fiche.',
      );
      expect(within(row).getByText('Ne jamais parler de sa femme')).toBeTruthy();
    });
  });

  it('fills what is empty from the note written on the platform, and settles a gap for good', async () => {
    view = card({
      first_name: { current: value(['Marc']), toCheck: [] },
      job: { current: value(['cuisinier']), toCheck: [] },
      hobbies: { current: value(['la moto']), toCheck: [] },
    });
    written = [
      { slot: 'job', value: 'serveur' },
      { slot: 'hobbies', value: 'la pêche' },
      { slot: 'situation', value: 'marié' },
    ];
    renderCard();
    expect((await line('Situation')).textContent).toContain('Marié');
    const job = await line('Métier');
    expect(job.textContent).toContain('Cuisinier');
    // One line until it is opened, and one open at a time.
    expect(screen.queryByRole('button', { name: /^Garder/u })).toBeNull();
    click(/^Reveal.*La pêche/u);
    expect(screen.getByRole('button', { name: /^Ignorer/u })).toBeTruthy();
    click(/^Reveal.*Serveur/u);
    expect(screen.queryByRole('button', { name: /^Ignorer/u })).toBeNull();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    click('Garder Cuisinier');
    vi.advanceTimersByTime(8_000);
    vi.useRealTimers();
    // The server still sends the line until its next read: settled here at once.
    await waitFor(() => {
      expect(puts).toEqual([
        { path: `/v1/fans/${fanId}/card/job?creatorId=${creatorId}`, body: { items: ['cuisinier'] } },
      ]);
    });
    await waitFor(async () => {
      expect((await line('Métier')).textContent).toBe('MétierCuisinier');
    });
    expect((await line('Situation')).textContent).toContain('Marié');
  });
});
