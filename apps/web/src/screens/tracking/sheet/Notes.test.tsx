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
let written: string[];
let sent: { method: string; path: string; body: unknown }[];
let status: number;
let noteStatus: number;

beforeEach(() => {
  others = [];
  written = [];
  sent = [];
  status = 200;
  noteStatus = 200;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (input.includes('/platform-note'))
        return Promise.resolve(
          new Response(JSON.stringify({ fanId, canvas: [], others: written }), { status: noteStatus }),
        );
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
  vi.restoreAllMocks();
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

  it('takes a note off in one gesture, undone where it was, with its author and its date', async () => {
    others = [note(11, 'Préfère le soir')];
    renderNotes();
    const signed = (await screen.findByText(/^Zoé, /u)).textContent;
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la note : Préfère le soir' }));
    expect(screen.getByText('Note retirée')).toBeTruthy();
    expect(screen.queryByText('Préfère le soir')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.getByText('Préfère le soir')).toBeTruthy();
    expect(screen.getByText(/^Zoé, /u).textContent).toBe(signed);
    expect(screen.queryByText('Note retirée')).toBeNull();
    cleanup();
    expect(sent).toEqual([]);
  });

  it('takes the note off his card once the way back is gone, or at once when he is left', async () => {
    others = [note(11, 'Préfère le soir'), note(12, 'Aime les énigmes')];
    renderNotes();
    await screen.findByText('Préfère le soir');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la note : Préfère le soir' }));
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(10_000);
    vi.useRealTimers();
    expect(sent.map((one) => one.body)).toEqual([{ factId: id(11) }]);
    await waitFor(() => {
      expect(screen.queryByText('Note retirée')).toBeNull();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la note : Aime les énigmes' }));
    cleanup();
    expect(sent.map((one) => one.body)).toEqual([{ factId: id(11) }, { factId: id(12) }]);
  });

  it('gives the note back and says so when the server refuses to take it off', async () => {
    others = [note(11, 'Préfère le soir')];
    renderNotes();
    await screen.findByText('Préfère le soir');
    status = 503;
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la note : Préfère le soir' }));
    await vi.advanceTimersByTimeAsync(10_000);
    vi.useRealTimers();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Préfère le soir')).toBeTruthy();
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

  it('reads the note written on the platform first, whole in one gesture, and changes nothing of it', async () => {
    written = [
      'Timide au début',
      'Écrit le soir',
      'Aime les énigmes',
      'Parle de son chien',
      'Rit facilement',
    ];
    others = [note(11, 'Préfère le soir')];
    // jsdom lays nothing out: four lines in view, three hidden.
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(154);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(88);
    const styles = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((node) =>
      Object.assign(styles(node), { lineHeight: '22px' }),
    );
    renderNotes();
    const text = await screen.findByText(/Timide au début/u);
    expect(screen.getByText('Écrit dans Reveal')).toBeTruthy();
    expect(text.dataset['short']).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Voir toute la note de Reveal' }));
    expect(text.dataset['short']).toBeUndefined();
    expect(screen.getAllByRole('button', { name: /^Retirer/u })).toHaveLength(1);
  });

  it('reads a note at once when a fold would hide less than three lines', async () => {
    written = ['Timide au début', 'Écrit le soir'];
    renderNotes();
    expect((await screen.findByText(/Timide au début/u)).dataset['short']).toBeUndefined();
    expect(screen.queryByRole('button', { name: /note de Reveal/u })).toBeNull();
  });

  it('says the note of Reveal could not be read, never that there is none', async () => {
    noteStatus = 503;
    renderNotes();
    expect(await screen.findByText('La note de Reveal n’a pas pu être lue.')).toBeTruthy();
    expect(screen.queryByText('Aucune note de l’équipe')).toBeNull();
    cleanup();
    // With notes of Impera, said first; a server of before has none to read.
    others = [note(11, 'Préfère le soir')];
    renderNotes();
    const said = await screen.findByText('La note de Reveal n’a pas pu être lue.');
    expect(
      said.compareDocumentPosition(screen.getByText('Préfère le soir')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    cleanup();
    others = [];
    noteStatus = 404;
    renderNotes();
    expect(await screen.findByText('Aucune note de l’équipe')).toBeTruthy();
    expect(screen.queryByText(/pas pu être lue/u)).toBeNull();
  });
});
