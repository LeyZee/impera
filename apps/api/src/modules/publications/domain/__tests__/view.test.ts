import { CreatorIdSchema, type Publication } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { mondayOf, todayOf, verdictOf, weekOf, weeksAhead } from '../view';

/* Invented creators and posts (ADR 0010). */
const LEA = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000001');
const NINA = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000002');
const ZONES = new Map([
  [LEA, 'Europe/Paris'],
  [NINA, 'Europe/Paris'],
]);

let next = 0;
function publication(at: string, state: Publication['state'], extra: Partial<Publication> = {}): Publication {
  next += 1;
  return {
    id: `telegram:${String(next).padStart(4, '0')}`,
    source: { kind: 'telegram_channel_post', postId: '0199f2a0-0000-7000-8000-00000000aa01' },
    creatorId: LEA,
    creatorName: 'Léa',
    network: 'telegram',
    kind: 'channel_post',
    at,
    day: at.slice(0, 10),
    state,
    text: 'Ce soir je teste une nouvelle tenue',
    thumbnail: null,
    reused: false,
    reviewedBy: null,
    reason: null,
    ...extra,
  };
}

// Thursday 4 December 2026, 15 h in Paris.
const NOW = new Date('2026-12-04T14:00:00Z');

describe('mondayOf', () => {
  it('names a week by its Monday, any day of it', () => {
    expect(mondayOf('2026-12-04')).toBe('2026-11-30');
    expect(mondayOf('2026-11-30')).toBe('2026-11-30');
    expect(mondayOf('2026-12-06')).toBe('2026-11-30');
    expect(mondayOf('2026-12-07')).toBe('2026-12-07');
  });
});

describe('weeksAhead', () => {
  it('reads one week while the window stays in it', () => {
    expect(weeksAhead(NOW, 'Europe/Paris')).toEqual(['2026-11-30']);
  });

  it('reads the next week too when the window reaches it (Saturday evening)', () => {
    expect(weeksAhead(new Date('2026-12-05T19:00:00Z'), 'Europe/Paris')).toEqual([
      '2026-11-30',
      '2026-12-07',
    ]);
  });
});

describe('verdictOf', () => {
  it('is red when an unread publication leaves within three hours', () => {
    const soon = publication('2026-12-04T16:30:00.000Z', 'to_review');
    expect(verdictOf([soon], [], NOW)).toEqual({
      tone: 'urgent',
      reason: 'leaves_soon_unread',
      focusId: soon.id,
      toReview: 1,
    });
  });

  it('is red when a publication failed today, nothing unread being near', () => {
    const later = publication('2026-12-05T18:00:00.000Z', 'to_review');
    const failed = publication('2026-12-04T09:00:00.000Z', 'failed', {
      reason: 'Telegram a refusé le message',
    });
    expect(verdictOf([later], [failed], NOW)).toMatchObject({
      tone: 'urgent',
      reason: 'failed',
      focusId: failed.id,
    });
  });

  it('is amber when what waits for a read leaves later', () => {
    const later = publication('2026-12-05T18:00:00.000Z', 'to_review');
    expect(verdictOf([later], [], NOW)).toMatchObject({
      tone: 'warning',
      reason: 'unread_ahead',
      toReview: 1,
    });
  });

  it('is amber when a publication was skipped today and nothing waits', () => {
    const skipped = publication('2026-12-04T09:00:00.000Z', 'skipped');
    expect(verdictOf([], [skipped], NOW)).toMatchObject({ tone: 'warning', reason: 'skipped' });
  });

  it('is calm when everything is read', () => {
    expect(verdictOf([], [], NOW)).toEqual({ tone: 'calm', reason: 'all_read', focusId: null, toReview: 0 });
  });
});

describe('todayOf', () => {
  it('keeps the window ahead, the nearest first, and what left today', () => {
    const tomorrow = publication('2026-12-05T18:00:00.000Z', 'to_review', {
      creatorId: NINA,
      creatorName: 'Nina',
    });
    const tonight = publication('2026-12-04T20:00:00.000Z', 'to_review');
    const read = publication('2026-12-04T19:00:00.000Z', 'reviewed', { reviewedBy: 'Charles' });
    const tooFar = publication('2026-12-07T18:00:00.000Z', 'to_review');
    const past = publication('2026-12-04T12:00:00.000Z', 'to_review');
    const sent = publication('2026-12-04T08:00:00.000Z', 'sent');
    const sentYesterday = publication('2026-12-03T18:00:00.000Z', 'sent');
    const removed = publication('2026-12-04T21:00:00.000Z', 'removed');

    const view = todayOf([tomorrow, tonight, read, tooFar, past, sent, sentYesterday, removed], NOW, ZONES, [
      'telegram',
    ]);

    expect(view.toReview.map((one) => one.id)).toEqual([tonight.id, tomorrow.id]);
    expect(view.upcoming.map((one) => one.id)).toEqual([read.id]);
    expect(view.today.map((one) => one.id)).toEqual([sent.id]);
    expect(view.verdict).toMatchObject({ tone: 'warning', focusId: tonight.id, toReview: 2 });
    expect(view.networks).toEqual([
      { network: 'reveal', wired: false },
      { network: 'instagram', wired: false },
      { network: 'x', wired: false },
      { network: 'telegram', wired: true },
    ]);
  });
});

describe('weekOf', () => {
  it('lists every publication of the week by hour, removed ones included', () => {
    const b = publication('2026-12-02T18:00:00.000Z', 'removed');
    const a = publication('2026-12-01T09:00:00.000Z', 'sent');
    expect(weekOf([b, a]).map((one) => one.id)).toEqual([a.id, b.id]);
  });
});
