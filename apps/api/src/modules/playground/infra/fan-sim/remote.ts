import { randomUUID } from 'node:crypto';

import { calendarDayAt, FAN_SIM_MAX_CAP_EUR, FAN_SIM_MAX_DAYS } from '@impera/contracts';
import {
  budgetStatus,
  createInMemoryCallLog,
  DEFAULT_LLM_CONFIG,
  parsePrompt,
  type FanSimulationGateway,
  type LlmCallLog,
  type LlmCallRecord,
  type LlmGateway,
  type PromptTemplate,
  type RelationshipJudgment,
} from '@impera/llm';

import {
  baseStyleOrNone,
  composerFields,
  languagesOf,
  type BaseStyleSource,
  type PersonaForModels,
  type VoiceExample,
} from '../../../agent/index';
import { createPlaygroundSession } from '../session';

import { parseSimCatalogue, playgroundScriptsOf } from './catalogue';
import { parseFanSheet, type FanSheet } from './fan-sheet';
import { measuresOf, transcriptOf } from './report';
import { runSimulation, sessionTime, type SimResult, type SimSession } from './run';

/**
 * The simulated fans run on the server (ADR 0172, avenant du 10/12/2026, Charles « Oui, sur le serveur »): her active
 * persona, the server's keys and the agency's base style, nothing on the PC but the invented fan, the catalogue and the
 * rubric, sent as text by the owner's MCP access. Only the calls' journal and the daily counter are written to the
 * database. A result stays in memory for the access that started it, then is forgotten.
 */

/** How long a result stays readable, then is forgotten with its texts. */
const RESULT_TTL_MS = 24 * 60 * 60_000;
/** The real fans' worker is late past this: the run waits before the next message of the fan. */
const WORKER_LATE_S = 60;
/** It waits this long at most, then stops: a run never holds the real fans back. */
const WORKER_GIVE_UP_MS = 15 * 60_000;
const WORKER_POLL_MS = 30_000;

type FanSimRefusal =
  /** The reserve for her real fans, or the number of runs a day, is not set: the tool refuses (Sécurité, 10/12). */
  | 'fan_sim_off'
  | 'fan_sim_busy'
  | 'fan_sim_daily_limit'
  | 'unavailable'
  /** What is left of today's cap is not above the reserve for her real fans. */
  | 'fan_sim_reserve'
  | 'persona_missing'
  | 'sheet_invalid'
  | 'catalogue_invalid'
  | 'rubric_invalid';

type FanSimStopReason = 'reserve_reached' | 'run_cap_reached' | 'budget_reached' | 'worker_late' | 'failed';

export interface FanSimStart {
  readonly creatorId: string;
  readonly userId: string;
  /** The MCP access that starts it: the only one that may read the result. */
  readonly grantId: string;
  readonly fanSheet: string;
  readonly catalogue: string;
  /** The agency's rubric for the judge; absent, the invented example. */
  readonly rubric: string | null;
  readonly days: number;
  readonly capEur: number;
  /** For this run only, never the server's configuration (Sécurité, 10/12, point 7). */
  readonly naturalForm: boolean;
  readonly ageTwoLevels: boolean;
}

interface FanSimFiles {
  readonly conversation: string;
  readonly conversationWithJournal: string;
  readonly measures: string;
  /** `null` when the judge did not run (stopped run) or failed. */
  readonly judgment: string | null;
}

export interface FanSimView {
  readonly runId: string;
  readonly fanId: string;
  readonly state: 'running' | 'done' | 'stopped';
  readonly startedAt: string;
  readonly day: number;
  readonly spentEur: number;
  readonly stopReason: FanSimStopReason | null;
  readonly files: FanSimFiles | null;
}

export interface FanSimRunner {
  start(input: FanSimStart): Promise<{ ok: true; runId: string } | { ok: false; refusal: FanSimRefusal }>;
  /** The run, for the access that started it; `null` for any other, or once forgotten. */
  get(runId: string, grantId: string): FanSimView | null;
}

/** The gateways of one run, all journaled on `log`: hers, the fan's, the judge's. */
export interface FanSimGateways {
  readonly voice: LlmGateway;
  readonly fan: FanSimulationGateway;
  readonly judge: FanSimulationGateway;
}

export interface FanSimRunnerDeps {
  /** The server's journal: today's spend against the daily cap is read on it. */
  readonly serverLog: LlmCallLog;
  /** The owner's daily cap (`ai-budget`), the code's default when absent. */
  readonly dailyCapEur?: () => number;
  /**
   * The three gateways of a run. `serverLog` is the journal her calls count on for the daily cap (the server's, with
   * the run's own in it); `runLog` holds the run's calls only, for the run's cap.
   */
  readonly gateways: (logs: {
    readonly serverLog: LlmCallLog;
    readonly runLog: LlmCallLog;
    readonly capEur: number;
    readonly rubric: PromptTemplate | null;
  }) => FanSimGateways;
  readonly personaOf: (creatorId: string, now: Date) => Promise<PersonaForModels | null>;
  readonly baseStyleOf?: BaseStyleSource;
  readonly voiceExamplesOf?: (creatorId: string) => Promise<readonly VoiceExample[]>;
  readonly profileBioOf?: (creatorId: string) => Promise<string | null>;
  /**
   * Charles's settings (Sécurité, 10/12, points 1 and 2): the euros of today's cap kept for her real fans, and the runs
   * a day. Either `null`: the tool refuses.
   */
  readonly settings: () => { readonly reserveEur: number | null; readonly perDay: number | null };
  /** How late the real fans' worker is, in seconds; `null` when it cannot be read (then the run waits, as if late). */
  readonly workerLateSeconds: () => Promise<number | null>;
  /** Takes a place for the whole agency before starting any model. */
  readonly reserveDailySlot: (userId: string, day: string, limit: number) => Promise<boolean>;
  readonly onError: (error: unknown) => void;
  readonly now?: () => Date;
  readonly sleep?: (ms: number) => Promise<void>;
}

interface Run {
  readonly runId: string;
  readonly grantId: string;
  readonly fanId: string;
  readonly startedAt: Date;
  state: FanSimView['state'];
  day: number;
  spentEur: number;
  stopReason: FanSimStopReason | null;
  files: FanSimFiles | null;
}

const sleepFor = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Spent today in Paris, from a journal (`budgetStatus`), in euros. */
const spentOn = (log: LlmCallLog, capEur: number, now: Date): number =>
  budgetStatus(DEFAULT_LLM_CONFIG.dailyBudget, capEur, log, now).spentEur;

export function createFanSimRunner(deps: FanSimRunnerDeps): FanSimRunner {
  const now = deps.now ?? (() => new Date());
  const sleep = deps.sleep ?? sleepFor;
  const runs = new Map<string, Run>();
  let reserving = false;
  const busy = (): boolean => reserving || [...runs.values()].some((run) => run.state === 'running');

  const dailyCap = (): number => deps.dailyCapEur?.() ?? DEFAULT_LLM_CONFIG.dailyBudget.capEur;
  /** What is left of today's cap, all the agency's calls counted. */
  const leftToday = (): number => dailyCap() - spentOn(deps.serverLog, dailyCap(), now());
  const forget = (): void => {
    const limit = now().getTime() - RESULT_TTL_MS;
    for (const [id, run] of runs)
      if (run.state !== 'running' && run.startedAt.getTime() < limit) runs.delete(id);
  };

  const view = (run: Run): FanSimView => ({
    runId: run.runId,
    fanId: run.fanId,
    state: run.state,
    startedAt: run.startedAt.toISOString(),
    day: run.day,
    spentEur: Math.round(run.spentEur * 100) / 100,
    stopReason: run.stopReason,
    files: run.files,
  });

  async function play(
    run: Run,
    input: FanSimStart,
    sheet: FanSheet,
    persona: PersonaForModels,
    rubric: PromptTemplate | null,
  ) {
    const { reserveEur } = deps.settings();
    const reserve = reserveEur ?? Number.POSITIVE_INFINITY;
    const runOnly = createInMemoryCallLog();
    // Every call of the run is in the server's journal (the daily cap is one) and in the run's own.
    const append = (record: LlmCallRecord): void => {
      runOnly.append(record);
      deps.serverLog.append(record);
    };
    const serverLog: LlmCallLog = { append, since: (from) => deps.serverLog.since(from) };
    const runLog: LlmCallLog = { append, since: (from) => runOnly.since(from) };
    const gateways = deps.gateways({ serverLog, runLog, capEur: input.capEur, rubric });
    /** Everything the run spent since it began, midnight or not: its cap is for the run, not for a day. */
    const spentByRun = (): number =>
      runOnly.since(run.startedAt).reduce((sum, record) => sum + (record.costUsd ?? 0), 0) /
      DEFAULT_LLM_CONFIG.dailyBudget.usdPerEur;
    const stop = (reason: FanSimStopReason): void => {
      run.stopReason ??= reason;
    };
    const isOver = (): boolean => {
      run.spentEur = spentByRun();
      if (run.spentEur >= input.capEur) stop('run_cap_reached');
      else if (leftToday() <= reserve) stop('reserve_reached');
      return run.stopReason !== null;
    };
    // The real fans first (Sécurité, point 8): before each message of the fan, the run waits while their worker is late.
    const yieldToFans = async (): Promise<boolean> => {
      const giveUpAt = now().getTime() + WORKER_GIVE_UP_MS;
      for (;;) {
        const late = await deps.workerLateSeconds().catch(() => null);
        // Unreadable counts as late: the run waits, then stops (Sécurité, 10/12).
        if (late !== null && late <= WORKER_LATE_S) return true;
        if (now().getTime() >= giveUpAt) {
          stop('worker_late');
          return false;
        }
        await sleep(WORKER_POLL_MS);
      }
    };
    const fan: FanSimulationGateway = {
      simulateFan: async (fanInput) =>
        (await yieldToFans()) && !isOver()
          ? gateways.fan.simulateFan(fanInput)
          : { ok: false, error: { code: 'budget_reached', attempts: [] } },
      judgeRelationship: (judgeInput) => gateways.judge.judgeRelationship(judgeInput),
    };

    const [baseStyle, bank, profileBio] = await Promise.all([
      baseStyleOrNone(deps.baseStyleOf),
      deps.voiceExamplesOf?.(input.creatorId).catch(() => []) ?? Promise.resolve([]),
      deps.profileBioOf?.(input.creatorId).catch(() => null) ?? Promise.resolve(null),
    ]);
    const fields = composerFields(persona, bank, profileBio, baseStyle);
    const first = sheet.sessions[0];
    const scripts = playgroundScriptsOf(parseSimCatalogue(input.catalogue));
    const session: SimSession = createPlaygroundSession({
      gateway: gateways.voice,
      creatorName: persona.creatorName,
      personaSheet: persona.personaSheet,
      guardSettings: fields.persona.guardSettings,
      splitMessages: persona.splitMessages,
      playsJealous: persona.playsJealous,
      voiceExamples: fields.persona.voiceExamples ?? [],
      ...(fields.persona.profileBio !== undefined && { profileBio: fields.persona.profileBio }),
      languages: languagesOf(persona),
      timeZone: 'Europe/Paris',
      now: () => sessionTime(first ?? { day: 1, at: '00:00' }),
      offerLimits: persona.offerLimits,
      sexualizationLimits: persona.sexualizationLimits,
      followUps: persona.followUps,
      objectionReplies: persona.objectionReplies,
      herScripts: () => Promise.resolve({ source: 'trial', scripts, unavailable: null }),
      ...(fields.persona.agencyStyle !== undefined && { agencyStyle: fields.persona.agencyStyle }),
      ...(input.naturalForm && { naturalForm: true }),
      ...(input.ageTwoLevels && { ageTwoLevels: true }),
    });

    const result: SimResult = await runSimulation({
      sheet,
      session,
      fan,
      lastDay: input.days,
      isOver,
      onEvent: (event) => {
        if (event.kind === 'session') run.day = event.day;
      },
    });
    if (result.stopped === 'budget_reached') stop(leftToday() <= 0 ? 'budget_reached' : 'run_cap_reached');
    run.spentEur = spentByRun();
    const usd = runOnly.since(run.startedAt).reduce((sum, record) => sum + (record.costUsd ?? 0), 0);
    const measures = measuresOf(sheet, result, usd);
    const conversation = transcriptOf(sheet, result, false);
    let judgment: RelationshipJudgment | null = null;
    if (run.stopReason === null && !isOver()) {
      const journal = result.events
        .flatMap((event) =>
          event.kind === 'journal' ? [`J${String(event.day)} : ${event.output.journal}`] : [],
        )
        .join('\n');
      const judged = await fan.judgeRelationship({
        creatorName: persona.creatorName,
        personaSheet: persona.personaSheet,
        transcript: conversation,
        fanJournal: journal,
        measures: JSON.stringify(measures),
      });
      if (judged.ok) judgment = judged.value.output;
    }
    run.spentEur = spentByRun();
    run.files = {
      conversation,
      conversationWithJournal: transcriptOf(sheet, result, true),
      measures: JSON.stringify(measures, null, 2),
      judgment: judgment === null ? null : JSON.stringify(judgment, null, 2),
    };
    run.state = run.stopReason === null ? 'done' : 'stopped';
  }

  return {
    async start(asked) {
      forget();
      // Never past the code's bounds, whatever the access asks (Sécurité, 10/12, point 2).
      const input: FanSimStart = {
        ...asked,
        capEur: Math.min(Math.max(asked.capEur, 0), FAN_SIM_MAX_CAP_EUR),
        days: Math.min(Math.max(Math.trunc(asked.days), 1), FAN_SIM_MAX_DAYS),
      };
      const { reserveEur, perDay } = deps.settings();
      if (reserveEur === null || perDay === null) return { ok: false, refusal: 'fan_sim_off' };
      if (busy()) return { ok: false, refusal: 'fan_sim_busy' };
      if (leftToday() <= reserveEur) return { ok: false, refusal: 'fan_sim_reserve' };
      let sheet: FanSheet;
      try {
        sheet = parseFanSheet(input.fanSheet);
      } catch {
        return { ok: false, refusal: 'sheet_invalid' };
      }
      try {
        playgroundScriptsOf(parseSimCatalogue(input.catalogue));
      } catch {
        return { ok: false, refusal: 'catalogue_invalid' };
      }
      let rubric: PromptTemplate | null = null;
      if (input.rubric !== null) {
        try {
          rubric = parsePrompt('judge/relationship', input.rubric);
        } catch {
          return { ok: false, refusal: 'rubric_invalid' };
        }
      }
      const persona = await deps.personaOf(input.creatorId, now());
      if (persona === null) return { ok: false, refusal: 'persona_missing' };

      // Persona lookup can overlap another request. Hold the local gate through the database reservation.
      if (busy()) return { ok: false, refusal: 'fan_sim_busy' };
      if (leftToday() <= reserveEur) return { ok: false, refusal: 'fan_sim_reserve' };
      const run: Run = {
        runId: randomUUID(),
        grantId: input.grantId,
        fanId: sheet.id,
        startedAt: now(),
        state: 'running',
        day: 0,
        spentEur: 0,
        stopReason: null,
        files: null,
      };
      const day = calendarDayAt(run.startedAt, DEFAULT_LLM_CONFIG.dailyBudget.timeZone);
      reserving = true;
      try {
        if (!(await deps.reserveDailySlot(input.userId, day, perDay))) {
          return { ok: false, refusal: 'fan_sim_daily_limit' };
        }
        runs.set(run.runId, run);
      } catch (error) {
        deps.onError(error);
        return { ok: false, refusal: 'unavailable' };
      } finally {
        reserving = false;
      }
      // Detached: the call answers at once, the access reads the run with `get`.
      void play(run, input, sheet, persona, rubric).catch((error: unknown) => {
        run.stopReason ??= 'failed';
        run.state = 'stopped';
        deps.onError(error);
      });
      return { ok: true, runId: run.runId };
    },

    get(runId, grantId) {
      forget();
      const run = runs.get(runId);
      return run?.grantId === grantId ? view(run) : null;
    },
  };
}
