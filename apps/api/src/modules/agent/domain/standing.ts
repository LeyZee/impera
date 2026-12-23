import type { ProofRefusalSetting } from '@impera/contracts';

/**
 * Where he stands with her (ADR 0135, guide 26/11): a fan who pays, a fan still new to her, a time-waster, or a
 * proven one. Code decides it from facts at each message, never the brain: a purchase or a tip takes him out at once,
 * and stopping paying puts him back. The spans and counts are the agency's settings (ADR 0135 § 1), never numbers
 * written here; without them nobody is a time-waster (fail safe: he is treated as new).
 */
export type FanStanding = 'payer' | 'new' | 'time_waster' | 'proven_time_waster';

export interface StandingLimits {
  /** Scripts sent to him that he never entered (nothing bought) before he counts as a time-waster. */
  readonly minUnenteredScripts: number;
  /** Known this many hours with nothing paid on top: a proven time-waster, the only one refused a proof. */
  readonly provenHours: number;
  /**
   * Spending older than this no longer counts: a former buyer idle that long is no known payer. Absent, any spending
   * ever counts (ADR 0135 § 1, lifetime spend).
   */
  readonly recentSpendHours?: number;
}

export interface StandingFacts {
  readonly now: Date;
  readonly knownHours: number;
  /** What he spent with her, ever. */
  readonly spentCents: number;
  /** When he last paid (a step, a media, a tip); `null` never; absent, not known: his lifetime spend decides. */
  readonly lastSpentAt?: Date | null;
  /** Her scripts sent to him that he never entered. */
  readonly unenteredScripts: number;
  /**
   * How many times he asked her a proof she is real before this message (method § 10.25.1). Absent: never counted.
   */
  readonly proofAsksBefore?: number;
}

const HOUR_MS = 3_600_000;

/** He paid, and recently enough to still count: a known payer (guide 26/11). */
export function paysNow(facts: StandingFacts, limits?: StandingLimits): boolean {
  if (facts.spentCents <= 0) return false;
  if (limits?.recentSpendHours === undefined || facts.lastSpentAt === undefined) return true;
  return (
    facts.lastSpentAt !== null &&
    facts.now.getTime() - facts.lastSpentAt.getTime() < limits.recentSpendHours * HOUR_MS
  );
}

/**
 * Where he stands. `proofRefusal`, set by the owner: past her count of proofs asked, never having paid, he gets no more
 * proof and is a time-waster at once; absent, his proofs asked never decide it.
 */
export function fanStanding(
  facts: StandingFacts,
  limits?: StandingLimits,
  proofRefusal?: ProofRefusalSetting,
): FanStanding {
  if (paysNow(facts, limits)) return 'payer';
  if (
    proofRefusal !== undefined &&
    facts.spentCents <= 0 &&
    (facts.proofAsksBefore ?? 0) >= proofRefusal.asksBefore
  )
    return 'proven_time_waster';
  if (limits === undefined || facts.unenteredScripts < limits.minUnenteredScripts) return 'new';
  return facts.knownHours >= limits.provenHours ? 'proven_time_waster' : 'time_waster';
}

/**
 * An explicit photo of his, sent without her asking (Charles 21/11, avenant du 03/12, méthode § 10.17). Never anything
 * sexual before his adult age is confirmed: a doubt on his age overrides everything, and never a script. Inside a
 * sexting already going, she welcomes it (§ 10.6). Outside one: a payer she already knows (his card done) turns her
 * on, and his photo may start her script once he is alone and quiet (the availability gate still decides); a fan she
 * does not know yet, or a time-waster, sees her displeasure, which touches his ego, never an insult; a new fan she
 * already knows is told to calm down, laughing.
 */
export type ExplicitPhotoAnswer = 'welcomes' | 'starts_script' | 'calm_down' | 'displeased';

export function explicitPhotoAnswer(facts: {
  readonly standing: FanStanding;
  readonly ageConfirmed: boolean;
  /** Her card on him holds what she asks of every fan (the brain names nothing missing). */
  readonly knowsHim: boolean;
  /** A sexting is already going between them (her script running, or the game engaged). */
  readonly inSexting: boolean;
}): ExplicitPhotoAnswer {
  if (!facts.ageConfirmed) return 'calm_down';
  if (facts.inSexting) return 'welcomes';
  if (facts.standing === 'time_waster' || facts.standing === 'proven_time_waster' || !facts.knowsHim)
    return 'displeased';
  return facts.standing === 'payer' ? 'starts_script' : 'calm_down';
}

/**
 * He asks her for a proof she is real (guide 26/11, méthode § 10.25.1, avenant du 03/12): the first time, free, passed
 * on to her. Asked again after one, never a price and nothing passed on: she sulks and moves on. Refused to a proven
 * time-waster: nothing, and an annoyed answer.
 */
export type ProofAnswer = 'relay' | 'sulk' | 'refuse';

export function proofAnswer(standing: FanStanding, proofAsksBefore = 0): ProofAnswer {
  if (proofAsksBefore >= 1) return 'sulk';
  return standing === 'proven_time_waster' ? 'refuse' : 'relay';
}
