import {
  FAN_TIER_RANK,
  NUDGE_HOOKS,
  NUDGE_WAIT_MAX_DAYS,
  type FanTier,
  type NudgeKind,
  type NudgeSetting,
  type NudgeVerdict,
} from '@impera/contracts';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** What the code reads of a fan before she may write to him first (ADR 0208 § 3). Dates are the platform's. */
export interface NudgeMoment {
  readonly now: Date;
  /** When her day began, on her clock. */
  readonly dayStart: Date;
  readonly setting: NudgeSetting;
  /** `null`: he never paid and is no longer new. */
  readonly tier: FanTier | null;
  /** He hesitates (ADR 0135 « slowed »): only the spaced days, whatever his tier. */
  readonly spacedOnly: boolean;
  /** `null`: he never wrote, she never writes first. */
  readonly lastInboundAt: Date | null;
  /** Her last message to him, a mass message left out. */
  readonly lastOutboundAt: Date | null;
  /** The last mass message he received (the platform's or a Mass DM). */
  readonly lastMassAt: Date | null;
  /** When each message she wrote first to him left (follow-ups included), oldest first. */
  readonly nudgedAt: readonly Date[];
  /** What she last decided of him. */
  readonly judged: { readonly at: Date; readonly until: Date } | null;
}

/** She may write to him first now, since `dueAt`; or not, and why (a code). */
export type NudgeChance =
  | { readonly open: true; readonly dueAt: Date; readonly unanswered: number }
  | {
      readonly open: false;
      readonly why:
        | 'off'
        | 'never_wrote'
        | 'judged'
        | 'day_cap'
        | 'tier_off'
        | 'spaced_over'
        | 'too_soon'
        | 'mass_message';
    };

const closed = (why: Extract<NudgeChance, { open: false }>['why']): NudgeChance => ({ open: false, why });
const latest = (...dates: readonly (Date | null)[]): Date =>
  new Date(Math.max(...dates.map((date) => date?.getTime() ?? 0)));

/**
 * Whether the owner's rhythm lets her write first to him now. Follow-ups and nudges are one ladder: both count. Past
 * `unansweredBeforeSpacing` left unanswered in a row, or for a fan without a tier, the spaced days take over, each one
 * message, spaced from the one before as they are written, then nothing until he writes. Pure.
 */
export function nudgeChance(moment: NudgeMoment): NudgeChance {
  const { now, setting, lastInboundAt, nudgedAt, judged } = moment;
  if (!setting.enabled) return closed('off');
  if (lastInboundAt === null) return closed('never_wrote');
  // Her decision holds until its day, unless he wrote since.
  if (judged !== null && judged.until > now && judged.at >= lastInboundAt) return closed('judged');
  const lastNudge = nudgedAt.at(-1) ?? null;
  const unanswered = nudgedAt.filter((at) => at > lastInboundAt).length;
  const today = nudgedAt.filter((at) => at >= moment.dayStart).length;
  if (today >= setting.maxPerDay || (today > 0 && unanswered > 0)) return closed('day_cap');
  const lastExchange = latest(lastInboundAt, moment.lastOutboundAt);
  const afterUnanswered =
    lastNudge === null || unanswered === 0 ? 0 : lastNudge.getTime() + setting.unansweredWaitHours * HOUR_MS;

  const spaced =
    moment.tier === null || moment.spacedOnly ? unanswered : unanswered - setting.unansweredBeforeSpacing;
  let dueMs: number;
  if (spaced >= 0) {
    const days = setting.spacedDays[spaced];
    if (days === undefined) return closed('spaced_over');
    // As far from the one before as the days say, even when he has been silent for long.
    const gap = days - (setting.spacedDays[spaced - 1] ?? 0);
    dueMs = Math.max(
      lastInboundAt.getTime() + days * DAY_MS,
      lastNudge === null || unanswered === 0 ? 0 : lastNudge.getTime() + gap * DAY_MS,
      afterUnanswered,
    );
  } else {
    const hours =
      today > 0 ? setting.secondAfterHours : moment.tier === null ? null : setting.quietHours[moment.tier];
    if (hours === null) return closed('tier_off');
    dueMs = Math.max(lastExchange.getTime() + hours * HOUR_MS, afterUnanswered);
  }
  if (dueMs > now.getTime()) return closed('too_soon');
  if (
    moment.lastMassAt !== null &&
    moment.lastMassAt.getTime() + setting.afterMassMessageHours * HOUR_MS > now.getTime()
  )
    return closed('mass_message');
  return { open: true, dueAt: new Date(dueMs), unanswered };
}

/** Payers first, the highest tier, then the one due for the longest: the order of the round and of the nudges. */
export function byTierThenDate<T>(
  read: (item: T) => { readonly tier: FanTier | null; readonly at: Date },
): (a: T, b: T) => number {
  const rank = (tier: FanTier | null) =>
    tier === null ? Object.keys(FAN_TIER_RANK).length : FAN_TIER_RANK[tier];
  return (a, b) => {
    const [left, right] = [read(a), read(b)];
    return rank(left.tier) - rank(right.tier) || left.at.getTime() - right.at.getTime();
  };
}

/** How many fans this round may look at: the day's cap less those written to, the team's room less what waits for it. */
export function nudgeRoom(
  setting: NudgeSetting,
  load: { readonly today: number; readonly awaiting: number },
): number {
  return Math.max(0, Math.min(setting.maxPerDayAllFans - load.today, setting.maxAwaiting - load.awaiting));
}

/** The day she said, kept between tomorrow and `NUDGE_WAIT_MAX_DAYS`; a day she did not say, tomorrow. */
export function waitUntil(verdict: Pick<NudgeVerdict, 'waitUntil'>, now: Date): Date {
  const asked = verdict.waitUntil === null ? Number.NaN : Date.parse(`${verdict.waitUntil}T00:00:00Z`);
  const wanted = Number.isNaN(asked) ? 0 : asked;
  return new Date(
    Math.min(now.getTime() + NUDGE_WAIT_MAX_DAYS * DAY_MS, Math.max(now.getTime() + DAY_MS, wanted)),
  );
}

/** A hook again right after the same one: he would feel it. What rests on something of his may come back. */
export function repeatsHook(kind: NudgeKind | null, last: NudgeKind | null): boolean {
  return kind !== null && kind === last && NUDGE_HOOKS.has(kind);
}

const bare = (text: string): string =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Her message says word for word one of `others` (accents, case, emojis and punctuation aside). */
export function alreadySaid(bubbles: readonly string[], others: readonly string[]): boolean {
  const said = bare(bubbles.join(' '));
  return said !== '' && others.some((other) => bare(other) === said);
}

/** One draft per conversation and round: a job replayed writes none. */
export function nudgeIdempotencyKey(conversationId: string, roundAt: string): string {
  return `${NUDGE_KEY_PREFIX}${conversationId}:${roundAt}`;
}

/** What names the drafts she wrote first, read back to count them; a follow-up's key is `follow_up:`. */
export const NUDGE_KEY_PREFIX = 'nudge:';
