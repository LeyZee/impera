// @vitest-environment jsdom
import { AddFanNoteBodySchema, FAN_CARD_FIELDS, FanIdSchema, UserIdSchema } from '@impera/contracts';
import type { FanCardOther, FanCardView } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Notes } from './Notes';

/* An invented fan and creator (ADR 0010). */
const id = (n: number): string => `0199f2a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const creatorId = id(1);
const fanId = FanIdSchema.parse(id(2));

const note = (n: number, value: string, patch: Partial<FanCardOther> = {}): FanCardOther => ({
  factId: id(n),
  key: `note_${String(n)}`,
  value,
  source: 'noted',
  observedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  notedBy: UserIdSchema.parse(id(7)),
  notedByName: 'Zoé',
  ...patch,
});

let others: FanCardOther[];
let sent: { method: string; path: string; body: unknown }[];
let status: number;

beforeEach(() => {
  others = [];
  sent = [];
  status = 200;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
        sent.push({ method, path: input, body });
        if (status !== 200) return Promise.resolve(new Response('null', { status }));
        if (input.includes('/retract')) others = others.slice(1);
        else others = [note(90 + sent.length, AddFanNoteBodySchema.parse(body).note), ...others];
      }
      const view: FanCardView = {
        fanId,
        fields: FAN_CARD_FIELDS.map((spec) => ({ field: spec.field, current: null, toCheck: [] })),
        others,
      };
      return Promise.resolve(new Response(JSON.stringify(view), { status: 200 }));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderNotes(): void {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Notes creatorId={creatorId} fanId={fanId} />
    </QueryClientProvider>,
  );
}

describe('the notes of a fan', () => {
  it('names who wrote each note, two in view and the others in one gesture', async () => {
    others = [
      note(11, 'Fête son chien le dimanche'),
      note(12, 'Préfère le soir'),
      note(13, 'Aime les énigmes'),
      note(14, 'Lu par l’IA', { source: 'inferred', notedBy: null, notedByName: null }),
    ];
    renderNotes();
    expect(await screen.findByText('Fête son chien le dimanche')).toBeTruthy();
    expect(screen.getAllByText(/^Zoé, /u)).toHaveLength(2);
    expect(screen.queryByText('Aime les énigmes')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir l’autre' }));
    expect(screen.getByText('Aime les énigmes')).toBeTruthy();
    // Only the team's notes: what the AI read is on the card.
    expect(screen.queryByText('Lu par l’IA')).toBeNull();
  });

  it('adds a note, then gives the keyboard back to « Ajouter »', async () => {
    renderNotes();
    expect(await screen.findByText('Aucune note de l’équipe')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une note' }));
    const field = screen.getByRole('textbox', { name: 'Ta note' });
    expect(document.activeElement).toBe(field);
    const save = screen.getByRole('button', { name: 'Enregistrer' });
    expect(save).toHaveProperty('disabled', true);
    fireEvent.change(field, { target: { value: '  Part en voyage lundi ' } });
    // A note begun is never lost to a stray key.
    fireEvent.keyDown(field, { key: 'Escape' });
    fireEvent.click(save);
    expect(await screen.findByText('Part en voyage lundi')).toBeTruthy();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ note: 'Part en voyage lundi' });
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ajouter une note' }));
    });
  });

  it('takes a note off in one gesture, undone where it was', async () => {
    others = [note(11, 'Préfère le soir')];
    renderNotes();
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer la note : Préfère le soir' }));
    expect(await screen.findByText('Note retirée, Lyah ne la lit plus.')).toBeTruthy();
    expect(screen.queryByText('Préfère le soir')).toBeNull();
    expect(sent[0]?.body).toEqual({ factId: id(11) });
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(await screen.findByText('Préfère le soir')).toBeTruthy();
    expect(screen.queryByText('Note retirée, Lyah ne la lit plus.')).toBeNull();
  });

  it('keeps what was typed when the server refuses it', async () => {
    renderNotes();
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter une note' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Aime les énigmes' } });
    status = 503;
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('textbox')).toHaveProperty('value', 'Aime les énigmes');
  });
});
