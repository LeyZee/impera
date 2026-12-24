import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { err, ok } from '@impera/contracts';
import {
  createInMemoryCallLog,
  type FanSimulationGateway,
  type FanSimulationOutput,
  type LlmCallLog,
  type LlmGateway,
} from '@impera/llm';
import { describe, expect, it, vi } from 'vitest';

import { readPersonaFile, type PersonaForModels } from '../../../../agent/index';
import { createFanSimRunner, type FanSimRunnerDeps, type FanSimStart, type FanSimView } from '../remote';

/* Everything here is invented (ADR 0010): the demo persona, the fans and the catalogue of `evals/fans`. */
const ROOT = fileURLToPath(new URL('../../../../../../../../', import.meta.url));
const read = (path: string): string => readFileSync(`${ROOT}${path}`, 'utf8');
const PERSONA: PersonaForModels = readPersonaFile(read('personas/demo/v0.7.0.yaml'), 'Elena', '2026-12-10');
const SHEET = read('evals/fans/julien.yaml');
const CATALOGUE = read('evals/fans/catalogue.yaml');

const START: FanSimStart = {
  userId: 'owner-invented',
  creatorId: 'creator-invented',
  grantId: 'grant-a',
  fanSheet: SHEET,
  catalogue: CATALOGUE,
  rubric: null,
  days: 1,
  capEur: 10,
  naturalForm: true,
  ageTwoLevels: true,
};

const OUT: FanSimulationOutput = {
  messages: ['salut toi'],
  journal: 'il hésite',
  desireDelta: 0,
  trustDelta: 0,
  annoyanceDelta: 0,
  feltBot: false,
  feltWallet: false,
  feltUnderstood: false,
  wantsToBuy: false,
};

const meta = {
  provider: 'xai',
  model: 'grok-4.7',
  isFallback: false,
  latencyMs: 1,
  costUsd: 0,
  promptHash: 'h',
} as const;

/** Her side faked: brain and voice answer, each answer different so no guard sees a repeat. */
function fakeHer(): LlmGateway {
  let count = 0;
  const unused = (): Promise<never> => Promise.reject(new Error('not used'));
  return {
    sense: unused,
    transcribe: unused,
    describeTrendCaptures: unused,
    describeDrop: unused,
    channelPost: unused,
    instagramComment: unused,
    proposeCaptions: unused,
    writeRelease: unused,
    writeScriptTexts: unused,
    summarizeScript: unused,
    identifyScript: unused,
    readCard: unused,
    writeMemory: unused,
    judge: unused,
    confirmGuards: unused,
    testConnection: unused,
    promptHashes: { creatorDrop: 'd', scriptSummary: 's', scriptIdentity: 'i' },
    health: () => {
      throw new Error('not used');
    },
    brain: () =>
      Promise.resolve(
        ok({
          output: {
            intent: 'small_talk',
            sentiment: 'positive',
            factsProposed: [],
            kycMissing: [],
            risks: [],
            action: 'reply',
            replyBrief: 'Lui répondre.',
            toneHints: [],
          },
          meta,
        }),
      ),
    voice: () => {
      count += 1;
      const words = ['soleil', 'piano', 'montagne', 'orage', 'cerise', 'voyage', 'lanterne', 'marée'];
      return Promise.resolve(
        ok({
          output: { bubbles: [`Réponse ${words[count % words.length] ?? ''} numéro ${String(count)}`] },
          meta,
        }),
      );
    },
  };
}

interface Bench {
  readonly deps: FanSimRunnerDeps;
  readonly serverLog: LlmCallLog;
  readonly clock: { at: Date };
  readonly fanCalls: () => number;
  readonly judgeCalls: () => number;
}

/** A runner on fakes: each call of the fan costs `fanUsd`, journaled as the real gateway does. */
function bench(
  options: {
    readonly reserveEur?: number | null;
    readonly perDay?: number | null;
    readonly fanUsd?: number;
    readonly late?: () => number | null;
    readonly persona?: PersonaForModels | null;
  } = {},
): Bench {
  const clock = { at: new Date('2026-12-10T10:00:00.000Z') };
  const now = (): Date => clock.at;
  const serverLog = createInMemoryCallLog();
  const startsByDay = new Map<string, number>();
  let fanCalls = 0;
  let judgeCalls = 0;
  const deps: FanSimRunnerDeps = {
    serverLog,
    dailyCapEur: () => 25,
    gateways: ({ runLog }) => {
      const fan: FanSimulationGateway = {
        simulateFan: () => {
          fanCalls += 1;
          runLog.append({
            at: now(),
            role: 'judge',
            provider: 'google',
            model: 'm',
            promptHash: 'h',
            outcome: 'ok',
            latencyMs: 1,
            isFallback: false,
            costUsd: options.fanUsd ?? 0.001,
          });
          return Promise.resolve(
            ok({
              output: OUT,
              meta: { provider: 'google', model: 'm', latencyMs: 1, isFallback: false, promptHash: 'h' },
            }),
          );
        },
        judgeRelationship: () => Promise.reject(new Error('the judge is the other gateway')),
      };
      const judge: FanSimulationGateway = {
        simulateFan: () => Promise.reject(new Error('the fan is the other gateway')),
        judgeRelationship: () => {
          judgeCalls += 1;
          return Promise.resolve(err({ code: 'all_models_failed', attempts: [] }));
        },
      };
      return { voice: fakeHer(), fan, judge };
    },
    personaOf: () => Promise.resolve(options.persona === undefined ? PERSONA : options.persona),
    settings: () => ({
      reserveEur: options.reserveEur === undefined ? 5 : options.reserveEur,
      perDay: options.perDay === undefined ? 3 : options.perDay,
    }),
    reserveDailySlot: (_userId, day, limit) => {
      const starts = startsByDay.get(day) ?? 0;
      if (starts >= limit) return Promise.resolve(false);
      startsByDay.set(day, starts + 1);
      return Promise.resolve(true);
    },
    workerLateSeconds: () => Promise.resolve(options.late === undefined ? 0 : options.late()),
    onError: (error) => {
      throw error;
    },
    now,
    sleep: (ms) => {
      clock.at = new Date(clock.at.getTime() + ms);
      return Promise.resolve();
    },
  };
  return { deps, serverLog, clock, fanCalls: () => fanCalls, judgeCalls: () => judgeCalls };
}

async function finished(get: () => FanSimView | null): Promise<FanSimView> {
  return vi.waitFor(
    () => {
      const view = get();
      if (view === null || view.state === 'running') throw new Error('still running');
      return view;
    },
    { timeout: 10_000, interval: 5 },
  );
}

/** A day already spent by the agency's other calls, in euros (1.1 dollar a euro, the code's rate). */
function spent(log: LlmCallLog, eur: number, at: Date): void {
  log.append({
    at,
    role: 'voice',
    provider: 'xai',
    model: 'grok-4.7',
    promptHash: 'h',
    outcome: 'ok',
    latencyMs: 1,
    isFallback: false,
    costUsd: eur * 1.1,
  });
}

describe('the simulated fans on the server (ADR 0172, avenant du 10/12/2026)', () => {
  it('refuses while the reserve for her real fans or the runs a day are not set', async () => {
    expect(await createFanSimRunner(bench({ reserveEur: null }).deps).start(START)).toEqual({
      ok: false,
      refusal: 'fan_sim_off',
    });
    expect(await createFanSimRunner(bench({ perDay: null }).deps).start(START)).toEqual({
      ok: false,
      refusal: 'fan_sim_off',
    });
  });

  it('refuses while what is left of today’s cap is not above the reserve', async () => {
    const b = bench({ reserveEur: 10 });
    spent(b.serverLog, 16, b.clock.at);
    expect(await createFanSimRunner(b.deps).start(START)).toEqual({ ok: false, refusal: 'fan_sim_reserve' });
  });

  it('refuses texts it cannot read, and a creator without persona', async () => {
    const runner = createFanSimRunner(bench().deps);
    expect(await runner.start({ ...START, fanSheet: 'id: [' })).toEqual({
      ok: false,
      refusal: 'sheet_invalid',
    });
    expect(await runner.start({ ...START, catalogue: 'scripts: 3' })).toEqual({
      ok: false,
      refusal: 'catalogue_invalid',
    });
    expect(await runner.start({ ...START, rubric: 'pas un prompt' })).toEqual({
      ok: false,
      refusal: 'rubric_invalid',
    });
    expect(await createFanSimRunner(bench({ persona: null }).deps).start(START)).toEqual({
      ok: false,
      refusal: 'persona_missing',
    });
  });

  it('plays one at a time, the runs a day counted', async () => {
    const runner = createFanSimRunner(bench({ perDay: 1 }).deps);
    const [first, second] = await Promise.all([runner.start(START), runner.start(START)]);
    expect(first.ok).toBe(true);
    expect(second).toEqual({ ok: false, refusal: 'fan_sim_busy' });
    if (!first.ok) throw new Error('refused');
    await finished(() => runner.get(first.runId, START.grantId));
    expect(await runner.start(START)).toEqual({ ok: false, refusal: 'fan_sim_daily_limit' });
  });

  it('takes the next place at Paris midnight, while it is still the previous day in UTC', async () => {
    const b = bench({ perDay: 1 });
    b.clock.at = new Date('2026-06-10T21:59:59Z');
    const runner = createFanSimRunner(b.deps);
    const first = await runner.start(START);
    if (!first.ok) throw new Error('refused');
    await finished(() => runner.get(first.runId, START.grantId));
    expect(await runner.start(START)).toEqual({ ok: false, refusal: 'fan_sim_daily_limit' });
    b.clock.at = new Date('2026-06-10T22:00:00Z');
    const second = await runner.start(START);
    if (!second.ok) throw new Error('refused');
    await finished(() => runner.get(second.runId, START.grantId));
  });

  it('fails closed before any model is called when it cannot reserve a place', async () => {
    const b = bench();
    const onError = vi.fn();
    const error = new Error('database unavailable');
    const runner = createFanSimRunner({
      ...b.deps,
      reserveDailySlot: () => Promise.reject(error),
      onError,
    });
    expect(await runner.start(START)).toEqual({ ok: false, refusal: 'unavailable' });
    expect(b.fanCalls()).toBe(0);
    expect(onError).toHaveBeenCalledWith(error);
  });

  it('gives the result to the access that started it only, and forgets it after a day', async () => {
    const b = bench();
    const runner = createFanSimRunner(b.deps);
    const started = await runner.start(START);
    if (!started.ok) throw new Error('refused');
    const view = await finished(() => runner.get(started.runId, START.grantId));
    expect(view).toMatchObject({ state: 'done', stopReason: null, fanId: 'julien', day: 1 });
    expect(view.files?.conversation).toContain('salut toi');
    expect(view.files?.judgment).toBeNull();
    expect(b.judgeCalls()).toBe(1);
    // Her calls and the fan's count on the server's journal: the daily cap is one for all.
    expect(b.serverLog.since(new Date(0))).toHaveLength(b.fanCalls());
    expect(runner.get(started.runId, 'grant-b')).toBeNull();
    b.clock.at = new Date(b.clock.at.getTime() + 24 * 60 * 60_000 + 1);
    expect(runner.get(started.runId, START.grantId)).toBeNull();
  });

  it('stops at the run’s cap, without the judge', async () => {
    const b = bench({ fanUsd: 4.4 });
    const runner = createFanSimRunner(b.deps);
    const started = await runner.start({ ...START, capEur: 10 });
    if (!started.ok) throw new Error('refused');
    const view = await finished(() => runner.get(started.runId, START.grantId));
    expect(view).toMatchObject({ state: 'stopped', stopReason: 'run_cap_reached' });
    expect(b.fanCalls()).toBe(3);
    expect(view.spentEur).toBe(12);
    expect(b.judgeCalls()).toBe(0);
  });

  it('never spends past the code’s cap of a run, whatever is asked', async () => {
    const b = bench({ fanUsd: 4.4, reserveEur: 0 });
    const runner = createFanSimRunner(b.deps);
    const started = await runner.start({ ...START, capEur: 100 });
    if (!started.ok) throw new Error('refused');
    const view = await finished(() => runner.get(started.runId, START.grantId));
    expect(view).toMatchObject({ state: 'stopped', stopReason: 'run_cap_reached', spentEur: 16 });
    expect(b.fanCalls()).toBe(4);
  });

  it('stops before her real fans’ reserve is reached', async () => {
    const b = bench({ reserveEur: 20, fanUsd: 2.2 });
    const runner = createFanSimRunner(b.deps);
    const started = await runner.start(START);
    if (!started.ok) throw new Error('refused');
    const view = await finished(() => runner.get(started.runId, START.grantId));
    expect(view).toMatchObject({ state: 'stopped', stopReason: 'reserve_reached' });
    expect(b.fanCalls()).toBe(3);
  });

  it('waits while the real fans’ worker is late, and stops if it stays late', async () => {
    let lateness = [120, 120, 0];
    const waits = bench({ late: () => lateness.shift() ?? 0 });
    const runner = createFanSimRunner(waits.deps);
    const started = await runner.start(START);
    if (!started.ok) throw new Error('refused');
    expect(await finished(() => runner.get(started.runId, START.grantId))).toMatchObject({ state: 'done' });
    expect(waits.clock.at.getTime() - new Date('2026-12-10T10:00:00.000Z').getTime()).toBe(60_000);

    lateness = [];
    const stuck = bench({ late: () => 120 });
    const stuckRunner = createFanSimRunner(stuck.deps);
    const stuckRun = await stuckRunner.start(START);
    if (!stuckRun.ok) throw new Error('refused');
    expect(await finished(() => stuckRunner.get(stuckRun.runId, START.grantId))).toMatchObject({
      state: 'stopped',
      stopReason: 'worker_late',
    });
    expect(stuck.fanCalls()).toBe(0);

    // A lateness it cannot read counts as late: the run waits, then stops.
    const blind = bench({ late: () => null });
    const blindRunner = createFanSimRunner(blind.deps);
    const blindRun = await blindRunner.start(START);
    if (!blindRun.ok) throw new Error('refused');
    expect(await finished(() => blindRunner.get(blindRun.runId, START.grantId))).toMatchObject({
      stopReason: 'worker_late',
    });
  });
});
