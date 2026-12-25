import {
  CreatorIdSchema,
  FAN_CARD_FIELDS,
  FanIdSchema,
  fanSheetOf,
  type FanCardField,
  type FanCardView,
} from '@impera/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CardFromPanel, CardWritten } from './card-write';
import { sheetDesk, UNDO_MS, type SheetDesk } from './sheet-desk';

/* An invented fan (ADR 0010). */
const creatorId = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a1');
const alpha = { creatorId, fanId: FanIdSchema.parse('0199f2a0-0000-7000-8000-0000000000b1') };
const beta = { creatorId, fanId: FanIdSchema.parse('0199f2a0-0000-7000-8000-0000000000b2') };

const value = (items: string[], source: 'noted' | 'inferred' = 'noted') => ({
  items,
  source,
  observedAt: '2026-11-05T18:00:00Z',
  notedBy: null,
  notedByName: null,
  sourceMessageId: null,
  sourceQuote: null,
});
const view = (known: Partial<Record<FanCardField, string[]>>, read: string[] = []): FanCardView => ({
  fanId: alpha.fanId,
  fields: FAN_CARD_FIELDS.map(({ field }) => ({
    field,
    current: known[field] === undefined ? null : value(known[field]),
    toCheck: field === 'job' && read.length > 0 ? [value(read, 'inferred')] : [],
  })),
  others: [],
});

const known = view({ first_name: ['Marc'], job: ['cuisinier'], limits: ['les vocaux', 'les appels'] }, [
  'serveur',
]);
const written: CardWritten = { kind: 'written', card: known };
const read = { ...known, note: null };
const checkOfJob = () => {
  const check = fanSheetOf(read, { flags: {}, now: new Date() }).rows.find(
    (row) => row.field === 'job',
  )?.check;
  if (check == null) throw new Error('no check');
  return check;
};

describe('his sheet in the panel, what the chatter does (« ok maquette » of 25/12)', () => {
  const send = vi.fn<(ask: CardFromPanel) => Promise<CardWritten>>();
  const redraw = vi.fn<(focus?: string) => void>();
  const onCard = vi.fn();
  let desk: SheetDesk;
  const settle = () => vi.advanceTimersByTimeAsync(0);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    send.mockResolvedValue(written);
    desk = sheetDesk({ send, card: () => read, masked: () => false, onCard, redraw });
    desk.show(alpha);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes a choice only once « Annuler » is gone, and not at all when undone', async () => {
    desk.actions.choose('job', checkOfJob(), true);
    expect(desk.state().choice).toMatchObject({ field: 'job', said: 'Remplacé' });
    desk.actions.undo();
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(send).not.toHaveBeenCalled();

    desk.actions.choose('job', checkOfJob(), false);
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: 'panel/card-field',
      ...alpha,
      field: 'job',
      body: { items: ['cuisinier'] },
    });
    expect(onCard).toHaveBeenCalledWith(known, 'job');
    expect(desk.state().choice).toBeNull();
  });

  it('writes the choice at once when he goes to another fan, whose panel it never touches', async () => {
    desk.actions.choose('job', checkOfJob(), true);
    desk.show(beta);
    expect(send).toHaveBeenCalledOnce();
    await settle();
    expect(onCard).not.toHaveBeenCalled();
    expect(desk.state().choice).toBeNull();
  });

  it('opens one gap at a time, and closes it once settled', () => {
    desk.actions.toggleGap('job');
    desk.actions.toggleGap('hobbies');
    expect(desk.state().gap).toBe('hobbies');
    expect(redraw).toHaveBeenLastCalledWith('[data-sheet="gap-hobbies"]');
    desk.actions.choose('job', checkOfJob(), false);
    expect(desk.state().gap).toBeNull();
  });

  it('says why a choice was not written', async () => {
    send.mockResolvedValue({ kind: 'unlinked' });
    desk.actions.choose('job', checkOfJob(), true);
    desk.flush();
    await settle();
    expect(desk.state().refusal).toEqual({
      field: 'job',
      message: 'Extension non reliée : relie-la dans la popup. Rien n’a été écrit.',
    });
  });

  it('saves the fields he touched, one by one, and never twice the one already written', async () => {
    desk.actions.edit();
    expect(desk.typing()).toBe(true);
    desk.actions.fill('job', 'chef');
    desk.actions.fill('hobbies', 'la moto, la pêche');
    // Typing never draws the panel again under his fingers.
    expect(redraw).toHaveBeenCalledOnce();
    send
      .mockResolvedValueOnce(written)
      .mockResolvedValueOnce({ kind: 'refused', message: 'Rien n’a été écrit.' });
    desk.actions.save();
    expect(desk.state().form?.busy).toBe(true);
    await settle();
    expect(send.mock.calls.map(([ask]) => ask.body)).toEqual([
      { items: ['chef'] },
      { items: ['la moto', 'la pêche'] },
    ]);
    expect(desk.state().form).toMatchObject({
      busy: false,
      written: ['job'],
      problems: { hobbies: 'Rien n’a été écrit.' },
    });
    expect(redraw).toHaveBeenLastCalledWith('[data-fill="hobbies"]');
    desk.actions.save();
    await settle();
    expect(send).toHaveBeenCalledTimes(3);
    expect(desk.state()).toMatchObject({ form: null, saved: 'Sa fiche est à jour, Lyah la lit aussi.' });
    expect(desk.typing()).toBe(false);
  });

  it('asks once more before something he refuses is erased', async () => {
    desk.actions.edit();
    desk.actions.fill('limits', 'les vocaux');
    desk.actions.save();
    expect(send).not.toHaveBeenCalled();
    expect(desk.state().form?.asking).toBe(true);
    desk.actions.putBack('limits', 'les vocaux, les appels');
    desk.actions.save();
    await settle();
    expect(send).not.toHaveBeenCalled();
    expect(desk.state().form).toBeNull();

    desk.actions.edit();
    desk.actions.fill('limits', '');
    desk.actions.save();
    desk.actions.save(true);
    await settle();
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ field: 'limits', body: { clear: true } }),
    );
  });

  it('keeps what he was typing on a fan left on the way, for his return', () => {
    desk.actions.startNote();
    desk.actions.typeNote('Aime rire');
    desk.show(beta);
    expect(desk.typing()).toBe(false);
    desk.show(null);
    desk.show(alpha);
    expect(desk.state().note?.text).toBe('Aime rire');
    // Dropped on purpose, it is gone.
    desk.actions.leave();
    desk.show(beta);
    desk.show(alpha);
    expect(desk.typing()).toBe(false);
  });

  it('adds a note, keeps it when refused, and Escape never loses what is typed', async () => {
    desk.actions.startNote();
    desk.actions.saveNote();
    expect(send).not.toHaveBeenCalled();
    desk.actions.typeNote(' Aime rire ');
    desk.actions.escape();
    expect(desk.typing()).toBe(true);
    send.mockResolvedValueOnce({ kind: 'refused', message: 'Rien n’a été écrit.' });
    desk.actions.saveNote();
    await settle();
    expect(desk.state().note).toEqual({ text: ' Aime rire ', busy: false, problem: 'Rien n’a été écrit.' });
    desk.actions.saveNote();
    await settle();
    expect(send).toHaveBeenLastCalledWith({ type: 'panel/card-note', ...alpha, body: { note: 'Aime rire' } });
    expect(desk.typing()).toBe(false);
    desk.actions.startNote();
    desk.actions.escape();
    expect(desk.typing()).toBe(false);
  });
});
