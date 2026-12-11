import { CreatorIdSchema, LyahCutsSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { lyahCuts, type LyahCutRow } from '../lyah-cuts';

const creatorId = CreatorIdSchema.parse('00000000-0000-4000-8000-000000000001');
const from = new Date('2026-12-09T17:00:00Z');
const to = new Date('2026-12-10T08:00:00Z');
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// Invented cuts (CLAUDE.md § 8 bis): codes of the contracts, no real sentence of a fan.
const row = (n: number, overrides: Partial<LyahCutRow>): LyahCutRow => ({
  kind: 'handoff',
  id: id(n),
  creatorId,
  conversationId: null,
  fanId: null,
  at: new Date(from.getTime() + n * 60_000),
  codes: ['guard'],
  fanText: null,
  verdict: null,
  ...overrides,
});

describe('lyahCuts', () => {
  it('lists the most recent first and counts every code of every cut, verdicts apart', () => {
    const result = lyahCuts({
      from,
      to,
      listedMax: 10,
      rows: [
        row(1, { codes: ['guard', 'guard_blocked', 'contact_info'], verdict: 'dumb' }),
        row(2, { codes: ['guard', 'guard_blocked', 'contact_info'], verdict: 'right' }),
        row(3, { kind: 'retry', codes: ['contact_info'] }),
        row(4, { kind: 'care', codes: ['self_harm'], fanText: 'un message inventé' }),
      ],
    });
    expect(LyahCutsSchema.parse(result)).toEqual(result);
    expect(result.cuts.map((cut) => cut.id)).toEqual([id(4), id(3), id(2), id(1)]);
    expect(result.truncated).toBe(false);
    expect(result.byCode).toEqual([
      { kind: 'handoff', code: 'contact_info', cuts: 2, dumb: 1, right: 1 },
      { kind: 'handoff', code: 'guard', cuts: 2, dumb: 1, right: 1 },
      { kind: 'handoff', code: 'guard_blocked', cuts: 2, dumb: 1, right: 1 },
      { kind: 'care', code: 'self_harm', cuts: 1, dumb: 0, right: 0 },
      { kind: 'retry', code: 'contact_info', cuts: 1, dumb: 0, right: 0 },
    ]);
  });

  it('lists at most the cap, and still counts the cuts left out', () => {
    const rows = Array.from({ length: 5 }, (_, n) => row(n + 1, {}));
    const result = lyahCuts({ from, to, rows, listedMax: 2 });
    expect(result.cuts.map((cut) => cut.id)).toEqual([id(5), id(4)]);
    expect(result.truncated).toBe(true);
    expect(result.byCode).toEqual([{ kind: 'handoff', code: 'guard', cuts: 5, dumb: 0, right: 0 }]);
  });

  it('keeps the contract’s bounds: codes once, cut, never empty; his text cut at 500', () => {
    const long = 'x'.repeat(80);
    const result = lyahCuts({
      from,
      to,
      listedMax: 10,
      rows: [row(1, { codes: ['guard', 'guard', '', long], fanText: 'y'.repeat(700) })],
    });
    expect(LyahCutsSchema.parse(result)).toEqual(result);
    expect(result.cuts[0]?.codes).toEqual(['guard', 'x'.repeat(64)]);
    expect(result.cuts[0]?.fanText).toHaveLength(500);
  });
});
