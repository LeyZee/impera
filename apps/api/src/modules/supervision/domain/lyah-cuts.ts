import type {
  ConversationId,
  CreatorId,
  FanId,
  LyahCut,
  LyahCutCount,
  LyahCutKind,
  LyahCuts,
  LyahCutVerdict,
  UserId,
} from '@impera/contracts';

/**
 * Lyah's cuts traced in production (ADR 0193 § 2): what the code did on its own to her conversations, listed for the
 * owner, who judges each one « bête » or « juste ». Pure: the reader gives the rows of each creator, this sorts,
 * lists and counts them.
 */

/** One cut as the reader finds it in a creator's tenant, its last verdict joined. */
export interface LyahCutRow {
  readonly kind: LyahCutKind;
  readonly id: string;
  readonly creatorId: CreatorId;
  readonly conversationId: ConversationId | null;
  readonly fanId: FanId | null;
  readonly at: Date;
  readonly codes: readonly string[];
  readonly fanText: string | null;
  readonly verdict: LyahCutVerdict | null;
}

export interface LyahCutsReader {
  /** The cuts of one creator in `[from, to)`; `undefined` when the reader's scope does not reach her agency. */
  read(input: {
    readonly creatorId: CreatorId;
    readonly userId: UserId;
    readonly from: Date;
    readonly to: Date;
  }): Promise<readonly LyahCutRow[] | undefined>;
}

export type CutVerdictOutcome = 'recorded' | 'not_found';

export interface CutVerdictStore {
  /**
   * Adds the owner's verdict on a cut of this creator, append-only. `not_found` when no cut of that kind has this id
   * in her tenant: a verdict never names a row that is not a cut.
   */
  record(input: {
    readonly creatorId: CreatorId;
    readonly userId: UserId;
    readonly kind: LyahCutKind;
    readonly id: string;
    readonly verdict: LyahCutVerdict;
  }): Promise<CutVerdictOutcome>;
}

/** A code longer than the contract allows is cut, an empty one dropped: the reader's codes are machine words. */
const CODE_MAX = 64;
const CODES_MAX = 20;
const FAN_TEXT_MAX = 500;

const cleanCodes = (codes: readonly string[]): readonly string[] => [
  ...new Set(codes.map((code) => code.slice(0, CODE_MAX)).filter((code) => code !== '')),
];

/** The period's cuts, the most recent first, at most `listedMax`; the counts by code cover every cut of the period. */
export function lyahCuts(input: {
  readonly from: Date;
  readonly to: Date;
  readonly rows: readonly LyahCutRow[];
  readonly listedMax: number;
}): LyahCuts {
  const sorted = [...input.rows].sort(
    (a, b) => b.at.getTime() - a.at.getTime() || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id),
  );
  const counts = new Map<
    string,
    { kind: LyahCutKind; code: string; cuts: number; dumb: number; right: number }
  >();
  for (const row of sorted) {
    for (const code of cleanCodes(row.codes)) {
      const key = `${row.kind}:${code}`;
      const count = counts.get(key) ?? { kind: row.kind, code, cuts: 0, dumb: 0, right: 0 };
      count.cuts += 1;
      if (row.verdict === 'dumb') count.dumb += 1;
      if (row.verdict === 'right') count.right += 1;
      counts.set(key, count);
    }
  }
  const byCode: LyahCutCount[] = [...counts.values()].sort(
    (a, b) => b.cuts - a.cuts || a.kind.localeCompare(b.kind) || a.code.localeCompare(b.code),
  );
  return {
    from: input.from.toISOString(),
    to: input.to.toISOString(),
    cuts: sorted.slice(0, input.listedMax).map((row) => toCut(row)),
    truncated: sorted.length > input.listedMax,
    byCode,
  };
}

function toCut(row: LyahCutRow): LyahCut {
  return {
    kind: row.kind,
    id: row.id,
    creatorId: row.creatorId,
    conversationId: row.conversationId,
    fanId: row.fanId,
    at: row.at.toISOString(),
    codes: [...cleanCodes(row.codes)].slice(0, CODES_MAX),
    fanText: row.fanText === null ? null : row.fanText.slice(0, FAN_TEXT_MAX),
    verdict: row.verdict,
  };
}
