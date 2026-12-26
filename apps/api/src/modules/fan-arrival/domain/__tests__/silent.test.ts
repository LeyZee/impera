import { ConversationIdSchema, CreatorIdSchema, FanIdSchema, newId } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { silentFans, type Subscriber } from '../silent';

const NOW = new Date('2026-11-20T12:00:00Z');
const nora = newId(CreatorIdSchema);
const lina = newId(CreatorIdSchema);
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const ALL = { recent: 20, older: 20, contacted: 20 };

const subscriber = (
  displayName: string,
  days: number,
  more: Partial<NonNullable<Subscriber['conversation']>> = {},
): Subscriber => ({
  subscribedAt: daysAgo(days),
  conversation: {
    id: newId(ConversationIdSchema),
    fanId: newId(FanIdSchema),
    displayName,
    wrote: false,
    beingWelcomed: false,
    contactedAt: null,
    heldBy: null,
    ...more,
  },
});
const read = (creatorId: typeof nora, subscribers: readonly Subscriber[]) => ({
  creatorId,
  read: 'ok' as const,
  subscribers,
});
const names = (fans: readonly { displayName: string }[]) => fans.map((fan) => fan.displayName);

describe('the subscribers who never wrote', () => {
  it('are told apart by when they came and whether somebody wrote to them, the latest first', () => {
    const found = silentFans(
      [
        read(nora, [
          subscriber('trois jours', 3),
          subscriber('un mois', 30),
          subscriber('écrit hier', 2, { contactedAt: daysAgo(1) }),
          subscriber('hier', 1),
        ]),
        read(lina, [subscriber('avant-hier', 2)]),
      ],
      'me',
      ALL,
      NOW,
    );
    expect(names(found.recent)).toEqual(['hier', 'avant-hier', 'trois jours']);
    expect(names(found.older)).toEqual(['un mois']);
    expect(names(found.contacted)).toEqual(['écrit hier']);
  });

  it('leave out who wrote and who is still being welcomed, and claim nothing of a conversation not read', () => {
    const found = silentFans(
      [
        read(nora, [
          subscriber('a écrit', 1, { wrote: true }),
          subscriber('accueil en cours', 0, { beingWelcomed: true }),
          { subscribedAt: daysAgo(1), conversation: null },
        ]),
      ],
      'me',
      ALL,
      NOW,
    );
    expect(found.counts).toEqual({ recent: 0, older: 0, contacted: 0 });
    expect(found.creators).toEqual([{ creatorId: nora, read: 'ok', unknown: 1 }]);
  });

  it('say nothing of a list that was not read lately', () => {
    const found = silentFans(
      [{ creatorId: nora, read: 'stale', subscribers: [subscriber('hier', 1)] }],
      'me',
      ALL,
      NOW,
    );
    expect(found.counts.recent).toBe(0);
    expect(found.creators).toEqual([{ creatorId: nora, read: 'stale', unknown: 0 }]);
  });

  it('are counted whole whatever the lines asked, found by name without accents, and say who has them', () => {
    const heldBy = { userId: 'me', name: 'Moi', since: daysAgo(0) };
    const subscribers = [
      subscriber('Zoé un', 1, { heldBy }),
      subscriber('zoe deux', 2, { heldBy: { ...heldBy, userId: 'other', name: 'Autre' } }),
      subscriber('Max', 3),
    ];
    const found = silentFans([read(nora, subscribers)], 'me', { ...ALL, recent: 1, q: 'zoe' }, NOW);
    expect(found.counts.recent).toBe(2);
    expect(found.recent.map((fan) => fan.heldBy)).toEqual([
      { you: true, name: 'Moi', since: NOW.toISOString() },
    ]);
  });
});
