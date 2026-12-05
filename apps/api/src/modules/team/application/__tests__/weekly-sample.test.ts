import {
  ConversationIdSchema,
  CreatorIdSchema,
  MessageIdSchema,
  newId,
  SamplePointIdSchema,
  TeamMemberIdSchema,
  UserIdSchema,
  WeeklySampleIdSchema,
  type CreatorId,
  type ReviewExcerptLine,
} from '@impera/contracts';
import { describe, expect, it, vi } from 'vitest';

import {
  createWeeklySampleService,
  type StoredSample,
  type WeeklySampleReader,
  type WeeklySampleStore,
} from '../weekly-sample';

/** Invented people, conversations and words only (ADR 0010). */
const owner = newId(UserIdSchema);
const nora = newId(CreatorIdSchema);
const theo = newId(TeamMemberIdSchema);
const conversation = newId(ConversationIdSchema);
const message = newId(MessageIdSchema);
const kept = newId(SamplePointIdSchema);
const removed = newId(SamplePointIdSchema);
const sampleId = newId(WeeklySampleIdSchema);

const sample = (weekStart: string, status: 'pending' | 'approved' = 'pending'): StoredSample => ({
  id: sampleId,
  creatorId: nora,
  memberId: theo,
  memberName: 'Théo',
  weekStart,
  status,
  conversations: [{ conversationId: conversation, position: 0, memberMessages: 12, firstAt: null }],
  points: [
    {
      id: removed,
      conversationId: conversation,
      position: 1,
      kind: 'bad',
      title: 'Point retiré inventé',
      felt: 'Ressenti inventé',
      instead: ['Autre façon inventée'],
      guilt: true,
      messageIds: [message],
      catalogRemarkId: null,
      removed: { reason: 'Raison inventée' },
    },
    {
      id: kept,
      conversationId: conversation,
      position: 0,
      kind: 'good',
      title: 'Point gardé inventé',
      felt: 'Pourquoi ça marche, inventé',
      instead: [],
      guilt: false,
      messageIds: [message],
      catalogRemarkId: crypto.randomUUID(),
      removed: null,
    },
  ],
});

/** Invented numbers, never the agency's (rule 8 bis). */
const INVENTED = { size: 4, sizeFew: 2, minMessages: 7 };

function fakeStore(overrides: Partial<WeeklySampleStore> = {}): WeeklySampleStore {
  return {
    queue: () => Promise.resolve([sample('2026-11-30')]),
    mine: () => Promise.resolve([]),
    removePoint: () => Promise.resolve('removed'),
    restorePoint: () => Promise.resolve('restored'),
    approve: () => Promise.resolve('approved'),
    saveSample: () => Promise.resolve(true),
    settings: () => Promise.resolve(INVENTED),
    saveSettings: () => Promise.resolve(true),
    drawSettings: () => Promise.resolve(INVENTED),
    ...overrides,
  };
}

const line: ReviewExcerptLine = {
  messageId: message,
  from: 'chatter',
  text: 'Message inventé',
  at: '2026-12-01T19:04:00Z',
};
const names = (ids: readonly CreatorId[]) => Promise.resolve(new Map(ids.map((id) => [id, 'Nora'])));
const at = (iso: string) => () => new Date(iso);

describe('the week’s sample (ADR 0170 § 33)', () => {
  it('shows the owner every point in the draw’s order, a removed one with his reason', async () => {
    const service = createWeeklySampleService({
      store: fakeStore(),
      excerpts: () => Promise.resolve([line]),
      creatorNames: names,
    });
    const [view] = (await service.queue(owner)).samples;
    expect(view?.creatorName).toBe('Nora');
    const points = view?.conversations[0]?.points ?? [];
    expect(points.map((p) => p.pointId)).toEqual([kept, removed]);
    expect(points[0]).toMatchObject({ alreadyCounted: true, removed: null, excerpt: [line] });
    expect(points[1]?.removed).toEqual({ reason: 'Raison inventée' });
  });

  it('never gives the chatter a removed point, and drops a sample older than two weeks', async () => {
    const service = createWeeklySampleService({
      store: fakeStore({
        mine: () =>
          Promise.resolve([sample('2026-11-30', 'approved'), { ...sample('2026-11-09', 'approved') }]),
      }),
      excerpts: () => Promise.resolve([]),
      creatorNames: names,
      now: at('2026-12-07T08:00:00Z'),
    });
    const { samples } = await service.mine(owner);
    expect(samples.map((s) => s.weekStart)).toEqual(['2026-11-30']);
    expect(samples[0]?.conversations[0]?.points.map((p) => p.pointId)).toEqual([kept]);
    expect(samples[0]?.conversations[0]?.points[0]?.removed).toBeNull();
  });

  it('answers one « not found » for a sample gone, validated or not his, and another for a point outside it', async () => {
    const gone = createWeeklySampleService({
      store: fakeStore({
        removePoint: () => Promise.resolve('sample_not_found'),
        restorePoint: () => Promise.resolve('point_not_found'),
        approve: () => Promise.resolve('not_found'),
      }),
      excerpts: () => Promise.resolve([]),
      creatorNames: names,
    });
    await expect(gone.removePoint(owner, sampleId, kept, { reason: null })).rejects.toMatchObject({
      code: 'sample_not_found',
    });
    await expect(gone.restorePoint(owner, sampleId, kept)).rejects.toMatchObject({
      code: 'sample_point_not_found',
    });
    await expect(gone.approve(owner, sampleId)).rejects.toMatchObject({ code: 'sample_not_found' });
  });

  it('keeps an empty reason as none', async () => {
    const removePoint = vi.fn<WeeklySampleStore['removePoint']>(() => Promise.resolve('removed'));
    const service = createWeeklySampleService({
      store: fakeStore({ removePoint }),
      excerpts: () => Promise.resolve([]),
      creatorNames: names,
    });
    await service.removePoint(owner, sampleId, kept, { reason: '' });
    expect(removePoint).toHaveBeenCalledWith(owner, sampleId, kept, null);
  });

  it('draws, reads each conversation, then keeps it all at once; a week already kept counts none', async () => {
    const draw = vi.fn<WeeklySampleReader['draw']>(() =>
      Promise.resolve({
        seed: 'graine',
        conversations: [{ conversationId: conversation, memberMessages: 9, firstAt: null }],
      }),
    );
    const reader: WeeklySampleReader = {
      draw,
      review: vi.fn(() =>
        Promise.resolve({
          good: [
            { messageIds: [message], title: 'Bien, inventé', felt: 'Inventé', instead: [], guilt: false },
          ],
          bad: [],
        }),
      ),
    };
    const saveSample = vi.fn<WeeklySampleStore['saveSample']>(() => Promise.resolve(true));
    const service = createWeeklySampleService({
      store: fakeStore({ saveSample }),
      excerpts: () => Promise.resolve([]),
      creatorNames: names,
      reader,
    });
    expect(await service.prepare({ creatorId: nora, memberId: theo, weekStart: '2026-11-30' })).toBe(1);
    expect(draw).toHaveBeenCalledWith(expect.objectContaining(INVENTED));
    const saved = saveSample.mock.calls[0]?.[0];
    expect(saved?.points.get(conversation)?.map((p) => p.kind)).toEqual(['good']);
    saveSample.mockResolvedValueOnce(false);
    expect(await service.prepare({ creatorId: nora, memberId: theo, weekStart: '2026-11-30' })).toBe(0);
  });

  it('refuses an agent’s reading that breaks the contract, and keeps nothing', async () => {
    const saveSample = vi.fn<WeeklySampleStore['saveSample']>(() => Promise.resolve(true));
    const service = createWeeklySampleService({
      store: fakeStore({ saveSample }),
      excerpts: () => Promise.resolve([]),
      creatorNames: names,
      reader: {
        draw: () =>
          Promise.resolve({
            seed: 'g',
            conversations: [{ conversationId: conversation, memberMessages: 9, firstAt: null }],
          }),
        review: () =>
          Promise.resolve({
            good: [],
            bad: [{ messageIds: [], title: '', felt: 'x', instead: ['a', 'b', 'c', 'd'], guilt: false }],
          }),
      },
    });
    await expect(
      service.prepare({ creatorId: nora, memberId: theo, weekStart: '2026-11-30' }),
    ).rejects.toThrow();
    expect(saveSample).not.toHaveBeenCalled();
  });

  it('draws nothing before the owner enters the numbers, and refuses a draw that breaks them', async () => {
    const draw = vi.fn<WeeklySampleReader['draw']>(() =>
      Promise.resolve({
        seed: 'g',
        conversations: [conversation, conversation].map((conversationId) => ({
          conversationId,
          memberMessages: 9,
          firstAt: null,
        })),
      }),
    );
    const reader: WeeklySampleReader = { draw, review: () => Promise.resolve({ good: [], bad: [] }) };
    const saveSample = vi.fn<WeeklySampleStore['saveSample']>(() => Promise.resolve(true));
    const unset = createWeeklySampleService({
      store: fakeStore({ saveSample, drawSettings: () => Promise.resolve(null) }),
      excerpts: () => Promise.resolve([]),
      creatorNames: names,
      reader,
    });
    expect(await unset.prepare({ creatorId: nora, memberId: theo, weekStart: '2026-11-30' })).toBe(0);
    expect(draw).not.toHaveBeenCalled();
    const set = createWeeklySampleService({
      store: fakeStore({ saveSample }),
      excerpts: () => Promise.resolve([]),
      creatorNames: names,
      reader,
    });
    await expect(set.prepare({ creatorId: nora, memberId: theo, weekStart: '2026-11-30' })).rejects.toThrow();
    expect(saveSample).not.toHaveBeenCalled();
  });

  it('draws nothing without the agent', async () => {
    const saveSample = vi.fn<WeeklySampleStore['saveSample']>(() => Promise.resolve(true));
    const service = createWeeklySampleService({
      store: fakeStore({ saveSample }),
      excerpts: () => Promise.resolve([]),
      creatorNames: names,
    });
    expect(await service.prepare({ creatorId: nora, memberId: theo, weekStart: '2026-11-30' })).toBe(0);
    expect(saveSample).not.toHaveBeenCalled();
  });
});
