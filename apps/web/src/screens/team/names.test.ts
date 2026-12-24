import { SenderLabelRowSchema, TeamMemberIdSchema, type SenderLabelRow } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { mergeNames, namesLine } from './names';

/* Invented names only (ADR 0010). */
const MEMBER = TeamMemberIdSchema.parse('0192f3a0-0000-7000-8000-000000000051');
const row = (senderLabel: string, messages: number, lastAt: string, patch: object = {}): SenderLabelRow =>
  SenderLabelRowSchema.parse({
    platform: 'reveal',
    senderLabel,
    messages,
    lastAt,
    links: [],
    attribution: { kind: 'unattributed', reason: 'unknown_label' },
    ...patch,
  });

describe('the names on the messages (ADR 0170 § 7)', () => {
  it('counts a name that writes for two creators once, the most recent first, on this platform only', () => {
    const names = mergeNames(
      [
        [row('Nom A', 4, '2026-12-20T10:00:00Z')],
        [
          row('Nom B', 1, '2026-12-21T10:00:00Z', { attribution: { kind: 'chatter', memberId: MEMBER } }),
          row('Nom A', 3, '2026-12-22T10:00:00Z'),
          row('Nom C', 1, '2026-12-19T10:00:00Z', {
            attribution: { kind: 'unattributed', reason: 'set_aside' },
          }),
          row('Nom D', 9, '2026-12-23T10:00:00Z', { platform: 'instagram' }),
        ],
      ],
      'reveal',
    );
    expect(names.map((one) => [one.name, one.messages, one.state])).toEqual([
      ['Nom A', 7, 'unknown'],
      ['Nom B', 1, 'known'],
      ['Nom C', 1, 'aside'],
    ]);
  });

  it('says how much it writes and when it last did', () => {
    const now = new Date('2026-12-23T20:00:00Z');
    const say = (messages: number, lastAt: string): string => {
      const [name] = mergeNames([[row('Nom A', messages, lastAt)]], 'reveal');
      if (name === undefined) throw new Error('no name');
      return namesLine(name, 'Europe/Paris', now);
    };
    expect(say(214, '2026-12-22T10:00:00Z')).toBe('214 messages, le dernier hier');
    expect(say(36, '2026-12-20T10:00:00Z')).toBe('36 messages, le dernier dimanche');
    expect(say(2, '2026-12-01T10:00:00Z')).toBe('2 messages, le dernier le 1er décembre');
    expect(say(2, '2025-12-01T10:00:00Z')).toBe('2 messages, le dernier le 1er décembre 2025');
    expect(say(1, '2026-12-23T10:00:00Z')).toBe('1 message, aujourd’hui');
  });
});
