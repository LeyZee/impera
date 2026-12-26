import type { RatedMoment } from '../../agent/index';

/** One replay of a refusal (`playground_case_runs`, ADR 0103 § 4): what she wrote, and the trainer's verdict on it. */
export interface ReplayRun {
  readonly id: string;
  /** The refusal's id as the ratings' table names it. */
  readonly ratingId: string;
  readonly personaVersionId: string;
  /** The refusals replayed together share it. */
  readonly batchId: string;
  readonly bubbles: readonly string[];
  /** `null` until judged, or once undone. */
  readonly passed: boolean | null;
  readonly costUsd: number;
  readonly at: Date;
}

/** The refusal behind a replay, kept once as a case (`playground_cases`). */
interface ReplayedCase {
  readonly creatorId: string;
  readonly ratingId: string;
  /** The version that missed it. */
  readonly personaVersionId: string;
  readonly moment: RatedMoment;
  readonly fanMessage: string;
  readonly missedBubbles: readonly string[];
  /** Why it was refused, in French. */
  readonly expectation: string;
  readonly createdBy: string;
}

export interface ReplayStore {
  /** Hers, newest first. */
  list(creatorId: string): Promise<readonly ReplayRun[]>;
  add(replayed: ReplayedCase, run: ReplayRun): Promise<void>;
  judge(creatorId: string, runId: string, passed: boolean | null): Promise<void>;
}

/** Without a database (the tests): kept for the process only. */
export function createMemoryReplayStore(): ReplayStore {
  let runs: { readonly creatorId: string; readonly run: ReplayRun }[] = [];
  return {
    list: (creatorId) =>
      Promise.resolve(
        runs
          .filter((kept) => kept.creatorId === creatorId)
          .map((kept) => kept.run)
          .reverse(),
      ),
    add: ({ creatorId }, run) => {
      runs.push({ creatorId, run });
      return Promise.resolve();
    },
    judge: (creatorId, runId, passed) => {
      runs = runs.map((kept) =>
        kept.creatorId === creatorId && kept.run.id === runId
          ? { ...kept, run: { ...kept.run, passed } }
          : kept,
      );
      return Promise.resolve();
    },
  };
}
