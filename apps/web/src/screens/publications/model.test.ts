import { CreatorIdSchema, type Publication, type PublicationsToday } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { groupOf, grouped, notWiredLine, placeOf, verdictWords } from './model';

/* Invented creators and posts (ADR 0010). */
const ZONE = 'Europe/Paris';
const at = (iso: string): Publication => ({
  id: `telegram:${iso}`,
  source: { kind: 'telegram_channel_post', postId: '0199f2a0-0000-7000-8000-00000000aa01' },
  creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000001'),
  creatorName: 'Léa',
  network: 'telegram',
  kind: 'channel_post',
  at: iso,
  day: iso.slice(0, 10),
  state: 'to_review',
  text: null,
  thumbnail: null,
  reused: false,
  reviewedBy: null,
  reason: null,
});

// Thursday 4 December 2026, 15 h in Paris.
const NOW = new Date('2026-12-04T14:00:00Z');

const view = (extra: Partial<PublicationsToday>): PublicationsToday => ({
  verdict: { tone: 'calm', reason: 'all_read', focusId: null, toReview: 0 },
  toReview: [],
  upcoming: [],
  today: [],
  networks: [],
  ...extra,
});

describe('placeOf', () => {
  it('names the network and the type, X alone for its post', () => {
    expect(placeOf({ network: 'telegram', kind: 'channel_post' })).toBe('Telegram · canal');
    expect(placeOf({ network: 'reveal', kind: 'story' })).toBe('Reveal · story');
    expect(placeOf({ network: 'x', kind: 'post' })).toBe('X');
  });
});

describe('groupOf', () => {
  it('reads tonight, today, tomorrow, then the day', () => {
    expect(groupOf('2026-12-04T19:00:00Z', ZONE, NOW)).toBe('Ce soir');
    expect(groupOf('2026-12-04T15:00:00Z', ZONE, NOW)).toBe('Aujourd’hui');
    expect(groupOf('2026-12-05T09:00:00Z', ZONE, NOW)).toBe('Demain');
    expect(groupOf('2026-12-06T09:00:00Z', ZONE, NOW)).toBe('Dimanche 6 décembre');
  });

  it('keeps the order and groups the neighbours', () => {
    const groups = grouped(
      [at('2026-12-04T19:00:00Z'), at('2026-12-04T20:00:00Z'), at('2026-12-05T09:00:00Z')],
      ZONE,
      NOW,
    );
    expect(groups.map((group) => [group.label, group.publications.length])).toEqual([
      ['Ce soir', 2],
      ['Demain', 1],
    ]);
  });
});

describe('verdictWords', () => {
  it('names the creator and the hour of what leaves soon unread', () => {
    const soon = at('2026-12-04T16:30:00Z');
    const words = verdictWords(
      view({
        verdict: { tone: 'urgent', reason: 'leaves_soon_unread', focusId: soon.id, toReview: 3 },
        toReview: [soon, at('2026-12-04T19:00:00Z'), at('2026-12-05T09:00:00Z')],
      }),
      ZONE,
    );
    expect(words).toEqual({
      tone: 'bad',
      text: 'Personne n’a encore relu le post Telegram de Léa, qui part à 17 h 30.',
      sub: 'Sans relecture, la publication part quand même à son heure. 2 autres publications à relire d’ici demain soir.',
    });
  });

  it('says a failure with its reason', () => {
    const failed = {
      ...at('2026-12-04T08:00:00Z'),
      state: 'failed' as const,
      reason: 'Telegram a refusé le message',
    };
    expect(
      verdictWords(
        view({
          verdict: { tone: 'urgent', reason: 'failed', focusId: failed.id, toReview: 0 },
          today: [failed],
        }),
        ZONE,
      ),
    ).toEqual({
      tone: 'bad',
      text: 'Le post Telegram de Léa de 9 h n’a pas pu partir.',
      sub: 'Telegram a refusé le message',
    });
  });

  it('counts what waits further ahead, in amber', () => {
    const later = at('2026-12-05T09:00:00Z');
    expect(
      verdictWords(
        view({
          verdict: { tone: 'warning', reason: 'unread_ahead', focusId: later.id, toReview: 1 },
          toReview: [later],
        }),
        ZONE,
      ).text,
    ).toBe('1 publication à relire d’ici demain soir.');
  });

  it('is calm, with what leaves read already', () => {
    expect(verdictWords(view({ upcoming: [at('2026-12-04T19:00:00Z')] }), ZONE)).toEqual({
      tone: 'ok',
      text: 'Tout est prêt jusqu’à demain soir.',
      sub: 'Rien à relire. 1 publication part seule, déjà relue.',
    });
  });
});

describe('notWiredLine', () => {
  it('lists the networks not wired yet in one line, none when all are', () => {
    expect(
      notWiredLine([
        { network: 'reveal', wired: false },
        { network: 'telegram', wired: true },
      ]),
    ).toBe('Reveal arrive ici dès que sa publication est branchée.');
    expect(notWiredLine([{ network: 'telegram', wired: true }])).toBeNull();
  });
});
