import { describe, expect, it } from 'vitest';

import { afterglowMove } from '../afterglow';
import { REFUSAL_SESSION_MS } from '../refusal';
import type { ScriptRun } from '../script-run';

const ENDED = new Date('2026-11-20T22:00:00Z');
const RUN: ScriptRun = {
  scriptRef: 'script-a',
  status: 'bought_out',
  steps: [],
  ignoredMessages: 0,
  startedAt: new Date('2026-11-20T21:00:00Z'),
  endedAt: ENDED,
};
const at = (
  herAnswersSince: number,
  facts: { run?: ScriptRun | null; held?: boolean; after?: number } = {},
) =>
  afterglowMove({
    now: new Date(ENDED.getTime() + (facts.after ?? 600_000)),
    run: facts.run === undefined ? RUN : facts.run,
    herAnswersSince,
    held: facts.held ?? false,
  });

describe('the end of an evening he took to its end (avenants du 04/12)', () => {
  it('debriefs, gives a rendezvous, says goodnight, then sleeps, one move per answer of hers', () => {
    expect(at(0)).toBeNull();
    expect(at(1)).toBe('debrief');
    expect(at(2)).toBe('rendezvous');
    expect(at(3)).toBe('goodnight');
    expect(at(4)).toBe('asleep');
    expect(at(9)).toBe('asleep');
  });

  it('only after a script bought to its end, in its session, and never when something else leads', () => {
    expect(at(1, { run: null })).toBeNull();
    expect(at(1, { run: { ...RUN, status: 'refused' } })).toBeNull();
    expect(at(1, { run: { ...RUN, endedAt: null } })).toBeNull();
    expect(at(1, { after: REFUSAL_SESSION_MS + 1 })).toBeNull();
    expect(at(1, { held: true })).toBeNull();
  });
});
