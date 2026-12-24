import {
  ConversationIdSchema,
  FAN_MEMORY,
  MessageIdSchema,
  newId,
  UserIdSchema,
  WITHHELD_MEMORY_SUMMARY,
  type FanMemoryWrite,
  type MessageId,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  checkedMemory,
  daysAgo,
  memoryLines,
  memoryWithheld,
  threadExpiry,
  type MemorySource,
  type OpenThread,
  type StoredMemory,
} from '../memories';

const DAY = 86_400_000;
const EVENING = new Date('2026-12-10T21:30:00Z');
const CONVERSATION = newId(ConversationIdSchema);
const MESSAGES = Array.from({ length: 10 }, () => newId(MessageIdSchema));
const message = (n: number): MessageId => {
  const id = MESSAGES[n];
  if (id === undefined) throw new Error('no invented message');
  return id;
};

/** An invented evening: 1 his, 2 hers, 3 his. */
const SOURCES: MemorySource[] = [
  { number: 1, messageId: message(1), from: 'fan', at: new Date(EVENING.getTime() - 3_600_000) },
  { number: 2, messageId: message(2), from: 'creator', at: new Date(EVENING.getTime() - 1_800_000) },
  { number: 3, messageId: message(3), from: 'fan', at: EVENING },
];

const write = (over: Partial<FanMemoryWrite> = {}): FanMemoryWrite => ({
  summary: '  Il a parlé de son match de foot.  ',
  tone: 'complice',
  keywords: ['Foot', 'foot ', '  match  du dimanche '],
  threads: [],
  closed: [],
  ...over,
});

const check = (over: Partial<FanMemoryWrite> = {}, openThreadIds: string[] = []) =>
  checkedMemory(write(over), {
    conversationId: CONVERSATION,
    sources: SOURCES,
    openThreadIds,
    promptHash: 'hash',
  });

describe('when a thread leaves what she reads (ADR 0198 § 3.3)', () => {
  it('keeps a date of the coming days, and lets it go a few days after', () => {
    const { dueOn, expiresAt } = threadExpiry('2026-12-14', EVENING);
    expect(dueOn).toBe('2026-12-14');
    expect(expiresAt).toEqual(
      new Date(Date.parse('2026-12-14T00:00:00Z') + (FAN_MEMORY.graceDays + 1) * DAY),
    );
  });

  it('takes yesterday as his day still, but an older, a too far or a wrong date as no date', () => {
    expect(threadExpiry('2026-12-09', EVENING).dueOn).toBe('2026-12-09');
    for (const due of ['2026-12-01', '2028-01-01', '2026-02-30', 'demain']) {
      expect(threadExpiry(due, EVENING)).toEqual({
        dueOn: null,
        expiresAt: new Date(EVENING.getTime() + FAN_MEMORY.undatedDays * DAY),
      });
    }
  });
});

describe('the memory the brain wrote, checked by code (ADR 0198 § 3.2, § 3.4)', () => {
  it('covers the evening from its first to its last message, trims, and keeps each keyword once', () => {
    const kept = check();
    expect(kept).toMatchObject({
      conversationId: CONVERSATION,
      fromMessageId: message(1),
      throughMessageId: message(3),
      startedAt: SOURCES[0]?.at,
      endedAt: EVENING,
      summary: 'Il a parlé de son match de foot.',
      keywords: ['foot', 'match du dimanche'],
      promptHash: 'hash',
      dropped: 0,
    });
  });

  it('keeps his life only on his message and her promise only on hers', () => {
    const kept = check({
      threads: [
        { kind: 'his_life', text: 'Son match dimanche', message: 1, dueOn: null },
        { kind: 'his_life', text: 'Ce qu’elle a dit', message: 2, dueOn: null },
        { kind: 'her_promise', text: 'Lui raconter sa soirée', message: 2, dueOn: null },
        { kind: 'her_promise', text: 'Ce qu’il a dit', message: 3, dueOn: null },
        { kind: 'his_life', text: 'Un message qui n’existe pas', message: 9, dueOn: null },
      ],
    });
    expect(kept?.threads.map((thread) => [thread.kind, thread.text, thread.sourceMessageId])).toEqual([
      ['his_life', 'Son match dimanche', message(1)],
      ['her_promise', 'Lui raconter sa soirée', message(2)],
    ]);
    expect(kept?.dropped).toBe(3);
  });

  it('keeps what only they share on either one’s message, for weeks and without a date (Charles 23/12/2026)', () => {
    const kept = check({
      threads: [
        { kind: 'shared', text: 'Il l’appelle sa petite sorcière', message: 1, dueOn: null },
        { kind: 'shared', text: 'Leur blague sur son GPS', message: 2, dueOn: '2026-12-14' },
        { kind: 'shared', text: 'Un message qui n’existe pas', message: 9, dueOn: null },
      ],
    });
    expect(kept?.threads.map((thread) => [thread.text, thread.sourceMessageId, thread.dueOn])).toEqual([
      ['Il l’appelle sa petite sorcière', message(1), null],
      ['Leur blague sur son GPS', message(2), null],
    ]);
    expect(kept?.threads[0]?.expiresAt).toEqual(new Date(EVENING.getTime() + FAN_MEMORY.sharedDays * DAY));
    expect(kept?.dropped).toBe(1);
  });

  it('keeps the same thread once', () => {
    const kept = check({
      threads: [
        { kind: 'his_life', text: 'Son entretien', message: 1, dueOn: null },
        { kind: 'his_life', text: '  son   entretien ', message: 3, dueOn: null },
      ],
    });
    expect(kept?.threads).toHaveLength(1);
    expect(kept?.dropped).toBe(1);
  });

  it('closes only the open threads it was given, each once', () => {
    expect(check({ closed: [2, 2, 1, 7, 0] }, ['t-a', 't-b'])?.closes).toEqual(['t-b', 't-a']);
  });

  it('writes nothing of an evening without a message', () => {
    expect(
      checkedMemory(write(), {
        conversationId: CONVERSATION,
        sources: [],
        openThreadIds: [],
        promptHash: 'h',
      }),
    ).toBeNull();
  });
});

describe('what she reads of him before answering (ADR 0198 § 4.1)', () => {
  const NOW = new Date('2026-12-12T20:00:00Z');
  const memory = (n: number, endedAt: string): StoredMemory => ({
    id: `m${String(n)}`,
    conversationId: CONVERSATION,
    throughMessageId: message(n),
    startedAt: new Date(endedAt),
    endedAt: new Date(endedAt),
    summary: `Soirée ${String(n)}`,
    tone: n === 1 ? '' : 'tendre',
    keywords: [],
  });
  const thread = (n: number, over: Partial<OpenThread> = {}): OpenThread => ({
    id: `t${String(n)}`,
    kind: 'his_life',
    text: `Sujet ${String(n)}`,
    dueOn: null,
    expiresAt: new Date(NOW.getTime() + DAY),
    createdAt: new Date(NOW.getTime() - n * 1000),
    ...over,
  });

  it('says how long ago in whole days', () => {
    expect(daysAgo(new Date('2026-12-12T01:00:00Z'), NOW)).toBe('ce jour');
    expect(daysAgo(new Date('2026-12-11T23:00:00Z'), NOW)).toBe('hier');
    expect(daysAgo(new Date('2026-12-05T12:00:00Z'), NOW)).toBe('il y a 7 jours');
  });

  it('gives his live threads first, newest first, then her last memories, oldest first', () => {
    const lines = memoryLines(
      [
        memory(1, '2026-12-01T21:00:00Z'),
        memory(4, '2026-12-11T21:00:00Z'),
        memory(2, '2026-12-05T21:00:00Z'),
        memory(3, '2026-12-08T21:00:00Z'),
      ],
      [
        thread(2),
        thread(1, { kind: 'her_promise', dueOn: '2026-12-14' }),
        thread(3, { expiresAt: new Date(NOW.getTime() - 1) }),
      ],
      NOW,
    );
    expect(lines).toEqual([
      'Tu lui as dit : Sujet 1 (prévu le 14/12)',
      'À reprendre : Sujet 2',
      'Souvenir, il y a 7 jours : Soirée 2 (ton : tendre)',
      'Souvenir, il y a 4 jours : Soirée 3 (ton : tendre)',
      'Souvenir, hier : Soirée 4 (ton : tendre)',
    ]);
  });

  it('never gives her a memory whose summary code wrote for lack of anything to keep', () => {
    const withheld = { ...memory(5, '2026-12-11T21:00:00Z'), summary: WITHHELD_MEMORY_SUMMARY };
    expect(memoryLines([withheld], [], NOW)).toEqual([]);
  });

  it('gives nothing when there is nothing of him yet', () => {
    expect(memoryLines([], [], NOW)).toEqual([]);
  });

  it('gives what only they share after his threads, without crowding them out', () => {
    const toTakeUp = Array.from({ length: FAN_MEMORY.openThreadsInContext }, (_, n) => thread(n));
    const shared = Array.from({ length: FAN_MEMORY.sharedInContext + 2 }, (_, n) =>
      thread(n + 10, { kind: 'shared', text: `Blague ${String(n)}` }),
    );
    const lines = memoryLines([], [...shared, ...toTakeUp], NOW);
    expect(lines.filter((line) => line.startsWith('À reprendre'))).toHaveLength(
      FAN_MEMORY.openThreadsInContext,
    );
    expect(lines.filter((line) => line.startsWith('Entre vous : Blague'))).toHaveLength(
      FAN_MEMORY.sharedInContext,
    );
    expect(lines.at(-1)).toBe('Entre vous : Blague 4');
  });

  it('never gives more threads than she can take', () => {
    const many = Array.from({ length: FAN_MEMORY.openThreadsInContext + 3 }, (_, n) => thread(n));
    expect(memoryLines([], many, NOW)).toHaveLength(FAN_MEMORY.openThreadsInContext);
  });
});

describe('her memories withheld (ADR 0198 § 4.4, revue Sécurité du 10/12)', () => {
  const since = '2026-12-10T20:00:00.000Z';

  it('while his age is in doubt, at any level, and once he is reported a minor', () => {
    expect(memoryWithheld({})).toBe(false);
    expect(memoryWithheld({ ageConfirmedAt: since })).toBe(false);
    expect(memoryWithheld({ ageDisputed: { since, by: 'policy', weak: true } })).toBe(true);
    expect(memoryWithheld({ ageDisputed: { since, by: 'human' } })).toBe(true);
    expect(memoryWithheld({ ageDisputed: { since, by: 'policy', strong: true } })).toBe(true);
    expect(memoryWithheld({ minorReport: { decidedAt: since, decidedBy: newId(UserIdSchema) } })).toBe(true);
  });
});
