import {
  PendingRemarksSchema,
  type CreatorSummary,
  type DecideRemarkBody,
  type SaveFaultBody,
  type SeenFaultCode,
} from '@impera/contracts';
import { useQueries } from '@tanstack/react-query';

import { byPerson, type QueuedRemark } from './pending';

/** The owner's queue of what the code saw (ADR 0170 §§ 49 to 52): `/v1/team/review/pending`, creator by creator. */
export const PENDING_KEY = ['team', 'review-pending'] as const;

const JSON_HEADERS = { 'content-type': 'application/json' };

export interface PendingQueue {
  readonly remarks: readonly QueuedRemark[];
  /** One creator's queue at least was not read: what shows may be short of it. */
  readonly isError: boolean;
  readonly refetch: () => void;
}

export function usePendingRemarks(creators: readonly CreatorSummary[]): PendingQueue {
  return useQueries({
    queries: creators.map((creator) => ({
      queryKey: [...PENDING_KEY, creator.id],
      queryFn: async () => {
        const url = `/v1/team/review/pending?creatorId=${creator.id}`;
        const response = await fetch(url, { credentials: 'include' });
        if (!response.ok) throw new Error(`GET ${url}: ${String(response.status)}`);
        return PendingRemarksSchema.parse(await response.json()).remarks;
      },
    })),
    combine: (reads) => ({
      remarks: byPerson(
        creators.flatMap((creator, index) =>
          (reads[index]?.data ?? []).map((remark) => ({
            remark,
            creatorId: creator.id,
            creatorName: creator.displayName,
          })),
        ),
      ),
      isError: reads.some((read) => read.isError),
      refetch: () => {
        for (const read of reads) if (read.isError) void read.refetch();
      },
    }),
  });
}

/** `gone`: the message changed since (bought, taken back), the code no longer sees the remark. */
export type DecisionOutcome = 'decided' | 'gone' | 'failed';

/** His decision on one remark, once and for all; `keepalive`, since it may leave with the page. */
export async function decideRemark(remarkId: string, body: DecideRemarkBody): Promise<DecisionOutcome> {
  const response = await fetch(`/v1/team/review/pending/${remarkId}/decision`, {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
    keepalive: true,
  });
  if (response.ok) return 'decided';
  return response.status === 404 ? 'gone' : 'failed';
}

/** The level and the words of a fault, written once and used each time it comes back. */
export async function saveFault(faultCode: SeenFaultCode, body: SaveFaultBody): Promise<void> {
  const url = `/v1/team/review/faults/${faultCode}`;
  const response = await fetch(url, {
    method: 'PUT',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`PUT ${url}: ${String(response.status)}`);
}
