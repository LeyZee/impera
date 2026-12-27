import {
  MyReviewedShiftsSchema,
  MyShiftReviewSchema,
  type ContestRemarkBody,
  type CreatorId,
  type CreatorSummary,
  type MyShiftReview,
  type ShiftId,
} from '@impera/contracts';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

/** « Mon bilan » as the screens read it (ADR 0170 §§ 12, 26 to 30): `/v1/team/review/…`, parsed with the contract. */
export const REVIEW_KEY = ['team', 'review'] as const;

/** What a review card needs of its shift. */
export interface ReviewedShift {
  readonly id: ShiftId;
  readonly creatorId: CreatorId;
  readonly creatorName: string;
  readonly startsAt: string;
}

export interface ReviewedShifts {
  readonly shifts: readonly ReviewedShift[];
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly refetch: () => void;
}

/** His shifts that hold a point sent to him, every creator together, the latest first (§ 54). */
export function useReviewedShifts(creators: readonly CreatorSummary[]): ReviewedShifts {
  return useQueries({
    queries: creators.map((creator) => ({
      queryKey: [...REVIEW_KEY, 'shifts', creator.id],
      queryFn: async (): Promise<ReviewedShift[]> => {
        const url = `/v1/team/review/shifts?creatorId=${creator.id}`;
        const response = await fetch(url, { credentials: 'include' });
        if (!response.ok) throw new Error(`GET ${url}: ${String(response.status)}`);
        return MyReviewedShiftsSchema.parse(await response.json()).shifts.map((shift) => ({
          id: shift.id,
          creatorId: creator.id,
          creatorName: creator.displayName,
          startsAt: shift.startsAt,
        }));
      },
    })),
    combine: (reads) => ({
      shifts: reads.flatMap((read) => read.data ?? []).sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
      isPending: reads.some((read) => read.isPending),
      isError: reads.some((read) => read.isError),
      refetch: () => {
        for (const read of reads) if (read.isError) void read.refetch();
      },
    }),
  });
}

const JSON_HEADERS = { 'content-type': 'application/json' };

async function send(url: string, body: unknown): Promise<void> {
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`POST ${url}: ${String(response.status)}`);
}

/** His review of one shift; nothing asked without a shift. */
export function useMyShiftReview(
  shift: { creatorId: CreatorId; id: ShiftId } | null,
): UseQueryResult<MyShiftReview> {
  return useQuery({
    queryKey: [...REVIEW_KEY, shift?.id ?? null],
    enabled: shift !== null,
    queryFn: async () => {
      if (shift === null) throw new Error('no shift');
      const url = `/v1/team/review/shifts/${shift.id}?creatorId=${shift.creatorId}`;
      const response = await fetch(url, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET ${url}: ${String(response.status)}`);
      return MyShiftReviewSchema.parse(await response.json());
    },
  });
}

/** He has read it: each fault shown counts as explained from now on (§ 29). */
export const markReviewSeen = (creatorId: CreatorId, shiftId: ShiftId): Promise<void> =>
  send(`/v1/team/review/shifts/${shiftId}/seen`, { creatorId });

/** His contest of one remark, in one line (§ 14). */
export const contestRemark = (remarkId: string, body: ContestRemarkBody): Promise<void> =>
  send(`/v1/team/review/remarks/${remarkId}/contest`, body);
