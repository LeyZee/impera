import {
  LYAH_CUTS_LISTED_MAX,
  type CreatorId,
  type LyahCutKind,
  type LyahCuts,
  type LyahCutVerdict,
  type UserId,
} from '@impera/contracts';

import {
  lyahCuts,
  type CutVerdictOutcome,
  type CutVerdictStore,
  type LyahCutRow,
  type LyahCutsReader,
} from '../domain/lyah-cuts';

export interface LyahCutsDeps {
  readonly cuts: LyahCutsReader;
  readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
}

/**
 * Lyah's cuts over a window (ADR 0193 § 2), the owner's alone (the route checks the role): every creator, one tenant
 * transaction after the other (a read holds one connection of the pool), listed and counted by the domain.
 */
export async function readLyahCuts(
  deps: LyahCutsDeps,
  userId: UserId,
  window: { readonly from: Date; readonly to: Date },
): Promise<LyahCuts> {
  const rows: LyahCutRow[] = [];
  for (const creatorId of await deps.allCreatorIds()) {
    const found = await deps.cuts.read({ creatorId, userId, from: window.from, to: window.to });
    if (found !== undefined) rows.push(...found);
  }
  return lyahCuts({ from: window.from, to: window.to, rows, listedMax: LYAH_CUTS_LISTED_MAX });
}

/** « Coupure bête » or « Coupure juste »: the owner's verdict, added (never replaced) on a cut of this creator. */
export function recordCutVerdict(
  store: CutVerdictStore,
  input: {
    readonly creatorId: CreatorId;
    readonly userId: UserId;
    readonly kind: LyahCutKind;
    readonly id: string;
    readonly verdict: LyahCutVerdict;
  },
): Promise<CutVerdictOutcome> {
  return store.record(input);
}
