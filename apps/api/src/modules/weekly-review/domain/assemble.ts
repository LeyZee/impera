import type {
  LyahRange,
  OwnerWeekSales,
  StockCategory,
  WeekChatter,
  WeekCommissions,
  WeekMargin,
  WeekShifts,
} from '@impera/contracts';

/**
 * Each chatter of the week (ADR 0194 § 2, item 7): his shifts, and his commission when the pay read it. A member who
 * sold without a shift of the week is there with no shift; nothing ranks them (ADR 0170).
 */
export function chattersOf(shifts: WeekShifts | null, cost: WeekCommissions | null): WeekChatter[] {
  const costOf = new Map((cost?.members ?? []).map((member) => [member.memberId, member]));
  const lines: WeekChatter[] = (shifts?.members ?? []).map((member) => ({
    ...member,
    netEurMinor: costOf.get(member.memberId)?.netEurMinor ?? (cost === null ? null : 0),
    commissionMinor: costOf.get(member.memberId)?.commissionMinor ?? (cost === null ? null : 0),
  }));
  const seen = new Set(lines.map((line) => line.memberId));
  for (const member of cost?.members ?? []) {
    if (seen.has(member.memberId)) continue;
    lines.push({
      memberId: member.memberId,
      shifts: 0,
      minutes: 0,
      late: 0,
      lateMinutes: 0,
      missed: 0,
      netEurMinor: member.netEurMinor,
      commissionMinor: member.commissionMinor,
    });
  }
  return lines;
}

/**
 * The week's margin (ADR 0194 § 2, item 4): the agency's part of the net, less the chatters' commissions and the AI's
 * cost. `null` when one of the three was not read: a margin missing a cost would be a false one.
 */
export function marginOf(
  sales: {
    readonly totals: { readonly current: Pick<OwnerWeekSales['totals']['current'], 'agencyMinor'> };
  } | null,
  cost: Pick<WeekCommissions, 'members'> | null,
  lyah: { readonly creators: readonly Pick<LyahRange['creators'][number], 'aiCostEurMinor'>[] } | null,
): WeekMargin | null {
  if (sales === null || cost === null || lyah === null) return null;
  const agencyMinor = sales.totals.current.agencyMinor;
  const chattersMinor = cost.members.reduce((sum, member) => sum + member.commissionMinor, 0);
  const aiMinor = lyah.creators.reduce((sum, creator) => sum + creator.aiCostEurMinor, 0);
  return {
    agencyMinor,
    chattersMinor,
    aiMinor,
    marginMinor: agencyMinor - chattersMinor - aiMinor,
    estimated: true,
  };
}

/** Her coffre's categories under their target, what « la semaine qui vient » shows (ADR 0194 § 2, item 9). */
export function shortOf<T extends Pick<StockCategory, 'status'>>(categories: readonly T[]): T[] {
  return categories.filter((category) => category.status !== 'ok');
}
