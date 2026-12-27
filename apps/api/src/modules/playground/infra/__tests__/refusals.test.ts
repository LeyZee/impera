import type { Verdict } from '@impera/contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import { DEFAULT_GUARD_SETTINGS, type CalibrationRecord, type RatedMoment } from '../../../agent/index';
import { NothingToRate, VoiceBankOwnerOnly } from '../../application/engine';
import { createMemoryReplayStore } from '../../application/replays';
import { createRefusals, isReplayVerdict, type ReplayPlayer } from '../refusals';
import type { PlaygroundTurn } from '../session';

/* Invented creator, fan and words. */
const MIA = '0199f2a0-0000-7000-8000-0000000000c1';
const OLD = '0199f2a0-0000-7000-8000-0000000000e1';
const NEW = '0199f2a0-0000-7000-8000-0000000000e2';
const VERSION = { voicePrompt: '9.9.9', voiceModel: 'grok-4.7' };
const OWNER = { userId: 'nora', mayFileExamples: true };
const MANAGER = { userId: 'paul', mayFileExamples: false };

const MOMENT: RatedMoment = {
  history: [
    { from: 'fan', text: 'Coucou' },
    { from: 'creator', text: 'Hey' },
    { from: 'fan', text: 'Tu fais quoi ce soir ?' },
  ],
  fanNotes: '',
  situation: {
    now: new Date('2026-10-17T18:00:00Z'),
    timeZone: 'Europe/Paris',
    relationshipStartedAt: new Date('2026-10-15T18:00:00Z'),
    spentCents: 0,
  },
};

const rating = (id: string, verdict: Verdict, more: Partial<CalibrationRecord> = {}): CalibrationRecord => ({
  id,
  creatorId: MIA,
  personaVersionId: OLD,
  sessionId: 's1',
  at: `2026-10-17T10:0${String(id.length)}:00.000Z`,
  version: VERSION,
  verdict,
  fanMessage: 'Tu fais quoi ce soir ?',
  bubbles: ['Je profite d’un moment de détente.'],
  moment: MOMENT,
  ...more,
});
const refused = (id: string): CalibrationRecord => rating(id, { kind: 'rejected', reason: 'sounds_ai' });

const written = (more: Partial<PlaygroundTurn> = {}): PlaygroundTurn => ({
  bubbles: ['Plaid et série', 'et toi ?'],
  violations: [],
  isBlocked: false,
  costUsd: 0.02,
  latencyMs: 10,
  isFallback: false,
  ...more,
});

describe('refusals answered again (ADR 0103 § 4)', () => {
  let records: CalibrationRecord[];
  let turns: (PlaygroundTurn | Error)[];
  let withdrawn: string[];
  let played: number;
  let clock: number;

  const player = (personaVersionId = NEW): ReplayPlayer => ({
    creatorId: MIA,
    personaVersionId,
    version: VERSION,
    guardSettings: DEFAULT_GUARD_SETTINGS,
    play: () => {
      played += 1;
      const turn = turns.shift() ?? written();
      return turn instanceof Error ? Promise.reject(turn) : Promise.resolve(turn);
    },
  });
  const build = () =>
    createRefusals({
      replays: createMemoryReplayStore(),
      records,
      store: { append: () => Promise.resolve(), list: () => Promise.resolve([]) },
      bank: {
        withdraw: (_creator, id) => {
          withdrawn.push(id);
          return Promise.resolve(true);
        },
      },
      usdPerEur: 1,
      now: () => new Date(Date.UTC(2026, 9, 18, 10, 0, (clock += 1))),
    });
  /** The replays run on after the answer: here, until none is being written. */
  const settle = async (refusals: ReturnType<typeof build>, who = player()) => {
    for (let n = 0; n < 50; n += 1) {
      const view = await refusals.view(who);
      if (!view.refusals.some((r) => r.state === 'writing')) return view;
      await Promise.resolve();
    }
    throw new Error('still writing');
  };
  const states = (view: { refusals: readonly { id: string; state: string }[] }) =>
    Object.fromEntries(view.refusals.map((r) => [r.id, r.state]));

  beforeEach(() => {
    records = [refused('a'), rating('bb', { kind: 'validated' }), refused('ccc')];
    turns = [];
    withdrawn = [];
    played = 0;
    clock = 0;
  });

  it('lists the refusals alone, newest first, with his last messages and what was refused', async () => {
    const view = await build().view(player());
    expect(view.refusals.map((r) => r.id)).toEqual(['ccc', 'a']);
    expect(view.refusals[0]).toMatchObject({
      reason: 'sounds_ai',
      state: 'ready',
      refused: ['Je profite d’un moment de détente.'],
      answer: null,
    });
    expect(view.refusals[0]?.moment.at(-1)?.text).toBe('Tu fais quoi ce soir ?');
  });

  it('pays for nothing while she has not changed, and sees a correction made since as a change', async () => {
    const refusals = build();
    const same = player(OLD);
    expect(states(await refusals.view(same))).toEqual({ a: 'unchanged', ccc: 'unchanged' });
    await refusals.replay(same, ['a', 'ccc'], OWNER);
    expect(played).toBe(0);

    records.push(rating('dddd', { kind: 'corrected', text: 'Coucou toi' }, { destination: 'voice_example' }));
    expect(states(await refusals.view(same))).toEqual({ a: 'ready', ccc: 'ready' });
  });

  it('answers each once however many clicks, then waits for a verdict', async () => {
    const refusals = build();
    const started = await Promise.all([
      refusals.replay(player(), ['a', 'ccc'], OWNER),
      refusals.replay(player(), ['a', 'ccc'], OWNER),
    ]);
    expect(states(started[0])).toEqual({ a: 'writing', ccc: 'writing' });
    const view = await settle(refusals);
    expect(played).toBe(2);
    expect(states(view)).toEqual({ a: 'to_judge', ccc: 'to_judge' });
    expect(view.refusals[0]?.answer).toEqual(['Plaid et série', 'et toi ?']);
    expect(view.replayCostEur).toBeCloseTo(0.02);
  });

  it('keeps those answered when one fails, and launches the failed one alone', async () => {
    turns = [written({ bubbles: [], isBlocked: true, voiceFailure: 'grok: down' }), written()];
    const refusals = build();
    await refusals.replay(player(), ['a', 'ccc'], OWNER);
    expect(states(await settle(refusals))).toEqual({ ccc: 'failed', a: 'to_judge' });
    await refusals.judge(player(), 'a', { kind: 'validated' }, OWNER);
    await refusals.replay(player(), ['a', 'ccc'], OWNER);
    // The same replay goes on: what it settled stays in view.
    expect(states(await settle(refusals))).toEqual({ ccc: 'to_judge', a: 'settled' });
    expect(played).toBe(3);

    turns = [new Error('unexpected')];
    records.push(refused('eeeee'));
    await refusals.replay(player(), ['eeeee'], OWNER);
    expect(states(await settle(refusals))['eeeee']).toBe('failed');
  });

  it('says « rien ne partirait » of an answer the guards stop, never its words', async () => {
    turns = [written({ isBlocked: true })];
    const refusals = build();
    await refusals.replay(player(), ['a'], OWNER);
    expect((await settle(refusals)).refusals.find((r) => r.id === 'a')?.answer).toEqual([]);
    const judged = await refusals.judge(player(), 'a', { kind: 'validated' }, OWNER);
    // Nothing written: nothing to learn from.
    expect(records.at(-1)?.verdict).toEqual({ kind: 'validated' });
    expect(judged.refusals.some((r) => r.isExample)).toBe(false);
  });

  it('makes « Oui » and the owner’s version examples of hers, and « Annuler » takes them back out', async () => {
    const refusals = build();
    await refusals.replay(player(), ['a', 'ccc'], OWNER);
    await settle(refusals);
    let view = await refusals.judge(player(), 'a', { kind: 'validated' }, OWNER);
    expect(view.refusals.find((r) => r.id === 'a')).toMatchObject({
      state: 'settled',
      isExample: true,
      correction: null,
    });
    view = await refusals.judge(player(), 'ccc', { kind: 'corrected', text: 'Rien, je t’attendais' }, OWNER);
    expect(view.refusals.find((r) => r.id === 'ccc')).toMatchObject({
      state: 'settled',
      isExample: true,
      correction: 'Rien, je t’attendais',
    });
    const filed = records.at(-1);
    expect(filed).toMatchObject({ destination: 'voice_example', personaVersionId: NEW });
    // Out of the rate: a replay never moves it.
    expect(filed !== undefined && isReplayVerdict(filed)).toBe(true);

    // Judged already, a second click changes nothing.
    await expect(refusals.judge(player(), 'ccc', { kind: 'validated' }, OWNER)).rejects.toThrow(
      NothingToRate,
    );
    await expect(refusals.undo(player(), 'ccc', MANAGER)).rejects.toThrow(VoiceBankOwnerOnly);
    view = await refusals.undo(player(), 'ccc', OWNER);
    expect(states(view)['ccc']).toBe('to_judge');
    expect(withdrawn).toHaveLength(1);
    expect(records.at(-1)).not.toHaveProperty('destination');
  });

  it('files nothing of a manager’s, nor what a hard guard stops, and says why', async () => {
    const refusals = build();
    await refusals.replay(player(), ['a', 'ccc'], OWNER);
    await settle(refusals);
    let view = await refusals.judge(player(), 'a', { kind: 'validated' }, MANAGER);
    expect(records.at(-1)).not.toHaveProperty('destination');
    expect(view.refusals.find((r) => r.id === 'a')).toMatchObject({ state: 'settled', isExample: false });
    view = await refusals.judge(player(), 'ccc', { kind: 'corrected', text: 'Je suis une IA' }, OWNER);
    const stopped = view.refusals.find((r) => r.id === 'ccc');
    expect(stopped?.isExample).toBe(false);
    expect(stopped?.exampleBlockedBy).toHaveLength(1);
  });

  it('keeps one refused again, with its new reason, until she changes once more', async () => {
    const refusals = build();
    await refusals.replay(player(), ['a', 'ccc'], OWNER);
    await settle(refusals);
    await refusals.judge(player(), 'ccc', { kind: 'validated' }, OWNER);
    const view = await refusals.judge(player(), 'a', { kind: 'rejected', reason: 'too_cold' }, OWNER);
    expect(states(view)).toEqual({ ccc: 'settled', a: 'refused' });
    expect(view.refusals.find((r) => r.id === 'a')?.reason).toBe('too_cold');
    // Another version of hers: the settled one leaves the list, the other can be tried again.
    expect(states(await refusals.view(player('0199f2a0-0000-7000-8000-0000000000e3')))).toEqual({
      a: 'ready',
    });
  });
});
