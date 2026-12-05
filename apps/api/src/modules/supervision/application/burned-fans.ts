import type { AgencyBurnedFans, AgencySpanQuery, CreatorBurnedFans, CreatorId } from '@impera/contracts';

import { agencySpan } from '../domain/agency-insights';
import { creatorBurnedFans, type BurnedFansReader } from '../domain/burned-fans';

import type { AgencyReader } from './agency-reads';

export interface BurnedFansDeps {
  readonly burned: BurnedFansReader;
  readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
  readonly agencyTimeZone: string;
  readonly now?: () => Date;
}

export type BurnedFansAnswer =
  | { readonly kind: 'creator_out_of_scope' }
  | { readonly kind: 'team_out_of_scope' }
  | { readonly kind: 'comparison_not_before' }
  | { readonly kind: 'read'; readonly burned: AgencyBurnedFans };

/**
 * The fans brûlés over the period chosen at the top of the Dashboard (ADR 0186): the same readers as the agency's
 * figures (ADR 0078 § 1), the owner and an active manager, a manager on the creators of his list only.
 */
export async function readBurnedFans(
  deps: BurnedFansDeps,
  reader: AgencyReader,
  asked: AgencySpanQuery,
  creatorId?: CreatorId,
): Promise<BurnedFansAnswer> {
  if (reader.role !== 'owner' && reader.role !== 'operator') return { kind: 'team_out_of_scope' };
  const owner = reader.role === 'owner';
  const every = await deps.allCreatorIds();
  let chosen: readonly CreatorId[];
  if (creatorId !== undefined) {
    if (!owner && !reader.creatorIds.includes(creatorId)) return { kind: 'creator_out_of_scope' };
    chosen = [creatorId];
  } else {
    chosen = owner ? every : every.filter((id) => reader.creatorIds.includes(id));
  }
  const now = (deps.now ?? (() => new Date()))();
  const days = agencySpan(asked, now, deps.agencyTimeZone);
  if (days === null) return { kind: 'comparison_not_before' };
  const { from, to } = days.range;
  const creators: CreatorBurnedFans[] = [];
  let outOfScope = 0;
  // One tenant transaction per creator (RLS), one after the other: a read holds one connection of the pool.
  for (const id of chosen) {
    const answer = await deps.burned.read({
      creatorId: id,
      userId: reader.userId,
      fromDay: from,
      toDay: to,
      timeZone: deps.agencyTimeZone,
    });
    if (answer.kind === 'out_of_scope') {
      outOfScope += 1;
      continue;
    }
    creators.push(creatorBurnedFans({ ...answer.read, now, timeZone: deps.agencyTimeZone }));
  }
  if (!owner && (chosen.length === 0 || outOfScope === chosen.length)) return { kind: 'team_out_of_scope' };
  return { kind: 'read', burned: { from, to, creators } };
}
