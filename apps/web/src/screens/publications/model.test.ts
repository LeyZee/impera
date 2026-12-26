import { CreatorIdSchema, type Publication, type PublicationsToday } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { nothingToReadLine, notWiredLine, placeOf, toReadLine, troubleOf, weekLine, whenOf } from './model';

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

/** The screen's no-break spaces read as spaces. */
const plain = (text: string): string => text.replace(/\u00a0/gu, ' ');

describe('whenOf', () => {
  it('reads tonight, today, tomorrow, then the day, with its hour', () => {
    expect(plain(whenOf('2026-12-04T19:00:00Z', ZONE, NOW))).toBe('ce soir 20 h');
    expect(plain(whenOf('2026-12-04T15:00:00Z', ZONE, NOW))).toBe('aujourd’hui 16 h');
    expect(plain(whenOf('2026-12-05T09:00:00Z', ZONE, NOW))).toBe('demain 10 h');
    expect(plain(whenOf('2026-12-06T09:00:00Z', ZONE, NOW))).toBe('dimanche 6 décembre 10 h');
  });
});

describe('troubleOf', () => {
  const failed: Publication = {
    ...at('2026-12-04T08:00:00Z'),
    state: 'failed',
    reason: 'Telegram a refusé le message',
  };
  const verdictOf = (reason: 'failed' | 'skipped', focusId: string | null): PublicationsToday['verdict'] => ({
    tone: 'urgent',
    reason,
    focusId,
    toReview: 0,
  });

  it('says a failure in red with its reason, and a post not sent in amber', () => {
    const one = troubleOf(view({ verdict: verdictOf('failed', failed.id), today: [failed] }), ZONE);
    expect(one?.tone).toBe('danger');
    expect(plain(one?.text ?? '')).toBe('Le post Telegram de Léa de 9 h n’a pas pu partir.');
    expect(one?.reason).toBe('Telegram a refusé le message');
    const skipped = { ...failed, state: 'skipped' as const, reason: null };
    const two = troubleOf(view({ verdict: verdictOf('skipped', failed.id), today: [skipped] }), ZONE);
    expect(two?.tone).toBe('warn');
    expect(plain(two?.text ?? '')).toBe('Rien n’est parti pour le post Telegram de Léa de 9 h.');
  });

  it('says a failure while another publication waits for a read soon, and counts several', () => {
    const soon: PublicationsToday['verdict'] = {
      tone: 'urgent',
      reason: 'leaves_soon_unread',
      focusId: null,
      toReview: 1,
    };
    const skipped = { ...failed, id: 'telegram:skipped', state: 'skipped' as const, reason: null };
    const one = troubleOf(view({ verdict: soon, today: [skipped, failed] }), ZONE);
    expect([one?.tone, plain(one?.text ?? '')]).toEqual([
      'danger',
      'Le post Telegram de Léa de 9 h n’a pas pu partir.',
    ]);
    expect(troubleOf(view({ verdict: soon, today: [skipped] }), ZONE)?.tone).toBe('warn');
    const other = { ...failed, id: 'telegram:other' };
    expect(troubleOf(view({ verdict: soon, today: [failed, other] }), ZONE)).toEqual({
      tone: 'danger',
      text: '2 publications n’ont pas pu partir aujourd’hui.',
      reason: 'Telegram a refusé le message',
    });
    expect(
      troubleOf(view({ verdict: soon, today: [failed, { ...other, reason: 'Session expirée' }] }), ZONE)
        ?.reason,
    ).toBeNull();
  });

  it('still says it when the post is not in the list, and nothing when all went out', () => {
    expect(troubleOf(view({ verdict: verdictOf('failed', null) }), ZONE)?.text).toBe(
      'Une publication n’a pas pu partir aujourd’hui.',
    );
    expect(troubleOf(view({}), ZONE)).toBeNull();
  });
});

describe('the answers', () => {
  it('counts what is to read', () => {
    expect(toReadLine(1)).toBe('Une publication part d’ici demain soir');
    expect(toReadLine(3)).toBe('3 publications partent d’ici demain soir');
  });

  it('tells nothing wired, nothing planned and all read apart', () => {
    const networks: PublicationsToday['networks'] = [{ network: 'telegram', wired: true }];
    expect(nothingToReadLine(view({}))).toBe('Aucune publication n’est encore branchée');
    expect(nothingToReadLine(view({ networks }))).toBe('Rien ne part d’ici demain soir');
    expect(nothingToReadLine(view({ networks, upcoming: [at('2026-12-04T19:00:00Z')] }))).toBe(
      'Tout est relu jusqu’à demain soir, une publication part seule',
    );
  });

  it('says how the week stands', () => {
    const waiting = at('2026-12-04T19:00:00Z');
    const sent: Publication = { ...waiting, state: 'sent' };
    expect(weekLine([waiting])).toBe('1 publication');
    expect(weekLine([waiting, sent])).toBe('2 publications, 1 déjà partie');
    expect(weekLine([sent, sent])).toBe('2 publications, toutes parties');
  });
});

describe('notWiredLine', () => {
  it('lists the networks not wired yet in one line, none when all are', () => {
    expect(
      notWiredLine([
        { network: 'reveal', wired: false },
        { network: 'x', wired: false },
        { network: 'telegram', wired: true },
      ]),
    ).toBe('X arrive ici dès que sa publication est branchée.');
    // Reveal comes by hand, as a release above.
    expect(
      notWiredLine([
        { network: 'reveal', wired: false },
        { network: 'telegram', wired: true },
      ]),
    ).toBeNull();
  });
});
