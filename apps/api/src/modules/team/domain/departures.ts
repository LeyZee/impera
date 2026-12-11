import { DEPARTURE_LATE_MINUTES, DEPARTURE_REVEAL_ALERT_HOURS } from '@impera/contracts';

/** Scheduled, and its hour passed more than `DEPARTURE_LATE_MINUTES` ago (ADR 0166 § 2): said in red to the owners. */
export function isLateDeparture(
  departure: { readonly endsAt: Date; readonly cancelledAt: Date | null; readonly appliedAt: Date | null },
  now: Date,
): boolean {
  return (
    departure.cancelledAt === null &&
    departure.appliedAt === null &&
    now.getTime() - departure.endsAt.getTime() > DEPARTURE_LATE_MINUTES * 60_000
  );
}

/**
 * Who applies a departure at its hour (ADR 0166 § 2): the owner who set it while he still is one, otherwise the first
 * owner in office, so that a departure never waits on an owner who left. `null` when there is no owner at all.
 */
export function departureApplier<T extends string>(scheduledBy: T, owners: readonly T[]): T | null {
  return owners.includes(scheduledBy) ? scheduledBy : (owners[0] ?? null);
}

/** One of the member's accounts on Reveal's team list, as its last reading saw it (ADR 0076 § 5). */
export interface RevealAccountSeen {
  /** Whether a reading of the list ever saw this account. */
  readonly read: boolean;
  /** Removed by Reveal (`removedAt`), or no longer listed by a complete, believed reading. */
  readonly removed: boolean;
}

/**
 * What an applied departure says of the member's Reveal access, `DEPARTURE_REVEAL_ALERT_HOURS` after it applied (ADR
 * 0166 § 8): `null` when nothing is to be said (not applied, cancelled, too recent, the owner ticked « Accès Reveal
 * retiré », or Reveal shows every one of his linked accounts removed); `listed` when the list still shows one of them;
 * `unknown` when none of his accounts is linked or read, so that only the owner's tick can close it.
 */
export function departureRevealOpen(
  departure: {
    readonly appliedAt: Date | null;
    readonly cancelledAt: Date | null;
    readonly revealRemovedAt: Date | null;
  },
  accounts: readonly RevealAccountSeen[],
  now: Date,
): 'listed' | 'unknown' | null {
  if (departure.cancelledAt !== null || departure.revealRemovedAt !== null || departure.appliedAt === null)
    return null;
  if (now.getTime() - departure.appliedAt.getTime() < DEPARTURE_REVEAL_ALERT_HOURS * 3_600_000) return null;
  const read = accounts.filter((account) => account.read);
  if (read.some((account) => !account.removed)) return 'listed';
  return read.length > 0 && read.length === accounts.length ? null : 'unknown';
}
