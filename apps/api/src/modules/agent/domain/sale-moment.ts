import {
  normalise,
  type FanAvailabilityRecord,
  type ScriptStart,
  type ScriptStartBlock,
} from '@impera/contracts';

/**
 * Active selling (ADR 0196, glossary « Score de moment »): instead of every cautious gate having to be true at the
 * same message, code weighs them into one weighted score of the moment, out of 100, and her script may open once it
 * reaches her threshold. The weights, what an unknown part counts for and the threshold are her settings, entered by
 * the agency; none is written here. What is not known weighs less; only a « no » he said closes the gate. The hard
 * stops stay in the policy, untouched.
 */

/** Her settings of active selling, as the persona gives them (`persona-file.ts`). */
export interface ActiveSellingSettings {
  /** The score, out of 100, from which her script may open. */
  readonly threshold: number;
  /** What each part weighs; the score is their weighted mean, so only their proportions count. */
  readonly weights: {
    readonly desire: number;
    readonly sexting: number;
    readonly availability: number;
    readonly card: number;
    /** Before his first sale only: the time they have talked (`relationShareOf`). Absent, it does not count. */
    readonly relation?: number;
  };
  /** What an unknown part counts for, from 0 to 1. */
  readonly unknownShare: number;
}

export interface SaleMomentFacts {
  /** His availability as the gate reads it (`gateRecord`): `no` is a stop, `unknown` only weighs less. */
  readonly record: FanAvailabilityRecord;
  /** His desire after this message, and her script threshold (`limits.minDesire`). */
  readonly desire: number;
  readonly desireThreshold: number;
  /** How much of the card asked before a first sale is known, from 0 to 1 (`cardShareOf`); `null`, unknown. */
  readonly cardShare: number | null;
  /** He asks for paid content himself: once nothing says no, the moment is his. */
  readonly fanAsksForPaid: boolean;
  readonly settings: ActiveSellingSettings;
  /**
   * His first sale, he never bought (avenant du 23/12/2026 : la première vente aux points) : how far their relation has
   * gone toward her `first_sale_after_hours`, 0 to 1. It weighs as her `moment_weight_relation` says, never a gate;
   * alone and available said, and hot unless he asks himself, stay strict. Absent, he already bought.
   */
  readonly firstSale?: { readonly relationShare: number };
}

export interface SaleMoment {
  /** The score of the moment, 0 to 100, rounded. */
  readonly score: number;
  /** The gate before the first teaser, in the shape every screen already reads. */
  readonly start: ScriptStart;
}

const unit = (value: number): number => Math.min(1, Math.max(0, value));

export function saleMoment(facts: SaleMomentFacts): SaleMoment {
  const { record, settings } = facts;
  const unknown = unit(settings.unknownShare);
  const desire = facts.desireThreshold <= 0 ? 1 : unit(facts.desire / facts.desireThreshold);
  const availability =
    record.state === 'confirmed' ? 1 : record.state === 'no' ? 0 : record.seen.length > 0 ? unknown : 0;
  const sexting = record.sexualizedAt === null ? 0 : 1;
  const card = facts.cardShare === null ? unknown : unit(facts.cardShare);
  const { weights } = settings;
  // Before his first sale, the time they have talked weighs as her setting says; after it, or unset, not at all.
  const relationWeight = facts.firstSale === undefined ? 0 : (weights.relation ?? 0);
  const relation = facts.firstSale === undefined ? 0 : unit(facts.firstSale.relationShare);
  const total = weights.desire + weights.sexting + weights.availability + weights.card + relationWeight;
  const weighted =
    weights.desire * desire +
    weights.sexting * sexting +
    weights.availability * availability +
    weights.card * card +
    relationWeight * relation;
  const score = total <= 0 ? 0 : Math.round((100 * weighted) / total);
  // He said he is not there: she waits, whatever the score.
  if (record.state === 'no') return { score, start: { open: false, missing: ['availability_unconfirmed'] } };
  // His first sale (avenant du 23/12/2026): alone and available said, and hot unless he asks himself, whatever the
  // score; unknown, she checks it by talking before she starts.
  if (facts.firstSale !== undefined) {
    const strict: ScriptStartBlock[] = [];
    if (!facts.fanAsksForPaid && desire < 1) strict.push('desire_below_threshold');
    if (record.state !== 'confirmed') strict.push('availability_unconfirmed');
    const [first, ...rest] = strict;
    if (first !== undefined) return { score, start: { open: false, missing: [first, ...rest] } };
  }
  // He asks for it himself, and nothing says no: she does not wait for his availability said (bug du 10/12).
  if (facts.fanAsksForPaid || score >= settings.threshold) return { score, start: { open: true } };
  const missing: ScriptStartBlock[] = [];
  if (desire < 1) missing.push('desire_below_threshold');
  if (sexting === 0) missing.push('not_sexualizing');
  if (availability < 1) missing.push('availability_unconfirmed');
  const [first, ...rest] = missing;
  // Hot, sexting, alone and free: the gate of ADR 0103 would open, so does this one, whatever the card lacks.
  return { score, start: first === undefined ? { open: true } : { open: false, missing: [first, ...rest] } };
}

/**
 * How much of the card she asks before a first sale is known (persona `first_sale_kyc`): all of it when she asks none;
 * `null` when the brain did not read his card at this message (unknown, never a no); else the lines known out of those
 * asked.
 */
export function cardShareOf(lines: readonly string[], kycMissing: readonly string[] | null): number | null {
  if (lines.length === 0) return 1;
  if (kycMissing === null) return null;
  const named = new Set(kycMissing.map(normalise));
  const known = lines.filter((line) => !named.has(normalise(line))).length;
  return known / lines.length;
}

/**
 * How far their relation has gone toward her hours before a first sale (persona `first_sale_after_hours`), 0 to 1: all
 * of it when she sets none.
 */
export function relationShareOf(relationshipHours: number, firstSaleAfterHours: number | undefined): number {
  if (firstSaleAfterHours === undefined || firstSaleAfterHours <= 0) return 1;
  return unit(relationshipHours / firstSaleAfterHours);
}
