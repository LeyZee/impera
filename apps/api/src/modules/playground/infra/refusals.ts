import { randomUUID } from 'node:crypto';

import type {
  AnswerVersion,
  PlaygroundRefusal,
  PlaygroundRefusals,
  RefusalState,
  Verdict,
} from '@impera/contracts';

import {
  checkVoiceOutput,
  destinationOf,
  isBlocked,
  REJECT_REASON_LABELS,
  type CalibrationRecord,
  type CalibrationStore,
  type RatedMoment,
} from '../../agent/index';
import { NothingToRate, VoiceBankOwnerOnly, type ReplayTrainer } from '../application/engine';
import type { ReplayRun, ReplayStore } from '../application/replays';
import { guardLabel } from '../domain/labels';

import { ratingRowId, withoutDestination, type VoiceBankStore } from './db/rating-store';
import type { PlaygroundTurn } from './session';

/** The `session_id` of a verdict given on a replay: it names the replay, and keeps the verdict out of the rate. */
const REPLAY_SESSION = 'replay:';

export const isReplayVerdict = (record: CalibrationRecord): boolean =>
  record.sessionId.startsWith(REPLAY_SESSION);

/** Replays written at once: a refusal takes about 20 s, and a provider refuses a burst. */
const AT_ONCE = 3;

/** What a replay costs before one of hers says it: a turn is the brain, then the voice. */
const FIRST_GUESS_EUR = 0.02;

/** His last messages and hers, shown above the refused answer. */
const MOMENT_SHOWN = 4;

/** Who is played, and by whom: what a replay needs of one trainer's playground. */
export interface ReplayPlayer {
  readonly creatorId: string;
  readonly personaVersionId: string;
  readonly version: AnswerVersion;
  readonly guardSettings: Parameters<typeof checkVoiceOutput>[1];
  /** The moment answered again by her of today, in a conversation of its own. */
  readonly play: (moment: RatedMoment) => Promise<PlaygroundTurn | undefined>;
}

export interface Refusals {
  view(player: ReplayPlayer): Promise<PlaygroundRefusals>;
  /** Starts the replays and answers at once: the screen reads `view` again while some are being written. */
  replay(player: ReplayPlayer, ids: readonly string[], trainer: ReplayTrainer): Promise<PlaygroundRefusals>;
  judge(
    player: ReplayPlayer,
    id: string,
    verdict: Verdict,
    trainer: ReplayTrainer,
  ): Promise<PlaygroundRefusals>;
  undo(player: ReplayPlayer, id: string, trainer: ReplayTrainer): Promise<PlaygroundRefusals>;
}

/** One refusal as it stands: the rating, her latest replay and the verdict it got. */
interface Standing {
  readonly rating: CalibrationRecord;
  readonly rowId: string;
  readonly run: ReplayRun | undefined;
  readonly judged: CalibrationRecord | undefined;
  readonly state: RefusalState;
}

/**
 * « Rejouer tes refus » (ADR 0103 § 4, avenant du 25/12/2026): what the trainer refused in the playground, answered again
 * by her of today, on the same path as a message of his. Shared by every trainer: two never pay for the same replay.
 */
export function createRefusals(deps: {
  readonly replays: ReplayStore;
  /** Every rating so far, as the playgrounds share them. */
  readonly records: CalibrationRecord[];
  readonly store: CalibrationStore;
  readonly bank?: Pick<VoiceBankStore, 'withdraw'>;
  readonly usdPerEur: number;
  readonly now: () => Date;
}): Refusals {
  /** By refusal: being written, or the batch it failed in. */
  const writing = new Set<string>();
  const failed = new Map<string, string>();
  const judging = new Set<string>();

  /** She is not the one who gave that answer any more: another version, prompt or model, or a new correction of hers. */
  const changedSince = (
    player: ReplayPlayer,
    given: {
      readonly version: AnswerVersion;
      readonly personaVersionId: string | undefined;
      readonly at: string;
    },
  ): boolean =>
    given.personaVersionId !== player.personaVersionId ||
    given.version.voicePrompt !== player.version.voicePrompt ||
    given.version.voiceModel !== player.version.voiceModel ||
    deps.records.some(
      (r) =>
        r.creatorId === player.creatorId &&
        r.destination === 'voice_example' &&
        r.exampleBlocked !== true &&
        // Settling one refusal would otherwise offer to pay again for all the others.
        !isReplayVerdict(r) &&
        r.at > given.at,
    );

  const standings = async (
    player: ReplayPlayer,
  ): Promise<{ all: readonly Standing[]; runs: readonly ReplayRun[] }> => {
    const runs = await deps.replays.list(player.creatorId);
    const latest = new Map<string, ReplayRun>();
    for (const run of runs) if (!latest.has(run.ratingId)) latest.set(run.ratingId, run);
    const verdicts = new Map<string, CalibrationRecord>();
    for (const r of deps.records)
      if (r.creatorId === player.creatorId && isReplayVerdict(r))
        verdicts.set(r.sessionId.slice(REPLAY_SESSION.length), r);
    const refusals = deps.records.filter(
      (r) =>
        r.creatorId === player.creatorId &&
        r.personaVersionId !== undefined &&
        r.verdict.kind === 'rejected' &&
        !isReplayVerdict(r),
    );
    const all = refusals.reverse().map((rating): Standing => {
      const rowId = ratingRowId(rating.id);
      const run = latest.get(rowId);
      const judged = run === undefined ? undefined : verdicts.get(run.id);
      const stateNow = (): RefusalState => {
        if (writing.has(rowId)) return 'writing';
        if (run?.passed === true) return 'settled';
        if (run?.passed === null) return 'to_judge';
        if (failed.has(rowId)) return 'failed';
        if (changedSince(player, judged === undefined ? sourceOf(rating) : sourceOf(judged))) return 'ready';
        return run === undefined ? 'unchanged' : 'refused';
      };
      return { rating, rowId, run, judged, state: stateNow() };
    });
    return { all, runs };
  };

  const view = async (player: ReplayPlayer): Promise<PlaygroundRefusals> => {
    const { all, runs } = await standings(player);
    // The settled ones stay in view with the replay that settled them, and leave with the next one to launch.
    const lastBatch = runs[0]?.batchId;
    const isNextDue = all.some((s) => s.state === 'ready');
    const shown = all.filter((s) => s.state !== 'settled' || (!isNextDue && s.run?.batchId === lastBatch));
    const spentUsd = runs.reduce((sum, run) => sum + run.costUsd, 0);
    return {
      refusals: shown.map((s) => toRefusal(s, player)),
      replayCostEur: spentUsd > 0 ? spentUsd / runs.length / deps.usdPerEur : FIRST_GUESS_EUR,
    };
  };

  const replayOne = async (
    player: ReplayPlayer,
    { rating, rowId }: Standing,
    batchId: string,
    trainer: ReplayTrainer,
  ): Promise<void> => {
    try {
      const turn = await player.play(rating.moment);
      const isAnswered =
        turn !== undefined &&
        (turn.hold !== undefined ||
          turn.handoff !== undefined ||
          (turn.voiceFailure === undefined && turn.briefFailure === undefined));
      if (!isAnswered || rating.personaVersionId === undefined || rating.verdict.kind !== 'rejected') {
        failed.set(rowId, batchId);
        return;
      }
      await deps.replays.add(
        {
          creatorId: player.creatorId,
          ratingId: rowId,
          personaVersionId: rating.personaVersionId,
          moment: rating.moment,
          fanMessage: rating.fanMessage,
          missedBubbles: rating.bubbles,
          expectation: REJECT_REASON_LABELS[rating.verdict.reason],
          createdBy: trainer.userId,
        },
        {
          id: randomUUID(),
          ratingId: rowId,
          personaVersionId: player.personaVersionId,
          batchId,
          // A blocked answer never leaves: what a fan would get is nothing.
          bubbles: turn.isBlocked ? [] : turn.bubbles,
          passed: null,
          costUsd: turn.costUsd,
          at: deps.now(),
        },
      );
      failed.delete(rowId);
    } catch {
      failed.set(rowId, batchId);
    } finally {
      writing.delete(rowId);
    }
  };

  /** The refusal whose answer of today is judged, held so that a double click judges it once. */
  const holding = async <T>(id: string, work: () => Promise<T>): Promise<T> => {
    const key = ratingRowId(id);
    if (judging.has(key)) throw new NothingToRate();
    judging.add(key);
    try {
      return await work();
    } finally {
      judging.delete(key);
    }
  };

  return {
    view,

    async replay(player, ids, trainer) {
      const asked = new Set(ids);
      const { all } = await standings(player);
      const due = all.filter(
        (s) =>
          asked.has(s.rating.id) &&
          (s.state === 'ready' || s.state === 'failed') &&
          // Read again after the wait above: another click may have started it.
          !writing.has(s.rowId),
      );
      if (due.length === 0) return view(player);
      // The failed ones launched again belong to the replay they failed in: its result is read as one.
      const failedIn = new Set(due.map((s) => failed.get(s.rowId)));
      const [first] = failedIn;
      const batchId = failedIn.size === 1 && first !== undefined ? first : randomUUID();
      for (const { rowId } of due) {
        writing.add(rowId);
        failed.delete(rowId);
      }
      const queue = [...due];
      const work = async (): Promise<void> => {
        for (let next = queue.shift(); next !== undefined; next = queue.shift())
          await replayOne(player, next, batchId, trainer);
      };
      for (let n = 0; n < Math.min(AT_ONCE, due.length); n += 1) void work();
      return view(player);
    },

    judge: (player, id, verdict, trainer) =>
      holding(id, async () => {
        const standing = (await standings(player)).all.find((s) => s.rating.id === id);
        const run = standing?.run;
        if (standing?.state !== 'to_judge' || run === undefined) throw new NothingToRate();
        const { rating } = standing;
        // « Oui » by the owner makes her answer one of her examples, as the screen says; a manager's only settles it.
        const kept: Verdict =
          verdict.kind === 'validated' && trainer.mayFileExamples && run.bubbles.length > 0
            ? { kind: 'corrected', text: run.bubbles.join('\n') }
            : verdict;
        const destination = trainer.mayFileExamples ? destinationOf(kept) : undefined;
        const isStopped =
          kept.kind === 'corrected' &&
          destination !== undefined &&
          isBlocked(checkVoiceOutput([kept.text], player.guardSettings));
        const record: CalibrationRecord = {
          id: randomUUID(),
          creatorId: player.creatorId,
          personaVersionId: run.personaVersionId,
          sessionId: `${REPLAY_SESSION}${run.id}`,
          at: deps.now().toISOString(),
          version: player.version,
          verdict: kept,
          ...(destination !== undefined && { destination }),
          ...(isStopped && { exampleBlocked: true }),
          fanMessage: rating.fanMessage,
          bubbles: run.bubbles,
          moment: rating.moment,
        };
        await deps.store.append(record);
        deps.records.push(record);
        await deps.replays.judge(player.creatorId, run.id, kept.kind !== 'rejected');
        return view(player);
      }),

    undo: (player, id, trainer) =>
      holding(id, async () => {
        const standing = (await standings(player)).all.find((s) => s.rating.id === id);
        const run = standing?.run;
        if (run === undefined || run.passed === null) throw new NothingToRate();
        const judged = standing?.judged;
        if (judged?.destination === 'voice_example') {
          if (!trainer.mayFileExamples) throw new VoiceBankOwnerOnly();
          await deps.bank?.withdraw(player.creatorId, ratingRowId(judged.id), deps.now());
          deps.records.splice(deps.records.indexOf(judged), 1, withoutDestination(judged));
        }
        await deps.replays.judge(player.creatorId, run.id, null);
        return view(player);
      }),
  };

  function toRefusal(s: Standing, player: ReplayPlayer): PlaygroundRefusal {
    const { rating, run, judged, state } = s;
    const last =
      judged?.verdict.kind === 'rejected' && state !== 'to_judge' ? judged.verdict : rating.verdict;
    const isSettled = state === 'settled';
    const text = isSettled && judged?.verdict.kind === 'corrected' ? judged.verdict.text : null;
    const isExample = isSettled && judged?.destination === 'voice_example' && judged.exampleBlocked !== true;
    return {
      id: rating.id,
      refusedAt: rating.at,
      reason: last.kind === 'rejected' ? last.reason : 'other',
      note: last.kind === 'rejected' ? (last.note ?? null) : null,
      moment: rating.moment.history
        .slice(-MOMENT_SHOWN)
        .map((t) => ({ from: t.from, text: t.text, media: t.media?.length ?? 0 })),
      refused: [...rating.bubbles],
      state,
      answer:
        run !== undefined && (state === 'to_judge' || state === 'settled' || state === 'refused')
          ? [...run.bubbles]
          : null,
      correction: text === null || text === run?.bubbles.join('\n') ? null : text,
      isExample,
      exampleBlockedBy:
        text !== null && judged?.exampleBlocked === true
          ? checkVoiceOutput([text], player.guardSettings)
              .filter((v) => v.severity === 'blocking')
              .map((v) => guardLabel(v.code))
          : [],
    };
  }
}

const sourceOf = (record: CalibrationRecord) => ({
  version: record.version,
  personaVersionId: record.personaVersionId,
  at: record.at,
});
