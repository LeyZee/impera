import type { MessageView } from '@impera/contracts';
import { MessageIdSchema, UserIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { isAgeMuted, stopText } from './AgeStop';
import { alertingOf } from './AlertContext';

// Invented messages (CLAUDE.md rule 8 bis).
const message = (n: number, direction: 'inbound' | 'outbound', at: string): MessageView => ({
  id: MessageIdSchema.parse(`0199f2a0-0000-7000-8000-00000000010${String(n)}`),
  direction,
  author: direction === 'inbound' ? 'fan' : 'ai',
  text: 'bulle',
  media: [],
  priceMinor: null,
  currency: null,
  isPaid: false,
  draftId: null,
  platformCreatedAt: at,
  touched: false,
  withdrawal: null,
});

describe('alertingOf (scene 6)', () => {
  it('circles his message written at that instant, never one of hers nor one after it', () => {
    const items = [
      message(1, 'inbound', '2026-12-03T20:10:00.000Z'),
      message(2, 'outbound', '2026-12-03T20:11:00.000Z'),
      message(3, 'inbound', '2026-12-03T20:12:00.000Z'),
      message(4, 'inbound', '2026-12-03T20:14:00.000Z'),
    ];
    expect(alertingOf(items, '2026-12-03T20:12:00.000Z')).toBe(items[2]?.id);
    expect(alertingOf(items, '2026-12-03T20:11:30.000Z')).toBe(items[0]?.id);
    expect(alertingOf(items, '2026-12-03T20:00:00.000Z')).toBeNull();
  });
});

describe('« Ne lui écris pas. »', () => {
  it('is red for a strong suspicion or a report, amber for a doubt, absent otherwise', () => {
    const since = '2026-12-03T20:12:30.000Z';
    expect(isAgeMuted({})).toBe(false);
    expect(stopText({ ageDisputed: { since, by: 'policy', strong: true } }).strong).toBe(true);
    expect(stopText({ ageDisputed: { since, by: 'human' } })).toMatchObject({ strong: false });
    expect(stopText({ ageDisputed: { since, by: 'human' } }).text).toContain('ni Lyah ni les chatteurs');
  });

  it('leaves the chatters writing on a mere suspicion, as the server does (ADR 0178 § 7)', () => {
    const since = '2026-12-03T20:12:30.000Z';
    const weak = { ageDisputed: { since, by: 'policy', weak: true } } as const;
    expect(isAgeMuted(weak)).toBe(false);
    expect(stopText(weak).strong).toBe(false);
    expect(stopText(weak).text).toContain('Un chatteur peut lui répondre');
    const report = {
      decidedAt: since,
      decidedBy: UserIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a1'),
    };
    expect(isAgeMuted({ ...weak, minorReport: report })).toBe(true);
  });
});
