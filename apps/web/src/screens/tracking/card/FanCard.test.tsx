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
let puts: { path: string; body: unknown }[];
let answer: { status: number; body: unknown } | null;

beforeEach(() => {
  flagsView = { fanId, flags: {}, mayConfirmDisputedAge: false };
  puts = [];
  answer = null;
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
        if (answer !== null)
          return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status }));
        const parsed = SetFanCardFieldBodySchema.parse(body);
        const field = input.split('/card/')[1]?.split('?')[0];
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
      <FanCard creatorId={creatorId} fanId={fanId} />
    </QueryClientProvider>,
  );
}

/** What is known of him, in view. */
const known = (): Promise<HTMLElement> => screen.findByRole('list', { name: 'Ce qu’on sait de lui' });

/** What is not known of him, behind its line. */
const toLearn = async (): Promise<HTMLElement> => {
  fireEvent.click(await screen.findByRole('button', { name: /à apprendre$/u }));
  return screen.getByRole('list', { name: 'À apprendre' });
};

const field = (within_: HTMLElement, label: RegExp): HTMLElement => {
  const row = within(within_).getByText(label).closest<HTMLElement>('.tr-card__field');
  if (row === null) throw new Error('No row');
  return row;
};

describe('Suivi › Fiche du fan › ce qu’on sait de lui (ADR 0085, lot c)', () => {
  it('shows what is known with where it comes from, and folds what is not', async () => {
    view = card({
      first_name: { current: value(['Marc']), toCheck: [] },
      payday: {
        current: value(['début du mois'], {
          source: 'inferred',
          sourceQuote: 'je suis payé le 1er, on verra',
        }),
        toCheck: [],
      },
    });
    renderCard();
    const name = field(await known(), /^Son prénom/u);
    expect(within(name).getByText('Marc')).toBeTruthy();
    expect(within(name).getByText('Dit par lui, il y a 3 jours')).toBeTruthy();
    const payday = field(await known(), /^Quand il a de l’argent/u);
    expect(within(payday).getByText('Deviné, il y a 3 jours')).toBeTruthy();
    // A guess shows his words it rests on, as his words.
    expect(within(payday).getByText('je suis payé le 1er, on verra').tagName).toBe('Q');
    expect(screen.queryByText(/^Son métier/u)).toBeNull();
    expect(within(field(await toLearn(), /^Son métier/u)).getByRole('button').textContent).toBe('Ajouter');
  });

  it('shows six lines known of him, the others in one gesture', async () => {
    view = card(
      Object.fromEntries(
        FAN_CARD_FIELDS.filter((spec) => spec.shape === 'one')
          .slice(0, 8)
          .map((spec) => [spec.field, { current: value(['inventé']), toCheck: [] }]),
      ),
    );
    const count = view.fields.filter((entry) => entry.current !== null).length;
    renderCard();
    expect(within(await known()).getAllByRole('listitem')).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: /^Voir l/u }));
    expect(within(await known()).getAllByRole('listitem')).toHaveLength(count);
    fireEvent.click(screen.getByRole('button', { name: 'Voir moins' }));
    expect(within(await known()).getAllByRole('listitem')).toHaveLength(6);
  });

  it('says he is an adult when a human confirmed his age and the card gives none (IA-12)', async () => {
    view = card({});
    flagsView = { fanId, flags: { ageConfirmedAt: '2026-10-23T10:00:00.000Z' }, mayConfirmDisputedAge: true };
    renderCard();
    expect(await within(field(await known(), /^Son âge/u)).findByText('Majeur (confirmé)')).toBeTruthy();
    // Known already: nothing to add.
    expect(within(field(await known(), /^Son âge/u)).getByRole('button').textContent).toBe('Corriger');
  });

  it('corrects a field in one gesture and shows the card the server answers', async () => {
    view = card({ location: { current: value(['Lyon']), toCheck: [] } });
    renderCard();
    const row = field(await known(), /^Sa ville ou sa région/u);
    // The hint guides the writing: it waits for the field to be opened.
    expect(within(row).queryByText(/jamais une adresse/u)).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Corriger : Sa ville ou sa région' }));
    expect(within(row).getByText(/jamais une adresse/u)).toBeTruthy();
    const input = within(row).getByRole('textbox', { name: 'Sa ville ou sa région' });
    fireEvent.change(input, { target: { value: ' Villeurbanne ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await within(row).findByText('Villeurbanne')).toBeTruthy();
    expect(puts).toEqual([
      {
        path: `/v1/fans/${fanId}/card/location?creatorId=${creatorId}`,
        body: { items: ['Villeurbanne'] },
      },
    ]);
    expect(within(row).getByText(/^Noté par un chatteur/u)).toBeTruthy();
  });

  it('moves a line from what is left to learn to what is known once it is filled', async () => {
    view = card({});
    renderCard();
    expect(await screen.findByText('Rien encore')).toBeTruthy();
    const row = field(await toLearn(), /^Sa ville ou sa région/u);
    fireEvent.click(within(row).getByRole('button', { name: 'Ajouter : Sa ville ou sa région' }));
    const input = within(row).getByRole('textbox', { name: 'Sa ville ou sa région' });
    fireEvent.change(input, { target: { value: 'Grenoble' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText('Grenoble')).toBeTruthy();
    expect(within(field(await known(), /^Sa ville/u)).getByText('Grenoble')).toBeTruthy();
    expect(screen.queryByText('Rien encore')).toBeNull();
  });

  it('writes a list one item per line, and keeps the save shut on an empty field', async () => {
    view = card({});
    renderCard();
    const row = field(await toLearn(), /^Les tenues qu’il aime la voir porter/u);
    fireEvent.click(within(row).getByRole('button', { name: /^Ajouter/u }));
    expect(within(row).getByRole('button', { name: 'Enregistrer' })).toHaveProperty('disabled', true);
    fireEvent.change(within(row).getByRole('textbox'), { target: { value: 'lingerie noire\n\ncosplay' } });
    fireEvent.click(within(row).getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('lingerie noire · cosplay')).toBeTruthy();
    expect(puts[0]?.body).toEqual({ items: ['lingerie noire', 'cosplay'] });
  });

  it('sets a closed value in one tap once opened', async () => {
    view = card({});
    renderCard();
    const row = field(await toLearn(), /^L’intensité qu’il cherche/u);
    fireEvent.click(within(row).getByRole('button', { name: /^Ajouter/u }));
    // The gesture that opened them is gone: the keyboard lands on the choices.
    expect(within(row).getAllByRole('radio')).toContain(document.activeElement);
    fireEvent.click(within(row).getByRole('radio', { name: 'Coquin' }));
    await waitFor(() => {
      expect(puts[0]?.body).toEqual({ items: ['naughty'] });
    });
    const set = field(await known(), /^L’intensité qu’il cherche/u);
    expect(within(set).getByText('Coquin')).toBeTruthy();
    // Opened again and touched as it is, nothing is written twice.
    fireEvent.click(within(set).getByRole('button', { name: /^Corriger/u }));
    fireEvent.click(within(set).getByRole('radio', { name: 'Coquin' }));
    expect(puts).toHaveLength(1);
  });

  it('shows what the AI read against a chatter’s note in amber, and keeps one or the other in one gesture', async () => {
    view = card({
      job: {
        current: value(['infirmier'], { source: 'noted' }),
        toCheck: [value(['aide-soignant'], { source: 'inferred' })],
      },
    });
    renderCard();
    const him = await known();
    const check = within(field(him, /^Son métier/u)).getByRole('group', { name: 'Son métier : à vérifier' });
    expect(within(check).getByText(/« aide-soignant »/u)).toBeTruthy();
    fireEvent.click(within(check).getByRole('button', { name: 'Garder la note' }));
    await act(() => Promise.resolve());
    expect(puts[0]?.body).toEqual({ items: ['infirmier'] });
    expect(within(him).queryByRole('group', { name: 'Son métier : à vérifier' })).toBeNull();
  });

  it('says why a value is refused, and writes nothing', async () => {
    view = card({});
    answer = {
      status: 422,
      body: { error: { code: 'fan_card_value_unprocessable', message: 'x', requestId: 'r' } },
    };
    renderCard();
    const row = field(await toLearn(), /^Sa ville ou sa région/u);
    fireEvent.click(within(row).getByRole('button', { name: /^Ajouter/u }));
    fireEvent.change(within(row).getByRole('textbox'), { target: { value: '12 rue des Lilas' } });
    fireEvent.click(within(row).getByRole('button', { name: 'Enregistrer' }));
    expect((await within(row).findByRole('alert')).textContent).toBe(
      'La fiche ne garde ni adresse, ni numéro, ni e‑mail, ni compte ailleurs : rien n’a été écrit.',
    );
    expect(within(row).getByRole('textbox')).toBeTruthy();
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

    it('leaves a note of the team to « Notes »', async () => {
      view = {
        ...card({}),
        others: [{ ...note, source: 'noted', notedBy: UserIdSchema.parse(id(7)), notedByName: 'Léa' }],
      };
      renderCard();
      expect(await screen.findByText('Rien encore')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /^Voir/u })).toBeNull();
    });

    it('« Retirer » takes a line off in two steps', async () => {
      view = { ...card({}), others: [note] };
      renderCard();
      fireEvent.click(await screen.findByRole('button', { name: 'Voir une autre ligne' }));
      const row = field(await known(), /^Ne jamais parler de sa femme$/u);

      fireEvent.click(within(row).getByRole('button', { name: 'Retirer' }));
      // The first click only asks: « Garder » leaves it as it was.
      expect(puts).toEqual([]);
      fireEvent.click(within(row).getByRole('button', { name: 'Garder' }));
      fireEvent.click(within(row).getByRole('button', { name: 'Retirer' }));
      fireEvent.click(within(row).getByRole('button', { name: 'Oui, retirer' }));
      await act(() => Promise.resolve());
      expect(puts).toEqual([
        {
          path: `/v1/fans/${fanId}/card/others/retract?creatorId=${creatorId}`,
          body: { factId: note.factId },
        },
      ]);
      // The line leaves with the card the server answers, whenever it comes.
      await waitFor(() => {
        expect(screen.queryByText('Ne jamais parler de sa femme')).toBeNull();
      });
    });

    it('says why a line was not retracted, and keeps it', async () => {
      view = { ...card({}), others: [note] };
      answer = {
        status: 404,
        body: { error: { code: 'fan_card_other_not_found', message: 'x', details: {}, requestId: 'r' } },
      };
      renderCard();
      fireEvent.click(await screen.findByRole('button', { name: 'Voir une autre ligne' }));
      const row = field(await known(), /^Ne jamais parler de sa femme$/u);
      expect(within(row).queryByText(/Noté par/u)).toBeNull();
      fireEvent.click(within(row).getByRole('button', { name: 'Retirer' }));
      fireEvent.click(within(row).getByRole('button', { name: 'Oui, retirer' }));
      expect((await within(row).findByRole('alert')).textContent).toBe(
        'Cette ligne n’est déjà plus sur sa fiche.',
      );
      expect(within(row).getByText('Ne jamais parler de sa femme')).toBeTruthy();
    });
  });
});
