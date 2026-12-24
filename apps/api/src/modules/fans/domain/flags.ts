import {
  FanFlagsSchema,
  type AgeAlert,
  type AgeSignKind,
  type FanFlagName,
  type FanFlags,
  type SetFanFlagBody,
  type TeamScope,
  type UserId,
} from '@impera/contracts';

import {
  AgeDisputeForbidden,
  AgeDisputeReasonInvalid,
  AgeLiftRequestMissing,
  AgeLiftRequestStrong,
  AgeNotDisputed,
  MinorReported,
  MinorReportStep,
  SpendingLimitRaised,
} from './errors';

/** Who may change a fan's limits: a human or the policy, never a model alone (P3-02). */
export type FlagAuthor = 'system' | `human:${string}`;

/** One limit to set, with its value (`true` for the switches). */
export type FlagChange = {
  readonly [K in FanFlagName]: { readonly flag: K; readonly value: NonNullable<FanFlags[K]> };
}[FanFlagName];

/** Already true as asked: a confirmation keeps its first date, a freeze for the same reason keeps its start. */
function alreadySet(flags: FanFlags, change: FlagChange): boolean {
  if (change.flag === 'ageConfirmedAt') return flags.ageConfirmedAt !== undefined;
  if (change.flag === 'salesFrozen') return flags.salesFrozen?.reason === change.value.reason;
  return JSON.stringify(flags[change.flag]) === JSON.stringify(change.value);
}

/** His limits with this one set, or `null` when it already was (nothing to write, no event). */
export function withFlag(flags: FanFlags, change: FlagChange): FanFlags | null {
  if (alreadySet(flags, change)) return null;
  return FanFlagsSchema.parse({ ...flags, [change.flag]: change.value });
}

/**
 * His limits with this one set only where it was not set at all, or `null`: a freeze a human set keeps its reason
 * when the policy would add its own. Read under the row lock, so nothing can slip in between.
 */
export function withFlagIfUnset(flags: FanFlags, change: FlagChange): FanFlags | null {
  return flags[change.flag] === undefined ? withFlag(flags, change) : null;
}

/** The limits a connected agent may set (ADR 0026 § 5): never his age, neither way. */
export type FlagBrake = Extract<
  FlagChange,
  { readonly flag: 'salesFrozen' | 'noExplicit' | 'fragile' | 'doNotContact' | 'spendingLimitMinor' }
>;

/**
 * His limits with this brake, or `null` when nothing would change. Only ever tighter, read under the row lock: a freeze
 * already set keeps its reason and its start (another reason could be lifted by itself), and a spending limit is
 * refused above the one in force.
 */
export function withBrake(flags: FanFlags, brake: FlagBrake): FanFlags | null {
  if (
    brake.flag === 'spendingLimitMinor' &&
    flags.spendingLimitMinor !== undefined &&
    brake.value > flags.spendingLimitMinor
  )
    throw new SpendingLimitRaised();
  return brake.flag === 'spendingLimitMinor' ? withFlag(flags, brake) : withFlagIfUnset(flags, brake);
}

/**
 * His age taken back: no confirmation, and disputed so that his own statement no longer confirms it. Written even
 * when his age was not confirmed yet (a sign of a minor before any statement); a dispute keeps its first date.
 */
export function withAgeDisputed(flags: FanFlags, by: 'policy' | 'human', now: Date): FanFlags | null {
  return withMinorSuspicion(flags, { by, strong: false }, now);
}

/** What a sign of a minor, or a person, says of his age (ADR 0178): a doubt or a strong suspicion, and where. */
export interface MinorSuspicion {
  readonly by: 'policy' | 'human';
  readonly strong: boolean;
  /** A weak signal only (Charles 10/12/2026): Lyah neutral, the chatters free. Ignored with `strong`. */
  readonly weak?: boolean;
  /** A weak signal's kind, said in words on the chatter's band; kept with a weak signal only. */
  readonly sign?: AgeSignKind;
  readonly alert?: AgeAlert;
}

const without = (flags: FanFlags, ...names: readonly FanFlagName[]): Record<string, unknown> =>
  Object.fromEntries(Object.entries(flags).filter(([name]) => !names.some((one) => one === name)));

/**
 * His age put in doubt (ADR 0178 § 1): no confirmation any more, and a dispute that keeps its first date and its first
 * alert. A doubt becomes a strong suspicion when he says it himself (the alert is then that message, and a chatter's
 * pending request goes: a strong suspicion is not lifted on a request); never the other way round. Nothing once
 * « Bloquer et signaler » was decided: he is muted for good. `null` when nothing changes.
 */
export function withMinorSuspicion(flags: FanFlags, suspicion: MinorSuspicion, now: Date): FanFlags | null {
  if (flags.minorReport !== undefined) return null;
  const current = flags.ageDisputed;
  const weak = suspicion.weak === true && !suspicion.strong;
  if (current?.weak === true) {
    // The same message read again (a turn composed twice): nothing new.
    if (weak && suspicion.alert?.at !== undefined && suspicion.alert.at === current.alert?.at)
      return flags.ageConfirmedAt === undefined
        ? null
        : FanFlagsSchema.parse(without(flags, 'ageConfirmedAt'));
    // A second weak signal, or a real sign: a real doubt (Charles 10/12/2026), on the message that made it one.
    const alert = suspicion.alert ?? current.alert;
    return FanFlagsSchema.parse({
      ...without(flags, 'ageConfirmedAt', 'ageLiftRequest'),
      ageDisputed: {
        since: current.since,
        by: suspicion.by,
        ...(suspicion.strong && { strong: true }),
        ...(alert !== undefined && { alert }),
      },
    });
  }
  if (current !== undefined) {
    const raised = suspicion.strong && current.strong !== true;
    if (!raised && flags.ageConfirmedAt === undefined) return null;
    return FanFlagsSchema.parse({
      ...without(flags, 'ageConfirmedAt', ...(raised ? (['ageLiftRequest'] as const) : [])),
      ageDisputed: raised
        ? {
            ...current,
            strong: true,
            ...((suspicion.alert ?? current.alert) !== undefined && {
              alert: suspicion.alert ?? current.alert,
            }),
          }
        : current,
    });
  }
  return FanFlagsSchema.parse({
    ...without(flags, 'ageConfirmedAt', 'ageLiftRequest'),
    ageDisputed: {
      since: now.toISOString(),
      by: suspicion.by,
      ...(suspicion.strong && { strong: true }),
      ...(weak && { weak: true }),
      ...(weak && suspicion.sign !== undefined && { sign: suspicion.sign }),
      ...(suspicion.alert !== undefined && { alert: suspicion.alert }),
    },
  });
}

/** The owner and an active manager may lift a disputed age; anyone else, or an unknown account, may not. */
export const mayConfirmDisputedAge = (scope: TeamScope | null): boolean =>
  scope === 'owner' || scope === 'agency';

/**
 * Whether the reader is offered to confirm his age: the owner or an active manager, and never once « Bloquer et
 * signaler » was decided (ADR 0178 § 3), the one gesture that is not undone. The server refuses it anyway.
 */
export const mayConfirmAgeOf = (flags: FanFlags, scope: TeamScope | null): boolean =>
  mayConfirmDisputedAge(scope) && flags.minorReport === undefined;

/** Who confirms, as the database says (`withTenantMember`), and the reason they wrote, if any. */
export interface Confirmer {
  readonly scope: TeamScope | null;
  readonly reason?: string;
}

/**
 * A human confirms his age: that settles a dispute too. A disputed age (a sign of a minor) is confirmed only by the
 * owner or an active manager, with a written reason (SUIVI-04); refused otherwise, under the row lock, nothing written.
 */
export function withHumanConfirmation(
  flags: FanFlags,
  change: FlagChange,
  confirmer: Confirmer,
): FanFlags | null {
  if (change.flag === 'ageConfirmedAt' && flags.minorReport !== undefined) throw new MinorReported();
  const confirmed = withFlag(flags, change);
  if (flags.ageDisputed === undefined) return confirmed;
  if (!mayConfirmDisputedAge(confirmer.scope)) throw new AgeDisputeForbidden();
  if (confirmer.reason === undefined || confirmer.reason.trim() === '') throw new AgeDisputeReasonInvalid();
  // The doubt and any chatter's request on it end together (ADR 0178).
  return FanFlagsSchema.parse(without(confirmed ?? flags, 'ageDisputed', 'ageLiftRequest'));
}

/** Who decides about a fan whose age is in doubt: the scope the database gives, and the person. */
export interface Decider {
  readonly scope: TeamScope | null;
  readonly userId: UserId;
}

/**
 * « Bloquer et signaler » (ADR 0178 § 3), by the owner or a manager: `decide` keeps who and when (from a strong
 * suspicion, or « C'est un mineur » on a doubt), then `blocked` and `reported`, each ticked by hand once. He stays in
 * doubt, muted for good. A step done already writes nothing.
 */
export function withMinorReportStep(
  flags: FanFlags,
  step: 'decide' | 'blocked' | 'reported',
  decider: Decider,
  now: Date,
): FanFlags | null {
  if (!mayConfirmDisputedAge(decider.scope)) throw new AgeDisputeForbidden();
  const at = now.toISOString();
  const report = flags.minorReport;
  if (step === 'decide') {
    if (report !== undefined) return null;
    if (flags.ageDisputed === undefined) throw new AgeNotDisputed();
    return FanFlagsSchema.parse({
      ...without(flags, 'ageLiftRequest'),
      minorReport: { decidedAt: at, decidedBy: decider.userId },
    });
  }
  if (report === undefined) throw new MinorReportStep();
  if (step === 'blocked') {
    if (report.blockedAt !== undefined) return null;
    return FanFlagsSchema.parse({
      ...flags,
      minorReport: { ...report, blockedAt: at, blockedBy: decider.userId },
    });
  }
  if (report.reportedAt !== undefined) return null;
  return FanFlagsSchema.parse({
    ...flags,
    minorReport: { ...report, reportedAt: at, reportedBy: decider.userId },
  });
}

/**
 * A chatter asks for the doubt on his age to be lifted, with his reason (ADR 0178 § 5): only a doubt, never a strong
 * suspicion nor after « Bloquer et signaler ». A new request replaces his own pending one. It lifts nothing.
 */
export function withLiftRequest(
  flags: FanFlags,
  request: { readonly by: UserId; readonly reason: string },
  now: Date,
): FanFlags | null {
  if (flags.minorReport !== undefined) throw new MinorReported();
  if (flags.ageDisputed === undefined) throw new AgeNotDisputed();
  if (flags.ageDisputed.strong === true) throw new AgeLiftRequestStrong();
  const reason = request.reason.trim();
  if (reason === '') throw new AgeDisputeReasonInvalid();
  if (flags.ageLiftRequest?.by === request.by && flags.ageLiftRequest.reason === reason) return null;
  return FanFlagsSchema.parse({
    ...flags,
    ageLiftRequest: { at: now.toISOString(), by: request.by, reason },
  });
}

/**
 * The owner or a manager answers a chatter's request (ADR 0178 § 5): accepted, his age is confirmed with the chatter's
 * written reason, as a confirmation of theirs (SUIVI-04); refused, the request goes and the doubt stays.
 */
export function withLiftDecision(flags: FanFlags, accept: boolean, decider: Decider, now: Date): FanFlags {
  if (!mayConfirmDisputedAge(decider.scope)) throw new AgeDisputeForbidden();
  const request = flags.ageLiftRequest;
  if (request === undefined) throw new AgeLiftRequestMissing();
  if (!accept) return FanFlagsSchema.parse(without(flags, 'ageLiftRequest'));
  const confirmed = withHumanConfirmation(
    flags,
    { flag: 'ageConfirmedAt', value: now.toISOString() },
    { scope: decider.scope, reason: request.reason },
  );
  return confirmed ?? FanFlagsSchema.parse(without(flags, 'ageLiftRequest'));
}

/** His own adult statement confirms his age, only where nothing was confirmed and nothing taken back (P3-09). */
export function withDeclaredAge(flags: FanFlags, at: Date): FanFlags | null {
  if (flags.ageConfirmedAt !== undefined || flags.ageDisputed !== undefined) return null;
  return FanFlagsSchema.parse({ ...flags, ageConfirmedAt: at.toISOString() });
}

/**
 * His limits without this one, or `null` when it was not set. Never `ageDisputed`: only a confirmation by the owner or
 * a manager ends a dispute (`withHumanConfirmation`).
 */
export function withoutFlag(flags: FanFlags, flag: FanFlagName): FanFlags | null {
  if (flag === 'ageDisputed' || flag === 'minorReport' || flag === 'ageLiftRequest')
    throw new AgeDisputeForbidden();
  if (flags[flag] === undefined) return null;
  return FanFlagsSchema.parse(Object.fromEntries(Object.entries(flags).filter(([name]) => name !== flag)));
}

/** A human's request (`PUT /v1/fans/:id/flags`) to set a limit: the server dates the confirmation and the freeze. */
export function requestedChange(body: Extract<SetFanFlagBody, { set: true }>, now: Date): FlagChange {
  switch (body.flag) {
    case 'ageConfirmedAt':
      return { flag: 'ageConfirmedAt', value: now.toISOString() };
    case 'salesFrozen':
      return { flag: 'salesFrozen', value: { reason: body.freezeReason, since: now.toISOString() } };
    case 'spendingLimitMinor':
      return { flag: 'spendingLimitMinor', value: body.limitMinor };
    case 'fragile':
    case 'noExplicit':
    case 'doNotContact':
      return { flag: body.flag, value: true };
  }
}

/**
 * What a change says of a decision on a doubt on his age (ADR 0178 § 4), for its event: the doubt or the strong
 * suspicion it lifted, and the scope of the person who decided it or decided « Bloquer et signaler ». A manager's
 * decision is told to the owners from there. Empty for any other change.
 */
export function decisionOf(
  before: FanFlags,
  after: FanFlags,
  scope: TeamScope | null,
): { readonly decidedAs?: 'owner' | 'manager'; readonly lifted?: 'doubt' | 'strong' } {
  const lifted =
    before.ageDisputed !== undefined && after.ageDisputed === undefined
      ? before.ageDisputed.strong === true
        ? 'strong'
        : 'doubt'
      : undefined;
  const decided = before.minorReport === undefined && after.minorReport !== undefined;
  if (lifted === undefined && !decided) return {};
  const decidedAs = scope === 'owner' ? 'owner' : scope === 'agency' ? 'manager' : undefined;
  return { ...(decidedAs !== undefined && { decidedAs }), ...(lifted !== undefined && { lifted }) };
}
