import { CustomOrderIdSchema, TICKET_KINDS, type CustomOrderId, type TicketKind } from '@impera/contracts';
import { useCallback, useState } from 'react';

import { missingOf, type TicketValues, type TicketDraft } from './model';

/** The three tickets of a conversation, each kept as he left it while the app is open. */
export interface TicketDrafts {
  readonly kind: TicketKind;
  readonly drafts: Readonly<Record<TicketKind, TicketDraft & { readonly id: CustomOrderId }>>;
  /** His messages he took off, by their id. */
  readonly removed: readonly string[];
  readonly payNow: boolean;
}

const blank = (): TicketDraft & { readonly id: CustomOrderId } => ({
  id: CustomOrderIdSchema.parse(crypto.randomUUID()),
  values: {},
  cleared: [],
});
const fresh = (): TicketDrafts => ({
  kind: 'cam',
  drafts: { photo: blank(), video: blank(), cam: blank() },
  removed: [],
  payNow: false,
});

/* In memory alone: a fan's words never stay on a chatter's computer. */
const kept = new Map<string, TicketDrafts>();

export const forgetDraft = (conversationId: string): void => {
  kept.delete(conversationId);
};

/** The one he began for this fan, and how many boxes it still wants; `null` when he began none. */
export function begunDraft(conversationId: string): { kind: TicketKind; missing: number } | null {
  const drafts = kept.get(conversationId);
  if (drafts === undefined) return null;
  const has = (values: TicketValues): boolean => Object.keys(values).length > 0;
  const kind = has(drafts.drafts[drafts.kind].values)
    ? drafts.kind
    : TICKET_KINDS.find((one) => has(drafts.drafts[one].values));
  return kind === undefined ? null : { kind, missing: missingOf(kind, drafts.drafts[kind].values).length };
}

export function useTicketDrafts(
  conversationId: string,
): readonly [TicketDrafts, (change: (before: TicketDrafts) => TicketDrafts) => void] {
  const [drafts, setDrafts] = useState(() => kept.get(conversationId) ?? fresh());
  const change = useCallback(
    (next: (before: TicketDrafts) => TicketDrafts): void => {
      setDrafts((before) => {
        const after = next(before);
        kept.set(conversationId, after);
        return after;
      });
    },
    [conversationId],
  );
  return [drafts, change];
}
