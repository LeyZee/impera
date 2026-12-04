import { describe, expect, it } from 'vitest';

import type { ScriptRun } from '../script-run';
import { afterMediaApplies, afterMediaText, teaserOf, type StepTexts } from '../step-texts';

/** Invented texts of the agency (ADR 0010): never a real creator's words. */
const TEXTS: StepTexts = {
  teaser: '  Un petit indice inventé ',
  justAfter: 'Alors ?',
  unread: 'Tu dors ?',
  readNotBought: 'Je l’ai encore sur moi',
};

const AT = new Date('2026-12-04T20:00:00Z');
const run = (
  kind: 'paid' | 'free' | 'bridge',
  outcome: 'sent' | 'opened' | 'bought' | 'refused',
  status: ScriptRun['status'] = 'open',
): ScriptRun => ({
  scriptRef: 'script-demo',
  status,
  steps: [{ stepIndex: 1, kind, outcome, priceMinor: kind === 'paid' ? 900 : null, sentAt: AT, at: AT }],
  ignoredMessages: 0,
  startedAt: AT,
  endedAt: status === 'open' ? null : AT,
});

describe('the agency texts around a step (ADR 0112 § 4, § 9 bis)', () => {
  it('gives the teaser trimmed, and none when it is empty or not played', () => {
    expect(teaserOf(TEXTS)).toBe('Un petit indice inventé');
    expect(teaserOf({ ...TEXTS, teaser: '   ' })).toBeNull();
    expect(teaserOf(undefined)).toBeNull();
  });

  it('says « juste après » after any step, and nudges only a paid one', () => {
    expect(afterMediaText(TEXTS, 'just_after', 'unknown', false)).toBe('Alors ?');
    expect(afterMediaText(TEXTS, 'nudge', 'unknown', false)).toBeNull();
    expect(afterMediaText({ ...TEXTS, justAfter: '' }, 'just_after', 'unknown', true)).toBeNull();
  });

  it('nudges with « pas lu » or « lu, pas acheté » as he read it; not told, « lu, pas acheté » first', () => {
    expect(afterMediaText(TEXTS, 'nudge', 'unread', true)).toBe('Tu dors ?');
    expect(afterMediaText(TEXTS, 'nudge', 'read', true)).toBe('Je l’ai encore sur moi');
    expect(afterMediaText(TEXTS, 'nudge', 'unknown', true)).toBe('Je l’ai encore sur moi');
    expect(afterMediaText({ ...TEXTS, readNotBought: '' }, 'nudge', 'unknown', true)).toBe('Tu dors ?');
    expect(afterMediaText({ ...TEXTS, unread: '' }, 'nudge', 'unread', true)).toBeNull();
    expect(afterMediaText(undefined, 'nudge', 'read', true)).toBeNull();
  });

  it('applies only to his open run, on that script and step; a nudge only while the paid step waits', () => {
    const target = { scriptRef: 'script-demo', stepIndex: 1, trigger: 'nudge' as const };
    expect(afterMediaApplies(run('paid', 'sent'), target)).toEqual({ ok: true, paid: true });
    expect(afterMediaApplies(run('paid', 'opened'), target)).toEqual({ ok: true, paid: true });
    expect(afterMediaApplies(run('paid', 'bought'), target)).toEqual({ ok: false, reason: 'bought' });
    expect(afterMediaApplies(run('paid', 'refused'), target)).toEqual({ ok: false, reason: 'refused' });
    expect(afterMediaApplies(run('free', 'sent'), target)).toEqual({ ok: false, reason: 'not_paid' });
    expect(afterMediaApplies(run('paid', 'sent', 'stalled'), target)).toEqual({
      ok: false,
      reason: 'run_closed',
    });
    expect(afterMediaApplies(null, target)).toEqual({ ok: false, reason: 'run_closed' });
    expect(afterMediaApplies(run('paid', 'sent'), { ...target, stepIndex: 0 })).toEqual({
      ok: false,
      reason: 'run_moved',
    });
    expect(afterMediaApplies(run('paid', 'sent'), { ...target, scriptRef: 'other' })).toEqual({
      ok: false,
      reason: 'run_moved',
    });
    expect(afterMediaApplies(run('free', 'sent'), { ...target, trigger: 'just_after' })).toEqual({
      ok: true,
      paid: false,
    });
  });
});
