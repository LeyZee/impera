import { CreatorIdSchema, type CreatorId, type MyTicket } from '@impera/contracts';

import { useMyQuestions } from '../api';

import { useAllMyTickets } from './api';
import { limitWords, stageOf, ticketName } from './model';

import { useNow } from '@/scheduling/useNow';

/** The order of his that cannot wait longest, as the first card of his « Aujourd'hui » says it. */
export interface OrderToDo {
  readonly key: string;
  readonly creatorId: CreatorId;
  readonly conversationId: string;
  /** « Fais payer Fan alpha ». */
  readonly title: string;
  /** « Cam de 1 h, avant 20 h 30 ». */
  readonly detail: string;
}

/** What he does of it, the fan named; `null` while it is somebody else's turn. */
function gestureOf(one: MyTicket): string | null {
  switch (stageOf(one)) {
    case 'yes':
      return `Fais payer ${one.fan.name}`;
    case 'hour':
      return `Trouve une autre heure avec ${one.fan.name}`;
    case 'info':
      return `Demande une précision à ${one.fan.name}`;
    case 'waits':
    case 'paid':
    case 'no':
    case 'closed':
      return null;
  }
}

/** The one with the nearest limit first, among the creators whose conversations are open to him. */
export function useOrderToDo(enabled: boolean): {
  readonly order: OrderToDo | null;
  /** Not known yet: a read that failed once says nothing, and holds nothing back. */
  readonly pending: boolean;
} {
  const now = useNow();
  const mine = useMyQuestions(enabled);
  const open = (mine.data?.creators ?? [])
    .filter((one) => one.reads)
    .map((one) => CreatorIdSchema.parse(one.creatorId));
  const reads = useAllMyTickets(enabled ? open : []);
  const found = open.flatMap((creatorId, index) => {
    const read = reads[index]?.data;
    return (read?.tickets ?? []).flatMap((one) => {
      const title = gestureOf(one);
      const { conversationId } = one.fan;
      if (read === undefined || title === null || conversationId === null) return [];
      const limit = stageOf(one) === 'yes' && one.payBy !== null ? one.payBy : null;
      return [{ creatorId, conversationId, title, one, limit, zone: read.timeZone }];
    });
  });
  const by = (limit: string | null): number => (limit === null ? Number.MAX_SAFE_INTEGER : Date.parse(limit));
  const [first] = found.toSorted((a, b) => by(a.limit) - by(b.limit));
  return {
    order:
      first === undefined
        ? null
        : {
            key: first.one.id,
            creatorId: first.creatorId,
            conversationId: first.conversationId,
            title: first.title,
            detail: `${ticketName(first.one.ticket.content)}${first.limit === null ? '' : `, avant ${limitWords(first.limit, first.zone, now)}`}`,
          },
    pending: enabled && [mine, ...reads].some((read) => read.isPending && read.failureCount === 0),
  };
}
