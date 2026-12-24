import {
  SEEN_FAULT_CODES,
  type CreatorId,
  type DecideRemarkBody,
  type FaultSettings,
  type PendingRemarks,
  type SaveFaultBody,
  type SeenFaultCode,
  type UserId,
} from '@impera/contracts';

import { REPEAT_WINDOW_MS } from '../domain/chatter-review';
import { ReviewFaultUnsaved, ReviewQueueForbidden, ReviewRemarkNotFound } from '../domain/errors';
import type { PendingExcerpts } from '../domain/ports';
import type { SeenRemark } from '../domain/seen-remarks';

/** The owner's side of what the code sees (ADR 0170 §§ 42 and 46); `null` or `forbidden` for anyone but him. */
export interface SeenRemarkStore {
  faults(userId: UserId): Promise<ReadonlyMap<SeenFaultCode, SaveFaultBody> | null>;
  saveFault(userId: UserId, faultCode: SeenFaultCode, body: SaveFaultBody): Promise<'saved' | 'forbidden'>;
  /** What the code sees of her shifts ended since `since` and he has not decided, with each member's name and each fan's. */
  pending(
    userId: UserId,
    creatorId: CreatorId,
    window: { readonly since: Date; readonly now: Date },
  ): Promise<readonly (SeenRemark & { readonly memberName: string; readonly fanName: string })[] | null>;
  /** Keeps his decision on a remark still seen; one already decided stays as it is. */
  decide(
    userId: UserId,
    body: DecideRemarkBody & { readonly remarkId: string },
    window: { readonly since: Date; readonly now: Date },
  ): Promise<'decided' | 'not_found' | 'fault_unsaved' | 'forbidden'>;
}

export interface SeenRemarkService {
  /** `GET /v1/team/review/faults`: each fault the code sees, with what the owner entered. */
  faults(userId: UserId): Promise<FaultSettings>;
  saveFault(userId: UserId, faultCode: SeenFaultCode, body: SaveFaultBody): Promise<void>;
  /** `GET /v1/team/review/pending`: what waits for his OK. */
  pending(userId: UserId, creatorId: CreatorId): Promise<PendingRemarks>;
  decide(userId: UserId, remarkId: string, body: DecideRemarkBody): Promise<void>;
}

export function createSeenRemarkService(deps: {
  readonly store: SeenRemarkStore;
  readonly excerpts: PendingExcerpts;
  readonly now: () => Date;
}): SeenRemarkService {
  /** As far back as a fault counts (§ 15): an older one would weigh on nothing. */
  const window = () => {
    const now = deps.now();
    return { since: new Date(now.getTime() - REPEAT_WINDOW_MS), now };
  };
  const saved = async (userId: UserId) => {
    const faults = await deps.store.faults(userId);
    if (faults === null) throw new ReviewQueueForbidden();
    return faults;
  };
  return {
    async faults(userId) {
      const known = await saved(userId);
      return {
        faults: SEEN_FAULT_CODES.map((faultCode) => ({ faultCode, saved: known.get(faultCode) ?? null })),
      };
    },

    async saveFault(userId, faultCode, body) {
      if ((await deps.store.saveFault(userId, faultCode, body)) === 'forbidden')
        throw new ReviewQueueForbidden();
    },

    async pending(userId, creatorId) {
      const known = await saved(userId);
      const seen = await deps.store.pending(userId, creatorId, window());
      if (seen === null) throw new ReviewQueueForbidden();
      const lines = await deps.excerpts(creatorId, [...new Set(seen.flatMap((one) => one.messageIds))]);
      return {
        remarks: seen.map((one) => ({
          remarkId: one.id,
          memberId: one.memberId,
          memberName: one.memberName,
          shiftId: one.shiftId,
          conversationId: one.conversationId,
          fanName: one.fanName,
          kind: one.kind,
          faultCode: one.faultCode,
          fault: one.faultCode === null ? null : (known.get(one.faultCode) ?? null),
          occurredAt: one.occurredAt.toISOString(),
          earned: one.earned,
          excerpt: lines.filter((line) => one.messageIds.includes(line.messageId)),
        })),
      };
    },

    async decide(userId, remarkId, body) {
      const done = await deps.store.decide(userId, { ...body, remarkId }, window());
      if (done === 'forbidden') throw new ReviewQueueForbidden();
      if (done === 'not_found') throw new ReviewRemarkNotFound();
      if (done === 'fault_unsaved') throw new ReviewFaultUnsaved();
    },
  };
}
