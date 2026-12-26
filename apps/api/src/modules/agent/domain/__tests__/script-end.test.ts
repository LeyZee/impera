import { describe, expect, it } from 'vitest';

import { isAbandon } from '../abandon';
import type { OfferContext } from '../policy';
import {
  applyScriptRunEvent,
  openScriptRun,
  type PlatformScriptView,
  type ScriptHistoryView,
  type ScriptRun,
  type ScriptRunEvent,
} from '../script-run';
import { scriptTurn, type ScriptTurnInput } from '../script-turn';
import { boughtOutNow } from '../turn-scripts';

const HOUR = 3_600_000;
const NOW = new Date('2026-11-12T21:00:00Z');
const BEFORE = new Date('2026-11-12T20:40:00Z');
const NEXT_DAY = new Date(NOW.getTime() + 24 * HOUR);

const step = (stepRef: string, kind: 'free' | 'paid' | 'bridge', priceMinor: number | null = null) => ({
  stepRef,
  kind,
  priceMinor,
  mediaRefs: kind === 'bridge' ? [] : [`media-${stepRef}`],
});

/** Made-up scripts and prices (ADR 0010): a teasing (0), two paid steps (1, 3) around a bridge (2), her thanks (4). */
const SCRIPT: PlatformScriptView = {
  scriptRef: 'script-thanks',
  moment: null,
  description: 'Soirée de démonstration',
  steps: [
    step('teasing', 'free'),
    step('first', 'paid', 1_500),
    step('bridge', 'bridge'),
    step('last', 'paid', 2_500),
    step('thanks', 'free'),
  ],
  mediaValidated: true,
  descriptionValidated: true,
  touchesLimits: false,
};
const OTHER: PlatformScriptView = {
  ...SCRIPT,
  scriptRef: 'script-other',
  steps: [step('other-teasing', 'free'), step('other-paid', 'paid', 1_500)],
};

const history = (sent: number[], bought: number[] = []): ScriptHistoryView => ({
  scripts: [{ scriptRef: SCRIPT.scriptRef, sentStepIndexes: sent, boughtStepIndexes: bought }],
});

const offerAt = (now: Date): OfferContext => ({
  now,
  lastOfferAt: null,
  desire: 80,
  fanAsksForPaid: false,
  hasNoBudget: false,
  risks: [],
  flags: { ageConfirmedAt: '2026-10-01T10:00:00Z' },
  limits: { cooldownHours: 10, minDesire: 70 },
  timeZone: 'Europe/Paris',
});

const turnAt = (now: Date, given: Partial<ScriptTurnInput>) =>
  scriptTurn({
    now,
    conversationRef: 'conv-demo',
    latest: null,
    catalogue: [SCRIPT, OTHER],
    history: { scripts: [] },
    moment: 'night',
    hotSession: true,
    brainPick: OTHER.scriptRef,
    offer: offerAt(now),
    careMode: false,
    reply: null,
    countsHisMessage: true,
    mayAct: true,
    ...given,
  });

function played(events: readonly ScriptRunEvent[]): ScriptRun {
  let run = openScriptRun(SCRIPT.scriptRef, BEFORE);
  for (const event of events) {
    const result = applyScriptRunEvent(run, SCRIPT, event);
    if (!result.ok) throw new Error(result.fault);
    run = result.run;
  }
  return run;
}

const sent = (stepIndex: number): ScriptRunEvent => ({ type: 'step_sent', stepIndex, at: BEFORE });
const bought = (stepIndex: number): ScriptRunEvent => ({ type: 'step_bought', stepIndex, at: BEFORE });
const teased = played([sent(0)]);
const oneBought = played([sent(0), sent(1), bought(1)]);
const lastWaiting = played([sent(0), sent(1), bought(1), sent(2), sent(3)]);
const lastBought = played([sent(0), sent(1), bought(1), sent(2), sent(3), bought(3)]);
const thanked = played([sent(0), sent(1), bought(1), sent(2), sent(3), bought(3), sent(4)]);

describe('her thanks after the last step he bought', () => {
  it('sends them at his next message, though his desire fell', () => {
    const turn = turnAt(NOW, {
      latest: lastBought,
      history: history([0, 1, 2, 3], [1, 3]),
      hotSession: false,
    });
    expect(turn.decision).toMatchObject({ kind: 'send_step', step: { stepIndex: 4, priceMinor: null } });
    // The moment itself: he took the script to its end.
    expect(boughtOutNow(turn)).toBe(true);
  });

  it('sends them when he says he came, his purchase seen at this very message included', () => {
    for (const latest of [lastBought, lastWaiting]) {
      const turn = turnAt(NOW, { latest, history: history([0, 1, 2, 3], [1, 3]), heCame: true });
      expect(turn.decision).toMatchObject({ kind: 'send_step', step: { stepIndex: 4 } });
      expect(turn.moved?.run.status).toBe('open');
    }
  });

  it('never sends them to one who came before the end: her words only', () => {
    const waiting = turnAt(NOW, {
      latest: lastWaiting,
      history: history([0, 1, 2, 3], [1]),
      heCame: true,
    });
    expect(waiting.decision).toEqual({ kind: 'end', status: 'stalled' });
    const half = turnAt(NOW, { latest: oneBought, history: history([0, 1], [1]), heCame: true });
    expect(half.decision).toEqual({ kind: 'end', status: 'stalled' });
  });

  it('holds them in care, when he is not free, and when something else answers him', () => {
    const base = { latest: lastBought, history: history([0, 1, 2, 3], [1, 3]), heCame: true } as const;
    expect(turnAt(NOW, { ...base, careMode: true }).decision.kind).toBe('none');
    expect(turnAt(NOW, { ...base, mayAct: false }).decision).toEqual({ kind: 'none', reason: 'held' });
    expect(turnAt(NOW, { ...base, availability: 'no' }).decision.kind).toBe('wait');
  });

  it('never sends them another day: the run is over, taken to its end', () => {
    const turn = turnAt(NEXT_DAY, { latest: lastBought, history: history([0, 1, 2, 3], [1, 3]) });
    expect(turn.followed?.run).toMatchObject({ status: 'bought_out', endedAt: BEFORE });
    expect(turn.decision).not.toMatchObject({ kind: 'send_step' });
    // An evening of yesterday: his desire of today is his own.
    expect(boughtOutNow(turn)).toBe(false);
  });
});

describe('a script that ends on a free step closes its run', () => {
  it('ends it at his next message once Reveal lists that step, the evening ended when it went', () => {
    const turn = turnAt(NOW, { latest: thanked, history: history([0, 1, 2, 3, 4], [1, 3]) });
    expect(turn.moved?.run).toMatchObject({ status: 'bought_out', endedAt: BEFORE });
    expect(turn.moved?.events).toEqual([{ type: 'script_ended' }]);
    expect(boughtOutNow(turn)).toBe(false);
  });

  it('decides it again when Reveal does not list it: it never left', () => {
    const turn = turnAt(NOW, { latest: thanked, history: history([0, 1, 2, 3], [1, 3]) });
    expect(turn.decision).toMatchObject({ kind: 'send_step', step: { stepIndex: 4 } });
  });

  it('lets another script open another day', () => {
    const over = turnAt(NOW, { latest: thanked, history: history([0, 1, 2, 3, 4], [1, 3]) }).moved?.run;
    const turn = turnAt(NEXT_DAY, { latest: over ?? null, history: history([0, 1, 2, 3, 4], [1, 3]) });
    expect(turn.decision).toMatchObject({ kind: 'start', step: { scriptRef: OTHER.scriptRef } });
  });
});

describe('an open run never resumes another evening (ADR 0098 § 12)', () => {
  it('ends a run left after a free step, hot or not, and frees him for another script', () => {
    for (const hotSession of [true, false]) {
      const turn = turnAt(NEXT_DAY, { latest: teased, history: history([0]), hotSession });
      expect(turn.followed?.run).toMatchObject({ status: 'stalled', endedAt: BEFORE });
      expect(turn.decision).not.toMatchObject({ kind: 'send_step' });
    }
    const hot = turnAt(NEXT_DAY, { latest: teased, history: history([0]) });
    expect(hot.decision).toMatchObject({ kind: 'start', step: { scriptRef: OTHER.scriptRef } });
  });

  it('ends a run left after a purchase, its next paid step never offered the next day', () => {
    const turn = turnAt(NEXT_DAY, { latest: oneBought, history: history([0, 1], [1]) });
    expect(turn.followed?.run.status).toBe('stalled');
    expect(turn.decision.kind).not.toBe('send_step');
  });

  it('keeps it open the same evening while his desire is low', () => {
    const turn = turnAt(NOW, { latest: teased, history: history([0]), hotSession: false });
    expect(turn.decision).toEqual({ kind: 'none', reason: 'cold_session' });
    expect(turn.moved).toBeNull();
  });

  it('ends a run whose script left her catalogue, a paid step waiting or not', () => {
    for (const latest of [teased, lastWaiting]) {
      const same = turnAt(NOW, { catalogue: [OTHER], latest });
      expect(same.decision).toEqual({ kind: 'none', reason: 'no_script' });
      expect(same.moved).toBeNull();
      const later = turnAt(NEXT_DAY, { catalogue: [OTHER], latest, history: history([0, 1, 2, 3], [1]) });
      expect(later.followed?.run).toMatchObject({ status: 'stalled', endedAt: BEFORE });
      expect(later.decision).toMatchObject({ kind: 'start', step: { scriptRef: OTHER.scriptRef } });
    }
  });

  it('holds against him no paid step Reveal never listed: its send failed, he did not leave it', () => {
    const gone = { catalogue: [OTHER], latest: lastWaiting };
    const failed = turnAt(NEXT_DAY, { ...gone, history: history([0, 1, 2], [1]) }).followed?.run;
    expect(failed?.steps.at(-1)?.stepIndex).toBe(2);
    expect(failed === undefined || isAbandon(failed)).toBe(false);
    const left = turnAt(NEXT_DAY, { ...gone, history: history([0, 1, 2, 3], [1]) }).followed?.run;
    expect(left !== undefined && isAbandon(left)).toBe(true);
  });
});
