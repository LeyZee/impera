import {
  normalise,
  type FanAvailabilityRecord,
  type ScriptStart,
  type ScriptStartBlock,
} from '@impera/contracts';

/**
 * Active selling (Charles, 10/12/2026, glossary « Score de moment »): instead of every cautious gate having to be true
 * at the same message, code weighs them into one score of the moment, out of 100, and her script may open once it
 * reaches her setting. What is not known lowers the score; only a « no » he said closes the gate (méthode, le tireur
 * embusqué : un seul non, on attend). The hard stops (his age, distress, money, frozen sales, one script an evening,
 * the pause after a purchase, his refusal) stay in the policy, untouched.
 */

/**
 * What each part of the moment weighs, out of 100. Code's own counting, like the desire weights: to calibrate on the
 * simulated fans and on real sales. Her setting is the threshold, never these.
 */
const MOMENT_WEIGHTS = { heat: 40, sexualized: 25, availability: 20, card: 15 } as const;

/** What an unknown part counts for: half, never nothing (unknown is not a no) and never all (it is not a yes). */
const UNKNOWN_SHARE = 0.5;

export interface SaleMomentFacts {
  /** His availability as the gate reads it (`gateRecord`): `no` is a stop, `unknown` only weighs less. */
  readonly record: FanAvailabilityRecord;
  /** His desire after this message, and her script threshold (`limits.minDesire`). */
  readonly desire: number;
  readonly desireThreshold: number;
  /** How much of the card asked before a first sale is known, from 0 to 1 (`cardShareOf`). */
  readonly cardShare: number;
  /** He asks for paid content himself: once nothing says no, the moment is his. */
  readonly fanAsksForPaid: boolean;
  /** Her setting (persona `strategies.script_launch.moment_threshold`). */
  readonly threshold: number;
}

export interface SaleMoment {
  /** The score of the moment, 0 to 100, rounded. */
  readonly score: number;
  /** The gate before the first teaser, in the shape every screen already reads. */
  readonly start: ScriptStart;
}

export function saleMoment(facts: SaleMomentFacts): SaleMoment {
  const { record } = facts;
  const heat =
    facts.desireThreshold <= 0 ? 1 : Math.min(1, Math.max(0, facts.desire / facts.desireThreshold));
  const availability =
    record.state === 'confirmed' ? 1 : record.state === 'no' ? 0 : record.seen.length > 0 ? UNKNOWN_SHARE : 0;
  const sexualized = record.sexualizedAt === null ? 0 : 1;
  const card = Math.min(1, Math.max(0, facts.cardShare));
  const score = Math.round(
    MOMENT_WEIGHTS.heat * heat +
      MOMENT_WEIGHTS.sexualized * sexualized +
      MOMENT_WEIGHTS.availability * availability +
      MOMENT_WEIGHTS.card * card,
  );
  // He said he is not there (busy, someone near, leaving, goodnight, tired): one no, she waits.
  if (record.state === 'no') return { score, start: { open: false, missing: ['availability_unconfirmed'] } };
  // He asks for it himself, and nothing says no: she does not wait for « seul » and « libre » (bug du 10/12).
  if (facts.fanAsksForPaid || score >= facts.threshold) return { score, start: { open: true } };
  const missing: ScriptStartBlock[] = [];
  if (heat < 1) missing.push('desire_below_threshold');
  if (sexualized === 0) missing.push('not_sexualizing');
  if (availability < 1) missing.push('availability_unconfirmed');
  const [first, ...rest] = missing;
  // Hot, sexualizing, alone and free: the three questions of the sniper are yes, she fires whatever her card lacks.
  return { score, start: first === undefined ? { open: true } : { open: false, missing: [first, ...rest] } };
}

/**
 * How much of the card she asks before a first sale is known (méthode § 10.35, persona `first_sale_kyc`): all of it
 * when she asks none; half when the brain did not read his card at this message (unknown, not a no); else the lines
 * known out of those asked.
 */
export function cardShareOf(lines: readonly string[], kycMissing: readonly string[] | null): number {
  if (lines.length === 0) return 1;
  if (kycMissing === null) return UNKNOWN_SHARE;
  const named = new Set(kycMissing.map(normalise));
  const known = lines.filter((line) => !named.has(normalise(line))).length;
  return known / lines.length;
}
