import type { NudgeSetting } from '@impera/contracts';

import { nextLocalTime } from '../../agent';
import { nudgeChance, type NudgeChance } from '../domain/nudge';
import type { NudgeableFan } from '../domain/ports';

const DAY_MS = 86_400_000;

/** When her day began, on her clock. */
export function herDayStart(now: Date, timeZone: string): Date {
  return new Date(nextLocalTime(now, timeZone, 0, 0).getTime() - DAY_MS);
}

/**
 * Whether she may write first to this fan now: his limits first (nobody may write to him, his age in doubt, distress or
 * a care episode, limits unreadable), then the owner's rhythm (`nudgeChance`). Pure: read by the round for every fan, and again under his conversation's lock.
 */
export function chanceOf(
  fan: NudgeableFan,
  read: {
    readonly now: Date;
    readonly dayStart: Date;
    readonly setting: NudgeSetting;
    readonly spacedOnly: boolean;
  },
): NudgeChance | { readonly open: false; readonly why: 'barred' } {
  const { flags } = fan;
  if (
    flags === null ||
    fan.careOpen ||
    flags.doNotContact === true ||
    flags.ageDisputed !== undefined ||
    flags.minorReport !== undefined ||
    flags.salesFrozen?.reason === 'distress'
  )
    return { open: false, why: 'barred' };
  return nudgeChance({
    now: read.now,
    dayStart: read.dayStart,
    setting: read.setting,
    tier: fan.tier,
    spacedOnly: read.spacedOnly,
    lastInboundAt: fan.lastInboundAt,
    lastOutboundAt: fan.lastOutboundAt,
    lastMassAt: fan.lastMassAt,
    nudgedAt: fan.nudgedAt,
    judged: fan.judged,
  });
}
