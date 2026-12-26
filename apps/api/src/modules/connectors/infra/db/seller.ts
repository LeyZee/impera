import { TeamMemberIdSchema, type SaleSeller, type SaleType } from '@impera/contracts';

/** The owner's link of a platform chatter, as `sales_feed_chatters` keeps it. */
export interface ChatterLinkRow {
  readonly kind: string;
  readonly memberId: string | null;
}

/**
 * Who sold a line, by its chatter and the owner's link of it (ADR 0050 § 5), as pay reads its author: a member, the
 * agent, a chatter nobody linked yet, or no chatter at all. A Mass DM counts for nobody, though Reveal now names who
 * made it (ADR 0101 § 29): nobody sold it one to one.
 */
export function sellerOf(
  saleType: SaleType,
  platformChatterId: string | null,
  link: ChatterLinkRow | undefined,
): SaleSeller {
  if (platformChatterId === null || saleType === 'mass_dm') return { kind: 'none' };
  if (link?.kind === 'member' && link.memberId !== null) {
    return { kind: 'member', memberId: TeamMemberIdSchema.parse(link.memberId) };
  }
  if (link?.kind === 'agent') return { kind: 'agent' };
  return { kind: 'unlinked' };
}
